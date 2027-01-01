// Playing a franchise with its own kit (M4 milestone H). Every function here builds the game kit
// from the state's stored settings (franchiseKit(data, state.settings)), so every game of the
// franchise, the user's included, plays under one kit by construction (E6), and the caller has no
// kit to get wrong. The season and playoff functions underneath (season.ts, playoffs.ts) still take
// the kit as an argument, as milestone E built them; the worker and the headless scripts call these.
//
// The user's game: `beginUserGame` sets the state's game in progress (or keeps it, to resume) and
// hands back the setup, the human's side and the kit to play the step-wise session with: the
// franchise's kit, or for the title game its neutral-site copy that userPlayoffGame hands back, so
// the session can't play the title game with home field on (DECISIONS.md, Franchise playoffs). With
// rotation or injuries on (M5) it also hands back the lineup hook, which every session call of the game takes.
// `recordUserGameLog` keeps the session's answer log in the state as the user plays, so a save
// holds it. The game in progress ends when the game is final, however it got there (the season
// and playoff commits remove it, games.ts finishUserGame), or when the user abandons it.
//
// An action that is not allowed returns a typed error and leaves the state unchanged (Locked 8).

import type { FranchiseBuild, FranchiseData, FranchiseResult, FranchiseState, SeasonResult, UserGameInProgress } from "../../../shared/src/franchise";
import type { GameType, Team } from "../game/types";
import type { GameKit, GameRecord, GameSetup } from "../loop/play";
import type { LineupHook } from "../loop/session";
import { err, ok } from "./errors";
import { withoutUserGame } from "./games";
import type { SimOptions, SimRun } from "./games";
import { franchiseKit } from "./kit";
import { gameLineup } from "./loop";
import { completeUserPlayoffGame, openRound, simPlayoffGame, simPlayoffsTo, simRound, userPlayoffGame } from "./playoffs";
import type { SimRoundOptions } from "./playoffs";
import { completeUserGame, openWeek, simGame, simTo, simWeek, userGameSetup } from "./season";
import type { SimWeekOptions } from "./season";
import { trainWeek } from "./training";

/** The franchise's one kit, from its stored standout, close-call and roster switches and whether it trains players. */
export function stateKit(state: FranchiseState, data: FranchiseData): GameKit {
  const { standouts, closeCalls, roster } = state.settings;
  return franchiseKit(data, { standouts, closeCalls, ...(roster === undefined ? {} : { roster }), training: state.training !== undefined });
}

export function sameBuild(a: FranchiseBuild, b: FranchiseBuild): boolean {
  return a.dataHash === b.dataHash && a.franchiseDataHash === b.franchiseDataHash && a.codeHash === b.codeHash;
}

/** The step-wise session's answers (the shared DecisionAnswer), as the state keeps them. */
type AnswerLog = UserGameInProgress["log"];

export interface CurrentUserGame {
  readonly gameId: string;
  readonly gameType: GameType;
  /** What startSession takes. */
  readonly setup: GameSetup;
  /** The user's side, the human seat. */
  readonly side: Team;
  /** The kit to play it with: the franchise's, or its neutral-site copy for the title game. */
  readonly kit: GameKit;
  /** With rotation or injuries on (M5), the session functions' last argument, for every call of the game. Absent when both are off. */
  readonly lineup?: LineupHook;
}

/**
 * The user's game in the open week (regular season) or open round (playoffs), or null when his team
 * has none (a bye, out of the playoffs). The errors are season.ts's and playoffs.ts's: the wrong
 * phase, or `gameFinal` when he has played it and the week or round is still open.
 */
export function currentUserGame(state: FranchiseState, data: FranchiseData): FranchiseResult<CurrentUserGame | null> {
  const kit = stateKit(state, data);
  const withLineup = (game: CurrentUserGame): CurrentUserGame => {
    const lineup = gameLineup(state, data, game.setup, game.kit);
    return lineup === undefined ? game : { ...game, lineup };
  };
  if (state.phase === "playoffs") {
    const g = userPlayoffGame(state, data, kit);
    if (!g.ok) return g;
    return ok(g.value === null ? null : withLineup({ gameId: g.value.game.id, gameType: "postseason", setup: g.value.setup, side: g.value.side, kit: g.value.kit }));
  }
  const g = userGameSetup(state, data);
  if (!g.ok) return g;
  return ok(g.value === null ? null : withLineup({ gameId: g.value.game.id, gameType: "regularSeason", setup: g.value.setup, side: g.value.side, kit }));
}

