// The engine's class probabilities for a run or pass, without a draw (M3 recommendations, milestone B).
// This mirrors the probability step of engine/resolve.ts (drawClass and effectProduct), which is not
// exported and is pinned by the calibration: baseline cell x matchup x formation x rating effects x
// standouts, renormalized. The tables, the backoff, the rating effects and the standout factors are
// the engine's own functions. Only the product is written again here. Test B1 holds the two together
// (odds.parity.test.ts): change the engine's step and it fails.

import type { EngineData, RatingEffect } from "../../../shared/src/engine";
import type { Dimension, Situation } from "../../../shared/src/types";
import { binSituation, type BinLabels } from "../caller/bins";
import { applyEffect, leagueMeans, type Field, type Means } from "../engine/effects";
import { fail } from "../engine/errors";
import { standoutsFor, type CardLookup } from "../engine/standouts";
import { backoff } from "../engine/tables";

/** A run or pass as the engine takes it: the play (on a two-point try, the play run) and the formation. */
export interface ScrimmageCall {
  readonly play: string;
  readonly formation: string;
}

/** The players on the field. Null stands for league-average units: every rating effect 1, no standouts. */
export type OnFieldUnits = { readonly offense: Field; readonly defense: Field; readonly card: CardLookup } | null;

export interface BaseOdds {
  readonly family: string;
  readonly classes: readonly string[];
  /** The baseline class shares, summing to 1. */
  readonly base: readonly number[];
}

export interface OddsKit {
  readonly engine: EngineData;
  /** Whether this game plays with standout plays. */
  readonly standouts: boolean;
  readonly dims: Readonly<Record<string, Dimension>>;
  readonly familyOf: Readonly<Record<string, string>>;
  readonly effects: Readonly<Record<string, readonly { readonly effect: RatingEffect; readonly classes: readonly number[] }[]>>;
  readonly means: Means;
}

export function oddsKit(engine: EngineData, options: { readonly standouts: boolean }): OddsKit {
  const familyOf: Record<string, string> = {};
  for (const [family, def] of Object.entries(engine.scrimmage.families)) for (const play of def.leaves) familyOf[play] = family;
  const effects: Record<string, { effect: RatingEffect; classes: number[] }[]> = {};
  for (const effect of engine.ratings.effects) {
    const t = effect.target;
    if (t.kind !== "class") continue;
    for (const family of t.families) {
      const classes = engine.scrimmage.families[family]?.classes ?? [];
      (effects[family] ??= []).push({ effect, classes: t.classes.map((c) => classes.indexOf(c)) });
    }
  }
  return { engine, standouts: options.standouts, dims: { ...engine.caller.config.dimensions, ...engine.config.dimensions }, familyOf, effects, means: leagueMeans(engine.distributions) };
}

export function labelsFor(kit: OddsKit, situation: Situation): BinLabels {
  return binSituation(situation, kit.dims);
}

/** The baseline class shares of a call here: the fitted cell, or the two-point table on a try. */
export function baseOdds(kit: OddsKit, call: ScrimmageCall, situation: Situation, labels: BinLabels): BaseOdds {
  const s = kit.engine.scrimmage;
  const family = kit.familyOf[call.play] ?? fail("badCall", `${call.play} is not a run or pass`);
  const classes = s.families[family]?.classes ?? [];
  const weights =
    situation.phase === "try"
      ? (s.twoPoint[call.play]?.weights ?? fail("noCell", `no two-point table for ${call.play}`))
      : backoff(s.levels, s.cells, labels, { leaf: call.play, formation: call.formation, family }, `scrimmage ${call.play}`).value;
  let total = 0;
  for (let k = 0; k < classes.length; k++) total += weights[k] as number;
  return { family, classes, base: classes.map((_c, k) => (weights[k] as number) / total) };
}

function effectApplies(effect: RatingEffect, play: string, situation: Situation): boolean {
  const t = effect.target;
  if (t.kind !== "class") return false;
  if (t.leaves !== undefined && !t.leaves.includes(play)) return false;
  return t.maxYardsToGo === undefined || (situation.phase === "scrimmage" && situation.yardsToGo <= t.maxYardsToGo);
}

/** The factor per class from the players on the field: rating effects, then standouts. */
function playerFactors(kit: OddsKit, play: string, odds: BaseOdds, situation: Situation, on: NonNullable<OnFieldUnits>): { ratings: number[]; standouts: number[] } {
  const ratings = odds.classes.map(() => 1);
  for (const { effect, classes } of kit.effects[odds.family] ?? []) {
    if (!effectApplies(effect, play, situation)) continue;
    const { multiplier } = applyEffect(effect, on.offense, on.defense, kit.means);
    if (multiplier === 1) continue;
    let q = 0;
    for (const k of classes) if (k >= 0) q += odds.base[k] as number;
    const d = multiplier - 1;
    const m = Math.min(effect.max, Math.max(effect.min, multiplier + q * d * d));
    for (const k of classes) if (k >= 0) ratings[k] = (ratings[k] as number) * m;
  }
  const standouts = odds.classes.map(() => 1);
  if (kit.standouts) {
    for (const a of standoutsFor(kit.engine.standouts, kit.engine.participants, odds.family, play, null, on.offense, on.defense, on.card)) {
      const k = odds.classes.indexOf(a.kind.class);
      if (k >= 0) standouts[k] = (standouts[k] as number) * a.factor;
    }
  }
  return { ratings, standouts };
}

/** P(class | call, preset, players): what the engine draws the class from. In the order of `odds.classes`. */
export function classOdds(kit: OddsKit, call: ScrimmageCall, preset: string, odds: BaseOdds, situation: Situation, on: OnFieldUnits): number[] {
  const { matchup, personnel } = kit.engine;
  const pkg = personnel.presetPackage[preset] ?? fail("badDefenseCall", `unknown preset ${preset}`);
  const mm = matchup.matchup[call.play]?.[preset];
  const fm = matchup.formation[call.play]?.[call.formation]?.[pkg];
  if (mm === undefined || fm === undefined) return fail("noCell", `no centered matchup for ${call.play} ${preset} ${call.formation} ${pkg}`);
  const players = on === null ? null : playerFactors(kit, call.play, odds, situation, on);
  let total = 0;
  const w = odds.base.map((b, k) => {
    let x = b * (mm[k] as number) * (fm[k] as number);
    if (players !== null) x = x * (players.ratings[k] as number) * (players.standouts[k] as number);
    total += x;
    return x;
  });
  return w.map((x) => x / total);
}
