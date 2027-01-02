// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Fetching the URLhaus feed: what is asked for, what is kept, and what happens
// when it does not arrive.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// A pass-through, so each call reaches the loader. The caching itself is Next's.
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

// Work handed over to run after the response.
const { afterResponse } = vi.hoisted(() => ({ afterResponse: [] as (() => Promise<unknown>)[] }));
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterResponse.push(work) }));

const KEY = "test-auth-key-0123456789";
const row = (url: string, status = "online") =>
  `"1","2026-12-01 00:00:00","${url}","${status}","","malware_download","","",""`;
const feed = (...rows: string[]) =>
  new Response(["# id,dateadded,url,url_status,last_online,threat,tags,urlhaus_link,reporter", ...rows].join("\n"));

let fetchMock: ReturnType<typeof vi.fn>;
let logged: ReturnType<typeof vi.spyOn>;
let getUrlhausBlocklist: () => Promise<Set<string>>;
let parseHostnames: (csv: string) => Set<string>;

beforeEach(async () => {
  afterResponse.length = 0;
  vi.resetModules(); // the backoff is module state
  vi.useFakeTimers();
  vi.stubEnv("URLHAUS_AUTH_KEY", KEY);
  fetchMock = vi.fn(async () => feed(row("http://evil.example/a.exe")));
  vi.stubGlobal("fetch", fetchMock);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  ({ getUrlhausBlocklist, parseHostnames } = await import("@/lib/urlhausBlocklist"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the request", () => {
  it("uses the keyed export and returns its hosts", async () => {
    expect([...(await getUrlhausBlocklist())]).toEqual(["evil.example"]);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `https://urlhaus-api.abuse.ch/v2/files/exports/${KEY}/recent.csv`,
    );
    // The URL holds the key, so Next must not store the response under it.
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
  });

  it("asks for nothing, and says why, when no key is configured", async () => {
    vi.stubEnv("URLHAUS_AUTH_KEY", "");
    expect((await getUrlhausBlocklist()).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(String(logged.mock.calls[0])).toContain("URLHAUS_AUTH_KEY is not set");
  });

  it("shares one request between concurrent callers", async () => {
    await Promise.all([getUrlhausBlocklist(), getUrlhausBlocklist(), getUrlhausBlocklist()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("a slow feed", () => {
  const slow = (ms: number) => () =>
    new Promise<Response>((resolve) => setTimeout(() => resolve(feed(row("http://evil.example/"))), ms));

  it("is waited for when it takes under two seconds", async () => {
    fetchMock.mockImplementation(slow(1_900));
    const answer = getUrlhausBlocklist();
    await vi.advanceTimersByTimeAsync(1_900);
    expect((await answer).has("evil.example")).toBe(true);
    expect(afterResponse).toHaveLength(0);
  });

  it("doesn't hold up the answer, and is finished after the response", async () => {
    fetchMock.mockImplementation(slow(40_000));
    const answered = vi.fn();
    const answer = getUrlhausBlocklist().then((list) => (answered(), list));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(answered).toHaveBeenCalled();
    expect((await answer).size).toBe(0);

    expect(afterResponse).toHaveLength(1);
    const finished = afterResponse[0]();
    await vi.advanceTimersByTimeAsync(38_000);
    expect(await finished).toEqual(new Set(["evil.example"]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged).not.toHaveBeenCalled();
  });

  it("gets 35 seconds for the export and 15 more for the recent additions", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockImplementation(async () => new Response("gone", { status: 410 }));
    await getUrlhausBlocklist();
    expect(limit.mock.calls).toEqual([[35_000], [15_000]]);
  });

  it("leaves room for that in every route that asks for the list", async () => {
    const { readFileSync } = await import("node:fs");
    for (const route of ["check", "inbound", "blocklist"]) {
      expect(readFileSync(`app/api/${route}/route.ts`, "utf8")).toContain("export const maxDuration = 60;");
    }
  });

  it("says so when the download stops part-way", async () => {
    const cut = new ReadableStream({ start: (c) => c.error(new DOMException("timed out", "TimeoutError")) });
    fetchMock.mockImplementation(async () => new Response(cut));
    expect((await getUrlhausBlocklist()).size).toBe(0);
    expect(String(logged.mock.calls[0])).toContain("the download stopped part-way (TimeoutError after 0 KB, 0 hosts)");
  });

  /** Sends the text, then fails the way a timed-out download does. */
  const cutAfter = (text: string) => async () => {
    let sent = false;
    return new Response(new ReadableStream({
      pull(c) {
        if (sent) return c.error(new DOMException("timed out", "TimeoutError"));
        sent = true;
        c.enqueue(new TextEncoder().encode(text));
      },
    }));
  };
  const rows = (n: number) => Array.from({ length: n }, (_, i) => row(`http://evil${i}.example/`)).join("\n");

  it("keeps the whole rows that arrived, and drops the one cut short", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cutRow = row("http://cut.example/").slice(0, -12);
    fetchMock.mockImplementation(cutAfter(`${rows(100)}\n${cutRow}`));
    const list = await getUrlhausBlocklist();
    expect(list.size).toBe(100);
    expect(list.has("cut.example")).toBe(false);
    expect(String(warned.mock.calls[0])).toContain("100 hosts");
    expect(JSON.stringify(warned.mock.calls)).not.toContain(KEY);
    expect(logged).not.toHaveBeenCalled();
  });

  it("treats a few rows as a failure, so they don't stand in for the list", async () => {
    fetchMock.mockImplementation(cutAfter(rows(99) + "\n"));
    expect((await getUrlhausBlocklist()).size).toBe(0);
    expect(String(logged.mock.calls[0])).toContain("99 hosts");
  });
});

describe("the recent additions", () => {
  const recent = (...urls: unknown[]) => Response.json({ query_status: "ok", urls });
  let warned: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("stand in for an export that fails, online hosts only", async () => {
    fetchMock
      .mockImplementationOnce(async () => new Response("busy", { status: 503 }))
      .mockImplementationOnce(async () => recent(
        { url: "http://Evil.example/a", url_status: "online" },
        { url: "http://down.example/a", url_status: "offline" },
        { url: "https://github.com/someone/x.exe", url_status: "online" },
        { url: "not a url", url_status: "online" },
        null,
      ));
    expect([...(await getUrlhausBlocklist())]).toEqual(["evil.example"]);

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("https://urlhaus-api.abuse.ch/v1/urls/recent/");
    expect(init).toMatchObject({ cache: "no-store", headers: { "Auth-Key": KEY } });
    expect(String(warned.mock.calls[0])).toContain("using recent additions, 1 hosts (the feed answered 503)");
    expect(JSON.stringify(warned.mock.calls)).not.toContain(KEY);
    expect(logged).not.toHaveBeenCalled();
  });

  it("aren't asked for when the export arrives", async () => {
    await getUrlhausBlocklist();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an empty list", async () => recent(), "the feed had no usable entries"],
    ["a null body", async () => Response.json(null), "the feed had no usable entries"],
    ["an error page", async () => new Response("<html>"), "the request failed (SyntaxError)"],
  ])("count as a failure on %s, and the log gives both reasons", async (_label, reply, reason) => {
    fetchMock.mockImplementationOnce(async () => new Response("busy", { status: 503 })).mockImplementationOnce(reply);
    expect((await getUrlhausBlocklist()).size).toBe(0);
    expect(String(logged.mock.calls[0])).toContain(`the feed answered 503; recent additions: ${reason}`);
  });
});

describe("a feed that does not arrive", () => {
  const failures: [string, () => Promise<Response>][] = [
    ["a refusal", async () => new Response("gone", { status: 410 })],
    ["an error page with a 200", async () => new Response("<html>nope</html>")],
    // Node quotes the URL in some of its own errors, and the URL holds the key.
    ["a thrown error naming the URL", async (...args: unknown[]) => {
      throw new TypeError(`Failed to parse URL from ${String(args[0])}`);
    }],
  ];

  it.each(failures)("logs %s once, without the key, and waits before retrying", async (_label, reply) => {
    fetchMock.mockImplementation(reply);

    for (let i = 0; i < 5; i++) expect((await getUrlhausBlocklist()).size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2); // the export, then the recent additions
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(KEY);

    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    fetchMock.mockImplementation(async () => feed(row("http://evil.example/")));
    expect((await getUrlhausBlocklist()).has("evil.example")).toBe(true);
  });
});

describe("parsing", () => {
  it("keeps online entries only, and survives a malformed row", () => {
    const csv = [row("http://up.example/"), row("http://down.example/", "offline"), row("not a url"), "junk"];
    expect([...parseHostnames(csv.join("\n"))]).toEqual(["up.example"]);
  });

  it("follows the header when the columns move", () => {
    const csv = '# id,url_status,url\n"1","online","http://moved.example/x"';
    expect([...parseHostnames(csv)]).toEqual(["moved.example"]);
  });

  it("leaves out hosts anyone can upload to, but not the subdomains they hand out", () => {
    // One bad file on a shared host would otherwise put every link to it at 70.
    const csv = [
      row("https://github.com/someone/repo/releases/x.exe"),
      row("https://DRIVE.google.com/uc?id=1"),
      row("https://evil.github.io/x"),
      row("https://bucket.s3.amazonaws.com/x"),
    ];
    expect([...parseHostnames(csv.join("\n"))]).toEqual(["evil.github.io", "bucket.s3.amazonaws.com"]);
  });
});
