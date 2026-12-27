// Types for the play engine's data files (data/engine, data/players) and for players. Plain
// types only, no zod, so packages/sim can import them. The zod schemas that produce these live
// in engine-schema.ts. docs/MODEL.md says which parts are fitted, designed or mixed.

import type { CallerData, Dimension, Level } from "./caller";
import type { RuleSet } from "./rules";

// ---------------------------------------------------------------- players

export const BASE_RATINGS = ["speed", "strength", "agility", "awareness"] as const;
export type BaseRating = (typeof BASE_RATINGS)[number];

export const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"] as const;
export type Position = (typeof POSITIONS)[number];

/** Position skills by position. Every player has the four base ratings plus these. */
export const POSITION_SKILLS = {
  QB: ["throwPower", "accuracy"],
  RB: ["ballSecurity", "elusiveness"],
  WR: ["hands", "routeRunning"],
  TE: ["hands", "routeRunning", "runBlock"],
  OL: ["passBlock", "runBlock"],
  DL: ["passRush", "runStop"],
  LB: ["tackling", "coverage"],
  CB: ["coverage", "ballSkills"],
  S: ["coverage", "ballSkills"],
  K: ["kickPower", "kickAccuracy"],
  P: ["kickPower", "kickAccuracy"],
} as const satisfies Readonly<Record<Position, readonly string[]>>;

/** Version 2 (M2 milestone A) adds `number`. Version 1 pools migrate by seed (sim: migrateTeamPool). */
export const PLAYER_SCHEMA_VERSION = 2;

export interface Player {
  readonly schemaVersion: number;
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  /** Jersey number: unique within the team, allowed for the position by the rule set (jerseyNumbers). */
  readonly number: number;
  /** Integers 0 to 99. */
  readonly ratings: Readonly<Record<BaseRating, number>>;
  /** The position's skills (POSITION_SKILLS), integers 0 to 99. */
  readonly skills: Readonly<Record<string, number>>;
}

/** Whether the rule set lets a player at `position` wear `n` (Rule 5-1-2, rules.jerseyNumbers). */
export function jerseyNumberAllowed(rules: Pick<RuleSet, "jerseyNumbers">, position: string, n: number): boolean {
  return Number.isInteger(n) && (rules.jerseyNumbers[position] ?? []).some(([a, b]) => n >= a && n <= b);
}

/** One team's players. Order within a position is the order slots are filled (M1 has no depth chart). */
export interface TeamPool {
  readonly schemaVersion: number;
  readonly name: string;
  readonly players: readonly Player[];
}

// ---------------------------------------------------------------- designed: personnel

export type Slots = Readonly<Partial<Record<Position, number>>>;

export interface Personnel {
  readonly schemaVersion: number;
  readonly designed: true;
  readonly positions: readonly Position[];
  /** Offense on the field by formation. */
  readonly offense: Readonly<Record<string, Slots>>;
  /** Kicking units: punt, fieldGoal, extraPoint, kickoff. */
  readonly kick: Readonly<Record<string, Slots>>;
  /** Defense on the field by package. */
  readonly packages: Readonly<Record<string, Slots>>;
  readonly presetPackage: Readonly<Record<string, string>>;
}

// ---------------------------------------------------------------- designed: who made the play (M2 B)

/** A role's share by position, before the split across that position's on-field slots. */
export type PositionShares = Readonly<Partial<Record<Position, number>>>;

export interface ParticipantRole {
  /** The side whose on-field players are the candidates: the snapping (kicking) team or the other one. */
  readonly side: "offense" | "defense";
  /** Shares by the play's leaf (a run or pass call). */
  readonly byLeaf?: Readonly<Record<string, PositionShares>>;
  /** Shares by the drawn class. */
  readonly byClass?: Readonly<Record<string, PositionShares>>;
  /** Shares by the receiving unit (returners). */
  readonly byUnit?: Readonly<Record<string, PositionShares>>;
  /** Shares when no other table has an entry. */
  readonly flat?: PositionShares;
  /** Positions used, equally, when no position with a share is on the field. */
  readonly fallback?: readonly Position[];
}

export interface ParticipantTilt {
  readonly role: string;
  /** Drawn classes the tilt applies to; "*" for every class. */
  readonly classes: readonly string[];
  readonly rating: string;
  /** Weight x exp(coef x (rating - center)). */
  readonly coef: number;
}

/** Slot -> yards from the middle of the field in the snapping or kicking team's frame; negative is its left. */
export type SlotXs = Readonly<Record<string, number>>;

