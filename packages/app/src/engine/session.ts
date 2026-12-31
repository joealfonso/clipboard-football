// The worker's side of the protocol, without the worker: it takes messages and sends replies
// through a callback, so tests can drive it in Node and read every message the UI would get.
// The game itself is the engine's step-wise loop (packages/sim loop/session.ts): startSession,
// answerSession, replaySession, sessionRecord. A save is the seed plus the engine's answer log.

import { decisionAnswerSchema, decisionRequestSchema, winProbabilityReplySchema, type ClockSense, type GameData, type StaffConfig, type TeamPool, type WinProbabilityReply, type WpModel } from "@clipboard-football/shared";
import {
  EngineError,
  GameLoopError,
  GameRuleError,
  Rng,
  applyPlay,
  asksDefenseEarly,
  boxScore,
  coachView,
  kickView,
  leagueFromSeed,
  playCoaches,
  playerBoxScore,
  prepareGame,
  ratingRanks,
  sessionRecord,
  setupGame,
  stateValue,
  toSituation,
  winProbabilitySeries,
  withStyles,
  type CoachPolicies,
  type Drive,
  type GameKit,
  type GameSetup,
  type GameType,
  type LeagueTeam,
  type OffenseCall,
  type PenaltyOption,
  type RngState,
  type Session as EngineSession,
} from "@clipboard-football/sim";
import type { TeamCodes } from "@clipboard-football/shared/team-codes";
import type { TeamColors } from "@clipboard-football/shared/team-colors";
import type { TeamPlaces } from "@clipboard-football/shared/team-places";
import { adviceFor, staffField, type RecommendFiles } from "./advice";
import { autoOwns } from "./autoOwner";
import { answerSession, replaySession, startSession, timeoutAsked } from "./deadBall";
import { PLAY_CLOSE_CALLS, PLAY_COACH_STYLES, PLAY_STANDOUTS } from "./playSettings";
import type { FromWorker, Matchup, OpenDrive, SavePeek, TeamSummary, ToWorker, UiData } from "./protocol";
import type { DecisionAnswer, DecisionRequest, GameState, RatingRanks, Team } from "./types";
import { sha256Pure } from "./sha256";
import { describerFor } from "./wpText";

export const DEFAULT_LEAGUE_SEED = 2026;
/**
 * Save versions: 1 held the M1 adapter's answers; 2 the engine's answer paths; 3 adds `codeHash`;
 * 4 adds `standouts`; 5 was taken twice in parallel (m2/ui's formation-first answer paths, m2/playable's
 * `closeCalls`), so the merge of both is 6; 7 adds `coachStyles`. Only the current version resumes; an older one reads as "from an older version".
 */
export const SAVE_SCHEMA_VERSION = 7;

// The playable game's settings live in playSettings.ts, so the
// UI thread can pass the same ones to a new franchise without importing this worker file.
export { PLAY_CLOSE_CALLS, PLAY_COACH_STYLES, PLAY_STANDOUTS } from "./playSettings";

/** Everything that rebuilds a game: plain JSON for IndexedDB. */
export interface SaveData {
  readonly schemaVersion: number;
  /** sha256 over every data file's hash; a save from other data can't be resumed. */
  readonly dataHash: string;
  /**
   * sha256 over the sim and shared sources the build was made from (vite.config.ts). The same
   * answers replayed by different engine code can give a different game, so a mismatch reads as older.
   */
  readonly codeHash: string;
  /** Whether the game was played with standout plays; a save replays only under the same setting. */
  readonly standouts: boolean;
  /** Whether it was played with close calls (M2 G), the same way. */
  readonly closeCalls: boolean;
  /** Whether AI teams called through their coordinators (M3 recommendations, milestone H), the same way. */
  readonly coachStyles: boolean;
  readonly leagueSeed: number;
  readonly seed: number;
  readonly human: Team;
  readonly gameType: GameType;
  readonly log: readonly DecisionAnswer[];
  /**
   * What the UI drew for the last logged play that the log can't carry (isSaveReplay; added
   * 2026-12-07, docs/DECISIONS.md "Save: the last play's replay inputs"). Optional: saves without it
   * load as before. Written by the UI, never read by the engine; the worker hands it back on resume.
   */
  readonly replay?: SaveReplay;
}

