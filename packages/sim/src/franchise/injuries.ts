// Injuries (M5 milestone C, docs/specs/m5-rosters-systems.md): who gets hurt, for how long, and who
// plays in his place. Used only with settings.roster.injuries on.
//
// Who gets hurt: on every run or pass snap, every man on the field but K and P has one draw, keyed on
// the game's seed, the play's index in the events and his id, never the game's rng. It says whether he
// is hurt (the fitted rate for his position, injury-rates.json, moved a little by his stamina), whether
// he comes back in this game (the fitted share) and, if not, how many later games he misses (the fitted
// curve; its tail is the rest of the season). The play stands. He is off the field from the next dead
// ball.
//
// Everything about one game follows from its events, so a game played, replayed, resumed or simmed
// gives the same injuries, and a finished record alone rebuilds them.
//
// Who is out next week is worked out too: state.injuries holds what each injury costs, and a man's
// games left are that less the games his team has finished since. Absences that overlap don't add up:
// the longest one counts.
//
// No empty position: when fewer healthy men are left at a position than the engine can put on the
// field (limits.ts), the men who would miss the fewest games play hurt, behind the healthy ones and
// below their ratings. That holds at kickoff, mid-game, and for a man waiting to come back.

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import { INJURY_POSITIONS } from "../../../shared/src/franchise";
import type { FranchiseData, FranchiseResult, FranchiseState, HurtPlayer, InjuryNotice, InjuryNoticePlayer, InjuryPosition, InjuryRates, InjuryRatesConfig, PlayerInjury, RosterPlayConfig, ScheduledGame, TeamId } from "../../../shared/src/franchise";
import type { GameEvent, GameRecord, GameRun, GameSetup } from "../loop/play";
import type { LineupHook } from "../loop/session";
import { teamDepth } from "./depth";
import { err, ok } from "./errors";
import { rosterLimits } from "./limits";
import { trainingProject } from "./project";
import { snapField } from "./snaps";
import { standings } from "./standings";
import { idKey, streamSeed, STREAMS } from "./streams";

const canBeHurt = (position: Position): position is InjuryPosition => (INJURY_POSITIONS as readonly Position[]).includes(position);

/** What injuries read: the fitted rates and the designed numbers. */
export interface InjuryData {
  readonly rates: InjuryRatesConfig;
  readonly play: RosterPlayConfig;
}

/** The injury data of a bundle, or `rosterDataMissing` naming the files it lacks. */
export function injuryData(data: FranchiseData): FranchiseResult<InjuryData> {
  const { injuryRates, rosterPlay } = data;
  if (injuryRates !== undefined && rosterPlay !== undefined) return ok({ rates: injuryRates, play: rosterPlay });
  return err({ code: "rosterDataMissing", files: [...(injuryRates === undefined ? ["data/franchise/injury-rates.json"] : []), ...(rosterPlay === undefined ? ["data/franchise/roster-play.json"] : [])] });
}

// ---------------------------------------------------------------- between games

/** Every game a team could play in a season: the schedule and every playoff round, the title game's included. An absence this long outlasts any season. */
export function mostGames(data: FranchiseData): number {
  return data.schedule.gamesPerTeam + data.playoffs.rounds.length + 1;
}

const NOBODY_HURT: ReadonlyMap<string, number> = new Map();
const hurtCache = new WeakMap<FranchiseState, ReadonlyMap<string, number>>();

/** The weeks of every team's final games. */
function finalWeeks(state: FranchiseState): Map<TeamId, number[]> {
  const weeks = new Map<TeamId, number[]>();
  for (const r of [...state.season.results, ...state.season.playoffs.results]) for (const t of [r.home, r.away]) weeks.set(t, [...(weeks.get(t) ?? []), r.week]);
  return weeks;
}

/** What is left of an injury when these weeks' games have been played. */
const leftOf = (i: PlayerInjury, weeks: readonly number[]): number => i.gamesOut - weeks.filter((w) => w > i.week).length;

/**
 * Games left for every player who is out, by id: gamesOut less the final games of his present team in
 * later weeks, the most over his injuries. A man on no team (M6) has no games to miss, so every later
 * week with a final game counts as one.
 */
