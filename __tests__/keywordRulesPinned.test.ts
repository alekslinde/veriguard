// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What the rules that only look for a listed phrase score today, pinned before
// they move into the signal registry. Read off the running engine, not derived
// from the code.
//
// Unlike the composites pinned before them, these rules are discounted on
// email: a long message has more room for an ordinary word. The discount is
// taken once, from the body's total, rounded down after the clamp. So each way
// a conversion can go wrong shows up here as a different number:
//
//   · Discount applied twice: one urgent word on email reads 4 or 5, not 7.
//   · Not applied: it reads 10.
//   · Applied row by row, not to the total: the five-rule message below adds up
//     to 150, is clamped to 100, and scores 70 on email. By row it scores 105.
//   · A hit per phrase, not per message: two platforms score 100, not 50.

const URGENCY = "Uses words that push you to act";
const BANK_SECRECY = "Tells you to hide this from your bank";
const TRANSFER_SECRECY = "Tells you to keep this payment secret";
const PARCEL = "Asks you to fix your address to get a parcel";
const FOREIGN = "Says it's from another country's police";
const PLATFORM = "Names a known investment scam";
const IDENTITY = "Asks you to set up or confirm your myID again";

/** These rules' rows. Each result is compared against this list, in order. */
const PINNED = [URGENCY, BANK_SECRECY, TRANSFER_SECRECY, PARCEL, FOREIGN, PLATFORM, IDENTITY];

type Row = [prefix: string, points: number];