/** The save's replay hint: timeline()'s inputs for the last logged play beyond the event itself. */
export interface SaveReplay {
  /** How many play events the log held with this play last. */
  readonly plays: number;
  readonly runoffSeconds: number;
  readonly tryKickSpot?: number;
  readonly ownStart: "lined" | "huddle";
  /** Drawn from the request that showed the ruled play before it was committed. */
  readonly pending: boolean;
  /** That showing's game clock, when it differs from the event's (a run-off came between). */
  readonly clock?: number;
}

/**
 * The replay hint's check: exactly these keys, each of its type (a strict object, as the save's
 * zod schemas). Here and not in packages/shared, whose sources are in the save's code hash
 * (vite.config.ts simCodeHash): a change there would turn every earlier save "older". Plain code,
 * since this package doesn't depend on zod.
 */
export function isSaveReplay(v: unknown): v is SaveReplay {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  const keys = ["plays", "runoffSeconds", "tryKickSpot", "ownStart", "pending", "clock"];
  if (Object.keys(r).some((k) => !keys.includes(k))) return false;
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const opt = (k: string, ok: (x: unknown) => boolean): boolean => !(k in r) || ok(r[k]);
  return (
    Number.isSafeInteger(r["plays"]) &&
    (r["plays"] as number) > 0 &&
    num(r["runoffSeconds"]) &&
    r["runoffSeconds"] >= 0 &&
    (r["ownStart"] === "lined" || r["ownStart"] === "huddle") &&
    typeof r["pending"] === "boolean" &&
    opt("tryKickSpot", num) &&
    opt("clock", (x) => num(x) && x >= 0)
  );
}

/** The data, the engine and the generated leagues: built once per data load. */
export interface Prepared {
  readonly data: GameData;
  readonly kit: GameKit;
  /** data/game/clock-sense.json, for both teams' coaches. "off" only in tests: loadData always gives the rules. */
  readonly clockSense: ClockSense | "off";
  readonly dataHash: string;
  readonly codeHash: string;
  /** data/teams/codes.json by nickname: display only, in no hash (engine/data.ts). */
  readonly teamCodes: TeamCodes;
  /** data/teams/places.json by nickname: display only, in no hash (engine/data.ts). */
  readonly teamPlaces: TeamPlaces;
  /** M3: data/game/wp.json, in no hash (engine/data.ts WP_FILE); null when it did not load. */
  readonly wp: WpModel | null;
  /** M3 recommendations: the coordinators' and the recommender's data, in no hash (engine/data.ts RECOMMEND_FILES); null when it did not load. */
  readonly recommend: RecommendFiles | null;
  /** Whether games here are played with coach styles: the playable game's setting, given the coordinators' data. The app always has it (engine/data.ts STAFF_FILES); a test may leave it out. */
  readonly coachStyles: boolean;
  /** Each team's coach in a league: its coordinators' (with styles on), with clock sense over him. */
  coaches(leagueSeed: number): (team: { readonly name: string }) => CoachPolicies;
  league(leagueSeed: number): readonly LeagueTeam[];
  ranks(leagueSeed: number): RatingRanks;
}

export function prepare(data: GameData, clockSense: ClockSense | "off", dataHash: string, codeHash: string, teamCodes: TeamCodes = {}, wp: WpModel | null = null, recommend: RecommendFiles | null = null, staff: StaffConfig | null = null, teamPlaces: TeamPlaces = {}): Prepared {
  const coordinators = staff === null ? null : withStyles(staff, PLAY_COACH_STYLES);
  const leagues = new Map<number, readonly LeagueTeam[]>();
  const ranks = new Map<number, RatingRanks>();
  const league = (seed: number): readonly LeagueTeam[] => {
    let l = leagues.get(seed);
    if (l === undefined) {
      l = leagueFromSeed(data, seed).teams;
      leagues.set(seed, l);
    }
    return l;
  };
  return {
    data,
    kit: prepareGame(data, { standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS }),
    clockSense,
    dataHash,
    codeHash,
    teamCodes,
    teamPlaces,
    wp,
    recommend,
    coachStyles: coordinators?.enabled === true,
    // From this object's own fields: a copy with `clockSense` "off" plays without it.
    coaches(leagueSeed) {
      return playCoaches({ game: this.data, clockSense: this.clockSense, staff: coordinators }, leagueSeed);
    },
    league,
    ranks(seed) {
      let r = ranks.get(seed);
      if (r === undefined) {
        r = ratingRanks(league(seed).map((t) => t.pool));
        ranks.set(seed, r);
      }
      return r;
    },
  };
}

