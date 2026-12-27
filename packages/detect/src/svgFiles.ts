// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Whether an email sends an .svg file, or links to one it carries inside itself.
//
// `.svg` is also an ordinary asset extension, in the logo and tracking-pixel
// references at the foot of most marketing email. So one only counts when it is the
// thing being *sent*, by two narrow cues, both learned from review:
//
//   - Attachment language proper, not a bare verb. Accepting see/open/download/view
//     made "View in browser <img …/logo.svg>", the standard marketing header, a
//     phishing hit.
//   - Or a payload-framing noun (invoice, statement, receipt, remittance). Not a bare
//     "file" or "document": "our logo.svg file lives in the shared drive" is office
//     chatter.
//
// Find the `.svg` token, then ask what precedes it. Asking both in one pattern took
// variable-length lookbehinds, which are re-tried at every position in the text, so
// the cost grew with the SQUARE of the message length: 169ms at 16 KB, 8.1s at
// 128 KB. The text is whatever was in the mail somebody forwarded, so a stranger
// chooses it. `bareHost.ts` went the same way for hostnames.
//
// Every exclusion below is a measured false positive rather than a precaution.

/** Attachment language proper, not a bare verb. */
const ATTACH_WORD = /\b(?:attach(?:ment|ments|ed|ing)?|enclosed)\b/i;
/** Payload framing, which stands in for an attachment word. */
const PAYLOAD_NOUN = /\b(?:invoice|statement|receipt|remittance)\b/i;

/**
 * How far either side of the token each cue may sit. A payload noun is weaker
 * evidence than an attachment word, so it has to sit closer.
 */
const ATTACH_WINDOW = 40;
const PAYLOAD_WINDOW = 20;

/** A run of the characters a filename is made of. */
const FILENAME_RUN = /[\w.-]+/g;
const WORD_CHAR = /\w/;

/**
 * Each filename ending `.svg` in a line, with where it starts.
 *
 * Gives exactly what `/\b[\w.-]+\.svg\b/gi` matched, in linear time. That
 * pattern was quadratic on a long run of filename characters with no `.svg`
 * boundary at its end, such as a host built of many short labels: from each
 * word start in the run, `[\w.-]+` ran to the end of the run and backed off
 * looking for `.svg`. Measured through `checkEmail`: 12ms at 8 KB, 160ms at
 * 32 KB, against an `analyzeContent` that is otherwise linear.
 *
 * The pattern's matches can be read off each maximal run directly. A run's
 * left edge is a word boundary only if its first character is a word
 * character. Otherwise the first boundary in the run is its first word
 * character, so that is where a match starts. Greedy `[\w.-]+` then backs off
 * to the run's LAST `.svg` that is followed by a boundary, which is the end of
 * the run or a `.` or `-`. That consumes every candidate in the run, so each
 * run holds at most one match.
 */
function* svgTokens(line: string): Generator<{ start: number; end: number }> {
  for (const m of line.matchAll(FILENAME_RUN)) {
    const run = m[0];
    let first = 0;
    while (first < run.length && !WORD_CHAR.test(run[first])) first++;
    const lower = run.toLowerCase();
    for (let dot = lower.lastIndexOf(".svg"); dot > first; dot = lower.lastIndexOf(".svg", dot - 1)) {
      const after = dot + 4;
      if (after === run.length || !WORD_CHAR.test(run[after])) {
        yield { start: m.index + first, end: m.index + after };
        break;
      }
    }
  }
}

/**
 * How far back to look for the attribute or scheme that would make this token
 * an asset reference. A `src="…"` whose value runs longer than this before
 * reaching the filename is not a shape real mail produces.
 */
const ASSET_CONTEXT = 200;

/**
 * Is this `.svg` an asset reference — a logo, a tracking pixel — rather than a
 * file being sent? Three shapes, each one a flag a real email used to get:
 *
 *   · an absolute URL (`https://cdn.example.com/logo.svg`);
 *   · a quoted attribute value (`<img src="/assets/logo.svg">`);
 *   · an unquoted or root-relative one (`<img src=/assets/logo.svg>`,
 *     `<img src=logo.svg>`), which the quoted shape alone misses.
 *
 * Asked of a short slice that ends where the token starts, and anchored there with
 * `$`: the question is what sits immediately before this token, not whether the
 * shape appears anywhere.
 */
function isAssetReference(before: string): boolean {
  return (
    /https?:\/\/[^\s"']*$/i.test(before) ||
    /(?:src|href)\s*=\s*["'][^"']*$/i.test(before) ||
    /(?:src|href)\s*=\s*[^\s"'<>]*$/i.test(before)
  );
}

/**
 * Does the message present a `.svg` as something it is sending?
 *
 * The cue may come before the filename ("the attached invoice.svg") or after it
 * ("statement.svg is attached").
 */
export function hasAttachedSvg(text: string): boolean {
  // One line at a time. The standard marketing header puts "View in browser" and a
  // logo reference on one line and the body below, and matching across lines made
  // every such email a phishing hit.
  return text.split(/\r?\n/).some((line) => {
    for (const { start, end } of svgTokens(line)) {
      if (isAssetReference(line.slice(Math.max(0, start - ASSET_CONTEXT), start))) continue;

      // The window INCLUDES the token, so the cue may sit inside the filename.
      // `receipt-8821.svg` on its own is a hit, and that is the common real shape:
      // the attacker names the file to look like the document it claims to be.
      const near = (window: number, cue: RegExp): boolean =>
        cue.test(line.slice(Math.max(0, start - window), end + window));
      if (near(ATTACH_WINDOW, ATTACH_WORD) || near(PAYLOAD_WINDOW, PAYLOAD_NOUN)) return true;
    }
    return false;
  });
}

const SVG_DATA_URI = /data:image\/svg\+xml[;,]/gi;

/**
 * Does the message link to an SVG carried whole inside a `data:` URI?
 *
 * The same trick as an attached `.svg` with no filename for hasAttachedSvg to
 * find. An embedded logo or background is the ordinary use, so one that is an
 * image source or a CSS `url()` does not count; what is left is a link to open.
 */
export function linksToInlineSvg(text: string): boolean {
  return [...text.matchAll(SVG_DATA_URI)].some(({ index }) => {
    const before = text.slice(Math.max(0, index - 20), index);
    return !/(?:\bsrc(?:set)?|xlink:href)\s*=\s*(?:3D)?["']?$|url\(\s*(?:["']|&quot;)?$/i.test(before);
  });
}
