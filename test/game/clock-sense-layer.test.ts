// AI coach clock sense, milestone 1 (docs/specs/m2-ai-coach-clock.md): the layer over the average
// coach (packages/sim/src/loop/clock-sense.ts) and its data file. Fixture states are captured from
// layer-off games ("league seed/game seed") and then given to the layer.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseClockSense } from "../../packages/shared/src/clock-sense-schema";
import type { CoachView, GameData, Situation } from "../../packages/shared/src/types";
import { offenseShares, type OffenseCall } from "../../packages/sim/src/caller/offense";
import { withClockSense, type ClockSense, type ClockSenseChange } from "../../packages/sim/src/loop/clock-sense";
import type { CoachPolicies, OffenseClock } from "../../packages/sim/src/loop/coach";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame, type GameRecord } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { itemsOf, measureItems, readSides } from "../../scripts/game/clock-sense";
import { CLOCK_SENSE_FILE, clockSenseCoaches, loadClockSense } from "../../scripts/game/clock-sense-layer";
import { LAYER_FILE, pairedChange, renderBeforeAfter, type LayerSummary } from "../../scripts/game/clock-sense-on";
import { REPO, loadGameData } from "../../scripts/game/data";
import { finalPaths, playSession, scriptedBot } from "../m2/support";

// Many of these play whole games or draw thousands of calls, over the default 5 s on a CI runner.
vi.setConfig({ testTimeout: 120_000 });

const data = loadGameData();
const kit = prepareGame(data);
const average = averageCoachFor(data);
const sense = loadClockSense();
const file = (): Record<string, unknown> => JSON.parse(readFileSync(join(REPO, CLOCK_SENSE_FILE), "utf8")) as Record<string, unknown>;
const DRAWS = 1000;

interface Asked {
  readonly policy: "offenseCall" | "timeout" | "clockOut";
  readonly view: Situation | CoachView;
  readonly clock?: OffenseClock | undefined;
  readonly answer: OffenseCall | boolean;
}

const teamsOf = new Map<number, ReturnType<typeof leagueFromSeed>["teams"]>();
function play(ref: string, coachFor: Parameters<typeof setupGame>[3]): GameRecord {
  const [league, seed] = ref.split("/").map(Number) as [number, number];
  const teams = teamsOf.get(league) ?? leagueFromSeed(data, league).teams;
  teamsOf.set(league, teams);
  return playGame(setupGame(teams, league, seed, coachFor), kit, Rng.fromSeed(seed));
}

/** Every call, offense timeout and clock-out decision of a layer-off game. */
function asked(ref: string): Asked[] {
  const out: Asked[] = [];
  const spy: CoachPolicies = {
    ...average,
    offenseCall(view, rng, clock) {
      const answer = average.offenseCall(view, rng, clock);
      out.push({ policy: "offenseCall", view, clock, answer });
      return answer;
    },
    timeout(view, side, rng) {
      const answer = average.timeout(view, side, rng);
      if (side === "offense") out.push({ policy: "timeout", view, answer });
      return answer;
    },
    clockOut(view) {
      const answer = average.clockOut?.(view) ?? false;
      out.push({ policy: "clockOut", view, answer });
      return answer;
    },
  };
  play(ref, () => spy);
  return out;
}
function find(ref: string, policy: Asked["policy"], want: Partial<CoachView>): Asked {
  const hits = asked(ref).filter((a) => a.policy === policy && Object.entries(want).every(([k, v]) => (a.view as unknown as Record<string, unknown>)[k] === v));
  if (hits.length !== 1) throw new Error(`${ref}: ${hits.length} decisions match`);
  return hits[0] as Asked;
}

function layer(from: ClockSense = sense, d: GameData = data): { coach: CoachPolicies; changes: ClockSenseChange[] } {
  const changes: ClockSenseChange[] = [];
  return { coach: withClockSense(averageCoachFor(d), d, from, (c) => changes.push(c)), changes };
}
const running: OffenseClock = { clockRunning: true };
const stopped: OffenseClock = { clockRunning: false };

