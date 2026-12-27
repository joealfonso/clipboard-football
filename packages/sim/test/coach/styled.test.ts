// Milestone H (docs/specs/m3-recommendations.md): the styled coach. H1, and the tilt's centering.

import { describe, expect, it } from "vitest";
import type { Situation } from "../../../shared/src/types";
import { STYLE_STEPS, TILTED_AXES, type OffenseStyle, type StaffConfig, type StyleStep } from "../../../shared/src/recommend";
import { loadGameData } from "../../../../scripts/game/data";
import { loadStaffConfig } from "../../../../scripts/recommend/data";
import { defenseShares } from "../../src/caller/defense";
import { FORMATION_PLAYS, offenseShares, PASS_PLAYS } from "../../src/caller/offense";
import { staffFor } from "../../src/coach/staff";
import { styledCoach, styledCoaches, withStyles } from "../../src/coach/styled";
import { blitzPresets, styleShift, tiltDefenseShares, tiltOffenseShares } from "../../src/coach/style";
import type { CoachPolicies } from "../../src/loop/coach";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { playGame, prepareGame, type GameRecord } from "../../src/loop/play";
import { coachMasks } from "../../src/recommend/clock";
import { Rng } from "../../src/rng";

const LEAGUE = 2026;
const game = loadGameData();
const file = loadStaffConfig();
/** A centering that isn't 0, so these tests don't depend on what the script last wrote. */
const staff: StaffConfig = { ...withStyles(file, true), centering: { passLean: 0.01, fourthDown: -0.04, blitzLean: -0.03 } };
const kit = prepareGame(game);
const average = averageCoachFor(game);
const { teams } = leagueFromSeed(game, LEAGUE);
const caller = game.engine.caller;

const styles = (passLean: StyleStep, fourthDown: StyleStep, blitzLean: StyleStep, tempo: StyleStep = 0) => ({ offense: { style: { passLean, fourthDown, tempo } }, defense: { style: { blitzLean } } });
const play = (seed: number, coachFor: (t: { readonly name: string }) => CoachPolicies): GameRecord => playGame(setupGame(teams, LEAGUE, seed, coachFor), kit, Rng.fromSeed(seed));

/** The generator with its draws counted, and the last draw kept. */
function counted(seed: number): { readonly rng: Rng; draws: number } {
  const rng = Rng.fromSeed(seed);
  const out = { rng, draws: 0 };
  const next = rng.nextUint32.bind(rng);
  rng.nextUint32 = () => {
    out.draws++;
    return next();
  };
  return out;
}

interface Snap {
  readonly view: Situation;
  readonly clockRunning: boolean;
}
const snaps: Snap[] = [];
/** The average coach, noting every view an offense is asked to call from. */
const noting: CoachPolicies = { ...average, offenseCall: (view, rng, clock) => (snaps.push({ view: { ...view }, clockRunning: clock?.clockRunning ?? true }), average.offenseCall(view, rng, clock)) };
for (const seed of [901, 902, 903]) play(seed, () => noting);

describe("H1: with nothing to tilt, the average coach's games to the byte", () => {
  it("over 200 seeds, with every style at 0 and with styles off", () => {
    const zero = styledCoach(average, styles(0, 0, 0, 2), { game, staff });
    const off = styledCoaches({ game, staff: withStyles(staff, false) }, LEAGUE, average);
    expect(zero).not.toBe(average);
    for (let seed = 1; seed <= 200; seed++) {
      const want = JSON.stringify(play(seed, () => average));
      expect(JSON.stringify(play(seed, () => zero)) === want, `seed ${seed}, styles at 0`).toBe(true);
      expect(JSON.stringify(play(seed, off)) === want, `seed ${seed}, styles off`).toBe(true);
    }
  }, 180_000);

  it("the shipped file is off", () => {
    expect(file.enabled).toBe(false);
    expect(styledCoaches({ game, staff: file }, LEAGUE, average)({ name: teams[0]!.name })).toBe(average);
  });

  it("with styles on, games differ and play to the end", () => {
    const on = styledCoaches({ game, staff }, LEAGUE, average);
    const seeds = Array.from({ length: 10 }, (_, i) => 1 + i);
    expect(seeds.filter((s) => JSON.stringify(play(s, on)) !== JSON.stringify(play(s, () => average))).length).toBeGreaterThan(5);
    for (const s of seeds) expect(play(s, on).final.phase).toBe("final");
  });
});

