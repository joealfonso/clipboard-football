// Live play spike, milestone 4: the fixes from the re-tune's code review (docs/DECISIONS.md, "Milestone
// 4: the review fixes and the short re-tune"). Each test fails on the code before its fix.

import { describe, expect, it } from "vitest";
import { createAiController, createWorld, runLiveInsideRun, type Intent, type LiveInput, type LiveRecord, type LiveRun, type PlayerView } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();

describe("the runner turned as far across as he goes", () => {
  /** A runner at the line heading (hx, up) at 6 yd/s with one free defender `dx` yards to his side of him. */
  function wants(hx: number, dx: number): Intent {
    const input: LiveInput = { ...fixedInput(0, 780000), yardLine100: 60 };
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const hy = Math.sqrt(1 - hx * hx);
    const lone = w.side.indexOf("X");
    const players = w.ids.map((id, i) => ({
      id, side: w.side[i] as "O" | "X", position: w.position[i] as string, vx: i === w.rb ? 6 * hx : 0, vy: i === w.rb ? 6 * hy : 0, hasBall: i === w.rb, engaged: false,
      // Everybody but the runner and one defender is far away.
      x: i === w.rb ? 0 : i === lone ? dx : 25,
      y: i === w.rb ? 2 : i === lone ? 2.6 : -20 - i,
    }));
    const me = players[w.rb] as (typeof players)[number];
    const view: PlayerView = {
      tick: 30, tickMs: 50, players,
      self: { ...me, index: w.rb, hx, hy, status: "carrier", reactionMs: 0, cooldowns: { cut: 5 }, engagedWith: null },
      ball: { x: 0, y: 2, carrierId: me.id, handoffTick: 13 },
      handoff: w.handoff, goalLineY: 60, toGainY: 10, ownGoalLineY: -40, sidelineX: w.sidelineX, assignment: w.assignment[w.rb] as PlayerView["assignment"],
    };
    return createAiController(data).decide(view);
  }

  it("heading nearly straight, he goes away from the man on him, not into him", () => {
    for (const hx of [0.01, 0.1, 0.3]) {
      expect(wants(hx, 0.8).move.x, `heading ${hx}, a man on his right`).toBeLessThan(0);
      expect(wants(-hx, -0.8).move.x, `heading ${-hx}, a man on his left`).toBeGreaterThan(0);
    }
  });

  it("already running to a side, he keeps it", () => {
    expect(wants(0.69, 0.8).move.x).toBeGreaterThan(0);
    expect(wants(-0.69, -0.8).move.x).toBeLessThan(0);
  });
});

describe("a mirrored play", () => {
  it("is the same play bit for bit, left for right, for every formation and preset", () => {
    const facing = (mirrorShare: 0 | 1): typeof data => ({ ...data, insideRun: { ...data.insideRun, handoff: { ...data.insideRun.handoff, mirrorShare } } });
    const [plain, mirrored] = [facing(0), facing(1)];
    const flip = (text: string): string => text.replace(/left|right/g, (side) => (side === "left" ? "right" : "left"));
    const bad: string[] = [];
    for (let k = 0; k < 1040; k++) {
      const input = fixedInput(k, 790000);
      const [a, b] = [plain, mirrored].map((d) => runLiveInsideRun(input, Rng.fromSeed(input.seed), d)) as [LiveRun, LiveRun];
      const [ta, tb] = [a, b].map((r) => (r.record as LiveRecord).ticks) as [LiveRecord["ticks"], LiveRecord["ticks"]];
      const at = ta.findIndex((t, n) => {
        const u = tb[n];
        // 0 - x: -0 and 0 are the same spot.
        return u === undefined || t.ball.y !== u.ball.y || t.ball.x !== 0 - u.ball.x || t.positions.some((v, i) => (i % 2 === 1 ? v !== u.positions[i] : v !== 0 - (u.positions[i] as number)));
      });
      if (at >= 0 || ta.length !== tb.length) bad.push(`seed ${input.seed} ${input.formation} ${input.preset}: apart from tick ${at}`);
      if (b.why !== flip(a.why) || a.yards !== b.yards) bad.push(`seed ${input.seed}: "${a.why}" against "${b.why}"`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60000);
});
