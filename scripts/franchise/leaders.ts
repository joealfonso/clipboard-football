// Season leaders with everything on (standouts, depth, rotation, injuries, training), as a new
// franchise plays. The league rates in balance.ts can be right while one man gets too much of them:
// this checks the sack and interception leaders against data/franchise/m5-leader-tolerances.json. Simulated leagues only.
//
//   R="node --import ./scripts/engine/register.mjs scripts/franchise/leaders.ts"
//   $R check [--first 1] [--count 20] [--jobs 4]              the shipped data; exit code 1 when a row fails
//   $R tune --name interceptorTilt --tilts 0.03,0.01 [--first 100001] [--count 8]   tries other values of one of roster-play.json's credit tilts (tuning seeds only)
//
// All 32 teams train by the AI rule (records.ts). `results` hashes every game's final score: it is the
// same at every tilt, because the credit names players and decides nothing.

import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import type { FranchiseData } from "../../packages/shared/src/franchise";
import { namedSeasonLine, simFranchiseTo } from "../../packages/sim/src/franchise/index";
import { sha256 } from "../game/data";
import { loadFranchise, readJson } from "./data";
import { league } from "./records";
import { must } from "./season";

const TOLERANCES = "data/franchise/m5-leader-tolerances.json";

interface Tolerances {
  readonly checkSeeds: { readonly first: number; readonly count: number };
  readonly tuningFirstSeed: number;
  readonly figures: Readonly<Record<string, { readonly min: number; readonly max: number }>>;
}

interface Season {
  readonly seed: number;
  /** The credit block it was played with. */
  readonly credit: string;
  readonly results: string;
  /** Every man with a sack, most first. */
  readonly sacks: readonly number[];
  /** The most any man has of his own team's sacks. */
  readonly share: number;
  /** Every man with an interception, most first. */
  readonly interceptions: readonly number[];
}

type Tilt = "sackerTilt" | "interceptorTilt";
interface Work {
  readonly seed: number;
  /** One tilt changed from the shipped data; null: the shipped data. */
  readonly change: { readonly name: Tilt; readonly value: number } | null;
}

function play(plain: FranchiseData, { seed, change }: Work): Season {
  if (plain.rosterPlay === undefined) throw new Error("no roster-play.json");
  const credit = { ...plain.rosterPlay.credit, ...(change === null ? {} : { [change.name]: change.value }) };
  const data: FranchiseData = { ...plain, rosterPlay: { ...plain.rosterPlay, credit } };
  const run = must(simFranchiseTo(league(data, seed, "on"), data, data.schedule.weeks + 1), `seed ${seed}`);
  if (run.failed !== null) throw new Error(`seed ${seed}: ${run.failed.gameId} threw: ${run.failed.message}`);
  const s = run.state;
  const team = new Map(Object.entries(s.rosters).flatMap(([t, ids]) => ids.map((id) => [id, t] as const)));
  const men = Object.entries(s.lines ?? {}).map(([id, stored]) => ({ team: team.get(id), line: namedSeasonLine(stored).defense }));
  const byTeam = new Map<string | undefined, number>();
  for (const m of men) byTeam.set(m.team, (byTeam.get(m.team) ?? 0) + (m.line?.sacks ?? 0));
  return {
    seed,
    credit: JSON.stringify(credit),
    results: sha256(JSON.stringify(s.season.results.map((r) => [r.gameId, r.score]))).slice(0, 12),
    sacks: most(men.map((m) => m.line?.sacks ?? 0)),
    share: Math.max(...men.map((m) => (m.line?.sacks ?? 0) / Math.max(1, byTeam.get(m.team) ?? 0))),
    interceptions: most(men.map((m) => m.line?.interceptions ?? 0)),
  };
}

const most = (xs: readonly number[]): number[] => xs.filter((x) => x > 0).sort((a, b) => b - a);
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: readonly number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  return ((v[Math.floor((v.length - 1) / 2)] as number) + (v[Math.ceil((v.length - 1) / 2)] as number)) / 2;
};

