// The two leagues milestone E compares (docs/specs/m5-rosters-systems.md): one drafted franchise with
// every M5 switch and training on, and the same one with all of them off; and a regular season played
// so that each game's record can be read. Scripts only (balance.ts, rotation.ts --all-on).

import type { FranchiseData, FranchiseState, SeasonResult } from "../../packages/shared/src/franchise";
import { aiProjectPick, createFranchise, gameSetup, openWeek, playFranchiseGame, runDraft, setAutoDraft, setProject, simFranchiseTo, storedInjuries, trainWeek } from "../../packages/sim/src/franchise/index";
import { resultOf } from "../../packages/sim/src/franchise/games";
import { withInjuries } from "../../packages/sim/src/franchise/injuries";
import type { GameKit, GameRecord, GameSetup } from "../../packages/sim/src/loop/play";
import type { Mode } from "./figures";
import { must, USER_TEAM } from "./season";

/** Weeks `prove` plays again through the shipped season code. */
const PROOF_WEEKS = 5;

/** The league of a seed after its all-AI draft, standouts on. All on, T00 names the project the AI rule picks, so all 32 teams train. */
export function league(data: FranchiseData, seed: number, mode: Mode): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, ...(mode === "on" ? { roster: { depth: true, rotation: true, injuries: true }, training: true } : {}) }), `seed ${seed}`);
  const state = must(runDraft(must(setAutoDraft(made, true), "auto"), data), `seed ${seed}: draft`).state;
  if (mode === "off") return state;
  const pick = aiProjectPick(state, data, USER_TEAM);
  return pick === null ? state : must(setProject(state, data, pick.playerId), `seed ${seed}: setProject`);
}

/** Plays the regular season through the given week as season.ts does, handing each record over with its setup. */
export function playRecords(start: FranchiseState, data: FranchiseData, kit: GameKit, see: (record: GameRecord, setup: GameSetup) => void, weeks = data.schedule.weeks): FranchiseState {
  let state = start;
  for (let week = openWeek(state); week !== null && week <= weeks; week = openWeek(state)) {
    state = trainWeek(state, data);
    const before = state;
    const results: SeasonResult[] = [];
    for (const game of before.season.schedule) {
      if (game.week !== week) continue;
      const setup = gameSetup(before, data, game);
      const record = playFranchiseGame(before, data, setup, kit);
      see(record, setup);
      results.push(resultOf(game, record, data.game.engine.rules, "sim"));
      state = withInjuries(state, storedInjuries(before, data, game, setup, record));
    }
    state = { ...state, season: { ...state.season, results: [...state.season.results, ...results] } };
  }
  return state;
}

/** Throws unless playRecords' first weeks are simFranchiseTo's: the same records, injuries and training. */
export function prove(state: FranchiseState, data: FranchiseData, kit: GameKit): void {
  const kept = (s: FranchiseState): string => JSON.stringify([s.season.results.map((r) => [r.gameId, r.digest]), s.injuries ?? [], s.training?.log ?? []]);
  const run = must(simFranchiseTo(state, data, PROOF_WEEKS + 1), `seed ${state.seed}: simFranchiseTo`);
  if (run.failed !== null) throw new Error(`seed ${state.seed}: ${run.failed.gameId} threw: ${run.failed.message}`);
  if (kept(playRecords(state, data, kit, () => undefined, PROOF_WEEKS)) !== kept(run.state)) throw new Error(`seed ${state.seed}: this script's season is not simFranchiseTo's`);
}
