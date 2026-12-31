// The season's screens (docs/specs/m4-franchise-screens.md, slice 3: F7 hub, F8 league, F11 week
// results, F12 champion): every word and number they show, derived from the worker's replies only.
// Pure: no DOM, no storage, no timers, no sim. Nothing here plays, seeds, ranks or orders a
// standings table: the core sends those (SeasonView, Standings, Bracket); this file only picks and
// words them.

import type { Bracket, BracketGame, BracketRound, FranchiseTeam, Position, SeasonResult, Staff, StoredTeamBox, Standings, TeamId, TeamStanding, TeamSummary, WinLossTie } from "@clipboard-football/shared";
import type { FranchiseGamePeek, LeagueFacts, Matchup, SeasonView, TeamSummary as GameTeam } from "../engine/protocol";
import { conferenceName, ordinal, recordText } from "./franchiseMenu";
import { clockText, periodText } from "./text";
import { placeOf } from "./tokens";

/** One game of the open week or round, as F11 lists it. */
export interface WeekGame {
  readonly id: string;
  readonly home: TeamId;
  readonly away: TeamId;
}

/** The open week's games (the open round's in the playoffs), in schedule order; none outside them. */
export function weekGames(view: Pick<SeasonView, "phase" | "openWeek" | "openRound" | "schedule" | "playoffGames">): WeekGame[] {
  if (view.phase === "regularSeason" && view.openWeek !== null) return view.schedule.filter((g) => g.week === view.openWeek).map(({ id, home, away }) => ({ id, home, away }));
  if (view.phase === "playoffs" && view.openRound !== null) return view.playoffGames.filter((g) => g.round === view.openRound).map(({ id, home, away }) => ({ id, home, away }));
  return [];
}

/** F11's order: the user's game first, then schedule order (spec F11, how the week is simmed). */
export function userFirst(games: readonly WeekGame[], userTeam: TeamId): WeekGame[] {
  const mine = games.filter((g) => g.home === userTeam || g.away === userTeam);
  return [...mine, ...games.filter((g) => !mine.includes(g))];
}

/** Every final game the view holds, regular season and playoffs, by id. */
export function resultsById(view: Pick<SeasonView, "results" | "playoffResults">): Map<string, SeasonResult> {
  return new Map([...view.results, ...view.playoffResults].map((r) => [r.gameId, r]));
}

/** What the hub's next-game area shows (F7 States); app-side from the season view, since `userGame` is null in several of them. */
export type HubKind = "game" | "bye" | "ownFinal" | "inProgress" | "out" | "firstRoundBye" | "complete";

export interface HubState {
  readonly kind: HubKind;
  /** The user's game this week or round (to play, in progress, or final). */
  readonly game: WeekGame | null;
  /** His game's result when it is final this week. */
  readonly result: SeasonResult | null;
  readonly playoffs: boolean;
}

/**
 * F7's state. `byes`: the open round's first-round byes (BracketRound.byes), so a seed with a bye
 * reads "First-round bye." and not "Your season is over."
 */
export function hubState(view: SeasonView, userTeam: TeamId, byes: readonly TeamId[] = []): HubState {
  const playoffs = view.phase === "playoffs";
  if (view.phase === "complete") return { kind: "complete", game: null, result: null, playoffs: false };
  const games = weekGames(view);
  const mine = games.find((g) => g.home === userTeam || g.away === userTeam) ?? null;
  const done = mine === null ? null : (resultsById(view).get(mine.id) ?? null);
  if (view.inProgress !== null) return { kind: "inProgress", game: mine, result: null, playoffs };
  if (mine !== null && done !== null) return { kind: "ownFinal", game: mine, result: done, playoffs };
  if (mine !== null) return { kind: "game", game: mine, result: null, playoffs };
  if (!playoffs) return { kind: "bye", game: null, result: null, playoffs };
  return { kind: byes.includes(userTeam) ? "firstRoundBye" : "out", game: null, result: null, playoffs };
}

/** "3-1" with no ties, "3-1-1" with ties (as F1's note). */
export function wlt(r: WinLossTie): string {
  return recordText(r);
}

/** The NFL percentage: ".750", "1.000", ".000"; ties count half (TeamStanding.pct). */
export function pctText(pct: number): string {
  return pct >= 1 ? "1.000" : pct.toFixed(3).replace(/^0/, "");
}

