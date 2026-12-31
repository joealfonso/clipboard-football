// Spec-derived tests for the training rules (docs/specs/m5-your-guy-systems.md): T1.1, T1.3 and the
// edge cases that need no season of real scores. Written from the spec; the build was read only for
// how to call it.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseData, FranchiseResult, FranchiseState, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { createFranchise, currentPlayers, currentProject, evaluateTrade, franchiseKit, proposeTrade, seasonLine, setProject, stateKit, trainingView, trainProject } from "../../src/franchise";
import { BUILD_A, startUserGamePartly } from "./spec-save-support";
import { endSeason, finishRound, fixtureSeason, openPlayoffGames, winnerOf } from "./spec-playoffs-support";
import { deepFreeze, errorCode, POSITIONS, shippedData, value } from "./spec-support";
import { atPosition, best, CAP, CHOICES, league, logOf, now, openGames, otherGame, playWeek, playWeeks, simOne, STAR_RATINGS, teamLog, USER, withRatings } from "./training-spec-support";

let data: FranchiseData;
let base: FranchiseState;
/** The user's best receiver, set to a plain start (speed 80, hands 60) unless a test sets another. */
let wr: string;
let start: FranchiseState;

beforeAll(() => {
  data = shippedData();
  base = league(data, 8811);
  wr = best(base, data, "WR");
  start = value(setProject(withRatings(base, wr, { speed: 80, hands: 60, routeRunning: 70 }), data, wr));
});

const mine = (s: FranchiseState): { week: number; playerId: string; rating: string; points: number }[] =>
  teamLog(s, USER).map(({ week, playerId, rating, points }) => ({ week, playerId, rating, points }));

/** The week in which `rating` is first 90 or more, training it every week, or null. */
function weekOfStar(speed: number): { week: number | null; end: FranchiseState } {
  let s = value(setProject(withRatings(base, wr, { speed, hands: 60 }), data, wr));
  let week: number | null = null;
  for (let w = 1; w <= 12; w++) {
    const r = trainProject(s, data, "speed");
    if (r.ok) s = r.value;
    if (week === null && now(s, wr, "speed") >= 90) week = w;
    s = playWeek(s, data);
  }
  return { week, end: s };
}

describe("the balance file holds the spec's numbers", () => {
  it("points, cap, AI start limit and the choices table", () => {
    expect(data.training).toMatchObject({ pointsPerSession: 1, teamSeasonCap: 10, aiMaxStartRating: 86, choices: CHOICES });
    expect(Object.keys(data.training.choices).sort()).toEqual(Object.keys(CHOICES).sort());
  });
});

describe("T1.1: weekly sessions from week 1", () => {
  it.each([[80, 10], [83, 7], [85, 5], [86, 4], [89, 1]])("%i reaches 90 in week %i", (speed, week) => {
    expect(weekOfStar(speed).week).toBe(week);
  });

  it("79 ends at 89", () => {
    const { week, end } = weekOfStar(79);
    expect(week).toBeNull();
    expect(now(end, wr, "speed")).toBe(89);
    expect(mine(end)).toHaveLength(CAP);
  });

  it("a rating stops at 99", () => {
    let s = value(setProject(withRatings(base, wr, { speed: 98, hands: 60 }), data, wr));
    for (let i = 0; i < 3; i++) {
      const r = trainProject(s, data, "speed");
      if (r.ok) s = r.value;
      s = playWeek(s, data);
    }
    expect(now(s, wr, "speed")).toBe(99);
  });
});

