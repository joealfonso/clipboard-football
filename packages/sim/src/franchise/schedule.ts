// The regular-season schedule (M4 milestone C): who meets whom, who hosts and in which week.
// The shape is the NFL's (docs/RULES.md, Franchise schedule): per team six division games, four
// against a rotating division of its own conference, four against a rotating division of the other
// conference, two same-place games and one extra same-place game against the other conference, one
// bye, in weeks 5 to 14. Designed: the rotation tables and limits (data/franchise/schedule.json),
// first-season places as a seeded shuffle, every home and away choice not fixed by the formula, and
// the week placement below.
//
// Week placement. Every team plays one game in each of gamesPerTeam rounds, so each round is a full
// set of games with no team twice. The rounds are built from the formula's parts, which split
// cleanly: a division's double round robin is 2(n - 1) rounds, a pair of divisions playing each
// other is n rounds, the same-place games of a conference are two rounds (the four divisions'
// teams of one place form a cycle of four), and the extra games are one. Parts that share no team
// take their rounds independently, so one week mixes division, conference and same-place games.
// The rounds outside the bye span (weeks firstWeek to lastWeek) become the full weeks. In the span
// there is one week more than rounds: the seeded search moves at most maxPerWeek / 2 games out of each span round into
// that extra week, no team twice, so a team whose game moved rests in its round's week and every
// other team rests in the extra week. Every team rests exactly once and no week rests more than
// maxPerWeek teams. The search draws again, up to solver.maxAttempts, when too few games moved.

import type { FranchiseLeagueConfig, FranchiseResult, FranchiseTeam, PriorRanks, ScheduleConfig, ScheduledGame, ScheduleKind, TeamId } from "../../../shared/src/franchise";
import type { Rng } from "../rng";
import { err, ok } from "./errors";
import { below, shuffled, stream, STREAMS } from "./streams";

/** What a schedule is made from: the league and schedule data and the league's teams (leagueTeams). FranchiseData plus `teams` fits. */
export interface ScheduleStructure {
  readonly league: FranchiseLeagueConfig;
  readonly schedule: ScheduleConfig;
  readonly teams: readonly FranchiseTeam[];
}

/** The generator for a season's schedule: a pure function of the franchise seed and the season index. */
export function scheduleStream(seed: number, seasonIndex: number): Rng {
  return stream(seed, STREAMS.schedule, seasonIndex);
}

/** The generator for a new franchise's first-season places. */
export function priorRanksStream(seed: number): Rng {
  return stream(seed, STREAMS.priorRanks);
}

/** Teams by division, in id order: index [conference][division][place in list]. */
type Divisions = TeamId[][][];

/**
 * First-season prior places (C6): a new franchise has no last season, so each division's places
 * are a seeded permutation of 1 to its team count. The teams are sorted by id before any draw, so
 * the result depends only on the set of teams and the generator, never on the order given:
 * divisions draw in the order of their lowest id, and each division's teams are in id order.
 */
export function firstSeasonRanks(teams: readonly FranchiseTeam[], rng: Rng): PriorRanks {
  const groups = new Map<string, TeamId[]>();
  for (const t of [...teams].sort(byId)) {
    const key = `${t.conference}\u0000${t.division}`;
    const g = groups.get(key);
    if (g === undefined) groups.set(key, [t.id]);
    else g.push(t.id);
  }
  const out: Record<TeamId, number> = {};
  for (const ids of groups.values()) {
    const places = shuffled(
      ids.map((_, i) => i + 1),
      rng,
    );
    ids.forEach((id, i) => (out[id] = places[i] as number));
  }
  return out;
}

/**
 * Whether the league data has the shape the rotation tables are for: two conferences of four
 * divisions, an even number of teams in each. Such a league always gets a schedule at the end of the
 * draft, and any schedule error fails it. A league of another shape (the small leagues the draft
 * tests use) has no regular-season schedule by construction. The same checks open divisionsOf.
 */
export function scheduleCovers(league: FranchiseLeagueConfig): boolean {
  const n = league.teamsPerDivision;
  return league.conferences.length === 2 && league.divisions.length === 4 && n >= 2 && n % 2 === 0;
}

