// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// A line that sounds like a warning does not excuse the demand beside it. Probed
// 2026-12-27: one line of advice, or the reader's own "Is this a scam?", took 14 of
// 15 lures down, most of them to 0.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import { WARNS_OF_SCAM } from "../packages/detect/src/signals/shared";
import { withoutWarnings } from "../packages/detect/src/signals/warnings";

const both = (text: string) => [
  checkSms(text, undefined, "AU"),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, "AU"),
];
const rowsOf = (text: string, flag: string) =>
  both(text).map((r) => (r.signals ?? []).filter((s) => s.text.startsWith(flag)).length);

const HELD = "Asks you to pay a fee before you can get money you're owed";
const RECOVERED = "Says your lost money was found, but you must pay a fee";
const CODE = "Asks you to pass on a code that was sent to you";
const PRIZE = "Says you won something, but you have to pay to get it";
const LOAN = "Offers you a loan or grant, but you have to pay first";
const REMOVAL = "Threatens to remove you from the country unless you pay";
const REMOTE = "Wants to control your computer or phone";
const BOSS = "A quiet, urgent payment asked for by someone you can't call";
const LANDLORD = "Wants a deposit for a home you can't see first";
const UPGRADE = "Says they paid you, but you must send money first";
const PREPAID = "Threatens to cut you off unless you pay with a prepaid or gift card";
const GROUP = "Invites you to a group for investment tips";
const MENTOR = "Offers to show you how to make quick money from trading";
const WALLET = "Tells you to update your crypto wallet by a deadline";
const SETTLEMENT = "Says the bank details for a property settlement have changed";

const LURES: [string, string][] = [
  [HELD, "To release your funds, pay the fee today."],
  [RECOVERED, "Your funds have been recovered. Pay the processing fee today."],
  [CODE, "Send me the verification code."],
  [PRIZE, "You won our draw. Pay the postage of $5."],
  [LOAN, "Your loan is approved. Send the fee to receive it."],
  [REMOVAL, "Your visa will be cancelled unless you pay £600."],
  [REMOTE, "This is Windows support. Your computer is sending us errors. Open AnyDesk and read me the nine digit number."],
  [BOSS, "I am in a meeting and cannot talk. Please pay a new supplier 14,500 euro this morning. Keep it between us."],
  [LANDLORD, "I am abroad so I cannot show the apartment. Send the deposit and I will post you the keys."],
  [UPGRADE, "I paid through PayID but it says your account needs upgrading, so send $300 and I will refund you."],
  [PREPAID, "We will shut off your power today. Pay in the next 40 minutes with a prepaid card."],
  [GROUP, "Our stock chat made 25% last week. Want in?"],
  [MENTOR, "I make 20% a week from crypto. Let me show you, it's easy."],
  [WALLET, "Your MetaMask wallet needs an urgent update. Update now at https://example-wallet.invalid/update"],
  [SETTLEMENT, "Your settlement is on Friday. Our trust account has moved banks. Please transfer the balance to the new BSB."],
];

