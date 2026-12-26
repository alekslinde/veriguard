// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { labelsOf } from "@/lib/quotedEmail";

// Redacts structured PII from free-text descriptions before public exposure.
// Covers patterns with reliable regex shapes. A name is removed where an
// email's own layout marks it; anywhere else, names and street addresses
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
//
// Every format character goes, not a list of them: copying a number out of a
// phone's contacts wraps it in text-direction marks. U+20E3, with or without a
// variation selector, is what turns "4" into a keycap emoji.
const INVISIBLE_RE = /\p{Cf}|[\u{FE0E}\u{FE0F}]?\u{20E3}/gu;

function normalizeForScrubbing(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE_RE, "");
}

/** Digits of every script Unicode keeps in one UTF-16 unit, such as Arabic. */
const OTHER_DIGIT_RE = /(?![0-9\u{10000}-\u{10FFFF}])\p{Nd}/gu;
const isDigit = (code: number) => /\p{Nd}/u.test(String.fromCharCode(code));

/** Unicode keeps each script's ten digits together, 0 first. */
function asciiDigit(char: string): string {
  let value = 0;
  while (value < 9 && isDigit(char.charCodeAt(0) - value - 1)) value++;
  return String(value);
}

/**
 * The text the rules are matched against: every hyphen is "-", every full stop
 * "." and every digit ASCII. En and em dashes stay, because "$150–400" is a
 * range and not a bank code; GAP allows them inside a phone or card number.
 * **Each replacement is one character for one**, so a match's position is the
 * same in the text that is kept, which stays as the sender wrote it.
 */
