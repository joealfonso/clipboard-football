// M3 recommendations, A5 and A6: style tilts on the real caller's shares.

import { describe, expect, it } from "vitest";
import { STYLE_STEPS } from "../../../shared/src/coach";
import type { Situation } from "../../../shared/src/situation";
import { defenseShares, type DefenseShares } from "../../src/caller/defense";
import { offenseShares, PASS_PLAYS, RUN_PLAYS, type OffenseLeaf, type OffenseShares } from "../../src/caller/offense";
import { tiltDefenseShares, tiltOffenseShares } from "../../src/coach/style";
import { caller, config, situations, trySituation } from "./support";

const early = [1, 2, 3].flatMap(situations);
const fourth = situations(4);
const all = [...early, ...fourth, trySituation];
const neutral = { passLean: 0, fourthDown: 0 };

const sum = (xs: readonly { p: number }[]): number => xs.reduce((a, x) => a + x.p, 0);
const play = (l: OffenseLeaf): string => l.twoPointPlay ?? l.call;
const isPass = (l: OffenseLeaf): boolean => (PASS_PLAYS as readonly string[]).includes(play(l));
const isRun = (l: OffenseLeaf): boolean => (RUN_PLAYS as readonly string[]).includes(play(l));
const passShare = (s: OffenseShares): number => sum(s.leaves.filter(isPass));
const goShare = (s: OffenseShares): number => sum(s.leaves.filter((l) => isPass(l) || isRun(l)));
const blitzShare = (s: DefenseShares): number => sum(s.presets.filter((x) => config.blitzPresets.includes(x.call)));
const others = (s: OffenseShares): OffenseLeaf[] => s.leaves.filter((l) => !isPass(l) && !isRun(l));
const off = (at: Situation, style: Partial<typeof neutral>, c = config): OffenseShares => tiltOffenseShares(offenseShares(at, caller), { ...neutral, ...style }, at, c);
const def = (at: Situation, blitzLean: number, c = config): DefenseShares => tiltDefenseShares(defenseShares(at, caller), { blitzLean }, c);

describe("A5: shares in, shares out", () => {
  it("a neutral style returns the same numbers, with a centering offset set too", () => {
    const centered = { ...config, centering: { passLean: 0.05, fourthDown: -0.1, blitzLean: 0.1 } };
    for (const at of all) {
      for (const c of [config, centered]) {
        expect(off(at, {}, c)).toEqual(offenseShares(at, caller));
        expect(def(at, 0, c)).toEqual(defenseShares(at, caller));
      }
    }
  });

  it("every style sums to 1 within 1e-9, keeps the call order and leaves a zero share at 0", () => {
    let zeros = 0;
    for (const at of all) {
      // The masks give real zeros: no field goal out of range, no spike with the clock stopped.
      const base = offenseShares(at, caller, { clockStopped: true });
      const baseDef = defenseShares(at, caller);
      for (const a of STYLE_STEPS) {
        for (const b of STYLE_STEPS) {
          const t = tiltOffenseShares(base, { passLean: a, fourthDown: b }, at, config);
          expect(Math.abs(sum(t.leaves) - 1)).toBeLessThanOrEqual(1e-9);
          expect(t.leaves.map((l) => [l.call, l.twoPointPlay])).toEqual(base.leaves.map((l) => [l.call, l.twoPointPlay]));
          base.leaves.forEach((l, i) => {
            if (l.p !== 0) return;
            zeros++;
            expect(t.leaves[i]?.p).toBe(0);
          });
        }
        const d = tiltDefenseShares(baseDef, { blitzLean: a }, config);
        expect(Math.abs(sum(d.presets) - 1)).toBeLessThanOrEqual(1e-9);
        baseDef.presets.forEach((x, i) => {
          if (x.p === 0) expect(d.presets[i]?.p).toBe(0);
        });
      }
    }
    expect(zeros).toBeGreaterThan(0);
  });

  it("does not change the shares it was given", () => {
    const at = fourth[0] as Situation;
    const base = offenseShares(at, caller);
    const copy = structuredClone(base);
    tiltOffenseShares(base, { passLean: 2, fourthDown: -2 }, at, config);
    expect(base).toEqual(copy);
  });

  it("with no share on one side of an axis, nothing moves", () => {
    const only: OffenseShares = { leaves: [{ call: "insideRun", p: 0.25 }, { call: "shortPass", p: 0 }, { call: "kneel", p: 0.75 }], trace: {} };
    expect(tiltOffenseShares(only, { passLean: 2, fourthDown: 2 }, { phase: "scrimmage", down: 4 }, config)).toEqual(only);
  });

  it("moves the odds by the data's log odds per step, plus centering", () => {
    const at = early[0] as Situation;
    const odds = (s: OffenseShares): number => Math.log(passShare(s) / sum(s.leaves.filter(isRun)));
    expect(odds(off(at, { passLean: 2 })) - odds(offenseShares(at, caller))).toBeCloseTo(0.2, 10);
    const c = { ...config, centering: { ...config.centering, passLean: -0.03 } };
    expect(odds(off(at, { passLean: -1 }, c)) - odds(offenseShares(at, caller))).toBeCloseTo(-0.13, 10);
  });
});

