// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The small steps of reading an email: finding its source under other text, what the
// page is told about it, and the layout of what a report keeps.

import { describe, expect, it } from "vitest";
import { distillEmailContent } from "@/lib/emailDistiller";
import { analyseEmailSource, distinct, readingsOf } from "@/lib/emailSource";
import { sourceBelow, textParts } from "@/lib/mime";

const SOURCE = "From: Refund Team <refund@evil.example>\nSubject: Notice\nContent-Type: text/plain\n\nPay now.";

describe("finding an email source below other text", () => {
  it("at the start of the text", () => {
    expect(sourceBelow(SOURCE)).toEqual({ above: "", source: SOURCE });
  });

  it("right below one typed line", () => {
    expect(sourceBelow(`is this real?\n${SOURCE}`)).toEqual({ above: "is this real?", source: SOURCE });
  });

  it("below several lines and a gap", () => {
    expect(sourceBelow(`is this real?\nit came today\n\n${SOURCE}`)).toEqual({ above: "is this real?\nit came today", source: SOURCE });
  });

  it("with headers and no body", () => {
    const bare = "From: refund@evil.example\nContent-Type: text/plain";
    expect(sourceBelow(bare)).toEqual({ above: "", source: bare });
  });

  it("not in a part without a sender", () => {
    expect(sourceBelow("Subject: Notice\nContent-Type: text/plain\n\nPay now.")).toBeNull();
  });

  it("not where the sender is above, in another block", () => {
    expect(sourceBelow("From: refund@evil.example\n\nContent-Type: text/plain\n\nPay now.")).toBeNull();
  });

  it("not where text follows the headers without a gap", () => {
    expect(sourceBelow("From: refund@evil.example\nContent-Type: text/plain\nPay now.")).toBeNull();
  });

  it("not in headers without a content type", () => {
    expect(sourceBelow("From: refund@evil.example\nSubject: Notice\n\nPay now.")).toBeNull();
  });
});

describe("telling markup from text in an HTML email", () => {
  it.each(["</p>Pay now", "<!-- x -->Pay now", "<p>Pay now", "<br/>Pay now", "Pay&nbsp;now", "Pay&#160;now"])("%s is markup", (body) => {
    expect(textParts(`Content-Type: text/html\n\n${body}`)).toEqual({ plain: "", html: body });
  });

  it("a page's text pasted below the headers is not", () => {
    expect(textParts("Content-Type: text/html\n\nPay now, 3 < 4")).toEqual({ plain: "Pay now, 3 < 4", html: "" });
  });
});

describe("what the page is told about an email", () => {
  const PIXEL = '<img src="https://track.evil.example/open?id=1" width="1" height="1">';
  const html = (body: string) =>
    `From: refund@evil.example\nTo: sam@example.com\nSubject: Notice\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${Buffer.from(body).toString("base64")}`;

  it("finds a tracking pixel in encoded HTML", () => {
    const found = analyseEmailSource(html(`<p>Pay now.</p>${PIXEL}`)).tracking;
    const none = analyseEmailSource(html("<p>Pay now.</p>")).tracking;
    expect(JSON.stringify(found)).toContain("track.evil.example");
    expect(JSON.stringify(none)).not.toContain("track.evil.example");
  });

  it("raises nothing about the sender of a text that has none", () => {
    expect(analyseEmailSource("Your parcel is waiting. Pay now.").identityFlags).toEqual([]);
  });

  it("names a quoted sender by name where no address is shown", () => {
    const a = analyseEmailSource("is this real?\n\n---------- Forwarded message ---------\nFrom: Refund Team\nDate: Mon, 21 Dec 2026 at 09:00\nSubject: Notice\nTo: Sam Example\n\nPay now.");
    expect(a.source).toBe("inline");
    expect(a.sender).toBe("Refund Team");
  });

  it("names the sender of an attached email, not who attached it", () => {
    const a = analyseEmailSource(
      `From: Sam Example <sam@example.com>\nTo: check@example.org\nSubject: Fwd: Notice\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary="b"\n\n--b\nContent-Type: text/plain\n\nis this real?\n--b\nContent-Type: message/rfc822\n\n${SOURCE}\n--b--`,
      { forwarded: true },
    );
    expect(a.source).toBe("attachment");
    expect(a.sender).toBe("refund@evil.example");
  });

  it("scores an email without HTML once, and its HTML when that says something else", () => {
    expect(readingsOf(analyseEmailSource(SOURCE))).toEqual([SOURCE]);
    const two = `From: refund@evil.example\nSubject: Notice\nContent-Type: multipart/alternative; boundary="b"\n\n--b\nContent-Type: text/plain\n\nHello.\n--b\nContent-Type: text/html\n\n<p>Pay now.</p>\n--b--`;
    const readings = readingsOf(analyseEmailSource(two));
    expect(readings.some((r) => r.endsWith("Hello."))).toBe(true);
    expect(readings.some((r) => r.endsWith("Pay now."))).toBe(true);
  });

  it("drops a text that differs only in its spacing", () => {
    expect(distinct(["Pay now.", " Pay\n now. ", "Pay later."])).toEqual(["Pay now.", "Pay later."]);
  });
});

describe("the layout of what a report keeps", () => {
  it("is the headers, a blank line and the text", () => {
    expect(distillEmailContent(SOURCE)).toBe("From: Refund Team <refund@evil.example>\nSubject: Notice\n\nPay now.");
  });

  it("is the headers alone when there is no text", () => {
    expect(distillEmailContent("From: refund@evil.example\nSubject: Notice\nContent-Type: text/plain\n\n")).toBe("From: refund@evil.example\nSubject: Notice");
  });

  it("is the text alone when there are no headers", () => {
    expect(distillEmailContent("Pay now.")).toBe("Pay now.");
  });

  it("joins a subject folded over two lines", () => {
    expect(distillEmailContent(SOURCE.replace("Notice", "Your refund\n is waiting"))).toContain("Subject: Your refund is waiting\n");
  });

  it("keeps a link's label and takes out the link", () => {
    expect(distillEmailContent(`${SOURCE}\nClick here<https://evil.example/pay> or  https://evil.example/two`)).toMatch(
      /Click here \[scam link removed\] or \[scam link removed\]$/,
    );
  });

  it("keeps what the reader wrote above, without its links", () => {
    const kept = distillEmailContent(`is this real? https://evil.example/pay\n\n${SOURCE}`);
    expect(kept).toContain("is this real?");
    expect(kept).not.toContain("https://");
  });
});