/** "W4", "L1", "T1", or "" with no game. */
export function streakText(s: TeamStanding["streak"]): string {
  return s === null ? "" : `${s.kind}${s.length}`;
}

/** A team's standing, or undefined while the standings are loading. */
export function standingOf(st: Standings | null, id: TeamId): TeamStanding | undefined {
  return st?.teams.find((t) => t.teamId === id);
}

/** Where the user's team sits in its division: its place and the division's conference and name. */
export function divisionPlace(st: Standings, id: TeamId): { readonly place: number; readonly conference: string; readonly division: string } | null {
  for (const d of st.divisions) {
    const p = d.order.find((x) => x.teamId === id);
    if (p !== undefined) return { place: p.place, conference: d.conference, division: d.division };
  }
  return null;
}

/** F7's header note: "2nd in the Founders Conference North". */
export function divisionPlaceText(st: Standings, id: TeamId, league: LeagueFacts | null): string {
  const p = divisionPlace(st, id);
  return p === null ? "" : `${ordinal(p.place)} in the ${conferenceName(league, p.conference)} ${p.division}`;
}

/** The round's name in `bracket` for a round number, or null. */
export function roundName(bracket: Bracket | null, round: number | null): string | null {
  if (bracket === null || round === null) return null;
  return bracket.rounds.find((r) => r.round === round)?.name ?? null;
}

/** The title game's name: the last round's (spec F12: "the title game's name from bracket"). */
export function titleGameName(bracket: Bracket | null): string | null {
  return bracket?.rounds.at(-1)?.name ?? null;
}

/** F7's week at the right of the header: "Week 5 of 18", the round's name in the playoffs, "Season complete". */
export function weekText(view: SeasonView, bracket: Bracket | null): string {
  if (view.phase === "complete") return "Season complete";
  if (view.phase === "playoffs") return roundName(bracket, view.openRound) ?? "Playoffs";
  return view.openWeek === null ? "" : `Week ${view.openWeek} of ${view.weeks}`;
}

/** A final game as one line: the winner first, "Herons 24, Otters 17"; a tie away first. */
export function scoreLine(r: Pick<SeasonResult, "home" | "away" | "score">, nick: (id: TeamId) => string): string {
  const homeFirst = r.score.home > r.score.away;
  const [a, b] = homeFirst ? (["home", "away"] as const) : (["away", "home"] as const);
  return `${nick(r[a])} ${r.score[a]}, ${nick(r[b])} ${r.score[b]}`;
}

/** The user's latest final game in the view (regular season or playoffs), or null. */
export function lastUserResult(view: Pick<SeasonView, "results" | "playoffResults">, userTeam: TeamId): SeasonResult | null {
  const mine = (rs: readonly SeasonResult[]): SeasonResult[] => rs.filter((r) => r.home === userTeam || r.away === userTeam);
  const p = mine(view.playoffResults);
  if (p.length > 0) return p.reduce((a, b) => (b.week > a.week ? b : a));
  const s = mine(view.results);
  return s.length === 0 ? null : s.reduce((a, b) => (b.week > a.week ? b : a));
}

/** F7's line under the table: "Last week: Herons 24, Otters 17." ("Last game:" in the playoffs and after). */
export function lastResultLine(view: SeasonView, userTeam: TeamId, nick: (id: TeamId) => string): string | null {
  const r = lastUserResult(view, userTeam);
  if (r === null) return null;
  const playoff = view.playoffResults.some((x) => x.gameId === r.gameId);
  const lastWeek = !playoff && view.phase === "regularSeason" && view.openWeek !== null && r.week === view.openWeek - 1;
  return `${lastWeek ? "Last week" : "Last game"}: ${scoreLine(r, nick)}${r.overtime ? " (OT)" : ""}.`;
}

/** The seed a team holds in its conference's seeds, or null when it is outside them. */
export function seedOf(st: Standings | null, id: TeamId): number | null {
  for (const c of st?.conferences ?? []) {
    const s = c.seeds.find((x) => x.teamId === id);
    if (s !== undefined) return s.seed;
  }
  return null;
}

/** F7, regular season: "If the season ended today: 5th seed." or "... out of the playoffs." */
export function seedTodayLine(st: Standings, id: TeamId): string {
  const s = seedOf(st, id);
  return `If the season ended today: ${s === null ? "out of the playoffs" : `${ordinal(s)} seed`}.`;
}

