// The trade AI (M4 milestone G, designed, data/franchise/trade-ai.json). A player's value to a team
// is positionWeight x a convex curve of his overall x a need factor: need.starter when he is one of
// the team's projected starters at his position on that roster (its top `min` by overall, ties by
// id, as in the team views), need.bench when he is not. A roster's value is the sum over every
// player on it. The AI team's decision value is its roster's value after the trade minus before,
// every player at the role he holds on each roster, so a starter pushed to the bench is charged and
// a backup promoted is credited (lead's ruling, 2026-11-29). It accepts when that gap is at least
// the required margin and the trade creates no need: no position's projected starters left more
// than maxStarterDrop below the team's baseline (their mean at the end of the draft) while getting
// worse in this trade. Measuring against the baseline, not the roster before this trade, means a
// drop can't be split into small trades. No randomness: the same offer in the same state gets the
// same answer.
//
// With rotation or injuries on (M5 milestone D) the need factor is what the team can use of a player:
// his expected share of the snaps from his place in the depth order, and the games he can play
// (need.ts, the NeedModel argument). Then every man at a position the trade touches can change in
// value, not only the ones who change role. Projected starters are the men who can start each
// remaining game: a man who is out leaves his place to the next, so he never hides a need, and a
// position with too few left is filled by the ones who play hurt, below their overall. Without the
// argument the model is the one above, unchanged.
//
// The model reads each player's id, position, overall and games left, the rosters and the baseline,
// nothing else, so every number in an answer is one of these values (G3).

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { TeamId, TradeAiConfig, TradeAnswer, TradePlayerValue, TradeRole, TradeSideValue, TradeValueChange } from "../../../shared/src/franchise";
import { curveValue } from "./draft-ai";
import type { RosterLimits } from "./limits";
import { rosterNeeds } from "./need";
import type { NeedModel } from "./need";
import { byOverallThenId } from "./overall";

/** What the model knows of a player. */
export interface RatedPlayer {
  readonly id: string;
  readonly position: Position;
  readonly overall: number;
  /** Games of his team's he misses from now (M5); absent is 0. */
  readonly out?: number;
}

/** Mean overall of each position's projected starters, unrounded; absent for an empty position. */
export type StarterMeans = Readonly<Partial<Record<Position, number>>>;

/** positionWeight x the curve at his overall, before the need factor. */
export function baseValue(config: TradeAiConfig, player: Pick<RatedPlayer, "position" | "overall">): number {
  return config.positionWeight[player.position] * curveValue(config.valueCurve, player.overall);
}

/** How a team sees players: what one is worth to it before his role, and what each role multiplies that by. */
export interface Eye {
  readonly base: (player: RatedPlayer) => number;
  /** Without a need model: need.starter or need.bench, with starterFactor in it. */
  readonly factor: (role: TradeRole) => number;
  /** How much more a projected starter counts: a contender's, else 1. With a need model it multiplies share x available. */
  readonly starterFactor: number;
}

/** The eye of a team with no opinion of its own: public overalls and the plain need factors. Every team's, unless opinions are on (opinion.ts). */
export function publicEye(config: TradeAiConfig): Eye {
  return { base: (player) => baseValue(config, player), factor: (role) => (role === "starter" ? config.need.starter : config.need.bench), starterFactor: 1 };
}

/** The ids of a roster's projected starters: the top `min` at each position by overall, ties by id. */
export function projectedStarters(roster: readonly RatedPlayer[], limits: RosterLimits): Set<string> {
  const out = new Set<string>();
  for (const p of POSITIONS) {
    const at = roster.filter((x) => x.position === p).sort(byOverallThenId);
    for (const x of at.slice(0, limits[p].min)) out.add(x.id);
  }
  return out;
}

const byId = (a: { readonly playerId: string }, b: { readonly playerId: string }): number => (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0);

/**
 * Every player of `roster` valued at the role he holds on it, in id order. The role goes by public
 * overall whatever the eye. With a model the factor is what the team can use of him, times the eye's
 * starterFactor for a projected starter.
 */
export function rosterValues(roster: readonly RatedPlayer[], limits: RosterLimits, config: TradeAiConfig, model: NeedModel | null = null, eye: Eye = publicEye(config)): TradePlayerValue[] {
  const starters = projectedStarters(roster, limits);
  const needs = model === null ? null : rosterNeeds(roster, model);
  return roster
    .map((p): TradePlayerValue => {
      const role = starters.has(p.id) ? "starter" : "bench";
      const base = eye.base(p);
      const need = needs?.get(p.id);
      if (need !== undefined) {
        const factor = need.share * need.available * (role === "starter" ? eye.starterFactor : 1);
        return { playerId: p.id, position: p.position, overall: p.overall, role, base, factor, value: base * factor, ...need };
      }
      const factor = eye.factor(role);
      return { playerId: p.id, position: p.position, overall: p.overall, role, base, factor, value: base * factor };
    })
    .sort(byId);
}

