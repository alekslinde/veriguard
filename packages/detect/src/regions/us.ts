// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// United States — region pack.
//
// The first of the four cheap follow-ups the Phase 5 sequencing calls for
// (US / NZ / CA / IE): the pack interface stabilised in Phase 5, and Phase 4
// established that US numbers classify correctly from libphonenumber alone, so
// this is the scam layer only — agencies, brands, legit domains — with no
// number-plan work beyond premium ranges.
//
// Signals here are US-specific: the IRS and the SSA, USPS, the DMV, Medicare
// and the federal benefit programmes, and the national banks. Anything that
// would hold true in another market belongs in ./base.ts instead.

import type { RegionDefinition } from "./types";
import { CHINESE_AUTHORITY_MENTIONS } from "./base";

// Toll smishing. The dominant US SMS scam of 2024-2026 by volume — the FBI's
// IC3 issued a dedicated advisory. E-ZPass covers most of the eastern
// seaboard, with SunPass (FL), FasTrak (CA) and TxTag (TX) the regional
// equivalents. The "small unpaid toll plus a late fee" framing is near
// universal across the campaign.
const URGENCY_TOLL = [
  "unpaid toll", "outstanding toll", "toll payment", "toll charge",
  "toll invoice", "final toll notice",
  "e-zpass", "ezpass", "sunpass", "fastrak", "txtag", "peachpass",
  "toll violation",
  // The DMV registration-suspension variant — the US analogue of the AU "rego"
  // escalation, and the same threat shape: your vehicle's legal status.
  "vehicle registration will be suspended", "registration suspension",
  "dmv record",
  // Fake traffic-ticket and traffic-hearing texts posing as state courts and
  // DMVs (FTC consumer alert, 14 Apr 2026; 2026-11-22 sweep, #541): an image
  // styled as an "official notice of a traffic hearing" with a fake case
  // number, offering "go to the hearing, or pay the fine now" by QR code.
  //
  // The FTC does not say courts never text, and many do send genuine hearing
  // and citation reminders, often with a link that already scores 15. So the
  // sweep's bare "traffic hearing" and "traffic citation", and "pay your
  // traffic fine", are left out: any one of them tipped a genuine reminder to
  // suspicious. What is listed is the unpaid-ticket chase, the notice the FTC
  // names, and the licence threat as the 2025 "outstanding traffic ticket"
  // wave worded it: "Suspend driving privileges for 30 days", in the text the
  // Alabama Department of Revenue reproduced in its scam alert of 6 Jun 2025.
  "unpaid traffic ticket", "outstanding traffic ticket",
  "unpaid traffic citation", "unpaid traffic violation",
  "notice of traffic hearing",
  "suspend driving privileges", "suspend your driving privileges",
  "driving privileges will be suspended",
];

// USPS / UPS / FedEx redelivery lures. "Shipping address is incomplete" is the
// dominant US variant, harvesting card details behind a small redelivery fee.
const URGENCY_PARCEL = [
  "parcel held", "package held", "delivery failed", "couldn't be delivered",
  "redelivery fee", "reschedule your delivery", "incomplete address",
  "shipping address is incomplete", "shipping fee required", "customs fee",
  "package is waiting", "arrange redelivery", "delivery attempt failed",
];

// Utility shutoff threats. Unlike the AU/UK broadband framing, the dominant US
// script is a same-day *power* disconnection demanding payment by prepaid card
// — regulated utilities never do this, which is what makes it scoreable.
const URGENCY_UTILITY = [
  "service will be disconnected", "power will be shut off",
  "electricity will be disconnected", "utility will be disconnected",
  "scheduled for disconnection", "disconnection notice",
  "past due utility",
  "internet will be disconnected",
];

// Retirement-account phishing — the US analogue of AU superannuation and UK
// pension lures. 401(k) and IRA rollover fraud is the recurring script, plus
// the perennial "your Social Security benefits are suspended" call.
const URGENCY_PENSION = [
  "401k rollover", "401(k) rollover", "ira rollover", "retirement account review",
  "your retirement account is at risk", "pension buyout",
  "social security benefits suspended", "benefits will be suspended",
  "your social security number has been suspended",
];

