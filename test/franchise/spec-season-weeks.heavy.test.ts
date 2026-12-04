// M4 milestone E, the long runs (docs/specs/m4-franchise-core.md, "Playing the season (E)"): whole
// regular seasons. E8's totals after week 18, E7's progress over a season, a stop mid-season and its
// resume, the per-week time (recorded, not asserted: the spec's 500 ms budget is for the app's worker
// on Joseph's machine), E1 over a season in shuffled order, E2/E3/E9 against every game replayed from
// its setup, and the user's bye week. Written by the test-writer from the spec; helpers in
// packages/sim/test/franchise/spec-weeks-support.ts. The one- and two-week checks are in
// packages/sim/test/franchise/spec-season-weeks.test.ts.

import { performance } from "node:perf_hooks";
import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseState, SeasonResult } from "../../packages/shared/src/franchise";
import type { OnField } from "../../packages/shared/src/play";
import { franchiseKit, gameSeed, gameSetup, openWeek, simGame, simTo, simWeek, standings, userGameSetup } from "../../packages/sim/src/franchise";
import type { SimProgress, UserGame } from "../../packages/sim/src/franchise";
import { boxScore } from "../../packages/sim/src/loop/box";
import { playGame } from "../../packages/sim/src/loop/play";
import type { GameKit } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { errorCode, POSITIONS, prng, roundTrip, shippedData, value } from "../../packages/sim/test/franchise/spec-support";
import { E7_WORKER_P95_BUDGET_MS, E_HEAVY_SEEDS, independentTouchdowns, percentile, seasonProblems, seasonStart, specOpenWeek, topAt } from "../../packages/sim/test/franchise/spec-weeks-support";

const data = shippedData();
const LONG = 1_800_000;
const weeks = data.schedule.weeks;

interface Season {
  readonly seed: number;
  readonly start: FranchiseState;
  readonly end: FranchiseState;
  readonly weekMs: number[];
  readonly gamesPerWeek: number[];
  readonly callbacks: number[];
  readonly byes: number[];
  readonly userProblems: string[];
}

let kit: GameKit;
const seasons: Season[] = [];

/** One season played week by week: the user's game through userGameSetup's setup headless and completeUserGame-free (simWeek includeUser). */
function playSeason(seed: number): Season {
  const start = seasonStart(data, seed);
  let s = start;
  const weekMs: number[] = [];
  const gamesPerWeek: number[] = [];
  const callbacks: number[] = [];
  const byes: number[] = [];
  const userProblems: string[] = [];
  for (let w = 1; w <= weeks; w++) {
    if (openWeek(s) !== w || specOpenWeek(s) !== w) userProblems.push(`week ${w}: open week ${String(openWeek(s))}`);
    const user = value(userGameSetup(s, data));
    if (user === null) {
      byes.push(w);
    } else if (user.game.week !== w) userProblems.push(`week ${w}: user game ${user.game.id} is week ${user.game.week}`);
    let n = 0;
    const t0 = performance.now();
    const run = value(simWeek(s, data, kit, { includeUser: true, onGame: () => n++ }));
    weekMs.push(performance.now() - t0);
    gamesPerWeek.push(run.played.length);
    callbacks.push(n);
    s = run.state;
  }
  return { seed, start, end: s, weekMs, gamesPerWeek, callbacks, byes, userProblems };
}

beforeAll(() => {
  kit = franchiseKit(data);
  for (const seed of E_HEAVY_SEEDS) seasons.push(playSeason(seed));
}, LONG);

