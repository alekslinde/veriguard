// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What five money rules score today, pinned before they move into the signal
// registry. Read off the running engine, not derived from the code.
//
// Four of them ask whether the message mentions bank details, and need a second
// thing as well: a tenancy, keys sent by post, a benefit, a changed account. So
// each case pairs the halves, and each half also appears alone. The fifth is the
// small fee, where the size of the amount is the evidence.
//
// None of them runs on free text, so the last column has scores and no rows.

type Row = [start: string, points: number];

const FEE = "Asks you to pay a small fee";
const BOND = "Asks about bank details for a rental bond";
const KEYS = "Offers to post you the keys once you pay a deposit";
const BENEFIT = "Offers help with veterans' benefits";
const CHANGED = "Says the payment details have changed";
const SETTLEMENT = "Says the bank details for a property settlement have changed";
const PINNED = [FEE, BOND, KEYS, BENEFIT, CHANGED, SETTLEMENT];

const asEmail = (body: string) => `From: Notices <notices.9912@gmail.com>\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the ones named above. */
const cases: Array<{
  label: string;
  text: string;
  region?: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── A small fee: an amount up to 20, named as the price of a release ──
  {
    label: "a customs fee",
    text: "A $2.15 customs fee applies to your item.",
    sms: { score: 30, rows: [[FEE, 20]] },
    email: { score: 21, rows: [[FEE, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "an administration fee in pounds",
    text: "The £5 administration fee applies.",
    region: "GB",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a clearance fee in euros",
    text: "A €3 clearance fee applies.",
    region: "IE",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee with no currency sign",
    text: "There is a fee of 2.15 on this item.",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a whole number with no currency sign",
    text: "There is a fee of 2 on this item.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the amount ends the sentence",
    text: "The redelivery fee is $3.20.",
    sms: { score: 30, rows: [[FEE, 20]] },
    email: { score: 21, rows: [[FEE, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "exactly 20",
    text: "The release fee is $20 today.",
    sms: { score: 30, rows: [[FEE, 20]] },
    email: { score: 21, rows: [[FEE, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "just over 20",
    text: "The release fee is $20.01 today.",
    sms: { score: 10, rows: [] },
    email: { score: 7, rows: [] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "nothing to pay",
    text: "The processing fee is $0 today.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a thousands separator",
    text: "The processing fee is $1,250.00 today.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "four figures",
    text: "The processing fee is $1500 today.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a small customs fee beside a larger amount",
    text: "Your $45 order has a $2.15 customs fee.",
    sms: { score: 30, rows: [[FEE, 20]] },
    email: { score: 21, rows: [[FEE, 14]] },
    custom: { score: 8, rows: [] },
  },
  // ── A small fee: a bill is not a demand ──
  {
    label: "a delivery fee on an order",
    text: "Your order arrives at noon. Delivery fee $3.99.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a shipping fee to confirm",
    text: "Shipping fee $3.99. Confirm to continue.",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "paying a fee",
    text: "Please pay the $3 account fee online.",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee you can pay",
    text: "The account fee ($3) is easy to pay online.",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay and fee in different sentences",
    text: "Pay at the counter. The booking fee was $3 last year.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee that is due",
    text: "Library fees due: $2.50.",
    sms: { score: 20, rows: [[FEE, 20]] },
    email: { score: 14, rows: [[FEE, 14]] },
    custom: { score: 10, rows: [] },
  },
  // ── A rental bond: tenancy wording and bank details ──
  {
    label: "bond and bank details",
    text: "Send the rental bond to these bank details.",
    sms: { score: 40, rows: [[BOND, 25]] },
    email: { score: 28, rows: [[BOND, 17]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "holding deposit and account number",
    text: "Your holding deposit goes to this account number.",
    sms: { score: 40, rows: [[BOND, 25]] },
    email: { score: 28, rows: [[BOND, 17]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "lease and account no",
    text: "For the lease agreement use account no 1234.",
    sms: { score: 25, rows: [[BOND, 25]] },
    email: { score: 17, rows: [[BOND, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "property manager and BSB",
    text: "Your property manager has a different BSB.",
    sms: { score: 40, rows: [[BOND, 25]] },
    email: { score: 28, rows: [[BOND, 17]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "property manager and sort code",
    text: "Your property manager has a different sort code.",
    region: "GB",
    sms: { score: 40, rows: [[BOND, 25]] },
    email: { score: 28, rows: [[BOND, 17]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "another country's bank code",
    text: "Your property manager has a different BSB.",
    region: "GB",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "bond alone",
    text: "Your rental bond was lodged on Monday.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "bank details alone",
    text: "Here are the bank details for the club.",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  // ── Keys by post: the offer and money up front ──
  {
    label: "keys and a deposit",
    text: "The keys will be posted to you after the deposit.",
    sms: { score: 15, rows: [[KEYS, 15]] },
    email: { score: 10, rows: [[KEYS, 10]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "keys and bank details",
    text: "I will post the keys to you. Here are my bank details.",
    sms: { score: 30, rows: [[KEYS, 15]] },
    email: { score: 21, rows: [[KEYS, 10]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "keys and a BSB",
    text: "I will post the keys to you. The BSB is below.",
    sms: { score: 30, rows: [[KEYS, 15]] },
    email: { score: 21, rows: [[KEYS, 10]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "keys alone",
    text: "The keys will be posted to you on Monday.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a deposit alone",
    text: "Thanks, the deposit arrived on Monday.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── Veterans' benefits: the offer and a way to act on it ──
  {
    label: "benefit phrase and a link",
    text: "Your va benefits claim assistance is ready: https://example.com/a",
    region: "US",
    sms: { score: 65, rows: [[BENEFIT, 25]] },
    email: { score: 53, rows: [[BENEFIT, 18]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "benefit phrase and a bank code",
    text: "Your va benefits claim assistance is ready. Reply with the routing number.",
    region: "US",
    sms: { score: 65, rows: [[BENEFIT, 25]] },
    email: { score: 53, rows: [[BENEFIT, 17]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "benefit phrase and an account number",
    text: "Your va benefits claim assistance is ready. We need an account number.",
    region: "US",
    sms: { score: 65, rows: [[BENEFIT, 25]] },
    email: { score: 53, rows: [[BENEFIT, 17]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "benefit phrase and an account no",
    text: "Your va benefits claim assistance is ready for account no 1234.",
    region: "US",
    sms: { score: 50, rows: [[BENEFIT, 25]] },
    email: { score: 42, rows: [[BENEFIT, 17]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "benefit phrase alone",
    text: "Your va benefits claim assistance is ready.",
    region: "US",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "benefit phrase in another region",
    text: "Your va benefits claim assistance is ready: https://example.com/a",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  // ── Changed payment details, 20: the change and bank details ──
  {
    label: "updated bank details",
    text: "Please note our updated bank details.",
    sms: { score: 35, rows: [[CHANGED, 20]] },
    email: { score: 24, rows: [[CHANGED, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "details have been changed",
    text: "Our payment details have been changed. The BSB is below.",
    sms: { score: 35, rows: [[CHANGED, 20]] },
    email: { score: 24, rows: [[CHANGED, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a new account and a BSB",
    text: "Use the new account from now on, BSB below.",
    sms: { score: 35, rows: [[CHANGED, 20]] },
    email: { score: 24, rows: [[CHANGED, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a changed account and no bank details",
    text: "Your new account is ready to use.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an updated address",
    text: "We updated your address and account number.",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  // ── Changed payment details, 30: a business payment and a deadline ──
  {
    label: "invoice, new account, overdue",
    text: "The invoice is overdue. Pay it to our new account.",
    sms: { score: 30, rows: [[CHANGED, 30]] },
    email: { score: 21, rows: [[CHANGED, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "supplier moved banks, within 24 hours",
    text: "We are your supplier and have moved to a new bank. Remit within 24 hours.",
    sms: { score: 40, rows: [[CHANGED, 30]] },
    email: { score: 28, rows: [[CHANGED, 21]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "invoice and new account, no deadline",
    text: "The invoice is attached. Pay it to our new account.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "new account and a deadline, no business payment",
    text: "Please send it to my new account today.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a welcome message",
    text: "Welcome! Your new account is ready. Your first invoice is due today.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "both readings are one row",
    text: "The invoice is overdue. Pay it to our new bank details, BSB below.",
    sms: { score: 60, rows: [[CHANGED, 30]] },
    email: { score: 42, rows: [[CHANGED, 21]] },
    custom: { score: 16, rows: [] },
  },
  // ── Changed payment details, 30: a payroll change ──
  {
    label: "direct deposit and the new numbers",
    text: "I switched banks. Update my direct deposit, the account numbers are below.",
    sms: { score: 45, rows: [[CHANGED, 30]] },
    email: { score: 31, rows: [[CHANGED, 21]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "direct deposit through the portal",
    text: "I switched banks. Update my direct deposit in the portal, the account numbers are below.",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "direct deposit and no numbers",
    text: "I switched banks. How do I update my direct deposit?",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "direct deposit and the same bank",
    text: "Update my direct deposit, the account numbers are below.",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [] },
  },
  // ── A property settlement: already in the registry, and reads the same bank code ──
  {
    label: "settlement, moved banks and a BSB",
    text: "Before settlement, note that we have moved banks. The BSB is below.",
    sms: { score: 40, rows: [[SETTLEMENT, 25]] },
    email: { score: 35, rows: [[SETTLEMENT, 25]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "settlement, moved banks and another country's bank code",
    text: "Before settlement, note that we have moved banks. The BSB is below.",
    region: "GB",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "settlement and moved banks alone",
    text: "Before settlement, note that we have moved banks.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── Together, in this order ──
  {
    label: "fee, bond, keys and changed details",
    text: "Pay the $2.15 processing fee. Send the rental bond to our new bank details, the keys will be posted to you.",
    sms: { score: 95, rows: [[FEE, 20], [BOND, 25], [KEYS, 15], [CHANGED, 20]] },
    email: { score: 66, rows: [[FEE, 14], [BOND, 17], [KEYS, 10], [CHANGED, 15]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "benefits and changed details",
    text: "Your va benefits claim assistance is ready. Use our new bank details and routing number.",
    region: "US",
    sms: { score: 100, rows: [[BENEFIT, 25], [CHANGED, 20]] },
    email: { score: 77, rows: [[BENEFIT, 17], [CHANGED, 14]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "an ordinary message",
    text: "Lunch is at noon tomorrow.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
];

const pinned = (r: { score: number; signals?: Array<{ text: string; points: number }> }) => ({
  score: r.score,
  rows: (r.signals ?? []).flatMap((s): Row[] => {
    const start = PINNED.find((p) => s.text.startsWith(p));
    return start ? [[start, s.points]] : [];
  }),
});

describe("bank-detail and small-fee rules, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, region = "AU", sms }) => {
    expect(pinned(checkSms(text, undefined, region))).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, region = "AU", email }) => {
    expect(pinned(checkEmail(asEmail(text), undefined, region))).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, region = "AU", custom }) => {
    expect(pinned(checkCustom(text, undefined, region))).toEqual(custom);
  });
});
