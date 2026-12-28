// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The committed list of what every signal declares, held to the registry, so
// that a new weight, channel or rule is a line in the pull request that made it.
//
// It covers the declarations only. A phrase added to a list, or a regex changed
// inside `evaluate`, moves scores without moving this file: the pinned scores
// and both evals are what answer for those.

import { describe, it, expect } from "vitest";
import { signalInventory } from "@veriguard/detect/signalRegistry";

/** One line per signal, so a diff names the signal that changed. */
function serialise(): string {
  const lines = signalInventory().map((entry) =>
    JSON.stringify(
      // `reads` is a set. Reordering a declaration is not a change to report.
      { ...entry, reads: [...entry.reads].sort() },
      // 45 × 0.7 is 31.499999999999996.
      (_, value) => (typeof value === "number" ? Number(value.toFixed(2)) : value),
    ),
  );
  return `[\n${lines.join(",\n")}\n]\n`;
}

describe("the signal inventory", () => {
  it("matches the registry (if the change is intended: npm run signals, and commit the file)", async () => {
    await expect(serialise()).toMatchFileSnapshot("../packages/detect/signal-inventory.json");
  });
});
