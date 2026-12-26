// Live play spike, milestone 4: Joseph's rulings of 2026-12-26 (and his second one of that day: a
// runner moving faster than 2 yards a second is not whistled), tested from their text and not from the
// code (docs/DECISIONS.md, "Milestone 4: star back, stopped-progress whistle and the live data fields";
// docs/RULES.md, stopped forward progress; docs/specs/spike-live-play-sim.md). live-m4-whistle.test.ts
// holds the whistle on whole plays; this file puts the runner on exact spots, tick by tick, so the
// boundaries are exact, and covers the bad data values and what a star back is worth.

import { describe, expect, it } from "vitest";
import { parseLiveData } from "../../../shared/src/live-schema";
import type { Player, TeamPool } from "../../../shared/src/engine";
import { createWorld, liveRunToPlayResult, runLiveInsideRun, type Controller, type Intent, type LiveData, type LiveInput, type LiveRecord, type LiveRun } from "../../src/live/index";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { loadEngineData } from "../support/engine-data";
import { fixedInput, LIVE_FILES, loadLiveData, team } from "./support";

const data = loadLiveData();
/** The rulings: 0.25 yards in 1.0 s, at 50 ms a tick, and no faster than 2 yards a second. */
const SECOND = 20;
const QUARTER = 0.25;
const SLOW = 2;
const CAP = 280;

const base: LiveInput = { ...fixedInput(0, 840000), yardLine100: 50, down: 1, distance: 10, formation: "underCenter", preset: "nickelCover3" };
const NOTHING: Intent = { move: { x: 0, y: 0 }, action: null, target: null };

type Inside = LiveData["insideRun"];
type Changes = { readonly [K in keyof Inside]?: Partial<Inside[K]> };
/** The data with some of inside-run.json's numbers changed. */
function withData(changes: Changes): LiveData {
  const d = structuredClone(data);
  for (const [part, v] of Object.entries(changes)) Object.assign(d.insideRun[part as keyof Inside] as object, v);
  return d;
}

// ---------------------------------------------------------------- the runner on exact spots

/** Where the runner is at the end of tick `t` after the handoff: his y, or [x, y]. */
type Path = (t: number) => number | readonly [number, number];
interface Script {
  readonly path: Path;
  /** His own sideways speed on each tick after the handoff, yards a second (default 0: he is put on his spots at rest). Then `path` gives only his y. */
  readonly run?: (t: number) => number;
  readonly yardLine100?: number;
  readonly d?: LiveData;
  /** The quarterback and the back meet on this tick (default: the formation's); never, if null. */
  readonly meetAt?: number | null;
  /** On this tick after the handoff a free defender has a hand on the runner and tackles. */
  readonly hitAt?: number;
}
interface Scripted {
  readonly w: World;
  /** The tick after the handoff the play ended on (or the tick itself, with no handoff). */
  readonly ended: number;
  readonly types: readonly string[];
  readonly hitter: string;
}

/** Plays one run with everybody else standing far away and the runner put on his spot before every tick. */
function scripted(s: Script): Scripted {
  const input = { ...base, yardLine100: s.yardLine100 ?? 50 };
  const w = createWorld(input, Rng.fromSeed(input.seed), s.d ?? data);
  // Spots are written for a run called to the right; one called to the left is its mirror image.
  const put = (i: number, x: number, y: number): void => {
    w.x[i] = w.hand * x;
    w.y[i] = y;
    w.vx[i] = w.vy[i] = w.speed[i] = 0;
  };
  // The rest: 1.8 yards apart, on both sides, nobody within 5 yards of the middle.
  const away = Math.min(20, w.goalLineY + 5);
  let spot = 0;
  for (let i = 0; i < w.n; i++) {
    if (i === w.qb || i === w.rb) continue;
    put(i, (spot % 2 === 0 ? 1 : -1) * (6 + 1.8 * Math.floor(spot / 2)), away);
    spot++;
  }
  const hitter = w.position.indexOf("LB");
  const meetAt = s.meetAt === undefined ? w.handoff.tick : s.meetAt;
  while (!w.over) {
    const next = w.tick + 1;
    const intents: Intent[] = w.ids.map(() => NOTHING);
    if (w.handoffTick === null) {
      put(w.qb, 0, -4);
      if (meetAt === null || next < meetAt) put(w.rb, 0, -8);
      else put(w.rb, 0.7, -4);
    } else {
      if (next === w.handoffTick + 3) put(w.qb, -4, -7);
      const at = s.path(next - w.handoffTick);
      const [x, y] = typeof at === "number" ? [0.7, at] : at;
      put(w.rb, x, y);
      const v = s.run?.(next - w.handoffTick) ?? 0;
      if (v > 0) {
        // Already at that speed, asking for exactly it: he ends the tick 1/20 of it farther on.
        w.hx[w.rb] = w.hand;
        w.hy[w.rb] = 0;
        w.speed[w.rb] = v;
        w.vx[w.rb] = w.hand * v;
        const effort = v / ((w.top[w.rb] as number) * (s.d ?? data).insideRun.carrier.speedShare);
        intents[w.rb] = { ...NOTHING, move: { x: w.hand * effort, y: 0 } };
      }
      if (next - w.handoffTick === s.hitAt) {
        put(hitter, x, y + 0.9);
        intents[hitter] = { ...NOTHING, action: "tackle", target: w.ids[w.rb] as string };
      }
    }
    step(w, intents);
  }
  return { w, ended: w.tick - (w.handoffTick ?? 0), types: w.events.map((e) => e.type), hitter: w.ids[hitter] as string };
}

