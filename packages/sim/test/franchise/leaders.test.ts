// M4 season stats, S2.1 to S2.3 (docs/specs/m4-season-stats.md): the passer rating, the leader lists
// against a separate sort on made-up lines with ties, and the passer minimum. S2.4, through the
// worker, is packages/app/test/season-stats.spec.test.ts.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseState, LeaderList, LeaderStat, SeasonResult, StoredSeasonLine } from "../../../shared/src/franchise";
import { leagueLeaders, passerRating, ratingMinimum, teamSeasonStats } from "../../src/franchise";
import { shippedData, value } from "./spec-support";
import { allAiDraft } from "./support";

const data = shippedData();
let base: FranchiseState;
/** 200 rostered players of the drafted league, in id order. */
let ids: string[];
const teamOf = (id: string): string => (Object.entries(base.rosters).find(([, xs]) => xs.includes(id)) as [string, unknown])[0];

beforeAll(() => {
  base = allAiDraft(data, 9101);
  ids = Object.values(base.rosters).flat().sort().slice(0, 200);
});

const line = (groups: { passing?: number[]; rushing?: number[]; receiving?: number[]; defense?: number[]; kicking?: number[]; punting?: number[] }, starts = 1): StoredSeasonLine => ({
  starts,
  totals: [groups.passing ?? [], groups.rushing ?? [], groups.receiving ?? [], groups.defense ?? [], groups.kicking ?? [], groups.punting ?? []],
});
/** The drafted league with these lines and the first `weeks` weeks final. */
const withLines = (lines: Record<string, StoredSeasonLine>, weeks = 1, linesFrom?: number): FranchiseState => ({
  ...base,
  season: { ...base.season, results: base.season.schedule.filter((g) => g.week <= weeks).map((g) => ({ gameId: g.id, week: g.week, home: g.home, away: g.away }) as SeasonResult) },
  lines,
  ...(linesFrom === undefined ? {} : { linesFrom }),
});
const list = (s: FranchiseState, stat: LeaderStat): LeaderList => leagueLeaders(s).lists.find((l) => l.stat === stat) as LeaderList;

describe("S2.1: the passer rating", () => {
  const rate = (completions: number, attempts: number, yards: number, touchdowns: number, interceptions: number): number | null => passerRating({ completions, attempts, yards, touchdowns, interceptions });
  it("the source's example, a perfect line, the worst line, and no attempts", () => {
    expect(rate(343, 502, 4643, 45, 6)).toBe(122.5);
    expect(rate(20, 20, 300, 4, 0)).toBe(158.3);
    expect(rate(0, 20, 0, 0, 4)).toBe(0);
    expect(rate(0, 0, 0, 0, 0)).toBeNull();
  });

  it("an exact half rounds up: 7 of 15 for 129 yards, 1 TD and 1 INT is 71.25", () => {
    expect(rate(7, 15, 129, 1, 1)).toBe(71.3);
  });

  it("every line up to 30 attempts matches the formula in exact fractions", () => {
    const wrong: string[] = [];
    let halves = 0;
    for (let A = 1; A <= 30; A++)
      for (let C = 0; C <= A; C += 1 + (A % 3))
        for (let Y = -5; Y <= 14 * A; Y += 7)
          for (const [T, I] of [[0, 0], [1, 1], [2, 0], [0, 3], [4, 1]] as const) {
            // Over 1000 x A: C/A - 0.3, times 5, is (5000C - 1500A) / 1000A, and so on.
            const a = BigInt(A);
            const held = (n: number): bigint => (n < 0 ? 0n : BigInt(n) > 2375n * a ? 2375n * a : BigInt(n));
            const sum = held(5000 * C - 1500 * A) + held(250 * Y - 750 * A) + held(20000 * T) + held(2375 * A - 25000 * I);
            // Tenths of a rating: sum / (1000A) / 6 x 1000 = sum / 6A.
            const d = 6n * a;
            if ((2n * sum) % d === 0n && ((2n * sum) / d) % 2n === 1n) halves++;
            const want = Number((2n * sum + d) / (2n * d)) / 10;
            if (rate(C, A, Y, T, I) !== want) wrong.push(`${C}/${A} ${Y} ${T} ${I}: ${rate(C, A, Y, T, I)} not ${want}`);
          }
    expect(wrong).toEqual([]);
    expect(halves).toBeGreaterThan(20);
  });
});

