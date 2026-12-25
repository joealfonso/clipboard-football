// M3 recommendations, A5 and A6 (docs/specs/m3-recommendations.md), written from the spec. Adds only
// what style.test.ts misses: zeros inside the two traded groups, a centering offset near its limit,
// the unmoved calls on downs 1 to 3 where they really have share, the mix inside go and inside
// kicks, the two offense axes together, and a generated staff's style fed straight in.

import { describe, expect, it } from "vitest";
import { STYLE_STEPS, type StyleStep } from "../../../shared/src/coach";
import type { Situation } from "../../../shared/src/situation";
import { defenseShares, type DefenseShares } from "../../src/caller/defense";
import { offenseShares, PASS_PLAYS, RUN_PLAYS, type OffenseLeaf, type OffenseShares } from "../../src/caller/offense";
import { staffFor } from "../../src/coach/staff";
import { tiltDefenseShares, tiltOffenseShares } from "../../src/coach/style";
import { caller, config, situations, staffData } from "./support";

const sum = (xs: readonly { p: number }[]): number => xs.reduce((a, x) => a + x.p, 0);
const isPass = (l: OffenseLeaf): boolean => (PASS_PLAYS as readonly string[]).includes(l.call);
const isRun = (l: OffenseLeaf): boolean => (RUN_PLAYS as readonly string[]).includes(l.call);
const isKick = (l: OffenseLeaf): boolean => l.call === "punt" || l.call === "fieldGoal";
const share = (s: OffenseShares, f: (l: OffenseLeaf) => boolean): number => sum(s.leaves.filter(f));
/** Each call's part of its group. */
const mix = (s: OffenseShares, f: (l: OffenseLeaf) => boolean): number[] => s.leaves.filter(f).map((l) => l.p / share(s, f));
const sameNumbers = (a: number[], b: number[]): void => a.forEach((x, i) => expect(x).toBeCloseTo(b[i] as number, 12));

const tilted = (at: Situation, passLean: number, fourthDown: number, c = config): OffenseShares =>
  tiltOffenseShares(offenseShares(at, caller), { passLean, fourthDown }, at, c);

/** Late-half states on downs 1 to 3, where spikes and kneels are real calls. */
const late: Situation[] = [1, 2, 3].flatMap((down) =>
  [-7, -2, 0, 3, 10].flatMap((scoreDiff) =>
    [8, 30, 60, 115].map((left): Situation => ({
      phase: "scrimmage", down, yardsToGo: 8, yardLine100: 30, scoreDiff, quarter: 4, secondsLeftInHalf: left, secondsLeftInGame: left,
      offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0,
    })),
  ),
);
const lowDowns = [...[1, 2, 3].flatMap(situations), ...late];
const fourth = situations(4);

describe("A5: a masked call stays masked and shares still sum to 1", () => {
  const synthetic: OffenseShares = {
    leaves: [
      { call: "insideRun", p: 0.2 }, { call: "outsideRun", p: 0 }, { call: "shortPass", p: 0.3 }, { call: "deepPass", p: 0 },
      { call: "punt", p: 0.4 }, { call: "fieldGoal", p: 0 }, { call: "spike", p: 0 }, { call: "kneel", p: 0.1 },
    ],
    trace: {},
  };

  it("zeros inside the runs, passes and kicks stay exactly 0 under every offense style", () => {
    for (const passLean of STYLE_STEPS) {
      for (const fourthDown of STYLE_STEPS) {
        const t = tiltOffenseShares(synthetic, { passLean, fourthDown }, { phase: "scrimmage", down: 4 }, config);
        expect(Math.abs(sum(t.leaves) - 1)).toBeLessThanOrEqual(1e-9);
        synthetic.leaves.forEach((l, i) => {
          if (l.p === 0) expect(t.leaves[i]?.p, l.call).toBe(0);
          else expect(t.leaves[i]?.p, l.call).toBeGreaterThan(0);
        });
      }
    }
  });

  it("zeros inside the blitzes and the rest stay exactly 0 under every defense style", () => {
    const presets = [config.blitzPresets[0] as string, config.blitzPresets[1] as string, "baseCover3", "prevent"].map((call, i) => ({ call, p: [0.25, 0, 0.75, 0][i] as number }));
    for (const blitzLean of STYLE_STEPS) {
      const t = tiltDefenseShares({ presets, trace: {} }, { blitzLean }, config);
      expect(Math.abs(sum(t.presets) - 1)).toBeLessThanOrEqual(1e-9);
      expect(t.presets[1]?.p).toBe(0);
      expect(t.presets[3]?.p).toBe(0);
    }
  });

  it("does not change the defense shares it was given", () => {
    const base = defenseShares(fourth[0] as Situation, caller);
    const copy = structuredClone(base);
    tiltDefenseShares(base, { blitzLean: 2 }, config);
    expect(base).toEqual(copy);
  });
});