/** Stands at -4 (where he took the ball) until tick `t`, then at y. */
const thenAt = (t: number, y: number): Path => (k) => (k < t ? -4 : y);

describe("the whistle's boundary", () => {
  it("comes on the 20th tick after the handoff, not the 19th, for a runner who never moves", () => {
    const { w, ended, types } = scripted({ path: () => -4 });
    expect(w.handoffTick).toBe(w.handoff.tick);
    expect([w.endState, ended, w.progress, w.tickCapped]).toEqual(["whistled", SECOND, -4, false]);
    expect(types).toEqual(["handoff", "tickCap"]);
  });

  it("exactly 0.25 yards in the second is dead; a hair more is not", () => {
    const dead = scripted({ path: thenAt(SECOND, -4 + QUARTER) });
    expect([dead.ended, dead.w.progress, dead.w.endState]).toEqual([SECOND, -3.75, "whistled"]);
    // The step at tick 20 is in every window until the one that starts there.
    const alive = scripted({ path: thenAt(SECOND, -4 + QUARTER + 1e-6) });
    expect(alive.ended).toBe(2 * SECOND);
  });

  it("counts any one second, not the time since the handoff: a gain keeps him alive for one second more", () => {
    for (const t of [5, 10, 19]) expect(scripted({ path: thenAt(t, 3) }).ended, `3 yards on tick ${t}`).toBe(t + SECOND);
    // One tick too late.
    expect(scripted({ path: thenAt(SECOND + 1, 3) }).ended).toBe(SECOND);
  });

  it("a steady creep of 0.25 yards a second is dead, a slightly faster one runs to the cap", () => {
    // 1/64 of a yard a tick is exact in binary: 16 ticks make 0.25, so 20 make 0.3125.
    const fast = scripted({ path: (t) => -4 + t / 64 });
    expect([fast.w.tick, fast.w.tickCapped]).toEqual([CAP, true]);
    expect(fast.w.events.at(-1)?.stopped).toBeUndefined();
    const slow = scripted({ path: (t) => -4 + t / 128 });
    expect([slow.ended, slow.w.endState]).toEqual([SECOND, "whistled"]);
  });

  it("only forward progress counts: walking back or sideways does not keep the play alive, and the ball is dead at his furthest", () => {
    // 0.08 yards a tick is 1.6 yards a second.
    const back = scripted({ path: (t) => (t < 5 ? -4 : 3 - 0.08 * (t - 5)) });
    expect([back.ended, back.w.progress, back.w.endState]).toEqual([5 + SECOND, 3, "whistled"]);
    // Regaining ground he had already made is no progress either.
    const again = scripted({ path: (t) => (t < 5 ? -4 : t < 15 ? 3 - 0.08 * (t - 5) : 2.2 + 0.08 * (t - 15)) });
    expect([again.ended, again.w.progress]).toEqual([5 + SECOND, 3]);
    const side = scripted({ path: () => -4, run: () => 1.6 });
    expect([side.ended, side.w.progress, side.w.endState]).toEqual([SECOND, -4, "whistled"]);
  });

  it("a runner over 2 yards a second is not whistled, however long he makes no progress; at 2 or under he is", () => {
    for (const v of [SLOW + 0.01, 3, 6]) {
      const x = scripted({ path: () => -4, run: () => v });
      expect([x.w.tick, x.w.tickCapped, x.w.events.at(-1)?.stopped], `${v} yd/s`).toEqual([CAP, true, undefined]);
    }
    for (const v of [SLOW - 0.01, 1, 0.1]) expect(scripted({ path: () => -4, run: () => v }).ended, `${v} yd/s`).toBe(SECOND);
  });

  it("the second is one he was slow for all of: a runner who pulls up gets a whole second from there, and one quick tick starts it again", () => {
    for (const t of [10, 30, 60]) expect(scripted({ path: () => -4, run: (k) => (k <= t ? 5 : 0) }).ended, `runs until tick ${t}`).toBe(t + SECOND);
    expect(scripted({ path: () => -4, run: (k) => (k === 12 ? 5 : 0) }).ended).toBe(12 + SECOND);
  });

  it("follows clock.stoppedTicks, clock.stoppedYards and clock.stoppedSpeed in the data", () => {
    expect(scripted({ path: () => -4, run: () => 3, d: withData({ clock: { stoppedSpeed: 4 } }) }).ended).toBe(SECOND);
    expect(scripted({ path: () => -4, run: () => 1, d: withData({ clock: { stoppedSpeed: 0.5 } }) }).w.tickCapped).toBe(true);
    expect(scripted({ path: () => -4, d: withData({ clock: { stoppedTicks: 30 } }) }).ended).toBe(30);
    const yard = withData({ clock: { stoppedYards: 1 } });
    expect(scripted({ path: thenAt(SECOND, -3), d: yard }).ended).toBe(SECOND);
    expect(scripted({ path: thenAt(SECOND, -2.99), d: yard }).ended).toBe(2 * SECOND);
  });
});

