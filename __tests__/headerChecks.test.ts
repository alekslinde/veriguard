// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { analyseEmailIdentities, parseEmailHeaders } from "@veriguard/detect/emailHeaders";
import { checkEmail } from "@veriguard/detect/scamDetector";

// What an email's headers contradict among themselves, and what each contradiction
// is worth. The scores, the rows and their order were read off the engine before
// these checks moved into the signal registry. One has changed since: replies to a
// subdomain of the sender's.
//
// The points on each row were not: the first row used to carry the total and the
// rest showed 0, so a Reply-To that goes elsewhere beside a false name read as 80
// and 0. Each row now shows its own.

type Row = [start: string, points: number];

const REPLY_TO = "Replies go to a different address";
const NAME = "Says it's from \"";
const ADDRESS_IN_NAME = "Shows one address but was sent from another";
const RETURN = "The return address (";
const SPF = "May not really come from";
const DMARC = "Failed a check for faked senders";
const UNPROTECTED = "Nothing stops people faking email from";
const SIGNER = "Signed by someone other than the sender";
const LANGUAGE = "Written with the language set to";
const ENDING = "The sender's address ends in";
const NO_NAME = "Doesn't use your name";
/** The rows these checks leave. The two others are here for the order of the evidence. */
const CHECKS = [REPLY_TO, NAME, ADDRESS_IN_NAME, RETURN, SPF, DMARC, UNPROTECTED, SIGNER, LANGUAGE];
const PINNED = [...CHECKS, ENDING, NO_NAME];

