// Engineer's tests for the pixel players' poses and the timeline's display fields
// (docs/specs/m2-8bit-players.md, P8B9, P8B10, P8B12 to P8B20). Synthetic keys for the rules, the
// fixtures for the timeline fields. P8B11 (the idle sway on sample S) is in player-poses-sway.test.ts.
// test-writer's spec tests are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { MID_X, type Key } from "../src/ui/motion";
import { angleBetween, dropWindowAt, headingOf, movingAt, poseAt, poseTrack, sectorOf, velocityAt, type Facing4, type PoseCell } from "../src/ui/poses";
import { parseMotion, parseTemplates, type PlayersCfg } from "../src/ui/templates";
import { at, downOf, timeline, type Timeline, type TLMark } from "../src/ui/timeline";
import { ALL_FIXTURES, INCOMPLETE, KICKOFF_RETURN, KNEEL, PUNT_RETURNED, RUN, RUN_OUT_OF_BOUNDS, SACK, TOUCHDOWN } from "./fixtures";
import { digests } from "./p8b18-timeline.capture";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const CFG: PlayersCfg = motion.players;
const ctx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const build = (ev: PlayEvent): Timeline => timeline({ event: ev, runoffSeconds: 0, human: "offense", ownStart: "lined" }, templates, ctx);
const FIX = Object.entries(ALL_FIXTURES).map(([name, ev]) => ({ name, ev, tl: build(ev) }));
const tlOf = (name: string): Timeline => (FIX.find((f) => f.name === name) as { tl: Timeline }).tl;

// ---------------------------------------------------------------- synthetic timelines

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
const facingsOver = (tl: Timeline, id: string, ts: number[]): Facing4[] => {
  const tr = poseTrack(tl, CFG);
  return ts.map((t) => poseAt(tr, id, t).facing);
};
const sampleTimes = (n: number, step = 16): number[] => Array.from({ length: n }, (_, i) => i * step);

describe("P8B9: four sectors with hysteresis, on synthetic keys", () => {
  it("a straight run at 30 degrees shows N; one at 60 degrees shows E", () => {
    const a = synth([mark("a", "O", walk(20, 40, 40, 6, () => 30))]);
    expect(new Set(facingsOver(a, "a", sampleTimes(40).slice(1)))).toEqual(new Set(["N"]));
    const b = synth([mark("b", "O", walk(20, 40, 40, 6, () => 60))]);
    expect(facingsOver(b, "b", sampleTimes(40).slice(1)).every((f) => f === "E")).toBe(true);
  });

  it("a 45 degree run that starts from N stays N, and one that starts from E stays E", () => {
    // From N: he faces up at the set (below the line), then runs at 45.
    const n = synth([mark("n", "O", walk(20, 40, 60, 6, () => 45))]);
    expect(new Set(facingsOver(n, "n", sampleTimes(60)))).toEqual(new Set(["N"]));
    // From E: 90 first (turns E), then 45.
    const e = synth([mark("e", "O", walk(20, 40, 80, 6, (i) => (i < 20 ? 90 : 45)))]);
    const f = facingsOver(e, "e", sampleTimes(80));
    expect(f.slice(5).every((x) => x === "E")).toBe(true);
  });

  it("a curve from 0 to 90 turns E only once the heading passes 55, and a curve back turns N only below 35", () => {
    const up = (i: number): number => Math.min(90, i * 1);
    const tl = synth([mark("c", "O", walk(20, 40, 100, 6, up))]);
    const tr = poseTrack(tl, CFG);
    const m = tl.marks[0] as TLMark;
    let turned = false;
    for (let i = 0; i < 100; i++) {
      const t = i * 16;
      const h = headingOf(velocityAt(m.keys, t));
      const f = poseAt(tr, "c", t).facing;
      if (!turned && f === "E") {
        turned = true;
        expect(h).toBeGreaterThan(55);
        expect(headingOf(velocityAt(m.keys, t - 16))).toBeLessThanOrEqual(55);
      }
      if (!turned) expect(f).toBe("N");
    }
    expect(turned).toBe(true);
    // And back: from 90 down to 0.
    const down = (i: number): number => Math.max(0, 90 - i);
    const tl2 = synth([mark("d", "O", walk(20, 40, 100, 6, (i) => (i < 10 ? 90 : down(i - 10))))]);
    const tr2 = poseTrack(tl2, CFG);
    const m2 = tl2.marks[0] as TLMark;
    let back = false;
    for (let i = 12; i < 110; i++) {
      const t = i * 16;
      const f = poseAt(tr2, "d", t).facing;
      const h = headingOf(velocityAt(m2.keys, t));
      if (!back && f === "N") {
        back = true;
        expect(h).toBeLessThan(35);
        expect(headingOf(velocityAt(m2.keys, t - 16))).toBeGreaterThanOrEqual(35);
      }
      if (!back) expect(f).toBe("E");
    }
    expect(back).toBe(true);
  });
});

