// How the user's team does over a regular season after drafting it a named way (docs/specs/
// m4-ai-draft-qb.md, milestone 1, W1 to W3). Simulated leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/win-rate.ts --from <seed> --count <n> [--strategies needQB1,need,auto] [--file <draft-ai.json>] [--jobs 4] [--no-clock-sense]
//
// For each franchise seed and strategy it drafts T00 as draft-strength.ts does (the app's settings,
// standouts and close calls on; every other team by the AI policy), then plays the regular season week
// by week with T00's games simmed and no trades (season.ts playRegularSeason). Win% counts a tie as half
// a win. Place by record: 1 + the teams with a better record + half the teams level with T00's. Best
// record: no team has a better one (a tie at the top counts). Then per strategy: T00's win%, its SE
// (SD over seeds / sqrt(seeds)), place by record, the share of seasons with the best record, QB1
// overall; win% by AI style and for the sharp against the other AI teams (SE over team-seasons); the
// share of win% variance across every team-season explained by team average (the 33 projected
// starters' unrounded mean), and by team average plus QB1 overall (least squares). Last, every pair of
// strategies' paired difference in T00's win%, with its SE (SD of the per-seed differences / sqrt).
// On seeds 1 to 200 with needQB1 and auto it prints W1 and W2 against tolerances.ts.
//
// Same seeds, data and code, same output: nothing reads a clock, and the rows print in seed order.
// About 7 s per franchise season, so 200 seeds and three strategies take about 20 minutes on 4 jobs.

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { FranchiseData } from "../../packages/shared/src/franchise";
import { depthChart, draftProfiles, rosterLimits, standings } from "../../packages/sim/src/franchise/index";
import * as tol from "../../packages/sim/test/franchise/tolerances";
import { FRANCHISE_FILES, loadFranchise, readJson, withoutClockSense } from "./data";
import { draftAs, SHARP_STYLE, STRATEGIES } from "./draft-strength";
import type { Strategy } from "./draft-strength";
import { must, playRegularSeason, USER_TEAM } from "./season";

/** One team's season: its style ("user" for T00), team average, QB1 overall, record. */
interface TeamSeason {
  readonly style: string;
  readonly avg: number;
  readonly qb1: number;
  readonly w: number;
  readonly l: number;
  readonly t: number;
}

interface Season {
  readonly seed: number;
  readonly strategy: Strategy;
  /** T00 first, then league order. */
  readonly teams: readonly TeamSeason[];
}

const winPct = (x: TeamSeason): number => (x.w + x.t / 2) / (x.w + x.l + x.t);
const wins = (x: TeamSeason): number => x.w + x.t / 2;

export function playAs(data: FranchiseData, seed: number, strategy: Strategy): Season {
  const drafted = draftAs(data, seed, strategy);
  const limits = rosterLimits(data);
  const profiles = draftProfiles(data.draftAi, seed, drafted.teams.length);
  const final = playRegularSeason(drafted, data);
  const table = must(standings(final, data), `seed ${seed}: standings`);
  const rec = new Map(table.teams.map((x) => [x.teamId, x]));
  const teams = drafted.teams.map((t, i): TeamSeason => {
    const chart = depthChart(drafted, data, t.id);
    const starters = POSITIONS.flatMap((p) => chart[p].slice(0, limits[p].min).map((x) => x.overall));
    const r = rec.get(t.id);
    if (r === undefined) throw new Error(`seed ${seed}: no standings row for ${t.id}`);
    return { style: t.id === USER_TEAM ? "user" : (profiles[i]?.style ?? "?"), avg: starters.reduce((a, b) => a + b, 0) / starters.length, qb1: chart.QB[0]?.overall ?? 0, w: r.wins, l: r.losses, t: r.ties };
  });
  const user = drafted.teams.findIndex((t) => t.id === USER_TEAM);
  return { seed, strategy, teams: [teams[user] as TeamSeason, ...teams.filter((_, i) => i !== user)] };
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: readonly number[]): number => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
const se = (xs: readonly number[]): number => sd(xs) / Math.sqrt(xs.length);
const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;

