// Independent checks of milestone 1 of docs/specs/m2-ai-coach-clock.md (criteria C1 to C7 and C12,
// and C8 on a sample of its own), written from the spec. "Milestone 0 results" in the spec override
// its older text: R1's range is 42, R6 is dropped, R2's fixture is 1/346. C8 to C11's full runs are
// scripts/game/clock-sense-on.ts.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { autoOwns } from "../../packages/app/src/engine/autoOwner";
import { autoDefenseAnswer } from "../../packages/app/src/engine/session";
import { parseClockSense } from "../../packages/shared/src/clock-sense-schema";
import type { CoachView, GameData, Situation } from "../../packages/shared/src/types";
import type { OffenseCall } from "../../packages/sim/src/caller/offense";
import type { GameType, Team } from "../../packages/sim/src/game/types";
import { withClockSense, type ClockSense, type ClockSenseChange } from "../../packages/sim/src/loop/clock-sense";
import type { CoachPolicies, OffenseClock } from "../../packages/sim/src/loop/coach";
import { averageCoachFor, leagueFromSeed, setupGame, type LeagueTeam } from "../../packages/sim/src/loop/league";
import { gamePlayers, playGame, prepareGame, startGame, stepGame, type GameEvent, type GameRecord, type GameRun, type GameSetup, type Seat } from "../../packages/sim/src/loop/play";
import { answerSession, startSession, type Session } from "../../packages/sim/src/loop/session";
import { Rng, type RngState } from "../../packages/sim/src/rng";
import { codeFiles, codeHash, pinnedFiles } from "../../scripts/game/calibrate";
import { CLOCK_SENSE_FILE, clockSenseCoaches, loadClockSense } from "../../scripts/game/clock-sense-layer";
import { REPO, loadGameData } from "../../scripts/game/data";
import { finalPaths, scriptedBot } from "../m2/support";

const data = loadGameData();
const kit = prepareGame(data);
const average = averageCoachFor(data);
const sense = loadClockSense();
const DRAWS = 1000;
const json = (v: unknown): string => JSON.stringify(v);

type PlayEvent = Extract<GameEvent, { t: "play" }>;

const leagues = new Map<number, LeagueTeam[]>();
function teamsOf(league: number): LeagueTeam[] {
  const t = leagues.get(league) ?? leagueFromSeed(data, league).teams;
  leagues.set(league, t);
  return t;
}
const setupOf = (ref: string, coachFor: (t: LeagueTeam) => CoachPolicies = () => average, type: GameType = "regularSeason"): GameSetup => {
  const [league, seed] = ref.split("/").map(Number) as [number, number];
  return setupGame(teamsOf(league), league, seed, coachFor, type);
};
const play = (setup: GameSetup): GameRecord => playGame(setup, kit, Rng.fromSeed(setup.seed));

// ------------------------------------------------------------------ one dead ball of a real game

interface DeadBall {
  readonly run: GameRun;
  readonly rng: RngState;
  /** What the layer-off game logged in it. */
  readonly events: readonly GameEvent[];
}

/** The first dead ball of layer-off game `ref` whose events pass `hit`, with the state before it. */
function deadBall(ref: string, hit: (events: readonly GameEvent[]) => boolean): DeadBall {
  const setup = setupOf(ref);
  const players = gamePlayers(setup, data);
  const rng = Rng.fromSeed(setup.seed);
  let run = startGame(setup, data, rng);
  while (run.state.phase !== "final") {
    const before: GameRun = { ...run, events: [...run.events] };
    const state = rng.getState();
    const n = run.events.length;
    run = stepGame(run, setup, kit, players, rng);
    const events = run.events.slice(n);
    if (hit(events)) return { run: before, rng: state, events };
  }
  throw new Error(`${ref}: no such dead ball`);
}

/** Plays that dead ball again with these coaches (and a human seat). */
function again(ball: DeadBall, setup: GameSetup, seat: Seat | null = null): GameEvent[] {
  const run = stepGame({ ...ball.run, events: [...ball.run.events] }, setup, kit, gamePlayers(setup, data), Rng.fromState(ball.rng), seat);
  return run.events.slice(ball.run.events.length);
}

const plays = (es: readonly GameEvent[]): PlayEvent[] => es.filter((e): e is PlayEvent => e.t === "play");
const margin = (e: PlayEvent): number => e.before.score[e.before.possession] - e.before.score[e.before.possession === "home" ? "away" : "home"];
const toGo = (e: PlayEvent): number => 100 - e.before.spot;

