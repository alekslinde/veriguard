// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whether a message mentions bank details.
//
// Ordinary on its own, so no rule scores it alone. Several ask it as one half of
// a pair, and asking it here keeps their answers the same.
//
// The national identifier comes from the region pack. "BSB" is Australian and
// means nothing in the UK, where the same ask is a sort code. Hardcoding either
// would silently drop half of each pair in the other region.
//
// These are plain functions, not a field on `Context`, because everything they
// need is already there. A signal that calls one declares what it reads.

import type { Context } from "./signalRegistry";
import { firstMentioned } from "./signals/shared";

/** Whether the message names the region's own kind of bank code. */
export const namesBankCode = (ctx: Context): boolean =>
  firstMentioned(ctx, ctx.pack.bankIdentifiers) !== undefined;

const BANK_DETAILS = /bank details|account number|account no\b/i;

export const mentionsBankDetails = (ctx: Context): boolean =>
  BANK_DETAILS.test(ctx.original) || namesBankCode(ctx);
