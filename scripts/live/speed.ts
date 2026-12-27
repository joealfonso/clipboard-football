// Live play spike speed (docs/specs/spike-live-play-sim.md, Speed; milestone 1 criterion 1.8):
// microseconds per inside run in two modes, headless (events only) and recorded (the full per-tick
// record for the viewer), with the projections the spec asks for. Results go in docs/PERF.md.
//
//   node --import ./scripts/engine/register.mjs scripts/live/speed.ts [--plays 100000] [--warmup 2000]
//
// Milestone 1 has no in-sample situation set yet (milestone 3 builds it from the pipeline), so the
// plays cycle a fixed synthetic set: the 4 formations x 13 presets, 13 yard lines from the 1 to the
// 99, and 16 generated league-average teams. Each play is timed alone with performance.now().

import { cpus, loadavg } from "node:os";
import { generateTeam } from "../../packages/sim/src/engine/players";
import { runLiveInsideRun } from "../../packages/sim/src/live/index";
import type { LiveData, LiveFormation, LiveInput } from "../../packages/sim/src/live/index";
import { Rng } from "../../packages/sim/src/rng";
import { parseLiveData } from "../../packages/shared/src/live-schema";
import type { TeamPool } from "../../packages/shared/src/engine";
import { loadGameData, REPO } from "../game/data";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : Number(process.argv[i + 1]);
};
const PLAYS = arg("plays", 100000);
const WARMUP = arg("warmup", 2000);

const engine = loadGameData().engine;
const read = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const data: LiveData = parseLiveData({ insideRun: read("data/live/inside-run.json"), alignments: read("data/live/alignments.json"), fronts: read("data/live/fronts.json"), why: read("data/live/why.json") }, engine.personnel);

const FORMATIONS: readonly LiveFormation[] = ["shotgun", "underCenter", "pistol", "heavy"];
const PRESETS = Object.keys(engine.personnel.presetPackage);
const YARD_LINES = [1, 2, 5, 9, 15, 25, 38, 50, 63, 75, 88, 95, 99];
const TEAMS: TeamPool[] = Array.from({ length: 16 }, (_, i) => generateTeam(Rng.fromSeed(7000 + i), engine, `S${i}`));

function input(k: number): LiveInput {
  return {
    seed: 100000 + k,
    yardLine100: YARD_LINES[k % YARD_LINES.length] as number,
    down: 1 + (k % 4),
    distance: 1 + (k % 10),
    formation: FORMATIONS[k % 4] as LiveFormation,
    preset: PRESETS[Math.floor(k / 4) % PRESETS.length] as string,
    offense: TEAMS[k % 16] as TeamPool,
    defense: TEAMS[(k * 7 + 3) % 16] as TeamPool,
  };
}

interface Result {
  readonly mean: number;
  readonly median: number;
  readonly p99: number;
  readonly max: number;
  readonly ticks: number;
  readonly perTick: number;
}

function measure(record: boolean): Result {
  for (let k = 0; k < WARMUP; k++) {
    const i = input(k);
    runLiveInsideRun(i, Rng.fromSeed(i.seed), data, undefined, { record });
  }
  const us = new Float64Array(PLAYS);
  let ticks = 0;
  for (let k = 0; k < PLAYS; k++) {
    const i = input(k);
    const t0 = performance.now();
    const r = runLiveInsideRun(i, Rng.fromSeed(i.seed), data, undefined, { record });
    us[k] = (performance.now() - t0) * 1000;
    ticks += r.ticks;
  }
  const mean = us.reduce((a, b) => a + b, 0) / PLAYS;
  const sorted = us.slice().sort();
  const meanTicks = ticks / PLAYS;
  return { mean, median: sorted[Math.floor(PLAYS / 2)] as number, p99: sorted[Math.floor(PLAYS * 0.99)] as number, max: sorted[PLAYS - 1] as number, ticks: meanTicks, perTick: mean / meanTicks };
}

const f = (x: number, d = 1): string => x.toFixed(d);
console.log(`machine: ${cpus()[0]?.model ?? "?"} (${process.platform} ${process.arch}), ${cpus().length} cores, Node ${process.version}, load average ${loadavg().map((l) => f(l, 2)).join(" / ")}`);
console.log(`plays: ${PLAYS} per mode after ${WARMUP} warm-up plays; synthetic situation set (4 formations x 13 presets x 13 yard lines, 16 generated teams)`);
for (const [name, record] of [["headless", false], ["recorded", true]] as const) {
  const r = measure(record);
  console.log(`${name}: mean ${f(r.mean)} us, median ${f(r.median)} us, p99 ${f(r.p99)} us, max ${f(r.max)} us per play; ${f(r.ticks)} ticks per play (${f((r.ticks * data.insideRun.clock.tickMs) / 1000, 2)} s), ${f(r.perTick, 2)} us per tick`);
  if (!record) {
    const snaps = 150;
    const season = (285 * snaps * r.mean) / 1e6;
    const tenK = (10000 * snaps * r.mean) / 1e6;
    console.log(`  projection, every snap at this cost: ${f((snaps * r.mean) / 1000, 1)} ms per game, ${f(season, 1)} s per season (285 games x ${snaps} snaps), ${f(tenK / 60, 1)} min per 10,000 games; passes priced at 2x: ${f(season * 2, 1)} s per season, ${f((tenK * 2) / 60, 1)} min per 10,000 games`);
    const real = 60;
    console.log(`  at ${real} ticks per play (3.0 s, the top of the spec's 2.0 to 3.0 s pace band): ${f(r.perTick * real)} us per play, ${f((285 * snaps * r.perTick * real) / 1e6, 1)} s per season, ${f((10000 * snaps * r.perTick * real) / 6e7, 1)} min per 10,000 games`);
  }
}
