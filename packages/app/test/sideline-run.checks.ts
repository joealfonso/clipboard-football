// Shared by sideline-run.spec.test.ts, oob-carry.spec.test.ts and the capture of
// sideline-run.base.json (docs/specs/m2-sideline-run.md, criteria SR1 to SR13), written by
// test-writer from the spec, not the code: the sample (seeds 71 to 82, the way the spec measured it),
// the carry of an out-of-bounds play read off the drawn keys, and the measures of each criterion.
//
// Nothing here imports the sideline code. The same file runs on any tree that has
// ../src/ui/timeline, which is how sideline-run.base.json is captured from the tree before the build
// (see its meta block): copy this file and sideline-run.capture.ts into that tree and run it.

import { readDetail, type PlayEvent } from "../src/engine/types";
import { at, FIELD_WIDTH, type Key, type Pt, type Timeline, type TLMark } from "../src/ui/timeline";
import { ALL_FIXTURES } from "./fixtures";
import { build, dist, natOf, tableRatings, topOf, type Ratings } from "./player-reactions.checks";
import { stableHash } from "./stable-digest";
import { playRecordedGame as playGame } from "./support";

export { build, dist, type Ratings };

export const SEEDS: readonly number[] = [71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82];
export const STEP = 25;

// ---------------------------------------------------------------- the sample

export interface Game {
  readonly seed: number;
  readonly events: readonly PlayEvent[];
  /** The ratings the app passes (the pools' card ratings and skills). */
  readonly ratings: Ratings;
}

let sample: readonly Game[] | null = null;
/** Seeds 71 to 82, `playGame(seed, seed % 2 ? "away" : "home", seed)`, each played once per process. */
export function games(): readonly Game[] {
  if (sample !== null) return sample;
  sample = SEEDS.map((seed) => {
    const g = playGame(seed, seed % 2 ? "away" : "home", seed);
    const first = g.sent.find((m) => m.t === "step");
    if (first === undefined || first.t !== "step") throw new Error("no step");
    const players = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
    return { seed, events: g.events.filter((e): e is PlayEvent => e.t === "play"), ratings: Object.fromEntries(players.map((p) => [p.id, { ...p.ratings, ...p.skills }])) };
  });
  return sample;
}

export type Variant = "noRatings" | "ratings";
export const VARIANTS: readonly Variant[] = ["noRatings", "ratings"];
export const buildV = (ev: PlayEvent, g: Game, v: Variant): Timeline => build(ev, v === "ratings" ? g.ratings : undefined);

export const isOob = (ev: PlayEvent): boolean => (ev.play as { outOfBounds?: boolean }).outOfBounds === true;
export const deadY = (ev: PlayEvent): number => {
  const p = ev.play as { end?: { spot: number } };
  if (p.end === undefined) throw new Error("no end");
  return p.end.spot;
};

/** The carries the spec covers: a completion, a handoff run, a QB's own run or scramble. */
export type Cls = "completion" | "run" | "qb";
export function clsOf(ev: PlayEvent, tl: Timeline): Cls | null {
  const p = ev.play as { kind: string; incomplete?: boolean; turnover?: string };
  if (p.turnover !== undefined) return null;
  if (p.kind === "scramble") return "qb";
  if (p.kind === "pass") return p.incomplete === true ? null : "completion";
  if (p.kind === "run") {
    const h = tl.marks.find((m) => m.playerId === tl.holder);
    return h?.position === "QB" || ev.offense.call === "qbSneak" ? "qb" : "run";
  }
  return null;
}

// ---------------------------------------------------------------- one carry, off the drawn keys

export interface Carry {
  readonly ev: PlayEvent;
  readonly tl: Timeline;
  readonly mark: TLMark;
  readonly cls: Cls;
  readonly label: string;
  /** When the carry starts (a completion: the end of the ball's flight, from the keys) and his mark there. */
  readonly t0: number;
  readonly start: Pt;
  readonly end: Pt;
  /** His drawn points every 25 ms from t0 to the whistle, the whistle last. */
  readonly pts: readonly Pt[];
  readonly los: number;
  readonly dead: number;
}

/**
 * The carry of a play: the holder's mark from where the ball first meets it after the snap (a
 * completion: where the ball's flight ends, read from the ball's and the mark's keys, never from a
 * 25 ms sample) to the whistle. Null when the play has none of the covered kinds.
 */
