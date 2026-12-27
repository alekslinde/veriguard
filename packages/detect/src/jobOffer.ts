// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Job offers no employer makes: a day's pay for an hour's work, commission for
// rating hotels or products, and vague online work anyone can do. They open the
// task scam, where the "work" pays out twice and then asks for a deposit.
//
// Decides nothing about points: see `signals/jobOffers`.
//
// Genuine near-misses decided the wording. A contractor's recruiter does text
// "remote, £450 a day, interested?", so high pay alone is not enough: the hours
// have to be tiny, or the work done in spare time. A hotel does ask guests for a
// rating, and may give points for one, so a rating has to earn commission or
// daily pay.

const DAY_RATE =
  /[£€$]\s?(\d{2,4})(?:\s?(?:-|–|to)\s?[£€$]?\s?(\d{2,4}))?\s?(?:(?:a|per|each|every)\s|\/\s?)?(?:day|daily)\b/gi;
const TINY_HOURS =
  /\b\d{1,3}(?:\s?(?:-|–|to)\s?\d{1,3})?\s?min(?:ute)?s? (?:a|per|each) day\b|\b(?:1|2|one|two|1-2|one to two|an) hours? (?:a|per|each) day\b|\b(?:in|during) your (?:spare|free) time\b|\b(?:from|on|with|using) (?:just )?your (?:own )?phone\b/i;

const RATING_WORK =
  /\b(?:rat(?:e|ing)|review(?:ing)?|lik(?:e|ing)|boost(?:ing)?|optimi[sz](?:e|ing))\b[^.!?\n]{0,30}\b(?:hotels?|products?|apps?|restaurants?|videos?|merchants?|stores?|listings?|films?|movies?)\b/i;
const PAID_FOR_IT =
  /(?<!\bno )\bcommissions?\b|\bpaid (?:daily|per (?:task|review|rating|order))\b|\b(?:daily|same[ -]day) (?:pay|payouts?|payments?|income|salary|wages?)\b/i;
/** Someone is being recruited, rather than told how a shop's reviews work. */
const RECRUITS_YOU =
  /\b(?:reply|text|message|contact|whats ?app|telegram|training|interested|hiring|recruit\w{0,4}|part[- ]time|join|start(?:ing)? (?:today|now))\b|\byou will (?:be )?\w+ing\b/i;

/** Whether the text offers a day's pay for next to no work, or pay for ratings. */
export function offersEasyMoneyJob(text: string): boolean {
  if (RATING_WORK.test(text) && PAID_FOR_IT.test(text) && RECRUITS_YOU.test(text)) return true;
  if (!TINY_HOURS.test(text) || !RECRUITS_YOU.test(text)) return false;
  return [...text.matchAll(DAY_RATE)].some(([, low, high]) => Number(high ?? low) >= 150);
}

/**
 * What the recruiting half of a task scam says. A real job ad may use any one of
 * these, so it takes two.
 */
const ONLINE_WORK = [
  /\brate\s+products\b/i,
  /\bsimple\s+tasks?\b/i,
  /\bearn\s+\$?\d+/i,
  /\bno\s+experience\s+required\b/i,
  /\bonline\s+tasks?\b/i,
  // Counted once, "flexible" or not: one phrase must not make up both.
  /\bwork\s+from\s+home\b/i,
];

/**
 * A job offer with pay no unskilled job has, no experience needed, and a reply
 * rather than an application.
 *
 * Agencies really do text "£110 a day, no experience needed, reply YES", so the
 * pay decides: 200 a day in pounds or euros, 400 in dollars, where casual work
 * can pay 250, or a range whose top is at least double its bottom.
 */
function offersUnrealisticPay(text: string): boolean {
  if (!/\bno (?:prior |previous )?(?:experience|skills?|qualifications?) (?:is |are )?(?:needed|required|necessary)\b/i.test(text)) return false;
  if (!/\b(?:reply|text(?: back)?|message|respond)\b(?! stop\b)|\bwhats ?app\b/i.test(text)) return false;
  const pay = /([£€$])\s?(\d{2,4})(?:\s?(?:-|–|to)\s?[£€$]?\s?(\d{2,4}))?\s?(?:(?:a|per|each|every)\s|\/\s?)?(?:day|daily)\b/gi;
  for (const [, currency, low, high] of text.matchAll(pay)) {
    const top = Number(high ?? low);
    if (top >= (currency === "$" ? 400 : 200) || (high && top >= 2 * Number(low))) return true;
  }
  return false;
}

/** Whether the text offers online work in the words task scams use, or for pay no such job has. */
export function offersVagueOnlineWork(text: string): boolean {
  return ONLINE_WORK.filter((sign) => sign.test(text)).length >= 2 || offersUnrealisticPay(text);
}
