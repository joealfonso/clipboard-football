// Live play spike, milestone 4: a runner does not turn back on a way he ran within his braking time,
// by his own steps or a bump; only a cut turns him sooner (docs/DECISIONS.md, "Milestone 4: a runner
// does not turn back on his way"). It is what took F4's sharp turns to zero.

import { describe, expect, it } from "vitest";
import { inspectPlay } from "../../src/live/fun";
import { createWorld, runLiveInsideRun, type Intent, type LiveData, type LiveFormation, type LiveInput } from "../../src/live/index";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { Rng } from "../../src/rng";
import { fixedInput, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const base: LiveInput = { ...fixedInput(0, 840000), yardLine100: 50, down: 1, distance: 10, formation: "underCenter", preset: "nickelCover3" };
const NOTHING: Intent = { move: { x: 0, y: 0 }, action: null, target: null };
const facing = (mirrorShare: 0 | 1): LiveData => ({ ...data, insideRun: { ...data.insideRun, handoff: { ...data.insideRun.handoff, mirrorShare } } });

/** Asked at tick `t` after he starts running, in a frame where the called side is to the right. */
type Orders = (t: number) => { readonly x: number; readonly y: number; readonly cut?: boolean };
interface Ran {
  readonly w: World;
  /** His velocity each tick, the called side to the right. */
  readonly v: readonly (readonly [number, number])[];
  /** His braking time from top speed, in ticks. */
  readonly brake: number;
}

/** The back has the ball with everyone else far away, and runs to orders for `ticks`. `bump` runs before a tick is stepped. */
function solo(orders: Orders, ticks: number, d: LiveData = facing(0), bump?: (w: World, t: number) => void): Ran {
  const w = createWorld(base, Rng.fromSeed(base.seed), d);
  const put = (i: number, x: number, y: number): void => {
    w.x[i] = w.hand * x;
    w.y[i] = y;
    w.vx[i] = w.vy[i] = w.speed[i] = 0;
  };
  let spot = 0;
  for (let i = 0; i < w.n; i++) if (i !== w.qb && i !== w.rb) put(i, (spot % 2 === 0 ? 1 : -1) * (6 + 1.8 * Math.floor(spot / 2)), 25 + (spot++ % 3));
  const still = (): Intent[] => w.ids.map(() => NOTHING);
  while (w.handoffTick === null) {
    put(w.qb, 0, -4);
    if (w.tick + 1 < w.handoff.tick) put(w.rb, 0, -8);
    else put(w.rb, 0.7, -4);
    step(w, still());
  }
  put(w.qb, -15, -12);
  for (let t = 0; t < 3; t++) step(w, still());
  put(w.rb, 0, -4);
  const v: [number, number][] = [];
  for (let t = 0; t < ticks; t++) {
    bump?.(w, t);
    const o = orders(t);
    const intents = still();
    intents[w.rb] = { move: { x: w.hand * o.x, y: o.y }, action: o.cut === true ? "cut" : null, target: null };
    step(w, intents);
    v.push([w.hand * (w.vx[w.rb] as number), w.vy[w.rb] as number]);
  }
  expect([w.over, w.carrier]).toEqual([false, w.rb]);
  return { w, v, brake: Math.floor((w.top[w.rb] as number) / (w.decelStep[w.rb] as number) + 0.5) };
}

/** The ticks on which he goes back on a way he ran, at a step from rest or more, inside the braking time. */
function wentBack({ w, v, brake }: Ran): number[] {
  const step1 = w.accelStep[w.rb] as number;
  return v.flatMap(([x, y], t) => (v.slice(Math.max(0, t - brake), t).some(([rx, ry]) => Math.hypot(rx, ry) >= step1 && x * rx + y * ry < -1e-9) ? [t] : []));
}
const TURN = 20;
/** Ticks after TURN until he is moving left. */
const leftAfter = (r: Ran): number => r.v.findIndex(([x], t) => t >= TURN && x < -0.01) - TURN;

describe("a runner does not turn back on his way inside his braking time", () => {
  const reverse: Orders = (t) => ({ x: t < TURN ? 1 : -1, y: 0 });

  it("told to run right back, he goes back only once the braking time is over, and then he does", () => {
    const r = solo(reverse, 60);
    expect(r.v[TURN - 1]?.[0]).toBeGreaterThan(6);
    expect(r.brake).toBeGreaterThan(3);
    expect(wentBack(r)).toEqual([]);
    expect(leftAfter(r)).toBeGreaterThanOrEqual(r.brake);
    // Not frozen: he is running the other way soon after.
    expect(leftAfter(r)).toBeLessThan(2 * r.brake + 5);
    expect(r.v.at(-1)?.[0]).toBeLessThan(-6);
  });

  it("told to turn back every few ticks, he still never does inside it, and never stands still for a second", () => {
    for (const every of [2, 3, 5, 8]) {
      const r = solo((t) => ({ x: Math.floor(t / every) % 2 === 0 ? 1 : -1, y: 0.2 }), 100);
      expect(wentBack(r), `every ${every} ticks`).toEqual([]);
      let slow = 0;
      for (const [x, y] of r.v.slice(5)) {
        slow = Math.hypot(x, y) < 0.5 ? slow + 1 : 0;
        expect(slow, `every ${every} ticks`).toBeLessThan(20);
      }
    }
  });

  it("bumped back by men running into him, he does not go back on his way either", () => {
    // 300 crowds of three, each thrown at him from the front for five ticks; he only ever asks to go on.
    const bad: string[] = [];
    let stopped = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rng = Rng.fromSeed(seed);
      const r = solo(() => ({ x: 1, y: 0 }), TURN + 8, facing(0), (w, t) => {
        if (t < TURN || t > TURN + 4) return;
        const men = w.position.flatMap((p, i) => (p === "DL" || p === "LB" ? [i] : [])).slice(0, 3);
        for (const j of men) {
          w.x[j] = (w.x[w.rb] as number) + w.hand * rng.nextFloat() * 0.8;
          w.y[j] = (w.y[w.rb] as number) + (rng.nextFloat() - 0.5) * 1.6;
          w.vx[j] = -w.hand * 7;
          w.vy[j] = 0;
          w.speed[j] = 7;
          w.hx[j] = -w.hand;
          w.hy[j] = 0;
        }
      });
      if (wentBack(r).length > 0) bad.push(`crowd ${seed}`);
      if (r.v.slice(TURN).some(([x]) => x < 2)) stopped++;
    }
    expect(stopped).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it("a cut turns him: he is back on his way sooner than the braking time lets a turn", () => {
    const cut = solo((t) => ({ ...reverse(t), cut: t === TURN }), 60);
    expect(leftAfter(cut)).toBeGreaterThan(0);
    expect(leftAfter(cut)).toBeLessThan(cut.brake);
    expect(leftAfter(cut)).toBeLessThan(leftAfter(solo(reverse, 60)));
  });

  it("a run called to the left does the same, mirrored", () => {
    for (const orders of [reverse, (t: number) => ({ x: t % 14 < 7 ? 1 : -1, y: t % 9 < 5 ? 0.5 : -0.5, cut: t % 31 === 30 })]) {
      const [a, b] = [solo(orders, 60, facing(0)), solo(orders, 60, facing(1))];
      expect([a.w.hand, b.w.hand]).toEqual([-b.w.hand, -a.w.hand]);
      expect(b.v.map(([x, y]) => [x + 0, y + 0])).toEqual(a.v.map(([x, y]) => [x + 0, y + 0]));
    }
  });
});

describe("F4's sharp turns", () => {
  // The fun check's mixed set (scripts/live/fun.ts, case E): play k has seed 5,000,000 + k.
  const mixed = (k: number): LiveInput => {
    const rng = Rng.fromSeed(77 + k);
    const distance = k % 4 === 3 ? 4 : 1 + Math.floor(rng.nextFloat() * 10);
    const off = Math.floor(rng.nextFloat() * 24);
    const def = Math.floor(rng.nextFloat() * 24);
    const formation = (["shotgun", "underCenter", "pistol", "heavy"] as const)[Math.floor(k / 4) % 4] as LiveFormation;
    const preset = PRESETS[Math.floor(k / 16) % PRESETS.length] as string;
    return { seed: 5_000_000 + k, yardLine100: [75, 50, 12, 4][k % 4] as number, down: 1 + (k % 3), distance, formation, preset, offense: team(9100 + off), defense: team(9100 + (def === off ? (def + 1) % 24 : def)) };
  };

  it.each([4556, 5021, 69950])("play %i of the fun check's mixed set, which turned sharply three times, turns at most twice", (k) => {
    const input = mixed(k);
    const run = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
    expect(inspectPlay(run, input, Rng.fromSeed(input.seed), data).turns).toBeLessThanOrEqual(2);
  });
});
