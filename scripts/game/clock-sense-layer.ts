// AI coach clock sense, milestone 1: loads data/game/clock-sense.json and gives scripts and tests
// coaches with the layer on. Not part of loadGameData: the calibrated baseline runs without it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseClockSense } from "../../packages/shared/src/clock-sense-schema";
import type { GameData } from "../../packages/shared/src/types";
import { withClockSense, type ClockSense, type ClockSenseChange, type CoachMaker } from "../../packages/sim/src/loop/clock-sense";
import type { CoachPolicies } from "../../packages/sim/src/loop/coach";
import { averageCoachFor, type LeagueTeam } from "../../packages/sim/src/loop/league";
import { REPO } from "./data";

export const CLOCK_SENSE_FILE = "data/game/clock-sense.json";

export function loadClockSense(root = REPO): ClockSense {
  return parseClockSense(JSON.parse(readFileSync(join(root, CLOCK_SENSE_FILE), "utf8")));
}

/** `coachFor` for setupGame: every team the average coach with clock sense, or the coach `own` makes it. `report` also hears the team. */
export function clockSenseCoaches(data: GameData, sense: ClockSense = loadClockSense(), report?: (change: ClockSenseChange & { readonly team: string }) => void, own?: (t: { readonly name: string }) => CoachMaker): (t: LeagueTeam) => CoachPolicies {
  return (t) => {
    const maker = own?.(t) ?? averageCoachFor;
    return withClockSense(maker(data), data, sense, report === undefined ? undefined : (c) => report({ ...c, team: t.name }), maker);
  };
}
