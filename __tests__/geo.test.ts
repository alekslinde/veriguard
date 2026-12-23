// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { clientKeyFromHeaders, locationFromHeaders } from "@/lib/geo";

function headers(map: Record<string, string>): Headers {
  return new Headers(map);
}

describe("locationFromHeaders", () => {
  it("returns state + Australia for AU connections", () => {
    expect(
      locationFromHeaders(headers({ "x-vercel-ip-country": "AU", "x-vercel-ip-country-region": "NSW" })),
    ).toBe("NSW, Australia");
  });

  it("falls back to plain Australia for an unknown AU region", () => {
    expect(
      locationFromHeaders(headers({ "x-vercel-ip-country": "AU", "x-vercel-ip-country-region": "XX" })),
    ).toBe("Australia");
    expect(locationFromHeaders(headers({ "x-vercel-ip-country": "AU" }))).toBe("Australia");
  });

  it("returns country name only (no region) outside Australia", () => {
    expect(
      locationFromHeaders(headers({ "x-vercel-ip-country": "NZ", "x-vercel-ip-country-region": "AUK" })),
    ).toBe("New Zealand");
  });

  it("returns empty string when geo headers are absent or invalid", () => {
    expect(locationFromHeaders(headers({}))).toBe("");
    expect(locationFromHeaders(headers({ "x-vercel-ip-country": "evil<script>" }))).toBe("");
  });

  it("is case-insensitive on the country code", () => {
    expect(
      locationFromHeaders(headers({ "x-vercel-ip-country": "au", "x-vercel-ip-country-region": "vic" })),
    ).toBe("VIC, Australia");
  });
});

describe("clientKeyFromHeaders", () => {
  // This value keys the rate limiter on /api/check. A forged header must
  // collapse to "unknown" and share one bucket — anything that passes a loose
  // shape check lets an attacker mint unlimited distinct keys and walk through
  // the limiter entirely.
  function ip(value: string): string {
    return clientKeyFromHeaders(new Headers({ "x-forwarded-for": value }));
  }

  it("returns the first entry of a forwarding chain", () => {
    expect(ip("203.0.113.5, 70.41.3.18, 150.172.238.178")).toBe("203.0.113.5");
  });

  it("keys IPv4 callers by address", () => {
    expect(ip("8.8.8.8")).toBe("8.8.8.8");
    expect(ip("255.255.255.255")).toBe("255.255.255.255");
  });

  it("keys IPv6 callers by their /64, however the address is written", () => {
    const sameBlock = [
      "2001:db8:85a3:7::1",
      "2001:db8:85a3:7:ffff:ffff:ffff:ffff",
      "2001:0DB8:85A3:0007:0000:8a2e:0370:7334",
      "2001:db8:85a3:7::1%eth0",
    ];
    expect(new Set(sameBlock.map(ip))).toEqual(new Set(["2001:db8:85a3:7::/64"]));
    expect(ip("2001:db8:85a3:8::1")).toBe("2001:db8:85a3:8::/64");
    expect(ip("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ip("::1")).toBe("0:0:0:0::/64");
  });

  it("accepts the IPv4-mapped form dual-stack proxies emit", () => {
    // The same caller as the plain address, so the same budget.
    expect(ip("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(ip("::ffff:cb00:7105")).toBe("203.0.113.5");
    expect(ip("::ffff:203.0.113.6")).toBe("203.0.113.6");
    expect(ip("::ffff:999.0.113.5")).toBe("unknown");
  });

  it("rejects an over-long dotted string that is not an address", () => {
    // The regression: /^[\d.]+$/ accepted these, so 1.1.1.1.1, 1.1.1.1.2, …
    // each became a fresh rate-limit bucket.
    expect(ip("1.1.1.1.1")).toBe("unknown");
    expect(ip("1.1.1.1.2")).toBe("unknown");
    expect(ip("1.2.3")).toBe("unknown");
    expect(ip("....")).toBe("unknown");
  });

  it("rejects out-of-range and zero-padded octets", () => {
    expect(ip("999.1.1.1")).toBe("unknown");
    expect(ip("256.0.0.1")).toBe("unknown");
    expect(ip("01.1.1.1")).toBe("unknown");
  });

  it("rejects malformed IPv6", () => {
    expect(ip("2001:db8::1::2")).toBe("unknown");
    expect(ip("abc")).toBe("unknown");
    expect(ip("1:2")).toBe("unknown");
    expect(ip("1:2:3:4:5:6:7")).toBe("unknown");
  });

  it("returns unknown when the header is absent or empty", () => {
    expect(clientKeyFromHeaders(new Headers())).toBe("unknown");
    expect(ip("")).toBe("unknown");
  });

  it("gives every forged value the same bucket, never a fresh one", () => {
    const forged = ["1.1.1.1.1", "1.1.1.1.2", "9.9.9.9.9", "not-an-ip", "<script>"];
    expect(new Set(forged.map(ip))).toEqual(new Set(["unknown"]));
  });
});
