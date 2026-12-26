// Who would take the field for a call (M3 recommendations, milestone B). The engine's own fill
// (onField, engine/players.ts) over the pool with the unavailable players taken out, pool order
// kept, so with nobody out it is exactly the unit the engine fields.

import type { Slots, TeamPool } from "../../../shared/src/engine";
import { POSITIONS } from "../../../shared/src/engine";
import type { Field } from "../engine/effects";
import { byPosition, onField } from "../engine/players";
import { cardsOf, type CardLookup } from "../engine/standouts";

/** One team as the engine sees it in this game (gamePlayers, home field applied). */
export interface TeamInput {
  readonly pool: TeamPool;
  /** The pool as the player cards show it (before home field), which decides who is elite. Absent: `pool`. */
  readonly cards?: TeamPool;
  /** Ids of players who can't play. Always empty in the game until M5. */
  readonly unavailable?: readonly string[];
}

export interface Matchup {
  /** The team with the ball. */
  readonly offense: TeamInput;
  readonly defense: TeamInput;
}

/** The pool without its unavailable players; the pool itself when nobody is out. */
export function availablePool(team: TeamInput): TeamPool {
  const out = new Set(team.unavailable ?? []);
  if (out.size === 0) return team.pool;
  const known = new Set(team.pool.players.map((p) => p.id));
  for (const id of out) if (!known.has(id)) throw new RangeError(`unavailable player ${id} is not on ${team.pool.name}`);
  return { ...team.pool, players: team.pool.players.filter((p) => !out.has(p.id)) };
}

/** Whether the pool has enough players at every position for a unit. */
export function canField(pool: TeamPool, slots: Slots): boolean {
  const have = byPosition(pool);
  return POSITIONS.every((p) => (have[p]?.length ?? 0) >= (slots[p] ?? 0));
}

export type Lineup = { readonly ok: true; readonly field: Field } | { readonly ok: false; readonly code: "cannotFieldUnit" };

/** The players a formation or package puts on the field from an available pool. */
export function lineup(pool: TeamPool, slots: Slots, what: string): Lineup {
  return canField(pool, slots) ? { ok: true, field: onField(pool, slots, what) } : { ok: false, code: "cannotFieldUnit" };
}

/** Card ratings by player id, looked up as the engine does. */
export function cardLookup(m: Matchup): CardLookup {
  const a = cardsOf(m.offense.cards ?? m.offense.pool);
  const b = cardsOf(m.defense.cards ?? m.defense.pool);
  return (p) => a.get(p.id) ?? b.get(p.id) ?? p;
}
