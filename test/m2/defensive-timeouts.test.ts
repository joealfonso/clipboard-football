// Defensive timeouts save clock (docs/specs/m2-defensive-timeouts.md), DT2 to DT8: when the
// player's defense is asked before the run-off, and what each answer does. One dead ball at a time
// on hand-written states with the real coaches (one policy pinned where a test needs it), then
// whole scripted games. DT1 is the committed digests; DT9 is in packages/app/test.

import { describe, expect, it, vi } from "vitest";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { decisionRequestSchema } from "../../packages/shared/src/m2-schema";
import type { GameState } from "../../packages/sim/src/game/types";
import type { CoachPolicies } from "../../packages/sim/src/loop/coach";
import { gamePlayers, stepGame, type GameEvent, type GameRun, type Seat } from "../../packages/sim/src/loop/play";
import { replaySession, sessionRecord } from "../../packages/sim/src/loop/session";
import { Rng } from "../../packages/sim/src/rng";
import { scrimmage } from "../../packages/sim/test/game/helpers";
import { coach, data, finalPaths, kit, playSession, scriptedBot, setupFor } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const rules = data.engine.rules;
const PRESET = "nickelCover2";
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** Home has the ball with the clock running; away is the player's defense. */
const at = (over: Partial<GameState>): GameState =>
  scrimmage({ spot: 40, clockRunning: true, playClock: 40, twoMinuteWarningDone: over.clock !== undefined && over.clock <= 120, score: { home: 17, away: 14 }, ...over }, rules);

interface Ball {
  readonly events: GameEvent[];
  readonly asked: DecisionRequest[];
  readonly after: GameState;
}

/** One dead ball. `human` false plays the away defense by its coach. */
function ball(state: GameState, seed: number, answer: (r: DecisionRequest, n: number) => string, over: Partial<CoachPolicies> = {}, human = true): Ball {
  const setup = setupFor(seed, { ...coach, ...over });
  const run: GameRun = { state, events: [], inputs: 0, snaps: 0, lastSnap: null };
  const asked: DecisionRequest[] = [];
  const seat: Seat = {
    team: "away", tempo: "normal", lastOffense: null, lastDefense: null,
    ask(make) {
      const r = { ...make(), seq: asked.length + 1 } as DecisionRequest;
      asked.push(r);
      const want = answer(r, asked.length);
      const path = finalPaths(r, true).find((p) => p.at(-1) === want);
      if (path === undefined) throw new Error(`${want} is not on offer in ${r.kind}`);
      return path;
    },
  };
  const next = stepGame(run, setup, kit, gamePlayers(setup, data), Rng.fromSeed(seed), human ? seat : null);
  return { events: next.events, asked, after: next.state };
}

const calls = (r: DecisionRequest): string => (r.kind === "defenseCall" ? PRESET : r.kind === "penalty" ? (r.screens[0]?.options[0]?.id as string) : r.kind === "challenge" ? "letStand" : "continue");
const timeoutFirst = (r: DecisionRequest, n: number): string => (n === 1 ? "timeout" : calls(r));
const kinds = (b: Ball): string[] => b.events.map((e) => e.t);
const of = <T extends GameEvent["t"]>(b: Ball, t: T): Extract<GameEvent, { t: T }>[] => b.events.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const before = (asked: readonly DecisionRequest[]): DecisionRequest[] => asked.filter((r) => r.kind === "defenseCall" || r.kind === "continue");
const runs = { offenseCall: () => ({ call: "insideRun", formation: "underCenter" }), timeout: () => false, clockOut: () => false } as unknown as Partial<CoachPolicies>;
const drains = { ...runs, tempo: () => 38 };