describe("before the handoff", () => {
  it("time standing in the backfield never counts: the second starts at the handoff, however late", () => {
    for (const meetAt of [40, 100]) {
      const { w, ended } = scripted({ path: () => -4, meetAt });
      expect([w.handoffTick, ended, w.endState]).toEqual([meetAt, SECOND, "whistled"]);
    }
  });

  it("a quarterback who keeps the ball is never whistled, only capped", () => {
    const { w, types } = scripted({ path: () => -4, meetAt: null });
    expect(types).not.toContain("handoff");
    expect([w.tick, w.tickCapped, w.endState]).toEqual([CAP, true, "whistled"]);
    expect(w.events.at(-1)?.stopped).toBeUndefined();
  });
});

describe("something else on the whistle's tick wins", () => {
  // He makes 5 yards on tick 5 and stands there: the whistle is due on tick 25.
  const due = 5 + SECOND;
  const stood = thenAt(5, 5);
  const sure = { wrapByScore: [[0, 1]], breakByScore: [[0, 0]], fallByCarry: [[0, 0]] } as unknown as Partial<Inside["tackle"]>;
  const noFumble = { perHit: 0 };
  const ends = (x: Scripted): readonly unknown[] => [x.ended, x.w.endState, x.types.includes("tickCap")];

  it("(control) with nothing else it is the whistle", () => {
    expect(ends(scripted({ path: stood }))).toEqual([due, "whistled", true]);
  });

  it("a touchdown", () => {
    const near = (last: number): Path => (t) => (t < 5 ? -4 : t < due ? 49.9 : last);
    expect(ends(scripted({ path: near(49.95) }))).toEqual([due, "whistled", true]);
    const td = scripted({ path: near(50) });
    expect(ends(td)).toEqual([due, "touchdown", false]);
    expect(td.w.progress).toBe(50);
  });

  it("a tackle, credited to the tackler", () => {
    const x = scripted({ path: stood, hitAt: due, d: withData({ tackle: { ...sure, wrapHit: 5 }, fumble: noFumble }) });
    expect(ends(x)).toEqual([due, "tackled", false]);
    expect(x.w.events.at(-1)).toMatchObject({ type: "tackle", other: x.hitter });
  });

  it("a fumble, lost or kept", () => {
    for (const [lostShare, state] of [[1, "fumbleLost"], [0, "fumbleRetained"]] as const) {
      const fumble = { perHit: 1, lostShare, byBallSecurity: [[0, 1]], byForce: [[0, 1]] } as unknown as Partial<Inside["fumble"]>;
      const x = scripted({ path: stood, hitAt: due, d: withData({ tackle: { ...sure, wrapHit: 0.1 }, fumble }) });
      expect(ends(x)).toEqual([due, state, false]);
      expect(x.types).toContain("fumble");
    }
  });

  it("stepping out of bounds", () => {
    const wide = data.insideRun.field.widthYards / 2;
    const x = scripted({ path: (t) => (t < 5 ? -4 : [t < due ? wide - 0.1 : wide + 0.1, 5]) });
    expect(ends(x)).toEqual([due, "outOfBounds", false]);
  });

  it("but a miss, or a wrap that does not bring him down, does not: the whistle comes and nobody gets a tackle", () => {
    const miss = scripted({ path: stood, hitAt: due, d: withData({ tackle: { ...sure, wrapByScore: [[0, 0]] as never } }) });
    expect(miss.types).toContain("missedTackle");
    const wrap = scripted({ path: stood, hitAt: due, d: withData({ tackle: { ...sure, wrapHit: 0.1 }, fumble: noFumble }) });
    expect(wrap.w.attached.some((a) => a === 1)).toBe(true);
    for (const x of [miss, wrap]) {
      expect(ends(x)).toEqual([due, "whistled", true]);
      expect(x.types).not.toContain("tackle");
      expect(x.w.events.at(-1)).toMatchObject({ type: "tickCap", stopped: true, other: null });
    }
  });
});