function divisionsOf(structure: ScheduleStructure): FranchiseResult<Divisions> {
  const { league, teams } = structure;
  const n = league.teamsPerDivision;
  if (league.conferences.length !== 2 || league.divisions.length !== 4) return err({ code: "badLeagueStructure", reason: "the rotation tables are for two conferences of four divisions" });
  if (n < 2 || n % 2 !== 0) return err({ code: "badLeagueStructure", reason: "divisions need an even number of teams" });
  const out: Divisions = league.conferences.map(() => league.divisions.map(() => []));
  const seen = new Set<TeamId>();
  for (const t of teams) {
    const c = league.conferences.findIndex((x) => x.id === t.conference);
    const d = league.divisions.indexOf(t.division);
    if (c < 0 || d < 0) return err({ code: "badLeagueStructure", reason: `team ${t.id} is in an unknown conference or division` });
    if (seen.has(t.id)) return err({ code: "badLeagueStructure", reason: `team ${t.id} is listed twice` });
    seen.add(t.id);
    (out[c]?.[d] as TeamId[]).push(t.id);
  }
  for (const conf of out) for (const div of conf) if (div.length !== n) return err({ code: "badLeagueStructure", reason: `a division has ${div.length} teams, league.json says ${n}` });
  // Every later draw shuffles from these lists, so they are put in id order: the schedule depends on the set of teams, not the order given.
  for (const conf of out) for (const div of conf) div.sort(compareIds);
  return ok(out);
}

function compareIds(a: TeamId, b: TeamId): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byId(a: FranchiseTeam, b: FranchiseTeam): number {
  return compareIds(a.id, b.id);
}

/** Each division's teams by prior place: [conference][division][place - 1]. */
function byPlace(structure: ScheduleStructure, divisions: Divisions, ranks: PriorRanks): FranchiseResult<Divisions> {
  const { league } = structure;
  const out: Divisions = [];
  for (let c = 0; c < divisions.length; c++) {
    const conf: TeamId[][] = [];
    for (let d = 0; d < (divisions[c] as TeamId[][]).length; d++) {
      const div = divisions[c]?.[d] as TeamId[];
      const placed: TeamId[] = [];
      for (const id of div) {
        const r = ranks[id];
        if (!Number.isInteger(r) || (r as number) < 1 || (r as number) > div.length || placed[(r as number) - 1] !== undefined) {
          return err({ code: "badPriorRanks", conference: league.conferences[c]?.id as string, division: league.divisions[d] as string });
        }
        placed[(r as number) - 1] = id;
      }
      conf.push(placed);
    }
    out.push(conf);
  }
  return ok(out);
}

interface Pairing {
  readonly home: TeamId;
  readonly away: TeamId;
  readonly kind: ScheduleKind;
  /** The round (0 to gamesPerTeam - 1) it is played in. */
  readonly round: number;
}

/** The n rounds of two divisions playing each other: in round k xs[i] meets ys[i + k], and xs hosts in the first n / 2 rounds. */
function crossRounds(xs: readonly TeamId[], ys: readonly TeamId[], rounds: readonly number[], kind: ScheduleKind, out: Pairing[]): void {
  const n = xs.length;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const x = xs[i] as TeamId;
      const y = ys[(i + k) % n] as TeamId;
      out.push(k < n / 2 ? { home: x, away: y, kind, round: rounds[k] as number } : { home: y, away: x, kind, round: rounds[k] as number });
    }
  }
}

/** A division's double round robin over 2(n - 1) rounds: the circle method on a seeded order, then every pairing again with the hosts swapped. */
function divisionRounds(div: readonly TeamId[], rounds: readonly number[], rng: Rng, out: Pairing[]): void {
  const order = shuffled(div, rng);
  const n = order.length;
  const legs: (readonly [TeamId, TeamId])[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: (readonly [TeamId, TeamId])[] = [[order[n - 1] as TeamId, order[r] as TeamId]];
    for (let k = 1; k < n / 2; k++) pairs.push([order[(r + k) % (n - 1)] as TeamId, order[(r - k + n - 1) % (n - 1)] as TeamId]);
    const first = pairs.map(([a, b]) => (rng.nextFloat() < 0.5 ? ([a, b] as const) : ([b, a] as const)));
    legs.push(first, first.map(([a, b]) => [b, a] as const));
  }
  shuffled(legs, rng).forEach((leg, i) => {
    for (const [home, away] of leg) out.push({ home, away, kind: "division", round: rounds[i] as number });
  });
}

