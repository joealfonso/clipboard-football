// Live play spike, milestone 4: the arithmetic of the ratings and calls checks (spec, Ratings and
// calls checks, K1 to K8; criterion 4.1): the rating swaps, paired differences with 95% intervals,
// the yard classes and where a change in the mean comes from, the box count gap, and each check's
// verdict. It runs no plays; scripts/live/ratings.ts does. Measurement only: nothing in the sim reads this file.

import type { Player, TeamPool } from "../../../shared/src/engine";
import { sqrtN } from "./math";
import { bothReadings, type Verdict } from "./verdict";

/** One rating (a base rating or a position skill) set for every player at some positions. */
export interface RatingSwap {
  readonly positions: readonly string[];
  readonly rating: string;
}

/** The team with each swapped rating set to `value`; a player without the rating is left as he is. */
export function swapRatings(pool: TeamPool, swaps: readonly RatingSwap[], value: number): TeamPool {
  const set = (p: Player): Player => {
    let out = p;
    for (const s of swaps) {
      if (!s.positions.includes(p.position)) continue;
      if (s.rating in p.ratings) out = { ...out, ratings: { ...out.ratings, [s.rating]: value } };
      else if (s.rating in p.skills) out = { ...out, skills: { ...out.skills, [s.rating]: value } };
    }
    return out;
  };
  return { ...pool, players: pool.players.map(set) };
}

// ---------------------------------------------------------------- yard classes

export interface YardClass {
  readonly id: string;
  readonly min: number;
  readonly max: number;
}

/** The engine's run classes by yards, with its fumbles and losses as "stuffed" (0 or less). */
export const YARD_CLASSES: readonly YardClass[] = [
  { id: "stuffed", min: -Infinity, max: 0 },
  { id: "1 to 3", min: 1, max: 3 },
  { id: "4 to 9", min: 4, max: 9 },
  { id: "10 to 19", min: 10, max: 19 },
  { id: "20+", min: 20, max: Infinity },
];

export const inClass = (c: { readonly min: number; readonly max: number }) => (y: number): number => (y >= c.min && y <= c.max ? 1 : 0);

// ---------------------------------------------------------------- paired differences

/** A mean difference and the half-width of its 95% interval. */
export interface Diff {
  readonly n: number;
  readonly diff: number;
  readonly half: number;
}

/** Below zero, above zero, or 0 when the interval holds zero. */
export function signOf(d: Diff): -1 | 0 | 1 {
  return d.diff - d.half > 0 ? 1 : d.diff + d.half < 0 ? -1 : 0;
}

/** Mean of `v` with a normal 95% interval. */
export function meanDiff(v: readonly number[]): Diff {
  const n = v.length;
  let m = 0;
  for (const x of v) m += x;
  m = n === 0 ? 0 : m / n;
  let s = 0;
  for (const x of v) s += (x - m) * (x - m);
  return { n, diff: m, half: n < 2 ? Infinity : 1.96 * sqrtN(s / (n - 1) / n) };
}

/** Arm b less arm a, play by play (index k is the same situation, teams and seed in both), of `f` of each. NaN in either arm (a play with no result) drops the pair. */
export function paired(a: ArrayLike<number>, b: ArrayLike<number>, f: (v: number) => number = (v) => v): Diff {
  const d: number[] = [];
  for (let k = 0; k < a.length; k++) {
    const x = a[k] as number;
    const y = b[k] as number;
    if (x === x && y === y) d.push(f(y) - f(x));
  }
  return meanDiff(d);
}

/** a's mean of `f` over its plays with a result. */
export function meanOf(a: ArrayLike<number>, f: (v: number) => number = (v) => v): number {
  let s = 0;
  let n = 0;
  for (let k = 0; k < a.length; k++) {
    const x = a[k] as number;
    if (x !== x) continue;
    s += f(x);
    n++;
  }
  return n === 0 ? 0 : s / n;
}

