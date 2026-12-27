// Live play spike, milestone 4: the whistle for stopped forward progress (Joseph's ruling, 2026-12-26;
// docs/DECISIONS.md, "Milestone 4: star back, stopped-progress whistle and the live data fields"). The
// play is dead when the runner has made no more than clock.stoppedYards of forward progress in the last
// clock.stoppedTicks and moved no faster than clock.stoppedSpeed on any of them (his second ruling of
// that day, "Milestone 4: a running back is not whistled, and Strength matters"). Never before the handoff, never on a runner still gaining, never after a score.

import { describe, expect, it } from "vitest";
import { createWorld, fieldYards, liveRunToPlayResult, runLiveInsideRun, type Controller, type LiveInput, type LiveRecord, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { step } from "../../src/live/step";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const { stoppedTicks, stoppedYards, stoppedSpeed, maxTicks } = data.insideRun.clock;
const run = (input: LiveInput, controllers?: ReadonlyMap<string, Controller>): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), data, controllers);

/** The forward progress and the runner's speed (from where he was a tick before) after every tick, and the handoff's tick, from the record's intents stepped again. */
function progressOf(input: LiveInput, r: LiveRun): { readonly at: readonly number[]; readonly speed: readonly number[]; readonly handoff: number | null } {
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  const at = [w.progress];
  const speed = [0];
  for (const t of (r.record as LiveRecord).ticks.slice(1)) {
    const [x, y] = [w.x[w.rb] as number, w.y[w.rb] as number];
    step(w, t.intents);
    at.push(w.progress);
    speed.push(Math.hypot((w.x[w.rb] as number) - x, (w.y[w.rb] as number) - y) / w.dt);
  }
  return { at, speed, handoff: w.handoffTick };
}

/** The first tick the ruling ends the play, or -1. */
function due({ at, speed, handoff }: ReturnType<typeof progressOf>): number {
  if (handoff === null) return -1;
  for (let t = handoff + stoppedTicks; t < at.length; t++) {
    const slow = speed.slice(t - stoppedTicks + 1, t + 1).every((v) => v <= stoppedSpeed);
    if (slow && (at[t] as number) - (at[t - stoppedTicks] as number) <= stoppedYards) return t;
  }
  return -1;
}

const stand: Controller = { decide: () => ({ move: { x: 0, y: 0 }, action: null, target: null }) };

/** The back takes the handoff from the AI and then goes `effort` straight upfield; every defender stands still. */
function alone(input: LiveInput, effort: number): LiveRun {
  const players = run(input).players;
  const still = new Map(players.filter((p) => p.side === "X").map((p) => [p.id, stand]));
  const rb = players.find((p) => p.position === "RB")?.id as string;
  // The AI has him until he has the ball, so the exchange happens as it always does.
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  const after: Controller = { decide: () => ({ move: { x: 0, y: effort }, action: null, target: null }) };
  const source = {
    controllerFor: (id: string, tick: number): Controller | undefined => (id === rb ? (tick > w.handoff.tick ? after : undefined) : still.get(id)),
  };
  return runLiveInsideRun(input, Rng.fromSeed(input.seed), data, source);
}

describe("the numbers", () => {
  it("are the rulings': 1.0 s, 0.25 yards and 2 yards a second, in the data", () => {
    expect(stoppedTicks * data.insideRun.clock.tickMs).toBe(1000);
    expect(stoppedYards).toBe(0.25);
    expect(stoppedSpeed).toBe(2);
  });
});

