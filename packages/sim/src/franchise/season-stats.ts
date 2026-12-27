// Season stats (docs/specs/m4-season-stats.md, S1): one running regular-season total per player,
// kept in the state's `lines` and added to in the commit that makes a game final. What counts is
// exactly what playerBoxScore gives, plus starts. Nothing here changes a result, draws a random
// number or plays a game again: a season that had final games before stats were kept counts from
// its open week, or from the next one when some of that week was already final (`linesFrom`).

import { SEASON_LINE_COLUMNS, SEASON_LINE_GROUPS } from "../../../shared/src/franchise";
import type { FranchiseData, FranchiseState, SeasonLineGroup, StoredSeasonLine } from "../../../shared/src/franchise";
import type { GameRecord } from "../loop/play";
import { playerBoxScore } from "../loop/player-box";
import { snapField } from "./snaps";

/** Season lines by player id: one game's, or the season's so far. */
export type SeasonTotals = Readonly<Record<string, StoredSeasonLine>>;

type PlayerLine = ReturnType<typeof playerBoxScore>["players"][string];

/** The column that counts what `long` is the longest of. */
const LONG_COUNTS: Readonly<Partial<Record<SeasonLineGroup, string>>> = { rushing: "attempts", receiving: "catches", kicking: "fieldGoalsMade" };

/** One group of two lines added up. Counts and yards are summed; `long` keeps the longest, from the sides that have one. */
function addGroup(group: SeasonLineGroup, a: readonly number[], b: readonly number[]): readonly number[] {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const columns: readonly string[] = SEASON_LINE_COLUMNS[group];
  const counts = columns.indexOf(LONG_COUNTS[group] ?? "");
  return columns.map((c, i) => {
    const x = a[i] as number;
    const y = b[i] as number;
    if (c !== "long") return x + y;
    return a[counts] === 0 ? y : b[counts] === 0 ? x : Math.max(x, y);
  });
}

/** Two season lines of one player added up. */
export function addSeasonLines(a: StoredSeasonLine, b: StoredSeasonLine): StoredSeasonLine {
  const groups = SEASON_LINE_GROUPS.slice(0, Math.max(a.totals.length, b.totals.length));
  return { starts: a.starts + b.starts, totals: groups.map((g, i) => addGroup(g, a.totals[i] ?? [], b.totals[i] ?? [])) };
}

/** A box score line's stats in stored order. `+ 0` turns a -0 into 0, which is what the save would read back. */
function storedTotals(line: PlayerLine): number[][] {
  const totals = SEASON_LINE_GROUPS.map((g) => {
    const stats = line[g] as Readonly<Record<string, number | undefined>> | undefined;
    return stats === undefined ? [] : SEASON_LINE_COLUMNS[g].map((c) => (stats[c] ?? 0) + 0);
  });
  while (totals.at(-1)?.length === 0) totals.pop();
  return totals;
}

/** The 11 men `team` had on the field for its first run or pass snap on this side of the ball. */
function lineup(record: GameRecord, team: "home" | "away", side: "offense" | "defense"): readonly string[] {
  for (const e of record.events) {
    if (e.t !== "play") continue;
    const field = snapField(e);
    if (field === null || (e.before.possession === team) !== (side === "offense")) continue;
    return Object.values(field[side]).flat();
  }
  return [];
}

/**
 * What one final game adds: every player's box score line, and a start for the 11 men of each side who
 * lined up for their team's first offensive and first defensive snap (docs/RULES.md, "Games started").
 * That is who really played: rotation's turn on that snap counts, a man who is out isn't there, and one
 * who comes in later, a kicker or a punter gets no start.
 */
export function gameTotals(data: FranchiseData, record: GameRecord): SeasonTotals {
  const out: Record<string, StoredSeasonLine> = {};
  for (const line of Object.values(playerBoxScore(record, data.game.engine.rules).players)) out[line.id] = { starts: 0, totals: storedTotals(line) };
  for (const team of ["home", "away"] as const) {
    for (const side of ["offense", "defense"] as const) for (const id of lineup(record, team, side)) out[id] = { starts: 1, totals: out[id]?.totals ?? [] };
  }
  return out;
}

/**
 * The first week the season's stats count, or null for the whole season. Read from the state once
 * stats are kept; before that, from the results: `openWeek` when none of it is final, else the next.
 */
export function statsFrom(state: FranchiseState, openWeek: number): number | null {
  if (state.lines !== undefined) return state.linesFrom ?? null;
  const { results } = state.season;
  if (results.length === 0) return null;
  return results.some((r) => r.week === openWeek) ? openWeek + 1 : openWeek;
}

/**
 * The state with a game of the open week added to the season stats; the state is the one before the
 * game's result is stored. Players are written in `state.players` order, so a week gives the same
 * bytes in any order. `lastBuild` stays the last key, so when the franchise was saved doesn't matter.
 */
export function withSeasonTotals(state: FranchiseState, week: number, game: SeasonTotals | undefined): FranchiseState {
  if (game === undefined) return state;
  const from = statsFrom(state, week);
  const before = state.lines ?? {};
  let lines = before;
  if (from === null || week >= from) {
    const sum: Record<string, StoredSeasonLine> = {};
    for (const { id } of state.players) {
      const was = before[id];
      const add = game[id];
      const now = was === undefined ? add : add === undefined ? was : addSeasonLines(was, add);
      if (now !== undefined) sum[id] = now;
    }
    lines = sum;
  }
  if (state.lines !== undefined) return { ...state, lines };
  const { lastBuild, ...rest } = state;
  return { ...rest, lines, ...(from === null ? {} : { linesFrom: from }), ...(lastBuild === undefined ? {} : { lastBuild }) };
}

/** The last week of the regular season, by the stored schedule; 0 before there is one. */
export function lastSeasonWeek(state: FranchiseState): number {
  return state.season.schedule.reduce((m, g) => Math.max(m, g.week), 0);
}

/**
 * The first way a parsed save's season stats don't fit the franchise, or null. The schema has checked
 * their shape. A player starts at most once a week, because trades close at a week's first final game.
 * A lost `linesFrom` is not looked for: a wrong refusal would lock the player out of a good franchise.
 */
export function seasonStatsProblem(state: FranchiseState): string | null {
  if (state.lines === undefined) return state.linesFrom === undefined ? null : `stats are counted from week ${state.linesFrom} but there are none`;
  const last = lastSeasonWeek(state);
  if (state.linesFrom !== undefined && state.linesFrom > last + 1) return `stats are counted from week ${state.linesFrom} of a ${last}-week season`;
  const ids = new Set(state.players.map((p) => p.id));
  const from = state.linesFrom ?? 1;
  const weeks = new Set(state.season.results.filter((r) => r.week >= from).map((r) => r.week)).size;
  for (const [id, line] of Object.entries(state.lines)) {
    if (!ids.has(id)) return `season stats name unknown player ${id}`;
    // A trade can move a player past his bye, so a start in every week is possible.
    if (line.starts > weeks) return `${id} has ${line.starts} starts in ${weeks} counted weeks`;
  }
  return null;
}
