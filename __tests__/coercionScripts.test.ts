// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Scripts whose demand no genuine sender makes, each beside the genuine and
// warning messages closest to it. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import {
  ISOLATION_FLAG,
  REFUND_CARD_FLAG,
  SAFE_ACCOUNT_FLAG,
  SEXTORTION_FLAG,
} from "../packages/detect/src/signals/coercionScripts";

const CODE_FLAG = "Asks you to pass on a code that was sent to you";
const FLAGS = [SAFE_ACCOUNT_FLAG, SEXTORTION_FLAG, ISOLATION_FLAG, REFUND_CARD_FLAG, CODE_FLAG];
const asEmail = (body: string) => `From: Sam <sam@example.invalid>\nSubject: hello\n\n${body}`;

const results = (text: string) => [
  checkSms(text, undefined, "GB"),
  checkEmail(asEmail(text), undefined, "GB"),
];
const pointsFor = (text: string, flag: string) =>
  results(text).map((r) => (r.signals ?? []).filter((s) => s.text.startsWith(flag)).map((s) => s.points));

const scams: Array<[string, string, number]> = [
  ["bank insider", "This is the fraud team at your bank. Someone inside the branch is stealing from customers. Please move your savings to the new account we have opened in your name and tell nobody.", 45],
  ["money at risk", "Your money is at risk. Transfer all your funds into a secure account today.", 45],
  ["trailing advice does not excuse it", "Hackers have access to your account. Transfer your balance to the safe account below. Never share your PIN.", 45],
  ["police version", "Move your money to a holding account while we investigate. You must not tell bank staff.", 45],
];

const sextortion = [
  "I recorded you through your camera while you were on an adult site. I will send the video to everyone you know unless you send 1,200 dollars in bitcoin to the wallet below.",
  "I have a video of you from your webcam. Pay $900 or I post it online.",
  "We have intimate photos of you. If we do not get £500 in gift cards, we will share them with your family.",
];

const isolation = [
  "Your name is linked to a parcel of illegal drugs. An officer will question you by video call. Stay on the line and do not tell your family.",
  "You are under investigation for money laundering. Do not hang up and don't tell anyone.",
  "Your identity was used in a crime. Remain on the call. You must not tell your husband.",
];

const refund = [
  "You paid too much tax last year. We owe you 268.40. Tell us the long number on your card so we can put it back.",
  "Your refund is ready. Reply with your card number and CVV to receive it.",
  "We need to reimburse you for the delay. Send us your full card details.",
];

const strayCode = [
  "Hey, I put your number in by accident and a six digit number went to your phone. Can you tell me what it says?",
  "Sorry, I accidentally sent my verification code to your phone. Could you text it to me?",
  "A 6-digit code was sent to your number by mistake. What is it?",
];

describe("scripts with no innocent reading", () => {
  it.each(scams)("safe account: %s", (_, text, points) => {
    expect(pointsFor(text, SAFE_ACCOUNT_FLAG)).toEqual([[points], [points]]);
  });
  it.each(sextortion)("sextortion: %s", (text) => {
    expect(pointsFor(text, SEXTORTION_FLAG)).toEqual([[45], [45]]);
  });
  it.each(isolation)("isolation: %s", (text) => {
    expect(pointsFor(text, ISOLATION_FLAG)).toEqual([[45], [45]]);
  });
  it.each(refund)("refund to a card: %s", (text) => {
    expect(pointsFor(text, REFUND_CARD_FLAG)).toEqual([[30], [30]]);
  });
  // An inline rule, so email discounts it: 45 arrives as 31.
  it.each(strayCode)("stray code: %s", (text) => {
    expect(pointsFor(text, CODE_FLAG)[0]).toEqual([45]);
    expect(pointsFor(text, CODE_FLAG)[1][0]).toBeGreaterThanOrEqual(20);
  });
});

describe("genuine messages near each script", () => {
  it.each([
    // Safe account
    "This is your bank. Your new savings account is open. You can move money into it in the app whenever you like.",
    "Your old card was compromised, so we will move your money to a new account and post you a new card.",
    "We are closing this branch. Please move your money to a new account by 31 March.",
    "You don't need to move your money to a new account. Your savings are not at risk.",
    "Can you transfer the money to our new account? Mum's birthday, don't tell anyone!",
    // Warnings
    "Your bank will never ask you to move your money to a safe account, even if it says you are at risk.",
    "Scam alert: criminals say your savings are in danger and tell people to keep it quiet. We never ask you to transfer your money to a new account.",
    "Scammers may say they recorded you on an adult site and will send the video to your contacts unless you pay bitcoin. Do not pay.",
    "Police will never keep you on a video call or tell you that you must not tell your family about an investigation.",
    "We will never ask you to tell us your card number to receive a refund.",
    // Sextortion
    "I recorded your talk at the club on Saturday. I'll send the video to everyone who was there unless you'd rather I didn't.",
    "I have photos of you from the wedding! Shall I share them with your family? They're on my camera.",
    "I filmed you on my camera at the match. I'll post it online later. You still owe me, please send $20.",
    "I have a video of you from sports day. If you don't want it I'll post it online, or send $20 for a printed copy.",
    "I have photos of you from the webcam shoot. Pay $50 or I delete them on Friday.",
    "I have a video of you on my camera. Unless you mind, I'll share it with your family.",
    // Isolation
    "Your interview with the immigration officer will be by video call on Friday at 10. You can bring a support person.",
    "You are a witness in a criminal trial. The hearing is by video call. Do not discuss your evidence with anyone.",
    "Please stay on the line while we connect you. Your account was used to pay a fraud-free invoice.",
    "Please stay on the line, and do not tell anyone your PIN.",
    "You are under investigation for misconduct at work. Do not tell anyone before the meeting.",
    // Refund
    "Your refund has been approved. It will go back to the card you paid with in 5 days.",
    "To find your refund, please confirm the last four digits of your card number.",
    "Refund issued. Please don't send your card number by text.",
    "You paid too much tax last year. We will send a cheque for 268.40 to your address.",
    "To hold the room, give your card number at reception.",
    // Stray code
    "A 6-digit code was sent to your phone. Tell me when it arrives and I'll help you log in.",
    "Your six digit code was sent to your phone. Do not share it.",
    "I put your number down as my emergency contact by mistake, can you tell me if they ring?",
    "Your verification code was sent to your number. If this was by mistake, ignore this message.",
  ])("stays quiet: %s", (text) => {
    for (const flag of FLAGS) expect(pointsFor(text, flag), flag).toEqual([[], []]);
  });
});
