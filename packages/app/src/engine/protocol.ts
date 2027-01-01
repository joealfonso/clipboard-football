// Messages between the UI thread and the sim worker. Everything is plain JSON (structured clone).
// Requests are the engine's DecisionRequest; the engine guarantees none carries the opponent's
// call for the coming snap, except a kick, kneel or spike it visibly lines up for (spec F5, E6).

import type {
  AutoPickPreview,
  Bracket,
  Catalog,
  DraftPickEntry,
  DraftThemeId,
  DraftView,
  FranchiseConference,
  FranchiseError,
  FranchiseLoadWarning,
  FranchisePhase,
  FranchiseState,
  FranchiseTeam,
  FreeAgent,
  MoveAnswer,
  MovePreview,
  MoveRecord,
  MoveRequest,
  OfficeSettings,
  LeagueLeaders,
  GameData,
  HurtPlayer,
  InjuryNotice,
  OpinionTradePreview,
  PlayoffGame,
  Position,
  ReasonsConfig,
  Recommendation,
  RosterUnit,
  ScheduledGame,
  SeasonResult,
  Staff,
  Standings,
  TeamId,
  TeamPool,
  TeamSeasonStats,
  TeamSummary as FranchiseTeamSummary,
  TradeAnswer,
  TradeOffer,
  TradePreview,
  TradeRecord,
  TrainingView,
  UserGameOnLoad,
  WinProbabilityReply,
} from "@clipboard-football/shared";
import type { BoxScore, Drive, GameType } from "@clipboard-football/sim";
import type { SaveData } from "./session";
import type { DecisionAnswer, DecisionRequest, GameEvent, GameState, PlayerBoxScore, RatingRank, Team } from "./types";

export interface TeamSummary {
  readonly index: number;
  readonly name: string;
  readonly place: string;
  readonly nickname: string;
  /**
   * The phone score bug's team code (data/teams/codes.json, phone layout spec Decision 14). Every
   * team the worker builds has one; optional so test matchups made by hand still type-check.
   */
  readonly code?: string;
  /** Players carry their jersey `number` (player schema version 2). */
  readonly pool: TeamPool;
  /** Both coordinators: name, ratings and style (M3 recommendations). Absent when data/coach or data/recommend did not load. */
  readonly staff?: Staff;
}

/** What the UI needs from the data files: labels and rule values for text, and the UI templates. */
export interface UiData {
  readonly catalog: Catalog;
  /** why.json labels: formations, packages, penalties, classes. */
  readonly labels: Readonly<Record<string, string>>;
  readonly rules: Pick<GameData["engine"]["rules"], "game" | "timeouts" | "field" | "scoring" | "penalties">;
  /** personnel.json: the defense package each preset lines up in, for the field diagram. */
  readonly presetPackage: Readonly<Record<string, string>>;
  readonly uiTemplates: unknown;
  readonly uiMotion: unknown;
  /** personnel.json slot counts, for the card personnel lines and the card art. */
  readonly personnel: { readonly offense: Readonly<Record<string, Readonly<Partial<Record<string, number>>>>>; readonly packages: Readonly<Record<string, Readonly<Partial<Record<string, number>>>>> };
  readonly dataHash: string;
  /** data/teams/colors.json by nickname: each team's color slot (tokens.ts slotOf). Absent: every team takes its league index mod 8. */
  readonly teamColors?: Readonly<Record<string, number>>;
  /** data/teams/codes.json by nickname: the franchise screens' team codes on a phone (phone layout spec, R18). */
  readonly teamCodes?: Readonly<Record<string, string>>;
  /** data/recommend/reasons.json: the words the app writes the coordinators' reasons with (ui/advice.ts). Absent when the advice files did not load; then there are no picks. */
  readonly reasons?: ReasonsConfig;
  /** data/teams/places.json by nickname: each team's display location (real US city; tokens.ts placeOf). Absent: every team keeps its names.json place. */
  readonly teamPlaces?: Readonly<Record<string, string>>;
}

