// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { analyseEmailSource } from "@/lib/emailSource";
import { distillEmailContent } from "@/lib/emailDistiller";
import { unwrapForwarded } from "@/lib/forwardedEmail";
import { decodeWords } from "@/lib/mime";
import { scrubPii } from "@/lib/piiScrubber";
import { emailLines, headerIn, quotedMessages } from "@/lib/quotedEmail";
import { extractIdentifiers } from "@veriguard/detect/urlSanitizer";

// A reply and a forward both quote another message, in the same layout. In a
// forward its author is the one to look at, and in a reply that is the reader.
//
// Sam checks the email. Pat is a friend, and Refund Team is the scam.
const SAM = "Sam Example <sam@example.com>";
const PAT = "Pat Friend <pat@example.net>";
const BAD = "Refund Team <refund@evil.example>";
const SCAM = "Your account is limited. Confirm now: https://refund.example/login";
const GMAIL = "---------- Forwarded message ---------";

const email = (headers: Record<string, string>, body: string) =>
  `${Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\n")}\n\n${body}`;
const quote = (from: string, to: string, above = "", when = "Sent: Tuesday, 21 June 2026 1:00 AM") =>
  `${above && `${above}\n`}From: ${from}\n${when}\nTo: ${to}\nSubject: Refund\n\n`;
const senderOf = (raw: string) => analyseEmailSource(raw).headers.fromAddress;
/** What ends up in a public report. */
const report = (raw: string) => scrubPii(distillEmailContent(raw));

// ── Replies ──────────────────────────────────────────────────────────────────

const reply = { From: BAD, To: SAM, Subject: "Re: Refund" };
const ASK = "Please send the fee today.\n\n";
const MINE = "who is this";

const REPLIES: Record<string, string> = {
  "Outlook, original message": email(reply, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE),
  "Outlook, a rule above": email(reply, ASK + quote(SAM, BAD, "_".repeat(32)) + MINE),
  "Outlook, nothing above": email(reply, ASK + quote(SAM, BAD) + MINE),
  "Outlook, mailto address": email(reply, ASK + quote("Sam Example [mailto:sam@example.com]", "Refund Team", "-----Original Message-----") + MINE),
  "Outlook, names only": email(reply, ASK + quote("Sam Example", "Refund Team", "-----Original Message-----") + MINE),
  "Outlook, surname first": email(reply, ASK + quote("Example, Sam", "Refund Team", "-----Original Message-----") + MINE),
  "Outlook, French": email(reply, `${ASK}De : ${SAM}\nEnvoyé : mardi 21 juin 2026 01:00\nÀ : ${BAD}\nObjet : Refund\n\n${MINE}`),
  Samsung: email(reply, ASK + quote(SAM, BAD, "-------- Original message --------", "Date: 21/6/26 1:00 am (GMT+10:00)") + MINE),
  Gmail: email(reply, `${ASK}On Tue, 21 Jun 2026 at 01:00, ${SAM} wrote:\n> ${MINE}`),
  "with the subject changed": email({ ...reply, Subject: "Your refund" }, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE),
  "to an alias": email({ ...reply, To: "sam.work@example.org" }, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE),
  "to an alias, subject changed": email(
    { "Delivered-To": "sam@example.com", ...reply, To: "alias@example.org", Subject: "Your refund" },
    ASK + quote(SAM, BAD, "-----Original Message-----") + MINE,
  ),
  "to hidden recipients, subject changed": email(
    { ...reply, To: "undisclosed-recipients:;", Subject: "Your refund" },
    ASK + quote(SAM, BAD, "-----Original Message-----") + MINE,
  ),
  "to a tagged address": email({ ...reply, Subject: "Your refund" }, ASK + quote("sam+shop@example.com", BAD, "-----Original Message-----") + MINE),
  "my message forwarded back to me": email({ ...reply, Subject: "FW: Refund" }, ASK + quote(SAM, BAD) + MINE),
  "their own earlier message": email({ ...reply, Subject: "FW: Refund" }, ASK + quote(BAD, SAM) + "pay the fee"),
  "to something I forwarded": email(
    { ...reply, Subject: "Re: Fwd: Receipt" },
    `${ASK}On Tue, 21 Jun 2026 at 01:00, ${SAM} wrote:\n> ${GMAIL}\n> From: Shop <receipts@shop.example>\n> Date: Mon, 20 Jun 2026\n> Subject: Receipt\n> To: <sam@example.com>\n>\n> Thanks for your order`,
  ),
  "to a name with no address": email({ ...reply, To: "Sam Example" }, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE),
  "to a list, names only in the quote": email({ ...reply, To: `Kim Other <kim@example.org>, ${SAM}` }, ASK + quote("Sam Example", "Refund Team") + MINE),
  "in capitals": email({ ...reply, To: "SAM@EXAMPLE.COM" }, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE),
  "to a name that is encoded": email({ ...reply, To: "=?utf-8?Q?Sam_Example?= <sam@example.com>" }, ASK + quote("Sam Example", "Refund Team") + MINE),
  "from an address with no name": email({ ...reply, From: "refund@evil.example" }, ASK + quote(SAM, "refund@evil.example") + MINE),
  Zoho: email(reply, `${ASK}---- On Tue, 21 Jun 2026 01:00:00 +1000 ${SAM} wrote ----\n\n${MINE}`),
  "to a list": email({ ...reply, To: "Club <club@lists.example.org>" }, ASK + quote(SAM, "Club <club@lists.example.org>") + MINE),
  "signed by the reader": email(reply, ASK + quote(SAM, BAD) + `${MINE}\n\nSam Example\nsam@example.com`),
};

describe("a reply is from whoever sent it", () => {
  // Without "Re:" it is told by who wrote to whom. An alias hides that.
  it.each(Object.entries(REPLIES))("%s", (name, raw) => {
    for (const mail of name === "to an alias" ? [raw] : [raw, raw.replace(/^Subject: .*$/m, "Subject: Your refund")]) {
      const { source, sender, headers, forwardedBy } = analyseEmailSource(mail);
      expect([source, sender, headers.fromAddress, forwardedBy]).toEqual(["toplevel", "refund@evil.example", "refund@evil.example", []]);
    }
  });

  it.each(["To", "Cc", "Bcc", "Delivered-To", "X-Original-To", "Envelope-To", "X-Forwarded-To"])("looks for the reader in %s", (header) => {
    const raw = email({ From: BAD, To: "alias@example.org", [header]: SAM, Subject: "FW: Refund" }, ASK + quote(SAM, BAD, "-----Original Message-----") + MINE);
    expect(senderOf(raw)).toBe("refund@evil.example");
  });

  it("reads a subject that is encoded", () => {
    const raw = email({ ...reply, Subject: "=?utf-8?B?UmU6IFJlZnVuZA==?=" }, ASK + quote(PAT, BAD, "-----Original Message-----") + MINE);
    expect(senderOf(raw)).toBe("refund@evil.example");
  });

  it.each(["Re", "RE", "AW", "Antw", "RES", "RIF", "R", "Réf", "Re[2]", "[External] Re", "[EXT] [Shop] RE", "RE "])(
    'knows a reply by "%s:"',
    (prefix) => {
      // The quoted author is not the reader by name or address, so only the subject tells.
      const raw = email({ ...reply, Subject: `${prefix}: Refund` }, ASK + quote("Someone <a@example.org>", BAD, "-----Original Message-----") + MINE);
      expect(senderOf(raw)).toBe("refund@evil.example");
    },
  );
});

// ── Forwards ─────────────────────────────────────────────────────────────────

const forward = { From: PAT, To: SAM, Subject: "Fwd: Refund" };
const NOTE = "Is this real?\n\n";

