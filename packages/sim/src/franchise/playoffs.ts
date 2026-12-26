// The playoffs (M4 milestone F). Seven seeds per conference from standings (division winners 1 to
// 4, ranked against each other by the wild-card steps, then the three best other records), the
// conference rounds from data/franchise/playoffs.json, then the title game between the two
// conference champions at a neutral site. Thirteen games, all game type `postseason`, so none ends
// tied.
//
// Rounds: a round's games are created in the state only once the round before it is final (round
// 1 when the last regular-season game is, season.ts); the open round is the lowest round with a
// game not yet final, derived and never stored. Within a round every game's setup depends only on
// the rosters and a seed from the franchise seed, the season and the game id, and the next round
// is created from the results, not from the order they came in, so a round gives the same state
// whatever order its games are played in. Seeds and the bracket are derived, never stored (H3).
//
// Neutral site: the caller passes the franchise's one kit, as in E, and every function here that
// plays a game picks the kit itself: for the title game a copy of the same kit whose data has home
// field zeroed (gamePlayers reads home field from the kit's data; no pinned file changes). The
// user's game hands that kit back with its setup, so the session plays it under the same rule.
//
// Each result is committed as its game finishes, with the same progress, stop and partial-failure
// behavior as the regular season (games.ts runGames). An action that is not allowed returns a
// typed error and leaves the state unchanged (Locked 8).

import type {
  Bracket,
  BracketGame,
  BracketRound,
  BracketSlot,
  ConferenceStanding,
  FranchiseData,
  FranchiseError,
  FranchiseResult,
  FranchiseState,
  PlayoffGame,
  PlayoffRound,
  SeasonResult,
  TeamId,
} from "../../../shared/src/franchise";
import type { Team } from "../game/types";
import type { GameKit, GameRecord, GameSetup } from "../loop/play";
import { err, ok } from "./errors";
import { finishUserGame, gameSetup, resultOf, resultWp, runGames, scoreConsistent } from "./games";
import type { FinalGame, SimOptions, SimRun } from "./games";
import { storedInjuries, withInjuries } from "./injuries";
import { playFranchiseGame, rosterDataProblem } from "./loop";
import { standings } from "./standings";
import { gameLines, trainWeek, withLines } from "./training";

interface Entrant extends BracketSlot {
  readonly conference: string;
}

/** The title game's round: the one after the conference rounds. */
export const titleRound = (data: FranchiseData): number => data.playoffs.rounds.length + 1;

const roundWeek = (data: FranchiseData, round: number): number => data.schedule.weeks + round;

/** A playoff game's id. The prefix keeps it apart from every regular-season id, so its seed differs from a regular-season meeting at the same site. */
export const playoffGameId = (round: number, home: TeamId, away: TeamId): string => `post${round}:${away}@${home}`;

const neutralRound = (data: FranchiseData, round: number): boolean => round === titleRound(data) && data.playoffs.title.neutralSite;

const winnerOf = (r: SeasonResult): TeamId => (r.score.home > r.score.away ? r.home : r.away);

const bySeed = (a: Entrant, b: Entrant): number => a.seed - b.seed;

const neutralKits = new WeakMap<GameKit, GameKit>();

/** The same kit with home field zeroed in its data: no rating edge and no crowd noise for either team. The engine is shared, since it reads no home field. */
export function neutralSiteKit(kit: GameKit): GameKit {
  let k = neutralKits.get(kit);
  if (k === undefined) {
    const { league } = kit.data;
    k = { ...kit, data: { ...kit.data, league: { ...league, homeField: { ...league.homeField, ratingEdge: 0, crowdNoise: 0 } } } };
    neutralKits.set(kit, k);
  }
  return k;
}

/** The kit a playoff game is played with: the franchise's kit, or its neutral-site copy for the title game. */
export function playoffKit(data: FranchiseData, kit: GameKit, game: Pick<PlayoffGame, "round">): GameKit {
  return neutralRound(data, game.round) ? neutralSiteKit(kit) : kit;
}

