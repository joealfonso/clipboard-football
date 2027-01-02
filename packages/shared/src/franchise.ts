// Types for Franchise mode (M4): the data files under data/franchise, the franchise state and the
// views the screens read. Plain types and one pure helper, no zod, so packages/sim can import them. The zod
// schemas that produce the data types live in franchise-schema.ts. Everything here is designed
// unless a data file cites a source (docs/specs/m4-franchise-core.md).

import type { BaseRating, CurvePoint, Position, StandoutKindId } from "./engine";
import type { DecisionAnswer, DefenseLine, GameData, KickingLine, PassingLine, PlayerLine, PuntingLine, ReceivingLine, RushingLine } from "./game";
import type { StaffConfig } from "./recommend";

export const FRANCHISE_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------- data files (data/franchise)

export interface FranchiseConference {
  readonly id: string;
  readonly name: string;
}

/** data/franchise/league.json (designed): the fictional league's shape and names. */
export interface FranchiseLeagueConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  readonly conferences: readonly FranchiseConference[];
  /** Division names, the same set in every conference. */
  readonly divisions: readonly string[];
  readonly teamsPerDivision: number;
  readonly titleGame: string;
  /** How the teams are named and placed: a seeded shuffle of data/teams/names.json. */
  readonly placement: "seededShuffle";
}

export interface RosterPositionConfig {
  readonly target: number;
  readonly max: number;
}

export const ROSTER_UNITS = ["offense", "defense", "specialTeams"] as const;
export type RosterUnit = (typeof ROSTER_UNITS)[number];

/**
 * data/franchise/roster.json (size cited, rest designed). Position minimums are not stored: they
 * are the engine's slot needs (sim: slotNeeds), so the two cannot drift.
 */
export interface RosterConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  readonly rosterSize: number;
  readonly positions: Readonly<Record<Position, RosterPositionConfig>>;
  /** The positions each unit average is taken over. */
  readonly units: Readonly<Record<RosterUnit, readonly Position[]>>;
}

/** How one rating at one position moves off the engine's curve: round(m + scale x (x - m) + offset), with m the engine's league mean. */
export interface PoolAdjust {
  readonly scale: number;
  readonly offset: number;
}

/**
 * Optional pro-league pool model (data/franchise/pool.json): generates an established pro league
 * where player ratings share correlated talent (Gaussian copula mapped through `curve`), and
 * franchiseKit re-centers engine rating effects and participant tilts on `leagueCenter`.
 */
export interface ProLeagueConfig {
  /** Target deployed starter mean rating (e.g. 80); franchiseKit centers distributions and participant tilts here. */
  readonly leagueCenter: number;
  /** Piecewise-linear percentile curve [0..1] -> rating for overall-weighted ratings before adjust. */
  readonly curve: readonly CurvePoint[];
  /** Piecewise-linear percentile curve [0..1] -> rating for secondary ratings not weighed by overall. */
  readonly secondaryCurve: readonly CurvePoint[];
  /** Latent talent weight for weighted ratings (0..1; pairwise skill correlation is talentCorrelation^2). */
  readonly talentCorrelation: number;
  /** Latent talent weight for secondary ratings (0..1). */
  readonly secondaryCorrelation: number;
  /** Optional target deployed SD of weighted ratings during pool tuning (defaults to quick play's SD). */
  readonly targetRatingSd?: number | undefined;
}

/** data/franchise/pool.json (designed, tuned on simulated leagues). */
export interface PoolConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Pool size per position is ceil(teams x target x (1 + surplus)). */
  readonly surplus: number;
  /** Only ratings the position's overall weights name. Any other rating is the plain curve draw. */
  readonly adjust: Readonly<Record<Position, Readonly<Record<string, PoolAdjust>>>>;
  /** The lowest adjusted rating. */
  readonly floor: number;
  /** Optional established pro-league distribution; absent keeps the M1 curve centered on 65. */
  readonly proLeague?: ProLeagueConfig | undefined;
  /** The franchise's own standout centering, used by franchiseKit in place of data/engine/standouts.json's. */
  readonly standoutCentering: Readonly<Record<StandoutKindId, number>>;
  /** Full names are unique within a pool: a repeat is redrawn up to `maxRedraws` times, then the next free pair is taken. */
  readonly names: { readonly unique: true; readonly maxRedraws: number };
  /** Where adjust and standoutCentering came from (scripts/franchise/tune-pool.ts). Nothing reads it. */
  readonly tuning: {
    readonly date: string;
    readonly command: string;
    readonly firstSeed: number;
    readonly leagues: number;
    readonly passes: number;
    /** The largest gap left over the weighted ratings, in points and as a share of quick play's SD. */
    readonly worstMean: number;
    readonly worstSd: number;
    /** The draft-ai.json and roster.json the drafts ran with: a change to either needs a re-tune. */
    readonly draftAiSha256: string;
    readonly rosterSha256: string;
    readonly note?: string | undefined;
  };
}

/**
 * Pool size at a position: ceil(teams x target x (1 + surplus)), never under teams x minimum.
 * The small epsilon keeps a product that is a whole number in exact arithmetic from rounding up.
 */
export function poolCount(teams: number, target: number, min: number, surplus: number): number {
  return Math.max(teams * min, Math.ceil(teams * target * (1 + surplus) - 1e-9));
}

/** A named way an AI team drafts. */
export interface DraftStyle {
  /** How often a team draws it, against the other styles' weights. */
  readonly weight: number;
  /** Multiplies positionValue, 1 for a position not listed. */
  readonly value?: Readonly<Partial<Record<Position, number>>> | undefined;
  /** Multiplies the need bonus, 1 when absent. */
  readonly need?: number | undefined;
  /** Its teams' evaluation error SD range, in place of the global one when present. */
  readonly evaluation?: { readonly errorSdMin: number; readonly errorSdMax: number } | undefined;
  /** Its own need bonus list at a listed position (same rules as the global list), the global list elsewhere. */
  readonly slotNeed?: Readonly<Partial<Record<Position, readonly number[]>>> | undefined;
}

/** data/franchise/draft-ai.json (designed). */
export interface DraftAiConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Score per point of overall, by position. */
  readonly positionValue: Readonly<Record<Position, number>>;
  /**
   * Optional, by position: what a player's overall is worth, as points (overall, value) from 0 to 99
   * joined by straight lines. A listed position's value is the curve at his overall in place of
   * positionValue x overall; positionValue still scales the misreading.
   */
  readonly valueCurve?: Readonly<Partial<Record<Position, readonly (readonly [number, number])[]>>> | undefined;
  /** The need bonus, in score points, for a pick at a position holding 0, 1, 2 ... players: one per slot up to the target, never rising. 0 from the target on. */
  readonly slotNeed: Readonly<Record<Position, readonly number[]>>;
  /** Each AI team's evaluation error SD, in points of overall, is drawn uniformly from this range. */
  readonly evaluation: { readonly errorSdMin: number; readonly errorSdMax: number };
  readonly styles: Readonly<Record<string, DraftStyle>>;
  /** The profile the user's auto-pick and auto-draft use. */
  readonly autoPick: { readonly style: string; readonly errorSd: number };
}

/**
 * How one team drafts, the same for the whole draft. A pure function of the franchise seed and the
 * team, never stored in the state.
 */
export interface DraftProfile {
  /** The franchise seed and the team's place in league order: what its misreadings are drawn from. */
  readonly seed: number;
  readonly team: number;
  /** A style name from draft-ai.json. */
  readonly style: string;
  /** Its misreading of a player's overall is this times a normal draw, fixed per player. */
  readonly errorSd: number;
}

/**
 * A rotation table row: entry d is the division (an index into league.json `divisions`) that
 * division d plays. Four divisions per conference.
 */
export type DivisionRotation = readonly [number, number, number, number];

/** data/franchise/schedule.json (counts and bye window cited, tables and limits designed). */
export interface ScheduleConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Weeks in the regular season: games per team plus the one bye. */
  readonly weeks: number;
  readonly gamesPerTeam: number;
  /** Byes fall in weeks firstWeek to lastWeek. At most maxPerWeek teams rest in one week (an even number). */
  readonly byes: { readonly firstWeek: number; readonly lastWeek: number; readonly maxPerWeek: number };
  readonly rotations: {
    /** By season index mod 3: the other division of its own conference each division plays (a pairing). */
    readonly conference: readonly DivisionRotation[];
    /** By season index mod 4: the division of the second conference each first-conference division plays. */
    readonly otherConference: readonly DivisionRotation[];
    /** By season index mod 4: the second-conference division whose same-place team each first-conference division meets in the extra game. Never the otherConference one. */
    readonly extra: readonly DivisionRotation[];
  };
  /** By season index mod its length: the conference (an index into league.json `conferences`) that hosts every extra game. */
  readonly extraGameHost: readonly number[];
  /** The seeded week search gives up after this many attempts and returns `noSchedule`. */
  readonly solver: { readonly maxAttempts: number };
}

/** Rule 1 to 5 of the schedule formula: division, conference rotation, other-conference rotation, same place, extra game. */
export type ScheduleKind = "division" | "conferenceRotation" | "otherConferenceRotation" | "samePlace" | "extra";

export interface ScheduledGame {
  /** `<away>@<home>`, unique within a season. */
  readonly id: string;
  /** 1-based. */
  readonly week: number;
  readonly home: TeamId;
  readonly away: TeamId;
  readonly kind: ScheduleKind;
}

/** Last season's place in its division per team, 1 to teamsPerDivision. */
export type PriorRanks = Readonly<Record<TeamId, number>>;

/** Position -> rating -> weight. One home: data/ui/templates.json `overallWeights`, read by the app and the sim. */
export type OverallWeights = Readonly<Record<string, Readonly<Record<string, number>>>>;

/**
 * data/franchise/trade-ai.json (the deadline cited, the rest designed). A player's value to a team is
 * positionWeight x the curve at his overall x the need factor: `need.starter` when he is one of the
 * team's projected starters at his position on the roster he is valued on, `need.bench` when not. With
 * rotation on (M5) it is his expected share of the snaps x the games he can play (sim: franchise/need.ts).
 */
export interface TradeAiConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Players per side at most; both sides send the same number. */
  readonly maxPerSide: number;
  readonly positionWeight: Readonly<Record<Position, number>>;
  /** Points (overall, value) from 0 to 99 joined by straight lines, value never falling and slopes never falling (convex). */
  readonly valueCurve: readonly (readonly [number, number])[];
  readonly need: {
    readonly starter: number;
    readonly bench: number;
    /** The most the mean overall of the AI team's projected starters at one position may fall in a trade it accepts. */
    readonly maxStarterDrop: number;
  };
  /** What the AI team gets must beat what it gives by at least this, in value points. */
  readonly requiredMargin: number;
  /** Used in place of the above in a franchise with rotation on (M5 milestone D). */
  readonly rotation: {
    readonly requiredMargin: number;
    /** Run and pass snaps a side plays in one of our games, measured: turns a snap share into an injury risk per game. */
    readonly snapsPerGame: number;
  };
  /** Trading closes for good when the first game of week afterWeek + 1 is final. */
  readonly tradeDeadline: { readonly afterWeek: number; readonly source: string };
}

/** data/franchise/office.json (designed): the front office's numbers (M6). Read only while a franchise's switches are on. */
export interface OfficeConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** What an empty roster spot is worth to an AI team deciding on an uneven trade: the overall of the man it could sign, by position. */
  readonly replacement: Readonly<Record<Position, number>>;
  /**
   * M6 B, how far a team misreads a player: its draft profile's evaluation error SD times all three.
   * errorScale is the knob for the exploit bot's band; coachLevel and scoutQuality are 1 until M7 and M8 set them.
   */
  readonly opinion: { readonly errorScale: number; readonly coachLevel: number; readonly scoutQuality: number };
  /** M6 B: what a team of each draft style (draft-ai.json, every one and no other) multiplies a position's value by, 1 for a position not listed. */
  readonly styles: Readonly<Record<string, Readonly<Partial<Record<Position, number>>>>>;
  /** M6 B: a team with at least minGames finished and this win percentage or better (a tie is half) values its projected starters by starterFactor more. */
  readonly contender: { readonly minGames: number; readonly winPct: number; readonly starterFactor: number };
  /** M6 B: a refusal names a factor only when the offer would gain at least this many value points without it. */
  readonly reasonMin: number;
}

