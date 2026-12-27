// Live play spike, milestone 4: the measuring code (spec, Fun measures F1 to F5, Ratings and calls
// checks K1 to K8, criteria 4.1, 4.4, 4.5; idle, overlap, flip and moment as
// docs/PLAYTEST_LIVE_M3.md states them). Hand-built inputs with answers worked out from the spec.
// Whether the sim passes those measures is not tested here.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { blockBeatenCounts, FUN_IDS, funVerdicts, inspectPlay, motionGates, sdOf, shareOf, showGate, summarize, varietyGates, type FunGate, type FunPlay, type FunSummary } from "../../src/live/fun";
import { decisiveEvent, fieldYards, renderWhy, runLiveInsideRun, type Controller, type Intent, type LiveEvent, type LiveInput, type LiveRecord } from "../../src/live/index";
import {
  boxGap, boxVerdict, cellMisses, cellVerdict, classChanges, elusiveVerdict, inBand, inClass, LIGHT_PRESETS, lineVerdict, LOADED_PRESETS, meanDiff, meanOf, paired,
  RATING_IDS, signOf, speedVerdict, splitChange, swapRatings, tacklingVerdict, visibleClass, visibleVerdict, YARD_CLASSES, type BoxGap, type CellChanges, type ClassChange, type Diff,
} from "../../src/live/ratings";
import { bothReadings, exitCode, type Status, type Verdict } from "../../src/live/verdict";
import type { TeamPool } from "../../../shared/src/engine";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const why = data.why;
const REPO_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));

/** A play with nothing in it, three seconds long. */
const play = (over: Partial<FunPlay> = {}): FunPlay => ({
  yards: 3, ticks: 80, handoffTick: 10, present: [], decisive: null, lane: null, momentTicks: [], blockBeaten: 0,
  blockBeatenRepeats: 0, idle: [], overlapTicks: 0, touchTicks: 0, closeTicks: 0, flips: 0, flipsAnySpeed: 0, turns: 0, tackles: 1,
  distantTackles: 0, ...over,
});
const many = (n: number, over: Partial<FunPlay> = {}): FunPlay[] => Array.from({ length: n }, () => play(over));
/** `hit` plays with `a`, the rest of `n` with `b`. */
const mix = (hit: number, n: number, a: Partial<FunPlay>, b: Partial<FunPlay> = {}): FunPlay[] => [...many(hit, a), ...many(n - hit, b)];

const motion = (plays: FunPlay[]): FunGate[] => motionGates(summarize(plays), 50);
const variety = (plays: FunPlay[]): FunGate[] => varietyGates(summarize(plays), why);
/** The one row of a measure whose description contains `what`. */
function row(gates: FunGate[], id: FunGate["id"], what: string): FunGate {
  const found = gates.filter((g) => g.id === id && g.what.includes(what));
  expect(found, `${id} "${what}"`).toHaveLength(1);
  return found[0] as FunGate;
}

describe("F1 variety", () => {
  it("yards SD: exactly 3.0 passes, just under fails", () => {
    const sd = (a: number): FunGate => row(variety([play({ yards: -a }), play({ yards: 0 }), play({ yards: a })]), "F1", "SD");
    expect(sd(3).value).toBe(3);
    expect(sd(3).pass).toBe(true);
    expect(sd(2.99).pass).toBe(false);
  });

  it("event types: four at exactly 5% of plays pass; a type at 1 play in 21 does not count", () => {
    const types = ["cut", "bounce", "holeOpened", "blockBeaten"] as const;
    const plays = (n: number): FunPlay[] => [...types.map((t) => play({ present: [t], decisive: t })), ...many(n - 4)];
    for (const reading of ["reading 1", "reading 2"]) {
      expect(row(variety(plays(20)), "F1", reading)).toMatchObject({ value: 4, pass: true });
      expect(row(variety(plays(21)), "F1", reading)).toMatchObject({ value: 0, pass: false });
    }
  });

  it("the two readings can disagree, and the failing one is reported as failing", () => {
    const g = variety(many(20, { present: ["cut", "bounce", "holeOpened", "blockBeaten"], decisive: "cut" }));
    expect(row(g, "F1", "reading 1").pass).toBe(true);
    expect(row(g, "F1", "reading 2")).toMatchObject({ value: 1, pass: false });
  });

  it("lane: exactly 60% passes, 61% fails, plays with no lane stay out of the share", () => {
    const lanes = (a: number): FunGate => row(variety([...many(a, { lane: "aLeft" }), ...many(100 - a, { lane: "bRight" }), ...many(100)]), "F1", "top lane");
    expect(lanes(60)).toMatchObject({ value: 0.6, pass: true });
    expect(lanes(61)).toMatchObject({ value: 0.61, pass: false });
  });

  it("no plays: every row says no data and fails, the lane row too", () => {
    const g = variety([]);
    expect(g).toHaveLength(4);
    for (const r of g) expect(r, r.what).toMatchObject({ data: false, pass: false });
  });

  it("plays but no lane event: the lane row alone has no data", () => {
    const g = variety(many(10));
    expect(row(g, "F1", "top lane")).toMatchObject({ data: false, pass: false });
    expect(row(g, "F1", "SD").data).toBe(true);
  });
});

