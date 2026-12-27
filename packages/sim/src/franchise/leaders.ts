// League leaders and a team's season lines (docs/specs/m4-season-stats.md, S2): read only, worked out
// from the state's `lines` and stored nowhere. The rating formula and its 224-attempt minimum are the
// NFL's (docs/RULES.md, "Passer rating"); the part-season minimum, the choice of lists, five rows and
// the tie rules are designed.

import { LEADER_STATS, SEASON_LINE_COLUMNS, SEASON_LINE_GROUPS } from "../../../shared/src/franchise";
import type { FranchiseResult, FranchiseState, LeaderList, LeaderStat, LeagueLeaders, SeasonLine, StoredSeasonLine, TeamId, TeamSeasonStats } from "../../../shared/src/franchise";
import { err, ok } from "./errors";
import { playerIndex } from "./pool";
import { openWeek } from "./season";
import { lastSeasonWeek, statsFrom } from "./season-stats";

type PassingLine = NonNullable<SeasonLine["passing"]>;

/** Rows in a list (designed). */
const ROWS = 5;
/** Attempts a full season's rating leader needs, and the games that minimum is printed for. */
const MIN_ATTEMPTS = 224;
const FULL_SEASON_GAMES = 17;

/**
 * The NFL passer rating to one decimal, a half rounded up, or null with no attempts. Worked out in
 * whole numbers, each part times 8 x attempts, because floating point puts an exact half such as
 * 71.25 a hair below itself. The lists show, sort and rank by this one value.
 */
export function passerRating(p: Pick<PassingLine, "completions" | "attempts" | "yards" | "touchdowns" | "interceptions">): number | null {
  const { completions, attempts, yards, touchdowns, interceptions } = p;
  if (attempts === 0) return null;
  const cap = 19 * attempts; // 2.375
  const held = (x: number): number => Math.max(0, Math.min(cap, x));
  const a = held(40 * completions - 12 * attempts);
  const b = held(2 * yards - 6 * attempts);
  const c = held(160 * touchdowns);
  const d = held(cap - 200 * interceptions);
  // In tenths the rating is 125 x (a + b + c + d) / (6 x attempts); adding half the divisor rounds a half up.
  return Math.floor((250 * (a + b + c + d) + 6 * attempts) / (12 * attempts)) / 10;
}

/** Attempts a passer needs to be rated among the leaders after his team's counted games. */
export function ratingMinimum(games: number): number {
  return Math.ceil((MIN_ATTEMPTS * games) / FULL_SEASON_GAMES);
}

/** A stored line with its columns named, `long` left out where there is nothing it is the longest of, and the rating and punting average worked out. */
export function namedSeasonLine(stored: StoredSeasonLine): SeasonLine {
  const groups: Record<string, Record<string, number | null>> = {};
  SEASON_LINE_GROUPS.forEach((group, i) => {
    const xs = stored.totals[i] ?? [];
    if (xs.length > 0) groups[group] = Object.fromEntries(SEASON_LINE_COLUMNS[group].map((c, k) => [c, xs[k] as number]));
  });
  const { passing, receiving, kicking, punting } = groups;
  if (passing !== undefined) passing["rating"] = passerRating(passing as unknown as PassingLine);
  if (receiving?.["catches"] === 0) delete receiving["long"];
  if (kicking?.["fieldGoalsMade"] === 0) delete kicking["long"];
  if (punting !== undefined) punting["average"] = punting["punts"] === 0 ? 0 : (punting["yards"] as number) / (punting["punts"] as number);
  // The columns are SEASON_LINE_COLUMNS', which are checked against the line types where they are listed.
  return { starts: stored.starts, ...groups } as unknown as SeasonLine;
}

/**
 * Which weeks the season's stats cover. `kept` is false when this season has and will have none: it
 * was in its last week or past it before stats were kept. Before an older franchise's next game is
 * final this already says the week its stats will start from.
 */
function coverage(state: FranchiseState): { readonly from: number | null; readonly kept: boolean } {
  if (state.lines === undefined && (state.phase === "playoffs" || state.phase === "complete")) return { from: null, kept: false };
  const from = statsFrom(state, openWeek(state) ?? 1);
  return { from, kept: from === null || from <= lastSeasonWeek(state) };
}

const VALUE: Readonly<Record<LeaderStat, (l: SeasonLine) => number | null | undefined>> = {
  passingYards: (l) => l.passing?.yards,
  passingTouchdowns: (l) => l.passing?.touchdowns,
  passerRating: (l) => l.passing?.rating,
  rushingYards: (l) => l.rushing?.yards,
  rushingTouchdowns: (l) => l.rushing?.touchdowns,
  catches: (l) => l.receiving?.catches,
  receivingYards: (l) => l.receiving?.yards,
  receivingTouchdowns: (l) => l.receiving?.touchdowns,
  tackles: (l) => l.defense?.tackles,
  sacks: (l) => l.defense?.sacks,
  interceptions: (l) => l.defense?.interceptions,
  fieldGoalsMade: (l) => l.kicking?.fieldGoalsMade,
};

/** The twelve lists, top five each: equal values share a rank and the next one skips; tied players are in id order; nobody at zero or below is listed. */
export function leagueLeaders(state: FranchiseState): LeagueLeaders {
  const { from, kept } = coverage(state);
  const index = playerIndex(state.players);
  const teamOf = new Map(Object.entries(state.rosters).flatMap(([team, ids]) => ids.map((id) => [id, team] as const)));
  const games = new Map<TeamId, number>();
  for (const r of state.season.results) if (from === null || r.week >= from) for (const t of [r.home, r.away]) games.set(t, (games.get(t) ?? 0) + 1);
  const players = Object.entries(state.lines ?? {}).flatMap(([playerId, stored]) => {
    const p = index.get(playerId);
    const teamId = teamOf.get(playerId);
    return p === undefined || teamId === undefined ? [] : [{ playerId, name: p.name, position: p.position, teamId, line: namedSeasonLine(stored) }];
  });
  const lists = LEADER_STATS.map((stat): LeaderList => {
    const ranked = players
      .filter((p) => stat !== "passerRating" || (p.line.passing?.attempts ?? 0) >= ratingMinimum(games.get(p.teamId) ?? 0))
      .map((p) => ({ ...p, value: VALUE[stat](p.line) ?? 0 }))
      .filter((p) => p.value > 0)
      .sort((x, y) => y.value - x.value || (x.playerId < y.playerId ? -1 : 1));
    const rows = ranked.slice(0, ROWS).map((p) => ({ rank: 1 + ranked.filter((o) => o.value > p.value).length, ...p }));
    const last = rows[ROWS - 1];
    return { stat, rows, moreTied: last === undefined ? 0 : ranked.slice(ROWS).filter((p) => p.value === last.value).length };
  });
  return { from, kept, lists };
}

/** The season lines of the players on a team now, in roster order. A player not listed has no start and no stat in the weeks counted. */
export function teamSeasonStats(state: FranchiseState, teamId: TeamId): FranchiseResult<TeamSeasonStats> {
  if (!state.teams.some((t) => t.id === teamId)) return err({ code: "unknownTeam", teamId: String(teamId) });
  const players: Record<string, SeasonLine> = {};
  for (const id of state.rosters[teamId] ?? []) {
    const stored = state.lines?.[id];
    if (stored !== undefined) players[id] = namedSeasonLine(stored);
  }
  return ok({ teamId, ...coverage(state), players });
}
