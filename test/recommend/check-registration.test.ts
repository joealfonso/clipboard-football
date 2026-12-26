// G1: the seeds of the scored runs are used by nothing else (docs/specs/m3-recommendations.md).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PROOF } from "../../scripts/recommend/check";
import { loadRecommendCheck } from "../../scripts/recommend/data";

const check = loadRecommendCheck();
const span = (first: number, count: number): readonly [number, number] => [first, first + count - 1];
const perArm = check.ratingArms.games;
/** perf plays games until it has its requests, and every game asks for more than one. */
const ranges = {
  paired: span(check.pairedGames.firstSeed, check.pairedGames.games),
  ratings: span(check.ratingArms.firstSeed, perArm),
  perf: span(check.perf.firstSeed, check.perf.requests),
};
const inside = (seed: number): string[] => Object.entries(ranges).filter(([, [a, b]]) => seed >= a && seed <= b).map(([k]) => k);

/** Every number in a JSON file, wherever it stands. */
function numbers(v: unknown): number[] {
  if (typeof v === "number") return [v];
  return typeof v === "object" && v !== null ? Object.values(v).flatMap(numbers) : [];
}

describe("G1: the pre-registered seeds", () => {
  it("do not overlap each other", () => {
    const sorted = Object.values(ranges).sort((a, b) => a[0] - b[0]);
    sorted.forEach(([first], i) => i > 0 && expect(first).toBeGreaterThan((sorted[i - 1] as readonly [number, number])[1]));
  });

  it("are not the probes', the review games', the calibration slice's or the checks'", () => {
    const slices = ["data/game/calibration.insample.json", "data/game/calibration.json"].flatMap((f) => (JSON.parse(readFileSync(f, "utf8")) as { slice: { seed: number }[] }).slice.map((g) => g.seed));
    expect(slices.length).toBeGreaterThan(1000);
    // 1 to 200 are D12, the probes and the review games; 1 to 10,000 are the step 5 checks'.
    const used = [...Array.from({ length: 10_000 }, (_, i) => i + 1), ...slices, check.valueParity.seed, check.kickParity.seed];
    expect(used.filter((s) => inside(s).length > 0)).toEqual([]);
  });

  it("are not the harness proof's, which has at most six games", () => {
    expect(PROOF.games).toBeLessThanOrEqual(6);
    expect(Array.from({ length: PROOF.games }, (_, i) => PROOF.firstSeed + i).filter((s) => inside(s).length > 0)).toEqual([]);
  });

  it("are not in the test fixtures", () => {
    const all = numbers(JSON.parse(readFileSync("test/fixtures/franchise-season-digests.json", "utf8")));
    expect(all.filter((s) => inside(s).length > 0)).toEqual([]);
  });
});
