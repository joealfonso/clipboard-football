// Live play spike, milestone 3: the K = 4 replay of real inside runs and its realism metrics (spec,
// Realism targets and tolerances; criteria 3.3 and 3.5). Each real play in the in-sample situation
// set is replayed K times with its yard line, down, distance and formation, a defense preset drawn
// from its situation's defense-caller shares (normalized) and generated league-average teams, from
// one seed. The metrics compare the replay to data/live/targets.insample.json under the
// pre-registered data/live/tolerances.json. Pure: no clock, no Math beyond the sim's own list, the
// seed fixes everything. The files' shapes are restated here as plain interfaces (the sim imports no
// schema code); scripts/live/replay.ts parses the files first.

import type { TeamPool } from "../../../shared/src/types";
import { Rng } from "../rng";
import { sqrtN } from "./math";
import { runLiveInsideRun } from "./run";
import type { LiveData, LiveFormation, LiveInput, LiveOptions, LiveRun } from "./types";

/** One real situation and how many real plays it holds (packages/shared live-schema, LiveReplaySituation). */
export interface ReplaySituation {
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  readonly formation: LiveFormation;
  readonly shares: readonly number[];
  readonly count: number;
}

/** One simulated play of the replay: what the metrics need. */
export interface ReplayPlay {
  readonly yards: number;
  readonly fumble: boolean;
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
}

/** A replayed play as the harness returns it: the metrics' fields, and what replays it (replayHarnessPlay). */
export interface ReplayedPlay extends ReplayPlay {
  /** The real play's index in the whole set and the simulation's index, 0 to K - 1. */
  readonly realPlay: number;
  readonly sim: number;
  readonly seed: number;
  /** The preset drawn for it. */
  readonly preset: string;
}

export interface ReplayOptions {
  /** Defense presets, in the order of each situation's shares. */
  readonly presets: readonly string[];
  /** Simulations per real play (tolerances.json simulationsPerPlay). */
  readonly k: number;
  readonly seed: number;
  /** Generated teams; the offense and defense of each play rotate through them as step 4 does. */
  readonly teams: readonly TeamPool[];
  /** The real-play index of situations[0] in the whole set, so a slice keeps its plays' seeds. */
  readonly firstPlay?: number;
}

/** A preset index drawn from shares (normalized by their sum) with one draw. */
function drawPreset(shares: readonly number[], rng: Rng): number {
  let total = 0;
  for (const s of shares) total += s;
  let u = rng.nextFloat() * total;
  let last = 0;
  for (let i = 0; i < shares.length; i++) {
    const s = shares[i] as number;
    if (s <= 0) continue;
    last = i;
    if (u < s) return i;
    u -= s;
  }
  return last;
}

/**
 * The input and Rng of one harness play: real play i (counted across the whole set) of situation s,
 * simulation j. Seed `o.seed + i * o.k + j`; that seed's Rng makes one draw for the preset (from the
 * situation's shares), and the play runs on the same Rng after it, so the Rng handed to
 * runLiveInsideRun has made that one draw (LiveInput.seed). Offense teams[(i * 7 + j) % T], defense
 * teams[(i * 13 + j * 5 + 1) % T] (another team when they meet), as scripts/engine/validate.ts pairs
 * them.
 */
export function harnessInput(s: ReplaySituation, i: number, j: number, o: ReplayOptions): { readonly input: LiveInput; readonly rng: Rng } {
  const t = o.teams.length;
  const seed = o.seed + i * o.k + j;
  const rng = Rng.fromSeed(seed);
  const preset = o.presets[drawPreset(s.shares, rng)] as string;
  const offense = o.teams[(i * 7 + j) % t] as TeamPool;
  let defense = o.teams[(i * 13 + j * 5 + 1) % t] as TeamPool;
  if (defense === offense) defense = o.teams[(i + 1) % t] as TeamPool;
  return { input: { seed, yardLine100: s.yardLine100, down: s.down, distance: s.distance, formation: s.formation, preset, offense, defense }, rng };
}

/**
 * Replays one harness play exactly: the play replayInsideRuns ran for real play `realPlay` (its index
 * in the whole set, ReplayedPlay.realPlay) of situation s, simulation `sim`, with the same options
 * (presets, k, seed, teams). Pass `{ record: true }` to watch it. The seed alone is not enough: the
 * harness's Rng draws the preset before the play.
 */
export function replayHarnessPlay(s: ReplaySituation, realPlay: number, sim: number, data: LiveData, o: ReplayOptions, options: LiveOptions = { record: false }): LiveRun {
  const { input, rng } = harnessInput(s, realPlay, sim, o);
  return runLiveInsideRun(input, rng, data, undefined, options);
}