/** The positions that rotate (M5 milestone B). QB, K and P never do. */
export const ROTATING_POSITIONS = ["RB", "WR", "TE", "OL", "DL", "LB", "CB", "S"] as const satisfies readonly Position[];
export type RotatingPosition = (typeof ROTATING_POSITIONS)[number];

/** data/franchise/snap-shares.json (fitted, 2016-2023; pipeline.roster), the part the sim reads: per position, the share of his side's run and pass snaps by rank. */
export interface SnapSharesConfig {
  readonly schemaVersion: number;
  readonly fitted: true;
  readonly positions: Readonly<Record<RotatingPosition, { readonly ranks: readonly { readonly rank: number; readonly share: number }[] }>>;
}

/** The positions that can get hurt (M5 milestone C). K and P never do. */
export const INJURY_POSITIONS = ["QB", ...ROTATING_POSITIONS] as const satisfies readonly Position[];
export type InjuryPosition = (typeof INJURY_POSITIONS)[number];

/** One position's fitted injury figures. */
export interface InjuryRates {
  readonly injuriesPer1000Snaps: number;
  /** The share of hurt players who play again in the same game. */
  readonly sameGameReturnShare: number;
  /** For the rest, the chance of missing exactly 0, 1, 2, ... later games, and past the last of them (`tail`) the rest of the season. */
  readonly gamesMissed: { readonly exactly: readonly { readonly games: number; readonly probability: number }[]; readonly tail: { readonly atLeastGames: number; readonly probability: number } };
}

/** data/franchise/injury-rates.json (fitted, 2016-2023; pipeline.roster), the part the sim reads, on run and pass snaps. */
export interface InjuryRatesConfig {
  readonly schemaVersion: number;
  readonly fitted: true;
  readonly positions: Readonly<Record<InjuryPosition, InjuryRates>>;
}

/** data/franchise/roster-play.json (designed; the measured parts from simulated tuning leagues): how rotation, stamina, the tired dip and injuries work. */
export interface RosterPlayConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  readonly stamina: {
    /** Stamina is drawn from a normal with this mean and SD, rounded, held to 0 to 99. */
    readonly mean: number;
    readonly sd: number;
    /** A player `center` points of stamina from the center plays this share more or less than his slot (0.15 is 15%). */
    readonly center: number;
    readonly shareEffect: number;
  };
  readonly tired: {
    /** The dip starts at snap `firstSnap + stamina / staminaPerSnap` and takes one rating point per `snapsPerPoint` snaps, at most `maxPoints`. */
    readonly firstSnap: number;
    readonly staminaPerSnap: number;
    readonly snapsPerPoint: number;
    readonly maxPoints: number;
    /** Rating points added to every player at the position, so the league's mean change is 0. */
    readonly offset: Readonly<Record<Position, number>>;
  };
  /**
   * Rating points added to every man at the position, on every team, per rating: what rotation takes
   * off the league's mean on-field rating. Measured on simulated leagues, apart from tired.offset.
   */
  readonly level: Readonly<Record<RotatingPosition, Readonly<Record<string, number>>>>;
  readonly rotation: {
    /** The slot share, before scaling, of a player deeper than the fitted ranks. */
    readonly beyondRanks: number;
    /** Enough men are always up for every count fielded on at least this share of snaps. On a rarer one (goal line, prevent) the first men sitting come in. */
    readonly coverFrom: number;
    /** Per position, the share of run and pass snaps on which 0, 1, 2, ... of its players are on the field, measured in our games. */
    readonly onField: Readonly<Record<RotatingPosition, readonly number[]>>;
  };
  readonly injuries: {
    /** A hurt player who comes back the same game misses this many dead balls first. */
    readonly returnDeadBalls: number;
    /** Rating points a player who has to play hurt loses. Engine ratings only. */
    readonly hurtPoints: number;
    /** A player's injury rate is the fitted one x (1 + staminaEffect x (center - stamina) / center). */
    readonly staminaEffect: number;
    /** The user's training project can't get hurt (Joseph, 2026-12-25; until a second season exists). */
    readonly projectProtected: boolean;
  };
  /**
   * Who gets the credit, in the same franchises as standoutCentering: `sackerTilt` and
   * `interceptorTilt` replace the sacker's pass rush tilt and the interceptor's ball skills tilt in
   * participants.json. Names only: no outcome reads them.
   */
  readonly credit: { readonly sackerTilt: number; readonly interceptorTilt: number };
  /** Used by franchiseKit in place of training.json's in a franchise with training and every roster switch on. */
  readonly standoutCentering: Readonly<Record<StandoutKindId, number>>;
  /** Where `onField`, `tired.offset`, `level` and `standoutCentering` came from. Nothing reads it. */
  readonly tuning: { readonly date: string; readonly command: string; readonly seeds: string };
}

// AI coach clock sense (docs/specs/m2-ai-coach-clock.md): quick play uses it too. Here because the sim
// may import this file and not clock-sense-schema.ts (zod).

export type ClockRuleId = "R1" | "R2" | "R3" | "R4" | "R5";

/** A rule's state: every named view field inside its inclusive range (or equal, for a flag). */
export type ClockState = Readonly<Record<string, { readonly min?: number | undefined; readonly max?: number | undefined } | boolean>>;

/** data/game/clock-sense.json, as the layer reads it. */
export interface ClockSense {
  /** R4's `kick`: inside its state, where the kneel becomes a field goal and not another choice. */
  readonly rules: Readonly<Record<ClockRuleId, { readonly state: ClockState }>> & { readonly R4: { readonly kick: ClockState } };
}

/** Everything the franchise layer reads. Its own bundle: GameData gains no field. */
export interface FranchiseData {
  readonly game: GameData;
  /** data/game/clock-sense.json, for every team's coach. "off" only in tests and scripts that ask for it: parseFranchiseData never gives it. */
  readonly clockSense: ClockSense | "off";
  readonly league: FranchiseLeagueConfig;
  readonly roster: RosterConfig;
  readonly pool: PoolConfig;
  readonly draftAi: DraftAiConfig;
  readonly schedule: ScheduleConfig;
  readonly overallWeights: OverallWeights;
  readonly playoffs: PlayoffsConfig;
  readonly tradeAi: TradeAiConfig;
  readonly office: OfficeConfig;
  readonly training: TrainingConfig;
  /** M5: rotation needs snapShares and rosterPlay, injuries need injuryRates and rosterPlay. Optional: a loader without them can't create or play a franchise with that switch on (`rosterDataMissing`). */
  readonly snapShares?: SnapSharesConfig;
  readonly injuryRates?: InjuryRatesConfig;
  readonly rosterPlay?: RosterPlayConfig;
  /** M3: the coordinators, from data/coach. Optional in the same way: a franchise with coach styles on needs it (`rosterDataMissing`). */
  readonly staff?: StaffConfig;
}

// ---------------------------------------------------------------- state (plain JSON)

/** "T00", "T01", ... in league order: conference, then division, then place in the division. */
export type TeamId = string;

export interface FranchiseTeam {
  readonly id: TeamId;
  readonly place: string;
  readonly nickname: string;
  /** A conference id from league.json. */
  readonly conference: string;
  /** A division name from league.json. */
  readonly division: string;
}

/** A pool player: no team and no number. Ids ("P0001", ...) never change when he moves. */
export interface PoolPlayer {
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  /** Integers 0 to 99. */
  readonly ratings: Readonly<Record<BaseRating, number>>;
  /** The position's skills (POSITION_SKILLS), integers 0 to 99. */
  readonly skills: Readonly<Record<string, number>>;
}

export type PickedBy = "user" | "auto" | "ai";

export interface DraftPick {
  /** 1-based. The slot it used is `slots[overallPick - 1]`. */
  readonly overallPick: number;
  readonly playerId: string;
  readonly by: PickedBy;
}

export interface DraftState {
  /** The owner of every pick, in order, built from the snake rule. */
  readonly slots: readonly TeamId[];
  readonly picks: readonly DraftPick[];
  /** While on, every user pick is made by the auto-pick policy. */
  readonly autoDraft: boolean;
  /** Pool players the user has marked, in the order marked. A drafted one stays in the list. */
  readonly targets: readonly string[];
}

export const FRANCHISE_PHASES = ["draft", "regularSeason", "playoffs", "complete"] as const;
export type FranchisePhase = (typeof FRANCHISE_PHASES)[number];

/** M6's switches, for the whole franchise: `moves` (signings, cuts, uneven trades) and `opinions` (each AI team's own reading of a player; it needs `moves`). `money` does nothing yet. */
export interface OfficeSettings {
  readonly moves: boolean;
  readonly opinions: boolean;
  readonly money: boolean;
}

/**
 * The M5 roster switches (docs/specs/m5-rosters-systems.md), fixed when the franchise is created.
 * depth: the user can order his players at each position. rotation: backups play and players tire
 * (sim: franchise/lineup.ts); every player has a stored stamina. injuries: players get hurt and miss
 * games (sim: franchise/injuries.ts).
 */
export interface RosterSettings {
  readonly depth: boolean;
  readonly rotation: boolean;
  readonly injuries: boolean;
}

export interface FranchiseSettings {
  readonly userTeam: TeamId;
  /** The round 1 slot the user chose (1-based), or null for a seeded slot. */
  readonly draftSlot: number | null;
  /** Standout plays on or off, for every game of the franchise alike (E6). franchiseKit reads it. */
  readonly standouts: boolean;
  /** Close calls (challenges and reviews) on or off, for every game alike. franchiseKit reads it. */
  readonly closeCalls: boolean;
  /** The M3 playbook switch. Off for a franchise created before M3 exists; nothing reads it yet. */
  readonly playbook: boolean;
  /** Whether AI teams call through their coordinators (M3 recommendations, milestone H), for every game alike. games.ts gameSetup reads it. Off for a franchise created before that. The coordinators come from the franchise seed and the team name, so none are stored. */
  readonly coachStyles: boolean;
  /** M6: absent is every switch off, and a franchise never gets one after it is created. */
  readonly office?: OfficeSettings;
  /** M5. Absent: every switch is off, as in a franchise from before M5. */
  readonly roster?: RosterSettings;
}

/**
 * The build a save was written under: the single-game data hash (every data file the game reads,
 * data/ui included), the hash of the franchise files (data/franchise and the overall weights), and
 * the sim and shared code hash. Only the user's game in progress is tied to it (milestone H, H4).
 */
export interface FranchiseBuild {
  readonly dataHash: string;
  readonly franchiseDataHash: string;
  readonly codeHash: string;
}

/** The whole franchise. Plain JSON, and the save (milestone H). Satisfies StandingsSource. */
export interface FranchiseState {
  readonly schemaVersion: number;
  readonly seed: number;
  readonly settings: FranchiseSettings;
  readonly phase: FranchisePhase;
  readonly teams: readonly FranchiseTeam[];
  /** Every pool player, drafted or not. */
  readonly players: readonly PoolPlayer[];
  /** Team -> player ids, in the order they joined. */
  readonly rosters: Readonly<Record<TeamId, readonly string[]>>;
  /** Player id -> jersey number, assigned when the draft ends. */
  readonly numbers: Readonly<Record<string, number>>;
  readonly draft: DraftState;
  readonly season: SeasonState;
  /** Accepted trades, in the order made (milestone G). */
  readonly trades: readonly TradeRecord[];
  /** M6: every signing and cut, by any team, in the order made. Written only with `settings.office.moves` on, once there is one. */
  readonly moves?: readonly MoveRecord[];
  /**
   * M5: the user's own order at the positions he has changed, first man first; absent positions, and
   * an absent `depth`, are automatic (best by overall). Read only with settings.roster.depth on. It
   * can list a player no longer on his team, and miss one who came later (sim: franchise/depth.ts).
   */
  readonly depth?: Readonly<Partial<Record<Position, readonly string[]>>>;
  /** M5: player id -> stamina, a whole number 0 to 99, for every pool player. Written at creation when settings.roster.rotation is on, absent otherwise. */
  readonly stamina?: Readonly<Record<string, number>>;
  /**
   * M5: every injury that costs its player at least one later game, in schedule order, then in the
   * order of the game. Absent until the first one; only with settings.roster.injuries on. Games left
   * are worked out from it and the final games (sim: franchise/injuries.ts gamesLeft), never stored.
   */
  readonly injuries?: readonly PlayerInjury[];
  /**
   * The user's game in progress, if any (milestone H): set when he starts or resumes his game,
   * its answer log kept as he plays, removed when the game is final (handed in or simmed) or
   * abandoned. While it is set, trading answers `gameInProgress`. Absent or null: no game in progress.
   */
  readonly userGameInProgress?: UserGameInProgress | null;
  /** The build the franchise was created under, for information. */
  readonly createdWith?: FranchiseBuild;
  /**
   * M4 season stats (docs/specs/m4-season-stats.md): every player's running regular-season total, by
   * player id in `players` order. Absent until the first game of a season is final under a build that
   * keeps them, so a season that ended before then never has any.
   */
  readonly lines?: Readonly<Record<string, StoredSeasonLine>>;
  /** The first week `lines` counts, in a franchise that had games final before stats were kept. Absent: the whole season. */
  readonly linesFrom?: number;
  /**
   * The build of the last save (the worker sets it on every `save`; Joseph, 2026-11-29). Loading runs
   * the rule-dependent checks as refusals only when this build, or `createdWith` when absent, is the
   * current one; under any other build their mismatches are warnings (H4).
   */
  readonly lastBuild?: FranchiseBuild;
  /** M5 training. Absent (an old save, headless scripts and tests): no team trains, no player lines are kept and the kit keeps pool.json's centering. */
  readonly training?: TrainingState;
}

