// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A message that says it's from a well-known company.
//
// How the brand is named decides what that is worth, and `whoIsNamed` works it
// out. Inside somebody else's web address, "amazonsupport.tk", it is evidence by
// itself: no genuine sender writes their own name that way. In the wording, "Your
// Amazon order has shipped", it is what a genuine message says too.

import { keywordWeight, type KeywordSignalDef, type WaitingSignalDef } from "./keywordWeight";
import { LINK_PRESENT } from "./messageLinks";
import { row } from "./shared";

const CLAIMS_BRAND =
  "Says it's from a well-known company — check by opening the official app or website yourself, not a link in this message";

export const BRAND_SIGNALS: readonly (KeywordSignalDef | WaitingSignalDef)[] = [
  {
    id: "brand.inHost",
    reads: ["whoIsNamed"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "epistemic",
    evaluate: (ctx) => row(ctx.whoIsNamed?.brand === "inHost", CLAIMS_BRAND),
  },
  {
    // Waits for something else to score, as the agency claim does. Postal
    // operators are on both lists in several regions, and if either name scored by
    // itself it would settle the other: "USPS: your package is out for delivery
    // today" reached 45.
    //
    // A link to the brand's own site is the same kind of fact as its name, because
    // that is where the genuine message sends you. So that link may not settle the
    // row. Anything else still does: a hurry, an ask, a number to call.
    id: "brand.named",
    reads: ["whoIsNamed"],
    channels: ["sms", "email"],
    weight: 20,
    alone:
      "Mentions a well-known company, and nothing else looks unusual — that is normal for a message from that company. If it asks you to do something, go to the official app or website yourself, not through this message.",
    kind: "epistemic",
    evaluate: (ctx) => {
      const who = ctx.whoIsNamed;
      if (who?.brand !== "named") return [];
      return [
        {
          text: CLAIMS_BRAND,
          source: "message",
          ...(who.leadsToBrand && { notSettledBy: LINK_PRESENT }),
        },
      ];
    },
  },
];
