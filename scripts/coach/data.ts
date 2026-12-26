// Loads and validates data/coach/staff.json for the scripts and the tests. Its own loader, not part
// of scripts/game/data.ts: that file is in the calibration import graph.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { StaffData } from "../../packages/shared/src/coach";
import { parseStaffData } from "../../packages/shared/src/coach-schema";
import type { GameData } from "../../packages/shared/src/game";
import { loadGameData, REPO } from "../game/data";

export const STAFF_FILE = "data/coach/staff.json";

export function staffFile(): unknown {
  return JSON.parse(readFileSync(join(REPO, STAFF_FILE), "utf8"));
}

export function loadStaff(game: Pick<GameData, "engine"> = loadGameData()): StaffData {
  return parseStaffData(staffFile(), game.engine);
}
