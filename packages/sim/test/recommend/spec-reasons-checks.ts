// What CR4 asks of every reason: a template id and typed parts, never a sentence, with the headline's
// parts taken from one of the option's own factors. Used by spec-reasons.test.ts and the heavy sweep.

import { expect } from "vitest";
import type { DecisionRequest } from "../../../shared/src/types";
import { REASON_TEMPLATES, type ReasonsConfig, type ReasonText, type Recommendation } from "../../../shared/src/recommend";
import { renderReason } from "../../src/recommend/reasons";

const PART_TYPES = ["label", "player", "rating", "positions", "count", "about", "share", "gap", "clock", "margin"];
const SENTENCE = /[.!?]\s*$|\{/;

function checkText(t: ReasonText, reasons: ReasonsConfig): void {
  expect(Object.keys(REASON_TEMPLATES)).toContain(t.template);
  const placeholders = [...reasons.templates[t.template].matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!);
  for (const name of placeholders) expect(t.parts, `${t.template} {${name}}`).toHaveProperty(name);
  for (const [name, part] of Object.entries(t.parts)) {
    expect(REASON_TEMPLATES[t.template] as readonly string[], `${t.template} given ${name}`).toContain(name);
    expect(PART_TYPES).toContain(part.type);
    if (part.type === "label") expect(part.label, `${t.template} ${name} is a finished sentence`).not.toMatch(SENTENCE);
  }
  expect(renderReason(t, reasons)).not.toMatch(/[{}]|undefined|NaN|Infinity|\[object/);
}

export function checkReasons(_request: DecisionRequest, advice: Recommendation, reasons: ReasonsConfig): number {
  let checked = 0;
  for (const o of [...advice.plays, ...(advice.decision?.options ?? [])]) {
    expect(typeof o.reason).toBe("object");
    checkText(o.reason, reasons);
    const factor = o.factors.find((f) => f.id === o.reason.factor);
    if (factor === undefined) {
      // Only the situation may speak without being in the list: it adds nothing to the most common call.
      expect(o.reason.factor).toBe("situation");
      expect(o.factors.every((f) => f.contribution <= 0)).toBe(true);
    } else {
      expect({ template: o.reason.template, parts: o.reason.parts }).toStrictEqual({ template: factor.template, parts: factor.parts });
    }
    for (const f of o.factors) checkText(f, reasons);
    checked += 1 + o.factors.length;
  }
  if (advice.clock !== null) {
    checkText(advice.clock, reasons);
    checked++;
  }
  return checked;
}
