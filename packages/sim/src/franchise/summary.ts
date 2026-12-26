// Team views (M4 milestone A, designed definitions), read by every franchise screen. Projected
// starters at a position are the first `min` players in its depth order (depth.ts: overall
// descending, ties by id, unless the user has put his own order on it). Position, unit and team
// averages are over the men who start this week: the projected starters, less any who are out, with
// the next men in (injuries.ts weekPlayers). Averages are unweighted means of overall, one decimal,
// null when empty. The same order is the one handed to the engine, so these are the players who play.

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import { ROSTER_UNITS, TEAM_AVERAGES } from "../../../shared/src/franchise";
import type { FranchiseData, FranchiseResult, FranchiseState, PlayerView, PoolPlayer, PositionSummary, TeamAverage, TeamId, TeamSummary } from "../../../shared/src/franchise";
import { currentPlayers } from "./current";
import { teamDepth } from "./depth";
import { err, ok } from "./errors";
import { weekPlayers } from "./injuries";
import { rosterLimits } from "./limits";
import { overalls } from "./overall";
import { playerIndex } from "./pool";

/** One decimal. */
export function oneDecimal(x: number): number {
  return Math.round(x * 10) / 10;
}

function mean(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  let s = 0;
  for (const x of xs) s += x;
  return oneDecimal(s / xs.length);
}

/** A team's players in depth order: position order as in POSITIONS, then the order at each position (depth.ts). */
export function depthChart(state: FranchiseState, data: FranchiseData, teamId: TeamId): Record<Position, PlayerView[]> {
  const players = currentPlayers(state);
  const index = playerIndex(players);
  const ovr = overalls(players, data.overallWeights);
  const depth = teamDepth(state, data, teamId);
  const view = (id: string): PlayerView => {
    const p = index.get(id) as PoolPlayer;
    return { id, name: p.name, position: p.position, number: state.numbers[id] ?? null, overall: ovr.get(id) ?? 0, ratings: p.ratings, skills: p.skills };
  };
  return Object.fromEntries(POSITIONS.map((p) => [p, depth[p].order.map(view)])) as Record<Position, PlayerView[]>;
}

function unranked(state: FranchiseState, data: FranchiseData, teamId: TeamId): Omit<TeamSummary, "ranks"> {
  const limits = rosterLimits(data);
  const chart = depthChart(state, data, teamId);
  const week = weekPlayers(state, data, teamId);
  const ovr = overalls(currentPlayers(state), data.overallWeights);
  const starters = {} as Record<Position, number[]>;
  const positions = {} as Record<Position, PositionSummary>;
  const everyone: number[] = [];
  for (const position of POSITIONS) {
    const players = chart[position];
    const { min, target, max } = limits[position];
    starters[position] = [...week[position].healthy, ...week[position].hurt].slice(0, min).map((id) => ovr.get(id) ?? 0);
    for (const p of players) everyone.push(p.overall);
    positions[position] = {
      position,
      players,
      count: players.length,
      min,
      target,
      max,
      neededToStart: Math.max(0, min - players.length),
      neededToTarget: Math.max(0, target - players.length),
      startersAverage: mean(starters[position]),
    };
  }
  const averages = { team: mean(POSITIONS.flatMap((p) => starters[p])), roster: mean(everyone) } as Record<TeamAverage, number | null>;
  for (const unit of ROSTER_UNITS) averages[unit] = mean(data.roster.units[unit].flatMap((p) => starters[p]));
  return { teamId, playerCount: everyone.length, positions, averages };
}

/** All teams, in league order, each with its rank on every average. */
export function leagueSummaries(state: FranchiseState, data: FranchiseData): TeamSummary[] {
  const rows = state.teams.map((t) => unranked(state, data, t.id));
  return rows.map((row) => {
    const ranks = {} as Record<TeamAverage, number | null>;
    for (const key of TEAM_AVERAGES) {
      const mine = row.averages[key];
      ranks[key] = mine === null ? null : 1 + rows.filter((o) => (o.averages[key] ?? Number.NEGATIVE_INFINITY) > mine).length;
    }
    return { ...row, ranks };
  });
}

export function teamSummary(state: FranchiseState, data: FranchiseData, teamId: TeamId): FranchiseResult<TeamSummary> {
  const found = leagueSummaries(state, data).find((s) => s.teamId === teamId);
  return found === undefined ? err({ code: "unknownTeam", teamId: String(teamId) }) : ok(found);
}
