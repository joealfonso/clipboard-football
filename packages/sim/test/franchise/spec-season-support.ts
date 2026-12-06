// Helpers for the spec-derived schedule and standings tests (docs/specs/m4-franchise-core.md,
// milestones C and D). Written from the spec, not from packages/sim/src/franchise: an independent
// schedule checker that derives every category from the league structure and the prior places
// (never from the schedule's own `kind` labels alone), a hand-made 32-team league for tiebreaker
// fixtures, a game builder, and seeded random scores over the real milestone C schedule (there is
// no season-play module before milestone E).
//
// Designed constants for these tests live here rather than in tolerances.ts (the test-writer may
// not edit existing test files beyond the lead's one ruling). C5_BUDGET_MS is the spec's designed
// budget, committed before the first run.

import type {
  FranchiseData,
  FranchiseTeam,
  GameResult,
  PriorRanks,
  ScheduledGame,
  ScheduleKind,
  Standings,
  StandingsSource,
  TeamId,
} from "../../../shared/src/franchise";
import {
  firstSeasonRanks,
  generateSchedule,
  leagueTeams,
  priorRanksStream,
  scheduleStream,
} from "../../src/franchise";
import { prng, value } from "./spec-support";

/** C5: at most this many milliseconds per schedule (designed budget, spec C5). */
export const C5_BUDGET_MS = 1000;
/** C5: seeds in the heavy run (spec: 1,000 seeds). */
export const C5_SEEDS = 1000;
export const C5_FIRST_SEED = 1;
/** C5: the slice in the default suite, on its own seeds. */
export const C5_SLICE_SEEDS = 40;
export const C5_SLICE_FIRST_SEED = 90001;
/** D6 and D7: simulated seasons in the heavy run (spec: 200). */
export const D6_SEASONS = 200;
export const D6_FIRST_SEED = 1;
/** D6: the slice in the default suite. */
export const D6_SLICE_SEASONS = 12;
export const D6_SLICE_FIRST_SEED = 91001;

// ---------------------------------------------------------------- schedule

export function structureFor(
  data: FranchiseData,
  seed: number,
): {
  data: FranchiseData;
  teams: FranchiseTeam[];
  structure: FranchiseData & { teams: FranchiseTeam[] };
} {
  const teams = value(leagueTeams(data, seed));
  return { data, teams, structure: { ...data, teams } };
}

/** One season's schedule for a seed with the first-season places, the way a new franchise makes it. */
export function scheduleFor(
  data: FranchiseData,
  seed: number,
  seasonIndex: number,
  ranks?: PriorRanks,
): { teams: FranchiseTeam[]; ranks: PriorRanks; games: ScheduledGame[] } {
  const { teams, structure } = structureFor(data, seed);
  const r = ranks ?? firstSeasonRanks(teams, priorRanksStream(seed));
  return {
    teams,
    ranks: r,
    games: value(
      generateSchedule(
        structure,
        r,
        seasonIndex,
        scheduleStream(seed, seasonIndex),
      ),
    ),
  };
}

const divKey = (t: FranchiseTeam): string => `${t.conference}/${t.division}`;

/** What a team's season looks like, derived from the structure alone. */
export interface TeamSeason {
  /** The own-conference division it plays all four of (rule 2). */
  conferenceRotation: string | null;
  /** The other-conference division it plays all four of (rule 3). */
  otherRotation: string | null;
  /** The other-conference division of its extra game opponent (rule 5). */
  extraDivision: string | null;
  home: number;
}

/**
 * Every violation of C1, C2 and C4 (and the kind labels) in one season's schedule, as readable
 * strings, plus each team's derived season. Empty problems means valid.
 */
