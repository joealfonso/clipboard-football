// Clock advice (M3 recommendations, milestone E). It comes from the average coach's own rules: the
// kneel-out test, the fitted kneel, spike and timeout shares, and the windows the tempo modes stand for. There
// is no value model of the clock. At most one thing is advised, and nothing when no rule fires.

import type { ClockAction, ClockAdvice, RecommendData, ReasonText } from "../../../shared/src/recommend";
import { CLOCK_RULES } from "../../../shared/src/recommend";
import type { CoachView, DecisionRequest, KickView, Situation } from "../../../shared/src/types";
import { binSituation } from "../caller/bins";
import { maskedCalls, offenseShares, type CallerMasks } from "../caller/offense";
import { specialTimeoutShare, timeoutShare } from "../loop/coach";

const KNEEL_OUT = "kneelOut";
const CAN_KNEEL_OUT = "K1";
const LAST_DOWN = 4;
const SECOND_HALF = 3;

/** What the average coach never calls (loop/coach.ts averageCoach). `clockRunning` is before this snap. */
export function coachMasks(data: Pick<RecommendData, "game">, clockRunning: boolean): CallerMasks {
  const { engine, config } = data.game;
  const m = config.clockRules?.callerMasks;
  return {
    fieldGoals: { ...engine.special.fieldGoals, endZoneYards: engine.rules.field.endZoneYards },
    ...(m?.spikeNeedsRunningClock === true && !clockRunning ? { clockStopped: true } : {}),
    ...(m?.earlyKneel === undefined ? {} : { earlyKneel: m.earlyKneel }),
    ...(m?.lateKneel === undefined ? {} : { lateKneel: m.lateKneel }),
  };
}

export interface ClockInput {
  readonly request: DecisionRequest;
  readonly situation: Situation | null;
  readonly view: CoachView | null;
  readonly kick: KickView | null;
  /** The offensive coordinator's tempo style. */
  readonly tempo: number;
  readonly data: RecommendData;
}

function advice(action: ClockAction, path: readonly string[], rule: ClockAdvice["rule"], text: ReasonText, share?: number): ClockAdvice {
  return { action, path, rule, label: CLOCK_RULES[rule], ...text, ...(share === undefined ? {} : { share }) };
}

const shareText = (template: "clock.kneelShare" | "clock.spike" | "clock.timeout", value: number): ReasonText => ({ template, parts: { share: { type: "share", value } } });
const timeText = (template: "clock.kneel" | "clock.hurryUp" | "clock.runClock", v: Situation): ReasonText => ({
  template,
  parts: { margin: { type: "margin", value: v.scoreDiff }, clock: { type: "clock", seconds: v.secondsLeftInGame } },
});

/** Whether this request takes a timeout now. */
export function timeoutLegal(request: DecisionRequest): boolean {
  return request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
}

/** How often the average coach takes a timeout here. */
function timeoutChance({ request, view, kick, data }: ClockInput): number {
  const { engine, tables, config } = data.game;
  const perDeadBall = engine.rules.timeouts.perTeamPerDeadBall;
  const offense = request.kind === "offenseCall" || request.kind === "try";
  if (view !== null && view.phase === "scrimmage") return timeoutShare(view, offense ? "offense" : "defense", tables, config.dimensions, perDeadBall).value;
  // Before a kickoff only the receiving team is asked here. The option is legal, so there is one left and none taken.
  const role = view === null ? "kickReceiver" : offense ? "tryOffense" : "tryDefense";
  return specialTimeoutShare(role, 1, 0, tables, perDeadBall, kick ?? undefined, config.dimensions);
}

/** The first rule that fires: kneel, spike, timeout, then tempo. */
export function clockAdvice(input: ClockInput): ClockAdvice | null {
  const { request, situation, view, tempo, data } = input;
  const { caller } = data.game.engine;
  const { clock } = data.config;
  const snapping = request.kind === "offenseCall" && situation !== null && view !== null;
  if (snapping) {
    const masks = coachMasks(data, view.clockRunning);
    if (binSituation(situation, caller.config.dimensions)[KNEEL_OUT] === CAN_KNEEL_OUT && !maskedCalls(situation, masks).has("kneel")) return advice("kneel", ["clock", "kneel"], "kneelOut", timeText("clock.kneel", situation));
    const { leaves } = offenseShares(situation, caller, masks);
    const shareOf = (call: string): number => leaves.find((l) => l.call === call)?.p ?? 0;
    // A masked kneel has share 0. The kneel-out test assumes a defense that uses every timeout, so real coaches kneel sooner.
    const kneel = shareOf("kneel");
    if (situation.quarter >= SECOND_HALF && situation.scoreDiff > 0 && kneel >= clock.kneelShare) return advice("kneel", ["clock", "kneel"], "kneelShare", shareText("clock.kneelShare", kneel), kneel);
    const spike = shareOf("spike");
    if (view.clockRunning && situation.down < LAST_DOWN && spike >= clock.spikeShare) return advice("spike", ["clock", "spike"], "spikeShare", shareText("clock.spike", spike), spike);
  }
  if (timeoutLegal(request)) {
    const share = timeoutChance(input);
    if (share >= clock.timeoutShare) return advice("timeout", ["timeout"], "timeoutShare", shareText("clock.timeout", share), share);
  }
  if (!snapping) return null;
  const { modes } = data.game.tempoModes;
  for (const [mode, sign] of [["hurryUp", 1], ["runClock", -1]] as const) {
    const m = modes[mode];
    const within = m.secondsLeftInGame * (1 + sign * clock.tempoWindowPerStep * tempo);
    if (situation.quarter < m.quarter || situation.secondsLeftInGame > within || Math.sign(situation.scoreDiff) !== Math.sign(m.scoreDiff)) continue;
    return request.tempo === mode ? null : advice(mode, ["clock", mode], "tempoWindow", timeText(`clock.${mode}`, situation));
  }
  return null;
}
