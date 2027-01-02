// The worker's side of Franchise mode (M4 milestone H), without the worker: it takes franchise
// requests and sends replies through a callback, as session.ts does for quick play, so tests drive
// it in Node and read every message the UI would get. It holds one franchise state at a time and
// maps each request onto one sim function. It never touches storage: `save` hands the state to the
// UI thread, which keeps it in its own IndexedDB record (ui/storage.ts), and `load` takes it back.
//
// No request carries a game kit. Every game is played through the sim's play.ts, which builds the
// kit from the franchise's stored settings, and the user's game is played through the step-wise
// session with the kit `beginUserGame` hands back (the neutral-site copy for the title game).
// The user's game in progress and its answer log are kept in the state after every answer, so a
// save taken at any point resumes there. A game the session finishes is handed in at once.

import { decisionRequestSchema, normalizeDraftThemes, parseFranchiseSave, storedWinProbabilitySchema } from "@clipboard-football/shared";
import type { DecisionAnswer, DraftPickEntry, DraftThemeId, FranchiseBuild, FranchiseData, FranchiseError, FranchiseLoad, FranchiseState, InjuryNotice, SeasonResult, WpModel } from "@clipboard-football/shared";
import {
  EngineError,
  GameLoopError,
  GameRuleError,
  abandonUserGame,
  autoPick,
  autoPickPreview,
  beginUserGame,
  boxScore,
  bracket,
  completeCurrentUserGame,
  createFranchiseSave,
  currentUserGame,
  draftLog,
  draftView,
  evaluateMove,
  evaluateTrade,
  freeAgents,
  gameInjuryNotices,
  gameWinProbability,
  leagueLeaders,
  leagueSummaries,
  leagueTeams,
  makeMove,
  makePick,
  movesOn,
  moveUpDepth,
  openRound,
  openWeek,
  picksForSlot,
  playerBoxScore,
  proposeTrade,
  recordUserGameLog,
  restoreFranchise,
  runDraft,
  sessionRecord,
  setAutoDraft,
  setDepthAutomatic,
  setProject,
  setTarget,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  standings,
  stampBuild,
  teamSeasonStats,
  teamSummary,
  teamCount,
  tradeWindow,
  trainingView,
  trainProject,
  type CurrentUserGame,
  type FranchiseDataWithWp,
  type Session as EngineSession,
  type SimRun,
  type WinProbabilityKit,
} from "@clipboard-football/sim";
import { adviceFor, staffField, type RecommendFiles } from "./advice";
import type { LoadedFranchise } from "./data";
import { PLAY_COACH_STYLES } from "./playSettings";
import type { BoxTag, FranchiseGamePeek, FranchiseOp, FranchiseReply, FranchiseRequest, FromWorker, LeagueFacts, SaveFacts, SeasonView } from "./protocol";
import { answerSession, replaySession, startSession } from "./deadBall";
import { rosterFacts, teamHealth } from "./rosterFacts";
import { checkedReply, closedDrives, coachAnswer, endedDrive, openDrive, resumedDrive } from "./session";
import { wpKit } from "./wpText";

/** The franchise data and the build it runs under, or why Franchise mode is off. */
export type PreparedFranchise = { readonly ok: true; readonly data: FranchiseData; readonly build: FranchiseBuild; readonly recommend?: RecommendFiles | null } | { readonly ok: false; readonly file: string; readonly message: string };

/**
 * `wp`: data/game/wp.json (M3). The win probability kit is hung on the franchise data, so every game
 * that becomes final keeps its series (sim games.ts resultOf); without a model the kit is null and
 * each game keeps a "noModel" marker instead. A series the shared schema rejects isn't kept, and a
 * game left without one is logged once. Runtime only: it changes no hash and no save's build.
 * `recommend` (M3 recommendations) is the coordinators' data, for `recommend` below. In no hash either.
 */
