// Spec tests for docs/specs/m2-sideline-run.md (acceptance criteria SR1 to SR13, the unit cases of
// S1 and S6, and the two regressions the builder flagged in the review of 2026-11-25), written by
// test-writer from the spec, not the code. Designed, display only.
//
// Everything about a play is read off the drawn keys (sideline-run.checks.ts): seeds 71 to 82,
// `playGame(seed, seed % 2 ? "away" : "home", seed)`, drawn with no ratings and with the app's.
//
// Where a criterion says "no more than today" the reference is sideline-run.base.json, captured
// from the tree before the build (its meta block says how; sideline-run.capture.ts). The spec's
// own counts ("62 of 118") came from the author's probe, whose definitions this file cannot see, so
// every comparison with the base here is the same measure on both trees, and the spec's literals
// are printed beside it.
//
// SR12 (timeline() under 20 ms) is a wall-clock measure: test/game/sideline-run.heavy.test.ts.
// Not here: the heavy sweep (R-C7 and R-C22 over 1,000 games) and PR-C1's 37 digests, red on purpose
// until Joseph recaptures pr-baseline.json.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chooseCatch, sidelinePath, type CatchOpts, type SidelineOpts } from "../src/ui/sideline";
import type { PlayEvent } from "../src/engine/types";
import { at, FIELD_WIDTH, type Key, type Pt } from "../src/ui/timeline";
import { ALL_FIXTURES, RUN_OUT_OF_BOUNDS } from "./fixtures";
import { build, peakInputs, peakShare, tableRatings, type Ratings } from "./player-reactions.checks";
import {
  buildV,
  carryOf,
  digestOf,
  edgeOf,
  finalAngle,
  firstOverlapY,
  games,
  handoffMeasure,
  isOob,
  maxTurn,
  oobCarries,
  peakShareBetween,
  POS_STEP,
  positionsTo,
  readOf,
  ringMin,
  shoved,
  sidelineShare,
  specPath,
  toSegment,
  VARIANTS,
  dist,
  type BaseFile,
  type Carry,
  type OobPlay,
} from "./sideline-run.checks";
import { simGame } from "./sim-games";

const SLOW = { timeout: 900_000 };
const root = join(import.meta.dirname, "../../..");
const BASE = JSON.parse(readFileSync(join(import.meta.dirname, "sideline-run.base.json"), "utf8")) as BaseFile;
const motionRaw = JSON.parse(readFileSync(join(root, "data/ui/motion.json"), "utf8")) as { sidelineMarginYards: number; continuePace: number; fillet: { roundRadius: number; sharpRadius: number; sharpDeg: number } };

/** Fails with the first lines of what is wrong, and how many. */
const none = (what: string, bad: readonly string[]): void => {
  expect(bad.slice(0, 12), `${bad.length} ${what}`).toEqual([]);
};
const f2 = (n: number): string => n.toFixed(2);
const info = (s: string): void => console.info(`[sideline-run] ${s}`);

const O: SidelineOpts = { laneYards: 1.5, bevelDeg: 60, bevelYards: 2 };

describe("the data the spec says it reads: no new key", () => {
  it("lane 1.5 (sidelineMarginYards), bevel reach 2.0 (fillet.roundRadius), bevel trigger 60 (fillet.sharpDeg), catch pace 0.75 (continuePace), turn past a read 0.6 (fillet.sharpRadius)", () => {
    expect(motionRaw.sidelineMarginYards).toBe(1.5);
    expect(motionRaw.fillet.roundRadius).toBe(2.0);
    expect(motionRaw.fillet.sharpDeg).toBe(60);
    expect(motionRaw.continuePace).toBe(0.75);
    expect(motionRaw.fillet.sharpRadius).toBe(0.6);
  });
});

// ================================================================ the sample

describe("the sample has the cases the spec names (seeds 71 to 82)", () => {
  for (const v of VARIANTS) {
    it(`${v}: 118 out-of-bounds carries, 76 of them completions, and they are the ones sideline-run.base.json was captured from`, SLOW, () => {
      const all = oobCarries(v);
      const by = (c: string): number => all.filter((o) => o.carry.cls === c).length;
      info(`${v}: ${all.length} OOB carries: ${by("completion")} completions, ${by("run")} handoff runs, ${by("qb")} QB carries`);
      expect(all.length).toBe(118);
      expect(by("completion")).toBe(76);
      // 30 runs and 12 scrambles by the spec's count: a QB's own run counts with the runs there.
      expect(by("run") + by("qb")).toBe(42);
      expect(all.map((o) => o.id).sort()).toEqual(Object.keys(BASE.records[v]).sort());
    });
  }
});

// ================================================================ SR1

describe("SR1: the holder's mark at the whistle is on the sideline at the dead spot", () => {
  for (const v of VARIANTS) {
    it(`${v}: x = 0 or 53.3 and y = end.spot, each within 0.05 yd, on every out-of-bounds carry`, SLOW, () => {
      const bad = oobCarries(v)
        .filter(({ carry: c }) => !(Math.abs(c.end.x) < 0.05 || Math.abs(c.end.x - FIELD_WIDTH) < 0.05) || Math.abs(c.end.y - c.dead) > 0.05)
        .map(({ carry: c }) => `${c.label}: ends (${f2(c.end.x)}, ${f2(c.end.y)})`);
      none("carries do not end on the sideline at the dead spot", bad);
    });
  }
});

// ================================================================ SR2

describe("SR2: runs and scrambles with 3 yd or more past the line run at least 95% of it within 2.5 yd of a sideline", () => {
  for (const v of VARIANTS) {
    it(`${v}: on every play`, SLOW, () => {
      const set = oobCarries(v).filter(({ carry: c }) => c.cls !== "completion" && c.dead - c.los >= 3);
      expect(set.length, "the sample has them").toBeGreaterThanOrEqual(15);
      const bad: string[] = [];
      let worst = 1;
      for (const { carry: c } of set) {
        const s = sidelineShare(c.pts, c.los, c.dead);
        worst = Math.min(worst, s.within / s.total);
        if (s.within / s.total < 0.95) bad.push(`${c.label}: ${(100 * s.within / s.total).toFixed(0)}% of ${f2(s.total)} yd past the line`);
      }
      info(`SR2 ${v}: ${set.length} carries, lowest share ${(100 * worst).toFixed(0)}% (spec prototype: 100%)`);
      none("runs and scrambles under 95%", bad);
    });
  }
});

// ================================================================ SR3