describe("A6: with a centering offset near its limit, each axis still points the right way", () => {
  for (const sign of [-1, 1]) {
    it(`offset ${sign > 0 ? "+" : "-"}0.9 of a step`, () => {
      const t = config.tiltPerStep;
      const c = { ...config, centering: { passLean: 0.9 * sign * t.passLean, fourthDown: 0.9 * sign * t.fourthDown, blitzLean: 0.9 * sign * t.blitzLean } };
      const rising = (xs: number[]): void => xs.slice(1).forEach((x, i) => expect(x).toBeGreaterThan(xs[i] as number));
      const early = [1, 2, 3].flatMap(situations);
      expect(early.length).toBeGreaterThanOrEqual(50);
      for (const at of early) {
        rising(STYLE_STEPS.map((s) => share(tilted(at, s, 0, c), isPass)));
        rising(STYLE_STEPS.map((s) => sum(tiltDefenseShares(defenseShares(at, caller), { blitzLean: s }, c).presets.filter((x) => c.blitzPresets.includes(x.call)))));
      }
    });
  }
});

describe("A6: nothing outside the axis moves", () => {
  // The fitted caller gives punt no share on downs 1 to 3, so punt is checked on made-up shares.
  it.each([1, 2, 3])("made-up shares on down %i: punt, field goal, spike and kneel all have share and none moves", (down) => {
    const given: OffenseShares = {
      leaves: (["insideRun", "shortPass", "punt", "fieldGoal", "spike", "kneel"] as const).map((call, i) => ({ call, p: [0.3, 0.3, 0.1, 0.1, 0.1, 0.1][i] as number })),
      trace: {},
    };
    for (const passLean of STYLE_STEPS) {
      for (const fourthDown of STYLE_STEPS) {
        const t = tiltOffenseShares(given, { passLean, fourthDown }, { phase: "scrimmage", down }, config);
        expect(t.leaves.slice(2)).toEqual(given.leaves.slice(2));
        if (passLean !== 0) expect(Math.sign((t.leaves[1]?.p as number) - 0.3)).toBe(Math.sign(passLean));
      }
    }
  });

  it("field goal, spike and kneel keep their exact shares on downs 1 to 3 of the real caller, where each has some", () => {
    const seen = new Set<string>();
    for (const at of lowDowns) {
      const base = offenseShares(at, caller);
      for (const l of base.leaves) if (l.p > 0 && !isRun(l) && !isPass(l)) seen.add(l.call);
      for (const passLean of STYLE_STEPS) {
        for (const fourthDown of STYLE_STEPS) {
          const t = tilted(at, passLean, fourthDown);
          base.leaves.forEach((l, i) => {
            if (!isRun(l) && !isPass(l)) expect(t.leaves[i]?.p, l.call).toBe(l.p);
          });
        }
      }
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(["fieldGoal", "kneel", "spike"]));
  });

  it("on 4th down, fourthDown keeps the run and pass mix and the punt and field goal mix", () => {
    let both = 0;
    for (const at of fourth) {
      const base = offenseShares(at, caller);
      const go = (l: OffenseLeaf): boolean => isRun(l) || isPass(l);
      for (const step of [-2, 2] as StyleStep[]) {
        const t = tilted(at, 0, step);
        if (share(base, go) > 0) sameNumbers(mix(t, go), mix(base, go));
        if (share(base, isKick) > 0) {
          both++;
          sameNumbers(mix(t, isKick), mix(base, isKick));
        }
      }
    }
    expect(both).toBeGreaterThan(0);
  });

  it("on 4th down, the two axes don't move each other: passLean leaves go and kicks, fourthDown leaves run against pass", () => {
    let checked = 0;
    for (const at of fourth) {
      const base = offenseShares(at, caller);
      const run = share(base, isRun);
      const pass = share(base, isPass);
      if (run === 0 || pass === 0 || share(base, isKick) === 0) continue;
      checked++;
      for (const passLean of STYLE_STEPS) {
        const t = tilted(at, passLean, 0);
        expect(share(t, isRun) + share(t, isPass)).toBeCloseTo(run + pass, 12);
        base.leaves.forEach((l, i) => {
          if (isKick(l)) expect(t.leaves[i]?.p).toBe(l.p);
        });
        for (const fourthDown of STYLE_STEPS) {
          const u = tilted(at, passLean, fourthDown);
          expect(share(u, isPass) / share(u, isRun)).toBeCloseTo(share(t, isPass) / share(t, isRun), 10);
          if (fourthDown > 0) expect(share(u, isKick)).toBeLessThan(share(t, isKick));
          if (fourthDown < 0) expect(share(u, isKick)).toBeGreaterThan(share(t, isKick));
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("AI teams and coach styles: a generated staff's style is a tilt input", () => {
  it("each coordinator's style works on the caller's shares, and a balanced one changes nothing", () => {
    const at = [1, 2, 3].flatMap(situations)[0] as Situation;
    const off = offenseShares(at, caller);
    const def = defenseShares(at, caller);
    const blitz = (s: DefenseShares): number => sum(s.presets.filter((x) => config.blitzPresets.includes(x.call)));
    const seen = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const staff = staffFor(seed, "Style Check", staffData);
      const o = share(tiltOffenseShares(off, staff.offense.style, at, config), isPass);
      const d = blitz(tiltDefenseShares(def, staff.defense.style, config));
      const p = staff.offense.style.passLean;
      const b = staff.defense.style.blitzLean;
      if (p === 0) expect(o).toBe(share(off, isPass));
      else expect(Math.sign(o - share(off, isPass))).toBe(Math.sign(p));
      if (b === 0) expect(d).toBe(blitz(def));
      else expect(Math.sign(d - blitz(def))).toBe(Math.sign(b));
      seen.add(`${Math.sign(p)}`).add(`${Math.sign(b)}`);
    }
    expect(seen.size).toBe(3);
  });
});
