// The recommender's headless check (docs/specs/m3-recommendations.md). The modes:
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/check.ts [--games 200] [--seed 1]
//     D12's table: how much each factor adds to an option's score, over seeded games one side of which
//     follows the advice.
//   ... scripts/recommend/check.ts --proof [--jobs 4]
//     Milestone G's harness on six games of seeds that are registered for nothing. It says whether the
//     games finish, repeat and fill every table. It never shows a margin or a score.
//   ... scripts/recommend/check.ts --scored [--jobs 4]
//     Milestone G's scored run, on the seeds of data/recommend/check.json: writes the summary and
//     docs/RECOMMEND_REPORT.md. Exits 1 when a gate fails.
//   ... scripts/recommend/check.ts --scored --styles [--jobs 4]
//     Milestone H7: the same check with AI teams calling through their coordinators, on the seeds of
//     data/recommend/style-check.json. It has its own summary, and its section ends the report.
//   ... scripts/recommend/check.ts --proof --styles [--jobs 4]
//     The harness proof with styles on.
//   ... scripts/recommend/check.ts --report
//     Rewrites the report from the committed summaries. Plays nothing.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { FactorEntry, RecommendCheck } from "../../packages/shared/src/recommend";
import { recommendKit } from "../../packages/sim/src/recommend/recommend";
import { REPO, sha256 } from "../game/data";
import { medianRating, playTasks, type Arm, type Task } from "./arms";
import { BOTS } from "./bots";
import { loadRecommendCheck, loadRecommendData, loadStyleCheck, RECOMMEND_FILES, STYLE_FILES } from "./data";
import { driveGame, driveKit, follow, seatOf } from "./drive";
import { readStyleSummary, styleMeasuresText } from "./style-summary";
import { behavior, reportText, styledRunText, summarize, verdicts, type RunFacts, type Summary } from "./summary";

const LEAGUE_SEED = 2026;
export const REPORT = "docs/RECOMMEND_REPORT.md";
export const SUMMARY = "data/recommend/check-summary.json";
/** Milestone H7. */
export const STYLED_SUMMARY = "data/recommend/style-check-summary.json";
/** The proof's games: as many as the spec's lead allows before the scored run, on seeds registered for nothing. */
export const PROOF = { leagueSeed: 2026, firstSeed: 9_000_001, games: 6 } as const;