describe("SR3: completions with 5 yd or more of depth after the catch", () => {
  for (const v of VARIANTS) {
    it(`${v}: at least 45% of the depth past the line within 2.5 yd of a sideline on every play caught past the line, and 60% pooled`, SLOW, () => {
      const set = oobCarries(v).filter(({ carry: c }) => c.cls === "completion" && c.dead - c.start.y >= 5);
      expect(set.length, "the sample has them").toBeGreaterThanOrEqual(15);
      const bad: string[] = [];
      let within = 0;
      let total = 0;
      let worst = 1;
      for (const { carry: c } of set) {
        const s = sidelineShare(c.pts, Math.max(c.los, c.start.y), c.dead);
        within += s.within;
        total += s.total;
        if (c.start.y >= c.los) {
          worst = Math.min(worst, s.within / s.total);
          if (s.within / s.total < 0.45) bad.push(`${c.label}: ${(100 * s.within / s.total).toFixed(0)}% of ${f2(s.total)} yd`);
        }
      }
      info(`SR3 ${v}: ${set.length} completions, lowest share past the line ${(100 * worst).toFixed(0)}%, pooled ${(100 * within / total).toFixed(0)}% (spec prototype: 46%, 66%)`);
      none("completions under 45% on their own", bad);
      expect(within / total, "pooled share").toBeGreaterThanOrEqual(0.6);
    });
  }
});

// ================================================================ SR4

describe("SR4: no out-of-bounds carry with 3 yd or more of depth is a straight diagonal", () => {
  for (const v of VARIANTS) {
    it(`${v}: lateral over 5 yd and never more than 0.5 yd off the chord from the start of the carry to the dead spot`, SLOW, () => {
      const set = oobCarries(v).filter(({ carry: c }) => Math.abs(c.dead - c.start.y) >= 3 && Math.abs(c.end.x - c.start.x) > 5);
      expect(set.length, "the sample has wide ones").toBeGreaterThanOrEqual(30);
      const bad = set.filter(({ carry: c }) => Math.max(...c.pts.map((p) => toSegment(p, c.start, c.end))) <= 0.5).map(({ carry: c }) => `${c.label}: a straight diagonal from (${f2(c.start.x)}, ${f2(c.start.y)}) to (${f2(c.end.x)}, ${f2(c.end.y)})`);
      info(`SR4 ${v}: ${set.length} wide carries with depth, ${bad.length} straight (spec prototype: 0)`);
      none("straight diagonals", bad);
    });
  }
});

// ================================================================ SR5

describe("SR5: the last 1.5 yd and the first overlap of the sideline", () => {
  for (const v of VARIANTS) {
    const set = (): OobPlay[] => oobCarries(v).filter(({ carry: c }) => (c.cls === "completion" ? c.dead - c.start.y >= 3 : c.dead - c.los >= 3));
    it(`${v}: completions with depth 3 or more, and runs and scrambles with 3 yd or more past the line, end at most 46 degrees off upfield`, SLOW, () => {
      expect(set().length).toBeGreaterThanOrEqual(40);
      let worst = 0;
      const bad: string[] = [];
      for (const { carry: c } of set()) {
        const a = finalAngle(c.pts);
        worst = Math.max(worst, a);
        if (a > 46) bad.push(`${c.label}: the last 1.5 yd are ${a.toFixed(1)} degrees off upfield`);
      }
      info(`SR5 ${v}: largest angle of the last 1.5 yd ${worst.toFixed(1)} degrees (spec prototype 46 max, today 84)`);
      none("carries steeper than 46 degrees at the end", bad);
    });
    it(`${v}: his mark first overlaps the sideline (edge under 0.76 yd) in the last 1 yd of depth`, SLOW, () => {
      let worst = 0;
      const bad: string[] = [];
      for (const { carry: c } of set()) {
        const y = firstOverlapY(c.pts);
        if (y === null) {
          bad.push(`${c.label}: never overlaps`);
          continue;
        }
        worst = Math.max(worst, c.dead - y);
        if (c.dead - y > 1 + 1e-6) bad.push(`${c.label}: first overlaps ${f2(c.dead - y)} yd before the dead spot`);
      }
      info(`SR5 ${v}: earliest overlap ${f2(worst)} yd before the dead spot (spec prototype 0.8 max)`);
      none("carries that touch the sideline early", bad);
    });
  }
});

// ================================================================ SR6

describe("SR6: he never moves backward past 0.15 yd after the catch or the handoff", () => {
  for (const v of VARIANTS) {
    it(`${v}: completions from the catch and handoff runs from the handoff, unless the dead spot is behind where he started`, SLOW, () => {
      const set = oobCarries(v).filter(({ carry: c }) => c.cls !== "qb");
      const bad: string[] = [];
      let worst = 0;
      let skipped = 0;
      for (const { carry: c } of set) {
        if (c.dead < c.start.y) {
          skipped++;
          continue;
        }
        let top = c.start.y;
        for (const p of c.pts) {
          top = Math.max(top, p.y);
          const back = top - p.y;
          worst = Math.max(worst, back);
          if (back > 0.15 + 1e-9) {
            bad.push(`${c.label}: ${f2(back)} yd back from his furthest y ${f2(top)} (at y ${f2(p.y)})`);
            break;
          }
        }
      }
      info(`SR6 ${v}: ${set.length - skipped} carries read, ${skipped} with the dead spot behind the start, most backward ${f2(worst)} yd`);
      none("carries that back up", bad);
    });
  }
});

// ================================================================ SR7

describe("SR7: carry peaks no more than today, targets over 1.15 x top before the catch at most 8 of 76", () => {
  for (const v of VARIANTS) {
    it(`${v}: carriers over 1.15 x top from 300 ms after the carry starts: no more plays than the base tree draws`, SLOW, () => {
      const now = oobCarries(v).filter(({ carry: c }) => peakShareBetween(c.tl, c.mark, c.t0 + 300, c.tl.liveEnd) > 1.15);
      const before = Object.values(BASE.records[v]).filter((r) => r.carrierPeak > 1.15).length;
      info(`SR7 ${v}: carriers over 1.15 x top ${now.length} now, ${before} on the base tree by this measure (spec: 8 of 118, 13 with ratings)`);
      expect(now.length, now.map(({ carry: c }) => `${c.label}: ${peakShareBetween(c.tl, c.mark, c.t0 + 300, c.tl.liveEnd).toFixed(2)} x top`).slice(0, 12).join("; ")).toBeLessThanOrEqual(before);
    });
    it(`${v}: targets over 1.15 x top before the catch: at most 8 of the out-of-bounds completions`, SLOW, () => {
      const set = oobCarries(v).filter(({ carry: c }) => c.cls === "completion");
      const over = set.filter(({ carry: c }) => peakShareBetween(c.tl, c.mark, c.tl.snapAt, c.t0) > 1.15);
      info(`SR7 ${v}: targets over 1.15 x top ${over.length} of ${set.length} (spec prototype 4, 8 with ratings)`);
      expect(over.length, over.map(({ carry: c }) => `${c.label}: ${peakShareBetween(c.tl, c.mark, c.tl.snapAt, c.t0).toFixed(2)}`).slice(0, 12).join("; ")).toBeLessThanOrEqual(8);
    });
  }
});