/** Where every slot lines up across the field: the x of data/ui/templates.json's alignment tables, same keys (a test holds them equal). */
export interface LateralAlignment {
  readonly offense: Readonly<Record<string, SlotXs>>;
  readonly kick: Readonly<Record<string, SlotXs>>;
  /** By package; a preset in presetAlignment lists its own eleven. */
  readonly defense: Readonly<Record<string, SlotXs>>;
  readonly presetAlignment: Readonly<Record<string, SlotXs>>;
  /** The unit facing a kick unit. */
  readonly returnUnits: Readonly<Record<string, SlotXs>>;
}

/** Where the ball goes across the field, by kind of play (same frame). Where the animation puts it. */
export interface BallPoint {
  /** Formation -> the side an outside run goes to: -1 left, 1 right. */
  readonly strong: Readonly<Record<string, -1 | 1>>;
  /** Run leaf -> yards toward the strong side; a run the QB carries uses qbRun. */
  readonly run: Readonly<Record<string, number>>;
  readonly qbRun: number;
  readonly scramble: number;
  readonly sack: number;
  readonly interception: number;
  readonly kickoff: number;
  readonly punt: number;
  /** Formation -> pass leaf -> target slot -> the catch. */
  readonly completion: Readonly<Record<string, Readonly<Record<string, SlotXs>>>>;
}

/** Kinds of play the distance weight is set for: a back's run by its leaf, any run the QB carries, and return, a tackle after a turnover. */
export const REACH_KINDS = ["insideRun", "outsideRun", "qbRun", "scramble", "completion", "return", "kickoff", "punt"] as const;
export type ReachKind = (typeof REACH_KINDS)[number];

export interface Reach {
  /** A tackler's weight falls by e for every this many yards between his alignment and the ball. */
  readonly scaleYards: number;
  /** Drawn class ("*" for any other) -> position -> factor that keeps the position's share of the tackles near its designed one (default 1). */
  readonly positionWeights: Readonly<Record<string, PositionShares>>;
}

/** data/engine/participants.json (designed). docs/MODEL.md, "Who made the play". */
export interface ParticipantsConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  readonly center: number;
  /** The receiving team's units on kicks: kickoff return and punt return. */
  readonly returnUnits: Readonly<Record<string, Slots>>;
  /** Play kind -> the receiving unit on the field (other kicks keep the defense package). */
  readonly receivingUnit: Readonly<Record<string, string>>;
  /** Position -> relative weight of its first, second, ... on-field slot (default all 1). */
  readonly slotWeights: Readonly<Partial<Record<Position, readonly number[]>>>;
  readonly roles: Readonly<Record<string, ParticipantRole>>;
  readonly tilts: readonly ParticipantTilt[];
  /** Fouls on a pass that leave the pass with no target (intentional grounding). */
  readonly noTarget: readonly string[];
  /** Penalty id -> the positions that may commit it, by the side that fouled. */
  readonly foulers: Readonly<Record<string, Readonly<Partial<Record<"offense" | "defense", readonly Position[]>>>>>;
  readonly alignment: LateralAlignment;
  readonly ballPoint: BallPoint;
  /** The distance weight of the tackler-type roles, by kind of play. */
  readonly reach: Readonly<Record<ReachKind, Reach>>;
}

// ---------------------------------------------------------------- designed: standout plays (M2 F)

export type StandoutKindId = "breakawayRun" | "bigCatch" | "deepBall" | "sack" | "pick" | "longKick";

export interface StandoutKind {
  readonly id: StandoutKindId;
  /** The participants role the elite player must be credited with. */
  readonly role: "ballCarrier" | "target" | "passer" | "sacker" | "interceptor" | "kicker";
  readonly positions: readonly Position[];
  /** Elite on any of these (card rating at or above the threshold); the highest is the one shown. */
  readonly ratings: readonly string[];
  /** The class family the kind's class is in: run, pass, or fieldGoal. */
  readonly family: string;
  readonly class: string;
  /** The calls the kind applies to; absent: every call of the family. */
  readonly leaves?: readonly string[];
  /** Field goals only: the kind applies from this distance on. */
  readonly minDistance?: number;
  /** An elite player's multiplier on the class, before his share and the centering. */
  readonly multiplier: number;
}

/** data/engine/standouts.json (designed, centered). docs/MODEL.md, "Standout plays". */
export interface StandoutsConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Whether the game (prepareGame) plays with standouts. createEngine alone does not. */
  readonly enabled: boolean;
  readonly threshold: number;
  /** In order: when two kinds raised the class drawn and both players could be credited, the first listed is the play's standout. */
  readonly kinds: readonly StandoutKind[];
  /** Per kind: the factor every applicable play's raw factor is multiplied by, so its mean is 1. */
  readonly centering: Readonly<Record<StandoutKindId, number>>;
}

