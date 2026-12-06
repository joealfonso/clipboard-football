// M4 milestones C and D, the long runs (docs/specs/m4-franchise-core.md): C5 over 1,000 seeds with the
// 1 s budget, D6 and D7 over 200 simulated seasons. Written by the test-writer from the spec; the
// checkers are in packages/sim/test/franchise/spec-season-support.ts. Seeded random scores stand in for
// played games (milestone E does not exist yet). Slices of C5 and D6 run in the default suite
// (spec-schedule.test.ts, spec-standings.test.ts) on their own seeds.

import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import type {
  Placed,
  StandingsSource,
} from "../../packages/shared/src/franchise";
import {
  firstSeasonRanks,
  generateSchedule,
  priorRanksStream,
  scheduleStream,
  standings,
} from "../../packages/sim/src/franchise";
import {
  C5_BUDGET_MS,
  C5_FIRST_SEED,
  C5_SEEDS,
  checkSchedule,
  D6_FIRST_SEED,
  D6_SEASONS,
  orderKey,
  orderProblems,
  shuffle,
  simulatedSeason,
  structureFor,
} from "../../packages/sim/test/franchise/spec-season-support";
import {
  prng,
  shippedData,
  value,
} from "../../packages/sim/test/franchise/spec-support";

const data = shippedData();
const LONG = 1_800_000;

describe(`C5: ${C5_SEEDS} seeds`, () => {
  it(
    `seasons 0 to 3 of every seed: valid, never 'noSchedule', deterministic, each at most ${C5_BUDGET_MS} ms`,
    () => {
      const times: number[] = [];
      const failures: string[] = [];
      for (let seed = C5_FIRST_SEED; seed < C5_FIRST_SEED + C5_SEEDS; seed++) {
        const { teams, structure } = structureFor(data, seed);
        const ranks = firstSeasonRanks(teams, priorRanksStream(seed));
        for (let s = 0; s < 4; s++) {
          const t0 = performance.now();
          const r = generateSchedule(
            structure,
            ranks,
            s,
            scheduleStream(seed, s),
          );
          times.push(performance.now() - t0);
          if (!r.ok) {
            failures.push(
              `seed ${seed} season ${s}: ${JSON.stringify(r.error)}`,
            );
            continue;
          }
          for (const p of checkSchedule(teams, ranks, r.value, data.schedule)
            .problems)
            failures.push(`seed ${seed} season ${s}: ${p}`);
          if (
            JSON.stringify(
              generateSchedule(structure, ranks, s, scheduleStream(seed, s)),
            ) !== JSON.stringify(r)
          )
            failures.push(`seed ${seed} season ${s}: not deterministic`);
        }
      }
      const sorted = [...times].sort((a, b) => a - b);
      const mean = times.reduce((a, b) => a + b, 0) / times.length;
      console.log(
        `C5: ${times.length} schedules, mean ${mean.toFixed(3)} ms, p95 ${sorted[Math.floor(0.95 * sorted.length)]?.toFixed(3)} ms, max ${sorted[sorted.length - 1]?.toFixed(3)} ms`,
      );
      expect(failures.slice(0, 20)).toEqual([]);
      expect(sorted[sorted.length - 1]).toBeLessThanOrEqual(C5_BUDGET_MS);
    },
    LONG,
  );
});

const seasons: StandingsSource[] = [];
function season(i: number): StandingsSource {
  seasons[i] ??= simulatedSeason(data, D6_FIRST_SEED + i);
  return seasons[i] as StandingsSource;
}

describe(`D6: ${D6_SEASONS} simulated seasons`, () => {
  it(
    "orders are total, and shuffling the input order of teams and results never changes a division order, a conference order or a seed (weeks 6, 9, 12 and 18)",
    () => {
      const failures: string[] = [];
      for (let i = 0; i < D6_SEASONS; i++) {
        const full = season(i);
        for (const lastWeek of [6, 9, 12, 18]) {
          const src: StandingsSource = {
            ...full,
            season: {
              ...full.season,
              results: full.season.results.filter((r) => r.week <= lastWeek),
            },
          };
          const s = value(standings(src, data));
          for (const p of orderProblems(s, data, src.teams))
            failures.push(`season ${i} week ${lastWeek}: ${p}`);
          const key = orderKey(s);
          const rand = prng(1000 + i);
          for (let k = 0; k < 3; k++) {
            const again = value(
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
            if (orderKey(again) !== key)
              failures.push(
                `season ${i} week ${lastWeek} shuffle ${k}: order changed`,
              );
          }
        }
      }
      expect(failures.slice(0, 20)).toEqual([]);
    },
    LONG,
  );
});

describe(`D7: ${D6_SEASONS} simulated seasons`, () => {
  it(
    "reports how often each step decided a division title or a wild-card spot",
    () => {
      const titles = new Map<string, number>();
      const wildCards = new Map<string, number>();
      const label = (p: Placed | { decidedBy: Placed["decidedBy"] }): string =>
        p.decidedBy.by === "record"
          ? "record"
          : `${p.decidedBy.kind}/${p.decidedBy.clubs}/${p.decidedBy.step}`;
      const add = (m: Map<string, number>, k: string): void =>
        void m.set(k, (m.get(k) ?? 0) + 1);
      for (let i = 0; i < D6_SEASONS; i++) {
        const s = value(standings(season(i), data));
        for (const d of s.divisions) add(titles, label(d.order[0] as Placed));
        for (const c of s.conferences)
          for (const x of c.seeds.slice(4)) add(wildCards, label(x));
      }
      const table = (m: Map<string, number>): string =>
        [...m.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `  ${k.padEnd(44)} ${String(v).padStart(5)}`)
          .join("\n");
      console.log(
        `D7 over ${D6_SEASONS} seasons\nDivision titles (${D6_SEASONS * 8}):\n${table(titles)}\nWild-card spots, seeds 5 to 7 (${D6_SEASONS * 6}):\n${table(wildCards)}`,
      );

      const sum = (m: Map<string, number>): number =>
        [...m.values()].reduce((a, b) => a + b, 0);
      expect(sum(titles)).toBe(D6_SEASONS * 8);
      expect(sum(wildCards)).toBe(D6_SEASONS * 6);
      const names = new Set(["record"]);
      for (const kind of ["division", "wildCard"] as const)
        for (const clubs of ["twoClubs", "threeOrMore"] as const)
          for (const st of data.playoffs.tiebreakers[kind][clubs])
            names.add(`${kind}/${clubs}/${st.name}`);
      for (const k of [...titles.keys(), ...wildCards.keys()])
        expect(names, k).toContain(k);
      // A title is a division ranking: it is decided by record or by the division steps.
      for (const k of titles.keys())
        expect(k === "record" || k.startsWith("division/"), k).toBe(true);
    },
    LONG,
  );
});