/** The layer's calls over many draws, the average coach's from the same draws, and the changes. */
function calls(view: Situation, clock: OffenseClock | undefined = running, from: ClockSense = sense, d: GameData = data): { on: string[]; off: string[]; changes: ClockSenseChange[]; sameStream: boolean } {
  const { coach, changes } = layer(from, d);
  const base = averageCoachFor(d);
  const on: string[] = [];
  const off: string[] = [];
  let sameStream = true;
  for (let seed = 1; seed <= DRAWS; seed++) {
    const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
    on.push(JSON.stringify(coach.offenseCall(view, a, clock)));
    off.push(JSON.stringify(base.offenseCall(view, b, clock)));
    sameStream &&= JSON.stringify(a.getState()) === JSON.stringify(b.getState());
  }
  return { on, off, changes, sameStream };
}
const name = (call: string): string => (JSON.parse(call) as OffenseCall).call;
/** The layer leaves this state alone: same calls, no report, no extra draw. */
function untouched(view: Situation, clock?: OffenseClock): void {
  const r = calls(view, clock);
  expect(r.on).toEqual(r.off);
  expect(r.changes).toEqual([]);
  expect(r.sameStream).toBe(true);
}

const fourthQuarter = (o: Partial<Situation> = {}): Situation => ({
  phase: "scrimmage", down: 2, yardsToGo: 8, yardLine100: 30, scoreDiff: 0, quarter: 4, secondsLeftInHalf: 4, secondsLeftInGame: 4, offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0, ...o,
});
const secondQuarter = (o: Partial<Situation> = {}): Situation => fourthQuarter({ quarter: 2, secondsLeftInHalf: 20, secondsLeftInGame: 1820, ...o });
const at = (s: number): Partial<Situation> => ({ secondsLeftInHalf: s, secondsLeftInGame: s });
const deadBall = (sit: Situation, o: Partial<CoachView> = {}): CoachView => ({
  ...sit, clockRunning: true, playClock: 40, previousSnapKneel: false, previousSnapRestart: 0, beforeTimeout: false, offenseTimeoutsThisDeadBall: 0, defenseTimeoutsThisDeadBall: 0, ...o,
});

describe("R1: kick at the end of a tied or 1-3 point game", () => {
  it.each([
    ["1/24", { scoreDiff: 0, secondsLeftInGame: 1, down: 3, yardsToGo: 5, yardLine100: 8 }],
    ["1/47", { scoreDiff: -3, secondsLeftInGame: 3, yardLine100: 32 }],
    ["1/128", { scoreDiff: -3, secondsLeftInGame: 1, yardLine100: 27 }],
  ])("C4: %s kicks on every draw", (ref, want) => {
    const a = find(ref, "offenseCall", { quarter: 4, phase: "scrimmage", ...want });
    expect((a.answer as OffenseCall).call).not.toBe("fieldGoal");
    const r = calls(a.view as Situation, a.clock);
    expect(new Set(r.on)).toEqual(new Set([JSON.stringify({ call: "fieldGoal" })]));
    // Only a changed call is reported.
    expect(r.changes).toHaveLength(r.off.filter((c) => name(c) !== "fieldGoal").length);
    expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set(["R1"]));
  });

  it("covers range 42, 4 s, an untimed down, down 1-3, every down and a stopped clock", () => {
    for (const o of [{ yardLine100: 42 }, { yardLine100: 1, yardsToGo: 1 }, at(0), { scoreDiff: -1 }, { scoreDiff: -3 }, { down: 1 }, { down: 4 }]) {
      for (const clock of [running, stopped]) expect(calls(fourthQuarter(o), clock).on.every((c) => name(c) === "fieldGoal")).toBe(true);
    }
  });

  it("C6: leaves 5 s, range 43, down 4, a lead, the 2nd quarter, overtime and a try alone", () => {
    untouched(fourthQuarter(at(5)));
    untouched(fourthQuarter({ yardLine100: 43 }));
    untouched(fourthQuarter({ scoreDiff: -4 }));
    untouched(fourthQuarter({ scoreDiff: 1 }));
    untouched(fourthQuarter({ quarter: 5 }));
    untouched(fourthQuarter({ phase: "try", down: 1, yardsToGo: 2, yardLine100: 2 }), undefined);
    expect(calls(secondQuarter({ secondsLeftInHalf: 4, secondsLeftInGame: 1804 })).changes.filter((c) => c.rule !== "R4")).toEqual([]);
  });
});

