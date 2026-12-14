// Natural motion (docs/specs/m2-play-calling-and-motion.md, "Revision 2026-11-15: natural motion",
// as built). Pure: no Rng, no DOM, no clock. Two parts:
// - a small tie-breaker spread from the FNV-1a hash of the player id, stratified within each side
//   and position group, so two players with the same ratings never move as clones;
// - `decorate`: the designed offsets on a mark's built keys: the cruise wobble (a time warp, NM5),
//   the line's hand fight and the idle sway (NM7), and steering clear of a ball in the air
//   (NM-Open 1), each blended out before a fact anchor so anchors stay exact (NM3).
// Every value comes from data/ui/motion.json `natural` (designed, not fitted).

import { acrossOut, clampX, clearOut, cursorAt, preClearRing, type Across, type Key, type Pt } from "./motion";

/** FNV-1a, 32 bit, over the string's UTF-16 code units. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** u in [0, 1) for a player and a salt. */
export const hashUnit = (id: string, salt: string): number => fnv1a(`${id}|${salt}`) / 2 ** 32;

/** Ranked by u within one group, the r-th of n gets -1 + 2r / (n - 1); a group of one gets 2u - 1. */
export function stratify(ids: readonly string[], salt: string): Map<string, number> {
  const ranked = ids.map((id) => ({ id, u: hashUnit(id, salt) })).sort((a, b) => a.u - b.u || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const n = ranked.length;
  const out = new Map<string, number>();
  ranked.forEach((r, i) => out.set(r.id, n === 1 ? 2 * r.u - 1 : -1 + (2 * i) / (n - 1)));
  return out;
}

/** A period between lo and hi (ms) and a phase, from the hash. */
export function periodOf(id: string, salt: string, lo: number, hi: number): { period: number; phase: number } {
  return { period: lo + (hi - lo) * hashUnit(id, `${salt}:p`), phase: 2 * Math.PI * hashUnit(id, `${salt}:f`) };
}

const smooth = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};
const len = (p: Pt): number => Math.hypot(p.x, p.y);
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });

/** The ball a mark keeps clear of while it is in the air (contract 3 as amended for flight). */
export interface DecorateRing {
  readonly ball: (t: number) => Pt;
  /** The ring while the ball is in the air, and the rest of the time. */
  readonly radius: number;
  readonly heldRadius: number;
  /** The ring holds from here (the snap window's end) to `to`. */
  readonly from: number;
  readonly to: number;
  /** A lineman only steps sideways. */
  readonly sideways: boolean;
  readonly flights: readonly (readonly [number, number])[];
  /** A lineman on an out-of-bounds play: the ring fix's push instead of the sideways one (motion.ts, Across). */
  readonly across?: Across;
  /** A defender on an out-of-bounds play: the catch pre-clear's ring (motion.ts, preClearRing), held through the offsets too. */
  readonly catchClear?: { readonly windowMs: number; readonly rampMs: number };
  /**
   * F6 (docs/specs/m2-motion-playtest-fixes.md, ruling 2): from `from` (a non-OOB catch) to `to` the held
   * ring gives way to where his own keys stand, never more than `inside` yd inside it.
   */
  readonly give?: { readonly from: number; readonly to: number; readonly inside: number };
  /**
   * A lineman whose raw keys come within this many yards of a ball in the air: his drawn speed is held to his top
   * through the flight and FLIGHT_AFTER_MS after, as a lineman's who steps clear of it, without stepping clear.
   * Set on interceptions only (F4's longer flight); elsewhere, where the limit's catch-up after the flight would
   * show (motion-fix section 6), only a lineman who steps clear is held.
   */
  readonly boundNear?: number;
}

