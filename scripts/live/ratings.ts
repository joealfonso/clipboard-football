// Live play spike, milestone 4: the ratings and calls checks K1 to K8
// (docs/specs/spike-live-play-sim.md, Ratings and calls checks; criterion 4.1). Measurement only.
// The arithmetic is in packages/sim/src/live/ratings.ts.
//
//   node --import ./scripts/engine/register.mjs scripts/live/ratings.ts [--plays <n>] [--workers 4] [--team-seed <n>] [--json <file>]
//
// Every arm plays the same in-sample situations (2016-2023, each real play once: 50,482), with the
// same generated teams and seeds as replay.ts's harness at K = 1, so two arms differ only in the
// swapped rating or the forced preset. A swap sets the rating for every such player to the 10th or
// the 90th percentile of the ratings curve. The engine's reference for K1 and K4 is resolvePlay on
// the same situations, teams and swaps, 4 plays each. --plays takes an even spread of that many
// situations (at least 20,000). --team-seed draws other teams, to see how far a number leans on the 32
// it was measured with (the intervals do not cover that). Prints everything, then exits 1 if any check fails (a check whose
// two readings disagree counts as failed), 2 on bad input. K9 is replay.ts.

import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { createEngine } from "../../packages/sim/src/engine/resolve";
import { curveAt } from "../../packages/sim/src/engine/players";
import type { GameState } from "../../packages/sim/src/game/types";
import { harnessInput } from "../../packages/sim/src/live/calibrate";
import { runLiveInsideRun } from "../../packages/sim/src/live/index";
import type { LiveData, LiveInput, ReplaySituation } from "../../packages/sim/src/live/index";
import { boxGap, boxVerdict, cellVerdict, classChanges, elusiveVerdict, inClass, lineVerdict, meanOf, paired, RATING_IDS, relativeChange, showPp as pp, showYd as yd, signOf, speedVerdict, splitChange, swapRatings, tacklingVerdict, visibleClass, visibleVerdict, YARD_CLASSES } from "../../packages/sim/src/live/ratings";
import type { BoxGap, CellChanges, Diff, RatingSwap } from "../../packages/sim/src/live/ratings";
import { exitCode, type Verdict } from "../../packages/sim/src/live/verdict";
import type { EngineData, TeamPool } from "../../packages/shared/src/engine";
import { loadGameData } from "../game/data";
import { loadInsample, loadLive } from "./load";

const MIN_PLAYS = 20000;
/** Engine plays per situation, as the replay's K. */
const ENGINE_K = 4;

const LINE = ["OL", "TE"];
const SWAPS: Readonly<Record<string, { readonly what: string; readonly swaps: readonly RatingSwap[] }>> = {
  K1: { what: "OL and TE run block and Strength", swaps: [{ positions: LINE, rating: "runBlock" }, { positions: LINE, rating: "strength" }] },
  K3: { what: "RB elusiveness and Agility", swaps: [{ positions: ["RB"], rating: "elusiveness" }, { positions: ["RB"], rating: "agility" }] },
  K4: { what: "DL run stop and Strength", swaps: [{ positions: ["DL"], rating: "runStop" }, { positions: ["DL"], rating: "strength" }] },
  "OL.runBlock": { what: "OL and TE run block", swaps: [{ positions: LINE, rating: "runBlock" }] },
  "OL.strength": { what: "OL and TE Strength", swaps: [{ positions: LINE, rating: "strength" }] },
  "RB.speed": { what: "RB Speed", swaps: [{ positions: ["RB"], rating: "speed" }] },
  "RB.elusiveness": { what: "RB elusiveness", swaps: [{ positions: ["RB"], rating: "elusiveness" }] },
  "RB.agility": { what: "RB Agility", swaps: [{ positions: ["RB"], rating: "agility" }] },
  "DL.runStop": { what: "DL run stop", swaps: [{ positions: ["DL"], rating: "runStop" }] },
  "DL.strength": { what: "DL Strength", swaps: [{ positions: ["DL"], rating: "strength" }] },
  "LB.tackling": { what: "LB tackling", swaps: [{ positions: ["LB"], rating: "tackling" }] },
};
const SINGLES = Object.keys(SWAPS).filter((k) => k.includes("."));

interface Arm {
  readonly id: string;
  /** The swapped rating and its value; absent: the teams as generated. */
  readonly swaps?: readonly RatingSwap[];
  readonly value?: number;
  /** A preset forced on every play; absent: drawn from the situation's shares. */
  readonly preset?: string;
}

