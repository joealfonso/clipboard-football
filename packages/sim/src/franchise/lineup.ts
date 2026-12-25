// Rotation and stamina (M5 milestone B, docs/specs/m5-rosters-systems.md): who is on the field for
// the next dead ball, and how tired he is. Used only with settings.roster.rotation on.
//
// Who sits: before each dead ball every man at a rotating position either is up or sits it out. The
// men who are up come first in the pool, in depth order, then the men who sit, in depth order; the
// engine fields the first n at each position, whatever formation or package is called, so a starter
// who is up keeps his slot (the first receiver is still the first read). A man is made to be up when
// the men below him could not fill the most his position fields on all but rare snaps (covered); on
// one of those (heavy, empty, dime, goal line) the first men sitting come in. QB, K and P never sit.
//
// How often: the share of a depth slot is the fitted share of its rank (snap-shares.json), scaled to
// how many of the position our formations and packages field (roster-play.json onField), then moved by
// the man's stamina. The chance of being up that gives each man his share is worked out in depth
// order, with no sampling (positionPlan).
//
// Level of play: sitting starters would put a lower-rated unit on the field than the engine's fitted
// rates expect, and real rates already include rotation. So every man at a position, on every team,
// gets the same league-wide points per rating (roster-play.json level) that bring the mean on-field
// rating back to where it is without rotation.
//
// The tired dip lowers a man's engine ratings late in a game by whole points, and every man at the
// position gets the fixed offset that keeps the league's mean change at 0. The card ratings
// (Players.cards) are never touched.
//
// Everything is a pure function of the game's setup and seed, the stored stamina and the run so far.
// A man's sit-out draw is keyed on the game's seed, the run's inputs and his own id, and never
// touches the game's rng: a dead ball played again picks the same men, and a man who leaves or comes
// back changes no other man's draw. He changes only the plan of his own position, which is worked out
// for the men there are. Milestone C says who is out (OutHook).

import { POSITIONS } from "../../../shared/src/engine";
import type { Player, Position, TeamPool } from "../../../shared/src/engine";
import { ROTATING_POSITIONS } from "../../../shared/src/franchise";
import type { FranchiseData, FranchiseResult, FranchiseState, PoolPlayer, RosterPlayConfig, RotatingPosition, SnapSharesConfig, TeamId } from "../../../shared/src/franchise";
import { byPosition } from "../engine/players";
import type { Players } from "../engine/resolve";
import type { Team } from "../game/types";
import { normal } from "../loop/league";
import type { GameRun } from "../loop/play";
import type { LineupHook } from "../loop/session";
import { teamDepth } from "./depth";
import { err, ok } from "./errors";
import { idKey, shortStream, streamSeed, STREAMS } from "./streams";

/** What rotation reads: the two data files. */
export interface RotationData {
  readonly shares: SnapSharesConfig;
  readonly play: RosterPlayConfig;
}

/** The rotation data of a bundle, or `rosterDataMissing` naming the files it lacks. */
export function rotationData(data: FranchiseData): FranchiseResult<RotationData> {
  const { snapShares, rosterPlay } = data;
  if (snapShares !== undefined && rosterPlay !== undefined) return ok({ shares: snapShares, play: rosterPlay });
  return err({ code: "rosterDataMissing", files: [...(snapShares === undefined ? ["data/franchise/snap-shares.json"] : []), ...(rosterPlay === undefined ? ["data/franchise/roster-play.json"] : [])] });
}

const rotates = (position: Position): position is RotatingPosition => (ROTATING_POSITIONS as readonly Position[]).includes(position);

// ---------------------------------------------------------------- stamina

/** Every pool player's stamina, drawn once from the franchise seed and his id (designed). */
export function drawStamina(seed: number, players: readonly PoolPlayer[], play: RosterPlayConfig): Record<string, number> {
  const { mean, sd } = play.stamina;
  return Object.fromEntries(players.map((p) => [p.id, Math.min(99, Math.max(0, Math.round(mean + sd * normal(shortStream(seed, STREAMS.stamina, idKey(p.id), 0)))))]));
}

/** Rating points a player has lost to tiredness after this many run and pass snaps in the game: whole points, 0 to maxPoints. */
export function tiredPoints(snaps: number, stamina: number, play: RosterPlayConfig): number {
  const t = play.tired;
  return Math.min(t.maxPoints, Math.max(0, Math.floor((snaps - t.firstSnap - stamina / t.staminaPerSnap) / t.snapsPerPoint)));
}

// ---------------------------------------------------------------- shares