describe("R2: a tied team doesn't let the run-off end the quarter", () => {
  const tied = (o: Partial<Situation> = {}, v: Partial<CoachView> = {}): CoachView => deadBall(fourthQuarter({ ...at(20), ...o }), v);
  const asks = (view: CoachView): { on: boolean; off: boolean; changes: ClockSenseChange[] } => {
    const { coach, changes } = layer();
    return { on: coach.clockOut?.(view) ?? false, off: average.clockOut?.(view) ?? false, changes };
  };

  it("C5: 1/346 calls a timeout with time left", () => {
    const a = find("1/346", "clockOut", { quarter: 4, scoreDiff: 0, down: 3, yardsToGo: 5, yardLine100: 5 });
    expect(a.answer).toBe(false);
    expect(asks(a.view as CoachView).on).toBe(true);
    // R4 changes this game before the 4th quarter, so only R2 is let act: the game then reaches the same state.
    const never = { state: { quarter: { min: 9 } } };
    const rules: string[] = [];
    const on = play("1/346", clockSenseCoaches(data, { rules: { R1: never, R2: sense.rules.R2, R3: never, R4: { ...never, kick: {} }, R5: never } }, (c) => rules.push(c.rule)));
    expect(rules).toEqual(["R2"]);
    const i = on.events.findIndex((e) => e.t === "timeout" && e.before.period === 4 && e.before.score.home === e.before.score.away && e.before.clock <= 40 && 100 - e.before.spot === 5);
    expect(i).toBeGreaterThan(0);
    expect((on.events[i] as { before: { clock: number } }).before.clock).toBeGreaterThanOrEqual(1);
  });

  it("covers overtime and range 42", () => {
    expect(asks(tied({ quarter: 5 }))).toMatchObject({ on: true, off: false, changes: [{ rule: "R2", was: "noTimeout", now: "timeout" }] });
    expect(asks(tied({ yardLine100: 42 })).on).toBe(true);
  });

  it("C6: leaves no timeouts, one already taken, range 43, a lead and the 2nd quarter alone", () => {
    for (const v of [tied({ offenseTimeouts: 0 }), tied({}, { offenseTimeoutsThisDeadBall: 1 }), tied({ yardLine100: 43 }), tied({ scoreDiff: 3 }), deadBall(secondQuarter())]) {
      expect(asks(v)).toEqual({ on: false, off: false, changes: [] });
    }
  });

  it("doesn't claim the average coach's own trailing timeout", () => {
    expect(asks(tied({ scoreDiff: -3 }))).toEqual({ on: true, off: true, changes: [] });
  });
});