// ================================================================ SR8

describe("SR8: the 2.5 yd ring around a held ball", () => {
  // Decided by the lead for this build (2026-12-05): the base already fails "no defender closer than
  // 2.45 yd" on about 19 carries since the 2026-11-28 eased ring, so it is held to the base: no
  // out-of-bounds play may drop more than 0.05 yd below min(2.45, what the base draws on that play).
  for (const v of VARIANTS) {
    it(`${v}: no play closer than min(2.45, base) - 0.05 yd`, SLOW, () => {
      const bad: string[] = [];
      let under = 0;
      let underBase = 0;
      let worst = Infinity;
      for (const { id, carry: c } of oobCarries(v)) {
        const now = ringMin(c.tl);
        const was = (BASE.records[v][id] as { ringMin: number }).ringMin;
        if (now < 2.45) under++;
        if (was < 2.45) underBase++;
        worst = Math.min(worst, now);
        const bar = Math.min(2.45, was) - 0.05;
        if (now < bar - 1e-9) bad.push(`${c.label}: ${now.toFixed(2)} yd, the base draws ${was.toFixed(2)} (bar ${bar.toFixed(2)})`);
      }
      info(`SR8 ${v}: ${under} carries under 2.45 yd now (${underBase} on the base), closest ${worst.toFixed(2)} yd; ${bad.length} fail the base-relative bar`);
      none("plays closer than the base's own floor", bad);
    });
  }
});

// ================================================================ SR9

describe("SR9: defenders shoved over their top after the ball starts", () => {
  for (const v of VARIANTS) {
    it(`${v}: no more plays with a defender over 1.5 x his top than the base, and no more over 10 x`, SLOW, () => {
      let over15 = 0;
      let over10 = 0;
      const lines10: string[] = [];
      for (const { carry: c } of oobCarries(v)) {
        if (shoved(c.tl, 1.5) > 0) over15++;
        if (shoved(c.tl, 10) > 0) {
          over10++;
          lines10.push(c.label);
        }
      }
      const r = Object.values(BASE.records[v]);
      const was15 = r.filter((x) => x.over15 > 0).length;
      const was10 = r.filter((x) => x.over10x > 0).length;
      info(`SR9 ${v}: plays with a defender over 1.5 x top ${over15} now, ${was15} on the base by this measure (spec: 62, 51 with ratings); over 10 x ${over10} now, ${was10} on the base`);
      expect(over15, `plays over 1.5 x: ${over15} now, ${was15} before`).toBeLessThanOrEqual(was15);
      expect(over10, `plays over 10 x: ${lines10.slice(0, 12).join("; ")}`).toBeLessThanOrEqual(was10);
    });
  }
});

// ================================================================ SR10

describe("SR10: plays that are not out-of-bounds carries draw identical keys, ball and liveEnd", () => {
  for (const v of VARIANTS) {
    it(`${v}: every play of seeds 71 to 82 that is not out of bounds (and every other play that is not a carry, S7 and S8)`, SLOW, () => {
      const carryIds = new Set(oobCarries(v).map((o) => o.id));
      const bad: string[] = [];
      let n = 0;
      let nonCarry = 0;
      for (const game of games())
        game.events.forEach((ev, i) => {
          const id = `${game.seed}|${i}`;
          if (carryIds.has(id)) return;
          n++;
          if (isOob(ev)) nonCarry++;
          const was = BASE.digests[v][id];
          const now = digestOf(buildV(ev, game, v));
          if (was !== now) bad.push(`seed ${game.seed} play ${i} ${ev.play.kind} ${ev.offense.call}${isOob(ev) ? " (out of bounds, not a carry)" : ""}: ${was ?? "not in the base"} -> ${now}`);
        });
      info(`SR10 ${v}: ${n} plays compared (${nonCarry} out of bounds but not carries), ${bad.length} differ`);
      expect(n).toBeGreaterThan(2000);
      none("plays whose drawing changed", bad);
    });
    it(`${v}: every fixture that is not out of bounds`, () => {
      const bad: string[] = [];
      for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
        if (isOob(ev)) continue;
        const was = BASE.fixtures[v][name];
        const now = digestOf(build(ev, v === "ratings" ? tableRatings(ev) : undefined));
        if (was !== now) bad.push(`${name}: ${was ?? "not in the base"} -> ${now}`);
      }
      expect(Object.keys(BASE.fixtures[v]).length).toBeGreaterThan(10);
      none("fixtures whose drawing changed", bad);
    });
  }
});

// ================================================================ SR11

describe("SR11: the same input gives the same keys, and nothing before the read moves", () => {
  for (const v of VARIANTS) {
    it(`${v}: building each out-of-bounds play twice gives identical keys, ball and liveEnd`, SLOW, () => {
      const bad: string[] = [];
      for (const { carry: c, ev, game } of oobCarries(v)) {
        const again = buildV(ev, game, v);
        if (digestOf(again) !== digestOf(c.tl)) bad.push(c.label);
      }
      none("plays drawn differently the second time", bad);
    });
  }
  it("no mark's position before the read differs from the base by more than 0.1 yd (runs), 0.3 (QB carries), 0.01 up to the earlier throw (completions)", SLOW, () => {
    const TOL = { run: 0.1, qb: 0.3, completion: 0.01 } as const;
    const worst = { run: 0, qb: 0, completion: 0 };
    const bad: string[] = [];
    for (const { id, carry: c } of oobCarries("noRatings")) {
      const was = BASE.positions[id];
      if (was === undefined) {
        bad.push(`${c.label}: not in the base`);
        continue;
      }
      const until = Math.min(was.until, readOf(c));
      const nowPos = positionsTo(c.tl, until);
      let w = 0;
      let who = "";
      for (const [pid, row] of Object.entries(was.pos)) {
        const now = nowPos[pid];
        if (now === undefined) {
          bad.push(`${c.label}: mark ${pid} is gone`);
          continue;
        }
        const n = Math.min(row.length, now.length) / 2;
        for (let k = 0; k < n; k++) {
          const d = Math.hypot(((row[2 * k] as number) - (now[2 * k] as number)) / 1000, ((row[2 * k + 1] as number) - (now[2 * k + 1] as number)) / 1000);
          if (d > w) {
            w = d;
            who = `${pid} at +${k * POS_STEP} ms`;
          }
        }
      }
      worst[c.cls] = Math.max(worst[c.cls], w);
      if (w > TOL[c.cls] + 5e-4) bad.push(`${c.label}: ${f2(w)} yd (${who}), the bar is ${TOL[c.cls]}`);
    }
    info(`SR11: largest move before the read: runs ${worst.run.toFixed(3)}, QB carries ${worst.qb.toFixed(3)}, completions ${worst.completion.toFixed(3)} yd (spec: 0.04 / 0.24 / 0.002)`);
    none("plays that moved a mark before the read", bad);
  });
});

