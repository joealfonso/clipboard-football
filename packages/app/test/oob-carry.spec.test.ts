// Spec tests for docs/specs/m2-sideline-run.md (the sideline run, 2026-12-05; designed, display only),
// which supersedes docs/DECISIONS.md, "Out-of-bounds carry runs upfield first" (lead, 2026-11-15),
// written by test-writer from the stated behavior, not the code. Rewritten 2026-12-05 (sections 2 and
// 3 and the constructed left deep, right deep and middle shallow fixtures: they pinned the superseded
// path; section 4 aligned to SR6; the rest as written 2026-11-15).
//
// On a carried play the engine ends out of bounds (play.outOfBounds === true), the ball carrier
// after the catch or handoff
//   1. ends at the engine's dead spot on the sideline (x = 0 or the field width, y = end.spot);
//   2. when the depth left from his start-of-carry point to the dead spot is greater than the
//      lateral distance left, goes to a lane 1.5 yd inside the sideline (at most 45 degrees off
//      upfield on the way), runs up it, and steps out at 45 degrees over the last 1.5 yd of depth
//      (S1, S5: the path from the catch; a catch behind the line goes level first, laneBy = los + 1);
//   3. when the depth left is at most the lateral left, the same rule: the lane is reached over at
//      most half the depth, flatter than 45 degrees, and the rest is kept for the sideline; it is not
//      the old straight line (except when there is no depth to run with);
//   4. never moves backward (away from the dead spot's y) by more than 0.15 yd (SR6) and stays on the
//      field to the sideline;
//   5. plays that are not out of bounds are unchanged (a completion's carry stays the straight line);
//   6. the same input gives the same plan.
//
// Everything is read off the drawn keys: the start of the carry is where the ball first meets the
// holder's mark after the snap, and on a completion where the ball's flight ends (the catch, read
// from the keys, not from a 25 ms sample of the ball), the end is his mark at the whistle. The path
// is compared with S1 written again from the spec (specPath, sideline-run.checks.ts). The drive
// fillet rounds each corner: points within CORNER_BAND yards of a corner of the path are not held to
// the legs, nor the first yard (his momentum at the catch).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, FIELD_WIDTH, timeline, type Pt, type Timeline, type TimelineCtx, type TLMark } from "../src/ui/timeline";
import { COMPLETE } from "./fixtures";
import { finalAngle, specPath } from "./sideline-run.checks";
import { playRecordedGame as playGame } from "./support";

const read = (p: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, "../../..", p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, ctx);

const STEP = 25;
/** How far from a straight piece a drawn point may sit (key sampling and interpolation). */
const ON_LINE = 0.25;
/** Points this close to a corner of the path belong to the fillet (radius 2) and are held to neither leg. */
const CORNER_BAND = 2.5;
/** His momentum at the catch or the handoff: the first yard is not held to the path (the spec's "drift of up to 0.1 yd"). */
const LEAD_IN = 1;
/** SR6: he never moves backward past this. */
const BACK = 0.15;
const LANE = 1.5;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Distance from p to the segment a-b. */
const toSegment = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const s = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return dist(p, { x: a.x + s * dx, y: a.y + s * dy });
};

interface Carry {
  readonly ev: PlayEvent;
  readonly tl: Timeline;
  readonly mark: TLMark;
  /** When and where the ball first meets his mark after the snap. */
  readonly t0: number;
  readonly start: Pt;
  /** His mark at the whistle. */
  readonly end: Pt;
  /** His drawn points from t0 to the whistle, every 25 ms. */
  readonly pts: readonly Pt[];
  readonly label: string;
}

function carryOf(ev: PlayEvent, label: string): Carry | null {
  const tl = build(ev);
  if (tl.holder === null) return null;
  const mark = tl.marks.find((m) => m.playerId === tl.holder);
  if (mark === undefined) return null;
  let t0 = -1;
  // A completion starts at the catch, the end of the ball's flight, read from the keys: a 25 ms
  // sample of the ball can land a step after it (the first sample was 1.03 yd past the catch).
  // DECISIONS.md, "Dead spot x follows the carrier" (Joseph, 2026-11-15): "the dead spot's drawn x is
  // the carrier's x where his carry starts (... the catch on a pass ...)". Any other carry starts
  // where the ball first meets his mark after the snap.
  const flight = tl.paths.find((f) => f.kind === "ball");
  if (isCompletion(ev) && flight !== undefined) t0 = flight.end;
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
  return { ev, tl, mark, t0, start: at(mark.keys, t0), end: at(mark.keys, tl.liveEnd), pts, label };
}