const FORWARDS: Record<string, string> = {
  Gmail: email(forward, `${NOTE}${GMAIL}\nFrom: ${BAD}\nDate: Tue, 21 Jun 2026 at 01:00\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}`),
  "Gmail in French": email(forward, `${NOTE}${GMAIL}\nDe : ${BAD}\nDate: mar. 21 juin 2026 à 01:00\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}`),
  Outlook: email({ ...forward, Subject: "FW: Refund" }, NOTE + quote(BAD, PAT) + SCAM),
  "Outlook, a blank line after each header": email(forward, `${NOTE}From: ${BAD}\n\nSent: Tuesday\n\nTo: ${PAT}\n\nSubject: Refund\n\n${SCAM}`),
  "Outlook, bold labels": email(forward, `${NOTE}*From:* ${BAD}\n*Sent:* Tuesday\n*To:* ${PAT}\n*Subject:* Refund\n\n${SCAM}`),
  "Outlook, bold labels with the space inside": email(forward, `${NOTE}*From: *${BAD}\n*Sent: *Tuesday\n*To: *${PAT}\n*Subject: *Refund\n\n${SCAM}`),
  "Outlook, bold values": email(forward, `${NOTE}*From: ${BAD}*\n*Sent: Tuesday*\n*To: ${PAT}*\n*Subject: Refund*\n\n${SCAM}`),
  "Outlook, French": email({ ...forward, Subject: "TR: Refund" }, `${NOTE}De : ${BAD}\nEnvoyé : mardi 21 juin 2026\nÀ : ${PAT}\nObjet : Refund\n\n${SCAM}`),
  "Outlook, German": email({ ...forward, Subject: "WG: Refund" }, `${NOTE}Von: ${BAD}\nGesendet: Dienstag, 21. Juni 2026\nAn: ${PAT}\nBetreff: Refund\n\n${SCAM}`),
  "Outlook, Spanish": email({ ...forward, Subject: "RV: Refund" }, `${NOTE}De: ${BAD}\nEnviado el: martes\nPara: ${PAT}\nAsunto: Refund\n\n${SCAM}`),
  "Outlook, Portuguese": email({ ...forward, Subject: "ENC: Refund" }, `${NOTE}De: ${BAD}\nEnviada em: terça-feira\nPara: ${PAT}\nAssunto: Refund\n\n${SCAM}`),
  "Outlook, Italian": email({ ...forward, Subject: "I: Refund" }, `${NOTE}Da: ${BAD}\nInviato: martedì\nA: ${PAT}\nOggetto: Refund\n\n${SCAM}`),
  "Outlook, Dutch": email({ ...forward, Subject: "Doorst: Refund" }, `${NOTE}Van: ${BAD}\nVerzonden: dinsdag\nAan: ${PAT}\nOnderwerp: Refund\n\n${SCAM}`),
  "Outlook, list of recipients over two lines": email(
    forward,
    `${NOTE}From: ${BAD}\nSent: Tuesday\nTo: ${PAT}; Kim Other <kim@example.net>;\nLee Third <lee@example.net>\nSubject: Refund\n\n${SCAM}`,
  ),
  "Apple Mail": email(forward, `${NOTE}Begin forwarded message:\n\n> From: ${BAD}\n> Subject: Refund\n> Date: 21 June 2026 at 1:00:00 am AEST\n> To: pat@example.net\n> \n> ${SCAM}`),
  Thunderbird: email(
    forward,
    `${NOTE}-------- Forwarded Message --------\nSubject: \tRefund\nDate: \tTue, 21 Jun 2026 01:00:00 +1000\nFrom: \t${BAD}\nTo: \tpat@example.net\n\n\n${SCAM}`,
  ),
  "Yahoo, headers run together": email(
    { ...forward, Subject: "Fw: Refund" },
    `${NOTE}   ----- Forwarded Message ----- From: "Refund Team" <refund@evil.example>To: "pat@example.net" <pat@example.net>Sent: Tuesday, 21 June 2026 at 01:00:00 am AESTSubject: Refund\n   ${SCAM}`,
  ),
  "Samsung, subject changed": email(
    { ...forward, Subject: "Is this real" },
    quote(BAD, "pat@example.net", "-------- Original message --------", "Date: 21/6/26 1:00 am (GMT+10:00)") + SCAM,
  ),
  "Outlook, subject changed, names only": email({ ...forward, Subject: "Is this real" }, quote(BAD, "Pat Friend") + SCAM),
  "Outlook, an unread text part": `From: ${PAT}\nTo: ${SAM}\nSubject: FW: Refund\nContent-Type: multipart/alternative; boundary="B"\n\n--B\nContent-Type: text/plain\n\n \n--B\nContent-Type: text/html\n\n<p>Is this real?</p><p><b>From:</b> Refund Team &lt;<a href="mailto:refund@evil.example">refund@evil.example</a>&gt;<br><b>Sent:</b> Tuesday<br><b>To:</b> Pat Friend &lt;pat@example.net&gt;<br><b>Subject:</b> Refund</p><p>${SCAM}</p>\n--B--`,
  "hidden recipients": email(forward, `${NOTE}${GMAIL}\nFrom: ${BAD}\nDate: Tue\nSubject: Refund\nTo: undisclosed-recipients:;\n\n${SCAM}`),
  "hidden recipients, subject changed": email(
    { ...forward, Subject: "Is this real" },
    `${GMAIL}\nFrom: ${BAD}\nDate: Tue\nSubject: Refund\nTo: undisclosed-recipients:;\n\n${SCAM}`,
  ),
  "Yahoo, French": email(forward, `${NOTE}----- Message transmis -----\nDe : ${BAD}\nÀ : ${PAT}\nEnvoyé : mardi 21 juin 2026\nObjet : Refund\n\n${SCAM}`),
  "Orange, subject changed": email(
    { ...forward, Subject: "regarde" },
    `${NOTE}> Message du 21/06/26 01:00\n> De : ${BAD}\n> A : pat@example.net\n> Copie à : \n> Objet : Refund\n> \n> ${SCAM}`,
  ),
  "Outlook, Portugal": email({ ...forward, Subject: "FW: Refund" }, `${NOTE}De: ${BAD}\nEnviada: terça-feira\nPara: ${PAT}\nAssunto: Refund\n\n${SCAM}`),
  "sent to a list": email({ ...forward, Subject: "[External] FW: Refund" }, quote(BAD, "Staff") + SCAM),
  "a warning to the list it was sent to": email(
    { ...forward, To: "Staff <staff@example.com>", Subject: "FW: Refund" },
    `Beware everyone\n\n${quote(BAD, "Staff <staff@example.com>")}${SCAM}`,
  ),
  "signed by Pat": email({ ...forward, Subject: "FW: Refund" }, `${NOTE}Pat Friend\n\n${quote(BAD, PAT)}${SCAM}`),
  "a thread, Pat's answer first": email(forward, `${NOTE}${quote(PAT, BAD)}who is this\n\n${quote(BAD, PAT)}${SCAM}`),
  "a thread, the scam first": email(forward, `${NOTE}${quote(BAD, PAT)}${SCAM}\n\n${quote(PAT, BAD)}who is this`),
};