export function prepareFranchise(loaded: LoadedFranchise, dataHash: string, codeHash: string, wp: WpModel | null = null, recommend: RecommendFiles | null = null): PreparedFranchise {
  if (!loaded.ok) return loaded;
  const kit = wpKit(loaded.data.game, wp);
  const winProbability: WinProbabilityKit | null = kit && {
    ...kit,
    problem: (stored) => {
      const r = storedWinProbabilitySchema.safeParse(stored);
      return r.success ? null : `the series fails its schema: ${r.error.issues[0]?.message ?? "unknown"}`;
    },
    onNoSeries: (gameId, reason) => console.warn(`wp series not kept for game ${gameId}`, reason),
  };
  const data: FranchiseDataWithWp = { ...loaded.data, winProbability };
  return { ok: true, data, build: { dataHash, franchiseDataHash: loaded.franchiseDataHash, codeHash }, recommend };
}

/**
 * A result without its stored series, for the replies the hub reads often (season views, sim runs,
 * the user's game): a season of series is megabytes, and the chart reads one game's through
 * gameWinProbability. The state and the save keep every series.
 */
function lean(r: SeasonResult): SeasonResult {
  if (r.wp === undefined) return r;
  const out = { ...r };
  Reflect.deleteProperty(out, "wp");
  return out;
}

/**
 * The user's game from kickoff, or replayed from its log. This and answerIn are the only
 * session calls here, and each takes the game's lineup hook (E7): without it a franchise with
 * rotation or injuries would play other men than the ones it shows.
 */
function openSession(g: CurrentUserGame, log: readonly DecisionAnswer[]): EngineSession {
  return log.length === 0 ? startSession(g.setup, g.kit, g.side, g.lineup) : replaySession(g.setup, g.kit, g.side, log, g.lineup);
}

/** His answer or his coach's, with the game's lineup: the one place the franchise answers a session (E7). */
function answerIn(g: CurrentUserGame, session: EngineSession, answer: DecisionAnswer): ReturnType<typeof answerSession> {
  return answerSession(session, g.setup, g.kit, answer, g.lineup);
}

interface UserGame {
  readonly cur: CurrentUserGame;
  session: EngineSession;
  /** Events already sent to the UI. */
  reported: number;
  /** How many of the box score's drives had ended at the last step (session.ts closedDrives). */
  closed: number;
}

/** Hands in the user's finished game: the franchise with it final, and its result. */
function handIn(state: FranchiseState, data: FranchiseData, cur: CurrentUserGame, session: EngineSession): { readonly ok: true; readonly state: FranchiseState; readonly result: SeasonResult | undefined } | { readonly ok: false; readonly error: FranchiseError } {
  const done = completeCurrentUserGame(state, data, sessionRecord(session, cur.setup, cur.kit));
  if (!done.ok) return done;
  const { results, playoffs } = done.value.season;
  return { ok: true, state: done.value, result: [...results, ...playoffs.results].find((r) => r.gameId === cur.gameId) };
}

type Failure = Extract<FranchiseReply, { op: "error" }>["error"];

export class FranchiseSession {
  private state: FranchiseState | null = null;
  /** The id of the request being handled, echoed on its reply (protocol ToWorker franchise). */
  private replyId: number | undefined = undefined;
  private game: UserGame | null = null;
  /** The game in progress whose answers this version dropped (H4): not simmed from kickoff until he has given a new one. */
  private dropped: string | null = null;
  /**
   * F13: the user's game the box score reads: the one in progress, or the one just handed in (the
   * Final screen's box score). Dropped when another franchise opens.
   */
  private boxGame: UserGame | null = null;
  /** User-selected draft themes guiding auto-pick, auto-pick preview, and auto-draft (runtime only, no save schema change). */
  private draftThemes: DraftThemeId[] = [];

  constructor(
    private readonly p: PreparedFranchise,
    private readonly send: (m: FromWorker) => void,
  ) {}

  /** The franchise as it stands (for tests and the worker); null before create or load. */
  get current(): FranchiseState | null {
    return this.state;
  }

  private reply(res: FranchiseReply): void {
    this.send(this.replyId === undefined ? { t: "franchise", res } : { t: "franchise", id: this.replyId, res });
  }

