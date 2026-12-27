// The season stats report (docs/specs/m4-season-stats.md, S2.5): what the season totals look like.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/stats-report.ts [--first 1] [--count 20] [--report docs/FRANCHISE_REPORT.md] [--no-clock-sense]
//
// Plays regular seasons with M5's rosters on (depth, rotation, injuries: what a new franchise has), every
// team drafted by the computer (the AI teams train, as they do with rosters on), every game simmed, no trades,
// standouts, close calls or coach styles. Clock sense is on, as in the app; --no-clock-sense plays with it off
// and writes no report. Then the
// same seeds with rosters off, as an older franchise plays, for the medians and rates beside them. It reads the franchise's own `lines`: each list's leader by
// seed, and per-game sacks, interceptions, punts and field goal tries beside the real 2016 to 2023
// figures (`inSample` in data/game/actuals.json, the only block read). Reported only: there is no pass
// band, and nothing may be tuned from it. `--report` writes its own section of the file and leaves the rest.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { LEADER_STATS } from "../../packages/shared/src/franchise";
import type { FranchiseData, FranchiseState, LeaderList, LeaderStat } from "../../packages/shared/src/franchise";
import { createFranchise, leagueLeaders, namedSeasonLine, runDraft, setAutoDraft } from "../../packages/sim/src/franchise/index";
import { REPO } from "../game/data";
import { loadFranchiseFor, readJson } from "./data";
import { draftFranchise, must, playRegularSeason, USER_TEAM } from "./season";

export const STATS_HEADING = "## Season stats (M4, reported, not gated, not tuned toward)";

const LABELS: Readonly<Record<LeaderStat, string>> = {
  passingYards: "Passing yards",
  passingTouchdowns: "Passing TD",
  passerRating: "Passer rating",
  rushingYards: "Rushing yards",
  rushingTouchdowns: "Rushing TD",
  catches: "Catches",
  receivingYards: "Receiving yards",
  receivingTouchdowns: "Receiving TD",
  tackles: "Tackles",
  sacks: "Sacks",
  interceptions: "Interceptions",
  fieldGoalsMade: "Field goals made",
};

/** The four rates, each under its id and unit in actuals.json. */
const RATES = [
  ["sacks.perTeamGame", "Sacks per team per game"],
  ["interceptions.perTeamGame", "Interceptions per team per game"],
  ["punts.perGame", "Punts per game, both teams"],
  ["fieldGoalAttempts.perGame", "Field goal tries per game, both teams"],
] as const;
type RateId = (typeof RATES)[number][0];

export interface StatsSeason {
  readonly seed: number;
  readonly games: number;
  readonly lists: readonly LeaderList[];
  /** League totals behind the four rates. */
  readonly totals: { readonly sacks: number; readonly interceptions: number; readonly punts: number; readonly fieldGoalAttempts: number };
}

/** The franchise a season is played from. Rosters off is what sim:season plays. */
export function statsDraft(data: FranchiseData, seed: number, rosters: boolean): FranchiseState {
  if (!rosters) return draftFranchise(data, seed);
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, roster: { depth: true, rotation: true, injuries: true } }), `seed ${seed}: createFranchise`);
  return must(runDraft(must(setAutoDraft(made, true), `seed ${seed}: setAutoDraft`), data), `seed ${seed}: runDraft`).state;
}

export function statsSeason(data: FranchiseData, seed: number, rosters = true): StatsSeason {
  const s = playRegularSeason(statsDraft(data, seed, rosters), data);
  const totals = { sacks: 0, interceptions: 0, punts: 0, fieldGoalAttempts: 0 };
  for (const stored of Object.values(s.lines ?? {})) {
    const l = namedSeasonLine(stored);
    // The passers' sides, as the team box counts them.
    totals.sacks += l.passing?.sacked ?? 0;
    totals.interceptions += l.passing?.interceptions ?? 0;
    totals.punts += l.punting?.punts ?? 0;
    totals.fieldGoalAttempts += l.kicking?.fieldGoalAttempts ?? 0;
  }
  return { seed, games: s.season.results.length, lists: leagueLeaders(s).lists, totals };
}

