// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The per-case ratchet: which cases were right in the baseline and are not now.

import type { Outcome } from "./metrics";
import type { Label, Prediction, SuspiciousPolicy } from "./schema";

/** The policy baseline.json is recorded under, and the only one it can judge. */
export const BASELINE_POLICY: SuspiciousPolicy = "flagged";

export interface Baseline {
  generatedAt: string;
  suspiciousAs: string;
  predictions: Record<string, string>;
}

export interface Regression {
  outcome: Outcome;
  before: string;
}

const isRight = (label: Label, prediction: Prediction | string): boolean =>
  prediction === (label === "scam" ? "flagged" : "clean");

/**
 * Cases that went from right to not right, or null when the two runs counted
 * `suspicious` differently. A prediction means something else under each policy,
 * so a difference would describe the flag rather than the engine.
 */
export function findRegressions(
  baseline: Baseline,
  outcomes: Outcome[],
  suspiciousAs: SuspiciousPolicy,
): Regression[] | null {
  if (baseline.suspiciousAs !== suspiciousAs) return null;
  return outcomes.flatMap((outcome) => {
    const before = baseline.predictions[outcome.case.id];
    if (before === undefined) return []; // new case: nothing to regress from
    const { label } = outcome.case;
    return isRight(label, before) && !isRight(label, outcome.prediction) ? [{ outcome, before }] : [];
  });
}