export interface Matchup {
  readonly leagueSeed: number;
  readonly seed: number;
  readonly gameType: GameType;
  readonly home: TeamSummary;
  readonly away: TeamSummary;
}

/** A drive in progress: its first snap's spot (yards from the team's own goal line) and its plays so far. */
/** Which game, and how many of its events the UI had, when it asked for a box score. */
export interface BoxTag {
  readonly seed: number;
  readonly events: number;
}

export interface OpenDrive {
  readonly team: Team;
  readonly start: number;
  readonly plays: number;
}

/**
 * What the main menu's Continue note and field need from a save (docs/specs/m2-main-menu-booth.md,
 * Decision 11): the two teams, the human's side, and the score, period and clock that resuming it
 * shows, read by replaying its log in a throwaway game. A protocol answer, not part of the save.
 */
export interface SavePeek {
  readonly away: { readonly index: number; readonly nickname: string };
  readonly home: { readonly index: number; readonly nickname: string };
  readonly human: Team;
  readonly score: { readonly away: number; readonly home: number };
  readonly period: number;
  /** Seconds left in the period. */
  readonly clock: number;
  readonly final: boolean;
  /**
   * False before the opening toss is settled: the bug shows "Coin toss" there, 0 to 0, and so does
   * the note. The worker always sends it; absent reads as started.
   */
  readonly started?: boolean;
  /** Regulation periods (rules.game), for periodText. */
  readonly regulation: number;
}

export type ToWorker =
  | { readonly t: "init" }
  | { readonly t: "matchup"; readonly leagueSeed: number; readonly seed: number }
  /** The next seed after `seed` that pairs the same home and away teams. */
  | { readonly t: "rematch"; readonly leagueSeed: number; readonly seed: number }
  | { readonly t: "newGame"; readonly leagueSeed: number; readonly seed: number; readonly human: Team }
  | { readonly t: "resume"; readonly save: unknown }
  /** Read only: what a save holds, for the main menu (answered with savePeek; the worker's game is untouched). */
  | { readonly t: "peekSave"; readonly save: unknown }
  | { readonly t: "answer"; readonly answer: DecisionAnswer }
  /**
   * The coach answers for the player: the worker chooses the answer to request `seq`, then takes it as
   * `answer`. Only the requests Defense on Auto owns (docs/specs/m2-auto-defense.md), unless `stretch`:
   * then any request, for a stretch he handed over (docs/specs/m3-sim-through-and-speed.md).
   */
  | { readonly t: "autoAnswer"; readonly seq: number; readonly stretch?: boolean }
  /**
   * M3 recommendations: the coordinator's advice on pending request `seq`, of the game whose step the
   * worker sent last (quick play's `step` or a franchise's `userGame`). Read only: the game, its
   * generator and its save are untouched. Always answered with one `recommendation`.
   */
  | { readonly t: "recommend"; readonly seq: number }
  /** `tag`: the game and event count the UI asks at; the reply echoes it (code review R1), so a request the worker can't answer yet strands nothing. */
  /**
   * `franchise`: the franchise user game's box score (F13), the one in progress or the one just
   * finished, from the FranchiseSession; absent: quick play's game.
   */
  | { readonly t: "box"; readonly tag?: BoxTag; readonly franchise?: boolean }
  | { readonly t: "ranks"; readonly playerId: string; readonly leagueSeed: number }
  /** Franchise mode (M4 milestone H): one request, answered with one `franchise` reply. */
  /**
   * `id`: the UI's number for this request, echoed on its reply (or on the sim error that replaces
   * it), so each reply is matched to its request and nothing else. Absent: the reply carries none.
   */
  | { readonly t: "franchise"; readonly id?: number; readonly req: FranchiseRequest };

// ---------------------------------------------------------------- Franchise mode (M4 milestone H)

