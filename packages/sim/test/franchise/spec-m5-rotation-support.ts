// Helpers for the spec-derived tests of M5 milestone B, rotation and stamina
// (docs/specs/m5-rosters-systems.md, section B). Written from the spec, the shared types and the
// exported signatures; franchise/lineup.ts and franchise/loop.ts were not read for expectations.

import type { FranchiseData, FranchiseState, TeamId } from "../../../shared/src/franchise";
import { ROTATING_POSITIONS } from "../../../shared/src/franchise";
import type { OnFieldSide } from "../../../shared/src/play";
import type { DecisionRequest } from "../../../shared/src/types";
import { createFranchise, gameLineup, gameSetup, playWithLineup, rotationData, runDraft, setAutoDraft, slotShares, teamDepth } from "../../src/franchise";
import { gamePlayers, type GameEvent, type GameKit, type GameRecord, type GameSetup } from "../../src/loop/play";
import type { Players } from "../../src/engine/resolve";
import { Rng } from "../../src/rng";
import type { Team } from "../../src/game/types";
import { answerSession, sessionRecord, startSession, type LineupHook, type Session } from "../../src/loop/session";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { finalPaths, scriptedBot, type Bot } from "../../../../test/m2/support";
import { POSITIONS, SPEC_MIN, value } from "./spec-support";
import type { Position } from "./spec-support";

/** The shipped data with the two roster files (spec-support's shippedData() has neither). */
export const rosterData = (): FranchiseData => loadFranchise();

/** A franchise drafted to the end: week 1 open. */
export function drafted(data: FranchiseData, seed: number, userTeam: TeamId = "T00", roster?: { depth?: boolean; rotation?: boolean }): FranchiseState {
  const made = value(createFranchise(data, { seed, userTeam, draftSlot: "random", ...(roster === undefined ? {} : { roster }) }));
  return value(runDraft(value(setAutoDraft(made, true)), data)).state;
}

export const withoutRoster = (s: FranchiseState): FranchiseState => ({
  ...s,
  settings: Object.fromEntries(Object.entries(s.settings).filter(([k]) => k !== "roster")) as unknown as FranchiseState["settings"],
});

export const allStamina = (s: FranchiseState, x: number): FranchiseState => ({ ...s, stamina: Object.fromEntries(s.players.map((p) => [p.id, x])) });

/** The run or pass snaps of a record (a scramble or a sack is a pass snap). */
const SNAPS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);
export const DEFENSE: ReadonlySet<Position> = new Set(["DL", "LB", "CB", "S"]);

export type PlayEvent = Extract<GameEvent, { t: "play" }>;
export const otherTeam = (t: Team): Team => (t === "home" ? "away" : "home");

export function onFieldOf(e: PlayEvent): { offense: OnFieldSide; defense: OnFieldSide } | undefined {
  return (e.play.detail as { onField?: { offense: OnFieldSide; defense: OnFieldSide } } | undefined)?.onField;
}

/** Snaps played by player id, and each team's offense and defense run and pass snaps, in one game. */
export function count(record: GameRecord): { played: Map<string, number>; snaps: Record<Team, { offense: number; defense: number }> } {
  const played = new Map<string, number>();
  const snaps = { home: { offense: 0, defense: 0 }, away: { offense: 0, defense: 0 } };
  for (const e of record.events) {
    if (e.t !== "play" || !SNAPS.has(e.play.kind)) continue;
    const on = onFieldOf(e);
    if (on === undefined) continue;
    snaps[e.before.possession].offense++;
    snaps[otherTeam(e.before.possession)].defense++;
    for (const side of [on.offense, on.defense]) for (const ids of Object.values(side)) for (const id of ids as readonly string[]) played.set(id, (played.get(id) ?? 0) + 1);
  }
  return { played, snaps };
}

export interface SlotTally {
  /** Sum of shares over team-games. */
  got: number;
  target: number;
  n: number;
  teams: Set<string>;
}

/** Adds one game's depth-slot shares and their targets (slotShares for the team's count at the position). */
export function tally(into: Map<string, SlotTally>, state: FranchiseState, data: FranchiseData, game: { home: TeamId; away: TeamId }, record: GameRecord, only?: TeamId): void {
  const rotation = value(rotationData(data));
  const { played, snaps } = count(record);
  for (const side of ["home", "away"] as const) {
    const teamId = game[side];
    if (only !== undefined && teamId !== only) continue;
    const depth = teamDepth(state, data, teamId);
    for (const p of ROTATING_POSITIONS) {
      const order = depth[p].order;
      const targets = slotShares(rotation, p, order.length);
      const total = snaps[side][DEFENSE.has(p) ? "defense" : "offense"];
      order.forEach((id, i) => {
        const key = `${p}${i + 1}`;
        let t = into.get(key);
        if (t === undefined) into.set(key, (t = { got: 0, target: 0, n: 0, teams: new Set() }));
        t.got += (played.get(id) ?? 0) / total;
        t.target += targets[i] as number;
        t.n++;
        t.teams.add(teamId);
      });
    }
  }
}