function foldForMatching(normal: string): string {
  return normal
    .replace(/[\u2010-\u2012\u2212\u2043]/g, "-")
    .replace(/\u3002/g, ".")
    .replace(OTHER_DIGIT_RE, asciiDigit);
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

const digitsOf = (text: string): number[] => Array.from(text.replace(/%20|\D/g, ""), Number);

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
// link, which is where a scam most often carries the recipient's own, and
// "%2540" is one inside a link inside a link.
const EMAIL_RULE: PiiRule = {
  pattern: /(?<![\p{L}\p{M}\p{N}._%+-])[\p{L}\p{M}\p{N}._%+-]+(?:@|%40|%2540)[\p{L}\p{M}\p{N}.-]+\.\p{L}{2,}/giu,
  label: "[email removed]",
};

/** A full stop, or the "[dot]" some people write for one. */
const DOT = "(?:\\.| ?(?:\\((?:dot|\\.)\\)|\\[(?:dot|\\.)\\]) ?)";

/** Base64 that hides an email address, as kits put the recipient's in a link. */
function hidesEmail(token: string): boolean {
  try {
    return /[\w.%+-]{1,64}@[\w-]{1,63}\.[\w.-]{2,}/.test(atob(token.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return false;
  }
}

const ACCOUNT = "(?:a/c|acc|acct|account)\\.?";
/** What an amount is counted in. */
const UNIT =
  "(?:points?|pts|coins?|credits?|miles|rewards?|tokens?|dollars?|euros?|pounds?|naira|rand|rupees|usdt?|aud|nzd|cad|gbp|eur|sgd|ngn|zar|inr|btc|eth)";
/** A day and a month, either first, and a year. As a sort code it needs naming: "12-05-26 00012345" is a date and a reference. */
const SHORT_DATE = "(?:(?:0[1-9]|[12]\\d|3[01])-(?:0[1-9]|1[0-2])|(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01]))-2[4-9]";
/** A sort code's name, however it is set out: "Sortcode:", "Sort code is", "*Sort code:*", or on the line above. */
const SORT_CODE_IS = "\\bsort ?code(?: is)?[:*\\s-]{1,5}";
/** What may stand between a sort code and its account number. */
const TO_ACCOUNT = `[\\s,;/|]{1,3}(?:(?:and |& )?${ACCOUNT}(?: ?(?:number|no|num|#))?[.:]{0,2}\\s{0,2})?`;

/** The mod-97 checksum of an IBAN. */
function isIban(match: string): boolean {
  const chars = match.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return [...(chars.slice(4) + chars.slice(0, 4))].reduce((rest, char) => {
    const value = parseInt(char, 36);
    return (rest * (value > 9 ? 100 : 10) + value) % 97;
  }, 0) === 1;
}

/** An IBAN has one length per country, which is what tells it from the words after it. */
const IBAN_LENGTHS = {
  AE: 23, AT: 20, BE: 16, BG: 22, BR: 29, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20,
  ES: 24, FI: 18, FR: 27, GB: 22, GR: 27, HR: 21, HU: 28, IE: 22, IL: 23, IS: 26, IT: 27,
  LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24,
  SA: 24, SE: 24, SI: 19, SK: 24, TR: 26,
};

// Between two groups of a number: up to three spaces, dots or dashes, "+" and
// "%20" being how a link writes a space.
const GAP = "(?:[\\s.\\-+\u2013\u2014]|%20){0,3}";
const GAP_NEEDED = "(?:[\\s.\\-+\u2013\u2014]|%20){1,3}";
/**
 * A gap this wide also stands between two unrelated numbers: "Exp 2027 - 4111 …",
 * "open 0900 - 1700". What it joins has to prove it is one number.
 */
const WIDE_GAP = /(?:[\s.\-+\u2013\u2014]|%20){2}/;
const joined = (isOne: (match: string) => boolean) => (match: string) => !WIDE_GAP.test(match) || isOne(match);
/** No card starts with 1, 7–9 or a year, and "2023 - 2024 - 2025 - 2026" passes the checksum. */
const isGroupedCard = (match: string) => /^(?:2[2-7]|[3-6])/.test(match) && isCardNumber(match);
/** No phone number written with its trunk 0 has more digits than this. */
const PHONE_DIGITS = 11;
/** "200 - 500 - 1000" is a choice of amounts. */
const isOnePhone = (match: string) =>
  digitsOf(match).length <= PHONE_DIGITS && !/^[1-9]\d*0(?:\D+\d*0)+$/.test(match);
/**
 * Where a number may start. Not inside a longer run, which is a reference or a
 * hash, unless the letters in front name what it is ("Ph0412…", "cc4111…") or
 * are a link's own encoding ("Sam%200412…").
 */
const startOf = (names: string) => `(?:(?<![A-Za-z0-9])|(?<=%[0-9A-F]{2})|(?<=(?<![A-Za-z0-9])(?:${names})))`;
// "24.03.2026 - 1430" is a date and a time, not a number starting at the month.
const PHONE_START = `${startOf("ph|phone|tel|mob|mobile|cell|fax|call|text|txt|sms|[mtp]")}(?!(?<=\\d[./-])0\\d[./-](?:19|20)\\d\\d(?!\\d))`;
const CARD_START = startOf("cc|card|visa|mc|mastercard|amex|debit|credit");
const phone = (source: string): PiiRule => ({
  pattern: new RegExp(`${PHONE_START}${source}(?![A-Za-z0-9])`, "gi"),
  label: "[phone removed]",
  accept: joined(isOnePhone),
});

// The lines that introduce a quoted or forwarded email, in English and in the
// languages its sender's mail program may use. Some write them as "*To:*".
//
// Only the words are matched in any case. Whether a line lists people turns on
// their capitals, so the rule itself cannot ignore case.
const anyCase = (words: string) =>
  words.replace(/\p{Ll}/gu, (letter) => `[${letter}${letter.toUpperCase()}]`);
const LINE = "^[> \\t*]{0,8}";
const COLON = " ?:\\*?[ \\t]{0,3}";
const COPIED_TO = anyCase(`${labelsOf("Cc")}|bcc|cci`);
const SENT_TO = `(?:${anyCase(labelsOf("To"))}|${COPIED_TO})`;
/** "Quoted from" is what a report calls the author of a quoted message. */
const HEADER = `(?:${SENT_TO}|${anyCase(`quoted from|${labelsOf("From", "Reply-To", "Date", "Subject")}`)})`;

const BLANKS = "(?:[> \\t]{0,8}\\n){0,2}";
/** A header line with a blank one under it, as rich text turns into plain. */
const ABOVE = `${LINE}${HEADER}${COLON}[^\\n]{0,300}\\n(?:[> \\t]{0,8}\\n){1,2}`;

const ADDRESS = "(?:(?:\\[?mailto:)?[^\\s<>,;:@]{1,80}@[^\\s<>,;@]{1,80}|\\[[a-z ]{1,30} removed\\])";
/** Whatever a mail program shows as somebody's name, with their address after it. */
const ADDRESSEE = `[^\\n<>,;:]{0,80}?<?${ADDRESS}>?`;
/** A name by itself. Its capitals tell it from "Final notice," or "pay today,". */
const PROPER = `["'([\u2018\u201C]?(?:[dl]['\u2019])?[\\p{Lu}\\p{Lo}][^\\s,;<>@\\d$£€!?:]{0,40}`;
const PARTICLE = "(?:al|and|bin|binti|da|de|del|della|den|der|des|di|do|dos|du|el|ibn|la|le|of|ter|van|von|y|zu|['\u2019]t|&)";
const PERSON = `(?:${PARTICLE} ){0,3}${PROPER}(?: (?:${PROPER}|${PARTICLE}|[-|]|\\([^()\\n]{1,30}\\))){0,8}`;
const PEOPLE = `(?:${ADDRESSEE}|${PERSON})(?:[,;][ \\t]{0,3}(?:${ADDRESSEE}|${PERSON})){0,20}[,;]?(?: ?<)?[ \\t]{0,3}$`;
/** Words of a letter. "Contact Barrister Example <…>," is what the scam wants done. */
const LETTER = `(?=[^\\n]{0,300}(?<![\\p{L}\\p{N}[@.+_-])(?:${anyCase("you|your|we|my|me|please|dear|account|attention|beneficiary|contact|reply|send|write|email|call|click|kindly|pay|verify|act|final|urgent|notice|immediately|greetings|suspended")})(?![\\p{L}\\p{N}@]|[.+_-][\\p{L}\\p{N}]))`;
/**
 * A list of recipients that goes on below. Its last comma announces that, or
 * the next line has the address of a name that was split. A list that ended
 * with a bare address is over. That line must not read like a letter's, unless
 * it has an address and so did the one before: "Pay Lee <…>" is a person there.
 */
const RUN_ON =
  `(?:(?:(?<=[,;<][ \\t]{0,3})\\n|\\n(?<!${ADDRESS}[ \\t]{0,3}\\n)(?=[^\\n]{0,300}<[^>\\n]{0,200}(?:@|removed\\])))[> \\t]{0,8}` +
  `(?:(?<=${ADDRESS}>?[,;][ \\t]{0,3}\\n[> \\t]{0,8})(?=[^\\n]{0,300}(?:@|removed\\]))|(?!${LETTER}))${PEOPLE}){0,20}`;
/** "To: reschedule, pay at dhl-fee.example/pay" is the scam's own instruction. */
const NO_LINK = `(?![^\\n]{0,700}(?:://|\\[scam link|\\b${anyCase("www")}\\.|\\w\\.[A-Za-z]{2,24}/))`;

// "On <date> at <time>, <name>", up to the name. The time may carry a zone, and
// Zoho puts dashes on both sides of the line. Alpine leaves out the time.
const QUOTED_AT =
  "(?<=^[> \\t-]{0,8}(?:(?:on|le) [^\\n]{4,80}\\d[:.h]\\d\\d(?: ?[ap]\\.?m\\.?)?(?: (?:(?:gmt|utc)(?:[+-]\\d{1,4})?|[+-]\\d{4}))?,?" +
  "|on [a-z]{3}, \\d{1,2} [a-z]{3} \\d{4},(?! \\d| at )) )(?![ap]\\.?m\\b|gmt|utc)";
// Mail programs wrap the line at 76 characters, wherever that falls.
const WRAP = "\\s{0,2}(?:> ?){0,3}";
const WROTE = "(?:wrote|a écrit) ?(?::|--)";
const QUOTED_NAME = "[^\\s<](?:[^\\n<]{0,80}\\n(?:> ?){0,3})?[^\\n<]{0,80}[^\\s<]";

// Order decides the label where two shapes start at the same place.
const RULES: PiiRule[] = [
  // Who an email was sent to is the reporter, by name as well as address. In a
  // text, "To:" may start an ordinary line, so it needs an address after it, a
  // header or an address on the line above, or, between blank lines, a header
  // on both sides or two above. The names may run on over further lines.
  {
    pattern: new RegExp(
      `(?<=${LINE}(?:${anyCase("to|cc|bcc")})${COLON})[^\\s<*][^\\n<]{0,200}<(?=[^>\\n]{0,200}(?:@|removed\\])|[ \\t]*$)[^\\n]{0,500}${RUN_ON}` +
        `|(?<=${LINE}(?:${HEADER}${COLON}|[^\\n]{0,200}@)[^\\n]{0,300}\\n${LINE}${SENT_TO}${COLON})${NO_LINK}[^\\s[*][^\\n]{0,700}${RUN_ON}` +
        `|(?<=${LINE}${HEADER}${COLON}(?:[^\\n]{0,300}[,;][ \\t]{0,3}\\n){1,20}[^\\n]{0,300}\\n${LINE}(?:${COPIED_TO})${COLON})${NO_LINK}[^\\s[*][^\\n]{0,700}${RUN_ON}` +
        `|(?<=${ABOVE}${LINE}${SENT_TO}${COLON})${NO_LINK}[^\\s[*][^\\n]{0,700}(?=\\n${BLANKS}${LINE}${HEADER}${COLON})` +
        `|(?<=${ABOVE}${ABOVE}${LINE}${SENT_TO}${COLON})${NO_LINK}[^\\s[*][^\\n]{0,700}`,
      "gmu",
    ),
    label: "[recipient removed]",
  },
  // "On Tue, 21 Jun 2026 at 01:00, Sam Example <…> wrote:" is them again, above
  // their own quoted reply. Without the address, "wrote:" has to end the line
  // and the name to have a capital: "On 1 June at 09:00, it wrote: pay now".
  {
    pattern: new RegExp(`${QUOTED_AT}${QUOTED_NAME}(?=${WRAP}<[^>]{3,200}>${WRAP}${WROTE})`, "gim"),
    label: "[name removed]",
  },
  {
    pattern: new RegExp(`${QUOTED_AT}${QUOTED_NAME}(?=${WRAP}${WROTE}[ \\t-]*$)`, "gim"),
    label: "[name removed]",
    accept: (name) => /^["\u201C]?\p{Lu}/u.test(name),
  },
  EMAIL_RULE,
  {
    // "Look (at) www.bank.example/login" is a sentence and a link.
    pattern: new RegExp(
      `(?<![\\w.%+-])[\\w.%+-]{1,64}(?:${DOT}[\\w.%+-]{1,64}){0,3} ?(?:\\((?:at|@)\\)|\\[(?:at|@)\\]) ?(?!www\\.)[\\w-]{1,63}(?:${DOT}[\\w-]{1,63}){1,5}(?![\\w/-]|\\.\\w)`,
      "gi",
    ),
    label: "[email removed]",
  },
  // Starts only where its run starts, so a long run is decoded once.
  { pattern: /(?<![\w+-])[\w+-]{12,}={0,2}/g, label: "[email removed]", accept: hidesEmail },
  {
    pattern: new RegExp(
      `\\b(?:${Object.entries(IBAN_LENGTHS).map(([code, n]) => `${code}\\d{2}(?:[ -]?[A-Z0-9]){${n - 4}}`).join("|")})(?![A-Z0-9])`,
      "gi",
    ),
    label: "[bank account removed]",
    accept: isIban,
  },
  // A sort code or a BSB with the account number after it. A BSB with a space
  // needs its name in front: "120 000 / 150 000" is two amounts.
  {
    pattern: new RegExp(
      `\\b(?:(?:(?<=${SORT_CODE_IS})|(?!${SHORT_DATE}[\\s,;/|]{1,3}\\d))\\d{2}[\\s-]\\d{2}[\\s-]\\d{2}${TO_ACCOUNT}(?:\\d{8}|\\d{4}[\\s-]\\d{4})` +
        `|(?<=${SORT_CODE_IS}|\\bbsb[: ]{1,3})\\d{6}${TO_ACCOUNT}\\d{6,9}` +
        `|(?:\\d{3}-\\d{3}|(?<=\\bbsb[: ]{1,3})\\d{3} \\d{3})${TO_ACCOUNT}(?:\\d{6,9}|\\d{4}[\\s-]\\d{4}|\\d{3}[\\s-]\\d{3}(?:[\\s-]\\d{3})?))\\b(?![-:]\\d)`,
      "gi",
    ),
    label: "[bank account removed]",
  },
  // An account number the text names as one, wherever its sort code is. Not a
  // date, or what the account holds: "Your account: 250000 points".
  {
    pattern: new RegExp(
      `(?:(?<=\\b${ACCOUNT} ?(?:number|no|num|#)\\.?(?: is)?[: -]{0,3})|(?<=\\b${ACCOUNT}:\\s{0,3})(?!(?:\\d{6,12}|\\d{1,3}(?: \\d{3}){1,3}) ${UNIT}\\b))` +
        "(?!20\\d\\d-\\d\\d-\\d\\d\\b)\\d(?:[ -]?\\d){5,11}(?![\\w-]|[.,]\\d)",
      "gi",
    ),
    label: "[account number removed]",
  },
  // Payment cards: 16 digits in groups of 4, Amex in 4-6-5, or unbroken.
  { pattern: new RegExp(`${CARD_START}\\d{4}(?:${GAP_NEEDED}\\d{4}){3}(?![A-Za-z0-9])`, "gi"), label: "[card removed]", accept: joined(isGroupedCard) },
  { pattern: new RegExp(`${CARD_START}3[47]\\d{2}${GAP_NEEDED}\\d{6}${GAP_NEEDED}\\d{5}(?![A-Za-z0-9])`, "gi"), label: "[card removed]", accept: joined(isGroupedCard) },
  { pattern: new RegExp(`${CARD_START}[2-6]\\d{12,18}(?![A-Za-z0-9])`, "gi"), label: "[card removed]", accept: isCardNumber },
  // AU Medicare: 4-5-1, as printed on the card
  { pattern: /\b[2-6]\d{3}[\s-]\d{5}[\s-]\d(?:[\s/-]\d)?\b/g, label: "[Medicare number removed]" },
  // US Social Security and UK National Insurance numbers
  { pattern: /\b\d{3}[\s.\-]\d{2}[\s.\-]\d{4}\b/g, label: "[SSN removed]" },
  // Unbroken, nine digits are only one when the text says so.
  {
    pattern: /(?<=\b(?:ssn|social security(?: number| no\.?)?)(?: is)?[\s:#]{0,3})\d{9}\b/gi,
    label: "[SSN removed]",
  },
  {
    pattern: /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g,
    label: "[NI number removed]",
  },
  // In lower case it also looks like an id in a link or a file name.
  { pattern: /(?<![\w/=.-])[a-ceghj-pr-tw-z]{2}\d{6}[a-d]\b(?![/.-]\w)/g, label: "[NI number removed]" },
  // International: "+", its URL-encoded form, or "00", then 8–15 digits with at
  // most a separator or a bracket between any two.
  {
    pattern: /(?:\+|%2B|\b00(?=[1-9]))\(?\d(?:(?:[\s.\-\u2013\u2014]{0,3}\(|\)[\s.\-\u2013\u2014]{0,3}|[\s.\-\u2013\u2014]{1,3}|%20)?\d){7,14}/gi,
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
  phone(`\\(?0\\d\\)?${GAP}\\d{3,4}${GAP}\\d{4}`),
  phone(`\\(?0[1-9]\\d{1,3}\\)?${GAP}\\d{3,4}${GAP}\\d{3,4}`),
  phone(`\\(?0[1-9]\\d{3}\\)?${GAP_NEEDED}\\d{6}`),
  phone(`0[1-9]\\d{2}(?:${GAP_NEEDED}\\d{2}){3}`),
  // AU 1300 and 1800 numbers
  phone(`1[38]00${GAP}\\d{3}${GAP}\\d{3}`),
  // North American: (555) 123-4567, 555-123-4567, 1-555-123-4567. Separators
  // are required; ten unbroken digits are as likely a reference number.
  phone(`(?:1${GAP_NEEDED})?(?:\\([2-9]\\d{2}\\)${GAP}|[2-9]\\d{2}${GAP_NEEDED})\\d{3}${GAP_NEEDED}\\d{4}`),
  // IPv4 addresses
  { pattern: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, label: "[IP removed]" },
  // IPv6 addresses. In a mapped ::ffff:1.2.3.4 the IPv4 rule takes the tail.
  // Four ordered branches (most specific first, so a whole address is consumed
  // in one replacement with no trailing remnant):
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
  { pattern: /\b\d{3}[\s\-]{1,3}\d{3}[\s\-]{1,3}\d{3}\b/g, label: "[TFN removed]", accept: joined(isTaxFileNumber) },
  { pattern: /\b\d{9}\b/g, label: "[TFN removed]", accept: isTaxFileNumber },
  // AU BSB: xxx-xxx
  { pattern: /\b\d{3}-\d{3}\b/g, label: "[BSB removed]" },
];

/**
 * Each rule, tried from every place a match can start. Going on from where the
 * last match ended would take "2024 4111 1111 1111" for a card and leave the
 * real one's last four digits behind it.
 */
const EVERY_START = RULES.map((rule) => ({
  ...rule,
  pattern: new RegExp(`(?=(${rule.pattern.source}))`, rule.pattern.flags),
}));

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
  const found = EVERY_START.flatMap(({ pattern, label, accept }) =>
    Array.from(text.matchAll(pattern))
      .filter(([, match]) => !accept || accept(match))
      .map(({ index, 1: match }) => ({ start: index, end: index + match.length, label })),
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
  for (const { start, end, label } of findSpans(foldForMatching(normal))) {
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
  const text = foldForMatching(normalizeForScrubbing(rawText));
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