/** The fixtures: the dead ball, told by the play (and state) it holds in the layer-off game. */
const snapAt = (want: (e: PlayEvent) => boolean) => (es: readonly GameEvent[]): boolean => plays(es).some((e) => e.before.phase === "scrimmage" && want(e));
/** The dead ball right after the Q2 kneel snapped at the offense's own `spot`. */
function afterKneel(spot: number): (es: readonly GameEvent[]) => boolean {
  let kneeled = false;
  return (es) => {
    const hit = kneeled && es.some((e) => e.t === "timeout" && e.before.period === 2 && e.side === "offense");
    kneeled = plays(es).some((e) => e.before.period === 2 && e.before.spot === spot && e.play.kind === "kneel");
    return hit;
  };
}
const FIXTURES = {
  "1/24": snapAt((e) => e.before.period === 4 && e.before.clock === 1 && e.before.down === 3 && e.before.distance === 5 && toGo(e) === 8 && e.before.score.home === 17 && e.before.score.away === 17),
  "1/47": snapAt((e) => e.before.period === 4 && e.before.clock === 3 && margin(e) === -3 && toGo(e) === 32),
  "1/128": snapAt((e) => e.before.period === 4 && e.before.clock === 1 && margin(e) === -3 && toGo(e) === 27),
  "2026/36": afterKneel(32),
  "2026/50": snapAt((e) => e.before.period === 2 && toGo(e) <= 42 && e.offense.call === "kneel"),
  "2026/229": snapAt((e) => e.before.period === 4 && e.before.clock === 77 && e.before.down === 4 && e.before.distance === 13 && e.before.spot === 40 && margin(e) === 2),
  "2026/273": snapAt((e) => e.before.period === 4 && e.before.clock === 70 && e.before.down === 4 && e.before.distance === 9 && e.before.spot === 44 && margin(e) === 2),
  "1/346": snapAtRunoff((e) => e.before.period === 4 && e.before.down === 3 && e.before.distance === 5 && 100 - e.before.spot === 5 && e.before.score.home === 25 && e.before.score.away === 25),
} as const;
type Fixture = keyof typeof FIXTURES;
/** 1/346: the dead ball whose run-off ends the quarter with no snap. */
function snapAtRunoff(want: (e: Extract<GameEvent, { t: "runoff" }>) => boolean) {
  return (es: readonly GameEvent[]): boolean => es.some((e) => e.t === "runoff" && want(e));
}
const balls = new Map<Fixture, DeadBall>();
const ballOf = (ref: Fixture): DeadBall => {
  const b = balls.get(ref) ?? deadBall(ref, FIXTURES[ref]);
  balls.set(ref, b);
  return b;
};

/** What the offense of that dead ball was asked in the layer-off game. */
function views(ref: Fixture): { call: { view: Situation; clock: OffenseClock | undefined } | null; timeout: CoachView | null; clockOut: CoachView | null } {
  const out: ReturnType<typeof views> = { call: null, timeout: null, clockOut: null };
  const spy: CoachPolicies = {
    ...average,
    offenseCall(view, rng, clock) {
      out.call = { view, clock };
      return average.offenseCall(view, rng, clock);
    },
    timeout(view, side, rng) {
      if (side === "offense") out.timeout = view;
      return average.timeout(view, side, rng);
    },
    clockOut(view) {
      out.clockOut = view;
      return average.clockOut?.(view) ?? false;
    },
  };
  again(ballOf(ref), setupOf(ref, () => spy));
  return out;
}

// ------------------------------------------------------------------ policy helpers

function layer(from: ClockSense = sense, d: GameData = data): { coach: CoachPolicies; base: CoachPolicies; changes: ClockSenseChange[] } {
  const changes: ClockSenseChange[] = [];
  const base = averageCoachFor(d);
  return { coach: withClockSense(base, d, from, (c) => changes.push(c)), base, changes };
}

/** DRAWS offense calls with the layer and without it, from the same generators. */
function draws(view: Situation, clock: OffenseClock | undefined = { clockRunning: true }, from: ClockSense = sense, d: GameData = data) {
  const { coach, base, changes } = layer(from, d);
  const on: string[] = [];
  const off: string[] = [];
  let drewSame = true;
  for (let seed = 1; seed <= DRAWS; seed++) {
    const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
    on.push(coach.offenseCall(view, a, clock).call);
    off.push(base.offenseCall(view, b, clock).call);
    drewSame &&= json(a.getState()) === json(b.getState());
  }
  return { on, off, changes, drewSame };
}
function expectUntouched(view: Situation, from: ClockSense = sense, d: GameData = data): string[] {
  const r = draws(view, { clockRunning: true }, from, d);
  expect(r.on).toEqual(r.off);
  expect(r.changes).toEqual([]);
  expect(r.drewSame).toBe(true);
  return r.off;
}
function timeouts(view: CoachView, side: "offense" | "defense" = "offense", from: ClockSense = sense) {
  const { coach, base, changes } = layer(from);
  const on: boolean[] = [];
  const off: boolean[] = [];
  for (let seed = 1; seed <= DRAWS; seed++) {
    on.push(coach.timeout(view, side, Rng.fromSeed(seed)));
    off.push(base.timeout(view, side, Rng.fromSeed(seed)));
  }
  return { on, off, changes };
}
function clockOut(view: CoachView, from: ClockSense = sense) {
  const { coach, base, changes } = layer(from);
  return { on: coach.clockOut?.(view) ?? false, off: base.clockOut?.(view) ?? false, rules: changes.map((c) => c.rule) };
}

