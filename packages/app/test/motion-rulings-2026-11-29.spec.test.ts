// Spec tests for three 2026-11-29 rulings in docs/specs/m2-play-calling-and-motion.md, written by
// test-writer from the spec, not the code:
// - "Revision 2026-11-29 (Joseph's ruling): each man in the kick rush gets his own release and pace
//   (natural.kickRush)": KS-C2 to KS-C6 (KS-C1 is KS-C2's unrated half). Built for the DLs only (the
//   lead's call, the same day: on an LB the delay put him under the kick, seed 6 play 966).
// - "Revision 2026-11-29 (Joseph's ruling): the onside hang is 675 ms": OK-C2, OK-C3.
// - "Revision 2026-11-21: long fumble returns fit the cap" (built 2026-11-29, motion.json version 7):
//   the LR-C criteria LR-M1 and LR-M2 are done on (LR-C1, LR-C2, LR-C4 to LR-C8, LR-C13's
//   "can fail" part). LR-C3 (the 400-game hash comparison) and LR-C9 (heavy) are LR-M3's.
//   LR-C10 to LR-C12 are other files passing unchanged, run and reported, not restated here.
//
// Readings:
// - "Before the change" (KS-C3, KS-C5, OK-C3) can't be built from the code after it. Each is read as
//   the key's own effect: the same build with the key set to the value that undoes it (kickRush
//   {releaseMs 0, paceShare 0}; onsideMs 600). KS-C5 and OK-C3 then say no other play reads the key:
//   every other timeline is identical, key for key, with the key changed.
// - A man's kick-rush delay: his rush leaves from a key placed at his release. With the delay undone
//   all the DLs leave from one key, the line's release; his own release key is the first one at or
//   after it that is off the 25 ms grid. Delay = (his - the line's) / k, raw ms. His pace multiplier is
//   the ratio of his peak raw chord speed to the same build with paceShare 0. Both on raw keys
//   (ctx.natural = false), where nothing but the plan moves him.
// - LR: the readings of "Acceptance criteria" under the long-fumble-return revision. The raw clock is
//   (t - snapAt) / k. The pick-up: the first sample (1 ms) of the run, ending at the whistle, with
//   the ball on the recoverer as it is at the whistle (to 0.001 yd). d: the straight line from the
//   ball at the pick-up to the ball at the whistle. U = pick-up + d / nat.top x 1000 + nat.accelMs / 2
//   + decelMs / 2. Fitted: U more than one key over live.maxMs; unfitted: at least one key under.
//   s = d / (return ms - nat.accelMs / 2 - decelMs / 2) x 1000. Peak: N1's central difference and the
//   forward 25 ms window over the return keys, as LC-C4 reads it.
// - The ten plays: the table's, play N = the N-th event with t === "play" of
//   playGame(seed, seed % 2 === 0 ? "home" : "away", seed), drawn with the app's ratings (speed,
//   agility, awareness, as strip-sack-ball.spec reads app.ts motionRatings()); with no ratings, the
//   nine the spec lists.

import { describe, expect, it } from "vitest";
import type { PlayResult } from "@clipboard-football/shared";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { MotionError, parseMotion, type Motion } from "../src/ui/templates";
import { at, timeline, type Key, type Pt, type Timeline, type TimelineCtx, type TLMark } from "../src/ui/timeline";
import { ALL_FIXTURES, KICKOFF_RETURN, KICKOFF_TOUCHBACK, PUNT_RETURNED, FAIR_CATCH, snap } from "./fixtures";
import { KO_FAIR, KO_OOB, KO_SHORT, KR_DEEP, KR_FOUL, KR_FUMBLE, KR_LONG, KR_TD, krShort, ONSIDE_KICKERS, ONSIDE_RECEIVERS } from "./kickoff-return.fixtures";
import { ctxOf, motion, motionRaw, personnel, tableRatings, templates, type Ratings } from "./player-reactions.checks";
import { playRecordedGame as playGame } from "./support";

