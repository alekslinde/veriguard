// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Coarse submission location, derived from the platform's geo headers
// (set by Vercel's edge from the connecting IP). The IP itself is used only
// transiently for rate limiting and is NEVER stored — this string is the only
// location data that reaches the database.
//
// Granularity is deliberately coarse:
//   · Australia  → state/territory ("NSW, Australia")
//   · elsewhere  → country only    ("United Kingdom")
// City-level data is available in the headers but intentionally unused — a
// small town plus a scam report could identify the reporter.

const AU_REGIONS = new Set(["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]);

/**
 * ISO 3166-1 alpha-2 country code from the platform geo headers, or "" when
 * absent or malformed.
 *
 * Separate from locationFromHeaders: this feeds region-pack selection, which
 * needs a machine-readable code, while locationFromHeaders produces the coarse
 * human-readable string that gets stored. Callers must treat "" as "unknown"
 * and fall back to the default region — geo headers are absent in local dev and
 * behind some privacy proxies.
 */
export function countryFromHeaders(headers: Headers): string {
  const country = (headers.get("x-vercel-ip-country") ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : "";
}

export function locationFromHeaders(headers: Headers): string {
  const country = countryFromHeaders(headers);
  if (!country) return "";

  if (country === "AU") {
    const region = (headers.get("x-vercel-ip-country-region") ?? "").toUpperCase();
    return AU_REGIONS.has(region) ? `${region}, Australia` : "Australia";
  }

  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(country) ?? country;
  } catch {
    return country;
  }
}

/**
 * Rate-limiting key for the caller, or "unknown" when the platform's forwarding
 * header is absent or malformed. Transient only — never stored, and never
 * written to the database (see the note at the top of this file).
 *
 * An IPv4 caller is keyed by address. An IPv6 caller is keyed by its /64, the
 * smallest block a network hands out: every address in it belongs to the same
 * household or machine, which can use a new one for each request. The people
 * behind one /64 share a budget, as those behind one IPv4 router do.
 *
 * `x-forwarded-for` can carry a comma-separated chain; the first entry is the
 * originating client. Values that don't look like an IPv4 or IPv6 address are
 * treated as "unknown" rather than trusted, so a spoofed header degrades to
 * sharing one bucket instead of forging a fresh one per request.
 *
 * Takes Headers rather than NextRequest so this stays framework-free and
 * usable from any route handler or worker.
 */
// Structural validation, not a full IP parse. A forged value must collapse to
// "unknown" and share one bucket — a loose shape check would let distinct
// keys walk straight through the rate limiter it feeds.
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
// IPv6 in any of its forms, including "::" compression. IPV6_MAPPED is the
// IPv4-mapped form (::ffff:203.0.113.5) that dual-stack proxies emit.
const IPV6 = /^(?=.*:)(?!.*::.*::)(([0-9a-f]{1,4})?(:([0-9a-f]{1,4})?){1,7}|::)(%[0-9a-z]+)?$/i;
const IPV6_MAPPED = /^::ffff:((?:\d{1,3}\.){3}\d{1,3})$/i;

/** The /64 an IPv6 address sits in, or null if it is not a real address. */
function ipv6Network(ip: string): string | null {
  let host: string;
  try {
    // The URL parser validates the address and gives every spelling of it the
    // same form: lower case, no leading zeros, one "::".
    host = new URL(`http://[${ip.replace(/%.*$/, "")}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = host.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = Array<string>(8 - left.length - right.length).fill("0");
  const groups = [...left, ...zeros, ...right];
  // An IPv4 address written in hex (::ffff:cb00:7105) is still that one address.
  if (groups.slice(0, 5).every((g) => g === "0") && groups[5] === "ffff") {
    const [high, low] = groups.slice(6).map((g) => parseInt(g, 16));
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

export function clientKeyFromHeaders(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) {
    const ip = fwd.split(",")[0].trim();
    const ipv4 = IPV6_MAPPED.exec(ip)?.[1] ?? ip;
    if (IPV4.test(ipv4)) return ipv4;
    if (IPV6.test(ip)) return ipv6Network(ip) ?? "unknown";
  }
  return "unknown";
}