function hurtNow(state: FranchiseState): ReadonlyMap<string, number> {
  const injuries = state.settings.roster?.injuries === true ? (state.injuries ?? []) : [];
  if (injuries.length === 0) return NOBODY_HURT;
  let left = hurtCache.get(state) as Map<string, number> | undefined;
  if (left !== undefined) return left;
  const teamOf = new Map(Object.entries(state.rosters).flatMap(([team, ids]) => ids.map((id) => [id, team] as const)));
  const weeks = finalWeeks(state);
  const everyWeek = [...new Set([...weeks.values()].flat())];
  left = new Map();
  for (const i of injuries) {
    const team = teamOf.get(i.playerId);
    const games = leftOf(i, team === undefined ? everyWeek : (weeks.get(team) ?? []));
    if (games > (left.get(i.playerId) ?? 0)) left.set(i.playerId, games);
  }
  hurtCache.set(state, left);
  return left;
}

/** How many more of his team's games a player misses: 0 when he is healthy. Byes don't count, playoff games do. For a man on no team, how many more weeks. */
export function gamesLeft(state: FranchiseState, playerId: string): number {
  return hurtNow(state).get(playerId) ?? 0;
}

/**
 * How many of `teamId`'s games a player would miss if he joined it now: what gamesLeft says once he
 * has, whatever byes either team has had. So a man is signed at the number he was listed at.
 */
export function gamesLeftWith(state: FranchiseState, playerId: string, teamId: TeamId): number {
  if (state.settings.roster?.injuries !== true) return 0;
  const mine = (state.injuries ?? []).filter((i) => i.playerId === playerId);
  if (mine.length === 0) return 0;
  const weeks = finalWeeks(state).get(teamId) ?? [];
  return mine.reduce((most, i) => Math.max(most, leftOf(i, weeks)), 0);
}

/**
 * The last week a player misses a game of his team's, or 0 when he is healthy. Past the games already
 * paired it counts one playoff round a week, so a first-round bye it can't know of yet is not in it.
 */
export function lastWeekOut(state: FranchiseState, data: FranchiseData, teamId: TeamId, playerId: string): number {
  const left = gamesLeft(state, playerId);
  if (left === 0) return 0;
  const { schedule, results, playoffs } = state.season;
  const final = new Set([...results, ...playoffs.results].map((r) => r.gameId));
  const open = [...schedule, ...playoffs.games].filter((g) => !final.has(g.id));
  const ahead = open.filter((g) => g.home === teamId || g.away === teamId).map((g) => g.week).sort((a, b) => a - b);
  const known = Math.max(ahead[ahead.length - 1] ?? 0, state.phase === "playoffs" ? Math.min(...open.map((g) => g.week)) : data.schedule.weeks);
  return ahead[left - 1] ?? known + left - ahead.length;
}

/** The most games a team could still play this season: its scheduled games not yet final and every playoff round it can still reach. */
export function gamesToPlay(state: FranchiseState, data: FranchiseData, teamId: TeamId): number {
  const { schedule, results, playoffs } = state.season;
  const rounds = data.playoffs.rounds.length + 1;
  const plays = (g: Pick<ScheduledGame, "home" | "away">): boolean => g.home === teamId || g.away === teamId;
  if (state.phase === "draft" || state.phase === "regularSeason") return schedule.filter(plays).length - results.filter(plays).length + rounds;
  if (playoffs.results.some((r) => plays(r) && (r.score.home > r.score.away) !== (r.home === teamId))) return 0;
  const created = playoffs.games.reduce((last, g) => Math.max(last, g.round), 0);
  const game = playoffs.games.find((g) => g.round === created && plays(g));
  if (game !== undefined) return rounds - created + (playoffs.results.some((r) => r.gameId === game.id) ? 0 : 1);
  // No game in the newest round and no loss: a bye if it is seeded, out of the playoffs if not.
  const table = standings(state, data);
  return table.ok && table.value.conferences.some((c) => c.seeds.some((s) => s.teamId === teamId)) ? rounds - created : 0;
}

export interface WhoPlays {
  /** The healthy men, in depth order. */
  readonly healthy: readonly string[];
  /** The men who play hurt, in depth order. They line up behind the healthy ones. */
  readonly hurt: readonly string[];
}

