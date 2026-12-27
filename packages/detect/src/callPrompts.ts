// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whether a message asks the reader to ring, and whether it only offers a number
// in case they have questions.
//
// Decides nothing about points: see `signals/callAsks`.

import { hasDialableNumber } from "./dialableNumber";

/**
 * The generic "ring us" prompt. "Do you recall us meeting?" is not one. Only that
 * word is left out, so "Pleasecall us", run together, still counts.
 */
const CALL_PROMPT = /(?<!\bre)call\s+(back|now|us|this number)/i;

/**
 * "Call us on the number on the back of your card" is what a bank should say and
 * no use to a scammer, so it is not a prompt to ring them. Not trusted when the
 * message gives a number as well.
 */
function withoutCardNumberAdvice(text: string): string {
  if (hasDialableNumber(text)) return text;
  return text.replace(
    /\bcall (?:us|now|back)\b[^.!?\n]{0,30}\bnumber (?:shown |printed )?on (?:the back of )?your (?:[a-z]{1,12} )?card\b/gi,
    " ",
  );
}

/** Whether the message asks the reader to ring. */
export function asksYouToCall(text: string): boolean {
  return CALL_PROMPT.test(withoutCardNumberAdvice(text));
}

/**
 * "Any questions? Call us on …": a number offered in case it is wanted.
 *
 * Questions and queries only. "Need help?" is left out, because it follows an
 * invented problem as readily as a real one. The lookahead turns an offer back
 * into a demand: a purpose ("to cancel", "to verify"), a hurry, a threat, or a
 * payment card to have ready. Ordinary help is none of these: opening hours,
 * "before we close", "before your visit", "before your account closes for the
 * move", "have your Medicare card handy". It reads past the full stops of a
 * number written "1.888.555.0147".
 */
const QUESTIONS_CALL_US =
  /\b(?:questions?|quer(?:y|ies)|enquiries)\b(?: about [^.?!\n]{1,40})?[?,:;.]? {0,2}(?:please )?call us\b(?!(?:[^.!?\n]|\.(?=\d)){0,80}\b(?:now|immediately|urgently|asap|today|within|(?:before|or) your account (?:is |gets |will be )?(?:clos|expir|block|suspend|lock|stop|cancel)\w*\b(?! (?:for (?:the|your) (?:\w{1,12} )?(?:move|switch|transfer)|at your request|as you|when you|once you)\b)|have your (?:(?:bank|credit|debit|payment)(?: or (?:credit|debit))? card|card (?:number|details)|16[- ]digit)|to (?!\d|(?:mon|tue|wed|thu|fri|sat|sun))[a-z]))/gi;

/**
 * Something routine of the reader's own has been arranged: "your redelivery is
 * booked", "your new card has been posted".
 *
 * Both halves are needed. On the verb alone, "disconnection is scheduled for
 * Friday" and "a login from Leeds is confirmed" were routine.
 *
 * A list of what qualifies rather than of what does not. Naming the alarming
 * claims instead let every unlisted one through: "HMRC: there is a warrant in
 * your name. Any questions call us on …" fell from 45 to 0. A notice missing
 * from this list keeps the score it always had.
 */
const ROUTINE_NOTICE =
  /\byour\b[^.!?\n]{0,40}\b(?:direct debit|appointment|booking|(?:re)?delivery|engineer|card|tariff|plan|policy|mail|redirection|statement|letter)\b[^.!?\n]{0,30}\b(?:(?:is|are|been|now)\s+(?:set up|booked|scheduled|rescheduled|arranged|confirmed|posted)|in the (?:mail|post)|(?:starts?|begins?)\s+(?:on\b|today|tomorrow|mon|tue|wed|thu|fri|sat|sun))/i;

/**
 * A reason to ring at once, which makes the number beside it the hook even in a
 * message that also reads as routine: "your order of $899 is confirmed" is the
 * callback lure without its disown clause. "Your direct debit" is not here, and
 * "a new direct debit" is: the first is what a genuine confirmation confirms,
 * the second is news to the reader.
 */
