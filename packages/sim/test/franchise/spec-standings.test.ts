// Milestone D of docs/specs/m4-franchise-core.md (D1 to D6), from the spec's "Standings and
// tiebreakers (D)" prose and criteria and the NFL procedure it cites (source 4). Every fixture is
// hand-made on a hand-made league (spec-season-support.ts fixtureTeams): T00 to T03 Founders North,
// T04 to T07 South, T08 to T11 East, T12 to T15 West, T16 to T31 Frontier. A club with no game has
// percentage 0. Games are written [home, away, home points, away points, home TDs, away TDs]; the
// helper puts each in the first week neither team has played. The worked numbers are in the comments.
// The 200-season runs of D6 and D7 are in test/franchise/spec-schedule-standings.heavy.test.ts.

import { describe, expect, it } from "vitest";
import type {
  FranchiseData,
  GameResult,
  Placed,
  Standings,
  StandingsSource,
  TeamId,
  TeamStanding,
} from "../../../shared/src/franchise";
import { parseFranchiseData } from "../../../shared/src/franchise-schema";
import { standings } from "../../src/franchise";
import {
  D6_SLICE_FIRST_SEED,
  D6_SLICE_SEASONS,
  fixtureTeams,
  orderKey,
  orderProblems,
  results,
  shuffle,
  simulatedSeason,
  source,
} from "./spec-season-support";
import type { G } from "./spec-season-support";
import { gameData, prng, rawFiles, shippedData, value } from "./spec-support";

const data = shippedData();
const TEAMS = fixtureTeams();
const SEED = 4242;

function run(
  games: readonly G[],
  d: FranchiseData = data,
  seed = SEED,
): Standings {
  return value(standings(source(seed, TEAMS, results(games)), d));
}
function divisionOrder(
  s: Standings,
  conference: string,
  division: string,
): readonly Placed[] {
  return (
    s.divisions.find(
      (d) => d.conference === conference && d.division === division,
    )?.order ?? []
  );
}
const ids = (xs: readonly Placed[]): TeamId[] => xs.map((p) => p.teamId);
const confOrder = (s: Standings, conference = "founders"): readonly Placed[] =>
  s.conferences.find((c) => c.conference === conference)?.order ?? [];
const north = (s: Standings): readonly Placed[] =>
  divisionOrder(s, "founders", "North");
const step = (p: Placed | undefined): string =>
  p === undefined
    ? "missing"
    : p.decidedBy.by === "record"
      ? "record"
      : `${p.decidedBy.kind}/${p.decidedBy.clubs}/${p.decidedBy.step}`;
const find = (xs: readonly Placed[], id: TeamId): Placed | undefined =>
  xs.find((p) => p.teamId === id);
const before = (xs: readonly Placed[], a: TeamId, b: TeamId): boolean =>
  ids(xs).indexOf(a) >= 0 && ids(xs).indexOf(a) < ids(xs).indexOf(b);

// Recurring pieces. "split": A and B (T00, T01) beat each other at home 20-10, so head-to-head is
// 1-1 and nets 0. "beatC" and "loseD": both beat T02 20-10 and both lose to T03 20-10.
const split = (a: string, b: string): G[] => [
  [a, b, 20, 10],
  [b, a, 20, 10],
];
const beatC: G[] = [
  ["T00", "T02", 20, 10],
  ["T01", "T02", 20, 10],
];
const loseD: G[] = [
  ["T03", "T00", 20, 10],
  ["T03", "T01", 20, 10],
];

// ---------------------------------------------------------------- D1

