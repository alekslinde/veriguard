// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkCustom } from "@veriguard/detect/scamDetector";

// Coverage for four 2026-11-22 roadmap gaps.
//
// Two named fraudulent trading platforms, both from ASIC's own November 2026
// warnings:
//   #539 QUFC Exchange: ASIC investment scam alerts, impersonating Macquarie
//        Group with executives' names, images and AI-generated video.
//   #540 Loxaris: ASIC Investor Alert List 18 Nov 2026, passed to IOSCO
//        I-SCAN 19 Nov 2026.
// And two fine-and-penalty lures:
//   #541 US fake traffic-ticket / traffic-hearing texts (FTC, 14 Apr 2026).
//   #542 IE fake "unpaid Fixed Charge Notice" texts posing as Gardaí.
//
// Where the shipped behaviour differs from the filing:
// - #541 leaves out bare "traffic hearing", "traffic citation" and "pay your
//   traffic fine". Courts send genuine reminders in exactly those words, often
//   with a link that already scores 15, so each one tipped a genuine reminder
//   to suspicious. The unpaid-ticket chase, the FTC's "notice of traffic
//   hearing" and the licence threat are listed instead.
// - #542 leaves out bare "fixed charge notice", ordinary in Irish news
//   ("Gardaí issued 1,200 fixed charge notices"), for the unpaid and
//   outstanding forms. "unpaid fixed charge notice" also covers the filed
//   phrase of the same name.

const platformFlag = (flags: string[], name: string) =>
  flags.some((f) => f.includes("Named fraudulent investment platform") && f.toLowerCase().includes(name));
const urgencyFlag = (flags: string[]) => flags.find((f) => f.startsWith("Urgency language detected"));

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

describe("#541 US — fake traffic-ticket and traffic-hearing texts", () => {
  it("raises the FTC's QR notice and the linked variant", () => {
    // Probed 2026-12-02 against main: suspicious 20 (the QR prompt alone) and
    // suspicious 40 (link and agency, no wording signal).
    const notice = checkSms(
      "NOTICE OF TRAFFIC HEARING. Case No. 2026-TR-48213. You have an unpaid traffic violation. Your hearing is scheduled for Dec 9 at 10:00 AM. Attend the hearing, or pay the fine now to avoid court. Failure to respond may result in a default judgment, additional fines and enforcement actions. Scan the QR code to pay.",
      undefined,
      "US",
    );
    expect(urgencyFlag(notice.flags)).toContain("notice of traffic hearing");
    expect(notice.score).toBeGreaterThan(20);

    const linked = checkSms(
      "Texas Department of Motor Vehicles: You have an unpaid traffic ticket. Pay your traffic fine by Dec 5 to avoid license suspension: https://txdmv-pay.top",
      undefined,
      "US",
    );
    expect(urgencyFlag(linked.flags)).toContain("unpaid traffic ticket");
    expect(linked.verdict).toBe("likely_scam");
  });

  it("raises the plain-text licence threat with no link at all", () => {
    const r = checkSms(
      "Final Notice: you have an outstanding traffic ticket. If you fail to pay by Dec 4, we will suspend driving privileges for 30 days.",
      undefined,
      "US",
    );
    expect(r.verdict).toBe("suspicious");
  });

  it("leaves genuine court reminders where they were", () => {
    // Each probed 2026-12-02 against main at the same score.
    for (const [text, score] of [
      ["Reminder from Travis County Justice Court: your traffic hearing for citation #A1234567 is on 12/09/2026 at 9:00 AM. Details: https://www.traviscountytx.gov/justices-of-peace", 15],
      ["Harris County JP Court: You have a court date on Dec 9 at 8:30 AM for your traffic citation. To view your case or pay online visit https://www.jp.hctx.net. Reply STOP to opt out.", 15],
      ["City of Phoenix Municipal Court reminder: your traffic citation is due Dec 12. You can pay your traffic fine online at phoenix.gov/court or attend your traffic hearing on Dec 15.", 0],
    ] as const) {
      const r = checkSms(text, undefined, "US");
      expect(urgencyFlag(r.flags), text).toBeFalsy();
      expect(r.score, text).toBe(score);
      expect(r.verdict, text).toBe("safe");
    }
  });
});

describe("#542 IE — fake unpaid Fixed Charge Notice texts", () => {
  it("raises the plain-text lure", () => {
    // Probed 2026-12-02 against main: safe 0.
    const r = checkSms(
      "Garda notice: you have an unpaid fixed charge notice for speeding. Pay today to avoid a court summons.",
      undefined,
      "IE",
    );
    expect(urgencyFlag(r.flags)).toContain("unpaid fixed charge notice");
    expect(r.verdict).toBe("suspicious");
  });

  it("reaches likely_scam with a link, alongside the Garda no-link sender (#553)", () => {
    const r = checkSms(
      "An Garda Siochana: Your Fixed Charge Notice (FCN) remains unpaid. Pay within 48 hours to avoid court: https://fcn-garda.info/pay",
      undefined,
      "IE",
    );
    expect(urgencyFlag(r.flags)).toContain("fcn");
    expect(r.verdict).toBe("likely_scam");
  });

  it("matches FCN only as a whole word", () => {
    expect(urgencyFlag(checkSms("Your FCNB statement is ready to view in the app.", undefined, "IE").flags)).toBeFalsy();
  });

  it("leaves Irish news about fixed charge notices safe", () => {
    const r = checkSms(
      "Gardai issued 1,200 fixed charge notices for speeding over the bank holiday weekend, a Garda spokesperson said.",
      undefined,
      "IE",
    );
    expect(r.verdict).toBe("safe");
  });
});