describe("a forward is from whoever it quotes", () => {
  it.each(Object.entries(FORWARDS))("%s", (_, raw) => {
    const { source, headers, forwardedBy, original } = analyseEmailSource(raw);
    expect(headers.fromAddress).toBe("refund@evil.example");
    expect(source).toBe("inline");
    // The reader is told who passed it on, and that their note is not the scam's.
    expect(forwardedBy).toEqual(["pat@example.net"]);
    expect(original).toContain(SCAM);
    expect(original).not.toMatch(/^>/m);
  });

  it("gives the original first, and then what was written above it", () => {
    expect(unwrapForwarded(email(forward, `${NOTE}${GMAIL}\nFrom: ${BAD}\nDate: Tue\nTo: ${PAT}\n\n${SCAM}\n\n`)).raw).toBe(
      `From: ${BAD}\nDate: Tue\nTo: ${PAT}\n\n${SCAM}\n\nIs this real?`,
    );
    expect(unwrapForwarded(email(forward, `${NOTE}${GMAIL}\nFrom: ${BAD}\nDate: Tue`)).raw).toBe(`From: ${BAD}\nDate: Tue\n\nIs this real?`);
  });

  it("names the scam's sender where the forward leaves out the address", () => {
    const { sender, headers, forwardedBy } = analyseEmailSource(email(forward, NOTE + quote("Refund Team", "Pat Friend") + SCAM));
    expect([sender, headers.fromAddress, forwardedBy]).toEqual(["Refund Team", "", ["pat@example.net"]]);
  });

  it.each(["Fwd", "FW", "Fw", "WG", "TR", "RV", "ENC", "I", "Doorst", "[EXT] Fwd"])('knows a forward by "%s:"', (prefix) => {
    const raw = email({ ...forward, Subject: `${prefix}: Refund` }, NOTE + quote(BAD, "Staff") + SCAM);
    expect(senderOf(raw)).toBe("refund@evil.example");
    expect(senderOf(raw.replace(`${prefix}: Refund`, "Refund"))).toBe("pat@example.net");
  });

  it.each([SAM, "Sam Example <sam.work@example.org>"])("works when the reader sent it to themselves from %s", (own) => {
    const raw = email({ From: own, To: SAM, Subject: "FW: Refund" }, quote(BAD, own) + SCAM);
    const { headers, forwardedBy } = analyseEmailSource(raw);
    expect(headers.fromAddress).toBe("refund@evil.example");
    expect(forwardedBy).toEqual([own.match(/<(.*)>/)![1]]);
    expect(report(raw)).not.toMatch(/Sam|sam/);
  });

  it("follows one that was forwarded twice, and names everyone who did", () => {
    const kim = "Kim Other <kim@example.org>";
    const raw = email(forward, `${NOTE}${GMAIL}\nFrom: ${kim}\nDate: Tue\nSubject: Fwd: Refund\nTo: <pat@example.net>\n\nlook\n\n${GMAIL}\nFrom: ${BAD}\nDate: Mon\nSubject: Refund\nTo: <kim@example.org>\n\n${SCAM}`);
    const { headers, forwardedBy } = analyseEmailSource(raw);
    expect(headers.fromAddress).toBe("refund@evil.example");
    expect(forwardedBy).toEqual(["pat@example.net", "kim@example.org"]);
    expect(report(raw)).not.toMatch(/Kim|Pat|example\.(?:net|org)/);
    expect(unwrapForwarded(raw).raw).toBe(`From: ${BAD}\nDate: Mon\nSubject: Refund\nTo: <kim@example.org>\n\n${SCAM}\n\nIs this real?\n\nlook`);
    // Scams go to hidden recipients, and to lists.
    for (const to of ["To: undisclosed-recipients:;", "To: <all@lists.example>", "X-To:"]) {
      const hidden = raw.replace("\nlook\n", "").replace("To: <kim@example.org>", to);
      expect(analyseEmailSource(hidden)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net", "kim@example.org"] });
    }
  });

  // Scams invent a thread to look approved.
  describe("a message quoted inside the scam", () => {
    const thread = (subject: string, note: string, to: string) =>
      email(forward, `${NOTE}${quote(BAD, PAT).replace("Subject: Refund", `Subject: ${subject}`)}${note}\n\n${quote("Boss <boss@company.example>", to)}Pay this.`);
    const senders = (raw: string) => [senderOf(raw), analyseEmailSource(raw, { forwarded: true }).headers.fromAddress];

    it.each([
      ["FW: Refund", "Please see below", BAD],
      ["FW: Refund", "Please see below", "undisclosed-recipients:;"],
      ["FW: Refund", "", "Accounts <pay@company.example>"],
    ])("is followed when it was passed on: %s, %j, to %s", (...parts) => {
      expect(senders(thread(...parts))).toEqual(["boss@company.example", "boss@company.example"]);
    });

    it.each([
      ["the subject does not say so", "Refund", "Please see below", BAD],
      ["it was sent to somebody else", "FW: Refund", "Please see below", "Accounts <pay@company.example>"],
      ["there is a link above it", "FW: Refund", SCAM, BAD],
      ["there is a web address above it", "FW: Refund", "Go to www.refund.example", BAD],
      ["there is an email address above it", "FW: Refund", "Write to claims@evil.example", BAD],
      ["there is a phone number above it", "FW: Refund", "Call (03) 9123 4567 now", BAD],
    ])("is not when %s", (_, ...parts) => {
      expect(senders(thread(...parts))).toEqual(["refund@evil.example", "refund@evil.example"]);
    });
  });

  it("decodes a paste that starts below the From line", () => {
    const encoded = `Content-Type: text/plain\nContent-Transfer-Encoding: base64\n\n${Buffer.from(quote(BAD, PAT, GMAIL) + SCAM).toString("base64")}`;
    expect(senderOf(encoded)).toBe("refund@evil.example");
  });

  it("takes an attachment from a friend, and not a bounce of the reader's own mail", () => {
    const attached = (from: string, note: string, to: string, inside: string) =>
      `From: ${from}\nTo: ${to}\nSubject: Mail\nContent-Type: multipart/mixed; boundary="B"\n\n--B\nContent-Type: text/plain\n\n${note}\n--B\nContent-Type: message/rfc822\n\n${inside}\n--B--`;
    for (const to of [PAT, "undisclosed-recipients:;"])
      expect(analyseEmailSource(attached(PAT, "look", SAM, email({ From: BAD, To: to, Subject: "Refund" }, "pay")))).toMatchObject({
        source: "attachment", sender: "refund@evil.example", forwardedBy: ["pat@example.net"], isEmail: true,
      });
    const nameless = analyseEmailSource(attached(PAT, "look", SAM, "From: Refund Team\nTo: pat@example.net\n\npay"));
    expect([nameless.source, nameless.sender]).toEqual(["attachment", "Refund Team"]);
    const bounce = attached("Mail Delivery <daemon@mail.example>", "Could not deliver", SAM, email({ From: SAM, To: "x@shop.example", Subject: "hi" }, "hello"));
    expect(senderOf(bounce)).toBe("daemon@mail.example");
    expect(unwrapForwarded(bounce, { forwarded: true }).source).toBe("attachment");
  });
});

// ── What a screen or a printed page shows ────────────────────────────────────

describe("a paste without headers", () => {
  const GMAIL_QUOTE = `${GMAIL}\nFrom: ${BAD}\nDate: Tue\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}`;
  const LINK_ABOVE = `Pay the fee: https://refund.example/fee\n\n${"_".repeat(32)}\n`;
  const nobody = /Sam Example|sam@|Pat Friend|pat@/;

  it("is from whoever it quotes, below a friend's note", () => {
    for (const text of [NOTE + GMAIL_QUOTE, NOTE + quote(BAD, PAT) + SCAM, `Is this real?\n${quote(BAD, PAT)}${SCAM}`]) {
      const { headers, forwardedBy, original } = analyseEmailSource(text);
      expect([headers.fromAddress, forwardedBy]).toEqual(["refund@evil.example", []]);
      expect(original).toContain("Is this real?");
    }
  });

  it.each([
    ["Gmail", `Fwd: Refund\nInbox\n\n${PAT}\n10:00 AM (1 hour ago)\nto me\n\n${NOTE}${GMAIL_QUOTE}`, ["pat@example.net"]],
    ["Gmail, names only", `Fwd: Refund\nPat Friend\n10:00 AM (1 hour ago)\nto Sam Example\n\n${NOTE}${GMAIL_QUOTE}`, []],
    ["Gmail, printed", `Gmail - Fwd: Refund\n${SAM}\n\nFwd: Refund\n1 message\n${PAT} Tue, Jun 21, 2026 at 10:00 AM\nTo: sam@example.com\n\n${NOTE}${GMAIL_QUOTE}`, ["pat@example.net"]],
    ["Outlook", `FW: Refund\nPat Friend\nTo: Sam Example\n\n${NOTE}${quote(BAD, PAT)}${SCAM}`, []],
    ["Outlook on the web", `FW: Refund\n\nPat Friend<pat@example.net>\n\u200b\nTo:\u200bSam Example\u200b\n\u200b\n${NOTE}${LINK_ABOVE.slice(-33)}${quote(BAD, PAT)}${SCAM}`, ["pat@example.net"]],
    ["Outlook on the web, no blank line", `FW: Refund\n${PAT}\n\u200b\nTo:\u200bSam Example\u200b\n\u200b\n${NOTE}${quote(BAD, PAT)}${SCAM}`, ["pat@example.net"]],
    ["Outlook, rich text", `From: ${PAT}\n\nSent: Tuesday\n\nTo: ${SAM}\n\nSubject: FW: Refund\n\n${NOTE}From: ${BAD}\n\nSent: Monday\n\nTo: ${PAT}\n\nSubject: Refund\n\n${SCAM}`, ["pat@example.net"]],
    ["Outlook, names only", `From: Pat Friend\nSent: Tuesday\nTo: Sam Example\nSubject: FW: Refund\n\n${NOTE}${quote(BAD, "Staff")}${SCAM}`, ["Pat Friend"]],
  ])("is a forward: %s", (_, raw, by) => {
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: by, isEmail: true });
    expect(report(raw)).not.toMatch(nobody);
    expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>[^]*Your account is limited[^]*Is this real\?/);
  });

  it.each([
    ["the subject says so", `Re: Refund\n\nRefund Team<refund@evil.example>\nYou\n\n${ASK}${quote(SAM, BAD)}${MINE}`],
    ["the printed page's title says so", `Gmail - Re: Refund\n${SAM}\n\n1 message\n${BAD} Tue, Jun 21, 2026 at 10:00 AM\nTo: x@example.org\n\n${ASK}${quote("Sam Example <me@example.org>", BAD)}${MINE}`],
    ["a Subject line says so", `Subject: Re: Refund\nRefund Team\n\n${ASK}${quote(SAM, BAD)}${MINE}`],
    ["it was sent to the one it quotes", `${BAD}\n10:00 AM\nto Sam Example\n\n${ASK}${quote(SAM, BAD)}${MINE}`],
    ["a To line has the one it quotes", `${BAD}\nTo: Sam Example\n\n${ASK}${quote(SAM, BAD)}${MINE}`],
    ["a Cc line has the one it quotes", `${BAD}\nTo: Staff\nCc: Sam Example\n\n${ASK}${quote(SAM, BAD)}${MINE}`],
    ["the link is above, and there is nothing else", LINK_ABOVE + quote(SAM, BAD) + MINE],
    ["the reader's name is below the sender's", `RE: Refund\n${BAD}\n\u200b\nSam Example\n\u200b\n${ASK}${quote(SAM, BAD)}${MINE}`],
  ])("is a reply: %s", (_, raw) => {
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [], isEmail: true });
    expect(report(raw)).not.toMatch(/Sam Example|sam@|me@/);
    expect(report(raw)).toMatch(/Please send the fee|Pay the fee/);
  });

  // The same emails, copied from the screen with the subject and the sender on top.
  const screen = (raw: string) => raw.replace(/^From: (.*)\nTo: .*\nSubject: (.*)\n/, "$2\n$1\n10:00 AM\nto me\n");
  const copied = (mails: Record<string, string>, prefix: RegExp) =>
    Object.entries(mails).filter(([, raw]) => prefix.test(raw.match(/^Subject: (.*)$/m)![1]) && screen(raw) !== raw && !/Content-Type/.test(raw));

  it.each(copied(FORWARDS, /^(?:\[External\] )?(?:Fwd|FW|TR|WG|RV|ENC|I|Doorst): /))("is a forward when copied from the screen: %s", (_, raw) => {
    expect(analyseEmailSource(screen(raw))).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
    expect(report(screen(raw))).not.toMatch(nobody);
  });

  it.each(copied(REPLIES, /^Re: /))("is a reply when copied from the screen: %s", (_, raw) => {
    expect(analyseEmailSource(screen(raw))).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [] });
    expect(report(screen(raw))).toContain("Please send the fee today.");
    expect(report(screen(raw))).not.toMatch(nobody);
  });

  it("is from the sender when it quotes an earlier message of theirs", () => {
    for (const subject of ["Refund", "Re: Refund"]) {
      const raw = `${subject}\n${BAD}\nto me\n\nAny news?\n\n${quote(BAD, SAM)}${SCAM}`;
      expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [] });
      expect(report(raw)).toContain("Any news?");
    }
  });

  it("is not a forward when its sender claims to be a company", () => {
    const raw = `Fwd: Receipt\nPayPal <x@evil.example>\nto me\n\n${NOTE}${quote("PayPal <service@paypal.com>", "Staff")}Thanks`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "" });
  });

  it.each([
    ["a subject", "Fwd: Refund"],
    ["the names below a subject", "Fwd: Refund\nPat Friend\nSam Example"],
    ["a header", "Fwd: Refund\n\nTo: Sam Example"],
    ["the sender", `Fwd: Refund\n\n${PAT}`],
    ["the sender and a time", `Fwd: Refund\n\n${PAT} Tue, Jun 21, 2026 at 10:00 AM`],
    ["the reader below the sender", `Fwd: Refund\n\n${PAT}\n\nto Sam Example`],
    ["the reader below a time", "Fwd: Refund\n\nPat Friend\n\n10:00 AM\n\nto Sam Example"],
    ["an indented reader", "Fwd: Refund\n\n  10:00 AM\n  to Sam Example"],
    ["headers that end with the subject", "From: Pat Friend\nTo: Sam Example\nSubject: Fwd: Refund"],
    ["You", `Fwd: Refund\n\n${PAT}\nYou`],
  ])("has its text below %s", (_, top) => {
    expect(unwrapForwarded(`${top}\n\n${NOTE}${GMAIL_QUOTE}`).raw).toBe(
      `From: ${BAD}\nDate: Tue\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}\n\nIs this real?`,
    );
  });

  it("loses none of the text right below that", () => {
    expect(analyseEmailSource(`Fwd: Refund\n\n${PAT}\nto me\nIs this real?\n\n${GMAIL_QUOTE}`).original).toContain("Is this real?");
    for (const label of ["To:", "Cc :", "to"])
      expect(distillEmailContent(`Refund\n\n10:00\n${label} Sam Example\nPay now`)).toBe(`Refund\n\n10:00\n${label} [recipient removed]\nPay now`);
  });

  it("keeps what only looks like that", () => {
    for (const line of ["to avoid a fee, pay today", "Write to Pat Friend <pat@example.net> or call"]) {
      expect(analyseEmailSource(`${line}\n\n${NOTE}${GMAIL_QUOTE}`)).toMatchObject({ forwardedBy: [], original: expect.stringContaining(`${line}\n\nIs this real?`) });
      expect(report(`Hi,\n${line}`)).toMatch(line.slice(0, 11));
    }
  });

  it("was passed on by whoever is on top", () => {
    for (const [top, by] of [
      [`Fwd: Refund\n${PAT}\n${SAM}`, "pat@example.net"],
      ["Subject: FW: Refund\nFrom: Pat Friend\nTo: Sam Example", "Pat Friend"],
      // Not a page Gmail printed, though it starts like one.
      [`Old Mail - Fwd: Refund\n${PAT}\nto me`, "pat@example.net"],
    ])
      expect(analyseEmailSource(`${top}\n\n${NOTE}${GMAIL_QUOTE}`)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [by] });
  });

  // With no subject to say so, the scam is the part with the link.
  it.each([
    ["none above it", "refund@evil.example", `${NOTE}${quote(BAD, PAT)}Call me`],
    ["one above it and one in it", "refund@evil.example", `See https://news.example/scams\n\n${quote(BAD, PAT)}${SCAM}`],
    ["one above it, but it says it was forwarded", "refund@evil.example", `See https://news.example/scams\n\n${quote(BAD, PAT, GMAIL)}Call me`],
    ["one above it and none in it", "", `${LINK_ABOVE}${quote(SAM, BAD)}${MINE}`],
    ["one without https above it", "", `Pay at www.refund.example\n\n${quote(SAM, BAD)}${MINE}`],
    ["one above it, and one in what that quotes", "", `${LINK_ABOVE}${quote(SAM, BAD)}${MINE}\n\n${quote(BAD, SAM)}${SCAM}`],
  ])("follows a quote by where the link is: %s", (_, sender, raw) => {
    expect(analyseEmailSource(raw).sender).toBe(sender);
  });

  it("starts the text at the first line with a link, or a long one, or the eleventh", () => {
    for (const first of ["Hi, see https://refund.example/a", "Hi" + " there".repeat(20), "Hi" + "\nthere".repeat(9)]) {
      const text = `${first}\nPat Friend <pat@example.net>\nto me\n\n${quote(BAD, "Staff")}${SCAM}`;
      expect(analyseEmailSource(text).original).toContain(`${first}\nPat Friend`);
    }
  });

  it("knows an email whose sender has only a name", () => {
    for (const text of [quote("Refund Team", SAM, "", "Sent: Tuesday"), ` \n${quote("Refund Team", SAM, "", "Sent: Tuesday")}`, `De : Refund Team\nEnvoyé : Tuesday\nÀ : ${SAM}\nObjet : Refund\n\n`]) {
      expect(analyseEmailSource(text + SCAM)).toMatchObject({ source: "inline", sender: "Refund Team", forwardedBy: [], isEmail: true });
      expect(report(text + SCAM)).toBe(
        "From: Refund Team\nTo: [recipient removed]\nSubject: Refund\nDate: Tuesday\n\nYour account is limited. Confirm now: [scam link removed]",
      );
    }
  });

  it("follows what such an email quotes only where it says that it was forwarded", () => {
    const text = (subject: string) => `${quote("Pat Friend", "Sam Example").replace("Subject: Refund", `Subject: ${subject}`)}Is this real?\n\n${quote(BAD, "Staff")}Pay now`;
    expect(analyseEmailSource(text("Refund")).sender).toBe("Pat Friend");
    expect(analyseEmailSource(text("FW: Refund")).sender).toBe("refund@evil.example");
  });

  it("knows an email by its source, or by a From line with an address", () => {
    for (const text of [email(reply, "pay"), `From: ${BAD}\n\npay`, "Content-Type: text/plain\n\npay"]) expect(analyseEmailSource(text).isEmail).toBe(true);
  });

  it("knows what is not an email", () => {
    for (const text of ["Hi Mum\nFrom: your son\nI broke my phone", "Seat 4A\n\nFrom: Sydney\nTo: Melbourne\nDate: 3 January", ""])
      expect(analyseEmailSource(text)).toMatchObject({ source: "toplevel", sender: "", isEmail: false });
  });

  it.each([
    ["Gmail", `Gmail - Refund\n${SAM}\n\nRefund\n2 messages\n${BAD} Tue, Jun 21, 2026 at 9:00 AM\nTo: undisclosed-recipients:;\n\n${SCAM}\n\n${SAM} Tue, Jun 21, 2026 at 10:00 AM\nTo: ${BAD}\n\n${MINE}`],
    ["a company's Gmail", `Example Pty Ltd Mail - Refund\n${SAM}\n\nRefund\n1 message\n${BAD} Tue, Jun 21, 2026 at 9:00 AM\nTo: staff@example.com\n\n${SCAM}`],
    ["Outlook", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: Sam Example\nSubject: Refund\n\n${SCAM}`],
    ["Outlook, with an address", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: sam.example@example.com\nSubject: Refund\n\n${SCAM}`],
  ])("names nobody but the sender when it was printed from %s", (_, raw) => {
    expect(report(raw)).not.toMatch(/Sam|sam[.@]/);
    expect(report(raw)).toMatch(/Refund Team[^]*Your account is limited/);
  });
});

