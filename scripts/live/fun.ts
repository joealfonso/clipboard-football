// Live play spike, milestone 4: the fun measures F1 to F5 (docs/specs/spike-live-play-sim.md, Fun
// measures; criterion 4.4). Measurement only. The per-play facts, both readings of each loose
// definition and the thresholds are in packages/sim/src/live/fun.ts.
//
//   node --import ./scripts/engine/register.mjs scripts/live/fun.ts [--plays 2000] [--mixed 20000] [--json <file>]
//
// Cases A to D are one situation, call and pair of teams each, seeds 1 to --plays; F1 is gated on
// case A at 2,000 seeds, the event types counted as the decisive event (Joseph, 2026-12-25). The
// spec's first sample, 200 seeds, and the types merely present are printed for reading only, with how
// far a 200-seed yards SD moves from one block of seeds to the next (runs have a long tail, so it
// moves a lot). Case E is a mixed set (4
// formations x 13 presets x 4 spots, 24 teams), and F2 to F5 are gated on it. Case E is the
// milestone 3 playtester's set, rebuilt from the seeds in docs/PLAYTEST_LIVE_M3.md, so the numbers
// compare directly, but for F4's flips: his 310 of 20,000 does not reproduce, ours is defined in
// packages/sim/src/live/fun.ts, and the two are not comparable. Every other row is marked "report
// only" and has no say. Prints everything, then exits 1 if any gated row fails, 2 on bad input.

import { writeFileSync } from "node:fs";
import { generateTeam } from "../../packages/sim/src/engine/players";
import { FUN_CUTS, FUN_IDS, funVerdicts, inspectPlay, motionGates, quantile, sdOf, showGate, summarize, typesOver, varietyGates } from "../../packages/sim/src/live/fun";
import type { FunGate, FunPlay, FunSummary } from "../../packages/sim/src/live/fun";
import { runLiveInsideRun } from "../../packages/sim/src/live/index";
import type { LiveFormation, LiveInput } from "../../packages/sim/src/live/index";
import { exitCode } from "../../packages/sim/src/live/verdict";
import { Rng } from "../../packages/sim/src/rng";
import type { TeamPool } from "../../packages/shared/src/engine";
import { loadGameData } from "../game/data";
import { loadLive } from "./load";

const opt = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const count = (name: string, dflt: number, min: number): number => {
  const v = Number(opt(name) ?? dflt);
  if (!Number.isInteger(v) || v < min) {
    console.error(`--${name} must be a whole number, at least ${min}`);
    process.exit(2);
  }
  return v;
};
/** F1's gated sample on case A, and the least every case plays. */
const F1_SEEDS = 2000;
/** The spec's first F1 sample, report only: too few seeds to settle the yards SD. */
const SMALL_SEEDS = 200;
const PLAYS = count("plays", 2000, F1_SEEDS);
const MIXED = count("mixed", 20000, 2000);
const MIXED_SEED = 5_000_000;
const DRAW_SEED = 77;
const TEAM_SEED = 9100;

const engine = loadGameData().engine;
const data = loadLive(engine);
const tickMs = data.insideRun.clock.tickMs;
const TEAMS: TeamPool[] = Array.from({ length: 24 }, (_, i) => generateTeam(Rng.fromSeed(TEAM_SEED + i), engine, `T${i}`));
const team = (i: number): TeamPool => TEAMS[i] as TeamPool;
const FORMATIONS: readonly LiveFormation[] = ["shotgun", "underCenter", "pistol", "heavy"];
const PRESETS = Object.keys(engine.personnel.presetPackage);
/** Own 25, midfield, the 12 and goal to go at the 4. */
const SPOTS = [75, 50, 12, 4];

type Situation = Omit<LiveInput, "seed" | "offense" | "defense">;
const CASES: readonly { readonly id: string; readonly what: string; readonly s: Situation }[] = [
  { id: "A", what: "midfield, 1st and 10, shotgun against baseCover3", s: { yardLine100: 50, down: 1, distance: 10, formation: "shotgun", preset: "baseCover3" } },
  { id: "B", what: "midfield, 3rd and 1, underCenter against runStuff", s: { yardLine100: 50, down: 3, distance: 1, formation: "underCenter", preset: "runStuff" } },
  { id: "C", what: "goal to go at the 4, heavy against goalLine", s: { yardLine100: 4, down: 1, distance: 4, formation: "heavy", preset: "goalLine" } },
  { id: "D", what: "own 25, 1st and 10, shotgun against nickelCover3", s: { yardLine100: 75, down: 1, distance: 10, formation: "shotgun", preset: "nickelCover3" } },
];

