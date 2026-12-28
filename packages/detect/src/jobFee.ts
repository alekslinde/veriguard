// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A job you have to pay for: "you have been selected for the role, pay the $45
// registration fee to secure your position" (#652). Nigeria's EFCC disowned a fake
// recruitment exam with a ₦3,354 "processing fee" in December 2026, and the FTC
// describes the same trick in the US.
//
// Decides nothing about points: see `signals/upfrontFee`.
//
// What the payment is called hardly matters: a uniform, a medical, a badge, software,
// a bond for the bed. So the rule asks two things, and not for a list of fees:
//
//   · The reader is given paid work. A job they already have doesn't count, nor
//     does a shift, some leave or a loan that was approved.
//   · The reader is told to pay an exact sum, or a fee, to whoever is writing.
//
// The way the money is asked for says more than any wording. Employers don't take
// money from new staff by gift card, crypto or a transfer to somebody's phone, so
// when a message names one of those, a looser mention of the work is enough.
//
// Genuine offers are full of money, and a new starter does have costs. What tells
// those apart is who is paid and how the sum is put: wages, an estimate ("usually
// around $90"), a cost claimed back, and a fee paid to the office that issues a
// licence are all set aside before looking for the demand.

import { sentences } from "./signals/shared";

const CODE = "(?:usdt?|aud|nzd|cad|sgd|gbp|eur|ngn|kes|zar|inr|php|kshs?|rs|[nrps])";
/** In the money of any region covered, however it is written: "N3,354", "Rs 500", "45 dollars". */
const AMOUNT =
  `(?:(?:\\b(?:nz|us|s|a|c)\\$|[$£€₦₹₱]|\\b${CODE}\\b|\\b${CODE}(?=[\\d$]))\\s?\\$?\\d[\\d,.]{0,9}k?` +
  `|\\b\\d[\\d,.]{0,9} ?(?:dollars?|pounds?|euros?|quid|naira|rupees|shillings|rand|pesos|bucks|bob|${CODE})\\b|\\b\\d[\\d,.]{0,9}/[-=])`;
/** Money that isn't asked for: a wage, a range, or an estimate of what something costs elsewhere. */
const NOT_A_PRICE = new RegExp(
  `${AMOUNT}(?:\\s?(?:-|–|to)\\s?${AMOUNT})?\\s?(?:(?:per|an?|each|/|p)\\s?)(?:hour|hr|h|day|night|shift|pay period|fortnight|week|wk|month|mth|m|mile|km|year|yr|annum|a)\\b` +
    `|${AMOUNT}\\s?(?:-|–|to|and)\\s?${AMOUNT}` +
    `|\\b(?:around|about|approximately|approx\\.?|roughly|usually|typically|normally|up to|between|rising to)\\s${AMOUNT}` +
    `|${AMOUNT} (?:hourly|daily|weekly|monthly|yearly|hr|base)\\b` +
    `|\\b(?:salary|wages?|earn(?:ing)?s?|pay rate|(?:net|first|week['’]s) pay|paid at|bonus|allowance|honorarium|stipend|commission|ctc)\\b(?! (?:account|fee))[^.!?\\n]{0,15}${AMOUNT}` +
    `|${AMOUNT}(?: [\\w-]+){0,2} (?:salary|bonus|allowance|stipend|voucher|assignment)\\b`,
  "gi",
);

const JOB = "(?:job|role|position|post|vacancy|employment|(?:job|work|nanny|au pair|control) placement|placement as|internship|traineeship|learnership|gig|recruitment|worker|driver|cleaner|caregiver|carer|packer|clerk|officer|guard|assistant|attendant|receptionist|operator|cabin crew|ground staff|trainee|mystery shopper|deployment|packing|typing|data entry)(?! licen[cs]e)";
const GIVEN =
  "(?:selected|short-?listed|approved|accepted|chosen|picked|recruited|successful|offer(?:ed|ing)?|appointed|qualified|passed|guaranteed|reserved|secured|finali[sz]ed|confirmed|confirm your appointment)";
