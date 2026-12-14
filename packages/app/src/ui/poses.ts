// The pixel players' facing and pose (docs/specs/m2-8bit-players.md, "Poses: the rules"). Pure: a
// pose is a function of the Timeline, the data block motion.json `players` and t. Nothing here reads
// the clock, the DOM or the speed setting, and nothing decides an outcome: the throw, the engaged
// window and the down come from the timeline's display fields, which come from the engine's named facts.

import { at, type Key, type Pt } from "./motion";
import type { PlayersCfg } from "./templates";
import type { Timeline, TLMark } from "./timeline";

export type Facing4 = "N" | "E" | "S" | "W";
/** What the player is doing (P8B20 reads it). */
export type PoseKind = "stand" | "set" | "run" | "backpedal" | "engaged" | "throw" | "down";
/** The grid drawn: an atlas column, or the down row. Stand is the pass grid. */
export type PoseCell = "set" | "runA" | "pass" | "runB" | "engaged1" | "engaged2" | "throw" | "down";

export interface Pose {
  readonly facing: Facing4;
  readonly pose: PoseKind;
  readonly cell: PoseCell;
  /** The down grid's head: 1 to the right, -1 to the left (the down pose only). */
  readonly downHead?: -1 | 1;
}

const FACINGS: readonly Facing4[] = ["N", "E", "S", "W"];
/** The run cycle (D3): contact A, pass, contact B, pass. */
const CYCLE: readonly PoseCell[] = ["runA", "pass", "runB", "pass"];
/** A key pair closer than this (ms) is a respot, not a move (timeline.ts dedupe keeps a jump 1 microsecond apart). */
const JUMP_MS = 0.5;
/** Closer than this (yards), a direction toward someone has no sector: the facing is kept. */
const NEAR_YARDS = 0.05;
/** Under this drawn speed (yd/s) a mover keeps his facing (facing rule 6). */
const NEAR_SPEED = 0.05;

/**
 * With no `players` data (a frame drawn without it): nobody steps or turns. Each player stands (or
 * sets) facing the line of scrimmage, and only the engine's named facts (down, engaged, the tackler
 * after the whistle) change a figure. Not a tuning: the absence of one.
 */
export const STILL_POSES: PlayersCfg = { sectors: 4, strideYards: 1, hysteresisDeg: 0, minSpeedYps: Infinity, poseWindowMs: Infinity, backpedalDeg: 0, backpedalMaxYps: Infinity, throwHoldMs: 0, facingStepMs: 16 };

