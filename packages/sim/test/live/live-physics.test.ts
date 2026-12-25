// Live play spike, milestone 1: criterion 1.5, physics invariants over 5,000 plays at every tick.
// No player moves faster than his top speed plus one tick's acceleration; no player leaves the field
// except the carrier going out of bounds (on the whistle tick); no heading reversal over 120 degrees
// within 2 ticks for a player not in contact; every position finite. The checker is also run on a
// doctored record to show it fails.

import { describe, expect, it } from "vitest";
import { createWorld, runLiveInsideRun, type LiveInput, type LiveRecord, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const ir = data.insideRun;
/** cos 120 degrees: a smaller cosine between two moves is a reversal over 120 degrees. */
const COS_120 = -0.5;

/** Every invariant break in one play's record, as text. */
function violations(input: LiveInput, run: LiveRun): string[] {
  const rec = run.record as LiveRecord;
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  const dt = rec.tickMs / 1000;
  const half = ir.field.widthYards / 2;
  const goal = input.yardLine100;
  const endLine = goal + ir.field.endZoneYards;
  const ownEndLine = goal - 100 - ir.field.endZoneYards;
  const bad: string[] = [];
  const last = rec.ticks.length - 1;
  const at = (t: number, i: number): [number, number] => [rec.ticks[t]?.positions[2 * i] as number, rec.ticks[t]?.positions[2 * i + 1] as number];
  const move = (t: number, i: number): [number, number] => {
    const a = at(t - 1, i);
    const b = at(t, i);
    return [b[0] - a[0], b[1] - a[1]];
  };
  const touched = (t: number, i: number): boolean => rec.ticks[t]?.contacts.includes(i) ?? false;
  for (let t = 0; t <= last; t++) {
    const tick = rec.ticks[t];
    if (tick === undefined) continue;
    for (let i = 0; i < 22; i++) {
      const [x, y] = at(t, i);
      if (!Number.isFinite(x) || !Number.isFinite(y)) bad.push(`tick ${t} player ${i} not finite`);
      const carrier = tick.ball.carrierId === rec.players[i]?.id;
      const off = x < -half || x > half || y < ownEndLine || y > endLine;
      // A touchdown's last step may end past the sideline, but only when he was in bounds at the goal line.
      const [px, py] = t > 0 ? at(t - 1, i) : [x, y];
      const scoredFirst = run.endState === "touchdown" && y <= endLine && y > py && Math.abs(px + ((x - px) * (goal - py)) / (y - py)) <= half + 1e-9;
      if (off && !(carrier && t === last && (run.endState === "outOfBounds" || run.endState === "safety" || scoredFirst))) bad.push(`tick ${t} player ${i} off the field at ${x}, ${y}`);
      if (t === 0) continue;
      const [dx, dy] = move(t, i);
      const v = Math.hypot(dx, dy) / dt;
      const limit = (w.top[i] as number) + (w.accelStep[i] as number);
      if (v > limit + 1e-9) bad.push(`tick ${t} player ${i} at ${v.toFixed(3)} yd/s over ${limit.toFixed(3)}`);
      if (t >= 3) {
        // A reversal within 2 ticks: compare his move into tick t-2 with his moves into t-1 and t.
        for (const back of [1, 2]) {
          const s = t - back;
          if ([s, s + 1, t].some((u) => touched(u, i))) continue;
          const [ax, ay] = move(s, i);
          const va = Math.hypot(ax, ay) / dt;
          if (va < ir.body.turnFreeSpeed || v < ir.body.turnFreeSpeed) continue;
          const cos = (ax * dx + ay * dy) / (Math.hypot(ax, ay) * Math.hypot(dx, dy));
          if (cos < COS_120) bad.push(`tick ${t} player ${i} reversed ${((Math.acos(cos) * 180) / Math.PI).toFixed(0)} degrees in ${back} ticks`);
        }
      }
    }
  }
  return bad;
}

describe("1.5 physics invariants", () => {
  it("5,000 plays, every tick: speed, field, heading, finite", () => {
    const bad: string[] = [];
    for (let k = 0; k < 5000; k++) {
      const input = fixedInput(k, 20000);
      const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
      for (const v of violations(input, r)) if (bad.length < 20) bad.push(`play ${k}: ${v}`);
    }
    expect(bad).toEqual([]);
  }, 120000);

  it("the checker catches a teleport, a reversal, a player off the field and a NaN", () => {
    const input = fixedInput(3, 20000);
    const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
    const rec = r.record as LiveRecord;
    const doctor = (f: (p: number[][]) => void): LiveRun => {
      const ticks = rec.ticks.map((t) => ({ ...t, positions: [...t.positions], contacts: [] as number[] }));
      f(ticks.map((t) => t.positions));
      return { ...r, record: { ...rec, ticks } };
    };
    // Player 4 (a lineman) jumps 5 yards across in one tick.
    expect(violations(input, doctor((p) => ((p[8] as number[])[0] = ((p[8] as number[])[0] as number) + 5))).join()).toMatch(/yd\/s over/);
    // The last defender's x runs one way at 6 yd/s, then straight back: a reversal well over 120 degrees.
    expect(
      violations(
        input,
        doctor((p) => {
          for (let t = 1; t < p.length; t++) (p[t] as number[])[21 * 2] = ((p[0] as number[])[21 * 2] as number) + (t < 10 ? t : 20 - t) * 0.3;
        }),
      ).join(),
    ).toMatch(/player 21 reversed \d+ degrees/);
    expect(violations(input, doctor((p) => ((p[p.length - 1] as number[])[1] = -500))).join()).toMatch(/off the field/);
    expect(violations(input, doctor((p) => ((p[2] as number[])[0] = Number.NaN))).join()).toMatch(/not finite/);
  });
});
