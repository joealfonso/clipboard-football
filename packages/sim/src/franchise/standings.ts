// Standings (M4 milestone D): a pure function of the results. Records, percentage (a tie is half a
// win and half a loss), points, division and conference records, games back and the streak, then
// the division orders, conference orders and current playoff seeds from the tiebreakers
// (tiebreak.ts) applied to the results so far. Nothing here is stored (H3): it is re-derived
// whenever asked.

import type { ConferenceStanding, DivisionStanding, FranchiseData, FranchiseResult, FranchiseTeam, GameResult, Placed, PlayoffSeed, Standings, StandingsSource, Streak, TeamId, TeamStanding, WinLossTie } from "../../../shared/src/franchise";
import { err, ok } from "./errors";
import { clubGames, emptyRecord, rankClubs, recordOf } from "./tiebreak";
import type { ClubGame, TiebreakContext } from "./tiebreak";

const count = (n: unknown): boolean => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** The first result standings cannot count, or null. */
function badResult(teams: ReadonlyMap<TeamId, FranchiseTeam>, results: readonly GameResult[]): FranchiseResult<never> | null {
  const seen = new Set<string>();
  for (const r of results) {
    const bad = (reason: "unknownTeam" | "sameTeam" | "badScore" | "badWeek" | "duplicateGame"): FranchiseResult<never> => err({ code: "badResult", gameId: r.gameId, reason });
    if (seen.has(r.gameId)) return bad("duplicateGame");
    seen.add(r.gameId);
    if (!teams.has(r.home) || !teams.has(r.away)) return bad("unknownTeam");
    if (r.home === r.away) return bad("sameTeam");
    if (!(Number.isInteger(r.week) && r.week >= 1)) return bad("badWeek");
    if (![r.score.home, r.score.away, r.touchdowns.home, r.touchdowns.away].every(count)) return bad("badScore");
  }
  return null;
}

/** Ranks with shared places (1, 2, 2, 4), the highest key first. */
function ranks(ids: readonly TeamId[], key: (id: TeamId) => number): Map<TeamId, number> {
  const out = new Map<TeamId, number>();
  for (const id of ids) {
    const k = key(id);
    out.set(id, 1 + ids.filter((o) => key(o) > k).length);
  }
  return out;
}

function streakOf(games: readonly ClubGame[]): Streak | null {
  const kindOf = (g: ClubGame): Streak["kind"] => (g.pointsFor > g.pointsAgainst ? "W" : g.pointsFor < g.pointsAgainst ? "L" : "T");
  const last = games[games.length - 1];
  if (last === undefined) return null;
  const kind = kindOf(last);
  let length = 0;
  for (let i = games.length - 1; i >= 0 && kindOf(games[i] as ClubGame) === kind; i--) length++;
  return { kind, length };
}

/**
 * The standings after the results so far. Division order by the division steps; conference order
 * is the division winners by the wild-card steps, then every other club by them; the seeds are its
 * first `seedsPerConference`. A total order whatever the input order of teams and results.
 */
export function standings(source: StandingsSource, data: FranchiseData): FranchiseResult<Standings> {
  const teams = new Map(source.teams.map((t) => [t.id, t]));
  const results = source.season.results;
  const bad = badResult(teams, results);
  if (bad !== null) return bad;

  const games = clubGames(teams, results);
  const records = new Map<TeamId, WinLossTie>();
  for (const [id, g] of games) records.set(id, recordOf(g));
  const sum = (id: TeamId, f: (g: ClubGame) => number): number => (games.get(id) ?? []).reduce((s, g) => s + f(g), 0);
  const pointsFor = (id: TeamId): number => sum(id, (g) => g.pointsFor);
  const pointsAgainst = (id: TeamId): number => sum(id, (g) => g.pointsAgainst);
  const combinedRank = (ids: readonly TeamId[]): Map<TeamId, number> => {
    const scored = ranks(ids, pointsFor);
    const allowed = ranks(ids, (id) => -pointsAgainst(id));
    return new Map(ids.map((id) => [id, (scored.get(id) ?? 0) + (allowed.get(id) ?? 0)]));
  };

  const conferences = data.league.conferences.map((c) => c.id);
  const allIds = [...teams.keys()];
  const conferenceRank = new Map<TeamId, number>();
  for (const c of conferences) for (const [id, r] of combinedRank(allIds.filter((id) => teams.get(id)?.conference === c))) conferenceRank.set(id, r);

  const ctx: TiebreakContext = {
    seed: source.seed,
    season: source.season.index,
    lists: data.playoffs.tiebreakers,
    teams,
    games,
    records,
    conferenceRank,
    leagueRank: combinedRank(allIds),
    divisionPlace: new Map(),
  };

  const divisions: DivisionStanding[] = [];
  for (const conference of conferences) {
    for (const division of data.league.divisions) {
      const ids = source.teams.filter((t) => t.conference === conference && t.division === division).map((t) => t.id);
      const order = rankClubs(ids, "division", ctx);
      for (const p of order) ctx.divisionPlace.set(p.teamId, p);
      divisions.push({ conference, division, order });
    }
  }

  const conferenceStandings: ConferenceStanding[] = conferences.map((conference) => {
    const own = divisions.filter((d) => d.conference === conference);
    const winners = own.flatMap((d) => (d.order[0] === undefined ? [] : [d.order[0].teamId]));
    const rest = own.flatMap((d) => d.order.slice(1).map((p) => p.teamId));
    const ranked = [...rankClubs(winners, "wildCard", ctx), ...rankClubs(rest, "wildCard", ctx)];
    const order: Placed[] = ranked.map((p, i) => ({ ...p, place: i + 1 }));
    const winnerSet = new Set(winners);
    const seeds: PlayoffSeed[] = order.slice(0, data.playoffs.seedsPerConference).map((p) => ({ seed: p.place, teamId: p.teamId, divisionWinner: winnerSet.has(p.teamId), decidedBy: p.decidedBy }));
    return { conference, order, seeds };
  });

  const leaderOf = new Map<TeamId, TeamId>();
  for (const d of divisions) for (const p of d.order) leaderOf.set(p.teamId, d.order[0]?.teamId ?? p.teamId);

  const byId = [...source.teams].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const table: TeamStanding[] = byId.map((t) => {
    const g = games.get(t.id) ?? [];
    const r = records.get(t.id) ?? emptyRecord();
    const leader = records.get(leaderOf.get(t.id) ?? t.id) ?? r;
    const played = r.wins + r.losses + r.ties;
    return {
      teamId: t.id,
      conference: t.conference,
      division: t.division,
      wins: r.wins,
      losses: r.losses,
      ties: r.ties,
      games: played,
      pct: played === 0 ? 0 : (r.wins + r.ties / 2) / played,
      pointsFor: pointsFor(t.id),
      pointsAgainst: pointsAgainst(t.id),
      netPoints: pointsFor(t.id) - pointsAgainst(t.id),
      touchdownsFor: sum(t.id, (x) => x.touchdownsFor),
      touchdownsAgainst: sum(t.id, (x) => x.touchdownsAgainst),
      divisionRecord: recordOf(g.filter((x) => x.division)),
      conferenceRecord: recordOf(g.filter((x) => x.conference)),
      gamesBack: (leader.wins - r.wins + (r.losses - leader.losses)) / 2,
      streak: streakOf(g),
    };
  });

  return ok({ season: source.season.index, gamesCounted: results.length, teams: table, divisions, conferences: conferenceStandings });
}