  private fail(request: FranchiseOp, error: Failure): void {
    this.reply({ op: "error", request, error });
  }

  private seasonView(state: FranchiseState, data: FranchiseData): SeasonView {
    const cur = currentUserGame(state, data);
    const user = cur.ok ? cur.value : null;
    const held = state.userGameInProgress;
    const health = teamHealth(state, data);
    return {
      phase: state.phase,
      seasonIndex: state.season.index,
      weeks: data.schedule.weeks,
      openWeek: openWeek(state),
      openRound: openRound(state),
      schedule: state.season.schedule,
      results: state.season.results.map(lean),
      playoffGames: state.season.playoffs.games,
      playoffResults: state.season.playoffs.results.map(lean),
      userGame: user === null ? null : { gameId: user.gameId, side: user.side, gameType: user.gameType },
      inProgress: held === undefined || held === null ? null : held.gameId,
      tradeClosed: tradeWindow(state, data),
      afterWeek: data.tradeAi.tradeDeadline.afterWeek,
      ...(health === undefined ? {} : { health }),
    };
  }

  /** W4: the game in progress replayed in a throwaway session, and its plays so far; the state, the held game and the log are untouched. */
  private peekUserGame(state: FranchiseState, data: FranchiseData): { readonly peek: FranchiseGamePeek; readonly plays: number } | null {
    const held = state.userGameInProgress;
    if (held === undefined || held === null) return null;
    const cur = currentUserGame(state, data);
    if (!cur.ok || cur.value === null || cur.value.gameId !== held.gameId) return null;
    const g = cur.value;
    const listed = [...state.season.schedule, ...state.season.playoffs.games].find((x) => x.id === g.gameId);
    if (listed === undefined) return null;
    let session: EngineSession;
    try {
      session = openSession(g, held.log);
    } catch {
      // A log written under this build that doesn't replay: Resume restarts it, and Start's `restarted`
      // says so. A log from another build never gets here: loading empties it (`opened.userGame`).
      return null;
    }
    const rules = data.game.engine.rules.game;
    const run = session.run;
    const st = run === null ? null : { ...run.state, ...(session.request?.state ?? {}) };
    const peek: FranchiseGamePeek = {
      gameId: g.gameId,
      home: listed.home,
      away: listed.away,
      human: g.side,
      score: { away: st?.score.away ?? 0, home: st?.score.home ?? 0 },
      period: st?.period ?? 1,
      clock: st?.clock ?? rules.periodSeconds,
      started: st !== null,
      regulation: rules.regulationPeriods,
    };
    return { peek, plays: st?.playCount ?? 0 };
  }

  /** `load` without opening anything: the same checks, then the replay Resume would do, so the reply says beforehand what loading does. */
  private checkSave(save: unknown, data: FranchiseData, build: FranchiseBuild): FranchiseReply {
    const refused = (message: string): FranchiseReply => ({ op: "saveChecked", ok: false, message });
    try {
      const parsed = parseFranchiseSave(save);
      if (!parsed.ok) return refused(parsed.message);
      const r = restoreFranchise(parsed.state, data, build);
      if (!r.ok) return refused(describe(r.error));
      return { op: "saveChecked", ok: true, facts: this.saveFacts(r.value, data) };
    } catch (e) {
      return refused(e instanceof Error ? e.message : String(e));
    }
  }

