// Helpers for the spec-derived playoff tests (docs/specs/m4-franchise-core.md, "Playoffs (F)" and
// milestone F). Written from the spec, not from packages/sim/src/franchise/playoffs.ts:
//
// - An end-of-regular-season fixture: a drafted franchise (real rosters) whose season is replaced by
//   a hand-made schedule with hand-made results for every game but one, so the seeds are known by
//   hand. The one game left (two last-place clubs, unable to move a seed) is played for real, so the
//   playoff field is set by the code path the spec names (week 18 ends, the field is set).
// - The spec's pairing rules, written out independently: round 1 2-7, 3-6, 4-5 at the higher seed,
//   seed 1 a bye; round 2 seed 1 hosts the lowest remaining seed and the other two meet at the
//   higher seed; round 3 at the higher seed; the title game's listed home the Founders champion in
//   even seasons, the Frontier champion in odd.
// - Fabricated playoff results, to steer a round's winners, with the round's last game played for
//   real so the next round is created by the code path, not by the test.
//
// The fixture league (league.json: ids T00 to T31 in conference, division, place order, divisions
// North, South, East, West): T00-T03 Founders North, T04-T07 South, T08-T11 East, T12-T15 West,
// T16-T31 the Frontier Conference in the same order. The Frontier is the Founders mirrored (team i
// and team i + 16 have the same record), so its seeds are the Founders' plus 16.
//
// Founders records (hand-computed; Frontier the same, +16):
//   North: T00 7-0, T01 6-1, T02 3-4, T03 0-3 (+ the real game)
//   South: T04 5-2 (div 1-0, conf 1-2), T05 4-3 (lost to T09), T06 0-2, T07 0-2
//   East:  T08 5-2 (div 0-1, conf 3-1), T09 4-3 (beat T05 and T08), T10 1-2, T11 1-2
//   West:  T12 2-5, T13 0-3, T14 0-2, T15 0-2
// Seeds: 1 T00; 2 T08 and 3 T04 (5-2 each, no meeting; the wild-card steps put T08 first on
// conference record .750 to .333, where the division steps would have put T04 first on division
// record); 4 T12 (a 2-5 division winner, above three wild cards with better records); 5 T01 (6-1);
// 6 T09 and 7 T05 (4-3 each, from two divisions; T09 won the head-to-head); T02 (3-4) misses.

import type { FranchiseData, FranchiseState, GameResult, PlayoffGame, ScheduledGame, SeasonResult, StoredTeamBox, TeamId } from "../../../shared/src/franchise";
import type { GameKit } from "../../src/loop/play";
import { simGame, simPlayoffGame } from "../../src/franchise";
import type { G } from "./spec-season-support";
import { value } from "./spec-support";

/** The franchise seed of the normal-suite playoff fixture (not a tuning seed). */
export const F_SEED = 7401;
/** F3: title games per arm, and the bound, fixed before the first run: 3 standard errors of a fair coin over F3_GAMES. */
export const F3_GAMES = 4000;
export const F3_FIRST_SEED = 740_001;
export const F3_BOUND = 3 * Math.sqrt(0.25 / F3_GAMES);
/** F4: simulated playoffs in the heavy run, and the normal-suite slice. */
export const F4_PLAYOFFS = 1000;
export const F4_FIRST_SEED = 750_001;
export const F4_SLICE = 2;

export const FOUNDERS = "founders";
export const FRONTIER = "frontier";
export const ROUND_NAMES = ["First round", "Second round", "Conference final", "Clipboard Cup"] as const;
export const TITLE_ROUND = 4;

const t = (i: number): TeamId => `T${String(i).padStart(2, "0")}`;
const mirror = (id: TeamId): TeamId => t(Number(id.slice(1)) + 16);

/** The hand-computed seeds, 1 to 7, per conference. */
export const EXPECTED_SEEDS: Readonly<Record<string, readonly TeamId[]>> = {
  [FOUNDERS]: ["T00", "T08", "T04", "T12", "T01", "T09", "T05"],
  [FRONTIER]: ["T00", "T08", "T04", "T12", "T01", "T09", "T05"].map(mirror),
};

