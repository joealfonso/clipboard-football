// Live play spike viewer (dev only): the page's pure parts. The default situation, "same call, new
// seed", the field scene and the frame options for a record, and the result line. No DOM, no Rng,
// no outcome logic: everything shown comes from the worker's reply.

import { teamScene, type FieldScene, type FrameOpts } from "../src/ui/field";
import type { LiveRecord } from "../../sim/src/live/types";
import type { LiveReply, LiveRequest } from "./live-protocol";

export const DEFAULT_REQUEST: LiveRequest = { seed: 1, formation: "underCenter", preset: "baseCover3", yardLine100: 65, down: 1, distance: 10 };

/** The same call and situation with the next seed: a different play from the same call. */
export function sameCallNewSeed(req: LiveRequest): LiveRequest {
  return { ...req, seed: req.seed + 1 };
}

const ORDINAL = ["", "1st", "2nd", "3rd", "4th"] as const;

export function downText(down: number, distance: number, yardLine100: number): string {
  return `${ORDINAL[down] ?? `${down}th`} & ${distance >= yardLine100 ? "Goal" : distance}`;
}

/**
 * The two sides' colors, the same on every play: the project's own team colors for league slots 0
 * (orange) and 4 (black), DESIGN.md Team colors. Orange is a light fill with a dark ring and black a
 * dark fill with a white one, so the sides read apart in grayscale too.
 */
const COLOR_SLOTS = { offense: 0, defense: 4 } as const;
export const COLORS_TEXT = "Orange has the ball. Black is on defense.";

export function sceneOf(rec: LiveRecord, los: number, firstDown: number | null): FieldScene {
  const teams = { home: { index: COLOR_SLOTS.offense, nickname: "Offense" }, away: { index: COLOR_SLOTS.defense, nickname: "Defense" } };
  // No name at midfield: these are sides, not teams.
  return { ...teamScene(teams, "home", { los, firstDown, endZoneYards: 10, downTag: downText(rec.down, rec.distance, rec.yardLine100) }), homeName: "" };
}

export function frameOptsOf(rec: LiveRecord): FrameOpts {
  return {
    numbers: Object.fromEntries(rec.players.map((p) => [p.id, p.number])),
    ratings: {},
    labelContent: "number",
    focused: null,
    markLabels: "all",
    routeAlpha: 0.6,
    textScale: 1,
    downTag: downText(rec.down, rec.distance, rec.yardLine100),
  };
}

/** The line under the field: the seed, the teams' seed, the result and the why line, all from the reply. */
export function resultLine(reply: LiveReply): string {
  if (!reply.ok) return `Error: ${reply.message}`;
  const sign = reply.yards > 0 ? `+${reply.yards}` : `${reply.yards}`;
  return `Seed ${reply.request.seed}, teams ${reply.teamSeed}: ${sign} yd, ${reply.endState}${reply.tickCapped ? " (tick cap)" : ""}, ${reply.record.ticks.length - 1} ticks`;
}
