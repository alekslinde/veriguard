// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Pay a little first, to get something or to avoid something (probed
// 2026-12-24). Four stories around one demand:
//
//   · A prize that needs postage, tax or a fee before it is sent.
//   · A loan or grant that is approved, once you pay something up front.
//   · A job that is yours, once you pay for the registration, the uniform or the
//     check (#652). What tells it from a new starter's real costs is in `jobFee`.
//   · Removal from the country, unless a charge is settled.
//
// Lost money that has been "found" is the same trick, and is scored beside the
// other held-money rules in `checkSms`.
//
// Each story needs its demand in the same message. Shops charge postage, lenders
// charge fees out of the loan, and immigration offices do charge for
// applications, so none of the words count alone. "Free postage" and "nothing to
// pay" are not demands, and neither is a warning.
//
// ## Why 35
//
// The weight the held-money rules carry, for the same trick. It warns alone, and
// one more row (a link, a deadline, prize wording) makes it a likely scam. A bare
// number, so the email discount never applies.

import { asksFeeForJob } from "../jobFee";
import type { SignalDef } from "../signalRegistry";
import { asksReaderToPay } from "./moneyAsk";
import { row, said, sentences, WARNS_OF_SCAM } from "./shared";
import { withoutWarnings } from "./warnings";

export const PRIZE_FEE_FLAG = "Says you won something, but you have to pay to get it";
export const LOAN_FEE_FLAG = "Offers you a loan or grant, but you have to pay first";
export const JOB_FEE_FLAG = "Offers you a job, but you have to pay to get it";
export const REMOVAL_FEE_FLAG = "Threatens to remove you from the country unless you pay";

const COST =
  "(?:fees?|charges?|costs?|postage|shipping|delivery|handling|processing|customs|admin(?:istration)?|tax(?:es)?|duty|insurance|deposit|premium|payment|instal?lment)";
const AMOUNT = "[$£€]\\s?\\d|\\b\\d[\\d,.]{0,9} ?(?:dollars|pounds|euros?)\\b";