// Veterans-benefit lures, gated (D6 / #274 / FTC consumer alert 24 Aug 2026).
// Scammers impersonate veterans' benefit programmes to extract personal
// information and up-front fees.
//
// These are NOT in URGENCY_PENSION and never score alone, which is a departure
// from the filing issue's proposal. "va" is already an authorityMention (+25),
// so a flat entry here would stack on top of it and push ordinary VA
// correspondence from suspicious to likely_scam. Legitimate veteran-support
// organisations use this exact vocabulary, and the population this would
// misfire on is elderly veterans reading real benefit mail — the wrong people
// to hand a false alarm.
//
// The benign case this protects: "Your VA benefits claim assistance
// appointment is confirmed for Tuesday". That measured 37/suspicious even with
// this list gated, because "claim" in "benefits claim assistance" was scoring
// as a reward word on top of the "va" authority mention. Fixed separately in
// the claimIsAlwaysNoun heuristic in scamDetector — see
// __tests__/claimNounSense.test.ts — and it now measures 0/safe.
//
// The composite in scamDetector requires a link or an information ask
// alongside, which is what separates the lure from the appointment reminder.
// "champva" and "tricare for life" stay out entirely: they are real programme
// names carrying no scam signal of their own.
const VETERANS_BENEFIT_PHRASES = [
  "veterans savings program", "va benefits claim assistance",
  "veteran benefit entitlement review",
];

// Fake product-recall lures. Same script as the AU/UK campaigns; the CPSC
// publishes genuine recalls, and no US retailer announces them by SMS.
const URGENCY_RECALL = [
  "product recall", "safety recall", "recall alert", "recall notice",
  "item has been recalled", "safety review", "cpsc recall",
];

// IRS refund and federal benefit lures. Economic-impact payments and the
// various relief programmes are real, which is exactly why they work as bait —
// so these compound with an authority mention rather than firing alone.
//
// FEMA disaster-relief lures (D1 / #307 / FTC National Preparedness Month
// alert Sep 2026; FEMA "Beware of Disaster Fraud" advisory 17 Jul 2026).
// September–October is peak US disaster season and the relief-payment script
// is the seasonal analogue of the refund lure: a "disaster assistance
// approved" text with a payment link. FEMA never initiates contact by text,
// so the link-bearing variant is covered twice over — here and by the
// no-link-sender rule. "disaster assistance approved" at +10 alone cannot
// reach any verdict threshold, which is what keeps the false-positive risk
// very low.
const URGENCY_TAX = [
  "tax refund", "tax rebate", "you are eligible for a refund",
  "irs refund", "refund is waiting", "claim your refund",
  "economic impact payment", "stimulus payment", "stimulus check",
  "tax credit you are owed", "snap benefits", "ebt card",
  "medicaid renewal", "medicare card",
  "fema disaster assistance", "fema relief payment",
  "disaster assistance approved", "claim your fema benefit",
  // "$2,000 tariff rebate" texts (2026-11-08 roadmap US-D1 / #518). Live since
  // Jan 2026 and still warned about in Oct 2026 by the IRS and state AGs; no
  // such programme is funded. Probed 2026-11-08: "Your $2,000 tariff rebate is
  // ready for deposit… <link>" scored safe 15, the link alone.
  "tariff rebate", "tariff dividend",
];