/**
 * Franchise requests map one to one onto the sim's franchise functions (docs/specs/m4-franchise-core.md,
 * State, save and worker API). The worker holds one franchise at a time; `create` or `load` opens it.
 * No request takes a game kit: the worker builds it from the franchise's stored settings (E6).
 */
export type FranchiseRequest =
  /** The league's teams for a seed, before a franchise exists (leagueTeams). */
  | { readonly op: "teams"; readonly seed: number }
  | { readonly op: "create"; readonly seed: number; readonly userTeam: TeamId; readonly draftSlot: number | "random"; readonly standouts: boolean; readonly closeCalls: boolean; readonly office?: Partial<OfficeSettings> }
  /** A stored save, checked in full by the worker (franchiseSaveSchema, then restoreFranchise). */
  | { readonly op: "load"; readonly save: unknown }
  /** Read only: whether a save would load here, and where it stands (SaveFacts). With or without a franchise open; changes nothing. */
  | { readonly op: "checkSave"; readonly save: unknown }
  /** The franchise as it stands, to store. */
  | { readonly op: "save" }
  | { readonly op: "draftView" }
  | { readonly op: "pick"; readonly playerId: string }
  | { readonly op: "autoPick" }
  | { readonly op: "setAutoDraft"; readonly on: boolean }
  | { readonly op: "setTarget"; readonly playerId: string; readonly on: boolean }
  | { readonly op: "setDraftThemes"; readonly themes: readonly DraftThemeId[] }
  | { readonly op: "autoPickPreview" }
  | { readonly op: "runDraft"; readonly through?: "end" | "nextUserPick"; readonly maxPicks?: number }
  | { readonly op: "teamSummary"; readonly teamId: TeamId }
  | { readonly op: "leagueSummaries" }
  | { readonly op: "seasonView" }
  | { readonly op: "standings" }
  | { readonly op: "bracket" }
  /** Starts the user's game in the open week or round, or resumes the one in progress. */
  | { readonly op: "startUserGame" }
  | { readonly op: "answerUserGame"; readonly answer: DecisionAnswer }
  /** `autoAnswer` for the user's franchise game. */
  | { readonly op: "autoAnswerUserGame"; readonly seq: number; readonly stretch?: boolean }
  /** Drops the user's game in progress; it can be started again or simmed. */
  | { readonly op: "abandonUserGame" }
  /**
   * One game of the open week or round. The user's game in progress goes on from its last saved answer, with
   * the coach's answers (docs/specs/m3-sim-through-and-speed.md, Franchise); if it can't (`failed`), it stays there.
   */
  | { readonly op: "simGame"; readonly gameId: string }
  /** The open week's games (the open round's in the playoffs), the user's too with includeUser. */
  | { readonly op: "simWeek"; readonly includeUser: boolean }
  /** Every game before `week`, the user's included. In the playoffs a round's week is the schedule's weeks plus the round. */
  | { readonly op: "simTo"; readonly week: number }
  | { readonly op: "evaluateTrade"; readonly offer: TradeOffer }
  | { readonly op: "proposeTrade"; readonly offer: TradeOffer }
  /** M6 A: the players on no roster, and the user's signings and cuts. A franchise without roster moves answers `movesOff`. */
  | { readonly op: "freeAgents" }
  | { readonly op: "evaluateMove"; readonly move: MoveRequest }
  | { readonly op: "makeMove"; readonly move: MoveRequest }
  /**
   * W3 (docs/specs/m4-franchise-screens.md): the overall picks a round 1 slot holds, one per round
   * (the sim's picksForSlot), for the new franchise screen's preview. Works with or without a franchise.
   */
  | { readonly op: "slotPicks"; readonly slot: number }
  /** W4: a read-only look at the user's game in progress, for the hub's Resume note. Changes nothing. */
  | { readonly op: "peekUserGame" }
  /**
   * M3 (docs/specs/m3-win-probability.md): a final game's stored win probability series, read only.
   * Answered with `winProbability`. Never re-sims and never computes a series from a seed; changes nothing.
   */
  | { readonly op: "gameWinProbability"; readonly gameId: string }
  /** Season stats (docs/specs/m4-season-stats.md, S2): the twelve leader lists, and a team's season lines. Both read only. */
  | { readonly op: "leaders" }
  | { readonly op: "teamStats"; readonly teamId: TeamId }
  /** M5 training (docs/specs/m5-your-guy-systems.md): everything the training screens read. Changes nothing. All three are answered with `training`. */
  | { readonly op: "trainingView" }
  /** Names the user's project (null: none). The first one in an old save turns training on for every team. */
  | { readonly op: "setProject"; readonly playerId: string | null }
  /** The project's drill for the open week; a second one before the week's first game replaces it. */
  | { readonly op: "trainProject"; readonly rating: string }
  /** M5 rosters (docs/specs/m5-rosters-design.md): swaps the user's player with the man above him at his position. Both are answered with `depth`. */
  | { readonly op: "moveUpDepth"; readonly position: Position; readonly playerId: string }
  /** Puts one of the user's positions back to best overall first. */
  | { readonly op: "automaticDepth"; readonly position: Position };

