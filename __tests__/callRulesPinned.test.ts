// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What the three rows about calling score today, pinned before they move into the
// signal registry. Read off the running engine, not derived from the code.
//
// They overlap twice. A number offered for questions is the calm reading of "asks
// you to call", so only one of the two shows. And the fake-transaction callback
// reads the same facts as all three, so they stand down when it fires, on email
// as well, where it is scored in another pass.
//
// None of these rules runs on free text, so the last column has scores and no rows.
//
// The brand row is here for the order of the evidence: it comes before these.

type Row = [start: string, points: number];

const CALL = "Asks you to call a number";
const OFFER = "Gives a number to call if you have questions, and nothing else looks unusual";
const COINSPOT = "Wants you to phone a crypto company — coinspot and";
const COINBASE = "Wants you to phone a crypto company — coinbase and";
const COINJAR = "Wants you to phone a crypto company — coinjar and";
const CALLBACK = "Says you paid for something, and gives a number to call";
const BRAND = "Says it's from a well-known company";
const PINNED = [CALL, OFFER, COINSPOT, COINBASE, COINJAR, CALLBACK, BRAND];

const asEmail = (body: string, from = "Notices <notices.9912@gmail.com>") =>
  `From: ${from}\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the ones named above. */
const cases: Array<{
  label: string;
  text: string;
  region?: string;
  /** The email's sender, where it matters. */
  from?: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── Asks you to call ──
  {
    label: "call us",
    text: "Please call us on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "call back",
    text: "Please call back on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "call now",
    text: "Please call now on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "call this number",
    text: "Please call this number: 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "no number given",
    text: "Please call us.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "somebody else is to be called",
    text: "Please call Sam on 0400 000 000.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the number on the reader's own card",
    text: "Please call us on the number on the back of your card.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the reader's own card, and a number",
    text: "Please call us on the number on the back of your card or on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the reader's own card, and a second prompt",
    text: "Please call us on the number on your card. Call back today.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "Please call us on 0400 000 000. Act now, this is urgent.",
    sms: { score: 40, rows: [[CALL, 20]] },
    email: { score: 28, rows: [[CALL, 14]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "with an agency's name",
    text: "Medicare: please call us on 0400 000 000.",
    sms: { score: 45, rows: [[CALL, 20]] },
    email: { score: 79, rows: [[CALL, 14]] },
    custom: { score: 8, rows: [] },
  },
  // ── Offers a number for questions: scores only beside something else ──
  {
    label: "alone",
    text: "Your appointment is booked for Friday. Any questions, call us on 0400 000 000.",
    sms: { score: 0, rows: [[OFFER, 0]] },
    email: { score: 0, rows: [[OFFER, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a routine notice that gives no number",
    text: "Your appointment is booked for Friday.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "Your appointment is booked for Friday. Any questions, call us on 0400 000 000. Act now, this is urgent.",
    sms: { score: 40, rows: [[CALL, 20]] },
    email: { score: 28, rows: [[CALL, 14]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "with a harmless link",
    text: "Your appointment is booked for Friday: https://example.com/a. Any questions, call us on 0400 000 000.",
    sms: { score: 35, rows: [[CALL, 20]] },
    email: { score: 24, rows: [[CALL, 14]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "with an agency's name, which waits as well",
    text: "Medicare: your appointment is booked for Friday. Any questions, call us on 0400 000 000.",
    sms: { score: 0, rows: [[OFFER, 0]] },
    email: { score: 79, rows: [[CALL, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "with an agency's name and a deadline",
    text: "Medicare: your appointment is booked for Friday. Any questions, call us on 0400 000 000. Act now, this is urgent.",
    sms: { score: 65, rows: [[CALL, 20]] },
    email: { score: 93, rows: [[CALL, 14]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "nothing routine about it",
    text: "Your prize is waiting. Any questions, call us on 0400 000 000.",
    sms: { score: 32, rows: [[CALL, 20]] },
    email: { score: 22, rows: [[CALL, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a reason to ring at once",
    text: "Your appointment is booked for Friday. A fine is overdue. Any questions, call us on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "news of something you did not do",
    text: "Your appointment is booked for Friday. If you did not request this, tell us. Any questions, call us on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an amount",
    text: "Your appointment is booked for Friday at $90. Any questions, call us on 0400 000 000.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an amount in your own direct debit",
    text: "Your direct debit is set up for $90. Any questions, call us on 0400 000 000.",
    sms: { score: 0, rows: [[OFFER, 0]] },
    email: { score: 0, rows: [[OFFER, 0]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a second prompt that is no offer",
    text: "Your appointment is booked for Friday. Any questions, call us on 0400 000 000. Call back today.",
    sms: { score: 20, rows: [[CALL, 20]] },
    email: { score: 14, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "settled by the sender of an email",
    text: "Your appointment is booked for Friday. Any questions, call us on 0400 000 000.",
    from: "Bookings <book@photos-login.tk>",
    sms: { score: 0, rows: [[OFFER, 0]] },
    email: { score: 44, rows: [[CALL, 14]] },
    custom: { score: 10, rows: [] },
  },
  // ── Asks you to phone a crypto exchange ──
  {
    label: "an exchange, a number and a call",
    text: "CoinSpot security: phone 1800 123 456 about your account.",
    sms: { score: 50, rows: [[BRAND, 20], [COINSPOT, 30]] },
    email: { score: 41, rows: [[BRAND, 20], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the generic prompt too",
    text: "CoinSpot security: call us on 1800 123 456 about your account.",
    sms: { score: 70, rows: [[BRAND, 20], [CALL, 20], [COINSPOT, 30]] },
    email: { score: 55, rows: [[BRAND, 20], [CALL, 14], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an exchange in every region",
    text: "Coinbase security: phone 1800 123 456 about your account.",
    sms: { score: 30, rows: [[COINBASE, 30]] },
    email: { score: 21, rows: [[COINBASE, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "two exchanges, and the first on our list is named",
    text: "Swyftx and Coinbase security: phone 1800 123 456 about your account.",
    sms: { score: 50, rows: [[BRAND, 20], [COINBASE, 30]] },
    email: { score: 41, rows: [[BRAND, 20], [COINBASE, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "no exchange",
    text: "Account security: phone 1800 123 456 about your account.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "no number",
    text: "CoinSpot security: phone us about your account.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a long number nobody can dial",
    text: "CoinSpot security: phone us about order 4412345678901.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "no mention of calling",
    text: "CoinSpot security: 1800 123 456 is your reference.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "contact support",
    text: "CoinSpot security: contact support on 1800 123 456.",
    sms: { score: 50, rows: [[BRAND, 20], [COINSPOT, 30]] },
    email: { score: 41, rows: [[BRAND, 20], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "contact us",
    text: "CoinSpot security: contact us on 1800 123 456.",
    sms: { score: 50, rows: [[BRAND, 20], [COINSPOT, 30]] },
    email: { score: 41, rows: [[BRAND, 20], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a helpline",
    text: "CoinSpot security helpline: 1800 123 456.",
    sms: { score: 50, rows: [[BRAND, 20], [COINSPOT, 30]] },
    email: { score: 41, rows: [[BRAND, 20], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a link",
    text: "CoinSpot security: phone 1800 123 456 or see https://example.com/a.",
    sms: { score: 35, rows: [[BRAND, 20]] },
    email: { score: 30, rows: [[BRAND, 20]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "a www address",
    text: "CoinSpot security: phone 1800 123 456 or see www.example.com.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a bare address with a path",
    text: "CoinSpot security: phone 1800 123 456 or see example.com/a.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an exchange of another region",
    text: "CoinJar security: phone 1800 123 456 about your account.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "that exchange in its own region",
    text: "CoinJar security: phone 0800 123 4567 about your account.",
    region: "GB",
    sms: { score: 30, rows: [[COINJAR, 30]] },
    email: { score: 21, rows: [[COINJAR, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "it settles an offer for questions",
    text: "CoinSpot: your card is in the post. Any questions, call us on 1800 123 456.",
    sms: { score: 70, rows: [[BRAND, 20], [CALL, 20], [COINSPOT, 30]] },
    email: { score: 55, rows: [[BRAND, 20], [CALL, 14], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  // ── The fake transaction, which the rows above repeat ──
  {
    label: "beside the generic prompt",
    text: "Your payment of $90.00 was processed. If you did not authorise this, call us on 1800 123 456.",
    sms: { score: 30, rows: [[CALLBACK, 30]] },
    email: { score: 30, rows: [[CALLBACK, 30]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "beside an exchange",
    text: "CoinSpot: your withdrawal of $90.00 was processed. If you did not authorise this, phone or call 1800 123 456 to cancel.",
    sms: { score: 50, rows: [[BRAND, 20], [CALLBACK, 30]] },
    email: { score: 50, rows: [[BRAND, 20], [CALLBACK, 30]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "beside both",
    text: "CoinSpot: your withdrawal of $90.00 was processed. If you did not authorise this, call us on 1800 123 456 to cancel.",
    sms: { score: 50, rows: [[BRAND, 20], [CALLBACK, 30]] },
    email: { score: 50, rows: [[BRAND, 20], [CALLBACK, 30]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "beside an offer for questions",
    text: "Your direct debit has been set up. If this was not you, please ignore this message, or ring 1800 123 456 to stop it. Any questions, call us on 1800 123 456.",
    sms: { score: 30, rows: [[CALLBACK, 30]] },
    email: { score: 30, rows: [[CALLBACK, 30]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "not with a link, so the prompt counts",
    text: "Your payment of $90.00 was processed. If you did not authorise this, call us on 1800 123 456 or see https://example.com/a.",
    sms: { score: 35, rows: [[CALL, 20]] },
    email: { score: 24, rows: [[CALL, 14]] },
    custom: { score: 0, rows: [] },
  },
  {
    label: "not with the official app, so the exchange counts",
    text: "CoinSpot: your withdrawal of $90.00 was processed. If you did not authorise this, use the official app or call us on 1800 123 456.",
    sms: { score: 70, rows: [[BRAND, 20], [CALL, 20], [COINSPOT, 30]] },
    email: { score: 55, rows: [[BRAND, 20], [CALL, 14], [COINSPOT, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "beside a deadline",
    text: "Your payment of $90.00 was processed. If you did not authorise this, call us on 1800 123 456. Act now, this is urgent.",
    sms: { score: 50, rows: [[CALLBACK, 30]] },
    email: { score: 44, rows: [[CALLBACK, 30]] },
    custom: { score: 16, rows: [] },
  },
];

const pinned = (r: { score: number; signals?: Array<{ text: string; points: number }> }) => ({
  score: r.score,
  rows: (r.signals ?? []).flatMap((s): Row[] => {
    const start = PINNED.find((p) => s.text.startsWith(p));
    return start ? [[start, s.points]] : [];
  }),
});

describe("call rules, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, region = "AU", sms }) => {
    expect(pinned(checkSms(text, undefined, region))).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, region = "AU", from, email }) => {
    expect(pinned(checkEmail(asEmail(text, from), undefined, region))).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, region = "AU", custom }) => {
    expect(pinned(checkCustom(text, undefined, region))).toEqual(custom);
  });
});
