// E4 and E5's working, done apart from the recommender (docs/specs/m3-recommendations.md, "Value of a
// call" and "Decisions"). It reads the raw data tables and writes the spec's formulas again for
// league-average players with standouts off, where every rating effect is 1. Nothing here comes from
// src/recommend, src/engine or src/game: only the data's own readers are borrowed from src/caller
// (situation bins, menu availability, and the fitted shares, which the Python golden file pins).
//
//   decision score = 0.5 ln(share / top share) + 8 x timeScale(time5) x expected points
//   play score     = 1.0 ln(share / top share) + 8 x timeScale(time5) x (value - E0)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO } from "../../../../scripts/game/data";
import type { CallerData, Situation } from "../../../shared/src/types";
import { indexCatalog } from "../../src/caller/availability";
import { binSituation } from "../../src/caller/bins";
import { defenseShares } from "../../src/caller/defense";
import { formationShares, offenseShares } from "../../src/caller/offense";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const read = (path: string): Json => JSON.parse(readFileSync(join(REPO, path), "utf8")) as Json;

const EP = read("data/game/ep.json");
const GAME = read("data/game/config.json");
const RULES = read("data/rules/nfl-2026.json");
const ENGINE = read("data/engine/config.json");
const SCRIMMAGE = read("data/engine/baseline.scrimmage.json");
const SPECIAL = read("data/engine/baseline.special.json");
const MATCHUP = read("data/engine/matchup.centered.json");
const PERSONNEL = read("data/engine/personnel.json");
const CALLER = read("data/caller/config.json");
const OFFENSE = read("data/caller/offense.table.json");
const CONFIG = read("data/recommend/config.json");

const TD = 2;
const INT = 4;
const FUM_LOST = 8;
const DEF_TD = 16;
const REGAINED = 64;
const P_KICKERS = 1;
const P_DEF_TD = 2;
const P_SAFETY = 4;
const B_KICKERS = 1;
const B_DEF_TD = 2;

export type DecisionKey = "go" | "punt" | "fieldGoal" | "extraPoint" | "goForTwo";

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const XP_MAKE = (SPECIAL.extraPoints.weights[SPECIAL.extraPoints.classes.indexOf("good")] as number) / sum(SPECIAL.extraPoints.weights);
const EXTRA_POINT = XP_MAKE * (RULES.scoring.tryKick as number);
const TOUCHDOWN = (RULES.scoring.touchdown as number) + EXTRA_POINT;
const SAFETY = RULES.scoring.safety as number;
const END_ZONE = RULES.field.endZoneYards as number;

// ---------------------------------------------------------------- expected points of the next snap

/** A dimension of data/game/config.json: the value itself, or the first bucket whose conditions hold. */
function epLabel(name: string, view: Readonly<Record<string, number>>): string {
  const dim = GAME.dimensions[name];
  if (dim.exact !== undefined) return String(view[dim.exact]);
  const bucket = dim.buckets.find((b: Json) => b.if.every((c: Json) => (c.min === undefined || view[c.field]! >= c.min) && (c.max === undefined || view[c.field]! <= c.max)));
  return bucket.label as string;
}

export function expectedPoints(down: number, distance: number, yardLine100: number): number {
  for (const [i, level] of (EP.levels as { dims: string[] }[]).entries()) {
    const cell = EP.cells[i][level.dims.map((d) => epLabel(d, { down, distance, yardLine100 })).join("|")] as number[] | undefined;
    if (cell !== undefined) return cell[0]! / (EP.scale as number);
  }
  throw new Error(`no expected points for ${down} and ${distance} at ${yardLine100}`);
}

// ---------------------------------------------------------------- where a play leaves the ball
// Spots are yards from the kicking or snapping team's own goal line, as the offense sees the field.

const clamp = (x: number): number => Math.min(99, Math.max(1, x));
/** They get a 1st down with the ball at `spot` (our frame): that many yards from our... their yards to goal. */
const theirs = (spot: number): number => -expectedPoints(1, Math.min(10, spot), spot);
const ours = (spot: number): number => expectedPoints(1, Math.min(10, 100 - spot), 100 - spot);

