// Live play spike, milestone 1: criteria 1.2 (same seed and input, the same record at the integer
// bit level over 1,000 plays; a different seed changes at least one) and 1.4 (the golden digest of
// 1,000 fixed plays). The golden was recorded on Joseph's machine (darwin arm64); CI (linux x64)
// runs this same test, so a match there is the cross-machine check. Never update the golden to
// make CI pass: a mismatch means the sim's arithmetic is not portable (spec, Determinism).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runLiveInsideRun, type LiveRun } from "../../src/live/index";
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

  it("the snap-time draws are the only randomness: 2 noise terms per player, however long the play runs", () => {
    for (let k = 0; k < 50; k++) {
      const input = fixedInput(k);
      const real = Rng.fromSeed(input.seed);
      let draws = 0;
      const counting = { nextFloat: () => (draws++, real.nextFloat()), nextUint32: () => (draws++, real.nextUint32()) } as unknown as Rng;
      const r = runLiveInsideRun(input, counting, data);
      expect(r.ticks).toBeGreaterThan(0);
      expect(draws).toBe(22 * 2 * data.insideRun.ratings.noiseDraws);
    }
  });
});

describe("1.4 golden digest", () => {
  it(`${golden.plays} fixed plays digest to the committed golden`, () => {
    const runs = Array.from({ length: golden.plays }, (_, k) => play(k, golden.seedBase));
    expect(digest(runs)).toBe(golden.digest);
  }, 120000);
});
