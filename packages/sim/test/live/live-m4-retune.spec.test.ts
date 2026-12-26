// Live play spike, milestone 4: the re-tune, tested from the spec (docs/specs/spike-live-play-sim.md)
// and docs/DECISIONS.md, "Milestone 4: ...", not from the code. live-m4-motion.test.ts holds the
// mechanics on AI plays at midfield; this file holds them everywhere else: on the short fields, under
// controllers that do odd things, and mirrored. Every play is run, then stepped again from its
// recorded intents, so each tick is checked against the world and not only the record.

import { describe, expect, it } from "vitest";
import { parseLiveData } from "../../../shared/src/live-schema";
import { createWorld, runLiveInsideRun, type Controller, type Intent, type LiveData, type LiveEvent, type LiveInput, type LiveRecord, type LiveRun, type PlayerView } from "../../src/live/index";
import { step } from "../../src/live/step";
import { decisiveEvent, toldEnding } from "../../src/live/why";
import type { World } from "../../src/live/world";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { loadEngineData } from "../support/engine-data";
import { FORMATIONS, fixedInput, LIVE_FILES, loadLiveData, PRESETS, recordBits } from "./support";

const data = loadLiveData();
/** F4, locked: two bodies closer than this, outside a shared block or pile, are an overlap. */
const OVERLAP = 0.4;
/** A tackler farther than this is out of reach (data). */
const REACH = data.insideRun.tackle.radiusYards;
const EPS = 1e-9;

type Controllers = ReadonlyMap<string, Controller>;
interface Traced {
  readonly input: LiveInput;
  readonly run: LiveRun;
  readonly bad: readonly string[];
  /** Ticks a tackler began wrapped on somebody. */
  readonly wrappedTicks: number;
  /** Ticks at or past the handoff tick that began with the quarterback still holding the ball, wrapped up. */
  readonly wrappedQbTicks: number;
  /** Ticks the ball was between the two men's hands. */
  readonly crossingTicks: number;
  /** "defender>blocker" for every block there was. */
  readonly blocks: ReadonlySet<string>;
}

const gap = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);
const between = (w: World, i: number, j: number): number => gap(w.x[i] as number, w.y[i] as number, w.x[j] as number, w.y[j] as number);
const CONTACT = ["tackle", "stuffed", "bigHit", "missedTackle", "brokenTackle", "fumble"];

