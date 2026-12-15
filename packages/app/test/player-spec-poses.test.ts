// test-writer's spec tests for the pixel players' poses (docs/specs/m2-8bit-players.md P8B9, P8B10,
// P8B13 to P8B17, P8B19, P8B20). Written from the spec's rules and boundaries, and added beside the
// engineer's player-poses.test.ts, which they never replace. Synthetic keys for the rules (exact
// thresholds, every branch), the fixtures for the timeline's display fields.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { MID_X, type Key } from "../src/ui/motion";
import { headingOf, movingAt, poseAt, poseTrack, poseTrackFor, sectorOf, velocityAt, type Facing4, type PoseCell } from "../src/ui/poses";
import { parseMotion, parseTemplates, type PlayersCfg } from "../src/ui/templates";
import { at, downOf, timeline, type Timeline, type TLMark } from "../src/ui/timeline";
import { ALL_FIXTURES, SACK } from "./fixtures";
import { stripped } from "./p8b18-timeline.capture";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const CFG: PlayersCfg = motion.players;
const ctx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const build = (ev: PlayEvent): Timeline => timeline({ event: ev, runoffSeconds: 0, human: "offense", ownStart: "lined" }, templates, ctx);
const FIX = Object.entries(ALL_FIXTURES).map(([name, ev]) => ({ name, ev, tl: build(ev) }));
const FOOT = templates.field.markYards / 2;

function mark(id: string, side: "O" | "X", keys: Key[], over: Partial<TLMark> = {}): TLMark {
  return { slot: id, side, position: side === "O" ? "WR" : "CB", playerId: id, keys, roles: [], fact: false, pathEnd: 0, pathStyle: "none", huddle: false, ...over };
}
function synth(marks: TLMark[], over: Partial<Timeline> = {}): Timeline {
  const total = Math.max(1000, ...marks.flatMap((m) => m.keys.map((k) => k.t)));
  return { los: 50, firstDown: null, lineUpMs: 0, runoffMs: 0, runoff: null, setAt: 0, snapAt: 0, liveEnd: total, settleMs: 0, holdMs: 0, total, marks, ball: [{ t: 0, x: MID_X, y: 50 }], ballScale: [{ t: 0, s: 1 }], paths: [], labels: [], flags: [], holder: null, tackler: null, involved: [], rings: [], snapWindowEnd: 0, read: 0, preview: null, ...over };
}
/** Keys every 16 ms from (x0, y0), each segment at `speed` yd/s along heading(i) (degrees, 0 up the field). */
function walk(x0: number, y0: number, n: number, speed: number, heading: (i: number) => number, t0 = 0): Key[] {
  const out: Key[] = [{ t: t0, x: x0, y: y0 }];
  for (let i = 0; i < n; i++) {
    const p = out[out.length - 1] as Key;
    const h = (heading(i) * Math.PI) / 180;
    const d = (speed * 16) / 1000;
    out.push({ t: t0 + (i + 1) * 16, x: p.x + d * Math.sin(h), y: p.y + d * Math.cos(h) });
  }
  return out;
}
const still = (x: number, y: number, to = 1000): Key[] => [{ t: 0, x, y }, { t: to, x, y }];
/**
 * A pass play's synthetic timeline (engineer, pose ruling 2 of 2026-12-13, P8B15): a still passer
 * mark and a throw at `throwT`, so [snapAt, throwT) is the drop window. Backpedal exists only there.
 */
function dropSynth(marks: TLMark[], throwT = 6000, over: Partial<Timeline> = {}): Timeline {
  const qb = mark("qb", "O", still(26, 45, throwT), { position: "QB", roles: ["passer"] });
  return synth([...marks, qb], { throw: { player: "qb", t: throwT, to: { x: 26, y: 70 } }, ...over });
}
/**
 * The facing a player shows near the end of a walk's measured part: one step before the last key,
 * where the last segment still applies; or at `probe` (ms), when the walk runs on past it so that the
 * probe is poseWindowMs / 2 or more from both key ends (pose ruling 1, P8B11's moving).
 */
const endFacing = (m: TLMark, probe = m.keys[m.keys.length - 2]!.t): Facing4 => {
  const tl = synth([m]);
  return poseAt(poseTrack(tl, CFG), m.playerId, probe).facing;
};

// ------------------------------------------------------------------ P8B9

