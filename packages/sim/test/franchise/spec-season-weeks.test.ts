// M4 milestone E, season weeks (docs/specs/m4-franchise-core.md, "Playing the season (E)" and
// criteria E1 to E9). Written by the test-writer from the spec. The long runs (whole seasons, E8, the
// speed record, the user's bye week) are in test/franchise/spec-season-weeks.heavy.test.ts.
//
// The engine's playGame and prepareGame are wrapped by a module mock that passes every call through
// unchanged, records what it was given and what it returned, and can throw for one chosen seed
// (E9's error in one game). Nothing under packages/sim/src is touched.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, SeasonResult } from "../../../shared/src/franchise";
import type { OnField } from "../../../shared/src/play";
import {
  completeUserGame,
  createFranchise,
  franchiseKit,
  gameSeed,
  openWeek,
  simGame,
  simTo,
  simWeek,
  standings,
  teamPool,
  userGameSetup,
} from "../../src/franchise";
import type { SimProgress, SimRun, UserGame } from "../../src/franchise";
import { boxScore } from "../../src/loop/box";
import { averageCoachFor } from "../../src/loop/league";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import { playGame } from "../../src/loop/play";
import { answerSession, replaySession, sessionRecord, startSession } from "../../src/loop/session";
import type { Session } from "../../src/loop/session";
import { Rng } from "../../src/rng";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { deepFreeze, errorCode, POSITIONS, prng, roundTrip, shippedData, specOverall, value } from "./spec-support";
import type { Position } from "./spec-support";
import { E_SEED, independentTouchdowns, resultsById, seasonProblems, seasonStart, specDepthOrder, specOpenWeek, topAt, userGameIn } from "./spec-weeks-support";

interface Call {
  readonly setup: GameSetup;
  readonly kit: GameKit;
  readonly record: GameRecord;
}

const spy = vi.hoisted(() => ({ calls: [] as Call[], failSeed: null as number | null, prepares: 0 }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      if (spy.failSeed !== null && setup.seed === spy.failSeed) throw new Error("injected failure (E9)");
      const record = actual.playGame(setup, kit, rng);
      spy.calls.push({ setup, kit, record });
      return record;
    },
    prepareGame: (...args: Parameters<typeof actual.prepareGame>): GameKit => {
      spy.prepares++;
      return actual.prepareGame(...args);
    },
  };
});

vi.setConfig({ testTimeout: 180_000 });

const data: FranchiseData = shippedData();
let kit: GameKit;
let start: FranchiseState;
/** Week 1 played in schedule order with the user's game simmed too: the reference run. */
let week1: SimRun;
let week1Calls: Call[];
let userWeek1: UserGame;

const regularGames = (s: FranchiseState, week: number): string[] => s.season.schedule.filter((g) => g.week === week).map((g) => g.id);

function simAll(s: FranchiseState, ids: readonly string[], k: GameKit = kit): FranchiseState {
  let cur = s;
  for (const id of ids) cur = value(simGame(cur, data, k, id)).state;
  return cur;
}

beforeAll(() => {
  kit = franchiseKit(data);
  start = deepFreeze(seasonStart(data, E_SEED));
  userWeek1 = value(userGameSetup(start, data)) as UserGame;
  spy.calls = [];
  week1 = value(simWeek(start, data, kit, { includeUser: true }));
  week1Calls = [...spy.calls];
});

beforeEach(() => {
  spy.calls = [];
  spy.failSeed = null;
  spy.prepares = 0;
});

describe("the fixture", () => {
  it("a drafted franchise opens in the regular season at week 1 with the user's game scheduled", () => {
    expect(start.phase).toBe("regularSeason");
    expect(start.season.results).toEqual([]);
    expect(openWeek(start)).toBe(1);
    expect(specOpenWeek(start)).toBe(1);
    expect(userWeek1).not.toBeNull();
    expect(userWeek1.game.id).toBe(userGameIn(start, 1));
    expect(week1.played).toHaveLength(regularGames(start, 1).length);
    expect(week1.stopped).toBe(false);
    expect(week1.failed).toBeNull();
    expect(seasonProblems(week1.state)).toEqual([]);
    expect(openWeek(week1.state)).toBe(2);
  });
});

