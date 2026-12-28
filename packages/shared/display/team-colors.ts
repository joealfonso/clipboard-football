// data/teams/colors.json: each team's color slot by nickname (docs/specs/m2-team-colors.md, section 1).
// Display only: the sim never reads it. Outside packages/shared/src for the reason team-codes.ts gives:
// a save's code hash covers that folder. Only the worker imports it (it pulls in zod).

import { z } from "zod";

export const teamColorsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: z.string().optional(),
  /** Nickname (data/teams/names.json) -> slot, 0 to 7 (SWATCHES in the app's tokens). */
  colors: z.record(z.string().min(1), z.int().min(0).max(7)),
});

export type TeamColors = Readonly<Record<string, number>>;

/**
 * The checked slots, keyed by nickname. Throws if the file fails its schema, if a team in
 * `nicknames` (data/teams/names.json) has no slot, or if the file colors a team that isn't there.
 */
export function parseTeamColors(v: unknown, nicknames: readonly string[]): TeamColors {
  const colors = teamColorsSchema.parse(v).colors;
  const missing = nicknames.filter((n) => !Object.hasOwn(colors, n));
  if (missing.length > 0) throw new Error(`no color for ${missing.join(", ")}`);
  const known = new Set(nicknames);
  const extra = Object.keys(colors).filter((n) => !known.has(n));
  if (extra.length > 0) throw new Error(`colors for teams not in data/teams/names.json: ${extra.join(", ")}`);
  return colors;
}