describe("F2 readable moments", () => {
  it("70% with a moment passes, 69% fails", () => {
    expect(row(motion(mix(70, 100, { momentTicks: [20] })), "F2", "with a moment").pass).toBe(true);
    expect(row(motion(mix(69, 100, { momentTicks: [20] })), "F2", "with a moment").pass).toBe(false);
  });

  it("exactly 4 moments is within the limit, 5 is over, and 5% of plays over is allowed", () => {
    const four = { momentTicks: [10, 20, 30, 40] };
    const five = { momentTicks: [10, 20, 30, 40, 50] };
    expect(row(motion(many(20, four)), "F2", "more than 4")).toMatchObject({ value: 0, pass: true });
    expect(row(motion(mix(1, 20, five, four)), "F2", "more than 4")).toMatchObject({ value: 0.05, pass: true });
    expect(row(motion(mix(2, 20, five, four)), "F2", "more than 4").pass).toBe(false);
  });

  it("mean gap: 0.3 s passes, 0.275 s fails, pooled over plays", () => {
    const gap = (a: number, b: number): FunGate[] => motion([play({ momentTicks: [10, 10 + a] }), play({ momentTicks: [10, 10 + b] })]);
    for (const what of ["on one tick", "one per tick"]) {
      expect(row(gap(5, 7), "F2", what).pass).toBe(true);
      expect(row(gap(5, 6), "F2", what).pass).toBe(false);
    }
  });

  it("two moments on one tick: the two readings split and the failing row says so", () => {
    const g = motion([play({ momentTicks: [10, 10, 20] })]);
    expect(row(g, "F2", "on one tick")).toMatchObject({ value: 0.25, pass: false });
    expect(row(g, "F2", "one per tick")).toMatchObject({ value: 0.5, pass: true });
  });

  it("no plays, or plays with no event: the moment row fails", () => {
    for (const plays of [[], many(10)]) expect(row(motion(plays), "F2", "with a moment")).toMatchObject({ value: 0, pass: false });
  });
});

describe("F3 and F4", () => {
  const stretch = (carrier: boolean, near: boolean) => ({ index: 3, position: "WR", ticks: 21, carrier, near });

  it("idle players: 1% of plays passes, 2% fails; one idle carrier or near defender fails", () => {
    expect(row(motion(mix(1, 100, { idle: [stretch(false, false)] })), "F3", "an idle player").pass).toBe(true);
    expect(row(motion(mix(2, 100, { idle: [stretch(false, false)] })), "F3", "an idle player").pass).toBe(false);
    expect(row(motion(mix(1, 1000, { idle: [stretch(true, false)] })), "F3", "idle carrier").pass).toBe(false);
    expect(row(motion(mix(1, 1000, { idle: [stretch(false, true)] })), "F3", "nearest-3").pass).toBe(false);
  });

  it("flips: 2 in a play is allowed, 3 is not, under each reading", () => {
    for (const [key, what] of [["flips", "over 2 flips, ours"], ["flipsAnySpeed", "any speed"], ["turns", "turns of 90"]] as const) {
      expect(row(motion(mix(1, 100, { [key]: 2 })), "F4", what).pass, `${key} 2`).toBe(true);
      expect(row(motion(mix(1, 100, { [key]: 3 })), "F4", what).pass, `${key} 3`).toBe(false);
    }
  });

  it("one overlap under 0.4 yd, or one distant tackle, fails; a touch is report only", () => {
    expect(row(motion(mix(1, 1000, { overlapTicks: 1 })), "F4", "playtester (under").pass).toBe(false);
    expect(row(motion(mix(1, 1000, { touchTicks: 1 })), "F4", "any two bodies")).toMatchObject({ pass: false, reportOnly: true });
    expect(row(motion(mix(1, 1000, { distantTackles: 1 })), "F4", "distant")).toMatchObject({ value: 1, pass: false });
    expect(row(motion(mix(1, 1000, { closeTicks: 1 })), "F4", "pairs under 0.4")).toMatchObject({ value: 0.001, pass: false });
    expect(row(motion(many(1000)), "F4", "pairs under 0.4")).toMatchObject({ value: 0, pass: true });
    for (const g of motion(many(10)).filter((x) => x.id === "F3" || x.id === "F4")) expect(g.pass, g.what).toBe(true);
  });
});

describe("F5 pace (50 ms ticks)", () => {
  const pace = (ticks: number, what: string): boolean => row(motion(many(21, { ticks })), "F5", what).pass;

  it("median 2.0 to 3.0 s, both ends in", () => {
    expect([39, 40, 60, 61].map((t) => pace(t, "median"))).toEqual([false, true, true, false]);
  });

  it("95th percentile under 6 s: 5.95 passes, 6.0 fails", () => {
    expect([119, 120].map((t) => pace(t, "95th"))).toEqual([true, false]);
  });

  it("none under 1.0 s: a single 0.95 s play among 100 fails, exactly 1.0 s passes", () => {
    expect(row(motion(mix(1, 100, { ticks: 20 })), "F5", "shortest")).toMatchObject({ value: 1, pass: true });
    expect(row(motion(mix(1, 100, { ticks: 19 })), "F5", "shortest").pass).toBe(false);
  });

  it("no plays: every row of F2 to F5 says no data and fails", () => {
    const g = motion([]);
    expect(new Set(g.map((r) => r.id))).toEqual(new Set(["F2", "F3", "F4", "F5"]));
    for (const r of g) {
      expect(r, r.what).toMatchObject({ data: false, pass: false });
      expect(showGate(r)).toBe("no data");
    }
  });

  it("no two moments to measure between: the gap rows have no data", () => {
    const g = motion(many(10, { momentTicks: [20] }));
    for (const what of ["on one tick", "one per tick"]) expect(row(g, "F2", what)).toMatchObject({ data: false, pass: false });
  });

  it("empty sample SD and share are 0", () => {
    expect(sdOf([])).toBe(0);
    expect(shareOf([], () => true)).toBe(0);
  });
});

describe("counting blockBeaten", () => {
  const ev = (type: LiveEvent["type"], other: string, blocker: string): LiveEvent => ({ type, tick: 1, carrier: "rb", other, blocker, progress: 0, swing: 0 });
  it("a repeat is the same defender on the same blocker again", () => {
    const events = [ev("blockBeaten", "d1", "o1"), ev("blockBeaten", "d1", "o2"), ev("blockBeaten", "d2", "o1"), ev("blockBeaten", "d1", "o1"), ev("tackle", "d1", "o1")];
    expect(blockBeatenCounts(events)).toEqual({ count: 4, repeats: 1 });
    expect(blockBeatenCounts([])).toEqual({ count: 0, repeats: 0 });
  });
});