/** One class's part in a change of the mean. */
export interface ClassChange {
  readonly id: string;
  readonly lo: number;
  readonly hi: number;
  readonly change: Diff;
  /** Mean yards inside the class in each arm. */
  readonly yardsLo: number;
  readonly yardsHi: number;
  /** Yards a play the class adds to the change of the mean (the classes sum to it exactly). */
  readonly adds: number;
}

export function classChanges(lo: ArrayLike<number>, hi: ArrayLike<number>): ClassChange[] {
  return YARD_CLASSES.map((c) => {
    const f = inClass(c);
    const sLo = meanOf(lo, f);
    const sHi = meanOf(hi, f);
    const yLo = meanOf(lo, (y) => y * f(y));
    const yHi = meanOf(hi, (y) => y * f(y));
    return { id: c.id, lo: sLo, hi: sHi, change: paired(lo, hi, f), yardsLo: sLo === 0 ? 0 : yLo / sLo, yardsHi: sHi === 0 ? 0 : yHi / sHi, adds: yHi - yLo };
  });
}

/** The change of the mean split in two: plays moving between classes, and longer or shorter plays inside a class. */
export function splitChange(c: readonly ClassChange[]): { between: number; inside: number } {
  let between = 0;
  let inside = 0;
  for (const x of c) {
    between += ((x.hi - x.lo) * (x.yardsLo + x.yardsHi)) / 2;
    inside += ((x.yardsHi - x.yardsLo) * (x.lo + x.hi)) / 2;
  }
  return { between, inside };
}

/** K1 and K4's band: the sim's change over the engine's, 0.5 to 2 (the same direction). */
export function inBand(ratio: number): boolean {
  return ratio >= 0.5 && ratio <= 2;
}

// ---------------------------------------------------------------- the box count (K7)

export interface BoxGap {
  readonly stuffed: Diff;
  readonly r4to9: Diff;
  readonly mean: Diff;
  /** Bins with real weight that hold fewer than 2 sampled situations, so have no interval: left out, the rest reweighted. */
  readonly leftOut: { readonly bins: number; /** Share of the real weight, 0 to 1. */ readonly weight: number };
}

/**
 * Eight in the box less six. Each arm is one preset's yards over the same situations; on each
 * situation the eight-man arms' average less the six-man arms' average is one paired value.
 * Without `bins` every situation counts once. With it, situations are averaged inside their bin and
 * the bins pooled by weight, as the real gap is (pipeline/live/targets.py, box_split). A bin with no
 * weight has no say; one with weight but fewer than 2 situations is left out and counted.
 */
export function boxGap(eight: readonly ArrayLike<number>[], six: readonly ArrayLike<number>[], bins?: { readonly of: (k: number) => string; readonly weight: ReadonlyMap<string, number> }): BoxGap {
  const n = eight[0]?.length ?? 0;
  const sizes = new Map<string, number>();
  if (bins !== undefined) for (let k = 0; k < n; k++) sizes.set(bins.of(k), (sizes.get(bins.of(k)) ?? 0) + 1);
  let all = 0;
  let out = 0;
  let outBins = 0;
  for (const [key, wt] of bins?.weight ?? []) {
    if (wt <= 0) continue;
    all += wt;
    if ((sizes.get(key) ?? 0) >= 2) continue;
    out += wt;
    outBins++;
  }
  const gap = (f: (y: number) => number): Diff => {
    const avg = (arms: readonly ArrayLike<number>[], k: number): number => arms.reduce((s, a) => s + f(a[k] as number), 0) / arms.length;
    const groups = new Map<string, number[]>();
    for (let k = 0; k < n; k++) {
      const key = bins === undefined ? "" : bins.of(k);
      const d = avg(eight, k) - avg(six, k);
      const g = groups.get(key);
      if (g === undefined) groups.set(key, [d]);
      else g.push(d);
    }
    let w = 0;
    let diff = 0;
    let variance = 0;
    let used = 0;
    for (const [key, v] of groups) {
      const wt = bins === undefined ? 1 : (bins.weight.get(key) ?? 0);
      if (wt <= 0 || (bins !== undefined && v.length < 2)) continue;
      const m = meanDiff(v);
      w += wt;
      diff += wt * m.diff;
      variance += wt * wt * m.half * m.half;
      used += v.length;
    }
    return w === 0 ? { n: 0, diff: 0, half: Infinity } : { n: used, diff: diff / w, half: sqrtN(variance) / w };
  };
  return { stuffed: gap((y) => (y <= 0 ? 1 : 0)), r4to9: gap((y) => (y >= 4 && y <= 9 ? 1 : 0)), mean: gap((y) => y), leftOut: { bins: outBins, weight: all === 0 ? 0 : out / all } };
}

