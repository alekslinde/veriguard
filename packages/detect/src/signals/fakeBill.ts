// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A fake bill that wants a phone call (D2 / #102; Scamwatch "Fake purchase callback
// scam" alert, June 2026). A subscription or purchase the reader never made, from a
// company they know, for a large amount, with a number to ring about it.
//
// The full gate also needs there to be NO link, which rules out most genuine mail: a
// real renewal links back to the seller's site. The same claim in a text, or without
// a company, is `signals/callbackSms`.

import { hasDialableNumber } from "../dialableNumber";
import type { Context, SignalDef } from "../signalRegistry";
import { row } from "./shared";

/**
 * PayPal or QuickBooks as what the caller claims to be selling or guarding.
 *
 * Kept out of the packs' `callbackBrands`, where a bare mention is enough.
 * These two are named on other companies' genuine mail — "paid with PayPal",
 * "powered by QuickBooks" — and a booking confirmation with a number to cancel
 * would have scored 45. "Intuit" is absent because it is inside "intuitive".
 */
const PAYMENT_BRAND_AS_SUBJECT =
  /(?<!\b(?:from|with|via|using|through|by|to)\s(?:your\s)?)\b(?:paypal|quickbooks)\b[^.!?\n]{0,30}\b(?:account|subscription|renew(?:al|ed|s)?|plan|support|membership)\b/i;

const DISPUTE_IT = [
  /call\s.{0,30}(dispute|cancel|reverse|refund|unauthori[sz]ed)/i,
  /to\s+(dispute|cancel|reverse)\s+(this|the)\s+(charge|payment|order|invoice|subscription)/i,
];

const CODE = "(?:usd|aud|nzd|cad|gbp|eur)";
/** "1.299,99" and "1 299,99". The cents are required: "€1.299" is the price of a litre. */
const CONTINENTAL = String.raw`[1-9]\d{0,2}(?:[. \u00a0\u202f]\d{3}){1,2},\d{2}(?!\d)`;

/**
 * 200 or more, in the money of any region covered, however it is written:
 * "$1,299.99", "AUD 399.99", "£399", "399,99 €", "400 dollars".
 *
 * One threshold for every currency. They are close enough in worth, and these
 * bills ask for several hundred of whichever it is.
 */
const LARGE_AMOUNT = new RegExp(
  [
    String.raw`(?:[$£€]\s*|\b${CODE}[ :]{0,2})(?:[2-9]\d{2}|[1-9]\d{3}|[1-9]\d{0,2},\d{3}(?!\d)|${CONTINENTAL})`,
    // The currency comes last. A number after it means it belongs to that one:
    // "invoice 4471 AUD 39.99".
    String.raw`(?<![\d.,])(?:(?:[2-9]\d{2}|[1-9]\d{3,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:[.,]\d{2})?|${CONTINENTAL})` +
      String.raw`[ \u00a0]?(?:[$£€]|(?:${CODE}|(?:(?:us|australian|canadian|nz|new zealand) )?dollars|euros?|pounds)\b)(?! ?[$£€]?\d)`,
  ].join("|"),
  "i",
);
const LINK = /https?:\/\//i;

const wantsItDisputed = (ctx: Context): boolean => DISPUTE_IT.some((p) => p.test(ctx.original));

/**
 * How many of the companies these bills borrow are named. Through the shared
 * matcher, because the Irish list has "eir", which is inside "their".
 */
const brandsNamed = (ctx: Context): number =>
  ctx.pack.callbackBrands.filter((brand) => ctx.matches?.(ctx.body, brand)).length;

export const FAKE_BILL_SIGNALS: readonly SignalDef[] = [
  {
    id: "bill.callback",
    reads: ["original", "body", "matches"],
    channels: ["email"],
    weight: 45,
    // The same bill with less to go on.
    supersedes: ["bill.companies"],
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        wantsItDisputed(ctx) &&
          LARGE_AMOUNT.test(ctx.original) &&
          !LINK.test(ctx.original) &&
          (brandsNamed(ctx) >= 1 ||
            (PAYMENT_BRAND_AS_SUBJECT.test(ctx.original) && hasDialableNumber(ctx.original))),
        "Looks like a fake bill that wants you to call — the number goes to a scammer. No real company handles a wrong charge this way. Don't call it.",
        "sender",
      ),
  },
  {
    id: "bill.companies",
    reads: ["original", "body", "matches"],
    channels: ["email"],
    weight: 25,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        wantsItDisputed(ctx) && brandsNamed(ctx) >= 2,
        "May be a fake bill that wants you to call — it names several companies scammers often use, and asks you to ring about the charge.",
        "sender",
      ),
  },
];
