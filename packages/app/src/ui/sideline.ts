// The sideline run (docs/specs/m2-sideline-run.md, S1 and S6; DECISIONS.md, "Out-of-bounds carry
// runs up the sideline", designed, display only). On a play the engine ends out of bounds the
// carrier gets to a lane just inside the sideline, turns up it toward the end zone and steps out in
// the last yards of depth, at the engine's dead spot. On such a completion the catch point is chosen
// so that run is possible. Pure: no Rng, no DOM, no clock; every value comes from motion.json keys
// the caller passes (no key of its own).

import { at, FIELD_WIDTH, MID_X, type Key, type Pt } from "./motion";

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

export interface SidelineOpts {
  /** The lane: how far inside the sideline he runs up it (sidelineMarginYards). */
  readonly laneYards: number;
  /** A corner that turns more than this (degrees) is cut into two (fillet.sharpDeg). */
  readonly bevelDeg: number;
  /** Each end of a cut corner is at most this far from it (fillet.roundRadius). */
  readonly bevelYards: number;
  /** Runs: he is in the lane by this y (los + 1), going level first when the lateral is long. */
  readonly laneBy?: number;
  /** He goes on along `dir` (a unit heading) for `yards` before the sideline path starts (the turn after a handoff or a QB's read); with `laneBy`, never past the dead spot's y. */
  readonly lead?: { readonly dir: Pt; readonly yards: number };
}

/** The turn at b between a-b and b-c, in degrees (0 when straight on). */
function turnDeg(a: Pt, b: Pt, c: Pt): number {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (n < 1e-12) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / n))) * 180) / Math.PI;
}

/** The points with any leg under 1e-6 yd dropped (the first point is kept). */
function dedupe(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) if (out.length === 0 || dist(out[out.length - 1] as Pt, p) > 1e-6) out.push(p);
  return out;
}

/**
 * Every corner of `pts` after the first point that turns more than `deg` is cut into two, each end
 * min(`yards`, half of either leg) from it, until none does (two cuts at most per corner in practice).
 * The first and last points stay.
 */
function bevel(pts: readonly Pt[], deg: number, yards: number): Pt[] {
  let cur = dedupe(pts);
  for (let pass = 0; pass < 4; pass++) {
    let cut = false;
    const out: Pt[] = [cur[0] as Pt];
    for (let i = 1; i < cur.length - 1; i++) {
      const a = cur[i - 1] as Pt;
      const b = cur[i] as Pt;
      const c = cur[i + 1] as Pt;
      if (turnDeg(a, b, c) <= deg + 1e-9) {
        out.push(b);
        continue;
      }
      const la = dist(a, b);
      const lc = dist(b, c);
      const r = Math.min(yards, la / 2, lc / 2);
      if (r < 1e-6) {
        out.push(b);
        continue;
      }
      cut = true;
      out.push({ x: b.x + ((a.x - b.x) / la) * r, y: b.y + ((a.y - b.y) / la) * r }, { x: b.x + ((c.x - b.x) / lc) * r, y: b.y + ((c.y - b.y) / lc) * r });
    }
    out.push(cur[cur.length - 1] as Pt);
    cur = dedupe(out);
    if (!cut) break;
  }
  return cur;
}

/**
 * S1: the points after `a` on his way to the dead spot `b` on a sideline (b.x is 0 or the field
 * width). Up a lane `laneYards` inside the sideline, stepping out at 45 degrees over the last
 * min(lane, depth / 2) yards of depth. He gets to the lane at most 45 degrees off upfield when the
 * depth allows (keeping at least half the depth for the sideline), flatter when it doesn't; with
 * `laneBy` he spends the lateral level first and is in the lane by that y. Corners over `bevelDeg`
 * are cut so none is a plant. With about no depth or lateral, or (with `laneBy`) a dead spot behind
 * `a`, it is the straight line.
 */