const deadY = (ev: PlayEvent): number => {
  const p = ev.play as { end?: { spot: number } };
  if (p.end === undefined) throw new Error("no end");
  return p.end.spot;
};
const isOob = (ev: PlayEvent): boolean => (ev.play as { outOfBounds?: boolean }).outOfBounds === true;
const isCompletion = (ev: PlayEvent): boolean => {
  const p = ev.play as { kind: string; incomplete?: boolean; turnover?: string };
  return p.kind === "pass" && p.incomplete !== true && p.turnover === undefined;
};
const isHandoffRun = (ev: PlayEvent): boolean => ev.play.kind === "run" && ev.offense.call !== "qbSneak" && (ev.play as { turnover?: string }).turnover === undefined;

const SEEDS = [71, 72, 73, 74, 75, 76, 77, 78, 79, 80];
const games = SEEDS.map((seed) => ({ seed, events: playGame(seed, seed % 2 === 0 ? "home" : "away", seed).events.filter((e): e is PlayEvent => e.t === "play") }));
const tag = (seed: number, ev: PlayEvent, i: number): string => `seed ${seed} play ${i} ${ev.play.kind} ${ev.offense.call} los ${ev.before.spot} spot ${deadY(ev)}`;

const carries = (pick: (ev: PlayEvent) => boolean): Carry[] =>
  games.flatMap(({ seed, events }) =>
    events.flatMap((ev, i) => {
      if (!pick(ev)) return [];
      const c = carryOf(ev, tag(seed, ev, i));
      return c === null ? [] : [c];
    }),
  );

/** Out-of-bounds completions where the receiver runs after the catch. */
const obCompletions = carries((ev) => isOob(ev) && isCompletion(ev)).filter((c) => dist(c.start, c.end) >= 0.5);
const obRuns = carries((ev) => isOob(ev) && isHandoffRun(ev));
const deep = obCompletions.filter((c) => Math.abs(c.end.y - c.start.y) > Math.abs(c.end.x - c.start.x) + 1e-6);
const shallow = obCompletions.filter((c) => Math.abs(c.end.y - c.start.y) <= Math.abs(c.end.x - c.start.x) + 1e-6);

/**
 * S1 (and S5) on one carry: the polyline [catch, ...specPath(catch, dead spot)], with `laneBy` = los + 1
 * when he is caught behind the line. Every drawn point is within ON_LINE of it, except the first yard
 * and the points near a corner (the fillet).
 */
function followsSpec(c: Carry): string[] {
  const out: string[] = [];
  const b: Pt = { x: c.end.x < FIELD_WIDTH / 2 ? 0 : FIELD_WIDTH, y: deadY(c.ev) };
  const los = c.ev.before.spot;
  const rest = specPath(c.start, b, { laneYards: LANE, bevelDeg: 60, bevelYards: 2, ...(c.start.y < los ? { laneBy: los + 1 } : {}) });
  const poly = [c.start, ...rest];
  let checked = 0;
  for (const p of c.pts) {
    if (dist(p, c.start) < LEAD_IN) continue;
    if (poly.slice(1, -1).some((v) => dist(p, v) < CORNER_BAND)) continue;
    checked++;
    let d = Infinity;
    for (let k = 1; k < poly.length; k++) d = Math.min(d, toSegment(p, poly[k - 1] as Pt, poly[k] as Pt));
    if (d > ON_LINE) out.push(`${c.label}: (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) is ${d.toFixed(2)} yd off the sideline path ${poly.map((v) => `(${v.x.toFixed(1)}, ${v.y.toFixed(1)})`).join(" ")}`);
  }
  // The legs must actually be drawn, or the check above says nothing.
  const length = poly.slice(1).reduce((n, q, k) => n + dist(q, poly[k] as Pt), 0);
  if (length > 3 * CORNER_BAND && checked < 2) out.push(`${c.label}: only ${checked} points on the legs of a ${length.toFixed(1)} yd path`);
  return out;
}

/**
 * Ruling 4 (Joseph, 2026-12-12, docs/DECISIONS.md "Two more rulings", "Allow the weave"; spec
 * docs/specs/m2-motion-playtest-fixes.md F2): an in-bounds completion's run after the catch may weave
 * side to side by natural.weave.amplitudeYards (max, read from data/ui/motion.json, 1.0 yd), so it must
 * stay within that amplitude (plus the key-sampling ON_LINE) of the straight line from the catch to the
 * dead spot. Upfield-then-cut is many yards off that line and still fails.
 */
