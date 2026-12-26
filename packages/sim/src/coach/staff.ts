// Each team's two coordinators (M3 recommendations, milestone A; designed, data/coach/staff.json).
// A coordinator is a pure function of the league seed, the team's name and his side. His stream is
// his own: the league generator's stream is never read or moved, so a league's teams are the same
// with or without staffs.

import { COORDINATOR_RATINGS } from "../../../shared/src/recommend";
import type { CoordinatorRating, DefenseCoordinator, OffenseCoordinator, Staff, StaffData, StyleStep } from "../../../shared/src/recommend";
import { sampleIndex } from "../caller/sample";
import { curveAt } from "../engine/players";
import { below, idKey, stream } from "../franchise/streams";
import type { Rng } from "../rng";

/**
 * The stream id of the coordinators ("coac" in ASCII). Far above the franchise's own ids, which
 * share the hash and count up from 1. Never change it: a league's staffs come from its seed.
 */
const STAFF_STREAM = 0x636f6163;
const OFFENSE = 0;
const DEFENSE = 1;

function person(rng: Rng, data: StaffData): { name: string; ratings: Record<CoordinatorRating, number> } {
  const { first, last } = data.names;
  const name = `${first[below(rng, first.length)] as string} ${last[below(rng, last.length)] as string}`;
  const ratings = Object.fromEntries(COORDINATOR_RATINGS.map((r) => [r, Math.round(curveAt(data.ratings.curve, rng.nextFloat()))])) as Record<CoordinatorRating, number>;
  return { name, ratings };
}

/** The coordinators of `teamName` in the league of `leagueSeed`. Same inputs, same staff. */
export function staffFor(leagueSeed: number, teamName: string, data: StaffData): Staff {
  const key = idKey(teamName);
  const step = (rng: Rng): StyleStep => data.staff.steps[sampleIndex(data.staff.stepWeights, rng)] as StyleStep;
  const o = stream(leagueSeed, STAFF_STREAM, key, OFFENSE);
  const offense: OffenseCoordinator = { role: "offense", ...person(o, data), style: { passLean: step(o), fourthDown: step(o), tempo: step(o) } };
  const d = stream(leagueSeed, STAFF_STREAM, key, DEFENSE);
  const defense: DefenseCoordinator = { role: "defense", ...person(d, data), style: { blitzLean: step(d) } };
  return { offense, defense };
}
