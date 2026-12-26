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
