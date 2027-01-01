// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { refang } from "@veriguard/detect/urlSanitizer";
import type { AnalyzedIdentifier, CheckResult } from "@veriguard/detect/scamDetector";
import { readableEmail, readableSite, readableText } from "@/lib/readableAddress";
import { formatVerdictEmail } from "@/lib/verdictSummary";

describe("readableSite", () => {
  it.each([
    ["https://evil.tk/login?id=1", "evil (dot) tk"],
    ["https://www.evil.com.au:8443/", "evil (dot) com (dot) au"],
    ["hxxps://evil[.]tk/login", "evil (dot) tk"],
    ["evil.tk/login", "evil (dot) tk"],
    // The site is what follows the "@", whatever stands in front of it.
    ["https://paypal.com@evil.tk/", "evil (dot) tk"],
    ["http://192.0.2.7/x", "192 (dot) 0 (dot) 2 (dot) 7"],
    ["https://xn--mnchen-3ya.de/", "münchen (dot) de"],
  ])("%s", (link, site) => expect(readableSite(link)).toBe(site));

  it.each(["https://www.=", "https://www.", "https://", "not a link", ""])("names no site for %j", (link) => {
    expect(readableSite(link)).toBe("");
  });
});

describe("readableEmail", () => {
  it("spells out every dot, on both sides", () => {
    expect(readableEmail("pay.pal.com@evil.tk")).toBe("pay (dot) pal (dot) com (at) evil (dot) tk");
  });
  it("keeps a name that stands in for an address", () => {
    expect(readableEmail("Example Pty. Ltd.")).toBe("Example Pty. Ltd.");
  });
});

describe("readableText", () => {
  it.each([
    ["Contains link: https://evil.tk/a/long/pa…", "Contains link: evil (dot) tk"],
    ["Contains link: https://www.=", "Contains link: an address we couldn't read"],
    ["Replies go to a@evil.tk, not b@bank.com.au.", "Replies go to a (at) evil (dot) tk, not b (at) bank (dot) com (dot) au."],
    ["Signed by evil[.]onmicrosoft[.]com", "Signed by evil (dot) onmicrosoft (dot) com"],
    ["Doesn't use your name (e.g. 'Dear Customer')", "Doesn't use your name (e.g. 'Dear Customer')"],
    ["Ends in .tk, costs $1.50", "Ends in .tk, costs $1.50"],
  ])("%s", (text, readable) => expect(readableText(text)).toBe(readable));

  it("can be checked again, pasted as it is", () => {
    expect(refang(readableText("a@evil.tk"))).toBe("a@evil.tk");
  });
});

describe("the verdict email", () => {
  const ident = (kind: AnalyzedIdentifier["kind"], value: string, verdict: CheckResult["verdict"], rows: [string, number, "sender" | "link" | "message"][] = []): AnalyzedIdentifier => ({
    kind,
    value,
    result: {
      verdict,
      score: 0,
      details: "",
      flags: rows.map(([text]) => text),
      signals: rows.map(([text, points, source]) => ({ text, points, source })),
    },
  });
  const reply = (...results: AnalyzedIdentifier[]) => formatVerdictEmail({ results, emailFlags: [], pixelReport: null });
  const sender = ident("email", "x@evil.tk", "likely_scam", [
    ["Pushes you to act", 20, "message"],
    ["Contains link: https://evil.tk/login", 60, "message"],
    ["...and that link looks suspicious too", 50, "message"],
    ["The name you see isn't who sent it", 40, "sender"],
    ["Doesn't use your name", 15, "message"],
  ]);
  const link = ident("url", "https://evil.tk/login", "likely_scam", [["Ends in .tk", 45, "link"]]);

  it("has no brackets, no hxxp and no live address in it", () => {
    const { text, html } = reply(sender, link);
    for (const part of [text, html]) expect(part).not.toMatch(/\[\.\]|\[@\]|hxxp|evil\.tk|https?:\/\//);
    expect(text).toContain("Goes to: evil (dot) tk");
    expect(text).toContain("Real address: x (at) evil (dot) tk");
  });

  it("gives the three reasons that counted most, the sender's first", () => {
    const { text } = reply(sender, link);
    const why = text.slice(text.indexOf("WHY WE THINK SO"), text.indexOf("TECHNICAL DETAILS"));
    expect(why.match(/• .*/g)).toEqual(["• The name you see isn't who sent it", "• About the link: Ends in .tk", "• Pushes you to act"]);
    // The details have every row.
    for (const row of ["+60  Contains link", "+50  ...and that link", "+15  Doesn't use your name"]) expect(text).toContain(row);
  });

  it("adds up to the score, with the row that says where it stops", () => {
    const { text } = reply(sender, link);
    const points = [...text.matchAll(/^\s+([+-]\d+)\s{2}/gm)].map((m) => Number(m[1]));
    expect(points.reduce((a, b) => a + b, 0)).toBe(100);
    expect(text).toContain("Risk score: 100 out of 100");
  });

  it("counts harmless links in one line, and half a link not at all", () => {
    const fine = ident("url", "https://fine.example/a", "safe");
    const half = ident("url", "https://www.=", "safe");
    const { text, html } = reply(sender, link, fine, fine, half);
    for (const part of [text, html]) expect(part).toContain("We also checked 2 other links and found nothing wrong.");
    expect(text).not.toContain("fine (dot) example");
    expect(reply(sender, link, half).text).not.toContain("found nothing wrong");
    expect(reply(fine).text).toContain("We checked 1 link and found nothing wrong.");
  });

  it("doesn't say that it thinks so where it found nothing certain", () => {
    const { text } = reply(ident("url", "https://a.example/", "safe", [["Contains a small thing", 5, "link"]]));
    expect(text).toContain("WHAT WE NOTICED");
    expect(text).not.toContain("WHY WE THINK SO");
  });
});
