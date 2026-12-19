// Live play spike, milestone 3 (criterion 3.2): data/live/tolerances.json parses through its schema,
// carries every row of the spec's "Realism targets and tolerances" table, and the schema rejects the
// mistakes that would make a gate silently wrong.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { liveTolerancesSchema } from "../src/live-schema";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const raw = (): Record<string, unknown> => JSON.parse(readFileSync(join(root, "data/live/tolerances.json"), "utf8")) as Record<string, unknown>;

describe("data/live/tolerances.json", () => {
  it("parses", () => {
    expect(() => liveTolerancesSchema.parse(raw())).not.toThrow();
  });

  it("has the spec table's tolerances, seasons and K", () => {
    const t = liveTolerancesSchema.parse(raw());
    expect(t.inSampleSeasons).toEqual([2016, 2023]);
    expect(t.validationSeasons).toEqual([2024, 2025]);
    expect(t.simulationsPerPlay).toBe(4);
    const tol = Object.fromEntries(t.metrics.map((m) => [m.id, m.tolerance]));
    expect(tol).toEqual({
      meanYards: { insample: 0.15, holdout: 0.4 },
      medianYards: { insample: 0.5, holdout: 1 },
      stuffedShare: { insample: 1, holdout: 2 },
      share10Plus: { insample: 0.75, holdout: 1 },
      share20Plus: { insample: 0.5, holdout: 0.75 },
      fumbleRate: { insample: 0.4, holdout: 0.4 },
      yardsSd: { insample: 0.1, holdout: 0.15 },
      binnedTv: { insample: 0.03, holdout: 0.04 },
      tail40Share: { insample: 2, holdout: 2 },
      longestPlay: null,
      "slice.shortYardage.meanYards": { insample: 0.6, holdout: 0.8 },
      "slice.shortYardage.stuffedShare": { insample: 3, holdout: 4 },
      "slice.redZone.meanYards": { insample: 0.6, holdout: 0.8 },
      "slice.redZone.stuffedShare": { insample: 3, holdout: 4 },
      "slice.ownTerritory.meanYards": { insample: 0.6, holdout: 0.8 },
      "slice.ownTerritory.stuffedShare": { insample: 3, holdout: 4 },
      "slice.firstDown.meanYards": { insample: 0.6, holdout: 0.8 },
      "slice.firstDown.stuffedShare": { insample: 3, holdout: 4 },
    });
    expect(t.bins.map((b) => b.id)).toEqual(["le-1", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11-19", "20-39", "40+"]);
    expect(t.tail).toEqual({ atLeast: 40, simPlays: 100000, interval: "wilson95", widen: 2 });
    expect(t.known_deviations).toEqual([]);
  });

  it("rejects a holdout season inside the in-sample range", () => {
    expect(liveTolerancesSchema.safeParse({ ...raw(), validationSeasons: [2023, 2024] }).success).toBe(false);
  });

  it("rejects bins with a gap", () => {
    const t = raw();
    const bins = (t.bins as { id: string; min: number | null; max: number | null }[]).filter((b) => b.id !== "5");
    expect(liveTolerancesSchema.safeParse({ ...t, bins }).success).toBe(false);
  });

  it("rejects a gated metric without a tolerance and a duplicate id", () => {
    const t = raw();
    const metrics = t.metrics as Record<string, unknown>[];
    expect(liveTolerancesSchema.safeParse({ ...t, metrics: [{ ...metrics[0], tolerance: null }, ...metrics.slice(1)] }).success).toBe(false);
    expect(liveTolerancesSchema.safeParse({ ...t, metrics: [...metrics, metrics[0]] }).success).toBe(false);
  });
});