/** Scores are the whole email's; rows are only the ones named above. */
const cases: Array<{ label: string; text: string; score: number; rows: Row[] }> = [
  // ── Replies go elsewhere ──
  {
    label: "Replies go elsewhere: another domain",
    text: "From: Sam <sam@example.org>\nReply-To: b@example.net\n\nHello.",
    score: 40,
    rows: [[REPLY_TO, 40]],
  },
  {
    label: "Replies go elsewhere: the same domain",
    text: "From: Sam <sam@example.org>\nReply-To: b@example.org\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Replies go elsewhere: the same domain in capitals",
    text: "From: Sam <sam@example.org>\nReply-To: b@EXAMPLE.ORG\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Replies go elsewhere: another domain in capitals",
    text: "From: Sam <SAM@EXAMPLE.ORG>\nReply-To: B@EXAMPLE.NET\n\nHello.",
    score: 40,
    rows: [[REPLY_TO, 40]],
  },
  {
    label: "Replies go elsewhere: a subdomain",
    text: "From: Sam <sam@example.org>\nReply-To: b@mail.example.org\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Replies go elsewhere: no sender",
    text: "Reply-To: b@example.net\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Replies go elsewhere: no address in it",
    text: "From: Sam <sam@example.org>\nReply-To: nobody\n\nHello.",
    score: 0,
    rows: [],
  },
  // ── A name that isn't who sent it ──
  {
    label: "A name that isn't who sent it: a brand",
    text: "From: PayPal <a@example.org>\n\nHello.",
    score: 40,
    rows: [[NAME, 40]],
  },
  {
    label: "A name that isn't who sent it: a brand of two words",
    text: "From: Uber Eats <a@example.org>\n\nHello.",
    score: 60,
    rows: [[NAME, 40]],
  },
  {
    label: "A name that isn't who sent it: a brand of two words, from its own site",
    text: "From: Uber Eats <a@ubereats.com>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand, from its own site",
    text: "From: PayPal <a@paypal.com>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand, from an address with its name in it",
    text: "From: PayPal <a@paypal.example.org>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand, from a .com.au address",
    text: "From: PayPal <a@example.com.au>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand, from a .gov.au address",
    text: "From: PayPal <a@example.gov.au>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a short brand, told apart by its capitals",
    text: "From: ANZfalcon <a@example.org>\n\nHello.",
    score: 40,
    rows: [[NAME, 40]],
  },
  {
    label: "A name that isn't who sent it: a person",
    text: "From: Franz <a@example.org>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand, and no address",
    text: "From: PayPal <nobody>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: another address",
    text: "From: \"sam@example.net\" <a@example.org>\n\nHello.",
    score: 35,
    rows: [[ADDRESS_IN_NAME, 35]],
  },
  {
    label: "A name that isn't who sent it: another address in capitals",
    text: "From: \"SAM@EXAMPLE.NET\" <a@example.org>\n\nHello.",
    score: 35,
    rows: [[ADDRESS_IN_NAME, 35]],
  },
  {
    label: "A name that isn't who sent it: its own domain's address",
    text: "From: \"sam@example.org\" <a@example.org>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "A name that isn't who sent it: a brand's address, so both",
    text: "From: \"service@paypal.com\" <a@example.org>\n\nHello.",
    score: 75,
    rows: [[NAME, 40], [ADDRESS_IN_NAME, 35]],
  },
  {
    label: "A name that isn't who sent it: a brand's address, on a .com.au address",
    text: "From: \"service@paypal.com\" <a@example.com.au>\n\nHello.",
    score: 35,
    rows: [[ADDRESS_IN_NAME, 35]],
  },
  // ── The return address ──
  {
    label: "The return address: another domain",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.net>\n\nHello.",
    score: 20,
    rows: [[RETURN, 20]],
  },
  {
    label: "The return address: the same domain",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.org>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "The return address: a subdomain",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@bounce.example.org>\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "The return address: another domain, and DMARC passed",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.net>\nAuthentication-Results: mx.example.net; dmarc=pass\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "The return address: another domain, and DMARC failed",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.net>\nAuthentication-Results: mx.example.net; dmarc=fail\n\nHello.",
    score: 60,
    rows: [[RETURN, 20], [DMARC, 40]],
  },
  {
    label: "The return address: another domain, and DMARC none",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.net>\nAuthentication-Results: mx.example.net; dmarc=none\n\nHello.",
    score: 20,
    rows: [[RETURN, 20]],
  },
  {
    label: "The return address: another domain, and only SPF passed",
    text: "From: Sam <sam@example.org>\nReturn-Path: <b@example.net>\nAuthentication-Results: mx.example.net; spf=pass\n\nHello.",
    score: 20,
    rows: [[RETURN, 20]],
  },
  {
    label: "The return address: no sender",
    text: "Return-Path: <b@example.net>\n\nHello.",
    score: 0,
    rows: [],
  },
  // ── Failed checks for faked senders ──
  {
    label: "Failed checks for faked senders: SPF failed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; spf=fail\n\nHello.",
    score: 35,
    rows: [[SPF, 35]],
  },
  {
    label: "Failed checks for faked senders: SPF soft-failed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; spf=softfail\n\nHello.",
    score: 35,
    rows: [[SPF, 35]],
  },
  {
    label: "Failed checks for faked senders: SPF neutral",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; spf=neutral\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Failed checks for faked senders: SPF passed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; spf=pass\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Failed checks for faked senders: SPF failed, and no sender",
    text: "Authentication-Results: mx.example.net; spf=fail\n\nHello.",
    score: 35,
    rows: [[SPF, 35]],
  },
  {
    label: "Failed checks for faked senders: DMARC failed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dmarc=fail\n\nHello.",
    score: 40,
    rows: [[DMARC, 40]],
  },
  {
    label: "Failed checks for faked senders: DMARC passed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dmarc=pass\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Failed checks for faked senders: DMARC failed, and no sender",
    text: "Authentication-Results: mx.example.net; dmarc=fail\n\nHello.",
    score: 40,
    rows: [[DMARC, 40]],
  },
  {
    label: "Failed checks for faked senders: DMARC none",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dmarc=none\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Failed checks for faked senders: DMARC none, with a brand's name",
    text: "From: PayPal <a@example.org>\nAuthentication-Results: mx.example.net; dmarc=none\n\nHello.",
    score: 65,
    rows: [[NAME, 40], [UNPROTECTED, 25]],
  },
  {
    label: "Failed checks for faked senders: DMARC none, from the brand's own site",
    text: "From: PayPal <a@paypal.com>\nAuthentication-Results: mx.example.net; dmarc=none\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Failed checks for faked senders: DMARC failed, with a brand's name",
    text: "From: PayPal <a@example.org>\nAuthentication-Results: mx.example.net; dmarc=fail\n\nHello.",
    score: 80,
    rows: [[NAME, 40], [DMARC, 40]],
  },
  // ── Who signed it ──
  {
    label: "Who signed it: another domain",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.net\n\nHello.",
    score: 15,
    rows: [[SIGNER, 15]],
  },
  {
    label: "Who signed it: another domain in capitals",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=EXAMPLE.NET\n\nHello.",
    score: 15,
    rows: [[SIGNER, 15]],
  },
  {
    label: "Who signed it: the sender's",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.org\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Who signed it: a subdomain of the sender's",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=mail.example.org\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Who signed it: the domain above the sender's",
    text: "From: Sam <sam@mail.example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.org\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Who signed it: one that only ends like the sender's",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=myexample.org\n\nHello.",
    score: 15,
    rows: [[SIGNER, 15]],
  },
  {
    label: "Who signed it: one the sender's only ends like",
    text: "From: Sam <sam@myexample.org>\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.org\n\nHello.",
    score: 15,
    rows: [[SIGNER, 15]],
  },
  {
    label: "Who signed it: another domain, and it failed",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=fail header.d=example.net\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Who signed it: nobody named",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; dkim=pass\n\nHello.",
    score: 0,
    rows: [],
  },
  {
    label: "Who signed it: another domain, and no sender",
    text: "Authentication-Results: mx.example.net; dkim=pass header.d=example.net\n\nHello.",
    score: 0,
    rows: [],
  },
  // ── The language it was written in ──
  {
    label: "The language it was written in: not English, with a brand's name",
    text: "From: PayPal <a@example.org>\nAccept-Language: sv-SE\n\nHello.",
    score: 55,
    rows: [[NAME, 40], [LANGUAGE, 15]],
  },
  {
    label: "The language it was written in: not English in capitals, with a brand's name",
    text: "From: PayPal <a@example.org>\nAccept-Language: SV-SE\n\nHello.",
    score: 55,
    rows: [[NAME, 40], [LANGUAGE, 15]],
  },
  {
    label: "The language it was written in: English, with a brand's name",
    text: "From: PayPal <a@example.org>\nAccept-Language: en-AU\n\nHello.",
    score: 40,
    rows: [[NAME, 40]],
  },
  {
    label: "The language it was written in: English in capitals, with a brand's name",
    text: "From: PayPal <a@example.org>\nAccept-Language: EN-AU\n\nHello.",
    score: 40,
    rows: [[NAME, 40]],
  },
  {
    label: "The language it was written in: English second, with a brand's name",
    text: "From: PayPal <a@example.org>\nAccept-Language: sv-SE, en-AU\n\nHello.",
    score: 55,
    rows: [[NAME, 40], [LANGUAGE, 15]],
  },
  {
    label: "The language it was written in: not English, and no brand",
    text: "From: Sam <sam@example.org>\nAccept-Language: sv-SE\n\nHello.",
    score: 0,
    rows: [],
  },
  // ── Together, for the order of the rows ──
  {
    label: "Together, for the order of the rows: Reply-To and a brand's name",
    text: "From: PayPal <a@example.org>\nReply-To: b@example.net\n\nHello.",
    score: 80,
    rows: [[REPLY_TO, 40], [NAME, 40]],
  },
  {
    label: "Together, for the order of the rows: the two addresses that differ",
    text: "From: Sam <sam@example.org>\nReply-To: b@example.net\nReturn-Path: <c@example.com>\n\nHello.",
    score: 60,
    rows: [[REPLY_TO, 40], [RETURN, 20]],
  },
  {
    label: "Together, for the order of the rows: the failed checks",
    text: "From: Sam <sam@example.org>\nAuthentication-Results: mx.example.net; spf=fail\nAuthentication-Results: mx.example.net; dmarc=fail\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.net\n\nHello.",
    score: 90,
    rows: [[SPF, 35], [DMARC, 40], [SIGNER, 15]],
  },
  {
    label: "Together, for the order of the rows: everything that can be, with DMARC failed",
    text: "From: \"service@paypal.com\" <a@example.org>\nReply-To: b@example.net\nReturn-Path: <c@example.com>\nAuthentication-Results: mx.example.net; spf=softfail\nAuthentication-Results: mx.example.net; dmarc=fail\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.net\nAccept-Language: sv-SE\n\nHello.",
    score: 100,
    rows: [[REPLY_TO, 40], [NAME, 40], [ADDRESS_IN_NAME, 35], [RETURN, 20], [SPF, 35], [DMARC, 40], [SIGNER, 15], [LANGUAGE, 15]],
  },
  {
    label: "Together, for the order of the rows: everything that can be, with DMARC none",
    text: "From: \"service@paypal.com\" <a@example.org>\nReply-To: b@example.net\nReturn-Path: <c@example.com>\nAuthentication-Results: mx.example.net; spf=fail\nAuthentication-Results: mx.example.net; dmarc=none\nAuthentication-Results: mx.example.net; dkim=pass header.d=example.net\nAccept-Language: sv-SE\n\nHello.",
    score: 100,
    rows: [[REPLY_TO, 40], [NAME, 40], [ADDRESS_IN_NAME, 35], [RETURN, 20], [SPF, 35], [UNPROTECTED, 25], [SIGNER, 15], [LANGUAGE, 15]],
  },
  {
    label: "Together, for the order of the rows: after the sender's address, before the greeting",
    text: "From: PayPal <a@example.tk>\nReply-To: b@example.net\nSubject: Dear Customer\n\nHello.",
    score: 100,
    rows: [[ENDING, 30], [REPLY_TO, 40], [NAME, 40], [NO_NAME, 15]],
  },
];

