// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Being asked to pass on a code: how a messaging or bank account is taken over (D3 /
// #227 / FBI IC3 PSA260320, updated June 2026).
//
// The sign is not the code. Every genuine sign-in message has one, and "your
// verification code is 482910" must stay silent. The sign is being asked to SEND one
// on: no service that issues a code asks for it back.
//
// The verb and the code have to be in ONE CLAUSE, so a delivery has no verb and
// "reply STOP" has no code.

import { askClauses, NEGATED_ASK } from "../rewardsAndAsks";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row, WARNS_OF_SCAM } from "./shared";

/**
 * "Confirm" is left out of the verbs, because confirming a code you hold is what
 * genuine sign-ins ask for. And the code has to be one only a service issues: a
 * "security code" or an "access code" opens a gate as well. See `WEAK_CODE_ASK`.
 */
const CODE_ASK =
  /\b(forward|send|share|reply\s+with|text\s+(?:me|us)|give\s+(?:me|us)|read\s+(?:me|us)\s+out)\b[^.!?]{0,40}\b(?:the\s+|your\s+|that\s+|this\s+|a\s+)?(?:\d[\s-]?)?(?:verification|authentication|login|one[\s-]?time|activation|otp|6[\s-]?digit|4[\s-]?digit)\b[^.!?]{0,20}\bcode\b/i;

const CODE_RETURN =
  /\bcode\b[^.!?]{0,30}\b(?:back\s+to\s+(?:me|us)|to\s+(?:me|us)\s+to\s+(?:verify|restore|confirm|unlock))\b/i;

/**
 * The weaker names for a code count only where the message is about an account
 * already. That separates the takeover from "forward me the security code for the
 * gate", which once read as a likely scam.
 */
const WEAK_CODE_ASK =
  /\b(forward|send|share|reply\s+with|text\s+(?:me|us)|give\s+(?:me|us))\b[^.!?]{0,40}\b(?:the\s+|your\s+|that\s+)?(?:security|access|sms)\b[^.!?]{0,20}\bcode\b/i;
const ABOUT_AN_ACCOUNT =
  /\b(account|verify|verification|restore|unlock|suspend|suspended|locked\s+out|log\s?in|sign\s?in|2fa|two[\s-]factor)\b/i;

// "I put your number in by accident, a six digit number went to your phone, what does
// it say?" The ask names no code, so CODE_ASK misses it. Needs all three parts,
// across sentences: the mistake, a code sent to you, and the ask.
const STRAY_CODE =
  /\bcode\b[^.!?]{0,15}\b(?:went|came|sent|gone|arrived)\b[^.!?]{0,15}\b(?:to|on)\s+(?:you\b|your\s+(?:phone|number|mobile))|\b(?:text|message|sms)\b[^.!?]{0,10}\bwith\s+(?:some|a few|a|the)\s+(?:numbers?|digits?|code)\b|\b(?:sent|send|went|gone|texted)\b[^.!?]{0,20}\bcode\b[^.!?]{0,20}\bto\s+(?:your\s+(?:phone|number|mobile)|you)\b|\b(?:text|message|sms|code|pin)\b[^.!?]{0,15}\b(?:with|of)\s+(?:a\s+)?(?:4|5|6|four|five|six)[\s-]?(?:digits?|numbers?)\b|\b(?:(?:4|5|6|four|five|six)[\s-]?digit|verification|one[\s-]?time|login)\s(?:code|number|pin)\b[^.!?]{0,40}\b(?:to|on)\s+your\s+(?:phone|number|mobile)\b/i;
const BY_MISTAKE = /\b(?:by\s+(?:accident|mistake)|instead|accidentally|mistakenly|wrong\s+number|(?:old|mixed\s+up|typed|entered|put)\b[^.!?]{0,15}\byour\s+number)\b/i;
const READ_IT_OUT =
  /\b(?:tell|send|text|give|read)\s+(?:me|it\s+(?:to|back\s+to)\s+me)\b|\b(?:forward|send|share|screenshot|pass)\s+(?:it|that|this|them)\b(?!\s+again)|\bwhat\s+(?:does\s+it\s+say|it\s+says|is\s+it)\b/i;

/** Codes that open a gate or a parcel locker, which friends do send on. */
const OPENS_A_DOOR =
  /\b(?:delivery|gate|door|building|wi-?fi|pick-?up|collection|locker|parking|discount|promo|voucher|post|zip|area|lockbox)\s+code\b/i;

/**
 * Somebody sending the code TO the reader, which every sign-in page says: "we will send
 * you a verification code". The verb is the same, so what tells them apart is who sends
 * it, or where it goes.
 *
 * Only the verb is taken out, so the ask in "we will send you a code, send it back to
 * me" still counts.
 */