const KEY = 25;
const EPS = 1e-9;
const SLOW = { timeout: 900_000 };
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const natOf = (m: TLMark): NonNullable<TLMark["nat"]> => {
  if (m.nat === undefined) throw new Error(`${m.side}${m.slot}: no natural-motion record`);
  return m.nat;
};
const topOf = (m: TLMark): number => natOf(m).top / natOf(m).k;
const ms = (tl: Timeline, t: number): string => `${(t - tl.snapAt).toFixed(0)} ms`;
const draw = (ev: PlayEvent, ratings?: Ratings, m: Motion = motion, extra: Partial<TimelineCtx> = {}): Timeline => timeline({ event: ev, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, ctxOf(ratings, m, extra));
const keysOf = (tl: Timeline): unknown => ({ marks: tl.marks.map((m) => [m.playerId, m.keys]), ball: tl.ball, liveEnd: tl.liveEnd, labels: tl.labels });
const withNatural = (patch: Partial<Motion["natural"]>): Motion => ({ ...motion, natural: { ...motion.natural, ...patch } });

/** App games, the N-th play event counting from 1, with the app's ratings and numbers (strip-sack-ball.spec's gameCtx). */
interface Game {
  readonly seed: number;
  readonly plays: readonly PlayEvent[];
  readonly ratings: Ratings;
  readonly numbers: Readonly<Record<string, number>>;
}
const gameCache = new Map<number, Game>();
function game(seed: number): Game {
  const hit = gameCache.get(seed);
  if (hit !== undefined) return hit;
  const g = playGame(seed, seed % 2 === 0 ? "home" : "away", seed);
  const first = g.sent.find((m) => m.t === "step");
  if (first === undefined || first.t !== "step") throw new Error("no step");
  const players = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
  const out: Game = {
    seed,
    plays: g.events.filter((e): e is PlayEvent => e.t === "play"),
    ratings: Object.fromEntries(players.map((p) => [p.id, { speed: p.ratings.speed, agility: p.ratings.agility, awareness: p.ratings.awareness }])),
    numbers: Object.fromEntries(players.map((p) => [p.id, p.number])),
  };
  gameCache.set(seed, out);
  return out;
}

// ================================================================ kick rush (KS-C2 to KS-C6)

const fieldKick = (ev: PlayEvent): boolean => ev.play.kind === "fieldGoal" || ev.play.kind === "extraPoint";
/** KS-C1's fixtures: every field goal and extra point in ALL_FIXTURES. */
const KICKS = Object.entries(ALL_FIXTURES).filter(([, ev]) => fieldKick(ev));
const UNDONE = withNatural({ kickRush: { releaseMs: 0, paceShare: 0 } });
const RATINGS: readonly { readonly name: string; readonly of: (ev: PlayEvent) => Ratings | undefined }[] = [
  { name: "no ratings", of: () => undefined },
  { name: "the test's rating table", of: (ev) => tableRatings(ev) },
];

/** The spec's measurement (N1 to N7): samples every 25 ms from the snap to the end of the settle. */
interface Meas {
  readonly t: number[];
  readonly p: Pt[];
  readonly v: number[];
  readonly a: number[];
  readonly lat: number[];
}
function measure(tl: Timeline, m: TLMark): Meas {
  const t: number[] = [];
  const p: Pt[] = [];
  for (let s = tl.snapAt; s <= tl.liveEnd + tl.settleMs + EPS; s += KEY) {
    t.push(s);
    p.push(at(m.keys, s));
  }
  const n = t.length;
  const v = t.map((_, i) => (i === 0 || i === n - 1 ? NaN : dist(p[i + 1] as Pt, p[i - 1] as Pt) / 0.05));
  const a = t.map((_, i) => (i < 2 || i > n - 3 ? NaN : ((v[i + 1] as number) - (v[i - 1] as number)) / 0.05));
  const head = t.map((_, i) => (i === 0 || i === n - 1 ? NaN : Math.atan2((p[i + 1] as Pt).y - (p[i - 1] as Pt).y, (p[i + 1] as Pt).x - (p[i - 1] as Pt).x)));
  const lat = t.map((_, i) => {
    if (i < 2 || i > n - 3 || (v[i] as number) < 1 || (v[i - 1] as number) < 1 || (v[i + 1] as number) < 1) return NaN;
    let d = (head[i + 1] as number) - (head[i - 1] as number);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return ((v[i] as number) * Math.abs(d)) / 0.05;
  });
  return { t, p, v, a, lat };
}

/** N3 on one Timeline: every same-side same-position pair's RMS speed difference where both move (>= 400 ms in common). */
function n3(tl: Timeline): { pairs: number; low: string[] } {
  const low: string[] = [];
  let pairs = 0;
  for (const [i, a] of tl.marks.entries())
    for (const b of tl.marks.slice(i + 1)) {
      if (a.side !== b.side || a.position !== b.position) continue;
      const A = measure(tl, a);
      const B = measure(tl, b);
      let n = 0;
      let s = 0;
      A.v.forEach((v, j) => {
        const w = B.v[j] as number;
        if (Number.isNaN(v) || Number.isNaN(w) || v < 1 || w < 1) return;
        n++;
        s += (v - w) ** 2;
      });
      if (n * KEY < 400) continue;
      pairs++;
      const rms = Math.sqrt(s / n);
      if (rms < 0.2) low.push(`${a.side}${a.slot}/${b.slot} RMS ${rms.toFixed(3)} yd/s`);
    }
  return { pairs, low };
}

/**
 * The entries N1, N2, N4, N5, N6 and M6 report on one Timeline, as "criterion mark" (KS-C3 compares
 * the set, not the values). N2 as the spec states it, less the jerk and break-arc rows (no
 * govern.jerkMs or breakLateralAccel in motion.json as built): speed-up, slow-down and lateral.
 */
function entries(tl: Timeline): Set<string> {
  const out = new Set<string>();
  for (const m of tl.marks) {
    const M = measure(tl, m);
    const nat = natOf(m);
    const top = topOf(m);
    const dem = (t: number): { mean: number } | undefined => nat.demanded.find((d) => t >= d.t0 - EPS && t <= d.t1 + EPS);
    const inArc = (t: number): boolean => nat.arcs.some(([a, b]) => t >= a - EPS && t <= b + EPS);
    M.v.forEach((v, i) => {
      if (Number.isNaN(v)) return;
      const t = M.t[i] as number;
      const d = dem(t);
      if (v > (d === undefined ? 1.15 * top : 1.25 * d.mean) + EPS) out.add(`N1 ${m.side}${m.slot}`);
      const a = M.a[i] as number;
      const x = d === undefined ? 1 : 1.5;
      if (!Number.isNaN(a) && a > x * 1.25 * (top / nat.accelMs) * 1000 + EPS) out.add(`N2 speed-up ${m.side}${m.slot}`);
      if (!Number.isNaN(a) && -a > x * 1.25 * (top / motion.decelMs) * 1000 + EPS) out.add(`N2 slow-down ${m.side}${m.slot}`);
      const l = M.lat[i] as number;
      if (!Number.isNaN(l) && !inArc(t) && l > x * 1.25 * motion.natural.lateralAccel + EPS) out.add(`N2 lateral ${m.side}${m.slot}`);
    });
    // N4.
    const W = 500 / KEY;
    for (let i = 0; i + W < M.v.length; i++) {
      const win = M.v.slice(i, i + W + 1);
      if (win.some((v) => Number.isNaN(v) || v <= 0.5 * top)) continue;
      if (Math.max(...win) - Math.min(...win) < 0.02 * top) {
        out.add(`N4 ${m.side}${m.slot}`);
        break;
      }
    }
    // N5, moving (the holder and tackler exempt in the last convergeMs).
    const set = at(m.keys, tl.snapAt);
    const i0 = M.p.findIndex((q) => dist(q, set) > 1e-6);
    const t1 = m.playerId === tl.holder || m.playerId === tl.tackler ? tl.liveEnd - motion.convergeMs : tl.liveEnd;
    let n = 0;
    let ok = 0;
    M.v.forEach((v, i) => {
      if (i0 < 0 || i < i0 || (M.t[i] as number) > t1 || Number.isNaN(v)) return;
      n++;
      if (v >= 0.3) ok++;
    });
    if (i0 < 0 || (n > 0 && ok / n < 0.95)) out.add(`N5 ${m.side}${m.slot}`);
    // N6: anchors, and the settle.
    if (nat.anchors.some((q) => dist(at(m.keys, q.t), q) > 1e-6)) out.add(`N6 anchor ${m.side}${m.slot}`);
    const ks = M.t.map((t, i) => ({ t, v: M.v[i] as number })).filter((q) => q.t > tl.liveEnd && !Number.isNaN(q.v));
    for (let i = 1; i < ks.length; i++)
      if ((ks[i] as { v: number }).v > (ks[i - 1] as { v: number }).v + 0.05) {
        out.add(`N6 settle ${m.side}${m.slot}`);
        break;
      }
    if (dist(at(m.keys, tl.liveEnd + tl.settleMs), at(m.keys, tl.liveEnd + tl.settleMs - KEY)) / 0.025 > 0.2) out.add(`N6 settle end ${m.side}${m.slot}`);
    // M6: an engaged pair keeps the distance it engaged at (within 0.3 yd).
    const e = nat.engaged;
    const mate = e === undefined || e.partner === null ? undefined : tl.marks.find((x) => x.playerId === e.partner);
    const me = mate?.nat?.engaged;
    if (e !== undefined && mate !== undefined && me !== undefined) {
      const a0 = Math.max(e.from, me.from);
      const a1 = Math.min(e.to, me.to);
      const ref = dist(at(m.keys, a0), at(mate.keys, a0));
      for (let t = a0; t <= a1; t += KEY)
        if (Math.abs(dist(at(m.keys, t), at(mate.keys, t)) - ref) > 0.3) {
          out.add(`M6 ${m.side}${m.slot}`);
          break;
        }
    }
  }
  return out;
}

const offGrid = (tl: Timeline, t: number): boolean => Math.abs((t - tl.snapAt) / KEY - Math.round((t - tl.snapAt) / KEY)) > 1e-6;
/** Each DL's kick-rush delay (raw ms) and pace multiplier, read off raw keys (see the readings above). */
function rush(ev: PlayEvent, ratings: Ratings | undefined, m: Motion = motion): Map<string, { delay: number; pace: number }> {
  const raw = { natural: false } as const;
  const undone = draw(ev, ratings, { ...m, natural: { ...m.natural, kickRush: { releaseMs: 0, paceShare: 0 } } }, raw);
  const noPace = draw(ev, ratings, { ...m, natural: { ...m.natural, kickRush: { releaseMs: m.natural.kickRush.releaseMs, paceShare: 0 } } }, raw);
  const full = draw(ev, ratings, m, raw);
  const dls = undone.marks.filter((x) => x.side === "X" && x.position === "DL");
  // The line's release: the off-grid key after the snap window every DL has with the delay undone.
  const common = (dls[0]?.keys ?? []).filter((q) => q.t >= undone.snapWindowEnd - EPS && offGrid(undone, q.t)).map((q) => q.t).find((t) => dls.every((d) => d.keys.some((q) => Math.abs(q.t - t) < 1e-6)));
  if (common === undefined) throw new Error("no common release key with the kick-rush delay undone");
  const k = natOf(dls[0] as TLMark).k;
  const peak = (keys: readonly Key[]): number => {
    let v = 0;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1] as Key;
      const b = keys[i] as Key;
      if (b.t - a.t > 1e-6) v = Math.max(v, dist(a, b) / (b.t - a.t));
    }
    return v;
  };
  const out = new Map<string, { delay: number; pace: number }>();
  for (const d of dls) {
    const f = full.marks.find((x) => x.playerId === d.playerId) as TLMark;
    const np = noPace.marks.find((x) => x.playerId === d.playerId) as TLMark;
    const rel = f.keys.find((q) => q.t >= common - 1e-6 && offGrid(full, q.t))?.t ?? NaN;
    out.set(d.playerId, { delay: (rel - common) / k, pace: peak(f.keys) / peak(np.keys) });
  }
  return out;
}