const REASON_TO_RING =
  /\b(?:charged|debited|placed|processed|authori[sz]ed|approved|purchased?|orders?|transactions?|subscriptions?|refund(?:ed)?|rebate|compensation|owed?|owing|overdue|unpaid|debt|arrears|penalty|fine|new (?:direct debit|standing order|payee|device|login)|payee|fraud|suspicious|unusual|warrant|arrest|court|police|legal|investigat(?:ed|ion)|hearing|cut off|cancel(?:led|lation)?)\b/i;

/** What can be arranged in someone's name. */
const ARRANGEMENT =
  "(?:account|agreement|appointment|booking|cancellation|card|change|code|contract|cover|debit|deliver(?:y|ies)|details?|device|e?sim|engineer|item|letter|loan|mail|order|password|payment|plan|policy|product|purchase|redeliver(?:y|ies)|redirection|refund|(?:auto-?)?renewal|replacement|request|reservation|reset|service|signator(?:y|ies)|statement|subscription|switch|tariff|transaction|transfer|upgrade|visit|withdrawal)s?";

/** Where such a sentence is a hook: it stops there, sends the reader to somebody, or alarms them. */
const HOOKS = String.raw`\b(?:(?: \w{1,12}){0,2}\s{0,3}(?:[.!?\n]|$)|[^.!?\n]{0,40}?\b(?:act fast|call|contact|get in touch|let us|phone|reply|report|respond|ring|speak|tell|at risk|block(?:ed)?|compromised|freeze|frozen|fraud\w*|hacked|misused|(?:cannot|can['’]?t|do(?:n['’]?t| not)|must not|never) (?:\w{1,12} )?(?:delete|disregard|ignore)|not (?:be )?safe|some(?:body|one)(?: else)? (?:could|has|is|may|might)|stolen|unauthori[sz]ed|unsafe)\b)`;

/**
 * "If you did not request this, tell us", "Didn't order it?", "You never made
 * this booking". Asked or supposed, never just said: "you did not make your
 * last payment" and "you did not ask for paper bills, so" are news of the
 * reader's own. And only as a hook: "if you did not request it, your GP
 * referred you" explains itself.
 */
const DISOWNED = (() => {
  const not = String.raw`(?:did(?:n['’]?t| not)|never) (?:\w{1,12} )?`;
  const ask = String.raw`(?:request|ask|order|appl(?:y|ied)|arrange|authori[sz]e|book|recogni[sz]e|submit(?:ted)?|sign(?:ed)? up)(?:e?d)?(?: for)?`;
  const made = "ma[kd]e";
  const stops = String.raw`\s{0,3}(?:[,.;:!?)–—\n]|- |$)`;
  const it = String.raw`(?:${ask}(?: (?:this|that|it|these|those|them|one|any of (?:this|these|it)|such an? \w{1,12})|(?=${stops}))|set (?:this|that|it) up|${made} (?:this|that|these|those))`;
  const thisThing = String.raw`(?:${ask}|${made}) (?:this|that|these|those) (?:\w{1,12} ){0,2}${ARRANGEMENT}`;
  const aThing = String.raw`(?:${ask} (?:the|your|an?|any)|${made} (?:the|an?|any)) (?:\w{1,12} ){0,2}${ARRANGEMENT}`;
  const sentenceEnds = String.raw`\s{0,3}(?:[.!?\n]|$)`;
  const supposed = String.raw`\bif (?:[^.!?\n]{0,40} )?you (?:[^.!?\n]{0,30} (?:and|but|or) )?${not}`;
  // "Never" has to be followed by a past tense: "Never request a code by text" is advice.
  const begins = String.raw`(?:^|[.!?\n])\s{0,3}(?!never (?!(?:\w{1,12} )?(?:\w{2,12}ed|made)\b))`;
  return [
    supposed + `(?:${it}|${aThing})` + HOOKS,
    supposed + String.raw`(?:(?:ask|request|apply)(?:ed)? to (?:change|close|move|reset|switch|transfer|update|withdraw)|(?:try to )?(?:sign|log)(?:ged|ed)? in)` + HOOKS,
    begins + not + it + stops,
    begins + "you " + not + it + sentenceEnds,
    begins + "(?:you )?" + not + thisThing + sentenceEnds,
    begins + "(?:you )?" + not + aThing + String.raw`\s?\?`,
  ].map((source) => new RegExp(source, "i"));
})();

