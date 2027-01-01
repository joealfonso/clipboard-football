// M4 season stats, S1 and S2 (docs/specs/m4-season-stats.md), written from the spec. Adds only what
// season-stats.test.ts, leaders.test.ts and packages/app/test/season-stats.spec.test.ts miss: player
// totals against the stored team boxes, a game handed in twice, resumed, dropped or failed, a user's
// game in an older franchise and in the playoffs, traded players in the messages, the passer minimum
// team by team through byes and a half-played week, rating examples worked by hand, and more damaged
// saves.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, LeaderStat, StoredSeasonLine, TeamId } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  abandonUserGame,
  beginUserGame,
  completeCurrentUserGame,
  leagueLeaders,
  passerRating,
  proposeTrade,
  recordUserGameLog,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  teamSeasonStats,
} from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import { answerSession, replaySession, sessionRecord, startSession } from "../../src/loop/session";
import type { Rng } from "../../src/rng";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { beforeStats, expectedLines, type SeenGame } from "./season-stats-support";
import { acceptedOffer, BUILD_A, load } from "./spec-save-support";
import { shippedData, value } from "./spec-support";
import { allAiDraft } from "./support";

const spy = vi.hoisted(() => ({ games: [] as SeenGame[], fail: false }));
vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      if (spy.fail) throw new Error("the engine stopped");
      const record = actual.playGame(setup, kit, rng);
      spy.games.push({ setup, record });
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

const data = shippedData();
const WEEKS = data.schedule.weeks;
/** weeks[w]: the state with week w open. */
const weeks: FranchiseState[] = [];
let drafted: FranchiseState;
let regular: FranchiseState;

beforeAll(() => {
  drafted = allAiDraft(data, 9402);
  let s = drafted;
  for (let w = 1; w <= WEEKS; w++) {
    weeks[w] = s;
    s = value(simFranchiseWeek(s, data, { includeUser: true })).state;
  }
  regular = s;
});

const at = (w: number): FranchiseState => weeks[w] as FranchiseState;
const roster = (s: FranchiseState, team: TeamId): readonly string[] => s.rosters[team] ?? [];
const playsIn = (s: FranchiseState, week: number, team: TeamId): boolean => s.season.schedule.some((g) => g.week === week && (g.home === team || g.away === team));
const asUser = (s: FranchiseState, userTeam: TeamId): FranchiseState => ({ ...s, settings: { ...s.settings, userTeam } });

/** Plays the user's open game (from its log, if it has one) and hands it in. */
function playUserGame(s: FranchiseState): { readonly out: FranchiseState; readonly game: SeenGame; readonly record: GameRecord } {
  const begun = value(beginUserGame(s, data, BUILD_A));
  const { setup, kit, side } = begun.game;
  const from = begun.log.length === 0 ? undefined : replaySession(setup, kit, side, begun.log);
  const done = playSession(setup, kit, side, scriptedBot(5), from).session;
  const record = sessionRecord(done, setup, kit);
  return { out: value(completeCurrentUserGame(begun.state, data, record)), game: { setup, record }, record };
}
/** The state with the user's game started, `answers` answers in, its log kept. */
function partlyPlayed(s: FranchiseState, answers: number): FranchiseState {
  const begun = value(beginUserGame(s, data, BUILD_A));
  const { setup, kit, side } = begun.game;
  let session = startSession(setup, kit, side);
  const bot = scriptedBot(9);
  for (let i = 0; i < answers && session.request !== null; i++) {
    const r = answerSession(session, setup, kit, { seq: session.request.seq, path: bot(session.request) });
    if (!r.ok) throw new Error(r.error.message);
    session = r.session;
  }
  expect(session.request).not.toBeNull();
  return value(recordUserGameLog(begun.state, session.inputs));
}
function watching<T>(f: () => T): { readonly out: T; readonly games: SeenGame[] } {
  spy.games = [];
  const out = f();
  return { out, games: spy.games };
}

