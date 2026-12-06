// Milestone C of docs/specs/m4-franchise-core.md (C1 to C6), from the spec's "Schedule (C)" prose and
// criteria. Every category is derived from the league structure and the prior places by an
// independent checker (spec-season-support.ts), never from the schedule's own labels alone. The
// 1,000-seed run of C5 with its time budget is in test/franchise/spec-schedule-standings.heavy.test.ts;
// this file runs a slice on its own seeds.

import { describe, expect, it } from "vitest";
import type {
  FranchiseTeam,
  PriorRanks,
  ScheduledGame,
} from "../../../shared/src/franchise";
import {
  firstSeasonRanks,
  generateSchedule,
  priorRanksStream,
  scheduleStream,
} from "../../src/franchise";
import {
  C5_SLICE_FIRST_SEED,
  C5_SLICE_SEEDS,
  checkSchedule,
  randomRanks,
  scheduleFor,
  shuffle,
  structureFor,
} from "./spec-season-support";
import {
  deepFreeze,
  errorCode,
  prng,
  shippedData,
  value,
} from "./spec-support";

const data = shippedData();
const cfg = data.schedule;

describe("schedule data", () => {
  it("has the NFL counts: 18 weeks, 17 games, byes in weeks 5 to 14, an even bye cap", () => {
    expect(cfg.weeks).toBe(18);
    expect(cfg.gamesPerTeam).toBe(17);
    expect(cfg.byes.firstWeek).toBe(5);
    expect(cfg.byes.lastWeek).toBe(14);
    expect(cfg.byes.maxPerWeek % 2).toBe(0);
    expect(cfg.byes.maxPerWeek).toBeLessThanOrEqual(6);
  });
});

describe("C1, C2, C4: one season's schedule", () => {
  for (const seasonIndex of [0, 1, 2, 3, 7]) {
    it(`season ${seasonIndex}: 272 games, every team's 17 by the five rules, the host split and the weeks`, () => {
      const { teams, ranks, games } = scheduleFor(data, 501, seasonIndex);
      expect(games).toHaveLength(272);
      expect(checkSchedule(teams, ranks, games, cfg).problems).toEqual([]);
    });
  }

  it("C1 holds for prior places that are not first-season ranks (a later rollover's input)", () => {
    const rand = prng(17);
    for (let s = 0; s < 8; s++) {
      const { teams } = structureFor(data, 600 + s);
      const ranks = randomRanks(teams, rand);
      const { games } = scheduleFor(data, 600 + s, s, ranks);
      expect(
        checkSchedule(teams, ranks, games, cfg).problems,
        `seed ${600 + s}`,
      ).toEqual([]);
    }
  });

  it("C2: the host conference of the extra games alternates with the season index", () => {
    const hosts = [0, 1, 2, 3, 4, 5].map((s) => {
      const { teams, ranks, games } = scheduleFor(data, 502, s);
      const { extraHosts, problems } = checkSchedule(teams, ranks, games, cfg);
      expect(problems).toEqual([]);
      return [...extraHosts][0];
    });
    for (let s = 1; s < hosts.length; s++)
      expect(hosts[s], `season ${s}`).not.toBe(hosts[s - 1]);
    expect(new Set(hosts)).toEqual(
      new Set(data.league.conferences.map((c) => c.id)),
    );
  });

  it("C4: weeks 1 to 4 and 15 to 18 have 16 games, every team exactly one bye in 5 to 14", () => {
    const { teams, games } = scheduleFor(data, 503, 0);
    for (const w of [1, 2, 3, 4, 15, 16, 17, 18])
      expect(
        games.filter((g) => g.week === w),
        `week ${w}`,
      ).toHaveLength(16);
    for (const t of teams) {
      const weeks = games
        .filter((g) => g.home === t.id || g.away === t.id)
        .map((g) => g.week);
      expect(new Set(weeks).size, t.id).toBe(17);
      const bye = [...Array(18).keys()]
        .map((i) => i + 1)
        .filter((w) => !weeks.includes(w));
      expect(bye).toHaveLength(1);
      expect(bye[0]).toBeGreaterThanOrEqual(5);
      expect(bye[0]).toBeLessThanOrEqual(14);
    }
  });
});

