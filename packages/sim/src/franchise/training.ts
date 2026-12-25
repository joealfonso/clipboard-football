// Training and stat lines (M5, docs/specs/m5-your-guy-systems.md; designed, numbers in
// data/franchise/training.json). Each team trains one player: a session a week adds fixed points to
// one rating, up to a team cap for the season. There is no draw anywhere here. A player who reaches
// the standout threshold makes star plays; the engine decides them, this file never does.
//
// Drafted ratings (`state.players`) are never rewritten. The state's `training` holds a log of the
// points, and `currentPlayers` adds them up; everything that plays, ranks or values a player reads
// that. A state without `training` (an old save, headless scripts and tests) trains nobody.
//
// The user names a project and picks a drill, which is logged at once and can change until the
// week's first game. `trainWeek` settles the week: it adds the session of every team that has none
// (the user's repeats the project's last drill). Every path that plays a game calls it first, and a
// second call changes nothing. AI projects are not stored: the log says who each team trains.
//
// An action that is not allowed returns a typed error and leaves the state unchanged (Locked 8).

import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type {
  FranchiseData,
  FranchiseError,
  FranchiseResult,
  FranchiseState,
  PlayerSeasonLine,
  PoolPlayer,
  ScheduledGame,
  StarDistance,
  StoredGameLines,
  StoredPlayerLine,
  TeamId,
  TrainingCandidate,
  TrainingChoice,
  TrainingEntry,
  TrainingProjectView,
  TrainingSession,
  TrainingState,
  TrainingView,
} from "../../../shared/src/franchise";
import type { RuleSet } from "../../../shared/src/rules";
import type { GameEvent, GameRecord } from "../loop/play";
import { playerBoxScore } from "../loop/player-box";
import { err, ok } from "./errors";
import { rosterLimits } from "./limits";
import { playerIndex } from "./pool";
import { standings } from "./standings";
import { depthChart } from "./summary";

const MAX_RATING = 99;

type Rated = Pick<PoolPlayer, "ratings" | "skills">;

export const emptyTraining = (): TrainingState => ({ project: null, log: [], lines: [] });

// ---------------------------------------------------------------- current ratings

const currentCache = new WeakMap<readonly TrainingEntry[], { readonly players: readonly PoolPlayer[]; readonly out: readonly PoolPlayer[] }>();

const isBase = (p: Rated, rating: string): boolean => Object.hasOwn(p.ratings, rating);

const valueOf = (p: Rated, rating: string): number => (isBase(p, rating) ? (p.ratings as Readonly<Record<string, number>>)[rating] : p.skills[rating]) ?? 0;

/**
 * Every pool player with the logged points of every source added, at most 99. The same array until
 * the log changes, so the caches keyed on it (overalls, playerIndex) stay right.
 */
export function currentPlayers(state: Pick<FranchiseState, "players" | "training">): readonly PoolPlayer[] {
  const log = state.training?.log;
  if (log === undefined || log.length === 0) return state.players;
  const hit = currentCache.get(log);
  if (hit !== undefined && hit.players === state.players) return hit.out;
  const added = new Map<string, Map<string, number>>();
  for (const e of log) {
    const mine = added.get(e.playerId) ?? new Map<string, number>();
    mine.set(e.rating, (mine.get(e.rating) ?? 0) + e.points);
    added.set(e.playerId, mine);
  }
  const out = state.players.map((p) => {
    const mine = added.get(p.id);
    if (mine === undefined) return p;
    const ratings: Record<string, number> = { ...p.ratings };
    const skills: Record<string, number> = { ...p.skills };
    for (const [r, points] of mine) (isBase(p, r) ? ratings : skills)[r] = Math.min(MAX_RATING, valueOf(p, r) + points);
    return { ...p, ratings: ratings as PoolPlayer["ratings"], skills };
  });
  currentCache.set(log, { players: state.players, out });
  return out;
}

/** The user's project, or null. */
export function currentProject(state: Pick<FranchiseState, "training">): string | null {
  return state.training?.project ?? null;
}

// ---------------------------------------------------------------- star ratings

/** The ratings a position can train that switch on star plays at the threshold, in the choices' order. Empty: he can't be a project. */
export function starRatings(data: FranchiseData, position: Position): readonly string[] {
  const { kinds } = data.game.engine.standouts;
  return (data.training.choices[position] ?? []).filter((r) => kinds.some((k) => k.positions.includes(position) && k.ratings.includes(r)));
}

