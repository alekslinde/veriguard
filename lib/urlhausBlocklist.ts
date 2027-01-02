// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// URLhaus (abuse.ch) live malware/phishing domain blocklist.
//
// Fetches the CSV export of recently-added malicious URLs, extracts hostnames
// from online entries only, and returns them as a Set for O(1) lookup. When too
// little of the export arrives, the feed's much smaller list of recent
// additions (at most 1,000, from the past 3 days) stands in for it.
//
// The fetch goes to a fixed, trusted endpoint (abuse.ch) — not to any
// user-submitted URL — so it does not violate the "no outbound fetch to
// scam infrastructure" contract in the check API route.
//
// Cache TTL: 6 hours. The URLhaus CSV is regenerated every few minutes, but
// phishing domains are typically live for hours-to-days, so 6h gives a good
// freshness/cost balance.
//
// **The export URL contains the Auth-Key.** abuse.ch takes it in the path, so
// the URL is a credential: nothing here logs it, puts it in an error, or lets
// an error that might quote it escape. The key is also read inside the cached
// function rather than passed to it, because Next prints a cached function's
// arguments when a background refresh fails.

import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { isSharedHost } from "./sharedHosts";

const URLHAUS_EXPORTS = "https://urlhaus-api.abuse.ch/v2/files/exports";
const URLHAUS_RECENT = "https://urlhaus-api.abuse.ch/v1/urls/recent/";
const USER_AGENT = "veriguard/1.0 (abuse-reporting tool)";
/**
 * How long a fetched copy of the feed is reused, in seconds.
 *
 * Exported so the blocklist endpoint caches for the same window rather than
 * picking its own: a client cache longer than this serves entries we have
 * already refreshed, and a shorter one asks us to re-serve a list that has not
 * changed. One constant, so the two cannot drift apart.
 */
export const BLOCKLIST_TTL_SECONDS = 6 * 60 * 60; // 6 hours
const TTL_SECONDS = BLOCKLIST_TTL_SECONDS;
const MAX_ENTRIES = 5000;         // cap to bound memory and parse time

/**
 * How long a failed fetch is left alone. A failure is never cached, so without
 * this every check would fetch again; abuse.ch asks for no more than one
 * request every five minutes.
 */
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;

/**
 * How long the export, and then the recent additions, may take. Both run on
 * after the response, so the routes that call this set `maxDuration = 60` to
 * leave room for the two together.
 */
const EXPORT_TIMEOUT_MS = 35_000;
const RECENT_TIMEOUT_MS = 15_000;

/**
 * The fewest hosts worth keeping from a download that stopped early. Below this
 * it counts as a failure, rather than a handful of hosts standing in for the
 * list until the next refresh.
 */
const MIN_PARTIAL_ENTRIES = 100;

/** How long a caller waits for a download before answering without the list. */
const CALLER_WAIT_MS = 2_000;

