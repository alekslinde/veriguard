// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkTexts } from "@/lib/checkContent";
import { analyseEmailSource, readingsOf } from "@/lib/emailSource";
import { buildReportHash, parseReportHash, shorten } from "@/lib/reportDraft";
import { draftReport, reportableLink, reportContent } from "@/lib/reportContent";
import { guardSubmission } from "@/lib/submissionGuard";
import { formatVerdictEmail } from "@/lib/verdictSummary";

const LINK = "https://files.evil.tk/f9bdb4.html";
const ORIGINAL = [
  'From: "Amazon Customer Service" <noreplay@rates.example>',
  "Reply-To: claims@other.example",
  "To: Sam Example <sam@example.com>",
  "Date: Thu, 1 Jan 2026 10:00:00 +0000",
  "Subject: Action required",
  "Authentication-Results: mx.example; spf=pass smtp.mailfrom=rates.example; dkim=none; dmarc=fail",
  "Content-Type: text/html; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  '<img src=3D"https://logos.example/logo.png"><p>Dear Customer,</p><p>Your Amazon account is on hold. Call 0412 345 678 or write =',
  `to sam@example.com.</p><a href=3D"${LINK}?email=3Dsam@example.com">Verify now</a>`,
].join("\n");
const FORWARD = [
  "From: Pat Friend <pat@friend.example>",
  "Subject: Fwd: Action required",
  'Content-Type: multipart/mixed; boundary="b"',
  "",
  "--b",
  "Content-Type: text/plain",
  "",
  "Is this real? Pat Friend, 5 Example Street",
  "--b",
  "Content-Type: message/rfc822",
  "",
  ORIGINAL,
  "--b--",
].join("\n");

async function replyTo(raw: string) {
  const email = analyseEmailSource(raw, { forwarded: true });
  const { results } = await checkTexts(readingsOf(email), undefined, "AU");
  return formatVerdictEmail({
    results,
    emailFlags: email.identityFlags,
    pixelReport: null,
    siteUrl: "https://veriguard.test",
    report: draftReport(email, results),
  });
}
const buttonOf = (html: string) => new URL(html.match(/<a href="([^"]+\/report[^"]*)"/)![1].replace(/&amp;/g, "&"));

describe("the report button of a forwarded email", () => {
  it("opens a report that is filled in", async () => {
    const draft = parseReportHash(buttonOf((await replyTo(FORWARD)).html).hash);
    expect(draft).toMatchObject({
      type: "email",
      scamUrl: LINK,
      scamEmail: "noreplay@rates.example",
      scamReplyTo: "claims@other.example",
      source: "email",
      checks: { spf: "pass", dkim: "none", dmarc: "fail" },
    });
    expect(draft.content).toContain("Amazon Customer Service");
    expect(draft.content).toContain("Subject: Action required");
    expect(draft.content).toContain("Link: https://files.evil.tk");
    expect(draft.content).toMatch(/Dear Customer,\s+Your Amazon account is on hold/);
  });

  it("holds nothing about the people it was sent to", async () => {
    const { html, text } = await replyTo(FORWARD);
    const link = decodeURIComponent(buttonOf(html).href);
    expect(link).not.toMatch(/sam@|Sam|pat@|Pat Friend|Example Street|0412|2026/);
    expect(text).not.toMatch(/sam@|pat@|Pat Friend/);
  });

  it("sends the server nothing when it is opened", async () => {
    const { html, text } = await replyTo(FORWARD);
    expect(buttonOf(html).search).toBe("");
    const printed = new URL(text.match(/https:\/\/veriguard\.test\/report\S*/)![0]);
    expect(printed.search).toBe("");
    // The link the plain text prints is for reading, so it has the addresses alone.
    expect(parseReportHash(printed.hash)).toMatchObject({ scamUrl: LINK, scamEmail: "noreplay@rates.example" });
    expect(parseReportHash(printed.hash).content).toBeUndefined();
  });

  it("makes a report that needs no review by hand, submitted as it is", async () => {
    const draft = parseReportHash(buttonOf((await replyTo(FORWARD)).html).hash);
    const guard = (content: string) =>
      guardSubmission({
        type: "email",
        content,
        description: "",
        hp: "",
        loadedAt: Date.now() - 60_000,
        loadedAtVerified: true,
        ip: `draft-${content.length}`,
        userAgent: "Mozilla/5.0",
        contentLength: content.length,
        accused: [{ kind: "url", value: draft.scamUrl! }, { kind: "email", value: draft.scamEmail! }],
        substantiationText: content,
      });
    expect(guard(draft.content!)).toEqual({ verdict: "accept", reason: "ok" });
    // The line with the site is what does it: links are taken out of the text.
    expect(guard(draft.content!.replace(/^Link: .*$/m, "")).reason).toBe("identifier_not_substantiated");
  });
});

