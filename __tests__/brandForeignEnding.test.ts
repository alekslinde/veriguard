// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkUrl } from "@veriguard/detect/scamDetector";
import { publicSuffix, registrableDomain, registrableLabel } from "@veriguard/detect/publicSuffix";
import { resolveRegionPack, supportedRegions } from "@veriguard/detect/regions";

// A brand's exact name on another country's ending (#599). The ownership
// exemption let commbank.co.nz through as if it were CommBank's own site.
//
// The host names here are test inputs. None is claimed to be malicious.

const note = (r: { signals?: { text: string; points: number }[] }) =>
  (r.signals ?? []).filter((s) => /^Uses the name ".+" with another country's ending/.test(s.text));
const accused = (r: { flags: string[] }) => r.flags.some((f) => f.includes("in a web address that isn't theirs"));

describe("a brand's exact name on another country's ending", () => {
  it.each([
    "commbank.co.nz", "auspost.co.nz", "commbank.org.nz", "commbank.co.uk", "commbank.org.uk",
    "commbank.com.sg", "commbank.com.ng", "commbank.co.za",
    // From the word-matched list.
    "hcf.co.uk",
  ])("notes %s without accusing it", (host) => {
    // Probed 2026-12-22 against main: /login scored safe 10, with no brand named.
    const plain = checkUrl(`https://${host}/`, undefined, "AU");
    expect(note(plain).map((s) => s.points)).toEqual([15]);
    expect(accused(plain)).toBe(false);
    expect(plain.verdict).toBe("safe");

    const login = checkUrl(`https://${host}/login`, undefined, "AU");
    expect(note(login)).toHaveLength(1);
    expect(login.verdict).toBe("suspicious");
  });

  it.each(["commbank.com.my", "commbank-secure-login.co.nz", "commbank.gov.co"])(
    "still calls %s a likely scam, with one brand row",
    (host) => {
      const r = checkUrl(`https://${host}/login`, undefined, "AU");
      expect(accused(r)).toBe(true);
      expect(note(r)).toHaveLength(0);
      expect(r.verdict).toBe("likely_scam");
    },
  );

  it.each([
    // The brand's own country, and single-label endings, as before.
    ["AU", "commbank.com.au"], ["AU", "netbank.com.au"], ["AU", "commbank.com"],
    ["GB", "barclays.co.uk"], ["IE", "bankofireland.co.uk"],
    // Listed in the packs of both countries.
    ["AU", "westpac.co.nz"], ["NZ", "westpac.com.au"], ["AU", "anz.co.nz"],
    // Global brands register everywhere.
    ["AU", "paypal.com.br"], ["AU", "amazon.co.za"], ["AU", "netflix.co.uk"],
    // Confirmed foreign sites.
    ["AU", "jbhifi.co.nz"], ["AU", "www.ebay.co.uk"], ["AU", "deliveroo.co.uk"],
    ["US", "www.costco.com.au"], ["US", "chase.co.uk"], ["IE", "harveynorman.com.my"],
    // A registry that vets who may register.
    ["AU", "medicare.gov.uk"],
  ])("says nothing about %s: %s", (region, host) => {
    const r = checkUrl(`https://${host}/`, undefined, region);
    expect(note(r)).toHaveLength(0);
    expect(accused(r)).toBe(false);
  });

  it("exempts the one confirmed domain, not its ending or its name", () => {
    // .com.my is on no pack, so the exemption for one shop must not spread.
    expect(accused(checkUrl("https://ulsterbank.com.my/", undefined, "IE"))).toBe(true);
    expect(accused(checkUrl("https://harveynorman-sale.com.my/", undefined, "IE"))).toBe(true);
    expect(accused(checkUrl("https://harveynorman.com.my.evil.top/", undefined, "IE"))).toBe(true);
  });
});

describe("brandForeignSites as pack data", () => {
  it.each(supportedRegions().map((code) => [code]))("%s: every entry can take effect", (code) => {
    const pack = resolveRegionPack(code);
    const brands = [...pack.typosquatBrands.substring, ...pack.typosquatBrands.word];
    for (const site of pack.brandForeignSites) {
      expect(registrableDomain(site), site).toBe(site);
      expect(brands, `${site} names no brand this pack lists`).toContain(registrableLabel(site));
      expect(pack.brandSuffixes, `${site} is already exempt here`).not.toContain(publicSuffix(site));
    }
  });
});