// ---------------------------------------------------------------- the verdicts

export const RATING_IDS = ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"] as const;

const signed = (x: number, d: number): string => `${x >= 0 ? "+" : ""}${x.toFixed(d)}`;
export const showYd = (d: Diff): string => `${signed(d.diff, 2)} yd (+/-${d.half.toFixed(2)})`;
export const showPp = (d: Diff): string => `${signed(100 * d.diff, 2)} pp (+/-${(100 * d.half).toFixed(2)})`;

const verdict = (id: string, pass: boolean, text: string): Verdict => ({ id, status: pass ? "pass" : "fail", text });

/** K1 (`sign` 1: a better offensive line) and K4 (-1: a better defensive line): mean and stuffed move the right way, the mean by 0.5x to 2x of the engine's change. */
export function lineVerdict(id: "K1" | "K4", sign: 1 | -1, x: { readonly mean: Diff; readonly stuffed: Diff; readonly engineMean: Diff }): Verdict {
  const ratio = x.mean.diff / x.engineMean.diff;
  return verdict(id, signOf(x.mean) === sign && signOf(x.stuffed) === -sign && inBand(ratio), `mean ${showYd(x.mean)}, stuffed ${showPp(x.stuffed)}, ${ratio.toFixed(2)}x the engine's mean change (0.5x to 2x)`);
}

/** K2: RB Speed raises the 20+ share. */
export function speedVerdict(share20: Diff): Verdict {
  return verdict("K2", signOf(share20) === 1, `RB Speed: 20+ share ${showPp(share20)}`);
}

/** K3: RB elusiveness and Agility lower the stuffed share and raise broken plus missed tackles. */
export function elusiveVerdict(stuffed: Diff, beaten: Diff): Verdict {
  return verdict("K3", signOf(stuffed) === -1 && signOf(beaten) === 1, `RB elusiveness and Agility: stuffed ${showPp(stuffed)}, broken plus missed tackles ${signed(beaten.diff, 3)} a play (+/-${beaten.half.toFixed(3)})`);
}

/** K5: LB tackling lowers the 10+ share. */
export function tacklingVerdict(share10: Diff): Verdict {
  return verdict("K5", signOf(share10) === -1, `LB tackling: 10+ share ${showPp(share10)}`);
}

/** The engine's D6 size of a change (packages/sim/test/engine/effects.test.ts): over the average of the two shares. */
export function relativeChange(lo: number, hi: number): number {
  return lo + hi > 0 ? Math.abs(hi - lo) / ((lo + hi) / 2) : 0;
}

/** The class a rating moves most, by relative change, among those whose interval excludes 0 and whose change is at least `min`; null: no visible effect. */
export function visibleClass(changes: readonly ClassChange[], min: number): { readonly id: string; readonly relative: number } | null {
  let best: { id: string; relative: number } | null = null;
  for (const c of changes) {
    const relative = relativeChange(c.lo, c.hi);
    if (signOf(c.change) !== 0 && relative >= min && (best === null || relative > best.relative)) best = { id: c.id, relative };
  }
  return best;
}

