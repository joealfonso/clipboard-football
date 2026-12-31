// Win probability, M3 acceptance criteria (docs/specs/m3-win-probability.md WP22 to WP27): the series a
// franchise keeps for every final game, its round trip through a save, its independence from rosters,
// its reply for unknown and unplayed games, and the guarantee that the record's own numbers do not move.
//
// A game's expected series is recomputed here from the game's own record (re-played from the state the
// game was played in; the stored digest proves it is the same record), so the stored series is compared
// with the spec's definition and not with itself.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, ScheduledGame, TradeOffer, SeasonResult, WinProbabilitySeries } from "../../../shared/src/franchise";
import { describerFor } from "../../../app/src/engine/wpText";
import {
  completeCurrentUserGame,
  currentUserGame,
  evaluateTrade,
  teamSummary,
  gameSetup,
  gameWinProbability,
  playoffKit,
  proposeTrade,
  recordDigest,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  stateKit,
} from "../../src/franchise";
import { teamName } from "../../src/franchise/games";
import { playGame, type GameRecord, type GameSetup } from "../../src/loop/play";
import { Rng } from "../../src/rng";
import { winProbabilitySeries } from "../../src/wp/series";
import { withoutClockSense } from "../../../../scripts/franchise/data";
import { BUILD_A, load } from "../franchise/spec-save-support";
import { gameData, shippedData, value } from "../franchise/spec-support";
import { seasonStart } from "../franchise/spec-weeks-support";
import { wpKit } from "../../../app/src/engine/wpText";
import { model } from "./wp-support";

vi.setConfig({ testTimeout: 300_000 });

const SEED = 7305;
/** Clock sense off: the season SEED was picked for, in which the user reaches the playoffs. */
const base: FranchiseData = withoutClockSense(shippedData());
const withKit: FranchiseData = { ...base, winProbability: wpKit(gameData(), model) } as FranchiseData;
const describer = describerFor(gameData());

interface Game {
  readonly id: string;
  readonly home: string;
  readonly away: string;
  readonly round?: number;
}

/** The series the spec defines for a record: the contract's series from this game's events, less the fields a result already has. */
/** What the worker read hands the app for a game: the series, or why none (the public read; never the stored shape). */
const read = (state: FranchiseState, id: string): ReturnType<typeof gameWinProbability> => gameWinProbability(state, id);
const hasSeries = (state: FranchiseState, id: string): boolean => "points" in read(state, id);

function expectedFor(state: FranchiseState, game: Game, record: GameRecord, setup: GameSetup, neutralSite: boolean): WinProbabilitySeries {
  const user = state.settings.userTeam;
  const nick = (id: string): string => state.teams.find((t) => t.id === id)?.nickname ?? id;
  const teams = { home: { name: teamName(state, game.home), nickname: nick(game.home) }, away: { name: teamName(state, game.away), nickname: nick(game.away) } };
  const userSide = game.home === user ? "home" : game.away === user ? "away" : null;
  const r = winProbabilitySeries(record, model, { neutralSite, describe: describer({ setup, teams, userSide }) });
  if (!r.ok) throw new Error(r.error);
  return r.series;
}

/** Replays an AI game from the state it was played in; returns the record and checks it is the stored one by its digest. */
function replay(state: FranchiseState, data: FranchiseData, game: ScheduledGame, result: SeasonResult, playoff: boolean): { record: GameRecord; setup: GameSetup } {
  const setup = gameSetup(state, data, game, playoff ? "postseason" : "regularSeason");
  const kit = playoff ? playoffKit(data, stateKit(state, data), game as never) : stateKit(state, data);
  const record = playGame(setup, kit, Rng.fromSeed(setup.seed));
  expect(recordDigest(record), `${game.id}: the replayed record is not the stored one`).toBe(result.digest);
  return { record, setup };
}

/** A trade the AI accepts after games were played, found by offering every give and get pair the way a user could. */
function anyAcceptedOffer(state: FranchiseState, data: FranchiseData): TradeOffer {
  const user = state.settings.userTeam;
  const mine = value(teamSummary(state, data, user));
  for (const t of state.teams) {
    if (t.id === user) continue;
    const theirs = value(teamSummary(state, data, t.id));
    for (const pos of Object.keys(mine.positions) as (keyof typeof mine.positions)[]) {
      for (const give of mine.positions[pos].players.slice(0, 3)) {
        for (const get of theirs.positions[pos].players.slice(-3)) {
          const offer: TradeOffer = { partner: t.id, give: [give.id], get: [get.id] };
          if (evaluateTrade(state, data, offer).answer.code === "accepted") return offer;
        }
      }
    }
  }
  throw new Error("the AI accepted no trade of one player for one at the same position");
}