/** His highest star rating under the threshold (the first listed on a tie), or null when every one is there already. */
function closestStar(data: FranchiseData, p: PoolPlayer): { readonly rating: string; readonly value: number } | null {
  const { threshold } = data.game.engine.standouts;
  let best: { rating: string; value: number } | null = null;
  for (const rating of starRatings(data, p.position)) {
    const value = valueOf(p, rating);
    if (value < threshold && (best === null || value > best.value)) best = { rating, value };
  }
  return best;
}

// ---------------------------------------------------------------- the open week and who can train

type AnyGame = Pick<ScheduledGame, "id" | "week">;

/** The week training is for: the lowest week with a game not final, regular season or playoffs, and whether one of its games is. */
function openWeekOf(state: FranchiseState): { readonly week: number; readonly started: boolean } | null {
  if (state.phase !== "regularSeason" && state.phase !== "playoffs") return null;
  const { schedule, results, playoffs } = state.season;
  const [games, finals]: [readonly AnyGame[], readonly { readonly gameId: string; readonly week: number }[]] = state.phase === "playoffs" ? [playoffs.games, playoffs.results] : [schedule, results];
  const done = new Set(finals.map((r) => r.gameId));
  let week: number | null = null;
  for (const g of games) if (!done.has(g.id) && (week === null || g.week < week)) week = g.week;
  return week === null ? null : { week, started: finals.some((r) => r.week === week) };
}

const aliveCache = new WeakMap<FranchiseState["season"], ReadonlySet<TeamId>>();

/** The teams still playing: all of them before the playoffs, then the seeds that have not lost (a team with a bye is one). */
function alive(state: FranchiseState, data: FranchiseData): ReadonlySet<TeamId> {
  let got = aliveCache.get(state.season);
  if (got === undefined) {
    if (state.phase !== "playoffs") got = new Set(state.teams.map((t) => t.id));
    else {
      const st = standings(state, data);
      const lost = new Set(state.season.playoffs.results.map((r) => (r.score.home > r.score.away ? r.away : r.home)));
      got = new Set((st.ok ? st.value.conferences : []).flatMap((c) => c.seeds.map((s) => s.teamId)).filter((t) => !lost.has(t)));
    }
    aliveCache.set(state.season, got);
  }
  return got;
}

const sessionsOf = (state: FranchiseState, teamId: TeamId): TrainingEntry[] => (state.training?.log ?? []).filter((e) => e.source === "training" && e.teamId === teamId);

const spent = (state: FranchiseState, teamId: TeamId): number => sessionsOf(state, teamId).reduce((s, e) => s + e.points, 0);

const heldBy = (state: FranchiseState, teamId: TeamId, playerId: string): boolean => (state.rosters[teamId] ?? []).includes(playerId);

/** Why a team can't make him its project, or null: he must be on it, at a position with a star rating. */
function projectBlock(state: FranchiseState, data: FranchiseData, teamId: TeamId, playerId: string): FranchiseError | null {
  const p = playerIndex(state.players).get(playerId);
  if (p === undefined || !heldBy(state, teamId, playerId)) return { code: "notYourPlayer", playerId: String(playerId), teamId };
  return starRatings(data, p.position).length === 0 ? { code: "noStarRating", playerId, position: p.position } : null;
}

/**
 * The one place that decides whether a team may give a player this session this week, for the
 * user's drills, the repeated drill and the AI teams alike. Null when it may. A session the team
 * already holds this week blocks it: the caller takes a replaceable one out first (withoutOwnSession).
 */
function trainBlock(state: FranchiseState, data: FranchiseData, teamId: TeamId, playerId: string, rating: string): FranchiseError | null {
  const open = openWeekOf(state);
  if (open === null) return state.phase === "regularSeason" ? { code: "noSeasonSchedule", seasonIndex: state.season.index } : { code: "notRegularSeason", phase: state.phase };
  const who = projectBlock(state, data, teamId, playerId);
  if (who !== null) return who;
  // INJURIES (M5 rosters, a later milestone): refuse here when gamesLeft(state, playerId) > 0.
  const p = playerIndex(currentPlayers(state)).get(playerId) as PoolPlayer;
  if (!(data.training.choices[p.position] ?? []).includes(rating)) return { code: "ratingNotOffered", rating: String(rating), position: p.position };
  if (!alive(state, data).has(teamId)) return { code: "teamEliminated", teamId };
  if (open.started) return { code: "weekStarted", week: open.week };
  const mine = sessionsOf(state, teamId);
  const held = mine.find((e) => e.week === open.week);
  if (held !== undefined) return { code: "weekTrained", week: open.week, playerId: held.playerId };
  if (spent(state, teamId) >= data.training.teamSeasonCap) return { code: "trainingCapReached", cap: data.training.teamSeasonCap };
  return valueOf(p, rating) >= MAX_RATING ? { code: "ratingAtMax", playerId, rating } : null;
}

