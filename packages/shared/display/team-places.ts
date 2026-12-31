// data/teams/places.json: each team's display location (real US city or state/region) by nickname.
// Display only: the sim never reads it. Outside packages/shared/src for the reason team-codes.ts
// gives: a save's code hash covers that folder. Only the worker imports it (it pulls in zod).

import { z } from "zod";

const place = z.string().trim().min(1, "a team location cannot be empty");

export const teamPlacesSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    /** Nickname (data/teams/names.json) -> display location (real US city or state/region). */
    places: z.record(z.string().min(1), place),
  })
  .superRefine((t, ctx) => {
    const seen = new Map<string, string>();
    for (const [nickname, p] of Object.entries(t.places)) {
      const key = p.toLowerCase();
      const other = seen.get(key);
      if (other !== undefined) ctx.addIssue({ code: "custom", message: `place ${p} is used by both ${other} and ${nickname}` });
      seen.set(key, nickname);
    }
  });

export type TeamPlaces = Readonly<Record<string, string>>;

/**
 * The checked display locations, keyed by nickname. Throws if the file fails its schema, if a team
 * in `nicknames` (data/teams/names.json) has no place, or if the file names a team that isn't there.
 */
export function parseTeamPlaces(v: unknown, nicknames: readonly string[]): TeamPlaces {
  const places = teamPlacesSchema.parse(v).places;
  const missing = nicknames.filter((n) => !Object.hasOwn(places, n));
  if (missing.length > 0) throw new Error(`no place for ${missing.join(", ")}`);
  const known = new Set(nicknames);
  const extra = Object.keys(places).filter((n) => !known.has(n));
  if (extra.length > 0) throw new Error(`places for teams not in data/teams/names.json: ${extra.join(", ")}`);
  return places;
}
