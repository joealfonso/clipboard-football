// Spec tests for docs/specs/m2-play-calling-and-motion.md, "Revision 2026-11-16: live cap raised to
// 14 s": LC3 (a strip-sack's loose ball stays near the sack spot) and its criterion LC-C4, written by
// test-writer from the spec, not the code.
//
//   LC-C4: "On every strip-sack with a known recoverer, the ball is never more than 3 yd from the
//   sack spot until the recoverer reaches it, the recoverer holds it from then to the whistle, and
//   his peak speed on the return is at most 1.15 x his own top at k = 1." Reworded at build (spec
//   "Criteria reworded at build (none weakened)"): on a return fitted to the 14 s cap the bound is
//   1.15 x s, his fitted return speed (LR-C6); every unfitted return keeps 1.15 x his own top.
//   LC3: "With no known recoverer the ball goes to the dead spot in 300 ms after the sack as before.
//   Display only: the dead spot, the recoverer and possession are the engine's."
//
// How each term is read off the Timeline from timeline() at 1x (natural motion on, as the app draws):
// - Strip-sack: a play of kind "sack" with turnover "fumble" (what the engine emits when the defense
//   recovers; a sack fumble the offense keeps has no turnover and no recoverer, and is an ordinary sack).
// - Known recoverer: participants.fumbleRecoverer names a player who has a mark on the field.
// - The sack: the ball has come loose once it is more than 0.5 yd from the passer's mark (the reading
//   qb-throw-pace.checks.ts sackTimeOf uses). The sack time is the last sample before that at which
//   the ball is still on him as he held it (to 0.001 yd), and the sack spot is the ball's position then.
// - "The recoverer reaches it": the first sample after the ball came loose at which the ball is on
//   his mark (within 0.1 yd). "Holds it from then to the whistle": it is on his mark at every sample
//   from that one to liveEnd, liveEnd included.
// - "Until the recoverer reaches it": every sample from the sack time to the reach, both included,
//   so the pick-up itself is within 3 yd of the sack spot (no ball jump onto him).
// - "The return": from the pick-up to the whistle. The pick-up is the first sample from the reach on
//   at which the ball sits on his mark as it does at the whistle (to 0.001 yd).
// - "Peak speed": the spec's shared measurement (same file, "Acceptance criteria (N1 to N7)",
//   whose N1 carries the same 1.15 x top bound): samples p_i = at(keys, snapAt + 25i). Over the
//   keys on the return (from the pick-up to the whistle) both the central difference
//   v_i = |p_(i+1) - p_(i-1)| / 0.05 s (N1's speed; at the first return key it reaches back across
//   the pick-up) and the forward window |p_(i+1) - p_i| / 0.025 s (R-C7's and R-C30's reading in
//   test/game/routes-pace.heavy.test.ts) are held to the bound. "His own top" is mark.nat.top
//   (yd/s on the raw clock).
//   "At k = 1": the bound is on the raw clock, so on a play still compressed by the live cap
//   (k < 1, LC1: "uniform scaling stays as the rule for any play still over the cap") the drawn
//   speed is held to 1.15 x top / k. A play at k = 1 is held to 1.15 x top as written.
// Positions are sampled every 1 ms. The field frame is yards from the offense's own goal line, so
// the dead spot's y is the engine's end.spot and the fumble spot's y is detail.fumbleSpot.
//
// The simulated games are the app's: playGame(seed, seed % 2 === 0 ? "home" : "away", seed), league
// seed 2026 (the games test/game/routes-pace.heavy.test.ts plays), seeds 1 to STRIP_SACK_GAMES
// (default 40) plus the four games of docs/specs/m2-strip-sack-yards.md (34, 333, 502, 747).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PlayResult } from "@clipboard-football/shared";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Key, type Pt, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { snap } from "./fixtures";
import { playRecordedGame as playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as {
  offense: Record<string, Record<string, number>>;
  packages: Record<string, Record<string, number>>;
  presetPackage: Record<string, string>;
};
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const tlOf = (event: PlayEvent, c: TimelineCtx = ctx): Timeline => timeline({ event, runoffSeconds: 0 }, templates, c);

const FORMATIONS = ["shotgun", "underCenter", "pistol", "empty", "heavy"] as const;
const PASS = ["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"] as const;
const PRESETS = Object.keys(personnel.presetPackage);
const KEY = motion.keyMs;

/** The criterion's constants (test floors, never read from data). */
const C = { dt: 1, on: 0.1, exact: 0.001, loose: 0.5, nearYards: 3, topRatio: 1.15, fallbackMs: 300, timeTolMs: 5 } as const;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const speedYdS = (keys: readonly Key[], t0: number, t1: number): number => (dist(at(keys, t0), at(keys, t1)) / (t1 - t0)) * 1000;
type Mark = Timeline["marks"][number];

// ---------------------------------------------------------------- events shaped like the engine's

const ids = (prefix: string, counts: Record<string, number>): Record<string, string[]> => Object.fromEntries(Object.entries(counts).map(([pos, n]) => [pos, Array.from({ length: n }, (_, i) => `${prefix}-${pos}${i + 1}`)]));
const defenders = (preset: string): string[] => Object.values(ids("X", personnel.packages[personnel.presetPackage[preset] as string] as Record<string, number>)).flat();

interface StripSpec {
  readonly formation: string;
  readonly call: string;
  readonly preset: string;
  /** The line of scrimmage, the fumble spot and the dead spot, in the offense's frame. */
  readonly los: number;
  readonly fumbleSpot?: number;
  readonly end: number;
  readonly sacker?: string;
  readonly recoverer?: string;
}
/** A strip-sack the defense recovered, as the engine writes one (see the four in m2-strip-sack-yards.md). */
function mk(s: StripSpec): PlayEvent {
  const onField = { offense: ids("O", personnel.offense[s.formation] as Record<string, number>), defense: ids("X", personnel.packages[personnel.presetPackage[s.preset] as string] as Record<string, number>) };
  const participants: Record<string, string> = { passer: "O-QB1" };
  if (s.sacker !== undefined) Object.assign(participants, { sacker: s.sacker, fumbleForcer: s.sacker });
  if (s.recoverer !== undefined) participants["fumbleRecoverer"] = s.recoverer;
  const detail: Record<string, unknown> = { participants, onField, headline: "h", yards: 0, class: "sack" };
  if (s.fumbleSpot !== undefined) detail["fumbleSpot"] = s.fumbleSpot;
  const play = { kind: "sack", seconds: 6, turnover: "fumble", end: { spot: s.end, possession: "defense" }, ...(s.end < 0 ? { touchdown: true } : {}), detail } as PlayResult;
  return {
    t: "play",
    before: snap({ spot: s.los, down: 1, distance: 10 }),
    offense: { call: s.call, formation: s.formation } as PlayEvent["offense"],
    defense: s.preset,
    play,
    penalty: null,
    runoffTimeout: false,
    after: snap({ possession: "away", spot: Math.max(0, 100 - s.end), down: 1, distance: 10 }),
  };
}

// ---------------------------------------------------------------- the reading

interface Reading {
  readonly recoverer: Mark | null;
  /** The last sample with the ball still on the passer, and where the ball was then. */
  readonly sackAt: number;
  readonly sackSpot: Pt;
  /** The first sample with the ball more than 0.5 yd off the passer. */
  readonly looseAt: number;
  /** The first sample after the ball came loose with the ball on the recoverer (null: never). */
  readonly firstTouch: number | null;
  /** The start of the run of samples, ending at liveEnd, with the ball on the recoverer (null: he doesn't hold it at the whistle). */
  readonly heldFrom: number | null;
  /** The ball's greatest distance from the sack spot from the sack to the reach (to the whistle when he never reaches it). */
  readonly looseMax: number;
  /** The first sample from the reach on with the ball on his mark as it is at the whistle (null: he doesn't hold it then). */
  readonly pickUp: number | null;
  /** The recoverer's peak speed over the keys on the return, drawn (yd/s): N1's central difference and the forward 25 ms window. */
  readonly returnPeak: number;
  readonly returnPeakForward: number;
  /** His own top (yd/s on the raw clock) and the time scale. */
  readonly top: number;
  readonly k: number;
}

const strip = (ev: PlayEvent): boolean => ev.play.kind === "sack" && "turnover" in ev.play && ev.play.turnover === "fumble";

/** Null when the ball never comes loose from the passer (more than 0.5 yd off him) before the whistle. */
function tryReading(tl: Timeline, ev: PlayEvent): Reading | null {
  const parts = readDetail(ev.play).participants ?? {};
  const qb = tl.marks.find((m) => m.playerId === parts.passer) ?? tl.marks.find((m) => m.side === "O" && m.position === "QB");
  if (qb === undefined) throw new Error("no passer mark");
  const recoverer = tl.marks.find((m) => m.playerId === parts.fumbleRecoverer) ?? null;
  const gap = (keys: readonly Key[], t: number): number => dist(at(tl.ball, t), at(keys, t));
  const from = Math.max(tl.snapAt, tl.snapWindowEnd);
  let looseAt = NaN;
  for (let t = from; t <= tl.liveEnd + 1e-9; t += C.dt) {
    if (gap(qb.keys, t) > C.loose) {
      looseAt = t;
      break;
    }
  }
  if (Number.isNaN(looseAt)) return null;
  // As he held it: the ball's smallest distance from his mark between the snap window and the sack.
  let held = Infinity;
  for (let t = from; t <= looseAt; t += C.dt) held = Math.min(held, gap(qb.keys, t));
  let sackAt = looseAt;
  while (sackAt > from && gap(qb.keys, sackAt) > held + C.exact) sackAt -= C.dt;
  const sackSpot = at(tl.ball, sackAt);
  // The samples after the ball came loose, the whistle included.
  const times: number[] = [];
  for (let t = looseAt; t < tl.liveEnd - 1e-9; t += C.dt) times.push(t);
  times.push(tl.liveEnd);
  let firstTouch: number | null = null;
  let heldFrom: number | null = null;
  if (recoverer !== null) {
    firstTouch = times.find((t) => gap(recoverer.keys, t) <= C.on) ?? null;
    for (let i = times.length - 1; i >= 0 && gap(recoverer.keys, times[i] as number) <= C.on; i--) heldFrom = times[i] as number;
  }
  const until = firstTouch ?? tl.liveEnd;
  let looseMax = 0;
  for (let t = sackAt; t < until - 1e-9; t += C.dt) looseMax = Math.max(looseMax, dist(at(tl.ball, t), sackSpot));
  looseMax = Math.max(looseMax, dist(at(tl.ball, until), sackSpot));
  let pickUp: number | null = null;
  let returnPeak = 0;
  let returnPeakForward = 0;
  if (recoverer !== null && firstTouch !== null && heldFrom !== null) {
    const rest = gap(recoverer.keys, tl.liveEnd);
    pickUp = times.find((t) => t >= (firstTouch as number) && gap(recoverer.keys, t) <= rest + C.exact) ?? null;
    if (pickUp !== null) {
      // The spec's samples: p_i = at(keys, snapAt + 25i). A key is on the return from the pick-up on.
      for (let i = Math.ceil((pickUp - tl.snapAt) / KEY); tl.snapAt + (i + 1) * KEY <= tl.liveEnd + 1e-9; i++) {
        const t = tl.snapAt + i * KEY;
        returnPeak = Math.max(returnPeak, speedYdS(recoverer.keys, t - KEY, t + KEY));
        returnPeakForward = Math.max(returnPeakForward, speedYdS(recoverer.keys, t, t + KEY));
      }
    }
  }
  const top = recoverer?.nat?.top ?? (motion.speed[recoverer?.position ?? ""] as number);
  return { recoverer, sackAt, sackSpot, looseAt, firstTouch, heldFrom, looseMax, pickUp, returnPeak, returnPeakForward, top, k: recoverer?.nat?.k ?? 1 };
}

function reading(tl: Timeline, ev: PlayEvent): Reading {
  const r = tryReading(tl, ev);
  if (r === null) throw new Error("the ball never leaves the passer");
  return r;
}

/**
 * The return's speed bound, as reworded at build (spec "Criteria reworded at build (none weakened)",
 * LC-C4, with the readings of "Revision 2026-11-29 ... Long fumble returns fit the cap", LR-C6). On
 * the raw clock: U = the pick-up (ms after the snap) + d / nat.top x 1000 + nat.accelMs / 2 +
 * decelMs / 2, d the straight line from the ball at the pick-up to the ball at the whistle. A return
 * is fitted when U is more than one key over live.maxMs and unfitted when it is at least one key
 * under; within one key either reading passes. Unfitted: 1.15 x his own top, as written. Fitted:
 * 1.15 x s, s = d / (return ms - nat.accelMs / 2 - decelMs / 2) x 1000, his return speed.
 */
function returnBound(tl: Timeline, r: Reading): { bound: number; reading: string } {
  const own = C.topRatio * r.top;
  const rec = r.recoverer;
  if (r.pickUp === null || rec === null || rec.nat === undefined) return { bound: own, reading: "unfitted" };
  const d = dist(at(tl.ball, r.pickUp), at(tl.ball, tl.liveEnd));
  const tail = rec.nat.accelMs / 2 + motion.decelMs / 2;
  const U = (r.pickUp - tl.snapAt) / r.k + (d / r.top) * 1000 + tail;
  const s = (d / ((tl.liveEnd - r.pickUp) / r.k - tail)) * 1000;
  const fitted = C.topRatio * s;
  if (U > motion.live.maxMs + KEY) return { bound: fitted, reading: `fitted, s ${s.toFixed(2)}` };
  if (U <= motion.live.maxMs - KEY) return { bound: own, reading: "unfitted" };
  return { bound: Math.max(own, fitted), reading: `within a key of the cap, s ${s.toFixed(2)}` };
}

/** LC-C4 on one strip-sack with a known recoverer: the failures, in words (empty when it passes). */
function lcC4(tl: Timeline, ev: PlayEvent): string[] {
  const r = tryReading(tl, ev);
  if (r === null) return ["the ball never leaves the passer"];
  const bad: string[] = [];
  if (r.recoverer === null) return ["the recoverer has no mark"];
  if (!(r.looseMax <= C.nearYards + 1e-6)) bad.push(`ball ${r.looseMax.toFixed(2)} yd from the sack spot before the recoverer reaches it (at most ${C.nearYards})`);
  if (r.firstTouch === null) bad.push("the recoverer never reaches the ball");
  if (r.heldFrom === null) bad.push("the recoverer does not hold the ball at the whistle");
  else if (r.firstTouch !== null && r.heldFrom > r.firstTouch + 1e-6) bad.push(`the recoverer reaches the ball at ${(r.firstTouch - tl.snapAt).toFixed(0)} ms but holds it only from ${(r.heldFrom - tl.snapAt).toFixed(0)} ms`);
  const rb = returnBound(tl, r);
  for (const [name, peak] of [["central", r.returnPeak], ["forward", r.returnPeakForward]] as const)
    if (!(peak * r.k <= rb.bound + 1e-6)) bad.push(`return peak (${name}) ${peak.toFixed(2)} yd/s at k ${r.k.toFixed(3)}, own top ${r.top.toFixed(2)} (${((peak * r.k) / r.top).toFixed(3)} x on the raw clock; ${rb.reading}, at most ${rb.bound.toFixed(2)})`);
  return bad;
}

/** LC3, "the dead spot, the recoverer and possession are the engine's": the failures, in words. */
function engineFacts(tl: Timeline, ev: PlayEvent): string[] {
  const bad: string[] = [];
  const rec = readDetail(ev.play).participants?.fumbleRecoverer;
  const end = (ev.play as { end: { spot: number } }).end.spot;
  if (tl.holder !== rec) bad.push(`holder ${tl.holder ?? "null"}, the engine's recoverer is ${rec ?? "none"}`);
  const b = at(tl.ball, tl.liveEnd);
  if (Math.abs(b.y - end) > 0.01) bad.push(`ball at y ${b.y.toFixed(2)} at the whistle, the engine's dead spot is ${end}`);
  return bad;
}

// ================================================================ LC-C4 on built fixtures

describe("LC-C4 on built strip-sacks: every formation, pass call and preset, each defender position recovering", () => {
  // Three shapes of the same play: a long return for a touchdown (the reported bug's shape: the line
  // at the 60, stripped at the 52, returned 53 yd to the end zone), a 13 yd return, and a recovery
  // where the ball came loose (dead spot = fumble spot).
  const SHAPES = [
    { name: "53 yd return touchdown", los: 60, fumbleSpot: 52, end: -1 },
    { name: "13 yd return", los: 40, fumbleSpot: 33, end: 20 },
    { name: "no return", los: 40, fumbleSpot: 33, end: 33 },
  ] as const;
  const cases: { name: string; shape: string; ev: PlayEvent }[] = [];
  let i = 0;
  for (const formation of FORMATIONS)
    for (const call of PASS)
      for (const preset of PRESETS) {
        // The shape and the recoverer rotate, so each call and preset meets all three shapes across the
        // five formations and the recoverer walks through every defender on the field. Every fourth
        // case he is the sacker too.
        const shape = SHAPES[i % SHAPES.length] as (typeof SHAPES)[number];
        const d = defenders(preset);
        const recoverer = d[i % d.length] as string;
        const sacker = i % 4 === 0 ? recoverer : (d[(i * 7 + 3) % d.length] as string);
        i++;
        cases.push({ name: `${shape.name}: ${formation} ${call} vs ${preset}, sacker ${sacker}, recoverer ${recoverer}`, shape: shape.name, ev: mk({ formation, call, preset, los: shape.los, fumbleSpot: shape.fumbleSpot, end: shape.end, sacker, recoverer }) });
      }
  // Each fixture is drawn and read once, by the first test that asks.
  interface Checked {
    readonly name: string;
    readonly ev: PlayEvent;
    readonly r: Reading | null;
    /** The live time, snap to whistle (ms). */
    readonly live: number;
    readonly lc: readonly string[];
    readonly facts: readonly string[];
  }
  let memo: Checked[] | null = null;
  const checked = (): Checked[] =>
    (memo ??= cases.map((c) => {
      const tl = tlOf(c.ev);
      return { name: c.name, ev: c.ev, r: tryReading(tl, c.ev), live: tl.liveEnd - tl.snapAt, lc: lcC4(tl, c.ev), facts: engineFacts(tl, c.ev) };
    }));

  it("the fixtures cover every shape with every pass call and preset, every defender position recovering, and the sacker recovering his own strip", () => {
    const positions = new Set(cases.map((c) => (readDetail(c.ev.play).participants?.fumbleRecoverer ?? "").replace(/^X-|\d+$/g, "")));
    expect([...positions].sort()).toEqual(["CB", "DL", "LB", "S"]);
    expect(cases.filter((c) => readDetail(c.ev.play).participants?.sacker === readDetail(c.ev.play).participants?.fumbleRecoverer).length).toBeGreaterThan(50);
    expect(cases.length).toBe(FORMATIONS.length * PASS.length * PRESETS.length);
    const met = new Set(cases.map((c) => `${c.shape}|${c.ev.offense.call}|${c.ev.defense ?? ""}`));
    expect(met.size).toBe(SHAPES.length * PASS.length * PRESETS.length);
  });

  it("the ball stays within 3 yd of the sack spot until he reaches it, he holds it to the whistle, and his return peaks at 1.15 x his own top or less", { timeout: 120_000 }, () => {
    const bad = checked().flatMap((c) => c.lc.map((b) => `${c.name}: ${b}`));
    expect(bad.slice(0, 20)).toEqual([]);
    expect(bad.length).toBe(0);
  });

  it("the holder, and the ball's spot at the whistle, are the engine's recoverer and dead spot", { timeout: 120_000 }, () => {
    const bad = checked().flatMap((c) => c.facts.map((b) => `${c.name}: ${b}`));
    expect(bad.slice(0, 20)).toEqual([]);
    expect(bad.length).toBe(0);
  });

  it("the QB goes down at the fumble spot, not where the return ended (LC2, update of 2026-11-16)", { timeout: 120_000 }, () => {
    for (const c of checked()) {
      expect(c.r, c.name).not.toBeNull();
      expect(Math.abs((c.r as Reading).sackSpot.y - (readDetail(c.ev.play).fumbleSpot as number)), c.name).toBeLessThanOrEqual(0.5);
    }
  });

  it("most fixtures are drawn on the raw clock (k = 1), where the 1.15 x bound applies as written; the rest are scaled only by the live floor or cap (LC1)", { timeout: 120_000 }, () => {
    let raw = 0;
    for (const c of checked()) {
      const k = c.r?.k ?? NaN;
      if (Math.abs(k - 1) < 1e-9) raw++;
      else expect(k < 1 ? Math.abs(c.live - motion.live.maxMs) : Math.abs(c.live - motion.live.minMs), `${c.name}: k ${k.toFixed(3)}, live ${c.live.toFixed(0)} ms`).toBeLessThan(1e-6);
    }
    expect(raw).toBeGreaterThan(0.8 * cases.length);
  });

  it("on the long return the recoverer picks the ball up near the sack spot and carries it the rest of the way", () => {
    const ev = mk({ formation: "shotgun", call: "deepPass", preset: "nickelCover3", los: 60, fumbleSpot: 52, end: -1, sacker: "X-DL1", recoverer: "X-LB1" });
    const tl = tlOf(ev);
    const r = reading(tl, ev);
    expect(r.firstTouch).not.toBeNull();
    const t = r.firstTouch as number;
    // The pick-up is near the sack spot and well before the whistle; the carry covers the return.
    expect(dist(at(tl.ball, t), r.sackSpot)).toBeLessThanOrEqual(C.nearYards);
    expect(tl.liveEnd - t).toBeGreaterThan(3000);
    expect(Math.abs(at(tl.ball, t).y - at(tl.ball, tl.liveEnd).y)).toBeGreaterThan(45);
    // At every sample of the return the ball is on his mark.
    for (let s = t; s <= tl.liveEnd; s += C.dt) expect(dist(at(tl.ball, s), at((r.recoverer as Mark).keys, s))).toBeLessThanOrEqual(C.on);
  });

  it("the check can fail: a ball that flies to the dead spot, or a recoverer drawn too fast, is caught", () => {
    const ev = mk({ formation: "shotgun", call: "deepPass", preset: "nickelCover3", los: 60, fumbleSpot: 52, end: -1, sacker: "X-DL1", recoverer: "X-LB1" });
    const tl = tlOf(ev);
    expect(lcC4(tl, ev)).toEqual([]);
    const r = reading(tl, ev);
    // The old drawing: the ball goes from the sack spot to the dead spot in 300 ms.
    const dead = at(tl.ball, tl.liveEnd);
    const flown: Timeline = { ...tl, ball: [...tl.ball.filter((key) => key.t <= r.sackAt), { t: r.sackAt + 300, x: dead.x, y: dead.y }, { t: tl.liveEnd, x: dead.x, y: dead.y }] };
    expect(lcC4(flown, ev).join("; ")).toMatch(/yd from the sack spot/);
    // The return squeezed into a third of its time: three times the speed.
    const t0 = r.pickUp as number;
    const squeeze = (keys: readonly Key[]): Key[] => keys.map((key) => (key.t <= t0 ? key : { ...key, t: t0 + (key.t - t0) / 3 }));
    const rec = r.recoverer as Mark;
    const fast: Timeline = { ...tl, ball: squeeze(tl.ball), marks: tl.marks.map((m) => (m === rec ? { ...m, keys: squeeze(m.keys) } : m)), liveEnd: t0 + (tl.liveEnd - t0) / 3 };
    expect(lcC4(fast, ev).join("; ")).toMatch(/return peak/);
    // The recoverer drops it 500 ms before the whistle.
    const dropped: Timeline = { ...tl, ball: [...tl.ball.filter((key) => key.t <= tl.liveEnd - 500), { t: tl.liveEnd - 400, x: dead.x + 4, y: dead.y + 4 }, { t: tl.liveEnd, x: dead.x + 4, y: dead.y + 4 }] };
    expect(lcC4(dropped, ev).join("; ")).toMatch(/does not hold the ball at the whistle/);
  });
});

// ================================================================ LC3's fallback: no known recoverer

describe("LC3: with no known recoverer the ball goes to the dead spot in 300 ms after the sack", () => {
  const base = { formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", los: 60, fumbleSpot: 52, sacker: "X-DL1" } as const;
  const unknown: { name: string; ev: PlayEvent }[] = [
    { name: "no recoverer named, long return", ev: mk({ ...base, end: -1 }) },
    { name: "no recoverer named, short return", ev: mk({ ...base, end: 45 }) },
    { name: "a recoverer who is not on the field", ev: mk({ ...base, end: -1, recoverer: "X-LB9" }) },
    { name: "no recoverer and no fumble spot", ev: mk({ formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", los: 60, end: 40, sacker: "X-DL1" }) },
  ];

  for (const c of unknown) {
    it(`${c.name}: the whistle is 300 ms after the sack, with the ball at the engine's dead spot and nobody holding it`, () => {
      const tl = tlOf(c.ev);
      const r = reading(tl, c.ev);
      // An intermediate sack runs past the 1.8 s floor and under the cap, so the clock is unscaled.
      expect(tl.liveEnd - tl.snapAt).toBeGreaterThan(motion.live.minMs);
      expect(tl.liveEnd - tl.snapAt).toBeLessThan(motion.live.maxMs);
      expect(Math.abs(tl.liveEnd - r.sackAt - C.fallbackMs)).toBeLessThanOrEqual(C.timeTolMs);
      const end = (c.ev.play as { end: { spot: number } }).end.spot;
      expect(at(tl.ball, tl.liveEnd).y).toBeCloseTo(end, 2);
      expect(tl.holder).toBeNull();
      // No mark carries it there: 300 ms is far too short for anyone to run it back.
      expect(r.recoverer).toBeNull();
    });
  }

  it("a known recoverer changes the drawing, an unknown one does not move anyone to the ball", () => {
    const withRec = tlOf(mk({ ...base, end: -1, recoverer: "X-LB1" }));
    const without = tlOf(mk({ ...base, end: -1 }));
    // With a recoverer the play lasts as long as his return; without one it ends 300 ms after the sack.
    expect(withRec.liveEnd - withRec.snapAt).toBeGreaterThan(without.liveEnd - without.snapAt + 3000);
    const dead = at(without.ball, without.liveEnd);
    for (const m of without.marks.filter((x) => x.side === "X")) expect(dist(at(m.keys, without.liveEnd), dead), m.slot).toBeGreaterThan(5);
  });
});

// ================================================================ LC-C4 on strip-sacks from simulated games

interface Found {
  readonly where: string;
  readonly ev: PlayEvent;
  readonly ctx: TimelineCtx;
}

describe("LC-C4 on the strip-sacks of simulated games (the app's games, drawn with the app's ratings and numbers)", () => {
  const GAMES = Number(process.env["STRIP_SACK_GAMES"] ?? 40);
  /** docs/specs/m2-strip-sack-yards.md: seed and play (the N-th play event of the game, counting from 1). */
  const REPORTED: readonly (readonly [number, number])[] = [[34, 101], [333, 152], [502, 34], [747, 129]];
  const found: Found[] = [];
  let sacks = 0;

  beforeAll(() => {
    const seeds = [...Array.from({ length: GAMES }, (_, i) => i + 1), ...REPORTED.map(([s]) => s).filter((s) => s > GAMES)];
    for (const seed of seeds) {
      const g = playGame(seed, seed % 2 === 0 ? "home" : "away", seed);
      const first = g.sent.find((m) => m.t === "step");
      if (first === undefined || first.t !== "step") throw new Error("no step");
      // What the app passes to timeline() (app.ts numbers() and motionRatings()).
      const players = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
      const gameCtx: TimelineCtx = {
        ...ctx,
        numbers: Object.fromEntries(players.map((p) => [p.id, p.number])),
        ratings: Object.fromEntries(players.map((p) => [p.id, { speed: p.ratings.speed, agility: p.ratings.agility, awareness: p.ratings.awareness }])),
      };
      let n = 0;
      for (const ev of g.events) {
        if (ev.t !== "play") continue;
        n++;
        if (ev.play.kind === "sack") sacks++;
        if (strip(ev)) found.push({ where: `seed ${seed} play ${n} (${ev.offense.formation ?? ""} ${ev.offense.call} vs ${ev.defense ?? ""})`, ev, ctx: gameCtx });
      }
    }
  }, 600_000);

  const knownOf = (f: Found, tl: Timeline): boolean => tl.marks.some((m) => m.playerId === readDetail(f.ev.play).participants?.fumbleRecoverer);

  it("the games hold strip-sacks, and the four reported plays are among them", () => {
    expect(sacks).toBeGreaterThan(GAMES);
    expect(found.length).toBeGreaterThanOrEqual(GAMES >= 40 ? 10 : 4);
    for (const [seed, play] of REPORTED) {
      const f = found.find((x) => x.where.startsWith(`seed ${seed} play ${play} `));
      expect(f, `seed ${seed} play ${play}`).toBeDefined();
      const p = (f as Found).ev.play as { touchdown?: boolean; end: { spot: number; possession: string } };
      expect(p.touchdown, `seed ${seed} play ${play}`).toBe(true);
      expect(p.end, `seed ${seed} play ${play}`).toEqual({ spot: -1, possession: "defense" });
    }
  });

  for (const [label, pick] of [["with the app's ratings", (f: Found): TimelineCtx => f.ctx], ["with no ratings (position speeds)", (): TimelineCtx => ctx]] as const) {
    it(`${label}: on every strip-sack with a known recoverer the ball stays within 3 yd of the sack spot until he reaches it, he holds it to the whistle, and his return peaks at 1.15 x his own top or less`, { timeout: 120_000 }, () => {
      const bad: string[] = [];
      let known = 0;
      for (const f of found) {
        const tl = tlOf(f.ev, pick(f));
        if (!knownOf(f, tl)) continue;
        known++;
        for (const b of lcC4(tl, f.ev)) bad.push(`${f.where}: ${b}`);
        for (const b of engineFacts(tl, f.ev)) bad.push(`${f.where}: ${b}`);
      }
      expect(known).toBeGreaterThanOrEqual(GAMES >= 40 ? 10 : 4);
      expect(bad).toEqual([]);
    });
  }

  // A guard: a 500-game sweep (seeds 1 to 500) found 112 strip-sacks and every one named a recoverer
  // on the field, so in the default games this loop checks nothing. The built fixtures above are
  // what cover the fallback.
  it("every strip-sack with no known recoverer falls back: the whistle 300 ms after the sack on the raw clock, nobody holding the ball", () => {
    for (const f of found) {
      const tl = tlOf(f.ev, f.ctx);
      if (knownOf(f, tl)) continue;
      expect(tl.holder, f.where).toBeNull();
      expect(at(tl.ball, tl.liveEnd).y, f.where).toBeCloseTo((f.ev.play as { end: { spot: number } }).end.spot, 2);
      // When the dead spot is the sack spot the ball never comes loose, and there is no sack time to read.
      const r = tryReading(tl, f.ev);
      if (r === null) continue;
      const k = tl.marks.find((m) => m.nat !== undefined)?.nat?.k ?? 1;
      expect(Math.abs((tl.liveEnd - r.sackAt) / k - C.fallbackMs), f.where).toBeLessThanOrEqual(C.timeTolMs / k);
    }
  });

  it("the QB goes down at the engine's fumble spot, 0 to 30 yd behind the line (LC2, update of 2026-11-16)", () => {
    for (const f of found) {
      const tl = tlOf(f.ev, f.ctx);
      const r = reading(tl, f.ev);
      const fs = readDetail(f.ev.play).fumbleSpot;
      expect(typeof fs, f.where).toBe("number");
      expect(Math.abs(r.sackSpot.y - (fs as number)), f.where).toBeLessThanOrEqual(0.5);
      expect(f.ev.before.spot - r.sackSpot.y, f.where).toBeGreaterThanOrEqual(-0.5);
      expect(f.ev.before.spot - r.sackSpot.y, f.where).toBeLessThanOrEqual(30.5);
    }
  });

  it("the reworded bound can fail (LR-C13): 502/34 and 747/129, fitted, pass as drawn, and are caught when the return is drawn at 1.3 x its speed", () => {
    for (const [seed, play] of [[502, 34], [747, 129]] as const) {
      const f = found.find((x) => x.where.startsWith(`seed ${seed} play ${play} `)) as Found;
      const tl = tlOf(f.ev, f.ctx);
      expect(lcC4(tl, f.ev), f.where).toEqual([]);
      const r = reading(tl, f.ev);
      expect(returnBound(tl, r).reading, f.where).toMatch(/^fitted/);
      const pick = r.pickUp as number;
      // His return and the ball's run in 1 / 1.3 of the time, then held to the whistle.
      const squeeze = (keys: readonly Key[]): Key[] => {
        const end = at(keys, tl.liveEnd);
        return [...keys.filter((q) => q.t < pick), ...keys.filter((q) => q.t >= pick && q.t <= tl.liveEnd).map((q) => ({ ...q, t: pick + (q.t - pick) / 1.3 })), { t: tl.liveEnd, x: end.x, y: end.y }, ...keys.filter((q) => q.t > tl.liveEnd)];
      };
      const id = (r.recoverer as Mark).playerId;
      const fast: Timeline = { ...tl, ball: squeeze(tl.ball), marks: tl.marks.map((m) => (m.playerId === id ? { ...m, keys: squeeze(m.keys) } : m)) };
      expect(lcC4(fast, f.ev).join("; "), f.where).toMatch(/return peak/);
    }
  });

  it("the four reported plays: the loose ball stays by the sack spot and the recoverer carries the return", () => {
    for (const [seed, play] of REPORTED) {
      const f = found.find((x) => x.where.startsWith(`seed ${seed} play ${play} `)) as Found;
      const tl = tlOf(f.ev, f.ctx);
      expect(lcC4(tl, f.ev), f.where).toEqual([]);
      const r = reading(tl, f.ev);
      // The return is 18 to 90 yd on these plays: all of it is the recoverer's carry.
      const carried = Math.abs(at(tl.ball, r.firstTouch as number).y - at(tl.ball, tl.liveEnd).y);
      expect(carried, f.where).toBeGreaterThan(15);
      expect(Math.abs(carried - (r.sackSpot.y + 1)), f.where).toBeLessThanOrEqual(C.nearYards);
    }
  });
});
