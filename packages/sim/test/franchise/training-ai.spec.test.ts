// Spec-derived tests for the AI teams' training (docs/specs/m5-your-guy-systems.md, "AI teams",
// T1.5). The expected project comes from specProject (training-spec-support.ts), which is the
// spec's sentence over an independent overall and independent starters.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseData, FranchiseState, PoolPlayer, TeamId } from "../../../shared/src/franchise";
import { evaluateTrade, proposeTrade, setProject, simFranchiseWeek, stateKit } from "../../src/franchise";
import { endSeason, EXPECTED_SEEDS, finishRound, fixtureSeason, openPlayoffGames, winnerOf } from "./spec-playoffs-support";
import { POSITIONS, shippedData, value } from "./spec-support";
import { AI_MAX_START, atPosition, best, CAP, drafted, league, logOf, now, otherGame, playWeeks, ratingIn, simOne, specProject, STAR, STAR_RATINGS, teamLog, USER, withRatings } from "./training-spec-support";
import type { SpecProject } from "./training-spec-support";

let data: FranchiseData;
beforeAll(() => {
  data = shippedData();
});

const aiTeams = (s: FranchiseState): TeamId[] => s.teams.map((t) => t.id).filter((id) => id !== s.settings.userTeam);

/** Everything the rule says about one team's season, as readable problems. */
function problems(s: FranchiseState, team: TeamId, want: SpecProject | null): string[] {
  const log = teamLog(s, team);
  if (want === null) return log.length === 0 ? [] : [`${team} trains with nobody to train`];
  const out: string[] = [];
  const n = Math.min(STAR - want.start, CAP);
  if (JSON.stringify(log.map((e) => e.week)) !== JSON.stringify(Array.from({ length: n }, (_, i) => i + 1))) out.push(`${team}: weeks ${log.map((e) => e.week).join(",")}, expected 1..${n}`);
  if (log.some((e) => e.playerId !== want.playerId)) out.push(`${team}: trains ${[...new Set(log.map((e) => e.playerId))].join(",")}, expected ${want.playerId}`);
  if (new Set(log.map((e) => e.rating)).size !== 1 || !want.ratings.includes(log[0]?.rating ?? "")) out.push(`${team}: rating ${[...new Set(log.map((e) => e.rating))].join(",")}, expected one of ${want.ratings.join(",")}`);
  if (log.some((e) => e.points !== 1 || e.source !== "training")) out.push(`${team}: points or source`);
  return out;
}

const starRatingsOf = (p: PoolPlayer): number[] => (STAR_RATINGS[p.position] ?? []).map((r) => ratingIn(p, r));

describe("T1.5: each AI team follows the project rule and stops at 90", () => {
  it.each([8821, 8822, 8823])("seed %i, 18 weeks", (seed) => {
    const s = league(data, seed);
    const want = new Map(aiTeams(s).map((t) => [t, specProject(s, data, t)]));
    expect([...want.values()].filter((w) => w !== null).length).toBeGreaterThan(20);
    const end = playWeeks(s, data, data.schedule.weeks);
    expect(end.phase).toBe("playoffs");
    expect(aiTeams(end).flatMap((t) => problems(end, t, want.get(t) as SpecProject | null))).toEqual([]);
    for (const [t, w] of want) {
      if (w === null) continue;
      expect(w.start).toBeLessThanOrEqual(AI_MAX_START);
      expect(now(end, w.playerId, teamLog(end, t)[0]?.rating as string)).toBe(Math.min(STAR, w.start + CAP));
    }
    // At most one new star each.
    for (const t of aiTeams(end)) {
      const made = (end.rosters[t] ?? []).filter((id) => Math.max(0, ...starRatingsOf(drafted(end, id))) < STAR && (STAR_RATINGS[drafted(end, id).position] ?? []).some((r) => now(end, id, r) >= STAR));
      expect(made.length, t).toBeLessThanOrEqual(1);
    }
  });

  it("the edges: 86 is taken, 87 is not, a tie goes to the lower id, a bench player never", () => {
    const team = "T09";
    let s = league(data, 8824);
    // Every star rating on the team at 60, then the players of the case.
    for (const id of s.rosters[team] ?? []) s = withRatings(s, id, Object.fromEntries((STAR_RATINGS[drafted(s, id).position] ?? []).map((r) => [r, 60])));
    const [rb, te, cb] = [best(s, data, "RB", team), best(s, data, "TE", team), best(s, data, "CB", team)];
    const trained = (x: FranchiseState): [string, string][] => teamLog(simOne(x, data, otherGame(x)), team).map((e) => [e.playerId, e.rating]);

    const edge = withRatings(withRatings(s, te, { hands: 87 }), rb, { speed: 86 });
    expect(trained(edge)).toEqual([[rb, "speed"]]);
    const tie = withRatings(withRatings(s, te, { hands: 84 }), rb, { speed: 84 });
    expect(trained(tie)).toEqual([[rb < te ? rb : te, rb < te ? "speed" : "hands"]]);

    // The last corner on the depth chart holds the best rating: the starter with less is trained.
    const last = atPosition(s, data, team, "CB").at(-1) as string;
    const lp = drafted(s, last);
    const bench = withRatings(withRatings(s, last, { ...Object.fromEntries([...Object.keys(lp.ratings), ...Object.keys(lp.skills)].map((r) => [r, 1])), ballSkills: 86 }), cb, { ballSkills: 75 });
    expect(atPosition(bench, data, team, "CB").at(-1)).toBe(last);
    expect(specProject(bench, data, team)?.playerId).toBe(cb);
    expect(trained(bench)).toEqual([[cb, "ballSkills"]]);
  });

  it("the user's team is never trained by the rule, and AI teams train without a user project", () => {
    const s = playWeeks(league(data, 8825), data, 1);
    expect(teamLog(s, USER)).toEqual([]);
    expect(new Set(logOf(s).map((e) => e.teamId)).size).toBeGreaterThan(20);
  });

  it("the week's sessions come before its first game, all at once", () => {
    const s = league(data, 8825);
    const one = simOne(s, data, otherGame(s));
    const all = value(simFranchiseWeek(one, data, { includeUser: true })).state;
    expect(logOf(all)).toEqual(logOf(one));
    expect(logOf(one).every((e) => e.week === 1)).toBe(true);
  });
});

