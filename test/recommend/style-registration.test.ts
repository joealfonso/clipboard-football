// Milestone H's pre-registered seeds are used by nothing else (docs/specs/m3-recommendations.md).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseStyleCentering, parseStyleCheck } from "../../packages/shared/src/recommend-schema";
import { PROOF } from "../../scripts/recommend/check";
import { loadRecommendCheck, loadStaffConfig, loadStyleCheck } from "../../scripts/recommend/data";

const LEAGUES = 10;
const h = loadStyleCheck();
const g = loadRecommendCheck();
type Span = readonly [string, number, number];
const span = (name: string, first: number, count: number): Span => [name, first, first + count - 1];
const mine: Span[] = [
  span("centering fit", h.centering.fitSeed, LEAGUES * h.centering.gamesPerLeague),
  span("centering check", h.centering.checkSeed, LEAGUES * h.centering.gamesPerLeague),
  ...Object.entries(h.visible.axes).map(([id, a]) => span(`visible ${id}`, a.firstSeed, h.visible.games)),
  ...Object.entries(h.belief.axes).map(([id, a]) => span(`belief ${id}`, a.firstSeed, h.belief.games)),
  span("paired", h.pairedGames.firstSeed, h.pairedGames.games),
  span("ratings", h.ratingArms.firstSeed, h.ratingArms.games),
];
const others: Span[] = [
  span("probes and step 5 checks", 1, 10_000),
  span("G2", g.pairedGames.firstSeed, g.pairedGames.games),
  span("G4", g.ratingArms.firstSeed, g.ratingArms.games),
  span("G7", g.perf.firstSeed, g.perf.requests),
  span("review games of milestone G", 6_010_000, 10_000),
  span("proof", PROOF.firstSeed, PROOF.games),
  span("value parity", g.valueParity.seed, 1),
  span("kick parity", g.kickParity.seed, 1),
];

describe("the pre-registered seeds of milestone H", () => {
  it("overlap neither each other nor anything already used", () => {
    const sorted = [...mine, ...others].sort((a, b) => a[1] - b[1]);
    for (const [i, [name, first]] of sorted.entries()) {
      const before = sorted[i - 1];
      if (before !== undefined) expect(first, `${name} against ${before[0]}`).toBeGreaterThan(before[2]);
    }
  });

  it("are not the calibration slices'", () => {
    const slices = ["data/game/calibration.insample.json", "data/game/calibration.json"].flatMap((f) => (JSON.parse(readFileSync(f, "utf8")) as { slice: { seed: number }[] }).slice.map((x) => x.seed));
    expect(slices.length).toBeGreaterThan(1000);
    expect(slices.filter((s) => mine.some(([, a, b]) => s >= a && s <= b))).toEqual([]);
  });

  it("H7 plays as many games as milestone G", () => {
    expect([h.pairedGames.games, h.ratingArms.games]).toEqual([g.pairedGames.games, g.ratingArms.games]);
  });
});

describe("the schemas", () => {
  const raw = (f: string): Record<string, unknown> => JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>;

  it("refuse an unknown field and a gated rating that isn't measured", () => {
    const file = raw("data/recommend/style-check.json");
    expect(() => parseStyleCheck({ ...file, more: 1 })).toThrow();
    expect(() => parseStyleCheck({ ...file, belief: { ...(file["belief"] as object), gated: 66 } })).toThrow("gated");
  });

  it("refuse a centering that could turn a style around", () => {
    const staff = loadStaffConfig();
    const file = { ...raw("data/coach/centering.json"), centering: { passLean: 0, fourthDown: 0, blitzLean: 0 } };
    expect(() => parseStyleCentering(file, staff)).not.toThrow();
    for (const [id, x] of [["passLean", 0.1], ["fourthDown", -0.25], ["blitzLean", 0.2]] as const) {
      expect(() => parseStyleCentering({ ...file, centering: { ...file.centering, [id]: x } }, staff)).toThrow(id);
    }
  });
});
