// The M5 rosters balance gate and its standout centering (docs/specs/m5-rosters-systems.md, milestone
// E, E1). Simulated leagues only; writes nothing.
//
//   R="node --import ./scripts/engine/register.mjs scripts/franchise/balance.ts"
//   $R check [--first 1] [--count 20] [--jobs 4]       all on against all off, against data/franchise/m5-balance-tolerances.json
//   $R center --first 100001 --count 96 [--jobs 4]     prints roster-play.json's standoutCentering (tuning seeds only)
//   $R cost --first 100001 --count 3                   the time of a simmed week, off and on, and the finished save's size (E4)
//
// check: each seed's drafted league plays its regular season with every M5 switch and training on, and
// again with all of them off (records.ts), standouts on, close calls off. M4's A6 bounds are checked in
// the same run: the all-on seasons against as many games between generated quick-play teams, within
// tolerances.ts. The defaults are the check seeds. Each row has its difference, the difference's
// standard error (a jackknife over seeds, so the two leagues of a seed stay paired) and pass or fail;
// the exit code is 1 when a row fails. The SE decides nothing: it says how sure the reading is.
//
// center: each standout kind's centering is the inverse of its mean raw factor over full all-on
// seasons, as in training-report.ts. It refuses a seed under the tuning range.
//
// cost: one process. Both leagues play to the champion as the worker plays them, win probability
// series stored and close calls on. Whole 16-game weeks are timed, off and on taking turns at going
// first, week 1 of the first seed left out. The save is UTF-8 bytes of the state's JSON.
//
// Every mode plays with clock sense on, as the app does; --no-clock-sense plays with it off. Coach styles
// are off, as the numbers were tuned; --coach-styles plays with them on, as the app does.
//
// Every worker first replays the opening weeks of its first seed, all on, through simFranchiseTo and
// stops unless the results, injuries and training are the same.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import type { StandoutKindId } from "../../packages/shared/src/engine";
import type { FranchiseData, FranchiseState } from "../../packages/shared/src/franchise";
import { parseFranchiseSave } from "../../packages/shared/src/franchise-schema";
import type { StaffConfig } from "../../packages/shared/src/recommend";
import { withStyles } from "../../packages/sim/src/coach/styled";
import { simFranchiseWeek, stateKit, stampBuild } from "../../packages/sim/src/franchise/index";
import { leagueFromSeed } from "../../packages/sim/src/loop/league";
import { prepareGame } from "../../packages/sim/src/loop/play";
import * as tol from "../../packages/sim/test/franchise/tolerances";
import { REPO, sha256 } from "../game/data";
import { loadWpModel } from "../game/wp-data";
import { describerFor } from "../../packages/app/src/engine/wpText";
import { coachedFor, coachNote, FRANCHISE_FILES, loadFranchise, loadFranchiseFor, readJson } from "./data";
import { add, figures, overWorkers, total } from "./figures";
import type { Sums } from "./figures";
import { newGameSums, observedKit, playLeague } from "./measure";
import { league, playRecords, prove } from "./records";
import { must, playPlayoffs } from "./season";

const TOLERANCES = "data/franchise/m5-balance-tolerances.json";

type Bound = { readonly kind: "absolute" | "relative"; readonly max: number } | { readonly kind: "range"; readonly min: number; readonly max: number };
interface Tolerances {
  readonly checkSeeds: { readonly first: number; readonly count: number };
  readonly tuningFirstSeed: number;
  readonly figures: Readonly<Record<string, Bound>>;
}

/** A league: the two sides of the check, or the generated quick-play games of A6. */
type Arm = "off" | "on" | "quick";

const per = (key: string) => (s: Sums, arm: Arm): number => (s[`${arm}.${key}`] ?? 0) / (s[`${arm}.games`] as number);

/** How each figure of the tolerance file is read from the sums. figures.ts counts per team-game, but star plays, wins and margins per game. */
const READ: Readonly<Record<string, (s: Sums, arm: Arm) => number>> = {
  pointsPerTeamGame: per("points"),
  yardsPerTeamGame: per("netYards"),
  turnoversPerTeamGame: per("turnovers"),
  sacks: per("sacks"),
  interceptions: per("interceptions"),
  runs20: per("runs20"),
  catches20: per("catches20"),
  fieldGoals50Made: per("fieldGoals50"),
  homeWinRate: per("homeWin"),
  marginSd: (s, arm) => Math.sqrt(per("marginSq")(s, arm) - per("margin")(s, arm) ** 2),
  starPlays: per("starsPerGame"),
};

interface Row {
  readonly name: string;
  readonly from: Arm;
  readonly bound: Bound;
}

const difference = (s: Sums, { name, from, bound }: Row): number => {
  const read = READ[name] as (s: Sums, arm: Arm) => number;
  return bound.kind === "absolute" ? read(s, "on") - read(s, from) : read(s, "on") / read(s, from) - 1;
};