  private saveFacts({ state, userGame, warnings }: FranchiseLoad, data: FranchiseData): SaveFacts {
    const me = state.settings.userTeam;
    const team = state.teams.find((t) => t.id === me);
    const table = standings(state, data);
    const record = table.ok ? table.value.teams.find((t) => t.teamId === me) : undefined;
    if (team === undefined || record === undefined) throw new Error(`the user's team ${me} can't be read`);
    const { index, results, playoffs } = state.season;
    const week = state.phase === "regularSeason" ? openWeek(state) : null;
    const round = state.phase === "playoffs" ? openRound(state) : null;
    const rounds = round === null ? null : bracket(state, data);
    const inRound = new Set(playoffs.games.filter((g) => g.round === round).map((g) => g.id));
    const { picks, slots } = state.draft;
    const kept = userGame === "kept" ? this.peekUserGame(state, data) : null;
    return {
      seed: state.seed,
      team: { id: team.id, place: team.place, nickname: team.nickname },
      seasonIndex: index,
      phase: state.phase,
      openWeek: week,
      openRound: round,
      openRoundName: rounds?.ok === true ? (rounds.value.rounds.find((r) => r.round === round)?.name ?? null) : null,
      picksMade: picks.length,
      nextPick: picks.length < slots.length ? picks.length + 1 : null,
      gamesFinal: results.length + playoffs.results.length,
      gamesFinalInOpen: results.filter((r) => r.week === week).length + playoffs.results.filter((r) => inRound.has(r.gameId)).length,
      record: { wins: record.wins, losses: record.losses, ties: record.ties },
      warnings,
      game: userGame === "none" ? { status: "none" } : kept === null ? { status: "restarts" } : { status: "kept", ...kept },
    };
  }

  private simReply(run: SimRun, data: FranchiseData): void {
    this.state = run.state;
    this.reply({ op: "sim", played: run.played.map(lean), stopped: run.stopped, failed: run.failed, view: this.seasonView(run.state, data) });
  }

  /** Sends the user's game as it stands; when the session has ended, hands the record in first. */
  private step(op: FranchiseOp, data: FranchiseData, resumed: boolean, restarted: boolean, stretch = false): void {
    const g = this.game as UserGame;
    const run = g.session.run;
    const from = resumed ? 0 : g.reported;
    const events = run?.events.slice(from) ?? [];
    // Read before a final game is handed in: its injuries follow from the franchise it was played in.
    const injuries = this.injuriesFrom(g, data, from);
    g.reported = run?.events.length ?? 0;
    const req = g.session.request;
    if (req !== null) {
      const r = decisionRequestSchema.safeParse(req);
      if (!r.success) throw new Error(`the engine sent a request its schema rejects: ${r.error.message}`);
    }
    this.boxGame = g;
    const drive = req === null ? null : openDrive(g.session, g.cur.setup, g.cur.kit, data.game.engine.rules);
    const closed = closedDrives(g.session, g.cur.setup, g.cur.kit, data.game.engine.rules);
    const ended = resumed ? resumedDrive(closed, g.cur.side) : endedDrive(closed, g.closed, g.cur.side, stretch);
    g.closed = closed.length;
    let result = null;
    if (req === null) {
      const done = handIn(this.state as FranchiseState, data, g.cur, g.session);
      if (!done.ok) return this.fail(op, done.error);
      this.state = done.state;
      result = done.result === undefined ? null : lean(done.result);
      this.game = null;
    }
    const rec = this.p.ok ? (this.p.recommend ?? null) : null;
    const leagueSeed = g.cur.setup.leagueSeed;
    const homeStaff = leagueSeed === null ? undefined : staffField(rec, g.cur.kit.data, leagueSeed, g.cur.setup.home.name).staff;
    const awayStaff = leagueSeed === null ? undefined : staffField(rec, g.cur.kit.data, leagueSeed, g.cur.setup.away.name).staff;
    const staffs = homeStaff !== undefined && awayStaff !== undefined ? { home: homeStaff, away: awayStaff } : undefined;
    this.reply({
      op: "userGame",
      gameId: g.cur.gameId,
      gameType: g.cur.gameType,
      human: g.cur.side,
      home: g.cur.setup.home.name,
      away: g.cur.setup.away.name,
      events,
      request: req,
      state: run?.state ?? null,
      resumed,
      restarted,
      result,
      seed: g.cur.setup.seed,
      drive,
      endedDrive: ended,
      ...(injuries === undefined ? {} : { injuries }),
      ...(staffs === undefined ? {} : { staffs }),
    });
  }