// IRS collection / enforcement coercion. The IRS initiates contact by mail, not
// by phone or text, and never demands payment by gift card or wire — the
// dominant tell. Threat framing reaches a different demographic than the refund
// lures (the self-employed, older taxpayers) around the April filing deadline.
//
// "arrest warrant" is deliberately absent — it lives in the foreign-authority
// group, and listing it twice would double-score. Same convention as AU and GB.
const URGENCY_TAX_THREAT = [
  "tax debt", "outstanding tax", "overdue tax", "unpaid tax",
  "tax liability", "irs debt", "back taxes",
  "tax lien", "levy on your", "wage garnishment", "garnish your wages",
  // The IRS "final notice of intent to levy" letter (LT11/Letter 1058) is a
  // real instrument, which is exactly why the phrasing is impersonated. Listed
  // as "intent to levy" rather than the full sentence: "final notice" sits in
  // URGENCY_GENERIC and would shadow the longer form, scoring one phrase twice
  // (#234). This carries the levy threat on its own, so the pair no longer
  // depends on a duplicate hit — the IRS notifies by post, never by SMS.
  "intent to levy",
  "irs audit", "under audit",
  "your ssn has been suspended", "ssn suspended", "ssn compromised",
  "legal action will be taken", "warrant issued",
  "federal charges", "your assets will be frozen",
  // FBI IC3 PSA I-101526-3-PSA (15 Oct 2026): fake voter-registration alerts
  // ahead of the midterm. Probed 2026-10-26: "Your voter registration has been
  // flagged. Confirm at <link>" scored safe 15 (link only). Election offices
  // do not send unsolicited texts framed this way.
  "not registered to vote", "voter registration has been flagged",
  "voter registration is inactive",
];

// Foreign / federal-authority impersonation. The US pattern is dominated by
// impersonated federal agencies rather than foreign police — the FBI, DEA and
// USCIS scripts, plus the same Chinese-police script run against Chinese
// student and immigrant communities (the FBI has issued matching alerts).
const URGENCY_FOREIGN_AUTHORITY = [
  "arrest warrant", "detention order", "deportation notice",
  "money laundering investigation", "your visa will be cancelled",
  // "Money laundering case" wording (2026-10-06 roadmap D6 / #427). Probed
  // 2026-10-06: "linked to a money laundering case" scored safe 0 while
  // "money laundering investigation" scored 35 — the list broke on one word.
  "money laundering case", "linked to a money laundering",
  "used in a money laundering", "case has been opened against you",
  // FBI IC3 PSA I-091726-PSA (17 Sep 2026): agent impersonators claim
  // the victim's identity is tied to a federal crime.
  "federal case against you",
  "your visa will be revoked", "involved in criminal activity",
  "immigration violation",
  // Jury-duty / bench-warrant SMS (D4 / #275 / FTC consumer alert Jun 2026;
  // US Courts advisory 2026; Lancaster County Sheriff AI-voice report). The
  // call side of this script already scores well — an "us marshals" authority
  // hit plus urgency reaches likely_scam on its own. The gap these close is the
  // SMS-only variant, which carries a payment link but no callback and no
  // agency name, and measured only 35/suspicious before they were added.
  //
  // Real courts summon jurors by postal mail and never demand payment, so
  // "missed jury duty" in a text is effectively always a scam.
  //
  // Bare "bench warrant" is NOT listed: it is ordinary legal-professional
  // vocabulary, and "the bench warrant was recalled by the court this morning"
  // — routine solicitor-to-client correspondence — scored an urgency hit on it.
  // The scam always addresses the recipient personally, so the second-person
  // forms carry the signal without touching case-discussion language. Neither
  // is shadowed by "warrant issued" in URGENCY_TAX_THREAT, since that string
  // appears in neither.
  "missed jury duty", "failed to appear for jury duty",
  "bench warrant for your arrest", "bench warrant has been issued for you",
  "bench warrant against you", "a bench warrant for you",
];

// Identity re-registration phishing. The US has no single national digital
// identity, so the analogue is ID.me and Login.gov — the federal sign-on
// providers used for IRS, SSA and VA accounts — plus the perennial "your Social
// Security account needs re-verification" lure. Long multi-word phrases keep
// false positives low.
const IDENTITY_REREG = [
  "re-verify your identity", "verify your identity to continue",
  "your identity verification has expired", "complete your identity verification",
  "your id.me account", "verify with id.me", "id.me verification is pending",
  "set up your login.gov", "login.gov verification",
  "reactivate your social security account",
  "your ssa account has been suspended", "verify your ssa account",
];

