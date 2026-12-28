// R4's end-of-half kick in whole games (docs/specs/m2-ai-coach-clock.md, E6), written from the spec:
// the three playtest seeds, the worker's quick play Session, and a franchise's scheduled games. Each
// game is also played with a kick that can never apply, which stands for the layer before the kick:
// the two must first part at a Q2 snap of 4 s or less where one kicks and the other runs a play.

import { describe, expect, it, vi } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { draftFranchise, must } from "../../../scripts/franchise/season";
import { simFranchiseWeek } from "../../sim/src/franchise/play";
import { gameSetup, recordDigest } from "../../sim/src/franchise/games";
import { playFranchiseGame } from "../../sim/src/franchise/loop";
import { stateKit } from "../../sim/src/franchise/play";
import { withClockSense, type ClockSense, type ClockSenseChange } from "../../sim/src/loop/clock-sense";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../sim/src/loop/league";
import { playGame as headless, prepareGame } from "../../sim/src/loop/play";
import { Rng } from "../../sim/src/rng";
import type { FromWorker } from "../src/engine/protocol";
import { matchupOf, Session, type Prepared } from "../src/engine/session";
import type { GameEvent, Team } from "../src/engine/types";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const p = prepared();
const sense = p.clockSense as ClockSense;
const noKick: ClockSense = { ...sense, rules: { ...sense.rules, R4: { ...sense.rules.R4, kick: { ...sense.rules.R4.kick, yardLine100: { min: 99 } } } } };

type Play = Extract<GameEvent, { t: "play" }>;

/** Where the games first part: the snap there, with and without the kick. */
function firstParting(without: readonly GameEvent[], withKick: readonly GameEvent[]): { was: Play; now: Play } {
  let i = 0;
  while (i < withKick.length && JSON.stringify(without[i]) === JSON.stringify(withKick[i])) i++;
  expect(i, "the kick changed nothing in this game").toBeLessThan(withKick.length);
  const next = (es: readonly GameEvent[]): Play => es.slice(i).find((e): e is Play => e.t === "play") as Play;
  return { was: next(without), now: next(withKick) };
}

/** The parting is the kick the spec describes; returns the range it was taken from. */
function isKick(without: readonly GameEvent[], withKick: readonly GameEvent[]): { offense: Team; range: number; clock: number } {
  const { was, now } = firstParting(without, withKick);
  expect(now.before).toEqual(was.before);
  const b = now.before;
  const range = 100 - b.spot;
  expect(b.period).toBe(2);
  expect(b.clock).toBeLessThanOrEqual(4);
  expect(range).toBeGreaterThanOrEqual(3);
  expect(range).toBeLessThanOrEqual(42);
  expect(now.offense.call).toBe("fieldGoal");
  // Before the kick, R4 swapped this kneel for another call.
  expect(was.offense.call).not.toBe("fieldGoal");
  expect(was.offense.call).not.toBe("kneel");
  return { offense: b.possession, range, clock: b.clock };
}

const SEEDS = [
  { league: 2026, seed: 700481, left: 4, range: 13 },
  { league: 760001, seed: 702691, left: 4, range: 33 },
  { league: 760001, seed: 702620, left: 1, range: 7 },
] as const;

