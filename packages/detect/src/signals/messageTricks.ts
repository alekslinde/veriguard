// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Wording that gets a text past the reader's phone, or gives its sender away: a
// reply first, a code to scan, a voicemail to open, a label to ignore, and the
// usual misspellings.
//
// Each is a pattern of its own, so on email they count for less.

import type { Context } from "../signalRegistry";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

/** Whether the message, as written, matches any of these. */
const says = (ctx: Pick<Context, "original">, patterns: readonly RegExp[]): boolean => patterns.some((p) => p.test(ctx.original));

/**
 * "Reply Y to activate" (D3 / #54). Replying makes the sender a known contact, so
 * the phone makes the links tappable and its filter lets the rest through.
 */
const REPLY_FIRST = [
  /reply\s*(?:['"]\s*)?[Yy](es)?\b.{0,40}\b(links?\b|activat|proceed)/i,
  // Whole words, in the same sentence. Unanchored, "view" matched "Reply YES to
  // interview" and "access" matched "Reply YES to attend. Wheelchair accessible
  // entrance", which scored 25.
  /reply\s*(?:['"]\s*)?[Yy](es)?\b[^.!?\n]{0,40}\b(access|view)\b/i,
  /type\s+[Yy](es)?\s+to\s+(proceed|activat|access|get\s+the)/i,
  /send\s+[Yy](es)?\s+to\s+(get|receive|access|activat)/i,
  // The same dodge without a reply: the link is copied by hand, past any scanner.
  /copy\s+(the\s+|this\s+|that\s+)?(link|url)\s+(into|to)\s+your\s+browser/i,
];

/** The address hides in a picture (D11), so what is said about it is all there is to read. */
const SCAN_A_CODE = [
  /scan\s+(the\s+|this\s+)?(qr\s*code|code)\s*(to|and)?/i,
  /\bscan\s+to\s+(verify|update|claim|pay|confirm)/i,
  // A QR code inside a PDF, where an email filter can't scan it (D7 / #113). "The
  // attachment contains a QR code" has no "scan the code" to find. The file and
  // the code have to be in one clause, so "the QR code on the attached flyer"
  // stays clean.
  /\b(?:attachment|attached|(?:attached\s+)?(?:pdf|file|document|invoice))\s+(?:\w+\s+){0,2}?(?:contains?|includes?|has)\s+(?:a\s+|the\s+)?qr\s*code\b/i,
];

/**
 * A fake voicemail notification (D5 / #122), which leads to malware or a fake
 * sign-in page. Real services send the recording or a transcript, or open in their
 * own app.
 *
 * Anchored on the notification and not the word, so "I left you a voicemail" and
 * "your voicemail box is full" stay clean.
 *
 * Each optional group owns its trailing separator. Between bare `\s*` runs, a run
 * of spaces that never reaches "voicemail" could be split among the groups in
 * exponentially many ways: "you have " and 5,000 spaces took 20 seconds.
 */
const NEW_VOICEMAIL = [
  /you\s+have\s+(?:(?:a|an|\d+|one|two|three)\s+)?(?:(?:new|unheard|missed|pending|urgent)\s+)?voicemail/i,
  // Anchored, so a long run of digits is tried once and not from every digit in
  // it: 100,000 of them took 3.5 seconds.
  /(?<!\d)\d+\s+(?:(?:new|unheard|pending)\s+)?voicemail/i,
  /listen\s+(?:to\s+)?(?:your\s+)?(?:new\s+)?voicemail/i,
  /voicemail\s+(?:notification|alert|waiting|received|pending)/i,
  /missed\s+call\s+(?:notification|alert)[\s\S]{0,30}(?:click|tap|visit|listen)/i,
];

const LINK = /https?:|\bwww\.|[a-z0-9]\.[a-z]{2,12}\//i;

/** A code on the spot, which the reader sees in place: "Scan the QR code at the door." */
const CODE_ON_THE_SPOT =
  /scan\s+(?:the\s+|this\s+|your\s+)?(?:qr\s*code|code)\s+(?:at|by|on)\s+(?:the|our|your)\s+(?:(?:front|main)\s+)?(?:door|gate|entrance|entry|reception|counter|table)\b/gi;

/** "Proceed" with something the reader arranged: "Reply YES to proceed with your booking." */
const OWN_BOOKING = /\bproceed\s+with\s+(?:your|the)\s+(?:booking|appointment|reservation)\b/gi;

/** A phone company's own mailbox, on a number only its customers can dial: "Dial 101 to listen." */
const OWN_MAILBOX = /\b(?:dial|call|ring)\s+\*?\d{3,4}\b(?![\s-]?\d)/i;

/**
 * Three genuine messages that these rules took for lures. Each needs somewhere to send
 * the reader, so a link puts the wording back.
 */
function withoutEverydayAsks({ original }: Context): Pick<Context, "original"> {
  if (LINK.test(original)) return { original };
  return { original: original.replace(CODE_ON_THE_SPOT, " ").replace(OWN_BOOKING, " ") };
}

export const CLICK_LURE_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "lure.reply",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(25),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        says(withoutEverydayAsks(ctx), REPLY_FIRST),
        "Asks you to reply 'Y' first — your reply makes the links work and gets past your phone's spam filter",
      ),
  },
  // These two need a link, a brand or a hurry beside them to say more than
  // "suspicious". Genuine posters and voicemail services use the words as well.
  {
    id: "lure.qr",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        says(withoutEverydayAsks(ctx), SCAN_A_CODE),
        "Asks you to scan a QR code — a harmful link can hide inside the picture, where link checkers can't see it",
      ),
  },
  {
    id: "lure.voicemail",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        says(ctx, NEW_VOICEMAIL) && !(OWN_MAILBOX.test(ctx.original) && !LINK.test(ctx.original)),
        "Says you have a new voicemail — scammers send this to get you to tap a harmful link. Real voicemail services never send the recording as a link in a separate text.",
      ),
  },
];

/**
 * Explaining away the "Unverified" label (D7 / #78). Since Australia's sender
 * register went live, a phone shows it on a sender that isn't registered. One that
 * is registered never has to explain it.
 */
const EXCUSES_THE_LABEL = [
  /may\s+appear\s+(as\s+)?unverified/i,
  /displayed?\s+as\s+unverified/i,
  /ignore\s+(the\s+)?['"]?unverified['"]?/i,
  /carrier\s+(has\s+not|hasn'?t)\s+updated\s+our\s+(registration|sender)/i,
  /unverified\s+(label|tag|display)\s+is\s+a\s+(carrier\s+)?(error|delay|bug)/i,
];

export const SENDER_LABEL_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "label.unverified",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(35),
    // Whether a country runs such a register can change.
    kind: "epistemic",
    evaluate: (ctx) => {
      // The region's own words, and none where there is no register: telling a
      // reader about another country's rules would be false.
      const flag = ctx.pack.senderIdFlag;
      return flag ? row(says(ctx, EXCUSES_THE_LABEL), flag) : [];
    },
  },
];

/**
 * Whole words only. Unanchored, "ur account" matched inside "your account", so
 * every message about an account was flagged for a misspelling it didn't have.
 */
const COMMON_TYPOS = [/\brecieve\b|\breciept\b|\bur\s+account\b|\bu\s+have\b|\bpls\b|\bplz\b|\bkindly\b/i];

export const TYPO_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "typo.common",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(10),
    kind: "structural",
    evaluate: (ctx) =>
      row(says(ctx, COMMON_TYPOS), "Has spelling or grammar mistakes that are common in scam messages"),
  },
];