/**
 * The axis share under each step from -2 to +2: strictly rising when both sides of the axis have
 * share in the fitted cell, the same number throughout when one side has none (a zero share stays
 * 0, A5). Returns whether this situation was a strict one.
 */
function rises(shares: readonly number[], bothSides: boolean): boolean {
  for (let i = 1; i < shares.length; i++) {
    if (bothSides) expect(shares[i]).toBeGreaterThan(shares[i - 1] as number);
    else expect(shares[i]).toBe(shares[0]);
  }
  return bothSides;
}

describe("A6: each axis moves its own shares, the right way", () => {
  it("passLean: pass share rises with every step, and kicks, spikes and kneels keep their exact shares on downs 1 to 3", () => {
    let strict = 0;
    for (const at of all) {
      const base = offenseShares(at, caller);
      const shares = STYLE_STEPS.map((passLean) => off(at, { passLean }));
      const both = passShare(base) > 0 && base.leaves.some((l) => isRun(l) && l.p > 0);
      if (rises(shares.map(passShare), both) && at.phase === "scrimmage" && at.down <= 3) strict++;
      for (const s of shares) expect(others(s)).toEqual(others(base));
    }
    expect(early.length).toBeGreaterThanOrEqual(50);
    expect(strict).toBe(early.length);
  });

  it("passLean keeps the mix inside the runs and inside the passes", () => {
    const at = early[0] as Situation;
    const base = offenseShares(at, caller);
    const t = off(at, { passLean: 2 });
    for (const inGroup of [isPass, isRun]) {
      const b = base.leaves.filter(inGroup);
      t.leaves.filter(inGroup).forEach((l, i, g) => expect(l.p / sum(g)).toBeCloseTo((b[i]?.p as number) / sum(b), 12));
    }
  });

  it("fourthDown: go share rises with every step on 4th down, spike and kneel keep their exact shares", () => {
    const more = [...fourth, ...fourth.map((s) => ({ ...s, yardsToGo: 4 }))];
    let strict = 0;
    for (const at of more) {
      const base = offenseShares(at, caller);
      const clock = (s: OffenseShares): OffenseLeaf[] => s.leaves.filter((l) => l.call === "spike" || l.call === "kneel");
      const shares = STYLE_STEPS.map((fourthDown) => off(at, { fourthDown }));
      const kicks = base.leaves.some((l) => (l.call === "punt" || l.call === "fieldGoal") && l.p > 0);
      if (rises(shares.map(goShare), kicks && goShare(base) > 0)) strict++;
      for (const s of shares) expect(clock(s)).toEqual(clock(base));
    }
    expect(strict).toBeGreaterThanOrEqual(50);
  });

  it("fourthDown changes nothing on downs 1 to 3 or on a try", () => {
    for (const at of [...early, trySituation]) for (const fourthDown of STYLE_STEPS) expect(off(at, { fourthDown })).toEqual(offenseShares(at, caller));
  });

  it("blitzLean: blitz share rises with every step, and the other presets keep their mix", () => {
    for (const at of early) {
      const base = defenseShares(at, caller);
      const shares = STYLE_STEPS.map((b) => def(at, b));
      for (let i = 1; i < shares.length; i++) expect(blitzShare(shares[i] as DefenseShares)).toBeGreaterThan(blitzShare(shares[i - 1] as DefenseShares));
      const rest = (s: DefenseShares): number[] => s.presets.filter((x) => !config.blitzPresets.includes(x.call)).map((x) => x.p / (1 - blitzShare(s)));
      for (const s of shares) rest(s).forEach((p, i) => expect(p).toBeCloseTo(rest(base)[i] as number, 12));
    }
  });
});