/**
 * Totals and the gap are rounded to VALUE_DECIMALS (6) decimals, and the margin is compared with
 * the rounded gap, so an offer whose gain is exactly the margin gets the same answer whatever order
 * the values are summed in: float error in a sum of 53 values is near 1e-13, far under the rounding
 * step (only a raw sum within that error of a half step could round two ways). The answer reports
 * these rounded numbers, so its gap is the one compared. createsNeed's shortfall is rounded the
 * same way before it is compared with maxStarterDrop.
 */
export const VALUE_DECIMALS = 6;
const SCALE = 10 ** VALUE_DECIMALS;
export const roundValue = (x: number): number => Math.round(x * SCALE) / SCALE;

/** A roster's value: summed in id order (the order rosterValues returns), then rounded. */
const total = (xs: readonly TradePlayerValue[]): number => roundValue(xs.reduce((s, x) => s + x.value, 0));

/** One team's whole-roster value before and after, the gap, and every player whose value changes. */
export function sideValue(teamId: TeamId, before: readonly RatedPlayer[], after: readonly RatedPlayer[], limits: RosterLimits, config: TradeAiConfig, model: NeedModel | null = null, eye: Eye = publicEye(config)): TradeSideValue {
  const b = rosterValues(before, limits, config, model, eye);
  const a = rosterValues(after, limits, config, model, eye);
  const valueBefore = total(b);
  const valueAfter = total(a);
  const was = new Map(b.map((x) => [x.playerId, x]));
  const now = new Map(a.map((x) => [x.playerId, x]));
  const changes: TradeValueChange[] = [];
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const x = was.get(id) ?? null;
    const y = now.get(id) ?? null;
    if (x === null || y === null || x.role !== y.role || (model !== null && x.value !== y.value)) changes.push({ playerId: id, before: x, after: y });
  }
  changes.sort(byId);
  return { teamId, valueBefore, valueAfter, gap: roundValue(valueAfter - valueBefore), changes };
}

/**
 * Mean overall of a position's projected starters, unrounded. Null when the position is empty. With a
 * model and a man out there, the mean over the remaining games of the men who can start each one.
 */
export function startersMean(roster: readonly RatedPlayer[], position: Position, limits: RosterLimits, model: NeedModel | null = null): number | null {
  const { min } = limits[position];
  const men = roster.filter((x) => x.position === position).sort(byOverallThenId);
  const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  if (men.length === 0) return null;
  const missing = men.filter((x) => (x.out ?? 0) > 0).sort((a, b) => (a.out as number) - (b.out as number));
  if (model === null || missing.length === 0) return mean(men.slice(0, min).map((x) => x.overall));
  const byGame = Array.from({ length: model.games }, (_, t) => {
    const can = men.filter((x) => (x.out ?? 0) <= t).slice(0, min).map((x) => x.overall);
    const hurt = missing.filter((x) => (x.out as number) > t).slice(0, Math.max(0, min - can.length));
    return mean([...can, ...hurt.map((x) => x.overall - model.hurtPoints)]);
  });
  return mean(byGame);
}

/** Every position's projected-starter mean. */
export function starterMeans(roster: readonly RatedPlayer[], limits: RosterLimits): StarterMeans {
  const out: Partial<Record<Position, number>> = {};
  for (const p of POSITIONS) {
    const m = startersMean(roster, p, limits);
    if (m !== null) out[p] = m;
  }
  return out;
}

/**
 * The AI team's answer to a valid offer: valueTooLow when its whole-roster gap is under the margin;
 * else createsNeed at the position left furthest past maxStarterDrop below its baseline among those
 * that got worse in this trade (ties in POSITIONS order); else accepted. A position with no
 * baseline (no drafted player there) is measured against the roster before this trade. With a model,
 * the starters are the men who can play (startersMean), the baseline still everyone at the draft's
 * end: a team short through injury is already below it, so any trade that makes it shorter is refused.
 */
export function aiAnswer(side: TradeSideValue, before: readonly RatedPlayer[], after: readonly RatedPlayer[], baseline: StarterMeans, limits: RosterLimits, config: TradeAiConfig, model: NeedModel | null = null): TradeAnswer {
  const margin = model?.requiredMargin ?? config.requiredMargin;
  const numbers = { valueBefore: side.valueBefore, valueAfter: side.valueAfter, gap: side.gap, margin };
  if (side.gap < margin) return { code: "valueTooLow", ...numbers };
  const maxDrop = config.need.maxStarterDrop;
  let worst: Extract<TradeAnswer, { code: "createsNeed" }> | null = null;
  for (const position of POSITIONS) {
    const startersBefore = startersMean(before, position, limits, model);
    const startersAfter = startersMean(after, position, limits, model);
    if (startersBefore === null || startersAfter === null || !(startersAfter < startersBefore)) continue;
    const base = baseline[position] ?? startersBefore;
    // Rounded like the value gap: a mean of integers over min players, so a shortfall of exactly
    // maxDrop (say 60.67 - 55.67) never lands above it by float error.
    const shortfall = roundValue(base - startersAfter);
    if (shortfall > maxDrop && (worst === null || shortfall > worst.shortfall)) worst = { code: "createsNeed", teamId: side.teamId, position, baseline: base, startersBefore, startersAfter, shortfall, maxDrop };
  }
  return worst ?? { code: "accepted", ...numbers };
}
