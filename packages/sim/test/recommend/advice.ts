// What must hold for any advice met in a game (D1, D2, D6). Used by the quick test and the heavy one.

import { expect } from "vitest";
import type { Asked } from "../../../../scripts/recommend/drive";
import type { RecommendData } from "../../../shared/src/recommend";
import { checkPath } from "../../src/loop/session";
import { defenseAnswer, offenseAnswer } from "../../src/loop/requests";
import { renderReason } from "../../src/recommend/reasons";

export function checkAdvice({ request, advice }: Asked, data: RecommendData): void {
  if (advice === null) return;
  const { plays } = advice;
  const { config } = data;
  if (["offenseCall", "defenseCall", "try"].includes(request.kind)) expect(plays.length).toBeGreaterThan(0);
  expect(plays.length).toBeLessThanOrEqual(config.listSize);
  const concepts = new Map<string, number>();
  plays.forEach((o, i) => {
    if (i > 0) expect(o.score).toBeLessThanOrEqual(plays[i - 1]!.score);
    for (const x of [o.score, o.share, ...o.factors.map((f) => f.contribution)]) expect(Number.isFinite(x)).toBe(true);
    const concept = o.call.side === "offense" ? (o.call.twoPointPlay ?? o.call.call) : o.call.call;
    concepts.set(concept, (concepts.get(concept) ?? 0) + 1);
    expect(checkPath(request, o.path)).toBeNull();
    if (o.call.side === "defense") expect(defenseAnswer(o.path, null)).toEqual({ preset: o.call.call });
    else expect(offenseAnswer(o.path, null)).toEqual({ call: Object.fromEntries(Object.entries(o.call).filter(([k]) => k !== "side")) });
    // The score is the sum of its factors.
    expect(o.factors.reduce((a, f) => a + f.contribution, 0)).toBeCloseTo(o.score, 9);
    const best = [...o.factors].sort((a, b) => b.contribution - a.contribution)[0];
    expect(o.reason.factor).toBe(best === undefined || best.contribution <= 0 ? "situation" : best.id);
    expect(renderReason(o.reason, data.reasons)).not.toMatch(/[{}]|undefined|NaN/);
    for (const f of o.factors) {
      expect(f.contribution).not.toBe(0);
      expect(renderReason(f, data.reasons)).not.toMatch(/[{}]|undefined|NaN/);
    }
  });
  expect(Math.max(...concepts.values())).toBeLessThanOrEqual(config.maxPerConcept);
  if (advice.closeCall) expect(plays[0]!.confidence).toBe(1);
}