const WEAVE_MAX = (read("data/ui/motion.json") as { natural: { weave: { amplitudeYards: [number, number] } } }).natural.weave.amplitudeYards[1];
function straightWithinWeave(c: Carry): string[] {
  return c.pts
    .filter((p) => toSegment(p, c.start, c.end) > ON_LINE + WEAVE_MAX)
    .map((p) => `${c.label}: (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) is ${toSegment(p, c.start, c.end).toFixed(2)} yd off the straight line from the catch to the dead spot, over the weave's ${WEAVE_MAX} yd (+ ${ON_LINE})`);
}

function forwardAndOnField(c: Carry): string[] {
  const out: string[] = [];
  const dir = Math.sign(deadY(c.ev) - c.start.y);
  // SR6: not more than BACK behind his furthest point (a dead spot behind where he started is not held to it).
  let top = 0;
  for (let i = 0; i < c.pts.length; i++) {
    const p = c.pts[i] as Pt;
    if (p.x < -1e-6 || p.x > FIELD_WIDTH + 1e-6) out.push(`${c.label}: off the field at x ${p.x.toFixed(3)}`);
    if (dir !== 0) {
      top = Math.max(top, dir * (p.y - c.start.y));
      if (top - dir * (p.y - c.start.y) > BACK + 1e-9) out.push(`${c.label}: moves backward ${(top - dir * (p.y - c.start.y)).toFixed(3)} yd at y ${p.y.toFixed(3)}`);
    }
    // On the field until the sideline: only the last point may touch it.
    if (i < c.pts.length - 1 && (p.x <= 1e-6 || p.x >= FIELD_WIDTH - 1e-6) && dist(p, c.end) > 0.5) out.push(`${c.label}: on the sideline at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) before the dead spot`);
  }
  return out;
}

describe("the sample has the cases the spec names", () => {
  it("out-of-bounds completions with depth > lateral and with depth <= lateral, and out-of-bounds runs", () => {
    expect(deep.length).toBeGreaterThanOrEqual(3);
    expect(shallow.length).toBeGreaterThanOrEqual(3);
    expect(obRuns.length).toBeGreaterThanOrEqual(3);
    // At least one deep case with enough lateral room that a straight line would sit far off the upfield piece.
    expect(deep.some((c) => Math.abs(c.end.x - c.start.x) >= 4)).toBe(true);
  });

  it("seed 71 has a play-action completion caught near the left sideline that goes out deeper upfield", () => {
    const pa = deep.filter((c) => c.label.startsWith("seed 71 ") && c.ev.offense.call === "playAction" && c.start.x < 8 && c.end.x === 0);
    expect(pa.length).toBeGreaterThanOrEqual(1);
  });
});

describe("1. the carry ends at the engine's dead spot on the sideline", () => {
  it("every out-of-bounds completion and run: the holder's mark at the whistle is at x = 0 or the field width and y = end.spot", () => {
    const bad = [...obCompletions, ...obRuns].filter((c) => !(Math.abs(c.end.x) < 0.05 || Math.abs(c.end.x - FIELD_WIDTH) < 0.05) || Math.abs(c.end.y - deadY(c.ev)) > 0.05).map((c) => `${c.label}: ends (${c.end.x.toFixed(2)}, ${c.end.y.toFixed(2)})`);
    expect(bad).toEqual([]);
  });
});

describe("2. depth left > lateral left: to a lane 1.5 yd inside the sideline, up it, then out at 45 degrees", () => {
  it("every such out-of-bounds completion follows S1 from the catch", () => {
    expect(deep.flatMap(followsSpec)).toEqual([]);
  });

  it("on the lane he is 1.5 yd from the sideline until the last 1.5 yd of depth: not the old upfield-then-cut, not the diagonal", () => {
    // Where the spec's rise (min(L, dep / 2)) leaves room, the lane is reached well before the last 2.5 yd of depth:
    // the old rule's upfield piece sat at his catch x, which is far from the lane, and its cut ran away from the end zone.
    const wide = deep.filter((c) => {
      const dep = Math.abs(c.end.y - c.start.y);
      const L = Math.abs(c.end.x - c.start.x) - LANE;
      return dep >= 8 && L >= 2 && L <= dep / 2 - 1;
    });
    expect(wide.length).toBeGreaterThanOrEqual(2);
    for (const c of wide) {
      const dir = Math.sign(c.end.y - c.start.y);
      const p = c.pts.reduce((best, q) => (Math.abs(q.y - (c.end.y - dir * 2.5)) < Math.abs(best.y - (c.end.y - dir * 2.5)) ? q : best));
      const edge = Math.min(p.x, FIELD_WIDTH - p.x);
      expect(Math.abs(edge - LANE), `${c.label}: ${edge.toFixed(2)} yd from the sideline 2.5 yd before the dead spot`).toBeLessThan(ON_LINE);
      // and his catch x was not the lane: he really ran to it.
      expect(Math.min(c.start.x, FIELD_WIDTH - c.start.x), c.label).toBeGreaterThan(LANE + 1);
    }
  });
});

