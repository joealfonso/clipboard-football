// Live play spike, milestone 4: the plays Joseph watched and flagged on 2026-12-27, a back who jogs
// sideways on a bounce, one stuck behind his own men, and a chaser who never arrives (docs/DECISIONS.md,
// "Milestone 4: the bounce, the pile and the chase"). Each test fails on the code before its fix.

import { describe, expect, it } from "vitest";
import { createWorld, runLiveInsideRun, type LiveInput, type LiveRecord } from "../../src/live/index";
import { Rng } from "../../src/rng";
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