/** Founders games inside the conference (each also played by the mirrored Frontier pair). Winner first. */
const CONFERENCE_GAMES: readonly (readonly [TeamId, TeamId])[] = [
  ["T04", "T05"],
  ["T10", "T04"],
  ["T11", "T04"],
  ["T08", "T13"],
  ["T08", "T14"],
  ["T08", "T15"],
  ["T09", "T08"],
  ["T09", "T05"],
];

/** The rest of each record, as wins and losses against the other conference (never a conference or division game). */
const WINS: readonly [TeamId, number][] = [["T00", 7], ["T01", 6], ["T02", 3], ["T04", 4], ["T05", 4], ["T08", 2], ["T09", 2], ["T12", 2]];
const LOSSES: readonly [TeamId, number][] = [
  ["T01", 1], ["T02", 4], ["T05", 1], ["T08", 1], ["T09", 3], ["T12", 5],
  ["T03", 3], ["T06", 2], ["T07", 2], ["T10", 2], ["T11", 2], ["T13", 2], ["T14", 1], ["T15", 1],
];

/** The game left to play for real: two last-place North clubs (0-3 each), which no result of theirs lifts to a seed. */
export const LAST_GAME: readonly [TeamId, TeamId] = ["T03", "T19"];

/** The fixture's games, home first; the winner is the home team. */
function fixtureGames(): G[] {
  const games: G[] = [];
  for (const [w, l] of CONFERENCE_GAMES) {
    games.push([w, l, 24, 10, 3, 1]);
    games.push([mirror(w), mirror(l), 24, 10, 3, 1]);
  }
  const winners = WINS.flatMap(([id, n]) => Array.from({ length: n }, () => id));
  const losers = LOSSES.flatMap(([id, n]) => Array.from({ length: n }, () => id));
  if (winners.length !== losers.length) throw new Error("fixture wins and losses do not balance");
  // A win of w over l is two games across the conferences: w beats l's mirror, and w's mirror beats l.
  // Rotate the losers so no club meets itself.
  for (let i = 0; i < winners.length; i++) {
    const w = winners[i] as TeamId;
    const l = losers[(i + 7) % losers.length] as TeamId;
    if (w === l) throw new Error(`fixture pairs ${w} with itself`);
    games.push([w, mirror(l), 27, 13, 3, 1]);
    games.push([mirror(w), l, 27, 13, 3, 1]);
  }
  return games;
}

const zeroBox = (points: number): StoredTeamBox => ({
  points, byPeriod: [points, 0, 0, 0], firstDowns: 0, rushAttempts: 0, rushYards: 0, passAttempts: 0, completions: 0, passYards: 0,
  sacks: 0, sackYards: 0, interceptions: 0, fumblesLost: 0, penalties: 0, penaltyYards: 0, thirdDownAttempts: 0, thirdDownConversions: 0,
  fourthDownAttempts: 0, fourthDownConversions: 0, fourthDownGo: 0, possessionSeconds: 0, punts: 0, fieldGoalAttempts: 0, fieldGoalsMade: 0,
  timeouts: 0, twoPointTries: 0, onsideKicks: 0, scrimmagePlays: 0,
});

/** A hand-made final result for a game: the winner 24 to 17, three touchdowns to two. */
export function fabricated(game: Pick<ScheduledGame, "id" | "week" | "home" | "away">, winner: TeamId, seed = 0): SeasonResult {
  if (winner !== game.home && winner !== game.away) throw new Error(`${winner} is not in ${game.id}`);
  const homeWon = winner === game.home;
  const score = homeWon ? { home: 24, away: 17 } : { home: 17, away: 24 };
  return {
    gameId: game.id, week: game.week, home: game.home, away: game.away, score,
    touchdowns: homeWon ? { home: 3, away: 2 } : { home: 2, away: 3 },
    seed, overtime: false, playedBy: "sim", box: { home: zeroBox(score.home), away: zeroBox(score.away) }, digest: "0000000000000000",
  };
}

export interface Fixture {
  /** Every game final but LAST_GAME: the regular season, week 18 open. */
  readonly beforeLast: FranchiseState;
  /** LAST_GAME's id. */
  readonly lastId: string;
}