describe("P8B10: before his first move, toward the line of scrimmage", () => {
  it("below the line faces N, above faces S, exactly on it his side's forward", () => {
    const still = (x: number, y: number): Key[] => [{ t: 0, x, y }, { t: 900, x, y }];
    const tl = synth([mark("below", "X", still(10, 45)), mark("above", "O", still(12, 55)), mark("onO", "O", still(14, 50)), mark("onX", "X", still(16, 50))]);
    const tr = poseTrack(tl, CFG);
    expect(poseAt(tr, "below", 0).facing).toBe("N");
    expect(poseAt(tr, "above", 0).facing).toBe("S");
    expect(poseAt(tr, "onO", 0).facing).toBe("N");
    expect(poseAt(tr, "onX", 0).facing).toBe("S");
  });
  it("on every fixture each player faces the line from t = 0 until he first moves (or a named fact turns him)", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks) {
        const y = (m.keys[0] as Key).y;
        const want = y < tl.los ? "N" : y > tl.los ? "S" : m.side === "O" ? "N" : "S";
        for (let t = 0; t <= tl.total; t += CFG.facingStepMs) {
          const v = velocityAt(m.keys, t);
          const p = poseAt(tr, m.playerId, t);
          if (Math.hypot(v.x, v.y) >= CFG.minSpeedYps || p.pose === "engaged" || p.pose === "throw" || p.pose === "down" || t >= tl.liveEnd) break;
          n++;
          expect(p.facing, `${name} ${m.playerId} ${t}`).toBe(want);
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
  });
});

describe("P8B12: the run index comes from distance only", () => {
  const CYCLE: PoseCell[] = ["runA", "pass", "runB", "pass"];
  it("floor(dist / strideYards) mod 4 over (runA, pass, runB, pass)", () => {
    const keys = walk(20, 40, 120, 5, () => 0);
    const tl = synth([mark("r", "O", keys)]);
    const tr = poseTrack(tl, CFG);
    for (let t = 0; t < 120 * 16; t += 7) {
      const dist = at(keys, t).y - 40;
      const p = poseAt(tr, "r", t);
      expect(p.pose).toBe("run");
      expect(p.cell).toBe(CYCLE[Math.floor(dist / CFG.strideYards + 1e-9) % 4]);
    }
  });
  it("poseAt takes (track, playerId, t) only, and two timelines with the same keys give the same pose at the same t", () => {
    expect(poseAt.length).toBe(3);
    const a = synth([mark("r", "O", walk(20, 40, 80, 7, (i) => i * 2))]);
    const b = synth([mark("r", "O", walk(20, 40, 80, 7, (i) => i * 2))]);
    const ta = poseTrack(a, CFG);
    const tb = poseTrack(b, CFG);
    for (let t = 0; t < 1300; t += 5) expect(poseAt(ta, "r", t)).toEqual(poseAt(tb, "r", t));
  });
});