export function carryOf(ev: PlayEvent, tl: Timeline, label: string): Carry | null {
  const cls = clsOf(ev, tl);
  if (cls === null || tl.holder === null) return null;
  const mark = tl.marks.find((m) => m.playerId === tl.holder);
  if (mark === undefined) return null;
  let t0 = -1;
  const flight = tl.paths.find((f) => f.kind === "ball");
  if (cls === "completion" && flight !== undefined) t0 = flight.end;
  else {
    for (let t = tl.snapAt; t <= tl.liveEnd; t += STEP) {
      if (dist(at(mark.keys, t), at(tl.ball, t)) < 0.05) {
        t0 = t;
        break;
      }
    }
  }
  if (t0 < 0) return null;
  const pts: Pt[] = [];
  for (let t = t0; t < tl.liveEnd; t += STEP) pts.push(at(mark.keys, t));
  pts.push(at(mark.keys, tl.liveEnd));
  return { ev, tl, mark, cls, label, t0, start: at(mark.keys, t0), end: at(mark.keys, tl.liveEnd), pts, los: ev.before.spot, dead: deadY(ev) };
}

export interface OobPlay {
  readonly seed: number;
  /** 0-based index into the game's plays. */
  readonly i: number;
  readonly id: string;
  readonly game: Game;
  readonly ev: PlayEvent;
  readonly v: Variant;
  readonly tl: Timeline;
  readonly carry: Carry;
}

const cache = new Map<Variant, readonly OobPlay[]>();
/** Every out-of-bounds carry of the sample (118 in the spec's count), drawn with or without ratings. */
export function oobCarries(v: Variant): readonly OobPlay[] {
  const hit = cache.get(v);
  if (hit !== undefined) return hit;
  const out: OobPlay[] = [];
  for (const game of games())
    game.events.forEach((ev, i) => {
      if (!isOob(ev)) return;
      const tl = buildV(ev, game, v);
      const id = `${game.seed}|${i}`;
      const carry = carryOf(ev, tl, `seed ${game.seed} play ${i} ${ev.play.kind} ${ev.offense.call} los ${ev.before.spot} spot ${deadY(ev)} (${v})`);
      if (carry !== null) out.push({ seed: game.seed, i, id, game, ev, v, tl, carry });
    });
  cache.set(v, out);
  return out;
}

// ---------------------------------------------------------------- geometry

export const edgeOf = (p: Pt): number => Math.min(p.x, FIELD_WIDTH - p.x);

/** Distance from p to the segment a-b. */
export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const s = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return dist(p, { x: a.x + s * dx, y: a.y + s * dy });
}

/** The depth (y) from `from` to the dead spot, and how much of it he runs within `thr` yd of a sideline (steps of y > 0 only, by the step's midpoint). */
export function sidelineShare(pts: readonly Pt[], from: number, dead: number, thr = 2.5): { readonly within: number; readonly total: number } {
  let within = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1] as Pt;
    const b = pts[k] as Pt;
    if (b.y <= a.y) continue;
    const lo = Math.max(a.y, from);
    const hi = Math.min(b.y, dead);
    if (hi <= lo) continue;
    if (edgeOf({ x: (a.x + b.x) / 2, y: 0 }) <= thr) within += hi - lo;
  }
  return { within, total: Math.max(0, dead - from) };
}

/** The angle (degrees) off upfield (+y) of the chord of the last `yards` of his path. */
export function finalAngle(pts: readonly Pt[], yards = 1.5): number {
  const end = pts[pts.length - 1] as Pt;
  let need = yards;
  let back: Pt = pts[0] as Pt;
  for (let k = pts.length - 1; k > 0; k--) {
    const a = pts[k - 1] as Pt;
    const b = pts[k] as Pt;
    const d = dist(a, b);
    if (d >= need - 1e-12 && d > 0) {
      const s = need / d;
      back = { x: b.x + (a.x - b.x) * s, y: b.y + (a.y - b.y) * s };
      break;
    }
    need -= d;
  }
  return (Math.atan2(Math.abs(end.x - back.x), end.y - back.y) * 180) / Math.PI;
}

/** The y where his mark first overlaps a sideline (edge under `edge`), by linear interpolation; null if never. */
export function firstOverlapY(pts: readonly Pt[], edge = 0.76): number | null {
  for (let k = 0; k < pts.length; k++) {
    const b = pts[k] as Pt;
    if (edgeOf(b) >= edge) continue;
    if (k === 0) return b.y;
    const a = pts[k - 1] as Pt;
    const ea = edgeOf(a);
    const eb = edgeOf(b);
    const s = ea === eb ? 1 : (ea - edge) / (ea - eb);
    return a.y + (b.y - a.y) * s;
  }
  return null;
}