/** The session trainBlock has allowed: the points per session, less where the cap or 99 leaves less. */
function sessionFor(state: FranchiseState, data: FranchiseData, teamId: TeamId, playerId: string, rating: string): TrainingEntry {
  const p = playerIndex(currentPlayers(state)).get(playerId) as PoolPlayer;
  const { pointsPerSession, teamSeasonCap } = data.training;
  const points = Math.min(pointsPerSession, teamSeasonCap - spent(state, teamId), MAX_RATING - valueOf(p, rating));
  return { week: (openWeekOf(state) as { week: number }).week, teamId, playerId, rating, points, source: "training" };
}

const withLog = (state: FranchiseState, log: readonly TrainingEntry[]): FranchiseState => ({ ...state, training: { ...(state.training ?? emptyTraining()), log } });

/** The state without the user's session of the open week, when it can still change: no game of the week is final and the player is still his. */
function withoutOwnSession(state: FranchiseState): FranchiseState {
  const open = openWeekOf(state);
  const user = state.settings.userTeam;
  if (state.training === undefined || open === null || open.started) return state;
  const log = state.training.log.filter((e) => !(e.source === "training" && e.teamId === user && e.week === open.week && heldBy(state, user, e.playerId)));
  return log.length === state.training.log.length ? state : withLog(state, log);
}

/** The drill a project gets when none is chosen: his last one with this team, else his star rating closest to the threshold (his first star rating when all are there). */
function repeatDrill(state: FranchiseState, data: FranchiseData, teamId: TeamId, playerId: string): string | null {
  const last = sessionsOf(state, teamId).filter((e) => e.playerId === playerId).pop();
  if (last !== undefined) return last.rating;
  const p = playerIndex(currentPlayers(state)).get(playerId);
  return p === undefined ? null : (closestStar(data, p)?.rating ?? starRatings(data, p.position)[0] ?? null);
}

/** The projected starters, position by position. */
function starters(state: FranchiseState, data: FranchiseData, teamId: TeamId): Set<string> {
  const chart = depthChart(state, data, teamId);
  const limits = rosterLimits(data);
  return new Set(POSITIONS.flatMap((p) => chart[p].slice(0, limits[p].min).map((x) => x.id)));
}

/**
 * The pick an AI team makes: the starter whose highest star rating under the threshold is highest,
 * among those at aiMaxStartRating or lower, ties by id. Null when no starter fits.
 */
export function aiProjectPick(state: FranchiseState, data: FranchiseData, teamId: TeamId): { readonly playerId: string; readonly rating: string } | null {
  const index = playerIndex(currentPlayers(state));
  let best: { playerId: string; rating: string; value: number } | null = null;
  for (const playerId of [...starters(state, data, teamId)].sort()) {
    const star = closestStar(data, index.get(playerId) as PoolPlayer);
    if (star !== null && star.value <= data.training.aiMaxStartRating && (best === null || star.value > best.value)) best = { playerId, ...star };
  }
  return best;
}

/**
 * An AI team's session this week: its project on the one rating until he is at the threshold, whoever
 * trained him there. A new pick only when he was traded away before this team got him there.
 */
function aiSession(state: FranchiseState, data: FranchiseData, teamId: TeamId): { readonly playerId: string; readonly rating: string } | null {
  const last = sessionsOf(state, teamId).pop();
  if (last === undefined) return aiProjectPick(state, data, teamId);
  const { threshold } = data.game.engine.standouts;
  if (heldBy(state, teamId, last.playerId)) {
    const now = playerIndex(currentPlayers(state)).get(last.playerId);
    return now === undefined || valueOf(now, last.rating) >= threshold ? null : last;
  }
  // Traded away: his rating when this team last trained him, since what another team adds later is not this team's star.
  const log = state.training?.log ?? [];
  const then = playerIndex(currentPlayers({ players: state.players, training: { project: null, log: log.slice(0, log.lastIndexOf(last) + 1), lines: [] } })).get(last.playerId);
  return then !== undefined && valueOf(then, last.rating) >= threshold ? null : aiProjectPick(state, data, teamId);
}