  /** `simGame` for the game in progress: the whole rest of the game or nothing, so a failure leaves the state, its log and the live session as they were. */
  private finishUserGame(state: FranchiseState, held: NonNullable<FranchiseState["userGameInProgress"]>, data: FranchiseData, build: FranchiseBuild): void {
    const failed = (message: string): void => this.simReply({ state, played: [], stopped: true, failed: { gameId: held.gameId, message } }, data);
    if (held.gameId === this.dropped && held.log.length === 0) return failed("the game in progress starts again from kickoff in this version");
    const begun = beginUserGame(state, data, build);
    if (!begun.ok) return failed(describe(begun.error));
    const { game, log } = begun.value;
    // Never from kickoff: the score he had must stand.
    if (game.gameId !== held.gameId || log.length !== held.log.length) return failed("the game in progress can't be resumed in this version");
    try {
      let session = openSession(game, log);
      while (session.request !== null) {
        const req = session.request;
        // The opening toss is the one request a stretch leaves to him: the other team's coaches defer.
        const answer = req.state === null ? { seq: req.seq, path: [req.kind === "toss" ? "defer" : "continue"] } : coachAnswer(session, game.setup, game.kit, req.seq, true);
        const r = answerIn(game, session, answer);
        if (!r.ok) return failed(`${r.error.code}: ${r.error.message}`);
        session = r.session;
      }
      const done = handIn(begun.value.state, data, game, session);
      if (!done.ok) return failed(describe(done.error));
      if (done.result === undefined) return failed("the finished game has no result");
      this.game = null;
      this.simReply({ state: done.state, played: [done.result], stopped: false, failed: null }, data);
    } catch (e) {
      failed(e instanceof Error ? e.message : String(e));
    }
  }

  /** M5: the user's game's injuries and returns from an event on, or undefined with injuries off. */
  private injuriesFrom(g: UserGame, data: FranchiseData, from: number): InjuryNotice[] | undefined {
    const state = this.state as FranchiseState;
    if (state.settings.roster?.injuries !== true) return undefined;
    const run = g.session.run;
    if (run === null) return [];
    const all = gameInjuryNotices(state, data, g.cur.setup, g.cur.kit, run);
    if (!all.ok) throw new Error(`injury notices: ${JSON.stringify(all.error)}`);
    return all.value.filter((n) => n.play >= from);
  }

  /**
   * F13: the box score of the user's game, in progress or just finished, as quick play's `box` reply
   * (session.ts); nothing without one. `tag` is echoed (R1).
   */
  box(tag?: BoxTag): void {
    const g = this.boxGame;
    if (!this.p.ok || g === null || g.session.run === null) return;
    const record = sessionRecord(g.session, g.cur.setup, g.cur.kit);
    const rules = this.p.data.game.engine.rules;
    this.send({ t: "box", box: boxScore(record, rules), players: playerBoxScore(record, rules), ...(tag === undefined ? {} : { tag }) });
  }

  /** The coordinator's advice on the user's game, as quick play's `recommend` (session.ts). The staffs' league seed is the franchise's seed. */
  recommend(seq: number): void {
    const g = this.game;
    const advised = g === null || this.state === null ? null : { session: g.session, setup: g.cur.setup, kit: g.cur.kit, standouts: this.state.settings.standouts, coachStyles: this.state.settings.coachStyles, lineup: g.cur.lineup };
    this.send({ t: "recommendation", seq, recommendation: adviceFor((this.p.ok ? this.p.recommend : null) ?? null, advised, seq) });
  }

  handle(req: FranchiseRequest, id?: number): void {
    this.replyId = id;
    try {
      this.dispatch(req);
    } catch (e) {
      const known = e instanceof GameRuleError || e instanceof GameLoopError || e instanceof EngineError;
      const err = e as Error;
      const error = { name: known ? err.name : "Error", message: err.message ?? String(e), seed: this.game?.cur.setup.seed ?? null, playCount: this.game?.session.run?.state.playCount ?? null };
      this.send(id === undefined ? { t: "simError", error } : { t: "simError", error, franchiseId: id });
    } finally {
      this.replyId = undefined;
    }
    // A game the state no longer holds in progress (handed in, simmed, abandoned, another franchise) is not resumed from memory.
    if (this.game !== null && this.state?.userGameInProgress?.gameId !== this.game.cur.gameId) this.game = null;
  }

