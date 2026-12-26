// What a call is worth in expected points (M3 recommendations, milestone B; mixed). The class odds
// are the engine's (odds.ts). A class is worth the mean of what the real plays in the pool the engine
// would draw from leave the offense: points scored on the play plus the fitted expected points of the
// next snap, negative when the other team has the ball. A touchdown adds the baseline extra point make
// share. The kickoff after a score, fouls and the clock are left out (designed convention).
//
// tuplePlay mirrors engine/resolve.ts physicalScrimmage, which is not exported. What each play leaves
// is the state machine's own resolveRaw and the loop's own stateValue. Test B2 holds the whole to the
// engine's draws (test/recommend/value-parity.heavy.test.ts).

import type { BallEnd, GameData, PlayResult, RuleSet, ScrimmagePlay, Situation, TwoPointPlay } from "../../../shared/src/types";
import type { BinLabels } from "../caller/bins";
import { fail } from "../engine/errors";
import { backoff } from "../engine/tables";
import { FIELD_LENGTH, flip } from "../game/frame";
import { resolveRaw } from "../game/resolve";
import type { GameState, Team } from "../game/types";
import { stateValue } from "../loop/coach";
import { availablePool, canField, cardLookup, lineup, type Matchup } from "./lineups";
import type { CardLookup } from "../engine/standouts";
import type { Field } from "../engine/effects";
import { baseOdds, labelsFor, oddsKit, oddsWith, playerFactors, type BaseOdds, type OddsKit, type PlayerFactors, type ScrimmageCall } from "./odds";

// Outcome tuple flags, as in engine/resolve.ts (pipeline/engine/classes.py).
const TD = 2;
const INT = 4;
const FUM_LOST = 8;
const DEF_TD = 16;
const REGAINED = 64;
const IN_OWN_END_ZONE = -1;
const IN_OPP_END_ZONE = FIELD_LENGTH + 1;
/** Inside this many yards of the goal the second pool level is a spot's own band too. */
const FINE_BAND_YARDS = 10;

const OFFENSE: Team = "home";
const DEFENSE: Team = "away";

/** The game data the values read: the engine's tables, the fitted expected points and their bins. Use the data the game is played with (its kit's). */
export type ValueData = Pick<GameData, "engine" | "tables" | "config">;

export interface ValueKit {
  readonly data: ValueData;
  readonly odds: OddsKit;
  /** Points a touchdown's extra point adds: the baseline make share times its points. */
  readonly extraPoint: number;
}

export function valueKit(data: ValueData, options: { readonly standouts: boolean }): ValueKit {
  const xp = data.engine.special.extraPoints;
  const good = xp.weights[xp.classes.indexOf("good")] ?? fail("noCell", "no extra point make share");
  const make = good / xp.weights.reduce((a, b) => a + b, 0);
  return { data, odds: oddsKit(data.engine, options), extraPoint: make * data.engine.rules.scoring.tryKick };
}

/** A state with this snap's down, distance and spot, level at 0 to 0, for the state machine's rules. */
export function snapState(s: Situation, rules: RuleSet): GameState {
  const onTry = s.phase === "try";
  const none = { home: 0, away: 0 };
  return {
    rules: { id: rules.id, hash: "" },
    seed: 0,
    gameType: "regularSeason",
    period: 1,
    clock: rules.game.periodSeconds,
    clockRunning: false,
    playClock: 0,
    phase: s.phase,
    possession: OFFENSE,
    spot: flip(s.yardLine100),
    down: onTry ? 0 : s.down,
    distance: onTry ? 0 : s.yardsToGo,
    goalToGo: !onTry && s.yardsToGo >= s.yardLine100,
    trySpots: onTry ? { kick: flip(rules.try.kickSpot), twoPoint: flip(rules.try.twoPointSpot) } : null,
    safetyKick: false,
    score: none,
    timeouts: { home: s.offenseTimeouts, away: s.defenseTimeouts },
    timeoutsThisDeadBall: none,
    twoMinuteWarningDone: false,
    untimedDown: false,
    toss: { winner: OFFENSE, choice: "receive", secondHalfReceiver: DEFENSE },
    overtime: null,
    playCount: 0,
    result: null,
  };
}

type SnapPlay = ScrimmagePlay | TwoPointPlay;