/** Results from fixture games, each in the lowest week where neither club already has a game (no club plays twice in a week). */
function fixtureResults(gs: readonly G[]): GameResult[] {
  const busy = new Map<TeamId, Set<number>>();
  const at = (id: TeamId): Set<number> => {
    let x = busy.get(id);
    if (x === undefined) busy.set(id, (x = new Set()));
    return x;
  };
  return gs.map(([home, away, hs, as, htd = 0, atd = 0], i) => {
    let week = 1;
    while (at(home).has(week) || at(away).has(week)) week++;
    at(home).add(week);
    at(away).add(week);
    return { gameId: `F${i + 1}`, week, home, away, score: { home: hs, away: as }, touchdowns: { home: htd, away: atd } };
  });
}

/**
 * The fixture season on a drafted franchise. The schedule and results are replaced; rosters, numbers
 * and players stay. Weeks: each game in the lowest week where neither club has a game, LAST_GAME in week 18.
 * `index` sets the season index (the title game's listed home depends on its parity).
 */
export function fixtureSeason(drafted: FranchiseState, data: FranchiseData, index = 0): Fixture {
  const res = fixtureResults(fixtureGames());
  const maxWeek = res.reduce((m, r) => Math.max(m, r.week), 0);
  if (maxWeek >= data.schedule.weeks) throw new Error(`fixture needs ${maxWeek} weeks`);
  const id = (r: { gameId: string; home: TeamId; away: TeamId }): string => `fx${r.gameId}:${r.away}@${r.home}`;
  const schedule: ScheduledGame[] = res.map((r) => ({ id: id(r), week: r.week, home: r.home, away: r.away, kind: "extra" }));
  const last: ScheduledGame = { id: `fx:${LAST_GAME[1]}@${LAST_GAME[0]}`, week: data.schedule.weeks, home: LAST_GAME[0], away: LAST_GAME[1], kind: "extra" };
  const results: SeasonResult[] = res.map((r, i) => {
    const g = schedule[i] as ScheduledGame;
    return fabricated(g, r.score.home > r.score.away ? r.home : r.away);
  });
  // The hand-made scores are 24-10 and 27-13; keep them (and their touchdowns) as written.
  const kept = results.map((r, i) => ({ ...r, score: (res[i] as (typeof res)[number]).score, touchdowns: (res[i] as (typeof res)[number]).touchdowns }));
  const beforeLast: FranchiseState = {
    ...drafted,
    phase: "regularSeason",
    season: { ...drafted.season, index, schedule: [...schedule, last], results: kept, playoffs: { games: [], results: [] } },
  };
  return { beforeLast, lastId: last.id };
}

/** Plays the fixture's last game for real: the regular season ends and the playoff field is set. */
export function endSeason(fx: Fixture, data: FranchiseData, kit: GameKit): FranchiseState {
  return value(simGame(fx.beforeLast, data, kit, fx.lastId)).state;
}

// ---------------------------------------------------------------- the spec's pairing rules

export interface Slot {
  readonly teamId: TeamId;
  readonly seed: number;
}

export interface Pairing {
  readonly home: Slot;
  readonly away: Slot;
}

/** Round 1: 2 hosts 7, 3 hosts 6, 4 hosts 5. */
export function specRound1(seeds: readonly TeamId[]): Pairing[] {
  const s = (n: number): Slot => ({ teamId: seeds[n - 1] as TeamId, seed: n });
  return [
    { home: s(2), away: s(7) },
    { home: s(3), away: s(6) },
    { home: s(4), away: s(5) },
  ];
}

/** Round 2 from the four left: seed 1 hosts the lowest remaining seed, the other two meet at the higher seed. */
export function specRound2(left: readonly Slot[]): Pairing[] {
  const s = [...left].sort((a, b) => a.seed - b.seed);
  if (s.length !== 4 || (s[0] as Slot).seed !== 1) throw new Error("round 2 needs seed 1 and three winners");
  return [
    { home: s[0] as Slot, away: s[3] as Slot },
    { home: s[1] as Slot, away: s[2] as Slot },
  ];
}

/** Round 3 (conference final) at the higher seed. */
export function specRound3(left: readonly Slot[]): Pairing {
  const s = [...left].sort((a, b) => a.seed - b.seed);
  if (s.length !== 2) throw new Error("round 3 needs two clubs");
  return { home: s[0] as Slot, away: s[1] as Slot };
}