/** Who can be put on the field at a position. `misses`: how many games a man misses, the present one included, 0 when he only waits to come back, null when he is healthy. */
function whoPlays(order: readonly string[], min: number, misses: (id: string) => number | null): WhoPlays {
  const healthy = order.filter((id) => misses(id) === null);
  if (healthy.length === order.length) return { healthy: order, hurt: [] };
  const missing = order.filter((id) => misses(id) !== null);
  const needed = new Set([...missing].sort((a, b) => (misses(a) as number) - (misses(b) as number)).slice(0, Math.max(0, min - healthy.length)));
  return { healthy, hurt: missing.filter((id) => needed.has(id)) };
}

/** Who plays for a team in its next game, by position: its depth order without the men who are out, and those who have to play hurt. */
export function weekPlayers(state: FranchiseState, data: FranchiseData, teamId: TeamId): Record<Position, WhoPlays> {
  const depth = teamDepth(state, data, teamId);
  const out = hurtNow(state);
  const limits = rosterLimits(data);
  return Object.fromEntries(POSITIONS.map((p) => [p, whoPlays(depth[p].order, limits[p].min, (id) => out.get(id) ?? null)])) as Record<Position, WhoPlays>;
}

/** A team's players who are out or play hurt in its next game, in depth order by position. Empty with injuries off. */
export function teamHurt(state: FranchiseState, data: FranchiseData, teamId: TeamId): FranchiseResult<HurtPlayer[]> {
  if (!state.teams.some((t) => t.id === teamId)) return err({ code: "unknownTeam", teamId: String(teamId) });
  const out = hurtNow(state);
  if (out.size === 0) return ok([]);
  const depth = teamDepth(state, data, teamId);
  const week = weekPlayers(state, data, teamId);
  const most = gamesToPlay(state, data, teamId);
  return ok(
    POSITIONS.flatMap((position) =>
      depth[position].order.flatMap((playerId) => {
        const left = out.get(playerId);
        return left === undefined ? [] : [{ playerId, position, gamesLeft: left, outForSeason: left >= most, playsHurt: week[position].hurt.includes(playerId) }];
      }),
    ),
  );
}

// ---------------------------------------------------------------- one game

/** Everything a game's injuries are worked out from, besides its events. */
interface InjuryGame {
  readonly seed: number;
  readonly data: InjuryData;
  readonly mostGames: number;
  /** Both teams' players, in depth order by position. */
  readonly rooms: readonly { readonly min: number; readonly ids: readonly string[] }[];
  readonly men: ReadonlyMap<string, { readonly key: number; readonly rates: InjuryRates; readonly rate: number }>;
  /** Games left before kickoff, by id. */
  readonly before: ReadonlyMap<string, number>;
}

function injuryGame(state: FranchiseState, data: FranchiseData, injuries: InjuryData, setup: GameSetup): InjuryGame {
  const { rates, play } = injuries;
  const limits = rosterLimits(data);
  const { center } = play.stamina;
  const safe = play.injuries.projectProtected ? trainingProject(state) : null;
  const men: [string, { key: number; rates: InjuryRates; rate: number }][] = [];
  const rooms: InjuryGame["rooms"][number][] = [];
  for (const side of [setup.home, setup.away]) {
    for (const position of POSITIONS) {
      const ids = side.pool.players.filter((p) => p.position === position).map((p) => p.id);
      rooms.push({ min: limits[position].min, ids });
      if (!canBeHurt(position)) continue;
      const at = rates.positions[position];
      for (const id of ids) {
        // A protected man has no draw. Nobody else's changes, since each is keyed on its own man.
        if (id === safe) continue;
        // Without rotation no stamina is stored, and everyone has the fitted rate.
        const stamina = state.stamina?.[id] ?? center;
        men.push([id, { key: idKey(id), rates: at, rate: (at.injuriesPer1000Snaps / 1000) * (1 + (play.injuries.staminaEffect * (center - stamina)) / center) }]);
      }
    }
  }
  return { seed: setup.seed, data: injuries, mostGames: mostGames(data), rooms, men: new Map(men), before: hurtNow(state) };
}

