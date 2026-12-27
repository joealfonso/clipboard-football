// Milestone H's measuring tools (docs/specs/m3-recommendations.md), on made-up numbers and a few games of
// seeds that are registered for nothing. No measurement of H is made here.

import { describe, expect, it } from "vitest";
import { TILTED_AXES, type StaffConfig, type StyleCentering } from "../../packages/shared/src/recommend";
import { styledCoaches, withStyles } from "../../packages/sim/src/coach/styled";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { openDesk, playTask, type Arm } from "../../scripts/recommend/arms";
import { centeringRound } from "../../scripts/recommend/center-styles";
import { styledCheck, styledRunFacts, runFacts } from "../../scripts/recommend/check";
import { metricRows } from "../../scripts/recommend/check-styles";
import { loadRecommendCheck, loadRecommendData, loadStyleCheck } from "../../scripts/recommend/data";
import { newFailures, styleVerdicts, type MetricRow, type StyleSummary } from "../../scripts/recommend/style-summary";
import { beliefErrors, fitCentering, leagueChoices, NEUTRAL, noChoices, notingCoach, rateOf, ratesOf, shareError, shifted, styledLeagues, styleDesk, type Choice, type Rate } from "../../scripts/recommend/styles";
import { sample } from "../../scripts/recommend/summary";
import { runLeagues } from "../../scripts/game/metrics";

const data = loadRecommendData();
const { game } = data;
const zero: StyleCentering = { passLean: 0, fourthDown: 0, blitzLean: 0 };
const staff: StaffConfig = { ...withStyles(data.staff, true), centering: zero };
const desk = styleDesk(game, staff);
const check = loadStyleCheck();
const LEAGUES = [77, 78];

describe("the centering fit", () => {
  // Steps drawn as the generator draws them, on shares far from even, where the tilt isn't symmetric.
  const steps = [-2, -1, -1, 0, 0, 0, 0, 1, 1, 2] as const;
  const choices = [0.05, 0.1, 0.3, 0.02].flatMap((up) => steps.map((step): Choice => ({ up, down: 1 - up, step, called: false })));

  it("moves odds and keeps a group with no share at none", () => {
    expect(shifted({ up: 0.5, down: 0.5 }, Math.log(3))).toBeCloseTo(0.75, 12);
    expect(shifted({ up: 0, down: 0.4 }, 1)).toBe(0);
    expect(shifted({ up: 0.4, down: 0 }, -1)).toBe(1);
  });

  it("brings the mean share back to the target", () => {
    const target = choices.reduce((a, c) => a + c.up, 0) / choices.length;
    expect(rateOf(choices, "fourthDown", staff).expected).toBeGreaterThan(target + 0.001);
    const x = fitCentering(choices, "fourthDown", target, staff);
    expect(x).toBeLessThan(0);
    expect(rateOf(choices, "fourthDown", { ...staff, centering: { ...zero, fourthDown: x } }).expected).toBeCloseTo(target, 4);
  });

  it("refuses a target no centering within a step reaches", () => {
    expect(() => fitCentering(choices, "fourthDown", 0.9, staff)).toThrow("no centering of fourthDown");
  });

  it("a round fits every axis and judges it on other games", () => {
    const o = { fitSeed: 100, checkSeed: 200, gamesPerLeague: 40 };
    const r = centeringRound(game, staff, LEAGUES, o);
    const centered = { ...staff, centering: r.centering };
    const target = ratesOf(leagueChoices(desk, LEAGUES, o.fitSeed, o.gamesPerLeague, false), staff);
    const styled = leagueChoices(desk, LEAGUES, o.fitSeed, o.gamesPerLeague, true);
    for (const a of TILTED_AXES) expect(rateOf(styled[a], a, centered).expected, a).toBeCloseTo(target[a].expected, 4);
    expect(r.slice.map((s) => s.seed)).toEqual(Array.from({ length: 10 }, (_, i) => 200 + i));
  }, 60_000);
});