// ── Quoted messages a scam made up ───────────────────────────────────────────

describe("a scam that quotes a real company", () => {
  const REAL = "PayPal <service@paypal.com>";
  const receipt = (to: string) => `${GMAIL}\nFrom: ${REAL}\nDate: Tue\nSubject: Receipt\nTo: ${to}\n\nThanks for your payment.`;

  it("is not a forward when the quote was sent to the reader", () => {
    const raw = email({ From: BAD, To: SAM, Subject: "Your account is limited" }, `${SCAM}\n\n${receipt("<sam@example.com>")}`);
    expect(senderOf(raw)).toBe("refund@evil.example");
    expect(senderOf(raw.replace(GMAIL, "-----Original Message-----"))).toBe("refund@evil.example");
  });

  it("is not a forward when its own sender claims to be a company", () => {
    for (const from of ["PayPal <service@evil.example>", '"service@paypal.com" <x@evil.example>', "=?utf-8?B?UGF5UGFs?= <x@evil.example>"]) {
      const raw = email({ From: from, To: SAM, Subject: "Fwd: Receipt" }, `${SCAM}\n\n${receipt("undisclosed-recipients:;")}`);
      expect(senderOf(raw)).toBe(from.match(/\w+@evil\.example/)![0]);
    }
  });

  it("is not a forward when the quote names nobody", () => {
    for (const subject of ["Refund", "Fwd: Refund"]) {
      const raw = email({ From: BAD, To: SAM, Subject: subject }, `${SCAM}\n\n${GMAIL}\nFrom:\nDate: Tue\nTo: ${BAD}\n\nThanks`);
      expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "refund@evil.example" });
    }
  });

  // Nothing in the email tells this from a friend's forward, so the reader is shown who sent it.
  it("otherwise names the sender too, and keeps their words", () => {
    const raw = email({ From: BAD, To: SAM, Subject: "Fwd: Receipt" }, `${SCAM}\n\n${receipt("<refund@evil.example>")}`);
    const { headers, forwardedBy, original } = analyseEmailSource(raw);
    expect(headers.fromAddress).toBe("service@paypal.com");
    expect(forwardedBy).toEqual(["refund@evil.example"]);
    expect(original).toContain(SCAM);
  });

  it("names the reader's own address where the scam was sent from that", () => {
    const raw = email({ From: SAM, To: SAM, Subject: "I have your password" }, `${SCAM}\n\n${receipt("<sam@example.com>")}`);
    const { forwardedBy, original } = analyseEmailSource(raw);
    expect(forwardedBy).toEqual(["sam@example.com"]);
    expect(original).toContain(SCAM);
  });

  it("does not take a friend for an impostor because of their name", () => {
    for (const name of ["Annabel Friend", "Franz Friend", "Renato Friend"]) {
      const raw = email({ ...forward, From: `${name} <pat@example.net>` }, NOTE + quote(BAD, "Staff") + SCAM);
      expect(senderOf(raw)).toBe("refund@evil.example");
    }
  });
});

