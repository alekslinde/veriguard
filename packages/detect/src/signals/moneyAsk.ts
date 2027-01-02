// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whether a message tells the READER to pay, which is the part every story scam has
// in common. The story changes with each sender. The demand hardly does.
//
// Who pays and who is told not to are read from the same clause. "I can't take calls,
// I need you to pay a supplier" has a "can't" in it, and read over the whole sentence
// that cancelled the demand. "We will pay the fee" and "never pay a fee" are not one.
//
// Says nothing about scams: a landlord asks for a deposit too. Each rule adds the story
// that makes the demand wrong.

import { sentences } from "./shared";

/** "$1,200", "1200 dollars", "€2k". */
export const AMOUNT =
  "(?:[$£€]\\s?\\d[\\d,]*(?:\\.\\d+)?k?|\\b\\d[\\d,]*(?:\\.\\d+)? ?(?:dollars|pounds|euros?|usd|gbp|eur|aud|nzd|cad|quid|bucks)\\b)";
const COST =
  "(?:fees?|charges?|costs?|fine|penalty|postage|shipping|delivery|handling|processing|insurance|deposit|bond|rent|bill|invoice|tax(?:es)?|duty|surcharge|premium|payment|upgrade|instal?lments?)";
/** Up to `max` characters of the same sentence. The point in "$4.95" doesn't end one. */
const gap = (max: number) => `(?:[^.!?\\n]|\\.(?=\\d)){0,${max}}?`;

const PAY = "(?:pay|send|transfer|wire|remit|settle|cover|deposit|forward|submit|put|paying|sending|transferring|zelle|venmo|e-?transfer)";
/** "Pay the $300 upgrade", "forward the €100", "settle the clearance charge". */
const TELLS_TO_PAY = new RegExp(`\\b${PAY}\\b${gap(45)}(?:${AMOUNT}|\\b${COST}\\b)`, "gi");
/** "The fee must be paid first", "a charge of £249 is required", "a payment of €700 will…". */
const COST_IS_DUE = new RegExp(
  `\\b${COST}\\b${gap(40)}\\b(?:must|needs? to|has to|have to|is to) be (?:\\w+ )?(?:paid|settled|covered|sent|cleared)\\b` +
    `|\\b${COST}\\b${gap(40)}\\b(?:must|needs? to|has to|have to) go out\\b` +
    `|\\b${COST}\\b${gap(30)}\\b(?:is|are) (?:\\w+ )?(?:required|needed|payable|due)\\b` +
    `|\\b(?:needs?|requires?)\\b${gap(35)}(?:${AMOUNT})` +
    `|\\b${COST}\\b${gap(25)}\\bis (?:paid|settled|cleared)\\b`,
  "gi",
);

const NOT_ASKED = /\b(?:never|not|no need|nobody|no[ -]one|without|nothing|won['’]?t|don['’]?t|doesn['’]?t|didn['’]?t|wouldn['’]?t|cannot|can['’]?t|no|free)\b/i;
/** Somebody else pays: "we will pay", "I can send". Not "I need you to pay". */
const SOMEBODY_ELSE = /\b(?:i|we|they|he|she|who|scammers?)\b(?!.*\byou\b)[^,]{0,30}$/i;
/** "Your transfer limit", "the deposit": a noun, and nothing to do. */
const NOUN = /\b(?:your|the|a|an|my|our|this|that|bank|wire|daily|holding|security)\s*$/i;
/** Longer than any clause. Without it, every match in a long message reads back to the start. */
const CLAUSE = 160;
/** The clause the match starts in. */
const clauseBefore = (sentence: string, at: number): string =>
  sentence.slice(Math.max(0, at - CLAUSE), at).split(/[,;:–—]|\b(?:but|so|and|then|unless|(?:un)?till?|once|after|because|or)\b/i).at(-1) ?? "";

/** Whether the message says this, and not with a "don't" in the same clause. */
export const saidPlainly = (text: string, pattern: RegExp): boolean =>
  sentences(text).some((sentence) => {
    const found = pattern.exec(sentence);
    return found !== null && !NOT_ASKED.test(clauseBefore(sentence, found.index)) && !NOT_ASKED.test(found[0]);
  });

/**
 * Whether any sentence tells the reader to pay. With `about`, only a sentence that
 * also says that.
 */
export function asksReaderToPay(text: string, about?: RegExp): boolean {
  return sentences(text).some((sentence) => {
    if (about && !about.test(sentence)) return false;
    for (const ask of sentence.matchAll(TELLS_TO_PAY)) {
      const before = clauseBefore(sentence, ask.index);
      if (!NOT_ASKED.test(before) && !SOMEBODY_ELSE.test(before) && !NOUN.test(before) && !NO_COST.test(ask[0])) return true;
    }
    return [...sentence.matchAll(COST_IS_DUE)].some(
      (due) => !NOT_ASKED.test(clauseBefore(sentence, due.index)) && !NOT_ASKED.test(due[0]),
    );
  });
}

/** "Send it with free delivery". */
const NO_COST = new RegExp(`\\b(?:free|no|without|zero) (?:\\w+ )?${COST}\\b`, "i");