/** The setup of one game: which league teams meet, from the seed (the M1 pairing rule), each with its own coach. */
export function matchupOf(p: Prepared, leagueSeed: number, seed: number, gameType: GameType = "regularSeason"): GameSetup {
  return setupGame(p.league(leagueSeed), leagueSeed, seed, p.coaches(leagueSeed), gameType);
}

export function uiDataOf(p: Prepared, uiTemplates: unknown, uiMotion: unknown = null, teamColors?: TeamColors, teamPlaces?: TeamPlaces): UiData {
  const r = p.data.engine.rules;
  return {
    catalog: p.data.engine.caller.catalog,
    labels: p.data.engine.why.labels,
    rules: { game: r.game, timeouts: r.timeouts, field: r.field, scoring: r.scoring, penalties: r.penalties },
    presetPackage: p.data.engine.personnel.presetPackage,
    uiTemplates,
    uiMotion,
    personnel: { offense: p.data.engine.personnel.offense, packages: p.data.engine.personnel.packages },
    dataHash: p.dataHash,
    ...(teamColors === undefined ? {} : { teamColors }),
    teamCodes: p.teamCodes,
    ...(p.recommend === null ? {} : { reasons: p.recommend.reasons }),
    ...(teamPlaces === undefined ? {} : { teamPlaces }),
  };
}

function summary(teams: readonly LeagueTeam[], leagueSeed: number, name: string, p: Prepared): TeamSummary {
  const index = teams.findIndex((t) => t.name === name);
  const t = teams[index] as LeagueTeam;
  const nm = p.data.teamNames.teams.find((n) => `${n.place} ${n.nickname}` === t.name);
  const place = (nm === undefined ? undefined : p.teamPlaces[nm.nickname]) ?? nm?.place ?? t.name;
  const nickname = nm?.nickname ?? t.name;
  // Keep `name` as the canonical sim team name (used by staffFor and pool identity); UI displays `placeOf(nickname, place) + nickname`.
  return { index, name: t.name, place, nickname, ...codeOf(nm, p.teamCodes), pool: t.pool, ...staffField(p.recommend, p.data, leagueSeed, t.name) };
}

/** What a stored save is: older (another version, data or code), damaged (unreadable), or usable. */
export function checkSave(v: unknown, dataHash: string, codeHash: string, coachStyles: boolean = PLAY_COACH_STYLES): { ok: true; save: SaveData } | { ok: false; reason: "older" | "damaged" } {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, reason: "damaged" };
  const s = v as Record<string, unknown>;
  if (typeof s["schemaVersion"] !== "number") return { ok: false, reason: "damaged" };
  // A save from another version, other data or other engine code is not replayed (it could give a different game).
  if (s["schemaVersion"] !== SAVE_SCHEMA_VERSION || s["dataHash"] !== dataHash || s["codeHash"] !== codeHash || s["standouts"] !== PLAY_STANDOUTS || s["closeCalls"] !== PLAY_CLOSE_CALLS || s["coachStyles"] !== coachStyles) {
    return typeof s["dataHash"] === "string" ? { ok: false, reason: "older" } : { ok: false, reason: "damaged" };
  }
  const shapeOk =
    Number.isSafeInteger(s["leagueSeed"]) &&
    (s["leagueSeed"] as number) >= 0 &&
    Number.isSafeInteger(s["seed"]) &&
    (s["seed"] as number) >= 0 &&
    (s["human"] === "home" || s["human"] === "away") &&
    (s["gameType"] === "regularSeason" || s["gameType"] === "postseason") &&
    Array.isArray(s["log"]) &&
    // Every answer through the shared zod schema.
    s["log"].every((a) => decisionAnswerSchema.safeParse(a).success);
  if (!shapeOk) return { ok: false, reason: "damaged" };
  // The replay hint is display only: one that doesn't check is dropped, and the game still resumes.
  if (s["replay"] !== undefined && !isSaveReplay(s["replay"])) {
    const { replay: _bad, ...rest } = s;
    void _bad;
    return { ok: true, save: rest as unknown as SaveData };
  }
  return { ok: true, save: v as SaveData };
}