describe("inspectPlay on a play where everyone is told to stand still", () => {
  const input = fixedInput(0, 4000);
  const still: Controller = { decide: () => ({ move: { x: 0, y: 0 }, action: null, target: null }) };
  const ids = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false }).players.map((p) => p.id);

  it("all 22 are idle, one stretch each, the carriers marked, and nothing flips or overlaps", () => {
    const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, new Map(ids.map((id) => [id, still])));
    const f = inspectPlay(r, input, Rng.fromSeed(input.seed), data);
    expect(new Set(f.idle.map((s) => s.index)).size).toBe(22);
    expect(f.idle.some((s) => s.carrier)).toBe(true);
    expect([f.flips, f.flipsAnySpeed, f.turns, f.overlapTicks, f.distantTackles]).toEqual([0, 0, 0, 0, 0]);
  });

  it("idle starts over 1.0 s: a stretch of 20 ticks is not reported, 21 is (stretches read from the record)", () => {
    const seen = new Set<number>();
    // One receiver waits `wait` ticks, then runs; the sweep walks his slow stretch past 20 ticks.
    const who = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).players.findIndex((p) => p.side === "O" && p.position === "WR");
    expect(who).toBeGreaterThanOrEqual(0);
    for (let wait = 10; wait <= 24; wait++) {
      const waits: Controller = { decide: (v) => ({ move: { x: 0, y: v.tick < wait ? 0 : -1 }, action: null, target: null }) };
      const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, new Map([[ids[who] as string, waits]]));
      const ticks = (r.record as LiveRecord).ticks;
      let length = 0;
      for (let t = 1; t < ticks.length; t++) {
        const a = (ticks[t - 1] as (typeof ticks)[number]).positions;
        const b = (ticks[t] as (typeof ticks)[number]).positions;
        if (Math.hypot((b[2 * who] as number) - (a[2 * who] as number), (b[2 * who + 1] as number) - (a[2 * who + 1] as number)) >= 0.5 * 0.05) break;
        length++;
      }
      seen.add(length);
      // His first stretch starts at the snap; a later one cannot exist while he keeps running.
      const first = inspectPlay(r, input, Rng.fromSeed(input.seed), data).idle.filter((s) => s.index === who).map((s) => s.ticks);
      if (length > 20) expect(first[0], `wait ${wait}`).toBe(length);
      else expect(first, `wait ${wait}, slow ${length} ticks`).not.toContain(length);
    }
    expect([...seen]).toEqual(expect.arrayContaining([20, 21]));
  });

  it("refuses a headless play, and a second pass from the wrong Rng state", () => {
    const headless = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false });
    expect(() => inspectPlay(headless, input, Rng.fromSeed(input.seed), data)).toThrow(/recorded/);
    const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
    expect(() => inspectPlay(r, input, Rng.fromSeed(input.seed + 1), data)).toThrow(/second pass/);
  });

  it("refuses the wrong Rng state on every play, touchdowns included, and takes the right one", () => {
    let touchdowns = 0;
    for (let k = 0; k < 150; k++) {
      const p = fixedInput(k, 4000);
      const r = runLiveInsideRun(p, Rng.fromSeed(p.seed), data);
      if (r.endState === "touchdown") touchdowns++;
      expect(() => inspectPlay(r, p, Rng.fromSeed(p.seed + 1), data), `play ${k}`).toThrow(/second pass/);
      expect(() => inspectPlay(r, p, Rng.fromSeed(p.seed), data), `play ${k}`).not.toThrow();
    }
    expect(touchdowns).toBeGreaterThan(0);
  });
});

describe("paired intervals (K1 to K8)", () => {
  it("a difference excludes 0 only when the whole interval is on one side", () => {
    // Differences 1, 1, 1, 1: no spread.
    expect(paired([0, 1, 2, 3], [1, 2, 3, 4])).toEqual({ n: 4, diff: 1, half: 0 });
    // Differences -1 and 3: mean 1, standard error 2, half-width 3.92.
    const wide = paired([1, 0], [0, 3]);
    expect(wide.diff).toBe(1);
    expect(wide.half).toBeCloseTo(3.92, 10);
    expect(signOf(wide)).toBe(0);
    expect(signOf({ n: 9, diff: 1, half: 0.99 })).toBe(1);
    expect(signOf({ n: 9, diff: -1, half: 0.99 })).toBe(-1);
    expect(signOf({ n: 9, diff: 1, half: 1 })).toBe(0);
    expect(signOf({ n: 9, diff: -1, half: 1 })).toBe(0);
    expect(signOf({ n: 9, diff: 0, half: 0 })).toBe(0);
  });

  it("no pairs or one pair never excludes 0; a NaN in either arm drops the pair", () => {
    expect(signOf(meanDiff([]))).toBe(0);
    expect(signOf(paired([], []))).toBe(0);
    expect(signOf(meanDiff([5]))).toBe(0);
    expect(paired([1, Number.NaN, 2, 3], [2, 9, Number.NaN, 4])).toEqual({ n: 2, diff: 1, half: 0 });
    expect(meanOf([1, Number.NaN, 3])).toBe(2);
    expect(meanOf([])).toBe(0);
  });
});

