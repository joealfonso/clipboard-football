// Engineer's test for P8B11 on sample S (docs/specs/m2-8bit-players.md): the idle sway never shows
// as a run. A window is "sway only" for a mark when the same play built with the sway off
// (natural.idle.swayYards 0) has him still for 150 ms either side and the drawn mark stays within
// 0.2 yd of that still spot. His engaged window is left out: P8B14 holds a blocker in the engaged
// pose while he stands, which is a named fact, not motion.
//
// Added for P8B11 and P8B15 as the lead rewrote them (2026-12-13, pose rulings 1 and 2): the data
// bound, the flip-play windows, the no-slide check, the synthetic get-off and creep movers, and on
// the S set the drop's top speed against backpedalMaxYps, no backpedal outside the drop window, and
// the backpedal ceiling's hysteresis band (round 3, lead 2026-12-13), with its turns and returns printed.

import { describe, expect, it } from "vitest";
import { at, MID_X, type Key } from "../src/ui/motion";
import { angleBetween, dropWindowAt, headingOf, poseAt, poseTrack, velocityAt, type PoseTrack } from "../src/ui/poses";
import type { Timeline, TLMark } from "../src/ui/timeline";
import { build, motion, S, type Sample } from "./player-reactions.checks";

const STEP = 16;
const AROUND = 150;
const CFG = motion.players;

/** The S set built once for this file's S-set checks: each play's timeline and pose track. */
let built: { smp: Sample; tl: Timeline; track: PoseTrack }[] | null = null;
function builtS(): { smp: Sample; tl: Timeline; track: PoseTrack }[] {
  if (built === null) built = S().map((smp) => {
    const tl = build(smp.ev, smp.ratings);
    return { smp, tl, track: poseTrack(tl, CFG) };
  });
  return built;
}

describe("P8B11: on sample S, a mark whose only motion is the idle sway shows no run, backpedal or engaged pose, and keeps his facing", () => {
  it("seeds 1 to 6, every run and pass play, every mark, every 16 ms", () => {
    const still = { ...motion, natural: { ...motion.natural, idle: { ...motion.natural.idle, swayYards: 0 } } };
    let windows = 0;
    const bad: string[] = [];
    for (const smp of S()) {
      const tl = build(smp.ev, smp.ratings);
      const raw = build(smp.ev, smp.ratings, still);
      const track = poseTrack(tl, motion.players);
      for (const m of tl.marks) {
        const r = raw.marks.find((x) => x.playerId === m.playerId);
        if (r === undefined) continue;
        let facing: string | null = null;
        let run = 0;
        for (let t = 0; t <= tl.total; t += STEP) {
          const engaged = m.engaged !== undefined && t >= m.engaged.from - AROUND && t < m.engaged.to + AROUND;
          const forced = (tl.throw !== undefined && tl.throw.player === m.playerId && t >= tl.throw.t - AROUND) || t >= tl.liveEnd - AROUND;
          let sway = !engaged;
          for (let u = t - AROUND; sway && u <= t + AROUND; u += 8) {
            const v = velocityAt(r.keys, u);
            const a = at(m.keys, u);
            const b = at(r.keys, u);
            if (Math.hypot(v.x, v.y) > 0.05 || Math.hypot(a.x - b.x, a.y - b.y) > 0.2 + 1e-6) sway = false;
          }
          if (!sway) {
            facing = null;
            run = 0;
            continue;
          }
          windows++;
          const p = poseAt(track, m.playerId, t);
          if (p.pose === "run" || p.pose === "backpedal" || p.pose === "engaged") bad.push(`${smp.name} ${m.playerId} t ${t}: ${p.pose} at ${Math.hypot(velocityAt(m.keys, t).x, velocityAt(m.keys, t).y).toFixed(2)} yd/s`);
          // Facing holds once the window is a facing step old (the sampled facing lags one step), unless a named fact turns him.
          run++;
          if (forced) facing = null;
          else if (run > Math.ceil(motion.players.facingStepMs / STEP) + 1) {
            if (facing !== null && p.facing !== facing) bad.push(`${smp.name} ${m.playerId} t ${t}: turned ${facing} to ${p.facing}`);
            facing = p.facing;
          }
        }
      }
    }
    expect(windows).toBeGreaterThan(10000);
    expect(bad.slice(0, 20)).toEqual([]);
  }, 900000);
});