/** R squared of y on the columns of x, with an intercept (least squares by the normal equations). */
export function rSquared(x: readonly (readonly number[])[], y: readonly number[]): number {
  const k = (x[0]?.length ?? 0) + 1;
  const a = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  x.forEach((row, i) => {
    const v = [1, ...row];
    for (let r = 0; r < k; r++) {
      for (let c = 0; c < k; c++) (a[r] as number[])[c] = ((a[r] as number[])[c] as number) + (v[r] as number) * (v[c] as number);
      (a[r] as number[])[k] = ((a[r] as number[])[k] as number) + (v[r] as number) * (y[i] as number);
    }
  });
  for (let c = 0; c < k; c++) {
    const piv = a[c] as number[];
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const row = a[r] as number[];
      const f = (row[c] as number) / (piv[c] as number);
      for (let j = c; j <= k; j++) row[j] = (row[j] as number) - f * (piv[j] as number);
    }
  }
  const b = a.map((row, i) => (row[k] as number) / (row[i] as number));
  const m = mean(y);
  let res = 0;
  let tot = 0;
  x.forEach((row, i) => {
    const fit = [1, ...row].reduce((s, v, j) => s + v * (b[j] as number), 0);
    res += ((y[i] as number) - fit) ** 2;
    tot += ((y[i] as number) - m) ** 2;
  });
  return 1 - res / tot;
}

/** T00's place by record and whether no team has a better one. */
function place(s: Season): { readonly place: number; readonly best: boolean } {
  const u = wins(s.teams[0] as TeamSeason);
  const others = s.teams.slice(1).map(wins);
  const better = others.filter((x) => x > u).length;
  return { place: 1 + better + others.filter((x) => x === u).length / 2, best: better === 0 };
}

function strategyLines(strategy: Strategy, seasons: readonly Season[]): string[] {
  const user = seasons.map((s) => s.teams[0] as TeamSeason);
  const w = user.map(winPct);
  const places = seasons.map(place);
  const ai = seasons.flatMap((s) => s.teams.slice(1));
  const styles = [...new Set(ai.map((x) => x.style))].sort();
  const styleWin = (pick: (x: TeamSeason) => boolean): string => {
    const xs = ai.filter(pick).map(winPct);
    return xs.length === 0 ? "-" : `${mean(xs).toFixed(3)} (SE ${se(xs).toFixed(3)}, ${xs.length})`;
  };
  const all = seasons.flatMap((s) => s.teams);
  const y = all.map(winPct);
  return [
    `${strategy}: T00 win% ${mean(w).toFixed(3)} (SE ${se(w).toFixed(3)}), place by record ${mean(places.map((p) => p.place)).toFixed(2)}, best record ${pct(places.filter((p) => p.best).length / places.length)}, QB1 overall ${mean(user.map((x) => x.qb1)).toFixed(2)}, team average ${mean(user.map((x) => x.avg)).toFixed(2)}`,
    `${strategy} AI win% by style (team-seasons): ${styles.map((st) => `${st} ${styleWin((x) => x.style === st)}`).join(", ")}; ${SHARP_STYLE} ${styleWin((x) => x.style === SHARP_STYLE)} against the other AI teams ${styleWin((x) => x.style !== SHARP_STYLE)}`,
    `${strategy} win% variance explained over ${all.length} team-seasons: by team average ${pct(rSquared(all.map((x) => [x.avg]), y))}, by team average and QB1 overall ${pct(rSquared(all.map((x) => [x.avg, x.qb1]), y))}`,
  ];
}

/** Per-seed T00 win% differences, a minus b, over the seeds both have. */
function paired(a: readonly Season[], b: readonly Season[]): number[] {
  const by = new Map(b.map((s) => [s.seed, winPct(s.teams[0] as TeamSeason)]));
  return a.flatMap((s) => {
    const o = by.get(s.seed);
    return o === undefined ? [] : [winPct(s.teams[0] as TeamSeason) - o];
  });
}

/** W1 and W2 of docs/specs/m4-ai-draft-qb.md against tolerances.ts, on the gate's seeds. */
function gate(qb1: readonly Season[], auto: readonly Season[]): string[] {
  const verdict = (ok: boolean): string => (ok ? "pass" : "FAIL");
  const best = qb1.map(place).filter((p) => p.best).length / qb1.length;
  const d = paired(qb1, auto);
  const m = mean(d);
  const e = se(d);
  return [
    `W1 ${verdict(best <= tol.W1_BEST_RECORD_SHARE_MAX)}: needQB1 best record (ties counted) ${pct(best)} (at most ${pct(tol.W1_BEST_RECORD_SHARE_MAX)})`,
    `W2 ${verdict(m >= -tol.W2_PAIRED_SE_MAX * e)}: needQB1 minus auto win% ${m >= 0 ? "+" : ""}${m.toFixed(3)}, paired SE ${e.toFixed(3)} (not below -${tol.W2_PAIRED_SE_MAX} SE, ${(-tol.W2_PAIRED_SE_MAX * e).toFixed(3)})`,
  ];
}