/** A stored injury (M5 milestone C). */
export interface PlayerInjury {
  readonly playerId: string;
  /** The game he was hurt in, regular season or playoffs. */
  readonly gameId: string;
  readonly week: number;
  /** How many of his team's later games he misses, at least 1: playoffs count, byes don't. Out for the season is a number no season reaches. */
  readonly gamesOut: number;
}

/** A player who is hurt now, for the screens. */
export interface HurtPlayer {
  readonly playerId: string;
  readonly position: Position;
  /** How many more of his team's games he misses, at least 1. */
  readonly gamesLeft: number;
  /** Out past the last game his team could still play. */
  readonly outForSeason: boolean;
  /** Too few at his position are healthy, so he plays in the next game, below his ratings. */
  readonly playsHurt: boolean;
}

export interface InjuryNoticePlayer {
  readonly playerId: string;
  readonly number: number;
}

/** A player getting hurt in a game, or one who was hurt earlier in it coming back. */
export interface InjuryNotice {
  readonly kind: "hurt" | "back";
  /** The play it follows: an index into the run's or record's events. */
  readonly play: number;
  readonly side: "home" | "away";
  readonly position: Position;
  /** The player hurt; null on a return. */
  readonly left: InjuryNoticePlayer | null;
  /**
   * hurt: who takes his place at the next dead ball, null when nobody does (he plays hurt, or the
   * game is over). back: the player who can play again.
   */
  readonly cameIn: InjuryNoticePlayer | null;
}

/**
 * The columns of a stored season line, group by group, both in stored order. Never reorder: a new
 * column goes at the end of its group, a new group at the end. Every column is a sum except `long`,
 * the longest, which means nothing (0) until there is a carry, a catch or a field goal made.
 */
export const SEASON_LINE_COLUMNS = {
  passing: ["completions", "attempts", "yards", "touchdowns", "interceptions", "sacked", "sackYards"],
  rushing: ["attempts", "yards", "touchdowns", "long"],
  receiving: ["targets", "catches", "yards", "touchdowns", "long"],
  defense: ["tackles", "sacks", "interceptions", "forcedFumbles", "recoveries"],
  kicking: ["fieldGoalsMade", "fieldGoalAttempts", "long", "extraPointsMade", "extraPointAttempts"],
  punting: ["punts", "yards"],
} as const satisfies { readonly [G in SeasonLineGroup]: readonly (keyof NonNullable<PlayerLine[G]>)[] };

export type SeasonLineGroup = "passing" | "rushing" | "receiving" | "defense" | "kicking" | "punting";
export const SEASON_LINE_GROUPS = Object.keys(SEASON_LINE_COLUMNS) as readonly SeasonLineGroup[];

/** One player's season so far, as the save keeps it. */
export interface StoredSeasonLine {
  /** Games he was one of the 11 men on the field for his team's first offensive or first defensive run or pass snap (docs/RULES.md, "Games started"). Kickers and punters get none. */
  readonly starts: number;
  /** SEASON_LINE_COLUMNS' groups in order: [] for a group he has no stat in, empty groups at the end left off. */
  readonly totals: readonly (readonly number[])[];
}

/** A player's season so far with its columns named, as the screens read it (docs/specs/m4-season-stats.md, S2). A group he has no stat in is absent; worked out, never stored. */
export interface SeasonLine {
  readonly starts: number;
  /** `rating`: the NFL passer rating to one decimal; null with no attempts. */
  readonly passing?: PassingLine & { readonly rating: number | null };
  readonly rushing?: RushingLine;
  readonly receiving?: ReceivingLine;
  readonly defense?: DefenseLine;
  readonly kicking?: KickingLine;
  readonly punting?: PuntingLine;
}

/** The leader lists, in the order they are returned (designed): passing 3, rushing 2, receiving 3, defense 3, kicking 1. */
export const LEADER_STATS = ["passingYards", "passingTouchdowns", "passerRating", "rushingYards", "rushingTouchdowns", "catches", "receivingYards", "receivingTouchdowns", "tackles", "sacks", "interceptions", "fieldGoalsMade"] as const;
export type LeaderStat = (typeof LEADER_STATS)[number];

export interface LeaderRow {
  /** Players level on the value share a rank, and the next rank skips. */
  readonly rank: number;
  readonly playerId: string;
  readonly name: string;
  readonly position: Position;
  /** The team he is on now; his line covers every team he played for. */
  readonly teamId: TeamId;
  readonly value: number;
  readonly line: SeasonLine;
}

export interface LeaderList {
  readonly stat: LeaderStat;
  /** At most five. */
  readonly rows: readonly LeaderRow[];
  /** Players level with the fifth row who are not in it. */
  readonly moreTied: number;
}

/** Which weeks the season's stats cover. */
export interface StatsCoverage {
  /** The first week counted, or null for the whole season. */
  readonly from: number | null;
  /** False when this season has no stats: it was in its last week or past it before they were kept. */
  readonly kept: boolean;
}

export interface LeagueLeaders extends StatsCoverage {
  readonly lists: readonly LeaderList[];
}

export interface TeamSeasonStats extends StatsCoverage {
  readonly teamId: TeamId;
  /** The team's players now, by id. One not listed has no start and no stat in the weeks counted. */
  readonly players: Readonly<Record<string, SeasonLine>>;
}

export interface UserGameInProgress {
  /** The scheduled or playoff game's id: the user's game in the open week or round. */
  readonly gameId: string;
  /** The step-wise session's answer log so far (loop/session.ts `inputs`). */
  readonly log: readonly DecisionAnswer[];
  /** The build the log was played under. Under any other build the game restarts from kickoff (H4). */
  readonly build: FranchiseBuild;
}

/**
 * What loading a save did with the user's game in progress (H4): `none` there was none; `kept` its
 * log was written under this build and resumes where it stopped; `restarted` it was written under
 * another build, so its log was dropped and the game starts again from kickoff.
 */
export type UserGameOnLoad = "none" | "kept" | "restarted";

/**
 * A load check that depends on tunable data or rules (H4): the bracket's pairings and hosts as this
 * build's standings and playoffs.json give them, the schedule against this build's schedule.json,
 * position limits from roster.json, jersey-number ranges from the rule set, the points, season cap
 * and choices of training.json, and with roster moves on the roster size from roster.json.
 */
export type FranchiseLoadCheck = "schedule" | "playoffBracket" | "positionLimits" | "jerseyNumbers" | "training" | "rosterSize" | "injuries";

/** A rule-dependent check a save written under another build no longer meets. The franchise still loads; the screens can tell the player. */
export interface FranchiseLoadWarning {
  readonly check: FranchiseLoadCheck;
  readonly reason: string;
}

export interface FranchiseLoad {
  readonly state: FranchiseState;
  readonly userGame: UserGameOnLoad;
  /** Empty under the build the save was written with: there a failed rule check refuses the save as damaged. */
  readonly warnings: readonly FranchiseLoadWarning[];
}

export interface CreateFranchiseOptions {
  readonly seed: number;
  readonly userTeam: TeamId;
  /** 1-based round 1 slot, or "random" (the default) for a seeded one. */
  readonly draftSlot?: number | "random";
  /** Standout plays for the whole franchise. Default false. */
  readonly standouts?: boolean;
  /** Close calls for the whole franchise. Default false. */
  readonly closeCalls?: boolean;
  /** M6's switches; a missing one is off. With no `office` at all the state has no `settings.office`. */
  readonly office?: Partial<OfficeSettings>;
  /** AI teams call through their coordinators for the whole franchise (M3 recommendations, milestone H). Default false. */
  readonly coachStyles?: boolean;
  /** The M5 switches to turn on. Default none; with none on, the settings hold no `roster`. */
  readonly roster?: Partial<RosterSettings>;
  /** M5 training on from the start. Default: on when depth, rotation and injuries are all on (`roster`), off otherwise; the app's new franchises pass true. */
  readonly training?: boolean;
}

// ---------------------------------------------------------------- typed errors (Locked 8)

/** The legal-pick rules, in the order they are named. completionExists: after the pick every team can still fill its owned slots from the pool inside its limits. */
export type DraftRule = "positionMax" | "minimumsReachable" | "poolCoversMinimums" | "completionExists";

export type FranchiseError =
  | ScheduleError
  | { readonly code: "badSeed"; readonly seed: unknown }
  | { readonly code: "unknownTeam"; readonly teamId: string }
  | { readonly code: "badDraftSlot"; readonly slot: unknown; readonly teams: number }
  /** M6: opinions are asked for without roster moves, which they need. */
  | { readonly code: "badOffice"; readonly reason: "opinionsNeedMoves" }
  | { readonly code: "notDraftPhase"; readonly phase: FranchisePhase }
  | { readonly code: "draftComplete" }
  | { readonly code: "notOnClock"; readonly onClock: TeamId; readonly userTeam: TeamId }
  | { readonly code: "unknownPlayer"; readonly playerId: string }
  | { readonly code: "alreadyDrafted"; readonly playerId: string }
  | { readonly code: "illegalPick"; readonly playerId: string; readonly position: Position; readonly rule: DraftRule }
  | { readonly code: "noLegalPick"; readonly teamId: TeamId; readonly overallPick: number }
  | { readonly code: "noJerseyNumber"; readonly teamId: TeamId; readonly playerId: string; readonly position: Position }
  | { readonly code: "badLimit"; readonly maxPicks: unknown }
  | { readonly code: "badThrough"; readonly through: unknown }
  /** The draft as saved cannot end with every roster legal under this data (a changed roster.json): the rule that can't be met, by whom and where. */
  | { readonly code: "draftCannotFinish"; readonly rule: DraftRule; readonly teamId: TeamId | null; readonly position: Position | null }
  /** A stored result standings cannot count: a team not in the league, a team playing itself, a score or touchdown count that is not a whole number 0 or more, a week under 1, or a game id used twice. */
  | { readonly code: "badResult"; readonly gameId: string; readonly reason: "unknownTeam" | "sameTeam" | "badScore" | "badWeek" | "duplicateGame" }
  /** Season play (milestone E) needs the regular season. */
  | { readonly code: "notRegularSeason"; readonly phase: FranchisePhase }
  | { readonly code: "unknownGame"; readonly gameId: string }
  | { readonly code: "gameFinal"; readonly gameId: string }
  /** Only the open week's games can be played: the lowest week with a game not yet final. */
  | { readonly code: "weekNotOpen"; readonly gameId: string; readonly week: number; readonly openWeek: number | null }
  /** The user's team has no game left to play in the open week (its bye). */
  | { readonly code: "noUserGame"; readonly week: number | null }
  /** A record handed to completeUserGame that does not finish the user's scheduled game. scoreMismatch: its final score is not the score its own events reach. tied: a postseason record that ends level. */
  | { readonly code: "badRecord"; readonly gameId: string; readonly reason: "notFinal" | "wrongSeed" | "wrongTeams" | "wrongGameType" | "scoreMismatch" | "tied" }
  /** The phase is the regular season but the season has no schedule (a league the schedule formula does not cover). */
  | { readonly code: "noSeasonSchedule"; readonly seasonIndex: number }
  /** simTo's week: a whole number from 1 to the season's weeks plus one (plus one: through the last week). */
  | { readonly code: "badWeek"; readonly week: unknown; readonly weeks: number }
  /** Postseason play (milestone F) needs the playoffs phase. */
  | { readonly code: "notPlayoffs"; readonly phase: FranchisePhase }
  /** Only the open round's games can be played: the lowest round with a game not yet final. */
  | { readonly code: "roundNotOpen"; readonly gameId: string; readonly round: number; readonly openRound: number | null }
  /** simPlayoffsTo's round: a whole number from 1 to the rounds plus one (plus one: through the title game). */
  | { readonly code: "badRound"; readonly round: unknown; readonly rounds: number }
  /** Milestone H: a save that parsed but does not hang together (a roster naming an unknown player, a result for no scheduled game, a game in progress that is not the user's open game). */
  | { readonly code: "badSave"; readonly reason: string }
  /** M5: the franchise plays (or asks for) rotation or injuries and the data bundle lacks these files. */
  | { readonly code: "rosterDataMissing"; readonly files: readonly string[] }
  /** Expected snap shares asked of a franchise with rotation off. */
  | { readonly code: "rotationOff" }
  /** M5 milestone A, a change to the user's depth order. depthOff: the franchise's depth switch is off. */
  | { readonly code: "depthOff" }
  /** The order can be changed from the end of the draft to the end of the season. */
  | { readonly code: "depthClosed"; readonly phase: FranchisePhase }
  /** The user's game is in progress, so his order, his project and its ratings can't change. */
  | { readonly code: "gameInProgress"; readonly gameId: string }
  | { readonly code: "unknownPosition"; readonly position: string }
  /** The user's player plays `position`, not the one asked for. */
  | { readonly code: "wrongPosition"; readonly playerId: string; readonly position: Position; readonly asked: Position }
  /** An order must list every player the user has at the position, once each. */
  | { readonly code: "badDepthOrder"; readonly position: Position; readonly playerId: string; readonly reason: "duplicate" | "missing" }
  | { readonly code: "alreadyFirst"; readonly playerId: string; readonly position: Position }
  | { readonly code: "alreadyAutomatic"; readonly position: Position }
  | TrainingError;

