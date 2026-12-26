// What the recommender is told about a game in progress (M3 recommendations): the pending request, the
// state it was asked in and what both sidelines have seen. It takes neither the game's generator nor
// the other team's coach, so nothing about their coming call can get in.

import type { RecommendData, Staff } from "../../../shared/src/recommend";
import type { DecisionRequest, RequestState } from "../../../shared/src/types";
import type { Players } from "../engine/resolve";
import { toSituation } from "../game/situation";
import type { GameState, Team } from "../game/types";
import type { GameRun } from "../loop/play";
import { coachView, kickView } from "../loop/views";
import type { DesignChoices } from "./designs";
import type { RecommendInput } from "./recommend";
import { observedPlays } from "./tendency";

/** The two teams' public facts: rosters, staffs and who can't play. */
export interface Sidelines {
  /** gamePlayers of the game's setup: home field applied, with the card ratings beside it. */
  readonly players: Players;
  readonly staffs: Readonly<Record<Team, Staff>>;
  readonly unavailable?: Readonly<Record<Team, readonly string[]>>;
  readonly designs?: DesignChoices;
}

/** The state a request was asked in. `start` is the state at the start of the dead ball: a run-off or a timeout may have come since. */
export function stateAsked(start: GameState, asked: RequestState): GameState {
  const taken = (t: Team): number => start.timeoutsThisDeadBall[t] + Math.max(0, start.timeouts[t] - asked.timeouts[t]);
  return { ...start, ...asked, timeoutsThisDeadBall: { home: taken("home"), away: taken("away") } };
}

/** The recommender's input for a pending request, or null before the game has a state (the opening toss). `run` is the session's checkpoint. */
export function recommendInput(request: DecisionRequest, run: GameRun | null, sidelines: Sidelines, data: RecommendData): RecommendInput | null {
  if (run === null || request.state === null) return null;
  const rules = data.game.engine.rules;
  const state = stateAsked(run.state, request.state);
  const scrimmage = state.phase === "scrimmage" || state.phase === "try";
  const me = request.team;
  const them: Team = me === "home" ? "away" : "home";
  const { players, staffs, unavailable, designs } = sidelines;
  const side = (t: Team) => ({ pool: players[t], ...(players.cards === undefined ? {} : { cards: players.cards[t] }), unavailable: unavailable?.[t] ?? [] });
  return {
    request,
    situation: scrimmage ? toSituation(state, rules) : null,
    view: scrimmage ? coachView(state, rules, run.lastSnap) : null,
    kick: state.phase === "scrimmage" ? null : kickView(state, rules),
    mine: { ...side(me), staff: staffs[me] },
    theirs: { ...side(them), styles: { offense: staffs[them].offense.style, defense: staffs[them].defense.style } },
    observed: observedPlays(run.events, rules),
    gameSeed: state.seed,
    playCount: state.playCount,
    ...(designs === undefined ? {} : { designs }),
  };
}