describe("T1.3: one session a week", () => {
  it("a second choice replaces the first, even back again", () => {
    const a = value(trainProject(start, data, "speed"));
    expect(now(a, wr, "speed")).toBe(81);
    const b = value(trainProject(a, data, "hands"));
    expect([now(b, wr, "speed"), now(b, wr, "hands")]).toEqual([80, 61]);
    const c = value(trainProject(b, data, "speed"));
    expect(JSON.stringify(c)).toBe(JSON.stringify(a));
    expect(mine(playWeek(b, data))).toEqual([{ week: 1, playerId: wr, rating: "hands", points: 1 }]);
  });

  it("a week with no choice repeats the last drill once", () => {
    let s = value(trainProject(start, data, "routeRunning"));
    s = playWeeks(s, data, 3);
    expect(mine(s)).toEqual([1, 2, 3].map((week) => ({ week, playerId: wr, rating: "routeRunning", points: 1 })));
    // The last drill, not the first or the most used.
    s = playWeeks(value(trainProject(s, data, "hands")), data, 2);
    expect(mine(s).slice(3).map((e) => [e.week, e.rating])).toEqual([[4, "hands"], [5, "hands"]]);
  });

  it("the first time with no choice, he trains his star rating closest to 90", () => {
    for (const [speed, hands, want] of [[80, 86, "hands"], [86, 80, "speed"]] as const) {
      const s = value(setProject(withRatings(base, wr, { speed, hands, routeRunning: 89 }), data, wr));
      expect(mine(playWeek(s, data)).map((e) => e.rating)).toEqual([want]);
    }
  });

  it("with no project named, nothing happens to the user's team", () => {
    const s = playWeeks(base, data, 2);
    expect(currentProject(s)).toBeNull();
    expect(mine(s)).toEqual([]);
  });

  it("training works on the bye week", () => {
    let s = start;
    const byes = data.schedule.byes.lastWeek;
    let bye: number | null = null;
    for (let w = 1; w <= byes; w++) {
      if (!openGames(s).some((g) => g.home === USER || g.away === USER)) {
        bye = w;
        break;
      }
      s = playWeek(value(setProject(s, data, null)), data);
    }
    expect(bye).not.toBeNull();
    // Named (again) in the bye week itself, chosen, then the week passes.
    s = value(trainProject(value(setProject(s, data, wr)), data, "speed"));
    s = playWeek(s, data);
    expect(mine(s)).toEqual([{ week: bye, playerId: wr, rating: "speed", points: 1 }]);
    expect(now(s, wr, "speed")).toBe(81);
  });
});