describe("D1: records, percentage, points, division and conference records, games back, streak, seeds", () => {
  // Weeks as the helper places them: the four lists are weeks 1 to 4.
  const games: G[] = [
    // week 1
    ["T00", "T01", 24, 17],
    ["T02", "T03", 10, 10],
    ["T04", "T05", 30, 20],
    ["T06", "T07", 14, 21],
    ["T08", "T09", 28, 7],
    ["T10", "T11", 3, 6],
    ["T12", "T13", 17, 13],
    ["T14", "T15", 20, 27],
    // week 2
    ["T04", "T00", 13, 21],
    ["T01", "T02", 20, 23],
    ["T03", "T16", 0, 35],
    ["T05", "T06", 12, 16],
    ["T07", "T08", 17, 10],
    ["T09", "T10", 7, 14],
    ["T11", "T12", 20, 24],
    ["T13", "T14", 31, 30],
    ["T15", "T17", 0, 3],
    // week 3
    ["T02", "T00", 14, 10],
    ["T01", "T03", 7, 7],
    ["T05", "T09", 10, 3],
    ["T10", "T11", 21, 14],
    ["T15", "T13", 20, 24],
    ["T04", "T06", 20, 17],
    ["T07", "T19", 28, 14],
    ["T20", "T08", 13, 6],
    ["T18", "T12", 10, 7],
    // week 4
    ["T10", "T09", 17, 9],
  ];
  const res = results(games);
  const at = (week: number): Standings =>
    value(
      standings(
        source(
          SEED,
          TEAMS,
          res.filter((r) => r.week <= week),
        ),
        data,
      ),
    );
  const team = (s: Standings, id: TeamId): TeamStanding =>
    s.teams.find((t) => t.teamId === id) as TeamStanding;

  it("the fixture is in the weeks the comments say", () => {
    expect(res.map((r) => r.week)).toEqual([
      ...Array(8).fill(1),
      ...Array(9).fill(2),
      ...Array(9).fill(3),
      4,
    ]);
  });

  // [id, W, L, T, PF, PA, division W-L-T, conference W-L-T, games back, streak]
  type Row = [
    TeamId,
    number,
    number,
    number,
    number,
    number,
    [number, number, number],
    [number, number, number],
    number,
    string,
  ];
  const end: Row[] = [
    ["T00", 2, 1, 0, 55, 44, [1, 1, 0], [2, 1, 0], 0.5, "L1"],
    ["T01", 0, 2, 1, 44, 54, [0, 2, 1], [0, 2, 1], 2, "T1"],
    ["T02", 2, 0, 1, 47, 40, [2, 0, 1], [2, 0, 1], 0, "W2"],
    ["T03", 0, 1, 2, 17, 52, [0, 0, 2], [0, 0, 2], 1.5, "T1"],
    ["T04", 2, 1, 0, 63, 58, [2, 0, 0], [2, 1, 0], 1, "W1"],
    ["T05", 1, 2, 0, 42, 49, [0, 2, 0], [1, 2, 0], 2, "W1"],
    ["T06", 1, 2, 0, 47, 53, [1, 2, 0], [1, 2, 0], 2, "L1"],
    ["T07", 3, 0, 0, 66, 38, [1, 0, 0], [2, 0, 0], 0, "W3"],
    ["T08", 1, 2, 0, 44, 37, [1, 0, 0], [1, 1, 0], 1.5, "L2"],
    ["T09", 0, 4, 0, 26, 69, [0, 3, 0], [0, 4, 0], 3, "L4"],
    ["T10", 3, 1, 0, 55, 36, [3, 1, 0], [3, 1, 0], 0, "W3"],
    ["T11", 1, 2, 0, 40, 48, [1, 1, 0], [1, 2, 0], 1.5, "L2"],
    ["T12", 2, 1, 0, 48, 43, [1, 0, 0], [2, 0, 0], 0, "L1"],
    ["T13", 2, 1, 0, 68, 67, [2, 1, 0], [2, 1, 0], 0, "W2"],
    ["T14", 0, 2, 0, 50, 58, [0, 2, 0], [0, 2, 0], 1.5, "L2"],
    ["T15", 1, 2, 0, 47, 47, [1, 1, 0], [1, 1, 0], 1, "L2"],
    ["T16", 1, 0, 0, 35, 0, [0, 0, 0], [0, 0, 0], 0, "W1"],
  ];

  const check = (s: Standings, row: Row): void => {
    const [id, w, l, t, pf, pa, div, conf, gb, streak] = row;
    const x = team(s, id);
    expect({
      id,
      w: x.wins,
      l: x.losses,
      t: x.ties,
      games: x.games,
      pf: x.pointsFor,
      pa: x.pointsAgainst,
      net: x.netPoints,
    }).toEqual({ id, w, l, t, games: w + l + t, pf, pa, net: pf - pa });
    expect(x.pct, `${id} pct`).toBeCloseTo(
      w + l + t === 0 ? 0 : (w + t / 2) / (w + l + t),
      12,
    );
    expect(
      [x.divisionRecord.wins, x.divisionRecord.losses, x.divisionRecord.ties],
      `${id} division`,
    ).toEqual(div);
    expect(
      [
        x.conferenceRecord.wins,
        x.conferenceRecord.losses,
        x.conferenceRecord.ties,
      ],
      `${id} conference`,
    ).toEqual(conf);
    expect(x.gamesBack, `${id} games back`).toBe(gb);
    expect(
      x.streak === null ? "none" : `${x.streak.kind}${x.streak.length}`,
      `${id} streak`,
    ).toBe(streak);
  };

  it("at the end: every value matches the hand count, a tie counted as half a win and half a loss", () => {
    const s = at(4);
    expect(s.gamesCounted).toBe(27);
    for (const row of end) check(s, row);
    expect(team(s, "T02").pct).toBeCloseTo(2.5 / 3, 12);
    expect(team(s, "T03").pct).toBeCloseTo(1 / 3, 12);
    const none = team(s, "T31");
    expect([
      none.wins,
      none.losses,
      none.ties,
      none.games,
      none.pct,
      none.streak,
    ]).toEqual([0, 0, 0, 0, 0, null]);
  });

  it("at the end: division orders and the current seeds", () => {
    const s = at(4);
    expect(ids(divisionOrder(s, "founders", "North"))).toEqual([
      "T02",
      "T00",
      "T03",
      "T01",
    ]);
    // T06 and T05 are 1-2: T06 won their game.
    expect(ids(divisionOrder(s, "founders", "South"))).toEqual([
      "T07",
      "T04",
      "T06",
      "T05",
    ]);
    expect(step(find(divisionOrder(s, "founders", "South"), "T06"))).toBe(
      "division/twoClubs/headToHead",
    );
    // T08 and T11 are 1-2 and did not meet: division record 1-0 against 1-1.
    expect(ids(divisionOrder(s, "founders", "East"))).toEqual([
      "T10",
      "T08",
      "T11",
      "T09",
    ]);
    expect(step(find(divisionOrder(s, "founders", "East"), "T08"))).toBe(
      "division/twoClubs/divisionRecord",
    );
    // T12 and T13 are 2-1: T12 won their game.
    expect(ids(divisionOrder(s, "founders", "West"))).toEqual([
      "T12",
      "T13",
      "T15",
      "T14",
    ]);
    const seeds =
      s.conferences.find((c) => c.conference === "founders")?.seeds ?? [];
    expect(seeds).toHaveLength(7);
    // Division winners by record: T07 1.000, T02 .833, T10 .750, T12 .667.
    expect(
      seeds.slice(0, 4).map((x) => [x.seed, x.teamId, x.divisionWinner]),
    ).toEqual([
      [1, "T07", true],
      [2, "T02", true],
      [3, "T10", true],
      [4, "T12", true],
    ]);
    // The three other .667 clubs take 5 to 7 (their order is a three-club tiebreak, not asserted here).
    expect(seeds.slice(4).map((x) => x.seed)).toEqual([5, 6, 7]);
    expect(new Set(seeds.slice(4).map((x) => x.teamId))).toEqual(
      new Set(["T00", "T04", "T13"]),
    );
    expect(seeds.slice(4).every((x) => !x.divisionWinner)).toBe(true);
  });

  it("mid-season after week 1 and after week 2", () => {
    const w1 = at(1);
    expect(w1.gamesCounted).toBe(8);
    check(w1, ["T00", 1, 0, 0, 24, 17, [1, 0, 0], [1, 0, 0], 0, "W1"]);
    check(w1, ["T01", 0, 1, 0, 17, 24, [0, 1, 0], [0, 1, 0], 1, "L1"]);
    check(w1, ["T02", 0, 0, 1, 10, 10, [0, 0, 1], [0, 0, 1], 0.5, "T1"]);
    check(w1, ["T16", 0, 0, 0, 0, 0, [0, 0, 0], [0, 0, 0], 0, "none"]);
    const w2 = at(2);
    check(w2, ["T00", 2, 0, 0, 45, 30, [1, 0, 0], [2, 0, 0], 0, "W2"]);
    check(w2, ["T01", 0, 2, 0, 37, 47, [0, 2, 0], [0, 2, 0], 2, "L2"]);
    check(w2, ["T02", 1, 0, 1, 33, 30, [1, 0, 1], [1, 0, 1], 0.5, "W1"]);
    check(w2, ["T03", 0, 1, 1, 10, 45, [0, 0, 1], [0, 0, 1], 1.5, "L1"]);
    expect(ids(north(w2))).toEqual(["T00", "T02", "T03", "T01"]);
    // T00, T07 and T12 are the founders' 2-0 clubs: they are seeds 1 to 3 in some order.
    expect(
      new Set(
        w2.conferences
          .find((c) => c.conference === "founders")
          ?.seeds.slice(0, 3)
          .map((x) => x.teamId),
      ),
    ).toEqual(new Set(["T00", "T07", "T12"]));
  });
});

