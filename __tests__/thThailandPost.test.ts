// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms } from "@veriguard/detect/scamDetector";

// A genuine Thailand Post tracking text linking to its own site scored
// 40/suspicious: the link plus the agency mention. thailandpost.co.th is now
// in TH's authorityOwnDomains, so the agency row stands down when every link
// is on it, as it does for postal operators in the full packs.

const agencyFlag = (flags: string[]) => flags.some((f) => f.startsWith("Claims to be from a government agency"));

describe("TH — Thailand Post's own tracking link", () => {
  it("does not read a genuine tracking text as impersonation", () => {
    // Probed 2026-12-13 against main: 40/suspicious.
    const r = checkSms(
      "Thailand Post: your parcel is out for delivery. Track: https://track.thailandpost.co.th/",
      undefined,
      "TH",
    );
    expect(agencyFlag(r.flags)).toBe(false);
    expect(r.verdict).not.toBe("suspicious");
    expect(r.verdict).not.toBe("likely_scam");
  });

  it.each([
    "Thailand Post: your parcel is held, pay the fee: https://thailandpost-fee.top/pay",
    "Thailand Post: your parcel is held. Pay at https://track.thailandpost.co.th/ or https://thp-fee.cyou/pay",
    "Thailand Post: your parcel is held. Pay at https://thailandpost.co.th.evil.top/pay",
  ])("still flags a lookalike or padded link: %s", (text) => {
    expect(agencyFlag(checkSms(text, undefined, "TH").flags)).toBe(true);
  });

  it("does not vouch for another agency linking there", () => {
    const r = checkSms("Revenue Department: refund at https://track.thailandpost.co.th/", undefined, "TH");
    expect(agencyFlag(r.flags)).toBe(true);
  });
});
