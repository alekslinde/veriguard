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
import { decodeWords, headerValue, splitHeadersBody } from "@/lib/mime";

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
  return { source, sender, forwardedBy, isEmail, original, headers, identityFlags, tracking };
}

/**
 * The results of a check, as the page lists them. The server scores a paste as
 * it is, so its verdict on a sender is on whoever sent that. Where the page
 * names somebody else, it says nothing about them, only about the message.
 */
export function listedResults({ isEmail, sender }: EmailSourceAnalysis, results: AnalyzedIdentifier[]): AnalyzedIdentifier[] {
  return results.map((r) => (r.kind === "email" && isEmail && r.value !== sender ? { ...r, kind: "message" } : r));
}
