// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Job offers no employer makes: a day's pay for an hour's work, and commission
// for rating hotels or products. Both open the task scam, where the "work" pays
// out twice and then asks for a deposit.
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
