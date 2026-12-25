// A coordinator's style as a tilt on the fitted caller's shares (docs/specs/m3-recommendations.md,
// milestone A; designed). Shares in, shares out: no Rng. Each axis moves share between two groups of
// calls by a shift in log odds. The two groups keep their combined share, the calls inside a group
// keep their proportions, and every other call keeps its exact number.

import { STYLE_STEPS } from "../../../shared/src/coach";
import type { StaffConfig, TiltAxis } from "../../../shared/src/coach";
import type { Situation } from "../../../shared/src/situation";
import type { DefenseShares } from "../caller/defense";
import { PASS_PLAYS, RUN_PLAYS, type OffenseLeaf, type OffenseShares } from "../caller/offense";

const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);
const KICKS: ReadonlySet<string> = new Set(["punt", "fieldGoal"]);

/** Which group a call is in: the one a positive step favors, the one it takes from, or neither. */
type Side = "toward" | "from" | null;

/**
 * The shift in log odds: strength x (step x tilt + centering). Strength scales the centering too,
 * so a partial style never moves against its step. Step 0 is exactly the average coach, so the
 * centering offset leaves it alone.
 */
function logOdds(axis: TiltAxis, step: number, config: StaffConfig, strength: number): number {
  if (!(STYLE_STEPS as readonly number[]).includes(step)) throw new RangeError(`${axis} must be a whole step from -2 to 2, got ${step}`);
  if (!(strength >= 0 && strength <= 1)) throw new RangeError(`style strength must be from 0 to 1, got ${strength}`);
  return step === 0 ? 0 : strength * (config.tiltPerStep[axis] * step + config.centering[axis]);
}

function tilt<T extends { readonly p: number }>(calls: readonly T[], sideOf: (c: T) => Side, shift: number): readonly T[] {
  if (shift === 0) return calls;
  let toward = 0;
  let from = 0;
  for (const c of calls) {
    const side = sideOf(c);
    if (side === "toward") toward += c.p;
    else if (side === "from") from += c.p;
  }
  // With one group empty there is nothing to trade.
  if (toward === 0 || from === 0) return calls;
  const odds = Math.exp(shift);
  const scale = (toward + from) / (toward * odds + from);
  return calls.map((c) => {
    const side = sideOf(c);
    return side === null ? c : { ...c, p: c.p * (side === "toward" ? odds * scale : scale) };
  });
}

const passOrRun = (l: OffenseLeaf): Side => {
  const play = l.twoPointPlay ?? l.call;
  return PASSES.has(play) ? "toward" : RUNS.has(play) ? "from" : null;
};
const goOrKick = (l: OffenseLeaf): Side => (KICKS.has(l.call) ? "from" : passOrRun(l) === null ? null : "toward");

/**
 * The offense caller's shares for a coordinator with this style. `passLean` trades between runs and
 * passes, on a two-point try too. `fourthDown` trades between going for it and kicking, on 4th down
 * only. `trace` still names the fitted cells. `strength`, 0 to 1, is how much of the style to apply.
 * A neutral style or strength 0 returns `shares` itself. Throws a RangeError on a step that is not
 * whole or outside -2 to 2, or a strength outside 0 to 1.
 */
export function tiltOffenseShares(shares: OffenseShares, style: { readonly passLean: number; readonly fourthDown: number }, situation: Pick<Situation, "phase" | "down">, config: StaffConfig, strength = 1): OffenseShares {
  const pass = logOdds("passLean", style.passLean, config, strength);
  const go = logOdds("fourthDown", style.fourthDown, config, strength);
  let leaves = tilt(shares.leaves, passOrRun, pass);
  if (situation.phase === "scrimmage" && situation.down === 4) leaves = tilt(leaves, goOrKick, go);
  return leaves === shares.leaves ? shares : { ...shares, leaves };
}

/**
 * The defense caller's shares for a coordinator with this style: `blitzLean` trades between the
 * blitz presets and the rest. `strength` and the errors are as in `tiltOffenseShares`.
 */
export function tiltDefenseShares(shares: DefenseShares, style: { readonly blitzLean: number }, config: StaffConfig, strength = 1): DefenseShares {
  const presets = tilt(shares.presets, (x) => (config.blitzPresets.includes(x.call) ? "toward" : "from"), logOdds("blitzLean", style.blitzLean, config, strength));
  return presets === shares.presets ? shares : { ...shares, presets };
}