// ================================================================ SR13

describe("SR13: sidelinePath and chooseCatch are pure", () => {
  it("sideline.ts imports only from ./motion, and has no Rng, clock or DOM", () => {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/sideline.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const i of imports) expect(i).toBe("./motion");
    expect(src).not.toMatch(/Math\.random|document\.|window\.|performance\.|Date\.|\bRng\b/);
  });
  it("the same arguments give the same points, and the arguments are not changed", () => {
    const a = Object.freeze({ x: 30, y: 50 });
    const b = Object.freeze({ x: 0, y: 62 });
    const o = Object.freeze({ ...O, laneBy: 51 });
    const first = sidelinePath(a, b, o);
    const second = sidelinePath(a, b, o);
    expect(second).toEqual(first);
    expect(a).toEqual({ x: 30, y: 50 });
    expect(b).toEqual({ x: 0, y: 62 });
  });
});

// ================================================================ S1: sidelinePath

describe("S1 sidelinePath: the points after a to the dead spot b on a sideline", () => {
  const near = (got: readonly Pt[], want: readonly (readonly [number, number])[], digits = 3): void => {
    expect(got.length, JSON.stringify(got)).toBe(want.length);
    want.forEach(([x, y], k) => {
      expect((got[k] as Pt).x, `point ${k} x of ${JSON.stringify(got)}`).toBeCloseTo(x, digits);
      expect((got[k] as Pt).y, `point ${k} y of ${JSON.stringify(got)}`).toBeCloseTo(y, digits);
    });
  };
  const mirror = (p: Pt): Pt => ({ x: FIELD_WIDTH - p.x, y: p.y });

  it("dep 0: the straight line", () => {
    const p = sidelinePath({ x: 20, y: 50 }, { x: 0, y: 50 }, O);
    expect(p[p.length - 1]).toEqual({ x: 0, y: 50 });
    for (const q of p) expect(toSegment(q, { x: 20, y: 50 }, { x: 0, y: 50 })).toBeLessThan(1e-9);
  });
  it("lat 0: the straight line (a catch already on the dead spot's x line is a straight run up)", () => {
    const p = sidelinePath({ x: 0, y: 50 }, { x: 0, y: 60 }, O);
    expect(p[p.length - 1]).toEqual({ x: 0, y: 60 });
    for (const q of p) expect(toSegment(q, { x: 0, y: 50 }, { x: 0, y: 60 })).toBeLessThan(1e-9);
  });
  it("lat under the lane: the lane is as wide as the lateral, he runs straight up his x, then steps out", () => {
    // lane = min(1.5, 1) = 1, L = 0; s = min(1, 10 / 2) = 1: up x = 1 to y 59, then to (0, 60).
    near(sidelinePath({ x: 1, y: 50 }, { x: 0, y: 60 }, O), [[1, 59], [0, 60]]);
  });
  it("dep 2: step out s = 1, the outward leg rises only 1 yd, so half the depth is kept for the sideline", () => {
    // lane 1.5, L = 8.5; s = min(1.5, 1) = 1: (1.5, 51); rise = min(8.5, 1, 1) = 1: the turn point is the same point.
    near(sidelinePath({ x: 10, y: 50 }, { x: 0, y: 52 }, O), [[1.5, 51], [0, 52]]);
  });
  it("the left sideline, wide, dep 12: 45 degrees off upfield at most on the outward leg, and a corner over 60 degrees is cut in two (2 yd each way)", () => {
    // a (13.3, 50), b (0, 62): lane 1.5, L 11.8, s 1.5, rise min(11.8, 6, 10.5) = 6: the turn point (1.5, 56), the step-out
    // point (1.5, 60.5). The corner at (1.5, 56) turns 62.7 degrees, over 60: cut at min(2, 13.24 / 2, 4.5 / 2) = 2 yd each way.
    const p = sidelinePath({ x: 13.3, y: 50 }, { x: 0, y: 62 }, O);
    near(p, [[3.2828, 55.0934], [1.5, 58], [1.5, 60.5], [0, 62]], 3);
    expect(maxTurn([{ x: 13.3, y: 50 }, ...p])).toBeLessThanOrEqual(60 + 1e-9);
  });
  it("the right sideline is the left one mirrored", () => {
    const left = sidelinePath({ x: 13.3, y: 50 }, { x: 0, y: 62 }, O);
    const right = sidelinePath({ x: FIELD_WIDTH - 13.3, y: 50 }, { x: FIELD_WIDTH, y: 62 }, O);
    expect(right.length).toBe(left.length);
    left.forEach((p, k) => {
      expect((right[k] as Pt).x).toBeCloseTo(mirror(p).x, 9);
      expect((right[k] as Pt).y).toBeCloseTo(p.y, 9);
    });
  });
  it("dir -1 (the dead spot behind the start, no laneBy): the same shape going down the field", () => {
    // a (10, 60), b (0, 48): dep 12, lat 10, lane 1.5, L 8.5, s 1.5, rise min(8.5, 6, 10.5) = 6: turn (1.5, 54), step out (1.5, 49.5).
    near(sidelinePath({ x: 10, y: 60 }, { x: 0, y: 48 }, O), [[1.5, 54], [1.5, 49.5], [0, 48]]);
    // and it is the y-reflection of the same trip upfield.
    const up = sidelinePath({ x: 10, y: -60 }, { x: 0, y: -48 }, O);
    const down = sidelinePath({ x: 10, y: 60 }, { x: 0, y: 48 }, O);
    down.forEach((p, k) => {
      expect(p.x).toBeCloseTo((up[k] as Pt).x, 9);
      expect(p.y).toBeCloseTo(-(up[k] as Pt).y, 9);
    });
  });
  it("laneBy: level first until `rise` yards short of the lane, then 45 degrees to the lane, then up", () => {
    // rise = min(12 / 2, max(0, 51 - 50)) = 1; L = 28.5 > 1: level to x = 1.5 + 1, y 50; 45 degrees to (1.5, 51); step out s = 1.5.
    near(sidelinePath({ x: 30, y: 50 }, { x: 0, y: 62 }, { ...O, laneBy: 51 }), [[2.5, 50], [1.5, 51], [1.5, 60.5], [0, 62]]);
  });
  it("laneBy at or behind his y: level all the way to the lane, and the 90 degree corner there is cut (2 yd each way)", () => {
    near(sidelinePath({ x: 30, y: 50 }, { x: 0, y: 62 }, { ...O, laneBy: 50 }), [[3.5, 50], [1.5, 52], [1.5, 60.5], [0, 62]]);
  });
  it("laneBy: the rise is at most half the depth", () => {
    near(sidelinePath({ x: 30, y: 50 }, { x: 0, y: 54 }, { ...O, laneBy: 60 }), [[3.5, 50], [1.5, 52], [1.5, 52.5], [0, 54]]);
  });
  it("laneBy with the dead spot behind him (a loss on a run): the straight line", () => {
    const p = sidelinePath({ x: 30, y: 50 }, { x: 0, y: 47 }, { ...O, laneBy: 51 });
    expect(p).toEqual([{ x: 0, y: 47 }]);
  });

  /** A fixed spread of trips: the invariants of the rule on each. */
  const trips: { a: Pt; b: Pt; laneBy?: number }[] = [];
  for (const ax of [0.5, 2, 4, 9, 13.3, 20, 26.65, 33, 44, 51])
    for (const dy of [0.5, 1.5, 2, 3, 5, 8, 12, 25])
      for (const sd of [0, FIELD_WIDTH]) {
        trips.push({ a: { x: ax, y: 40 }, b: { x: sd, y: 40 + dy } });
        trips.push({ a: { x: ax, y: 40 }, b: { x: sd, y: 40 + dy }, laneBy: 41 });
        trips.push({ a: { x: ax, y: 80 }, b: { x: sd, y: 80 - dy } });
      }
  it("every trip: ends at the dead spot, stays on the field, never turns back in y, and no corner is a plant (over 60 degrees)", () => {
    const bad: string[] = [];
    for (const { a, b, laneBy } of trips) {
      const p = sidelinePath(a, b, laneBy === undefined ? O : { ...O, laneBy });
      const tag = `${JSON.stringify(a)} -> ${JSON.stringify(b)} laneBy ${laneBy ?? "-"}`;
      const last = p[p.length - 1] as Pt;
      if (Math.abs(last.x - b.x) > 1e-9 || Math.abs(last.y - b.y) > 1e-9) bad.push(`${tag}: ends ${JSON.stringify(last)}`);
      const dir = Math.sign(b.y - a.y);
      let prev = a;
      for (const q of p) {
        if (q.x < -1e-9 || q.x > FIELD_WIDTH + 1e-9) bad.push(`${tag}: off the field at ${JSON.stringify(q)}`);
        if (dir * (q.y - prev.y) < -1e-9) bad.push(`${tag}: backward to ${JSON.stringify(q)}`);
        prev = q;
      }
      // A corner at 90 degrees where the lane's sharpest legal trip has one is cut; the bevel leaves none over 60.
      const turn = maxTurn([a, ...p]);
      if (turn > 60 + 1e-6 && Math.abs(b.y - a.y) > 1e-6 && Math.abs(b.x - a.x) > 1e-6) bad.push(`${tag}: a corner of ${turn.toFixed(1)} degrees`);
    }
    none("trips that break the rule", bad);
  });
  it("every trip with 3 yd of depth and the lateral to run: he is no closer than the lane to the sideline until the last 1.5 yd of depth", () => {
    const bad: string[] = [];
    for (const { a, b, laneBy } of trips) {
      const dep = Math.abs(b.y - a.y);
      const lat = Math.abs(b.x - a.x);
      if (dep < 3 || lat < 1.5 || (laneBy !== undefined && b.y < a.y)) continue;
      const dir = Math.sign(b.y - a.y);
      const p = sidelinePath(a, b, laneBy === undefined ? O : { ...O, laneBy });
      for (const q of p.slice(0, -1))
        if (edgeOf(q) < 1.5 - 1e-6 && dir * (b.y - q.y) > 1.5 + 1e-6) bad.push(`${JSON.stringify(a)} -> ${JSON.stringify(b)}: ${JSON.stringify(q)} is inside the lane ${f2(dir * (b.y - q.y))} yd before the dead spot`);
    }
    none("points inside the lane too early", bad);
  });
  it("agrees with the spec's own formulas (written again in sideline-run.checks.ts) on every trip", () => {
    const bad: string[] = [];
    for (const { a, b, laneBy } of trips) {
      const o = laneBy === undefined ? O : { ...O, laneBy };
      const got = sidelinePath(a, b, o);
      const want = specPath(a, b, o);
      const same = got.length === want.length && got.every((p, k) => dist(p, want[k] as Pt) < 1e-6);
      if (!same) bad.push(`${JSON.stringify(a)} -> ${JSON.stringify(b)} laneBy ${laneBy ?? "-"}: ${JSON.stringify(got.map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]))} vs ${JSON.stringify(want.map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]))}`);
    }
    none("trips where the module and the spec's formulas differ", bad);
  });
});