interface Job {
  readonly seeds: readonly number[];
  readonly draftAi: unknown;
  readonly strategies: readonly Strategy[];
  /** False with --no-clock-sense: every coach the plain average coach, unlike the app. */
  readonly clockSense: boolean;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const from = Number(arg("--from") ?? tol.W_FIRST_SEED);
  const count = Number(arg("--count") ?? tol.W_LEAGUES);
  const jobs = Number(arg("--jobs") ?? 4);
  const file = arg("--file");
  if (!Number.isInteger(from) || !Number.isInteger(count) || count < 1 || !Number.isInteger(jobs) || jobs < 1) throw new Error("--from and --count must be whole numbers, --count and --jobs at least 1");
  const only = (arg("--strategies") ?? "needQB1,need,auto").split(",");
  const strategies = STRATEGIES.filter((st) => only.includes(st));
  if (strategies.length !== only.length) throw new Error(`--strategies takes strategies from ${STRATEGIES.join(", ")}`);
  const draftAi: unknown = file === undefined ? readJson(FRANCHISE_FILES.draftAi) : JSON.parse(readFileSync(file, "utf8"));
  const seeds = Array.from({ length: count }, (_, i) => from + i);
  const total = seeds.length * strategies.length;
  let done = 0;
  const parts = await Promise.all(
    Array.from({ length: Math.min(jobs, seeds.length) }, (_, j) => {
      const job: Job = { seeds: seeds.filter((_, i) => i % jobs === j), draftAi, strategies, clockSense: !args.includes("--no-clock-sense") };
      return new Promise<Season[]>((resolve, failed) => {
        const got: Season[] = [];
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { winRate: job } });
        w.on("message", (m: Season | null) => {
          if (m === null) return resolve(got);
          got.push(m);
          if (++done % 20 === 0) process.stderr.write(`${done} of ${total} seasons\n`);
        });
        w.once("error", failed);
      });
    }),
  );
  const rows = parts.flat().sort((a, b) => a.seed - b.seed || strategies.indexOf(a.strategy) - strategies.indexOf(b.strategy));
  console.log(`franchise seeds ${from} to ${from + count - 1}, draft-ai ${file ?? FRANCHISE_FILES.draftAi}, user team ${USER_TEAM}, standouts and close calls on, regular season, user games simmed, no trades${args.includes("--no-clock-sense") ? ", clock sense off" : ""}`);
  for (const seed of seeds) {
    const here = rows.filter((r) => r.seed === seed);
    console.log(`${seed} ${here.map((r) => { const u = r.teams[0] as TeamSeason; return `${r.strategy}:${u.w}-${u.l}-${u.t} place ${place(r).place}`; }).join(" ")}`);
  }
  const by = new Map(strategies.map((st) => [st, rows.filter((r) => r.strategy === st)]));
  for (const st of strategies) for (const line of strategyLines(st, by.get(st) ?? [])) console.log(line);
  for (let i = 0; i < strategies.length; i++)
    for (let j = i + 1; j < strategies.length; j++) {
      const a = strategies[i] as Strategy;
      const b = strategies[j] as Strategy;
      const d = paired(by.get(a) ?? [], by.get(b) ?? []);
      console.log(`paired T00 win%, ${a} minus ${b}: ${mean(d) >= 0 ? "+" : ""}${mean(d).toFixed(3)}, SE ${se(d).toFixed(3)}, t ${(mean(d) / se(d)).toFixed(2)}`);
    }
  if (from === tol.W_FIRST_SEED && count === tol.W_LEAGUES && strategies.includes("needQB1") && strategies.includes("auto")) for (const line of gate(by.get("needQB1") ?? [], by.get("auto") ?? [])) console.log(line);
}

if (!isMainThread && (workerData as { winRate?: Job } | null)?.winRate !== undefined) {
  const job = (workerData as { winRate: Job }).winRate;
  const loaded = loadFranchise({ draftAi: job.draftAi });
  const data = job.clockSense ? loaded : withoutClockSense(loaded);
  for (const seed of job.seeds) for (const st of job.strategies) parentPort?.postMessage(playAs(data, seed, st));
  parentPort?.postMessage(null);
} else if (isMainThread && process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