describe("P8B11 (lead 2026-12-13): sway cannot drive a pose", () => {
  // The data bound test (minSpeedYps * poseWindowMs / 1000 >= 1.0) went with pose ruling 1's moving
  // window, which the lead replaced on 2026-12-13 (round 3): the pose measures read the sway-free path
  // (TLMark.poseKeys), so there is no window to bound. Replacing a rule, not weakening a test.
  it("data: minSpeedYps stays 0.6, and the moving window is gone from the players block", () => {
    expect(CFG.minSpeedYps).toBe(0.6);
    expect("poseWindowMs" in CFG).toBe(false);
  });

  it("the debugger's flip play (seed 5 play 46, the Herons' OL1 near 3300 ms): no run, backpedal or engaged-by-motion pose there, and his facing holds", () => {
    const smp = S().find((x) => x.name.startsWith("seed 5 play 46 "));
    expect(smp).toBeDefined();
    if (smp === undefined) return;
    const tl = build(smp.ev, smp.ratings);
    const still = { ...motion, natural: { ...motion.natural, idle: { ...motion.natural.idle, swayYards: 0 } } };
    const raw = build(smp.ev, smp.ratings, still);
    const m = tl.marks.find((x) => x.playerId.endsWith("Herons-OL1")) as TLMark;
    const r = raw.marks.find((x) => x.playerId === m.playerId) as TLMark;
    expect(m).toBeDefined();
    const track = poseTrack(tl, CFG);
    // His keys jump here (the flip): the drawn speed reaches 2.5 yd/s or more somewhere in 3200 to 3450 ms.
    let jump = 0;
    for (let t = 3200; t <= 3450; t += 4) jump = Math.max(jump, Math.hypot(velocityAt(m.keys, t).x, velocityAt(m.keys, t).y));
    expect(jump).toBeGreaterThan(2.5);
    const facings = new Set<string>();
    let n = 0;
    for (let t = 3100; t <= 3600; t += STEP) {
      const rv = velocityAt(r.keys, t);
      if (Math.hypot(rv.x, rv.y) > 0.05) continue;
      n++;
      const p = poseAt(track, m.playerId, t);
      expect(["stand", "set"], `t ${t}`).toContain(p.pose);
      facings.add(p.facing);
    }
    expect(n).toBeGreaterThan(20);
    expect(facings.size).toBe(1);
  }, 120000);

  it("a synthetic mover at 1.25 and at 1.75 yd/s for 3 s is in a run step from within 100 ms of starting; one at 0.55 yd/s for 4 s never is", () => {
    const walker = (speed: number, ms: number): Key[] => {
      // Still for 2 s, then straight up the field at `speed` for `ms`, then still for 2 s.
      const out: Key[] = [{ t: 0, x: 20, y: 40 }, { t: 2000, x: 20, y: 40 }];
      // Keys every 20 ms, so the walk ends exactly at 2000 + ms.
      for (let u = 20; u <= ms; u += 20) out.push({ t: 2000 + u, x: 20, y: 40 + (speed * u) / 1000 });
      const last = out[out.length - 1] as Key;
      out.push({ t: last.t + 2000, x: last.x, y: last.y });
      return out;
    };
    const tlOf = (keys: Key[]): Timeline => {
      const m: TLMark = { slot: "w", side: "O", position: "WR", playerId: "w", keys, roles: [], fact: false, pathEnd: 0, pathStyle: "none", huddle: false };
      const total = (keys[keys.length - 1] as Key).t;
      return { los: 50, firstDown: null, lineUpMs: 0, runoffMs: 0, runoff: null, setAt: 0, snapAt: 0, liveEnd: total, settleMs: 0, holdMs: 0, total, marks: [m], ball: [{ t: 0, x: MID_X, y: 50 }], ballScale: [{ t: 0, s: 1 }], paths: [], labels: [], flags: [], holder: null, tackler: null, involved: [], rings: [], snapWindowEnd: 0, read: 0, preview: null };
    };
    for (const speed of [1.25, 1.75]) {
      const tr = poseTrack(tlOf(walker(speed, 3000)), CFG);
      for (let t = 2100; t < 5000; t += 8) expect(poseAt(tr, "w", t).pose, `${speed} yd/s at ${t}`).toBe("run");
    }
    const tr = poseTrack(tlOf(walker(0.55, 4000)), CFG);
    for (let t = 0; t <= 8000; t += 8) expect(poseAt(tr, "w", t).pose, `0.55 yd/s at ${t}`).not.toBe("run");
  });

  it("no slide: on the S set, outside an engaged, throw or down pose, no contiguous stand or set stretch moves him more than 2.0 yd net", () => {
    const slides: string[] = [];
    let stretches = 0;
    let worst = 0;
    for (const { smp, tl, track } of builtS())
      for (const m of tl.marks) {
        let from: number | null = null;
        let start = { x: 0, y: 0 };
        const close = (t: number): void => {
          if (from === null) return;
          stretches++;
          const end = at(m.keys, t);
          const d = Math.hypot(end.x - start.x, end.y - start.y);
          worst = Math.max(worst, d);
          if (d > 2.0) slides.push(`${smp.name} ${m.playerId} ${from} to ${t} ms: ${d.toFixed(2)} yd`);
          from = null;
        };
        let lastT = 0;
        for (let t = 0; t <= tl.total; t += STEP) {
          const p = poseAt(track, m.playerId, t);
          if (p.pose === "stand" || p.pose === "set") {
            if (from === null) {
              from = t;
              start = at(m.keys, t);
            }
          } else close(lastT);
          lastT = t;
        }
        close(lastT);
      }
    console.log(`P8B11 no slide: ${stretches} stand or set stretches on S, largest net move ${worst.toFixed(2)} yd, ${slides.length} over 2.0 yd${slides.length > 0 ? `; first: ${slides.slice(0, 12).join("; ")}` : ""}`);
    expect(stretches).toBeGreaterThan(1000);
    expect(slides).toEqual([]);
  }, 900000);
});