// ── Reports ──────────────────────────────────────────────────────────────────

describe("what a report says about a quoted message", () => {
  it.each(Object.entries({ ...REPLIES, ...FORWARDS }))("names neither the reader nor who passed it on: %s", (_, raw) => {
    const text = report(raw);
    expect(text).not.toMatch(/Sam Example|Example, Sam|Pat Friend|sam@|pat@/);
    expect(text).toMatch(/^From: (?:"?Refund Team|\[email removed\])/);
  });

  // The page prepares the report's text and the server prepares it again.
  it.each(Object.entries({ ...REPLIES, ...FORWARDS }))("says the same when it is prepared twice: %s", (_, raw) => {
    const once = distillEmailContent(raw);
    expect(distillEmailContent(once)).toBe(once);
    expect(senderOf(once)).toBe("refund@evil.example");
  });

  it("marks the quoted author as only quoted", () => {
    expect(report(REPLIES["Outlook, original message"])).toBe(
      "From: Refund Team <[email removed]>\nTo: [recipient removed]\nSubject: Re: Refund\n\nPlease send the fee today.\n\n-----Original Message-----\n" +
        "Quoted from: [recipient removed]\nSent: Tuesday, 21 June 2026 1:00 AM\nTo: [recipient removed]\nSubject: Refund\n\nwho is this",
    );
    const planted = email({ From: BAD, To: SAM, Subject: "Refund" }, SCAM + "\n\n" + quote("Boss <boss@company.example>", "Accounts", "-----Original Message-----") + "Pay this.");
    expect(report(planted)).toContain("Quoted from: Boss <[email removed]>");
  });

  it("removes the reader from an answer sent to an alias, and nobody else", () => {
    const own = quote("Sam Example\n <sam@example.com>", BAD);
    const thread = ASK + own + MINE + "\n\n" + quote("Refund Team <refund@evil.example>", SAM) + "pay the fee\n\n" + own + "hello";
    for (const to of ["alias@example.org", "undisclosed-recipients:;"])
      expect(report(email({ ...reply, To: to }, thread)).match(/^(?:Quoted from:|.*Sam|<).*$/gm)).toEqual([
        "Quoted from: [recipient removed]", "Quoted from: Refund Team <[email removed]>", "Quoted from: [recipient removed]",
      ]);
    // The first message an answer quotes is what it answers. These are not that.
    const planted = quote("Boss <boss@company.example>", "Accounts") + "Pay this.";
    expect(report(email({ ...reply, To: "alias@example.org" }, `${ASK}${own}${MINE}\n\n${planted}`))).toContain("Quoted from: Boss");
    for (const to of ["alias@example.org", "undisclosed-recipients:;"])
      expect(report(email({ ...reply, To: to, Subject: "Refund" }, planted))).toContain("Quoted from: Boss");
    const impostor = email({ From: "PayPal <x@evil.example>", To: SAM, Subject: "Fwd: Refund" }, quote("Boss <boss@company.example>", "x@evil.example") + "Pay this.");
    expect(report(impostor)).toContain("Quoted from: Boss");
  });

  it("marks each quoted author in their place, over however many lines the name goes", () => {
    const raw = email(reply, ASK + quote("Sam Example\n <sam@example.com>", BAD) + MINE + "\n\n" + quote("Boss\n <boss@company.example>", BAD) + "Pay this.");
    expect(distillEmailContent(raw)).toBe(
      `From: ${BAD}\nTo: ${SAM}\nSubject: Re: Refund\n\n${ASK}Quoted from: [recipient removed]\nSent: Tuesday, 21 June 2026 1:00 AM\nTo: ${BAD}\nSubject: Refund\n\n${MINE}\n\n` +
        `Quoted from: Boss <boss@company.example>\nSent: Tuesday, 21 June 2026 1:00 AM\nTo: ${BAD}\nSubject: Refund\n\nPay this.`,
    );
  });

  it("does not take the sender for the reader where they wrote to themselves", () => {
    const raw = email({ ...reply, To: "alias@example.org" }, ASK + quote(BAD, BAD) + "note\n\n" + quote(SAM, BAD) + MINE);
    expect(report(raw).match(/^Quoted from:.*$/gm)).toEqual(["Quoted from: Refund Team <[email removed]>", "Quoted from: [recipient removed]"]);
  });

  it.each([
    "Sam Example", "sam example,", "Example, Sam", "> Sam Example", "Dear Sam Example,", "Hi Sam Example!", "Account holder: Sam Example",
    "Sam Example <sam@example.com> 9:00 AM", "Sam Example (sam@example.com)", "From: Sam Example <sam@example.com>", '"Example, Sam" <sam@example.com>',
    "Hello Sam Example", "Bonjour Sam Example,", "sam example <sam@example.com>", "sam example <sam@example.com> 9:00 AM",
    "Sam Example [mailto:sam@example.com]", "Name:   Sam Example <sam@example.com>",
  ])('removes the reader from the line "%s"', (line) => {
    for (const to of [SAM, "Sam Example", "sam.example@example.com, sam@example.com"]) {
      const text = report(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}\nThanks`));
      expect(text).not.toMatch(/sam/i);
      expect(text).toMatch(/Pay now\n.*\[recipient removed\].*\nThanks$/);
    }
  });

  it.each([
    [SAM, "Dear Sam Example,", "Dear [recipient removed]"],
    [SAM, "Sam Example <sam@example.com> 9:00 AM", "[recipient removed] 9:00 AM"],
    [SAM, "Sam Example <https://refund.example/sam> is locked", "[recipient removed] [scam link removed] is locked"],
    [SAM, "Sam Example (Sydney)", "[recipient removed] (Sydney)"],
    [SAM, `Sam Example <sam@example.com>${" and more".repeat(20)}`, `[recipient removed]${" and more".repeat(20)}`],
    // The address says it is the reader, where the To line has no name.
    ["s77@example.com", "From: Sam Example <s77@example.com>", "From: [recipient removed]"],
    ["s77@example.com", "Sam Example [mailto:s77@example.com] 9:00 AM", "[recipient removed] 9:00 AM"],
    // A bare address goes whole, not only the name in it.
    ["sam.example@example.com", "sam.example@example.com, your mailbox is full", "[email removed], your mailbox is full"],
    ["sam.example@example.com", "Mailbox: sam.example@example.com", "Mailbox: [email removed]"],
  ])("leaves the rest of the line: to %s, %s", (to, line, expected) => {
    expect(report(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}\nThanks`))).toContain(`Pay now\n${expected}\nThanks`);
  });

  it("removes no line for having the reader's first name, or the sender's name", () => {
    for (const line of [
      "Sam, your account is on hold", "Sam Example, Your Order", "Refund Team", "Refund Team <refund@evil.example>", "Refund for Sam Example's account is ready",
      "Your mailbox <sam@example.com> is full", "We wrote to you (sam@example.com) on Monday", `Sam Example ${"x".repeat(100)}`,
    ])
      for (const to of [SAM, `${BAD}, ${SAM}`, "Sam"])
        expect(distillEmailContent(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}`))).toContain(`Pay now\n${line}`);
  });

  it("copes with line breaks of any kind, and an address without letters", () => {
    for (const line of ["a\rb", "a\u2028b", "\u2029"])
      expect(distillEmailContent(email({ From: BAD, To: "_@example.com", Subject: "Refund" }, `Pay now\n\n${line}\nThanks`))).toContain(`Pay now\n\n${line}\nThanks`);
  });

  it("removes the name on a To line right below it", () => {
    expect(scrubPii("Quoted from: [recipient removed]\nTo: Sam Example\nHi")).toBe("Quoted from: [recipient removed]\nTo: [recipient removed]\nHi");
  });

  it.each(["To", "À", "Pour", "Destinataire", "An", "Para", "Destinatario", "A", "Aan", "Ontvanger", "Cc", "Copie à", "Kopie", "Kopie (CC)", "Copia", "Cópia"])(
    'removes the names on a "%s:" line, and does not offer its address as the scam\'s',
    (label) => {
      expect(headerIn(`${label}: x`)?.name).toMatch(/^(?:To|Cc)$/);
      for (const above of ["De : ATO", "Quoted from: ATO", "Enviado el: martes", "Répondre à : ATO"])
        expect(scrubPii(`${above}\n${label} : Sam Example\nHi`)).toBe(`${above}\n${label} : [recipient removed]\nHi`);
      expect(extractIdentifiers(`From: Refund Team\n${label}: sam@example.com\nHi`).scamEmail).toBe("");
    },
  );

  it("leaves an email that quotes nothing as it is", () => {
    const body = "Hi -----Original Message----- is a line\n\nFrom: Sydney\nTo: Melbourne\nDate: 3 January\n\nEnjoy your trip";
    expect(distillEmailContent(email(reply, body))).toContain(body);
  });
});

// ── The forward-to-check inbox ───────────────────────────────────────────────

describe("mail sent to the check inbox", () => {
  const known = (raw: string) => analyseEmailSource(raw, { forwarded: true });

  it("says nothing about who sent it", () => {
    for (const raw of Object.values(FORWARDS)) {
      const { headers, forwardedBy, original } = known(raw);
      expect(headers.fromAddress).toBe("refund@evil.example");
      expect(forwardedBy).toEqual([]);
      expect(original).not.toContain("Is this real?");
    }
  });

  it("looks past the sender's own answer to the scam", () => {
    const raw = email({ From: SAM, To: "check@veriguard.example", Subject: "Fwd: Refund" }, `${NOTE}${quote(SAM, BAD)}${MINE}\n\n${quote(BAD, SAM)}${SCAM}`);
    expect(known(raw).headers.fromAddress).toBe("refund@evil.example");
  });

  it("says nothing about them where their From line has no address either", () => {
    const { source, original } = known(email({ "Delivered-To": "check@veriguard.example", From: "Sam Example", "X-Phone": "0412 345 678" }, "Pay now"));
    expect([source, original]).toEqual(["body", "Pay now"]);
  });

  it("needs no sign that it was forwarded", () => {
    const raw = email({ From: SAM, To: "check@veriguard.example", Subject: "Re: what about this" }, NOTE + quote(BAD, "Staff") + SCAM);
    expect(known(raw).headers.fromAddress).toBe("refund@evil.example");
  });

  describe("the HTML read for tracking", () => {
    const pixel = (host: string) => `<img src="https://${host}/open.gif">`;
    const send = (from: string, html: string) =>
      email(
        { From: SAM, To: "check@veriguard.example", Subject: "Fwd: Refund", "Content-Type": 'multipart/alternative; boundary="B"' },
        `--B\nContent-Type: text/plain\n\n${NOTE}${quote(from, SAM)}${SCAM}\n--B\nContent-Type: text/html\n\n${html}\n--B--`,
      );
    const markup = (raw: string, forwarded = true) => unwrapForwarded(raw, { forwarded }).markup.trim();
    // The sender's note may name the scam's before the quote does.
    const mine = `<p>From Refund Team, refund@evil.example ${pixel("mine.example")}</p>`;

    it.each([
      ["Gmail", '<div class="gmail_quote">'],
      ["Outlook", '<div id="divRplyFwdMsg">'],
      ["Outlook, no quotes", "<div id=divRplyFwdMsg>"],
      ["Apple Mail", '<blockquote type="cite">'],
      ["any that writes a separator", GMAIL],
    ])("starts at the quote: %s", (_, opener) => {
      expect(markup(send(BAD, mine + opener + pixel("spy.example")))).toBe(opener + pixel("spy.example"));
    });

    it("starts at the sender's address or name where nothing marks the quote", () => {
      expect(markup(send(BAD, `${pixel("mine.example")}<p>From: Refund Team &lt;refund@evil.example&gt;</p>`))).toBe("refund@evil.example&gt;</p>");
      expect(markup(send("Refund Team", `${pixel("mine.example")}<p>From: Refund Team</p>`))).toBe("Refund Team</p>");
      expect(markup(send("Someone Else", mine))).toBe("");
      expect(markup(send("", mine))).toBe("");
    });

    it("is all of it in an email that was not sent to us", () => {
      expect(markup(send(BAD, mine), false)).toBe(mine);
    });
  });

  it("falls back to the text when all it quotes is the sender's own", () => {
    const { source, original, headers } = known(email({ From: SAM, To: "check@veriguard.example", Subject: "Fwd: Note" }, `Sam Example | 0412 345 678\n\n${quote(SAM, "Kim Other")}> Pay now at https://refund.example/pay\n\n`));
    expect(source).toBe("body");
    expect(headers.fromAddress).toBe("");
    expect(original).toBe("Pay now at https://refund.example/pay");
  });
});

// ── Reading the layouts ──────────────────────────────────────────────────────

const read = (text: string) => quotedMessages(emailLines(text));

describe("quotedMessages", () => {
  it("gives the headers under their English names, and where the text starts", () => {
    const lines = emailLines(`Hi\n\n-----Ursprüngliche Nachricht-----\nVon: ${BAD}\nGesendet: Dienstag\nAn: ${SAM}\nKopie: ${PAT}\nBetreff: Refund\nAntwort an: x@evil.example\n\nText`);
    const [message, ...others] = quotedMessages(lines);
    expect(others).toEqual([]);
    expect(message.headers).toEqual({ From: BAD, "Reply-To": "x@evil.example", To: SAM, Cc: PAT, Date: "Dienstag", Subject: "Refund" });
    expect([message.start, message.author, message.body]).toEqual([2, [3, 3], 10]);
    expect(lines[message.body]).toBe("Text");
    expect(message.forwarded).toBe(false);
  });

  it.each([
    "---------- Forwarded message ---------", "-------- Forwarded Message --------", "---------- Message transféré ---------",
    "---------- Weitergeleitete Nachricht ----------", "---------- Mensaje reenviado ---------", "---------- Mensagem encaminhada ---------",
    "---------- Mensagem reencaminhada ---------", "---------- Messaggio inoltrato ---------", "---------- Doorgestuurd bericht ---------",
    "-------- Message réexpédié --------", "======== Forwarded message ========", "Begin forwarded message:", "Début du message réexpédié :",
    "Début du message transféré :", "Anfang der weitergeleiteten Nachricht:", "Inicio del mensaje reenviado:", "Início da mensagem encaminhada:",
    "Início da mensagem reencaminhada:", "Inizio messaggio inoltrato:", "Inizio del messaggio inoltrato:", "Begin doorgestuurd bericht:",
    "----- Message transmis -----", "*---------- Forwarded message ---------*", "> ---------- Forwarded message ---------",
  ])('takes "%s" for a forward', (separator) => {
    // One header is enough below it.
    expect(read(`Hi\n${separator}\nFrom: Refund Team\n\nText`).map((m) => [m.forwarded, m.headers.From])).toEqual([[true, "Refund Team"]]);
  });

  it.each([
    "-----Original Message-----", "-------- Original message --------", "-----Message d'origine-----", "-----Message d’origine-----",
    "-------- Message original --------", "-----Ursprüngliche Nachricht-----", "-----Mensaje original-----", "-----Mensagem original-----",
    "-------- Original-Nachricht --------", "-------- Originalnachricht --------", "-------- Courriel original --------", "-------- Courriel initial --------",
    "-------- correo original --------", "-------- Origineel bericht --------", "-------- Oorspronkelijke bericht --------",
    "-----Messaggio originale-----", "-----Oorspronkelijk bericht-----", "________________________________", "> ________________________________",
  ])('takes "%s" for either', (separator) => {
    expect(read(`Hi\n${separator}\nFrom: Refund Team\n\nText`).map((m) => [m.forwarded, m.headers.From])).toEqual([[false, "Refund Team"]]);
  });

  // As Outlook, Thunderbird, K-9, Roundcube and Apple Mail name them.
  it.each([
    ["English", ["From", "Date", "To", "Cc", "Subject", "Reply-To"]],
    ["French", ["De", "Envoyé", "À", "Cc", "Objet", "Répondre à"]],
    ["French", ["Expéditeur", "Date", "Destinataire", "Copie à", "Sujet", "Répondre à"]],
    ["French", ["De", "Date", "Pour", "Copie à", "Sujet", "Répondre à"]],
    ["German", ["Von", "Gesendet", "An", "Cc", "Betreff", "Antwort an"]],
    ["German", ["Von", "Datum", "An", "Kopie", "Betreff", "Antwort an"]],
    ["German", ["Von", "Datum", "An", "Kopie (CC)", "Betreff", "Antwort an"]],
    ["Spanish", ["De", "Enviado", "Para", "CC", "Asunto", "Responder a"]],
    ["Spanish", ["De", "Enviado el", "Para", "CC", "Asunto", "Responder a"]],
    ["Spanish", ["Remitente", "Fecha", "Destinatario", "Copia", "Asunto", "Responder a"]],
    ["Portuguese", ["De", "Enviada em", "Para", "Cc", "Assunto", "Responder-Para"]],
    ["Portuguese", ["De", "Data", "Para", "Cópia", "Assunto", "Responder para"]],
    ["Italian", ["Da", "Inviato", "A", "Cc", "Oggetto", "Rispondi a"]],
    ["Italian", ["Mittente", "Inviato il", "Destinatario", "Cc", "Oggetto", "Rispondi-a"]],
    ["Italian", ["Da", "Data", "A", "Cc", "Ogg", "Rispondi a"]],
    ["Dutch", ["Van", "Verzonden", "Aan", "CC", "Onderwerp", "Antwoord aan"]],
    ["Dutch", ["Afzender", "Datum", "Ontvanger", "Kopie", "Onderwerp", "Antwoord-naar"]],
  ])("reads the headers in %s: %j", (_, labels) => {
    const values = [BAD, "Tuesday", SAM, PAT, "Refund", "x@evil.example"];
    const [From, Date, To, Cc, Subject, ReplyTo] = values;
    for (const colon of [": ", " : ", ":"]) {
      const [message] = read(`${labels.map((label, i) => label + colon + values[i]).join("\n")}\n\nText`);
      expect(message.headers).toEqual({ From, Date, To, Cc, Subject, "Reply-To": ReplyTo });
    }
  });

  it("needs a From, a date and a subject or an address where nothing is above", () => {
    expect(read("From: Refund Team\nSent: Tuesday\nSubject: Hi\n\nText")).toHaveLength(1);
    expect(read(`From: ${BAD}\nSent: Tuesday\n\nText`)).toHaveLength(1);
    for (const text of ["From: Sydney\nTo: Melbourne\nDate: 3 January\n\nSeat 4A", `From: ${BAD}\nSubject: Hi\n\nText`, `From: ${BAD}\nTo: ${SAM}\n\nText`, "Date: Tuesday\nSubject: Hi\n\nText", "-----Original Message-----\nSent: Tuesday\nSubject: Hi\n\nText"])
      expect(read(text), text).toEqual([]);
  });

  it("does not carry a separator over other text", () => {
    expect(read(`-----Original Message-----\nHello\nFrom: Refund Team\n\nText`)).toEqual([]);
    expect(read(`-----Original Message-----\n\nFrom: Refund Team\n\nText`)).toHaveLength(1);
  });

  it.each([
    ["a label and its value on two lines", `From:\n${BAD}\nSent:\nTuesday\nSubject:\nRefund\n\nText`],
    ["a wrapped address", `From: Refund Team\n <refund@evil.example>\nSent: Tuesday\nSubject: Refund\n\nText`],
    ["an address given twice", `From: Refund Team <refund@evil.example<mailto:refund@evil.example>>\nSent: Tuesday\nSubject: Refund\n\nText`],
    ["an address given twice, without brackets", `From: Refund Team <refund@evil.example mailto:refund@evil.example>\nSent: Tuesday\nSubject: Refund\n\nText`],
    ["an address in brackets", `From: Refund Team [mailto:refund@evil.example]\nSent: Tuesday\nSubject: Refund\n\nText`],
    ["quoted lines", `> > From: ${BAD}\n> > Sent: Tuesday\n> > Subject: Refund\n> >\n> > Text`],
    ["Windows line ends", `From: ${BAD}\r\nSent: Tuesday\r\nSubject: Refund\r\n\r\nText`],
    ["two blank lines between", `From: ${BAD}\n\n\nSent: Tuesday\n\n\nSubject: Refund\n\n\nText`],
    ["an accent typed as two characters", `De: ${BAD}\nEnvoye\u0301: mardi\nObjet: Refund\n\nText`],
  ])("reads %s", (_, text) => {
    const lines = emailLines(text);
    const [message] = quotedMessages(lines);
    expect([message.headers.From, message.headers.Date, message.headers.Subject]).toEqual([BAD, /mardi/.test(text) ? "mardi" : "Tuesday", "Refund"]);
    expect(lines[message.body]).toMatch(/^[> ]*Text$/);
  });

  it.each(["refund@evil.example<mailto:refund@evil.example>", "refund@evil.example [mailto:refund@evil.example]", "<mailto:refund@evil.example>"])(
    "reads an address by itself: %s",
    (from) => {
      expect(read(`From: ${from}\nSent: Tuesday\n\nText`)[0].headers.From).toMatch(/^<?refund@evil\.example>?$/);
    },
  );

  it("keeps both where a link has another address than its text", () => {
    const from = "refund@evil.example mailto:refund@evil.example.org";
    expect(read(`From: ${from}\nSent: Tuesday\n\nText`)[0].headers.From).toBe(from);
  });

  // Yahoo loses the line breaks, and so does a paste.
  it.each([
    ["English", `From: ${BAD}To: ${SAM}Cc: ${PAT}Sent: Tuesday at 1:00:00 am AESTSubject: Refund`],
    ["English, in another order", `From: ${BAD} Sent: Tuesday at 1:00:00 am AESTTo: ${SAM}Cc: ${PAT}Subject: Refund`],
    ["Italian", `Da: ${BAD}A: ${SAM}Cc: ${PAT}Inviato: Tuesday at 1:00:00 am AESTOggetto: Refund`],
    ["bold", `*From:* ${BAD} *Sent:* Tuesday at 1:00:00 am AEST *To:* ${SAM} *Cc:* ${PAT} *Subject:* Refund`],
  ])("reads the headers on one line: %s", (_, line) => {
    for (const text of [line, `Hi -----Original Message----- ${line}`, `Hi Begin forwarded message: ${line}`]) {
      const [message] = read(`${text}\nText`);
      expect(message.headers).toEqual({ From: BAD, Date: "Tuesday at 1:00:00 am AEST", To: SAM, Cc: PAT, Subject: "Refund", "Reply-To": "" });
    }
  });

  it("splits a line that has the date, whatever headers have a line of their own", () => {
    const from = `From: ${BAD}To: ${SAM}Sent: Tuesday`;
    for (const text of [`${from}\nSubject: Refund`, `Subject: Refund\n${from}Subject: Refund`, `To: all staff\n${from}\nSubject: Refund`])
      expect(read(`${text}\n\nText`).pop()!.headers).toMatchObject({ From: BAD, Date: "Tuesday", To: SAM, Subject: "Refund" });
  });

  it("splits a line where the time runs into the next header", () => {
    for (const line of [`De : ${BAD}Envoyé : mardi 21 juin 2026 01:00À : ${SAM}Objet : Refund`, `Da: ${BAD}Inviato: mardi 21 juin 2026 01:00A: ${SAM}Oggetto: Refund`])
      expect(read(`${line}\n\nText`)[0].headers).toMatchObject({ From: BAD, Date: "mardi 21 juin 2026 01:00", To: SAM, Subject: "Refund" });
  });

  it("reads them in any order below a separator", () => {
    const line = `Sent: Tuesday Cc: ${PAT} From: ${BAD} To: ${SAM} Subject: Refund\n\nText`;
    for (const gap of [" ", "\n"])
      expect(read(`Hi -----Original Message-----${gap}${line}`)[0].headers).toEqual({ From: BAD, Date: "Tuesday", To: SAM, Cc: PAT, Subject: "Refund", "Reply-To": "" });
    expect(read(line)).toEqual([]);
  });

  it("splits a line whatever dates come later", () => {
    const line = `From: ${BAD}To: ${SAM}Sent: TuesdaySubject: Refund`;
    for (const below of ["\n\nHi team,\nDate: 12 May", "\n\n\n\nDate: 12 May", `\nFrom: ${PAT}\nDate: Monday`])
      expect(read(line + below)[0].headers).toMatchObject({ From: BAD, To: SAM, Date: "Tuesday", Subject: "Refund" });
  });

  it("loses no text when it splits a line", () => {
    for (const [text, ...lines] of [
      ["Pay now.-----Original Message-----", "Pay now.", "-----Original Message-----"],
      ["Pay now. Begin forwarded message:", "Pay now. ", "Begin forwarded message:"],
      ["> -----Original Message-----", "> -----Original Message-----"],
      [`-----Original Message----- Pay now From: ${BAD} Sent: Tuesday`, "-----Original Message-----", ` Pay now From: ${BAD} Sent: Tuesday`],
      [`From: ${BAD} Reply-To: x@evil.example Sent: Tuesday From: here on`, `From: ${BAD} `, "Reply-To: x@evil.example ", "Sent: Tuesday From: here on"],
    ])
      expect(emailLines(text)).toEqual(lines);
  });

  it("does not split a line at a word that is a header elsewhere", () => {
    expect(emailLines(`From: ${BAD}, USA: call Sent: Tuesday`)).toEqual([`From: ${BAD}, USA: call `, "Sent: Tuesday"]);
    expect(emailLines("From: Refund Team [MailTo:refund@evil.example] Sent: Tuesday")).toEqual(["From: Refund Team [MailTo:refund@evil.example] ", "Sent: Tuesday"]);
    for (const text of ["From: the team. To: whom it may concern", "Flights From: Sydney Date: 3 January Subject: to change", "Subject: Save the Date: 12 May"])
      for (const above of ["", "Hi", "Hi: all"]) expect(emailLines(`${above}\n${text}`)).toEqual([above, text]);
  });

  // Whoever sent it chose the name in front of their address.
  it.each(["service@paypal.com Date:", "PayPal Date: 1/12", "PayPal Secure Message Sent: today", "PayPal To: x Date: y", "PayPal Subject: hi Sent: y", "PayPal Cc: a Date: 1 From: PayPal"])(
    'finds the address after the name "%s"',
    (name) => {
      const from = `${name} <refund@evil.example>`;
      const headers = [`From: ${from}`, "Date: Tuesday", `To: ${SAM}`, "Subject: Refund"];
      // Thunderbird and Roundcube write the last two first.
      for (const lines of [headers, [headers[3], headers[1], headers[0], headers[2]], [headers[1], headers[0], headers[2], headers[3]]])
        for (const [above, gap] of [[GMAIL, "\n"], ["", "\n"], ["", "\n\n"]]) {
          const [message] = read(`${above}\n${lines.join(gap)}\n\nText`);
          expect(message.headers).toMatchObject({ From: from, Date: "Tuesday", To: SAM, Subject: "Refund" });
        }
    },
  );

  it.each(["PayPal Date: 1/12", "PayPal To: x Sent: y", "PayPal Cc: x", "PayPal Reply-To: x"])('finds it after "%s" when the headers are on one line', (name) => {
    const [message] = read(`From: ${name} <refund@evil.example>Sent: TuesdayTo: ${SAM}Subject: Refund\n\nText`);
    expect(message.headers).toMatchObject({ From: `${name} <refund@evil.example>`, Date: "Tuesday", To: SAM, Subject: "Refund" });
  });

  it("follows a list of recipients, but not into the text", () => {
    const list = (n: number, end: string) => Array.from({ length: n }, (_, i) => `Person ${i} <p${i}@example.org>${end}`).join("\n");
    const [message] = read(`From: ${BAD}\nSent: Tuesday\nTo: ${list(12, ";")}\nSubject: Refund\n\nText`);
    expect(message.headers.To).toContain("p11@example.org");
    expect(message.headers.Subject).toBe("Refund");
    // Without a comma it takes another header below, within ten lines.
    expect(read(`From: ${BAD}\nSent: Tuesday\nTo: ${list(10, "")}\nSubject: Refund\n\nText`)[0].headers.Subject).toBe("Refund");
    expect(read(`From: ${BAD}\nSent: Tuesday\nTo: ${list(11, "")}\nSubject: Refund\n\nText`)[0].headers.To).toBe("Person 0 <p0@example.org>");
    const last = read(`${GMAIL}\nFrom: ${BAD}\nDate: Tue\nSubject: Refund\nTo: ${PAT}, \nKim <kim@example.org>; \nLee <lee@example.org>\n\nText`)[0];
    expect(last.headers.To).toBe(`${PAT}, Kim <kim@example.org>; Lee <lee@example.org>`);
    expect(read(`From: ${BAD}\nSent: Tuesday\nTo: ${PAT},`)[0].headers.To).toBe(`${PAT},`);
  });

  it("ends the headers where the text starts", () => {
    const starts = (text: string) => {
      const lines = emailLines(text);
      return lines[quotedMessages(lines)[0].body];
    };
    const block = `From: ${BAD}\nSent: Tuesday\nSubject: Refund`;
    expect(starts(`${block}\nText\nand more`)).toBe("Text");
    expect(starts(`${block}\n\nTo: all staff\nText`)).toBe("To: all staff");
    expect(starts(`-----Original Message-----\nFrom: Refund Team\nText\n\nTo: all staff`)).toBe("Text");
    // Two blank lines may stand between headers, and three may not.
    expect(starts(block.replace(/\n/g, "\n\n\n") + "\n\nText")).toBe("Text");
    expect(starts(`-----Original Message-----\nFrom: Refund Team\n\n\n\nSubject: to change`)).toBe("Subject: to change");
  });

  it("starts the next message where a header comes again", () => {
    expect(read(`From: ${BAD}\nSent: Tuesday\nFrom: ${PAT}\nSent: Monday\n\nText`).map((m) => m.headers.From)).toEqual([BAD, PAT]);
  });

  it("says which lines name the author", () => {
    expect(read(`Hi\n${quote("Refund Team\n <refund@evil.example>", SAM)}Text`)[0]).toMatchObject({ start: 1, author: [1, 2], headers: { From: BAD } });
  });

  it("keeps the headers that ask for a receipt", () => {
    const [message] = read(`> From: ${BAD}\n> Disposition-Notification-To: spy@evil.example\n> Return-Receipt-To: spy@evil.example\n> X-Confirm-Reading-To: spy@evil.example\n> Date: Tue\n>\n> Text`);
    expect(message.headerLines).toEqual([
      `From: ${BAD}`, "Date: Tue", "Disposition-Notification-To: spy@evil.example", "Return-Receipt-To: spy@evil.example", "X-Confirm-Reading-To: spy@evil.example",
    ]);
  });
});

describe("decodeWords", () => {
  it.each([
    ["=?utf-8?B?UmU6IFJlZnVuZA==?=", "Re: Refund"],
    ["=?UTF-8?Q?Re=3A_Caf=C3=A9?=", "Re: Café"],
    ["=?iso-8859-1?q?Caf=E9?= <a@b.example>", "Café <a@b.example>"],
    ["=?utf-8?B?UmU6?= =?utf-8?B?IFJlZnVuZA==?=", "Re: Refund"],
    ["=?made-up?B?UmU6?=", "=?made-up?B?UmU6?="],
    ["=?utf-8?B?%%%?=", "=?utf-8?B?%%%?="],
    ["Re: 2 =? 3", "Re: 2 =? 3"],
  ])("%s", (encoded, plain) => {
    expect(decodeWords(encoded)).toBe(plain);
  });
});

// Mail to the check inbox may be up to 1 MB.
describe("the cost grows no faster than the input", () => {
  const N = 100_000;
  it.each([
    "From: a@b.example\nSent: x\n", "From: a@b.example\n\n", "From:\n", "From: x,\n", "To: a,\n", "a,\n", `${GMAIL}\n`, "-----Original Message-----\n",
    "-", "- ", "=", "_", ">", "> ", "*", "* ", "From: ", "From: a To: b ", "From: a Sent: b ", "Sent:", "Begin forwarded message", "=?utf-8?B?", "[", "[a] ",
    "\n", " \n", "x-a: b\n", "From: a@b.example\nSent: x\nTo: a@b.example\n\n", "<mailto:", "a@b.example<mailto:a@b.example>", "\t", "é", "e\u0301: ",
    "(", "<", "[mailto:", "@b", "a@", "a+", "'", ";", ",", "From: a\u2028", " \u2028", "x\n", "a <b@b.example> 9:00\n", "a: b\n",
  ])("%j", (unit) => {
    const text = unit.repeat(Math.ceil(N / unit.length));
    const line = text.replace(/\n/g, " ");
    for (const raw of [
      text,
      `From: a@b.example\nTo: ${line.slice(0, 1000)}\nSubject: Fwd: x\n\nFrom: a@b.example\nSent: x\nTo: ${text}`,
      `From: ${line}\nTo: ${line}\nSubject: ${line}\n\n${GMAIL}\nFrom: ${line}\nTo: ${line}\n\nx`,
      `From: a@b.example\nTo: b@b.example\nSubject: Re: x\n\nFrom: a@b.example\nSent: x\nTo: ${line}x\nSubject: ${line}x\n\n${text}`,
    ]) {
      const start = performance.now();
      unwrapForwarded(raw, { forwarded: true });
      distillEmailContent(raw);
      expect(performance.now() - start).toBeLessThan(1500);
    }
  });

  it("copes with more lines than a function takes arguments", () => {
    const lines = "\n".repeat(300_000);
    for (const raw of [
      email(forward, `${lines}${quote(BAD, PAT)}${SCAM}`),
      email(forward, `${quote(BAD, PAT)}${SCAM}${lines}${quote(BAD, PAT)}${SCAM}`),
      email(forward, `From: ${BAD}\nSent: x\nTo: a,${lines.replace(/\n/g, "\na,")}\n\n${SCAM}`),
    ])
      for (const forwarded of [true, false]) expect(analyseEmailSource(raw, { forwarded }).sender).toBe("refund@evil.example");
  });
});