/** A heading's angle (degrees, 0 up the field, clockwise) of a vector in field yards (x across, y downfield). */
export function headingOf(v: Pt): number {
  const deg = (Math.atan2(v.x, v.y) * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
}

/** The angle between two headings, 0 to 180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** The nearest of the four facings to a heading (sectors centered on up, right, down and left). */
export function sectorOf(heading: number): Facing4 {
  return FACINGS[Math.round(heading / 90) % 4] as Facing4;
}

const centerOf = (f: Facing4): number => FACINGS.indexOf(f) * 90;

/** Facing rule 6's hysteresis: the facing turns only once the heading is more than 45 + hysteresisDeg from its sector's center. */
export function turnWithHysteresis(current: Facing4, heading: number, hysteresisDeg: number): Facing4 {
  return angleBetween(heading, centerOf(current)) > 45 + hysteresisDeg ? sectorOf(heading) : current;
}

/** His side's forward: the offense attacks up (N), the defense down (S). */
const forwardOf = (side: "O" | "X"): Facing4 => (side === "O" ? "N" : "S");
/** Straight back from his side's forward, as a heading. */
const backHeading = (side: "O" | "X"): number => (side === "O" ? 180 : 0);

/** One mark's measures on his drawn keys, precomputed once. */
interface MarkTrack {
  readonly mark: TLMark;
  /** Path length from the first key to each key, yards (respots add nothing). */
  readonly cum: Float64Array;
  /** Sample times at which his sampled facing changes, and the facing from each. */
  readonly times: number[];
  readonly facings: Facing4[];
}

export interface PoseTrack {
  readonly tl: Timeline;
  readonly cfg: PlayersCfg;
  readonly marks: ReadonlyMap<string, MarkTrack>;
}

/** The last key index at or before t (-1 before the first key). */
function segAt(keys: readonly Key[], t: number): number {
  if (keys.length === 0 || t < (keys[0] as Key).t) return -1;
  let lo = 0;
  let hi = keys.length - 1;
  if (t >= (keys[hi] as Key).t) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((keys[mid] as Key).t <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The drawn velocity at t, yards per second of timeline time at 1x: the slope of the key segment he is on (0 held, before his first key and after his last, and across a respot). */
export function velocityAt(keys: readonly Key[], t: number): Pt {
  const i = segAt(keys, t);
  if (i < 0 || i >= keys.length - 1) return { x: 0, y: 0 };
  const a = keys[i] as Key;
  const b = keys[i + 1] as Key;
  const dt = b.t - a.t;
  if (dt < JUMP_MS) return { x: 0, y: 0 };
  return { x: ((b.x - a.x) / dt) * 1000, y: ((b.y - a.y) / dt) * 1000 };
}

function cumulative(keys: readonly Key[]): Float64Array {
  const cum = new Float64Array(keys.length);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1] as Key;
    const b = keys[i] as Key;
    cum[i] = (cum[i - 1] as number) + (b.t - a.t < JUMP_MS ? 0 : Math.hypot(b.x - a.x, b.y - a.y));
  }
  return cum;
}

/** Path length along his keys from the first key to t, yards. */
function distAt(keys: readonly Key[], cum: Float64Array, t: number): number {
  const i = segAt(keys, t);
  if (i < 0) return 0;
  const a = keys[i] as Key;
  const b = keys[i + 1];
  if (b === undefined || b.t - a.t < JUMP_MS) return cum[i] as number;
  const p = at(keys, t);
  return (cum[i] as number) + Math.hypot(p.x - a.x, p.y - a.y);
}

/** Facing rule 8: before his first move, toward the line of scrimmage; exactly on it, his side's forward. */
function initialFacing(m: TLMark, los: number): Facing4 {
  const y = m.keys[0]?.y ?? los;
  return y < los ? "N" : y > los ? "S" : forwardOf(m.side);
}

/** The facing toward a point from another, or null when they are too close to tell. */
function toward(from: Pt, to: Pt): Facing4 | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.hypot(dx, dy) < NEAR_YARDS ? null : sectorOf(headingOf({ x: dx, y: dy }));
}

/**
 * `netSpeed(t)`: the straight-line distance between his drawn positions at t - poseWindowMs / 2 and
 * t + poseWindowMs / 2 over the window, yards per second (a time outside his keys holds the end key).
 */
function netSpeedAt(keys: readonly Key[], cfg: PlayersCfg, t: number): number {
  const w = cfg.poseWindowMs;
  if (!(w > 0) || !Number.isFinite(w)) return 0;
  const a = at(keys, t - w / 2);
  const b = at(keys, t + w / 2);
  return (Math.hypot(b.x - a.x, b.y - a.y) / w) * 1000;
}

/**
 * `moving(t)` (lead 2026-12-13, pose ruling 1): both his drawn speed and his net speed over
 * poseWindowMs reach minSpeedYps. The first stops a run step after he has stopped; the second keeps
 * back-and-forth wobble, the idle sway included, from counting as movement.
 */
function isMoving(keys: readonly Key[], cfg: PlayersCfg, t: number, speed: number): boolean {
  return speed >= cfg.minSpeedYps && netSpeedAt(keys, cfg, t) >= cfg.minSpeedYps;
}

/**
 * The drop window (lead 2026-12-13, pose ruling 2): only when the timeline has a passer, from the snap
 * to the release (or the whistle, on a sack). Every mark on both sides is in it; outside it nobody backpedals.
 */
function inDropWindow(tl: Timeline, t: number): boolean {
  if (!tl.marks.some((m) => m.roles.includes("passer"))) return false;
  return t >= tl.snapAt && t < (tl.throw?.t ?? tl.liveEnd);
}

/**
 * Facing rules 2 to 4 and 4a, evaluated at t (never sampled): the throw, the engaged window, the
 * tackler or sacker after the whistle, and the set (his side's forward). Null when none applies (or
 * applies with no direction).
 */