describe("R3: no own timeout after an own kneel in the 2nd quarter", () => {
  const timeouts = (view: CoachView, side: "offense" | "defense" = "offense"): { on: boolean[]; off: boolean[]; changes: ClockSenseChange[]; sameStream: boolean } => {
    const { coach, changes } = layer();
    const on: boolean[] = [];
    const off: boolean[] = [];
    let sameStream = true;
    for (let seed = 1; seed <= DRAWS; seed++) {
      const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
      on.push(coach.timeout(view, side, a));
      off.push(average.timeout(view, side, b));
      sameStream &&= JSON.stringify(a.getState()) === JSON.stringify(b.getState());
    }
    return { on, off, changes, sameStream };
  };

  it("C5: 2026/36 calls none on any draw, and draws exactly what the average coach draws", () => {
    const hits = asked("2026/36").filter((a) => a.policy === "timeout" && a.answer === true && a.view.quarter === 2 && (a.view as CoachView).previousSnapKneel);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      const r = timeouts(h.view as CoachView);
      expect(r.on).not.toContain(true);
      expect(r.changes).toHaveLength(r.off.filter(Boolean).length);
      expect(r.changes.length).toBeGreaterThan(0);
      expect(r.sameStream).toBe(true);
    }
  });

  it("C6: leaves the 4th quarter, the defense and a snap that wasn't a kneel alone", () => {
    const kneeled = { previousSnapKneel: true };
    const half = secondQuarter({ yardLine100: 60, offenseTimeouts: 3, defenseTimeouts: 3 });
    for (const [view, side] of [[deadBall(fourthQuarter({ ...at(60), yardLine100: 60, scoreDiff: 3 }), kneeled), "offense"], [deadBall(half, kneeled), "defense"], [deadBall(half), "offense"]] as const) {
      const r = timeouts(view, side);
      expect(r.on).toEqual(r.off);
      expect(r.off).toContain(true);
      expect(r.changes).toEqual([]);
    }
  });
});

