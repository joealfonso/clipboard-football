// Milestone G (docs/specs/m3-recommendations.md): the harness on whole games. The seeds here are
// registered for nothing, and nothing compares one bot's margin or score with the other's.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { answerSession, sessionRecord, startSession, type Session } from "../../packages/sim/src/loop/session";
import { PASS_PLAYS, RUN_PLAYS } from "../../packages/sim/src/caller/offense";
import { recommend, recommendKit } from "../../packages/sim/src/recommend/recommend";
import { recommendInput } from "../../packages/sim/src/recommend/session";
import { driveOf, medianRating, openDesk, playTask, type Arm } from "../../scripts/recommend/arms";
import { averageAnswer } from "../../scripts/recommend/bots";
import { loadRecommendCheck } from "../../scripts/recommend/data";
import { matchFor, seatOf } from "../../scripts/recommend/drive";
import { digest } from "../../scripts/game/metrics";

const desk = openDesk();
const LEAGUE = 2026;
const SEED = 5_000_000;
const median = medianRating(desk.data);
const average: Arm = { bot: "average", rating: median, leagueSeed: LEAGUE };
const recommendation: Arm = { bot: "recommendation", rating: median, leagueSeed: LEAGUE };

describe("the staffs and the seats", () => {
  it("the median is the middle rating of the rating arms", () => {
    expect(median).toBe(loadRecommendCheck().ratingArms.ratings[1]);
  });

  it.each([30, 65, 95])("every rating of both teams' coordinators is %i, with neutral styles", (rating) => {
    const { staffs } = matchFor(driveOf(desk, { leagueSeed: LEAGUE, rating }), SEED).sidelines;
    for (const staff of [staffs.home, staffs.away]) {
      for (const c of [staff.offense, staff.defense]) {
        expect(Object.values(c.ratings)).toEqual([rating, rating, rating]);
        expect(Object.values(c.style).every((x) => x === 0)).toBe(true);
      }
    }
  });

  it("half the games are at home", () => {
    const seats = Array.from({ length: loadRecommendCheck().pairedGames.games }, (_, i) => seatOf(i));
    expect(seats.filter((x) => x === "home").length).toBe(seats.length / 2);
  });
});

/** Plays one game, answering with `answer`, and returns its record. */
function game(arm: Arm, seed: number, team: "home" | "away", answer: (session: Session, request: DecisionRequest, m: ReturnType<typeof matchFor>) => readonly string[]) {
  const m = matchFor(driveOf(desk, arm), seed);
  let session = startSession(m.setup, m.game, team);
  while (session.request !== null) {
    const { request } = session;
    const next = answerSession(session, m.setup, m.game, { seq: request.seq, path: answer(session, request, m) });
    if (!next.ok) throw new Error(next.error.message);
    session = next.session;
  }
  return sessionRecord(session, m.setup, m.game);
}

describe("the margin and the team's counts", () => {
  it.each(["home", "away"] as const)("are the bot's own when it sits %s", (team) => {
    const record = game(average, SEED, team, (session, request, m) => averageAnswer({ session, setup: m.setup, game: m.game }, request));
    const other = team === "home" ? "away" : "home";
    const own = record.final.score[team];
    const theirs = record.final.score[other];
    expect(own).not.toBe(theirs);
    const got = playTask(desk, average, { arm: 0, seed: SEED, team });
    expect(got.faults).toEqual([]);
    expect(got.digest).toBe(digest(record));
    expect(got.margin).toBe(own - theirs);
    expect(got.counts["points"]).toBe(own);

    // The bot's scrimmage calls by down, from the record.
    const expected: Record<string, number> = {};
    const bump = (k: string): void => void (expected[k] = (expected[k] ?? 0) + 1);
    for (const e of record.events) {
      if (e.t !== "play" || e.before.phase !== "scrimmage" || e.before.possession !== team) continue;
      const call = e.offense.call as string;
      const pass = (PASS_PLAYS as readonly string[]).includes(call);
      const go = pass || (RUN_PLAYS as readonly string[]).includes(call);
      if (go) bump(`calls.${e.before.down}`);
      if (pass) bump(`passes.${e.before.down}`);
      if (e.before.down === 4 && (go || call === "punt" || call === "fieldGoal")) {
        bump("fourthDowns");
        if (go) bump("fourthDownGo");
      }
    }
    expect(expected["fourthDowns"]).toBeGreaterThan(0);
    const counted = Object.fromEntries(Object.entries(got.counts).filter(([k]) => /^(calls|passes)\.|^fourthDown/.test(k)));
    expect(counted).toEqual(expected);
  }, 60_000);
});

