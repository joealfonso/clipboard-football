// The two bots of the recommender's check (docs/specs/m3-recommendations.md, milestone G). Each answers
// for one team. The average bot does what the average coach would: calls sampled from the fitted caller,
// and the coach's own rules for timeouts, penalties and challenges. The recommendation bot does what the
// coordinator says, and leaves the rest to the average bot. Neither reads the game's generator.

import type { Recommendation } from "../../packages/shared/src/recommend";
import type { CoachView, DecisionRequest } from "../../packages/shared/src/types";
import { PASS_PLAYS, RUN_PLAYS, type OffenseCall } from "../../packages/sim/src/caller/offense";
import { idKey, stream } from "../../packages/sim/src/franchise/streams";
import type { PenaltyOption } from "../../packages/sim/src/game/enforce";
import { applyPlay, runPreSnap } from "../../packages/sim/src/game/machine";
import { toSituation } from "../../packages/sim/src/game/situation";
import type { GameState } from "../../packages/sim/src/game/types";
import { stateValue, type CoachPolicies } from "../../packages/sim/src/loop/coach";
import type { GameKit, GameSetup } from "../../packages/sim/src/loop/play";
import { checkPath, type Session } from "../../packages/sim/src/loop/session";
import { coachView, kickView } from "../../packages/sim/src/loop/views";
import { stateAsked } from "../../packages/sim/src/recommend/session";
import type { Rng } from "../../packages/sim/src/rng";

/** The bots' own streams ("bots" and "tmpo" in ASCII), far above the franchise's ids like the coordinators' one. */
const BOT_STREAM = 0x626f7473;
const TEMPO_STREAM = 0x746d706f;

export const BOTS = ["average", "recommendation"] as const;
export type Bot = (typeof BOTS)[number];

/** What the average bot answers from: the game so far and the setup its coach comes from. */
export interface Table {
  readonly session: Session;
  readonly setup: GameSetup;
  readonly game: GameKit;
}

/**
 * The coach with his tempo drawn from a stream of the game's seed and the view, not the game's generator.
 * The shares are his own. The loop draws a team's run-off after its call, so a bot that wants to know how
 * long it will let the clock run can ask first and the loop then gets the same number.
 */
export function knownTempo(coach: CoachPolicies, gameSeed: number): CoachPolicies {
  return { ...coach, tempo: (view) => coach.tempo(view, stream(gameSeed, TEMPO_STREAM, idKey(JSON.stringify(view)))) };
}

type Ask<K extends DecisionRequest["kind"]> = Extract<DecisionRequest, { kind: K }>;

const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);

const playPath = (play: string, formation: string | undefined): string[] => {
  const kind = RUNS.has(play) ? "run" : PASSES.has(play) ? "pass" : null;
  if (kind === null || formation === undefined) throw new RangeError(`${play} is not a run or a pass in a formation`);
  return ["formation", formation, kind, play];
};

function offensePath(c: OffenseCall): string[] {
  switch (c.call) {
    case "spike":
    case "kneel":
      return ["clock", c.call];
    case "punt":
    case "fieldGoal":
      return ["kick", c.call];
    case "extraPoint":
      return ["extraPoint"];
    case "goForTwo":
      return ["goForTwo", ...playPath(c.twoPointPlay ?? "", c.formation)];
    default:
      return playPath(c.call, c.formation);
  }
}

function presetPath(request: DecisionRequest, preset: string): string[] {
  const opener = request.screens[0]?.options.find((o) => request.screens.find((s) => s.id === o.opens)?.options.some((x) => x.id === preset));
  if (opener === undefined) throw new RangeError(`no screen offers ${preset}`);
  return [opener.id, preset];
}

/** How long the offense lets a running clock go before this snap. */
const letsRun = (coach: CoachPolicies, view: CoachView, rng: Rng): number => Math.min(coach.tempo(view, rng), view.playClock);

/**
 * The state the offense will snap in. The loop's coach calls the play once the clock has run, and a human
 * is asked before it, so the bot looks ahead. The period can end first, and then the call may not be used.
 */
function atTheSnap({ session, setup, game }: Table, state: GameState, rng: Rng): GameState {
  const { rules } = game.data.engine;
  if (!state.clockRunning) return state;
  const seconds = letsRun(setup[state.possession].coach, coachView(state, rules, session.run?.lastSnap ?? null), rng);
  const after = seconds === 0 ? state : runPreSnap(state, rules, seconds);
  return after.phase === "scrimmage" ? after : state;
}

/**
 * Whether the average coach takes a timeout on this request. The game loop asks its coaches once in a
 * dead ball, before the run-off (loop/play.ts), so this draws on the team's first request of the dead
 * ball only. A defense asked before the offense calls is asked where the coach is. One asked once the
 * offense has lined up missed that moment, so it decides from what the coach saw then: the clock before
 * the run-off, unless the offense's own timeout came in between.
 */