/** The open week, or in the playoffs the open round's week, for `noUserGame`. */
function openWeekOrRound(state: FranchiseState, data: FranchiseData): number | null {
  if (state.phase !== "playoffs") return openWeek(state);
  const round = openRound(state);
  return round === null ? null : data.schedule.weeks + round;
}

export interface BegunUserGame {
  /** The state with the game in progress set. */
  readonly state: FranchiseState;
  readonly game: CurrentUserGame;
  /** The answer log to replay: empty for a new game or one restarted from kickoff. */
  readonly log: AnswerLog;
}

/**
 * Starts the user's game, or resumes it: when the state already holds this game in progress under
 * this build, its log is kept for the caller to replay (replaySession). Under another build, or for
 * any other game, the game in progress becomes this one from kickoff.
 */
export function beginUserGame(before: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseResult<BegunUserGame> {
  // Kept in the state, so the ratings shown during the game are the ones it is played with.
  const state = trainWeek(before, data);
  const cur = currentUserGame(state, data);
  if (!cur.ok) return cur;
  if (cur.value === null) return err({ code: "noUserGame", week: openWeekOrRound(state, data) });
  const game = cur.value;
  const held = state.userGameInProgress;
  if (held !== undefined && held !== null && held.gameId === game.gameId && sameBuild(held.build, build)) return ok({ state, game, log: held.log });
  return ok({ state: { ...state, userGameInProgress: { gameId: game.gameId, log: [], build } }, game, log: [] });
}

/** Keeps the session's answer log in the state, so a save written now resumes there. Needs a game in progress. */
export function recordUserGameLog(state: FranchiseState, log: AnswerLog): FranchiseResult<FranchiseState> {
  const held = state.userGameInProgress;
  if (held === undefined || held === null) return err({ code: "noUserGame", week: openWeek(state) });
  return ok({ ...state, userGameInProgress: { ...held, log: log.map((a) => ({ seq: a.seq, path: [...a.path] })) } });
}

/** Drops the user's game in progress, if any: the game is not final and can be started again (or simmed). */
export function abandonUserGame(state: FranchiseState): FranchiseState {
  return withoutUserGame(state);
}

/** Hands in the record of the user's game, regular season or playoffs (completeUserGame, completeUserPlayoffGame). The game in progress ends with it. */
export function completeCurrentUserGame(state: FranchiseState, data: FranchiseData, record: GameRecord): FranchiseResult<FranchiseState> {
  return state.phase === "playoffs" ? completeUserPlayoffGame(state, data, record) : completeUserGame(state, data, record);
}

/** Plays one game of the open week or round headless, the user's own included. */
export function simFranchiseGame(state: FranchiseState, data: FranchiseData, gameId: string): FranchiseResult<{ readonly state: FranchiseState; readonly result: SeasonResult }> {
  const kit = stateKit(state, data);
  return state.phase === "playoffs" ? simPlayoffGame(state, data, kit, gameId) : simGame(state, data, kit, gameId);
}

/** Plays the open week's (or in the playoffs the open round's) games not yet final; the user's too with `includeUser`. */
export function simFranchiseWeek(state: FranchiseState, data: FranchiseData, options: SimWeekOptions & SimRoundOptions = {}): FranchiseResult<SimRun> {
  const kit = stateKit(state, data);
  return state.phase === "playoffs" ? simRound(state, data, kit, options) : simWeek(state, data, kit, options);
}

/**
 * Plays every game before `week`, the user's included (headless). In the regular season `week` is
 * simTo's; in the playoffs it is a playoff round's week (the schedule's weeks plus the round), so
 * `weeks + titleRound + 1` plays out the playoffs.
 */
export function simFranchiseTo(state: FranchiseState, data: FranchiseData, week: number, options: SimOptions = {}): FranchiseResult<SimRun> {
  const kit = stateKit(state, data);
  return state.phase === "playoffs" ? simPlayoffsTo(state, data, kit, week - data.schedule.weeks, options) : simTo(state, data, kit, week, options);
}
