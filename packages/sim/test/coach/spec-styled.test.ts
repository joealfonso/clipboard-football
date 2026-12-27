// Independent tests of milestone H (docs/specs/m3-recommendations.md H1, H2 and "Coordinators"), written
// from the spec. A coach is asked for his call at every point of a fine grid of draws, so his shares are
// read from the calls themselves, and compared with odds worked out here from staff.json's numbers.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Situation } from "../../../shared/src/types";
import { STYLE_STEPS, type StaffConfig, type StyleStep } from "../../../shared/src/recommend";
import { loadGameData } from "../../../../scripts/game/data";
import { loadStaffConfig, loadStyleCheck } from "../../../../scripts/recommend/data";
import { offenseShares } from "../../src/caller/offense";
import { staffFor } from "../../src/coach/staff";
import { styledCoach, styledCoaches, withStyles } from "../../src/coach/styled";
import type { CoachPolicies } from "../../src/loop/coach";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { playGame, prepareGame } from "../../src/loop/play";
import { Rng } from "../../src/rng";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const game = loadGameData();
const shipped = loadStaffConfig();
const on: StaffConfig = withStyles(shipped, true);
const off: StaffConfig = withStyles(shipped, false);
const kit = prepareGame(game);
const average = averageCoachFor(game);
const LEAGUE = 77;
const { teams } = leagueFromSeed(game, LEAGUE);

const RUNS = new Set(["insideRun", "outsideRun", "qbSneak"]);
const PASSES = new Set(["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"]);
const KICKS = new Set(["punt", "fieldGoal"]);
/** The two presets that send five or more (docs/DECISIONS.md, "a blitz preset"). */
const BLITZES = new Set(["nickelCover1Blitz", "dimeCover0Blitz"]);

type Lean = Partial<Record<"passLean" | "fourthDown" | "tempo" | "blitzLean", StyleStep>>;
const coachWith = ({ passLean = 0, fourthDown = 0, tempo = 0, blitzLean = 0 }: Lean, staff = on): CoachPolicies => styledCoach(average, { offense: { style: { passLean, fourthDown, tempo } }, defense: { style: { blitzLean } } }, { game, staff });

interface Snap {
  readonly view: Situation;
  readonly clockRunning: boolean;
}
const snaps: Snap[] = [];
beforeAll(() => {
  const noting: CoachPolicies = { ...average, offenseCall: (view, rng, clock) => (snaps.push({ view: { ...view }, clockRunning: clock?.clockRunning ?? true }), average.offenseCall(view, rng, clock)) };
  for (const seed of [3101, 3102, 3103, 3104]) playGame(setupGame(teams, LEAGUE, seed, () => noting), kit, Rng.fromSeed(seed));
});

const GRID = 2000;
/** The nearest a share can be read off the grid: one point at each edge of a group's intervals. */
const READ = 0.006;
/** Draws `u` first and the middle after that. */
function fixed(u: number): Rng {
  let n = 0;
  const rng = Rng.fromSeed(1);
  rng.nextFloat = () => (n++ === 0 ? u : 0.5);
  return rng;
}
type Shares = ReadonlyMap<string, number>;
function sharesOf(call: (rng: Rng) => string): Shares {
  const out = new Map<string, number>();
  for (let i = 0; i < GRID; i++) {
    const c = call(fixed((i + 0.5) / GRID));
    out.set(c, (out.get(c) ?? 0) + 1 / GRID);
  }
  return out;
}
const offense = (c: CoachPolicies, { view, clockRunning }: Snap): Shares =>
  sharesOf((rng) => {
    const o = c.offenseCall(view, rng, { clockRunning });
    return o.twoPointPlay === undefined ? o.call : `two:${o.twoPointPlay}`;
  });
const defense = (c: CoachPolicies, { view }: Snap): Shares => sharesOf((rng) => c.defenseCall(view, rng));
const sum = (s: Shares, group: ReadonlySet<string>): number => [...s].reduce((a, [k, p]) => a + (group.has(k) ? p : 0), 0);
const other = (s: Shares, group: ReadonlySet<string>): Set<string> => new Set([...s.keys()].filter((k) => !group.has(k)));