describe("at his own goal line (from the own 1, so the goal line is 1 yard back)", () => {
  const at = (path: Path): Scripted => scripted({ path, yardLine100: 99 });

  it("forward progress behind it is a safety, in front of it is not", () => {
    const behind = at(thenAt(5, -1.05));
    expect([behind.ended, behind.w.endState, behind.w.progress, behind.w.tickCapped]).toEqual([5 + SECOND, "safety", -1.05, false]);
    expect(behind.types).toEqual(["handoff", "safety"]);
    const front = at(thenAt(5, -0.95));
    expect([front.ended, front.w.endState, front.w.progress]).toEqual([5 + SECOND, "whistled", -0.95]);
  });

  it("it is where his progress ended that counts, not where he stands: he came out to the 1 and went back in", () => {
    const x = at((t) => (t < 5 ? -4 : t < 10 ? 0 : -3));
    expect([x.ended, x.w.endState, x.w.progress]).toEqual([5 + SECOND, "whistled", 0]);
  });
});

// ---------------------------------------------------------------- whole plays, with controllers

const rbOf = (r: LiveRun): LiveRun["players"][number] => r.players.find((p) => p.position === "RB") as LiveRun["players"][number];

/** A whole play: the defense runs away downfield, and once he has the ball the back does `then`. */
function play(input: LiveInput, then: Controller, d: LiveData = data): LiveRun {
  const probe = createWorld(input, Rng.fromSeed(input.seed), d);
  const rb = probe.ids[probe.rb];
  const off = new Set(probe.ids.filter((_, i) => probe.side[i] === "X"));
  const flee: Controller = { decide: () => ({ move: { x: 0, y: 1 }, action: null, target: null }) };
  // He is the AI's until the tick after the exchange.
  return runLiveInsideRun(input, Rng.fromSeed(input.seed), d, { controllerFor: (id, tick) => (off.has(id) ? flee : id === rb && tick > probe.handoff.tick ? then : undefined) });
}
/** Runs straight up to y and stops there. */
const upTo = (y: number): Controller => ({ decide: (v) => ({ move: { x: 0, y: v.self.y < y ? 0.35 : 0 }, action: null, target: null }) });

