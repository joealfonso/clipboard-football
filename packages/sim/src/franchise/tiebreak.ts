// Tiebreakers (M4 milestone D): the NFL's division and wild-card procedures, with the step lists
// read from data/franchise/playoffs.json so their order is data (D4). Source: NFL Tiebreaking
// Procedures (docs/RULES.md, "Franchise standings and tiebreakers"). Every value comes from stored scores and touchdown
// counts. The coin toss is the only random step: one draw from a stream named by the franchise
// seed, the season and the sorted ids of the tied clubs, so it does not depend on the order asked.

import type { FranchiseTeam, GameResult, PlaceReason, Placed, PlayoffsConfig, TeamId, TiebreakKind, TiebreakLists, TiebreakStep, WinLossTie } from "../../../shared/src/franchise";
import { below, idKey, STREAMS, stream } from "./streams";

/** One game from one club's side. */
export interface ClubGame {
  readonly gameId: string;
  readonly week: number;
  readonly opponent: TeamId;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly touchdownsFor: number;
  readonly touchdownsAgainst: number;
  readonly division: boolean;
  readonly conference: boolean;
}

/** Everything a step reads, built once per standings call. */
export interface TiebreakContext {
  readonly seed: number;
  readonly season: number;
  readonly lists: PlayoffsConfig["tiebreakers"];
  readonly teams: ReadonlyMap<TeamId, FranchiseTeam>;
  /** Per club, its games in week order. */
  readonly games: ReadonlyMap<TeamId, readonly ClubGame[]>;
  readonly records: ReadonlyMap<TeamId, WinLossTie>;
  /** Rank in points scored plus rank in points allowed, among the club's conference and among the league. */
  readonly conferenceRank: ReadonlyMap<TeamId, number>;
  readonly leagueRank: ReadonlyMap<TeamId, number>;
  /** Filled once the division orders are known: a club's place in its division and how it got it. */
  readonly divisionPlace: Map<TeamId, Placed>;
}

/** An exact ratio, d > 0. Percentages stay exact so equal records compare equal. */
interface Ratio {
  readonly n: number;
  readonly d: number;
}

const cmp = (a: Ratio, b: Ratio): number => a.n * b.d - b.n * a.d;
const whole = (n: number): Ratio => ({ n, d: 1 });
const byId = (a: TeamId, b: TeamId): number => (a < b ? -1 : a > b ? 1 : 0);

export function emptyRecord(): { wins: number; losses: number; ties: number } {
  return { wins: 0, losses: 0, ties: 0 };
}

/** Wins and half of ties over games, as a ratio; null with no game. */
export function pctRatio(r: WinLossTie): Ratio | null {
  const g = r.wins + r.losses + r.ties;
  return g === 0 ? null : { n: 2 * r.wins + r.ties, d: 2 * g };
}

/** A club's percentage for ordering: 0 with no game. */
function pctOf(ctx: TiebreakContext, id: TeamId): Ratio {
  return pctRatio(ctx.records.get(id) ?? emptyRecord()) ?? whole(0);
}

export function recordOf(games: readonly ClubGame[]): WinLossTie {
  const r = emptyRecord();
  for (const g of games) {
    if (g.pointsFor > g.pointsAgainst) r.wins++;
    else if (g.pointsFor < g.pointsAgainst) r.losses++;
    else r.ties++;
  }
  return r;
}

function gamesOf(ctx: TiebreakContext, id: TeamId): readonly ClubGame[] {
  return ctx.games.get(id) ?? [];
}

/** Opponents every club in the set has played, the set's own clubs excluded. */
function commonOpponents(ctx: TiebreakContext, set: readonly TeamId[]): Set<TeamId> {
  const inSet = new Set(set);
  let common: Set<TeamId> | undefined;
  for (const id of set) {
    const opp = new Set(gamesOf(ctx, id).map((g) => g.opponent).filter((o) => !inSet.has(o)));
    const before: Set<TeamId> | undefined = common;
    common = before === undefined ? opp : new Set([...before].filter((o) => opp.has(o)));
  }
  return common ?? new Set<TeamId>();
}

/** Percentages of game lists, or null (step skipped) when any club has fewer than `min` games in its list. */
function pctOfLists(lists: readonly (readonly ClubGame[])[], min: number): Ratio[] | null {
  const out: Ratio[] = [];
  for (const games of lists) {
    if (games.length < Math.max(1, min)) return null;
    out.push(pctRatio(recordOf(games)) ?? whole(0));
  }
  return out;
}

