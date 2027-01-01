// AI draft tuning, milestone 3 (docs/specs/m4-ai-draft-tuning.md): a style may carry its own
// evaluation range and its own slotNeed list per position. B15's new fixtures, and the fallback: a
// style whose overrides equal the global numbers drafts exactly as the same style without them.

import { describe, expect, it } from "vitest";
import type { DraftAiConfig, FranchiseData } from "../../../shared/src/franchise";
import { draftProfile, runDraft, setAutoDraft } from "../../src/franchise";
import { create, gameData, POSITIONS, rawFiles, shippedData, value, withAi } from "./spec-support";
import { parseFranchiseData } from "../../../shared/src/franchise-schema";

type Json = Record<string, unknown>;

describe("B15: a style's own evaluation range and slotNeed", () => {
  const parse = (edit: (ai: Json) => void): FranchiseData => {
    const raw = structuredClone(rawFiles());
    edit(raw.draftAi as Json);
    // M6 B: office.json lists every draft style, so the fixture's own style goes there too.
    ((raw.office as Json)["styles"] as Json)["own"] = {};
    return parseFranchiseData(raw, gameData());
  };
  const style = (ai: Json, own: Json): void => void ((ai["styles"] as Json)["own"] = { weight: 1, ...own });

  it("parses a style with a range at the cap and lists of the targets' length", () => {
    expect(() => parse((ai) => style(ai, { evaluation: { errorSdMin: 0, errorSdMax: 8 }, slotNeed: { QB: [9, 3, 1], RB: [9, 2, 1, 0] } }))).not.toThrow();
  });

  it.each<[string, Json, RegExp | null]>([
    ["a style range over 8", { evaluation: { errorSdMin: 0, errorSdMax: 8.01 } }, null],
    ["a style range under 0", { evaluation: { errorSdMin: -0.5, errorSdMax: 2 } }, null],
    ["a style min above its max", { evaluation: { errorSdMin: 3, errorSdMax: 2 } }, /styles\.own\.evaluation/],
    ["a style slotNeed that rises", { slotNeed: { QB: [5, 6, 1] } }, /styles\.own\.slotNeed\.QB rises/],
    ["a style slotNeed one short of the target", { slotNeed: { QB: [5, 4] } }, /styles\.own\.slotNeed\.QB has 2 slots, the target is 3/],
    ["a style slotNeed one past the target", { slotNeed: { QB: [5, 4, 3, 0] } }, /styles\.own\.slotNeed\.QB has 4 slots/],
    ["a style slotNeed for a position that does not exist", { slotNeed: { XX: [1] } }, null],
    ["a negative style slotNeed", { slotNeed: { QB: [5, 4, -1] } }, null],
  ])("refuses %s", (_n, own, message) => {
    const run = (): FranchiseData => parse((ai) => style(ai, own));
    if (message === null) expect(run).toThrow();
    else expect(run).toThrow(message);
  });
});

describe("a style's overrides fall back to the global numbers", () => {
  const data = shippedData();
  /** The shipped file with every style's overrides taken off. */
  const plain: DraftAiConfig = { ...data.draftAi, styles: Object.fromEntries(Object.entries(data.draftAi.styles).map(([name, style]) => [name, { ...style, evaluation: undefined, slotNeed: undefined }])) };
  /** The same file with every style carrying overrides equal to the global numbers. */
  const echoed: DraftAiConfig = { ...plain, styles: Object.fromEntries(Object.entries(plain.styles).map(([name, s]) => [name, { ...s, evaluation: { ...plain.evaluation }, slotNeed: Object.fromEntries(POSITIONS.map((p) => [p, [...plain.slotNeed[p]]])) }])) };

  it("profiles are the same draws", () => {
    for (const seed of [1, 2, 77]) for (let team = 0; team < 32; team++) expect(draftProfile(echoed, seed, team)).toEqual(draftProfile(plain, seed, team));
  });

  it("a full draft is pick for pick the same, on fixed seeds", () => {
    for (const seed of [3, 41]) {
      const draft = (ai: DraftAiConfig): readonly unknown[] => {
        const d = withAi(data, ai);
        return value(runDraft(value(setAutoDraft(create(d, seed), true)), d)).state.draft.picks;
      };
      expect(draft(echoed)).toEqual(draft(plain));
    }
  });

  it("a style's own range is the one its teams draw from, and a style without one keeps the global range", () => {
    const ai: DraftAiConfig = { ...plain, evaluation: { errorSdMin: 6, errorSdMax: 8 }, styles: { wide: { weight: 1 }, tight: { weight: 1, evaluation: { errorSdMin: 0, errorSdMax: 0.5 } } }, autoPick: { style: "wide", errorSd: 0 } };
    const ps = Array.from({ length: 640 }, (_, i) => draftProfile(ai, 1 + Math.floor(i / 32), i % 32));
    expect(ps.some((p) => p.style === "wide") && ps.some((p) => p.style === "tight")).toBe(true);
    for (const p of ps) {
      if (p.style === "tight") expect(p.errorSd >= 0 && p.errorSd <= 0.5).toBe(true);
      else expect(p.errorSd >= 6 && p.errorSd <= 8).toBe(true);
    }
  });
});
