// M4 milestone D: standings and tiebreakers on hand-made results (D1 to D5), worked out by hand in
// the comments. The league is the shipped 32-team one: T00 to T03 are Founders North, T04 to T07
// Founders South, T08 to T11 Founders East, T12 to T15 Founders West, T16 to T31 the Frontier
// Conference. A club with no game has percentage 0, so it is never level with one that has played.

import { describe, expect, it } from "vitest";
import type { FranchiseData, GameResult, PlaceReason, Standings, TiebreakStep } from "../../../shared/src/franchise";
import { playoffsSchema } from "../../../shared/src/franchise-schema";
import { leagueTeams, standings } from "../../src/franchise/index";
import { coinToss } from "../../src/franchise/tiebreak";
import { randomSeason, orderKey } from "../../../../scripts/franchise/standings-report";
import { loadFranchiseData, must, readJson } from "./support";

const data = loadFranchiseData();
const SEED = 7;
const teams = must(leagueTeams(data, SEED));

let n = 0;
/** One game: home, away, their scores and touchdown counts (0 when left out). */
function g(week: number, home: string, away: string, hs: number, as: number, htd = 0, atd = 0): GameResult {
  n++;
  return { gameId: `G${n}`, week, home, away, score: { home: hs, away: as }, touchdowns: { home: htd, away: atd } };
}

function run(results: GameResult[], d: FranchiseData = data, seed = SEED): Standings {
  return must(standings({ seed, teams, season: { index: 0, results } }, d));
}

const north = (s: Standings) => s.divisions.find((d) => d.conference === "founders" && d.division === "North")?.order ?? [];
const founders = (s: Standings) => s.conferences.find((c) => c.conference === "founders")?.seeds ?? [];
const step = (r: PlaceReason | undefined): string => (r === undefined ? "none" : r.by === "record" ? "record" : `${r.kind}.${r.clubs}.${r.step}`);