describe("3. depth left <= lateral left: the same rule, flatter to the lane, half the depth kept for the sideline", () => {
  it("every such out-of-bounds completion follows S1 from the catch", () => {
    expect(shallow.flatMap(followsSpec)).toEqual([]);
  });

  it("none with 3 yd of depth and over 5 yd of lateral is the old straight line, and each ends at most 46 degrees off upfield", () => {
    const set = shallow.filter((c) => Math.abs(c.end.y - c.start.y) >= 3 && Math.abs(c.end.x - c.start.x) > 5);
    expect(set.length).toBeGreaterThanOrEqual(3);
    for (const c of set) {
      expect(Math.max(...c.pts.map((p) => toSegment(p, c.start, c.end))), `${c.label} is a straight diagonal`).toBeGreaterThan(0.5);
      expect(finalAngle(c.pts), c.label).toBeLessThanOrEqual(46);
    }
  });
});

describe("4. never backward, on the field until the sideline", () => {
  it("out-of-bounds completions, from the catch to the whistle", () => {
    expect(obCompletions.flatMap(forwardAndOnField)).toEqual([]);
  });

  it("out-of-bounds handoff runs, from the handoff to the whistle", () => {
    expect(obRuns.flatMap(forwardAndOnField)).toEqual([]);
  });
});

// Amended 2026-12-12 for ruling 4 (docs/DECISIONS.md "Two more rulings", spec m2-motion-playtest-fixes.md F2): the
// run after an in-bounds catch may stay within natural.weave.amplitudeYards max (1.0 yd, read from data) of the
// straight catch-to-dead-spot line, and may not go upfield-then-cut. The 4 yd thresholds and all else stand.
describe("5. plays that are not out of bounds are unchanged", () => {
  it("every in-bounds completion with a run after the catch stays within the weave amplitude of the straight line from the catch to the dead spot (ruling 4)", { timeout: 300_000 }, () => {
    const inb = carries((ev) => !isOob(ev) && isCompletion(ev) && (ev.play as { touchdown?: boolean }).touchdown !== true).filter((c) => dist(c.start, c.end) >= 0.5);
    expect(inb.length).toBeGreaterThan(50);
    expect(inb.flatMap(straightWithinWeave)).toEqual([]);
  });

  // OC-C1 and OC-C2 (spec "Revision 2026-11-29 (Joseph's ruling)" (b)): the sample no longer has a
  // deep-and-wide in-bounds carry (the dead spot's x is the catch x when no location is sent,
  // DECISIONS.md "Dead spot x follows the carrier"), so the test builds one, where an
  // upfield-then-cut path would show, and asserts it is the straight line. The 4 yd thresholds stay.
  it("a constructed deep-and-wide in-bounds completion: |dy| > |dx| + 4 and |dx| >= 4 on its drawn keys, and within the weave of the straight line", () => {
    // COMPLETE (shotgun vs nickel, LOS 40), caught 8 yd past the line in the left third, run in bounds to the 70.
    const p = COMPLETE.play as PlayEvent["play"] & { detail: Record<string, unknown> };
    const ev: PlayEvent = { ...COMPLETE, play: { ...p, end: { spot: 70, possession: "offense" }, detail: { ...p.detail, yards: 30, airYards: 8, passLocation: "left" } } as PlayEvent["play"], after: { ...COMPLETE.after, spot: 70 } };
    expect(isOob(ev)).toBe(false);
    const c = carryOf(ev, "constructed deep and wide in bounds");
    expect(c).not.toBeNull();
    if (c === null) return;
    const dx = Math.abs(c.end.x - c.start.x);
    const dy = Math.abs(c.end.y - c.start.y);
    expect(dy, `carry (${c.start.x.toFixed(2)}, ${c.start.y.toFixed(2)}) to (${c.end.x.toFixed(2)}, ${c.end.y.toFixed(2)})`).toBeGreaterThan(dx + 4);
    expect(dx, `carry (${c.start.x.toFixed(2)}, ${c.start.y.toFixed(2)}) to (${c.end.x.toFixed(2)}, ${c.end.y.toFixed(2)})`).toBeGreaterThanOrEqual(4);
    expect(straightWithinWeave(c)).toEqual([]);
  });

  it("deep-and-wide in-bounds completions (a pass location sent) stay within the weave of the straight line, not upfield-then-cut (ruling 4)", () => {
    // Amended 2026-11-28 by test-writer. The game sample can no longer hold a deep-and-wide
    // in-bounds completion: DECISIONS.md, "Dead spot x follows the carrier" (Joseph, 2026-11-15):
    // "When neither `runLocation` nor `passLocation` is sent and the play is in bounds, the dead
    // spot's drawn x is the carrier's x where his carry starts ... With a location sent, the old
    // third x stands." So the deep-and-wide case, where an upfield-then-cut path would show, is
    // built from the fixture with a pass location, in bounds.
    const p = COMPLETE.play as PlayEvent["play"] & { detail: Record<string, unknown> };
    const inBounds = (spot: number, airYards: number, passLocation: "left" | "right"): PlayEvent =>
      ({ ...COMPLETE, play: { ...p, end: { spot, possession: "offense" }, detail: { ...p.detail, yards: spot - 40, airYards, passLocation } } as PlayEvent["play"], after: { ...COMPLETE.after, spot } });
    const cs = [carryOf(inBounds(70, 8, "left"), "constructed in-bounds left deep"), carryOf(inBounds(75, 10, "right"), "constructed in-bounds right deep")];
    for (const c of cs) {
      expect(c).not.toBeNull();
      if (c === null) continue;
      expect(isOob(c.ev)).toBe(false);
      const lat = Math.abs(c.end.x - c.start.x);
      expect(Math.abs(c.end.y - c.start.y), c.label).toBeGreaterThan(lat + 4);
      expect(lat, c.label).toBeGreaterThanOrEqual(4);
      expect(straightWithinWeave(c)).toEqual([]);
    }
  });
});