describe("draftReport", () => {
  const url = (value: string, verdict: "safe" | "likely_scam") => ({ kind: "url" as const, value, result: { verdict, score: 0, flags: [], details: "" } });

  it("reports the worst link, and not the logo that came first", () => {
    const results = [url("https://www.=", "safe"), url("https://brand.example/logo.png", "safe"), url("https://evil.tk/login", "likely_scam")];
    expect(draftReport(analyseEmailSource(ORIGINAL), results).scamUrl).toBe("https://evil.tk/login");
  });

  it("is about the link where the email names no sender", () => {
    const draft = draftReport(analyseEmailSource("Pay at https://evil.tk/login", { forwarded: true }), [url("https://evil.tk/login", "likely_scam")]);
    expect(draft).toMatchObject({ type: "url", scamUrl: "https://evil.tk/login" });
  });
});

describe("reportableLink", () => {
  it.each([
    ["a plain link", "https://evil.tk/a?id=1", "https://evil.tk/a?id=1"],
    ["one without a scheme", "evil.tk/a", "https://evil.tk/a"],
    ["one with the reader's address", "https://evil.tk/a?e=sam@example.com", "https://evil.tk/a"],
    ["one with it in the path", "https://evil.tk/u/sam@example.com", "https://evil.tk/"],
    ["a long one", `https://evil.tk/a?x=${"y".repeat(400)}`, "https://evil.tk/a"],
    ["no link", "https://", ""],
  ])("%s", (_, link, reported) => expect(reportableLink(link)).toBe(reported));
});

describe("reportContent", () => {
  it("keeps the first words of a text that has no headers", () => {
    expect(reportContent("Your parcel is held.\n\nPay now", "")).toBe("Your parcel is held.\n\nPay now");
  });
});

describe("the link's text", () => {
  it("is cut where a mail program might cut the link", () => {
    for (const text of ["word ".repeat(2000), "请验证您的帐户".repeat(300), "🚨".repeat(2000), "line\n".repeat(900)]) {
      const cut = shorten(text);
      expect(cut.endsWith("… [shortened]")).toBe(true);
      expect(text.startsWith(cut.replace("… [shortened]", ""))).toBe(true);
      expect(buildReportHash({ content: text }).length).toBeLessThan(1400);
      expect(parseReportHash(buildReportHash({ content: text })).content).toBe(cut);
    }
  });

  it("is whole when it fits", () => {
    expect(shorten("Dear Customer,\n\nVerify now & win 100%")).toBe("Dear Customer,\n\nVerify now & win 100%");
  });
});

describe("parseReportHash", () => {
  it("leaves out what we could not have written", () => {
    const crafted = new URLSearchParams({ type: "<b>", content: "x".repeat(2001), spf: "<script>", dkim: "pass", dkimDomain: "a b", source: "me" });
    expect(parseReportHash(`#${crafted}`)).toEqual({ checks: { spf: "", dkim: "pass", dkimDomain: "", dmarc: "" } });
    expect(parseReportHash("")).toEqual({});
    expect(parseReportHash("#some-heading")).toEqual({});
  });
});
