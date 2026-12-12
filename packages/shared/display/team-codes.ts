// data/teams/codes.json: the phone score bug's three-letter team codes (docs/specs/m2-phone-layout.md,
// Decision 14). Display only: the sim never reads them. This file sits outside packages/shared/src on
// purpose, because a save records a hash of every file under packages/sim/src and packages/shared/src
// (packages/app/vite.config.ts) and reads as older when it moves; a display-only schema must not do that.
// Only the worker imports it (it pulls in zod).

import { z } from "zod";

const code = z.string().regex(/^[A-Z]{3}$/, "a team code is three capital letters");

export const teamCodesSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    /** Nickname (data/teams/names.json) -> code. */
    codes: z.record(z.string().min(1), code),
  })
  .superRefine((t, ctx) => {
    const seen = new Map<string, string>();
    for (const [nickname, c] of Object.entries(t.codes)) {
      const other = seen.get(c);
      if (other !== undefined) ctx.addIssue({ code: "custom", message: `code ${c} is used by both ${other} and ${nickname}` });
      seen.set(c, nickname);
    }
  });

export type TeamCodes = Readonly<Record<string, string>>;

/**
 * The checked codes, keyed by nickname. Throws if the file fails its schema, if a team in
 * `nicknames` (data/teams/names.json) has no code, or if the file codes a team that isn't there.
 */
export function parseTeamCodes(v: unknown, nicknames: readonly string[]): TeamCodes {
  const codes = teamCodesSchema.parse(v).codes;
  const missing = nicknames.filter((n) => !Object.hasOwn(codes, n));
  if (missing.length > 0) throw new Error(`no code for ${missing.join(", ")}`);
  const known = new Set(nicknames);
  const extra = Object.keys(codes).filter((n) => !known.has(n));
  if (extra.length > 0) throw new Error(`codes for teams not in data/teams/names.json: ${extra.join(", ")}`);
  return codes;
}
