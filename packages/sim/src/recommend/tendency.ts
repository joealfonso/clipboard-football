// What the other team has called so far, counted against what was expected (M3 recommendations,
// milestone C; designed estimator on facts from the game log). Groups and situation classes come from
// data/recommend/config.json.

import type { CallGroup, RatingLine, RecommendConfig } from "../../../shared/src/recommend";
import type { RuleSet, Situation } from "../../../shared/src/types";
import { toSituation } from "../game/situation";
import type { GameState, Team } from "../game/types";
import type { GameEvent } from "../loop/play";

const TOP_RATING = 99;
/** Offense calls that are kicks. */
const KICKS: ReadonlySet<string> = new Set(["punt", "fieldGoal"]);

/** A past scrimmage snap: the situation before it and what each side called. */
export interface ObservedPlay {
  readonly situation: Situation;
  /** The team that had the ball. */
  readonly offenseTeam: Team;
  readonly offense: string;
  /** Null on a kneel or spike, where the defense calls nothing. */
  readonly defense: string | null;
}

/** One group's count in this kind of situation. */
export interface Tendency {
  readonly classId: string;
  readonly group: string;
  /** Times they called it. */
  readonly n: number;
  /** Times the prior said to expect it over the same snaps. */
  readonly e: number;
  readonly k: number;
  /** (n + k) / (e + k). */
  readonly ratio: number;
}

/** A rating line's value at a rating. */
export function onLine(line: RatingLine, rating: number): number {
  return line.at0 + ((line.at99 - line.at0) * rating) / TOP_RATING;
}

export function groupOf(groups: readonly CallGroup[]): (call: string) => string {
  const by = new Map(groups.flatMap((g) => g.calls.map((c) => [c, g.id] as const)));
  return (call) => {
    const id = by.get(call);
    if (id === undefined) throw new RangeError(`${call} is in no tendency group`);
    return id;
  };
}

/**
 * The scrimmage snaps in a game log, oldest first. Tries, punts, field goals and plays wiped out
 * before the snap are left out. The log never holds the pending snap. A log line doesn't say whether
 * both teams have had the ball in overtime, so that field is 0. Only the try tables read it.
 */
export function observedPlays(events: readonly GameEvent[], rules: RuleSet): readonly ObservedPlay[] {
  const out: ObservedPlay[] = [];
  for (const ev of events) {
    if (ev.t !== "play" || ev.before.phase !== "scrimmage" || ev.play.kind === "noPlay" || KICKS.has(ev.offense.call)) continue;
    // A Snapshot holds every GameState field toSituation reads but overtime.
    const situation = toSituation({ ...ev.before, overtime: null } as unknown as GameState, rules);
    out.push({ situation, offenseTeam: ev.before.possession, offense: ev.offense.call, defense: ev.defense });
  }
  return out;
}

/** One team's own snaps on one side, from the whole game's list. The recommender takes the whole list and picks with this, so nobody hands it the wrong team's. */
export function snapsOf(observed: readonly ObservedPlay[], team: Team, side: "offense" | "defense"): readonly ObservedPlay[] {
  return observed.filter((o) => (o.offenseTeam === team) === (side === "offense"));
}

/** The kind of situation a snap is. Null on a try, which has none. */
export function situationClass(situation: Situation, config: RecommendConfig): string | null {
  if (situation.phase !== "scrimmage") return null;
  const { down, yardsToGo } = situation;
  const found = config.classes.find((c) => c.downs.includes(down) && yardsToGo >= c.distance[0] && yardsToGo <= c.distance[1]);
  if (found === undefined) throw new RangeError(`down ${down} and ${yardsToGo} is in no situation class`);
  return found.id;
}

/**
 * Every group's count and ratio in this situation's class. `observed` holds the team's own snaps on
 * `side`. `prior` gives the shares expected of them in a situation. Empty when nothing was observed.
 */
export function tendencies(
  situation: Situation,
  side: "offense" | "defense",
  observed: readonly ObservedPlay[],
  prior: (s: Situation) => readonly { readonly call: string; readonly p: number }[],
  scouting: number,
  config: RecommendConfig,
): readonly Tendency[] {
  const classId = situationClass(situation, config);
  if (classId === null) return [];
  const groups = config.groups[side];
  const group = groupOf(groups);
  const grouped = new Set(groups.flatMap((g) => g.calls));
  const n = new Map<string, number>();
  const e = new Map<string, number>();
  let snaps = 0;
  for (const o of observed) {
    const call = side === "offense" ? o.offense : o.defense;
    // A kneel or spike is in no group and says nothing about either side's runs, passes or defenses.
    if (call === null || !grouped.has(call) || situationClass(o.situation, config) !== classId) continue;
    snaps++;
    n.set(group(call), (n.get(group(call)) ?? 0) + 1);
    for (const c of prior(o.situation)) e.set(group(c.call), (e.get(group(c.call)) ?? 0) + c.p);
  }
  if (snaps === 0) return [];
  const k = onLine(config.pseudoCount, scouting);
  return groups.map((g) => {
    const seen = n.get(g.id) ?? 0;
    const expected = e.get(g.id) ?? 0;
    return { classId, group: g.id, n: seen, e: expected, k, ratio: (seen + k) / (expected + k) };
  });
}