/**
 * The drive in progress of a step-wise game, read from boxScore's drives so the tracker counts plays
 * the way the box score's Drives tab does. boxScore closes an open drive as "endOfHalf" at the end of
 * the log; a drive really ended by the half belongs to an earlier half, so an "endOfHalf" drive of
 * the team with the ball in the current half is the open one. Quick play's and a franchise game's (F13).
 */
export function openDrive(session: EngineSession, setup: GameSetup, kit: GameKit, rules: GameData["engine"]["rules"]): OpenDrive | null {
  const run = session.run;
  if (run === null || run.state.phase !== "scrimmage") return null;
  const last = boxScore(sessionRecord(session, setup, kit), rules).drives.at(-1);
  const half = (period: number): number => (period <= rules.game.regulationPeriods ? Math.ceil(period / rules.game.periodsPerHalf) : period);
  if (last === undefined || last.result !== "endOfHalf" || last.team !== run.state.possession || half(last.period) !== half(run.state.period)) return null;
  return { team: last.team, start: last.start, plays: last.plays };
}

/** The box score's drives that have ended: all of them but the one in progress. */
export function closedDrives(session: EngineSession, setup: GameSetup, kit: GameKit, rules: GameData["engine"]["rules"]): readonly Drive[] {
  if (session.run === null) return [];
  const { drives } = boxScore(sessionRecord(session, setup, kit), rules);
  return openDrive(session, setup, kit, rules) === null ? drives : drives.slice(0, -1);
}

/** The last drive among those closed since `before` had ended (the drive summary), or null: the other team's, or in a `stretch` either's. */
export function endedDrive(closed: readonly Drive[], before: number, human: Team, stretch = false): Drive | null {
  return closed.slice(before).filter((d) => stretch || d.team !== human).at(-1) ?? null;
}

// ---------------------------------------------------------------- the coach answers for the player
// Defense on Auto (docs/specs/m2-auto-defense.md): the average coach decides for the player's side while
// the other team has the ball. A stretch he hands over (docs/specs/m3-sim-through-and-speed.md) is the
// same with every request in scope. The coach draws from its own stream, seeded by the game and the request, so the session's Rng
// never moves and a reload gives the same answer.

/** The stream for one request: the first 16 bytes of the SHA-256 as four big-endian words. */
export function autoStream(gameSeed: number, seq: number): Rng {
  const hex = sha256Pure(new TextEncoder().encode(`auto-defense:${gameSeed}:${seq}`));
  return Rng.fromState([0, 8, 16, 24].map((i) => Number.parseInt(hex.slice(i, i + 8), 16)) as unknown as RngState);
}

/** The path to a final option through the request's own screens, legal options only; `formation` picks the one a call goes through. */
function pathTo(req: DecisionRequest, final: string, formation?: string): string[] {
  const walk = (screen: DecisionRequest["screens"][number] | undefined): string[] | null => {
    for (const o of screen?.options ?? []) {
      if (!o.legal) continue;
      if (o.opens === undefined) {
        if (o.id === final) return [o.id];
        continue;
      }
      if (screen?.id === "offense.formation" && o.id !== formation) continue;
      const rest = walk(req.screens.find((s) => s.id === o.opens));
      if (rest !== null) return [o.id, ...rest];
    }
    return null;
  };
  const path = walk(req.screens[0]);
  if (path === null) throw new RangeError(`no screen offers ${final}`);
  return path;
}

/** Whether the request's first screen offers `id` now. */
const offers = (req: DecisionRequest, id: string): boolean => req.screens[0]?.options.some((o) => o.id === id && o.legal) === true;

