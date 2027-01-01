// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { analyzeContent, type AnalyzedIdentifier } from "@veriguard/detect/scamDetector";
import { evidenceFor, worstBy } from "@veriguard/detect/verdictRank";
import { checkContent, checkTexts } from "@/lib/checkContent";
import { analyseEmailSource, listedResults, readingsOf } from "@/lib/emailSource";
import { decodeInPlace, isEncodedText } from "@/lib/mime";

const b64 = (text: string) => (Buffer.from(text).toString("base64").match(/.{1,76}/g) ?? []).join("\n");
const text = (body: string) => `Content-Type: text/plain; charset=utf-8\n\n${body}`;
const html = (body: string) => `Content-Type: text/html; charset=utf-8\n\n${body}`;
const encoded = (part: string) => part.replace(/\n\n([\s\S]*)$/, (_, body: string) => `\nContent-Transfer-Encoding: base64\n\n${b64(body)}`);
const parts = (kind: string, ...all: string[]) =>
  `Content-Type: multipart/${kind}; boundary="${kind}"\n\n${all.map((part) => `--${kind}\n${part}\n`).join("")}--${kind}--`;

const FROM_SCAM = '"PayPal" <service@pay-check.example>';
const SCAM = "Dear Customer,\n\nYour PayPal account is limited. Verify your card now: https://paypal-verify.tk/login or it will be closed.";
const SCAM_HTML = '<p>Dear Customer,</p><p>Your PayPal account is limited. Verify your card now: <a href="https://paypal-verify.tk/login">Log in</a> or it will be closed.</p>';
const HARMLESS = "Hello, see you on Monday.";

const email = (rest: string, from = FROM_SCAM, subject = "Notice") => `From: ${from}\nTo: Sam Example <sam@example.com>\nSubject: ${subject}\n${rest}`;
const forwarded = (rest: string) => email(rest, "Pat Friend <pat@friend.example>", "Fwd: Notice");
const quoted = (body: string) => `---------- Forwarded message ---------\nFrom: ${FROM_SCAM}\nSubject: Notice\nTo: pat@friend.example\n\n${body}`;

const verdictOf = (results: AnalyzedIdentifier[]) => worstBy(results, (r) => r.result.verdict)?.result.verdict;
const scoreOf = (results: AnalyzedIdentifier[]) => evidenceFor(results).score;
const page = async (raw: string) => (await checkContent(raw, undefined, "AU")).results;
const inbox = async (raw: string) => (await checkTexts(readingsOf(analyseEmailSource(raw, { forwarded: true })), undefined, "AU")).results;

describe("checkContent — a scam scores the same however it is wrapped", () => {
  it.each([
    ["base64 text", email(encoded(text(SCAM)))],
    ["base64 HTML", email(encoded(html(SCAM_HTML)))],
    ["both parts in base64", email(parts("alternative", encoded(text(SCAM)), encoded(html(SCAM_HTML))))],
    ["base64 HTML beside a harmless text part", email(parts("alternative", text(HARMLESS), encoded(html(SCAM_HTML))))],
    ["a friend's forward in base64", forwarded(encoded(text(`Is this real?\n\n${quoted(SCAM)}`)))],
    ["attached to a friend's forward, in base64", forwarded(parts("mixed", text("see attached"), `Content-Type: message/rfc822\n\n${email(encoded(text(SCAM)))}`))],
  ])("%s", async (_, raw) => {
    const alone = await page(email(`\n${SCAM}`));
    expect(verdictOf(alone)).toBe("likely_scam");
    expect(scoreOf(await page(raw))).toBe(scoreOf(alone));
  });

  it("judges a pasted forward by who wrote the original, not by the friend", async () => {
    // Only its sender gives this one away.
    const mail = "Your receipt is attached. Thank you for your payment.";
    const raw = forwarded(`\nIs this real?\n\n${quoted(mail)}`);
    expect(scoreOf(await analyzeContent(raw, undefined, "AU"))).toBeLessThan(scoreOf(await page(raw)));
    expect(scoreOf(await page(raw))).toBe(scoreOf(await page(email(`\n${mail}`))));
  });

  it("gives its verdict on the sender the page names", async () => {
    const raw = forwarded(encoded(text(`Is this real?\n\n${quoted(SCAM)}`)));
    const listed = listedResults(analyseEmailSource(raw), await page(raw));
    expect(listed.filter((r) => r.kind === "email").map((r) => r.value)).toEqual(["service@pay-check.example"]);
  });
});

