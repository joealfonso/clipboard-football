// How good a player is now, and who the user trains: what the state's `training` says that the rest
// of the franchise reads (docs/specs/m5-your-guy-systems.md). It imports no other franchise file, so
// depth, injuries, summary and training.ts can all read it.

import type { FranchiseState, PoolPlayer, TrainingEntry } from "../../../shared/src/franchise";

export const MAX_RATING = 99;

export type Rated = Pick<PoolPlayer, "ratings" | "skills">;

const currentCache = new WeakMap<readonly TrainingEntry[], { readonly players: readonly PoolPlayer[]; readonly out: readonly PoolPlayer[] }>();

export const isBase = (p: Rated, rating: string): boolean => Object.hasOwn(p.ratings, rating);

export const valueOf = (p: Rated, rating: string): number => (isBase(p, rating) ? (p.ratings as Readonly<Record<string, number>>)[rating] : p.skills[rating]) ?? 0;

/**
 * Every pool player with the logged points of every source added, at most 99. The same array until
 * the log changes, so the caches keyed on it (overalls, playerIndex) stay right.
 */
export function currentPlayers(state: Pick<FranchiseState, "players" | "training">): readonly PoolPlayer[] {
  const log = state.training?.log;
  if (log === undefined || log.length === 0) return state.players;
  const hit = currentCache.get(log);
  if (hit !== undefined && hit.players === state.players) return hit.out;
  const added = new Map<string, Map<string, number>>();
  for (const e of log) {
    const mine = added.get(e.playerId) ?? new Map<string, number>();
    mine.set(e.rating, (mine.get(e.rating) ?? 0) + e.points);
    added.set(e.playerId, mine);
  }
  const out = state.players.map((p) => {
    const mine = added.get(p.id);
    if (mine === undefined) return p;
    const ratings: Record<string, number> = { ...p.ratings };
    const skills: Record<string, number> = { ...p.skills };
    for (const [r, points] of mine) (isBase(p, r) ? ratings : skills)[r] = Math.min(MAX_RATING, valueOf(p, r) + points);
    return { ...p, ratings: ratings as PoolPlayer["ratings"], skills };
  });
  currentCache.set(log, { players: state.players, out });
  return out;
}

/** The user's project, or null. */
export function currentProject(state: Pick<FranchiseState, "training">): string | null {
  return state.training?.project ?? null;
}
