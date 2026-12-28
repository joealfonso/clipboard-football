// Spec-derived tests for M5 milestone E, sim side (docs/specs/m5-rosters-systems.md, "E: turn on and
// balance gate"): which standout centering a franchise plays with, the committed tolerances and
// the seeds roster-play.json was tuned on. E4's save size is test/franchise/m5-save-size.heavy.test.ts.
//
// E3 (switches absent or off match the committed season digests) is proven elsewhere and not repeated
// here: test/franchise/i-season.test.ts "C15" (createFranchise's defaults, no switch, clock sense off,
// against test/fixtures/franchise-season-digests.no-clock-sense.json, re-recorded 2026-12-27 when the deep ball changed the games), with
// spec-m5-depth.test.ts A2 (all switches false is the same franchise as none).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, RosterSettings } from "../../../shared/src/franchise";
import {
  createFranchise,
  franchiseKit,
  stateKit,
} from "../../src/franchise";
import { REPO } from "../../../../scripts/game/data";
import { injuryBundle } from "./spec-m5-injuries-support";
import { BUILD_A, load } from "./spec-save-support";
import { prng, value } from "./spec-support";

vi.setConfig({ testTimeout: 180_000 });

const data: FranchiseData = injuryBundle();
const file = (path: string): Record<string, unknown> => JSON.parse(readFileSync(join(REPO, path), "utf8")) as Record<string, unknown>;

// ---------------------------------------------------------------- centering

type SetName = "pool" | "training" | "roster-play";
const CENTERING = Object.fromEntries((["pool", "training", "roster-play"] as const).map((n) => [n, file(`data/franchise/${n}.json`)["standoutCentering"]])) as Record<SetName, unknown>;

interface Mix {
  readonly training: boolean;
  readonly roster: RosterSettings | undefined;
}
const BOOLS = [false, true] as const;
const MIXES: readonly Mix[] = BOOLS.flatMap((training) => [
  { training, roster: undefined },
  ...BOOLS.flatMap((depth) => BOOLS.flatMap((rotation) => BOOLS.map((injuries) => ({ training, roster: { depth, rotation, injuries } })))),
]);
const allOn = (m: Mix): boolean => m.roster !== undefined && m.roster.depth && m.roster.rotation && m.roster.injuries;

/**
 * The spec's table. "M5 on" is read as all three switches, the set it was tuned with; with only some
 * on, training decides. All on without training is left out: the table and "in these franchises AI
 * training starts week 1" say there is no such franchise.
 */
const named = (m: Mix): SetName | null => (allOn(m) ? (m.training ? "roster-play" : null) : m.training ? "training" : "pool");

const nameOf = (centering: unknown): string => Object.entries(CENTERING).find(([, v]) => JSON.stringify(v) === JSON.stringify(centering))?.[0] ?? "none";

/** Asks one bundle for every mix in the order given, then again, and lists every wrong set. */
function wrongSets(order: readonly Mix[]): string[] {
  const bundle: FranchiseData = { ...data };
  const out: string[] = [];
  for (const pass of [1, 2]) {
    for (const m of order) {
      const want = named(m);
      for (const standouts of BOOLS) {
        for (const closeCalls of BOOLS) {
          const kit = franchiseKit(bundle, { standouts, closeCalls, training: m.training, ...(m.roster === undefined ? {} : { roster: m.roster }) });
          const got = nameOf(kit.data.engine.standouts.centering);
          if (want !== null && got !== want) out.push(`pass ${pass} ${JSON.stringify(m)} standouts ${standouts}: ${got}, wanted ${want}`);
        }
      }
    }
  }
  return out;
}

function shuffled<T>(xs: readonly T[], seed: number): T[] {
  const rand = prng(seed);
  const pool = [...xs];
  return xs.map(() => pool.splice(Math.floor(rand() * pool.length), 1)[0] as T);
}

