// Types for the coordinators (data/coach/staff.json) and the recommender (data/recommend), M3
// (docs/specs/m3-recommendations.md). Plain types only, no zod, so packages/sim can import them. The
// zod schemas live in recommend-schema.ts. Not re-exported through types.ts: that file is in the
// calibration import graph.

import type { Names, RatingsConfig } from "./engine";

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
