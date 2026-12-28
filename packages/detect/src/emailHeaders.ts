// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Email header parsing and sender-identity analysis.
//
// Scammers spoof the visible From with a friendly display-name alias while the
// real address — and especially the Reply-To — give the game away. This module
// extracts those identities from raw email source (or a pasted/forwarded blob)
// and flags the two strongest signals: display-name masking and From≠Reply-To.
//
// Pure string logic only. The raw email is parsed client-side; only the
// extracted scammer identities are ever submitted (see ReportForm).

export interface EmailHeaders {
  fromDisplay: string; // display name shown to the user, e.g. "myGov"
  fromAddress: string; // real address behind the From, e.g. x@evil.tk
  replyTo: string; // Reply-To address, if present
  returnPath: string; // Return-Path / envelope sender, if present
  sender: string; // Sender header address, if present
  subject: string; // Subject line, if present

  // Receiving-server authentication verdicts (from Authentication-Results /
  // Received-SPF). Lowercased single words: "pass" | "fail" | "softfail" |
  // "neutral" | "none" | "" (absent). These reflect what the recipient's mail
  // provider concluded, NOT the sender's own ARC claims, which scammers control.
  spf: string;
  dkim: string;
  dkimDomain: string; // DKIM signing domain (header.d), e.g. tenant.onmicrosoft.com
  dmarc: string;
  originIp: string; // sending server IP (Received-SPF client-ip)
  acceptLanguage: string; // first locale the message was composed in, e.g. "sv-SE"
}

// Brand/identity words that, when they appear in a display name but not in the
// actual sending domain, indicate impersonation.
//
// Its own list, NOT a mirror of the region packs, and the comment here used to
// claim otherwise. Two ways it differs by design, both worth keeping straight
// before anyone "resyncs" them: this list is AU-only and unconditional, where
// every pack list is region-resolved per check; and 14 of these entries
// (commonwealth bank, paypal, apple, microsoft, google, the loyalty programmes,
// the super funds…) appear in no AU pack list at all, because a display name
// is a different surface from message prose — a sender can impersonate a brand
// the body never names. Kept local also avoids a circular import.
const IMPERSONATED_BRANDS = [
  "ato", "mygov", "centrelink", "medicare", "services australia",
  "commbank", "commonwealth bank", "westpac", "anz", "nab", "paypal",
  "auspost", "australia post", "telstra", "optus", "amazon", "netflix",
  "apple", "microsoft", "google", "linkt", "etoll",
  // Loyalty programs targeted by points-expiry phishing (D5 / #46, #57)
  "qantas", "frequent flyer", "flybuys", "everyday rewards",
  "velocity", "telstra plus",
  // Food delivery platforms (D6 / #66)
  "doordash", "uber eats", "ubereats", "menulog", "deliveroo",
  // Super funds targeted by SMSF / early-access phishing (D3/D4 / #64)
  "australiansuper", "unisuper", "rest super", "hesta", "sunsuper",
  "cbus", "amp super", "mlc super",
  // Energy retailers (D3 / #121). Matched against the From display name only,
  // which is a far narrower surface than free text — short entries like "agl"
  // are safe here in a way they are not in the SMS/URL checkers. They do occur
  // inside people's names: add those to IN_NAMES below.
  "agl", "origin energy", "energy australia", "energyaustralia",
  "alinta energy", "alintaenergy",
  // AU crypto exchanges (D6 / #123)
  "coinspot", "swyftx", "binance", "binance au",
];

import { normaliseHost } from "./hostname";
import { registrableDomain } from "./publicSuffix";

/**
 * People's names have these in them: "Renato" has ATO, "Franz" ANZ, "Annabel"
 * NAB, "Aglaia" AGL, "Shestakova" HESTA, "Appleby" Apple and "McBusby" Cbus.
 * They have to stand apart, by a gap or by their capitals ("ATOmail",
 * "iApple"), or start a word that only a company would write ("applesupport").
 */
const IN_NAMES = ["ATO", "ANZ", "NAB", "AGL", "HESTA", "Apple", "Cbus"];
const COMPANY_WORD =
  "access|account|admin|alert|app|assess|assist|au(?![a-z])|australia|auth|bank|bill|card|care|cash|claim|client|connect|corp|customer|debt|dept|digital|direct|e?statement|energy|fast|fraud|gov|group|help|i?cloud|inc(?!h)|info|internet|invoice|lodg|login|mail|message|mobile|money|net|noreply|noti[cf]|office|official|online|pay|plus|points|portal|protect|purchase|rebate|receipt|refund|reimburs|return|reward|secur|service|smart|sms|store|subscri|super|support|tax|team|token|trad|update|verif|wallet";