/** A scrimmage snap on 4th down, or a kick that never crossed the line, that the offense keeps at `spot`. */
function heldByOffense(spot: number, lineToGain: number): number {
  if (spot >= 100) return TOUCHDOWN;
  if (spot <= 0) return -SAFETY;
  return spot >= lineToGain ? ours(spot) : theirs(spot);
}

interface Tuple {
  readonly y: number;
  readonly flags: number;
  readonly ty: number;
  readonly ry: number;
}

/** What one pooled run or pass leaves on 4th down. */
function scrimmageValue(cls: string, t: Tuple, los: number, toGo: number, sameBand: boolean): number {
  const line = los + toGo;
  if (cls === "inc") return theirs(los);
  if ((t.flags & (INT | FUM_LOST)) !== 0) {
    const lostAt = los + t.ty;
    const spot = lostAt - t.ry;
    if ((t.flags & DEF_TD) !== 0) return -TOUCHDOWN;
    if ((t.flags & INT) !== 0 && lostAt >= 100 && spot >= 100) return theirs(100 - (RULES.touchback.scrimmageSpot as number));
    return theirs(clamp(spot));
  }
  let spot = los + t.y;
  if (sameBand && (t.flags & TD) !== 0) spot = 100 + 1;
  if (spot > 0 && spot < 100 && (t.flags & REGAINED) !== 0) return ours(spot);
  return heldByOffense(spot, line);
}

/** What one pooled two-point play leaves. */
function tryPlayValue(cls: string, t: Tuple, los: number): number {
  if (cls === "inc") return 0;
  if ((t.flags & (INT | FUM_LOST)) !== 0) return (t.flags & DEF_TD) !== 0 ? -(RULES.scoring.tryTouchdown as number) : 0;
  return (t.flags & TD) !== 0 || los + t.y >= 100 ? (RULES.scoring.tryTouchdown as number) : 0;
}

// ---------------------------------------------------------------- the engine's class shares and pools

function firstCell<T>(levels: readonly { dims: string[] }[], maps: readonly Record<string, T>[], labels: Record<string, string | null>): { value: T; level: number } {
  for (const [level, { dims }] of levels.entries()) {
    const parts = dims.map((d) => labels[d]);
    if (parts.some((p) => p === undefined || p === null)) continue;
    const value = maps[level]![parts.join("|")];
    if (value !== undefined) return { value, level };
  }
  throw new Error(`no cell for ${JSON.stringify(labels)}`);
}

const DIMS = { ...CALLER.dimensions, ...ENGINE.dimensions };
/** The caller's own dims come with the rule set's play clock, which the game's loaded copy carries. */
const engineLabels = (caller: CallerData, s: Situation): Record<string, string | null> => ({ ...binSituation(s, { ...DIMS, ...caller.config.dimensions, ...ENGINE.dimensions }) });
const familyOf = (play: string): string => Object.entries(SCRIMMAGE.families as Record<string, Json>).find(([, f]) => (f.leaves as string[]).includes(play))![0];

function poolMean(pool: readonly number[], value: (t: Tuple) => number): number {
  let total = 0;
  let weight = 0;
  for (let i = 0; i < pool.length; i += 5) {
    const w = pool[i + 4]!;
    total += w * value({ y: pool[i]!, flags: pool[i + 1]!, ty: pool[i + 2]!, ry: pool[i + 3]! });
    weight += w;
  }
  return total / weight;
}

