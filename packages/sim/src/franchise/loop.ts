// The franchise's own game loop (M5 milestone B): the full-game loop's startGame, stepGame and
// recordOf, with a lineup asked for before every dead ball. The full-game loop is not changed, and a
// franchise with rotation off still plays through its playGame.
//
// The lineup is a LineupHook (loop/session.ts): the players for the next dead ball, from the run so
// far. The step-wise session takes the same hook, so the user's game and a simmed one agree.

import type { FranchiseData, FranchiseError, FranchiseState } from "../../../shared/src/franchise";
import { gamePlayers, playGame, recordOf, startGame, stepGame } from "../loop/play";
import type { GameKit, GameRecord, GameSetup } from "../loop/play";
import type { LineupHook } from "../loop/session";
import { Rng } from "../rng";
import { rotationData, rotationLineup } from "./lineup";

/** playGame, with the players of each dead ball from `lineup`. A lineup that always gives gamePlayers(setup, kit.data) gives playGame's record. */
export function playWithLineup(setup: GameSetup, kit: GameKit, rng: Rng, lineup: LineupHook): GameRecord {
  let run = startGame(setup, kit.data, rng);
  while (run.state.phase !== "final") run = stepGame(run, setup, kit, lineup(run), rng);
  return recordOf(run, setup, kit.data);
}

/** Why this franchise's games can't be played with this data, or null: rotation is on and its files are missing. */
export function rosterDataProblem(state: FranchiseState, data: FranchiseData): FranchiseError | null {
  if (state.settings.roster?.rotation !== true) return null;
  const rotation = rotationData(data);
  return rotation.ok ? null : rotation.error;
}

/** The lineup hook of a franchise game, for its setup and the kit it is played with. Undefined with rotation off: the setup's depth order plays. */
export function gameLineup(state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit): LineupHook | undefined {
  if (state.settings.roster?.rotation !== true) return undefined;
  const rotation = rotationData(data);
  return rotation.ok ? rotationLineup(setup.seed, gamePlayers(setup, kit.data), rotation.value, state) : undefined;
}

/** Plays a franchise game headless, start to end. */
export function playFranchiseGame(state: FranchiseState, data: FranchiseData, setup: GameSetup, kit: GameKit): GameRecord {
  const rng = Rng.fromSeed(setup.seed);
  const lineup = gameLineup(state, data, setup, kit);
  return lineup === undefined ? playGame(setup, kit, rng) : playWithLineup(setup, kit, rng, lineup);
}