export function checkSchedule(
  teams: readonly FranchiseTeam[],
  ranks: PriorRanks,
  games: readonly ScheduledGame[],
  cfg: FranchiseData["schedule"],
): {
  problems: string[];
  seasons: Map<TeamId, TeamSeason>;
  extraHosts: Set<string>;
} {
  const problems: string[] = [];
  const byId = new Map(teams.map((t) => [t.id, t]));
  const seasons = new Map<TeamId, TeamSeason>();
  const extraHosts = new Set<string>();

  // Shape of the list.
  if (games.length !== (teams.length * cfg.gamesPerTeam) / 2)
    problems.push(
      `${games.length} games, expected ${(teams.length * cfg.gamesPerTeam) / 2}`,
    );
  const ids = new Set(games.map((g) => g.id));
  if (ids.size !== games.length) problems.push("duplicate game ids");
  for (const g of games) {
    if (!byId.has(g.home) || !byId.has(g.away))
      problems.push(`${g.id}: unknown team`);
    if (g.home === g.away) problems.push(`${g.id}: a team plays itself`);
    if (!Number.isInteger(g.week) || g.week < 1 || g.week > cfg.weeks)
      problems.push(`${g.id}: week ${g.week} outside 1..${cfg.weeks}`);
  }

  // C1 per team, from opponents.
  for (const t of teams) {
    const mine = games.filter((g) => g.home === t.id || g.away === t.id);
    const opp = (g: ScheduledGame): FranchiseTeam =>
      byId.get(g.home === t.id ? g.away : g.home) as FranchiseTeam;
    const isHome = (g: ScheduledGame): boolean => g.home === t.id;
    const tag = (s: string): void => void problems.push(`${t.id}: ${s}`);
    if (mine.length !== cfg.gamesPerTeam) tag(`${mine.length} games`);

    const kindOk = (g: ScheduledGame, k: ScheduleKind): void => {
      if (g.kind !== k) tag(`game ${g.id} labeled ${g.kind}, is ${k}`);
    };

    // Rule 1: division rivals home and away.
    const rivals = teams.filter(
      (o) => o.id !== t.id && divKey(o) === divKey(t),
    );
    for (const r of rivals) {
      const vs = mine.filter((g) => opp(g).id === r.id);
      if (vs.length !== 2 || vs.filter(isHome).length !== 1)
        tag(
          `vs division rival ${r.id}: ${vs.length} games, ${vs.filter(isHome).length} home`,
        );
      for (const g of vs) kindOk(g, "division");
    }

    // Rules 2 and 4: the other divisions of its conference.
    const confDivs = [
      ...new Set(
        teams
          .filter(
            (o) => o.conference === t.conference && divKey(o) !== divKey(t),
          )
          .map(divKey),
      ),
    ];
    let conferenceRotation: string | null = null;
    const samePlace: ScheduledGame[] = [];
    for (const d of confDivs) {
      const vs = mine.filter((g) => divKey(opp(g)) === d);
      const members = teams.filter((o) => divKey(o) === d);
      if (vs.length === members.length) {
        if (conferenceRotation !== null)
          tag(`two full conference divisions ${conferenceRotation} and ${d}`);
        conferenceRotation = d;
        if (new Set(vs.map((g) => opp(g).id)).size !== members.length)
          tag(`conference rotation ${d}: not each team once`);
        if (vs.filter(isHome).length !== members.length / 2)
          tag(`conference rotation ${d}: ${vs.filter(isHome).length} home`);
        for (const g of vs) kindOk(g, "conferenceRotation");
      } else if (vs.length === 1) {
        const o = opp(vs[0] as ScheduledGame);
        if (ranks[o.id] !== ranks[t.id])
          tag(
            `same-place game vs ${o.id}: places ${ranks[t.id]} and ${ranks[o.id]}`,
          );
        samePlace.push(vs[0] as ScheduledGame);
        kindOk(vs[0] as ScheduledGame, "samePlace");
      } else tag(`${vs.length} games vs conference division ${d}`);
    }
    if (conferenceRotation === null) tag("no conference rotation division");
    if (samePlace.length !== 2 || samePlace.filter(isHome).length !== 1)
      tag(
        `same-place: ${samePlace.length} games, ${samePlace.filter(isHome).length} home`,
      );

    // Rules 3 and 5: the other conference.
    const otherDivs = [
      ...new Set(
        teams.filter((o) => o.conference !== t.conference).map(divKey),
      ),
    ];
    let otherRotation: string | null = null;
    let extraDivision: string | null = null;
    for (const d of otherDivs) {
      const vs = mine.filter((g) => divKey(opp(g)) === d);
      const members = teams.filter((o) => divKey(o) === d);
      if (vs.length === members.length) {
        if (otherRotation !== null) tag(`two full other-conference divisions`);
        otherRotation = d;
        if (new Set(vs.map((g) => opp(g).id)).size !== members.length)
          tag(`other rotation ${d}: not each team once`);
        if (vs.filter(isHome).length !== members.length / 2)
          tag(`other rotation ${d}: ${vs.filter(isHome).length} home`);
        for (const g of vs) kindOk(g, "otherConferenceRotation");
      } else if (vs.length === 1) {
        const g = vs[0] as ScheduledGame;
        const o = opp(g);
        if (extraDivision !== null) tag(`two extra games`);
        extraDivision = d;
        if (ranks[o.id] !== ranks[t.id])
          tag(
            `extra game vs ${o.id}: places ${ranks[t.id]} and ${ranks[o.id]}`,
          );
        kindOk(g, "extra");
        extraHosts.add((byId.get(g.home) as FranchiseTeam).conference);
      } else if (vs.length !== 0)
        tag(`${vs.length} games vs other-conference division ${d}`);
    }
    if (otherRotation === null) tag("no other-conference rotation division");
    if (extraDivision === null) tag("no extra game");

    seasons.set(t.id, {
      conferenceRotation,
      otherRotation,
      extraDivision,
      home: mine.filter(isHome).length,
    });
  }

  // C2: one conference hosts every extra game; its teams have 9 home games, the others 8.
  if (extraHosts.size !== 1)
    problems.push(`extra games hosted by ${[...extraHosts].join(", ")}`);
  const host = [...extraHosts][0];
  for (const t of teams) {
    const h = seasons.get(t.id)?.home;
    const want =
      t.conference === host
        ? Math.ceil(cfg.gamesPerTeam / 2)
        : Math.floor(cfg.gamesPerTeam / 2);
    if (h !== want) problems.push(`${t.id}: ${h} home games, expected ${want}`);
  }

  // C4: weeks and byes.
  const { firstWeek, lastWeek, maxPerWeek } = cfg.byes;
  for (let w = 1; w <= cfg.weeks; w++) {
    const week = games.filter((g) => g.week === w);
    const playing = week.flatMap((g) => [g.home, g.away]);
    if (new Set(playing).size !== playing.length)
      problems.push(`week ${w}: a team plays twice`);
    const resting = teams.length - playing.length;
    if (w < firstWeek || w > lastWeek) {
      if (week.length !== teams.length / 2)
        problems.push(`week ${w}: ${week.length} games outside the bye window`);
    } else if (resting % 2 !== 0 || resting > maxPerWeek)
      problems.push(`week ${w}: ${resting} teams on bye`);
  }
  for (const t of teams) {
    const played = new Set(
      games
        .filter((g) => g.home === t.id || g.away === t.id)
        .map((g) => g.week),
    );
    const byes = Array.from({ length: cfg.weeks }, (_, i) => i + 1).filter(
      (w) => !played.has(w),
    );
    if (byes.length !== 1) problems.push(`${t.id}: ${byes.length} byes`);
    else if ((byes[0] as number) < firstWeek || (byes[0] as number) > lastWeek)
      problems.push(`${t.id}: bye in week ${byes[0]}`);
  }
  return { problems, seasons, extraHosts };
}

