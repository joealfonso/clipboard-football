// Playing the regular season (M4 milestone E). The user plays his game through the unchanged
// step-wise session (userGameSetup, then startSession and answerSession in the app) and hands the
// final record to completeUserGame, or sims it headless with simGame. simWeek and simTo play the
// rest with playGame. Every game goes through the engine: nothing here makes up a score.
//
// Weeks: a week is open until all its games are final; the open week is the lowest week with a
// game not yet final, derived and never stored, and only its games can be played. Results are kept
// in schedule order, and each game's setup depends only on the rosters (which nothing in a week
// changes) and a seed from the franchise seed, the season and the game id, so a week gives the same
// state whatever order its games are played in, the user's first or last (E1). When the last
// regular-season game is final the phase moves to the playoffs: the field is the standings' seeds.
//
// Each result is committed as its game finishes: the progress callback gets the state after each
// one, a stop request is honored between games, and a game that throws stops the run with every
// game before it final, so a second call plays only the rest (E7, E9). The kit is the caller's,
// one for every game of the franchise (franchiseKit with the franchise's standout and close-call
// switches), the same one the app plays the user's game with (E6).
//
// An action that is not allowed returns a typed error and leaves the state unchanged (Locked 8).

import type { FranchiseData, FranchiseError, FranchiseResult, FranchiseState, ScheduledGame, SeasonResult } from "../../../shared/src/franchise";
import type { Team } from "../game/types";
import { playGame } from "../loop/play";
import type { GameKit, GameRecord, GameSetup } from "../loop/play";
import { Rng } from "../rng";
import { err, ok } from "./errors";
import { gameSetup, resultOf, scoreConsistent } from "./games";

// The per-game helpers, for the index and the tests.
export { countTouchdowns, gameSeed, gameSetup, recordDigest, teamPool } from "./games";

/** The lowest week with a game not yet final, or null when every game is final (or there is no schedule yet). */
export function openWeek(state: FranchiseState): number | null {
  const done = new Set(state.season.results.map((r) => r.gameId));
  let week: number | null = null;
  for (const g of state.season.schedule) if (!done.has(g.id) && (week === null || g.week < week)) week = g.week;
  return week;
}

/** Season play needs the regular season and a schedule: an unscheduled season never reads as a bye or an empty week. */
function seasonPhase(state: FranchiseState): FranchiseError | null {
  if (state.phase !== "regularSeason") return { code: "notRegularSeason", phase: state.phase };
  return state.season.schedule.length === 0 ? { code: "noSeasonSchedule", seasonIndex: state.season.index } : null;
}

/** The state with one more final game: results stay in schedule order; the last one moves the phase on. */
function commit(state: FranchiseState, result: SeasonResult): FranchiseState {
  const { schedule } = state.season;
  const order = new Map(schedule.map((g, i) => [g.id, i]));
  const at = order.get(result.gameId) as number;
  const results = [...state.season.results];
  let i = results.length;
  while (i > 0 && (order.get((results[i - 1] as SeasonResult).gameId) as number) > at) i--;
  results.splice(i, 0, result);
  const phase = results.length === schedule.length ? "playoffs" : state.phase;
  return { ...state, phase, season: { ...state.season, results } };
}

/** The game, if it can be played now: in the schedule, not final, in the open week. */
function playable(state: FranchiseState, gameId: string): FranchiseResult<ScheduledGame> {
  const bad = seasonPhase(state);
  if (bad !== null) return err(bad);
  const game = state.season.schedule.find((g) => g.id === gameId);
  if (game === undefined) return err({ code: "unknownGame", gameId: String(gameId) });
  if (state.season.results.some((r) => r.gameId === gameId)) return err({ code: "gameFinal", gameId });
  const week = openWeek(state);
  if (game.week !== week) return err({ code: "weekNotOpen", gameId, week: game.week, openWeek: week });
  return ok(game);
}

const isUsers = (state: FranchiseState, g: Pick<ScheduledGame, "home" | "away">): boolean => g.home === state.settings.userTeam || g.away === state.settings.userTeam;

export interface UserGame {
  readonly game: ScheduledGame;
  /** What startSession takes, with the kit every other game uses. */
  readonly setup: GameSetup;
  /** The user's side, the human seat. */
  readonly side: Team;
}

/**
 * The user's game in the open week: its setup and his side. Null when his team has its bye that
 * week; `gameFinal` when he has already played it and the week is still open.
 */
export function userGameSetup(state: FranchiseState, data: FranchiseData): FranchiseResult<UserGame | null> {
  const bad = seasonPhase(state);
  if (bad !== null) return err(bad);
  const week = openWeek(state);
  const game = state.season.schedule.find((g) => g.week === week && isUsers(state, g));
  if (game === undefined) return ok(null);
  if (state.season.results.some((r) => r.gameId === game.id)) return err({ code: "gameFinal", gameId: game.id });
  return ok({ game, setup: gameSetup(state, data, game), side: game.home === state.settings.userTeam ? "home" : "away" });
}

