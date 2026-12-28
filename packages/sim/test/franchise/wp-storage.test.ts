// M3 win probability in the franchise (engineer's tests, fix round 2026-12-20): a series that fails to
// build never fails a game (spec WP18), each way a game can end without a series is told apart in the
// read, and the packed stored form (version 2) reads back as exactly the series the builder made.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseState, PackedWinProbability, WpModel } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { completeUserGame, franchiseKit, gameSetup, gameWinProbability, restoreFranchise, simGame, simWeek, userGameSetup, type FranchiseDataWithWp, type UserGame } from "../../src/franchise";
import { playGame, type GameKit } from "../../src/loop/play";
import { Rng } from "../../src/rng";
import { gameFrame, packSeries, unpackPoints, winProbabilitySeries } from "../../src/wp";
import type { WinProbabilityKit } from "../../src/wp";
import { loadWpModel } from "../../../../scripts/game/wp-data";
import { roundTrip, shippedData, value } from "./spec-support";
import { seasonStart } from "./spec-weeks-support";

const data = shippedData();
const model: WpModel = loadWpModel();
const text: WinProbabilityKit["describer"] = () => (ev) => `${ev.play.kind} at ${ev.before.spot}`;
const good: WinProbabilityKit = { model, describer: text };
const throwingText: WinProbabilityKit = {
  model,
  describer: () => () => {
    throw new Error("play text failed");
  },
};
// A feature the evaluator doesn't know: the builder itself throws.
const throwingModel: WinProbabilityKit = { model: { ...model, features: ["noSuchFeature"], coefficients: [1] } as unknown as WpModel, describer: text };
const build = { dataHash: "1".repeat(64), franchiseDataHash: "3".repeat(64), codeHash: "2".repeat(64) };
const withKit = (kit: WinProbabilityKit | null): FranchiseDataWithWp => ({ ...data, winProbability: kit });

let start: FranchiseState;
let kit: GameKit;
let user: UserGame;
let aiGameId: string;

beforeAll(() => {
  start = seasonStart(data, 7301);
  kit = franchiseKit(data);
  user = value(userGameSetup(start, data)) as UserGame;
  aiGameId = (start.season.schedule.find((g) => g.week === 1 && g.id !== user.game.id) as { id: string }).id;
}, 120_000);

describe("a failure building the series never fails a game (WP18)", () => {
  for (const [name, k] of [["the play text throws", throwingText], ["the builder throws", throwingModel]] as const) {
    it(`${name}: simGame keeps the game, marked noSeries, and the read says noSeries`, () => {
      const r = value(simGame(start, withKit(k), kit, aiGameId));
      expect(r.result.wp).toEqual({ version: 2, unavailable: "noSeries" });
      expect(r.state.season.results.some((x) => x.gameId === aiGameId)).toBe(true);
      expect(gameWinProbability(r.state, aiGameId)).toEqual({ unavailable: "noSeries" });
    });

    it(`${name}: completeUserGame keeps the user's game`, () => {
      const record = playGame(user.setup, kit, Rng.fromSeed(user.setup.seed));
      const s = value(completeUserGame(start, withKit(k), record));
      const r = s.season.results.find((x) => x.gameId === user.game.id);
      expect(r?.wp).toEqual({ version: 2, unavailable: "noSeries" });
    });
  }

  it("the builder throws: a whole week is still played, every game marked", () => {
    const run = value(simWeek(start, withKit(throwingModel), kit, { includeUser: true }));
    expect(run.failed).toBeNull();
    expect(run.played.length).toBeGreaterThan(0);
    for (const r of run.played) expect(r.wp).toEqual({ version: 2, unavailable: "noSeries" });
  });

  it("apart from the marker, the state is the one a run without the feature gives", () => {
    const a = value(simGame(start, withKit(throwingModel), kit, aiGameId)).state;
    const b = value(simGame(start, data, kit, aiGameId)).state;
    const strip = (s: FranchiseState): unknown => JSON.parse(JSON.stringify(s), (k, v: unknown) => (k === "wp" ? undefined : v));
    expect(strip(a)).toEqual(strip(b));
  });
});