// ================================================================ S6: chooseCatch

describe("S6 chooseCatch: the catch point on an out-of-bounds completion", () => {
  const TOP = 0.01; // yd/ms (10 yd/s)
  const ACCEL = 0.00002; // yd/ms^2
  /** A receiver who stands at p for the whole play. */
  const standing = (p: Pt): Key[] => Array.from({ length: 160 }, (_, k) => ({ t: 25 * k, x: p.x, y: p.y }));
  /** A receiver who runs from p along (vx, vy) yd/ms. */
  const running = (p: Pt, vx: number, vy: number): Key[] => Array.from({ length: 160 }, (_, k) => ({ t: 25 * k, x: p.x + vx * 25 * k, y: p.y + vy * 25 * k }));
  const opts = (over: Partial<CatchOpts> & { base: Pt; deadY: number }): CatchOpts => {
    const track = over.track ?? standing({ x: over.base.x, y: over.base.y - 2 });
    return {
      laneYards: 1.5,
      yLo: over.base.y - 2,
      yHi: over.deadY,
      track,
      window: track.filter((k) => k.t >= 800 && k.t <= 1200),
      throwAt: () => 1000,
      flight: () => 1500,
      top: TOP,
      accel: ACCEL,
      pace: 0.75,
      maxTurnDeg: 60,
      ...over,
    };
  };
  /** The spec's cost, written again: lateral to the lane past half the depth, plus 4 x backward yards. */
  const cost = (c: Pt, o: CatchOpts): number => {
    const side = o.side ?? (c.x < FIELD_WIDTH / 2 ? -1 : 1);
    const edge = side < 0 ? c.x : FIELD_WIDTH - c.x;
    const lat = Math.max(0, edge - Math.min(o.laneYards, edge));
    const dep = o.deadY - c.y;
    return Math.max(0, lat - Math.max(0, dep) / 2) + 4 * Math.max(0, -dep);
  };

  it("returns the base itself when its cost is under 0.5", () => {
    // x 3.9, dead spot 4 yd on: lat 2.4, half the depth 2: cost 0.4.
    const o = opts({ base: { x: 3.9, y: 56 }, deadY: 60, side: -1 });
    expect(cost(o.base, o)).toBeCloseTo(0.4, 9);
    expect(chooseCatch(o)).toEqual({ x: 3.9, y: 56 });
    // a catch already in the lane with room: cost 0.
    const q = opts({ base: { x: 2, y: 50 }, deadY: 60, side: -1 });
    expect(chooseCatch(q)).toEqual({ x: 2, y: 50 });
  });
  it("a wide catch with a sideline to run to: moves toward that sideline to a cheaper point, inside the lane, the depth band and his reach", () => {
    const o = opts({ base: { x: 30, y: 50 }, deadY: 60, side: -1, yLo: 48, yHi: 60, track: standing({ x: 30, y: 48 }) });
    const c = chooseCatch(o);
    expect(c.x).toBeLessThan(30);
    expect(cost(c, o) + 0.1 * dist(c, o.base)).toBeLessThan(cost(o.base, o));
    expect(c.x).toBeGreaterThanOrEqual(1.5 - 1e-9);
    expect(c.y).toBeGreaterThanOrEqual(48 - 1e-9);
    expect(c.y).toBeLessThanOrEqual(60 + 1e-9);
    // He is standing at (30, 48) and the flight is 1.5 s: he can cover 0.75 x his top x 1.5 s = 11.25 yd.
    expect(dist(c, { x: 30, y: 48 })).toBeLessThanOrEqual(11.25 + 1e-9);
  });
  it("the side is the one the engine sent: the same catch goes the other way when the dead spot is on the right", () => {
    const left = chooseCatch(opts({ base: { x: 26, y: 50 }, deadY: 62, side: -1, track: standing({ x: 26, y: 48 }) }));
    const right = chooseCatch(opts({ base: { x: 26, y: 50 }, deadY: 62, side: 1, track: standing({ x: 26, y: 48 }) }));
    expect(left.x).toBeLessThan(26);
    expect(right.x).toBeGreaterThan(26);
  });
  it("never deeper than the cap, never shallower than the floor: deep plays stay deep, short plays stay short", () => {
    const o = opts({ base: { x: 30, y: 50 }, deadY: 60, side: -1, yLo: 49, yHi: 50, track: standing({ x: 30, y: 49 }) });
    const c = chooseCatch(o);
    expect(c.y).toBeLessThanOrEqual(50 + 1e-9);
    expect(c.y).toBeGreaterThanOrEqual(49 - 1e-9);
  });
  it("a dead spot behind the catch costs 4 per backward yard: the catch comes back to the spot when his route allows", () => {
    const o = opts({ base: { x: 10, y: 60 }, deadY: 58, side: -1, yLo: 55, yHi: 58, track: standing({ x: 10, y: 57 }) });
    const c = chooseCatch(o);
    expect(c.y).toBeLessThanOrEqual(58 + 1e-9);
    expect(cost(c, o) + 0.1 * dist(c, o.base)).toBeLessThan(cost(o.base, o));
  });
  it("a catch in the lane whose dead spot is 2 yd behind it still costs (4 per backward yard): it moves back to the spot, not the base", () => {
    const o = opts({ base: { x: 1.5, y: 60 }, deadY: 58, side: -1, yLo: 55, yHi: 58, track: standing({ x: 1.5, y: 57 }) });
    expect(cost(o.base, o)).toBeCloseTo(8, 9);
    const c = chooseCatch(o);
    expect(c.y).toBeLessThanOrEqual(58 + 1e-9);
    expect(c.x).toBeGreaterThanOrEqual(1.5 - 1e-9);
  });
  it("a catch no bend can reach: the base, whatever it costs", () => {
    // He stands exactly on the base with a top speed of nothing: every other point needs more speed than the base's own bend (none).
    const base = { x: 30, y: 50 };
    const o = opts({ base, deadY: 60, side: -1, track: standing(base), top: 1e-9 });
    expect(chooseCatch(o)).toEqual(base);
  });
  it("a bend over 60 degrees is not legal: a receiver running straight upfield fast is not turned back to the sideline", () => {
    // He runs +y at 9 yd/s; a catch on the far side behind him would turn him more than 60 degrees. Every point chosen turns at most 60 or no more than the base.
    const p0 = { x: 30, y: 40 };
    const o = opts({ base: { x: 30, y: 52 }, deadY: 62, side: -1, yLo: 50, yHi: 62, track: running(p0, 0, 0.009), flight: () => 1400, throwAt: () => 1000 });
    const c = chooseCatch(o);
    const at1000 = { x: p0.x, y: p0.y + 0.009 * 1000 };
    const heading = { x: 0, y: 1 };
    const turn = (q: Pt): number => (Math.acos(Math.max(-1, Math.min(1, (heading.x * (q.x - at1000.x) + heading.y * (q.y - at1000.y)) / Math.max(1e-9, dist(q, at1000))))) * 180) / Math.PI;
    expect(turn(c) <= 60 + 1e-6 || turn(c) <= turn(o.base) + 1e-6, `chosen turn ${turn(c).toFixed(1)}, base turn ${turn(o.base).toFixed(1)}`).toBe(true);
  });
  it("on a spread of catches: the result is inside the lane and the band, no dearer than the base, and legal for a standing receiver", () => {
    let seed = 12345;
    const rnd = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const bad: string[] = [];
    let moved = 0;
    for (let k = 0; k < 120; k++) {
      const base = { x: 3 + rnd() * 47, y: 45 + rnd() * 30 };
      const deadY = base.y + (rnd() < 0.2 ? -rnd() * 3 : rnd() * 15);
      const p = { x: base.x + (rnd() - 0.5) * 12, y: base.y - 1 - rnd() * 6 };
      const side: -1 | 1 = rnd() < 0.5 ? -1 : 1;
      const o = opts({ base, deadY, side, yLo: base.y - 2, yHi: Math.min(deadY, base.y + 3), track: standing(p) });
      const c = chooseCatch(o);
      const tag = `base ${JSON.stringify(base)} dead ${deadY.toFixed(1)} side ${side}`;
      if (c.x !== base.x || c.y !== base.y) {
        moved++;
        if (c.x < 1.5 - 1e-9 || c.x > FIELD_WIDTH - 1.5 + 1e-9) bad.push(`${tag}: outside the lane at ${JSON.stringify(c)}`);
        if (c.y < o.yLo - 1e-9 || c.y > o.yHi + 1e-9) bad.push(`${tag}: outside the band [${o.yLo.toFixed(1)}, ${o.yHi.toFixed(1)}] at y ${c.y}`);
        if (cost(c, o) > cost(base, o) + 1e-9) bad.push(`${tag}: costs more than the base`);
        const need = dist(p, c) / 1500;
        const baseNeed = dist(p, base) / 1500;
        const fits = need <= 0.75 * TOP + 1e-12 && need <= (ACCEL * 1500) / 2 + 1e-12;
        if (!fits && need > baseNeed + 1e-12) bad.push(`${tag}: ${JSON.stringify(c)} needs ${(need * 1000).toFixed(1)} yd/s, over his reach`);
      }
    }
    expect(moved, "the spread has catches that move").toBeGreaterThan(20);
    none("choices that break the rule", bad);
  });
  it("is pure: the same arguments give the same point, and the arguments are not changed", () => {
    const o = opts({ base: { x: 30, y: 50 }, deadY: 60, side: -1, yLo: 48, yHi: 60, track: standing({ x: 30, y: 48 }) });
    const plain = (x: CatchOpts): string => JSON.stringify({ ...x, throwAt: x.throwAt(base0), flight: x.flight(base0) });
    const base0 = o.base;
    const before = plain(o);
    const a = chooseCatch(o);
    const b = chooseCatch(o);
    expect(b).toEqual(a);
    expect(plain(o)).toBe(before);
  });
});