export function sidelinePath(a: Pt, b: Pt, o: SidelineOpts): Pt[] {
  // A dead spot behind `a` on a run (a loss past the handoff or the read): the straight line.
  if (o.laneBy !== undefined && b.y < a.y) return [b];
  // The lead never takes him past the dead spot's y: it is cut short there.
  const leadYards = o.lead === undefined ? 0 : o.laneBy !== undefined && o.lead.dir.y > 1e-9 ? Math.min(o.lead.yards, (b.y - a.y) / o.lead.dir.y) : o.lead.yards;
  const from: Pt = o.lead === undefined || leadYards <= 1e-6 ? a : { x: a.x + o.lead.dir.x * leadYards, y: a.y + o.lead.dir.y * leadYards };
  const head = from === a ? [] : [from];
  const dy = b.y - from.y;
  const dir = Math.sign(dy);
  const dep = Math.abs(dy);
  const lat = Math.abs(b.x - from.x);
  if (dep < 1e-6 || lat < 1e-6) return bevel([a, ...head, b], o.bevelDeg, o.bevelYards).slice(1);
  // Inward: from the sideline toward the field.
  const inward = Math.sign(from.x - b.x);
  const lane = Math.min(o.laneYards, lat);
  const L = lat - lane;
  const laneX = b.x + inward * lane;
  const s = Math.min(lane, dep / 2);
  const stepOut: Pt = { x: laneX, y: b.y - dir * s };
  const pts: Pt[] = [a, ...head];
  if (o.laneBy !== undefined) {
    const rise = Math.min(dep / 2, Math.max(0, dir * (o.laneBy - from.y)));
    // Level until `rise` short of the lane x, then 45 degrees to the lane.
    if (L > rise + 1e-6) pts.push({ x: laneX + inward * rise, y: from.y });
    pts.push({ x: laneX, y: from.y + dir * rise });
  } else {
    const rise = Math.min(L, dep / 2, dep - s);
    pts.push({ x: laneX, y: from.y + dir * rise });
  }
  pts.push(stepOut, b);
  return bevel(pts, o.bevelDeg, o.bevelYards).slice(1);
}

export interface CatchOpts {
  /** The catch point as chosen before (after the B1 floor). */
  readonly base: Pt;
  /** The engine's dead spot y. */
  readonly deadY: number;
  /** The sideline he goes to, when the engine sent one (-1 x = 0, 1 the field width); else the catch's half. */
  readonly side?: -1 | 1;
  /** The lane (sidelineMarginYards): candidates stay inside it, and his lateral is measured to it. */
  readonly laneYards: number;
  /** The depth band a catch may move in: B1's floor (or the screen floor) and min(dead spot, max(base y, the class depth)). */
  readonly yLo: number;
  readonly yHi: number;
  /** His drawn track (raw clock, before any bend) and its points a throw can time (R8's window). */
  readonly track: readonly Key[];
  readonly window: readonly Key[];
  /** The throw time throwFor gives for a catch at c, and the flight to c. */
  readonly throwAt: (c: Pt) => number;
  readonly flight: (c: Pt) => number;
  /** His top speed (yd/ms) and acceleration (yd/ms^2), the bend's pace (continuePace) and its largest turn (fillet.sharpDeg). */
  readonly top: number;
  readonly accel: number;
  readonly pace: number;
  readonly maxTurnDeg: number;
  /**
   * The fall-back's next candidate (docs/specs/m2-sideline-ring-fix.md, change 4): pass over this many
   * legal points, cheapest first, before choosing; the base when none is left. 0 when absent. The
   * caller draws each and decides; nothing here draws.
   */
  readonly skip?: number;
}

/** The cost terms (S6): a catch's lateral to the lane past half its depth, its backward yards x 4. */
function sideCost(c: Pt, o: CatchOpts): number {
  const sd = o.side ?? (c.x < MID_X ? -1 : 1);
  const edge = sd < 0 ? c.x : FIELD_WIDTH - c.x;
  const lat = Math.max(0, edge - Math.min(o.laneYards, edge));
  const dep = o.deadY - c.y;
  return Math.max(0, lat - Math.max(0, dep) / 2) + 4 * Math.max(0, -dep);
}