describe("E: each franchise plays with the centering the spec table names", () => {
  it("the three files' centerings differ, so a kit's set can be told from its numbers", () => {
    expect(new Set(Object.values(CENTERING).map((c) => JSON.stringify(c))).size).toBe(3);
  });

  it("every mix of training, depth, rotation and injuries, asked in many orders", () => {
    const orders: (readonly Mix[])[] = [MIXES, [...MIXES].reverse(), ...[1, 2, 3, 4, 5, 6].map((s) => shuffled(MIXES, s))];
    // And with each set asked for first on a fresh bundle.
    for (const set of ["pool", "training", "roster-play"] as const) orders.push([...MIXES].sort((a, b) => Number(named(b) === set) - Number(named(a) === set)));
    expect(MIXES).toHaveLength(18);
    expect(orders.flatMap(wrongSets).slice(0, 5)).toEqual([]);
  });

  it("from the franchise itself: new with everything on (no project named), a training-only save, and neither", () => {
    const opts = { seed: 7961, userTeam: "T00", standouts: true } as const;
    const fresh = value(createFranchise(data, { ...opts, roster: { depth: true, rotation: true, injuries: true } }));
    expect(fresh.training?.project).toBeNull();
    const old = value(createFranchise(data, { ...opts, training: true }));
    const neither = value(createFranchise(data, opts));
    const kitSet = (s: FranchiseState): string => nameOf(stateKit(s, data).data.engine.standouts.centering);
    for (const [s, want] of [[fresh, "roster-play"], [old, "training"], [neither, "pool"], [old, "training"], [fresh, "roster-play"]] as const) expect(kitSet(s)).toBe(want);
    // The same after saving and loading.
    expect([fresh, old, neither].map((s) => kitSet(load(s, data, BUILD_A).state))).toEqual(["roster-play", "training", "pool"]);
  });
});

// ---------------------------------------------------------------- tolerances and tuning seeds

describe("E: the committed tolerances are the spec's table", () => {
  const tolerances = file("data/franchise/m5-balance-tolerances.json");

  it("row by row, with no figure added or left out", () => {
    const abs = (max: number) => ({ kind: "absolute", max });
    const rel = (max: number) => ({ kind: "relative", max });
    const figures = Object.fromEntries(Object.entries(tolerances["figures"] as Record<string, Record<string, unknown>>).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([key]) => key !== "definition"))]));
    expect(figures).toEqual({
      // Points; yards; turnovers per team-game: 0.7; 6; 0.1.
      pointsPerTeamGame: abs(0.7),
      yardsPerTeamGame: abs(6),
      turnoversPerTeamGame: abs(0.1),
      // Sacks, interceptions, 20+ yard runs and catches: 5% each.
      sacks: rel(0.05),
      interceptions: rel(0.05),
      runs20: rel(0.05),
      catches20: rel(0.05),
      // 50+ yard field goals made: 15%.
      fieldGoals50Made: rel(0.15),
      // Home win rate; margin SD: 0.03; 0.7 points.
      homeWinRate: abs(0.03),
      marginSd: abs(0.7),
      // Tagged star plays per game: -20% to +70%.
      starPlays: { kind: "range", min: -0.2, max: 0.7 },
    });
  });

  it("checked on seeds 1 to 20, tuned from 100001", () => {
    expect(tolerances["checkSeeds"]).toEqual({ first: 1, count: 20 });
    expect(tolerances["tuningFirstSeed"]).toBe(100001);
  });

  it("roster-play.json records only tuning seeds, 100001 and up", () => {
    const tuning = file("data/franchise/roster-play.json")["tuning"] as { command: string; seeds: string };
    const range = /seeds (\d+) to (\d+)/.exec(tuning.seeds);
    expect(range).not.toBeNull();
    // Every number standing alone in the seeds line is a seed (M5 is a name, not a number).
    const listed = (tuning.seeds.match(/\b\d+\b/g) ?? []).map(Number);
    expect(listed.filter((n) => n < 100001)).toEqual([]);
    const from = [...tuning.command.matchAll(/--(?:from|first)[ =](\d+)/g)].map((m) => Number(m[1]));
    expect(from.length).toBeGreaterThan(0);
    expect(from.filter((n) => n < 100001)).toEqual([]);
    // Each run that says how many leagues also says where it starts.
    expect(from.length).toBe([...tuning.command.matchAll(/--count[ =]\d+/g)].length);
  });
});