/** M5 training refusals, beside `notRegularSeason` (the draft, or the season is complete) and `gameInProgress`. */
export type TrainingError =
  | { readonly code: "notYourPlayer"; readonly playerId: string; readonly teamId: TeamId }
  /** His position has no star rating it may train (OL, LB and P have none), so he can't be a project. */
  | { readonly code: "noStarRating"; readonly playerId: string; readonly position: Position }
  /** He is hurt and misses this many more of his team's games: no training until he is back. */
  | { readonly code: "playerOut"; readonly playerId: string; readonly gamesLeft: number }
  /** Training was asked for with no project named. */
  | { readonly code: "noProject" }
  /** Not one of his position's choices in training.json. */
  | { readonly code: "ratingNotOffered"; readonly rating: string; readonly position: Position }
  /** A game of the week is final: the week's training is settled. */
  | { readonly code: "weekStarted"; readonly week: number }
  /** The week's session went to a player since traded away. It stays spent. */
  | { readonly code: "weekTrained"; readonly week: number; readonly playerId: string }
  | { readonly code: "trainingCapReached"; readonly cap: number }
  /** The rating is already 99. */
  | { readonly code: "ratingAtMax"; readonly playerId: string; readonly rating: string }
  /** Out of the playoffs. */
  | { readonly code: "teamEliminated"; readonly teamId: TeamId };

export type ScheduleError =
  | { readonly code: "badSeasonIndex"; readonly seasonIndex: unknown }
  /** The teams do not fill the league shape the schedule tables are for (two conferences of four divisions, an even number of teams in each). */
  | { readonly code: "badLeagueStructure"; readonly reason: string }
  /** A division's prior ranks are not 1 to teamsPerDivision, each once. */
  | { readonly code: "badPriorRanks"; readonly conference: string; readonly division: string }
  /** The seeded week search found no valid placement within solver.maxAttempts. */
  | { readonly code: "noSchedule"; readonly seasonIndex: number; readonly attempts: number };

export type FranchiseErrorCode = FranchiseError["code"];

export type FranchiseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: FranchiseError };

// ---------------------------------------------------------------- team views

export interface PlayerView {
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  /** Null until numbers are assigned at the end of the draft. */
  readonly number: number | null;
  readonly overall: number;
  readonly ratings: Readonly<Record<BaseRating, number>>;
  readonly skills: Readonly<Record<string, number>>;
}

/** A team's order at one position (M5): the players on its roster, first man first. */
export interface DepthOrder {
  readonly position: Position;
  /** Player ids. */
  readonly order: readonly string[];
  /** True when the user has put his own order on the position; false is automatic. */
  readonly byUser: boolean;
}

export interface PositionSummary {
  readonly position: Position;
  /** Depth order: overall descending, ties by id, or the user's own order (M5). The first `min` are the projected starters. */
  readonly players: readonly PlayerView[];
  readonly count: number;
  readonly min: number;
  readonly target: number;
  readonly max: number;
  readonly neededToStart: number;
  readonly neededToTarget: number;
  /** Mean overall of the men who start this week, one decimal: the projected starters, with the next men in for any who are out (M5). Null when the position is empty. */
  readonly startersAverage: number | null;
}

export const TEAM_AVERAGES = ["offense", "defense", "specialTeams", "team", "roster"] as const;
/** The three units and `team` are over projected starters; `roster` is over every rostered player. */
export type TeamAverage = (typeof TEAM_AVERAGES)[number];

export interface TeamSummary {
  readonly teamId: TeamId;
  readonly playerCount: number;
  readonly positions: Readonly<Record<Position, PositionSummary>>;
  /** One decimal each, null when no player counts toward it. */
  readonly averages: Readonly<Record<TeamAverage, number | null>>;
  /**
   * Rank among all teams on each average, 1 is best. Teams level on the one-decimal average share
   * a rank and the next rank is skipped (1, 2, 2, 4). Null when the average is null.
   */
  readonly ranks: Readonly<Record<TeamAverage, number | null>>;
}

// ---------------------------------------------------------------- draft views

export type DraftUse = "starter" | "depth" | "extra";

/** What a pick at one position would mean for one team right now. Every player at the position shares it. */
export interface DraftPositionRule {
  readonly position: Position;
  readonly count: number;
  readonly min: number;
  readonly target: number;
  readonly max: number;
  /** starter: he takes an open starting slot (count < min). depth: min <= count < target. extra: count >= target. */
  readonly use: DraftUse;
  readonly legal: boolean;
  /** The first rule that blocks the pick, or null when legal. */
  readonly blockedBy: DraftRule | null;
  /** Pool players left at the position. */
  readonly available: number;
}

export interface DraftTeamBoard {
  readonly teamId: TeamId;
  readonly picksMade: number;
  readonly picksLeft: number;
  readonly positions: Readonly<Record<Position, DraftPositionRule>>;
  /** Positions still short of their minimum, with how many each, in position order. */
  readonly mustFill: readonly { readonly position: Position; readonly count: number }[];
  /** Starting slots still open, over all positions. */
  readonly requiredLeft: number;
  /** True when every pick left has to fill a starting slot (picks left equal required slots left, above zero). */
  readonly everyPickMustFill: boolean;
}

export interface AvailablePlayer extends PoolPlayer {
  readonly overall: number;
  /** 1-based rank among available players at his position, by overall then id. */
  readonly positionRank: number;
  /** For the team on the clock (false and null once the draft is over). */
  readonly legal: boolean;
  readonly blockedBy: DraftRule | null;
  /** For the user's team, whoever is on the clock. */
  readonly use: DraftUse;
  /** The place he would take in the user's team's depth order at his position (overall descending, ties by id), 1 for first. */
  readonly depthRank: number;
}

export interface DraftPickEntry {
  readonly overallPick: number;
  readonly round: number;
  readonly pickInRound: number;
  readonly teamId: TeamId;
  readonly playerId: string;
  readonly name: string;
  readonly position: Position;
  readonly overall: number;
  readonly by: PickedBy;
}

export interface DraftNextPick {
  readonly overallPick: number;
  readonly round: number;
  readonly pickInRound: number;
  /** Picks from the current one: 1 means the user picks again straight after (a snake turn). */
  readonly picksAway: number;
  /** The user is on the clock now and also owns the very next pick. */
  readonly backToBack: boolean;
}

interface DraftViewCommon {
  readonly seed: number;
  readonly rounds: number;
  readonly totalPicks: number;
  readonly userTeam: TeamId;
  /** Picks until the user's next turn: 0 on the clock, null when the user has no pick left. */
  readonly picksUntilUser: number | null;
  /** The user's next pick after the current one, or null when there is none. */
  readonly userNextPick: DraftNextPick | null;
  readonly userPicksMade: number;
  readonly userPicksTotal: number;
  readonly autoDraft: boolean;
  readonly slots: readonly TeamId[];
  /** Every pick so far, in order: entry i is overall pick i + 1, so "since pick n" is `picks.slice(n)`. */
  readonly picks: readonly DraftPickEntry[];
  /** Board order: overall descending, ties by id. A total order, so ranks never flicker. */
  readonly available: readonly AvailablePlayer[];
  readonly availableCount: number;
  /** Ids of the players the team on the clock may take, in board order. */
  readonly legal: readonly string[];
  /** The user's team: what each position would mean for it now, what it must still fill, and its targets. */
  readonly user: DraftTeamBoard & {
    /** Every player the user has marked, in the order marked, drafted ones included. */
    readonly targets: readonly string[];
    /** The ones no team has drafted. */
    readonly targetsAvailable: readonly string[];
  };
  readonly summaries: readonly TeamSummary[];
}

export interface DraftOpenView extends DraftViewCommon {
  readonly done: false;
  readonly overallPick: number;
  readonly round: number;
  readonly pickInRound: number;
  readonly onClockTeam: TeamId;
  readonly userOnClock: boolean;
  readonly onClock: DraftTeamBoard;
}

export interface DraftDoneView extends DraftViewCommon {
  readonly done: true;
  readonly overallPick: null;
  readonly round: null;
  readonly pickInRound: null;
  readonly onClockTeam: null;
  readonly userOnClock: false;
  readonly onClock: null;
}

export type DraftView = DraftOpenView | DraftDoneView;

/**
 * B7: what the AI policy reads besides its own profile, a narrowing of the open draft view
 * (DraftOpenView is assignable to it). `available` must be in board order.
 */
export interface DraftAiInput {
  readonly available: readonly (Pick<AvailablePlayer, "id" | "position" | "overall"> & {
    readonly ratings?: AvailablePlayer["ratings"] | undefined;
    readonly skills?: AvailablePlayer["skills"] | undefined;
  })[];
  readonly onClock: { readonly positions: Readonly<Record<Position, Pick<DraftPositionRule, "count" | "use" | "legal">>> };
}

/** The parts of the AI score for the player chosen. */
export interface DraftChoice {
  readonly playerId: string;
  readonly position: Position;
  readonly overall: number;
  /** Position value x the style's value x overall. */
  readonly value: number;
  /** The need bonus that applied, the style's need x slotNeed (0 at or past the target). */
  readonly need: number;
  /** Position value x the style's value x the team's misreading of him. */
  readonly noise: number;
  readonly score: number;
  readonly use: DraftUse;
  /** Whether he is the highest overall among the legal players at his position (ties by id). */
  readonly bestAtPosition: boolean;
}

export type AutoPickReason = "target" | "needStarter" | "needDepth" | "bestAvailable";

/** What the user's auto-pick would take, and why, from the factors the pick used only. */
export interface AutoPickPreview extends DraftChoice {
  readonly name: string;
  /** Whether the user is on the clock now. When not, this is the pick as the board stands, at the user's next pick number. */
  readonly userOnClock: boolean;
  readonly overallPick: number;
  /** target: a marked player the roster can use. needStarter, needDepth: the need bonus applied. bestAvailable: it did not. */
  readonly reason: AutoPickReason;
  readonly count: number;
  readonly min: number;
  readonly target: number;
  readonly neededToStart: number;
  readonly neededToTarget: number;
  /** The active user draft theme that boosted this pick, when any applied. */
  readonly themeId?: DraftThemeId | undefined;
}