describe("the event, the why line and the PlayResult", () => {
  const cases = [
    { name: "a gain", run: play(base, upTo(4)), line: (n: string, y: number) => `The whistle blew with ${n} stopped after ${y} yards.`, sign: 1 },
    { name: "no gain", run: play(base, upTo(-0.3)), line: (n: string) => `The whistle blew with ${n} stopped at the line.`, sign: 0 },
    { name: "a loss", run: play(base, upTo(-9)), line: (n: string, y: number) => `The whistle blew with ${n} stopped ${-y} yards behind the line.`, sign: -1 },
  ];

  it.each(cases)("$name: one stopped event with the runner and nobody else, and the line tells it", ({ run, line, sign }) => {
    expect([run.endState, run.tickCapped, Math.sign(run.yards)]).toEqual(["whistled", false, sign]);
    const rb = rbOf(run);
    expect(run.events.filter((e) => e.type === "tickCap")).toHaveLength(1);
    expect(run.events.at(-1)).toMatchObject({ type: "tickCap", stopped: true, tick: run.ticks, carrier: rb.id, other: null, blocker: null, progress: run.progress });
    expect(run.why).toContain(line(rb.name, run.yards));
    for (const p of run.players) if (p.side === "X") expect(run.why).not.toContain(p.name);
  });

  it.each(cases)("$name: converts to a run dead in bounds at his forward progress, no tackler, the offense's ball", ({ run }) => {
    const { detail, ...rest } = liveRunToPlayResult(run, base, data);
    expect(rest).toEqual({ kind: "run", seconds: Math.round((run.ticks * 50) / 1000 + 1e-9), end: { spot: 50 + run.yards, possession: "offense" } });
    expect(detail).toMatchObject({ why: run.why, live: true, seed: base.seed });
    expect((detail as { participants: unknown }).participants).toEqual({ ballCarrier: rbOf(run).id });
  });

  it("behind his own goal line it converts to a safety, and the line says so and not that a whistle blew", () => {
    const input = { ...base, yardLine100: 99 };
    const run = play(input, upTo(-9));
    expect([run.endState, run.tickCapped]).toEqual(["safety", false]);
    expect(run.why).toContain("safety");
    expect(run.why).not.toMatch(/whistle/i);
    const { detail, ...rest } = liveRunToPlayResult(run, input, data);
    // -1 is the engine's spot for the offense's own end zone.
    expect(rest).toMatchObject({ kind: "run", end: { spot: -1, possession: "offense" } });
    expect((detail as { participants: unknown }).participants).toEqual({ ballCarrier: rbOf(run).id });
  });
});

describe("left and right", () => {
  it("the boundary is the same tick and the same 0.25 yards on a run called either way", () => {
    const paths: readonly Path[] = [() => -4, thenAt(SECOND, -4 + QUARTER), thenAt(SECOND, -4 + QUARTER + 1e-6), thenAt(5, 3), (t) => [0.7 + 0.08 * t, -4]];
    for (const [k, path] of paths.entries()) {
      const [a, b] = ([0, 1] as const).map((mirrorShare) => scripted({ path, d: withData({ handoff: { mirrorShare } }) })) as [Scripted, Scripted];
      expect(b.w.hand, `path ${k}`).toBe(-a.w.hand);
      expect([b.ended, b.w.endState, b.w.progress, b.types], `path ${k}`).toEqual([a.ended, a.w.endState, a.w.progress, a.types]);
      expect(b.w.x[b.w.rb]).toBe(-(a.w.x[a.w.rb] as number));
    }
  });

  // At a walk he is whistled, at a run he never is and goes out of bounds.
  it.each([["walking", 0.15, "whistled", 1], ["running", 1, "outOfBounds", 20]] as const)("a back %s sideways ends at the same tick and spot either way", (_, effort, end, wideBy) => {
    const [a, b] = ([0, 1] as const).map((mirrorShare) => {
      // Toward the called side, whichever that is.
      const wide: Controller = { decide: (v) => ({ move: { x: effort * Math.sign(v.handoff.laneX), y: 0 }, action: null, target: null }) };
      return play(base, wide, withData({ handoff: { mirrorShare } }));
    }) as [LiveRun, LiveRun];
    const xy = (r: LiveRun): readonly number[] => (r.record as LiveRecord).ticks.at(-1)?.positions ?? [];
    const rb = a.players.indexOf(rbOf(a));
    expect(Math.abs(xy(a)[2 * rb] as number)).toBeGreaterThan(wideBy);
    expect(a.endState).toBe(end);
    expect(a.events.some((e) => e.stopped === true)).toBe(end === "whistled");
    expect([b.endState, b.ticks, b.progress, b.yards, b.why]).toEqual([a.endState, a.ticks, a.progress, a.yards, a.why]);
    xy(a).forEach((v, i) => expect(i % 2 === 0 ? -(xy(b)[i] as number) : xy(b)[i]).toBeCloseTo(v, 12));
  });
});

// ---------------------------------------------------------------- the data fields

