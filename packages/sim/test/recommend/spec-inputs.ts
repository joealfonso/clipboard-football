// Shared by the spec tests of milestones D and E: inputs for chosen states, inputs met in seeded
// games, and players made exactly average.

import { driveGame, driveKit, follow, matchFor, seatOf, type Asked, type Drive } from "../../../../scripts/recommend/drive";
import { loadRecommendData } from "../../../../scripts/recommend/data";
import type { Player, TeamPool } from "../../../shared/src/engine";
import type { RecommendData, Staff } from "../../../shared/src/recommend";
import type { DecisionRequest } from "../../../shared/src/types";
import { leagueMeans } from "../../src/engine/effects";
import { toSituation } from "../../src/game/situation";
import type { GameState } from "../../src/game/types";
import { requestState } from "../../src/loop/play";
import { continueRequest, defenseRequest, offenseRequest, timeoutOption, tryRequest } from "../../src/loop/requests";
import { coachView, kickView } from "../../src/loop/views";
import { recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { scrimmageState } from "../support/engine-fixtures";
import { game } from "./support";

export const data = loadRecommendData(game);
export const rules = game.engine.rules;
export const caller = game.engine.caller;
export const league = driveKit(game, 2026);
export const kit = recommendKit(data, { standouts: true });
export const plain = recommendKit(data, { standouts: false });
export const drive: Omit<Drive, "choose"> = { data, kit, league, leagueSeed: 2026, standouts: true };
export const match = matchFor(drive, 3);

const means = leagueMeans(game.engine.distributions);
/** Every rating and skill of every player exactly the league's mean at his position. */
export function average(pool: TeamPool): TeamPool {
  const level = <T extends object>(position: Player["position"], r: T): T => Object.fromEntries(Object.keys(r).map((k) => [k, means[position]![k]!])) as T;
  return { ...pool, players: pool.players.map((p) => ({ ...p, ratings: level(p.position, p.ratings), skills: level(p.position, p.skills) })) };
}

export interface Ask {
  readonly playCalling?: number;
  readonly gameManagement?: number;
  readonly scouting?: number;
  readonly passLean?: Staff["offense"]["style"]["passLean"];
  readonly fourthDown?: Staff["offense"]["style"]["fourthDown"];
  readonly tempo?: Staff["offense"]["style"]["tempo"];
  readonly blitzLean?: Staff["defense"]["style"]["blitzLean"];
}

/** The home side's staff with neutral styles and every rating 99, unless told otherwise. */
export function staff(o: Ask = {}): Staff {
  const s = match.sidelines.staffs.home;
  const ratings = { playCalling: o.playCalling ?? 99, scouting: o.scouting ?? 99, gameManagement: o.gameManagement ?? 99 };
  return {
    offense: { ...s.offense, ratings, style: { passLean: o.passLean ?? 0, fourthDown: o.fourthDown ?? 0, tempo: o.tempo ?? 0 } },
    defense: { ...s.defense, ratings, style: { blitzLean: o.blitzLean ?? 0 } },
  };
}

export type Kind = "offense" | "try" | "defense" | "continue";

/** The request and input for `state`, the home team answering. */
export function inputFor(state: GameState, kind: Kind, o: Ask = {}, pools?: { readonly mine: TeamPool; readonly theirs: TeamPool }): RecommendInput {
  const sit = state.phase === "kickoff" ? null : toSituation(state, rules);
  const body =
    kind === "offense" ? offenseRequest(state, rules, caller.catalog, sit!, "home", "normal", null, game.engine.special.fieldGoals.kickDepth)
    : kind === "try" ? tryRequest(state, rules, caller.catalog, "home", null)
    : kind === "defense" ? defenseRequest(state, rules, caller.catalog, "home", null, true)
    : continueRequest("home", { what: "theyKickOff", onside: false, safetyKick: false }, timeoutOption(state, rules, "home"));
  const { players } = match.sidelines;
  const side = (t: "home" | "away") => ({ pool: players[t], ...(players.cards === undefined ? {} : { cards: players.cards[t] }) });
  const away = match.sidelines.staffs.away;
  return {
    request: { ...body, seq: 1, state: requestState(state), events: [] } as DecisionRequest,
    situation: sit,
    view: sit === null ? null : coachView(state, rules, null),
    kick: state.phase === "scrimmage" ? null : kickView(state, rules),
    mine: { ...(pools === undefined ? side("home") : { pool: pools.mine }), staff: staff(o) },
    theirs: { ...(pools === undefined ? side("away") : { pool: pools.theirs }), styles: { offense: away.offense.style, defense: away.defense.style } },
    observed: [],
    gameSeed: 7,
    playCount: 40,
  };
}

/** A scrimmage or try state: `lead` is the home side's, the clock stopped. */
export function at(yardLine100: number, down: number, toGo: number, period = 1, clock = 600, lead = 0): GameState {
  return { ...scrimmageState(100 - yardLine100, down, toGo), period, clock, clockRunning: false, score: { home: 20 + lead, away: 20 } };
}
export function tryAt(period: number, clock: number, lead: number): GameState {
  return { ...scrimmageState(98, 0, 0), phase: "try", trySpots: { kick: 85, twoPoint: 98 }, period, clock, clockRunning: false, score: { home: 20 + lead, away: 20 } };
}

/** A copy of the data that lists every candidate. */
export function listAll(from: RecommendData = data): RecommendData {
  return { ...from, config: { ...from.config, listSize: 200, maxPerConcept: 200 } };
}

/** Every advised request with a snap to call, from seeded games that follow the advice. */
export function metInGames(games: number, from = 900): Asked[] {
  const out: Asked[] = [];
  for (let g = 0; g < games; g++) driveGame({ ...drive, choose: follow }, from + g, seatOf(g), (a) => { if (a.advice !== null && a.input !== null && a.request.kind !== "continue") out.push(a); });
  return out;
}