/** A round's pairs among the teams still in, host first, and the teams with a bye. */
function pair(round: PlayoffRound, field: readonly Entrant[]): { readonly pairs: (readonly [Entrant, Entrant])[]; readonly byes: Entrant[] } {
  const pairs: (readonly [Entrant, Entrant])[] = [];
  if (round.pairing === "fixed") {
    const at = new Map(field.map((e) => [e.seed, e]));
    for (const [a, b] of round.pairs) {
      const x = at.get(a);
      const y = at.get(b);
      if (x !== undefined && y !== undefined) pairs.push(x.seed < y.seed ? [x, y] : [y, x]);
    }
  } else {
    const left = [...field].sort(bySeed);
    while (left.length >= 2) pairs.push([left.shift() as Entrant, left.pop() as Entrant]);
  }
  const playing = new Set(pairs.flat().map((e) => e.teamId));
  return { pairs, byes: field.filter((e) => !playing.has(e.teamId)) };
}

const unknownGame = (conference: string | null, neutralSite: boolean): BracketGame => ({ gameId: null, conference, home: null, away: null, neutralSite, result: null });

function bracketGame(round: number, conference: string | null, home: Entrant, away: Entrant, neutralSite: boolean, results: ReadonlyMap<string, SeasonResult>): BracketGame {
  const gameId = playoffGameId(round, home.teamId, away.teamId);
  const r = results.get(gameId);
  return {
    gameId,
    conference,
    home: { teamId: home.teamId, seed: home.seed },
    away: { teamId: away.teamId, seed: away.seed },
    neutralSite,
    result: r === undefined ? null : { score: r.score, winner: winnerOf(r), overtime: r.overtime },
  };
}

/**
 * Every round from the seeds and the stored games and results: a round already created is read
 * from the state; a later one is paired from the winners once the round before it is final, and
 * listed with unknown teams before that.
 */
function walk(state: FranchiseState, data: FranchiseData, seeds: readonly ConferenceStanding[]): { readonly rounds: BracketRound[]; readonly champion: TeamId | null } {
  const stored = state.season.playoffs;
  const results = new Map(stored.results.map((r) => [r.gameId, r]));
  const entrants = new Map<TeamId, Entrant>();
  for (const c of seeds) for (const s of c.seeds) entrants.set(s.teamId, { teamId: s.teamId, seed: s.seed, conference: c.conference });
  const entrant = (teamId: TeamId, conference: string): Entrant => entrants.get(teamId) ?? { teamId, seed: 0, conference };

  let fields = seeds.map((c) => ({ conference: c.conference, field: c.seeds.map((s) => entrant(s.teamId, c.conference)) as Entrant[] | null, size: c.seeds.length }));
  const rounds: BracketRound[] = [];
  data.playoffs.rounds.forEach((cfg, i) => {
    const round = i + 1;
    const games: BracketGame[] = [];
    const byes: Entrant[] = [];
    fields = fields.map(({ conference, field, size }) => {
      if (field === null) {
        const n = Math.floor(size / 2);
        for (let k = 0; k < n; k++) games.push(unknownGame(conference, false));
        return { conference, field: null, size: size - n };
      }
      const own = stored.games.filter((g) => g.round === round && g.conference === conference);
      const paired = own.length > 0 ? { pairs: own.map((g) => [entrant(g.home, conference), entrant(g.away, conference)] as const), byes: field.filter((e) => !own.some((g) => g.home === e.teamId || g.away === e.teamId)) } : pair(cfg, field);
      byes.push(...paired.byes);
      let winners: Entrant[] | null = [];
      for (const [home, away] of paired.pairs) {
        const g = bracketGame(round, conference, home, away, false, results);
        games.push(g);
        if (g.result === null) winners = null;
        else winners?.push(g.result.winner === home.teamId ? home : away);
      }
      return { conference, field: winners === null ? null : [...paired.byes, ...winners].sort(bySeed), size: paired.byes.length + paired.pairs.length };
    });
    rounds.push({ round, name: cfg.name, week: roundWeek(data, round), games, byes });
  });

  const round = titleRound(data);
  const neutral = data.playoffs.title.neutralSite;
  const games: BracketGame[] = [];
  if (fields.length === 2) {
    const own = stored.games.find((g) => g.round === round);
    const champs = fields.map((f) => (f.field !== null && f.field.length === 1 ? (f.field[0] as Entrant) : null));
    const { listedHome } = data.playoffs.title;
    const h = listedHome[state.season.index % listedHome.length] as number;
    const [home, away] = own !== undefined ? [entrants.get(own.home), entrants.get(own.away)] : [champs[h], champs[1 - h]];
    games.push(home != null && away != null ? bracketGame(round, null, home, away, neutral, results) : unknownGame(null, neutral));
  }
  rounds.push({ round, name: data.league.titleGame, week: roundWeek(data, round), games, byes: [] });
  return { rounds, champion: games[0]?.result?.winner ?? null };
}