const down = (n: number, more: (v: Situation) => boolean = () => true): Snap => {
  const s = snaps.find(({ view }) => view.phase === "scrimmage" && view.down === n && more(view));
  if (s === undefined) throw new Error(`no such snap on down ${n}`);
  return s;
};
/** "tiltPerStep is how far one step moves the log odds": x's share against y's after `logOdds`. */
const moved = (x: number, y: number, logOdds: number): number => ((x + y) * x * Math.exp(logOdds)) / (x * Math.exp(logOdds) + y);
const { centering } = shipped;
if (centering === undefined) throw new Error("staff.json came without its centering");

describe("H1: byte-identical games", () => {
  it("every style at 0, with styles on; and the most extreme styles, with styles off: 200 seeds", () => {
    const zero = coachWith({});
    const silenced = coachWith({ passLean: 2, fourthDown: 2, tempo: 2, blitzLean: 2 }, off);
    const record = (seed: number, c: CoachPolicies): string => JSON.stringify(playGame(setupGame(teams, LEAGUE, seed, () => c), kit, Rng.fromSeed(seed)));
    for (let seed = 5001; seed <= 5200; seed++) {
      const want = record(seed, average);
      expect(record(seed, zero) === want, `seed ${seed}: styles at 0`).toBe(true);
      expect(record(seed, silenced) === want, `seed ${seed}: styles off`).toBe(true);
    }
  }, 180_000);

  it("the same number and order of draws: whatever the style, the generator ends where the average coach leaves it after a call of the same kind", () => {
    const all = [coachWith({}), coachWith({ passLean: 2, fourthDown: 2, tempo: 2, blitzLean: 2 }), coachWith({ passLean: -2, fourthDown: -2, tempo: -2, blitzLean: -2 })];
    expect(snaps.length).toBeGreaterThan(400);
    snaps.forEach(({ view, clockRunning }, i) => {
      const after = (c: CoachPolicies) => {
        const o = Rng.fromSeed(9000 + i);
        const call = c.offenseCall(view, o, { clockRunning });
        const d = Rng.fromSeed(9000 + i);
        c.defenseCall(view, d);
        return { formation: call.formation !== undefined, offense: o.getState(), defense: d.getState() };
      };
      const draws = (n: number) => {
        const r = Rng.fromSeed(9000 + i);
        for (let k = 0; k < n; k++) r.nextUint32();
        return r.getState();
      };
      for (const c of [average, ...all]) {
        const a = after(c);
        expect(a.offense).toEqual(draws(a.formation ? 2 : 1));
        expect(a.defense).toEqual(draws(1));
      }
    });
  });
});