describe("kick rush (spec Revision 2026-11-29, natural.kickRush)", SLOW, () => {
  it("the fixtures: ALL_FIXTURES holds the field goals KS-C1 names", () => {
    expect(KICKS.map(([n]) => n)).toEqual(expect.arrayContaining(["FIELD_GOAL_GOOD", "FIELD_GOAL_MISS"]));
  });

  it.each(RATINGS.map((r) => [r.name, r] as const))("KS-C2 (and KS-C1): N3 at 0.2 yd/s passes on every field-goal and extra-point fixture, %s", (_n, r) => {
    const bad: string[] = [];
    let pairs = 0;
    for (const [name, ev] of KICKS) {
      const res = n3(draw(ev, r.of(ev)));
      pairs += res.pairs;
      for (const l of res.low) bad.push(`${name}: ${l}`);
    }
    expect(pairs).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });

  it.each(RATINGS.map((r) => [r.name, r] as const))("KS-C3: N1, N2, N4, N5, N6 and M6 report no entry the same fixture doesn't report with the kick rush undone, %s", (_n, r) => {
    const added: string[] = [];
    for (const [name, ev] of KICKS) {
      const before = entries(draw(ev, r.of(ev), UNDONE));
      for (const e of entries(draw(ev, r.of(ev)))) if (!before.has(e)) added.push(`${name}: ${e}`);
    }
    expect(added).toEqual([]);
  });

  it.each(RATINGS.map((r) => [r.name, r] as const))("KS-C3: each DL's delay is in [0, releaseMs] after the line's release, his pace in [1 - paceShare, 1 + paceShare], and no two in a group share either, %s", (_n, r) => {
    const { releaseMs, paceShare } = motion.natural.kickRush;
    const bad: string[] = [];
    for (const [name, ev] of KICKS) {
      const got = rush(ev, r.of(ev));
      expect(got.size, name).toBeGreaterThanOrEqual(2);
      const ds = [...got.entries()];
      for (const [id, v] of ds) {
        if (!(v.delay >= -1e-6 && v.delay <= releaseMs + 1e-6)) bad.push(`${name} ${id}: delay ${v.delay.toFixed(2)} ms`);
        if (!(v.pace >= 1 - paceShare - 1e-6 && v.pace <= 1 + paceShare + 1e-6)) bad.push(`${name} ${id}: pace x ${v.pace.toFixed(4)}`);
      }
      for (const [i, [a, va]] of ds.entries())
        for (const [b, vb] of ds.slice(i + 1)) {
          if (Math.abs(va.delay - vb.delay) < 1) bad.push(`${name} ${a}/${b}: delays ${va.delay.toFixed(2)} and ${vb.delay.toFixed(2)} ms`);
          if (Math.abs(va.pace - vb.pace) < 0.005) bad.push(`${name} ${a}/${b}: paces ${va.pace.toFixed(4)} and ${vb.pace.toFixed(4)}`);
        }
      // The spread is used: someone leaves late and someone runs off today's pace.
      expect(Math.max(...ds.map(([, v]) => v.delay)), name).toBeGreaterThan(releaseMs / 2);
      expect(Math.max(...ds.map(([, v]) => Math.abs(v.pace - 1))), name).toBeGreaterThan(paceShare / 2);
    }
    expect(bad).toEqual([]);
  });

  it("KS-C4 (N7): two builds give identical keys, and each DL's delay and pace are unchanged when only the result changes", () => {
    for (const [, ev] of KICKS) expect(keysOf(draw(structuredClone(ev)))).toEqual(keysOf(draw(ev)));
    const good = ALL_FIXTURES["FIELD_GOAL_GOOD"] as PlayEvent;
    // The same kick missed: only the result (good, and the class it reads) changes. A field goal has
    // no end spot, and no target.
    const p = good.play as PlayResult & { detail: Record<string, unknown> };
    const variants: PlayEvent[] = [{ ...good, play: { ...p, good: false, detail: { ...p.detail, class: "miss" } } as PlayResult }];
    for (const r of RATINGS) {
      const base = rush(good, r.of(good));
      for (const v of variants) {
        const got = rush(v, r.of(good));
        for (const [id, b] of base) {
          const g = got.get(id);
          expect(g, `${r.name} ${id}`).toBeDefined();
          expect(Math.abs((g as { delay: number }).delay - b.delay), `${r.name} ${id} delay`).toBeLessThan(1e-6);
          expect(Math.abs((g as { pace: number }).pace - b.pace), `${r.name} ${id} pace`).toBeLessThan(1e-6);
        }
      }
    }
  });

  it("KS-C6: parseMotion rejects a missing kickRush, a releaseMs outside [0, 150] or not a number, and a paceShare outside [0, 0.2]; the ends of the ranges load", () => {
    const withRush = (v: unknown): unknown => {
      const o = structuredClone(motionRaw);
      const nat = o["natural"] as Record<string, unknown>;
      if (v === undefined) delete nat["kickRush"];
      else nat["kickRush"] = v;
      return o;
    };
    expect(() => parseMotion(withRush(undefined))).toThrow(MotionError);
    for (const bad of [{ releaseMs: -1, paceShare: 0.08 }, { releaseMs: 151, paceShare: 0.08 }, { releaseMs: "80", paceShare: 0.08 }, { releaseMs: 80, paceShare: -0.01 }, { releaseMs: 80, paceShare: 0.21 }, { releaseMs: 80 }, { paceShare: 0.08 }])
      expect(() => parseMotion(withRush(bad)), JSON.stringify(bad)).toThrow(MotionError);
    for (const good of [{ releaseMs: 0, paceShare: 0 }, { releaseMs: 150, paceShare: 0.2 }]) expect(parseMotion(withRush(good)).natural.kickRush).toEqual(good);
    expect(motion.natural.kickRush).toEqual({ releaseMs: 80, paceShare: 0.08 });
  });
});

