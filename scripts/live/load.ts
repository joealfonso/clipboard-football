// The live sim's committed data for the measuring commands (fun.ts, ratings.ts): the four data
// files through the shared schemas, the in-sample situation set and the replay's 32 teams. Reads no
// holdout file and refuses a situation set or targets with a season outside tolerances.json's
// in-sample range, as replay.ts does.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateTeam } from "../../packages/sim/src/engine/players";
import type { LiveData, ReplaySituation } from "../../packages/sim/src/live/index";
import { Rng } from "../../packages/sim/src/rng";
import { liveReplaySituations, liveSituationsSchema, liveTargetsSchema, liveTolerancesSchema, parseLiveData } from "../../packages/shared/src/live-schema";
import type { EngineData, TeamPool } from "../../packages/shared/src/engine";
import { REPO } from "../game/data";

const TEAMS = 32;

export const readRepo = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));

export function loadLive(engine: EngineData): LiveData {
  return parseLiveData({ insideRun: readRepo("data/live/inside-run.json"), alignments: readRepo("data/live/alignments.json"), fronts: readRepo("data/live/fronts.json"), why: readRepo("data/live/why.json") }, engine.personnel);
}

/** `teamSeed` replaces the replay's team seed (a sensitivity look at which 32 teams were drawn). */
export function loadInsample(engine: EngineData, teamSeed?: number): { situations: ReplaySituation[]; presets: string[]; seed: number; teams: TeamPool[]; targets: ReturnType<typeof liveTargetsSchema.parse> } {
  const tol = liveTolerancesSchema.parse(readRepo("data/live/tolerances.json"));
  const sit = liveSituationsSchema.parse(readRepo("data/live/situations.insample.json"));
  const targets = liveTargetsSchema.parse(readRepo("data/live/targets.insample.json"));
  const [lo, hi] = tol.inSampleSeasons;
  for (const s of [...sit.seasons, ...targets.seasons]) if (s < lo || s > hi) throw new Error(`data/live holds season ${s}, outside ${lo}-${hi}`);
  const rng = Rng.fromSeed(teamSeed ?? tol.seed);
  const teams = Array.from({ length: TEAMS }, (_, i) => generateTeam(rng, engine, `T${i}`));
  return { situations: liveReplaySituations(sit), presets: sit.presets, seed: tol.seed, teams, targets };
}