describe("why a game has no series, told apart (review item 4)", () => {
  it("the worker has no model: the game keeps a noModel marker and the read says noModel", () => {
    const r = value(simGame(start, withKit(null), kit, aiGameId));
    expect(r.result.wp).toEqual({ version: 2, unavailable: "noModel" });
    expect(gameWinProbability(r.state, aiGameId)).toEqual({ unavailable: "noModel" });
  });

  it("no kit at all (a headless run, or a save from before the feature): no field, and the read says notStored", () => {
    const r = value(simGame(start, data, kit, aiGameId));
    expect(Object.hasOwn(r.result, "wp")).toBe(false);
    expect(gameWinProbability(r.state, aiGameId)).toEqual({ unavailable: "notStored" });
  });
});

describe("the packed stored form (version 2)", () => {
  it("reads back as exactly the series built from the game's record, and survives a save round trip", () => {
    const r = value(simGame(start, withKit(good), kit, aiGameId));
    expect(r.result.wp?.version).toBe(2);
    // The same record: the game's setup is a function of the state before it, and the seed.
    const game = start.season.schedule.find((g) => g.id === aiGameId) as { id: string; home: string; away: string };
    const setup = gameSetup(start, data, game);
    const record = playGame(setup, kit, Rng.fromSeed(setup.seed));
    // `text` reads only the play, so the teams it is handed don't matter here.
    const built = winProbabilitySeries(record, model, { neutralSite: false, describe: text({ setup, teams: { home: { name: game.home, nickname: game.home }, away: { name: game.away, nickname: game.away } }, userSide: null }) });
    if (!built.ok) throw new Error(built.error);
    const parsed = parseFranchiseSave(roundTrip(r.state));
    if (!parsed.ok) throw new Error(parsed.message);
    const reply = gameWinProbability(parsed.state, aiGameId);
    if ("unavailable" in reply) throw new Error(reply.unavailable);
    expect(reply.points).toEqual(built.series.points);
    expect(reply.seed).toBe(built.series.seed);
    expect(reply.result).toBe(built.series.result);
    expect(gameWinProbability(r.state, aiGameId)).toEqual(reply);
  });

  it("pack then unpack gives the builder's points, over 400 seeds, overtime games included", () => {
    let overtime = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const setup = { ...user.setup, seed };
      const record = playGame(setup, kit, Rng.fromSeed(seed));
      const built = winProbabilitySeries(record, model, { neutralSite: seed % 7 === 0, describe: text({ setup, teams: { home: { name: "H", nickname: "H" }, away: { name: "A", nickname: "A" } }, userSide: null }) });
      if (!built.ok) throw new Error(built.error);
      const f = gameFrame(record);
      if (f.overtimeSeconds.size > 0) overtime++;
      const packed = packSeries(built.series, f.regulationPeriods, f.periodSeconds);
      if (packed === null) throw new Error(`seed ${seed} did not pack`);
      expect(unpackPoints(packed)).toEqual(built.series.points);
    }
    expect(overtime).toBeGreaterThan(0);
  });

  it("a version 1 stored series (the first M3 build) still reads", () => {
    const r = value(simGame(start, withKit(good), kit, aiGameId));
    const reply = gameWinProbability(r.state, aiGameId);
    if ("unavailable" in reply) throw new Error(reply.unavailable);
    const v1 = {
      ...r.state,
      season: { ...r.state.season, results: r.state.season.results.map((x) => (x.gameId === aiGameId ? { ...x, wp: { version: 1 as const, neutralSite: reply.neutralSite, points: reply.points } } : x)) },
    };
    const parsed = parseFranchiseSave(roundTrip(v1));
    if (!parsed.ok) throw new Error(parsed.message);
    expect(gameWinProbability(parsed.state, aiGameId)).toEqual(reply);
  });
});