/** Runs a play and lists every broken promise in it. */
function trace(input: LiveInput, d: LiveData = data, controllers?: Controllers): Traced {
  const run = runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers);
  const rec = run.record as LiveRecord;
  const w = createWorld(input, Rng.fromSeed(input.seed), d);
  const bad: string[] = [];
  const blocks = new Set<string>();
  const say = (text: string): void => void bad.push(`seed ${input.seed} ${input.formation} ${input.preset} at ${input.yardLine100}, tick ${w.tick}: ${text}`);
  let wrappedTicks = 0;
  let wrappedQbTicks = 0;
  let crossingTicks = 0;
  for (let t = 1; t < rec.ticks.length; t++) {
    const attachedBefore = w.attached.some((a) => a === 1);
    const qbHeld = attachedBefore && w.carrier === w.qb;
    const [bx, by] = [w.ballX, w.ballY];
    if (attachedBefore) wrappedTicks++;
    if (qbHeld && w.handoffTick === null && w.tick + 1 >= w.handoff.tick) wrappedQbTicks++;
    step(w, rec.ticks[t]?.intents ?? []);

    for (let i = 0; i < w.n; i++) {
      if (!Number.isFinite(w.x[i]) || !Number.isFinite(w.y[i])) say(`${w.slot[i]} is nowhere`);
      if ((w.blockA[i] as number) >= 0) blocks.add(`${w.ids[i]}>${w.ids[w.blockA[i] as number]}`);
      if ((w.blockB[i] as number) >= 0) blocks.add(`${w.ids[i]}>${w.ids[w.blockB[i] as number]}`);
      // A wrapped tackler touches his man, or lets go.
      if (!w.over && w.attached[i] === 1 && between(w, i, w.carrier) > REACH + EPS) say(`${w.slot[i]} holds the carrier from ${between(w, i, w.carrier).toFixed(2)} yd`);
      for (let j = i + 1; j < w.n; j++) {
        const sameBlock = w.engagedTo[i] === j || w.engagedTo[j] === i || ((w.engagedTo[i] as number) >= 0 && w.engagedTo[i] === w.engagedTo[j]);
        const pile = (w.attached[i] === 1 || i === w.carrier) && (w.attached[j] === 1 || j === w.carrier);
        if (!sameBlock && !pile && between(w, i, j) < OVERLAP - EPS) say(`${w.slot[i]} and ${w.slot[j]} are ${between(w, i, j).toFixed(3)} yd apart`);
      }
    }

    // The ball: finite, never faster than its carrier could run (the fall forward on the whistle's tick
    // aside), and out of a man's hands only on its way from the quarterback's to the back's.
    if (!Number.isFinite(w.ballX) || !Number.isFinite(w.ballY)) say("the ball is nowhere");
    const moved = gap(w.ballX, w.ballY, bx, by);
    if (!w.over && moved > (w.top[w.carrier] as number) * w.dt + EPS) say(`the ball moves ${moved.toFixed(2)} yd in a tick`);
    if (!w.over && gap(w.ballX, w.ballY, w.x[w.carrier] as number, w.y[w.carrier] as number) > EPS) {
      crossingTicks++;
      if (w.handoffTick === null || w.carrier !== w.rb) say("the ball is out of the carrier's hands with no handoff");
      else if (w.tick - w.handoffTick > 5) say(`the ball is still loose ${w.tick - w.handoffTick} ticks after the handoff`);
    }

    for (const e of w.tickEvents) {
      const other = e.other === null ? -1 : (w.index.get(e.other) as number);
      const carrier = w.index.get(e.carrier) as number;
      if (e.type === "handoff") {
        if (qbHeld) say("a wrapped quarterback hands off");
        if (between(w, w.qb, w.rb) > 0.8 + EPS) say(`the handoff is made from ${between(w, w.qb, w.rb).toFixed(2)} yd`);
      }
      if (CONTACT.includes(e.type)) {
        if (other < 0 || w.side[other] !== "X") say(`${e.type} names no defender`);
        else if (between(w, other, carrier) > REACH + EPS) say(`${e.type} by ${w.slot[other]} from ${between(w, other, carrier).toFixed(2)} yd`);
      }
      if (e.type === "blockBeaten" && !blocks.has(`${e.other}>${e.blocker}`)) say(`${e.other} beat a block ${e.blocker} never made`);
      if (e.type === "bounce" && Math.abs(w.x[carrier] as number) < d.insideRun.lanes.bounceX) say("a bounce inside the box");
    }
  }

  // The end: a whistle within the cap, told by an event that fits it, with somebody holding the ball.
  const last = rec.ticks[rec.ticks.length - 1];
  const has = (type: LiveEvent["type"]): boolean => run.events.some((e) => e.type === type);
  if (!w.over || last?.status !== "dead") say("the play has no whistle");
  if (run.ticks > d.insideRun.clock.maxTicks) say("the play runs past the cap");
  if (last?.ball.carrierId !== w.ids[w.carrier]) say("nobody has the ball at the end");
  const needs: Readonly<Record<LiveRun["endState"], LiveEvent["type"]>> = { tackled: "tackle", touchdown: "touchdown", safety: "safety", fumbleLost: "fumble", fumbleRetained: "fumble", outOfBounds: "outOfBounds", whistled: "tickCap" };
  if (!has(needs[run.endState]) && !(run.endState === "safety" && run.tickCapped)) say(`it ends ${run.endState} with no ${needs[run.endState]} event`);
  if (!Number.isFinite(run.yards) || run.yards > input.yardLine100 || run.yards < input.yardLine100 - 110) say(`it gains ${run.yards}`);
  return { input, run, bad, wrappedTicks, wrappedQbTicks, crossingTicks, blocks };
}

const broken = (plays: readonly Traced[]): string[] => plays.flatMap((p) => p.bad).slice(0, 6);
const share = <T>(xs: readonly T[], f: (x: T) => boolean): number => xs.filter(f).length / xs.length;
const has = (p: Traced, type: LiveEvent["type"]): boolean => p.run.events.some((e) => e.type === type);

