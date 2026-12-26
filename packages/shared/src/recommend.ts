// Types for the coordinators (data/coach/staff.json) and the recommender (data/recommend), M3
// (docs/specs/m3-recommendations.md). Plain types only, no zod, so packages/sim can import them. The
// zod schemas live in recommend-schema.ts. Not re-exported through types.ts: that file is in the
// calibration import graph.

import type { Names, Position, RatingsConfig, StandoutKindId } from "./engine";
import type { GameData } from "./game";

// ---------------------------------------------------------------- designed: coordinators (milestone A)

export const COORDINATOR_RATINGS = ["playCalling", "scouting", "gameManagement"] as const;
export type CoordinatorRating = (typeof COORDINATOR_RATINGS)[number];

export const STYLE_STEPS = [-2, -1, 0, 1, 2] as const;
export type StyleStep = (typeof STYLE_STEPS)[number];

export const OFFENSE_AXES = ["passLean", "fourthDown", "tempo"] as const;
export const DEFENSE_AXES = ["blitzLean"] as const;
export type OffenseStyle = Readonly<Record<(typeof OFFENSE_AXES)[number], StyleStep>>;
export type DefenseStyle = Readonly<Record<(typeof DEFENSE_AXES)[number], StyleStep>>;

interface CoordinatorBase {
  readonly name: string;
  /** Integers 0 to 99. */
  readonly ratings: Readonly<Record<CoordinatorRating, number>>;
}
export type OffenseCoordinator = CoordinatorBase & { readonly role: "offense"; readonly style: OffenseStyle };
export type DefenseCoordinator = CoordinatorBase & { readonly role: "defense"; readonly style: DefenseStyle };

/** One team's coordinators. */
export interface Staff {
  readonly offense: OffenseCoordinator;
  readonly defense: DefenseCoordinator;
}

export interface StyleAxis {
  readonly side: "offense" | "defense";
  readonly label: string;
  /** One label per step, in the order of `steps`. */
  readonly steps: readonly string[];
}
/** An axis that moves call shares: log odds per step. */
export type TiltedAxis = StyleAxis & { readonly tiltPerStep: number };

/** data/coach/staff.json (designed). */
export interface StaffConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Whether AI teams call through their styles. */
  readonly enabled: boolean;
  readonly ratings: readonly { readonly id: CoordinatorRating; readonly label: string }[];
  readonly steps: readonly StyleStep[];
  /** Chance of each step, in the order of `steps`. Symmetric, sums to 1. */
  readonly stepWeights: readonly number[];
  readonly axes: {
    readonly passLean: TiltedAxis;
    readonly fourthDown: TiltedAxis;
    readonly tempo: StyleAxis;
    readonly blitzLean: TiltedAxis;
  };
}

/** What the coordinator generator reads: its config, the players' rating curve and the name lists. */
export interface StaffData {
  readonly staff: StaffConfig;
  readonly ratings: Pick<RatingsConfig, "curve">;
  readonly names: Pick<Names, "first" | "last">;
}

// ---------------------------------------------------------------- designed: pre-registered checks

/** data/recommend/check.json (designed, pre-registered). Read by the checks only, never by the sim. */
export interface RecommendCheck {
  readonly schemaVersion: number;
  readonly designed: true;
  /** B2: the recommender's expected value against the mean of `draws` engine draws, in points. */
  readonly valueParity: { readonly seed: number; readonly draws: number; readonly tolerance: number };
}

// ---------------------------------------------------------------- designed: the recommender (milestone C)

export interface CallGroup {
  readonly id: string;
  readonly label: string;
  /** Offense leaves or defense presets. */
  readonly calls: readonly string[];
}

export interface SituationClass {
  readonly id: string;
  readonly label: string;
  readonly downs: readonly number[];
  /** Yards to go, first and last, both included. */
  readonly distance: readonly [number, number];
}

/** A number that runs in a straight line with a coordinator rating from 0 to 99. */
export interface RatingLine {
  readonly at0: number;
  readonly at99: number;
}

