// Engineer's test for P8B11 on sample S (docs/specs/m2-8bit-players.md): the idle sway never shows
// as a run. A window is "sway only" for a mark when the same play built with the sway off
// (natural.idle.swayYards 0) has him still for 150 ms either side and the drawn mark stays within
// 0.2 yd of that still spot. His engaged window is left out: P8B14 holds a blocker in the engaged
// pose while he stands, which is a named fact, not motion.

import { describe, expect, it } from "vitest";
import { at } from "../src/ui/motion";
import { poseAt, poseTrack, velocityAt } from "../src/ui/poses";
import { build, motion, S } from "./player-reactions.checks";

const STEP = 16;
const AROUND = 150;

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
