// Spec-derived tests for milestone F, the playoffs (docs/specs/m4-franchise-core.md, "Playoffs (F)"
// and the criteria table "### F: playoffs"). Written from the spec; the implementation was read
// only for its interface. F3 and F4 in full run in the heavy project
// (test/franchise/spec-playoffs.heavy.test.ts); here F3's mechanism (the kit each game is played
// with) and a small F4 slice.
//
// Fixtures: spec-playoffs-support.ts builds an end-of-season state by hand-made results on a drafted
// franchise, with the seeds worked out by hand there, and plays the season's last game for real so
// the field is set by the code. Round winners are steered with hand-made results, and each round's
// last game is played for real so the next round is created by the code.
//
// Where the spec is silent (each marked "Spec silent" below): the bracket in the draft phase is
// tested as provisional (the spec says "before week 18 ends"); the user's playoff game when his team
// has a bye is tested only as "nothing to play" (null or an error), not a particular code.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bracket, FranchiseData, FranchiseState, PlayoffGame, SeasonResult, TeamId } from "../../../shared/src/franchise";
import {
  bracket,
  completeUserPlayoffGame,
  createFranchise,
  franchiseKit,
  openRound,
  simPlayoffGame,
  simPlayoffsTo,
  simRound,
  standings,
  userPlayoffGame,
} from "../../src/franchise";
import type { UserPlayoffGame } from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import { sessionRecord } from "../../src/loop/session";
import type { Rng } from "../../src/rng";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { deepFreeze, errorCode, shippedData, value } from "./spec-support";
import { seasonStart } from "./spec-weeks-support";
import {
  conferenceOf,
  endSeason,
  EXPECTED_SEEDS,
  F4_SLICE,
  F_SEED,
  fabricated,
  finishRound,
  fixtureSeason,
  FOUNDERS,
  FRONTIER,
  inject,
  keyOf,
  openPlayoffGames,
  ROUND_NAMES,
  seedOf,
  specRound1,
  specRound2,
  specRound3,
  specTitleHome,
  storedPairings,
  TITLE_ROUND,
  winnerOf,
} from "./spec-playoffs-support";
import type { Fixture, Pairing, Slot } from "./spec-playoffs-support";

interface Call {
  readonly setup: GameSetup;
  readonly kit: GameKit;
  readonly record: GameRecord;
}

const spy = vi.hoisted(() => ({ calls: [] as Call[] }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      const record = actual.playGame(setup, kit, rng);
      spy.calls.push({ setup, kit, record });
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 180_000 });

const data: FranchiseData = shippedData();
let kit: GameKit;
let drafted: FranchiseState;
let fx: Fixture;
/** Week 18 final: the playoffs, round 1 open. */
let r1: FranchiseState;

const CONFS = [FOUNDERS, FRONTIER] as const;

beforeAll(() => {
  kit = franchiseKit(data);
  drafted = deepFreeze(seasonStart(data, F_SEED));
  fx = fixtureSeason(drafted, data);
  deepFreeze(fx.beforeLast);
  r1 = deepFreeze(endSeason(fx, data, kit));
});

beforeEach(() => {
  spy.calls = [];
});

const games = (s: FranchiseState, round: number): PlayoffGame[] => s.season.playoffs.games.filter((g) => g.round === round);
const slots = (ids: readonly TeamId[]): Slot[] => ids.map(seedOf);
const homeEdge = (k: GameKit): { ratingEdge: number; crowdNoise: number } => k.data.league.homeField;

// ---------------------------------------------------------------- the fixture