/** The bracket as it stands, from standings' seeds and the stored playoff games. */
function bracketOf(state: FranchiseState, data: FranchiseData): FranchiseResult<Bracket> {
  const st = standings(state, data);
  if (!st.ok) return st;
  const { rounds, champion } = walk(state, data, st.value.conferences);
  return ok({
    season: state.season.index,
    provisional: state.phase === "draft" || state.phase === "regularSeason",
    seeds: st.value.conferences.map((c) => ({ conference: c.conference, seeds: c.seeds })),
    rounds,
    champion,
  });
}

/**
 * F5: round names, seeds, pairings, hosts and results for finished and coming rounds, in any phase.
 * Before the regular season is final it is the bracket of the current seeds, marked provisional.
 */
export function bracket(state: FranchiseState, data: FranchiseData): FranchiseResult<Bracket> {
  return bracketOf(state, data);
}

/**
 * When every playoff game in the state is final: the next round's games, or, after the title
 * game, the phase `complete`. Called when the regular season's last game is final (round 1) and
 * after each playoff game. A round with no game (every team in it has a bye) is passed over.
 */
export function withPlayoffField(state: FranchiseState, data: FranchiseData): FranchiseState {
  const { games, results } = state.season.playoffs;
  if (results.length < games.length) return state;
  const b = bracketOf(state, data);
  if (!b.ok) return state;
  const last = games.reduce((m, g) => Math.max(m, g.round), 0);
  for (const r of b.value.rounds.slice(last)) {
    if (r.games.length === 0) continue;
    const created: PlayoffGame[] = [];
    for (const g of r.games) {
      if (g.home === null || g.away === null || g.gameId === null) return state;
      created.push({ id: g.gameId, week: r.week, round: r.round, conference: g.conference, home: g.home.teamId, away: g.away.teamId });
    }
    return { ...state, season: { ...state.season, playoffs: { games: [...games, ...created], results } } };
  }
  return { ...state, phase: "complete" };
}

/** The lowest round with a playoff game not yet final, or null when there is none. */
export function openRound(state: FranchiseState): number | null {
  const done = new Set(state.season.playoffs.results.map((r) => r.gameId));
  let round: number | null = null;
  for (const g of state.season.playoffs.games) if (!done.has(g.id) && (round === null || g.round < round)) round = g.round;
  return round;
}

function playoffPhase(state: FranchiseState, data: FranchiseData): FranchiseError | null {
  return state.phase === "playoffs" ? rosterDataProblem(state, data) : { code: "notPlayoffs", phase: state.phase };
}

/** The state with one more final playoff game: results stay in game order; the last game of a round opens the next. The user's game in progress, if this is it, is over. */
function commit(state: FranchiseState, data: FranchiseData, { result, injuries, lines }: FinalGame): FranchiseState {
  const { games } = state.season.playoffs;
  const order = new Map(games.map((g, i) => [g.id, i]));
  const at = order.get(result.gameId) as number;
  const results = [...state.season.playoffs.results];
  let i = results.length;
  while (i > 0 && (order.get((results[i - 1] as SeasonResult).gameId) as number) > at) i--;
  results.splice(i, 0, result);
  return withPlayoffField(withInjuries({ ...withLines(finishUserGame(state, result.gameId), lines), season: { ...state.season, playoffs: { games, results } } }, injuries), data);
}

