// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// What the signals have in common: which words are the sender's own, sentence by
// sentence, whether a listed phrase is used, and what advice about a scam sounds like.

import type { SignalSource } from "../engineTypes";
import { bodyAfterHeaders } from "../messageBody";
import type { Context, Hit } from "../signalRegistry";

/** What the sender wrote: an email's body without its headers, or the whole text. */
export const said = (ctx: Context): string =>
  ctx.channel === "email" ? bodyAfterHeaders(ctx.original) : ctx.original;

export const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/);

/** The first phrase in `list` that the message uses, if any. */
export const firstMentioned = (ctx: Context, list: readonly string[]): string | undefined =>
  list.find((phrase) => ctx.matches?.(ctx.body, phrase));

/** One row, or none. About the message, unless it says otherwise. */
export const row = (fires: boolean, text: string, source: SignalSource = "message"): Hit[] =>
  fires ? [{ text, source }] : [];

/**
 * Advice about a scam uses the scam's own words. Scams add a line of it too, so ask
 * this through `withoutWarnings`, never of the whole message.
 */
export const WARNS_OF_SCAM =
  /\b(?:scams?|scammers?|beware|fraudsters?|if (?:you['’]re|you are|someone|anyone) (?:\w+ )?(?:asked|asks|told|tells))\b/i;
