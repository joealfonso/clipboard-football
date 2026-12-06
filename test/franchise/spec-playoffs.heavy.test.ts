// M4 milestone F, the long runs (docs/specs/m4-franchise-core.md, "### F: playoffs"): F3 over 2 x 4,000
// title games and F4 over 1,000 whole playoffs (13,000 games). Spec-derived; runs in the heavy project
// (`pnpm test:heavy`), one file at a time. The normal suite has F3's mechanism and an F4 slice
// (packages/sim/test/franchise/spec-playoffs.test.ts).
//
// Pre-registered before the first run (spec-playoffs-support.ts, not tuned after seeing results):
// - F3: 4,000 title games per arm (F3_GAMES), seeds F3_FIRST_SEED onward, between identical rosters
//   (the listed away team's roster replaced by a copy of the listed home team's). The bound is 3
//   standard errors of a fair coin over 4,000 games, F3_BOUND = 3 x sqrt(0.25 / 4000) = 0.0237.
//   Neutral site (shipped data): |home win rate - 0.5| <= F3_BOUND. Home field on (the same data with
//   playoffs.json title.neutralSite false, so the title game is played with the franchise kit): the
//   rate is not 50% within sampling error, |rate - 0.5| > F3_BOUND. No title game can tie
//   (postseason), so the rate is wins over games.
// - F4: 1,000 playoffs (F4_PLAYOFFS) from the fixture's end of season, franchise seeds F4_FIRST_SEED
//   onward (so every game seed differs; the field and rosters are the fixture's). Each must have 13
//   games, every one played as `postseason` and none tied, one champion, phase `complete`.
//
// Wall time is logged; nothing here asserts a time.

import { performance } from "node:perf_hooks";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, PlayoffGame, TeamId } from "../../packages/shared/src/franchise";
import { bracket, franchiseKit, openRound, simPlayoffGame, simPlayoffsTo } from "../../packages/sim/src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../packages/sim/src/loop/play";
import type { Rng } from "../../packages/sim/src/rng";
import { deepFreeze, shippedData, value } from "../../packages/sim/test/franchise/spec-support";
import { seasonStart } from "../../packages/sim/test/franchise/spec-weeks-support";
import {
  cloneRoster,
  endSeason,
  F3_BOUND,
  F3_FIRST_SEED,
  F3_GAMES,
  F4_FIRST_SEED,
  F4_PLAYOFFS,
  F_SEED,
  finishRound,
  fixtureSeason,
  TITLE_ROUND,
  winnerOf,
} from "../../packages/sim/test/franchise/spec-playoffs-support";

const tally = vi.hoisted(() => ({ games: 0, notPostseason: 0, tied: 0 }));

vi.mock("../../packages/sim/src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../packages/sim/src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      const record = actual.playGame(setup, kit, rng);
      tally.games++;
      if (setup.gameType !== "postseason") tally.notPostseason++;
      if (record.final.score.home === record.final.score.away) tally.tied++;
      return record;
    },
  };
});

const LONG = 3_600_000;
const data: FranchiseData = shippedData();
let kit: GameKit;
let r1: FranchiseState;

beforeAll(() => {
  kit = franchiseKit(data);
  const drafted = seasonStart(data, F_SEED);
  r1 = deepFreeze(endSeason(fixtureSeason(drafted, data), data, kit));
}, LONG);

