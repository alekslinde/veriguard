// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Four scripts whose demand no genuine sender makes, probed 2026-12-24. Each
// scored 0 when it named no brand, agency or link:
//
//   · Safe account: move your savings to an account "we" opened, and either keep
//     it quiet or be told your money is in danger.
//   · Sextortion: "I recorded you", a threat to send it to people, and a price.
//   · Isolation: you are accused of a crime, kept on a call, and told to hide it.
//   · Refund to a card: someone who owes you money asks for the card's number.
//
// Each needs all of its halves. Alone they are ordinary: banks open accounts,
// friends record talks, courts sit by video and shops give refunds. The genuine
// twins are in `__tests__/coercionScripts.test.ts`.
//
// ## Warnings
//
// Banks and police describe these same scripts to warn people. So a negated ask
// ("we will never ask you to move your money") is not an ask, and sextortion has
// to be in the first person. The negation is read per sentence: a scammer who
// adds "never share your PIN" elsewhere is not excused by it.
//
// ## Weights
//
// The first three stand at 45, because there is nothing innocent left to be
// unsure about. The refund stops at 30: a small shop really might ask, though it
// should not. All are bare numbers, so the email discount never applies.

import { bodyAfterHeaders } from "../messageBody";
import type { Context, Hit, SignalDef } from "../signalRegistry";

export const SAFE_ACCOUNT_FLAG = "Asks you to move your money to another account to protect it";
export const SEXTORTION_FLAG = "Threatens to share a recording of you unless you pay";
export const ISOLATION_FLAG = "Accuses you of a crime, keeps you on a call and tells you to hide it";
export const REFUND_CARD_FLAG = "Offers you money back, then asks for your card number";

const NEGATED = /\b(?:never|not|no need|won['’]?t|don['’]?t|wouldn['’]?t|cannot|can['’]?t)\b/i;

const SECRECY =
  /\b(?:tell|telling) (?:nobody|no[ -]?one)\b|\b(?:do not|don['’]?t|never|must not|cannot|can['’]?t) (?:tell|inform|mention (?:this|it) to|speak (?:about this )?to) (?:anyone|anybody|your (?:family|bank|husband|wife|partner|parents|children|friends|branch)|bank staff|the (?:bank|branch|staff))\b/i;

// ── Safe account ───────────────────────────────────────────────────────────

/** "Your", not "the": a couple moves "the money" to "our new account". */
const MOVE_MONEY =
  /\b(?:move|transfer|send|shift) (?:all |all of )?your (?:life )?(?:savings|money|funds|balance)\b[^.!?\n]{0,40}\b(?:to|into) (?:a|an|the|our|your|this) (?:new |safe |secure |holding |protected |temporary ){1,2}(?:bank |savings )?account\b/i;
