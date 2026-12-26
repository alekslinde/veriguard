// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The rules that need nothing but their own list: a phrase from it is in the
// message, or it is not. (The parcel rule also wants a delivery word.)
//
// Each returns one hit however many phrases it found, because the phrases are
// evidence of one tactic. Only the urgency rule gets stronger with the count,
// and says so with `scale`.
//
// Each list is its own group because `checkSms` scores them at different points,
// and the evidence list keeps that order.

import { containsLoose } from "../looseMatch";
import { SCAM_COACHING_PHRASES, TRANSFER_SECRECY_PHRASES } from "../regions/base";
import type { Context } from "../signalRegistry";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

/** The first phrase in `list` that the message uses, if any. */
const firstMentioned = (ctx: Context, list: readonly string[]): string | undefined =>
  list.find((phrase) => ctx.matches?.(ctx.body, phrase));

// ── Urgency ─────────────────────────────────────────────────────────────────

const URGENCY_POINTS = 10;
const URGENCY_CAP = 35;

export const URGENCY_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "urgency.words",
    reads: ["body", "matches"],
    // Free text counts these in its own flat keyword row.
    channels: ["sms", "email"],
    weight: keywordWeight(URGENCY_POINTS),
    kind: "structural",
    evaluate: (ctx) => {
      const found = ctx.pack.urgencyWords.filter((w) => ctx.matches?.(ctx.body, w));
      if (found.length === 0) return [];
      return [
        {
          text: `Uses words that push you to act: "${found.slice(0, 3).join('", "')}"`,
          source: "message",
          scale: Math.min(found.length, URGENCY_CAP / URGENCY_POINTS),
        },
      ];
    },
  },
];

// ── Told to hide it ─────────────────────────────────────────────────────────
//
// Scam coaching (#423): told to keep the bank out of it, or given a cover story
// for the teller. Probed 2026-10-06: "Do not tell your bank about this call" in
// an FBI lure scored safe 0.
//
// The workplace form (#549) is the same instruction aimed at colleagues, so the
// two are one tactic and score once. The bank wording wins when both appear.

/** Whether the message uses a phrase from `list`, whichever apostrophe it types. */
const coaches = (ctx: Context, list: readonly string[]): boolean => {
  const body = ctx.body.replace(/[\u2018\u2019]/g, "'");
  return list.some((phrase) => ctx.matches?.(body, phrase));
};

export const SECRECY_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "secrecy.bank",
    reads: ["body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    supersedes: ["secrecy.transfer"],
    kind: "structural",
    evaluate: (ctx) =>
      row(
        coaches(ctx, SCAM_COACHING_PHRASES),
        "Tells you to hide this from your bank, or what to say to them — no police force, agency or bank fraud team ever asks that. Anyone who does is the scammer.",
      ),
  },
  {
    id: "secrecy.transfer",
    reads: ["body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        coaches(ctx, TRANSFER_SECRECY_PHRASES),
        "Tells you to keep this payment secret — scammers do this when they pretend to be a boss or a lawyer with an urgent transfer. A real one lets you check with your finance team. Call them on a number you already have, not one in this message.",
      ),
  },
];

// ── A parcel that waits on your address ─────────────────────────────────────
//
// Address correction presented as blocking a delivery (D1 / 2026-08-29 sweep).
// AusPost names this as the dominant live AU parcel lure, but the phrases are
// ordinary retail commerce alone — "confirm your address for our records before
// we ship" is a legitimate dispatch message. So the phrase needs a delivery word
// too, which is what turns it from a shipping formality into the thing standing
// between you and your goods.
//
// 20 rather than an urgency hit's 10: the pairing is the complete lure, and it
// reaches `suspicious` without reaching `likely_scam`, the right ceiling when
// each component is individually innocent.
//
// The context is a plain delivery NOUN, not a hit in the parcel urgency list.
// These messages are engineered to sound routine, so "Your parcel is waiting.
// Update your address to complete delivery" has no urgency hit at all.
const DELIVERY_WORD =
  /\b(parcels?|packages?|shipments?|deliver\w*|courier|consignment|tracking)\b/i;

export const PARCEL_ADDRESS_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "parcel.address",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "epistemic",
    evaluate: (ctx) => {
      if (!DELIVERY_WORD.test(ctx.original)) return [];
      const phrase = firstMentioned(ctx, ctx.pack.parcelAddressPhrases);
      return row(
        phrase !== undefined,
        `Asks you to fix your address to get a parcel ("${phrase}") — Australia Post says this is the most common parcel scam. A real delivery company doesn't need your address again for a parcel it already has.`,
      );
    },
  },
];

// ── Another country's authority ─────────────────────────────────────────────
//
// D3 / #103 / AFP May 2026. Kept separate from authorityMentions because the
// reasoning is different and stronger: an authority with no enforcement
// jurisdiction here demanding payment is a scam signal on its own, rather than a
// "verify via official channels" prompt. 35, against 25.
export const FOREIGN_AUTHORITY_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "foreign.authority",
    reads: ["body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(35),
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        firstMentioned(ctx, ctx.pack.foreignAuthorityMentions) !== undefined,
        ctx.pack.foreignAuthorityFlag,
      ),
  },
];

// ── Named fraudulent investment platforms ───────────────────────────────────
//
// D4 / #104. ASIC and Scamwatch have warned against these exact names, so a
// single match is a high-confidence signal with essentially no legitimate use.

/** The fraudulent investment platform the message names, if any. */
const namedFakePlatform = (ctx: Context): string | undefined =>
  ctx.pack.fakeInvestmentPlatforms.find((p) => containsLoose(ctx.body, p)) ??
  firstMentioned(ctx, ctx.pack.fakeInvestmentPlatformWords);

export const FAKE_PLATFORM_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "platform.fake",
    reads: ["body", "matches"],
    // Free text too, so pasted ads and recruitment messages are caught.
    channels: ["sms", "email", "custom"],
    weight: keywordWeight(50),
    kind: "epistemic",
    evaluate: (ctx) => {
      const platform = namedFakePlatform(ctx);
      return platform === undefined
        ? []
        : row(true, ctx.pack.fakeInvestmentPlatformFlag(platform));
    },
  },
];

// ── Told to register an identity again ──────────────────────────────────────
//
// D6 / #106. Its own wording rather than a govMentions entry, because these are
// "digital identity" phrases, not an agency name: "says it's from a government
// agency" would read wrong here.
export const IDENTITY_REREG_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "identity.rereg",
    reads: ["body", "matches"],
    channels: ["sms", "email", "custom"],
    weight: keywordWeight(25),
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        firstMentioned(ctx, ctx.pack.identityRereg) !== undefined,
        ctx.pack.identityReregFlag,
      ),
  },
];