export function renderStats(rows: readonly StatsSeason[], off: readonly StatsSeason[], actual: { readonly seasons: readonly number[]; readonly metrics: Readonly<Record<string, { readonly value: number }>> }, clockSense: "on" | "off" = "on"): string {
  const rates = (xs: readonly StatsSeason[]): Readonly<Record<RateId, number>> => {
    const games = xs.reduce((n, r) => n + r.games, 0);
    const sum = (k: keyof StatsSeason["totals"]): number => xs.reduce((n, r) => n + r.totals[k], 0);
    return {
      "sacks.perTeamGame": sum("sacks") / (2 * games),
      "interceptions.perTeamGame": sum("interceptions") / (2 * games),
      "punts.perGame": sum("punts") / games,
      "fieldGoalAttempts.perGame": sum("fieldGoalAttempts") / games,
    };
  };
  const [sim, before] = [rates(rows), rates(off)];
  const best = (r: StatsSeason, stat: LeaderStat): number | null => r.lists.find((l) => l.stat === stat)?.rows[0]?.value ?? null;
  const show = (stat: LeaderStat, x: number | null): string => (x === null ? "-" : stat === "passerRating" ? x.toFixed(1) : x.toLocaleString("en-US"));
  const row = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;
  const median = (stat: LeaderStat, from: readonly StatsSeason[] = rows): number | null => {
    const xs = from.map((r) => best(r, stat)).filter((x) => x !== null).sort((a, b) => a - b);
    if (xs.length === 0) return null;
    return ((xs[Math.floor((xs.length - 1) / 2)] as number) + (xs[Math.ceil((xs.length - 1) / 2)] as number)) / 2;
  };
  const years = `${actual.seasons[0]} to ${actual.seasons[actual.seasons.length - 1]}`;
  return [
    STATS_HEADING,
    "",
    "Generated by `node --import ./scripts/engine/register.mjs scripts/franchise/stats-report.ts --report docs/FRANCHISE_REPORT.md` (docs/specs/m4-season-stats.md, S2.5). Do not edit by hand.",
    "",
    `${rows.length} regular seasons, seeds ${rows[0]?.seed ?? "-"} to ${rows[rows.length - 1]?.seed ?? "-"}, rosters on (depth, rotation, injuries, as a new franchise has), every team drafted by the computer, the 31 AI teams training, no trades, standouts, close calls or coach styles, clock sense ${clockSense}. "Rosters off" is the same seeds as a franchise from before M5 plays them: starters on every snap, nobody hurt. For information only: there is no pass band, and nothing is tuned from it.`,
    "",
    "Each list's leader:",
    "",
    row(["Seed", ...LEADER_STATS.map((s) => LABELS[s])]),
    row(["---", ...LEADER_STATS.map(() => "---")]),
    ...rows.map((r) => row([String(r.seed), ...LEADER_STATS.map((s) => show(s, best(r, s)))])),
    row(["Median", ...LEADER_STATS.map((s) => show(s, median(s)))]),
    row(["Median, rosters off", ...LEADER_STATS.map((s) => show(s, median(s, off)))]),
    "",
    `League rates, from the season totals, beside the real regular seasons ${years} (\`inSample\` in data/game/actuals.json, season-weighted):`,
    "",
    row(["", "Simulated", "Rosters off", `NFL ${years}`]),
    row(["---", "---", "---", "---"]),
    ...RATES.map(([id, label]) => row([label, sim[id].toFixed(2), before[id].toFixed(2), (actual.metrics[id] as { value: number }).value.toFixed(2)])),
    "",
  ].join("\n");
}

/** The report with this section put in place of its earlier self, or at the end. Every other section stays. */
export function withStatsSection(report: string, section: string): string {
  const at = report.indexOf(STATS_HEADING);
  if (at < 0) return `${report.trimEnd()}\n\n${section}`;
  const next = report.indexOf("\n## ", at + STATS_HEADING.length);
  return `${report.slice(0, at)}${section}${next < 0 ? "" : report.slice(next)}`;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const first = Number(arg("--first") ?? 1);
  const count = Number(arg("--count") ?? 20);
  if (!Number.isSafeInteger(first) || first < 0 || !Number.isSafeInteger(count) || count < 1) throw new Error("--first is a whole number 0 or more, --count 1 or more");
  const data = loadFranchiseFor(args);
  const report = arg("--report");
  if (data.clockSense === "off" && report !== undefined) throw new Error("--no-clock-sense writes no report: the committed one is played with it on");
  const rows: StatsSeason[] = [];
  const off: StatsSeason[] = [];
  for (let seed = first; seed < first + count; seed++) {
    rows.push(statsSeason(data, seed));
    off.push(statsSeason(data, seed, false));
    process.stderr.write(`seed ${seed} done\n`);
  }
  const { inSample } = readJson("data/game/actuals.json") as { inSample: Parameters<typeof renderStats>[2] };
  const text = renderStats(rows, off, inSample, data.clockSense === "off" ? "off" : "on");
  process.stdout.write(text);
  if (report !== undefined) {
    const path = resolve(REPO, report);
    writeFileSync(path, withStatsSection(existsSync(path) ? readFileSync(path, "utf8") : "", text));
  }
}