/** A coach's offense call as the path that picks it. */
const callPath = (req: DecisionRequest, c: OffenseCall): string[] => pathTo(req, c.call === "goForTwo" ? (c.twoPointPlay ?? c.call) : c.call, c.formation);

/** "accept:1" as the coach takes it (the sim's penaltyOptionId, read back). */
function penaltyOption(id: string): PenaltyOption {
  if (id === "decline" || id === "offset") return { kind: id };
  const foul = Number(/^accept:(\d+)$/.exec(id)?.[1] ?? Number.NaN);
  if (!Number.isInteger(foul)) throw new RangeError(`unknown penalty option ${id}`);
  return { kind: "accept", foul };
}

/** Auto's answer to the session's pending request (coachAnswer outside a stretch). */
export function autoDefenseAnswer(session: EngineSession, setup: GameSetup, kit: GameKit, seq: number): DecisionAnswer {
  return coachAnswer(session, setup, kit, seq);
}

/**
 * The average coach's answer to the session's pending request: one Auto owns, or any after the opening
 * toss in a `stretch`. It depends only on the game, its seed and the seq. Throws when the request isn't
 * the coach's to answer or nothing can be chosen.
 */
export function coachAnswer(session: Pick<EngineSession, "run" | "request" | "pending">, setup: GameSetup, kit: GameKit, seq: number, stretch = false): DecisionAnswer {
  const req = session.request;
  if (req === null || session.run === null || req.state === null || req.seq !== seq || !(stretch || autoOwns(req))) throw new RangeError(`request ${seq} is not the coach's to answer`);
  const { coach } = setup[req.team];
  const rules = kit.data.engine.rules;
  const state: GameState = { ...session.run.state, ...req.state };
  // His kick's and try's timeouts come from the tables for that dead ball.
  const specialTimeout = (role: "kickKicker" | "tryOffense", rng: Rng): boolean => offers(req, "timeout") && coach.specialTimeout(role, state.timeouts[req.team], state.timeoutsThisDeadBall[req.team], rng, kickView(state, rules));
  switch (req.kind) {
    case "offenseCall": {
      // The coach's own tempo is Normal; a Hurry up or Run the clock left from the player's calls ends first.
      if (req.tempo !== "normal") return { seq, path: pathTo(req, "normal") };
      const rng = autoStream(setup.seed, seq);
      if (offers(req, "timeout") && !timeoutAsked(session) && coach.timeout(coachView(state, rules, session.run.lastSnap), "offense", rng)) return { seq, path: ["timeout"] };
      return { seq, path: callPath(req, coach.offenseCall(toSituation(state, rules), rng, { clockRunning: state.clockRunning })) };
    }
    case "try": {
      const rng = autoStream(setup.seed, seq);
      if (specialTimeout("tryOffense", rng)) return { seq, path: ["timeout"] };
      return { seq, path: callPath(req, coach.offenseCall(toSituation(state, rules), rng)) };
    }
    case "kickoff": {
      const rng = autoStream(setup.seed, seq);
      if (specialTimeout("kickKicker", rng)) return { seq, path: ["timeout"] };
      return { seq, path: [offers(req, "onsideKick") && coach.onside(kickView(state, rules), rng) ? "onsideKick" : "kickoff"] };
    }
    case "runoff":
      return { seq, path: [offers(req, "timeout") && coach.runoffTimeout(coachView(state, rules, session.run.lastSnap)) ? "timeout" : "runoff"] };
    case "overtimeToss":
      return { seq, path: ["receive"] };
    case "defenseCall": {
      const rng = autoStream(setup.seed, seq);
      // Asked before the run-off, the coach may call a timeout first (docs/specs/m2-defensive-timeouts.md).
      const early = asksDefenseEarly(state, rules, req.team) && !req.events.some((e) => e.t === "runoff");
      if (early && coach.timeout(coachView(state, rules, session.run.lastSnap), "defense", rng)) return { seq, path: ["timeout"] };
      return { seq, path: pathTo(req, coach.defenseCall(toSituation(state, rules), rng)) };
    }
    case "continue":
      return { seq, path: ["continue"] };
    case "penalty": {
      const outcomes = req.outcomes.map((o) => ({ option: penaltyOption(o.option), after: o.after }));
      const picked = coach.penalty(outcomes, req.team);
      const at = outcomes.findIndex((o) => o.option === picked);
      return { seq, path: [(req.outcomes[at] as (typeof req.outcomes)[number]).option] };
    }
    case "challenge": {
      const cc = (req.play.detail as { readonly closeCall?: { readonly alternative?: typeof req.play } } | undefined)?.closeCall;
      if (cc?.alternative === undefined) throw new RangeError("the challenge shows no alternative ruling");
      const value = (play: typeof req.play): number => stateValue(applyPlay(state, rules, play), req.team, kit.data.tables, kit.data.config.dimensions);
      const flag = coach.challenge?.({
        kind: req.closeCall.kind,
        question: req.closeCall.question,
        reversalRate: (kit.data.engine.closeCalls.kinds[req.closeCall.kind]?.reversalPer10000 ?? 0) / 10_000,
        valueSwing: value(cc.alternative) - value(req.play),
        timeoutsLeft: req.timeoutsLeft,
        challengesLeft: req.challengesLeft,
      });
      return { seq, path: [flag === true ? "throwFlag" : "letStand"] };
    }
    default:
      throw new RangeError(`the coach has no answer to a ${req.kind} request`);
  }
}