export interface LegalPicks {
  readonly teamId: TeamId;
  readonly positions: Readonly<Record<Position, DraftPositionRule>>;
  /** Board order. */
  readonly legal: readonly string[];
  readonly blocked: readonly { readonly playerId: string; readonly position: Position; readonly rule: DraftRule }[];
}

// ---------------------------------------------------------------- standings and tiebreakers (milestone D)

/**
 * One step of a tiebreaker list (data/franchise/playoffs.json). `name` is what a standing reports
 * as the step that decided, unique within its list. Every value is the tied clubs' own figure, the
 * best one advances (NFL Tiebreaking Procedures, docs/RULES.md).
 */
export type TiebreakStep =
  /** Games among the tied clubs. Without `sweep`, the best percentage in them, skipped unless every club has played one. With `sweep`, applies only when one club beat each of the others (it advances) or lost to each of the others (it drops out). */
  | { readonly name: string; readonly rule: "headToHead"; readonly sweep: boolean }
  /** Percentage in division or conference games, skipped unless every club has played one. */
  | { readonly name: string; readonly rule: "record"; readonly games: "division" | "conference" }
  /** Percentage in games against opponents every tied club has played (the tied clubs themselves excluded), skipped unless every club has at least max(1, minGames) of them. */
  | { readonly name: string; readonly rule: "commonGames"; readonly minGames: number }
  /** Combined percentage of the clubs it beat, one entry per game won; 0 with no win. */
  | { readonly name: string; readonly rule: "strengthOfVictory" }
  /** Combined percentage of its opponents, one entry per game played; 0 with no game. */
  | { readonly name: string; readonly rule: "strengthOfSchedule" }
  /** Rank in points scored plus rank in points allowed, among the conference's or the league's clubs; the lowest total is best. */
  | { readonly name: string; readonly rule: "combinedRank"; readonly among: "conference" | "league" }
  /** Points for minus points against, in common games (no minimum), conference games or all games. */
  | { readonly name: string; readonly rule: "netPoints"; readonly games: "common" | "conference" | "all" }
  /** Touchdowns for minus touchdowns against, all games. */
  | { readonly name: string; readonly rule: "netTouchdowns" }
  /** One seeded draw among the tied clubs. Always the last step, so every list ends with one club. */
  | { readonly name: string; readonly rule: "coinToss" };

export type TiebreakRule = TiebreakStep["rule"];

export interface TiebreakLists {
  readonly twoClubs: readonly TiebreakStep[];
  readonly threeOrMore: readonly TiebreakStep[];
}

/** The two procedures: `division` ranks clubs of one division, `wildCard` ranks clubs of one conference (division winners for seeds, the rest for wild cards). */
export type TiebreakKind = "division" | "wildCard";

/**
 * One conference round of the playoffs (milestone F). `fixed`: the listed seed pairs meet, and a
 * seed in no pair has a bye. `reseed`: the best remaining seed meets the lowest, the next best the
 * next lowest, and so on. In both the higher seed (the lower number) hosts.
 */
export type PlayoffRound =
  | { readonly name: string; readonly pairing: "fixed"; readonly pairs: readonly (readonly [number, number])[]; readonly host: "higherSeed" }
  | { readonly name: string; readonly pairing: "reseed"; readonly host: "higherSeed" };

/** The title game: the conference champions meet. Its name is league.json `titleGame`. */
export interface TitleGameConfig {
  /** By season index mod its length: the conference (an index into league.json `conferences`) whose champion is listed as home. */
  readonly listedHome: readonly number[];
  /** No home-field edge for either team: the game is played with home field zeroed. */
  readonly neutralSite: boolean;
}

/** data/franchise/playoffs.json (cited). Milestone D reads the seeds per conference and the step lists; F the rounds and the title game. */
export interface PlayoffsConfig {
  readonly schemaVersion: number;
  readonly cited: true;
  /** Playoff seeds per conference: the division winners first, then the best other records. */
  readonly seedsPerConference: number;
  readonly tiebreakers: Readonly<Record<TiebreakKind, TiebreakLists>>;
  /** The conference rounds, in order; the last leaves one champion per conference. */
  readonly rounds: readonly PlayoffRound[];
  readonly title: TitleGameConfig;
}

export interface GameScore {
  readonly home: number;
  readonly away: number;
}

/**
 * A final regular-season game, as standings read it: the schedule's id, week and teams, and the
 * stored score and touchdown counts. Milestone E stores these fields per game under these names
 * and adds the seed, the overtime flag, who played it, both TeamBox and the record's digest.
 */
export interface GameResult {
  readonly gameId: string;
  /** 1-based. */
  readonly week: number;
  readonly home: TeamId;
  readonly away: TeamId;
  readonly score: GameScore;
  readonly touchdowns: GameScore;
}

/**
 * One team's box score as stored per game: the fields of the sim's `TeamBox` (packages/sim/src/loop/box.ts),
 * which shared cannot import. packages/sim/src/franchise/games.ts checks at compile time that the two
 * have the same keys and that a TeamBox is one of these.
 */
export interface StoredTeamBox {
  readonly points: number;
  readonly byPeriod: readonly number[];
  readonly firstDowns: number;
  readonly rushAttempts: number;
  readonly rushYards: number;
  readonly passAttempts: number;
  readonly completions: number;
  readonly passYards: number;
  readonly sacks: number;
  readonly sackYards: number;
  readonly interceptions: number;
  readonly fumblesLost: number;
  readonly penalties: number;
  readonly penaltyYards: number;
  readonly thirdDownAttempts: number;
  readonly thirdDownConversions: number;
  readonly fourthDownAttempts: number;
  readonly fourthDownConversions: number;
  readonly fourthDownGo: number;
  readonly possessionSeconds: number;
  readonly punts: number;
  readonly fieldGoalAttempts: number;
  readonly fieldGoalsMade: number;
  readonly timeouts: number;
  readonly twoPointTries: number;
  readonly onsideKicks: number;
  readonly scrimmagePlays: number;
}

/** user: played through the step-wise session and handed in with completeUserGame. sim: played headless. */
export type PlayedBy = "user" | "sim";

/**
 * A final regular-season game as the franchise stores it (milestone E): what standings read, plus
 * the game's seed, the overtime flag, who played it, both teams' box score and a digest of the
 * record. No player lines and no event log.
 */
export interface SeasonResult extends GameResult {
  readonly seed: number;
  readonly overtime: boolean;
  readonly playedBy: PlayedBy;
  readonly box: { readonly home: StoredTeamBox; readonly away: StoredTeamBox };
  /** 16 hex digits: a 64-bit hash of the record's JSON (designed, not cryptographic). */
  readonly digest: string;
  /**
   * M3: the game's win probability series, built from its record when it became final (games.ts
   * resultOf). Absent in a save from before this feature, or when the model was not loaded.
   */
  readonly wp?: StoredWinProbability;
}

/** The season in the state. Game seeds, the open week and standings are derived, never stored. */
export interface SeasonState {
  readonly index: number;
  /** Last season's division places (firstSeasonRanks for a new franchise). */
  readonly priorRanks: PriorRanks;
  /** Empty until the draft ends, then the regular-season schedule in week order. */
  readonly schedule: readonly ScheduledGame[];
  /** Final games, in schedule order whatever order they were played in. */
  readonly results: readonly SeasonResult[];
  /** The postseason (milestone F): empty until the regular season is final. */
  readonly playoffs: PlayoffState;
}

/** A postseason game, created when the round before it is final (round 1 when the regular season is). */
export interface PlayoffGame {
  /** `post<round>:<away>@<home>`, never a regular-season id. */
  readonly id: string;
  /** The schedule's weeks plus the round. */
  readonly week: number;
  /** 1-based; the round after the conference rounds is the title game. */
  readonly round: number;
  /** The conference, or null for the title game. */
  readonly conference: string | null;
  /** The higher seed, or in the title game the listed home team. */
  readonly home: TeamId;
  readonly away: TeamId;
}

export interface PlayoffState {
  /** In round order, then the bracket's order within a round. */
  readonly games: readonly PlayoffGame[];
  /** Final postseason games, in `games` order whatever order they were played in. Never counted in standings. */
  readonly results: readonly SeasonResult[];
}

/** What standings are a pure function of. FranchiseState satisfies it. */
export interface StandingsSource {
  readonly seed: number;
  readonly teams: readonly FranchiseTeam[];
  readonly season: { readonly index: number; readonly results: readonly GameResult[] };
}

export interface WinLossTie {
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
}

export interface Streak {
  readonly kind: "W" | "L" | "T";
  readonly length: number;
}

/**
 * How a club got its place over the clubs level with it on percentage: `record` when none was level,
 * else the list and step that separated it. The last club of a tied group shares the step that
 * placed the club just above it.
 */
export type PlaceReason = { readonly by: "record" } | { readonly by: "tiebreak"; readonly kind: TiebreakKind; readonly clubs: keyof TiebreakLists; readonly step: string; readonly rule: TiebreakRule };

export interface TeamStanding extends WinLossTie {
  readonly teamId: TeamId;
  readonly conference: string;
  readonly division: string;
  readonly games: number;
  /** (wins + ties / 2) / games, a tie counting as half a win and half a loss. 0 with no game. */
  readonly pct: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly netPoints: number;
  readonly touchdownsFor: number;
  readonly touchdownsAgainst: number;
  readonly divisionRecord: WinLossTie;
  readonly conferenceRecord: WinLossTie;
  /** ((leader wins - wins) + (losses - leader losses)) / 2, against the club first in its division order. 0 for the leader. */
  readonly gamesBack: number;
  /** The current run of one result, in week order. Null with no game. */
  readonly streak: Streak | null;
}

export interface Placed {
  readonly teamId: TeamId;
  /** 1-based. */
  readonly place: number;
  readonly decidedBy: PlaceReason;
}

export interface DivisionStanding {
  readonly conference: string;
  readonly division: string;
  readonly order: readonly Placed[];
}

export interface PlayoffSeed {
  readonly seed: number;
  readonly teamId: TeamId;
  readonly divisionWinner: boolean;
  readonly decidedBy: PlaceReason;
}

export interface ConferenceStanding {
  readonly conference: string;
  /** Division winners ranked by the wild-card steps, then every other club ranked by them. */
  readonly order: readonly Placed[];
  /** The first `seedsPerConference` of `order`. */
  readonly seeds: readonly PlayoffSeed[];
}

export interface Standings {
  readonly season: number;
  readonly gamesCounted: number;
  /** By team id, which is league order. */
  readonly teams: readonly TeamStanding[];
  /** League order of conferences and divisions. */
  readonly divisions: readonly DivisionStanding[];
  readonly conferences: readonly ConferenceStanding[];
}

// ---------------------------------------------------------------- bracket (milestone F)

export interface BracketSlot {
  readonly teamId: TeamId;
  /** The seed in its conference. */
  readonly seed: number;
}

export interface BracketGame {
  /** The game's id once both teams are known (the game exists in the state once its round is open). */
  readonly gameId: string | null;
  /** Null for the title game. */
  readonly conference: string | null;
  /** The host (the higher seed), or the listed home team in the title game. Null until known. */
  readonly home: BracketSlot | null;
  readonly away: BracketSlot | null;
  /** No home-field edge: the title game when playoffs.json says so. */
  readonly neutralSite: boolean;
  /** From the stored result. */
  readonly result: { readonly score: GameScore; readonly winner: TeamId; readonly overtime: boolean } | null;
}

export interface BracketRound {
  readonly round: number;
  readonly name: string;
  readonly week: number;
  readonly games: readonly BracketGame[];
  /** Teams that skip this round (seed 1 in the first round). */
  readonly byes: readonly (BracketSlot & { readonly conference: string })[];
}

export interface Bracket {
  readonly season: number;
  /** True before the regular season is final: the field is the current seeds and can still change. */
  readonly provisional: boolean;
  /** Each conference's seeds, as standings gives them. */
  readonly seeds: readonly { readonly conference: string; readonly seeds: readonly PlayoffSeed[] }[];
  /** Every round, finished and coming, the title game last. */
  readonly rounds: readonly BracketRound[];
  /** The title game's winner, once it is final. */
  readonly champion: TeamId | null;
}


