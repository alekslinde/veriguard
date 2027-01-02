// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A small fee: a few dollars of "customs", "redelivery" or "processing",
// attached to a payment demand. The money is not the point. The amount is chosen
// to be too small to argue with, so the card details entered to pay it are the
// actual take.
//
// The size test is what carries the signal, which is why this is a rule of its
// own rather than another urgencyWords entry. A large sum reads as a scam to
// most people unaided and trips the other money rules; $2.15 is the one that
// gets paid without a second thought.
//
// Genuine messages are full of small fees too: parking, a card surcharge, a
// line on a receipt. So the looser readings below also ask whether something
// waits on the payment.

import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

/** Above this, "too trivial to question" stops holding. */
const MOST = 20;

// The amount must be matched WHOLE. A pattern that reads a prefix inverts the
// rule: "$1,250.00" matched as "$1" and "$1500" as "$15", so the largest demands
// were the ones flagged as too small to question. Hence the lookahead, which
// rejects a following digit, and a comma or period only when a digit follows it:
// "$3.20." ending a sentence and "$3.20, payable today" still match.
//
// Deliberately does NOT require a currency symbol to be adjacent ("a fee of
// 2.15" and "$2.15 customs fee" are the same lure), but it does require a
// decimal or a symbol somewhere, since a bare "2" in prose is usually a count.
//
// Much of Europe writes "€2,99" or "2,99 €". A comma counts only beside a symbol.
const AMOUNT = String.raw`(?:[$£€]\s?\d{1,2}(?:[.,]\d{2})?|\b\d{1,2},\d{2}(?=\s?€)|\b\d{1,2}\.\d{2})(?![.,]?\d)`;
const FIRST_AMOUNT = new RegExp(`(${AMOUNT})(,?)`);
/** An amount that is the fee itself: "$2.15 customs fee", "a fee of $2.15". */
const FEE_AMOUNT = new RegExp(
  String.raw`(${AMOUNT})(?:\s+[\w-]+){0,2}\s+fees?\b|\bfees?(?:\s+(?:of|is|due))?[\s:,(]{1,3}(${AMOUNT})`,
  "gi",
);

const isSmall = (amount: string): boolean => {
  const value = parseFloat(amount.replace(",", ".").replace(/[^\d.]/g, ""));
  return value > 0 && value <= MOST;
};

// The framing must be a DEMAND, not a line item. "delivery fee $3.99" on a food
// order and "monthly service fee" on a subscription name a cost the reader has
// already agreed to; the lure asks them to pay something now to release something
// they are waiting on. So the bare "<word> fee" alternative is limited to the
// deliverable-release vocabulary, and the everyday billing words are accepted
// only alongside an explicit pay or release ask. Without this split a Netflix
// renewal notice scored 20/suspicious carrying the lure flag.
const RELEASE_FEE =
  /\b(?:customs|import|admin(?:istration)?|clearance|release|redelivery|re-?delivery|processing|small)\s+fees?\b/i;
const BILLING_FEE = /\b(?:delivery|shipping|handling|service)\s+fees?\b/i;
const PAYMENT_ASK = /\b(?:pay|paid|payment|settle|clear|release|unlock|confirm)\b/i;

const demandsFee = (text: string): boolean =>
  RELEASE_FEE.test(text) ||
  (BILLING_FEE.test(text) && PAYMENT_ASK.test(text)) ||
  /\bfees?\s+(?:of|is|due)\b/i.test(text) ||
  /\bpay\b[^.]{0,40}\bfees?\b/i.test(text) ||
  /\bfees?\b[^.]{0,40}\bpay\b/i.test(text);

/** The same "pay … fee", read across the point in "$2.50". */
const PAY_CENTS_FEE =
  /\bpay\b(?:[^.]|\.(?=\d)){0,40}\bfees?\b|\bfees?\b(?:[^.]|\.(?=\d)){0,40}\bpay\b/i;

const WAITING =
  /\b(?:parcels?|packages?|shipments?|consignment|customs|depot|(?:re-?)?deliver\w*|re-?book|reschedul\w*|on\s+hold|held|releas\w+|unlock\w*|locked|reactivat\w*|restor\w+|refunds?|compensation|prize|reward|winnings?|claim|tolls?|unpaid)\b/i;

/**
 * Whether something of the reader's is held or owed, or promised once they pay.
 *
 * The fee's own name doesn't count, or every "delivery fee" would be a delivery
 * that waits.
 */
const somethingWaits = (text: string): boolean =>
  WAITING.test(text.replace(EVERY_BILLING_FEE, " "));
const EVERY_BILLING_FEE = new RegExp(BILLING_FEE.source, "gi");

/**
 * The first amount is small, and it is demanded.
 *
 * A comma after the amount, or a "pay … fee" with cents in it, is as common in
 * "The court hire is $15.00, and there is no booking fee if you pay in cash" and
 * "pay the $5.50 parking fee in the app". Those two count only when something
 * waits.
 */
function demandsSmallAmount(message: string): boolean {
  const text = message.replace(NO_FEE, " ");
  const [, amount, comma] = FIRST_AMOUNT.exec(text) ?? [];
  if (amount === undefined || !isSmall(amount)) return false;
  if (!comma && demandsFee(text.replace(EVERYDAY_FEE, " "))) return true;
  return (demandsFee(text) || PAY_CENTS_FEE.test(text)) && somethingWaits(text);
}

/** "No fee is due", "no booking fee". Not "no delivery until the fee is paid". */
const NO_FEE = /\bno\s+(?:(?!until|unless|before|if|when|without)[a-z]+\s+)?fees?\b/gi;

/** Fees people pay every day, and a surcharge for how they pay. These count only when something waits. */
const EVERYDAY_FEE =
  /\b(?:booking|parking|entry|court|hire|card|selling|seller|listing|monthly|annual|yearly|membership|subscription)\s+fees?\b(?:[^.!?\n]{0,20}\bif\s+you\s+pay\b)?/gi;

/** Fees that only a held parcel has, so no shop puts them on a receipt. */
const HELD_PARCEL_FEE = /\b(?:customs|clearance|release|re-?delivery)\s+fees?\b/i;

/**
 * A small fee is demanded beside other amounts.
 *
 * There it is usually a line on a bill: "Total $85.00, including a $4.95
 * processing fee". So the small amount has to be the fee itself, and the word
 * "pay" has to be there, since a receipt says "payment received" about a parcel
 * on its way. A late fee is a warning and not a demand.
 */
const demandsFeeBesideOthers = (text: string): boolean =>
  (HELD_PARCEL_FEE.test(text) || (/\bpay\b/i.test(text) && somethingWaits(text))) &&
  [...text.matchAll(FEE_AMOUNT)].some(
    ([whole, before, after]) => isSmall(before ?? after) && !/\blate\b/i.test(whole),
  );

export const SMALL_FEE_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "fee.small",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        demandsSmallAmount(ctx.original) || demandsFeeBesideOthers(ctx.original),
        "Asks you to pay a small fee — the amount is kept low so that you don't question it. What they really want is your card details",
      ),
  },
];
