// Live play spike, milestone 4: the fun measures' facts (spec, Fun measures, F1 to F5; criterion
// 4.4). inspectPlay reads one recorded play and says what a viewer would see: its moments, idle
// players, overlapping bodies, the carrier's flips, its pace. scripts/live/fun.ts pools the plays and
// gates them. Measurement only: nothing in the sim reads this file. The definitions the spec leaves
// open are the milestone 3 playtester's (docs/PLAYTEST_LIVE_M3.md); where the spec's words are
// stricter, both readings are kept. The flips are not his: his count (310 of 20,000 plays over 2)
// does not reproduce, so F4's flip rows use the definitions below and do not compare with that report.

import type { Rng } from "../rng";
import { sqrtN } from "./math";
import { step } from "./step";
import type { LiveData, LiveEvent, LiveEventType, LiveInput, LiveLane, LiveRun } from "./types";
import type { Verdict } from "./verdict";
import { decisiveEvent } from "./why";
import { createWorld, LiveError, type World } from "./world";

/** F2's moments, as the spec lists them. */
export const MOMENT_TYPES: readonly LiveEventType[] = ["holeOpened", "cut", "brokenTackle", "missedTackle", "bigHit", "blockBeaten"];

/** The measures' cut-offs (spec, Fun measures; the playtester's where marked). Not balance: no outcome reads them. */
export const FUN_CUTS = {
  /** F3: under this speed (yd/s) for more than this long is idle. */
  idleSpeed: 0.5,
  idleMs: 1000,
  /** F3: this many defenders nearest the carrier count as in the play. */
  nearest: 3,
  /** F4: playtester: bodies this close, yd (one body radius). The spec says only "overlapping", which is two radii. */
  overlapYards: 0.4,
  /** F4: the carrier's least speed, yd/s, before and after a flip (ours). The spec has no floor. */
  flipSpeed: 1,
  /** F4: a reversal spread over up to this many ticks (0.25 s) is one turn. */
  turnTicks: 5,
  /** F4: a tackle with the nearest defender farther than this, yd. */
  tackleYards: 1.5,
} as const;

/** One idle stretch: a player, how long, and whether he was the carrier or a near defender at any tick of it. */
export interface IdleStretch {
  readonly index: number;
  readonly position: string;
  readonly ticks: number;
  readonly carrier: boolean;
  readonly near: boolean;
}

export interface FunPlay {
  readonly yards: number;
  readonly ticks: number;
  readonly handoffTick: number | null;
  /** Every event type in the play, once each. */
  readonly present: readonly LiveEventType[];
  readonly decisive: LiveEventType | null;
  /** The lane of the holeOpened or bounce event; null when he crossed with no hole, or never crossed. */
  readonly lane: LiveLane | null;
  /** Ticks of the moments, in order, one entry per event. */
  readonly momentTicks: readonly number[];
  readonly blockBeaten: number;
  /** blockBeaten events after the first by the same defender on the same blocker. */
  readonly blockBeatenRepeats: number;
  readonly idle: readonly IdleStretch[];
  /** Live ticks with an overlap, the playtester's: under overlapYards, neither in a block, no carrier pair. */
  readonly overlapTicks: number;
  /**
   * Live ticks with an overlap as the spec words it: any two bodies (under two radii), the carrier
   * included, but for a pair in the same block or in the pile on the carrier. A free player on top of
   * one blocked by somebody else counts.
   */
  readonly touchTicks: number;
  /** The same pairs, under overlapYards. */
  readonly closeTicks: number;
  /** One-tick reversals of the carrier's velocity over 90 degrees: at flipSpeed or more on both ticks, and at any speed. */
  readonly flips: number;
  readonly flipsAnySpeed: number;
  /** Reversals over 90 degrees finished within turnTicks, at flipSpeed or more at both ends, no two sharing a tick. A body at speed turns a few degrees a tick, so most real reversals take several. */
  readonly turns: number;
  /** Tackle events, and those with the nearest defender over tackleYards away. */
  readonly tackles: number;
  readonly distantTackles: number;
}