// Matched case-insensitively by the scorer, so entries are lower-case only.
// Short acronyms here ("irs", "ssa", "ice", "sec", "cms", "dhs", "fbi", "dea",
// "ftc") are matched on word boundaries by mentions() in scamDetector, not as
// bare substrings — otherwise "ssa" fires inside "message", "ice" inside
// "service" and "notice", and "sec" inside "security", which would flag almost
// every message as SEC impersonation. The boundary rule is automatic for entries
// of 3 characters or fewer, so they are safe to list.
const AUTHORITY_MENTIONS = [
  "irs", "internal revenue service",
  "ssa", "social security administration", "social security",
  "medicare", "medicaid", "cms", "centers for medicare",
  // "ice" is listed but matched CASE-SENSITIVELY (caseSensitiveAuthorities
  // below): ICE is heavily impersonated and "ICE:" is the common SMS form, but
  // the lower-case word is frozen water. Dropping it lost the acronym-only
  // lure; keeping it case-insensitive flagged "grab some ice for the party".
  "uscis", "immigration and customs", "ice", "dhs", "homeland security",
  // FEMA impersonation (D1 / #307 / FTC National Preparedness Month alert Sep
  // 2026; FEMA "Beware of Disaster Fraud" advisory 17 Jul 2026). FEMA is the
  // DHS component behind disaster assistance, and the relief-payment lure is
  // the seasonal peak-September/October script. "fema" is a highly specific
  // acronym with no consumer use outside disaster management, and the single
  // token is boundary-matched by mentions(), so it cannot fire inside ordinary
  // words. The full agency name is listed for the long-form variant.
  "fema", "federal emergency management agency",
  "dmv", "department of motor vehicles",
  "usps", "united states postal service", "postal service",
  "va", "veterans affairs",
  // Law enforcement and the fraud-reporting bodies — the reporting authority is
  // itself used as a lure ("we're investigating fraud on your account").
  "fbi", "dea", "us marshals", "police", "sheriff",
  // FBI warning (Aug 2026): scammers pose as the Internet Crime Complaint
  // Center to re-victimise people who already reported fraud, claiming funds
  // were "recovered" and demanding a release fee. "ic3" contains a digit, so
  // it has no dictionary collision and needs no case gate.
  "ic3", "internet crime complaint center",
  // Callers posing as CISA staff demand cash, gift cards or crypto over a fake
  // cybercrime investigation (CISA alert, 12 Jun 2024; #587). "cisa" matches
  // only where it is the speaker (speakerOnlyAuthorities below): CISA is also
  // ISACA's auditor certification, and the bare word moved genuine exam and
  // renewal notices with a link from safe to suspicious.
  "cisa", "cybersecurity & infrastructure security agency",
  "cybersecurity and infrastructure security agency",
  "ftc", "federal trade commission",
  // Financial regulators and the deposit insurer. The SEC and FDIC never
  // cold-call consumers, and "FDIC insured" is a common false-legitimacy claim.
  // "sec" is matched case-sensitively — see "ice" above. Lower-case "sec" is
  // the ordinary abbreviation for "second"; "SEC NOTICE:" is the lure.
  "sec", "securities and exchange commission", "fdic", "cfpb", "finra",
  // E-ZPass and the state toll authorities function as the toll-lure authority
  // exactly as Linkt does for AU.
  "e-zpass", "ezpass", "sunpass", "fastrak", "txtag",
  // Fabricated IRS unit name (D4 / #181 / IRS Security Summit advisory Aug
  // 2026). No "Tax Resolution Oversight Department" exists within the IRS —
  // the advisory says so explicitly — so this is not an agency name that
  // needs verifying but an invented one that only appears in the
  // impersonation script. The campaign targets tax professionals with a
  // claim that their preparer account has been flagged, but a member of the
  // public may forward the message to check it.
  //
  // Only the full department name is listed. The roadmap also proposed the
  // bare "tax resolution oversight", but that prefix is ordinary
  // tax-industry English ("our tax resolution oversight process") and
  // "tax resolution" is a term of art among the very professionals this
  // campaign targets — matching it would flag their legitimate mail as
  // government impersonation.
  "tax resolution oversight department",
];

