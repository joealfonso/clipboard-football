// Engineer's tests for milestone E: what a kick leaves, one kick at a time against the engine; the
// go, punt or kick list; the late try chart; the clock. The full criteria tests, E4's hand-worked
// states among them, are the test-writer's. The averages against 200,000 draws are kick-parity.heavy.test.ts.

import { describe, expect, it, vi } from "vitest";
import { driveKit, matchFor, type Drive } from "../../../../scripts/recommend/drive";
import { loadRecommendData } from "../../../../scripts/recommend/data";
import type { Recommendation, Staff } from "../../../shared/src/recommend";
import type { PlayResult } from "../../../shared/src/types";
import { requestState } from "../../src/loop/play";
import { continueRequest, defenseRequest, offenseRequest, timeoutOption, tryRequest } from "../../src/loop/requests";
import { createEngine } from "../../src/engine/resolve";
import { toSituation } from "../../src/game/situation";
import type { GameState } from "../../src/game/types";
import { coachView, kickView } from "../../src/loop/views";
import { binSituation } from "../../src/caller/bins";
import { offenseShares } from "../../src/caller/offense";
import { clockAdvice, coachMasks } from "../../src/recommend/clock";
import { kickValue, type Kick } from "../../src/recommend/kicks";
import { decide } from "../../src/recommend/decide";
import { readsAsEven, renderReason } from "../../src/recommend/reasons";
import { confidence } from "../../src/recommend/score";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { valueKit } from "../../src/recommend/values";
import { Rng } from "../../src/rng";
import { flatTeam, neutralData, scrimmageState } from "../support/engine-fixtures";
import { game, valueOfPlay } from "./support";

// Whole games are played here. These check the advice, not its speed, so a busy machine gets time.
vi.setConfig({ testTimeout: 60_000 });

const { rules, special, caller } = game.engine;
const data = loadRecommendData(game);
const kit = recommendKit(data, { standouts: true });
const league = driveKit(game, 2026);
const drive: Omit<Drive, "choose"> = { data, kit, league, leagueSeed: 2026, standouts: true };
const match = matchFor(drive, 3);

/** The advice for `state`, with the home team to answer and coordinators rated 99 unless told otherwise. */
function ask(state: GameState, what: "offense" | "try" | "defense" | "continue", o: { tempoOn?: "hurryUp" | "runClock"; fourthDown?: -2 | 0 | 2; tempo?: -2 | 0 | 2; rating?: number } = {}): Recommendation | null {
  const sit = state.phase === "kickoff" ? null : toSituation(state, rules);
  const body =
    what === "offense" ? offenseRequest(state, rules, caller.catalog, sit!, "home", o.tempoOn ?? "normal", null, special.fieldGoals.kickDepth)
    : what === "try" ? tryRequest(state, rules, caller.catalog, "home", null)
    : what === "defense" ? defenseRequest(state, rules, caller.catalog, "home", null, true)
    : continueRequest("home", { what: "theyKickOff", onside: false, safetyKick: false }, timeoutOption(state, rules, "home"));
  const { players, staffs } = match.sidelines;
  const r = o.rating ?? 99;
  const rated = <T extends Staff["offense"] | Staff["defense"]>(c: T): T => ({ ...c, ratings: { playCalling: r, scouting: r, gameManagement: r } });
  const staff: Staff = { offense: { ...rated(staffs.home.offense), style: { passLean: 0, fourthDown: o.fourthDown ?? 0, tempo: o.tempo ?? 0 } }, defense: { ...rated(staffs.home.defense), style: { blitzLean: 0 } } };
  const side = (t: "home" | "away") => ({ pool: players[t], ...(players.cards === undefined ? {} : { cards: players.cards[t] }) });
  const input: RecommendInput = {
    request: { ...body, seq: 1, state: requestState(state), events: [] } as RecommendInput["request"],
    situation: sit,
    view: sit === null ? null : coachView(state, rules, null),
    kick: state.phase === "scrimmage" ? null : kickView(state, rules),
    mine: { ...side("home"), staff },
    theirs: { ...side("away"), styles: { offense: staffs.away.offense.style, defense: staffs.away.defense.style } },
    observed: [],
    gameSeed: 7,
    playCount: 40,
  };
  return recommend(kit, input);
}
const late = (s: GameState, period: number, clock: number, lead: number, more: Partial<GameState> = {}): GameState => ({ ...s, period, clock, score: { home: 20 + lead, away: 20 }, ...more });
const tryState = (period: number, clock: number, lead: number): GameState => late({ ...scrimmageState(98, 0, 0), phase: "try", trySpots: { kick: 85, twoPoint: 98 } }, period, clock, lead);