export type FranchiseOp = FranchiseRequest["op"];

/**
 * M5 rosters: what the roster screens read about a team beyond its summary (engine/rosterFacts.ts).
 * Each part is there only when the franchise has its switch on.
 */
export interface RosterFacts {
  /** The franchise has a depth chart: Depth reads 1st, 2nd, 3rd. */
  readonly depth: boolean;
  /** The user's own team once the draft is over: the positions in his order, and why the order can't change now (null: it can). */
  readonly order?: { readonly byUser: readonly Position[]; readonly closed: "gameInProgress" | "seasonOver" | null };
  /** Each player's stamina, by id. */
  readonly stamina?: Readonly<Record<string, number>>;
  /** Each player's expected share of his side's snaps this week, by id: 0 when he is out, null for kickers and punters. */
  readonly snaps?: Readonly<Record<string, number | null>>;
  /** Who is out or has to play hurt in the team's next game, in depth order. */
  readonly hurt: readonly HurtPlayer[];
}

export type HurtName = HurtPlayer & { readonly name: string };

/** What the user's latest final game did to his roster, for week results: `hurt` longest absence first, `back` the men who missed it and can play the next one. */
export interface GameHealth {
  readonly gameId: string;
  readonly hurt: readonly HurtName[];
  readonly back: readonly { readonly playerId: string; readonly name: string; readonly position: Position }[];
}

/** The user's team as the hub, week results and his guy's screens read it. */
export interface TeamHealth {
  readonly roster: RosterFacts;
  /** How many of the men who are out would start. */
  readonly startersOut: number;
  /** He has a guy, and injuries leave him alone. */
  readonly guySafe: boolean;
  readonly game: GameHealth | null;
}

/** The season as the hub reads it: stored facts and the derived open week, round and user game. */
export interface SeasonView {
  readonly phase: FranchisePhase;
  readonly seasonIndex: number;
  readonly weeks: number;
  readonly openWeek: number | null;
  readonly openRound: number | null;
  readonly schedule: readonly ScheduledGame[];
  readonly results: readonly SeasonResult[];
  readonly playoffGames: readonly PlayoffGame[];
  readonly playoffResults: readonly SeasonResult[];
  /** The user's game in the open week or round, or null (a bye, the draft, out of the playoffs). */
  readonly userGame: { readonly gameId: string; readonly side: Team; readonly gameType: GameType } | null;
  /** The game the user has started and not finished. */
  readonly inProgress: string | null;
  /** Why trading is closed now, or null when it is open. */
  readonly tradeClosed: Extract<TradeAnswer, { readonly code: "windowClosed" | "gameInProgress" }> | null;
  /** W1: trade-ai.json tradeDeadline.afterWeek: trading closes for good once a game after this week is final. */
  readonly afterWeek: number;
  /** M5: the user's team's health and snaps. Absent with every roster switch off. */
  readonly health?: TeamHealth;
}