// ---------------------------------------------------------------- E1

describe("E1: game seeds and order independence", () => {
  it("a game's seed is a function of franchise seed, season and game id only", () => {
    const ids = start.season.schedule.map((g) => g.id);
    const seeds = ids.map((id) => gameSeed(start.seed, start.season.index, id));
    expect(new Set(seeds).size).toBe(ids.length);
    for (const s of seeds) expect(Number.isSafeInteger(s) && s >= 0).toBe(true);
    const id = ids[0] as string;
    expect(gameSeed(start.seed, 0, id)).toBe(gameSeed(start.seed, 0, id));
    expect(gameSeed(start.seed + 1, 0, id)).not.toBe(gameSeed(start.seed, 0, id));
    expect(gameSeed(start.seed, 1, id)).not.toBe(gameSeed(start.seed, 0, id));
  });

  it("every stored result carries its game's seed, and the setup's seed is the same before and after other games", () => {
    for (const r of week1.state.season.results) expect(r.seed).toBe(gameSeed(start.seed, start.season.index, r.gameId));
    for (const c of week1Calls) expect(c.record.seed).toBe(c.setup.seed);
    // The user's setup before any game is played and after the other fourteen or fifteen: same seed, same setup.
    const others = value(simWeek(start, data, kit));
    const after = value(userGameSetup(others.state, data)) as UserGame;
    expect(after.setup.seed).toBe(userWeek1.setup.seed);
    expect(after.setup).toEqual(userWeek1.setup);
    // Through a JSON round trip, and with another team as the user's: the seeds do not move.
    const other = value(createFranchise(data, { seed: E_SEED, userTeam: "T17", draftSlot: "random" }));
    expect(other.seed).toBe(start.seed);
    expect(value(userGameSetup(roundTrip(others.state), data))).toEqual(after);
  });

  it("schedule order, reverse order, the user's game first, the user's game last and a shuffled order give identical states", () => {
    const ids = regularGames(start, 1);
    const user = userWeek1.game.id;
    const reference = week1.state;

    expect(simAll(start, [...ids].reverse())).toEqual(reference);

    const first = value(simGame(start, data, kit, user)).state;
    expect(value(simWeek(first, data, kit)).state).toEqual(reference);

    const othersFirst = value(simWeek(start, data, kit)).state;
    expect(openWeek(othersFirst)).toBe(1);
    expect(value(simGame(othersFirst, data, kit, user)).state).toEqual(reference);

    const rand = prng(E_SEED);
    const shuffled = [...ids];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j] as string, shuffled[i] as string];
    }
    expect(simAll(start, shuffled)).toEqual(reference);
    // Results are kept in schedule order whatever order they were played in.
    expect(reference.season.results.map((r) => r.gameId)).toEqual(ids);
  });

  it("the user's game handed in through completeUserGame first or last gives the same week", () => {
    const record = playGame(userWeek1.setup, kit, Rng.fromSeed(userWeek1.setup.seed));
    const firstThenWeek = value(simWeek(value(completeUserGame(start, data, record)), data, kit)).state;
    const weekThenUser = value(completeUserGame(value(simWeek(start, data, kit)).state, data, record));
    expect(weekThenUser).toEqual(firstThenWeek);
    // And it differs from the all-sim week only in who played it.
    const relabel = (s: FranchiseState): SeasonResult[] => s.season.results.map((r) => ({ ...r, playedBy: "sim" }));
    expect(relabel(firstThenWeek)).toEqual(week1.state.season.results);
    expect(resultsById(firstThenWeek).get(userWeek1.game.id)?.playedBy).toBe("user");
  });
});