describe("the project", () => {
  it("every position with a star rating can be picked and offered its choices; OL, LB and P cannot", () => {
    for (const position of POSITIONS) {
      const id = best(base, data, position);
      const r = setProject(base, data, id);
      if (STAR_RATINGS[position] === undefined) {
        expect(errorCode(r), position).toBe("noStarRating");
        continue;
      }
      const s = value(r);
      expect(currentProject(s)).toBe(id);
      for (const rating of CHOICES[position] ?? []) {
        const before = now(base, id, rating);
        const trained = trainProject(s, data, rating);
        if (before >= 99) expect(errorCode(trained), `${position} ${rating}`).toBe("ratingAtMax");
        else expect(now(value(trained), id, rating), `${position} ${rating}`).toBe(before + 1);
      }
      // Every drill of the position, in the design's order (m5-your-guy-design.md, 3): star ratings under 90 from the
      // highest, star ratings at 90 or more, then the others as listed.
      const high = (rs: readonly string[]): string[] => [...rs].sort((a, b) => now(base, id, b) - now(base, id, a));
      const stars = STAR_RATINGS[position] ?? [];
      const ordered = [...high(stars.filter((r) => now(base, id, r) < 90)), ...high(stars.filter((r) => now(base, id, r) >= 90)), ...(CHOICES[position] ?? []).filter((r) => !stars.includes(r))];
      expect(trainingView(s, data).project?.choices.map((c) => c.rating), position).toEqual(ordered);
      expect([...ordered].sort()).toEqual([...(CHOICES[position] ?? [])].sort());
      expect(trainingView(s, data).project?.choices.filter((c) => c.star).map((c) => c.rating).sort()).toEqual([...stars].sort());
    }
  });

  it("the cap covers whoever gets the points, so switching gains nothing", () => {
    const rb = best(start, data, "RB");
    let s = withRatings(start, rb, { speed: 70, elusiveness: 60 });
    for (let w = 1; w <= 12; w++) s = playWeek(value(setProject(s, data, w % 2 === 1 ? wr : rb)), data);
    expect(mine(s).map((e) => [e.week, e.playerId])).toEqual(Array.from({ length: CAP }, (_, i) => [i + 1, i % 2 === 0 ? wr : rb]));
  });

  it("switching in the middle of a week gives no second session, before or after its first game", () => {
    const rb = best(start, data, "RB");
    const trained = value(trainProject(start, data, "speed"));
    const before = value(setProject(trained, data, rb));
    expect(mine(playWeek(before, data)).filter((e) => e.week === 1)).toHaveLength(1);

    const started = simOne(trained, data, otherGame(trained));
    const r = setProject(started, data, rb);
    const s = playWeek(r.ok ? r.value : started, data);
    expect(mine(s)).toEqual([{ week: 1, playerId: wr, rating: "speed", points: 1 }]);
  });

  it("points left after 90 can go to the next one", () => {
    const rb = best(start, data, "RB");
    let s = withRatings(withRatings(base, wr, { speed: 86, hands: 60 }), rb, { speed: 84, elusiveness: 60 });
    s = playWeeks(value(setProject(s, data, wr)), data, 4);
    expect(now(s, wr, "speed")).toBe(90);
    s = playWeeks(value(setProject(s, data, rb)), data, 8);
    expect([now(s, wr, "speed"), now(s, rb, "speed")]).toEqual([90, 90]);
    expect(mine(s)).toHaveLength(CAP);
  });

  it("an 89 is a star after one session, and a 90 is still trainable", () => {
    const s = value(trainProject(value(setProject(withRatings(base, wr, { speed: 89, hands: 60 }), data, wr)), data, "speed"));
    expect(now(s, wr, "speed")).toBe(90);
    const again = value(trainProject(playWeek(s, data), data, "speed"));
    expect(now(again, wr, "speed")).toBe(91);
  });
});

