// The recommender's headless check (docs/specs/m3-recommendations.md). For now only D12's table: how
// much each factor adds to an option's score, over seeded games one side of which follows the advice.
// Milestone G adds the paired games and the band.
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/check.ts [--games 200] [--seed 1]

import { parseArgs } from "node:util";
import type { FactorEntry } from "../../packages/shared/src/recommend";
import { recommendKit } from "../../packages/sim/src/recommend/recommend";
import { loadRecommendData } from "./data";
import { driveGame, driveKit, follow, seatOf } from "./drive";

const LEAGUE_SEED = 2026;

const { values } = parseArgs({ options: { games: { type: "string", default: "200" }, seed: { type: "string", default: "1" } } });
const games = Number(values.games);
const firstSeed = Number(values.seed);

function at(sorted: readonly number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

const data = loadRecommendData();
const kit = recommendKit(data, { standouts: true });
const league = driveKit(data.game, LEAGUE_SEED);

/** Per list (plays, decisions) and factor: every contribution, and how often it was the headline's reason. */
interface Tally {
  options: number;
  headlines: number;
  readonly factors: Map<string, { readonly label: string; readonly all: number[]; reason: number }>;
}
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
