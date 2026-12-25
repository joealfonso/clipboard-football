// The real staff data and caller data, and a grid of real scrimmage situations, for the coach tests.

import type { Situation } from "../../../shared/src/situation";
import { loadStaff } from "../../../../scripts/coach/data";
import { loadGameData } from "../../../../scripts/game/data";

export const game = loadGameData();
export const staffData = loadStaff(game);
export const config = staffData.staff;
export const caller = game.engine.caller;

/** 32 situations on `down`: distance x field position x score and clock. */
export function situations(down: number): Situation[] {
  const out: Situation[] = [];
  for (const yardsToGo of [1, 10])
    for (const yardLine100 of [75, 55, 35, 12])
      for (const [quarter, half, scoreDiff] of [[1, 1500, 0], [2, 90, -3], [3, 1200, 10], [4, 100, -5]] as const)
        out.push({
          phase: "scrimmage", down, yardsToGo, yardLine100, scoreDiff, quarter,
          secondsLeftInHalf: half, secondsLeftInGame: quarter <= 2 ? half + 1800 : half,
          offenseTimeouts: 3, defenseTimeouts: 3, clockRunning: 1, otBothPossessed: 0,
        });
  return out;
}

export const trySituation: Situation = {
  phase: "try", down: 0, yardsToGo: 0, yardLine100: 2, scoreDiff: 6, quarter: 2, secondsLeftInHalf: 600, secondsLeftInGame: 2400,
  offenseTimeouts: 3, defenseTimeouts: 3, clockRunning: 0, otBothPossessed: 0,
};