/** Replays the situations K times each (harnessInput), headless; each play carries what replays it. */
export function replayInsideRuns(situations: readonly ReplaySituation[], data: LiveData, o: ReplayOptions): ReplayedPlay[] {
  const out: ReplayedPlay[] = [];
  let i = o.firstPlay ?? 0;
  for (const s of situations) {
    for (let c = 0; c < s.count; c++, i++) {
      for (let j = 0; j < o.k; j++) {
        const { input, rng } = harnessInput(s, i, j, o);
        const r = runLiveInsideRun(input, rng, data, undefined, { record: false });
        out.push({ yards: r.yards, fumble: r.events.some((e) => e.type === "fumble"), yardLine100: s.yardLine100, down: s.down, distance: s.distance, realPlay: i, sim: j, seed: input.seed, preset: input.preset });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- metrics

/** The parts of tolerances.json the metrics read. */
export interface ReplayTolerances {
  readonly stuffedAtMost: number;
  readonly bins: readonly { readonly id: string; readonly min: number | null; readonly max: number | null }[];
  readonly tail: { readonly atLeast: number; readonly simPlays: number };
  readonly slices: readonly { readonly id: string; readonly field: "distance" | "yardLine100" | "down"; readonly op: "le" | "ge" | "eq"; readonly value: number }[];
  readonly metrics: readonly { readonly id: string; readonly label: string; readonly tolerance: { readonly insample: number; readonly holdout: number } | null; readonly unit: "yd" | "pp" | "relative" | "tv" | "interval"; readonly minN: number; readonly kind: "prediction" | "report" }[];
}

interface Stat {
  readonly value: number | null;
  readonly n: number;
  readonly ci95: readonly [number, number] | null;
}

/** The parts of targets.insample.json the metrics read. */
export interface ReplayTargets {
  readonly targets: {
    readonly n: number;
    readonly meanYards: Stat;
    readonly medianYards: Stat;
    readonly stuffedShare: Stat;
    readonly share10Plus: Stat;
    readonly share20Plus: Stat;
    readonly fumbleRate: Stat;
    readonly yardsSd: Stat;
    readonly bins: readonly { readonly id: string; readonly share: number | null; readonly hits: number }[];
    readonly tail: { readonly share: Stat; readonly widened95: readonly [number, number] | null; readonly longest: number | null };
    readonly slices: Readonly<Record<string, { readonly n: number; readonly meanYards: Stat; readonly stuffedShare: Stat }>>;
  };
  readonly allInsideRuns: { readonly fumbleRate: Stat };
}

export interface ReplayRow {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  /** In the unit's display scale: yards, percent for shares, the SD in yards, tv as a fraction. */
  readonly predicted: number;
  readonly actual: number | null;
  /** Real plays behind the actual (for the tail, real 40+ plays). */
  readonly n: number;
  readonly simN: number;
  readonly ci95: readonly [number, number] | null;
  readonly tolerance: number | null;
  /** |predicted - actual| in the tolerance's unit (relative for the SD); null for the tail and reports. */
  readonly gap: number | null;
  readonly status: "pass" | "miss" | "report" | "lowN";
}

export interface ReplayMetricOptions {
  /** Which target the fumble gate compares against (lead 2026-12-18: allInsideRuns). */
  readonly fumbleTarget: "replayed" | "allInsideRuns";
  readonly scope: "insample" | "holdout";
}

function mean(v: readonly number[]): number {
  let s = 0;
  for (const x of v) s += x;
  return v.length === 0 ? 0 : s / v.length;
}

function share(v: readonly ReplayPlay[], f: (p: ReplayPlay) => boolean): number {
  let h = 0;
  for (const p of v) if (f(p)) h++;
  return v.length === 0 ? 0 : h / v.length;
}

/** The lower median of whole yards (the real median is whole yards too). */
function median(v: readonly number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length === 0 ? 0 : (s[(s.length - 1) >> 1] as number);
}

function sd(v: readonly number[]): number {
  const m = mean(v);
  let s = 0;
  for (const x of v) s += (x - m) * (x - m);
  return v.length < 2 ? 0 : sqrtN(s / v.length);
}

const inBin = (y: number, b: { readonly min: number | null; readonly max: number | null }): boolean => (b.min === null || y >= b.min) && (b.max === null || y <= b.max);

function inSlice(p: ReplayPlay, s: ReplayTolerances["slices"][number]): boolean {
  const v = p[s.field];
  return s.op === "le" ? v <= s.value : s.op === "ge" ? v >= s.value : v === s.value;
}

/** Every metric in tolerances.json, predicted from the replay against the targets, gated in `scope`. */
export function replayMetrics(plays: readonly ReplayPlay[], tol: ReplayTolerances, tg: ReplayTargets, o: ReplayMetricOptions): ReplayRow[] {
  const t = tg.targets;
  const yards = plays.map((p) => p.yards);
  const stuffed = (p: ReplayPlay): boolean => p.yards <= tol.stuffedAtMost;
  const simBins = tol.bins.map((b) => share(plays, (p) => inBin(p.yards, b)));
  let tv = 0;
  tol.bins.forEach((b, k) => {
    const real = t.bins.find((r) => r.id === b.id);
    tv += Math.abs((simBins[k] as number) - (real?.share ?? 0));
  });
  tv /= 2;
  let longest = -Infinity;
  for (const y of yards) longest = Math.max(longest, y);
  const fumbleStat = o.fumbleTarget === "allInsideRuns" ? tg.allInsideRuns.fumbleRate : t.fumbleRate;

  const pct = (s: Stat): Stat => ({ value: s.value === null ? null : s.value * 100, n: s.n, ci95: s.ci95 === null ? null : [s.ci95[0] * 100, s.ci95[1] * 100] });
  const values: Record<string, { predicted: number; actual: Stat; simN: number }> = {
    meanYards: { predicted: mean(yards), actual: t.meanYards, simN: plays.length },
    medianYards: { predicted: median(yards), actual: t.medianYards, simN: plays.length },
    stuffedShare: { predicted: share(plays, stuffed) * 100, actual: pct(t.stuffedShare), simN: plays.length },
    share10Plus: { predicted: share(plays, (p) => p.yards >= 10) * 100, actual: pct(t.share10Plus), simN: plays.length },
    share20Plus: { predicted: share(plays, (p) => p.yards >= 20) * 100, actual: pct(t.share20Plus), simN: plays.length },
    fumbleRate: { predicted: share(plays, (p) => p.fumble) * 100, actual: pct(fumbleStat), simN: plays.length },
    yardsSd: { predicted: sd(yards), actual: t.yardsSd, simN: plays.length },
    binnedTv: { predicted: tv, actual: { value: 0, n: t.n, ci95: null }, simN: plays.length },
    tail40Share: { predicted: share(plays, (p) => p.yards >= tol.tail.atLeast) * 100, actual: pct(t.tail.share), simN: plays.length },
    longestPlay: { predicted: longest, actual: { value: t.tail.longest, n: t.n, ci95: null }, simN: plays.length },
  };
  for (const s of tol.slices) {
    const real = t.slices[s.id];
    const v = plays.filter((p) => inSlice(p, s));
    values[`slice.${s.id}.meanYards`] = { predicted: mean(v.map((p) => p.yards)), actual: real?.meanYards ?? { value: null, n: 0, ci95: null }, simN: v.length };
    values[`slice.${s.id}.stuffedShare`] = { predicted: share(v, stuffed) * 100, actual: real === undefined ? { value: null, n: 0, ci95: null } : pct(real.stuffedShare), simN: v.length };
  }

  return tol.metrics.map((m) => {
    const got = values[m.id];
    if (got === undefined) return { id: m.id, label: m.label, unit: m.unit, predicted: Number.NaN, actual: null, n: 0, simN: 0, ci95: null, tolerance: null, gap: null, status: "miss" as const };
    const tolerance = m.tolerance === null ? null : m.tolerance[o.scope];
    const actual = got.actual.value;
    // The tail's n is its real 40+ plays (tolerances.json note); every other metric's is its real plays.
    const n = m.id === "tail40Share" ? Math.floor((t.tail.share.value ?? 0) * t.tail.share.n + 0.5) : got.actual.n;
    const base = { id: m.id, label: m.label, unit: m.unit, predicted: got.predicted, actual, n, simN: got.simN, ci95: m.id === "tail40Share" ? (t.tail.widened95 === null ? null : ([t.tail.widened95[0] * 100, t.tail.widened95[1] * 100] as const)) : got.actual.ci95, tolerance };
    if (m.kind === "report" || tolerance === null) return { ...base, gap: null, status: "report" as const };
    if (n < m.minN || actual === null) return { ...base, gap: null, status: "lowN" as const };
    if (m.unit === "interval") {
      const w = base.ci95;
      return { ...base, gap: null, status: w !== null && got.predicted >= w[0] && got.predicted <= w[1] ? ("pass" as const) : ("miss" as const) };
    }
    const gap = m.unit === "relative" ? Math.abs(got.predicted - actual) / actual : Math.abs(got.predicted - actual);
    return { ...base, gap, status: gap <= tolerance ? ("pass" as const) : ("miss" as const) };
  });
}

/** The replay's yards distribution over the tolerance bins, as shares, beside the real one (for the report). */
export function replayBins(plays: readonly ReplayPlay[], tol: ReplayTolerances, tg: ReplayTargets): { id: string; sim: number; real: number }[] {
  return tol.bins.map((b) => ({ id: b.id, sim: share(plays, (p) => inBin(p.yards, b)), real: tg.targets.bins.find((r) => r.id === b.id)?.share ?? 0 }));
}