describe("E6: the playtest seeds kick", () => {
  for (const c of SEEDS) {
    it(`league ${c.league}, game ${c.seed}: quick play's matchup kicks with ${c.left} s left from range ${c.range}`, () => {
      const run = (clockSense: ClockSense | "off") => headless(matchupOf({ ...p, clockSense }, c.league, c.seed), p.kit, Rng.fromSeed(c.seed));
      const on = run(sense);
      expect(isKick(run(noKick).events, on.events)).toMatchObject({ range: c.range, clock: c.left });
      expect(JSON.stringify(run(sense))).toBe(JSON.stringify(on));
    });

    it(`league ${c.league}, game ${c.seed}: the only change to a Q2 kneel at 4 s or less is the kick, reported as R4`, () => {
      const changes: ClockSenseChange[] = [];
      const coach = withClockSense(averageCoachFor(p.data), p.data, sense, (x) => changes.push(x));
      headless(setupGame(leagueFromSeed(p.data, c.league).teams, c.league, c.seed, () => coach), prepareGame(p.data, { standouts: true }), Rng.fromSeed(c.seed));
      const late = changes.filter((x) => x.view.quarter === 2 && x.view.secondsLeftInHalf <= 4 && x.was === "kneel");
      expect(late.map((x) => ({ rule: x.rule, now: x.now, left: x.view.secondsLeftInHalf, range: x.view.yardLine100 }))).toEqual([{ rule: "R4", now: "fieldGoal", left: c.left, range: c.range }]);
    });
  }
});

/** A whole game through the worker's Session, the scripted human answering. */
function session(game: Prepared, seed: number, human: Team): GameEvent[] {
  const sent: FromWorker[] = [];
  const s = new Session(game, (m) => sent.push(structuredClone(m)));
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  const events: GameEvent[] = [];
  for (let guard = 0; guard < 5000; guard++) {
    const last = [...sent].reverse().find((m) => m.t !== "winProbability");
    if (last?.t !== "step") throw new Error(`unexpected ${last?.t ?? "nothing"}`);
    events.push(...last.events);
    if (last.request === null) return events;
    s.handle({ t: "answer", answer: scriptedAnswer(last.request, 0) });
  }
  throw new Error("the game did not end");
}

describe("E6: through the worker's Session", () => {
  // Found by scanning league 2026 with support.ts's scripted human.
  it("with the user away, the AI home team kicks as the half ends", () => {
    const on = session(p, 34, "away");
    expect(isKick(session({ ...p, clockSense: noKick }, 34, "away"), on)).toMatchObject({ offense: "home", range: 8, clock: 3 });
  });
});

describe("E6: a franchise's games", () => {
  const data = loadFranchise();
  const drafted = draftFranchise(data, 2);
  const run = (id: string, clockSense: ClockSense) => {
    const d = { ...data, clockSense };
    const game = drafted.season.schedule.find((g) => g.id === id);
    if (game === undefined) throw new Error(`no game ${id}`);
    return playFranchiseGame(drafted, d, gameSetup(drafted, d, game), stateKit(drafted, d));
  };

  // Found by scanning franchise 2's schedule: a tied home team at range 29, and a tied away team at
  // range 3, the nearest the rule reaches, with 0 s left.
  it.each([
    ["T23@T05", "home", 29, 3],
    ["T19@T18", "away", 3, 0],
  ] as const)("%s: the %s team kicks from range %i with %i s left", (match, offense, range, clock) => {
    const id = drafted.season.schedule.find((g) => `${g.away}@${g.home}` === match)?.id as string;
    expect(isKick(run(id, noKick).events, run(id, data.clockSense as ClockSense).events)).toEqual({ offense, range, clock });
  });

  it("simming week 1 hands in the game with the kick, and it matches the game without the kick up to that snap", () => {
    // Found by scanning week 1 of franchises 1 up: franchise 14, the away team from range 35 with 0 s left.
    const state = draftFranchise(data, 14);
    const game = state.season.schedule.find((g) => g.week === 1 && `${g.away}@${g.home}` === "T23@T13");
    if (game === undefined) throw new Error("no game");
    const play = (clockSense: ClockSense) => {
      const d = { ...data, clockSense };
      return playFranchiseGame(state, d, gameSetup(state, d, game), stateKit(state, d));
    };
    const on = play(data.clockSense as ClockSense);
    expect(isKick(play(noKick).events, on.events)).toEqual({ offense: "away", range: 35, clock: 0 });
    const week = must(simFranchiseWeek(state, data, { includeUser: true }), "week");
    expect(week.played.find((r) => r.gameId === game.id)?.digest).toBe(recordDigest(on));
  });
});