// US bodies that have publicly confirmed they do not initiate contact by text.
// The IRS states it never initiates contact by email, text or social media; the
// SSA and Medicare carry equivalent published guidance; USPS states it never
// sends unsolicited texts with links (the USPS "smishing" advisory); and FEMA
// states it never initiates contact by text message (the "Beware of Disaster
// Fraud" advisory, Jul 2026 — D1 / #307). Scoped to
// the confirmed no-link senders so the flag wording stays accurate — the DMV and
// the VA do send legitimate links in some states and programmes.
const NO_LINK_SENDERS = [
  "irs", "internal revenue service",
  "ssa", "social security administration", "social security",
  "medicare", "usps", "united states postal service",
  "fema", "federal emergency management agency",
];

// Interpol/Europol plus the shared Chinese-authority terms (see base.ts).
const FOREIGN_AUTHORITY_MENTIONS = [
  "interpol", "europol",
  ...CHINESE_AUTHORITY_MENTIONS,
];

// US-specific identifiers and schemes solicited by scammers. National terms
// (Social Security number, routing number, 401k) with no meaning in other
// markets, so they sit here rather than in the base request list.
//
// "social security" is deliberately absent: the base list already carries it,
// and requestWords is substring-matched, so listing it again would score one
// phrase twice. The longer "social security number" would collide the same way.
const REQUEST_WORDS = [
  "ssn", "routing number", "aba number",
  "driver's license number", "drivers license number",
  "medicare number", "medicaid number", "green card number",
  // Retirement-account phishing — the US counterparts to the AU super terms.
  "401k", "401(k)", "ira account", "roth ira",
  // Payment rails specific to US consumer fraud. Zelle, Venmo and Cash App are
  // the dominant irreversible-transfer instruments in US authorised-push-payment
  // fraud, and prepaid-card demands are the classic IRS-impersonation tell.
  "zelle", "venmo", "cash app", "cashapp",
  "wire transfer to", "green dot", "moneypak", "prepaid card",
];

// SEC- and FINRA-registered firms are prohibited from claiming regulator
// endorsement, and neither body endorses investments — so these are exclusively
// false-legitimacy claims. FDIC insurance covers deposits, never investments,
// which makes "FDIC guaranteed returns" a self-contradicting claim. Mirrors the
// AU "verified by asic" and GB "fca approved" entries.
const REWARD_WORDS = [
  "sec approved", "sec-approved", "sec registered", "verified by sec",
  "finra approved", "fdic guaranteed", "fdic insured returns",
  "government backed investment",
  // IC3 re-victimisation wording: the base list carries "recover your stolen
  // funds" but not these past-tense forms, which is how the lure is phrased
  // ("recovered", "located"). Probed 2026-10-27: both IC3 phrasings scored
  // safe 0 with the agency named, since authority alone earns no credit.
  "recovered your stolen funds", "lost funds have been located",
  "funds are ready for release",
  // Same PSA: "campaign investment pool" pitches promising returns once a
  // candidate wins. No legitimate fundraising ask implies investment returns.
  "campaign investment pool",
];

// Federal and agency domains. These are exact-or-subdomain matched by checkUrl,
// so "irs.gov" covers the whole estate; the specific entries below are the
// non-.gov official domains that would otherwise miss.
const LEGIT_DOMAINS = [
  "irs.gov", "ssa.gov", "usa.gov", "medicare.gov", "medicaid.gov",
  "usps.com", "uscis.gov", "dhs.gov", "va.gov",
  "fema.gov", "disasterassistance.gov",
  "ftc.gov", "consumer.ftc.gov", "reportfraud.ftc.gov", "identitytheft.gov",
  "fbi.gov", "ic3.gov",
  "sec.gov", "investor.gov", "fdic.gov", "consumerfinance.gov", "finra.org",
  "cisa.gov", "login.gov", "id.me",
];

// Cover brands for callback/TOAD phishing — US-operating additions to the base
// list. Geek Squad and Norton renewal invoices are the archetypal US TOAD lure;
// the base list already carries both, so this adds the retail and streaming
// brands that appear in fake purchase-confirmation invoices.
const CALLBACK_BRANDS = ["walmart", "target", "verizon", "at&t", "xfinity"];