// ---------------------------------------------------------------- D2

describe("D2: each two-club division step decides with every earlier step level (A = T00, B = T01)", () => {
  const cases: [string, G[]][] = [
    // A beat B. A 1-1 (lost to T16), B 1-1 (beat T17).
    [
      "headToHead",
      [
        ["T00", "T01", 20, 10],
        ["T16", "T00", 20, 10],
        ["T01", "T17", 20, 10],
      ],
    ],
    // Split. A beat T02 and lost to T16; B lost to T03 and beat T17. Both 2-2; division A 2-1, B 1-2.
    [
      "divisionRecord",
      [
        ...split("T00", "T01"),
        ["T00", "T02", 20, 10],
        ["T03", "T01", 20, 10],
        ["T01", "T17", 20, 10],
        ["T16", "T00", 20, 10],
      ],
    ],
    // Split, both beat T02, both lose to T03 (division 2-2 each). Common T04: A beat it, B lost to it.
    // A lost to T16, B beat T17 (not common). Both 3-3. Common games (T02, T03, T04): A 2-1, B 1-2.
    [
      "commonGames",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 20, 10],
        ["T04", "T01", 20, 10],
        ["T16", "T00", 20, 10],
        ["T01", "T17", 20, 10],
      ],
    ],
    // Split, beatC, loseD. A beat T04 (conference) and lost to T16; B beat T17 and lost to T05 (conference).
    // Common games (T02, T03) 1-1 each. Conference A 3-2, B 2-3.
    [
      "conferenceRecord",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 20, 10],
        ["T16", "T00", 20, 10],
        ["T01", "T17", 20, 10],
        ["T05", "T01", 20, 10],
      ],
    ],
    // Split, beatC, loseD. A beat T04, lost to T05; B beat T06, lost to T07 (all conference). T04 also beat T16.
    // Conference 3-3 each. Strength of victory: A's T04 is 1-1, B's T06 0-1.
    [
      "strengthOfVictory",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 20, 10],
        ["T05", "T00", 20, 10],
        ["T01", "T06", 20, 10],
        ["T07", "T01", 20, 10],
        ["T04", "T16", 20, 10],
      ],
    ],
    // As above, but T16 beat T07 instead: victories level (T04, T06 0-1); schedule A's T05 1-0, B's T07 1-1.
    [
      "strengthOfSchedule",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 20, 10],
        ["T05", "T00", 20, 10],
        ["T01", "T06", 20, 10],
        ["T07", "T01", 20, 10],
        ["T16", "T07", 20, 10],
      ],
    ],
    // Split, beatC, loseD; A beat T04 30-10, B beat T05 20-10 (both 0-1). A PF 90, B 80, both PA 70: A's
    // points-scored rank is better, points-allowed rank the same.
    [
      "conferenceRank",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 30, 10],
        ["T01", "T05", 20, 10],
      ],
    ],
    // Split, beatC; A lost to T03 30-10, B 20-10; A beat T04 30-10, B beat T05 20-10. A PF 90 PA 80, B PF 80
    // PA 70. Founders: PF ranks A 1, B 2; PA ranks A 16, B 15: 17 each. League: T16 85-0 T17 puts T16's 85
    // between B and A in points scored only (T17's 85 allowed is above both): A 1 + 31 = 32, B 3 + 30 = 33.
    [
      "leagueRank",
      [
        ...split("T00", "T01"),
        ...beatC,
        ["T03", "T00", 30, 10],
        ["T03", "T01", 20, 10],
        ["T00", "T04", 30, 10],
        ["T01", "T05", 20, 10],
        ["T16", "T17", 85, 0],
      ],
    ],
    // Split, loseD. A beat T02 30-10 and T04 20-10; B beat T02 20-10 and T05 30-10. PF 90 and PA 70 each
    // (ranks level). Net in common games (T02, T03): A +10, B 0.
    [
      "commonNetPoints",
      [
        ...split("T00", "T01"),
        ["T00", "T02", 30, 10],
        ["T01", "T02", 20, 10],
        ...loseD,
        ["T00", "T04", 20, 10],
        ["T01", "T05", 30, 10],
      ],
    ],
    // Split, beatC, loseD. A beat T04 30-15, B beat T05 20-10. A PF 90 PA 75, B PF 80 PA 70: PF ranks 1 and 2,
    // PA ranks 16 and 15 (founders) and 32 and 31 (league): level. Common net 0 each. Net A +15, B +10.
    [
      "netPoints",
      [
        ...split("T00", "T01"),
        ...beatC,
        ...loseD,
        ["T00", "T04", 30, 15],
        ["T01", "T05", 20, 10],
      ],
    ],
    // Every score the same for A and B; A scored 3 touchdowns against T02, B 2. Net touchdowns A +1, B 0.
    [
      "netTouchdowns",
      [
        ["T00", "T01", 20, 10, 2, 1],
        ["T01", "T00", 20, 10, 2, 1],
        ["T00", "T02", 20, 10, 3, 1],
        ["T01", "T02", 20, 10, 2, 1],
        ["T03", "T00", 20, 10, 2, 1],
        ["T03", "T01", 20, 10, 2, 1],
      ],
    ],
    // Mirror images on every step.
    ["coinToss", [...split("T00", "T01"), ...beatC, ...loseD]],
  ];

  it("the cases are the shipped two-club division list, in order", () => {
    expect(cases.map(([name]) => name)).toEqual(
      data.playoffs.tiebreakers.division.twoClubs.map((s) => s.name),
    );
  });

  for (const [name, games] of cases) {
    it(`${name}`, () => {
      const order = north(run(games));
      const a = ids(order).indexOf("T00");
      const b = ids(order).indexOf("T01");
      const winner = name === "coinToss" ? (a < b ? "T00" : "T01") : "T00";
      const loser = winner === "T00" ? "T01" : "T00";
      expect(ids(order).indexOf(loser), ids(order).join(" ")).toBe(
        ids(order).indexOf(winner) + 1,
      );
      expect(step(find(order, winner))).toBe(`division/twoClubs/${name}`);
    });
  }
});

