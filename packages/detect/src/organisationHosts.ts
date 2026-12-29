// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whether a host belongs to an organisation the region lists. Kept outside
// scamDetector.ts so the sender rules and the registry's signals share one answer.

import { publicSuffix, registrableDomain, registrableLabel } from "./publicSuffix";
import type { RegionPack } from "./regions";
import { BRAND_OWN_SITES, SITE_NAMES, SQUAT_SPELLINGS } from "./regions/brandOwnSites";

/** On one of the region's official domains, or a suffix whose registry vets who may register. */
export function isOfficialHost(
  hostname: string,
  pack: Pick<RegionPack, "authorityOwnDomains" | "legitDomains" | "trustedHostSuffixes">,
): boolean {
  const host = hostname.toLowerCase();
  // legitDomains too, as the link exemption reads: royalmail.com and usps.com
  // are listed only there, and their genuine mail scored 85.
  return (
    [...pack.authorityOwnDomains, ...pack.legitDomains].some((d) => {
      const domain = d.toLowerCase();
      return host === domain || host.endsWith("." + domain);
    }) || pack.trustedHostSuffixes.some((suffix) => host.endsWith(suffix.toLowerCase()))
  );
}

/**
 * Whether a host belongs to an organisation this region lists: an agency, a
 * brand on its own name (natwest.com), or one of BRAND_OWN_SITES or SITE_NAMES.
 *
 * A brand must own the registrable label on a suffix the region's brands use. An
 * agency's name does not count that way: irs.com is a private site.
 */
export function isOrganisationHost(hostname: string, pack: RegionPack): boolean {
  if (isOfficialHost(hostname, pack)) return true;
  const host = hostname.toLowerCase();
  const domain = registrableDomain(host);
  if (BRAND_OWN_SITES.has(domain) || SITE_NAMES.has(domain)) return true;
  const label = registrableLabel(host);
  const asLabel = (name: string) => name.toLowerCase().replace(/\s+/g, "");
  const { typosquatBrands, brandMentions, officialSenderNames, authorityMentions, brandSuffixes } = pack;
  const names = [
    ...typosquatBrands.substring, ...typosquatBrands.word,
    ...brandMentions.substring, ...brandMentions.word,
    ...officialSenderNames,
  ];
  return (
    !SQUAT_SPELLINGS.has(label) &&
    brandSuffixes.includes(publicSuffix(host)) &&
    names.some((name) => asLabel(name) === label) &&
    !authorityMentions.some((name) => asLabel(name) === label)
  );
}
