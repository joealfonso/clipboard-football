// The franchise's own game loop (M5 milestones B and C): the full-game loop's startGame, stepGame and
// recordOf, with a lineup asked for before every dead ball. The full-game loop is not changed, and a
// franchise with rotation and injuries off still plays through its playGame.
//
// The lineup is a LineupHook (loop/session.ts): the players for the next dead ball, from the run so
// far. The step-wise session takes the same hook, so the user's game and a simmed one agree.

import type { FranchiseData, FranchiseError, FranchiseResult, FranchiseState, InjuryNotice } from "../../../shared/src/franchise";
import { gamePlayers, playGame, recordOf, startGame, stepGame } from "../loop/play";
import type { GameKit, GameRecord, GameRun, GameSetup } from "../loop/play";
import type { LineupHook } from "../loop/session";
import { Rng } from "../rng";
import { err, ok } from "./errors";
import { gameAvailability, injuryData, injuryNotices } from "./injuries";
import { injuryLineup, missingRosterData, rotationData, rotationLineup } from "./lineup";

/** playGame, with the players of each dead ball from `lineup`. A lineup that always gives gamePlayers(setup, kit.data) gives playGame's record. */
export function playWithLineup(setup: GameSetup, kit: GameKit, rng: Rng, lineup: LineupHook): GameRecord {
  let run = startGame(setup, kit.data, rng);
  while (run.state.phase !== "final") run = stepGame(run, setup, kit, lineup(run), rng);
  return recordOf(run, setup, kit.data);
}

/** Why this franchise's games can't be played with this data, or null: rotation, injuries or coach styles are on and their files are missing. */
export function rosterDataProblem(state: FranchiseState, data: FranchiseData): FranchiseError | null {
  return missingRosterData(state.settings, data);
}

/** The lineup hook of a franchise game, for its setup and the kit it is played with. Undefined with rotation and injuries off: the setup's depth order plays. `state` is the franchise before the game is committed. */
export function gameLineup(state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit): LineupHook | undefined {
  const roster = state.settings.roster;
  const rotation = roster?.rotation === true ? rotationData(data) : null;
  const injuries = roster?.injuries === true ? injuryData(data) : null;
  if ((rotation === null && injuries === null) || rotation?.ok === false || injuries?.ok === false) return undefined;
  const base = gamePlayers(setup, kit.data);
  if (injuries === null) return rotation === null ? undefined : rotationLineup(setup.seed, base, rotation.value, state);
  const who = gameAvailability(state, data, injuries.value, setup);
  const out = (run: GameRun): ReadonlySet<string> => who(run).out;
  const hurt = (run: GameRun): ReadonlySet<string> => who(run).playsHurt;
  return rotation === null ? injuryLineup(base, injuries.value.play.injuries.hurtPoints, out, hurt) : rotationLineup(setup.seed, base, rotation.value, state, out, hurt);
}

/**
 * Every injury and return of one franchise game so far, in order, from its run or its record: the same
 * either way, and after a resume. `state`, `setup` and `kit` are the ones the game is played with, so
 * the state is the one before the game is committed. Empty with injuries off.
 */
export function gameInjuryNotices(state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit, game: GameRun | GameRecord): FranchiseResult<InjuryNotice[]> {
  if (state.settings.roster?.injuries !== true) return ok([]);
  const problem = rosterDataProblem(state, data);
  if (problem !== null) return err(problem);
  const injuries = injuryData(data);
  if (!injuries.ok) return injuries;
  const lineup = gameLineup(state, data, setup, kit);
  return ok(lineup === undefined ? [] : injuryNotices(state, data, injuries.value, setup, lineup, game));
}

/** Plays a franchise game headless, start to end. */
export function playFranchiseGame(state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit): GameRecord {
  const rng = Rng.fromSeed(setup.seed);
  const lineup = gameLineup(state, data, setup, kit);
  return lineup === undefined ? playGame(setup, kit, rng) : playWithLineup(setup, kit, rng, lineup);
}