describe("DT2: 1:30 left in the 4th, the clock running, a timeout in hand", () => {
  const s = at({ period: 4, clock: 90, down: 2 });

  it("the first request is the defense call, before any run-off, with the clock still running", () => {
    for (const seed of SEEDS) {
      const first = ball(s, seed, calls, { timeout: () => false }).asked[0] as DecisionRequest;
      expect(first.kind).toBe("defenseCall");
      expect(first.state).toMatchObject({ clock: 90, clockRunning: true });
      expect(first.events).toEqual([]);
      expect(first.screens[0]?.options.find((o) => o.id === "timeout")?.legal).toBe(true);
      expect(decisionRequestSchema.safeParse(first).success).toBe(true);
    }
  });

  it("his timeout leaves the clock an AI defense's leaves from the same draws, and he is then asked with Timeout off", () => {
    let ran = 0;
    for (const seed of SEEDS) {
      const his = ball(s, seed, timeoutFirst, { timeout: () => false });
      const ai = ball(s, seed, calls, { timeout: (_v, side) => side === "defense" }, false);
      const [a, b] = [of(his, "timeout")[0], of(ai, "timeout")[0]];
      expect(a).toEqual(b);
      expect(a).toMatchObject({ team: "away", side: "defense", left: 2 });
      expect(of(his, "runoff")).toEqual(of(ai, "runoff"));
      expect(his.after.clock).toBeGreaterThan(0);
      ran += of(his, "runoff")[0]?.seconds ?? 0;
      const again = his.asked[1] as DecisionRequest;
      expect(["defenseCall", "continue"]).toContain(again.kind);
      expect(again.state).toMatchObject({ clock: a?.before.clock, clockRunning: false, timeouts: { home: 3, away: 2 } });
      expect(again.screens[0]?.options.find((o) => o.id === "timeout")).toMatchObject({ legal: false, reason: "timeoutTaken" });
    }
    // The clock the offense would have run is saved: well under a full play clock per timeout.
    expect(ran / SEEDS.length).toBeLessThan(20);
  });
});

describe("DT3: 0:20 left in the 4th against a team that would run it out", () => {
  const s = at({ period: 4, clock: 20, down: 3 });

  it("a call lets the game end; a timeout leaves time and a snap", () => {
    for (const seed of SEEDS) {
      const beaten = ball(s, seed, calls, drains);
      expect(beaten.asked[0]).toMatchObject({ kind: "defenseCall", state: { clock: 20 } });
      expect(beaten.after.phase).toBe("final");
      expect(of(beaten, "play")).toEqual([]);
      const { tempo: _t, ...real } = drains;
      void _t;
      const saved = ball(s, seed, timeoutFirst, real);
      expect(of(saved, "timeout")[0]?.before.clock).toBeGreaterThan(0);
      expect(of(saved, "play")).toHaveLength(1);
    }
  });
});

describe("DT4: a normal call", () => {
  it("gives one run-off, one snap with that call and no second defense request", () => {
    for (const seed of SEEDS) {
      const b = ball(at({ period: 2, clock: 700, down: 1 }), seed, calls, drains);
      expect(b.asked.filter((r) => r.kind === "defenseCall")).toHaveLength(1);
      expect(kinds(b).filter((k) => k === "runoff" || k === "play")).toEqual(["runoff", "play"]);
      expect(of(b, "play")[0]).toMatchObject({ defense: PRESET, before: { clock: 662 } });
    }
  });
});

describe("DT5: every other case keeps the order", () => {
  const late = (state: GameState, over: Partial<CoachPolicies> = drains): DecisionRequest => before(ball(state, 3, calls, over).asked)[0] as DecisionRequest;

  it("no timeouts left: asked after the run-off", () => {
    expect(late(at({ period: 4, clock: 200, timeouts: { home: 3, away: 0 } }))).toMatchObject({ kind: "defenseCall", events: [{ t: "runoff", seconds: 38 }], state: { clock: 162 } });
  });

  it("a stopped clock: no run-off, Timeout on", () => {
    const b = ball(at({ period: 4, clock: 200, clockRunning: false }), 3, calls, drains);
    expect(before(b.asked)).toHaveLength(1);
    expect(of(b, "runoff")).toEqual([]);
  });

  it("4th down: after the run-off until the last 5:00 of a half, before it from there and in overtime", () => {
    const fourth = (over: Partial<GameState>): number => late(at({ down: 4, ...over })).events.length;
    expect(fourth({ period: 4, clock: 301 })).toBe(1);
    expect(fourth({ period: 3, clock: 200 })).toBe(1);
    expect(fourth({ period: 1, clock: 100, twoMinuteWarningDone: false })).toBe(1);
    expect(fourth({ period: 4, clock: 300 })).toBe(0);
    expect(fourth({ period: 2, clock: 299 })).toBe(0);
    expect(fourth({ period: 5, clock: 500 })).toBe(0);
  });

  it("4th down before the last 5:00: a punt still costs one Continue", () => {
    const b = ball(at({ down: 4, period: 3, clock: 500 }), 3, calls, { ...drains, offenseCall: () => ({ call: "punt" }) as never });
    expect(before(b.asked).map((r) => r.kind)).toEqual(["continue"]);
  });

  it("the offense's own timeout stops the clock first: he is asked after it", () => {
    expect(late(at({ period: 4, clock: 90 }), { ...runs, timeout: (_v, side) => side === "offense" }).events.some((e) => e.t === "timeout")).toBe(true);
  });
});

