// Spec-derived tests for the stat lines (docs/specs/m5-your-guy-systems.md, T2.1 and T2.2). Every
// record is made here, apart from the franchise's own run, and proved to be the same game by the
// stored result's digest; the lines kept are then compared with playerBoxScore of that record and
// with a count of its standout events.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseData, FranchiseState, SeasonResult, StoredPlayerLine, TeamId } from "../../../shared/src/franchise";
import type { PlayerLine } from "../../../shared/src/game";
import { beginUserGame, completeCurrentUserGame, recordDigest, seasonLine, setProject, simFranchiseWeek, stateKit, trainingView, trainProject } from "../../src/franchise";
import { playGame } from "../../src/loop/play";
import type { GameRecord } from "../../src/loop/play";
import { playerBoxScore } from "../../src/loop/player-box";
import { sessionRecord } from "../../src/loop/session";
import { Rng } from "../../src/rng";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { BUILD_A } from "./spec-save-support";
import { endSeason, finishRound, fixtureSeason, openPlayoffGames, winnerOf } from "./spec-playoffs-support";
import { shippedData, value } from "./spec-support";
import { best, drafted, league, openGames, playWeek, simOne, USER, withRatings } from "./training-spec-support";

let data: FranchiseData;
beforeAll(() => {
  data = shippedData();
});

type Lines = Record<string, StoredPlayerLine>;
const users = (g: { home: TeamId; away: TeamId }): boolean => g.home === USER || g.away === USER;

/** What the spec says is kept: playerBoxScore's lines of the user's players, with their standout events counted. */
function specLines(s: FranchiseState, record: GameRecord): Lines {
  const mine = new Set(s.rosters[USER]);
  const stars = new Map<string, number>();
  for (const e of record.events) if (e.t === "play" && e.standout !== undefined) stars.set(e.standout.player, (stars.get(e.standout.player) ?? 0) + 1);
  const box = playerBoxScore(record, data.game.engine.rules).players;
  for (const id of stars.keys()) if (mine.has(id) && box[id] === undefined) throw new Error(`${id} has a star play and no line`);
  return Object.fromEntries(Object.entries(box).filter(([id]) => mine.has(id)).map(([id, l]) => [id, { ...l, starPlays: stars.get(id) ?? 0 }]));
}

const kept = (s: FranchiseState, gameId: string): Lines | undefined => s.training?.lines.find((g) => g.gameId === gameId)?.players as Lines | undefined;
const resultFor = (s: FranchiseState, id: string): SeasonResult => [...s.season.results, ...s.season.playoffs.results].find((r) => r.gameId === id) as SeasonResult;

/** The user's open game simmed by the franchise, and the same game played here. */
function simUser(s: FranchiseState): { state: FranchiseState; id: string; want: Lines } {
  const { game } = value(beginUserGame(s, data, BUILD_A));
  const record = playGame(game.setup, game.kit, Rng.fromSeed(game.setup.seed));
  const state = simOne(s, data, game.gameId);
  expect(resultFor(state, game.gameId)).toMatchObject({ digest: recordDigest(record), playedBy: "sim" });
  return { state, id: game.gameId, want: specLines(s, record) };
}

/** The user's open game played by a scripted user and handed in. */
function playUser(s: FranchiseState, bot: number): { state: FranchiseState; id: string; want: Lines } {
  const { state, game } = value(beginUserGame(s, data, BUILD_A));
  const { session } = playSession(game.setup, game.kit, game.side, scriptedBot(bot));
  const record = sessionRecord(session, game.setup, game.kit);
  const done = value(completeCurrentUserGame(state, data, record));
  expect(resultFor(done, game.gameId)).toMatchObject({ digest: recordDigest(record), playedBy: "user" });
  return { state: done, id: game.gameId, want: specLines(s, record) };
}

/** The user's best at several positions made stars, so star plays happen. */
function stars(s: FranchiseState): FranchiseState {
  let out = s;
  for (const p of ["RB", "WR", "TE", "DL", "CB", "K"] as const) out = withRatings(out, best(s, data, p), { speed: 95, hands: 95, elusiveness: 95, passRush: 95, ballSkills: 95, kickPower: 95 });
  return out;
}