// ================================================================ KS-C5 and OK-C3: no other play reads either key

const KICK_FIXTURES: Readonly<Record<string, PlayEvent>> = { KICKOFF_RETURN, KICKOFF_TOUCHBACK, PUNT_RETURNED, FAIR_CATCH, KO_FAIR, KO_OOB, KO_SHORT, KR_DEEP, KR_FOUL, KR_FUMBLE, KR_LONG, KR_TD, KR_SHORT: krShort(5), ONSIDE_KICKERS, ONSIDE_RECEIVERS };
const onside = (ev: PlayEvent): boolean => ev.play.kind === "onsideKick";
/** The key changed: the kick rush at other legal values, and the onside hang back at 600. */
const CHANGED = { ...motion, kickoff: { ...motion.kickoff, onsideMs: 600 }, natural: { ...motion.natural, kickRush: { releaseMs: 150, paceShare: 0.2 } } };

describe("KS-C5 and OK-C3: every play that is not a field goal, extra point or onside kick is identical with either key changed", SLOW, () => {
  it("ALL_FIXTURES and the kickoff and punt fixtures, rated and unrated; the field goals and onside kicks themselves do change", () => {
    const same: string[] = [];
    const changed: string[] = [];
    for (const [name, ev] of Object.entries({ ...ALL_FIXTURES, ...KICK_FIXTURES }))
      for (const r of [undefined, tableRatings(ev)]) {
        const a = JSON.stringify(keysOf(draw(ev, r)));
        const b = JSON.stringify(keysOf(draw(ev, r, CHANGED)));
        if (fieldKick(ev) || onside(ev)) {
          if (a === b) same.push(`${name}${r === undefined ? "" : " rated"}`);
        } else if (a !== b) changed.push(`${name}${r === undefined ? "" : " rated"}`);
      }
    expect(changed).toEqual([]);
    // The keys are read where they apply (else this test could not fail).
    expect(same).toEqual([]);
  });

  it("app games seeds 1 to 50, every play, with the app's ratings", () => {
    const changed: string[] = [];
    let plays = 0;
    let kicks = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const g = game(seed);
      g.plays.forEach((ev, i) => {
        if (fieldKick(ev) || onside(ev)) {
          kicks++;
          return;
        }
        plays++;
        const extra = { numbers: g.numbers };
        if (JSON.stringify(keysOf(draw(ev, g.ratings, motion, extra))) !== JSON.stringify(keysOf(draw(ev, g.ratings, CHANGED, extra)))) changed.push(`seed ${seed} play ${i + 1} ${ev.play.kind}`);
      });
    }
    expect(plays).toBeGreaterThan(5000);
    expect(kicks).toBeGreaterThan(100);
    expect(changed.slice(0, 40)).toEqual([]);
  });
});

// ================================================================ OK-C2

