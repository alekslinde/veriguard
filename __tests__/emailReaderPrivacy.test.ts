// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// A report is public, so the reader's own name must not reach it, however their mail
// program writes it. And what the scam says has to stay.

import { describe, expect, it } from "vitest";
import { distillEmailContent } from "@/lib/emailDistiller";
import { analyseEmailSource } from "@/lib/emailSource";
import { scrubPii } from "@/lib/piiScrubber";

/** What a report keeps. Distilled twice, as the form does and then the server. */
const report = (raw: string) => scrubPii(distillEmailContent(distillEmailContent(raw)));

const SCAM = "Your account is limited. Confirm it at https://evil.example/pay";
const from = "From: Refund Team <refund@evil.example>";

describe("the reader's name in a report", () => {
  it.each([
    "SAM EXAMPLE <sam@example.com>",
    '"Example, Sam" <sam@example.com>',
    "Sam Example (sam@example.com)",
    "Sam Example sam@example.com",
    "=?utf-8?Q?Sam_Example?= <sam@example.com>",
    "Sam Example - Acme <sam@example.com>",
    "Sam Example via Acme <sam@example.com>",
    "Dr Sam Example <sam@example.com>",
    "sam example <sam@example.com>",
  ])("goes from a greeting when the email is to %s", (to) => {
    const kept = report(`${from}\nTo: ${to}\nSubject: Notice\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\nDear Sam Example,\n\n${SCAM}`);
    expect(kept).not.toMatch(/\bsam\b/i);
    expect(kept).toContain("Your account is limited");
  });

  it.each([
    ["José Example", "jose@example.com"],
    ["Kim O’Brien", "kim@example.com"],
  ])("goes from a line of its own: %s", (name, address) => {
    const kept = report(`${from}\nTo: ${name} <${address}>\nSubject: Notice\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\n${name}\n\n${SCAM}`);
    expect(kept).not.toContain(name);
    expect(kept).toContain("Your account is limited");
  });

  it("goes from every line of a list", () => {
    const kept = report(`${from}\nSent: Monday, 21 December 2026 9:00 AM\nTo: Sam Example <sam@example.com>;\n Kim Other <kim@example.com>\nSubject: Notice\n\n${SCAM}`);
    expect(kept).not.toMatch(/Sam Example|Kim Other|@example\.com/);
  });

  it("goes from the message they answered", () => {
    const reply = `${from}\nTo: Sam Example <sam@example.com>\nSubject: Re: My refund\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\n${SCAM}\n\nOn Sun, 20 Dec 2026 at 9:00 AM Sam Example <sam@example.com> wrote:\n> I would like my refund.\n> Sam Example`;
    const kept = report(reply);
    expect(kept).not.toMatch(/Sam Example|sam@example/);
    expect(analyseEmailSource(reply).sender).toBe("refund@evil.example");
  });
});

describe("what the scam says stays in a report", () => {
  it.each([
    ["Copia: your tracking number is here", "your tracking number is here"],
    ["Refund Approved", "Refund Approved"],
  ])("below the headers: %s", (line, kept) => {
    expect(report(`${from}\nTo: Sam Example <sam@example.com>\nSubject: Notice\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\n${line}\n${SCAM}`)).toContain(kept);
  });

  it.each(["Your mailbox is full", "Subject: Refund"])("right below an empty To: %s", (line) => {
    expect(scrubPii(`${from}\nSent: Monday\nTo:\n${line}\n${SCAM}`)).toContain(line);
  });

  it("is there once when the reader wrote first", () => {
    const kept = report(`${from}\nTo: Sam Example <sam@example.com>\nSubject: Re: Hello\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\n${SCAM}\n\nOn Sun, 20 Dec 2026 at 9:00 AM Sam Example <sam@example.com> wrote:\n> Hello, is this real?`);
    expect(kept.split("Your account is limited")).toHaveLength(2);
  });
});

describe("who wrote it", () => {
  it("does not take a subject that says Fwd for a forward", () => {
    const a = analyseEmailSource(`${from}\nTo: Sam Example <sam@example.com>\nSubject: Fwd: your refund is waiting here\nDate: Mon, 21 Dec 2026 09:00:00 +0000\n\n${SCAM}`);
    expect(a.sender).toBe("refund@evil.example");
    expect(a.forwardedBy).toEqual([]);
  });

  it("names no sender for a lone subject", () => {
    expect(analyseEmailSource(`Subject: Fwd: your refund is waiting here\n\n${SCAM}`).sender).toBe("");
  });

  it("is not thrown by Outlook's note about a new sender", () => {
    const note = "Some people who received this message don't often get email from refund@evil.example. Learn why this is important";
    const a = analyseEmailSource(`${from}\nSent: Monday, 21 December 2026 9:00 AM\nTo: Sam Example <sam@example.com>\nSubject: Notice\n\n${note}\n\n${SCAM}`);
    expect(a.sender).toBe("refund@evil.example");
  });
});

describe("an email source with something missing", () => {
  const HEADERS = `${from}\nTo: Sam Example <sam@example.com>\nSubject: Notice\nMIME-Version: 1.0`;

  it("reads a multipart whose header names no boundary", () => {
    const a = analyseEmailSource(`${HEADERS}\nContent-Type: multipart/alternative\n\n--\n${SCAM}\n--`);
    expect(a.original).toContain("Your account is limited");
  });

  it("reads the text when the first part is a picture", () => {
    const raw = `${HEADERS}\nContent-Type: multipart/mixed; boundary="b"\n\n--b\nContent-Type: image/png\nContent-Transfer-Encoding: base64\n\niVBORw0KGgo=\n--b\nContent-Type: text/plain\n\n${SCAM}\n--b--`;
    expect(report(raw)).toContain("Your account is limited");
  });

  it("names the sender of a source right below a typed line", () => {
    const a = analyseEmailSource(`is this real?\nReceived: from mx.evil.example by mx.example.com; Mon, 21 Dec 2026 09:00:00 +0000\n${HEADERS}\nContent-Type: text/plain\n\n${SCAM}`);
    expect(a.sender).toBe("refund@evil.example");
  });
});
