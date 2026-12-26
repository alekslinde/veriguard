// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Philippines — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// dotPH eligibility facts, and number ranges come from the NTC numbering
// plan, verified by parsing rather than assumed.
//
// Philippine scam messaging runs in English, Filipino and regional languages
// interchangeably, so this pack contributes on the positive side beyond what
// SG/ZA can claim — English is not merely an official language here, it is
// the dominant SMS-scam register — but no brands and no allowlist still means
// a clean verdict downgrades to `unknown`.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  "bir",
  "bureau of internal revenue",
  "sss",
  "social security system",
  "philhealth",
  "pag-ibig",
  "philippine postal corporation",
  "phlpost",
  "philippine national police",
  "pnp",
  "nbi",
  "national bureau of investigation",
  "bangko sentral ng pilipinas",
  "bsp",
  "securities and exchange commission",
  "sec philippines",
  "ntc",
  "national telecommunications commission",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const PH: RegionDefinition = {
  code: "PH",
  name: "Philippines",
  coverage: "minimal",
  languages: ["tl", "en"],

  urgency: {
    foreignAuthority: [],
    toll: [],
    parcel: [],
    utility: [],
    pension: [],
    recall: [],
    tax: [],
    taxThreat: [],
  },

  authorityMentions: AUTHORITY_MENTIONS,
  noLinkSenders: [],
  noLinkSendersFlag: "",

  foreignAuthorityMentions: FOREIGN_AUTHORITY_MENTIONS,
  foreignAuthorityFlag:
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in the Philippines, and never contact anyone to demand money. Report it to the PNP Anti-Cybercrime Group or the NBI.",

  bankIdentifiers: [],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the SEC publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gov.ph` is restricted to Philippine government bodies. `.com.ph` is
  // deliberately absent — it is open to any registrant with a light
  // documentation check, not an eligibility bar.
  trustedHostSuffixes: [".gov.ph"],
  governmentHostSuffixes: [".gov.ph"],
  brandSuffixes: ["ph", "com.ph", "net.ph", "org.ph", "gov.ph", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the PNP Anti-Cybercrime Group or the NBI Cybercrime Division",
  reportingUrl: "https://acg.pnp.gov.ph/",

  phonePlan: {
    // No consumer premium-rate range appeared in libphonenumber's Philippine
    // metadata when swept against the known IDD/premium candidate ranges —
    // NTC premium services in the Philippines are billed through carrier
    // short codes rather than a dialable national premium prefix. Authoring a
    // speculative prefix here would be the unverified regional claim the
    // tier's header forbids, so the field is omitted rather than filled.
    //
    // premiumFlag is omitted with it: a flag string with no prefix list is
    // unreachable copy, the same shape IN's header calls out.
    emergencyNumbers: [],
    // The Philippines' toll-free range is 1800, not the NANP 800.
    tollFreeFlag:
      "Free-call 1800 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
  },
};