describe("a kick, one at a time, against the engine", () => {
  const plain = neutralData(game.engine);
  const teams = { home: flatTeam(game.engine, "home", 60), away: flatTeam(game.engine, "away", 60) };
  const matchup = { offense: { pool: teams.home }, defense: { pool: teams.away } };
  const one = (xs: readonly string[], cls: string): number[] => xs.map((c) => (c === cls ? 1 : 0));

  /** The engine's own outcome for a class with a one-kick pool, with every draw that carries no foul agreeing. */
  function engineLeaves(engineData: typeof plain, s: GameState, kick: Kick): number {
    const resolve = createEngine(engineData);
    const rng = Rng.fromSeed(11);
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const play: PlayResult = resolve(s, { call: kick }, null, teams, rng);
      if (play.kind !== kick || (play.fouls ?? []).length > 0) continue;
      seen.add(valueOfPlay(s, play));
    }
    expect(seen.size).toBe(1);
    return [...seen][0]!;
  }

  const P = plain.special.punts;
  const punts: [string, string, number, number, number, number][] = [
    ["blocked for a safety", "blocked", 0, 0, 4, 3],
    ["blocked, the kickers fall on it", "blocked", 0, 0, 1, 30],
    ["blocked in the end zone, the kickers fall on it", "blocked", 0, 0, 1, 4],
    ["blocked and run in", "blocked", 0, 0, 2, 30],
    ["blocked and run back", "blocked", 0, 5, 0, 30],
    ["blocked on their goal line", "blocked", 0, 0, 0, 9],
    ["a touchback", "touchback", 50, 0, 0, 60],
    ["muffed, the kickers get it", "muffed", 40, 0, 1, 30],
    ["muffed, the receivers keep it", "muffed", 40, 3, 0, 30],
    ["returned for a touchdown", "returnTD", 45, 0, 0, 30],
    ["a fair catch", "fairCatchShort", 38, 0, 0, 30],
    ["a fair catch past the goal line", "fairCatchLong", 50, 0, 0, 55],
    ["downed", "downedLong", 48, 0, 0, 40],
    ["out of bounds past the goal line", "outOfBoundsShort", 39, 0, 0, 65],
    ["returned", "returnedLong", 50, 8, 0, 30],
    ["returned from deep", "returnedLong", 60, 12, 0, 45],
    ["returned past midfield", "returnedShort", 30, 70, 0, 20],
  ];
  it.each(punts)("%s", (_what, cls, gross, ret, flags, spot) => {
    const cells = P.cells.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, one(P.classes, cls)])));
    const pools = P.pools.map((level) => Object.fromEntries(Object.keys(level).map((k) => [k, [gross, ret, flags, 1]])));
    const cut = { ...plain, special: { ...plain.special, punts: { ...P, cells, pools } } };
    const s = scrimmageState(spot, 4, 7);
    expect(kickValue(valueKit({ ...game, engine: cut }, { standouts: false }), toSituation(s, rules), "punt", matchup)).toBe(engineLeaves(cut, s, "punt"));
  });

  it("every class of punt has a row", () => {
    expect(new Set(P.classes).size).toBeGreaterThan(0);
    const same = (c: string) => c.replace(/(Short|Long)$/, "");
    expect(new Set(P.classes.map(same))).toEqual(new Set(punts.map((p) => same(p[1]))));
  });

  const F = plain.special.fieldGoals;
  const tries: [string, "good" | "miss" | "blocked", number, number, number][] = [
    ["good", "good", 0, 0, 70],
    ["a miss from far", "miss", 0, 0, 60],
    ["a miss from close", "miss", 0, 0, 92],
    ["blocked, the kickers fall on it", "blocked", 0, 1, 70],
    ["blocked and run in", "blocked", 0, 2, 70],
    ["blocked and run back", "blocked", 9, 0, 70],
  ];
  it.each(tries)("a field goal: %s", (_what, cls, ret, flags, spot) => {
    const cut = {
      ...plain,
      special: { ...plain.special, fieldGoals: { ...F, makePer10000: F.makePer10000.map(() => (cls === "good" ? 10000 : 0)), blockPer10000: F.blockPer10000.map(() => (cls === "blocked" ? 10000 : 0)), blockedPool: { ...F.blockedPool, tuples: [ret, flags, 1] } } },
    };
    const s = scrimmageState(spot, 4, 5);
    expect(kickValue(valueKit({ ...game, engine: cut }, { standouts: false }), toSituation(s, rules), "fieldGoal", matchup)).toBe(engineLeaves(cut, s, "fieldGoal"));
  });
});