describe("the check inbox", () => {
  const ALONE = email(`\n${SCAM}`);
  it.each([
    ["an attached original in base64", forwarded(parts("mixed", text("see attached"), `Content-Type: message/rfc822\n\n${email(encoded(text(SCAM)))}`))],
    ["the scam in the HTML part of an attached original, in base64", forwarded(parts("mixed", text("see attached"), `Content-Type: message/rfc822\n\n${email(parts("alternative", text(HARMLESS), encoded(html(SCAM_HTML))))}`))],
    ["the scam in the HTML part of an email sent on by itself", forwarded(parts("alternative", text(HARMLESS), html(SCAM_HTML)))],
    ["the scam in the HTML part of a forward", forwarded(parts("alternative", text(quoted(HARMLESS)), html(`<div class="gmail_quote">${SCAM_HTML}</div>`)))],
  ])("reads %s", async (_, raw) => {
    expect(verdictOf(await inbox(raw))).toBe(verdictOf(await page(ALONE)));
  });

  it("leaves out what the person who sent it wrote above the forward", async () => {
    const markup = `<div>Pat Friend<br><a href="https://pat-plumbing.example">Pat's Plumbing</a></div><div class="gmail_quote">${SCAM_HTML}</div>`;
    const raw = forwarded(parts("alternative", text(`Pat Friend\n\n${quoted(HARMLESS)}`), html(markup)));
    const readings = readingsOf(analyseEmailSource(raw, { forwarded: true }));
    expect(readings).toHaveLength(2);
    expect(readings.join("\n")).toContain("paypal-verify.tk");
    expect(readings.join("\n")).not.toMatch(/Plumbing|pat-plumbing/);
  });
});

describe("checkContent — nothing else changes", () => {
  it.each([
    ["a text message", "Hi mum, lunch at noon?\n\nLove, Sam"],
    ["a link", "https://paypal-verify.tk/login"],
    ["an email with headers", email(`\n${SCAM}`)],
    ["an email somebody was sent", email("\nLunch on Saturday?\n\nPat", "Pat Friend <pat@friend.example>", "Lunch")],
    ["a reply that quotes the reader", email("\nPay now at https://refund.example/pay\n\nOn Monday Sam Example <sam@example.com> wrote:\n> Who is this?", FROM_SCAM, "Re: Refund")],
  ])("%s is scored as it is", async (_, raw) => {
    expect(await page(raw)).toEqual(await analyzeContent(raw, undefined, "AU"));
  });

  it("still scores the headers of a scam that ends in somebody else's email", async () => {
    // The page takes the quoted one for the original, which has a clean sender.
    const block = "---------- Forwarded message ---------\nFrom: Kim Other <kim@other.example>\nSubject: Notes\n\nThe notes from Monday.";
    const raw = email(`\nSee below.\n\n${block}`, "Refund Team <refund@evil.tk>", "Fwd: Notes");
    expect(analyseEmailSource(raw).sender).toBe("kim@other.example");
    expect(verdictOf(await page(raw))).toBe("suspicious");
    expect(await page(raw)).toEqual(await analyzeContent(raw, undefined, "AU"));
  });

  it("takes the first lines of a text without headers for text", () => {
    const raw = forwarded(parts("alternative", text(`${HARMLESS}\n\nPat`), html(SCAM_HTML)));
    const [plain, markup, ...rest] = readingsOf(analyseEmailSource(raw, { forwarded: true }));
    expect(plain).toBe(`${HARMLESS}\n\nPat`);
    expect(markup).toMatch(/^Dear Customer,/);
    expect(rest).toEqual([]);
  });

  it("scores an email with nothing to decode once", () => {
    expect(readingsOf(analyseEmailSource(email(`\n${SCAM}`)))).toHaveLength(1);
    expect(readingsOf(analyseEmailSource(email(`\n${SCAM}`).replace(/\n/g, "\r\n")))).toHaveLength(1);
    expect(readingsOf(analyseEmailSource(email(text(SCAM))))).toHaveLength(1);
  });

  it("keeps the first reading unless another one warns, or warns more", async () => {
    // The second has a link, which is worth a few points and no warning.
    const plain = "Lunch on Saturday? The menu is on the door.";
    const linked = "Lunch on Saturday? The menu is at https://riverside.example/menu";
    const picked = async (...texts: string[]) => (await checkTexts(texts, undefined, "AU")).text;
    expect(scoreOf(await page(linked))).toBeGreaterThan(scoreOf(await page(plain)));
    expect(await picked(plain, linked)).toBe(plain);
    expect(await picked(plain, SCAM)).toBe(SCAM);
    expect(await picked(SCAM, plain)).toBe(SCAM);
    // Two warnings of the same kind: the stronger one counts.
    const weaker = "https://paypal-verify.tk/login";
    expect(verdictOf(await page(weaker))).toBe(verdictOf(await page(SCAM)));
    expect(scoreOf(await page(weaker))).toBeLessThan(scoreOf(await page(SCAM)));
    expect(await picked(weaker, SCAM)).toBe(SCAM);
    expect(await picked(SCAM, weaker)).toBe(SCAM);
  });
});