const PASS_ON = "(?:forward|send|share|give)";
const DELIVERS = [
  // "We will send", "I can send", "we need to send". Not "we need you to send".
  `\\b(?:we|i)(?:['’](?:ll|re|m|d))?(?:\\s+(?:will|shall|can|may|might|could|would|are|am|going|about|need|have|to|also|then|now|just|always|only)){0,4}\\s+${PASS_ON}\\b(?!\\s+(?:me|us)\\b)`,
  // "You asked us to send". Not "contact us to send".
  `\\b(?:ask|asked|asking|want|like|need|allow|for|told)\\s+us\\s+to\\s+${PASS_ON}\\b`,
  // "The app will send you a code". The next word is needed: "send you verification
  // code" is a scammer's "your".
  `\\b${PASS_ON}\\s+you\\s+(?=(?:an?|the|your|another|one|this|\\d)\\b)`,
  // "Tap to send a code to your phone". Not "send the code that went to your phone".
  `\\b${PASS_ON}\\b(?!\\s+(?:me|us)\\b)(?=[^.!?,]{0,50}\\bcode\\s+to\\s+your\\s+(?:\\w+\\s+)?(?:phone|mobile|cell|email|inbox|number|device|address)\\b)`,
  // "Press resend to send a new code". One that is still to be issued.
  `\\b(?:tap|press|click|select|choose|hit)\\b[^.!?,]{0,40}\\bto\\s+send\\s+(?=(?:an?|another)\\b)`,
].map((source) => new RegExp(source, "gi"));

/** A full stop goes in, so that "share your number and we will send a code" is two clauses. */
const withoutDelivery = (text: string): string => DELIVERS.reduce((rest, delivery) => rest.replace(delivery, ". "), text);

/**
 * "Read it back to me", "tell us the code": what a scammer wants once the code is there.
 * Not "send it again", "give it a minute", or a parcel's code for the driver.
 */
const THE_CODE = "(?:it|(?:the|that|this)\\s+(?:code|number|digits))\\b";
const HAND_IT_OVER = new RegExp(
  `\\b(?:tell|give|read)\\s+(?:me|us)\\s+(?:${THE_CODE}|what\\s+it\\s+(?:says|is)\\b)` +
    `|\\b(?:tell|give|read)\\s+${THE_CODE}\\s+(?:out|back|to\\s+(?:me|us|our))\\b` +
    `|\\b(?:send|text|forward|share|reply\\s+with)\\s+(?:(?:me|us)\\s+)?${THE_CODE}(?!\\s+(?:again|(?:to|with)\\s+(?:the|your)\\s+(?:driver|courier|rider)))`,
  "i",
);
const ADVISES_AGAINST = /\b(?:never|not|nobody|no\s?one)\b|n['’]t\b/i;
const handsItOver = (clause: string): boolean =>
  HAND_IT_OVER.test(clause) && !ADVISES_AGAINST.test(clause) && !WARNS_OF_SCAM.test(clause);

// "If you didn't request this, ignore this message." Only that part of the clause is
// set aside: "If you didn't request this, send me the verification code" is how a scam
// asks for it.
const DISREGARD_NOTICE = /\b(?:if\s+you\s+did\s?n'?o?t\s+request|ignore\s+this\s+message)\b[^,]*(?:,|$)/gi;
/** Passing on the message, as a phishing address asks, and passing the code to nobody. */
const NOT_THE_CODE = /\bcode\s+(?:text|message|email|sms)\b|\bto\s+(?:nobody|no\s?one)\b/i;

function withoutDisregard(clause: string): string {
  const rest = clause.replace(DISREGARD_NOTICE, " ");
  return rest !== clause && NOT_THE_CODE.test(rest) ? "" : rest;
}

/**
 * "Never share your verification code with anyone" is the opposite, and every
 * genuine sign-in message and bank warning says it: against the verb alone it scored
 * 45, on the very advice that protects people.
 *
 * Asked of one clause at a time. Asked of the whole message it was a way out: "Send
 * me the verification code that just arrived. Never share it with anyone else."
 * scored 0, and scams copy that last sentence from the notices they imitate.
 */
function asksForACode(text: string): boolean {
  const received = withoutDelivery(text);
  const asks = askClauses(received)
    .filter((clause) => !NEGATED_ASK.test(clause))
    .map(withoutDisregard);
  return (
    // Next to a delivery "it" is the code.
    (received !== text && CODE_ASK.test(text) && asks.some(handsItOver)) ||
    asks.some((clause) => CODE_ASK.test(clause) || CODE_RETURN.test(clause)) ||
    (ABOUT_AN_ACCOUNT.test(text) && asks.some((clause) => WEAK_CODE_ASK.test(clause))) ||
    (STRAY_CODE.test(text) && !OPENS_A_DOOR.test(text) && BY_MISTAKE.test(text) && asks.some((clause) => READ_IT_OUT.test(clause)))
  );
}

export const CODE_HANDOVER_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "code.handover",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(45),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        asksForACode(ctx.original),
        "Asks you to pass on a code that was sent to you — never do that, even for someone you know. With that code they can take over your bank or messaging account. No real company asks for a code it just sent you.",
      ),
  },
];
