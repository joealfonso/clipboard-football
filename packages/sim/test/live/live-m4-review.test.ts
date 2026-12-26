// Live play spike, milestone 4: the fixes from the re-tune's code review (docs/DECISIONS.md, "Milestone
// 4: the review fixes and the short re-tune"). Each test fails on the code before its fix.

import { describe, expect, it } from "vitest";
import { createAiController, createWorld, runLiveInsideRun, type Intent, type LiveInput, type LiveRecord, type LiveRun, type PlayerView } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { step } from "../../src/live/step";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();

describe("the runner turned as far across as he goes", () => {
  /** A runner at the line heading (hx, up) at 6 yd/s with one free defender `dx` yards to his side of him. */
  function wants(hx: number, dx: number): Intent {
    const input: LiveInput = { ...fixedInput(0, 780000), yardLine100: 60 };
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const hy = Math.sqrt(1 - hx * hx);
    const lone = w.side.indexOf("X");
    const players = w.ids.map((id, i) => ({
      id, side: w.side[i] as "O" | "X", position: w.position[i] as string, vx: i === w.rb ? 6 * hx : 0, vy: i === w.rb ? 6 * hy : 0, hasBall: i === w.rb, engaged: false,
      // Everybody but the runner and one defender is far away.
      x: i === w.rb ? 0 : i === lone ? dx : 25,
      y: i === w.rb ? 2 : i === lone ? 2.6 : -20 - i,
    }));
    const me = players[w.rb] as (typeof players)[number];
    const view: PlayerView = {
      tick: 30, tickMs: 50, players,
      self: { ...me, index: w.rb, hx, hy, status: "carrier", reactionMs: 0, cooldowns: { cut: 5 }, engagedWith: null },
      ball: { x: 0, y: 2, carrierId: me.id, handoffTick: 13 },
      handoff: w.handoff, goalLineY: 60, toGainY: 10, ownGoalLineY: -40, sidelineX: w.sidelineX, assignment: w.assignment[w.rb] as PlayerView["assignment"],
    };
    return createAiController(data).decide(view);
  }

  it("heading nearly straight, he goes away from the man on him, not into him", () => {
    for (const hx of [0.01, 0.1, 0.3]) {
      expect(wants(hx, 0.8).move.x, `heading ${hx}, a man on his right`).toBeLessThan(0);
      expect(wants(-hx, -0.8).move.x, `heading ${-hx}, a man on his left`).toBeGreaterThan(0);
    }
  });

  it("already running to a side, he keeps it", () => {
    expect(wants(0.69, 0.8).move.x).toBeGreaterThan(0);
    expect(wants(-0.69, -0.8).move.x).toBeLessThan(0);
  });
});

describe("a mirrored play", () => {
  it("is the same play bit for bit, left for right, for every formation and preset", () => {
    const facing = (mirrorShare: 0 | 1): typeof data => ({ ...data, insideRun: { ...data.insideRun, handoff: { ...data.insideRun.handoff, mirrorShare } } });
    const [plain, mirrored] = [facing(0), facing(1)];
    const flip = (text: string): string => text.replace(/\b(left|right)\b/g, (side) => (side === "left" ? "right" : "left"));
    const bad: string[] = [];
    for (let k = 0; k < 1040; k++) {
      const input = fixedInput(k, 790000);
      const [a, b] = [plain, mirrored].map((d) => runLiveInsideRun(input, Rng.fromSeed(input.seed), d)) as [LiveRun, LiveRun];
      const [ta, tb] = [a, b].map((r) => (r.record as LiveRecord).ticks) as [LiveRecord["ticks"], LiveRecord["ticks"]];
      const at = ta.findIndex((t, n) => {
        const u = tb[n];
        // 0 - x: -0 and 0 are the same spot.
        return u === undefined || t.ball.y !== u.ball.y || t.ball.x !== 0 - u.ball.x || t.positions.some((v, i) => (i % 2 === 1 ? v !== u.positions[i] : v !== 0 - (u.positions[i] as number)));
      });
      if (at >= 0 || ta.length !== tb.length) bad.push(`seed ${input.seed} ${input.formation} ${input.preset}: apart from tick ${at}`);
      if (b.why !== flip(a.why) || a.yards !== b.yards) bad.push(`seed ${input.seed}: "${a.why}" against "${b.why}"`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60000);
});

describe("the edge of the field", () => {
  it("a man stopped by it has the speed he moves at, and is marked bumped", () => {
    const input: LiveInput = { ...fixedInput(0, 795000), yardLine100: 50 };
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const man = w.side.lastIndexOf("X");
    // Alone, at 9 yd/s along the sideline and into it, a hand from the chalk.
    w.x[man] = w.sidelineX - 0.05;
    w.y[man] = 30;
    w.startMs[man] = 0;
    w.hx[man] = 0.6;
    w.hy[man] = 0.8;
    w.speed[man] = 9;
    w.vx[man] = 5.4;
    w.vy[man] = 7.2;
    step(w, w.ids.map((_, i): Intent => ({ move: i === man ? { x: 0.6, y: 0.8 } : { x: 0, y: 0 }, action: null, target: null })));
    expect(w.x[man]).toBeCloseTo(w.sidelineX, 9);
    expect(w.speed[man]).toBeCloseTo(Math.hypot(w.vx[man] as number, w.vy[man] as number), 9);
    expect(w.contact[man]).toBe(1);
  });

  it("over 1,000 plays at every yard line everyone's speed is the length of his velocity", () => {
    const bad: string[] = [];
    // Seed 300943 had a man at the back of the end zone at 10.99 yd/s by his speed and 10.48 by his velocity.
    for (let k = 0; k < 1000; k++) {
      const input = fixedInput(k, 300000);
      const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      for (const t of rec.ticks.slice(1)) {
        step(w, t.intents);
        for (let i = 0; i < w.n; i++) {
          const v = Math.hypot(w.vx[i] as number, w.vy[i] as number);
          if (Math.abs(v - (w.speed[i] as number)) > 1e-6) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${(w.speed[i] as number).toFixed(2)} against ${v.toFixed(2)}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60000);
});

describe("men waiting on their read", () => {
  // F3 only asks for 0.5 yd/s, which still looks like standing.
  it("linebackers and defensive backs move at 1 yd/s or more from two ticks after their start until they read, unless a body is on them", () => {
    const bad: string[] = [];
    let ticks = 0;
    for (let k = 0; k < 520; k++) {
      const input: LiveInput = { ...fixedInput(k, 797000), yardLine100: 50 };
      const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const bumped = new Set<number>();
      for (const t of rec.ticks.slice(1)) {
        step(w, t.intents);
        if (w.handoffTick !== null) break;
        for (let i = 0; i < w.n; i++) {
          if (!["LB", "CB", "S"].includes(w.position[i] as string)) continue;
          if (w.contact[i] === 1) bumped.add(i);
          if (bumped.has(i) || w.tick * w.tickMs < (w.startMs[i] as number) + 2 * w.tickMs) continue;
          ticks++;
          const v = Math.hypot(w.vx[i] as number, w.vy[i] as number);
          if (v < 1) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${v.toFixed(2)} yd/s`);
        }
      }
    }
    expect(ticks).toBeGreaterThan(10000);
    expect(bad.slice(0, 5)).toEqual([]);
  });
});
