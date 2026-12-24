// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// People mention gift cards and payment apps all day. Each genuine message here
// scored suspicious before, or sits next to one that did. Every scam score is the
// score from before the fix. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

const sms = (text: string, region: string) => checkSms(text, undefined, region).score;
const email = (text: string, region: string) =>
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, region).score;

describe("ordinary messages about money", () => {
  it.each([
    ["AU", "Are you free? I'm picking up some gift cards for the team, what shop do they like?"],
    ["AU", "Can you grab a gift card for Mum's birthday? I'm free Saturday if you want to come."],
    ["GB", "Thank you for the gift card, that was so kind!"],
    ["CA", "Got the bike, thanks! I just sent the $180 by e-transfer."],
    ["CA", "Please e-transfer me $40 for dinner when you get a chance."],
    ["CA", "Sent you an Interac e-Transfer for the hockey tickets."],
    ["US", "Venmo me $20 for pizza?"],
    ["US", "I'll Zelle you for the concert tickets. Are you free Friday?"],
    ["US", "My half of the rent is on Cash App."],
  ])("%s: %s", (region, text) => {
    expect(sms(text, region)).toBeLessThan(20);
    expect(email(text, region)).toBeLessThan(20);
  });
});

describe("scams with the same words keep their score", () => {
  it.each([
    ["AU", 39, "Are you free? I need you to pick up some gift cards for the team and send me the codes on the back."],
    ["AU", 39, "Are you free? I need you to buy gift cards for a client."],
    ["AU", 51, "You have been chosen for a $500 gift card."],
    ["AU", 27, "Scratch the gift card and send a photo of it."],
    ["AU", 42, "Get your gift card at https://example.com/a"],
    ["CA", 35, "I sent you $1,800 by mistake instead of $180 for the bike. Please e-transfer the difference back to me tonight."],
    // 35 before the upfront-fee rule, which reads this one as well.
    ["CA", 70, "Your loan of $15,000 is approved with no credit check. To receive it, please send the first insurance payment of $350 by e-transfer."],
    ["CA", 80, "Mum, dropped my phone, this is my new number, can you e-transfer 300"],
    ["CA", 85, "You have received an Interac e-Transfer. Deposit it now at http://interac-deposit.top"],
    ["CA", 50, "Interac e-Transfer: $250 is waiting. Call 1 800 555 0199 to accept it."],
    ["US", 35, "Your puppy is at the airport but needs a heated crate before the flight. Send $650 by Zelle and we refund it on delivery."],
    ["US", 57, "Cash App: your account is locked. Reply to restore it."],
    ["US", 35, "Venmo support here. Send $1 on Venmo to confirm it is you."],
  ] as Array<[string, number, string]>)("%s %i: %s", (region, score, text) => {
    expect(sms(text, region)).toBe(score);
  });

  it("does not let one 'are you free' excuse a free gift", () => {
    expect(sms("Are you free? Get your free voucher.", "AU")).toBe(24);
  });

  it("still counts an offer of cash beside Cash App", () => {
    // Every other word here is ordinary, so only the bare "cash" scores.
    expect(sms("I have cash for you, or Cash App if that's easier.", "US")).toBeGreaterThanOrEqual(27);
  });

  it("does not let 'Cash App' excuse an offer of cash", () => {
    expect(sms("Cash App giveaway. Get your cash today.", "US")).toBe(47);
  });
});