export interface DecorateOpts {
  readonly keyMs: number;
  /** First decorated key (the snap) and the whistle. */
  readonly from: number;
  readonly live: number;
  /** He leaves his unnamed track here (NM2): an anchor after it blends no earlier than it. */
  readonly dep: number;
  /** His own top speed (yd per ms), for the cruise mask. */
  readonly top: number;
  readonly anchors: readonly number[];
  readonly blendMs: number;
  /** Designed break arcs (the wobble is off there, so a plant keeps its shape). */
  readonly arcs: readonly (readonly [number, number])[];
  /** rampScale: the fade in and out run this many times slower (a time scale, so the wobble can follow the raw clock); 1 when absent. */
  readonly wobble: { readonly share: number; readonly period: number; readonly phase: number; readonly rampScale?: number } | null;
  /** The hand fight (NM7), or null. */
  readonly offset: ((t: number) => Pt) | null;
  readonly idle: { readonly yards: number; readonly period: number; readonly phase: number; readonly minYps: number; readonly rampMs: number; readonly from: number; readonly holds: readonly (readonly [number, number])[] } | null;
  readonly ring: DecorateRing | null;
  /** The settle's slow-down starts here (motion.ts settleWarp, applied after); the sway decides on the speed he had then. */
  readonly settleFrom: number;
  /** Anchor-demanded legs: no cap on the wobble there (N1 is the leg's own). */
  readonly demanded: readonly (readonly [number, number])[];
  /**
   * Stretches the drawn speed limit (`cap`) leaves alone (round 8): a run anchored at its end, such as
   * the named tackler's run to the ball and a carrier's re-timed carry, is the anchor's to time.
   */
  readonly capFree?: readonly (readonly [number, number])[];
  /**
   * A fact anchor after which his wobble fades in again from nothing, as at a departure (round 9): the
   * warp fades out into the anchor (NM3), and without this it came back whole on the key after it.
   */
  readonly wobbleFrom?: number;
  /**
   * His drawn speed limit (yd per ms), or none: off anchor-demanded legs and anchors, the offsets
   * together (wobble, hand fight, sway, steering clear) never move him from one key to the next
   * faster than this, or than his raw keys move there when that is faster.
   */
  readonly cap?: number;
  /** From this time on, this limit in place of `cap` (round 10: the named tackler's, from his departure). */
  readonly capFrom?: readonly [number, number];
}

/**
 * Past a flight's end he still keeps clear for this long (ms). On keys he keeps FLIGHT_KEY_YARDS past
 * the flight ring and steers for FLIGHT_MARGIN past it: a ball in the air moves up to 0.75 yd between
 * keys, so a ring held on keys alone could be cut between them.
 */
const FLIGHT_AFTER_MS = 300;
const FLIGHT_KEY_YARDS = 0.3;
const FLIGHT_MARGIN = 0.45;
/** While a lineman steps clear at his top, the smaller key margin he keeps past the flight ring (no touch between keys, A3). */
const STEP_KEY_YARDS = 0.15;

const inAny = (t: number, iv: readonly (readonly [number, number])[]): boolean => iv.some(([a, b]) => t >= a - 1e-9 && t <= b + 1e-9);

/**
 * The designed offsets on a mark's keys from `from` to `live` (keys before are kept). Causal: the
 * key at t uses his raw keys up to t, and a thrown ball's path only from the first key after the throw.
 */
export function decorate(raw: readonly Key[], o: DecorateOpts): Key[] {
  return decorateBoth(raw, o, false).keys;
}

/**
 * decorate's keys and, with `wantFree`, his sway-free path (docs/specs/m2-8bit-players.md, the pose
 * measures, lead 2026-12-13): the same drawing with the idle sway's weight held at zero, every other
 * offset, the ring and the speed limit applied the same, in the same pass. The drawn keys are exactly
 * decorate's. `free` is `keys` itself when the sway never moved him.
 */