/**
 * Every play on which a QB, K or P on the field is not his team's first. `starters` is per team
 * side. Also counts the plays each position was checked on.
 */
export function satStarters(state: FranchiseState, data: FranchiseData, game: { home: TeamId; away: TeamId }, record: GameRecord): { problems: string[]; checked: Record<"QB" | "K" | "P", number> } {
  const first = Object.fromEntries(
    (["home", "away"] as const).map((side) => {
      const d = teamDepth(state, data, game[side]);
      return [side, { QB: d.QB.order[0], K: d.K.order[0], P: d.P.order[0] }];
    }),
  ) as Record<Team, Record<"QB" | "K" | "P", string>>;
  const problems: string[] = [];
  const checked = { QB: 0, K: 0, P: 0 };
  record.events.forEach((e, i) => {
    if (e.t !== "play") return;
    const on = onFieldOf(e);
    if (on === undefined) return;
    for (const [side, field] of [[e.before.possession, on.offense], [otherTeam(e.before.possession), on.defense]] as const) {
      for (const p of ["QB", "K", "P"] as const) {
        const ids = field[p] ?? [];
        if (ids.length === 0) continue;
        checked[p]++;
        if (ids.length !== 1 || ids[0] !== first[side][p]) problems.push(`event ${i} ${e.play.kind} ${side} ${p}: ${ids.join()} expected ${first[side][p]}`);
      }
    }
  });
  return { problems: problems.slice(0, 5), checked };
}

export const setupOf = (state: FranchiseState, data: FranchiseData, game: { id: string; home: TeamId; away: TeamId }): GameSetup => gameSetup(state, data, game);

/** A bot that goes for two on every other try it is asked about, so two-point lineups are seen. */
export function twoPointBot(seed: number): Bot {
  const base = scriptedBot(seed);
  return (r: DecisionRequest) => {
    if (r.kind === "try" && r.seq % 2 === 0) {
      const two = finalPaths(r, true).filter((p) => p[0] === "goForTwo");
      if (two.length > 0) return two[r.seq % two.length] as string[];
    }
    return base(r);
  };
}

export interface Asked {
  readonly request: DecisionRequest;
  /** Events before the request's dead ball: the next play from here on is its snap. */
  readonly from: number;
}

/** Plays a session on from `from` (or kickoff) for `answers` answers or to the end, keeping every request. */
export function drive(setup: GameSetup, kit: GameKit, side: Team | null, lineup: LineupHook | undefined, bot: Bot, from?: Session, answers = Infinity): { session: Session; asked: Asked[] } {
  let s = from ?? startSession(setup, kit, side, lineup);
  const asked: Asked[] = [];
  for (let i = 0; i < answers && s.request !== null; i++) {
    asked.push({ request: s.request, from: s.run?.events.length ?? 0 });
    const a = answerSession(s, setup, kit, { seq: s.request.seq, path: bot(s.request) }, lineup);
    if (!a.ok) throw new Error(a.error.message);
    s = a.session;
  }
  return { session: s, asked };
}

export const recordFor = (s: Session, setup: GameSetup, kit: GameKit): GameRecord => sessionRecord(s, setup, kit);

const clean = (side: OnFieldSide): string => JSON.stringify(POSITIONS.flatMap((p) => ((side[p] ?? []).length === 0 ? [] : [[p, side[p]]])));

export interface LineupCheck {
  problems: string[];
  /** Requests compared with their snap, by request kind ("offenseCall", "defenseCall", "try"). */
  compared: Record<string, number>;
  twoPoint: number;
}

/** Each call request's lineups against the on-field list of the snap it was asked for. */
export function lineupCheck(data: FranchiseData, record: GameRecord, asked: readonly Asked[]): LineupCheck {
  const out: LineupCheck = { problems: [], compared: {}, twoPoint: 0 };
  const personnel = data.game.engine.personnel;
  for (const { request, from } of asked) {
    if (!("lineups" in request) || request.lineups === undefined) continue;
    const snap = record.events.slice(from).find((e): e is PlayEvent => e.t === "play");
    if (snap === undefined) continue;
    const on = onFieldOf(snap);
    if (on === undefined) continue;
    const offense = request.kind !== "defenseCall";
    // A kick has no formation or preset: its unit is not among the lineups shown.
    const name = offense ? (snap.offense as { formation?: string }).formation : snap.defense === null ? undefined : personnel.presetPackage[snap.defense];
    if (name === undefined) continue;
    const shown = (request.lineups as Record<string, OnFieldSide>)[name];
    const field = offense ? on.offense : on.defense;
    out.compared[request.kind] = (out.compared[request.kind] ?? 0) + 1;
    if (snap.play.kind === "twoPoint") out.twoPoint++;
    if (shown === undefined || clean(shown) !== clean(field)) out.problems.push(`seq ${request.seq} ${request.kind} ${name}: shown ${shown === undefined ? "nothing" : clean(shown)}, on field ${clean(field)}`);
  }
  out.problems = out.problems.slice(0, 5);
  return out;
}