function mixed(k: number): LiveInput {
  const rng = Rng.fromSeed(DRAW_SEED + k);
  const goal = k % 4 === 3;
  const distance = goal ? 4 : 1 + Math.floor(rng.nextFloat() * 10);
  const off = Math.floor(rng.nextFloat() * TEAMS.length);
  let def = Math.floor(rng.nextFloat() * TEAMS.length);
  if (def === off) def = (def + 1) % TEAMS.length;
  return { seed: MIXED_SEED + k, yardLine100: SPOTS[k % 4] as number, down: 1 + (k % 3), distance, formation: FORMATIONS[Math.floor(k / 4) % 4] as LiveFormation, preset: PRESETS[Math.floor(k / 16) % PRESETS.length] as string, offense: team(off), defense: team(def) };
}

function play(i: LiveInput): FunPlay {
  return inspectPlay(runLiveInsideRun(i, Rng.fromSeed(i.seed), data), i, Rng.fromSeed(i.seed), data);
}

const pct = (x: number | undefined, d = 1): string => `${(100 * (x ?? 0)).toFixed(d)}%`;
const secs = (ticks: number): string => `${((ticks * tickMs) / 1000).toFixed(2)} s`;
/** A gated row says pass or FAIL; any other is for reading only. */
const line = (g: FunGate, gated: boolean): string => `  ${gated && g.reportOnly !== true ? (g.pass ? "pass" : "FAIL") : "report only"}  ${g.id} ${g.what}: ${showGate(g)} (${g.limit})`;
const list = (o: Readonly<Partial<Record<string, number>>>, d = 1): string => Object.entries(o).map(([k, v]) => `${k} ${pct(v, d)}`).join(", ");

function events(s: FunSummary): void {
  console.log("  | event type | present | decisive |\n  |---|---|---|");
  for (const t of data.why.order) console.log(`  | ${t} | ${pct(s.present[t])} | ${pct(s.decisive[t])} |`);
  console.log(`  5%+ present, tackle left out: ${typesOver(s.present, data.why, ["tackle"]).join(", ")}`);
  console.log(`  5%+ decisive: ${typesOver(s.decisive, data.why).join(", ")}`);
  console.log(`  lanes, of the ${pct(s.laneKnown)} of plays with a hole or bounce event: ${list(s.lanes)}`);
}

function moments(s: FunSummary): void {
  console.log(`  moments: 95th percentile ${s.momentsP95} a play; blockBeaten ${s.blockBeatenPerPlay.toFixed(2)} a play, of which ${s.blockBeatenRepeatsPerPlay.toFixed(2)} are the same defender beating the same blocker again (${pct(s.blockBeatenRepeatPlays)} of plays have one)`);
}

const YARD_BINS: readonly (readonly [string, number, number])[] = [["0 or less", -Infinity, 0], ["1 to 3", 1, 3], ["4 to 9", 4, 9], ["10+", 10, Infinity]];

function pace(plays: readonly FunPlay[]): void {
  console.log("  | yards gained | plays | median whistle | 5th to 95th | under 2.0 s | median handoff to whistle |\n  |---|---|---|---|---|---|");
  for (const [name, lo, hi] of [...YARD_BINS, ["all", -Infinity, Infinity] as const]) {
    const v = plays.filter((p) => p.yards >= lo && p.yards <= hi);
    if (v.length === 0) continue;
    const t = v.map((p) => p.ticks);
    const after = v.flatMap((p) => (p.handoffTick === null ? [] : [p.ticks - p.handoffTick]));
    console.log(`  | ${name} | ${v.length} | ${secs(quantile(t, 0.5))} | ${secs(quantile(t, 0.05))} to ${secs(quantile(t, 0.95))} | ${pct(t.filter((x) => x * tickMs < 2000).length / v.length)} | ${secs(quantile(after, 0.5))} |`);
  }
}