describe("yard classes, the band and the swaps", () => {
  it("every whole yard is in one class, at the spec's edges", () => {
    const of = (y: number): string[] => YARD_CLASSES.filter((c) => inClass(c)(y) === 1).map((c) => c.id);
    expect([-5, 0, 1, 3, 4, 9, 10, 19, 20, 60].map(of)).toEqual(
      ["stuffed", "stuffed", "1 to 3", "1 to 3", "4 to 9", "4 to 9", "10 to 19", "10 to 19", "20+", "20+"].map((x) => [x]),
    );
  });

  it("the class parts, and the between and inside split, add up to the change of the mean", () => {
    const lo = [-2, 2, 5, 12];
    const hi = [2, 8, 8, 30];
    const c = classChanges(lo, hi);
    expect(c.reduce((s, x) => s + x.adds, 0)).toBeCloseTo(12 - 4.25, 10);
    const s = splitChange(c);
    expect(s.between + s.inside).toBeCloseTo(7.75, 10);
    expect(c[0]?.change.diff).toBe(-0.25);
  });

  it("the 0.5x to 2x band includes both edges, and fails the wrong direction and an engine change of 0", () => {
    expect([0.5, 1, 2].map(inBand)).toEqual([true, true, true]);
    expect([0.4999, 2.0001, -1, 0, Infinity, Number.NaN].map(inBand)).toEqual([false, false, false, false, false, false]);
  });

  it("a swap sets the rating or skill at those positions only, adds none, and leaves the pool alone", () => {
    const pool = { players: [{ position: "OL", ratings: { strength: 50 }, skills: { runBlock: 60 } }, { position: "DL", ratings: { strength: 55 }, skills: { runStop: 65 } }] } as unknown as TeamPool;
    const before = JSON.stringify(pool);
    const out = swapRatings(pool, [{ positions: ["OL"], rating: "runBlock" }, { positions: ["OL"], rating: "strength" }, { positions: ["OL"], rating: "runStop" }], 90);
    expect(out.players[0]).toEqual({ position: "OL", ratings: { strength: 90 }, skills: { runBlock: 90 } });
    expect(out.players[1]).toEqual(pool.players[1]);
    expect(JSON.stringify(pool)).toBe(before);
  });
});

describe("K7 box gap", () => {
  // Four situations; one eight-man arm, two six-man arms that are averaged.
  const eight = [[0, 0, 5, 5]];
  const six = [[5, 5, 5, 5], [5, 0, 5, 5]];

  it("every situation once: paired eight less six", () => {
    const g = boxGap(eight, six);
    // Stuffed differences: 1, 0.5, 0, 0.
    expect(g.stuffed.diff).toBeCloseTo(0.375, 10);
    expect(g.stuffed.n).toBe(4);
    expect(g.r4to9.diff).toBeCloseTo(-0.375, 10);
    expect(g.mean.diff).toBeCloseTo(-1.875, 10);
  });

  it("by bins: pooled by the bins' weights, a bin with no weight left out", () => {
    const of = (k: number): string => (k < 2 ? "a" : "b");
    const g = boxGap(eight, six, { of, weight: new Map([["a", 3], ["b", 1]]) });
    expect(g.stuffed.diff).toBeCloseTo(0.75 * 0.75, 10);
    const only = boxGap(eight, six, { of, weight: new Map([["b", 1]]) });
    expect(only.stuffed).toMatchObject({ n: 2, diff: 0 });
  });

  it("nothing to pool never excludes 0", () => {
    for (const g of [boxGap([], []), boxGap(eight, six, { of: () => "a", weight: new Map() })]) expect(signOf(g.stuffed)).toBe(0);
  });
});