/** A random permutation of 1..4 per division from a plain generator (prior places a rollover might pass). */
export function randomRanks(
  teams: readonly FranchiseTeam[],
  rand: () => number,
): PriorRanks {
  const out: Record<TeamId, number> = {};
  const groups = new Map<string, TeamId[]>();
  for (const t of teams)
    groups.set(divKey(t), [...(groups.get(divKey(t)) ?? []), t.id]);
  for (const ids of groups.values()) {
    const places = ids.map((_, i) => i + 1);
    for (let i = places.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [places[i], places[j]] = [places[j] as number, places[i] as number];
    }
    ids.forEach((id, i) => (out[id] = places[i] as number));
  }
  return out;
}

// ---------------------------------------------------------------- standings fixtures

const CONFS = ["founders", "frontier"] as const;
const DIVS = ["North", "South", "East", "West"] as const;

/**
 * A hand-made league: T00 to T03 Founders North, T04 to T07 South, T08 to T11 East, T12 to T15
 * West, T16 to T31 the Frontier Conference in the same division order.
 */
export function fixtureTeams(): FranchiseTeam[] {
  const out: FranchiseTeam[] = [];
  for (let i = 0; i < 32; i++) {
    out.push({
      id: `T${String(i).padStart(2, "0")}`,
      place: `Place ${i}`,
      nickname: `Club ${i}`,
      conference: CONFS[Math.floor(i / 16)] as string,
      division: DIVS[Math.floor((i % 16) / 4)] as string,
    });
  }
  return out;
}

/** A game as written in a fixture: home, away, home points, away points, and touchdowns (0 when left out). */
export type G = readonly [
  home: string,
  away: string,
  hs: number,
  as: number,
  htd?: number,
  atd?: number,
];

/**
 * Results from fixture games in the order written: each game goes in the first week where neither
 * team has played, so no team plays twice in a week and each team's games keep their written order.
 */
