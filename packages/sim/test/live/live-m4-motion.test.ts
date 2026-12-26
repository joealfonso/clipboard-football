// Live play spike, milestone 4: how the players move (docs/DECISIONS.md, "Milestone 4: the official
// re-tune"). The handoff is a mesh and not a pitch, a wrapped tackler out of reach lets go, nobody
// stands around, no body is on another and the runner does not dance. The fun measures F3 and F4 are
// gated on 20,000 plays by scripts/live/fun.ts; these hold the mechanics on fewer.

import { describe, expect, it } from "vitest";
import { inspectPlay, type FunPlay } from "../../src/live/fun";
import { createWorld, runLiveInsideRun, type Controller, type Intent, type LiveInput, type LiveRecord } from "../../src/live/index";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { Rng } from "../../src/rng";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS } from "./support";

const data = loadLiveData();
const ir = data.insideRun;
const STILL: Intent = { move: { x: 0, y: 0 }, action: null, target: null };
const input = (k: number, seedBase: number, over: Partial<LiveInput> = {}): LiveInput => ({ ...fixedInput(k, seedBase), yardLine100: 50, ...over });

describe("the handoff mesh", () => {
  const PLAYS = 400;

  for (const formation of FORMATIONS) {
    it(`${formation}: the two men meet, the back already moving, and the ball crosses over a few ticks`, () => {
      const bad: string[] = [];
      let handoffs = 0;
      for (let k = 0; k < PLAYS; k++) {
        const i = input(k, 60000, { formation, preset: PRESETS[k % PRESETS.length] as string });
        const w = createWorld(i, Rng.fromSeed(i.seed), data);
        const run = runLiveInsideRun(i, Rng.fromSeed(i.seed), data);
        const rec = run.record as LiveRecord;
        const h = run.events.find((e) => e.type === "handoff")?.tick;
        if (h === undefined) continue;
        handoffs++;
        const at = (t: number, p: number): [number, number] => [rec.ticks[t]?.positions[2 * p] as number, rec.ticks[t]?.positions[2 * p + 1] as number];
        const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot((a[0] as number) - (b[0] as number), (a[1] as number) - (b[1] as number));
        const ball = (t: number): [number, number] => [rec.ticks[t]?.ball.x as number, rec.ticks[t]?.ball.y as number];
        const gap = dist(at(h, w.qb), at(h, w.rb));
        if (gap > 0.8) bad.push(`play ${k}: ${gap.toFixed(2)} yd apart at the exchange`);
        const speed = dist(at(h, w.rb), at(h - 1, w.rb)) / w.dt;
        if (speed < 3) bad.push(`play ${k}: the back takes it at ${speed.toFixed(1)} yd/s`);
        // Shotgun: across the quarterback's face, toward the called side.
        const across = ((at(h, w.rb)[0] - at(h - 1, w.rb)[0]) / w.dt) * (w.handoff.laneX < 0 ? -1 : 1);
        if (formation === "shotgun" && across < 3) bad.push(`play ${k}: ${across.toFixed(1)} yd/s across`);
        if (formation === "shotgun" && at(h, w.rb)[1] <= at(h, w.qb)[1]) bad.push(`play ${k}: he passes behind the quarterback`);
        // No tick from the snap to the back's hands moves the ball farther than he could carry it.
        let ticks = 0;
        for (let t = 1; t < rec.ticks.length - 1; t++) {
          const moved = dist(ball(t), ball(t - 1));
          if (moved > (w.top[w.rb] as number) * w.dt + 1e-9) bad.push(`play ${k} tick ${t}: the ball moves ${moved.toFixed(2)} yd`);
          if (t < h || dist(ball(t), at(t, w.rb)) <= 1e-12) continue;
          // On its way it is between them or close by, never out on its own.
          ticks++;
          if (Math.min(dist(ball(t), at(t, w.qb)), dist(ball(t), at(t, w.rb))) > 0.8) bad.push(`play ${k} tick ${t}: the ball is out of both men's reach`);
        }
        if (run.ticks > h + 4 && (ticks < 1 || ticks > 5)) bad.push(`play ${k}: ${ticks} ticks between the hands`);
      }
      expect(bad.slice(0, 5)).toEqual([]);
      expect(handoffs).toBeGreaterThan(PLAYS * 0.95);
    }, 60000);
  }

  it("a quarterback already wrapped up cannot hand off", () => {
    const i = input(2, 61000, { formation: "shotgun" });
    const w = createWorld(i, Rng.fromSeed(i.seed), data);
    // A defender lines up on the quarterback and grabs him.
    const rusher = w.side.indexOf("X");
    w.x[rusher] = (w.x[w.qb] as number) + 0.6;
    w.y[rusher] = w.y[w.qb] as number;
    w.startMs[rusher] = 0;
    w.attached[rusher] = 1;
    w.firstTackler = rusher;
    w.wrapBy[rusher] = 0.1;
    w.wrapTotal = 0.1;
    // The back stands in the mesh at the handoff tick, in reach.
    w.x[w.rb] = (w.x[w.qb] as number) - 0.6;
    w.y[w.rb] = w.y[w.qb] as number;
    w.tick = w.handoff.tick;
    const hold = w.ids.map((_, p): Intent => (p === rusher ? { move: { x: 0, y: 0 }, action: "tackle", target: w.ids[w.qb] as string } : STILL));
    step(w, hold);
    expect(w.handoffTick).toBeNull();
    expect(w.carrier).toBe(w.qb);
    // The same spot with nobody on him: the ball goes.
    const free = createWorld(i, Rng.fromSeed(i.seed), data);
    free.x[free.rb] = (free.x[free.qb] as number) - 0.6;
    free.y[free.rb] = free.y[free.qb] as number;
    free.tick = free.handoff.tick;
    step(free, free.ids.map(() => STILL));
    expect(free.handoffTick).toBe(free.tick);
    expect(free.carrier).toBe(free.rb);
  });

  it("a back who never gets to the mesh: no handoff, and the quarterback keeps it", () => {
    for (let k = 0; k < 20; k++) {
      const i = input(k, 62000);
      const rb = createWorld(i, Rng.fromSeed(i.seed), data).ids[createWorld(i, Rng.fromSeed(i.seed), data).rb] as string;
      const stuck: Controller = { decide: () => STILL };
      const r = runLiveInsideRun(i, Rng.fromSeed(i.seed), data, new Map([[rb, stuck]]));
      expect(r.events.some((e) => e.type === "handoff")).toBe(false);
      expect(r.tickCapped).toBe(false);
    }
  });
});

