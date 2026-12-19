// Live play spike, milestone 3: the replay harness (criteria 3.3 to 3.5) on a small slice. The
// whole in-sample replay runs in scripts/live/replay.ts and writes docs/LIVE_REPORT.md; this checks
// the library it calls: the replay is seeded by each real play's place in the set, presets come
// from the situation's shares, and every tolerances.json metric is computed and gated as written.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveReplaySituations, liveSituationsSchema, liveTargetsSchema, liveTolerancesSchema } from "../../../shared/src/live-schema";
import { generateTeam } from "../../src/engine/players";
import { replayHarnessPlay, replayInsideRuns, replayMetrics, runLiveInsideRun, type ReplayPlay } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { repoRoot } from "../caller/load-data";
import { loadEngineData } from "../support/engine-data";
import { loadLiveData } from "./support";

const read = (p: string): unknown => JSON.parse(readFileSync(join(repoRoot, p), "utf8"));
const tol = liveTolerancesSchema.parse(read("data/live/tolerances.json"));
const tg = liveTargetsSchema.parse(read("data/live/targets.insample.json"));
const sit = liveSituationsSchema.parse(read("data/live/situations.insample.json"));
const all = liveReplaySituations(sit);
const data = loadLiveData();
const teamRng = Rng.fromSeed(tol.seed);
const teams = Array.from({ length: 32 }, (_, i) => generateTeam(teamRng, loadEngineData(), `T${i}`));
const opts = { presets: sit.presets, k: tol.simulationsPerPlay, seed: tol.seed, teams };

describe("the replay of real inside runs", () => {
  it("replays every real play K times, and a slice gives the same plays as the whole set does for those plays", () => {
    const first = all.slice(0, 30);
    const n = first.reduce((s, x) => s + x.count, 0);
    const whole = replayInsideRuns(first, data, opts);
    expect(whole).toHaveLength(n * tol.simulationsPerPlay);
    // The second half alone, told where it starts, reproduces its part of the whole run.
    const before = first.slice(0, 15).reduce((s, x) => s + x.count, 0);
    const tail = replayInsideRuns(first.slice(15), data, { ...opts, firstPlay: before });
    expect(tail).toEqual(whole.slice(before * tol.simulationsPerPlay));
    // Each play keeps its situation: situation by situation, count x K plays each.
    const expected = first.flatMap((x) => Array.from({ length: x.count * tol.simulationsPerPlay }, () => [x.yardLine100, x.down, x.distance]));
    expect(whole.map((p) => [p.yardLine100, p.down, p.distance])).toEqual(expected);
  }, 60000);

  it("the same seed gives the same replay; another seed changes it", () => {
    const slice = all.slice(100, 120);
    const a = replayInsideRuns(slice, data, opts);
    expect(replayInsideRuns(slice, data, opts)).toEqual(a);
    expect(replayInsideRuns(slice, data, { ...opts, seed: tol.seed + 1 })).not.toEqual(a);
  }, 60000);

  it("every harness play replays exactly through replayHarnessPlay, from its real play, simulation, seed and preset (code review 2026-12-19)", () => {
    const slice = all.slice(200, 230);
    const first = all.slice(0, 200).reduce((s, x) => s + x.count, 0);
    const plays = replayInsideRuns(slice, data, { ...opts, firstPlay: first });
    let fromSeedDiffers = 0;
    let p = 0;
    let real = first;
    for (const s of slice) {
      for (let c = 0; c < s.count; c++, real++) {
        for (let j = 0; j < opts.k; j++, p++) {
          const got = plays[p] as (typeof plays)[number];
          expect([got.realPlay, got.sim, got.seed]).toEqual([real, j, opts.seed + real * opts.k + j]);
          const again = replayHarnessPlay(s, got.realPlay, got.sim, data, opts, { record: true });
          expect([again.yards, again.events.some((e) => e.type === "fumble")]).toEqual([got.yards, got.fumble]);
          expect([again.record?.seed, again.record?.preset]).toEqual([got.seed, got.preset]);
          // The seed alone (a fresh Rng) is not the harness play: the preset draw comes first.
          const fresh = runLiveInsideRun({ seed: got.seed, yardLine100: s.yardLine100, down: s.down, distance: s.distance, formation: s.formation, preset: got.preset, offense: opts.teams[(real * 7 + j) % 32] as (typeof opts.teams)[number], defense: opts.teams[(real * 13 + j * 5 + 1) % 32] as (typeof opts.teams)[number] }, Rng.fromSeed(got.seed), data, undefined, { record: true });
          if (JSON.stringify(fresh.record?.ticks) !== JSON.stringify(again.record?.ticks)) fromSeedDiffers++;
        }
      }
    }
    expect(p).toBe(plays.length);
    expect(fromSeedDiffers).toBeGreaterThan(0);
  }, 120000);

});