/** Every pairing of the season with its round: always succeeds for a valid structure. */
function pairings(structure: ScheduleStructure, divisions: Divisions, places: Divisions, seasonIndex: number, rng: Rng): Pairing[] {
  const { schedule } = structure;
  const n = structure.league.teamsPerDivision;
  const rounds = shuffled(
    Array.from({ length: schedule.gamesPerTeam }, (_, i) => i),
    rng,
  );
  const cross = rounds.slice(0, n + 1);
  const within = rounds.slice(n + 1);
  const conferenceRow = schedule.rotations.conference[seasonIndex % schedule.rotations.conference.length] as readonly number[];
  const otherRow = schedule.rotations.otherConference[seasonIndex % schedule.rotations.otherConference.length] as readonly number[];
  const extraRow = schedule.rotations.extra[seasonIndex % schedule.rotations.extra.length] as readonly number[];
  const host = schedule.extraGameHost[seasonIndex % schedule.extraGameHost.length] as number;
  const div = (c: number, d: number): TeamId[] => divisions[c]?.[d] as TeamId[];
  const out: Pairing[] = [];

  // Within each conference: two same-place rounds, then per rotation pair n conference-rotation rounds and 2(n - 1) division rounds.
  for (let c = 0; c < 2; c++) {
    const mine = shuffled(within, rng);
    const same = mine.slice(0, 2);
    const rest = mine.slice(2);
    const pairs = [0, 1, 2, 3].filter((d) => d < (conferenceRow[d] as number));
    for (const a of pairs) {
      const b = conferenceRow[a] as number;
      const order = shuffled(rest, rng);
      const [xs, ys] = rng.nextFloat() < 0.5 ? [div(c, a), div(c, b)] : [div(c, b), div(c, a)];
      crossRounds(shuffled(xs, rng), shuffled(ys, rng), order.slice(0, n), "conferenceRotation", out);
      divisionRounds(div(c, a), order.slice(n), rng, out);
      divisionRounds(div(c, b), order.slice(n), rng, out);
    }
    // Same place: with the rotation pairs {a, b} and {e, f}, the cycle a, e, b, f of one place's teams gives two rounds, each team hosting once.
    const [a, b] = [pairs[0] as number, conferenceRow[pairs[0] as number] as number];
    const [e, f] = [pairs[1] as number, conferenceRow[pairs[1] as number] as number];
    for (let r = 0; r < n; r++) {
      const at = (d: number): TeamId => places[c]?.[d]?.[r] as TeamId;
      let cycle = [at(a), at(e), at(b), at(f)];
      if (rng.nextFloat() < 0.5) cycle = cycle.reverse();
      const order = shuffled(same, rng);
      for (let i = 0; i < 4; i++) out.push({ home: cycle[i] as TeamId, away: cycle[(i + 1) % 4] as TeamId, kind: "samePlace", round: order[i % 2] as number });
    }
  }

  // Across the conferences: every division of the first plays its otherConference division over n of the cross rounds and the
  // same-place teams of its extra division in the one left. The two rotations link the divisions into cycles, and every
  // division of a cycle must leave the same cross round for the extra game; each cycle draws it.
  const extraRound: (number | undefined)[] = [];
  for (let d = 0; d < 4; d++) {
    if (extraRound[d] !== undefined) continue;
    const r = cross[below(rng, cross.length)] as number;
    let x = d;
    while (extraRound[x] === undefined) {
      extraRound[x] = r;
      // The first-conference division whose extra division is x's otherConference division.
      x = extraRow.indexOf(otherRow[x] as number);
    }
  }
  for (let d = 0; d < 4; d++) {
    const r = extraRound[d] as number;
    const order = shuffled(
      cross.filter((x) => x !== r),
      rng,
    );
    const [xs, ys] = rng.nextFloat() < 0.5 ? [div(0, d), div(1, otherRow[d] as number)] : [div(1, otherRow[d] as number), div(0, d)];
    crossRounds(shuffled(xs, rng), shuffled(ys, rng), order, "otherConferenceRotation", out);
    for (let p = 0; p < n; p++) {
      const first = places[0]?.[d]?.[p] as TeamId;
      const second = places[1]?.[extraRow[d] as number]?.[p] as TeamId;
      out.push(host === 0 ? { home: first, away: second, kind: "extra", round: r } : { home: second, away: first, kind: "extra", round: r });
    }
  }
  return out;
}