describe("T2.1 and T2.2 over a regular season, sim and played", () => {
  let end: FranchiseState;
  const want = new Map<string, Lines>();
  let byes = 0;
  let wr: string;
  let rb: string;

  beforeAll(() => {
    let s = stars(league(data, 8831, { closeCalls: true }));
    wr = best(s, data, "WR");
    rb = best(s, data, "RB");
    s = value(setProject(s, data, wr));
    for (let w = 1; w <= data.schedule.weeks; w++) {
      if (w === 9) s = value(setProject(s, data, rb));
      if (openGames(s).some(users)) {
        const r = w % 5 === 2 ? playUser(s, 40 + w) : simUser(s);
        want.set(r.id, r.want);
        s = r.state;
      } else byes++;
      s = playWeek(s, data);
    }
    end = s;
  });

  it("every game's lines are playerBoxScore's, with the star plays of its standout events", () => {
    expect(byes).toBe(1);
    expect(want.size).toBe(17);
    expect(end.training?.lines).toHaveLength(17);
    for (const [id, lines] of want) expect(kept(end, id), id).toEqual(lines);
  });

  it("the comparison is not empty: both ways of playing, and star plays in each", () => {
    for (const by of ["sim", "user"]) {
      const games = [...want].filter(([id]) => resultFor(end, id).playedBy === by);
      expect(games.length, by).toBeGreaterThanOrEqual(3);
      expect(games.flatMap(([, l]) => Object.values(l)).reduce((t, l) => t + l.starPlays, 0), by).toBeGreaterThan(0);
    }
  });

  it("totals are the sums, for a player named in week 9 from week 1 on", () => {
    for (const id of [wr, rb]) {
      const lines = [...want.values()].flatMap((l) => (l[id] === undefined ? [] : [l[id]]));
      const sum = (f: (l: PlayerLine) => number | undefined): number => lines.reduce((t, l) => t + (f(l) ?? 0), 0);
      const got = seasonLine(end, id);
      expect(got.games).toBe(lines.length);
      expect(got.starPlays).toBe(lines.reduce((t, l) => t + l.starPlays, 0));
      expect(got.receiving?.yards ?? 0).toBe(sum((l) => l.receiving?.yards));
      expect(got.receiving?.touchdowns ?? 0).toBe(sum((l) => l.receiving?.touchdowns));
      expect(got.rushing?.yards ?? 0).toBe(sum((l) => l.rushing?.yards));
      expect(got.rushing?.attempts ?? 0).toBe(sum((l) => l.rushing?.attempts));
    }
    expect(trainingView(end, data).project).toMatchObject({ playerId: rb, season: seasonLine(end, rb) });
  });

  it("the totals are not stored: nothing is kept beside the project, the log and the lines", () => {
    expect(Object.keys(end.training as object).sort()).toEqual(["lines", "log", "project"]);
  });

  it("stats go on after the cap is reached", () => {
    const after = [...want.keys()].filter((id) => resultFor(end, id).week > 10);
    expect(after.length).toBeGreaterThan(5);
    for (const id of after) expect(Object.keys(kept(end, id) ?? {}).length).toBeGreaterThan(10);
  });
});

describe("T2.1 in the playoffs", () => {
  it("sim and played rounds keep their lines; a round without a user game keeps none", () => {
    const s0 = value(setProject(stars(league(data, 8832)), data, best(league(data, 8832), data, "WR")));
    const kit = stateKit(s0, data);
    // Round 1 is the top seed's week off.
    const r1 = endSeason(fixtureSeason(s0, data), data, kit);
    expect(openPlayoffGames(r1).some(users)).toBe(false);
    let s = value(simFranchiseWeek(r1, data, { includeUser: true })).state;
    expect(s.training?.lines).toEqual([]);

    // Round 2 from the same state, both ways.
    const sim = simUser(s);
    expect(kept(sim.state, sim.id)).toEqual(sim.want);
    const played = playUser(s, 51);
    expect(kept(played.state, played.id)).toEqual(played.want);

    // On to the title game from whichever the user wins; else by a hand-made win.
    s = [sim.state, played.state].find((x) => winnerOf(resultFor(x, sim.id)) === USER) ?? s;
    s = finishRound(s, data, kit, (g) => (g.away === USER ? g.away : g.home), (openPlayoffGames(s).find((g) => !users(g)) as { id: string }).id);
    s = finishRound(s, data, kit, (g) => (g.away === USER ? g.away : g.home), (openPlayoffGames(s).find((g) => !users(g)) as { id: string }).id);
    const title = playUser(s, 52);
    expect(title.state.phase).toBe("complete");
    expect(kept(title.state, title.id)).toEqual(title.want);
    const simTitle = simUser(s);
    expect(kept(simTitle.state, simTitle.id)).toEqual(simTitle.want);
  });
});

describe("edge cases", () => {
  it("standouts off: training works, no star plays", () => {
    let s = stars(league(data, 8833, { standouts: false }));
    const rb = best(s, data, "RB");
    s = value(trainProject(value(setProject(s, data, rb)), data, "speed"));
    for (let w = 1; w <= 3; w++) s = playWeek(s, data, users);
    expect(s.training?.log.filter((e) => e.playerId === rb)).toHaveLength(3);
    const all = (s.training?.lines ?? []).flatMap((g) => Object.values(g.players));
    expect(all.length).toBeGreaterThan(50);
    expect(all.every((l) => l.starPlays === 0)).toBe(true);
    expect(seasonLine(s, rb).rushing?.attempts).toBeGreaterThan(0);
  });

  it("lines are kept for the user's team with no project named, and not at all without training", () => {
    const on = playWeek(league(data, 8834), data, users);
    expect(Object.keys(on.training?.lines[0]?.players ?? {}).every((id) => on.rosters[USER]?.includes(id))).toBe(true);
    expect(on.training?.lines).toHaveLength(1);
    expect(drafted(on, Object.keys(on.training?.lines[0]?.players ?? {})[0] as string)).toBeDefined();
    const off = playWeek(league(data, 8834, { training: false }), data, users);
    expect(off).not.toHaveProperty("training");
  });
});
