// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms, checkUrl, mentionsAsSpeaker } from "@veriguard/detect/scamDetector";
import { inferTargetRegion } from "@/lib/targetRegion";

// Coverage for two 2026-12-13 roadmap gaps: #586 (AU cloned storefronts) and
// #587 (US CISA impersonation).
//
// Where the shipped behaviour differs from the filing:
// - #587 proposed the bare word "cisa" and rated its false-positive risk low.
//   CISA is also ISACA's auditor certification, and the bare word moved genuine
//   exam and renewal notices from safe 15 to suspicious 40. It is
//   matched only where the message presents the agency as the speaker.
// - #586 proposed substring matching for every spelling. "Lorna Jane" is also a
//   personal name, so "lornajane" and "netaporter" match as whole label words.

const brandFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Says it's from a well-known company"));
const agencyFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Says it's from a government agency"));
const squatFlag = (flags: string[], brand: string) =>
  flags.find((f) => f.startsWith(`Uses the name "${brand}" in a web address`));

describe("#586 AU — cloned retail storefronts", () => {
  it.each([
    // Probed 2026-12-22 against main: 10, 0 and 0, all safe. The .shop host
    // already scored 50 from its ending and wording, with no brand named.
    ["https://lornajane-secure-login.com/", "lornajane"],
    ["https://lornajane-giveaway.com/", "lornajane"],
    ["https://netaporter-sale.com/", "netaporter"],
    ["https://net-a-porter-outlet.shop/", "net-a-porter"],
  ])("flags %s as impersonating %s", (url, brand) => {
    const r = checkUrl(url, undefined, "AU");
    expect(squatFlag(r.flags, brand)).toBeTruthy();
    expect(r.verdict).toBe("likely_scam");
  });

  it("scores a NET-A-PORTER squat once, whichever spelling it uses", () => {
    for (const host of ["net-a-porter-outlet.shop", "netaporter-sale.com"]) {
      const { flags } = checkUrl(`https://${host}/`, undefined, "AU");
      expect(flags.filter((f) => f.includes("in a web address that isn't theirs"))).toHaveLength(1);
    }
  });

  it.each([
    "https://www.lornajane.com.au/",
    "https://www.lornajane.com/",
    "https://www.lornajane.co.nz/",
    "https://www.net-a-porter.com/en-au/",
  ])("leaves the retailer's own site %s safe", (url) => {
    const r = checkUrl(url, undefined, "AU");
    expect(r.verdict).toBe("safe");
    expect(r.flags.some((f) => f.includes("in a web address that isn't theirs"))).toBe(false);
  });

  it.each([
    "https://lornajanephotography.com/",
    "https://lornajanesmith.com/",
    "https://planetaporter.com/",
  ])("does not accuse an unrelated site that contains the name: %s", (url) => {
    // As substrings these scored likely_scam 45.
    expect(checkUrl(url, undefined, "AU").verdict).toBe("safe");
  });

  it("does not widen the domain-ending exemption", () => {
    // Exempting .com.my for one retailer would clear these for every brand.
    for (const host of ["commbank.com.my", "auspost.com.my"]) {
      expect(checkUrl(`https://${host}/`, undefined, "AU").verdict).toBe("likely_scam");
    }
  });

  it.each([
    ["Lorna Jane: your refund is on hold. Verify your card now at https://lornajane-refund.top/x"],
    ["NET-A-PORTER: claim your refund now at https://netaporter-refund.shop/x"],
    ["Net a Porter: claim your refund now at https://bit.ly/x"],
  ])("flags the refund lure: %s", (text) => {
    // Probed 2026-12-22 against main: 15 and 27, with no brand signal.
    const r = checkSms(text, undefined, "AU");
    expect(brandFlag(r.flags)).toBeTruthy();
    expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    "Lorna Jane: your order has shipped. Track it in the Lorna Jane app.",
    "NET-A-PORTER: your order is out for delivery. https://www.net-a-porter.com/en-au/account",
    // The other spelling of the name, on the retailer's own hyphenated site.
    "Netaporter: your order has shipped. Track it at https://www.net-a-porter.com/en-au/account",
    "Lorna Jane is coming to dinner Friday, please call me when you can",
  ])("leaves an ordinary message safe: %s", (text) => {
    expect(checkSms(text, undefined, "AU").verdict).toBe("safe");
  });
});

describe("a hyphen does not make a squat the brand's own site", () => {
  it("keeps amaz-on.com flagged when the message names Amazon", () => {
    const r = checkSms("Amazon: your order has shipped. Track it at https://amaz-on.com/orders", undefined, "AU");
    expect(brandFlag(r.flags)).toBeTruthy();
  });
});

