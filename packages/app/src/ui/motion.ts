// The motion builder (docs/specs/m2-play-calling-and-motion.md, Motion): turns waypoints and the
// engine's anchors into dense keys, every 25 ms, that already carry acceleration, rounded breaks,
// reaction, pursuit and the settle. Pure: no Rng, no DOM, no clock. at() stays linear between
// keys, so every drawn frame is a frame the tests check.

import { atan2 } from "./atan2";

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface Key extends Pt {
  readonly t: number;
  /** Inside a designed break or cut arc (a fillet), where the governor allows breakLateralAccel. */
  readonly arc?: true;
}

export const FIELD_WIDTH = 53.3;
export const MID_X = FIELD_WIDTH / 2;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const clampX = (x: number): number => Math.max(0, Math.min(FIELD_WIDTH, x));

/** Times from t0 to t1: t0, the multiples of `step` between, and t1. */
export function grid(t0: number, t1: number, step: number): number[] {
  const out = [t0];
  for (let t = Math.floor(t0 / step) * step + step; t < t1 - 1e-6; t += step) out.push(t);
  if (t1 > t0 + 1e-6) out.push(t1);
  return out;
}

/** Position on piecewise-linear keys at time t (held before the first and after the last). */
export function at(keys: readonly Key[], t: number): Pt {
  const first = keys[0];
  if (first === undefined) return { x: MID_X, y: 0 };
  if (t <= first.t) return { x: first.x, y: first.y };
  const last = keys[keys.length - 1] as Key;
  if (t >= last.t) return { x: last.x, y: last.y };
  let lo = 0;
  let hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((keys[mid] as Key).t <= t) lo = mid;
    else hi = mid;
  }
  const a = keys[lo] as Key;
  const b = keys[hi] as Key;
  const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/**
 * at() on one key list read at times that mostly rise (speed, round 12): it starts its search from the
 * segment it found last. The segment is the same one at()'s search finds (the last key at or before t),
 * and the arithmetic is at()'s, so every answer is exactly at()'s.
 */
export function cursorAt(keys: readonly Key[]): (t: number) => Pt {
  let lo = 0;
  return (t: number): Pt => {
    // A NaN t reads exactly as at() does (on a single-key list the segment walk below has no segment 1).
    if (t !== t) return at(keys, t);
    const first = keys[0];
    if (first === undefined) return { x: MID_X, y: 0 };
    if (t <= first.t) return { x: first.x, y: first.y };
    const n = keys.length;
    const last = keys[n - 1] as Key;
    if (t >= last.t) return { x: last.x, y: last.y };
    // Wanted: keys[lo].t <= t < keys[lo + 1].t (lo + 1 <= n - 1). NaN is handled above.
    {
      if (lo > n - 2) lo = n - 2;
      let k = 0;
      while (lo > 0 && (keys[lo] as Key).t > t && k < 4) {
        lo--;
        k++;
      }
      k = 0;
      while ((keys[lo + 1] as Key).t <= t && k < 4) {
        lo++;
        k++;
      }
      if ((keys[lo] as Key).t > t || (keys[lo + 1] as Key).t <= t) {
        let a = 0;
        let b = n - 1;
        while (b - a > 1) {
          const mid = (a + b) >> 1;
          if ((keys[mid] as Key).t <= t) a = mid;
          else b = mid;
        }
        lo = a;
      }
    }
    const ka = keys[lo] as Key;
    const kb = keys[lo + 1] as Key;
    const f = kb.t === ka.t ? 1 : (t - ka.t) / (kb.t - ka.t);
    return { x: ka.x + (kb.x - ka.x) * f, y: ka.y + (kb.y - ka.y) * f };
  };
}

export interface FilletOpts {
  readonly roundRadius: number;
  readonly sharpRadius: number;
  readonly sharpDeg: number;
  /** Speed through a round and a sharp break, as a share of the leg's speed (motion.json). */
  readonly roundPace: number;
  readonly sharpPace: number;
  /** The plant: speed ramps down over plantYards before a break and back up over reaccelYards after. */
  readonly plantYards: number;
  readonly reaccelYards: number;
}

/**
 * Joins waypoints with circular fillets: a round break (at most `sharpDeg`) gets the round radius
 * and the round pace, a sharp break the sharp radius and the sharp pace. Returns a dense polyline
 * with a speed factor for each segment and, for each segment, the index of the waypoint whose break
 * it belongs to (-1 on a straight). `kinds` says which breaks are sharp (by waypoint) where that is not
 * read from the turn itself.
 */
export function fillet(points: readonly Pt[], o: FilletOpts, kinds?: readonly (boolean | undefined)[]): { pts: Pt[]; speed: number[]; arc: number[] } {
  const kept = points.map((_, i) => i).filter((i) => i === 0 || dist(points[i] as Pt, points[i - 1] as Pt) > 1e-6);
  const p = kept.map((i) => points[i] as Pt);
  if (p.length < 3) return { pts: [...p], speed: p.length > 1 ? [1] : [], arc: p.length > 1 ? [-1] : [] };
  const pts: Pt[] = [p[0] as Pt];
  const speed: number[] = [];
  const arc: number[] = [];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1] as Pt;
    const b = p[i] as Pt;
    const c = p[i + 1] as Pt;
    const u = { x: (a.x - b.x) / dist(a, b), y: (a.y - b.y) / dist(a, b) };
    const v = { x: (c.x - b.x) / dist(b, c), y: (c.y - b.y) / dist(b, c) };
    const inner = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    const turnDeg = 180 - (inner * 180) / Math.PI;
    const sharp = kinds?.[kept[i] as number] ?? turnDeg > o.sharpDeg;
    const want = sharp ? o.sharpRadius : o.roundRadius;
    const tanLen = Math.min(want / Math.tan(inner / 2), dist(a, b) / 2, dist(b, c) / 2);
    if (!Number.isFinite(tanLen) || tanLen < 1e-3 || turnDeg < 1) {
      speed.push(1);
      arc.push(-1);
      pts.push(b);
      continue;
    }
    const p1 = { x: b.x + u.x * tanLen, y: b.y + u.y * tanLen };
    const p2 = { x: b.x + v.x * tanLen, y: b.y + v.y * tanLen };
    speed.push(1);
    arc.push(-1);
    pts.push(p1);
    // A quadratic through the corner approximates the arc well at these sizes.
    const n = 6;
    for (let k = 1; k <= n; k++) {
      const s = k / n;
      const q = { x: (1 - s) * (1 - s) * p1.x + 2 * (1 - s) * s * b.x + s * s * p2.x, y: (1 - s) * (1 - s) * p1.y + 2 * (1 - s) * s * b.y + s * s * p2.y };
      speed.push(sharp ? o.sharpPace : o.roundPace);
      arc.push(i);
      pts.push(q);
    }
  }
  speed.push(1);
  arc.push(-1);
  pts.push(p[p.length - 1] as Pt);
  return { pts, speed, arc };
}

export interface DriveOpts {
  readonly accelMs: number;
  readonly decelMs: number;
  readonly restStart: boolean;
  readonly restEnd: boolean;
  readonly keyMs: number;
  readonly fillet?: FilletOpts;
  /**
   * Natural motion (NM6): with restStart false, the speed he arrives with (yards per ms); he ramps
   * from it to the leg's cruise. Absent: he starts at the cruise, as before.
   */
  readonly v0?: number;
}

/**
 * A speed ramp from 0 to 1 over x in [0, 1] whose acceleration is a trapezoid: it rises over the
 * first RISE share and falls over the last, so the jerk is bounded (natural motion, NM6). The
 * mean is 1/2, like a linear ramp; the peak acceleration is 1 / (1 - RISE).
 */
const RISE = 0.1;
const ACC = 1 / (1 - RISE);
/** A ramp lasts this many times the linear one, so its peak acceleration is the old one's. */
export const RAMP = ACC;
export function rampSpeed(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x < RISE) return (ACC * x * x) / (2 * RISE);
  if (x > 1 - RISE) return 1 - (ACC * (1 - x) * (1 - x)) / (2 * RISE);
  return ACC * (x - RISE / 2);
}
/** The integral of rampSpeed from 0 to x. */
export function rampDist(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return x - 0.5;
  if (x < RISE) return (ACC * x * x * x) / (6 * RISE);
  if (x > 1 - RISE) return x - 0.5 + rampDist(1 - x);
  return (ACC * RISE * RISE) / 6 + (ACC * ((x - RISE / 2) ** 2 - (RISE * RISE) / 4)) / 2;
}

/**
 * Moves along the waypoints from t0 to t1, arriving exactly at t1: from rest (or from `v0`) over a
 * smooth ramp, to rest over a smooth ramp when restEnd, slower through breaks. Keys on the global
 * grid; keys inside a fillet arc carry `arc`.
 */
export function drive(points: readonly Pt[], t0: number, t1: number, o: DriveOpts): Key[] {
  const start = points[0] ?? { x: MID_X, y: 0 };
  if (points.length < 2 || t1 <= t0) return [{ t: t0, ...start }];
  const f = o.fillet === undefined ? { pts: [...points], speed: points.slice(1).map(() => 1), arc: points.slice(1).map(() => -1) } : fillet(points, o.fillet);
  const eff: number[] = [0];
  for (let i = 1; i < f.pts.length; i++) eff.push((eff[i - 1] as number) + dist(f.pts[i - 1] as Pt, f.pts[i] as Pt) / Math.max(0.2, f.speed[i - 1] ?? 1));
  const total = eff[eff.length - 1] as number;
  const T = t1 - t0;
  // Speeds as a share of the whole leg per ms: u0 at the start, u at the cruise.
  const u0 = o.restStart || o.v0 === undefined || total < 1e-9 ? 0 : o.v0 / total;
  const keepStart = !o.restStart && o.v0 === undefined;
  /**
   * The speed change and the stop squeezed into a leg too short for both. Usually both shrink by the
   * same share. A moving start into a stop (restEnd with a start speed) gives the stop the larger
   * share, so he eases to rest on the last point rather than braking hard at the end. On any leg
   * with a start speed, the speed change is capped so the cruise never goes backward
   * (u0 x a / 2 < 1): the start speed is kept, so the speed stays continuous (code review, 2026-11-16).
   */
  const fit = (a0: number, d0: number): [number, number] => {
    let a1 = a0;
    let d1 = d0;
    if (a1 + d1 > T) {
      if (o.restEnd && u0 > 0) {
        const w = 0.5 * a1;
        a1 = (T * w) / Math.max(1e-12, w + d1);
        d1 = T - a1;
      } else {
        const k = T / (a1 + d1);
        a1 *= k;
        d1 *= k;
      }
    }
    if (u0 > 0 && (u0 * a1) / 2 > 0.98) a1 = 1.96 / u0;
    return [a1, d1];
  };
  let d = o.restEnd ? RAMP * o.decelMs : 0;
  let a = 0;
  let u = 1 / T;
  for (let it = 0; it < 6; it++) {
    a = keepStart ? 0 : (RAMP * o.accelMs * Math.abs(u - u0)) / Math.max(u, u0, 1e-12);
    let dd: number;
    [a, dd] = fit(a, d);
    u = (1 - (u0 * a) / 2) / Math.max(1e-9, T - a / 2 - dd / 2);
    if (it === 5) d = dd;
  }
  [a, d] = fit(a, d);
  const frac = (tau: number): number => {
    if (tau <= 0) return 0;
    if (tau >= T) return 1;
    if (a > 0 && tau < a) return u0 * tau + (u - u0) * a * rampDist(tau / a);
    const s1 = keepStart ? 0 : (u0 * a) / 2 + (u * a) / 2;
    if (d > 0 && tau > T - d) {
      const y = (tau - (T - d)) / d;
      return s1 + u * (T - d - a) + u * d * (y - rampDist(y));
    }
    return s1 + u * (tau - a);
  };
  return grid(t0, t1, o.keyMs).map((t) => {
    if (total < 1e-9) return { t, ...start };
    const e = Math.min(1, Math.max(0, frac(t - t0))) * total;
    let i = 1;
    while (i < eff.length - 1 && (eff[i] as number) < e) i++;
    const e0 = eff[i - 1] as number;
    const e1 = eff[i] as number;
    const s = e1 === e0 ? 1 : (e - e0) / (e1 - e0);
    const p0 = f.pts[i - 1] as Pt;
    const p1 = f.pts[i] as Pt;
    const k = { t, x: p0.x + (p1.x - p0.x) * s, y: p0.y + (p1.y - p0.y) * s };
    return (f.arc[i - 1] ?? -1) >= 0 ? { ...k, arc: true as const } : k;
  });
}