const cells = (line: string): string[] =>
  line.split(",").map((cell) => cell.replace(/["#]/g, "").trim());

/** Adds the host of a listed URL, if it is online and not a shared host. */
function addHost(hostnames: Set<string>, rawUrl: string, urlStatus: string): void {
  if (urlStatus !== "online") return; // skip already-taken-down entries
  try {
    const { hostname } = new URL(rawUrl);
    if (hostname && !isSharedHost(hostname)) hostnames.add(hostname.toLowerCase());
  } catch {
    // malformed URL in feed — skip
  }
}

/** Exported for tests, which parse fixture CSV without touching the network. */
export function parseHostnames(csv: string): Set<string> {
  const hostnames = new Set<string>();
  // Columns: id, dateadded, url, url_status, last_online, threat, tags, …
  // Read from the header row when there is one, so a reordered export is
  // followed rather than misread.
  let urlColumn = 2;
  let statusColumn = 3;

  for (const line of csv.split("\n")) {
    if (!line.trim()) continue;
    if (/^[#\s"]*id"?\s*,/i.test(line)) {
      const header = cells(line);
      if (header.includes("url")) urlColumn = header.indexOf("url");
      if (header.includes("url_status")) statusColumn = header.indexOf("url_status");
      continue;
    }
    if (line.startsWith("#")) continue;

    const cols = line.split('","');
    if (cols.length <= Math.max(urlColumn, statusColumn)) continue;

    const unquoted = (i: number) => cols[i].replace(/"/g, "").trim();
    addHost(hostnames, unquoted(urlColumn), unquoted(statusColumn));
    if (hostnames.size >= MAX_ENTRIES) break;
  }
  return hostnames;
}

/** A failure described in our own words, so it is safe to log. */
class BlocklistError extends Error {}

/**
 * The feed's text. If the download stops early, the whole rows that arrived and
 * the name of the error that stopped it: each row stands on its own, so part of
 * the feed is still a usable list.
 */
async function readRows(res: Response): Promise<{ csv: string; stopped?: string }> {
  if (!res.body) return { csv: "" };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { csv: chunks.join("") + decoder.decode() };
      chunks.push(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    const csv = chunks.join("");
    // The last row may be cut short.
    return { csv: csv.slice(0, csv.lastIndexOf("\n") + 1), stopped: (err as Error)?.name ?? "unknown error" };
  }
}

/** What went wrong, without quoting an error that might hold the key. */
const reasonFor = (err: unknown): string =>
  err instanceof BlocklistError ? err.message : `the request failed (${(err as Error)?.name})`;

async function fetchExport(authKey: string): Promise<Set<string>> {
  const res = await fetch(`${URLHAUS_EXPORTS}/${encodeURIComponent(authKey)}/recent.csv`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    // Only the parsed result is cached, below. Next must not also store the
    // response, which it would do under this URL.
    cache: "no-store",
  });
  if (!res.ok) throw new BlocklistError(`the feed answered ${res.status}`);

  const { csv, stopped } = await readRows(res);
  const hostnames = parseHostnames(csv);
  if (stopped) {
    const got = `${stopped} after ${Math.round(csv.length / 1024)} KB, ${hostnames.size} hosts`;
    if (hostnames.size < MIN_PARTIAL_ENTRIES) {
      throw new BlocklistError(`the download stopped part-way (${got})`);
    }
    console.warn(`URLhaus blocklist: using the part that arrived (${got})`);
  }
  return usable(hostnames);
}

async function fetchRecent(authKey: string): Promise<Set<string>> {
  const res = await fetch(URLHAUS_RECENT, {
    headers: { "User-Agent": USER_AGENT, "Auth-Key": authKey },
    signal: AbortSignal.timeout(RECENT_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new BlocklistError(`the feed answered ${res.status}`);

  const body = (await res.json()) as { urls?: unknown } | null;
  const hostnames = new Set<string>();
  for (const entry of Array.isArray(body?.urls) ? body.urls : []) {
    addHost(hostnames, String(entry?.url), String(entry?.url_status));
  }
  return usable(hostnames);
}

/**
 * The feed is never empty, so no hosts means an error page or a changed format.
 * Caching that would switch the list off for six hours and look like success.
 */
function usable(hostnames: Set<string>): Set<string> {
  if (hostnames.size === 0) throw new BlocklistError("the feed had no usable entries");
  return hostnames;
}

async function download(): Promise<string[]> {
  const authKey = process.env.URLHAUS_AUTH_KEY?.trim();
  if (!authKey) throw new BlocklistError("URLHAUS_AUTH_KEY is not set");

  try {
    return [...(await fetchExport(authKey))];
  } catch (exportErr) {
    const why = reasonFor(exportErr);
    try {
      const recent = await fetchRecent(authKey);
      console.warn(`URLhaus blocklist: using recent additions, ${recent.size} hosts (${why})`);
      return [...recent];
    } catch (recentErr) {
      throw new BlocklistError(`${why}; recent additions: ${reasonFor(recentErr)}`);
    }
  }
}

let retryAt = 0;
let inFlight: Promise<string[]> | null = null;

/** One attempt at a time, and none while backing off from a failure. */
function refresh(): Promise<string[]> {
  if (inFlight) return inFlight;
  if (Date.now() < retryAt) return Promise.reject(new BlocklistError("waiting to retry"));

  inFlight = download()
    .catch((err: unknown) => {
      retryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
      const reason = reasonFor(err);
      console.error(`URLhaus blocklist unavailable: ${reason}`);
      throw new BlocklistError(reason);
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

// Wrapped in unstable_cache so the expensive fetch + parse only runs once per
// TTL window across all concurrent requests, not once per request.
//
// Once a copy exists, a failed refresh keeps serving it, and Next logs that
// failure itself on each request that triggers one. The backoff above still
// limits the requests to abuse.ch; only the log line repeats.
const fetchBlocklist = unstable_cache(refresh, ["urlhaus-blocklist"], { revalidate: TTL_SECONDS });

/**
 * The set of malicious hostnames from the live URLhaus feed.
 *
 * Empty when the feed is unavailable or still downloading, and only then, so the
 * detector degrades rather than breaking the check flow. A caller that shows a
 * verdict should treat an empty set as "this check did not run" and say so on a
 * clean result.
 *
 * Call it while handling a request: a download that outlasts the wait is
 * finished with `after`, so the next caller finds the list ready.
 */
export async function getUrlhausBlocklist(): Promise<Set<string>> {
  const list = fetchBlocklist().then(
    (hostnames) => new Set(hostnames),
    () => new Set<string>(),
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), CALLER_WAIT_MS);
  });
  const ready = await Promise.race([list, waited]);
  clearTimeout(timer);
  if (ready) return ready;

  after(() => list);
  return new Set();
}