/** The shares with every one's odds multiplied by the same number, so they sum to `total`. 0 stays 0, and a share never passes 1. */
function scaledTo(total: number, shares: readonly number[]): number[] {
  if (shares.filter((s) => s > 0).length <= total) return shares.map((s) => (s > 0 ? 1 : 0));
  const at = (k: number): number[] => shares.map((s) => (s * k) / (1 - s + s * k));
  const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
  let lo = 0;
  let hi = 1;
  while (sum(at(hi)) < total && hi < 1e12) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (sum(at(mid)) < total) lo = mid;
    else hi = mid;
  }
  return at(hi);
}

/** The mean number of the position's men on the field, over run and pass snaps in our games. */
const meanOnField = (counts: readonly number[]): number => counts.reduce((sum, share, n) => sum + n * share, 0);

/** Each depth slot's target share of his side's run and pass snaps for a team with `men` at the position: the fitted shares, scaled to our on-field counts. */
export function slotShares(rotation: RotationData, position: RotatingPosition, men: number): number[] {
  const { ranks } = rotation.shares.positions[position];
  const { onField, beyondRanks } = rotation.play.rotation;
  const fitted = Array.from({ length: men }, (_, i) => ranks[i]?.share ?? beyondRanks);
  return scaledTo(meanOnField(onField[position]), fitted);
}

/**
 * The slot shares moved by each man's stamina and fitted to the on-field count again. The spec's
 * factor, 1 + effect x (stamina - center) / center, with the effect held to what still fits under a
 * share of 1, the same up as down: a slot's mean over all staminas stays the slot's share.
 */
function playerShares(rotation: RotationData, position: RotatingPosition, stamina: readonly number[]): number[] {
  const { center, shareEffect } = rotation.play.stamina;
  const moved = slotShares(rotation, position, stamina.length).map((s, i) => (s > 0 ? s + Math.min(s * shareEffect, 1 - s) * (((stamina[i] as number) - center) / center) : 0));
  return scaledTo(meanOnField(rotation.play.rotation.onField[position]), moved);
}

export interface PositionPlan {
  /** Per man in depth order, the chance he is up for a dead ball when nothing makes him. */
  readonly up: readonly number[];
  /** Per man, his expected share of his side's run and pass snaps with those chances. */
  readonly share: readonly number[];
  /** The number of men who are always up. */
  readonly need: number;
}

/** The most men of a position on the field together on at least `coverFrom` of the snaps: the common formations. */
function covered(play: RosterPlayConfig, position: RotatingPosition): number {
  const { coverFrom, onField } = play.rotation;
  return onField[position].reduce((most, share, n) => (share >= coverFrom ? n : most), 0);
}

/** Whether the man with `below` men after him must be up, with `up` men above him up. */
const mustBeUp = (need: number, up: number, below: number): boolean => need - up > below;

const SOLVED = 1e-9;
const MAX_PASSES = 40;

/**
 * The plan for a position's men in depth order, from their staminas. A man is on the field in one of
 * two ways: he is up and the play fields more than the men up above him, or he sits and the play
 * fields so many that the men sitting come in, in depth order, as far as him. His chance of being up
 * is the one that makes the two add to his share. The second way depends on the men below him, so
 * the chances are worked out from the top down again until they stop moving (a few passes). A share
 * out of reach is held to the nearest chance, and the men below make up the difference.
 */
export function positionPlan(rotation: RotationData, position: RotatingPosition, stamina: readonly number[]): PositionPlan {
  const target = playerShares(rotation, position, stamina);
  const men = target.length;
  const need = covered(rotation.play, position);
  const counts = rotation.play.rotation.onField[position];
  /** The share of plays that field more than n men, index n. */
  const more = Array.from({ length: 2 * men + 1 }, (_, n) => counts.reduce((sum, share, k) => (k > n ? sum + share : sum), 0));
  const up = [...target];
  const share = [...target];
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    // comesIn[i][c]: man i sits with c men above him up; the share of plays that reach him. The men
    // sitting above him and all the men up are ahead of him: i men above, and those up below.
    const comesIn: number[][] = [];
    let below: number[][] = Array.from({ length: men + 1 }, () => [1]);
    for (let i = men - 1; i >= 0; i--) {
      comesIn[i] = Array.from({ length: i + 1 }, (_, c) => (below[c] as number[]).reduce((sum, p, b) => sum + p * (more[i + b] as number), 0));
      const next = below;
      below = Array.from({ length: i + 1 }, (_, c) => {
        const x = mustBeUp(need, c, men - i - 1) ? 1 : (up[i] as number);
        const [sits, plays] = [next[c] as number[], next[c + 1] as number[]];
        return Array.from({ length: men - i + 1 }, (_, b) => (1 - x) * (sits[b] ?? 0) + x * (plays[b - 1] ?? 0));
      });
    }
    let change = 0;
    /** The chance that c men above are up, index c. */
    let above: number[] = [1];
    for (let i = 0; i < men; i++) {
      let made = 0;
      let whenUp = 0;
      let whenSitting = 0;
      above.forEach((p, c) => {
        if (mustBeUp(need, c, men - i - 1)) made += p * (more[c] as number);
        else {
          whenUp += p * (more[c] as number);
          whenSitting += p * ((comesIn[i] as number[])[c] as number);
        }
      });
      const gain = whenUp - whenSitting;
      const x = gain > SOLVED ? Math.min(1, Math.max(0, ((target[i] as number) - made - whenSitting) / gain)) : 0;
      change = Math.max(change, Math.abs(x - (up[i] as number)));
      up[i] = x;
      share[i] = made + whenSitting + x * gain;
      const next: number[] = Array.from({ length: i + 2 }, () => 0);
      above.forEach((p, c) => {
        const chance = mustBeUp(need, c, men - i - 1) ? 1 : x;
        next[c + 1] = (next[c + 1] as number) + p * chance;
        next[c] = (next[c] as number) + p * (1 - chance);
      });
      above = next;
    }
    if (change < SOLVED) break;
  }
  return { up, share, need };
}

