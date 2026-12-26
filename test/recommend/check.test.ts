// Milestone G's harness (docs/specs/m3-recommendations.md): the bots, what a bad answer does, and the
// verdicts and report on made-up counts. It plays the proof's seeds only, which are registered for
// nothing, and looks at no margin.

import { describe, expect, it } from "vitest";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { answerSession, startSession, type Session } from "../../packages/sim/src/loop/session";
import { driveOf, medianRating, openDesk, playTask, type Arm, type Counter, type Line } from "../../scripts/recommend/arms";
import { averageAnswer, recommendationAnswer } from "../../scripts/recommend/bots";
import { PROOF } from "../../scripts/recommend/check";
import { loadRecommendCheck } from "../../scripts/recommend/data";
import { matchFor } from "../../scripts/recommend/drive";
import { mean, reportText, standardError, summarize, verdicts, type RunFacts, type Summary } from "../../scripts/recommend/summary";

const desk = openDesk();
const average: Arm = { bot: "average", rating: medianRating(desk.data), leagueSeed: PROOF.leagueSeed };
const task = { arm: 0, seed: PROOF.firstSeed, team: "home" } as const;

describe("the average bot", () => {
  const { setup, game } = matchFor(driveOf(desk, average), PROOF.firstSeed);
  interface Seen {
    readonly session: Session;
    readonly request: DecisionRequest;
    readonly path: readonly string[];
  }
  const seen: Seen[] = [];
  for (let session = startSession(setup, game, "home"); session.request !== null; ) {
    const { request } = session;
    const path = averageAnswer({ session, setup, game }, request);
    seen.push({ session, request, path });
    const next = answerSession(session, setup, game, { seq: request.seq, path });
    if (!next.ok) throw new Error(next.error.message);
    session = next.session;
  }
  const defense = seen.filter((s) => s.request.kind === "defenseCall" && s.request.state?.phase === "scrimmage");
  const early = defense.filter(({ request, session }) => request.state?.clockRunning === true && session.pending.length === 0 && !request.events.some((e) => e.t === "runoff"));

  it("answers a defense asked before the run-off and one asked after it", () => {
    expect(early.length).toBeGreaterThan(0);
    expect(defense.length).toBeGreaterThan(early.length);
  });

  it("takes a timeout where the average coach does, and draws once in a dead ball", () => {
    /** The same game with a coach who always wants a timeout. */
    const { coach } = setup.home;
    const eager = { ...setup, home: { ...setup.home, coach: { ...coach, timeout: () => true, specialTimeout: () => true } } };
    let first = 0;
    for (const { session, request } of seen) {
      const legal = request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
      if (!legal || request.kind === "runoff") continue;
      if (session.pending.length === 0) {
        expect(averageAnswer({ session, setup: eager, game }, request)).toEqual(["timeout"]);
        first++;
      }
      // The same request after another answer in this dead ball.
      expect(averageAnswer({ session: { ...session, pending: [["hurryUp"]] }, setup: eager, game }, request)).not.toEqual(["timeout"]);
    }
    expect(first).toBeGreaterThan(0);
  });

  it("asked after the run-off, decides from the clock before it", () => {
    const late = defense.find(({ request, session }) => session.pending.length === 0 && request.events.some((e) => e.t === "runoff") && !request.events.some((e) => e.t === "timeout") && request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true);
    expect(late).toBeDefined();
    const { session, request } = late as Seen;
    const clocks: number[] = [];
    const { coach } = setup.home;
    averageAnswer({ session, setup: { ...setup, home: { ...setup.home, coach: { ...coach, timeout: (view) => (clocks.push(view.secondsLeftInHalf), false) } } }, game }, request);
    const run = session.run?.state;
    expect(clocks.length).toBe(1);
    expect((clocks[0] as number) % 900).toBe((run?.clock as number) % 900);
    expect(run?.clock).not.toBe(request.state?.clock);
  });

  it("draws from its own stream: the same answer each time, the game's generator untouched", () => {
    for (const { session, request, path } of seen.slice(0, 40)) {
      const before = [...session.rng];
      expect(averageAnswer({ session, setup, game }, request)).toEqual(path);
      expect(session.rng).toEqual(before);
    }
  });

  it("answers for the recommendation bot when the coordinator has nothing to say", () => {
    const { session, request, path } = seen[0] as Seen;
    expect(recommendationAnswer({ session, setup, game }, request, null)).toEqual(path);
  });
});

describe("a game that goes wrong is counted, not hidden", () => {
  it("a rejected answer", () => {
    const line = playTask(desk, average, task, () => ["noSuchOption"]);
    expect(line).toMatchObject({ margin: null, digest: null });
    expect(line.faults.map((f) => f.fault)).toEqual(["rejected"]);
  });

  it("an error", () => {
    const line = playTask(desk, average, task, () => {
      throw new Error("made up");
    });
    expect(line.faults).toEqual([{ fault: "simError", message: "made up" }]);
  });
});

// ---------------------------------------------------------------- made-up counts

const registered = loadRecommendCheck();
/** Small enough to write out: four paired games and four a rating. */
const check = { ...registered, pairedGames: { ...registered.pairedGames, games: 4 }, ratingArms: { ...registered.ratingArms, games: 4 } };
const { ratings, slack } = check.ratingArms;
const facts: RunFacts = { checkSha256: "f".repeat(64), dataSha256: {}, leagueSeed: 2026, medianRating: 65, seconds: 60, jobs: 4, machine: "made up" };