/** F7, playoffs out: "Your season is over. 9-8, 3rd in the Founders Conference North." */
export function seasonOverLine(st: Standings, id: TeamId, league: LeagueFacts | null): string {
  const t = standingOf(st, id);
  const where = divisionPlaceText(st, id, league);
  return `Your season is over.${t === undefined ? "" : ` ${wlt(t)}${where === "" ? "" : `, ${where}`}.`}`;
}

/** W4's note for "Resume the game": "Comets 7, Herons 10, 2nd 14:53", or "Coin toss" before the toss is settled. */
export function peekNote(p: FranchiseGamePeek, nick: (id: TeamId) => string): string {
  if (!p.started) return "Coin toss";
  return `${nick(p.away)} ${p.score.away}, ${nick(p.home)} ${p.score.home}, ${periodText(p.period, p.regulation)} ${clockText(p.clock)}`;
}

// ---------------------------------------------------------------- F11 week results

/** A game line's status: "Final", "Final, OT", "Couldn't finish", "Simulating...", or "" while it waits. */
export function gameStatus(r: Pick<SeasonResult, "overtime"> | undefined, o: { readonly running: boolean; readonly failed: boolean }): string {
  if (r !== undefined) return r.overtime ? "Final, OT" : "Final";
  if (o.failed) return "Couldn't finish";
  return o.running ? "Simulating..." : "";
}

/** Which side won a final game, or "tie" (F11: the winner's name and score are weight 600; a tie reads "Tie"). */
export function winnerOf(r: Pick<SeasonResult, "score">): "home" | "away" | "tie" {
  return r.score.home === r.score.away ? "tie" : r.score.home > r.score.away ? "home" : "away";
}

/** F11's header while simulating: "Simulating: 9 of 16 games"; when every game is final, "All 16 games are final." ("The game is final." for a round of one). */
export function progressText(done: number, total: number): string {
  if (done >= total) return total === 1 ? "The game is final." : `All ${total} games are final.`;
  return `Simulating: ${done} of ${total} ${total === 1 ? "game" : "games"}`;
}

/** F11's title: "Week 5 results", or the round's name in the playoffs. */
export function weekResultsTitle(o: { readonly week: number | null; readonly round: string | null }): string {
  return o.round !== null ? `${o.round} results` : `Week ${o.week ?? ""} results`;
}

// ---------------------------------------------------------------- F8 standings

export interface StandingLine {
  readonly teamId: TeamId;
  /** The place in its group (division, conference or the playoff picture). */
  readonly place: number;
  readonly s: TeamStanding;
}

export interface StandingGroup {
  readonly heading: string;
  readonly lines: readonly StandingLine[];
}

const byId = (st: Standings): Map<TeamId, TeamStanding> => new Map(st.teams.map((t) => [t.teamId, t]));

/** F8 Division view: eight groups of four in the core's division order, the user's division first. */
export function divisionGroups(st: Standings, userTeam: TeamId, league: LeagueFacts | null): StandingGroup[] {
  const t = byId(st);
  const groups = st.divisions.map((d) => ({
    heading: `${conferenceName(league, d.conference)} ${d.division}`,
    mine: d.order.some((p) => p.teamId === userTeam),
    lines: d.order.flatMap((p) => {
      const s = t.get(p.teamId);
      return s === undefined ? [] : [{ teamId: p.teamId, place: p.place, s }];
    }),
  }));
  return [...groups.filter((g) => g.mine), ...groups.filter((g) => !g.mine)].map(({ heading, lines }) => ({ heading, lines }));
}

/** F8 Conference view: two groups of sixteen in ConferenceStanding.order. */
export function conferenceGroups(st: Standings, league: LeagueFacts | null): StandingGroup[] {
  const t = byId(st);
  return st.conferences.map((c) => ({
    heading: conferenceName(league, c.conference),
    lines: c.order.flatMap((p) => {
      const s = t.get(p.teamId);
      return s === undefined ? [] : [{ teamId: p.teamId, place: p.place, s }];
    }),
  }));
}

