// The live sim watch list's sample (packages/app/dev/watch-list.json, not run by vitest: the name has
// no .test). The rule, set before any play was looked at:
//
//   Play k (0 to 19) has seed 6,000,000 + k: twenty consecutive seeds. Its situation is drawn by a
//   separate Rng seeded 7,000,000 + k, four draws: one real inside run from 2016 to 2023, each equally
//   likely (data/live/situations.insample.json, rows weighted by their count), which fixes the yard
//   line, down, distance and formation together; the defense from that situation's own shares; then
//   the offense and another team as the defense, from the 24 generated teams of the milestone 3
//   playtest (seeds 9100 to 9123, scripts/live/fun.ts case E).
//
// No play is skipped, swapped or re-ordered for how it looks or how long it runs. The list holds
// inputs only, so it replays whatever the sim is now. The teams vary because the dev page's own pair
// is a lopsided match: over 20,000 plays of this rule it ran 5.6 yards a play and 22% under 2.0 s,
// against 4.2 and 32% across the 24 teams.
//
// Print the list: node --import ./scripts/engine/register.mjs packages/app/test/watch-list.capture.ts
// Compare its whistle times with 20,000 plays of the same rule: add --compare

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { liveReplaySituations, liveSituationsSchema } from "../../shared/src/live-schema";
import type { LiveReplaySituation } from "../../shared/src/live-schema";
import { Rng } from "../../sim/src/rng";
import type { LiveRequest } from "../dev/live-protocol";
import { liveHost, REPO } from "./live-support";

export const WATCH_SEED = 6_000_000;
export const DRAW_SEED = 7_000_000;
export const WATCH_COUNT = 20;
const TEAM_SEED = 9100;
const TEAMS = 24;

const HOLDOUT_FROM = 2024;

/** An index drawn with chance proportional to its weight. */
function weighted(weights: readonly number[], rng: Rng): number {
  let u = rng.nextFloat() * weights.reduce((a, b) => a + b, 0);
  let last = 0;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] as number;
    if (w <= 0) continue;
    last = i;
    if (u < w) return i;
    u -= w;
  }
  return last;
}

/** The first n plays of the rule. */
export function watchSample(n: number = WATCH_COUNT): LiveRequest[] {
  const set = liveSituationsSchema.parse(JSON.parse(readFileSync(join(REPO, "data/live/situations.insample.json"), "utf8")));
  if (set.seasons.some((s) => s >= HOLDOUT_FROM)) throw new Error("the situation set holds a holdout season");
  const situations = liveReplaySituations(set);
  const counts = situations.map((s) => s.count);
  return Array.from({ length: n }, (_, k) => {
    const rng = Rng.fromSeed(DRAW_SEED + k);
    const s = situations[weighted(counts, rng)] as LiveReplaySituation;
    const preset = set.presets[weighted(s.shares, rng)] as string;
    const offense = Math.floor(rng.nextFloat() * TEAMS);
    // One of the other 23, each equally likely.
    const defense = (offense + 1 + Math.floor(rng.nextFloat() * (TEAMS - 1))) % TEAMS;
    return { seed: WATCH_SEED + k, formation: s.formation, preset, yardLine100: s.yardLine100, down: s.down, distance: s.distance, teams: [TEAM_SEED + offense, TEAM_SEED + defense] };
  });
}

/** Median whistle time and the share under 2.0 s, from the snap. */
function pace(plays: readonly LiveRequest[]): string {
  const host = liveHost();
  const s = plays.map((p) => {
    const r = host.handle(p);
    if (!r.ok) throw new Error(`seed ${p.seed}: ${r.message}`);
    return ((r.record.ticks.length - 1) * r.record.tickMs) / 1000;
  }).sort((a, b) => a - b);
  const mid = s.length / 2;
  const median = s.length % 2 === 1 ? (s[Math.floor(mid)] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
  const short = s.filter((x) => x < 2).length;
  return `median ${median.toFixed(2)} s, ${short} of ${s.length} under 2.0 s (${((100 * short) / s.length).toFixed(1)}%), ${s[0]?.toFixed(2)} to ${s.at(-1)?.toFixed(2)} s`;
}

if (process.argv[1] === import.meta.filename) {
  if (process.argv.includes("--compare")) {
    console.log(`the 20 on the list: ${pace(watchSample())}`);
    console.log(`the same rule, 20,000 plays: ${pace(watchSample(20_000))}`);
  } else {
    console.log(`[\n${watchSample().map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]`);
  }
}
