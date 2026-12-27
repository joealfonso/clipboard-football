// One franchise game (M4 milestone E): the setup the engine plays from, and what is kept from the
// record it returns. The franchise layer builds GameSetups and reads GameRecords; it never builds
// or alters a play result, a score or a game state (Locked 3). Every score, touchdown count and
// box score stored here is read from a record.
//
// Team pools: a team's roster at that moment in depth order (position order as in POSITIONS, then
// overall descending, ties by id, or the user's own order where he set one, depth.ts), with its
// jersey numbers. The first players at a position are the ones who play. Every team
// gets quick play's coach (coach/play.ts): the average coach, or with coach styles on (M3) its own
// coordinators' version of him, with clock sense over him.

import { PLAYER_SCHEMA_VERSION, POSITIONS } from "../../../shared/src/engine";
import type { TeamPool } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, GameScore, PlayedBy, PlayerInjury, ScheduledGame, SeasonResult, StoredTeamBox, TeamId } from "../../../shared/src/franchise";
import type { GameType } from "../game/types";
import type { RuleSet } from "../../../shared/src/rules";
import { playCoaches } from "../coach/play";
import { withStyles } from "../coach/styled";
import { boxScore } from "../loop/box";
import type { TeamBox } from "../loop/box";
import type { CoachPolicies } from "../loop/coach";
import { playCoachFor } from "../loop/clock-sense";
import { teamLabel } from "../loop/league";
import type { GameRecord, GameSetup } from "../loop/play";
import type { StoredGameLines, StoredWinProbability, WinProbabilityReply } from "../../../shared/src/franchise";
import type { Team } from "../game/types";
import { packSeries, storedPoints } from "../wp/pack";
import { gameFrame, winProbabilitySeries } from "../wp/series";
import type { WinProbabilityKit } from "../wp/types";
import { fmix, idKey, STREAMS, streamSeed } from "./streams";
import type { SeasonTotals } from "./season-stats";
import { depthChart } from "./summary";
import { trainWeek } from "./training";

/** E1: a scheduled game's seed, a pure function of the franchise seed, the season index and the game id. */
export function gameSeed(seed: number, seasonIndex: number, gameId: string): number {
  return streamSeed(seed, STREAMS.gameSeed, seasonIndex, idKey(gameId));
}

/** A team's name as its pool and the game record carry it. */
export function teamName(state: FranchiseState, teamId: TeamId): string {
  const t = state.teams.find((x) => x.id === teamId);
  return t === undefined ? teamId : teamLabel(t);
}

/** The pool handed to the engine for a team: its roster in depth order, with its numbers. */
export function teamPool(state: FranchiseState, data: FranchiseData, teamId: TeamId): TeamPool {
  const chart = depthChart(state, data, teamId);
  return {
    schemaVersion: PLAYER_SCHEMA_VERSION,
    name: teamName(state, teamId),
    players: POSITIONS.flatMap((p) => chart[p]).map((p) => ({ schemaVersion: PLAYER_SCHEMA_VERSION, id: p.id, name: p.name, position: p.position, number: p.number as number, ratings: p.ratings, skills: p.skills })),
  };
}

/** Keyed by the whole bundle: the same game data with clock sense on and "off" are two coaches. */
const coachCache = new WeakMap<FranchiseData, CoachPolicies>();
function coachFor(data: FranchiseData): CoachPolicies {
  let c = coachCache.get(data);
  if (c === undefined) {
    c = playCoachFor(data.game, data.clockSense);
    coachCache.set(data, c);
  }
  return c;
}

/** The last franchise seed's styled coaches for each data bundle, so the same game's setup made twice holds the same coaches. */
const styled = new WeakMap<FranchiseData, { readonly seed: number; readonly coaches: Map<string, CoachPolicies> }>();

/** Each team's coach under the franchise's stored setting. Styles without their data never get here: every call that plays a game reports `rosterDataMissing` first (loop.ts rosterDataProblem). */
function coachesFor({ settings, seed }: FranchiseState, data: FranchiseData): (team: { readonly name: string }) => CoachPolicies {
  const { game, clockSense, staff } = data;
  if (!settings.coachStyles || staff === undefined) return () => coachFor(data);
  let kept = styled.get(data);
  if (kept?.seed !== seed) styled.set(data, (kept = { seed, coaches: new Map() }));
  const { coaches } = kept;
  const make = playCoaches({ game, clockSense, staff: withStyles(staff, true) }, seed);
  return (team) => {
    let coach = coaches.get(team.name);
    if (coach === undefined) coaches.set(team.name, (coach = make(team)));
    return coach;
  };
}