/** The reader is given work: in one sentence, so an approved loan and a job elsewhere don't add up. */
const OFFERS = [
  /\b(?:you(?:['’]re| are| have been|['’]ve been)|u r|ur|u are|got|get) (?:now )?hired\b|\bhired (?:for|as)\b/i,
  /\b(?:offer|appointment|joining) letter\b|\bjob offer\b|\bappointment as\b/i,
  new RegExp(`\\b(?:you|u)(?:['’]ve| have)? (?:just )?(?:got|landed) the [^.!?\\n]{0,40}\\b(?:${JOB}|shift)\\b|\\bgot (?:you|u) (?:the|a) [^.!?\\n]{0,30}\\b(?:${JOB}|shift)\\b`, "i"),
  new RegExp(`\\b${JOB}(?:['’]s\\b|\\b[^.!?\\n]{0,40}\\bis) (?:already |practically )?yours\\b`, "i"),
  new RegExp(`\\b${JOB}\\b[^.!?\\n]{0,40}\\b(?:is|are|been) (?:confirm|approve)\\b`, "i"),
  new RegExp(`\\b(?:have you(?: start)?|approved you|our pick|hired you) (?:as|for)\\b[^.!?\\n]{0,50}\\b${JOB}\\b`, "i"),
  new RegExp(`\\b${GIVEN}\\b[^.!?\\n]{0,80}\\b${JOB}s?\\b|\\b${JOB}s?\\b[^.!?\\n]{0,60}\\b${GIVEN}\\b`, "i"),
  /\b(?:recruitment|job) application\b[^.!?\n]{0,30}\brequires?\b/i,
  new RegExp(`\\byour (?:laptop|equipment|uniform|(?:starter )?kit|badge|contract|visa|work permit)\\b[^.!?\\n]{0,40}\\b${JOB}\\b`, "i"),
  /\byour successful interview\b/i,
  /\bwelcome (?:aboard|to the team)\b/i,
];

const COST = "(?:fees?|charges?|deposit|bond|levy|(?:security|processing|refundable) amount)";
const PAY =
  "(?<!\\b(?:we|we['’]ll|will|they|i|i['’]ll|he|she|members|company) )(?<!\\be-)(?<!\\b(?:bank|money|wire) )(?:pay|send|transfer|remit|submit|deposit|sort|lodge|bank through|flick|top up|gcash|gpay|paynow|payid|venmo|zelle|revolut|cash app)(?!:| (?:is|of|rate|rises?|starts|dates?|slips?|days?|periods?)\\b)";
/** What a recruiter says the fee is for. A licence or a visa application has a real fee, and isn't here. */
const PRETEXT =
  "(?:registration|processing|uniform|training|medical|admin\\w*|activation|placement|onboarding|kit|equipment|orientation|security|joining|commitment|verification|clearance|screening|vetting|background|booking|documentation|paperwork|file|starter|refundable|holding|agency|form|badge|materials|commission|insurance|bonding|courier|deposit)";
/** The reader is told to pay the writer. */
const DEMANDS = [
  new RegExp(`\\b${PAY}\\b[^.!?\\n]{0,40}${AMOUNT}`, "i"),
  new RegExp(`\\b${PAY}\\b[^.!?\\n]{0,30}\\b(?:registration|processing|training|uniform|medical|application|form|admin|activation|visa|joining) ${COST}\\b`, "i"),
  new RegExp(`${AMOUNT}[^.!?\\n]{0,60}\\b(?:must be paid|to be paid|payable(?! only)|sent to|send (?:it )?to me|(?:is|are) (?:required|needed|mandatory)|upfront|up front|in advance|pending|due (?:by|now|today|before))\\b`, "i"),
  new RegExp(`\\b(?:once|until|when|as soon as|after|if|unless|without)\\b[^.!?\\n]{0,50}${AMOUNT}[^.!?\\n]{0,50}\\b(?:received|sent|paid|clear(?:s|ed)|arrives|lands|given away|cancelled)\\b`, "i"),
  new RegExp(`\\b(?:only|just) needs? ${AMOUNT}|\\brequires? (?:an? )?${AMOUNT}[^.!?\\n]{0,20}\\b${COST}\\b`, "i"),
  new RegExp(`\\b${PRETEXT} (?:[\\w-]+ ){0,2}${COST}(?: (?:of|is))?:? ${AMOUNT}|${AMOUNT} (?:[\\w-]+ ){0,3}${PRETEXT} (?:[\\w-]+ ){0,2}${COST}\\b`, "i"),
  new RegExp(`\\b(?:we|you|you['’]ll|agency) (?:just |only |also |will )?(?:needs?|require) (?:an? |(?:a )?payment of )?${AMOUNT}`, "i"),
  new RegExp(`${AMOUNT}[^.!?\\n]{0,60}\\b(?:pay|send|transfer|paynow|gcash)(?: it)? (?:now|half|today|before|first|here|to|into|on|via|by|me)\\b`, "i"),
  new RegExp(`\\b(?:buy|purchase)\\b[^.!?\\n]{0,60}(?:\\bgift cards?\\b|\\bfrom (?:us|me|our)\\b)`, "i"),
];