/**
 * S6: the catch point on an out-of-bounds completion, so the sideline run is possible. The base
 * when its cost is under 0.5; else the cheapest legal point (cost plus 0.1 x its distance from the
 * base) on a 1 yd grid around the base (x +-12, y -2 to +1) and around his track's throw-window
 * points (x +-9, y -3 to +9), inside the lane and the depth band. Legal: his bend from where he is
 * at that throw needs at least pace x his speed there (the ring fix's pace floor), and turns at most
 * maxTurnDeg and needs at most pace x top, within his acceleration, or turns no more and needs no
 * more speed than the base's own bend. With `skip`, the legal point after the first `skip` of them.
 */
export function chooseCatch(o: CatchOpts): Pt {
  const base = o.base;
  if (sideCost(base, o) < 0.5) return base;
  const bend = (c: Pt): { turn: number; need: number; v: number; tau: number } => {
    const t = o.throwAt(c);
    const tau = Math.max(1e-6, o.flight(c));
    const p = at(o.track, t);
    const q = at(o.track, t - 25);
    const v = dist(p, q) / 25;
    const dd = dist(p, c);
    const turn = v < 1e-6 || dd < 1e-6 ? 0 : (Math.acos(Math.max(-1, Math.min(1, ((p.x - q.x) * (c.x - p.x) + (p.y - q.y) * (c.y - p.y)) / (dist(p, q) * dd)))) * 180) / Math.PI;
    return { turn, need: dd / tau, v, tau };
  };
  const b0 = bend(base);
  const legal = (c: Pt): boolean => {
    const r = bend(c);
    // The pace floor (docs/specs/m2-sideline-ring-fix.md, change 3): the drawn bend's own rule
    // (timeline.ts, need >= continuePace x v), so he never brakes into the catch.
    if (r.need < o.pace * r.v - 1e-12) return false;
    if (r.turn <= o.maxTurnDeg + 1e-9 && r.need <= o.pace * o.top + 1e-12 && Math.abs(r.need - r.v) <= (o.accel * r.tau) / 2 + 1e-12) return true;
    return r.turn <= b0.turn + 1e-9 && r.need <= b0.need + 1e-12;
  };
  const lo = o.laneYards;
  const hi = FIELD_WIDTH - o.laneYards;
  const seen = new Set<number>();
  const cands: { c: Pt; cost: number }[] = [];
  const add = (i: number, j: number): void => {
    const c = { x: base.x + i, y: base.y + j };
    if (c.x < lo - 1e-9 || c.x > hi + 1e-9 || c.y < o.yLo - 1e-9 || c.y > o.yHi + 1e-9) return;
    // Speed: one number per grid point (i and j are whole yards, on the field, so |j| < 2048).
    const key = i * 4096 + j;
    if (seen.has(key)) return;
    seen.add(key);
    cands.push({ c, cost: sideCost(c, o) + 0.1 * dist(c, base) });
  };
  for (let i = -12; i <= 12; i++) for (let j = -2; j <= 1; j++) add(i, j);
  for (const q of o.window)
    for (let i = Math.ceil(q.x - 9 - base.x); i <= Math.floor(q.x + 9 - base.x); i++)
      for (let j = Math.ceil(q.y - 3 - base.y); j <= Math.floor(q.y + 9 - base.y); j++) add(i, j);
  const baseCost = sideCost(base, o);
  cands.sort((a, b) => a.cost - b.cost || a.c.y - b.c.y || a.c.x - b.c.x);
  let skip = o.skip ?? 0;
  for (const { c, cost } of cands) {
    if (cost >= baseCost - 1e-9) break;
    if (!legal(c)) continue;
    if (skip <= 0) return c;
    skip--;
  }
  return base;
}