function forcedFacing(tl: Timeline, cfg: PlayersCfg, m: TLMark, t: number, partners: ReadonlyMap<string, TLMark>): Facing4 | null {
  const id = m.playerId;
  const th = tl.throw;
  if (th !== undefined && th.player === id && t >= th.t && t < th.t + cfg.throwHoldMs) return toward(at(m.keys, th.t), th.to);
  const e = m.engaged;
  if (e !== undefined && t >= e.from && t < e.to) {
    const p = e.partner === null ? undefined : partners.get(e.partner);
    return p === undefined ? forwardOf(m.side) : (toward(at(m.keys, t), at(p.keys, t)) ?? null);
  }
  if (t >= tl.liveEnd && tl.holder !== null && tl.holder !== id && (m.roles.includes("tackler") || m.roles.includes("sacker"))) {
    const h = partners.get(tl.holder);
    if (h !== undefined) return toward(at(m.keys, tl.liveEnd), at(h.keys, tl.liveEnd));
  }
  // 4a. Set: in the set pose he faces his side's forward (D6 item 1); hysteresis resumes from it at the snap.
  if (t >= tl.setAt && t < tl.snapAt) {
    const v = velocityAt(m.keys, t);
    if (!isMoving(m.keys, cfg, t, Math.hypot(v.x, v.y))) return forwardOf(m.side);
  }
  return null;
}

/** Facing rule 5 and pose rule 5, for a player who is moving: inside the drop window, slower than backpedalMaxYps, within backpedalDeg of straight back. */
function backpedals(tl: Timeline, cfg: PlayersCfg, side: "O" | "X", v: Pt, speed: number, t: number): boolean {
  // A speed read off the keys carries float noise: one drawn at exactly backpedalMaxYps counts as at it (1e-9).
  return speed < cfg.backpedalMaxYps - 1e-9 && angleBetween(headingOf(v), backHeading(side)) <= cfg.backpedalDeg && inDropWindow(tl, t);
}

/** Every mark by id (the partners and the holder are looked up in it). */
function byId(tl: Timeline): Map<string, TLMark> {
  return new Map(tl.marks.map((m) => [m.playerId, m]));
}

/**
 * The pose track (built once per timeline): each mark's cumulative path length and his sampled
 * facing, every facingStepMs from 0 to tl.total, stored where it changes. `only`: just these marks.
 */
export function poseTrack(tl: Timeline, cfg: PlayersCfg, only?: ReadonlySet<string>): PoseTrack {
  if (cfg.sectors !== 4) throw new Error(`players.sectors is ${cfg.sectors}: only 4 facings are drawn in this build`);
  const all = byId(tl);
  const marks = new Map<string, MarkTrack>();
  const step = Math.max(1, cfg.facingStepMs);
  for (const m of tl.marks) {
    if (only !== undefined && !only.has(m.playerId)) continue;
    let cur = initialFacing(m, tl.los);
    const times = [0];
    const facings: Facing4[] = [cur];
    const n = Math.floor(tl.total / step);
    for (let i = 0; i <= n; i++) {
      const t = i * step;
      const f = forcedFacing(tl, cfg, m, t, all);
      let next = cur;
      if (f !== null) next = f;
      else {
        const v = velocityAt(m.keys, t);
        const speed = Math.hypot(v.x, v.y);
        if (speed >= NEAR_SPEED && isMoving(m.keys, cfg, t, speed)) next = backpedals(tl, cfg, m.side, v, speed, t) ? forwardOf(m.side) : turnWithHysteresis(cur, headingOf(v), cfg.hysteresisDeg);
      }
      if (next !== cur) {
        cur = next;
        if (times[times.length - 1] === t) facings[facings.length - 1] = cur;
        else {
          times.push(t);
          facings.push(cur);
        }
      }
    }
    marks.set(m.playerId, { mark: m, cum: cumulative(m.keys), times, facings });
  }
  return { tl, cfg, marks };
}

const TRACKS = new WeakMap<Timeline, { readonly cfg: PlayersCfg; readonly track: PoseTrack }>();

/** poseTrack, built once per timeline and data block and kept beside the timeline. */
export function poseTrackFor(tl: Timeline, cfg: PlayersCfg): PoseTrack {
  const hit = TRACKS.get(tl);
  if (hit !== undefined && hit.cfg === cfg) return hit.track;
  const track = poseTrack(tl, cfg);
  TRACKS.set(tl, { cfg, track });
  return track;
}