/** What a draw below a man's rate means: he comes back this game (null), or the later games he misses. */
function severity(u: number, rates: InjuryRates, most: number): number | null {
  if (u < rates.sameGameReturnShare) return null;
  // The rest of the draw is uniform again over the players who don't come back.
  let left = (u - rates.sameGameReturnShare) / (1 - rates.sameGameReturnShare);
  for (const { games, probability } of rates.gamesMissed.exactly) {
    if (left < probability) return games;
    left -= probability;
  }
  return most;
}

interface Hurt {
  /** The dead ball he can play again from, counted in plays of the game, when he comes back this game. */
  readonly ready: number;
  /** The later games he misses, or null when he comes back this game. */
  readonly games: number | null;
}

interface InGame {
  /** Everyone hurt so far in the game, by id, those back again included. */
  readonly hurt: ReadonlyMap<string, Hurt>;
  /** Who can't play the next dead ball. */
  readonly out: ReadonlySet<string>;
  /** Who plays it hurt. */
  readonly playsHurt: ReadonlySet<string>;
  /** Who the last play hurt, in the order of its on-field lists. */
  readonly last: readonly string[];
}

/** Reads a game's events and says who is hurt after them. It keeps its place and reads only what is new when the events go on from there; any others are read from the start. */
function injuryReader(game: InjuryGame): (events: readonly GameEvent[]) => InGame {
  let hurt = new Map<string, Hurt>();
  /** Plays so far: each ends one dead ball. */
  let plays = 0;
  let last: string[] = [];
  let read = 0;
  let lastRead: GameEvent | undefined;
  /** The answer for the events read so far. It holds until someone is hurt or can come back. */
  let answer: InGame | undefined;
  const { returnDeadBalls } = game.data.play.injuries;

  const play = (e: GameEvent, index: number): void => {
    plays++;
    if (last.length > 0 || [...hurt.values()].some((h) => h.ready === plays)) answer = undefined;
    last = [];
    const field = snapField(e);
    if (field === null) return;
    for (const side of [field.offense, field.defense]) {
      for (const ids of Object.values(side)) {
        for (const id of ids) {
          const man = game.men.get(id);
          if (man === undefined) continue;
          const u = streamSeed(game.seed, STREAMS.injury, index, man.key) / (Number.MAX_SAFE_INTEGER + 1);
          if (u >= man.rate) continue;
          const games = severity(u / man.rate, man.rates, game.mostGames);
          // Hurt again while playing hurt: the longer absence of the two.
          const was = hurt.get(id)?.games ?? null;
          hurt.set(id, { ready: plays + returnDeadBalls, games: games === null ? was : Math.max(games, was ?? 0) });
          last.push(id);
          answer = undefined;
        }
      }
    }
  };

  /** Games he misses, this one included; 0 when he is only waiting; null when he can play. */
  const misses = (id: string): number | null => {
    const now = hurt.get(id);
    const before = game.before.get(id) ?? 0;
    const most = Math.max(before, now === undefined || now.games === null ? 0 : now.games + 1);
    if (most > 0) return most;
    return now !== undefined && plays < now.ready ? 0 : null;
  };

  return (events) => {
    if (read > events.length || (read > 0 && events[read - 1] !== lastRead)) {
      hurt = new Map();
      plays = 0;
      last = [];
      read = 0;
      answer = undefined;
    }
    for (; read < events.length; read++) {
      const e = events[read] as GameEvent;
      lastRead = e;
      if (e.t === "play") play(e, read);
    }
    if (answer !== undefined) return answer;
    const out = new Set<string>();
    const playsHurt = new Set<string>();
    for (const { ids, min } of game.rooms) {
      if (ids.every((id) => misses(id) === null)) continue;
      const who = whoPlays(ids, min, misses);
      const stay = new Set(who.hurt);
      for (const id of ids) if (stay.has(id)) playsHurt.add(id);
      else if (misses(id) !== null) out.add(id);
    }
    answer = { hurt: new Map(hurt), out, playsHurt, last };
    return answer;
  };
}

/** Who can't play the next dead ball of a game and who plays it hurt, from the run so far. */
export type Availability = Pick<InGame, "out" | "playsHurt">;