describe("D2: each two-club wild-card step decides with every earlier step level (A = T00 North, B = T04 South, division winners)", () => {
  const cases: [string, G[]][] = [
    // A beat B; A lost to T16, B beat T17.
    [
      "headToHead",
      [
        ["T00", "T04", 20, 10],
        ["T16", "T00", 20, 10],
        ["T04", "T17", 20, 10],
      ],
    ],
    // Split. A beat T08 and lost to T16; B beat T17 and lost to T09. Conference A 2-1, B 1-2.
    [
      "conferenceRecord",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 20, 10],
        ["T16", "T00", 20, 10],
        ["T04", "T17", 20, 10],
        ["T09", "T04", 20, 10],
      ],
    ],
    // Split (conference 1-1 each). Four common opponents T16 to T19: A 3-1, B 2-2. A lost to T20, B beat T21: 4-3 each.
    [
      "commonGames",
      [
        ...split("T00", "T04"),
        ["T00", "T16", 20, 10],
        ["T00", "T17", 20, 10],
        ["T00", "T18", 20, 10],
        ["T19", "T00", 20, 10],
        ["T04", "T16", 20, 10],
        ["T04", "T17", 20, 10],
        ["T18", "T04", 20, 10],
        ["T19", "T04", 20, 10],
        ["T20", "T00", 20, 10],
        ["T04", "T21", 20, 10],
      ],
    ],
    // Split; A beat T08, lost to T09; B beat T10, lost to T11 (conference 2-2 each, no common opponent).
    // T08 also beat T16: A's victory T08 is 1-1, B's T10 0-1.
    [
      "strengthOfVictory",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 20, 10],
        ["T09", "T00", 20, 10],
        ["T04", "T10", 20, 10],
        ["T11", "T04", 20, 10],
        ["T08", "T16", 20, 10],
      ],
    ],
    // As above, but T16 beat T11: victories level, schedule A's T09 1-0, B's T11 1-1.
    [
      "strengthOfSchedule",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 20, 10],
        ["T09", "T00", 20, 10],
        ["T04", "T10", 20, 10],
        ["T11", "T04", 20, 10],
        ["T16", "T11", 20, 10],
      ],
    ],
    // Split; A beat T08 30-10, B beat T09 20-10; A lost to T16, B to T17, both 20-10. PF A 70, B 60; PA 60 each.
    [
      "conferenceRank",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 30, 10],
        ["T04", "T09", 20, 10],
        ["T16", "T00", 20, 10],
        ["T17", "T04", 20, 10],
      ],
    ],
    // Split; A beat T08 30-10, B beat T09 20-10; A lost to T16 30-10, B to T17 20-10. A PF 70 PA 70, B PF 60 PA 60.
    // Founders ranks: A 1 + 16, B 2 + 15. League: T18 scores 65 (between, in points scored only); T19 allows
    // 65 + 10 = 75 (above both). A 1 + 31 = 32, B 3 + 30 = 33.
    [
      "leagueRank",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 30, 10],
        ["T04", "T09", 20, 10],
        ["T16", "T00", 30, 10],
        ["T17", "T04", 20, 10],
        ["T18", "T19", 65, 0],
        ["T20", "T19", 10, 0],
      ],
    ],
    // Split; A beat T08 30-10 and T16 20-10; B beat T09 20-10 and T17 30-10. PF 80 PA 50 each. Conference net A +20, B +10.
    [
      "conferenceNetPoints",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 30, 10],
        ["T04", "T09", 20, 10],
        ["T00", "T16", 20, 10],
        ["T04", "T17", 30, 10],
      ],
    ],
    // Split; A beat T08 20-10 and T16 30-15; B beat T09 20-10 and T17 20-10. A PF 80 PA 55, B PF 70 PA 50: ranks
    // 1 + 16 and 2 + 15 (founders), 1 + 32 and 2 + 31 (league). Conference net +10 each. Net A +25, B +20.
    [
      "netPoints",
      [
        ...split("T00", "T04"),
        ["T00", "T08", 20, 10],
        ["T04", "T09", 20, 10],
        ["T00", "T16", 30, 15],
        ["T04", "T17", 20, 10],
      ],
    ],
    // Same scores; A scored 3 touchdowns against T08, B 2 against T09.
    [
      "netTouchdowns",
      [
        ["T00", "T04", 20, 10, 2, 1],
        ["T04", "T00", 20, 10, 2, 1],
        ["T00", "T08", 20, 10, 3, 1],
        ["T04", "T09", 20, 10, 2, 1],
      ],
    ],
    [
      "coinToss",
      [...split("T00", "T04"), ["T00", "T08", 20, 10], ["T04", "T09", 20, 10]],
    ],
  ];

  it("the cases are the shipped two-club wild-card list, in order", () => {
    expect(cases.map(([name]) => name)).toEqual(
      data.playoffs.tiebreakers.wildCard.twoClubs.map((s) => s.name),
    );
  });

  for (const [name, games] of cases) {
    it(`${name}`, () => {
      const s = run(games);
      expect(north(s)[0]?.teamId).toBe("T00");
      expect(divisionOrder(s, "founders", "South")[0]?.teamId).toBe("T04");
      const order = confOrder(s);
      const a = ids(order).indexOf("T00");
      const b = ids(order).indexOf("T04");
      const winner = name === "coinToss" ? (a < b ? "T00" : "T04") : "T00";
      const loser = winner === "T00" ? "T04" : "T00";
      expect(ids(order).indexOf(loser), ids(order).join(" ")).toBe(
        ids(order).indexOf(winner) + 1,
      );
      expect(step(find(order, winner))).toBe(`wildCard/twoClubs/${name}`);
    });
  }

  it("two clubs of one division in the wild-card order use the division steps", () => {
    // T03 wins North. A (T00) and B (T01) are 2-2 and split. Division steps: division record A 2-1
    // (beat T02), B 1-2 (lost to T03) -> A. Wild-card steps would go to B: conference 2-2 each, no
    // common opponent, and strength of victory A's T02 0-1 against B's T05 1-2.
    const s = run([
      ...split("T00", "T01"),
      ["T00", "T02", 20, 10],
      ["T04", "T00", 20, 10],
      ["T01", "T05", 20, 10],
      ["T03", "T01", 20, 10],
      ["T05", "T16", 20, 10],
      ["T17", "T05", 20, 10],
    ]);
    expect(ids(north(s))).toEqual(["T03", "T00", "T01", "T02"]);
    expect(
      before(confOrder(s), "T00", "T01"),
      ids(confOrder(s)).join(" "),
    ).toBe(true);
    expect(step(find(confOrder(s), "T00"))).toBe(
      "division/twoClubs/divisionRecord",
    );
  });
});

