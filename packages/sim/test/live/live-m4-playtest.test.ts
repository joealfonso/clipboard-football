// Live play spike, milestone 4: the faults the playtest found (docs/PLAYTEST_LIVE_M4.md) and their
// fixes (docs/DECISIONS.md, "Milestone 4: after the playtest"). Each test fails on the code before
// its fix.

import { describe, expect, it } from "vitest";
import { createWorld, runLiveInsideRun, type LiveInput, type LiveRecord } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const ir = data.insideRun;

/** Runs the play and hands `see` the world as each tick's intents were decided, then steps it. */
function replay(input: LiveInput, see: (w: World, t: LiveRecord["ticks"][number]) => void): World {
  const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  for (const t of rec.ticks.slice(1)) {
    see(w, t);
    step(w, t.intents);
  }
  return w;
}

const apart = (w: World, i: number, j: number): number => Math.hypot((w.x[i] as number) - (w.x[j] as number), (w.y[i] as number) - (w.y[j] as number));

describe("a blocker with nobody left to block", () => {
  it("goes after a free defender within a climb's reach, never a deep man", () => {
    const bad: string[] = [];
    let hunted = 0;
    for (let k = 0; k < 520; k++) {
      const input: LiveInput = { ...fixedInput(k, 801000), yardLine100: 50 };
      replay(input, (w, t) => {
        t.intents.forEach((it, i) => {
          const job = w.assignment[i];
          if (w.side[i] !== "O" || it.action !== "engage" || it.target === null || it.target === job?.target || it.target === job?.then) return;
          hunted++;
          const d = apart(w, i, w.index.get(it.target) as number);
          if (d > ir.block.searchYards + 1e-9) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${d.toFixed(1)} yd`);
        });
      });
    }
    expect(hunted).toBeGreaterThan(100);
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("a beaten defender", () => {
  it("who missed or was broken gets his speed back evenly while he may not tackle, not at once", () => {
    const bad: string[] = [];
    let ticks = 0;
    const tk = ir.tackle;
    for (let k = 0; k < 520; k++) {
      const input: LiveInput = { ...fixedInput(k, 802000), yardLine100: 75 };
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const beat = new Map<number, { at: number; ticks: number }>();
      const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
      for (const t of rec.ticks.slice(1)) {
        step(w, t.intents);
        for (const [i, b] of beat) {
          const after = w.tick - 1 - b.at;
          if (after >= b.ticks || w.attached[i] === 1 || (w.blockA[i] as number) >= 0) {
            beat.delete(i);
            continue;
          }
          // A body on him this tick can still shove him.
          if (w.contact[i] === 1) continue;
          ticks++;
          // The tick's move was made after `after` ticks of getting his feet back, plus this one.
          const most = (w.top[i] as number) * (tk.missSpeedShare + ((1 - tk.missSpeedShare) * (after + 1)) / b.ticks);
          if ((w.speed[i] as number) > most + 1e-9) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${(w.speed[i] as number).toFixed(1)} yd/s, at most ${most.toFixed(1)}`);
        }
        for (const e of w.tickEvents) {
          if (e.type !== "missedTackle" && e.type !== "brokenTackle") continue;
          beat.set(w.index.get(e.other as string) as number, { at: w.tick, ticks: e.type === "missedTackle" ? tk.missStunTicks : tk.brokenStunTicks });
        }
      }
    }
    expect(ticks).toBeGreaterThan(1000);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("falls behind: on under a tenth of runs of 10 yards or more one stays within 1.25 yards of a moving runner for a second", () => {
    let long = 0;
    let glued = 0;
    for (let k = 0; k < 5200; k++) {
      const input: LiveInput = { ...fixedInput(k, 803000), yardLine100: 75 };
      const run = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
      if (run.yards < 10) continue;
      long++;
      const beside = new Int32Array(22);
      let most = 0;
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      for (const t of (run.record as LiveRecord).ticks.slice(1)) {
        step(w, t.intents);
        if (w.handoffTick === null) continue;
        for (let i = 0; i < w.n; i++) {
          const on = w.side[i] === "X" && w.attached[i] === 0 && (w.stunUntil[i] as number) > w.tick && apart(w, i, w.carrier) < 1.25 && (w.speed[w.carrier] as number) >= 4;
          beside[i] = on ? (beside[i] as number) + 1 : 0;
          most = Math.max(most, beside[i] as number);
        }
      }
      if (most >= 20) glued++;
    }
    // Before the fix: over half of them.
    expect(long).toBeGreaterThan(200);
    expect(glued / long).toBeLessThan(0.1);
  }, 60000);
});