const q4 = (o: Partial<Situation> = {}): Situation => ({
  phase: "scrimmage", down: 2, yardsToGo: 8, yardLine100: 30, scoreDiff: 0, quarter: 4, secondsLeftInHalf: 4, secondsLeftInGame: 4, offenseTimeouts: 2, defenseTimeouts: 2, clockRunning: 1, otBothPossessed: 0, ...o,
});
const q2 = (o: Partial<Situation> = {}): Situation => q4({ quarter: 2, secondsLeftInHalf: 20, secondsLeftInGame: 1820, ...o });
const left = (s: number): Partial<Situation> => ({ secondsLeftInHalf: s, secondsLeftInGame: s });
const viewOf = (s: Situation, o: Partial<CoachView> = {}): CoachView => ({
  ...s, clockRunning: true, playClock: 40, previousSnapKneel: false, previousSnapRestart: 0, beforeTimeout: false, offenseTimeoutsThisDeadBall: 0, defenseTimeoutsThisDeadBall: 0, ...o,
});

/** Data in which every offense cell is half kneel, half run, so a kneel is there to be taken wherever no mask removes it. */
const halfKneel: GameData = (() => {
  const caller = data.engine.caller;
  const tables = caller.offense;
  const rig = (name: "oTop" | "o4Top") => {
    const f = tables.factors[name];
    if (f === undefined) throw new Error(`no ${name}`);
    const other = f.targets.findIndex((t) => t !== "kneel");
    return { ...f, cells: f.cells.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, f.targets.map((t, i) => (t === "kneel" || i === other ? 5000 : 0))]))) };
  };
  const offense = { ...tables, factors: { ...tables.factors, oTop: rig("oTop"), o4Top: rig("o4Top") } };
  return { ...data, engine: { ...data.engine, caller: { ...caller, offense } } };
})();

// ------------------------------------------------------------------ C1

describe("C1: the layer is outside the calibrated baseline", () => {
  const summary = JSON.parse(readFileSync(join(REPO, "data/game/calibration.insample.json"), "utf8")) as { codeHash: string; codeFiles: string[]; fileHashes: Record<string, string> };

  it("calibrate.ts's code hash and pinned file hashes are the committed baseline's", () => {
    expect(codeHash()).toBe(summary.codeHash);
    expect(codeFiles()).toEqual(summary.codeFiles);
    expect(pinnedFiles(data.dataHashes)).toEqual(summary.fileHashes);
    expect(codeFiles().filter((f) => f.includes("clock-sense"))).toEqual([]);
  });
});

// ------------------------------------------------------------------ C4, C5

describe("C4: R1 fixtures kick on every draw", () => {
  it.each(["1/24", "1/47", "1/128"] as const)("%s", (ref) => {
    const { call } = views(ref);
    if (call === null) throw new Error("no call asked");
    const r = draws(call.view, call.clock);
    expect(new Set(r.on)).toEqual(new Set(["fieldGoal"]));
    expect(r.off.some((c) => c !== "fieldGoal")).toBe(true);
    // Each draw that changed is reported, once, as R1.
    expect(r.changes.map((c) => [c.rule, c.was, c.now])).toEqual(r.off.filter((c) => c !== "fieldGoal").map((c) => ["R1", c, "fieldGoal"]));
    // And in the loop itself.
    expect(plays(ballOf(ref).events)[0]?.offense.call).not.toBe("fieldGoal");
    expect(plays(again(ballOf(ref), setupOf(ref, clockSenseCoaches(data))))[0]?.offense.call).toBe("fieldGoal");
  });
});

describe("C5: the other rules' fixtures", () => {
  it("R3, 2026/36: no own timeout after the kneel at own 32", () => {
    const view = views("2026/36").timeout;
    if (view === null) throw new Error("no timeout asked");
    expect(view).toMatchObject({ quarter: 2, previousSnapKneel: true, yardLine100: 69 });
    const r = timeouts(view);
    expect(r.on).not.toContain(true);
    expect(r.off).toContain(true);
    expect(r.changes.map((c) => c.rule)).toEqual(r.off.filter(Boolean).map(() => "R3"));
  });

  it.each<[Fixture, "R4" | "R5"]>([["2026/50", "R4"], ["2026/229", "R5"], ["2026/273", "R5"]])("%s does not kneel (%s)", (ref, rule) => {
    const { call } = views(ref);
    if (call === null) throw new Error("no call asked");
    const r = draws(call.view, call.clock);
    expect(r.off).toContain("kneel");
    expect(r.on).not.toContain("kneel");
    expect(r.changes.map((c) => c.rule)).toEqual(r.off.filter((c) => c === "kneel").map(() => rule));
    expect(r.on.filter((_, i) => r.off[i] !== "kneel")).toEqual(r.off.filter((c) => c !== "kneel"));
  });

  it("R2, 1/346: a timeout with time left where the run-off ended the quarter", () => {
    const view = views("1/346").clockOut;
    if (view === null) throw new Error("clockOut not asked");
    expect(view).toMatchObject({ quarter: 4, scoreDiff: 0, secondsLeftInGame: 2, offenseTimeouts: 2, yardLine100: 5, down: 3, yardsToGo: 5 });
    expect(clockOut(view)).toEqual({ on: true, off: false, rules: ["R2"] });
    expect(ballOf("1/346").events.some((e) => e.t === "endPeriod")).toBe(true);
    // In the loop, over DRAWS generators for that dead ball: a timeout with 1 s or more left.
    const setup = setupOf("1/346", clockSenseCoaches(data));
    for (let seed = 1; seed <= DRAWS; seed++) {
      const ball = ballOf("1/346");
      const run = stepGame({ ...ball.run, events: [...ball.run.events] }, setup, kit, gamePlayers(setup, data), Rng.fromSeed(seed));
      const events = run.events.slice(ball.run.events.length);
      const timeout = events.find((e) => e.t === "timeout" && e.side === "offense");
      // A draw short enough to leave time on the clock is a normal snap; otherwise the timeout.
      if (timeout === undefined) expect(plays(events).length, `seed ${seed}`).toBeGreaterThan(0);
      else expect((timeout as Extract<GameEvent, { t: "timeout" }>).before.clock, `seed ${seed}`).toBeGreaterThanOrEqual(1);
    }
    const events = again(ballOf("1/346"), setup);
    // R2 then R1: the timeout comes before 0:00 and, with 4 s or less left, the kick follows.
    expect(events.map((e) => e.t).slice(0, 3)).toEqual(["runoff", "timeout", "play"]);
    expect(plays(events)[0]?.before.clock).toBeGreaterThanOrEqual(1);
    expect(plays(events)[0]?.offense.call).toBe("fieldGoal");
  });
});

