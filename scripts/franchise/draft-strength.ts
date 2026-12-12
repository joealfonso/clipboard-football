// How strong the user's team comes out of the draft under four ways of drafting it
// (docs/specs/m4-ai-draft-tuning.md, milestone 1). Simulated leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/draft-strength.ts --from <seed> --count <n> [--file <draft-ai.json>] [--jobs 3] [--only need,auto]
//
// --only drafts only the named strategies (for quicker tuning runs); the league line needs `auto`.
//
// For each franchise seed it drafts T00 four ways from createFranchise(data, { seed, userTeam: "T00",
// standouts: true, closeCalls: true }) (the app's settings), every other team by the AI policy, and
// prints T00's rank (TeamSummary.ranks.team, the recap's number) and team average for each. Then per
// strategy: mean rank, median, worst, the share at rank 1, the share in the top 8, the mean team
// average, the AI teams' mean, and the mean rank by T00's round-1 slot quartile. Last, the league's
// spread after the auto-drafted draft (B14's measure: SD across the 32 teams of the unrounded mean
// overall of each team's projected starters) and the mean best-minus-worst gap.
//
//   auto:   auto-draft on from the start.
//   need:   (H1, the careful human) at each user pick, the position with the most open starting
//           slots (min - count, ties in POSITIONS order) and the highest legal overall there; with
//           none open (or no legal player there), the top legal row whose use is starter, else
//           depth, else the top legal row.
//   allTab: (H2, the screens' All tab) the top legal non-K, non-P row with use starter, else depth,
//           else the top legal row; K and P only from round 40 or when nothing else is legal.
//   naive:  the top legal row with use starter, else depth, else the top legal row.
//
// Same seeds, data and code, same output: nothing reads a clock, and the workers' results are
// printed in seed order.

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { FranchiseData, FranchiseState } from "../../packages/shared/src/franchise";
import { createFranchise, depthChart, draftProfiles, draftView, leagueSummaries, makePick, rosterLimits, runDraft, setAutoDraft } from "../../packages/sim/src/franchise/index";
import * as tol from "../../packages/sim/test/franchise/tolerances";
import { FRANCHISE_FILES, loadFranchise, readJson } from "./data";
import { must, USER_TEAM } from "./season";

export const STRATEGIES = ["auto", "need", "allTab", "naive"] as const;
export type Strategy = (typeof STRATEGIES)[number];

/** H2's rule: kickers and punters only from this round. */
const KP_FROM_ROUND = 40;

export interface Drafted {
  readonly rank: number;
  readonly avg: number;
  /** The AI teams' mean team average (one decimal each, as the summaries give them). */
  readonly aiMean: number;
  /** T00's round-1 slot, 1-based. */
  readonly slot: number;
  /** B14's measure on this drafted league: SD across teams of the unrounded starters' mean, and the best and worst. */
  readonly sd: number;
  readonly gap: number;
  /** The AI teams of style SHARP_STYLE: how many, the sum of (their team average minus T00's), and how many rank above T00. */
  readonly sharp: { readonly n: number; readonly diff: number; readonly above: number };
}

/** The style the T6 readings follow (docs/specs/m4-ai-draft-tuning.md, milestone 3). */
export const SHARP_STYLE = "sharp";

/** The franchise after a full draft with T00 drafted by `strategy`. */
export function draftAs(data: FranchiseData, seed: number, strategy: Strategy): FranchiseState {
  let s = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, closeCalls: true }), `seed ${seed}: createFranchise`);
  if (strategy === "auto") return must(runDraft(must(setAutoDraft(s, true), "setAutoDraft"), data), `seed ${seed}: runDraft`).state;
  for (;;) {
    if (s.phase !== "draft") return s;
    s = must(runDraft(s, data), `seed ${seed}: runDraft`).state; // stops with the user on the clock, or at the end
    const v = draftView(s, data);
    if (v.done) return s;
    const legal = v.available.filter((p) => p.legal);
    const kp = (p: { readonly position: string }): boolean => p.position === "K" || p.position === "P";
    let pool = legal;
    if (strategy === "allTab" && v.round < KP_FROM_ROUND) {
      const field = legal.filter((p) => !kp(p));
      if (field.length > 0) pool = field;
    }
    let pick = pool.find((p) => p.use === "starter") ?? pool.find((p) => p.use === "depth") ?? pool[0];
    if (strategy === "need") {
      let target: string | null = null;
      let most = 0;
      for (const p of POSITIONS) {
        const open = v.user.positions[p].min - v.user.positions[p].count;
        if (open > most) [target, most] = [p, open];
      }
      pick = (target === null ? undefined : legal.find((p) => p.position === target)) ?? pick;
    }
    if (pick === undefined) throw new Error(`seed ${seed}: no legal pick for ${strategy}`);
    s = must(makePick(s, data, pick.id), `seed ${seed}: makePick`);
  }
}

