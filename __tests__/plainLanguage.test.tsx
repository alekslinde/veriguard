// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The plain-language bundle, and the steps every verdict ends in.
//
// The reading-level limits below keep the words short. They can't show that a
// reader understands them or can act on them; only a reader can.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import enMessages from "@/messages/en.json";
import simpleMessages from "@/messages/en-simple.json";
import { LangProvider, LANG_STORAGE_KEY } from "@/lib/lang";
import VerdictBadge, { STEPS, Tactics } from "@/components/VerdictBadge";
import PlainWordsToggle from "@/components/PlainWordsToggle";
import { formatVerdictEmail } from "@/lib/verdictSummary";
import type { CheckResult } from "@veriguard/detect/scamDetector";

const base = enMessages as Record<string, string>;
const simple = simpleMessages as Record<string, string>;
const VERDICTS = ["safe", "suspicious", "likely_scam", "unknown"] as const;

const placeholders = (s: string): string[] => s.match(/\{\w+\}/g) ?? [];
const words = (s: string): string[] => s.match(/[a-z][a-z'’]*/gi) ?? [];
const sentences = (s: string) => s.split(/[.?!:]+(?:\s|$)/).filter((x) => words(x).length > 0);
const readable = (s: string) => s.replace(/\{\w+\}|\*\*|→/g, " ");

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|[^dt]ed|[^laeiouy]e)$/, "").match(/[aeiouy]+/g);
  return Math.max(1, groups?.length ?? 1);
}

/** Flesch-Kincaid grade over a set of strings, taken as one text. */
function grade(texts: string[]): number {
  const all = texts.map(readable);
  const w = all.flatMap(words);
  const s = all.flatMap(sentences).length;
  const syl = w.reduce((n, x) => n + syllables(x), 0);
  return 0.39 * (w.length / s) + 11.8 * (syl / w.length) - 15.59;
}

describe("the plain-language bundle", () => {
  it("only rewords keys the base bundle has", () => {
    expect(Object.keys(simple).filter((k) => !(k in base))).toEqual([]);
  });

  it("invents no placeholder", () => {
    // A dropped one is allowed: the clincher line leaves out the quoted finding.
    const wrong = Object.keys(simple).filter((k) =>
      placeholders(simple[k]).some((p) => !placeholders(base[k]).includes(p)),
    );
    expect(wrong).toEqual([]);
  });

  it("covers the results sheet, apart from words that are already plain", () => {
    const ALREADY_PLAIN = new Set([
      "verdict.suspicious.nextSteps", "verdict.likely_scam.nextSteps", "verdict.unknown.nextSteps",
      "verdict.step.reportTo", "verdict.score.scam", "verdict.breakdown.heading",
      "verdict.words.simple", "verdict.words.standard", "verdict.evidence.show",
      "verdict.evidence.source.link", "verdict.evidence.source.message",
      "verdict.evidence.source.sender", "verdict.evidence.source.phone",
      "verdict.evidence.source.attachment", "verdict.evidence.source.score",
      "email.analysis.from", "phone.type", "phone.country", "phone.area",
      "phone.lineType.mobile", "phone.lineType.voip", "phone.lineType.emergency",
      // In the base bundle, but on no page.
      "verdict.lowRisk", "verdict.highRisk", "verdict.overall.heading",
      "verdict.evidence.caption", "verdict.evidence.none",
    ]);
    const onSheet = Object.keys(base).filter((k) => /^(verdict|pressure|tracking|email\.analysis|phone)\./.test(k));
    expect(onSheet.filter((k) => !(k in simple) && !ALREADY_PLAIN.has(k))).toEqual([]);
  });

  it("reads at about grade 6 or below, and lower than the standard words", () => {
    const keys = Object.keys(simple);
    const plain = grade(keys.map((k) => simple[k]));
    expect(plain).toBeLessThanOrEqual(6);
    expect(plain).toBeLessThan(grade(keys.map((k) => base[k])));
  });

  it("keeps every sentence short, with no dashes or semicolons", () => {
    const long = Object.entries(simple).flatMap(([k, v]) =>
      sentences(readable(v)).filter((s) => words(s).length > 18).map((s) => `${k}: ${s}`),
    );
    expect(long).toEqual([]);
    expect(Object.entries(simple).filter(([, v]) => /[—–;]/.test(v))).toEqual([]);
  });

  it("never turns a clean result into a promise of safety", () => {
    expect(simple["verdict.safe.sub"]).toMatch(/does not mean it is safe/);
    expect(simple["verdict.score.band.safe"]).toMatch(/does not mean it is safe/);
    expect(simple["verdict.coverage.advice"]).toMatch(/does not mean it is safe/);
  });

  it("doesn't say a clean result found nothing, as it can list a small finding", () => {
    for (const key of ["verdict.safe.label", "verdict.safe.status"]) {
      expect(simple[key]).toMatch(/no clear signs/i);
    }
  });
});

