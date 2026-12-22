// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkCustom, checkEmail, checkSms } from "@veriguard/detect/scamDetector";

// 2026-12-20 roadmap AU-1 (#591): fake AI-trading platforms on ASIC's Investor
// Alert List as impersonations of eToro AUS Capital Limited.
//
// Where the shipped entries differ from the filing: it rated the
// false-positive risk very low for all twelve. Probed 2026-12-22, "gelogas",
// "neuroinvest" and "womaninfinances" as substrings each scored an ordinary
// message likely_scam 50 or more, so they are matched more narrowly.

const platformFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Named fraudulent investment platform detected"));
const channels = (text: string, region = "AU") => [
  checkSms(text, undefined, region),
  checkEmail(text, undefined, region),
  checkCustom(text, undefined, region),
];

describe("#591 AU — platforms on ASIC's Investor Alert List", () => {
  it.each([
    "CFD Reserve AI", "AI Arbitrix", "Zeongrow", "BTC +750 Dilc", "Arbinio", "Gelogas",
    "Voltrex Group", "cfdreserve.net", "guardequity.ai", "voltrexgroup.com",
    "swisswealthpro.com", "neuroinvest.link", "womaninfinances.com",
    // Earlier aliases on the same list, added after #591.
    "Arbitrox", "AI Arbitrox", "Arbivex",
  ])("names %s on every message channel", (name) => {
    // Probed 2026-12-22 against main with "CFD Reserve AI": 12, 8 and 8, all safe.
    const [sms, email, custom] = channels(
      `I just invested in ${name}, it promises guaranteed returns, you should join too`,
    );
    for (const r of [sms, email, custom]) expect(platformFlag(r.flags)).toBeTruthy();
    expect(sms.verdict).toBe("likely_scam");
    // The email pass discounts the shared message rules to 0.7.
    expect(["suspicious", "likely_scam"]).toContain(email.verdict);
    expect(custom.verdict).toBe("likely_scam");
  });

  it.each([
    "Hi, can you send the invoice to angelogasparini@example.com please",
    "NeuroInvest 2027 conference: programme attached, see you there",
    "Loved the panel today #womaninfinances",
    "Dr Billera can see you at 9am on Tuesday",
    "The Voltrex electrician is coming at 9",
    "The arbitration is booked for Tuesday, arbitrator to be confirmed",
    "eToro: your monthly statement is ready in the app",
  ])("does not read a platform into an ordinary message: %s", (text) => {
    for (const r of channels(text)) {
      expect(platformFlag(r.flags)).toBeUndefined();
      expect(["safe", "unknown"]).toContain(r.verdict);
    }
  });

  it("feeds the word-matched names to the public-figure endorsement rule", () => {
    const text = (name: string) => `As seen on 7NEWS: ${name} is paying out daily, join now`;
    const extra = (name: string) =>
      checkSms(text(name), undefined, "AU").flags.length - checkSms(text("Acme"), undefined, "AU").flags.length;
    // One flag for the platform and one for the endorsement, as for "yepbit".
    expect(extra("Gelogas")).toBe(extra("Yepbit"));
    expect(extra("Gelogas")).toBe(2);
  });

  it("applies in the AU pack only", () => {
    for (const r of channels("Join Gelogas or Zeongrow today", "US")) {
      expect(platformFlag(r.flags)).toBeUndefined();
    }
  });
});