// ---------------------------------------------------------------- fitted: close calls (M2 G)

/** data/game/challenges.json, the parts the engine reads: per kind, how often a ruled play is a close call and how often a review reverses it. */
export interface CloseCallRates {
  readonly kinds: Readonly<Record<string, { readonly reviewPer1000000: number; readonly reversalPer10000: number }>>;
}

// ---------------------------------------------------------------- designed: ratings

export interface RatingInput {
  readonly side: "offense" | "defense";
  readonly position: Position;
  /** A base rating or one of the position's skills. */
  readonly rating: string;
  /** Log multiplier per rating point of the on-field average's distance from league average. */
  readonly coef: number;
}

export type EffectTarget =
  | { readonly kind: "class"; readonly families: readonly string[]; readonly leaves?: readonly string[]; readonly classes: readonly string[]; readonly maxYardsToGo?: number }
  | { readonly kind: "penalty"; readonly penalties: readonly string[] }
  | { readonly kind: "punt"; readonly classes: readonly string[] }
  | { readonly kind: "fieldGoal"; readonly classes: readonly string[]; readonly minDistance?: number }
  | { readonly kind: "extraPoint"; readonly classes: readonly string[] }
  | { readonly kind: "kickoff"; readonly classes: readonly string[] };

export interface RatingEffect {
  readonly id: string;
  readonly label: string;
  readonly target: EffectTarget;
  readonly inputs: readonly RatingInput[];
  /** Bounds on the multiplier. */
  readonly min: number;
  readonly max: number;
}

export interface CurvePoint {
  /** Percentile within position, 0 to 1. */
  readonly p: number;
  readonly rating: number;
}

export interface RatingsConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Percentile within position to a 0-99 rating. Piecewise linear, increasing. */
  readonly curve: readonly CurvePoint[];
  /** Which ratings come from a combine measurement (mixed) and which are designed. */
  readonly measured: Readonly<Record<string, { readonly drills: readonly string[]; readonly lowerIsBetter: readonly boolean[]; readonly drillWeights: readonly number[] }>>;
  readonly effects: readonly RatingEffect[];
  /** D6: the smallest relative change a rating must cause, p10 to p90, on one player. */
  readonly minRelativeEffect: number;
}

// ---------------------------------------------------------------- generated: distributions

export interface RatingDistribution {
  readonly source: "measured" | "designed";
  readonly mean: number;
  readonly p10: number;
  readonly p50: number;
  readonly p90: number;
}

export interface DrillTable {
  /** Measurement at the file's `percentiles` (5% to 95%) within position, each the mean of five players' results. */
  readonly cuts: readonly number[];
  readonly n: number;
}

export interface Distributions {
  readonly generated: true;
  readonly schemaVersion: number;
  readonly ratingsHash: string;
  readonly draftClasses: { readonly from: number; readonly to: number };
  /** The percentile (0 to 1) of each drill cut point. */
  readonly percentiles: readonly number[];
  /** Position -> rating -> distribution of the 0-99 rating. */
  readonly ratings: Readonly<Record<string, Readonly<Record<string, RatingDistribution>>>>;
  /** Position -> drill -> percentile cut points of the measurement. */
  readonly drills: Readonly<Record<string, Readonly<Record<string, DrillTable>>>>;
}

export interface Names {
  readonly designed: true;
  readonly first: readonly string[];
  readonly last: readonly string[];
}

// ---------------------------------------------------------------- generated: baseline tables

export interface FamilyDef {
  readonly leaves: readonly string[];
  readonly classes: readonly string[];
}

export interface BaselineScrimmage {
  readonly generated: true;
  readonly configHash: string;
  readonly seasons: readonly number[];
  readonly families: Readonly<Record<string, FamilyDef>>;
  readonly levels: readonly Level[];
  /** Per level: cell key -> class weights (summing to 10,000) then the cell's yards percentile. */
  readonly cells: readonly Readonly<Record<string, readonly number[]>>[];
  readonly poolLevels: readonly Level[];
  /** Fields of one pooled play, followed by its integer weight. */
  readonly poolFields: readonly string[];
  readonly pools: readonly Readonly<Record<string, readonly number[]>>[];
  /** Group -> class -> weights for seconds minSeconds..maxSeconds ("*" is the whole group). */
  readonly durations: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>;
  readonly twoPoint: Readonly<
    Record<string, { readonly source: string; readonly plays: number; readonly weights: readonly number[]; readonly pools: Readonly<Record<string, readonly number[]>> }>
  >;
  readonly clock: Readonly<Record<string, { readonly fields: readonly string[]; readonly tuples: readonly number[]; readonly plays: number }>>;
}