describe("a runner who stops", () => {
  const input: LiveInput = { ...fixedInput(0, 830000), yardLine100: 50, down: 1, distance: 10, formation: "underCenter", preset: "nickelCover3" };

  it("is whistled dead at his forward progress, one second after it stopped, with nobody credited", () => {
    const r = alone(input, 0);
    expect(r.events.some((e) => e.type === "handoff")).toBe(true);
    expect(r.endState).toBe("whistled");
    expect(r.tickCapped).toBe(false);
    expect(r.ticks).toBe(due(progressOf(input, r)));
    expect(r.ticks).toBeLessThan(maxTicks / 2);
    expect(r.events.some((e) => e.type === "tackle")).toBe(false);
    expect(r.yards).toBe(fieldYards(r.progress, 50));
    const end = r.events.at(-1);
    expect(end).toMatchObject({ type: "tickCap", stopped: true, progress: r.progress, other: null });
    const name = r.players.find((p) => p.position === "RB")?.name as string;
    expect(r.why).toContain(`The whistle blew with ${name} stopped ${-r.yards} yard${r.yards === -1 ? "" : "s"} behind the line.`);
    // The spot is his forward progress.
    expect(liveRunToPlayResult(r, input, data).end).toEqual({ spot: 50 + r.yards, possession: "offense" });
  });

  it("is a safety when the ball is behind his own goal line", () => {
    const own = { ...input, yardLine100: 99 };
    const r = alone(own, 0);
    expect(r.progress).toBeLessThan(-1);
    expect(r.endState).toBe("safety");
    expect(r.tickCapped).toBe(false);
    expect(r.events.at(-1)?.type).toBe("safety");
    expect(r.ticks).toBe(due(progressOf(own, r)));
  });

  it("creeping but still gaining more than 0.25 yards a second, he is left alone", () => {
    const r = alone(input, 0.05);
    const p = progressOf(input, r);
    expect(due(p)).toBe(-1);
    expect(r.ticks).toBeGreaterThan(100);
    expect(r.events.some((e) => e.stopped === true)).toBe(false);
  });

  it("running, he is never whistled, however long he makes no progress", () => {
    // Back and forth across the backfield at 6 yards a second, never upfield, until the cap.
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const rb = w.ids[w.rb];
    const still = new Map(w.ids.filter((_, i) => w.side[i] === "X").map((id) => [id, stand]));
    let way = 1;
    const wander: Controller = {
      decide(v) {
        if (Math.abs(v.self.x) > 8) way = v.self.x > 0 ? -1 : 1;
        return { move: { x: 0.6 * way, y: 0 }, action: null, target: null };
      },
    };
    const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, { controllerFor: (id, tick) => (id === rb ? (tick > w.handoff.tick ? wander : undefined) : still.get(id)) });
    const p = progressOf(input, r);
    expect(due(p)).toBe(-1);
    // A whole second with no progress came more than once: by progress alone he was dead.
    const dead = p.at.filter((y, t) => t >= (p.handoff as number) + stoppedTicks && y - (p.at[t - stoppedTicks] as number) <= stoppedYards);
    expect(dead.length).toBeGreaterThan(40);
    expect([r.ticks, r.tickCapped]).toEqual([maxTicks, true]);
    expect(r.events.some((e) => e.stopped === true)).toBe(false);
  });

  it("the review's three plays go on: the back was running when the whistle blew", () => {
    // Backs at about 6 yards a second behind the line, whistled at ticks 47, 48 and 48 before the ruling.
    for (const [k, formation, preset, yardLine100, tick] of [[10929, "underCenter", "runStuff", 75, 47], [3286, "pistol", "runStuff", 88, 48], [20665, "underCenter", "nickelCover2", 63, 48]] as const) {
      const play = fixedInput(k, 940000);
      expect([play.formation, play.preset, play.yardLine100]).toEqual([formation, preset, yardLine100]);
      const r = run(play);
      expect(r.events.some((e) => e.stopped === true && e.tick === tick), `seed ${play.seed}`).toBe(false);
      const p = progressOf(play, r);
      if (r.events.some((e) => e.stopped === true)) expect(due(p)).toBe(r.ticks);
    }
  });

  it("nobody whistles a play with no handoff before the cap", () => {
    const ids = run(input).players.filter((p) => p.side === "X" || p.position === "QB" || p.position === "RB").map((p) => p.id);
    const r = run(input, new Map(ids.map((id) => [id, stand])));
    expect(r.events.some((e) => e.type === "handoff")).toBe(false);
    expect(r.ticks).toBe(maxTicks);
    expect(r.tickCapped).toBe(true);
    // The cap tells no story: the line gives only the gain.
    expect(r.why).not.toMatch(/whistle/i);
  });
});

describe("AI plays", () => {
  const plays = Array.from({ length: 10400 }, (_, k) => {
    const input = fixedInput(k, 831000);
    return { input, r: run(input) };
  });

  it("end by it exactly when the ruling says, and never otherwise", () => {
    let whistled = 0;
    const bad: string[] = [];
    for (const { input, r } of plays) {
      const p = progressOf(input, r);
      const at = due(p);
      const stopped = r.events.some((e) => e.stopped === true);
      if (stopped) whistled++;
      // Due before the end is a missed whistle; due on the last tick may be a tackle or a score made on it.
      if (at >= 0 && at !== r.ticks) bad.push(`seed ${input.seed}: due at ${at}, ended at ${r.ticks}`);
      if (stopped && (at !== r.ticks || r.endState !== "whistled" || p.handoff === null)) bad.push(`seed ${input.seed}: whistled at ${r.ticks}, due at ${at}`);
      if (stopped && (r.progress >= input.yardLine100 || r.events.some((e) => e.type === "touchdown"))) bad.push(`seed ${input.seed}: a score taken away`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(whistled).toBeGreaterThan(2);
    expect(whistled / plays.length).toBeLessThan(0.01);
  }, 60000);

  it("a whistled play mirrors exactly", () => {
    const facing = (mirrorShare: 0 | 1): typeof data => ({ ...data, insideRun: { ...data.insideRun, handoff: { ...data.insideRun.handoff, mirrorShare } } });
    let seen = 0;
    for (const { input, r } of plays) {
      if (!r.events.some((e) => e.stopped === true)) continue;
      seen++;
      const [a, b] = ([0, 1] as const).map((m) => runLiveInsideRun(input, Rng.fromSeed(input.seed), facing(m))) as [LiveRun, LiveRun];
      expect([a.endState, a.ticks, a.progress, a.yards], `seed ${input.seed}`).toEqual([b.endState, b.ticks, b.progress, b.yards]);
      const last = (x: LiveRun): readonly number[] => (x.record as LiveRecord).ticks.at(-1)?.positions ?? [];
      last(a).forEach((v, i) => expect(i % 2 === 0 ? 0 - (last(b)[i] as number) : last(b)[i], `seed ${input.seed}`).toBeCloseTo(v, 12));
    }
    expect(seen).toBeGreaterThan(2);
  }, 60000);
});