/** The bank saying what it will do itself: "we will move your money to a new account". */
const BANK_MOVES_IT = /\bwe(?:['’]ll| will| can| have| are going to)?\b[^.!?\n]{0,12}$/i;
const MONEY_IN_DANGER =
  /\b(?:at risk|in danger|compromised|not safe|unsafe|under attack|being (?:stolen|drained|targeted))\b|\bstealing from\b|\b(?:hackers?|fraudsters?|criminals?|someone) (?:has|have|is|are|inside)\b/i;

// ── Sextortion ─────────────────────────────────────────────────────────────

const RECORDED_YOU =
  /\b(?:i|we)(?:['’]ve| have| had)? (?:secretly |also )?(?:recorded|filmed|captured|videoed) (?:you\b|a video of you\b|your (?:screen|webcam|camera)\b)|\b(?:i|we)(?:['’]ve| have)? (?:got )?(?:a |the |an |some )?(?:intimate |private |nude |explicit |compromising )?(?:video|videos|recording|recordings|footage|photos|pictures|images) of you\b/i;
const SHAME =
  /\b(?:adult|porn\w{0,8}|xxx|webcam|camera|naked|nudes?|intimate|explicit|masturbat\w{0,4}|sexual)\b/i;
const EXPOSURE =
  /\b(?:send|share|post|publish|release|leak|forward|upload)\b[^.!?\n]{0,60}\b(?:everyone|everybody|all your|your (?:contacts|friends|family|followers|colleagues|employer|wife|husband|partner|relatives)|online|on the internet|social media)\b/i;
/** The sharing depends on paying. A friend posting match footage sets no terms. */
const TERMS = /\bunless\b|\botherwise\b|\bor (?:i|we|it|else|the video)\b|\bif (?:you|we|i) (?:do not|don['’]?t|refuse|ignore|fail)\b/i;
const PRICE =
  /\b(?:bitcoins?|btc|crypto|monero|usdt|wallet|gift cards?)\b|\b(?:pay|send|transfer)\b[^.!?\n]{0,25}(?:[$£€]\s?\d|\b\d[\d,.]{1,9} ?(?:dollars|pounds|euros?|usd|gbp|eur|aud)\b)/i;

// ── Isolation ──────────────────────────────────────────────────────────────

/** Aimed at the reader. A juror or a witness is not accused. */
const ACCUSED =
  /\byour (?:name|identity|id|passport|number|phone|account|details)\b[^.!?\n]{0,30}\b(?:linked|connected|tied|used|involved|found)\b[^.!?\n]{0,50}\b(?:drugs?|illegal|crimes?|criminal|launder\w{0,4}|fraud|trafficking|smuggl\w{0,4})\b|\byou are (?:now )?(?:a suspect|under (?:criminal )?investigation|wanted)\b|\b(?:arrest )?warrant (?:for your arrest|has been issued (?:for|against) you|in your name)\b/i;
const HELD_ON_CALL =
  /\b(?:stay|remain|keep) on (?:the|this) (?:line|call|phone|video)\b|\bdo not (?:hang up|disconnect|end the call)\b|\bdon['’]?t hang up\b|\bby video call\b|\bvideo call (?:with|from) (?:an?|the) (?:officer|police|detective|agent|inspector)\b/i;

// ── Refund to a card ───────────────────────────────────────────────────────

const MONEY_BACK =
  /\b(?:refund|rebate|reimburse\w{0,4}|overpaid|overpayment)\b|\bpaid too much\b|\bwe owe you\b|\bmoney back\b/i;
const ASKS_FOR_CARD =
  /\b(?:tell|give|send|text|message|email|provide|reply with|confirm)\b[^.!?\n]{0,25}\b(?:(?:the|your) (?:full |long |16[ -]digit )?card (?:number|details)|(?:the )?(?:long |full |16[ -]digit )?number (?:on|across) (?:the front of )?your (?:bank |debit |credit )?card|cvv|cvc|security code on)\b/i;
/** Shops do ask for these, and they are no use for taking money. */
const PART_OF_CARD = /\b(?:last|final|first) (?:four|six|4|6)\b/i;

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

const said = (ctx: Context) => (ctx.channel === "email" ? bodyAfterHeaders(ctx.original) : ctx.original);

function asksToMoveMoney(text: string): boolean {
  return sentences(text).some((s) => {
    const ask = MOVE_MONEY.exec(s);
    if (!ask) return false;
    const before = s.slice(0, ask.index);
    return !NEGATED.test(before) && !BANK_MOVES_IT.test(before);
  });
}

const row = (fires: boolean, text: string): Hit[] => (fires ? [{ text, source: "message" }] : []);

export const COERCION_SCRIPT_SIGNALS: readonly SignalDef[] = [
  {
    id: "coercion.safeAccount",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 45,
    kind: "structural",
    evaluate: (ctx) => {
      const text = said(ctx);
      return row(
        asksToMoveMoney(text) && (SECRECY.test(text) || MONEY_IN_DANGER.test(text)),
        `${SAFE_ACCOUNT_FLAG} — no bank or police force ever does this. The account belongs to the scammer, and a transfer you make yourself is hard to get back. Stop, and ring the number on the back of your card.`,
      );
    },
  },
  {
    id: "coercion.sextortion",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 45,
    kind: "structural",
    evaluate: (ctx) => {
      const text = said(ctx);
      return row(
        RECORDED_YOU.test(text) && SHAME.test(text) && EXPOSURE.test(text) && TERMS.test(text) && PRICE.test(text),
        `${SEXTORTION_FLAG} — these are sent to thousands of people at once, and there is usually no recording. Don't pay and don't reply: paying brings more demands. If someone does have images of you, the police and image-abuse helplines deal with this every day.`,
      );
    },
  },
  {
    id: "coercion.isolation",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 45,
    kind: "structural",
    evaluate: (ctx) => {
      const text = said(ctx);
      return row(
        ACCUSED.test(text) && HELD_ON_CALL.test(text) && SECRECY.test(text),
        `${ISOLATION_FLAG} — police don't investigate people by video call or stop them telling their family. Keeping you on the line and alone is how this scam works. Hang up and talk to someone you trust.`,
      );
    },
  },
  {
    id: "coercion.refundCard",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx) => {
      const text = said(ctx);
      const asks = sentences(text).some(
        (s) => ASKS_FOR_CARD.test(s) && !NEGATED.test(s) && !PART_OF_CARD.test(s),
      );
      return row(
        asks && MONEY_BACK.test(text),
        `${REFUND_CARD_FLAG} — nobody needs your full card number to pay you. A real refund goes back to the card you used, without asking. Don't send it.`,
      );
    },
  },
];
