// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The fake-transaction callback, as a value (D1 / #463; Scamwatch "fake purchase
// callback scams" alert; Which? 13 May, 1 Jun, 26 Aug and 21 Sep 2026; Kent
// Fraud Alert System, May 2026).
//
// A message claims a payment, order, direct debit, standing order or credit
// application has gone through, invites the reader to disown it, and gives a
// number to ring "to cancel" or "if this wasn't you". The person who answers is
// the scammer, posing as the bank's or retailer's fraud team. The fake
// *subscription* email is a separate, stricter rule, `signals/fakeBill` (#102).
//
// ## The gate
//
// A completed transaction, a disown clause and a prompt to call, with no link
// and no pointer to the reader's own channels, unless the number is only offered
// for questions on something routine. Each alone is ordinary: receipts
// state transactions, helplines give numbers, and genuine fraud alerts ask "was
// this you?". The corpus it was measured against, both sides, is
// `__tests__/fixtures/callbackSms.ts`.
//
// ## Why 30, and why it declines the email discount
//
// A genuine notice can use the identical template, and no text-only signal tells
// them apart, so the row alone stops at `suspicious`. A bare number, so the
// email body pass's 0.7 never applies: discounted, a $1,249.00 PayPal lure
// scored 21 by email and 30 by SMS.
//
// ## The rows that stand down
//
// The rows about calling (`signals/callAsks`) read the same facts, so scoring them
// too counts one observation twice. This one supersedes them. On email it is
// scored after the body pass they belong to, so that pass asks it as well and
// leaves out its row: see `scoredElsewhere` on `addKeywordSignals`.

import { onlyOffersToAnswerQuestions, withoutQuestionOffers } from "../callPrompts";
import type { Context, Hit, SignalDef } from "../signalRegistry";

/** Opening words of the row. Exported for the tests that assert the wording. */
export const CALLBACK_SMS_FLAG = "Says you paid for something, and gives a number to call";

/**
 * A completed transaction: "has been charged/debited/placed/…". Not a future
 * one — "payment is due", or "will be debited" without "today", is an upcoming
 * bill rather than the claim that money has already moved.
 */
const TRANSACTION_ASSERTED = [
  /\b(has been|have been|was|is)\s+(charged|debited|authorised|authorized|placed|processed|set up|approved)\b/i,
  /\bwill be debited\b.{0,20}today\b/i,
  /\b(a )?new (direct debit|standing order)\b.{0,40}(has been )?set up\b/i,
  // The bare participle ("Payment of $220.00 processed for invoice #4471").
  /\b(payment|purchase|order|transaction)\b.{0,10}\bof\b.{0,20}\bprocessed\b/i,
];

/**
 * Real disown language — "if this wasn't you", "if you did not authorise this" —
 * not the bare words "to cancel". Those are routine on any recurring bill: with
 * them accepted, an Origin Energy receipt scored likely_scam (50), as did a
 * Netflix renewal, a gym debit and a charity donation.
 *
 * The accepted cost is the lure with no disown clause ("$499.99 will be debited…
 * To cancel call…"), which nothing separates from Origin Energy's receipt. A
 * gate that cannot tell them apart should fire on neither.
 */
const DISOWN_CLAUSE =
  /\bif\s+(this\s+(wasn.t|was\s+not)\s+you|you\s+did\s+not\s+(make|place|authori[sz]e)\s+this|you\s+do(n.t)?\s+(not\s+)?recognise\s+this(\s+payment)?|you\s+did\s+not\s+authori[sz]e\s+this)\b/i;

const CALL_VERB = [
  /\bcall\b.{0,25}\bto\s+(cancel|reverse|stop|dispute)\b/i,
  /\bto\s+cancel\b.{0,15}\bcall\b/i,
  /\bcall\b.{0,15}\b(us|now|back|this\s+number)\b/i,
  /\bcall\b.{0,20}\d/i,
];

/**
 * A genuine fraud team directs the reader to their own card, app or online
 * banking. "Log into internet banking to check, or call…" counts as well as the
 * two fixed phrases: that Westpac wording once scored suspicious.
 */
const PROTECTIVE_WORDING = [
  /\bofficial\s+app\b|\bback\s+of\s+your\s+card\b/i,
  /\b(log\s?in|log\s+into|logging\s+in)\b.{0,20}\b(internet\s+banking|the\s+app|online\s+banking|your\s+account\s+online)\b/i,
];

const LINK = /https?:\/\/|www\.|\.[a-z]{2,}\//i;

/** Any way of sending the reader to a number. */
const NUMBER_TO_RING = /\b(?:call|contact|dial|phone|ring)\b.{0,25}\d/i;

/**
 * "Your direct debit has been set up. If this was not you, please ignore this
 * message. Any questions, call us on …" has every part of the lure, but tells
 * whoever disowns it to do nothing and gives the number only for questions.
 *
 * Any other way to the phone still counts: "ignore this, or ring … to stop it" is
 * the lure again, with a courtesy added.
 */
function numberIsOnlyForQuestions(text: string): boolean {
  if (!onlyOffersToAnswerQuestions(text)) return false;
  const rest = withoutQuestionOffers(text);
  return !NUMBER_TO_RING.test(rest) && !CALL_VERB.some((p) => p.test(rest));
}

/** Whether the text, as submitted, passes the whole gate described above. */
export function isTransactionCallback(text: string): boolean {
  const any = (patterns: readonly RegExp[]) => patterns.some((p) => p.test(text));
  return (
    any(TRANSACTION_ASSERTED) &&
    DISOWN_CLAUSE.test(text) &&
    any(CALL_VERB) &&
    !LINK.test(text) &&
    !any(PROTECTIVE_WORDING) &&
    !numberIsOnlyForQuestions(text)
  );
}

export const CALLBACK_SMS_SIGNALS: readonly SignalDef[] = [
  {
    id: "callback.transaction",
    reads: ["original"],
    // Not free text: `checkCustom` has never run this gate, and what it would do
    // there has not been measured.
    channels: ["sms", "email"],
    weight: 30,
    supersedes: ["call.questions", "call.prompt", "call.exchange"],
    kind: "structural",
    evaluate: (ctx: Context): Hit[] =>
      isTransactionCallback(ctx.original)
        ? [
            {
              text: `${CALLBACK_SMS_FLAG} — the number goes to the scammer, not to your bank or the shop. Don't call it. Open the company's official app or website yourself instead.`,
              source: "message",
            },
          ]
        : [],
  },
];
