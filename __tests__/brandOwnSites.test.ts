// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkUrl } from "@veriguard/detect/scamDetector";
import { registrableDomain } from "@veriguard/detect/publicSuffix";
import { resolveRegionPack, supportedRegions } from "@veriguard/detect/regions";
import { BRAND_OWN_SITES } from "@veriguard/detect/regions/brandOwnSites";

// A company's own site can carry more than its brand: lloydsbank.com. The brand
// rules read the extra word as a squat and scored each of these 45 / likely_scam.

const accused = (r: { flags: string[] }) => r.flags.some((f) => /^Uses the name .* that isn't theirs|^One letter away from/.test(f));
const SITES = [...BRAND_OWN_SITES];

describe("companies' own sites", () => {
  it.each(supportedRegions().map((code) => [code]))("%s: accuses none of them", (code) => {
    for (const site of SITES) {
      for (const url of [`https://${site}/`, `https://www.${site}/help`]) {
        const r = checkUrl(url, undefined, code);
        expect(accused(r), url).toBe(false);
        expect(r.score, url).toBeLessThan(20);
      }
    }
  });

  it("lists only registrable domains that a brand rule would otherwise accuse", () => {
    // An entry no rule touches is dead weight that reads as protection.
    const brands = supportedRegions().flatMap((c) => {
      const { substring, word } = resolveRegionPack(c).typosquatBrands;
      return [...substring, ...word];
    });
    for (const site of SITES) {
      expect(registrableDomain(site), site).toBe(site);
      expect(brands.some((b) => site.includes(b)), site).toBe(true);
    }
  });

  it("never lists a domain where the public can host pages", () => {
    const hosting = supportedRegions().flatMap((c) => resolveRegionPack(c).suspiciousHosting);
    for (const site of [...hosting, "amazonaws.com"]) expect(BRAND_OWN_SITES.has(site), site).toBe(false);
  });

  it("doesn't say that Amazon's cloud service isn't Amazon's", () => {
    const rowsOf = (host: string) => checkUrl(`https://${host}/a.html`, undefined, "AU");
    for (const host of ["files.s3.amazonaws.com", "files.s3.ap-southeast-2.amazonaws.com", "files.s3.cn-north-1.amazonaws.com.cn"]) {
      const r = rowsOf(host);
      expect(accused(r), host).toBe(false);
      // The wording alone differs: the points are the brand rule's.
      const rows = (r.signals ?? []).filter((s) => s.text.startsWith("On Amazon's cloud service"));
      expect(rows.map((s) => s.points), host).toEqual([45]);
    }
    for (const host of ["amazon-login.s3.amazonaws.com", "amazonaws.com.evil.example", "myamazonaws.com"]) {
      expect(accused(rowsOf(host)), host).toBe(true);
    }
  });

  it.each([
    ["GB", "lloydsbank.com.secure-login.top"],
    ["GB", "lloydsbank-secure.com"],
    ["GB", "secure-lloydsbank.com"],
    ["GB", "lloydsbank.co"],
    ["GB", "starlingbank.support"],
    ["GB", "tescobank.net"],
    ["US", "verizonwireless.com-billing.top"],
    ["US", "zellepay.net"],
    ["US", "ezpassny.com"],
    ["US", "e-zpassny.com-pay.top"],
    ["AU", "westpacgroup.com"],
  ])("%s: still accuses %s", (region, host) => {
    const r = checkUrl(`https://${host}/`, undefined, region);
    expect(accused(r)).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it("still scores everything else about a listed site", () => {
    const blocklist = { has: (h: string) => h === "www.lloydsbank.com" };
    expect(checkUrl("https://www.lloydsbank.com/", blocklist, "GB").verdict).toBe("likely_scam");
  });
});

describe("genuine messages linking to one", () => {
  it.each([
    ["GB", "Lloyds Bank: your statement is ready. View it at https://www.lloydsbank.com/statements"],
    ["GB", "Starling: new payee added. See https://www.starlingbank.com/help"],
    ["GB", "Tesco: Christmas colleagues wanted. Apply at https://www.tesco-careers.com"],
    ["GB", "Royal Mail is hiring Christmas mail sorters. Apply at https://jobs.royalmailgroup.com"],
    ["GB", "Lloyds Bank: your statement is ready at www.lloydsbank.com."],
    ["US", "Verizon: your bill is ready at https://www.verizonwireless.com/mybill"],
    ["AU", "Westpac: read our annual report at https://www.westpacgroup.com.au/report"],
  ])("%s: %s", (region, text) => {
    expect(checkSms(text, undefined, region).score).toBeLessThan(20);
  });

  it.each([
    ["GB", "Lloyds Bank: your statement is ready. View it at https://lloydsbank-statements.com"],
    ["GB", "Tesco: your order is ready. View https://www.tescobank.com or https://tesco-view.top"],
    // One company's site does not vouch for another's name.
    ["GB", "Argos: your order is ready at https://www.tescobank.com/orders"],
  ])("does not excuse a squat or a mismatch — %s: %s", (region, text) => {
    expect(checkSms(text, undefined, region).verdict).not.toBe("safe");
  });
});

describe("chase inside purchase", () => {
  it.each(["purchasealerts.com", "purchase-orders.com", "steeplechase.org"])("does not accuse %s", (host) => {
    expect(accused(checkUrl(`https://${host}/`, undefined, "US"))).toBe(false);
  });
  it.each(["chase-purchase.com", "purchase-chase.com", "securechaseonline.top"])("still accuses %s", (host) => {
    expect(accused(checkUrl(`https://${host}/`, undefined, "US"))).toBe(true);
  });
});