describe("the tilt's direction and size, against odds worked out by hand", () => {
  it.each([-2, -1, 1, 2] as const)("run or pass at %i: passes against runs, and nothing else moves", (step) => {
    for (const snap of [down(1), down(2), down(3)]) {
      const was = offense(average, snap);
      const now = offense(coachWith({ passLean: step }), snap);
      const want = moved(sum(was, PASSES), sum(was, RUNS), 0.1 * step + centering.passLean);
      expect(Math.abs(sum(now, PASSES) - want)).toBeLessThan(READ);
      expect(Math.sign(sum(now, PASSES) - sum(was, PASSES))).toBe(Math.sign(step));
      expect(Math.abs(sum(now, PASSES) + sum(now, RUNS) - sum(was, PASSES) - sum(was, RUNS))).toBeLessThan(READ);
    }
  });

  it.each([-2, -1, 1, 2] as const)("fourth down at %i: going against kicking, on 4th down only", (step) => {
    const GO = new Set([...RUNS, ...PASSES]);
    // A 4th down where coaches do both, so there is something to move.
    const open = snaps.filter(({ view }) => view.phase === "scrimmage" && view.down === 4).find((s) => {
      const a = offense(average, s);
      return sum(a, GO) > 0.15 && sum(a, KICKS) > 0.15;
    });
    if (open === undefined) throw new Error("no open 4th down in these games");
    const was = offense(average, open);
    const now = offense(coachWith({ fourthDown: step }), open);
    expect(Math.abs(sum(now, GO) - moved(sum(was, GO), sum(was, KICKS), 0.25 * step + centering.fourthDown))).toBeLessThan(READ);
    expect(Math.sign(sum(now, GO) - sum(was, GO))).toBe(Math.sign(step));
    for (const n of [1, 2, 3]) expect(offense(coachWith({ fourthDown: step }), down(n))).toEqual(offense(average, down(n)));
  });

  it.each([-2, -1, 1, 2] as const)("blitz at %i: the blitz presets against all others", (step) => {
    const presets = game.engine.caller.config.defenseMapping.presets;
    for (const b of BLITZES) expect(Object.keys(presets)).toContain(b);
    for (const snap of [down(1), down(3)]) {
      const was = defense(average, snap);
      const now = defense(coachWith({ blitzLean: step }), snap);
      expect(Math.abs(sum(now, BLITZES) - moved(sum(was, BLITZES), sum(was, other(was, BLITZES)), 0.2 * step + centering.blitzLean))).toBeLessThan(READ);
      expect(Math.sign(sum(now, BLITZES) - sum(was, BLITZES))).toBe(Math.sign(step));
    }
  });

  it("each coordinator moves his own side only, and tempo moves no call", () => {
    for (const snap of [down(1), down(3), down(4)]) {
      const oc = coachWith({ passLean: 2, fourthDown: 2, tempo: 2 });
      const dc = coachWith({ blitzLean: 2 });
      expect(defense(oc, snap)).toEqual(defense(average, snap));
      expect(offense(dc, snap)).toEqual(offense(average, snap));
      expect(offense(coachWith({ tempo: 2 }), snap)).toEqual(offense(average, snap));
      expect(offense(coachWith({ tempo: -2 }), snap)).toEqual(offense(average, snap));
    }
  });
});

describe("the average coach's masks hold under any style", () => {
  const extremes = [coachWith({ passLean: 2, fourthDown: 2 }), coachWith({ passLean: -2, fourthDown: -2 })];

  it("a call the fitted tables would make but his masks forbid is never made", () => {
    const forbidden: { snap: Snap; call: string }[] = [];
    for (const snap of snaps) {
      if (snap.view.phase !== "scrimmage") continue;
      for (const clockRunning of [true, false]) {
        const s = { ...snap, clockRunning };
        // A dozen of each is enough.
        const enough = (call: string): boolean => forbidden.filter((f) => f.call === call).length >= 12;
        const loose = offenseShares(s.view, game.engine.caller).leaves.filter((l) => l.p > 0.004 && !RUNS.has(l.call) && !PASSES.has(l.call) && !enough(l.call));
        if (loose.length === 0) continue;
        const made = offense(average, s);
        for (const l of loose) if (!made.has(l.call)) forbidden.push({ snap: s, call: l.call });
      }
    }
    // The games hold a kick out of range and a clock call that would waste a down.
    expect(new Set(forbidden.map((f) => f.call)).size).toBeGreaterThanOrEqual(2);
    for (const { snap, call } of forbidden) for (const c of extremes) expect(offense(c, snap).has(call), `${call} on ${JSON.stringify(snap.view)}`).toBe(false);
  });

  it("kick or go for two stays the average coach's, late in a game too", () => {
    const at = snaps.find((s) => s.view.phase === "try");
    if (at === undefined) throw new Error("no try in these games");
    for (const scoreDiff of [-8, -5, -2, -1, 0, 1, 4, 5, 12]) {
      for (const secondsLeftInGame of [50, 400]) {
        const snap: Snap = { clockRunning: false, view: { ...at.view, quarter: 4, secondsLeftInGame, secondsLeftInHalf: secondsLeftInGame, scoreDiff } };
        const kicks = offense(average, snap).get("extraPoint") ?? 0;
        for (const c of extremes) expect(Math.abs((offense(c, snap).get("extraPoint") ?? 0) - kicks), `${scoreDiff} with ${secondsLeftInGame} s`).toBeLessThan(READ);
      }
    }
  });
});