const asEmail = (body: string) =>
  `From: Notices <notices.9912@gmail.com>\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the rules pinned here. */
const cases: Array<{
  label: string;
  text: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── Urgency words: 10 each, no more than 35 ──────────────────────────────
  //
  // The free-text box counts these in one flat keyword row of its own, so none
  // of them has an urgency row there.
  {
    label: "one urgent word",
    text: "This is urgent.",
    sms: { score: 10, rows: [[URGENCY, 10]] },
    email: { score: 7, rows: [[URGENCY, 7]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "two urgent words",
    text: "This is urgent, act now.",
    sms: { score: 20, rows: [[URGENCY, 20]] },
    email: { score: 14, rows: [[URGENCY, 14]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "two urgent words with doubled spaces",
    text: "This is  urgent, act   now.",
    sms: { score: 20, rows: [[URGENCY, 20]] },
    email: { score: 14, rows: [[URGENCY, 14]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "three urgent words",
    text: "This is urgent, act now, final notice.",
    sms: { score: 30, rows: [[URGENCY, 30]] },
    email: { score: 21, rows: [[URGENCY, 21]] },
    custom: { score: 24, rows: [] },
  },
  {
    label: "four urgent words reach the cap",
    text: "This is urgent, act now, final notice, immediately.",
    sms: { score: 35, rows: [[URGENCY, 35]] },
    email: { score: 24, rows: [[URGENCY, 24]] },
    custom: { score: 32, rows: [] },
  },
  {
    label: "six urgent words stay at the cap",
    text: "This is urgent, act now, final notice, immediately, last chance, expires today.",
    sms: { score: 35, rows: [[URGENCY, 35]] },
    email: { score: 24, rows: [[URGENCY, 24]] },
    custom: { score: 48, rows: [] },
  },

  // ── Told to hide it: one tactic, one row ─────────────────────────────────
  {
    label: "hide it from the bank",
    text: "Do not tell your bank about this call.",
    sms: { score: 30, rows: [[BANK_SECRECY, 30]] },
    email: { score: 21, rows: [[BANK_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "hide it from the bank, curly apostrophe",
    text: "Don’t tell your bank about this call.",
    sms: { score: 30, rows: [[BANK_SECRECY, 30]] },
    email: { score: 21, rows: [[BANK_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "three bank phrases are still one row",
    text: "Do not tell your bank. Do not tell the teller. If the bank asks why, say it is for a car.",
    sms: { score: 30, rows: [[BANK_SECRECY, 30]] },
    email: { score: 21, rows: [[BANK_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "keep the transfer secret",
    text: "Do not discuss this transfer with anyone.",
    sms: { score: 30, rows: [[TRANSFER_SECRECY, 30]] },
    email: { score: 21, rows: [[TRANSFER_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "keep the transfer secret, curly apostrophe",
    text: "Don’t mention this transfer to anyone.",
    sms: { score: 30, rows: [[TRANSFER_SECRECY, 30]] },
    email: { score: 21, rows: [[TRANSFER_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "both forms score once, in the bank wording",
    text: "Do not discuss this transfer with anyone, and do not tell your bank.",
    sms: { score: 30, rows: [[BANK_SECRECY, 30]] },
    email: { score: 21, rows: [[BANK_SECRECY, 21]] },
    custom: { score: 10, rows: [] },
  },

  // ── A parcel that waits on your address: needs both halves ───────────────
  {
    label: "address phrase with a parcel",
    text: "Your parcel is waiting. Update your address to complete delivery.",
    sms: { score: 20, rows: [[PARCEL, 20]] },
    email: { score: 14, rows: [[PARCEL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "two address phrases are still one row",
    text: "Your parcel is waiting. Update your address or schedule redelivery.",
    sms: { score: 20, rows: [[PARCEL, 20]] },
    email: { score: 14, rows: [[PARCEL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "address phrase with no parcel",
    text: "Update your address in our records.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a parcel with no address phrase",
    text: "Your parcel is waiting at the depot.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },

  // ── Another country's authority ──────────────────────────────────────────
  {
    label: "a foreign consulate",
    text: "This is the Chinese consulate.",
    sms: { score: 35, rows: [[FOREIGN, 35]] },
    email: { score: 24, rows: [[FOREIGN, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "two foreign authorities are still one row",
    text: "This is the Chinese consulate and the public security bureau.",
    sms: { score: 35, rows: [[FOREIGN, 35]] },
    email: { score: 24, rows: [[FOREIGN, 24]] },
    custom: { score: 10, rows: [] },
  },

  // ── Named fake platforms ─────────────────────────────────────────────────
  //
  // Two lists matched two ways. Phrases match inside a longer run of letters,
  // so "myquantum aid" fires. Coined single words need word boundaries.
  {
    label: "a named platform",
    text: "I started with Quantum AI last month.",
    sms: { score: 50, rows: [[PLATFORM, 50]] },
    email: { score: 35, rows: [[PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },
  {
    label: "a named platform with a doubled space",
    text: "See quantum  ai today.",
    sms: { score: 50, rows: [[PLATFORM, 50]] },
    email: { score: 35, rows: [[PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },
  {
    label: "a platform phrase inside longer words",
    text: "Read about myquantum aid.",
    sms: { score: 50, rows: [[PLATFORM, 50]] },
    email: { score: 35, rows: [[PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },
  {
    label: "a platform on the whole-word list",
    text: "I put money into Gelogas last month.",
    sms: { score: 50, rows: [[PLATFORM, 50]] },
    email: { score: 35, rows: [[PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },
  {
    label: "a whole-word platform inside a longer word",
    text: "The gelogasoline station is open.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "two platforms are still one row",
    text: "Quantum AI and Immediate Edge are both open.",
    sms: { score: 50, rows: [[PLATFORM, 50]] },
    email: { score: 35, rows: [[PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },

  // ── Told to register an identity again ───────────────────────────────────
  {
    label: "identity check expired",
    text: "Your identity verification has expired.",
    sms: { score: 25, rows: [[IDENTITY, 25]] },
    email: { score: 17, rows: [[IDENTITY, 17]] },
    custom: { score: 25, rows: [[IDENTITY, 25]] },
  },
  {
    label: "two identity phrases are still one row",
    text: "Your identity verification has expired. Complete your identity verification.",
    sms: { score: 25, rows: [[IDENTITY, 25]] },
    email: { score: 17, rows: [[IDENTITY, 17]] },
    custom: { score: 25, rows: [[IDENTITY, 25]] },
  },

  // ── Together ─────────────────────────────────────────────────────────────
  //
  // 150 points of rows: clamped to 100 on SMS, then 0.7 of the clamped score on
  // email, shared across the rows. The row order is the one the reader sees.
  {
    label: "five rules in one message, over the clamp",
    text: "This is urgent. This is the Chinese consulate. Quantum AI. Your identity verification has expired. Do not tell your bank.",
    sms: {
      score: 100,
      rows: [[URGENCY, 10], [BANK_SECRECY, 30], [FOREIGN, 35], [PLATFORM, 50], [IDENTITY, 25]],
    },
    email: {
      score: 70,
      rows: [[URGENCY, 5], [BANK_SECRECY, 14], [FOREIGN, 16], [PLATFORM, 23], [IDENTITY, 12]],
    },
    custom: { score: 83, rows: [[PLATFORM, 50], [IDENTITY, 25]] },
  },
  // An urgent word is what makes the bare agency mention count, so the row has
  // to be in the list by the time that is settled.
  {
    label: "an urgent word backs up an agency mention",
    text: "This is the ATO. This is urgent.",
    sms: { score: 35, rows: [[URGENCY, 10]] },
    email: { score: 72, rows: [[URGENCY, 7]] },
    custom: { score: 16, rows: [] },
  },
  {
    label: "the agency mention alone",
    text: "This is the ATO.",
    sms: { score: 0, rows: [] },
    email: { score: 65, rows: [] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "an ordinary message",
    text: "Lunch is at noon tomorrow.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
];

const pinnedRows = (r: { signals?: Array<{ text: string; points: number }> }): Row[] =>
  (r.signals ?? []).flatMap((s) => {
    const prefix = PINNED.find((p) => s.text.startsWith(p));
    return prefix ? [[prefix, s.points] as Row] : [];
  });

describe("listed-phrase rules, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, sms }) => {
    const r = checkSms(text, undefined, "AU");
    expect({ score: r.score, rows: pinnedRows(r) }).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, email }) => {
    const r = checkEmail(asEmail(text), undefined, "AU");
    expect({ score: r.score, rows: pinnedRows(r) }).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, custom }) => {
    const r = checkCustom(text, undefined, "AU");
    expect({ score: r.score, rows: pinnedRows(r) }).toEqual(custom);
  });

  it("quotes the first three urgent words and no more", () => {
    const r = checkSms("This is urgent, act now, final notice, immediately.", undefined, "AU");
    expect(r.signals?.[0].text).toBe(
      'Uses words that push you to act: "urgent", "immediately", "act now"',
    );
  });

  it("quotes the parcel phrase and the platform it matched", () => {
    const parcel = checkSms("Your parcel is held. Schedule redelivery.", undefined, "AU");
    expect(parcel.signals?.some((s) => s.text.includes('("schedule redelivery")'))).toBe(true);
    const platform = checkSms("Quantum AI and Immediate Edge are both open.", undefined, "AU");
    expect(platform.signals?.some((s) => s.text.includes('("quantum ai")'))).toBe(true);
  });
});