/** E0 (baseline class shares) and the value against the fitted defense, for one play and formation. */
function playValue(caller: CallerData, s: Situation, play: string, formation: string): { e0: number; value: number } {
  const family = familyOf(play);
  const classes = SCRIMMAGE.families[family].classes as string[];
  const labels = engineLabels(caller, s);
  const onTry = s.phase === "try";
  const two = SCRIMMAGE.twoPoint[play];
  const weights = onTry ? (two.weights as number[]) : firstCell<number[]>(SCRIMMAGE.levels, SCRIMMAGE.cells, { ...labels, leaf: play, formation, family }).value.slice(0, classes.length);
  const base = weights.map((w) => w / sum(weights));
  const los = 100 - s.yardLine100;
  const v = classes.map((cls, k) => {
    if (base[k] === 0) return 0;
    if (onTry) return poolMean(two.pools[cls] as number[], (t) => tryPlayValue(cls, t, los));
    const { value: pool, level } = firstCell<number[]>(SCRIMMAGE.poolLevels, SCRIMMAGE.pools, { ...labels, leaf: play, class: cls, family });
    const sameBand = level === 0 || (level === 1 && s.yardLine100 <= 10);
    return poolMean(pool, (t) => scrimmageValue(cls, t, los, s.yardsToGo, sameBand));
  });
  const dot = (p: readonly number[]): number => p.reduce((a, x, k) => a + x * v[k]!, 0);
  let value = 0;
  let believed = 0;
  for (const { call: preset, p } of defenseShares(s, caller).presets) {
    if (p === 0) continue;
    const pkg = PERSONNEL.presetPackage[preset] as string;
    const w = base.map((b, k) => b * (MATCHUP.matchup[play][preset][k] as number) * (MATCHUP.formation[play][formation][pkg][k] as number));
    value += p * dot(w.map((x) => x / sum(w)));
    believed += p;
  }
  return { e0: dot(base), value: value / believed };
}

const timeScale = (caller: CallerData, s: Situation): number => CONFIG.timeScale[binSituation({ ...s, phase: "scrimmage" }, { time5: caller.config.dimensions["time5"]! })["time5"]!] as number;

export interface TopPlay {
  readonly play: string;
  readonly formation: string;
  /** The score of the best play and of the next best, to show the pick is not a tie. */
  readonly score: number;
  readonly next: number;
  readonly value: number;
}

const PLAYS = ["insideRun", "outsideRun", "qbSneak", "shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"];

/** The first play on the list: every fitted run or pass common enough here, scored by the play formula. */
export function topPlay(caller: CallerData, s: Situation): TopPlay {
  const onTry = s.phase === "try";
  const noChart = { ...caller, config: { ...caller.config } };
  delete noChart.config.tryChart;
  const leaves = offenseShares(s, onTry ? noChart : caller).leaves.filter((l) => PLAYS.includes(l.twoPointPlay ?? l.call));
  const total = sum(leaves.map((l) => l.p));
  if (total === 0) throw new Error("the fixture needs a situation where coaches run or pass at all");
  const formations = caller.offense.factors["oFormation"]!.targets;
  const book = leaves.flatMap((l) => {
    const play = l.twoPointPlay ?? l.call;
    const f = formationShares(s, play, caller);
    return formations.map((formation, i) => ({ play, formation, share: (l.p / total) * (f.weights[i]! / f.total) }));
  });
  const candidates = book.filter((c) => c.share >= (CONFIG.minShare as number)).map((c) => ({ ...c, ...playValue(caller, s, c.play, c.formation) }));
  const top = Math.max(...candidates.map((c) => c.share));
  const scale = timeScale(caller, s);
  const ranked = candidates.map((c) => ({ ...c, score: Math.log(c.share / top) + 8 * scale * (c.value - c.e0) })).sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  return { play: first!.play, formation: first!.formation, score: first!.score, next: second?.score ?? -Infinity, value: first!.value };
}

// ---------------------------------------------------------------- the fitted share of each decision

const cellWeights = (caller: CallerData, s: Situation, name: string, mask?: boolean[]): number[] => {
  const table = OFFENSE.factors[name];
  const labels = engineLabels(caller, s);
  for (const [i, level] of (table.levels as { dims: string[]; tag?: string }[]).entries()) {
    const parts = level.dims.map((d) => labels[d]);
    if (parts.some((p) => p === undefined || p === null)) continue;
    const cell = table.cells[i][[...(level.tag === undefined ? [] : [level.tag]), ...parts].join("|")] as number[] | undefined;
    if (cell === undefined) continue;
    const w = cell.map((x, j) => (mask?.[j] === false ? 0 : x));
    if (sum(w) > 0) return w.map((x) => x / sum(w));
  }
  throw new Error(`no ${name} cell`);
};

/** Whether the engine can make a field goal from here: the make chance is 0 past `maxDistance`. */
export function fieldGoalDistance(yardLine100: number): number {
  return 100 - Math.max(1, 100 - yardLine100 - (SPECIAL.fieldGoals.kickDepth as number)) + END_ZONE;
}
export const MAX_FIELD_GOAL = SPECIAL.fieldGoals.maxDistance as number;