const CLAIMS = IMPERSONATED_BRANDS.map((brand) => {
  const written = IN_NAMES.find((name) => name.toLowerCase() === brand);
  if (!written) return { brand, pattern: new RegExp(brand, "u") };
  // "Nabid" is a name too.
  const company = brand === "apple" ? `id|music|tv|${COMPANY_WORD}` : COMPANY_WORD;
  return {
    brand,
    // Only a Latin letter makes it a longer word: other scripts have some that nobody sees.
    pattern: new RegExp(`(?:^|\\P{Script=Latin})(?:my|noreply|secure|team)?${brand}(?!(?!${company})\\p{Script=Latin})`, "u"),
    // "ANZfalcon", "ANZFalcon" and "TheANZ", but not "McNAB" or "NABIL", which are names.
    inCapitals: new RegExp(written === written.toUpperCase() ? `(?:^|[^\\p{Lu}c])${written}(?!\\p{Lu}(?!\\p{Ll}))` : `${written}(?!\\p{Ll})`, "u"),
  };
});

/**
 * Domains that hand out subdomains, so two of them can belong to two strangers:
 * Microsoft 365 and Firebase tenants, names sold under "uk.com" and its like, and free
 * ones. The public suffix list here leaves these out on purpose: see publicSuffix.
 */
const SUBDOMAINS_FOR_ANYONE = new Set([
  "onmicrosoft.com", "firebaseapp.com",
  "ae.org", "br.com", "cn.com", "co.com", "com.de", "com.se", "de.com", "eu.com", "gb.net",
  "in.net", "jpn.com", "ru.com", "sa.com", "uk.com", "uk.net", "us.com", "us.org", "za.com",
  "duckdns.org", "eu.org", "pp.ua",
]);

/** The part of a hostname one organisation controls, or "" when there is none. */
function ownedDomain(host: string): string {
  const domain = registrableDomain(host);
  if (!SUBDOMAINS_FOR_ANYONE.has(domain)) return domain;
  const labels = normaliseHost(host).split(".");
  const own = labels.length - domain.split(".").length - 1;
  return own < 0 ? "" : labels.slice(own).join(".");
}

/**
 * Do two domains belong to the same organisation?
 *
 * Compared on the registrable domain rather than by suffix matching, because
 * "ends with" is wrong in both directions here: it would call
 * sender.test.attacker.test a match for test.attacker.test, and would miss that
 * shop.com.au and mail.shop.com.au are the same organisation while treating
 * com.au as the shared part. registrableDomain knows the public suffix list,
 * so bounce.shop.com.au and mail.shop.com.au both reduce to shop.com.au and a
 * bare public suffix reduces to nothing.
 *
 * Using a subdomain of a domain requires control of that domain's DNS, which
 * is why this is evidence of a relationship rather than of a coincidence. Where a
 * domain gives its subdomains to anyone, only the same subdomain counts.
 */
export function sharesOrganisationalDomain(a: string, b: string): boolean {
  if (!a || !b) return false;
  const left = ownedDomain(a);
  const right = ownedDomain(b);
  return left !== "" && left === right;
}

// Domain of an email address: lowercased, everything after the last '@'.
export function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  if (at === -1) return "";
  return address.slice(at + 1).trim().toLowerCase().replace(/[>)\].,;:]{0,64}$/, "");
}

// Every quantifier here is bounded, and deliberately so. The unbounded form of
// this pattern backtracks quadratically on input that ends up not matching: a
// 40KB display name took ~57s to reject, and free-text content reaches this
// from an unauthenticated request. The bounds are RFC 5321's — 64 octets of
// local part, 255 of domain — so they cost no real address anything. Keep them
// bounded; see the address-shaped patterns below, which are bounded for the
// same reason.
const ADDRESS_RE = /[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,255}\.[a-zA-Z]{2,24}/;

/**
 * The same shape, anchored and admitting the punctuation real bounce paths use.
 *
 * An envelope sender is generated by the sending platform rather than typed by
 * a person, and routinely carries "=" (VERP recipient encoding), "+" and "/" in
 * its local part. RFC 5321 permits all of them. This is used only for a value
 * already known to be a complete address — between angle brackets — so
 * anchoring is safe and the looser character class cannot wander into
 * surrounding text.
 */
