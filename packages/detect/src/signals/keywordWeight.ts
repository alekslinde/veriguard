// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// What a keyword rule is worth, and how much of that survives on email.
//
// A keyword rule fires on a listed phrase alone. A long email has more room to
// use one innocently than a text message has, so on email it counts for less. A
// gated composite needs several independent conditions, does not get likelier
// with length, and declares one bare weight instead.
//
// ## Who applies the discount
//
// `checkEmail` does, once, to the body's clamped total. Rounding each rule's
// share separately would move scores: 35, 25 and 25 come to 59 on the total and
// to 58 rounded down one by one. So the body pass scores these rules at their `default` weight
// (see `addKeywordSignals`), and `email` here is what the inventory reports the
// rule is worth there. Both read KEYWORD_EMAIL_SHARE, so they cannot disagree.

import type { SignalDef } from "../signalRegistry";

/** The share of a keyword rule's weight that counts in an email's body. */
export const KEYWORD_EMAIL_SHARE = 0.7;

export interface KeywordWeight {
  default: number;
  email: number;
}

/**
 * A signal the email discount applies to.
 *
 * Its own type so that a composite, whose weight is a bare number, cannot be
 * passed to the helper that scores inside the discounted pass.
 */
export type KeywordSignalDef = SignalDef & { weight: KeywordWeight };

/**
 * A signal that waits for something else to score: see `alone` on `SignalDef`.
 *
 * It runs in the discounted pass, because what settles it may be found there. Its
 * own weight is a bare number and takes no discount: once settled, it says that
 * something else confirmed it, and a longer message doesn't make that likelier.
 *
 * A plain keyword that only waits for company is a `KeywordSignalDef` with
 * `alone` set. That one is discounted like any other.
 */
export type WaitingSignalDef = SignalDef & { weight: number; alone: string };

export const keywordWeight =(points: number): KeywordWeight => ({
  default: points,
  email: points * KEYWORD_EMAIL_SHARE,
});