// ================================================================ the two regressions the builder flagged

describe("S3, amended 2026-11-25: after the handoff he never reverses or snaps", () => {
  for (const v of VARIANTS) {
    it(`${v}: his acceleration from the handoff to the end of the carry on the out-of-bounds handoff runs is no higher than the base draws on any run`, SLOW, () => {
      const runs = oobCarries(v).filter(({ carry: c }) => c.cls === "run");
      expect(runs.length).toBeGreaterThanOrEqual(15);
      const base = BASE.handoff[v];
      const rows = runs.map(({ carry: c }) => ({ c, accel: handoffMeasure(c).accel }));
      rows.sort((a, b) => b.accel - a.accel);
      info(`S3 ${v}: largest acceleration after the handoff ${f2((rows[0] as { accel: number }).accel)} yd/s^2 now (${(rows[0] as { c: Carry }).c.label}); the base's largest on any run is ${f2(base.accel)} (${base.accelAt})`);
      none(`out-of-bounds runs above the base's largest (${f2(base.accel)} yd/s^2)`, rows.filter((r) => r.accel > base.accel + 1e-9).map((r) => `${r.c.label}: ${f2(r.accel)} yd/s^2`));
    });
    it(`${v}: his heading changes by at most about 45 degrees over plus or minus 50 ms around the handoff (the base's own largest handoff turn is the limit)`, SLOW, () => {
      const base = BASE.handoff[v];
      const limit = Math.max(45, base.turn);
      const bad: string[] = [];
      let worst = 0;
      for (const { carry: c } of oobCarries(v).filter((o) => o.carry.cls === "run")) {
        const t = headingChangeOf(c);
        if (t === null) continue;
        worst = Math.max(worst, t);
        if (t > limit + 1e-6) bad.push(`${c.label}: ${t.toFixed(1)} degrees`);
      }
      info(`S3 ${v}: largest heading change at the handoff ${worst.toFixed(1)} degrees now; the base's largest ${base.turn.toFixed(1)} (${base.turnAt}), limit used ${limit.toFixed(1)}`);
      none(`handoff turns over ${limit.toFixed(1)} degrees`, bad);
    });
    it(`${v}: after the handoff his heading changes by no more than the base's largest handoff turn in any 100 ms window, to the end of the carry (amended 2026-12-05)`, SLOW, () => {
      const limit = BASE.handoff[v].turn;
      const bad: string[] = [];
      let worst = 0;
      let worstAt = "";
      for (const { carry: c } of oobCarries(v).filter((o) => o.carry.cls === "run")) {
        const w = worstWindow(c.mark.keys, c.t0 + 50, c.tl.liveEnd);
        if (w.turn > worst) {
          worst = w.turn;
          worstAt = `${c.label} at H+${(w.at - c.t0).toFixed(0)} ms`;
        }
        if (w.turn > limit + 1e-6) bad.push(`${c.label}: ${w.turn.toFixed(1)} degrees at H+${(w.at - c.t0).toFixed(0)} ms`);
      }
      info(`S3 ${v}: largest heading change in any 100 ms window after H ${worst.toFixed(1)} degrees (${worstAt}); limit ${limit.toFixed(1)}`);
      none(`runs with a 100 ms window over ${limit.toFixed(1)} degrees`, bad);
    });
  }
});