/** Counts blockBeaten events and how many repeat a defender-blocker pair already seen in the play. */
export function blockBeatenCounts(events: readonly LiveEvent[]): { count: number; repeats: number } {
  const seen = new Set<string>();
  let count = 0;
  let repeats = 0;
  for (const e of events) {
    if (e.type !== "blockBeaten") continue;
    count++;
    const pair = `${e.other}>${e.blocker}`;
    if (seen.has(pair)) repeats++;
    seen.add(pair);
  }
  return { count, repeats };
}

/** In a block, on either side of it. */
function blocked(w: World, i: number): boolean {
  return (w.engagedTo[i] as number) >= 0 || (w.blockA[i] as number) >= 0;
}

/** A blocker and his defender, or two blockers on one defender. */
function sameBlock(w: World, i: number, j: number): boolean {
  return w.engagedTo[i] === j || w.engagedTo[j] === i || ((w.engagedTo[i] as number) >= 0 && w.engagedTo[i] === w.engagedTo[j]);
}

/** In a block or wrapped on the carrier: his motion is not his own. */
function held(w: World, i: number): boolean {
  return blocked(w, i) || w.attached[i] === 1;
}

function dist2(w: World, i: number, j: number): number {
  const dx = (w.x[i] as number) - (w.x[j] as number);
  const dy = (w.y[i] as number) - (w.y[j] as number);
  return dx * dx + dy * dy;
}

/**
 * The facts of one play. `run` must be recorded, and `rng` must be in the state the play started
 * from: the record has no blocks or tackles in it, so the play is stepped again from its validated
 * intents to read them. Throws LiveError if the second pass does not end where the play did.
 */