describe("T1.3: refusals are typed and change nothing", () => {
  /** Runs an action on a frozen state; a write would throw, and the state is compared whole. */
  function refused(s: FranchiseState, act: (s: FranchiseState) => FranchiseResult<FranchiseState>): string | null {
    const text = JSON.stringify(s);
    const r = act(deepFreeze(structuredClone(s)));
    expect(JSON.stringify(s)).toBe(text);
    expect(r).not.toHaveProperty("value");
    return errorCode(r);
  }

  it("draft phase", () => {
    const s = value(createFranchise(data, { seed: 8812, userTeam: USER, training: true }));
    const id = (s.players[0] as { id: string }).id;
    expect(refused(s, (x) => setProject(x, data, id))).toBe("notRegularSeason");
    expect(refused(s, (x) => trainProject(x, data, "speed"))).toBe("notRegularSeason");
  });

  it("week started: the choice is closed once any game of the week is final, and open again next week", () => {
    const s = simOne(value(trainProject(start, data, "speed")), data, otherGame(start));
    expect(refused(s, (x) => trainProject(x, data, "hands"))).toBe("weekStarted");
    expect(errorCode(trainProject(playWeek(s, data), data, "hands"))).toBeNull();
  });

  it("game in progress: no project change and no drill", () => {
    const s = startUserGamePartly(start, data, BUILD_A);
    const rb = best(start, data, "RB");
    expect(refused(s, (x) => trainProject(x, data, "hands"))).toBe("gameInProgress");
    expect(refused(s, (x) => setProject(x, data, rb))).toBe("gameInProgress");
    expect(refused(s, (x) => setProject(x, data, null))).toBe("gameInProgress");
  });

  it("not your player: another team's, a free agent, or nobody", () => {
    const held = new Set(Object.values(start.rosters).flat());
    const free = start.players.find((p) => p.position === "WR" && !held.has(p.id)) as { id: string };
    for (const id of [best(start, data, "WR", "T07"), free.id, "nobody"]) expect(refused(start, (x) => setProject(x, data, id)), id).toBe("notYourPlayer");
  });

  it("no star rating", () => {
    for (const p of ["OL", "LB", "P"] as const) expect(refused(start, (x) => setProject(x, data, best(start, data, p)))).toBe("noStarRating");
  });

  it("rating not offered: a real rating he has but is not offered, and nonsense", () => {
    for (const r of ["strength", "accuracy", "", "constructor"]) expect(refused(start, (x) => trainProject(x, data, r)), r).toBe("ratingNotOffered");
  });

  it("cap reached: no session in week 11 by choice or by default", () => {
    const s = playWeeks(start, data, CAP);
    expect(refused(s, (x) => trainProject(x, data, "speed"))).toBe("trainingCapReached");
    expect(mine(playWeek(s, data))).toHaveLength(CAP);
  });

  it("team eliminated: never in the playoffs, or knocked out of them", () => {
    // The fixture season: T00 is the top seed; T03 misses the playoffs (spec-playoffs-support.ts).
    const kit = stateKit(base, data);
    const out = league(data, 8811, { user: "T03" });
    const missed = endSeason(fixtureSeason(out, data), data, stateKit(out, data));
    const id = best(missed, data, "WR", "T03");
    expect(refused({ ...missed, training: { ...(missed.training as NonNullable<FranchiseState["training"]>), project: id } }, (x) => trainProject(x, data, "speed"))).toBe("teamEliminated");

    let s = endSeason(fixtureSeason(start, data), data, kit);
    s = finishRound(s, data, kit, (g) => g.home);
    const g = openPlayoffGames(s).find((x) => x.home === USER || x.away === USER) as { id: string; home: TeamId; away: TeamId };
    expect(errorCode(trainProject(s, data, "speed"))).toBeNull();
    s = finishRound(s, data, kit, (x) => (x.id === g.id ? (x.home === USER ? x.away : x.home) : x.home), (openPlayoffGames(s).find((x) => x.id !== g.id) as { id: string }).id);
    const had = mine(s).length;
    expect(refused(s, (x) => trainProject(x, data, "speed"))).toBe("teamEliminated");
    expect(mine(simOne(s, data, (openPlayoffGames(s)[0] as { id: string }).id))).toHaveLength(had);
  });
});

describe("the playoffs", () => {
  it("training goes on each round while the team is alive, the top seed's week off included", () => {
    const kit = stateKit(start, data);
    let s = endSeason(fixtureSeason(start, data), data, kit);
    const weeks = data.schedule.weeks;
    expect(mine(s).map((e) => e.week)).toEqual([weeks]);
    expect(openPlayoffGames(s).some((g) => g.home === USER || g.away === USER)).toBe(false);
    const users = (g: { home: TeamId; away: TeamId }): boolean => g.home === USER || g.away === USER;
    let alive = 0;
    while (s.phase === "playoffs") {
      const lost = s.season.playoffs.results.some((r) => users(r) && winnerOf(r) !== USER);
      if (!lost) alive++;
      const others = openPlayoffGames(s).filter((g) => !users(g));
      if (others.length === 0) s = simOne(s, data, (openPlayoffGames(s)[0] as { id: string }).id);
      else {
        // The round's first final settles its week. With one other game it has to come after the user's
        // hand-made win, so that week's drill is chosen; the other weeks take the default.
        if (others.length > 1) s = simOne(s, data, (others[0] as { id: string }).id);
        else s = value(trainProject(s, data, "speed"));
        s = finishRound(s, data, kit, (g) => (g.away === USER ? g.away : g.home), (others.at(-1) as { id: string }).id);
      }
    }
    expect(alive).toBe(4);
    expect(mine(s).map((e) => [e.week, e.rating])).toEqual([0, 1, 2, 3, 4].map((r) => [weeks + r, "speed"]));
  });
});