describe("verdicts and the exit code", () => {
  const v = (id: string, status: Status): Verdict => ({ id, status, text: "" });

  it("0 only for a clean pass on every expected check", () => {
    const ids = ["a", "b"];
    expect(exitCode(ids, [v("a", "pass"), v("b", "pass")])).toBe(0);
    for (const bad of ["fail", "split"] as const) expect(exitCode(ids, [v("a", "pass"), v("b", bad)]), bad).toBe(1);
    expect(exitCode(ids, [v("a", "pass")])).toBe(1);
    expect(exitCode(ids, [v("a", "pass"), v("a", "pass")])).toBe(1);
    expect(exitCode(ids, [])).toBe(1);
    expect(exitCode([], [])).toBe(1);
    expect(exitCode([], [v("a", "pass")])).toBe(1);
  });

  it("two readings: agree is pass or fail, disagree is split", () => {
    expect([bothReadings(true, true), bothReadings(false, false), bothReadings(true, false), bothReadings(false, true)]).toEqual(["pass", "fail", "split", "split"]);
  });

  /** A set of plays that clears every row of F1 to F5. */
  const good = (): FunPlay[] => {
    const types = ["cut", "bounce", "holeOpened", "blockBeaten"] as const;
    const lanes = ["aLeft", "aRight"] as const;
    return Array.from({ length: 20 }, (_, k) => play({
      yards: k % 2 === 0 ? -4 : 8, ticks: 50, present: [types[k % 4] as LiveEvent["type"]], decisive: types[k % 4] as LiveEvent["type"],
      lane: lanes[k % 2] as "aLeft", momentTicks: [10, 30],
    }));
  };
  const gates = (plays: FunPlay[]): FunGate[] => [...variety(plays), ...motion(plays)];
  const statuses = (g: FunGate[]): Record<string, Status> => Object.fromEntries(funVerdicts(g).map((x) => [x.id, x.status]));

  it("F: a clean set passes all five and exits 0", () => {
    expect(statuses(gates(good()))).toEqual({ F1: "pass", F2: "pass", F3: "pass", F4: "pass", F5: "pass" });
    expect(exitCode(FUN_IDS, funVerdicts(gates(good())))).toBe(0);
  });

  it("F: no plays fails all five; a missing measure fails as no data", () => {
    expect(statuses(gates([]))).toEqual({ F1: "fail", F2: "fail", F3: "fail", F4: "fail", F5: "fail" });
    const without = funVerdicts(gates(good()).filter((g) => g.id !== "F3"));
    expect(without.find((x) => x.id === "F3")).toMatchObject({ status: "fail", text: "no data" });
    expect(exitCode(FUN_IDS, without)).toBe(1);
  });

  // Ruling (DECISIONS, milestone 4): F1 is gated on the decisive types; types present is report only.
  const f1 = (plays: FunPlay[]) => funVerdicts(gates(plays)).find((x) => x.id === "F1");

  it("F1: four types present but not decisive fails, never split, and exits 1", () => {
    const oneDecisive = good().map((p) => ({ ...p, decisive: "cut" as const }));
    expect(row(variety(oneDecisive), "F1", "reading 1").pass).toBe(true);
    expect(f1(oneDecisive)).toMatchObject({ status: "fail" });
    expect(f1(oneDecisive)?.text).toContain("reading 2");
    expect(exitCode(FUN_IDS, funVerdicts(gates(oneDecisive)))).toBe(1);
  });

  it("F1: a failing event-present row is report only and has no say", () => {
    const onePresent = good().map((p) => ({ ...p, present: ["cut" as const] }));
    expect(row(variety(onePresent), "F1", "reading 1")).toMatchObject({ pass: false, reportOnly: true });
    expect(variety(onePresent).filter((g) => g.reportOnly !== true)).toHaveLength(3);
    expect(f1(onePresent)?.status).toBe("pass");
    expect(exitCode(FUN_IDS, funVerdicts(gates(onePresent)))).toBe(0);
  });

  it("F1: the SD row and the lane row each fail it alone", () => {
    expect(f1(good().map((p) => ({ ...p, yards: 3 })))?.status).toBe("fail");
    expect(f1(good().map((p) => ({ ...p, lane: "aLeft" as const })))?.status).toBe("fail");
  });

  it("a measure with only report-only rows is no data", () => {
    const only = gates(good()).map((g) => (g.id === "F1" ? { ...g, reportOnly: true as const } : g));
    expect(funVerdicts(only).find((x) => x.id === "F1")).toMatchObject({ status: "fail", text: "no data" });
  });

  it("F2 to F5 have no split: one failing reading is a fail", () => {
    const sameTick = good().map((p) => ({ ...p, momentTicks: [10, 10, 20] }));
    expect(statuses(gates(sameTick)).F2).toBe("fail");
    expect(statuses(gates(good().map((p) => ({ ...p, closeTicks: 1 })))).F4).toBe("fail");
    expect(statuses(gates(good().map((p) => ({ ...p, overlapTicks: 1 })))).F4).toBe("fail");
    expect(statuses(gates(good().map((p) => ({ ...p, touchTicks: 1 })))).F4).toBe("pass");
  });

  const d = (diff: number, half = 0.001): Diff => ({ n: 100, diff, half });

  it("K1 and K4: direction on both, and 0.5x to 2x of the engine", () => {
    const k1 = (mean: Diff, stuffed: Diff, engine: number): Status => lineVerdict("K1", 1, { mean, stuffed, engineMean: d(engine) }).status;
    expect(k1(d(1), d(-0.1), 1)).toBe("pass");
    expect([k1(d(1), d(-0.1), 2), k1(d(1), d(-0.1), 0.5)]).toEqual(["pass", "pass"]);
    expect([k1(d(1), d(-0.1), 2.1), k1(d(1), d(-0.1), 0.49), k1(d(1), d(-0.1), 0), k1(d(1), d(-0.1), -1)]).toEqual(["fail", "fail", "fail", "fail"]);
    expect([k1(d(1, 2), d(-0.1), 1), k1(d(1), d(-0.1, 0.2), 1), k1(d(1), d(0.1), 1), k1(d(0, Infinity), d(0, Infinity), 0)]).toEqual(["fail", "fail", "fail", "fail"]);
    expect(lineVerdict("K4", -1, { mean: d(-1), stuffed: d(0.1), engineMean: d(-1) })).toMatchObject({ id: "K4", status: "pass" });
    expect(lineVerdict("K4", -1, { mean: d(1), stuffed: d(-0.1), engineMean: d(1) }).status).toBe("fail");
  });

  it("K2, K3, K5: the named direction passes; the other, an interval with 0, or no data fails", () => {
    const none = meanDiff([]);
    expect([d(0.1), d(-0.1), d(0.1, 0.2), none].map((x) => speedVerdict(x).status)).toEqual(["pass", "fail", "fail", "fail"]);
    expect([d(-0.1), d(0.1), d(-0.1, 0.2), none].map((x) => tacklingVerdict(x).status)).toEqual(["pass", "fail", "fail", "fail"]);
    expect(elusiveVerdict(d(-0.1), d(0.2)).status).toBe("pass");
    for (const [s, b] of [[d(0.1), d(0.2)], [d(-0.1), d(-0.2)], [d(-0.1), d(0.2, 0.3)], [d(-0.1, 0.2), d(0.2)], [none, none]] as const) expect(elusiveVerdict(s, b).status).toBe("fail");
  });

  const change = (lo: number, hi: number, half = 0.001, id = "stuffed"): ClassChange => ({ id, lo, hi, change: { n: 100, diff: hi - lo, half }, yardsLo: 0, yardsHi: 0, adds: 0 });

  it("K6: visible needs an interval clear of 0 and at least the data's 2% relative change", () => {
    const min = (readJson("data/players/ratings.json") as { minRelativeEffect: number }).minRelativeEffect;
    expect(min).toBe(0.02);
    // 99 to 101 is 2 over their average of 100: exactly 2%.
    expect(visibleClass([change(99, 101)], min)).toEqual({ id: "stuffed", relative: 0.02 });
    expect(visibleClass([change(101, 99)], min)?.relative).toBe(0.02);
    expect(visibleClass([change(99.01, 100.99)], min)).toBeNull();
    expect(visibleClass([change(10, 30, 25)], min)).toBeNull();
    expect(visibleClass([change(0, 0)], min)).toBeNull();
    expect(visibleClass([change(10, 30, 25), change(99, 101, 0.001, "20+")], min)?.id).toBe("20+");
  });

  it("K6 verdict: every rating needs a visible class; no ratings is a fail", () => {
    const seen = { what: "seen", changes: [change(99, 101)] };
    const unseen = { what: "unseen", changes: [change(99.01, 100.99)] };
    expect(visibleVerdict([seen], 0.02).status).toBe("pass");
    const mixed = visibleVerdict([seen, unseen], 0.02);
    expect(mixed.status).toBe("fail");
    expect(mixed.text).toContain("for cutting: unseen");
    expect(visibleVerdict([], 0.02).status).toBe("fail");
  });

  const real = { stuffed: 0.1, r4to9: -0.1 };
  const gapOf = (stuffed: number, r4to9: number, leftWeight = 0): BoxGap => ({ stuffed: d(stuffed), r4to9: d(r4to9), mean: d(0), leftOut: { bins: 0, weight: leftWeight } });

  it("K7: pass, split and fail across the two readings, each side inside 0.5x to 2x", () => {
    const ok = gapOf(0.1, -0.1);
    const off = gapOf(0.21, -0.1);
    expect(boxVerdict(ok, ok, real).status).toBe("pass");
    expect(boxVerdict(ok, off, real).status).toBe("split");
    expect(boxVerdict(off, ok, real).status).toBe("split");
    expect(boxVerdict(off, off, real).status).toBe("fail");
    expect(boxVerdict(ok, gapOf(0.1, 0.1), real).status).toBe("split");
    const empty = boxGap([], []);
    expect(boxVerdict(empty, empty, real).status).toBe("fail");
  });

  it("K7 bins with 0 or 1 situations are left out, counted, and the rest reweighted", () => {
    // Bin a: stuffed differences 1, 1. Bin b: 0, 0. Bin c: one situation. Bin e: none.
    const eight = [[0, 0, 5, 5, 0]];
    const six = [[5, 5, 5, 5, 5]];
    const of = (k: number): string => ["a", "a", "b", "b", "c"][k] as string;
    const g = boxGap(eight, six, { of, weight: new Map([["a", 3], ["b", 1], ["c", 4], ["e", 2], ["z", 0]]) });
    expect(g.stuffed).toEqual({ n: 4, diff: 0.75, half: 0 });
    expect(g.leftOut).toEqual({ bins: 2, weight: 0.6 });
  });

  it("K7: exactly 1% of the real weight left out is judged; more fails as too small a sample", () => {
    const run = (kept: number, lost: number) => {
      const arms = boxGap([[0, 0, 0]], [[5, 5, 5]], { of: (k) => (k < 2 ? "a" : "c"), weight: new Map([["a", kept], ["c", lost]]) });
      // A good gap in both readings; only the left-out share differs.
      return boxVerdict(gapOf(0.1, -0.1), gapOf(0.1, -0.1, arms.leftOut.weight), real);
    };
    expect(run(99, 1).status).toBe("pass");
    const over = run(989, 11);
    expect(over.status).toBe("fail");
    expect(over.text).toContain("sample too small");
    expect(over.text).toContain("bins left out: 0, 1.10%");
    expect(boxVerdict(gapOf(0.1, -0.1), { ...gapOf(0.1, -0.1), leftOut: { bins: 3, weight: 0.005 } }, real).text).toContain("bins left out: 3, 0.50%");
  });

  const cells = (loaded: Diff, lightStuffed: Diff, lightLong: Diff): CellChanges => Object.fromEntries([
    ...LOADED_PRESETS.map((p) => [p, { stuffed: loaded, r4to19: d(0) }]),
    ...LIGHT_PRESETS.map((p) => [p, { stuffed: lightStuffed, r4to19: lightLong }]),
  ]);

  it("K8: every documented cell against both references", () => {
    const ok = cells(d(0.1), d(-0.1), d(0.1));
    expect(cellVerdict(ok, ok).status).toBe("pass");
    for (const bad of [cells(d(0.1, 0.2), d(-0.1), d(0.1)), cells(d(0.1), d(0.1), d(0.1)), cells(d(0.1), d(-0.1), d(-0.1))]) {
      expect(cellVerdict(ok, bad).status).toBe("split");
      expect(cellVerdict(bad, ok).status).toBe("split");
      expect(cellVerdict(bad, bad).status).toBe("fail");
    }
    expect(cellVerdict({}, {}).status).toBe("fail");
    const missing = Object.fromEntries(Object.entries(ok).filter(([p]) => p !== "prevent"));
    expect(cellMisses(missing)).toEqual(["prevent"]);
  });

  it("the rating checks exit 0 only with all eight passing", () => {
    const all = RATING_IDS.map((id) => v(id, "pass"));
    expect(RATING_IDS).toEqual(["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"]);
    expect(exitCode(RATING_IDS, all)).toBe(0);
    expect(exitCode(RATING_IDS, all.filter((x) => x.id !== "K6"))).toBe(1);
  });
});