export function inspectPlay(run: LiveRun, input: LiveInput, rng: Rng, data: LiveData): FunPlay {
  const record = run.record;
  if (record === null) throw new LiveError("badInput", "inspectPlay needs a recorded play");
  const w = createWorld(input, rng, data);
  const n = w.n;
  const defenders: number[] = [];
  for (let i = 0; i < n; i++) if (w.side[i] === "X") defenders.push(i);
  const limit = FUN_CUTS.idleMs / w.tickMs;
  const slow = FUN_CUTS.idleSpeed * w.dt;
  const touch = 2 * data.insideRun.body.radiusYards;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const still = new Int32Array(n);
  const asCarrier = new Uint8Array(n);
  const asNear = new Uint8Array(n);
  const idle: IdleStretch[] = [];
  const endStretch = (i: number): void => {
    if ((still[i] as number) > limit) idle.push({ index: i, position: w.position[i] as string, ticks: still[i] as number, carrier: asCarrier[i] === 1, near: asNear[i] === 1 });
    still[i] = 0;
    asCarrier[i] = 0;
    asNear[i] = 0;
  };
  let overlapTicks = 0;
  let touchTicks = 0;
  let closeTicks = 0;
  let flips = 0;
  let flipsAnySpeed = 0;
  let turns = 0;
  let tackles = 0;
  let distantTackles = 0;
  // The carrier's last few steps, to compare with his next one.
  let lastCarrier = -1;
  const path: { x: number; y: number; fast: boolean }[] = [];

  for (let t = 1; t < record.ticks.length; t++) {
    px.set(w.x);
    py.set(w.y);
    step(w, (record.ticks[t] as (typeof record.ticks)[number]).intents);
    const k = w.carrier;
    const near = [...defenders].sort((a, b) => dist2(w, a, k) - dist2(w, b, k) || a - b).slice(0, FUN_CUTS.nearest);

    // F3: idle, over the whole play, the wait for the handoff included.
    for (let i = 0; i < n; i++) {
      const dx = (w.x[i] as number) - (px[i] as number);
      const dy = (w.y[i] as number) - (py[i] as number);
      if (w.over || held(w, i) || dx * dx + dy * dy >= slow * slow) {
        endStretch(i);
        continue;
      }
      still[i] = (still[i] as number) + 1;
      if (i === k) asCarrier[i] = 1;
      if (near.includes(i)) asNear[i] = 1;
    }

    // F4: overlaps, while the ball is alive.
    let overlap = false;
    let touching = false;
    let close = false;
    for (let i = 0; i < n && !w.over; i++) {
      for (let j = i + 1; j < n; j++) {
        const d2 = dist2(w, i, j);
        if (d2 >= touch * touch) continue;
        const under = d2 < FUN_CUTS.overlapYards * FUN_CUTS.overlapYards;
        if (under && i !== k && j !== k && !blocked(w, i) && !blocked(w, j)) overlap = true;
        // Tacklers on the carrier, and the carrier under them, are in contact on purpose.
        const pile = (w.attached[i] === 1 || i === k) && (w.attached[j] === 1 || j === k);
        if (pile || sameBlock(w, i, j)) continue;
        touching = true;
        if (under) close = true;
      }
    }
    if (overlap) overlapTicks++;
    if (touching) touchTicks++;
    if (close) closeTicks++;

    // F4: the carrier's flips, tick to tick, and his turns over a few ticks.
    if (k !== lastCarrier) path.length = 0;
    lastCarrier = k;
    const cx = ((w.x[k] as number) - (px[k] as number)) / w.dt;
    const cy = ((w.y[k] as number) - (py[k] as number)) / w.dt;
    const fast = cx * cx + cy * cy >= FUN_CUTS.flipSpeed * FUN_CUTS.flipSpeed;
    const last = path[path.length - 1];
    if (last !== undefined && cx * last.x + cy * last.y < 0) {
      flipsAnySpeed++;
      if (fast && last.fast) flips++;
    }
    if (fast && path.some((p) => p.fast && cx * p.x + cy * p.y < 0)) {
      turns++;
      path.length = 0;
    }
    path.push({ x: cx, y: cy, fast });
    if (path.length > FUN_CUTS.turnTicks) path.shift();

    // F4: tackles with nobody near.
    for (const e of w.tickEvents) {
      if (e.type !== "tackle") continue;
      tackles++;
      if (sqrtN(dist2(w, near[0] as number, k)) > FUN_CUTS.tackleYards) distantTackles++;
    }
  }
  // Tick and yards alone let a wrong Rng through on a touchdown, which always ends at the goal line;
  // the 22 final positions tell the passes apart.
  const end = record.ticks[record.ticks.length - 1]?.positions ?? [];
  const moved = [...w.x].some((x, i) => x !== end[2 * i] || w.y[i] !== end[2 * i + 1]);
  if (!w.over || w.tick !== run.ticks || w.progress !== run.progress || moved) throw new LiveError("badInput", `seed ${run.seed}: the second pass ended at tick ${w.tick}, ${w.progress} yd, the play at tick ${run.ticks}, ${run.progress} yd (was the Rng in its starting state?)`);

  const bb = blockBeatenCounts(run.events);
  return {
    yards: run.yards,
    ticks: run.ticks,
    handoffTick: run.events.find((e) => e.type === "handoff")?.tick ?? null,
    present: [...new Set(run.events.map((e) => e.type))],
    decisive: decisiveEvent(data.why, run.events)?.type ?? null,
    lane: run.events.find((e) => e.lane !== null && e.lane !== undefined)?.lane ?? null,
    momentTicks: run.events.filter((e) => MOMENT_TYPES.includes(e.type)).map((e) => e.tick),
    blockBeaten: bb.count,
    blockBeatenRepeats: bb.repeats,
    idle,
    overlapTicks,
    touchTicks,
    closeTicks,
    flips,
    flipsAnySpeed,
    turns,
    tackles,
    distantTackles,
  };
}

// ---------------------------------------------------------------- pooled over plays

/** Share of plays, 0 to 1. */
export function shareOf<T>(v: readonly T[], f: (p: T) => boolean): number {
  let h = 0;
  for (const p of v) if (f(p)) h++;
  return v.length === 0 ? 0 : h / v.length;
}

/** The value at rank floor(q x n) of the sorted values (q 0.5: the median, upper of two). NaN when empty. */
export function quantile(v: readonly number[], q: number): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length === 0 ? Number.NaN : (s[Math.min(s.length - 1, Math.floor(q * s.length))] as number);
}

