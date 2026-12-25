// Types for the coordinators and their styles (data/coach/staff.json, docs/specs/m3-recommendations.md,
// milestone A). Designed, not fitted. Plain types only, no zod, so packages/sim can import them; the
// zod schema is in coach-schema.ts. Not re-exported through types.ts: that file is in the calibration
// import graph.

import type { Names, RatingsConfig } from "./engine";

/** What a coordinator is rated on, 0 to 99, in the order the ratings are drawn. */
export const COACH_RATINGS = ["playCalling", "scouting", "gameManagement"] as const;
export type CoachRating = (typeof COACH_RATINGS)[number];

export const STYLE_STEPS = [-2, -1, 0, 1, 2] as const;
export type StyleStep = (typeof STYLE_STEPS)[number];

/** Style axes by role, in the order the steps are drawn. Negative is run, cautious, slow, coverage. */
export const OFFENSE_AXES = ["passLean", "fourthDown", "tempo"] as const;
export type OffenseAxis = (typeof OFFENSE_AXES)[number];
export const DEFENSE_AXES = ["blitzLean"] as const;
export type DefenseAxis = (typeof DEFENSE_AXES)[number];

/** The axes that tilt the caller's shares. Tempo does not. */
export const TILT_AXES = ["passLean", "fourthDown", "blitzLean"] as const;
export type TiltAxis = (typeof TILT_AXES)[number];

export type OffenseStyle = Readonly<Record<OffenseAxis, StyleStep>>;
export type DefenseStyle = Readonly<Record<DefenseAxis, StyleStep>>;

export interface Coordinator<Role extends "offense" | "defense", Style> {
  readonly role: Role;
  readonly name: string;
  readonly ratings: Readonly<Record<CoachRating, number>>;
  readonly style: Style;
}
export type OffensiveCoordinator = Coordinator<"offense", OffenseStyle>;
export type DefensiveCoordinator = Coordinator<"defense", DefenseStyle>;

export interface TeamStaff {
  readonly offense: OffensiveCoordinator;
  readonly defense: DefensiveCoordinator;
}

export interface StyleAxisConfig {
  readonly label: string;
  /** The words for each step. */
  readonly steps: Readonly<Record<StyleStep, string>>;
}

/** data/coach/staff.json. */
export interface StaffConfig {
  readonly schemaVersion: 1;
  readonly designed: true;
  readonly note: string;
  /** Milestone H: whether AI teams call with their styles. The tilt functions do not read it. */
  readonly enabled: boolean;
  /** Rating id to its label. */
  readonly ratings: Readonly<Record<CoachRating, string>>;
  readonly offense: Readonly<Record<OffenseAxis, StyleAxisConfig>>;
  readonly defense: Readonly<Record<DefenseAxis, StyleAxisConfig>>;
  /** The chance of each step on every axis. Symmetric, sums to 1. */
  readonly stepWeights: Readonly<Record<StyleStep, number>>;
  /** Log odds per style step. */
  readonly tiltPerStep: Readonly<Record<TiltAxis, number>>;
  /** Log odds added to every step but 0, smaller in size than one step (milestone H writes it). */
  readonly centering: Readonly<Record<TiltAxis, number>>;
  /** The defense presets `blitzLean` moves toward or away from. */
  readonly blitzPresets: readonly string[];
}

/** What `staffFor` reads: the staff file, plus the players' rating curve and names. */
export interface StaffData {
  readonly staff: StaffConfig;
  readonly curve: RatingsConfig["curve"];
  readonly names: Pick<Names, "first" | "last">;
}