describe("R4 and R5: no kneel, the coach chooses again", () => {
  it("C5: 2026/50 doesn't kneel in range before the half", () => {
    const a = asked("2026/50").find((x) => x.policy === "offenseCall" && x.view.quarter === 2 && x.view.yardLine100 <= 42 && (x.answer as OffenseCall).call === "kneel");
    const r = calls(a?.view as Situation, a?.clock);
    expect(r.off.map(name)).toContain("kneel");
    expect(r.on.map(name)).not.toContain("kneel");
    expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set(["R4"]));
  });

  /** 2nd quarter with `s` seconds left: the coach kneels on some draws at most of these. */
  const halfEnd = (s: number, o: Partial<Situation> = {}): Situation => secondQuarter({ secondsLeftInHalf: s, secondsLeftInGame: 1800 + s, ...o });
  const alwaysKneels = (from: ClockSense = sense): { coach: CoachPolicies; changes: ClockSenseChange[] } => {
    const changes: ClockSenseChange[] = [];
    return { coach: withClockSense({ ...average, offenseCall: () => ({ call: "kneel" }) }, data, from, (c) => changes.push(c)), changes };
  };

  it("E2: a kneel at the end of the half becomes a field goal on every draw, with no draw of its own", () => {
    for (const down of [1, 2, 3, 4] as const) {
      for (const s of [0, 1, 2, 3, 4]) {
        for (const yardLine100 of [3, 42]) {
          for (const scoreDiff of [0, 7, -7]) {
            const view = halfEnd(s, { down, yardLine100, yardsToGo: Math.min(8, yardLine100), scoreDiff });
            const { coach, changes } = alwaysKneels();
            const rng = Rng.fromSeed(1);
            const before = JSON.stringify(rng.getState());
            for (let i = 0; i < DRAWS; i++) if (coach.offenseCall(view, rng, running).call !== "fieldGoal") throw new Error(`no kick: ${JSON.stringify(view)}`);
            expect(JSON.stringify(rng.getState())).toBe(before);
            expect(changes).toHaveLength(DRAWS);
            expect(changes[0]).toEqual({ rule: "R4", was: "kneel", now: "fieldGoal", view });
          }
        }
      }
    }
  });

  it("E2: with the average coach's own draws, only its kneels change", () => {
    const r = calls(halfEnd(4));
    expect(r.changes.length).toBeGreaterThan(0);
    r.off.forEach((c, i) => expect(r.on[i]).toBe(name(c) === "kneel" ? JSON.stringify({ call: "fieldGoal" }) : c));
    expect(r.sameStream).toBe(true);
  });

  it("E3: at 5 s and at the 1 and 2 it still chooses again; range 43 and the 4th quarter keep the kneel", () => {
    for (const view of [halfEnd(5), halfEnd(4, { yardLine100: 2, yardsToGo: 2 }), halfEnd(4, { yardLine100: 1, yardsToGo: 1 })]) {
      const { coach } = alwaysKneels();
      const seen = new Set(Array.from({ length: DRAWS }, (_, i) => coach.offenseCall(view, Rng.fromSeed(i + 1), running).call));
      expect(seen).not.toContain("kneel");
      expect([...seen].some((c) => c !== "fieldGoal"), JSON.stringify(view)).toBe(true);
    }
    for (const view of [halfEnd(4, { yardLine100: 43 }), fourthQuarter({ scoreDiff: 7 })]) {
      const { coach, changes } = alwaysKneels();
      expect(coach.offenseCall(view, Rng.fromSeed(1), running).call).toBe("kneel");
      expect(changes).toEqual([]);
    }
  });

  it.each([
    ["2026/229", { scoreDiff: 2, secondsLeftInGame: 77, yardsToGo: 13, yardLine100: 60 }],
    ["2026/273", { scoreDiff: 2, secondsLeftInGame: 70, yardsToGo: 9, yardLine100: 56 }],
  ])("C5: %s doesn't kneel on 4th down with a lead", (ref, want) => {
    const a = find(ref, "offenseCall", { quarter: 4, down: 4, ...want });
    expect((a.answer as OffenseCall).call).toBe("kneel");
    const r = calls(a.view as Situation, a.clock);
    expect(r.on.map(name)).not.toContain("kneel");
    expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set(["R5"]));
  });

  it("R5 covers overtime, up 1 and up 8, at 11 s", () => {
    for (const o of [{ scoreDiff: 1 }, { scoreDiff: 8 }, { quarter: 5, scoreDiff: 3 }]) {
      const view = fourthQuarter({ down: 4, yardLine100: 30, ...at(11), ...o });
      const r = calls(view);
      expect(r.on.map(name)).not.toContain("kneel");
      expect(r.changes).toHaveLength(r.off.filter((c) => name(c) === "kneel").length);
    }
  });

  it("C6: leaves R4 at range 43 and R5 at 10 s, up 9 and on 3rd down alone, kneels included", () => {
    const kneels = (view: Situation): void => {
      untouched(view, running);
      expect(calls(view).off.map(name)).toContain("kneel");
    };
    kneels(secondQuarter({ yardLine100: 43 }));
    const lead = { scoreDiff: 2, down: 4, yardLine100: 30 };
    kneels(fourthQuarter({ ...lead, ...at(10) }));
    kneels(fourthQuarter({ ...lead, ...at(60), scoreDiff: 9 }));
    kneels(fourthQuarter({ ...lead, ...at(30), down: 3 }));
  });

  it("the new call keeps the other calls' relative shares, and every kept call keeps its draws", () => {
    const view = secondQuarter({ yardLine100: 42, ...{ secondsLeftInHalf: 8, secondsLeftInGame: 1808 } });
    const range = { ...data.engine.special.fieldGoals, endZoneYards: data.engine.rules.field.endZoneYards };
    const leaves = offenseShares(view, data.engine.caller, { fieldGoals: range }).leaves;
    const kneel = leaves.find((l) => l.call === "kneel")?.p ?? 0;
    expect(kneel).toBeGreaterThan(0.02);
    const { coach, changes } = layer();
    const seen: Record<string, number> = {};
    const n = 40_000;
    for (let seed = 1; seed <= n; seed++) {
      const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
      const before = changes.length;
      const on = coach.offenseCall(view, a, running);
      const off = average.offenseCall(view, b, running);
      if (changes.length === before) {
        expect(on).toEqual(off);
        expect(a.getState()).toEqual(b.getState());
      } else seen[on.call] = (seen[on.call] ?? 0) + 1;
    }
    expect(changes.length).toBeGreaterThan(n * kneel * 0.9);
    for (const l of leaves) {
      if (l.call === "kneel") continue;
      const want = l.p / (1 - kneel);
      const sd = Math.sqrt((want * (1 - want)) / changes.length);
      expect(Math.abs((seen[l.call] ?? 0) / changes.length - want), l.call).toBeLessThanOrEqual(4.5 * sd + 1e-9);
    }
  });

  it("on 4th down with only a kneel in the cell, kicks a field goal in range and punts out of it", () => {
    const tables = data.engine.caller.offense;
    const o4Top = tables.factors.o4Top as NonNullable<typeof tables.factors.o4Top>;
    const onlyKneel = o4Top.cells.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, o4Top.targets.map((t) => (t === "kneel" ? 1 : 0))])));
    const caller = { ...data.engine.caller, offense: { ...tables, factors: { ...tables.factors, o4Top: { ...o4Top, cells: onlyKneel } } } };
    const d: GameData = { ...data, engine: { ...data.engine, caller } };
    expect(new Set(calls(secondQuarter({ down: 4 }), running, sense, d).on.map(name))).toEqual(new Set(["fieldGoal"]));
    const lead = { scoreDiff: 3, down: 4, ...at(60) };
    expect(new Set(calls(fourthQuarter({ ...lead, yardLine100: 30 }), running, sense, d).on.map(name))).toEqual(new Set(["fieldGoal"]));
    expect(new Set(calls(fourthQuarter({ ...lead, yardLine100: 70 }), running, sense, d).on.map(name))).toEqual(new Set(["punt"]));
  });
});