// ------------------------------------------------------------------ C6

describe("C6: both sides of every boundary", () => {
  const kicks = (v: Situation): void => expect(new Set(draws(v).on)).toEqual(new Set(["fieldGoal"]));

  it.each<[string, Situation, Situation]>([
    ["4 s, not 5 s", q4(left(4)), q4(left(5))],
    ["range 42, not 43", q4({ yardLine100: 42 }), q4({ yardLine100: 43 })],
    ["down 3, not down 4", q4({ scoreDiff: -3 }), q4({ scoreDiff: -4 })],
    ["tied, not up 1", q4({ scoreDiff: 0 }), q4({ scoreDiff: 1 })],
    ["Q4, not overtime", q4(), q4({ quarter: 5 })],
    ["Q4, not Q3", q4(), q4({ quarter: 3, secondsLeftInHalf: 4, secondsLeftInGame: 904 })],
  ])("R1: %s", (_what, inside, outside) => {
    for (const down of [1, 4]) {
      kicks({ ...inside, down });
      expectUntouched({ ...outside, down });
    }
  });

  it("R1: Q2 is left to the coach, and a try is never a kick", () => {
    const v = q2({ ...left(4), secondsLeftInGame: 1804, yardLine100: 43 });
    expectUntouched(v);
    expect(draws({ ...v, yardLine100: 30 }).changes.map((c) => c.rule)).not.toContain("R1");
    expectUntouched(q4({ phase: "try", down: 1, yardsToGo: 2, yardLine100: 2 }));
  });

  const tied = (o: Partial<Situation> = {}, v: Partial<CoachView> = {}): CoachView => viewOf(q4({ ...left(20), ...o }), v);
  it.each<[string, CoachView, CoachView]>([
    ["1 timeout, not 0", tied({ offenseTimeouts: 1 }), tied({ offenseTimeouts: 0 })],
    ["range 42, not 43", tied({ yardLine100: 42 }), tied({ yardLine100: 43 })],
    ["tied, not leading by 1", tied(), tied({ scoreDiff: 1 })],
    ["Q4, not Q3", tied(), tied({ quarter: 3, secondsLeftInGame: 920 })],
    ["overtime, not Q2", tied({ quarter: 5 }), tied({ quarter: 2, secondsLeftInGame: 1820 })],
    ["none taken this dead ball, not one", tied(), tied({}, { offenseTimeoutsThisDeadBall: 1 })],
  ])("R2: %s", (_what, inside, outside) => {
    expect(clockOut(inside)).toEqual({ on: true, off: false, rules: ["R2"] });
    expect(clockOut(outside)).toEqual({ on: false, off: false, rules: [] });
  });

  it("R2: a trailing team keeps the average coach's own timeout, unreported", () => {
    expect(clockOut(tied({ scoreDiff: -1 }))).toEqual({ on: true, off: true, rules: [] });
  });

  it.each<[string, CoachView, "offense" | "defense"]>([
    ["Q4", viewOf(q4({ ...left(60), yardLine100: 60, scoreDiff: 3 }), { previousSnapKneel: true }), "offense"],
    ["a snap that was not a kneel", viewOf(q2({ yardLine100: 60 })), "offense"],
    ["the defense", viewOf(q2({ yardLine100: 60 }), { previousSnapKneel: true }), "defense"],
  ])("R3: %s is left alone", (_what, view, side) => {
    const r = timeouts(view, side);
    expect(r.off).toContain(true);
    expect(r.on).toEqual(r.off);
    expect(r.changes).toEqual([]);
  });

  it.each([1, 3])("R3: quarter %i is left alone", (quarter) => {
    const r = timeouts(viewOf(q4({ quarter, ...left(60), secondsLeftInGame: 1000, yardLine100: 60 }), { previousSnapKneel: true }));
    expect(r.on).toEqual(r.off);
    expect(r.changes).toEqual([]);
  });

  const noKneel = (v: Situation, rule: "R4" | "R5"): void => {
    const r = draws(v, { clockRunning: true }, sense, halfKneel);
    expect(r.off).toContain("kneel");
    expect(r.on).not.toContain("kneel");
    expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set([rule]));
  };
  const kneelsAlone = (v: Situation): void => expect(expectUntouched(v, sense, halfKneel)).toContain("kneel");

  it("R4: range 42, not 43, and Q2, not Q4, on every down", () => {
    for (const down of [1, 2, 3, 4]) {
      noKneel(q2({ down, yardLine100: 42 }), "R4");
      kneelsAlone(q2({ down, yardLine100: 43 }));
    }
    kneelsAlone(q4({ ...left(20), scoreDiff: 10, yardLine100: 30 }));
  });

  const lead = (o: Partial<Situation> = {}): Situation => q4({ down: 4, scoreDiff: 3, yardLine100: 30, ...left(11), ...o });
  it.each<[string, Situation, Situation]>([
    ["11 s, not exactly 10 s", lead(), lead(left(10))],
    ["up 8, not up 9", lead({ scoreDiff: 8 }), lead({ scoreDiff: 9 })],
    ["up 1, not tied", lead({ scoreDiff: 1 }), lead({ scoreDiff: 0, ...left(60) })],
    ["4th down, not 3rd", lead(), lead({ down: 3 })],
  ])("R5: %s", (_what, inside, outside) => {
    for (const quarter of [4, 5]) {
      noKneel({ ...inside, quarter }, "R5");
      // Tied, R1 and R6 aside, only kneels matter here.
      kneelsAlone({ ...outside, quarter });
    }
  });

  it("4th down with nothing but a kneel: a field goal where one can be made, a punt where it cannot", () => {
    const onlyKneel: GameData = (() => {
      const f = data.engine.caller.offense.factors.o4Top;
      if (f === undefined) throw new Error("no o4Top");
      const cells = f.cells.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, f.targets.map((t) => (t === "kneel" ? 10000 : 0))])));
      const offense = { ...data.engine.caller.offense, factors: { ...data.engine.caller.offense.factors, o4Top: { ...f, cells } } };
      return { ...data, engine: { ...data.engine, caller: { ...data.engine.caller, offense } } };
    })();
    const calls = (v: Situation): Set<string> => new Set(draws(v, { clockRunning: true }, sense, onlyKneel).on);
    expect(calls(lead({ yardLine100: 30 }))).toEqual(new Set(["fieldGoal"]));
    expect(calls(lead({ yardLine100: 45 }))).toEqual(new Set(["fieldGoal"]));
    expect(calls(lead({ yardLine100: 70 }))).toEqual(new Set(["punt"]));
    expect(calls(q2({ down: 4 }))).toEqual(new Set(["fieldGoal"]));
  });
});

