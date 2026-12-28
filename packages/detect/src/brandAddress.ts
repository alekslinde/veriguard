// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whose name a web address carries, and whether it is theirs to carry.
//
// `barclays.co.uk` is Barclays. `barclays-secure.co.uk` and `barclays.gov.co` are
// somebody else. Every rule about a brand in a link asks this, so it is answered
// once, here.

import { isNationalCommercialSuffix, publicSuffix, registrableDomain, registrableLabel } from "./publicSuffix";
import { resolveRegionPack, supportedRegions, type RegionPack } from "./regions";
import { BASE_SIGNALS } from "./regions/base";
import { BRAND_OWN_SITES, SQUAT_SPELLINGS } from "./regions/brandOwnSites";

/**
 * The multi-label suffixes on which a covered region's brands register: `co.uk`,
 * `com.au`, `co.nz`, `com.sg`.
 *
 * The union across packs, because brands are not confined to one country:
 * `bankofireland.co.uk` is genuine, and `paypal` is in all six full packs. What
 * the union leaves out is what it exists for, an open foreign namespace such as
 * `.gov.co` or `.co.io`, where a brand's name on the label points to a squat.
 *
 * Computed once. The packs never change, so it cannot go stale.
 */
const BRAND_SUFFIXES: ReadonlySet<string> = new Set(
  supportedRegions().flatMap((code) => resolveRegionPack(code).brandSuffixes),
);

/** Suffixes whose registry vets who may register, in any pack. */
const VETTED_SUFFIXES: ReadonlySet<string> = new Set(
  supportedRegions().flatMap((code) =>
    resolveRegionPack(code).trustedHostSuffixes.map((s) => s.replace(/^\./, "")),
  ),
);

/**
 * For each brand, the suffixes of the packs that list it: where it trades, as
 * far as the packs know. "commbank" maps to Australia's endings only.
 */
const BRAND_HOME_SUFFIXES: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const homes = new Map<string, Set<string>>();
  for (const code of supportedRegions()) {
    const { typosquatBrands, brandSuffixes } = resolveRegionPack(code);
    for (const brand of [...typosquatBrands.substring, ...typosquatBrands.word]) {
      const home = homes.get(brand) ?? new Set<string>();
      for (const suffix of brandSuffixes) home.add(suffix);
      homes.set(brand, home);
    }
  }
  return homes;
})();

/**
 * The brands every pack inherits.
 *
 * Read from BASE_SIGNALS because a resolved pack can't say: by then the two
 * layers are one list.
 */
const GLOBAL_BRANDS: ReadonlySet<string> = new Set(BASE_SIGNALS.typosquatBrands);

/** What a copy adds to a company's name: "paypal-secure-login.com". A bank's "securities" are its own. */
export const LURE_IN_NAME =
  /log-?in|sign-?in|verif|secur(?!ities)|confirm|validat|unlock|updat|refund|rebate|claim|billing|payment(?!s|ech)|redeliver|suspend/;

/** What Anzac sites and streets are called. ANZ's own words, as in "anzaccards", are not here. */
const ANZAC =
  /anzac(?![a-z])|anzacs?(?=appeal|ave|biscuit|bridge|cent(?:enary|re)|cottage|cove|dawn|day|field|gallipoli|health|hill|history|hotel|house|legend|march|memorial|museum|parade|park|portal|reserve|ride|road|spirit|square|station|street|terrace|tour|trek|walk|weekend)/g;

/**
 * Words with a bank's name in them: purchasealerts.com scored 45 as a Chase
 * squat, and anzacday.org.au as an ANZ one. A second "chase" or "anz" in the
 * host still counts.
 */
export function withoutLookalikeWords(host: string): string {
  const rest = host.replace(/(?:pur|steeple)chase/g, "");
  return LURE_IN_NAME.test(host) ? rest : rest.replace(ANZAC, "");
}

/** On one of the region's known-genuine domains, or a subdomain of one. */
export const onLegitDomain = (hostname: string, pack: Pick<RegionPack, "legitDomains">): boolean =>
  pack.legitDomains.some((d) => hostname === d || hostname.endsWith("." + d));

/** What an address says about the brands in it. */
export interface BrandAddress {
  /** The name somebody registered: "barclays-secure" in www.barclays-secure.co.uk. */
  label: string;
  /** `label` in words, so that "agl" is found in "agl-billing" and not in "eagleshop". */
  labelWords: readonly string[];
  /** Whether the brand's name is the whole label, on an ending where that makes it the brand's own site. */
  owns(brand: string): boolean;
  /** The ending, when `brand` owns this address in a country no pack lists it in. */
  foreignEndingFor(brand: string): string | undefined;
}

/**
 * Read the brands in an address, or undefined where a brand's name is no sign of
 * a copy:
 *
 *  - a suffix whose registry vets who may register (`.gov.au`, `.nhs.uk`).
 *    `.co.uk` and `.org.uk` are not among them. Anyone can buy those, so scammers do.
 *  - a site the region lists, or one of a brand's other sites.
 *
 * The label comes from the Public Suffix List. A hand-kept set of two-part endings
 * read the label of "barclays.com.sg" as "com", and scored a real bank's own site 55.
 */
export function readBrandAddress(hostname: string, pack: RegionPack): BrandAddress | undefined {
  const domain = registrableDomain(hostname);
  if (
    pack.trustedHostSuffixes.some((s) => hostname.endsWith(s))
    || onLegitDomain(hostname, pack)
    || BRAND_OWN_SITES.has(domain)
  ) return undefined;

  const label = registrableLabel(hostname);
  const suffix = publicSuffix(hostname);

  // A single-label ending (`.com`, `.de`, `.tv`) counts by default: brands register
  // there worldwide, and no list could name them all. Limiting it to the packs' own
  // endings flagged 216 of 216 real sites in a sweep. A multi-label ending is a
  // country's namespace, where it matters which: `barclays.gov.co` is a squat in
  // Colombia's government namespace, which is sold openly.
  const onBrandSuffix = !suffix.includes(".") || BRAND_SUFFIXES.has(suffix);
  const knownForeignSite = pack.brandForeignSites.includes(domain);

  // A global brand trades in countries no pack covers, so `paypal.com.br` and
  // `amazon.co.za` were flagged: 96 such flags over six brands. The suffix list's
  // own data says which national endings are commercial.
  //
  // An "or", not a replacement. `amazon.org.uk` and `paypal.me.uk` are outside the
  // commercial set and genuine by the packs' endings.
  const owns = (brand: string): boolean =>
    label === brand
    && !SQUAT_SPELLINGS.has(brand)
    && (onBrandSuffix || knownForeignSite
      || (GLOBAL_BRANDS.has(brand) && isNationalCommercialSuffix(suffix)));

  return {
    label,
    labelWords: label.split(/[^a-z0-9]+/i).filter(Boolean),
    owns,
    foreignEndingFor: (brand) =>
      suffix.includes(".") && owns(brand)
      && !knownForeignSite && !GLOBAL_BRANDS.has(brand)
      && !VETTED_SUFFIXES.has(suffix) && !BRAND_HOME_SUFFIXES.get(brand)?.has(suffix)
        ? suffix
        : undefined,
  };
}