/** One draw of the week placement: the week of each pairing, or null when too few games could move to the extra bye-span week. */
function placeWeeks(schedule: ScheduleConfig, games: readonly Pairing[], teams: number, rng: Rng): number[] | null {
  const { weeks, gamesPerTeam } = schedule;
  const { firstWeek, lastWeek, maxPerWeek } = schedule.byes;
  const windowWeeks = lastWeek - firstWeek + 1;
  const fullWeeks = weeks - windowWeeks;
  const rounds = shuffled(
    Array.from({ length: gamesPerTeam }, (_, i) => i),
    rng,
  );
  const outside = rounds.slice(0, fullWeeks);
  const inside = rounds.slice(fullWeeks);

  // Move games out of the span rounds, round by round in a seeded order, up to the quota each, no team twice.
  const quota = maxPerWeek / 2;
  const need = Math.max(0, Math.ceil((teams - maxPerWeek) / 2));
  const most = Math.min(teams / 2, inside.length * quota);
  if (most < need) return null;
  const goal = need + below(rng, most - need + 1);
  const byRound = new Map<number, number[]>(inside.map((r) => [r, []]));
  games.forEach((g, i) => byRound.get(g.round)?.push(i));
  const moved = new Set<number>();
  const busy = new Set<TeamId>();
  const count = new Map<number, number>(inside.map((r) => [r, 0]));
  let progress = true;
  while (moved.size < goal && progress) {
    progress = false;
    for (const r of shuffled(inside, rng)) {
      if (moved.size >= goal) break;
      if ((count.get(r) as number) >= quota) continue;
      const free = (byRound.get(r) as number[]).filter((i) => !busy.has((games[i] as Pairing).home) && !busy.has((games[i] as Pairing).away));
      if (free.length === 0) continue;
      const i = free[below(rng, free.length)] as number;
      moved.add(i);
      busy.add((games[i] as Pairing).home);
      busy.add((games[i] as Pairing).away);
      count.set(r, (count.get(r) as number) + 1);
      progress = true;
    }
  }
  if (moved.size < need) return null;

  // Weeks outside the span take the full rounds; the span takes its rounds and the extra week in a seeded order.
  const weekOf = new Map<number, number>();
  const before = Array.from({ length: firstWeek - 1 }, (_, i) => i + 1);
  const after = Array.from({ length: weeks - lastWeek }, (_, i) => lastWeek + 1 + i);
  [...before, ...after].forEach((w, i) => weekOf.set(outside[i] as number, w));
  const extraSlot = -1;
  const windowOrder = shuffled([...inside, extraSlot], rng);
  windowOrder.forEach((r, i) => weekOf.set(r, firstWeek + i));
  const extraWeek = weekOf.get(extraSlot) as number;
  return games.map((g, i) => (moved.has(i) ? extraWeek : (weekOf.get(g.round) as number)));
}

/**
 * The season's regular-season schedule (C1 to C6). `priorRanks` is last season's place in its
 * division per team (firstSeasonRanks for a new franchise), `seasonIndex` picks the rotation rows,
 * and `rng` (scheduleStream) draws every choice the formula leaves open. The same inputs give the
 * same schedule. Games are in week order, then by home and away id.
 */
export function generateSchedule(structure: ScheduleStructure, priorRanks: PriorRanks, seasonIndex: number, rng: Rng): FranchiseResult<ScheduledGame[]> {
  if (!Number.isSafeInteger(seasonIndex) || seasonIndex < 0) return err({ code: "badSeasonIndex", seasonIndex });
  const divisions = divisionsOf(structure);
  if (!divisions.ok) return divisions;
  const places = byPlace(structure, divisions.value, priorRanks);
  if (!places.ok) return places;
  const games = pairings(structure, divisions.value, places.value, seasonIndex, rng);
  const { maxAttempts } = structure.schedule.solver;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const weeks = placeWeeks(structure.schedule, games, structure.teams.length, rng);
    if (weeks === null) continue;
    const out: ScheduledGame[] = games.map((g, i) => ({ id: `${g.away}@${g.home}`, week: weeks[i] as number, home: g.home, away: g.away, kind: g.kind }));
    out.sort((x, y) => x.week - y.week || (x.home < y.home ? -1 : x.home > y.home ? 1 : 0) || (x.away < y.away ? -1 : x.away > y.away ? 1 : 0));
    return ok(out);
  }
  return err({ code: "noSchedule", seasonIndex, attempts: maxAttempts });
}