describe("the styled coach's draws", () => {
  const extreme = [styles(2, 2, 2), styles(-2, -2, -2), styles(1, -1, 1), styles(0, 0, 0)];

  it("are the average coach's in number: one for a preset, a kick or a clock call, two for a run or pass", () => {
    expect(snaps.length).toBeGreaterThan(300);
    for (const coach of [average, ...extreme.map((s) => styledCoach(average, s, { game, staff }))]) {
      for (const [i, { view, clockRunning }] of snaps.entries()) {
        const o = counted(i);
        const call = coach.offenseCall(view, o.rng, { clockRunning });
        expect(o.draws).toBe(FORMATION_PLAYS.includes(call.twoPointPlay ?? call.call) ? 2 : 1);
        const d = counted(i);
        coach.defenseCall(view, d.rng);
        expect(d.draws).toBe(1);
      }
    }
  });

  it("land where the tilted shares say", () => {
    for (const s of extreme) {
      const coach = styledCoach(average, s, { game, staff });
      for (const [i, { view, clockRunning }] of snaps.entries()) {
        const u = Rng.fromSeed(i).nextFloat();
        const at = (items: readonly { readonly call: string; readonly twoPointPlay?: string; readonly p: number }[]): string => {
          let left = u * items.reduce((a, x) => a + x.p, 0);
          const hit = items.find((x) => x.p > 0 && (left -= x.p) < 0);
          return hit?.twoPointPlay ?? hit?.call ?? "";
        };
        const leaves = tiltOffenseShares(offenseShares(view, caller, coachMasks({ game }, clockRunning)).leaves, s.offense.style, view, staff);
        const call = coach.offenseCall(view, Rng.fromSeed(i), { clockRunning });
        expect(call.twoPointPlay ?? call.call).toBe(at(leaves));
        expect(coach.defenseCall(view, Rng.fromSeed(i))).toBe(at(tiltDefenseShares(defenseShares(view, caller).presets, s.defense.style, blitzPresets(caller.config), staff)));
      }
    }
  });

  it("change nothing but the two calls", () => {
    const coach = styledCoach(average, styles(2, 2, 2, 2), { game, staff });
    expect(Object.keys(coach)).toEqual(Object.keys(average));
    for (const k of Object.keys(average) as (keyof CoachPolicies)[]) if (k !== "offenseCall" && k !== "defenseCall") expect(coach[k], k).toBe(average[k]);
  });

  it("keep the late try chart and the masks: a call with share 0 stays there", () => {
    const tries = snaps.filter((x) => x.view.phase === "try");
    // Two scores the chart decides, late in the game: 2 behind goes for two, 1 behind kicks or goes as the chart says.
    const late = [-2, -1, 1, 5].flatMap((scoreDiff) => tries.slice(0, 1).map(({ view }): Situation => ({ ...view, quarter: 4, secondsLeftInGame: 60, secondsLeftInHalf: 60, scoreDiff })));
    expect(late.length).toBe(4);
    const all: OffenseStyle[] = [styles(2, 2, 2).offense.style, styles(-2, -2, -2).offense.style];
    let charted = 0;
    for (const view of [...late, ...snaps.map((x) => x.view)]) {
      const shares = offenseShares(view, caller, coachMasks({ game }, false)).leaves;
      if (view.phase === "try" && shares[0]!.p % 1 === 0) charted++;
      for (const style of all) {
        const tilted = tiltOffenseShares(shares, style, view, staff);
        tilted.forEach((l, i) => shares[i]!.p === 0 && expect(l.p).toBe(0));
        if (view.phase === "try") expect(tilted[0]!.p).toBe(shares[0]!.p);
      }
    }
    expect(charted).toBeGreaterThan(0);
  });

  it("each team gets its own coordinators' styles", () => {
    const passes: ReadonlySet<string> = new Set(PASS_PLAYS);
    const view = snaps.find((x) => x.view.phase === "scrimmage" && x.view.down === 1)!.view;
    const of = styledCoaches({ game, staff }, LEAGUE, average);
    const rate = (c: CoachPolicies): number => Array.from({ length: 4000 }, (_, i) => c.offenseCall(view, Rng.fromSeed(i))).filter((c) => passes.has(c.call)).length / 4000;
    const lean = new Map(teams.map((t) => [staffFor(LEAGUE, t.name, { staff, ratings: game.engine.ratings, names: game.engine.names }).offense.style.passLean, t]));
    const rates = STYLE_STEPS.map((s) => rate(of(lean.get(s)!)));
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rates[4]! - rates[0]!).toBeGreaterThan(0.04);
  });
});

describe("centering", () => {
  it("leaves the neutral step alone and scales with strength, so no style points the other way", () => {
    // The largest shift the schema takes, on both sides.
    for (const sign of [1, -1]) {
      const centering = { passLean: sign * 0.0999, fourthDown: sign * 0.2499, blitzLean: sign * 0.1999 };
      for (const axis of TILTED_AXES) {
        for (const strength of [0, 0.25, 0.5, 1]) {
          expect(styleShift(axis, 0, { ...staff, centering }, strength)).toBe(0);
          for (const step of [-2, -1, 1, 2] as const) {
            const whole = styleShift(axis, step, { ...staff, centering });
            const part = styleShift(axis, step, { ...staff, centering }, strength);
            expect(part).toBeCloseTo(strength * whole, 12);
            expect(Math.sign(whole)).toBe(Math.sign(step));
          }
        }
      }
    }
  });

  it("without a centering a step is the tilt alone", () => {
    const { centering: _none, ...bare } = staff;
    void _none;
    expect(styleShift("fourthDown", -2, bare)).toBe(-0.5);
  });
});
