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
  "to a tagged address": email({ ...reply, Subject: "Your refund" }, `${ASK}${quote("sam+shop@example.com", BAD, "-----Original Message-----")}${MINE}\nwww.acme.example`),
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
  // Neither the text nor the labels "Envoyé" and "À" are UTF-8.
  "Outlook, French, in windows-1252": `From: ${PAT}\nTo: ${SAM}\nSubject: TR: Refund\nContent-Type: text/plain; charset="Windows-1252"\nContent-Transfer-Encoding: quoted-printable\n\n${NOTE}De : ${BAD}\nEnvoy=E9 : mardi 21 juin 2026\n=C0 : ${PAT}\nObjet : Refund\n\n${SCAM}`,
  "signed with a number, subject changed": email({ ...forward, Subject: "Is this real" }, `Ring me\n\nPat Friend\n0491 570 156\n\n${quote(BAD, PAT)}${SCAM}`),
  "Outlook, Portugal": email({ ...forward, Subject: "FW: Refund" },`${NOTE}De: ${BAD}\nEnviada: terça-feira\nPara: ${PAT}\nAssunto: Refund\n\n${SCAM}`),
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
    const raw = email({ ...forward, Subject: `${prefix}: Refund` }, `look\n\n${quote(BAD, "Staff")}${SCAM}`);
    expect(senderOf(raw)).toBe("refund@evil.example");
    expect(senderOf(raw.replace(`${prefix}: Refund`, "Refund"))).toBe("pat@example.net");
  });

  // Nor is there a line that says it above the quote, in Outlook.
  it.each([
    ["the friend asks about it", `Is this real?\nwww.acme.example\n\n${quote(BAD, "Staff")}${SCAM}`, "refund@evil.example"],
    ["only what it quotes has a link", `Ring me\n0491 570 156\n\n${quote(BAD, PAT)}${SCAM}`, "refund@evil.example"],
    ["the link above is the mail app's", `Get Outlook for iOS<https://aka.ms/o0ukef>\n\n${quote(BAD, PAT)}${SCAM}`, "refund@evil.example"],
    ["only what it quotes has a number", `look\n\n${quote(BAD, PAT)}Call 1300 975 707`, "refund@evil.example"],
    ["what it quotes claims to be a company", `look\n\n${quote("PayPal <x@evil.example>", "Staff")}Pay now`, "x@evil.example"],
  ])("knows a forward whose subject was changed, where %s", (_, body, sender) => {
    expect(analyseEmailSource(email({ ...forward, Subject: "Refund" }, body))).toMatchObject({ sender, forwardedBy: ["pat@example.net"] });
  });

  it("names the friend where nothing says so and they wrote more than what they quote", () => {
    expect(senderOf(email({ ...forward, Subject: "Refund" }, `Is this real?\n \nI found www.news.example\n\n${quote(BAD, "Staff")}Call 1300 975 707`))).toBe("pat@example.net");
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

  it("leaves out how those who passed it on signed", () => {
    const kim = "Kim Other <kim@example.org>";
    for (const to of [kim, "undisclosed-recipients:;"]) {
      const raw = email(forward, `Refund Team\nIs this real?\nPat Friend\npat@example.net\n\n${quote(kim, PAT).replace("Subject: Refund", "Subject: FW: Refund")}look\n\nRegards, Kim Other\nKim Other | Acme\n0491 570 156\n\n${quote(BAD, to)}${SCAM}`);
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net", "kim@example.org"] });
      expect(report(raw)).not.toMatch(/Kim|Pat/);
      expect(report(raw)).toMatch(/Refund Team\nIs this real\?\n\[recipient removed\]\n\[email removed\]\n+look\n\nRegards, \[recipient removed\]\n\[recipient removed\] \| Acme\n\[phone removed\]$/);
    }
  });

  it("leaves out whom they sent it to, however it greets them", () => {
    for (const to of [PAT, "undisclosed-recipients:;"])
      for (const headers of [`From: ${PAT}\nTo: ${SAM}\nCc: Kim Other <kim@example.org>\nSubject: Fwd: Refund`, `Fwd: Refund\n${PAT}\n10:00 AM\nto Sam Example, Kim Other`]) {
        const raw = `${headers}\n\nDear Sam Example,\nHi Kim Other,\n\n${NOTE}${quote(BAD, to, GMAIL)}Dear Pat Friend,\n\n${SCAM}`;
        expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
        expect(report(raw)).toMatch(/\n\nDear \[recipient removed\]\n\nYour account is limited[^]*\nDear \[recipient removed\]\nHi \[recipient removed\]\n\nIs this real\?$/);
        expect(report(raw)).not.toMatch(/Sam|Pat|Kim/);
      }
    const attached = `Content-Type: message/rfc822\n\nFrom: ${BAD}\nTo: undisclosed-recipients:;\nSubject: Refund\n\nDear Pat Friend,\n\n${SCAM}`;
    expect(report(`From: ${PAT}\nTo: ${SAM}\nSubject: Fwd: Refund\n${attached}`)).toMatch(/^From: Refund Team [^]*\n\nDear \[recipient removed\]\n\nYour account is limited/);
  });

  // Scams invent a thread to look approved.
  describe("a message quoted inside the scam", () => {
    const thread = (subject: string, note: string, to: string, text = "Pay this.") =>
      email(forward, `${NOTE}${quote(BAD, PAT).replace("Subject: Refund", `Subject: ${subject}`)}${note}\n\n${quote("Boss <boss@company.example>", to)}${text}`);
    const senders = (raw: string) => [senderOf(raw), analyseEmailSource(raw, { forwarded: true }).headers.fromAddress];

    it.each<Parameters<typeof thread>>([
      ["FW: Refund", "Please see below", BAD],
      ["FW: Refund", "Please see below", "undisclosed-recipients:;"],
      ["FW: Refund", "", "Accounts <pay@company.example>"],
      ["FW: Refund", "Ring me on 0491 570 156", BAD, SCAM],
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
    for (const note of [NOTE, "Is this real?\n"])
      for (const text of [note + GMAIL_QUOTE, note + quote(BAD, PAT) + SCAM]) {
        const { headers, forwardedBy, original } = analyseEmailSource(text);
        expect([headers.fromAddress, forwardedBy]).toEqual(["refund@evil.example", []]);
        expect(original).toContain(note.trim());
      }
  });

  it.each([
    "Get Outlook for iOS<https://aka.ms/o0ukef>", "Get Outlook for Android https://aka.ms/AAb9ysg", "Get Outlook for iOS", "Sent from my iPhone", "Sent from my Galaxy.",
    "Sent from Mail<https://go.microsoft.com/fwlink/?LinkId=550986> for Windows 10", "Sent from Outlook for Android",
  ])("is what it quotes where the friend wrote nothing, and their app did: %s", (line) => {
    expect(analyseEmailSource(`${line}\n${"_".repeat(32)}\n${quote(BAD, PAT)}Pay today`)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
  });

  it("loses no line above a quote", () => {
    for (const above of [
      "Pay Now\nCall Us", "Get Outlook for free at https://refund.example/pay", "Get Outlook for iOS<https://refund.example/pay>", "Sent from the bank, call 1300 975 707",
      "Sent from my bank. Pay today",
    ])
      expect(analyseEmailSource(`${above}\n\n${quote(BAD, PAT)}Pay today`).original).toContain(above);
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

  // Only what is on top says so: the one link is in what the reader wrote.
  const ANSWERED = `${ASK}${quote(SAM, BAD)}${MINE}\nwww.acme.example`;

  it.each([
    ["the subject says so", `Re: Refund\n\nRefund Team<refund@evil.example>\nYou\n\n${ANSWERED}`],
    ["a Subject line says so", `Subject: Re: Refund\nRefund Team\n\n${ANSWERED}`],
    ["it was sent to the one it quotes", `${BAD}\n10:00 AM\nto Sam Example\n\n${ANSWERED}`],
    ["a To line has the one it quotes", `${BAD}\nTo: Sam Example\n\n${ANSWERED}`],
    ["a Cc line has the one it quotes", `${BAD}\nTo: Staff\nCc: Sam Example\n\n${ANSWERED}`],
    ["the link is above, and there is nothing else", LINK_ABOVE + quote(SAM, BAD) + MINE],
    ["the reader's name is below the sender's", `RE: Refund\n${BAD}\n\u200b\nSam Example\n\u200b\n${ANSWERED}`],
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
    ["a subject", "Fwd: your refund"],
    ["the names below a subject", "Fwd: your refund\nPat Friend\nSam Example"],
    ["a header", "Fwd: your refund\n\nTo: Sam Example"],
    ["the sender", `Fwd: your refund\n\n${PAT}`],
    ["the sender and a time", `Fwd: your refund\n\n${PAT} Tue, Jun 21, 2026 at 10:00 AM`],
    ["the reader below the sender", `Fwd: your refund\n\n${PAT}\n\nto Sam Example`],
    ["me below the sender", `Fwd: your refund\n\n${PAT}\n\nto me`],
    ["a list below the sender", `Fwd: your refund\n\n${PAT}\n\nto me, Kim Other, lee@example.com`],
    ["an indented reader", "Fwd: your refund\n\n  10:00 AM\n  to Sam Example"],
    ["headers that end with the subject", "From: Pat Friend\nTo: Sam Example\nSubject: Fwd: your refund"],
    ["You", `Fwd: your refund\n\n${PAT}\nYou`],
    ...["10:00 AM (1 hour ago)", "Tue, Jun 21, 2026", "Tue, 21 Jun 2026 at 10:00", "June 21, 2026", "mardi 21 juin 2026", "Jun. 21", "21 Jun", "2 messages"].map((when) => [
      `the reader below "${when}"`, `Fwd: your refund\n\nPat Friend\n\n${when}\n\nto Sam Example`,
    ]),
  ])("has its text below %s", (_, top) => {
    expect(unwrapForwarded(`${top}\n\n${NOTE}${GMAIL_QUOTE}`).raw).toBe(
      `From: ${BAD}\nDate: Tue\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}\n\nIs this real?`,
    );
  });

  it.each(["To: Sam Example", "Para: Sam Example", "10:00 AM\nto Sam Example", "10:00 AM\nto Kim Other, Sam Example", "help@refund.example\nto Sam Example"])(
    "knows the reader by what stands on top: %j",
    (to) => {
      const text = report(`Refund Team\n${to}\n\nPay now\nDear Sam Example, last chance`);
      expect(text).toMatch(/Pay now\nDear \[recipient removed\], last chance$/);
      expect(text).not.toMatch(/Sam|Kim/);
    },
  );

  it("knows a forward by its subject, in the title or on a line of its own", () => {
    for (const top of ["FW: Refund\nPat Friend", "Subject: FW: Refund\nPat Friend", "Pat Friend\nSubject: FW: Refund"])
      expect(senderOf(`${top}\n\nlook\n\n${quote(BAD, PAT)}Pay today`)).toBe("refund@evil.example");
  });

  it("loses none of the text right below that", () => {
    // Two words in capitals could be a name.
    for (const text of ["Is this real?", "Pay Now"])
      for (const top of [`Fwd: Refund\n\n${PAT}\nto me`, `Fwd: Refund\n${PAT}\n\u200b`])
        expect(analyseEmailSource(`${top}\n${text}\n\n${GMAIL_QUOTE}`).original).toContain(text);
    for (const label of ["To:", "Cc :", "to"])
      expect(distillEmailContent(`Refund\n\n10:00\n${label} Sam Example\nPay now`)).toBe(`Refund\n\n10:00\n${label} [recipient removed]\nPay now`);
  });

  it("keeps what only looks like that", () => {
    for (const line of ["to avoid a fee, pay today", "Write to Pat Friend <pat@example.net> or call"]) {
      expect(analyseEmailSource(`${line}\n\n${NOTE}${GMAIL_QUOTE}`)).toMatchObject({ forwardedBy: [], original: expect.stringContaining(`${line}\n\nIs this real?`) });
      expect(report(`Hi,\n${line}`)).toMatch(line.slice(0, 11));
    }
    // A line that was wrapped, below a price or a time.
    for (const text of [
      "Your toll is overdue as of 9:00\nto avoid a late fee call today", "The fee is $2.99\nto pay it reply now", "Pay by 21 June 2026\nto keep your account",
      "Pay by\n21 June 2026\nto avoid a late fee", "Send the parcel\nto Kim Other", "to Sydney\nFlights from $9",
    ]) {
      expect(report(text)).toBe(text);
      expect(report(`${BAD}\n10:02 AM\nto me\n\n${text}\n\n${quote(SAM, BAD)}${MINE}`)).toContain(text);
    }
  });

  it("keeps the text above it", () => {
    const text = "Your licence is cancelled today\nPay before 10:00 on 21 June 2026\nCall 1300 975 707";
    expect(analyseEmailSource(`Fwd: Refund\n${text}\nto me\n\n${GMAIL_QUOTE}`)).toMatchObject({ sender: "refund@evil.example", original: expect.stringContaining(text) });
    expect(unwrapForwarded(`${text}\n\n${PAT}\nto me\n\n${NOTE}${GMAIL_QUOTE}`).raw).toBe(
      `From: ${BAD}\nDate: Tue\nSubject: Refund\nTo: <pat@example.net>\n\n${SCAM}\n\n${text}\n\nIs this real?`,
    );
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

  // With no subject to say so, a friend asks.
  it.each([
    "Is this real?", "is it legit??", "Legit?", "A scam?", "Hi Sam,\nDo you think this email is genuine?", "Does that look dodgy to you?", "Real or fake?",
    "Are these phishing?", "Is this fraud?", "Is this spam?", "Is it a hoax?", "Got this today, is it suspicious?", "Is this real? Ring me on 0491 570 156",
    "Is this a scam Sam?", "Hi Sam, legit?", "Got this today. Scam or not?", "This real ?", "Looks dodgy?", "Is this for real?", "Is this one of those scams?",
    "I reckon it's a scam, do you?\nIs this a genuine email from the bank?", "Not sure if this is legit!?\nIs it real do you think?", "Could this be fake?!",
    "Is this real? I have no idea", "Is this a real message?\n\nPat", "is this spam?\nThanks", "That legit?", "Seems legit?", "Was this a scam?",
    "Do these look real to you?", "Can you tell if this is a scam?", "Reckon this is real?", "Can this be real?",
    "Is this legit? Not sure if I should pay it.", "Is this legit? No idea who they are.", "Is this a scam?\n\nNever ordered anything from them.",
    "Is this a scam? It is from a weird address.", "Is this a scam? Trust your judgement on this.", "Is this a scam? Definitely looks like one.",
    "Is this a scam", "hi sam is this legit \nthanks", "Was this a real email", "Not sure if this is legit", "Hey can you tell me if this is real",
  ])("follows what a friend asks about: %j", (note) => {
    expect(analyseEmailSource(`${note}\n\n${quote(BAD, PAT)}${SCAM}`)).toMatchObject({ source: "inline", sender: "refund@evil.example" });
  });

  it.each([
    "\n\nPat Friend\nAcme | www.acme.example", "\n\nThanks,\nPat\nwww.acme.example", "\n\nGot it today.\n\nPat Friend\n0491 570 156\nhttps://acme.example/pat",
    " Pat\nwww.acme.example", "\n  Pat Friend\n  www.acme.example",
  ])("does not take the website a friend signs with for a part of the question: %j", (signature) => {
    const raw = `Is this legit?${signature}\n\n${quote(BAD, PAT)}Call 1300 975 707`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example" });
  });

  // A buyer asks about what is for sale, and a scam about itself.
  it.each([
    "Is it real leather?", "Is this a genuine Rolex?", "Real leather?", "Are you a real seller?", "Is this your real name?", "Is it a fake Rolex?",
    "Was this suspicious login you?", "Do you recognise this suspicious transaction?", "Is this fraudulent payment yours?", "Did you report this scam?",
    "How do you know this is not a scam?", "Worried this is a scam?", "I promise this is legit\n", "We both know this is real\n", "Is this real leather\n", "If this is real, prove it.",
    ...["Yes, it is.", "Yes it is", "No! We are registered.", "?? No.", "No\n", "\n\nNot at all.", "Never.", "Of course not.", "Absolutely not.", "Definitely not.", "It is not.", "This is no scam.", "This is real.", "It is genuine.", "This is legit.", "We are a bank.", "Trust me.", "Don’t worry."]
      .map((answer) => `Is this a scam? ${answer}`),
  ])("names nobody where the sender asks %j", (note) => {
    expect(analyseEmailSource(`${note} Reply with your account number today\n\n${quote(SAM, BAD)}${MINE}`)).toMatchObject({ source: "toplevel", sender: "" });
  });

  // Outlook prints one line above the headers too, the name of whose mailbox it is.
  it.each([
    ...["Okay", "Thanks!", "Hello Sam"].flatMap((line) => ["-----Original Message-----", "_".repeat(32)].map((above) => [line, above])),
    ["Okay", ""], ["Yes.", ""], ["Okay ", ""],
  ])("names nobody where the sender wrote one line: %j %s", (line, above) => {
    const raw = `${line}\n\n${quote(SAM, BAD, above)}${MINE}`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [] });
    expect(report(raw)).toMatch(new RegExp(`^${line.replace(/Sam/, "\\[recipient removed\\]")}\n`));
    expect(report(raw)).not.toMatch(nobody);
  });

  // Whoever pastes an email may type something above it. In capitals that could be a name.
  it.each([
    "Got this today", "I just got this email from my bank", "Scam", "Scam email received:", "refund scam", "Fake refund email", "This is a scam!", "Look what I got",
    "Please check this email", "Hi, can you check this one for me?", "Refund Scam", "Refund Email", "Dodgy Refund", "Tax Refund",
  ])("names the sender below what somebody typed: %j", (line) => {
    for (const gap of ["\n", "\n\n"])
      for (const from of [BAD, "refund@evil.example"]) {
        if (line === "Tax Refund" && from !== BAD) continue;
        const raw = `${line}${gap}${quote(from, SAM)}Pay today`;
        expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [] });
        expect(report(raw)).toMatch(/^From: (?:Refund Team <\[email removed\]>|\[email removed\])\nTo: \[recipient removed\]\n/);
      }
  });

  it("names the sender below the name of the company they claim to be", () => {
    expect(senderOf(`Australia Post\n${quote("Australia Post <x@evil.example>", SAM)}Pay today`)).toBe("x@evil.example");
  });

  it.each(["Not a scam", "It is not a scam", "Got this, thanks. Pay the fee today", "We have received this message", "Check our website", "This is a scam and I will report you"])(
    "names nobody below what the sender may have written: %j",
    (line) => {
      expect(analyseEmailSource(`${line}\n\n${quote(SAM, BAD)}${MINE}`)).toMatchObject({ source: "toplevel", sender: "" });
    },
  );

  it("does not take a friend's few words for the reader's", () => {
    const raw = `Refund\n${PAT}\n10:00 AM\nto me\n\nThis is a scam\n\n${quote(SAM, PAT)}${MINE}`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "" });
  });

  // Outlook copies a space where a reader sees a blank line, and some programs nothing at all.
  describe.each(["\n\n", "\n \n", "\n\u00a0\n", "\n\u200b\n", "\r\n \r\n", "\n"])("with %j for a blank line", (gap) => {
    const paste = (...parts: string[]) => parts.map((part) => part.trim().replace(/\n/g, gap.startsWith("\r") ? "\r\n" : "\n")).join(gap);

    it("names nobody for a reply", () => {
      for (const above of [["Okay"], ["Please send the fee today.", "Regards,\nRefund Team"]]) {
        const raw = paste(...above, quote(SAM, BAD), MINE);
        expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [], isEmail: true });
        expect(report(raw)).toBe(
          `${above.join(gap === "\n" ? "\n" : "\n\n")}\n\nQuoted from: [recipient removed]\nSent: Tuesday, 21 June 2026 1:00 AM\nTo: [recipient removed]\nSubject: Refund${gap === "\n" ? "\n" : "\n\n"}${MINE}`,
        );
      }
    });

    it("names the sender where a reply has its headers", () => {
      const raw = paste(quote(BAD, SAM).replace("Subject: ", "Subject: RE: "), ASK, quote(SAM, BAD), MINE);
      expect(senderOf(raw)).toBe("refund@evil.example");
      expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\nSubject: RE: Refund\n[^]*\nPlease send the fee today\.\n+Quoted from: \[recipient removed\]\n[^]*who is this$/);
    });

    it("follows a friend's forward", () => {
      const raw = paste(NOTE, quote(BAD, PAT), SCAM);
      expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example" });
      expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\n[^]*Your account is limited[^]*Is this real\?$/);
    });

    it("loses no text below the headers, whatever it looks like", () => {
      const text = ["Warning: your account is limited", "https://refund.example/login", "Reference: 1234"];
      for (const headers of [quote(BAD, SAM), `From: ${BAD}\nTo: ${SAM};\nKim Other <kim@example.org>\nSubject: Refund`]) {
        const raw = paste(headers, "Pay now", ...text);
        expect(senderOf(raw)).toBe("refund@evil.example");
        expect(report(raw)).toMatch(/Subject: Refund\n[^]*Pay now\n+Warning: your account is limited\n+\[scam link removed\]\n+Reference: 1234$/);
        expect(report(raw)).not.toMatch(/Sam|Kim/);
      }
      if (gap !== "\n") expect(report(paste(`From: ${BAD}\nTo: ${SAM}`, ...text))).toMatch(/\nWarning: your account is limited\n+\[scam link removed\]\n+Reference: 1234$/);
    });
  });

  it("does not take a link right below the headers for one of them", () => {
    expect(report(`From: ${BAD}\nTo: ${SAM}\nhttps://refund.example/login`)).toBe("From: Refund Team <[email removed]>\nTo: [recipient removed]\n\n[scam link removed]");
  });

  it("reads the source of an email that names no content type", () => {
    for (const above of ["", "\n \n", "From refund@evil.example Tue Jun 21 01:00:00 2026\n"]) {
      const raw = `${above}Return-Path: <x@evil.example>\nReceived: from a.example\n\tby b.example; Tue\nFrom: ${BAD}\nTo: ${SAM}\nSubject: Refund\nDate: Tue\n\nPay now`;
      expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "refund@evil.example", headers: { returnPath: "x@evil.example" } });
      expect(report(raw)).toBe("From: Refund Team <[email removed]>\nTo: [recipient removed]\nSubject: Refund\nDate: Tue\n\nPay now");
    }
  });

  // Yahoo prints the subject above the headers, and not among them.
  it("takes a line above headers without a subject for that", () => {
    const print = (title: string, from: string, body: string) => `${title}\n\nFrom: ${from}\n\nTo: sam@example.com\n\nDate: Tuesday, 21 June 2026 at 01:00 am AEST\n\n${body}`;
    const raw = print("Your refund", "Refund Team (refund@evil.example)", SCAM);
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [] });
    expect(report(raw)).toMatch(/^From: Refund Team \(\[email removed\]\)\nTo: \[recipient removed\]\nSubject: Your refund\nDate: .*\n\nYour account is limited/);
    expect(analyseEmailSource(print("Fw: Your refund", "Pat Friend (pat@example.net)", `look\n\n${quote(BAD, "Staff")}Pay now`))).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
    // One that is there and empty tells nothing.
    expect(analyseEmailSource(`Okay\n\n${quote(SAM, BAD).replace("Subject: Refund", "Subject:")}${MINE}`)).toMatchObject({ source: "toplevel", sender: "" });
  });

  it.each([
    ["nothing", "Pay today"], ["a link", SCAM], ["a link without https", "Pay at refund.example/pay"], ["a link to a site's first page", "Pay at https://refund.example"],
    ["a number", "Call 1300 975 707 now"], ["an address", "Write to claims@evil.example"],
  ])("follows it whatever is in it: %s", (_, text) => {
    expect(analyseEmailSource(NOTE + quote(BAD, PAT) + text)).toMatchObject({ source: "inline", sender: "refund@evil.example" });
  });

  it.each([
    ["more in the note than below it", `Hi Sam\nIs this real? I found www.news.example\n\n${quote(BAD, PAT)}Call 1300 975 707`],
    ["more in the note's last line than below it", `Is this real?\nI found www.news.example\n${quote(BAD, PAT)}Call 1300 975 707`],
    ["an address in the note", `Is this real? Write to me@example.org\n\n${quote(BAD, PAT)}Pay today`],
    ["a question about something else", `Are you a real seller?\n\n${ANSWERED.slice(ASK.length)}`],
    ["an answer to one", `This is a genuine offer. Reply today.\n\n${ANSWERED.slice(ASK.length)}`],
    ["a link above it", `${LINK_ABOVE}${quote(SAM, BAD)}${MINE}`],
    ["a number above it", `Pay the fee to 062-000 1234 5678\n\n${quote(SAM, BAD)}${MINE}`],
    // It may be the reader's, who signs with a website and a number.
    ["no sign at all", `${ASK}${quote(SAM, BAD)}${MINE}`],
    ["a link only in it", ANSWERED],
    ["a number only in it", `${ASK}${quote(SAM, BAD)}${MINE}\nSam Example\n0491 570 156`],
    ["a link only in it, and a number and an address above it", `Send it to agent@evil.example or 1300 975 707\n\n${ANSWERED.slice(ASK.length)}`],
    ["a link only in what that quotes", `${ASK}${quote(SAM, BAD)}${MINE}\n\n${quote(BAD, SAM)}${SCAM}`],
    ["the reader as its author, and the sender on top", `Bike\n${BAD}\n10:00 AM (1 hour ago)\nto me\n\n${ANSWERED}`],
    ["a link only in it, and a company as its author", `Your account is locked. Call 1300 975 707\n\n${quote("PayPal <service@paypal.com>", BAD)}See https://www.paypal.com/activity`],
  ])("names nobody for a quote with %s", (_, raw) => {
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [] });
    expect(report(raw)).not.toMatch(nobody);
  });

  it("follows a quote below a line that says it was forwarded", () => {
    const raw = `See https://news.example/scams\n\n${quote(BAD, PAT, GMAIL)}Call me`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example" });
  });

  it("follows a quote whose author claims to be a company", () => {
    const raw = `See https://news.example/scams\n\n${quote("PayPal <x@evil.example>", PAT)}Call me`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "x@evil.example" });
  });

  it("starts the text at the first line with a link, or a long one, or the eleventh", () => {
    for (const first of ["Hi, see https://refund.example/a", "Hi" + " there".repeat(20), "Hi" + "\nthere".repeat(9)]) {
      const text = `${first}\nPat Friend <pat@example.net>\nto me\n\n${GMAIL_QUOTE}`;
      expect(analyseEmailSource(text)).toMatchObject({ source: "inline", forwardedBy: [], original: expect.stringContaining(`${first}\nPat Friend`) });
    }
    const tenth = `Hi${"\nthere".repeat(8)}\nPat Friend <pat@example.net>\nto me\n\n${GMAIL_QUOTE}`;
    expect(analyseEmailSource(tenth)).toMatchObject({ source: "inline", forwardedBy: ["pat@example.net"] });
  });

  it("reads the headers of an email that has a blank line below each", () => {
    const raw = `From: ${BAD}\n\nSent: Tuesday\n\nTo: ${SAM}\n\nSubject: Refund\n\nDear Sam Example, pay now`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [] });
    expect(report(raw)).toMatch(/\n\nDear \[recipient removed\], pay now$/);
  });

  it("knows who passed it on below the name of whose mailbox it is", () => {
    const raw = `Sam Example\n\n${quote(PAT, "Sam Example").replace("Subject: Refund", "Subject: FW: Refund")}look\n\n${quote(BAD, "Staff")}Pay now`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
    expect(report(raw)).not.toMatch(nobody);
  });

  it("knows an email whose sender has only a name", () => {
    for (const text of [quote("Refund Team", SAM, "", "Sent: Tuesday"), ` \n${quote("Refund Team", SAM, "", "Sent: Tuesday")}`, `De : Refund Team\nEnvoyé : Tuesday\nÀ : ${SAM}\nObjet : Refund\n\n`]) {
      expect(analyseEmailSource(text + SCAM)).toMatchObject({ source: "inline", sender: "Refund Team", forwardedBy: [], isEmail: true });
      expect(report(text + SCAM)).toBe(
        "From: Refund Team\nTo: [recipient removed]\nSubject: Refund\nDate: Tuesday\n\nYour account is limited. Confirm now: [scam link removed]",
      );
      expect(analyseEmailSource(`${text}Pay now`).sender).toBe("Refund Team");
    }
  });

  it("follows what such an email quotes only where it says that it was forwarded", () => {
    const list = Array.from({ length: 9 }, () => "Sam Example").join("; ");
    const text = (subject: string) => `${quote("Pat Friend", list).replace("Subject: Refund", `Subject: ${subject}`)}look\n\n${quote(BAD, "Staff")}Pay now`;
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
    ["Gmail, below the reader's own", `Gmail - Refund\n${SAM}\n\nRefund\n2 messages\n${SAM} Tue, Jun 21, 2026 at 9:00 AM\nTo: ${BAD}\n\n${MINE}\n\n${BAD} Tue, Jun 21, 2026 at 10:00 AM\nTo: ${SAM}\n\n${SCAM}\n\nOn Tue, 21 Jun 2026 at 09:00, ${SAM} wrote:\n> ${MINE}`],
    ["Gmail, far below the reader's own", `Gmail - Refund\n${SAM}\n\nRefund\n2 messages\n${SAM} Tue, Jun 21, 2026 at 9:00 AM\nTo: ${BAD}\n\n${"Is it still there?\n".repeat(10)}\n${BAD} Tue, Jun 21, 2026 at 10:00 AM\nTo: ${SAM}\n\n${SCAM}`],
    ["Gmail, to somebody else too", `Gmail - Refund\n${SAM}\n\nRefund\n1 message\n${BAD} Tue, Jun 21, 2026 at 9:00 AM\nTo: Kim Other <kim@example.org>, sam@example.com\n\nDear Kim Other,\n\n${SCAM}`],
    ["a company's Gmail", `Example Pty Ltd Mail - Refund\n${SAM}\n\nRefund\n1 message\n${BAD} Tue, Jun 21, 2026 at 9:00 AM\nTo: staff@example.com\n\n${SCAM}`],
    ["Outlook", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: Sam Example\nSubject: Refund\n\n${SCAM}`],
    ["Outlook, with an address", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: sam.example@example.com\nSubject: Refund\n\n${SCAM}`],
    ["Outlook, to hidden recipients", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: undisclosed-recipients:;\nSubject: Refund\n\n${SCAM}`],
    ["Outlook, without a subject", `Sam Example\n\nFrom: ${BAD}\nSent: Tuesday\nTo: Sam Example\n\n${SCAM}`],
  ])("names nobody but the sender when it was printed from %s", (_, raw) => {
    expect(report(raw)).not.toMatch(/Sam|sam[.@]|Kim/);
    expect(report(raw)).toMatch(/Refund Team[^]*Your account is limited/);
  });

  // Its first line is whose mailbox it was in, and that is the reader.
  describe("a page printed from Gmail", () => {
    const TIME = "21 June 2026 at 01:00";
    type Message = [from: string, to: string, text: string];
    const page = (subject: string, ...messages: Message[]) =>
      [`${SAM}\n\n${subject}\n${messages.length} message${messages.length > 1 ? "s" : ""}`, ...messages.map(([from, to, text]) => `${from} ${TIME}\nTo: ${to}\n\n${text}\n`)].join("\n");
    const LINK = "https://mail.google.com/mail/u/0/?view=pt";
    const BROWSERS: Record<string, (text: string, subject: string) => string> = {
      "the tab itself": (text) => text,
      Chrome: (text, subject) => `21/06/2026, 1:05 am Gmail - ${subject}\n${text}\n${LINK} 1/1`,
      "Chrome, line by line": (text, subject) => `21/06/2026, 1:05 am\nGmail - ${subject}\n${text}\n${LINK}\n1/1`,
      Firefox: (text, subject) => `Gmail - ${subject} ${LINK}\n${text}\n1 of 1 21/06/2026, 1:05 am`,
      Safari: (text, subject) => `Gmail - ${subject}\t21/6/2026, 1:05 am\n${text}\n${LINK}\tPage 1 of 1`,
    };
    const FORWARD = `${NOTE}Pat Friend\n\n${quote(BAD, PAT, GMAIL)}${SCAM}`;

    describe.each(Object.entries(BROWSERS))("in %s", (_, print) => {
      it.each([
        ["what it answers", `${quote(SAM, BAD)}${MINE}\nwww.acme.example\n\nSam Example`],
        ["what it answers, in Gmail's layout", `On 21 June 2026 at 00:59, ${SAM} wrote:\n> ${MINE}\n>\n> Sam Example`],
        ["nothing", "Refund Team"],
      ])("names the sender of a message that quotes %s", (_, below) => {
        for (const to of [SAM, "sam@example.com", "staff@example.com", "undisclosed-recipients:;"]) {
          const raw = print(page("Re: Refund", [BAD, to, `Dear Sam Example,\n\n${ASK}${below}`]), "Re: Refund");
          expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", headers: { fromAddress: "refund@evil.example" }, forwardedBy: [], isEmail: true });
          expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\nSubject: Re: Refund\nDate: 21 June 2026 at 01:00\n\nDear \[recipient removed\]\n\nPlease send the fee today\./);
          expect(report(raw)).not.toMatch(nobody);
        }
      });

      it("follows a friend's forward", () => {
        const raw = print(page("Fwd: Refund", [PAT, SAM, FORWARD]), "Fwd: Refund");
        expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
        expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\n[^]*Your account is limited[^]*Is this real\?/);
        expect(report(raw)).not.toMatch(nobody);
      });
    });

    it.each([
      ["the time below the sender", (text: string) => text.replace(` ${TIME}`, `\n${TIME}`)],
      ["a blank line everywhere", (text: string) => text.replace(` ${TIME}`, `\n${TIME}`).replace(/\n+/g, "\n\n")],
      ["no blank line anywhere", (text: string) => text.replace(/\n+/g, "\n")],
      ["a Reply-To line", (text: string) => text.replace("\nTo: ", "\nReply-To: help@evil.example\nTo: ")],
      ["a Cc line", (text: string) => text.replace(/\nTo: .*/, "$&\nCc: Kim Other <kim@example.org>")],
      ["German", (text: string) => text.replace("1 message", "1 Nachricht").replace(TIME, "21. Juni 2026 um 01:00").replace("\nTo: ", "\nAn: ")],
      ["French", (text: string) => text.replace(TIME, "21 juin 2026 à 01:00").replace("\nTo: ", "\nÀ : ")],
      ["Spanish", (text: string) => text.replace("1 message", "1 mensaje").replace(TIME, "21 de junio de 2026, 1:00").replace("\nTo: ", "\nPara: ")],
      ["Portuguese", (text: string) => text.replace("1 message", "1 mensagem").replace(TIME, "21 de junho de 2026 às 01:00").replace("\nTo: ", "\nPara: ")],
      ["Italian", (text: string) => text.replace("1 message", "1 messaggio").replace(TIME, "21 giugno 2026 alle ore 01:00").replace("\nTo: ", "\nA: ")],
      ["Dutch", (text: string) => text.replace("1 message", "1 bericht").replace(TIME, "21 juni 2026 om 01:00").replace("\nTo: ", "\nAan: ")],
    ])("is read with %s", (_, change) => {
      const text = page("Re: Refund", [BAD, SAM, `Dear Sam Example,\n\n${ASK}${quote(SAM, BAD)}${MINE}`]);
      const raw = change(text);
      expect(raw).not.toBe(text);
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
      expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\n[^]*\n\nDear \[recipient removed\]\n+Please send the fee today\.\n+Quoted from: \[recipient removed\]\n[^]*who is this/);
      expect(report(raw)).not.toMatch(/Sam|Kim/);
    });

    it.each([SAM, "Sam Example <sales@shop.example>", "Sam <x@shop.example>", "Sam's Shop <x@shop.example>", "s.example@shop.example"])("looks past what the reader wrote first, from %s", (own) => {
      const raw = page("Refund", [own, BAD, `${MINE}\n\nSam Example`], [own, BAD, "Hello?"], [BAD, own, SCAM], [own, BAD, "My code is on its way"]);
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
      const text = report(raw);
      expect(text).toMatch(/^From: Refund Team [^]*Your account is limited[^]*My code is on its way[^]*who is this[^]*Hello\?$/);
      expect(text).not.toMatch(/Sam|sam@|sales@|x@/);
    });

    it("knows whose it is without a name, or next to the logo", () => {
      const text = page("Re: Refund", [SAM, BAD, `${MINE}\n\nSam Example`], [BAD, SAM, `Dear Sam Example,\n\n${ASK}`]);
      for (const raw of [`Gmail\t${text}`, `Gmail\n${text}`, text.replaceAll(SAM, "sam@example.com"), text.replaceAll(SAM, "'Sam Example' via Acme <sam@example.com>")]) {
        expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
        expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\n[^]*\n\nDear \[recipient removed\]\n\nPlease send the fee today\./);
      }
      // A company may be all that two names share.
      expect(senderOf(page("Refund", ["Acme Support <help@acme.example>", BAD, MINE], [BAD, "Acme Support <help@acme.example>", SCAM]).replace(SAM, "Customer Support <help@acme.example>"))).toBe("refund@evil.example");
    });

    it("finds the scam where the reader had forwarded it and a friend answers", () => {
      const raw = page("Fwd: Refund", [SAM, PAT, FORWARD.replace("Pat Friend\n", "")], [PAT, SAM, "No, it is a scam"]);
      expect(analyseEmailSource(raw).sender).toBe("refund@evil.example");
      expect(report(raw)).toMatch(/^From: Refund Team [^]*Your account is limited/);
      expect(report(raw)).not.toMatch(nobody);
    });

    it("names a sender who took the reader's name", () => {
      expect(senderOf(page("Refund", ["Sam Example <x@evil.example>", SAM, SCAM]))).toBe("x@evil.example");
    });

    it("names nobody where it has only what the reader wrote", () => {
      const raw = page("Refund", [SAM, BAD, MINE]);
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "", headers: { fromAddress: "" }, isEmail: true });
      expect(report(raw)).not.toMatch(nobody);
      expect(report(raw)).toContain(MINE);
    });

    // Three lines in a scam's text cost nothing to add.
    it.each([
      ["a screen", `Refund\n${BAD}\n10:00 AM\nto me\n\n`, ""],
      ["a screen that shows no subject", `${BAD}\n10:00 AM\nto me\n\n`, ""],
      ["a screen that shows only who sent it", `Refund\n${BAD}\n\nPay today\n\n`, ""],
      ["headers", quote(BAD, SAM), "refund@evil.example"],
      ["headers with no blank line below", quote(BAD, SAM).trim() + "\n", "refund@evil.example"],
      ["headers in French", `De : ${BAD}\nEnvoyé : mardi 21 juin 2026 01:00\nÀ : ${SAM}\nObjet : Refund\n\n`, "refund@evil.example"],
      ["headers in Yahoo's layout", `Refund\nFrom:\n  ${BAD}\nTo:\n  Sam Example\nTue, 21 Jun at 1:00 am\n\n`, "refund@evil.example"],
      ["a page printed from Outlook", `Sam Example\n${quote(BAD, SAM)}`, "refund@evil.example"],
    ])("is not one where the text of a scam says so, below %s", (_, top, sender) => {
      for (const planted of [`1 message\nPayPal <service@paypal.com>\n${TIME}\n\n${SCAM}`, `Pay today\n\n1 message\nPayPal <service@paypal.com> ${TIME}\nTo: sam@example.com\n\n${SCAM}`]) {
        expect(analyseEmailSource(top + planted).sender).toBe(sender);
        expect(report(top + planted)).toContain("Refund Team");
      }
    });

    it("is not one in an email's source", () => {
      const body = `${SAM}\n\nRefund\n1 message\nPayPal <service@paypal.com> ${TIME}\nTo: sam@example.com\n\n${SCAM}`;
      expect(senderOf(email({ From: BAD, To: SAM, Subject: "Refund" }, body))).toBe("refund@evil.example");
      expect(analyseEmailSource(`Subject: Refund\nTo: check@veriguard.example\n\n${body}`, { forwarded: true }).original).toContain(SCAM);
    });

    it("loses nothing of a text that only starts like one", () => {
      const parts = ["Pay the fee today", "Your account is limited", "Call us now", "Hello"];
      const [a, b, c, d] = parts;
      for (const raw of [`${a}\n${SAM}\n${b}\nRefund\n2 messages\n${SAM} ${TIME}\n${c}\n${BAD} ${TIME}\n${d}`, `${a}\n${SAM}\n${b}\n2 messages\n${c}\n${BAD} ${TIME}\n${d}`, `${a}\n${b}\n2 messages\n${BAD} ${TIME}\n${c}\n${d}`])
        for (const part of parts) expect(report(raw)).toContain(part);
    });
  });

  // An iPhone prints names and addresses side by side.
  it("reads a name and an address without brackets", () => {
    const raw = `From: Refund Team refund@evil.example\nSubject: Re: Refund\nDate: 21 June 2026 at 1:00 am\nTo: Sam Example sam@example.com, Kim Other kim@example.org\n\nDear Sam Example,\n\n${ASK}Dear Kim Other,\n\n${quote(SAM, BAD)}${MINE}`;
    expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
    expect(report(raw)).not.toMatch(/Sam|Kim/);
  });

  it("reads headers below a title, whether or not they have a Subject", () => {
    const headers = `From: ${BAD}\nTo: ${SAM}\nDate: Tue, 21 Jun 2026 1:00 AM`;
    for (const above of ["Re: Refund", "21/06/2026, 1:05 am Webmail - Re: Refund\nRe: Refund", "21/06/2026, 1:05 am\nWebmail - Re: Refund\nRe: Refund"])
      for (const own of [headers, `${headers}\nSubject: Re: Refund`]) {
        const raw = `${above}\n\n${own}\n\n${ASK}${quote(SAM, BAD)}${MINE}`;
        expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
        expect(report(raw)).toMatch(/^From: Refund Team [^]*\nSubject: Re: Refund\n/);
      }
    // Any other line is what somebody wrote above a quote.
    for (const above of ["Refund", "Re: Refund\nlook"]) expect(senderOf(`${above}\n\n${headers}\nSubject: Re: Refund\n\n${ASK}`)).toBe("");
    // A title may look like a name, and Outlook prints the reader's there.
    for (const title of ["Refund Approved", "Refund"]) {
      expect(report(`${title}\n\n${headers}\n\n${ASK}`)).toMatch(new RegExp(`^From: Refund Team [^]*\\nSubject: ${title}\\n`));
      expect(senderOf(`${title}\n\n${headers.replace(BAD, "refund@evil.example")}\n\n${ASK}`)).toBe("refund@evil.example");
    }
    for (const to of [SAM, "sam.example@example.com", "undisclosed-recipients:;"])
      expect(report(`Sam Example\n\n${headers.replace(SAM, to)}\n\n${ASK}`)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\nDate: Tue, 21 Jun 2026 1:00 AM\n\nPlease send the fee today\.$/);
  });

  // On its first line is whose mailbox it was in.
  describe("a page printed from Outlook", () => {
    const answer = (from: string, to: string) => quote(from, to).replace("Subject: ", "Subject: RE: ");
    const OWN = `${MINE}\n\nSam Example\n\n`;

    it.each([
      ["Sam Example", SAM], ["Sam Example", "sam@example.com"], ["Sam Example", '"Example, Sam" <s1@example.com>'], ["Example, Sam", SAM], ["Dr Sam Example", "sam.example@example.com"],
    ])("looks past what the reader wrote: %s, %s", (owner, own) => {
      const dear = "Dear Sam Example,\n\n";
      for (const raw of [
        `${owner}\n\n${answer(own, BAD)}${OWN}${quote(BAD, own)}${dear}${SCAM}`,
        `${owner}\n\n${answer(own, BAD)}${OWN}${quote(BAD, own, "-----Original Message-----")}${dear}${SCAM}`,
        `${owner}\n\n${quote(own, BAD)}${OWN}${owner}\n\n${answer(BAD, own)}${dear}${SCAM}`,
        `${owner}\n\n${answer(own, BAD)}Hello?\n\n${quote(own, BAD)}${OWN}${quote(BAD, own)}${dear}${SCAM}`,
      ]) {
        expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [], isEmail: true });
        expect(report(raw)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\n[^]*\n\nDear \[recipient removed\]\n\nYour account is limited[^]*who is this/);
        expect(report(raw)).not.toMatch(/Sam|sam@|s1@/);
      }
    });

    it.each([
      ["Sam Example", "s.example@example.com"], ["Sam Example", "accounts@example.com"], ["Sam", "sam@example.com"], ["sam@example.com", "sam@example.com"], ["sam@example.com", SAM],
    ])("names the sender below whoever it was sent to: %s, %s", (owner, own) => {
      const raw = `${owner}\n\n${answer(BAD, own)}Dear Sam Example,\n\n${ASK}${quote(own, BAD)}${MINE}`;
      expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "refund@evil.example", forwardedBy: [] });
      expect(report(raw)).toMatch(/\n\nDear \[recipient removed\]\n\nPlease send the fee today\.\n\nQuoted from: \[recipient removed\]\n/);
    });

    it("finds the scam the reader sent to a friend", () => {
      const raw = `Sam Example\n\n${quote(SAM, PAT).replace("Subject: ", "Subject: FW: ")}${NOTE}Sam Example\n\n${quote(BAD, SAM)}${SCAM}`;
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
      expect(report(raw)).toMatch(/^From: Refund Team [^]*Your account is limited[^]*Is this real\?/);
      expect(report(raw)).not.toMatch(nobody);
    });

    it("names nobody where it has only what the reader wrote", () => {
      for (const raw of [`Sam Example\n\n${quote(SAM, BAD)}${OWN}`, `Sam Example\n\n${answer(SAM, BAD)}Hello?\n\n${quote(SAM, BAD)}${OWN}`]) {
        expect(analyseEmailSource(raw)).toMatchObject({ sender: "", headers: { fromAddress: "" }, forwardedBy: [], isEmail: true });
        expect(report(raw)).toMatch(/^Subject: (?:RE: )?Refund\nDate: Tuesday, 21 June 2026 1:00 AM\n\n[^]*who is this\n\n\[recipient removed\]$/);
        expect(report(raw)).not.toMatch(/Sam|sam@/);
      }
    });

    it("names a sender who goes by the reader's name, or by a part of it", () => {
      for (const [above, from, to, sender] of [
        ["Sam Example", "Sam Example <x@evil.example>", SAM, "x@evil.example"],
        ["Sam Example", "Example Bank <x@evil.example>", "undisclosed-recipients:;", "x@evil.example"],
        ["Sam Example", "Example Bank <x@evil.example>", "staff@company.example", "x@evil.example"],
      ])
        expect(senderOf(`${above}\n\n${quote(from, to)}${SCAM}`)).toBe(sender);
    });

    it("names nobody below the name of a team, which may have signed there", () => {
      for (const line of ["Refund Team", "Customer Support"])
        expect(analyseEmailSource(`${line}\n\n${quote(SAM, `${line} <refund@evil.example>`)}${MINE}`)).toMatchObject({ source: "toplevel", sender: "" });
    });
  });

  // From, Date and To have no colon there, and the subject is above them.
  describe("a page printed from Outlook on the web", () => {
    const page = (subject: string, from: string, body: string, gap = " ") =>
      `Outlook\n\n${subject}\n\nFrom${gap}${from}\nDate${gap}Tue 21/06/2026 1:00 AM\nTo${gap}${SAM}\nCc${gap}Kim Other <kim@example.org>\n\n${body}`;

    it.each([" ", "\t"])("has headers, with %j after the label", (gap) => {
      for (const above of ["", "21/06/2026, 1:05 am Mail - Sam Example - Outlook\n"]) {
        const answered = above + page("Re: Refund", BAD, `Dear Sam Example,\n\n${ASK}${quote(SAM, BAD)}${MINE}`, gap);
        expect(analyseEmailSource(answered)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [], isEmail: true });
        expect(report(answered)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\nSubject: Re: Refund\nDate: Tue 21\/06\/2026 1:00 AM\n\nDear \[recipient removed\]\n\nPlease send the fee today\./);
        const passedOn = above + page("Fw: Refund", PAT, `${NOTE}${quote(BAD, PAT)}${SCAM}`, gap);
        expect(analyseEmailSource(passedOn)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
        for (const raw of [answered, passedOn]) expect(report(raw)).not.toMatch(/Sam|Pat|Kim|sam@|pat@/);
      }
    });

    it("has headers in another language, and in another order", () => {
      for (const headers of [`Von ${BAD}\nDatum Di 21.06.2026 01:00\nAn ${SAM}`, `De ${BAD}\nFecha mar 21/06/2026 1:00\nPara ${SAM}`, `From ${BAD}\nTo ${SAM}\nReply to help@evil.example\nDate Today 1:00 am\nSubject Refund`])
        expect(analyseEmailSource(`Refund\n\n${headers}\n\n${SCAM}`).sender).toBe("refund@evil.example");
    });

    it("says nothing of who wrote which message of a conversation", () => {
      const message = (from: string, to: string) => `From ${from}\nDate Tue 21/06/2026 1:00 AM\nTo ${to}\n\nHello\n\n`;
      for (const raw of [message(SAM, BAD) + message(BAD, SAM), message(BAD, SAM) + message(SAM, BAD)]) expect(analyseEmailSource(raw).sender).toBe("");
    });

    it("keeps lines that only start like that", () => {
      for (const text of [
        "From today\nTo everyone\nDate your letters", `From ${BAD}\nTo ${SAM}\nSubject to change`, `From now on\nTo ${SAM}\nDate 21/06/2026 1:00 AM`,
        "You sent a payment\nFrom sam@example.com\nTo accounts@refund.example\nDate 21 June 2026 at 9:15",
      ]) {
        expect(analyseEmailSource(text)).toMatchObject({ sender: "", isEmail: false, original: text });
      }
    });
  });

  // Outlook puts these in front of the headers it shows.
  it("reads what a screen shows around the sender", () => {
    const tip = "You don't often get email from pat@example.net. Learn why this is important <https://aka.ms/LearnAboutSenderIdentification>";
    const long = `Fwd: ${"Your refund of 1,234.56 dollars is waiting ".repeat(4)}`;
    for (const top of [
      `Fwd: Refund\n${tip}\nPF\n${PAT}\n\u200b\nTo:\u200b\n${SAM}\u200b\nTue 21/06/2026 1:00 AM`,
      `Fwd: Refund\n${tip.replace(/ <.*/, "")}\n${PAT}\n\u200b\nTo:\u200b\n${SAM}\u200b\nKim Other <kim@example.org>\u200b\nCc:\u200b\nLee Third\u200b`,
      `Fwd: Refund\n${PAT}\nTo:\nSam Example;\nKim Other; Lee Third\nTue 21/06/2026 1:00 AM`,
      `Tue 21/06/2026 1:00 AM\nPF\n${PAT}\nFwd: Refund\nTo Sam Example; Kim Other\nCc Lee Third`,
      `${long}\nInbox\n\n${PAT}\n10:00 AM (1 hour ago)\nto Sam Example`,
    ]) {
      const raw = `${top}\n\nDear Sam Example,\n\n${NOTE}${GMAIL_QUOTE}`;
      expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
      expect(report(raw)).not.toMatch(/Sam|Pat|Kim|Lee|pat@|sam@/);
      expect(report(raw)).toMatch(/^From: Refund Team [^]*Your account is limited[^]*Is this real\?/);
    }
    for (const [to, line] of [["To Sam Example", "To [recipient removed]"], [`To:\u200b\n${SAM}\u200b`, "To: [recipient removed]\n[recipient removed]"], ["To:\nSam Example", "To: [recipient removed]\n[recipient removed]"]]) {
      const answered = `Tue 21/06/2026 1:00 AM\n${BAD}\nRe: Refund\n${to}\n\nRefund Approved\n\n${ASK}${quote(SAM, BAD)}${MINE}`;
      expect(report(answered)).toContain(`\nRe: Refund\n${line}\n\nRefund Approved\n\nPlease send the fee today`);
      expect(report(answered)).not.toMatch(nobody);
    }
  });

  it("does not take a heading for whoever it was sent to", () => {
    for (const top of [`Refund\n${BAD}\n10:00 AM\nto me`, `${BAD}\nRe: Refund\nTo Sam Example`, "Refund Team"])
      for (const heading of ["To Claim Your Refund", "To Verify Your Identity", "To Whom It May Concern"]) {
        const raw = `${top}\n\n${heading}\n\n${ASK}${quote(SAM, BAD)}${MINE}`;
        expect(report(raw)).toContain(`\n${heading}\n\nPlease send the fee today`);
        expect(report(raw)).not.toMatch(nobody);
      }
  });

  it("names nobody where a screen shows two people and only one can have sent it", () => {
    for (const [first, second] of [[SAM, BAD], [BAD, SAM]]) {
      const raw = `Refund\n${first}\n${second}\n10:00 AM\n\n${ASK}${quote(first, second)}${MINE}`;
      expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "" });
    }
  });

  it("does not take the reader for the sender where a To line has their address, and the sender only a name", () => {
    const raw = `Refund\nRefund Team\nTo: ${SAM}\nTue 21/06/2026 1:00 AM\n\n${ASK}${quote(SAM, BAD)}${MINE}`;
    expect(analyseEmailSource(raw)).toMatchObject({ source: "toplevel", sender: "", forwardedBy: [] });
    expect(report(raw)).not.toMatch(nobody);
    expect(report(raw)).toMatch(/Refund Team\nTo: \[recipient removed\]\n[^]*Please send the fee today/);
  });

  // Gmail's "Show original" has a table above the source.
  it("reads the page that shows an email's source", () => {
    const table = `Original Message\nMessage ID\t<abc@evil.example>\nCreated at:\tTue, Jun 21, 2026 at 1:00 AM (Delivered after 1 second)\nFrom:\t${BAD}\nTo:\t${SAM}\nSubject:\tRe: Refund\nSPF:\tPASS with IP 192.0.2.1 Learn more\n\nDownload Original\tCopy to clipboard\n\n`;
    const raw = `${table}Delivered-To: sam@example.com\nMessage-ID: <abc@evil.example>\n${email({ From: BAD, To: SAM, Subject: "Re: Refund" }, `${ASK}${quote(SAM, BAD)}${MINE}`)}`;
    expect(analyseEmailSource(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [] });
    expect(report(raw)).toMatch(/From: Refund Team [^]*Please send the fee today/);
    expect(report(raw)).not.toMatch(nobody);
  });

  describe("an email's source below other text", () => {
    const source = (from: string, subject: string, body: string, encoding: string) =>
      `Delivered-To: sam@example.com\nReceived: from a.example\n\tby b.example; Tue\nFrom: ${from}\nTo: ${SAM}\nSubject: ${subject}\nContent-Type: text/plain; charset="UTF-8"\nContent-Transfer-Encoding: ${encoding}\n\n` +
      (encoding === "base64" ? Buffer.from(body).toString("base64").replace(/.{76}/g, "$&\n") : body);
    const table = (from: string) => `Original Message\nMessage ID\t<abc@evil.example>\nFrom:\t${from}\nTo:\t${SAM}\nSPF:\tPASS with IP 192.0.2.1 Learn more\n\nDownload Original\tCopy to clipboard`;

    describe.each(["7bit", "base64"])("in %s", (encoding) => {
      it.each([
        ["a question", () => "Is this a scam?"], ["two paragraphs", () => "Hi,\n\nGot this email today."], ["a line with a colon", () => "My question:"],
        ["the table Gmail shows", table],
      ])("names whoever the source does, below %s", (_, above) => {
        for (const gap of ["\n\n", "\n"]) {
          const answered = above(BAD) + gap + source(BAD, "Re: Refund", `Dear Sam Example,\n\n${ASK}${quote(SAM, BAD)}${MINE}`, encoding);
          expect(analyseEmailSource(answered)).toMatchObject({ sender: "refund@evil.example", forwardedBy: [], isEmail: true });
          expect(report(answered)).toMatch(/^From: Refund Team <\[email removed\]>\nTo: \[recipient removed\]\nSubject: Re: Refund\n\nDear \[recipient removed\]\n\nPlease send the fee today\./);
          const passedOn = above(PAT) + gap + source(PAT, "Fwd: Refund", `${NOTE}${GMAIL_QUOTE}`, encoding);
          expect(analyseEmailSource(passedOn)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
          for (const raw of [answered, passedOn]) expect(report(raw)).not.toMatch(nobody);
        }
      });
    });

    it("keeps that text in the report, below the email's", () => {
      expect(report(`Is this a scam?\n\n${source(BAD, "Refund", "Pay now", "base64")}`)).toBe(
        "From: Refund Team <[email removed]>\nTo: [recipient removed]\nSubject: Refund\n\nPay now\n\nIs this a scam?",
      );
      expect(unwrapForwarded(source(BAD, "Refund", "Pay now", "7bit")).above).toBe("");
    });

    // A scam's own text may go on like one.
    it.each([["a link above it", SCAM, ""], ["another email above it", `${quote(PAT, SAM)}look`, "pat@example.net"]])("is a part of the paste with %s", (_, above, sender) => {
      const raw = `${above}\n\n${source(BAD, "Refund", "Pay now", "7bit")}`;
      expect(unwrapForwarded(raw).above).toBe("");
      expect(analyseEmailSource(raw).sender).toBe(sender);
    });
  });

  it("leaves the reader out of a paste that starts below the headers of a source", () => {
    const raw = `Content-Type: text/plain; charset="utf-8"\n\nDear Sam Example,\n\n${ASK}${quote(SAM, BAD)}${MINE}\n\nSam Example`;
    expect(analyseEmailSource(raw).sender).toBe("");
    expect(report(raw)).not.toMatch(nobody);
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

  it.each([
    [SCAM, "Thanks for your payment."],
    [SCAM, "Thanks for your payment. See https://www.paypal.com/activity"],
    ["Pay at refund.example/pay", "Thanks for your payment. Call 1800 073 263"],
    ["Call 1300 975 707 now", "Thanks for your payment."],
    ["Call 1300 975 707 now", "Thanks for your payment. Write to service@paypal.com"],
    ["Write to claims@evil.example", "Thanks for your payment."],
    ["Please pay the invoice. It was approved below.", "Approved."],
  ])("is not a forward when nothing says so and the scam is above the quote: %j, %j", (note, text) => {
    expect(senderOf(email({ From: BAD, To: SAM, Subject: "Your refund" }, `${note}\n\n${quote(REAL, BAD)}${text}`))).toBe("refund@evil.example");
  });

  it("is not a forward when nothing says so and its recipients are hidden", () => {
    const body = `Hello\n\n${quote(REAL, BAD)}Thanks for your payment. See https://www.paypal.com/activity`;
    expect(senderOf(email({ From: BAD, To: "undisclosed-recipients:;", Subject: "Your refund" }, body))).toBe("refund@evil.example");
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

  // "I sent this from your own account." Whoever forwards it wrote none of it.
  describe("sent under the address of whoever forwards it", () => {
    const DEMAND = "I recorded you. Pay at https://refund.example/btc";
    const mail = (to: string, planted = "") =>
      email({ From: PAT, To: "check@veriguard.example", Subject: "FW: Your account" }, `${NOTE}${quote("pat@example.net", to)}${DEMAND}\n\n${planted}`);

    it.each([
      ["themselves", "pat@example.net"],
      ["themselves, by name", "Pat Friend"],
      ["hidden recipients", "undisclosed-recipients:;"],
    ])("is the original: to %s", (_, to) => {
      for (const planted of ["", quote(REAL, PAT) + "Thanks for your payment.", receipt("<pat@example.net>")])
        for (const forwarded of [true, false]) {
          const { source, sender, original, forwardedBy } = analyseEmailSource(mail(to, planted), { forwarded });
          expect([source, sender, forwardedBy]).toEqual(["inline", "pat@example.net", []]);
          expect(original).toContain(DEMAND);
        }
    });

    it("is the original where a copy of the forward gives them no address", () => {
      const raw = quote("Pat Friend", "Sam Example").replace("Subject: Refund", "Subject: FW: Refund") + NOTE + quote(PAT, "pat@example.net") + DEMAND;
      expect(analyseEmailSource(raw)).toMatchObject({ source: "inline", sender: "pat@example.net", original: expect.stringContaining(DEMAND) });
    });

    it("is still checked where it was sent to somebody else", () => {
      const { original } = analyseEmailSource(mail(BAD, receipt("<pat@example.net>")), { forwarded: true });
      expect(original).toContain(DEMAND);
      expect(original).not.toContain("Is this real?");
      // An alias of theirs, for all we know. The subject is a part of the scam.
      expect(unwrapForwarded(mail("info@example.org"), { forwarded: true })).toMatchObject({ source: "body", raw: `Subject: Refund\n\n${DEMAND}` });
    });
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
    // Text may follow the name.
    [SAM, "Dear Sam Example, your account is on hold", "Dear [recipient removed], your account is on hold"],
    [SAM, "Hey Mr Sam Example - last chance", "Hey [recipient removed] - last chance"],
    ...["day", "morning", "afternoon", "evening"].map((time) => [SAM, `Good ${time} Sam Example, pay today`, `Good ${time} [recipient removed], pay today`]),
    [SAM, "Sam Example, Your Order", "[recipient removed], Your Order"],
    [SAM, "Sam Example | Acme", "[recipient removed] | Acme"],
    [SAM, "Kind regards, Sam Example", "Kind regards, [recipient removed]"],
    ["Sam", "Sam, your account is on hold", "[recipient removed], your account is on hold"],
  ])("leaves the rest of the line: to %s, %s", (to, line, expected) => {
    expect(report(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}\nThanks`))).toContain(`Pay now\n${expected}\nThanks`);
  });

  it.each([
    ...["Dr", "Mr.", "Mrs", "Ms", "Miss", "Prof."].map((title) => [`${title} Sam Example <sam@example.com>`, "Dear Sam Example,"]),
    ["Sam Example - Acme <sam@example.com>", "Sam Example"],
    ["Sam Example | Acme <sam@example.com>", "Dear Mr Sam Example,"],
    [SAM, "Dr. Sam Example"],
    ["'Sam Example' <sam@example.com>", "Sam Example"], ["'Sam Example' via Acme <sales@example.com>", "Sam Example"], ["Sam Example @ Acme <sam@example.com>", "Dear Sam Example,"],
    ["‘Sam Example’ <s1@example.com>", "Sam Example"], ['Sam "Sammy" Example <s1@example.com>', "Sam Example"], ["Sam (Sammy) Example <s1@example.com>", "Dear Sam Example,"],
    ['"Other, Kim" <kim@example.org>, "Example, Sam" <s1@example.com>', "Sam Example"], ["Other, Kim; Example, Sam", "Sam Example"],
  ])("knows the reader with or without a title or a company: to %s, %s", (to, line) => {
    expect(report(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}`))).not.toContain("Sam");
  });

  // An address has a part of the name, and a greeting says that it is one.
  it("knows who is greeted by a part of their address", () => {
    const greeted = (line: string, to = "sam@example.com", from = BAD) => report(email({ From: from, To: to, Subject: "Refund" }, `${line}\nPay now`)).split("\n\n")[1];
    for (const line of ["Dear Sam Example,", "Hi Sam Example", "Dear Mr Sam Example,"]) expect(greeted(line)).toBe(`${line.split(" ")[0]} [recipient removed]\nPay now`);
    expect(greeted("Dear Sam Example,", "s.example@example.com")).toBe("Dear [recipient removed]\nPay now");
    // Nobody else, not the company that writes, and no more than a name.
    for (const [line, to, from] of [
      ["Dear Kim Other,"], ["Sam Example"], ["Dear Valued Customer,", "customer@example.com"], ["Dear Sam Pay Your Fee Today"], ["Hi Sam your fee is due"],
      ["Dear Refund Customer", "refund@example.com"], ["Dear S Other,", "s.example@example.com"],
      // An address for one shop, and a scam that writes as that shop.
      ...["Customer", "Member", "User", "Account Holder", "Subscriber"].map((who) => [`Dear PayPal ${who},`, "paypal@example.com"]),
    ])
      expect(greeted(line, to, from)).toBe(`${line}\nPay now`);
    // Some of those words are names too.
    for (const [line, to] of [["Dear Mr Holder,", "Eric Holder <eric@example.com>"], ["Dear Jo Li,", "jo@example.com"]]) expect(greeted(line, to)).toBe("Dear [recipient removed]\nPay now");
  });

  it.each([
    "G'day", "G’day", "Attention", "Attn", "Bonsoir", "Cher", "Chère Mme", "Hallo", "Guten Tag", "Lieber", "Liebe Frau", "Sehr geehrter Herr", "Sehr geehrte Frau Dr.",
    "Hola", "Buenos días", "Estimado Sr.", "Estimada Señora", "Olá", "Prezado", "Ciao", "Gentile Sig.", "Egregio Signor", "Beste", "Geachte heer",
    "Guten Morgen", "Guten Abend", "Buenas tardes", "Bom dia", "Boa tarde", "Buongiorno", "Bonjour Monsieur", "Bonjour Madame", "Bonjour Mlle", "Prezada Senhora", "Geachte mevrouw",
    "Estimado/a", "Estimado(a)", "Prezado(a)", "Caro", "Cara",
  ])('removes the reader from the greeting "%s"', (greeting) => {
    expect(report(email({ From: BAD, To: SAM, Subject: "Refund" }, `${greeting} Sam Example, pay now`))).toMatch(/\[recipient removed\], pay now$/);
  });

  it("knows the reader however the To line writes their name", () => {
    for (const [to, name] of [["=?utf-8?Q?Jos=C3=A9_Example?= <sam@example.com>", "José Example"], ["Sam O'Brien <sam@example.com>", "Sam O’Brien"], ["Sam O’Brien <sam@example.com>", "Sam O'Brien"]])
      expect(report(email({ From: BAD, To: to, Subject: "Refund" }, `Dear ${name},\nPay now`))).toMatch(/\n\nDear \[recipient removed\]\nPay now$/);
  });

  it.each([
    "On Tue, 21 Jun 2026 at 01:00, Sam Example <sam@example.com> wrote:", "On Tue, Jun 21, 2026 at 1:00 AM Sam Example <Sam@example.com> wrote:",
    "On 21 Jun 2026, at 1:00 am, Sam Example\n<sam@example.com> wrote:", "Le mar. 21 juin 2026 à 01:00, Sam Example <sam@example.com> a écrit :",
    'On Tuesday, 21 June 2026, "Sam Example" <sam@example.com> wrote:', "Am Di., 21. Juni 2026 um 01:00 Uhr schrieb Sam Example <sam@example.com>:",
    "Il giorno mar 21 giu 2026 alle ore 01:00 Sam Example <sam@example.com> ha scritto:", "Sam Example <sam@example.com> wrote:",
  ])("learns the reader's name from the line above what they wrote: %s", (wrote) => {
    for (const above of ["Pay now\n\n", ""]) {
      const text = report(email({ From: BAD, To: "sam@example.com", Subject: "Re: Refund" }, `${above}${wrote}\n> ${MINE}\n> Thanks,\n> Sam Example`));
      expect(text).not.toMatch(/Sam/i);
      expect(text).toMatch(/> who is this\n> Thanks,\n> \[recipient removed\]$/);
    }
    // Nobody else's, and not the sender's.
    for (const other of ["Kim Other <kim@example.org>", BAD])
      expect(report(email({ From: BAD, To: "sam@example.com", Subject: "Refund" }, `${other}\nKim Other\nRefund Team`))).toMatch(/\nKim Other\nRefund Team$/);
  });

  // Aliases for one company are common, "paypal@example.com", and scams write as that company, or as a team.
  it.each([
    ["netflix@example.com", "netflix"],
    ["customer.service@example.com", "Customer Service"],
    ["accounts-payable@example.com", "Accounts Payable"],
    ["Help Desk <it@example.com>", "Help Desk"],
  ])("takes a word or a team for the reader's name in a greeting only: %s", (to, name) => {
    const stored = report(email({ From: "PayPal <x@evil.example>", To: to, Subject: "Refund" }, `Dear ${name},\n\n${name}\n${name}, last notice`));
    expect(stored).toContain(`Dear [recipient removed]\n\n${name}\n${name}, last notice`);
  });

  it.each([
    "Account", "Accounts", "Admin", "Billing", "Client", "Customer", "Department", "Desk", "Enquiries", "Finance", "Help", "Helpdesk", "HR", "Info", "Inquiries", "Mail", "Office",
    "Orders", "Payable", "Payroll", "Reception", "Receivable", "Sales", "Service", "Services", "Staff", "Support", "Team",
  ])('takes "%s" for a mailbox and no name', (role) => {
    expect(report(email({ From: BAD, To: `Acme ${role} <x@example.com>`, Subject: "Refund" }, `Pay now\nAcme ${role}`))).toContain(`Pay now\nAcme ${role}`);
  });

  it("removes no line for having the reader's first name, or the sender's name", () => {
    for (const line of [
      "Sam and Kim, your order", "Refund Team", "Refund Team <refund@evil.example>", "Refund for Sam Example's account is ready", "Acme | Refunds",
      "Your mailbox <sam@example.com> is full", "We wrote to you (sam@example.com) on Monday", `Sam Example ${"x".repeat(100)}`,
    ])
      for (const to of [SAM, `${BAD}, ${SAM}`, "Sam", "Sam Example - Acme <sam@example.com>", "Acme - Sam Example <sam@example.com>"])
        expect(distillEmailContent(email({ From: BAD, To: to, Subject: "Refund" }, `Pay now\n${line}`))).toContain(`Pay now\n${line}`);
    // Nor for having the words of their address.
    expect(report(email({ From: BAD, To: "sam@example.com", Subject: "Refund" }, "Pay now\nsam.example.com"))).toContain("Pay now\nsam.example.com");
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

  it("keeps a line of the text that starts like a To line", () => {
    for (const above of ["Date: 1 June", "Q: Is it free?", `${BAD}\n10:00 AM`]) {
      for (const line of ["A: Call now to claim your prize", "A: Yes! Just reply with your card number.", "To: claim your prize, reply YES"])
        expect(report(`${above}\n${line}\nPay now`).split("\n")).toEqual(expect.arrayContaining([line, "Pay now"]));
      for (const who of ["Sam Example", "sam example", "maria de la cruz", "undisclosed recipients", "Sam Example (sam@example.com)", "sam of the example team <sam@example.com>"])
        expect(report(`${above}\nA: ${who}\nPay now`)).toMatch(/\nA: \[recipient removed\]\nPay now$/);
    }
  });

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

  it("names whoever had passed it on to them", () => {
    const raw = email({ From: SAM, To: "check@veriguard.example", Subject: "Fwd: Refund" }, `${quote(PAT, SAM).replace("Subject: Refund", "Subject: FW: Refund")}look\n\n${quote(BAD, PAT)}${SCAM}`);
    expect(known(raw)).toMatchObject({ sender: "refund@evil.example", forwardedBy: ["pat@example.net"] });
  });

  it("looks past the sender's own answer to the scam", () => {
    const raw = email({ From: SAM, To: "check@veriguard.example", Subject: "Fwd: Refund" }, `${NOTE}${quote(SAM, BAD)}${MINE}\n\n${quote(BAD, SAM)}${SCAM}`);
    const { headers, original } = known(raw);
    expect(headers.fromAddress).toBe("refund@evil.example");
    expect(original).toContain(MINE);
    expect(original).not.toContain("Is this real?");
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
    const send = (from: string, html: string, above = "") =>
      email(
        { From: SAM, To: "check@veriguard.example", Subject: "Fwd: Refund", "Content-Type": 'multipart/alternative; boundary="B"' },
        `--B\nContent-Type: text/plain\n\n${NOTE}${quote(from, SAM, above)}${SCAM}\n--B\nContent-Type: text/html\n\n${html}\n--B--`,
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
      expect(markup(send("", mine, GMAIL))).toBe("");
    });

    it("is all of it in an email that was not sent to us", () => {
      expect(markup(send(BAD, mine), false)).toBe(mine);
    });
  });

  it("falls back to the text when all it quotes is the sender's own", () => {
    const { source, original, headers, isEmail } = known(email({ From: SAM, To: "check@veriguard.example", Subject: "Fwd: Note" }, `Sam Example | 0412 345 678\n\n${quote(SAM, "Kim Other")}> Pay now at https://refund.example/pay\n\n`));
    expect([source, isEmail]).toEqual(["body", true]);
    expect(headers.fromAddress).toBe("");
    expect(original).toBe("Subject: Refund\n\nPay now at https://refund.example/pay");
  });

  // A scam may be pasted into a new email, or sent on by a rule. No mail program marked it then, and it may quote something itself.
  describe("where nothing says that it was forwarded", () => {
    const VOICEMAIL = "From: +61 491 570 156\nDate: 21 June 2026\nSubject: Voicemail (0:42)\n\nThank you.";
    const send = (subject: string, body: string, from = SAM) => known(email({ From: from, To: "check@veriguard.example", Subject: subject }, body));

    it.each([
      ["a voicemail", VOICEMAIL], ["an address and a date", "From: accounts@company.example\nDate: 21/06/2026\n\nThanks for your order."],
      ["a message to the reader", `${quote("Accounts <accounts@company.example>", SAM)}Thanks for your order.`],
    ])("keeps the text above what it quotes: %s", (_, block) => {
      for (const [subject, from] of [["is this a scam", SAM], ["Your account", BAD], ["Re: Refund", SAM]])
        for (const note of ["", NOTE]) expect(send(subject, `${note}${SCAM}\n\n${block}`, from).original).toContain(SCAM);
    });

    it("leaves out the sender's note where what it quotes was sent to them, and asks for more", () => {
      const { sender, original } = send("bill?", `Got this today\n\nSam Example\n0491 570 156\n\n${quote(BAD, SAM)}${SCAM}`);
      expect(sender).toBe("refund@evil.example");
      expect(original).not.toMatch(/Got this|0491/);
    });

    it("reads all of the HTML for tracking", () => {
      const pixel = '<img src="https://spy.example/open.gif">';
      const raw = email({ From: SAM, To: "check@veriguard.example", Subject: "voicemail?", "Content-Type": "text/html" }, `<p>${SCAM}</p>${pixel}<p>${VOICEMAIL.replace(/\n/g, "<br>")}</p>`);
      expect(unwrapForwarded(raw, { forwarded: true }).markup).toContain(pixel);
    });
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
  const layouts = (unit: string, length: number) => {
    const text = unit.repeat(Math.ceil(length / unit.length));
    const line = text.replace(/\n/g, " ");
    return [
      text,
      `From: a@b.example\nTo: ${line.slice(0, 1000)}\nSubject: Fwd: x\n\nFrom: a@b.example\nSent: x\nTo: ${text}`,
      `From: ${line}\nTo: ${line}\nSubject: ${line}\n\n${GMAIL}\nFrom: ${line}\nTo: ${line}\n\nx`,
      `From: a@b.example\nTo: b@b.example\nSubject: Re: x\n\nFrom: a@b.example\nSent: x\nTo: ${line}x\nSubject: ${line}x\n\n${text}`,
      `${text}no\n\nFrom: a@b.example\nSent: x\nTo: b@b.example\n\n${text}`,
      `${SAM}\n${line}\n2 messages\n${SAM} ${line}9:00\n${text}\n${BAD} 9:00\nTo: ${line}\n\n${text}`,
    ];
  };
  const cost = (raw: string) => {
    const start = performance.now();
    unwrapForwarded(raw, { forwarded: true });
    distillEmailContent(raw);
    return performance.now() - start;
  };

  it.each([
    "From: a@b.example\nSent: x\n", "From: a@b.example\n\n", "From:\n", "From: x,\n", "To: a,\n", "a,\n", `${GMAIL}\n`, "-----Original Message-----\n",
    "-", "- ", "=", "_", ">", "> ", "*", "* ", "From: ", "From: a To: b ", "From: a Sent: b ", "Sent:", "Begin forwarded message", "=?utf-8?B?", "[", "[a] ",
    "\n", " \n", "x-a: b\n", "From: a@b.example\nSent: x\nTo: a@b.example\n\n", "<mailto:", "a@b.example<mailto:a@b.example>", "\t", "é", "e\u0301: ",
    "(", "<", "[mailto:", "@b", "a@", "a+", "'", ";", ",", "From: a\u2028", " \u2028", "x\n", "a <b@b.example> 9:00\n", "a: b\n",
    "is this ", "is this real", "scam a", "real?", "?", "real? ", "Sent from ", "Get Outlook for a\n", "https://aka.ms/", "dr ", "Dear ", "1 ", "a.aa/",
    "A", "Sam ", "AM ", "A-", "Sam <", "Sam <b@b.example> ", "real? no ", "real?\nSam\n", "Subject: x\n", "is this real ", "is this real\t",
    "a <b@b.example>\n\n\n", "a <b@b.example>\n9:00\n", "9", "9 ", "a, ", " a@b.example",
    "From a@b.example\nDate 9:00\nTo a@b.example\n", "From a@b.example\nDate 9:00\nTo a@b.example\n\n", "From a\n", "To a", "To:\na@b.example\n",
    "Content-Type: x\n", "Content-Type: x\n\n", "From: a@b.example\nContent-Type: x\n\n", "&", "&a", "<a", "<a ", "Outlook\n", "You don't often get email from ",
    "a ", "scam ", "scam a ", "got this ", "got this in a", " in a", "check this ", "To Sam\n",
  ])("%j", (unit) => {
    const short = layouts(unit, 10_000);
    for (const [i, long] of layouts(unit, 40_000).entries()) {
      // Four times the text takes four times as long, or 16 times where it is read again from every place in it.
      // Other work on the computer can spoil a measurement, so one that looks slow is repeated.
      const isSlow = () => cost(long) > Math.max(100, 8 * cost(short[i]));
      expect([1, 2, 3, 4].every(isSlow), `layout ${i}`).toBe(false);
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
