// The live deep pass prototype (packages/sim/src/live/pass, data/live/deep-pass.json): the same seed
// gives the same play, everything stays finite, inside the players' speed limits and without a jump
// in the ball, every play ends, every outcome happens, and the why line names only players an event
// names. Nothing here checks realism: the prototype is designed, not calibrated.

import { describe, expect, it } from "vitest";
import { livePassSchema } from "../../../shared/src/live-schema";
import type { LiveInput } from "../../src/live/index";
import { createPassAi, runLiveDeepPass, type LivePassData, type LivePassRecord, type LivePassRun, type PassController, type PassView } from "../../src/live/pass/index";
import { passLiveData } from "../../src/live/pass/setup";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { loadLiveData, team } from "./support";

const live = loadLiveData();
const pass: LivePassData = livePassSchema.parse(readJson("data/live/deep-pass.json"));
const PRESETS = Object.keys(pass.jobs);
const PLAYS = 600;

function input(k: number): LiveInput {
  const yardLines = [3, 12, 25, 40, 55, 62, 70, 81, 93, 99];
  return {
    seed: 40000 + k,
    yardLine100: yardLines[k % yardLines.length] as number,
    down: 1 + (k % 4),
    distance: 1 + (k % 15),
    formation: k % 2 === 0 ? "shotgun" : "underCenter",
    preset: PRESETS[Math.floor(k / 2) % PRESETS.length] as string,
    offense: team(9000 + (k % 8)),
    defense: team(9100 + ((k * 3) % 8)),
  };
}
const run = (k: number, controllers?: ReadonlyMap<string, PassController>): LivePassRun => runLiveDeepPass(input(k), Rng.fromSeed(input(k).seed), live, pass, controllers);
const runs = Array.from({ length: PLAYS }, (_, k) => run(k));
const recordOf = (r: LivePassRun): LivePassRecord => r.record as LivePassRecord;

/** Every number in a value, as its exact text. */
const bits = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === "number" && !Number.isFinite(x) ? `bad:${x}` : Object.is(x, -0) ? "-0" : x));

