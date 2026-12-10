// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail } from "@veriguard/detect/scamDetector";

// Coverage for two 2026-11-29 roadmap gaps: #548 (AU EasyPark parking-payment
// smishing) and #549 (fake-CEO payment fraud telling staff to keep a transfer
// from colleagues).
//
// Where the shipped behaviour differs from the filing:
// - #549 does not add "keep this transaction confidential" or "outside counsel
//   will be in touch". Both are ordinary in genuine M&A and legal mail, and
//   the second is not a secrecy instruction at all. The filed phrase "do not
//   discuss this transfer with colleagues" is covered by "do not discuss this
//   transfer", which matches inside it.
// - #549 shares the scam-coaching rule's single +30 and gets its own wording,
//   since keeping a transfer from colleagues is not keeping it from the bank.

const brandFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Claims to be from a well-known company"));
const secrecyFlag = (flags: string[]) => flags.find((f) => f.startsWith("Tells you to keep this transfer secret"));
const bankCoachingFlag = (flags: string[]) => flags.find((f) => f.startsWith("Tells you to keep this from your bank"));

describe("#548 AU — EasyPark parking-payment smishing", () => {
  it("flags EasyPark glued into a lookalike domain and reaches likely_scam", () => {
    // Probed 2026-12-02 against main: suspicious 35 for both, no brand signal.
    for (const text of [
      "EasyPark: Your parking payment failed and your account will be suspended. Update your card details now: https://easypark-au-billing.com",
      "EasyPark: we could not process your parking fee. Avoid a penalty, pay today at https://easyparkanz.help/pay",
    ]) {
      const r = checkSms(text, undefined, "AU");
      expect(brandFlag(r.flags), text).toBeTruthy();
      expect(r.verdict, text).toBe("likely_scam");
    }
  });

  it("leaves a genuine EasyPark ANZ reminder safe", () => {
    const r = checkSms("EasyPark ANZ: Your parking in zone 1234 ends in 10 minutes. Extend in the app.", undefined, "AU");
    expect(r.verdict).toBe("safe");
  });
});

describe("#549 base — fake-CEO transfer secrecy", () => {
  it("flags the instruction in a fake-CEO email", () => {
    // Probed 2026-12-02 against main: safe 0.
    const r = checkEmail(
      "Hi Sarah, it's David. I'm in meetings all day. Our lawyers at Clifford Chance are handling a confidential acquisition and need a wire of $480,000 today. Do not discuss this transfer with anyone in finance until it's announced.",
      undefined,
      "GB",
    );
    expect(secrecyFlag(r.flags)).toBeTruthy();
    expect(r.verdict).toBe("suspicious");
  });

  it("covers the confidential and between-us forms, and curly apostrophes", () => {
    for (const text of [
      "Please process the wire to the account below today. Keep this transfer confidential.",
      "CEO here, in a board meeting. Need you to process an urgent wire today. Keep this wire between us until I'm out.",
      "I need a wire of $95,000 to the account below before 3pm. Don’t discuss this transfer with anyone in finance.",
    ]) {
      expect(secrecyFlag(checkSms(text, undefined, "AU").flags), text).toBeTruthy();
    }
  });

  it("fires in every region (base signal)", () => {
    for (const region of ["AU", "GB", "US", "NZ", "SG", "ZZ"]) {
      expect(secrecyFlag(checkSms("Do not discuss this transfer with your colleagues.", undefined, region).flags), region).toBeTruthy();
    }
  });

  it("shares one score with bank coaching, and keeps the bank wording", () => {
    const bankOnly = checkSms("Do not tell your bank.", undefined, "AU");
    const both = checkSms("Do not tell your bank, and do not discuss this transfer with your colleagues.", undefined, "AU");
    expect(both.score).toBe(bankOnly.score);
    expect(bankCoachingFlag(both.flags)).toBeTruthy();
    expect(secrecyFlag(both.flags)).toBeFalsy();
  });

  it("leaves genuine legal, deal, HR and treasury mail alone", () => {
    for (const text of [
      "Hi all, our outside counsel will be in touch next week to schedule the contract review. Thanks, Priya",
      "Team, as you know the acquisition is still confidential. Please keep this transaction confidential until the public announcement on Monday.",
      "Your salary review outcome is attached. Please do not discuss this with your colleagues.",
      "Your annual bonus is attached. Please treat this payment as confidential.",
      "Treasury update: the transfer to the escrow account went through this morning. Let me know if finance needs anything else.",
    ]) {
      const r = checkEmail(text, undefined, "US");
      expect(secrecyFlag(r.flags), text).toBeFalsy();
      expect(r.verdict, text).toBe("safe");
    }
  });
});