/** The largest heading change over any 100 ms window (plus or minus 50 ms around t, every 10 ms) from `from` to `to`; windows with a leg under 0.02 yd (standing) are skipped. */
function worstWindow(keys: readonly Key[], from: number, to: number): { turn: number; at: number } {
  let turn = 0;
  let when = from;
  for (let t = from; t <= to - 50 + 1e-9; t += 10) {
    const a = at(keys, t - 50);
    const b = at(keys, t);
    const c = at(keys, t + 50);
    if (dist(a, b) < 0.02 || dist(b, c) < 0.02) continue;
    const w = maxTurn([a, b, c]);
    if (w > turn) {
      turn = w;
      when = t;
    }
  }
  return { turn, at: when };
}

describe("S3, amended 2026-12-05: a constructed shotgun insideRun (strong side right by default, and with a sent side each way), out of bounds, never turns more than the base's largest handoff turn in 100 ms after H", () => {
  const limit = BASE.handoff.noRatings.turn;
  const make = (spot: number, runLocation?: "left" | "right"): PlayEvent => {
    const p = RUN_OUT_OF_BOUNDS.play as PlayEvent["play"] & { detail: Record<string, unknown> };
    return {
      ...RUN_OUT_OF_BOUNDS,
      play: { ...p, end: { spot, possession: "offense" }, detail: { ...p.detail, yards: spot - 40, ...(runLocation === undefined ? {} : { runLocation }) } } as PlayEvent["play"],
      offense: { ...RUN_OUT_OF_BOUNDS.offense, call: "insideRun", formation: "shotgun" },
      after: { ...RUN_OUT_OF_BOUNDS.after, spot },
    };
  };
  for (const [name, spot, loc] of [["no location, strong side right", 52, undefined], ["no location, a longer gain", 60, undefined], ["runLocation left", 52, "left"], ["runLocation right", 52, "right"]] as const)
    it(`${name}: no 100 ms window after the handoff over ${limit.toFixed(1)} degrees, and it ends on the sideline`, () => {
      const ev = make(spot, loc);
      expect(isOob(ev)).toBe(true);
      const tl = build(ev);
      const c = carryOf(ev, tl, `constructed insideRun ${name}`);
      expect(c).not.toBeNull();
      if (c === null) return;
      const w = worstWindow(c.mark.keys, c.t0 + 50, tl.liveEnd);
      info(`S3 constructed ${name}: ends x ${f2(c.end.x)}, largest 100 ms heading change ${w.turn.toFixed(1)} degrees at H+${(w.at - c.t0).toFixed(0)} ms`);
      expect(Math.min(c.end.x, FIELD_WIDTH - c.end.x)).toBeLessThan(0.05);
      expect(w.turn).toBeLessThanOrEqual(limit + 1e-6);
    });
});

