// Live play spike, milestone 1: criteria 1.2 (same seed and input, the same record at the integer
// bit level over 1,000 plays; a different seed changes at least one) and 1.4 (the golden digest of
// 1,000 fixed plays). The golden was last recorded on linux x64 (live-golden.json, recordedOn), so
// this same test on Joseph's machine (darwin arm64) is the cross-machine check. Never update the
// golden to make one machine pass: a mismatch means the sim's arithmetic is not portable (spec, Determinism).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createAiController, runLiveInsideRun, type ControllerSource, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { digest, fixedInput, loadLiveData, recordBits } from "./support";

const data = loadLiveData();
const play = (k: number, seedBase = 1000): LiveRun => {
  const input = fixedInput(k, seedBase);
  return runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
};
const golden = JSON.parse(readFileSync(join(import.meta.dirname, "live-golden.json"), "utf8")) as { plays: number; seedBase: number; digest: string };

describe("1.2 same seed and input, same bits", () => {
  it("1,000 plays run twice give identical records, every number compared as its 64-bit pattern", () => {
    let differ = 0;
    for (let k = 0; k < 1000; k++) {
      const a = recordBits(play(k));
      const b = recordBits(play(k));
      if (a.length !== b.length || a.some((v, i) => v !== b[i])) differ++;
    }
    expect(differ).toBe(0);
  }, 120000);

  it("a different seed changes at least one of 1,000 plays", () => {
    let changed = 0;
    for (let k = 0; k < 1000; k++) {
      const a = recordBits(play(k, 1000));
      const b = recordBits({ ...play(k, 500000), seed: 1000 + k });
      if (a.length !== b.length || a.some((v, i) => v !== b[i])) changed++;
    }
    expect(changed).toBeGreaterThanOrEqual(1);
  }, 120000);

  // Milestone 3 (spec, Tick loop: "after the snap the only randomness is contest draws"): the
  // milestone 1 form of this test (the snap draws are all the draws) no longer holds, since the
  // contests draw. What stays: the snap draws are exactly the run's direction (one draw, added by
  // the lead's 2026-12-18 ruling), 2 noise terms per player and 2 more per defensive back (the
  // second level's stagger, calibration 2026-12-19) and 1 more per linebacker (his own depth, approved
  // 2026-12-25); controllers
  // draw nothing; with no contest possible, no draw after the snap however long the play runs.
  it("the snap-time draws are the run's direction, 2 noise terms per player, 2 per defensive back and 1 per linebacker; controllers never draw; with no contest, nothing is drawn after the snap", () => {
    const nd = data.insideRun.ratings.noiseDraws;
    const counting = (seed: number): { rng: Rng; draws: () => number } => {
      const real = Rng.fromSeed(seed);
      let draws = 0;
      return { rng: { nextFloat: () => (draws++, real.nextFloat()), nextUint32: () => (draws++, real.nextUint32()) } as unknown as Rng, draws: () => draws };
    };
    for (let k = 0; k < 50; k++) {
      const input = fixedInput(k);
      // The run's direction (one draw, lead 2026-12-18), 2 noise terms per player, 2 per defensive back, 1 per linebacker.
      const players = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).players;
      const dbs = players.filter((p) => p.position === "CB" || p.position === "S").length;
      const lbs = players.filter((p) => p.position === "LB").length;
      expect(Math.min(dbs, lbs)).toBeGreaterThan(0);
      const snap = 1 + 22 * 2 * nd + dbs * 2 * nd + lbs * nd;
      // The AI everywhere, each decide watched: the count never moves during a controller's call.
      const c = counting(input.seed);
      const ai = createAiController(data);
      let drewInDecide = 0;
      let first = -1;
      const watched: ControllerSource = {
        controllerFor: () => ({
          decide: (v) => {
            if (first < 0) first = c.draws();
            const before = c.draws();
            const intent = ai.decide(v);
            drewInDecide += c.draws() - before;
            return intent;
          },
        }),
      };
      const r = runLiveInsideRun(input, c.rng, data, watched);
      expect(r.ticks).toBeGreaterThan(0);
      expect(first).toBe(snap);
      expect(drewInDecide).toBe(0);
      expect(c.draws()).toBeGreaterThanOrEqual(snap);
      // Everyone stands still: no block, cut or tackle is asked for, so the play runs to the cap on the snap draws alone.
      const s = counting(input.seed);
      const still = runLiveInsideRun(input, s.rng, data, { controllerFor: () => ({ decide: () => ({ move: { x: 0, y: 0 }, action: null, target: null }) }) });
      expect(still.ticks).toBe(data.insideRun.clock.maxTicks);
      expect(s.draws()).toBe(snap);
    }
  });
});

describe("1.4 golden digest", () => {
  it(`${golden.plays} fixed plays digest to the committed golden`, () => {
    const runs = Array.from({ length: golden.plays }, (_, k) => play(k, golden.seedBase));
    expect(digest(runs)).toBe(golden.digest);
  }, 120000);
});