// ---------------------------------------------------------------- trades (milestone G)

/** The user's offer to one AI team: equal numbers of players each way, unless roster moves are on (M6). */
export interface TradeOffer {
  /** The AI team. */
  readonly partner: TeamId;
  /** The user's players he sends. */
  readonly give: readonly string[];
  /** The partner's players he asks for. */
  readonly get: readonly string[];
  /** Roster moves on (M6): the user's players he cuts to stay at the roster size, exactly as many as he would be over. */
  readonly cuts?: readonly string[];
}

/**
 * Why trading is closed. draft: the draft is not over. weekInProgress: a week has a final game and
 * not all. deadlinePassed: a game after the deadline week is final. postseason: the regular season is over.
 */
export type TradeWindowReason = "draft" | "weekInProgress" | "deadlinePassed" | "postseason";

/** A malformed offer. The counts are the offer's and the cap is trade-ai.json maxPerSide. cutsNotAllowed: it names cuts and roster moves are off. */
export type TradeOfferProblem = "unknownTeam" | "ownTeam" | "noPlayers" | "unequalCounts" | "tooManyPlayers" | "duplicatePlayer" | "cutsNotAllowed";

/**
 * The AI team's whole-roster model value before and after the trade (every player at the role he
 * holds on that roster), the gap, and the margin it needs (accepted and valueTooLow).
 */
export interface TradeValueNumbers {
  readonly valueBefore: number;
  readonly valueAfter: number;
  /** valueAfter - valueBefore. All three rounded to 6 decimals; the rounded gap is what is compared with the margin. */
  readonly gap: number;
  readonly margin: number;
}

/**
 * Opinions on (M6 B): the one factor that weighed most in a refusal, the one the offer would gain
 * most without. An injury that alone stands in the way of a yes comes before the rest. Directions are the sign of the team's leaning; its size is never given.
 */
export type TradeReason =
  /** A player the user gives is hurt, and it costs the offer: healed it would be a yes, or nothing else weighs more. */
  | { readonly code: "injury"; readonly playerId: string }
  /** They read a player the user gives below or above his public overall. */
  | { readonly code: "opinionGive"; readonly playerId: string; readonly direction: "lower" | "higher" }
  /** They read a player the user asks for below or above his public overall. */
  | { readonly code: "opinionGet"; readonly playerId: string; readonly direction: "lower" | "higher" }
  /** Their style values the position less or more than most teams do. */
  | { readonly code: "style"; readonly position: Position; readonly direction: "less" | "more" }
  /** They are winning, so their starters are worth more to them. The record is this season's. */
  | { readonly code: "contender"; readonly wins: number; readonly losses: number; readonly ties: number }
  /** They would cut this player the user gives to make room. */
  | { readonly code: "noRosterSpot"; readonly playerId: string }
  /** Nothing stands out: it is not enough for them. */
  | { readonly code: "value" };

/** The AI team's part of an answer with opinions on (M6 B). It holds no number, which would give its opinions away. */
export type OpinionAnswer =
  /** evaluateTrade only: the offer is legal, and what the team thinks of it is known once it is proposed. */
  | { readonly code: "notAsked" }
  | { readonly code: "accepted" }
  | { readonly code: "refused"; readonly reason: TradeReason }
  /** The position the trade leaves short, by the rule of createsNeed below, on public overalls. */
  | { readonly code: "createsNeed"; readonly teamId: TeamId; readonly position: Position };

/**
 * The answer to an offer: one code and only the numbers behind it, all from the factors the model
 * used. The screen writes the sentence. With opinions on (M6 B) the AI team's part of it is an
 * OpinionAnswer instead of accepted, valueTooLow and createsNeed with their numbers.
 */
export type TradeAnswer =
  | OpinionAnswer
  | ({ readonly code: "accepted" } & TradeValueNumbers)
  | ({ readonly code: "valueTooLow" } & TradeValueNumbers)
  /**
   * A position where the trade leaves the AI team's projected starters' mean overall more than
   * maxDrop below its baseline (the mean at the end of the draft) and lower than before this trade.
   * shortfall = baseline - startersAfter, rounded to 6 decimals before it is compared. The largest shortfall, ties in POSITIONS order.
   */
  | { readonly code: "createsNeed"; readonly teamId: TeamId; readonly position: Position; readonly baseline: number; readonly startersBefore: number; readonly startersAfter: number; readonly shortfall: number; readonly maxDrop: number }
  /** A roster outside its limits after the trade: the user's team checked first, positions in POSITIONS order. */
  | { readonly code: "invalidRoster"; readonly teamId: TeamId; readonly position: Position; readonly count: number; readonly min: number; readonly max: number }
  /** `openWeek` is the open week (null when none); `afterWeek` the deadline week. */
  | { readonly code: "windowClosed"; readonly reason: TradeWindowReason; readonly openWeek: number | null; readonly afterWeek: number }
  | { readonly code: "gameInProgress"; readonly gameId: string }
  /** A player in the offer who is not on the team stated for him: the user's for `give`, the partner's for `get`. */
  | { readonly code: "notYourPlayer"; readonly playerId: string; readonly teamId: TeamId }
  | { readonly code: "badOffer"; readonly reason: TradeOfferProblem; readonly give: number; readonly get: number; readonly maxPerSide: number }
  /** Roster moves on (M6): `count` is how many players the user must cut to fit this offer, `named` how many it names. */
  | { readonly code: "needsCuts"; readonly count: number; readonly named: number }
  /** No legal free number for a player on his new team (unreachable with shipped data: the loader holds each max to the numbers a position may wear). */
  | { readonly code: "noJerseyNumber"; readonly teamId: TeamId; readonly playerId: string; readonly position: Position };

export type TradeAnswerCode = TradeAnswer["code"];

/** starter: one of the team's projected starters at his position (its top `min` by overall, ties by id) on the roster he is valued on. */
export type TradeRole = "starter" | "bench";

/** One player's value to one team: positionWeight x curve(overall) = base, times the need factor of his role. */
export interface TradePlayerValue {
  readonly playerId: string;
  readonly position: Position;
  readonly overall: number;
  readonly role: TradeRole;
  readonly base: number;
  /** With `share` and `available`, their product, times a contender's starterFactor (office.json) for a projected starter of a team with opinions. */
  readonly factor: number;
  readonly value: number;
  /** M5, with rotation or injuries on: his expected share of his side's snaps in the games he can play (with rotation off, the starter or bench factor). */
  readonly share?: number;
  /** M5, with rotation or injuries on: the fraction of the team's remaining regular-season games he can play. 1 when healthy, 0 when out for the season. */
  readonly available?: number;
}

/**
 * A player whose value to the team changes in the trade: he arrives (before null), leaves (after
 * null) or changes role, or with rotation or injuries on plays more or less because of it. Every
 * player on the table is here, in the partner's changes with the numbers its answer used.
 */
export interface TradeValueChange {
  readonly playerId: string;
  readonly before: TradePlayerValue | null;
  readonly after: TradePlayerValue | null;
}

/** Roster moves on (M6): a replacement-level man (office.json) an AI team counts in a spot the offer leaves empty. No real player. */
export type TradeReplacement = Omit<TradePlayerValue, "playerId">;

/**
 * One team's whole-roster model value before and after an offer. For the AI team these are the
 * numbers its answer uses; for the user's team the same model is shown for comparison and decides
 * nothing. The totals and gap are rounded to 6 decimals; the changes' value differences, plus the
 * replacements' values, sum to the gap within that rounding.
 */
export interface TradeSideValue {
  readonly teamId: TeamId;
  readonly valueBefore: number;
  readonly valueAfter: number;
  readonly gap: number;
  /** By player id. */
  readonly changes: readonly TradeValueChange[];
  /** Present only when the value after counts some. */
  readonly replacements?: readonly TradeReplacement[];
}

/** evaluateTrade: the answer proposeTrade would give, without changing anything. */
export interface TradePreview {
  readonly answer: TradeAnswer;
  /** Null when the offer names no valid set of players (badOffer, notYourPlayer). */
  readonly values: { readonly user: TradeSideValue; readonly partner: TradeSideValue } | null;
  /** Both teams' teamSummary after the trade, legal or not. Null when values are, or when a player gets no number. */
  readonly after: { readonly user: TeamSummary; readonly partner: TeamSummary } | null;
  /** Present only with roster moves on (M6): the cuts and signings that come with the trade, the user's first. Empty when values are null. */
  readonly moves?: readonly MoveRecord[];
}

/** What evaluateTrade gives with opinions on (M6 B): the partner's values are never given, since its opinions could be worked out from them. */
export interface OpinionTradePreview extends Omit<TradePreview, "values"> {
  readonly values: { readonly user: TradeSideValue; readonly partner: null } | null;
}

/** An accepted trade, as the state logs it. */
export interface TradeRecord {
  readonly seasonIndex: number;
  /** The open week when it was made: it applies from this week's games on. */
  readonly week: number | null;
  readonly partner: TeamId;
  /** Sorted by id. */
  readonly give: readonly string[];
  readonly get: readonly string[];
  /** With opinions on (M6 B) the numbers are the ones the public model gives this trade, not what the team thought, so the gap can be under the margin or negative. */
  readonly answer: { readonly code: "accepted" } & TradeValueNumbers;
}

// ---------------------------------------------------------------- roster moves (M6 A)

/** A signing or a cut, as the state logs it. */
export interface MoveRecord {
  /** The season's index. */
  readonly season: number;
  /** The open week when it was made, or null when none was open. */
  readonly week: number | null;
  readonly teamId: TeamId;
  readonly playerId: string;
  readonly kind: "sign" | "cut";
}

/** The user's move: a free player to sign, one of his own to cut, or both as one move. */
export interface MoveRequest {
  readonly sign: string | null;
  readonly cut: string | null;
}

/** noPlayer: neither is named. badId: one is not a string. samePlayer: both are the same man. */
export type MoveProblem = "noPlayer" | "badId" | "samePlayer";

/** The answer to a move: one code and only the facts that decided it, in the order they are checked. */
export type MoveAnswer =
  /** The franchise was created without roster moves. */
  | { readonly code: "movesOff" }
  /** The trade window's reasons but for the deadline: moves go on after it. */
  | { readonly code: "windowClosed"; readonly reason: Exclude<TradeWindowReason, "deadlinePassed">; readonly openWeek: number | null }
  | { readonly code: "gameInProgress"; readonly gameId: string }
  | { readonly code: "badMove"; readonly reason: MoveProblem }
  | { readonly code: "unknownPlayer"; readonly playerId: string }
  /** The player to sign is on `teamId`'s roster. */
  | { readonly code: "notFree"; readonly playerId: string; readonly teamId: TeamId }
  /** The player to cut is not on the user's roster (`teamId`). */
  | { readonly code: "notYourPlayer"; readonly playerId: string; readonly teamId: TeamId }
  /** The user cut him this season, so he can't sign him back. */
  | { readonly code: "cutThisSeason"; readonly playerId: string }
  /** `count` is the roster after the move, here and below. */
  | { readonly code: "rosterFull"; readonly count: number; readonly rosterSize: number }
  | { readonly code: "positionMax"; readonly position: Position; readonly count: number; readonly max: number }
  | { readonly code: "positionMin"; readonly position: Position; readonly count: number; readonly min: number }
  | { readonly code: "noJerseyNumber"; readonly teamId: TeamId; readonly playerId: string; readonly position: Position }
  | { readonly code: "accepted" };

export type MoveAnswerCode = MoveAnswer["code"];

/** evaluateMove: the answer makeMove would give, without changing anything. */
export interface MovePreview {
  readonly answer: MoveAnswer;
  /** The user's teamSummary before and after the move. Null unless accepted. */
  readonly before: TeamSummary | null;
  readonly after: TeamSummary | null;
  /** What the state would log, the cut first. Empty unless accepted. */
  readonly moves: readonly MoveRecord[];
}

/** A player on no roster, as the user's team sees him. */
export interface FreeAgent extends PoolPlayer {
  readonly overall: number;
  /** The place he would take in the user's depth order at his position (overall descending, ties by id), 1 for first. */
  readonly depthRank: number;
  /** The user cut him this season and can't sign him back. */
  readonly cutThisSeason: boolean;
  /** M5: how many of the user's games he would miss if signed now, at least 1. Absent when he is healthy, and with injuries off. */
  readonly gamesLeft?: number;
  /** Out past the last game the user's team could still play, as HurtPlayer would say once he is signed. Absent when he is healthy. */
  readonly outForSeason?: boolean;
}