/** The play one pooled tuple becomes from `los`, without its seconds and fouls. */
function tuplePlay(family: string, cls: string, y: number, flags: number, ty: number, ry: number, los: number, sameBand: boolean, onTry: boolean): SnapPlay {
  let end: BallEnd;
  let turnover = false;
  if (cls === "inc") end = { spot: los, possession: "offense" };
  else if ((flags & (INT | FUM_LOST)) !== 0) {
    turnover = true;
    const lostAt = los + ty;
    const spot = lostAt - ry;
    if ((flags & DEF_TD) !== 0) end = { spot: IN_OWN_END_ZONE, possession: "defense" };
    else if ((flags & INT) !== 0 && lostAt >= FIELD_LENGTH && spot >= FIELD_LENGTH) end = { spot: IN_OPP_END_ZONE, possession: "defense" };
    else end = { spot: Math.min(FIELD_LENGTH - 1, Math.max(1, spot)), possession: "defense" };
  } else {
    let spot = los + y;
    if ((sameBand && (flags & TD) !== 0) || spot >= FIELD_LENGTH) spot = IN_OPP_END_ZONE;
    else if (spot <= 0) spot = IN_OWN_END_ZONE;
    end = { spot, possession: "offense" };
  }
  const incomplete = cls === "inc" ? { incomplete: true } : {};
  if (onTry) return { kind: "twoPoint", seconds: 0, end, ...incomplete };
  return {
    kind: family === "run" ? "run" : "pass",
    seconds: 0,
    end,
    ...incomplete,
    ...(turnover ? { turnover: (flags & INT) !== 0 ? ("interception" as const) : ("fumble" as const) } : {}),
    ...(!turnover && (flags & REGAINED) !== 0 ? { defensePossessedDuringPlay: true } : {}),
  };
}

/** What a play leaves the offense, in expected points. */
export function leaves(kit: ValueKit, s: GameState, play: PlayResult): number {
  const { engine, tables, config } = kit.data;
  const { d } = resolveRaw(s, engine.rules, play);
  const v = stateValue(d, OFFENSE, tables, config.dimensions);
  if (d.phase !== "try") return v;
  return v + (d.possession === OFFENSE ? kit.extraPoint : -kit.extraPoint);
}

const KINDS = ["run", "pass", "twoPoint"];
const TURNOVERS = [undefined, "interception", "fumble"];

/**
 * What the plays of one snap leave, each worked out once. A pool holds hundreds of plays and most of
 * them end the same way, so the key is every field tuplePlay sets.
 */
function leavesOnce(kit: ValueKit, state: GameState): (play: SnapPlay) => number {
  const kept = new Map<number, number>();
  return (play) => {
    const lost = play.kind === "twoPoint" ? undefined : play.turnover;
    const regained = play.kind !== "twoPoint" && play.defensePossessedDuringPlay === true;
    const flags = (play.end.possession === "offense" ? 1 : 0) + (play.incomplete === true ? 2 : 0) + (regained ? 4 : 0);
    const key = (((play.end.spot + 1) * TURNOVERS.length + TURNOVERS.indexOf(lost)) * KINDS.length + KINDS.indexOf(play.kind)) * 8 + flags;
    let v = kept.get(key);
    if (v === undefined) {
      v = leaves(kit, state, play);
      kept.set(key, v);
    }
    return v;
  };
}

/** V(class | play, situation): the pool's weighted mean. A class that never happens on this try is worth 0. */
function classValues(kit: ValueKit, play: string, { family, classes }: Pick<BaseOdds, "family" | "classes">, situation: Situation, labels: BinLabels, state: GameState, left: (play: SnapPlay) => number): number[] {
  const s = kit.data.engine.scrimmage;
  const onTry = situation.phase === "try";
  const stride = s.poolFields.length + 1;
  return classes.map((cls, k) => {
    let pool: readonly number[];
    let sameBand = true;
    if (onTry) {
      const t = s.twoPoint[play] ?? fail("noCell", `no two-point table for ${play}`);
      if (t.weights[k] === 0) return 0;
      pool = t.pools[cls] ?? fail("noCell", `no pool for ${play} ${cls} on a try`);
    } else {
      const found = backoff(s.poolLevels, s.pools, labels, { leaf: play, class: cls, family }, `pool ${play} ${cls}`);
      pool = found.value;
      sameBand = found.level === 0 || (found.level === 1 && situation.yardLine100 <= FINE_BAND_YARDS);
    }
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < pool.length; i += stride) {
      const w = pool[i + stride - 1] as number;
      sum += w * left(tuplePlay(family, cls, pool[i] as number, pool[i + 1] as number, pool[i + 2] as number, pool[i + 3] as number, state.spot, sameBand, onTry));
      weight += w;
    }
    return sum / weight;
  });
}

/** The values of calls at one snap. Everything is worked out once and kept, so one valuer serves a whole recommendation. */
export interface Valuer {
  readonly situation: Situation;
  readonly kit: ValueKit;
  /** V(class | play, situation), in the family's class order. */
  classValues(call: ScrimmageCall): readonly number[];
  /** E0: the call's value on the baseline class shares alone. */
  baseline(call: ScrimmageCall): number;
  /** The expected value of calls against calls for one pair of teams, or for league-average players. */
  against(teams: Matchup | null): ExpectedValue;
}