describe("OK-C2: the onside hang is 675 ms, every other kickoff value as it was", () => {
  it("motion.kickoff reads onsideMs 675 and the rest unchanged", () => {
    expect(motion.kickoff).toEqual({ approachMs: 400, hangBaseMs: 1000, hangPerYardMs: 6, hangMaxMs: 1500, apex: 2.0, onsideMs: 675, onsideApex: 1.15 });
  });
});

// ================================================================ long fumble returns fit the cap (LR)

const CAP = motion.live.maxMs;
const BOUND = motion.fumble.returnMaxSpeed;

interface Ret {
  readonly rec: TLMark;
  readonly k: number;
  readonly top: number;
  /** The carrier the ball came loose from, and when (ball more than 0.5 yd off him) and where. */
  readonly carrier: TLMark | undefined;
  readonly loose: number;
  readonly looseSpot: Pt;
  readonly pick: number;
  readonly d: number;
  /** Raw ms after the snap. */
  readonly U: number;
  readonly retMs: number;
  readonly tail: number;
  readonly s: number;
  readonly peak: number;
}
/** A looseBall return, read off the Timeline; null when the play has none (no recoverer holding it at the whistle). */
function returnOf(tl: Timeline, ev: PlayEvent): Ret | null {
  const parts = readDetail(ev.play).participants ?? {};
  const rec = tl.marks.find((m) => m.playerId === parts.fumbleRecoverer);
  if (rec === undefined || tl.holder !== rec.playerId || rec.nat === undefined) return null;
  const gap = (m: TLMark, t: number): number => dist(at(tl.ball, t), at(m.keys, t));
  const rest = gap(rec, tl.liveEnd);
  let pick = tl.liveEnd;
  while (pick - 1 >= tl.snapAt && gap(rec, pick - 1) <= rest + 0.001) pick -= 1;
  const carrierId = ev.play.kind === "sack" ? parts.passer : (parts.ballCarrier ?? parts.receiver ?? parts.target);
  const carrier = tl.marks.find((m) => m.playerId === carrierId);
  let loose = NaN;
  if (carrier !== undefined)
    for (let t = Math.max(tl.snapAt, tl.snapWindowEnd); t < pick; t += 1)
      if (gap(carrier, t) <= 0.5 && gap(carrier, t + 1) > 0.5) loose = t + 1;
  const k = rec.nat.k;
  const top = rec.nat.top;
  const d = dist(at(tl.ball, pick), at(tl.ball, tl.liveEnd));
  const tail = rec.nat.accelMs / 2 + motion.decelMs / 2;
  const retMs = (tl.liveEnd - pick) / k;
  let peak = 0;
  for (let i = Math.ceil((pick - tl.snapAt) / KEY); tl.snapAt + (i + 1) * KEY <= tl.liveEnd + EPS; i++) {
    const t = tl.snapAt + i * KEY;
    peak = Math.max(peak, (dist(at(rec.keys, t - KEY), at(rec.keys, t + KEY)) / 0.05) * k, (dist(at(rec.keys, t), at(rec.keys, t + KEY)) / 0.025) * k);
  }
  return { rec, k, top, carrier, loose, looseSpot: Number.isNaN(loose) ? at(tl.ball, pick) : at(tl.ball, loose), pick, d, U: (pick - tl.snapAt) / k + (d / top) * 1000 + tail, retMs, tail, s: (d / (retMs - tail)) * 1000, peak };
}
const fitted = (r: Ret): boolean => r.U > CAP + KEY;
const rawWhistle = (tl: Timeline, r: Ret): number => (tl.liveEnd - tl.snapAt) / r.k;

/** LR-C4 on one play: the failures, in words. */
function lrC4(tl: Timeline, r: Ret): string[] {
  const bad: string[] = [];
  if (Math.abs(rawWhistle(tl, r) - CAP) > KEY) bad.push(`raw whistle ${rawWhistle(tl, r).toFixed(0)} ms`);
  if (Math.abs(r.k - 1) > 1e-9) bad.push(`k ${r.k.toFixed(4)}`);
  if (Math.abs(tl.liveEnd - tl.snapAt - CAP) > KEY) bad.push(`live time ${(tl.liveEnd - tl.snapAt).toFixed(0)} ms`);
  return bad;
}
/** LR-C6 on one fitted return: the failures, in words. "Within one key of return time": s is read with the return 25 ms longer and shorter. */
function lrC6(tl: Timeline, r: Ret): string[] {
  const bad: string[] = [];
  const sHi = (r.d / (r.retMs - KEY - r.tail)) * 1000;
  const sLo = (r.d / (r.retMs + KEY - r.tail)) * 1000;
  const vmax = Math.max(r.top, BOUND);
  if (!(sHi > r.top)) bad.push(`s ${r.s.toFixed(2)} not over his own top ${r.top.toFixed(2)}`);
  if (!(sLo <= vmax + 1e-9)) bad.push(`s ${r.s.toFixed(2)} over max(own top, bound) ${vmax.toFixed(2)}`);
  if (!(r.peak <= 1.15 * r.s + 1e-6)) bad.push(`return peak ${r.peak.toFixed(2)} yd/s over 1.15 x s ${r.s.toFixed(2)}`);
  if (sHi < vmax - 1e-9 && Math.abs(rawWhistle(tl, r) - CAP) > KEY) bad.push(`s ${r.s.toFixed(2)} under ${vmax.toFixed(2)} but raw whistle ${rawWhistle(tl, r).toFixed(0)} ms`);
  return bad;
}

// The ten plays of the table, rated, and the nine unrated (the spec's lists).
const TEN: readonly (readonly [number, number])[] = [[40, 6], [248, 118], [18, 63], [307, 80], [301, 6], [269, 133], [144, 127], [282, 45], [747, 129], [502, 34]];
const NINE: readonly (readonly [number, number])[] = [[40, 6], [18, 63], [248, 118], [307, 80], [269, 133], [301, 6], [282, 45], [747, 129], [502, 34]];
const playOf = (seed: number, n: number): PlayEvent => {
  const ev = game(seed).plays[n - 1];
  if (ev === undefined) throw new Error(`seed ${seed} has no play ${n}`);
  return ev;
};
const tenOf = (): { name: string; ev: PlayEvent; ratings: Ratings | undefined; extra: Partial<TimelineCtx> }[] => [
  ...TEN.map(([s, n]) => ({ name: `${s}/${n} rated`, ev: playOf(s, n), ratings: game(s).ratings, extra: { numbers: game(s).numbers } })),
  ...NINE.map(([s, n]) => ({ name: `${s}/${n} unrated`, ev: playOf(s, n), ratings: undefined, extra: {} })),
];
const LIFTED: Motion = { ...motion, live: { ...motion.live, maxMs: 60_000 } };

