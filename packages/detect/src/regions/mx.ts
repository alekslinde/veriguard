// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Mexico — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// NIC Mexico eligibility facts, and number ranges come from the IFT
// numbering plan, verified by parsing rather than assumed.
//
// Mexican scam messaging is in Spanish, and the keyword layer is English, so
// this pack contributes on the positive side only.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  // "sat" (the tax authority's own acronym) and "ine" (the electoral
  // institute's) are ordinary English/Spanish words ("I sat down", "fine
  // wine"), so a case-insensitive entry would flag ordinary text (found by
  // adversarial probe). They are listed here but matched CASE-SENSITIVELY via
  // caseSensitiveAuthorities, the same pattern as US "ice"/"sec" and ZA "sars":
  // only the literal caps "SAT:" / "INE:" read as the agency.
  "sat", "ine",
  "servicio de administración tributaria",
  "imss",
  "instituto mexicano del seguro social",
  "infonavit",
  "condusef",
  "cnbv",
  "comisión nacional bancaria y de valores",
  "correos de méxico",
  "guardia nacional",
  "fiscalía general de la república",
  "instituto nacional electoral",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const MX: RegionDefinition = {
  code: "MX",
  name: "Mexico",
  coverage: "minimal",
  languages: ["es"],
  // Ordinary words as well as agency names — matched only in caps.
  caseSensitiveAuthorities: ["sat", "ine"],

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
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in Mexico, and never contact anyone to demand money. Report it to the Guardia Nacional or the Fiscalía General de la República.",

  // Mexican transfers use CLABE, an 18-digit bank/branch-encoding account
  // number — a routing identifier in the same sense as a BSB or sort code.
  bankIdentifiers: ["clabe"],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the CNBV publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gob.mx` is restricted to Mexican government bodies. `.com.mx` is
  // deliberately absent from trustedHostSuffixes — it is open to any
  // registrant, the same reasoning as `.co.uk` in GB.
  trustedHostSuffixes: [".gob.mx"],
  governmentHostSuffixes: [".gob.mx"],
  brandSuffixes: ["mx", "com.mx", "org.mx", "net.mx", "gob.mx", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the Guardia Nacional or your bank's fraud line",
  reportingUrl: "https://www.gob.mx/guardianacional",

  phonePlan: {
    // IFT premium-rate range, authored WITH a leading "0" because analysePhone
    // unconditionally builds `national = "0" + nationalNumber` — regardless
    // of the country's own dialling convention. Mexican premium numbers don't
    // carry a trunk 0: 9001234567 parses with nationalNumber "9001234567"
    // (nothing stripped), so analysePhone still produces "09001234567" and a
    // bare "900" prefix would never match. Same trap the DE/SG packs
    // document, generalised: the leading 0 is the function's own
    // construction, not a fact about the country's numbers.
    //
    // Verified by injection: 900 classifies as PREMIUM_RATE at national
    // length 10; 800 classifies as TOLL_FREE.
    premiumPrefixes: ["0900"],
    premiumFlag:
      "Expensive number to call — Mexican 900 numbers cost much more than a normal call. If a message pushes you to call one, the call itself takes your money",
    // 911 is already universal (NANP). No additional Mexican emergency
    // numbers outside the universal set.
    emergencyNumbers: [],
    // Mexico's toll-free range is 800, matching the NANP shape but distinct
    // metadata — libphonenumber classifies it directly.
    tollFreeFlag:
      "Free-call 800 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
  },
};
