// The need factor (M5 milestone D, docs/specs/m5-rosters-systems.md): how much of a player his team
// can use, from 0 to 1. The trade model multiplies his value by it (trade-ai.ts).
//
// Over each of the team's remaining regular-season games, t = 1 to `games`:
//
//   use(i, t) = 0 while he is out himself, else the sum over k of
//               P(k of the men above him who are not out now are out for game t)
//               x slot share of place (i - men above him out now - k)
//                 in a room of (men - men out now - k)
//   available = the share of those games he is not out for
//   share     = the mean of use(i, t) over the games he is not out for
//   factor    = share x available
//
// Men are in depth order by overall, as the trade model reads a roster, not in the user's order.
// - Slot shares: with rotation on, the fitted snap shares scaled to our formations (lineup.ts
//   slotShares); the first quarterback, kicker and punter 1, the others at those positions 0. With
//   rotation off, need.starter for the projected starters and need.bench for the rest, as in M4.
// - Men out now: games left (injuries.ts). While a man is out, the men behind him move up.
// - The chance that a man who is not out now is out for a later game, with rotation and injuries on
//   (outChances): worked out game by game from the fitted rates (injury-rates.json) for the snaps
//   his place plays. The team doesn't expect the asked-about man himself to get hurt: his share is
//   what he plays when he can.
//
// Exact arithmetic: no draw, no state, no fixed roster size. With rotation and injuries both off
// there is no model (needModel is null) and the trade model is M4's.

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import { ROTATING_POSITIONS } from "../../../shared/src/franchise";
import type { FranchiseData, FranchiseState, InjuryPosition, InjuryRates, RotatingPosition, TeamId } from "../../../shared/src/franchise";
import { injuryData } from "./injuries";
import { rosterLimits } from "./limits";
import { rotationData, slotShares } from "./lineup";
import { byOverallThenId } from "./overall";

/** What a team can use of one player: his expected share of the snaps when he can play, and the fraction of the remaining games he can play. */
export interface Need {
  readonly share: number;
  readonly available: number;
}

export interface NeedModel {
  /** The team's regular-season games not yet final, at least 1. */
  readonly games: number;
  /** The least the AI team must gain (trade-ai.json: `rotation.requiredMargin` with rotation on). */
  readonly requiredMargin: number;
  /** Overall points a man who has to play hurt loses, for the projected-starter means. */
  readonly hurtPoints: number;
  /** The needs of the men at one position, first man first; `out` is how many games each misses from now (0: none). */
  at(position: Position, out: readonly number[]): readonly Need[];
}

const rotates = (p: Position): p is RotatingPosition => (ROTATING_POSITIONS as readonly Position[]).includes(p);

/** The team's regular-season games not yet final. */
export function regularGamesLeft(state: FranchiseState, teamId: TeamId): number {
  const { schedule, results } = state.season;
  const plays = (g: { readonly home: TeamId; readonly away: TeamId }): boolean => g.home === teamId || g.away === teamId;
  return schedule.filter(plays).length - results.filter(plays).length;
}

/**
 * The chance a man healthy now is out for each coming game, index 0 the next one, when he plays
 * `snaps` run and pass snaps a game: out for game t if he was hurt in an earlier game u and misses at
 * least t - u games. He can only be hurt in a game he plays.
 */
export function outChances(rates: InjuryRates, snaps: number, games: number): number[] {
  const hurt = 1 - (1 - (rates.injuriesPer1000Snaps / 1000) * (1 - rates.sameGameReturnShare)) ** snaps;
  const { exactly } = rates.gamesMissed;
  /** The chance of missing at least d games, index d. */
  const atLeast: number[] = [1];
  for (let d = 1; d <= games; d++) atLeast.push(Math.max(rates.gamesMissed.tail.probability, (atLeast[d - 1] as number) - (exactly[d - 1]?.probability ?? 0)));
  const out: number[] = [];
  for (let t = 0; t < games; t++) {
    let sum = 0;
    for (let u = 0; u < t; u++) sum += (1 - (out[u] as number)) * hurt * (atLeast[t - u] as number);
    out.push(sum);
  }
  return out;
}