describe("H2: centered", () => {
  it("a neutral coordinator is moved by no centering, however large", () => {
    const pushed: StaffConfig = { ...on, centering: { passLean: 0.09, fourthDown: -0.2, blitzLean: 0.15 } };
    for (const snap of [down(1), down(3), down(4)]) {
      expect(offense(coachWith({}, pushed), snap)).toEqual(offense(average, snap));
      expect(defense(coachWith({}, pushed), snap)).toEqual(defense(average, snap));
    }
  });

  it("a league of staffs as staff.json draws them passes, goes and blitzes as often as average coaches, within the registered tolerance", () => {
    const GO = new Set([...RUNS, ...PASSES]);
    const { tolerance } = loadStyleCheck().centering;
    const every = <T,>(xs: readonly T[], most: number): T[] => xs.filter((_, i) => i % Math.max(1, Math.floor(xs.length / most)) === 0);
    const scrimmage = snaps.filter((s) => s.view.phase === "scrimmage");
    const fourth = scrimmage.filter((s) => s.view.down === 4);
    const mean = (xs: readonly Snap[], f: (s: Snap) => number): number => xs.reduce((a, s) => a + f(s), 0) / xs.length;
    const cases = [
      ["passLean", every(scrimmage, 40), (c: CoachPolicies) => (s: Snap) => sum(offense(c, s), PASSES)],
      ["fourthDown", fourth, (c: CoachPolicies) => (s: Snap) => sum(offense(c, s), GO)],
      ["blitzLean", every(scrimmage, 40), (c: CoachPolicies) => (s: Snap) => sum(defense(c, s), BLITZES)],
    ] as const;
    expect(fourth.length).toBeGreaterThan(20);
    for (const [axis, views, rate] of cases) {
      const league = STYLE_STEPS.reduce<number>((a, step, i) => a + (shipped.stepWeights[i] as number) * mean(views, rate(coachWith({ [axis]: step }))), 0);
      expect(Math.abs(league - mean(views, rate(average))) * 100, axis).toBeLessThan(tolerance);
    }
  }, 180_000);
});

describe("each team calls through its own two coordinators", () => {
  it("all 32: its offensive coordinator's passes and its defensive coordinator's blitzes, by league seed and name", () => {
    const snap = down(1);
    const [pass, run, blitz] = [sum(offense(average, snap), PASSES), sum(offense(average, snap), RUNS), sum(defense(average, snap), BLITZES)];
    const coachOf = styledCoaches({ game, staff: on }, LEAGUE, average);
    const leans = new Set<string>();
    for (const t of teams) {
      const staff = staffFor(LEAGUE, t.name, { staff: on, ratings: game.engine.ratings, names: game.engine.names });
      const { passLean } = staff.offense.style;
      const { blitzLean } = staff.defense.style;
      leans.add(`${passLean}/${blitzLean}`);
      const c = coachOf({ name: t.name });
      expect(Math.abs(sum(offense(c, snap), PASSES) - moved(pass, run, passLean === 0 ? 0 : 0.1 * passLean + centering.passLean)), `${t.name} passes`).toBeLessThan(READ);
      expect(Math.abs(sum(defense(c, snap), BLITZES) - moved(blitz, 1 - blitz, blitzLean === 0 ? 0 : 0.2 * blitzLean + centering.blitzLean)), `${t.name} blitzes`).toBeLessThan(READ);
    }
    expect(teams.length).toBe(32);
    // Enough different pairs that one coordinator taken for the other would show.
    expect(leans.size).toBeGreaterThan(8);
  });
});