/** What a resumed step carries: the latest ended drive when it is the other team's, so a reload keeps the drive summary. */
export function resumedDrive(closed: readonly Drive[], human: Team): Drive | null {
  return endedDrive(closed, Math.max(0, closed.length - 1), human);
}

interface Game {
  readonly setup: GameSetup;
  readonly matchup: Matchup;
  readonly human: Team;
  session: EngineSession;
  /** Events already sent to the UI. */
  reported: number;
  /** How many of the box score's drives had ended at the last step (closedDrives). */
  closed: number;
  /** A resumed save's replay hint, handed back with the resumed step (the UI keeps it from there). */
  replay?: SaveReplay;
}

export class Session {
  private game: Game | null = null;

  constructor(
    private readonly p: Prepared,
    private readonly send: (m: FromWorker) => void,
  ) {}

  private matchupFor(leagueSeed: number, seed: number, gameType: GameType): Matchup {
    const setup = matchupOf(this.p, leagueSeed, seed, gameType);
    const teams = this.p.league(leagueSeed);
    return { leagueSeed, seed, gameType, home: summary(teams, leagueSeed, setup.home.name, this.p), away: summary(teams, leagueSeed, setup.away.name, this.p) };
  }

  private save(g: Game): SaveData {
    return { schemaVersion: SAVE_SCHEMA_VERSION, dataHash: this.p.dataHash, codeHash: this.p.codeHash, standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS, coachStyles: this.p.coachStyles, leagueSeed: g.matchup.leagueSeed, seed: g.matchup.seed, human: g.human, gameType: g.matchup.gameType, log: g.session.inputs };
  }

  private step(g: Game, resumed: boolean, stretch = false): void {
    const run = g.session.run;
    const events = run === null ? [] : resumed ? run.events : run.events.slice(g.reported);
    g.reported = run?.events.length ?? 0;
    // The engine's request against its own schema before it crosses to the UI.
    const req = g.session.request;
    if (req !== null) {
      const r = decisionRequestSchema.safeParse(req);
      if (!r.success) throw new Error(`the engine sent a request its schema rejects: ${r.error.message}`);
    }
    const closed = closedDrives(g.session, g.setup, this.p.kit, this.p.data.engine.rules);
    const ended = resumed ? resumedDrive(closed, g.human) : endedDrive(closed, g.closed, g.human, stretch);
    g.closed = closed.length;
    const save = resumed && g.replay !== undefined ? { ...this.save(g), replay: g.replay } : this.save(g);
    this.send({ t: "step", matchup: g.matchup, human: g.human, events, request: g.session.request, state: run?.state ?? null, save, resumed, drive: this.openDrive(g), endedDrive: ended });
    // M3: once the game is final (and again when a final game is resumed), its win probability series.
    if (run?.state.phase === "final") this.send({ t: "winProbability", seed: g.matchup.seed, reply: checkedReply(() => this.winProbability(g)) });
  }

