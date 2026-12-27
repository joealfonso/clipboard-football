// AI coach clock sense, milestone 0: the sim side's measures (scripts/game/clock-sense.ts) on
// hand-made items and events, one positive and one negative case each, and the committed counts
// and report. The real side's twin is pipeline/tests/test_clock_sense.py.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../packages/sim/src/loop/play";
import { GAMES_PER_LEAGUE, LEAGUE_SEEDS, itemsOf, measureItems, readSides, type Item, type Snap } from "../../scripts/game/clock-sense";
import { renderRows, sum } from "../../scripts/game/clock-sense-rows";
import { REPO, loadGameData } from "../../scripts/game/data";

const rules = loadGameData().engine.rules;
const snap = (o: Partial<Snap> = {}): Snap => ({
  t: "snap", q: 4, team: "home", clock: 30, d: 0, yl: 30, down: 1, call: "runPass", own: 1, wiped: false, endYl: 30, lost: false, running: true, endedBy: "runoff", ...o,
});
const timeout = (team: string, q = 4): Item => ({ t: "timeout", q, team });
const count = (...items: Item[]): Record<string, number> => {
  const c: Record<string, number> = {};
  measureItems(items, (k) => {
    c[k] = (c[k] ?? 0) + 1;
  });
  return c;
};

