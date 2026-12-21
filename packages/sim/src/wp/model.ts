// The win probability model's evaluator: data/game/wp.json's logistic regression, from the possessing
// team's view. The feature formulas mirror pipeline/game/wp.py `_features` term for term; wp.json's
// `golden` states check the two agree. Pure: no DOM, no Rng, no clock; exp is plain JS (exp.ts) so a
// value has the same bits on every platform.

import type { WpConstants, WpFeature, WpModel, WpState } from "../../../shared/src/franchise";
import { exp } from "./exp";

type FeatureFn = (s: WpState, c: WpConstants, late: number) => number;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * Graded run-out (designed): the leader has the ball in regulation; `burn` is the clock he can run
 * before the defense gets it back: a play clock between each of his snaps left in the series (5 - down
 * snaps, so 4 - down gaps) that the defense's timeouts don't stop, plus kneelSeconds a snap. 1 when the
 * time left is within burn, falling to 0 over kneelRamp more seconds.
 */
function runOut(s: WpState, c: WpConstants): number {
  if (!(s.margin > 0 && s.ot === 0)) return 0;
  const snaps = 5 - s.down;
  const burn = c.playClock * Math.max(0, snaps - 1 - s.dto) + c.kneelSeconds * snaps;
  return clamp01(1 - (s.secs - burn) / c.kneelRamp);
}

const yards = (s: WpState, c: WpConstants): number => s.ydl / c.yardScale;

const FEATURES: Readonly<Record<WpFeature, FeatureFn>> = {
  possession: () => 1,
  margin: (s, c) => s.margin / c.marginScale,
  marginLate: (s, c, late) => (s.margin / c.marginScale) * late,
  marginSharp: (s, c) => (s.margin / c.marginScale) / Math.sqrt(s.secs / c.seconds + c.timeKSharp),
  possessionLate: (_s, _c, late) => late,
  // Field position, down and distance count only as far as the leader can't run the clock out.
  yardsFree: (s, c) => yards(s, c) * (1 - runOut(s, c)),
  yardsLateLead: (s, c, late) => yards(s, c) * late * (1 - runOut(s, c)) * (s.margin > 0 ? 1 : 0),
  yardsLateNoLead: (s, c, late) => yards(s, c) * late * (s.margin <= 0 ? 1 : 0),
  down3Free: (s, c) => (s.down === 3 ? 1 : 0) * (1 - runOut(s, c)),
  down4Free: (s, c) => (s.down === 4 ? 1 : 0) * (1 - runOut(s, c)),
  distanceFree: (s, c) => (Math.min(s.dist, c.distanceCap) / c.distanceScale) * (1 - runOut(s, c)),
  runOut,
  home: (s) => s.home,
  overtime: (s) => s.ot,
};

/** The model's logit for the possessing team. */
export function wpLogit(s: WpState, model: WpModel): number {
  const c = model.constants;
  const late = 1 / Math.sqrt(s.secs / c.seconds + c.timeK);
  let z = 0;
  for (let i = 0; i < model.features.length; i++) z += (model.coefficients[i] as number) * FEATURES[model.features[i] as WpFeature](s, c, late);
  return z;
}

/** The possessing team's win probability, unclamped, in (0, 1). */
export function winProbability(s: WpState, model: WpModel): number {
  return 1 / (1 + exp(-wpLogit(s, model)));
}

/** A probability as a permille, clamped to the model's bounds (every point but a series' last). */
export function toPermille(p: number, model: WpModel): number {
  return Math.min(model.clamp[1], Math.max(model.clamp[0], Math.round(p * 1000)));
}