/**
 * Each man's expected share of his side's run and pass snaps, by player id, for the Roster screen
 * (RD4): what the plan gives him at his place in the depth order, with his stamina. The first
 * quarterback plays every snap; null for kickers and punters, who play none of these.
 */
export function expectedSnapShares(state: FranchiseState, data: FranchiseData, teamId: TeamId): FranchiseResult<Record<string, number | null>> {
  if (state.settings.roster?.rotation !== true) return err({ code: "rotationOff" });
  const rotation = rotationData(data);
  if (!rotation.ok) return rotation;
  if (!state.teams.some((t) => t.id === teamId)) return err({ code: "unknownTeam", teamId: String(teamId) });
  const depth = teamDepth(state, data, teamId);
  const out: Record<string, number | null> = {};
  for (const position of POSITIONS) {
    const { order } = depth[position];
    const share = rotates(position) ? positionPlan(rotation.value, position, order.map((id) => staminaOf(state, id, rotation.value.play))).share : null;
    order.forEach((id, i) => {
      out[id] = share !== null ? (share[i] as number) : position !== "QB" ? null : i === 0 ? 1 : 0;
    });
  }
  return ok(out);
}

/** A stored stamina. A loaded save has one for every player (save.ts); the center stands in otherwise. */
const staminaOf = (state: Pick<FranchiseState, "stamina">, id: string, play: RosterPlayConfig): number => state.stamina?.[id] ?? play.stamina.center;

/**
 * Plans already worked out, by the roster-play data: a team's rooms are the same all season unless a
 * man moves or is out, and a plan costs far more than looking it up. Emptied when it gets big.
 */
const planCache = new WeakMap<RosterPlayConfig, Map<string, PositionPlan>>();
const PLANS_KEPT = 5000;

function planFor(rotation: RotationData, position: RotatingPosition, stamina: readonly number[]): PositionPlan {
  let kept = planCache.get(rotation.play);
  if (kept === undefined) planCache.set(rotation.play, (kept = new Map()));
  const key = `${position} ${stamina.join()}`;
  let plan = kept.get(key);
  if (plan === undefined) {
    if (kept.size >= PLANS_KEPT) kept.clear();
    plan = positionPlan(rotation, position, stamina);
    kept.set(key, plan);
  }
  return plan;
}

// ---------------------------------------------------------------- the snap count so far

/** The run and pass snaps the shares and the dip count: no kicks, kneels, spikes, tries or plays a flag wiped out before the snap. */
const SNAP_KINDS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);

type Events = GameRun["events"];
type FieldIds = Readonly<Record<"offense" | "defense", Readonly<Record<string, readonly string[]>>>>;

/**
 * Run and pass snaps per player in a run's events. Keeps its last count and reads only the new events
 * when the run goes on from there (its events only grow); any other run is counted from the start.
 */