describe("C3: rotations", () => {
  /** Each team's derived rotation divisions for seasons 0 to n - 1, with fresh random prior places per season. */
  function seasonsOf(seed: number, n: number) {
    const rand = prng(seed);
    const { teams } = structureFor(data, seed);
    return Array.from({ length: n }, (_, s) => {
      const ranks = randomRanks(teams, rand);
      const { games } = scheduleFor(data, seed, s, ranks);
      const check = checkSchedule(teams, ranks, games, cfg);
      expect(check.problems, `season ${s}`).toEqual([]);
      return { teams, games, seasons: check.seasons };
    });
  }

  it("every pair of the 32 teams meets at least once in seasons 0 to 3, and in every later window of four", () => {
    const all = seasonsOf(504, 12);
    const teams = all[0]?.teams as FranchiseTeam[];
    for (let start = 0; start + 4 <= all.length; start++) {
      const met = new Set<string>();
      for (const s of all.slice(start, start + 4))
        for (const g of s.games) met.add([g.home, g.away].sort().join("-"));
      const missing: string[] = [];
      for (let i = 0; i < teams.length; i++)
        for (let j = i + 1; j < teams.length; j++)
          if (!met.has([teams[i]?.id, teams[j]?.id].sort().join("-")))
            missing.push(`${teams[i]?.id}-${teams[j]?.id}`);
      expect(missing, `seasons ${start} to ${start + 3}`).toEqual([]);
    }
  });

  it("each rotation returns to its start after its cycle (3, 4, 4) and not before", () => {
    const all = seasonsOf(505, 12);
    const row = (
      s: number,
      key: "conferenceRotation" | "otherRotation" | "extraDivision",
    ): string =>
      JSON.stringify(
        [...(all[s]?.seasons.entries() ?? [])]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([id, x]) => [id, x[key]]),
      );
    for (const [key, cycle] of [
      ["conferenceRotation", 3],
      ["otherRotation", 4],
      ["extraDivision", 4],
    ] as const) {
      for (let s = 0; s + cycle < all.length; s++) {
        expect(row(s + cycle, key), `${key} season ${s}`).toBe(row(s, key));
        for (let k = 1; k < cycle; k++)
          expect(row(s + k, key), `${key} season ${s} + ${k}`).not.toBe(
            row(s, key),
          );
      }
    }
  });
});

describe("C5 slice: seeded schedules never fail", () => {
  it(`${C5_SLICE_SEEDS} seeds x seasons 0 to 3: every schedule valid, none 'noSchedule', deterministic`, () => {
    for (
      let seed = C5_SLICE_FIRST_SEED;
      seed < C5_SLICE_FIRST_SEED + C5_SLICE_SEEDS;
      seed++
    ) {
      for (let s = 0; s < 4; s++) {
        const { teams, structure } = structureFor(data, seed);
        const ranks = firstSeasonRanks(teams, priorRanksStream(seed));
        const a = generateSchedule(
          structure,
          ranks,
          s,
          scheduleStream(seed, s),
        );
        expect(errorCode(a), `seed ${seed} season ${s}`).toBeNull();
        expect(
          checkSchedule(teams, ranks, value(a), cfg).problems,
          `seed ${seed} season ${s}`,
        ).toEqual([]);
        expect(
          generateSchedule(structure, ranks, s, scheduleStream(seed, s)),
        ).toEqual(a);
      }
    }
  });

  it("an impossible bye cap returns the typed 'no schedule' error and does not throw", () => {
    // 32 teams must rest once in 10 bye weeks: a cap of 2 per week rests at most 20.
    for (const maxPerWeek of [0, 2]) {
      const { teams, structure } = structureFor(data, 506);
      const tight = {
        ...structure,
        schedule: { ...cfg, byes: { ...cfg.byes, maxPerWeek } },
      };
      const r = generateSchedule(
        tight,
        firstSeasonRanks(teams, priorRanksStream(506)),
        0,
        scheduleStream(506, 0),
      );
      expect(errorCode(r), `cap ${maxPerWeek}`).toBe("noSchedule");
    }
  });
});

