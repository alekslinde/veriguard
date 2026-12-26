// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkUrl } from "@veriguard/detect/scamDetector";

// Coverage for three 2026-12-06 roadmap brand gaps: #567 (AU CommSec), #568
// (US "AT&T" spelling) and #570 (AU cloned retail storefronts).
//
// Where the shipped behaviour differs from the filing:
// - #570 rated all four retailer names as free of collisions. "aldi" and
//   "ikea" are not: they sit inside geraldine, rinaldi and mikeallen. They are
//   matched as whole label words instead, which still catches the squat shape.

const brandFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Says it's from a well-known company"));
const squatFlag = (flags: string[], brand: string) =>
  flags.find((f) => f.startsWith(`Uses the name "${brand}" in a web address`));

describe("#567 AU — CommSec impersonation", () => {
  it("flags a CommSec lure with a lookalike link", () => {
    // Probed 2026-12-13 against main: no brand signal.
    const r = checkSms(
      "CommSec: unusual login detected on your trading account. Verify now at https://commsec-secure.top/login",
      undefined,
      "AU",
    );
    expect(brandFlag(r.flags)).toBeTruthy();
    expect(r.verdict).toBe("likely_scam");
  });

  it("flags CommSec in a lookalike domain and leaves the real site clean", () => {
    expect(squatFlag(checkUrl("https://commsec-login.top/", undefined, "AU").flags, "commsec")).toBeTruthy();
    expect(checkUrl("https://www.commsec.com.au/", undefined, "AU").verdict).toBe("safe");
  });

  it("leaves a genuine CommSec notice safe", () => {
    const r = checkSms("CommSec: your trade confirmation for BHP is available in the app.", undefined, "AU");
    expect(r.verdict).toBe("safe");
  });
});

describe("#568 US — the AT&T spelling", () => {
  const lure = (brand: string) =>
    `${brand}: your reward points expire today. Redeem now at http://rewards-claim.top/x`;

  it("gives AT&T the same brand signal as ATT", () => {
    // Probed 2026-12-06 against main: AT&T 59 with no brand signal, ATT 79.
    const amp = checkSms(lure("AT&T"), undefined, "US");
    const bare = checkSms(lure("ATT"), undefined, "US");
    expect(brandFlag(amp.flags)).toBeTruthy();
    expect(amp.score).toBe(bare.score);
  });

  it("does not fire inside a longer word", () => {
    const r = checkSms("I said that&t was fine, see you at 5", undefined, "US");
    expect(brandFlag(r.flags)).toBeUndefined();
  });

  it("leaves a genuine AT&T bill notice safe", () => {
    const r = checkSms("AT&T: your bill for December is ready. View it in the myAT&T app.", undefined, "US");
    expect(r.verdict).toBe("safe");
  });
});

describe("#570 AU — cloned retail storefronts", () => {
  it.each([
    ["https://jbhifi-blackfriday.shop/", "jbhifi"],
    ["https://harrisfarm-sale.top/", "harrisfarm"],
    ["https://aldi-specials.shop/", "aldi"],
    ["https://ikea-sale.top/", "ikea"],
  ])("flags %s as impersonating %s", (url, brand) => {
    const r = checkUrl(url, undefined, "AU");
    expect(squatFlag(r.flags, brand)).toBeTruthy();
    expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    "https://www.jbhifi.com.au/",
    "https://www.harrisfarm.com.au/",
    "https://www.aldi.com.au/",
    "https://www.ikea.com/au/en/",
  ])("leaves the retailer's own site %s safe", (url) => {
    expect(checkUrl(url, undefined, "AU").verdict).toBe("safe");
  });

  it.each([
    "https://geraldine.com.au/",
    "https://www.rinaldi.com.au/",
    "https://mikeallen.com/",
  ])("does not read %s as a retailer squat", (url) => {
    const r = checkUrl(url, undefined, "AU");
    expect(r.flags.some((f) => f.includes("in a web address that isn't theirs"))).toBe(false);
  });
});
