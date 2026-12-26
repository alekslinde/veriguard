// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { countRecent, smoothPath, axisTicks } from "@/lib/feedChart";

describe("countRecent", () => {
  // A fixed clock: the whole point of countRecent taking `now` is that its
  // output doesn't depend on when the test runs.
  const now = Date.parse("2026-08-30T12:00:00Z");
  const day = (iso: string, count: number) => ({ date: iso, count });

  it("counts only days inside the window", () => {
    const byDay = [
      day("2026-08-01", 100), // well outside
      day("2026-08-23", 5),   // exactly on the cutoff
      day("2026-08-28", 3),
      day("2026-08-30", 2),
    ];
    expect(countRecent(byDay, now)).toBe(10);
  });

  it("returns 0 for an empty feed", () => {
    // The case that produced the visibly empty half of the stats card: a feed
    // with nothing recent is normal, and must report zero rather than break.
    expect(countRecent([], now)).toBe(0);
  });

  it("returns 0 when everything is older than the window", () => {
    expect(countRecent([day("2026-01-01", 40)], now)).toBe(0);
  });

  it("honours a custom window", () => {
    const byDay = [day("2026-08-02", 7), day("2026-08-29", 1)];
    expect(countRecent(byDay, now, 1)).toBe(1);
    expect(countRecent(byDay, now, 365)).toBe(8);
  });

  it("does not mutate its input", () => {
    const byDay = [day("2026-08-29", 1)];
    const copy = structuredClone(byDay);
    countRecent(byDay, now);
    expect(byDay).toEqual(copy);
  });
});

describe("smoothPath", () => {
  const pts = (...ys: number[]) => ys.map((y, i) => ({ x: i * 10, y }));

  it("returns nothing for fewer than two points", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 0, y: 0 }])).toBe("");
  });

  it("starts at the first point and ends at the last", () => {
    const d = smoothPath(pts(10, 4, 8));
    expect(d.startsWith("M0.00,10.00")).toBe(true);
    expect(d.endsWith("20.00,8.00")).toBe(true);
  });

  it("passes exactly through every point", () => {
    // The property that matters: a curve that merely approximates the points
    // would draw a count nobody reported. Every input point must appear as a
    // segment endpoint.
    const input = pts(5, 12, 3, 9, 9, 1);
    const d = smoothPath(input);
    for (const p of input) {
      expect(d).toContain(`${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    }
  });

  it("emits one cubic segment per gap", () => {
    expect((smoothPath(pts(1, 2, 3, 4)).match(/C/g) ?? []).length).toBe(3);
  });

  it("never overshoots the values it connects", () => {
    // A spline through a spike can bulge past it. Control points are clamped to
    // each segment's own range, so no drawn y may fall outside the data range.
    const input = pts(2, 2, 40, 2, 2);
    const d = smoothPath(input);
    const ys = [...d.matchAll(/[ML,C]?[\d.]+,([\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...ys)).toBeLessThanOrEqual(40);
  });

  it("handles a flat series without producing NaN", () => {
    const d = smoothPath(pts(7, 7, 7, 7));
    expect(d).not.toContain("NaN");
  });
});

describe("axisTicks", () => {
  it("always includes zero", () => {
    expect(axisTicks(9)[0]).toBe(0);
    expect(axisTicks(0)).toEqual([0]);
  });

  it("covers the maximum", () => {
    for (const max of [1, 3, 7, 9, 12, 47, 130, 999]) {
      const ticks = axisTicks(max);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    }
  });

  it("uses round steps a reader recognises", () => {
    // The point of the 1/2/5 ladder: labels land on 0/5/10, not on whatever
    // the data's maximum happens to divide into.
    expect(axisTicks(9)).toEqual([0, 5, 10]);
    expect(axisTicks(12)).toEqual([0, 5, 10, 15]);
    expect(axisTicks(7)).toEqual([0, 5, 10]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
  });

  it("keeps an even step throughout", () => {
    const ticks = axisTicks(47);
    const steps = ticks.slice(1).map((v, i) => v - ticks[i]);
    expect(new Set(steps.map((s) => s.toFixed(6))).size).toBe(1);
  });

  it("survives junk input rather than looping forever", () => {
    expect(axisTicks(-5)).toEqual([0]);
    expect(axisTicks(NaN)).toEqual([0]);
    expect(axisTicks(Infinity)).toEqual([0]);
  });
});
