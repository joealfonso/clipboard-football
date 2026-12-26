// Live play spike, milestone 4: the faults the playtest found (docs/PLAYTEST_LIVE_M4.md) and their
// fixes (docs/DECISIONS.md, "Milestone 4: after the playtest"). Each test fails on the code before
// its fix.

import { describe, expect, it } from "vitest";
import { createAiController, createWorld, renderWhy, runLiveInsideRun, type Controller, type LiveEvent, type LiveInput, type LiveRecord } from "../../src/live/index";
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

describe("a defender before he reads the handoff", () => {
  it("does what he can see, whichever side is called", () => {
    const ai = createAiController(data);
    const bad: string[] = [];
    let asked = 0;
    for (let k = 0; k < 208; k++) {
      const input: LiveInput = { ...fixedInput(k, 804000), yardLine100: 50 };
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const both: Controller = {
        decide(view) {
          const intent = ai.decide(view);
          const other = ai.decide({ ...view, handoff: { ...view.handoff, laneX: -view.handoff.laneX } });
          asked++;
          if (JSON.stringify(intent) !== JSON.stringify(other)) bad.push(`seed ${input.seed} tick ${view.tick} ${view.self.position}: ${JSON.stringify(intent.move)} against ${JSON.stringify(other.move)}`);
          return intent;
        },
      };
      runLiveInsideRun(input, Rng.fromSeed(input.seed), data, new Map(w.ids.filter((_, i) => w.side[i] === "X").map((id) => [id, both])));
    }
    expect(asked).toBeGreaterThan(10000);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("a linebacker's read step goes with the back's flow, straight up while the back stands", () => {
    let still = 0;
    let flowing = 0;
    for (let k = 0; k < 208; k++) {
      const input: LiveInput = { ...fixedInput(k, 805000), yardLine100: 50 };
      replay(input, (w, t) => {
        if (w.handoffTick !== null) return;
        t.intents.forEach((it, i) => {
          if (w.position[i] !== "LB" || (w.blockA[i] as number) >= 0) return;
          const back = w.vx[w.rb] as number;
          const what = `seed ${input.seed} tick ${w.tick} ${w.slot[i]}`;
          expect(Math.sign(it.move.x), what).toBeCloseTo(Math.sign(back), 9);
          expect(it.move.y, what).toBeLessThan(0);
          if (back === 0) still++;
          else flowing++;
        });
      });
    }
    expect(still).toBeGreaterThan(500);
    expect(flowing).toBeGreaterThan(500);
  });
});

describe("a big hit's why line", () => {
  const names = new Map([["c", "Ann Carrier"], ["d", "Dee Hitter"]]);
  /** A hit at `hit` yards, the runner down at `down`. */
  function line(hit: number, down: number, yards: number): string {
    const event = (type: LiveEvent["type"], tick: number, progress: number, swing: number): LiveEvent => ({ type, tick, carrier: "c", other: "d", blocker: null, lane: null, progress, swing });
    return renderWhy(data.why, [event("bigHit", 30, hit, down - hit), event("tackle", 32, down, 0)], yards, names, 50);
  }

  it("gives the play's yards, not those at first contact", () => {
    // Playtest seeds 300008222 and 300014859.
    expect(line(-0.51, -0.1, 0)).toBe("Dee Hitter came free and laid a big hit on Ann Carrier at the line.");
    expect(line(0.4, 0.9, 1)).toBe("Dee Hitter came free and laid a big hit on Ann Carrier after 1 yard.");
    expect(line(-2.6, -1.6, -2)).toBe("Dee Hitter came free and laid a big hit on Ann Carrier for a loss of 2 yards.");
  });
});

describe("the runner in traffic behind his line", () => {
  it("holds the way he has picked: he seldom turns back on himself twice inside half a second", () => {
    // Playtest seed 300022278: 2.2 seconds of left, right, left, right between two of his own linemen.
    let plays = 0;
    const jitter: string[] = [];
    for (let k = 0; k < 5200; k++) {
      const input: LiveInput = { ...fixedInput(k, 806000), yardLine100: 50 };
      plays++;
      let last: { x: number; y: number } | null = null;
      const turns: number[] = [];
      replay(input, (w, t) => {
        const it = t.intents[w.rb];
        if (w.carrier !== w.rb || w.handoffTick === null || it === undefined || it.action === "cut") return;
        if (last !== null && last.x * it.move.x + last.y * it.move.y < 0) turns.push(w.tick);
        last = it.move;
      });
      if (turns.some((at, i) => i > 0 && at - (turns[i - 1] as number) <= 10)) jitter.push(`seed ${input.seed}`);
    }
    // Before the fix: 12 of these 5,200. After: 1.
    expect(jitter.length / plays, jitter.slice(0, 5).join(", ")).toBeLessThan(0.001);
  }, 60000);
});

describe("the bounce outside", () => {
  it("turns up at the bounce's width: nobody is strung out along the line toward the sideline", () => {
    // Playtest seed 820005895: 23 yards sideways behind the line at a lineman's pace, then the 14 s cap.
    const wide: string[] = [];
    let bounced = 0;
    const edge = ir.lanes.bounceAimX;
    for (let k = 0; k < 5200; k++) {
      const input: LiveInput = { ...fixedInput(k, 807000), yardLine100: 75 };
      let far = 0;
      const w = replay(input, (v) => {
        if (v.carrier === v.rb && (v.y[v.rb] as number) < 0) far = Math.max(far, Math.abs(v.x[v.rb] as number));
      });
      expect(w.tickCapped, `seed ${input.seed}`).toBe(false);
      if (far >= edge) bounced++;
      // At 45 degrees from the mesh's depth he is over the line within its depth again.
      if (far > edge - w.handoff.rb.y) wide.push(`seed ${input.seed}: ${far.toFixed(1)} yd`);
    }
    expect(bounced).toBeGreaterThan(20);
    expect(wide.length, wide.slice(0, 5).join(", ")).toBe(0);
  }, 60000);
});
