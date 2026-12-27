// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// A link in a message, and a link that already looks bad by itself.
//
// Judging a link takes the link scorer and the blocklist, which no signal can
// import, so the entry point does it and the answer arrives as `Context.links`.
// Free text is not here: `checkCustom` merges the link's own result instead.

import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

/** Named by the brand claim, which a link to the brand's own site may not settle. */
export const LINK_PRESENT = "link.present";

const SHOWN = 50;

export const MESSAGE_LINK_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: LINK_PRESENT,
    reads: ["links"],
    channels: ["sms", "email"],
    weight: keywordWeight(15),
    kind: "structural",
    evaluate: (ctx) => {
      const link = ctx.links?.first ?? "";
      return row(
        link !== "",
        `Contains link: ${link.slice(0, SHOWN)}${link.length > SHOWN ? "…" : ""}`,
      );
    },
  },
  {
    id: "link.suspicious",
    reads: ["links"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(ctx.links?.suspicious === true, "...and that link looks suspicious too"),
  },
];
