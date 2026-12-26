// Why a call is worth more or less than usual here (M3 recommendations, milestone C; mixed). Five
// contributions in expected points for the calling team, which add up to the call's full edge over
// its baseline value. True values: a coordinator's error, the weights and the score belong to a later
// milestone. No Rng.

import type { RecommendData } from "../../../shared/src/recommend";
import type { Situation } from "../../../shared/src/types";
import type { Team } from "../game/types";
import { believe, defensePrior, offensePrior, type Belief, type Opponent } from "./belief";
import type { Matchup, TeamInput } from "./lineups";
import type { ScrimmageCall } from "./odds";
import type { ObservedPlay, Tendency } from "./tendency";
import type { ExpectedValue, Valuer } from "./values";

export type ValueFactor = "matchup" | "opponentStyle" | "opponentTendency" | "personnel" | "availability";
export type Contributions = Readonly<Record<ValueFactor, number>>;

export type CallEdges = { readonly ok: true; readonly contributions: Contributions } | { readonly ok: false; readonly code: "cannotFieldUnit" };

/** B0, Bs and Bo of the spec: the fitted shares, then the known style, then what they have called. */
export interface Beliefs {
  readonly base: Belief;
  readonly styled: Belief;
  readonly observed: Belief;
  readonly tendencies: readonly Tendency[];
}

export interface EdgeInput {
  readonly valuer: Valuer;
  readonly teams: Matchup;
  /** The other team: the side it plays on this snap and its coordinator's style. */
  readonly opponent: Opponent;
  /** The other team's past snaps on that side (snapsOf). One log with both teams' snaps is an error. */
  readonly observed: readonly ObservedPlay[];
  /** The team that had the ball in those snaps. Given, any other team's snap is an error. */
  readonly offenseTeam?: Team;
  /** My coordinator's Scouting, 0 to 99. */
  readonly scouting: number;
  readonly data: RecommendData;
}

export interface Edges {
  readonly beliefs: Beliefs;
  /** Calls against calls with league-average players, both teams at full strength, and today's players. */
  readonly average: ExpectedValue;
  readonly everyone: ExpectedValue;
  readonly today: ExpectedValue;
  /** An offense's run or pass. Only when the opponent is on defense. */
  offense(call: ScrimmageCall): CallEdges;
  /** A defense's preset. Only when the opponent is on offense. */
  defense(preset: string): CallEdges;
}

/**
 * The three beliefs. While staff.json `enabled` is false every AI team is the average coach, so there
 * is no style and any tendency is sampling noise: all three are the fitted shares, and the two
 * opponent factors are exactly 0 (docs/specs/m3-m4-reconciliation.md CR8).
 */
function beliefsFor(situation: Situation, { opponent, observed, scouting, data }: EdgeInput): Beliefs {
  const base = opponent.side === "offense" ? offensePrior(situation, data) : defensePrior(situation, data);
  if (!data.staff.enabled) return { base, styled: base, observed: base, tendencies: [] };
  const b = believe(situation, opponent, observed, scouting, data);
  return { base, styled: b.prior, observed: b.belief, tendencies: b.tendencies };
}

/** The wrong team's snaps would read as this opponent's habits, so they are an error and not a warning. */
function checkObserved(observed: readonly ObservedPlay[], offenseTeam: Team | undefined): void {
  const team = offenseTeam ?? observed[0]?.offenseTeam;
  if (observed.some((o) => o.offenseTeam !== team)) throw new RangeError("the observed snaps hold another team's: take the opponent's own with snapsOf");
}

const nobodyOut = (t: TeamInput): boolean => (t.unavailable ?? []).length === 0;
const full = (t: TeamInput): TeamInput => ({ ...t, unavailable: [] });

export function createEdges(input: EdgeInput): Edges {
  const { valuer, teams, opponent } = input;
  checkObserved(input.observed, input.offenseTeam);
  const beliefs = beliefsFor(valuer.situation, input);
  const average = valuer.against(null);
  const everyone = valuer.against({ offense: full(teams.offense), defense: full(teams.defense) });
  const today = nobodyOut(teams.offense) && nobodyOut(teams.defense) ? everyone : valuer.against(teams);
  const calling = opponent.side === "defense" ? "offense" : "defense";

  /** The mean of `value` over a belief, over the calls the opponent can field. Null when it can field none. */
  const mean = (belief: Belief, value: (c: Belief[number]) => number, can: (c: Belief[number]) => boolean): number | null => {
    let sum = 0;
    let weight = 0;
    for (const c of belief) {
      if (c.p === 0 || !can(c)) continue;
      sum += c.p * value(c);
      weight += c.p;
    }
    return weight === 0 ? null : sum / weight;
  };

  const contributions = (edge: (belief: Belief, on: ExpectedValue) => number | null): CallEdges => {
    const matchup = edge(beliefs.base, average);
    const style = edge(beliefs.styled, average);
    const seen = edge(beliefs.observed, average);
    const people = edge(beliefs.observed, everyone);
    const now = edge(beliefs.observed, today);
    if (matchup === null || style === null || seen === null || people === null || now === null) return { ok: false, code: "cannotFieldUnit" };
    return { ok: true, contributions: { matchup, opponentStyle: style - matchup, opponentTendency: seen - style, personnel: people - seen, availability: now - people } };
  };

  const only = (side: "offense" | "defense"): void => {
    if (side !== calling) throw new RangeError(`the ${side} is the opponent on this snap`);
  };

  return {
    beliefs,
    average,
    everyone,
    today,
    offense(call) {
      only("offense");
      if (!today.canField(call.formation, null)) return { ok: false, code: "cannotFieldUnit" };
      const e0 = valuer.baseline(call);
      return contributions((belief, on) => mean(belief, (c) => on.value(call, c.call) - e0, (c) => on.canField(null, c.call)));
    },
    defense(preset) {
      only("defense");
      if (!today.canField(null, preset)) return { ok: false, code: "cannotFieldUnit" };
      const facing = (c: Belief[number]): ScrimmageCall => ({ play: c.call, formation: c.formation as string });
      return contributions((belief, on) => mean(belief, (c) => valuer.baseline(facing(c)) - on.value(facing(c), preset), (c) => on.canField(c.formation, null)));
    },
  };
}
