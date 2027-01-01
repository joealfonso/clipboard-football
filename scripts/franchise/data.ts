// Loads and validates the franchise data bundle for the scripts and the tests, through the shared
// zod schemas, never inside packages/sim/src.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FranchiseData, FranchiseState } from "../../packages/shared/src/franchise";
import { parseFranchiseData } from "../../packages/shared/src/franchise-schema";
import type { FranchiseFiles } from "../../packages/shared/src/franchise-schema";
import type { GameData } from "../../packages/shared/src/game";
import { CLOCK_SENSE_FILE } from "../game/clock-sense-layer";
import { loadGameData, REPO } from "../game/data";
import { loadStaffConfig } from "../recommend/data";

export const FRANCHISE_FILES = {
  league: "data/franchise/league.json",
  roster: "data/franchise/roster.json",
  pool: "data/franchise/pool.json",
  draftAi: "data/franchise/draft-ai.json",
  schedule: "data/franchise/schedule.json",
  playoffs: "data/franchise/playoffs.json",
  tradeAi: "data/franchise/trade-ai.json",
  office: "data/franchise/office.json",
  snapShares: "data/franchise/snap-shares.json",
  injuryRates: "data/franchise/injury-rates.json",
  rosterPlay: "data/franchise/roster-play.json",
  training: "data/franchise/training.json",
} as const;
/** The overall weights have one home, read by the app and the sim (A7). */
export const OVERALL_WEIGHTS_FILE = "data/ui/templates.json";

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(join(REPO, path), "utf8"));
}

export function franchiseFiles(): FranchiseFiles {
  return {
    ...(Object.fromEntries(Object.entries(FRANCHISE_FILES).map(([k, f]) => [k, readJson(f)])) as Record<keyof typeof FRANCHISE_FILES, unknown>),
    clockSense: readJson(CLOCK_SENSE_FILE),
    overallWeights: (readJson(OVERALL_WEIGHTS_FILE) as { overallWeights: unknown }).overallWeights,
  };
}

/** `files` replaces a file's parsed JSON (tuning uses this for designed parameters). */
export function loadFranchise(files: Partial<FranchiseFiles> = {}, game: GameData = loadGameData()): FranchiseData {
  return { ...parseFranchiseData({ ...franchiseFiles(), ...files }, game), staff: loadStaffConfig() };
}

/** The same data with every coach the average coach, as franchises played before clock sense (its spec's C15). For tests and scripts only. */
export function withoutClockSense(data: FranchiseData): FranchiseData {
  return { ...data, clockSense: "off" };
}

/** loadFranchise() for a script's command line: `--no-clock-sense` plays with the layer off. */
export function loadFranchiseFor(args: readonly string[]): FranchiseData {
  const data = loadFranchise();
  return args.includes("--no-clock-sense") ? withoutClockSense(data) : data;
}

/** A drafted league for a script's command line: `--coach-styles` has its teams call through their coordinators, as the app's new franchises do. The draft reads no setting. */
export function coachedFor(state: FranchiseState, args: readonly string[]): FranchiseState {
  return args.includes("--coach-styles") ? { ...state, settings: { ...state.settings, coachStyles: true } } : state;
}

/** What a script's run played with besides its defaults, for its printed output: "" or ", clock sense off" and so on. */
export function coachNote(args: readonly string[]): string {
  return `${args.includes("--no-clock-sense") ? ", clock sense off" : ""}${args.includes("--coach-styles") ? ", coach styles on" : ""}`;
}
