// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// What a report says about a forwarded email: who it claimed to be from, its
// subject, and its text, without the personal details in them.
//
// This is what the report route does to an email somebody pastes, done before
// the text leaves for the reporter's inbox instead of after they submit it.
//
// Pure module: no React, no I/O. For the server alone: the scrubber has patterns
// that some browsers can't read.

import type { AnalyzedIdentifier } from "@veriguard/detect/scamDetector";
import { stripTrackingParams, withScheme } from "@veriguard/detect/urlSanitizer";
import { worstBy } from "@veriguard/detect/verdictRank";
import { distillEmailContent } from "@/lib/emailDistiller";
import type { EmailSourceAnalysis } from "@/lib/emailSource";
import { scrubPii, scrubUrlPii } from "@/lib/piiScrubber";
import { readableSite } from "@/lib/readableAddress";
import type { ReportDraft } from "@/lib/reportDraft";

/** The longest link reportPrefill carries. */
const MAX_LINK = 300;

/**
 * A link as a report can name it: whole if it is short and says nothing about
 * the person it was sent to, else without its query, else the site alone.
 */
export function reportableLink(link: string): string {
  let url: URL;
  try {
    url = new URL(withScheme(stripTrackingParams(link)));
  } catch {
    return "";
  }
  return [url.href, url.origin + url.pathname, `${url.origin}/`]
    .find((form) => form.length <= MAX_LINK && scrubUrlPii(form) === form) ?? "";
}

/** The lines a report has no use for: whom the email went to, when, and addresses that are scrubbed anyway. */
const LEFT_OUT = /^(?:To|Date|Reply-To): /;
const HEADER = /^(?:From|Reply-To|To|Subject|Date): /;

/**
 * The text for the report's content field. `link` is the one the report accuses.
 * Links are taken out of the text, so its site is named once at the top: a
 * report whose text doesn't mention what it accuses has to be reviewed by hand.
 */
export function reportContent(original: string, link: string): string {
  const lines = scrubPii(distillEmailContent(original)).split("\n");
  const end = lines.findIndex((line) => !HEADER.test(line));
  const headers = (end < 0 ? lines : lines.slice(0, end)).filter((line) => !LEFT_OUT.test(line));
  const body = end < 0 ? "" : lines.slice(end).join("\n").trim();
  const site = link && `Link: ${new URL(link).origin}`;
  return [headers.join("\n"), site, body].filter(Boolean).join("\n\n");
}

/** The report on a forwarded email, for the person who forwarded it to check and submit. */
export function draftReport(
  { original, headers }: Pick<EmailSourceAnalysis, "original" | "headers">,
  results: readonly AnalyzedIdentifier[],
): ReportDraft {
  const first = (kind: AnalyzedIdentifier["kind"]) => results.find((r) => r.kind === kind)?.value;
  // The worst link, not the first: that may be the logo of the company the
  // scammer claims to be.
  const worst = worstBy(
    results.filter((r) => r.kind === "url" && readableSite(r.value)),
    (r) => r.result.verdict,
  );
  const scamUrl = worst ? reportableLink(worst.value) : "";
  const scamEmail = headers.fromAddress || first("email");
  const scamPhone = first("phone");
  const { spf, dkim, dkimDomain, dmarc } = headers;
  return {
    // A sender address means we're looking at email source; otherwise fall back
    // to whatever identifier the detector actually scored.
    type: scamEmail ? "email" : scamUrl ? "url" : scamPhone ? "phone" : "custom",
    scamUrl,
    scamEmail,
    scamReplyTo: headers.replyTo,
    scamPhone,
    // Without a label, a report from this link can't be told from one somebody
    // typed the address of the form for.
    source: "email",
    content: reportContent(original, scamUrl),
    checks: { spf, dkim, dkimDomain, dmarc },
  };
}