describe("#587 US — CISA impersonation", () => {
  it.each([
    "This is Agent Smith from CISA. There is a cybercrime investigation involving your identity. To resolve this you must purchase gift cards and provide the codes immediately.",
    "CISA ALERT: Your identity has been used in a federal cybercrime case. To avoid prosecution you must send payment via gift cards immediately or your case will be escalated.",
    "I am Officer Lee with CISA. Your identity is under investigation. Buy gift cards immediately.",
    "This is the Cybersecurity and Infrastructure Security Agency. Pay in gift cards immediately or you will be arrested.",
    "This is the Cybersecurity & Infrastructure Security Agency. Pay in gift cards immediately or you will be arrested.",
    "Hello, this is Agent Smith from CISA and you must buy gift cards immediately or be arrested",
    "Hi, this is John, I'm from CISA and you need to buy gift cards immediately or be arrested",
    "This is John Smith from CISA. Buy gift cards immediately or you will be arrested",
    "I am calling on behalf of CISA. Buy gift cards immediately or you will be arrested",
    "Someone from CISA called me and said I have to buy gift cards immediately or I will be arrested",
    "CISA called me. They want gift cards immediately or I will be arrested.",
    "I got a call from CISA saying I need to pay with gift cards immediately or be arrested",
  ])("flags the gift-card script: %s", (text) => {
    // Probed 2026-12-22 against main: the first, second and fourth scored
    // suspicious 37 on SMS, with no agency signal.
    for (const r of [checkSms(text, undefined, "US"), checkEmail(text, undefined, "US")]) {
      expect(agencyFlag(r.flags)).toBeTruthy();
      expect(r.verdict).toBe("likely_scam");
    }
  });

  it("lifts the crypto variant out of safe", () => {
    // Probed 2026-12-22 against main: safe 15.
    const r = checkSms(
      "This is CISA. We detected suspicious activity linked to your SSN. Resolve this now by sending cryptocurrency to the address provided, or legal action will follow.",
      undefined,
      "US",
    );
    expect(agencyFlag(r.flags)).toBeTruthy();
    expect(r.verdict).toBe("suspicious");
  });

  it.each([
    "ISACA: your CISA certification renewal is due by Dec 31. Pay your maintenance fee at https://www.isaca.org/renew",
    "Your CISA exam is confirmed for Jan 12 at 9am. Bring ID. Reschedule at https://www.isaca.org/exam",
    "Get your results from CISA exam here: https://www.isaca.org/results",
    "Candidates with CISA, CISSP or CISM preferred. Apply at https://www.seek.com.au/job/1",
    "ISACA: boost your career with CISA. Register now https://www.isaca.org/cisa",
    "Good luck from CISA, CISM and CRISC study group https://www.isaca.org/g",
    "Your results from CISA. Passed! See https://www.isaca.org/results",
    "Hi, this is CISA exam week! Join the review session https://www.isaca.org/review",
    "Someone from CISA study group will present, details at https://www.isaca.org/g",
    "This is a certificate from CISA. View it at https://www.isaca.org/me",
    "Your CISA notice of exam registration is ready: https://www.isaca.org/me",
    "Read the tips from cisa.gov before Friday https://www.example.com/tips",
    "Voce precisa alertar: o banco https://example.com/x",
    "ISACA: with CISA certification you can earn more. Register now https://www.isaca.org/cisa",
  ])("does not read the auditor certification as the agency: %s", (text) => {
    for (const r of [checkSms(text, undefined, "US"), checkEmail(text, undefined, "US")]) {
      expect(agencyFlag(r.flags)).toBeUndefined();
      expect(r.verdict).not.toBe("likely_scam");
      expect(r.verdict).not.toBe("suspicious");
    }
  });

  it("costs linear time on near-misses of the speaker pattern", () => {
    // Ratio, not duration: 4x the input is ~4x the work, ~16x if quadratic.
    const ms = (unit: string, n: number) => {
      const text = unit.repeat(Math.ceil(n / unit.length));
      const runs = [0, 1, 2].map(() => {
        const t0 = performance.now();
        mentionsAsSpeaker(text, "cisa");
        return performance.now() - t0;
      });
      return Math.min(...runs);
    };
    for (const unit of ["agent ", "agent a b c from the ", "agent" + " ".repeat(40), "cisa ", "i am from the ", "this is a b c "]) {
      const large = ms(unit, 200_000);
      if (large < 5) continue;
      expect(large / Math.max(ms(unit, 50_000), 0.05), unit).toBeLessThan(10);
    }
  });

  it("does not guess the US as the target from the certification", () => {
    expect(inferTargetRegion("Your CISA exam is confirmed for Jan 12").region).toBe("");
    expect(inferTargetRegion("NET-A-PORTER: your order has shipped").region).toBe("");
  });

  it("leaves a genuine advisory linking to cisa.gov safe", () => {
    // The heading matches, so it is the official link that keeps this safe.
    const alert = (url: string) =>
      checkSms(`CISA Alert: new advisory AA26-101A is available at ${url}`, undefined, "US");
    expect(alert("https://www.cisa.gov/news-events").verdict).toBe("safe");
    expect(agencyFlag(alert("https://example.com/news").flags)).toBeTruthy();
  });
});