describe("the measuring coach", () => {
  it("changes nothing by writing calls down", () => {
    const { teams } = leagueFromSeed(game, LEAGUES[0] as number);
    const into = noChoices();
    const noting = notingCoach(desk, NEUTRAL, into);
    for (const seed of [71, 72]) {
      const [a, b] = [desk.average, noting].map((c) => JSON.stringify(playGame(setupGame(teams, 77, seed, () => c), desk.kit, Rng.fromSeed(seed))));
      expect(a === b).toBe(true);
    }
    expect(into.passLean.length).toBeGreaterThan(200);
    expect(into.blitzLean.length).toBeGreaterThan(into.passLean.length - 1);
    expect(into.fourthDown.length).toBeGreaterThan(10);
    for (const c of [...into.passLean, ...into.fourthDown, ...into.blitzLean]) expect(c.up + c.down).toBeGreaterThan(0);
  });

  it("with styles off the league runner gives the calibration's own numbers", () => {
    const o = { runSeed: 4242, leagues: 2, gamesPerLeague: 3 };
    const off = { ...desk, staff: withStyles(staff, false) };
    const [mine, theirs] = [styledLeagues(off, o), runLeagues(game, o)];
    const values = (ms: typeof mine.all) => [...ms].map(([id, a]) => [id, a.count, a.value()]);
    expect(values(mine.all)).toEqual(values(theirs.all));
    expect(mine.byLeague.map(values)).toEqual(theirs.byLeague.map(values));
    // Every metric finds its committed calibration.
    expect(metricRows(theirs).filter((r) => r.tolerance !== null).length).toBeGreaterThan(20);
  });
});

describe("the belief errors", () => {
  it("are 0 for the prior against an opponent without a style, and call by call otherwise", () => {
    const o = { leagueSeed: 77, firstSeed: 81, games: 2, ratings: [0, 99] };
    const none = beliefErrors(desk, data, "blitzLean", 0, o);
    expect(none.prior).toEqual({ n: 2, sum: 0, sumSquares: 0 });
    const some = beliefErrors(desk, data, "passLean", 2, o);
    expect(some.prior.sum).toBeGreaterThan(0);
    expect(some.beliefs.map((b) => b.scouting)).toEqual([0, 99]);
  }, 60_000);

  it("are the mean absolute difference, and refuse beliefs about different calls", () => {
    const b = (ps: number[], call = "x") => ps.map((p, i) => ({ call: `${call}${i}`, formation: null, p }));
    expect(shareError(b([0.5, 0.5]), b([0.3, 0.7]))).toBeCloseTo(0.2, 12);
    expect(() => shareError(b([1]), b([1], "y"))).toThrow("different calls");
  });
});