// ---------------------------------------------------------------- D3

describe("D3: three clubs", () => {
  it("a step that separates the top club restarts the other two at step 1 (division)", () => {
    // A beat B, B beat C, C beat A: head-to-head 1-1 each. A beat T03; T03 beat B and C. A lost to T16,
    // B beat T17, C beat T18: all 2-2. Division A 2-1, B 1-2, C 1-2: A advances. B and C restart:
    // B beat C. Had they gone on to common games (T00, T03) instead, C (1-1) would beat B (0-2).
    const s = run([
      ["T00", "T01", 20, 10],
      ["T01", "T02", 20, 10],
      ["T02", "T00", 20, 10],
      ["T00", "T03", 20, 10],
      ["T03", "T01", 20, 10],
      ["T03", "T02", 20, 10],
      ["T16", "T00", 20, 10],
      ["T01", "T17", 20, 10],
      ["T02", "T18", 20, 10],
    ]);
    expect(ids(north(s))).toEqual(["T03", "T00", "T01", "T02"]);
    expect(step(find(north(s), "T00"))).toBe(
      "division/threeOrMore/divisionRecord",
    );
    expect(step(find(north(s), "T01"))).toBe("division/twoClubs/headToHead");
  });

  it("a step that drops one club restarts the other two at step 1 (division)", () => {
    // Head-to-head cycle as above. A and B beat T03, T03 beat C; A lost to T17, B to T18, C beat T16:
    // all 2-2. Division A 2-1, B 2-1, C 1-2: C drops. A and B restart: A beat B. Going on to common
    // games (T02, T03) instead, B (2-0) would beat A (1-1).
    const s = run([
      ["T00", "T01", 20, 10],
      ["T01", "T02", 20, 10],
      ["T02", "T00", 20, 10],
      ["T00", "T03", 20, 10],
      ["T01", "T03", 20, 10],
      ["T03", "T02", 20, 10],
      ["T17", "T00", 20, 10],
      ["T18", "T01", 20, 10],
      ["T02", "T16", 20, 10],
    ]);
    expect(ids(north(s))).toEqual(["T00", "T01", "T02", "T03"]);
    expect(step(find(north(s), "T00"))).toBe("division/twoClubs/headToHead");
  });

  it("a wild-card tie across divisions first reduces each division to its top club", () => {
    // Non-winners at 2-2: T00 and T01 (North, T02 won it) and T04 (South, T05 won it). T00 beat T01,
    // so T00 ranks above T01 in the division. Reduced: T00 against T04: no meeting, conference .500
    // each, no common opponent, strength of victory T00 (T01 2-2, T17 0-1) over T04 (T10, T19 both
    // 0-1). Then T01 against T04: conference T01 2-1 over T04 1-1. Unreduced, T01's conference record
    // (.667, the best of the three) would have put it first.
    const s = run([
      ["T00", "T01", 20, 10],
      ["T16", "T00", 20, 10],
      ["T00", "T17", 20, 10],
      ["T02", "T00", 20, 10],
      ["T01", "T08", 20, 10],
      ["T01", "T09", 20, 10],
      ["T18", "T01", 20, 10],
      ["T04", "T10", 20, 10],
      ["T05", "T04", 20, 10],
      ["T04", "T19", 20, 10],
      ["T20", "T04", 20, 10],
    ]);
    expect(ids(north(s)).slice(0, 3)).toEqual(["T02", "T00", "T01"]);
    expect(divisionOrder(s, "founders", "South")[0]?.teamId).toBe("T05");
    const order = ids(confOrder(s));
    const trio = order.filter((id) => ["T00", "T01", "T04"].includes(id));
    expect(trio, order.join(" ")).toEqual(["T00", "T01", "T04"]);
    expect(step(find(confOrder(s), "T00"))).toBe(
      "wildCard/twoClubs/strengthOfVictory",
    );
  });

  it("wild card: head-to-head applies as a sweep (one club beat each of the others)", () => {
    // Winners T00, T04, T08 at 2-2. T00 beat T04 and T08; T04 beat T08.
    const s = run([
      ["T00", "T04", 20, 10],
      ["T00", "T08", 20, 10],
      ["T16", "T00", 20, 10],
      ["T17", "T00", 20, 10],
      ["T04", "T08", 20, 10],
      ["T18", "T04", 20, 10],
      ["T04", "T19", 20, 10],
      ["T08", "T20", 20, 10],
      ["T08", "T21", 20, 10],
    ]);
    const order = confOrder(s);
    expect(ids(order).slice(0, 3)).toEqual(["T00", "T04", "T08"]);
    expect(step(find(order, "T00"))).toBe(
      "wildCard/threeOrMore/headToHeadSweep",
    );
    expect(step(find(order, "T04"))).toBe("wildCard/twoClubs/headToHead");
  });

  it("wild card: head-to-head without a sweep does not apply", () => {
    // Winners T00 (North), T04 (South), T08 (East) at 2-2; West's best is 1-2. T00 beat T04, T04 beat
    // T08, T00 and T08 did not meet: no sweep. Among the three games A is 1-0, so a plain head-to-head
    // would put T00 first. Conference: T00 1-1, T04 1-2, T08 2-1: T08 advances. Then T00 beat T04.
    const s = run([
      ["T00", "T04", 20, 10],
      ["T13", "T00", 20, 10],
      ["T16", "T00", 20, 10],
      ["T00", "T17", 20, 10],
      ["T04", "T08", 20, 10],
      ["T14", "T04", 20, 10],
      ["T04", "T20", 20, 10],
      ["T08", "T12", 20, 10],
      ["T08", "T15", 20, 10],
      ["T21", "T08", 20, 10],
      ["T18", "T13", 20, 10],
      ["T19", "T13", 20, 10],
      ["T22", "T14", 20, 10],
      ["T23", "T14", 20, 10],
    ]);
    const order = confOrder(s);
    expect(ids(order).slice(0, 3), ids(order).join(" ")).toEqual([
      "T08",
      "T00",
      "T04",
    ]);
    expect(step(find(order, "T08"))).toBe(
      "wildCard/threeOrMore/conferenceRecord",
    );
    expect(step(find(order, "T00"))).toBe("wildCard/twoClubs/headToHead");
  });

  it("wild card: common games need at least four", () => {
    // Winners T00 and T04 split (conference 1-1 each). Common opponents T16, T17, T18 (three): T00 3-0,
    // T04 2-1, which would decide for T00. T00 lost to T21, T04 beat T20 (who beat T22 and T23): 4-2
    // each. With the minimum the step is skipped and strength of victory decides: T00 5-7 (.417) against
    // T04 6-7 (.462).
    const s = run([
      ...split("T00", "T04"),
      ["T00", "T16", 20, 10],
      ["T00", "T17", 20, 10],
      ["T00", "T18", 20, 10],
      ["T21", "T00", 20, 10],
      ["T04", "T16", 20, 10],
      ["T04", "T17", 20, 10],
      ["T18", "T04", 20, 10],
      ["T04", "T20", 20, 10],
      ["T20", "T22", 20, 10],
      ["T20", "T23", 20, 10],
    ]);
    const order = confOrder(s);
    expect(before(order, "T04", "T00"), ids(order).join(" ")).toBe(true);
    expect(step(find(order, "T04"))).toBe(
      "wildCard/twoClubs/strengthOfVictory",
    );
  });
});

