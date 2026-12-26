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

import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

/** Above this, "too trivial to question" stops holding. */
const MOST = 20;

// The amount must be matched WHOLE. A pattern that reads a prefix inverts the
// rule: "$1,250.00" matched as "$1" and "$1500" as "$15", so the largest demands
// were the ones flagged as too small to question. Hence the lookahead, which
// rejects a following digit or comma, and a period only when a digit follows it:
// "$3.20." ending a sentence still matches.
//
// Deliberately does NOT require a currency symbol to be adjacent ("a fee of
// 2.15" and "$2.15 customs fee" are the same lure), but it does require a
// decimal or a symbol somewhere, since a bare "2" in prose is usually a count.
const AMOUNT = /(?:[$£€]\s?(\d{1,2}(?:\.\d{2})?)|\b(\d{1,2}\.\d{2}))(?![\d,]|\.\d)/;

/** Whether the first amount in the message is small enough not to be questioned. */
function namesSmallAmount(text: string): boolean {
  const found = AMOUNT.exec(text);
  const amount = parseFloat(found?.[1] ?? found?.[2] ?? "");
  return amount > 0 && amount <= MOST;
}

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

const demandsFee = (body: string): boolean =>
  RELEASE_FEE.test(body) ||
  (BILLING_FEE.test(body) && PAYMENT_ASK.test(body)) ||
  /\bfees?\s+(?:of|is|due)\b/i.test(body) ||
  /\bpay\b[^.]{0,40}\bfees?\b/i.test(body) ||
  /\bfees?\b[^.]{0,40}\bpay\b/i.test(body);

export const SMALL_FEE_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "fee.small",
    reads: ["original", "body"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        namesSmallAmount(ctx.original) && demandsFee(ctx.body),
        "Asks you to pay a small fee — the amount is kept low so that you don't question it. What they really want is your card details",
      ),
  },
];