/** W2: the league's static facts, on every `teams` reply, with or without a franchise open. */
export interface LeagueFacts {
  /** roster.json rosterSize: the draft's rounds (equal to DraftView.rounds once a franchise exists). */
  readonly rounds: number;
  /** league.json conferences in league order; FranchiseTeam.conference is an id here. */
  readonly conferences: readonly FranchiseConference[];
  /** roster.json units: the positions each unit average is taken over. */
  readonly units: Readonly<Record<RosterUnit, readonly Position[]>>;
  /** trade-ai.json maxPerSide: the most players on each side of an offer. */
  readonly maxPerSide: number;
  /** M6 A: present when the open franchise has roster moves on (signings, cuts, uneven trades). */
  readonly movesOn?: true;
}

/**
 * W4: the user's game in progress as resuming it would show it, read by replaying its stored log in a
 * throwaway session (as quick play's SavePeek). A protocol answer, not part of the save.
 */
export interface FranchiseGamePeek {
  readonly gameId: string;
  readonly home: TeamId;
  readonly away: TeamId;
  /** The user's side. */
  readonly human: Team;
  readonly score: { readonly away: number; readonly home: number };
  readonly period: number;
  /** Seconds left in the period. */
  readonly clock: number;
  /** False before the opening toss is settled ("Coin toss", 0 to 0). */
  readonly started: boolean;
  /** Regulation periods, for periodText. */
  readonly regulation: number;
}

/**
 * Where a save stands (docs/specs/m4-save-backup-systems.md), for the backup and load screens: the
 * franchise as loading it here would leave it. A protocol answer, not part of the save.
 */
export interface SaveFacts {
  readonly seed: number;
  readonly team: { readonly id: TeamId; readonly place: string; readonly nickname: string };
  readonly seasonIndex: number;
  readonly phase: FranchisePhase;
  /** The open week, or null outside the regular season. */
  readonly openWeek: number | null;
  /** The open playoff round, or null outside the playoffs. */
  readonly openRound: number | null;
  /** The open round's name, as the bracket (and so the hub) gives it, or null outside the playoffs. */
  readonly openRoundName: string | null;
  readonly picksMade: number;
  /** The next overall pick, or null once the draft is over. */
  readonly nextPick: number | null;
  /** The league's final games this season, playoffs included. */
  readonly gamesFinal: number;
  /** Of those, the ones in the open week or round. */
  readonly gamesFinalInOpen: number;
  /** The user's team in the standings (regular season). */
  readonly record: { readonly wins: number; readonly losses: number; readonly ties: number };
  readonly warnings: readonly FranchiseLoadWarning[];
  /** The user's game in progress after loading. `restarts`: from kickoff (another build's, or a log that doesn't replay). `plays`: the plays called so far. */
  readonly game: { readonly status: "none" } | { readonly status: "restarts" } | { readonly status: "kept"; readonly plays: number; readonly peek: FranchiseGamePeek };
}