describe("clock sense measures", () => {
  it("row 1 counts the call by time, range, score and period", () => {
    expect(count(snap({ clock: 4, yl: 40, call: "fieldGoal" }))).toEqual({ games: 1, "kick.q4.le4.y40.tied.fieldGoal": 1 });
    expect(count(snap({ clock: 3, d: -3 }))["kick.q4.le4.y40.trail1to3.runPass"]).toBe(1);
    expect(count(snap({ clock: 5, call: "spike" }))["kick.q4.5to8.y40.tied.spike"]).toBe(1);
    expect(count(snap({ clock: 4, yl: 42 }))["kick.q4.le4.y41to42.tied.runPass"]).toBe(1);
    expect(count(snap({ clock: 4, yl: 51 }))["kick.q4.le4.y43to51.tied.runPass"]).toBe(1);
    expect(count(snap({ q: 5, clock: 4 }))["kick.ot.le4.y40.tied.runPass"]).toBe(1);
    for (const o of [{ clock: 9 }, { yl: 52 }, { d: -4 }, { d: 1 }, { q: 2 }]) expect(sum(count(snap({ clock: 4, yl: 40, ...o })), "kick.*")).toBe(0);
  });

  it("a wiped-out play is counted apart and skipped when looking for the next snap", () => {
    const c = count(snap({ clock: 4, call: "fieldGoal", wiped: true }));
    expect(c).toEqual({ games: 1, "wiped.kick.q4.le4.y40.tied.fieldGoal": 1 });
    expect(count(snap({ call: "kneel" }), snap({ wiped: true }), snap({ call: "fieldGoal" }))["tiedRange.q4.kneel.thenFieldGoal"]).toBe(1);
  });

  it("rows 2 and 2b count a quarter that ends in range without a kick", () => {
    expect(count(snap({ d: -2, own: 0 }))["noKick.trail1to3.TO0.runoff.runPass"]).toBe(1);
    expect(count(snap({ endedBy: "play" }))["noKick.tied.TO1.play.runPass"]).toBe(1);
    expect(count(snap())["noKick.tied.TO1.runoff.runPass"]).toBe(1);
    for (const o of [{ endYl: 43 }, { call: "fieldGoal" as const }, { lost: true }, { d: -4 }, { d: 3 }, { q: 5 }]) expect(sum(count(snap(o)), "noKick.*")).toBe(0);
    expect(sum(count(snap(), snap({ call: "fieldGoal" })), "noKick.*")).toBe(0);
    expect(sum(count(snap(), snap({ call: "fieldGoal", wiped: true })), "noKick.*")).toBe(0);
    expect(sum(count(snap(), snap({ team: "away", yl: 80, endYl: 80 })), "noKick.*")).toBe(0);
  });

  it("R2's state counts how a tied team's dead ball ended", () => {
    const next = snap({ clock: 5, call: "fieldGoal" });
    expect(count(snap())["tiedDeadBall.q4.expired"]).toBe(1);
    expect(count(snap(), timeout("home"), next)["tiedDeadBall.q4.ownTimeout"]).toBe(1);
    expect(count(snap(), timeout("away"), next)["tiedDeadBall.q4.otherTimeout"]).toBe(1);
    expect(count(snap(), next)["tiedDeadBall.q4.snap"]).toBe(1);
    expect(count(snap(), snap({ wiped: true }), timeout("home"), next)["tiedDeadBall.q4.snap"]).toBe(1);
    expect(count(snap({ q: 5 }))["tiedDeadBall.ot.expired"]).toBe(1);
    for (const o of [{ own: 0 }, { d: -1 }, { endYl: 43 }, { running: false }, { clock: 41 }, { q: 2 }, { endedBy: "play" as const }]) expect(sum(count(snap(o)), "tiedDeadBall.*")).toBe(0);
  });

  it("row 3 counts an own timeout after an own kneel in the 2nd quarter", () => {
    const k = snap({ q: 2, call: "kneel" });
    const next = snap({ q: 2 });
    expect(count(k, timeout("home", 2), next)).toMatchObject({ "q2Kneel.kneels": 1, "q2Kneel.again": 1, "q2Kneel.ownTimeout": 1 });
    expect(count(k, timeout("away", 2), next)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count(k, next, timeout("home", 2), next)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count(k, { t: "break", q: 3 }, timeout("home", 3))["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count(k, snap({ q: 2, wiped: true }), timeout("home", 2), next)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count({ ...k, q: 4 }, timeout("home"), snap())["q2Kneel.ownTimeout"]).toBeUndefined();
  });

  it("row 4 counts 2nd-quarter kneels in range", () => {
    expect(count(snap({ q: 2, yl: 42, call: "kneel" }))).toMatchObject({ "q2Range.kneels": 1, "q2Range.snaps": 1, "q2Range.final60.snaps": 1 });
    expect(count(snap({ q: 2, yl: 42, clock: 61 }))).toEqual({ games: 1, "q2Range.snaps": 1 });
    expect(count(snap({ q: 2, yl: 43, call: "kneel" }))).toEqual({ games: 1, "q2Kneel.kneels": 1, "q2Far.kneelsOver20": 1 });
    expect(sum(count(snap({ q: 1, call: "kneel" })), "q2Range.*")).toBe(0);
  });

  it("row 4 counts the half's last 4 seconds by range, score and call", () => {
    expect(count(snap({ q: 2, clock: 4, yl: 42, call: "fieldGoal" }))["q2End.y11to42.tied.fieldGoal"]).toBe(1);
    expect(count(snap({ q: 2, clock: 0, yl: 10, d: 7, call: "kneel" }))["q2End.y3to10.ahead.kneel"]).toBe(1);
    expect(count(snap({ q: 2, clock: 4, yl: 3 }))["q2End.y3to10.tied.runPass"]).toBe(1);
    expect(count(snap({ q: 2, clock: 4, yl: 2, d: -20 }))["q2End.y1to2.behind.runPass"]).toBe(1);
    for (const o of [{ clock: 5 }, { yl: 43 }, { q: 4 }, { q: 1 }]) expect(sum(count(snap({ q: 2, clock: 4, yl: 42, ...o })), "q2End.*")).toBe(0);
  });

  it("row 5 counts a leader's 4th-down kneel with more than 10 s left", () => {
    expect(count(snap({ down: 4, d: 8, clock: 11, call: "kneel" }))["lead4th.q4.kneels"]).toBe(1);
    expect(count(snap({ down: 4, d: 1, clock: 11, q: 5, call: "kneel" }))["lead4th.ot.kneels"]).toBe(1);
    expect(count(snap({ down: 4, d: 1, clock: 11, call: "punt" }))).toEqual({ games: 1, "lead4th.q4.snaps": 1 });
    for (const o of [{ clock: 10 }, { d: 9 }, { d: 0 }, { down: 3 }, { q: 3 }]) expect(sum(count(snap({ down: 4, d: 8, clock: 11, call: "kneel", ...o })), "lead4th.*")).toBe(0);
  });

  it("row 6 counts trailing and tied kneels in range by what followed", () => {
    const k = snap({ call: "kneel", d: -2, own: 0 });
    expect(count(k, snap({ d: -2 }))["trailRange.q4.d2.TO0.kneel.thenOther"]).toBe(1);
    expect(count(k)["trailRange.q4.d2.TO0.kneel.noMoreSnap"]).toBe(1);
    expect(count(k, snap({ call: "fieldGoal" }))["trailRange.q4.d2.TO0.kneel.thenFieldGoal"]).toBe(1);
    expect(count(k, snap({ call: "kneel", d: -2, own: 0 }))["trailRange.q4.d2.TO0.kneel.thenKneel"]).toBe(1);
    expect(count(snap({ call: "kneel", d: -1 }))["trailRange.q4.d1.TO1.kneel.noMoreSnap"]).toBe(1);
    expect(count(snap({ call: "kneel" }))["tiedRange.q4.kneel.noMoreSnap"]).toBe(1);
    for (const o of [{ yl: 43 }, { d: -4 }, { d: 1 }, { q: 3 }]) {
      const c = count(snap({ call: "kneel", d: -2, ...o }));
      expect(sum(c, "trailRange.*") + sum(c, "tiedRange.*")).toBe(0);
    }
  });

  it("row 7 counts a leader's own timeout after its kneel in the 4th quarter", () => {
    const k = snap({ call: "kneel", d: 3 });
    expect(count(k, timeout("home"), snap({ d: 3, call: "punt" }))["leadKneel.ownTimeout.down1.punt"]).toBe(1);
    expect(sum(count(k, timeout("away"), snap({ d: 3 })), "leadKneel.ownTimeout.*")).toBe(0);
    expect(sum(count(snap({ call: "kneel" }), timeout("home"), snap()), "leadKneel.ownTimeout.*")).toBe(0);
    expect(sum(count({ ...k, q: 3 }, timeout("home", 3), snap({ q: 3 })), "leadKneel.ownTimeout.*")).toBe(0);
  });
});

describe("clock sense items from game events", () => {
  const before = { period: 4, clock: 20, phase: "scrimmage", possession: "away", spot: 60, down: 2, distance: 5, score: { home: 20, away: 17 }, timeouts: { home: 3, away: 1 }, clockRunning: true };
  const after = { ...before, clock: 14, spot: 64, down: 3 };
  const play = (over: object = {}, b: object = {}, a: object = {}, rest: object = {}): GameEvent =>
    ({ t: "play", before: { ...before, ...b }, after: { ...after, ...a }, penalty: null, play: { kind: "run", seconds: 6, end: { spot: 64, possession: "offense" }, ...over }, ...rest }) as unknown as GameEvent;
  const runoff = (clock: number): GameEvent => ({ t: "runoff", before: after, seconds: 14, drawn: 14, after: { ...after, clock } }) as unknown as GameEvent;
  const first = (...ev: GameEvent[]): Item | undefined => itemsOf(ev, rules)[0];

  it("reads the state at the snap from the offense's side", () => {
    expect(first(play())).toEqual(snap({ team: "away", clock: 20, d: -3, yl: 40, down: 2, endYl: 36, endedBy: "other" }));
  });

  it("says what used up the clock", () => {
    expect(first(play(), runoff(0))).toMatchObject({ endedBy: "runoff" });
    expect(first(play(), runoff(3))).toMatchObject({ endedBy: "other" });
    expect(first(play({}, {}, { clock: 0, phase: "final" }))).toMatchObject({ endedBy: "play", running: false });
  });

  it("marks a turnover lost and a play a penalty wiped out, and drops a pre-snap foul", () => {
    expect(first(play({ kind: "pass", end: { spot: 70, possession: "defense" } }, {}, { possession: "home" }))).toMatchObject({ lost: true, running: false });
    const holding = { fouls: [{ penalty: "offensiveHolding", by: "offense" }] };
    expect(first(play(holding, {}, {}, { penalty: { kind: "accept", foul: 0 } }))).toMatchObject({ wiped: true });
    expect(first(play(holding, {}, {}, { penalty: { kind: "decline" } }))).toMatchObject({ wiped: false });
    expect(itemsOf([play({ kind: "noPlay", end: undefined })], rules)).toEqual([]);
  });

  it("reads timeouts and breaks", () => {
    const t = { t: "timeout", before, team: "away", side: "offense", left: 0 } as unknown as GameEvent;
    expect(itemsOf([t, play({ kind: "kickoff" }, { phase: "kickoff" })], rules)).toEqual([timeout("away"), { t: "break", q: 4 }]);
  });
});

describe("committed clock sense counts", () => {
  const { sim, real } = readSides();

  it("cover the spec's samples and seasons", () => {
    expect(sim.leagueSeeds).toEqual(LEAGUE_SEEDS);
    expect([sim.gamesPerLeague, sim.counts["games"], sim.counts4k["games"]]).toEqual([GAMES_PER_LEAGUE, 10_000, 4_000]);
    expect(real.seasons).toEqual([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]);
  });

  it("are the numbers in docs/CLOCK_REPORT.md", () => {
    expect(readFileSync(join(REPO, "docs/CLOCK_REPORT.md"), "utf8")).toContain(renderRows(sim, real));
  });
});
