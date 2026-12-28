// exp in plain JS, so a win probability gives the same bits on every platform. V8's Math.exp can
// differ in the last bit between arm64 and x64 (the same issue as Math.atan2, docs/DECISIONS.md "SR10's
// platform difference traced to one atan2"), and a series rounds to a permille, which a one-ulp
// difference can flip. JS arithmetic is IEEE double with no fused multiply-add, so this port gives the
// same bits on every chip. Pure: no state between calls.
//
// Ported from fdlibm 5.3, e_exp.c:
// ====================================================
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
// Developed at SunPro, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================

const O_THRESHOLD = 7.09782712893383973096e2;
const U_THRESHOLD = -7.45133219101941108420e2;
const LN2_HI = [6.93147180369123816490e-1, -6.93147180369123816490e-1] as const;
const LN2_LO = [1.90821492927058770002e-10, -1.90821492927058770002e-10] as const;
const HALF = [0.5, -0.5] as const;
const INV_LN2 = 1.44269504088896338700e0;
const P1 = 1.66666666666666019037e-1;
const P2 = -2.77777777770155933842e-3;
const P3 = 6.61375632143793436117e-5;
const P4 = -1.65339022054652515390e-6;
const P5 = 4.13813679705723846039e-8;
const TWO_M1000 = 9.33263618503218878990e-302;

const view = new DataView(new ArrayBuffer(8));

function highWord(x: number): number {
  view.setFloat64(0, x);
  return view.getUint32(0);
}

/** x with k added to its binary exponent (x normal, the result normal). */
function addExponent(x: number, k: number): number {
  view.setFloat64(0, x);
  view.setUint32(0, (view.getUint32(0) + k * 0x100000) >>> 0);
  return view.getFloat64(0);
}

export function exp(x: number): number {
  let hx = highWord(x);
  const xsb = (hx >>> 31) & 1;
  hx &= 0x7fffffff;
  if (hx >= 0x40862e42) {
    if (Number.isNaN(x)) return x;
    if (x === Infinity) return Infinity;
    if (x === -Infinity) return 0;
    if (x > O_THRESHOLD) return Infinity;
    if (x < U_THRESHOLD) return 0;
  }
  let hi = 0;
  let lo = 0;
  let k = 0;
  if (hx > 0x3fd62e42) {
    if (hx < 0x3ff0a2b2) {
      hi = x - (LN2_HI[xsb] as number);
      lo = LN2_LO[xsb] as number;
      k = 1 - xsb - xsb;
    } else {
      k = Math.trunc(INV_LN2 * x + (HALF[xsb] as number));
      hi = x - k * LN2_HI[0];
      lo = k * LN2_LO[0];
    }
    x = hi - lo;
  } else if (hx < 0x3e300000) {
    return 1 + x;
  }
  const t = x * x;
  const c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - (lo - (x * c) / (2 - c) - hi);
  if (k >= -1021) return addExponent(y, k);
  return addExponent(y, k + 1000) * TWO_M1000;
}