export type FranchiseReply =
  /** After checkSave: the facts, or why this build can't load the save. */
  | { readonly op: "saveChecked"; readonly ok: true; readonly facts: SaveFacts }
  | { readonly op: "saveChecked"; readonly ok: false; readonly message: string }
  | { readonly op: "teams"; readonly seed: number; readonly teams: readonly FranchiseTeam[]; readonly league: LeagueFacts }
  /** W3: `picks` is picksForSlot(slot, teams, rounds), round 1 first. */
  | { readonly op: "slotPicks"; readonly slot: number; readonly picks: readonly number[] }
  /** W4: null with no game in progress, or when its log does not replay under this build. */
  | { readonly op: "userGamePeek"; readonly peek: FranchiseGamePeek | null }
  /**
   * M3: the answer to gameWinProbability: the series, or `{ unavailable }` with why (notStored: a game
   * final before this feature; unknownGame; notPlayed). `gameId` echoes the request's.
   */
  | { readonly op: "winProbability"; readonly gameId: string; readonly reply: WinProbabilityReply }
  /**
   * After create or load. `userGame` says what loading did with a game in progress (H4). `warnings`:
   * the rule-dependent checks a save written under another build no longer meets (empty after create).
   */
  | { readonly op: "opened"; readonly seed: number; readonly userTeam: TeamId; readonly phase: FranchisePhase; readonly userGame: UserGameOnLoad; readonly warnings: readonly FranchiseLoadWarning[] }
  | { readonly op: "loadError"; readonly reason: "unknownVersion" | "damaged"; readonly message: string; readonly error?: FranchiseError }
  | { readonly op: "saved"; readonly save: FranchiseState }
  /** The draft after a draft request, and the picks it made (none for targets or the auto-draft switch). */
  | { readonly op: "draft"; readonly view: DraftView; readonly picks: readonly DraftPickEntry[] }
  | { readonly op: "autoPickPreview"; readonly preview: AutoPickPreview | null }
  /** `roster`: M5's facts about the team, when the franchise has any (RosterFacts). */
  | { readonly op: "teamSummary"; readonly summary: FranchiseTeamSummary; readonly roster?: RosterFacts }
  /** M5: the user's team after moveUpDepth or automaticDepth. */
  | { readonly op: "depth"; readonly summary: FranchiseTeamSummary; readonly roster: RosterFacts }
  | { readonly op: "leagueSummaries"; readonly summaries: readonly FranchiseTeamSummary[] }
  | { readonly op: "season"; readonly view: SeasonView }
  | { readonly op: "standings"; readonly standings: Standings }
  | { readonly op: "bracket"; readonly bracket: Bracket }
  /**
   * The user's game, step by step, as `step` is for quick play. `result` is set when the game ended
   * and was handed in. `restarted`: a log that could not be replayed under this build was dropped.
   */
  | {
      readonly op: "userGame";
      readonly gameId: string;
      readonly gameType: GameType;
      readonly human: Team;
      readonly home: string;
      readonly away: string;
      readonly events: readonly GameEvent[];
      readonly request: DecisionRequest | null;
      readonly state: GameState | null;
      readonly resumed: boolean;
      readonly restarted: boolean;
      readonly result: SeasonResult | null;
      /** F13: the game's seed (the franchise's gameSeed), logged with the game as quick play's is. */
      readonly seed?: number;
      /** F13: the drive in progress, as quick play's `step` carries it (session.ts openDrive). */
      readonly drive?: OpenDrive | null;
      /** The drive this step closed, as quick play's `step` carries it. */
      readonly endedDrive?: Drive | null;
      /** M5: the injuries and returns of the events this step carries (`play` indexes the whole game's events); a resumed step's are the game's so far. Absent with injuries off. */
      readonly injuries?: readonly InjuryNotice[];
      /** M3 (FS-Q2): both teams' coordinators, from the franchise's seed, matching quick play's TeamSummary.staff. Absent when advice data didn't load. */
      readonly staffs?: { readonly home: Staff; readonly away: Staff };
    }
  | { readonly op: "answerError"; readonly code: string; readonly message: string }
  /** After simGame, simWeek or simTo: the games played, and how the run ended. */
  | { readonly op: "sim"; readonly played: readonly SeasonResult[]; readonly stopped: boolean; readonly failed: { readonly gameId: string; readonly message: string } | null; readonly view: SeasonView }
  | { readonly op: "trade"; readonly preview: TradePreview | OpinionTradePreview }
  | ({ readonly op: "leaders" } & LeagueLeaders)
  | ({ readonly op: "teamStats" } & TeamSeasonStats)
  /** M5: the training state after a training request. */
  | { readonly op: "training"; readonly view: TrainingView }
  | { readonly op: "tradeProposed"; readonly answer: TradeAnswer; readonly trade: TradeRecord | null; readonly moves?: readonly MoveRecord[] }
  | { readonly op: "freeAgents"; readonly players: readonly FreeAgent[] }
  | { readonly op: "move"; readonly preview: MovePreview }
  | { readonly op: "moveMade"; readonly answer: MoveAnswer; readonly moves: readonly MoveRecord[] }
  /** A request that was not allowed: the sim's typed error, the state unchanged. `noFranchise` before create or load; `noFranchiseData` when its files failed to load. */
  | { readonly op: "error"; readonly request: FranchiseOp; readonly error: FranchiseError | { readonly code: "noFranchise" } | { readonly code: "noFranchiseData"; readonly file: string; readonly message: string } };