interface Setup {
  readonly engine: EngineData;
  readonly data: LiveData;
  readonly set: ReturnType<typeof loadInsample>;
  /** One entry per real play in the sample: its situation and its index in the whole set. */
  readonly plays: readonly { readonly s: ReplaySituation; readonly i: number }[];
  readonly arms: readonly Arm[];
  readonly lo: number;
  readonly hi: number;
}

function setup(limit: number, teamSeed: number | undefined): Setup {
  const engine = loadGameData().engine;
  const set = loadInsample(engine, teamSeed);
  const all: { s: ReplaySituation; i: number }[] = [];
  for (const s of set.situations) for (let c = 0; c < s.count; c++) all.push({ s, i: all.length });
  const n = Math.min(limit, all.length);
  const plays = Array.from({ length: n }, (_, k) => all[Math.floor((k * all.length) / n)] as { s: ReplaySituation; i: number });
  const lo = curveAt(engine.ratings.curve, 0.1);
  const hi = curveAt(engine.ratings.curve, 0.9);
  const arms: Arm[] = [{ id: "control" }];
  for (const [id, x] of Object.entries(SWAPS)) arms.push({ id: `${id}.lo`, swaps: x.swaps, value: lo }, { id: `${id}.hi`, swaps: x.swaps, value: hi });
  for (const p of set.presets) arms.push({ id: `preset.${p}`, preset: p });
  return { engine, data: loadLive(engine), set, plays, arms, lo, hi };
}

interface Job {
  readonly limit: number;
  readonly teamSeed: number | undefined;
  readonly from: number;
  readonly to: number;
}
/** Per arm: the live sim's yards and its broken plus missed tackles, one per play; the engine's yards, ENGINE_K per play (NaN: no play), swap arms only. */
interface ArmResult {
  readonly yards: Float32Array;
  readonly beaten: Float32Array;
  readonly engine: Float32Array | null;
}

/** An early, tied, neutral scrimmage state at the play's spot: the situation set keeps no clock or score. */
function stateFor(input: LiveInput, rules: EngineData["rules"]): GameState {
  return {
    rules: { id: rules.id, hash: "ratings" }, seed: 0, gameType: "regularSeason", period: 1, clock: 600, clockRunning: false, playClock: rules.clock.playClockAfterPlay,
    phase: "scrimmage", possession: "home", spot: 100 - input.yardLine100, down: input.down, distance: Math.min(input.distance, input.yardLine100), goalToGo: input.yardLine100 <= input.distance,
    trySpots: null, safetyKick: false, score: { home: 0, away: 0 }, timeouts: { home: 3, away: 3 }, timeoutsThisDeadBall: { home: 0, away: 0 }, twoMinuteWarningDone: false, untimedDown: false,
    toss: { winner: "home", choice: "defer", secondHalfReceiver: "home" }, overtime: null, playCount: 0, result: null,
  };
}

function runJob(job: Job): ArmResult[] {
  const { engine, data, set, plays, arms } = setup(job.limit, job.teamSeed);
  const mine = plays.slice(job.from, job.to);
  const resolve = createEngine(engine);
  return arms.map((arm) => {
    const teams: readonly TeamPool[] = arm.swaps === undefined ? set.teams : set.teams.map((t) => swapRatings(t, arm.swaps as readonly RatingSwap[], arm.value as number));
    // A forced preset keeps the harness's one draw for it, so the rest of the play has the same seed.
    const only = arm.preset === undefined ? null : set.presets.map((p) => (p === arm.preset ? 1 : 0));
    const sit = (s: ReplaySituation): ReplaySituation => (only === null ? s : { ...s, shares: only });
    const yards = new Float32Array(mine.length);
    const beaten = new Float32Array(mine.length);
    mine.forEach(({ s, i }, n) => {
      const { input, rng } = harnessInput(sit(s), i, 0, { presets: set.presets, k: 1, seed: set.seed, teams });
      const r = runLiveInsideRun(input, rng, data, undefined, { record: false });
      yards[n] = r.yards;
      beaten[n] = r.events.reduce((c, e) => c + (e.type === "brokenTackle" || e.type === "missedTackle" ? 1 : 0), 0);
    });
    if (arm.preset !== undefined) return { yards, beaten, engine: null };
    const out = new Float32Array(mine.length * ENGINE_K);
    mine.forEach(({ s, i }, n) => {
      for (let j = 0; j < ENGINE_K; j++) {
        const { input, rng } = harnessInput(s, i, j, { presets: set.presets, k: ENGINE_K, seed: set.seed, teams });
        const p = resolve(stateFor(input, engine.rules), { call: "insideRun", formation: input.formation }, input.preset, { home: input.offense, away: input.defense }, rng);
        // The yards drawn before any foul, as the engine's own validation reads them; never past the goal line.
        const y = p.kind === "noPlay" ? undefined : p.detail?.["sampledYards"];
        out[n * ENGINE_K + j] = typeof y === "number" ? Math.min(y, input.yardLine100) : Number.NaN;
      }
    });
    return { yards, beaten, engine: out };
  });
}