/** The reader's own doing, said before or after it. */
const AS_YOU_ASKED = String.raw`(?:as (?:you(?:['’]ve| have)? )?(?:asked|requested|instructed)|your (?:\w{1,12} )?(?:instructions?|move|request)|redirect(?:ion|ed)|change of address|you(?:['’](?:re|ve)| are| have)? (?:just |recently )?mov(?:ed|ing))`;

/**
 * News of something the reader did not do: a sign-in, a card sent elsewhere, or
 * being asked whether it was them.
 *
 * Each has an everyday neighbour that must stay out. "Once you have logged in",
 * "logged in from the app", "a new address, as you asked", "your new address"
 * and "we did not book a time" are all in genuine notices.
 */
const NOT_YOUR_DOING = [
  /\b(?:an?|new|recent|another|failed) (?:sign|log)[- ]?in (?:to your account|from|on(?! our\b)|at|attempt|was)\b/i,
  /\b(?:someone|somebody)(?: else)? (?:has |have )?(?:just )?(?:signed|logged) in\b/i,
  /(?<!\b(?:once|when(?:ever)?|after|if|until|unless|while|sure|soon as) (?:you(?:['’](?:ve|re)| have| are)? )?)\b(?:signed|logged) in from\b(?! (?:your|our|the (?:\w{1,12} ){0,2}(?:app|page|portal|site|website))\b)/i,
  new RegExp(
    String.raw`(?<!\b${AS_YOU_ASKED}\b[^.!?\n]{0,60})\b(?:sent|posted|mailed|delivered) (?:it |them )?to (?:a (?:new|different)|another) (?:\w{1,12} )?address\b` +
      String.raw`(?![^.!?\n]{0,30}\b(?:you(?:['’]ve| have)? (?:added|asked|changed|chose|entered|gave|given|nominated|picked|provided|registered|requested|told|updated)|of your cho(?:ice|osing)|nearby|${AS_YOU_ASKED})\b)`,
    "i",
  ),
  /\bif (?:this|that|it) (?:was|is)(?:n['’]?t| not) you\b|\b(?:not|wasn['’]?t) you\?/i,
  ...DISOWNED,
  new RegExp(String.raw`\bdo(?:n['’]?t| not) recogni[sz]e (?:this|that|it|the (?:\w{1,12} ){0,2}(?:${ARRANGEMENT}|activity|(?:log|sign)[- ]?in))${HOOKS}`, "i"),
];

/** Being told to do nothing. "Do not ignore this" is the opposite. */
const NO_ACTION =
  String.raw`(?:(?<!\b(?:not|never|don['’]?t|can['’]?t|cannot) (?:afford to |just |simply )?)\b(?:ignore|disregard|delete)\b` +
  String.raw`|\bno (?:further )?action\b(?! (?:has|have|was|yet|will|may|can|could)\b)` +
  String.raw`|\bno (?:further |other )?(?:steps?|response|reply) (?:is |are )?(?:needed|required|necessary)\b` +
  String.raw`|\b(?:do(?:n['’]?t| not) (?:need|have) to|no need to|need(?:n['’]?t| not)) (?:do (?:anything|a thing)|take any (?:further )?action|reply|respond)\b` +
  String.raw`|\b(?:please|just|simply|can|need(?: to)?) do nothing\b` +
  String.raw`|\bnothing (?:else |more |further )?(?:(?:that )?you (?:need|have) |for you )?to do\b` +
  String.raw`|\bnothing (?:else |more |further )?(?:(?:is )?(?:needed|required)|(?:will |has )?changed?s?)\b|\bno (?:worries|problem)\b` +
  String.raw`|\b(?:reply|text) stop\b(?! (?:to (?:block|dispute|freeze|report|reverse|secure)|and)\b)|\bunsubscribe\b)`;

/** The rest of a clause, up to being told to ring or tell someone. */
const NOT_RINGING = String.raw`(?!\b(?:call|ring|phone|contact|tell|let)\b)[^.!?\n]`;

/**
 * "If you did not request this, please ignore this message" sends nobody to the
 * phone, whichever way round it is put. "If you did not request this, call us"
 * does.
 */
const NOTHING_TO_DO = new RegExp(
  [
    String.raw`\bif (?:you|this|that|it)\b(?:${NOT_RINGING}){0,60}?${NO_ACTION}`,
    String.raw`\b(?:did(?:n['’]?t| not)|never|not|wasn['’]?t) (?:${NOT_RINGING}){1,40}\?\s{0,2}(?:${NOT_RINGING}){0,30}?${NO_ACTION}`,
    // Stops at a second "if": "ignore this if it was you, if it wasn't …".
    String.raw`${NO_ACTION}(?:(?! - | if |[,;–—])${NOT_RINGING}){0,40} if (?:you|this|that|it)\b(?:(?! - | if |[,;–—])${NOT_RINGING}){0,50}`,
  ].join("|"),
  "gi",
);

/** An amount. "Pounds" needs three digits, because parcels are weighed in them. */
const AMOUNT =
  /[£$€]\s?\d|\b\d[\d,.]{0,12}\s?(?:[£$€](?!\w)|(?:(?:us|australian|canadian|nz) )?dollars\b|(?:euros?|quid|bucks|usd|aud|nzd|cad|gbp|eur)\b)|\b\d[\d,]{2,9}(?:\.\d{2})?\s?pounds\b|\b(?:usd|aud|nzd|cad|gbp|eur)\s?\d/i;

/** Money about to go. "Will leave your account on 3 January" is an ordinary notice. */
const MONEY_GOING =
  /\b(?:leav(?:e|es|ing)|(?:taken|deducted|withdrawn) from) your (?:\w{1,12} ){0,2}account (?:today|tonight|now|(?:with)?in (?:the next |an? )?(?:\d{1,2} )?(?:hours?|hrs?|minutes?|mins?))\b/i;

/** Both are reasons to ring too, except what a direct debit of the reader's own takes. */
const OWN_DIRECT_DEBIT = /\byour direct debit\b/i;

/** Mail programs wrap a line at about 76 characters, wherever that falls. */
const unwrapped = (text: string) => text.replace(/ ?\r?\n(?=[a-z])/g, " ");

/** The message with each "any questions, call us" taken out. */
export function withoutQuestionOffers(text: string): string {
  return unwrapped(text).replace(QUESTIONS_CALL_US, " ");
}

/**
 * Is every call prompt here only an offer to answer questions about something
 * routine?
 *
 * Such a number is ordinary on a bill or a booking, but the generic row scored
 * it 20, and that row then settled the sender's own name: "Royal Mail: your
 * redelivery is booked for Friday. For any queries call us on …" read as
 * likely_scam (65). Decides only whether the row waits for other evidence,
 * never whether it is recorded.
 */
export function onlyOffersToAnswerQuestions(written: string): boolean {
  const text = unwrapped(written);
  return (
    ROUTINE_NOTICE.test(text) &&
    !REASON_TO_RING.test(text) &&
    !NOT_YOUR_DOING.some((news) => news.test(text.replace(NOTHING_TO_DO, " "))) &&
    (OWN_DIRECT_DEBIT.test(text) || !(AMOUNT.test(text) || MONEY_GOING.test(text))) &&
    !CALL_PROMPT.test(withoutQuestionOffers(text))
  );
}