  private dispatch(req: FranchiseRequest): void {
    const p = this.p;
    if (!p.ok) return this.fail(req.op, { code: "noFranchiseData", file: p.file, message: p.message });
    const { data, build } = p;

    switch (req.op) {
      case "teams": {
        const r = leagueTeams(data, req.seed);
        const league: LeagueFacts = { rounds: data.roster.rosterSize, conferences: data.league.conferences, units: data.roster.units, maxPerSide: data.tradeAi.maxPerSide, ...(this.state !== null && movesOn(this.state) ? { movesOn: true as const } : {}) };
        return r.ok ? this.reply({ op: "teams", seed: req.seed, teams: r.value, league }) : this.fail(req.op, r.error);
      }
      case "slotPicks": {
        const teams = teamCount(data.league);
        const slot = req.slot;
        if (!(Number.isInteger(slot) && slot >= 1 && slot <= teams)) return this.fail(req.op, { code: "badDraftSlot", slot, teams });
        return this.reply({ op: "slotPicks", slot, picks: picksForSlot(slot, teams, data.roster.rosterSize) });
      }
      case "create": {
        const r = createFranchiseSave(data, { seed: req.seed, userTeam: req.userTeam, draftSlot: req.draftSlot, standouts: req.standouts, closeCalls: req.closeCalls, coachStyles: PLAY_COACH_STYLES, training: true, roster: { depth: true, rotation: true, injuries: true }, ...(req.office === undefined ? {} : { office: req.office }) }, build);
        if (!r.ok) return this.fail(req.op, r.error);
        this.state = r.value;
        this.dropped = null;
        this.game = null;
        this.boxGame = null;
        this.draftThemes = [];
        return this.reply({ op: "opened", seed: r.value.seed, userTeam: r.value.settings.userTeam, phase: r.value.phase, userGame: "none", warnings: [] });
      }
      case "load": {
        const parsed = parseFranchiseSave(req.save);
        if (!parsed.ok) return this.reply({ op: "loadError", reason: parsed.reason, message: parsed.message });
        const r = restoreFranchise(parsed.state, data, build);
        if (!r.ok) return this.reply({ op: "loadError", reason: "damaged", message: describe(r.error), error: r.error });
        this.state = r.value.state;
        this.dropped = r.value.userGame === "restarted" ? (r.value.state.userGameInProgress?.gameId ?? null) : null;
        this.game = null;
        this.boxGame = null;
        this.draftThemes = [];
        const s = r.value.state;
        return this.reply({ op: "opened", seed: s.seed, userTeam: s.settings.userTeam, phase: s.phase, userGame: r.value.userGame, warnings: r.value.warnings });
      }
      case "checkSave":
        return this.reply(this.checkSave(req.save, data, build));
      default:
        break;
    }

    const state = this.state;
    // M3: the win probability read answers in its own reply shape, with or without a franchise open.
    if (req.op === "gameWinProbability") return this.reply({ op: "winProbability", gameId: req.gameId, reply: state === null ? { unavailable: "noFranchise" } : checkedReply(() => gameWinProbability(state, req.gameId)) });
    if (state === null) return this.fail(req.op, { code: "noFranchise" });
    const trainingReply = (next: FranchiseState): void => {
      this.state = next;
      // The game in progress is held here, not in the state, so the first star play seen in it is read from its events.
      const run = this.game?.session.run ?? null;
      this.reply({ op: "training", view: trainingView(next, data, this.game === null || run === null ? null : { gameId: this.game.cur.gameId, events: run.events }) });
    };
    const depthReply = (next: FranchiseState): void => {
      const me = next.settings.userTeam;
      const summary = teamSummary(next, data, me);
      const roster = rosterFacts(next, data, me);
      if (!summary.ok || roster === undefined) throw new Error("the depth chart changed but the team can't be read");
      this.state = next;
      this.reply({ op: "depth", summary: summary.value, roster });
    };
    const draftReply = (next: FranchiseState, picks: readonly DraftPickEntry[]): void => {
      this.state = next;
      this.reply({ op: "draft", view: draftView(next, data), picks });
    };

    switch (req.op) {
      case "save": {
        // The save records the build it is written under only when the state meets this build's rules (stampBuild).
        const written = stampBuild(state, data, build);
        this.state = written;
        return this.reply({ op: "saved", save: written });
      }
      case "draftView":
        return this.reply({ op: "draft", view: draftView(state, data), picks: [] });
      case "pick": {
        const r = makePick(state, data, req.playerId);
        return r.ok ? draftReply(r.value, draftLog(r.value, data, state.draft.picks.length)) : this.fail(req.op, r.error);
      }
      case "autoPick": {
        const r = autoPick(state, data, this.draftThemes);
        return r.ok ? draftReply(r.value.state, [r.value.pick]) : this.fail(req.op, r.error);
      }
      case "setAutoDraft": {
        const r = setAutoDraft(state, req.on);
        return r.ok ? draftReply(r.value, []) : this.fail(req.op, r.error);
      }
      case "setTarget": {
        const r = setTarget(state, req.playerId, req.on);
        return r.ok ? draftReply(r.value, []) : this.fail(req.op, r.error);
      }
      case "setDraftThemes": {
        this.draftThemes = normalizeDraftThemes(req.themes);
        return this.reply({ op: "autoPickPreview", preview: autoPickPreview(state, data, this.draftThemes) });
      }
      case "autoPickPreview":
        return this.reply({ op: "autoPickPreview", preview: autoPickPreview(state, data, this.draftThemes) });
      case "runDraft": {
        const r = runDraft(state, data, { ...(req.through === undefined ? {} : { through: req.through }), ...(req.maxPicks === undefined ? {} : { maxPicks: req.maxPicks }), ...(this.draftThemes.length === 0 ? {} : { themes: this.draftThemes }) });
        return r.ok ? draftReply(r.value.state, r.value.picks) : this.fail(req.op, r.error);
      }
      case "teamSummary": {
        const r = teamSummary(state, data, req.teamId);
        if (!r.ok) return this.fail(req.op, r.error);
        const roster = rosterFacts(state, data, req.teamId);
        return this.reply({ op: "teamSummary", summary: r.value, ...(roster === undefined ? {} : { roster }) });
      }
      case "leagueSummaries":
        return this.reply({ op: "leagueSummaries", summaries: leagueSummaries(state, data) });
      case "leaders":
        return this.reply({ op: "leaders", ...leagueLeaders(state) });
      case "teamStats": {
        const r = teamSeasonStats(state, req.teamId);
        return r.ok ? this.reply({ op: "teamStats", ...r.value }) : this.fail(req.op, r.error);
      }
      case "seasonView":
        return this.reply({ op: "season", view: this.seasonView(state, data) });
      case "standings": {
        const r = standings(state, data);
        return r.ok ? this.reply({ op: "standings", standings: r.value }) : this.fail(req.op, r.error);
      }
      case "bracket": {
        const r = bracket(state, data);
        return r.ok ? this.reply({ op: "bracket", bracket: r.value }) : this.fail(req.op, r.error);
      }
      case "startUserGame": {
        const r = beginUserGame(state, data, build);
        if (!r.ok) return this.fail(req.op, r.error);
        const { game, log } = r.value;
        let next = r.value.state;
        let session: EngineSession;
        let restarted = false;
        try {
          session = openSession(game, log);
        } catch (e) {
          if (log.length === 0) throw e;
          // A log this build can't replay: the game starts again from kickoff, and the reply says so.
          restarted = true;
          this.dropped = game.gameId;
          const cleared = recordUserGameLog(next, []);
          if (!cleared.ok) return this.fail(req.op, cleared.error);
          next = cleared.value;
          session = openSession(game, []);
        }
        this.state = next;
        this.game = { cur: game, session, reported: 0, closed: 0 };
        return this.step(req.op, data, log.length > 0 && !restarted, restarted);
      }
      case "autoAnswerUserGame":
      case "answerUserGame": {
        const g = this.game;
        if (g === null || state.userGameInProgress?.gameId !== g.cur.gameId) return this.fail(req.op, { code: "noUserGame", week: openWeek(state) });
        let answer: DecisionAnswer;
        if (req.op === "answerUserGame") answer = req.answer;
        else {
          try {
            answer = coachAnswer(g.session, g.cur.setup, g.cur.kit, req.seq, req.stretch);
          } catch (e) {
            return this.reply({ op: "answerError", code: "autoFailed", message: (e as Error).message });
          }
        }
        const r = answerIn(g.cur, g.session, answer);
        if (!r.ok) return this.reply({ op: "answerError", code: r.error.code, message: r.error.message });
        const logged = recordUserGameLog(state, r.session.inputs);
        if (!logged.ok) return this.fail(req.op, logged.error);
        g.session = r.session;
        this.state = logged.value;
        return this.step(req.op, data, false, false, req.op === "autoAnswerUserGame" && req.stretch === true);
      }
      case "peekUserGame":
        return this.reply({ op: "userGamePeek", peek: this.peekUserGame(state, data)?.peek ?? null });
      case "abandonUserGame": {
        this.state = abandonUserGame(state);
        this.dropped = null;
        this.game = null;
        return this.reply({ op: "season", view: this.seasonView(this.state, data) });
      }
      case "simGame": {
        if (state.userGameInProgress?.gameId === req.gameId) return this.finishUserGame(state, state.userGameInProgress, data, build);
        const r = simFranchiseGame(state, data, req.gameId);
        return r.ok ? this.simReply({ state: r.value.state, played: [r.value.result], stopped: false, failed: null }, data) : this.fail(req.op, r.error);
      }
      case "simWeek": {
        const r = simFranchiseWeek(state, data, { includeUser: req.includeUser });
        return r.ok ? this.simReply(r.value, data) : this.fail(req.op, r.error);
      }
      case "simTo": {
        const r = simFranchiseTo(state, data, req.week);
        return r.ok ? this.simReply(r.value, data) : this.fail(req.op, r.error);
      }
      case "trainingView":
        return trainingReply(state);
      case "setProject": {
        const r = setProject(state, data, req.playerId);
        return r.ok ? trainingReply(r.value) : this.fail(req.op, r.error);
      }
      case "trainProject": {
        const r = trainProject(state, data, req.rating);
        return r.ok ? trainingReply(r.value) : this.fail(req.op, r.error);
      }
      case "moveUpDepth": {
        const r = moveUpDepth(state, data, req.position, req.playerId);
        return r.ok ? depthReply(r.value) : this.fail(req.op, r.error);
      }
      case "automaticDepth": {
        const r = setDepthAutomatic(state, req.position);
        return r.ok ? depthReply(r.value) : this.fail(req.op, r.error);
      }
      case "evaluateTrade":
        return this.reply({ op: "trade", preview: evaluateTrade(state, data, req.offer) });
      case "proposeTrade": {
        const r = proposeTrade(state, data, req.offer);
        this.state = r.state;
        return this.reply({ op: "tradeProposed", answer: r.answer, trade: r.trade, ...(r.moves === undefined ? {} : { moves: r.moves }) });
      }
      case "freeAgents":
        return this.reply({ op: "freeAgents", players: freeAgents(state, data) });
      case "evaluateMove":
        return this.reply({ op: "move", preview: evaluateMove(state, data, req.move) });
      case "makeMove": {
        const r = makeMove(state, data, req.move);
        this.state = r.state;
        return this.reply({ op: "moveMade", answer: r.answer, moves: r.moves });
      }
    }
  }
}

function describe(e: FranchiseError): string {
  return e.code === "badSave" ? e.reason : JSON.stringify(e);
}