/** The largest turn (degrees) of the polyline at any vertex. */
export function maxTurn(poly: readonly Pt[]): number {
  let worst = 0;
  for (let k = 1; k < poly.length - 1; k++) {
    const a = poly[k - 1] as Pt;
    const b = poly[k] as Pt;
    const c = poly[k + 1] as Pt;
    const n = dist(a, b) * dist(b, c);
    if (n < 1e-12) continue;
    const cos = ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / n;
    worst = Math.max(worst, (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI);
  }
  return worst;
}

// ---------------------------------------------------------------- the spec's S1, written again from its words

/**
 * S1 without the code under test: the points after `a` to the dead spot `b` on a sideline. lane =
 * min(laneYards, lat); step out s = min(lane, dep / 2) at (lane x, b.y - dir s); outward leg rise =
 * min(L, dep / 2, dep - s) (with laneBy: rise = min(dep / 2, max(0, dir (laneBy - a.y))), level first
 * when L > rise); the corners over bevelDeg cut in two, each end min(bevelYards, half of either leg)
 * from it. Used to compare the drawing and the module with the spec's own numbers.
 */
export function specPath(a: Pt, b: Pt, o: { laneYards: number; bevelDeg: number; bevelYards: number; laneBy?: number }): Pt[] {
  const dy = b.y - a.y;
  const dir = Math.sign(dy);
  const dep = Math.abs(dy);
  const lat = Math.abs(b.x - a.x);
  if (o.laneBy !== undefined && dep < 0) return [b];
  if (o.laneBy !== undefined && b.y < a.y) return [b];
  if (dep < 1e-6 || lat < 1e-6) return [b];
  const inward = Math.sign(a.x - b.x);
  const lane = Math.min(o.laneYards, lat);
  const L = lat - lane;
  const laneX = b.x + inward * lane;
  const s = Math.min(lane, dep / 2);
  const stepOut: Pt = { x: laneX, y: b.y - dir * s };
  const pts: Pt[] = [a];
  if (o.laneBy !== undefined) {
    const rise = Math.min(dep / 2, Math.max(0, dir * (o.laneBy - a.y)));
    if (L > rise + 1e-9) pts.push({ x: laneX + inward * rise, y: a.y });
    pts.push({ x: laneX, y: a.y + dir * rise });
  } else {
    const rise = Math.min(L, dep / 2, dep - s);
    pts.push({ x: laneX, y: a.y + dir * rise });
  }
  pts.push(stepOut, b);
  // Drop repeats, then bevel until no corner turns more than bevelDeg.
  let cur = pts.filter((p, k) => k === 0 || dist(p, pts[k - 1] as Pt) > 1e-9);
  for (let pass = 0; pass < 6; pass++) {
    const next: Pt[] = [cur[0] as Pt];
    let cut = false;
    for (let k = 1; k < cur.length - 1; k++) {
      const p = cur[k - 1] as Pt;
      const c = cur[k] as Pt;
      const q = cur[k + 1] as Pt;
      if (maxTurn([p, c, q]) <= o.bevelDeg + 1e-9) {
        next.push(c);
        continue;
      }
      const la = dist(p, c);
      const lc = dist(c, q);
      const r = Math.min(o.bevelYards, la / 2, lc / 2);
      cut = true;
      next.push({ x: c.x + ((p.x - c.x) / la) * r, y: c.y + ((p.y - c.y) / la) * r }, { x: c.x + ((q.x - c.x) / lc) * r, y: c.y + ((q.y - c.y) / lc) * r });
    }
    next.push(cur[cur.length - 1] as Pt);
    cur = next.filter((p, k) => k === 0 || dist(p, next[k - 1] as Pt) > 1e-9);
    if (!cut) break;
  }
  return cur.slice(1);
}

// ---------------------------------------------------------------- speeds, accelerations and the ring

/** Speed (yd/s) over the two neighbouring grid points, at snapAt + 25 i, for i in [0, n). NaN at the ends. */
export function speeds(m: TLMark, t0: number, t1: number): { readonly t: number[]; readonly p: Pt[]; readonly v: number[] } {
  const t: number[] = [];
  const p: Pt[] = [];
  for (let s = t0; s <= t1 + 1e-9; s += STEP) {
    t.push(s);
    p.push(at(m.keys, s));
  }
  const n = t.length;
  const v = t.map((_, i) => (i === 0 || i === n - 1 ? NaN : dist(p[i + 1] as Pt, p[i - 1] as Pt) / 0.05));
  return { t, p, v };
}

/** The peak speed over his own top (screen clock) between two times, on the 25 ms grid from the snap. */
export function peakShareBetween(tl: Timeline, m: TLMark, from: number, to: number): number {
  const { t, v } = speeds(m, tl.snapAt, tl.liveEnd);
  let peak = 0;
  for (let i = 0; i < t.length; i++) {
    const x = v[i] as number;
    if (Number.isNaN(x) || (t[i] as number) < from - 1e-9 || (t[i] as number) > to + 1e-9) continue;
    peak = Math.max(peak, x);
  }
  return peak / topOf(m);
}

/**
 * The largest acceleration (yd/s^2, the vector's size) along his keys from `from` to `to` on the
 * 25 ms grid: velocity as the central difference over 50 ms, acceleration as the central difference
 * of that over 50 ms.
 */
export function peakAccel(m: TLMark, from: number, to: number): number {
  const ps: Pt[] = [];
  const ts: number[] = [];
  for (let s = from - 2 * STEP; s <= to + 2 * STEP + 1e-9; s += STEP) {
    ts.push(s);
    ps.push(at(m.keys, s));
  }
  const vel = ps.map((_, i) => (i === 0 || i === ps.length - 1 ? null : { x: ((ps[i + 1] as Pt).x - (ps[i - 1] as Pt).x) / 0.05, y: ((ps[i + 1] as Pt).y - (ps[i - 1] as Pt).y) / 0.05 }));
  let peak = 0;
  for (let i = 2; i < ps.length - 2; i++) {
    const a = vel[i - 1];
    const b = vel[i + 1];
    if (a === null || a === undefined || b === null || b === undefined) continue;
    if ((ts[i] as number) < from - 1e-9 || (ts[i] as number) > to + 1e-9) continue;
    peak = Math.max(peak, Math.hypot(b.x - a.x, b.y - a.y) / 0.05);
  }
  return peak;
}

/** The change of heading (degrees) of a mark over plus or minus `ms` around t; null when he is nearly still either side. */
export function headingChange(m: TLMark, t: number, ms = 50): number | null {
  const a = at(m.keys, t - ms);
  const b = at(m.keys, t);
  const c = at(m.keys, t + ms);
  if (dist(a, b) < 0.02 || dist(b, c) < 0.02) return null;
  return maxTurn([a, b, c]);
}

/** The ball's flights: times the ball is in the air. */
export const inAir = (tl: Timeline, t: number): boolean => tl.paths.some((f) => f.kind === "ball" && t >= f.start && t <= f.end);

/**
 * SR8: the closest an unnamed defender gets to the ball while it is held (not in the air), on the
 * 25 ms grid from the end of the snap window to the whistle, as the ring checks of the repo read it.
 */
export function ringMin(tl: Timeline): number {
  let best = Infinity;
  for (const m of tl.marks) {
    if (m.fact || m.side !== "X") continue;
    for (let t = tl.snapWindowEnd; t < tl.liveEnd - 1; t += STEP) {
      if (inAir(tl, t)) continue;
      best = Math.min(best, dist(at(m.keys, t), at(tl.ball, Math.min(t, tl.liveEnd - 1))));
    }
  }
  return best;
}

/** SR9: how many defenders are drawn over `share` x his top at any time from the snap to the whistle. */
export function shoved(tl: Timeline, share: number): number {
  let n = 0;
  for (const m of tl.marks) if (m.side === "X" && peakShareBetween(tl, m, tl.snapAt, tl.liveEnd) > share) n++;
  return n;
}

// ---------------------------------------------------------------- the per-play record the base is captured as

export interface PlayRecord {
  readonly ringMin: number;
  /** The carrier's peak over his top from 300 ms after the carry starts. */
  readonly carrierPeak: number;
  readonly over15: number;
  readonly over10x: number;
}

export function recordOf(c: Carry): PlayRecord {
  return {
    ringMin: ringMin(c.tl),
    carrierPeak: peakShareBetween(c.tl, c.mark, c.t0 + 300, c.tl.liveEnd),
    over15: shoved(c.tl, 1.5),
    over10x: shoved(c.tl, 10),
  };
}

/** When the play's read is: the throw (the flight's start) on a completion, else tl.read. */
export function readOf(c: Carry): number {
  const f = c.tl.paths.find((p) => p.kind === "ball");
  return c.cls === "completion" && f !== undefined ? f.start : c.tl.read;
}

/** Every mark's position on a 100 ms grid from the snap to `until`, in 1/1000 yd, [x0, y0, x1, y1 ...] by player id. */
export const POS_STEP = 100;
export function positionsTo(tl: Timeline, until: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const m of tl.marks) {
    const row: number[] = [];
    for (let t = tl.snapAt; t <= until + 1e-9; t += POS_STEP) {
      const p = at(m.keys, t);
      row.push(Math.round(p.x * 1000), Math.round(p.y * 1000));
    }
    out[m.playerId] = row;
  }
  return out;
}