/**
 * Hands in the record of the user's game, played through the session. Accepted only when it is
 * final, its seed, teams and game type are the scheduled game's, and its final score is the score
 * its own events reach (scoreConsistent); otherwise a typed error and no change (E4).
 */
export function completeUserGame(state: FranchiseState, data: FranchiseData, record: GameRecord): FranchiseResult<FranchiseState> {
  const bad = seasonPhase(state);
  if (bad !== null) return err(bad);
  const already = state.season.results.find((r) => r.seed === record.seed && isUsers(state, r));
  if (already !== undefined) return err({ code: "gameFinal", gameId: already.gameId });
  const week = openWeek(state);
  const game = state.season.schedule.find((g) => g.week === week && isUsers(state, g));
  if (game === undefined) return err({ code: "noUserGame", week });
  if (state.season.results.some((r) => r.gameId === game.id)) return err({ code: "gameFinal", gameId: game.id });
  const setup = gameSetup(state, data, game);
  const reject = (reason: "notFinal" | "wrongSeed" | "wrongTeams" | "wrongGameType" | "scoreMismatch"): FranchiseResult<FranchiseState> => err({ code: "badRecord", gameId: game.id, reason });
  if (record.seed !== setup.seed) return reject("wrongSeed");
  if (record.teams.home !== setup.home.name || record.teams.away !== setup.away.name) return reject("wrongTeams");
  if (record.gameType !== setup.gameType) return reject("wrongGameType");
  if (record.final.phase !== "final") return reject("notFinal");
  if (!scoreConsistent(record, data.game.engine.rules)) return reject("scoreMismatch");
  return ok(commit(state, resultOf(game, record, data.game.engine.rules, "user")));
}

function play(state: FranchiseState, data: FranchiseData, kit: GameKit, game: ScheduledGame): SeasonResult {
  const setup = gameSetup(state, data, game);
  const record = playGame(setup, kit, Rng.fromSeed(setup.seed));
  return resultOf(game, record, data.game.engine.rules, "sim");
}

/** Plays one game of the open week headless, the user's own included. A game that throws is not caught here. */
export function simGame(state: FranchiseState, data: FranchiseData, kit: GameKit, gameId: string): FranchiseResult<{ readonly state: FranchiseState; readonly result: SeasonResult }> {
  const game = playable(state, gameId);
  if (!game.ok) return game;
  const result = play(state, data, kit, game.value);
  return ok({ state: commit(state, result), result });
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

export interface SimWeekOptions extends SimOptions {
  /** Also sim the user's game of the week headless. Default false: the week stays open for it. */
  readonly includeUser?: boolean;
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

function run(state: FranchiseState, data: FranchiseData, kit: GameKit, games: readonly ScheduledGame[], options: SimOptions): SimRun {
  let cur = state;
  const played: SeasonResult[] = [];
  for (const game of games) {
    if (options.shouldStop?.() === true) return { state: cur, played, stopped: true, failed: null };
    let result: SeasonResult;
    try {
      result = play(cur, data, kit, game);
    } catch (e) {
      return { state: cur, played, stopped: false, failed: { gameId: game.id, message: e instanceof Error ? e.message : String(e) } };
    }
    cur = commit(cur, result);
    played.push(result);
    options.onGame?.({ result, state: cur, played: played.length, total: games.length });
  }
  return { state: cur, played, stopped: false, failed: null };
}

/** Plays the open week's games not yet final, in schedule order: every other game, and the user's too with `includeUser`. */
export function simWeek(state: FranchiseState, data: FranchiseData, kit: GameKit, options: SimWeekOptions = {}): FranchiseResult<SimRun> {
  const bad = seasonPhase(state);
  if (bad !== null) return err(bad);
  const week = openWeek(state);
  const done = new Set(state.season.results.map((r) => r.gameId));
  const games = state.season.schedule.filter((g) => g.week === week && !done.has(g.id) && (options.includeUser === true || !isUsers(state, g)));
  return ok(run(state, data, kit, games, options));
}

/**
 * Plays every game not yet final before `week`, in schedule order, the user's included (headless),
 * so `week` becomes the open week. `weeks + 1` plays out the regular season.
 */
export function simTo(state: FranchiseState, data: FranchiseData, kit: GameKit, week: number, options: SimOptions = {}): FranchiseResult<SimRun> {
  const bad = seasonPhase(state);
  if (bad !== null) return err(bad);
  const weeks = data.schedule.weeks;
  if (!(Number.isInteger(week) && week >= 1 && week <= weeks + 1)) return err({ code: "badWeek", week, weeks });
  const done = new Set(state.season.results.map((r) => r.gameId));
  const games = state.season.schedule.filter((g) => g.week < week && !done.has(g.id));
  return ok(run(state, data, kit, games, options));
}