describe("C6: prior ranks and season index are inputs, no hidden state", () => {
  const seed = 507;
  const { teams, structure } = structureFor(data, seed);
  const ranks = firstSeasonRanks(teams, priorRanksStream(seed));
  const make = (r: PriorRanks, s: number, st = structure): ScheduledGame[] =>
    value(generateSchedule(st, r, s, scheduleStream(seed, s)));

  it("the same inputs give the same schedule, whatever ran in between, and the inputs are not written to", () => {
    const first = make(ranks, 0);
    // Gaps chosen so the comparison lands on every residue of a small hidden call counter.
    for (const between of [0, 1, 1, 2, 3, 1, 4]) {
      for (let k = 0; k < between; k++) {
        if (k % 2 === 0) make(ranks, 1);
        else scheduleFor(data, seed + 1 + k, 0);
      }
      expect(make(ranks, 0), `${between} calls between`).toEqual(first);
    }
    const frozen = deepFreeze(structuredClone({ ...structure }));
    expect(
      value(
        generateSchedule(
          frozen,
          deepFreeze({ ...ranks }),
          0,
          scheduleStream(seed, 0),
        ),
      ),
    ).toEqual(first);
  });

  it("the season index is an input: a different index gives different matchups", () => {
    const pairs = (gs: readonly ScheduledGame[]): string =>
      JSON.stringify(gs.map((g) => [g.home, g.away].sort().join("-")).sort());
    expect(pairs(make(ranks, 1))).not.toBe(pairs(make(ranks, 0)));
  });

  it("prior ranks are an input: changed places change the same-place and extra opponents to the new same-place teams", () => {
    const other = randomRanks(teams, prng(5));
    expect(other).not.toEqual(ranks);
    const games = make(other, 0);
    expect(checkSchedule(teams, other, games, cfg).problems).toEqual([]);
    const placeGames = (gs: readonly ScheduledGame[]): string =>
      JSON.stringify(
        gs
          .filter((g) => g.kind === "samePlace" || g.kind === "extra")
          .map((g) => [g.home, g.away].sort().join("-"))
          .sort(),
      );
    expect(placeGames(games)).not.toBe(placeGames(make(ranks, 0)));
  });

  it("the order of the teams input and of the prior-ranks keys does not change the schedule or the first-season ranks", () => {
    const base = make(ranks, 0);
    const rand = prng(99);
    for (let k = 0; k < 5; k++) {
      const permuted = shuffle(teams, rand);
      expect(
        firstSeasonRanks(permuted, priorRanksStream(seed)),
        `permutation ${k}`,
      ).toEqual(ranks);
      const keyOrder = Object.fromEntries(shuffle(Object.entries(ranks), rand));
      expect(
        make(keyOrder, 0, { ...structure, teams: permuted }),
        `permutation ${k}`,
      ).toEqual(base);
      expect(
        make(ranks, 2, { ...structure, teams: permuted }),
        `permutation ${k}, season 2`,
      ).toEqual(make(ranks, 2));
    }
  });

  it("first-season ranks: a seeded permutation of 1 to 4 in every division, the same for the same seed", () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 400; s++) {
      const t = structureFor(data, s).teams;
      const r = firstSeasonRanks(t, priorRanksStream(s));
      expect(firstSeasonRanks(t, priorRanksStream(s))).toEqual(r);
      expect(Object.keys(r).sort()).toEqual(t.map((x) => x.id).sort());
      for (const c of data.league.conferences)
        for (const d of data.league.divisions) {
          const places = t
            .filter((x) => x.conference === c.id && x.division === d)
            .map((x) => r[x.id]);
          expect([...places].sort()).toEqual([1, 2, 3, 4]);
        }
      // T00 to T03 are one division (ids are in conference, division order).
      seen.add(["T00", "T01", "T02", "T03"].map((id) => r[id]).join(""));
    }
    // Seeded, not fixed: over 400 seeds every one of the 24 orders of the first division appears.
    expect(seen.size).toBe(24);
  });
});