const counts: Counter = { games: 1, answers: 100, points: 20, punts: 4, fieldGoalTries: 2, twoPointTries: 0, turnovers: 1, sacksTaken: 2, timeouts: 3, "calls.1": 20, "passes.1": 10, "calls.2": 10, "passes.2": 6, "calls.3": 8, "passes.3": 7, "calls.4": 1, "passes.4": 1, fourthDowns: 5, fourthDownGo: 1, "reason.offense.personnel": 30, "reason.offense.situation": 10, "reason.defense.matchup": 5, "reason.kickOrGo.expectedPoints": 2, "reason.try.lateChart": 1, "reason.clock.kneelOut": 1 };
/** One line a margin: the two bots, then the ratings. */
const lines = (...margins: readonly (readonly number[])[]): Line[] => margins.flatMap((of, arm) => of.map((margin, i): Line => ({ arm, seed: i + 1, team: i % 2 === 0 ? "home" : "away", margin, counts, digest: `${arm}.${i}`, faults: [] })));
const flat = (x: number): number[] => [x, x, x, x];
const good = lines([1, -3, 7, 3], [2, -1, 7, 4], flat(1), flat(2), flat(3));
const made = (l: readonly Line[]): Summary => summarize(l, ratings, facts);
const passes = (l: readonly Line[]): Record<string, boolean> => Object.fromEntries(verdicts(made(l), check).map((v) => [v.id, v.pass]));

describe("the verdicts", () => {
  it("the difference is by pairs, with its standard error", () => {
    const { difference } = made(good);
    expect(difference).toEqual({ n: 4, sum: 4, sumSquares: 6 });
    expect(mean(difference)).toBe(1);
    // Differences 1, 2, 0, 1: variance 2/3.
    expect(standardError(difference)).toBeCloseTo(Math.sqrt(2 / 3 / 4), 12);
    expect(passes(good)).toEqual({ G2: true, G3: true, G4: true });
  });

  it.each([[-1, true], [-1.25, false], [3, true], [3.25, false]])("G2: a difference of %f passes: %s", (by, pass) => {
    // Whole margins that average to it.
    const rec = [0, 0, 0, 4 * by];
    expect(passes(lines(flat(0), rec, flat(1), flat(1), flat(1)))["G2"]).toBe(pass);
  });

  it("G4: a fall of the slack passes and a larger one doesn't, at either step", () => {
    expect(slack).toBe(0.5);
    const arms = (a: number[], b: number[], c: number[]): boolean | undefined => passes(lines(flat(0), flat(0), a, b, c))["G4"];
    expect(arms([1, 1, 1, 1], [1, 1, 1, -1], flat(5))).toBe(true);
    expect(arms([1, 1, 1, 1], [1, 1, 1, -2], flat(5))).toBe(false);
    expect(arms(flat(0), [1, 1, 1, 1], [1, 1, 1, -2])).toBe(false);
  });

  it.each(["rejected", "simError", "cannotFieldUnit"] as const)("G3: one %s fails", (fault) => {
    const bad = good.map((l, i) => (i === 0 ? { ...l, faults: [{ fault, message: "made up" }] } : l));
    expect(passes(bad)["G3"]).toBe(false);
    expect(reportText(made(bad), check)).toContain(`seed 1, ${fault}: made up`);
  });

  it("a run that is short of games fails, whatever its margins", () => {
    expect(passes(good.filter((l) => l.seed < 4))).toEqual({ G2: false, G3: false, G4: false });
    // A game one bot didn't finish leaves the pair out.
    expect(made(good.map((l) => (l.arm === 0 && l.seed === 1 ? { ...l, margin: null } : l))).difference.n).toBe(3);
  });
});

describe("G5: the report", () => {
  const text = reportText(made(good), check);
  it("prints the hash of the checks and every table", () => {
    expect(text).toContain(facts.checkSha256);
    for (const row of ["Pass rate, down 1 | 50.0% | 50.0%", "Pass rate, down 2 | 60.0%", "Pass rate, down 3 | 87.5%", "Pass rate, down 4 | 100.0%", "4th down go rate | 20.0%", "Punts a game | 4.00", "Field goal tries a game | 2.00", "Two-point tries a game | 0.00", "Turnovers a game | 1.00", "Sacks taken a game | 2.00", "Points a game | 20.00"]) expect(text).toContain(`| ${row}`);
    for (const row of ["Offense plays | personnel | designed | 120 | 75.0%", "Offense plays | situation | fitted | 40 | 25.0%", "Defense calls | matchup | designed | 20 | 100.0%", "Clock | kneelOut | designed | 4 | 100.0%"]) expect(text).toContain(`| ${row} |`);
    expect(text).toContain("| G2 | pass | The recommendation bot's margin minus the average bot's is +1.00 (standard error 0.41)");
    expect(text).not.toMatch(/NaN|undefined|FAIL/);
  });

  it("says so when a gate fails", () => {
    expect(reportText(made(lines(flat(0), flat(9), flat(1), flat(1), flat(1))), check)).toContain("| G2 | FAIL |");
  });
});