export interface BaselineSpecial {
  readonly generated: true;
  readonly configHash: string;
  readonly punts: {
    readonly classes: readonly string[];
    readonly levels: readonly Level[];
    readonly poolLevels: readonly Level[];
    readonly fields: readonly string[];
    readonly cells: readonly Readonly<Record<string, readonly number[]>>[];
    readonly pools: readonly Readonly<Record<string, readonly number[]>>[];
    readonly durations: Readonly<Record<string, readonly number[]>>;
  };
  readonly fieldGoals: {
    readonly minDistance: number;
    readonly maxDistance: number;
    readonly capAt: number;
    /** Make probability x 10,000 among unblocked kicks, minDistance..maxDistance. */
    readonly makePer10000: readonly number[];
    readonly bands: readonly { readonly label: string; readonly min: number; readonly max: number }[];
    readonly blockPer10000: readonly number[];
    /** Yards from the line of scrimmage back to the kick spot. */
    readonly kickDepth: number;
    readonly blockedPool: { readonly fields: readonly string[]; readonly tuples: readonly number[] };
    readonly durations: Readonly<Record<string, readonly number[]>>;
  };
  readonly extraPoints: { readonly classes: readonly string[]; readonly weights: readonly number[] };
}

export interface BaselinePenalties {
  readonly generated: true;
  readonly configHash: string;
  /** Rule set ids in the order of every rate array. */
  readonly ids: readonly string[];
  readonly levels: readonly Level[];
  /** Family -> per level: cell key -> rate per 1,000,000 snaps for each id. */
  readonly families: Readonly<Record<string, readonly Readonly<Record<string, readonly number[]>>[]>>;
  readonly doublePer1000000: number;
  /** For fouls either team can commit: share committed by the offense, per 10,000. */
  readonly offenseSharePer10000: Readonly<Record<string, number>>;
  readonly dpiYards: { readonly min: number; readonly max: number; readonly weights: readonly number[] };
}

// ---------------------------------------------------------------- designed: engine config

export interface PairingRule {
  readonly pairs: "noPlay" | "sampled" | "incompletePass";
  readonly families: readonly string[];
  readonly spot?: "fitted" | "passer";
  readonly passerDepth?: number;
  readonly onlyWhenBallDeadInField?: boolean;
}

export interface EngineConfig {
  readonly version: number;
  readonly designed: true;
  readonly dimensions: Readonly<Record<string, Dimension>>;
  readonly families: Readonly<Record<string, FamilyDef>>;
  readonly punts: { readonly classes: readonly string[]; readonly blockedEndBehindLine: number };
  readonly fieldGoals: { readonly blockedEndBehindLine: number };
  readonly durations: { readonly minSeconds: number; readonly maxSeconds: number };
  readonly fluke: { readonly classProbabilityBelow: number; readonly yardsPercentile: number };
  readonly penalties: { readonly pairing: Readonly<Record<string, PairingRule | string>>; readonly notOnScrambles?: readonly string[] };
}

// ---------------------------------------------------------------- designed: kickoffs

export interface Weighted {
  readonly value: number;
  readonly w: number;
}

export interface KickoffOutcomes {
  /** Classes in order with weights: touchbackEndZone, touchbackLandingZone, short, outOfBounds, fairCatch, returned, returnTD, kickersRecover. */
  readonly classes: readonly string[];
  readonly weights: readonly number[];
  /** Receiving team's own yard line where a return ends. */
  readonly returnEnd: readonly Weighted[];
  /** Receiving team's own yard line of a fair catch. */
  readonly fairCatchAt: readonly Weighted[];
  /** Receiving team's own yard line where the kickers recover a live kick. */
  readonly kickersRecoverAt: readonly Weighted[];
  readonly returnSeconds: readonly Weighted[];
}

export interface KickoffTable {
  readonly version: number;
  readonly designed: true;
  readonly tunedTo: number;
  readonly kickoff: KickoffOutcomes;
  readonly safetyKick: KickoffOutcomes;
  readonly onside: {
    readonly recover: number;
    readonly outOfBounds: number;
    /** Yards past the kick spot where a recovered onside kick is dead. */
    readonly kickersAt: readonly Weighted[];
    readonly receiversAt: readonly Weighted[];
    readonly seconds: readonly Weighted[];
  };
  /** Rate per 1,000,000 kickoffs. */
  readonly fouls: Readonly<Record<string, number>>;
}

