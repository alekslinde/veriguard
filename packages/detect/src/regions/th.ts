// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Thailand — `minimal`.
//
// Tier rules per sg.ts. Agencies are named public institutions, suffixes are
// THNIC eligibility facts, and number ranges come from the NBTC numbering
// plan, verified by parsing rather than assumed.
//
// Agency names below are in ROMANISED and English form only, the same
// non-Latin-script precedent as jp.ts — Thai script is not matched here for
// the reason documented there.

import { CHINESE_AUTHORITY_MENTIONS } from "./base";
import type { RegionDefinition } from "./types";

const AUTHORITY_MENTIONS = [
  "revenue department",
  "social security office",
  "thailand post",
  "royal thai police",
  "immigration bureau",
  "bank of thailand",
  "sec thailand",
  "securities and exchange commission",
  "nbtc",
  "national broadcasting and telecommunications commission",
  "dsi",
  "department of special investigation",
];

const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol",
  "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

export const TH: RegionDefinition = {
  code: "TH",
  name: "Thailand",
  coverage: "minimal",
  languages: ["th"],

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
  // The one cited exception to the minimal tier's empty no-link list (#569).
  // The Ministry of Digital Economy and Society states that government
  // agencies do not send links by SMS or email in any case: "หน่วยงานรัฐ ไม่
  // ส่งลิงก์ ผ่าน SMS และ email ทุกกรณี" (23 Feb 2026, the source below). It
  // follows a Cabinet decision reported in Nov 2025.
  //
  // Every agency in AUTHORITY_MENTIONS except Thailand Post, which is a state
  // enterprise rather than an agency and sends genuine parcel notices.
  noLinkSenders: AUTHORITY_MENTIONS.filter((name) => name !== "thailand post"),
  noLinkSendersFlag:
    "Thailand's Ministry of Digital Economy and Society says government agencies do not send links by SMS or email in any case — a text claiming to be from the Revenue Department, the police, the Bank of Thailand or another state agency that carries a link is a scam. Check directly with the agency on its official phone number.",
  noLinkSendersSource:
    "https://www.mdes.go.th/service/detail/10636-%E0%B8%A3%E0%B8%B9%E0%B9%89%E0%B8%97%E0%B8%B1%E0%B8%99%E0%B8%A1%E0%B8%B4%E0%B8%88%E0%B8%AF-%E0%B9%80%E0%B8%AD%E0%B8%B0%E0%B9%83%E0%B8%88%E0%B8%AA%E0%B8%B1%E0%B8%81%E0%B8%99%E0%B8%B4%E0%B8%94---%E0%B8%AB%E0%B8%A2%E0%B8%B8%E0%B8%94%E0%B8%84%E0%B8%A5%E0%B8%B4%E0%B8%81---%E0%B8%81%E0%B9%88%E0%B8%AD%E0%B8%99%E0%B9%82%E0%B8%94%E0%B8%99%E0%B8%AB%E0%B8%A5%E0%B8%AD%E0%B8%81",

  foreignAuthorityMentions: FOREIGN_AUTHORITY_MENTIONS,
  foreignAuthorityFlag:
    "Claims to be a foreign or international police authority — Interpol and Europol have no direct enforcement powers over individuals in Thailand and never contact people to demand payment, and foreign police and consular officials have no jurisdiction here. Report it to the Royal Thai Police or the DSI.",

  bankIdentifiers: [],

  identityRereg: [],
  identityReregFlag: "",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Named fraudulent investment platform detected ("${platform}") — the SEC publishes public warnings about unauthorised investment providers of this kind. Do not invest.`,

  typosquatBrands: { substring: [], word: [] },

  // `.go.th` is restricted to Thai government bodies. `.co.th` is
  // deliberately absent — it is open to any registrant with a light
  // documentation check, not an eligibility bar.
  trustedHostSuffixes: [".go.th"],
  governmentHostSuffixes: [".go.th"],
  brandSuffixes: ["th", "co.th", "or.th", "net.th", "in.th", "ac.th", "go.th", "com", "net", "org"],
  brandMentions: { substring: [], word: [] },
  officialSenderNames: [],

  // Thailand Post's own domain, so a genuine tracking text linking there does
  // not read as agency impersonation. Its scam warnings, as reported by Thai
  // outlets, name www.thailandpost.co.th as the official site, and
  // track.thailandpost.co.th serves "Track And Trace : EMS : Thailand Post".
  // Not an allowlist: links here still get normal URL scrutiny, and only the
  // agency-mention row stands down, and only when every link is on it.
  authorityOwnDomains: ["thailandpost.co.th"],

  legitDomains: [],
  legitDomainFlag: "",
  legitDomainDetails: "",

  reportingBody: "the Royal Thai Police or the DSI",
  // Updated 2026-11-01: tcsd.in.th lapsed and was re-registered — it now
  // redirects to 48.in.th, an unrelated marketplace ("Market 48"). The Royal
  // Thai Police's online reporting portal is run by the Technology Crime
  // Suppression Centre (ศปอส.ตร.) under the Cyber Crime Investigation Bureau.
  reportingUrl: "https://www.thaipoliceonline.go.th/",

  phonePlan: {
    // NBTC premium-rate range, authored WITH a leading "0" because
    // analysePhone unconditionally builds `national = "0" + nationalNumber`.
    // A real Thai premium number (1900123456) parses with nationalNumber
    // "1900123456" — the leading "1" is the range digit, not a trunk prefix
    // libphonenumber strips — so analysePhone produces "01900123456" and a
    // bare "1900" prefix would never match. Same trap the DE/SG packs
    // document, generalised: the leading 0 is the function's own
    // construction, not a fact about the country's numbers.
    //
    // Verified by injection: 1900 classifies as PREMIUM_RATE at national
    // length 10; 1800 classifies as TOLL_FREE.
    premiumPrefixes: ["01900"],
    premiumFlag:
      "Premium rate number — Thai 1900 numbers bill the caller at elevated per-minute rates, and a message pushing you to call one is charging you for the privilege",
    // 191 (police) and 199 (fire) are Thailand's own emergency numbers and
    // are NOT in the universal EMERGENCY_NUMBERS set. Matched by exact
    // equality.
    emergencyNumbers: ["191", "199"],
    // Thailand's toll-free range is 1800, not the NANP 800.
    tollFreeFlag:
      "Free-call 1800 numbers are commonly faked by scammers posing as banks or government agencies — always verify by calling the number printed on your card or on the organisation's official website",
  },
};
