// What the roster screens read about a team beyond its summary (docs/specs/m5-rosters-design.md,
// "Needed from the sim"): whose order it is, expected snaps, stamina and who is hurt. The worker puts
// it together from the sim's own views and works nothing out itself. A part whose switch is off is
// left out, so a franchise from before M5 sends nothing new.

import { POSITIONS } from "@clipboard-football/shared";
import type { FranchiseData, FranchiseResult, FranchiseState, Position, SeasonResult, TeamId } from "@clipboard-football/shared";
import { currentProject, expectedSnapShares, gamesLeft, playerIndex, rosterLimits, stillPlaying, teamDepth, teamHurt } from "@clipboard-football/sim";
import type { GameHealth, HurtName, RosterFacts, TeamHealth } from "./protocol";

/** A sim view these screens can't do without: an error here is a fault in the worker, never the player's. */
function must<T>(r: FranchiseResult<T>): T {
  if (!r.ok) throw new Error(`roster facts: ${JSON.stringify(r.error)}`);
  return r.value;
}

/** A team's roster facts, or undefined with every M5 switch off. */
export function rosterFacts(state: FranchiseState, data: FranchiseData, teamId: TeamId): RosterFacts | undefined {
  const on = state.settings.roster;
  if (on === undefined || !(on.depth || on.rotation || on.injuries)) return undefined;
  // Snaps and an order to change mean nothing until the rosters are full.
  const drafted = state.phase !== "draft";
  const ids = state.rosters[teamId] ?? [];
  const order =
    !on.depth || !drafted || teamId !== state.settings.userTeam
      ? {}
      : { order: { byUser: POSITIONS.filter((p) => teamDepth(state, data, teamId)[p].byUser), closed: orderClosed(state, data) } };
  return {
    depth: on.depth,
    ...order,
    ...(on.rotation ? { stamina: Object.fromEntries(ids.map((id) => [id, state.stamina?.[id] ?? 0])) } : {}),
    ...(on.rotation && drafted ? { snaps: must(expectedSnapShares(state, data, teamId)) } : {}),
    hurt: on.injuries ? must(teamHurt(state, data, teamId)) : [],
  };
}

/** Why the user can't change his order now, or null. The sim refuses the first and a finished season itself; out of the playoffs there is no next game to set it for. */
function orderClosed(state: FranchiseState, data: FranchiseData): "gameInProgress" | "seasonOver" | null {
  if (state.userGameInProgress !== undefined && state.userGameInProgress !== null) return "gameInProgress";
  return state.phase === "complete" || !stillPlaying(state, data, state.settings.userTeam) ? "seasonOver" : null;
}

/** The user's team for the hub, week results and his guy's screens; undefined with every M5 switch off, and in the draft. */
export function teamHealth(state: FranchiseState, data: FranchiseData): TeamHealth | undefined {
  const me = state.settings.userTeam;
  const roster = state.phase === "draft" ? undefined : rosterFacts(state, data, me);
  if (roster === undefined) return undefined;
  const depth = teamDepth(state, data, me);
  const limits = rosterLimits(data);
  const starters = new Set(POSITIONS.flatMap((p) => depth[p].order.slice(0, limits[p].min)));
  return {
    roster,
    startersOut: roster.hurt.filter((h) => !h.playsHurt && starters.has(h.playerId)).length,
    guySafe: state.settings.roster?.injuries === true && data.rosterPlay?.injuries.projectProtected === true && currentProject(state) !== null,
    game: gameHealth(state, roster),
  };
}

const latest = (rs: readonly SeasonResult[]): SeasonResult | null => rs.reduce<SeasonResult | null>((a, r) => (a === null || r.week > a.week ? r : a), null);

/** Who the user's latest final game cost him, longest absence first, and who is back after missing it. Null before his first game and with injuries off. */
function gameHealth(state: FranchiseState, roster: RosterFacts): GameHealth | null {
  if (state.settings.roster?.injuries !== true) return null;
  const me = state.settings.userTeam;
  const { results, playoffs } = state.season;
  const game = latest([...results, ...playoffs.results].filter((r) => r.home === me || r.away === me));
  if (game === null) return null;
  const index = playerIndex(state.players);
  const named = (id: string): { readonly name: string; readonly position: Position } => {
    const p = index.get(id);
    return { name: p?.name ?? id, position: p?.position ?? "QB" };
  };
  const now = new Set((state.injuries ?? []).filter((i) => i.gameId === game.gameId).map((i) => i.playerId));
  const hurt: HurtName[] = roster.hurt
    .filter((h) => now.has(h.playerId))
    .map((h) => ({ ...h, name: named(h.playerId).name }))
    .sort((a, b) => b.gamesLeft - a.gamesLeft);
  // The state as it was before the game: who was out for it.
  const without = (rs: readonly SeasonResult[]): SeasonResult[] => rs.filter((r) => r.gameId !== game.gameId);
  const before: FranchiseState = { ...state, season: { ...state.season, results: without(results), playoffs: { ...playoffs, results: without(playoffs.results) } }, injuries: (state.injuries ?? []).filter((i) => i.gameId !== game.gameId) };
  const back = (state.rosters[me] ?? []).filter((id) => gamesLeft(before, id) > 0 && gamesLeft(state, id) === 0).map((playerId) => ({ playerId, ...named(playerId) }));
  return { gameId: game.gameId, hurt, back };
}