/**
 * Settles the open week's training before its first game: every team still playing that has no
 * session this week gets one, the user's project repeating his last drill. The state itself when
 * training is off, the week has a final game, or there is nothing to add.
 */
export function trainWeek(state: FranchiseState, data: FranchiseData): FranchiseState {
  const open = openWeekOf(state);
  if (state.training === undefined || open === null || open.started) return state;
  const trained = new Set(state.training.log.filter((e) => e.source === "training" && e.week === open.week).map((e) => e.teamId));
  const added: TrainingEntry[] = [];
  for (const { id } of state.teams) {
    if (trained.has(id) || !alive(state, data).has(id) || spent(state, id) >= data.training.teamSeasonCap) continue;
    let session: { readonly playerId: string; readonly rating: string } | null;
    if (id === state.settings.userTeam) {
      const playerId = state.training.project;
      const rating = playerId === null ? null : repeatDrill(state, data, id, playerId);
      session = playerId === null || rating === null ? null : { playerId, rating };
    } else session = aiSession(state, data, id);
    if (session !== null && trainBlock(state, data, id, session.playerId, session.rating) === null) added.push(sessionFor(state, data, id, session.playerId, session.rating));
  }
  return added.length === 0 ? state : withLog(state, [...state.training.log, ...added]);
}

// ---------------------------------------------------------------- the user's choices

/** The draft, a finished season and the user's game in progress close every training action. */
function closed(state: FranchiseState): FranchiseError | null {
  if (state.phase === "draft" || state.phase === "complete") return { code: "notRegularSeason", phase: state.phase };
  const held = state.userGameInProgress;
  return held === undefined || held === null ? null : { code: "gameInProgress", gameId: held.gameId };
}

/**
 * Names the user's project, or clears it with null. In a state without training this turns it on,
 * for the AI teams too. A session this week for the player he drops is taken back while the week
 * can still change, so the new project gets the week.
 */
export function setProject(state: FranchiseState, data: FranchiseData, playerId: string | null): FranchiseResult<FranchiseState> {
  const bad = closed(state) ?? (playerId === null ? null : projectBlock(state, data, state.settings.userTeam, playerId));
  if (bad !== null) return err(bad);
  if (currentProject(state) === playerId) return ok(state);
  const cleared = withoutOwnSession(state);
  return ok({ ...cleared, training: { ...(cleared.training ?? emptyTraining()), project: playerId } });
}

/** Trains the user's project in one rating this week, replacing the session he already chose. */
export function trainProject(state: FranchiseState, data: FranchiseData, rating: string): FranchiseResult<FranchiseState> {
  const shut = closed(state);
  if (shut !== null) return err(shut);
  const playerId = currentProject(state);
  if (playerId === null) return err({ code: "noProject" });
  const base = withoutOwnSession(state);
  const user = state.settings.userTeam;
  const bad = trainBlock(base, data, user, playerId, rating);
  if (bad !== null) return err(bad);
  return ok(withLog(base, [...(base.training?.log ?? []), sessionFor(base, data, user, playerId, rating)]));
}

/** The state after a trade: a project no longer on the user's roster is cleared. His points stay with him and stay spent. */
export function withTradedProject(state: FranchiseState): FranchiseState {
  const project = currentProject(state);
  if (state.training === undefined || project === null || heldBy(state, state.settings.userTeam, project)) return state;
  return { ...state, training: { ...state.training, project: null } };
}

// ---------------------------------------------------------------- stat lines

const starOf = (e: GameEvent): string | null => (e.t === "play" ? (e.standout?.player ?? null) : null);

/** The user's team's player lines and star plays in a final record, or null when training is off or it is not his game. */
export function gameLines(state: FranchiseState, game: Pick<ScheduledGame, "id" | "home" | "away">, record: GameRecord, rules: RuleSet): StoredGameLines | null {
  const user = state.settings.userTeam;
  const side = game.home === user ? "home" : game.away === user ? "away" : null;
  if (state.training === undefined || side === null) return null;
  const stars = new Map<string, number>();
  for (const e of record.events) {
    const id = starOf(e);
    if (id !== null) stars.set(id, (stars.get(id) ?? 0) + 1);
  }
  const players: Record<string, StoredPlayerLine> = {};
  for (const [id, line] of Object.entries(playerBoxScore(record, rules).players)) if (line.team === side) players[id] = { ...line, starPlays: stars.get(id) ?? 0 };
  return { gameId: game.id, players };
}