describe("5b. the amended check can fail (ruling 4)", () => {
  const line = { start: { x: 20, y: 48 }, end: { x: 28, y: 70 } };
  const carry = (pts: Pt[]): Carry => ({ ...(line as unknown as Carry), pts, label: "synthetic" });
  const on = (f: number): Pt => ({ x: line.start.x + 8 * f, y: line.start.y + 22 * f });
  const cos = 22 / Math.hypot(8, 22);
  it("a weave at the amplitude passes, one past it fails", () => {
    const ok = [0.2, 0.4, 0.6, 0.8].map((f) => ({ ...on(f), x: on(f).x + (WEAVE_MAX / cos) * 0.9 }));
    expect(straightWithinWeave(carry(ok))).toEqual([]);
    const wide = [0.2, 0.4, 0.6, 0.8].map((f) => ({ ...on(f), x: on(f).x + (WEAVE_MAX + 0.6) / cos }));
    expect(straightWithinWeave(carry(wide)).length).toBe(4);
  });
  it("upfield-then-cut fails", () => {
    const cut: Pt[] = [{ x: 20, y: 60 }, { x: 20, y: 66 }, { x: 24, y: 68 }];
    expect(straightWithinWeave(carry(cut)).length).toBeGreaterThan(0);
  });
});

describe("6. same input, same plan", () => {
  it("building each out-of-bounds play twice gives identical keys for every mark and the ball", { timeout: 300_000 }, () => {
    for (const c of [...obCompletions, ...obRuns]) {
      const again = build(c.ev);
      expect(again.marks.map((m) => m.keys), c.label).toEqual(c.tl.marks.map((m) => m.keys));
      expect(again.ball, c.label).toEqual(c.tl.ball);
      expect(again.liveEnd, c.label).toBe(c.tl.liveEnd);
    }
  });
});

