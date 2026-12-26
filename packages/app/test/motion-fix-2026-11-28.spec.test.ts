// Motion fixes of 2026-11-28, written by test-writer from the stated behaviour and
// docs/specs/m2-play-calling-and-motion.md ("Revision 2026-11-15: natural motion", N1 to N7, and its
// "Revision 2026-11-28" note on N4, N5 and the QB holding the ball). Each block pins one fix so that
// reverting it fails here:
//
// 1. Kickoffs: the kicker's approach and the returner's run to the catch stay within 1.15 x his own
//    top; where a leg is anchor-demanded (NM3) it is listed and held to 1.25 x its required mean.
//    The kicker's follow-through after the kick stays within 1.15 x his top too (1b).
// 2. The 2.5 yd ring around the ball (contract 3) pushes a defender clear over several keys: no key
//    moves him faster than about 1.145 x his top, rated or not, lineman or not, and no key before the
//    event that brings the ball to him moves (no future leak, R-C9).
// 3. A sacker on the way to the sack is never drawn faster than max(1.145 x top, his raw chord).
// 4. The idle sway starts on the first key after a mark comes to rest (R-C5: nobody frozen before
//    the read), and a play-action RB fake is never drawn on one spot for two consecutive keys
//    before the read (the diagnosis's seed 71 play 65).
// 5. At full sway the sway's weight holds still: no key-to-key zigzag.
// 6. The step clear of a ball in flight never takes a lineman past his top speed where a step at
//    his top speed can clear the flight ring in the time there is; where it can't, he still clears
//    the ring and touches nothing (the lead's call, 2026-11-29: timeline.test A3 wins).
// 7. N4 and N5 exempt the QB only from the snap to the end of his first hold (pass or sack; the
//    lead's call, amended 2026-11-29): frozen after the throw, he still fails N5.
// 8. Determinism: the same seed gives the same keys, twice.
//
// Measurement is the spec's (N1 to N7): p_i = at(keys, snapAt + 25 i), v_i = |p_{i+1} - p_{i-1}| /
// 0.05 s, top = nat.top / nat.k. "A key moves him" is read on his own keys: the chord between two
// consecutive keys over their time apart. The multipliers (1.15, 1.145, 1.25, 0.3, 0.95, 0.02) are
// the spec's and the brief's test constants, never data.

import { describe, expect, it } from "vitest";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { ringFix, type Key } from "../src/ui/motion";
import { decorate, type DecorateOpts } from "../src/ui/natural";
import { at, type Pt, type Timeline, type TLMark } from "../src/ui/timeline";
import { ALL_FIXTURES } from "./fixtures";
import { KO_FAIR, KO_OOB, KO_SHORT, KR_DEEP, KR_FOUL, KR_FUMBLE, KR_LONG, KR_TD, krShort, ONSIDE_KICKERS, ONSIDE_RECEIVERS } from "./kickoff-return.fixtures";
import { build, motion, tableRatings, unclamped, type Ratings } from "./player-reactions.checks";
import { simGame } from "./sim-games";
import { playRecordedGame as playGame } from "./support";
import { BUILT } from "./tackler-timeline.checks";

const KEY = 25;
const EPS = 1e-9;
/** These checks build a few thousand Timelines (six simulated games, rated and raw): an explicit timeout, as the repo's other slow tests have. */
const SLOW = { timeout: 600_000 };
/** N1's bound, and the brief's "about 1.145 x his top" for one key (a key is drawn under 1.15). */
const N1_TOP = 1.15;
const KEY_TOP = 1.145;
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const natOf = (m: TLMark): NonNullable<TLMark["nat"]> => {
  if (m.nat === undefined) throw new Error(`${m.side}${m.slot}: no natural-motion record`);
  return m.nat;
};
const topOf = (m: TLMark): number => natOf(m).top / natOf(m).k;
const demandedAt = (m: TLMark, t: number): { mean: number } | undefined => natOf(m).demanded.find((d) => t >= d.t0 - EPS && t <= d.t1 + EPS);
const ms = (tl: Timeline, t: number): string => `${(t - tl.snapAt).toFixed(0)} ms`;
const flightOf = (tl: Timeline): Timeline["paths"][number] | undefined => tl.paths.find((p) => p.kind === "ball");
/** The read (R-C5, R-C9): the throw on a play with a throw, else the handoff (tl.read). */
const readOf = (tl: Timeline): number => flightOf(tl)?.start ?? tl.read;

// ---------------------------------------------------------------- samples

interface Sample {
  readonly name: string;
  readonly ev: PlayEvent;
  readonly ratings?: Ratings;
}
const KICKS: Readonly<Record<string, PlayEvent>> = { KO_FAIR, KO_OOB, KO_SHORT, KR_DEEP, KR_FOUL, KR_FUMBLE, KR_LONG, KR_TD, KR_SHORT: krShort(5), ONSIDE_KICKERS, ONSIDE_RECEIVERS };
/** Every fixture, unrated and with the fixed table's ratings. */
const FIXED: readonly Sample[] = Object.entries({ ...ALL_FIXTURES, ...BUILT, ...KICKS }).flatMap(([name, ev]) => [
  { name, ev },
  { name: `${name} rated`, ev, ratings: tableRatings(ev) },
]);
const SEEDS = [1, 2, 3, 4, 5, 6];
const poolOf = (seed: number): Ratings => {
  const g = simGame(seed);
  return Object.fromEntries([...g.matchup.home.pool.players, ...g.matchup.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
};
/** Every play of the simulated games, with the app's ratings (the pool's). */
const GAMES: readonly Sample[] = SEEDS.flatMap((seed) => {
  const ratings = poolOf(seed);
  return simGame(seed).plays.map((ev, i) => ({ name: `seed ${seed} play ${i + 1} ${ev.play.kind} ${ev.offense.call}`, ev, ratings }));
});
const ALL: readonly Sample[] = [...FIXED, ...GAMES];

const drawnCache = new Map<Sample, Timeline>();
const rawCache = new Map<Sample, Timeline>();
const drawn = (s: Sample): Timeline => {
  let tl = drawnCache.get(s);
  if (tl === undefined) drawnCache.set(s, (tl = build(s.ev, s.ratings)));
  return tl;
};
/** natural: false, the raw keys (the spec's test hook, N6). */
const raw = (s: Sample): Timeline => {
  let tl = rawCache.get(s);
  if (tl === undefined) rawCache.set(s, (tl = build(s.ev, s.ratings, motion, { natural: false })));
  return tl;
};
const live = (tl: Timeline): boolean => tl.liveEnd > tl.snapAt;
const kindOf = (s: Sample): string => s.ev.play.kind;
const partsOf = (s: Sample): Readonly<Record<string, unknown>> => (readDetail(s.ev.play).participants ?? {}) as Readonly<Record<string, unknown>>;

/** v_i at sample t (the spec's central difference). */
const vAt = (m: TLMark, t: number): number => dist(at(m.keys, t + KEY), at(m.keys, t - KEY)) / 0.05;
/** Spec samples t_i = snapAt + 25 i inside [t0, t1]. */
function samples(tl: Timeline, t0: number, t1: number): number[] {
  const out: number[] = [];
  for (let t = tl.snapAt + Math.ceil((t0 - tl.snapAt) / KEY - EPS) * KEY; t <= t1 + EPS; t += KEY) if (t > tl.snapAt + EPS) out.push(t);
  return out;
}
/** His own consecutive keys inside [t0, t1]: the chord speed (yd/s) of each. */
function chords(keys: readonly Key[], t0: number, t1: number): { a: Key; b: Key; v: number }[] {
  const out: { a: Key; b: Key; v: number }[] = [];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1] as Key;
    const b = keys[i] as Key;
    if (a.t < t0 - EPS || b.t > t1 + EPS || b.t - a.t < 1e-6) continue;
    out.push({ a, b, v: (dist(a, b) / (b.t - a.t)) * 1000 });
  }
  return out;
}

