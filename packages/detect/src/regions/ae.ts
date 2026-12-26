// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// United Arab Emirates — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// .aeDA eligibility facts, and number ranges come from the TDRA numbering
// plan, verified by parsing rather than assumed.
//
// UAE scam messaging runs heavily in English alongside Arabic given the
// expatriate population, so this pack contributes on the positive side beyond
// what DE/JP can claim — the same reasoning as ZA/PH/NG — but no brands and
// no allowlist still means a clean verdict downgrades to `unknown`. Arabic
// agency names are not authored, the same non-Latin-script precedent as
// jp.ts/kr.ts.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  "federal tax authority",
  "fta uae",
  "emirates post",
  "dubai police",
  "abu dhabi police",
  "central bank of the uae",
  "cbuae",
  "securities and commodities authority",
  "sca uae",
  "tdra",
  "telecommunications and digital government regulatory authority",
  "icp",
  "federal authority for identity, citizenship, customs and port security",
  "uae pass",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const AE: RegionDefinition = {
  code: "AE",
  name: "United Arab Emirates",
  coverage: "minimal",
  languages: ["ar", "en"],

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
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over people in the UAE, and never contact anyone to demand money. Report it to Dubai Police, Abu Dhabi Police, or via the eCrime platform.",

  bankIdentifiers: ["iban"],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the Securities and Commodities Authority publishes public warnings about sellers like this that have no permission to trade. Don't invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.gov.ae` is restricted to UAE government bodies. `.ae` itself requires
  // only a UAE trade licence or Emirates ID, not a government eligibility
  // bar, so it is deliberately absent from trustedHostSuffixes.
  trustedHostSuffixes: [".gov.ae"],
  governmentHostSuffixes: [".gov.ae"],
  brandSuffixes: ["ae", "co.ae", "net.ae", "org.ae", "gov.ae", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  // Agency moves the case onto WhatsApp/Telegram (#445). Dubai Police's
  // eCrime Hub (16 Jul 2026) describes government-impersonation lures that
  // hand the victim off to WhatsApp, a call, or email under manufactured
  // urgency.
  authorityMessagingAppFlag:
    "Says it's from a UAE government department and asks you to move to WhatsApp — Dubai Police warn that scammers do this to rush you. Check in the official app or website instead, and report it at ecrime.ae.",

  reportingBody: "Dubai Police or Abu Dhabi Police",
  reportingUrl: "https://ecrime.ae/",

  phonePlan: {
    // No consumer premium-rate range appeared in libphonenumber's UAE
    // metadata when swept against the known IDD/premium candidate ranges —
    // TDRA premium services in the UAE are billed through carrier short
    // codes rather than a dialable national premium prefix. Authoring a
    // speculative prefix here would be the unverified regional claim the
    // tier's header forbids, so the field is omitted rather than filled.
    // 999 (police) is already in the universal EMERGENCY_NUMBERS set. 997
    // (ambulance) and 998 (civil defence/fire) are the UAE's own and are not.
    // Matched by exact equality.
    emergencyNumbers: ["997", "998"],
    // The UAE's toll-free range is 800, matching the NANP shape but distinct
    // metadata — libphonenumber classifies it directly, across a wide range
    // of national lengths (short-code-style 800 numbers are common here).
    tollFreeFlag:
      "Free-call 800 numbers are often faked by scammers who pretend to be banks or government agencies — to check, call the number on your card or on the organisation's official website",
  },
};
