// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { analyseEmailSource, listedResults } from "@/lib/emailSource";
import { analyzeContent } from "@veriguard/detect/scamDetector";

// The forwarder's own wrapper — must never be what we report.
const FORWARDER = "victim@gmail.com";

const GMAIL_FORWARD = [
  `From: ${FORWARDER}`,
  "Subject: Fwd: refund",
  "",
  "is this real?",
  "",
  "---------- Forwarded message ---------",
  "From: ATO <refunds@ato-refund.xyz>",
  "Reply-To: get@payme.cc",
  "Disposition-Notification-To: spy@ato-refund.xyz",
  "Subject: refund",
  "",
  '<img src="https://t.ato-refund.xyz/pixel?r=you%40x.com" width="1" height="1">',
].join("\n");

describe("analyseEmailSource", () => {
  it("unwraps a forwarded email and analyses the ORIGINAL sender, not the forwarder", () => {
    const a = analyseEmailSource(GMAIL_FORWARD);
    expect(a.source).toBe("inline");
    expect(a.headers.fromAddress).toBe("refunds@ato-refund.xyz");
    expect(a.headers.replyTo).toBe("get@payme.cc");
    expect(a.headers.fromAddress).not.toBe(FORWARDER);
    // Identity flags reference the original sender split.
    expect(a.identityFlags.length).toBeGreaterThan(0);
    // Tracking from the quoted body + header survives the unwrap.
    const kinds = a.tracking.findings.map((f) => f.kind);
    expect(kinds).toContain("pixel");
    expect(kinds).toContain("read-receipt");
  });

  it("treats a bare (non-forwarded) email as the original", () => {
    const a = analyseEmailSource("From: scammer@bad.tk\nReply-To: scammer@bad.tk\n\nhi");
    expect(a.source).toBe("toplevel");
    expect(a.headers.fromAddress).toBe("scammer@bad.tk");
  });

  it("returns empty identity flags when there's no From address", () => {
    const a = analyseEmailSource("just some pasted text, not an email");
    expect(a.headers.fromAddress).toBe("");
    expect(a.identityFlags).toEqual([]);
  });
});

describe("listedResults", () => {
  const listed = async (text: string) =>
    listedResults(analyseEmailSource(text), await analyzeContent(text, undefined, "AU")).filter((r) => r.kind !== "url").map((r) => [r.kind, r.value]);
  const QUOTE = "From: Sam Example <sam@example.com>\nSent: Tuesday\nTo: Refund Team <refund@evil.example>\nSubject: Refund\n\nWho is this?";

  it("keeps the sender the server scored, where the page names the same one", async () => {
    for (const text of [
      "From: Refund Team <refund@evil.example>\nSubject: Refund\n\nPay now",
      `From: Refund Team <refund@evil.example>\nTo: sam@example.com\nSubject: Re: Refund\n\nPay now\n\n${QUOTE}`,
      // Not an email, so the page names nobody.
      "Subject to a fee of $5\nDate: today\nWrite to refund@evil.example",
    ])
      expect(await listed(text)).toEqual([["email", "refund@evil.example"]]);
  });

  it("gives no verdict on a sender the server didn't score", async () => {
    expect(await listed(GMAIL_FORWARD)).toEqual([["message", FORWARDER]]);
    // The first address in this one is the reader's own.
    expect(await listed(`Pay at https://refund.example/pay\n\n${QUOTE}`)).toEqual([["message", "sam@example.com"]]);
  });
});