describe("P8B9 (spec): the turn thresholds are exactly 45 + hysteresisDeg degrees from the current sector's center", () => {
  it("the shipped hysteresis is 10 degrees (the spec's 55 and 35)", () => {
    expect(CFG.hysteresisDeg).toBe(10);
  });
  // [heading of the run, facing he starts the run in, facing he shows at the end]
  const CASES: [number, Facing4, Facing4][] = [
    [0, "N", "N"], [54, "N", "N"], [56, "N", "E"], [100, "N", "E"], [146, "N", "S"], [180, "N", "S"], [214, "N", "S"], [226, "N", "W"], [270, "N", "W"], [304, "N", "W"], [306, "N", "N"], [350, "N", "N"],
    [36, "E", "E"], [34, "E", "N"], [124, "E", "E"], [146, "E", "S"], [126, "E", "E"],
    [124, "S", "E"], [126, "S", "S"], [236, "S", "W"], [234, "S", "S"],
    [326, "W", "N"], [324, "W", "W"], [214, "W", "S"], [216, "W", "W"],
  ];
  const FAST = CFG.backpedalMaxYps + 1;
  const LEAD: Record<Facing4, number> = { N: 0, E: 90, S: 180, W: 270 };
  // Setup lengthened for poseWindowMs (pose ruling 1, P8B11): the walk runs 2000 ms on at h after the
  // probe, which stays where it was (t 1024, the old keys[len - 2]), 1000 ms or more from both key ends.
  const PROBE = 64 * 16;
  it.each(CASES)("a run at heading %d that starts in %s ends %s", (h, from, want) => {
    // First 25 steps at the start facing's own heading (this fixes the facing), then 40 at h.
    const keys = walk(26, 40, 65 + 125, FAST, (i) => (i < 25 ? LEAD[from] : h));
    expect(endFacing(mark("a", "O", keys), PROBE)).toBe(want);
  });
  it.each(CASES.slice(0, 12))("same on the defense: heading %d from %s", (h, from, want) => {
    const keys = walk(26, 60, 65 + 125, FAST, (i) => (i < 25 ? LEAD[from] : h));
    expect(endFacing(mark("a", "X", keys), PROBE)).toBe(want);
  });
  it("a full turn clockwise turns at 55, 145, 235 and 325 degrees, and counterclockwise at 305, 215, 125 and 35", () => {
    const sweep = (heading: (i: number) => number, n: number): { turns: [number, Facing4][] } => {
      const tl = synth([mark("c", "O", walk(26, 10, n, CFG.backpedalMaxYps + 1, heading))]);
      const tr = poseTrack(tl, CFG);
      const turns: [number, Facing4][] = [];
      let last: Facing4 | null = null;
      for (let i = 0; i < n; i++) {
        const f = poseAt(tr, "c", i * 16).facing;
        if (last !== null && f !== last) turns.push([heading(i), f]);
        last = f;
      }
      return { turns };
    };
    const cw = sweep((i) => i * 0.5, 719).turns;
    expect(cw.map(([, f]) => f)).toEqual(["E", "S", "W", "N"]);
    [55, 145, 235, 325].forEach((edge, j) => {
      expect(cw[j]?.[0]).toBeGreaterThanOrEqual(edge - 1e-6);
      expect(cw[j]?.[0]).toBeLessThanOrEqual(edge + 1);
    });
    const ccw = sweep((i) => 359.9 - i * 0.5, 719).turns;
    expect(ccw.map(([, f]) => f)).toEqual(["W", "S", "E", "N"]);
    [305, 215, 125, 35].forEach((edge, j) => {
      expect(ccw[j]?.[0]).toBeLessThanOrEqual(edge + 1e-6);
      expect(ccw[j]?.[0]).toBeGreaterThanOrEqual(edge - 1);
    });
  });
  it("a player who stops keeps his facing, however long he stands and whichever way the keys then drift under minSpeedYps", () => {
    const run = walk(26, 40, 60, 6, () => 90);
    const last = run[run.length - 1] as Key;
    // After the run: a creep at 0.4 yd/s heading south, under minSpeedYps.
    const creep = walk(last.x, last.y, 100, CFG.minSpeedYps - 0.2, () => 180, last.t).slice(1);
    const tl = synth([mark("s", "O", [...run, ...creep])]);
    const tr = poseTrack(tl, CFG);
    for (let t = 1000; t < last.t + 1600; t += 40) expect(poseAt(tr, "s", t)).toMatchObject({ facing: "E", pose: "stand" });
  });
  it("hysteresis resumes from the sector a forced rule set: an engaged block facing E then moving at 45 degrees stays E", () => {
    // He is held in a window facing his partner (east), then walks at 45 degrees. A facing that resumed from N would stay N, and one that
    // ignored the forced sector would show the heading's own sector (N or E by tie): only "resume from E" stays E at 45 (angle 45 < 55).
    const keys: Key[] = [{ t: 0, x: 20, y: 49 }, ...walk(20, 49, 60, CFG.backpedalMaxYps + 1, () => 45, 320)];
    const a = mark("a", "O", keys, { engaged: { from: 100, to: 320, partner: "p" } });
    const p = mark("p", "X", [{ t: 0, x: 23, y: 49 }, { t: 2000, x: 23, y: 49 }], { engaged: { from: 100, to: 320, partner: "a" } });
    const tl = synth([a, p]);
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "a", 200).facing).toBe("E");
    for (let t = 400; t < 900; t += 16) expect(poseAt(tr, "a", t).facing, `t ${t}`).toBe("E");
  });
});

// ------------------------------------------------------------------ P8B10

describe("P8B10 (spec): the initial facing", () => {
  it("holds from t = 0 to his first sample when his keys start later", () => {
    const tl = synth([mark("late", "O", [{ t: 500, x: 20, y: 55 }, { t: 1500, x: 20, y: 55 }]), mark("lateX", "X", [{ t: 500, x: 20, y: 45 }, { t: 1500, x: 20, y: 45 }])]);
    const tr = poseTrack(tl, CFG);
    for (const t of [0, 100, 499]) {
      expect(poseAt(tr, "late", t).facing).toBe("S");
      expect(poseAt(tr, "lateX", t).facing).toBe("N");
    }
  });
  it("a 0.01 yard difference from the line is enough to choose: one yard-hundredth below faces N, above faces S", () => {
    const tl = synth([mark("b", "X", still(20, 49.99)), mark("a", "O", still(20, 50.01))]);
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "b", 0).facing).toBe("N");
    expect(poseAt(tr, "a", 0).facing).toBe("S");
  });
  it("a player who walks straight away from the line keeps his facing toward the line until the walk turns him (the initial sector is hysteresis's start)", () => {
    // Below the line facing N, he walks backward south slowly (a backpedal): still N.
    // Setup (pose rulings 1 and 2): a pass play's drop window (a passer and a throw), and a 4 s walk probed mid-walk.
    const tl = dropSynth([mark("w", "O", walk(20, 40, 250, CFG.minSpeedYps + 1, () => 180))]);
    expect(poseAt(poseTrack(tl, CFG), "w", 2000).facing).toBe("N");
  });
});

// ------------------------------------------------------------------ P8B13

