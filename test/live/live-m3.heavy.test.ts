// Live play spike, milestone 3 (docs/specs/spike-live-play-sim.md), heavy: the whole in-sample K = 4
// replay (about 200,000 sim plays), scored by the pre-registered tolerances. Criterion 3.5 (tail and
// variance: SD, 40+ share and the longest play over at least 100,000 sim plays, and a play outcome
// distribution that is not clustered near the mean, the binned distance gate) and, row by row,
// criterion 3.3 (every gated in-sample row passes). A failing row is the spec's finding, not a
// reason to loosen the row: tolerances.json is frozen (criterion 3.2).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveReplaySituations, liveSituationsSchema, liveTargetsSchema, liveTolerancesSchema } from "../../packages/shared/src/live-schema";
import { generateTeam } from "../../packages/sim/src/engine/players";
import { replayInsideRuns, replayMetrics, type ReplayRow } from "../../packages/sim/src/live/index";
import { Rng } from "../../packages/sim/src/rng";
import { repoRoot } from "../../packages/sim/test/caller/load-data";
import { loadEngineData } from "../../packages/sim/test/support/engine-data";
import { loadLiveData } from "../../packages/sim/test/live/support";

const read = (p: string): unknown => JSON.parse(readFileSync(join(repoRoot, p), "utf8"));
const tol = liveTolerancesSchema.parse(read("data/live/tolerances.json"));
const tg = liveTargetsSchema.parse(read("data/live/targets.insample.json"));
const sit = liveSituationsSchema.parse(read("data/live/situations.insample.json"));

let rows: ReplayRow[] = [];
let simPlays = 0;

describe("the in-sample replay against the pre-registered tolerances", () => {
  it("replays every real in-sample play K = 4 times (at least 100,000 sim plays)", () => {
    const teamRng = Rng.fromSeed(tol.seed);
    const teams = Array.from({ length: 32 }, (_, i) => generateTeam(teamRng, loadEngineData(), `T${i}`));
    const plays = replayInsideRuns(liveReplaySituations(sit), loadLiveData(), { presets: sit.presets, k: tol.simulationsPerPlay, seed: tol.seed, teams });
    simPlays = plays.length;
    expect(simPlays).toBe(sit.plays * tol.simulationsPerPlay);
    expect(simPlays).toBeGreaterThanOrEqual(tol.tail.simPlays);
    rows = replayMetrics(plays, tol, tg, { fumbleTarget: "allInsideRuns", scope: "insample" });
  }, 600_000);

  const row = (id: string): ReplayRow => rows.find((r) => r.id === id) as ReplayRow;
  const ctx = (r: ReplayRow): string => `${r.id}: predicted ${r.predicted} actual ${r.actual} gap ${r.gap} tolerance ${r.tolerance} (${r.status})`;

  describe("3.5 tail and variance", () => {
    it("the yards SD is within 10% of the real SD", () => {
      expect(row("yardsSd").status, ctx(row("yardsSd"))).toBe("pass");
    });
    it("the sim's 40+ share is inside the real share's 95% interval widened 2x", () => {
      expect(row("tail40Share").status, ctx(row("tail40Share"))).toBe("pass");
    });
    it("the longest play over the sim plays is a long one (the tail is not shrunk to a cap below the real 40+ plays)", () => {
      const longest = row("longestPlay").predicted;
      expect(longest, `longest ${longest}, real ${row("longestPlay").actual}`).toBeGreaterThanOrEqual(60);
    });
    it("outcomes are not clustered near the mean: the binned distance is within the tolerance", () => {
      expect(row("binnedTv").status, ctx(row("binnedTv"))).toBe("pass");
    });
  });

  describe("3.3 every other gated in-sample row", () => {
    const ids = tol.metrics.filter((m) => m.kind === "prediction" && m.tolerance !== null && !["yardsSd", "tail40Share", "binnedTv"].includes(m.id)).map((m) => m.id);
    it.each(ids)("%s passes", (id) => {
      expect(row(id).status, ctx(row(id))).toBe("pass");
    });
  });
});
