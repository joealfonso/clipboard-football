// Loads and validates the coordinators' and the recommender's data (data/coach, data/recommend) for
// the scripts and the tests, through the shared zod schemas, never inside packages/sim/src. Its own
// loader, so scripts/game/data.ts and the calibration's import graph stay as they are.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RecommendCheck, RecommendData, StaffData } from "../../packages/shared/src/recommend";
import { parseReasons, parseRecommendCheck, parseRecommendConfig, parseStaffConfig } from "../../packages/shared/src/recommend-schema";
import type { GameData } from "../../packages/shared/src/game";
import { loadGameData, REPO } from "../game/data";

export const RECOMMEND_FILES = {
  staff: "data/coach/staff.json",
  config: "data/recommend/config.json",
  reasons: "data/recommend/reasons.json",
  check: "data/recommend/check.json",
} as const;

export function readRecommendJson(file: keyof typeof RECOMMEND_FILES): unknown {
  return JSON.parse(readFileSync(join(REPO, RECOMMEND_FILES[file]), "utf8"));
}

export function loadStaffData(game: GameData = loadGameData()): StaffData {
  return { staff: parseStaffConfig(readRecommendJson("staff")), ratings: game.engine.ratings, names: game.engine.names };
}

/** The recommender's data around the game's. */
export function loadRecommendData(game: GameData = loadGameData()): RecommendData {
  return { game, staff: loadStaffData(game).staff, config: parseRecommendConfig(readRecommendJson("config"), game.engine), reasons: parseReasons(readRecommendJson("reasons"), game.engine) };
}

/** The pre-registered checks. Tests and scripts only. */
export function loadRecommendCheck(): RecommendCheck {
  return parseRecommendCheck(readRecommendJson("check"));
}