/** A hash of what SR10 says stays equal: every mark's keys, the ball and liveEnd. */
export const digestOf = (tl: Timeline): string => stableHash({ marks: tl.marks.map((m) => [m.playerId, m.keys as readonly Key[]]), ball: tl.ball, liveEnd: tl.liveEnd });

/** The handoff turn and the acceleration of a handoff run's carrier after the handoff (S3's amendment). */
export function handoffMeasure(c: Carry): { readonly accel: number; readonly turn: number | null } {
  return { accel: peakAccel(c.mark, c.t0, c.tl.liveEnd), turn: headingChange(c.mark, c.t0) };
}

// ---------------------------------------------------------------- the reference file

export interface BaseFile {
  readonly meta: Record<string, unknown>;
  /** Per variant, per `seed|index` of an out-of-bounds carry: the per-play record. */
  readonly records: Record<Variant, Record<string, PlayRecord>>;
  /** Per variant: the largest after-handoff acceleration and the largest handoff turn over all handoff runs of the sample (out of bounds or not). */
  readonly handoff: Record<Variant, { readonly accel: number; readonly accelAt: string; readonly turn: number; readonly turnAt: string }>;
  /** Without ratings, per `seed|index`: the read, the time the positions run to, and every mark's positions. */
  readonly positions: Record<string, { readonly cls: Cls; readonly until: number; readonly pos: Record<string, number[]> }>;
  /** Per variant, per `seed|index` of every play that is not an out-of-bounds carry: the digest. */
  readonly digests: Record<Variant, Record<string, string>>;
  /** Per variant, per fixture name (every fixture that is not out of bounds): the digest, drawn with tableRatings or none. */
  readonly fixtures: Record<Variant, Record<string, string>>;
}

