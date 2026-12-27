// A coordinator's style as a tilt on the fitted caller's shares (M3 recommendations, milestone A;
// designed, data/coach/staff.json). Shares in, shares out, no Rng. Each axis moves the log odds of
// one group of calls against another and keeps their joint share, so nothing outside the two groups
// moves, a call with share 0 stays at 0, and calls inside a group keep their relative shares.

import type { CallerConfig, Situation } from "../../../shared/src/types";
import type { DefenseStyle, OffenseStyle, StaffConfig, StyleStep, TiltedAxisId } from "../../../shared/src/recommend";
import { PASS_PLAYS, RUN_PLAYS, type OffenseLeaf } from "../caller/offense";
import { exp } from "../wp/exp";

const LAST_DOWN = 4;
const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);
const KICKS: ReadonlySet<string> = new Set(["punt", "fieldGoal"]);

export interface PresetShare {
  readonly call: string;
  readonly p: number;
}

/** Moves the log odds of the `up` items against the `down` items by `logOdds`. */
function tilt<T extends { readonly p: number }>(items: readonly T[], up: (x: T) => boolean, down: (x: T) => boolean, logOdds: number): readonly T[] {
  if (logOdds === 0) return items;
  let u = 0;
  let d = 0;
  for (const x of items) {
    if (up(x)) u += x.p;
    else if (down(x)) d += x.p;
  }
  if (u === 0 || d === 0) return items;
  const m = exp(logOdds);
  const fd = (u + d) / (u * m + d);
  const fu = m * fd;
  return items.map((x) => (up(x) ? { ...x, p: x.p * fu } : down(x) ? { ...x, p: x.p * fd } : x));
}

/**
 * How far a style moves its axis's log odds. The neutral step moves nothing. The centering is scaled by
 * `strength` like the tilt, so a style known in part points the way the whole one does.
 */
export function styleShift(axis: TiltedAxisId, step: StyleStep, staff: StaffConfig, strength = 1): number {
  return step === 0 ? 0 : strength * (staff.axes[axis].tiltPerStep * step + (staff.centering?.[axis] ?? 0));
}

/**
 * offenseShares' leaves under an offensive style. `passLean` tilts passes against runs (on a try,
 * among the two-point plays). `fourthDown` tilts runs and passes against kicks, on 4th down only.
 * `tempo` moves no share. `strength` scales the tilt: 1 is the coach himself, less is how much of
 * his style a scout accounts for. A neutral style returns the input itself.
 */
export function tiltOffenseShares(leaves: readonly OffenseLeaf[], style: OffenseStyle, situation: Pick<Situation, "phase" | "down">, staff: StaffConfig, strength = 1): readonly OffenseLeaf[] {
  const play = (l: OffenseLeaf): string => l.twoPointPlay ?? l.call;
  const run = (l: OffenseLeaf): boolean => RUNS.has(play(l));
  const pass = (l: OffenseLeaf): boolean => PASSES.has(play(l));
  const out = tilt(leaves, pass, run, styleShift("passLean", style.passLean, staff, strength));
  if (situation.phase !== "scrimmage" || situation.down !== LAST_DOWN) return out;
  return tilt(out, (l) => run(l) || pass(l), (l) => KICKS.has(l.call), styleShift("fourthDown", style.fourthDown, staff, strength));
}

/** The presets that send five or more, from the caller's designed preset table (data/caller/config.json). */
export function blitzPresets(config: CallerConfig): ReadonlySet<string> {
  return new Set(Object.entries(config.defenseMapping.presets).filter(([, p]) => p.rush.startsWith("ge")).map(([id]) => id));
}

/** defenseShares' presets under a defensive style: `blitzLean` tilts the blitz presets against all others. */
export function tiltDefenseShares(presets: readonly PresetShare[], style: DefenseStyle, blitzes: ReadonlySet<string>, staff: StaffConfig, strength = 1): readonly PresetShare[] {
  return tilt(presets, (x) => blitzes.has(x.call), (x) => !blitzes.has(x.call), styleShift("blitzLean", style.blitzLean, staff, strength));
}
