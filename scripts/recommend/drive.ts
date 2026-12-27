// Plays seeded games with one human seat through the session API and asks the recommender before every
// answer. Used by the check script and the tests (docs/specs/m3-recommendations.md D1, D12).
// The coaches here have no clock sense (docs/MODEL.md "Clock sense layer"), unlike the app's: the
// committed results of milestones G and H were scored without it.

import type { GameData } from "../../packages/shared/src/game";
import type { Recommendation, RecommendData, Staff } from "../../packages/shared/src/recommend";
import type { DecisionRequest } from "../../packages/shared/src/types";
import type { Team } from "../../packages/sim/src/game/types";
import { averageCoachFor, leagueFromSeed, setupGame, type LeagueTeam } from "../../packages/sim/src/loop/league";
import { gamePlayers, prepareGame, type GameKit, type GameSetup } from "../../packages/sim/src/loop/play";
import { answerSession, startSession, type Session } from "../../packages/sim/src/loop/session";
import { staffFor } from "../../packages/sim/src/coach/staff";
import { styledCoaches } from "../../packages/sim/src/coach/styled";
import { recommend, type RecommendInput, type RecommendKit } from "../../packages/sim/src/recommend/recommend";
import { recommendInput, type Sidelines } from "../../packages/sim/src/recommend/session";
import { advised, knownTempo } from "./bots";

export interface Asked {
  readonly seed: number;
  readonly session: Session;
  readonly request: DecisionRequest;
  readonly input: RecommendInput | null;
  readonly advice: Recommendation | null;
  readonly ms: number;
}

export interface Drive {
  readonly data: RecommendData;
  readonly kit: RecommendKit;
  readonly league: readonly LeagueTeam[];
  readonly leagueSeed: number;
  readonly standouts: boolean;
  /** Close calls, reviews and challenges, as the playable game has them. Off unless asked for. */
  readonly closeCalls?: boolean;
  /** Tempo draws come from a stream of their own, so a bot can know its run-off (bots.ts knownTempo). Off unless asked for. */
  readonly knownTempo?: boolean;
  /** The answer to give. */
  readonly choose: (asked: Asked) => readonly string[];
  readonly staffOf?: (team: LeagueTeam) => Staff;
}

/** The first legal answer to a request the recommender says nothing about: no timeout, no challenge. */
export function plainAnswer(request: DecisionRequest): readonly string[] {
  if (request.kind === "challenge" || request.kind === "penalty" || request.kind === "runoff") {
    const last = request.screens[0]?.options.filter((o) => o.legal && o.id !== "timeout").at(-1);
    if (last !== undefined) return [last.id];
  }
  const path: string[] = [];
  let screen = request.screens[0];
  while (screen !== undefined) {
    const o = screen.options.find((x) => x.legal && x.id !== "timeout");
    if (o === undefined) throw new RangeError(`nothing legal on ${screen.id}`);
    path.push(o.id);
    screen = request.screens.find((s) => s.id === o.opens);
  }
  return path;
}

/** Does what the coordinator says. */
export const follow = ({ request, advice }: Asked): readonly string[] => advised(advice) ?? plainAnswer(request);

export interface Match {
  readonly setup: GameSetup;
  readonly game: GameKit;
  readonly sidelines: Sidelines;
}

export function matchFor(d: Pick<Drive, "data" | "league" | "leagueSeed" | "standouts" | "closeCalls" | "knownTempo" | "staffOf">, seed: number): Match {
  const { game } = d.data;
  const average = averageCoachFor(game);
  // The average coach for everyone unless staff.enabled says styles are on.
  const setup = setupGame(d.league, d.leagueSeed, seed, styledCoaches(d.data, d.leagueSeed, d.knownTempo === true ? knownTempo(average, seed) : average));
  const staff = d.staffOf ?? ((t: LeagueTeam) => staffFor(d.leagueSeed, t.name, { staff: d.data.staff, ratings: game.engine.ratings, names: game.engine.names }));
  const of = (name: string): Staff => staff(d.league.find((t) => t.name === name) as LeagueTeam);
  return { setup, game: prepareGame(game, { standouts: d.standouts, closeCalls: d.closeCalls === true }), sidelines: { players: gamePlayers(setup, game), staffs: { home: of(setup.home.name), away: of(setup.away.name) } } };
}

/** One game with `human` answering. `see` gets every request with the advice for it. Throws on a rejected answer. */
export function driveGame(d: Drive, seed: number, human: Team, see: (asked: Asked) => void): Session {
  const { setup, game, sidelines } = matchFor(d, seed);
  let session = startSession(setup, game, human);
  while (session.request !== null) {
    const { request } = session;
    const from = performance.now();
    const input = recommendInput(request, session.run, sidelines, d.data);
    const advice = input === null ? null : recommend(d.kit, input);
    const asked: Asked = { seed, session, request, input, advice, ms: performance.now() - from };
    see(asked);
    const path = d.choose(asked);
    const next = answerSession(session, setup, game, { seq: request.seq, path });
    if (!next.ok) throw new Error(`seed ${seed} request ${request.seq}: ${path.join(" > ")} was refused: ${next.error.message}`);
    session = next.session;
  }
  return session;
}

export function seatOf(i: number): Team {
  return i % 2 === 0 ? "home" : "away";
}

export function driveKit(game: GameData, leagueSeed: number): readonly LeagueTeam[] {
  return leagueFromSeed(game, leagueSeed).teams;
}