describe("the metrics, against a hand-built replay", () => {
  const play = (yards: number, fumble = false, yardLine100 = 50, down = 1, distance = 10): ReplayPlay => ({ yards, fumble, yardLine100, down, distance });
  // 10 plays: -2, 0, 1, 2, 3, 3, 4, 10, 20, 45; one fumble.
  const plays = [play(-2), play(0, true), play(1), play(2), play(3), play(3), play(4), play(10, false, 8, 3, 1), play(20), play(45, false, 80)];
  const rows = replayMetrics(plays, tol, tg, { fumbleTarget: "allInsideRuns", scope: "insample" });
  const row = (id: string) => rows.find((r) => r.id === id);

  it("has one row per tolerances.json metric, in its order", () => {
    expect(rows.map((r) => r.id)).toEqual(tol.metrics.map((m) => m.id));
  });

  it("computes the mean, lower median, shares, SD, fumble rate and binned distance as defined", () => {
    expect(row("meanYards")?.predicted).toBeCloseTo(8.6, 12);
    expect(row("medianYards")?.predicted).toBe(3);
    expect(row("stuffedShare")?.predicted).toBeCloseTo(20, 12);
    expect(row("share10Plus")?.predicted).toBeCloseTo(30, 12);
    expect(row("share20Plus")?.predicted).toBeCloseTo(20, 12);
    expect(row("fumbleRate")?.predicted).toBeCloseTo(10, 12);
    const m = 8.6;
    const sd = Math.sqrt([-2, 0, 1, 2, 3, 3, 4, 10, 20, 45].reduce((s, y) => s + (y - m) * (y - m), 0) / 10);
    expect(row("yardsSd")?.predicted).toBeCloseTo(sd, 9);
    const sim: Record<string, number> = { "le-1": 0.1, "0": 0.1, "1": 0.1, "2": 0.1, "3": 0.2, "4": 0.1, "10": 0.1, "20-39": 0.1, "40+": 0.1 };
    const tv = tg.targets.bins.reduce((s, b) => s + Math.abs((sim[b.id] ?? 0) - (b.share ?? 0)), 0) / 2;
    expect(row("binnedTv")?.predicted).toBeCloseTo(tv, 12);
    expect(row("tail40Share")?.predicted).toBeCloseTo(10, 12);
    expect(row("longestPlay")?.predicted).toBe(45);
  });

  it("gates as written: the fumble gate reads every inside run's rate; the tail by the widened interval; the SD relative; slices by their fields", () => {
    expect(row("fumbleRate")?.actual).toBeCloseTo((tg.allInsideRuns.fumbleRate.value as number) * 100, 12);
    expect(row("tail40Share")?.status).toBe("miss");
    expect(row("tail40Share")?.n).toBe(tg.targets.tail.share.hits);
    expect(row("longestPlay")?.status).toBe("report");
    const sd = row("yardsSd");
    expect(sd?.gap).toBeCloseTo(Math.abs((sd?.predicted as number) - (tg.targets.yardsSd.value as number)) / (tg.targets.yardsSd.value as number), 12);
    expect(row("slice.redZone.meanYards")?.predicted).toBe(10);
    expect(row("slice.redZone.meanYards")?.simN).toBe(1);
    expect(row("slice.shortYardage.meanYards")?.predicted).toBe(10);
    expect(row("slice.ownTerritory.meanYards")?.predicted).toBe(45);
    expect(row("meanYards")?.status).toBe("miss");
    // The replayed-plays fumble target is still there for comparison.
    const passing = replayMetrics(plays, tol, tg, { fumbleTarget: "replayed", scope: "insample" });
    expect(passing.find((r) => r.id === "fumbleRate")?.actual).toBeCloseTo((tg.targets.fumbleRate.value as number) * 100, 12);
  });
});
