// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Friends and landlords talk about gift cards, e-transfers and Venmo all day.
//
// Two rules read each mention twice. "Gift card" is both prize wording and
// something a scammer asks for, and a payment app is both a listed company and an
// ask. So "I just sent the $180 by e-transfer" scored 35 in Canada, and "I'm
// picking up some gift cards for the team" scored 39. Probed 2026-12-24.
//
// This only decides whether a message has any of the things a scam needs around
// the payment: somewhere to go, or a story for why the money is owed. With either
// one, scoring is unchanged.

/** Why the money is owed or due back, or how a gift card is turned into cash. */
const PRETEXT = new RegExp(
  [
    "loan|credit check|grant|giveaway|giving away|claim|congratulations|prize|won(?!['’]t\\b)|winner|winnings|lottery|inheritance",
    "by mistake|by accident|accidentally|overpaid|too much|the difference|refund(?:ed)?|reimburse\\w{0,4}|pay you back",
    "fees?|customs|insurance|fine|bail|lawyer|warrant|arrest(?:ed)?|tax(?:es)?|debt|overdue|penalty|crate|shipping|courier",
    "accounts?|verify|confirm|suspended|locked|upgrade|urgent(?:ly)?|immediately|asap|right away|as soon as possible",
    "new (?:number|phone)|(?:dropped|lost|broke) my phone|stuck|stranded|emergency|hospital|accident",
    "codes?|scratch|the back|photos? of|pictures? of|need you to|want you to|clients?|don['’]?t tell|do not tell|between us|secret",
    "invest\\w{0,5}|profit|returns|crypto|bitcoin|job|commission|deposit",
  ]
    .map((words) => `\\b(?:${words})\\b`)
    .join("|"),
  "i",
);

/**
 * Whether a message mentions money the way people who know each other do.
 *
 * `hasDestination` is the caller's answer to "is there a link or a number to
 * ring", because the scorer already decides both.
 */
export function isEverydayMoneyTalk(text: string, hasDestination: boolean): boolean {
  return !hasDestination && !PRETEXT.test(text);
}

const FREE = /\bfree\b/gi;
/** "Are you free?", "I'm free Friday", "free for lunch": time, not a giveaway. */
const FREE_TIME =
  /\b(?:are|r) (?:you|u|we|they) (?:still |both |all )?free\b|\b(?:i['’]?m|i am|we['’]?re|we are|if you['’]?re|when you['’]?re) (?:not )?free\b|\bfree (?:tonight|tomorrow|today|this|next|on|at|after|before|for (?:a |an )?(?:coffee|lunch|dinner|drinks?|chat|call|catch[ -]?up))\b/gi;

/**
 * Whether every "free" in the text is about someone's time. Counted per
 * occurrence, so one "are you free?" cannot excuse a "free gift".
 */
export function freeMeansAvailable(text: string): boolean {
  const all = text.match(FREE)?.length ?? 0;
  return all > 0 && all === (text.match(FREE_TIME)?.length ?? 0);
}
