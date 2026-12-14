// Shared by atan2.test.ts and a run of the same sample under another platform's node: the seeded
// sample of (y, x) pairs and the digest of the plain-JS atan2's outputs on it.

import { createHash } from "node:crypto";
import { atan2 } from "../src/ui/atan2";

const buf = new DataView(new ArrayBuffer(8));
const bits = (v: number): bigint => {
  buf.setFloat64(0, v);
  return buf.getBigUint64(0);
};
export const hex = (v: number): string => bits(v).toString(16).padStart(16, "0");
/** Doubles of one sign ordered as integers; the ulp distance between a and b. */
const ordered = (v: number): bigint => {
  const b = bits(v);
  return b >> 63n ? -(b & 0x7fffffffffffffffn) : b;
};
export const ulps = (a: number, b: number): bigint => {
  const d = ordered(a) - ordered(b);
  return d < 0n ? -d : d;
};

/** A seeded xorshift32 in [0, 1), so the sample is the same on every run. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2 ** 32;
  };
}

/** Random (y, x) pairs: every quadrant, wide magnitudes, field-sized coordinates, and near-reversals. */
export function sample(n: number): [number, number][] {
  const r = rng(20261213);
  const sign = (): number => (r() < 0.5 ? -1 : 1);
  const wide = (): number => sign() * (1 + r()) * 2 ** Math.floor(r() * 160 - 80);
  const field = (): number => sign() * r() * 60;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const kind = i % 4;
    if (kind === 0) out.push([wide(), wide()]);
    else if (kind === 1) out.push([field(), field()]);
    else if (kind === 2) {
      // Nearly straight behind a man heading along +x: x < 0 and y tiny next to it (the SR10 case).
      const x = -(0.01 + r() * 10);
      out.push([sign() * r() * Math.abs(x) * 2 ** -Math.floor(r() * 70), x]);
    } else {
      // Near the axes and the diagonals, where atan's ranges meet.
      const x = field() || 1;
      const t = [0.4375, 0.6875, 1, 1.1875, 2.4375, 2 ** 60, 2 ** -60][i % 7] as number;
      out.push([x * t * (1 + (r() - 0.5) * 1e-12) * sign(), x]);
    }
  }
  return out;
}

export const SPECIAL = [0, -0, 1, -1, 0.5, -3.5, Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE, Infinity, -Infinity, NaN, 2 ** 66, -(2 ** -27)];

/** The first 16 hex digits of sha256 over the outputs on the seeded sample and every special pair (NaN as "nan": its bits are not portable). */
export function outputDigest(): string {
  const h = createHash("sha256");
  const put = (v: number): void => {
    h.update(Number.isNaN(v) ? "nan" : hex(v));
  };
  for (const [y, x] of sample(200_000)) put(atan2(y, x));
  for (const y of SPECIAL) for (const x of SPECIAL) put(atan2(y, x));
  return h.digest("hex").slice(0, 16);
}
