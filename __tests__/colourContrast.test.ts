// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// WCAG 2.x AA for small text: the text tokens against the dark surfaces.

const CSS = readFileSync(resolve(__dirname, "..", "app/globals.css"), "utf8");

type RGB = number[];

function token(name: string): RGB {
  const hex = CSS.match(new RegExp(`--${name}:\\s*#([0-9a-fA-F]{6})\\b`))?.[1];
  if (!hex) throw new Error(`--${name} is not a hex token in globals.css`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: RGB, b: RGB): number {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

/** `over` at the given opacity on top of `under`. */
const tint = (over: RGB, under: RGB, alpha: number): RGB =>
  over.map((v, i) => Math.round(v * alpha + under[i] * (1 - alpha)));

describe("text colour contrast", () => {
  it.each(["text-dim", "faint", "clear-text", "scam-text"])("--%s reads on --ink and --ink-2", (name) => {
    for (const ground of ["ink", "ink-2"]) {
      expect(contrast(token(name), token(ground)), ground).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("--faint reads on --ink-3", () => {
    expect(contrast(token("faint"), token("ink-3"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["ink", "ink-2"])("--clear-text reads on a --clear tint over --%s", (ground) => {
    const tinted = tint(token("clear"), token(ground), 0.12);
    expect(contrast(token("clear-text"), tinted)).toBeGreaterThanOrEqual(4.5);
  });
});
