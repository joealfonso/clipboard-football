// Clock sense over the AI teams' coach styles (packages/sim/src/coach/play.ts), in quick play and in a
// franchise. The order is the average coach, his team's style, then clock sense: a style replaces the
// offense's call outright, so the other way round R1, R4 and R5 are lost without an error.

import { describe, expect, it, vi } from "vitest";
import type { CoachView, FranchiseData, FranchiseState, GameData, Situation, StaffConfig } from "@clipboard-football/shared";
import { averageCoachFor, createFranchise, gameSetup, playCoaches, playGame, Rng, runDraft, setAutoDraft, staffFor, styledCoach, styledCoaches, withStyles, type CoachPolicies, type GameSetup } from "@clipboard-football/sim";
import { withClockSense, type ClockSenseChange } from "../../sim/src/loop/clock-sense";
import { loadFranchise, withoutClockSense } from "../../../scripts/franchise/data";
import { loadStaffConfig } from "../../../scripts/recommend/data";
import { matchupOf, prepare, type Prepared } from "../src/engine/session";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const { data: game, clockSense: rules, kit } = prepared();
if (rules === "off") throw new Error("the app plays with clock sense");
const staff: StaffConfig = withStyles(loadStaffConfig(), true);
const LEAGUE = 2026;
const DRAWS = 1000;
const running = { clockRunning: true };

const quickApp = (s: StaffConfig | null = staff, d: GameData = game): Prepared => prepare(d, rules, "d", "c", {}, null, null, s);
const franchise: FranchiseData = loadFranchise();
function drafted(coachStyles: boolean, seed = LEAGUE): FranchiseState {
  const made = createFranchise(franchise, { seed, userTeam: "T00", coachStyles });
  const auto = made.ok ? setAutoDraft(made.value, true) : made;
  const done = auto.ok ? runDraft(auto.value, franchise) : auto;
  if (!done.ok) throw new Error(JSON.stringify(done.error));
  return done.value.state;
}
const styledFranchise = drafted(true);
const plainFranchise: FranchiseState = { ...styledFranchise, settings: { ...styledFranchise.settings, coachStyles: false } };
const scheduled = (i: number): FranchiseState["season"]["schedule"][number] => styledFranchise.season.schedule[i] as FranchiseState["season"]["schedule"][number];

/** The first 40 games of each path, every team in them with its own coach. */
const PATHS: readonly (readonly [string, (i: number) => GameSetup])[] = [
  ["quick play", (i) => matchupOf(quickApp(), LEAGUE, i + 1)],
  ["franchise", (i) => gameSetup(styledFranchise, franchise, scheduled(i))],
];

const stylesOf = (name: string) => staffFor(LEAGUE, name, { staff, ratings: game.engine.ratings, names: game.engine.names });
/** Of the first 40 games' teams, one whose coordinator leans on this axis as far as any does. */
function leaning(setup: (i: number) => GameSetup, axis: "passLean" | "fourthDown"): { name: string; coach: CoachPolicies } {
  const sides = Array.from({ length: 40 }, (_, i) => setup(i)).flatMap((g) => [g.home, g.away]);
  const step = (name: string): number => Math.abs(stylesOf(name).offense.style[axis]);
  const best = sides.reduce((a, b) => (step(b.name) > step(a.name) ? b : a));
  expect(step(best.name)).toBe(2);
  return best;
}

/** `view`'s game data with the kneel masked in its quarter, as the rules ask for it. */
function noKneel(quarter: number): GameData {
  const clockRules = game.config.clockRules;
  return { ...game, config: { ...game.config, clockRules: { ...clockRules, callerMasks: { ...clockRules?.callerMasks, earlyKneel: { quarters: [quarter], halfEndQuarter: quarter, secondsAbove: 0 } } } } };
}
const styled = (name: string, d: GameData = game): CoachPolicies => styledCoach(averageCoachFor(d), stylesOf(name), { game: d, staff });

const late = (o: Partial<Situation> = {}): Situation => ({ phase: "scrimmage", down: 2, yardsToGo: 8, yardLine100: 30, scoreDiff: 0, quarter: 4, secondsLeftInHalf: 4, secondsLeftInGame: 4, offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0, ...o });
const seconds = (s: number): Partial<Situation> => ({ secondsLeftInHalf: s, secondsLeftInGame: s });
const half = (s: number, o: Partial<Situation> = {}): Situation => late({ quarter: 2, secondsLeftInHalf: s, secondsLeftInGame: 1800 + s, ...o });
const deadBall = (sit: Situation, o: Partial<CoachView> = {}): CoachView => ({ ...sit, clockRunning: true, playClock: 40, previousSnapKneel: false, previousSnapRestart: 0, beforeTimeout: false, offenseTimeoutsThisDeadBall: 0, defenseTimeoutsThisDeadBall: 0, ...o });

const calls = (coach: CoachPolicies, view: Situation): string[] => Array.from({ length: DRAWS }, (_, i) => JSON.stringify(coach.offenseCall(view, Rng.fromSeed(i + 1), running)));
const isCall = (json: string, call: string): boolean => (JSON.parse(json) as { call: string }).call === call;

