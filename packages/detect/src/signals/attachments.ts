// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Something in an email for the reader to open: an attachment, and an .svg file
// (D6 / 2026-08-09 roadmap / APWG Q2 2026, Proofpoint, Any.run). An .svg can carry a
// script that leads to a fake login page, slips past scanners that only inspect
// Office and PDF files, and opens in the browser.
//
// How a file is delivered doesn't prove what it is for, so no row here says more
// than "suspicious" by itself.

import type { SignalDef } from "../signalRegistry";
import { hasAttachedSvg, linksToInlineSvg } from "../svgFiles";
import { row } from "./shared";

// Within one sentence: "The office opens at 9. File your form at the desk." scored 25.
const OPEN_IT = /open(?:[^.!?\n]|[.!?](?=\S)){0,20}(attachment|file|document|invoice)/i;

/**
 * "Please open the attached invoice.svg" is one file, and `attachment.open` counts it
 * already. Charging 20 more landed it on 45, the likely_scam boundary, by arithmetic.
 *
 * Whether it is the same file goes by distance and not by the whole text. "Open the
 * attached remittance advice" in one paragraph and an invoice.svg in another are two
 * attachments, and both count.
 */
const OPEN_THIS_SVG = /open.{0,20}(?:attachment|file|document|invoice)[^\n]{0,20}?\.svg\b/i;

export const ATTACHMENT_SIGNALS: readonly SignalDef[] = [
  {
    id: "attachment.open",
    reads: ["original"],
    channels: ["email"],
    weight: 25,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        OPEN_IT.test(ctx.original),
        "Asks you to open an attachment — this is a common way to get harmful software onto your device",
        "sender",
      ),
  },
  // The warning, which always shows, and the points, which don't when
  // `attachment.open` has counted the file.
  {
    id: "attachment.svg",
    reads: ["original"],
    channels: ["email"],
    weight: { email: 0 },
    // Two ways to carry the same picture, and one is enough to warn about.
    supersedes: ["attachment.svglink"],
    kind: "structural",
    evaluate: (ctx) =>
      row(
        hasAttachedSvg(ctx.original),
        "Has an .svg file attached — it looks like a picture, but it can open a fake login page. Real bills and statements aren't sent as .svg files.",
        "sender",
      ),
  },
  {
    id: "attachment.document",
    reads: ["original"],
    channels: ["email"],
    weight: 20,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        !OPEN_THIS_SVG.test(ctx.original) && hasAttachedSvg(ctx.original),
        "The attachment is described as a document for you to open",
        "attachment",
      ),
  },
  {
    id: "attachment.svglink",
    reads: ["original"],
    channels: ["email"],
    weight: 20,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        linksToInlineSvg(ctx.original),
        "Links to an .svg file inside the message — it opens like a picture, but it can hold a whole fake login page. Don't open it.",
        "link",
      ),
  },
];