/** The setup of a scheduled game, from the rosters as they stand: a regular-season game unless told otherwise (a playoff game is `postseason`). */
export function gameSetup(state: FranchiseState, data: FranchiseData, game: Pick<ScheduledGame, "id" | "home" | "away">, gameType: GameType = "regularSeason"): GameSetup {
  const coach = coachesFor(state, data);
  const side = (teamId: TeamId): GameSetup["home"] => {
    const pool = teamPool(state, data, teamId);
    return { name: pool.name, pool, coach: coach(pool) };
  };
  return { gameType, seed: gameSeed(state.seed, state.season.index, game.id), leagueSeed: state.seed, home: side(game.home), away: side(game.away) };
}

/**
 * Touchdowns per team, counted from the record's play events: a play outside a try on which a
 * team's score rises by at least the touchdown value. That covers offensive, defensive and return
 * touchdowns and a walk-off with no try; a field goal, a safety or a try never rises that far.
 */
export function countTouchdowns(record: GameRecord, rules: RuleSet): GameScore {
  const td = rules.scoring.touchdown;
  let home = 0;
  let away = 0;
  for (const e of record.events) {
    if (e.t !== "play" || e.before.phase === "try") continue;
    if (e.after.score.home - e.before.score.home >= td) home++;
    if (e.after.score.away - e.before.score.away >= td) away++;
  }
  return { home, away };
}

/**
 * Whether a record's final score is the score its own events reach: the running score after the
 * last play (0-0 before any), which every end-of-period event must also show, and which each
 * team's box score by period must add up to. The box's `points` are copied from the final score,
 * so a final score edited on its own is caught here.
 */
export function scoreConsistent(record: GameRecord, rules: RuleSet): boolean {
  let home = 0;
  let away = 0;
  for (const e of record.events) {
    if (e.t === "play") ({ home, away } = e.after.score);
    else if (e.t === "endPeriod" && (e.score.home !== home || e.score.away !== away)) return false;
  }
  const { score } = record.final;
  if (score.home !== home || score.away !== away) return false;
  const box = boxScore(record, rules);
  const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);
  return sum(box.home.byPeriod) === score.home && sum(box.away.byPeriod) === score.away;
}

const hex8 = (x: number): string => (x >>> 0).toString(16).padStart(8, "0");

/**
 * A digest of the record: two 32-bit FNV-1a style chains over its JSON, each finished with the
 * MurmurHash3 finalizer, 16 hex digits (designed). Not cryptographic: it tells whether a replayed or
 * re-read record is the one stored, and it costs far less than a pure-JS sha256 of half a megabyte.
 */
export function recordDigest(record: GameRecord): string {
  const s = JSON.stringify(record);
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return hex8(fmix(a ^ s.length)) + hex8(fmix(b ^ Math.imul(s.length, 0x9e3779b9)));
}

/** Compile-time check that the stored box has exactly TeamBox's keys (shared cannot import the sim's type). */
type BoxKeysDiffer = Exclude<keyof TeamBox, keyof StoredTeamBox> | Exclude<keyof StoredTeamBox, keyof TeamBox>;
type Stored = [BoxKeysDiffer] extends [never] ? StoredTeamBox : { readonly boxKeysDiffer: BoxKeysDiffer };
const stored = (b: TeamBox): Stored => b;

/**
 * M3: the franchise data as the worker passes it, with the win probability kit hung on it. Runtime
 * only: the kit is not a data file, is in no hash and is never saved. Absent (headless scripts and
 * tests), games are kept with no series, as before this feature. null: the worker has no model
 * (data/game/wp.json missing or invalid), and each game keeps a "noModel" marker.
 */
export type FranchiseDataWithWp = FranchiseData & { readonly winProbability?: WinProbabilityKit | null };