/** What a coach whose kneel is refused calls: his own draw, then `again`'s next one where it was a kneel. */
function chosenAgain(own: CoachPolicies, again: CoachPolicies, view: Situation): string[] {
  return Array.from({ length: DRAWS }, (_, i) => {
    const rng = Rng.fromSeed(i + 1);
    const first = own.offenseCall(view, rng, running);
    return JSON.stringify(first.call === "kneel" ? again.offenseCall(view, rng, running) : first);
  });
}

/** R1, R4's kick, and R4 and R5 where the coach chooses again: each on a styled coach. Throws nothing; says which hold. */
function offenseRules(coach: CoachPolicies): Record<string, boolean> {
  const none = (view: Situation, call: string): boolean => !calls(coach, view).some((c) => isCall(c, call));
  return {
    R1: calls(coach, late({ down: 3, yardLine100: 20 })).every((c) => isCall(c, "fieldGoal")),
    "R4 kick": none(half(4), "kneel"),
    R4: none(half(20), "kneel"),
    R5: none(late({ down: 4, scoreDiff: 2, yardLine100: 60, ...seconds(70) }), "kneel"),
  };
}
const ALL = { R1: true, "R4 kick": true, R4: true, R5: true };

describe.each(PATHS)("%s: every rule fires on a styled coach", (_, setup) => {
  const { name, coach } = leaning(setup, "passLean");
  const own = styled(name);

  it("R1: the last kick of a tied game, on every draw", () => {
    const view = late({ down: 3, yardLine100: 20 });
    expect(calls(own, view).every((c) => isCall(c, "fieldGoal"))).toBe(false);
    expect(new Set(calls(coach, view))).toEqual(new Set([JSON.stringify({ call: "fieldGoal" })]));
  });

  it("R2: a tied team takes the timeout the run-off would end the quarter without", () => {
    const view = deadBall(late(seconds(20)));
    expect([own.clockOut?.(view), coach.clockOut?.(view)]).toEqual([false, true]);
  });

  it("R3: no timeout after his own kneel before the half", () => {
    const view = deadBall(half(40, { yardLine100: 60, offenseTimeouts: 3, defenseTimeouts: 3 }), { previousSnapKneel: true });
    const asks = (c: CoachPolicies): boolean[] => Array.from({ length: DRAWS }, (_, i) => c.timeout(view, "offense", Rng.fromSeed(i + 1)));
    expect(asks(own)).toContain(true);
    expect(asks(coach)).not.toContain(true);
  });

  it("R4: with 4 seconds left in the half his kneels are kicks, and nothing else changes", () => {
    const off = calls(own, half(4));
    expect(off.some((c) => isCall(c, "kneel"))).toBe(true);
    expect(calls(coach, half(4))).toEqual(off.map((c) => (isCall(c, "kneel") ? JSON.stringify({ call: "fieldGoal" }) : c)));
  });

  // The pass lean moves R4's calls, the fourth down lean R5's.
  it.each([
    ["R4", "passLean", half(20)],
    ["R5", "fourthDown", late({ down: 4, scoreDiff: 2, yardLine100: 60, yardsToGo: 9, ...seconds(70) })],
  ] as const)("%s: he chooses again as his own team's coach, not the average one", (_rule, axis, view) => {
    const team = leaning(setup, axis);
    const mine = styled(team.name);
    const average = averageCoachFor(noKneel(view.quarter));
    expect(calls(mine, view).some((c) => isCall(c, "kneel"))).toBe(true);
    const now = calls(team.coach, view);
    expect(now.some((c) => isCall(c, "kneel"))).toBe(false);
    expect(now).toEqual(chosenAgain(mine, styled(team.name, noKneel(view.quarter)), view));
    expect(now).not.toEqual(chosenAgain(mine, average, view));
  });

  it("the wrong order, a style over clock sense, would lose R1, R4 and R5 here", () => {
    expect(offenseRules(coach)).toEqual(ALL);
    const under = styledCoach(withClockSense(averageCoachFor(game), game, rules), stylesOf(name), { game, staff });
    expect(offenseRules(under)).toEqual({ R1: false, "R4 kick": false, R4: false, R5: false });
  });
});