describe("whole games", () => {
  const FIXTURES = ["1/24", "1/47", "1/128", "1/346", "2026/36", "2026/50", "2026/229", "2026/273"];

  it("C2: a game with no reported change is byte-identical, and every fixture game reports one", () => {
    let same = 0;
    for (const ref of [...FIXTURES, ...Array.from({ length: 40 }, (_, i) => `3/${i + 1}`)]) {
      const rules: string[] = [];
      const on = play(ref, clockSenseCoaches(data, sense, (c) => rules.push(c.rule)));
      const equal = JSON.stringify(on) === JSON.stringify(play(ref, () => average));
      if (FIXTURES.includes(ref)) expect(rules.length, ref).toBeGreaterThan(0);
      if (rules.length === 0) {
        expect(equal, ref).toBe(true);
        same++;
      }
    }
    expect(same).toBeGreaterThan(10);
  });

  it("C3: two runs with the layer on are byte-identical, and the record carries the seeds", () => {
    for (const ref of FIXTURES) {
      const on = play(ref, clockSenseCoaches(data));
      expect(JSON.stringify(play(ref, clockSenseCoaches(data)))).toBe(JSON.stringify(on));
      expect(`${on.leagueSeed}/${on.seed}`).toBe(ref);
    }
  });

  it("C7: a human team is never changed or reported, whatever it does in the rules' states", () => {
    const teams = leagueFromSeed(data, 2026).teams;
    let kneels = 0;
    let timeouts = 0;
    let runoffs = 0;
    for (let seed = 1; seed <= 6; seed++) {
      // Kneels in the 2nd and 4th quarters' final two minutes, and calls time right after a kneel.
      const prefer: NonNullable<Parameters<typeof scriptedBot>[1]>["prefer"] = (r) => {
        const s = r.state;
        if (r.kind !== "offenseCall" || s === undefined || s === null || s.phase !== "scrimmage" || s.clock > 120 || (s.period !== 2 && s.period < 4)) return null;
        const paths = finalPaths(r, true);
        const want = (first: string, second?: string): readonly string[] | null => paths.find((p) => p[0] === first && (second === undefined || p[1] === second)) ?? null;
        return (r.seq % 3 === 0 ? want("timeout") : null) ?? want("clock", "kneel");
      };
      const reports: ClockSenseChange[] = [];
      const base = setupGame(teams, 2026, seed, () => average);
      const human = seed % 2 === 0 ? "home" : "away";
      const layered = { ...base, [human]: { ...base[human], coach: withClockSense(average, data, sense, (c) => reports.push(c)) } };
      const off = playSession(base, kit, human, scriptedBot(seed, { prefer })).session;
      const on = playSession(layered, kit, human, scriptedBot(seed, { prefer })).session;
      expect(reports).toEqual([]);
      expect(JSON.stringify(on)).toBe(JSON.stringify(off));
      for (const e of on.run?.events ?? []) {
        if (e.t === "play" && e.before.possession === human && e.play.kind === "kneel" && e.before.period === 2 && e.before.spot >= 58) kneels++;
        if (e.t === "timeout" && e.team === human && e.side === "offense" && (e.before.period === 2 || e.before.period === 4)) timeouts++;
        if (e.t === "runoff" && e.before.possession === human) runoffs++;
      }
    }
    expect([kneels > 0, timeouts > 0, runoffs > 0]).toEqual([true, true, true]);
  });

  it("C8 in small: none of the rules' forbidden decisions is left in the fixture games", () => {
    for (const ref of FIXTURES) {
      const bad: string[] = [];
      measureItems(itemsOf(play(ref, clockSenseCoaches(data)).events, data.engine.rules), (k) => {
        if (/^(noKick\.tied\.TO1\.runoff|tiedDeadBall\..*\.expired|q2Kneel\.ownTimeout|q2Range\.kneels|lead4th\..*\.kneels|kick\.q4\.le4\.y4(0|1to42)\..*\.(runPass|kneel|punt|spike)$)/.test(k)) bad.push(k);
      });
      expect(bad, ref).toEqual([]);
    }
  });
});