export function sdOf(v: readonly number[]): number {
  let m = 0;
  for (const x of v) m += x / v.length;
  let s = 0;
  for (const x of v) s += (x - m) * (x - m);
  return v.length < 2 ? 0 : sqrtN(s / (v.length - 1));
}

export interface FunSummary {
  readonly n: number;
  readonly yardsSd: number;
  /** F1, reading 1: share of plays with at least one event of the type. */
  readonly present: Readonly<Partial<Record<LiveEventType, number>>>;
  /** F1, reading 2: share of plays where the type is the decisive event (the why line's). */
  readonly decisive: Readonly<Partial<Record<LiveEventType, number>>>;
  /** Share of each lane among the plays with a lane event, and the share of plays with one. */
  readonly lanes: Readonly<Partial<Record<LiveLane, number>>>;
  readonly laneKnown: number;
  readonly anyMoment: number;
  readonly momentsOver4: number;
  readonly momentsP95: number;
  /** Mean ticks between consecutive moments, pooled over every gap: distinct ticks only, and counting two on one tick as a gap of 0. */
  readonly gapTicks: number;
  readonly gapTicksAllEvents: number;
  readonly blockBeatenPerPlay: number;
  readonly blockBeatenRepeatsPerPlay: number;
  readonly blockBeatenRepeatPlays: number;
  readonly idlePlays: number;
  readonly idleCarrierPlays: number;
  readonly idleNearPlays: number;
  /** Plays with an idle player of the position, as a share. */
  readonly idleByPosition: Readonly<Partial<Record<string, number>>>;
  readonly overlapPlays: number;
  readonly touchPlays: number;
  readonly closePlays: number;
  readonly flipsOver2: number;
  readonly flipsMax: number;
  readonly flipsAnySpeedOver2: number;
  readonly turnsOver2: number;
  readonly tackles: number;
  readonly distantTackles: number;
  readonly ticksMedian: number;
  readonly ticksP95: number;
  readonly ticksMin: number;
  /** Whistle ticks less the handoff's, over plays with a handoff. */
  readonly afterHandoffMedian: number;
}

/** Each value's count over `n`, largest first. */
function shares<K extends string>(v: readonly K[], n: number): { [k in K]?: number } {
  const counts = new Map<K, number>();
  for (const k of v) counts.set(k, (counts.get(k) ?? 0) + 1);
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, c / n])) as { [k in K]?: number };
}

function meanGap(plays: readonly FunPlay[], distinct: boolean): number {
  let sum = 0;
  let n = 0;
  for (const p of plays) {
    const t = distinct ? [...new Set(p.momentTicks)] : p.momentTicks;
    for (let i = 1; i < t.length; i++) {
      sum += (t[i] as number) - (t[i - 1] as number);
      n++;
    }
  }
  return n === 0 ? Number.NaN : sum / n;
}

export function summarize(plays: readonly FunPlay[]): FunSummary {
  const n = plays.length;
  const lanes = plays.flatMap((p) => (p.lane === null ? [] : [p.lane]));
  const sum = (f: (p: FunPlay) => number): number => plays.reduce((s, p) => s + f(p), 0);
  const ticks = plays.map((p) => p.ticks);
  return {
    n,
    yardsSd: sdOf(plays.map((p) => p.yards)),
    present: shares(plays.flatMap((p) => p.present), n),
    decisive: shares(plays.flatMap((p) => (p.decisive === null ? [] : [p.decisive])), n),
    lanes: shares(lanes, lanes.length),
    laneKnown: lanes.length / n,
    anyMoment: shareOf(plays, (p) => p.momentTicks.length > 0),
    momentsOver4: shareOf(plays, (p) => p.momentTicks.length > 4),
    momentsP95: quantile(plays.map((p) => p.momentTicks.length), 0.95),
    gapTicks: meanGap(plays, true),
    gapTicksAllEvents: meanGap(plays, false),
    blockBeatenPerPlay: sum((p) => p.blockBeaten) / n,
    blockBeatenRepeatsPerPlay: sum((p) => p.blockBeatenRepeats) / n,
    blockBeatenRepeatPlays: shareOf(plays, (p) => p.blockBeatenRepeats > 0),
    idlePlays: shareOf(plays, (p) => p.idle.length > 0),
    idleCarrierPlays: shareOf(plays, (p) => p.idle.some((s) => s.carrier)),
    idleNearPlays: shareOf(plays, (p) => p.idle.some((s) => s.near)),
    idleByPosition: shares(plays.flatMap((p) => [...new Set(p.idle.map((s) => s.position))]), n),
    overlapPlays: shareOf(plays, (p) => p.overlapTicks > 0),
    touchPlays: shareOf(plays, (p) => p.touchTicks > 0),
    closePlays: shareOf(plays, (p) => p.closeTicks > 0),
    flipsOver2: shareOf(plays, (p) => p.flips > 2),
    flipsMax: plays.reduce((m, p) => Math.max(m, p.flips), 0),
    flipsAnySpeedOver2: shareOf(plays, (p) => p.flipsAnySpeed > 2),
    turnsOver2: shareOf(plays, (p) => p.turns > 2),
    tackles: sum((p) => p.tackles),
    distantTackles: sum((p) => p.distantTackles),
    ticksMedian: quantile(ticks, 0.5),
    ticksP95: quantile(ticks, 0.95),
    ticksMin: ticks.reduce((m, t) => Math.min(m, t), Infinity),
    afterHandoffMedian: quantile(plays.flatMap((p) => (p.handoffTick === null ? [] : [p.ticks - p.handoffTick])), 0.5),
  };
}

