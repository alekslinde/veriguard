// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

/**
 * Where genuine donation links go: large charities' own sites, fundraising
 * sites, and the social pages charities link to.
 *
 * Read only by `signals/donationAppeal`, to leave a real appeal alone. It clears
 * nothing else about a link, so a site listed here is still scored by every
 * other rule. A charity missing from it is not called fake: the reader is told
 * to look it up.
 *
 * One list for every region, because who owns a domain does not depend on where
 * the reader is. Entries are registrable domains and cover their subdomains, so
 * never add a site that gives strangers a subdomain of their own.
 *
 * Each one answered on its own name, or redirected to the same organisation, on
 * 2026-12-29.
 */
export const GIVING_SITES: ReadonlySet<string> = new Set([
  // International appeals, and the same charities country by country
  "redcross.org.au", "redcross.org.uk", "redcross.org.nz", "redcross.ie", "redcross.ca", "redcross.org",
  "icrc.org", "ifrc.org",
  "salvationarmy.org.au", "salvos.org.au", "salvationarmy.org.uk", "salvationarmy.org.nz",
  "salvationarmy.ca", "salvationarmyusa.org",
  "vinnies.org.au", "svdp.org.nz", "svp.ie", "svdpusa.org", "ssvpusa.org",
  "unicef.org", "unicef.org.au", "unicef.org.uk", "unicefusa.org",
  "savethechildren.org", "savethechildren.org.au", "savethechildren.org.uk",
  "worldvision.org", "worldvision.com.au", "worldvision.org.uk", "worldvision.org.nz", "worldvision.ca",
  "oxfam.org.au", "oxfam.org.uk",
  "msf.org", "msf.org.au", "msf.org.uk", "doctorswithoutborders.org",
  "care.org", "care.org.au", "unhcr.org", "wfp.org",

  // Australia
  "caritas.org.au", "foodbank.org.au", "rspca.org.au", "frrr.org.au",
  // United Kingdom
  "dec.org.uk", "shelter.org.uk", "crisis.org.uk", "trussell.org.uk", "trusselltrust.org",
  "christianaid.org.uk", "cafod.org.uk", "islamic-relief.org.uk", "rspca.org.uk", "concern.org.uk",
  // Ireland
  "concern.net", "trocaire.org", "goal.ie", "goalglobal.org",
  // United States
  "feedingamerica.org", "directrelief.org",

  // Fundraising sites
  "gofundme.com", "justgiving.com", "givesendgo.com", "globalgiving.org", "mycause.com.au",
  "givealittle.co.nz", "canadahelps.org", "idonate.ie", "actblue.com", "winred.com",

  // Social pages, at the foot of a real appeal email
  "facebook.com", "instagram.com", "x.com", "twitter.com", "youtube.com", "linkedin.com", "tiktok.com",
]);