/** Needs already worked out, per data bundle: a roster's rooms repeat from offer to offer. Emptied when it gets big. */
const kept = new WeakMap<FranchiseData, Map<string, readonly Need[]>>();
const NEEDS_KEPT = 20000;

/** A team's need model as the season stands, or null with rotation and injuries both off (or their data missing). */
export function needModel(state: FranchiseState, data: FranchiseData, teamId: TeamId): NeedModel | null {
  const roster = state.settings.roster;
  const rotation = roster?.rotation === true ? rotationData(data) : null;
  const injuries = roster?.injuries === true ? injuryData(data) : null;
  if ((rotation === null && injuries === null) || rotation?.ok === false || injuries?.ok === false) return null;
  const { need, rotation: rotating, requiredMargin } = data.tradeAi;
  const limits = rosterLimits(data);
  const games = Math.max(1, regularGamesLeft(state, teamId));

  const slotsOf = new Map<string, readonly number[]>();
  const slots = (position: Position, men: number): readonly number[] => {
    const key = `${position}${men}`;
    let got = slotsOf.get(key);
    if (got === undefined) {
      got = rotation === null ? Array.from({ length: men }, (_, i) => (i < limits[position].min ? need.starter : need.bench)) : rotates(position) ? slotShares(rotation.value, position, men) : Array.from({ length: men }, (_, i) => (i === 0 ? 1 : 0));
      slotsOf.set(key, got);
    }
    return got;
  };

  const work = (position: Position, out: readonly number[]): readonly Need[] => {
    const men = out.length;
    const rates: InjuryRates | undefined = rotation === null || injuries === null ? undefined : injuries.value.rates.positions[position as InjuryPosition];
    // Nobody out and nobody expected to be: every game is the same.
    const span = rates === undefined && out.every((g) => g === 0) ? 1 : games;
    const later = rates === undefined ? [] : slots(position, men).map((share) => outChances(rates, rotating.snapsPerGame * share, span));
    const used = out.map(() => 0);
    for (let t = 0; t < span; t++) {
      const here = out.filter((g) => g <= t).length;
      let place = 0;
      /** The chance that k of the men above, of those not out now, are out for this game. */
      let above: number[] = [1];
      out.forEach((g, i) => {
        if (g > t) return;
        above.forEach((p, k) => (used[i] = (used[i] as number) + p * (slots(position, here - k)[place - k] as number)));
        place++;
        // A man who comes back can be hurt again from his first game on.
        const x = later[i]?.[t - g] ?? 0;
        const next = Array.from({ length: above.length + 1 }, () => 0);
        above.forEach((p, k) => {
          next[k] = (next[k] as number) + p * (1 - x);
          next[k + 1] = (next[k + 1] as number) + p * x;
        });
        above = next;
      });
    }
    return out.map((g, i) => {
      const plays = Math.max(0, span - g);
      return { share: plays === 0 ? 0 : (used[i] as number) / plays, available: plays / span };
    });
  };

  let byKey = kept.get(data);
  if (byKey === undefined) kept.set(data, (byKey = new Map()));
  const cache = byKey;
  const mode = `${rotation === null ? "" : "r"}${injuries === null ? "" : "i"}${games}`;
  return {
    games,
    requiredMargin: rotation === null ? requiredMargin : rotating.requiredMargin,
    hurtPoints: injuries === null ? 0 : injuries.value.play.injuries.hurtPoints,
    at(position, out) {
      const capped = out.map((g) => Math.min(g, games));
      const key = `${mode}${position}${capped.join()}`;
      let got = cache.get(key);
      if (got === undefined) {
        if (cache.size >= NEEDS_KEPT) cache.clear();
        cache.set(key, (got = work(position, capped)));
      }
      return got;
    },
  };
}

/** The need of every man on a roster, by id. The roster's players are ranked by overall, ties by id. */
export function rosterNeeds(roster: readonly { readonly id: string; readonly position: Position; readonly overall: number; readonly out?: number }[], model: NeedModel): Map<string, Need> {
  const needs = new Map<string, Need>();
  for (const position of POSITIONS) {
    const men = roster.filter((p) => p.position === position).sort(byOverallThenId);
    model.at(position, men.map((p) => p.out ?? 0)).forEach((n, i) => needs.set((men[i] as (typeof men)[number]).id, n));
  }
  return needs;
}