// Typosquatted brands (URL checker). Matched with hostname.includes(), so
// entries must be long enough to be distinctive — short and dictionary-colliding
// names go in the word list below.
const TYPOSQUAT_BRANDS = [
  // National and regional banks — the dominant US phishing targets.
  "chase", "wellsfargo", "bankofamerica", "citibank", "capitalone",
  "usbank", "pncbank", "truist", "regions-bank", "navyfederal",
  "americanexpress", "discovercard", "schwab", "fidelity",
  // Government and agency portals.
  "irsgov", "irs-gov", "ssa-gov", "socialsecurity", "medicare-gov",
  "uscis", "dmv-gov", "usps-tracking", "uspstrack",
  // Toll authorities — the highest-volume US smishing category.
  "ezpass", "e-zpass", "sunpass", "fastrak", "txtag",
  // Payment apps and processors. These are the irreversible rails, so a
  // credential phish here converts directly to loss. PayPal is global and
  // lives in base; the rest are US rails.
  "zelle", "venmo", "cashapp", "square-cash",
  // Telcos and ISPs.
  "verizon", "xfinity", "comcast", "tmobile", "spectrum",
  // Retail and delivery. amazon/netflix moved to base.
  "walmart", "target-shop", "costco", "bestbuy",
  "fedex", "ups-delivery", "doordash", "instacart",
  // Crypto exchanges. coinbase/binance/kraken are in base; Gemini is the
  // US-specific addition.
  "gemini-exchange",
];

// Brands too short or too dictionary-colliding for substring matching. "ups"
// fires on "groups" and "startups", "att" on "attention" and "attachment", and
// "usaa" is short enough to collide inside longer strings — matched on separator
// boundaries instead, so "ups-tracking.top" hits and "startups.com" doesn't.
//
// Bare "chase" is deliberately NOT here: it is in the substring list above
// because it is long enough to be distinctive, and moving it to word matching
// would miss "chase-secure-login.top" — the hyphen splits it into a label word
// either way, but substring matching also catches "securechaseonline.top".
const TYPOSQUAT_WORD_BRANDS = ["ups", "usps", "att", "usaa", "pnc", "amex", "hsa"];

// Consumer (non-government) brands impersonated in SMS bodies.
const BRAND_MENTIONS = [
  // Delivery — the US's highest-volume smishing category after tolls.
  "usps", "fedex", "doordash", "instacart", "grubhub",
  "uber eats", "ubereats",
  // Telcos and ISPs.
  "verizon", "xfinity", "comcast", "t-mobile", "tmobile", "spectrum",
  // Retail and streaming.
  "amazon", "walmart", "target", "costco", "netflix", "best buy",
  // Payment apps — used in the "did you authorise this Zelle payment?" script,
  // which is the entry point to the US bank-impersonation tag-team scam.
  "zelle", "venmo", "cash app", "cashapp", "paypal",
  // Crypto.
  "coinbase", "binance", "kraken", "crypto exchange",
];

// Short names that need word-boundary matching in message text. "ups" as a bare
// substring fires on "groups"; "att" on "attention", which appears in almost
// every scam message.
//
// "at&t" (#568) is the brand's usual written form, and the bare "att" entry
// cannot match it: the ampersand splits it into "at" and "t". The boundaries
// still hold either side, so "that&t" does not fire.
const BRAND_MENTION_WORDS = ["ups", "att", "at&t", "usaa"];

// Names whose genuine mail always comes from a .gov or the brand's own domain,
// so a mismatched sender domain is textbook impersonation. Narrower than
// brandMentions by design — only bodies whose real mail is reliably on a known
// domain, so a mismatch means something.
const OFFICIAL_SENDER_NAMES = [
  "irs", "internal revenue service", "social security administration",
  "medicare", "usps", "uscis",
  "chase", "wells fargo", "bank of america", "citibank", "capital one",
  "american express", "discover",
];

// ── Number plan (NANP) ───────────────────────────────────────────────────────
// libphonenumber handles parsing, validity, line type and country for US
// numbers correctly (verified in Phase 4 — the NANP is its best-covered plan).
// What stays ours is the scam-relevant reading: which ranges cost money and
// which get impersonated.
//
// Deliberately NO areaCodes map. The NANP has ~300 US area codes and, unlike
// the UK and AU plans, they carry almost no scam signal: number portability and
// VoIP mean an area code no longer indicates where a caller is. Attributing
// "212 → New York" would state a location we cannot actually stand behind, which
// is exactly the confident-but-wrong failure the guiding constraints warn about.
// A miss degrades to "no area attributed", which is honest.