// ---------------------------------------------------------------- AI plays, the whole field

const mixed: readonly Traced[] = Array.from({ length: 2600 }, (_, k) => trace(fixedInput(k, 710000)));

describe("AI plays all over the field", () => {
  it("keep every promise on every tick: reach, room between bodies, the ball from hand to hand, a whistle that fits", () => {
    expect(broken(mixed)).toEqual([]);
    // The checks had something to check.
    expect(mixed.reduce((n, p) => n + p.wrappedTicks, 0)).toBeGreaterThan(1000);
    expect(mixed.reduce((n, p) => n + p.crossingTicks, 0)).toBeGreaterThan(1000);
    for (const type of ["tackle", "missedTackle", "brokenTackle", "blockBeaten", "bounce", "stuffed"] as const) expect(mixed.some((p) => has(p, type)), type).toBe(true);
  });

  // 6.5% of the official re-tune's plays (8.4% before it, 0.0% when it was lost). The band is wide on
  // purpose: neither gone nor what an inside run mostly does.
  it("the bounce outside happens in 3% to 15% of plays, to each side", () => {
    const bounced = mixed.filter((p) => has(p, "bounce"));
    expect(bounced.length / mixed.length).toBeGreaterThan(0.03);
    expect(bounced.length / mixed.length).toBeLessThan(0.15);
    const left = share(bounced, (p) => {
      const e = p.run.events.find((v) => v.type === "bounce") as LiveEvent;
      const rec = p.run.record as LiveRecord;
      return (rec.ticks[e.tick]?.positions[2 * rec.players.findIndex((q) => q.id === e.carrier)] as number) < 0;
    });
    expect(left).toBeGreaterThan(0.3);
    expect(left).toBeLessThan(0.7);
  });
});