describe("E8: after week 18", () => {
  it("272 results, every team 17 games, wins equal losses, each tie counted once for each of its teams", () => {
    for (const { seed, end } of seasons) {
      const tag = `seed ${seed}`;
      expect(end.season.results, tag).toHaveLength(end.season.schedule.length);
      expect(end.season.results, tag).toHaveLength(272);
      expect(seasonProblems(end), tag).toEqual([]);
      expect(end.phase, tag).toBe("playoffs");
      expect(openWeek(end), tag).toBeNull();
      const st = value(standings(end, data));
      expect(st.gamesCounted).toBe(272);
      const tiedGames = end.season.results.filter((r) => r.score.home === r.score.away).length;
      let wins = 0;
      let losses = 0;
      let ties = 0;
      for (const t of st.teams) {
        expect(t.games, `${tag} ${t.teamId}`).toBe(data.schedule.gamesPerTeam);
        expect(t.wins + t.losses + t.ties, `${tag} ${t.teamId}`).toBe(17);
        wins += t.wins;
        losses += t.losses;
        ties += t.ties;
        const mine = end.season.results.filter((r) => r.home === t.teamId || r.away === t.teamId);
        expect(mine).toHaveLength(17);
        expect(t.ties).toBe(mine.filter((r) => r.score.home === r.score.away).length);
        expect(t.pointsFor).toBe(mine.reduce((a, r) => a + (r.home === t.teamId ? r.score.home : r.score.away), 0));
      }
      expect(wins, tag).toBe(losses);
      expect(ties, tag).toBe(2 * tiedGames);
      expect(wins + tiedGames, tag).toBe(272);
      console.log(`E8 ${tag}: ${wins} wins, ${losses} losses, ${tiedGames} tied games, ${end.season.results.filter((r) => r.overtime).length} overtime games`);
    }
  });

  it("every week opened in turn, each week's games all played, and nothing is left to sim", () => {
    for (const { seed, end, gamesPerWeek, userProblems } of seasons) {
      expect(userProblems, `seed ${seed}`).toEqual([]);
      expect(gamesPerWeek.reduce((a, b) => a + b, 0)).toBe(272);
      for (let w = 1; w <= weeks; w++) expect(gamesPerWeek[w - 1]).toBe(end.season.schedule.filter((g) => g.week === w).length);
      expect(errorCode(simWeek(end, data, kit))).toBe("notRegularSeason");
      expect(errorCode(simTo(end, data, kit, weeks + 1))).toBe("notRegularSeason");
    }
  });
});

describe("the user's bye week", () => {
  it("in his bye week userGameSetup has no game, and the week holds only other games and closes", () => {
    for (const { seed, start, byes } of seasons) {
      expect(byes, `seed ${seed}`).toHaveLength(1);
      const bye = byes[0] as number;
      expect(bye).toBeGreaterThanOrEqual(5);
      expect(bye).toBeLessThanOrEqual(14);
      const u = start.settings.userTeam;
      expect(start.season.schedule.some((g) => g.week === bye && (g.home === u || g.away === u))).toBe(false);
    }
  });
});

describe("E7: a season's progress, a stop mid-season, and the time per week", () => {
  it("the callback fires once per finished game in every week", () => {
    for (const s of seasons) expect(s.callbacks).toEqual(s.gamesPerWeek);
  });

  it(
    "simTo through the season in one call: 272 callbacks in order, the same state as week by week",
    () => {
      const s = seasons[0] as Season;
      const seen: number[] = [];
      const run = value(simTo(s.start, data, kit, weeks + 1, { onGame: (p: SimProgress) => seen.push(p.played) }));
      expect(seen).toEqual(Array.from({ length: 272 }, (_, i) => i + 1));
      expect(run.stopped).toBe(false);
      expect(run.state).toEqual(s.end);
    },
    LONG,
  );

  it(
    "a stop at game 137 (mid-week) leaves a consistent state; saved, loaded and resumed it ends the same",
    () => {
      const s = seasons[0] as Season;
      let done = 0;
      const part = value(simTo(s.start, data, kit, weeks + 1, { onGame: (p) => (done = p.played), shouldStop: () => done >= 137 }));
      expect(part.stopped).toBe(true);
      expect(part.state.season.results).toHaveLength(137);
      expect(seasonProblems(part.state)).toEqual([]);
      expect(value(standings(part.state, data)).gamesCounted).toBe(137);
      const rest = value(simTo(roundTrip(part.state), data, kit, weeks + 1));
      expect(rest.played).toHaveLength(272 - 137);
      expect(rest.state).toEqual(s.end);
    },
    LONG,
  );

  it("records mean and p95 per week in Node on this machine (the worker figure is not measured here)", () => {
    // The first week of the first season carries the JIT warm-up; it is in the figures as measured.
    const all = seasons.flatMap((s) => s.weekMs);
    const games = seasons.flatMap((s) => s.gamesPerWeek).reduce((a, b) => a + b, 0);
    const total = all.reduce((a, b) => a + b, 0);
    const mean = total / all.length;
    const p95 = percentile(all, 0.95);
    const warm = seasons.flatMap((s) => s.weekMs.slice(1));
    console.log(
      `E7 (Node ${process.version}, ${process.platform}/${process.arch}, heavy file): ${all.length} weeks, ${games} games; per week mean ${mean.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms ` +
        `(without each season's first week: mean ${(warm.reduce((a, b) => a + b, 0) / warm.length).toFixed(0)} ms, p95 ${percentile(warm, 0.95).toFixed(0)} ms); ` +
        `${(total / games).toFixed(1)} ms per game; season ${(total / seasons.length / 1000).toFixed(1)} s. Worker budget ${E7_WORKER_P95_BUDGET_MS} ms p95: not measured here.`,
    );
    expect(all).toHaveLength(weeks * seasons.length);
  });
});

