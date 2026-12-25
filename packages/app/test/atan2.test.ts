// The plain-JS atan2 (src/ui/atan2.ts): within 1 ulp of Math.atan2 everywhere, IEEE's special cases
// exact, and the same bits on every platform (the pinned digest was taken on macOS arm64 and on x64).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atan, atan2 } from "../src/ui/atan2";
import { hex, outputDigest, rng, sample, SPECIAL, ulps } from "./atan2.checks";

describe("atan2: a plain-JS port of fdlibm's e_atan2.c", () => {
  it("the input SR10 seed 73 play 164 turned on gives x64's bits on every chip", () => {
    expect(hex(atan2(1.1733330652456502, -3.8368918393808507))).toBe("4006c23145364442");
  });

  it("agrees with Math.atan2 on every pair of special values (zeros, signed zeros, infinities, NaN)", () => {
    const bad: string[] = [];
    for (const y of SPECIAL) for (const x of SPECIAL) {
      const a = atan2(y, x);
      const m = Math.atan2(y, x);
      // NaN for NaN; a zero only as the same signed zero; anything else within 1 ulp.
      const ok = Number.isNaN(m) ? Number.isNaN(a) : Object.is(a, m) || (a !== 0 && m !== 0 && ulps(a, m) <= 1n);
      if (!ok) bad.push(`atan2(${y}, ${x}) = ${a}, Math.atan2 ${m}`);
    }
    expect(bad).toEqual([]);
  });

  it("is within 1 ulp of Math.atan2 on 200,000 seeded pairs in every quadrant", () => {
    let worst = 0n;
    const bad: string[] = [];
    for (const [y, x] of sample(200_000)) {
      const d = ulps(atan2(y, x), Math.atan2(y, x));
      if (d > worst) worst = d;
      if (d > 1n && bad.length < 10) bad.push(`atan2(${y}, ${x}): ${d} ulp`);
    }
    expect(bad).toEqual([]);
    expect(worst).toBeLessThanOrEqual(1n);
  });

  it("atan is within 1 ulp of Math.atan, and odd", () => {
    const r = rng(7);
    for (let i = 0; i < 50_000; i++) {
      const v = (r() < 0.5 ? -1 : 1) * (1 + r()) * 2 ** Math.floor(r() * 140 - 70);
      expect(ulps(atan(v), Math.atan(v)) <= 1n, `atan(${v})`).toBe(true);
      expect(Object.is(atan(-v), -atan(v)), `atan(-${v})`).toBe(true);
    }
  });

  it("gives the same bits on every platform: the digest of its outputs on the seeded sample is pinned", () => {
    expect(outputDigest()).toBe("7b578c4bb922cd13");
  });

  // The helpers below are for the gap tests: a result passes if it is NaN for NaN, the same signed zero, or within 1 ulp.
  const agrees = (a: number, m: number): boolean =>
    Number.isNaN(m) ? Number.isNaN(a) : Object.is(a, m) || (a !== 0 && m !== 0 && ulps(a, m) <= 1n);
  const up = (v: number, k: number): number => {
    // v moved k doubles toward +Infinity (v positive and finite).
    const b = new DataView(new ArrayBuffer(8));
    b.setFloat64(0, v);
    b.setBigUint64(0, b.getBigUint64(0) + BigInt(k));
    return b.getFloat64(0);
  };
  const downBy = (v: number, k: number): number => up(v, -k);
  const check = (pairs: [number, number][]): string[] => {
    const bad: string[] = [];
    for (const [y, x] of pairs) {
      const a = atan2(y, x);
      const m = Math.atan2(y, x);
      if (!agrees(a, m)) bad.push(`atan2(${y}, ${x}) = ${a}, Math.atan2 ${m}`);
    }
    return bad;
  };

  it("keeps the sign of zero results: atan2(+-0, +-0) and atan2(+-0, x) for x of either sign", () => {
    expect(Object.is(atan2(0, 0), 0)).toBe(true);
    expect(Object.is(atan2(-0, 0), -0)).toBe(true);
    expect(Object.is(atan2(0, -0), Math.PI)).toBe(true);
    expect(Object.is(atan2(-0, -0), -Math.PI)).toBe(true);
    expect(Object.is(atan2(0, 5), 0)).toBe(true);
    expect(Object.is(atan2(-0, 5), -0)).toBe(true);
    expect(Object.is(atan2(0, -5), Math.PI)).toBe(true);
    expect(Object.is(atan2(-0, -5), -Math.PI)).toBe(true);
    expect(Object.is(atan2(0, Infinity), 0)).toBe(true);
    expect(Object.is(atan2(-0, Infinity), -0)).toBe(true);
    expect(Object.is(atan2(0, -Infinity), Math.PI)).toBe(true);
    expect(Object.is(atan2(-0, -Infinity), -Math.PI)).toBe(true);
  });

  it("returns the exact IEEE constants on the axes and diagonals", () => {
    expect(Object.is(atan2(1, 0), Math.PI / 2)).toBe(true);
    expect(Object.is(atan2(-1, -0), -Math.PI / 2)).toBe(true);
    expect(Object.is(atan2(Infinity, 3), Math.PI / 2)).toBe(true);
    expect(Object.is(atan2(-Infinity, -3), -Math.PI / 2)).toBe(true);
    expect(Object.is(atan2(Infinity, Infinity), Math.PI / 4)).toBe(true);
    expect(Object.is(atan2(-Infinity, Infinity), -Math.PI / 4)).toBe(true);
    expect(Object.is(atan2(Infinity, -Infinity), (3 * Math.PI) / 4)).toBe(true);
    expect(Object.is(atan2(-Infinity, -Infinity), (-3 * Math.PI) / 4)).toBe(true);
    expect(Object.is(atan2(1, Infinity), 0)).toBe(true);
    expect(Object.is(atan2(-1, Infinity), -0)).toBe(true);
    expect(Object.is(atan2(1, -Infinity), Math.PI)).toBe(true);
    expect(Object.is(atan2(-1, -Infinity), -Math.PI)).toBe(true);
    expect(Object.is(atan2(1, 1), Math.atan2(1, 1))).toBe(true);
  });

  it("returns NaN when either argument is NaN, whatever the other is", () => {
    for (const v of [0, -0, 1, -1, Infinity, -Infinity, NaN]) {
      expect(atan2(NaN, v)).toBeNaN();
      expect(atan2(v, NaN)).toBeNaN();
    }
  });

  it("matches Math.atan2 when x is exactly 1 and exactly -1, for y across every magnitude", () => {
    const pairs: [number, number][] = [];
    for (let e = -1074; e <= 1023; e += 7) {
      const y = 2 ** e * 1.2345;
      for (const x of [1, -1]) pairs.push([y, x], [-y, x]);
    }
    for (const y of [0.5, 1, 2, 0.4375, 0.6875, 1.1875, 2.4375, 3, 1e-300, 1e300]) {
      for (const x of [1, -1]) pairs.push([y, x], [-y, x]);
    }
    expect(check(pairs)).toEqual([]);
  });

  it("is within 1 ulp at, and one ulp either side of, atan's range cuts (7/16, 11/16, 19/16, 39/16) in all four quadrants", () => {
    const pairs: [number, number][] = [];
    for (const t of [7 / 16, 11 / 16, 19 / 16, 39 / 16, 1]) {
      const around = [-3, -2, -1, 0, 1, 2, 3].map((k) => (k < 0 ? downBy(t, -k) : up(t, k)));
      for (const q of around) {
        for (const x of [1, 3, 0.1, 1e10]) {
          for (const sx of [1, -1]) for (const sy of [1, -1]) pairs.push([sy * q * x, sx * x]);
        }
        // atan itself, at the same points.
        expect(ulps(atan(q), Math.atan(q)) <= 1n, `atan(${q})`).toBe(true);
        expect(ulps(atan(-q), Math.atan(-q)) <= 1n, `atan(-${q})`).toBe(true);
      }
    }
    expect(check(pairs)).toEqual([]);
  });

  it("is within 1 ulp on huge and tiny ratios: |y/x| past 2^60 either way, x of either sign, and the far ends of the range", () => {
    const pairs: [number, number][] = [];
    for (const e of [57, 58, 59, 60, 61, 62, 64, 100, 500, 1000]) {
      for (const x of [1, 3.7, 1e-5, 1e5]) {
        for (const sx of [1, -1]) for (const sy of [1, -1]) {
          pairs.push([sy * x * 2 ** e, sx * x]); // huge ratio (y/x may overflow to Infinity)
          pairs.push([sy * x * 2 ** -e, sx * x]); // tiny ratio (may underflow)
        }
      }
    }
    for (const [y, x] of [
      [Number.MAX_VALUE, Number.MIN_VALUE], [Number.MIN_VALUE, Number.MAX_VALUE], [Number.MAX_VALUE, 1], [1, Number.MAX_VALUE],
      [Number.MAX_VALUE, Number.MAX_VALUE], [Number.MIN_VALUE, Number.MIN_VALUE], [1e-320, 1e-320], [1e-320, 1], [1, 1e-320],
    ] as [number, number][]) {
      for (const sx of [1, -1]) for (const sy of [1, -1]) pairs.push([sy * y, sx * x]);
    }
    expect(check(pairs)).toEqual([]);
  });

  it("keeps the sign when the result underflows: atan2(+-tiny, +huge) is +-0 or a subnormal, atan2(+-tiny, -huge) is +-pi", () => {
    for (const [y, x] of [
      [Number.MIN_VALUE, Number.MAX_VALUE], [-Number.MIN_VALUE, Number.MAX_VALUE], [1e-300, 1e300], [-1e-300, 1e300],
      [Number.MIN_VALUE, -Number.MAX_VALUE], [-Number.MIN_VALUE, -Number.MAX_VALUE], [1e-300, -1e300], [-1e-300, -1e300],
    ] as [number, number][]) {
      const a = atan2(y, x);
      const m = Math.atan2(y, x);
      expect(agrees(a, m), `atan2(${y}, ${x}) = ${a}, Math.atan2 ${m}`).toBe(true);
      expect(Object.is(Math.sign(a), Math.sign(m)) || a === m, `sign of atan2(${y}, ${x})`).toBe(true);
    }
  });

  it("is within 1 ulp on subnormal inputs, alone and mixed with normal ones", () => {
    const pairs: [number, number][] = [];
    const subs = [5e-324, 1e-323, 2.5e-323, 1e-310, 2.2250738585072009e-308, 2.2250738585072014e-308, 1e-300];
    const others = [...subs, 1, 0.5, 1e10, 1e-5, 4];
    for (const y of subs) for (const x of others) {
      for (const sx of [1, -1]) for (const sy of [1, -1]) {
        pairs.push([sy * y, sx * x], [sy * x, sx * y]);
      }
    }
    expect(check(pairs)).toEqual([]);
  });

  it("is within 1 ulp of Math.atan2 on a dense sweep of angles around the circle, including the axes and diagonals", () => {
    const pairs: [number, number][] = [];
    const n = 20_000;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 * Math.PI - Math.PI;
      pairs.push([Math.sin(t) * 7.3, Math.cos(t) * 7.3]);
    }
    expect(check(pairs)).toEqual([]);
  });

  it("is odd in y away from the negative x axis: atan2(-y, x) is -atan2(y, x) for x > 0, and mirrors about pi for x < 0", () => {
    const r = rng(99);
    for (let i = 0; i < 20_000; i++) {
      const y = (1 + r()) * 2 ** Math.floor(r() * 80 - 40);
      const x = (1 + r()) * 2 ** Math.floor(r() * 80 - 40);
      expect(Object.is(atan2(-y, x), -atan2(y, x)), `odd at (${y}, ${x})`).toBe(true);
      expect(Object.is(atan2(-y, -x), -atan2(y, -x)), `odd at (${y}, ${-x})`).toBe(true);
    }
  });

  it("returns the same bits when called twice on the same input and in a different order", () => {
    const pairs = sample(2_000);
    const first = pairs.map(([y, x]) => hex(atan2(y, x)));
    const second = [...pairs].reverse().map(([y, x]) => hex(atan2(y, x))).reverse();
    expect(second).toEqual(first);
  });

  it("atan handles its special values: signed zeros, NaN, infinities, and tiny arguments", () => {
    expect(Object.is(atan(0), 0)).toBe(true);
    expect(Object.is(atan(-0), -0)).toBe(true);
    expect(atan(NaN)).toBeNaN();
    expect(Object.is(atan(Infinity), Math.PI / 2)).toBe(true);
    expect(Object.is(atan(-Infinity), -Math.PI / 2)).toBe(true);
    for (const v of [5e-324, 1e-300, 1e-20, 2 ** -28, 2 ** -27, 2 ** -26]) {
      expect(ulps(atan(v), Math.atan(v)) <= 1n, `atan(${v})`).toBe(true);
      expect(Object.is(atan(-v), -atan(v))).toBe(true);
    }
    for (const v of [2 ** 53, 2 ** 66, 2 ** 67, 1e300, Number.MAX_VALUE]) {
      expect(ulps(atan(v), Math.atan(v)) <= 1n, `atan(${v})`).toBe(true);
    }
  });

  it("stays pure: the source calls neither Math.atan2 nor Math.atan, and touches no DOM, Math.random, or clock", () => {
    const src = readFileSync(new URL("../src/ui/atan2.ts", import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/Math\s*\.\s*atan2?\b/);
    expect(src).not.toMatch(/Math\s*\[/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/Date\b|performance\b|document\b|window\b|globalThis|self\./);
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it("does not call Math.atan2 or Math.atan at runtime", () => {
    const real = { atan2: Math.atan2, atan: Math.atan };
    let calls = 0;
    Math.atan2 = (): number => (calls++, NaN);
    Math.atan = (): number => (calls++, NaN);
    try {
      for (const [y, x] of sample(2_000)) atan2(y, x);
      atan(0.3);
    } finally {
      Math.atan2 = real.atan2;
      Math.atan = real.atan;
    }
    expect(calls).toBe(0);
  });
});
