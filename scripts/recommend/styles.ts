// Milestone H's measurements (docs/specs/m3-recommendations.md): what a league does when its teams call
// through their coordinators. The games here are played headless by two coaches, with the calibrated
// baseline's settings, so without clock sense (docs/MODEL.md "Clock sense layer"). The seeds and limits
// are data/recommend/style-check.json's. Nothing here reads who won: only H3's calibration metrics hold
// scores, and those are of whole leagues.

import type { GameData } from "../../packages/shared/src/game";
import type { RecommendData, StaffConfig, StyleCentering, StyleStep, TiltedAxisId } from "../../packages/shared/src/recommend";
import { defenseShares } from "../../packages/sim/src/caller/defense";
import { offenseShares, PASS_PLAYS, RUN_PLAYS } from "../../packages/sim/src/caller/offense";
import { staffFor } from "../../packages/sim/src/coach/staff";
import { blitzPresets, styleShift } from "../../packages/sim/src/coach/style";
import { styledCoach, withStyles } from "../../packages/sim/src/coach/styled";
import type { Team } from "../../packages/sim/src/game/types";
import { boxScore } from "../../packages/sim/src/loop/box";
import type { CoachPolicies } from "../../packages/sim/src/loop/coach";
import { averageCoachFor, leagueFromSeed, setupGame, type LeagueTeam } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame, type GameKit, type GameRecord } from "../../packages/sim/src/loop/play";
import { believe, defensePrior, offensePrior, type Belief, type Opponent } from "../../packages/sim/src/recommend/belief";
import { coachMasks } from "../../packages/sim/src/recommend/clock";
import { observedPlays, snapsOf } from "../../packages/sim/src/recommend/tendency";
import { Rng } from "../../packages/sim/src/rng";
import { exp } from "../../packages/sim/src/wp/exp";
import { addDiagnostics, addGame, runSeeds, type Metrics } from "../game/metrics";
import { seatOf } from "./drive";
import { sample, type Sample } from "./summary";

/** The steps of one team on the axes that move calls. */
export type Steps = Readonly<Record<TiltedAxisId, StyleStep>>;
export const NEUTRAL: Steps = { passLean: 0, fourthDown: 0, blitzLean: 0 };

/** One call an axis can move: its two groups' fitted shares, the caller's step, and which group was called. */
export interface Choice {
  readonly up: number;
  readonly down: number;
  readonly step: StyleStep;
  readonly called: boolean;
}
export type Choices = Record<TiltedAxisId, Choice[]>;
export const noChoices = (): Choices => ({ passLean: [], fourthDown: [], blitzLean: [] });

const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);
const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const KICKS: ReadonlySet<string> = new Set(["punt", "fieldGoal"]);
const LAST_DOWN = 4;

export interface StyleDesk {
  readonly game: GameData;
  /** Styles on, with the centering to play with. */
  readonly staff: StaffConfig;
  readonly average: CoachPolicies;
  readonly kit: GameKit;
  readonly blitzes: ReadonlySet<string>;
}

export function styleDesk(game: GameData, staff: StaffConfig, centering: StyleCentering | undefined = staff.centering): StyleDesk {
  return { game, staff: { ...withStyles(staff, true), ...(centering === undefined ? {} : { centering }) }, average: averageCoachFor(game), kit: prepareGame(game), blitzes: blitzPresets(game.engine.caller.config) };
}

/** A coach at these steps who writes down every scrimmage call an axis could have moved. */
export function notingCoach(desk: StyleDesk, steps: Steps, into: Choices): CoachPolicies {
  const { game, staff, average, blitzes } = desk;
  const { caller } = game.engine;
  const coach = styledCoach(average, { offense: { style: { passLean: steps.passLean, fourthDown: steps.fourthDown, tempo: 0 } }, defense: { style: { blitzLean: steps.blitzLean } } }, { game, staff });
  return {
    ...coach,
    offenseCall(view, rng, clock) {
      const made = coach.offenseCall(view, rng, clock);
      if (view.phase === "scrimmage") {
        const { leaves } = offenseShares(view, caller, coachMasks({ game }, clock?.clockRunning ?? true));
        const share = (calls: ReadonlySet<string>): number => leaves.reduce((a, l) => (calls.has(l.call) ? a + l.p : a), 0);
        const [passes, runs] = [share(PASSES), share(RUNS)];
        const play = PASSES.has(made.call) || RUNS.has(made.call);
        if (play) into.passLean.push({ up: passes, down: runs, step: steps.passLean, called: PASSES.has(made.call) });
        if (view.down === LAST_DOWN && (play || KICKS.has(made.call))) into.fourthDown.push({ up: passes + runs, down: share(KICKS), step: steps.fourthDown, called: play });
      }
      return made;
    },
    defenseCall(view, rng) {
      const made = coach.defenseCall(view, rng);
      if (view.phase === "scrimmage") {
        const up = defenseShares(view, caller).presets.reduce((a, x) => (blitzes.has(x.call) ? a + x.p : a), 0);
        into.blitzLean.push({ up, down: Math.max(0, 1 - up), step: steps.blitzLean, called: blitzes.has(made) });
      }
      return made;
    },
  };
}