/** What a seed holds, in words: "1st seed, first-round bye", "5th seed". `byes`: the seeds that skip round 1. */
export function seedHolds(seed: number, byes: number): string {
  return seed <= byes ? `${ordinal(seed)} seed, first-round bye` : `${ordinal(seed)} seed`;
}

export interface PicturePart {
  readonly heading: string;
  readonly seeds: readonly (StandingLine & { readonly holds: string })[];
  /** The teams outside the seeds, in conference order (W-L-T and Pct only). */
  readonly outside: readonly StandingLine[];
}

/**
 * F8 Playoff picture: per conference the seeds in order with what each holds, the playoff line after
 * the last seed, then the teams outside in order. No games-back figure (C10), no clinched column (core D).
 * `byes`: how many seeds a conference rests in round 1 (from the bracket; 1 in the shipped data).
 */
export function playoffPicture(st: Standings, league: LeagueFacts | null, byes: number): PicturePart[] {
  const t = byId(st);
  return st.conferences.map((c) => {
    const seeded = new Set(c.seeds.map((s) => s.teamId));
    return {
      heading: conferenceName(league, c.conference),
      seeds: c.seeds.flatMap((s) => {
        const x = t.get(s.teamId);
        return x === undefined ? [] : [{ teamId: s.teamId, place: s.seed, s: x, holds: seedHolds(s.seed, byes) }];
      }),
      outside: c.order.flatMap((p) => {
        const x = t.get(p.teamId);
        return x === undefined || seeded.has(p.teamId) ? [] : [{ teamId: p.teamId, place: p.place, s: x }];
      }),
    };
  });
}

/** How many seeds sit out a conference's first round (the bracket's round 1 byes in one conference). */
export function byeCount(bracket: Bracket | null): number {
  const r = bracket?.rounds[0];
  if (r === undefined) return 0;
  const counts = new Map<string, number>();
  for (const b of r.byes) counts.set(b.conference, (counts.get(b.conference) ?? 0) + 1);
  return Math.max(0, ...counts.values());
}

// ---------------------------------------------------------------- F8 schedule

export interface ScheduleLine {
  readonly week: number;
  /** null on a bye. */
  readonly gameId: string | null;
  readonly home: boolean;
  readonly opponent: TeamId | null;
  /** "W 24-17", "L 13-20", "T 20-20", "Bye", or "" when unplayed. */
  readonly result: string;
  readonly played: boolean;
}

/** F8 Schedule, My team: one line per week, "at" or "vs" the opponent, the result, or "Bye". */
export function myScheduleLines(view: Pick<SeasonView, "weeks" | "schedule" | "results">, userTeam: TeamId): ScheduleLine[] {
  const res = new Map(view.results.map((r) => [r.gameId, r]));
  return Array.from({ length: view.weeks }, (_, i) => {
    const week = i + 1;
    const g = view.schedule.find((x) => x.week === week && (x.home === userTeam || x.away === userTeam));
    if (g === undefined) return { week, gameId: null, home: false, opponent: null, result: "Bye", played: false };
    const home = g.home === userTeam;
    const r = res.get(g.id);
    if (r === undefined) return { week, gameId: g.id, home, opponent: home ? g.away : g.home, result: "", played: false };
    const mine = home ? r.score.home : r.score.away;
    const theirs = home ? r.score.away : r.score.home;
    const letter = mine > theirs ? "W" : mine < theirs ? "L" : "T";
    return { week, gameId: g.id, home, opponent: home ? g.away : g.home, result: `${letter} ${mine}-${theirs}`, played: true };
  });
}

/** F8 Schedule, By week: the week's games in schedule order with their results when final. */
export function weekScheduleLines(view: Pick<SeasonView, "schedule" | "results">, week: number): { readonly game: WeekGame; readonly result: SeasonResult | null }[] {
  const res = new Map(view.results.map((r) => [r.gameId, r]));
  return view.schedule.filter((g) => g.week === week).map(({ id, home, away }) => ({ game: { id, home, away }, result: res.get(id) ?? null }));
}

/** The week F8's schedule opens on: the open week, the last week once the regular season is over. */
export function scheduleWeek(view: Pick<SeasonView, "openWeek" | "weeks">): number {
  return view.openWeek ?? view.weeks;
}

// ---------------------------------------------------------------- F8 bracket