describe("player totals add up to the team boxes", () => {
  // No trades were made, so every counted stat of a team is on the players of its roster.
  function check(s: FranchiseState, from = 1): void {
    for (const { id: team } of s.teams) {
      const mine = roster(s, team).flatMap((p) => (s.lines?.[p] === undefined ? [] : [s.lines[p]]));
      const sum = (group: number, column: number): number => mine.reduce((n, l) => n + (l.totals[group]?.[column] ?? 0), 0);
      const boxes = s.season.results.filter((r) => r.week >= from && (r.home === team || r.away === team)).map((r) => (r.home === team ? { us: r.box.home, them: r.box.away } : { us: r.box.away, them: r.box.home }));
      const box = (f: (b: (typeof boxes)[number]) => number): number => boxes.reduce((n, b) => n + f(b), 0);
      expect(sum(0, 1), `${team} attempts`).toBe(box((b) => b.us.passAttempts));
      expect(sum(0, 2), `${team} passing yards`).toBe(box((b) => b.us.passYards));
      expect(sum(1, 0), `${team} carries`).toBe(box((b) => b.us.rushAttempts));
      expect(sum(1, 1), `${team} rushing yards`).toBe(box((b) => b.us.rushYards));
      expect(sum(0, 5), `${team} sacked`).toBe(box((b) => b.us.sacks));
      expect(sum(0, 6), `${team} sack yards`).toBe(box((b) => b.us.sackYards));
      expect(sum(0, 4), `${team} interceptions thrown`).toBe(box((b) => b.us.interceptions));
      expect(sum(3, 1), `${team} sacks made`).toBe(box((b) => b.them.sacks));
      expect(sum(3, 2), `${team} interceptions made`).toBe(box((b) => b.them.interceptions));
      expect(sum(4, 0), `${team} field goals`).toBe(box((b) => b.us.fieldGoalsMade));
      expect(sum(4, 1), `${team} field goal tries`).toBe(box((b) => b.us.fieldGoalAttempts));
      expect(sum(5, 0), `${team} punts`).toBe(box((b) => b.us.punts));
      // Passing and receiving are the two ends of the same throws.
      expect(sum(2, 1), `${team} catches`).toBe(sum(0, 0));
      expect(sum(2, 2), `${team} receiving yards`).toBe(sum(0, 2));
      expect(sum(2, 3), `${team} receiving touchdowns`).toBe(sum(0, 3));
      // MODEL.md: an interception the offense got back is a completion in the team box only.
      const short = box((b) => b.us.completions) - sum(0, 0);
      expect(short, `${team} completions`).toBeGreaterThanOrEqual(0);
      expect(short).toBeLessThanOrEqual(1);
    }
  }

  it("through byes, and at the end of the season", () => {
    check(at(9));
    check(regular);
  });

  it("in an older franchise, over the counted weeks only", () => {
    const s = value(simFranchiseTo(beforeStats(at(7)), data, 10)).state;
    expect(s.linesFrom).toBe(7);
    check(s, 7);
  });
});

describe("each game is counted once", () => {
  const userTeam = (): TeamId => drafted.settings.userTeam;

  it("his own game: nothing while it is in progress, once when resumed from a save, and not again", () => {
    expect(playsIn(drafted, 1, userTeam())).toBe(true);
    const half = partlyPlayed(drafted, 40);
    expect(half.lines).toBeUndefined();
    const resumed = load(half, data, BUILD_A).state;
    expect(resumed.lines).toBeUndefined();
    const { out, game, record } = playUserGame(resumed);
    expect(out.lines).toEqual(expectedLines([game], data));
    const saved = load(out, data, BUILD_A).state;
    expect(JSON.stringify(saved.lines)).toBe(JSON.stringify(out.lines));
    // Handed in again, simmed again, started again: refused, and the totals stand.
    expect(completeCurrentUserGame(saved, data, record).ok).toBe(false);
    const id = saved.season.results[0]?.gameId as string;
    expect(simFranchiseGame(saved, data, id).ok).toBe(false);
    expect(beginUserGame(saved, data, BUILD_A).ok).toBe(false);
    const rest = watching(() => value(simFranchiseWeek(saved, data, { includeUser: true })).state);
    expect(rest.out.lines).toEqual(expectedLines([game, ...rest.games], data));
  });

  it("a game dropped and then simmed counts the simmed one only", () => {
    const half = abandonUserGame(partlyPlayed(drafted, 40));
    const { out, games } = watching(() => value(simFranchiseWeek(half, data, { includeUser: true })).state);
    expect(out.lines).toEqual(expectedLines(games, data));
    expect(out.lines).toEqual(at(2).lines);
  });

  it("a game that fails adds nothing, and counts when it is played later", () => {
    const start = value(simFranchiseGame(at(3), data, at(3).season.schedule.find((g) => g.week === 3)?.id as string)).state;
    spy.fail = true;
    const run = value(simFranchiseWeek(start, data, { includeUser: true }));
    spy.fail = false;
    expect(run.failed).not.toBeNull();
    expect(run.played).toEqual([]);
    expect(run.state.lines).toEqual(start.lines);
    expect(value(simFranchiseWeek(run.state, data, { includeUser: true })).state.lines).toEqual(at(4).lines);
  });

  it("a week stopped partway, saved, loaded and finished gives the whole week's totals", () => {
    let n = 0;
    const run = value(simFranchiseWeek(at(5), data, { includeUser: true, shouldStop: () => n++ >= 5 }));
    expect(run.stopped).toBe(true);
    const out = value(simFranchiseWeek(load(run.state, data, BUILD_A).state, data, { includeUser: true })).state;
    expect(JSON.stringify(out.lines)).toBe(JSON.stringify(at(6).lines));
  });

  it("an older franchise saved with his game in progress, nothing else final: that game counts, from that week", () => {
    const team = userTeam();
    const w = [6, 7, 8].find((x) => playsIn(drafted, x, team)) as number;
    const old = partlyPlayed(beforeStats(at(w)), 30);
    // No game is final yet, so the week still counts whole.
    expect(leagueLeaders(old)).toMatchObject({ from: w, kept: true });
    const { out, game } = playUserGame(load(old, data, BUILD_A).state);
    expect(out.linesFrom).toBe(w);
    expect(out.lines).toEqual(expectedLines([game], data));
  });
});