export type SimErrorInfo = { readonly message: string; readonly seed: number | null; readonly playCount: number | null; readonly name: string };

export type FromWorker =
  | { readonly t: "progress"; readonly file: string; readonly done: number; readonly total: number }
  | { readonly t: "ready"; readonly ui: UiData; readonly leagueSeed: number }
  | { readonly t: "dataError"; readonly file: string; readonly message: string }
  | { readonly t: "matchup"; readonly matchup: Matchup }
  | {
      readonly t: "step";
      readonly matchup: Matchup;
      readonly human: Team;
      readonly events: readonly GameEvent[];
      readonly request: DecisionRequest | null;
      /** The committed game state (the start of the current dead ball); null before the opening toss is settled. */
      readonly state: GameState | null;
      readonly save: SaveData;
      /** True for a resumed game: `events` is the whole log so far. */
      readonly resumed: boolean;
      /**
       * The drive in progress, from the box score's own drive count over the event log (DESIGN.md
       * hud.driveTracker): where it started, in the frame of the team with the ball, and its plays.
       * null when no drive is open (before a drive's first snap, kicks, tries, the end of a half).
       */
      readonly drive?: OpenDrive | null;
      /** The other team's box score drive this step closed (the drive summary), or either team's when it answers a `stretch`; else null. A resumed step's: the latest ended drive, when it is theirs. */
      readonly endedDrive?: Drive | null;
    }
  | { readonly t: "answerError"; readonly code: string; readonly message: string }
  | { readonly t: "saveError"; readonly reason: "older" | "damaged" }
  /** The answer to peekSave: null when the save is older or damaged or its log doesn't replay. */
  | { readonly t: "savePeek"; readonly peek: SavePeek | null }
  | { readonly t: "box"; readonly box: BoxScore; readonly players: PlayerBoxScore; readonly tag?: BoxTag }
  | { readonly t: "ranks"; readonly playerId: string; readonly ranks: Readonly<Record<string, RatingRank>> }
  /** `franchiseId`: set when the error answers a franchise request that carried an id (in place of its reply). */
  | { readonly t: "simError"; readonly error: SimErrorInfo; readonly franchiseId?: number }
  /** `id`: the request's, when it carried one. */
  | { readonly t: "franchise"; readonly id?: number; readonly res: FranchiseReply }
  /**
   * M3: quick play's win probability series, sent right after the `step` whose state is final (and
   * again after resuming a final game). `seed` is the game's (Matchup.seed). Computed from the game's
   * record, never stored (spec OQ6). `{ unavailable: "noModel" }` when data/game/wp.json did not load.
   */
  | { readonly t: "winProbability"; readonly seed: number; readonly reply: WinProbabilityReply }
  /**
   * The answer to `recommend`, echoing its `seq`. Null when that isn't the pending request, there is
   * no game, the request has no advice (the opening toss) or the advice could not be made. Never saved.
   */
  | { readonly t: "recommendation"; readonly seq: number; readonly recommendation: Recommendation | null };
