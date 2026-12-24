// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Ordinary situations with a hurry in them, each beside the genuine message it
// borrows from. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import {
  ABSENT_LANDLORD_FLAG,
  ACCOUNT_UPGRADE_FLAG,
  FAKE_BOSS_FLAG,
  PREPAID_CARD_FLAG,
  REMOTE_ACCESS_FLAG,
} from "../packages/detect/src/signals/pressureScripts";

const POINTS: Record<string, number> = {
  [REMOTE_ACCESS_FLAG]: 30,
  [FAKE_BOSS_FLAG]: 30,
  [ABSENT_LANDLORD_FLAG]: 35,
  [ACCOUNT_UPGRADE_FLAG]: 35,
  [PREPAID_CARD_FLAG]: 35,
};

const both = (text: string) => [
  checkSms(text, undefined, "US"),
  checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, "US"),
];
const pointsFor = (text: string, flag: string) =>
  both(text).map((r) => (r.signals ?? []).filter((s) => s.text.startsWith(flag)).map((s) => s.points));

describe("scripts that hurry you through something ordinary", () => {
  it.each([
    [REMOTE_ACCESS_FLAG, "This is Windows support. Your computer is sending us errors. Open AnyDesk and read me the nine digit number so I can repair it."],
    [REMOTE_ACCESS_FLAG, "Hello from the Amazon refund team. Install TeamViewer and we will return your $400."],
    [REMOTE_ACCESS_FLAG, "Your phone has been infected with a virus. Download QuickSupport and tell us the code."],
    [FAKE_BOSS_FLAG, "I am in a meeting and cannot talk. I need you to pay a new supplier 14,500 euro this morning. Keep it between us until the deal is announced. Send me the confirmation when it is done."],
    [FAKE_BOSS_FLAG, "Hi, I can't take calls today. Please wire the payment to our law firm. This is confidential."],
    [ABSENT_LANDLORD_FLAG, "I am abroad so I cannot show the apartment. Send the deposit and first month by transfer and I will post you the keys."],
    [ABSENT_LANDLORD_FLAG, "The flat is still free. We're currently overseas for work. Pay the holding fee today and I'll take it off the site."],
    [ABSENT_LANDLORD_FLAG, "No viewings because of the tenant, but the house is lovely. Transfer the bond to secure it."],
    [ACCOUNT_UPGRADE_FLAG, "I'll buy the sofa. My cousin will pick it up. I paid through PayID but it says your account needs upgrading, so send $300 and I will refund you."],
    [ACCOUNT_UPGRADE_FLAG, "I've sent the money but you need a business account to get it. Transfer $200 to extend the limit."],
    [PREPAID_CARD_FLAG, "A technician is on the way to shut off your power. You can still stop it if you pay in the next 40 minutes with a prepaid card from the pharmacy."],
    [PREPAID_CARD_FLAG, "There is a warrant for you. Pay the fine with gift cards or a bitcoin ATM."],
  ])("%s: %s", (flag, text) => {
    expect(pointsFor(text, flag)).toEqual([[POINTS[flag]], [POINTS[flag]]]);
  });
});

describe("genuine messages near each script", () => {
  it.each([
    // Remote access
    "IT here. I'll be at your desk at 3 to repair the laptop. Please save your work first.",
    "Hi Dad, open TeamViewer and send me the ID, I'll fix your printer.",
    "Our IT support team uses AnyDesk. You don't need to install anything today.",
    "Microsoft support will never ask you to install AnyDesk.",
    "Your laptop had a virus, so we wiped it. It's ready to collect.",
    "The Microsoft support team has fixed the bug. Download the update when you have time.",
    // Boss
    "I am in a meeting until noon. Can you check whether the supplier's quote arrived? No rush.",
    "I'm in a meeting. Can you pay the caterer's invoice? Keep it between us, it's a surprise for Jo.",
    "Please pay the supplier's invoice today. Call me if anything looks off.",
    "The contract is confidential until it is signed. I'm in a meeting, talk later.",
    "Please pay the contractor by Friday. The terms are confidential.",
    "I'm in a meeting until 3. Please pay the contractor's invoice when you get a chance.",
    // Landlord
    "The viewing for the apartment is Saturday at 11. If you take it, the deposit is one month and we hand over keys at signing.",
    "I'm overseas, but my sister will show you the flat on Sunday. Pay the deposit only if you like it.",
    "I'm overseas until May. Could you water the plants in the flat?",
    "I'm overseas, so please transfer the deposit for the camping trip to Tom.",
    "Please pay the deposit for your new apartment at signing.",
    // Upgrade
    "I'll buy the sofa. Can I pick it up Sunday and pay you by PayID when I get there?",
    "I paid you for the tickets. Did you upgrade your phone yet?",
    "I've paid for dinner. Send $20 when you can.",
    "Upgrade your plan today. Pay $5 a month.",
    // Prepaid card
    "A technician is on the way to restore your power. We expect it back in the next 40 minutes.",
    "You can pay your bill online, by phone or with a prepaid card at any store.",
    "Your power will be shut off for repairs from 9 to 11 tomorrow.",
    "We will never ask you to pay with a gift card to stop your power being cut off.",
    // Warnings
    "Scammers say they are Windows support and tell you to install AnyDesk.",
    "Beware of rental scams: the landlord is overseas and tells you to send the deposit before you see the flat.",
    "Scammers pose as your boss, say they are in a meeting, and tell you to pay a supplier and keep it confidential.",
    "If you are told to pay a bill with gift cards or be cut off, hang up.",
    "Marketplace scams: a buyer says I've paid, your account needs upgrading, send $300.",
    "Rental scams often start like this: I'm overseas, so send the deposit and I'll post you the keys to the flat.",
  ])("stays quiet: %s", (text) => {
    for (const flag of Object.keys(POINTS)) expect(pointsFor(text, flag), flag).toEqual([[], []]);
  });
});
