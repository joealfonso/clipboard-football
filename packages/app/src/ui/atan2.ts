// atan2 in plain JS, so it gives the same bits on every platform. V8's Math.atan2 is C++ (fdlibm's
// e_atan2.c and s_atan.c, in src/base/ieee754.cc) and differs by one ulp between arm64 and x64: on
// SR10 seed 73 play 164 that ulp turned a pursuer left on arm64 and right on x64 (Joseph 2026-12-13).
// JS arithmetic is IEEE double with no fused multiply-add, so this port gives the same bits on every
// chip (on x64 it matches Math.atan2). Pure: no DOM, no state between calls.
//
// Ported from fdlibm 5.3, e_atan2.c and s_atan.c (with the `quad &= 1` from FreeBSD msun and V8, which gives the same result):
// ====================================================
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
// Developed at SunPro, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================

const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.5707963267948965580e0] as const;
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17] as const;
const AT = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2,
  -3.65315727442169155270e-2, 1.62858201153657823623e-2,
] as const;
const PI = 3.141592653589793; // fdlibm writes 3.1415926535897931160e0, the same double
const PI_LO = 1.2246467991473532e-16; // fdlibm writes 1.2246467991473531772e-16, the same double
const PI_O_2 = 1.5707963267948965580e0;
const PI_O_4 = 7.8539816339744827900e-1;
const TWO_66 = 2 ** 66;
const TWO_M27 = 2 ** -27;

const view = new DataView(new ArrayBuffer(8));
/** The high 32 bits of a double, sign masked off (fdlibm's `ix`). */
function highAbs(v: number): number {
  view.setFloat64(0, v);
  return view.getUint32(0) & 0x7fffffff;
}

/** fdlibm s_atan.c. */
export function atan(x: number): number {
  if (Number.isNaN(x)) return x + x;
  const ax = Math.abs(x);
  if (ax >= TWO_66) return x > 0 ? ATAN_HI[3] + ATAN_LO[3] : -ATAN_HI[3] - ATAN_LO[3];
  let id: number;
  let t = x;
  if (ax < 0.4375) {
    if (ax < TWO_M27) return x;
    id = -1;
  } else {
    t = ax;
    if (ax < 1.1875) {
      if (ax < 0.6875) {
        id = 0;
        t = (2 * t - 1) / (2 + t);
      } else {
        id = 1;
        t = (t - 1) / (t + 1);
      }
    } else if (ax < 2.4375) {
      id = 2;
      t = (t - 1.5) / (1 + 1.5 * t);
    } else {
      id = 3;
      t = -1 / t;
    }
  }
  const z = t * t;
  const w = z * z;
  const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
  const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) return t - t * (s1 + s2);
  const r = (ATAN_HI[id] as number) - (t * (s1 + s2) - (ATAN_LO[id] as number) - t);
  return x < 0 ? -r : r;
}

/** fdlibm e_atan2.c: the angle of (x, y) in [-pi, pi], with IEEE's signed zeros, infinities and NaN. */
export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return x + y;
  if (x === 1) return atan(y);
  const yNeg = y < 0 || Object.is(y, -0);
  const xNeg = x < 0 || Object.is(x, -0);
  if (y === 0) return xNeg ? (yNeg ? -PI : PI) : y;
  if (x === 0) return yNeg ? -PI_O_2 : PI_O_2;
  if (!Number.isFinite(x)) {
    if (!Number.isFinite(y)) return xNeg ? (yNeg ? -3 * PI_O_4 : 3 * PI_O_4) : yNeg ? -PI_O_4 : PI_O_4;
    return xNeg ? (yNeg ? -PI : PI) : yNeg ? -0 : 0;
  }
  if (!Number.isFinite(y)) return yNeg ? -PI_O_2 : PI_O_2;
  // k: the difference of the high words, shifted to the exponent (fdlibm's (iy - ix) >> 20).
  const k = (highAbs(y) - highAbs(x)) >> 20;
  let z: number;
  let quad = (yNeg ? 1 : 0) | (xNeg ? 2 : 0);
  if (k > 60) {
    // |y/x| > 2^60
    z = PI_O_2 + 0.5 * PI_LO;
    quad &= 1;
  } else if (xNeg && k < -60) {
    // 0 > |y|/x > -2^-60
    z = 0;
  } else {
    z = atan(Math.abs(y / x));
  }
  switch (quad) {
    case 0:
      return z;
    case 1:
      return -z;
    case 2:
      return PI - (z - PI_LO);
    default:
      return z - PI_LO - PI;
  }
}