describe("the verdicts come from the numbers", () => {
  const rate = (expected: number, called = expected): Rate => ({ n: 1000, expected, called });
  const rates = (x: number) => ({ passLean: rate(x), fourthDown: rate(x), blitzLean: rate(x) });
  const round = (by: number) => ({ centering: zero, off: rates(0.5), on: { ...rates(0.5), blitzLean: rate(0.5 + by) } });
  const row = (id: string, off: number, on: number, more: Partial<MetricRow> = {}): MetricRow => ({ id, label: id, unit: "pt", actual: 10, off, on, tolerance: 1, gateN: 100, minN: 0, accepted: false, ...more });
  const low = rate(0.4);
  const visible = (blitz: number) => ({ passLean: { low, high: rate(0.46) }, fourthDown: { low, high: rate(0.5) }, blitzLean: { low, high: rate(0.4 + blitz) } });
  const errors = (n: number, prior: number, belief: number) => ({ prior: sample(new Array<number>(n).fill(prior)), beliefs: check.belief.ratings.map((scouting) => ({ scouting, error: sample(new Array<number>(n).fill(scouting === check.belief.gated ? belief : 1)), gain: sample([0, 0]) })) });
  const belief = (last: number, n = check.belief.games) => (["passLean", "blitzLean"] as const).flatMap((axis) => ([-2, 2] as const).map((step) => ({ axis, step, ...errors(n, 0.02, axis === "blitzLean" && step === 2 ? last : 0.01) })));
  const summary = (over: Partial<StyleSummary>): StyleSummary => ({ schemaVersion: 1, inputs: {}, rounds: [], metrics: null, visible: null, belief: null, slice: [], ...over });
  const pass = (over: Partial<StyleSummary>): boolean | undefined => styleVerdicts(summary(over), check)[0]?.pass;

  it("H2: every rate within half a point, in the rounds allowed", () => {
    expect(pass({ rounds: [round(0.0049)] })).toBe(true);
    expect(pass({ rounds: [round(-0.0051)] })).toBe(false);
    expect(pass({ rounds: [round(0.02), round(0)] })).toBe(true);
    expect(pass({ rounds: [round(0.02), round(0.02), round(0)] })).toBe(false);
  });

  it("H3: only a gated metric that passed without styles can newly fail", () => {
    const rows = [row("fine", 10, 10.9), row("moved", 10, 11.1), row("alreadyFailing", 12, 13), row("notGated", 10, 99, { tolerance: null }), row("few", 10, 99, { minN: 500 }), row("accepted", 12, 13, { accepted: true }), row("acceptedButPassing", 10, 12, { accepted: true })];
    expect(newFailures(rows).map((r) => r.id)).toEqual(["moved", "acceptedButPassing"]);
    expect(pass({ metrics: { games: 1, rows } })).toBe(false);
    expect(pass({ metrics: { games: 1, rows: rows.slice(0, 1) } })).toBe(true);
  });

  it("H4: every axis shows at least its minimum, in the right direction", () => {
    expect(pass({ visible: visible(0.0501) })).toBe(true);
    expect(pass({ visible: visible(0.0499) })).toBe(false);
    expect(pass({ visible: visible(-0.2) })).toBe(false);
  });

  it("H6: better than the prior against each opponent, over every game", () => {
    expect(pass({ belief: belief(0.019) })).toBe(true);
    expect(pass({ belief: belief(0.02) })).toBe(false);
    expect(pass({ belief: belief(0.019).slice(1) })).toBe(false);
    expect(pass({ belief: belief(0.019, 5) })).toBe(false);
  });

  it("nothing measured has no verdict", () => {
    expect(styleVerdicts(summary({}), check)).toEqual([]);
  });
});

describe("H7: milestone G's check with styles on", () => {
  it("has the band, ratings and slack of milestone G and seeds of its own", () => {
    const [h, g] = [styledCheck(), loadRecommendCheck()];
    expect(h.pairedGames).toEqual({ ...g.pairedGames, firstSeed: check.pairedGames.firstSeed });
    expect(h.ratingArms).toEqual({ ...g.ratingArms, firstSeed: check.ratingArms.firstSeed });
  });

  it("reads the centering, which milestone G's result doesn't", () => {
    expect(Object.keys(styledRunFacts().dataSha256)).toContain("data/coach/centering.json");
    expect(Object.keys(runFacts().dataSha256)).toEqual(["data/coach/staff.json", "data/recommend/config.json", "data/recommend/reasons.json"]);
  });

  it("the other team calls through its styles and the bot's team doesn't", () => {
    const [off, on] = [openDesk(data), openDesk(data, true)];
    expect([off.data.staff.enabled, on.data.staff.enabled]).toEqual([false, true]);
    const arm: Arm = { bot: "average", rating: 65, leagueSeed: 77 };
    const lines = [off, on].map((d) => [91, 92, 93].map((seed) => playTask(d, arm, { arm: 0, seed, team: "home" })));
    expect(lines.flat().flatMap((l) => l.faults)).toEqual([]);
    expect(lines[0]?.map((l) => l.digest)).not.toEqual(lines[1]?.map((l) => l.digest));
    const advised = playTask(on, { ...arm, bot: "recommendation" }, { arm: 0, seed: 91, team: "away" });
    expect(advised.faults).toEqual([]);
    // The coaches of a styled league are the average coach for a team whose coordinators are neutral.
    const average = averageCoachFor(game);
    expect(styledCoaches({ game, staff: off.data.staff }, 77, average)({ name: "any" })).toBe(average);
  }, 60_000);
});
