// What a punt and a field goal try are worth in expected points (M3 recommendations, milestone E; mixed).
// The class odds are the engine's: the fitted table, the kicker's or punter's rating effects and, for a
// long field goal, the standout factor. A class is worth what its outcomes leave by the state machine
// and the loop's own stateValue, as in values.ts. Fouls and the clock are left out.
//
// This mirrors punt and fieldGoal of engine/resolve.ts, which are not exported. Test E3 holds the two
// together (test/recommend/kick-parity.heavy.test.ts, and one play at a time in kicks.smoke.test.ts).

import type { RatingEffect } from "../../../shared/src/engine";
import type { BallEnd, PlayResult, Situation } from "../../../shared/src/types";
import { makeChanceAt } from "../caller/range";
import { applyEffect, type Field } from "../engine/effects";
import { fail } from "../engine/errors";
import { standoutsFor, type CardLookup } from "../engine/standouts";
import { backoff } from "../engine/tables";
import { FIELD_LENGTH, flip } from "../game/frame";
import type { GameState } from "../game/types";
import { availablePool, canField, cardLookup, lineup, type Matchup } from "./lineups";
import { labelsFor } from "./odds";
import { leaves, snapState, type ValueKit } from "./values";

// Pooled kick flags, as in engine/resolve.ts (pipeline/engine).
const P_KICKERS = 1;
const P_DEF_TD = 2;
const P_SAFETY = 4;
const B_KICKERS = 1;
const B_DEF_TD = 2;
const IN_OWN_END_ZONE = -1;
const IN_OPP_END_ZONE = FIELD_LENGTH + 1;
/** The deepest a touchback is placed behind the goal line. */
const DEEPEST = FIELD_LENGTH + 9;
const PER_10000 = 10000;
/** The defense on the field against every kick. */
const KICK_DEFENSE = "base";

export const KICKS = ["punt", "fieldGoal"] as const;
export type Kick = (typeof KICKS)[number];
const FIELD_GOAL_CLASSES = ["good", "miss", "blocked"];

const clampField = (x: number): number => Math.min(FIELD_LENGTH - 1, Math.max(1, x));

interface Units {
  readonly offense: Field;
  readonly defense: Field;
  readonly card: CardLookup;
}

/** Both teams' players for a kick, or null when one can't line up for it. Null teams stand for average players. */
function unitsFor(kit: ValueKit, kick: Kick, teams: Matchup): Units | null {
  const { personnel } = kit.data.engine;
  const slots = personnel.kick[kick] ?? fail("badCall", `no unit for a ${kick}`);
  const rush = personnel.packages[KICK_DEFENSE] ?? fail("badDefenseCall", `unknown package ${KICK_DEFENSE}`);
  const mine = availablePool(teams.offense);
  const theirs = availablePool(teams.defense);
  if (!canField(mine, slots) || !canField(theirs, rush)) return null;
  const offense = lineup(mine, slots, kick);
  const defense = lineup(theirs, rush, KICK_DEFENSE);
  return offense.ok && defense.ok ? { offense: offense.field, defense: defense.field, card: cardLookup(teams) } : null;
}

/** The engine's kick class shares: base shares times each rating effect times the standout factor, renormalized. */
function kickOdds(kit: ValueKit, kick: Kick, weights: readonly number[], classes: readonly string[], on: Units, distance: number | null): number[] {
  const { engine, means, standouts } = kit.odds;
  const all = weights.reduce((a, b) => a + b, 0);
  const base = weights.map((w) => w / all);
  const m = classes.map(() => 1);
  const applies = (e: RatingEffect): boolean => e.target.kind === kick && (e.target.kind !== "fieldGoal" || e.target.minDistance === undefined || (distance !== null && distance >= e.target.minDistance));
  for (const effect of engine.ratings.effects) {
    if (!applies(effect)) continue;
    const { multiplier } = applyEffect(effect, on.offense, on.defense, means);
    if (multiplier === 1) continue;
    const ks = (effect.target as { readonly classes: readonly string[] }).classes.map((c) => classes.indexOf(c)).filter((k) => k >= 0);
    const q = ks.reduce((a, k) => a + (base[k] as number), 0);
    const d = multiplier - 1;
    const factor = Math.min(effect.max, Math.max(effect.min, multiplier + q * d * d));
    for (const k of ks) m[k] = (m[k] as number) * factor;
  }
  if (standouts && kick === "fieldGoal") {
    for (const a of standoutsFor(engine.standouts, engine.participants, kick, kick, distance, on.offense, on.defense, on.card)) {
      const k = classes.indexOf(a.kind.class);
      if (k >= 0) m[k] = (m[k] as number) * a.factor;
    }
  }
  const w = base.map((b, k) => b * (m[k] as number));
  const total = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / total);
}

