// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Poland — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// NASK/DNS.pl eligibility facts, and number ranges come from the UKE
// numbering plan, verified by parsing rather than assumed.
//
// Polish scam messaging is in Polish, and the keyword layer is English, so
// this pack contributes on the positive side only.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  "urząd skarbowy",
  "krajowa administracja skarbowa",
  "zus",
  "zakład ubezpieczeń społecznych",
  "poczta polska",
  "policja",
  "knf",
  "komisja nadzoru finansowego",
  "nbp",
  "narodowy bank polski",
  "profil zaufany",
  "mobywatel",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const PL: RegionDefinition = {
  code: "PL",
  name: "Poland",
  coverage: "minimal",
  languages: ["pl"],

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
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in Poland, and never contact anyone to demand money. Report it to the Policja or via CERT Polska.",

  bankIdentifiers: ["iban"],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the KNF publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gov.pl` is restricted to Polish government bodies. `.com.pl` is
  // deliberately absent — it is open to any registrant, the same reasoning as
  // `.co.uk` in GB.
  trustedHostSuffixes: [".gov.pl"],
  governmentHostSuffixes: [".gov.pl"],
  brandSuffixes: ["pl", "com.pl", "net.pl", "org.pl", "gov.pl", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the Policja or CERT Polska",
  reportingUrl: "https://incydent.cert.pl/",

  phonePlan: {
    // UKE premium-rate range, authored in national form WITH the trunk 0
    // because analysePhone matches against "0" + the national number
    // libphonenumber returns. Verified by parsing: a real 700-range premium
    // number (e.g. 700151234) arrives as nationalNumber "700151234" — no
    // leading zero to strip — so analysePhone builds "0700151234" and the
    // authored prefix must be "0700" to match it.
    //
    // Verified by injection: the 700-range classifies as PREMIUM_RATE at
    // national length 9; 801 classifies as SHARED_COST; 800 classifies as
    // TOLL_FREE.
    premiumPrefixes: ["0700"],
    premiumFlag:
      "Expensive number to call — Polish 700-range numbers cost much more than a normal call. If a message pushes you to call one, the call itself takes your money",
    // 112 is already universal. No additional Polish emergency numbers
    // outside the universal set.
    emergencyNumbers: [],
    // Poland's toll-free range is 800.
    tollFreeFlag:
      "Free-call 800 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
    // 801 is the shared-cost range, billed to the caller above a standard
    // call rate.
    sharedCostFlag:
      "Polish 801 numbers cost more than a normal call — be careful if a message pushes you to call one for a refund or to 'confirm' something",
  },
};