  /** The quick game's series, computed from its record (docs/specs/m3-win-probability.md). Never stored (spec OQ6). */
  private winProbability(g: Game): WinProbabilityReply {
    if (this.p.wp === null) return { unavailable: "noModel" };
    const record = sessionRecord(g.session, g.setup, this.p.kit);
    const team = (t: TeamSummary): { readonly name: string; readonly nickname: string } => ({ name: t.name, nickname: t.nickname });
    const describe = describerFor(this.p.data)({ setup: g.setup, teams: { home: team(g.matchup.home), away: team(g.matchup.away) }, userSide: g.human });
    const r = winProbabilitySeries(record, this.p.wp, { neutralSite: false, describe });
    return r.ok ? r.series : { unavailable: "noSeries" };
  }

  /** The drive in progress (openDrive). */
  private openDrive(g: Game): OpenDrive | null {
    return openDrive(g.session, g.setup, this.p.kit, this.p.data.engine.rules);
  }

  /** Takes one answer: the log, the next request and the save move together, or nothing does. */
  private answer(g: Game, answer: DecisionAnswer, stretch = false): void {
    const r = answerSession(g.session, g.setup, this.p.kit, answer);
    if (!r.ok) return this.send({ t: "answerError", code: r.error.code, message: r.error.message });
    g.session = r.session;
    this.step(g, false, stretch);
  }

  private begin(leagueSeed: number, seed: number, human: Team, gameType: GameType, log: readonly DecisionAnswer[] | null): Game {
    const setup = matchupOf(this.p, leagueSeed, seed, gameType);
    const session = log === null ? startSession(setup, this.p.kit, human) : replaySession(setup, this.p.kit, human, log);
    return { setup, matchup: this.matchupFor(leagueSeed, seed, gameType), human, session, reported: 0, closed: 0 };
  }

  /**
   * What a save holds, for the main menu (booth spec Decision 11): checkSave, then a throwaway game
   * replayed from its log (begin), never this.game. The score, period and clock are the ones the
   * score bug shows on resuming it (the request's state over the committed state); before the
   * opening toss is settled, `started: false` and 0 to 0 (the bug says "Coin toss"). Null when the
   * save is older or damaged or the log doesn't replay.
   */
  private peek(v: unknown): SavePeek | null {
    const checked = checkSave(v, this.p.dataHash, this.p.codeHash, this.p.coachStyles);
    if (!checked.ok) return null;
    const s = checked.save;
    let g: Game;
    try {
      g = this.begin(s.leagueSeed, s.seed, s.human, s.gameType, s.log);
    } catch {
      return null;
    }
    const rules = this.p.data.engine.rules.game;
    const run = g.session.run;
    const st = run === null ? null : { ...run.state, ...(g.session.request?.state ?? {}) };
    const team = (t: TeamSummary): SavePeek["away"] => ({ index: t.index, nickname: t.nickname });
    return {
      away: team(g.matchup.away),
      home: team(g.matchup.home),
      human: s.human,
      score: { away: st?.score.away ?? 0, home: st?.score.home ?? 0 },
      period: st?.period ?? 1,
      clock: st?.clock ?? rules.periodSeconds,
      final: st?.phase === "final",
      started: st !== null,
      regulation: rules.regulationPeriods,
    };
  }

  private simError(e: unknown): void {
    const known = e instanceof GameRuleError || e instanceof GameLoopError || e instanceof EngineError;
    const err = e as Error;
    this.send({
      t: "simError",
      error: { name: known ? err.name : "Error", message: err.message ?? String(e), seed: this.game?.matchup.seed ?? null, playCount: this.game?.session.run?.state.playCount ?? null },
    });
  }