// Built strip-sacks, shaped like the engine's (strip-sack-ball.spec's mk): the defense recovers and returns.
const idsOf = (prefix: string, counts: Record<string, number>): Record<string, string[]> => Object.fromEntries(Object.entries(counts).map(([pos, n]) => [pos, Array.from({ length: n }, (_, i) => `${prefix}-${pos}${i + 1}`)]));
const pers = personnel as unknown as { offense: Record<string, Record<string, number>>; packages: Record<string, Record<string, number>>; presetPackage: Record<string, string> };
function strip(formation: string, call: string, preset: string, los: number, fumbleSpot: number, end: number, sacker: string, recoverer: string): PlayEvent {
  const onField = { offense: idsOf("O", pers.offense[formation] as Record<string, number>), defense: idsOf("X", pers.packages[pers.presetPackage[preset] as string] as Record<string, number>) };
  const detail = { participants: { passer: "O-QB1", sacker, fumbleForcer: sacker, fumbleRecoverer: recoverer }, onField, headline: "h", yards: 0, class: "sack", fumbleSpot };
  const play = { kind: "sack", seconds: 6, turnover: "fumble", end: { spot: end, possession: "defense" }, ...(end < 0 ? { touchdown: true } : {}), detail } as PlayResult;
  return { t: "play", before: snap({ spot: los, down: 1, distance: 10 }), offense: { call, formation } as PlayEvent["offense"], defense: preset, play, penalty: null, runoffTimeout: false, after: snap({ possession: "away", spot: Math.max(0, 100 - end), down: 1, distance: 10 }) };
}
const PRESETS = Object.keys(pers.presetPackage);
/** Fitted built returns: 53 yd return touchdowns by a lineman (strip-sack-ball.spec's long shape). */
const BUILT_FITTED: readonly { name: string; ev: PlayEvent }[] = PRESETS.flatMap((preset) => [
  { name: `53 yd DL return, shotgun deepPass vs ${preset}`, ev: strip("shotgun", "deepPass", preset, 60, 52, -1, "X-DL4", "X-DL1") },
  { name: `53 yd DL return, underCenter playAction vs ${preset}`, ev: strip("underCenter", "playAction", preset, 60, 52, -1, "X-DL3", "X-DL3") },
]);