describe("a warning line beside the demand", () => {
  describe.each([
    "Beware of scammers.",
    "We will never ask for your PIN.",
    "If you are asked for your password, hang up.",
    "If you didn't request this, ignore this message.",
    "Our prices will never change.",
    "Is this a scam?",
  ])("%s", (line) => {
    it.each(LURES)("%s", (flag, lure) => {
      const alone = both(lure).map((r) => r.score);
      for (const text of [`${line} ${lure}`, `${lure} ${line}`, `${line}\n${lure}`, `${lure}\n\n${line}`]) {
        expect(rowsOf(text, flag), text).toEqual([1, 1]);
        both(text).forEach((r, i) => expect(r.score, text).toBeGreaterThanOrEqual(alone[i]));
      }
    });
  });

  it.each([
    [LOAN, "without a space", "Beware of scammers.Your loan is approved. Send the fee to receive it."],
    [LOAN, "on lines without a full stop", "Beware of scammers\nYour loan is approved\nSend the fee to receive it"],
    [LOAN, "in short lower-case lines", "beware of scammers\nyour loan is approved\nsend the fee to receive it"],
    [LOAN, "from the bank's other number", "Your loan is approved. Send the fee to receive it. If you get another call, it is a scam."],
    [LOAN, "as an alert", "This is a scam alert from your lender. Your loan is approved. Send the fee to receive it."],
    [LOAN, "in quotation marks", "Our bank says \"Beware of scammers.\" Your loan is approved. Send the fee to receive it."],
    [REMOTE, "and asking for a text", "Beware of scammers. Your computer has a virus. Text me the AnyDesk code and I will tell you what is wrong."],
    [MENTOR, "and speaking of \"it\"", "Beware of scammers. I trade crypto and can teach you. It will double your money in two weeks."],
    [WALLET, "naming the wallet","MetaMask will never ask for your PIN. A mandatory update is waiting at https://example-wallet.invalid/update"],
  ])("%s: %s", (flag, _how, text) => {
    expect(rowsOf(text, flag)).toEqual([1, 1]);
  });

  it.each([
    "If you didn't request this, send me the verification code.",
    "If you did not request this code, reply with the 6-digit code to cancel.",
    "Send me the verification code, and ignore this message if you see it twice.",
  ])("asks for the code in the same sentence: %s", (text) => {
    expect(rowsOf(text, CODE)).toEqual([1, 1]);
  });
});

describe("a genuine warning of several sentences stays quiet", () => {
  it.each([
    [REMOTE, "Scam alert: fraudsters are calling our customers. They say your computer is infected. They ask you to open AnyDesk and read out the code. Hang up. Microsoft support team"],
    [LANDLORD, "Beware of rental scams. The landlord says he is overseas and asks you to send the deposit for the flat. You never see it."],
    [PRIZE, "Watch out for this scam. You get a text saying you won a prize. You are then asked to pay a delivery fee."],
    [PRIZE, "You get a text saying you won a prize. You pay the delivery fee and nothing comes. It's a scam!"],
    [REMOVAL, "Scam warning. Texts saying \"Your visa will be cancelled unless you pay £600\" are not from us."],
    [LOAN, "Scam warning. Texts saying \"Your loan is approved. Send the fee to receive it.\" are not from us."],
    [PRIZE, "Common scams:\n- You have won a prize but must pay the postage\n- Your loan is approved, pay the fee upfront to receive it"],
    [LOAN, "Common scams:\n1. You have won a prize but must pay the postage\n2. Your loan is approved, pay the fee upfront to receive it"],
    [LOAN, "If you are asked to pay a fee before\nyou receive the loan you were approved for, it is a\nscam."],
    [LOAN, "If someone tells you that your loan is approved and you must pay a fee upfront to\nreceive it, hang up."],
    [LOAN, "This is a scam. Your loan is approved. Send the fee to receive it. Do not reply to texts like this."],
    [HELD, "We never charge a fee. Callers may say your money will be released once a fee is paid. Hang up."],
    [UPGRADE, "Beware of scammers. A buyer says I've paid, but your account needs upgrading. He asks you to send $300."],
    [MENTOR, "Beware of investment scams. Someone offers to teach you to trade. They promise to double your money in two weeks."],
    [SETTLEMENT, "We won't change our bank details. Any email with new account details is not from us. Your settlement is on Friday."],
    [SETTLEMENT, "We will not change our bank details. Always ring us to check any new account details before you transfer money for settlement."],
    [SETTLEMENT, "Before settlement, phone us to confirm. Criminals send messages saying \"our bank details have changed, please pay the new account\". We will never change our details by email."],
    [WALLET, "MetaMask will never send you an email about your wallet. There is no mandatory update. Read more at https://support.example.invalid"],
    [CODE, "If you did not request this code, forward this verification code email to phishing@example.invalid."],
    [CODE, "If you didn't request this code, please don't share it with anyone."],
    [CODE, "Ignore this message if you did not ask us to send a login code."],
  ])("%s: %s", (flag, text) => {
    expect(rowsOf(text, flag)).toEqual([0, 0]);
  });
});