/** data/recommend/config.json (designed). */
export interface RecommendConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Every run and pass leaf and every preset, each in exactly one group. */
  readonly groups: { readonly offense: readonly CallGroup[]; readonly defense: readonly CallGroup[] };
  /** Every down and distance, in exactly one class. */
  readonly classes: readonly SituationClass[];
  /** k by Scouting: how many expected calls a tendency has to outweigh. */
  readonly pseudoCount: RatingLine;
  /** The share of a known style accounted for, by Scouting. */
  readonly styleKnowledge: RatingLine;
}

// ---------------------------------------------------------------- designed: reasons (data/recommend/reasons.json)

/** Whose, from the side being advised. */
export type Whose = "mine" | "theirs";

/** A player as a reason names him, so the app can check him against the rosters. */
export interface NamedPlayer {
  readonly side: Whose;
  readonly id: string;
  readonly name: string;
  readonly number: number;
  readonly position: Position;
}

/** One named part of a reason. Never a finished sentence: the app checks each part, then renders the template. */
export type ReasonPart =
  /** A call, unit, group or style by its id, with the data files' words for it. */
  | { readonly type: "label"; readonly id: string; readonly label: string }
  | { readonly type: "player"; readonly player: NamedPlayer }
  /** A player with the card rating that matters here. */
  | { readonly type: "rating"; readonly player: NamedPlayer; readonly rating: string; readonly label: string; readonly value: number }
  /** Position groups on one side. */
  | { readonly type: "positions"; readonly side: Whose; readonly positions: readonly Position[] }
  /** A fact from the game: snaps, timeouts. */
  | { readonly type: "count"; readonly value: number }
  /** An expected count, shown to the nearest whole number. */
  | { readonly type: "about"; readonly value: number }
  /** A share of real coaches' calls, 0 to 1. */
  | { readonly type: "share"; readonly value: number }
  /** Expected points. */
  | { readonly type: "points"; readonly value: number }
  /** Seconds on the game clock. */
  | { readonly type: "clock"; readonly seconds: number }
  /** The score from the advised side: positive when it leads. */
  | { readonly type: "margin"; readonly value: number };

/** A template with everything its text needs. */
export interface ReasonText {
  readonly template: ReasonTemplate;
  readonly parts: Readonly<Record<string, ReasonPart>>;
}

/** Every template and the placeholders its text may use. The schema holds data/recommend/reasons.json to this list. */
export const REASON_TEMPLATES = {
  "personnel.edge": ["strong", "weak", "leader"],
  "personnel.edgeAlone": ["strong", "leader"],
  "personnel.weakSpot": ["weak"],
  "personnel.standout": ["star"],
  "personnel.none.breakawayRun": ["whose"],
  "personnel.none.bigCatch": ["whose"],
  "personnel.none.sack": ["whose"],
  "personnel.none.pick": ["whose"],
  "personnel.none.longKick": ["whose"],
} as const satisfies Readonly<Record<string, readonly string[]>> & Readonly<Record<`personnel.none.${StandoutKindId}`, readonly string[]>>;
export type ReasonTemplate = keyof typeof REASON_TEMPLATES;

/** data/recommend/reasons.json (designed). */
export interface ReasonsConfig {
  readonly schemaVersion: number;
  readonly designed: true;
  /** Text with {placeholders}, each bound to a part of that name. */
  readonly templates: Readonly<Record<ReasonTemplate, string>>;
  readonly words: {
    /** "your" and "their", before a noun. */
    readonly possessive: Readonly<Record<Whose, string>>;
    /** "on your side" and "on their side". */
    readonly side: Readonly<Record<Whose, string>>;
    readonly positions: Readonly<Record<Position, string>>;
    /** Every rating a rating effect reads, in words. */
    readonly ratings: Readonly<Record<string, string>>;
  };
}

/** What the recommender reads. */
export interface RecommendData {
  /** The data the game is played with: the prepared kit's, standout centering included. */
  readonly game: GameData;
  readonly staff: StaffConfig;
  readonly config: RecommendConfig;
  readonly reasons: ReasonsConfig;
}