/** The jackknife standard error of a row's difference over seeds. */
function standardError(rows: readonly Sums[], row: Row): number {
  const n = rows.length;
  if (n < 2) return Number.NaN;
  const left = rows.map((_, i) => difference(total(rows.filter((_r, j) => j !== i)), row));
  const mean = left.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(((n - 1) / n) * left.reduce((a, b) => a + (b - mean) ** 2, 0));
}

function checkSeed(data: FranchiseData, seed: number, args: readonly string[]): Sums {
  const s: Sums = {};
  for (const mode of ["off", "on"] as const) {
    const start = coachedFor(league(data, seed, mode), args);
    playRecords(start, data, stateKit(start, data), (record) => figures(s, record, data, mode));
  }
  const quick = newGameSums();
  playLeague(quick, prepareGame(data.game, { standouts: true, closeCalls: false }), data.clockSense, leagueFromSeed(data.game, seed).teams, seed, tol.A6A_GAMES_PER_LEAGUE, true, args.includes("--coach-styles") ? withStyles(data.staff as StaffConfig, true) : null);
  add(s, "quick.games", quick.games);
  add(s, "quick.points", quick.points / 2);
  add(s, "quick.turnovers", quick.turnovers / 2);
  return s;
}

function centerSeed(data: FranchiseData, seed: number, args: readonly string[]): Sums {
  const sums = newGameSums();
  const start = coachedFor(league(data, seed, "on"), args);
  playRecords(start, data, observedKit(stateKit(start, data), sums, true), () => undefined);
  return Object.fromEntries(Object.entries(sums.factors).flatMap(([k, f]) => [[`n.${k}`, f.n], [`x.${k}`, f.x]]));
}

const hash = (file: string): string => `${file} ${sha256(readFileSync(join(REPO, file), "utf8")).slice(0, 12)}`;

function report(rows: readonly Sums[], tolerances: Tolerances): boolean {
  const a6 = (name: string, max: number): Row => ({ name, from: "quick", bound: { kind: "absolute", max } });
  const list: Row[] = [
    ...Object.entries(tolerances.figures).map(([name, bound]): Row => ({ name, from: "off", bound })),
    a6("pointsPerTeamGame", tol.A6_POINTS_TOLERANCE),
    a6("turnoversPerTeamGame", tol.A6_TURNOVERS_TOLERANCE),
  ];
  const all = total(rows);
  const signed = (x: number, text: string): string => `${x > 0 ? "+" : ""}${text}`;
  console.log(`Games: ${all["on.games"]} on, ${all["off.games"]} off, ${all["quick.games"]} quick play.\n`);
  console.log("| League figure | All off | All on | Difference (SE) | Allowed | Result |\n| --- | --- | --- | --- | --- | --- |");
  let pass = true;
  for (const row of list) {
    const { name, from, bound } = row;
    const read = READ[name] as (s: Sums, arm: Arm) => number;
    const diff = difference(all, row);
    const good = bound.kind === "range" ? diff >= bound.min && diff <= bound.max : Math.abs(diff) <= bound.max;
    pass &&= good;
    const show = (x: number): string => (bound.kind === "absolute" ? x.toFixed(3) : `${(100 * x).toFixed(1)}%`);
    const allowed = bound.kind === "range" ? `${show(bound.min)} to +${show(bound.max)}` : `±${bound.kind === "absolute" ? bound.max : show(bound.max)}`;
    console.log(`| ${from === "quick" ? `A6 ${name} (against quick play)` : name} | ${read(all, from).toFixed(3)} | ${read(all, "on").toFixed(3)} | ${signed(diff, show(diff))} (${show(standardError(rows, row))}) | ${allowed} | ${good ? "pass" : "FAIL"} |`);
  }
  console.log(`\n${pass ? "Every row passes." : "FAIL."}`);
  return pass;
}

function printCentering(rows: readonly Sums[], data: FranchiseData): void {
  const all = total(rows);
  const now = data.rosterPlay?.standoutCentering;
  if (now === undefined) throw new Error("no roster-play.json");
  const next = (Object.keys(now) as StandoutKindId[]).map((k) => {
    const mean = (all[`x.${k}`] as number) / (all[`n.${k}`] as number);
    console.log(`${k}: ${all[`n.${k}`]} plays, mean factor ${mean.toFixed(6)} under ${now[k]}`);
    return `"${k}": ${Number((now[k] / mean).toFixed(6))}`;
  });
  console.log(`\n"standoutCentering": { ${next.join(", ")} }`);
}