/** Captures everything the reference holds from the tree this file sits in. */
export function capture(): Omit<BaseFile, "meta"> {
  const records: Record<string, Record<string, PlayRecord>> = { noRatings: {}, ratings: {} };
  const handoff: Record<string, { accel: number; accelAt: string; turn: number; turnAt: string }> = {
    noRatings: { accel: 0, accelAt: "", turn: 0, turnAt: "" },
    ratings: { accel: 0, accelAt: "", turn: 0, turnAt: "" },
  };
  const positions: BaseFile["positions"] = {} as Record<string, never>;
  const digests: Record<string, Record<string, string>> = { noRatings: {}, ratings: {} };
  const fixtures: Record<string, Record<string, string>> = { noRatings: {}, ratings: {} };
  for (const v of VARIANTS) {
    const oobIds = new Set<string>();
    for (const o of oobCarries(v)) {
      oobIds.add(o.id);
      (records[v] as Record<string, PlayRecord>)[o.id] = recordOf(o.carry);
      if (v === "noRatings") {
        const until = readOf(o.carry);
        (positions as Record<string, unknown>)[o.id] = { cls: o.carry.cls, until, pos: positionsTo(o.tl, until) };
      }
    }
    for (const game of games())
      game.events.forEach((ev, i) => {
        const id = `${game.seed}|${i}`;
        if (oobIds.has(id)) return;
        const tl = buildV(ev, game, v);
        (digests[v] as Record<string, string>)[id] = digestOf(tl);
        if (!isOob(ev)) {
          const c = carryOf(ev, tl, id);
          if (c !== null && c.cls === "run") {
            const h = handoffMeasure(c);
            const hv = handoff[v] as { accel: number; accelAt: string; turn: number; turnAt: string };
            if (h.accel > hv.accel) {
              hv.accel = h.accel;
              hv.accelAt = id;
            }
            if (h.turn !== null && h.turn > hv.turn) {
              hv.turn = h.turn;
              hv.turnAt = id;
            }
          }
        }
      });
    // The handoff runs that are out of bounds count in the base's largest too.
    for (const o of oobCarries(v)) {
      if (o.carry.cls !== "run") continue;
      const h = handoffMeasure(o.carry);
      const hv = handoff[v] as { accel: number; accelAt: string; turn: number; turnAt: string };
      if (h.accel > hv.accel) {
        hv.accel = h.accel;
        hv.accelAt = o.id;
      }
      if (h.turn !== null && h.turn > hv.turn) {
        hv.turn = h.turn;
        hv.turnAt = o.id;
      }
    }
    for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
      if (isOob(ev)) continue;
      (fixtures[v] as Record<string, string>)[name] = digestOf(build(ev, v === "ratings" ? tableRatings(ev) : undefined));
    }
  }
  return { records, handoff, positions, digests, fixtures } as unknown as Omit<BaseFile, "meta">;
}

export { natOf, readDetail };