describe("the live deep pass prototype", () => {
  it("gives the same play for the same seed, and headless matches recorded", () => {
    for (let k = 0; k < 60; k++) {
      expect(bits(run(k))).toBe(bits(runs[k]));
      const bare = runLiveDeepPass(input(k), Rng.fromSeed(input(k).seed), live, pass, undefined, { record: false });
      expect(bits({ ...bare, record: null })).toBe(bits({ ...runs[k], record: null }));
    }
    const other = runLiveDeepPass({ ...input(0), seed: 1 }, Rng.fromSeed(1), live, pass);
    expect(bits(recordOf(other).ticks)).not.toBe(bits(recordOf(runs[0] as LivePassRun).ticks));
  });

  it("holds only finite numbers, with 22 players on every tick", () => {
    for (const r of runs) {
      expect(bits(r)).not.toContain("bad:");
      for (const t of recordOf(r).ticks) expect(t.positions).toHaveLength(44);
    }
  });

  it("moves nobody faster than his position's fastest player", () => {
    const top = passLiveData(live, pass).insideRun.ratings.topSpeed;
    const most = Math.max(...top.bySpeed.map(([, share]) => share));
    let worst = 0;
    for (const r of runs) {
      const { players, ticks, tickMs } = recordOf(r);
      for (let k = 1; k < ticks.length; k++) {
        const [a, b] = [ticks[k - 1], ticks[k]].map((t) => t?.positions ?? []) as [readonly number[], readonly number[]];
        players.forEach((p, i) => {
          const moved = Math.hypot((b[2 * i] as number) - (a[2 * i] as number), (b[2 * i + 1] as number) - (a[2 * i + 1] as number));
          worst = Math.max(worst, moved / ((((top.byPosition[p.position] as number) * most * tickMs) / 1000)));
        });
      }
    }
    expect(worst).toBeGreaterThan(0.8);
    expect(worst).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("moves the ball without a jump: the snap, the throw, the catch and the whistle included", () => {
    // Across the ground: no tick is longer than the fastest throw's (just over 25 yd/s), and in someone's hands
    // no longer than he can run plus the reach a catch brings in over settleTicks.
    const reach = pass.catch.reachYards / pass.ball.settleTicks;
    for (const r of runs) {
      const { ticks } = recordOf(r);
      for (let k = 1; k < ticks.length; k++) {
        const a = (ticks[k - 1] as (typeof ticks)[number]).ball;
        const b = (ticks[k] as (typeof ticks)[number]).ball;
        const ground = Math.hypot(b.x - a.x, b.y - a.y);
        const held = a.state === "held" && b.state === "held";
        expect(ground, `seed ${r.seed} tick ${k} ${a.state} to ${b.state}`).toBeLessThanOrEqual(held ? 0.55 + reach + 0.3 : 1.4);
        expect(Math.abs(b.z - a.z), `seed ${r.seed} tick ${k} height`).toBeLessThanOrEqual(1);
        expect(b.z).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("starts the ball at the center and never shows the quarterback holding it before it arrives", () => {
    for (const r of runs.slice(0, 40)) {
      const { ticks, formation, players } = recordOf(r);
      const arrives = pass.snap.ticks[formation];
      expect(ticks[0]?.ball).toMatchObject({ x: 0, y: pass.snap.fromY, state: "snap", carrierId: null });
      expect(ticks[arrives - 1]?.ball.state).toBe("snap");
      expect(ticks[arrives]?.ball).toMatchObject({ state: "held", carrierId: players.find((p) => p.position === "QB")?.id });
    }
  });

  it("ends every play with a whistle before the tick cap", () => {
    for (const r of runs) {
      expect(r.tickCapped, `seed ${r.seed}`).toBe(false);
      expect(recordOf(r).ticks.at(-1)?.status).toBe("dead");
      expect(recordOf(r).ticks.slice(0, -1).every((t) => t.status === "live")).toBe(true);
    }
  });

  it("reaches every outcome and every way a pass falls", () => {
    expect(new Set(runs.map((r) => r.outcome))).toEqual(new Set(["complete", "incomplete", "intercepted", "sacked"]));
    expect(new Set(runs.map((r) => r.throwKind))).toEqual(new Set(["deep", "outlet", "away", null]));
    const types = new Set(runs.flatMap((r) => r.events.map((e) => e.type)));
    for (const t of ["pressure", "shook", "throw", "throwaway", "sack", "catch", "drop", "breakup", "missed", "interception", "returnEnd", "tackle", "touchdown"] as const) expect(types, t).toContain(t);
  });

  it("keeps the result and the events in step", () => {
    for (const r of runs) {
      const has = (t: string): boolean => r.events.some((e) => e.type === t);
      expect(has("catch"), `seed ${r.seed}`).toBe(r.outcome === "complete");
      expect(has("interception")).toBe(r.outcome === "intercepted");
      expect(has("sack")).toBe(r.outcome === "sacked" && r.endState !== "outOfBounds");
      expect(r.yards).toBeLessThanOrEqual(input(r.seed - 40000).yardLine100);
      if (r.outcome === "complete" && r.endState === "touchdown") expect(r.yards).toBe(input(r.seed - 40000).yardLine100);
      if (r.outcome === "incomplete" || r.outcome === "intercepted") expect(r.yards).toBe(0);
    }
  });

  it("writes a why line that names only players in the events, with every slot filled", () => {
    for (const r of runs) {
      expect(r.why.length).toBeGreaterThan(0);
      expect(r.why).not.toMatch(/[{}]|undefined|null|NaN|[\u2010-\u2015]/);
      const told = new Set(r.events.flatMap((e) => [e.carrier, e.other, e.blocker]));
      // Two generated players can share a name, so a name counts as told if anyone with it is in an event.
      const names = new Set(r.players.filter((p) => told.has(p.id)).map((p) => p.name));
      for (const p of r.players) if (r.why.includes(p.name)) expect(names, `seed ${r.seed}: ${r.why}`).toContain(p.name);
    }
  });

  it("shows a controller no ratings, no Rng and nobody else's job, and his steering changes the play", () => {
    const base = run(0);
    const wr = base.players.find((p) => p.slot === "WR1") as LivePassRun["players"][number];
    const ai = createPassAi(passLiveData(live, pass), pass);
    let views = 0;
    const same = run(0, new Map([[wr.id, { decide: (v: PassView) => (views++, ai.decide(v)) }]]));
    expect(bits(same)).toBe(bits(base));
    expect(views).toBe(base.ticks);
    const still = run(0, new Map([[wr.id, {
      decide: (v: PassView) => {
        expect(Object.keys(v.pass).sort()).toEqual(["ball", "job", "past"]);
        expect(JSON.stringify(v)).not.toMatch(/rating|skill|rng/i);
        expect(v.pass.past).toHaveLength(v.tick + 1);
        return { move: { x: 0, y: 0 }, action: null, target: null };
      },
    }]]));
    const i = base.players.indexOf(wr);
    expect(recordOf(still).ticks.at(-1)?.positions[2 * i + 1]).toBeCloseTo(recordOf(still).ticks[0]?.positions[2 * i + 1] as number, 0);
  });

  it("refuses a formation, a defense or data it is not built for", () => {
    const at = (over: Partial<LiveInput>): (() => unknown) => () => runLiveDeepPass({ ...input(0), ...over }, Rng.fromSeed(1), live, pass);
    expect(at({ formation: "heavy" })).toThrow(/badInput/);
    expect(at({ preset: "goalLine" })).toThrow(/badInput/);
    expect(livePassSchema.safeParse({ ...pass, label: "fitted" }).success).toBe(false);
    expect(livePassSchema.safeParse({ ...pass, concepts: [{ ...pass.concepts[0], outlet: "QB1" }] }).success).toBe(false);
  });
});