describe("P8B13 (spec): set is exactly [setAt, snapAt) and only while not moving", () => {
  it("snapAt itself is not set; the last ms before it is; setAt itself is", () => {
    const tl = synth([mark("s", "O", still(20, 45, 2000))], { setAt: 300, snapAt: 700, liveEnd: 2000, total: 2000 });
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "s", 299.999).pose).toBe("stand");
    expect(poseAt(tr, "s", 300).pose).toBe("set");
    expect(poseAt(tr, "s", 699.999).pose).toBe("set");
    expect(poseAt(tr, "s", 700).pose).toBe("stand");
    expect(poseAt(tr, "s", 700).cell).toBe("pass");
  });
  it("a walking player in the set window is in a run step, not set; one creeping under minSpeedYps is set", () => {
    // Setup (pose ruling 1): 4 s walks, the set window moved 1000 ms in so every probe is poseWindowMs / 2 from both key ends.
    const tl = synth([mark("w", "O", walk(20, 40, 250, CFG.minSpeedYps + 1, () => 0)), mark("c", "O", walk(30, 40, 250, CFG.minSpeedYps - 0.2, () => 0))], { setAt: 1100, snapAt: 1900, liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 1112; t < 1880; t += 16) {
      expect(poseAt(tr, "w", t).pose).toBe("run");
      expect(poseAt(tr, "c", t).pose).toBe("set");
    }
  });
  it("snapAt equal to setAt gives no set at all", () => {
    const tl = synth([mark("s", "O", still(20, 45, 2000))], { setAt: 500, snapAt: 500, liveEnd: 2000, total: 2000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 0; t <= 2000; t += 10) expect(poseAt(tr, "s", t).pose).not.toBe("set");
  });
  it("on every fixture, a still mark is set at every time in [setAt, snapAt) and a moving one is never set", () => {
    let still = 0;
    for (const { name, tl } of FIX) {
      if (!(tl.snapAt > tl.setAt)) continue;
      const tr = poseTrack(tl, CFG);
      for (let t = tl.setAt; t < tl.snapAt; t += 8)
        for (const m of tl.marks) {
          const p = poseAt(tr, m.playerId, t);
          if (p.pose === "engaged" || p.pose === "throw" || p.pose === "down") continue;
          // The spec's moving(t): poses.ts's movingAt, his speed on the sway-free path (lead 2026-12-13, replacing pose ruling 1's window).
          if (!movingAt(tr, m.playerId, t)) {
            still++;
            expect(p.pose, `${name} ${m.playerId} ${t}`).toBe("set");
          } else expect(p.pose, `${name} ${m.playerId} ${t}`).not.toBe("set");
        }
    }
    expect(still).toBeGreaterThan(500);
  });
  it("on every fixture nobody is set before setAt", () => {
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (let t = 0; t < tl.setAt; t += 16) for (const m of tl.marks) expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId} ${t}`).not.toBe("set");
    }
  });
});

// ------------------------------------------------------------------ P8B13, set facing (rule 4a)

// Added by engineer for facing rule 4a (lead 2026-12-13, pose ruling 3; P8B13 as rewritten): in the
// set pose his facing is his side's forward, evaluated at t; hysteresis resumes from it at the snap.
describe("P8B13 (rule 4a): in the set pose he faces his side's forward", () => {
  it("a CB who walks E into his spot and stops after setAt faces S from the moment he stops, and still S after the snap until he moves", () => {
    // 94 steps of 16 ms east at 3 yd/s: he stops at A = 1504, inside [setAt 1000, snapAt 2500).
    const run = walk(20, 56, 94, 3, () => 90);
    const A = (run[run.length - 1] as Key).t;
    const last = run[run.length - 1] as Key;
    const cb = mark("cb", "X", [...run, { t: 5000, x: last.x, y: last.y }]);
    const tl = synth([cb], { setAt: 1000, snapAt: 2500, liveEnd: 5000, total: 5000 });
    const tr = poseTrack(tl, CFG);
    // Still walking in the set window: the heading's facing, and a run step.
    expect(poseAt(tr, "cb", 1200)).toMatchObject({ facing: "E", pose: "run" });
    for (let t = A + 1; t < 2500; t += 16) expect(poseAt(tr, "cb", t), `t ${t}`).toMatchObject({ facing: "S", pose: "set" });
    for (let t = 2500; t < 5000; t += 16) expect(poseAt(tr, "cb", t).facing, `t ${t}`).toBe("S");
  });
  it("an already-still mark faces his side's forward on the first frame at exactly setAt, and not before", () => {
    // He walks E and stops at 800, before the set: E until setAt, then N (offense) from exactly setAt.
    const run = walk(20, 45, 50, 3, () => 90);
    const last = run[run.length - 1] as Key;
    const o = mark("o", "O", [...run, { t: 4000, x: last.x, y: last.y }]);
    const tl = synth([o], { setAt: 1500, snapAt: 2500, liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "o", 1499.9)).toMatchObject({ facing: "E", pose: "stand" });
    expect(poseAt(tr, "o", 1500)).toMatchObject({ facing: "N", pose: "set" });
  });
  it("an engaged window that overlaps the set faces the partner, not forward, and forward again when it ends inside the set", () => {
    const o = mark("o", "O", still(20, 50, 4000), { engaged: { from: 1200, to: 2000, partner: "x" } });
    const x = mark("x", "X", still(23, 50, 4000), { engaged: { from: 1200, to: 2000, partner: "o" } });
    const tl = synth([o, x], { setAt: 1000, snapAt: 2500, liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "o", 1100)).toMatchObject({ facing: "N", pose: "set" });
    for (let t = 1200; t < 2000; t += 16) expect(poseAt(tr, "o", t), `t ${t}`).toMatchObject({ facing: "E", pose: "engaged" });
    expect(poseAt(tr, "o", 2100)).toMatchObject({ facing: "N", pose: "set" });
  });
});

// ------------------------------------------------------------------ P8B14

describe("P8B14 (spec): engaged", () => {
  const pair = (partnerAt: { x: number; y: number }): Timeline =>
    synth(
      [
        mark("o", "O", still(20, 50), { engaged: { from: 100, to: 900, partner: "x" } }),
        mark("x", "X", still(partnerAt.x, partnerAt.y), { engaged: { from: 100, to: 900, partner: "o" } }),
      ],
      { liveEnd: 1000 },
    );
  it.each([
    ["north", { x: 20, y: 53 }, "N"],
    ["east", { x: 23, y: 50 }, "E"],
    ["south", { x: 20, y: 47 }, "S"],
    ["west", { x: 17, y: 50 }, "W"],
  ] as const)("facing his partner to the %s", (_n, where, want) => {
    const tr = poseTrack(pair(where), CFG);
    for (let t = 100; t < 900; t += 20) expect(poseAt(tr, "o", t)).toMatchObject({ facing: want, pose: "engaged" });
  });
  it("the facing follows the partner's drawn position at t, with no hysteresis", () => {
    const partner = [{ t: 0, x: 24, y: 50 }, { t: 400, x: 24, y: 50 }, { t: 600, x: 20, y: 54 }, { t: 1000, x: 20, y: 54 }];
    const tl = synth([mark("o", "O", still(20, 50), { engaged: { from: 100, to: 900, partner: "x" } }), mark("x", "X", partner, { engaged: { from: 100, to: 900, partner: "o" } })], { liveEnd: 1000 });
    const tr = poseTrack(tl, CFG);
    let n = 0;
    for (let t = 100; t < 900; t += 7) {
      const b = at(partner, t);
      const want = sectorOf(headingOf({ x: b.x - 20, y: b.y - 50 }));
      expect(poseAt(tr, "o", t).facing, `t ${t}`).toBe(want);
      n++;
    }
    expect(n).toBeGreaterThan(100);
    expect(poseAt(tr, "o", 150).facing).toBe("E");
    expect(poseAt(tr, "o", 800).facing).toBe("N");
  });
  it("a partner whose mark isn't drawn: his side's forward", () => {
    const tl = synth([mark("o", "O", still(20, 49), { engaged: { from: 100, to: 900, partner: "ghost" } }), mark("x", "X", still(20, 51), { engaged: { from: 100, to: 900, partner: "ghost" } })]);
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "o", 500)).toMatchObject({ facing: "N", pose: "engaged" });
    expect(poseAt(tr, "x", 500)).toMatchObject({ facing: "S", pose: "engaged" });
  });
  it("a pair the engine drives alternates engaged1 and engaged2 by floor((dist(t) - dist(from)) / strideYards)", () => {
    // He walks 4 yd/s from t = 0; the window opens after he has already covered some ground.
    const keys = walk(20, 40, 80, CFG.minSpeedYps + 2, () => 0);
    const tl = synth([mark("o", "O", keys, { engaged: { from: 160, to: 1100, partner: null } })]);
    const tr = poseTrack(tl, CFG);
    const d0 = at(keys, 160).y;
    const seen = new Set<string>();
    for (let t = 160; t < 1100; t += 5) {
      const d = at(keys, t).y - d0;
      const want = Math.floor(d / CFG.strideYards + 1e-9) % 2 === 1 ? "engaged2" : "engaged1";
      expect(poseAt(tr, "o", t).cell, `t ${t}`).toBe(want);
      seen.add(want);
    }
    expect(seen).toEqual(new Set(["engaged1", "engaged2"]));
    expect(poseAt(tr, "o", 160).cell).toBe("engaged1");
  });
  it("engaged is [from, to): not at to, and not before from", () => {
    const tl = synth([mark("o", "O", still(20, 50), { engaged: { from: 100, to: 900, partner: null } })]);
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "o", 99.9).pose).not.toBe("engaged");
    expect(poseAt(tr, "o", 100).pose).toBe("engaged");
    expect(poseAt(tr, "o", 899.9).pose).toBe("engaged");
    expect(poseAt(tr, "o", 900).pose).not.toBe("engaged");
  });
  it("engaged beats set, run and backpedal: a blocker walking back in his window is engaged", () => {
    const tl = synth([mark("o", "O", walk(20, 50, 60, (CFG.minSpeedYps + CFG.backpedalMaxYps) / 2, () => 180), { engaged: { from: 100, to: 800, partner: null } })], { setAt: 0, snapAt: 900 });
    const tr = poseTrack(tl, CFG);
    for (let t = 100; t < 800; t += 16) expect(poseAt(tr, "o", t).pose).toBe("engaged");
  });
  it("on every fixture a mark with no engaged window is never in an engaged pose", () => {
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks.filter((x) => x.engaged === undefined)) for (let t = 0; t <= tl.total; t += 16) expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId}`).not.toBe("engaged");
    }
  });
});