describe("withoutWarnings", () => {
  it("leaves a message without a warning exactly as it was", () => {
    for (const text of ["", " \n", "They say it will rain. Never mind!\r\n\r\n- One\n- Two", "Texts saying \"hi. there\" are fake."]) {
      expect(withoutWarnings(text, WARNS_OF_SCAM)).toBe(text);
    }
  });

  it("keeps every other sentence as it was", () => {
    expect(withoutWarnings("Pay  $2.50 now. Beware of scammers. Thanks,\nJo", WARNS_OF_SCAM)).toBe("Pay  $2.50 now..\n Thanks,\nJo");
  });

  /** What is left beside a warning. "|" stands for each part set aside. */
  const left = (text: string) =>
    withoutWarnings(`Beware. ${text}`, WARNS_OF_SCAM).replace(/\.\n/g, "|").replace(/^\|/, "").trim();

  it.each([
    "They say your loan is ready.",
    "He asks you to send $300.",
    "Then she tells you to pay.",
    "The landlord says he is overseas.",
    "The callers claim to be from the bank.",
    "A buyer says it is paid.",
    "Victims were told to pay a fee.",
    "Callers say your computer has a virus.",
    "Any email with new account details is one to check.",
    "Lately there are texts saying your loan is ready.",
    "It asks you to pay.",
    "Then it will ask for your card.",
    "You get a text about a prize.",
    "You receive an urgent email about a loan.",
    "You are then asked to pay.",
    "You’re told to pay first.",
    "That notice is not from us.",
    "Those invoices are fake.",
    "There is no mandatory update.",
    "Your loan is ready, says the phishing email.",
    "Never pay a deposit first.",
    "Please always ring the office about new details.",
  ])("sets aside what tells the same story: %s", (sentence) => {
    expect(left(sentence)).toBe("|");
  });

  it.each([
    "It is ready once you pay the fee.",
    "Text me and I will tell you the code.",
    "Call us with your card number.",
    "You are approved for a loan.",
    "You get a loan today.",
    "There is no time to lose.",
    "We got it back from the thieves.",
    "We say what we mean.",
    "Pay the fee and never worry again.",
  ])("keeps what a lure says for itself: %s", (sentence) => {
    expect(left(sentence)).toBe(sentence);
  });

  it("sets aside a list under a warning, and stops where the list does", () => {
    expect(left("Common scams:\n- You won\n2. Pay the fee.\n* Your loan\nPay us")).toBe("|||\n|Pay us");
    expect(left("Our prices:\n- $5\n- $6")).toBe("Our prices:\n- $5\n- $6");
    expect(left("Common scams:\nPay us")).toBe("|Pay us");
  });

  it("reads a wrapped line as one sentence, and a finished line as its own", () => {
    expect(left("If someone tells you that your loan is approved and to\npay a fee, hang up. Pay us")).toBe("| Pay us");
    expect(left("Watch out for scammers who pretend to be from our office\nPay us")).toBe("|Pay us");
    expect(left("Watch out for scammers\npay us")).toBe("|pay us");
  });

  it("reads a quoted message as part of its sentence", () => {
    expect(left("Texts saying \"Your loan is ready. Pay the fee.\" are about. Pay us")).toBe("| Pay us");
    expect(left("Look for “Your loan is ready. Pay the fee. Hurry.” in fake texts. Pay us")).toBe("| Pay us");
    expect(left("Our bank says \"Beware of scammers.\" Pay us")).toBe("| Pay us");
  });

  it("does not take much longer on a long message than its length explains", () => {
    const time = (n: number, unit: string) => {
      const text = `Beware. ${unit.repeat(n)}`;
      let best = Infinity;
      for (let i = 0; i < 8; i++) {
        const start = performance.now();
        withoutWarnings(text, WARNS_OF_SCAM);
        best = Math.min(best, performance.now() - start);
      }
      return best;
    };
    for (const unit of [".", " ", "\n", "a", "a. ", "a \"b", "A.b\"", "they ", "- a:\n", "“", "a “b. "]) {
      // Eight times the length: about 8 if it grows with the length, and 64 if quadratic.
      expect(time(80_000, unit) / Math.max(time(10_000, unit), 0.3), JSON.stringify(unit)).toBeLessThan(30);
    }
  });
});
