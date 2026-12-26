// What the other team is likely to call (M3 recommendations, milestone C; mixed). The prior is the
// fitted caller's shares for this situation. A known style tilts it (designed, coach/style.ts), and
// what they have called so far this game moves it (designed estimator, tendency.ts). No Rng.
//
// Of an offense only runs and passes are believed. A defense's call has no bearing on a kick, kneel or
// spike, so what a preset is worth is worked out against the plays it can meet.

import type { DefenseStyle, OffenseStyle, RecommendData } from "../../../shared/src/recommend";
import type { CallerData, Rule, Situation } from "../../../shared/src/types";
import { defenseShares } from "../caller/defense";
import { FORMATION_PLAYS, formationShares, offenseShares, type OffenseLeaf } from "../caller/offense";
import { blitzPresets, tiltDefenseShares, tiltOffenseShares } from "../coach/style";
import { groupOf, onLine, tendencies, type ObservedPlay, type Tendency } from "./tendency";

/** One call the other team may make: an offense's play with its formation, or a defense's preset. */
export interface BelievedCall {
  readonly call: string;
  /** Null for a defense. */
  readonly formation: string | null;
  readonly p: number;
}
/** Shares of the other team's calls, summing to 1. */
export type Belief = readonly BelievedCall[];

/** The other team's side and its coordinator's style. */
export type Opponent = { readonly side: "offense"; readonly style: OffenseStyle } | { readonly side: "defense"; readonly style: DefenseStyle };

/** The screens of kicks and clock calls, and the first screen that opens them. */
const MENU_SCREENS: ReadonlySet<string> = new Set(["offense.playType", "offense.kick", "offense.clock"]);
const PLAY_CHOICES: ReadonlySet<string> = new Set(["run", "pass"]);
const NEVER: Rule = { any: [] };
const playsOnlyCache = new WeakMap<CallerData, CallerData>();

/**
 * The caller with every kick and clock call taken off the menu. Its shares are the runs and passes of
 * the finest cell that has any. Where the real caller runs or passes at all, they are its own shares
 * renormalized. Where it never does (a kneel-out, a hopeless 4th down) they come from the next level
 * of its own backoff, so there is always an answer to "if they run a play, which one?". On a try every
 * team goes for two, since the two-point plays have tables of their own.
 */
function playsOnly(caller: CallerData): CallerData {
  let c = playsOnlyCache.get(caller);
  if (c === undefined) {
    const screens = caller.catalog.screens.map((s) => (MENU_SCREENS.has(s.id) ? { ...s, choices: s.choices.map((x) => (PLAY_CHOICES.has(x.id) ? x : { ...x, availableWhen: NEVER })) } : s));
    const { oTry } = caller.offense.factors;
    const always = oTry === undefined ? {} : { oTry: { ...oTry, cells: oTry.cells.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, oTry.targets.map((x) => (x === "goForTwo" ? 1 : 0))]))) } };
    c = { ...withoutTryChart(caller), catalog: { ...caller.catalog, screens }, offense: { ...caller.offense, factors: { ...caller.offense.factors, ...always } } };
    playsOnlyCache.set(caller, c);
  }
  return c;
}

const playOf = (l: OffenseLeaf): string => l.twoPointPlay ?? l.call;

/** The late try chart decides kick or go outright, which can leave the two-point plays no share. Which play they run doesn't depend on it. */
export function withoutTryChart(caller: CallerData): CallerData {
  const config = { ...caller.config };
  delete config.tryChart;
  return { ...caller, config };
}

/** The offense's runs and passes with their formations: the fitted shares, renormalized over them (on a try, over the two-point plays). Always has some, see playsOnly. */
export function offensePrior(situation: Situation, data: RecommendData, opponent?: { readonly style: OffenseStyle; readonly strength: number }): Belief {
  const caller = data.game.engine.caller;
  const plays = (from: CallerData): { leaves: readonly OffenseLeaf[]; total: number } => {
    const fitted = offenseShares(situation, from).leaves;
    const leaves = (opponent === undefined ? fitted : tiltOffenseShares(fitted, opponent.style, situation, data.staff, opponent.strength)).filter((l) => FORMATION_PLAYS.includes(playOf(l)));
    return { leaves, total: leaves.reduce((a, l) => a + l.p, 0) };
  };
  let { leaves, total } = plays(situation.phase === "try" ? withoutTryChart(caller) : caller);
  if (total === 0) ({ leaves, total } = plays(playsOnly(caller)));
  const formations = caller.offense.factors.oFormation?.targets ?? [];
  return leaves.flatMap((l) => {
    const f = formationShares(situation, playOf(l), caller);
    return formations.map((formation, i) => ({ call: playOf(l), formation, p: (l.p / total) * ((f.weights[i] ?? 0) / f.total) }));
  });
}

/** The defense's presets: the fitted shares. */
export function defensePrior(situation: Situation, data: RecommendData, opponent?: { readonly style: DefenseStyle; readonly strength: number }): Belief {
  const caller = data.game.engine.caller;
  const fitted = defenseShares(situation, caller).presets;
  const presets = opponent === undefined ? fitted : tiltDefenseShares(fitted, opponent.style, blitzPresets(caller.config), data.staff, opponent.strength);
  return presets.map((x) => ({ call: x.call, formation: null, p: x.p }));
}

/** The prior a coordinator of this Scouting holds: the opponent's style, at the strength he knows it. */
export function styledPrior(situation: Situation, opponent: Opponent, scouting: number, data: RecommendData): Belief {
  const strength = onLine(data.config.styleKnowledge, scouting);
  return opponent.side === "offense" ? offensePrior(situation, data, { style: opponent.style, strength }) : defensePrior(situation, data, { style: opponent.style, strength });
}

/**
 * The belief after what the opponent has called: each call's prior share times its group's ratio in
 * this kind of situation, renormalized. `observed` is the opponent's own snaps on that side
 * (observedPlays). With none of this kind, or on a try, it is the prior itself.
 */
export function believe(situation: Situation, opponent: Opponent, observed: readonly ObservedPlay[], scouting: number, data: RecommendData): { readonly belief: Belief; readonly prior: Belief; readonly tendencies: readonly Tendency[] } {
  const prior = styledPrior(situation, opponent, scouting, data);
  const found = tendencies(situation, opponent.side, observed, (s) => styledPrior(s, opponent, scouting, data), scouting, data.config);
  if (found.length === 0) return { belief: prior, prior, tendencies: found };
  const ratio = new Map(found.map((t) => [t.group, t.ratio]));
  const group = groupOf(data.config.groups[opponent.side]);
  const moved = prior.map((c) => c.p * (ratio.get(group(c.call)) as number));
  const total = moved.reduce((a, b) => a + b, 0);
  return { belief: prior.map((c, i) => ({ ...c, p: (moved[i] as number) / total })), prior, tendencies: found };
}
