// Shared by the recommender's tests: the real game data, a league, and what the engine's own draws leave.

import type { PlayResult } from "../../../shared/src/types";
import { loadGameData } from "../../../../scripts/game/data";
import type { OffenseCall } from "../../src/caller/offense";
import { applyPlay } from "../../src/game/machine";
import type { GameState } from "../../src/game/types";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { stateValue } from "../../src/loop/coach";
import { gamePlayers, prepareGame, startGame, stepGame, type GameEvent } from "../../src/loop/play";
import type { Players } from "../../src/engine/resolve";
import type { Matchup } from "../../src/recommend/lineups";
import type { ScrimmageCall } from "../../src/recommend/odds";
import { Rng } from "../../src/rng";

export const game = loadGameData();
export const { teams } = leagueFromSeed(game, 2026);
const coach = averageCoachFor(game);

export interface Resolved {
  readonly state: GameState;
  readonly offense: OffenseCall;
  readonly defense: string | null;
  readonly players: Players;
  readonly play: PlayResult;
}

/** Plays a seeded game and hands over every call to the engine with the exact state it was made in. */
export function watchGame(seed: number, standouts: boolean, watch: (r: Resolved) => void): readonly GameEvent[] {
  const kit = prepareGame(game, { standouts });
  const seen: typeof kit = {
    ...kit,
    resolve: (state, offense, defense, players, rng) => {
      const play = kit.resolve(state, offense, defense, players, rng);
      watch({ state, offense, defense, players, play });
      return play;
    },
  };
  const setup = setupGame(teams, 2026, seed, () => coach);
  const players = gamePlayers(setup, game);
  const rng = Rng.fromSeed(seed);
  let run = startGame(setup, game, rng);
  while (run.state.phase !== "final") run = stepGame(run, setup, seen, players, rng);
  return run.events;
}

export function matchupOf(state: GameState, players: Players): Matchup {
  const def = state.possession === "home" ? "away" : "home";
  const side = (t: "home" | "away") => ({ pool: players[t], ...(players.cards === undefined ? {} : { cards: players.cards[t] }) });
  return { offense: side(state.possession), defense: side(def) };
}

export function scrimmageCall(c: OffenseCall): ScrimmageCall | null {
  return c.formation === undefined ? null : { play: c.twoPointPlay ?? c.call, formation: c.formation };
}

const XP = game.engine.special.extraPoints;
const EXTRA_POINT = (XP.weights[XP.classes.indexOf("good")] as number) / XP.weights.reduce((a, b) => a + b, 0);

/** What a play the engine drew leaves the team that snapped it, by the state machine: points, extra point share, next snap. */
export function valueOfPlay(s: GameState, play: PlayResult): number {
  const off = s.possession;
  const def = off === "home" ? "away" : "home";
  const after = applyPlay(s, game.engine.rules, play);
  const v = stateValue(after, off, game.tables, game.config.dimensions) - (s.score[off] - s.score[def]);
  return after.phase === "try" ? v + (after.possession === off ? EXTRA_POINT : -EXTRA_POINT) : v;
}