describe("playoffs: a game he plays himself", () => {
  it("leaves lines byte-identical, and gives an older franchise neither field", () => {
    const opened = value(simFranchiseTo(at(WEEKS), data, WEEKS + 1)).state;
    expect(opened.phase).toBe("playoffs");
    const team = opened.season.playoffs.games[0]?.home as TeamId;
    const played = playUserGame(asUser(opened, team));
    expect(played.out.season.playoffs.results).toHaveLength(1);
    expect(JSON.stringify(played.out.lines)).toBe(JSON.stringify(opened.lines));
    const old = playUserGame(asUser(beforeStats(opened), team));
    expect("lines" in old.out || "linesFrom" in old.out).toBe(false);
  });
});

describe("traded players", () => {
  it("are listed with the team they are on now, with everything they did before", () => {
    const start = at(6);
    const offer = acceptedOffer(start, data);
    const given = offer.give[0] as string;
    const user = start.settings.userTeam;
    const before = value(teamSeasonStats(start, user)).players[given];
    expect(before?.starts).toBeGreaterThan(0);
    const traded = proposeTrade(start, data, offer).state;
    expect(value(teamSeasonStats(traded, offer.partner)).players[given]).toEqual(before);
    expect(value(teamSeasonStats(traded, user)).players[given]).toBeUndefined();
    // Put him on top of a list: the row names his new team.
    const mine = traded.lines?.[given] as StoredSeasonLine;
    const top = { ...traded, lines: { ...traded.lines, [given]: { starts: mine.starts, totals: [[], [], [], [9999, 0, 0, 0, 0]] } } };
    expect(leagueLeaders(top).lists.find((l) => l.stat === "tackles")?.rows[0]).toMatchObject({ playerId: given, teamId: offer.partner, value: 9999 });
  });
});

describe("the passer minimum, team by team", () => {
  // ceil(224 x games / 17) for 0 to 17 games, worked by hand.
  const MIN = [0, 14, 27, 40, 53, 66, 80, 93, 106, 119, 132, 145, 159, 172, 185, 198, 211, 224];
  const rated = (s: FranchiseState): string[] => leagueLeaders(s).lists.find((l) => l.stat === "passerRating")?.rows.map((r) => r.playerId) ?? [];
  const passing = (attempts: number, completions: number): StoredSeasonLine => ({ starts: 1, totals: [[completions, attempts, completions * 9, 0, 0, 0, 0]] });

  it("follows each team's own counted games, through byes and a half-played week", () => {
    let half = at(9);
    for (const g of half.season.schedule.filter((x) => x.week === 9).slice(0, 4)) half = value(simFranchiseGame(half, data, g.id)).state;
    const counts = new Set<number>();
    for (const [state, from] of [[at(9), 1], [half, 1], [{ ...half, linesFrom: 6 }, 6]] as const) {
      for (const { id: team } of state.teams) {
        const games = state.season.results.filter((r) => r.week >= from && (r.home === team || r.away === team)).length;
        counts.add(games);
        const [a, b] = roster(state, team) as [string, string];
        const min = MIN[games] as number;
        const s = { ...state, lines: { [a]: passing(min, Math.ceil(min / 2)), [b]: passing(min - 1, min - 1) } };
        expect(rated(s), `${team} after ${games}, counted from ${from}`).toEqual([a]);
      }
    }
    expect(counts.size).toBeGreaterThan(3);
  });

  it("a passer rated 0.0 is not listed", () => {
    const [a] = roster(at(2), at(2).teams[0]?.id as TeamId) as [string];
    const s = { ...at(2), lines: { [a]: { starts: 1, totals: [[0, 40, 0, 0, 8, 0, 0]] } } };
    expect(rated(s)).toEqual([]);
  });
});

