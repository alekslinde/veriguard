// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Telling a warning about a scam from a scam with a warning in it.
//
// Banks, police and regulators describe a scam in the scam's own words, so a rule has
// to stay quiet on "scammers say your loan is approved, then ask for a fee". But the
// scam can say "Beware of scammers." as well, and a reader can type "Is this a scam?"
// above what they paste. Asked of the whole message, either one switched the rule off.
//
// So only the sentences that warn are set aside, and the rule reads what is left. A
// lure still makes its demand there. A warning has nothing left to demand, because
// the sentences around it are set aside too when they tell the same story: "They ask
// you to…", "Texts saying…", "Never send…".
//
// A message without a warning comes back as it was, so this can only bring a row back,
// never take one away.

/**
 * The message calls itself a scam, as a reader or a regulator does after quoting one.
 * No lure does. "If anyone else calls, it is a scam" is one a lure does say, so the
 * sentence has to start here.
 */
const CALLS_ITSELF_A_SCAM =
  /^\W*(?:this|it|that)(?:['’]s| is) (?:a|an|another) (?:\w+ ){0,2}(?:scam|fraud|hoax)\b(?! (?:alert|warning|notice|prevention|protection|check|team|department))/i;

const REPORTS = "(?:say|ask|tell|claim|want|offer|promise|pretend|threaten|pose|demand)(?:s|ed|ing)?|said|told";
const MESSAGES = "(?:texts?|messages?|emails?|letters?|calls?|callers?)";

/** What a scammer does, told by somebody else. A lure speaks for itself: "we", "I", "pay". */
const TELLS_THE_STORY = [
  new RegExp(
    `^\\W*(?:then |later |next |often |usually |sometimes )?(?:they|he|she|someone|somebody|victims?|people|(?:an?|the) (?:scammer|fraudster|caller|sender|landlord|buyer|seller|stranger)s?)\\b[^.!?\\n]{0,40}\\b(?:${REPORTS})\\b`,
    "i",
  ),
  // Not "Text me" or "Call us with", which is the lure asking.
  new RegExp(
    `^\\W*(?:(?:an?|any|the|these|such|some) ${MESSAGES}|texts|messages|emails|letters|calls|callers)\\b[^.!?\\n]{0,40}\\b(?:${REPORTS}|with)\\b`,
    "i",
  ),
  new RegExp(`\\b${MESSAGES} (?:saying|claiming|asking|telling|that (?:say|claim|ask|tell)s?)\\b`, "i"),
  // "It" is often the lure's own money or parcel: "it is ready once you pay".
  /^\W*(?:then )?it (?:then |will |may )?(?:asks?|tells?|wants?|demands?)\b/i,
  /^\W*(?:then )?you (?:get|receive|see) an? (?:\w+ )?(?:text|message|email|letter|call)\b/i,
  /^\W*(?:then )?you(?:['’]re| are) (?:then |later |usually |often )?(?:asked|told)\b/i,
  /\bnot (?:from|sent by) us\b|\b(?:is|are) (?:always )?(?:fakes?|fraudulent)\b|\bthere (?:is|are) no (?:mandatory|required|urgent|such)\b/i,
  // Not a bare "scammers", which a lure says as well: "we got it back from the scammers".
  /\b(?:scam|fake|phishing|fraudulent) (?:texts?|messages?|emails?|calls?|callers?|letters?|sites?|websites?)\b/i,
  /^\W*(?:please )?(?:never|always (?:ring|call|phone|check|verify|confirm))\b/i,
];

const QUOTED = /[\w,:] ?["“][^"“”\n]{1,300}["”]/g;
const BOUNDARY = /[.!?;…]["'”’)]{0,2}(?=\s|$)|[a-z][.!?](?=[A-Z])|\n/g;
/** Mail wraps at about 70 characters. A short line that ends is a line of its own. */
const WRAPS_FROM = 40;

/** The sentences, each with the space around it, so that joining them gives the text back. */
function split(text: string): string[] {
  // "Texts saying "Your loan is ready. Pay the fee." are fake" is one sentence.
  const quoted = [...text.matchAll(QUOTED)].map((q) => [q.index, q.index + q[0].length - 1] as const);
  const parts: string[] = [];
  let start = 0;
  let lineStart = 0;
  let quote = 0;
  for (const mark of text.matchAll(BOUNDARY)) {
    const end = mark.index + mark[0].length;
    if (mark[0] === "\n") {
      const wrapped = mark.index - lineStart >= WRAPS_FROM && /[a-z]/.test(text.charAt(end));
      lineStart = end;
      if (wrapped) continue;
    } else if (mark.index - lineStart <= 4 && /^\s*\d+$/.test(text.slice(lineStart, mark.index))) {
      // The number of a list item: "2. Your loan is approved".
      continue;
    }
    while (quote < quoted.length && quoted[quote][1] < mark.index) quote++;
    const inQuote = quote < quoted.length && quoted[quote][0] < mark.index;
    // The end of the quote ends the sentence only when a new one follows.
    const closes = inQuote && end > quoted[quote][1] && /^\s+[A-Z]/.test(text.slice(end, end + 5));
    if (inQuote && !closes) continue;
    parts.push(text.slice(start, end));
    start = end;
  }
  parts.push(text.slice(start));
  return parts.filter((part) => part !== "");
}

const LIST_ITEM = /^\s*(?:[-*•·]|\d{1,2}[.)])\s?/;

/**
 * The message without its warnings, for a rule to read instead of the whole of it.
 *
 * `warns` is what the rule takes for a warning. Where nothing matches it, this returns
 * the text unchanged.
 */
export function withoutWarnings(text: string, warns: RegExp): string {
  if (!warns.test(text)) return text;
  const parts = split(text);
  if (parts.some((part) => CALLS_ITSELF_A_SCAM.test(part))) return "";
  let listed = false;
  return parts
    .map((part) => {
      if (part.trim() === "") return part;
      const inList = listed && LIST_ITEM.test(part);
      const aside = inList || warns.test(part) || TELLS_THE_STORY.some((story) => story.test(part));
      // "Common scams:" and the lines below it.
      listed = inList || (aside && /:\s*$/.test(part));
      // The full stop keeps the sentences on either side apart.
      return aside ? ".\n" : part;
    })
    .join("");
}