const READ: Readonly<Record<string, (rows: readonly Season[]) => number>> = {
  leaderMedian: (rows) => median(rows.map((r) => r.sacks[0] ?? 0)),
  leaderMost: (rows) => Math.max(...rows.map((r) => r.sacks[0] ?? 0)),
  men15PerSeason: (rows) => mean(rows.map((r) => r.sacks.filter((x) => x >= 15).length)),
  men10PerSeason: (rows) => mean(rows.map((r) => r.sacks.filter((x) => x >= 10).length)),
  interceptionLeaderMedian: (rows) => median(rows.map((r) => r.interceptions[0] ?? 0)),
  interceptionLeaderMost: (rows) => Math.max(...rows.map((r) => r.interceptions[0] ?? 0)),
  interceptors7PerSeason: (rows) => mean(rows.map((r) => r.interceptions.filter((x) => x >= 7).length)),
  interceptors5PerSeason: (rows) => mean(rows.map((r) => r.interceptions.filter((x) => x >= 5).length)),
};

function report(rows: readonly Season[], tolerances: Tolerances): boolean {
  let pass = true;
  console.log(`\n${rows[0]?.credit}. Results ${sha256(rows.map((r) => r.results).join()).slice(0, 12)}.\n| Figure | Value | Allowed | Result |\n| --- | --- | --- | --- |`);
  for (const [name, { min, max }] of Object.entries(tolerances.figures)) {
    const read = READ[name];
    if (read === undefined) throw new Error(`${TOLERANCES} names ${name}, which this script does not read`);
    const x = read(rows);
    const good = x >= min && x <= max;
    pass &&= good;
    console.log(`| ${name} | ${x.toFixed(2)} | ${min} to ${max} | ${good ? "pass" : "FAIL"} |`);
  }
  console.log(`Sack leaders by seed: ${rows.map((r) => r.sacks[0]).join(", ")}. Most of a team's sacks: median ${median(rows.map((r) => r.share)).toFixed(2)}, top ${Math.max(...rows.map((r) => r.share)).toFixed(2)}. Interception leaders: ${rows.map((r) => r.interceptions[0]).join(", ")}.`);
  return pass;
}

async function main(): Promise<void> {
  const [mode, ...args] = process.argv.slice(2);
  if (mode !== "check" && mode !== "tune") throw new Error("usage: leaders.ts check | tune (see the file's head)");
  const text = (name: string): string | undefined => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const tolerances = readJson(TOLERANCES) as Tolerances;
  const first = Number(text("first") ?? (mode === "check" ? tolerances.checkSeeds.first : tolerances.tuningFirstSeed));
  const count = Number(text("count") ?? (mode === "check" ? tolerances.checkSeeds.count : 8));
  const jobs = Number(text("jobs") ?? 4);
  const name = text("name");
  const changes = mode === "check" ? [null] : (text("tilts") ?? "").split(",").map((x) => ({ name: name as Tilt, value: Number(x) }));
  if (![first, count, jobs].every((x) => Number.isInteger(x) && x >= 1)) throw new Error("--first, --count and --jobs need whole numbers, 1 or more");
  if (mode === "tune" && (first < tolerances.tuningFirstSeed || text("tilts") === undefined || (name !== "sackerTilt" && name !== "interceptorTilt") || changes.some((x) => !((x?.value ?? -1) >= 0)))) throw new Error(`tune needs --name (sackerTilt or interceptorTilt) and --tilts, and reads seeds ${tolerances.tuningFirstSeed} and up only`);
  const work = changes.flatMap((change) => Array.from({ length: count }, (_, i): Work => ({ seed: first + i, change })));
  const done: Season[] = [];
  await Promise.all(Array.from({ length: Math.min(jobs, work.length) }, (_, j) => new Promise<void>((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: work.filter((_w, i) => i % jobs === j) });
    w.on("message", (m: Season) => done.push(m));
    w.on("error", reject);
    w.on("exit", () => resolve());
  })));
  if (done.length !== work.length) throw new Error("a worker stopped early");
  console.log(`Seeds ${first} to ${first + count - 1}, everything on.`);
  for (const credit of new Set(done.map((r) => r.credit))) {
    const good = report(done.filter((r) => r.credit === credit).sort((a, b) => a.seed - b.seed), tolerances);
    if (mode === "check" && !good) process.exitCode = 1;
  }
}

if (isMainThread) await main();
else {
  const data = loadFranchise();
  for (const w of workerData as Work[]) parentPort?.postMessage(play(data, w));
}
