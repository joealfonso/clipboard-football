// Helpers for the spec-derived tests of M5 milestone C, injuries
// (docs/specs/m5-rosters-systems.md, section C). Written from the spec, the shared types and the
// exported signatures; franchise/injuries.ts was not read for expectations.
//
// Who is out is worked out here, from the stored injuries, the final games and the rosters, and
// checked against the on-field lists of the records. The injury module is never asked who is out.

import type { FranchiseData, FranchiseState, InjuryNotice, InjuryRates, PlayerInjury, RosterSettings, TeamId } from "../../../shared/src/franchise";
import { INJURY_POSITIONS } from "../../../shared/src/franchise";
import type { OnFieldSide } from "../../../shared/src/play";
import { createFranchise, gameInjuryNotices, gameSetup, openRound, openWeek, playoffKit, runDraft, setAutoDraft, simFranchiseWeek, stateKit, trainWeek } from "../../src/franchise";
import type { GameRecord, GameSetup } from "../../src/loop/play";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { onFieldOf, otherTeam, type PlayEvent } from "./spec-m5-rotation-support";
import { POSITIONS, specOverall, SPEC_MIN, value } from "./spec-support";
import type { Position } from "./spec-support";
import type { Team } from "../../src/game/types";

export const ALL_ON: RosterSettings = { depth: true, rotation: true, injuries: true };

export const injuryBundle = (): FranchiseData => loadFranchise();

export function draftedWith(data: FranchiseData, seed: number, roster: Partial<RosterSettings> | undefined, userTeam: TeamId = "T08", training?: boolean): FranchiseState {
  const made = value(createFranchise(data, { seed, userTeam, draftSlot: "random", ...(roster === undefined ? {} : { roster }), ...(training === undefined ? {} : { training }) }));
  return value(runDraft(value(setAutoDraft(made, true)), data)).state;
}

/** The data with some positions' injury figures replaced; every other position keeps its own, or gets `others`. */
export function withRates(data: FranchiseData, change: (rates: InjuryRates, position: string) => InjuryRates): FranchiseData {
  const file = data.injuryRates as NonNullable<FranchiseData["injuryRates"]>;
  const positions = Object.fromEntries(INJURY_POSITIONS.map((p) => [p, change(file.positions[p], p)])) as typeof file.positions;
  return { ...data, injuryRates: { ...file, positions } };
}

export const noInjuries = (data: FranchiseData): FranchiseData => withRates(data, (r) => ({ ...r, injuriesPer1000Snaps: 0 }));
export const timesRates = (data: FranchiseData, k: number): FranchiseData => withRates(data, (r) => ({ ...r, injuriesPer1000Snaps: r.injuriesPer1000Snaps * k }));

/** An injured man misses exactly `games` later games ("season": the rest of it). */
export function missing(rate: number, back: number, games: number | "season"): InjuryRates {
  return {
    injuriesPer1000Snaps: rate,
    sameGameReturnShare: back,
    gamesMissed:
      games === "season"
        ? { exactly: [], tail: { atLeastGames: 1, probability: 1 } }
        : { exactly: [{ games, probability: 1 }], tail: { atLeastGames: games + 1, probability: 0 } },
  };
}

export const SNAP_KINDS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);
export const DEFENSIVE: ReadonlySet<Position> = new Set(["DL", "LB", "CB", "S"]);

export const plays = (record: Pick<GameRecord, "events">): { e: PlayEvent; i: number }[] =>
  record.events.flatMap((e, i) => (e.t === "play" ? [{ e, i }] : []));

/** A side's on-field list of a play: offense is the team that snapped or kicked. */
export function fieldFor(e: PlayEvent, side: Team): OnFieldSide | undefined {
  const on = onFieldOf(e);
  if (on === undefined) return undefined;
  return e.before.possession === side ? on.offense : on.defense;
}