describe("the fixture", () => {
  it("the drafted league has the layout the fixture assumes (T00-T15 Founders, divisions North, South, East, West in fours)", () => {
    const divs = ["North", "South", "East", "West"];
    for (let i = 0; i < 32; i++) {
      const team = drafted.teams.find((x) => x.id === `T${String(i).padStart(2, "0")}`);
      expect(team?.conference).toBe(i < 16 ? FOUNDERS : FRONTIER);
      expect(team?.division).toBe(divs[Math.floor((i % 16) / 4)]);
    }
  });

  it("the hand-made records are the ones written in the support file", () => {
    const st = value(standings(fx.beforeLast, data));
    const rec = (id: TeamId): string => {
      const s = st.teams.find((x) => x.teamId === id);
      return `${s?.wins}-${s?.losses}-${s?.ties}`;
    };
    const want: Record<string, string> = {
      T00: "7-0-0", T01: "6-1-0", T02: "3-4-0", T03: "0-3-0", T04: "5-2-0", T05: "4-3-0", T06: "0-2-0", T07: "0-2-0",
      T08: "5-2-0", T09: "4-3-0", T10: "1-2-0", T11: "1-2-0", T12: "2-5-0", T13: "0-3-0", T14: "0-2-0", T15: "0-2-0",
    };
    for (const [id, r] of Object.entries(want)) {
      expect(rec(id), id).toBe(r);
      expect(rec(`T${Number(id.slice(1)) + 16}`), `mirror of ${id}`).toBe(r);
    }
    const t04 = st.teams.find((x) => x.teamId === "T04");
    const t08 = st.teams.find((x) => x.teamId === "T08");
    expect([t04?.divisionRecord.wins, t04?.divisionRecord.losses, t04?.conferenceRecord.wins, t04?.conferenceRecord.losses]).toEqual([1, 0, 1, 2]);
    expect([t08?.divisionRecord.wins, t08?.divisionRecord.losses, t08?.conferenceRecord.wins, t08?.conferenceRecord.losses]).toEqual([0, 1, 3, 1]);
  });

  it("the last real game ends the regular season and opens the playoffs at round 1", () => {
    expect(fx.beforeLast.phase).toBe("regularSeason");
    expect(r1.phase).toBe("playoffs");
    expect(r1.season.results).toHaveLength(fx.beforeLast.season.schedule.length);
    expect(openRound(r1)).toBe(1);
    expect(r1.season.playoffs.results).toEqual([]);
  });
});

// ---------------------------------------------------------------- F1

