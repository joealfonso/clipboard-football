// Engineer's smoke tests for M3 recommendations milestone A: coordinators and style tilts.

import { describe, expect, it } from "vitest";
import type { Situation } from "../../../shared/src/types";
import { COORDINATOR_RATINGS } from "../../../shared/src/recommend";
import type { OffenseStyle } from "../../../shared/src/recommend";
import { staffConfigSchema } from "../../../shared/src/recommend-schema";
import { loadGameData } from "../../../../scripts/game/data";
import { loadStaffData, readRecommendJson } from "../../../../scripts/recommend/data";
import { defenseShares } from "../../src/caller/defense";
import { offenseShares, type OffenseLeaf } from "../../src/caller/offense";
import { staffFor } from "../../src/coach/staff";
import { blitzPresets, tiltDefenseShares, tiltOffenseShares } from "../../src/coach/style";

const game = loadGameData();
const data = loadStaffData(game);
const caller = game.engine.caller;
const teams = game.teamNames.teams.map((t) => `${t.place} ${t.nickname}`);
const situation = (over: Partial<Situation> = {}): Situation => ({
  phase: "scrimmage", down: 1, yardsToGo: 10, yardLine100: 60, scoreDiff: 0, quarter: 2, secondsLeftInHalf: 900, secondsLeftInGame: 2700,
  offenseTimeouts: 3, defenseTimeouts: 3, clockRunning: 1, otBothPossessed: 0, ...over,
});
const neutral: OffenseStyle = { passLean: 0, fourthDown: 0, tempo: 0 };
const sum = (xs: readonly { p: number }[]): number => xs.reduce((a, x) => a + x.p, 0);

describe("staff.json", () => {
  it("ships with styles off and rejects bad steps, axes and weights", () => {
    expect(data.staff.enabled).toBe(false);
    const raw = readRecommendJson("staff") as Record<string, unknown>;
    const axes = Object.fromEntries(Object.entries(raw["axes"] as Record<string, unknown>).filter(([k]) => k !== "blitzLean"));
    for (const bad of [{ steps: [-2, -1, 0, 1, 3] }, { axes }, { stepWeights: [0.1, 0.2, 0.3, 0.2, 0.1] }, { stepWeights: [0.2, 0.1, 0.4, 0.2, 0.1] }]) {
      expect(staffConfigSchema.safeParse({ ...raw, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("staffFor", () => {
  it("gives the same staff for the same inputs, and another for another team or seed", () => {
    const a = staffFor(2026, "Austin Armadillos", data);
    expect(staffFor(2026, "Austin Armadillos", data)).toEqual(a);
    expect(staffFor(2027, "Austin Armadillos", data)).not.toEqual(a);
    expect(staffFor(2026, "Boise Badgers", data)).not.toEqual(a);
  });

  it("is centered: over 20,000 staffs each axis averages near 0 and each rating's median is the curve's", () => {
    const staffs = Array.from({ length: 20_000 }, (_x, i) => staffFor(Math.floor(i / teams.length), teams[i % teams.length] as string, data));
    const mean = (f: (i: number) => number): number => staffs.reduce((a, _s, i) => a + f(i), 0) / staffs.length;
    for (const axis of ["passLean", "fourthDown", "tempo"] as const) expect(Math.abs(mean((i) => staffs[i]!.offense.style[axis])), axis).toBeLessThan(0.05);
    expect(Math.abs(mean((i) => staffs[i]!.defense.style.blitzLean))).toBeLessThan(0.05);
    for (const side of ["offense", "defense"] as const) {
      for (const r of COORDINATOR_RATINGS) {
        const xs = staffs.map((s) => s[side].ratings[r]).sort((x, y) => x - y);
        expect(Math.abs((xs[xs.length / 2] as number) - 65), `${side} ${r}`).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe("style tilts", () => {
  const of = (leaves: readonly OffenseLeaf[], calls: readonly string[]): number => sum(leaves.filter((l) => calls.includes(l.call)));
  const RUN = ["insideRun", "outsideRun", "qbSneak"];
  const OTHER = ["punt", "fieldGoal", "spike", "kneel"];

  it("a neutral style returns the shares themselves", () => {
    const s = situation({ down: 4, yardsToGo: 2 });
    const { leaves } = offenseShares(s, caller);
    expect(tiltOffenseShares(leaves, neutral, s, data.staff)).toBe(leaves);
    const { presets } = defenseShares(s, caller);
    expect(tiltDefenseShares(presets, { blitzLean: 0 }, blitzPresets(caller.config), data.staff)).toBe(presets);
  });

  it("each axis moves its own calls the right way and nothing else", () => {
    for (const down of [1, 2, 3, 4]) {
      for (const yardsToGo of [1, 5, 10]) {
        const s = situation({ down, yardsToGo, yardLine100: 45 });
        const { leaves } = offenseShares(s, caller);
        const lean = (passLean: -2 | 0 | 2): readonly OffenseLeaf[] => tiltOffenseShares(leaves, { ...neutral, passLean }, s, data.staff);
        expect(of(lean(2), RUN)).toBeLessThan(of(lean(0), RUN));
        expect(of(lean(0), RUN)).toBeLessThan(of(lean(-2), RUN));
        for (const c of OTHER) expect(of(lean(2), [c])).toBe(of(leaves, [c]));
        expect(sum(lean(2))).toBeCloseTo(1, 9);
        const bold = tiltOffenseShares(leaves, { ...neutral, fourthDown: 2 }, s, data.staff);
        if (down < 4) expect(bold).toBe(leaves);
        else expect(of(bold, ["punt", "fieldGoal"])).toBeLessThan(of(leaves, ["punt", "fieldGoal"]));
        const blitz = blitzPresets(caller.config);
        expect([...blitz].sort()).toEqual(["dimeCover0Blitz", "nickelCover1Blitz"]);
        const { presets } = defenseShares(s, caller);
        const hot = tiltDefenseShares(presets, { blitzLean: 2 }, blitz, data.staff);
        expect(sum(hot)).toBeCloseTo(1, 9);
        expect(sum(hot.filter((x) => blitz.has(x.call)))).toBeGreaterThan(sum(presets.filter((x) => blitz.has(x.call))));
      }
    }
  });
});
