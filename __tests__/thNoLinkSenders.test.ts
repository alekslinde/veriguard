// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms } from "@veriguard/detect/scamDetector";
import { resolveRegionPack } from "@veriguard/detect/regions";

// #569: Thailand's government says its agencies send no links by SMS or email
// in any case, so an agency-branded text carrying a link earns the no-link
// flag. TH is a `minimal` pack; it may carry this only because the policy is
// cited from the government's own site (see coverage.test.ts).

const TH = resolveRegionPack("TH");
const noLinkFlag = (flags: string[]) => flags.includes(TH.noLinkSendersFlag);

describe("#569 TH — agencies that send no links", () => {
  it.each([
    "Revenue Department: you are owed a tax refund of 4,850 baht. Claim it at https://rd-refund.top/claim",
    "Royal Thai Police: a case has been opened against your ID card. Respond at https://police-case.cyou/verify",
    "Bank of Thailand: your account is under review. Confirm your details: https://bot-verify.help",
  ])("flags a linked SMS from an agency: %s", (text) => {
    // Probed 2026-12-13 against main: no no-link flag (the TH list was empty).
    expect(noLinkFlag(checkSms(text, undefined, "TH").flags)).toBe(true);
  });

  it("does not flag the same agency without a link", () => {
    const r = checkSms("Revenue Department: the filing deadline is 31 March.", undefined, "TH");
    expect(noLinkFlag(r.flags)).toBe(false);
  });

  it("leaves Thailand Post out: a state enterprise, not an agency", () => {
    expect(TH.noLinkSenders).not.toContain("thailand post");
    const r = checkSms("Thailand Post: your parcel is out for delivery. Track: https://track.thailandpost.co.th/", undefined, "TH");
    expect(noLinkFlag(r.flags)).toBe(false);
  });

  it("does not carry the claim into another region", () => {
    const r = checkSms("Revenue Department: claim your refund at https://rd-refund.top/claim", undefined, "SG");
    expect(noLinkFlag(r.flags)).toBe(false);
  });

  it("keeps the list inside authorityMentions, as the flag copy requires", () => {
    for (const name of TH.noLinkSenders) expect(TH.authorityMentions).toContain(name);
  });
});
