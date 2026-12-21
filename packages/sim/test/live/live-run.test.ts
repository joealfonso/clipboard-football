// Live play spike, milestone 1: criteria 1.1 (every formation and preset, 22 players from
// personnel.json, every slot filled from a generated team) and 1.6 (every play ends with a whistle
// inside the 280-tick cap and an endState), with the reachable edge cases (spec, Edge cases).

import { describe, expect, it } from "vitest";
import { onField } from "../../src/engine/players";
import { runLiveInsideRun, type Controller, type Intent, type LiveInput, type LiveRecord, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { loadEngineData } from "../support/engine-data";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const personnel = loadEngineData().personnel;
const run = (input: LiveInput, controllers?: Map<string, Controller>): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), data, controllers);
const fixed = (move: { x: number; y: number }): Controller => ({ decide: (): Intent => ({ move, action: null, target: null }) });
const input = (over: Partial<LiveInput>): LiveInput => ({ seed: 5, yardLine100: 50, down: 1, distance: 10, formation: "underCenter", preset: "baseCover3", offense: team(1), defense: team(2), ...over });

function checkEnded(r: LiveRun): void {
  const rec = r.record as LiveRecord;
  expect(r.endState).toMatch(/^(tackled|touchdown|safety|fumbleLost|fumbleRetained|outOfBounds|whistled)$/);
  expect(r.ticks).toBeGreaterThan(0);
  expect(r.ticks).toBeLessThanOrEqual(data.insideRun.clock.maxTicks);
  expect(rec.ticks).toHaveLength(r.ticks + 1);
  expect(rec.ticks.slice(0, -1).every((t) => t.status === "live")).toBe(true);
  expect(rec.ticks[rec.ticks.length - 1]?.status).toBe("dead");
}

describe("1.1 every formation against every preset", () => {
  it.each(FORMATIONS.flatMap((f) => PRESETS.map((p) => [f, p] as const)))("%s against %s: a LiveRun with 22 players, every slot filled in pool order", (formation, preset) => {
    const i = input({ formation, preset, seed: 77 });
    const r = run(i);
    const rec = r.record as LiveRecord;
    expect(rec.players).toHaveLength(22);
    expect(rec.players.filter((p) => p.side === "O")).toHaveLength(11);
    expect(new Set(rec.players.map((p) => p.id)).size).toBe(22);
    expect(rec.ticks.every((t) => t.positions.length === 44)).toBe(true);
    // Slot k of a position is the k-th player of that position in the pool (personnel.json, pool order).
    const pkg = personnel.presetPackage[preset] as string;
    for (const [side, pool, slots] of [["O", i.offense, personnel.offense[formation]], ["X", i.defense, personnel.packages[pkg]]] as const) {
      const on = onField(pool, slots ?? {}, "test");
      const want = Object.entries(on).flatMap(([pos, ps]) => ps.map((p, k) => `${pos}${k + 1}=${p.id}`));
      const got = rec.players.filter((p) => p.side === side).map((p) => `${p.slot}=${p.id}`);
      expect(got.sort()).toEqual(want.sort());
    }
    expect(typeof r.why).toBe("string");
    expect(r.why.length).toBeGreaterThan(0);
    checkEnded(r);
  });

  it("heavy fills 6 linemen, 3 tight ends and a back with no receivers", () => {
    const rec = run(input({ formation: "heavy" })).record as LiveRecord;
    const count = (pos: string): number => rec.players.filter((p) => p.side === "O" && p.position === pos).length;
    expect([count("OL"), count("TE"), count("RB"), count("QB"), count("WR")]).toEqual([6, 3, 1, 1, 0]);
  });

  it("refuses Empty (no back) and a yard line off the field with a typed error", () => {
    expect(() => run(input({ formation: "empty" as never }))).toThrow(/badInput/);
    expect(() => run(input({ yardLine100: 0 }))).toThrow(/badInput/);
  });

  it("refuses a distance that is not a finite number of yards, at least 1, with a typed error (code review 2026-12-19)", () => {
    for (const distance of [0, 0.5, -3, Number.NaN, Number.POSITIVE_INFINITY, "10" as unknown as number, undefined as unknown as number]) {
      expect(() => run(input({ distance })), String(distance)).toThrow(/badInput/);
    }
    expect(run(input({ distance: 1 })).ticks).toBeGreaterThan(0);
  });
});

describe("1.6 every play ends", () => {
  it("2,000 plays across the situations: a whistle within the cap, endState set, the last tick dead", () => {
    const ends: Record<string, number> = {};
    for (let k = 0; k < 2000; k++) {
      const r = run(fixedInput(k));
      checkEnded(r);
      ends[r.endState] = (ends[r.endState] ?? 0) + 1;
    }
    expect(Object.values(ends).reduce((a, b) => a + b, 0)).toBe(2000);
  }, 120000);

  it("a play nobody ends is whistled at the 280-tick cap at forward progress, says so, and reads whistled, never tackled or out of bounds", () => {
    // Every defender and the back stand still: nobody tackles, nobody scores.
    const i = input({ seed: 3 });
    const still = new Map(run(i).players.filter((p) => p.side === "X" || p.position === "RB" || p.position === "QB").map((p) => [p.id, fixed({ x: 0, y: 0 })]));
    const r = run(i, still);
    expect(data.insideRun.clock.maxTicks).toBe(280);
    expect(r.ticks).toBe(280);
    expect(r.tickCapped).toBe(true);
    // Spec, LiveRun and the review amendments (2026-12-12): the cap reads "whistled", never
    // tackled or out of bounds.
    expect(r.endState).toBe("whistled");
    expect(r.events.some((e) => e.type === "tackle" || e.type === "outOfBounds")).toBe(false);
    expect(r.events.map((e) => e.type)).toContain("tickCap");
    expect(r.yards).toBe(Math.floor(r.progress + 0.5));
    checkEnded(r);
  });

  it("a carrier who crosses the goal line scores at the goal line: yards equal the yard line", () => {
    const i = input({ seed: 4, yardLine100: 3 });
    const ids = run(i).players;
    const ctl = new Map(ids.filter((p) => p.side === "X").map((p) => [p.id, fixed({ x: 0, y: 0 })]));
    const r = run(i, ctl);
    expect(r.endState).toBe("touchdown");
    expect(r.yards).toBe(3);
    expect(r.progress).toBe(3);
    expect(r.why).toMatch(/touchdown/);
  });

  it("a back stopped in his own end zone from the own 1 is a safety", () => {
    // Defenders still; the back runs straight back out of his own end zone.
    const i = input({ seed: 6, yardLine100: 99 });
    const ids = run(i).players;
    const rb = ids.find((p) => p.position === "RB")?.id as string;
    const ctl = new Map(ids.filter((p) => p.side === "X").map((p) => [p.id, fixed({ x: 0, y: 0 })]));
    let had = false;
    ctl.set(rb, {
      decide: (v) => {
        had = had || v.self.hasBall;
        return had ? { move: { x: 0, y: -1 }, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null };
      },
    });
    const r = run(i, ctl);
    expect(r.endState).toBe("safety");
    expect(r.yards).toBeLessThan(i.yardLine100 - 100);
    expect(r.events.map((e) => e.type)).toContain("safety");
  });
});