export function measure(data: FranchiseData, state: FranchiseState): Drafted {
  const sums = leagueSummaries(state, data);
  const user = sums.find((x) => x.teamId === USER_TEAM);
  if (user === undefined || user.ranks.team === null || user.averages.team === null) throw new Error("no user summary");
  const ai = sums.filter((x) => x.teamId !== USER_TEAM).map((x) => x.averages.team as number);
  const limits = rosterLimits(data);
  const means = state.teams.map((t) => {
    const chart = depthChart(state, data, t.id);
    const all = POSITIONS.flatMap((p) => chart[p].slice(0, limits[p].min).map((x) => x.overall));
    return all.reduce((a, b) => a + b, 0) / all.length;
  });
  const m = means.reduce((a, b) => a + b, 0) / means.length;
  const profiles = draftProfiles(data.draftAi, state.seed, state.teams.length);
  const sharp = { n: 0, diff: 0, above: 0 };
  state.teams.forEach((t, i) => {
    if (t.id === USER_TEAM || profiles[i]?.style !== SHARP_STYLE) return;
    const row = sums[i] as (typeof sums)[number];
    sharp.n++;
    sharp.diff += (row.averages.team as number) - (user.averages.team as number);
    if ((row.ranks.team as number) < (user.ranks.team as number)) sharp.above++;
  });
  return {
    sharp,
    rank: user.ranks.team,
    avg: user.averages.team,
    aiMean: ai.reduce((a, b) => a + b, 0) / ai.length,
    slot: state.draft.slots.indexOf(USER_TEAM) + 1,
    sd: Math.sqrt(means.reduce((a, b) => a + (b - m) ** 2, 0) / (means.length - 1)),
    gap: Math.max(...means) - Math.min(...means),
  };
}

interface Job {
  readonly seeds: readonly number[];
  readonly draftAi: unknown;
  readonly strategies: readonly Strategy[];
}
type Row = { readonly seed: number } & Record<Strategy, Drafted>;

function runJob(job: Job): Row[] {
  const data = loadFranchise({ draftAi: job.draftAi });
  return job.seeds.map((seed) => ({ seed, ...(Object.fromEntries(job.strategies.map((st) => [st, measure(data, draftAs(data, seed, st))])) as Record<Strategy, Drafted>) }));
}

/** Drafts every seed every way, in `jobs` workers; rows in seed order. */
export async function sweep(seeds: readonly number[], draftAi: unknown, jobs: number, strategies: readonly Strategy[] = STRATEGIES, script: string = fileURLToPath(import.meta.url)): Promise<Row[]> {
  const per = Math.ceil(seeds.length / jobs);
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(seeds.length / per) }, (_, i) => {
      const job: Job = { seeds: seeds.slice(i * per, (i + 1) * per), draftAi, strategies };
      return new Promise<Row[]>((done, failed) => {
        const w = new Worker(script, { workerData: { draftStrength: job } });
        w.once("message", done);
        w.once("error", failed);
      });
    }),
  );
  return parts.flat();
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const h = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[h] as number) : ((s[h - 1] as number) + (s[h] as number)) / 2;
};
const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;

/** T6: the sharp AI teams against T00 under one strategy. */
export function sharpLine<S extends Strategy>(strategy: S, rows: readonly Readonly<Record<S, Drafted>>[]): string {
  const d: Drafted[] = rows.map((r) => r[strategy]);
  const n = d.reduce((a, x) => a + x.sharp.n, 0);
  if (n === 0) return `${strategy}: no ${SHARP_STYLE} teams`;
  return `${strategy} against the ${SHARP_STYLE} teams: ${(n / d.length).toFixed(2)} a league, leagues with none ${pct(d.filter((x) => x.sharp.n === 0).length / d.length)}, their team average minus T00's ${(d.reduce((a, x) => a + x.sharp.diff, 0) / n).toFixed(2)}, share ranked above T00 ${pct(d.reduce((a, x) => a + x.sharp.above, 0) / n)}`;
}

/** One summary line per strategy. */
export function strategyLine<S extends Strategy>(strategy: S, rows: readonly Readonly<Record<S, Drafted>>[]): string {
  const d: Drafted[] = rows.map((r) => r[strategy]);
  const ranks = d.map((x) => x.rank);
  const quartiles = [1, 2, 3, 4].map((q) => {
    const here = d.filter((x) => Math.ceil(x.slot / 8) === q).map((x) => x.rank);
    return here.length === 0 ? "-" : `${mean(here).toFixed(2)} (${here.length})`;
  });
  return `${strategy}: mean rank ${mean(ranks).toFixed(2)}, median ${median(ranks)}, worst ${Math.max(...ranks)}, rank 1 ${pct(ranks.filter((r) => r === 1).length / ranks.length)}, top 8 ${pct(ranks.filter((r) => r <= 8).length / ranks.length)}, mean team average ${mean(d.map((x) => x.avg)).toFixed(2)}, AI teams' mean ${mean(d.map((x) => x.aiMean)).toFixed(2)}; mean rank by round-1 slot 1-8, 9-16, 17-24, 25-32: ${quartiles.join(", ")}`;
}