// ---------------------------------------------------------------- E2

describe("E2: every game goes through the engine, and every stored number is read from a record", () => {
  it("one playGame call per simmed game, each with the kit passed in", () => {
    expect(week1Calls).toHaveLength(week1.played.length);
    for (const c of week1Calls) expect(c.kit).toBe(kit);
    expect(new Set(week1Calls.map((c) => c.setup.seed)).size).toBe(week1Calls.length);
  });

  it("score, touchdowns, overtime, both boxes and the digest of each stored game come from its record", () => {
    const bySeed = new Map(week1Calls.map((c) => [c.record.seed, c.record]));
    const rules = data.game.engine.rules;
    for (const r of week1.state.season.results) {
      const record = bySeed.get(r.seed);
      expect(record, r.gameId).toBeDefined();
      if (record === undefined) continue;
      expect(record.final.phase).toBe("final");
      expect(r.score).toEqual({ home: record.final.score.home, away: record.final.score.away });
      expect(r.touchdowns, r.gameId).toEqual(independentTouchdowns(record, rules.scoring.touchdown));
      const box = boxScore(record, rules);
      expect(r.overtime).toBe(box.overtime);
      expect(r.box.home).toEqual(box.home);
      expect(r.box.away).toEqual(box.away);
      expect(r.digest).toMatch(/^[0-9a-f]{16}$/);
      expect(r.playedBy).toBe("sim");
    }
    expect(new Set(week1.state.season.results.map((r) => r.digest)).size).toBe(week1.played.length);
  });

  it("a spy on the kit's resolvePlay sees every game played, and wrapping it changes nothing", () => {
    let calls = 0;
    const spied: GameKit = { ...kit, resolve: ((...args: Parameters<GameKit["resolve"]>) => {
      calls++;
      return kit.resolve(...args);
    }) as GameKit["resolve"] };
    const perGame: number[] = [];
    let before = 0;
    const run = value(simWeek(start, data, spied, { includeUser: true, onGame: () => {
      perGame.push(calls - before);
      before = calls;
    } }));
    expect(perGame).toHaveLength(run.played.length);
    for (const n of perGame) expect(n).toBeGreaterThan(50);
    expect(run.state).toEqual(week1.state);
  });

  it("no kit is built inside the season functions (the caller's kit is the only one)", () => {
    const s = value(simWeek(start, data, kit)).state;
    value(simGame(s, data, kit, userWeek1.game.id));
    value(userGameSetup(s, data));
    value(simTo(start, data, kit, 1));
    expect(spy.prepares).toBe(0);
  });

  it("completeUserGame plays nothing: it stores what the handed-in record says", () => {
    const record = playGame(userWeek1.setup, kit, Rng.fromSeed(userWeek1.setup.seed));
    spy.calls = [];
    const s = value(completeUserGame(start, data, record));
    expect(spy.calls).toHaveLength(0);
    const r = resultsById(s).get(userWeek1.game.id) as SeasonResult;
    expect(r.score).toEqual(record.final.score);
    expect(r.playedBy).toBe("user");
  });
});

// ---------------------------------------------------------------- E3