/** The chance of the axis's calls, given one of the two groups is called, once the log odds move by `shift`. */
export function shifted({ up, down }: Pick<Choice, "up" | "down">, shift: number): number {
  const m = up * exp(shift);
  return m / (m + down);
}

export interface Rate {
  readonly n: number;
  /** Mean of the shares the calls were drawn from. */
  readonly expected: number;
  /** How often the call was made. */
  readonly called: number;
}

/** The rate of an axis's calls under a centering. */
export function rateOf(choices: readonly Choice[], axis: TiltedAxisId, staff: StaffConfig): Rate {
  const n = choices.length;
  if (n === 0) throw new RangeError(`no ${axis} calls to rate`);
  return { n, expected: choices.reduce((a, c) => a + shifted(c, styleShift(axis, c.step, staff)), 0) / n, called: choices.filter((c) => c.called).length / n };
}

export type Rates = Readonly<Record<TiltedAxisId, Rate>>;
export const ratesOf = (choices: Choices, staff: StaffConfig): Rates => ({ passLean: rateOf(choices.passLean, "passLean", staff), fourthDown: rateOf(choices.fourthDown, "fourthDown", staff), blitzLean: rateOf(choices.blitzLean, "blitzLean", staff) });

const DECIMALS = 1e4;
const HALVINGS = 40;

/**
 * The centering at which these calls' mean share is `target`, to four decimals. The rate rises with the
 * centering, so it is halved in on between the largest shifts the schema takes, and an answer at
 * either end means styles can't be centered there.
 */
export function fitCentering(choices: readonly Choice[], axis: TiltedAxisId, target: number, staff: StaffConfig): number {
  const { tiltPerStep } = staff.axes[axis];
  const rate = (x: number): number => rateOf(choices, axis, { ...staff, centering: { passLean: 0, fourthDown: 0, blitzLean: 0, ...staff.centering, [axis]: x } }).expected;
  let [low, high] = [-tiltPerStep, tiltPerStep];
  if (rate(low) > target || rate(high) < target) throw new RangeError(`no centering of ${axis} within a step's tilt gives a rate of ${target}`);
  for (let i = 0; i < HALVINGS; i++) {
    const mid = (low + high) / 2;
    if (rate(mid) < target) low = mid;
    else high = mid;
  }
  return Math.round(((low + high) / 2) * DECIMALS) / DECIMALS;
}

/** The calls of `gamesPerLeague` games in each league, every team at its own coordinators' steps, or all at 0. */
export function leagueChoices(desk: StyleDesk, leagueSeeds: readonly number[], firstSeed: number, gamesPerLeague: number, styles: boolean, onGame?: (r: GameRecord) => void): Choices {
  const into = noChoices();
  const { ratings, names } = desk.game.engine;
  for (const [l, leagueSeed] of leagueSeeds.entries()) {
    const { teams } = leagueFromSeed(desk.game, leagueSeed);
    const coaches = new Map(
      teams.map((t) => {
        const { offense, defense } = staffFor(leagueSeed, t.name, { staff: desk.staff, ratings, names });
        return [t.name, notingCoach(desk, styles ? { ...offense.style, ...defense.style } : NEUTRAL, into)] as const;
      }),
    );
    for (let i = 0; i < gamesPerLeague; i++) {
      const seed = firstSeed + l * gamesPerLeague + i;
      const record = playGame(setupGame(teams, leagueSeed, seed, (t) => coaches.get(t.name) as CoachPolicies), desk.kit, Rng.fromSeed(seed));
      onGame?.(record);
    }
  }
  return into;
}

/** One game between a team at these steps, in this seat, and an average coach. */
function against(desk: StyleDesk, league: readonly LeagueTeam[], leagueSeed: number, seed: number, seat: Team, steps: Steps, into: Choices): GameRecord {
  const setup = setupGame(league, leagueSeed, seed, () => desk.average);
  return playGame({ ...setup, [seat]: { ...setup[seat], coach: notingCoach(desk, steps, into) } }, desk.kit, Rng.fromSeed(seed));
}

/** H4: how often a team at one end of an axis makes its calls. */
export function visibleRate(desk: StyleDesk, axis: TiltedAxisId, step: StyleStep, leagueSeed: number, firstSeed: number, games: number): Rate {
  const { teams } = leagueFromSeed(desk.game, leagueSeed);
  const into = noChoices();
  for (let i = 0; i < games; i++) against(desk, teams, leagueSeed, firstSeed + i, seatOf(i), { ...NEUTRAL, [axis]: step }, into);
  return rateOf(into[axis], axis, desk.staff);
}

