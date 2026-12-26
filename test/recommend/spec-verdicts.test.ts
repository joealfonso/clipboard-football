// Milestone G (docs/specs/m3-recommendations.md): the gates, the standard error and the report's columns
// on made-up counts. No game is played here.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { add, type Counter, type Line } from "../../scripts/recommend/arms";
import { countAdvice } from "../../scripts/recommend/arms";
import { runFacts } from "../../scripts/recommend/check";
import { loadRecommendCheck } from "../../scripts/recommend/data";
import { mean, reportText, sample, standardError, summarize, verdicts, type RunFacts, type Summary } from "../../scripts/recommend/summary";

const registered = loadRecommendCheck();
const facts: RunFacts = { checkSha256: "a".repeat(64), dataSha256: {}, leagueSeed: 2026, medianRating: 65, seconds: 60, jobs: 4, machine: "made up" };
const small = (games: number) => ({ ...registered, pairedGames: { ...registered.pairedGames, games }, ratingArms: { ...registered.ratingArms, games } });

const line = (arm: number, seed: number, margin: number | null, counts: Counter = { games: 1, answers: 1 }): Line => ({ arm, seed, team: seed % 2 === 0 ? "home" : "away", margin, counts, digest: `${arm}.${seed}`, faults: [] });
const armOf = (arm: number, margins: readonly number[], counts?: Counter): Line[] => margins.map((m, i) => line(arm, i + 1, m, counts));
const run = (perArm: readonly (readonly number[])[]): Line[] => perArm.flatMap((m, arm) => armOf(arm, m));

describe("G1: what was registered", () => {
  it("is what the spec proposes", () => {
    expect(registered.pairedGames).toMatchObject({ games: 2000, band: [-1, 3] });
    expect(registered.ratingArms).toMatchObject({ ratings: [30, 65, 95], slack: 0.5 });
    expect(registered.perf.budgetMs).toBe(10);
    expect(registered.perf.requests).toBeGreaterThanOrEqual(1000);
  });

  it("is what the report's hash is taken from", () => {
    const sha = createHash("sha256").update(readFileSync("data/recommend/check.json")).digest("hex");
    expect(runFacts().checkSha256).toBe(sha);
    const text = reportText(summarize(run([[0, 1], [1, 1], [0, 1], [1, 1], [2, 1]]), [30, 65, 95], { ...facts, ...runFacts() }), small(2));
    expect(text).toContain(sha);
  });
});

// A run of the registered size whose sums are set by hand.
const s = (n: number, sum: number) => ({ n, sum, sumSquares: n * 200 + (sum * sum) / n });
const { games } = registered.pairedGames;
const perArm = registered.ratingArms.games;
function registeredSummary(diff: number, margins: readonly [number, number, number] = [0, 0, 0], n = games): Summary {
  const [a, b, c] = margins;
  return {
    schemaVersion: 1,
    ...facts,
    difference: s(n, diff),
    arms: [a, b, c].map((sum, i) => ({ rating: registered.ratingArms.ratings[i] as number, margin: s(perArm, sum) })),
    steps: [
      { from: 30, to: 65, change: s(perArm, b - a) },
      { from: 65, to: 95, change: s(perArm, c - b) },
    ],
    faults: { games: 2 * games + 3 * perArm, answers: 1, rejected: 0, simError: 0, cannotFieldUnit: 0, examples: [] },
    counts: { average: {}, recommendation: {} },
    slice: [],
  } as unknown as Summary;
}
const gate = (summary: Summary, id: "G2" | "G3" | "G4"): boolean | undefined => verdicts(summary, registered).find((v) => v.id === id)?.pass;

describe("G2: the band over the registered 2,000 pairs", () => {
  // Sums of margin differences: the edges are -1.00 and +3.00 a game.
  it.each([
    [-2001, false],
    [-2000, true],
    [-1999, true],
    [0, true],
    [5999, true],
    [6000, true],
    [6001, false],
  ])("a sum of %i over 2,000 games passes: %s", (sum, pass) => {
    expect(gate(registeredSummary(sum), "G2")).toBe(pass);
  });

  it.each([games - 1, games + 1])("%i pairs is not the registered run", (n) => {
    expect(gate(registeredSummary(0, [0, 0, 0], n), "G2")).toBe(false);
  });

  it("fails on a run with no pairs at all", () => {
    expect(gate(registeredSummary(0, [0, 0, 0], 0), "G2")).toBe(false);
  });
});