describe("go, punt or kick", () => {
  it("lists what is legal, common enough and in range, and scores it by the formula", () => {
    for (const [spot, toGo, ids] of [[25, 12, ["punt"]], [62, 1, ["go", "punt"]], [68, 5, ["go", "fieldGoal"]], [97, 1, ["go", "fieldGoal"]]] as const) {
      const { decision, coach } = ask(scrimmageState(spot, 4, toGo), "offense")!;
      expect(decision!.options.map((o) => o.id)).toEqual(expect.arrayContaining([...ids]));
      expect(coach.judgedBy).toBe("gameManagement");
      const top = Math.max(...decision!.options.map((o) => o.share));
      for (const o of decision!.options) expect(o.score).toBeCloseTo(0.5 * Math.log(o.share / top) + 8 * o.expectedPoints, 9);
    }
    expect(ask(scrimmageState(25, 4, 12), "offense")!.decision!.options.some((o) => o.id === "fieldGoal")).toBe(false);
    expect(ask(scrimmageState(25, 1, 10), "offense")!.decision).toBeNull();
    expect(ask(scrimmageState(25, 1, 10), "offense")!.coach.judgedBy).toBe("playCalling");
  });

  it("every reason quotes the gap in expected points and the share", () => {
    const { options } = ask(scrimmageState(62, 4, 2), "offense")!.decision!;
    expect(options.length).toBeGreaterThan(1);
    options.forEach((o) => {
      const best = Math.max(...options.filter((x) => x !== o).map((x) => x.expectedPoints));
      const line = renderReason(o.reason, data.reasons);
      expect(line).toContain(`${Math.abs(o.expectedPoints - best).toFixed(2)} expected points ${o.expectedPoints < best ? "less" : "more"} than `);
      expect(line).toMatch(/\d%/);
    });
  });

  it("an aggressive coordinator never ranks going for it lower", () => {
    const rank = (s: GameState, fourthDown: -2 | 0 | 2) => ask(s, "offense", { fourthDown })!.decision!.options.findIndex((o) => o.id === "go");
    for (const spot of [45, 55, 62, 70, 80, 90, 97]) for (const toGo of [1, 2, 3]) {
      const s = scrimmageState(spot, 4, toGo);
      expect(rank(s, 2)).toBeLessThanOrEqual(rank(s, 0));
      expect(rank(s, 0)).toBeLessThanOrEqual(rank(s, -2));
    }
  });
});