/** o4Top and o4Kick with the average coach's masks, on 4th down with the clock stopped. */
function fourthShares(caller: CallerData, s: Situation): Record<"go" | "punt" | "fieldGoal", number> {
  const targets = OFFENSE.factors.o4Top.targets as string[];
  const menu = indexCatalog(caller.catalog);
  const [run, pass, kick, spike, kneel] = cellWeights(caller, s, "o4Top", targets.map((t) => menu.isAvailable(t, s))) as [number, number, number, number, number];
  const [punt, fg] = cellWeights(caller, s, "o4Kick") as [number, number];
  const masks = GAME.clockRules.callerMasks;
  const noKneel =
    masks.earlyKneel.quarters.includes(s.quarter) ||
    (s.quarter === masks.earlyKneel.halfEndQuarter && s.secondsLeftInHalf > masks.earlyKneel.secondsAbove) ||
    (s.quarter >= masks.lateKneel.quarterMin &&
      masks.lateKneel.states.some(
        (m: Json) =>
          (m.scoreMin === undefined || s.scoreDiff >= m.scoreMin) &&
          (m.scoreMax === undefined || s.scoreDiff <= m.scoreMax) &&
          (m.secondsAbove === undefined || s.secondsLeftInGame > m.secondsAbove) &&
          (m.yardLine100Above === undefined || s.yardLine100 > m.yardLine100Above),
      ));
  const lost = (fieldGoalDistance(s.yardLine100) > MAX_FIELD_GOAL ? kick * fg : 0) + spike + (noKneel ? kneel : 0); // the clock is stopped, so no spike
  const rest = 1 - lost;
  return { go: (run + pass) / rest, punt: (kick * punt) / rest, fieldGoal: fieldGoalDistance(s.yardLine100) > MAX_FIELD_GOAL ? 0 : (kick * fg) / rest };
}

// ---------------------------------------------------------------- punt and field goal

function puntValue(caller: CallerData, s: Situation): number {
  const P = SPECIAL.punts;
  const labels = engineLabels(caller, s);
  const los = 100 - s.yardLine100;
  const behind = ENGINE.punts.blockedEndBehindLine as number;
  const touchback = theirs(100 - (RULES.punt.touchbackSpot as number));
  const caught = (land: number): number => (land >= 100 ? touchback : theirs(clamp(land)));
  const weights = firstCell<number[]>(P.levels, P.cells, labels).value.slice(0, P.classes.length);
  return (P.classes as string[]).reduce((total, cls, k) => {
    if (weights[k] === 0) return total;
    const pool = firstCell<number[]>(P.poolLevels, P.pools, { ...labels, class: cls }).value;
    let value = 0;
    let n = 0;
    for (let i = 0; i < pool.length; i += 4) {
      const [gross, ret, flags, w] = [pool[i]!, pool[i + 1]!, pool[i + 2]!, pool[i + 3]!];
      const land = los + gross;
      let x: number;
      if (cls === "blocked") {
        if ((flags & P_SAFETY) !== 0) x = -SAFETY;
        else if ((flags & P_KICKERS) !== 0) x = heldByOffense(Math.max(los - behind, -1), los + s.yardsToGo);
        else if ((flags & P_DEF_TD) !== 0) x = -TOUCHDOWN;
        else x = theirs(clamp(los - behind - ret));
      } else if (cls === "touchback") x = touchback;
      else if (cls === "muffed") x = (flags & P_KICKERS) !== 0 ? ours(clamp(land)) : theirs(clamp(land - ret));
      else if (cls === "returnTD") x = -TOUCHDOWN;
      else if (cls.startsWith("returned")) x = theirs(clamp(land - ret));
      else x = caught(land);
      value += w * x;
      n += w;
    }
    return total + (weights[k]! / sum(weights)) * (value / n);
  }, 0);
}