describe("quoted-printable — a link wrapped over two lines is one link", () => {
  const qp = (type: string, body: string) => `Content-Type: text/${type}; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\n${body}`;
  const WRAPPED = '<p>Dear Customer,</p><p>Your PayPal account is limited.</p><a href=3D"https://paypal-verify.tk/lo=\ngin?id=3D1">Log in</a> <a href=3D"https://www.=\nhelp.example/">Help</a>';
  const urls = (results: AnalyzedIdentifier[]) => results.filter((r) => r.kind === "url").map((r) => r.value).sort();
  const WHOLE = ["https://paypal-verify.tk/login?id=1", "https://www.help.example/"];

  it.each([
    ["on its own", email(qp("html", WRAPPED))],
    ["with CRLF line ends", email(qp("html", WRAPPED)).replace(/\n/g, "\r\n")],
    ["beside a text part", email(parts("alternative", text(HARMLESS), qp("html", WRAPPED)))],
    ["attached to a forward", forwarded(parts("mixed", text("see attached"), `Content-Type: message/rfc822\n\n${email(qp("html", WRAPPED))}`))],
  ])("%s", async (_, raw) => {
    expect(urls(await page(raw))).toEqual(WHOLE);
    expect(urls(await inbox(raw))).toEqual(WHOLE);
  });

  it("decodes only the parts that say so", () => {
    const plain = text("1=3D1 stays\nso does this=\n");
    const raw = email(parts("mixed", plain, qp("plain", "a=3Db and a wr=\nap"), plain));
    const decoded = decodeInPlace(raw);
    expect(decoded).toContain("a=b and a wrap");
    expect(decoded.split("1=3D1 stays\nso does this=\n")).toHaveLength(3);
    expect(decoded.match(/^--mixed/gm)).toHaveLength(4);
  });

  it("leaves a source without any as it is", () => {
    const raw = email(parts("mixed", text("a=\nb"), encoded(text(SCAM))));
    expect(decodeInPlace(raw)).toBe(raw);
  });

  it("drops the wrap a cut-off text ends in", () => {
    expect(decodeInPlace(email(qp("plain", "see https://evil.tk/a="))).endsWith("https://evil.tk/a")).toBe(true);
  });
});

describe("checkContent — base64 is no foreign language", () => {
  const ENGLISH = "Hi Sam,\n\nLunch on Saturday? The menu is on the door and I have booked a table for the four of us at noon.\n\nPat";
  const GERMAN = "Hallo Sam,\n\nhast du am Samstag Zeit? Ich habe für uns vier einen Tisch reserviert und freue mich sehr auf dich.\n\nPat";
  const sent = (body: string) => email(encoded(text(body)), "Pat Friend <pat@friend.example>", "Lunch");

  it("gives a harmless email in base64 the verdict it has decoded", async () => {
    expect(verdictOf(await analyzeContent(sent(ENGLISH), undefined, "AU"))).toBe("unknown");
    expect(verdictOf(await page(sent(ENGLISH)))).toBe("safe");
  });

  it("still says so where the decoded text isn't English, or something wasn't read", async () => {
    expect(verdictOf(await page(sent(GERMAN)))).toBe("unknown");
    const attachment = `Content-Type: application/pdf\nContent-Transfer-Encoding: base64\n\n${b64("%PDF ".repeat(80))}`;
    expect(verdictOf(await page(email(parts("mixed", encoded(text(ENGLISH)), attachment), "Pat Friend <pat@friend.example>", "Lunch")))).toBe("unknown");
  });

  it("tells a source that is all encoded text from any other", () => {
    expect(isEncodedText(sent(ENGLISH))).toBe(true);
    expect(isEncodedText(sent(ENGLISH).replace(/\n/g, "\r\n"))).toBe(true);
    expect(isEncodedText(email(parts("alternative", encoded(text(ENGLISH)), encoded(html(ENGLISH)))))).toBe(true);
    expect(isEncodedText(email(parts("mixed", encoded(text(ENGLISH)), encoded(text(GERMAN)))))).toBe(false);
    expect(isEncodedText(email(`\n${ENGLISH}`))).toBe(false);
  });
});