/** The game, if it can be played now: a playoff game, not final, in the open round. */
function playable(state: FranchiseState, data: FranchiseData, gameId: string): FranchiseResult<PlayoffGame> {
  const bad = playoffPhase(state, data);
  if (bad !== null) return err(bad);
  const game = state.season.playoffs.games.find((g) => g.id === gameId);
  if (game === undefined) return err({ code: "unknownGame", gameId: String(gameId) });
  if (state.season.playoffs.results.some((r) => r.gameId === gameId)) return err({ code: "gameFinal", gameId });
  const round = openRound(state);
  if (game.round !== round) return err({ code: "roundNotOpen", gameId, round: game.round, openRound: round });
  return ok(game);
}

const isUsers = (state: FranchiseState, g: Pick<PlayoffGame, "home" | "away">): boolean => g.home === state.settings.userTeam || g.away === state.settings.userTeam;

function play(state: FranchiseState, data: FranchiseData, kit: GameKit, game: PlayoffGame): FinalGame {
  const setup = gameSetup(state, data, game, "postseason");
  // A postseason game cannot end tied (rule set overtime.postseason.canEndTied false), so no tie check here; the franchise layer never throws.
  const record = playFranchiseGame(state, data, setup, playoffKit(data, kit, game));
  return { result: resultOf(game, record, data.game.engine.rules, "sim", resultWp(state, data, game, setup, neutralRound(data, game.round))), injuries: storedInjuries(state, data, game, setup, record), lines: gameLines(state, game, record, data.game.engine.rules) };
}

export interface UserPlayoffGame {
  readonly game: PlayoffGame;
  /** What startSession takes. */
  readonly setup: GameSetup;
  /** The user's side, the human seat. */
  readonly side: Team;
  /** The kit to play it with: the one passed in, or its neutral-site copy for the title game. */
  readonly kit: GameKit;
}

/**
 * The user's game in the open round: its setup, his side and the kit to play it with. Null when his
 * team has no game in the round (a bye, out of the playoffs, or eliminated); `gameFinal` when he
 * has already played it and the round is still open.
 */
export function userPlayoffGame(state: FranchiseState, data: FranchiseData, kit: GameKit): FranchiseResult<UserPlayoffGame | null> {
  const bad = playoffPhase(state, data);
  if (bad !== null) return err(bad);
  const round = openRound(state);
  const game = state.season.playoffs.games.find((g) => g.round === round && isUsers(state, g));
  if (game === undefined) return ok(null);
  if (state.season.playoffs.results.some((r) => r.gameId === game.id)) return err({ code: "gameFinal", gameId: game.id });
  return ok({ game, setup: gameSetup(trainWeek(state, data), data, game, "postseason"), side: game.home === state.settings.userTeam ? "home" : "away", kit: playoffKit(data, kit, game) });
}

/**
 * Hands in the record of the user's playoff game, played through the session. Accepted only when it
 * is final, its seed, teams and game type are the game's, its final score is the score its own
 * events reach, and it is not tied; otherwise a typed error and no change.
 */