/** The punt one pooled tuple becomes from `los`. */
export function puntPlay(cls: string, gross: number, ret: number, flags: number, los: number, behind: number): PlayResult {
  const land = los + gross;
  const kicked = { kind: "punt" as const, seconds: 0, crossedLine: true, touchedByReceivers: false };
  const touchback: PlayResult = { ...kicked, end: { spot: Math.max(IN_OPP_END_ZONE, Math.min(DEEPEST, land)), possession: "defense" } };
  switch (cls) {
    case "blocked": {
      let end: BallEnd;
      if ((flags & P_SAFETY) !== 0) end = { spot: IN_OWN_END_ZONE, possession: "offense" };
      else if ((flags & P_KICKERS) !== 0) end = { spot: Math.max(los - behind, IN_OWN_END_ZONE), possession: "offense" };
      else if ((flags & P_DEF_TD) !== 0) end = { spot: IN_OWN_END_ZONE, possession: "defense" };
      else end = { spot: clampField(los - behind - ret), possession: "defense" };
      if (end.spot === 0) end = { ...end, spot: IN_OWN_END_ZONE };
      return { ...kicked, crossedLine: false, end };
    }
    case "touchback":
      return touchback;
    case "muffed":
      return { ...kicked, touchedByReceivers: true, end: (flags & P_KICKERS) !== 0 ? { spot: clampField(land), possession: "offense" } : { spot: clampField(land - ret), possession: "defense" } };
    case "returnTD":
      return { ...kicked, end: { spot: IN_OWN_END_ZONE, possession: "defense" } };
    case "returnedShort":
    case "returnedLong":
      return { ...kicked, end: { spot: clampField(land - ret), possession: "defense" } };
    default:
      // Caught, downed or out of bounds where it came down. Past the goal line it is a touchback.
      if (land >= FIELD_LENGTH) return touchback;
      return { ...kicked, ...(cls.startsWith("fairCatch") ? { fairCatch: true } : {}), end: { spot: clampField(land), possession: "defense" } };
  }
}

/** A blocked field goal from `los`. */
export function blockedFieldGoal(ret: number, flags: number, los: number, kickSpot: number, behind: number): PlayResult {
  const end: BallEnd =
    (flags & B_KICKERS) !== 0
      ? { spot: Math.max(1, los - behind), possession: "offense" }
      : (flags & B_DEF_TD) !== 0
        ? { spot: IN_OWN_END_ZONE, possession: "defense" }
        : { spot: clampField(los - behind - ret), possession: "defense" };
  return { kind: "fieldGoal", seconds: 0, good: false, kickSpot, end, crossedLine: false, touchedByReceivers: false };
}

/** The weighted mean of what a pool's plays leave. */
function poolValue(pool: readonly number[], fields: number, worth: (at: number) => number): number {
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < pool.length; i += fields + 1) {
    const w = pool[i + fields] as number;
    sum += w * worth(i);
    weight += w;
  }
  return sum / weight;
}

const dot = (p: readonly number[], v: (k: number) => number): number => p.reduce((a, x, k) => (x === 0 ? a : a + x * v(k)), 0);

/** The expected points a kick leaves the team that kicks it. Null when a team can't line up for it. */
export function kickValue(kit: ValueKit, situation: Situation, kick: Kick, teams: Matchup): number | null {
  const on = unitsFor(kit, kick, teams);
  if (on === null) return null;
  const { special, config, rules } = kit.data.engine;
  const state: GameState = snapState(situation, rules);
  const los = state.spot;
  const left = (play: PlayResult): number => leaves(kit, state, play);
  if (kick === "punt") {
    const P = special.punts;
    const labels = labelsFor(kit.odds, situation);
    const cell = backoff(P.levels, P.cells, labels, {}, "punt").value.slice(0, P.classes.length);
    return dot(kickOdds(kit, kick, cell, P.classes, on, null), (k) => {
      const cls = P.classes[k] as string;
      const pool = backoff(P.poolLevels, P.pools, labels, { class: cls }, `punt pool ${cls}`).value;
      return poolValue(pool, P.fields.length, (i) => left(puntPlay(cls, pool[i] as number, pool[i + 1] as number, pool[i + 2] as number, los, config.punts.blockedEndBehindLine)));
    });
  }
  const F = special.fieldGoals;
  const kickSpot = Math.max(1, los - F.kickDepth);
  const distance = flip(kickSpot) + rules.field.endZoneYards;
  const make = makeChanceAt(distance, { ...F, endZoneYards: rules.field.endZoneYards });
  const band = F.bands.findIndex((b) => distance >= b.min && distance <= b.max);
  const block = (F.blockPer10000[band < 0 ? F.bands.length - 1 : band] as number) / PER_10000;
  const p = kickOdds(kit, kick, [(1 - block) * make, (1 - block) * (1 - make), block], FIELD_GOAL_CLASSES, on, distance);
  return dot(p, (k) => {
    if (k < 2) return left({ kind: "fieldGoal", seconds: 0, good: k === 0, kickSpot });
    const pool = F.blockedPool.tuples;
    return poolValue(pool, F.blockedPool.fields.length, (i) => left(blockedFieldGoal(pool[i] as number, pool[i + 1] as number, los, kickSpot, config.fieldGoals.blockedEndBehindLine)));
  });
}