// ------------------------------------------------------------------ C2, C3, C8 on a sample

/**
 * The layered coach, checking every decision against the average coach given the same generator
 * state: a different answer is reported exactly once, the same answer not at all and with no extra
 * draw. The other policies are the average coach's own.
 */
function shadowed(mismatch: string[], count: { reports: number }): (t: LeagueTeam) => CoachPolicies {
  const made: ClockSenseChange[] = [];
  const coach = withClockSense(average, data, sense, (c) => made.push(c));
  for (const k of Object.keys(average) as (keyof CoachPolicies)[]) {
    if (k !== "offenseCall" && k !== "timeout" && k !== "clockOut") expect(coach[k], k).toBe(average[k]);
  }
  const check = <T>(name: string, run: () => T, base: () => T, drewSame: () => boolean): T => {
    const b = base();
    const n = made.length;
    const a = run();
    const changed = json(a) !== json(b);
    if (made.length - n !== (changed ? 1 : 0)) mismatch.push(`${name}: ${json(b)} -> ${json(a)}, ${made.length - n} reports`);
    if (!changed && !drewSame()) mismatch.push(`${name}: same answer, different draws`);
    count.reports += made.length - n;
    return a;
  };
  return () => ({
    ...coach,
    offenseCall(view, rng, clock): OffenseCall {
      const copy = Rng.fromState(rng.getState());
      return check("offenseCall", () => coach.offenseCall(view, rng, clock), () => average.offenseCall(view, copy, clock), () => json(copy.getState()) === json(rng.getState()));
    },
    timeout(view, side, rng) {
      const copy = Rng.fromState(rng.getState());
      return check("timeout", () => coach.timeout(view, side, rng), () => average.timeout(view, side, copy), () => json(copy.getState()) === json(rng.getState()));
    },
    clockOut(view) {
      return check("clockOut", () => coach.clockOut?.(view) ?? false, () => average.clockOut?.(view) ?? false, () => true);
    },
  });
}