// ---------------------------------------------------------------- the gates

/** One threshold of a fun measure under one reading. Where the readings of a measure disagree, both rows are printed. */
export interface FunGate {
  readonly id: "F1" | "F2" | "F3" | "F4" | "F5";
  readonly what: string;
  readonly value: number;
  readonly unit: "yd" | "share" | "types" | "s" | "count";
  readonly limit: string;
  /** False when nothing was measured (no plays, no lane event, no gap); such a row never passes. */
  readonly data: boolean;
  readonly pass: boolean;
  /** Printed for reading only: it has no say in the verdict. */
  readonly reportOnly?: true;
}

type Row = Omit<FunGate, "data">;
/** The row with its data flag: no data, no pass. */
const checked = (g: Row, data: boolean): FunGate => ({ ...g, data, pass: data && g.pass });

/** Event types over 5% of plays. `tackle` ends most plays and is no story, so the presence reading leaves it out. */
export function typesOver(shares: Readonly<Partial<Record<LiveEventType, number>>>, why: LiveData["why"], skip: readonly LiveEventType[] = []): LiveEventType[] {
  return why.order.filter((t) => !skip.includes(t) && (shares[t] ?? 0) >= 0.05);
}

/** F1's rows (spec: SD at least 3.0; 4 types in 5% or more of plays; no lane over 60%). The types are gated as the decisive event (Joseph, 2026-12-25); types merely present are report only. */
export function varietyGates(s: FunSummary, why: LiveData["why"]): FunGate[] {
  const present = typesOver(s.present, why, ["tackle"]).length;
  const decisive = typesOver(s.decisive, why).length;
  let top = 0;
  for (const v of Object.values(s.lanes)) top = Math.max(top, v);
  const rows: Row[] = [
    { id: "F1", what: "yards SD", value: s.yardsSd, unit: "yd", limit: "at least 3.0", pass: s.yardsSd >= 3 },
    { id: "F1", what: "event types in 5%+ of plays, reading 1: present", value: present, unit: "types", limit: "at least 4", pass: present >= 4, reportOnly: true },
    { id: "F1", what: "event types in 5%+ of plays, reading 2: decisive", value: decisive, unit: "types", limit: "at least 4", pass: decisive >= 4 },
    { id: "F1", what: "top lane, of plays with a lane event", value: top, unit: "share", limit: "at most 60%", pass: top <= 0.6 },
  ];
  return rows.map((g) => checked(g, s.n > 0 && (g.unit !== "share" || s.laneKnown > 0)));
}