/** E4: a week's time off and on, and the finished save. */
function cost(first: number, count: number, args: readonly string[]): void {
  const plain = loadFranchiseFor(args);
  const data = { ...plain, winProbability: { model: loadWpModel(), describer: describerFor(plain.game) } };
  const hash = "0".repeat(64);
  const build = { dataHash: hash, franchiseDataHash: hash, codeHash: hash };
  const modes = ["off", "on"] as const;
  console.log(`Seeds ${first} to ${first + count - 1}, clock sense ${data.clockSense === "off" ? "off" : "on"}${args.includes("--coach-styles") ? ", coach styles on" : ""}.`);
  const ms: Record<(typeof modes)[number], number[]> = { off: [], on: [] };
  const bytes = (x: unknown): number => (x === undefined ? 0 : Buffer.byteLength(JSON.stringify(x)));
  for (let seed = first; seed < first + count; seed++) {
    const states = Object.fromEntries(modes.map((mode) => {
      const s = coachedFor(league(data, seed, mode), args);
      return [mode, { ...s, settings: { ...s.settings, closeCalls: true }, createdWith: build }];
    })) as Record<(typeof modes)[number], FranchiseState>;
    for (let week = 1; week <= data.schedule.weeks; week++) {
      for (const mode of week % 2 === 0 ? modes : ([...modes].reverse())) {
        const t0 = performance.now();
        const run = must(simFranchiseWeek(states[mode], data, { includeUser: true }), `seed ${seed}: week ${week}`);
        const spent = performance.now() - t0;
        if (run.failed !== null) throw new Error(`seed ${seed}: ${run.failed.gameId} threw: ${run.failed.message}`);
        states[mode] = run.state;
        if ((seed > first || week > 1) && run.played.length === 16) ms[mode].push(spent);
      }
    }
    for (const mode of modes) {
      const done = stampBuild(playPlayoffs(states[mode], data), data, build);
      if (!parseFranchiseSave(JSON.parse(JSON.stringify(done))).ok) throw new Error(`seed ${seed}: the save does not parse`);
      const games = [...done.season.results, ...done.season.playoffs.results];
      console.log(`Seed ${seed}, all ${mode}: save ${bytes(done)} bytes; win probability ${games.reduce((sum, g) => sum + bytes(g.wp), 0)} (${games.length} games), training ${bytes(done.training)}, stamina ${bytes(done.stamina)}, injuries ${bytes(done.injuries)} (${done.injuries?.length ?? 0})`);
    }
  }
  for (const mode of modes) {
    const xs = ms[mode].sort((a, b) => a - b);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const at = (q: number): string => (xs[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)] as number).toFixed(0);
    console.log(`All ${mode}: 16-game week mean ${mean.toFixed(0)} ms, median ${at(0.5)}, p95 ${at(0.95)}, slowest ${at(1)} (${xs.length} weeks); ${(mean / 16).toFixed(1)} ms a game`);
  }
}

async function main(): Promise<void> {
  const [mode, ...args] = process.argv.slice(2);
  const tolerances = readJson(TOLERANCES) as Tolerances;
  const arg = (name: string, fallback: number | null): number => {
    const i = args.indexOf(`--${name}`);
    const x = i < 0 ? fallback : Number(args[i + 1]);
    if (x === null || !Number.isInteger(x) || x < 1) throw new Error(`--${name} needs a whole number, 1 or more`);
    return x;
  };
  if (mode === "cost") return cost(arg("first", tolerances.tuningFirstSeed), arg("count", 3), args);
  if (mode !== "check" && mode !== "center") throw new Error("usage: balance.ts check | center | cost (see the file's head)");
  const { checkSeeds, tuningFirstSeed } = tolerances;
  const first = arg("first", mode === "check" ? checkSeeds.first : null);
  const count = arg("count", mode === "check" ? checkSeeds.count : null);
  if (mode === "center" && first < tuningFirstSeed) throw new Error(`tuning reads seeds ${tuningFirstSeed} and up only`);
  const missing = [...Object.keys(tolerances.figures).filter((k) => READ[k] === undefined), ...Object.keys(READ).filter((k) => tolerances.figures[k] === undefined)];
  if (missing.length > 0) throw new Error(`${TOLERANCES} and this script disagree on ${missing.join(", ")}`);
  const rows = await overWorkers(fileURLToPath(import.meta.url), Array.from({ length: count }, (_, i) => first + i), arg("jobs", 4), { mode, args });
  if (rows.filter((r) => r !== undefined).length !== count) throw new Error("a worker stopped early");
  const check = first === checkSeeds.first && count === checkSeeds.count;
  console.log(`Seeds ${first} to ${first + count - 1}${coachNote(args)}${mode === "center" || check ? "" : " (NOT the check seeds)"}. ${[TOLERANCES, FRANCHISE_FILES.rosterPlay, FRANCHISE_FILES.training, FRANCHISE_FILES.pool].map(hash).join("; ")}.`);
  if (mode === "center") printCentering(rows, loadFranchise());
  else if (!report(rows, tolerances)) process.exitCode = 1;
}

if (isMainThread) await main();
else {
  const job = workerData as { seeds: number[]; mode: "check" | "center"; args: string[] };
  const data = loadFranchiseFor(job.args);
  job.seeds.forEach((seed, i) => {
    if (i === 0) {
      const start = coachedFor(league(data, seed, "on"), job.args);
      prove(start, data, stateKit(start, data));
    }
    parentPort?.postMessage({ seed, sums: job.mode === "check" ? checkSeed(data, seed, job.args) : centerSeed(data, seed, job.args) });
  });
}