/** What the spec says is never left, read off a game's event log. */
function forbidden(events: readonly GameEvent[]): string[] {
  const out: string[] = [];
  let lastSnap: PlayEvent | null = null;
  for (const e of events) {
    if (e.t === "timeout" && e.side === "offense" && e.before.period === 2 && e.before.phase === "scrimmage") {
      if (lastSnap !== null && lastSnap.play.kind === "kneel" && lastSnap.before.period === 2 && lastSnap.before.possession === e.team) out.push("row3 timeout after own kneel");
    }
    if (e.t === "runoff" && e.before.period >= 4 && (e.after.period !== e.before.period || e.after.clock === 0)) {
      const s = e.before;
      if (s.score.home === s.score.away && s.timeouts[s.possession] > 0 && 100 - s.spot <= 42) out.push("row2b tied, timeout left, run-off ended the period");
    }
    if (e.t !== "play" || e.before.phase !== "scrimmage") continue;
    const q = e.before.period;
    const d = margin(e);
    if (q === 2 && e.offense.call === "kneel" && toGo(e) <= 42) out.push("row4 Q2 kneel in range");
    if (q >= 4 && e.before.down === 4 && d >= 1 && d <= 8 && e.before.clock > 10 && e.offense.call === "kneel") out.push("row5 leading 4th down kneel");
    if (q === 4 && d >= -3 && d <= 0 && e.before.clock <= 4 && toGo(e) <= 42 && e.offense.call !== "fieldGoal") out.push(`R1 not a kick: ${e.offense.call}`);
    // A pre-snap foul (no snap) does not replace "the offense's own previous snap".
    if (e.play.kind !== "noPlay") lastSnap = e;
  }
  return out;
}

describe("C2, C3, C8: a sample of this file's own (leagues 17, 5150, and 88 postseason)", () => {
  const sample: { ref: string; type: GameType }[] = [
    ...Array.from({ length: 200 }, (_, i) => ({ ref: `17/${i + 1}`, type: "regularSeason" as const })),
    ...Array.from({ length: 200 }, (_, i) => ({ ref: `5150/${i + 1}`, type: "regularSeason" as const })),
    ...Array.from({ length: 150 }, (_, i) => ({ ref: `88/${i + 1}`, type: "postseason" as const })),
  ];
  const got = { unchanged: 0, changed: 0, differ: [] as string[], mismatch: [] as string[], repeat: [] as string[], seeds: [] as string[], on: [] as string[], off: [] as string[], ties: 0 };

  beforeAll(() => {
    for (const { ref, type } of sample) {
      const count = { reports: 0 };
      const mismatch: string[] = [];
      const off = play(setupOf(ref, undefined, type));
      const on = play(setupOf(ref, shadowed(mismatch, count), type));
      const second = play(setupOf(ref, clockSenseCoaches(data), type));
      got.mismatch.push(...mismatch.map((m) => `${ref} ${m}`));
      if (count.reports === 0) {
        got.unchanged++;
        if (json(on) !== json(off)) got.differ.push(ref);
      } else got.changed++;
      if (json(second) !== json(on)) got.repeat.push(ref);
      if (`${on.leagueSeed}/${on.seed}` !== ref) got.seeds.push(ref);
      got.on.push(...forbidden(on.events).map((x) => `${ref} ${x}`));
      got.off.push(...forbidden(off.events).map((x) => x.split(" ")[0] as string));
      if (type === "postseason" && on.final.result?.winner == null) got.ties++;
    }
  }, 600_000);

  it("C2: a game with no reported change is byte-identical to the game without the layer", () => {
    expect(got.unchanged).toBeGreaterThan(300);
    expect(got.changed).toBeGreaterThan(50);
    expect(got.differ).toEqual([]);
  });

  it("C2: every changed decision is reported, once, and nothing else is", () => {
    expect(got.mismatch).toEqual([]);
  });

  it("C3: the same seeds give the same record twice, and the record carries them", () => {
    expect(got.repeat).toEqual([]);
    expect(got.seeds).toEqual([]);
  });

  it("C8, C11 on the sample: the forbidden decisions happen without the layer and not with it; no postseason tie", () => {
    expect(got.off.length).toBeGreaterThan(20);
    expect(got.on).toEqual([]);
    expect(got.ties).toBe(0);
  });
});

// ------------------------------------------------------------------ C7

