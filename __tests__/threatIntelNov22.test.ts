// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkCustom } from "@veriguard/detect/scamDetector";

// Coverage for two named fraudulent trading platforms from the 2026-11-22
// roadmap, both from ASIC's own November 2026 warnings:
//   #539 QUFC Exchange: ASIC investment scam alerts, impersonating Macquarie
//        Group with executives' names, images and AI-generated video.
//   #540 Loxaris: ASIC Investor Alert List 18 Nov 2026, passed to IOSCO
//        I-SCAN 19 Nov 2026.

const platformFlag = (flags: string[], name: string) =>
  flags.some((f) => f.includes("Named fraudulent investment platform") && f.toLowerCase().includes(name));

describe("#539 AU — named fraudulent platform QUFC Exchange", () => {
  const LURE =
    "Macquarie-backed QUFC Exchange: guaranteed 8% weekly returns. Our AI trading desk does the work, start with just $250.";

  it("flags the named platform and reaches likely_scam", () => {
    // Probed 2026-12-01 against main: safe 10 (checkCustom), platform unmatched.
    const r = checkCustom(LURE, undefined, "AU");
    expect(platformFlag(r.flags, "qufc")).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it("matches across a line break and in the glued domain form", () => {
    for (const text of [
      "Sign up with QUFC\nExchange today, guaranteed returns.",
      "Withdraw your profits at qufcexchange.com/portal",
    ]) {
      expect(platformFlag(checkSms(text, undefined, "AU").flags, "qufc"), text).toBe(true);
    }
  });

  it("does not fire on the bare letters, which other organisations use", () => {
    // "QUFC" alone is also how some university football clubs abbreviate
    // themselves; only the platform's full name is matched.
    const r = checkSms("QUFC training is on Saturday at 9, bring boots.", undefined, "AU");
    expect(platformFlag(r.flags, "qufc")).toBe(false);
  });
});

describe("#540 AU — named fraudulent platform Loxaris", () => {
  const LURE =
    "Loxaris support: your withdrawal of $4,800 is on hold. Pay the 15% release fee today to receive your funds.";

  it("flags the named platform and reaches likely_scam", () => {
    // Probed 2026-12-01 against main: safe 8 (checkCustom), platform unmatched.
    const r = checkCustom(LURE, undefined, "AU");
    expect(platformFlag(r.flags, "loxaris")).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it("matches the platform's domain", () => {
    const r = checkSms("Log in at loxaris.net to see your balance.", undefined, "AU");
    expect(platformFlag(r.flags, "loxaris")).toBe(true);
  });
});