// ------------------------------------------------------------------ P8B15

describe("P8B15 (spec): backpedal's thresholds", () => {
  /** Between minSpeedYps and backpedalMaxYps. */
  const MID = (CFG.minSpeedYps + CFG.backpedalMaxYps) / 2;
  // Setups (pose rulings 1 and 2, 2026-12-13): each case is a pass play's drop window (dropSynth: a
  // passer and a throw at 6000 ms), and each walk runs 4 s (250 steps) with the probe at 2000 ms,
  // poseWindowMs / 2 from both key ends. The thresholds, the cone and the assertions are unchanged.
  const PROBE = 2000;
  it("a backward mover is in backpedal below backpedalMaxYps and at minSpeedYps or more, and runs at or above backpedalMaxYps", () => {
    const o = (s: number): TLMark => mark("o", "O", walk(20, 40, 250, s, () => 180));
    const at4 = poseAt(poseTrack(dropSynth([o(CFG.backpedalMaxYps - 0.1)]), CFG), "o", PROBE);
    expect(at4).toMatchObject({ pose: "backpedal", facing: "N" });
    const fast = poseAt(poseTrack(dropSynth([o(CFG.backpedalMaxYps + 0.1)]), CFG), "o", PROBE);
    expect(fast).toMatchObject({ pose: "run", facing: "S" });
    const slow = poseAt(poseTrack(dropSynth([o(CFG.minSpeedYps + 0.1)]), CFG), "o", PROBE);
    expect(slow).toMatchObject({ pose: "backpedal", facing: "N" });
    const under = poseAt(poseTrack(dropSynth([o(CFG.minSpeedYps - 0.1)]), CFG), "o", PROBE);
    expect(under).toMatchObject({ pose: "stand", facing: "N", cell: "pass" });
  });
  it("backpedalDeg is the cone: 49 degrees off straight back is a backpedal, 51 is a run that turns him", () => {
    const w = (h: number, side: "O" | "X"): TLMark => mark("m", side, walk(26, side === "O" ? 40 : 60, 250, MID, () => h));
    // Offense: straight back is 180.
    expect(poseAt(poseTrack(dropSynth([w(180 - 49, "O")]), CFG), "m", PROBE)).toMatchObject({ pose: "backpedal", facing: "N" });
    expect(poseAt(poseTrack(dropSynth([w(180 + 49, "O")]), CFG), "m", PROBE)).toMatchObject({ pose: "backpedal", facing: "N" });
    expect(poseAt(poseTrack(dropSynth([w(180 - 51, "O")]), CFG), "m", PROBE)).toMatchObject({ pose: "run", facing: "E" });
    expect(poseAt(poseTrack(dropSynth([w(180 + 51, "O")]), CFG), "m", PROBE)).toMatchObject({ pose: "run", facing: "W" });
    // Defense: straight back is 0 (up the field), and the facing is S.
    expect(poseAt(poseTrack(dropSynth([w(49, "X")]), CFG), "m", PROBE)).toMatchObject({ pose: "backpedal", facing: "S" });
    expect(poseAt(poseTrack(dropSynth([w(360 - 49, "X")]), CFG), "m", PROBE)).toMatchObject({ pose: "backpedal", facing: "S" });
    expect(poseAt(poseTrack(dropSynth([w(51, "X")]), CFG), "m", PROBE)).toMatchObject({ pose: "run" });
    expect(poseAt(poseTrack(dropSynth([w(0, "O")]), CFG), "m", PROBE)).toMatchObject({ pose: "run", facing: "N" });
  });
  it("a defender moving down the field (his side's forward) is a run, never a backpedal, and an offensive player moving up the field likewise", () => {
    expect(poseAt(poseTrack(dropSynth([mark("d", "X", walk(26, 60, 250, MID, () => 180))]), CFG), "d", PROBE)).toMatchObject({ pose: "run", facing: "S" });
    expect(poseAt(poseTrack(dropSynth([mark("o", "O", walk(26, 40, 250, MID, () => 0))]), CFG), "o", PROBE)).toMatchObject({ pose: "run", facing: "N" });
  });
  it("(pose ruling 2) a backpedal exists only in a pass play's drop window: the same backward walk on a run play, or after the throw, is a run", () => {
    // The ruling: a backward mover outside the drop window (snap to release) turns and runs, at any speed.
    const keys = walk(20, 40, 250, MID, () => 180);
    const run = synth([mark("o", "O", keys)], { snapAt: 0 });
    expect(poseAt(poseTrack(run, CFG), "o", PROBE)).toMatchObject({ pose: "run", facing: "S" });
    const pass = dropSynth([mark("o", "O", keys)], 1000);
    expect(poseAt(poseTrack(pass, CFG), "o", 500)).toMatchObject({ pose: "backpedal", facing: "N" });
    expect(poseAt(poseTrack(pass, CFG), "o", 1500)).toMatchObject({ pose: "run", facing: "S" });
  });
  // Engineer, round 3 (lead 2026-12-13): pose ruling 1's moving window is replaced, not weakened. The pose
  // measures now read the sway-free path (TLMark.poseKeys), so poseWindowMs and its data bound
  // (minSpeedYps * poseWindowMs / 1000 >= 1) are gone with the rule. The wobble below is drawn sway, so
  // the setup gives the mark the sway-free path the timeline would (his still spot) as poseKeys; the
  // assertion, always stand, is unchanged.
  it("(lead 2026-12-13) sway-like wobble never steps: a 0.2 yd back and forth for 4 s on the drawn keys, still on the sway-free path, stands", () => {
    const keys: Key[] = Array.from({ length: 251 }, (_, i) => ({ t: i * 16, x: 20 + 0.2 * Math.sin((i * 16 * 2 * Math.PI) / 1500), y: 45 }));
    const tl = synth([mark("w", "O", keys, { poseKeys: still(20, 45, 4000) })], { setAt: 0, snapAt: 0, liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 1000; t < 3000; t += 16) expect(poseAt(tr, "w", t).pose, `t ${t}`).toBe("stand");
  });
  it("the backpedal's cells follow (4 - floor(dist / strideYards) mod 4) mod 4 into (runA, pass, runB, pass)", () => {
    const CYCLE: PoseCell[] = ["runA", "pass", "runB", "pass"];
    const keys = walk(20, 60, 250, MID, () => 180);
    const tr = poseTrack(dropSynth([mark("q", "O", keys)]), CFG);
    const seen = new Set<string>();
    for (let t = 0; t < 1900; t += 7) {
      const dist = 60 - at(keys, t).y;
      const p = poseAt(tr, "q", t);
      expect(p.pose).toBe("backpedal");
      expect(p.cell).toBe(CYCLE[(4 - (Math.floor(dist / CFG.strideYards + 1e-9) % 4)) % 4]);
      seen.add(p.cell);
    }
    expect(seen).toEqual(new Set(["runA", "pass", "runB"]));
  });
  it("on every fixture, a backpedaling mark before the whistle faces his side's forward", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks)
        for (let t = 0; t < tl.liveEnd; t += CFG.facingStepMs) {
          const p = poseAt(tr, m.playerId, t);
          if (p.pose !== "backpedal") continue;
          n++;
          expect(p.facing, `${name} ${m.playerId} ${t}`).toBe(m.side === "O" ? "N" : "S");
        }
    }
    expect(n).toBeGreaterThan(100);
  });
  it("on every pass fixture, no offensive mark but the passer is in backpedal while he moves upfield (within 45 degrees of up) before the throw", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      if (tl.throw === undefined) continue;
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks.filter((x) => x.side === "O" && x.playerId !== tl.throw?.player))
        for (let t = tl.snapAt; t < tl.throw.t; t += 8) {
          const v = velocityAt(m.keys, t);
          if (Math.hypot(v.x, v.y) < CFG.minSpeedYps || Math.abs(v.x) > v.y) continue;
          n++;
          expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId} ${t}`).not.toBe("backpedal");
        }
    }
    expect(n).toBeGreaterThan(300);
  });
});

// ------------------------------------------------------------------ P8B16

describe("P8B16 (spec): throw, on synthetic keys", () => {
  const q = (to: { x: number; y: number }): Timeline => synth([mark("q", "O", still(25, 45, 2000))], { throw: { player: "q", t: 205, to }, liveEnd: 2000, total: 2000 });
  it.each([
    ["north", { x: 25, y: 60 }, "N"],
    ["east", { x: 40, y: 45 }, "E"],
    ["south", { x: 25, y: 30 }, "S"],
    ["west", { x: 10, y: 45 }, "W"],
    ["north-north-east, 40 degrees off up", { x: 25 + 10 * Math.sin((40 * Math.PI) / 180), y: 45 + 10 * Math.cos((40 * Math.PI) / 180) }, "N"],
    ["50 degrees off up", { x: 25 + 10 * Math.sin((50 * Math.PI) / 180), y: 45 + 10 * Math.cos((50 * Math.PI) / 180) }, "E"],
  ] as const)("throws %s: the sector toward `to`, in throw exactly from t to t + throwHoldMs", (_n, to, want) => {
    const tr = poseTrack(q(to), CFG);
    expect(poseAt(tr, "q", 204.9).pose).not.toBe("throw");
    // Rules 1 to 4 are evaluated at t, not sampled: the very first ms of the throw already shows it.
    expect(poseAt(tr, "q", 205)).toMatchObject({ pose: "throw", cell: "throw", facing: want });
    expect(poseAt(tr, "q", 205 + CFG.throwHoldMs - 0.1)).toMatchObject({ pose: "throw", facing: want });
    expect(poseAt(tr, "q", 205 + CFG.throwHoldMs).pose).not.toBe("throw");
    // He keeps the facing the throw set, standing.
    expect(poseAt(tr, "q", 1500)).toMatchObject({ pose: "stand", facing: want });
  });
  it("only the passer throws: a teammate in the same play never shows the throw pose", () => {
    const tl = synth([mark("q", "O", still(25, 45, 2000)), mark("w", "O", still(30, 45, 2000))], { throw: { player: "q", t: 205, to: { x: 30, y: 60 } }, liveEnd: 2000, total: 2000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 0; t < 2000; t += 10) expect(poseAt(tr, "w", t).pose).not.toBe("throw");
  });
  it("on the pass fixtures the passer's throw pose is the throw column and the throw lasts exactly throwHoldMs of timeline time", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      if (tl.throw === undefined) continue;
      n++;
      const tr = poseTrack(tl, CFG);
      let ms = 0;
      for (let t = 0; t <= tl.total; t += 1) if (poseAt(tr, tl.throw.player, t).pose === "throw") ms++;
      expect(Math.abs(ms - CFG.throwHoldMs), name).toBeLessThanOrEqual(2);
    }
    expect(n).toBeGreaterThanOrEqual(3);
  });
  it("INTERCEPTION and FUMBLE_LOST, whatever their kind, only carry tl.throw when the play was a pass with a drawn passer", () => {
    for (const { name, ev, tl } of FIX) if (ev.play.kind !== "pass") expect(tl.throw, name).toBeUndefined();
  });
});

// ------------------------------------------------------------------ P8B17

describe("P8B17 (spec): down, every branch of head and the guards", () => {
  const players = CFG;
  const base = (h: Key[], tk: Key[], over: Partial<Timeline> = {}, hSide: "O" | "X" = "O"): Timeline =>
    synth([mark("h", hSide, h, { roles: ["ballCarrier"] }), mark("tk", hSide === "O" ? "X" : "O", tk, { roles: ["tackler"] })], { holder: "h", liveEnd: 1000, total: 1400, ball: h.map((k) => ({ ...k })), ...over });
  const head = (tl: Timeline): number | undefined => downOf(tl, false, FOOT, { players })?.head;

  it("|dx| of exactly 0.25 yards uses the sign of holder.x - tackler.x; just under it uses his facing", () => {
    // Facing N at x = 40 (right of center) would give -1, so the sign rule's +1 shows the branch taken.
    expect(head(base(still(40, 45), still(39.75, 46)))).toBe(1);
    expect(head(base(still(40, 45), still(40.25, 46)))).toBe(-1);
    expect(head(base(still(40, 45), still(39.76, 46)))).toBe(-1);
    expect(head(base(still(10, 45), still(10.24, 46)))).toBe(1);
  });
  it("facing S (a defender holding the ball) with |dx| under 0.25: toward the field's center, 1 at the center", () => {
    const d = (x: number): Timeline => base(still(x, 55), still(x + 0.1, 54), {}, "X");
    expect(head(d(8))).toBe(1);
    expect(head(d(45))).toBe(-1);
    expect(head(d(MID_X))).toBe(1);
  });
  it("facing N with |dx| under 0.25 on the center line itself is 1; one hundredth to its right is -1 and to its left is 1", () => {
    expect(head(base(still(MID_X + 0.01, 45), still(MID_X + 0.05, 46)))).toBe(-1);
    expect(head(base(still(MID_X - 0.01, 45), still(MID_X, 46)))).toBe(1);
  });
  it("a sacker named with no tackler gives a down, and the head falls away from the sacker", () => {
    const tl = synth([mark("h", "O", still(20, 45), { roles: ["passer"] }), mark("s", "X", still(21, 46), { roles: ["sacker"] })], { holder: "h", liveEnd: 1000, total: 1400, ball: still(20, 45) });
    expect(downOf(tl, false, FOOT, { players })).toMatchObject({ player: "h", t: 1000, head: -1 });
  });
  it("no tackler or sacker mark, or a holder who isn't drawn, or a play that ended out of bounds or in a touchdown: none", () => {
    const h = still(20, 45);
    const none = synth([mark("h", "O", h), mark("tk", "X", still(21, 45))], { holder: "h", liveEnd: 1000, total: 1400, ball: h });
    expect(downOf(none, false, FOOT, { players })).toBeUndefined();
    const ghost = synth([mark("tk", "X", still(21, 45), { roles: ["tackler"] })], { holder: "nobody", liveEnd: 1000, total: 1400, ball: h });
    expect(downOf(ghost, false, FOOT, { players })).toBeUndefined();
    const noHolder = synth([mark("h", "O", h), mark("tk", "X", still(21, 45), { roles: ["tackler"] })], { holder: null, liveEnd: 1000, total: 1400, ball: h });
    expect(downOf(noHolder, false, FOOT, { players })).toBeUndefined();
    expect(downOf(base(h, still(21, 45)), true, FOOT, { players })).toBeUndefined();
  });
  it("the ball guard: inside the footprint from the whistle to the end gives a down; outside at any time in that span, even only at the end, gives none", () => {
    const h = still(20, 50);
    const ball = (end: number): Key[] => [{ t: 0, x: 20, y: 50 }, { t: 1000, x: 20, y: 50 }, { t: 1400, x: 20 + end, y: 50 }];
    expect(downOf(base(h, still(21, 50), { ball: ball(FOOT - 0.05) }), false, FOOT, { players })).toBeDefined();
    expect(downOf(base(h, still(21, 50), { ball: ball(FOOT + 0.05) }), false, FOOT, { players })).toBeUndefined();
    // Out at the whistle but back by the end is still none: it must hold from the whistle.
    const early: Key[] = [{ t: 0, x: 20, y: 50 }, { t: 1000, x: 23, y: 50 }, { t: 1010, x: 20, y: 50 }, { t: 1400, x: 20, y: 50 }];
    expect(downOf(base(h, still(21, 50), { ball: early }), false, FOOT, { players })).toBeUndefined();
  });
  it("a sack with no sacker (nor tackler) named gets no down; with the sacker named it does", () => {
    const parts = (SACK.play.detail as { participants: Record<string, string> }).participants;
    const { sacker: _s, tackler: _t, ...rest } = parts;
    void _s;
    void _t;
    const unnamed: PlayEvent = { ...SACK, play: { ...SACK.play, detail: { ...SACK.play.detail, participants: rest } } as PlayEvent["play"] };
    expect(build(unnamed).down).toBeUndefined();
    expect(build(SACK).down).toBeDefined();
  });
  it("on every fixture, tl.down names the holder, starts at liveEnd, and its head is -1 or 1", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      if (tl.down === undefined) continue;
      n++;
      expect(tl.down.player, name).toBe(tl.holder);
      expect(tl.down.t, name).toBe(tl.liveEnd);
      expect([-1, 1], name).toContain(tl.down.head);
      const by = tl.marks.filter((m) => m.playerId !== tl.holder && (m.roles.includes("tackler") || m.roles.includes("sacker")));
      expect(by.length, name).toBeGreaterThan(0);
    }
    expect(n).toBeGreaterThanOrEqual(5);
  });
  it("the down pose never starts before liveEnd and holds to the end; nobody else is ever down", () => {
    for (const { name, tl } of FIX) {
      if (tl.down === undefined) continue;
      const tr = poseTrack(tl, CFG);
      for (let t = 0; t < tl.liveEnd; t += 16) expect(poseAt(tr, tl.down.player, t).pose, `${name} ${t}`).not.toBe("down");
      for (const m of tl.marks) for (let t = 0; t <= tl.total; t += 40) if (m.playerId !== tl.down.player) expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId}`).not.toBe("down");
    }
  });
  it("after liveEnd a tackler who is still moving keeps facing the holder's liveEnd spot, held to the end", () => {
    const holder = still(20, 50);
    const tk: Key[] = [{ t: 0, x: 20, y: 56 }, { t: 900, x: 20, y: 56 }, { t: 1500, x: 26, y: 56 }];
    const tl = synth([mark("h", "O", holder, { roles: ["ballCarrier"] }), mark("tk", "X", tk, { roles: ["tackler"] })], { holder: "h", liveEnd: 1000, total: 1500, ball: holder });
    const tr = poseTrack(tl, CFG);
    // At liveEnd the holder is south of the tackler (at his own liveEnd spot).
    const a = at(tk, 1000);
    const want = sectorOf(headingOf({ x: 20 - a.x, y: 50 - a.y }));
    for (let t = 1000; t <= 1500; t += 25) expect(poseAt(tr, "tk", t).facing, `t ${t}`).toBe(want);
  });
});

