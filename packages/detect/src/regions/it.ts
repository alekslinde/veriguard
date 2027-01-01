// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Italy — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// Registro.it eligibility facts, and number ranges come from AGCOM's
// numbering plan, verified by parsing rather than assumed.
//
// Italian scam messaging is in Italian, and the keyword layer is English, so
// this pack contributes on the positive side only.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  // "agenzia delle entrate-riscossione" (the collections sub-unit) is
  // deliberately not listed alongside it: mentions() substring-matches, so
  // the shorter phrase always matches first and the longer one can never be
  // the sole hit — packShadowing.test.ts catches exactly this pair.
  "agenzia delle entrate",
  "inps",
  "istituto nazionale della previdenza sociale",
  "inail",
  "poste italiane",
  // Poste Italiane's bank account, named in the fake texts CERT-AgID reported on
  // 10 December 2026.
  "bancoposta",
  "polizia postale",
  "polizia di stato",
  "carabinieri",
  "consob",
  "banca d'italia",
  "agenzia delle dogane",
  "spid",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const IT: RegionDefinition = {
  code: "IT",
  name: "Italy",
  coverage: "minimal",
  languages: ["it"],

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
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in Italy, and never contact anyone to demand money. Report it to the Polizia Postale or the Carabinieri.",

  bankIdentifiers: ["iban"],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — CONSOB publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gov.it` is restricted to Italian government bodies. Plain `.it` is
  // deliberately absent — Registro.it requires only an EU residency link, not
  // an eligibility bar.
  trustedHostSuffixes: [".gov.it"],
  governmentHostSuffixes: [".gov.it"],
  brandSuffixes: ["it", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the Polizia Postale e delle Comunicazioni",
  reportingUrl: "https://www.commissariatodips.it/",

  phonePlan: {
    // AGCOM premium-rate ranges, authored WITH a leading "0" because
    // analysePhone unconditionally builds `national = "0" + nationalNumber` —
    // regardless of the country's own dialling convention. Italian premium
    // numbers don't carry a trunk 0: 899123456 parses with nationalNumber
    // "899123456" (nothing stripped), so analysePhone still produces
    // "0899123456" and a bare "899" prefix would never match. Same trap the
    // DE/SG packs document, generalised: the leading 0 is the function's own
    // construction, not a fact about the country's numbers.
    //
    // Verified by injection: 899 and 144 classify as PREMIUM_RATE at national
    // length 9; 800 classifies as TOLL_FREE.
    premiumPrefixes: ["0899", "0144"],
    premiumFlag:
      "Expensive number to call — Italian 899 and 144 numbers cost much more than a normal call. If a message pushes you to call one, the call itself takes your money",
    // 112 is already universal. 113 (Polizia di Stato) and 112 overlap in
    // Italy's converged system, but 113 is Italy's own and NOT in the
    // universal set. Matched by exact equality.
    emergencyNumbers: ["113"],
    // Italy's toll-free range is 800.
    tollFreeFlag:
      "Free-call 800 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
  },
};