export const US: RegionDefinition = {
  code: "US",
  name: "United States",
  coverage: "full",
  languages: ["en"],
  // Ordinary words as well as agency names — matched only in caps.
  caseSensitiveAuthorities: ["ice", "sec"],
  // Also the name of a professional certification.
  speakerOnlyAuthorities: ["cisa"],

  urgency: {
    foreignAuthority: URGENCY_FOREIGN_AUTHORITY,
    toll: URGENCY_TOLL,
    parcel: URGENCY_PARCEL,
    utility: URGENCY_UTILITY,
    pension: URGENCY_PENSION,
    recall: URGENCY_RECALL,
    tax: URGENCY_TAX,
    taxThreat: URGENCY_TAX_THREAT,
  },

  gatedBenefitPhrases: VETERANS_BENEFIT_PHRASES,
  authorityMentions: AUTHORITY_MENTIONS,
  noLinkSenders: NO_LINK_SENDERS,
  noLinkSendersFlag:
    "Has a link, but this sender never contacts you first by text — the IRS, the Social Security Administration, Medicare, USPS and FEMA all say so. A text from one of them with a link is a scam. The IRS always writes by mail first. Go to the agency's .gov site yourself instead.",

  // Agency moves the case onto WhatsApp or Telegram (#655). The SSA says
  // government employees "will never contact you by text or messaging apps like
  // WhatsApp" to ask for money or personal information (1 Nov 2026,
  // ssa.gov/news/en/mip/2026-11-01-e.html).
  authorityMessagingAppFlag:
    "Says it's from a US government agency and asks you to move to WhatsApp or Telegram — this is the scam. The Social Security Administration says government employees never contact you on apps like WhatsApp to ask for money or personal details. Report it at reportfraud.ftc.gov.",

  foreignAuthorityMentions: FOREIGN_AUTHORITY_MENTIONS,
  foreignAuthorityFlag:
    "Says it's from Interpol, Europol or another country's police or embassy — they have no power over US residents, and never contact anyone to demand money. Report it to the FTC at reportfraud.ftc.gov.",

  bankIdentifiers: ["routing number", "aba number"],

  identityRereg: IDENTITY_REREG,
  identityReregFlag:
    "Asks you to confirm or reactivate your government login — the IRS, the SSA, ID.me and Login.gov never ask for this out of the blue. Go to the agency's .gov site yourself, not through a link in a message.",

  fakeInvestmentPlatformFlag: (platform: string) =>
    `Names an investment platform linked to scams ("${platform}") — the SEC and the FTC warn that platforms like this are scams, and the SEC keeps a public warning list. Don't invest.`,

  typosquatBrands: { substring: TYPOSQUAT_BRANDS, word: TYPOSQUAT_WORD_BRANDS },
  // Restricted registries only. `.gov` requires US government status and `.mil`
  // is limited to the Department of Defense, so a brand name under either is
  // genuine.
  //
  // `.com` and `.us` are deliberately absent: both are open registrations, and
  // exempting `.com` would disable brand scoring across most of the web —
  // `chase-secure-verify.com` would score no brand signal at all. Genuine brands
  // on `.com` are handled by the registrable-label rule in checkUrl and by
  // legitDomains, not by a blanket suffix exemption.
  trustedHostSuffixes: [".gov", ".mil"],
  // Both are government-only, and they hold far more than LEGIT_DOMAINS can
  // list: `.gov` is open to state, county, city and tribal governments as well
  // as federal ones. While LEGIT_DOMAINS was the only source of official
  // links, a genuine California DMV text linking dmv.ca.gov scored
  // 40/suspicious, the same as a lookalike.
  governmentHostSuffixes: [".gov", ".mil"],
  // The US has no second-level convention for commerce — brands are on the
  // gTLDs directly. `.gov` and `.mil` are single-label suffixes.
  //
  // `gov.us` and `state.us` are deliberately absent: neither is a public
  // suffix. The hand-written list this replaced carried both, where they
  // matched nothing — the real US state convention is `<state>.us` (`ak.us`,
  // `ca.us`), which the PSL does carry. Listing a non-suffix here is a silent
  // no-op, which is why a test asserts every entry resolves.
  brandSuffixes: ["com", "net", "org", "gov", "mil", "us", "co", "io", "me"],
  // Each served the brand's own site, or redirected to one, on 2026-12-22 (#599).
  brandForeignSites: [
    "chase.co.uk", "citibank.com.sg", "capitalone.co.uk", "americanexpress.com.au",
    "americanexpress.co.uk", "americanexpress.co.nz", "americanexpress.com.sg",
    "costco.com.au", "costco.co.uk", "costco.co.nz", "fedex.com.au", "fedex.co.uk",
    "fedex.co.nz", "fedex.com.sg", "fedex.co.in", "walmart.co.za",
  ],
  brandMentions: { substring: BRAND_MENTIONS, word: BRAND_MENTION_WORDS },
  officialSenderNames: OFFICIAL_SENDER_NAMES,

  legitDomains: LEGIT_DOMAINS,
  legitDomainFlag: "A real US government or federal agency website",
  legitDomainDetails:
    "This looks like a real US government website. Still be careful about what you type in.",

  // senderIdFlag deliberately omitted. The US has no equivalent of the ACMA
  // Sender ID register — the CTIA short-code and 10DLC registration schemes
  // govern which senders may originate traffic at all rather than labelling
  // messages "Unverified", so there is no label for a scammer to explain away.
  // Asserting one would be false, and the rule is skipped where the field is
  // absent.

  reportingBody: "the FTC (reportfraud.ftc.gov)",
  reportingUrl: "https://reportfraud.ftc.gov",

  phonePlan: {
    // NANP premium-rate. 900 is the classic premium range, and the ONLY one
    // that reaches a reader — which is why the copy names it alone.
    //
    // The prefixes are authored in the "0" + nationalNumber form the rule
    // actually compares against (see `national` in analysePhone), NOT the
    // "1-stripped" form an earlier comment here claimed. All four previous
    // entries — "1900", "900", "1976", "976" — were dead: the national form of
    // a 900 number is "09005551212", which none of them prefixes. 900 still
    // scored, but only because libphonenumber classifies it PREMIUM_RATE
    // independently and that branch pushes the same `premiumFlag`.
    //
    // That is why breaking these prefixes was measured as changing nothing
    // observable: they were never firing. The trunk-0 form is what SG's
    // comment describes, and it applies here too.
    //
    // 976 is DELIBERATELY ABSENT rather than reauthored. libphonenumber rejects
    // +1 976 numbers as invalid — the legacy premium exchange was withdrawn from
    // the NANP — so no 976 number reaches the PREMIUM_RATE branch, and the
    // prefix rule cannot rescue it either: `isDomesticFormat` holds, but a
    // reader who types one gets "doesn't match any known format" and there is
    // no range left to warn about. Naming it in the copy described a flag that
    // could never be shown, which is the ZA 0861 / JP 0570 shape.
    premiumPrefixes: ["0900"],
    premiumFlag:
      "Expensive number to call — 900 numbers cost much more than a normal call. If a message pushes you to call one, the call itself takes your money",
    // 911 is already in the universal EMERGENCY_NUMBERS set in phoneIntel; 988
    // (Suicide & Crisis Lifeline) and 211/311 (social services and municipal
    // non-emergency) are US-specific additions.
    emergencyNumbers: ["988", "211", "311"],
    tollFreeFlag:
      "Toll-free numbers (800/833/844/855/866/877/888) are easy to fake — scammers use them to pretend to be banks, the IRS or Amazon. To check, call the number on your card or on the organisation's official website",
    // No sharedCostFlag: the NANP has no shared-cost tier equivalent to AU's
    // 13xx or the UK's 03xx, so there is nothing to describe.
  },

  callbackBrands: CALLBACK_BRANDS,
  // Domestic exchanges; binance/coinbase/kraken come from base.
  cryptoExchanges: ["gemini", "bittrex"],
  rewardWords: REWARD_WORDS,
  requestWords: REQUEST_WORDS,
};