export type BeliefAxis = "passLean" | "blitzLean";

/** The mean over the calls of the absolute difference in share. */
export function shareError(a: Belief, b: Belief): number {
  if (a.length !== b.length || a.some((x, i) => x.call !== b[i]?.call || x.formation !== b[i]?.formation)) throw new RangeError("the two beliefs are about different calls");
  return a.reduce((sum, x, i) => sum + Math.abs(x.p - (b[i] as (typeof b)[number]).p), 0) / a.length;
}

export interface BeliefErrors {
  /** Per game, the fitted prior's error from the opponent's true shares over his own snaps. */
  readonly prior: Sample;
  /** The same for the end-of-game belief of a coordinator of each Scouting. */
  readonly beliefs: readonly { readonly scouting: number; readonly error: Sample; readonly gain: Sample }[];
}

/** H6: the end-of-game belief about an opponent at this step, against the shares he really drew from. */
export function beliefErrors(desk: StyleDesk, data: RecommendData, axis: BeliefAxis, step: StyleStep, o: { readonly leagueSeed: number; readonly firstSeed: number; readonly games: number; readonly ratings: readonly number[] }): BeliefErrors {
  const { teams } = leagueFromSeed(desk.game, o.leagueSeed);
  const styled: RecommendData = { ...data, staff: desk.staff };
  const side = axis === "passLean" ? "offense" : "defense";
  const opponent: Opponent = side === "offense" ? { side, style: { passLean: step, fourthDown: 0, tempo: 0 } } : { side, style: { blitzLean: step } };
  const prior: number[] = [];
  const beliefs = o.ratings.map((): number[] => []);
  for (let i = 0; i < o.games; i++) {
    const seat = seatOf(i);
    const record = against(desk, teams, o.leagueSeed, o.firstSeed + i, seat, { ...NEUTRAL, [axis]: step }, noChoices());
    const seen = snapsOf(observedPlays(record.events, desk.game.engine.rules), seat, side);
    const snaps = seen.filter((s) => (side === "offense" ? PASSES.has(s.offense) || RUNS.has(s.offense) : s.defense !== null));
    if (snaps.length === 0) throw new RangeError(`seed ${o.firstSeed + i}: the opponent called nothing`);
    const errors = snaps.map(({ situation }) => {
      const [truth, fitted] = opponent.side === "offense"
        ? [offensePrior(situation, styled, { style: opponent.style, strength: 1 }), offensePrior(situation, styled)]
        : [defensePrior(situation, styled, { style: opponent.style, strength: 1 }), defensePrior(situation, styled)];
      return { prior: shareError(fitted, truth), beliefs: o.ratings.map((r) => shareError(believe(situation, opponent, seen, r, styled).belief, truth)) };
    });
    const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    prior.push(mean(errors.map((e) => e.prior)));
    beliefs.forEach((b, r) => b.push(mean(errors.map((e) => e.beliefs[r] as number))));
  }
  return { prior: sample(prior), beliefs: beliefs.map((b, r) => ({ scouting: o.ratings[r] as number, error: sample(b), gain: sample(b.map((x, i) => (prior[i] as number) - x)) })) };
}

/** H3: the calibration's own in-sample games with styles on, measured the way the calibration measures them (scripts/game/metrics.ts runLeagues). */
export function styledLeagues(desk: StyleDesk, o: { readonly runSeed: number; readonly leagues: number; readonly gamesPerLeague: number }, progress?: (games: number) => void): { readonly all: Metrics; readonly byLeague: Metrics[] } {
  const all: Metrics = new Map();
  const { ratings, names } = desk.game.engine;
  const seeds = runSeeds(o.runSeed, o.leagues, o.gamesPerLeague);
  let games = 0;
  const byLeague = seeds.leagueSeeds.map((leagueSeed, l) => {
    const { teams } = leagueFromSeed(desk.game, leagueSeed);
    const coaches = new Map(teams.map((t) => [t.name, styledCoach(desk.average, staffFor(leagueSeed, t.name, { staff: desk.staff, ratings, names }), desk)] as const));
    const mine: Metrics = new Map();
    for (const seed of seeds.games(desk.game, l)) {
      const record = playGame(setupGame(teams, leagueSeed, seed, (t) => coaches.get(t.name) as CoachPolicies, "regularSeason"), desk.kit, Rng.fromSeed(seed));
      const box = boxScore(record, desk.game.engine.rules);
      addGame(all, box);
      addGame(mine, box);
      addDiagnostics(all, record);
      progress?.(++games);
    }
    return mine;
  });
  return { all, byLeague };
}