describe("nothing to compare", () => {
  it("an option with no rival is confidence 1", () => {
    expect(confidence(5, [], data.config)).toBe(1);
    expect(confidence(5, [1], data.config)).toBe(3);
    const { options } = ask(scrimmageState(25, 4, 12), "offense")!.decision!;
    expect(options.map((o) => [o.id, o.confidence])).toEqual([["punt", 1]]);
  });

  it("a gap that would print as 0.00 is said as about the same", () => {
    expect([0, 0.0049, -0.0049].map(readsAsEven)).toEqual([true, true, true]);
    expect([0.0051, -0.0051, 1].map(readsAsEven)).toEqual([false, false, false]);
    const s = tryState(2, 500, 0);
    const input = { request: { ...tryRequest(s, rules, caller.catalog, "home", null), seq: 1, state: requestState(s), events: [] } as Extract<RecommendInput["request"], { kind: "try" }>, situation: toSituation(s, rules), view: coachView(s, rules, null), teams: { offense: { pool: match.sidelines.players.home }, defense: { pool: match.sidelines.players.away } }, values: kit.values, data, judge: { at: () => 1 }, coach: match.sidelines.staffs.home.offense, fourthDown: 0 as const };
    const plays = ask(s, "try")!.plays;
    const lines = (gap: number) => decide({ ...input, plays, topPlay: kit.values.extraPoint + gap }).options.flatMap((o) => [o.reason, ...o.factors]).map((r) => renderReason(r, data.reasons));
    for (const line of lines(0.004)) expect(line).toMatch(/about the same as (an extra point|going for two)/);
    for (const line of lines(0.2)) expect(line).toMatch(/0\.20 expected points (more|less) than/);
  });
});

describe("a try", () => {
  it("the late chart's choice comes first and says so; elsewhere the formula decides", () => {
    let charted = 0;
    for (const lead of [-18, -15, -14, -11, -10, -5, -4, -2, -1, 0, 1, 2, 4, 5, 6, 7, 10, 12, 14, 15]) for (const [period, clock] of [[2, 500], [4, 700], [4, 200], [4, 60]] as const) {
      const { decision } = ask(tryState(period, clock, lead), "try")!;
      const chart = decision!.options.filter((o) => o.factors.some((f) => f.id === "lateChart"));
      if (chart.length === 0) {
        const top = Math.max(...decision!.options.map((o) => o.share));
        for (const o of decision!.options) expect(o.reason.factor).not.toBe("lateChart");
        expect(decision!.options.every((o) => o.share <= top)).toBe(true);
        continue;
      }
      charted++;
      expect(chart).toEqual([decision!.options[0]]);
      expect(chart[0]!.reason.factor).toBe("lateChart");
      expect(chart[0]!.confidence).toBe(3);
      expect(renderReason(chart[0]!.reason, data.reasons)).toMatch(/^The late-game chart says so, (tied|up \d+|down \d+) with \d+:\d\d left/);
    }
    expect(charted).toBeGreaterThan(5);
  });
});