describe("P8B13: set only from the set to the snap", () => {
  it("a still player is set exactly in [setAt, snapAt), standing before and after", () => {
    const tl = synth([mark("s", "O", [{ t: 0, x: 20, y: 45 }, { t: 2000, x: 20, y: 45 }])], { setAt: 300, snapAt: 700, liveEnd: 2000, total: 2000 });
    const tr = poseTrack(tl, CFG);
    for (let t = 0; t <= 2000; t += 10) expect(poseAt(tr, "s", t).pose).toBe(t >= 300 && t < 700 ? "set" : "stand");
  });
  it("on every fixture no player is ever set at or after the snap", () => {
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (let t = tl.snapAt; t <= tl.total; t += 16) for (const m of tl.marks) expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId} ${t}`).not.toBe("set");
    }
  });
});

describe("P8B14: engaged", () => {
  it("on RUN, each engaged lineman is engaged exactly inside his window, facing his partner's drawn position", () => {
    const tl = tlOf("RUN");
    const tr = poseTrack(tl, CFG);
    const engaged = tl.marks.filter((m) => m.engaged !== undefined);
    expect(engaged.length).toBeGreaterThan(0);
    for (const m of engaged) {
      const e = m.engaged as NonNullable<TLMark["engaged"]>;
      for (let t = 0; t <= tl.total; t += 8) {
        const p = poseAt(tr, m.playerId, t);
        const inside = t >= e.from && t < e.to;
        if (tl.down?.player === m.playerId && t >= tl.down.t) continue;
        expect(p.pose === "engaged", `${m.playerId} at ${t}`).toBe(inside);
        if (!inside) continue;
        expect(["engaged1", "engaged2"]).toContain(p.cell);
        const partner = tl.marks.find((x) => x.playerId === e.partner);
        if (partner === undefined) expect(p.facing).toBe(m.side === "O" ? "N" : "S");
        else {
          const a = at(m.keys, t);
          const b = at(partner.keys, t);
          if (Math.hypot(b.x - a.x, b.y - a.y) >= 0.05) expect(p.facing).toBe(sectorOf(headingOf({ x: b.x - a.x, y: b.y - a.y })));
        }
      }
    }
  });
  it("with partner null he faces his side's forward; a pair the keys hold still stays on engaged1", () => {
    const still = (x: number, y: number): Key[] => [{ t: 0, x, y }, { t: 1000, x, y }];
    const tl = synth([
      mark("o", "O", still(20, 49), { engaged: { from: 100, to: 900, partner: null } }),
      mark("x", "X", still(20, 51), { engaged: { from: 100, to: 900, partner: null } }),
      mark("ho", "O", still(30, 49), { engaged: { from: 100, to: 900, partner: "hx" } }),
      mark("hx", "X", still(31, 51), { engaged: { from: 100, to: 900, partner: "ho" } }),
    ]);
    const tr = poseTrack(tl, CFG);
    for (let t = 100; t < 900; t += 10) {
      expect(poseAt(tr, "o", t)).toMatchObject({ facing: "N", pose: "engaged", cell: "engaged1" });
      expect(poseAt(tr, "x", t)).toMatchObject({ facing: "S", pose: "engaged", cell: "engaged1" });
      expect(poseAt(tr, "ho", t).cell).toBe("engaged1");
      expect(poseAt(tr, "hx", t).cell).toBe("engaged1");
      expect(poseAt(tr, "ho", t).facing).toBe("N");
      expect(poseAt(tr, "hx", t).facing).toBe("S");
    }
  });
  it("TLMark.engaged equals nat.engaged (window and partner) wherever nat is present, on every fixture", () => {
    let n = 0;
    for (const { name, tl } of FIX)
      for (const m of tl.marks) {
        if (m.nat === undefined) continue;
        const ne = m.nat.engaged;
        if (ne === undefined) expect(m.engaged, `${name} ${m.playerId}`).toBeUndefined();
        else {
          n++;
          expect(m.engaged, `${name} ${m.playerId}`).toEqual({ from: ne.from, to: ne.to, partner: ne.partner });
        }
      }
    expect(n).toBeGreaterThan(50);
  });
  it("kick-return blocks get it too", () => {
    const tl = tlOf("KICKOFF_RETURN");
    const blockers = new Set(tl.kickReturn?.blocks.map((b) => b.blocker));
    expect(blockers.size).toBeGreaterThan(0);
    for (const id of blockers) expect(tl.marks.find((m) => m.playerId === id)?.engaged, id).toBeDefined();
  });
});

describe("P8B15: backpedal", () => {
  it("on the dropback passes, the QB faces N from the snap to the throw, and while he drops it is the run grids in reverse", () => {
    for (const name of ["COMPLETE", "INCOMPLETE", "INTERCEPTION"]) {
      const tl = tlOf(name);
      const th = tl.throw as NonNullable<Timeline["throw"]>;
      const qb = tl.marks.find((m) => m.playerId === th.player) as TLMark;
      const tr = poseTrack(tl, CFG);
      let dropped = 0;
      for (let t = tl.snapAt; t < th.t; t += 8) {
        const p = poseAt(tr, qb.playerId, t);
        expect(p.facing, `${name} ${t}`).toBe("N");
        const v = velocityAt(qb.keys, t);
        const s = Math.hypot(v.x, v.y);
        if (s >= CFG.minSpeedYps && angleBetween(headingOf(v), 180) <= CFG.backpedalDeg) {
          dropped++;
          expect(p.pose, `${name} ${t}`).toBe("backpedal");
        }
      }
      expect(dropped, name).toBeGreaterThan(10);
    }
  });
  it("a deep defender dropping under backpedalMaxYps faces S during the drop (INCOMPLETE, A-CB1)", () => {
    const tl = tlOf("INCOMPLETE");
    const cb = tl.marks.find((m) => m.playerId === "A-CB1") as TLMark;
    const tr = poseTrack(tl, CFG);
    let n = 0;
    // On the facing samples (poseTrack's step), where the sampled facing is the rule's at t.
    for (let t = Math.ceil(tl.snapAt / CFG.facingStepMs) * CFG.facingStepMs; t < tl.snapAt + 1200; t += CFG.facingStepMs) {
      const v = velocityAt(cb.keys, t);
      const s = Math.hypot(v.x, v.y);
      if (s < CFG.minSpeedYps || angleBetween(headingOf(v), 0) > CFG.backpedalDeg) continue;
      n++;
      expect(s).toBeLessThan(CFG.backpedalMaxYps);
      expect(poseAt(tr, cb.playerId, t)).toMatchObject({ facing: "S", pose: "backpedal" });
    }
    expect(n).toBeGreaterThan(10);
  });
  it("a mover going backward at backpedalMaxYps or more, inside the drop window, faces his heading and runs", () => {
    // Setup (P8B15 as rewritten, pose rulings 1 and 2): a pass play's drop window (a still passer, the
    // throw at 6000 ms) and 4 s walks; the probes start 1000 ms in, poseWindowMs / 2 from the keys' start.
    const qb = mark("qb", "O", [{ t: 0, x: 26, y: 45 }, { t: 6000, x: 26, y: 45 }], { position: "QB", roles: ["passer"] });
    const tl = synth([mark("o", "O", walk(20, 60, 250, CFG.backpedalMaxYps + 0.5, () => 180)), mark("x", "X", walk(30, 10, 250, CFG.backpedalMaxYps, () => 0)), qb], { throw: { player: "qb", t: 6000, to: { x: 26, y: 70 } } });
    const tr = poseTrack(tl, CFG);
    for (let t = 1000; t < 3000; t += 16) {
      expect(dropWindowAt(tl, t)).toBe(true);
      expect(poseAt(tr, "o", t)).toMatchObject({ facing: "S", pose: "run" });
      expect(poseAt(tr, "x", t)).toMatchObject({ facing: "N", pose: "run" });
    }
  });
  it("no mark is ever in backpedal outside the drop window: on every run, kick and return fixture, and after the throw (P8B15 as rewritten, lead 2026-12-13)", () => {
    let outside = 0;
    let backMovers = 0;
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks)
        for (let t = 0; t <= tl.total; t += 8) {
          if (dropWindowAt(tl, t)) continue;
          outside++;
          const p = poseAt(tr, m.playerId, t);
          expect(p.pose, `${name} ${m.playerId} ${t}`).not.toBe("backpedal");
          const v = velocityAt(m.keys, t);
          if (movingAt(tr, m.playerId, t) && angleBetween(headingOf(v), m.side === "O" ? 180 : 0) <= CFG.backpedalDeg && p.pose === "run") backMovers++;
        }
      // Runs, kicks and returns have no window at all.
      if (!tl.marks.some((m) => m.roles.includes("passer"))) for (let t = 0; t <= tl.total; t += 50) expect(dropWindowAt(tl, t), name).toBe(false);
    }
    expect(outside).toBeGreaterThan(10000);
    // Backward movers outside the window run (they turn): there are some on the fixtures.
    expect(backMovers).toBeGreaterThan(50);
  });
  it("a DL chasing a long run back up the field faces N, and a kick-return blocker running back to his wall faces his heading (TOUCHDOWN, KICKOFF_RETURN)", () => {
    for (const name of ["TOUCHDOWN", "KICKOFF_RETURN"]) {
      const tl = tlOf(name);
      const tr = poseTrack(tl, CFG);
      let n = 0;
      for (const m of tl.marks) {
        if (name === "TOUCHDOWN" && !(m.side === "X" && m.position === "DL")) continue;
        // Sustained backward runs: 200 ms or more moving back within 30 degrees of straight back.
        let held = 0;
        for (let t = tl.snapAt; t < tl.liveEnd; t += CFG.facingStepMs) {
          const v = velocityAt(m.keys, t);
          const back = movingAt(tr, m.playerId, t) && angleBetween(headingOf(v), m.side === "O" ? 180 : 0) <= 30;
          held = back ? held + CFG.facingStepMs : 0;
          const p = poseAt(tr, m.playerId, t);
          if (held < 200 || p.pose !== "run") continue;
          n++;
          expect(p.facing, `${name} ${m.playerId} ${t}`).toBe(m.side === "O" ? "S" : "N");
        }
      }
      expect(n, name).toBeGreaterThan(5);
    }
  });
  it("no receiver running his route forward (upfield) is ever in backpedal, on every pass fixture (a comeback's backward steps may be)", () => {
    let n = 0;
    for (const { name, tl } of FIX) {
      if (tl.throw === undefined) continue;
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks.filter((x) => x.side === "O" && (x.position === "WR" || x.position === "TE")))
        for (let t = tl.snapAt; t < tl.throw.t; t += 8) {
          const v = velocityAt(m.keys, t);
          if (Math.hypot(v.x, v.y) < CFG.minSpeedYps || angleBetween(headingOf(v), 0) >= 90) continue;
          n++;
          expect(poseAt(tr, m.playerId, t).pose, `${name} ${m.playerId} ${t}`).toBe("run");
        }
    }
    expect(n).toBeGreaterThan(300);
  });
});

describe("P8B16: throw", () => {
  it("on every pass fixture with a passer, tl.throw names the passer mark, the ball path's start and its last point", () => {
    let n = 0;
    for (const { name, ev, tl } of FIX) {
      const passer = tl.marks.find((m) => m.roles.includes("passer"));
      const flight = tl.paths.find((p) => p.kind === "ball");
      if (ev.play.kind !== "pass" || passer === undefined) {
        if (ev.play.kind !== "pass") expect(tl.throw, name).toBeUndefined();
        continue;
      }
      n++;
      expect(flight, name).toBeDefined();
      const f = flight as NonNullable<typeof flight>;
      expect(tl.throw, name).toEqual({ player: passer.playerId, t: f.start, to: f.points[f.points.length - 1] });
    }
    expect(n).toBeGreaterThanOrEqual(3);
  });
  it("the passer is in throw for [t, t + throwHoldMs), facing the sector toward `to`", () => {
    for (const { name, tl } of FIX) {
      const th = tl.throw;
      if (th === undefined) continue;
      const tr = poseTrack(tl, CFG);
      const qb = tl.marks.find((m) => m.playerId === th.player) as TLMark;
      const from = at(qb.keys, th.t);
      const want = sectorOf(headingOf({ x: th.to.x - from.x, y: th.to.y - from.y }));
      for (let t = th.t - 40; t < th.t + CFG.throwHoldMs + 40; t += 4) {
        const p = poseAt(tr, th.player, t);
        const inside = t >= th.t && t < th.t + CFG.throwHoldMs;
        expect(p.pose === "throw", `${name} ${t}`).toBe(inside);
        if (inside) expect(p.facing).toBe(want);
      }
    }
  });
  it("tl.throw is absent on run, sack, kick, kneel and spike plays", () => {
    const spike: PlayEvent = { ...KNEEL, play: { ...KNEEL.play, kind: "spike" } as PlayEvent["play"], offense: { ...KNEEL.offense, call: "spike" } };
    for (const ev of [RUN, SACK, KICKOFF_RETURN, PUNT_RETURNED, KNEEL, spike]) expect(build(ev).throw, ev.play.kind).toBeUndefined();
  });
});

describe("P8B17: down", () => {
  it("present on a tackled run in the field of play and on a sack with a sacker named, from liveEnd", () => {
    for (const ev of [RUN, SACK]) {
      const tl = build(ev);
      expect(tl.down, ev.play.kind).toBeDefined();
      expect(tl.down?.player).toBe(tl.holder);
      expect(tl.down?.t).toBe(tl.liveEnd);
      const tr = poseTrack(tl, CFG);
      expect(poseAt(tr, tl.holder as string, tl.liveEnd - 1).pose).not.toBe("down");
      for (let t = tl.liveEnd; t <= tl.total; t += 50) expect(poseAt(tr, tl.holder as string, t)).toMatchObject({ pose: "down", cell: "down", downHead: tl.down?.head });
    }
  });
  it("absent on a run out of bounds, a touchdown, an incompletion, a kneel and a tackle with no tackler named", () => {
    const parts = (RUN.play.detail as { participants: Record<string, string> }).participants;
    const { tackler: _t, ...noTackler } = parts;
    void _t;
    const unnamed: PlayEvent = { ...RUN, play: { ...RUN.play, detail: { ...RUN.play.detail, participants: noTackler } } as PlayEvent["play"] };
    for (const ev of [RUN_OUT_OF_BOUNDS, TOUCHDOWN, INCOMPLETE, KNEEL, unnamed]) expect(build(ev).down).toBeUndefined();
  });
  it("head: one case for each branch of the rule", () => {
    const players = CFG;
    const still = (x: number, y: number): Key[] => [{ t: 0, x, y }, { t: 1000, x, y }];
    const base = (h: Key[], tk: Key[]): Timeline =>
      synth([mark("h", "O", h, { roles: ["ballCarrier"] }), mark("tk", "X", tk, { roles: ["tackler"] })], { holder: "h", liveEnd: 1000, total: 1400, ball: h.map((k) => ({ ...k })) });
    // |dx| >= 0.25: away from the tackler.
    expect(downOf(base(still(20, 50), still(21, 50)), false, 0.7, { players })?.head).toBe(-1);
    expect(downOf(base(still(21, 50), still(20, 50)), false, 0.7, { players })?.head).toBe(1);
    // |dx| < 0.25: his facing at the whistle, E (he ran right) is 1, W is -1.
    const right = walk(10, 50, 50, 5, () => 90, 200);
    const left = walk(30, 50, 50, 5, () => 270, 200);
    expect(downOf(base(right, still(at(right, 1000).x + 0.1, 51)), false, 0.7, { players })?.head).toBe(1);
    expect(downOf(base(left, still(at(left, 1000).x - 0.1, 51)), false, 0.7, { players })?.head).toBe(-1);
    // Facing N or S: toward the field's center, 1 at the center.
    expect(downOf(base(still(10, 45), still(10.1, 46)), false, 0.7, { players })?.head).toBe(1);
    expect(downOf(base(still(40, 45), still(40.1, 46)), false, 0.7, { players })?.head).toBe(-1);
    expect(downOf(base(still(MID_X, 45), still(MID_X + 0.1, 46)), false, 0.7, { players })?.head).toBe(1);
    // Out of bounds or a touchdown: none.
    expect(downOf(base(still(20, 50), still(21, 50)), true, 0.7, { players })).toBeUndefined();
  });
  it("on RUN the head is the sign of holder.x - tackler.x at liveEnd", () => {
    const tl = tlOf("RUN");
    const h = tl.marks.find((m) => m.playerId === tl.holder) as TLMark;
    const tk = tl.marks.find((m) => m.playerId === tl.tackler) as TLMark;
    const dx = at(h.keys, tl.liveEnd).x - at(tk.keys, tl.liveEnd).x;
    if (Math.abs(dx) >= 0.25) expect(tl.down?.head).toBe(dx > 0 ? 1 : -1);
  });
  it("after liveEnd the tackler or sacker faces the holder", () => {
    for (const name of ["RUN", "SACK", "COMPLETE", "HOLDING_ON_RUN", "STANDOUT_RUN"]) {
      const tl = tlOf(name);
      const tr = poseTrack(tl, CFG);
      const h = tl.marks.find((m) => m.playerId === tl.holder) as TLMark;
      for (const m of tl.marks.filter((x) => x.playerId !== tl.holder && (x.roles.includes("tackler") || x.roles.includes("sacker")))) {
        const a = at(m.keys, tl.liveEnd);
        const b = at(h.keys, tl.liveEnd);
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) continue;
        const want = sectorOf(headingOf({ x: b.x - a.x, y: b.y - a.y }));
        for (let t = tl.liveEnd; t <= tl.total; t += 25) expect(poseAt(tr, m.playerId, t).facing, `${name} ${m.playerId} ${t}`).toBe(want);
      }
    }
  });
  it("(art-director) on every fixture with tl.down, the ball stays inside the holder's footprint from tl.down.t to total", () => {
    const R = templates.field.markYards / 2;
    let n = 0;
    for (const { name, tl } of FIX) {
      if (tl.down === undefined) continue;
      n++;
      const h = tl.marks.find((m) => m.playerId === tl.down?.player) as TLMark;
      for (let t = tl.down.t; t <= tl.total; t += 10) {
        const b = at(tl.ball, t);
        const p = at(h.keys, t);
        expect(Math.hypot(b.x - p.x, b.y - p.y), `${name} ${t}`).toBeLessThanOrEqual(R + 1e-9);
      }
    }
    expect(n).toBeGreaterThanOrEqual(5);
  });
  it("a holder whose ball isn't on him at the whistle gets no down", () => {
    const still = (x: number, y: number): Key[] => [{ t: 0, x, y }, { t: 1000, x, y }];
    const tl = synth([mark("h", "O", still(20, 50), { roles: ["ballCarrier"] }), mark("tk", "X", still(21, 50), { roles: ["tackler"] })], { holder: "h", liveEnd: 1000, total: 1400, ball: [{ t: 0, x: 20, y: 50 }, { t: 1200, x: 23, y: 50 }] });
    expect(downOf(tl, false, 0.7, { players: CFG })).toBeUndefined();
  });
});

describe("P8B18: the three display fields move nothing", () => {
  it("with engaged, throw and down stripped, every fixture's timeline hashes as before this change", () => {
    const before = read("packages/app/test/p8b18-timeline.before.json") as Record<string, string>;
    expect(digests()).toEqual(before);
  }, 60000);
});

describe("P8B19: poseAt is the same in any visiting order", () => {
  it("for every fixture and 200 random times: in order, reversed, shuffled", () => {
    let seed = 7;
    const rand = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (const { name, tl } of FIX) {
      const ts = Array.from({ length: 200 }, () => rand() * tl.total).sort((a, b) => a - b);
      const shuffled = [...ts].sort(() => rand() - 0.5);
      const visit = (order: number[]): Map<string, string> => {
        const tr = poseTrack(tl, CFG);
        const out = new Map<string, string>();
        for (const t of order) for (const m of tl.marks) out.set(`${m.playerId}@${t}`, JSON.stringify(poseAt(tr, m.playerId, t)));
        return out;
      };
      const a = visit(ts);
      expect(visit([...ts].reverse()), name).toEqual(a);
      expect(visit(shuffled), name).toEqual(a);
    }
  });
});

describe("P8B20 (poses): the final frame", () => {
  it("at total nobody runs, backpedals, is engaged or throws, and the holder is down exactly when tl.down is present", () => {
    for (const { name, tl } of FIX) {
      const tr = poseTrack(tl, CFG);
      for (const m of tl.marks) {
        const p = poseAt(tr, m.playerId, tl.total);
        expect(["stand", "down"], `${name} ${m.playerId}`).toContain(p.pose);
        expect(p.pose === "down", `${name} ${m.playerId}`).toBe(tl.down?.player === m.playerId);
      }
    }
  });
});

