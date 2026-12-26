// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import { supportedRegions } from "@veriguard/detect/regions";

// Coverage for #602 (2026-11-02 roadmap NZ-D1, a standing gap): scammers posing
// as FSCL, a New Zealand complaints scheme, ask for a fee to "release funds".
//
// The roadmap proposed the name "fscl" as an agency mention. Probed 2026-12-22,
// that moved genuine lender and insurer mail, which names FSCL as its complaints
// scheme, from safe 15 to suspicious 40. The demand is matched instead.

const heldRow = (r: { flags: string[] }) =>
  r.flags.filter((f) => f.startsWith("Asks you to pay a fee before you can get money you're owed"));
const recoveredRow = (r: { flags: string[] }) =>
  r.flags.filter((f) => f.startsWith("Says your lost money was found"));

describe("#602 — a fee demanded before held money is released", () => {
  it.each([
    // Probed 2026-12-22 against main: every one safe or unknown, 15 at most.
    ["NZ", "FSCL: your complaint is resolved. To release your funds, pay the fee today at https://fscl-release.com"],
    ["NZ", "I am from FSCL. Pay the release fee now to get your compensation https://bit.ly/x"],
    ["NZ", "This is Mark Lee from FSCL. Agree to release funds and pay the processing fee immediately."],
    ["NZ", "Your claim is approved. Your funds of $4,200 will be released once the processing fee is paid."],
    ["AU", "Your compensation of $12,000 is ready. A release fee of $250 is required before we can transfer the funds."],
    ["CA", "A processing fee must be paid before the money can be released to you."],
    ["GB", "We are holding your funds. Pay the £150 administration fee to release them."],
    ["US", "Before your settlement can be released you must pay a tax clearance fee of $500."],
    ["US", "Your grant is approved. The funds will be released when you have paid the delivery fee."],
    // A decimal amount does not end the sentence.
    ["AU", "To receive the payout you must first pay a $99.50 tax fee by card."],
    // Small talk does not read as a scam warning.
    ["AU", "If you have questions, ask Mark. To release your funds, pay the fee today."],
  ] as const)("%s: %s", (region, text) => {
    for (const r of [checkSms(text, undefined, region), checkEmail(text, undefined, region)]) {
      expect(heldRow(r)).toHaveLength(1);
      expect(["suspicious", "likely_scam"]).toContain(r.verdict);
    }
  });

  it("applies in every region", () => {
    for (const region of supportedRegions()) {
      const r = checkSms("To release your funds, pay the fee today.", undefined, region);
      expect(heldRow(r), region).toHaveLength(1);
    }
  });

  it("scores one row, not two, when the money was also \"recovered\"", () => {
    const r = checkSms("Your money has been recovered. To release your funds, pay the release fee.", undefined, "AU");
    expect(recoveredRow(r)).toHaveLength(1);
    expect(heldRow(r)).toHaveLength(0);
  });

  it.each([
    // Genuine mail that names FSCL.
    ["NZ", "Payment is due today. We are a member of FSCL, an approved dispute resolution scheme. Pay at https://www.example-lender.co.nz/pay"],
    ["NZ", "If we cannot resolve your complaint, contact Financial Services Complaints Limited on 0800 347 257. Your policy renews on 1 May, view it at https://www.example-insurer.co.nz/policy"],
    // Money and a fee, with nothing tying one to the other.
    ["AU", "Your loan is approved. Funds will be released once you sign the contract. An establishment fee of $250 is added to the loan."],
    ["AU", "Escrow: the buyer has paid. We will release your funds within 2 days, less our 3% service fee."],
    ["AU", "We will release the settlement funds to the vendor and pay the registration fees from our trust account."],
    ["AU", "The board voted to release funds for the new playground. Membership fees are due in March."],
    // A fee that buys something else.
    ["AU", "Pay your membership fee to get a $50 refund on your first class"],
    ["AU", "Pay the $30 filing fee by Friday to lodge your compensation claim with the tribunal."],
    ["AU", "Your car is ready. Pay the storage fee to release it."],
    // Warnings about this scam.
    ["AU", "We never ask you to pay a fee to release your funds. If you get a message like this it is a scam."],
    ["AU", "Scamwatch: if someone asks you to pay a fee to release your money, stop and hang up."],
    ["AU", "If you're asked to pay a fee to release your money, hang up."],
    ["AU", "Legal aid: you do not have to pay a fee to get your compensation."],
  ] as const)("leaves an ordinary message alone — %s: %s", (region, text) => {
    for (const r of [checkSms(text, undefined, region), checkEmail(text, undefined, region)]) {
      expect(heldRow(r)).toHaveLength(0);
      expect(["safe", "unknown"]).toContain(r.verdict);
    }
  });
});
