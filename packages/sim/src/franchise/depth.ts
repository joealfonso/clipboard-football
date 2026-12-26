// The user's depth chart (M5 milestone A, docs/specs/m5-rosters-systems.md): who is first, second
// and so on at each position. Without an order of the user's, and always for the AI teams, it is
// best by overall as trained so far (current.ts), ties by id. With settings.roster.depth on, the user can put his own order on any
// position; only those are stored (state.depth), and everything here is worked out from them and
// the roster as it stands:
//
// - Listed players keep their stored order. A listed player no longer on the roster is skipped but
//   stays listed, so he has his place again if he comes back.
// - A player on the roster who is not listed (he came in a trade) goes ahead of the first listed
//   player with a lower overall, or last when there is none. Several are placed best first.
//
// The team pool the engine plays from and the team views read this order (summary.ts depthChart).
// The trade model does not: it keeps its own order by overall (trade-ai.ts).
//
// An edit that is not allowed returns a typed error and leaves the state unchanged (Locked 8).

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { DepthOrder, FranchiseData, FranchiseError, FranchiseResult, FranchiseState, TeamId } from "../../../shared/src/franchise";
import { currentPlayers } from "./current";
import { err, ok } from "./errors";
import { byOverallThenId, overalls } from "./overall";
import { playerIndex } from "./pool";

interface Ranked {
  readonly id: string;
  readonly overall: number;
}

/** A stored order with the unlisted players put in, the listed ones missing from the roster still in their places. */
function withNewcomers(stored: readonly string[], roster: readonly Ranked[]): string[] {
  const here = new Map(roster.map((p) => [p.id, p.overall]));
  const listed = new Set(stored);
  const before = new Map<string, string[]>();
  const last: string[] = [];
  for (const p of roster) {
    if (listed.has(p.id)) continue;
    const anchor = stored.find((id) => (here.get(id) ?? Number.POSITIVE_INFINITY) < p.overall);
    if (anchor === undefined) last.push(p.id);
    else before.set(anchor, [...(before.get(anchor) ?? []), p.id]);
  }
  return [...stored.flatMap((id) => [...(before.get(id) ?? []), id]), ...last];
}

/** A team's players at each position, best by overall first, ties by id: the automatic order. */
function rosterByOverall(state: FranchiseState, data: FranchiseData, teamId: TeamId): Record<Position, Ranked[]> {
  const players = currentPlayers(state);
  const index = playerIndex(players);
  const ovr = overalls(players, data.overallWeights);
  const at = Object.fromEntries(POSITIONS.map((p) => [p, [] as Ranked[]])) as Record<Position, Ranked[]>;
  for (const id of state.rosters[teamId] ?? []) {
    const p = index.get(id);
    if (p !== undefined) at[p.position].push({ id, overall: ovr.get(id) ?? 0 });
  }
  for (const p of POSITIONS) at[p].sort(byOverallThenId);
  return at;
}

/** A team's order at every position, and whether it is the user's own. */
export function teamDepth(state: FranchiseState, data: FranchiseData, teamId: TeamId): Record<Position, DepthOrder> {
  const at = rosterByOverall(state, data, teamId);
  const users = state.settings.roster?.depth === true && teamId === state.settings.userTeam ? state.depth : undefined;
  const out = {} as Record<Position, DepthOrder>;
  for (const position of POSITIONS) {
    const roster = at[position];
    const stored = users?.[position];
    const here = new Set(roster.map((p) => p.id));
    const order = stored === undefined ? [...here] : withNewcomers(stored, roster).filter((id) => here.has(id));
    out[position] = { position, order, byUser: stored !== undefined };
  }
  return out;
}

/** Why the user can't change his order at a position now, or null: the switch, the phase, his game in progress, then the position. */
function closed(state: FranchiseState, position: Position): FranchiseError | null {
  if (state.settings.roster?.depth !== true) return { code: "depthOff" };
  if (state.phase === "draft" || state.phase === "complete") return { code: "depthClosed", phase: state.phase };
  const inProgress = state.userGameInProgress;
  if (inProgress !== undefined && inProgress !== null) return { code: "gameInProgress", gameId: inProgress.gameId };
  return POSITIONS.includes(position) ? null : { code: "unknownPosition", position: String(position) };
}

/** Whether a player is the user's and plays the position, as a typed error or null. */
function notThere(state: FranchiseState, position: Position, playerId: string): FranchiseError | null {
  const { userTeam } = state.settings;
  const player = playerIndex(state.players).get(playerId);
  if (player === undefined || !(state.rosters[userTeam] ?? []).includes(playerId)) return { code: "notYourPlayer", playerId: String(playerId), teamId: userTeam };
  return player.position === position ? null : { code: "wrongPosition", playerId, position: player.position, asked: position };
}

/** Stores the user's order of the players he has now. A listed player who is gone keeps his place in the list, and the others fill the places around him. */
function store(state: FranchiseState, data: FranchiseData, position: Position, order: readonly string[]): FranchiseState {
  const stored = state.depth?.[position] ?? [];
  const here = new Set(order);
  let next = 0;
  const list = withNewcomers(stored, rosterByOverall(state, data, state.settings.userTeam)[position]).map((id) => (here.has(id) ? (order[next++] as string) : id));
  return { ...state, depth: { ...state.depth, [position]: list } };
}

/**
 * Sets the user's whole order at a position: every player he has there, once each. Allowed from the
 * end of the draft to the end of the season, while his game is not in progress.
 */
export function setDepthOrder(state: FranchiseState, data: FranchiseData, position: Position, order: readonly string[]): FranchiseResult<FranchiseState> {
  const shut = closed(state, position);
  if (shut !== null) return err(shut);
  const now = teamDepth(state, data, state.settings.userTeam)[position];
  const asked = Array.isArray(order) ? order : [];
  const seen = new Set<string>();
  for (const id of asked) {
    const bad = notThere(state, position, id);
    if (bad !== null) return err(bad);
    if (seen.has(id)) return err({ code: "badDepthOrder", position, playerId: id, reason: "duplicate" });
    seen.add(id);
  }
  const missing = now.order.find((id) => !seen.has(id));
  if (missing !== undefined) return err({ code: "badDepthOrder", position, playerId: missing, reason: "missing" });
  return ok(store(state, data, position, asked));
}

/** Swaps a player of the user's with the man one place above him at his position. The position's order becomes the user's. */
export function moveUpDepth(state: FranchiseState, data: FranchiseData, position: Position, playerId: string): FranchiseResult<FranchiseState> {
  const shut = closed(state, position) ?? notThere(state, position, playerId);
  if (shut !== null) return err(shut);
  const now = teamDepth(state, data, state.settings.userTeam)[position];
  const i = now.order.indexOf(playerId);
  if (i === 0) return err({ code: "alreadyFirst", playerId, position });
  const order = [...now.order];
  order[i] = order[i - 1] as string;
  order[i - 1] = playerId;
  return ok(store(state, data, position, order));
}

/** Puts a position back to automatic, best by overall first. With no position left in the user's order the state holds no `depth`, as before any edit. */
export function setDepthAutomatic(state: FranchiseState, position: Position): FranchiseResult<FranchiseState> {
  const shut = closed(state, position);
  if (shut !== null) return err(shut);
  if (state.depth?.[position] === undefined) return err({ code: "alreadyAutomatic", position });
  const depth = { ...state.depth };
  Reflect.deleteProperty(depth, position);
  const next = { ...state, depth };
  if (Object.keys(depth).length === 0) Reflect.deleteProperty(next, "depth");
  return ok(next);
}