/** K6: every rating, alone, has a visible class change. `min` is data/players/ratings.json's minRelativeEffect. */
export function visibleVerdict(ratings: readonly { readonly what: string; readonly changes: readonly ClassChange[] }[], min: number): Verdict {
  const seen = ratings.map((r) => ({ what: r.what, best: visibleClass(r.changes, min) }));
  const none = seen.filter((r) => r.best === null).map((r) => r.what);
  const sizes = seen.flatMap((r) => (r.best === null ? [] : [`${r.what} ${r.best.id} ${(100 * r.best.relative).toFixed(1)}%`]));
  return verdict("K6", ratings.length > 0 && none.length === 0, `${none.length === 0 ? "" : `no visible effect, for cutting: ${none.join(", ")}; `}largest visible change (at least ${(100 * min).toFixed(0)}%): ${sizes.join(", ") || "none"}`);
}

/** The most real weight K7 may leave out before the sample is too small to judge. */
export const MAX_LEFT_OUT = 0.01;

/** One reading of K7: 8 in the box raises stuffs and lowers 4 to 9, each by 0.5x to 2x of the real gap. */
export function boxPasses(g: BoxGap, real: { readonly stuffed: number; readonly r4to9: number }): boolean {
  return signOf(g.stuffed) === 1 && signOf(g.r4to9) === -1 && inBand(g.stuffed.diff / real.stuffed) && inBand(g.r4to9.diff / real.r4to9);
}

/** K7 on both readings: every situation once, and the real gap's bins and weights. */
export function boxVerdict(flat: BoxGap, matched: BoxGap, real: { readonly stuffed: number; readonly r4to9: number }): Verdict {
  const show = (g: BoxGap): string => `stuffed ${showPp(g.stuffed)}, ${(g.stuffed.diff / real.stuffed).toFixed(2)}x real; 4 to 9 ${showPp(g.r4to9)}, ${(g.r4to9.diff / real.r4to9).toFixed(2)}x`;
  const left = `bins left out: ${matched.leftOut.bins}, ${(100 * matched.leftOut.weight).toFixed(2)}% of the real weight`;
  if (matched.leftOut.weight > MAX_LEFT_OUT) return { id: "K7", status: "fail", text: `sample too small: ${left} (at most ${100 * MAX_LEFT_OUT}%)` };
  const a = boxPasses(flat, real);
  const b = boxPasses(matched, real);
  return { id: "K7", status: bothReadings(a, b), text: `every situation once ${a ? "passes" : "fails"} (${show(flat)}); real bins and weights ${b ? "pass" : "fail"} (${show(matched)}; ${left})` };
}

/** K8's documented run cells (docs/MODEL.md): more stuffs, and fewer stuffs with more 4 to 19. */
export const LOADED_PRESETS = ["runStuff", "goalLine"] as const;
export const LIGHT_PRESETS = ["dimeCover4", "dimeCover0Blitz", "prevent"] as const;

/** Each preset's change against one reference. */
export type CellChanges = Readonly<Record<string, { readonly stuffed: Diff; readonly r4to19: Diff }>>;

/** The presets whose documented direction does not show (an interval that holds 0 does not). */
export function cellMisses(c: CellChanges): string[] {
  const at = (p: string, sStuffed: number, sLong: number | null): boolean => {
    const x = c[p];
    return x !== undefined && signOf(x.stuffed) === sStuffed && (sLong === null || signOf(x.r4to19) === sLong);
  };
  return [...LOADED_PRESETS.filter((p) => !at(p, 1, null)), ...LIGHT_PRESETS.filter((p) => !at(p, -1, 1))];
}

/** K8 on both references: Base Cover 3, and the defense caller's drawn mix. */
export function cellVerdict(vsBase: CellChanges, vsMix: CellChanges): Verdict {
  const a = cellMisses(vsBase);
  const b = cellMisses(vsMix);
  const show = (m: readonly string[]): string => (m.length === 0 ? "every cell in the documented direction" : `not shown for ${m.join(", ")}`);
  return { id: "K8", status: bothReadings(a.length === 0, b.length === 0), text: `against Base Cover 3 ${show(a)}; against the drawn mix ${show(b)}` };
}
