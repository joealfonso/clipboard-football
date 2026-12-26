// Each team's offensive and defensive coordinator (docs/specs/m3-recommendations.md, milestone A;
// designed). Generated from the league seed and the team name on a stream of their own, so neither
// the league generator's stream nor a game's is read or moved.

import { COACH_RATINGS, STYLE_STEPS } from "../../../shared/src/coach";
import type { CoachRating, StaffData, StyleStep, TeamStaff } from "../../../shared/src/coach";
import { sampleIndex } from "../caller/sample";
import { curveAt } from "../engine/players";
import { below, idKey, stream, validSeed } from "../franchise/streams";
import type { Rng } from "../rng";

/** Keeps this stream apart from the franchise's (STREAMS, small ids), which share the seed. Never change it: staffs are derived, not saved. */
const STAFF_STREAM = 0x57aff;

function pickName(rng: Rng, xs: readonly string[]): string {
  const x = xs[below(rng, xs.length)];
  if (x === undefined) throw new RangeError("empty name list");
  return x;
}

/** The players' rating draw (generateTeam): the curve at a uniform percentile, whole, 0 to 99. */
function drawRating(rng: Rng, curve: StaffData["curve"]): number {
  return Math.max(0, Math.min(99, Math.round(curveAt(curve, rng.nextFloat()))));
}

/** The coordinators of `teamName` in the league of `leagueSeed`. Same inputs, same staff. */
export function staffFor(leagueSeed: number, teamName: string, data: StaffData): TeamStaff {
  if (!validSeed(leagueSeed)) throw new RangeError(`league seed must be a non-negative safe integer, got ${leagueSeed}`);
  const rng = stream(leagueSeed, STAFF_STREAM, idKey(teamName));
  const weights = STYLE_STEPS.map((s) => data.staff.stepWeights[s]);
  const step = (): StyleStep => STYLE_STEPS[sampleIndex(weights, rng)] as StyleStep;
  const person = (): { name: string; ratings: Record<CoachRating, number> } => ({
    name: `${pickName(rng, data.names.first)} ${pickName(rng, data.names.last)}`,
    ratings: Object.fromEntries(COACH_RATINGS.map((r) => [r, drawRating(rng, data.curve)])) as Record<CoachRating, number>,
  });
  // Object fields are evaluated in order, so this is also the draw order.
  return {
    offense: { role: "offense", ...person(), style: { passLean: step(), fourthDown: step(), tempo: step() } },
    defense: { role: "defense", ...person(), style: { blitzLean: step() } },
  };
}