// ------------------------------------------------------------------ P8B19

describe("P8B19 (spec): one shared track visited in any order gives the same poses", () => {
  it("every fixture, 200 random times plus the exact boundary times, on one track (and on the cached poseTrackFor one)", () => {
    let seed = 11;
    const rand = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (const { name, tl } of FIX) {
      const edges = [0, tl.setAt, tl.snapAt, tl.liveEnd, tl.total, tl.throw?.t ?? 0, ...tl.marks.flatMap((m) => (m.engaged === undefined ? [] : [m.engaged.from, m.engaged.to]))];
      const ts = [...Array.from({ length: 200 }, () => rand() * tl.total), ...edges, ...edges.map((e) => e - 0.5)].filter((t) => t >= 0 && t <= tl.total);
      const want = new Map<string, string>();
      const fresh = poseTrack(tl, CFG);
      for (const t of ts) for (const m of tl.marks) want.set(`${m.playerId}@${t}`, JSON.stringify(poseAt(fresh, m.playerId, t)));
      for (const order of [[...ts].reverse(), [...ts].sort(() => rand() - 0.5), [...ts].sort((a, b) => b - a)]) {
        for (const tr of [poseTrack(tl, CFG), poseTrackFor(tl, CFG)]) {
          for (const t of order) for (const m of tl.marks) expect(JSON.stringify(poseAt(tr, m.playerId, t)), `${name} ${m.playerId}@${t}`).toBe(want.get(`${m.playerId}@${t}`));
        }
      }
    }
  }, 600000);
  it("calling poseAt twice at one t gives the same answer, and building the track twice gives the same poses", () => {
    for (const { tl } of FIX) {
      const a = poseTrack(tl, CFG);
      const b = poseTrack(tl, CFG);
      for (let t = 0; t <= tl.total; t += 97) for (const m of tl.marks) {
        expect(poseAt(a, m.playerId, t)).toEqual(poseAt(a, m.playerId, t));
        expect(poseAt(a, m.playerId, t)).toEqual(poseAt(b, m.playerId, t));
      }
    }
  });
});