/** One slot of a bracket game as drawn: a team with its seed, or "To be decided" (C11). */
export type BracketSlotText = { readonly teamId: TeamId; readonly seed: number; readonly score: number | null; readonly won: boolean } | null;

export interface BracketGameText {
  readonly game: BracketGame;
  readonly round: number;
  /** Away on the top line, home under it (the host), each null while not known. */
  readonly top: BracketSlotText;
  readonly bottom: BracketSlotText;
  /** Both teams known: the connector may be drawn (A5). */
  readonly decided: boolean;
  readonly played: boolean;
}

function slotText(g: BracketGame, side: "home" | "away"): BracketSlotText {
  const s = g[side];
  if (s === null) return null;
  const r = g.result;
  return { teamId: s.teamId, seed: s.seed, score: r === null ? null : r.score[side], won: r !== null && r.winner === s.teamId };
}

function gameText(g: BracketGame, round: number): BracketGameText {
  return { game: g, round, top: slotText(g, "away"), bottom: slotText(g, "home"), decided: g.home !== null && g.away !== null, played: g.result !== null };
}

export interface BracketColumn {
  readonly round: number;
  readonly name: string;
  /** The conference id, or null for the title game. */
  readonly conference: string | null;
  readonly games: readonly BracketGameText[];
  /** Teams that skip this round in this conference. */
  readonly byes: readonly { readonly teamId: TeamId; readonly seed: number }[];
}

/**
 * F8 Bracket's columns, left to right: the first conference's rounds in order, the title game, then
 * the second conference's rounds in reverse (it flows in from the right). Names from `bracket` only.
 */
export function bracketColumns(bracket: Bracket, league: LeagueFacts | null): BracketColumn[] {
  const confs = (league?.conferences ?? []).map((c) => c.id);
  const ids = confs.length > 0 ? confs : [...new Set(bracket.rounds.flatMap((r) => r.games.map((g) => g.conference)).filter((c): c is string => c !== null))];
  const conf = (r: BracketRound, c: string): BracketColumn => ({
    round: r.round,
    name: r.name,
    conference: c,
    games: r.games.filter((g) => g.conference === c).map((g) => gameText(g, r.round)),
    byes: r.byes.filter((b) => b.conference === c).map(({ teamId, seed }) => ({ teamId, seed })),
  });
  const confRounds = bracket.rounds.filter((r) => r.games.some((g) => g.conference !== null));
  const title = bracket.rounds.filter((r) => r.games.length > 0 && r.games.every((g) => g.conference === null));
  const left = ids[0] === undefined ? [] : confRounds.map((r) => conf(r, ids[0] as string));
  const right = ids[1] === undefined ? [] : [...confRounds].reverse().map((r) => conf(r, ids[1] as string));
  const mid = title.map((r) => ({ round: r.round, name: r.name, conference: null, games: r.games.map((g) => gameText(g, r.round)), byes: [] }));
  return [...left, ...mid, ...right];
}

/** One connector (A5): from a feeding game (or a first-round bye) to the next-round game its team plays in. Element ids as bracketView draws them. */
export interface BracketLink {
  readonly from: string;
  readonly to: string;
}

/** The element id of a game in bracketView (its index in column order) and of a first-round bye. */
export const bracketGameId = (i: number): string => `br-${i}`;
export const bracketByeId = (teamId: TeamId): string => `br-bye-${teamId}`;

/**
 * F8's connectors (DESIGN.md Bracket, A5): drawn only for a next-round game whose two teams are both
 * known, from the game each team won in the round before (or its first-round bye) to that game.
 * Nothing before that: later rounds reseed, so no line may point at a slot not yet filled.
 */
export function bracketLinks(cols: readonly BracketColumn[]): BracketLink[] {
  const index = new Map<BracketGameText, number>();
  let i = 0;
  for (const c of cols) for (const g of c.games) index.set(g, i++);
  const out: BracketLink[] = [];
  for (const c of cols) {
    for (const g of c.games) {
      if (!g.decided || g.top === null || g.bottom === null) continue;
      const teams = new Set([g.top.teamId, g.bottom.teamId]);
      const to = bracketGameId(index.get(g) as number);
      // The round before, in this conference; for the title game, both conferences' finals.
      for (const sc of cols.filter((x) => x.round === g.round - 1 && (c.conference === null || x.conference === c.conference))) {
        for (const s of sc.games) if (s.game.result !== null && teams.has(s.game.result.winner)) out.push({ from: bracketGameId(index.get(s) as number), to });
        for (const b of sc.byes) if (teams.has(b.teamId)) out.push({ from: bracketByeId(b.teamId), to });
      }
    }
  }
  return out;
}