describe("a damaged stored series costs only its own chart", () => {
  let state: FranchiseState;
  let packed: PackedWinProbability;

  beforeAll(() => {
    state = value(simWeek(start, withKit(good), kit, { includeUser: true })).state;
    packed = state.season.results.find((r) => r.gameId === aiGameId)?.wp as PackedWinProbability;
  }, 120_000);

  const withWp = (wp: unknown): FranchiseState => roundTrip({ ...state, season: { ...state.season, results: state.season.results.map((r) => (r.gameId === aiGameId ? { ...r, wp } : r)) } } as FranchiseState);
  const damage: readonly (readonly [string, () => unknown])[] = [
    ["a stored version this build doesn't know", () => ({ ...packed, version: 3 })],
    ["not an object", () => "damaged"],
    ["null", () => null],
    ["a missing column", () => ({ ...packed, clock: undefined })],
    ["possession letters that name no team", () => ({ ...packed, possession: "x".repeat(packed.possession.length) })],
    ["version 1 without its points", () => ({ version: 1, neutralSite: false })],
    ["an unknown marker", () => ({ version: 2, unavailable: "lost" })],
    ["one wp too few", () => ({ ...packed, wp: packed.wp.slice(1) })],
    ["one line of text too few", () => ({ ...packed, text: packed.text.slice(1) })],
    ["periods out of order", () => ({ ...packed, period: [0, 2, 40, 1] })],
    ["a score change past the last play", () => ({ ...packed, score: [packed.clock.length, 7, 0] })],
    ["a period the frame doesn't hold", () => ({ ...packed, period: [0, 1e15] })],
    ["a frame whose period count is a word", () => ({ ...packed, frame: [900, "1e15", 600], period: [0, 9e15] })],
    ["a frame with a huge number of periods", () => ({ ...packed, frame: [900, 1e15], period: [0, 1e15 + 1] })],
  ];

  it.each(damage)("%s: the save loads as written, the game reads noSeries, every other game still reads", (_name, wp) => {
    const save = withWp(wp());
    const parsed = parseFranchiseSave(save);
    if (!parsed.ok) throw new Error(parsed.message);
    expect(parsed.state).toBe(save);
    const loaded = value(restoreFranchise(parsed.state, data, build));
    expect(gameWinProbability(loaded.state, aiGameId)).toEqual({ unavailable: "noSeries" });
    for (const r of state.season.results) {
      if (r.gameId === aiGameId) continue;
      expect(loaded.state.season.results.find((x) => x.gameId === r.gameId)).toEqual(r);
      expect("points" in gameWinProbability(loaded.state, r.gameId)).toBe(true);
    }
  });

  it("a period count no loop could walk reads at once: elapsed takes one step for all of regulation", () => {
    const huge = { ...packed, frame: [900, 1e15], period: [0, 1e15] };
    const t = performance.now();
    expect(unpackPoints(huge)).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe("why a series wasn't kept reaches the kit, once a game, with the game's id", () => {
  it("a throw, and a series the worker's check refuses", () => {
    const seen: [string, unknown][] = [];
    const onNoSeries = (id: string, reason: unknown): void => void seen.push([id, reason]);
    const thrown = value(simGame(start, withKit({ ...throwingText, onNoSeries }), kit, aiGameId));
    expect(seen).toEqual([[aiGameId, new Error("play text failed")]]);
    const refused = value(simGame(start, withKit({ ...good, problem: () => "refused", onNoSeries }), kit, aiGameId));
    expect(seen.slice(1)).toEqual([[aiGameId, "refused"]]);
    for (const r of [thrown, refused]) expect(r.result.wp).toEqual({ version: 2, unavailable: "noSeries" });
    value(simGame(start, withKit({ ...good, problem: () => null, onNoSeries }), kit, aiGameId));
    expect(seen).toHaveLength(2);
  });
});