describe("a wrapped tackler pushed out of reach", () => {
  /** A runner with one man wrapped on him, `gap` yards away, everyone else far off. */
  function wrapped(gap: number): { w: World; tackler: number } {
    const i = input(0, 63000);
    const w = createWorld(i, Rng.fromSeed(i.seed), data);
    const tackler = w.side.indexOf("X");
    for (let p = 0; p < w.n; p++) {
      w.x[p] = -22 + 2 * p;
      w.y[p] = w.side[p] === "O" ? -15 : 15;
    }
    w.carrier = w.rb;
    w.handoffTick = 1;
    w.tick = 20;
    w.x[w.rb] = 0;
    w.y[w.rb] = 0;
    w.x[tackler] = gap;
    w.y[tackler] = 0;
    w.attached[tackler] = 1;
    w.firstTackler = tackler;
    w.wrapBy[tackler] = 0.1;
    w.wrapTotal = 0.1;
    return { w, tackler };
  }
  const hold = (w: World, tackler: number): Intent[] => w.ids.map((_, p) => (p === tackler ? { move: { x: 0, y: 0 }, action: "tackle", target: w.ids[w.rb] as string } : STILL));

  it("lets go, and his wrap goes with him", () => {
    const { w, tackler } = wrapped(ir.tackle.radiusYards + 0.5);
    step(w, hold(w, tackler));
    expect(w.attached[tackler]).toBe(0);
    expect(w.wrapTotal).toBeCloseTo(0, 12);
    expect(w.firstTackler).toBe(-1);
  });

  it("in reach he stays on", () => {
    const { w, tackler } = wrapped(0.7);
    step(w, hold(w, tackler));
    expect(w.over || w.attached[tackler] === 1 || w.events.some((e) => e.type === "brokenTackle")).toBe(true);
  });

  it("over 1,500 AI plays nobody drags the runner from out of reach for even one full tick", () => {
    let far = 0;
    let on = 0;
    for (let k = 0; k < 1500; k++) {
      const i = fixedInput(k, 64000);
      const r = runLiveInsideRun(i, Rng.fromSeed(i.seed), data);
      const w = createWorld(i, Rng.fromSeed(i.seed), data);
      for (const t of (r.record as LiveRecord).ticks.slice(1)) {
        step(w, t.intents);
        if (w.over) break; // the whistle can blow before the last man is looked at
        for (let p = 0; p < w.n; p++) {
          if (w.attached[p] !== 1) continue;
          on++;
          if (Math.hypot((w.x[p] as number) - (w.x[w.carrier] as number), (w.y[p] as number) - (w.y[w.carrier] as number)) > ir.tackle.radiusYards) far++;
        }
      }
    }
    expect(on).toBeGreaterThan(1000);
    expect(far).toBe(0);
  }, 60000);
});