describe("the clock", () => {
  const first = scrimmageState(60, 1, 10);
  it("kneels when it runs the clock out", () => {
    const a = ask(late(first, 4, 70, 4, { timeouts: { home: 3, away: 0 }, clockRunning: true }), "offense")!;
    expect(a.clock).toMatchObject({ action: "kneel", rule: "kneelOut", path: ["clock", "kneel"] });
    expect(renderReason(a.clock!, data.reasons)).toBe("Up 4 with 1:10 left. Kneeling runs out the clock.");
    expect(a.plays.length).toBeGreaterThan(0);
    expect(ask(late(first, 4, 70, 4, { timeouts: { home: 3, away: 3 }, clockRunning: true }), "offense")!.clock?.action).not.toBe("kneel");
  });
  it("kneels where coaches mostly do with a second-half lead, before slowing down, and quotes the share", () => {
    let seen = 0;
    for (const lead of [-9, 0, 9, 14]) for (const period of [2, 4]) for (const clock of [24, 54, 110]) for (const down of [1, 2, 4]) for (const left of [1, 3]) {
      const s = late(scrimmageState(60, down, 8), period, clock, lead, { clockRunning: true, timeouts: { home: 3, away: left } });
      const got = ask(s, "offense")!.clock;
      const sit = toSituation(s, rules);
      const share = offenseShares(sit, caller, coachMasks(data, true)).leaves.find((l) => l.call === "kneel")!.p;
      const can = binSituation(sit, caller.config.dimensions)["kneelOut"] === "K1";
      if (can) continue;
      expect(got?.rule === "kneelShare").toBe(period >= 3 && lead > 0 && share >= 0.5);
      if (got?.rule !== "kneelShare") continue;
      seen++;
      expect(got).toMatchObject({ action: "kneel", label: "fitted", path: ["clock", "kneel"], share });
      expect(renderReason(got, data.reasons)).toMatch(/^Coaches kneel (\d+|over 99)% of the time here\.$/);
    }
    expect(seen).toBeGreaterThan(0);
    // The two situations the review found: up 9 with 0:24 left, up 14 with 0:54 left.
    for (const [lead, clock] of [[9, 24], [14, 54]] as const) expect(ask(late(scrimmageState(60, 2, 11), 4, clock, lead, { clockRunning: false, timeouts: { home: 3, away: 3 } }), "offense")!.clock).toMatchObject({ action: "kneel", rule: "kneelShare" });
  });

  it("picks up the pace behind and slows down ahead, unless that is on already, and style moves the window", () => {
    const behind = (clock: number) => late(first, 4, clock, -5);
    expect(ask(behind(110), "offense")!.clock).toMatchObject({ action: "hurryUp", label: "designed" });
    expect(ask(behind(110), "offense", { tempoOn: "hurryUp" })!.clock).toBeNull();
    expect(ask(behind(150), "offense")!.clock).toBeNull();
    expect(ask(behind(150), "offense", { tempo: 2 })!.clock?.action).toBe("hurryUp");
    expect(ask(behind(110), "offense", { tempo: -2 })!.clock).toBeNull();
    expect(ask(late(first, 4, 250, 5), "offense")!.clock?.action).toBe("runClock");
    expect(ask(late(first, 4, 250, 5), "offense", { tempo: 2 })!.clock).toBeNull();
  });
  it("never spikes a stopped clock, nor takes a timeout it doesn't have", () => {
    for (const clock of [4, 8, 15, 30, 60, 110]) for (const lead of [-7, -3, 0]) for (const period of [2, 4]) for (const down of [1, 2, 3, 4]) {
      const s = late(scrimmageState(65, down, 6), period, clock, lead);
      expect(ask({ ...s, clockRunning: false }, "offense")!.clock?.action).not.toBe("spike");
      const none = { ...s, clockRunning: true, timeouts: { home: 0, away: 3 } };
      expect(ask(none, "offense")!.clock?.action).not.toBe("timeout");
      expect(ask({ ...none, possession: "away" }, "defense")!.clock?.action).not.toBe("timeout");
      if (down === 4) expect(ask({ ...s, clockRunning: true }, "offense")!.clock?.action).not.toBe("spike");
    }
  });
  it("speaks when the other team lines up only while a timeout is there to take", () => {
    const kickoff: GameState = { ...late(first, 4, 40, -3), phase: "kickoff", possession: "away" };
    const a = ask(kickoff, "continue");
    expect(a).toMatchObject({ plays: [], decision: null });
    expect(a!.coach.role).toBe("defense");
    expect(ask({ ...kickoff, timeouts: { home: 0, away: 3 } }, "continue")).toBeNull();
  });
  it("a high enough share is quoted", () => {
    // The threshold in a copy of the data, so the line can be read where the fitted share is lower.
    const low = { ...data, config: { ...data.config, clock: { ...data.config.clock, timeoutShare: 1e-6, spikeShare: 1e-6 } } };
    const s = late(scrimmageState(65, 2, 6), 2, 25, -3, { clockRunning: true });
    const request = { ...offenseRequest(s, rules, caller.catalog, toSituation(s, rules), "home", "normal", null, 7), seq: 1, state: requestState(s), events: [] } as RecommendInput["request"];
    const got = clockAdvice({ request, situation: toSituation(s, rules), view: coachView(s, rules, null), kick: null, tempo: 0, data: low })!;
    expect(["spike", "timeout"]).toContain(got.action);
    expect(renderReason(got, data.reasons)).toMatch(/\d% of the time here\.$/);
    expect(got.share).toBeGreaterThan(0);
  });
});
