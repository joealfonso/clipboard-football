// The win probability model's evaluator: data/game/wp.json's logistic regression, from the possessing
// team's view. The feature formulas mirror pipeline/game/wp.py `_features` term for term; wp.json's
// `golden` states check the two agree. Pure: no DOM, no Rng, no clock; exp is plain JS (exp.ts) so a
// value has the same bits on every platform.

import type { WpConstants, WpFeature, WpModel, WpState } from "../../../shared/src/franchise";
import { exp } from "./exp";

type FeatureFn = (s: WpState, c: WpConstants, late: number) => number;

/** The team with the ball leads in regulation and can snap until the clock runs out, one play clock per snap, before the defense's timeouts stop it (designed; pipeline/game/wp.py). */
const kneelOut = (s: WpState, c: WpConstants): number => (s.margin > 0 && s.ot === 0 && s.secs <= c.playClock * Math.max(0, 5 - s.down - s.dto) ? 1 : 0);

const FEATURES: Readonly<Record<WpFeature, FeatureFn>> = {
  possession: () => 1,
  margin: (s, c) => s.margin / c.marginScale,
  marginLate: (s, c, late) => (s.margin / c.marginScale) * late,
  possessionLate: (_s, _c, late) => late,
  // Field position, down and distance count only when the leader can't kneel out.
  yardsLive: (s, c) => (s.ydl / c.yardScale) * (1 - kneelOut(s, c)),
  yardsLateLive: (s, c, late) => (s.ydl / c.yardScale) * late * (1 - kneelOut(s, c)),
  down3Live: (s, c) => (s.down === 3 ? 1 : 0) * (1 - kneelOut(s, c)),
  down4Live: (s, c) => (s.down === 4 ? 1 : 0) * (1 - kneelOut(s, c)),
  distanceLive: (s, c) => (Math.min(s.dist, c.distanceCap) / c.distanceScale) * (1 - kneelOut(s, c)),
  kneelOut,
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