export const onPlay = (e: PlayEvent, id: string): boolean => {
  const on = onFieldOf(e);
  if (on === undefined) return false;
  return [...Object.values(on.offense), ...Object.values(on.defense)].some((ids) => (ids as readonly string[]).includes(id));
};

/** The team's men at a position, best by overall, ties by id (no user order). */
export function best(state: FranchiseState, data: FranchiseData, team: TeamId, position: Position): string[] {
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const ovr = (id: string): number => specOverall(byId.get(id) as FranchiseState["players"][number], data.overallWeights);
  return (state.rosters[team] as readonly string[])
    .filter((id) => byId.get(id)?.position === position)
    .sort((a, b) => ovr(b) - ovr(a) || (a < b ? -1 : 1));
}

// ---------------------------------------------------------------- games left, from the stored injuries

/** A game's place in the season: its week, or 100 + playoff round. */
export function orderOf(state: FranchiseState, gameId: string): number {
  const g = state.season.schedule.find((x) => x.id === gameId);
  if (g !== undefined) return g.week;
  const p = state.season.playoffs.games.find((x) => x.id === gameId);
  if (p === undefined) throw new Error(`no game ${gameId}`);
  return 100 + p.round;
}

/** Games each hurt man still misses, counted on his current team's final games since. 0 and absent: available. */
export function leftByPlayer(state: FranchiseState): Map<string, number> {
  const teamOf = new Map(Object.entries(state.rosters).flatMap(([t, ids]) => ids.map((id) => [id, t] as const)));
  const finals = new Map<TeamId, number[]>();
  for (const r of [...state.season.results, ...state.season.playoffs.results]) {
    for (const t of [r.home, r.away]) finals.set(t, [...(finals.get(t) ?? []), orderOf(state, r.gameId)]);
  }
  const out = new Map<string, number>();
  for (const i of state.injuries ?? []) {
    const since = orderOf(state, i.gameId);
    const played = (finals.get(teamOf.get(i.playerId) as string) ?? []).filter((o) => o > since).length;
    const left = i.gamesOut - played;
    if (left > (out.get(i.playerId) ?? 0)) out.set(i.playerId, left);
  }
  return out;
}

export interface Room {
  healthy: string[];
  /** Men with games left, fewest first, ties by depth. */
  hurt: string[];
}

export function room(state: FranchiseState, data: FranchiseData, team: TeamId, position: Position, left: ReadonlyMap<string, number>): Room {
  const order = best(state, data, team, position);
  const hurt = order.filter((id) => (left.get(id) ?? 0) > 0);
  hurt.sort((a, b) => (left.get(a) as number) - (left.get(b) as number) || order.indexOf(a) - order.indexOf(b));
  return { healthy: order.filter((id) => (left.get(id) ?? 0) <= 0), hurt };
}

// ---------------------------------------------------------------- a season, game by game

export interface Played {
  /** The franchise as it stood when the game was played (the week's start). */
  readonly before: FranchiseState;
  readonly game: { readonly id: string; readonly home: TeamId; readonly away: TeamId };
  readonly setup: GameSetup;
  readonly record: GameRecord;
  readonly notices: readonly InjuryNotice[];
}

/** Sims the open week or round, pairing every record the spy caught with its game and its notices. The week's training comes before its games, so they are rebuilt from the state after it. */
export function playWeek(start: FranchiseState, data: FranchiseData, records: GameRecord[]): { state: FranchiseState; games: Played[] } {
  const state = trainWeek(start, data);
  const regular = state.phase === "regularSeason";
  const [week, round] = [openWeek(state), openRound(state)];
  const open = regular ? state.season.schedule.filter((g) => g.week === week) : state.season.playoffs.games.filter((g) => g.round === round);
  records.length = 0;
  const next = value(simFranchiseWeek(state, data, { includeUser: true })).state;
  if (records.length !== open.length) throw new Error(`${records.length} records for ${open.length} games`);
  const games = open.map((g) => {
    const setup = gameSetup(state, data, g, regular ? "regularSeason" : "postseason");
    const record = records.find((r) => r.seed === setup.seed);
    if (record === undefined) throw new Error(`no record for ${g.id}`);
    const kit = regular ? stateKit(state, data) : playoffKit(data, stateKit(state, data), g as (typeof state.season.playoffs.games)[number]);
    return { before: state, game: g, setup, record, notices: value(gameInjuryNotices(state, data, setup, kit, record)) };
  });
  return { state: next, games };
}

