// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Money that is yours, with a condition in front of it: verify yourself for your
// winnings, or pay a fee for money that was found or is being held.
//
// The gaps in these patterns are bounded and stop where a sentence ends, a decimal
// point aside, so none can search back and forth across a long message.

import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { AMOUNT, asksReaderToPay } from "./moneyAsk";
import { row, sentences } from "./shared";
import { withoutWarnings } from "./warnings";

/**
 * Winnings held back until you verify yourself: fake betting sites (D1 / #225 /
 * ACCC 14 Aug 2026).
 *
 * The bonus offer is not the sign, because licensed operators text those all the
 * time. Holding winnings back is: a real one checks who you are when you join or
 * when it pays you.
 *
 * "Winnings" and "payout", and not "funds" or "balance". A regulated service does say
 * "verify your identity before you can withdraw funds", which scored 40 against the
 * wider list.
 */
const WINNINGS_GATE = [
  /\b(verify|confirm|validate|activate)\b[^.!?]{0,60}\b(withdraw|withdrawal|release|unlock|claim)\b[^.!?]{0,40}\b(winnings|prize|jackpot|payout)\b/i,
  /\b(withdraw|release|unlock)\b[^.!?]{0,40}\b(winnings|prize|jackpot|payout)\b[^.!?]{0,60}\b(verify|confirm|validate)\b/i,
];

/**
 * Lost money found again, for a fee: the second visit of the same scammer
 * (2026-10-06 roadmap D5 / #424; CAFC fraud trends H1 2026, whose own name is used
 * for it). The first visit, "we can recover your money", is in the base lists (#179).
 *
 * Both halves are needed. A recovered account or parcel is everyday wording, but no
 * police force, regulator or bank charges to hand back recovered money.
 */
const MONEY_FOUND = [
  /\b(?:funds?|money|losses|payment|deposit)\b(?:[^.!?]|\.(?=\d)){0,40}\b(?:have|has)\s+been\s+recovered\b/i,
  /\bwe\s+(?:have\s+)?recovered\b(?:[^.!?]|\.(?=\d)){0,40}(?:[$£€]|\d)/i,
  // "We have located the money you lost", "your lost funds have been traced".
  /\b(?:located|traced|found|recovered|retrieved)\s+(?:all\s+)?(?:the|your)\s+(?:lost\s+|stolen\s+)?(?:money|funds|savings|investment|crypto)\b[^.!?]{0,20}\b(?:you\s+lost|lost|stolen|taken|scammed)\b/i,
  /\b(?:lost|stolen)\s+(?:money|funds|savings|investment|crypto)\s+(?:has|have)\s+been\s+(?:located|traced|found|retrieved)\b/i,
  // "traced the crypto stolen from you", "the funds you lost are in our custody",
  // "your $18,000 was recovered".
  /\b(?:located|traced|found|recovered|retrieved|secured|seized|frozen)\b[^.!?]{0,25}\b(?:money|funds|savings|investment|crypto|bitcoin|coins)\b[^.!?]{0,15}\b(?:stolen|taken|lost)\b/i,
  /\b(?:money|funds|savings|investment|crypto|bitcoin|coins)\b[^.!?]{0,15}\b(?:stolen|taken|lost)\b[^.!?]{0,50}\b(?:in\s+our\s+(?:custody|possession|account|system)|recovered|traced|located|retrieved|frozen|seized|ready\s+(?:to|for))\b/i,
  /\byour\s+[$£€]\s?\d[\d,.]{0,12}\b[^.!?]{0,20}\b(?:recovered|traced|located|retrieved)\b/i,
];
const FEE_FOR_IT = [
  /\b(?:release|processing|clearance|recovery|transfer|administration|admin)\s+(?:fees?|charges?|costs?)\b/i,
  /\bpay\b[^.!?]{0,40}\bto\s+release\b/i,
  // A tax or a cost the reader is told to pay, with the amount in between.
  /\b(?:pay|settle|cover|send|submit)\b(?:[^.!?]|\.(?=\d)){0,40}\b(?:fees?|charges?|costs?|tax(?:es)?|commission)\b/i,
  /\b(?:fees?|charges?|costs?|tax(?:es)?|commission|deposit)\b(?:[^.!?]|\.(?=\d)){0,25}\b(?:must|needs?\s+to|has\s+to|is\s+to)\s+be\s+(?:paid|settled|covered|sent)\b/i,
  /\b(?:once|after|when|before|until)\b[^.!?]{0,20}\b(?:pay|cover|settle|send)\b[^.!?]{0,30}\b(?:fees?|charges?|costs?|tax(?:es)?)\b/i,
];
/** The same in any order: found, lost, and a sum or a kind of money, in one sentence. */
const FOUND = /\b(?:located|traced|found|recover(?:ed|y)|retrieved|secured|seized)\b/i;
const LOST = /\b(?:lost|stolen|taken|fraud|scam(?:med)?|victims?|case)\b/i;
const SOME_MONEY = new RegExp(`\\b(?:money|funds|savings|investment|crypto|bitcoin|coins)\\b|${AMOUNT}`, "i");
const saysMoneyWasFound = (text: string): boolean =>
  sentences(text).some((s) => FOUND.test(s) && LOST.test(s)) && SOME_MONEY.test(text);