describe("P8B15 (lead 2026-12-13): backpedal lives only in the drop window", () => {
  // Round 3 (lead 2026-12-13): the speeds are read where poses.ts reads them, on the sway-free path (TLMark.poseKeys).
  const measure = (m: TLMark): readonly Key[] => m.poseKeys ?? m.keys;
  it("on the S set: no backpedal outside the drop window; the passer's fastest drop is at most 0.95 of backpedalMaxYps", () => {
    const outside: string[] = [];
    let qbTop = 0;
    let qbTopAt = "";
    let allTop = 0;
    let over95 = 0;
    let inWindow = 0;
    for (const { smp, tl, track } of builtS()) {
      const passer = tl.throw?.player ?? tl.marks.find((m) => m.roles.includes("passer"))?.playerId;
      for (const m of tl.marks) {
        for (let t = 0; t <= tl.total; t += STEP) {
          const p = poseAt(track, m.playerId, t);
          const inside = dropWindowAt(tl, t);
          const v = velocityAt(measure(m), t);
          const speed = Math.hypot(v.x, v.y);
          if (inside) inWindow++;
          if (p.pose === "backpedal") {
            if (!inside) outside.push(`${smp.name} ${m.playerId} t ${t}`);
            allTop = Math.max(allTop, speed);
            if (speed > 0.95 * CFG.backpedalMaxYps) over95++;
          }
          // The passer's drop: in the window, moving back within the cone, whatever pose the ceiling gave.
          if (inside && m.playerId === passer && speed >= CFG.minSpeedYps && angleBetween(headingOf(v), 180) <= CFG.backpedalDeg && speed > qbTop) {
            qbTop = speed;
            qbTopAt = `${smp.name} t ${t}`;
          }
        }
      }
    }
    console.log(`P8B15 on S: passer's fastest drop ${qbTop.toFixed(2)} yd/s (${qbTopAt}), 0.95 x backpedalMaxYps = ${(0.95 * CFG.backpedalMaxYps).toFixed(2)}; fastest backpedal of anyone ${allTop.toFixed(2)}; backpedal samples above 0.95 x the ceiling ${over95}; mark-samples in a drop window ${inWindow}`);
    expect(inWindow).toBeGreaterThan(1000);
    expect(outside.slice(0, 20)).toEqual([]);
    expect(qbTop).toBeGreaterThan(0);
    expect(qbTop, qbTopAt).toBeLessThanOrEqual(0.95 * CFG.backpedalMaxYps);
  }, 900000);

  it("the ceiling's hysteresis (backpedalBandYps): in one stretch in the drop window's cone, a mark who turned to run returns to backpedal only below backpedalMaxYps - backpedalBandYps; returns counted with and without the band", () => {
    expect(CFG.backpedalBandYps).toBe(1.0);
    const count = (cfg: typeof CFG): { turns: number; returns: number; quick: number; early: string[] } => {
      let turns = 0;
      let returns = 0;
      // Returns within 250 ms of the turn: the flicker the band is for (a slower one is a real slow-down).
      let quick = 0;
      const early: string[] = [];
      for (const { smp, tl } of builtS()) {
        const track = cfg === CFG ? (builtS().find((b) => b.tl === tl) as { track: PoseTrack }).track : poseTrack(tl, cfg);
        for (const m of tl.marks) {
          // A stretch: consecutive samples where the pose is backpedal or run, in the window, moving back within the cone.
          let prev: "backpedal" | "run" | null = null;
          let turned = false;
          let turnT = 0;
          for (let t = 0; t <= tl.total; t += STEP) {
            const p = poseAt(track, m.playerId, t);
            const v = velocityAt(measure(m), t);
            const speed = Math.hypot(v.x, v.y);
            const cone = dropWindowAt(tl, t) && speed >= cfg.minSpeedYps && angleBetween(headingOf(v), m.side === "O" ? 180 : 0) <= cfg.backpedalDeg;
            const kind = cone && (p.pose === "backpedal" || p.pose === "run") ? p.pose : null;
            if (kind === null) {
              prev = null;
              turned = false;
              continue;
            }
            if (prev === "backpedal" && kind === "run") {
              turns++;
              turned = true;
              turnT = t;
            }
            if (prev === "run" && kind === "backpedal" && turned) {
              returns++;
              if (t - turnT <= 250) quick++;
              if (speed >= cfg.backpedalMaxYps - cfg.backpedalBandYps - 1e-9 && early.length < 10) early.push(`${smp.name} ${m.playerId} t ${t} at ${speed.toFixed(2)}`);
            }
            prev = kind;
          }
        }
      }
      return { turns, returns, quick, early };
    };
    const banded = count(CFG);
    const bare = count({ ...CFG, backpedalBandYps: 0 });
    console.log(`P8B15 ceiling on S: with backpedalBandYps ${CFG.backpedalBandYps}, ${banded.turns} turns to run and ${banded.returns} returns to backpedal in the same stretch (${banded.quick} within 250 ms of the turn); with no band, ${bare.turns} turns and ${bare.returns} returns (${bare.quick} within 250 ms)`);
    // With the band a return comes only below the ceiling minus the band (sampled 16 ms: the speed at the return's frame).
    expect(banded.early).toEqual([]);
    expect(banded.returns).toBeLessThanOrEqual(bare.returns);
  }, 900000);
});
