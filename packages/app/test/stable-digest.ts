// Reference digests that hold on every platform. V8's C++ math (sin, cos, exp, pow, atan2) can
// differ by one ulp between architectures, so a drawing hashed at full precision on arm64 (this Mac)
// gave another digest on Linux x64 (the CI run of 2026-12-04: PR-C1, KR8, TM-C12, TM-C19 and
// LC-C5 (d) failed there and passed here). Every number is rounded to 1e-6 before it is hashed, -0
// read as 0. A change of 1e-6 or more (a millionth of a yard, or of a millisecond) still changes the
// digest; the drawing itself is unchanged. Used by every test that hashes a Timeline against a
// frozen reference: pr-digest.ts, kr8-digest.ts, tackler-timeline.checks.ts (preHash, and digestPlay
// through prDigestOf), tackler-tm6b.spec.test.ts (TM-C19) and fumble-carry.spec.test.ts (LC-C5 (d)).

import { createHash } from "node:crypto";

/** JSON.stringify's replacer: every finite number to the nearest 1e-6, -0 as 0. */
export function roundFloats(_key: string, value: unknown): unknown {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  const r = Math.round(value * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

/** JSON of x with every number rounded to 1e-6. */
export const stableJson = (x: unknown): string => JSON.stringify(x, roundFloats);

/** The first `hex` hex characters of sha256(stableJson(x)). */
export const stableHash = (x: unknown, hex = 16): string => createHash("sha256").update(stableJson(x)).digest("hex").slice(0, hex);