/** The reader is told to pay a cost: "send the first insurance payment", "we just need $9.95 for postage". */
const DEMANDS = [
  new RegExp(`\\b(?:pay|send|transfer|cover|settle)\\b[^!?\\n]{0,40}\\b${COST}\\b`, "i"),
  new RegExp(`\\b(?:need|require)s?\\b[^!?\\n]{0,15}(?:${AMOUNT})[^!?\\n]{0,20}\\b${COST}\\b`, "i"),
  new RegExp(`\\b${COST}\\b[^!?\\n]{0,30}\\b(?:must be|needs to be|has to be|is|are) (?:paid|settled|required|due|payable)\\b`, "i"),
  new RegExp(`\\b(?:${COST}) of (?:${AMOUNT})`, "i"),
];
/** No demand, or somebody else's. */
const NOT_A_DEMAND =
  /\b(?:free|no|without|includ(?:es|ed|ing)|zero) (?:\w+ )?(?:fees?|charges?|costs?|postage|shipping|delivery|payment)\b|\b(?:postage|shipping|delivery|fees?) (?:is|was|are|were) (?:free|included|on us|covered|refunded)\b|\bnothing to pay\b|\b(?:never|not|don['’]?t|won['’]?t|doesn['’]?t|didn['’]?t) (?:\w+ ){0,3}(?:pay|send|charge|ask|need|require)\b|\bwe(?:['’]ll| will)? (?:pay|cover)\b/i;

const WON =
  /\b(?:you(?:['’]ve| have)?|your (?:(?:mobile|phone|cell|lucky|ticket) )?(?:number|name|entry|ticket|email)(?: address)?) (?:has |have |was |were |is )?(?:been )?(?:won|win|the winner|a winner|drawn|selected|chosen|picked)\b|\byou (?:came|placed|finished) (?:first|second|third|1st|2nd|3rd)\b|\byour (?:prize|winnings)\b|\byou(?:['’]re| are) (?:one of |among )?(?:\w+ ){0,4}winners?\b/i;
const PRIZE = /\b(?:prizes?|draw|raffle|lottery|sweepstakes?|competition|giveaway|contest|winnings|winners?)\b/i;

const CREDIT = "(?:loan|grant|credit line|line of credit|mortgage|funding)";
const APPROVED = new RegExp(
  `\\b${CREDIT}\\b[^.!?\\n]{0,40}\\b(?:approved|granted|ready|accepted|guaranteed)\\b|\\b(?:approved|selected|qualified|eligible) for (?:a|an|the|your)\\b[^.!?\\n]{0,30}\\b${CREDIT}\\b`,
  "i",
);
/**
 * The payment comes before the money, which a real lender never asks. "First" is
 * not here: every loan has a first repayment.
 */
const PAY_FIRST =
  /\bto (?:receive|release|get|unlock|activate|access|claim) (?:it|them|the|your)\b|\bbefore (?:we|the|your|it)\b[^.!?\n]{0,30}\b(?:releas\w{0,3}|send|sent|transfer\w{0,3}|paid out|deposit(?:ed)?)\b|\b(?:upfront|up[ -]front|in advance)\b/i;

const REMOVAL =
  /\b(?:be|being|face|facing|avoid) (?:deport(?:ed|ation)|removed from the (?:country|uk|us|usa)|removal from the (?:country|uk|us|usa))\b|\b(?:visa|(?:residence|work) permit|immigration status|green card|right to (?:stay|remain)) (?:will be|is being|is about to be|has been|is due to be) (?:\w+ )?(?:cancel+ed|revoked|terminated|withdrawn)\b/i;
/** Being taken away counts where the message is about being allowed to stay. */
const TAKEN_AWAY = /\b(?:detain(?:ed)?|arrest(?:ed)?|take you into custody|taken into custody|sent (?:back )?home)\b/i;
const RIGHT_TO_STAY =
  /\b(?:visa|immigration|residen(?:ce|cy) (?:permit|status|card)|green card|work permit|right to (?:stay|remain)|border (?:force|agency|protection))\b/i;
/** "Your study permit will be revoked", "removal proceedings start tonight". */
const STATUS_LOST =
  /\b(?:visa|(?:study|work|student|residence) permit|residen(?:ce|cy)|immigration|i-94|right to (?:stay|remain)|green card)\b[^!?\n]{0,70}\b(?:cancel+(?:ed|ation)|revoked|terminated|invalid|withdrawn|removed|removal|deport\w*)\b|\bdeportation (?:order|notice|proceedings)\b|\bremoval (?:order|proceedings|from the (?:state|country))\b/i;
const threatensRemoval = (text: string): boolean =>
  REMOVAL.test(text) || STATUS_LOST.test(text) || (TAKEN_AWAY.test(text) && RIGHT_TO_STAY.test(text));
const RIGHT_NOW = /\b(?:now|immediately|today|tonight|within \d+ (?:hours?|minutes?|days?)|before \d{1,2}(?: ?[ap]m)?)\b/i;
const UNLESS_PAID = new RegExp(
  `\\b(?:unless|until|or|avoid|to stop|prevent)\\b[^!?\\n]{0,80}\\b(?:${COST}|fine|penalty|pay|paid|settle|settled)\\b|\\b(?:pay|settle)\\b[^!?\\n]{0,60}\\b(?:to (?:avoid|stop|prevent|keep|remain|stay|lift|clear|resolve|cancel|halt)|or)\\b|\\bif (?:you (?:do not|don['’]?t|fail to|refuse to)|(?:it|this|the \\w+) (?:is not|isn['’]?t)) (?:pay|paid|settle|settled)\\b`,
  "i",
);

const WHOLE_COST = new RegExp(`\\b${COST}\\b`, "i");
/** Sentence by sentence, so "free postage" excuses only the sentence it is in. */
const demandsPayment = (text: string): boolean =>
  asksReaderToPay(text, WHOLE_COST) || sentences(text).some((s) => !NOT_A_DEMAND.test(s) && DEMANDS.some((demand) => demand.test(s)));

export const UPFRONT_FEE_SIGNALS: readonly SignalDef[] = [
  {
    id: "upfront.prize",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        WON.test(text) && PRIZE.test(text) && demandsPayment(text),
        `${PRIZE_FEE_FLAG} — a real prize costs nothing to receive. The small payment is the scam, and it often leads to bigger ones or hands over your card details. If you didn't enter, you didn't win.`,
      );
    },
  },
  {
    id: "upfront.loan",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        APPROVED.test(text) && PAY_FIRST.test(text) && demandsPayment(text),
        `${LOAN_FEE_FLAG} — a real lender takes its fees out of the loan or adds them to the repayments. If you pay first, the loan never comes. Look the lender up on your financial regulator's register.`,
      );
    },
  },
  {
    id: "upfront.job",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        asksFeeForJob(withoutWarnings(said(ctx), WARNS_OF_SCAM)),
        `${JOB_FEE_FLAG} — a real employer pays you, and doesn't charge for registration, training or a uniform before you start. If a job needs a licence or a police check, you pay the office that issues it, not the recruiter. Look up the employer yourself and ask if the job is real.`,
      ),
  },
  {
    id: "upfront.removal",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    // Says how immigration offices behave, which can change.
    kind: "epistemic",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        threatensRemoval(text) &&
          (UNLESS_PAID.test(text) || (RIGHT_NOW.test(text) && asksReaderToPay(text))),
        `${REMOVAL_FEE_FLAG} — immigration offices don't cancel a visa or remove people over an unpaid charge in a message. Fear is the point, so you pay before checking. Log in to your official immigration account, or ask a registered adviser.`,
      );
    },
  },
];