/** His sampled facing at the last sample at or before t. */
function sampledFacing(mt: MarkTrack, t: number): Facing4 {
  const ts = mt.times;
  let lo = 0;
  let hi = ts.length - 1;
  if (t >= (ts[hi] as number)) return mt.facings[hi] as Facing4;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((ts[mid] as number) <= t) lo = mid;
    else hi = mid;
  }
  return mt.facings[lo] as Facing4;
}

/**
 * One player's facing and pose at t (docs/specs/m2-8bit-players.md, the two precedence lists). A
 * player the track doesn't hold stands facing up.
 */
export function poseAt(track: PoseTrack, playerId: string, t: number): Pose {
  const mt = track.marks.get(playerId);
  if (mt === undefined) return { facing: "N", pose: "stand", cell: "pass" };
  const { tl, cfg } = track;
  const m = mt.mark;
  const forced = forcedFacing(tl, cfg, m, t, partnersOf(track));
  const facing = forced ?? sampledFacing(mt, t);
  // 1. Down: the engine named his tackler or sacker, from the whistle.
  const dn = tl.down;
  if (dn !== undefined && dn.player === playerId && t >= dn.t) return { facing, pose: "down", cell: "down", downHead: dn.head };
  // 2. Throw: the passer, for throwHoldMs from the release.
  const th = tl.throw;
  if (th !== undefined && th.player === playerId && t >= th.t && t < th.t + cfg.throwHoldMs) return { facing, pose: "throw", cell: "throw" };
  // 3. Engaged: inside his window, the drive step while the engine moves the pair.
  const e = m.engaged;
  if (e !== undefined && t >= e.from && t < e.to) {
    const d = distAt(m.keys, mt.cum, t) - distAt(m.keys, mt.cum, e.from);
    return { facing, pose: "engaged", cell: Math.floor(d / cfg.strideYards + 1e-9) % 2 === 1 ? "engaged2" : "engaged1" };
  }
  const v = velocityAt(m.keys, t);
  const speed = Math.hypot(v.x, v.y);
  const moving = isMoving(m.keys, cfg, t, speed);
  // 4. Set: from the set to the snap, while not moving.
  if (t >= tl.setAt && t < tl.snapAt && !moving) return { facing, pose: "set", cell: "set" };
  if (moving) {
    const step = Math.floor(distAt(m.keys, mt.cum, t) / cfg.strideYards + 1e-9);
    // 5. Backpedal: the run grids in reverse, only inside the drop window.
    if (backpedals(tl, cfg, m.side, v, speed, t)) return { facing, pose: "backpedal", cell: CYCLE[(4 - (step % 4)) % 4] as PoseCell };
    // 6. Run: the step from the distance covered.
    return { facing, pose: "run", cell: CYCLE[step % 4] as PoseCell };
  }
  // 7. Stand: the pass grid.
  return { facing, pose: "stand", cell: "pass" };
}

/** The spec's `moving(t)` for one player on a track (tests read it rather than re-derive it). */
export function movingAt(track: PoseTrack, playerId: string, t: number): boolean {
  const mt = track.marks.get(playerId);
  if (mt === undefined) return false;
  const v = velocityAt(mt.mark.keys, t);
  return isMoving(mt.mark.keys, track.cfg, t, Math.hypot(v.x, v.y));
}

/** The drop window at t on a timeline (pose ruling 2). */
export function dropWindowAt(tl: Timeline, t: number): boolean {
  return inDropWindow(tl, t);
}

const PARTNERS = new WeakMap<PoseTrack, Map<string, TLMark>>();
function partnersOf(track: PoseTrack): Map<string, TLMark> {
  let p = PARTNERS.get(track);
  if (p === undefined) {
    p = byId(track.tl);
    PARTNERS.set(track, p);
  }
  return p;
}

/** One mark's facing at t without the down pose (Timeline.down's head reads it at the whistle). */
export function facingAt(tl: Timeline, cfg: PlayersCfg, playerId: string, t: number): Facing4 | null {
  const track = poseTrack(tl, cfg, new Set([playerId]));
  return track.marks.has(playerId) ? poseAt(track, playerId, t).facing : null;
}