describe("C7: a human's decisions are never changed or reported", () => {
  /** A seat that answers the offense request with `want` (a path's first and last ids). */
  const seatOf = (team: Team, want: readonly [string, string?]): Seat => ({
    team,
    tempo: "normal",
    lastOffense: null,
    lastDefense: null,
    ask(make) {
      const request = { ...make(), seq: 1 } as Parameters<typeof finalPaths>[0];
      const paths = finalPaths(request, true);
      if (request.kind !== "offenseCall") return paths.find((p) => p[0] !== "timeout") as string[];
      // Time is taken once; the next request shows it off and gets a run.
      const hit = paths.find((p) => p[0] === want[0] && (want[1] === undefined || p[p.length - 1] === want[1])) ?? paths.find((p) => p[0] === "formation");
      return hit as string[];
    },
  });

  /** The team on offense in the fixture's dead ball. */
  const offenseOf = (ref: Fixture): Team => ballOf(ref).run.state.possession;
  const humanBall = (ref: Fixture, want: readonly [string, string?]) => {
    const reports: (ClockSenseChange & { team: string })[] = [];
    const layered = setupOf(ref, clockSenseCoaches(data, sense, (c) => reports.push(c)));
    const team = offenseOf(ref);
    const on = again(ballOf(ref), layered, seatOf(team, want));
    const off = again(ballOf(ref), setupOf(ref), seatOf(team, want));
    return { on, off, team, mine: reports.filter((r) => r.team === layered[team].name) };
  };

  it("R3 state: the human's timeout after its kneel is taken", () => {
    const r = humanBall("2026/36", ["timeout"]);
    expect(r.on).toEqual(r.off);
    expect(r.on.some((e) => e.t === "timeout" && e.team === r.team && e.side === "offense")).toBe(true);
    expect(r.mine).toEqual([]);
  });

  it.each(["2026/50", "2026/229", "2026/273"] as const)("R4 and R5 states: the human's kneel stands (%s)", (ref) => {
    const r = humanBall(ref, ["clock", "kneel"]);
    expect(r.on).toEqual(r.off);
    expect(plays(r.on).map((e) => e.offense.call)).toEqual(["kneel"]);
    expect(r.mine).toEqual([]);
  });

  it.each(["1/24", "1/47", "1/128"] as const)("R1 state: the human's kneel, spike or run is what is snapped (%s)", (ref) => {
    for (const want of [["clock", "kneel"], ["clock", "spike"], ["formation"]] as const) {
      const r = humanBall(ref, want);
      expect(r.on).toEqual(r.off);
      expect(plays(r.on)[0]?.offense.call).not.toBe("fieldGoal");
      expect(r.mine).toEqual([]);
    }
  });

  it("R2 state: the human's Normal run-off still ends the quarter, with no timeout", () => {
    const r = humanBall("1/346", ["formation"]);
    expect(r.on).toEqual(r.off);
    expect(r.on.map((e) => e.t)).toContain("endPeriod");
    expect(r.on.map((e) => e.t)).not.toContain("timeout");
    expect(r.mine).toEqual([]);
  });

  it.each(["played", "auto"] as const)("whole games with defense %s: no report for the human's team, and its own coach changes nothing", (defense) => {
    let autoSnaps = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const human: Team = seed % 2 === 0 ? "home" : "away";
      const bot = scriptedBot(seed, {
        prefer: (r) => {
          const s = r.state;
          if (r.kind !== "offenseCall" || s === null || s.phase !== "scrimmage" || s.clock > 120 || (s.period !== 2 && s.period < 4)) return null;
          const paths = finalPaths(r, true);
          return (r.seq % 3 === 0 ? paths.find((p) => p[0] === "timeout") : undefined) ?? paths.find((p) => p[0] === "clock" && p[1] === "kneel") ?? null;
        },
      });
      const game = (setup: GameSetup): Session => {
        let s = startSession(setup, kit, human);
        for (let guard = 0; s.request !== null; guard++) {
          if (guard > 20_000) throw new Error("session did not end");
          const req = s.request;
          let answer = { seq: req.seq, path: bot(req) };
          if (defense === "auto" && autoOwns(req)) {
            answer = autoDefenseAnswer(s, setup, kit, req.seq) as typeof answer;
            autoSnaps++;
          }
          const next = answerSession(s, setup, kit, answer);
          if (!next.ok) throw new Error(next.error.message);
          s = next.session;
        }
        return s;
      };
      const ref = `404/${seed}`;
      // Both coaches layered: the AI team may change, the human's is never reported.
      const reports: (ClockSenseChange & { team: string })[] = [];
      const both = setupOf(ref, clockSenseCoaches(data, sense, (c) => reports.push(c)));
      game(both);
      expect(reports.filter((r) => r.team === both[human].name)).toEqual([]);
      // Only the human's own coach layered: the game is exactly the layer-off game.
      const plain = setupOf(ref);
      const own: ClockSenseChange[] = [];
      const mine: GameSetup = { ...plain, [human]: { ...plain[human], coach: withClockSense(average, data, sense, (c) => own.push(c)) } };
      expect(json(game(mine))).toBe(json(game(plain)));
      expect(own).toEqual([]);
    }
    if (defense === "auto") expect(autoSnaps).toBeGreaterThan(100);
  }, 300_000);
});

// ------------------------------------------------------------------ C12

type Json = Record<string, unknown>;
type Rules = Record<"R1" | "R2" | "R3" | "R4" | "R5", { note: string; state: Json }>;
const file = (): Json & { rules: Rules } => JSON.parse(readFileSync(join(REPO, CLOCK_SENSE_FILE), "utf8")) as Json & { rules: Rules };
const edited = (edit: (f: Json & { rules: Rules }) => void): Json => {
  const f = file();
  edit(f);
  return f;
};
const withState = (id: keyof Rules, field: string, value: unknown): ClockSense => parseClockSense(edited((f) => (f.rules[id].state[field] = value)));