describe("constructed out-of-bounds completions (fixture shape)", () => {
  // COMPLETE: shotgun vs nickel, LOS 40, receiver H-WR2. Made out of bounds with set air yards.
  const make = (spot: number, airYards: number, passLocation: "left" | "middle" | "right", outOfBounds: boolean): PlayEvent => {
    const p = COMPLETE.play as PlayEvent["play"] & { detail: Record<string, unknown> };
    return {
      ...COMPLETE,
      play: { ...p, ...(outOfBounds ? { outOfBounds: true } : {}), end: { spot, possession: "offense" }, detail: { ...p.detail, yards: spot - 40, airYards, passLocation } } as PlayEvent["play"],
      after: { ...COMPLETE.after, spot },
    };
  };

  it("a catch 8 yards past the line in the left third going out 30 yards past the line: to the lane, up it, then out", () => {
    const c = carryOf(make(70, 8, "left", true), "constructed left deep");
    expect(c).not.toBeNull();
    if (c === null) return;
    // The catch is read from the keys (the end of the ball's flight), not the first 25 ms sample of the ball.
    expect(c.start.y).toBeCloseTo(48, 1);
    expect(c.end.x).toBeCloseTo(0, 2);
    expect(c.end.y).toBeCloseTo(70, 2);
    expect(Math.abs(c.end.y - c.start.y)).toBeGreaterThan(Math.abs(c.end.x - c.start.x));
    expect(followsSpec(c)).toEqual([]);
    expect(forwardAndOnField(c)).toEqual([]);
    // Up the lane: from the point the lane is reached to the last 1.5 yd, 1.5 yd from the sideline.
    const lane = c.pts.filter((p) => p.y > c.start.y + c.start.x + 1 && p.y < 70 - 1.5 - 1);
    expect(lane.length, `catch (${c.start.x.toFixed(2)}, ${c.start.y.toFixed(2)})`).toBeGreaterThanOrEqual(3);
    for (const p of lane) expect(Math.abs(p.x - LANE), `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBeLessThan(ON_LINE);
    expect(finalAngle(c.pts)).toBeLessThanOrEqual(46);
  });

  it("the same play to the right sideline: the lane 1.5 yd from x = field width", () => {
    const c = carryOf(make(75, 10, "right", true), "constructed right deep");
    expect(c).not.toBeNull();
    if (c === null) return;
    expect(c.end.x).toBeCloseTo(FIELD_WIDTH, 2);
    expect(c.end.y).toBeCloseTo(75, 2);
    expect(followsSpec(c)).toEqual([]);
    expect(forwardAndOnField(c)).toEqual([]);
    const lane = c.pts.filter((p) => p.y > c.start.y + (FIELD_WIDTH - c.start.x) + 1 && p.y < 75 - 1.5 - 1);
    expect(lane.length, `catch (${c.start.x.toFixed(2)}, ${c.start.y.toFixed(2)})`).toBeGreaterThanOrEqual(3);
    for (const p of lane) expect(Math.abs(FIELD_WIDTH - p.x - LANE), `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBeLessThan(ON_LINE);
    expect(finalAngle(c.pts)).toBeLessThanOrEqual(46);
  });

  it("a catch in the middle third going out 2 yards further on: no depth to run with, nearly flat to the lane, then a 1 yd step out; not the straight line", () => {
    const c = carryOf(make(50, 8, "middle", true), "constructed middle shallow");
    expect(c).not.toBeNull();
    if (c === null) return;
    expect(c.end.x === 0 || Math.abs(c.end.x - FIELD_WIDTH) < 0.05 || Math.abs(c.end.x) < 0.05).toBe(true);
    expect(Math.abs(c.end.y - c.start.y)).toBeLessThanOrEqual(Math.abs(c.end.x - c.start.x));
    expect(followsSpec(c)).toEqual([]);
    expect(forwardAndOnField(c)).toEqual([]);
    // S1 with dep 2: step out s = 1, the outward leg rises 1 yd, so at 1.5 yd from the sideline he is 1 yd short of the dead spot's y.
    const near = c.pts.filter((p) => Math.min(p.x, FIELD_WIDTH - p.x) > LANE + 3);
    expect(near.length).toBeGreaterThan(5);
    for (const p of near) expect(toSegment(p, c.start, { x: c.end.x < FIELD_WIDTH / 2 ? LANE : FIELD_WIDTH - LANE, y: 49 })).toBeLessThan(ON_LINE);
  });

  it("the deep left play without the out-of-bounds flag keeps the straight line", () => {
    const c = carryOf(make(70, 8, "left", false), "constructed left deep in bounds");
    expect(c).not.toBeNull();
    if (c === null) return;
    expect(c.end.y).toBeCloseTo(70, 2);
    // Ruling 4: an in-bounds completion's run, so it may weave within the amplitude of the line.
    expect(straightWithinWeave(c)).toEqual([]);
  });

  it("the constructed play gives the same keys when built twice", () => {
    const ev = make(70, 8, "left", true);
    expect(build(ev).marks.map((m) => m.keys)).toEqual(build(ev).marks.map((m) => m.keys));
  });
});