describe("passer rating, worked by hand from the formula", () => {
  it.each<[string, number, number, number, number, number, number]>([
    // a 1.75, b 1.03125, c 1.0, d 1.90625: 5.6875 / 6
    ["312 of 480, 3420, 24, 9", 312, 480, 3420, 24, 9, 94.8],
    // a 1.0, b 0.5, c 0.66667, d 1.54167: 3.70833 / 6
    ["15 of 30, 150, 1, 1", 15, 30, 150, 1, 1, 61.8],
    // a held at 2.375 from 3.0; b 0.25, c 0, d 2.375
    ["completions held at the top", 9, 10, 40, 0, 0, 83.3],
    // a 1.0; b held at 2.375 from 4.25; c held at 2.375 from 5.0; d held at 0 from -3.875
    ["three held", 2, 4, 80, 1, 1, 95.8],
    // a 0 from -1.5; b 0 from -1.0; c 0; d 2.375
    ["no completions and yards lost", 0, 3, -3, 0, 0, 39.6],
  ])("%s", (_name, completions, attempts, yards, touchdowns, interceptions, want) => {
    expect(passerRating({ completions, attempts, yards, touchdowns, interceptions })).toBe(want);
  });
});

describe("the messages name the week an older franchise counts from before its next game", () => {
  it.each([1, 7])("partway through week %i: the next week, nobody listed", (w) => {
    const old = beforeStats(value(simFranchiseGame(at(w), data, at(w).season.schedule.find((g) => g.week === w)?.id as string)).state);
    const got = leagueLeaders(old);
    expect([got.from, got.kept]).toEqual([w + 1, true]);
    expect(got.lists.every((l: { stat: LeaderStat; rows: readonly unknown[] }) => l.rows.length === 0)).toBe(true);
    expect(value(teamSeasonStats(old, old.settings.userTeam))).toMatchObject({ from: w + 1, kept: true, players: {} });
  });
});

describe("more damaged stats are refused, never a throw", () => {
  type Raw = { lines: unknown; linesFrom?: unknown };
  const id = (): string => Object.keys(regular.lines ?? {})[0] as string;
  const refused = (change: (raw: Raw) => void): boolean => {
    const raw = JSON.parse(JSON.stringify(regular)) as Raw;
    change(raw);
    return !parseFranchiseSave(raw).ok;
  };
  const line = (x: unknown) => (r: Raw) => {
    (r.lines as Record<string, unknown>)[id()] = x;
  };

  it.each<[string, (r: Raw) => void]>([
    ["lines is a list", (r) => (r.lines = [])],
    ["lines is null", (r) => (r.lines = null)],
    ["a line is null", line(null)],
    ["a line with no totals", line({ starts: 1 })],
    ["a line with no starts", line({ totals: [] })],
    ["starts is text", line({ starts: "1", totals: [] })],
    ["starts is a fraction", line({ starts: 1.5, totals: [] })],
    ["totals is an object", line({ starts: 1, totals: {} })],
    ["a group is null", line({ starts: 1, totals: [null] })],
    ["a count is null, as NaN is written", line({ starts: 1, totals: [[null, 0, 0, 0, 0, 0, 0]] })],
    ["negative carries", line({ starts: 1, totals: [[], [-1, 0, 0, 0]] })],
    ["negative targets", line({ starts: 1, totals: [[], [], [-1, 0, 0, 0, 0]] })],
    ["negative tackles", line({ starts: 1, totals: [[], [], [], [-1, 0, 0, 0, 0]] })],
    ["negative punts", line({ starts: 1, totals: [[], [], [], [], [], [-1, 40]] })],
    ["linesFrom is negative", (r) => (r.linesFrom = -2)],
    ["linesFrom is a fraction", (r) => (r.linesFrom = 2.5)],
    ["linesFrom is text", (r) => (r.linesFrom = "6")],
  ])("%s", (_name, change) => {
    expect(refused(change)).toBe(true);
  });

  it("yards may be below 0 in every group that has them", () => {
    expect(refused(line({ starts: 1, totals: [[0, 1, -9, 0, 0, 1, -9], [1, -9, 0, -9], [1, 1, -9, 0, -9], [], [0, 0, 0, 0, 0], [1, -9]] }))).toBe(false);
  });
});