describe("feet that keep moving, room between bodies, and a runner who holds his line", () => {
  const plays: FunPlay[] = Array.from({ length: 3000 }, (_, k) => {
    const i = fixedInput(k, 65000);
    return inspectPlay(runLiveInsideRun(i, Rng.fromSeed(i.seed), data), i, Rng.fromSeed(i.seed), data);
  });
  const count = (f: (p: FunPlay) => boolean): number => plays.filter(f).length;

  it("F3: at most 1% of plays have an idle player", () => {
    expect(count((p) => p.idle.length > 0) / plays.length).toBeLessThanOrEqual(0.01);
  });

  it("F4: no two bodies under 0.4 yd apart outside a block or the pile, and the runner never reverses in one tick more than twice", () => {
    expect(count((p) => p.closeTicks > 0 || p.overlapTicks > 0)).toBe(0);
    expect(count((p) => p.flips > 2 || p.flipsAnySpeed > 2)).toBe(0);
  });

  // The limit is none, and scripts/live/fun.ts gates it on 20,000 plays, where a few in 10,000 still
  // fail (docs/DECISIONS.md, "Milestone 4: the official re-tune"). This holds the fix: 4.8% before it.
  it("F4: more than two sharp turns in a play is at most 1 play in 1,000", () => {
    expect(count((p) => p.turns > 2) / plays.length).toBeLessThanOrEqual(0.001);
  });

  it("the cut and the bounce outside are still there", () => {
    expect(count((p) => p.present.includes("cut")) / plays.length).toBeGreaterThan(0.2);
    expect(count((p) => p.present.includes("bounce")) / plays.length).toBeGreaterThan(0.03);
  });

  it("after the handoff the quarterback carries out his fake: he rolls away from the called hole", () => {
    let away = 0;
    let n = 0;
    for (let k = 0; k < 200; k++) {
      const i = input(k, 66000);
      const w = createWorld(i, Rng.fromSeed(i.seed), data);
      const r = runLiveInsideRun(i, Rng.fromSeed(i.seed), data);
      const h = r.events.find((e) => e.type === "handoff")?.tick;
      if (h === undefined || r.ticks < h + 20) continue;
      const rec = r.record as LiveRecord;
      const moved = (rec.ticks[h + 20]?.positions[2 * w.qb] as number) - (rec.ticks[h]?.positions[2 * w.qb] as number);
      n++;
      if (moved * (w.handoff.laneX < 0 ? 1 : -1) > 1.5) away++;
    }
    expect(n).toBeGreaterThan(100);
    expect(away / n).toBeGreaterThan(0.95);
  });
});
