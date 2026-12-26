// The live deep pass prototype's headless summary: outcomes, time to throw, air yards and play length
// over plays spread across its defenses and formations, with generated league-average teams.
//
//   node --import ./scripts/engine/register.mjs scripts/live/pass.ts [--plays 2000] [--seed 5000000]
//
// It reads no real play and is compared with nothing: the prototype is designed, not calibrated.

import { generateTeam } from "../../packages/sim/src/engine/players";
import type { LiveInput } from "../../packages/sim/src/live/index";
import { runLiveDeepPass, type LivePassData, type LivePassRun } from "../../packages/sim/src/live/pass/index";
import { Rng } from "../../packages/sim/src/rng";
import { livePassSchema } from "../../packages/shared/src/live-schema";
import { loadGameData } from "../game/data";
import { loadLive, readRepo } from "./load";

const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : Number(process.argv[i + 1]);
};
const PLAYS = arg("plays", 2000);
const SEED = arg("seed", 5000000);

const engine = loadGameData().engine;
const live = loadLive(engine);
const pass: LivePassData = livePassSchema.parse(readRepo("data/live/deep-pass.json"));
const presets = Object.keys(pass.jobs);
const teams = Array.from({ length: 16 }, (_, i) => generateTeam(Rng.fromSeed(7000 + i), engine, `P${i}`));

const runs: { readonly input: LiveInput; readonly r: LivePassRun }[] = [];
const t0 = performance.now();
for (let k = 0; k < PLAYS; k++) {
  const input: LiveInput = {
    seed: SEED + k,
    yardLine100: 35 + ((k * 7) % 46),
    down: 1 + (k % 3),
    distance: 10,
    formation: k % 3 === 2 ? "underCenter" : "shotgun",
    preset: presets[Math.floor(k / 3) % presets.length] as string,
    offense: teams[k % 16] as (typeof teams)[number],
    defense: teams[(k * 5 + 3) % 16] as (typeof teams)[number],
  };
  runs.push({ input, r: runLiveDeepPass(input, Rng.fromSeed(input.seed), live, pass, undefined, { record: false }) });
}
const ms = performance.now() - t0;

const share = (n: number, of = runs.length): string => `${((100 * n) / of).toFixed(1)}%`;
const table = (title: string, key: (x: (typeof runs)[number]) => string): void => {
  const by = new Map<string, number>();
  for (const x of runs) by.set(key(x), (by.get(key(x)) ?? 0) + 1);
  console.log(`${title}: ${[...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${share(n)}`).join(", ")}`);
};
const spread = (title: string, values: number[]): void => {
  const v = [...values].sort((a, b) => a - b);
  const q = (p: number): string => (v[Math.min(v.length - 1, Math.floor(p * v.length))] ?? NaN).toFixed(1);
  console.log(`${title} (n ${v.length}): mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}, 10th ${q(0.1)}, median ${q(0.5)}, 90th ${q(0.9)}, longest ${q(1)}`);
};
const has = (x: (typeof runs)[number], type: string): boolean => x.r.events.some((e) => e.type === type);

console.log(`${PLAYS} plays from seed ${SEED}, ${(ms / PLAYS).toFixed(2)} ms each`);
table("Outcome", (x) => x.r.outcome);
table("Ending", (x) => x.r.endState);
table("Thrown", (x) => x.r.throwKind ?? "not thrown");
table("How it fell", (x) => (x.r.outcome !== "incomplete" ? "other" : (["breakup", "drop", "missed", "throwaway"].find((t) => has(x, t)) ?? "?")));
const deep = runs.filter((x) => x.r.throwKind === "deep");
console.log(`Deep throws: ${deep.length}, complete ${share(deep.filter((x) => x.r.outcome === "complete").length, deep.length)}, intercepted ${share(deep.filter((x) => x.r.outcome === "intercepted").length, deep.length)}`);
console.log(`Pressured ${share(runs.filter((x) => has(x, "pressure")).length)}, hurried throws ${share(runs.filter((x) => x.r.hurried).length)}, tick cap ${runs.filter((x) => x.r.tickCapped).length}`);
spread("Seconds to throw", runs.flatMap((x) => x.r.throwSeconds ?? []));
spread("Air yards, deep", deep.flatMap((x) => x.r.airYards ?? []));
spread("Separation at a deep catch, yards", deep.flatMap((x) => x.r.events.filter((e) => e.type === "catch").map((e) => e.yards ?? 0)));
spread("Yards, all", runs.map((x) => x.r.yards));
spread("Yards, complete", runs.filter((x) => x.r.outcome === "complete").map((x) => x.r.yards));
spread("Play length, seconds", runs.map((x) => x.r.ticks * 0.05));
for (const p of presets) {
  const v = runs.filter((x) => x.input.preset === p);
  console.log(`  ${p}: complete ${share(v.filter((x) => x.r.outcome === "complete").length, v.length)}, sack ${share(v.filter((x) => x.r.outcome === "sacked").length, v.length)}, int ${share(v.filter((x) => x.r.outcome === "intercepted").length, v.length)}`);
}
if (process.argv.includes("--why")) for (const x of runs.slice(0, 40)) console.log(x.r.seed, x.input.preset, x.r.concept, x.r.outcome, x.r.yards, "|", x.r.why);