/**
 * The same run, slowed to end at `t1`: unchanged up to `from` (with `keepBefore` its own keys there, else put on the grid), then its clock eases over at most `easeMs` to the
 * one rate that ends it there. Every place is kept and it is never faster than it was at that place.
 */
export function stretch(keys: readonly Key[], from: number, t1: number, keyMs: number, easeMs: number, keepBefore = false): Key[] {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (first === undefined || last === undefined || t1 <= last.t + 1e-9) return [...keys];
  const f0 = Math.min(Math.max(from, first.t), last.t);
  const was = last.t - f0;
  const now = t1 - f0;
  const w = Math.max(1e-6, Math.min(easeMs, was));
  const drop = (now - was) / (now - w / 2);
  /** The old time shown at t: the clock's rate eases from 1 to 1 - drop. */
  const old = (t: number): number => {
    const u = t - f0;
    if (u <= 0) return t;
    const x = Math.min(1, u / w);
    const eased = w * (x * x * x - (x * x * x * x) / 2) + Math.max(0, u - w);
    return f0 + u - drop * eased;
  };
  let i = 0;
  // keepBefore: his keys before `from` stay as they are (not put on the grid), so a place between them doesn't move.
  const head = keepBefore ? [...keys.filter((q) => q.t < f0 - 1e-9), { t: f0, ...at(keys, f0) }] : [];
  const ts = keepBefore ? grid(f0, t1, keyMs).slice(1) : grid(first.t, t1, keyMs);
  return [...head, ...ts.map((t) => {
    const o = t >= t1 - 1e-9 ? last.t : old(t);
    while (i < keys.length - 1 && (keys[i + 1] as Key).t <= o + 1e-9) i++;
    const q = { t, ...at(keys, o) };
    return (keys[i] as Key).arc === true ? { ...q, arc: true as const } : q;
  })];
}

/** Joins key runs in time order, dropping a run's first key where it repeats the previous run's last time. */
export function join(...runs: readonly (readonly Key[])[]): Key[] {
  const out: Key[] = [];
  for (const r of runs)
    for (const k of r) {
      const last = out[out.length - 1];
      if (last !== undefined && k.t <= last.t + 1e-9) {
        if (Math.abs(k.t - last.t) < 1e-9) out[out.length - 1] = k;
        continue;
      }
      out.push(k);
    }
  return out;
}

export interface PursueOpts {
  readonly start: Pt;
  /** Velocity at t0 in yards per ms, from the mark's motion before the read. */
  readonly vel: Pt;
  readonly t0: number;
  readonly t1: number;
  readonly ball: (t: number) => Pt;
  readonly topSpeed: number;
  readonly accelMs: number;
  readonly leadMs: number;
  readonly turnDegPerS: number;
  readonly ring: number;
  readonly brakeYards: number;
  /**
   * The carrier's lane: stay out of a half-width band along his next `corridorMs` of path. With `ease`
   * a man in it is moved toward its edge at no more than his top speed; else he is placed there at once.
   */
  readonly corridor?: { readonly half: number; readonly ms: number; readonly ease?: boolean };
  /** Yards added to the corridor's half-width at a point of the lane (a kick return's cut-invariant band); none when absent. */
  readonly corridorExtra?: (p: Pt) => number;
  /** The ring moves him at most his top speed a key (the default since 2026-11-28; ringFix keeps an unnamed mark off the ring after); false places him outside it at once. */
  readonly ringCap?: boolean;
  /** Never go below this y (a DL past the OL he faced) or above it (an OL). */
  readonly minY?: number;
  readonly maxY?: number;
  readonly keyMs: number;
  /** Natural motion (NM6): turns are limited to this lateral acceleration (yards per ms per ms). */
  readonly lateral?: number;
  /** Natural motion: false leaves the ring to the governor's slide (it still brakes for it). */
  readonly hardRing?: boolean;
  /** The ring at t when it changes (the flight ring while the ball is in the air, NM-Open 1); else `ring`. */
  readonly ringAt?: (t: number) => number;
  /** An offset added to the point he steers for, from where he is (kickoff coverage contains beside the carrier, KR9); none when absent. */
  readonly aim?: (t: number, at: Pt) => Pt;
  /**
   * Where the key at t reads the ball to be at a later time u (his lead and the lane ahead); `ball` when
   * absent. TM6b.3: on a play whose whistle was extended, keys up to F read the extension-off ball.
   */
  readonly ahead?: (t: number, u: number) => Pt;
  /** TM6b (Joseph, 2026-11-28, "ease them"): after `at` his speed eases to `top` (yd/s), his own pace, at his own deceleration. */
  readonly ease?: { readonly at: number; readonly top: number };
  /** F1 (docs/specs/m2-motion-playtest-fixes.md): the fan, the escort and the give-up, after the read and only for open-field pursuit; none when absent. */
  readonly spread?: PursueSpread;
}

/**
 * F1, pile-up and single file (docs/specs/m2-motion-playtest-fixes.md, designed): what pursuit adds when
 * the ball has a carrier. The carrier's track is read from the ball's place at t and at t + leadMs.
 */
export interface PursueSpread {
  /** At t: -1 the other team holds the ball (he pursues), 1 his own team (he escorts), 0 nobody holds it (in the air, loose). */
  readonly role: (t: number) => -1 | 0 | 1;
  /** Pursuit: his own signed offset off the carrier's track (yards, + to the left of it), never wider than he stood outside the ring when the chase began. */
  readonly fan: number;
  /** Far behind, he steers for his lane this far ahead of where he is (or as far as he is off his lane, if more). */
  readonly widenYards: number;
  /** Escort: he steers this far to the side of the carrier's track he is on (`sign` when he is on it), and this far ahead of the carrier's lead point (negative: behind it). */
  readonly escortYards: number;
  readonly escortAlong: number;
  readonly sign: -1 | 1;
  /**
   * Behind by gapYards past the ring and not gaining for afterMs: his pace eases to `jog` (yd/s: jogShare x his
   * own top) over easeMs, then stays there; a pace already at or under it is kept. It only ever slows him.
   */
  readonly giveUp?: { readonly gapYards: number; readonly afterMs: number; readonly easeMs: number; readonly jog: number };
  /**
   * Escort: the carrier's track behind him, read from the ball alone (every 4 keys from leadMs behind him, nearer
   * his ring keeps them off, back to `from(t)`, where his hold began; null: no hold), which he keeps `yards` off:
   * never in his wake (the hard ring still wins).
   */
  readonly wake?: { readonly yards: number; readonly from: (t: number) => number | null };
}

/**
 * Pursuit after the read: steer toward where the ball will be `leadMs` ahead, turning at most
 * turnDegPerS, slowing as the ring nears, never inside the ring or the carrier's lane.
 */