describe("C12: the data file", () => {
  type Rules = Record<string, { note: string; state: Record<string, unknown> }>;
  const edited = (edit: (rules: Rules, whole: Record<string, unknown>) => void): unknown => {
    const f = file();
    edit(f["rules"] as Rules, f);
    return f;
  };
  const state = (rules: Rules, id: string): Record<string, unknown> => (rules[id] as Rules[string]).state;

  it("R1's seconds come from the file", () => {
    const wider = parseClockSense(edited((r) => (state(r, "R1")["secondsLeftInGame"] = { max: 9 })));
    expect(calls(fourthQuarter(at(9)), running, wider).on.every((c) => name(c) === "fieldGoal")).toBe(true);
    const tighter = parseClockSense(edited((r) => (state(r, "R1")["secondsLeftInGame"] = { max: 2 })));
    expect(calls(fourthQuarter(at(3)), running, tighter).changes).toEqual([]);
  });

  it("R4's kick reads its seconds and nearest range from the file", () => {
    const kicks = (view: Situation, kick: object): boolean => {
      const from = parseClockSense(edited((r) => ((r["R4"] as unknown as { kick: object }).kick = kick)));
      const coach = withClockSense({ ...average, offenseCall: () => ({ call: "kneel" }) }, data, from);
      return Array.from({ length: DRAWS }, (_, i) => coach.offenseCall(view, Rng.fromSeed(i + 1), running).call).every((c) => c === "fieldGoal");
    };
    const at6 = secondQuarter({ yardLine100: 8, yardsToGo: 8, secondsLeftInHalf: 6, secondsLeftInGame: 1806 });
    expect(kicks(at6, { secondsLeftInHalf: { max: 6 }, yardLine100: { min: 8 } })).toBe(true);
    expect(kicks(at6, { secondsLeftInHalf: { max: 5 }, yardLine100: { min: 8 } })).toBe(false);
    expect(kicks(at6, { secondsLeftInHalf: { max: 6 }, yardLine100: { min: 9 } })).toBe(false);
  });

  it.each<[string, (rules: Rules, whole: Record<string, unknown>) => void]>([
    ["a missing rule", (r) => delete r["R3"]],
    ["an unknown rule", (r) => (r["R6"] = r["R4"] as Rules[string])],
    ["a missing condition", (r) => delete state(r, "R1")["secondsLeftInGame"]],
    ["an unknown condition", (r) => (state(r, "R4")["down"] = { min: 1, max: 4 })],
    ["a bound that isn't a number", (r) => (state(r, "R1")["yardLine100"] = { max: "42" })],
    ["a fraction", (r) => (state(r, "R1")["secondsLeftInGame"] = { max: 4.5 })],
    ["an empty range", (r) => (state(r, "R1")["yardLine100"] = {})],
    ["min above max", (r) => (state(r, "R5")["scoreDiff"] = { min: 8, max: 1 })],
    ["a value off the field", (r) => (state(r, "R4")["yardLine100"] = { max: 100 })],
    ["R2 without needing a timeout", (r) => (state(r, "R2")["offenseTimeouts"] = { min: 0 })],
    ["R4 without its kick", (r) => delete (r["R4"] as { kick?: unknown }).kick],
    ["R4's kick without the seconds", (r) => delete (r["R4"] as unknown as { kick: Record<string, unknown> }).kick["secondsLeftInHalf"]],
    ["R4's kick without the nearest range", (r) => delete (r["R4"] as unknown as { kick: Record<string, unknown> }).kick["yardLine100"]],
    ["another schema version", (_r, f) => (f["schemaVersion"] = 2)],
    ["no rules", (_r, f) => delete f["rules"]],
  ])("rejects %s", (_what, edit) => {
    expect(() => parseClockSense(edited(edit))).toThrow();
  });
  it("accepts the shipped file", () => {
    expect(() => parseClockSense(file())).not.toThrow();
  });
});

