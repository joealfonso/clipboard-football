// G7 (docs/specs/m3-recommendations.md): how long one recommendation takes, against the budget in
// data/recommend/check.json. Plays its registered seeds with the advice followed, until it has timed
// enough requests. The numbers go in docs/PERF.md. Exits 1 over the budget: report it, never drop a
// factor to pass.
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/perf.ts [--requests 1000]

import { cpus, loadavg } from "node:os";
import { parseArgs } from "node:util";
import { driveOf, medianRating, openDesk } from "./arms";
import { loadRecommendCheck } from "./data";
import { driveGame, follow, seatOf } from "./drive";

const { leagueSeed, firstSeed, requests, budgetMs } = loadRecommendCheck().perf;
const { values } = parseArgs({ options: { requests: { type: "string", default: String(requests) } } });
const wanted = Math.max(requests, Number(values.requests));

const desk = openDesk();
const drive = { ...driveOf(desk, { leagueSeed, rating: medianRating(desk.data) }), choose: follow };
const load = loadavg()[0] ?? 0;
const byKind = new Map<string, number[]>();
let games = 0;
let timed = 0;
// Whole games, so late-game requests are in the sample.
for (; timed < wanted; games++) {
  driveGame(drive, firstSeed + games, seatOf(games), ({ request, advice, ms }) => {
    if (advice === null) return;
    timed++;
    const of = byKind.get(request.kind);
    if (of === undefined) byKind.set(request.kind, [ms]);
    else of.push(ms);
  });
}

function line(what: string, ms: readonly number[]): string {
  const sorted = [...ms].sort((a, b) => a - b);
  const at = (q: number): string => (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number).toFixed(2);
  return `${what}: ${sorted.length} requests, median ${at(0.5)} ms, 95th percentile ${at(0.95)} ms, longest ${at(1)} ms`;
}
const all = [...byKind.values()].flat();
const median = [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] as number;
console.log(`${games} games from seed ${firstSeed}, league ${leagueSeed}, standouts and close calls on`);
console.log(line("all", all));
for (const [kind, ms] of byKind) console.log(`  ${line(kind, ms)}`);
console.log(`${process.platform} ${process.arch}, ${cpus()[0]?.model ?? "cpu"}, Node ${process.version}, load average ${load.toFixed(1)} on ${cpus().length} cores at the start`);
console.log(`budget ${budgetMs} ms for the median: ${median <= budgetMs ? "met" : "OVER"}`);
process.exitCode = median <= budgetMs ? 0 : 1;