describe("F1: seeding on fixtures", () => {
  it("division winners 1 to 4, wild cards 5 to 7, in the hand-computed order, both conferences", () => {
    const b = value(bracket(r1, data));
    for (const c of CONFS) {
      const conf = b.seeds.find((x) => x.conference === c);
      expect(conf?.seeds.map((s) => s.teamId), c).toEqual(EXPECTED_SEEDS[c]);
      expect(conf?.seeds.map((s) => s.seed)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(conf?.seeds.map((s) => s.divisionWinner)).toEqual([true, true, true, true, false, false, false]);
    }
  });

  it("a division winner with a worse record (T12, 2-5) seeds above wild cards with better ones (T01 6-1, T09 and T05 4-3), and T02 (3-4) misses", () => {
    const conf = value(bracket(r1, data)).seeds.find((x) => x.conference === FOUNDERS);
    const seedOfTeam = (id: TeamId): number | undefined => conf?.seeds.find((s) => s.teamId === id)?.seed;
    expect(seedOfTeam("T12")).toBe(4);
    expect(seedOfTeam("T01")).toBe(5);
    expect(seedOfTeam("T02")).toBeUndefined();
  });

  it("ties by D: two division winners level on record are ordered by the wild-card steps (conference record), not the division steps", () => {
    const conf = value(bracket(r1, data)).seeds.find((x) => x.conference === FOUNDERS);
    const s2 = conf?.seeds[1];
    expect(s2?.teamId).toBe("T08");
    expect(s2?.decidedBy).toMatchObject({ by: "tiebreak", kind: "wildCard", step: "conferenceRecord" });
  });

  it("ties by D: two wild cards level on record from different divisions, decided by head-to-head", () => {
    const conf = value(bracket(r1, data)).seeds.find((x) => x.conference === FOUNDERS);
    expect(conf?.seeds[5]?.teamId).toBe("T09");
    expect(conf?.seeds[5]?.decidedBy).toMatchObject({ by: "tiebreak", kind: "wildCard", rule: "headToHead" });
    expect(conf?.seeds[6]?.teamId).toBe("T05");
  });

  it("the bracket's seeds are standings' seeds", () => {
    const st = value(standings(r1, data));
    const b = value(bracket(r1, data));
    expect(b.seeds).toEqual(st.conferences.map((c) => ({ conference: c.conference, seeds: c.seeds })));
  });
});

// ---------------------------------------------------------------- F2

describe("F2: pairings and hosts", () => {
  it("round 1: 2 hosts 7, 3 hosts 6, 4 hosts 5 in each conference; seed 1 does not play", () => {
    const g1 = games(r1, 1);
    expect(g1).toHaveLength(6);
    for (const c of CONFS) {
      expect(keyOf(storedPairings(r1, 1, c)), c).toEqual(keyOf(specRound1(EXPECTED_SEEDS[c] as TeamId[])));
      const one = (EXPECTED_SEEDS[c] as TeamId[])[0] as TeamId;
      expect(g1.some((g) => g.home === one || g.away === one)).toBe(false);
    }
    for (const g of g1) {
      expect(g.conference).toBe(conferenceOf(g.home));
      expect(g.week).toBeGreaterThan(data.schedule.weeks);
    }
    // No other playoff game exists yet: later rounds are made from results.
    expect(r1.season.playoffs.games.every((g) => g.round === 1)).toBe(true);
  });

  it("round 1 games are played as postseason games", () => {
    const g = games(r1, 1)[0] as PlayoffGame;
    const s = value(simPlayoffGame(r1, data, kit, g.id));
    expect(spy.calls).toHaveLength(1);
    expect(spy.calls[0]?.setup.gameType).toBe("postseason");
    expect(s.result.gameId).toBe(g.id);
    expect(s.result.score.home).not.toBe(s.result.score.away);
  });

  // Round 2 on every combination of the Founders' round 1 winners (2^3), each with one Frontier game
  // played for real so the code creates round 2.
  const combos = [0, 1, 2, 3, 4, 5, 6, 7];
  it.each(combos)("round 2, Founders round 1 winners combination %i: seed 1 hosts the lowest remaining seed, the other two meet at the higher seed", (combo) => {
    const order = specRound1(EXPECTED_SEEDS[FOUNDERS] as TeamId[]);
    const founderWinners = order.map((p, k) => ((combo >> k) & 1 ? p.away : p.home));
    const pick = (g: PlayoffGame): TeamId => {
      if (g.conference === FOUNDERS) {
        const w = founderWinners.find((s) => s.teamId === g.home || s.teamId === g.away);
        return (w as Slot).teamId;
      }
      return g.home;
    };
    const lastFrontier = games(r1, 1).filter((g) => g.conference === FRONTIER).at(-1) as PlayoffGame;
    const s = finishRound(r1, data, kit, pick, lastFrontier.id);
    expect(openRound(s)).toBe(2);
    expect(games(s, 2)).toHaveLength(4);
    // Founders: fully steered.
    const fLeft = [seedOf((EXPECTED_SEEDS[FOUNDERS] as TeamId[])[0] as TeamId), ...founderWinners];
    expect(keyOf(storedPairings(s, 2, FOUNDERS))).toEqual(keyOf(specRound2(fLeft)));
    // Frontier: from the stored round 1 results, the real game's included.
    const frontierWinners = s.season.playoffs.results.filter((r) => conferenceOf(r.home) === FRONTIER).map((r) => seedOf(winnerOf(r)));
    expect(frontierWinners).toHaveLength(3);
    const frLeft = [seedOf((EXPECTED_SEEDS[FRONTIER] as TeamId[])[0] as TeamId), ...frontierWinners];
    expect(keyOf(storedPairings(s, 2, FRONTIER))).toEqual(keyOf(specRound2(frLeft)));
  });

  it("round 2 covers the case the reseed exists for: seed 1 meets seed 7 or 6 or 5, never a fixed slot", () => {
    // Spot check two combinations by hand. Home teams win everywhere: 2, 3, 4 advance, so 1 hosts 4 and 2 hosts 3.
    const allHome = finishRound(r1, data, kit, (g) => g.home, (games(r1, 1).filter((g) => g.conference === FRONTIER).at(-1) as PlayoffGame).id);
    expect(keyOf(storedPairings(allHome, 2, FOUNDERS))).toEqual(keyOf([
      { home: seedOf("T00"), away: seedOf("T12") },
      { home: seedOf("T08"), away: seedOf("T04") },
    ]));
    // Away teams win everywhere: 7, 6, 5 advance, so 1 hosts 7 and 5 hosts 6.
    const allAway = finishRound(r1, data, kit, (g) => g.away, (games(r1, 1).filter((g) => g.conference === FRONTIER).at(-1) as PlayoffGame).id);
    expect(keyOf(storedPairings(allAway, 2, FOUNDERS))).toEqual(keyOf([
      { home: seedOf("T00"), away: seedOf("T05") },
      { home: seedOf("T01"), away: seedOf("T09") },
    ]));
  });

  describe("round 3 and the title game", () => {
    let r2: FranchiseState;
    beforeAll(() => {
      // Round 1: the away team wins every Founders game (5, 6, 7 advance), home teams elsewhere; one Frontier game real.
      r2 = deepFreeze(finishRound(r1, data, kit, (g) => (g.conference === FOUNDERS ? g.away : g.home), (games(r1, 1).filter((g) => g.conference === FRONTIER).at(-1) as PlayoffGame).id));
    });

    it.each([0, 1, 2, 3])("round 3, Founders round 2 winners combination %i: the conference final is at the higher seed", (combo) => {
      const r2Founders = games(r2, 2).filter((g) => g.conference === FOUNDERS);
      expect(r2Founders).toHaveLength(2);
      const wins = r2Founders.map((g, k) => ((combo >> k) & 1 ? g.away : g.home));
      const lastFrontier = games(r2, 2).filter((g) => g.conference === FRONTIER).at(-1) as PlayoffGame;
      const s = finishRound(r2, data, kit, (g) => (g.conference === FOUNDERS ? (wins.find((w) => w === g.home || w === g.away) as TeamId) : g.home), lastFrontier.id);
      expect(openRound(s)).toBe(3);
      expect(storedPairings(s, 3, FOUNDERS).map((p) => `${p.home.teamId}-${p.away.teamId}`)).toEqual([`${specRound3(slots(wins)).home.teamId}-${specRound3(slots(wins)).away.teamId}`]);
      const frWins = s.season.playoffs.results.filter((r) => r.week === data.schedule.weeks + 2 && conferenceOf(r.home) === FRONTIER).map(winnerOf);
      expect(frWins).toHaveLength(2);
      const p = specRound3(slots(frWins));
      expect(storedPairings(s, 3, FRONTIER).map((x) => `${x.home.teamId}-${x.away.teamId}`)).toEqual([`${p.home.teamId}-${p.away.teamId}`]);
    });

    it("the title game in an even season: the Founders champion is listed home, the game is neutral and has no conference", () => {
      const r3 = finishRound(r2, data, kit, (g) => g.home);
      expect(openRound(r3)).toBe(3);
      const r4 = finishRound(r3, data, kit, (g) => g.home);
      expect(openRound(r4)).toBe(TITLE_ROUND);
      const champs = r4.season.playoffs.results.filter((r) => r.week === data.schedule.weeks + 3).map(winnerOf);
      const founders = champs.find((x) => conferenceOf(x) === FOUNDERS) as TeamId;
      const frontier = champs.find((x) => conferenceOf(x) === FRONTIER) as TeamId;
      const title = games(r4, TITLE_ROUND);
      expect(title).toHaveLength(1);
      expect({ home: title[0]?.home, away: title[0]?.away }).toEqual(specTitleHome(0, founders, frontier));
      expect(title[0]?.conference).toBeNull();
      const bg = value(bracket(r4, data)).rounds.at(-1)?.games[0];
      expect(bg?.neutralSite).toBe(true);
      expect(bg?.home?.teamId).toBe(founders);
    });
  });

  it("the title game in an odd season: the Frontier champion is listed home", () => {
    const odd = fixtureSeason(drafted, data, 1);
    let s = endSeason(odd, data, kit);
    expect(s.phase).toBe("playoffs");
    for (let round = 1; round < TITLE_ROUND; round++) s = finishRound(s, data, kit, (g) => g.home);
    expect(openRound(s)).toBe(TITLE_ROUND);
    const champs = s.season.playoffs.results.filter((r) => r.week === data.schedule.weeks + 3).map(winnerOf);
    const founders = champs.find((x) => conferenceOf(x) === FOUNDERS) as TeamId;
    const frontier = champs.find((x) => conferenceOf(x) === FRONTIER) as TeamId;
    const title = games(s, TITLE_ROUND)[0] as PlayoffGame;
    expect({ home: title.home, away: title.away }).toEqual(specTitleHome(1, founders, frontier));
    expect(title.home).toBe(frontier);
  });
});

// ---------------------------------------------------------------- F3 (mechanism; the 4,000-game test is heavy)

describe("F3: the title game is played with home field off, the other rounds with it on", () => {
  it("every game of a playoff is played with the data's home field except the title game, which has none", () => {
    const run = value(simPlayoffsTo(r1, data, kit, TITLE_ROUND + 1));
    expect(run.state.phase).toBe("complete");
    expect(spy.calls).toHaveLength(13);
    const base = homeEdge(kit);
    expect(base.ratingEdge).toBeGreaterThan(0);
    const titleSeed = run.played.at(-1)?.seed;
    for (const c of spy.calls) {
      if (c.setup.seed === titleSeed) {
        expect(homeEdge(c.kit)).toEqual({ ratingEdge: 0, crowdNoise: 0 });
      } else {
        expect(homeEdge(c.kit)).toEqual(base);
      }
    }
    // The neutral kit is the same data otherwise.
    const neutral = spy.calls.find((c) => c.setup.seed === titleSeed)?.kit as GameKit;
    expect({ ...neutral.data, league: { ...neutral.data.league, homeField: null } }).toEqual({ ...kit.data, league: { ...kit.data.league, homeField: null } });
  });
});

// ---------------------------------------------------------------- F4 (slice; 1,000 playoffs are heavy)

describe("F4 slice: whole playoffs", () => {
  it.each(Array.from({ length: F4_SLICE }, (_, i) => i))("playoff %i: 13 postseason games, none tied, one champion, phase complete", (i) => {
    const s0 = { ...r1, seed: F_SEED + 1000 + i };
    const run = value(simPlayoffsTo(s0, data, kit, TITLE_ROUND + 1));
    expect(run.stopped).toBe(false);
    expect(run.failed).toBeNull();
    const s = run.state;
    expect(s.phase).toBe("complete");
    expect(s.season.playoffs.games).toHaveLength(13);
    expect(s.season.playoffs.results).toHaveLength(13);
    expect(spy.calls).toHaveLength(13);
    for (const c of spy.calls) {
      expect(c.setup.gameType).toBe("postseason");
      expect(c.record.final.score.home).not.toBe(c.record.final.score.away);
    }
    for (const r of s.season.playoffs.results) expect(r.score.home).not.toBe(r.score.away);
    const b = value(bracket(s, data));
    const title = s.season.playoffs.results.at(-1) as SeasonResult;
    expect(b.champion).toBe(winnerOf(title));
    // The regular season is untouched: playoff games are never counted in standings.
    expect(value(standings(s, data)).gamesCounted).toBe(s.season.schedule.length);
    expect(openRound(s)).toBeNull();
  });

  it("nothing more can be played once the phase is complete", () => {
    const done = deepFreeze(value(simPlayoffsTo(r1, data, kit, TITLE_ROUND + 1)).state);
    const before = JSON.stringify(done);
    const r = simRound(done, data, kit);
    if (r.ok) expect(r.value.played).toHaveLength(0);
    const title = done.season.playoffs.games.at(-1) as PlayoffGame;
    expect(simPlayoffGame(done, data, kit, title.id).ok).toBe(false);
    expect(JSON.stringify(done)).toBe(before);
  });
});

// ---------------------------------------------------------------- F5

function expectRoundsShape(b: Bracket): void {
  expect(b.rounds.map((r) => r.name)).toEqual([...ROUND_NAMES]);
  expect(b.rounds.map((r) => r.games.length)).toEqual([6, 4, 2, 1]);
}

/** Round 1 of a bracket as pairings, per conference, with the seeds the bracket gives. */
function bracketPairings(b: Bracket, round: number, conference: string | null): Pairing[] {
  const r = b.rounds.find((x) => x.round === round);
  return (r?.games ?? [])
    .filter((g) => g.conference === conference)
    .map((g) => ({ home: g.home as Slot, away: g.away as Slot }));
}

function seedIds(b: Bracket, c: string): TeamId[] {
  return (b.seeds.find((x) => x.conference === c)?.seeds ?? []).map((s) => s.teamId);
}

describe("F5: the bracket in every phase", () => {
  it("draft phase: a bracket from standings' current seeds, provisional (Spec silent on the draft phase; tested as before week 18 ends)", () => {
    const made = deepFreeze(value(createFranchise(data, { seed: F_SEED, userTeam: "T00", draftSlot: "random" })));
    const b = value(bracket(made, data));
    expect(b.provisional).toBe(true);
    expectRoundsShape(b);
    const st = value(standings(made, data));
    expect(b.seeds).toEqual(st.conferences.map((c) => ({ conference: c.conference, seeds: c.seeds })));
    expect(b.champion).toBeNull();
  });

  it("mid-season (week 1 of the real schedule played): provisional, standings' seeds, round 1 paired from them, later rounds unknown", () => {
    // A mid-season state on the drafted franchise's own schedule: week 1 final (hand-made results).
    const week1 = drafted.season.schedule.filter((g) => g.week === 1);
    const results = week1.map((g, k) => fabricated(g, k % 2 === 0 ? g.home : g.away));
    const s: FranchiseState = deepFreeze({ ...drafted, season: { ...drafted.season, results } });
    const b = value(bracket(s, data));
    expect(b.provisional).toBe(true);
    expectRoundsShape(b);
    const st = value(standings(s, data));
    expect(b.seeds).toEqual(st.conferences.map((c) => ({ conference: c.conference, seeds: c.seeds })));
    for (const c of CONFS) {
      const ids = st.conferences.find((x) => x.conference === c)?.seeds.map((x) => x.teamId) as TeamId[];
      expect(keyOf(bracketPairings(b, 1, c))).toEqual(keyOf(specRound1(ids)));
      expect(b.rounds[0]?.byes.filter((y) => y.conference === c).map((y) => [y.teamId, y.seed])).toEqual([[ids[0], 1]]);
    }
    for (const r of b.rounds.slice(1)) for (const g of r.games) {
      expect(g.home).toBeNull();
      expect(g.away).toBeNull();
      expect(g.result).toBeNull();
    }
    expect(b.rounds.at(-1)?.games[0]?.neutralSite).toBe(true);
    for (const r of b.rounds.slice(0, 3)) for (const g of r.games) expect(g.neutralSite).toBe(false);
  });

  it("week 18 with one game left: still provisional and equal to standings' seeds; after it, final and equal to the stored round 1", () => {
    const before = value(bracket(fx.beforeLast, data));
    expect(before.provisional).toBe(true);
    expect(before.seeds).toEqual(value(standings(fx.beforeLast, data)).conferences.map((c) => ({ conference: c.conference, seeds: c.seeds })));
    const after = value(bracket(r1, data));
    expect(after.provisional).toBe(false);
    expectRoundsShape(after);
    const stored = games(r1, 1);
    const listed = after.rounds[0]?.games ?? [];
    expect(listed.map((g) => [g.gameId, g.home?.teamId, g.away?.teamId]).sort()).toEqual(stored.map((g) => [g.id, g.home, g.away]).sort());
    for (const g of listed) {
      expect(g.result).toBeNull();
      expect((g.home as Slot).seed).toBeLessThan((g.away as Slot).seed);
    }
  });

  it("through a whole playoff, after every game: results match the stored ones, coming rounds match what is created next, the champion at the end", () => {
    let s = r1;
    let checked = 0;
    while (s.phase === "playoffs") {
      const open = openPlayoffGames(s);
      const next = value(simPlayoffGame(s, data, kit, (open[0] as PlayoffGame).id)).state;
      s = next;
      const b = value(bracket(s, data));
      expect(b.provisional).toBe(false);
      expectRoundsShape(b);
      const byId = new Map(s.season.playoffs.results.map((r) => [r.gameId, r]));
      const listed = b.rounds.flatMap((r) => r.games);
      // Every stored game is listed, in its round, with its teams and (when final) its result.
      for (const g of s.season.playoffs.games) {
        const l = listed.find((x) => x.gameId === g.id);
        expect(l, g.id).toBeDefined();
        expect(b.rounds.find((r) => r.games.includes(l as (typeof listed)[number]))?.round).toBe(g.round);
        expect([l?.home?.teamId, l?.away?.teamId]).toEqual([g.home, g.away]);
        const r = byId.get(g.id);
        if (r === undefined) expect(l?.result).toBeNull();
        else expect(l?.result).toEqual({ score: r.score, winner: winnerOf(r), overtime: r.overtime });
      }
      // No listed result the state does not hold.
      for (const l of listed) if (l.result !== null) expect(byId.has(l.gameId as string)).toBe(true);
      checked++;
    }
    expect(checked).toBe(13);
    expect(s.phase).toBe("complete");
    const b = value(bracket(s, data));
    expect(b.champion).toBe(winnerOf(s.season.playoffs.results.at(-1) as SeasonResult));
    expect(b.seeds.map((c) => seedIds(b, c.conference))).toEqual([EXPECTED_SEEDS[FOUNDERS], EXPECTED_SEEDS[FRONTIER]]);
  });

  it("a coming round in the bracket, once known, is the round the code creates", () => {
    // Every round 1 result in by hand, so no code path has created round 2 yet: the bracket must
    // already list it, and it must be what the code creates when the same round ends through play.
    // The code's round 2: away teams win by hand, the last game is played for real.
    const r2 = finishRound(r1, data, kit, (g) => g.away);
    // The same round 1 winners, all by hand: the bracket must list the same round 2.
    const winners = new Map(r2.season.playoffs.results.map((r) => [r.gameId, winnerOf(r)]));
    const steered = inject(r1, winners);
    expect(steered.season.playoffs.games.every((g) => g.round === 1)).toBe(true);
    const b = value(bracket(steered, data));
    for (const c of CONFS) expect(keyOf(bracketPairings(b, 2, c))).toEqual(keyOf(storedPairings(r2, 2, c)));
  });

  it("the bracket of the same state is the same whatever order a round's games were played in", () => {
    const ids = games(r1, 1).map((g) => g.id);
    let a = r1;
    for (const id of ids) a = value(simPlayoffGame(a, data, kit, id)).state;
    let z = r1;
    for (const id of [...ids].reverse()) z = value(simPlayoffGame(z, data, kit, id)).state;
    expect(z).toEqual(a);
    expect(value(bracket(z, data))).toEqual(value(bracket(a, data)));
  });
});

// ---------------------------------------------------------------- the user's playoff game through the session

describe("the user's playoff game through startSession and answerSession (scriptedBot seat)", () => {
  it("round 1: the user's team (T00, seed 1) has a bye: nothing to play (Spec silent on the form; null or a typed error)", () => {
    const u = userPlayoffGame(r1, data, kit);
    if (u.ok) expect(u.value).toBeNull();
    else expect(u.ok).toBe(false);
  });

  it("round 2: played through the session with the regular kit, handed in, stored as the user's", () => {
    const r2 = deepFreeze(finishRound(r1, data, kit, (g) => g.home));
    expect(openRound(r2)).toBe(2);
    const u = value(userPlayoffGame(r2, data, kit)) as UserPlayoffGame;
    expect(u).not.toBeNull();
    expect(u.game.round).toBe(2);
    expect(u.game.home).toBe("T00");
    expect(u.side).toBe("home");
    expect(u.setup.gameType).toBe("postseason");
    expect(homeEdge(u.kit)).toEqual(homeEdge(kit));
    const played = playSession(u.setup, u.kit, u.side, scriptedBot(F_SEED));
    expect(played.session.request).toBeNull();
    const record = sessionRecord(played.session, u.setup, u.kit);
    expect(record.final.phase).toBe("final");
    expect(record.final.score.home).not.toBe(record.final.score.away);
    const s = value(completeUserPlayoffGame(r2, data, record));
    const r = s.season.playoffs.results.find((x) => x.gameId === u.game.id) as SeasonResult;
    expect(r.playedBy).toBe("user");
    expect(r.score).toEqual(record.final.score);
    expect(r.seed).toBe(u.setup.seed);
    // The round stays open for the other games; simming the rest opens round 3.
    expect(openRound(s)).toBe(2);
    const rest = value(simRound(s, data, kit)).state;
    expect(openRound(rest)).toBe(3);
    // The same record handed in again: refused, no change.
    const before = JSON.stringify(s);
    const again = completeUserPlayoffGame(s, data, record);
    expect(again.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("the default simRound leaves the user's game open, includeUser plays it", () => {
    const r2 = finishRound(r1, data, kit, (g) => g.home);
    const others = value(simRound(r2, data, kit)).state;
    expect(openRound(others)).toBe(2);
    expect(openPlayoffGames(others).map((g) => g.home)).toEqual(["T00"]);
    const all = value(simRound(r2, data, kit, { includeUser: true })).state;
    expect(openRound(all)).toBe(3);
  });

  it("a record that is not the user's game is refused with no change: wrong seed, and a regular-season game type", () => {
    const r2 = deepFreeze(finishRound(r1, data, kit, (g) => g.home));
    const u = value(userPlayoffGame(r2, data, kit)) as UserPlayoffGame;
    const before = JSON.stringify(r2);
    const other = { ...u.setup, seed: u.setup.seed + 1 };
    const wrongSeed = sessionRecord(playSession(other, u.kit, u.side, scriptedBot(1)).session, other, u.kit);
    expect(errorCode(completeUserPlayoffGame(r2, data, wrongSeed))).toBe("badRecord");
    const regular = { ...u.setup, gameType: "regularSeason" as const };
    const wrongType = sessionRecord(playSession(regular, u.kit, u.side, scriptedBot(2)).session, regular, u.kit);
    expect(errorCode(completeUserPlayoffGame(r2, data, wrongType))).toBe("badRecord");
    expect(JSON.stringify(r2)).toBe(before);
  });

  it("the title game: userPlayoffGame hands back a kit with home field zeroed; played through the session it completes the franchise", () => {
    // Steer T00 to the title game: hand-made wins for T00, home teams elsewhere.
    const pick = (g: PlayoffGame): TeamId => (g.home === "T00" || g.away === "T00" ? "T00" : g.home);
    let s = r1;
    for (let round = 1; round < TITLE_ROUND; round++) {
      // The real game of each round must not be T00's (it is steered): pick the last game not T00's.
      const open = openPlayoffGames(s);
      const real = [...open].reverse().find((g) => g.home !== "T00" && g.away !== "T00") as PlayoffGame;
      s = finishRound(s, data, kit, pick, real.id);
    }
    expect(openRound(s)).toBe(TITLE_ROUND);
    deepFreeze(s);
    const u = value(userPlayoffGame(s, data, kit)) as UserPlayoffGame;
    expect(u.game.round).toBe(TITLE_ROUND);
    expect([u.game.home, u.game.away]).toContain("T00");
    expect(u.game.home).toBe("T00"); // even season: the Founders champion is listed home
    expect(u.setup.gameType).toBe("postseason");
    expect(homeEdge(u.kit)).toEqual({ ratingEdge: 0, crowdNoise: 0 });
    const played = playSession(u.setup, u.kit, u.side, scriptedBot(F_SEED + 1));
    expect(played.session.request).toBeNull();
    const record = sessionRecord(played.session, u.setup, u.kit);
    const done = value(completeUserPlayoffGame(s, data, record));
    expect(done.phase).toBe("complete");
    const b = value(bracket(done, data));
    expect(b.champion).toBe(winnerOf({ home: u.game.home, away: u.game.away, score: record.final.score }));
    const last = done.season.playoffs.results.at(-1) as SeasonResult;
    expect(last.gameId).toBe(u.game.id);
    expect(last.playedBy).toBe("user");
    expect(last.score).toEqual(record.final.score);
  });
});

// ---------------------------------------------------------------- typed errors outside the playoffs

describe("playoff play outside the playoffs", () => {
  it("in the regular season: simRound, simPlayoffsTo and userPlayoffGame refuse with no change", () => {
    const before = JSON.stringify(fx.beforeLast);
    expect(simRound(fx.beforeLast, data, kit).ok).toBe(false);
    expect(simPlayoffsTo(fx.beforeLast, data, kit, TITLE_ROUND + 1).ok).toBe(false);
    expect(userPlayoffGame(fx.beforeLast, data, kit).ok).toBe(false);
    expect(JSON.stringify(fx.beforeLast)).toBe(before);
  });

  it("a game of a round that is not open is refused", () => {
    const r2 = finishRound(r1, data, kit, (g) => g.home);
    const r1game = games(r2, 1)[0] as PlayoffGame;
    expect(simPlayoffGame(r2, data, kit, r1game.id).ok).toBe(false);
  });
});