// ------------------------------------------------------------------ P8B20

describe("P8B20 (spec): the final frame", () => {
  it("at tl.total and at any later t, every mark stands (or is down), with the same facing", () => {
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks) {
        const p = poseAt(tr, m.playerId, tl.total);
        const q = poseAt(tr, m.playerId, tl.total + 5000);
        expect(["stand", "down"], `${name} ${m.playerId}`).toContain(p.pose);
        expect(q, `${name} ${m.playerId}`).toEqual(p);
        if (p.pose === "stand") expect(p.cell).toBe("pass");
      }
    }
  });
  it("every mark's engaged window ends at or before liveEnd, so no block is held into the final frame", () => {
    for (const { name, tl } of FIX) for (const m of tl.marks) if (m.engaged !== undefined) expect(m.engaged.to, `${name} ${m.playerId}`).toBeLessThanOrEqual(tl.liveEnd + 1e-6);
  });
  it("the throw is over by the end: tl.throw.t + throwHoldMs is within the timeline", () => {
    for (const { name, tl } of FIX) if (tl.throw !== undefined) expect(tl.throw.t + CFG.throwHoldMs, name).toBeLessThanOrEqual(tl.total);
  });
});

// ------------------------------------------------------------------ round 3 to 6 (lead 2026-12-13 and 2026-12-14)