// ---------------------------------------------------------------- checks on one game

/**
 * Men out from earlier games must be on no play, unless the position has been short enough to need
 * them: the healthy men less the man hurt in this game so far are fewer than the engine's minimum.
 * Before any injury in the game, a position short from the start plays exactly the hurt men with the
 * fewest games left.
 */
export function outProblems(data: FranchiseData, p: Played): { problems: string[]; checked: number; forced: number } {
  const state = p.before;
  const left = leftByPlayer(state);
  const out = { problems: [] as string[], checked: 0, forced: 0 };
  for (const side of ["home", "away"] as const) {
    for (const position of INJURY_POSITIONS) {
      const r = room(state, data, p.game[side], position, left);
      if (r.hurt.length === 0) continue;
      const needed = Math.max(0, SPEC_MIN[position] - r.healthy.length);
      out.forced += needed;
      const never = new Set(r.hurt.slice(needed));
      const hurtHere = p.notices.filter((n) => n.kind === "hurt" && n.side === side && n.position === position);
      for (const { e, i } of plays(p.record)) {
        const soFar = hurtHere.filter((n) => n.play < i).length;
        const shortInGame = r.healthy.length - soFar < SPEC_MIN[position];
        for (const id of shortInGame ? [] : r.hurt) {
          out.checked++;
          if (onPlay(e, id)) out.problems.push(`${p.game.id} play ${i}: ${id} (${position}, ${left.get(id)} games left, ${r.healthy.length} healthy) is on the field`);
        }
        if (soFar === 0) for (const id of never) if (onPlay(e, id)) out.problems.push(`${p.game.id} play ${i}: ${id} plays hurt ahead of a man with fewer games left`);
      }
    }
  }
  out.problems = [...new Set(out.problems)].slice(0, 5);
  return out;
}

export interface NoticeChecks {
  problems: string[];
  hurt: number;
  back: number;
  cameIn: number;
  onPenalty: number;
}