const VERP_TOLERANT_ADDRESS_RE =
  /^[a-zA-Z0-9._%+\-=/!#$&'*?^`{|}~]{1,64}@[a-zA-Z0-9.\-]{1,255}\.[a-zA-Z]{2,24}$/;

/**
 * The actual address from a header value.
 *
 * When angle brackets are present RFC 5322 says the address inside them is the
 * real one and everything before it is a display name — so that is where we
 * look first. Taking the first address anywhere in the value instead is an
 * evasion: `From: "noreply@ato.gov.au" <attacker@evil.tk>` renders in a mail
 * client as the attacker's address with a reassuring label, but scored as
 * though it came from ato.gov.au. Measured at the time of the fix, that dropped
 * a phishing email from 37/suspicious to 17/safe — the verdict flipped, and the
 * user was told a scam was safe.
 *
 * Falls back to a scan of the whole value for a bare address with no brackets.
 */
function addressIn(value: string): string {
  const angled = value.match(/<([^<>]*)>/);
  if (angled) {
    // Anchored, because whatever sits between the brackets IS the address —
    // there is nothing to search for. Scanning for an address-shaped substring
    // instead silently truncated VERP bounce paths, which encode the recipient
    // into the local part behind a separator the local-part character class
    // does not contain:
    //
    //   <bounces+1a2b3c-subscriber=reader=mailbox.test@bounce.sender.test>
    //                                     ^ an unanchored match starts here
    //
    // The comparison that followed was then made against a domain the message
    // never used, and "Return-Path doesn't match the From domain" fired on
    // ordinary bulk mail from three of five real senders measured. Nothing is
    // lost by anchoring: a bracketed value that is not an address falls
    // through to the bare scan below exactly as before.
    const inner = angled[1].trim().match(VERP_TOLERANT_ADDRESS_RE);
    if (inner) return inner[0];
    // Brackets present but nothing address-shaped inside: fall through rather
    // than trusting a display name that happens to contain an address.
  }
  const m = value.match(ADDRESS_RE);
  return m ? m[0] : "";
}

// Pull the display name out of a `Display Name <addr@dom>` header value.
// Returns "" when the value is a bare address (no angle-bracketed address).
function displayNameIn(value: string): string {
  const v = value.trim();
  if (!v.includes("<")) return ""; // bare address — no separate display name
  const name = v.slice(0, v.indexOf("<")).trim().replace(/^["']|["']$/g, "").trim();
  return name;
}

// Parse the header block of an email. Accepts raw source, an .eml's text, or a
// forwarded/pasted blob. Unfolds RFC822 continuation lines (a header value
// continued on the next line that starts with whitespace), then reads the
// headers we care about. The first occurrence of each header wins.
export function parseEmailHeaders(raw: string): EmailHeaders {
  // Header section ends at the first blank line; if there's no blank line treat
  // the whole input as headers (covers header-only pastes).
  const headerBlock = raw.split(/\r?\n\r?\n/, 1)[0] ?? "";

  // Unfold: join continuation lines (those beginning with space/tab) onto the
  // previous line.
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const lines = unfolded.split(/\r?\n/);

  const get = (name: string): string => {
    const re = new RegExp(`^${name}\\s*:\\s*(.*)$`, "i");
    for (const line of lines) {
      const m = line.match(re);
      if (m) return m[1].trim();
    }
    return "";
  };

  // Some headers (notably Authentication-Results) legitimately appear multiple
  // times — one per mechanism (spf, dkim, dmarc, ...). Collect them all.
  const getAll = (name: string): string[] => {
    const re = new RegExp(`^${name}\\s*:\\s*(.*)$`, "i");
    return lines.map((l) => l.match(re)?.[1].trim()).filter((v): v is string => !!v);
  };

  const fromRaw = get("from");
  const replyToRaw = get("reply-to");
  const returnPathRaw = get("return-path");
  const senderRaw = get("sender");

  // Authentication verdicts. We deliberately read the recipient-side
  // `Authentication-Results` (and `Received-SPF`) — NOT `ARC-Authentication-
  // Results`, which carries the sending side's own claims and is attacker-
  // controlled. The leading `^Authentication-Results` anchor excludes the
  // `ARC-` prefixed variant.
  const receivedSpf = get("received-spf");
  const authText = [...getAll("authentication-results"), receivedSpf].join(" ; ");
  const tokenAfter = (key: string): string =>
    authText.match(new RegExp(`\\b${key}=([a-z]+)`, "i"))?.[1].toLowerCase() ?? "";

  // SPF: prefer the explicit Received-SPF leading verdict, else the spf= token.
  const spf =
    receivedSpf.match(/^\s*([a-z]+)/i)?.[1].toLowerCase() || tokenAfter("spf");

  return {
    fromDisplay: displayNameIn(fromRaw),
    fromAddress: addressIn(fromRaw),
    replyTo: addressIn(replyToRaw),
    returnPath: addressIn(returnPathRaw),
    sender: addressIn(senderRaw),
    subject: get("subject"),
    spf,
    dkim: tokenAfter("dkim"),
    dkimDomain: (authText.match(/header\.d=([^\s;]+)/i)?.[1] ?? "").toLowerCase(),
    dmarc: tokenAfter("dmarc"),
    originIp: receivedSpf.match(/client-ip=([0-9a-fA-F:.]+)/i)?.[1] ?? "",
    acceptLanguage: get("accept-language").split(",")[0].trim(),
  };
}

// Verdict words a receiving server can legitimately report. Anything outside
// this set (e.g. attacker-injected free text) is dropped, so the summary we
// store and display is always one of these known tokens.
const KNOWN_VERDICTS = new Set([
  "pass", "fail", "softfail", "neutral", "none", "temperror", "permerror", "bestguesspass",
]);

// Compose a compact, display-safe one-line summary of the email authentication
// verdicts, e.g. "SPF pass · DKIM pass (markona[.]onmicrosoft[.]com) · DMARC none".
// Only allowlisted verdict words survive, and the DKIM domain is defanged so it
// can't auto-link. Returns "" when there's nothing meaningful to show.
export function summariseAuth(h: Partial<EmailHeaders>): string {
  const verdict = (v: string | undefined): string => {
    const t = (v ?? "").toLowerCase();
    return KNOWN_VERDICTS.has(t) ? t : "";
  };

  const parts: string[] = [];
  const spf = verdict(h.spf);
  const dkim = verdict(h.dkim);
  const dmarc = verdict(h.dmarc);

  if (spf) parts.push(`SPF ${spf}`);
  if (dkim) {
    // Sanitise the signing domain to a bare hostname, then defang the dots.
    const dom = (h.dkimDomain ?? "").toLowerCase().replace(/[^a-z0-9.\-]/g, "");
    parts.push(dom ? `DKIM ${dkim} (${dom.replace(/\./g, "[.]")})` : `DKIM ${dkim}`);
  }
  if (dmarc) parts.push(`DMARC ${dmarc}`);

  return parts.join(" · ");
}

export interface IdentityAnalysis {
  flags: string[];
  score: number;
}

const lower = (value: string | undefined): string => (value ?? "").toLowerCase();
const fromDomain = (h: Partial<EmailHeaders>): string => domainOf(lower(h.fromAddress));

/**
 * The brand the display name claims to be when the address isn't that brand's.
 *
 * Not when the domain has the brand in it, or a longer word with it ("allianz" has
 * "anz"), and not for an Australian government or business domain. The checks that
 * need a false name all ask this, so they can't disagree.
 */
function impersonatedBrand(h: Partial<EmailHeaders>): string | undefined {
  const domain = fromDomain(h);
  if (!domain || domain.endsWith(".gov.au") || domain.endsWith(".com.au")) return undefined;
  const display = lower(h.fromDisplay);
  const brand = CLAIMS.find(
    ({ pattern, inCapitals }) => pattern.test(display) || inCapitals?.test(h.fromDisplay ?? ""),
  )?.brand;
  return brand && !domain.includes(brand.replace(/\s+/g, "")) ? brand : undefined;
}

/** One thing the headers can contradict: what it is worth, and what to tell the reader. */
interface HeaderCheck {
  points: number;
  /** The reason, or nothing. Only when both sides are there: a missing header is no finding. */
  find: (h: Partial<EmailHeaders>) => string | undefined;
}

/**
 * What an email's headers can contradict among themselves, in the order a reader
 * sees it.
 *
 * The points are here, and not beside the signals in `signals/headerChecks`, because
 * `analyseEmailIdentities` needs them too and those signals import this file.
 */
export const HEADER_CHECKS = {
  /**
   * Replies to another organisation. Shops often write from "mail.example.com" and take
   * replies at "example.com", so another domain of the sender's own is no finding.
   */
  replyTo: {
    points: 40,
    find: (h) => {
      const domain = fromDomain(h);
      const replyTo = lower(h.replyTo);
      const replyDomain = domainOf(replyTo);
      if (!domain || !replyDomain || domain === replyDomain) return undefined;
      if (sharesOrganisationalDomain(domain, replyDomain)) return undefined;
      return `Replies go to a different address — the email shows ${lower(h.fromAddress)}, but your answer would go to ${replyTo}`;
    },
  },
  name: {
    points: 40,
    find: (h) =>
      impersonatedBrand(h) &&
      `Says it's from "${h.fromDisplay}", but the address is ${lower(h.fromAddress)} — the name you see isn't who sent it`,
  },
  /** An address in the display name: "service@paypal.com" <noreply@evil.tk>. */
  addressInName: {
    points: 35,
    find: (h) => {
      const domain = fromDomain(h);
      const shown = lower(h.fromDisplay).match(/[a-z0-9._%+\-]{1,64}@[a-z0-9.\-]{1,255}\.[a-z]{2,24}/)?.[0];
      if (!domain || !shown || domainOf(shown) === domain) return undefined;
      return `Shows one address but was sent from another — the name says ${shown}, the real sender is ${lower(h.fromAddress)}`;
    },
  },
  /**
   * A return address on another domain, unless something vouches for the pair.
   *
   * It is how nearly all mail sent through a platform works: the platform handles the
   * bounces, on a subdomain or on a domain of its own. Of five real bulk senders on
   * five platforms, three tripped this rule, and they differed from the other two only
   * in which subdomain their provider used.
   *
   * Two things excuse it, and a spoofer has neither: the two share an organisational
   * domain, which takes control of its DNS, or DMARC passed, which takes a From domain
   * that matches an authenticated one.
   */
  returnPath: {
    points: 20,
    find: (h) => {
      const domain = fromDomain(h);
      const returnPath = lower(h.returnPath);
      const returnDomain = domainOf(returnPath);
      if (!domain || !returnDomain || domain === returnDomain) return undefined;
      if (sharesOrganisationalDomain(domain, returnDomain) || lower(h.dmarc).startsWith("pass")) return undefined;
      return `The return address (${returnPath}) doesn't match the sender — this is common in faked emails`;
    },
  },
  /** The receiving server says this machine may not send for the domain. */
  spf: {
    points: 35,
    find: (h) => {
      const spf = lower(h.spf);
      if (spf !== "fail" && spf !== "softfail") return undefined;
      return `May not really come from ${fromDomain(h) || "the address it shows"} — the server that sent it isn't on that address's list of allowed senders (SPF ${spf === "fail" ? "failed" : "soft-failed"})`;
    },
  },
  dmarc: {
    points: 40,
    find: (h) =>
      lower(h.dmarc) === "fail"
        ? `Failed a check for faked senders — it can't show that it really came from ${fromDomain(h) || "the address you see"} (DMARC failed)`
        : undefined,
  },
  /**
   * A false name on a domain that lets anyone fake it. "None" is easily read as a clean
   * result, which is why it is worth saying.
   */
  unprotected: {
    points: 25,
    find: (h) => {
      const brand = lower(h.dmarc) === "none" ? impersonatedBrand(h) : undefined;
      return (
        brand &&
        `Nothing stops people faking email from ${fromDomain(h)} (DMARC none) — it uses the name "${h.fromDisplay}", but the real ${brand} is protected against this`
      );
    },
  },
  /** "dkim=pass" looks reassuring, but here somebody unrelated to the sender signed it. */
  signer: {
    points: 15,
    find: (h) => {
      const domain = fromDomain(h);
      const signer = lower(h.dkimDomain);
      if (lower(h.dkim) !== "pass" || !signer || !domain) return undefined;
      if (signer === domain || signer.endsWith(`.${domain}`) || domain.endsWith(`.${signer}`)) return undefined;
      return `Signed by someone other than the sender — the email shows ${domain}, but ${signer} signed it (DKIM)`;
    },
  },
  /** Written in another language's settings, under a name whose customers expect English. */
  language: {
    points: 15,
    find: (h) => {
      const language = h.acceptLanguage ?? "";
      const brand = language && !lower(language).startsWith("en") ? impersonatedBrand(h) : undefined;
      return (
        brand &&
        `Written with the language set to ${language}, while using the name ${brand} — a real Australian sender would normally use English`
      );
    },
  },
} satisfies Record<string, HeaderCheck>;

/**
 * What the headers contradict among themselves, and what it adds up to.
 *
 * For callers with headers and no message to check. `checkEmail` scores the same
 * checks through the signal registry, where each keeps its own points.
 */
export function analyseEmailIdentities(h: Partial<EmailHeaders>): IdentityAnalysis {
  const flags: string[] = [];
  let score = 0;
  for (const { points, find } of Object.values(HEADER_CHECKS)) {
    const flag = find(h);
    if (!flag) continue;
    flags.push(flag);
    score += points;
  }
  return { flags, score };
}