describe("a project traded away", () => {
  /** The state after the user gets `id` from `team`, for whichever of his own players the team accepts. */
  function take(s: FranchiseState, team: TeamId, id: string): FranchiseState {
    const position = drafted(s, id).position;
    for (const mine of atPosition(s, data, USER, position)) {
      const offer = { partner: team, give: [mine], get: [id] };
      if (evaluateTrade(s, data, offer).answer.code === "accepted") return proposeTrade(s, data, offer).state;
    }
    throw new Error("not for sale");
  }

  /** The user's man at the position made far better, so the team accepts. */
  function bait(s: FranchiseState, position: (typeof POSITIONS)[number]): FranchiseState {
    const id = best(s, data, position);
    const p = drafted(s, id);
    return withRatings(s, id, Object.fromEntries([...Object.keys(p.ratings), ...Object.keys(p.skills)].map((r) => [r, 95])));
  }

  const team = "T11";
  function setup(start: number): { s: FranchiseState; rb: string } {
    let s = league(data, 8826);
    for (const id of s.rosters[team] ?? []) s = withRatings(s, id, Object.fromEntries((STAR_RATINGS[drafted(s, id).position] ?? []).map((r) => [r, 60])));
    const rb = best(s, data, "RB", team);
    s = withRatings(s, rb, { speed: start });
    return { s: withRatings(bait(s, "RB"), best(s, data, "TE", team), { hands: 80 }), rb };
  }

  it("before 90: the team picks again by the rule, and the cap covers both", () => {
    const { s, rb } = setup(84);
    let cur = playWeeks(s, data, 2);
    expect(teamLog(cur, team).map((e) => e.playerId)).toEqual([rb, rb]);
    cur = take(cur, team, rb);
    expect(now(cur, rb, "speed")).toBe(86);
    const next = specProject(cur, data, team) as SpecProject;
    expect(next.playerId).not.toBe(rb);
    const n = Math.min(STAR - next.start, CAP - 2);
    cur = playWeeks(cur, data, 12);
    expect(teamLog(cur, team).map((e) => [e.week, e.playerId])).toEqual([[1, rb], [2, rb], ...Array.from({ length: n }, (_, i) => [3 + i, next.playerId])]);
  });

  it("his points stay with him: the user trains him on from there, on the user's own cap", () => {
    const { s, rb } = setup(84);
    let cur = take(playWeeks(s, data, 2), team, rb);
    cur = playWeeks(value(setProject(cur, data, rb)), data, 11);
    expect(teamLog(cur, USER)).toHaveLength(CAP);
    expect(now(cur, rb, "speed")).toBe(96);
  });

  it("after 90: at most one new star, so no second project", () => {
    const { s, rb } = setup(86);
    let cur = playWeeks(s, data, 5);
    expect(teamLog(cur, team)).toHaveLength(4);
    cur = playWeeks(take(cur, team, rb), data, 3);
    expect(teamLog(cur, team)).toHaveLength(4);
  });
});

describe("the playoffs", () => {
  it("only teams still alive train, and one knocked out stops", () => {
    // Training turned on for the fixture season's last week, so projects are still short of 90 in the playoffs.
    let s = league(data, 8827);
    // Every team's projects low enough that no one is done by the title game.
    for (const p of s.players) if ((STAR_RATINGS[p.position] ?? []).some((r) => ratingIn(p, r) > 80 && ratingIn(p, r) < STAR)) s = withRatings(s, p.id, Object.fromEntries((STAR_RATINGS[p.position] ?? []).filter((r) => ratingIn(p, r) < STAR).map((r) => [r, Math.min(80, ratingIn(p, r))])));
    const kit = stateKit(s, data);
    s = endSeason(fixtureSeason(s, data), data, kit);
    const weeks = data.schedule.weeks;
    const alive = new Set(Object.values(EXPECTED_SEEDS).flat());
    for (let round = 1; s.phase === "playoffs"; round++) {
      const week = weeks + round;
      const open = openPlayoffGames(s);
      // The round's first game for real settles the week; then the rest.
      s = simOne(s, data, (open[0] as { id: string }).id);
      const trained = new Set(logOf(s).filter((e) => e.week === week).map((e) => e.teamId));
      expect([...trained].sort(), `round ${round}`).toEqual([...alive].filter((t) => t !== USER).sort());
      if (openPlayoffGames(s).length > 0 && openPlayoffGames(s).every((g) => open.some((o) => o.id === g.id))) s = finishRound(s, data, kit, (g) => g.home);
      for (const r of s.season.playoffs.results) alive.delete(winnerOf(r) === r.home ? r.away : r.home);
    }
    expect(s.phase).toBe("complete");
    expect(alive.size).toBe(1);
  });
});