export function decorateBoth(raw: readonly Key[], o: DecorateOpts, wantFree = true): { readonly keys: Key[]; readonly free: Key[] } {
  const step = o.keyMs;
  if (raw.length === 0 || o.live <= o.from) {
    const same = [...raw];
    return { keys: same, free: same };
  }
  const set = new Set<number>();
  for (let t = Math.ceil(o.from / step - 1e-9) * step; t < o.live - 1e-6; t += step) set.add(t);
  // No key at the departure or the throw: their times depend on the result, and a key there would
  // change how the frames just before it are drawn (R-C9). Anchors are fact times after them.
  for (const t of [o.from, o.live, ...o.anchors]) if (t >= o.from - 1e-9 && t <= o.live + 1e-9) set.add(t);
  // While a ball is in the air, ringed marks get a key every half step too, so the ring holds
  // between keys as well (a kick can pass more than a yard in one key). Only from the throw or kick.
  if (o.ring !== null)
    for (const [a, b] of o.ring.flights)
      for (let t = Math.ceil(a / step) * step + step / 2; t < Math.min(b + FLIGHT_AFTER_MS, o.live, o.ring.to); t += step) if (t > a) set.add(t);
  const ts = [...set].sort((a, b) => a - b).filter((t, i, all) => i === 0 || t - (all[i - 1] as number) > 1e-6);
  // His raw place at t: at() from the segment read last, as the reads mostly rise, and the last four reads
  // kept by exact t, as each knot reads the same few times again (speed, round 12). Every answer is at()'s.
  const Rc = cursorAt(raw);
  let t0 = NaN;
  let t1 = NaN;
  let t2 = NaN;
  let t3 = NaN;
  let p0: Pt = { x: 0, y: 0 };
  let p1 = p0;
  let p2 = p0;
  let p3 = p0;
  const R = (t: number): Pt => {
    if (t === t0) return p0;
    if (t === t1) return p1;
    if (t === t2) return p2;
    if (t === t3) return p3;
    const p = Rc(t);
    t3 = t2;
    p3 = p2;
    t2 = t1;
    p2 = p1;
    t1 = t0;
    p1 = p0;
    t0 = t;
    p0 = p;
    return p;
  };
  const rawV = (t: number): number => len(sub(R(t), R(t - step))) / step;
  // NM3: every offset fades out before an anchor (never before the departure for one after it).
  const keep = (t: number): number => {
    let s = 0;
    for (const a of o.anchors) {
      if (t > a + 1e-9) continue;
      const w0 = a < o.dep - 1e-9 ? a - o.blendMs : Math.max(a - o.blendMs, o.dep);
      if (t < w0 - 1e-9) continue;
      s = Math.max(s, a - w0 < 1e-6 ? 1 : smooth((t - w0) / (a - w0)));
    }
    return 1 - s;
  };
  /** keep() at each knot, read several times a knot (speed, round 12). */
  const keepAt = ts.map(keep);
  // NM5: the wobble, a time warp on steady stretches above half his top, off arcs; faded in slowly, out quickly.
  const delta: number[] = [];
  let m = 0;
  ts.forEach((t, i) => {
    // His raw speed one key back: a knot just after a throw never depends on motion after it (R-C9).
    const tl = Math.min(t, o.live) - step;
    const v0 = rawV(tl);
    const v1 = rawV(tl - step);
    const want = o.wobble !== null && t < o.settleFrom && v0 >= 0.5 * o.top && v1 >= 0.5 * o.top && Math.abs(v0 - v1) <= 0.1 * o.top && !inAny(tl, o.arcs) ? 1 : 0;
    const dt = i === 0 ? step : t - (ts[i - 1] as number);
    const rs = o.wobble?.rampScale ?? 1;
    m = want > m ? Math.min(want, m + dt / (300 * rs)) : Math.max(want, m - dt / (100 * rs));
    if (o.wobbleFrom !== undefined && Math.abs(t - o.wobbleFrom) < 1e-6) m = 0;
    const w = o.wobble;
    // A mark already near 1.14 x his top (a carry anchored to the whistle) breathes less, never past it:
    // with a drawn speed limit (o.cap) the limit itself holds him under it, so off the anchor blends he
    // keeps his whole wobble and near the limit still varies, slower on its slow half (2026-11-28, N4).
    // Inside a blend before an anchor the wobble is still cut to the room he has, as before.
    const limited = o.cap !== undefined && (keepAt[i] as number) >= 1 - 1e-9 && !inAny(t, o.capFree ?? []);
    const room = w === null || v0 < 1e-9 || inAny(t, o.demanded) || limited ? 1 : Math.max(0, Math.min(1, (1.145 * o.top - v0) / (w.share * v0)));
    m = Math.min(m, room);
    delta.push(w === null ? 0 : ((w.share * w.period) / (2 * Math.PI)) * m * Math.sin((2 * Math.PI * t) / w.period + w.phase));
  });
  // A thrown or kicked ball: from the throw he eases out of where it will pass, and back.
  /** `pace` (yd/ms): an even-paced step clear that his top can't make in time, so it runs as a demanded leg at that pace (round 6). */
  const avoid: { a: number; tc: number; b: number; n: Pt; need: number; lin: boolean; pace: number; land: number }[] = [];
  const rg = o.ring;
  if (rg !== null)
    for (const [a0, b] of rg.flights) {
      // From the first key at or after the throw, so no frame before the throw changes (R-C9).
      const a = Math.ceil(a0 / step - 1e-9) * step;
      if (a0 < o.from || a > Math.min(o.live, rg.to)) continue;
      let best = Infinity;
      let tc = a;
      for (let tau = a; tau <= Math.min(o.live, b + FLIGHT_AFTER_MS, rg.to) + 1e-9; tau += step) {
        const dd = len(sub(R(tau), rg.ball(tau))) - rg.radius;
        if (dd < best) {
          best = dd;
          tc = tau;
        }
      }
      if (best >= FLIGHT_MARGIN || tc <= a + 1e-6) continue;
      // His step clear has a speed budget (2026-11-28/29): when its smoothstep's peak (1.5 x need /
      // (tc - a)) would pass his top, he steps at an even pace instead, at his top, and gets as far
      // clear as that allows (the drawn limit below holds the rest).
      const want = FLIGHT_MARGIN - best;
      // When even that leaves the ball inside the flight ring, contract 3 wins and he steps clear in full.
      const fast = (1.5 * want) / (tc - a) > o.top;
      const lin = fast && best + o.top * (tc - a) >= (rg.sideways ? STEP_KEY_YARDS : FLIGHT_KEY_YARDS);
      const needMax = lin ? o.top * (tc - a) : want;
      // Round 6 (code review 2026-11-30): when even his top can't clear it in time, he steps the full
      // need at an even pace, the slowest that clears it, as an anchor-demanded leg (no cap at that pace),
      // instead of a smoothstep whose peak the cap held back and contract 3 then made up in one key.
      const pace = fast && !lin ? want / (tc - a) : 0;
      // Across the ball's line of flight (a mark on the line can't step clear along it).
      const bv = sub(rg.ball(tc + step / 2), rg.ball(tc - step / 2));
      const bl = len(bv);
      const rel = sub(R(tc), rg.ball(tc));
      let n = rel;
      if (bl > 1e-9) {
        const along = (rel.x * bv.x + rel.y * bv.y) / bl;
        n = { x: rel.x - (bv.x / bl) * along, y: rel.y - (bv.y / bl) * along };
        if (len(n) < 1e-3) n = { x: -bv.y / bl, y: bv.x / bl };
      }
      // A lineman steps clear across the line of flight too: sideways alone can put the ball on top of him.
      if (len(n) < 1e-9) n = { x: R(tc).x <= rg.ball(tc).x ? -1 : 1, y: 0 };
      const nl = len(n);
      if (nl > 1e-9) avoid.push({ a, tc, b: tc + FLIGHT_AFTER_MS, n: { x: n.x / nl, y: n.y / nl }, need: Math.min(want, needMax), lin: lin || pace > 0, pace, land: b });
    }
  /** A step clear's weight at t: up to its closest pass at an even pace (or a smoothstep when his top allows it), then eased back. */
  const avoidW = (v: (typeof avoid)[number], t: number): number => (t <= v.a || t >= v.b ? 0 : t <= v.tc ? (v.lin ? (t - v.a) / (v.tc - v.a) : smooth((t - v.a) / (v.tc - v.a))) : 1 - smooth((t - v.tc) / (v.b - v.tc)));
  /**
   * He has a ball in the air to step clear of (a lineman's step-clear speed limit applies through the
   * flight). Not every pass near him: where his raw keys already run at a steady speed, a limit there
   * holds him flat (N4, the field-goal rush).
   */
  const nearFlight =
    avoid.length > 0 ||
    (rg !== null &&
      rg.boundNear !== undefined &&
      rg.flights.some(([a0, b]) => {
        if (a0 < o.from) return false;
        for (let tau = Math.ceil(a0 / step - 1e-9) * step; tau <= Math.min(o.live, b + FLIGHT_AFTER_MS, rg.to) + 1e-9; tau += step) if (len(sub(R(tau), rg.ball(tau))) < (rg.boundNear as number)) return true;
        return false;
      }));
  // Where his raw motion may start to depend on the result (his departure, a throw or kick): a knot
  // just after one reads his speed one key back, so nothing before it changes (R-C9).
  const cuts = [o.dep, ...(o.ring?.flights.map((f) => f[0]) ?? [])];
  /**
   * The held ring at t around the ball b. Inside the catch's give (F6) it is where his own key stands (never
   * past the held ring), less a slack for the offsets that shrinks from `inside` at the catch to nothing at
   * the window's end, so an offset toward the ball is eased out rather than pushed in one key; never below the floor.
   */
  const heldAt = (t: number, b: Pt): number => {
    const g = rg?.give;
    if (rg === null || g === undefined || t < g.from - 1e-9 || t >= g.to - 1e-9) return rg?.heldRadius ?? 0;
    const slack = g.inside * (1 - (t - g.from) / Math.max(1e-9, g.to - g.from));
    return Math.max(rg.heldRadius - g.inside, Math.min(rg.heldRadius, len(sub(R(t), b))) - slack);
  };
  /** His side of the field at `from`, for the idle sway's mirror (R-C2), read once (speed, round 12). */
  const sideFrom = R(o.from).x < 53.3 / 2 ? -1 : 1;
  /**
   * The knots, drawn once with every step clear held to his limit. Where the limit held a step clear
   * back far enough that contract 3 then had to push him (an escape), that step clear is drawn again as
   * a demanded move, its own step added to his limit (round 6, code review 2026-11-30): it is never
   * held back to be made up in one key, and no other step clear loses its limit.
   */
  // `sway` false: the sway-free path (the idle sway's weight held at zero); `swayed` says whether the sway ever moved him.
  const drawKnots = (free: ReadonlySet<number>, sway = true): { out: Key[]; escaped: Set<number>; swayed: boolean } => {
  const out: Key[] = raw.filter((q) => q.t < (ts[0] as number) - 1e-9);
  const escaped = new Set<number>();
  let swayed = false;
  let idleW = 0;
  let sideMem = 0;
  ts.forEach((t, i) => {
    const dt = i === 0 ? step : t - (ts[i - 1] as number);
    const base = R(t + (delta[i] as number));
    let ox = 0;
    let oy = 0;
    if (o.offset !== null) {
      const f = o.offset(t);
      ox += f.x;
      oy += f.y;
    }
    for (const v of avoid) {
      if (t <= v.a || t >= v.b) continue;
      const w = avoidW(v, t);
      ox += v.n.x * v.need * w;
      oy += v.n.y * v.need * w;
    }
    // NM7: the idle sway once his own motion has died away (never with the ball): an ellipse, so he
    // is never still; near the ball along the ring and outward only.
    if (o.idle !== null && sway) {
      const I = o.idle;
      // His speed over the key that ends here (R-C5: the key after he comes to rest already sways),
      // or one key back when a cut falls inside that key.
      const tv = Math.min(t, o.settleFrom);
      const tq = cuts.some((c) => c > tv - step + 1e-9 && c < tv - 1e-9) ? tv - step : tv;
      const want = t >= I.from && !inAny(t, I.holds) && rawV(tq) * 1000 < I.minYps ? 1 : 0;
      // Clamped at want both ways, as the wobble's fade is (it used to drop a step below 1 on every
      // other key, a zigzag the settle replayed). Never above the anchor blend, so a sway faded out
      // into an anchor (a catch) doesn't pop back in after it (2026-11-28).
      idleW = Math.min(want > idleW ? Math.min(want, idleW + dt / I.rampMs) : Math.max(want, idleW - dt / I.rampMs), keepAt[i] as number);
      if (idleW > 0) {
        swayed = true;
        const ph = (2 * Math.PI * t) / I.period + I.phase;
        // Mirrored with his side of the field, so a mirrored formation sways as a mirror image (R-C2).
        const sideX = sideFrom;
        let u: Pt = { x: Math.cos(I.phase), y: Math.sin(I.phase) };
        let near = false;
        // The ball one key back: the sway's direction never depends on a throw at most one key old (R-C9).
        const bLag = rg === null ? null : rg.ball(Math.ceil(t / step - 1e-9) * step - step);
        if (rg !== null && bLag !== null && t <= rg.to) {
          const b = bLag;
          const d = len(sub(base, b));
          if (d < rg.radius + 1 && d > 1e-6) {
            u = { x: -(base.y - b.y) / d, y: (base.x - b.x) / d };
            near = true;
          }
        }
        const nrm = { x: -u.y, y: u.x };
        let sign = 1;
        if (near && bLag !== null) {
          const b = bLag;
          sign = nrm.x * (base.x - b.x) + nrm.y * (base.y - b.y) >= 0 ? 1 : -1;
        }
        const along = I.yards * Math.sin(ph) * idleW;
        const across = (I.yards / 2) * (near ? 0.5 * (1 + Math.cos(ph)) : Math.cos(ph)) * idleW * sign;
        // Away from the ball the ellipse is drawn for his side of the field and mirrored on the other.
        ox += (u.x * along + nrm.x * across) * (near ? 1 : sideX);
        oy += u.y * along + nrm.y * across;
      }
    }
    // Inside a blend the wobble's warp fades with the offsets, so at the anchor he is exactly on his raw key.
    const k = keepAt[i] as number;
    const r = k < 1 ? R(t) : base;
    let x = clampX(r.x + (base.x + ox - r.x) * k);
    let y = r.y + (base.y + oy - r.y) * k;
    // Contract 3 is a hard rule: no offset takes him inside the ring. A ring that ends at the whistle
    // (an offensive mark's) doesn't hold on the whistle key itself: the ball can be respotted there (an
    // incompletion), and with the settle from the whistle that key is drawn (round 6).
    const ringOn = (tt: number): boolean => rg !== null && tt >= rg.from && tt <= rg.to && !(tt >= o.live - 1e-9 && rg.to <= o.live + 1e-9);
    // The catch pre-clear's ring at t (ringEase's), or null: no offset takes him back inside it.
    const clearAt = (tt: number): { P: Pt; R: number } | null => {
      if (rg === null || rg.catchClear === undefined || !ringOn(tt)) return null;
      const r = preClearRing(tt, rg.flights.filter(([, c]) => c >= rg.from && c <= rg.to), rg.catchClear.windowMs, rg.catchClear.rampMs, () => rg.heldRadius, () => rg.radius);
      return r === null ? null : { P: rg.ball(Math.min(r.c, rg.to - 1)), R: r.R };
    };
    const outOfClear = (q: Pt, tt: number): Pt => {
      const pc = clearAt(tt);
      return pc === null || Math.hypot(q.x - pc.P.x, q.y - pc.P.y) >= pc.R - 1e-9 ? q : clearOut(q, pc.P, pc.R, rg?.sideways === true);
    };
    if (rg !== null && ringOn(t)) {
      const b = rg.ball(t);
      const flying = rg.flights.some(([a, e]) => t >= a && t <= e);
      // While he steps clear at his top (a budgeted avoid), he keeps a smaller key margin past the flight
      // ring: the full one would need more than his top (lead's call, 2026-11-29; test-writer round 3).
      const stepping = rg.sideways && avoid.some((v) => v.lin && t > v.a && t < v.b);
      const Rr = flying ? rg.radius + (stepping ? STEP_KEY_YARDS : FLIGHT_KEY_YARDS) : heldAt(t, b);
      const d = Math.hypot(x - b.x, y - b.y);
      if (d >= 1.5 * Rr) sideMem = 0;
      const bv = flying ? sub(rg.ball(t + step / 2), rg.ball(t - step / 2)) : { x: 0, y: 0 };
      if (d < Rr && flying && len(bv) > 1e-6) {
        // Out across the ball's line of flight, not along it.
        const bh = { x: bv.x / len(bv), y: bv.y / len(bv) };
        const along = (x - b.x) * bh.x + (y - b.y) * bh.y;
        const ax = { x: -bh.y, y: bh.x };
        const c = (x - b.x) * ax.x + (y - b.y) * ax.y;
        const side = Math.abs(c) < 1e-6 ? (x <= b.x ? -1 : 1) * Math.sign(ax.x || 1) : Math.sign(c);
        const need = Math.sqrt(Math.max(0, Rr * Rr - along * along));
        x = clampX(b.x + bh.x * along + ax.x * side * need);
        y = b.y + bh.y * along + ax.y * side * need;
      } else if (d < Rr) {
        if (rg.sideways && rg.across !== undefined) {
          // The ring fix's push, as ringFix's: on the field, and in depth on a lateral ball.
          const q = acrossOut({ x, y }, b, Rr, t, rg.ball, rg.across);
          x = q.x;
          y = q.y;
        } else if (rg.sideways) {
          const dy = y - b.y;
          // He keeps the side he was pushed to (as ringFix does), never across the ball.
          const rs = R(t).x - b.x;
          if (Math.abs(rs) > 0.3 || sideMem === 0) sideMem = Math.abs(rs) > 1e-9 ? Math.sign(rs) : x >= b.x ? 1 : -1;
          if (Math.abs(dy) < Rr) x = clampX(b.x + sideMem * Math.sqrt(Rr * Rr - dy * dy));
        } else if (d > 1e-9) {
          x = clampX(b.x + ((x - b.x) / d) * Rr);
          y = b.y + ((y - b.y) / d) * Rr;
        }
      }
    }
    {
      const q = outOfClear({ x, y }, t);
      x = q.x;
      y = q.y;
    }
    // The offsets, the step clear of a ball in the air and contract 3's push included, add no speed past
    // his limit (2026-11-28/29): the key is held within it of the one before, and catches up when they
    // ask for less. While a ball he has to step clear of is in the air, and FLIGHT_AFTER_MS after, a
    // lineman's limit is his top (his step clear may not take him past it, lead's call 2026-11-29). An anchor stays exact.
    const prev = out[out.length - 1];
    if (o.cap !== undefined && prev !== undefined && k > 0 && !inAny(t, o.demanded) && !inAny(t, o.capFree ?? [])) {
      // From the key after the first one at or after the throw, as the avoid itself (a knot there would
      // show the flight in frames before the throw, R-C9).
      const inAir = rg !== null && rg.sideways && nearFlight && rg.flights.some(([a0, e0]) => t > Math.ceil(a0 / step - 1e-9) * step + 1e-9 && t <= e0 + FLIGHT_AFTER_MS + step);
      // His step clear of a ball in the air is a demanded move (round 6): its own step this key is
      // added to his limit, so the limit never holds it back for contract 3 to make up in one key.
      const stepAdd = avoid.reduce((acc, v, vi) => acc + ((free.has(vi) || v.pace > 0) && t > v.a && t <= v.tc + 1e-9 ? v.need * Math.abs(avoidW(v, t) - avoidW(v, prev.t)) : 0), 0);
      const capT = o.capFrom !== undefined && prev.t >= o.capFrom[0] - 1e-9 ? o.capFrom[1] : o.cap;
      const L = Math.max((inAir ? Math.min(capT, o.top) : capT) * (t - prev.t), len(sub(R(t), R(prev.t)))) + stepAdd;
      const d = Math.hypot(x - prev.x, y - prev.y);
      if (d > L + 1e-12) {
        const lx = clampX(prev.x + ((x - prev.x) * L) / d);
        const ly = prev.y + ((y - prev.y) * L) / d;
        // Contract 3 still wins (A3, N6): where the held key would be inside the ring itself (the
        // flight ring and its key margin in the air, else the held ring), he takes the ring's push there instead.
        const bb = rg === null ? null : rg.ball(t);
        const ringR = rg === null || bb === null ? 0 : rg.flights.some(([a0, e0]) => t >= a0 && t <= e0) ? rg.radius + (rg.sideways && avoid.some((v) => v.lin && t > v.a && t < v.b) ? STEP_KEY_YARDS : FLIGHT_KEY_YARDS) : heldAt(t, bb);
        const dl = bb === null ? Infinity : Math.hypot(lx - bb.x, ly - bb.y);
        if (rg === null || bb === null || !ringOn(t) || dl >= ringR) {
          const q = outOfClear({ x: lx, y: ly }, t);
          x = q.x;
          y = q.y;
        } else if (dl > 1e-9) {
          // Contract 3 still wins (A3, N6), with the smallest push (round 6): from the held key out to the
          // ring's edge, not all the way to where the unheld offsets wanted him.
          x = clampX(bb.x + ((lx - bb.x) / dl) * ringR);
          y = bb.y + ((ly - bb.y) / dl) * ringR;
          // Only escapes while the ball is still in the air count: after it comes down (a catch) the ball
          // can go where the result says, and that must not change frames before (R-C9, round 6).
          avoid.forEach((v, vi) => {
            if (t > v.a && t < v.b && t <= v.land + 1e-9) escaped.add(vi);
          });
        }
      }
    }
    out.push({ t, x, y });
  });
  return { out, escaped, swayed };
  };
  const finish = (sway: boolean): { out: Key[]; swayed: boolean } => {
  const first = drawKnots(new Set(), sway);
  const out = first.escaped.size === 0 ? first.out : drawKnots(first.escaped, sway).out;
  // His raw keys between knots (a key at an incompletion's throw, a leg's start) stay keys: there he
  // is his raw key plus the offsets interpolated between the knots, so a frame before a throw never
  // depends on the knot after it (R-C9, R-C20).
  const knots = out.filter((q) => q.t >= (ts[0] as number) - 1e-9);
  const offAt = (i: number): Pt => sub(knots[i] as Key, R((knots[i] as Key).t));
  const extra: Key[] = [];
  let j = 0;
  for (const q of raw) {
    if (q.t <= (ts[0] as number) + 1e-9 || q.t >= o.live - 1e-9 || set.has(q.t)) continue;
    while (j < knots.length - 2 && (knots[j + 1] as Key).t < q.t) j++;
    const a = knots[j] as Key;
    const b = knots[j + 1] as Key;
    if (q.t <= a.t + 1e-6 || q.t >= b.t - 1e-6) continue;
    const f = (q.t - a.t) / (b.t - a.t);
    const oa = offAt(j);
    const ob = offAt(j + 1);
    extra.push({ t: q.t, x: clampX(q.x + oa.x + (ob.x - oa.x) * f), y: q.y + oa.y + (ob.y - oa.y) * f });
  }
  return { out: extra.length === 0 ? out : [...out, ...extra].sort((p, q) => p.t - q.t), swayed: first.swayed };
  };
  const drawn = finish(true);
  // The sway-free path only where the sway moved him at all (else it is the drawing itself).
  return { keys: drawn.out, free: wantFree && drawn.swayed ? finish(false).out : drawn.out };
}
