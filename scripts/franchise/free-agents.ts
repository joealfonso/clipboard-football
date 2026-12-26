// The best player left free at each position after an all-AI draft, over many leagues: where
// data/franchise/office.json `replacement` comes from (M6 A, docs/specs/m6a-roster-moves-build.md).
// Prints the lowest, mean and highest over the leagues, and the shipped value beside them.
//
// Run: node --import ./scripts/engine/register.mjs scripts/franchise/free-agents.ts [--leagues 40] [--first 1]

import { POSITIONS } from "../../packages/shared/src/engine";
import { createFranchise, freeAgents, leagueTeams, runDraft } from "../../packages/sim/src/franchise/index";
import { loadFranchise } from "./data";

function main(args: readonly string[]): void {
  const option = (name: string, fallback: number): number => {
    const i = args.indexOf(`--${name}`);
    const n = i < 0 ? fallback : Number(args[i + 1]);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0`);
    return n;
  };
  const leagues = option("leagues", 40);
  const first = option("first", 1);
  const data = loadFranchise();
  const best = new Map(POSITIONS.map((p) => [p, [] as number[]]));
  for (let seed = first; seed < first + leagues; seed++) {
    const teams = leagueTeams(data, seed);
    if (!teams.ok) throw new Error(JSON.stringify(teams.error));
    const made = createFranchise(data, { seed, userTeam: (teams.value[0] as { id: string }).id });
    if (!made.ok) throw new Error(JSON.stringify(made.error));
    const drafted = runDraft({ ...made.value, draft: { ...made.value.draft, autoDraft: true } }, data);
    if (!drafted.ok) throw new Error(JSON.stringify(drafted.error));
    const free = freeAgents(drafted.value.state, data);
    // Board order, so the first at a position is its best. A position with nobody free counts as 0.
    for (const p of POSITIONS) best.get(p)?.push(free.find((x) => x.position === p)?.overall ?? 0);
  }
  console.log(`best free player by position, ${leagues} all-AI drafts, seeds ${first} to ${first + leagues - 1}`);
  console.log("pos  lowest  mean  highest  office.json");
  for (const p of POSITIONS) {
    const xs = best.get(p) ?? [];
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    console.log(`${p.padEnd(3)}  ${String(Math.min(...xs)).padStart(6)}  ${mean.toFixed(1).padStart(4)}  ${String(Math.max(...xs)).padStart(7)}  ${String(data.office.replacement[p]).padStart(11)}`);
  }
}

main(process.argv.slice(2));
