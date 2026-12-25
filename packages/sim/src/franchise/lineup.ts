// Rotation and stamina (M5 milestone B, docs/specs/m5-rosters-systems.md): who is on the field for
// the next dead ball, and how tired he is. Used only with settings.roster.rotation on.
//
// Who sits: before each dead ball every man at a rotating position either is up or sits it out. The
// men who are up come first in the pool, in depth order, then the men who sit, in depth order; the
// engine fields the first n at each position, whatever formation or package is called, so a starter
// who is up keeps his slot (the first receiver is still the first read). A man is made to be up when
// the men below him could not fill the most his position fields on all but rare snaps (covered); on
// one of those the first men sitting come in. QB, K and P never sit.
//
// How often: the share of a depth slot is the fitted share of its rank (snap-shares.json), scaled to
// how many of the position our formations and packages field (roster-play.json onField), then moved by
// the man's stamina. The chance of being up that gives each man his share is worked out in depth
// order from the men above him, with no search and no sampling (chances).
//
// The tired dip lowers a man's engine ratings late in a game by whole points, and every man at the
// position gets the fixed offset that keeps the league's mean change at 0. The card ratings
// (Players.cards) are never touched.
//
// Everything is a pure function of the game's setup and seed, the stored stamina and the run so far:
// the sit-out draws have their own stream, keyed on the run's inputs and the side, and never touch the
// game's rng, so a dead ball played again picks the same men. Milestone C takes hurt players out in
// rotationLineup, before positionPlan, which takes whatever men it is given.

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
import { idKey, shortStream, STREAMS } from "./streams";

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

/** The most men of a position on the field together on at least `coverFrom` of the snaps. */
function covered(play: RosterPlayConfig, position: RotatingPosition): number {
  const { coverFrom, onField } = play.rotation;
  return onField[position].reduce((most, share, n) => (share >= coverFrom ? n : most), 0);
}

/** Whether the man with `below` men after him must be up, with `up` men above him up. */
const mustBeUp = (need: number, up: number, below: number): boolean => need - up > below;

/**
 * The plan for a position's men in depth order, from their staminas. Man by man: he is on the field
 * when he is up and fewer men above him are up than the play fields, so his chance of being up is his
 * share over the chance of that. A share out of reach is held to the nearest chance, and the men
 * below make up the difference.
 */
export function positionPlan(rotation: RotationData, position: RotatingPosition, stamina: readonly number[]): PositionPlan {
  const target = playerShares(rotation, position, stamina);
  const counts = rotation.play.rotation.onField[position];
  const need = covered(rotation.play, position);
  /** The share of plays that field more than `n` men. */
  const more = (n: number): number => counts.reduce((sum, share, k) => (k > n ? sum + share : sum), 0);
  const up: number[] = [];
  const share: number[] = [];
  /** The chance that n men above are up, index n. */
  let above: number[] = [1];
  target.forEach((t, i) => {
    const below = target.length - i - 1;
    let made = 0;
    let free = 0;
    above.forEach((p, n) => {
      if (mustBeUp(need, n, below)) made += p * more(n);
      else free += p * more(n);
    });
    const chance = free > 0 ? Math.min(1, Math.max(0, (t - made) / free)) : 0;
    const next: number[] = Array.from({ length: above.length + 1 }, () => 0);
    above.forEach((p, n) => {
      const c = mustBeUp(need, n, below) ? 1 : chance;
      next[n + 1] = (next[n + 1] as number) + p * c;
      next[n] = (next[n] as number) + p * (1 - c);
    });
    above = next;
    up.push(chance);
    share.push(made + chance * free);
  });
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

function moved(p: Player, points: number): Player {
  if (points === 0) return p;
  const add = (rs: Readonly<Record<string, number>>): Record<string, number> => Object.fromEntries(Object.entries(rs).map(([k, v]) => [k, v + points]));
  return { ...p, ratings: add(p.ratings) as Player["ratings"], skills: add(p.skills) };
}

/**
 * The lineup of one game with rotation. `base` is gamePlayers(setup, kit data): pools in depth order
 * with home field on them (off at a neutral site) and the card ratings beside them, which stay as they are.
 */
export function rotationLineup(seed: number, base: Players, rotation: RotationData, state: Pick<FranchiseState, "stamina">): LineupHook {
  const { play } = rotation;
  const snapsIn = snapCounter();
  const plans = Object.fromEntries(
    (["home", "away"] as const).map((t) => {
      const men = byPosition(base[t]);
      return [t, Object.fromEntries(ROTATING_POSITIONS.map((p) => [p, positionPlan(rotation, p, (men[p] ?? []).map((x) => staminaOf(state, x.id, play)))]))];
    }),
  ) as Record<Team, Record<RotatingPosition, PositionPlan>>;
  /** A player at each number of tired points, made when first needed. */
  const versions = new Map<Player, Player[]>();
  const tired = (p: Player, snaps: number): Player => {
    const points = tiredPoints(snaps, staminaOf(state, p.id, play), play);
    let made = versions.get(p);
    if (made === undefined) versions.set(p, (made = []));
    return (made[points] ??= moved(p, play.tired.offset[p.position] - points));
  };

  const side = (t: Team, run: GameRun, snaps: ReadonlyMap<string, number>): TeamPool => {
    const rng = shortStream(seed, STREAMS.rotation, run.inputs, t === "home" ? 0 : 1);
    const men = byPosition(base[t]);
    const players: Player[] = [];
    for (const position of POSITIONS) {
      const own = (men[position] ?? []).map((p) => tired(p, snaps.get(p.id) ?? 0));
      if (!rotates(position)) {
        players.push(...own);
        continue;
      }
      const plan = plans[t][position];
      const sits: Player[] = [];
      let up = 0;
      own.forEach((p, i) => {
        // One draw a man, used or not, so no man's draw moves another's.
        const drawn = rng.nextFloat() < (plan.up[i] as number);
        if (drawn || mustBeUp(plan.need, up, own.length - i - 1)) {
          up++;
          players.push(p);
        } else sits.push(p);
      });
      players.push(...sits);
    }
    return { ...base[t], players };
  };

  // A session asks again for the same dead ball: the same run gives the same object.
  let lastRun: GameRun | undefined;
  let lineup: Players = base;
  return (run) => {
    if (run === lastRun) return lineup;
    const snaps = snapsIn(run.events);
    lineup = { ...base, home: side("home", run, snaps), away: side("away", run, snaps) };
    lastRun = run;
    return lineup;
  };
}