describe("WP22 every path that makes a game final stores its series, equal to the series of that game's record", () => {
  const start = seasonStart(withKit, SEED);

  it("simGame: one AI game of week 1", () => {
    const game = start.season.schedule.find((g) => g.week === 1 && g.home !== start.settings.userTeam && g.away !== start.settings.userTeam) as ScheduledGame;
    const done = value(simFranchiseGame(start, withKit, game.id));
    expect(hasSeries(done.state, game.id), "no stored series").toBe(true);
    const { record, setup } = replay(start, withKit, game, done.result, false);
    expect(read(done.state, game.id)).toEqual(expectedFor(start, game, record, setup, false));
  });

  it("simWeek: every result of the week, the user's included, has a series; two sampled games equal their record's series", () => {
    const run = value(simFranchiseWeek(start, withKit, { includeUser: true }));
    expect(run.played.length).toBeGreaterThanOrEqual(14);
    expect(run.played.filter((r) => !hasSeries(run.state, r.gameId)).map((r) => r.gameId)).toEqual([]);
    const ai = run.played.filter((r) => r.playedBy === "sim").slice(0, 2);
    for (const r of ai) {
      const game = start.season.schedule.find((g) => g.id === r.gameId) as ScheduledGame;
      const { record, setup } = replay(start, withKit, game, r, false);
      expect(read(run.state, r.gameId)).toEqual(expectedFor(start, game, record, setup, false));
    }
  });

  it("simTo, then the whole regular season: all 272 results have a series and none is neutral", () => {
    const run = value(simFranchiseTo(start, withKit, 4));
    expect(run.played.length).toBeGreaterThan(30);
    expect(run.played.every((r) => hasSeries(run.state, r.gameId))).toBe(true);
    const done = value(simFranchiseTo(start, withKit, withKit.schedule.weeks + 1)).state;
    expect(done.phase).toBe("playoffs");
    expect(done.season.results).toHaveLength(272);
    expect(done.season.results.filter((r) => !hasSeries(done, r.gameId))).toEqual([]);
    expect(done.season.results.some((r) => (read(done, r.gameId) as WinProbabilitySeries).neutralSite)).toBe(false);
  });

  it("the user's game: completeCurrentUserGame stores the series of the record handed in, with the user's side for the text", () => {
    const w1 = value(simFranchiseWeek(start, withKit, { includeUser: false })).state;
    const cur = value(currentUserGame(w1, withKit));
    expect(cur).not.toBeNull();
    const g = cur as NonNullable<typeof cur>;
    const record = playGame(g.setup, g.kit, Rng.fromSeed(g.setup.seed));
    const after = value(completeCurrentUserGame(w1, withKit, record));
    const result = after.season.results.find((r) => r.gameId === g.gameId) as SeasonResult;
    expect(result.playedBy).toBe("user");
    const game = w1.season.schedule.find((x) => x.id === g.gameId) as ScheduledGame;
    expect(read(after, g.gameId)).toEqual(expectedFor(w1, game, record, g.setup, false));
    expect(result.digest).toBe(recordDigest(record));
  });

  it("playoffs: every round's games have a series, only the title game is neutral, and the user's playoff game stores one too", () => {
    const regular = value(simFranchiseTo(start, withKit, withKit.schedule.weeks + 1)).state;
    // Round 1: play the user's game by hand when he has one, the rest through the sim.
    let s = regular;
    const cur = value(currentUserGame(s, withKit));
    let userGameId: string | null = null;
    expect(cur, 'the user is out of the playoffs, so the user playoff path is not exercised').not.toBeNull();
    if (cur !== null) {
      const record = playGame(cur.setup, cur.kit, Rng.fromSeed(cur.setup.seed));
      s = value(completeCurrentUserGame(s, withKit, record));
      userGameId = cur.gameId;
      expect(hasSeries(s, cur.gameId), "the user's playoff game has no series").toBe(true);
      const pg = regular.season.playoffs.games.find((x) => x.id === cur.gameId) as unknown as ScheduledGame;
      expect(read(s, cur.gameId)).toEqual(expectedFor(regular, pg, record, cur.setup, false));
    }
    const done = value(simFranchiseTo(s, withKit, withKit.schedule.weeks + 5)).state;
    const results = done.season.playoffs.results;
    expect(results.length).toBeGreaterThanOrEqual(13);
    expect(results.filter((r) => !hasSeries(done, r.gameId))).toEqual([]);
    const title = done.season.playoffs.games.reduce((a, b) => (b.round > a.round ? b : a));
    for (const r of results) expect((read(done, r.gameId) as WinProbabilitySeries).neutralSite, r.gameId).toBe(r.gameId === title.id);
    // An AI playoff game equals the series of its own record, replayed from the state before its round.
    const sample = regular.season.playoffs.games.find((g) => g.id !== userGameId && g.home !== undefined) as (typeof regular.season.playoffs.games)[number];
    const result = results.find((r) => r.gameId === sample.id) as SeasonResult;
    const { record, setup } = replay(regular, withKit, sample as unknown as ScheduledGame, result, true);
    expect(read(done, result.gameId)).toEqual(expectedFor(regular, sample as unknown as Game, record, setup, false));
  });
});