describe("header checks", () => {
  it.each(cases)("$label", ({ text, score, rows }) => {
    const result = checkEmail(text);
    const pinned = (result.signals ?? []).flatMap((s): Row[] => {
      const start = PINNED.find((p) => s.text.startsWith(p));
      return start ? [[start, s.points]] : [];
    });
    expect({ score: result.score, rows: pinned }).toEqual({ score, rows });
  });

  // Published, and used on headers that never reach `checkEmail`.
  it.each(cases)("the same found by analyseEmailIdentities: $label", ({ text, rows }) => {
    const { flags, score } = analyseEmailIdentities(parseEmailHeaders(text));
    const mine = rows.filter(([start]) => CHECKS.includes(start));
    expect(flags.map((f) => CHECKS.find((start) => f.startsWith(start)))).toEqual(mine.map(([start]) => start));
    expect(score).toBe(mine.reduce((sum, [, points]) => sum + points, 0));
    const shown = (checkEmail(text).signals ?? []).map((s) => s.text);
    expect(shown).toEqual(expect.arrayContaining(flags));
  });

  it("finds nothing in a name that comes without its address", () => {
    for (const fromDisplay of ["PayPal", "sam@example.net", "service@paypal.com"]) {
      expect(analyseEmailIdentities({ fromDisplay })).toEqual({ flags: [], score: 0 });
    }
  });

  it("says all of them are about the sender", () => {
    for (const { text } of cases) {
      const found = (checkEmail(text).signals ?? []).filter((s) => CHECKS.some((start) => s.text.startsWith(start)));
      expect(found.map((s) => s.source)).toEqual(found.map(() => "sender"));
    }
  });
});