export function gameAvailability(state: FranchiseState, data: FranchiseData, injuries: InjuryData, setup: GameSetup): (run: Pick<GameRun, "events">) => Availability {
  const read = injuryReader(injuryGame(state, data, injuries, setup));
  return (run) => read(run.events);
}

/**
 * The injuries of a final record that cost their player at least one later game, in the order they
 * happened. `state` is the franchise before the game is committed. Empty with injuries off.
 */
export function storedInjuries(state: FranchiseState, data: FranchiseData, game: Pick<ScheduledGame, "id" | "week">, setup: GameSetup, record: Pick<GameRecord, "events">): PlayerInjury[] {
  if (state.settings.roster?.injuries !== true) return [];
  const injuries = injuryData(data);
  if (!injuries.ok) return [];
  const { hurt } = injuryReader(injuryGame(state, data, injuries.value, setup))(record.events);
  return [...hurt].flatMap(([playerId, h]) => (h.games === null || h.games === 0 ? [] : [{ playerId, gameId: game.id, week: game.week, gamesOut: h.games }]));
}

/** The state with a final game's injuries added, in schedule order whatever order a week's games are played in. */
export function withInjuries(state: FranchiseState, injuries: readonly PlayerInjury[]): FranchiseState {
  if (injuries.length === 0) return state;
  const place = new Map([...state.season.schedule, ...state.season.playoffs.games].map((g, i) => [g.id, i]));
  const at = (i: PlayerInjury): number => place.get(i.gameId) ?? place.size;
  return { ...state, injuries: [...(state.injuries ?? []), ...injuries].sort((a, b) => at(a) - at(b)) };
}

/** How many inputs the loop had taken after these events: one for each but the two that only mark the clock. */
const inputsOf = (events: readonly GameEvent[]): number => events.filter((e) => e.t !== "twoMinuteWarning" && e.t !== "endPeriod").length;

/**
 * Every injury and return of a game so far, in order. `lineup` is the game's own hook: the man who
 * comes in is the first of the next dead ball's lineup, at the position and as many deep as the play
 * fielded, who wasn't on the field.
 */
export function injuryNotices(state: FranchiseState, data: FranchiseData, injuries: InjuryData, setup: GameSetup, lineup: LineupHook, game: GameRun | GameRecord): InjuryNotice[] {
  const read = injuryReader(injuryGame(state, data, injuries, setup));
  const final = "state" in game ? game.state : game.final;
  const events: readonly GameEvent[] = game.events;
  const pools = { home: setup.home.pool.players, away: setup.away.pool.players };
  const men = new Map((["home", "away"] as const).flatMap((side) => pools[side].map((p) => [p.id, { side, position: p.position, player: { playerId: p.id, number: p.number } }] as const)));
  const lastPlay = events.reduce<number>((last, e, i) => (e.t === "play" ? i : last), -1);
  const out: InjuryNotice[] = [];
  let before = read([]);
  events.forEach((e, play) => {
    if (e.t !== "play") return;
    const upTo = events.slice(0, play + 1);
    const now = read(upTo);
    const over = final.phase === "final" && play === lastPlay;
    const field = snapField(e);
    const taken = new Set<string>();
    for (const id of now.last) {
      const man = men.get(id);
      if (man === undefined || field === null) continue;
      const { side, position } = man;
      const on = (side === e.before.possession ? field.offense : field.defense)[position] ?? [];
      let cameIn: InjuryNoticePlayer | null = null;
      if (!over) {
        const next = lineup({ state: final, events: upTo, inputs: inputsOf(upTo), snaps: 0, lastSnap: null })[side];
        const sub = next.players.filter((p) => p.position === position).slice(0, on.length).find((p) => !on.includes(p.id) && !taken.has(p.id));
        if (sub !== undefined) {
          taken.add(sub.id);
          cameIn = { playerId: sub.id, number: sub.number };
        }
      }
      out.push({ kind: "hurt", play, side, position, left: man.player, cameIn });
    }
    // Back: he was off the field and is neither out nor playing hurt now.
    if (!over) {
      for (const id of before.out) {
        const man = men.get(id);
        if (man !== undefined && !now.out.has(id) && !now.playsHurt.has(id)) out.push({ kind: "back", play, side: man.side, position: man.position, left: null, cameIn: man.player });
      }
    }
    before = now;
  });
  return out;
}