export function completeUserPlayoffGame(before: FranchiseState, data: FranchiseData, record: GameRecord): FranchiseResult<FranchiseState> {
  const state = trainWeek(before, data);
  const bad = playoffPhase(state, data);
  if (bad !== null) return err(bad);
  const { games, results } = state.season.playoffs;
  const already = results.find((r) => r.seed === record.seed && isUsers(state, r));
  if (already !== undefined) return err({ code: "gameFinal", gameId: already.gameId });
  const round = openRound(state);
  const game = games.find((g) => g.round === round && isUsers(state, g));
  if (game === undefined) return err({ code: "noUserGame", week: round === null ? null : roundWeek(data, round) });
  if (results.some((r) => r.gameId === game.id)) return err({ code: "gameFinal", gameId: game.id });
  const setup = gameSetup(state, data, game, "postseason");
  const reject = (reason: "notFinal" | "wrongSeed" | "wrongTeams" | "wrongGameType" | "scoreMismatch" | "tied"): FranchiseResult<FranchiseState> => err({ code: "badRecord", gameId: game.id, reason });
  if (record.seed !== setup.seed) return reject("wrongSeed");
  if (record.teams.home !== setup.home.name || record.teams.away !== setup.away.name) return reject("wrongTeams");
  if (record.gameType !== setup.gameType) return reject("wrongGameType");
  if (record.final.phase !== "final") return reject("notFinal");
  if (!scoreConsistent(record, data.game.engine.rules)) return reject("scoreMismatch");
  if (record.final.score.home === record.final.score.away) return reject("tied");
  return ok(commit(state, data, { result: resultOf(game, record, data.game.engine.rules, "user", resultWp(state, data, game, setup, neutralRound(data, game.round))), injuries: storedInjuries(state, data, game, setup, record), lines: gameLines(state, game, record, data.game.engine.rules) }));
}

/** Plays one game of the open round headless, the user's own included. A game that throws is not caught here. */
export function simPlayoffGame(state: FranchiseState, data: FranchiseData, kit: GameKit, gameId: string): FranchiseResult<{ readonly state: FranchiseState; readonly result: SeasonResult }> {
  const game = playable(state, data, gameId);
  if (!game.ok) return game;
  const settled = trainWeek(state, data);
  const played = play(settled, data, kit, game.value);
  return ok({ state: commit(settled, data, played), result: played.result });
}

export interface SimRoundOptions extends SimOptions {
  /** Also sim the user's game of the round headless. Default false: the round stays open for it. */
  readonly includeUser?: boolean;
}

const openGames = (state: FranchiseState): PlayoffGame[] => {
  const round = openRound(state);
  const done = new Set(state.season.playoffs.results.map((r) => r.gameId));
  return state.season.playoffs.games.filter((g) => g.round === round && !done.has(g.id));
};

/** Plays the open round's games not yet final, in bracket order: every other game, and the user's too with `includeUser`. */
export function simRound(state: FranchiseState, data: FranchiseData, kit: GameKit, options: SimRoundOptions = {}): FranchiseResult<SimRun> {
  const bad = playoffPhase(state, data);
  if (bad !== null) return err(bad);
  const games = openGames(state).filter((g) => options.includeUser === true || !isUsers(state, g));
  return ok(runGames(state, data, games, (s, g) => play(s, data, kit, g), (s, r) => commit(s, data, r), options));
}

/**
 * Plays every playoff game before `round`, round by round, the user's included (headless), so
 * `round` becomes the open round. `titleRound(data) + 1` plays out the playoffs to the champion.
 * Progress counts the run's games across rounds.
 */
export function simPlayoffsTo(state: FranchiseState, data: FranchiseData, kit: GameKit, round: number, options: SimOptions = {}): FranchiseResult<SimRun> {
  const bad = playoffPhase(state, data);
  if (bad !== null) return err(bad);
  const rounds = titleRound(data);
  if (!(Number.isInteger(round) && round >= 1 && round <= rounds + 1)) return err({ code: "badRound", round, rounds });
  const b = bracketOf(state, data);
  if (!b.ok) return b;
  const done = new Set(state.season.playoffs.results.map((r) => r.gameId));
  const total = b.value.rounds.filter((r) => r.round < round).reduce((n, r) => n + r.games.filter((g) => g.gameId === null || !done.has(g.gameId)).length, 0);
  let cur = state;
  const played: SeasonResult[] = [];
  for (;;) {
    const open = openRound(cur);
    if (cur.phase !== "playoffs" || open === null || open >= round) return ok({ state: cur, played, stopped: false, failed: null });
    const run = runGames(cur, data, openGames(cur), (s, g) => play(s, data, kit, g), (s, r) => commit(s, data, r), options, { done: played.length, total });
    cur = run.state;
    played.push(...run.played);
    if (run.stopped || run.failed !== null) return ok({ ...run, played });
  }
}