describe("long fumble returns fit the cap (LR-C1, LR-C2, LR-C4 to LR-C8, LR-C13)", SLOW, () => {
  // Version 7 here; 8 since the draft block (docs/specs/m4-franchise-screens.md Decision 4, 2026-12-06).
  it("LR-C1: motion.json holds fumble {rollYards 0.5, returnMaxSpeed 10.5} at version 10; parseMotion throws on returnMaxSpeed missing, not a number, 0 or less", () => {
    expect(motionRaw["version"]).toBe(10);
    expect(motion.fumble).toEqual({ rollYards: 0.5, returnMaxSpeed: 10.5 });
    const withMax = (v: unknown): unknown => {
      const o = structuredClone(motionRaw);
      const f = o["fumble"] as Record<string, unknown>;
      if (v === undefined) delete f["returnMaxSpeed"];
      else f["returnMaxSpeed"] = v;
      return o;
    };
    for (const bad of [undefined, "10.5", 0, -1, null]) expect(() => parseMotion(withMax(bad)), String(bad)).toThrow(MotionError);
    expect(parseMotion(withMax(0.01)).fumble.returnMaxSpeed).toBe(0.01);
  });

  it("LR-C2: unfitted plays don't read the key: every play is key for key the same with returnMaxSpeed 8 or 13, unless its return is fitted (the strip-sack games, every play of seeds 1 to 5, built fixtures; rated and unrated)", () => {
    const seeds = [...Array.from({ length: 40 }, (_, i) => i + 1), 333, 502, 747];
    const cases: { name: string; ev: PlayEvent; ratings: Ratings | undefined; extra: Partial<TimelineCtx> }[] = [];
    for (const seed of seeds) {
      const g = game(seed);
      g.plays.forEach((ev, i) => {
        const loose = readDetail(ev.play).participants?.fumbleRecoverer !== undefined;
        if (!loose && seed > 5) return;
        for (const r of [g.ratings, undefined]) cases.push({ name: `seed ${seed} play ${i + 1} ${ev.play.kind}${r === undefined ? " unrated" : ""}`, ev, ratings: r, extra: r === undefined ? {} : { numbers: g.numbers } });
      });
    }
    for (const b of BUILT_FITTED.slice(0, 6)) cases.push({ name: b.name, ev: b.ev, ratings: undefined, extra: {} });
    const bad: string[] = [];
    let unfitted = 0;
    let fittedN = 0;
    for (const c of cases) {
      const tl = draw(c.ev, c.ratings, motion, c.extra);
      const r = returnOf(tl, c.ev);
      const isFit = r !== null && r.U > CAP - KEY;
      if (isFit) fittedN++;
      else unfitted++;
      const a = JSON.stringify(keysOf(tl));
      for (const v of [8, 13]) {
        const b = JSON.stringify(keysOf(draw(c.ev, c.ratings, { ...motion, fumble: { ...motion.fumble, returnMaxSpeed: v } }, c.extra)));
        if (a !== b && !isFit) bad.push(`${c.name}: changes with returnMaxSpeed ${v} (U ${r === null ? "no return" : r.U.toFixed(0)})`);
      }
    }
    expect(unfitted).toBeGreaterThan(1000);
    expect(fittedN).toBeGreaterThan(3);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  it("LR-C4: on each of the ten plays (and the nine unrated) the raw whistle is live.maxMs within one key, k is 1, and the live time is 14.0 s", () => {
    const bad: string[] = [];
    for (const p of tenOf()) {
      const tl = draw(p.ev, p.ratings, motion, p.extra);
      const r = returnOf(tl, p.ev);
      if (r === null) {
        bad.push(`${p.name}: no return read`);
        continue;
      }
      for (const b of lrC4(tl, r)) bad.push(`${p.name}: ${b}`);
    }
    expect(bad).toEqual([]);
  });

  it("LR-C5: against the same play with the cap lifted, the passer to the sack or throw, the ball, carrier and recoverer to the pick-up, and everyone else to the pick-up less leadMs less smoothMs, are identical (every 5 ms, no tolerance)", () => {
    const bad: string[] = [];
    for (const p of tenOf()) {
      const tl = draw(p.ev, p.ratings, motion, p.extra);
      const lf = draw(p.ev, p.ratings, LIFTED, p.extra);
      const r = returnOf(tl, p.ev);
      if (r === null) {
        bad.push(`${p.name}: no return read`);
        continue;
      }
      const parts = readDetail(p.ev.play).participants ?? {};
      const flight = tl.paths.find((q) => q.kind === "ball");
      const passerTo = p.ev.play.kind === "sack" || flight === undefined ? r.loose : flight.start;
      const same = (keysA: readonly Key[], keysB: readonly Key[], to: number, who: string): void => {
        for (let t = tl.snapAt; t <= to + EPS; t += 5)
          if (dist(at(keysA, t), at(keysB, t)) > 1e-9) {
            let most = 0;
            for (let u = t; u <= to + EPS; u += 5) most = Math.max(most, dist(at(keysA, u), at(keysB, u)));
            bad.push(`${p.name}: ${who} differs from ${ms(tl, t)} (window to ${ms(tl, to)}), by up to ${most.toFixed(3)} yd`);
            return;
          }
      };
      same(tl.ball, lf.ball, r.pick, "the ball");
      for (const m of tl.marks) {
        const o = lf.marks.find((x) => x.playerId === m.playerId) as TLMark;
        if (m.playerId === parts.passer) same(m.keys, o.keys, Number.isNaN(passerTo) ? r.pick : passerTo, `passer ${m.slot}`);
        if (m.playerId === r.rec.playerId || m.playerId === r.carrier?.playerId) same(m.keys, o.keys, r.pick, `${m.slot} (carrier or recoverer)`);
        else if (m.playerId !== parts.passer) same(m.keys, o.keys, r.pick - motion.pursuit.leadMs - motion.natural.smoothMs, m.slot);
      }
    }
    expect(bad.slice(0, 40)).toEqual([]);
  });

  it("LR-C6: on every fitted return (the ten plays and built fixtures) s is over his own top and at most max(own top, returnMaxSpeed), his peak at most 1.15 x s, and under that maximum the whistle is on the cap", () => {
    const bad: string[] = [];
    let n = 0;
    const all = [...tenOf(), ...BUILT_FITTED.map((b) => ({ name: b.name, ev: b.ev, ratings: undefined, extra: {} })), ...BUILT_FITTED.slice(0, 6).map((b) => ({ name: `${b.name} rated`, ev: b.ev, ratings: tableRatings(b.ev), extra: {} }))];
    for (const p of all) {
      const tl = draw(p.ev, p.ratings, motion, p.extra);
      const r = returnOf(tl, p.ev);
      if (r === null || !fitted(r)) continue;
      n++;
      for (const b of lrC6(tl, r)) bad.push(`${p.name}: ${b}`);
      // nat.top and nat.accelMs are his own: the same as on the lifted build.
      const lf = returnOf(draw(p.ev, p.ratings, LIFTED, p.extra), p.ev);
      if (lf !== null && (lf.rec.nat?.top !== r.rec.nat?.top || lf.rec.nat?.accelMs !== r.rec.nat?.accelMs)) bad.push(`${p.name}: nat.top or accelMs differ from the lifted build`);
    }
    expect(n).toBeGreaterThanOrEqual(25);
    expect(bad).toEqual([]);
  });

  it("LR-C7: the facts hold on every fitted play: the ball within 3 yd of where it came loose to the pick-up, the pick-up 400 ms or more after, held to the whistle, on the dead spot, he the holder; the recovery label kept, at the whistle; no warning", () => {
    const bad: string[] = [];
    let n = 0;
    for (const p of [...tenOf(), ...BUILT_FITTED.map((b) => ({ name: b.name, ev: b.ev, ratings: undefined, extra: {} }))]) {
      const tl = draw(p.ev, p.ratings, motion, p.extra);
      const r = returnOf(tl, p.ev);
      if (r === null || !fitted(r)) continue;
      n++;
      if (Number.isNaN(r.loose)) bad.push(`${p.name}: the ball never comes loose from the carrier`);
      else {
        for (let t = r.loose; t <= r.pick; t += 1)
          if (dist(at(tl.ball, t), r.looseSpot) > 3 + 1e-6) {
            bad.push(`${p.name}: ball ${dist(at(tl.ball, t), r.looseSpot).toFixed(2)} yd from where it came loose at ${ms(tl, t)}`);
            break;
          }
        // LC-C5 (b)'s 400 ms holds for lost fumbles that are not sacks; LC-C4 (the strip-sack) has no such row.
        if (p.ev.play.kind !== "sack" && (r.pick - r.loose) / r.k < 400 - KEY) bad.push(`${p.name}: pick-up ${((r.pick - r.loose) / r.k).toFixed(0)} ms after it came loose`);
      }
      for (let t = r.pick; t <= tl.liveEnd; t += 5) if (dist(at(tl.ball, t), at(r.rec.keys, t)) > 0.1) bad.push(`${p.name}: ball off the recoverer at ${ms(tl, t)}`);
      const end = (p.ev.play as { end: { spot: number } }).end.spot;
      if (Math.abs(at(tl.ball, tl.liveEnd).y - end) > 0.01) bad.push(`${p.name}: ball at y ${at(tl.ball, tl.liveEnd).y.toFixed(2)}, dead spot ${end}`);
      if (tl.holder !== readDetail(p.ev.play).participants?.fumbleRecoverer) bad.push(`${p.name}: holder ${tl.holder ?? "none"}`);
      const lf = draw(p.ev, p.ratings, LIFTED, p.extra);
      const rl = (x: Timeline): Timeline["labels"] => x.labels.filter((l) => l.source === "participants.fumbleRecoverer");
      const a = rl(tl);
      const b = rl(lf);
      if (a.length === 0) bad.push(`${p.name}: no recovery label`);
      if (JSON.stringify(a.map((l) => [l.text, l.at])) !== JSON.stringify(b.map((l) => [l.text, l.at]))) bad.push(`${p.name}: recovery label ${JSON.stringify(a.map((l) => [l.text, l.at]))} vs lifted ${JSON.stringify(b.map((l) => [l.text, l.at]))}`);
      for (const l of a) if (Math.abs(l.t - tl.liveEnd) > 1e-6) bad.push(`${p.name}: recovery label at ${ms(tl, l.t)}, whistle ${ms(tl, tl.liveEnd)}`);
      if ((tl.warnings ?? []).length > 0) bad.push(`${p.name}: warnings ${JSON.stringify(tl.warnings)}`);
    }
    expect(n).toBeGreaterThanOrEqual(15);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  /**
   * A late pick-up and a long return (LR6): sacked at the 97, returned 98 yd to the end zone, the ball
   * picked up by a defender who starts deep (so the pick-up is late). The first that doesn't fit at the bound.
   */
  const probeLog: string[] = [];
  function noFit(recoverers: readonly string[], ratings?: Ratings): { ev: PlayEvent; tl: Timeline; r: Ret } | null {
    for (const recoverer of recoverers)
      for (const preset of PRESETS) {
        const call = "deepPass";
        const ev = strip("shotgun", call, preset, 99, 97, -1, "X-DL4", recoverer);
        if (!(readDetail(ev.play).onField?.defense ?? []).some((x) => x.id === recoverer)) continue;
        const tl = draw(ev, ratings);
        const r = returnOf(tl, ev);
        if (r === null) continue;
        const room = CAP - (r.pick - tl.snapAt) / r.k - r.tail;
        if (probeLog.length < 6) probeLog.push(`${recoverer} ${call} ${preset} pick ${((r.pick - tl.snapAt) / r.k).toFixed(0)} d ${r.d.toFixed(1)} need ${((r.d / room) * 1000).toFixed(2)}`);
        if (room <= 0 || (r.d / room) * 1000 > Math.max(r.top, BOUND) * 1.02) return { ev, tl, r };
      }
    return null;
  }
  it("LR-C8: a return that doesn't fit runs at max(own top, bound), the raw whistle over the cap, live 14.0 s, k above the same play's with the key under his own top; a recoverer at or over the bound runs at his own top", () => {
    const f = noFit(["X-S1", "X-S2", "X-CB1", "X-CB2"]);
    console.log(`LR-C8 probe: ${probeLog.join("; ")}`);
    expect(f, "a built late, long lineman return that does not fit").not.toBeNull();
    if (f === null) return;
    const { ev, tl, r } = f;
    const vmax = Math.max(r.top, BOUND);
    expect(Math.abs(r.s - vmax), `s ${r.s.toFixed(3)}`).toBeLessThanOrEqual((r.d / (r.retMs - KEY - r.tail)) * 1000 - (r.d / (r.retMs - r.tail)) * 1000 + 1e-6);
    expect(rawWhistle(tl, r)).toBeGreaterThan(CAP + KEY);
    expect(Math.abs(tl.liveEnd - tl.snapAt - CAP)).toBeLessThan(1e-6);
    const slow = draw(ev, undefined, { ...motion, fumble: { ...motion.fumble, returnMaxSpeed: r.top / 2 } });
    expect(r.k).toBeGreaterThan(natOf(slow.marks.find((m) => m.playerId === r.rec.playerId) as TLMark).k + 1e-6);
    // A recoverer whose own top is at or over the bound: a fast CB, rated at the top of the scale.
    const fast: Ratings = { "X-CB1": { speed: 99, agility: 99, awareness: 99 } };
    const g = noFit(["X-CB1"], fast) ?? (() => {
      const e = strip("shotgun", "deepPass", PRESETS[0] as string, 99, 97, -1, "X-DL4", "X-CB1");
      const t = draw(e, fast);
      return { ev: e, tl: t, r: returnOf(t, e) as Ret };
    })();
    expect(g.r.top).toBeGreaterThanOrEqual(BOUND);
    expect(Math.abs(g.r.s - g.r.top), `s ${g.r.s.toFixed(3)}, own top ${g.r.top.toFixed(3)}`).toBeLessThanOrEqual((g.r.d / (g.r.retMs - KEY - g.r.tail)) * 1000 - (g.r.d / (g.r.retMs - g.r.tail)) * 1000 + 1e-6);
  });

  it("LR-C13, the checks can fail: a fitted return drawn at 1.3 x its fitted speed, and a fitted play whose whistle is 100 ms past the cap, are both caught", () => {
    const p = tenOf()[0] as ReturnType<typeof tenOf>[number];
    const tl = draw(p.ev, p.ratings, motion, p.extra);
    const r = returnOf(tl, p.ev) as Ret;
    expect(fitted(r)).toBe(true);
    expect(lrC6(tl, r)).toEqual([]);
    expect(lrC4(tl, r)).toEqual([]);
    // 1.3 x: his return and the ball's are run in 1 / 1.3 of the time, then held to the whistle.
    const squeeze = (keys: readonly Key[]): Key[] => {
      const end = at(keys, tl.liveEnd);
      const run = keys.filter((q) => q.t >= r.pick).map((q) => ({ ...q, t: r.pick + (q.t - r.pick) / 1.3 }));
      return [...keys.filter((q) => q.t < r.pick), ...run, { t: tl.liveEnd, x: end.x, y: end.y }, ...keys.filter((q) => q.t > tl.liveEnd)];
    };
    const fast: Timeline = { ...tl, ball: squeeze(tl.ball), marks: tl.marks.map((m) => (m.playerId === r.rec.playerId ? { ...m, keys: squeeze(m.keys) } : m)) };
    const rf = returnOf(fast, p.ev) as Ret;
    expect(lrC6(fast, rf).join("; ")).toMatch(/over 1.15 x s/);
    // 100 ms past the cap: the same play with the whistle 100 ms later (everyone held there).
    const late: Timeline = { ...tl, liveEnd: tl.liveEnd + 100 };
    expect(lrC4(late, returnOf(late, p.ev) as Ret).join("; ")).toMatch(/raw whistle|live time/);
  });
});