export function pursue(o: PursueOpts): Key[] {
  const dt = o.keyMs;
  let x = o.start.x;
  let y = o.start.y;
  let speed = Math.hypot(o.vel.x, o.vel.y) * 1000;
  let heading = speed > 1e-6 ? Math.atan2(o.vel.y, o.vel.x) : Math.atan2(o.ball(o.t0).y - y, o.ball(o.t0).x - x);
  const out: Key[] = [{ t: o.t0, x, y }];
  const maxTurn = ((o.turnDegPerS * Math.PI) / 180) * (dt / 1000);
  const accel = (o.topSpeed / Math.max(1, o.accelMs)) * dt;
  const ball = o.ball;
  const look: (t: number, u: number) => Pt = o.ahead ?? ((_t, u) => ball(u));
  const sp = o.spread;
  // F1: the carrier's last readable direction, the escort's side, the give-up's start and his distances to the ball.
  let dir: Pt | null = null;
  let escortSide: -1 | 1 | null = null;
  let fanCap: number | null = null;
  let gaveUp: number | null = null;
  const gaps: number[] = [];
  const back = sp?.giveUp === undefined ? 0 : Math.max(1, Math.round(sp.giveUp.afterMs / dt));
  for (const t of grid(o.t0, o.t1, dt).slice(1)) {
    const step = (t - (out[out.length - 1] as Key).t) / 1000;
    const tb = look(t, Math.min(t + o.leadMs, o.t1));
    const off = o.aim?.(t, { x, y });
    let tgt = off === undefined ? tb : { x: clampX(tb.x + off.x), y: tb.y + off.y };
    // TM6b's ease (after its `at`) is his own jog at the ball: no fan, escort or give-up then.
    const easing = o.ease !== undefined && t > o.ease.at + 1e-9;
    const role = sp === undefined || easing ? 0 : sp.role(t);
    if (sp !== undefined && off === undefined) {
      const b0 = o.ball(t);
      const cl = Math.hypot(tb.x - b0.x, tb.y - b0.y);
      // His track's direction where the carrier moves (a 0.3 yd look ahead at least), else the last one read.
      if (cl > 0.3) dir = { x: (tb.x - b0.x) / cl, y: (tb.y - b0.y) / cl };
      if (role !== 1) escortSide = null;
      if (dir !== null && role !== 0) {
        const nx = -dir.y;
        const ny = dir.x;
        let lane: number;
        let along = 0;
        if (role === -1) {
          // Pursuit: his own lane at any distance (the ring keeps him off the ball), but never wider than he stood
          // outside the ring when he took up the chase, so nobody runs off the ball to take it.
          fanCap ??= Math.max(0, Math.hypot(x - b0.x, y - b0.y) - (o.ringAt?.(t) ?? o.ring));
          lane = Math.sign(sp.fan) * Math.min(Math.abs(sp.fan), fanCap);
        } else {
          // Escort: beside the carrier's track on the side he is on, his own way out from it and ahead of or
          // behind the carrier's lead point (escortAlong), never in his wake.
          if (escortSide === null) {
            const c = (x - b0.x) * nx + (y - b0.y) * ny;
            escortSide = Math.abs(c) > 1e-6 ? (c > 0 ? 1 : -1) : sp.sign;
          }
          lane = escortSide * sp.escortYards;
          along = sp.escortAlong;
        }
        // Far behind, he steers for his lane widenYards ahead of where he is, or as far ahead as he is off his lane
        // if that is more (never more than 45 degrees off the track), so he is in it soon and runs on in it, rather
        // than for the carrier's lead point, which a man far behind would close on only at the end. When that point
        // is within widenYards of the lead point, he steers for the lead point in his lane.
        const mine = (x - b0.x) * dir.x + (y - b0.y) * dir.y;
        const lead = (tb.x - b0.x) * dir.x + (tb.y - b0.y) * dir.y;
        const ahead = mine + Math.max(sp.widenYards, Math.abs((x - b0.x) * nx + (y - b0.y) * ny - lane));
        tgt = ahead + sp.widenYards < lead ? { x: clampX(b0.x + dir.x * (ahead + along) + nx * lane), y: b0.y + dir.y * (ahead + along) + ny * lane } : { x: clampX(tgt.x + nx * lane + dir.x * along), y: tgt.y + ny * lane + dir.y * along };
      }
    }
    // The plain-JS atan2: the same bits on every platform, so a target near straight behind turns him the same way (atan2.ts).
    const want = atan2(tgt.y - y, tgt.x - x);
    const diff = ((want - heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    // A player turns faster as he slows (he plants and turns), and slows when facing the wrong way.
    const slow = 1 - Math.min(1, speed / Math.max(1e-6, o.topSpeed));
    // speed is in yd/s here: the lateral limit (yd/ms^2) in yd/s^2 over the key, per yd/s.
    const turn = Math.min(maxTurn * (1 + 3 * slow), o.lateral === undefined || speed < 1e-6 ? Infinity : (o.lateral * 1e6 * (dt / 1000)) / speed);
    heading += Math.max(-turn, Math.min(turn, diff));
    const b = o.ball(t);
    const ringNow = o.ringAt?.(t) ?? o.ring;
    const gap = Math.hypot(b.x - x, b.y - y) - ringNow;
    const facing = Math.max(0.25, Math.cos(Math.min(Math.PI, Math.abs(diff))));
    const eased = o.ease !== undefined && t > o.ease.at + 1e-9;
    // Kept in this exact form (the same product, in the same order) so a pursuer with no ease draws byte for byte as before.
    let target = (eased ? Math.min(o.topSpeed, (o.ease as { top: number }).top) : o.topSpeed) * facing * Math.max(0, Math.min(1, gap / o.brakeYards));
    // An eased man already at the pile (inside the brake zone) keeps up with the ball moving away from him,
    // never faster than he would uneased (the spec, "Eased pursuers at the pile", 2026-11-30): the ease is
    // for men who can't get there, not for one the carrier would otherwise leave behind.
    if (eased && gap < o.brakeYards) {
      const tp = (out[out.length - 1] as Key).t;
      const bp = o.ball(tp);
      const d = Math.hypot(b.x - x, b.y - y);
      const away = d < 1e-9 || t - tp < 1e-9 ? 0 : (((b.x - bp.x) * (b.x - x) + (b.y - bp.y) * (b.y - y)) / d / (t - tp)) * 1000;
      target = Math.min(o.topSpeed * facing * Math.max(0, Math.min(1, gap / o.brakeYards)), Math.max(target, away));
    }
    const gu = sp?.giveUp;
    if (gu !== undefined) {
      // F1 give-up: behind by gapYards and not gaining over afterMs (his distance to the ball no less than it
      // was then), he eases to his jog over easeMs and stays at it, gradually, never a stop.
      const far = Math.hypot(b.x - x, b.y - y);
      gaps.push(far);
      const was = gaps.length > back ? (gaps[gaps.length - 1 - back] as number) : Infinity;
      if (gaveUp === null && role !== 0 && gap >= gu.gapYards && far >= was - 1e-9) gaveUp = t;
      if (gaveUp !== null && !easing) {
        const f = Math.max(0, Math.min(1, (t - gaveUp) / Math.max(1e-9, gu.easeMs)));
        const end = Math.min(o.topSpeed, gu.jog);
        const jog = o.topSpeed - (o.topSpeed - end) * f * f * (3 - 2 * f);
        // Only ever slower than he would run: his pace eases down to the jog, and the brake and his facing still slow him.
        target = gap >= o.brakeYards ? Math.min(target, jog) : target;
      }
      // PF-C15: off the pile (outside the ring and the brake), an open-field pursuer or escort moving at his jog or
      // faster never slows below it, whether he gave up or is turning back to the ball: he jogs through the turn
      // rather than walking it. One still below it (from rest) speeds up as he would, and his first turn onto the
      // ball (easeMs from his start) is his own, so a pursuer's first keys are the plain pursuit's (TM-C3).
      if (role !== 0 && !easing && gap >= o.brakeYards && t - o.t0 >= gu.easeMs) target = Math.max(target, Math.min(o.topSpeed, gu.jog, speed));
    }
    speed = speed < target ? Math.min(target, speed + accel) : Math.max(target, speed - 2 * accel);
    x += Math.cos(heading) * speed * step;
    y += Math.sin(heading) * speed * step;
    if (o.corridor !== undefined) {
      const lane: Pt[] = [b];
      for (let k = 1; k <= 5; k++) lane.push(look(t, Math.min(o.t1, t + (k * o.corridor.ms) / 5)));
      for (let i = 1; i < lane.length; i++) {
        const extra = o.corridorExtra === undefined ? 0 : Math.max(o.corridorExtra(lane[i - 1] as Pt), o.corridorExtra(lane[i] as Pt));
        const p = pushOutOfSegment({ x, y }, lane[i - 1] as Pt, lane[i] as Pt, o.corridor.half + extra);
        x = p.x;
        y = p.y;
      }
      const from = out[out.length - 1] as Key;
      const far = Math.hypot(x - from.x, y - from.y);
      if (o.corridor.ease === true && far > o.topSpeed * step) {
        x = from.x + ((x - from.x) / far) * o.topSpeed * step;
        y = from.y + ((y - from.y) / far) * o.topSpeed * step;
      }
    }
    const r = Math.hypot(x - b.x, y - b.y);
    if (r < ringNow && o.hardRing !== false) {
      const ux = r < 1e-9 ? (x <= MID_X ? -1 : 1) : (x - b.x) / r;
      const uy = r < 1e-9 ? 0 : (y - b.y) / r;
      x = b.x + ux * ringNow;
      y = b.y + uy * ringNow;
      const last = out[out.length - 1] as Key;
      const far = Math.hypot(x - last.x, y - last.y);
      if (o.ringCap !== false && far > o.topSpeed * step) {
        x = last.x + ((x - last.x) / far) * o.topSpeed * step;
        y = last.y + ((y - last.y) / far) * o.topSpeed * step;
      }
    }
    const wk = sp?.wake;
    if (sp !== undefined && wk !== undefined && role === 1 && wk.yards > 0) {
      // F1 escort: off the carrier's track behind him by `yards`, then back off the ring if that put him inside
      // it; the whole move from his last key stays within his top, as the ring's push does.
      const last = out[out.length - 1] as Key;
      const pts: Pt[] = [];
      const a = wk.from(t);
      if (a !== null) for (let u = t - o.leadMs; u >= a; u -= 4 * dt) pts.push(ball(u));
      for (let pass = 0; pass < 2; pass++) {
        for (const q of pts) {
          const dq = Math.hypot(x - q.x, y - q.y);
          if (dq >= wk.yards) continue;
          const ux = dq > 1e-9 ? (x - q.x) / dq : -Math.sin(heading) * sp.sign;
          const uy = dq > 1e-9 ? (y - q.y) / dq : Math.cos(heading) * sp.sign;
          x = q.x + ux * wk.yards;
          y = q.y + uy * wk.yards;
        }
        const rr = Math.hypot(x - b.x, y - b.y);
        if (rr < ringNow && o.hardRing !== false && rr > 1e-9) {
          x = b.x + ((x - b.x) / rr) * ringNow;
          y = b.y + ((y - b.y) / rr) * ringNow;
        }
      }
      const far = Math.hypot(x - last.x, y - last.y);
      if (far > o.topSpeed * step) {
        x = last.x + ((x - last.x) / far) * o.topSpeed * step;
        y = last.y + ((y - last.y) / far) * o.topSpeed * step;
      }
    }
    if (o.minY !== undefined) y = Math.max(o.minY, y);
    if (o.maxY !== undefined) y = Math.min(o.maxY, y);
    x = clampX(x);
    out.push({ t, x, y });
  }
  return out;
}

/** Moves p out of a band of half-width h around the segment a-b (perpendicular push). */
function pushOutOfSegment(p: Pt, a: Pt, b: Pt, h: number): Pt {
  const L = dist(a, b);
  if (L < 1e-6) return p;
  const ux = (b.x - a.x) / L;
  const uy = (b.y - a.y) / L;
  const s = (p.x - a.x) * ux + (p.y - a.y) * uy;
  if (s < 0 || s > L) return p;
  const nx = -uy;
  const ny = ux;
  const off = (p.x - a.x) * nx + (p.y - a.y) * ny;
  if (Math.abs(off) >= h) return p;
  const side = off === 0 ? (p.x <= MID_X ? -1 : 1) * Math.sign(nx || 1) : Math.sign(off);
  return { x: p.x + nx * (side * h - off), y: p.y + ny * (side * h - off) };
}

/**
 * How the ring's push is eased (spec revision 2026-11-28, natural motion A2): the push and the way
 * back are spread over keys so no key moves him farther than his own top speed allows, or than his
 * own motion when that is faster.
 */
export interface RingEase {
  /** His drawn speed limit, yards per ms (his top in timeline.ts's easeOf). */
  readonly vmax: number;
  /** F6, the catch's give (non-OOB completions): a key in (from, to] may move vmax x pace (natural.catchGive.pace). */
  readonly give?: { readonly from: number; readonly to: number; readonly pace: number };
  /** No key at or before this moves for a push after it (the key after the first at or after the event: the wobble reads a few ms ahead, R-C9 and TM-C4). */
  readonly lock: number;
  /**
   * Later events (a catch, a kick landing, a fumble, a pick-up: each hold's and flight's ends, ms): the
   * first key at or after each is never pulled by a later key either, so a push after
   * one of them moves no key before it (R-C9; round 6, code review 2026-11-30).
   */
  readonly locks?: readonly number[];
  /**
   * The catch pre-clear (docs/specs/m2-sideline-ring-fix.md, change 2; defenders on out-of-bounds plays
   * only): each flight [throw, catch]. In the last `windowMs` before a catch he keeps outside a ring at
   * the catch point, which grows from nothing `windowMs - rampMs` before it to the held ring `rampMs`
   * before it. The catch point is fixed at the throw, so no key before the throw reads it.
   */
  readonly catchClear?: { readonly flights: readonly (readonly [number, number])[]; readonly windowMs: number; readonly rampMs: number };
  /**
   * Keys from here on may be pulled toward a push (never pushed themselves before the ring's `from`), so
   * a step clear can start before the ring does (PF-C9: a kneel's or spike's center, from the snap). Absent: from `from`.
   */
  readonly pullFrom?: number;
  /**
   * PR-C10: while the ball lies loose (a fumble, neither held nor in the air), a lineman's push is the lesser of the
   * sideways one and the radial one, so a ball bouncing straight at him backs him off instead of throwing him aside.
   */
  readonly loose?: (t: number) => boolean;
}

/**
 * The ring fix's push for the linemen of an out-of-bounds play (docs/specs/m2-sideline-ring-fix.md,
 * change 1; designed, display only). Contract 3 is unchanged: only the way he is pushed to keep it.
 * Up to the read he is pushed sideways, but before that push would pin him within `edgeYards` of a
 * sideline on a ball carried toward it, he steps up or back off the ball's line instead (the depth
 * push). After the read a contact with a ball carried laterally takes the depth push. Every
 * placement slides along the field edge rather than off the field.
 */
export interface Across {
  /** The read (ms): no key at or before it moves for the pushes after it. */
  readonly read: number;
  /** The lane plus his ring (yd). */
  readonly edgeYards: number;
  /** The ball is carried laterally when it moves at least this far (yd) over one key, more across the field than up it. */
  readonly lateralYards: number;
  /** One key (ms): the ball is read now and this much earlier, never later. */
  readonly keyMs: number;
}

/** The ball's heading at t (a unit vector) when it is carried laterally there, from where it is now and one key earlier; else null. */
export function lateralHeading(ball: (t: number) => Pt, t: number, a: Across): Pt | null {
  const b = ball(t);
  const p = ball(t - a.keyMs);
  const hx = b.x - p.x;
  const hy = b.y - p.y;
  const hl = Math.hypot(hx, hy);
  if (hl < a.lateralYards || Math.abs(hx) <= Math.abs(hy)) return null;
  return { x: hx / hl, y: hy / hl };
}

/** Within `edgeYards` of a sideline. */
const nearEdge = (x: number, a: Across): boolean => Math.min(x, FIELD_WIDTH - x) < a.edgeYards;

/** p on the field: a point past a sideline goes onto the ring at the edge instead, up or down on q's side of the ball. */
function onEdge(p: Pt, q: Pt, b: Pt, R: number): Pt {
  const x = clampX(p.x);
  if (x === p.x) return p;
  const dy = Math.sqrt(Math.max(0, R * R - (x - b.x) * (x - b.x)));
  return { x, y: q.y >= b.y ? b.y + dy : b.y - dy };
}

/**
 * The catch pre-clear's ring (docs/specs/m2-sideline-ring-fix.md, change 2) around a catch at `c` at
 * time t: 0 up to windowMs - rampMs before the catch, growing to the full held ring rampMs before it and
 * held to the catch. Null outside its window or when the held ring is no larger than the flight ring.
 */
export function preClearRing(t: number, flights: readonly (readonly [number, number])[], windowMs: number, rampMs: number, held: (c: number) => number, flightR: (t: number) => number): { readonly c: number; readonly R: number } | null {
  for (const [a0, c] of flights) {
    if (t > a0 + 1e-9 && t <= c + 1e-9 && t >= c - windowMs) {
      const Rh = held(c);
      if (Rh > flightR(t) + 1e-9) return { c, R: Rh * Math.max(0, Math.min(1, (windowMs - rampMs - (c - t)) / (windowMs - 2 * rampMs))) };
    }
  }
  return null;
}

/** Out of the pre-clear's ring around P: radially (sideways for a lineman), and on the field. */
export function clearOut(q: Pt, P: Pt, R: number, sideways: boolean): Pt {
  return onEdge(placeOut(q, P, R, sideways ? "sideways" : "radial"), q, P, R);
}

/** The depth push: x held, up or back off the ball's line onto the ring, on his side of it. */
function placeDepth(q: Pt, b: Pt, R: number): Pt {
  const dx = q.x - b.x;
  const side = Math.abs(q.y - b.y) > 1e-9 ? Math.sign(q.y - b.y) : 1;
  return { x: q.x, y: b.y + side * Math.sqrt(Math.max(0, R * R - dx * dx)) };
}

/**
 * Out of the ring at the ball b at time t by the across push, for a key with no push of its own there
 * (kind 0: ringEase's pulling, natural motion's offsets, the settle): the depth push on a lateral ball
 * after `after` or near a sideline, else the sideways push slid along the field edge. Away from a
 * sideline he takes whichever of the two moves him less.
 */
export function acrossOut(q: Pt, b: Pt, R: number, t: number, ball: (t: number) => Pt, a: Across, after: number = a.read, kind: 0 | 1 | 2 | 3 = 0): Pt {
  const edge = nearEdge(q.x, a);
  let depth = lateralHeading(ball, t, a) !== null && (kind === 2 || (kind !== 1 && t > after) || edge);
  const side = onEdge(placeOut(q, b, R, "sideways"), q, b, R);
  if (depth && kind === 0 && !edge) depth = dist(placeDepth(q, b, R), q) <= dist(side, q);
  return kind === 3 ? onEdge(placeOut(q, b, R, "radial"), q, b, R) : depth ? placeDepth(q, b, R) : side;
}

/**
 * Keeps keys at least `ring` from the ball, key by key: pushed radially (turning at most 45
 * degrees a key, so never across the ball), or for linemen sideways only, holding their depth.
 * With `ease`, the push starts early enough (ringEase) instead of in one key. With `across` (a
 * lineman on an out-of-bounds play), the sideways push is the ring fix's (Across).
 */
export function ringFix(keys: readonly Key[], ball: (t: number) => Pt, ring: number, from: number, to: number, mode: "radial" | "sideways", away: -1 | 1, radius?: (t: number) => number, ease?: RingEase, across?: Across): Key[] {
  const ax = mode === "sideways" ? across : undefined;
  if (ax !== undefined && ease !== undefined) {
    // Up to the read he is drawn as the sideways push that yields before the sideline, eased as ever;
    // after it, the depth push, eased with a lock at the read, so no key at or before it moves.
    const before = ringFixRaw(keys, ball, ring, from, to, mode, away, radius, { a: ax, after: Infinity, vmax: ease.vmax });
    const side = ringEase(keys, before.keys, ball, ring, from, to, mode, radius, ease, { a: ax, after: Infinity, kinds: before.kinds });
    const r = ringFixRaw(keys, ball, ring, from, to, mode, away, radius, { a: ax, after: ax.read, vmax: ease.vmax });
    const raw = r.keys.map((q, i) => ((keys[i] as Key).t <= ax.read + 1e-9 ? (side[i] as Key) : q));
    return ringEase(keys, raw, ball, ring, from, to, mode, radius, { ...ease, locks: [...(ease.locks ?? []), ax.read] }, { a: ax, after: ax.read, kinds: r.kinds });
  }
  const raw = ringFixRaw(keys, ball, ring, from, to, mode, away, radius, ax === undefined ? undefined : { a: ax, after: ax.read, vmax: Infinity }, ease?.loose).keys;
  if (ease !== undefined) return ringEase(keys, raw, ball, ring, from, to, mode, radius, ease);
  // A mark that was pushed eases back to his own path, at most `back` yards a key beyond his own
  // movement, so a ball that has just passed can't be clipped between two keys.
  const back = 0.25;
  const out: Key[] = [];
  let off = { x: 0, y: 0 };
  raw.forEach((k, i) => {
    const nat = keys[i] as Key;
    const want = { x: k.x - nat.x, y: k.y - nat.y };
    const pushing = Math.hypot(want.x, want.y) > Math.hypot(off.x, off.y);
    if (pushing || k.t < from || k.t > to) off = want;
    else {
      const dx = want.x - off.x;
      const dy = want.y - off.y;
      const len = Math.hypot(dx, dy);
      off = len <= back ? want : { x: off.x + (dx / len) * back, y: off.y + (dy / len) * back };
      // Never ease back inside the ring: then the pushed point stands.
      const b = ball(Math.min(k.t, to - 1));
      if (Math.hypot(clampX(nat.x + off.x) - b.x, nat.y + off.y - b.y) < (radius?.(k.t) ?? ring)) off = want;
    }
    out.push({ t: k.t, x: clampX(nat.x + off.x), y: nat.y + off.y });
  });
  return out;
}

/** placeOut, or with `loose` (RingEase.loose) for a lineman the lesser of the sideways and the radial push. */
function lesserOut(q: Pt, b: Pt, R: number, mode: "radial" | "sideways", loose: boolean): Pt {
  const s = placeOut(q, b, R, mode);
  if (!loose || mode !== "sideways" || dist(q, b) < 1e-9) return s;
  const r = placeOut(q, b, R, "radial");
  return clampX(r.x) === r.x && dist(r, q) < dist({ x: clampX(s.x), y: s.y }, q) - 1e-9 ? r : s;
}

/** Out of the ring at the ball b, as ringFixRaw pushes: sideways for a lineman, else radially. */
function placeOut(q: Pt, b: Pt, R: number, mode: "radial" | "sideways"): Pt {
  if (mode === "sideways") {
    const dy = q.y - b.y;
    const side = q.x === b.x ? (q.x <= MID_X ? -1 : 1) : Math.sign(q.x - b.x);
    return { x: b.x + side * Math.sqrt(Math.max(0, R * R - dy * dy)), y: q.y };
  }
  const d = dist(q, b);
  const u = d < 1e-9 ? { x: q.x <= MID_X ? -1 : 1, y: 0 } : { x: (q.x - b.x) / d, y: (q.y - b.y) / d };
  return { x: b.x + u.x * R, y: b.y + u.y * R };
}

/**
 * The ring's push (ringFixRaw's keys) eased: from one key to the next he moves no farther than
 * ease.vmax allows (or his own motion, when that is farther). Keys are pulled toward their
 * neighbours, back from each push (he starts to step clear early, from `from` and never across
 * ease.lock) and on after it (he eases back to his own path); a pushed key may end farther out than
 * the push put it, and any key the pulling leaves inside the ring is pushed out there and the
 * pulling runs again, so contract 3 holds on every key. Where the ring moves faster than he can (a
 * ball sliding past), the pushed keys stay as pushed.
 */
function ringEase(keys: readonly Key[], raw: readonly Key[], ball: (t: number) => Pt, ring: number, from: number, to: number, mode: "radial" | "sideways", radius: ((t: number) => number) | undefined, e: RingEase, ax?: { readonly a: Across; readonly after: number; readonly kinds: readonly (0 | 1 | 2 | 3)[] }): Key[] {
  const n = keys.length;
  const first = keys.findIndex((q) => q.t >= from - 1e-9);
  if (first < 0) return [...raw];
  const firstPull = e.pullFrom === undefined ? first : Math.min(first, Math.max(0, keys.findIndex((q) => q.t >= (e.pullFrom as number) - 1e-9)));
  const p: Pt[] = raw.map((q) => ({ x: q.x, y: q.y }));
  const g = e.give;
  const vAt = (t: number): number => (g !== undefined && t > g.from + 1e-9 && t <= g.to + 1e-9 ? e.vmax * g.pace : e.vmax);
  const lim = keys.map((q, i) => (i === 0 ? 0 : Math.max(vAt(q.t) * (q.t - (keys[i - 1] as Key).t), dist(q, keys[i - 1] as Key))));
  const ringed = (i: number): boolean => {
    const t = (keys[i] as Key).t;
    return t >= from && t <= to;
  };
  const cc = e.catchClear;
  /** The catch pre-clear's ring at t: the catch point and its radius, or null outside its window. */
  const clearAt = (t: number): { P: Pt; R: number } | null => {
    if (cc === undefined) return null;
    const r = preClearRing(t, cc.flights.filter(([, c]) => c >= from && c <= to), cc.windowMs, cc.rampMs, (c) => radius?.(c + 1) ?? ring, (tt) => radius?.(tt) ?? ring);
    return r === null ? null : { P: ball(Math.min(r.c, to - 1)), R: r.R };
  };
  /** Pushed back out when he is inside the ring there (or the catch pre-clear's); true if so. */
  const keepOut = (i: number): boolean => {
    if (!ringed(i)) return false;
    const t = (keys[i] as Key).t;
    const pc = clearAt(t);
    const cleared = pc !== null && dist(p[i] as Pt, pc.P) < pc.R - 1e-9;
    if (cleared) p[i] = clearOut(p[i] as Pt, pc.P, pc.R, mode === "sideways");
    // The flight ring is checked after the pre-clear's push too: contract 3 wins.
    const b = ball(Math.min(t, to - 1));
    const R = radius?.(t) ?? ring;
    if (dist(p[i] as Pt, b) >= R - 1e-9) return cleared;
    p[i] = ax === undefined ? lesserOut(p[i] as Pt, b, R, mode, e.loose?.(t) === true) : acrossOut(p[i] as Pt, b, R, Math.min(t, to - 1), ball, ax.a, ax.after, ax.kinds[i] ?? 0);
    return true;
  };
  // A ball that comes down at the lock (a kick landing near him): by then he is clear of it by the
  // ring that holds after, across its line of flight, so the step clear starts in time. Only what is
  // known at the lock is used (where the ball is and where it came from).
  const preClear = (iL: number): void => {
  if (iL >= first && iL + 1 < n && ringed(iL) && ringed(iL + 1)) {
    const tL = (keys[iL] as Key).t;
    const b = ball(Math.min(tL, to - 1));
    const R = radius?.((keys[iL + 1] as Key).t) ?? ring;
    const q = p[iL] as Pt;
    if (R > (radius?.(tL) ?? ring) + 1e-9 && dist(q, b) < R - 1e-9) {
      // One key back (the key length here, not a fixed 25 ms).
      const b0 = ball(Math.min(tL, to - 1) - ((keys[iL + 1] as Key).t - tL));
      const L = dist(b, b0);
      const ax = L < 1e-9 ? { x: 1, y: 0 } : { x: -(b.y - b0.y) / L, y: (b.x - b0.x) / L };
      const c = (q.x - b.x) * ax.x + (q.y - b.y) * ax.y;
      const side = Math.abs(c) > 1e-6 ? Math.sign(c) : (q.x <= MID_X ? -1 : 1) * (ax.x < 0 ? -1 : 1);
      const along = L < 1e-9 ? 0 : ((q.x - b.x) * (b.x - b0.x) + (q.y - b.y) * (b.y - b0.y)) / L;
      const need = Math.sqrt(Math.max(0, R * R - along * along));
      p[iL] = mode === "sideways" ? placeOut(q, b, R, mode) : { x: b.x + ((b.x - b0.x) / Math.max(L, 1e-9)) * along + ax.x * side * need, y: b.y + ((b.y - b0.y) / Math.max(L, 1e-9)) * along + ax.y * side * need };
    }
  }
  };
  // With a catch to clear, every key starts outside the pre-clear's ring too.
  if ((cc?.flights.length ?? 0) > 0) for (let i = first; i < n; i++) keepOut(i);
  preClear(keys.findIndex((q, i) => q.t <= e.lock + 1e-9 && ((keys[i + 1] as Key | undefined)?.t ?? Infinity) > e.lock + 1e-9));
  // Nothing is pulled across a later event (round 7, code review): neither the last key before it by
  // the first key at or after it, nor that key by the one after. So no push after the event, which reads
  // the ball as the result moves it, reaches a frame before it. (A pre-clear before each, as for the
  // main lock, was tried and leaked: a hold's end, such as the whistle or a fumble, is a time the result sets.)
  const lockedAt = new Set<number>();
  for (const L of e.locks ?? []) {
    const i = keys.findIndex((q) => q.t >= L - 1e-9);
    if (i < 0) continue;
    lockedAt.add(i);
    if (i > 0) lockedAt.add(i - 1);
  }
  /** p[i] within the step limit of p[j], j its neighbour; true if it moved. */
  const pull = (i: number, j: number): boolean => {
    const L = lim[Math.max(i, j)] as number;
    const a = p[i] as Pt;
    const b = p[j] as Pt;
    const d = dist(a, b);
    if (d <= L + 1e-9) return false;
    p[i] = { x: b.x + ((a.x - b.x) * L) / d, y: b.y + ((a.y - b.y) * L) / d };
    return true;
  };
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (let i = n - 2; i >= firstPull; i--) {
      if (((keys[i] as Key).t <= e.lock + 1e-9 && (keys[i + 1] as Key).t > e.lock + 1e-9) || lockedAt.has(i)) continue;
      if (pull(i, i + 1)) {
        keepOut(i);
        moved = true;
      }
    }
    for (let i = Math.max(firstPull, 1); i < n; i++)
      if (pull(i, i - 1)) {
        keepOut(i);
        moved = true;
      }
    if (!moved) break;
  }
  return keys.map((q, i) => ({ t: q.t, x: clampX((p[i] as Pt).x), y: (p[i] as Pt).y }));
}

/**
 * The ring's push key by key. With `ax` (Across, sideways mode only): the ring fix's push, the depth
 * push after `ax.after` and the yield before the sideline, each key's kind recorded for ringEase
 * (0 none, 1 sideways, 2 depth, 3 depth capped at `ax.vmax` and then pushed out radially).
 */
function ringFixRaw(keys: readonly Key[], ball: (t: number) => Pt, ring0: number, from: number, to: number, mode: "radial" | "sideways", away: -1 | 1, radius?: (t: number) => number, ax?: { readonly a: Across; readonly after: number; readonly vmax: number }, loose?: (t: number) => boolean): { keys: Key[]; kinds: (0 | 1 | 2 | 3)[] } {
  let dir: number | null = null;
  let side = 0;
  // The across push's memory: whether the key before was pushed and where, and whether a depth contact is on.
  let pushedPrev = false;
  let prevOut: Pt | null = null;
  let depthOn = false;
  const kinds: (0 | 1 | 2 | 3)[] = keys.map(() => 0);
  const out = keys.map((k, ki) => {
    if (k.t < from || k.t > to) return k;
    // Natural motion (NM-Open 1, approved): a smaller ring while the ball is in the air.
    const ring = radius?.(k.t) ?? ring0;
    const b = ball(Math.min(k.t, to - 1));
    const d = dist(k, b);
    if (mode === "sideways" && ax !== undefined) {
      const u = lateralHeading(ball, Math.min(k.t, to - 1), ax.a);
      let goDepth = depthOn;
      if (u !== null && !goDepth) {
        const dy0 = k.y - b.y;
        const sg = side !== 0 ? side : k.x === b.x ? (k.x <= MID_X ? -1 : 1) : Math.sign(k.x - b.x);
        const wantX = b.x + sg * Math.max(Math.sqrt(Math.max(0, ring * ring - dy0 * dy0)), sg * (k.x - b.x));
        // The yield: the sideways push would carry him with the ball to within lane + ring of the sideline.
        if (d < ring && sg === Math.sign(u.x) && nearEdge(wantX, ax.a)) goDepth = true;
        // After the read the depth push carries on from a push; a new contact takes the smaller step.
        if (k.t > ax.after && pushedPrev) goDepth = true;
        else if (k.t > ax.after && d < ring) {
          const dx0 = k.x - b.x;
          const sy = Math.abs(dy0) > 1e-9 ? Math.sign(dy0) : away;
          const yD = b.y + sy * Math.sqrt(Math.max(0, ring * ring - dx0 * dx0));
          if (Math.abs(yD - k.y) <= Math.abs(clampX(wantX) - k.x) + 1e-9) goDepth = true;
        }
      }
      if (u === null) depthOn = false;
      if (u !== null && goDepth) {
        depthOn = true;
        const dx = k.x - b.x;
        const dy = k.y - b.y;
        const myY = Math.abs(dy) > 1e-9 ? Math.sign(dy) : away;
        // The side: the one the key drawn before was pushed to (continuity), else his own.
        const sY = pushedPrev && prevOut !== null && Math.abs(prevOut.y - b.y) > 1e-9 ? Math.sign(prevOut.y - b.y) : myY;
        const clear = !pushedPrev ? d >= ring : d >= ring * 1.5;
        side = 0;
        if (clear && (!pushedPrev || myY === sY || Math.abs(dx) >= ring)) {
          pushedPrev = false;
          prevOut = k;
          depthOn = false;
          return k;
        }
        const y = b.y + sY * Math.max(Math.sqrt(Math.max(0, ring * ring - dx * dx)), sY * dy);
        const wasPushed = pushedPrev;
        pushedPrev = true;
        if (wasPushed && prevOut !== null && Number.isFinite(ax.vmax) && ki > 0) {
          // On from a push: toward the depth target no faster than his limit plus his own motion; what that leaves inside the ring is pushed out radially.
          const kp = keys[ki - 1] as Key;
          const L = ax.vmax * (k.t - kp.t) + dist(k, kp);
          const tx = k.x - prevOut.x;
          const ty = y - prevOut.y;
          const tl = Math.hypot(tx, ty);
          let c: Pt = tl <= L ? { x: k.x, y } : { x: prevOut.x + (tx * L) / tl, y: prevOut.y + (ty * L) / tl };
          const dc = dist(c, b);
          if (dc < ring - 1e-9) c = onEdge(dc < 1e-9 ? { x: b.x, y: b.y + sY * ring } : { x: b.x + ((c.x - b.x) * ring) / dc, y: b.y + ((c.y - b.y) * ring) / dc }, c, b, ring);
          prevOut = c;
          kinds[ki] = 3;
          return { t: k.t, x: c.x, y: c.y };
        }
        prevOut = { x: k.x, y };
        kinds[ki] = 2;
        return { t: k.t, x: k.x, y };
      }
    }
    if (mode === "sideways") {
      const dy = k.y - b.y;
      const mySide = k.x === b.x ? (k.x <= MID_X ? -1 : 1) : Math.sign(k.x - b.x);
      // A pushed mark goes back only once the ball is well clear, so the step back can't clip it between keys.
      const clear = side === 0 ? d >= ring : d >= ring * 1.5;
      if (clear && (side === 0 || mySide === side || Math.abs(dy) >= ring)) {
        side = 0;
        pushedPrev = false;
        prevOut = k;
        return k;
      }
      if (ax !== undefined) kinds[ki] = 1;
      // Across: a push that follows a depth push keeps the side it was drawn on.
      if (side === 0) side = ax !== undefined && pushedPrev && prevOut !== null && Math.abs(prevOut.x - b.x) > 1e-9 ? Math.sign(prevOut.x - b.x) : mySide;
      pushedPrev = true;
      const want = b.x + side * Math.max(Math.sqrt(Math.max(0, ring * ring - dy * dy)), side * (k.x - b.x));
      if (ax === undefined && loose?.(k.t) === true && d < ring) {
        const r = d < 1e-9 ? null : placeOut(k, b, ring, "radial");
        if (r !== null && clampX(r.x) === r.x && dist(r, k) < Math.abs(clampX(want) - k.x) - 1e-9) {
          prevOut = r;
          return { t: k.t, x: r.x, y: r.y };
        }
      }
      const x = clampX(want);
      prevOut = { x, y: k.y };
      if (x === want) return { t: k.t, x, y: k.y };
      const back = Math.sqrt(Math.max(0, ring * ring - (x - b.x) * (x - b.x)));
      const dirY = Math.abs(dy) < 1e-9 ? away : Math.sign(dy);
      return { t: k.t, x, y: dirY < 0 ? Math.min(k.y, b.y - back) : Math.max(k.y, b.y + back) };
    }
    const own = d < 1e-9 ? (dir ?? (k.x <= MID_X ? Math.PI : 0)) : Math.atan2(k.y - b.y, k.x - b.x);
    if (dir === null) {
      if (d >= ring) return k;
      dir = own;
    } else {
      const diff = ((own - dir + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const next = Math.abs(diff) <= Math.PI / 4 ? own : dir + Math.sign(diff) * (Math.PI / 4);
      if (next === own && d >= ring * 1.5) {
        dir = null;
        return k;
      }
      dir = next;
    }
    const r = Math.max(ring, d);
    const want = b.x + r * Math.cos(dir);
    const x = clampX(want);
    if (x === want) return { t: k.t, x, y: b.y + r * Math.sin(dir) };
    // A sideline clips the push: stay on the ring by moving up or down instead, on the side he is on.
    const dy = Math.sqrt(Math.max(0, r * r - (x - b.x) * (x - b.x)));
    const up = Math.abs(k.y - b.y) < 1e-9 ? away > 0 : k.y > b.y;
    dir = Math.atan2(up ? dy : -dy, x - b.x);
    return { t: k.t, x, y: b.y + (up ? dy : -dy) };
  });
  return { keys: out, kinds };
}

/**
 * The settle (300 ms after the whistle): the mark eases to rest along its last direction, at most
 * `maxYards`, and a defender stops at the ring around the ball's dead spot.
 */
export function settle(keys: readonly Key[], whistle: number, ms: number, maxYards: number, keyMs: number, ballEnd: Pt, ring: number | null): Key[] {
  const p1 = at(keys, whistle);
  const p0 = at(keys, whistle - keyMs);
  const vx = (p1.x - p0.x) / keyMs;
  const vy = (p1.y - p0.y) / keyMs;
  // Decelerating linearly to rest over ms covers half of v x ms.
  let dx = (vx * ms) / 2;
  let dy = (vy * ms) / 2;
  const len = Math.hypot(dx, dy);
  if (len > maxYards) {
    dx *= maxYards / len;
    dy *= maxYards / len;
  }
  const before = keys.filter((k) => k.t < whistle - 1e-9);
  const out: Key[] = [...before, { t: whistle, ...p1 }];
  for (const t of grid(whistle, whistle + ms, keyMs).slice(1)) {
    const s = (t - whistle) / ms;
    const e = 1 - (1 - s) * (1 - s);
    let x = p1.x + dx * e;
    let y = p1.y + dy * e;
    if (ring !== null) {
      const r = Math.hypot(x - ballEnd.x, y - ballEnd.y);
      if (r < ring && Math.hypot(p1.x - ballEnd.x, p1.y - ballEnd.y) >= ring) {
        const ux = r < 1e-9 ? 1 : (x - ballEnd.x) / r;
        const uy = r < 1e-9 ? 0 : (y - ballEnd.y) / r;
        x = ballEnd.x + ux * ring;
        y = ballEnd.y + uy * ring;
      } else if (r < ring) {
        x = p1.x;
        y = p1.y;
      }
    }
    out.push({ t, x: clampX(x), y });
  }
  return out;
}

/** Velocity (yards per ms) at t from the keys. */
export function velocity(keys: readonly Key[], t: number, keyMs: number): Pt {
  const a = at(keys, t - keyMs);
  const b = at(keys, t);
  return { x: (b.x - a.x) / keyMs, y: (b.y - a.y) / keyMs };
}

// ---------------------------------------------------------------- routes at their own pace (revision 2026-11-14)

export interface RouteWp {
  readonly p: Pt;
  readonly pauseMs: number;
  /** Speed share for the leg into this waypoint (a read step, a pedal). */
  readonly pace: number;
  /** Whether the break here is a sharp one, when that is not read from its turn (a scaled bite's step, whose plant also never starts before halfway along the stem: no jump in it as the bite grows). */
  readonly sharp?: boolean | undefined;
}

export interface RunOpts {
  /** Top speed, yards per second of screen time. */
  readonly top: number;
  /** Cruise speed as a share of top (routePace). */
  readonly pace: number;
  /** Speed share of top at the last waypoint (the finish's pace). */
  readonly endPace: number;
  readonly accelMs: number;
  readonly decelMs: number;
  readonly keyMs: number;
  readonly fillet: FilletOpts;
  /** A pause drifts like a sit: from sit pace, at most maxYards and pauseLegShare of the next leg (never frozen, R5). */
  readonly pause: { readonly pace: number; readonly maxYards: number; readonly pauseLegShare: number };
  /** Speed at the start, yards per second (0: from rest). */
  readonly startSpeed?: number;
  /**
   * Natural motion (NM6): the speed profile is averaged over a centred window this long (ms), so
   * a plant's deceleration builds up instead of switching on in one key. 0 or absent: none.
   */
  readonly smoothMs?: number;
}

export interface RunOut {
  readonly keys: Key[];
  /** When he reaches his last waypoint, where, heading which way and how fast (yards per ms). */
  readonly end: number;
  readonly at: Pt;
  readonly dir: Pt;
  readonly speed: number;
}

interface Sample {
  readonly t: number;
  readonly p: Pt;
  /** On a fillet arc. */
  readonly arc?: boolean;
}

const unit = (a: Pt, b: Pt): Pt => {
  const d = dist(a, b);
  return d < 1e-9 ? { x: 0, y: 1 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};

/**
 * One stretch of a route with no pause inside: a speed profile along its length from the cruise
 * speed, the plant before each break (down to the break's pace over plantYards, held through the
 * arc, back up over reaccelYards), acceleration from `v0` and deceleration to `vEnd`. Speeds in
 * yards per ms. Returns samples about every 0.1 yd.
 */
function section(raw: readonly Pt[], rawPaces: readonly number[], rawKinds: readonly (boolean | undefined)[], t0: number, v0: number, vEnd: number, o: RunOpts): { samples: Sample[]; speed: number; dir: Pt } {
  // Drop repeated points with the leg into them, so paces stay indexed with the points fillet uses.
  const pts: Pt[] = [];
  const paces: number[] = [];
  const kinds: (boolean | undefined)[] = [];
  raw.forEach((q, i) => {
    if (i > 0 && dist(q, pts[pts.length - 1] as Pt) <= 1e-6) return;
    if (i > 0) paces.push(rawPaces[i - 1] ?? 1);
    pts.push(q);
    kinds.push(rawKinds[i]);
  });
  const f = fillet(pts, o.fillet, kinds);
  const cruise = (o.top / 1000) * o.pace;
  const a = o.top / 1000 / Math.max(1, o.accelMs);
  const dcl = o.top / 1000 / Math.max(1, o.decelMs);
  // The original leg each dense segment lies on (a break's arc: its outgoing leg).
  const legOf: number[] = [];
  let leg = 0;
  for (let j = 0; j < f.arc.length; j++) {
    const ai = f.arc[j] as number;
    if (ai >= 0) {
      legOf.push(ai);
      continue;
    }
    const e = f.pts[j + 1] as Pt;
    for (let k = leg; k < pts.length - 1; k++) {
      const A = pts[k] as Pt;
      const B = pts[k + 1] as Pt;
      const L = dist(A, B);
      const along = L < 1e-9 ? 0 : ((e.x - A.x) * (B.x - A.x) + (e.y - A.y) * (B.y - A.y)) / L;
      const off = L < 1e-9 ? dist(A, e) : Math.abs((e.x - A.x) * (B.y - A.y) - (e.y - A.y) * (B.x - A.x)) / L;
      if (off < 1e-6 && along > -1e-6 && along < L + 1e-6) {
        leg = k;
        break;
      }
    }
    legOf.push(leg);
  }
  const s: number[] = [0];
  const ps: Pt[] = [f.pts[0] as Pt];
  const cap: number[] = [];
  // Each break: where its arc runs, its pace share, the cruise into and out of it, and (set below)
  // the speed he holds through it.
  const arcs: { sa: number; sb: number; pace: number; v: number; vin: number; vout: number; fixed: boolean }[] = [];
  for (let j = 1; j < f.pts.length; j++) {
    const A = f.pts[j - 1] as Pt;
    const B = f.pts[j] as Pt;
    const L = dist(A, B);
    const ai = f.arc[j - 1] as number;
    const lg = legOf[j - 1] as number;
    const pin = paces[ai >= 0 ? ai - 1 : lg] ?? 1;
    const pout = paces[ai >= 0 ? ai : lg] ?? 1;
    // The cruise cap; a break's own slowdown is set from the speed he reaches (below).
    const c = cruise * (ai >= 0 ? Math.min(pin, pout) : (paces[lg] ?? 1));
    if (ai >= 0) {
      const last = arcs[arcs.length - 1];
      const here = s[s.length - 1] as number;
      if (last !== undefined && Math.abs(last.sb - here) < 1e-9 && (f.arc[j - 2] ?? -1) === ai) last.sb = here + L;
      else arcs.push({ sa: here, sb: here + L, pace: f.speed[j - 1] ?? 1, v: c, vin: cruise * pin, vout: cruise * pout, fixed: kinds[ai] !== undefined });
    }
    const n = Math.max(1, Math.ceil(L / 0.1));
    for (let k = 1; k <= n; k++) {
      s.push((s[s.length - 1] as number) + L / n);
      ps.push({ x: A.x + ((B.x - A.x) * k) / n, y: A.y + ((B.y - A.y) * k) / n });
      cap.push(c);
    }
  }
  // cap[k] is the speed limit at sample k + 1 (the end of step k).
  const N = s.length;
  const v: number[] = new Array<number>(N).fill(0);
  // The speed he would reach with cruise and acceleration alone: the plant starts from it, so a short
  // stem (still accelerating) gets its plant too, and the arc speed is the pace of what he reached.
  const reach: number[] = [v0];
  for (let k = 1; k < N; k++) reach.push(Math.min(cap[k - 1] as number, Math.sqrt((reach[k - 1] as number) ** 2 + 2 * a * ((s[k] as number) - (s[k - 1] as number)))));
  const reachAt = (x: number, between = false): number => {
    let k = 0;
    while (k < N - 1 && (s[k + 1] as number) <= x) k++;
    if (!between || k >= N - 1) return reach[k] as number;
    // Between two samples the square of the speed is linear in the distance (a steady acceleration).
    const f = (x - (s[k] as number)) / Math.max(1e-9, (s[k + 1] as number) - (s[k] as number));
    return Math.sqrt((reach[k] as number) ** 2 + f * ((reach[k + 1] as number) ** 2 - (reach[k] as number) ** 2));
  };
  const plants = arcs.map((r) => {
    // The plant runs over plantYards before the arc, from the speed reached there. When the stem is so
    // short that he would barely be moving at its start, it starts halfway along the stem instead.
    const from = arcs[arcs.indexOf(r) - 1]?.sb ?? 0;
    const full = Math.max(from, r.sa - o.fillet.plantYards);
    const half = from + (r.sa - from) / 2;
    const sw = !r.fixed && reachAt(full) >= reachAt(r.sa) / 2 ? full : Math.max(full, half);
    const vp = Math.min(r.vin, reachAt(sw, r.fixed));
    r.v = r.pace * vp;
    return { sw, vp };
  });
  const limit = (k: number): number => {
    let c = k === 0 ? Infinity : (cap[k - 1] as number);
    const sk = s[k] as number;
    arcs.forEach((r, i) => {
      const { sw, vp } = plants[i] as { sw: number; vp: number };
      // From the speed he reached, down to the break's pace over the plant, held through the arc, back up after.
      if (sk > sw && sk < r.sa) c = Math.min(c, vp, r.v + (vp - r.v) * ((r.sa - sk) / Math.max(1e-6, r.sa - sw)));
      if (sk >= r.sa && sk <= r.sb) c = Math.min(c, r.v);
      if (sk > r.sb && sk < r.sb + o.fillet.reaccelYards) c = Math.min(c, r.v + (r.vout - r.v) * ((sk - r.sb) / Math.max(1e-6, o.fillet.reaccelYards)));
    });
    return c;
  };
  v[0] = v0;
  for (let k = 1; k < N; k++) v[k] = Math.min(limit(k), Math.sqrt((v[k - 1] as number) ** 2 + 2 * a * ((s[k] as number) - (s[k - 1] as number))));
  // The slowdown to the finish pace at the last waypoint never cuts into a break's re-acceleration:
  // when the last leg is too short for both, he arrives at the speed he has (the finish settles from it).
  const lastArc = arcs[arcs.length - 1];
  const total = s[N - 1] as number;
  const needDecel = Math.max(0, (cruise * cruise - vEnd * vEnd) / (2 * dcl));
  const roomy = lastArc === undefined || total - (lastArc.sb + o.fillet.reaccelYards) >= needDecel;
  if (roomy) v[N - 1] = Math.min(v[N - 1] as number, Math.max(vEnd, 0));
  if (roomy) for (let k = N - 2; k >= 1; k--) v[k] = Math.min(v[k] as number, Math.sqrt((v[k + 1] as number) ** 2 + 2 * dcl * ((s[k + 1] as number) - (s[k] as number))));
  const times: number[] = [t0];
  let t = t0;
  for (let k = 1; k < N; k++) {
    const ds = (s[k] as number) - (s[k - 1] as number);
    const sum = (v[k - 1] as number) + (v[k] as number);
    t += sum > 1e-9 ? (2 * ds) / sum : Math.sqrt((2 * ds) / a);
    times.push(t);
  }
  const tt = (o.smoothMs ?? 0) > 0 ? smoothTimes(s, times, o.smoothMs as number) : times;
  const onArc = (x: number): boolean => arcs.some((r) => x >= r.sa - 1e-9 && x <= r.sb + 1e-9);
  const samples: Sample[] = s.map((x, k) => ({ t: tt[k] as number, p: ps[k] as Pt, ...(onArc(x) ? { arc: true } : {}) }));
  const end = f.pts[f.pts.length - 1] as Pt;
  const prev = f.pts[f.pts.length - 2] ?? (f.pts[0] as Pt);
  return { samples, speed: v[N - 1] as number, dir: unit(prev, end) };
}

/**
 * Samples of a settling drift from p along dir: an eased stop (natural motion, NM6) from speed v0
 * (yards per ms) to rest after exactly L yards, the deceleration a smooth ramp (rampSpeed) over
 * D = 2L / v0. It used to be hyperbolic, whose first deceleration was 2 v0^2 / L. After it the
 * governor's idle sway keeps him from standing still.
 */
function driftSamples(p: Pt, dir: Pt, v0: number, L: number, t0: number, t1: number, step: number): Sample[] {
  const out: Sample[] = [];
  const D = L > 0 && v0 > 0 ? (2 * L) / v0 : 0;
  for (const t of grid(t0, t1, step)) {
    const tau = t - t0;
    const d = D <= 0 ? 0 : tau >= D ? L : v0 * (tau - D * rampDist(tau / D));
    out.push({ t, p: { x: p.x + dir.x * d, y: p.y + dir.y * d } });
  }
  return out;
}

/** The speed (yards per ms) of driftSamples' eased stop at tau after its start. */
function driftSpeed(v0: number, L: number, tau: number): number {
  const D = L > 0 && v0 > 0 ? (2 * L) / v0 : 0;
  return D <= 0 ? 0 : v0 * (1 - rampSpeed(tau / D));
}

/**
 * A creep (natural motion): from rest along dir at most L yards, easing in over rampMs to speed v
 * (yards per ms) and easing out to rest at L. A QB stepping up in the pocket. Positions at t depend
 * only on t - t0, never on how long the creep lasts.
 */
export function creep(p: Pt, dir: Pt, v: number, L: number, rampMs: number, t0: number, t1: number, keyMs: number): Key[] {
  return grid(t0, t1, keyMs).map((t) => {
    const d = creepAlong(v, L, rampMs, t - t0);
    return { t, x: p.x + dir.x * d, y: p.y + dir.y * d };
  });
}

/** How far a creep has gone tau ms after its start. */
export function creepAlong(v: number, L: number, rampMs: number, tau: number): number {
  if (L <= 0 || v <= 0 || tau <= 0) return 0;
  const A = rampMs;
  const vc = v * A > L ? L / A : v;
  const mid = (L - vc * A) / vc;
  if (tau < A) return vc * A * rampDist(tau / A);
  if (tau < A + mid) return (vc * A) / 2 + vc * (tau - A);
  const y = Math.min(1, (tau - A - mid) / A);
  return Math.min(L, (vc * A) / 2 + vc * mid + vc * A * (y - rampDist(y)));
}

const smoothstep = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

/**
 * NM8's clock for the settle: from S0 time runs ever slower and stops at `end`, so a mark eases to
 * rest from whatever speed he has, within his limits, and never speeds up. The rate is
 * 1 - smoothstep over [S0, end]; it reaches S0 + (end - S0) / 2 at the end.
 */
export function settleClock(S0: number, end: number): (t: number) => number {
  const W = end - S0;
  return (t) => {
    if (t <= S0 || W <= 1e-6) return t;
    const x = Math.min(1, (t - S0) / W);
    return S0 + W * (x - (x * x * x - (x * x * x * x) / 2));
  };
}

/**
 * The settle (NM8) on raw keys: from S0 on, the mark runs his own track on settleClock, to rest at
 * `end`. Past his last key he carries on at his last velocity. Keys on the grid. A capped settle also
 * gets a key at `live` itself (every mark; `liveKey` is kept for its callers), where the cap is measured from, so that place is
 * not read off a line between the keys either side of it (M7).
 */
export function settleWarp(keys: readonly Key[], S0: number, end: number, keyMs: number, live = Infinity, maxYards = Infinity, liveKey = true): Key[] {
  // M7 holds every mark to 1.5 yd after the whistle, rated or not, so the key at `live` is always added.
  void liveKey;
  const before = keys.filter((k) => k.t < S0 - 1e-9);
  if (end <= S0 + 1e-6) return [...before, { t: S0, ...at(keys, S0) }];
  const clock = settleClock(S0, end);
  const last = keys[keys.length - 1] as Key;
  const v = velocity(keys, last.t, keyMs);
  const pos = (u: number): Pt => (u <= last.t ? at(keys, u) : { x: clampX(last.x + v.x * (u - last.t)), y: last.y + v.y * (u - last.t) });
  const out = grid(S0, end, keyMs).map((t) => ({ t, ...pos(clock(t)) }));
  // After the whistle he moves at most maxYards (M7): the whole settle is scaled, so speed still only falls.
  if (Number.isFinite(live) && live >= S0 && live <= end) {
    const pw = pos(clock(live));
    const pe = pos(clock(end));
    const L = Math.hypot(pe.x - pw.x, pe.y - pw.y);
    const f = L > maxYards ? maxYards / L : 1;
    if (f < 1) return [...before, ...out.map((q) => (q.t <= live ? q : { t: q.t, x: pw.x + (q.x - pw.x) * f, y: pw.y + (q.y - pw.y) * f })), ...(out.some((q) => Math.abs(q.t - live) < 1e-9) ? [] : [{ t: live, ...pw }])].sort((a, b) => a.t - b.t);
  }
  return [...before, ...out];
}

/**
 * Natural motion (NM6): new times for a distance profile s(t) (samples s[k] at times[k]) whose
 * distance is averaged over a centred window of W ms (so its speed is too), the window shrinking
 * at both ends so the start, the end and the speeds there are kept exactly.
 */
function smoothTimes(s: readonly number[], times: readonly number[], W: number): number[] {
  const N = s.length;
  const tA = times[0] as number;
  const tB = times[N - 1] as number;
  const total = s[N - 1] as number;
  if (N < 3 || tB - tA < 1e-6 || total < 1e-9) return [...times];
  const sAt = (t: number): number => {
    if (t <= tA) return 0;
    if (t >= tB) return total;
    let j = 0;
    let hi = N - 1;
    while (hi - j > 1) {
      const m = (j + hi) >> 1;
      if ((times[m] as number) <= t) j = m;
      else hi = m;
    }
    const a = times[j] as number;
    const b = times[j + 1] as number;
    return (s[j] as number) + ((s[j + 1] as number) - (s[j] as number)) * (b - a < 1e-12 ? 1 : (t - a) / (b - a));
  };
  // The integral of s on a fine grid, so a window's mean distance is a difference of two values.
  const dt = 5;
  const gt: number[] = [];
  for (let t = tA; t < tB - 1e-9; t += dt) gt.push(t);
  gt.push(tB);
  // sAt on the rising fine grid, its segment found by walking on (speed, round 12): the same segment and
  // arithmetic as sAt's own search, on times that never fall.
  const gs: number[] = new Array<number>(gt.length);
  let jp = 0;
  let rising = true;
  for (let k = 1; k < N; k++) if ((times[k] as number) < (times[k - 1] as number)) rising = false;
  for (let g = 0; g < gt.length; g++) {
    const t = gt[g] as number;
    if (!rising || t <= tA || t >= tB) {
      gs[g] = sAt(t);
      continue;
    }
    while (jp + 1 <= N - 2 && (times[jp + 1] as number) <= t) jp++;
    const a = times[jp] as number;
    const b = times[jp + 1] as number;
    gs[g] = (s[jp] as number) + ((s[jp + 1] as number) - (s[jp] as number)) * (b - a < 1e-12 ? 1 : (t - a) / (b - a));
  }
  const I: number[] = [0];
  for (let j = 1; j < gt.length; j++) I.push((I[j - 1] as number) + (((gs[j - 1] as number) + (gs[j] as number)) / 2) * ((gt[j] as number) - (gt[j - 1] as number)));
  const iAt = (t: number): number => {
    const x = Math.max(tA, Math.min(tB, t));
    const j = Math.min(gt.length - 2, Math.max(0, Math.floor((x - tA) / dt)));
    const a = gt[j] as number;
    const b = gt[j + 1] as number;
    const sa = gs[j] as number;
    const f = b - a < 1e-12 ? 0 : (x - a) / (b - a);
    // s is close to linear across one fine step: integrate it exactly as such.
    const sx = sa + ((gs[j + 1] as number) - sa) * f;
    return (I[j] as number) + ((sa + sx) / 2) * (x - a);
  };
  const ss = gt.map((t) => {
    const h = Math.min(W / 2, t - tA, tB - t);
    return h < 1e-6 ? sAt(t) : (iAt(t + h) - iAt(t - h)) / (2 * h);
  });
  for (let j = 1; j < ss.length; j++) ss[j] = Math.max(ss[j] as number, ss[j - 1] as number);
  ss[ss.length - 1] = total;
  // Invert: the time each sample's distance is reached.
  let q = 0;
  return s.map((x, k) => {
    if (k === 0) return tA;
    if (k === N - 1) return tB;
    while (q < ss.length - 2 && (ss[q + 1] as number) < x) q++;
    const a = ss[q] as number;
    const b = ss[q + 1] as number;
    const f = b - a < 1e-12 ? 1 : Math.max(0, Math.min(1, (x - a) / (b - a)));
    return (gt[q] as number) + ((gt[q + 1] as number) - (gt[q] as number)) * f;
  });
}

/** Keys on the global grid from time samples; a key between two arc samples carries `arc`. */
function resample(samples: readonly Sample[], step: number): Key[] {
  const first = samples[0];
  if (first === undefined) return [];
  const last = samples[samples.length - 1] as Sample;
  let j = 1;
  return grid(first.t, last.t, step).map((t) => {
    while (j < samples.length - 1 && (samples[j] as Sample).t < t) j++;
    const A = samples[j - 1] as Sample;
    const B = samples[j] ?? A;
    const f = B.t - A.t < 1e-9 ? 1 : Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t)));
    const k = { t, x: A.p.x + (B.p.x - A.p.x) * f, y: A.p.y + (B.p.y - A.p.y) * f };
    return A.arc === true || B.arc === true ? { ...k, arc: true as const } : k;
  });
}

/**
 * Runs a route at its own pace (R5, R6): cruise at pace x top, a plant at every break, a drift at
 * each pause, and arriving at the last waypoint at endPace x top. Nothing is stretched to fill time.
 */
/**
 * runRoute's answers inside one timeline() call (speed, round 13): the extension search draws a play
 * several times, and each drawing runs the same routes again. Keyed by every input, each number exactly
 * (-0, NaN and the infinities kept apart), so a hit is the answer runRoute gives. Only while a call to
 * withRouteMemo is running; nothing is kept between calls.
 */
let routeMemo: Map<string, RunOut> | null = null;
export function withRouteMemo<T>(f: () => T): T {
  if (routeMemo !== null) return f();
  routeMemo = new Map();
  try {
    return f();
  } finally {
    routeMemo = null;
  }
}
/**
 * The memo's key: every input, each number exactly (String() round-trips a double; -0 kept apart), as
 * JSON.stringify would list it but built directly, about twice as fast (speed, round 14). Undefined and
 * function values are left out of an object, as JSON leaves them out.
 */
function keyOf(v: unknown): string {
  if (typeof v === "number") return Object.is(v, -0) ? "-0" : String(v);
  if (typeof v === "object" && v !== null) {
    if (Array.isArray(v)) {
      let s = "[";
      for (let i = 0; i < v.length; i++) s += (i === 0 ? "" : ",") + keyOf(v[i]);
      return s + "]";
    }
    let s = "{";
    for (const k in v) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined && typeof x !== "function") s += k + ":" + keyOf(x) + ",";
    }
    return s + "}";
  }
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "t" : "f";
  return v === null ? "null" : "u";
}

