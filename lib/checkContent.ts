// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Scores what somebody sent us to check, in every form a reader may see it.
//
// The engine scores one text, as it is. An email can hide its text from that:
// inside a friend's forward the first headers are the friend's, a base64 body
// says nothing until it is decoded, and an HTML part may say something else
// than the text part beside it. So each reading is scored, and the worst one
// counts. A text that is no email has just the one reading.
//
// The Check page and the forward-to-us inbox both come through here, so the same
// email gets the same verdict on both.

import { analyzeContent, type AnalyzedIdentifier, type AnalyzeOptions } from "@veriguard/detect/scamDetector";
import { evidenceFor, isWorse, worstBy, type Verdict } from "@veriguard/detect/verdictRank";
import { analyseEmailSource, distinct, readingsOf } from "@/lib/emailSource";
import { decodeInPlace, isEncodedText } from "@/lib/mime";

type Blocklist = Parameters<typeof analyzeContent>[1];
type Region = Parameters<typeof analyzeContent>[2];

export interface CheckedText {
  /** The reading that counted. */
  text: string;
  results: AnalyzedIdentifier[];
}

/**
 * Scores each text and keeps the worst, by the verdict a reader is shown. The
 * score decides only between two warnings: where neither text has one, a few
 * points more in the second are no reason to show it instead of the first.
 *
 * Base64 doesn't read as English, so the engine says "unknown" of it. That is no
 * finding where the decoded text is here as well.
 */
export async function checkTexts(texts: string[], blocklist?: Blocklist, region?: Region, options?: AnalyzeOptions): Promise<CheckedText> {
  const scored: (CheckedText & { verdict: Verdict; score: number })[] = [];
  for (const text of texts) {
    const results = await analyzeContent(text, blocklist, region, options);
    const verdict = worstBy(results, (r) => r.result.verdict)?.result.verdict ?? "unknown";
    scored.push({ text, results, verdict, score: evidenceFor(results).score });
  }
  const isRead = ({ text, verdict }: (typeof scored)[number]) => verdict !== "unknown" || !isEncodedText(text);
  const counted = scored.some(isRead) ? scored.filter(isRead) : scored;
  const { text, results } = counted.reduce((worst, next) => {
    const isStronger = next.verdict === worst.verdict && isWorse(next.verdict, "unknown") && next.score > worst.score;
    return isWorse(next.verdict, worst.verdict) || isStronger ? next : worst;
  });
  return { text, results };
}

/** Scores a paste: as it is, and as the email in it, if there is one. */
export function checkContent(content: string, blocklist?: Blocklist, region?: Region, options?: AnalyzeOptions): Promise<CheckedText> {
  const email = analyseEmailSource(content);
  return checkTexts(email.isEmail ? distinct([decodeInPlace(content), ...readingsOf(email)]) : [content], blocklist, region, options);
}
