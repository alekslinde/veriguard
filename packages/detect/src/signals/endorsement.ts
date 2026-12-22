// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Fake public-figure investment endorsements, as a value (2026-11-29 roadmap
// AU-D1 / #547).
//
// ASIC (media releases 26-157MR and 26-195MR, 2026) describes whole fake-news
// ecosystems: AI-faked videos and fabricated articles in which a well-known
// Australian "endorses" a trading platform, pushed by social-media ads into
// WhatsApp or Telegram investor groups ahead of a pump-and-dump. It names
// eleven people faked without consent. The UK runs the same template on
// other faces, so the mechanism is region-agnostic and each pack supplies its
// regulator's list in `impersonatedPublicFigures`.
//
// ## The three halves
//
// 1. Borrowed credibility: a named figure from the pack, or "as seen on".
// 2. A scam-shaped investment hook: a trading platform or bot, guaranteed
//    or daily returns, a minimum deposit, "earn $X a day". Bare crypto
//    wording counts only beside an invite or a known fake platform.
// 3. A call to action: a link, a WhatsApp or Telegram group invite, or a
//    platform the pack already names as fraudulent.
//
// The filing asked for halves 1 and 2, with crypto wording enough for half 2.
// Half 3 is added, and bare crypto wording demoted, because these people are
// named in ordinary news every day: a shared article ("Gina Rinehart backs a
// crypto startup", with its link) has a name, "crypto" and a URL and is not a
// pitch. What it lacks is the pitch's own vocabulary or a group to join.
//
// ## Why 30, and why it declines the email discount
//
// The composite is the scam's whole shape, but halves 2 and 3 already score
// through the reward and link rows when the wording matches, so 30 moves a
// lure up a tier rather than deciding it alone. Declared as a bare number so
// the email pass's 0.7 never applies.

import type { Context, Hit, SignalDef } from "../signalRegistry";

/** Opening words of the row. Exported for the tests that assert the wording. */
export const ENDORSEMENT_FLAG = "Investment pitch borrowing a public figure's name";

/** Half 1, the pack-free branch: the fake-news credential. */
const AS_SEEN_ON = /\bas\s+(?:seen|featured)\s+on\b/i;

/**
 * Half 2: investment wording a scam uses and a news report rarely does.
 *
 * Bare "crypto" or "bitcoin" is not on this list: a news story about a named
 * person and a crypto company, shared as a link, has both and is not a pitch.
 * It counts only beside a group invite or a known fake platform (CRYPTO_HOOK).
 */
const INVESTMENT_HOOK = [
  /\b(?:trading|investment|investing)\s+(?:platform|bot|app|software|system|program(?:me)?|opportunity|group|club)\b/i,
  /\bai[\s-]+(?:trading|investing|powered\s+trading)\b/i,
  /\b(?:guaranteed|daily|weekly|passive)\s+(?:returns?|profits?|income)\b/i,
  /\b(?:minimum|initial)\s+deposit\b/i,
  /\b(?:earn|make)\s+(?:up\s+to\s+)?\$\s?\d[\d,]*(?:\s+(?:a|per)\s+(?:day|week))?/i,
  /\bstock\s+tips?\b/i,
];

/** The weaker hook, counted only with an invite or a named fake platform. */
const CRYPTO_HOOK = /\b(?:crypto(?:currency)?|bitcoin|btc)\b/i;

/** Half 3: somewhere to go. */
const LINK = /https?:\/\/|\bwww\./i;
const GROUP_INVITE =
  /\b(?:whatsapp|telegram)\s+(?:group|chat|channel|community)\b|\bjoin\s+(?:my|our|the|his|her)\s+(?:whatsapp|telegram|vip|investor|investment|trading)\b/i;

/** The reader-facing row. */
const ENDORSEMENT_ROW =
  `${ENDORSEMENT_FLAG} — regulators warn that scammers fake videos and news articles of well-known people to sell investments, then move victims into WhatsApp or Telegram groups. Public figures do not promote trading platforms in ads or group chats. Check the platform against your financial regulator's warning list before sending anything.`;

/**
 * The composite, at 30 on sms and email, the channels the other gated
 * composites run on.
 *
 * `epistemic`: half 1 is a claim about which people are being faked, which is
 * the regulator's knowledge rather than a shape of the message.
 */
export const ENDORSEMENT_SIGNALS: readonly SignalDef[] = [
  {
    id: "endorsement.figure",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "epistemic",
    evaluate: (ctx: Context): Hit[] => {
      const matches = ctx.matches;
      if (!matches) return [];
      const text = ctx.original;
      const credibility =
        AS_SEEN_ON.test(text) ||
        ctx.pack.impersonatedPublicFigures.some((name) => matches(ctx.body, name));
      if (!credibility) return [];
      const platform = [
        ...ctx.pack.fakeInvestmentPlatforms,
        ...ctx.pack.fakeInvestmentPlatformWords,
      ].some((p) => matches(ctx.body, p));
      const invite = GROUP_INVITE.test(text);
      const strongHook = platform || INVESTMENT_HOOK.some((re) => re.test(text));
      const fires =
        (strongHook && (platform || invite || LINK.test(text))) ||
        (CRYPTO_HOOK.test(text) && (platform || invite));
      return fires ? [{ text: ENDORSEMENT_ROW, source: "message" }] : [];
    },
  },
];