/** Each notice against the on-field lists: the right play, side, man out and man in. */
export function noticeProblems(data: FranchiseData, p: Played): NoticeChecks {
  const out: NoticeChecks = { problems: [], hurt: 0, back: 0, cameIn: 0, onPenalty: 0 };
  const state = p.before;
  const left = leftByPlayer(state);
  const all = plays(p.record);
  const bad = (text: string): void => void out.problems.push(`${p.game.id} ${text}`);
  for (const n of p.notices) {
    const at = all.findIndex((x) => x.i === n.play);
    const play = all[at];
    if (play === undefined) {
      bad(`notice play ${n.play} is not a play`);
      continue;
    }
    if (n.kind === "back") {
      out.back++;
      if (n.left !== null || n.cameIn === null) bad(`back notice at ${n.play} has left or lacks cameIn`);
      const id = n.cameIn?.playerId as string;
      const hurt = p.notices.filter((h) => h.kind === "hurt" && h.left?.playerId === id && h.play < n.play).at(-1);
      if (hurt === undefined) bad(`${id} is back without having been hurt`);
      else if (all.slice(0, at + 1).filter((x) => x.i > hurt.play).length < 4) bad(`${id} is back after fewer than 4 dead balls`);
      if (!(state.rosters[p.game[n.side]] as readonly string[]).includes(id)) bad(`${id} is back for the wrong side`);
      if (n.cameIn?.number !== state.numbers[id]) bad(`${id} back with number ${n.cameIn?.number}`);
      continue;
    }
    out.hurt++;
    if (play.e.penalty !== null && (play.e.play.fouls ?? []).length > 0) out.onPenalty++;
    const id = n.left?.playerId as string;
    if (!SNAP_KINDS.has(play.e.play.kind) && play.e.play.kind !== "twoPoint") bad(`${id} hurt on a ${play.e.play.kind}`);
    if (n.position === "K" || n.position === "P") bad(`a ${n.position} is hurt`);
    if (!(state.rosters[p.game[n.side]] as readonly string[]).includes(id)) bad(`${id} hurt for the wrong side`);
    if (n.left?.number !== state.numbers[id]) bad(`${id} hurt with number ${n.left?.number}`);
    if (!(fieldFor(play.e, n.side)?.[n.position] ?? []).includes(id)) bad(`${id} hurt at play ${n.play} but not on the ${n.side} field as ${n.position}`);
    const back = p.notices.find((b) => b.kind === "back" && b.cameIn?.playerId === id && b.play > n.play);
    const healthy = room(state, data, p.game[n.side], n.position, left).healthy.length;
    const hurtSoFar = p.notices.filter((h) => h.kind === "hurt" && h.side === n.side && h.position === n.position && h.play <= n.play).length;
    // With enough healthy men, he is on no play until he is back.
    for (const x of all.slice(at + 1)) {
      if (back !== undefined && x.i > back.play) break;
      const nowHurt = p.notices.filter((h) => h.kind === "hurt" && h.side === n.side && h.position === n.position && h.play < x.i).length;
      if (healthy - nowHurt < SPEC_MIN[n.position]) break;
      if (onPlay(x.e, id)) bad(`${id} hurt at play ${n.play} is on play ${x.i}`);
    }
    if (n.cameIn !== null) {
      out.cameIn++;
      const cameIn = n.cameIn.playerId;
      if (cameIn === id) bad(`${id} replaces himself`);
      if (n.cameIn.number !== state.numbers[cameIn]) bad(`${cameIn} came in with number ${n.cameIn.number}`);
      if (!(state.rosters[p.game[n.side]] as readonly string[]).includes(cameIn)) bad(`${cameIn} came in for the wrong side`);
      if ((fieldFor(play.e, n.side)?.[n.position] ?? []).includes(cameIn)) bad(`${cameIn} came in but was already on the field`);
      const next = all[at + 1];
      const nextUnit = next === undefined ? undefined : fieldFor(next.e, n.side);
      // When the very next play fields his unit again, with as many at the position, the man in is on it.
      if (next !== undefined && nextUnit !== undefined && SNAP_KINDS.has(next.e.play.kind) && SNAP_KINDS.has(play.e.play.kind) && next.e.before.possession === play.e.before.possession) {
        if ((nextUnit[n.position] ?? []).length >= (fieldFor(play.e, n.side)?.[n.position] ?? []).length && !(nextUnit[n.position] ?? []).includes(cameIn)) bad(`${cameIn} is said to come in for ${id} and is not on play ${next.i}`);
      }
    } else if (healthy - hurtSoFar >= SPEC_MIN[n.position] && all[at + 1] !== undefined && p.record.final.phase === "final") {
      // Nobody coming in is for a man who plays on hurt, or a game that is over.
      if (all.slice(at + 1).some((x) => (fieldFor(x.e, n.side)?.[n.position] ?? []).length > 0)) bad(`nobody comes in for ${id} at play ${n.play}`);
    }
  }
  out.problems = out.problems.slice(0, 5);
  return out;
}