// The detectors behind F4, on hand-placed bodies: everyone stands still unless told, and the data is
// a copy with separation off, so two bodies stay exactly where they are put.
describe("inspectPlay finds what F4 counts", () => {
  const input: LiveInput = { ...fixedInput(0, 7000), yardLine100: 50 };
  type Spot = { x: number; y: number };
  type Mutable = {
    alignments: { formations: Record<string, Record<string, Spot>> };
    fronts: { presets: Record<string, { spots: Record<string, Spot> }> };
    insideRun: { ratings: { decelMs: number }; body: { separationShare: number; turnPerTick: { cos: number; sin: number }; turnSpeedShare: number[][] }; block: { pushByLeverage: number[][]; contactYards: number; washLateral: number; startNoise: number }; tackle: { radiusYards: number } };
  };
  const still: Intent = { move: { x: 0, y: 0 }, action: null, target: null };
  const base = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false }).players;
  const id = (slot: string): string => base.find((p) => p.slot === slot)?.id as string;

  /** Everyone 3 yd apart, well away from each other; then `put` moves the ones under test. */
  function scene(put: Readonly<Record<string, Spot>>, orders: Readonly<Record<string, (tick: number) => Intent>> = {}, tune: (d: Mutable) => void = () => {}) {
    const d = JSON.parse(JSON.stringify(data)) as Mutable;
    d.insideRun.body.separationShare = 0;
    tune(d);
    const off = d.alignments.formations[input.formation] as Record<string, Spot>;
    const def = (d.fronts.presets[input.preset] as { spots: Record<string, Spot> }).spots;
    base.forEach((p, k) => {
      const spots = p.side === "O" ? off : def;
      spots[p.slot] = put[p.slot] ?? { x: -20 + 3 * (k % 11), y: p.side === "O" ? -12 : 12 };
    });
    const live = d as unknown as typeof data;
    const controllers = new Map(base.map((p) => [p.id, { decide: (view: { tick: number }) => orders[p.slot]?.(view.tick) ?? still } as Controller]));
    const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), live, controllers);
    return { r, f: inspectPlay(r, input, Rng.fromSeed(input.seed), live) };
  }
  const defender = base.filter((p) => p.side === "X").map((p) => p.slot);
  const [d1, d2] = defender as [string, string];
  const counts = (f: FunPlay) => ({ overlap: f.overlapTicks > 0, touch: f.touchTicks > 0, close: f.closeTicks > 0 });

  it("two free bodies: under 0.4 yd is close, under two radii is touching", () => {
    const apart = (gap: number) => counts(scene({ [d1]: { x: 5, y: 5 }, [d2]: { x: 5 + gap, y: 5 } }).f);
    expect(apart(0.39)).toEqual({ overlap: true, touch: true, close: true });
    expect(apart(0.41)).toEqual({ overlap: false, touch: true, close: false });
    expect(apart(0.79)).toEqual({ overlap: false, touch: true, close: false });
    expect(apart(0.81)).toEqual({ overlap: false, touch: false, close: false });
  });

  // A blocker 0.3 yd under his defender, held there: no push, straight axis.
  const pinned = (d: Mutable): void => {
    Object.assign(d.insideRun.block, { pushByLeverage: [[-100, 0], [100, 0]], contactYards: 0.3, washLateral: 0, startNoise: 0 });
  };
  const engage = (): Record<string, (tick: number) => Intent> => ({ OL3: () => ({ move: { x: 0, y: 0 }, action: "engage", target: id(d1) }) });
  const block = { OL3: { x: 0, y: 4.7 }, [d1]: { x: 0, y: 5 } };

  it("block partners 0.3 yd apart count for nothing", () => {
    const { r, f } = scene(block, engage(), pinned);
    const rec = r.record as LiveRecord;
    expect(rec.ticks.at(-2)?.contacts.some((c) => c !== 0)).toBe(true);
    expect(counts(f)).toEqual({ overlap: false, touch: false, close: false });
    // The same two bodies with no block are an overlap.
    expect(counts(scene(block, {}, pinned).f)).toEqual({ overlap: true, touch: true, close: true });
  });

  it("a free player on a blocked defender counts for the spec's readings, not the playtester's", () => {
    const { f } = scene({ ...block, [d2]: { x: 0.2, y: 5 } }, engage(), pinned);
    expect(counts(f)).toEqual({ overlap: false, touch: true, close: true });
  });

  // The quarterback runs side to side, turning in one tick; the back is out of reach, so no handoff.
  const instant = (d: Mutable): void => {
    Object.assign(d.insideRun.body, { turnPerTick: { cos: -1, sin: 0 }, turnSpeedShare: [[-1, 1], [1, 1]] });
    // Braking in one tick too, so he may turn right back on his way (step.ts, noTurningBack).
    Object.assign(d.insideRun.ratings, { decelMs: 1 });
  };
  const weave = (reversals: number, effort: number) =>
    scene({ QB1: { x: 0, y: -5 } }, { QB1: (t) => ({ move: { x: (Math.min(reversals, Math.floor(t / 20)) % 2 === 0 ? 1 : -1) * effort, y: 0 }, action: null, target: null }) }, instant).f;

  it("flips: each one-tick reversal at speed is counted", () => {
    for (const n of [0, 2, 3]) expect(weave(n, 1), `${n} reversals`).toMatchObject({ flips: n, flipsAnySpeed: n, turns: n });
  });

  it("flips: a reversal under 1 yd/s counts only at any speed", () => {
    expect(weave(3, 0.08)).toMatchObject({ flips: 0, flipsAnySpeed: 3, turns: 0 });
  });

  it("distant tackles: a tackle from 2 yd counts, one from 1 yd does not", () => {
    const from = (gap: number) => scene({ QB1: { x: 0, y: -5 }, [d1]: { x: 0, y: -5 + gap } }, { [d1]: () => ({ move: { x: 0, y: 0 }, action: "tackle", target: id("QB1") }) }, (d) => {
      d.insideRun.tackle.radiusYards = 5;
    }).f;
    expect(from(2)).toMatchObject({ tackles: 1, distantTackles: 1 });
    expect(from(1)).toMatchObject({ tackles: 1, distantTackles: 0 });
  });
});