export function results(games: readonly G[]): GameResult[] {
  const lastWeek = new Map<string, number>();
  return games.map(([home, away, hs, as, htd = 0, atd = 0], i) => {
    const week = Math.max(lastWeek.get(home) ?? 0, lastWeek.get(away) ?? 0) + 1;
    lastWeek.set(home, week);
    lastWeek.set(away, week);
    return {
      gameId: `F${i + 1}`,
      week,
      home,
      away,
      score: { home: hs, away: as },
      touchdowns: { home: htd, away: atd },
    };
  });
}

export function source(
  seed: number,
  teams: readonly FranchiseTeam[],
  res: readonly GameResult[],
  index = 0,
): StandingsSource {
  return { seed, teams, season: { index, results: res } };
}

/** A copy of `xs` in a seeded order. */
export function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

// ---------------------------------------------------------------- simulated seasons (D6, D7)

/** Scores a real game could end with; drawn uniformly, so ties happen (about 1 in 20) and records level often. */
const SCORES = [
  0, 3, 6, 7, 10, 13, 14, 16, 17, 20, 21, 23, 24, 27, 28, 30, 31, 34, 35, 38,
] as const;

/**
 * A season of seeded random results over the real milestone C schedule for a franchise seed. Each
 * score's touchdowns are a random count no larger than score / 6. Nothing is read from the season
 * code (milestone E does not exist yet).
 */
export function simulatedSeason(
  data: FranchiseData,
  seed: number,
): StandingsSource {
  const { teams, games } = scheduleFor(data, seed, 0);
  const rand = prng(seed * 2654435761);
  const pick = (): number =>
    SCORES[Math.floor(rand() * SCORES.length)] as number;
  const tds = (score: number): number =>
    Math.floor(rand() * (Math.floor(score / 6) + 1));
  const res: GameResult[] = games.map((g) => {
    const hs = pick();
    const as = pick();
    return {
      gameId: g.id,
      week: g.week,
      home: g.home,
      away: g.away,
      score: { home: hs, away: as },
      touchdowns: { home: tds(hs), away: tds(as) },
    };
  });
  return { seed, teams, season: { index: 0, results: res } };
}

// ---------------------------------------------------------------- order checks (D6)

/** Every way an ordering can fail to be total, plus the seed rules; empty when fine. */
export function orderProblems(
  s: Standings,
  d: FranchiseData,
  teams: readonly FranchiseTeam[],
): string[] {
  const out: string[] = [];
  for (const div of s.divisions) {
    const members = teams
      .filter(
        (t) => t.conference === div.conference && t.division === div.division,
      )
      .map((t) => t.id);
    if (
      [...div.order.map((p) => p.teamId)].sort().join() !==
      [...members].sort().join()
    )
      out.push(`${div.conference} ${div.division}: order is not its clubs`);
    if (div.order.some((p, i) => p.place !== i + 1))
      out.push(`${div.conference} ${div.division}: places`);
  }
  for (const c of s.conferences) {
    const members = teams
      .filter((t) => t.conference === c.conference)
      .map((t) => t.id);
    if (
      [...c.order.map((p) => p.teamId)].sort().join() !==
      [...members].sort().join()
    )
      out.push(`${c.conference}: order is not its clubs`);
    const winners = new Set(
      s.divisions
        .filter((x) => x.conference === c.conference)
        .map((x) => x.order[0]?.teamId),
    );
    const seeds = c.seeds;
    if (seeds.length !== d.playoffs.seedsPerConference)
      out.push(`${c.conference}: ${seeds.length} seeds`);
    if (
      seeds.some((x, i) => x.seed !== i + 1 || x.teamId !== c.order[i]?.teamId)
    )
      out.push(`${c.conference}: seeds are not the head of the order`);
    if (
      new Set(seeds.slice(0, winners.size).map((x) => x.teamId)).size !==
        winners.size ||
      seeds
        .slice(0, winners.size)
        .some((x) => !winners.has(x.teamId) || !x.divisionWinner)
    )
      out.push(`${c.conference}: seeds 1 to 4 are not the division winners`);
    if (
      seeds
        .slice(winners.size)
        .some((x) => winners.has(x.teamId) || x.divisionWinner)
    )
      out.push(`${c.conference}: a division winner seeded as a wild card`);
  }
  return out;
}

/** Division orders and conference orders (with seeds and reasons), for comparing two runs. */
export function orderKey(s: Standings): string {
  return JSON.stringify({ divisions: s.divisions, conferences: s.conferences });
}
