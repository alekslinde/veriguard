// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Redacts structured PII from free-text descriptions before public exposure.
// Covers patterns with reliable regex shapes. Names and street addresses
// cannot be reliably detected without NLP and are out of scope.

// Every rule below assumes ASCII digits with ordinary separators between
// groups. An attacker who has read this file can defeat
// every one of them for free by writing a phone number in fullwidth Unicode
// digits (０-９, which \d never matches) or by interleaving
// zero-width/invisible characters between ordinary digits — the number still
// reads as a phone number to a human, and still round-trips through most
// clients, but no rule's character class contains it.
//
// NFKC normalization folds fullwidth/compatibility digit forms down to plain
// ASCII ("０４１２" → "0412"), and stripping the zero-width/invisible block
// closes the interleaving trick — both applied once, up front, rather than
// widening every regex's character classes individually.
const ZERO_WIDTH_RE = /[​-‍﻿­⁠]/g;

function normalizeForScrubbing(text: string): string {
  return text.normalize("NFKC").replace(ZERO_WIDTH_RE, "");
}

/**
 * One shape to redact. `accept` is a further test on the matched text, for
 * shapes a regex alone would over-match: an unbroken run of digits is as often
 * an order number as a card, and the checksum is what tells them apart.
 */
interface PiiRule {
  pattern: RegExp;
  label: string;
  accept?: (match: string) => boolean;
}

const digitsOf = (text: string): number[] => Array.from(text.replace(/\D/g, ""), Number);

/** The Luhn checksum every payment card number satisfies. */
function isCardNumber(match: string): boolean {
  const sum = digitsOf(match)
    .reverse()
    .reduce((total, digit, i) => total + (i % 2 === 0 ? digit : digit > 4 ? digit * 2 - 9 : digit * 2), 0);
  return sum % 10 === 0;
}

/** The weighted checksum every nine-digit Australian TFN satisfies. */
const TFN_WEIGHTS = [1, 4, 3, 7, 5, 8, 6, 9, 10];
function isTaxFileNumber(match: string): boolean {
  return digitsOf(match).reduce((total, digit, i) => total + digit * TFN_WEIGHTS[i], 0) % 11 === 0;
}

// **Every repetition here is bounded, or can only start where its run starts.**
// These run over text anyone can submit, and an unanchored `[chars]+@` is
// attempted from each character of a long run and rescans the rest of it every
// time, so its cost grows with the square of the input.
// __tests__/piiScrubber.test.ts holds the whole list to a linear budget.
const HEX = "[0-9a-fA-F]{1,4}";
/** A group that looks like hex rather than a clock or a ratio: a letter, or 3–4 digits. */
const HEX_LIKE = `(?:(?=[0-9a-fA-F]{0,3}[a-fA-F])${HEX}|\\d{3,4})`;

// Email addresses, in any script. "%40" is how an address is written inside a
// link, which is where a scam most often carries the recipient's own.
const EMAIL_RULE: PiiRule = {
  pattern: /(?<![\p{L}\p{M}\p{N}._%+-])[\p{L}\p{M}\p{N}._%+-]+(?:@|%40)[\p{L}\p{M}\p{N}.-]+\.\p{L}{2,}/giu,
  label: "[email removed]",
};