describe("whole games", () => {
  const play = (g: GameSetup): string => JSON.stringify(playGame(g, kit, Rng.fromSeed(g.seed)));
  const GAMES = 60;
  /** The same setup with other coaches. */
  const withCoach = (g: GameSetup, of: (team: { readonly name: string }) => CoachPolicies): GameSetup => ({ ...g, home: { ...g.home, coach: of(g.home) }, away: { ...g.away, coach: of(g.away) } });
  const layered = withClockSense(averageCoachFor(game), game, rules);
  const neutral: StaffConfig = { ...staff, centering: { passLean: 0, fourthDown: 0, blitzLean: 0 }, axes: { ...staff.axes, passLean: { ...staff.axes.passLean, tiltPerStep: 0 }, fourthDown: { ...staff.axes.fourthDown, tiltPerStep: 0 }, blitzLean: { ...staff.axes.blitzLean, tiltPerStep: 0 } } };

  it("styles off or neutral: clock sense over the average coach, to the byte", () => {
    const noStyles = quickApp(null);
    const leveled = quickApp(neutral);
    let neutralStyled = 0;
    for (let i = 0; i < GAMES; i++) {
      const quick = matchupOf(noStyles, LEAGUE, i + 1);
      const want = play(withCoach(quick, () => layered));
      expect(play(quick) === want, `quick play ${i}, off`).toBe(true);
      const flat = matchupOf(leveled, LEAGUE, i + 1);
      if (flat.home.coach !== quick.home.coach) neutralStyled++;
      expect(play(flat) === want, `quick play ${i}, neutral`).toBe(true);
      const fr = gameSetup(plainFranchise, franchise, scheduled(i));
      const frWant = play(withCoach(fr, () => layered));
      expect(play(fr) === frWant, `franchise ${i}, off`).toBe(true);
      expect(play(gameSetup(styledFranchise, { ...franchise, staff: neutral }, scheduled(i))) === frWant, `franchise ${i}, neutral`).toBe(true);
    }
    expect(neutralStyled).toBe(GAMES);
  });

  it("clock sense off: the styled coach alone, to the byte", () => {
    const off: Prepared = { ...quickApp(), clockSense: "off" };
    const own = styledCoaches({ game, staff }, LEAGUE);
    const bare = withoutClockSense(franchise);
    for (let i = 0; i < GAMES; i++) {
      const quick = matchupOf(off, LEAGUE, i + 1);
      expect(play(quick) === play(withCoach(quick, own)), `quick play ${i}`).toBe(true);
      const fr = gameSetup(styledFranchise, bare, scheduled(i));
      expect(play(fr) === play(withCoach(fr, own)), `franchise ${i}`).toBe(true);
    }
  });

  it("both on: the rules act in whole games, and a game they leave alone is the styled coaches' to the byte", () => {
    const own = styledCoaches({ game, staff }, LEAGUE);
    let changed = 0;
    for (const [path, setup] of PATHS) {
      for (let i = 0; i < GAMES; i++) {
        const g = setup(i);
        const heard: ClockSenseChange[] = [];
        const maker = (name: string) => (d: GameData): CoachPolicies => styledCoaches({ game: d, staff }, LEAGUE)({ name });
        const on = play(g);
        expect(on === play(withCoach(g, ({ name }) => withClockSense(maker(name)(game), game, rules, (c) => heard.push(c), maker(name)))), `${path} ${i}`).toBe(true);
        if (heard.length === 0) expect(on === play(withCoach(g, own)), `${path} ${i}, untouched`).toBe(true);
        else changed++;
      }
    }
    expect(changed).toBeGreaterThan(5);
  });
});

describe("which coach a team gets", () => {
  const view = late({ down: 1, yardsToGo: 10, yardLine100: 60, quarter: 1, secondsLeftInHalf: 1500, secondsLeftInGame: 3300 });
  const last = late({ down: 3, yardLine100: 20 });
  const kicks = (c: CoachPolicies): boolean => calls(c, last).every((x) => isCall(x, "fieldGoal"));

  it("is kept for the bundle, the franchise seed and the team, and never shared across them", () => {
    const at = (s: FranchiseState, d: FranchiseData): GameSetup => gameSetup(s, d, scheduled(0));
    const first = at(styledFranchise, franchise);
    expect(at(styledFranchise, franchise).home.coach).toBe(first.home.coach);
    expect(first.home.coach).not.toBe(first.away.coach);
    // Clock sense on and off, taking turns.
    const bare = withoutClockSense(franchise);
    for (const [d, want] of [[franchise, true], [bare, false], [franchise, true], [bare, false]] as const) {
      expect(kicks(at(styledFranchise, d).home.coach)).toBe(want);
      expect(kicks(at(plainFranchise, d).home.coach)).toBe(want);
    }
    // Another franchise's seed gives the same team name other coordinators, and coming back gives the first ones again.
    const seeds = Array.from({ length: 12 }, (_, i) => LEAGUE + i);
    const name = first.home.name;
    const callsAt = (seed: number): string => calls(gameSetup({ ...styledFranchise, seed }, franchise, scheduled(0)).home.coach, view).join();
    const want = (seed: number): string => calls(styledCoaches({ game, staff }, seed)({ name }), view).join();
    for (const seed of [...seeds, LEAGUE]) expect(callsAt(seed) === want(seed), `seed ${seed}`).toBe(true);
    expect(new Set(seeds.map(want)).size).toBeGreaterThan(1);
  });

  it("is one shared coach without styles, and quick play's follows its own copy of the app's data", () => {
    const one = playCoaches({ game, clockSense: rules, staff: null }, LEAGUE);
    expect(one({ name: "a" })).toBe(one({ name: "b" }));
    const p = quickApp();
    expect([p, { ...p, clockSense: "off" as const }, p].map((x) => kicks(matchupOf(x, LEAGUE, 1).home.coach))).toEqual([true, false, true]);
  });
});