describe("S2.2: every list equals a separate sort", () => {
  // Where each list's number sits in a stored line, by the spec's column table.
  const WHERE: Readonly<Record<Exclude<LeaderStat, "passerRating">, readonly [number, number]>> = {
    passingYards: [0, 2], passingTouchdowns: [0, 3], rushingYards: [1, 1], rushingTouchdowns: [1, 2], catches: [2, 1], receivingYards: [2, 2],
    receivingTouchdowns: [2, 3], tackles: [3, 0], sacks: [3, 1], interceptions: [3, 2], fieldGoalsMade: [4, 0],
  };

  function check(s: FranchiseState): void {
    const { lists } = leagueLeaders(s);
    expect(lists.map((l) => l.stat)).toEqual(["passingYards", "passingTouchdowns", "passerRating", "rushingYards", "rushingTouchdowns", "catches", "receivingYards", "receivingTouchdowns", "tackles", "sacks", "interceptions", "fieldGoalsMade"]);
    for (const l of lists) {
      const all = Object.entries(s.lines ?? {}).flatMap(([id, x]): [string, number][] => {
        if (l.stat !== "passerRating") return [[id, x.totals[WHERE[l.stat][0]]?.[WHERE[l.stat][1]] ?? 0]];
        const [c = 0, a = 0, y = 0, t = 0, i = 0] = x.totals[0] ?? [];
        return a < 14 ? [] : [[id, passerRating({ completions: c, attempts: a, yards: y, touchdowns: t, interceptions: i }) as number]];
      });
      // Selection by hand: the highest value left, its lowest id first, one player at a time.
      const left = new Map(all.filter(([, v]) => v > 0));
      const want: [number, string, number][] = [];
      let placed = 0;
      while (left.size > 0) {
        const top = Math.max(...left.values());
        const tied = [...left].filter(([, v]) => v === top).map(([id]) => id).sort();
        for (const id of tied) {
          want.push([placed + 1, id, top]);
          left.delete(id);
        }
        placed += tied.length;
      }
      expect(l.rows.map((r) => [r.rank, r.playerId, r.value]), l.stat).toEqual(want.slice(0, 5));
      expect(l.moreTied, l.stat).toBe(want.slice(5).filter(([, , v]) => v === want[4]?.[2]).length);
      for (const r of l.rows) expect(r).toMatchObject({ name: base.players.find((p) => p.id === r.playerId)?.name, position: base.players.find((p) => p.id === r.playerId)?.position, teamId: teamOf(r.playerId) });
    }
  }

  it("lines with few distinct values, so ties fall everywhere", () => {
    for (const spread of [2, 4, 40]) {
      const n = (i: number, k: number): number => ((i * 7919 + k * 104729) % 1009) % spread;
      check(withLines(Object.fromEntries(ids.map((id, i) => [id, line({
        passing: [10 + n(i, 1), 13 + (i % 3) + n(i, 1), 100 + 10 * n(i, 2), n(i, 3), n(i, 4), 0, 0],
        rushing: [5, n(i, 5) - 1, n(i, 6), 4],
        receiving: [9, n(i, 7), n(i, 8) - 1, n(i, 9), 3],
        defense: [n(i, 10), n(i, 11), n(i, 12), 0, 0],
        kicking: [n(i, 13), 50, 20, 0, 0],
      })]))));
    }
  });

  it("a tie for 1st, and one for 5th with three more level, said by hand", () => {
    const sacks = [9, 9, 8, 7.5, 7, 7, 7, 7, 3].map((x) => x * 2);
    const s = withLines(Object.fromEntries(sacks.map((x, i) => [ids[i] as string, line({ defense: [0, x, 0, 0, 0] })])));
    const l = list(s, "sacks");
    expect(l.rows.map((r) => [r.rank, r.playerId])).toEqual([[1, ids[0]], [1, ids[1]], [3, ids[2]], [4, ids[3]], [5, ids[4]]]);
    expect(l.moreTied).toBe(3);
    check(s);
  });

  it("nobody at zero or below is listed, and an empty season gives twelve empty lists", () => {
    const s = withLines({ [ids[0] as string]: line({ rushing: [3, -4, 0, 1], receiving: [2, 0, 0, 0, 0] }) });
    for (const l of leagueLeaders(s).lists) expect(l).toMatchObject({ rows: [], moreTied: 0 });
    expect(leagueLeaders(base)).toMatchObject({ from: null, kept: true });
    expect(leagueLeaders(base).lists).toHaveLength(12);
  });

  it("ratings tie on the shown decimal", () => {
    // 64.583 and 64.585 before rounding: level at 64.6.
    const s = withLines({ [ids[0] as string]: line({ passing: [1000, 2000, 11200, 60, 60, 0, 0] }), [ids[1] as string]: line({ passing: [1000, 2000, 11201, 60, 60, 0, 0] }) });
    const rows = list(s, "passerRating").rows;
    expect(rows.map((r) => r.rank)).toEqual([1, 1]);
    expect(rows.map((r) => r.playerId)).toEqual([ids[0], ids[1]]);
  });

  it("an exact half ties with the rating it rounds up to, and the row's line shows the same number", () => {
    // 71.25, and 1,000 of 2,000 for 14,405 yards, 60 TD, 60 INT: 71.26 before rounding.
    const s = withLines({ [ids[0] as string]: line({ passing: [1000, 2000, 14405, 60, 60, 0, 0] }), [ids[1] as string]: line({ passing: [7, 15, 129, 1, 1, 0, 0] }) });
    const rows = list(s, "passerRating").rows;
    expect(rows.map((r) => [r.rank, r.playerId, r.value, r.line.passing?.rating])).toEqual([[1, ids[0], 71.3, 71.3], [1, ids[1], 71.3, 71.3]]);
  });

  it("a line names its columns: long only with something to be the longest of, the punting average worked out", () => {
    const id = ids[0] as string;
    const s = withLines({ [id]: line({ passing: [0, 0, 0, 0, 0, 2, 11], receiving: [2, 0, 0, 0, 0], kicking: [0, 1, 0, 2, 2], punting: [4, 190] }, 7) });
    const got = value(teamSeasonStats(s, teamOf(id)));
    expect(got).toStrictEqual({
      teamId: teamOf(id),
      from: null,
      kept: true,
      players: {
        [id]: {
          starts: 7,
          passing: { completions: 0, attempts: 0, yards: 0, touchdowns: 0, interceptions: 0, sacked: 2, sackYards: 11, rating: null },
          receiving: { targets: 2, catches: 0, yards: 0, touchdowns: 0 },
          kicking: { fieldGoalsMade: 0, fieldGoalAttempts: 1, extraPointsMade: 2, extraPointAttempts: 2 },
          punting: { punts: 4, yards: 190, average: 47.5 },
        },
      },
    });
  });
});

describe("S2.3: the passer minimum", () => {
  it("is 224 after 17 counted games and 14 after one", () => {
    expect(ratingMinimum(17)).toBe(224);
    expect(ratingMinimum(1)).toBe(14);
  });

  it.each([[1, undefined, 14], [18, undefined, 224], [18, 18, 14]] as const)("weeks 1 to %i final, counted from %s: %i attempts is in, one short is out", (weeks, from, min) => {
    const [a, b] = [ids[0] as string, ids[1] as string];
    const s = withLines({ [a]: line({ passing: [min, min, 500, 1, 0, 0, 0] }), [b]: line({ passing: [min - 1, min - 1, 500, 1, 0, 0, 0] }) }, weeks, from);
    expect(list(s, "passerRating").rows.map((r) => r.playerId)).toEqual([a]);
    // The minimum is the rating's only: both are listed for yards.
    expect(list(s, "passingYards").rows).toHaveLength(2);
  });
});
