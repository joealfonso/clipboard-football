// The AI teams' fill rule (M6 A, designed, docs/specs/m6a-roster-moves-build.md): how a team below a
// position's minimum, over the roster size or under it gets back to a legal roster. One pure
// function, fillRoster, used in three places: every AI team when a week closes (fillLeague), the
// partner's real roster after a trade, and the roster the partner decides an offer on (trade.ts).
//
// Steps: a position below its minimum signs its most valued healthy free man, cutting first when the roster
// is full; a roster over its size cuts; one under it signs, at a position under its target first,
// then under its maximum. A cut is the least valued player at a position above its minimum. Value is
// the trade model's (trade-ai.ts): position weight x curve x the factor of the role the man holds, or
// would hold, on that roster, and with opinions on the team's own (opinion.ts). Ties go to the lower id. A position with nobody free is skipped, so
// the caller checks the result. No position is ever signed past its maximum.
//
// With rotation or injuries on the value stays the role factors', not the need model's (need.ts): by
// snap shares a second kicker and a third quarterback are worth 0 each, so the lower id would settle
// who goes. So a cut ignores injury too, and a team never drops a star because he is out. The hurt
// count toward a minimum: a position short of healthy men has them play hurt (injuries.ts).
//
// Who is free is the caller's: real free players (freeMen), or replacement-level men who don't exist
// (replacementMen), so an offer's answer never depends on the free pool.

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, MoveRecord, OfficeConfig, PoolPlayer, TeamId, TradeAiConfig, TradeSideValue } from "../../../shared/src/franchise";
import { gamesLeftWith } from "./injuries";
import { rosterLimits } from "./limits";
import type { RosterLimits } from "./limits";
import { assignRosterNumbers } from "./numbers";
import { opinionsOn, seasonRecord, teamEye } from "./opinion";
import { byOverallThenId, overalls } from "./overall";
import { playerIndex } from "./pool";
import { idKey, OFFICE_STREAMS, stream } from "./streams";
import { publicEye, rosterValues } from "./trade-ai";
import type { Eye, RatedPlayer } from "./trade-ai";
import { currentPlayers } from "./training";

/** Whether this franchise has signings, cuts and uneven trades. */
export function movesOn(state: FranchiseState): boolean {
  return state.settings.office?.moves === true;
}

/** The men a team may sign at a position, given the ids it has signed so far in this fill. */
export type FreeMen = (position: Position, signed: ReadonlySet<string>) => readonly RatedPlayer[];

/** The players a team cut this season: it can't sign them back. */
export function cutThisSeason(state: FranchiseState, teamId: TeamId): Set<string> {
  return new Set((state.moves ?? []).filter((m) => m.kind === "cut" && m.teamId === teamId && m.season === state.season.index).map((m) => m.playerId));
}

/** Every player on no roster, rated, in the pool's order. `out` is how many of `teamId`'s games he would miss if it signed him now; absent when healthy. */
export function freePool(state: FranchiseState, data: FranchiseData, teamId: TeamId): RatedPlayer[] {
  const held = new Set(Object.values(state.rosters).flat());
  const ovr = overalls(currentPlayers(state), data.overallWeights);
  return state.players.filter((p) => !held.has(p.id)).map((p) => {
    const out = gamesLeftWith(state, p.id, teamId);
    return { id: p.id, position: p.position, overall: ovr.get(p.id) ?? 0, ...(out === 0 ? {} : { out }) };
  });
}

/** The real free players a team may sign. */
export function freeMen(state: FranchiseState, data: FranchiseData, teamId: TeamId): FreeMen {
  const barred = cutThisSeason(state, teamId);
  const free = freePool(state, data, teamId).filter((p) => !barred.has(p.id));
  return (position, signed) => free.filter((p) => p.position === position && !signed.has(p.id));
}

export interface Replacements {
  readonly men: FreeMen;
  /** Whether an id is one of these men's, never a player's. */
  readonly isReplacement: (id: string) => boolean;
}

/**
 * Replacement-level men (office.json), as many as are asked for. Their ids start with a mark no
 * player's id starts with, and sort after letters and digits, so a real player wins a tie.
 */
export function replacementMen(players: readonly PoolPlayer[], office: OfficeConfig): Replacements {
  let mark = "~";
  while (players.some((p) => p.id.startsWith(mark))) mark += "~";
  const men: FreeMen = (position, signed) => {
    let n = 1;
    while (signed.has(`${mark}${position}${n}`)) n++;
    return [{ id: `${mark}${position}${n}`, position, overall: office.replacement[position] }];
  };
  return { men, isReplacement: (id) => id.startsWith(mark) };
}