export function runRoute(start: Pt, wps: readonly RouteWp[], t0: number, o: RunOpts): RunOut {
  if (routeMemo === null) return runRouteOnce(start, wps, t0, o);
  const key = keyOf([start, wps, t0, o]);
  let r = routeMemo.get(key);
  if (r === undefined) {
    r = runRouteOnce(start, wps, t0, o);
    routeMemo.set(key, r);
  }
  return r;
}

function runRouteOnce(start: Pt, wps: readonly RouteWp[], t0: number, o: RunOpts): RunOut {
  const top = o.top / 1000;
  const samples: Sample[] = [{ t: t0, p: start }];
  let cur = start;
  let v0 = (o.startSpeed ?? 0) / 1000;
  let pts: Pt[] = [start];
  let paces: number[] = [];
  // The kind of each point's break, by the points (the first is where he starts).
  let kinds: (boolean | undefined)[] = [undefined];
  let speed = v0;
  let dir: Pt = { x: 0, y: 1 };
  let t = t0;
  wps.forEach((w, i) => {
    pts.push(w.p);
    paces.push(w.pace);
    kinds.push(w.sharp);
    const last = i === wps.length - 1;
    if (!last && w.pauseMs <= 0) return;
    const vEnd = last ? top * o.endPace : top * o.pause.pace;
    const r = section(pts, paces, kinds, t, v0, vEnd, o);
    samples.push(...r.samples.slice(1));
    t = (samples[samples.length - 1] as Sample).t;
    speed = r.speed;
    dir = r.dir;
    cur = w.p;
    if (last) return;
    // The pause: a drift toward the next waypoint, slowing but never frozen.
    const next = (wps[i + 1] as RouteWp).p;
    const u = unit(cur, next);
    const L = Math.min(o.pause.maxYards, o.pause.pauseLegShare * dist(cur, next));
    const d = driftSamples(cur, u, speed, L, t, t + w.pauseMs, o.keyMs);
    samples.push(...d.slice(1));
    const endD = d[d.length - 1] as Sample;
    v0 = driftSpeed(speed, L, w.pauseMs);
    t = endD.t;
    cur = endD.p;
    pts = [cur];
    paces = [];
    kinds = [undefined];
  });
  return { keys: resample(samples, o.keyMs), end: t, at: cur, dir, speed };
}