describe("the standard error, by hand", () => {
  it("of a paired difference, paired by seed and not by place", () => {
    // Seed by seed the differences are 3, -1, 4, 0 and 9: mean 3, squared deviations 0, 16, 1, 9 and 36,
    // so the variance is 62 / 4 = 15.5 and the standard error sqrt(15.5 / 5) = sqrt(3.1).
    const average = [10, -7, 3, 0, -5];
    const recommendation = [13, -8, 7, 0, 4];
    const rec = armOf(1, recommendation).reverse();
    const made = summarize([...armOf(0, average), ...rec], [30, 65, 95], facts);
    expect(made.difference.n).toBe(5);
    expect(mean(made.difference)).toBe(3);
    expect(standardError(made.difference)).toBeCloseTo(Math.sqrt(3.1), 12);
  });

  it("of a rating step, leaving out a seed one side didn't finish", () => {
    const low = [line(2, 1, 0), line(2, 2, null), line(2, 3, 2), line(2, 4, 4)];
    const high = [line(3, 1, 1), line(3, 2, 50), line(3, 3, 5), line(3, 4, 9)];
    const made = summarize([...low, ...high], [30, 65], facts);
    // 1, 3 and 5: mean 3, variance 4.
    expect(made.steps).toEqual([{ from: 30, to: 65, change: { n: 3, sum: 9, sumSquares: 35 } }]);
    expect(standardError(sample([1, 3, 5]))).toBeCloseTo(Math.sqrt(4 / 3), 12);
  });
});

describe("G4: the slack over the registered 4,000 games a rating", () => {
  // Sums of margins at ratings 30, 65 and 95. A fall of 0.5 a game is a sum of 2,000.
  it.each<[string, [number, number, number], boolean]>([
    ["flat", [0, 0, 0], true],
    ["rises at both steps", [0, 8000, 16000], true],
    ["falls just inside the slack at the first step", [1999, 0, 0], true],
    ["falls by the slack at the first step", [2000, 0, 0], true],
    ["falls past the slack at the first step", [2001, 0, 0], false],
    ["falls by the slack at the second step", [0, 2000, 0], true],
    ["falls past the slack at the second step", [0, 2001, 0], false],
    ["rises far, then falls past the slack", [0, 40000, 37999], false],
    ["falls past the slack, then rises far", [2001, 0, 40000], false],
  ])("%s", (_what, margins, pass) => {
    expect(gate(registeredSummary(0, margins), "G4")).toBe(pass);
  });

  // The spec: "the mean margin does not fall as the rating rises by more than the slack", and it fails
  // when "a better coordinator does worse beyond the slack". 95 against 30 is a better coordinator.
  it("a fall of 0.4 at each step is a fall of 0.8 from rating 30 to 95", () => {
    const tenths = (ones: number): number[] => Array.from({ length: 10 }, (_, i) => (i < ones ? 1 : 0));
    const made = summarize(run([tenths(0), tenths(0), tenths(8), tenths(4), tenths(0)]), [30, 65, 95], facts);
    expect(made.arms.map((a) => mean(a.margin))).toEqual([0.8, 0.4, 0]);
    expect(verdicts(made, small(10)).find((v) => v.id === "G4")?.pass).toBe(false);
  });
});

describe("G3: one fault in any arm", () => {
  const clean = run([[0, 1], [1, 1], [0, 1], [1, 1], [2, 1]]);
  const g3 = (lines: readonly Line[]) => verdicts(summarize(lines, [30, 65, 95], facts), small(2)).find((v) => v.id === "G3");

  it("passes without one", () => {
    expect(g3(clean)?.pass).toBe(true);
  });

  it.each([0, 1, 2, 3, 4])("a single rejected answer in arm %i fails it", (arm) => {
    const bad = clean.map((l) => (l.arm === arm && l.seed === 2 ? { ...l, margin: null, digest: null, faults: [{ fault: "rejected" as const, message: "made up" }] } : l));
    const v = g3(bad);
    expect(v?.pass).toBe(false);
    expect(v?.text).toContain("1 rejected answers, 0 sim errors and 0 cannotFieldUnit");
  });
});