// Order decides the label where two shapes start at the same place.
const RULES: PiiRule[] = [
  EMAIL_RULE,
  // Payment cards: 16 digits in groups of 4, Amex in 4-6-5, or unbroken.
  { pattern: /\b\d{4}[\s\-]\d{4}[\s\-]\d{4}[\s\-]\d{4}\b/g, label: "[card removed]" },
  { pattern: /\b3[47]\d{2}[\s\-]\d{6}[\s\-]\d{5}\b/g, label: "[card removed]" },
  { pattern: /\b[2-6]\d{12,18}\b/g, label: "[card removed]", accept: isCardNumber },
  // US Social Security and UK National Insurance numbers
  { pattern: /\b\d{3}[\s\-]\d{2}[\s\-]\d{4}\b/g, label: "[SSN removed]" },
  // Unbroken, nine digits are only one when the text says so.
  {
    pattern: /(?<=\b(?:ssn|social security(?: number| no\.?)?)(?: is)?[\s:#]{0,3})\d{9}\b/gi,
    label: "[SSN removed]",
  },
  {
    pattern: /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g,
    label: "[NI number removed]",
  },
  // International: "+", its URL-encoded form, or "00", then 8–15 digits with at
  // most a separator or a bracket between any two.
  {
    pattern: /(?:\+|%2B|\b00(?=[1-9]))\(?\d(?:(?:[\s.\-]?\(|\)[\s.\-]?|[\s.\-])?\d){7,14}/gi,
    label: "[phone removed]",
  },
  // A country code written without its "+": AU, GB, IE and NZ mobiles, AU landlines.
  {
    pattern: /\b(?:61[\s.\-]?[2-478]\d{2}[\s.\-]?\d{3}[\s.\-]?\d{3}|61[\s.\-]?[2378][\s.\-]?\d{4}[\s.\-]?\d{4}|447\d{9}|3538\d{8}|642\d{7,9})\b/g,
    label: "[phone removed]",
  },
  // National format with a trunk 0, by grouping: 02 9876 5432, 01 234 5678 —
  // then 0412 345 678, 020 7946 0958, 085 123 4567, 021 123 4567 — then
  // 07700 900123 — then 0412 34 56 78. The groupings are spelled out because a
  // looser "0 and nine more digits" also takes a date with a time after it.
  { pattern: /(?<!\w)\(?0\d\)?[\s.\-]?\d{3,4}[\s.\-]?\d{4}\b/g, label: "[phone removed]" },
  { pattern: /(?<!\w)\(?0[1-9]\d{1,3}\)?[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}\b/g, label: "[phone removed]" },
  { pattern: /(?<!\w)\(?0[1-9]\d{3}\)?[\s.\-]\d{6}\b/g, label: "[phone removed]" },
  { pattern: /\b0[1-9]\d{2}(?:[\s.\-]\d{2}){3}\b/g, label: "[phone removed]" },
  // AU 1300 and 1800 numbers
  { pattern: /\b1[38]00[\s.\-]?\d{3}[\s.\-]?\d{3}\b/g, label: "[phone removed]" },
  // North American: (555) 123-4567, 555-123-4567, 1-555-123-4567. Separators
  // are required; ten unbroken digits are as likely a reference number.
  {
    pattern: /(?<!\w)(?:1[\s.\-])?(?:\([2-9]\d{2}\)\s?|[2-9]\d{2}[\s.\-])\d{3}[\s.\-]\d{4}\b/g,
    label: "[phone removed]",
  },
  // IPv4 addresses
  { pattern: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, label: "[IP removed]" },
  // IPv6 addresses. In a mapped ::ffff:1.2.3.4 the IPv4 rule takes the tail. Four ordered branches (most specific first, so a whole
  // address is consumed in one replacement with no trailing remnant):
  //   1. any compressed "::" form — the literal "::" never appears in a
  //      timestamp, so it's matched whole regardless of group count, including a
  //      bracketed tail like "[2001:db8::1]" (the leading \b sits after "[").
  //   2. full uncompressed: exactly 8 groups.
  //   3/4. 3–8-group runs, but only when a group actually looks like hex (see
  //      HEX_LIKE) — this rejects pure short-decimal sequences such as
  //      "1:2:3:4" and HH:MM:SS timestamps, while still catching real addresses
  //      like "2002:a05:6512:31c3".
  {
    pattern: new RegExp(
      `\\b${HEX}(?::${HEX}){0,6}::(?:${HEX}(?::${HEX}){0,6})?` +
        `|\\b(?:${HEX}:){7}${HEX}\\b` +
        `|\\b(?:${HEX}:){2,7}${HEX_LIKE}\\b` +
        `|\\b${HEX_LIKE}:(?:${HEX}:){1,6}${HEX}\\b`,
      "g",
    ),
    label: "[IP removed]",
  },
  // AU Tax File Number: 3 groups of 3 digits, or nine unbroken that check out
  { pattern: /\b\d{3}[\s\-]\d{3}[\s\-]\d{3}\b/g, label: "[TFN removed]" },
  { pattern: /\b\d{9}\b/g, label: "[TFN removed]", accept: isTaxFileNumber },
  // AU BSB: xxx-xxx
  { pattern: /\b\d{3}-\d{3}\b/g, label: "[BSB removed]" },
];

interface PiiSpan {
  start: number;
  end: number;
  label: string;
}

/**
 * Every stretch of `text` to redact, in order, overlaps merged.
 *
 * All rules read the same untouched text. Replacing one rule at a time let a
 * number that ran a few digits into its neighbour hide the start of it from
 * the neighbour's own rule, leaving the rest readable.
 */
function findSpans(text: string): PiiSpan[] {
  const found = RULES.flatMap(({ pattern, label, accept }) =>
    Array.from(text.matchAll(pattern))
      .filter((match) => !accept || accept(match[0]))
      .map((match) => ({ start: match.index, end: match.index + match[0].length, label })),
  );
  // Stable, so where two start together the earlier rule names the label.
  found.sort((x, y) => x.start - y.start);

  const merged: PiiSpan[] = [];
  for (const span of found) {
    const last = merged[merged.length - 1];
    if (last && span.start < last.end) last.end = Math.max(last.end, span.end);
    else merged.push(span);
  }
  return merged;
}

export function scrubPii(text: string): string {
  const normal = normalizeForScrubbing(text);
  let result = "";
  let from = 0;
  for (const { start, end, label } of findSpans(normal)) {
    result += normal.slice(from, start) + label;
    from = end;
  }
  return result + normal.slice(from);
}

/** Links that open a chat with the number they carry: the scammer's own. */
const CHAT_LINK = /^(?:(?:https?:\/\/)?(?:wa\.me|t\.me|(?:[a-z0-9-]+\.)?whatsapp\.com)|viber:\/\/[a-z]+)$/i;
/** Where such a link puts that number. Anything else in it is scrubbed. */
const CHAT_NUMBER = /^\/\+?\d{6,15}(?![^/?#])|(?<=[?&](?:phone|number)=)(?:\+|%2B)?\d{6,15}(?![^&#])/i;

/**
 * Redacts a link's personal details while keeping what identifies the scam.
 *
 * A phishing link routinely carries its recipient — `?email=you@example.com` —
 * and the reporter is that recipient. The host is left exactly as written: it
 * is the thing being reported, and when it is a bare IP address scrubPii would
 * redact it. A chat link keeps its number for the same reason; without it every
 * reported wa.me link would read the same.
 */
export function scrubUrlPii(url: string): string {
  const parts = /^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(url);
  if (!parts) return scrubPii(url);
  const [, scheme = "", authority, rest] = parts;
  // Everything before the last "@" is a username, not part of the host.
  const at = authority.lastIndexOf("@");
  const user = at < 0 ? "" : `${scrubPii(authority.slice(0, at))}@`;
  const host = authority.slice(at + 1);
  const kept = CHAT_LINK.test(scheme + host) ? CHAT_NUMBER.exec(rest) : null;
  if (!kept) return scheme + user + host + scrubPii(rest);
  const after = rest.slice(kept.index + kept[0].length);
  return scheme + user + host + scrubPii(rest.slice(0, kept.index)) + kept[0] + scrubPii(after);
}

/**
 * The substrings scrubPii would redact, in order of appearance.
 *
 * Exposed for callers that must reason about *which* identifiers a text
 * contains rather than just removing them — the eval corpus check requires each
 * one to be declared by hand, so a victim's address can never ride along inside
 * a case that declared only the scammer's.
 *
 * Reported from the patterns themselves rather than by diffing scrubbed output
 * against the original: replacements change the string's length, so diffing can
 * only re-locate a span by guessing at surrounding context, and two adjacent
 * redactions then merge into one span.
 *
 * Two matches that overlap are reported as the one span scrubPii redacts.
 *
 * Spans are reported in NORMALISED form, so for input containing fullwidth
 * digits or zero-width separators a returned span is not a literal substring
 * of the input — "０４１２…" is reported as "0412…". That is
 * the useful answer rather than a leak: these report what scrubPii redacts,
 * and it redacts the normalised form. A caller comparing against hand-declared
 * identifiers should declare them in normal ASCII.
 */
export function findPii(rawText: string): string[] {
  // Scanned against the same normalized text scrubPii actually redacts —
  // reporting spans from the raw input would miss exactly the fullwidth/
  // zero-width evasions normalization exists to catch.
  const text = normalizeForScrubbing(rawText);
  return findSpans(text).map(({ start, end }) => text.slice(start, end));
}

// Headers that identify the reporter's own mailbox or expose the delivery path
// (relay hostnames + IPs, including IPv6). Stripped before the content is shown,
// stored, or published — none are needed to assess the scam.
//
// `Received` is included: the chain records every relay the message passed
// through, leaking the recipient's mail infrastructure and IP addresses. We do
// NOT strip `Authentication-Results` — its SPF/DKIM/DMARC verdicts are scam
// evidence and carry no recipient PII.
const REPORTER_HEADER_NAMES = [
  "delivered-to",
  "x-original-to",
  "x-forwarded-to",
  "x-google-original-to",
  "received",        // full relay chain — hostnames + IPs (incl. IPv6)
  "x-received",
  "x-originating-ip",
  "received-spf",    // carries client-ip of the relay; the spf verdict is
                     // preserved separately via Authentication-Results
];

// A header and all of its folded continuation lines (lines beginning with
// whitespace belong to the header above them). `m` so ^ matches each line; the
// continuation run `(?:\r?\n[ \t][^\n]*)*` swallows folded values like a
// multi-line Received chain.
const REPORTER_HEADER_RE = new RegExp(
  `^(?:${REPORTER_HEADER_NAMES.join("|")})\\s*:[^\\n]*(?:\\r?\\n[ \\t][^\\n]*)*\\r?\\n?`,
  "gim",
);

// Strip reporter/delivery headers, scoped to the HEADER BLOCK only. Several
// header names (notably "received") are also ordinary English words, so running
// the regex over the whole message would silently delete body prose like
// "Received: your parcel could not be delivered." We split headers from body at
// the first blank line, scrub only the header side, and stitch the original
// separator + verbatim body back on. Header-only input (no blank line) scrubs
// the whole thing. We re-split here (rather than via splitHeadersBody) so the
// exact CRLF-or-LF separator is preserved on reconstruction.
export function stripReporterHeaders(raw: string): string {
  const idx = raw.search(/\r?\n\r?\n/);
  if (idx === -1) return raw.replace(REPORTER_HEADER_RE, "");
  const sep = raw.slice(idx).match(/^\r?\n\r?\n/)?.[0] ?? "\n\n";
  const headerBlock = raw.slice(0, idx);
  const body = raw.slice(idx + sep.length);
  return headerBlock.replace(REPORTER_HEADER_RE, "") + sep + body;
}