describe("D2: two-club division steps (A = T00 and B = T01, Founders North)", () => {
  // Each fixture leaves A and B level on percentage and on every earlier step; the step named decides.
  const cases: [string, string, GameResult[]][] = [
    // A 1-1, B 1-1. A beat B.
    ["headToHead", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T04", 10, 0), g(3, "T05", "T00", 10, 0)]],
    // Split. A beat C (division) and lost to T16; B beat T04 and lost to T17. Division A 2-1, B 1-1.
    ["divisionRecord", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T02", 10, 0), g(4, "T01", "T04", 10, 0), g(5, "T16", "T00", 10, 0), g(6, "T17", "T01", 10, 0)]],
    // Split. Common opponent T04: A beat it, B lost to it. A lost to T16, B beat T17.
    ["commonGames", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T04", 10, 0), g(4, "T04", "T01", 10, 0), g(5, "T16", "T00", 10, 0), g(6, "T01", "T17", 10, 0)]],
    // Split, no common opponent. A beat T04 (conference) and lost to T16; B beat T17 and lost to T05 (conference). Conference A 2-1, B 1-2.
    ["conferenceRecord", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T04", 10, 0), g(4, "T16", "T00", 10, 0), g(5, "T01", "T17", 10, 0), g(6, "T05", "T01", 10, 0)]],
    // Split, all others Frontier. A beat T16 (1-1, it beat T20), B beat T17 (0-1). SOV A 3-3, B 2-3.
    ["strengthOfVictory", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T16", 10, 0), g(4, "T18", "T00", 10, 0), g(5, "T01", "T17", 10, 0), g(6, "T19", "T01", 10, 0), g(7, "T16", "T20", 10, 0)]],
    // As above but T16 0-1 like T17; A lost to T18 (2-0, it beat T21), B to T19 (1-0). SOS A 6-5, B 5-6.
    ["strengthOfSchedule", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T16", 10, 0), g(4, "T18", "T00", 10, 0), g(5, "T01", "T17", 10, 0), g(6, "T19", "T01", 10, 0), g(7, "T18", "T21", 10, 0)]],
    // Same shape, A scores more: PF A 70, B 40, PA both 40. Founders ranks: A 1 + x, B 2 + x.
    ["conferenceRank", "T00", [g(1, "T00", "T01", 20, 10), g(2, "T01", "T00", 20, 10), g(3, "T00", "T16", 40, 0), g(4, "T18", "T00", 10, 0), g(5, "T01", "T17", 10, 0), g(6, "T19", "T01", 10, 0)]],
    // A PF 31 PA 21, B PF 21 PA 12. Founders: PF 1 and 2, PA 16 and 15 (14 clubs on 0): 17 each.
    // League: PF 1 and 2; PA 32 and 30 (26 on 0, T17 and T19 on 1, T18 on 10, T16 on 20). B 32, A 33: B.
    ["leagueRank", "T01", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T16", 20, 0), g(4, "T17", "T00", 11, 1), g(5, "T01", "T18", 10, 0), g(6, "T19", "T01", 2, 1)]],
    // Same PF and PA (30, 30). Common opponent T04: A won by 20, B by 10. Non-common losses make up the difference.
    ["commonNetPoints", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T04", 20, 0), g(4, "T01", "T04", 10, 0), g(5, "T16", "T00", 20, 0), g(6, "T17", "T01", 20, 10)]],
    // A PF 41 PA 15, B PF 15 PA 11; no other club's PF or PA falls between theirs. Both ranks sum alike; net A 26, B 4.
    ["netPoints", "T00", [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T16", 30, 0), g(4, "T17", "T00", 5, 1), g(5, "T01", "T18", 5, 0), g(6, "T19", "T01", 1, 0)]],
    // Identical scores; A's 6 against T16 was a touchdown, B's 6 against T17 two field goals.
    ["netTouchdowns", "T00", [g(1, "T00", "T01", 14, 7, 2, 1), g(2, "T01", "T00", 14, 7, 2, 1), g(3, "T00", "T16", 6, 0, 1, 0), g(4, "T18", "T00", 3, 0), g(5, "T01", "T17", 6, 0), g(6, "T19", "T01", 3, 0)]],
  ];
  for (const [name, winner, results] of cases) {
    it(`${name} decides`, () => {
      const order = north(run(results));
      expect(order[0]?.teamId).toBe(winner);
      expect(step(order[0]?.decidedBy)).toBe(`division.twoClubs.${name}`);
      expect(step(order[1]?.decidedBy)).toBe(`division.twoClubs.${name}`);
    });
  }
  it("coinToss decides a perfect split, and its winner is the coin toss's", () => {
    const order = north(run([g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0)]));
    expect(step(order[0]?.decidedBy)).toBe("division.twoClubs.coinToss");
    expect(order[0]?.teamId).toBe(coinToss(SEED, 0, ["T00", "T01"]));
  });
});

describe("D2: two-club wild-card steps (A = T00 North and B = T04 South, both division winners, seeded by the wild-card steps)", () => {
  const cases: [string, string, GameResult[]][] = [
    ["headToHead", "T00", [g(1, "T00", "T04", 10, 0), g(2, "T16", "T00", 10, 0), g(3, "T04", "T17", 10, 0)]],
    // Never met. A beat T08 (conference), lost to T16; B beat T17, lost to T09 (conference). T09 also loses twice, so it does not top them.
    ["conferenceRecord", "T00", [g(1, "T00", "T08", 10, 0), g(2, "T16", "T00", 10, 0), g(3, "T04", "T17", 10, 0), g(4, "T09", "T04", 10, 0), g(5, "T26", "T09", 10, 0), g(6, "T27", "T09", 10, 0)]],
    // Four common opponents T16 to T19: A 3-1, B 2-2. A lost to T21, B beat T20. No conference game: that step is skipped.
    [
      "commonGames",
      "T00",
      [g(1, "T00", "T16", 10, 0), g(2, "T00", "T17", 10, 0), g(3, "T00", "T18", 10, 0), g(4, "T19", "T00", 10, 0), g(5, "T21", "T00", 10, 0), g(1, "T04", "T16", 10, 0), g(2, "T04", "T17", 10, 0), g(3, "T18", "T04", 10, 0), g(4, "T19", "T04", 10, 0), g(5, "T04", "T20", 10, 0)],
    ],
    ["strengthOfVictory", "T00", [g(1, "T00", "T16", 10, 0), g(2, "T18", "T00", 10, 0), g(3, "T04", "T17", 10, 0), g(4, "T19", "T04", 10, 0), g(5, "T16", "T20", 10, 0)]],
    ["strengthOfSchedule", "T00", [g(1, "T00", "T16", 10, 0), g(2, "T18", "T00", 10, 0), g(3, "T04", "T17", 10, 0), g(4, "T19", "T04", 10, 0), g(5, "T18", "T21", 10, 0)]],
    ["conferenceRank", "T00", [g(1, "T00", "T16", 40, 0), g(2, "T18", "T00", 10, 0), g(3, "T04", "T17", 10, 0), g(4, "T19", "T04", 10, 0)]],
    // A PF 31 PA 11, B PF 21 PA 2: founders sums 17 each. T24 scores 25 on T25, so league PF ranks are 1 and 3: A 31, B 32.
    ["leagueRank", "T00", [g(1, "T00", "T16", 30, 0), g(2, "T17", "T00", 11, 1), g(3, "T04", "T18", 20, 0), g(4, "T19", "T04", 2, 1), g(5, "T24", "T25", 25, 0)]],
    // Same PF and PA (20, 20), both 1-0 in the conference: A beat T08 by 20, B beat T09 by 10.
    ["conferenceNetPoints", "T00", [g(1, "T00", "T08", 20, 0), g(2, "T16", "T00", 20, 0), g(3, "T04", "T09", 10, 0), g(4, "T17", "T04", 20, 10)]],
    // A PF 30 PA 3, B PF 10 PA 1; nobody else's PF above 10 or PA in [1, 3).
    ["netPoints", "T00", [g(1, "T00", "T16", 30, 0), g(2, "T17", "T00", 3, 0), g(3, "T04", "T18", 10, 0), g(4, "T19", "T04", 1, 0)]],
    ["netTouchdowns", "T00", [g(1, "T00", "T16", 6, 0, 1, 0), g(2, "T18", "T00", 3, 0), g(3, "T04", "T17", 6, 0), g(4, "T19", "T04", 3, 0)]],
  ];
  for (const [name, winner, results] of cases) {
    it(`${name} decides seed 1`, () => {
      const seeds = founders(run(results));
      expect(seeds[0]?.teamId).toBe(winner);
      expect(seeds[0]?.divisionWinner).toBe(true);
      expect(step(seeds[0]?.decidedBy)).toBe(`wildCard.twoClubs.${name}`);
    });
  }
  it("coinToss decides identical records", () => {
    const seeds = founders(run([g(1, "T00", "T16", 6, 0), g(2, "T04", "T17", 6, 0)]));
    expect(step(seeds[0]?.decidedBy)).toBe("wildCard.twoClubs.coinToss");
    expect(seeds[0]?.teamId).toBe(coinToss(SEED, 0, ["T00", "T04"]));
  });
});

describe("D3: three or more clubs", () => {
  it("a step that separates one club restarts the other two at step 1 of the two-club list", () => {
    // A, B, C each 2-2 and 1-1 among themselves (A beat B, B beat C, C beat A). A also beat D: division A 2-1, B 1-1, C 1-1.
    // A advances on division record. Restarted, B beat C head to head. Had the three-club list gone on, common
    // games (opponent A: B 0-1, C 1-0) would have put C second.
    const order = north(run([g(1, "T00", "T01", 10, 0), g(2, "T01", "T02", 10, 0), g(3, "T02", "T00", 10, 0), g(4, "T00", "T03", 10, 0), g(5, "T16", "T00", 10, 0), g(6, "T01", "T17", 10, 0), g(7, "T18", "T01", 10, 0), g(8, "T02", "T19", 10, 0), g(9, "T20", "T02", 10, 0)]));
    expect(order.map((p) => p.teamId)).toEqual(["T00", "T01", "T02", "T03"]);
    expect(step(order[0]?.decidedBy)).toBe("division.threeOrMore.divisionRecord");
    expect(step(order[1]?.decidedBy)).toBe("division.twoClubs.headToHead");
  });

  it("a wild-card tie first reduces each division to its best-placed club", () => {
    // T01 and T05 win North and South at 3-0. A (T00), C (T02) and B (T04) are 2-2. C beat A, so C is above A in North.
    // A has the best conference record of the three (2-1 against C's 1-1), but only C goes on, and C beats B on
    // strength of victory (B has no conference game and no common opponent with C).
    const results = [
      ...["T20", "T21", "T22"].map((o, i) => g(1 + i, "T01", o, 10, 0)),
      ...["T23", "T24", "T25"].map((o, i) => g(1 + i, "T05", o, 10, 0)),
      g(4, "T02", "T00", 10, 0), g(5, "T02", "T10", 0, 10), g(6, "T02", "T16", 10, 0), g(7, "T17", "T02", 10, 0),
      g(5, "T00", "T08", 10, 0), g(6, "T00", "T09", 10, 0), g(7, "T18", "T00", 10, 0),
      g(4, "T04", "T19", 10, 0), g(5, "T04", "T26", 10, 0), g(6, "T27", "T04", 10, 0), g(7, "T28", "T04", 10, 0),
    ];
    const s = run(results);
    expect(north(s).map((p) => p.teamId)).toEqual(["T01", "T02", "T00", "T03"]);
    const seeds = founders(s);
    const wild = seeds.filter((x) => !x.divisionWinner);
    expect(wild[0]?.teamId).toBe("T02");
    expect(step(wild[0]?.decidedBy)).toBe("wildCard.twoClubs.strengthOfVictory");
  });

  it("head to head applies only as a sweep in the wild-card case", () => {
    // Division winners T00, T04, T08 at 2-2. T00 beat T04 and T08: a sweep, seed 1.
    const sweep = [g(1, "T00", "T04", 10, 0), g(2, "T00", "T08", 10, 0), g(3, "T16", "T00", 10, 0), g(4, "T17", "T00", 10, 0), g(3, "T04", "T18", 10, 0), g(4, "T04", "T19", 10, 0), g(5, "T20", "T04", 10, 0), g(3, "T08", "T21", 10, 0), g(4, "T08", "T22", 10, 0), g(5, "T23", "T08", 10, 0)];
    const seeds = founders(run(sweep));
    expect(seeds[0]?.teamId).toBe("T00");
    expect(step(seeds[0]?.decidedBy)).toBe("wildCard.threeOrMore.headToHeadSweep");
    // T00 beat T04 but never met T08 (a Frontier win over T29 instead; T08 loses to T30 to stay 2-2): no sweep,
    // and no club lost to each of the others, so head to head decides nothing.
    const none = [...sweep.map((x) => (x.home === "T00" && x.away === "T08" ? { ...x, away: "T29" } : x)), g(6, "T30", "T08", 10, 0)];
    for (const x of founders(run(none)).slice(0, 3)) expect(step(x.decidedBy)).not.toMatch(/headToHead/);
  });

  it("common games count only with at least four each in the wild-card steps", () => {
    // Three common opponents (T16 to T18): A 3-0, B 2-1, so the step is skipped and strength of victory decides.
    const three = [g(1, "T00", "T16", 10, 0), g(2, "T00", "T17", 10, 0), g(3, "T00", "T18", 10, 0), g(4, "T21", "T00", 10, 0), g(1, "T04", "T16", 10, 0), g(2, "T04", "T17", 10, 0), g(3, "T18", "T04", 10, 0), g(4, "T04", "T20", 10, 0)];
    expect(step(founders(run(three))[0]?.decidedBy)).toBe("wildCard.twoClubs.strengthOfVictory");
    // A fourth (both beat T19): A 4-0, B 3-1, and common games decide.
    const four = [...three, g(5, "T00", "T19", 10, 0), g(6, "T04", "T19", 10, 0)];
    const seeds = founders(run(four));
    expect(seeds[0]?.teamId).toBe("T00");
    expect(step(seeds[0]?.decidedBy)).toBe("wildCard.twoClubs.commonGames");
  });
});

describe("D4: the step lists are data", () => {
  it("swapping two steps in the file changes the winner of a fixture built for it", () => {
    // Common opponent T04: A won by 20, B by 10. B has two more net touchdowns.
    const results = [g(1, "T00", "T01", 10, 0), g(2, "T01", "T00", 10, 0), g(3, "T00", "T04", 20, 0), g(4, "T01", "T04", 10, 0, 2, 0), g(5, "T16", "T00", 20, 0), g(6, "T17", "T01", 20, 10)];
    expect(north(run(results))[0]?.teamId).toBe("T00");
    const raw = readJson("data/franchise/playoffs.json") as { tiebreakers: { division: { twoClubs: TiebreakStep[] } } };
    const list = [...raw.tiebreakers.division.twoClubs];
    const i = list.findIndex((s) => s.name === "commonNetPoints");
    const j = list.findIndex((s) => s.name === "netTouchdowns");
    [list[i], list[j]] = [list[j] as TiebreakStep, list[i] as TiebreakStep];
    const playoffs = playoffsSchema.parse({ ...raw, tiebreakers: { ...raw.tiebreakers, division: { ...raw.tiebreakers.division, twoClubs: list } } });
    const order = north(run(results, { ...data, playoffs }));
    expect(order[0]?.teamId).toBe("T01");
    expect(step(order[0]?.decidedBy)).toBe("division.twoClubs.netTouchdowns");
  });

  it("the schema refuses a list without a final coin toss, or with a name twice", () => {
    const raw = readJson("data/franchise/playoffs.json") as { tiebreakers: { wildCard: { twoClubs: TiebreakStep[] } } };
    const wc = raw.tiebreakers.wildCard.twoClubs;
    const bad = (twoClubs: TiebreakStep[]) => playoffsSchema.safeParse({ ...raw, tiebreakers: { ...raw.tiebreakers, wildCard: { ...raw.tiebreakers.wildCard, twoClubs } } }).success;
    expect(bad(wc)).toBe(true);
    expect(bad(wc.slice(0, -1))).toBe(false);
    expect(bad([...wc.slice(-1), ...wc.slice(0, -1)])).toBe(false);
    expect(bad([wc[0] as TiebreakStep, ...wc])).toBe(false);
  });
});

describe("D5: coin toss", () => {
  it("same seed and clubs give the same winner in any order; seeds differ", () => {
    const clubs = ["T03", "T00", "T02", "T01"];
    const w = coinToss(9, 0, clubs);
    expect(coinToss(9, 0, [...clubs].reverse())).toBe(w);
    expect(coinToss(9, 0, ["T00", "T01", "T02", "T03"])).toBe(w);
    const seen = new Set(Array.from({ length: 40 }, (_, s) => coinToss(s, 0, clubs)));
    expect(seen.size).toBeGreaterThan(1);
    expect(new Set(Array.from({ length: 40 }, (_, k) => coinToss(9, k, clubs))).size).toBeGreaterThan(1);
  });
});

describe("D1: records, percentage, games back and streak", () => {
  // North: A (T00), B (T01), C (T02), D (T03).
  // Wk1 A 20-20 B (tie). Wk2 A 24-10 C. Wk3 D 17-14 A. Wk4 A 30-0 T16. Wk2 B 7-3 D. Wk3 T04 21-0 B. Wk4 B 10-6 C.
  const results = [
    g(1, "T00", "T01", 20, 20, 2, 2),
    g(2, "T00", "T02", 24, 10, 3, 1),
    g(3, "T03", "T00", 17, 14, 2, 2),
    g(4, "T00", "T16", 30, 0, 4, 0),
    g(2, "T01", "T03", 7, 3, 1, 0),
    g(3, "T04", "T01", 21, 0, 3, 0),
    g(4, "T01", "T02", 10, 6, 1, 0),
  ];
  const s = run(results);
  const row = (id: string) => s.teams.find((t) => t.teamId === id);

  it("records, percentage with the tie as half, points, touchdowns, division and conference records", () => {
    // A: W C, L D, W T16, T B: 2-1-1, (2 + 0.5) / 4 = 0.625. PF 88, PA 47. TD 11 for, 5 against.
    expect(row("T00")).toMatchObject({ wins: 2, losses: 1, ties: 1, games: 4, pct: 0.625, pointsFor: 88, pointsAgainst: 47, netPoints: 41, touchdownsFor: 11, touchdownsAgainst: 5, divisionRecord: { wins: 1, losses: 1, ties: 1 }, conferenceRecord: { wins: 1, losses: 1, ties: 1 } });
    // B: T A, W D, L T04, W C: 2-1-1. Division 2-0-1, conference 2-1-1.
    expect(row("T01")).toMatchObject({ wins: 2, losses: 1, ties: 1, pct: 0.625, divisionRecord: { wins: 2, losses: 0, ties: 1 }, conferenceRecord: { wins: 2, losses: 1, ties: 1 } });
    expect(row("T16")).toMatchObject({ wins: 0, losses: 1, ties: 0, pct: 0, conferenceRecord: { wins: 0, losses: 0, ties: 0 } });
    expect(row("T31")).toMatchObject({ games: 0, pct: 0, streak: null });
  });

  it("division order, games back and streaks", () => {
    // A and B level at 2-1-1; the tie splits head to head, B's division record 2-0-1 beats A's 1-1-1.
    const order = north(s);
    expect(order.map((p) => p.teamId)).toEqual(["T01", "T00", "T03", "T02"]);
    expect(step(order[0]?.decidedBy)).toBe("division.twoClubs.divisionRecord");
    // D 1-1 (0.5), C 0-2. Games back from B (2-1-1): D ((2-1) + (1-1)) / 2 = 0.5; C ((2-0) + (2-1)) / 2 = 1.5.
    expect(row("T00")?.gamesBack).toBe(0);
    expect(row("T03")?.gamesBack).toBe(0.5);
    expect(row("T02")?.gamesBack).toBe(1.5);
    expect(row("T00")?.streak).toEqual({ kind: "W", length: 1 });
    expect(row("T01")?.streak).toEqual({ kind: "W", length: 1 });
    expect(row("T02")?.streak).toEqual({ kind: "L", length: 2 });
  });

  it("mid-season: after week 1 the tie is the streak and both are 0-0-1", () => {
    const early = run(results.filter((r) => r.week === 1));
    const a = early.teams.find((t) => t.teamId === "T00");
    expect(a).toMatchObject({ wins: 0, losses: 0, ties: 1, pct: 0.5, streak: { kind: "T", length: 1 } });
    expect(early.conferences[0]?.seeds).toHaveLength(7);
  });

  it("a result it cannot count is a typed error", () => {
    const bad = (r: GameResult) => standings({ seed: SEED, teams, season: { index: 0, results: [r] } }, data);
    expect(bad(g(1, "T00", "T00", 1, 0))).toMatchObject({ ok: false, error: { code: "badResult", reason: "sameTeam" } });
    expect(bad(g(1, "T00", "X", 1, 0))).toMatchObject({ ok: false, error: { reason: "unknownTeam" } });
    expect(bad(g(0, "T00", "T01", 1, 0))).toMatchObject({ ok: false, error: { reason: "badWeek" } });
    expect(bad(g(1, "T00", "T01", -1, 0))).toMatchObject({ ok: false, error: { reason: "badScore" } });
    const one = g(1, "T00", "T01", 1, 0);
    expect(standings({ seed: SEED, teams, season: { index: 0, results: [one, one] } }, data)).toMatchObject({ ok: false, error: { reason: "duplicateGame" } });
  });
});

describe("D6 (small slice; the report script runs 200)", () => {
  it("shuffling teams and results never changes an order or a seed", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const src = randomSeason(data, seed);
      const key = orderKey(must(standings(src, data)));
      const rev = { ...src, teams: [...src.teams].reverse(), season: { ...src.season, results: [...src.season.results].reverse() } };
      expect(orderKey(must(standings(rev, data)))).toBe(key);
    }
  });
});