/** The state with one more game's lines. */
export function withLines(state: FranchiseState, lines: StoredGameLines | null): FranchiseState {
  return lines === null || state.training === undefined ? state : { ...state, training: { ...state.training, lines: [...state.training.lines, lines] } };
}

const GROUPS = ["passing", "rushing", "receiving", "defense", "kicking", "punting"] as const;

/** A player's lines added up over the user's team's games kept: counts and yards summed, longs the longest, the punting average worked out again. */
export function seasonLine(state: Pick<FranchiseState, "training">, playerId: string): PlayerSeasonLine {
  let games = 0;
  let starPlays = 0;
  const sums: Partial<Record<(typeof GROUPS)[number], Record<string, number>>> = {};
  for (const { players } of state.training?.lines ?? []) {
    const line = players[playerId];
    if (line === undefined) continue;
    games++;
    starPlays += line.starPlays;
    for (const g of GROUPS) {
      if (line[g] === undefined) continue;
      const sum = (sums[g] ??= {});
      for (const [k, v] of Object.entries(line[g]) as [string, number][]) {
        const had = sum[k];
        sum[k] = had === undefined ? v : k === "long" ? Math.max(had, v) : had + v;
      }
    }
  }
  const punting = sums.punting;
  if (punting !== undefined) punting["average"] = (punting["yards"] as number) / (punting["punts"] as number);
  // Each group holds the keys of the lines added to it, which PlayerLine typed.
  return { playerId, games, starPlays, ...sums } as unknown as PlayerSeasonLine;
}

// ---------------------------------------------------------------- what the screens read

/** Sessions a team can still hold: by the cap, and by the weeks to the title game (this week's counts while it is open and unused). */
function sessionsLeft(state: FranchiseState, data: FranchiseData): { readonly byCap: number; readonly possible: number } {
  const user = state.settings.userTeam;
  const byCap = Math.ceil(Math.max(0, data.training.teamSeasonCap - spent(state, user)) / data.training.pointsPerSession);
  const open = openWeekOf(state);
  if (open === null || !alive(state, data).has(user)) return { byCap, possible: 0 };
  const lastWeek = data.schedule.weeks + data.playoffs.rounds.length + 1;
  const used = open.started || sessionsOf(state, user).some((e) => e.week === open.week);
  return { byCap, possible: Math.min(byCap, lastWeek - open.week + (used ? 0 : 1)) };
}

/** How far he is from star plays. With any star rating at the threshold they are on. Null when his position has no star rating. */
function starDistance(state: FranchiseState, data: FranchiseData, p: PoolPlayer): StarDistance | null {
  const { threshold } = data.game.engine.standouts;
  const values = starRatings(data, p.position).map((rating) => ({ rating, value: valueOf(p, rating) }));
  const best = values.reduce<{ rating: string; value: number } | null>((b, x) => (b === null || x.value > b.value ? x : b), null);
  if (best === null) return null;
  const trainingsToGo = Math.max(0, Math.ceil((threshold - best.value) / data.training.pointsPerSession));
  return { ...best, trainingsToGo, reachable: trainingsToGo <= sessionsLeft(state, data).possible };
}

function choicesFor(state: FranchiseState, data: FranchiseData, playerId: string, position: Position): TrainingChoice[] {
  const user = state.settings.userTeam;
  const base = withoutOwnSession(state);
  const before = playerIndex(currentPlayers(base)).get(playerId) as PoolPlayer;
  const held = sessionsOf(state, user).find((e) => e.week === openWeekOf(state)?.week);
  const reachable = starDistance(base, data, before)?.reachable === true;
  const stars = starRatings(data, position);
  return (data.training.choices[position] ?? []).map((rating) => {
    const blocked = closed(state) ?? trainBlock(base, data, user, playerId, rating);
    const from = valueOf(before, rating);
    const allowed = trainBlock(base, data, user, playerId, rating) === null;
    const after = allowed ? withLog(base, [...(base.training?.log ?? []), sessionFor(base, data, user, playerId, rating)]) : base;
    const then = playerIndex(currentPlayers(after)).get(playerId) as PoolPlayer;
    return {
      rating,
      star: stars.includes(rating),
      from,
      to: valueOf(then, rating),
      chosen: held?.playerId === playerId && held.rating === rating,
      putsStarOutOfReach: allowed && reachable && starDistance(after, data, then)?.reachable !== true,
      blocked,
    };
  });
}

