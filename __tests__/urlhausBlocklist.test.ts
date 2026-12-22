// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Fetching the URLhaus feed: what is asked for, what is kept, and what happens
// when it does not arrive.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// A pass-through, so each call reaches the loader. The caching itself is Next's.
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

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
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