const PRICE = new RegExp(AMOUNT, "i");
/** "The training kit is $55. Pay today." */
const PAY_THAT = /^\W*(?:please |kindly )?(?:pay|transfer|paynow|gcash|gpay|send (?:it|half|via|by|to|through|(?:the )?(?:payment|money)))\b/i;

/** The reader is starting work, said any way at all. Enough only beside a payment employers don't use. */
const STARTING =
  /\b(?:hired|(?:on|onto|to) (?:the|our) (?:\w+ )?roster|onboard\w*|deploy(?:ed|ment)|joining date|candidature|short-?list\w*|recruiter|(?:new|remote) (?:hires?|employees?|starters?|recruits?)|successful (?:applicants?|candidates?)|(?:offer|appointment|joining|posting) letter|offer attached|first (?:shift|pay|paycheck|paycheque|wages?|salary|payout|assignment|task|manuscript)|work(?:ing)? from home|job (?:is|confirmed|starts)|you get the job|got (?:you|u) \d+ hrs|(?:warehouse|cleaning|driving|security|kitchen) (?:shift|job) (?:starts|is)|(?:can|will|to) start (?:as|work)|offer you|(?:casting|staffing|recruitment|modelling|model|talent|employment|cleaning) (?:agency|team|management)|extra booking)\b/i;
/** Ways to pay a person, not a business. */
const PERSONAL_PAYMENT =
  /\b(?:zelle|venmo|cash ?app|paypal|revolut|payid|osko|paynow|gcash|gpay|google pay|phonepe|paytm|upi|m-?pesa|paybill|till number|opay|interac|e-?transfer|eft|cash send|e-?wallet|bitcoin|btc|usdt|crypto|wallet address|(?:gift|steam|recharge|prepaid(?: visa)?) cards?|voucher number|money order|western union|moneygram|money transfer|demand draft|bank transfer|(?:bsb|iban|sort code):? (?=[\dA-Z]*\d))\b/i;

const ASKED_FOR = new RegExp(`\\b(?:${PAY}|${COST}|need|purchase|buy|cover|(?:e-?transfer|eft|paypal|bank) (?:it|me|to))\\b`, "i");
/** Money on its way to the reader, however it travels. */
const INCOMING =
  /\b(?:will be|has been|have been|was|i['’]ve|just|(?:is|are)|you(?:['’]ll| will)(?: be)?) (?:paid|receive|received|credited|transferred|refunded|reimbursed|sent you|went out)\b|\b(?:salar(?:y|ies)|rate|wages?) (?:is|are)\b|\bpayments? (?:via|by) [^.!?\n]{0,30}\bwithin\b/i;

/** Asked by nobody, paid by somebody else, or taken out of the wages. */
const NOT_ASKED =
  /(?<!\bif you (?:do )?)\b(?:never|not|cannot|can['’]?t|don['’]?t(?! forget)|won['’]?t|doesn['’]?t|didn['’]?t) (?:\w+ ){0,3}(?:pay|send|charge|ask|need|require|collect|deduct|cover)s?\b|\b(?:free|no|nothing to|zero)\b[^.!?\n]{0,30}\b(?:fees?|charges?|costs?|deposit|payment|pay|buy)\b|\b(?:we|company|employer|school|bank|agency)(?:['’]ll| will| have| has)? (?:(?:also|already|happily) )?(?:pays?|paid|covers?|covered|sponsors?|reimburse|refund)\b(?! you)|\bpaid for by us\b|\b(?:deduct\w*|(?:come|take[ns]?) (?:\S+ ){0,5}out of|from your (?:first |next )?(?:salary|pay|wages?|paycheck|paycheque)|salary sacrifice|relocation|sign(?:ing)?[- ]on|surcharge|will be paid to you|met (?:from|by)|optional|expenses?|receipts?|claim back|reimburse the company|get back when you return (?:it|them)|overpaid)\b/i;