// Advice about this scam. Not a bare "scammers", which the lure says as well: "we
// recovered your money from the scammers".
const RECOVERY_ADVICE =
  /\b(?:scammers?|fraudsters?|criminals)\s+(?:may|might|can|will|often|also|say|claim|pretend|pose)\b|\bbeware\b|\bif\s+you(?:['’]re|\s+are)\s+asked\b/i;

/** "There is no fee to pay", "you don't have to pay any costs". */
const NOTHING_TO_PAY =
  /\b(?:no|without|free of|waived?|never|not|don['’]?t|won['’]?t|doesn['’]?t)\b[^.!?]{0,20}\b(?:pay|fees?|charges?|costs?|tax(?:es)?)\b|\bnothing to pay\b/i;

/** Up to `max` characters of the same sentence. */
const gap = (max: number) => `(?:[^.!?]|\\.(?=\\d)){0,${max}}`;
const MONEY = "(?:funds?|money|compensation|settlement|payout|refund|inheritance|winnings|award)";
const pattern = (source: string) => new RegExp(source, "i");

// A warning about this scam uses the same words.
const HELD_MONEY_ADVICE = pattern(
  "\\b(?:never|won['’]?t|will\\s+not|does\\s+not|doesn['’]?t|do\\s+not|don['’]?t)\\s+(?:ever\\s+)?(?:ask|require|request|charge|(?:need|have)\\s+to\\s+pay)\\b" +
    // Not a bare "if you … ask": "if you have questions, ask Mark" is a lure's
    // own small talk, and would switch the rule off.
    `|\\bif\\s+(?:you(?:\\s+a|['’])re\\s+(?:asked|told)|(?:any|some)(?:one|body)${gap(15)}\\b(?:asks?|tells?))\\b|\\bpay\\s+no\\b`,
);

/** A fee and the release of the money, tied together in one sentence. */
const FEE_BEFORE_RELEASE = [
  // "To release your funds, pay the fee" / "agree to release funds and pay the
  // fee". The "to" keeps out "we will release the funds and pay the fees".
  `\\bto\\s+(?:release|unlock|receive)\\b${gap(20)}\\b${MONEY}\\b${gap(30)}\\bpay\\b${gap(40)}\\bfees?\\b`,
  // "Pay the release fee now to get your compensation"
  // but not "pay your membership fee to get a $50 refund".
  `\\bpay\\b${gap(40)}\\bfees?\\b${gap(15)}\\bto\\s+(?:(?:release|unlock)|(?:receive|get)\\s+(?:your|the))\\b${gap(20)}\\b${MONEY}\\b`,
  // "Your funds will be released once the processing fee is paid"
  `\\b${MONEY}\\b${gap(40)}\\breleased\\b${gap(10)}\\b(?:once|after|when|until)\\b${gap(30)}\\bfees?\\b${gap(15)}\\bpaid\\b`,
  `\\b${MONEY}\\b${gap(40)}\\breleased\\b${gap(10)}\\b(?:once|after|when|until)\\b${gap(15)}\\b(?:pay|paid)\\b${gap(30)}\\bfees?\\b`,
  // "A release fee is required before we can transfer the funds"
  `\\bfees?\\b${gap(30)}\\b(?:required|payable|due|needed|paid)\\b${gap(10)}\\bbefore\\b${gap(30)}\\b(?:releas\\w+|transfer\\w*|send)\\b${gap(15)}\\b${MONEY}\\b`,
  // "A processing fee must be paid before the money can be released"
  `\\bfees?\\b${gap(30)}\\b(?:required|payable|due|needed|paid)\\b${gap(10)}\\bbefore\\b${gap(10)}\\b(?:your|the)\\b${gap(15)}\\b${MONEY}\\b${gap(20)}\\breleased\\b`,
  // "Before your settlement can be released you must pay a clearance fee"
  `\\bbefore\\b${gap(15)}\\b${MONEY}\\b${gap(20)}\\breleased\\b${gap(20)}\\bpay\\b${gap(40)}\\bfees?\\b`,
].map(pattern);

// "We are holding your funds. Pay the fee to release them." Two sentences.
const FEE_TO_RELEASE_IT = pattern(`\\bpay\\b${gap(40)}\\bfees?\\b${gap(15)}\\bto\\s+(?:release|unlock|receive|get)\\s+(?:it|them)\\b`);
const YOUR_MONEY = pattern(`\\byour\\s+${MONEY}\\b`);

/**
 * Whether the message makes the reader pay a fee to be given their own money: "To
 * release your funds, pay the fee today".
 *
 * For lures that never say the money was found again. Dispute schemes, regulators
 * and courts are all impersonated this way; FSCL, a New Zealand complaints scheme,
 * warned of it in 2025 (#602). Matching the demand covers every such name, and spares
 * the genuine lenders and insurers that name FSCL as their complaints scheme.
 *
 * The message has to tie the fee to the release. Funds and a fee side by side is
 * ordinary: "funds will be released once you sign; a $250 establishment fee is added
 * to the loan". "Claim" is not a release verb here, because a tribunal does charge a
 * filing fee to lodge a claim.
 */
function asksFeeForHeldMoney(message: string): boolean {
  const text = withoutWarnings(message, HELD_MONEY_ADVICE);
  return (
    FEE_BEFORE_RELEASE.some((p) => p.test(text)) || (FEE_TO_RELEASE_IT.test(text) && YOUR_MONEY.test(text))
  );
}

export const HELD_MONEY_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "held.winnings",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(40),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        WINNINGS_GATE.some((p) => p.test(ctx.original)),
        "Says you must verify yourself before you can take out your winnings — fake betting sites do this. A real one checks who you are when you join or when it pays you, and never holds your money until you pay a fee. Money or documents you send now are gone for good.",
      ),
  },
  // Money found again for a fee is also money held for one, so this replaces the
  // next.
  {
    id: "held.recovered",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(35),
    supersedes: ["held.fee"],
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(ctx.original, RECOVERY_ADVICE);
      return row(
        MONEY_FOUND.some((p) => p.test(text)) &&
          sentences(text).some((s) => !NOTHING_TO_PAY.test(s) && FEE_FOR_IT.some((p) => p.test(s))) ||
          (saysMoneyWasFound(text) && asksReaderToPay(text)),
        "Says your lost money was found, but you must pay a fee to get it — no police force, regulator or bank charges for that. It's the same scammer, or one who bought your details, coming back for more.",
      );
    },
  },
  {
    id: "held.fee",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(35),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        asksFeeForHeldMoney(ctx.original),
        "Asks you to pay a fee before you can get money you're owed — this is a scam. An organisation that really holds money for you takes its costs out of that money. To check, find its contact details yourself. Never use the ones in the message.",
      ),
  },
];
