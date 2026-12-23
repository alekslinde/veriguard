// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The known-malicious-host list, fetched for a long-lived process.
//
// The data is URLhaus, from abuse.ch. It is read from veriguard.app rather than
// from abuse.ch because their export needs a personal key, which a published
// package cannot carry and should not ask every user to register for. The
// website already fetches it once for everyone and publishes the hostnames as
// hashes, which is also what the browser extension reads.
//
// The request is the same for every copy of this server: a fixed URL, no query
// and no body. It says that a client wants the list, and nothing about what is
// being checked. __tests__/mcpServer.test.ts enforces that.

import type { HostLookup } from "@veriguard/detect/engineTypes";
import { hashedHostLookup, HOST_HASH_ALGORITHM } from "@veriguard/detect/hostHash";

const BLOCKLIST_URL = "https://veriguard.app/api/blocklist";

/** Matches the website's window, so the two surfaces see the same feed age. */
const TTL_MS = 6 * 60 * 60 * 1000;

/** Bounds memory on a malformed response; the real list caps at 5000. */
const MAX_ENTRIES = 20_000;

/** A fetch of the feed that hangs must not wedge the server's first check. */
const FETCH_TIMEOUT_MS = 10_000;

/**
 * How long to wait after a failed refresh before trying again.
 *
 * Shorter than the TTL, because a transient failure should not cost six hours
 * of blocklist coverage, and long enough that a sustained outage is not
 * hammered. One minute also bounds the worst case a user can feel: at most one
 * FETCH_TIMEOUT_MS wait per minute rather than one per tool call.
 */
const RETRY_AFTER_FAILURE_MS = 60_000;

/**
 * The hashes in a response, or null when it is not one this client can use.
 *
 * An unknown algorithm is refused rather than stored: hashes from another
 * scheme match nothing, which looks exactly like a list with no bad news. An
 * empty list is refused because the server sends one when it has no copy itself.
 */
function parseHashes(body: unknown): string[] | null {
  const { algorithm, hashes } = (body ?? {}) as { algorithm?: unknown; hashes?: unknown };
  if (algorithm !== HOST_HASH_ALGORITHM || !Array.isArray(hashes)) return null;
  const usable = hashes
    .filter((hash): hash is string => typeof hash === "string" && /^[0-9a-f]+$/.test(hash))
    .slice(0, MAX_ENTRIES);
  return usable.length > 0 ? usable : null;
}

/**
 * A blocklist that refreshes in the background and never blocks a check.
 *
 * `has` is synchronous and total, per the HostLookup contract: before the first
 * fetch lands it answers false for everything. That is the right failure mode —
 * a missing blocklist costs one signal on a host that other rules still score,
 * whereas making the scorer wait on a network round trip would put a remote
 * server's availability in the path of every check.
 *
 * A failed refresh keeps serving the previous copy rather than emptying it. The
 * feed being briefly unreachable is not evidence that its entries became safe.
 */
export class RemoteBlocklist implements HostLookup {
  #lookup: HostLookup | null = null;
  #size = 0;
  #fetchedAt = 0;
  /** When the last attempt failed, so a dead feed is not retried every call. */
  #failedAt = 0;
  #inFlight: Promise<void> | null = null;

  has(hostname: string): boolean {
    return this.#lookup?.has(hostname) ?? false;
  }

  /** Entries currently loaded. Zero before the first successful refresh. */
  get size(): number {
    return this.#size;
  }

  /** Whether a usable copy is loaded, for the server's startup log. */
  get ready(): boolean {
    return this.#fetchedAt > 0;
  }

  /**
   * Refresh if the copy is older than the TTL and we are not backing off.
   *
   * Concurrent callers share one in-flight request: the server calls this
   * before each check, and a burst of tool calls must not become a burst of
   * requests to the list.
   */
  async refreshIfStale(): Promise<void> {
    if (Date.now() - this.#fetchedAt < TTL_MS) return;
    // A failed attempt is remembered, or every call retries. See #failedAt.
    if (Date.now() - this.#failedAt < RETRY_AFTER_FAILURE_MS) return;
    if (this.#inFlight) return this.#inFlight;

    this.#inFlight = this.#refresh().finally(() => {
      this.#inFlight = null;
    });
    return this.#inFlight;
  }

  async #refresh(): Promise<void> {
    try {
      const res = await fetch(BLOCKLIST_URL, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { "User-Agent": "veriguard-mcp (scam-detection tool)" },
      });
      if (!res.ok) return this.#fail();

      // Not a list this client can use. Keeping the previous copy is safer than
      // trusting it.
      const hashes = parseHashes(await res.json());
      if (!hashes) return this.#fail();

      this.#lookup = hashedHostLookup(hashes);
      this.#size = hashes.length;
      this.#fetchedAt = Date.now();
      this.#failedAt = 0;
    } catch {
      // Unreachable or timed out. Keep whatever we had; see the class comment.
      this.#fail();
    }
  }

  /**
   * Record a failed attempt so the next calls do not retry immediately.
   *
   * Without this, a stale copy plus an unreachable feed means every tool call
   * re-issues the fetch and waits up to FETCH_TIMEOUT_MS before answering,
   * because only success advanced the clock. A remote list being down for
   * longer than the TTL is an ordinary condition, not an exotic one, and the
   * cost landed on the person waiting for a verdict.
   */
  #fail(): void {
    this.#failedAt = Date.now();
  }
}
