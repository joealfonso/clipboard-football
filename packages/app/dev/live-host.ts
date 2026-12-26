// Live play spike viewer (dev only): the worker side. Validates the data (the shared zod schemas),
// generates the two teams and runs one inside run per request. The only file of the viewer that
// imports the sim; the page sees the record it returns.

import { distributionsSchema, namesSchema, personnelSchema, ratingsSchema } from "../../shared/src/engine-schema";
import type { Distributions, Names, Personnel, RatingsConfig, TeamPool } from "../../shared/src/engine";
import { parseLiveData } from "../../shared/src/live-schema";
import { parseRuleSet } from "../../shared/src/rules-schema";
import { generateTeam } from "../../sim/src/engine/players";
import { runLiveInsideRun } from "../../sim/src/live/index";
import type { LiveData } from "../../sim/src/live/index";
import { Rng } from "../../sim/src/rng";
import type { LiveReady, LiveReply, LiveRequest } from "./live-protocol";

/** The generated teams' seed when a request names no teams: offense from it, defense from it + 1. Shown on the page. */
export const TEAM_SEED = 2026;

/** The raw files the host reads, by role. */
export interface LiveHostFiles {
  readonly insideRun: unknown;
  readonly alignments: unknown;
  readonly fronts: unknown;
  readonly why: unknown;
  readonly personnel: unknown;
  readonly ratings: unknown;
  readonly distributions: unknown;
  readonly names: unknown;
  readonly rules: unknown;
}

export const LIVE_HOST_FILES: Readonly<Record<keyof LiveHostFiles, string>> = {
  insideRun: "data/live/inside-run.json",
  alignments: "data/live/alignments.json",
  fronts: "data/live/fronts.json",
  why: "data/live/why.json",
  personnel: "data/engine/personnel.json",
  ratings: "data/players/ratings.json",
  distributions: "data/players/distributions.json",
  names: "data/players/names.json",
  rules: "data/rules/nfl-2026.json",
};

export interface LiveHost {
  readonly ready: LiveReady;
  handle(req: LiveRequest): LiveReply;
}

export function prepareLiveHost(files: LiveHostFiles): LiveHost {
  const personnel = personnelSchema.parse(files.personnel) as unknown as Personnel;
  const data: LiveData = parseLiveData({ insideRun: files.insideRun, alignments: files.alignments, fronts: files.fronts, why: files.why }, personnel);
  const gen = {
    personnel,
    ratings: ratingsSchema.parse(files.ratings) as unknown as RatingsConfig,
    distributions: distributionsSchema.parse(files.distributions) as unknown as Distributions,
    names: namesSchema.parse(files.names) as Names,
    rules: parseRuleSet(files.rules),
  };
  const teams = new Map<string, TeamPool>();
  const team = (seed: number, id: string): TeamPool => {
    const key = `${id}${seed}`;
    const made = teams.get(key) ?? generateTeam(Rng.fromSeed(seed), gen, id);
    teams.set(key, made);
    return made;
  };
  const presets = Object.keys(personnel.presetPackage);
  return {
    ready: { ready: true, formations: data.insideRun.formations, presets, teamSeed: TEAM_SEED },
    handle(req: LiveRequest): LiveReply {
      try {
        const { teams: pair = [TEAM_SEED, TEAM_SEED + 1], ...call } = req;
        const r = runLiveInsideRun({ ...call, offense: team(pair[0], "Home"), defense: team(pair[1], "Away") }, Rng.fromSeed(req.seed), data);
        if (r.record === null) throw new Error("no record");
        return { ok: true, request: req, teamSeed: pair[0], record: r.record, why: r.why, yards: r.yards, endState: r.endState, tickCapped: r.tickCapped };
      } catch (e) {
        return { ok: false, request: req, message: (e as Error).message };
      }
    },
  };
}