/** T1, T2 and T4 of docs/specs/m4-ai-draft-tuning.md against their bounds (tolerances.ts), on the gate's seeds. */
function gate(rows: readonly Readonly<Record<"need" | "auto", Drafted>>[]): string[] {
  const need = rows.map((r) => r.need.rank);
  const auto = rows.map((r) => r.auto.rank);
  const sd = mean(rows.map((r) => r.auto.sd));
  const verdict = (ok: boolean): string => (ok ? "pass" : "FAIL");
  const n = { mean: mean(need), first: need.filter((r) => r === 1).length / need.length, top8: need.filter((r) => r <= 8).length / need.length };
  const a = mean(auto);
  return [
    `T1 ${verdict(n.mean >= tol.T1_NEED_MEAN_RANK_MIN && n.mean <= tol.T1_NEED_MEAN_RANK_MAX && n.first <= tol.T1_NEED_RANK1_SHARE_MAX && n.top8 >= tol.T1_NEED_TOP8_SHARE_MIN)}: need mean rank ${n.mean.toFixed(2)} (${tol.T1_NEED_MEAN_RANK_MIN} to ${tol.T1_NEED_MEAN_RANK_MAX}), rank 1 ${pct(n.first)} (at most ${pct(tol.T1_NEED_RANK1_SHARE_MAX)}), top 8 ${pct(n.top8)} (at least ${pct(tol.T1_NEED_TOP8_SHARE_MIN)})`,
    `T2 ${verdict(a >= tol.T2_AUTO_MEAN_RANK_MIN && a <= tol.T2_AUTO_MEAN_RANK_MAX && a >= n.mean)}: auto mean rank ${a.toFixed(2)} (${tol.T2_AUTO_MEAN_RANK_MIN} to ${tol.T2_AUTO_MEAN_RANK_MAX}, and not under need's ${n.mean.toFixed(2)})`,
    `T4 (SD part) ${verdict(sd >= tol.T4_SD_SHARE_MIN * tol.T4_BASELINE_SD)}: SD across teams ${sd.toFixed(3)}, ${pct(sd / tol.T4_BASELINE_SD)} of the milestone 1 baseline ${tol.T4_BASELINE_SD} (at least ${pct(tol.T4_SD_SHARE_MIN)}); B14's ratio is tune-draft-ai.ts --first ${tol.T_FIRST_SEED} --leagues ${tol.T_LEAGUES}`,
  ];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const from = Number(arg("--from") ?? 2001);
  const count = Number(arg("--count") ?? 40);
  const jobs = Number(arg("--jobs") ?? 3);
  const file = arg("--file");
  if (!Number.isInteger(from) || !Number.isInteger(count) || count < 1 || !Number.isInteger(jobs) || jobs < 1) throw new Error("--from and --count must be whole numbers, --count and --jobs at least 1");
  const only = arg("--only")?.split(",") ?? STRATEGIES;
  const strategies = STRATEGIES.filter((st) => only.includes(st));
  if (strategies.length !== only.length) throw new Error(`--only takes strategies from ${STRATEGIES.join(", ")}`);
  const draftAi: unknown = file === undefined ? readJson(FRANCHISE_FILES.draftAi) : JSON.parse(readFileSync(file, "utf8"));
  const rows = await sweep(Array.from({ length: count }, (_, i) => from + i), draftAi, jobs, strategies);
  console.log(`franchise seeds ${from} to ${from + count - 1}, draft-ai ${file ?? FRANCHISE_FILES.draftAi}, user team ${USER_TEAM}, standouts and close calls on`);
  for (const r of rows) console.log(`${r.seed} slot ${(r[strategies[0] as Strategy]).slot} ${strategies.map((st) => `${st}:${r[st].rank}(${r[st].avg})`).join(" ")}`);
  for (const st of strategies) console.log(strategyLine(st, rows));
  for (const st of strategies) console.log(sharpLine(st, rows));
  if (strategies.includes("auto")) {
    const auto = rows.map((r) => r.auto);
    console.log(`league after the auto-drafted draft: SD across teams ${mean(auto.map((x) => x.sd)).toFixed(3)}, mean best-minus-worst gap ${mean(auto.map((x) => x.gap)).toFixed(2)}`);
  }
  if (from === tol.T_FIRST_SEED && count === tol.T_LEAGUES && strategies.includes("need") && strategies.includes("auto")) for (const line of gate(rows)) console.log(line);
}

if (!isMainThread && (workerData as { draftStrength?: Job } | null)?.draftStrength !== undefined) parentPort?.postMessage(runJob((workerData as { draftStrength: Job }).draftStrength));
else if (isMainThread && process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