// ---------------------------------------------------------------- roster sizes

/**
 * Every team with exactly the engine's minimum plus `extra` men (never past roster.json's max) at
 * each rotating position. Extra men are copies of the team's last man there under new ids.
 */
export function sized(state: FranchiseState, data: FranchiseData, extra: number): FranchiseState {
  const players = [...state.players];
  const numbers: Record<string, number> = { ...state.numbers };
  const stamina: Record<string, number> = { ...state.stamina };
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const rosters = Object.fromEntries(
    state.teams.map((t) => {
      const depth = teamDepth(state, data, t.id);
      const ids = POSITIONS.flatMap((p) => {
        const order = [...depth[p].order];
        if (!(ROTATING_POSITIONS as readonly Position[]).includes(p)) return order;
        const n = Math.min(SPEC_MIN[p] + extra, data.roster.positions[p].max);
        const last = order[order.length - 1] as string;
        for (let i = order.length; i < n; i++) {
          const id = `${last}-x${i}`;
          players.push({ ...(byId.get(last) as (typeof players)[number]), id });
          numbers[id] = numbers[last] as number;
          stamina[id] = stamina[last] as number;
          order.push(id);
        }
        return order.slice(0, n);
      });
      return [t.id, ids];
    }),
  );
  return { ...state, players, numbers, stamina, rosters };
}

// ---------------------------------------------------------------- level of play

/** Per position: the sum, over men on the field, of rotation's engine rating less the no-rotation man's, weighted as the overall is. */
export type Level = Map<Position, { sum: number; n: number }>;

/**
 * Plays a rotation game, and on every run or pass snap sets each position's men on the field against
 * the same number of men from the top of the depth order as they play without rotation.
 */
export function playAndLevel(state: FranchiseState, data: FranchiseData, game: { id: string; home: TeamId; away: TeamId }, kit: GameKit, into: Level): GameRecord {
  const setup = gameSetup(state, data, game);
  const inner = gameLineup(state, data, setup, kit) as LineupHook;
  const balls: { from: number; players: Players }[] = [];
  const record = playWithLineup(setup, kit, Rng.fromSeed(setup.seed), (run) => {
    const players = inner(run);
    balls.push({ from: run.events.length, players });
    return players;
  });
  const base = gamePlayers(setup, kit.data);
  const index = (players: Players["home"]) => new Map(players.players.map((p) => [p.id, p]));
  const top = Object.fromEntries(
    (["home", "away"] as const).map((t) => [t, new Map(POSITIONS.map((p) => [p, base[t].players.filter((x) => x.position === p)]))]),
  ) as Record<Team, Map<Position, Players["home"]["players"][number][]>>;
  const level = (p: Players["home"]["players"][number]): number => {
    const weights = Object.entries(data.overallWeights[p.position] as Readonly<Record<string, number>>);
    const all: Readonly<Record<string, number>> = { ...p.ratings, ...p.skills };
    return weights.reduce((a, [r, w]) => a + (all[r] as number) * w, 0) / weights.reduce((a, [, w]) => a + w, 0);
  };
  let ball = 0;
  record.events.forEach((e, i) => {
    while (ball + 1 < balls.length && (balls[ball + 1] as (typeof balls)[number]).from <= i) ball++;
    if (e.t !== "play" || !SNAPS.has(e.play.kind)) return;
    const on = onFieldOf(e);
    if (on === undefined) return;
    const players = (balls[ball] as (typeof balls)[number]).players;
    for (const [t, field] of [[e.before.possession, on.offense], [otherTeam(e.before.possession), on.defense]] as const) {
      const now = index(players[t]);
      for (const p of ROTATING_POSITIONS) {
        const ids = field[p] ?? [];
        if (ids.length === 0) continue;
        let row = into.get(p);
        if (row === undefined) into.set(p, (row = { sum: 0, n: 0 }));
        const without = (top[t].get(p) as Players["home"]["players"][number][]).slice(0, ids.length);
        row.sum += ids.reduce((a, id) => a + level(now.get(id) as Players["home"]["players"][number]), 0) - without.reduce((a, x) => a + level(x), 0);
        row.n += ids.length;
      }
    }
  });
  return record;
}