describe("DT6: they punt, kick, kneel or spike after his early call", () => {
  it.each(["punt", "fieldGoal", "kneel", "spike"])("%s: one Continue, and his call isn't logged", (call) => {
    const b = ball(at({ period: 4, clock: 250, down: call === "punt" || call === "fieldGoal" ? 4 : 1, spot: 75 }), 5, calls, { ...drains, offenseCall: () => ({ call }) as never });
    expect(before(b.asked).map((r) => (r.kind === "continue" ? r.about.what : r.kind))).toEqual(["defenseCall", "theyLineUp"]);
    expect(before(b.asked)[1]).toMatchObject({ about: { call }, events: [{ t: "runoff", seconds: 38 }] });
    expect(of(b, "play")[0]?.defense).toBeNull();
  });
});

describe("DT7: the run-off meets the end of a period or the two-minute warning", () => {
  it("the half ends: his call is dropped, with no snap", () => {
    const b = ball(at({ period: 2, clock: 25, down: 2 }), 7, calls, drains);
    expect(b.asked).toHaveLength(1);
    expect(kinds(b)).toEqual(["runoff", "endPeriod"]);
  });

  it("the 1st or 3rd quarter ends: his call is dropped and he is asked again at the next quarter's first snap", () => {
    for (const period of [1, 3]) {
      const b = ball(at({ period, clock: 25, down: 2 }), 7, (r, n) => (r.kind === "defenseCall" && n === 1 ? "baseCover3" : calls(r)), drains);
      expect(b.asked.filter((r) => r.kind === "defenseCall")).toHaveLength(2);
      expect(b.asked[1]).toMatchObject({ state: { period: period + 1, clock: 900, clockRunning: false }, events: [{ t: "runoff", seconds: 25 }, { t: "endPeriod", period }] });
      expect(of(b, "play")[0]?.defense).toBe(PRESET);
    }
  });

  it("the warning: his call stands, at 2:00 with the clock stopped", () => {
    const b = ball(at({ period: 4, clock: 130, down: 2 }), 7, calls, drains);
    expect(b.asked.filter((r) => r.kind === "defenseCall")).toHaveLength(1);
    expect(kinds(b).slice(0, 3)).toEqual(["runoff", "twoMinuteWarning", "play"]);
    expect(of(b, "play")[0]).toMatchObject({ defense: PRESET, before: { clock: 120, clockRunning: false } });
  });

  it("a timeout the warning makes moot isn't charged, and he is asked for his defense", () => {
    const b = ball(at({ period: 4, clock: 130, down: 2 }), 7, timeoutFirst, drains);
    expect(of(b, "timeout")).toEqual([]);
    expect(b.asked[1]).toMatchObject({ kind: "defenseCall", state: { clock: 120, clockRunning: false, timeouts: { away: 3 } } });
  });
});

describe("DT8: 50 scripted games on defense", () => {
  it("one timeout a dead ball for each team, never a negative clock, and the log replays to the same events", () => {
    let early = 0;
    let his = 0;
    for (let seed = 101; seed <= 150; seed++) {
      const human = seed % 2 === 0 ? "home" : "away";
      const setup = setupFor(seed);
      const { session, asked } = playSession(setup, kit, human, scriptedBot(seed, { timeout: 0.6 }));
      const events = sessionRecord(session, setup, kit).events;
      let taken = new Set<string>();
      for (const e of events) {
        if (e.t === "play") taken = new Set();
        if (e.t === "timeout") {
          expect(taken.has(e.team), `seed ${seed}`).toBe(false);
          taken.add(e.team);
          if (e.team === human && e.side === "defense") his++;
        }
        if ("after" in e) expect(e.after.clock).toBeGreaterThanOrEqual(0);
      }
      early += asked.filter((a) => a.request.kind === "defenseCall" && a.request.events.length === 0 && a.request.state?.clockRunning === true).length;
      expect(sessionRecord(replaySession(setup, kit, human, session.inputs), setup, kit).events).toEqual(events);
    }
    expect(early).toBeGreaterThan(500);
    expect(his).toBeGreaterThan(50);
  });
});
