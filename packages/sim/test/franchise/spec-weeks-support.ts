// Helpers for the spec-derived season-week tests (docs/specs/m4-franchise-core.md, "Playing the
// season (E)" and milestone E). Written from the spec, not from packages/sim/src/franchise: a
// drafted franchise in the regular season, an independent depth order (POSITIONS order, then
// overall descending, ties by id, overall by the spec's formula), an independent touchdown count
// (every try a team earns, plus a touchdown that ends a game with no try), and a consistency check
// of a season state that reads the schedule and results only.
//
// Designed constants for these tests live here (the test-writer may not edit tolerances.ts beyond a
// lead's ruling). E7's 500 ms budget is the worker's on Joseph's machine; here the time is recorded,
// never asserted.

import type { FranchiseData, FranchiseState, GameScore, PoolPlayer, SeasonResult, TeamId } from "../../../shared/src/franchise";
import type { GameRecord } from "../../src/loop/play";
import { createFranchise, runDraft, setAutoDraft } from "../../src/franchise";
import { POSITIONS, specOverall, value } from "./spec-support";
import type { Position } from "./spec-support";

/** The franchise seed of the normal-suite season tests (not a tuning seed: those are 100001 to 100800 and 500001 to 500800). */
export const E_SEED = 7301;
/** The heavy file's full seasons. */
export const E_HEAVY_SEEDS = [7311, 7312] as const;
/** E7: the designed worker budget, recorded beside the Node figure, not asserted on this VM. */
export const E7_WORKER_P95_BUDGET_MS = 500;

/** A franchise drafted to the end with auto-draft on: the regular season, week 1 open. */
export function seasonStart(data: FranchiseData, seed: number, userTeam: TeamId = "T00"): FranchiseState {
  const made = value(createFranchise(data, { seed, userTeam, draftSlot: "random" }));
  const auto = value(setAutoDraft(made, true));
  const s = value(runDraft(auto, data)).state;
  if (s.phase !== "regularSeason") throw new Error(`draft of seed ${seed} ended in phase ${s.phase}`);
  return s;
}

/** The spec's depth order for one team: POSITIONS order, then overall descending, ties by id. */
export function specDepthOrder(state: FranchiseState, data: FranchiseData, teamId: TeamId): PoolPlayer[] {
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const ovr = (p: PoolPlayer): number => specOverall(p, data.overallWeights);
  const roster = (state.rosters[teamId] ?? []).map((id) => byId.get(id) as PoolPlayer);
  return POSITIONS.flatMap((pos) =>
    roster.filter((p) => p.position === pos).sort((a, b) => ovr(b) - ovr(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  );
}

/** The top `k` ids at a position of a team, by the spec's order. */
export function topAt(state: FranchiseState, data: FranchiseData, teamId: TeamId, position: Position, k: number): string[] {
  return specDepthOrder(state, data, teamId)
    .filter((p) => p.position === position)
    .slice(0, k)
    .map((p) => p.id);
}

/**
 * Touchdowns per side, counted a different way from the franchise layer: each try a team earns
 * (the first event of a try follows a touchdown by that team, the side on offense in the try), plus a
 * final play that raised a side's score by at least the touchdown value with no try after it (an
 * overtime walk-off).
 */
export function independentTouchdowns(record: GameRecord, touchdownValue: number): GameScore {
  const n = { home: 0, away: 0 };
  let inTry = false;
  for (const e of record.events) {
    if (e.t !== "play") continue;
    const nowTry = e.before.phase === "try";
    if (nowTry && !inTry) n[e.before.possession]++;
    inTry = nowTry;
  }
  // A touchdown with no try: the game's last play, outside a try, raising a score by a touchdown.
  const plays = record.events.filter((e) => e.t === "play");
  const last = plays[plays.length - 1];
  if (last !== undefined && last.t === "play" && last.before.phase !== "try" && last.after.phase === "final") {
    for (const side of ["home", "away"] as const) if (last.after.score[side] - last.before.score[side] >= touchdownValue) n[side]++;
  }
  return n;
}

/** Every way a season state breaks the spec's week rules, as text. Reads only the schedule and the results. */
export function seasonProblems(state: FranchiseState): string[] {
  const out: string[] = [];
  const { schedule, results } = state.season;
  const order = new Map(schedule.map((g, i) => [g.id, i]));
  const seen = new Set<string>();
  let last = -1;
  for (const r of results) {
    const at = order.get(r.gameId);
    if (at === undefined) {
      out.push(`${r.gameId}: not in the schedule`);
      continue;
    }
    if (seen.has(r.gameId)) out.push(`${r.gameId}: final twice`);
    seen.add(r.gameId);
    if (at < last) out.push(`${r.gameId}: results not in schedule order`);
    last = at;
    const g = schedule[at];
    if (g !== undefined && (g.home !== r.home || g.away !== r.away || g.week !== r.week)) out.push(`${r.gameId}: teams or week differ from the schedule`);
  }
  // Weeks: a week opens only when every earlier week is final, so the final games fill weeks 1..k
  // completely and week k+1 at most partly, and nothing later.
  const weeks = [...new Set(schedule.map((g) => g.week))].sort((a, b) => a - b);
  let partial: number | null = null;
  for (const w of weeks) {
    const games = schedule.filter((g) => g.week === w);
    const done = games.filter((g) => seen.has(g.id)).length;
    if (partial !== null && done > 0) out.push(`week ${w} has ${done} final games while week ${partial} is still open`);
    if (done < games.length && partial === null) partial = w;
  }
  const expectedPhase = results.length === schedule.length && schedule.length > 0 ? "playoffs" : "regularSeason";
  if (state.phase !== expectedPhase) out.push(`phase ${state.phase} with ${results.length} of ${schedule.length} final`);
  return out;
}

/** The lowest week with a game not final, from the schedule and results alone. */
export function specOpenWeek(state: FranchiseState): number | null {
  const done = new Set(state.season.results.map((r) => r.gameId));
  const open = state.season.schedule.filter((g) => !done.has(g.id)).map((g) => g.week);
  return open.length === 0 ? null : Math.min(...open);
}

/** Results by game id. */
export function resultsById(state: FranchiseState): Map<string, SeasonResult> {
  return new Map(state.season.results.map((r) => [r.gameId, r]));
}

/** The user's game in a week, from the schedule. */
export function userGameIn(state: FranchiseState, week: number): string | null {
  const u = state.settings.userTeam;
  return state.season.schedule.find((g) => g.week === week && (g.home === u || g.away === u))?.id ?? null;
}

export function percentile(xs: readonly number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] as number;
}