describe("E1 over a whole season", () => {
  it(
    "each week's games in a shuffled order, the user's anywhere, give the same season as schedule order",
    () => {
      const s = seasons[1] as Season;
      const rand = prng(s.seed);
      let cur = s.start;
      for (let w = 1; w <= weeks; w++) {
        const ids = cur.season.schedule.filter((g) => g.week === w).map((g) => g.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
        }
        for (const id of ids) cur = value(simGame(cur, data, kit, id)).state;
      }
      expect(cur).toEqual(s.end);
    },
    LONG,
  );
});

describe("E2, E3 and E9 on every game of a season, replayed from its setup", () => {
  it(
    "each stored result equals what its record says: score, touchdowns, overtime, both boxes, digest; the players on the field are the best by overall",
    () => {
      const s = seasons[0] as Season;
      const rules = data.game.engine.rules;
      const problems: string[] = [];
      const byId = new Map<string, SeasonResult>(s.end.season.results.map((r) => [r.gameId, r]));
      const digestsSeen = new Set<string>();
      const tops = new Map<string, string[]>();
      const topOf = (team: string, pos: (typeof POSITIONS)[number], k: number): string[] => {
        const key = `${team}/${pos}`;
        let ids = tops.get(key);
        if (ids === undefined) {
          ids = topAt(s.end, data, team, pos, 99);
          tops.set(key, ids);
        }
        return ids.slice(0, k);
      };
      for (const g of s.end.season.schedule) {
        const r = byId.get(g.id) as SeasonResult;
        const setup = gameSetup(s.end, data, g);
        expect(setup.seed).toBe(gameSeed(s.seed, s.end.season.index, g.id));
        const record = playGame(setup, kit, Rng.fromSeed(setup.seed));
        const box = boxScore(record, rules);
        if (r.seed !== record.seed) problems.push(`${g.id}: seed`);
        if (r.score.home !== record.final.score.home || r.score.away !== record.final.score.away) problems.push(`${g.id}: score`);
        const td = independentTouchdowns(record, rules.scoring.touchdown);
        if (r.touchdowns.home !== td.home || r.touchdowns.away !== td.away) problems.push(`${g.id}: touchdowns ${JSON.stringify(r.touchdowns)} vs ${JSON.stringify(td)}`);
        if (r.overtime !== box.overtime) problems.push(`${g.id}: overtime`);
        if (JSON.stringify(r.box) !== JSON.stringify({ home: box.home, away: box.away })) problems.push(`${g.id}: box`);
        if (r.box.home.points !== r.score.home || r.box.away.points !== r.score.away) problems.push(`${g.id}: box points`);
        digestsSeen.add(r.digest);
        // E3: on-field players at each position are the team's top players by overall.
        const teamOf = new Map<string, string>();
        for (const p of setup.home.pool.players) teamOf.set(p.id, g.home);
        for (const p of setup.away.pool.players) teamOf.set(p.id, g.away);
        for (const e of record.events) {
          if (e.t !== "play") continue;
          const field = e.play.detail?.["onField"] as OnField | undefined;
          if (field === undefined) continue;
          for (const side of [field.offense, field.defense]) {
            for (const pos of POSITIONS) {
              const ids = side[pos] ?? [];
              if (ids.length === 0) continue;
              const team = teamOf.get(ids[0] as string) as string;
              const top = topOf(team, pos, ids.length);
              if ([...ids].sort().join() !== [...top].sort().join()) problems.push(`${g.id} ${team} ${pos}: not the top ${ids.length}`);
            }
          }
        }
      }
      expect(problems.slice(0, 20)).toEqual([]);
      expect(digestsSeen.size).toBe(272);
    },
    LONG,
  );

  it("the user's games through userGameSetup are the scheduled ones, and his setup is the one simGame plays", () => {
    const s = seasons[0] as Season;
    const u = value(userGameSetup(s.start, data)) as UserGame;
    expect(u.setup).toEqual(gameSetup(s.start, data, u.game));
    expect(u.side).toBe(u.game.home === s.start.settings.userTeam ? "home" : "away");
  });
});
