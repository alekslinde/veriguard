// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// A report that is filled in already, carried in the link that opens it.
//
// The reply to a forwarded email ends with "Report this scam". We keep no copy of
// that email, so the link itself has to hold what the form needs. All of it
// stands after the "#", which a browser doesn't send: nothing reaches the server
// until the reporter has seen the form and submits it.
//
// The identifiers are reportPrefill's. This adds the message text, which
// lib/reportContent.ts has cleaned, and the results of the sender checks.
//
// Pure module: no React, no I/O. The page loads it, so it must stay small.

import { buildReportQuery, parseReportPrefill, type ReportPrefill } from "@/lib/reportPrefill";

export interface SenderChecks {
  spf: string;
  dkim: string;
  dkimDomain: string;
  dmarc: string;
}

export interface ReportDraft extends ReportPrefill {
  content?: string;
  checks?: SenderChecks;
}

/** As much text as the link may hold, and how long that may be once encoded. Some mail programs cut a link near 2,000. */
const MAX_TEXT = 1000;
const MAX_ENCODED = 1300;
const SHORTENED = "… [shortened]";
/** The form's own limit. A longer text was not written by us. */
const MAX_READ = 2000;

const encodedLength = (text: string) => new URLSearchParams([["", text]]).toString().length;

/** The start of a text that fits in the link, and a mark where it was cut. */
export function shorten(text: string): string {
  const chars = Array.from(text.trim());
  const fits = (n: number) => encodedLength(chars.slice(0, n).join("")) <= MAX_ENCODED;
  if (chars.length <= MAX_TEXT && fits(chars.length)) return chars.join("");
  let low = 0;
  let high = Math.min(chars.length, MAX_TEXT);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return chars.slice(0, low).join("").trimEnd() + SHORTENED;
}

/** What follows the "#". "" when there is nothing to fill in. */
export function buildReportHash({ content, checks, ...prefill }: ReportDraft): string {
  const params = new URLSearchParams(buildReportQuery(prefill));
  if (content?.trim()) params.set("content", shorten(content));
  for (const [name, value] of Object.entries(checks ?? {})) if (value) params.set(name, value);
  return params.toString();
}

/**
 * Read a draft back. Anybody can write such a link, so this trusts it no more
 * than parseReportPrefill does: what is malformed is left out, and the reporter
 * sees the rest in the form.
 */
export function parseReportHash(hash: string): ReportDraft {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const content = params.get("content")?.trim() ?? "";
  const matching = (name: string, shape: RegExp) => {
    const value = params.get(name) ?? "";
    return shape.test(value) ? value : "";
  };
  const checks: SenderChecks = {
    spf: matching("spf", /^[a-z]{1,12}$/),
    dkim: matching("dkim", /^[a-z]{1,12}$/),
    dkimDomain: matching("dkimDomain", /^[a-z0-9.-]{1,255}$/i),
    dmarc: matching("dmarc", /^[a-z]{1,12}$/),
  };
  return {
    ...parseReportPrefill(params),
    ...(content && content.length <= MAX_READ ? { content } : {}),
    ...(checks.spf || checks.dkim || checks.dmarc ? { checks } : {}),
  };
}