function takesTimeout({ session, setup, game }: Table, request: DecisionRequest, state: GameState, rng: Rng): boolean {
  if (session.run === null || session.pending.length > 0 || request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) !== true) return false;
  const { coach } = setup[request.team];
  const rules = game.data.engine.rules;
  const mine = state.possession === request.team;
  if (state.phase !== "scrimmage") {
    const role = state.phase === "kickoff" ? (mine ? "kickKicker" : "kickReceiver") : mine ? "tryOffense" : "tryDefense";
    return coach.specialTimeout(role, state.timeouts[request.team], state.timeoutsThisDeadBall[request.team], rng, kickView(state, rules));
  }
  const ranOff = request.events.some((e) => e.t === "runoff") && !request.events.some((e) => e.t === "timeout");
  const view = coachView(!mine && ranOff ? session.run.state : state, rules, session.run.lastSnap);
  if (coach.timeout(view, mine ? "offense" : "defense", rng)) return true;
  // An AI offense stops the clock rather than let its run-off end the game. A human one gets no such help.
  return mine && view.clockRunning && coach.clockOut?.(view) === true && letsRun(coach, view, rng) >= state.clock;
}

function challenges({ setup, game }: Table, request: Ask<"challenge">, state: GameState): boolean {
  const { closeCalls, rules } = game.data.engine;
  const { closeCall } = request.play.detail as unknown as { readonly closeCall: { readonly alternative: Ask<"challenge">["play"] } };
  const value = (play: Ask<"challenge">["play"]): number => stateValue(applyPlay(state, rules, play), request.team, game.data.tables, game.data.config.dimensions);
  const view = {
    kind: request.closeCall.kind,
    question: request.closeCall.question,
    reversalRate: (closeCalls.kinds[request.closeCall.kind]?.reversalPer10000 ?? 0) / 10_000,
    valueSwing: value(closeCall.alternative) - value(request.play),
    timeoutsLeft: request.timeoutsLeft,
    challengesLeft: request.challengesLeft,
  };
  return setup[request.team].coach.challenge?.(view) === true;
}

function penaltyPath({ setup }: Table, request: Ask<"penalty">): string[] {
  const outcomes = request.outcomes.map((o) => {
    const [kind, foul] = o.option.split(":");
    return { option: (kind === "accept" ? { kind, foul: Number(foul) } : { kind }) as PenaltyOption, after: o.after };
  });
  const picked = setup[request.team].coach.penalty(outcomes, request.team);
  return [request.outcomes[outcomes.findIndex((o) => o.option === picked)]?.option ?? "decline"];
}

/** The average coach's answer to the pending request, drawn from a stream of the game's seed and the request's number. */
export function averageAnswer(table: Table, request: DecisionRequest): readonly string[] {
  const { session, setup, game } = table;
  // A coach's defaults, as the loop sets them when no human is asked.
  if (request.kind === "toss") return ["defer"];
  if (request.kind === "overtimeToss") return ["receive"];
  if (session.run === null || request.state === null) return ["continue"];
  const { coach } = setup[request.team];
  const rules = game.data.engine.rules;
  const state = stateAsked(session.run.state, request.state);
  const rng = stream(setup.seed, BOT_STREAM, request.seq);
  switch (request.kind) {
    case "penalty":
      return penaltyPath(table, request);
    case "challenge":
      return [challenges(table, request, state) ? "throwFlag" : "letStand"];
    case "runoff": {
      const legal = request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
      return [legal && coach.runoffTimeout(coachView(state, rules, session.run.lastSnap)) ? "timeout" : "runoff"];
    }
    case "continue":
    case "kickoff":
    case "try":
    case "offenseCall":
    case "defenseCall":
      break;
  }
  if (takesTimeout(table, request, state, rng)) return ["timeout"];
  switch (request.kind) {
    case "continue":
      return ["continue"];
    case "kickoff": {
      const onside = request.screens[0]?.options.some((o) => o.id === "onsideKick" && o.legal) === true;
      return [onside && coach.onside(kickView(state, rules), rng) ? "onsideKick" : "kickoff"];
    }
    case "defenseCall":
      return presetPath(request, coach.defenseCall(toSituation(state, rules), rng));
    case "try":
      return offensePath(coach.offenseCall(toSituation(state, rules), rng));
    case "offenseCall": {
      const call = (s: GameState): string[] => offensePath(coach.offenseCall(toSituation(s, rules), rng, { clockRunning: s.clockRunning }));
      const path = call(atTheSnap(table, state, rng));
      // A kick can become legal while the clock runs. The request takes only what is legal now.
      return checkPath(request, path) === null ? path : call(state);
    }
  }
}

/** What the coordinator says to do: the clock first, then the decision, then the play. Null when there is nothing. */
export function advised(advice: Recommendation | null): readonly string[] | null {
  return advice?.clock?.path ?? advice?.decision?.options[0]?.path ?? advice?.plays[0]?.path ?? null;
}

/**
 * The top recommendation, or the average bot's answer where the coordinator has nothing to say. When he
 * speaks on a dead ball that is not a play call and advises nothing, the bot goes on: no advice to stop
 * the clock is advice not to.
 */
export function recommendationAnswer(table: Table, request: DecisionRequest, advice: Recommendation | null): readonly string[] {
  return advised(advice) ?? (advice !== null && request.kind === "continue" ? ["continue"] : averageAnswer(table, request));
}