// Which rows the command gates, read from a run of it at its smallest sample.
describe("scripts/live/fun.ts gates F1 on 2,000 seeds of case A and F2 to F5 on case E", () => {
  it("prints report only everywhere else, and its verdicts and exit code follow the gated rows", () => {
    const dir = mkdtempSync(join(tmpdir(), "fun-"));
    const json = join(dir, "out.json");
    const run = spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "scripts/live/fun.ts", "--mixed", "2000", "--json", json], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
    const out = JSON.parse(readFileSync(json, "utf8")) as Record<string, { small?: FunSummary; f1?: FunSummary; all: FunSummary }>;
    rmSync(dir, { recursive: true, force: true });
    let section = "";
    const gated: string[] = [];
    for (const l of run.stdout.split("\n")) {
      section = /^case ([A-E]):/.exec(l)?.[1] ?? section;
      const m = /^ {2}(pass|FAIL) +(F\d)/.exec(l);
      if (m !== null) gated.push(`${section} ${m[2]}`);
    }
    expect(new Set(gated)).toEqual(new Set(["A F1", "E F2", "E F3", "E F4", "E F5"]));
    expect(gated.filter((g) => g === "A F1")).toHaveLength(3);
    expect([out.A?.small?.n, out.A?.f1?.n]).toEqual([200, 2000]);
    // The gated lines carry the 2,000-seed values, not the 200-seed ones.
    const f1Rows = varietyGates(out.A?.f1 as FunSummary, why).filter((g) => g.reportOnly !== true);
    const lines = run.stdout.split("\n").filter((l) => /^ {2}(pass|FAIL) +F1 /.test(l));
    for (const [k, g] of f1Rows.entries()) expect(lines[k]).toContain(`F1 ${g.what}: ${showGate(g)} (`);
    const caseA = run.stdout.split("\ncase B:")[0] as string;
    const at200 = caseA.split(" F1 at 200 seeds\n")[1]?.split("\n").slice(0, 4) ?? [];
    expect(at200).toHaveLength(4);
    for (const l of at200) expect(l).toMatch(/^ {2}report only /);
    const rows = [...varietyGates(out.A?.f1 as FunSummary, why), ...motionGates(out.E?.all as FunSummary, data.insideRun.clock.tickMs)];
    const printed = run.stdout.split("\nverdicts")[1]?.split("\n").filter((l) => /^ {2}F\d /.test(l)) ?? [];
    expect(printed).toHaveLength(5);
    const want = funVerdicts(rows);
    for (const [k, x] of want.entries()) expect(printed[k]?.startsWith(`  ${x.id} ${x.status === "pass" ? "pass" : x.status.toUpperCase()}: `), printed[k]).toBe(true);
    for (const [k, x] of want.entries()) expect(printed[k]).toContain(x.text);
    expect(run.status).toBe(exitCode(FUN_IDS, want));
  }, 120000);
});

