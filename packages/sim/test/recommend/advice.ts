// What must hold for any advice met in a game (D1, D2, D6, E1, E7). Used by the quick test and the heavy one.

import { expect } from "vitest";
import type { Asked } from "../../../../scripts/recommend/drive";
import type { DecisionOption, PlayOption, RecommendData } from "../../../shared/src/recommend";
import type { DecisionRequest } from "../../../shared/src/types";
import { binSituation } from "../../src/caller/bins";
import { maskedCalls } from "../../src/caller/offense";
import { checkPath } from "../../src/loop/session";
import { defenseAnswer, offenseAnswer } from "../../src/loop/requests";
import { coachMasks, timeoutLegal } from "../../src/recommend/clock";
import { kickLegal } from "../../src/recommend/decide";
import { renderReason } from "../../src/recommend/reasons";

const clean = /[{}]|undefined|NaN|Infinity/;

/** One ranked list: order, paths, scores and reasons. */
function checkList(options: readonly (PlayOption | DecisionOption)[], request: DecisionRequest, data: RecommendData): void {
  options.forEach((o, i) => {
    for (const x of [o.score, o.share, ...o.factors.map((f) => f.contribution)]) expect(Number.isFinite(x)).toBe(true);
    if (i > 0) expect(o.score).toBeLessThanOrEqual(options[i - 1]!.score);
    expect(checkPath(request, o.path)).toBeNull();
    if (o.call.side === "defense") expect(defenseAnswer(o.path, null)).toEqual({ preset: o.call.call });
    else expect(offenseAnswer(o.path, null)).toEqual({ call: Object.fromEntries(Object.entries(o.call).filter(([k]) => k !== "side")) });
    const best = [...o.factors].sort((a, b) => b.contribution - a.contribution)[0];
    expect(o.reason.factor).toBe(best === undefined || best.contribution <= 0 ? "situation" : best.id);
    expect(renderReason(o.reason, data.reasons)).not.toMatch(clean);
    for (const f of o.factors) {
      expect(f.contribution).not.toBe(0);
      expect(renderReason(f, data.reasons)).not.toMatch(clean);
    }
  });
}

export function checkAdvice({ request, input, advice }: Asked, data: RecommendData): void {
  if (advice === null) return;
  const { plays, decision, clock } = advice;
  const { config } = data;
  const caller = data.game.engine.caller;
  if (request.kind !== "continue") expect(plays.length).toBeGreaterThan(0);
  expect(plays.length).toBeLessThanOrEqual(config.listSize);
  checkList(plays, request, data);
  const concepts = new Map<string, number>();
  for (const o of plays) {
    const concept = o.call.side === "offense" ? (o.call.twoPointPlay ?? o.call.call) : o.call.call;
    concepts.set(concept, (concepts.get(concept) ?? 0) + 1);
    // The score is the sum of its factors.
    expect(o.factors.reduce((a, f) => a + f.contribution, 0)).toBeCloseTo(o.score, 9);
  }
  expect(Math.max(0, ...concepts.values())).toBeLessThanOrEqual(config.maxPerConcept);

  expect(decision !== null).toBe(request.kind === "try" || kickLegal(request));
  if (decision !== null) {
    const ids = decision.options.map((o) => o.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(request.kind === "try" ? ["extraPoint", "goForTwo"] : ["go", "punt", "fieldGoal"]).toContain(id);
    checkList(decision.options, request, data);
    if (ids.includes("fieldGoal")) expect(maskedCalls(input!.situation!, coachMasks(data, true)).has("fieldGoal")).toBe(false);
    // What is left of the score after its factors is the points every option shares.
    const shared = decision.options.map((o) => o.score - o.factors.reduce((a, f) => a + f.contribution, 0));
    for (const x of shared) expect(x).toBeCloseTo(shared[0]!, 9);
  }
  const headline = decision?.options ?? plays;
  if (advice.closeCall) expect(headline[0]!.confidence).toBe(1);

  if (clock !== null) {
    expect(checkPath(request, clock.path)).toBeNull();
    expect(renderReason(clock, data.reasons)).not.toMatch(clean);
    const v = input!.view;
    if (clock.action === "kneel") {
      if (clock.rule === "kneelOut") expect(binSituation(input!.situation!, caller.config.dimensions)["kneelOut"]).toBe("K1");
      else expect(clock.rule === "kneelShare" && v!.quarter >= 3 && v!.scoreDiff > 0 && clock.share! >= config.clock.kneelShare).toBe(true);
      expect(maskedCalls(input!.situation!, coachMasks(data, v!.clockRunning)).has("kneel")).toBe(false);
    }
    if (clock.action === "spike") expect(v!.clockRunning && v!.down < 4).toBe(true);
    if (clock.action === "timeout") expect(timeoutLegal(request)).toBe(true);
  }
}