/** F2 to F5's rows. F5's limits and F4's overlap reading were locked after Joseph watched the 20 plays (2026-12-25): a body under overlapYards from another is an overlap, a mere touch is report only. */
export function motionGates(s: FunSummary, tickMs: number): FunGate[] {
  const sec = (ticks: number): number => (ticks * tickMs) / 1000;
  const none = (id: FunGate["id"], what: string, value: number, unit: FunGate["unit"] = "share"): Row => ({ id, what, value, unit, limit: "none", pass: value === 0 });
  const median = sec(s.ticksMedian);
  const rows: Row[] = [
    { id: "F2", what: "plays with a moment", value: s.anyMoment, unit: "share", limit: "at least 70%", pass: s.anyMoment >= 0.7 },
    { id: "F2", what: "plays with more than 4 moments", value: s.momentsOver4, unit: "share", limit: "at most 5%", pass: s.momentsOver4 <= 0.05 },
    { id: "F2", what: "mean gap between moments (two on one tick are a gap of 0)", value: sec(s.gapTicksAllEvents), unit: "s", limit: "at least 0.3 s", pass: sec(s.gapTicksAllEvents) >= 0.3 },
    { id: "F2", what: "mean gap between moments (one per tick)", value: sec(s.gapTicks), unit: "s", limit: "at least 0.3 s", pass: sec(s.gapTicks) >= 0.3 },
    { id: "F3", what: "plays with an idle player", value: s.idlePlays, unit: "share", limit: "at most 1%", pass: s.idlePlays <= 0.01 },
    none("F3", "plays with an idle carrier", s.idleCarrierPlays),
    none("F3", "plays with an idle nearest-3 defender", s.idleNearPlays),
    none("F4", "plays with an overlap, playtester (under 0.4 yd, neither player in any block, no carrier pair)", s.overlapPlays),
    { ...none("F4", "plays with an overlap, spec's words (any two bodies, under two radii, not in the same block or pile)", s.touchPlays), reportOnly: true },
    none("F4", "plays with an overlap, the spec's pairs under 0.4 yd", s.closePlays),
    none("F4", "plays with over 2 flips, ours (velocity turns over 90 degrees in one tick, 1 yd/s or more on both; not comparable with docs/PLAYTEST_LIVE_M3.md)", s.flipsOver2),
    none("F4", "plays with over 2 flips, spec's words (one tick, any speed)", s.flipsAnySpeedOver2),
    none("F4", "plays with over 2 turns of 90+ degrees inside 0.25 s", s.turnsOver2),
    none("F4", "distant tackles", s.distantTackles, "count"),
    { id: "F5", what: "median whistle", value: median, unit: "s", limit: "2.0 to 3.0 s", pass: median >= 2 && median <= 3 },
    { id: "F5", what: "95th percentile whistle", value: sec(s.ticksP95), unit: "s", limit: "under 6 s", pass: sec(s.ticksP95) < 6 },
    { id: "F5", what: "shortest whistle", value: sec(s.ticksMin), unit: "s", limit: "at least 1.0 s", pass: sec(s.ticksMin) >= 1 },
  ];
  return rows.map((g) => checked(g, s.n > 0 && g.value === g.value));
}

export const FUN_IDS = ["F1", "F2", "F3", "F4", "F5"] as const;

export function showGate(g: FunGate): string {
  if (!g.data) return "no data";
  switch (g.unit) {
    case "share":
      return `${(100 * g.value).toFixed(g.value > 0 && g.value < 0.01 ? 2 : 1)}%`;
    case "s":
      return `${g.value.toFixed(3)} s`;
    case "yd":
      return `${g.value.toFixed(2)} yd`;
    default:
      return String(g.value);
  }
}

/** One verdict per measure from its rows, the report-only ones left out: a pass when every row passes. A measure with no rows fails. */
export function funVerdicts(gates: readonly FunGate[]): Verdict[] {
  return FUN_IDS.map((id) => {
    const rows = gates.filter((g) => g.id === id && g.reportOnly !== true);
    if (rows.length === 0) return { id, status: "fail", text: "no data" };
    const bad = rows.filter((g) => !g.pass);
    if (bad.length === 0) return { id, status: "pass", text: "every row passes" };
    return { id, status: "fail", text: bad.map((g) => `${g.what} ${showGate(g)}`).join("; ") };
  });
}
