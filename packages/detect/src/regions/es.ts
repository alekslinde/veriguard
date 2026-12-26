// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Spain — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// Red.es/nic.es eligibility facts, and number ranges come from the CNMC
// numbering plan, verified by parsing rather than assumed.
//
// Spanish scam messaging is in Spanish (and Catalan, Galician, Basque in
// their regions), and the keyword layer is English, so this pack contributes
// on the positive side only.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  "agencia tributaria",
  "aeat",
  "seguridad social",
  "tgss",
  "sepe",
  "dgt",
  "dirección general de tráfico",
  "policía nacional",
  "guardia civil",
  "correos",
  "cnmv",
  "comisión nacional del mercado de valores",
  "banco de españa",
  "incibe",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const ES: RegionDefinition = {
  code: "ES",
  name: "Spain",
  coverage: "minimal",
  languages: ["es"],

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
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in Spain, and never contact anyone to demand money. Report it to the Policía Nacional or via INCIBE.",

  bankIdentifiers: ["iban"],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the CNMV publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gob.es` is restricted to Spanish government bodies. Plain `.es` is
  // deliberately absent — Red.es registers it with only a light identity
  // check, not an eligibility bar.
  trustedHostSuffixes: [".gob.es"],
  governmentHostSuffixes: [".gob.es"],
  brandSuffixes: ["es", "com.es", "org.es", "nom.es", "gob.es", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the Policía Nacional or INCIBE",
  reportingUrl: "https://www.incibe.es/ciudadania",

  phonePlan: {
    // CNMC premium/special-rate ranges, authored WITH a leading "0" because
    // analysePhone unconditionally builds `national = "0" + nationalNumber` —
    // regardless of whether the country's own dialling convention uses a
    // trunk prefix. Spanish numbers don't: 803123456 parses with
    // nationalNumber "803123456" (nothing stripped), so analysePhone still
    // produces "0803123456" and a bare "803" prefix would never match. Same
    // trap the DE/SG packs document, generalised: the leading 0 is the
    // function's own construction, not a fact about the country's numbers.
    //
    // Verified by injection: 803/806/807 classify as PREMIUM_RATE, 901/902 as
    // SHARED_COST, and 900 as TOLL_FREE — all at national length 9.
    premiumPrefixes: ["0803", "0806", "0807"],
    premiumFlag:
      "Expensive number to call — Spanish 803/806/807 numbers cost much more than a normal call. If a message pushes you to call one, the call itself takes your money",
    // 091 (Policía Nacional) and 062 (Guardia Civil) are Spain's own emergency
    // numbers and are NOT in the universal EMERGENCY_NUMBERS set. Matched by
    // exact equality.
    emergencyNumbers: ["091", "062"],
    // Spain's toll-free range is 900.
    tollFreeFlag:
      "Free-call 900 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
    // 901/902 is the shared-cost range, billed to the caller above a standard
    // call rate.
    sharedCostFlag:
      "Spanish 901/902 numbers cost more than a normal call — be careful if a message pushes you to call one for a refund or to 'confirm' something",
  },
};