export interface FillMove {
  readonly kind: MoveRecord["kind"];
  readonly player: RatedPlayer;
}

export interface FilledRoster {
  /** The players who stay in their order, then the signed ones in the order signed. */
  readonly roster: readonly RatedPlayer[];
  /** In the order made. */
  readonly moves: readonly FillMove[];
}

/** The most valued man free at any of `positions`, each at the role he would hold on `roster`; ties to the lower id. */
function bestMan(roster: readonly RatedPlayer[], positions: readonly Position[], men: FreeMen, signed: ReadonlySet<string>, limits: RosterLimits, eye: Eye): RatedPlayer | null {
  let best: { readonly man: RatedPlayer; readonly value: number } | null = null;
  for (const position of positions) {
    const mates = roster.filter((x) => x.position === position);
    for (const man of men(position, signed)) {
      const starts = mates.filter((x) => byOverallThenId(x, man) < 0).length < limits[position].min;
      const value = eye.base(man) * eye.factor(starts ? "starter" : "bench");
      if (best === null || value > best.value || (value === best.value && man.id < best.man.id)) best = { man, value };
    }
  }
  return best?.man ?? null;
}

/** The least valued player at a position above its minimum, or null when there is none; ties to the lower id. */
function leastMan(roster: readonly RatedPlayer[], limits: RosterLimits, config: TradeAiConfig, eye: Eye): RatedPlayer | null {
  const over = new Set(POSITIONS.filter((p) => roster.filter((x) => x.position === p).length > limits[p].min));
  let least: { readonly id: string; readonly value: number } | null = null;
  // rosterValues is in id order, so the first of a tie has the lower id.
  for (const v of rosterValues(roster, limits, config, null, eye)) if (over.has(v.position) && (least === null || v.value < least.value)) least = { id: v.playerId, value: v.value };
  return least === null ? null : (roster.find((x) => x.id === least.id) ?? null);
}

/** The roster brought to `size` with every position at its minimum, as far as the men free allow. `eye` is how the team values players. */
export function fillRoster(roster: readonly RatedPlayer[], size: number, men: FreeMen, limits: RosterLimits, config: TradeAiConfig, eye: Eye = publicEye(config)): FilledRoster {
  let now: readonly RatedPlayer[] = roster;
  const moves: FillMove[] = [];
  const signed = new Set<string>();
  const count = (p: Position): number => now.filter((x) => x.position === p).length;
  const best = (positions: readonly Position[], from: FreeMen = men): RatedPlayer | null => bestMan(now, positions, from, signed, limits, eye);
  const healthy: FreeMen = (position, by) => men(position, by).filter((x) => (x.out ?? 0) === 0);
  const sign = (player: RatedPlayer): void => {
    now = [...now, player];
    signed.add(player.id);
    moves.push({ kind: "sign", player });
  };
  const cut = (): boolean => {
    const player = leastMan(now, limits, config, eye);
    if (player === null) return false;
    now = now.filter((x) => x.id !== player.id);
    moves.push({ kind: "cut", player });
    return true;
  };

  for (const position of POSITIONS) {
    while (count(position) < limits[position].min) {
      const man = best([position], healthy);
      if (man === null || (now.length >= size && !cut())) break;
      sign(man);
    }
  }
  while (now.length > size) if (!cut()) break;
  while (now.length < size) {
    const man = best(POSITIONS.filter((p) => count(p) < limits[p].target)) ?? best(POSITIONS.filter((p) => count(p) < limits[p].max));
    if (man === null) break;
    sign(man);
  }
  return { roster: now, moves };
}

/** A side's value with the replacement men moved out of `changes`, which lists real players only. */
export function withReplacements(side: TradeSideValue, isReplacement: (id: string) => boolean): TradeSideValue {
  const replacements = side.changes.flatMap(({ playerId, after }) => {
    if (!isReplacement(playerId) || after === null) return [];
    const { playerId: _id, ...man } = after;
    void _id;
    return [man];
  });
  return replacements.length === 0 ? side : { ...side, changes: side.changes.filter((c) => !isReplacement(c.playerId)), replacements };
}

/**
 * Numbers for the players a team signed, written into `numbers`, which already holds everyone
 * else's on `roster`: in id order, each a draw from the numbers left. The draw depends on the season,
 * the team and the player, so the same move gives the same number. The player with no legal number
 * left, or null.
 */