describe("F3: the title game applies no home-field edge", () => {
  let titleState: FranchiseState;
  let title: PlayoffGame;

  beforeAll(() => {
    let s = r1;
    for (let round = 1; round < TITLE_ROUND; round++) s = finishRound(s, data, kit, (g) => g.home);
    expect(openRound(s)).toBe(TITLE_ROUND);
    title = s.season.playoffs.games.find((g) => g.round === TITLE_ROUND) as PlayoffGame;
    // Identical rosters: the listed away team plays with a copy of the listed home team's roster.
    titleState = deepFreeze(cloneRoster(s, title.home, title.away));
  }, LONG);

  function homeWinRate(d: FranchiseData): { rate: number; ms: number } {
    const t0 = performance.now();
    let homeWins = 0;
    for (let i = 0; i < F3_GAMES; i++) {
      const s = { ...titleState, seed: F3_FIRST_SEED + i };
      const r = value(simPlayoffGame(s, d, kit, title.id)).result;
      expect(r.score.home).not.toBe(r.score.away);
      if (winnerOf(r) === title.home) homeWins++;
    }
    return { rate: homeWins / F3_GAMES, ms: performance.now() - t0 };
  }

  it("the rosters are identical apart from ids", () => {
    const byId = new Map(titleState.players.map((p) => [p.id, p]));
    const strip = (team: TeamId): unknown[] =>
      (titleState.rosters[team] ?? []).map((id) => {
        const p = byId.get(id);
        return { position: p?.position, ratings: p?.ratings, skills: p?.skills, number: titleState.numbers[id] };
      });
    expect(strip(title.away)).toEqual(strip(title.home));
  });

  it(`neutral site (shipped data): the listed home team wins 50% within ${F3_BOUND.toFixed(4)} over ${F3_GAMES} games`, () => {
    const { rate, ms } = homeWinRate(data);
    console.log(`F3 neutral: listed home win rate ${rate.toFixed(4)} over ${F3_GAMES} title games (bound 0.5 +/- ${F3_BOUND.toFixed(4)}), ${(ms / 1000).toFixed(1)} s`);
    expect(Math.abs(rate - 0.5)).toBeLessThanOrEqual(F3_BOUND);
  }, LONG);

  it(`home field on (title.neutralSite false): the listed home team's rate is outside 50% +/- ${F3_BOUND.toFixed(4)}`, () => {
    const on: FranchiseData = { ...data, playoffs: { ...data.playoffs, title: { ...data.playoffs.title, neutralSite: false } } };
    const { rate, ms } = homeWinRate(on);
    console.log(`F3 home field on: listed home win rate ${rate.toFixed(4)} over ${F3_GAMES} title games, ${(ms / 1000).toFixed(1)} s`);
    expect(Math.abs(rate - 0.5)).toBeGreaterThan(F3_BOUND);
  }, LONG);
});

describe("F4: 1,000 simulated playoffs", () => {
  it(`${F4_PLAYOFFS} playoffs: 13 postseason games each, none tied, one champion, phase complete`, () => {
    const t0 = performance.now();
    tally.games = 0;
    tally.notPostseason = 0;
    tally.tied = 0;
    const problems: string[] = [];
    const champions = new Map<TeamId, number>();
    for (let i = 0; i < F4_PLAYOFFS; i++) {
      const seed = F4_FIRST_SEED + i;
      const before = tally.games;
      const run = value(simPlayoffsTo({ ...r1, seed }, data, kit, TITLE_ROUND + 1));
      const s = run.state;
      const res = s.season.playoffs.results;
      if (run.stopped || run.failed !== null) problems.push(`${seed}: run stopped or failed`);
      if (tally.games - before !== 13) problems.push(`${seed}: ${tally.games - before} games played`);
      if (s.season.playoffs.games.length !== 13 || res.length !== 13) problems.push(`${seed}: ${s.season.playoffs.games.length} games, ${res.length} results`);
      if (res.some((r) => r.score.home === r.score.away)) problems.push(`${seed}: a stored tie`);
      if (s.phase !== "complete") problems.push(`${seed}: phase ${s.phase}`);
      const champ = value(bracket(s, data)).champion;
      const title = res.find((r) => r.gameId === s.season.playoffs.games.find((g) => g.round === TITLE_ROUND)?.id);
      if (champ === null || title === undefined || champ !== winnerOf(title)) problems.push(`${seed}: champion ${champ}`);
      if (champ !== null) champions.set(champ, (champions.get(champ) ?? 0) + 1);
    }
    const ms = performance.now() - t0;
    console.log(`F4: ${F4_PLAYOFFS} playoffs, ${tally.games} games, ${tally.notPostseason} not postseason, ${tally.tied} tied, ${(ms / 1000).toFixed(1)} s; champions ${[...champions].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(", ")}`);
    expect(problems.slice(0, 20)).toEqual([]);
    expect(tally.games).toBe(13 * F4_PLAYOFFS);
    expect(tally.notPostseason).toBe(0);
    expect(tally.tied).toBe(0);
  }, LONG);
});