function at(sorted: readonly number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

/** Per list (plays, decisions) and factor: every contribution, and how often it was the headline's reason. */
interface Tally {
  options: number;
  headlines: number;
  readonly factors: Map<string, { readonly label: string; readonly all: number[]; reason: number }>;
}

/** D12's table. */
function factorTable(games: number, firstSeed: number): void {
  const data = loadRecommendData();
  const kit = recommendKit(data, { standouts: true });
  const league = driveKit(data.game, LEAGUE_SEED);

  const lists = new Map<string, Tally>();
  const ms: number[] = [];
  const clocks = new Map<string, number>();
  let requests = 0;

  function count(list: string, options: readonly { readonly factors: readonly FactorEntry[]; readonly reason: { readonly factor: string } }[]): void {
    let t = lists.get(list);
    if (t === undefined) lists.set(list, (t = { options: 0, headlines: 0, factors: new Map() }));
    const tally = t;
    const of = (id: string, label: string) => {
      let f = tally.factors.get(id);
      if (f === undefined) tally.factors.set(id, (f = { label, all: [], reason: 0 }));
      return f;
    };
    options.forEach((o, i) => {
      tally.options++;
      for (const f of o.factors) of(f.id, f.label).all.push(f.contribution);
      if (i === 0) {
        tally.headlines++;
        of(o.reason.factor, "fitted").reason++;
      }
    });
  }

  for (let i = 0; i < games; i++) {
    driveGame({ data, kit, league, leagueSeed: LEAGUE_SEED, standouts: true, choose: follow }, firstSeed + i, seatOf(i), ({ request, advice, ms: took }) => {
      if (advice === null) return;
      requests++;
      ms.push(took);
      if (advice.plays.length > 0) count(request.kind === "defenseCall" ? "defense" : "offense", advice.plays);
      if (advice.decision !== null && advice.decision.options.length > 0) count(request.kind === "try" ? "try" : "kick or go", advice.decision.options);
      if (advice.clock !== null) clocks.set(advice.clock.action, (clocks.get(advice.clock.action) ?? 0) + 1);
    });
  }

  const pct = (n: number, of: number): string => `${((100 * n) / of).toFixed(1)}%`;
  console.log(`${games} games from seed ${firstSeed}, league ${LEAGUE_SEED}, standouts on, ${requests} recommendations`);
  for (const [list, t] of lists) {
    console.log(`\n${list}: ${t.options} options\n`);
    console.log("| factor | label | mean | 5th | 95th | listed on | headline reason |");
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
    for (const [id, f] of t.factors) {
      // An option without the factor counts as 0: it adds nothing there.
      const all = [...f.all, ...new Array<number>(t.options - f.all.length).fill(0)].sort((a, b) => a - b);
      const mean = all.reduce((a, b) => a + b, 0) / all.length;
      console.log(`| ${id} | ${f.label} | ${mean.toFixed(2)} | ${at(all, 0.05).toFixed(2)} | ${at(all, 0.95).toFixed(2)} | ${pct(f.all.length, t.options)} | ${pct(f.reason, t.headlines)} |`);
    }
  }
  console.log(`\nClock advice: ${[...clocks].map(([action, n]) => `${action} ${n}`).join(", ") || "none"}`);
  ms.sort((a, b) => a - b);
  console.log(`\nTime per recommendation: median ${at(ms, 0.5).toFixed(1)} ms, 95th percentile ${at(ms, 0.95).toFixed(1)} ms`);
}

const hashOf = (file: string): string => sha256(readFileSync(join(REPO, file)));

export function runFacts(): Pick<RunFacts, "checkSha256" | "dataSha256"> {
  const { check, ...files } = RECOMMEND_FILES;
  return { checkSha256: hashOf(check), dataSha256: Object.fromEntries(Object.values(files).map((f) => [f, hashOf(f)])) };
}

/** What H7's run is made with. The band, ratings and slack are check.json's, so its hash is here too. */
export function styledRunFacts(): Pick<RunFacts, "checkSha256" | "dataSha256"> {
  return { checkSha256: hashOf(STYLE_FILES.check), dataSha256: Object.fromEntries([...Object.values(RECOMMEND_FILES), STYLE_FILES.centering].map((f) => [f, hashOf(f)])) };
}

/** Milestone G's check on H7's seeds. */
export function styledCheck(): RecommendCheck {
  const check = loadRecommendCheck();
  const { pairedGames, ratingArms } = loadStyleCheck();
  return { ...check, pairedGames: { ...check.pairedGames, ...pairedGames }, ratingArms: { ...check.ratingArms, ...ratingArms } };
}

const readSummary = (file: string): Summary | null => (existsSync(join(REPO, file)) ? (JSON.parse(readFileSync(join(REPO, file), "utf8")) as Summary) : null);

/** The whole report: milestone G's part, then milestone H's once anything of it has been measured. */
export function fullReport(summary: Summary): string {
  const measures = readStyleSummary();
  const styled = readSummary(STYLED_SUMMARY);
  const own = reportText(summary, loadRecommendCheck());
  if (measures === null && styled === null) return own;
  return [
    own,
    "## With AI teams calling through their coordinators",
    "",
    "Milestone H. Generated by `scripts/recommend/center-styles.ts`, `scripts/recommend/check-styles.ts` and `scripts/recommend/check.ts --scored --styles`, on the seeds of data/recommend/style-check.json. Nothing above this heading has styles on.",
    "",
    ...(measures === null ? [] : styleMeasuresText(measures, loadStyleCheck())),
    ...(styled === null ? ["Milestone G's check has not been run again with styles on (H7).", ""] : styledRunText(styled, styledCheck())),
  ].join("\n");
}

/** Writes the report if milestone G has a summary for it to start with. */
export function writeReport(): boolean {
  const summary = readSummary(SUMMARY);
  if (summary !== null) writeFileSync(join(REPO, REPORT), fullReport(summary));
  return summary !== null;
}

interface Block {
  readonly leagueSeed: number;
  readonly firstSeed: number;
  readonly games: number;
}

/** Every arm on its own block of seeds, half of each at home. */
function plan(paired: Block, ratings: Block & { readonly ratings: readonly number[] }, median: number): { readonly arms: Arm[]; readonly tasks: Task[] } {
  const arms: Arm[] = [...BOTS.map((bot): Arm => ({ bot, rating: median, leagueSeed: paired.leagueSeed })), ...ratings.ratings.map((rating): Arm => ({ bot: "recommendation", rating, leagueSeed: ratings.leagueSeed }))];
  const tasks = arms.flatMap((_a, arm) => {
    const { firstSeed, games } = arm < BOTS.length ? paired : ratings;
    return Array.from({ length: games }, (_, i): Task => ({ arm, seed: firstSeed + i, team: seatOf(i) }));
  });
  return { arms, tasks };
}

async function scored(jobs: number, styles: boolean): Promise<number> {
  const check = styles ? styledCheck() : loadRecommendCheck();
  const median = medianRating(loadRecommendData());
  const { arms, tasks } = plan(check.pairedGames, check.ratingArms, median);
  const from = performance.now();
  const lines = await playTasks(arms, tasks, jobs, (done) => {
    if (done % 200 === 0) process.stderr.write(`${done} of ${tasks.length} games, ${((performance.now() - from) / 1000).toFixed(0)} s\n`);
  }, styles);
  const summary = summarize(lines, check.ratingArms.ratings, {
    ...(styles ? styledRunFacts() : runFacts()),
    leagueSeed: check.pairedGames.leagueSeed,
    medianRating: median,
    seconds: Math.round((performance.now() - from) / 1000),
    jobs,
    machine: `${process.platform} ${process.arch}, ${cpus()[0]?.model ?? "cpu"}, Node ${process.version}`,
  });
  const file = styles ? STYLED_SUMMARY : SUMMARY;
  writeFileSync(join(REPO, file), JSON.stringify(summary, null, 1) + "\n");
  const reported = writeReport();
  const gates = verdicts(summary, check);
  for (const v of gates) console.log(`${v.id} ${v.pass ? "pass" : "FAIL"}: ${v.text}`);
  console.log(`wrote ${file}${reported ? ` and ${REPORT}` : ""}`);
  return gates.every((v) => v.pass) ? 0 : 1;
}

/** Whether the harness works, and nothing about who won: no margin, score or count of a table is shown. */
async function proof(jobs: number, styles: boolean): Promise<number> {
  const median = medianRating(loadRecommendData());
  const { ratings } = loadRecommendCheck().ratingArms;
  // One game for the pair of bots each way round (4), and one at the lowest and one at the highest rating (2).
  const arms: Arm[] = [...BOTS.map((bot): Arm => ({ bot, rating: median, leagueSeed: PROOF.leagueSeed })), ...[ratings[0], ratings.at(-1)].map((r): Arm => ({ bot: "recommendation", rating: r as number, leagueSeed: PROOF.leagueSeed }))];
  const tasks: Task[] = [...[0, 1].flatMap((i) => BOTS.map((_b, arm): Task => ({ arm, seed: PROOF.firstSeed + i, team: seatOf(i) }))), ...[2, 3].map((arm): Task => ({ arm, seed: PROOF.firstSeed + 2, team: "home" }))];
  const from = performance.now();
  const lines = await playTasks(arms, tasks, jobs, undefined, styles);
  const seconds = (performance.now() - from) / 1000;
  const again = await playTasks(arms, tasks, 1, undefined, styles);
  const s = summarize(lines, [ratings[0] as number, ratings.at(-1) as number], { ...runFacts(), leagueSeed: PROOF.leagueSeed, medianRating: median, seconds, jobs, machine: "proof" });
  const { rows, reasons } = behavior(s.counts);
  const checks: [string, boolean][] = [
    [`${PROOF.games} games finish`, lines.length === PROOF.games && lines.every((l) => l.margin !== null)],
    ["a second run gives the same records", JSON.stringify(lines) === JSON.stringify(again)],
    ["0 rejected answers", s.faults.rejected === 0],
    ["0 sim errors", s.faults.simError === 0],
    ["0 cannotFieldUnit", s.faults.cannotFieldUnit === 0],
    ["every row of the team table has a number for both bots", rows.every((r) => r.slice(1).every((c) => c !== "none" && !c.includes("NaN")))],
    ["plays, defense calls and kicks have headline reasons", ["Offense plays", "Defense calls", "Go, punt or kick"].every((l) => reasons.some((r) => r[0] === l))],
  ];
  for (const [what, ok] of checks) console.log(`${ok ? "yes" : "NO "}  ${what}`);
  for (const e of s.faults.examples) console.log(e);
  console.log(`${s.faults.answers} answers in ${PROOF.games} games, ${seconds.toFixed(1)} s on ${Math.min(jobs, PROOF.games)} threads. Margins and scores are not shown.`);
  return checks.every(([, ok]) => ok) ? 0 : 1;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { games: { type: "string", default: "200" }, seed: { type: "string", default: "1" }, jobs: { type: "string", default: String(availableParallelism()) }, proof: { type: "boolean", default: false }, scored: { type: "boolean", default: false }, styles: { type: "boolean", default: false }, report: { type: "boolean", default: false } } });
  const jobs = Number(values.jobs);
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error(`--jobs must be a whole number from 1, got ${values.jobs}`);
  if (values.proof && values.scored) throw new Error("--proof and --scored are two different runs");
  if (values.styles && !values.scored && !values.proof) throw new Error("--styles goes with --scored or --proof");
  if (values.report) process.exitCode = writeReport() ? 0 : 1;
  else if (values.scored) process.exitCode = await scored(jobs, values.styles);
  else if (values.proof) process.exitCode = await proof(jobs, values.styles);
  else factorTable(Number(values.games), Number(values.seed));
}