function fieldGoalValue(s: Situation): number {
  const F = SPECIAL.fieldGoals;
  const los = 100 - s.yardLine100;
  const kickSpot = Math.max(1, los - (F.kickDepth as number));
  const distance = 100 - kickSpot + END_ZONE;
  const make = distance > F.maxDistance ? 0 : (F.makePer10000[Math.max(F.minDistance as number, distance) - F.minDistance] as number) / 10000;
  const band = (F.bands as Json[]).findIndex((b) => distance >= b.min && distance <= b.max);
  const block = (F.blockPer10000[band < 0 ? F.bands.length - 1 : band] as number) / 10000;
  const good = RULES.scoring.fieldGoal as number;
  const miss = theirs(100 - Math.max(100 - kickSpot, RULES.fieldGoal.missedMinimumSpot as number));
  const behind = ENGINE.fieldGoals.blockedEndBehindLine as number;
  const pool = F.blockedPool.tuples as number[];
  let blocked = 0;
  let n = 0;
  for (let i = 0; i < pool.length; i += 3) {
    const [ret, flags, w] = [pool[i]!, pool[i + 1]!, pool[i + 2]!];
    const x = (flags & B_KICKERS) !== 0 ? heldByOffense(Math.max(1, los - behind), los + s.yardsToGo) : (flags & B_DEF_TD) !== 0 ? -TOUCHDOWN : theirs(clamp(los - behind - ret));
    blocked += w * x;
    n += w;
  }
  return (1 - block) * make * good + (1 - block) * (1 - make) * miss + block * (blocked / n);
}

// ---------------------------------------------------------------- the list

export interface Worked {
  readonly id: DecisionKey;
  readonly share: number;
  readonly points: number;
  readonly score: number;
}

export interface Working {
  /** Best first, by the formula (the late chart is applied by the test). */
  readonly options: readonly Worked[];
  readonly top: TopPlay;
  /** The late try chart's cell and choice for this try, or null. */
  readonly chart: { readonly cell: string; readonly choice: DecisionKey } | null;
}

function scored(caller: CallerData, s: Situation, raw: readonly Omit<Worked, "score">[], forced: DecisionKey | null): Worked[] {
  const book = raw.reduce((a, o) => (o.share > a.share ? o : a));
  const kept = raw.filter((o) => o.share >= CONFIG.minShare || o === book || o.id === forced);
  const floored = kept.map((o) => Math.max(o.share, CONFIG.minShare as number));
  const top = Math.max(...floored);
  return kept
    .map((o, i) => ({ ...o, score: 0.5 * Math.log(floored[i]! / top) + 8 * timeScale(caller, s) * o.points }))
    .sort((a, b) => b.score - a.score);
}

/** A 4th down's list at game management 99, average players, no standouts, nothing observed. */
export function workFourth(caller: CallerData, s: Situation): Working {
  const share = fourthShares(caller, s);
  const top = topPlay(caller, s);
  const raw: Omit<Worked, "score">[] = [];
  if (share.go > 0) raw.push({ id: "go", share: share.go, points: top.value });
  if (share.punt > 0 && indexCatalog(caller.catalog).isAvailable("punt", s)) raw.push({ id: "punt", share: share.punt, points: puntValue(caller, s) });
  if (share.fieldGoal > 0 && indexCatalog(caller.catalog).isAvailable("fieldGoal", s)) raw.push({ id: "fieldGoal", share: share.fieldGoal, points: fieldGoalValue(s) });
  return { options: scored(caller, s, raw, null), top, chart: null };
}

/** A try's list the same way. */
export function workTry(caller: CallerData, s: Situation): Working {
  const top = topPlay(caller, s);
  const table = OFFENSE.factors.oTry.targets as string[];
  const fitted = cellWeights(caller, s, "oTry");
  const share = (id: string): number => fitted[table.indexOf(id)]!;
  const chartBins = binSituation(s, caller.config.dimensions);
  const window = chartBins[CALLER.tryChart.window as string];
  const score = chartBins[CALLER.tryChart.score as string];
  const cell = window !== null && window !== undefined && score !== null && score !== undefined ? `${window}|${score}` : null;
  const choice = cell === null ? undefined : (CALLER.tryChart.cells[cell] as DecisionKey | undefined);
  const chart = choice === undefined ? null : { cell: cell!, choice };
  const raw: Omit<Worked, "score">[] = [
    { id: "extraPoint", share: share("extraPoint"), points: EXTRA_POINT },
    { id: "goForTwo", share: share("goForTwo"), points: top.value },
  ];
  return { options: scored(caller, s, raw, chart?.choice ?? null), top, chart };
}