describe("the 100 ms window reader can see a reversal", () => {
  it("a carrier who runs up the field and turns back 148 degrees at H + 120 ms reads over 50.9 degrees, and a straight run reads 0", () => {
    const run = (turnAt: number): Key[] => {
      const keys: Key[] = [];
      let p = { x: 20, y: 50 };
      for (let t = 0; t <= 1000; t += 5) {
        const ang = t < turnAt ? Math.PI / 2 : Math.PI / 2 + (148 * Math.PI) / 180;
        p = { x: p.x + Math.cos(ang) * 0.04, y: p.y + Math.sin(ang) * 0.04 };
        keys.push({ t, ...p });
      }
      return keys;
    };
    expect(worstWindow(run(120), 50, 1000).turn).toBeGreaterThan(100);
    expect(worstWindow(run(5000), 50, 1000).turn).toBeLessThan(1);
  });
});

describe("S3, amended 2026-12-05: the plays the defect was found on (shotgun insideRun, strong side left, out of bounds)", () => {
  // A fixture built from the shotgun fixture could not be given strong side left by changing its personnel, so these are the two
  // plays of the games themselves: seed 74 play 83 and seed 80 play 87, a 148 degree reversal at H + 120 ms on the first build.
  for (const [seed, i] of [[74, 83], [80, 87]] as const)
    for (const v of VARIANTS)
      it(`seed ${seed} play ${i} (${v}): no 100 ms window after the handoff over the base's largest handoff turn`, SLOW, () => {
        const g = games().find((x) => x.seed === seed);
        const ev = g?.events[i];
        expect(ev, "the play").toBeDefined();
        if (g === undefined || ev === undefined) return;
        expect(isOob(ev)).toBe(true);
        expect(ev.play.kind).toBe("run");
        const tl = buildV(ev, g, v);
        const c = carryOf(ev, tl, `seed ${seed} play ${i}`);
        expect(c).not.toBeNull();
        if (c === null) return;
        const w = worstWindow(c.mark.keys, c.t0 + 50, tl.liveEnd);
        info(`S3 seed ${seed} play ${i} ${ev.offense.formation ?? ""} ${ev.offense.call} (${v}): ends x ${f2(c.end.x)}, largest 100 ms heading change ${w.turn.toFixed(1)} degrees at H+${(w.at - c.t0).toFixed(0)} ms`);
        expect(w.turn).toBeLessThanOrEqual(BASE.handoff[v].turn + 1e-6);
      });
});

/** The heading change at the handoff of a run (null when he is nearly still either side). */
function headingChangeOf(c: Carry): number | null {
  return handoffMeasure(c).turn;
}

describe("PR-C10 per mark stands on out-of-bounds plays: no unnamed mark is drawn over the bar pr-peaks.json sets", () => {
  it("every unnamed mark of the out-of-bounds runs and passes of sim games 1 to 12, with the app's ratings: at most 1.5 x his top, or 1.10 x the same mark's peak before the build", SLOW, () => {
    const peaks = JSON.parse(readFileSync(join(import.meta.dirname, "pr-peaks.json"), "utf8")) as { inputs: Record<string, string>; peaks: Record<string, Record<string, Record<string, number>>> };
    const over: { share: number; line: string }[] = [];
    const otherGames: string[] = [];
    let read = 0;
    let plays = 0;
    for (let seed = 1; seed <= 12; seed++) {
      if (peakInputs(seed) !== peaks.inputs[String(seed)]) otherGames.push(`seed ${seed}: its plays or ratings are not the ones pr-peaks.json was captured from`);
      const g = simGame(seed);
      const ratings: Ratings = Object.fromEntries([...g.matchup.home.pool.players, ...g.matchup.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
      g.plays.forEach((ev, i) => {
        if ((ev.play.kind !== "run" && ev.play.kind !== "pass") || !isOob(ev)) return;
        const tl = build(ev, ratings);
        if (tl.liveEnd <= tl.snapAt) return;
        plays++;
        for (const m of tl.marks) {
          if (m.playerId === tl.tackler || tl.involved.includes(m.playerId)) continue;
          read++;
          const key = `${m.side}${m.slot}`;
          const before = peaks.peaks[String(seed)]?.[String(i)]?.[key];
          const p = peakShare(tl, m);
          if (p.share <= Math.max(1.5, 1.1 * (before ?? 0)) + 1e-9) continue;
          over.push({ share: p.share, line: `seed ${seed} play ${i + 1} (index ${i}) ${ev.play.kind} ${ev.offense.call} ${key}: ${p.share.toFixed(2)} x his top (${p.yps.toFixed(1)} yd/s) ${(p.t).toFixed(0)} ms after the snap, before the build ${before === undefined ? "under 1.37" : before.toFixed(2)} x` });
        }
      });
    }
    over.sort((a, b) => b.share - a.share);
    info(`PR-C10 on OOB plays: ${plays} plays, ${read} unnamed marks read, ${over.length} over the bar`);
    expect(plays, "out-of-bounds runs and passes in sim games 1 to 12").toBeGreaterThan(20);
    none("unnamed marks over the PR-C10 per-mark bar", over.map((o) => o.line));
    expect(otherGames).toEqual([]);
  });
});