export interface ExpectedValue {
  /** Whether the offense has the players for the formation and the defense for the preset's package. */
  canField(formation: string | null, preset: string | null): boolean;
  /** The offense's expected points when this call meets this preset. Throws when a unit can't be fielded. */
  value(call: ScrimmageCall, preset: string): number;
  /** The class probabilities behind that value. */
  odds(call: ScrimmageCall, preset: string): readonly number[];
  /** The players both calls put on the field and what they do to the class shares. Null for league-average players. */
  players(call: ScrimmageCall, preset: string): OnField | null;
}

export interface OnField {
  readonly offense: Field;
  readonly defense: Field;
  readonly card: CardLookup;
  readonly factors: PlayerFactors;
}

function memo<T>(make: (key: string) => T): (key: string) => T {
  const kept = new Map<string, T>();
  return (key) => {
    let v = kept.get(key);
    if (v === undefined) {
      v = make(key);
      kept.set(key, v);
    }
    return v;
  };
}

export function createValuer(kit: ValueKit, situation: Situation): Valuer {
  const { personnel } = kit.data.engine;
  const labels = labelsFor(kit.odds, situation);
  const keyOf = (c: ScrimmageCall): string => `${c.play}|${c.formation}`;
  const callOf = (key: string): ScrimmageCall => {
    const [play, formation] = key.split("|") as [string, string];
    return { play, formation };
  };
  const base = memo((key) => baseOdds(kit.odds, callOf(key), situation, labels));
  const families = kit.data.engine.scrimmage.families;
  const state = snapState(situation, kit.data.engine.rules);
  const left = leavesOnce(kit, state);
  const values = memo((play) => {
    const family = kit.odds.familyOf[play] ?? fail("badCall", `${play} is not a run or pass`);
    return classValues(kit, play, { family, classes: families[family]?.classes ?? [] }, situation, labels, state, left);
  });
  const dot = (xs: readonly number[], vs: readonly number[]): number => xs.reduce((a, x, k) => a + x * (vs[k] as number), 0);
  const formationSlots = (f: string) => personnel.offense[f] ?? fail("badCall", `unknown formation ${f}`);
  const packageSlots = (pkg: string) => personnel.packages[pkg] ?? fail("badDefenseCall", `unknown package ${pkg}`);
  const pkgOf = (preset: string): string => personnel.presetPackage[preset] ?? fail("badDefenseCall", `unknown preset ${preset}`);

  const against = (teams: Matchup | null): ExpectedValue => {
    const offense = teams === null ? null : availablePool(teams.offense);
    const defense = teams === null ? null : availablePool(teams.defense);
    const card = teams === null ? null : cardLookup(teams);
    const field = (pool: NonNullable<typeof offense>, slots: ReturnType<typeof formationSlots>, what: string) => {
      const l = lineup(pool, slots, what);
      return l.ok ? l.field : fail("badPlayers", `${l.code}: ${pool.name} can't field ${what}`);
    };
    const offenseUnit = memo((f) => field(offense as NonNullable<typeof offense>, formationSlots(f), f));
    // Every preset of a package puts the same players on the field, so their factors are worked out once.
    const defenseUnit = memo((pkg) => field(defense as NonNullable<typeof defense>, packageSlots(pkg), pkg));
    const units = memo((key): OnField => {
      const [play, formation, pkg] = key.split("|") as [string, string, string];
      const on = { offense: offenseUnit(formation), defense: defenseUnit(pkg), card: card as CardLookup };
      return { ...on, factors: playerFactors(kit.odds, play, base(keyOf({ play, formation })), situation, on) };
    });
    const players = (call: ScrimmageCall, preset: string): OnField | null => (card === null ? null : units(`${keyOf(call)}|${pkgOf(preset)}`));
    const odds = memo((key) => {
      const [play, formation, preset] = key.split("|") as [string, string, string];
      const call = { play, formation };
      return oddsWith(kit.odds, call, preset, base(keyOf(call)), players(call, preset)?.factors ?? null);
    });
    const value = memo((key) => dot(odds(key), values(key.split("|")[0] as string)));
    const offenseCan = memo((f) => offense === null || canField(offense, formationSlots(f)));
    const defenseCan = memo((pkg) => defense === null || canField(defense, packageSlots(pkg)));
    return {
      canField: (f, p) => (f === null || offenseCan(f)) && (p === null || defenseCan(pkgOf(p))),
      value: (call, preset) => value(`${keyOf(call)}|${preset}`),
      odds: (call, preset) => odds(`${keyOf(call)}|${preset}`),
      players,
    };
  };
  return { situation, kit, classValues: (c) => values(c.play), baseline: (c) => dot(base(keyOf(c)).base, values(c.play)), against };
}