export function numberSigned(state: FranchiseState, data: FranchiseData, teamId: TeamId, roster: readonly string[], signed: readonly RatedPlayer[], numbers: Record<string, number>): RatedPlayer | null {
  const isNew = new Set(signed.map((p) => p.id));
  const taken = new Set<number>();
  for (const id of roster) {
    const n = numbers[id];
    if (n !== undefined && !isNew.has(id)) taken.add(n);
  }
  const team = state.season.index * state.teams.length + state.teams.findIndex((t) => t.id === teamId);
  for (const p of [...signed].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const made = assignRosterNumbers([p], data.game.engine.rules, stream(state.seed, OFFICE_STREAMS.officeNumbers, team, idKey(p.id)), taken);
    if (!made.ok) return p;
    const n = made.numbers[p.id] as number;
    numbers[p.id] = n;
    taken.add(n);
  }
  return null;
}

/** A fill's moves as the state logs them. */
export function moveRecords(state: FranchiseState, week: number | null, teamId: TeamId, moves: readonly FillMove[]): MoveRecord[] {
  return moves.map(({ kind, player }) => ({ season: state.season.index, week, teamId, playerId: player.id, kind }));
}

/** The state with more moves in its log. The key is there only once there is a move. */
export function withMoves(state: FranchiseState, records: readonly MoveRecord[]): FranchiseState {
  return records.length === 0 ? state : { ...state, moves: [...(state.moves ?? []), ...records] };
}

/** Each team's win percentage over the season's results, a tie counting half; 0 with no game. */
function winPct(state: FranchiseState): Map<TeamId, number> {
  return new Map(state.teams.map((t) => [t.id, seasonRecord(state, t.id).pct]));
}

/** One team's roster filled from the free players, numbered and logged; the same state when nothing can be done. */
function fillTeam(state: FranchiseState, data: FranchiseData, teamId: TeamId, week: number | null): FranchiseState {
  const limits = rosterLimits(data);
  const roster = ratedRoster(state, data, teamId);
  const free = freeMen(state, data, teamId);
  const eye = opinionsOn(state) ? teamEye(state, data, teamId) : publicEye(data.tradeAi);
  // A position whose legal numbers are all worn signs nobody: the fill is done again without it.
  const noNumber = new Set<Position>();
  for (;;) {
    const filled = fillRoster(roster, data.roster.rosterSize, (p, signed) => (noNumber.has(p) ? [] : free(p, signed)), limits, data.tradeAi, eye);
    if (filled.moves.length === 0) return state;
    const ids = filled.roster.map((p) => p.id);
    const numbers: Record<string, number> = { ...state.numbers };
    for (const m of filled.moves) if (m.kind === "cut") Reflect.deleteProperty(numbers, m.player.id);
    const without = numberSigned(state, data, teamId, ids, filled.moves.filter((m) => m.kind === "sign").map((m) => m.player), numbers);
    if (without === null) return withMoves({ ...state, rosters: { ...state.rosters, [teamId]: ids }, numbers }, moveRecords(state, week, teamId, filled.moves));
    noNumber.add(without.position);
  }
}

/** A team's roster, rated, in the order its players joined. */
export function ratedRoster(state: FranchiseState, data: FranchiseData, teamId: TeamId): RatedPlayer[] {
  const index = playerIndex(state.players);
  const ovr = overalls(currentPlayers(state), data.overallWeights);
  return (state.rosters[teamId] ?? []).flatMap((id) => {
    const p = index.get(id);
    return p === undefined ? [] : [{ id, position: p.position, overall: ovr.get(id) ?? 0 }];
  });
}

/**
 * Every AI team that is short or over, filled when a week closes: the worst record first, ties in
 * league order, so a player one team cuts is free for the next. Never the user's team. `week` is the
 * week open now, which the moves are logged with. The state itself when no team needs anything.
 */
export function fillLeague(state: FranchiseState, data: FranchiseData, week: number | null): FranchiseState {
  const limits = rosterLimits(data);
  const short = state.teams.filter((t) => {
    if (t.id === state.settings.userTeam) return false;
    const roster = ratedRoster(state, data, t.id);
    return roster.length !== data.roster.rosterSize || POSITIONS.some((p) => roster.filter((x) => x.position === p).length < limits[p].min);
  });
  if (short.length === 0) return state;
  const pct = winPct(state);
  // The sort is stable, so teams level on percentage stay in league order.
  return short.sort((a, b) => (pct.get(a.id) ?? 0) - (pct.get(b.id) ?? 0)).reduce((s, t) => fillTeam(s, data, t.id, week), state);
}