// ---------------------------------------------------------------- matchup

export interface MatchupCentered {
  readonly generated: true;
  readonly matchupHash: string;
  readonly configHash: string;
  /** leaf -> preset -> multiplier per class of the leaf's family. */
  readonly matchup: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>;
  /** leaf -> formation -> package -> multiplier per class. */
  readonly formation: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>>>;
}

// ---------------------------------------------------------------- designed: why sentences

/** Every trace factor the engine records and the fields a why template slot may bind to (E3). */
export const TRACE_FIELDS = {
  // M2 milestone B: the players a play names, one entry per role present (detail.participants).
  passer: ["id", "number", "name"],
  target: ["id", "number", "name"],
  receiver: ["id", "number", "name"],
  ballCarrier: ["id", "number", "name"],
  tackler: ["id", "number", "name"],
  sacker: ["id", "number", "name"],
  interceptor: ["id", "number", "name"],
  fumbleForcer: ["id", "number", "name"],
  fumbleRecoverer: ["id", "number", "name"],
  kicker: ["id", "number", "name"],
  punter: ["id", "number", "name"],
  returner: ["id", "number", "name"],
  /** One per foul, in the order of the play's fouls. */
  fouler: ["id", "number", "name", "penalty"],
  /**
   * M2 milestone F: the elite player credited on a class his standout factor raised (applied
   * factor above 1). A candidate: the loop makes it a standout only if the play stands.
   */
  standoutCandidate: ["player", "number", "name", "rating", "ratingLabel", "value", "kind", "applied"],
  /** M2 G: the close call a reversal undid, for the reversed line. */
  review: ["kind", "question"],
  /** The loop's final standout (GameEvent `standout`), the slots of the standout why line. */
  standout: ["player", "number", "name", "rating", "ratingLabel", "value", "kind", "applied"],
  call: ["label", "leaf", "kind"],
  cell: ["family", "level", "key"],
  class: ["name", "label", "basePct", "pct"],
  matchup: ["preset", "presetLabel", "class", "multiplier"],
  formation: ["formation", "formationLabel", "package", "packageLabel", "class", "multiplier"],
  rating: ["effect", "label", "class", "multiplier"],
  penalty: ["id", "label", "side"],
  fluke: ["reason", "what", "pctile"],
  special: ["event", "gross"],
  fieldGoal: ["distance", "pct"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export interface WhyTemplate {
  readonly id: string;
  /** The trace factor this template explains (the dominant factor, or "fluke"). */
  readonly when: string;
  /** Optional: only for these play kinds. */
  readonly kinds?: readonly string[];
  /** Text with {factor.field} slots: the detail line (detail.why), with the numbers. */
  readonly text: string;
  /**
   * M2 milestone D: the plain-words headline (detail.headline) the game shows, with the same slot
   * rules: no multipliers, percentages or raw ids; it may name players from the role entries.
   */
  readonly headline: string;
  /** Fixed factor phrases in the text, by the factor they name (E2). */
  readonly factors: readonly string[];
  /** Step 5c G1: only for this case of `when` (matchup: up or down; fluke: its reason; baseline: common or plain). */
  readonly variant?: string;
}

export interface WhyTemplates {
  readonly version: number;
  readonly designed: true;
  /** Below this absolute log multiplier no factor is dominant (the baseline template). */
  readonly minLogEffect: number;
  /** Step 5c G1 (designed): the baseline line says "common" only at this class share or more, in percent. */
  readonly commonAtLeastPct?: number;
  /** Tie order for the dominant factor. */
  readonly order: readonly string[];
  readonly labels: Readonly<Record<string, string>>;
  readonly templates: readonly WhyTemplate[];
}

// ---------------------------------------------------------------- everything the engine needs

export interface EngineData {
  readonly rules: RuleSet;
  readonly caller: CallerData;
  readonly config: EngineConfig;
  readonly scrimmage: BaselineScrimmage;
  readonly special: BaselineSpecial;
  readonly penalties: BaselinePenalties;
  readonly kickoff: KickoffTable;
  readonly matchup: MatchupCentered;
  readonly personnel: Personnel;
  /** M2 milestone B: who made the play (designed). */
  readonly participants: ParticipantsConfig;
  /** M2 milestone F: standout plays (designed, centered). */
  readonly standouts: StandoutsConfig;
  /** M2 milestone G: close-call and reversal rates (fitted, data/game/challenges.json). */
  readonly closeCalls: CloseCallRates;
  readonly ratings: RatingsConfig;
  readonly distributions: Distributions;
  readonly names: Names;
  readonly why: WhyTemplates;
}