// ---------------------------------------------------------------- D4

describe("D4: the step lists are data", () => {
  // The D2 strength-of-victory fixture, plus T07 beating T16 and T17: victories favor A (T04 1-1
  // against T06 0-1), schedule favors B (T04 + T05 = 2-1 against T06 + T07 = 3-1).
  const games: G[] = [
    ...split("T00", "T01"),
    ...beatC,
    ...loseD,
    ["T00", "T04", 20, 10],
    ["T05", "T00", 20, 10],
    ["T01", "T06", 20, 10],
    ["T07", "T01", 20, 10],
    ["T04", "T16", 20, 10],
    ["T07", "T16", 20, 10],
    ["T07", "T17", 20, 10],
  ];

  function swapped(): FranchiseData {
    const raw = rawFiles();
    const playoffs = structuredClone(raw.playoffs) as {
      tiebreakers: { division: { twoClubs: { name: string }[] } };
    };
    const list = playoffs.tiebreakers.division.twoClubs;
    const i = list.findIndex((s) => s.name === "strengthOfVictory");
    const j = list.findIndex((s) => s.name === "strengthOfSchedule");
    [list[i], list[j]] = [
      list[j] as { name: string },
      list[i] as { name: string },
    ];
    return parseFranchiseData({ ...raw, playoffs }, gameData());
  }

  it("shipped order: strength of victory first, A ahead", () => {
    const order = north(run(games));
    expect(before(order, "T00", "T01")).toBe(true);
    expect(step(find(order, "T00"))).toBe(
      "division/twoClubs/strengthOfVictory",
    );
  });

  it("with the two steps swapped in playoffs.json, strength of schedule decides and B is ahead", () => {
    const order = north(run(games, swapped()));
    expect(before(order, "T01", "T00")).toBe(true);
    expect(step(find(order, "T01"))).toBe(
      "division/twoClubs/strengthOfSchedule",
    );
  });
});