describe("E3: the pools handed to the engine", () => {
  it("each team's pool is its roster in depth order (POSITIONS, overall descending, ties by id) with its numbers", () => {
    const s = week1.state;
    for (const t of s.teams) {
      const pool = teamPool(s, data, t.id);
      const expected = specDepthOrder(s, data, t.id);
      expect(pool.players.map((p) => p.id), t.id).toEqual(expected.map((p) => p.id));
      expect(pool.players).toHaveLength(data.roster.rosterSize);
      for (const [i, p] of pool.players.entries()) {
        const e = expected[i];
        if (e === undefined) continue;
        expect(p.position).toBe(e.position);
        expect(p.name).toBe(e.name);
        expect(p.ratings).toEqual(e.ratings);
        expect(p.skills).toEqual(e.skills);
        expect(p.number).toBe(s.numbers[p.id]);
      }
      expect(new Set(pool.players.map((p) => p.number)).size).toBe(pool.players.length);
    }
  });

  it("the setups the engine was given carry those pools and the average coach for both teams", () => {
    const coach = averageCoachFor(data.game);
    for (const c of week1Calls) {
      const game = start.season.schedule.find((g) => gameSeed(start.seed, start.season.index, g.id) === c.setup.seed);
      expect(game).toBeDefined();
      if (game === undefined) continue;
      expect(c.setup.gameType).toBe("regularSeason");
      expect(c.setup.home.pool.players.map((p) => p.id)).toEqual(specDepthOrder(start, data, game.home).map((p) => p.id));
      expect(c.setup.away.pool.players.map((p) => p.id)).toEqual(specDepthOrder(start, data, game.away).map((p) => p.id));
      // Policies hold functions: compare the shape, and that all 32 teams get one and the same average coach.
      expect(Object.keys(c.setup.home.coach).sort()).toEqual(Object.keys(coach).sort());
      expect(c.setup.home.coach).toBe(c.setup.away.coach);
      expect(c.setup.home.coach).toBe(week1Calls[0]?.setup.home.coach);
    }
  });

  it("on every play, the players on the field at each position are that team's best by overall", () => {
    const problems: string[] = [];
    let checked = 0;
    for (const c of week1Calls) {
      const game = start.season.schedule.find((g) => gameSeed(start.seed, start.season.index, g.id) === c.setup.seed);
      if (game === undefined) continue;
      const teamOf = new Map<string, string>();
      for (const p of c.setup.home.pool.players) teamOf.set(p.id, game.home);
      for (const p of c.setup.away.pool.players) teamOf.set(p.id, game.away);
      for (const e of c.record.events) {
        if (e.t !== "play") continue;
        const field = e.play.detail?.["onField"] as OnField | undefined;
        if (field === undefined) continue;
        for (const side of [field.offense, field.defense]) {
          for (const pos of POSITIONS as readonly Position[]) {
            const ids = side[pos] ?? [];
            if (ids.length === 0) continue;
            const team = teamOf.get(ids[0] as string);
            if (team === undefined) {
              problems.push(`${game.id}: ${ids[0]} on no roster`);
              continue;
            }
            checked++;
            const top = topAt(start, data, team, pos, ids.length);
            if ([...ids].sort().join() !== [...top].sort().join()) problems.push(`${game.id} ${e.play.kind} ${team} ${pos}: [${ids.join(",")}] not the top ${ids.length} [${top.join(",")}]`);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it("the spec's overall is the one the order uses (sanity: the first player at each position is the best)", () => {
    const pool = teamPool(start, data, "T00");
    for (const pos of POSITIONS) {
      const at = pool.players.filter((p) => p.position === pos);
      const ovr = at.map((p) => specOverall(p, data.overallWeights));
      expect(ovr, pos).toEqual([...ovr].sort((a, b) => b - a));
    }
  });
});

// ---------------------------------------------------------------- E4

describe("E4: completeUserGame rejects a record that does not finish the user's scheduled game", () => {
  let good: GameRecord;
  beforeAll(() => {
    good = playGame(userWeek1.setup, kit, Rng.fromSeed(userWeek1.setup.seed));
  });

  function rejects(record: GameRecord, code: string, reason?: string, state: FranchiseState = start): void {
    const before = JSON.stringify(state);
    const r = completeUserGame(state, data, record);
    expect(r.ok).toBe(false);
    expect(errorCode(r)).toBe(code);
    if (reason !== undefined && !r.ok) expect((r.error as { reason?: string }).reason).toBe(reason);
    expect(JSON.stringify(state)).toBe(before);
  }

  it("accepts the right final record (the control)", () => {
    const s = value(completeUserGame(start, data, good));
    expect(s.season.results).toHaveLength(1);
    expect(s.season.results[0]?.gameId).toBe(userWeek1.game.id);
  });

  it("a record that is not final", () => {
    let session = startSession(userWeek1.setup, kit, userWeek1.side);
    const bot = scriptedBot(3);
    for (let i = 0; i < 40 && session.request !== null; i++) {
      const req = session.request;
      const a = answerSession(session, userWeek1.setup, kit, { seq: req.seq, path: bot(req) });
      if (!a.ok) throw new Error(a.error.message);
      session = a.session;
    }
    const partial = sessionRecord(session, userWeek1.setup, kit);
    expect(partial.final.phase).not.toBe("final");
    rejects(partial, "badRecord", "notFinal");
  });

  it("a wrong seed", () => {
    const other = { ...userWeek1.setup, seed: userWeek1.setup.seed + 1 };
    rejects(playGame(other, kit, Rng.fromSeed(other.seed)), "badRecord", "wrongSeed");
  });

  it("wrong teams (home and away swapped, same seed)", () => {
    const swapped: GameSetup = { ...userWeek1.setup, home: userWeek1.setup.away, away: userWeek1.setup.home };
    rejects(playGame(swapped, kit, Rng.fromSeed(swapped.seed)), "badRecord", "wrongTeams");
  });

  it("wrong teams (another week-1 game's record)", () => {
    const otherCall = week1Calls.find((c) => c.setup.seed !== userWeek1.setup.seed) as Call;
    rejects(otherCall.record, "badRecord");
  });

  it("a wrong game type", () => {
    const post: GameSetup = { ...userWeek1.setup, gameType: "postseason" };
    rejects(playGame(post, kit, Rng.fromSeed(post.seed)), "badRecord", "wrongGameType");
  });

  it("a game already final: handed in twice, or after it was simmed", () => {
    const once = deepFreeze(value(completeUserGame(start, data, good)));
    rejects(good, "gameFinal", undefined, once);
    const simmed = deepFreeze(value(simGame(start, data, kit, userWeek1.game.id)).state);
    rejects(good, "gameFinal", undefined, simmed);
  });

  it("outside the regular season: a typed error, no change", () => {
    const draft = deepFreeze(value(createFranchise(data, { seed: E_SEED, userTeam: "T00", draftSlot: "random" })));
    rejects(good, "notRegularSeason", undefined, draft);
  });
});

// ---------------------------------------------------------------- E5

describe("E5: the user's game through the session, and the same game headless", () => {
  let played: { session: Session };
  let viaSession: FranchiseState;
  beforeAll(() => {
    played = playSession(userWeek1.setup, kit, userWeek1.side, scriptedBot(E_SEED));
    viaSession = value(completeUserGame(start, data, sessionRecord(played.session, userWeek1.setup, kit)));
  });

  it("a scripted seat plays it to the end and completeUserGame accepts it: a valid state", () => {
    expect(played.session.request).toBeNull();
    expect(played.session.inputs.length).toBeGreaterThan(20);
    expect(seasonProblems(viaSession)).toEqual([]);
    const r = resultsById(viaSession).get(userWeek1.game.id) as SeasonResult;
    expect(r.playedBy).toBe("user");
    expect(r.seed).toBe(userWeek1.setup.seed);
    const record = sessionRecord(played.session, userWeek1.setup, kit);
    expect(r.score).toEqual(record.final.score);
    expect(r.touchdowns).toEqual(independentTouchdowns(record, data.game.engine.rules.scoring.touchdown));
    expect(value(standings(viaSession, data)).gamesCounted).toBe(1);
    // The week stays open for the others; finishing it opens week 2.
    expect(openWeek(viaSession)).toBe(1);
    // Spec silent on what userGameSetup says once his game is final and the week is open: no game to play (null or gameFinal).
    const again = userGameSetup(viaSession, data);
    expect(again.ok ? again.value : again.error.code).toSatisfy((x: unknown) => x === null || x === "gameFinal");
    const done = value(simWeek(viaSession, data, kit)).state;
    expect(seasonProblems(done)).toEqual([]);
    expect(openWeek(done)).toBe(2);
    expect(done.season.results).toHaveLength(regularGames(start, 1).length);
  });

  it("the same game simmed headless also leaves a valid state", () => {
    const s = value(simGame(start, data, kit, userWeek1.game.id)).state;
    expect(seasonProblems(s)).toEqual([]);
    expect(resultsById(s).get(userWeek1.game.id)?.playedBy).toBe("sim");
    expect(value(standings(s, data)).gamesCounted).toBe(1);
  });

  it("replaying the answer log, after a JSON round trip of the state and the log, gives the same stored result", () => {
    const log = roundTrip(played.session.inputs);
    const setup = (value(userGameSetup(roundTrip(start), data)) as UserGame).setup;
    const replayed = replaySession(setup, kit, userWeek1.side, log);
    expect(replayed.request).toBeNull();
    const again = value(completeUserGame(start, data, sessionRecord(replayed, setup, kit)));
    expect(again).toEqual(viaSession);
  });
});

// ---------------------------------------------------------------- E6

describe("E6: one kit for all 32 teams", () => {
  it("with standouts and close calls on, every game of the week is played with that kit, the user's included", () => {
    const on = franchiseKit(data, { standouts: true, closeCalls: true });
    spy.calls = [];
    const run = value(simWeek(start, data, on, { includeUser: true }));
    expect(spy.calls).toHaveLength(run.played.length);
    for (const c of spy.calls) expect(c.kit).toBe(on);
    // The settings took effect league-wide: standouts appear, and the off run (week1) has none.
    const standoutsOn = spy.calls.reduce((n, c) => n + c.record.events.filter((e) => e.t === "play" && e.standout !== undefined).length, 0);
    const standoutsOff = week1Calls.reduce((n, c) => n + c.record.events.filter((e) => e.t === "play" && e.standout !== undefined).length, 0);
    expect(standoutsOff).toBe(0);
    expect(standoutsOn).toBeGreaterThan(0);
    // The user's game played with the same kit through the session lands in the same state as simGame.
    const user = value(userGameSetup(start, data)) as UserGame;
    const record = playGame(user.setup, on, Rng.fromSeed(user.setup.seed));
    const viaUser = (value(completeUserGame(start, data, record)).season.results[0] as SeasonResult);
    const viaSim = (value(simGame(start, data, on, user.game.id)).result);
    expect({ ...viaUser, playedBy: "sim" }).toEqual(viaSim);
  });
});

// ---------------------------------------------------------------- E7

describe("E7: progress after each game, and a stop between games", () => {
  it("simWeek's callback fires once per finished game, after it is committed", () => {
    const seen: SimProgress[] = [];
    const run = value(simWeek(start, data, kit, { includeUser: true, onGame: (p) => seen.push(p) }));
    expect(seen).toHaveLength(run.played.length);
    seen.forEach((p, i) => {
      expect(p.played).toBe(i + 1);
      expect(p.total).toBe(run.played.length);
      expect(p.result).toEqual(run.played[i]);
      expect(p.state.season.results).toHaveLength(i + 1);
      expect(p.state.season.results.some((r) => r.gameId === p.result.gameId)).toBe(true);
      expect(seasonProblems(p.state)).toEqual([]);
    });
    expect(seen[seen.length - 1]?.state).toEqual(run.state);
  });

  it("a stop between games leaves a consistent state, and resuming gives the uninterrupted week", () => {
    let asked = 0;
    const stopAt = 5;
    const stopped = value(simWeek(start, data, kit, { includeUser: true, shouldStop: () => asked++ >= stopAt }));
    expect(stopped.stopped).toBe(true);
    expect(stopped.played).toHaveLength(stopAt);
    expect(stopped.state.season.results).toHaveLength(stopAt);
    expect(seasonProblems(stopped.state)).toEqual([]);
    expect(openWeek(stopped.state)).toBe(1);
    expect(value(standings(stopped.state, data)).gamesCounted).toBe(stopAt);
    // Saved and loaded at the stop, then finished.
    const resumed = value(simWeek(roundTrip(stopped.state), data, kit, { includeUser: true }));
    expect(resumed.played).toHaveLength(week1.played.length - stopAt);
    expect(resumed.state).toEqual(week1.state);
  });

  it("a stop before the first game plays nothing and changes nothing", () => {
    const run = value(simWeek(start, data, kit, { shouldStop: () => true }));
    expect(run.played).toEqual([]);
    expect(run.state).toEqual(start);
    expect(spy.calls).toHaveLength(0);
  });

  it("simTo stops between games too, and resuming reaches the same week as one call", () => {
    const seen: number[] = [];
    let n = 0;
    const part = value(simTo(start, data, kit, 2, { shouldStop: () => n >= 9, onGame: (p) => (n = p.played, seen.push(p.played)) }));
    expect(part.stopped).toBe(true);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(seasonProblems(part.state)).toEqual([]);
    const rest = value(simTo(part.state, data, kit, 2));
    expect(rest.state).toEqual(week1.state);
    expect(openWeek(rest.state)).toBe(2);
  });

  it("simTo the open week plays nothing; a week outside 1 to weeks + 1 is a typed error with no change", () => {
    const run = value(simTo(start, data, kit, 1));
    expect(run.played).toEqual([]);
    expect(run.state).toEqual(start);
    for (const w of [0, -1, data.schedule.weeks + 2, 1.5, Number.NaN, "3" as unknown as number]) {
      const r = simTo(start, data, kit, w);
      expect(errorCode(r), String(w)).toBe("badWeek");
    }
    expect(spy.calls).toHaveLength(0);
  });

  it("records the time per game and per week in Node (no budget asserted here)", () => {
    const t0 = performance.now();
    const run = value(simWeek(start, data, kit, { includeUser: true }));
    const ms = performance.now() - t0;
    console.log(`E7 (normal suite, this VM): one week of ${run.played.length} games in ${ms.toFixed(0)} ms, ${(ms / run.played.length).toFixed(1)} ms per game`);
    expect(run.state).toEqual(week1.state);
  });
});

// ---------------------------------------------------------------- E9

describe("E9: stored boxes, and an error in one game of a week", () => {
  it("a simmed game's and a user game's stored TeamBox equal boxScore of the record, and points equal the score", () => {
    const rules = data.game.engine.rules;
    const record = playGame(userWeek1.setup, kit, Rng.fromSeed(userWeek1.setup.seed));
    const user = resultsById(value(completeUserGame(start, data, record))).get(userWeek1.game.id) as SeasonResult;
    const box = boxScore(record, rules);
    expect(user.box).toEqual({ home: box.home, away: box.away });
    expect(user.box.home.points).toBe(user.score.home);
    expect(user.box.away.points).toBe(user.score.away);
    for (const r of week1.state.season.results) {
      expect(r.box.home.points).toBe(r.score.home);
      expect(r.box.away.points).toBe(r.score.away);
      expect(r.box.home.byPeriod.reduce((a, b) => a + b, 0)).toBe(r.score.home);
      expect(r.box.away.byPeriod.reduce((a, b) => a + b, 0)).toBe(r.score.away);
    }
  });

  it("a game that throws keeps the games before it final; a second call plays only the rest", () => {
    const ids = regularGames(start, 1);
    const failIndex = 6;
    const failId = ids[failIndex] as string;
    spy.failSeed = gameSeed(start.seed, start.season.index, failId);
    const broken = simWeek(start, data, kit, { includeUser: true });
    // The week is not rolled back: a run that reports the failure with the finished games in its state.
    expect(broken.ok).toBe(true);
    const run = value(broken);
    expect(run.failed?.gameId).toBe(failId);
    expect(run.state.season.results.map((r) => r.gameId)).toEqual(ids.slice(0, failIndex));
    expect(seasonProblems(run.state)).toEqual([]);
    expect(openWeek(run.state)).toBe(1);
    spy.failSeed = null;
    spy.calls = [];
    const rest = value(simWeek(run.state, data, kit, { includeUser: true }));
    expect(spy.calls).toHaveLength(ids.length - failIndex);
    expect(rest.played.map((r) => r.gameId)).toEqual(ids.slice(failIndex));
    expect(rest.state).toEqual(week1.state);
  });

  it("an error from simGame does not commit the game", () => {
    const id = regularGames(start, 1)[0] as string;
    spy.failSeed = gameSeed(start.seed, start.season.index, id);
    const before = JSON.stringify(start);
    let threw = false;
    let res: unknown;
    try {
      res = simGame(start, data, kit, id);
    } catch {
      threw = true;
    }
    // Spec silent on whether simGame throws or returns an error; either way nothing is committed.
    if (!threw) expect((res as { ok: boolean }).ok).toBe(false);
    expect(JSON.stringify(start)).toBe(before);
  });
});

// ---------------------------------------------------------------- weeks (Locked 8)

describe("Weeks: only the open week plays, and bad requests change nothing", () => {
  it("a game of a later week, an unknown game and a final game are typed errors with no change", () => {
    const later = start.season.schedule.find((g) => g.week === 2) as { id: string };
    expect(errorCode(simGame(start, data, kit, later.id))).toBe("weekNotOpen");
    expect(errorCode(simGame(start, data, kit, "nope"))).toBe("unknownGame");
    const id = regularGames(start, 1)[0] as string;
    const s = deepFreeze(value(simGame(start, data, kit, id)).state);
    expect(errorCode(simGame(s, data, kit, id))).toBe("gameFinal");
    expect(spy.calls).toHaveLength(1);
  });

  it("the next week opens only when all of a week's games are final", () => {
    const ids = regularGames(start, 1);
    const allButOne = simAll(start, ids.slice(0, -1));
    expect(openWeek(allButOne)).toBe(1);
    const later = start.season.schedule.find((g) => g.week === 2) as { id: string };
    expect(errorCode(simGame(allButOne, data, kit, later.id))).toBe("weekNotOpen");
    expect(openWeek(simAll(allButOne, ids.slice(-1)))).toBe(2);
  });

  it("in the draft every season call is a typed error", () => {
    const draft = deepFreeze(value(createFranchise(data, { seed: E_SEED, userTeam: "T00", draftSlot: "random" })));
    expect(errorCode(userGameSetup(draft, data))).toBe("notRegularSeason");
    expect(errorCode(simWeek(draft, data, kit))).toBe("notRegularSeason");
    expect(errorCode(simTo(draft, data, kit, 2))).toBe("notRegularSeason");
    expect(errorCode(simGame(draft, data, kit, "x"))).toBe("notRegularSeason");
    expect(spy.calls).toHaveLength(0);
  });

  it("simWeek without includeUser leaves the user's game for him; with it, the week closes", () => {
    const run = value(simWeek(start, data, kit));
    expect(run.played).toHaveLength(regularGames(start, 1).length - 1);
    expect(run.played.some((r) => r.gameId === userWeek1.game.id)).toBe(false);
    expect(openWeek(run.state)).toBe(1);
    expect((value(userGameSetup(run.state, data)) as UserGame).game.id).toBe(userWeek1.game.id);
    // Running it again plays nothing more.
    expect(value(simWeek(run.state, data, kit)).played).toEqual([]);
  });
});