describe("a bad value in a new field is rejected at load", () => {
  const personnel = loadEngineData().personnel;
  /** Parses the shipped files with one number of inside-run.json replaced. */
  function parseWith(part: string, key: string, value: unknown): unknown {
    const insideRun = structuredClone(readJson(LIVE_FILES.insideRun)) as Record<string, Record<string, unknown>>;
    const group = insideRun[part] as Record<string, unknown>;
    expect(group, `${part}.${key} is not in the data`).toHaveProperty(key);
    group[key] = value;
    return parseLiveData({ insideRun, alignments: readJson(LIVE_FILES.alignments), fronts: readJson(LIVE_FILES.fronts), why: readJson(LIVE_FILES.why) }, personnel);
  }
  // No number at all, or below zero, is wrong for every one of them.
  const NEVER = [null, "1", Number.NaN, Number.POSITIVE_INFINITY, -1];
  const FIELDS: readonly (readonly [part: string, key: string, alsoBad: readonly number[]])[] = [
    // Counts are whole and at least 1; the whistle must come before the cap.
    ["clock", "stoppedTicks", [0, 20.5, CAP, CAP + 1]],
    ["clock", "stoppedYards", []],
    ["clock", "stoppedSpeed", []],
    ["carrier", "trafficLookWidths", [0]],
    ["carrier", "shoulderShare", [0, 1.01]],
    ["carrier", "againstShare", [0]],
    ["carrier", "trafficTurnSteps", [0, 1.5]],
    ["carrier", "momentumWeight", []],
    ["carrier", "leanShare", [1.01]],
    ["tackle", "lapShare", []],
    ["body", "tightShare", [0]],
    ["body", "separationPasses", [0, 1.5]],
    // The extra passes come after the normal ones, so never fewer than the 3 of those.
    ["body", "tightPasses", [0, 2, 4.5]],
    ["lanes", "heldHoleShare", []],
  ];

  it.each(FIELDS)("%s.%s", (part, key, alsoBad) => {
    for (const v of [...NEVER, ...alsoBad]) expect(() => parseWith(part, key, v), `${part}.${key} = ${String(v)}`).toThrow(new RegExp(key));
  });

  it("(control) the shipped values, and a whistle one tick before the cap, are accepted", () => {
    for (const [part, key] of FIELDS) {
      const shipped = (data.insideRun as unknown as Record<string, Record<string, unknown>>)[part]?.[key];
      expect(() => parseWith(part, key, shipped), `${part}.${key}`).not.toThrow();
    }
    expect(() => parseWith("clock", "stoppedTicks", CAP - 1)).not.toThrow();
    expect(() => parseWith("clock", "stoppedYards", 0)).not.toThrow();
  });
});

// ---------------------------------------------------------------- the star back

describe("a star back", () => {
  const all = (o: Readonly<Record<string, number>>, v: number): Record<string, number> => Object.fromEntries(Object.keys(o).map((k) => [k, v]));
  /** The pool with every rating and skill of the players `who` picks at `v`. */
  const rated = (pool: TeamPool, v: number, who: (p: Player) => boolean = () => true): TeamPool => ({
    ...pool,
    players: pool.players.map((p) => (who(p) ? { ...p, ratings: all(p.ratings, v) as Player["ratings"], skills: all(p.skills, v) } : p)),
  });

  it("99 on a team of 65s is worth more than a 65 back, by yards and not by ten", () => {
    const offense = rated(team(9000), 65);
    const defense = rated(team(9100), 65);
    const star = rated(offense, 99, (p) => p.position === "RB");
    const back = star.players.find((p) => p.position === "RB") as Player;
    expect([back.ratings.speed, back.ratings.strength, back.ratings.agility, back.skills["elusiveness"]]).toEqual([99, 99, 99, 99]);
    const PLAYS = 2500;
    const worth = ([["shotgun", "nickelCover3"], ["underCenter", "baseCover3"]] as const).map(([formation, preset]) => {
      let sum = 0;
      for (let k = 0; k < PLAYS; k++) {
        const input: LiveInput = { seed: 841000 + k, yardLine100: 75, down: 1, distance: 10, formation, preset, offense, defense };
        const yards = (o: TeamPool): number => runLiveInsideRun({ ...input, offense: o }, Rng.fromSeed(input.seed), data, undefined, { record: false }).yards;
        sum += yards(star) - yards(offense);
      }
      return sum / PLAYS;
    }) as [number, number];
    // The aim is 1.7 to 2.5 over at least 5,000 plays each, a target and not a gate. Here: loose bounds,
    // several standard errors (about 0.15 on the average) wide. It was 11.3 before the re-tune.
    const mean = (worth[0] + worth[1]) / 2;
    expect(mean, worth.join(", ")).toBeGreaterThan(1);
    expect(mean, worth.join(", ")).toBeLessThan(4);
    for (const x of worth) expect(x, worth.join(", ")).toBeGreaterThan(0.5);
  }, 60000);
});