describe("WP18 on the user's playoff path, and the packed storage over a whole season", () => {
  const throwingKit: FranchiseData = {
    ...base,
    winProbability: {
      model,
      describer: () => () => {
        throw new Error("play text failed");
      },
    },
  } as FranchiseData;

  it("completeUserPlayoffGame with a builder that throws still completes the game, and the read says noSeries", () => {
    const regular = value(simFranchiseTo(seasonStart(throwingKit, SEED), throwingKit, throwingKit.schedule.weeks + 1)).state;
    expect(regular.phase).toBe("playoffs");
    const cur = value(currentUserGame(regular, throwingKit));
    expect(cur, "the user is out of the playoffs, so the user playoff path is not exercised").not.toBeNull();
    const g = cur as NonNullable<typeof cur>;
    const record = playGame(g.setup, g.kit, Rng.fromSeed(g.setup.seed));
    const after = value(completeCurrentUserGame(regular, throwingKit, record));
    const result = after.season.playoffs.results.find((r) => r.gameId === g.gameId) as SeasonResult;
    expect(result, "the user's playoff game was not completed").toBeDefined();
    expect(result.digest).toBe(recordDigest(record));
    expect(result.score).toEqual({ home: record.final.score.home, away: record.final.score.away });
    expect(read(after, g.gameId)).toEqual({ unavailable: "noSeries" });
    // The state is the one a run without the feature gives, apart from the marker.
    const bare = value(completeCurrentUserGame(value(simFranchiseTo(seasonStart(base, SEED), base, base.schedule.weeks + 1)).state, base, record));
    const bareResult = bare.season.playoffs.results.find((r) => r.gameId === g.gameId) as SeasonResult;
    const { wp: _a, ...rest } = result as SeasonResult & { wp?: unknown };
    const { wp: _b, ...bareRest } = bareResult as SeasonResult & { wp?: unknown };
    void _a;
    void _b;
    expect(rest).toEqual(bareRest);
  });

  it("every one of the 272 regular season games reads back as exactly the series recomputed from its own record", () => {
    let s = seasonStart(withKit, SEED);
    const order = [...s.season.schedule].sort((a, b) => a.week - b.week);
    let checked = 0;
    for (const game of order) {
      const before = s;
      const done = value(simFranchiseGame(before, withKit, game.id));
      s = done.state;
      const { record, setup } = replay(before, withKit, game, done.result, false);
      expect(read(s, game.id), game.id).toEqual(expectedFor(before, game, record, setup, false));
      checked++;
    }
    expect(checked).toBe(272);
  });
});

describe("WP26 the record's own numbers do not move", () => {
  const start = seasonStart(withKit, SEED);
  it("with and without the series, every result is identical except for the wp field; digests and scores match", () => {
    const a = value(simFranchiseTo(start, withKit, 3));
    const bare = seasonStart(base, SEED);
    const b = value(simFranchiseTo(bare, base, 3));
    expect(a.played.length).toBe(b.played.length);
    for (const [i, r] of a.played.entries()) {
      // Every field a result had before the feature is identical; whatever the series adds is not compared.
      const plain = b.played[i] as SeasonResult;
      for (const k of Object.keys(plain) as (keyof SeasonResult)[]) expect(r[k], `${r.gameId} ${k}`).toEqual(plain[k]);
      expect(hasSeries(a.state, r.gameId)).toBe(true);
      expect(hasSeries(b.state, r.gameId)).toBe(false);
    }
  });
  it("a franchise with no kit keeps no series, plays on, and answers notStored", () => {
    const bare = seasonStart(base, SEED);
    const run = value(simFranchiseWeek(bare, base, { includeUser: true }));
    expect(run.played.length).toBeGreaterThan(10);
    const id = (run.played[0] as SeasonResult).gameId;
    expect(gameWinProbability(run.state, id)).toEqual({ unavailable: "notStored" });
  });
});