/** Paid to whoever issues the check or licence. */
const PAID_ELSEWHERE =
  /\b(?:direct(?:ly)?|yourself)\b[^.!?\n]{0,40}\b(?:to|from|with|at|through) (?:the|any) (?!hr\b|manager|recruit)|\bpay (?:\w+ ){0,3}direct(?:ly)?\b(?! to (?:me|us|the (?:hr|manager)))|\b(?:pay|to|from|with|at|through|by) (?:them|their|the|any)(?: \w+){0,4} (?:board|registry|register|council|institute|regulator|police(?! check)|ministry|embassy|consulate|provider|website|union)\b|\bpay their\b|\bpayable to them\b|\bat the (?:counter|cashier|front desk)\b|\bgov\.\w+\b|\bmygov\w*|\b(?:service (?:nsw|victoria|sa)|ahpra|disclosure scotland|home affairs|department of|tafe)\b|\b(?:licen[cs]e|application) fee (?:is|of)\b|\bgovernment fee\b/i;
/** Life at work, which costs a little and isn't the price of the job. */
const STAFF_LIFE = /\b(?:(?<!third[- ])party|dinner|canteen|gift for|collection for|union|dues|lunch is|pizza|braai|drinks|farewell|present|tickets|owe|pay you back|netball|club|(?:monthly|weekly|annual|yearly|term) (?:fees?|rent)|treasurer|locker|parking|late (?:fees?|cancel\w*)|cancellations?|raffle|tab|rental bond)\b/i;

/** Something else that is held by a deposit, or a job somebody else has. */
const ANOTHER_STORY =
  /\b(?:volunteer\w*|tuition|enrol?ment (?:fee|deposit)|pupils?|(?:my|your) (?:son|daughter|child)|guardian|from your family|tenancy|landlord|(?:your|our|the) (?:quote|estimate)|final bill|pay me after|members|conference|abstract|childcare|practicum|(?:roofing|bathroom|kitchen|building|plumbing|repair|moving) job (?:is|has)|job (?:is |was |has been )?(?:booked|scheduled|completed|done)|secure (?:your|the) job(?! offer)|your (?:new|current) (?:job|role)|your (?:job|vacancy) (?:post|posting|ad|advert|advertisement|listing)|never (?:ever )?(?:charges?|asks? (?:\w+ ){0,3}(?:for )?(?:money|payment|(?:any )?fees?))|auditions?|callbacks|i got the|my (?:police check|start date|new job)|not a job)\b/i;

/** Whether the message offers the reader a job and has them pay for it. */
export function asksFeeForJob(text: string): boolean {
  if (ANOTHER_STORY.test(text)) return false;
  // The full stop in "Rs. 500" doesn't end a sentence.
  const said = sentences(text.replace(/\b(rs|kshs?)\.\s?(?=\d)/gi, "$1 "));
  const offered = said.some((s) => OFFERS.some((offer) => offer.test(s)));
  if (!offered && !STARTING.test(text)) return false;
  const asked = said
    // "No experience needed, just pay $45": the excuse stops where the demand starts.
    .flatMap((s) => s.replace(NOT_A_PRICE, " ").split(/;|,? (?=(?:but|just|you only|we only)\b)/i))
    .filter((s) => !NOT_ASKED.test(s) && !PAID_ELSEWHERE.test(s) && !STAFF_LIFE.test(s));
  return asked.some((s, i) => {
    const next = asked[i + 1] ?? "";
    if (PRICE.test(s) && !INCOMING.test(`${s} ${next}`) && ASKED_FOR.test(`${s} ${next}`) && PERSONAL_PAYMENT.test(`${s} ${next}`)) return true;
    return offered && (DEMANDS.some((demand) => demand.test(s)) || (PRICE.test(s) && PAY_THAT.test(next)));
  });
}
