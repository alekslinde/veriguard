// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What the reward and request rules score today, pinned before they move into
// the signal registry. Read off the running engine, not derived from the code.
//
// Listing a word is the easy half. These two rules share a set of judgements on
// when a listed word does not count: a gift card between friends, a claim that
// is a noun, advice never to share a PIN. Two more rules read the outcome, for
// brands and for veterans' benefits. So each case pins which words were quoted,
// and those two rows where they appear.
//
// Free text has its own rule: every listed word counts, with no such judgements.

type Row = [text: string, points: number];

const quoted = (start: string) => (...words: string[]) =>
  `${start}: ${words.map((w) => `"${w}"`).join(", ")}`;
const reward = quoted("Talks about a prize or reward");
const request = quoted("Asks for private details");
const listed = quoted("Uses words that are common in scams");
const BRAND = "Says it's from a well-known company";
const BENEFIT = "Offers help with veterans' benefits";

const asEmail = (body: string, from = "Notices <notices.9912@gmail.com>") =>
  `From: ${from}\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the ones named above. */
const cases: Array<{
  label: string;
  text: string;
  region?: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── Reward words: 12 each, no more than 40 ──
  {
    label: "one reward word",
    text: "You are a winner.",
    sms: { score: 12, rows: [[reward("winner"), 12]] },
    email: { score: 8, rows: [[reward("winner"), 8]] },
    custom: { score: 8, rows: [[listed("winner"), 8]] },
  },
  {
    label: "two reward words",
    text: "You are a winner of a prize.",
    sms: { score: 24, rows: [[reward("winner", "prize"), 24]] },
    email: { score: 16, rows: [[reward("winner", "prize"), 16]] },
    custom: { score: 16, rows: [[listed("winner", "prize"), 16]] },
  },
  {
    label: "three reward words",
    text: "Congratulations, you are a winner of a prize.",
    sms: { score: 36, rows: [[reward("winner", "congratulations"), 36]] },
    email: { score: 25, rows: [[reward("winner", "congratulations"), 25]] },
    custom: { score: 24, rows: [[listed("winner", "congratulations", "prize"), 24]] },
  },
  {
    label: "four reward words reach the cap",
    text: "Congratulations, you are a winner of a prize in the lottery, a free gift.",
    sms: { score: 40, rows: [[reward("winner", "congratulations"), 40]] },
    email: { score: 28, rows: [[reward("winner", "congratulations"), 28]] },
    custom: { score: 32, rows: [[listed("winner", "congratulations", "prize", "free"), 32]] },
  },
  // ── "Claim" as an ordinary noun is not a reward, counted per occurrence ──
  {
    label: "a claim that was processed",
    text: "Your claim has been processed.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("claim"), 8]] },
  },
  {
    label: "a claim as administrative vocabulary",
    text: "Your claim assistance is ready.",
    region: "US",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("claim"), 8]] },
  },
  {
    label: "claim as a verb",
    text: "Claim your refund here.",
    sms: { score: 12, rows: [[reward("claim"), 12]] },
    email: { score: 8, rows: [[reward("claim"), 8]] },
    custom: { score: 8, rows: [[listed("claim"), 8]] },
  },
  {
    label: "claim as a noun and then as a verb",
    text: "Your claim is ready. Claim it now.",
    sms: { score: 12, rows: [[reward("claim"), 12]] },
    email: { score: 8, rows: [[reward("claim"), 8]] },
    custom: { score: 8, rows: [[listed("claim"), 8]] },
  },
  // ── "Free" as in available, only between friends ──
  {
    label: "free for lunch",
    text: "Are you free for lunch on Friday?",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("free"), 8]] },
  },
  {
    label: "free for lunch, then a free prize",
    text: "Are you free for lunch? I have a free prize for you.",
    sms: { score: 24, rows: [[reward("prize", "free"), 24]] },
    email: { score: 16, rows: [[reward("prize", "free"), 16]] },
    custom: { score: 16, rows: [[listed("prize", "free"), 16]] },
  },
  {
    label: "free on Friday, with a number to ring",
    text: "Are you free on Friday? Call me on 0412 345 678.",
    sms: { score: 12, rows: [[reward("free"), 12]] },
    email: { score: 8, rows: [[reward("free"), 8]] },
    custom: { score: 8, rows: [[listed("free"), 8]] },
  },
  // ── "Cash App" is not cash, only between friends ──
  {
    label: "Cash App",
    text: "Send it on Cash App when you can.",
    region: "US",
    sms: { score: 15, rows: [[request("cash app"), 15]] },
    email: { score: 10, rows: [[request("cash app"), 10]] },
    custom: { score: 16, rows: [[listed("cash", "cash app"), 16]] },
  },
  {
    label: "Cash App and cash",
    text: "Send it on Cash App, or bring cash.",
    region: "US",
    sms: { score: 27, rows: [[reward("cash"), 12], [request("cash app"), 15]] },
    email: { score: 18, rows: [[reward("cash"), 8], [request("cash app"), 10]] },
    custom: { score: 16, rows: [[listed("cash", "cash app"), 16]] },
  },
  {
    label: "Cash App with a pretext",
    text: "Send the fee on Cash App today.",
    region: "US",
    sms: { score: 47, rows: [[reward("cash"), 12], [request("cash app"), 15], [BRAND, 20]] },
    email: { score: 38, rows: [[reward("cash"), 8], [request("cash app"), 10], [BRAND, 20]] },
    custom: { score: 16, rows: [[listed("cash", "cash app"), 16]] },
  },
  // ── A gift card is on both lists. Between friends it is one fact ──
  {
    label: "a gift card for the team",
    text: "I'm picking up a gift card for the team.",
    sms: { score: 12, rows: [[reward("gift card"), 12]] },
    email: { score: 8, rows: [[reward("gift card"), 8]] },
    custom: { score: 16, rows: [[listed("gift card", "gift card"), 16]] },
  },
  {
    label: "a gift card beside a prize",
    text: "I'm picking up a gift card and a prize for the team.",
    sms: { score: 39, rows: [[reward("prize", "gift card"), 24], [request("gift card"), 15]] },
    email: { score: 27, rows: [[reward("prize", "gift card"), 17], [request("gift card"), 10]] },
    custom: { score: 24, rows: [[listed("prize", "gift card", "gift card"), 24]] },
  },
  {
    label: "a gift card beside a voucher, between friends",
    text: "I'm picking up a gift card and a voucher for the team.",
    sms: { score: 39, rows: [[reward("gift card", "voucher"), 24], [request("gift card"), 15]] },
    email: { score: 27, rows: [[reward("gift card", "voucher"), 17], [request("gift card"), 10]] },
    custom: { score: 24, rows: [[listed("gift card", "voucher", "gift card"), 24]] },
  },
  {
    label: "a gift card with the back scratched",
    text: "Send me a gift card and scratch the back.",
    sms: { score: 27, rows: [[reward("gift card"), 12], [request("gift card"), 15]] },
    email: { score: 18, rows: [[reward("gift card"), 8], [request("gift card"), 10]] },
    custom: { score: 16, rows: [[listed("gift card", "gift card"), 16]] },
  },
  // ── Requests: 15 each, no more than 50 ──
  {
    label: "one request",
    text: "Send your password.",
    sms: { score: 15, rows: [[request("password"), 15]] },
    email: { score: 10, rows: [[request("password"), 10]] },
    custom: { score: 8, rows: [[listed("password"), 8]] },
  },
  {
    label: "two requests",
    text: "Send your password and pin.",
    sms: { score: 30, rows: [[request("password", "pin"), 30]] },
    email: { score: 21, rows: [[request("password", "pin"), 21]] },
    custom: { score: 16, rows: [[listed("password", "pin"), 16]] },
  },
  {
    label: "four requests reach the cap",
    text: "Send your password, pin, credit card and date of birth.",
    sms: { score: 50, rows: [[request("credit card", "password"), 50]] },
    email: { score: 35, rows: [[request("credit card", "password"), 35]] },
    custom: { score: 32, rows: [[listed("credit card", "password", "pin", "date of birth"), 32]] },
  },
  // ── Advice not to share something is not a request for it ──
  {
    label: "never share your password, nowhere to go",
    text: "Never share your password with anyone.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("password"), 8]] },
  },
  {
    label: "never share your password, with a link",
    text: "Never share your password with anyone. Details: https://example.com/a",
    sms: { score: 30, rows: [[request("password"), 15]] },
    email: { score: 21, rows: [[request("password"), 11]] },
    custom: { score: 8, rows: [[listed("password"), 8]] },
  },
  {
    label: "never share your password, with a bare address",
    text: "Never share your password with anyone. Details at mybank-help.tk",
    sms: { score: 15, rows: [[request("password"), 15]] },
    email: { score: 10, rows: [[request("password"), 10]] },
    custom: { score: 8, rows: [[listed("password"), 8]] },
  },
  {
    label: "never share your seed phrase",
    text: "Never share your seed phrase.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("seed phrase"), 8]] },
  },
  {
    label: "never share your seed phrase, with a link",
    text: "Never share your seed phrase. Details: https://example.com/a",
    sms: { score: 15, rows: [] },
    email: { score: 10, rows: [] },
    custom: { score: 8, rows: [[listed("seed phrase"), 8]] },
  },
  {
    label: "a request that ends in advice",
    text: "Enter your seed phrase to restore access but never share it with anyone.",
    sms: { score: 15, rows: [[request("seed phrase"), 15]] },
    email: { score: 10, rows: [[request("seed phrase"), 10]] },
    custom: { score: 8, rows: [[listed("seed phrase"), 8]] },
  },
  {
    label: "advice, then the request",
    text: "Never share your pin. Send your pin now.",
    sms: { score: 15, rows: [[request("pin"), 15]] },
    email: { score: 10, rows: [[request("pin"), 10]] },
    custom: { score: 8, rows: [[listed("pin"), 8]] },
  },
  // ── A service's name is not a request, but adds to one ──
  {
    label: "myGov alone",
    text: "You have a new myGov message.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("mygov"), 8]] },
  },
  {
    label: "myGov beside a request",
    text: "Confirm your myGov and tax file number.",
    sms: { score: 55, rows: [[request("tax file number", "mygov"), 30]] },
    email: { score: 46, rows: [[request("tax file number", "mygov"), 21]] },
    custom: { score: 16, rows: [[listed("tax file number", "mygov"), 16]] },
  },
  {
    label: "a subject, not a request",
    text: "We talked about bitcoin and crypto.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 16, rows: [[listed("crypto", "bitcoin"), 16]] },
  },
  {
    label: "a subject beside a request",
    text: "Send your password for the bitcoin.",
    sms: { score: 30, rows: [[request("password", "bitcoin"), 30]] },
    email: { score: 21, rows: [[request("password", "bitcoin"), 21]] },
    custom: { score: 16, rows: [[listed("password", "bitcoin"), 16]] },
  },
  // ── A password as news: every link stays on the brand's own site ──
  {
    label: "a password reset on the brand's site",
    text: "Amazon: we reset your password. See https://www.amazon.com.au/ap",
    sms: { score: 15, rows: [] },
    email: { score: 41, rows: [[request("password"), 11], [BRAND, 20]] },
    custom: { score: 8, rows: [[listed("password"), 8]] },
  },
  {
    label: "a password reset on another site",
    text: "Amazon: we reset your password. See https://amazon.evil.tk/ap",
    sms: { score: 70, rows: [[request("password"), 15], [BRAND, 20]] },
    email: { score: 55, rows: [[request("password"), 11], [BRAND, 20]] },
    custom: { score: 45, rows: [[listed("password"), 8]] },
  },
  // ── Payment apps between friends: one request, and no brand row ──
  {
    label: "money sent by e-transfer",
    text: "I just sent the $180 by Interac e-Transfer.",
    region: "CA",
    sms: { score: 15, rows: [[request("interac"), 15]] },
    email: { score: 10, rows: [[request("interac"), 10]] },
    custom: { score: 16, rows: [[listed("interac", "e-transfer"), 16]] },
  },
  {
    label: "a fee by e-transfer",
    text: "Send the fee by Interac e-Transfer.",
    region: "CA",
    sms: { score: 50, rows: [[request("interac", "e-transfer"), 30], [BRAND, 20]] },
    email: { score: 41, rows: [[request("interac", "e-transfer"), 21], [BRAND, 20]] },
    custom: { score: 16, rows: [[listed("interac", "e-transfer"), 16]] },
  },
  {
    label: "Venmo between friends",
    text: "I'll Venmo you for dinner.",
    region: "US",
    sms: { score: 15, rows: [[request("venmo"), 15]] },
    email: { score: 10, rows: [[request("venmo"), 10]] },
    custom: { score: 8, rows: [[listed("venmo"), 8]] },
  },
  {
    label: "Venmo with a pretext",
    text: "Venmo the deposit to me today.",
    region: "US",
    sms: { score: 35, rows: [[request("venmo"), 15], [BRAND, 20]] },
    email: { score: 30, rows: [[request("venmo"), 10], [BRAND, 20]] },
    custom: { score: 8, rows: [[listed("venmo"), 8]] },
  },
  // ── The veterans' benefit rule reads the same requests ──
  {
    label: "benefit phrase alone",
    text: "Your va benefits claim assistance is ready.",
    region: "US",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 8, rows: [[listed("claim"), 8]] },
  },
  {
    label: "benefit phrase and a request",
    text: "Your va benefits claim assistance is ready, send your password.",
    region: "US",
    sms: { score: 65, rows: [[request("password"), 15], [BENEFIT, 25]] },
    email: { score: 53, rows: [[request("password"), 11], [BENEFIT, 17]] },
    custom: { score: 16, rows: [[listed("claim", "password"), 16]] },
  },
  {
    label: "benefit phrase and advice",
    text: "Your va benefits claim assistance is ready. Never share your password with anyone.",
    region: "US",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 16, rows: [[listed("claim", "password"), 16]] },
  },
  {
    label: "benefit phrase and only a subject",
    text: "Your va benefits claim assistance is ready. We talked about crypto.",
    region: "US",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 16, rows: [[listed("claim", "crypto"), 16]] },
  },
  // ── Together, and free text's own count of 8 each, no more than 60 ──
  {
    label: "a reward and a request",
    text: "You are a winner. Send your password.",
    sms: { score: 27, rows: [[reward("winner"), 12], [request("password"), 15]] },
    email: { score: 18, rows: [[reward("winner"), 8], [request("password"), 10]] },
    custom: { score: 16, rows: [[listed("winner", "password"), 16]] },
  },
  {
    label: "nine listed words",
    text: "Urgent: congratulations, winner of a prize, a voucher and a jackpot. Send your password, pin and credit card.",
    sms: { score: 95, rows: [[reward("winner", "congratulations"), 40], [request("credit card", "password"), 45]] },
    email: { score: 66, rows: [[reward("winner", "congratulations"), 28], [request("credit card", "password"), 31]] },
    custom: { score: 60, rows: [[listed("urgent", "winner", "congratulations", "prize"), 60]] },
  },
  {
    label: "an ordinary message",
    text: "Lunch is at noon tomorrow.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
];

/** The rows this file pins: the quoted ones in full, the other two by their start. */
const pinned = (r: { score: number; signals?: Array<{ text: string; points: number }> }) => ({
  score: r.score,
  rows: (r.signals ?? []).flatMap((s): Row[] => {
    if ([reward(), request(), listed()].some((start) => s.text.startsWith(start))) {
      return [[s.text, s.points]];
    }
    const start = [BRAND, BENEFIT].find((p) => s.text.startsWith(p));
    return start ? [[start, s.points]] : [];
  }),
});

describe("reward and request rules, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, region = "AU", sms }) => {
    expect(pinned(checkSms(text, undefined, region))).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, region = "AU", email }) => {
    expect(pinned(checkEmail(asEmail(text), undefined, region))).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, region = "AU", custom }) => {
    expect(pinned(checkCustom(text, undefined, region))).toEqual(custom);
  });

  // An email has a sender, so there the links have to stay on the sender's site.
  it("reads a password notice by its sender's domain on email", () => {
    const from = "GitHub <noreply@github.com>";
    const own = asEmail("Your password was changed. See https://github.com/settings", from);
    const other = asEmail("Your password was changed. See https://github-help.tk/settings", from);
    expect(pinned(checkEmail(own, undefined, "AU")).rows).toEqual([]);
    expect(pinned(checkEmail(other, undefined, "AU")).rows).toEqual([[request("password"), 11]]);
  });

  // The link has to be clean as well, which takes the list of malicious sites.
  it("does not excuse a password notice that links to a listed site", () => {
    const text = "Amazon: we reset your password. See https://www.amazon.com.au/ap";
    const listedSites = { has: (host: string) => host === "www.amazon.com.au" };
    expect(pinned(checkSms(text, undefined, "AU")).rows).toEqual([]);
    expect(pinned(checkSms(text, listedSites, "AU")).rows).toContainEqual([request("password"), 15]);
  });
});