/** Combined percentage of the opponents in `games`, one entry per game; 0 when empty. */
function combined(ctx: TiebreakContext, games: readonly ClubGame[]): Ratio {
  const r = emptyRecord();
  for (const g of games) {
    const o = ctx.records.get(g.opponent) ?? emptyRecord();
    r.wins += o.wins;
    r.losses += o.losses;
    r.ties += o.ties;
  }
  return pctRatio(r) ?? whole(0);
}

const net = (games: readonly ClubGame[]): number => games.reduce((s, g) => s + g.pointsFor - g.pointsAgainst, 0);

/** Every club's value on a step, higher is better, or null when the step does not apply. The coin toss is not a value. */
function values(step: TiebreakStep, set: readonly TeamId[], ctx: TiebreakContext): Ratio[] | null {
  switch (step.rule) {
    case "headToHead": {
      const among = set.map((id) => gamesOf(ctx, id).filter((g) => g.opponent !== id && set.includes(g.opponent)));
      if (!step.sweep) return pctOfLists(among, 1);
      // A sweep: one club beat each of the others (it advances) or lost to each of the others (it drops out).
      const all = (games: readonly ClubGame[], id: TeamId, won: boolean): boolean =>
        set.every((o) => {
          if (o === id) return true;
          const vs = games.filter((g) => g.opponent === o);
          return vs.length > 0 && vs.every((g) => (won ? g.pointsFor > g.pointsAgainst : g.pointsFor < g.pointsAgainst));
        });
      const sweeps = set.map((id, i) => all(among[i] ?? [], id, true));
      if (sweeps.some(Boolean)) return sweeps.map((s) => whole(s ? 1 : 0));
      const swept = set.map((id, i) => all(among[i] ?? [], id, false));
      if (swept.some(Boolean)) return swept.map((s) => whole(s ? 0 : 1));
      return null;
    }
    case "record":
      return pctOfLists(
        set.map((id) => gamesOf(ctx, id).filter((g) => (step.games === "division" ? g.division : g.conference))),
        1,
      );
    case "commonGames": {
      const common = commonOpponents(ctx, set);
      return pctOfLists(
        set.map((id) => gamesOf(ctx, id).filter((g) => common.has(g.opponent))),
        step.minGames,
      );
    }
    case "strengthOfVictory":
      return set.map((id) => combined(ctx, gamesOf(ctx, id).filter((g) => g.pointsFor > g.pointsAgainst)));
    case "strengthOfSchedule":
      return set.map((id) => combined(ctx, gamesOf(ctx, id)));
    case "combinedRank": {
      const ranks = step.among === "conference" ? ctx.conferenceRank : ctx.leagueRank;
      return set.map((id) => whole(-(ranks.get(id) ?? 0)));
    }
    case "netPoints": {
      const common = step.games === "common" ? commonOpponents(ctx, set) : null;
      return set.map((id) => {
        const games = gamesOf(ctx, id);
        if (step.games === "all") return whole(net(games));
        if (step.games === "conference") return whole(net(games.filter((g) => g.conference)));
        return whole(net(games.filter((g) => common?.has(g.opponent) === true)));
      });
    }
    case "netTouchdowns":
      return set.map((id) => whole(gamesOf(ctx, id).reduce((s, g) => s + g.touchdownsFor - g.touchdownsAgainst, 0)));
    case "coinToss":
      return null;
  }
}

/** The coin toss: one draw named by the seed, the season and the sorted tied clubs. */
export function coinToss(seed: number, season: number, clubs: readonly TeamId[]): TeamId {
  const sorted = [...clubs].sort(byId);
  const i = below(stream(seed, STREAMS.coinToss, season, idKey(sorted.join(","))), sorted.length);
  return sorted[i] as TeamId;
}

interface Advance {
  readonly winner: TeamId;
  readonly reason: PlaceReason;
}

/**
 * The one club that advances from a group level on percentage. For a wild-card group the clubs
 * are first reduced to the best-placed club of each division (by the division order). Then the
 * two-club or three-or-more list runs in order: a step that leaves one club advances it; a step
 * that leaves two of three or more restarts them at step 1 of the two-club list; a step that
 * leaves three or more of a larger group goes on to the next step with them.
 */