function snapCounter(): (events: Events) => ReadonlyMap<string, number> {
  let counts = new Map<string, number>();
  let read = 0;
  let last: Events[number] | undefined;
  return (events) => {
    if (read > events.length || (read > 0 && events[read - 1] !== last)) {
      counts = new Map();
      read = 0;
    }
    for (; read < events.length; read++) {
      const e = events[read] as Events[number];
      last = e;
      if (e.t !== "play" || !SNAP_KINDS.has(e.play.kind)) continue;
      const field = e.play.detail?.["onField"] as FieldIds | undefined;
      if (field === undefined) continue;
      for (const side of [field.offense, field.defense]) for (const ids of Object.values(side)) for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  };
}

// ---------------------------------------------------------------- the lineup

/** A man as the engine sees him: less his tired points, plus his position's two league-wide offsets (tired.offset, level). */
function adjusted(p: Player, play: RosterPlayConfig, points: number): Player {
  const level = rotates(p.position) ? play.level[p.position] : {};
  const flat = play.tired.offset[p.position] - points;
  const add = (rs: Readonly<Record<string, number>>): Record<string, number> => Object.fromEntries(Object.entries(rs).map(([r, v]) => [r, v + flat + (level[r] ?? 0)]));
  return { ...p, ratings: add(p.ratings) as Player["ratings"], skills: add(p.skills) };
}

/** Whether a man can play the next dead ball: the ids that can't, from the run so far. */
export type OutHook = (run: GameRun) => ReadonlySet<string>;

const NOBODY: ReadonlySet<string> = new Set();

/** One draw in [0, 1) for a man at a dead ball. Keyed on his id, so who else is there never changes it. */
const drawFor = (seed: number, inputs: number, key: number): number => streamSeed(seed, STREAMS.rotation, inputs, key) / (Number.MAX_SAFE_INTEGER + 1);

/**
 * The lineup of one game with rotation. `base` is gamePlayers(setup, kit data): pools in depth order
 * with home field on them (off at a neutral site) and the card ratings beside them, which stay as they
 * are. `out` names the men who can't play the next dead ball (milestone C's injuries; nobody without
 * it): they leave the pools, and the plan at their position is the one for the men who are left.
 */
export function rotationLineup(seed: number, base: Players, rotation: RotationData, state: Pick<FranchiseState, "stamina">, out?: OutHook): LineupHook {
  const { play } = rotation;
  const snapsIn = snapCounter();
  /** A man as the game needs him: his draw key, stamina, and his engine self at each number of tired points, made when first needed. */
  interface Man {
    readonly player: Player;
    readonly key: number;
    readonly stamina: number;
    readonly tired: Player[];
  }
  interface Room {
    readonly men: readonly Man[];
    /** Null at a position that never rotates. */
    readonly plan: PositionPlan | null;
  }
  const room = (position: Position, men: readonly Man[]): Room => ({ men, plan: rotates(position) ? planFor(rotation, position, men.map((m) => m.stamina)) : null });
  const full = Object.fromEntries(
    (["home", "away"] as const).map((t) => [
      t,
      POSITIONS.map((position) => {
        const men = byPosition(base[t])[position] ?? [];
        return room(position, men.map((player) => ({ player, key: idKey(player.id), stamina: staminaOf(state, player.id, play), tired: [] })));
      }),
    ]),
  ) as unknown as Record<Team, readonly Room[]>;
  /** The rooms with men missing, by the ids missing: a man can leave and come back between dead balls. */
  const short = new Map<string, Room>();
  const available = (position: Position, all: Room, gone: ReadonlySet<string>): Room => {
    if (gone.size === 0) return all;
    const missing = all.men.filter((m) => gone.has(m.player.id)).map((m) => m.player.id);
    if (missing.length === 0) return all;
    const key = missing.join();
    let got = short.get(key);
    if (got === undefined) short.set(key, (got = room(position, all.men.filter((m) => !gone.has(m.player.id)))));
    return got;
  };
  const engineSelf = (m: Man, snaps: number): Player => {
    const points = tiredPoints(snaps, m.stamina, play);
    return (m.tired[points] ??= adjusted(m.player, play, points));
  };

  const side = (t: Team, run: GameRun, snaps: ReadonlyMap<string, number>, gone: ReadonlySet<string>): TeamPool => {
    const players: Player[] = [];
    full[t].forEach((all, k) => {
      const { men, plan } = available(POSITIONS[k] as Position, all, gone);
      const sits: Player[] = [];
      let up = 0;
      men.forEach((m, i) => {
        const p = engineSelf(m, snaps.get(m.player.id) ?? 0);
        if (plan === null || mustBeUp(plan.need, up, men.length - i - 1) || drawFor(seed, run.inputs, m.key) < (plan.up[i] as number)) {
          up++;
          players.push(p);
        } else sits.push(p);
      });
      players.push(...sits);
    });
    return { ...base[t], players };
  };

  // A session asks again for the same dead ball: the same run gives the same object.
  let lastRun: GameRun | undefined;
  let lineup: Players = base;
  return (run) => {
    if (run === lastRun) return lineup;
    const snaps = snapsIn(run.events);
    const gone = out?.(run) ?? NOBODY;
    lineup = { ...base, home: side("home", run, snaps, gone), away: side("away", run, snaps, gone) };
    lastRun = run;
    return lineup;
  };
}