// Criterion 4.5. spec-m1 checks names only over 1,500 plays, and live-math the {other} throw; this
// adds 10,000 plays with each sentence rebuilt from one record event's own ids and lane, and every slot.
describe("4.5 the why line", () => {
  type Form = "gain" | "none" | "loss";
  const formOf = (y: number): Form => (y > 0 ? "gain" : y < 0 ? "loss" : "none");
  const yardsText = (y: number): string => `${Math.abs(y)} ${Math.abs(y) === 1 ? why.units.one : why.units.many}`;

  it("over 10,000 plays every sentence is one event of that play's record, with its ids and lane", () => {
    const bad: string[] = [];
    let blockers = 0;
    let lanes = 0;
    let endings = 0;
    for (let k = 0; k < 10000; k++) {
      const input = fixedInput(k, 90000);
      const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
      const events = (r.record as LiveRecord).ticks.flatMap((t) => t.events);
      const name = new Map(r.players.map((p) => [p.id, p.name]));
      const said = events.filter((e) => why.order.includes(e.type) && why.templates[e.type] !== undefined).map((e) => {
        const at = fieldYards(e.progress, input.yardLine100);
        const template = why.templates[e.type]?.[formOf(at)] as string;
        const slots: Record<string, string | undefined> = { carrier: name.get(e.carrier), other: name.get(e.other ?? ""), blocker: name.get(e.blocker ?? ""), lane: e.lane ? why.lanes[e.lane] : undefined, gain: yardsText(at) };
        return { e, template, text: template.replace(/\{(\w+)\}/g, (_, s: string) => slots[s] ?? `<no ${s}>`) };
      });
      if (said.length === 0) {
        if (r.why !== why.plain[formOf(r.yards)].replace("{gain}", yardsText(r.yards))) bad.push(`play ${k}, no event: ${r.why}`);
        continue;
      }
      let used = said.filter((s) => s.text === r.why).slice(0, 1);
      if (used.length === 0) {
        for (const a of said) {
          const b = said.find((s) => s.e !== a.e && why.tell.includes(s.e.type) && `${a.text} ${s.text}` === r.why);
          if (b !== undefined) {
            used = [a, b];
            endings++;
            break;
          }
        }
      }
      if (used.length === 0) bad.push(`play ${k}: ${r.why}`);
      blockers += used.filter((s) => s.template.includes("{blocker}")).length;
      lanes += used.filter((s) => s.template.includes("{lane}")).length;
      if (bad.length > 10) break;
    }
    expect(bad).toEqual([]);
    expect(Math.min(blockers, lanes, endings)).toBeGreaterThan(0);
  }, 120000);

  const names = new Map([["rb", "Rex"], ["d", "Dee"], ["o", "Ox"]]);
  // tickCap has a line only for a runner whose progress stopped, never for the cap itself.
  const full = (type: LiveEvent["type"], progress: number): LiveEvent => ({ type, tick: 1, carrier: "rb", other: "d", blocker: "o", lane: "aLeft", progress, swing: 1, ...(type === "tickCap" ? { stopped: true } : {}) });

  it("every slot of every template and form throws when its field is missing or names nobody", () => {
    const fields = { carrier: "carrier", other: "other", blocker: "blocker", lane: "lane" } as const;
    let checked = 0;
    for (const type of why.order) {
      for (const [form, progress] of [["gain", 3], ["none", 0], ["loss", -2]] as const) {
        const template = why.templates[type]?.[form];
        if (template === undefined) continue;
        // A beaten block counts only for the man who made the stop (Joseph, 2026-12-25), so his tackle
        // follows it, at the same spot.
        const play = (e: LiveEvent): LiveEvent[] => (type === "blockBeaten" ? [{ ...e, swing: 0 }, { ...full("tackle", progress), other: e.other, swing: 0 }] : [e]);
        // The template under test is the one the line opens with.
        expect(decisiveEvent(why, play(full(type, progress)))?.type, `${type} ${form}`).toBe(type);
        expect(() => renderWhy(why, play(full(type, progress)), progress, names)).not.toThrow();
        for (const [slot, field] of Object.entries(fields)) {
          if (!template.includes(`{${slot}}`)) continue;
          for (const value of field === "lane" ? [null, undefined] : [null, "nobody"]) {
            const broken = { ...full(type, progress), [field]: value } as unknown as LiveEvent;
            expect(() => renderWhy(why, play(broken), progress, names), `${type} ${form} {${slot}} ${String(value)}`).toThrow(/badWhy/);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("an unknown slot, in a template or in the plain line, throws", () => {
    const form = { gain: "{nobody} did it.", none: "{nobody}.", loss: "{nobody}." };
    expect(() => renderWhy({ ...why, templates: { ...why.templates, tackle: form } }, [full("tackle", 3)], 3, names)).toThrow(/badWhy/);
    expect(() => renderWhy({ ...why, plain: form }, [], 3, names)).toThrow(/badWhy/);
  });
});