// A shop that writes from "mail.example.com" and takes replies at "example.com" was
// told apart from itself, and its ordinary order emails scored 40, "suspicious".
describe("replies to the sender's own organisation", () => {
  const rows = (from: string, replyTo: string, more = "") =>
    analyseEmailIdentities(parseEmailHeaders(`From: a@${from}\nReply-To: b@${replyTo}${more}`)).flags;

  it.each([
    ["mail.example.com", "example.com"],
    ["example.com", "help.example.com"],
    ["news.example.com", "help.example.com"],
    ["a.b.example.com", "c.example.com"],
    ["mail.example.com.au", "example.com.au"],
    ["mail.example.co.uk", "HELP.Example.co.uk"],
    ["acme.onmicrosoft.com", "mail.acme.onmicrosoft.com"],
    ["mail.example.uk.com", "example.uk.com"],
    // Nobody's subdomain, but the same address still.
    ["uk.com", "uk.com"],
  ])("is no finding: %s to %s", (from, replyTo) => {
    expect(rows(from, replyTo)).toEqual([]);
  });

  it.each([
    ["example.com", "example.net"],
    ["example.com", "example.com.evil.top"],
    ["example.com", "myexample.com"],
    ["example.com", "example-help.com"],
    // Two names under one public suffix, which nobody owns.
    ["example.com.au", "other.com.au"],
    ["example.co.uk", "other.co.uk"],
    ["example.com.au", "com.au"],
    ["com.au", "org.au"],
    ["uk.com", "us.com"],
  ])("still is one to anybody else: %s to %s", (from, replyTo) => {
    expect(rows(from, replyTo)).toEqual([expect.stringContaining(REPLY_TO)]);
  });

  // Anyone can have one of these, so a shared ending says nothing.
  it.each([
    "onmicrosoft.com", "firebaseapp.com",
    "ae.org", "br.com", "cn.com", "co.com", "com.de", "com.se", "de.com", "eu.com", "gb.net",
    "in.net", "jpn.com", "ru.com", "sa.com", "uk.com", "uk.net", "us.com", "us.org", "za.com",
    "duckdns.org", "eu.org", "pp.ua",
  ])("still is one between two strangers on %s", (shared) => {
    expect(rows(`acme.${shared}`, `other.${shared}`)).toEqual([expect.stringContaining(REPLY_TO)]);
    expect(rows(`mail.acme.${shared}`, `mail.other.${shared}`)).toHaveLength(1);
    expect(rows(`acme.${shared}`, shared)).toHaveLength(1);
    // The return address asks the same question.
    expect(rows(`acme.${shared}`, `acme.${shared}`, `\nReturn-Path: <c@other.${shared}>`)).toEqual([
      expect.stringContaining(RETURN),
    ]);
    expect(rows(`acme.${shared}`, `acme.${shared}`, `\nReturn-Path: <c@bounce.acme.${shared}>`)).toEqual([]);
  });

  it("leaves an ordinary order email safe, and a false name still caught", () => {
    const order = (from: string) =>
      checkEmail(`From: ${from}\nReply-To: help@example.com\nSubject: Your order\n\nThanks for your order. It ships on Friday.`);
    expect(order("Example Shop <orders@mail.example.com>")).toMatchObject({ verdict: "safe", score: 0 });
    expect(order("PayPal <orders@mail.example.com>")).toMatchObject({ verdict: "suspicious", score: 40 });
  });
});

