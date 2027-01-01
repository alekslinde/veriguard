// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

/**
 * Companies' own sites whose name is more than the brand: lloydsbank.com, not
 * lloyds.com.
 *
 * The brand rules treat a brand with anything added to it as a squat, which is
 * right for barclays-secure.com and wrong for these. Measured 2026-12-23, each
 * scored 45 / likely_scam on its address alone, in the region that lists the
 * brand.
 *
 * One list for every region, because who owns a domain does not depend on where
 * the reader is. Entries are registrable domains and exempt only themselves and
 * their subdomains from the brand rules; everything else still scores.
 *
 * To add one, confirm on the day that it redirects to the company's main site,
 * or that the main site, a regulator or an industry body links to it. A page
 * with the right name on it proves nothing: a phishing copy has that too.
 *
 * Never add a domain where the public can host content, such as amazonaws.com.
 */
export const BRAND_OWN_SITES: ReadonlySet<string> = new Set([
  // United Kingdom
  "lloydsbank.com", "lloydsbankinggroup.com", "starlingbank.com",
  "natwestgroup.com", "natwestinternational.com", "barclayscorporate.com",
  "santanderconsumer.co.uk", "santandercb.co.uk", "santanderbank.com",
  "nationwide-intermediary.co.uk", "royalmailgroup.com",
  "tescobank.com", "tescomobile.com", "tescoplc.com", "tesco-careers.com",
  "vodafonethree.com", "virginmediao2.co.uk",

  // United States
  "jpmorganchase.com", "chasecdn.com", "citibankonline.com",
  "wellsfargoadvisors.com", "wellsfargojobs.com", "wellsfargosecurities.com",
  "capitalonetravel.com", "capitaloneshopping.com", "capitalonecareers.com",
  "aboutschwab.com", "schwabjobs.com", "fidelitycharitable.org", "zellepay.com",
  "verizonwireless.com", "spectrumlocalnews.com",
  "walmartimages.com", "walmartcareers.com",
  "costcotravel.com", "costcobusinessdelivery.com",
  // Each state runs its own E-ZPass site, which is what makes a fake one easy
  // to believe.
  "e-zpassiag.com", "e-zpassny.com", "ezpassnj.com", "ezpassva.com", "ezpassmd.com",

  // Australia
  "westpacgroup.com.au", "auspostenterprise.com.au", "telstrahealth.com",

  // Global brands
  "aboutamazon.com", "aboutamazon.co.uk", "amazonpayments.com", "paypalobjects.com", "netflixhouse.com",
]);

/**
 * Organisations' own sites that don't carry their listed name. The key is a registrable
 * domain, and the names are pack entries with the spaces removed.
 *
 * Without this a message naming the charity and linking to its real site reads
 * as naming one organisation and leading to another. Checked 2026-12-29.
 */
export const SITE_NAMES: ReadonlyMap<string, readonly string[]> = new Map([
  ["vinnies.org.au", ["stvincentdepaul"]],
  // The blood service. redcross.org.au links to it.
  ["lifeblood.com.au", ["redcross"]],
  // Redirects to commbank.com.au.
  ["cba.com.au", ["commbank", "commonwealthbank"]],
  ["poste.it",["posteitaliane", "bancoposta"]],
]);

/**
 * Brand-list entries that are a squat's spelling, not a company's name.
 *
 * The packs list them to catch "irs-gov-refund.com". But a brand's exact name is
 * taken for its own site, so irs-gov.com and usps-tracking.com scored 0. The
 * real bodies are on irs.gov and usps.com, so owning one of these proves nothing.
 */
export const SQUAT_SPELLINGS: ReadonlySet<string> = new Set([
  // GB
  "govuk", "gov-uk", "evridelivery",
  // US
  "irsgov", "irs-gov", "ssa-gov", "medicare-gov", "dmv-gov", "usps-tracking", "uspstrack",
  "ups-delivery", "target-shop", "regions-bank", "square-cash", "gemini-exchange",
  // NZ, CA
  "ird-govt", "irdgovt", "aszbank", "canada-ca",
  // IE
  "gov-ie", "revenue-ie", "myaccount-revenue", "ros-ie", "welfare-ie", "rsa-ie", "hse-ie",
]);