console.log(`fun measures: teams generated from seeds ${TEAM_SEED} to ${TEAM_SEED + TEAMS.length - 1}; cases A to D: teams 0 (offense) and 1, play seeds 1 to ${PLAYS}; case E: play seeds ${MIXED_SEED} to ${MIXED_SEED + MIXED - 1}, situation draws from seed ${DRAW_SEED} + k`);
console.log(`definitions: idle is under ${FUN_CUTS.idleSpeed} yd/s for over ${FUN_CUTS.idleMs / 1000} s, not in a block or tackle, the wait for the handoff included; moments are holeOpened, cut, brokenTackle, missedTackle, bigHit, blockBeaten`);

const out: Record<string, unknown> = {};
let f1: FunGate[] = [];
for (const c of CASES) {
  const plays = Array.from({ length: PLAYS }, (_, k) => play({ ...c.s, seed: 1 + k, offense: team(0), defense: team(1) }));
  const small = summarize(plays.slice(0, SMALL_SEEDS));
  const f1Sample = summarize(plays.slice(0, F1_SEEDS));
  const s = summarize(plays);
  out[c.id] = { small, f1: f1Sample, all: s };
  if (c.id === "A") f1 = varietyGates(f1Sample, data.why);
  console.log(`\ncase ${c.id}: ${c.what}`);
  console.log(` F1 at ${F1_SEEDS} seeds${c.id === "A" ? " (gated)" : c.id === "C" ? " (the goal line caps the yards, so SD is not a fair test here)" : ""}`);
  for (const g of varietyGates(f1Sample, data.why)) console.log(line(g, c.id === "A"));
  for (const [n, sample] of [[SMALL_SEEDS, small], ...(PLAYS > F1_SEEDS ? [[PLAYS, s] as const] : [])] as const) {
    console.log(` F1 at ${n} seeds`);
    for (const g of varietyGates(sample, data.why)) console.log(line(g, false));
  }
  if (c.id === "A") {
    // Yards only, so the bigger sample is cheap: headless, the same seeds carried on.
    const yards = Array.from({ length: MIXED }, (_, k) => runLiveInsideRun({ ...c.s, seed: 1 + k, offense: team(0), defense: team(1) }, Rng.fromSeed(1 + k), data, undefined, { record: false }).yards);
    const longSd = sdOf(yards);
    const blocks = Array.from({ length: Math.floor(MIXED / SMALL_SEEDS) }, (_, b) => sdOf(yards.slice(b * SMALL_SEEDS, (b + 1) * SMALL_SEEDS)));
    console.log(`  yards SD at ${MIXED} seeds ${longSd.toFixed(2)}; in its ${blocks.length} blocks of ${SMALL_SEEDS} seeds the SD runs ${quantile(blocks, 0.05).toFixed(2)} to ${quantile(blocks, 0.95).toFixed(2)} (5th to 95th percentile), and ${pct(blocks.filter((x) => x >= 3).length / blocks.length)} of the blocks reach 3.0`);
  }
  events(s);
  console.log(` F2 to F5 at ${PLAYS} seeds`);
  for (const g of motionGates(s, tickMs)) console.log(line(g, false));
  moments(s);
  pace(plays);
}

const plays = Array.from({ length: MIXED }, (_, k) => play(mixed(k)));
const s = summarize(plays);
out["E"] = { all: s };
const f2to5 = motionGates(s, tickMs);
console.log(`\ncase E: mixed set, ${MIXED} plays (F2 to F5 gated)`);
console.log(` F1's numbers on the mixed set, for reference: yards SD ${s.yardsSd.toFixed(2)}`);
events(s);
console.log(" F2 to F5");
for (const g of f2to5) console.log(line(g, true));
moments(s);
console.log(`  plays with an idle player, by position: ${list(s.idleByPosition, 2)}`);
console.log(`  flips: most in a play ${s.flipsMax}; tackles ${s.tackles}`);
pace(plays);

const verdicts = funVerdicts([...f1, ...f2to5]);
console.log(`\nverdicts (F1 on case A at ${F1_SEEDS} seeds, F2 to F5 on case E)`);
for (const v of verdicts) console.log(`  ${v.id} ${v.status === "pass" ? "pass" : v.status.toUpperCase()}: ${v.text}`);
const json = opt("json");
if (json !== undefined) writeFileSync(json, JSON.stringify(out));
process.exit(exitCode(FUN_IDS, verdicts));