describe("partial strength (lead, 2026-12-25): strength scales the whole shift, centering included", () => {
  const STRENGTHS = [0.25, 0.5, 1];
  const at = situations(1)[4] as Situation;
  const at4 = fourth[0] as Situation;
  const baseOff = offenseShares(at, caller);
  const base4 = offenseShares(at4, caller);
  const baseDef = defenseShares(at, caller);
  const axes: [string, (step: number, strength: number, c: typeof config) => number][] = [
    ["passLean", (step, k, c) => passShare(tiltOffenseShares(baseOff, { passLean: step, fourthDown: 0 }, at, c, k))],
    ["fourthDown", (step, k, c) => goShare(tiltOffenseShares(base4, { passLean: 0, fourthDown: step }, at4, c, k))],
    ["blitzLean", (step, k, c) => blitzShare(tiltDefenseShares(baseDef, { blitzLean: step }, c, k))],
  ];

  it.each(axes)("%s: with centering against or with the lean, it moves the step's way and grows with strength", (axis, share) => {
    for (const sign of [-1, 1]) {
      const c = { ...config, centering: { ...config.centering, [axis]: sign * 0.09 } };
      const neutralShare = share(0, 1, c);
      for (const step of [-2, -1, 1, 2]) {
        const moved = [0, ...STRENGTHS].map((k) => Math.sign(step) * (share(step, k, c) - neutralShare));
        expect(Math.abs(moved[0] as number)).toBe(0);
        for (let i = 1; i < moved.length; i++) expect(moved[i], `step ${step}, centering ${sign * 0.09}, strength ${STRENGTHS[i - 1]}`).toBeGreaterThan(moved[i - 1] as number);
      }
    }
  });

  it("strength 0 returns the input exactly, and strength 1 is the default", () => {
    const c = { ...config, centering: { passLean: -0.03, fourthDown: 0.1, blitzLean: 0.05 } };
    for (const s of all) {
      const o = offenseShares(s, caller);
      const d = defenseShares(s, caller);
      for (const step of STYLE_STEPS) {
        const style = { passLean: step, fourthDown: step };
        expect(tiltOffenseShares(o, style, s, c, 0)).toEqual(o);
        expect(tiltDefenseShares(d, { blitzLean: step }, c, 0)).toEqual(d);
        expect(tiltOffenseShares(o, style, s, c, 1)).toEqual(tiltOffenseShares(o, style, s, c));
        expect(tiltDefenseShares(d, { blitzLean: step }, c, 1)).toEqual(tiltDefenseShares(d, { blitzLean: step }, c));
      }
    }
  });

  it.each([-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY])("strength %s throws a RangeError, for a neutral style too", (k) => {
    for (const step of [0, 1]) {
      expect(() => tiltOffenseShares(baseOff, { passLean: step, fourthDown: 0 }, at, config, k)).toThrow(RangeError);
      expect(() => tiltDefenseShares(baseDef, { blitzLean: step }, config, k)).toThrow(RangeError);
    }
  });

  it.each([-3, 3, 0.5, Number.NaN])("style step %s throws a RangeError on every axis, on any down", (step) => {
    expect(() => tiltOffenseShares(baseOff, { passLean: step, fourthDown: 0 }, at, config)).toThrow(RangeError);
    expect(() => tiltOffenseShares(baseOff, { passLean: 0, fourthDown: step }, at, config)).toThrow(RangeError);
    expect(() => tiltDefenseShares(baseDef, { blitzLean: step }, config)).toThrow(RangeError);
  });
});
