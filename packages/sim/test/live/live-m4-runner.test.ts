// Live play spike, milestone 4: the plays Joseph watched and flagged on 2026-12-27, a back who jogs
// sideways on a bounce, one stuck behind his own men, and a chaser who never arrives (docs/DECISIONS.md,
// "Milestone 4: the bounce, the pile and the chase"). Each test fails on the code before its fix.

import { describe, expect, it } from "vitest";
import { createWorld, runLiveInsideRun, type Intent, type LiveInput, type LiveRecord } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { createAi } from "../../src/live/ai";
import { sightOfWorld } from "../../src/live/sight";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const ir = data.insideRun;

/** Runs the play and hands `see` the world before and after each tick's step. Returns the yards gained. */
function watch(input: LiveInput, before: (w: World, t: LiveRecord["ticks"][number]) => void, after: (w: World) => void = () => undefined): number {
  const run = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  for (const t of (run.record as LiveRecord).ticks.slice(1)) {
    before(w, t);
    step(w, t.intents);
    after(w);
  }
  return run.yards;
}

const wrapped = (w: World): boolean => w.attached.includes(1);

describe("a back who bounces it outside", () => {
  it("does not slow down to press once he is outside the box, and still presses the hole inside it", () => {
    const bad: string[] = [];
    let wide = 0;
    let inside = 0;
    for (let k = 0; k < 1040; k++) {
      const input: LiveInput = { ...fixedInput(k, 870000), yardLine100: 50 };
      watch(input, (w, t) => {
        if (w.carrier !== w.rb || w.handoffTick === null || (w.y[w.rb] as number) >= ir.carrier.pressUntilY) return;
        const m = (t.intents[w.rb] as { move: { x: number; y: number } }).move;
        const effort = Math.hypot(m.x, m.y);
        if (Math.abs(w.x[w.rb] as number) >= ir.lanes.bounceX) {
          wide++;
          if (effort < 0.99) bad.push(`seed ${input.seed} tick ${w.tick}: effort ${effort.toFixed(2)}`);
        } else if (effort < 0.99) inside++;
      });
    }
    expect(wide).toBeGreaterThan(300);
    expect(inside).toBeGreaterThan(1000);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("seldom runs flat along the line for three quarters of a second, and still bounces it", () => {
    const plays = 5200;
    let flat = 0;
    let bounced = 0;
    for (let k = 0; k < plays; k++) {
      let run = 0;
      let most = 0;
      watch(fixedInput(k, 871000), () => undefined, (w) => {
        const i = w.rb;
        const v = w.speed[i] as number;
        const on = w.handoffTick !== null && w.tick > w.handoffTick && v > 1 && Math.abs(w.vy[i] as number) < 0.26 * v && Math.abs(w.y[i] as number) < 3 && !wrapped(w);
        run = on ? run + 1 : 0;
        most = Math.max(most, run);
        if (w.tickEvents.some((e) => e.type === "bounce")) bounced++;
      });
      if (most >= 15) flat++;
    }
    // Before the fix: 1.5% of plays.
    expect(flat / plays).toBeLessThan(0.0075);
    expect(bounced / plays).toBeGreaterThan(0.05);
  }, 60000);
});

describe("a back stopped behind his own men", () => {
  it("shoulders a teammate or a beaten man out of his way, and not a defender held in a block", () => {
    // One man stands squarely in front of him, everyone else is far away. How far does he get in 0.6 s?
    const gained = (kind: "teammate" | "beaten" | "held"): number => {
      const input: LiveInput = { ...fixedInput(0, 872000), yardLine100: 50 };
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      for (const t of (runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord).ticks.slice(1)) {
        if (w.handoffTick !== null && !w.exchanging) break;
        step(w, t.intents);
      }
      const intents: Intent[] = w.ids.map(() => ({ move: { x: 0, y: 0 }, action: null, target: null }));
      intents[w.rb] = { move: { x: 0, y: 1 }, action: null, target: null };
      const put = (i: number, x: number, y: number): void => {
        w.x[i] = x;
        w.y[i] = y;
      };
      for (let i = 0; i < w.n; i++) {
        w.engagedTo[i] = w.blockA[i] = w.blockB[i] = -1;
        w.vx[i] = w.vy[i] = w.speed[i] = 0;
        put(i, 15, -10 + 2 * i);
      }
      const own = w.slot.findIndex((s, i) => w.side[i] === "O" && s === "OL1");
      const def = w.slot.findIndex((s, i) => w.side[i] === "X" && s === "DL1");
      put(w.rb, 0, -3);
      put(kind === "teammate" ? own : def, 0, -2.45);
      if (kind === "beaten") {
        w.stunUntil[def] = w.tick + 12;
        w.beatenAt[def] = w.tick;
        w.beatenShare[def] = ir.tackle.missSpeedShare;
      }
      if (kind === "held") {
        put(own, 0.8, -2.45);
        w.blockA[def] = own;
        w.engagedTo[own] = def;
        w.axisX[def] = -1;
        w.axisY[def] = 0;
        w.lev[def] = 0;
        intents[own] = { move: { x: 0, y: 0 }, action: "engage", target: w.ids[def] as string };
      }
      for (let t = 0; t < 12; t++) step(w, intents);
      return (w.y[w.rb] as number) + 3;
    };
    // Before the fix: 0.51, 0.40 and 0.60 yards.
    expect(gained("teammate")).toBeGreaterThan(0.7);
    expect(gained("beaten")).toBeGreaterThan(1.5);
    expect(gained("held")).toBeLessThan(0.7);
  });

  it("seldom stands still for a quarter of a second", () => {
    const plays = 5200;
    let still = 0;
    for (let k = 0; k < plays; k++) {
      let run = 0;
      let most = 0;
      watch(fixedInput(k, 873000), () => undefined, (w) => {
        run = w.handoffTick !== null && w.tick > w.handoffTick && !w.over && (w.speed[w.rb] as number) < 0.5 ? run + 1 : 0;
        most = Math.max(most, run);
      });
      if (most >= 5) still++;
    }
    // Before the fix: 1.5% of plays.
    expect(still / plays).toBeLessThan(0.0075);
  }, 60000);
});

describe("a defender the runner has passed", () => {
  it("runs at the man, not along beside him", () => {
    const decide = createAi(data);
    const input: LiveInput = { ...fixedInput(0, 874000), yardLine100: 50 };
    for (const side of [-1, 1]) {
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      for (const t of (runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord).ticks.slice(1)) {
        if (w.handoffTick !== null && !w.exchanging) break;
        step(w, t.intents);
      }
      for (let i = 0; i < w.n; i++) {
        w.engagedTo[i] = w.blockA[i] = w.blockB[i] = -1;
        w.vx[i] = w.vy[i] = w.speed[i] = 0;
        w.x[i] = 20;
        w.y[i] = -20 + i;
      }
      const s = w.slot.indexOf("S1");
      const gap = (): number => Math.hypot((w.x[s] as number) - (w.x[w.rb] as number), (w.y[s] as number) - (w.y[w.rb] as number));
      // Both at full speed straight up the field, the safety off his hip.
      for (const [i, x, y] of [[w.rb, 0, 5], [s, 1.4 * side, 4.9]] as const) {
        w.x[i] = x;
        w.y[i] = y;
        w.hx[i] = 0;
        w.hy[i] = 1;
        w.vy[i] = w.speed[i] = (w.top[i] as number) * (i === w.rb ? ir.carrier.speedShare : 1);
      }
      const sight = sightOfWorld(w);
      const intents: Intent[] = w.ids.map(() => ({ move: { x: 0, y: 0 }, action: null, target: null }));
      intents[w.rb] = { move: { x: 0, y: 1 }, action: null, target: null };
      let least = gap();
      for (let t = 0; t < 10; t++) {
        sight.look();
        intents[s] = { ...decide(sight.as(s)), action: null, target: null };
        step(w, intents);
        least = Math.min(least, gap());
      }
      // Half a second later he has him in reach. Before the fix he was still 1.27 yards away.
      expect(least).toBeLessThan(ir.tackle.radiusYards);
    }
  });

  it("seldom trails within a yard and a half of a runner for two seconds on a run of 10 yards or more", () => {
    let long = 0;
    let trailed = 0;
    for (let k = 0; k < 5200; k++) {
      const near = new Int32Array(22);
      let most = 0;
      const yards = watch({ ...fixedInput(k, 875000), yardLine100: 75 }, () => undefined, (w) => {
        const on = w.handoffTick !== null && !wrapped(w) && (w.speed[w.rb] as number) > 5;
        for (let i = 0; i < w.n; i++) {
          if (w.side[i] !== "X") continue;
          near[i] = on && Math.hypot((w.x[i] as number) - (w.x[w.rb] as number), (w.y[i] as number) - (w.y[w.rb] as number)) < 1.5 ? (near[i] as number) + 1 : 0;
          most = Math.max(most, near[i] as number);
        }
      });
      if (yards < 10) continue;
      long++;
      if (most >= 40) trailed++;
    }
    expect(long).toBeGreaterThan(200);
    // Before the fix: 7.4% of them.
    expect(trailed / long).toBeLessThan(0.04);
  }, 60000);
});