describe("the recommendation bot", () => {
  it("answers with the top recommendation's path at every kind of request, and like the average bot elsewhere", () => {
    const kit = recommendKit(desk.data, { standouts: true });
    const seen = new Set<string>();
    const want = ["offense play", "defense call", "fourth down", "try", "clock", "no advice"];
    for (let i = 0; i < 8 && !want.every((k) => seen.has(k)); i++) {
      const seed = SEED + 1 + i;
      const record = game(recommendation, seed, seatOf(i), (session, request, m) => {
        const input = recommendInput(request, session.run, m.sidelines, desk.data);
        const advice = input === null ? null : recommend(kit, input);
        const table = { session, setup: m.setup, game: m.game };
        const decided = advice?.decision?.options[0];
        const play = advice?.plays[0];
        if (advice?.clock != null) return seen.add("clock"), advice.clock.path;
        if (decided !== undefined) {
          if (request.kind === "try") seen.add("try");
          else if (request.state?.down === 4) seen.add("fourth down");
          return decided.path;
        }
        if (play !== undefined) return seen.add(request.kind === "defenseCall" ? "defense call" : "offense play"), play.path;
        seen.add("no advice");
        // A coordinator who speaks on a dead ball and advises no timeout: the bot goes on.
        return advice !== null && request.kind === "continue" ? ["continue"] : averageAnswer(table, request);
      });
      expect(playTask(desk, recommendation, { arm: 1, seed, team: seatOf(i) }).digest, `seed ${seed}`).toBe(digest(record));
    }
    expect([...seen].sort()).toEqual([...want].sort());
  }, 120_000);
});

describe("the average bot", () => {
  it("leaves the game's generator and state alone at every request, and doesn't read the generator", () => {
    const kinds = new Set<string>();
    for (const [i, team] of (["home", "away"] as const).entries()) {
      game(average, SEED + 20 + i, team, (session, request, m) => {
        const table = { session, setup: m.setup, game: m.game };
        const before = JSON.stringify(session);
        const path = averageAnswer(table, request);
        expect(JSON.stringify(session), `request ${request.seq} (${request.kind})`).toBe(before);
        const other = { ...table, session: { ...session, rng: [1, 2, 3, 4] as unknown as Session["rng"] } };
        expect(averageAnswer(other, request), `request ${request.seq} (${request.kind})`).toEqual(path);
        kinds.add(request.kind);
        return path;
      });
    }
    for (const k of ["offenseCall", "defenseCall", "kickoff", "try"]) expect(kinds).toContain(k);
  }, 60_000);
});

describe("a team that can't field a unit", () => {
  it("is counted as cannotFieldUnit", () => {
    const short = openDesk(desk.data);
    const league = driveOf(short, average).league;
    short.leagues.set(LEAGUE, league.map((t) => ({ ...t, pool: { ...t.pool, players: t.pool.players.filter((p) => p.position !== "WR") } })));
    const got = playTask(short, average, { arm: 0, seed: SEED, team: "home" });
    expect(got.faults.map((f) => f.fault)).toContain("cannotFieldUnit");
  }, 60_000);
});

describe("the number of jobs", () => {
  it("changes no line and no order", () => {
    // Worker threads need the loader the scripts are run with, so this runs under plain Node. Only the
    // average bot plays: nothing here sets one bot beside the other.
    const dir = mkdtempSync(join(tmpdir(), "recommend-jobs-"));
    try {
      const script = join(dir, "jobs.mjs");
      writeFileSync(
        script,
        `const { playTasks } = await import(${JSON.stringify(pathToFileURL(resolve("scripts/recommend/arms.ts")).href)});
const arms = [30, 95].map((rating) => ({ bot: "average", rating, leagueSeed: ${LEAGUE} }));
const tasks = [1, 0].flatMap((arm) => [2, 0, 1].map((i) => ({ arm, seed: ${SEED + 30} + i, team: i % 2 ? "away" : "home" })));
const runs = [];
for (const jobs of [1, 4, 8]) runs.push(await playTasks(arms, tasks, jobs));
process.stdout.write(JSON.stringify(runs));
`,
      );
      const r = spawnSync(process.execPath, ["--import", pathToFileURL(resolve("scripts/engine/register.mjs")).href, script], { encoding: "utf8" });
      expect(r.status, r.stderr).toBe(0);
      const [one, four, eight] = JSON.parse(r.stdout) as { arm: number; seed: number; faults: unknown[] }[][];
      expect(one?.map((l) => [l.arm, l.seed - SEED - 30])).toEqual([[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]);
      expect(one?.flatMap((l) => l.faults)).toEqual([]);
      expect(four).toEqual(one);
      expect(eight).toEqual(one);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
