// Live play spike: a quick yard distribution over a fixed synthetic situation set (not the
// calibration set, which milestone 3's targets work builds): mean, median, SD, stuffed share, the
// 10+, 20+ and 40+ shares, fumble rate, end states and event frequencies. A look, never a gate.
//
//   node --import ./scripts/engine/register.mjs scripts/live/distribution.ts [--plays 20000] [--seed 1]

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateTeam } from "../../packages/sim/src/engine/players";
import { runLiveInsideRun } from "../../packages/sim/src/live/index";
import type { LiveData, LiveFormation, LiveInput } from "../../packages/sim/src/live/index";
import { Rng } from "../../packages/sim/src/rng";
import { parseLiveData } from "../../packages/shared/src/live-schema";
import type { TeamPool } from "../../packages/shared/src/engine";
import { loadGameData, REPO } from "../game/data";

const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : Number(process.argv[i + 1]);
};
const PLAYS = arg("plays", 20000);
const SEED = arg("seed", 1);

const engine = loadGameData().engine;
const read = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const data: LiveData = parseLiveData({ insideRun: read("data/live/inside-run.json"), alignments: read("data/live/alignments.json"), fronts: read("data/live/fronts.json"), why: read("data/live/why.json") }, engine.personnel);
const FORMATIONS: readonly LiveFormation[] = ["shotgun", "underCenter", "pistol", "heavy"];
const PRESETS = Object.keys(engine.personnel.presetPackage);
// Yard lines from the own 20 to the opponent's 20 (where most inside runs are), plus the goal line areas.
const YARD_LINES = [80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 10, 5, 2, 95];
const TEAMS: TeamPool[] = Array.from({ length: 16 }, (_, i) => generateTeam(Rng.fromSeed(7000 + i), engine, `D${i}`));

function input(k: number): LiveInput {
  return {
    seed: SEED * 1000003 + k,
    yardLine100: YARD_LINES[k % YARD_LINES.length] as number,
    down: 1 + (k % 3),
    distance: 1 + ((k * 7) % 10),
    formation: FORMATIONS[k % 4] as LiveFormation,
    preset: PRESETS[Math.floor(k / 4) % PRESETS.length] as string,
    offense: TEAMS[k % 16] as TeamPool,
    defense: TEAMS[(k * 7 + 3) % 16] as TeamPool,
  };
}

const yards: number[] = [];
const ends: Record<string, number> = {};
const evPlays: Record<string, number> = {};
const evCount: Record<string, number> = {};
const lanes: Record<string, number> = {};
let ticks = 0;
let fumbles = 0;
for (let k = 0; k < PLAYS; k++) {
  const i = input(k);
  const r = runLiveInsideRun(i, Rng.fromSeed(i.seed), data, undefined, { record: false });
  yards.push(r.yards);
  ends[r.endState] = (ends[r.endState] ?? 0) + 1;
  ticks += r.ticks;
  const seen = new Set<string>();
  for (const e of r.events) {
    evCount[e.type] = (evCount[e.type] ?? 0) + 1;
    seen.add(e.type);
    if (e.lane) lanes[e.lane] = (lanes[e.lane] ?? 0) + 1;
  }
  for (const t of seen) evPlays[t] = (evPlays[t] ?? 0) + 1;
  if (seen.has("fumble")) fumbles++;
}
const n = yards.length;
const mean = yards.reduce((a, b) => a + b, 0) / n;
const sd = Math.sqrt(yards.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
const sorted = [...yards].sort((a, b) => a - b);
const pct = (f: (y: number) => boolean): string => ((100 * yards.filter(f).length) / n).toFixed(2) + "%";
console.log(`plays ${n} (seed ${SEED}), situation set: ${YARD_LINES.length} yard lines x 4 formations x 13 presets, 16 generated teams`);
console.log(`mean ${mean.toFixed(2)}, median ${sorted[Math.floor(n / 2)]}, SD ${sd.toFixed(2)}, longest ${sorted[n - 1]}, mean ticks ${(ticks / n).toFixed(1)} (${((ticks / n) * 0.05).toFixed(2)} s)`);
console.log(`stuffed (<= 0) ${pct((y) => y <= 0)}, 1-3 ${pct((y) => y >= 1 && y <= 3)}, 4-9 ${pct((y) => y >= 4 && y <= 9)}, 10+ ${pct((y) => y >= 10)}, 20+ ${pct((y) => y >= 20)}, 40+ ${pct((y) => y >= 40)}, fumble ${((100 * fumbles) / n).toFixed(2)}%`);
console.log(`ends: ${Object.entries(ends).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(2)}%`).join(", ")}`);
console.log(`events, share of plays with one (count per play): ${Object.entries(evPlays).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(1)}% (${((evCount[k] ?? 0) / n).toFixed(2)})`).join(", ")}`);
console.log(`lanes at the line: ${Object.entries(lanes).map(([k, v]) => `${k} ${v}`).join(", ")}`);