/** The narrow table's order (one group per round): round 1 of each conference, then round 2, ..., the title game last. */
export function tableColumns(cols: readonly BracketColumn[]): BracketColumn[] {
  return [...cols].sort((a, b) => a.round - b.round);
}

/**
 * The same game's index when the bracket switches between the stage (column order) and the table
 * (round order), so the highlight stays on it (a resize or text-size change across the fit step).
 */
export function bracketSelAcross(cols: readonly BracketColumn[], sel: number, fromTable: boolean, toTable: boolean): number {
  if (fromTable === toTable) return sel;
  const order = (table: boolean): BracketGameText[] => bracketGames(table ? tableColumns(cols) : cols);
  const game = order(fromTable)[sel];
  if (game === undefined) return sel;
  const i = order(toTable).indexOf(game);
  return i < 0 ? sel : i;
}

/** The bracket as a list, for the keyboard and the narrow table: every game in column order. */
export function bracketGames(cols: readonly BracketColumn[]): BracketGameText[] {
  return cols.flatMap((c) => c.games);
}

/** Up, Down, Left, Right between games: within a column, or to the nearest game of the next column. */
export function bracketMove(cols: readonly BracketColumn[], sel: number, key: "up" | "down" | "left" | "right"): number {
  const at: [number, number][] = [];
  cols.forEach((c, ci) => c.games.forEach((_, gi) => at.push([ci, gi])));
  const here = at[sel];
  if (here === undefined) return 0;
  const [ci, gi] = here;
  const index = (c: number, g: number): number => at.findIndex(([x, y]) => x === c && y === g);
  if (key === "up" || key === "down") {
    const g = gi + (key === "down" ? 1 : -1);
    const i = index(ci, g);
    return i < 0 ? sel : i;
  }
  const d = key === "right" ? 1 : -1;
  for (let c = ci + d; c >= 0 && c < cols.length; c += d) {
    const n = cols[c]?.games.length ?? 0;
    if (n === 0) continue;
    const from = cols[ci]?.games.length ?? 1;
    const g = Math.min(n - 1, Math.floor(((gi + 0.5) * n) / Math.max(1, from)));
    return index(c, g);
  }
  return sel;
}

// ---------------------------------------------------------------- F8 teams

export const TEAMS_SORTS = ["team", "offense", "defense", "specialTeams", "record", "name"] as const;
export type TeamsSort = (typeof TEAMS_SORTS)[number];
export const TEAMS_SORT_LABEL: Readonly<Record<TeamsSort, string>> = { team: "Team average", offense: "Offense", defense: "Defense", specialTeams: "Special teams", record: "Record", name: "Name" };

/** F8 Teams' order: an average descending (a missing one last), the record by Pct, or the name; ties keep league order. */
export function teamsOrder(summaries: readonly TeamSummary[], st: Standings | null, teams: readonly FranchiseTeam[], by: TeamsSort): TeamSummary[] {
  const league = new Map(teams.map((t, i) => [t.id, i]));
  const name = new Map(teams.map((t) => [t.id, t.nickname]));
  const pct = new Map((st?.teams ?? []).map((t) => [t.teamId, t.pct]));
  const li = (s: TeamSummary): number => league.get(s.teamId) ?? 0;
  return [...summaries].sort((a, b) => {
    if (by === "name") return (name.get(a.teamId) ?? a.teamId).localeCompare(name.get(b.teamId) ?? b.teamId) || li(a) - li(b);
    const x = by === "record" ? (pct.get(a.teamId) ?? null) : a.averages[by];
    const y = by === "record" ? (pct.get(b.teamId) ?? null) : b.averages[by];
    if (x === y) return li(a) - li(b);
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || li(a) - li(b);
  });
}

// ---------------------------------------------------------------- box score (F8, F11)