/** Stored injuries of a game against its record: each has its hurt notice, and the man is done for the day. */
export function storedProblems(data: FranchiseData, p: Played, stored: readonly PlayerInjury[]): string[] {
  const state = p.before;
  const left = leftByPlayer(state);
  const out: string[] = [];
  for (const i of stored) {
    const hurt = p.notices.filter((n) => n.kind === "hurt" && n.left?.playerId === i.playerId).at(-1);
    if (hurt === undefined) {
      out.push(`${i.gameId}: ${i.playerId} stored without a notice`);
      continue;
    }
    if (p.notices.some((n) => n.kind === "back" && n.cameIn?.playerId === i.playerId && n.play > hurt.play)) out.push(`${i.gameId}: ${i.playerId} came back and is stored`);
    if (!Number.isInteger(i.gamesOut) || i.gamesOut < 1) out.push(`${i.gameId}: ${i.playerId} gamesOut ${i.gamesOut}`);
    const healthy = room(state, data, p.game[hurt.side], hurt.position, left).healthy.length;
    for (const x of plays(p.record)) {
      if (x.i <= hurt.play) continue;
      const soFar = p.notices.filter((h) => h.kind === "hurt" && h.side === hurt.side && h.position === hurt.position && h.play < x.i).length;
      if (healthy - soFar >= SPEC_MIN[hurt.position] && onPlay(x.e, i.playerId)) out.push(`${i.gameId}: ${i.playerId}, out ${i.gamesOut} games, is on play ${x.i} after it`);
    }
  }
  return out.slice(0, 5);
}

// ---------------------------------------------------------------- C1 counting

export interface Rates {
  snaps: Map<string, number>;
  hurt: Map<string, number>;
  seenAgain: Map<string, number>;
}

export const newRates = (): Rates => ({ snaps: new Map(), hurt: new Map(), seenAgain: new Map() });

const bump = (m: Map<string, number>, k: string, n = 1): void => void m.set(k, (m.get(k) ?? 0) + n);

/** Player-snaps on run and pass plays by position, injuries, and how many of the hurt were on the field again. */
export function countRates(into: Rates, p: Pick<Played, "record" | "notices">, skip?: string): void {
  const all = plays(p.record);
  for (const { e } of all) {
    const on = onFieldOf(e);
    if (on === undefined || !SNAP_KINDS.has(e.play.kind)) continue;
    for (const side of [on.offense, on.defense]) {
      for (const position of INJURY_POSITIONS) {
        const ids = (side[position] ?? []) as readonly string[];
        bump(into.snaps, position, ids.length - (skip !== undefined && ids.includes(skip) ? 1 : 0));
      }
    }
  }
  for (const n of p.notices) {
    const play = all.find((x) => x.i === n.play);
    if (n.kind !== "hurt" || play === undefined || !SNAP_KINDS.has(play.e.play.kind)) continue;
    bump(into.hurt, n.position);
    if (all.some((x) => x.i > n.play && onPlay(x.e, n.left?.playerId as string))) bump(into.seenAgain, n.position);
  }
}

/** Each position's rate against fitted (as a ratio less 1), and the same-game return against fitted at our mix of positions. */
export function rateReport(data: FranchiseData, r: Rates): { position: string; events: number; off: number }[] & { returnGap: number; returnShare: number } {
  const file = data.injuryRates as NonNullable<FranchiseData["injuryRates"]>;
  const rows = INJURY_POSITIONS.map((p) => ({
    position: p,
    events: r.hurt.get(p) ?? 0,
    off: (1000 * (r.hurt.get(p) ?? 0)) / (r.snaps.get(p) as number) / file.positions[p].injuriesPer1000Snaps - 1,
  }));
  const events = rows.reduce((a, x) => a + x.events, 0);
  const share = INJURY_POSITIONS.reduce((a, p) => a + (r.seenAgain.get(p) ?? 0), 0) / events;
  const fitted = INJURY_POSITIONS.reduce((a, p) => a + (r.hurt.get(p) ?? 0) * file.positions[p].sameGameReturnShare, 0) / events;
  return Object.assign(rows, { returnGap: share - fitted, returnShare: share });
}

export { otherTeam, POSITIONS };