/** The user's game in progress as far as it has been played, for the first star play he has seen. */
export interface LiveGame {
  readonly gameId: string;
  readonly events: readonly GameEvent[];
}

function firstStarPlay(state: FranchiseState, playerId: string, live: LiveGame | null): TrainingProjectView["firstStarPlay"] {
  const finals = new Map([...state.season.results, ...state.season.playoffs.results].map((r) => [r.gameId, r]));
  const starred = (state.training?.lines ?? []).filter((g) => (g.players[playerId]?.starPlays ?? 0) > 0);
  const first = starred[0];
  const seen = starred.find((g) => finals.get(g.gameId)?.playedBy === "user");
  const event = live === null ? -1 : live.events.findIndex((e) => starOf(e) === playerId);
  return {
    made: first === undefined ? null : { gameId: first.gameId, week: finals.get(first.gameId)?.week ?? 0 },
    shown: seen !== undefined ? { gameId: seen.gameId, event: null } : live !== null && event >= 0 ? { gameId: live.gameId, event } : null,
  };
}

function sessionList(state: FranchiseState): TrainingSession[] {
  const index = playerIndex(state.players);
  const added = new Map<string, number>();
  const out: TrainingSession[] = [];
  for (const e of state.training?.log ?? []) {
    const p = index.get(e.playerId);
    if (p === undefined) continue;
    const key = `${e.playerId}/${e.rating}`;
    const before = added.get(key) ?? 0;
    added.set(key, before + e.points);
    const at = (x: number): number => Math.min(MAX_RATING, valueOf(p, e.rating) + x);
    if (e.source === "training" && e.teamId === state.settings.userTeam) out.push({ week: e.week, playerId: e.playerId, name: p.name, rating: e.rating, from: at(before), to: at(before + e.points) });
  }
  return out;
}

/** Everything the training screens read. Changes nothing. */
export function trainingView(state: FranchiseState, data: FranchiseData, live: LiveGame | null = null): TrainingView {
  const user = state.settings.userTeam;
  const index = playerIndex(currentPlayers(state));
  const first = starters(state, data, user);
  const candidate = (playerId: string): TrainingCandidate => {
    const p = index.get(playerId) as PoolPlayer;
    return { playerId, name: p.name, position: p.position, number: state.numbers[playerId] ?? null, starter: first.has(playerId), star: starDistance(state, data, p) };
  };
  const rank = (c: TrainingCandidate): number => (c.star === null ? Number.MAX_SAFE_INTEGER : c.star.trainingsToGo === 0 ? Number.MAX_SAFE_INTEGER - 1 : c.star.trainingsToGo);
  const candidates = (state.rosters[user] ?? []).map(candidate).sort((a, b) => rank(a) - rank(b) || (a.playerId < b.playerId ? -1 : 1));

  const playerId = currentProject(state);
  const me = playerId === null ? undefined : candidates.find((c) => c.playerId === playerId);
  let project: TrainingProjectView | null = null;
  if (playerId !== null && me !== undefined && me.star !== null) {
    const finals = [...state.season.results, ...state.season.playoffs.results].filter((r) => r.home === user || r.away === user);
    const weeks = new Map(finals.map((r) => [r.gameId, r.week]));
    const lines = state.training?.lines ?? [];
    const settled = trainWeek(state, data);
    const next = settled === state ? undefined : settled.training?.log.slice(state.training?.log.length ?? 0).find((e) => e.teamId === user);
    project = {
      ...me,
      star: me.star,
      choices: choicesFor(state, data, playerId, me.position),
      ifNotChosen: next?.rating ?? null,
      season: seasonLine(state, playerId),
      linesSince: lines.length >= finals.length ? null : lines[0] === undefined ? null : (weeks.get(lines[0].gameId) ?? null),
      games: lines.flatMap((g) => {
        const line = g.players[playerId];
        return line === undefined ? [] : [{ gameId: g.gameId, week: weeks.get(g.gameId) ?? 0, line }];
      }),
      firstStarPlay: firstStarPlay(state, playerId, live),
    };
  }
  const last = playerId === null ? sessionsOf(state, user).pop() : undefined;
  return {
    on: state.training !== undefined,
    starThreshold: data.game.engine.standouts.threshold,
    cap: data.training.teamSeasonCap,
    trainingsLeft: sessionsLeft(state, data).byCap,
    week: openWeekOf(state)?.week ?? null,
    project,
    tradedAway: last === undefined || heldBy(state, user, last.playerId) ? null : { playerId: last.playerId, name: index.get(last.playerId)?.name ?? last.playerId },
    candidates,
    sessions: sessionList(state),
  };
}