// ---------------------------------------------------------------- D5

describe("D5: coin toss", () => {
  const two: G[] = [...split("T00", "T01"), ...beatC, ...loseD];
  // A perfect three-way tie: T00, T01, T02 beat each other in a cycle by the same score.
  const three: G[] = [
    ["T00", "T01", 20, 10],
    ["T01", "T02", 20, 10],
    ["T02", "T00", 20, 10],
  ];
  const winnerOf = (src: StandingsSource): TeamId =>
    north(value(standings(src, data)))[0]?.teamId as TeamId;
  const twoWinner = (src: StandingsSource): TeamId => {
    const o = ids(north(value(standings(src, data))));
    return o.indexOf("T00") < o.indexOf("T01") ? "T00" : "T01";
  };

  for (const [label, games, size, pick] of [
    ["two clubs", two, 2, twoWinner],
    ["three clubs", three, 3, winnerOf],
  ] as const) {
    it(`${label}: the same seed and tied clubs give the same winner in any input order`, () => {
      const res = results(games);
      const s = value(standings(source(SEED, TEAMS, res), data));
      const top =
        label === "two clubs"
          ? (find(north(s), twoWinner(source(SEED, TEAMS, res))) as Placed)
          : (north(s)[0] as Placed);
      expect(step(top)).toBe(
        `division/${size === 2 ? "twoClubs" : "threeOrMore"}/coinToss`,
      );
      const want = pick(source(SEED, TEAMS, res));
      const rand = prng(3);
      for (let k = 0; k < 10; k++)
        expect(
          pick(source(SEED, shuffle(TEAMS, rand), shuffle(res, rand))),
          `shuffle ${k}`,
        ).toBe(want);
    });

    it(`${label}: a different seed can give a different winner`, () => {
      const res = results(games);
      const winners = new Set<TeamId>();
      for (let seed = 1; seed <= 120; seed++)
        winners.add(pick(source(seed, TEAMS, res)));
      expect(winners.size).toBe(size);
    });
  }
});

