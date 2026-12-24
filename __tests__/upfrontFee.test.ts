// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Pay a little first: for a prize, for a loan, to stay in the country, or to get
// back money you lost. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import { LOAN_FEE_FLAG, PRIZE_FEE_FLAG, REMOVAL_FEE_FLAG } from "../packages/detect/src/signals/upfrontFee";

const RECOVERY = "Says your lost money has been recovered";
const FLAGS = [PRIZE_FEE_FLAG, LOAN_FEE_FLAG, REMOVAL_FEE_FLAG, RECOVERY];

const both = (text: string) => [
  checkSms(text, undefined, "GB"),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, "GB"),
];

describe("a payment before the thing you were promised", () => {
  it.each([
    [PRIZE_FEE_FLAG, "You came second in our summer draw. We just need $9.95 for postage to send the television to your home."],
    [PRIZE_FEE_FLAG, "Your ticket was drawn in the raffle! Pay the delivery fee of £4 and the hamper is yours."],
    [PRIZE_FEE_FLAG, "You have won the lottery. The tax must be paid before we transfer your winnings."],
    [LOAN_FEE_FLAG, "Your loan of $15,000 is approved with no credit check. To receive it, please send the first insurance payment of $350."],
    [LOAN_FEE_FLAG, "You are approved for a government grant of £8,000. A processing fee of £120 is required before we release the money."],
    [LOAN_FEE_FLAG, "Your loan is ready. Transfer the first instalment upfront."],
    [LOAN_FEE_FLAG, "Your grant is approved. Pay the insurance before we send it to you."],
    [REMOVAL_FEE_FLAG, "There is a mistake on your visa record. You will be removed from the country this week unless the correction charge is settled by phone."],
    [REMOVAL_FEE_FLAG, "Pay the penalty today to avoid deportation."],
    [REMOVAL_FEE_FLAG, "Your visa will be cancelled unless you pay £600."],
    [RECOVERY, "We have located the money you lost to the trading company last year. It is ready to be returned once you cover the release charge of $450."],
    [RECOVERY, "We recovered $4,000 from the scammers who took it. Pay the transfer fee and it is yours."],
    [RECOVERY, "Good news, your stolen crypto has been traced. We can send it after you pay the tax."],
  ])("%s: %s", (flag, text) => {
    for (const r of both(text)) {
      expect((r.signals ?? []).filter((s) => s.text.startsWith(flag))).toHaveLength(1);
      expect(["suspicious", "likely_scam"]).toContain(r.verdict);
    }
  });

  it.each([PRIZE_FEE_FLAG, LOAN_FEE_FLAG, REMOVAL_FEE_FLAG].map((flag, i) => [
    flag,
    ["You won our draw. Pay the postage of $5.", "Your loan is approved. Send the fee to receive it.", "Pay the fine or face deportation."][i],
  ]))("%s keeps its 35 by email", (flag, text) => {
    for (const r of both(text)) {
      expect((r.signals ?? []).find((s) => s.text.startsWith(flag))?.points).toBe(35);
    }
  });
});

describe("genuine messages near each one", () => {
  it.each([
    // Prizes
    "Your television has shipped and will arrive Tuesday. Postage was included in your order.",
    "Congratulations, you won our draw! Your hamper is on its way with free delivery.",
    "You won the raffle! There is nothing to pay. Pop in to collect it.",
    "You have been selected for the choir. Please pay the uniform fee of £20 by Friday.",
    "Your competition entry fee of £10 is due on Monday.",
    "You won the auction for the lamp. Please pay £30 plus postage of £4.",
    "You won the draw and your prize is on its way. We will cover the postage.",
    // Loans
    "Please pay the delivery fee of £4 before we send your order.",
    "Your loan is approved. To receive the money, sign the agreement online.",
    "Your loan is approved. Your first payment of £210 will be taken on 3 March.",
    "Your loan application was received. We will contact you within two business days with a decision.",
    "Your mortgage is approved. There is no fee, and we will send the money before completion.",
    "Your loan is approved. Please pay the first instalment of £210 by 3 March.",
    "Your student loan payment is due on 1 May.",
    // Immigration
    "There is a mistake on your visa form. Please correct the date of birth in your online account and resubmit.",
    "Your visa will be cancelled if you leave before it is granted.",
    "To apply for a visa, pay the application fee in your online account.",
    "Pay your council tax today to avoid a penalty.",
    // Recovery
    "We have received your report about the trading company. There is no charge to report a scam. Your reference is 88213.",
    "We found the money you lost at the pool! It's at reception.",
    "Your lost funds have been traced and refunded to your account. You don't need to do anything.",
    // Warnings
    "Beware: scammers say you have won a prize and ask you to pay a delivery fee of £5.",
    "If you are asked to pay a fee before you receive the loan you were approved for, it is a scam.",
    "Scammers say your loan is approved, then ask you to pay a fee upfront.",
    "Scammers threaten you with being deported unless you pay a fine. Hang up.",
    "Scammers may say they have located the money you lost, and will return it once you pay a release fee.",
  ])("stays quiet: %s", (text) => {
    for (const r of both(text)) {
      for (const flag of FLAGS) {
        expect((r.signals ?? []).filter((s) => s.text.startsWith(flag)), flag).toEqual([]);
      }
    }
  });
});