describe("the tactics list", () => {
  it("reads out the tag only on the tactics it found", () => {
    const { container } = render(<Tactics signals={result("likely_scam").signals!} />);
    const tags = [...container.querySelectorAll("li > span:last-child")];
    expect(tags).toHaveLength(6);
    expect(tags.filter((tag) => !tag.hasAttribute("aria-hidden"))).toHaveLength(1);
  });
});

function result(verdict: CheckResult["verdict"]): CheckResult {
  return {
    verdict,
    score: verdict === "likely_scam" ? 78 : verdict === "suspicious" ? 32 : 0,
    signals:
      verdict === "likely_scam" || verdict === "suspicious"
        ? [{ text: "Urgent payment request with a deadline", points: 32, source: "message" }]
        : [],
    details: "",
  } as unknown as CheckResult;
}

const sheet = (verdict: CheckResult["verdict"]) =>
  render(
    <LangProvider>
      <PlainWordsToggle />
      <VerdictBadge result={result(verdict)} region="AU" />
    </LangProvider>,
  ).container;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the steps under a verdict", () => {
  it.each(VERDICTS)("gives %s at least one, in both voices", (verdict) => {
    for (const locale of ["en", "en-simple"]) {
      localStorage.setItem(LANG_STORAGE_KEY, locale);
      const items = [...sheet(verdict).querySelectorAll("ol > li")];
      expect(items).toHaveLength(STEPS[verdict].length);
      expect(items.length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it("names a number the reader already holds wherever it says to check", () => {
    for (const bundle of [base, simple]) {
      for (const key of ["verdict.step.checkCompany", "verdict.step.safeCheck", "verdict.step.callBank"]) {
        expect(bundle[key], key).toMatch(/back of your card/);
      }
    }
    for (const verdict of ["safe", "suspicious", "unknown"] as const) {
      expect(STEPS[verdict].some((k) => /checkCompany|safeCheck/.test(k)), verdict).toBe(true);
    }
  });

  it("puts the bank first, and the report before the delete", () => {
    const steps = STEPS.likely_scam;
    const at = (k: string) => steps.findIndex((s) => s === `verdict.step.${k}`);
    expect(at("callBank")).toBeLessThan(at("reportTo"));
    expect(at("callBank")).toBeGreaterThan(-1);
    expect(at("reportTo")).toBeLessThan(at("block"));
  });

  it("gives the emailed reply the same way to check", () => {
    const reply = formatVerdictEmail({ results: [], emailFlags: ["Reply-To goes elsewhere"], pixelReport: null });
    expect(reply.text).toContain(base["verdict.step.checkCompany"]);
  });
});

describe("the sheet in plain words", () => {
  it("puts the steps before the findings, and folds the findings", () => {
    localStorage.setItem(LANG_STORAGE_KEY, "en-simple");
    const el = sheet("likely_scam");
    const details = el.querySelector("details")!;
    expect(el.textContent).toContain(simple["verdict.likely_scam.label"]);
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toBe("See what we found (1)");
    expect(details.textContent).toContain("Urgent payment request");
    expect(el.querySelector("ol")!.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the standard sheet as it was: findings open, steps last", () => {
    const el = sheet("likely_scam");
    expect(el.querySelector("details")).toBeNull();
    const evidence = el.querySelector("ul")!;
    expect(evidence.compareDocumentPosition(el.querySelector("ol")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(VERDICTS)("passes axe for %s", async (verdict) => {
    localStorage.setItem(LANG_STORAGE_KEY, "en-simple");
    sheet(verdict);
    const { violations } = await axe.run(document.body, {
      // Neither can run without layout and a canvas, which jsdom has not got.
      rules: { "color-contrast": { enabled: false }, "label-content-name-mismatch": { enabled: false } },
    });
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

describe("the button between the two", () => {
  it("switches the sheet, remembers it, and switches back", () => {
    const el = sheet("suspicious");
    const button = el.querySelector("button")!;
    expect(button.textContent).toBe(base["verdict.words.simple"]);

    fireEvent.click(button);
    expect(el.textContent).toContain(simple["verdict.suspicious.sub"]);
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en-simple");
    expect(button.textContent).toBe(base["verdict.words.standard"]);

    fireEvent.click(button);
    expect(el.textContent).toContain(base["verdict.suspicious.sub"]);
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en");
  });

  it("still switches when the browser refuses to store the choice", () => {
    const el = sheet("suspicious");
    const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    fireEvent.click(el.querySelector("button")!);
    expect(el.textContent).toContain(simple["verdict.suspicious.sub"]);

    // Let a later choice through, so this one doesn't outlive the test.
    refuse.mockRestore();
    fireEvent.click(el.querySelector("button")!);
    expect(el.textContent).toContain(base["verdict.suspicious.sub"]);
  });
});
