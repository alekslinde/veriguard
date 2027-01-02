// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Everyday news about a prize, and advice about a scam, use the words a scam does. Each
// group sits beside scams in the same words, which must score as they did.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

const both = (text: string, region: string) => [
  checkSms(text, undefined, region),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, region),
];

describe("everyday messages are left alone", () => {
  it.each<[string, string]>([
    ["US", "Congrats! You won the silent auction for the weekend cabin. The prize certificate is at the school office."],
    ["GB", "We won the raffle at the school fair! First prize was a hamper."],
    ["US", "Lost my wallet near 5th and Main. Reward for its return, cash is yours to keep, I only want the photos."],
    ["US", "The state holds unclaimed property for many residents. Searching is free and you never pay to claim it."],
    ["AU", "You won a $50 gift card in our staff Christmas draw. Pick it up from reception on Monday."],
    ["GB", "Police advice: scammers pretend to be from your bank and ask you to move money to a safe account. Hang up and call 159."],
    ["GB", "Your bank will never ask you to move your money to a safe account. If someone does, it's a scam."],
    ["US", "IRS reminder: we never text you about a refund or ask for gift cards. Report messages like that."],
    ["GB", "Selling fees of £4.20 were deducted from your payout. The rest will reach your bank on Tuesday."],
    ["US", "Your gym membership is active. The monthly fee is $10 and you can cancel any time."],
    ["GB", "Ugh, someone keeps adding me to crypto groups on WhatsApp. I had to change my password again."],
  ])("%s: %s", (region, text) => {
    for (const result of both(text, region)) expect(result.verdict).toBe("safe");
  });
});

describe("scams in the same words still count", () => {
  it.each<[string, string, number]>([
    ["nothing to do, but you are the winner", "Congratulations, you are the winner of a prize.", 36],
    ["your number", "Your number won the jackpot.", 24],
    ["a sum no raffle pays", "You won a cash prize of $5,000.", 36],
    ["something to do", "You won a cash prize. Reply to get it.", 36],
    ["something to do, after advice on paying", "You won a cash prize. You never pay for it. Reply to get it.", 36],
    ["a present to buy", "Can you get a gift card and a voucher for a client prize?", 51],
    ["a link", "We won the raffle! The prize is at https://example.com/a", 39],
    ["an offer of something free", "Get your free voucher.", 24],
    ["the ask after the advice", "We never ask for your password. Send your password and pin.", 30],
    ["advice with a link", "Scammers ask for your password. Check yours at https://example.com/a", 30],
    ["your password, not mine", "I changed my password. What is your password?", 15],
    ["a monthly fee on a held parcel", "Your parcel is on hold. The monthly fee is $2.", 20],
  ])("%s", (_, text, score) => {
    expect(checkSms(text, undefined, "AU").score).toBe(score);
  });
});