/** What resultOf needs to keep a game's win probability series. */
export interface ResultWp {
  readonly kit: WinProbabilityKit | null;
  readonly setup: GameSetup;
  readonly neutralSite: boolean;
  readonly userSide: Team | null;
  readonly teams: Readonly<Record<Team, { readonly name: string; readonly nickname: string }>>;
}

/** The series context of one game, or null when the worker hung no kit on the data. */
export function resultWp(state: FranchiseState, data: FranchiseData, game: Pick<ScheduledGame, "home" | "away">, setup: GameSetup, neutralSite: boolean): ResultWp | null {
  const kit = (data as FranchiseDataWithWp).winProbability;
  if (kit === undefined) return null;
  const names = (id: TeamId): { readonly name: string; readonly nickname: string } => {
    const t = state.teams.find((x) => x.id === id);
    return { name: teamName(state, id), nickname: t?.nickname ?? id };
  };
  const user = state.settings.userTeam;
  return { kit, setup, neutralSite, userSide: game.home === user ? "home" : game.away === user ? "away" : null, teams: { home: names(game.home), away: names(game.away) } };
}

/**
 * The stored series of a final record (packed; the series minus its seed, teams and result, which the
 * result has), or a marker saying why there is none. A failure in the play text, the builder or the
 * worker's check keeps the marker, hands the reason to the kit, and the game is kept as it would be
 * without the feature (spec WP18).
 */
function storedSeries(gameId: string, record: GameRecord, wp: ResultWp): StoredWinProbability {
  const { kit } = wp;
  if (kit === null) return { version: 2, unavailable: "noModel" };
  let reason: unknown;
  try {
    const r = winProbabilitySeries(record, kit.model, { neutralSite: wp.neutralSite, describe: kit.describer({ setup: wp.setup, teams: wp.teams, userSide: wp.userSide }) });
    if (r.ok) {
      const f = gameFrame(record);
      const packed = packSeries(r.series, f.regulationPeriods, f.periodSeconds);
      const problem = packed === null ? "the series does not pack" : (kit.problem?.(packed) ?? null);
      if (packed !== null && problem === null) return packed;
      reason = problem;
    } else reason = r.error;
  } catch (e) {
    reason = e;
  }
  kit.onNoSeries?.(gameId, reason);
  return { version: 2, unavailable: "noSeries" };
}

/**
 * What the franchise keeps of a final record. The caller has checked it is final and is this game's.
 * M3: with `wp`, the game's win probability series is built here from the same record and kept;
 * the record, its digest and every other field are unchanged by it.
 */
export function resultOf(game: Pick<ScheduledGame, "id" | "week" | "home" | "away">, record: GameRecord, rules: RuleSet, playedBy: PlayedBy, wp: ResultWp | null = null): SeasonResult {
  const box = boxScore(record, rules);
  const series = wp === null ? undefined : storedSeries(game.id, record, wp);
  return {
    gameId: game.id,
    week: game.week,
    home: game.home,
    away: game.away,
    score: { home: record.final.score.home, away: record.final.score.away },
    touchdowns: countTouchdowns(record, rules),
    seed: record.seed,
    overtime: box.overtime,
    playedBy,
    box: { home: stored(box.home), away: stored(box.away) },
    digest: recordDigest(record),
    ...(series === undefined ? {} : { wp: series }),
  };
}

/** A final game as the franchise takes it: its stored result, the injuries that cost a later game (M5; none with injuries off), the user's team's player lines when training is on, and in the regular season what it adds to the season stats. */
export interface FinalGame {
  readonly result: SeasonResult;
  readonly injuries: readonly PlayerInjury[];
  readonly lines: StoredGameLines | null;
  readonly seasonTotals?: SeasonTotals;
}

/**
 * The state without the user's game in progress once that game is final, however it got there
 * (handed in, or simmed headless by simGame, simWeek, simTo or the playoff runs), so a finished
 * game never keeps trading closed (milestone H). Any other state is returned as it is.
 */
export function finishUserGame(state: FranchiseState, gameId: string): FranchiseState {
  return state.userGameInProgress?.gameId === gameId ? withoutUserGame(state) : state;
}