describe("the committed off and on run", () => {
  const run = JSON.parse(readFileSync(join(REPO, LAYER_FILE), "utf8")) as LayerSummary;

  it("its layer-off side is the committed baseline, and the report has its table", () => {
    const { sim, real } = readSides();
    expect([run.counts.off, run.counts.off4k]).toEqual([sim.counts, sim.counts4k]);
    const calibration = JSON.parse(readFileSync(join(REPO, "data/game/calibration.insample.json"), "utf8")) as { metrics: { id: string; predicted: number }[] };
    for (const m of calibration.metrics) expect(run.calibration.find((r) => r.id === m.id)?.off, m.id).toBeCloseTo(m.predicted, 9);
    expect(readFileSync(join(REPO, "docs/CLOCK_REPORT.md"), "utf8")).toContain(renderBeforeAfter(run.counts, real.counts));
  });

  it("the paired change is the mean league difference and its standard error, and the report quotes the regressed ones", () => {
    // Differences 1, 2 and 3: mean 2, sample variance 1, se 1/sqrt(3).
    const c = pairedChange([10, 20, 30], [11, 22, 33]);
    expect(c?.mean).toBeCloseTo(2, 12);
    expect(c?.se).toBeCloseTo(1 / Math.sqrt(3), 12);
    expect(pairedChange([1], [2])).toBeNull();
    const report = readFileSync(join(REPO, "docs/CLOCK_REPORT.md"), "utf8");
    const quoted: Record<string, string> = {
      "timeouts.perTeamGame": "-0.080, se 0.006", "absMargin.share.1-3": "-0.51, se 0.31", "driveStart.mean": "+0.013, se 0.013", "diag.late4thFieldGoal.tied": "-0.003, se 0.011",
      "c.fg.50to59": "+0.006, se 0.005", "d.spike.trail0TO": "-0.0015, se 0.0009", "d.gap.trail0TO": "+0.73, se 0.26", "d.kneel.thenPlay.lead1to8": "+0.0005, se 0.0007",
    };
    const regressed = [...run.calibration, ...run.checks5c, ...run.checks5d].filter((x) => x.regressed);
    expect(regressed.map((x) => x.id).sort()).toEqual(Object.keys(quoted).sort());
    for (const x of regressed) {
      const text = quoted[x.id] as string;
      const [mean, se] = text.split(", se ") as [string, string];
      expect([x.change?.mean.toFixed(mean.split(".")[1]?.length), x.change?.se.toFixed(se.split(".")[1]?.length)], x.id).toEqual([mean.replace("+", ""), se]);
      expect(report, x.id).toContain(`| ${text} |`);
    }
  });

  it("C2, C3: no unreported change, no differing repeat, no game without a record", () => {
    for (const s of Object.values(run.sets)) expect([s.unreported, s.repeatDiffs, s.problems]).toEqual([0, 0, 0]);
  });
});