// ---------------------------------------------------------------- D6 slice

describe(`D6 slice: ${D6_SLICE_SEASONS} simulated seasons, total and stable orders`, () => {
  it("shuffling the input order of teams and results never changes a division order, a conference order or a seed, at week 9 and at the end", () => {
    for (
      let seed = D6_SLICE_FIRST_SEED;
      seed < D6_SLICE_FIRST_SEED + D6_SLICE_SEASONS;
      seed++
    ) {
      const full = simulatedSeason(data, seed);
      for (const lastWeek of [9, 18]) {
        const src: StandingsSource = {
          ...full,
          season: {
            ...full.season,
            results: full.season.results.filter(
              (r: GameResult) => r.week <= lastWeek,
            ),
          },
        };
        const s = value(standings(src, data));
        expect(
          orderProblems(s, data, src.teams),
          `seed ${seed} week ${lastWeek}`,
        ).toEqual([]);
        const key = orderKey(s);
        const rand = prng(seed);
        for (let k = 0; k < 3; k++) {
          const shuffled = value(
            standings(
              {
                ...src,
                teams: shuffle(src.teams, rand),
                season: {
                  ...src.season,
                  results: shuffle(src.season.results, rand),
                },
              },
              data,
            ),
          );
          expect(
            orderKey(shuffled),
            `seed ${seed} week ${lastWeek} shuffle ${k}`,
          ).toBe(key);
        }
      }
    }
  });
});