describe("the why line names a man who was there", () => {
  it("every player in it is in the event it opens with, or in the ending it tells", () => {
    const bad: string[] = [];
    for (const { run } of mixed) {
      const e = decisiveEvent(data.why, run.events);
      const end = toldEnding(data.why, run.events, e);
      const there = new Set([e, end].flatMap((v) => (v === null ? [] : [v.carrier, v.other, v.blocker ?? null])));
      const allowed = new Set(run.players.filter((p) => there.has(p.id)).map((p) => p.name));
      for (const p of run.players) if (run.why.includes(p.name) && ![...allowed].some((n) => n.includes(p.name))) bad.push(`seed ${run.seed}: ${p.name} in "${run.why}"`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("a beaten block opens it only on a run short of par 4, for the man who made the stop, off a blocker who had him", () => {
    const opened = mixed.flatMap((p) => {
      const e = decisiveEvent(data.why, p.run.events);
      return e?.type === "blockBeaten" ? [{ p, e }] : [];
    });
    expect(opened.length).toBeGreaterThan(50);
    for (const { p, e } of opened) {
      const stop = p.run.events.filter((v) => ["tackle", "stuffed", "bigHit", "fumble"].includes(v.type)).at(-1);
      expect(stop?.other, `seed ${p.run.seed}`).toBe(e.other);
      expect(p.run.yards, `seed ${p.run.seed}`).toBeLessThan(4);
      expect(p.blocks.has(`${e.other}>${e.blocker}`), `seed ${p.run.seed}`).toBe(true);
      const name = (id: string | null | undefined): string => p.run.players.find((q) => q.id === id)?.name ?? "nobody";
      expect(p.run.why).toContain(`${name(e.other)} beat ${name(e.blocker)}'s block.`);
    }
  });

  it("a run of par or better that the offense did something on never opens with the defense", () => {
    const long = mixed.filter((p) => p.run.yards >= 4 && p.run.events.some((e) => ["holeOpened", "cut", "bounce", "missedTackle", "brokenTackle"].includes(e.type) && p.run.progress > e.progress));
    expect(long.length).toBeGreaterThan(300);
    const wrong = long.filter((p) => ["blockBeaten", "bigHit", "stuffed", "tackle", "fumble", "safety"].includes(decisiveEvent(data.why, p.run.events)?.type ?? ""));
    expect(wrong.map((p) => `seed ${p.run.seed}: ${p.run.yards} yd, "${p.run.why}"`)).toEqual([]);
  });
});

// ---------------------------------------------------------------- the short fields

describe("short yardage, the goal line and backed up", () => {
  const SITUATIONS = [
    { name: "3rd and 1 at midfield", yardLine100: 50, down: 3, distance: 1 },
    { name: "goal to go from the 1", yardLine100: 1, down: 4, distance: 1 },
    { name: "goal to go from the 3", yardLine100: 3, down: 2, distance: 3 },
    { name: "backed up on the own 1", yardLine100: 99, down: 1, distance: 10 },
  ] as const;
  for (const [s, { name, ...at }] of SITUATIONS.entries()) {
    it(`${name}: every formation against every preset hands off, ends and keeps every promise`, () => {
      const plays: Traced[] = [];
      for (let k = 0; k < FORMATIONS.length * PRESETS.length * 5; k++) plays.push(trace({ ...fixedInput(k, 720000 + 1000 * s), ...at }));
      expect(new Set(plays.map((p) => `${p.input.formation} ${p.input.preset}`)).size).toBe(FORMATIONS.length * PRESETS.length);
      expect(broken(plays)).toEqual([]);
      expect(share(plays, (p) => has(p, "handoff"))).toBeGreaterThan(0.95);
      expect(plays.filter((p) => p.run.tickCapped).map((p) => p.run.seed)).toEqual([]);
      // Not a formality either way: the offense gets its yard on some and is stopped on others.
      const made = share(plays, (p) => p.run.yards >= Math.min(at.distance, at.yardLine100));
      expect(made).toBeGreaterThan(0.05);
      expect(made).toBeLessThan(0.95);
      for (const { run } of plays) {
        if (run.endState === "touchdown") expect(run.yards).toBe(at.yardLine100);
        else expect(run.yards).toBeLessThan(at.yardLine100);
        // A safety is a ball behind the own goal line, and only from the own end of the field.
        if (run.endState === "safety") expect(run.yards).toBeLessThanOrEqual(at.yardLine100 - 100);
        if (at.yardLine100 !== 99) expect(run.endState).not.toBe("safety");
      }
    });
  }
});

// ---------------------------------------------------------------- odd controllers

const go = (x: number, y: number, action: Intent["action"] = null, target: string | null = null): Intent => ({ move: { x, y }, action, target });
const carrierOf = (v: PlayerView): PlayerView["players"][number] | undefined => v.players.find((p) => p.hasBall);
/** Straight at a man at full effort, asking for `action` on him. */
const at = (v: PlayerView, p: PlayerView["players"][number] | undefined, action: Intent["action"]): Intent => (p === undefined ? go(0, 0) : go((p.x - v.self.x) * 1e3, (p.y - v.self.y) * 1e3, action, p.id));

/** What an outside controller might do. None keeps state, so a play can be run twice. */
const ODD: Readonly<Record<string, (v: PlayerView) => Intent>> = {
  "never moves": () => go(0, 0),
  "aims past the end of the numbers": (v) => go(v.self.index % 2 === 0 ? 1e308 : -1e308, 1e308, "tackle", carrierOf(v)?.id ?? null),
  "aims at nothing": () => go(Number.NaN, Number.POSITIVE_INFINITY, "engage", "nobody"),
  "runs the wrong way": (v) => go(0, v.self.side === "O" ? -1 : 1),
  "turns around every tick": (v) => go(v.tick % 2 === 0 ? 1 : -1, v.tick % 4 < 2 ? 1 : -1, v.self.side === "O" ? "cut" : "tackle", carrierOf(v)?.id ?? null),
  "runs at the ball": (v) => at(v, carrierOf(v), v.self.side === "O" ? "engage" : "tackle"),
  "sprints to the sideline": (v) => go(v.self.index % 2 === 0 ? 1 : -1, 0),
  "grabs the runner and pulls away": (v) => {
    const c = carrierOf(v);
    if (c === undefined || Math.hypot(c.x - v.self.x, c.y - v.self.y) > 1) return at(v, c, "tackle");
    return go(v.self.x - c.x, v.self.y - c.y, "tackle", c.id);
  },
};

const ids = (input: LiveInput, pick: (w: World, i: number) => boolean): string[] => {
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  return w.ids.filter((_, i) => pick(w, i));
};
const steer = (who: readonly string[], decide: (v: PlayerView) => Intent): Controllers => new Map(who.map((id) => [id, { decide }]));

const WHO: Readonly<Record<string, (w: World, i: number) => boolean>> = {
  "the back": (w, i) => i === w.rb,
  "the quarterback": (w, i) => i === w.qb,
  "the offense but the back": (w, i) => w.side[i] === "O" && i !== w.rb,
  "the defense": (w, i) => w.side[i] === "X",
  "all 22": () => true,
};

describe("a controller that does odd things cannot break the play", () => {
  for (const [name, decide] of Object.entries(ODD)) {
    it(`${name}: whoever he steers, every promise holds and the play ends`, () => {
      const plays: Traced[] = [];
      let k = 0;
      for (const pick of Object.values(WHO))
        for (let j = 0; j < 13; j++, k++) {
          // 13 plays walk fixedInput's 13 yard lines, from the 1 to the own 1.
          const input = fixedInput(k, 730000);
          plays.push(trace(input, data, steer(ids(input, pick), decide)));
        }
      expect(broken(plays)).toEqual([]);
    });
  }

  it("a quarterback wrapped up before the exchange keeps the ball, however the rush gets to him", () => {
    const plays = Array.from({ length: 120 }, (_, k) => {
      const input = { ...fixedInput(k, 740000), yardLine100: 50 };
      // The rush runs free at him: nobody blocks, and the back waits where he lined up until the ball is due.
      const controllers = new Map([
        ...steer(ids(input, (w, i) => w.side[i] === "O"), () => go(0, 0)),
        ...steer(ids(input, (w, i) => i === w.rb), (v) => (v.self.hasBall ? go(0, 1) : at(v, carrierOf(v), null))),
        ...steer(ids(input, (w, i) => w.side[i] === "X"), (v) => at(v, carrierOf(v), "tackle")),
      ]);
      return trace(input, data, controllers);
    });
    expect(broken(plays)).toEqual([]);
    const held = plays.filter((p) => p.wrappedQbTicks > 0);
    expect(held.length).toBeGreaterThan(10);
  });

  it("the same seed and the same odd controllers give the same bits", () => {
    for (const [n, decide] of Object.values(ODD).entries())
      for (let k = 0; k < 5; k++) {
        const input = fixedInput(13 * n + k, 750000);
        const play = (): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), data, steer(ids(input, (_, i) => (i + k) % 2 === 0), decide));
        expect(recordBits(play()), `seed ${input.seed}`).toEqual(recordBits(play()));
      }
  });
});

// ---------------------------------------------------------------- mirrored plays

describe("a mirrored play is the same play, left for right", () => {
  const facing = (mirrorShare: 0 | 1): LiveData => ({ ...data, insideRun: { ...data.insideRun, handoff: { ...data.insideRun.handoff, mirrorShare } } });
  const plain = facing(0);
  const mirrored = facing(1);
  const world = (input: LiveInput, d: LiveData): World => createWorld(input, Rng.fromSeed(input.seed), d);

  it("at the snap: everyone's spot, the mesh and the called lane are flipped", () => {
    for (let k = 0; k < 52; k++) {
      const input = fixedInput(k, 760000);
      const a = world(input, plain);
      const b = world(input, mirrored);
      expect([...b.x].map((x) => 0 - x)).toEqual([...a.x].map((x) => x + 0));
      expect([...b.y]).toEqual([...a.y]);
      expect([b.handoff.laneX, b.handoff.qb.x, b.handoff.rb.x]).toEqual([-a.handoff.laneX, -a.handoff.qb.x, -a.handoff.rb.x]);
    }
  });

  it("at the snap: every man has the same assignment on both sides", () => {
    const bad: string[] = [];
    for (let k = 0; k < FORMATIONS.length * PRESETS.length; k++) {
      const input = { ...fixedInput(k, 760000), yardLine100: 50 };
      const a = world(input, plain);
      const b = world(input, mirrored);
      a.assignment.forEach((job, i) => {
        if (job.text !== b.assignment[i]?.text) bad.push(`${input.formation} ${input.preset} ${a.slot[i]}: "${job.text}", mirrored "${b.assignment[i]?.text}"`);
      });
    }
    expect(bad).toEqual([]);
  });

  it("a man at speed who is told to turn right around turns the mirrored way in the mirrored play", () => {
    const turn = (sign: 1 | -1): World => {
      const input = { ...fixedInput(0, 761000), yardLine100: 50 };
      const w = world(input, plain);
      const lb = w.side.lastIndexOf("X");
      // Alone in the open field at 6 yd/s across, and he wants to go straight back.
      w.x[lb] = 0;
      w.y[lb] = 30;
      w.startMs[lb] = 0;
      w.hx[lb] = sign;
      w.hy[lb] = 0;
      w.speed[lb] = 6;
      w.vx[lb] = 6 * sign;
      return step(w, w.ids.map((_, i) => (i === lb ? go(-sign, 0) : go(0, 0))));
    };
    const a = turn(1);
    const b = turn(-1);
    const lb = a.side.lastIndexOf("X");
    expect(b.x[lb]).toBeCloseTo(-(a.x[lb] as number), 12);
    expect(b.y[lb]).toBeCloseTo(a.y[lb] as number, 12);
  });

  it("over 2,000 pairs neither side gains more, is stuffed more or breaks more long runs", () => {
    const N = 2000;
    const diffs: Record<"yards" | "stuffed" | "tenPlus", number[]> = { yards: [], stuffed: [], tenPlus: [] };
    for (let k = 0; k < N; k++) {
      const input = fixedInput(k, 770000);
      const [a, b] = [plain, mirrored].map((d) => runLiveInsideRun(input, Rng.fromSeed(input.seed), d, undefined, { record: false }).yards) as [number, number];
      diffs.yards.push(b - a);
      diffs.stuffed.push(Number(b <= 0) - Number(a <= 0));
      diffs.tenPlus.push(Number(b >= 10) - Number(a >= 10));
    }
    for (const [name, d] of Object.entries(diffs)) {
      const mean = d.reduce((s, v) => s + v, 0) / N;
      const se = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / N / N);
      expect(Math.abs(mean), `${name}: ${mean.toFixed(3)}, standard error ${se.toFixed(3)}`).toBeLessThanOrEqual(3 * se);
    }
  }, 60_000);
});

// ---------------------------------------------------------------- the new data field

describe("body.squeezeYards", () => {
  const parse = (edit: (body: Record<string, unknown>) => void): LiveData => {
    const insideRun = structuredClone(readJson(LIVE_FILES.insideRun)) as { body: Record<string, unknown> };
    edit(insideRun.body);
    return parseLiveData({ insideRun, alignments: readJson(LIVE_FILES.alignments), fronts: readJson(LIVE_FILES.fronts), why: readJson(LIVE_FILES.why) }, loadEngineData().personnel);
  };

  it("is 0.55 in the file, and the file as it is parses", () => {
    expect(parse(() => undefined).insideRun.body.squeezeYards).toBe(0.55);
  });

  for (const [name, value] of Object.entries({ zero: 0, negative: -0.55, "not a number": Number.NaN, infinite: Number.POSITIVE_INFINITY, text: "0.55", null: null, missing: undefined }))
    it(`${name} is refused, and the error names the field`, () => {
      expect(() =>
        parse((body) => {
          if (value === undefined) delete body["squeezeYards"];
          else body["squeezeYards"] = value;
        }),
      ).toThrow(/squeezeYards/);
    });

  it("a misspelled field beside it is refused", () => {
    expect(() => parse((body) => (body["squeezeYard"] = 0.55))).toThrow(/squeezeYard/);
  });

  it("is read: another value changes the plays and keeps every promise", () => {
    const wide = parse((body) => (body["squeezeYards"] = 0.7));
    const plays = Array.from({ length: 200 }, (_, k) => trace(fixedInput(k, 710000), wide));
    expect(broken(plays)).toEqual([]);
    expect(plays.some((p, k) => p.run.yards !== mixed[k]?.run.yards)).toBe(true);
  });
});