describe("edge cases", () => {
  /** An offer of `give` for a team's last player at his position, that the team accepts. */
  function offerOf(s: FranchiseState, give: string): TradeOffer {
    const position = (s.players.find((p) => p.id === give) as { position: (typeof POSITIONS)[number] }).position;
    for (const t of s.teams) {
      if (t.id === USER) continue;
      const get = atPosition(s, data, t.id, position).at(-1) as string;
      const offer: TradeOffer = { partner: t.id, give: [give], get: [get] };
      if (evaluateTrade(s, data, offer).answer.code === "accepted") return offer;
    }
    throw new Error("no team takes him");
  }

  it("project traded away: cleared, his points go with him and stay spent", () => {
    let s = playWeeks(start, data, 3);
    const offer = offerOf(s, wr);
    const traded = proposeTrade(s, data, offer);
    expect(traded.answer.code).toBe("accepted");
    s = traded.state;
    expect(currentProject(s)).toBeNull();
    expect(now(s, wr, "speed")).toBe(83);
    expect(s.rosters[offer.partner]).toContain(wr);
    expect(errorCode(trainProject(s, data, "speed"))).not.toBeNull();
    expect(errorCode(setProject(s, data, wr))).toBe("notYourPlayer");
    // Seven left for the next one, not ten.
    const rb = best(s, data, "RB");
    s = playWeeks(value(setProject(s, data, rb)), data, 10);
    expect(mine(s).filter((e) => e.playerId === rb).map((e) => e.week)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(mine(s)).toHaveLength(CAP);
  });

  it("a trade that keeps the project keeps it", () => {
    const te = best(start, data, "TE");
    const r = proposeTrade(start, data, offerOf(start, te));
    expect(r.answer.code).toBe("accepted");
    expect(currentProject(r.state)).toBe(wr);
  });

  it("a bench project has no line until growth makes him the starter", () => {
    const [rb1, rb2] = atPosition(base, data, USER, "RB") as [string, string];
    const all = { speed: 70, strength: 70, agility: 70, awareness: 70, elusiveness: 70, ballSecurity: 70 };
    const equal = withRatings(withRatings(base, rb1, { ...all, elusiveness: 73 }), rb2, all);
    expect(best(equal, data, "RB")).toBe(rb1);
    let s = value(trainProject(value(setProject(equal, data, rb2)), data, "elusiveness"));
    const game = (g: { home: TeamId; away: TeamId }): boolean => g.home === USER || g.away === USER;
    s = playWeek(s, data, game);
    expect(best(s, data, "RB")).toBe(rb1);
    expect(seasonLine(s, rb2).games).toBe(0);
    expect(seasonLine(s, rb1).games).toBe(1);
    for (let w = 2; w <= CAP; w++) s = playWeek(s, data, game);
    expect(best(s, data, "RB")).toBe(rb2);
    const line = seasonLine(s, rb2);
    expect(line.games).toBeGreaterThan(0);
    expect(line.rushing?.attempts).toBeGreaterThan(0);
  });

  it("the kit is centered by training.json with training on and by pool.json without", () => {
    const off = league(data, 8813, { training: false });
    const centering = (s: FranchiseState): unknown => stateKit(s, data).data.engine.standouts.centering;
    expect(centering(base)).toEqual(data.training.standoutCentering);
    expect(centering(off)).toEqual(data.pool.standoutCentering);
    expect(data.training.standoutCentering).not.toEqual(data.pool.standoutCentering);
    expect(franchiseKit(data, off.settings)).toBe(stateKit(off, data));
  });

  it("the players array is the same one until the log changes", () => {
    const a = currentPlayers(start);
    const passed: FranchiseState = { ...start, season: { ...start.season } };
    expect(currentPlayers(passed)).toBe(a);
    const t = value(trainProject(start, data, "speed"));
    expect(currentPlayers(t)).not.toBe(a);
    expect(currentPlayers(t)).toBe(currentPlayers(t));
    expect(logOf(t)).toHaveLength(1);
  });
});