export function advance(group: readonly TeamId[], kind: TiebreakKind, ctx: TiebreakContext): Advance {
  let set = [...group].sort(byId);
  if (kind === "wildCard") {
    const best = new Map<string, TeamId>();
    for (const id of set) {
      const div = divisionKey(ctx, id);
      const held = best.get(div);
      if (held === undefined || placeOf(ctx, id) < placeOf(ctx, held)) best.set(div, id);
    }
    set = [...best.values()].sort(byId);
    if (set.length === 1) {
      const winner = set[0] as TeamId;
      return { winner, reason: ctx.divisionPlace.get(winner)?.decidedBy ?? { by: "record" } };
    }
  }
  const clubs: keyof TiebreakLists = set.length === 2 ? "twoClubs" : "threeOrMore";
  const steps = ctx.lists[kind][clubs];
  const reason = (step: TiebreakStep): PlaceReason => ({ by: "tiebreak", kind, clubs, step: step.name, rule: step.rule });
  for (const step of steps) {
    if (step.rule === "coinToss") return { winner: coinToss(ctx.seed, ctx.season, set), reason: reason(step) };
    const v = values(step, set, ctx);
    if (v === null) continue;
    let top = v[0] as Ratio;
    for (const x of v) if (cmp(x, top) > 0) top = x;
    const kept = set.filter((_, i) => cmp(v[i] as Ratio, top) === 0);
    if (kept.length === 1) return { winner: kept[0] as TeamId, reason: reason(step) };
    if (kept.length < set.length) {
      if (kept.length === 2) return advance(kept, kind, ctx);
      set = kept;
    }
  }
  // Unreachable with validated data (every list ends with a coin toss).
  const last = steps[steps.length - 1];
  return { winner: coinToss(ctx.seed, ctx.season, set), reason: last === undefined ? { by: "record" } : reason(last) };
}

function divisionKey(ctx: TiebreakContext, id: TeamId): string {
  const t = ctx.teams.get(id);
  return t === undefined ? id : `${t.conference}/${t.division}`;
}

function placeOf(ctx: TiebreakContext, id: TeamId): number {
  return ctx.divisionPlace.get(id)?.place ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Clubs in order: by percentage, and a group level on percentage one club at a time by `advance`,
 * the rest of the group starting again each time. A total order for any input order.
 */
export function rankClubs(clubs: readonly TeamId[], kind: TiebreakKind, ctx: TiebreakContext): Placed[] {
  let remaining = [...clubs].sort(byId);
  const out: Placed[] = [];
  let prev: { pct: Ratio; reason: PlaceReason } | null = null;
  while (remaining.length > 0) {
    let top = pctOf(ctx, remaining[0] as TeamId);
    for (const id of remaining) if (cmp(pctOf(ctx, id), top) > 0) top = pctOf(ctx, id);
    const group = remaining.filter((id) => cmp(pctOf(ctx, id), top) === 0);
    let next: Advance;
    if (group.length === 1) {
      const level = prev !== null && cmp(prev.pct, top) === 0;
      next = { winner: group[0] as TeamId, reason: level && prev !== null ? prev.reason : { by: "record" } };
    } else next = advance(group, kind, ctx);
    out.push({ teamId: next.winner, place: out.length + 1, decidedBy: next.reason });
    remaining = remaining.filter((id) => id !== next.winner);
    prev = { pct: top, reason: next.reason };
  }
  return out;
}

/** Games from each club's side, in week order (game id within a week). */
export function clubGames(teams: ReadonlyMap<TeamId, FranchiseTeam>, results: readonly GameResult[]): Map<TeamId, ClubGame[]> {
  const out = new Map<TeamId, ClubGame[]>();
  for (const id of teams.keys()) out.set(id, []);
  const sorted = [...results].sort((a, b) => a.week - b.week || byId(a.gameId, b.gameId));
  for (const r of sorted) {
    const h = teams.get(r.home);
    const a = teams.get(r.away);
    if (h === undefined || a === undefined) continue;
    const conference = h.conference === a.conference;
    const division = conference && h.division === a.division;
    const side = (us: "home" | "away", them: "home" | "away", opponent: TeamId): ClubGame => ({
      gameId: r.gameId,
      week: r.week,
      opponent,
      pointsFor: r.score[us],
      pointsAgainst: r.score[them],
      touchdownsFor: r.touchdowns[us],
      touchdownsAgainst: r.touchdowns[them],
      division,
      conference,
    });
    out.get(r.home)?.push(side("home", "away", r.away));
    out.get(r.away)?.push(side("away", "home", r.home));
  }
  return out;
}