describe("G5: each number in its own column", () => {
  const average: Counter = { games: 2, answers: 9, points: 14, punts: 9, fieldGoalTries: 3, twoPointTries: 1, turnovers: 5, sacksTaken: 7, timeouts: 4, "calls.1": 8, "passes.1": 1, "calls.2": 8, "passes.2": 2, "calls.3": 8, "passes.3": 3, "calls.4": 8, "passes.4": 4, fourthDowns: 8, fourthDownGo: 1, "reason.offense.matchup": 999 };
  const recommendation: Counter = { games: 4, answers: 9, points: 122, punts: 6, fieldGoalTries: 14, twoPointTries: 5, turnovers: 3, sacksTaken: 17, timeouts: 22, "calls.1": 10, "passes.1": 9, "calls.2": 10, "passes.2": 8, "calls.3": 10, "passes.3": 7, "calls.4": 10, "passes.4": 6, fourthDowns: 10, fourthDownGo: 7, "reason.offense.personnel": 3, "reason.offense.situation": 1, "reason.clock.kneelOut": 2 };
  const made = summarize([line(0, 1, 0, average), line(1, 1, 0, recommendation), line(2, 1, -4), line(3, 1, 0), line(4, 1, 6)], [30, 65, 95], facts);
  const text = reportText(made, small(1));
  const rows = text.split("\n");

  it("puts the average bot first and the recommendation bot second", () => {
    expect(rows).toContain("|  | average bot | recommendation bot |");
  });

  it.each([
    ["Pass rate, down 1", "12.5%", "90.0%"],
    ["Pass rate, down 2", "25.0%", "80.0%"],
    ["Pass rate, down 3", "37.5%", "70.0%"],
    ["Pass rate, down 4", "50.0%", "60.0%"],
    ["4th down go rate", "12.5%", "70.0%"],
    ["Punts a game", "4.50", "1.50"],
    ["Field goal tries a game", "1.50", "3.50"],
    ["Two-point tries a game", "0.50", "1.25"],
    ["Turnovers a game", "2.50", "0.75"],
    ["Sacks taken a game", "3.50", "4.25"],
    ["Timeouts a game", "2.00", "5.50"],
    ["Points a game", "7.00", "30.50"],
  ])("%s", (label, a, b) => {
    expect(rows).toContain(`| ${label} | ${a} | ${b} |`);
  });

  it("counts reasons from the recommendation bot alone, with shares within each list", () => {
    expect(rows).toContain("| Offense plays | personnel | designed | 3 | 75.0% |");
    expect(rows).toContain("| Offense plays | situation | fitted | 1 | 25.0% |");
    expect(rows).toContain("| Clock | kneelOut | designed | 2 | 100.0% |");
    expect(text).not.toContain("999");
  });

  it("puts each rating's margin beside its rating", () => {
    for (const [rating, margin] of [["30", "-4.00"], ["65", "+0.00"], ["95", "+6.00"]]) expect(text).toMatch(new RegExp(`\\| ${rating} \\| 1 \\| \\${margin} \\|`));
  });
});

describe("G5: which advice was the headline", () => {
  const play = (factor: string) => ({ reason: { factor } });
  const tally = (kind: string, advice: unknown): Counter => {
    const counts: Counter = {};
    countAdvice(counts, { kind } as never, advice as never);
    return counts;
  };

  it("takes the clock, then the decision, then the top play, and names the list", () => {
    const all = { clock: { rule: "kneelOut" }, decision: { options: [play("expectedPoints"), play("x")] }, plays: [play("matchup"), play("y")] };
    expect(tally("offenseCall", all)).toEqual({ "reason.clock.kneelOut": 1 });
    expect(tally("offenseCall", { ...all, clock: null })).toEqual({ "reason.kickOrGo.expectedPoints": 1 });
    expect(tally("try", { ...all, clock: null })).toEqual({ "reason.try.expectedPoints": 1 });
    expect(tally("offenseCall", { ...all, clock: null, decision: null })).toEqual({ "reason.offense.matchup": 1 });
    expect(tally("defenseCall", { ...all, clock: null, decision: null })).toEqual({ "reason.defense.matchup": 1 });
    // A decision with nothing to choose leaves the plays.
    expect(tally("offenseCall", { ...all, clock: null, decision: { options: [] } })).toEqual({ "reason.offense.matchup": 1 });
    expect(tally("continue", { clock: null, decision: null, plays: [] })).toEqual({});
  });

  it("adds up", () => {
    const to: Counter = {};
    add(to, "a");
    add(to, "a", 4);
    expect(to).toEqual({ a: 5 });
  });
});
