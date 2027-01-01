// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Single entry point for analysing a pasted/forwarded email's source.
//
// Three surfaces analyse email source — the Check page, the report form, and the
// inbound forward-to-us webhook. They must agree, so the chain lives here once:
//
//   unwrapForwarded → parseEmailHeaders → analyseEmailIdentities → analyseEmailTracking
//
// Every caller goes through analyseEmailSource so they can't drift (e.g. one
// forgetting to unwrap a forwarded email and analysing the forwarder instead of
// the original scammer). Pure string work — no I/O, no fetching of any URL.

import { parseEmailHeaders, analyseEmailIdentities, EmailHeaders } from "@veriguard/detect/emailHeaders";
import type { AnalyzedIdentifier } from "@veriguard/detect/scamDetector";
import { analyseEmailTracking, EmailTrackingReport } from "@/lib/emailTracking";
import { unwrapForwarded, shownAs, ForwardSource, UnwrapOptions } from "@/lib/forwardedEmail";
import { decodeInPlace, decodeWords,headerValue, htmlToText, splitHeadersBody, startsWithHeader, textParts } from "@/lib/mime";

export interface EmailSourceAnalysis {
  // How the original was located inside the (possibly forwarded) input.
  source: ForwardSource;
  // Who wrote the original, as the reader is shown them: their address, or
  // their name where an email that was passed on has no address for them. ""
  // where the text is not an email.
  sender: string;
  // Who passed the original on to the reader, if anybody. For the reader only:
  // it is somebody they know as often as not, so no report may carry it.
  forwardedBy: string[];
  // Whether the text is an email or quotes one. It may be one with no sender to
  // name: an answer pasted from below its headers, with the reader's own
  // message underneath.
  isEmail: boolean;
  // The unwrapped original message source (headers + body), fed to every step.
  original: string;
  // The original's HTML part, decoded. "" when there is none.
  markup: string;
  // Parsed headers of the original (From/Reply-To/auth/…).
  headers: EmailHeaders;
  // Sender-spoofing flags (display-name masking, From≠Reply-To, auth fails, …).
  // Empty when there's no From address to analyse.
  identityFlags: string[];
  // Broad tracking surface (pixels, click redirects, CSS beacons, read receipts…).
  tracking: EmailTrackingReport;
}

// Pass `{ forwarded: true }` when the input is someone forwarding a suspect
// email to us, so nothing about the forwarder is analysed — see UnwrapOptions.
export function analyseEmailSource(raw: string, opts: UnwrapOptions = {}): EmailSourceAnalysis {
  const { raw: original, markup, source, forwardedBy, isEmail } = unwrapForwarded(raw, opts);
  const headers = parseEmailHeaders(original);
  const identityFlags = headers.fromAddress ? analyseEmailIdentities(headers).flags : [];
  // The original's decoded HTML is read here and nowhere else: it is where
  // pixels and beacons live, and only tracking analysis looks for them.
  const tracking = analyseEmailTracking(markup ? `${original}\n\n${markup}` : original);
  const wasQuoted = source === "inline" || source === "attachment";
  const sender = wasQuoted ? shownAs(decodeWords(headerValue(splitHeadersBody(original).headerBlock, "from"))) : headers.fromAddress;
  return { source, sender, forwardedBy, isEmail, original, markup, headers, identityFlags, tracking };
}

/**
 * The texts a mail program may show for the original, each below its headers:
 * the whole original, its text part decoded, and its HTML part as text.
 * The two parts are meant to say the same, but nothing makes them, and a reader
 * sees only one. So each has to be scored. Texts that differ only in their
 * spacing are listed once.
 */
export function readingsOf({ original, markup }: EmailSourceAnalysis): string[] {
  const hasHeaders = startsWithHeader(original);
  const headers = hasHeaders ? splitHeadersBody(original).headerBlock : "";
  const parts = [hasHeaders ? textParts(original).plain : "", markup && htmlToText(markup, "keep")];
  const readings = [decodeInPlace(original), ...parts.filter((part) => part.trim()).map((part) => `${headers}\n\n${part}`.trim())];
  return distinct(readings);
}

/** The texts without repeats, in order. Spacing doesn't tell two apart. */
export function distinct(texts: string[]): string[] {
  const seen = new Set<string>();
  return texts.filter((text) => {
    const key = text.replace(/\s+/g, " ").trim();
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * The results of a check, as the page lists them. The server scores a paste as
 * it is and as the email in it, and answers with the worse, so its verdict on a
 * sender may be on whoever sent the paste. Where the page names somebody else, it
 * says nothing about them, only about the message.
 */
export function listedResults({ isEmail, sender }: EmailSourceAnalysis, results: AnalyzedIdentifier[]): AnalyzedIdentifier[] {
  return results.map((r) => (r.kind === "email" && isEmail && r.value !== sender ? { ...r, kind: "message" } : r));
}
