// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// The findings are the hardest text on the results page and the part that says
// why, so they are written for someone who has never read about scams. This
// reads every sentence in the engine's source, so a new finding is held to the
// same words without being added to a list here.

const SRC = join(process.cwd(), "packages/detect/src");

/** Words a reader would have to look up, or that only security people use. */
const JARGON =
  /\b(?:phish\w*|smish\w*|quish\w*|vish\w*|spoof\w*|malware|malicious|impersonat\w*|domains?|subdomains?|tld|urls?|voip|wangiri|oauth\w*|payload|credentials?|adversary|social engineering|jurisdiction|unsolicited|fraudulent|hallmark|dodgy|legit)\b/i;

/** A literal as a reader would see it, with "…" for each value filled in. */
function wording(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => `…${s.literal.text}`).join("");
  return null;
}

const texts: { at: string; text: string }[] = [];
for (const entry of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
  if (!entry.endsWith(".ts")) continue;
  const path = join(SRC, entry);
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node): void => {
    const text = wording(node);
    // A sentence starts with a capital, a number or a filled-in value. Keyword
    // lists are in lower case, and what they hold is the scammer's wording.
    if (text !== null && /^(?:\p{Lu}|\d|…|\.\.\.)/u.test(text) && (/ — /.test(text) || text.split(" ").length > 4) && !/[\\^]|supersede|registered more/.test(text)) {
      texts.push({ at: `${relative(SRC, path)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, text });
    }
    if (text === null) ts.forEachChild(node, visit);
  };
  visit(file);
}

describe("plain findings", () => {
  it("reads the engine's sentences", () => {
    expect(texts.length).toBeGreaterThan(250);
    expect(texts.some((t) => t.text.startsWith("Shortened link"))).toBe(true);
  });

  it("uses no word a reader would have to look up", () => {
    expect(texts.filter((t) => JARGON.test(t.text))).toEqual([]);
  });

  it("says what was found before the dash, in one short clause", () => {
    // The results sheet quotes this part inside its own sentence.
    expect(texts.filter((t) => t.text.includes(" — ") && t.text.split(" — ")[0].length > 110)).toEqual([]);
  });

  it("keeps each sentence short", () => {
    const longest = (t: string) => Math.max(...t.split(/ — |[.!?:] /).map((s) => s.split(" ").length));
    expect(texts.filter((t) => longest(t.text) > 32)).toEqual([]);
  });
});
