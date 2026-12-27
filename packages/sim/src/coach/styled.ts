// AI teams that call through their coordinators (M3 recommendations, milestone H; designed). A styled
// coach is the average coach with two answers changed: what the offense calls and what the defense
// calls are drawn from the fitted shares under the coordinators' tilts (style.ts). His masks, late try
// chart, tempo, timeouts, kneels and spikes are the average coach's own. He draws as often and in the
// same order, so with neutral styles, or with styles off, a game is the average coach's to the byte.

import type { GameData } from "../../../shared/src/game";
import type { Staff, StaffConfig } from "../../../shared/src/recommend";
import type { OffenseCall } from "../caller/offense";
import { FORMATION_PLAYS, formationShares, offenseShares } from "../caller/offense";
import { defenseShares } from "../caller/defense";
import { sampleIndex } from "../caller/sample";
import type { CoachPolicies } from "../loop/coach";
import { averageCoachFor } from "../loop/league";
import { coachMasks } from "../recommend/clock";
import { staffFor } from "./staff";
import { blitzPresets, tiltDefenseShares, tiltOffenseShares } from "./style";

/** What styles read: the game's data and the coordinators' config. */
export interface StyleData {
  readonly game: GameData;
  readonly staff: StaffConfig;
}

type Styles = { readonly [S in keyof Staff]: Pick<Staff[S], "style"> };

/** The config with styles switched on or off, as the game being played has them. The file itself says off. */
export function withStyles(staff: StaffConfig, on: boolean): StaffConfig {
  return staff.enabled === on ? staff : { ...staff, enabled: on };
}

function pick<T>(items: readonly T[], weights: readonly number[], rng: Parameters<typeof sampleIndex>[1]): T {
  const x = items[sampleIndex(weights, rng)];
  if (x === undefined) throw new RangeError("sampled share out of range");
  return x;
}

/** `average` calling through these coordinators. With `enabled` false it is `average` itself. */
export function styledCoach(average: CoachPolicies, { offense, defense }: Styles, { game, staff }: StyleData): CoachPolicies {
  if (!staff.enabled) return average;
  const { caller } = game.engine;
  const blitzes = blitzPresets(caller.config);
  const formations = caller.offense.factors.oFormation?.targets ?? [];
  return {
    ...average,
    // chooseOffenseCall's two draws: the call, then a run's or pass's formation.
    offenseCall(view, rng, clock): OffenseCall {
      const shares = offenseShares(view, caller, coachMasks({ game }, clock?.clockRunning ?? true)).leaves;
      const leaves = tiltOffenseShares(shares, offense.style, view, staff);
      const { call, twoPointPlay } = pick(leaves, leaves.map((l) => l.p), rng);
      const play = twoPointPlay ?? call;
      if (!FORMATION_PLAYS.includes(play)) return { call };
      const formation = pick(formations, formationShares(view, play, caller).weights, rng);
      return twoPointPlay === undefined ? { call, formation } : { call, twoPointPlay, formation };
    },
    // chooseDefenseCall's one draw.
    defenseCall(view, rng) {
      const presets = tiltDefenseShares(defenseShares(view, caller).presets, defense.style, blitzes, staff);
      return pick(presets, presets.map((x) => x.p), rng).call;
    },
  };
}

/** Every team's coach in a league, by the name its pool carries: the average coach, or with styles on its own coordinators' version of him. */
export function styledCoaches(data: StyleData, leagueSeed: number, average: CoachPolicies = averageCoachFor(data.game)): (team: { readonly name: string }) => CoachPolicies {
  if (!data.staff.enabled) return () => average;
  const { ratings, names } = data.game.engine;
  return (team) => styledCoach(average, staffFor(leagueSeed, team.name, { staff: data.staff, ratings, names }), data);
}
