// M3 win probability evaluator (engineer's tests, fix round 2026-12-20): the TS evaluator reproduces
// the Python fit's logit at every golden state in data/game/wp.json, and the plain-JS exp agrees with
// Math.exp to the last bits that matter while staying the same function on every platform.

import { describe, expect, it } from "vitest";
import { loadWpModel } from "../../../scripts/game/wp-data";
import { exp, winProbability, wpLogit } from "../src/wp";

const model = loadWpModel();

describe("the golden states of data/game/wp.json", () => {
  it("has a golden list that covers early, late, overtime, neutral and kneel-out states", () => {
    expect(model.golden.length).toBeGreaterThanOrEqual(18);
    expect(model.golden.some((g) => g.state.ot === 1)).toBe(true);
    expect(model.golden.some((g) => g.state.home === 0)).toBe(true);
    expect(model.golden.some((g) => g.state.secs <= 60 && g.state.margin > 0)).toBe(true);
  });

  it.each(model.golden.map((g, i) => [i, g] as const))("state %i: the TS logit is the fit's within 1e-9", (_i, g) => {
    expect(Math.abs(wpLogit(g.state, model) - g.logit)).toBeLessThan(1e-9);
  });

  it("winProbability is the logistic of the logit", () => {
    for (const g of model.golden) expect(winProbability(g.state, model)).toBeCloseTo(1 / (1 + Math.exp(-g.logit)), 10); // the golden logit is kept to 12 significant digits
  });
});

describe("the plain-JS exp (packages/sim/src/wp/exp.ts)", () => {
  it("is within 2.5e-16 relative of Math.exp over [-40, 40]", () => {
    let worst = 0;
    for (let i = 0; i <= 200_000; i++) {
      const x = (i / 200_000) * 80 - 40;
      worst = Math.max(worst, Math.abs(exp(x) - Math.exp(x)) / Math.exp(x));
    }
    expect(worst).toBeLessThan(2.5e-16);
  });

  it("gets the special values right", () => {
    expect(exp(0)).toBe(1);
    expect(exp(1)).toBeCloseTo(Math.E, 15);
    expect(exp(-Infinity)).toBe(0);
    expect(exp(Infinity)).toBe(Infinity);
    expect(Number.isNaN(exp(Number.NaN))).toBe(true);
    expect(exp(800)).toBe(Infinity);
    expect(exp(-800)).toBe(0);
  });

  it("is its own function, not Math.exp: pinned bit patterns, three of them where Math.exp on arm64 differs", () => {
    // Recorded with this exp on arm64 (Node 26) on 2026-12-20. The last three inputs are ones where
    // arm64's Math.exp differs from fdlibm in the last bit, so a platform whose exp leaked in would fail.
    const pinned: [number, string][] = [
      [0.5, "3ffa61298e1e069c"],
      [-2.25, "3fbafb718e8457f7"],
      [10.1, "40d7c5c09a68d572"],
      [-0.001, "3feff7cfe56f1a9e"],
      [-39.8392, "3c570289c432e2c9"],
      [-39.7828, "3c58584fda9f4ee4"],
      [-39.1668, "3c668995cc303c02"],
    ];
    const bits = (x: number): string => {
      const v = new DataView(new ArrayBuffer(8));
      v.setFloat64(0, x);
      return v.getBigUint64(0).toString(16).padStart(16, "0");
    };
    for (const [x, hex] of pinned) expect(bits(exp(x)), `exp(${x})`).toBe(hex);
  });
});