// ---------------------------------------------------------------- 1. kickoffs

interface KickLeg {
  readonly who: "kicker" | "returner";
  readonly m: TLMark;
  readonly t1: number;
}
/** The kicker from the snap to the kick, and the returner from the snap to his catch (where he catches it). */
function kickLegs(tl: Timeline, parts: Readonly<Record<string, unknown>>): KickLeg[] {
  const f = flightOf(tl);
  if (f === undefined) return [];
  const out: KickLeg[] = [];
  const k = tl.marks.find((m) => m.playerId === parts["kicker"]);
  if (k !== undefined) out.push({ who: "kicker", m: k, t1: f.start });
  const r = tl.marks.find((m) => m.playerId === parts["returner"]);
  const tc = Math.min(f.end, tl.liveEnd);
  if (r !== undefined && dist(at(r.keys, tc), at(tl.ball, tc)) < 0.5) out.push({ who: "returner", m: r, t1: tc });
  return out;
}
const isKickoff = (s: Sample): boolean => kindOf(s) === "kickoff" || kindOf(s) === "onsideKick";

describe("1. kickoffs: the kicker's approach and the returner's run to the catch", SLOW, () => {
  it("never faster than 1.15 x his own top (N1), on every kickoff in the fixtures and six simulated games, rated or not", () => {
    const bad: string[] = [];
    let kickers = 0;
    let returners = 0;
    for (const s of ALL.filter(isKickoff)) {
      const tl = drawn(s);
      for (const L of kickLegs(tl, partsOf(s))) {
        if (L.who === "kicker") kickers++;
        else returners++;
        const cap = N1_TOP * topOf(L.m);
        for (const t of samples(tl, tl.snapAt, L.t1)) {
          const v = vAt(L.m, t);
          if (v > cap + EPS) {
            bad.push(`${s.name} ${L.who} ${L.m.slot}: ${v.toFixed(2)} yd/s > ${cap.toFixed(2)} at ${ms(tl, t)}`);
            break;
          }
        }
      }
    }
    expect(kickers).toBeGreaterThan(40);
    expect(returners).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });

  // NM3: a leg whose anchors need a mean speed above 1.15 x top is anchor-demanded and listed (N1
  // then holds it to 1.25 x that mean). For a mark who is a fact from the snap (the returner) the
  // first leg runs from the snap to his first anchor (the catch). A short hang (a motion data
  // variant, built here, never shipped) makes that leg need more than his top; it must be listed.
  const hurried = { ...motion, kickoff: { ...motion.kickoff, hangBaseMs: 300, hangMaxMs: 400, hangPerYardMs: 0 } };
  it("NM3, a hurried catch (short hang, data variant): the returner's leg from the snap to the catch is listed as anchor-demanded when it needs over 1.15 x top", () => {
    const bad: string[] = [];
    let demandedLegs = 0;
    for (const s of [...FIXED, ...GAMES].filter(isKickoff)) {
      const tl = build(s.ev, s.ratings, hurried);
      for (const L of kickLegs(tl, partsOf(s))) {
        if (L.who !== "returner") continue;
        const a1 = natOf(L.m).anchors.map((a) => a.t).find((t) => t > tl.snapAt + EPS);
        if (a1 === undefined) continue;
        let len = 0;
        for (let t = tl.snapAt; t < a1 - EPS; t += 5) len += dist(at(L.m.keys, t), at(L.m.keys, Math.min(a1, t + 5)));
        const mean = (len / (a1 - tl.snapAt)) * 1000;
        // A clear margin over the threshold, so the drawn path's own wobble can't decide it.
        if (mean <= 1.2 * topOf(L.m)) continue;
        demandedLegs++;
        if (!natOf(L.m).demanded.some((d) => d.t0 <= tl.snapAt + KEY && d.t1 >= a1 - KEY)) bad.push(`${s.name} ${L.m.slot}: snap to catch needs ${mean.toFixed(2)} yd/s (top ${topOf(L.m).toFixed(2)}), listed ${JSON.stringify(natOf(L.m).demanded.map((d) => [ms(tl, d.t0), ms(tl, d.t1)]))}`);
      }
    }
    // The variant must bite.
    expect(demandedLegs).toBeGreaterThan(8);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------- 1b. the kicker's follow-through

describe("1b. kickoffs: the kicker's follow-through", SLOW, () => {
  it("from the kick through his follow-through (1.5 s, or to the end of the settle), never faster than 1.15 x his own top (N1)", () => {
    const bad: string[] = [];
    let kickers = 0;
    for (const s of ALL.filter(isKickoff)) {
      const tl = drawn(s);
      const f = flightOf(tl);
      const k = tl.marks.find((m) => m.playerId === partsOf(s)["kicker"]);
      if (f === undefined || k === undefined) continue;
      kickers++;
      for (const t of samples(tl, f.start + KEY, Math.min(f.start + 1500, tl.liveEnd + tl.settleMs - KEY))) {
        const dm = demandedAt(k, t);
        const cap = dm !== undefined ? 1.25 * dm.mean : N1_TOP * topOf(k);
        const v = vAt(k, t);
        if (v > cap + EPS) {
          bad.push(`${s.name} ${k.slot}: ${v.toFixed(2)} yd/s > ${cap.toFixed(2)} at ${ms(tl, t)} (kick ${ms(tl, f.start)})`);
          break;
        }
      }
    }
    expect(kickers).toBeGreaterThan(40);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------- 2. the ring's push, eased

/** A track of keys every 25 ms from 0 to `end`, at p(t). */
const track = (end: number, p: (t: number) => Pt): Key[] => Array.from({ length: Math.floor(end / KEY) + 1 }, (_, i) => ({ t: i * KEY, ...p(i * KEY) }));
const lerp = (a: Pt, b: Pt, f: number): Pt => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

interface RingCase {
  readonly name: string;
  readonly keys: Key[];
  readonly ball: (t: number) => Pt;
  readonly radius: (t: number) => number;
  readonly mode: "radial" | "sideways";
  /** The event that brings the ball to him: the throw, or the handoff. */
  readonly event: number;
  readonly topYps: number;
}
const END = 3000;
const RING = 2.5;
/** A pass thrown at 1000 ms, caught 1.2 yd from a defender at 1500 ms: the ring grows from the flight's 1.0 yd back to 2.5 at the catch. */
const thrown = (topYps: number, still: boolean): RingCase => {
  const qb = { x: 26.65, y: 35 };
  const catchAt = { x: 21.2, y: 50 };
  return {
    name: `catch 1.2 yd from a ${still ? "standing" : "drifting"} defender (top ${topYps})`,
    keys: track(END, (t) => (still ? { x: 20, y: 50 } : { x: 20 - 0.0003 * t, y: 50 + 0.0002 * t })),
    ball: (t) => (t <= 1000 ? qb : t >= 1500 ? catchAt : lerp(qb, catchAt, (t - 1000) / 500)),
    radius: (t) => (t > 1000 && t < 1500 ? 1.0 : RING),
    mode: "radial",
    event: 1000,
    topYps,
  };
};
/** A handoff at 600 ms; the carrier runs straight up past a lineman 1.15 yd to the side: a lineman steps sideways only. */
const handedOff = (topYps: number): RingCase => {
  const mesh = { x: 26.65, y: 28 };
  return {
    name: `a carrier past a lineman 1.15 yd to his side (top ${topYps})`,
    keys: track(END, () => ({ x: 25.5, y: 36 })),
    ball: (t) => (t <= 600 ? mesh : { x: mesh.x, y: mesh.y + (6 * (t - 600)) / 1000 }),
    radius: () => RING,
    mode: "sideways",
    event: 600,
    topYps,
  };
};
const RING_CASES: readonly RingCase[] = [thrown(10, true), thrown(9.5, false), thrown(7, true), handedOff(5), handedOff(6.2)];
const eased = (c: RingCase): Key[] => ringFix(c.keys, c.ball, RING, 0, END, c.mode, 1, c.radius, { vmax: (KEY_TOP * c.topYps) / 1000, lock: c.event + KEY });

describe("2. the ring's push is eased over keys, with no future leak", SLOW, () => {
  it.each(RING_CASES.map((c) => [c.name, c] as const))("ringFix, %s: the push needs easing (one key unless eased)", (_n, c) => {
    // The scenario is one the old one-key push drew as a pop.
    const once = ringFix(c.keys, c.ball, RING, 0, END, c.mode, 1, c.radius);
    expect(Math.max(...chords(once, 0, END).map((q) => q.v))).toBeGreaterThan(KEY_TOP * c.topYps);
  });

  it.each(RING_CASES.map((c) => [c.name, c] as const))("ringFix eased, %s: clear of the ball, no key faster than 1.145 x top (or his own motion), nothing before the event moves", (_n, c) => {
    const out = eased(c);
    expect(out.map((q) => q.t)).toEqual(c.keys.map((q) => q.t));
    const bad: string[] = [];
    out.forEach((q, i) => {
      // Contract 3 on every key.
      const r = dist(q, c.ball(Math.min(q.t, END - 1)));
      if (r < c.radius(q.t) - 1e-6) bad.push(`inside the ring at ${q.t} ms: ${r.toFixed(3)} yd`);
      if (i === 0) return;
      const p = out[i - 1] as Key;
      const own = dist(c.keys[i] as Key, c.keys[i - 1] as Key);
      const lim = Math.max((KEY_TOP * c.topYps * (q.t - p.t)) / 1000, own);
      if (dist(q, p) > lim + 1e-9) bad.push(`${((dist(q, p) / (q.t - p.t)) * 1000).toFixed(2)} yd/s from ${p.t} to ${q.t} ms`);
      // No future leak: before the event every key is where it is with the push disabled.
      if (q.t < c.event - EPS && dist(q, c.keys[i] as Key) > 0) bad.push(`moved at ${q.t} ms, before the event at ${c.event}`);
    });
    expect(bad).toEqual([]);
  });

  /** Defenders the ring pushes: unnamed ones and defensive linemen (named or not). */
  const pushed = (m: TLMark): boolean => m.side === "X" && (!m.fact || m.position === "DL");
  /**
   * Keys that put him on the 2.5 yd ring around a held ball (a key ending within 0.02 yd of it,
   * the ball out of the air), where the ball itself moves no faster than his own 1.145 x top over
   * that key, so the ring never has to sweep him faster than he can run. Each such key's chord.
   */
  function ringKeys(tl: Timeline, m: TLMark): { a: Key; b: Key; v: number }[] {
    const air = tl.paths.filter((p) => p.kind === "ball");
    return chords(m.keys, tl.snapWindowEnd, tl.liveEnd - 1).filter((c) => {
      if (air.some((f) => c.b.t >= f.start - EPS && c.a.t <= f.end + EPS)) return false;
      if (Math.abs(dist(c.b, at(tl.ball, c.b.t)) - RING) > 0.02) return false;
      const ballV = (dist(at(tl.ball, c.a.t), at(tl.ball, c.b.t)) / (c.b.t - c.a.t)) * 1000;
      return ballV <= KEY_TOP * topOf(m);
    });
  }
  function ringPops(which: (s: Sample) => Timeline, who: (m: TLMark) => boolean): { n: number; bad: string[] } {
    const bad: string[] = [];
    let n = 0;
    for (const s of ALL) {
      const tl = which(s);
      if (!live(tl)) continue;
      for (const m of tl.marks.filter((x) => pushed(x) && who(x)))
        for (const c of ringKeys(tl, m)) {
          n++;
          if (demandedAt(m, c.b.t) !== undefined || demandedAt(m, c.a.t) !== undefined) continue;
          // "About 1.145 x his top": the drawn limit, with N1's 1.15 as the bound.
          if (c.v > N1_TOP * topOf(m) + EPS) {
            bad.push(`${s.name} ${m.side}${m.slot}: ${c.v.toFixed(2)} yd/s onto the ring (top ${topOf(m).toFixed(2)}) from ${ms(tl, c.a.t)} to ${ms(tl, c.b.t)}`);
            break;
          }
        }
    }
    return { n, bad };
  }
  it("raw keys (ringFix's push as built), unnamed defenders off the line, rated and unrated: no key onto the ring faster than about 1.145 x his top", () => {
    const { n, bad } = ringPops(raw, (m) => m.position !== "DL");
    expect(n).toBeGreaterThan(2000);
    expect(bad.slice(0, 40)).toEqual([]);
  });
  it("raw keys, defensive linemen (pushed sideways), rated and unrated: no key onto the ring faster than about 1.145 x his top", () => {
    const { n, bad } = ringPops(raw, (m) => m.position === "DL");
    expect(n).toBeGreaterThan(2000);
    expect(bad.slice(0, 40)).toEqual([]);
  });
  it("drawn keys, unnamed defenders and defensive linemen, rated and unrated: no key onto the ring faster than about 1.145 x his top", () => {
    const { n, bad } = ringPops(drawn, () => true);
    expect(n).toBeGreaterThan(5000);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  /**
   * R-C9 through the ring: the same play with the ball going elsewhere after the event gives every
   * unnamed defender the same place at every frame (5 ms) from the snap to the event.
   */
  function leaks(pairsOf: (s: Sample) => { name: string; tl: Timeline }[], kinds: readonly string[]): { pairs: number; bad: string[] } {
    const bad: string[] = [];
    let pairs = 0;
    for (const s of ALL.filter((x) => kinds.includes(kindOf(x)) && !x.name.startsWith("seed 5") && !x.name.startsWith("seed 6"))) {
      const tl = drawn(s);
      if (!unclamped(tl)) continue;
      const E = readOf(tl);
      for (const v of pairsOf(s)) {
        if (!unclamped(v.tl) || Math.abs(readOf(v.tl) - E) > 1e-6) continue;
        pairs++;
        for (const m of tl.marks) {
          if (m.side !== "X" || m.fact || m.roles.length > 0) continue;
          const o = v.tl.marks.find((x) => x.playerId === m.playerId);
          if (o === undefined || o.fact || o.roles.length > 0) continue;
          for (let t = tl.snapAt; t < E - EPS; t += 5) {
            const gap = dist(at(m.keys, t), at(o.keys, t));
            if (gap > 1e-9) {
              bad.push(`${s.name} vs ${v.name}: ${m.slot} ${gap.toExponential(2)} yd apart at ${ms(tl, t)}, before the read at ${ms(tl, E)}`);
              break;
            }
          }
        }
      }
    }
    return { pairs, bad };
  }
  /** The same pass incomplete to the same target, with each kind of miss (the ball goes elsewhere after the throw). */
  const incompletes = (s: Sample): { name: string; tl: Timeline }[] => {
    const p = s.ev.play as { incomplete?: boolean };
    const parts = readDetail(s.ev.play).participants ?? {};
    if (p.incomplete === true || parts.target === undefined || parts.passer === undefined) return [];
    const inc: PlayEvent = { ...s.ev, play: { ...s.ev.play, incomplete: true, end: { spot: s.ev.before.spot, possession: "offense" }, detail: { ...(s.ev.play.detail as object), participants: { passer: parts.passer, target: parts.target } } } as PlayEvent["play"] };
    return (["breakup", "overthrow", "behind", "short"] as const).map((miss) => ({ name: `incomplete ${miss}`, tl: build(inc, s.ratings, motion, { forceMiss: miss }) }));
  };
  /** The same run 12 yd longer (the carrier goes elsewhere after the handoff). */
  const longer = (s: Sample): { name: string; tl: Timeline }[] => {
    const p = s.ev.play as { end?: { spot: number; possession: string } };
    if (p.end === undefined || p.end.possession !== "offense" || "turnover" in s.ev.play) return [];
    const ev: PlayEvent = { ...s.ev, play: { ...s.ev.play, end: { ...p.end, spot: Math.min(95, p.end.spot + 12) } } as PlayEvent["play"] };
    return [{ name: "12 yd longer", tl: build(ev, s.ratings) }];
  };
  it("no future leak, passes: an unnamed defender's frames before the throw don't depend on where the ball goes after it", () => {
    const { pairs, bad } = leaks(incompletes, ["pass"]);
    expect(pairs).toBeGreaterThan(200);
    expect(bad.slice(0, 40)).toEqual([]);
  });
  it("no future leak, runs: an unnamed defender's frames before the handoff don't depend on where the carrier goes after it", () => {
    const { pairs, bad } = leaks(longer, ["run"]);
    expect(pairs).toBeGreaterThan(100);
    expect(bad.slice(0, 40)).toEqual([]);
  });
});

// ---------------------------------------------------------------- 3. the sacker

describe("3. the sacker on the way to the sack", SLOW, () => {
  it("never drawn faster than max(1.145 x top, his raw chord), except on anchors and anchor-demanded legs", () => {
    const bad: string[] = [];
    let sackers = 0;
    for (const s of ALL.filter((x) => kindOf(x) === "sack")) {
      const tl = drawn(s);
      const rw = raw(s);
      const id = partsOf(s)["sacker"];
      const m = tl.marks.find((x) => x.playerId === id);
      const r = rw.marks.find((x) => x.playerId === id);
      if (m === undefined || r === undefined) continue;
      sackers++;
      // The sack: his first fact anchor after the snap at the QB's place (the whistle when none is).
      const qb = tl.marks.find((x) => x.playerId === partsOf(s)["passer"]);
      const sackT = natOf(m).anchors.map((a) => a.t).find((t) => t > tl.snapAt && qb !== undefined && dist(at(m.keys, t), at(qb.keys, t)) < 2) ?? tl.liveEnd;
      const anchors = natOf(m).anchors.map((a) => a.t);
      for (const c of chords(m.keys, tl.snapAt, sackT)) {
        if (anchors.some((a) => Math.abs(a - c.b.t) < 1e-6) || demandedAt(m, c.b.t) !== undefined || demandedAt(m, c.a.t) !== undefined) continue;
        const rawV = (dist(at(r.keys, c.a.t), at(r.keys, c.b.t)) / (c.b.t - c.a.t)) * 1000;
        const cap = Math.max(KEY_TOP * topOf(m), rawV);
        if (c.v > cap + 1e-6) {
          bad.push(`${s.name} ${m.slot}: ${c.v.toFixed(2)} yd/s > max(1.145 x ${topOf(m).toFixed(2)}, raw ${rawV.toFixed(2)}) from ${ms(tl, c.a.t)} to ${ms(tl, c.b.t)} (sack ${ms(tl, sackT)})`);
          break;
        }
      }
    }
    expect(sackers).toBeGreaterThan(15);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------- 4. the sway starts on time

const SCRIMMAGE = ["run", "pass", "sack", "scramble", "twoPoint"];
const STILL = 1e-6;
/** The step (yd) from the key at t to the key 25 ms later, on the 25 ms grid from the snap. */
const stepAt = (m: TLMark, t: number): number => dist(at(m.keys, t), at(m.keys, t + KEY));

describe("4. the idle sway starts on the first key after he comes to rest", SLOW, () => {
  it("R-C5: no unnamed mark, on either side, is frozen for a key between his first step and the read", () => {
    const bad: string[] = [];
    let marks = 0;
    for (const s of ALL.filter((x) => SCRIMMAGE.includes(kindOf(x)))) {
      const tl = drawn(s);
      if (!live(tl)) continue;
      const E = readOf(tl);
      for (const m of tl.marks) {
        if (m.fact || m.roles.length > 0) continue;
        const set = at(m.keys, tl.snapAt);
        let t0 = tl.snapAt;
        while (t0 < E && dist(at(m.keys, t0 + KEY), set) < STILL) t0 += KEY;
        marks++;
        for (let t = t0; t + KEY <= E + EPS; t += KEY)
          if (stepAt(m, t) < STILL) {
            bad.push(`${s.name} ${m.side}${m.slot}: still from ${ms(tl, t)} to ${ms(tl, t + KEY)} (read ${ms(tl, E)})`);
            break;
          }
      }
    }
    expect(marks).toBeGreaterThan(5000);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  it("where his raw keys come to rest before the read, the drawn key after already moves", () => {
    const bad: string[] = [];
    let rests = 0;
    for (const s of ALL.filter((x) => SCRIMMAGE.includes(kindOf(x)))) {
      const tl = drawn(s);
      const rw = raw(s);
      if (!live(tl)) continue;
      const E = readOf(tl);
      for (const m of tl.marks) {
        if (m.fact || m.roles.length > 0) continue;
        const r = rw.marks.find((x) => x.playerId === m.playerId);
        if (r === undefined) continue;
        // A rest: he moved over the key ending at t and is still over the next three.
        for (let t = tl.snapAt + KEY; t + 3 * KEY <= E + EPS; t += KEY) {
          if (stepAt(r, t - KEY) < 0.01 || stepAt(r, t) > STILL || stepAt(r, t + KEY) > STILL || stepAt(r, t + 2 * KEY) > STILL) continue;
          rests++;
          if (stepAt(m, t) < STILL) bad.push(`${s.name} ${m.side}${m.slot}: at rest from ${ms(tl, t)}, drawn still to ${ms(tl, t + KEY)}`);
        }
      }
    }
    expect(rests).toBeGreaterThan(50);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  /**
   * Play-action passes of the three games routes-pace's R-C5 reads (seeds 71 to 73, salted with the
   * seed, unrated), where the 2026-11-28 diagnosis saw the fake freeze: the RB's fake ends at rest and
   * two consecutive keys drew him on one spot (seed 71 play 65, at (21.4281, 17.3328), 1200 and
   * 1225 ms after the snap), one key frozen before the sway began.
   */
  const PA_GAMES = [71, 72, 73].flatMap((seed) =>
    playGame(seed, seed % 2 === 0 ? "home" : "away", seed)
      .events.filter((e): e is PlayEvent => e.t === "play")
      .map((ev, i) => ({ name: `seed ${seed} play ${i + 1} ${ev.play.kind} ${ev.offense.formation ?? ""} ${ev.offense.call}`, ev }))
      .filter((s) => s.ev.offense.call === "playAction" && (s.ev.play.kind === "pass" || s.ev.play.kind === "sack")),
  );
  const fakeOf = (s: { ev: PlayEvent }, tl: Timeline): TLMark | undefined => {
    const named = new Set(Object.values(readDetail(s.ev.play).participants ?? {}).filter((v): v is string => typeof v === "string"));
    return tl.marks.find((m) => m.side === "O" && m.position === "RB" && !named.has(m.playerId));
  };
  it("the diagnosis's fake, seed 71 play 65: at rest at (21.4281, 17.3328) 1200 ms after the snap, and drawn elsewhere 25 ms later", () => {
    const s = PA_GAMES.find((x) => x.name.startsWith("seed 71 play 65 "));
    expect(s).toBeDefined();
    if (s === undefined) return;
    const tl = build(s.ev);
    const rb = fakeOf(s, tl);
    expect(rb).toBeDefined();
    if (rb === undefined) return;
    const p = at(rb.keys, tl.snapAt + 1200);
    expect(p.x).toBeCloseTo(21.4281, 3);
    expect(p.y).toBeCloseTo(17.3328, 3);
    // His raw keys are at rest there (the fake's end), so only the sway moves him.
    const r = raw({ name: s.name, ev: s.ev }).marks.find((m) => m.playerId === rb.playerId) as TLMark;
    expect(stepAt(r, tl.snapAt + 1200)).toBeLessThan(STILL);
    expect(readOf(tl) - tl.snapAt).toBeGreaterThan(1250);
    expect(stepAt(rb, tl.snapAt + 1200)).toBeGreaterThan(STILL);
  });
  it("every play-action RB fake in those games: never two consecutive keys on one spot from his first step to the read", () => {
    const bad: string[] = [];
    let fakes = 0;
    for (const s of PA_GAMES) {
      const tl = build(s.ev);
      if (!live(tl)) continue;
      const rb = fakeOf(s, tl);
      if (rb === undefined) continue;
      fakes++;
      const E = readOf(tl);
      const set = at(rb.keys, tl.snapAt);
      let t0 = tl.snapAt;
      while (t0 < E && dist(at(rb.keys, t0 + KEY), set) < STILL) t0 += KEY;
      for (let t = t0; t + KEY <= E + EPS; t += KEY)
        if (stepAt(rb, t) < STILL) {
          bad.push(`${s.name} ${rb.slot}: still from ${ms(tl, t)} to ${ms(tl, t + KEY)} (read ${ms(tl, E)})`);
          break;
        }
    }
    expect(fakes).toBeGreaterThan(15);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------- 5. no zigzag at full sway

const IDLE = motion.natural.idle;
const still = (p: Pt, end = 4000): Key[] => track(end, () => p);
const sway = (keys: readonly Key[], extra: Partial<DecorateOpts> = {}): Key[] =>
  decorate(keys, {
    keyMs: KEY,
    from: 0,
    live: keys[keys.length - 1]?.t ?? 0,
    dep: 0,
    top: 8 / 1000,
    anchors: [],
    blendMs: motion.natural.anchorBlendMs,
    arcs: [],
    wobble: null,
    offset: null,
    idle: { yards: IDLE.swayYards, period: 1100, phase: 0.7, minYps: IDLE.minYps, rampMs: IDLE.rampMs, from: 0, holds: [] },
    ring: null,
    settleFrom: Infinity,
    demanded: [],
    ...extra,
  });
/** Second difference of a track of keys (yd), key by key. */
const curvature = (ks: readonly Key[], i: number): number => {
  const a = ks[i - 1] as Key;
  const b = ks[i] as Key;
  const c = ks[i + 1] as Key;
  return Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y);
};
/** Runs of key-to-key speed changes that alternate in sign, each over `min` yd/s. */
function zigzags(v: readonly number[], min: number, run: number): number[] {
  const at: number[] = [];
  let n = 0;
  for (let i = 2; i < v.length; i++) {
    const d0 = (v[i - 1] as number) - (v[i - 2] as number);
    const d1 = (v[i] as number) - (v[i - 1] as number);
    n = Math.sign(d0) !== Math.sign(d1) && Math.abs(d0) > min && Math.abs(d1) > min ? n + 1 : 0;
    if (n === run) at.push(i);
  }
  return at;
}

describe("5. the sway's weight never zigzags at full sway", SLOW, () => {
  it.each([900, 1100, 1500])("decorate on a still mark, period %i ms: past the ramp the sway is a smooth ellipse, key to key", (period) => {
    const ks = sway(still({ x: 15, y: 40 }), { idle: { yards: IDLE.swayYards, period, phase: 1.3, minYps: IDLE.minYps, rampMs: IDLE.rampMs, from: 0, holds: [] } });
    // An ellipse of semi-axes swayYards and swayYards / 2 sampled every 25 ms bends by at most
    // swayYards x (2 pi x 25 / period)^2 a key; a weight that drops a ramp step and back on
    // alternate keys bends it by about 2 x swayYards x 25 / rampMs, many times that.
    const bend = IDLE.swayYards * ((2 * Math.PI * KEY) / period) ** 2;
    const bad: string[] = [];
    let moved = 0;
    ks.forEach((q, i) => {
      if (i === 0 || i >= ks.length - 1 || q.t < IDLE.rampMs + 2 * KEY) return;
      if (dist(q, ks[0] as Key) > 1e-3) moved++;
      const c = curvature(ks, i);
      if (c > 1.5 * bend + 1e-9) bad.push(`bend ${c.toFixed(4)} yd at ${q.t} ms (smooth at most ${bend.toFixed(4)})`);
    });
    expect(moved).toBeGreaterThan(50);
    expect(bad.slice(0, 10)).toEqual([]);
  });

  // The sway alone peaks at about swayYards x 2 pi / periodMinMs (1.4 yd/s); a window is read as the
  // sway's where his raw keys are still, no ball is in the air (no step clear) and he is drawn under 2 yd/s.
  it("drawn, every mark at rest on his raw keys for 500 ms or more, swaying: his drawn speed never alternates up and down key to key", () => {
    const bad: string[] = [];
    let windows = 0;
    for (const s of ALL) {
      const tl = drawn(s);
      const rw = raw(s);
      if (!live(tl)) continue;
      for (const m of tl.marks) {
        const r = rw.marks.find((x) => x.playerId === m.playerId);
        if (r === undefined) continue;
        let run: number[] = [];
        const flush = (): void => {
          if (run.length * KEY >= 500) {
            windows++;
            const v = run.map((t) => (stepAt(m, t) / KEY) * 1000);
            const z = zigzags(v, 0.05, 4);
            if (z.length > 0) bad.push(`${s.name} ${m.side}${m.slot}: zigzag at ${ms(tl, run[z[0] as number] as number)} (${v.slice(Math.max(0, (z[0] as number) - 4), (z[0] as number) + 2).map((x) => x.toFixed(2)).join(", ")} yd/s)`);
          }
          run = [];
        };
        const air = tl.paths.filter((p) => p.kind === "ball");
        for (let t = tl.snapAt; t + KEY <= tl.liveEnd + tl.settleMs + EPS; t += KEY) {
          const flying = air.some((f) => t + KEY >= f.start - EPS && t <= f.end + 300);
          if (stepAt(r, t) < STILL && !flying && (stepAt(m, t) / KEY) * 1000 <= 2) run.push(t);
          else flush();
        }
        flush();
      }
    }
    expect(windows).toBeGreaterThan(500);
    expect(bad.slice(0, 40)).toEqual([]);
  });
});

// ---------------------------------------------------------------- 6. the flight avoid and linemen

describe("6. stepping clear of a ball in flight never takes a lineman past his top speed", SLOW, () => {
  const top = 5;
  /** A lineman standing on the line; a pass thrown at 1000 ms flies straight upfield at 20 yd/s and passes `miss` yd to his side `afterMs` later. */
  const passOver = (miss: number, afterMs: number): Key[] => {
    const me = { x: 24, y: 36 };
    const from = { x: me.x + miss, y: me.y - 0.02 * afterMs };
    const ball = (t: number): Pt => (t <= 1000 ? from : { x: from.x, y: from.y + 0.02 * (t - 1000) });
    return decorate(still(me, 3000), {
      keyMs: KEY,
      from: 0,
      live: 3000,
      dep: 0,
      top: top / 1000,
      anchors: [],
      blendMs: motion.natural.anchorBlendMs,
      arcs: [],
      wobble: null,
      offset: null,
      idle: null,
      // The ring holds from the throw, and the ball is in the air from then to the end.
      ring: { ball, radius: motion.natural.flightRingYards, heldRadius: RING, from: 1000, to: 3000, sideways: true, flights: [[1000, 3000]] },
      settleFrom: Infinity,
      demanded: [],
      cap: (KEY_TOP * top) / 1000,
    });
  };
  /**
   * The lead's call (2026-11-29): timeline.test A3 (no mark touches the ball) wins over the speed
   * bound. The bound applies where a step at his top speed can clear the flight ring in the time
   * there is: top x (closest approach - throw) >= flightRingYards - miss. Where it can't, he must
   * still clear the ring on every key and never touch the ball (A3: 1 yd, every 12.5 ms).
   */
  const R_FLIGHT = motion.natural.flightRingYards;
  const canClear = (topYps: number, miss: number, ms: number): boolean => (topYps * ms) / 1000 >= Math.max(0, R_FLIGHT - miss) - 1e-9;
  const TOUCH = 1;
  // Clearable: passes 1.1 to 1.2 yd wide soon after the throw (his step clear, to the flight ring +
  // 0.45 yd, is short but the time is shorter, so unbudgeted it runs past his top), and 0.2 yd at
  // 225 ms, the INCOMPLETE OL2 geometry of the 2026-11-28 diagnosis (0.8 yd needed, 1.125 yd at top).
  it.each([
    [1.1, 75],
    [1.2, 50],
    [1.15, 75],
    [0.2, 225],
  ])("decorate, clearable: a pass %f yd from a still lineman %i ms after the throw, no key past his top", (miss, afterMs) => {
    expect(canClear(top, miss, afterMs)).toBe(true);
    const ks = passOver(miss, afterMs);
    const fast = chords(ks, 0, 3000).filter((c) => c.v > top + 1e-6);
    expect(fast.map((c) => `${c.v.toFixed(2)} yd/s at ${c.b.t} ms`)).toEqual([]);
    // He does step clear: the ball passes inside where he started.
    expect(Math.max(...ks.map((q) => dist(q, { x: 24, y: 36 })))).toBeGreaterThan(0.05);
  });
  // Not clearable at his top: 0.2 yd at 100 ms (0.8 yd needed, 0.5 at top) and 0.6 yd at 50 ms (0.4, 0.25).
  it.each([
    [0.2, 100],
    [0.6, 50],
  ])("decorate, not clearable: a pass %f yd from a still lineman %i ms after the throw: he clears the flight ring on every key and never touches the ball (A3)", (miss, afterMs) => {
    expect(canClear(top, miss, afterMs)).toBe(false);
    const ks = passOver(miss, afterMs);
    const me = { x: 24, y: 36 };
    const from = { x: me.x + miss, y: me.y - 0.02 * afterMs };
    const ball = (t: number): Pt => (t <= 1000 ? from : { x: from.x, y: from.y + 0.02 * (t - 1000) });
    const bad: string[] = [];
    for (const q of ks) if (q.t >= 1000 && dist(q, ball(q.t)) < R_FLIGHT - 1e-6) bad.push(`key ${q.t} ms ${dist(q, ball(q.t)).toFixed(3)} yd from the ball`);
    for (let t = 1000; t <= 3000; t += 12.5) if (dist(at(ks, t), ball(t)) < TOUCH) bad.push(`touches the ball at ${t} ms`);
    expect(bad).toEqual([]);
  });

  /** His closest approach to the ball in flight, on his raw keys: the distance and when. */
  const approach = (r: TLMark, ball: (t: number) => Pt, f: { start: number; end: number }): { miss: number; tc: number } => {
    let best = { miss: Infinity, tc: f.start };
    for (let t = f.start; t <= f.end; t += 5) {
      const d = dist(at(r.keys, t), ball(t));
      if (d < best.miss) best = { miss: d, tc: t };
    }
    return best;
  };
  it("drawn, every OL and DL a pass or kick passes within 2.5 yd of: where a top-speed step can clear the flight ring, v <= his top (or his raw speed when higher) in the air and 300 ms after; where it can't, he clears the ring and touches nothing", () => {
    const bad: string[] = [];
    let bounded = 0;
    let unclearable = 0;
    for (const s of ALL) {
      const tl = drawn(s);
      const rw = raw(s);
      const f = flightOf(tl);
      if (f === undefined || !live(tl)) continue;
      const ball = (t: number): Pt => at(tl.ball, t);
      for (const m of tl.marks) {
        if (m.position !== "OL" && m.position !== "DL") continue;
        const r = rw.marks.find((x) => x.playerId === m.playerId);
        if (r === undefined) continue;
        const ap = approach(r, ball, f);
        if (ap.miss >= RING) continue;
        if (canClear(topOf(m), ap.miss, ap.tc - f.start)) {
          bounded++;
          for (const t of samples(tl, f.start, Math.min(f.end + 300, tl.liveEnd))) {
            if (demandedAt(m, t) !== undefined) continue;
            const v = vAt(m, t);
            const cap = Math.max(topOf(m), vAt(r, t));
            if (v > cap + 1e-6) {
              bad.push(`${s.name} ${m.side}${m.slot}: ${v.toFixed(2)} yd/s > ${cap.toFixed(2)} at ${ms(tl, t)} (flight ${ms(tl, f.start)} to ${ms(tl, f.end)}, raw miss ${ap.miss.toFixed(2)} yd at ${ms(tl, ap.tc)})`);
              break;
            }
          }
        } else {
          unclearable++;
          for (let t = f.start; t <= Math.min(f.end, tl.liveEnd - 1); t += 12.5) {
            const d = dist(at(m.keys, t), ball(t));
            const onKey = Math.abs((t - tl.snapAt) / KEY - Math.round((t - tl.snapAt) / KEY)) < 1e-6;
            if (d < TOUCH || (onKey && m.side === "X" && d < R_FLIGHT - 1e-6)) {
              bad.push(`${s.name} ${m.side}${m.slot}: ${d.toFixed(2)} yd from the ball at ${ms(tl, t)} (not clearable at his top: raw miss ${ap.miss.toFixed(2)} yd ${(ap.tc - f.start).toFixed(0)} ms after the throw)`);
              break;
            }
          }
        }
      }
    }
    console.log(`6: ${bounded} lineman flights where a top-speed step clears the ring (speed bound), ${unclearable} where it can't (A3)`);
    expect(bounded).toBeGreaterThan(100);
    expect(bad.slice(0, 40)).toEqual([]);
  });
});

// ---------------------------------------------------------------- 7. the QB-holding exemption

/**
 * The QB's exempt window (spec "Revision 2026-11-28 (the lead's call, amended 2026-11-29)", the
 * lead's call D): on a pass or a sack, from the snap, while he receives the ball, to the last sample
 * (snapAt + 25 i) of his first hold with the ball on his mark. -Infinity when nothing is exempt.
 */
function qbExemptTo(tl: Timeline, ev: PlayEvent, m: TLMark): number {
  if (m.position !== "QB" || (ev.play.kind !== "pass" && ev.play.kind !== "sack")) return -Infinity;
  const on = (t: number): boolean => t <= tl.liveEnd + EPS && dist(at(tl.ball, t), at(m.keys, t)) < 1e-6;
  let t = tl.snapAt;
  while (t <= tl.liveEnd + EPS && !on(t)) t += KEY;
  if (t > tl.liveEnd + EPS) return -Infinity;
  while (on(t + KEY)) t += KEY;
  return t;
}
/** The spec's N5 count for one mark, with the QB's exempt window left out. */
function n5Share(tl: Timeline, ev: PlayEvent, m: TLMark, t1: number = tl.liveEnd): { n: number; ok: number } {
  const set = at(m.keys, tl.snapAt);
  const exemptTo = qbExemptTo(tl, ev, m);
  let started = false;
  let n = 0;
  let ok = 0;
  for (let t = tl.snapAt + KEY; t <= t1 + EPS; t += KEY) {
    const p = at(m.keys, t);
    if (!started && dist(p, set) > 1e-6) started = true;
    if (!started) continue;
    if (t <= exemptTo + EPS) continue;
    n++;
    if (vAt(m, t) >= 0.3) ok++;
  }
  return { n, ok };
}
const n5Fails = (tl: Timeline, ev: PlayEvent, m: TLMark, t1?: number): boolean => {
  const { n, ok } = n5Share(tl, ev, m, t1);
  return n > 0 && ok / n < 0.95;
};
/** The spec's N4 for one mark: a 500 ms window above 0.5 x top with a spread under 0.02 x top; a window holding a sample of the QB's exempt window is not checked. */
function n4Fails(tl: Timeline, ev: PlayEvent, m: TLMark): string | null {
  const top = topOf(m);
  const ts = samples(tl, tl.snapAt + KEY, tl.liveEnd + tl.settleMs - KEY);
  const v = ts.map((t) => vAt(m, t));
  const exemptTo = qbExemptTo(tl, ev, m);
  const held = ts.map((t) => t <= exemptTo + EPS);
  const W = 500 / KEY;
  for (let i = 0; i + W < v.length; i++) {
    const win = v.slice(i, i + W + 1);
    if (win.some((x) => x <= 0.5 * top) || held.slice(i, i + W + 1).some((h) => h)) continue;
    if (Math.max(...win) - Math.min(...win) < 0.02 * top) return `plateau from ${ms(tl, ts[i] as number)}`;
  }
  return null;
}
/** The same Timeline with one mark's keys replaced. */
const withKeys = (tl: Timeline, id: string, keys: readonly Key[]): Timeline => ({ ...tl, marks: tl.marks.map((m) => (m.playerId === id ? { ...m, keys } : m)) });
/** The QB's keys frozen where he is from `t` on. */
const frozenFrom = (m: TLMark, t: number): Key[] => {
  const p = at(m.keys, t);
  return m.keys.map((q) => (q.t >= t ? { ...q, x: p.x, y: p.y } : q));
};

describe("7. N4 and N5 exempt the QB only from the snap to the end of his first hold (pass or sack)", SLOW, () => {
  const passes = ALL.filter((s) => kindOf(s) === "pass" && flightOf(drawn(s)) !== undefined && !s.name.startsWith("seed 5") && !s.name.startsWith("seed 6"));
  const qbOf = (s: Sample, tl: Timeline): TLMark | undefined => tl.marks.find((m) => m.playerId === partsOf(s)["passer"]);

  it("every passer, as drawn, passes N4 and N5 with the exemption (the frames after he lets the ball go are counted)", () => {
    const bad: string[] = [];
    let n = 0;
    for (const s of ALL.filter((x) => kindOf(x) === "pass" || kindOf(x) === "sack")) {
      const tl = drawn(s);
      const qb = qbOf(s, tl);
      if (qb === undefined || !live(tl)) continue;
      n++;
      // N5 to the whistle; on a sack, States exempt him from the sack on.
      const sackT = kindOf(s) === "sack" ? Math.min(tl.liveEnd, ...natOf(qb).anchors.map((a) => a.t).filter((t) => t > tl.snapAt && t < tl.liveEnd - 1e-6)) : tl.liveEnd;
      if (n5Fails(tl, s.ev, qb, sackT)) bad.push(`${s.name}: N5 ${JSON.stringify(n5Share(tl, s.ev, qb, sackT))}`);
      const p = n4Fails(tl, s.ev, qb);
      if (p !== null) bad.push(`${s.name}: N4 ${p}`);
    }
    expect(n).toBeGreaterThan(300);
    expect(bad.slice(0, 40)).toEqual([]);
  });

  it("a QB drawn frozen from the throw on still fails N5: the samples after his first hold are counted", () => {
    let checked = 0;
    const missed: string[] = [];
    for (const s of passes) {
      const tl = drawn(s);
      const qb = qbOf(s, tl);
      const f = flightOf(tl);
      if (qb === undefined || f === undefined || tl.liveEnd - f.start < 1000) continue;
      checked++;
      const frozen = withKeys(tl, qb.playerId, frozenFrom(qb, f.start));
      const fq = frozen.marks.find((m) => m.playerId === qb.playerId) as TLMark;
      if (!n5Fails(frozen, s.ev, fq)) missed.push(`${s.name}: ${JSON.stringify(n5Share(frozen, s.ev, fq))}`);
    }
    expect(checked).toBeGreaterThan(50);
    expect(missed).toEqual([]);
  });

  it("a QB frozen only while he holds the ball on a pass is exempt: N5 counts the same samples, the same way", () => {
    let checked = 0;
    for (const s of passes.slice(0, 80)) {
      const tl = drawn(s);
      const qb = qbOf(s, tl);
      const f = flightOf(tl);
      if (qb === undefined || f === undefined) continue;
      // From the first key with the ball on him to the throw: he and the ball stand still together.
      const h0 = qb.keys.find((q) => q.t > tl.snapAt && q.t < f.start && dist(at(tl.ball, q.t), q) < 1e-6)?.t;
      if (h0 === undefined) continue;
      const p0 = at(qb.keys, h0);
      const inHold = (t: number): boolean => t >= h0 - EPS && t < f.start - KEY;
      const T: Timeline = { ...withKeys(tl, qb.playerId, qb.keys.map((q) => (inHold(q.t) ? { ...q, x: p0.x, y: p0.y } : q))), ball: tl.ball.map((q) => (inHold(q.t) ? { ...q, x: p0.x, y: p0.y } : q)) };
      const fq = T.marks.find((m) => m.playerId === qb.playerId) as TLMark;
      const a = n5Share(tl, s.ev, qb);
      const b = n5Share(T, s.ev, fq);
      checked++;
      // Only the samples at the ends of the hold may read differently (their difference reaches into it).
      expect(Math.abs(b.n - a.n), s.name).toBeLessThanOrEqual(2);
      expect(Math.abs(b.ok - a.ok), s.name).toBeLessThanOrEqual(2);
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("nothing else is exempt: on a run, a QB standing with the ball fails N5; a QB on a cruise plateau after the throw fails N4", () => {
    const runs = ALL.filter((s) => kindOf(s) === "run" && s.ev.offense.call !== "qbSneak");
    let runChecked = 0;
    for (const s of runs.slice(0, 80)) {
      const tl = drawn(s);
      const qb = tl.marks.find((m) => m.side === "O" && m.position === "QB");
      if (qb === undefined || !live(tl)) continue;
      // He takes one step, then stands with the ball on him to the whistle.
      const fq = { ...qb, keys: frozenFrom(qb, tl.snapAt + 2 * KEY) };
      const T: Timeline = { ...withKeys(tl, qb.playerId, fq.keys), ball: tl.ball.map((q) => ({ ...q, ...at(fq.keys, q.t) })) };
      runChecked++;
      expect(n5Fails(T, s.ev, fq), s.name).toBe(true);
    }
    expect(runChecked).toBeGreaterThan(20);
    // A pass: after the throw he runs straight at 0.8 x his top for 800 ms, flat (no ball on him).
    let passChecked = 0;
    for (const s of passes.slice(0, 40)) {
      const tl = drawn(s);
      const qb = qbOf(s, tl);
      const f = flightOf(tl);
      if (qb === undefined || f === undefined || tl.liveEnd - f.start < 900) continue;
      const t0 = Math.ceil((f.start - tl.snapAt) / KEY) * KEY + tl.snapAt + 2 * KEY;
      const p0 = at(qb.keys, t0);
      const v = (0.8 * topOf(qb)) / 1000;
      const keys = [...qb.keys.filter((q) => q.t < t0), ...track(tl.liveEnd + tl.settleMs - t0, (t) => ({ x: p0.x, y: p0.y - v * Math.min(t, 800) })).map((q) => ({ ...q, t: q.t + t0 }))];
      const T = withKeys(tl, qb.playerId, keys);
      passChecked++;
      expect(n4Fails(T, s.ev, T.marks.find((m) => m.playerId === qb.playerId) as TLMark), s.name).not.toBeNull();
    }
    expect(passChecked).toBeGreaterThan(20);
  });

  it("the incompletion's pass breaker has no exemption: his decorated run from the throw to the ball passes N4 and N5", () => {
    const bad: string[] = [];
    let n = 0;
    for (const s of passes) {
      const p = s.ev.play as { incomplete?: boolean };
      const parts = partsOf(s);
      if (p.incomplete === true || parts["target"] === undefined) continue;
      const inc: PlayEvent = { ...s.ev, play: { ...s.ev.play, incomplete: true, end: { spot: s.ev.before.spot, possession: "offense" }, detail: { ...(s.ev.play.detail as object), participants: { passer: parts["passer"], target: parts["target"] } } } as PlayEvent["play"] };
      const tl = build(inc, s.ratings, motion, { forceMiss: "breakup" });
      const id = tl.miss?.breaker ?? null;
      const b = id === null ? undefined : tl.marks.find((m) => m.playerId === id);
      if (b === undefined || !live(tl)) continue;
      n++;
      if (n5Fails(tl, inc, b)) bad.push(`${s.name}: breaker ${b.slot} N5 ${JSON.stringify(n5Share(tl, inc, b))}`);
      const q = n4Fails(tl, inc, b);
      if (q !== null) bad.push(`${s.name}: breaker ${b.slot} N4 ${q}`);
    }
    expect(n).toBeGreaterThan(30);
    expect(bad.slice(0, 40)).toEqual([]);
  });
});

// ---------------------------------------------------------------- 8. determinism

describe("8. determinism", SLOW, () => {
  it("the same seed, played and drawn twice, gives the same keys", () => {
    const keysOf = (seed: number): { events: unknown; keys: unknown[] } => {
      const g = playGame(seed, seed % 2 === 0 ? "home" : "away");
      const first = g.sent.find((x) => x.t === "step");
      if (first === undefined || first.t !== "step") throw new Error("no step");
      const ratings = Object.fromEntries([...first.matchup.home.pool.players, ...first.matchup.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
      const plays = g.events.filter((e): e is PlayEvent => e.t === "play");
      return { events: plays, keys: plays.map((ev) => build(ev, ratings).marks.map((m) => [m.playerId, m.keys])) };
    };
    for (const seed of [7, 8]) {
      const a = keysOf(seed);
      // Other plays in between, so no state carries from one build to the next.
      for (const s of FIXED.slice(0, 20)) build(s.ev, s.ratings);
      const b = keysOf(seed);
      expect(b.events).toEqual(a.events);
      expect(b.keys).toEqual(a.keys);
    }
  });

  it("every fixture drawn twice, in reverse order the second time, gives identical keys", () => {
    const once = FIXED.map((s) => build(s.ev, s.ratings).marks.map((m) => m.keys));
    const twice = [...FIXED].reverse().map((s) => build(structuredClone(s.ev), s.ratings).marks.map((m) => m.keys)).reverse();
    expect(twice).toEqual(once);
  });
});

// ---------------------------------------------------------------- 9. no leak across a later event (rounds 6 and 7)

// Rounds 6 and 7 (code reviews 2026-11-30, written by engineer as the lead asked; test-writer was not
// available): the eased ring push never pulls a key across an engine event (the throw or handoff, a
// catch, a kick landing, a fumble, a pick-up), so nothing the result decides shows before the ball
// does. Each play is built with its dead spot moved +8 and -3 yd. E is the first frame where the ball
// differs between the two (every 5 ms). For every mark, either side, linemen and named marks included,
// the first frame before E where he differs, and the most he differs before E, are compared with the
// same pair built with the easing off (the ringEase test hook): the base drawing already differs
// before E through pursuit's look-ahead, so the easing is held to that, not to zero. Tolerances: the
// easing may start a difference one key (25 ms) earlier, since it spreads a push over keys, and by up
// to 0.1 yd more (well under one key at a lineman's top). The round 6 locks fail this on seed 3 play
// 14, a punt, whose returner's blocker differed up to 4.3 yd from 1,180 ms before E (5 ms with the
// easing off): the return showed during the hang.
describe("9. the eased ring push doesn't leak across a later event", SLOW, () => {
  const ONSET_MS = KEY;
  const EXTRA_YD = 0.1;
  it("every play with a dead spot, the dead spot moved +8 and -3: no mark differs before the ball does earlier or by more than with the easing off", () => {
    const bad: string[] = [];
    let pairs = 0;
    const kinds = new Set<string>();
    const sample = [...FIXED, ...GAMES.filter((s) => /^seed [123] /.test(s.name))];
    for (const s of sample) {
      const p = s.ev.play as { end?: { spot: number; possession: string } };
      if (p.end === undefined) continue;
      for (const dy of [8, -3]) {
        const moved: PlayEvent = { ...s.ev, play: { ...s.ev.play, end: { ...p.end, spot: Math.max(1, Math.min(99, p.end.spot + dy)) } } as PlayEvent["play"] };
        const a = build(s.ev, s.ratings);
        const b = build(moved, s.ratings);
        const a0 = build(s.ev, s.ratings, motion, { ringEase: false });
        const b0 = build(moved, s.ratings, motion, { ringEase: false });
        if (![a, b, a0, b0].every(unclamped)) continue;
        let E = -1;
        for (let t = a.snapAt; t <= Math.min(a.liveEnd, b.liveEnd); t += 5)
          if (dist(at(a.ball, t), at(b.ball, t)) > 1e-9) {
            E = t;
            break;
          }
        if (E < 0 || E <= a.snapAt + 50) continue;
        pairs++;
        kinds.add(s.ev.play.kind);
        for (const m of a.marks) {
          const gap = (x: Timeline, y: Timeline): { t: number; most: number } => {
            const k1 = (x.marks.find((q) => q.playerId === m.playerId) as TLMark).keys;
            const k2 = (y.marks.find((q) => q.playerId === m.playerId) as TLMark).keys;
            let t0 = Infinity;
            let most = 0;
            for (let t = a.snapAt; t < E - EPS; t += 5) {
              const d = dist(at(k1, t), at(k2, t));
              if (d > 1e-9 && t0 === Infinity) t0 = t;
              most = Math.max(most, d);
            }
            return { t: t0, most };
          };
          const on = gap(a, b);
          const off = gap(a0, b0);
          if (on.t === Infinity) continue;
          if (on.t < off.t - ONSET_MS - EPS || on.most > off.most + EXTRA_YD) bad.push(`${s.name} dy ${dy} ${m.side}${m.slot}: from ${(E - on.t).toFixed(0)} ms before the ball differs, up to ${on.most.toFixed(3)} yd; with the easing off ${off.t === Infinity ? "identical" : `from ${(E - off.t).toFixed(0)} ms, up to ${off.most.toFixed(3)} yd`}`);
        }
      }
    }
    // The sample reaches every kind the review named: passes, runs, punts, kickoffs and fumbles.
    expect(pairs).toBeGreaterThan(400);
    for (const k of ["pass", "run", "punt", "kickoff"]) expect([...kinds], k).toContain(k);
    expect(sample.some((s) => /FUMBLE/.test(s.name))).toBe(true);
    expect(bad).toEqual([]);
  });
});