/** The Team tab's lines from a stored box (SeasonResult.box), as the game's box score words them: label, away, home. */
export function boxLines(box: { readonly home: StoredTeamBox; readonly away: StoredTeamBox }): [string, string, string][] {
  const stat = (name: string, f: (x: StoredTeamBox) => string): [string, string, string] => [name, f(box.away), f(box.home)];
  return [
    stat("First downs", (x) => String(x.firstDowns)),
    stat("Total yards", (x) => String(x.rushYards + x.passYards - x.sackYards)),
    stat("Rushing (att-yds)", (x) => `${x.rushAttempts}-${x.rushYards}`),
    stat("Passing (comp-att, yds)", (x) => `${x.completions}-${x.passAttempts}, ${x.passYards}`),
    stat("Sacks-yards lost", (x) => `${x.sacks}-${x.sackYards}`),
    stat("Turnovers", (x) => String(x.interceptions + x.fumblesLost)),
    stat("Penalties-yards", (x) => `${x.penalties}-${x.penaltyYards}`),
    stat("3rd down", (x) => `${x.thirdDownConversions}-${x.thirdDownAttempts}`),
    stat("4th down", (x) => `${x.fourthDownConversions}-${x.fourthDownAttempts}`),
    stat("Time of possession", (x) => clockText(x.possessionSeconds)),
    stat("Punts", (x) => String(x.punts)),
    stat("Field goals", (x) => `${x.fieldGoalsMade}-${x.fieldGoalAttempts}`),
  ];
}

/** The line score's column heads: the regulation periods, then OT, OT2 for every period played past them. */
export function periodHeads(periods: number, regulation: number): string[] {
  return Array.from({ length: Math.max(periods, regulation) }, (_, i) => periodText(i + 1, regulation));
}

/** F12's score line under the champion's block: the title game's final, winner first. */
export function championLine(bracket: Bracket, nick: (id: TeamId) => string): string | null {
  const g = bracket.rounds.at(-1)?.games[0];
  if (g === undefined || g.result === null || g.home === null || g.away === null) return null;
  return `${scoreLine({ home: g.home.teamId, away: g.away.teamId, score: g.result.score }, nick)}${g.result.overtime ? " (OT)" : ""}`;
}

// ---------------------------------------------------------------- F13 Pregame and Final in a franchise

/** Position order for a franchise roster handed to the game screens (the sim's POSITIONS, as teamPool orders it). */
const POSITION_ORDER: readonly Position[] = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"];

/**
 * F13: a franchise team as the game screens read a matchup's team (protocol TeamSummary): its color
 * slot (teamSlot), its names, and its roster from the `teamSummary` reply in depth order, so the
 * marks, the player cards and the rosters show the franchise's players. Words and numbers only: the
 * worker plays the game from its own copy of the rosters.
 */
export function franchiseGameTeam(id: TeamId, team: Pick<FranchiseTeam, "place" | "nickname"> | undefined, summary: TeamSummary, slot: number): GameTeam {
  const nickname = team?.nickname ?? id;
  const place = team === undefined ? id : placeOf(team.nickname, team.place);
  const name = `${place} ${nickname}`;
  // Player schema version 2 (shared PLAYER_SCHEMA_VERSION): every rostered player has his number once the draft ends.
  const players = POSITION_ORDER.flatMap((pos) => summary.positions[pos]?.players ?? []).map((p) => ({ schemaVersion: 2, id: p.id, name: p.name, position: p.position, number: p.number ?? 0, ratings: p.ratings, skills: p.skills }));
  return { index: slot, name, place, nickname, pool: { schemaVersion: 2, name, players } };
}

/**
 * F13: the matchup the game screens show for a franchise game. `seed` is the game's seed once the
 * worker has sent it (0 before Start); `leagueSeed` is the franchise's seed. `staffs` (M3 FS-Q2)
 * puts both teams' coordinators into `TeamSummary.staff`, where quick play has them.
 */
export function franchiseMatchup(o: { readonly seed: number; readonly franchiseSeed: number; readonly playoffs: boolean; readonly home: GameTeam; readonly away: GameTeam; readonly staffs?: { readonly home: Staff; readonly away: Staff } }): Matchup {
  const home = o.staffs === undefined ? o.home : { ...o.home, staff: o.staffs.home };
  const away = o.staffs === undefined ? o.away : { ...o.away, staff: o.staffs.away };
  return { leagueSeed: o.franchiseSeed, seed: o.seed, gameType: o.playoffs ? "postseason" : "regularSeason", home, away };
}
