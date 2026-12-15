// Arithmetic for the live sim that gives the same bits on every engine and chip (spec, Locked
// decision 4): only + - * /, comparisons, Math.abs, Math.min, Math.max, Math.floor and the Rng.
// IEEE 754 promises correctly rounded + - * /; it does not promise the same for sqrt's library
// neighbours (sin, exp, hypot and so on), so lengths take their root by fixed Newton steps here.

import type { Rng } from "../rng";
import type { LiveTable } from "./types";

/**
 * Newton steps after the first guess. The guess is off by at most 13% (at m = 0.25); each step
 * squares the relative error (13%, 0.75%, 3e-5, 4e-10, 1e-19), so 4 steps reach full precision
 * and the fifth is margin.
 */
const NEWTON_STEPS = 5;

/**
 * Square root of v with + - * / only. v is scaled into [0.25, 1) by powers of 4 (exact in binary),
 * a straight-line first guess, NEWTON_STEPS Newton steps, then scaled back by the matching power of
 * 2. 0, negatives and NaN give 0; Infinity gives Infinity. Any finite v (up to the largest double)
 * takes the full range reduction.
 */
export function sqrtN(v: number): number {
  if (!(v > 0)) return 0;
  if (v === Infinity) return v;
  let m = v;
  let k = 1;
  while (m >= 1) {
    m *= 0.25;
    k *= 2;
  }
  while (m < 0.25) {
    m *= 4;
    k *= 0.5;
  }
  let g = 0.41731 + 0.59016 * m;
  for (let i = 0; i < NEWTON_STEPS; i++) g = 0.5 * (g + m / g);
  return g * k;
}

/** Length of (x, y). */
export function len2(x: number, y: number): number {
  return sqrtN(x * x + y * y);
}

/** 1 - 2^-52, a factor a hair under 1 (exact in binary). */
const SHRINK = 1 - 1 / 4503599627370496;

/**
 * (x, y) cut to length at most 1 (by len2), written to out. A finite vector of length at most 1
 * keeps its bits, so cutting twice gives the bits of cutting once; any longer finite one becomes a
 * unit vector. A huge one is scaled by its largest part first so the squares stay finite, and a
 * rounding that leaves the result a hair over 1 is shrunk by ulps until it is not.
 */
export function clampUnit(x: number, y: number, out: { x: number; y: number }): void {
  if (len2(x, y) <= 1) {
    out.x = x;
    out.y = y;
    return;
  }
  const big = Math.max(Math.abs(x), Math.abs(y));
  let ux = x;
  let uy = y;
  if (big > 1e150) {
    ux /= big;
    uy /= big;
  }
  const l = len2(ux, uy);
  ux /= l;
  uy /= l;
  while (len2(ux, uy) > 1) {
    ux *= SHRINK;
    uy *= SHRINK;
  }
  out.x = ux;
  out.y = uy;
}

/** y of a piecewise-linear table at x, held flat past both ends. */
export function tableAt(table: LiveTable, x: number): number {
  const first = table[0];
  if (first === undefined) return 0;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < table.length; i++) {
    const b = table[i] as readonly [number, number];
    if (x <= b[0]) {
      const a = table[i - 1] as readonly [number, number];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return (table[table.length - 1] as readonly [number, number])[1];
}

/**
 * One noise term in [-1, 1): the sum of `draws` uniform draws (Irwin-Hall), centred and divided by
 * draws / 2. Bell-shaped for draws of 3 or more; never Box-Muller (it needs log and cos).
 */
export function noise(rng: Rng, draws: number): number {
  let s = 0;
  for (let i = 0; i < draws; i++) s += rng.nextFloat();
  const half = draws * 0.5;
  return (s - half) / half;
}