describe("WP23 round trip", () => {
  const played = value(simFranchiseTo(seasonStart(withKit, SEED), withKit, 3)).state;
  const id = (played.season.results[0] as SeasonResult).gameId;

  it("save, load, read gives the same series byte for byte", () => {
    const before = gameWinProbability(played, id);
    expect("points" in before).toBe(true);
    const loaded = load(played, withKit, BUILD_A);
    const after = gameWinProbability(loaded.state, id);
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    const via = JSON.parse(JSON.stringify(played)) as FranchiseState;
    expect(JSON.stringify(gameWinProbability(via, id))).toBe(JSON.stringify(before));
  });

  it("a save from before the feature (a franchise played with no series) loads without error and reads notStored; nothing is computed", () => {
    const old = value(simFranchiseTo(seasonStart(base, SEED), base, 3)).state;
    const oldId = (old.season.results[0] as SeasonResult).gameId;
    const loaded = load(JSON.parse(JSON.stringify(old)) as FranchiseState, withKit, BUILD_A);
    expect(gameWinProbability(loaded.state, oldId)).toEqual({ unavailable: "notStored" });
  });
});

describe("WP24 re-simming is not used", () => {
  it("after a trade changes both rosters the stored series reads the same, and a state with the rosters emptied reads the same", () => {
    // The trade window is open between weeks, so the whole week is played first.
    const week1 = value(simFranchiseWeek(seasonStart(withKit, SEED), withKit, { includeUser: true })).state;
    const offer = anyAcceptedOffer(week1, withKit);
    const state = week1;
    const id = (state.season.results[0] as SeasonResult).gameId;
    const before = JSON.stringify(gameWinProbability(state, id));
    const traded = proposeTrade(state, withKit, offer);
    expect(traded.trade, "the offer was not accepted").not.toBeNull();
    expect(JSON.stringify(traded.state.rosters)).not.toBe(JSON.stringify(state.rosters));
    expect(JSON.stringify(gameWinProbability(traded.state, id))).toBe(before);
    const empty = { ...state, rosters: Object.fromEntries(Object.keys(state.rosters).map((k) => [k, []])) } as FranchiseState;
    expect(JSON.stringify(gameWinProbability(empty, id))).toBe(before);
    // The stored digest is a check on a re-sim, which is not run: a result whose digest is wrong still reads.
    const wrongDigest = { ...state, season: { ...state.season, results: state.season.results.map((r) => ({ ...r, digest: "0".repeat(16) })) } } as FranchiseState;
    expect(JSON.stringify(gameWinProbability(wrongDigest, id))).toBe(before);
  });
});

describe("WP27 the worker read for an unknown or unplayed game", () => {
  const week1 = value(simFranchiseWeek(seasonStart(withKit, SEED), withKit, { includeUser: false })).state;
  it("an unknown id is unknownGame, a scheduled unplayed game is notPlayed, and neither changes the state", () => {
    const json = JSON.stringify(week1);
    const unplayed = week1.season.schedule.find((g) => g.week === 2) as ScheduledGame;
    expect(gameWinProbability(week1, "no-such-game")).toEqual({ unavailable: "unknownGame" });
    expect(gameWinProbability(week1, "")).toEqual({ unavailable: "unknownGame" });
    expect(gameWinProbability(week1, unplayed.id)).toEqual({ unavailable: "notPlayed" });
    expect(JSON.stringify(week1)).toBe(json);
  });
  it("a played game answers with the series, whose seed, teams and result come from the stored result", () => {
    const r = week1.season.results[0] as SeasonResult;
    const reply = gameWinProbability(week1, r.gameId) as WinProbabilitySeries;
    expect(reply.seed).toBe(r.seed);
    expect(reply.teams).toEqual({ home: teamName(week1, r.home), away: teamName(week1, r.away) });
    expect(reply.result).toBe(r.score.home > r.score.away ? "home" : r.score.home < r.score.away ? "away" : "tie");
    expect(reply.points.at(-1)?.score).toEqual(r.score);
    expect(reply.points.at(-1)?.wp).toBe(reply.result === "home" ? 1000 : reply.result === "away" ? 0 : 500);
  });
});

describe("WP25 size (measured, not gated: the budget is Joseph's and still open)", () => {
  it("reports bytes per stored series and per season; they are recorded for the PR, and the series is not empty", () => {
    const run2 = value(simFranchiseTo(seasonStart(withKit, SEED), withKit, 3));
    const sizes = run2.played.map((r) => JSON.stringify((read(run2.state, r.gameId) as WinProbabilitySeries).points).length).sort((a, b) => a - b);
    expect(sizes.length).toBeGreaterThan(30);
    expect(sizes[0] as number).toBeGreaterThan(5000);
    const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    console.log(`WP25 bytes per stored series: mean ${Math.round(mean)}, p95 ${sizes[Math.floor(sizes.length * 0.95)]}; a 272-game regular season is about ${Math.round((mean * 272) / 1e6 * 10) / 10} MB`);
  });
});