/** The state with no game in progress: the key removed, not set to null, so a saved state lists only the stored keys. */
export function withoutUserGame(state: FranchiseState): FranchiseState {
  if (!Object.hasOwn(state, "userGameInProgress")) return state;
  const out = { ...state };
  Reflect.deleteProperty(out, "userGameInProgress");
  return out;
}

export interface SimProgress {
  readonly result: SeasonResult;
  /** The state with this game committed: safe to save. */
  readonly state: FranchiseState;
  /** Games finished in this run so far, this one included, of `total`. */
  readonly played: number;
  readonly total: number;
}

export interface SimOptions {
  /** Called once per finished game, after it is committed. */
  readonly onGame?: (progress: SimProgress) => void;
  /** Asked before each game; true stops the run there, with every finished game final. */
  readonly shouldStop?: () => boolean;
}

export interface SimRun {
  readonly state: FranchiseState;
  /** The games finished in this run, in the order played. */
  readonly played: readonly SeasonResult[];
  /** The run stopped at a shouldStop request before its last game. */
  readonly stopped: boolean;
  /** The game that threw, if one did. The games before it are final in `state`; the rest are not played. */
  readonly failed: { readonly gameId: string; readonly message: string } | null;
}

/**
 * Plays games in the order given, committing each as it finishes: the progress callback gets the
 * state after each one, a stop request is honored between games, and a game that throws stops the
 * run with every game before it final. `done` and `total` count games finished before this run and
 * the run's whole size, for a caller that runs several lists as one (the playoffs, round by round).
 * Each game's week is settled for training first (trainWeek), so its first game is played with the week's ratings.
 */
export function runGames<G extends { readonly id: string }>(
  state: FranchiseState,
  data: FranchiseData,
  games: readonly G[],
  play: (state: FranchiseState, game: G) => FinalGame,
  commit: (state: FranchiseState, final: FinalGame) => FranchiseState,
  options: SimOptions,
  count: { readonly done: number; readonly total: number } = { done: 0, total: games.length },
): SimRun {
  let cur = state;
  const played: SeasonResult[] = [];
  for (const game of games) {
    if (options.shouldStop?.() === true) return { state: cur, played, stopped: true, failed: null };
    let done: FinalGame;
    try {
      cur = trainWeek(cur, data);
      done = play(cur, game);
    } catch (e) {
      return { state: cur, played, stopped: false, failed: { gameId: game.id, message: e instanceof Error ? e.message : String(e) } };
    }
    cur = commit(cur, done);
    played.push(done.result);
    options.onGame?.({ result: done.result, state: cur, played: count.done + played.length, total: count.total });
  }
  return { state: cur, played, stopped: false, failed: null };
}

/**
 * M3, the worker's `gameWinProbability(gameId)` read: a final game's stored series with its seed,
 * teams and result put back from the stored result, or why there is none. It reads only the stored
 * result: it never re-sims and never reads current rosters (WP24), and it changes no state. A save
 * loads with its series unchecked (seasonResult in franchise-schema.ts), so one that can't be read is
 * "noSeries" here, and the worker checks the values of the rest before it replies.
 */
export function gameWinProbability(state: FranchiseState, gameId: string): WinProbabilityReply {
  const { season } = state;
  const result = season.results.find((r) => r.gameId === gameId) ?? season.playoffs.results.find((r) => r.gameId === gameId);
  if (result === undefined) {
    const scheduled = season.schedule.some((g) => g.id === gameId) || season.playoffs.games.some((g) => g.id === gameId);
    return { unavailable: scheduled ? "notPlayed" : "unknownGame" };
  }
  const stored = result.wp;
  if (stored === undefined) return { unavailable: "notStored" };
  if (typeof stored !== "object" || stored === null) return { unavailable: "noSeries" };
  if ("unavailable" in stored) return { unavailable: stored.unavailable === "noModel" ? "noModel" : "noSeries" };
  const points = storedPoints(stored);
  if (points === null) return { unavailable: "noSeries" };
  const { home, away } = result.score;
  return {
    version: 1,
    seed: result.seed,
    teams: { home: teamName(state, result.home), away: teamName(state, result.away) },
    neutralSite: stored.neutralSite,
    result: home > away ? "home" : away > home ? "away" : "tie",
    points,
  };
}