/** A sit (or block) finish: a settling drift along dir from speed v0 (yards per ms), at most L yards. */
export function sitDrift(p: Pt, dir: Pt, v0: number, L: number, t0: number, t1: number, keyMs: number): Key[] {
  return driftSamples(p, dir, v0, L, t0, t1, keyMs).map((q) => ({ t: q.t, ...q.p }));
}

/**
 * A `continue` finish: on along dir from speed v (yards per ms), changing speed toward `vTarget` at
 * most `accel` (yards per ms per ms) when given; near the sideline margin he turns upfield (at most
 * turnDegPerS); at maxY he settles there with a drift of at most sitYards.
 */
export function cruise(p: Pt, dir: Pt, v0: number, t0: number, t1: number, o: { readonly margin: number; readonly maxY: number; readonly turnDegPerS: number; readonly sitYards: number; readonly keyMs: number; readonly vTarget?: number; readonly accel?: number; readonly lateral?: number; readonly windDown?: { readonly at: number; readonly vTarget: number } }): Key[] {
  let v = v0;
  const out: Key[] = [{ t: t0, ...p }];
  let x = p.x;
  let y = p.y;
  let h = Math.atan2(dir.y, dir.x);
  const ts = grid(t0, t1, o.keyMs);
  for (let i = 1; i < ts.length; i++) {
    const t = ts[i] as number;
    const dt = t - (ts[i - 1] as number);
    // TM6b.4: from `windDown.at` (the old whistle of an extended play) his target speed is the wind-down's.
    const vT = o.windDown !== undefined && t > o.windDown.at + 1e-9 ? o.windDown.vTarget : o.vTarget;
    if (vT !== undefined && o.accel !== undefined) v = v < vT ? Math.min(vT, v + o.accel * dt) : Math.max(vT, v - o.accel * dt);
    const lo = o.margin;
    const hi = FIELD_WIDTH - o.margin;
    const near = x < lo + 1 || x > hi - 1;
    if (near) {
      const want = Math.PI / 2;
      const diff = ((want - h + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const turn = Math.min(((o.turnDegPerS * Math.PI) / 180) * (dt / 1000), o.lateral === undefined || v < 1e-9 ? Infinity : (o.lateral * dt) / v);
      h += Math.max(-turn, Math.min(turn, diff));
    }
    x = Math.max(lo, Math.min(hi, x + Math.cos(h) * v * dt));
    y += Math.sin(h) * v * dt;
    if (y >= o.maxY) {
      y = o.maxY;
      const side = Math.cos(h) === 0 ? (x <= MID_X ? 1 : -1) : Math.sign(Math.cos(h));
      out.push({ t, x, y });
      out.push(...sitDrift({ x, y }, { x: side, y: 0 }, v, o.sitYards, t, t1, o.keyMs).slice(1).map((k) => ({ ...k, x: Math.max(lo, Math.min(hi, k.x)) })));
      return out;
    }
    out.push({ t, x, y });
  }
  return out;
}

export interface FollowOpts {
  readonly start: Pt;
  /** Velocity at t0, yards per ms. */
  readonly vel: Pt;
  readonly t0: number;
  readonly t1: number;
  /** Where he wants to be at t. */
  readonly target: (t: number) => Pt;
  /** Top speed, yards per second. */
  readonly top: number;
  readonly accelMs: number;
  /** He slows as he comes within this of the target. */
  readonly brakeYards: number;
  readonly keyMs: number;
  /**
   * A stalk block: once within `within` of `to` (his man) he is engaged, and from then on keeps that
   * offset from him, moving exactly with him. `own` is a rated blocker: he engages at time `at`
   * instead of by distance, what is left of his offset past `within` closes, and he moves at no more
   * than his own top speed, so a man faster than that leaves him behind, and a man running at him
   * (`man`, where he really is) backs him off at `clear` yards. `met` is told when he engages.
   */
  readonly lock?: { readonly to: (t: number) => Pt; readonly within: number; readonly own?: { readonly at: number; readonly man: (t: number) => Pt; readonly clear: number }; readonly met?: (t: number) => void };
  /** Natural motion (NM6): on contact he takes his man's velocity over this long, not in one key. */
  readonly lockBlendMs?: number;
}

/** Steers toward a moving target point, at most top speed, changing velocity at most top/accelMs. */
export function follow(o: FollowOpts): Key[] {
  const out: Key[] = [{ t: o.t0, ...o.start }];
  let x = o.start.x;
  let y = o.start.y;
  let vx = o.vel.x;
  let vy = o.vel.y;
  const top = o.top / 1000;
  const acc = top / Math.max(1, o.accelMs);
  const ts = grid(o.t0, o.t1, o.keyMs);
  let locked: Pt | null = null;
  let lockedAt = 0;
  let lockVel: Pt = { x: 0, y: 0 };
  // A rated blocker's next spot, moved straight out from his man when it is inside `clear` of him
  // (a little inside contact, so an offset a hair short is left alone), so he keeps his man's motion across him,
  // never through him, and as far as his own top speed from (x, y) lets him. Null when it stands.
  const backOff = (nx: number, ny: number, t: number, dt: number): Pt | null => {
    const own = o.lock?.own;
    if (own === undefined) return null;
    const m = own.man(t);
    const min = own.clear;
    const d = Math.hypot(nx - m.x, ny - m.y);
    if (d >= min) return null;
    const m0 = own.man(t - dt);
    const L = Math.hypot(x - m0.x, y - m0.y);
    const side = L < 1e-6 ? { x: 0, y: -1 } : { x: (x - m0.x) / L, y: (y - m0.y) / L };
    const u = d < 1e-6 || (nx - m.x) * side.x + (ny - m.y) * side.y <= 0 ? side : { x: (nx - m.x) / d, y: (ny - m.y) / d };
    const px = clampX(m.x + u.x * min);
    const py = m.y + u.y * min;
    const far = Math.hypot(px - x, py - y);
    const f = far > top * dt ? (top * dt) / far : 1;
    return { x: x + (px - x) * f, y: y + (py - y) * f };
  };
  for (let i = 1; i < ts.length; i++) {
    const t = ts[i] as number;
    const dt = t - (ts[i - 1] as number);
    const g = o.target(t);
    if (locked !== null && o.lock !== undefined) {
      // Engaged: he keeps his offset from his man and moves with him; with a blend, his own velocity
      // fades into his man's over lockBlendMs, so contact is not a jump in speed.
      const m = o.lock.to(t);
      const B = o.lockBlendMs ?? 0;
      if (B > 0 && t - lockedAt < B) {
        const m0 = o.lock.to(t - dt);
        const w = 1 - smoothstep((t - lockedAt) / B);
        locked = { x: locked.x + (lockVel.x - (m.x - m0.x) / dt) * w * dt, y: locked.y + (lockVel.y - (m.y - m0.y) / dt) * w * dt };
      }
      const gap: number = Math.hypot(locked.x, locked.y);
      if (o.lock.own !== undefined && gap > o.lock.within) {
        const keep: number = Math.max(o.lock.within, gap - top * dt * Math.min(1, (gap - o.lock.within) / Math.max(1e-6, o.brakeYards)));
        locked = { x: (locked.x * keep) / gap, y: (locked.y * keep) / gap };
      }
      let nx: number = clampX(m.x + locked.x);
      let ny: number = m.y + locked.y;
      const far: number = Math.hypot(nx - x, ny - y);
      if (o.lock.own !== undefined && far > top * dt) {
        nx = x + ((nx - x) / far) * top * dt;
        ny = y + ((ny - y) / far) * top * dt;
        locked = { x: nx - m.x, y: ny - m.y };
      }
      const held = backOff(nx, ny, t, dt);
      if (held !== null) locked = { x: held.x - m.x, y: held.y - m.y };
      x = held?.x ?? nx;
      y = held?.y ?? ny;
      out.push({ t, x, y });
      continue;
    }
    const g0 = o.target(t - dt);
    const d = Math.hypot(g.x - x, g.y - y);
    // Inside the brake distance the wanted closing speed falls with the square of the gap, so he
    // closes on a still target by a power law and keeps creeping instead of stopping dead (R5). On
    // top of it he matches the target's own motion (feed-forward), so a moving target is shadowed
    // rather than chased from ever farther back; the total stays at most top speed.
    // (A follower that locks on, a stalk, closes with the plain linear brake: the lock keeps him moving.)
    const close = d < 1e-9 ? 0 : top * Math.min(1, (d / Math.max(1e-6, o.brakeYards)) ** (o.lock === undefined ? 2 : 1));
    let wx = (g.x - g0.x) / dt + (d < 1e-9 ? 0 : ((g.x - x) / d) * close);
    let wy = (g.y - g0.y) / dt + (d < 1e-9 ? 0 : ((g.y - y) / d) * close);
    const wl = Math.hypot(wx, wy);
    if (wl > top) {
      wx *= top / wl;
      wy *= top / wl;
    }
    let dx = wx - vx;
    let dy = wy - vy;
    const dv = Math.hypot(dx, dy);
    const max = acc * dt;
    if (dv > max) {
      dx *= max / dv;
      dy *= max / dv;
    }
    vx += dx;
    vy += dy;
    const nx = clampX(x + vx * dt);
    const ny = y + vy * dt;
    const held = backOff(nx, ny, t, dt);
    if (held !== null) {
      vx = (held.x - x) / dt;
      vy = (held.y - y) / dt;
    }
    x = held?.x ?? nx;
    y = held?.y ?? ny;
    out.push({ t, x, y });
    if (o.lock !== undefined) {
      const m = o.lock.to(t);
      if (o.lock.own !== undefined ? t >= o.lock.own.at - 1e-9 : Math.hypot(m.x - x, m.y - y) <= o.lock.within) {
        locked = { x: x - m.x, y: y - m.y };
        o.lock.met?.(t);
        lockedAt = t;
        lockVel = { x: vx, y: vy };
      }
    }
  }
  return out;
}
