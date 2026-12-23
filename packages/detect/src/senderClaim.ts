// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Does an email claim to be FROM an organisation, or only mention one?
//
// The sender-mismatch rule used to fire on any mention, anywhere, by substring.
// Measured 2026-12-23, it called 21 of 22 ordinary emails "textbook
// impersonation": every bank's and post office's own mail, an accountant who
// wrote "I've sent your return to HMRC", and a friend who "discovered a great
// cafe", because Discover is a US card brand.

/**
 * Names that are also everyday words, places or first names: "nationwide
 * delivery", "near Halifax", "increase your revenue", Chase Miller. These count
 * only next to a word that makes them the organisation.
 */
const EVERYDAY_WORDS = new Set([
  "nationwide", "halifax", "starling", "discover", "chase", "revenue", "tangerine", "acc",
]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ +/g, "\\s{1,3}");

/** What follows an organisation's name when it is signing as itself. */
const ROLE =
  "(?:(?:online|internet|mobile)\\s)?(?:bank(?:ing)?|building society|team|support|security|fraud|alerts?|customer|billing|help\\s?desk|notifications?|department|dept)";

/** Extra forms trusted only in a display name, where nobody discusses anything. */
const DISPLAY_ROLE = `(?:${ROLE}|online|mobile|card|commissioners|accounts?|payments?|refunds?|services?)`;

/**
 * What the reader is said to hold with it: "your NatWest account". Payments and
 * refunds are left out, because accountants write "your HMRC payment is due".
 */
const HOLDING = "(?:(?:online|current|savings|bank|credit|debit)\\s)?(?:account|card|banking|profile|statement)";

/** What a subject line announces from it: "HMRC refund notification". */
const ANNOUNCES = "(?:refund|rebate|notice|notification)";

/**
 * Whether an email presents its sender as `name`.
 *
 * A mention is not a claim. The display name claims it outright. Otherwise the
 * subject or body has to speak as the organisation ("This is NatWest", "HMRC:
 * you are due a refund", "NatWest Security Team") or about the reader's own
 * account with it ("your NatWest account").
 */
export function claimsToBe(
  name: string,
  { display, subject, body }: { display: string; subject: string; body: string },
): boolean {
  const n = escape(name.toLowerCase());
  const word = `(?<![a-z0-9])${n}(?![a-z0-9])`;
  const inText = [
    `${word}\\s{1,3}${ROLE}\\b`,
    `\\byour\\s{1,3}${n}\\s{1,3}${HOLDING}\\b`,
  ];
  let inDisplay = `^\\W{0,3}${n}\\W{0,3}$|${word}\\s{1,3}${DISPLAY_ROLE}\\b`;
  if (!EVERYDAY_WORDS.has(name.toLowerCase())) {
    inDisplay = word;
    inText.push(
      `^\\W{0,3}(?:the\\s)?${n}[ \\t]{0,2}(?:[:;]|[-\u2013\u2014] )`,
      `\\b(?:this is|we are|we're)\\s{1,3}(?:the\\s)?${word}`,
    );
  }
  const claim = new RegExp(inText.join("|"), "i");
  return (
    new RegExp(inDisplay, "i").test(display) ||
    claim.test(subject) ||
    new RegExp(`${word}\\s{1,3}(?:tax\\s)?${ANNOUNCES}\\b`, "i").test(subject) ||
    claim.test(body)
  );
}