describe("the wording of the header checks", () => {
  const flags = (...headers: string[]) => analyseEmailIdentities(parseEmailHeaders(headers.join("\n"))).flags;

  it("quotes the name as written and the addresses in lower case", () => {
    expect(flags("From: PayPal Desk <A@Example.ORG>", "Reply-To: B@Example.NET", "Return-Path: <C@Example.COM>")).toEqual([
      "Replies go to a different address — the email shows a@example.org, but your answer would go to b@example.net",
      "Says it's from \"PayPal Desk\", but the address is a@example.org — the name you see isn't who sent it",
      "The return address (c@example.com) doesn't match the sender — this is common in faked emails",
    ]);
  });

  it("names the brand, the language and who signed it", () => {
    expect(
      flags("From: PayPal Desk <a@example.org>", "Authentication-Results: mx; dmarc=none; dkim=pass header.d=example.net", "Accept-Language: sv-SE"),
    ).toEqual([
      "Says it's from \"PayPal Desk\", but the address is a@example.org — the name you see isn't who sent it",
      "Nothing stops people faking email from example.org (DMARC none) — it uses the name \"PayPal Desk\", but the real paypal is protected against this",
      "Signed by someone other than the sender — the email shows example.org, but example.net signed it (DKIM)",
      "Written with the language set to sv-SE, while using the name paypal — a real Australian sender would normally use English",
    ]);
  });

  it("says how a check failed, and which address it was for", () => {
    expect(flags("From: a@example.org", "Authentication-Results: mx; spf=fail; dmarc=fail")).toEqual([
      "May not really come from example.org — the server that sent it isn't on that address's list of allowed senders (SPF failed)",
      "Failed a check for faked senders — it can't show that it really came from example.org (DMARC failed)",
    ]);
    expect(flags("Authentication-Results: mx; spf=softfail; dmarc=fail")).toEqual([
      "May not really come from the address it shows — the server that sent it isn't on that address's list of allowed senders (SPF soft-failed)",
      "Failed a check for faked senders — it can't show that it really came from the address you see (DMARC failed)",
    ]);
  });

  it("names the address inside the name", () => {
    expect(flags('From: "Sam@Example.NET" <a@example.org>')).toEqual([
      "Shows one address but was sent from another — the name says sam@example.net, the real sender is a@example.org",
    ]);
  });
});