// ---------------------------------------------------------------- M5 training and stat lines

/** data/franchise/training.json (designed; the centering tuned on simulated leagues). docs/specs/m5-your-guy-systems.md. */
export interface TrainingConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Points one session adds to one rating. */
  readonly pointsPerSession: number;
  /** Points a team may add in a season, whoever gets them. */
  readonly teamSeasonCap: number;
  /** An AI team's project starts at most this high in his best star rating under the star threshold. */
  readonly aiMaxStartRating: number;
  /** The ratings a session may raise, by position, star ratings first. A position not listed can't train. */
  readonly choices: Readonly<Partial<Record<Position, readonly string[]>>>;
  /** Used by franchiseKit in place of pool.json's in a franchise with training on, unless every roster switch is on too (roster-play.json). */
  readonly standoutCentering: Readonly<Record<StandoutKindId, number>>;
  /** Where standoutCentering came from (scripts/franchise/training-report.ts). Nothing reads it. */
  readonly tuning: { readonly date: string; readonly command: string; readonly firstSeed: number; readonly leagues: number; readonly passes: number; readonly note?: string | undefined };
}

/** One change to a player's rating. The cap and the countdown read `source` "training" only. */
export interface TrainingEntry {
  readonly week: number;
  readonly teamId: TeamId;
  readonly playerId: string;
  readonly rating: string;
  /** Stored, so a later balance change rewrites no history. */
  readonly points: number;
  readonly source: "training";
}

/** A player's box score line in one game (playerBoxScore's, unchanged) and his star plays in it. */
export type StoredPlayerLine = PlayerLine & { readonly starPlays: number };

/** The user's team's player lines in one of its final games. */
export interface StoredGameLines {
  readonly gameId: string;
  readonly players: Readonly<Record<string, StoredPlayerLine>>;
}

/** The save's optional `training` object (approved by Joseph, 2026-12-25). */
export interface TrainingState {
  /** The user's project, or null. AI projects are read from the log. */
  readonly project: string | null;
  readonly log: readonly TrainingEntry[];
  readonly lines: readonly StoredGameLines[];
}

/** A player's lines summed over the games kept. A group is absent when no game has it. */
export interface PlayerSeasonLine {
  readonly playerId: string;
  /** Games with a line. */
  readonly games: number;
  readonly starPlays: number;
  readonly passing?: PlayerLine["passing"];
  readonly rushing?: PlayerLine["rushing"];
  readonly receiving?: PlayerLine["receiving"];
  readonly defense?: PlayerLine["defense"];
  readonly kicking?: PlayerLine["kicking"];
  readonly punting?: PlayerLine["punting"];
}

/** How far a player is from star plays in his star rating closest to the threshold. */
export interface StarDistance {
  readonly rating: string;
  readonly value: number;
  /** Sessions until this rating reaches the threshold; 0 when star plays are on. */
  readonly trainingsToGo: number;
  /** Whether that many sessions are left, by the cap and the weeks to the title game. True when star plays are on. */
  readonly reachable: boolean;
}

/** A player on the user's roster, as someone to pick. */
export interface TrainingCandidate {
  readonly playerId: string;
  readonly name: string;
  readonly position: Position;
  readonly number: number | null;
  readonly starter: boolean;
  /** Null: no star rating at his position, so he can't be picked. */
  readonly star: StarDistance | null;
}

/** One drill for this week. */
export interface TrainingChoice {
  readonly rating: string;
  readonly star: boolean;
  /** The rating without this week's session, and with this drill as this week's session. */
  readonly from: number;
  readonly to: number;
  /** This is the session this week's training now holds. */
  readonly chosen: boolean;
  /** 90 is reachable now and would not be after this drill. */
  readonly putsStarOutOfReach: boolean;
  /** Why this drill is refused now, or null. */
  readonly blocked: FranchiseError | null;
}

/** One session of the user's team, with the rating before and after it. */
export interface TrainingSession {
  readonly week: number;
  readonly playerId: string;
  readonly name: string;
  readonly rating: string;
  readonly from: number;
  readonly to: number;
}

export interface TrainingProjectView extends TrainingCandidate {
  readonly star: StarDistance;
  readonly choices: readonly TrainingChoice[];
  /** The drill the week gets if none is chosen; null when it gets none (or one is chosen). */
  readonly ifNotChosen: string | null;
  readonly season: PlayerSeasonLine;
  /** Set when the team's early games have no lines (an old save): the week of its first line. */
  readonly linesSince: number | null;
  /** His lines, in the order played. */
  readonly games: readonly { readonly gameId: string; readonly week: number; readonly line: StoredPlayerLine }[];
  readonly firstStarPlay: {
    /** The first game kept in which he made a star play, sim or played. */
    readonly made: { readonly gameId: string; readonly week: number } | null;
    /**
     * The first star play the user saw: in a final game he played, or in the game in progress
     * (`event`: its place in the game's event log; null for a final game). Derived, never stored.
     */
    readonly shown: { readonly gameId: string; readonly event: number | null } | null;
  };
}

/** Everything the training screens read. */
export interface TrainingView {
  /** False for an old save until the user names a project. */
  readonly on: boolean;
  /** The star threshold (90) and the most points a team may add in a season. */
  readonly starThreshold: number;
  readonly cap: number;
  /** Sessions still possible this season, this week's already counted: the smaller of the cap and the weeks he can still train; 0 once eliminated. */
  readonly trainingsLeft: number;
  /** The open week, or null (the draft, the season is complete). */
  readonly week: number | null;
  readonly project: TrainingProjectView | null;
  /** The last project trained, when he has been traded away and nobody has been named since. */
  readonly tradedAway: { readonly playerId: string; readonly name: string } | null;
  /** The user's roster: fewest trainings to go first, stars and players with no star rating last. */
  readonly candidates: readonly TrainingCandidate[];
  /** The user's team's sessions, oldest first. */
  readonly sessions: readonly TrainingSession[];
}

// ---------------------------------------------------------------- M3 post-game win probability
// The series is the data contract shared by the sim (which builds it), the worker (which hands it
// over) and the chart (which draws it and never changes a number in it); docs/specs/m3-win-probability.md
// "Data contract". The types live here, in a type-only file the sim's franchise layer already imports (packages/sim/test/imports.test.ts
// and a9-pinned.test.ts allow it, and it is outside the calibration graph); wp.ts re-exports them.

/** One point of the series. Situation fields are from before the snap; `wp` and `score` from the settled state after the play. */
export interface WpPoint {
  /** 0 for the start point, then 1, 2, ...; the chart's x axis. */
  readonly index: number;
  readonly kind: "start" | "play";
  /** Game seconds elapsed at the snap, counting on into overtime. */
  readonly elapsed: number;
  /** 1 to 4, then 5 and up for overtime. */
  readonly period: number;
  /** Seconds left in the period at the snap. */
  readonly clock: number;
  /** The HOME team's win probability, an integer 0 to 1000 (tenths of a percent). Only the last point may be 0, 1000 or a tie's 500 by result; every other point is 1 to 999. */
  readonly wp: number;
  /** Team snapping the ball; null for the start point. */
  readonly possession: "home" | "away" | null;
  /** 1 to 4; 0 for the start point. */
  readonly down: number;
  /** Yards to go; 0 for the start point. */
  readonly distance: number;
  /** Yards from the possessing team's own goal line (the sim's frame); 0 for the start point. */
  readonly spot: number;
  readonly goalToGo: boolean;
  /** After the play, at the settled state (a touchdown's point includes its try). */
  readonly score: { readonly home: number; readonly away: number };
  /** The play's line, as the game log writes it. */
  readonly text: string;
}

/** One series per game. */
export interface WinProbabilitySeries {
  readonly version: 1;
  /** The game record's seed. */
  readonly seed: number;
  readonly teams: { readonly home: string; readonly away: string };
  readonly neutralSite: boolean;
  readonly result: "home" | "away" | "tie";
  /** In play order. */
  readonly points: readonly WpPoint[];
}

/**
 * What a franchise game keeps (SeasonResult.wp), one of:
 * - PackedWinProbability (version 2, written by this build): the series, packed;
 * - StoredWinProbabilityPoints (version 1, written by the first M3 build): the points as they are;
 * - StoredWpUnavailable: the game was played in a build with the feature, but no series was kept.
 * The series' seed, teams and result are the result's own, so none of them is stored. The worker
 * rebuilds the same WinProbabilitySeries from any of the first two (packages/sim/src/wp/pack.ts).
 */
export type StoredWinProbability = PackedWinProbability | StoredWinProbabilityPoints | StoredWpUnavailable;

/** Version 1: the series' points as they are. */
export interface StoredWinProbabilityPoints {
  readonly version: 1;
  readonly neutralSite: boolean;
  readonly points: readonly WpPoint[];
}

/**
 * Version 2: the same series in columns, nothing lost. The start point is rebuilt (index 0, "start",
 * elapsed 0, period 1, the clock at a full period, no possession, down 0, 0 to 0, "Kickoff") but for
 * its `wp`. Each play point's `index` and `kind` follow from its place, and its `elapsed` from its
 * period and clock with `frame`. Columns hold one entry per play point unless said otherwise.
 */
export interface PackedWinProbability {
  readonly version: 2;
  readonly neutralSite: boolean;
  /** Seconds in a regulation period, regulation periods, then each overtime period's length in order. */
  readonly frame: readonly number[];
  /** Every point's wp, the start point's first (one more entry than the other columns). */
  readonly wp: readonly number[];
  readonly clock: readonly number[];
  /** Pairs: a play point's place (0 for the first play) and the period from that place on. */
  readonly period: readonly number[];
  /** One character a play point: "h" home, "a" away. */
  readonly possession: string;
  /** One digit a play point. */
  readonly down: string;
  readonly distance: readonly number[];
  readonly spot: readonly number[];
  /** The places of the play points that are goal to go. */
  readonly goalToGo: readonly number[];
  /** Triples: a play point's place and the home and away score from that place on (0 to 0 before the first). */
  readonly score: readonly number[];
  readonly text: readonly string[];
}

/** A game played with the feature on that has no series: the model was missing ("noModel") or the build failed ("noSeries"). */
export interface StoredWpUnavailable {
  readonly version: 2;
  readonly unavailable: "noModel" | "noSeries";
}

/**
 * Why there is no series:
 * - "notStored": a final franchise game with no stored series (a save from before this feature);
 * - "unknownGame": no game with that id in the franchise;
 * - "notPlayed": the game exists but is not final;
 * - "noModel": wp.json is missing or invalid, so no series could be built;
 * - "noSeries": the record gave no series (no scrimmage snap; the engine does not produce such a game);
 * - "noFranchise": no franchise is loaded in the worker.
 */
export type WpUnavailableReason = "notStored" | "unknownGame" | "notPlayed" | "noModel" | "noSeries" | "noFranchise";

/** The worker's reply to a win probability read: the series, or why there is none. */
export type WinProbabilityReply = WinProbabilitySeries | { readonly unavailable: WpUnavailableReason };

// ---------------------------------------------------------------- the model file (data/game/wp.json)

/** The features the evaluator knows, from the possessing team's view (pipeline/game/wp.py, packages/sim/src/wp/model.ts; the list is WP_FEATURES in wp-schema.ts). */
export type WpFeature =
  | "possession"
  | "margin"
  | "marginLate"
  | "marginSharp"
  | "possessionLate"
  | "yardsFree"
  | "yardsLateLead"
  | "yardsLateNoLead"
  | "down3Free"
  | "down4Free"
  | "distanceFree"
  | "runOut"
  | "home"
  | "overtime";

export interface WpConstants {
  /** Regulation length in seconds: tau, the share of regulation left, is seconds left over this. */
  readonly seconds: number;
  /** late = 1 / sqrt(tau + timeK). */
  readonly timeK: number;
  readonly marginScale: number;
  readonly yardScale: number;
  readonly distanceCap: number;
  readonly distanceScale: number;
  /** The play clock: seconds the leader can run off between snaps, for `runOut`. */
  readonly playClock: number;
  /** Seconds a kneel itself takes, for `runOut`. */
  readonly kneelSeconds: number;
  /** Seconds past the run-out over which `runOut` falls from 1 to 0. */
  readonly kneelRamp: number;
  /** marginSharp = margin / sqrt(tau + timeKSharp): the margin over a sharper time scale than `late`. */
  readonly timeKSharp: number;
}