describe("C12: the conditions come from the data file", () => {
  const tied = (o: Partial<Situation> = {}): CoachView => viewOf(q4({ ...left(20), ...o }));
  const kicks = (v: Situation, from: ClockSense): boolean => draws(v, { clockRunning: true }, from).on.every((c) => c === "fieldGoal");
  const kneels = (v: Situation, from: ClockSense): boolean => draws(v, { clockRunning: true }, from, halfKneel).on.includes("kneel");

  it("R1: seconds, range and score", () => {
    expect(kicks(q4(left(9)), withState("R1", "secondsLeftInGame", { max: 9 }))).toBe(true);
    expectUntouched(q4(left(3)), withState("R1", "secondsLeftInGame", { max: 2 }));
    expect(kicks(q4({ yardLine100: 46 }), withState("R1", "yardLine100", { max: 46 }))).toBe(true);
    expectUntouched(q4({ yardLine100: 42 }), withState("R1", "yardLine100", { max: 41 }));
    expect(kicks(q4({ scoreDiff: -5 }), withState("R1", "scoreDiff", { min: -5, max: 0 }))).toBe(true);
    expect(kicks(q4({ quarter: 5 }), withState("R1", "quarter", { min: 4, max: 5 }))).toBe(true);
  });

  it("R2: timeouts, range, score and quarter", () => {
    expect(clockOut(tied({ offenseTimeouts: 1 }), withState("R2", "offenseTimeouts", { min: 2 })).on).toBe(false);
    expect(clockOut(tied({ yardLine100: 50 }), withState("R2", "yardLine100", { max: 50 })).on).toBe(true);
    expect(clockOut(tied({ scoreDiff: 2 }), withState("R2", "scoreDiff", { min: 0, max: 2 })).on).toBe(true);
    expect(clockOut(tied({ quarter: 4 }), withState("R2", "quarter", { min: 5 })).on).toBe(false);
  });

  it("R3: quarter", () => {
    const view = viewOf(q4({ quarter: 2, ...left(60), secondsLeftInGame: 1860, yardLine100: 60 }), { previousSnapKneel: true });
    expect(timeouts(view, "offense", sense).on).not.toContain(true);
    expect(timeouts(view, "offense", withState("R3", "quarter", { min: 4, max: 4 })).on).toContain(true);
  });

  it("R4: range", () => {
    expect(kneels(q2({ yardLine100: 50 }), sense)).toBe(true);
    expect(kneels(q2({ yardLine100: 50 }), withState("R4", "yardLine100", { max: 50 }))).toBe(false);
  });

  it("R5: seconds and lead", () => {
    const v = q4({ down: 4, scoreDiff: 9, ...left(10) });
    expect(kneels(v, withState("R5", "scoreDiff", { min: 1, max: 9 }))).toBe(true);
    const both = parseClockSense(
      edited((f) => {
        f.rules.R5.state["scoreDiff"] = { min: 1, max: 9 };
        f.rules.R5.state["secondsLeftInGame"] = { min: 10 };
      }),
    );
    expect(kneels(v, both)).toBe(false);
  });

  const bad: [string, (f: Json & { rules: Rules }) => void][] = [
    ["an unknown top-level field", (f) => (f["extra"] = 1)],
    ["an unknown field in a rule", (f) => Object.assign(f.rules.R2, { extra: true })],
    ["an unknown condition", (f) => (f.rules.R1.state["down"] = { max: 4 })],
    ["an unknown bound", (f) => (f.rules.R1.state["yardLine100"] = { max: 42, mox: 1 })],
    ["an unknown rule", (f) => Object.assign(f.rules, { R6: f.rules.R4 })],
    ...(["R1", "R2", "R3", "R4", "R5"] as const).flatMap((id): [string, (f: Json & { rules: Rules }) => void][] => [
      [`${id} missing`, (f) => delete (f.rules as Partial<Rules>)[id]],
      [`${id} with an empty state`, (f) => (f.rules[id].state = {})],
      [`${id} with no state`, (f) => delete (f.rules[id] as Partial<Rules["R1"]>).state],
    ]),
    ["min above max (R1 quarter)", (f) => (f.rules.R1.state["quarter"] = { min: 4, max: 3 })],
    ["min above max (R1 score)", (f) => (f.rules.R1.state["scoreDiff"] = { min: 0, max: -3 })],
    ["min above max (R2 score)", (f) => (f.rules.R2.state["scoreDiff"] = { min: 1, max: 0 })],
    ["min above max (R5 score)", (f) => (f.rules.R5.state["scoreDiff"] = { min: 8, max: 1 })],
    ["an empty range", (f) => (f.rules.R4.state["yardLine100"] = {})],
    ["a string for a number", (f) => (f.rules.R1.state["secondsLeftInGame"] = { max: "4" })],
    ["a number for a range", (f) => (f.rules.R1.state["secondsLeftInGame"] = 4)],
    ["a fraction", (f) => (f.rules.R4.state["yardLine100"] = { max: 42.5 })],
    ["a null", (f) => (f.rules.R5.state["secondsLeftInGame"] = { min: null })],
    ["a string for the flag", (f) => (f.rules.R3.state["previousSnapKneel"] = "true")],
    ["a note that is not text", (f) => Object.assign(f.rules.R1, { note: 1 })],
    ["rules as a list", (f) => Object.assign(f, { rules: [] })],
    ["another schema version", (f) => (f["schemaVersion"] = 2)],
  ];
  it.each(bad)("rejects %s", (_what, edit) => {
    expect(() => parseClockSense(edited(edit))).toThrow();
  });

  it("the loader reads the file it is given, and rejects a bad one", () => {
    const root = mkdtempSync(join(tmpdir(), "clock-sense-"));
    try {
      mkdirSync(join(root, "data/game"), { recursive: true });
      const write = (text: string): void => writeFileSync(join(root, CLOCK_SENSE_FILE), text);
      write(json(edited((f) => (f.rules.R1.state["secondsLeftInGame"] = { max: 7 }))));
      expect(kicks(q4(left(7)), loadClockSense(root))).toBe(true);
      write(json(edited((f) => (f["extra"] = 1))));
      expect(() => loadClockSense(root)).toThrow();
      write("{ not json");
      expect(() => loadClockSense(root)).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