if (!isMainThread) {
  parentPort?.postMessage(runJob(workerData as Job));
} else {
  await main();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const opt = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const limit = Number(opt("plays") ?? Number.MAX_SAFE_INTEGER);
  const workers = Number(opt("workers") ?? Math.max(1, availableParallelism()));
  const teamSeed = opt("team-seed") === undefined ? undefined : Number(opt("team-seed"));
  if ((teamSeed !== undefined && !Number.isInteger(teamSeed)) || !Number.isInteger(limit) || limit < MIN_PLAYS || !Number.isInteger(workers) || workers < 1) {
    console.error(`--plays must be a whole number, at least ${MIN_PLAYS}, --workers at least 1 and --team-seed a whole number`);
    process.exit(2);
  }
  const { set, plays, arms, lo, hi, engine, data } = setup(limit, teamSeed);
  const n = plays.length;
  const started = process.hrtime.bigint();
  const parts = await Promise.all(
    Array.from({ length: workers }, (_, w) =>
      new Promise<ArmResult[]>((resolve, reject) => {
        const job: Job = { limit, teamSeed, from: Math.floor((w * n) / workers), to: Math.floor(((w + 1) * n) / workers) };
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.once("message", resolve);
        worker.once("error", reject);
      }),
    ),
  );
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  const join = (a: number, f: (r: ArmResult) => Float32Array | null): number[] => parts.flatMap((p) => [...(f(p[a] as ArmResult) ?? [])]);
  const got = new Map(arms.map((a, k) => [a.id, { yards: join(k, (r) => r.yards), beaten: join(k, (r) => r.beaten), engine: join(k, (r) => r.engine) }]));
  const arm = (id: string): { yards: number[]; beaten: number[]; engine: number[] } => got.get(id) as { yards: number[]; beaten: number[]; engine: number[] };

  const stuffed = (y: number): number => (y <= 0 ? 1 : 0);
  const atLeast = (v: number) => (y: number): number => (y >= v ? 1 : 0);
  const swing = (id: string, f?: (y: number) => number): Diff => paired(arm(`${id}.lo`).yards, arm(`${id}.hi`).yards, f);
  const engineSwing = (id: string, f?: (y: number) => number): Diff => paired(arm(`${id}.lo`).engine, arm(`${id}.hi`).engine, f);
  const signed = (x: number, d: number): string => `${x >= 0 ? "+" : ""}${x.toFixed(d)}`;
  const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;

  console.log(`ratings and calls checks: ${n} in-sample situations an arm (${set.targets.seasons[0]}-${set.targets.seasons[set.targets.seasons.length - 1]}), ${arms.length} arms, seed ${set.seed} + the play's index, ${set.teams.length} generated teams from seed ${teamSeed ?? set.seed}; engine reference ${n} x ${ENGINE_K} plays an arm; ${workers} workers, ${seconds.toFixed(0)} s`);
  console.log(`swaps: every such player at ${lo} (10th percentile) against ${hi} (90th); changes are 90th less 10th, paired, with 95% intervals (for these ${set.teams.length} teams)`);
  const c = arm("control");
  console.log(`control (teams as generated): live mean ${meanOf(c.yards).toFixed(2)}, stuffed ${pct(meanOf(c.yards, stuffed))}; engine mean ${meanOf(c.engine).toFixed(2)}, stuffed ${pct(meanOf(c.engine, stuffed))}`);

  const verdicts: Verdict[] = [];

  // K1 and K4: the line, against the engine's own change.
  for (const [id, sign] of [["K1", 1], ["K4", -1]] as const) {
    const m = swing(id);
    const st = swing(id, stuffed);
    const em = engineSwing(id);
    const est = engineSwing(id, stuffed);
    const ratio = m.diff / em.diff;
    console.log(`\n${id}, ${SWAPS[id]?.what}: live mean ${yd(m)}, stuffed ${pp(st)}; engine mean ${yd(em)}, stuffed ${pp(est)}; mean ratio ${ratio.toFixed(2)}x, stuffed ratio ${(st.diff / est.diff).toFixed(2)}x`);
    for (const [who, a, b] of [["live", arm(`${id}.lo`).yards, arm(`${id}.hi`).yards], ["engine", arm(`${id}.lo`).engine, arm(`${id}.hi`).engine]] as const) {
      const cc = classChanges(a, b);
      const sp = splitChange(cc);
      console.log(`  ${who}\n  | class | 10th | 90th | change | mean yards inside, 10th to 90th | adds to the mean |\n  |---|---|---|---|---|---|`);
      for (const x of cc) console.log(`  | ${x.id} | ${pct(x.lo)} | ${pct(x.hi)} | ${pp(x.change)} | ${x.yardsLo.toFixed(2)} to ${x.yardsHi.toFixed(2)} | ${signed(x.adds, 2)} yd |`);
      console.log(`  plays changing class ${signed(sp.between, 2)} yd, plays longer or shorter inside a class ${signed(sp.inside, 2)} yd`);
    }
    verdicts.push(lineVerdict(id, sign, { mean: m, stuffed: st, engineMean: em }));
  }

  // K2, K3, K5.
  verdicts.push(speedVerdict(swing("RB.speed", atLeast(20))));
  verdicts.push(elusiveVerdict(swing("K3", stuffed), paired(arm("K3.lo").beaten, arm("K3.hi").beaten)));
  verdicts.push(tacklingVerdict(swing("LB.tackling", atLeast(10))));

  // K6: one rating at a time.
  const minRelative = engine.ratings.minRelativeEffect;
  const singles = SINGLES.map((id) => ({ id, what: SWAPS[id]?.what ?? id, changes: classChanges(arm(`${id}.lo`).yards, arm(`${id}.hi`).yards) }));
  console.log(`\nK6, one rating at a time (* the interval holds 0; % is the change over the average of the two shares, the engine's D6 size, at least ${100 * minRelative}% to count)\n  | rating | mean | ${YARD_CLASSES.map((x) => x.id).join(" | ")} | broken plus missed | largest visible | engine mean | ratio |\n  |---|---|${YARD_CLASSES.map(() => "---|").join("")}---|---|---|---|`);
  const star = (d: Diff): string => (signOf(d) === 0 ? "*" : "");
  for (const { id, what, changes } of singles) {
    const m = swing(id);
    const b = paired(arm(`${id}.lo`).beaten, arm(`${id}.hi`).beaten);
    const em = engineSwing(id);
    const best = visibleClass(changes, minRelative);
    console.log(`  | ${what} | ${yd(m)}${star(m)} | ${changes.map((x) => `${pp(x.change)}${star(x.change)}, ${pct(relativeChange(x.lo, x.hi))}`).join(" | ")} | ${signed(b.diff, 3)}${star(b)} | ${best === null ? "none" : `${best.id}, ${pct(best.relative)}`} | ${yd(em)}${star(em)} | ${signOf(em) === 0 ? "-" : `${(m.diff / em.diff).toFixed(1)}x`} |`);
  }
  verdicts.push(visibleVerdict(singles, minRelative));

  // K7: the box count.
  const presetYards = (p: string): number[] => arm(`preset.${p}`).yards;
  const inBox = (b: number): string[] => set.presets.filter((p) => data.fronts.presets[p]?.box === b);
  const eight = inBox(8);
  const six = inBox(6);
  const box = set.targets.defendersInBox;
  const real = box.eightVsSix;
  if (real === null) throw new Error("targets.insample.json has no eightVsSix gap");
  const dims = engine.caller.config.dimensions;
  const label = (dim: string, v: number): string => {
    const d = dims[dim];
    if (d?.type !== "range") throw new Error(`caller config has no range ${dim}`);
    const hit = d.buckets.find((x) => (x.min === null || v >= x.min) && (x.max === null || v <= x.max));
    if (hit === undefined) throw new Error(`${dim} has no bucket for ${v}`);
    return hit.label;
  };
  const binOf = (k: number): string => {
    const s = (plays[k] as (typeof plays)[number]).s;
    return `${s.down}|${label("dist3", s.distance)}|${label("zone3", s.yardLine100)}`;
  };
  const cellN = new Map<string, Map<number, number>>();
  for (const x of box.cells) {
    const key = `${x["b_down"]}|${x["b_dist3"]}|${x["b_zone3"]}`;
    const m = cellN.get(key) ?? new Map<number, number>();
    m.set(Number(x["box"]), Number(x["n"]));
    cellN.set(key, m);
  }
  const weight = new Map([...cellN].map(([key, m]) => [key, Math.min(m.get(6) ?? 0, m.get(8) ?? 0)]));
  const total = [...weight.values()].reduce((a, b) => a + b, 0);
  if (total !== real.weight) throw new Error(`the bins' weights add up to ${total}, the real gap's to ${real.weight}`);
  console.log(`\nK7, 8 in the box (${eight.join(", ")}) less 6 (${six.join(", ")}); real: stuffed ${signed(100 * real.stuffed, 2)} pp, 4 to 9 ${signed(100 * real.r4to9, 2)} pp, mean ${signed(real.mean, 2)} yd`);
  console.log("  | reading | stuffed | x real | 4 to 9 | x real | mean | x real | bins left out | real weight left out |\n  |---|---|---|---|---|---|---|---|---|");
  const boxRow = (name: string, g: BoxGap): void => {
    console.log(`  | ${name} | ${pp(g.stuffed)} | ${(g.stuffed.diff / real.stuffed).toFixed(2)} | ${pp(g.r4to9)} | ${(g.r4to9.diff / real.r4to9).toFixed(2)} | ${yd(g.mean)} | ${(g.mean.diff / real.mean).toFixed(2)} | ${g.leftOut.bins} | ${(100 * g.leftOut.weight).toFixed(2)}% |`);
  };
  const bins = { of: binOf, weight };
  const flat = boxGap(eight.map(presetYards), six.map(presetYards));
  const matched = boxGap(eight.map(presetYards), six.map(presetYards), bins);
  boxRow("every situation once (playtester)", flat);
  boxRow("the real gap's situation bins and weights", matched);
  for (const e of eight) boxRow(`${e} alone less the six, real weights`, boxGap([presetYards(e)], six.map(presetYards), bins));
  boxRow("runStuff less nickelCover3, every situation once", boxGap([presetYards("runStuff")], [presetYards("nickelCover3")]));
  verdicts.push(boxVerdict(flat, matched, real));

  // K8: the documented run cells, against Base Cover 3 and against the defense caller's own mix.
  const r4to19 = inClass({ min: 4, max: 19 });
  console.log("\nK8, each preset on every situation, changes against Base Cover 3 and against the drawn mix (* the interval holds 0)\n  | preset | box | mean | stuffed | 4 to 19 | stuffed less Base Cover 3 | 4 to 19 less Base Cover 3 | stuffed less the mix | 4 to 19 less the mix |\n  |---|---|---|---|---|---|---|---|---|");
  const refs = [presetYards("baseCover3"), c.yards] as const;
  for (const p of set.presets) {
    const y = presetYards(p);
    const cells = refs.flatMap((r) => [paired(r, y, stuffed), paired(r, y, r4to19)]).map((d) => (d.diff === 0 && d.half === 0 ? "-" : `${pp(d)}${star(d)}`));
    console.log(`  | ${p} | ${data.fronts.presets[p]?.box} | ${meanOf(y).toFixed(2)} | ${pct(meanOf(y, stuffed))} | ${pct(meanOf(y, r4to19))} | ${cells.join(" | ")} |`);
  }
  const against = (r: readonly number[]): CellChanges => Object.fromEntries(set.presets.map((p) => [p, { stuffed: paired(r, presetYards(p), stuffed), r4to19: paired(r, presetYards(p), r4to19) }]));
  verdicts.push(cellVerdict(against(refs[0]), against(refs[1])));

  verdicts.sort((a, b) => (a.id < b.id ? -1 : 1));
  console.log("\nverdicts (a split counts as failed)");
  for (const v of verdicts) console.log(`  ${v.id} ${v.status === "pass" ? "pass" : v.status.toUpperCase()}: ${v.text}`);
  const json = opt("json");
  if (json !== undefined) writeFileSync(json, JSON.stringify({ n, seed: set.seed, verdicts }));
  process.exit(exitCode(RATING_IDS, verdicts));
}