  handle(m: ToWorker): void {
    try {
      switch (m.t) {
        case "init":
          return;
        case "matchup":
          this.send({ t: "matchup", matchup: this.matchupFor(m.leagueSeed, m.seed, "regularSeason") });
          return;
        case "rematch": {
          const was = this.matchupFor(m.leagueSeed, m.seed, "regularSeason");
          for (let seed = m.seed + 1; seed < m.seed + 1_000_000; seed++) {
            const next = matchupOf(this.p, m.leagueSeed, seed);
            if (next.home.name === was.home.name && next.away.name === was.away.name) {
              this.send({ t: "matchup", matchup: this.matchupFor(m.leagueSeed, seed, "regularSeason") });
              return;
            }
          }
          this.send({ t: "matchup", matchup: was });
          return;
        }
        case "newGame":
          this.game = this.begin(m.leagueSeed, m.seed, m.human, "regularSeason", null);
          this.step(this.game, false);
          return;
        case "resume": {
          const checked = checkSave(m.save, this.p.dataHash, this.p.codeHash, this.p.coachStyles);
          if (!checked.ok) return this.send({ t: "saveError", reason: checked.reason });
          const s = checked.save;
          let g: Game;
          try {
            g = this.begin(s.leagueSeed, s.seed, s.human, s.gameType, s.log);
          } catch {
            // Any failure to replay the log (a rejected answer, an engine error on the way) means
            // this save can't be resumed: damaged, never a sim error the UI would retry forever.
            return this.send({ t: "saveError", reason: "damaged" });
          }
          if (s.replay !== undefined) g.replay = s.replay;
          this.game = g;
          this.step(g, true);
          return;
        }
        case "peekSave":
          this.send({ t: "savePeek", peek: this.peek(m.save) });
          return;
        case "answer": {
          const g = this.game;
          if (g === null) return this.send({ t: "answerError", code: "noRequest", message: "no game" });
          return this.answer(g, m.answer);
        }
        case "autoAnswer": {
          const g = this.game;
          if (g === null) return this.send({ t: "answerError", code: "noRequest", message: "no game" });
          let auto: DecisionAnswer;
          try {
            auto = coachAnswer(g.session, g.setup, this.p.kit, m.seq, m.stretch);
          } catch (e) {
            return this.send({ t: "answerError", code: "autoFailed", message: (e as Error).message });
          }
          return this.answer(g, auto, m.stretch);
        }
        case "recommend": {
          const g = this.game;
          this.send({ t: "recommendation", seq: m.seq, recommendation: adviceFor(this.p.recommend, g === null ? null : { session: g.session, setup: g.setup, kit: this.p.kit, standouts: PLAY_STANDOUTS, coachStyles: this.p.coachStyles }, m.seq) });
          return;
        }
        case "box": {
          const g = this.game;
          if (g === null || g.session.run === null) return;
          const record = sessionRecord(g.session, g.setup, this.p.kit);
          const rules = this.p.data.engine.rules;
          this.send({ t: "box", box: boxScore(record, rules), players: playerBoxScore(record, rules), ...(m.tag === undefined ? {} : { tag: m.tag }) });
          return;
        }
        case "ranks": {
          const ranks = this.p.ranks(m.leagueSeed)[m.playerId];
          if (ranks !== undefined) this.send({ t: "ranks", playerId: m.playerId, ranks });
          return;
        }
      }
    } catch (e) {
      this.simError(e);
    }
  }
}

export type { TeamPool };

/** A team's three-letter code (phone layout spec, Decision 14), from data/teams/codes.json by nickname. */
function codeOf(nm: { readonly nickname: string } | undefined, codes: TeamCodes): { readonly code?: string } {
  const c = nm === undefined ? undefined : codes[nm.nickname];
  return c === undefined ? {} : { code: c };
}

/**
 * A win probability reply as it may leave the worker: built by `make`, then checked in full against
 * the shared schema. A throw or a reply the schema rejects becomes `{ unavailable: "noSeries" }`, so a
 * failure here never fails a game or a franchise request (spec WP18). Worker-only (it reads zod).
 */
export function checkedReply(make: () => WinProbabilityReply): WinProbabilityReply {
  let reply: WinProbabilityReply;
  try {
    reply = make();
  } catch (e) {
    console.warn("wp series build failed", e);
    return { unavailable: "noSeries" };
  }
  const r = winProbabilityReplySchema.safeParse(reply);
  if (r.success) return reply;
  console.warn("wp series failed its schema", r.error.issues[0]);
  return { unavailable: "noSeries" };
}