// ---------------------------------------------------------------- the save

/**
 * The first way a stored training object fails to hang together, or null. No balance number is
 * checked here, so a save made before a change to the cap, the points or the choices still loads
 * (trainingMismatch checks those, as a refusal only under the build that wrote the save).
 */
export function trainingProblem(state: FranchiseState): string | null {
  const { training } = state;
  if (training === undefined) return null;
  const index = playerIndex(state.players);
  const teams = new Set(state.teams.map((t) => t.id));
  if (training.project !== null && !heldBy(state, state.settings.userTeam, training.project)) return `the training project ${training.project} is not on the user's team`;
  if (state.phase === "draft" && (training.log.length > 0 || training.lines.length > 0)) return "the draft is not over but there is training";
  const { schedule, results, playoffs } = state.season;
  const last = openWeekOf(state)?.week ?? Math.max(0, ...[...schedule, ...playoffs.games].map((g) => g.week));
  const held = new Set<string>();
  for (const e of training.log) {
    if (!teams.has(e.teamId)) return `a training session is for unknown team ${e.teamId}`;
    const p = index.get(e.playerId);
    if (p === undefined) return `a training session names unknown player ${e.playerId}`;
    if (!isBase(p, e.rating) && !Object.hasOwn(p.skills, e.rating)) return `${e.playerId} (${p.position}) trained ${e.rating}, a rating he does not have`;
    if (e.week > last) return `a training session is in week ${e.week}, after the open week ${last}`;
    const key = `${e.teamId}/${e.week}`;
    if (held.has(key)) return `${e.teamId} trained twice in week ${e.week}`;
    held.add(key);
  }
  const finals = new Set([...results, ...playoffs.results].map((r) => r.gameId));
  const kept = new Set<string>();
  for (const g of training.lines) {
    if (!finals.has(g.gameId)) return `player lines are kept for ${g.gameId}, which is not a final game`;
    if (kept.has(g.gameId)) return `player lines are kept twice for ${g.gameId}`;
    kept.add(g.gameId);
    for (const [id, line] of Object.entries(g.players)) if (!index.has(id) || line.id !== id) return `player lines of ${g.gameId} name unknown player ${id}`;
  }
  return null;
}

/** The first way a stored training object breaks this build's training.json, or null: a rule-dependent check (save.ts, H4). Needs a state trainingProblem passes. */
export function trainingMismatch(state: FranchiseState, data: FranchiseData): string | null {
  const { training } = state;
  if (training === undefined) return null;
  const { choices, pointsPerSession, teamSeasonCap } = data.training;
  const index = playerIndex(state.players);
  const project = training.project === null ? undefined : index.get(training.project);
  if (project !== undefined && starRatings(data, project.position).length === 0) return `the training project ${project.id} is a ${project.position}, a position that can't be one`;
  const team = new Map<TeamId, number>();
  const added = new Map<string, number>();
  for (const e of training.log) {
    if (e.source !== "training") continue;
    const p = index.get(e.playerId) as PoolPlayer;
    if (!(choices[p.position] ?? []).includes(e.rating)) return `${p.id} (${p.position}) trained ${e.rating} in week ${e.week}, which the position may not train`;
    const spentBefore = team.get(e.teamId) ?? 0;
    if (spentBefore + e.points > teamSeasonCap) return `${e.teamId} has trained ${spentBefore + e.points} points, the cap is ${teamSeasonCap}`;
    const key = `${e.playerId}/${e.rating}`;
    const value = valueOf(p, e.rating) + (added.get(key) ?? 0);
    // As sessionFor gives them: less only where the cap or 99 leaves less.
    const want = Math.min(pointsPerSession, teamSeasonCap - spentBefore, MAX_RATING - value);
    if (e.points !== want) return `${e.teamId}'s session in week ${e.week} adds ${e.points} points, this build gives ${want}`;
    team.set(e.teamId, spentBefore + e.points);
    added.set(key, (added.get(key) ?? 0) + e.points);
  }
  return null;
}