/** The title game's listed home: the Founders champion in even seasons, the Frontier champion in odd. */
export function specTitleHome(index: number, founders: TeamId, frontier: TeamId): { home: TeamId; away: TeamId } {
  return index % 2 === 0 ? { home: founders, away: frontier } : { home: frontier, away: founders };
}

// ---------------------------------------------------------------- steering a round

export const winnerOf = (r: Pick<SeasonResult, "home" | "away" | "score">): TeamId => (r.score.home > r.score.away ? r.home : r.away);

/** The playoff games not yet final in the lowest round with one. */
export function openPlayoffGames(state: FranchiseState): PlayoffGame[] {
  const done = new Set(state.season.playoffs.results.map((r) => r.gameId));
  const open = state.season.playoffs.games.filter((g) => !done.has(g.id));
  if (open.length === 0) return [];
  const round = Math.min(...open.map((g) => g.round));
  return open.filter((g) => g.round === round);
}

/** The state with hand-made results for some open games, kept in game order. */
export function inject(state: FranchiseState, winners: ReadonlyMap<string, TeamId>): FranchiseState {
  const { games } = state.season.playoffs;
  const add = games.filter((g) => winners.has(g.id)).map((g) => fabricated(g, winners.get(g.id) as TeamId));
  if (add.length !== winners.size) throw new Error("inject: a game id that is not a playoff game");
  const order = new Map(games.map((g, i) => [g.id, i]));
  const results = [...state.season.playoffs.results, ...add].sort((a, b) => (order.get(a.gameId) as number) - (order.get(b.gameId) as number));
  return { ...state, season: { ...state.season, playoffs: { ...state.season.playoffs, results } } };
}

/**
 * Finishes the open round: `pick` chooses the winner of every open game but `real`, which is played
 * for real with simPlayoffGame, so the next round is created by the code. `real` defaults to the
 * round's last game.
 */
export function finishRound(state: FranchiseState, data: FranchiseData, kit: GameKit, pick: (g: PlayoffGame) => TeamId, real?: string): FranchiseState {
  const open = openPlayoffGames(state);
  if (open.length === 0) throw new Error("no open round");
  const realId = real ?? (open[open.length - 1] as PlayoffGame).id;
  const winners = new Map(open.filter((g) => g.id !== realId).map((g) => [g.id, pick(g)]));
  return value(simPlayoffGame(inject(state, winners), data, kit, realId)).state;
}

/** The higher seed of a game (lower number), from expected seeds. */
export function seedOf(teamId: TeamId): Slot {
  for (const seeds of Object.values(EXPECTED_SEEDS)) {
    const i = seeds.indexOf(teamId);
    if (i >= 0) return { teamId, seed: i + 1 };
  }
  throw new Error(`${teamId} is not seeded in the fixture`);
}

export const conferenceOf = (teamId: TeamId): string => (Number(teamId.slice(1)) < 16 ? FOUNDERS : FRONTIER);

/** Games of a round in the state, as pairings. */
export function storedPairings(state: FranchiseState, round: number, conference: string | null): Pairing[] {
  return state.season.playoffs.games
    .filter((g) => g.round === round && (conference === null ? true : g.conference === conference))
    .map((g) => ({ home: conference === null ? { teamId: g.home, seed: 0 } : seedOf(g.home), away: conference === null ? { teamId: g.away, seed: 0 } : seedOf(g.away) }));
}

/** Pairings compared as sets of "home vs away" strings. */
export const keyOf = (ps: readonly Pairing[]): string[] => ps.map((p) => `${p.home.teamId}(${p.home.seed}) hosts ${p.away.teamId}(${p.away.seed})`).sort();

/**
 * A copy of `from`'s roster for team `to`: the same ratings, skills, positions and numbers, under new
 * ids that keep `from`'s id order (a prefix, so depth ties break the same way). F3's identical rosters.
 */
export function cloneRoster(state: FranchiseState, from: TeamId, to: TeamId): FranchiseState {
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const ids = state.rosters[from] ?? [];
  const clones = ids.map((id) => ({ ...(byId.get(id) as (typeof state.players)[number]), id: `C-${id}` }));
  const numbers: Record<string, number> = { ...state.numbers };
  for (const id of ids) numbers[`C-${id}`] = state.numbers[id] as number;
  return { ...state, players: [...state.players, ...clones], rosters: { ...state.rosters, [to]: clones.map((p) => p.id) }, numbers };
}