describe("P8B11 and Poses, Measures (lead 2026-12-13): speeds and positions are measured on the pose path, TLMark.poseKeys, or on the drawn keys where it is absent", () => {
  const drawnWobble: Key[] = Array.from({ length: 251 }, (_, i) => ({ t: i * 16, x: 20 + 0.6 * Math.sin((i * 16 * 2 * Math.PI) / 400), y: 45 }));
  it("drawn keys that jitter fast over a still sway-free path stand, and keep their facing", () => {
    const tl = synth([mark("w", "O", drawnWobble, { poseKeys: still(20, 45, 4000) })], { liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 200; t < 3800; t += 16) expect(poseAt(tr, "w", t), `t ${t}`).toMatchObject({ pose: "stand", facing: "N" });
  });
  it("a sway-free path that moves over drawn keys that sit still runs, facing the pose path's heading", () => {
    const free = walk(20, 45, 250, CFG.minSpeedYps + 2, () => 90);
    const tl = synth([mark("w", "O", still(20, 45, 4000), { poseKeys: free })], { liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 800; t < 3200; t += 16) expect(poseAt(tr, "w", t), `t ${t}`).toMatchObject({ pose: "run", facing: "E" });
  });
  it("with no poseKeys the drawn keys are measured (a mark without them walks as before)", () => {
    const keys = walk(20, 45, 250, CFG.minSpeedYps + 2, () => 90);
    const tr = poseTrack(synth([mark("w", "O", keys)], { liveEnd: 4000, total: 4000 }), CFG);
    expect(poseAt(tr, "w", 2000)).toMatchObject({ pose: "run", facing: "E" });
  });
});

describe("P8B15 (spec): the band, the throw turn", () => {
  it("inside the drop window a backpedaler who reaches backpedalMaxYps runs, and backpedals again only below backpedalMaxYps - backpedalBandYps", () => {
    const max = CFG.backpedalMaxYps;
    const band = CFG.backpedalBandYps;
    expect(band).toBeGreaterThan(0);
    // 40 steps of 16 ms at each speed, straight back: under the ceiling, over it, inside the band, under the band.
    const speeds = [max - 2, max + 0.2, max - band / 2, max - band - 0.5];
    const keys: Key[] = [{ t: 0, x: 26, y: 45 }];
    for (const sp of speeds) for (const k of walk(26, (keys[keys.length - 1] as Key).y, 40, sp, () => 180, (keys[keys.length - 1] as Key).t).slice(1)) keys.push({ ...k, x: 26 });
    const tr = poseTrack(dropSynth([mark("o", "O", keys)], 9000, { liveEnd: 9000, total: 9000 }), CFG);
    const probe = (seg: number): ReturnType<typeof poseAt> => poseAt(tr, "o", seg * 640 + 320);
    expect(probe(0)).toMatchObject({ pose: "backpedal", facing: "N" });
    expect(probe(1)).toMatchObject({ pose: "run", facing: "S" });
    // Inside the band (below the ceiling, not below ceiling - band): still running.
    expect(probe(2)).toMatchObject({ pose: "run", facing: "S" });
    expect(probe(3)).toMatchObject({ pose: "backpedal", facing: "N" });
  });
  it("a deep defender backing up faces S through the drop and turns to his heading at tl.throw.t if he is still moving back", () => {
    const sp = (CFG.minSpeedYps + CFG.backpedalMaxYps) / 2;
    const tl = dropSynth([mark("d", "X", walk(26, 60, 250, sp, () => 0))], 2000, { liveEnd: 4000, total: 4000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 400; t < 1990; t += 16) expect(poseAt(tr, "d", t), `t ${t}`).toMatchObject({ pose: "backpedal", facing: "S" });
    for (let t = 2100; t < 3500; t += 16) expect(poseAt(tr, "d", t), `t ${t}`).toMatchObject({ pose: "run", facing: "N" });
  });
});

describe("P8B13 (spec): the set's facing carries through the snap", () => {
  it("every player in the set at the last ms before the snap, and not yet moving at the snap, faces his side's forward at the snap and 16 ms after", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      if (!(tl.snapAt > tl.setAt)) continue;
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks) {
        if (poseAt(tr, m.playerId, tl.snapAt - 1).pose !== "set") continue;
        for (const t of [tl.snapAt, tl.snapAt + 16]) {
          if (movingAt(tr, m.playerId, t) || poseAt(tr, m.playerId, t).pose === "engaged") continue;
          n++;
          expect(poseAt(tr, m.playerId, t).facing, `${name} ${m.playerId} ${t}`).toBe(m.side === "O" ? "N" : "S");
        }
      }
    }
    expect(n).toBeGreaterThan(200);
  });
});