/** A state from the possessing team's view, as the fit reads a snap. */
export interface WpState {
  /** Possessing team's score minus the other's. */
  readonly margin: number;
  /** Regulation seconds left in the game; in overtime, seconds left in the overtime period. */
  readonly secs: number;
  /** 1 in overtime, else 0. */
  readonly ot: number;
  /** Yards to the opponent's goal line. */
  readonly ydl: number;
  readonly down: number;
  readonly dist: number;
  /** Timeouts left this half: possessing team, then the other. */
  readonly pto: number;
  readonly dto: number;
  /** 1 when the possessing team is at home, -1 when it is away, 0 at a neutral site. */
  readonly home: number;
}

/** data/game/wp.json, written by `python -m pipeline.game` (pipeline/game/wp.py). */
export interface WpModel {
  readonly generated: true;
  readonly form: "logistic";
  readonly seasons: readonly number[];
  readonly features: readonly WpFeature[];
  readonly coefficients: readonly number[];
  readonly constants: WpConstants;
  /** Permille bounds for every point but the last. */
  readonly clamp: readonly [number, number];
  /** Fitted mean line of scrimmage of a game's first snap, yards from the offense's own goal. */
  readonly openingSpot: number;
  readonly rows: number;
  readonly configHash: string;
  readonly wpConfigHash: string;
  /** States and the fit's logit at each, for the evaluator's tests. */
  readonly golden: readonly { readonly state: WpState; readonly logit: number }[];
}

// ---------------------------------------------------------------- user draft themes (pure, no zod)

export const DRAFT_THEME_IDS = [
  "strongOL",
  "fastWR",
  "greatLB",
  "passDefense",
  "passRush",
  "powerRun",
  "franchiseQB",
] as const;

export type DraftThemeId = (typeof DRAFT_THEME_IDS)[number];

export interface DraftTheme {
  readonly id: DraftThemeId;
  readonly label: string;
  readonly description: string;
  readonly positions: readonly Position[];
  /** Score bonus per position when filling a starting slot (scaled by depthScale for backups, 0 for extras). */
  readonly positionBoost: Readonly<Partial<Record<Position, number>>>;
  /** Weighted player ratings/skills that define the theme (re-normalized across traits the player has). */
  readonly traits: Readonly<Record<string, number>>;
  /** Extra score points scaled by (traitAvg - 72) / 20 when traitAvg > 72. */
  readonly traitWeight: number;
  /** Optional defining trait and minimum value required to count as a fit (e.g. speed for Fast WRs). */
  readonly primaryTrait?: string;
  readonly primaryMin?: number;
  /** Minimum weighted trait average for a player to be marked as a theme fit on the board. */
  readonly fitThreshold: number;
  /** Weighted trait average (and primaryTrait, when set) for a strong theme fit. */
  readonly strongThreshold: number;
  /** Multiplier on theme bonus for depth slots (0 = starter slots only, e.g. Franchise QB). */
  readonly depthScale: number;
}

export const DRAFT_THEMES: readonly DraftTheme[] = [
  {
    id: "strongOL",
    label: "Strong O-Line",
    description: "Prioritize elite offensive linemen with strength, pass block, and run block.",
    positions: ["OL"],
    positionBoost: { OL: 5 },
    traits: { strength: 0.45, passBlock: 0.3, runBlock: 0.25 },
    traitWeight: 6,
    fitThreshold: 78,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "fastWR",
    label: "Fast WRs",
    description: "Prioritize burner wide receivers with top-end speed and route running.",
    positions: ["WR"],
    positionBoost: { WR: 4.5 },
    traits: { speed: 0.7, routeRunning: 0.2, agility: 0.1 },
    primaryTrait: "speed",
    primaryMin: 80,
    traitWeight: 7.5,
    fitThreshold: 78,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "greatLB",
    label: "Great Linebackers",
    description: "Prioritize impact linebackers with tackling, coverage, and awareness.",
    positions: ["LB"],
    positionBoost: { LB: 5.5 },
    traits: { tackling: 0.4, coverage: 0.3, awareness: 0.2, speed: 0.1 },
    traitWeight: 6,
    fitThreshold: 76,
    strongThreshold: 84,
    depthScale: 0.6,
  },
  {
    id: "passDefense",
    label: "Good Pass Defense",
    description: "Lock down the air with cover corners and ball-hawking safeties.",
    positions: ["CB", "S"],
    positionBoost: { CB: 5, S: 5 },
    traits: { coverage: 0.45, ballSkills: 0.3, speed: 0.25 },
    traitWeight: 6,
    fitThreshold: 79,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "passRush",
    label: "Pass Rush",
    description: "Disrupt the pocket with explosive defensive linemen.",
    positions: ["DL"],
    positionBoost: { DL: 5 },
    traits: { passRush: 0.55, strength: 0.25, speed: 0.2 },
    primaryTrait: "passRush",
    primaryMin: 77,
    traitWeight: 6,
    fitThreshold: 78,
    strongThreshold: 85,
    depthScale: 0.6,
  },
  {
    id: "powerRun",
    label: "Power Run",
    description: "Pound the ball with bruising backs, blocking tight ends, and road-grading linemen.",
    positions: ["RB", "OL", "TE"],
    positionBoost: { RB: 4.5, OL: 4, TE: 4 },
    traits: { runBlock: 0.4, strength: 0.35, elusiveness: 0.25 },
    traitWeight: 5.5,
    fitThreshold: 77,
    strongThreshold: 85,
    depthScale: 0.5,
  },
  {
    id: "franchiseQB",
    label: "Franchise QB",
    description: "Secure an elite starting quarterback early.",
    positions: ["QB"],
    positionBoost: { QB: 8 },
    traits: { accuracy: 0.45, throwPower: 0.35, awareness: 0.2 },
    traitWeight: 6,
    fitThreshold: 77,
    strongThreshold: 85,
    depthScale: 0,
  },
];

const DRAFT_THEME_BY_ID: Readonly<Record<DraftThemeId, DraftTheme>> = Object.fromEntries(DRAFT_THEMES.map((t) => [t.id, t])) as Record<DraftThemeId, DraftTheme>;

export function isDraftThemeId(v: unknown): v is DraftThemeId {
  return typeof v === "string" && Object.hasOwn(DRAFT_THEME_BY_ID, v);
}

export function draftThemeById(id: DraftThemeId): DraftTheme {
  return DRAFT_THEME_BY_ID[id];
}

/** Deduplicates and orders theme ids canonically, dropping unknown values. */
export function normalizeDraftThemes(ids: readonly string[] | undefined): DraftThemeId[] {
  if (ids === undefined || ids.length === 0) return [];
  const wanted = new Set<string>(ids);
  return DRAFT_THEME_IDS.filter((id) => wanted.has(id));
}

export interface ThemePlayer {
  readonly position: Position;
  readonly overall: number;
  readonly ratings?: Readonly<Record<string, number>> | undefined;
  readonly skills?: Readonly<Record<string, number>> | undefined;
}

/** Reads a base rating or position skill from a player, or undefined when absent. */
export function themePlayerStat(p: Pick<ThemePlayer, "ratings" | "skills">, key: string): number | undefined {
  const base = p.ratings?.[key];
  if (typeof base === "number") return base;
  const skill = p.skills?.[key];
  return typeof skill === "number" ? skill : undefined;
}

/** Weighted average of whichever of a theme's traits the player possesses (0..99), or null when none are present. */
export function themeTraitAverage(p: Pick<ThemePlayer, "ratings" | "skills">, theme: DraftTheme): number | null {
  let num = 0;
  let den = 0;
  for (const [key, weight] of Object.entries(theme.traits)) {
    const v = themePlayerStat(p, key);
    if (v === undefined) continue;
    num += v * weight;
    den += weight;
  }
  return den === 0 ? null : num / den;
}

const THEME_TRAIT_BASELINE = 72;
const THEME_TRAIT_SPAN = 20;

export interface ThemeScoreBonus {
  readonly bonus: number;
  readonly matchedTheme: DraftThemeId | null;
}

/**
 * Score bonus added to the user's auto-pick / auto-draft score for `p` given active themes and
 * how the roster would use him. Returns 0 when no themes are active, when the pick is an extra
 * past the target, or when the player fails a theme's primary trait floor (e.g. a slow WR for Fast WRs).
 */
export function draftThemeBonus(p: ThemePlayer, use: DraftUse, themes: readonly DraftThemeId[] | undefined): ThemeScoreBonus {
  if (themes === undefined || themes.length === 0 || use === "extra") return { bonus: 0, matchedTheme: null };
  let top = 0;
  let topId: DraftThemeId | null = null;
  let rest = 0;
  for (const id of themes) {
    const theme = DRAFT_THEME_BY_ID[id];
    if (theme === undefined || !theme.positions.includes(p.position)) continue;
    const scale = use === "starter" ? 1 : theme.depthScale;
    if (scale <= 0) continue;
    if (theme.primaryTrait !== undefined && theme.primaryMin !== undefined) {
      const pv = themePlayerStat(p, theme.primaryTrait);
      if (pv !== undefined && pv < theme.primaryMin) continue;
    }
    const traitAvg = themeTraitAverage(p, theme);
    const delta = traitAvg === null ? 0 : Math.max(0, (traitAvg - THEME_TRAIT_BASELINE) / THEME_TRAIT_SPAN);
    const raw = ((theme.positionBoost[p.position] ?? 0) + theme.traitWeight * delta) * scale;
    if (raw <= 0) continue;
    if (raw > top) {
      rest += top;
      top = raw;
      topId = id;
    } else {
      rest += raw;
    }
  }
  return { bonus: top + rest * 0.25, matchedTheme: topId };
}

export interface ThemeFitMatch {
  readonly themeId: DraftThemeId;
  readonly label: string;
  readonly strong: boolean;
  readonly traitAvg: number;
  /** Up to two defining traits on this player, e.g. [{ key: "speed", value: 95 }]. */
  readonly highlights: readonly { readonly key: string; readonly value: number }[];
}

export interface ThemeFitSummary {
  readonly matches: readonly ThemeFitMatch[];
  readonly strong: boolean;
  /** Sort score: matching players rank ahead of non-matching ones, ordered by strength of fit and overall. */
  readonly score: number;
}

/** Evaluates how well a player fits the currently selected draft themes for board badges, sorting, and detail text. */
export function evaluateThemeFit(p: ThemePlayer, themes: readonly DraftThemeId[] | undefined): ThemeFitSummary | null {
  if (themes === undefined || themes.length === 0) return null;
  const matches: ThemeFitMatch[] = [];
  let bestScore = 0;
  for (const id of themes) {
    const theme = DRAFT_THEME_BY_ID[id];
    if (theme === undefined || !theme.positions.includes(p.position)) continue;
    const traitAvg = themeTraitAverage(p, theme);
    if (traitAvg === null) continue;
    const primaryVal = theme.primaryTrait === undefined ? undefined : themePlayerStat(p, theme.primaryTrait);
    if (theme.primaryMin !== undefined && primaryVal !== undefined && primaryVal < theme.primaryMin) continue;
    if (traitAvg < theme.fitThreshold) continue;
    const strong = traitAvg >= theme.strongThreshold && (primaryVal === undefined || primaryVal >= theme.strongThreshold);
    const present = Object.entries(theme.traits)
      .map(([key, weight]) => ({ key, weight, value: themePlayerStat(p, key) }))
      .filter((x): x is { key: string; weight: number; value: number } => x.value !== undefined)
      .sort((a, b) => (a.key === theme.primaryTrait ? -1 : b.key === theme.primaryTrait ? 1 : b.weight - a.weight || b.value - a.value));
    matches.push({
      themeId: id,
      label: theme.label,
      strong,
      traitAvg,
      highlights: present.slice(0, 2).map(({ key, value }) => ({ key, value })),
    });
    const s = (strong ? 200 : 100) + traitAvg * 0.6 + p.overall * 0.4;
    if (s > bestScore) bestScore = s;
  }
  if (matches.length === 0) return null;
  return { matches, strong: matches.some((m) => m.strong), score: bestScore + (matches.length - 1) * 5 };
}