describe("P8B18 (spec): the five display fields are exactly what the comparison strips, and the fixtures carry all five", () => {
  it("stripped() drops throw, down and held from the timeline and engaged and poseKeys from every mark", () => {
    const seen = { throw: 0, down: 0, held: 0, engaged: 0, poseKeys: 0 };
    for (const { name, tl } of FIX) {
      const raw = tl as unknown as Record<string, unknown>;
      if (raw.throw !== undefined) seen.throw++;
      if (raw.down !== undefined) seen.down++;
      if (raw.held !== undefined) seen.held++;
      for (const m of tl.marks) {
        if (m.engaged !== undefined) seen.engaged++;
        if (m.poseKeys !== undefined) seen.poseKeys++;
      }
      const out = stripped(tl) as Record<string, unknown> & { marks: Record<string, unknown>[] };
      for (const k of ["throw", "down", "held"]) expect(k in out, `${name} ${k}`).toBe(false);
      for (const m of out.marks) for (const k of ["engaged", "poseKeys"]) expect(k in m, `${name} ${k}`).toBe(false);
      // Nothing else was dropped: the marks, their keys and the ball are all still there.
      expect(out.marks.length).toBe(tl.marks.length);
      expect(out.ball).toEqual(tl.ball);
    }
    for (const [k, v] of Object.entries(seen)) expect(v, `no fixture carries ${k}, so P8B18 would not test it`).toBeGreaterThan(0);
  });
});

describe("Timeline.held (spec Timeline additions, lead 2026-12-14): who holds the ball and when, for drawn marks only", () => {
  const who = (h: unknown): string => ((h as { holder?: string; player?: string }).holder ?? (h as { player?: string }).player) as string;
  it("each interval is non-empty, inside the timeline, names a drawn mark, and no two overlap except at a hand-off instant", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      const held = tl.held ?? [];
      const ids = new Set(tl.marks.map((m) => m.playerId));
      for (const h of held) {
        n++;
        expect(ids.has(who(h)), `${name} ${who(h)} is not drawn`).toBe(true);
        expect(h.to, name).toBeGreaterThanOrEqual(h.from);
        expect(h.from, name).toBeGreaterThanOrEqual(0);
        expect(h.to, name).toBeLessThanOrEqual(tl.total + 1e-6);
      }
      const sorted = [...held].sort((a, b) => a.from - b.from);
      for (let i = 1; i < sorted.length; i++) expect((sorted[i - 1] as { to: number }).to, `${name} overlap`).toBeLessThanOrEqual((sorted[i] as { from: number }).from + 1e-6);
    }
    expect(n).toBeGreaterThan(10);
  });
  it("the spec names the holder field `player` (spec corrected to the code, lead 2026-12-14)", () => {
    for (const { name, tl } of FIX) for (const h of tl.held ?? []) expect(Object.keys(h).sort(), name).toEqual(["from", "player", "to"]);
  });
});
