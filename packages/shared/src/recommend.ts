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

/** Either coordinator. */
export type Coordinator = OffenseCoordinator | DefenseCoordinator;
export type StyleAxisId = (typeof OFFENSE_AXES)[number] | (typeof DEFENSE_AXES)[number];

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

/** The axes that move call shares. */
export const TILTED_AXES = ["passLean", "fourthDown", "blitzLean"] as const;
export type TiltedAxisId = (typeof TILTED_AXES)[number];
/** Log odds added to every style but the neutral one, so a league with styles calls as often as one without. */
export type StyleCentering = Readonly<Record<TiltedAxisId, number>>;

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
  /** From data/coach/centering.json, put here by the loaders. Without it nothing is centered. */
  readonly centering?: StyleCentering;
}

/** data/coach/centering.json, written by scripts/recommend/center-styles.ts (designed). */
export interface StyleCenteringFile {
  readonly schemaVersion: 1;
  readonly designed: true;
  readonly note: string;
  readonly centering: StyleCentering;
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
  /** E3: the same for punts and field goals. */
  readonly kickParity: { readonly seed: number; readonly draws: number; readonly tolerance: number };
  /** G2: the paired games of the two bots, and the band for the mean margin difference, in points a game. */
  readonly pairedGames: { readonly leagueSeed: number; readonly firstSeed: number; readonly games: number; readonly band: readonly [number, number] };
  /** G4: games per arm, the coordinator rating of each arm (rising), and how far the margin may fall from one to the next. */
  readonly ratingArms: { readonly leagueSeed: number; readonly firstSeed: number; readonly games: number; readonly ratings: readonly number[]; readonly slack: number };
  /** G7: the least number of requests timed and the most their median may take. */
  readonly perf: { readonly leagueSeed: number; readonly firstSeed: number; readonly requests: number; readonly budgetMs: number };
}

/**
 * data/recommend/style-check.json (designed, pre-registered): milestone H's checks. A file of its own,
 * since check.json's hash is part of milestone G's result.
 */
export interface StyleCheck {
  readonly schemaVersion: number;
  readonly designed: true;
  /** H2: games per in-sample league to fit the centering on, as many others to check it on, and how far each rate may move, in percentage points. */
  readonly centering: { readonly fitSeed: number; readonly checkSeed: number; readonly gamesPerLeague: number; readonly tolerance: number; readonly rounds: number };
  /** H4: games for each end of an axis, on the same seeds, and the least difference in percentage points between a +2 and a -2 team. */
  readonly visible: { readonly leagueSeed: number; readonly games: number; readonly axes: Readonly<Record<TiltedAxisId, { readonly firstSeed: number; readonly minimum: number }>> };
  /** H6: games against each opponent, on the same seeds for +2 and -2, the Scouting ratings, and the one that is gated. */
  readonly belief: { readonly leagueSeed: number; readonly games: number; readonly ratings: readonly number[]; readonly gated: number; readonly axes: Readonly<Record<"passLean" | "blitzLean", { readonly firstSeed: number }>> };
  /** H7: milestone G's games again with styles on. The band, the ratings and the slack are check.json's. */
  readonly pairedGames: { readonly leagueSeed: number; readonly firstSeed: number; readonly games: number };
  readonly ratingArms: { readonly leagueSeed: number; readonly firstSeed: number; readonly games: number };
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
  /** Most options in a list, and most of them of one play. */
  readonly listSize: number;
  readonly maxPerConcept: number;
  /** A call real coaches make less often than this here is not considered. */
  readonly minShare: number;
  /** Score per ln share and per expected point. */
  readonly weights: { readonly play: ScoreWeights; readonly decision: ScoreWeights };
  /** What an expected point counts for in each of the caller's `time5` bins: less when the clock matters more than points. */
  readonly timeScale: Readonly<Record<string, number>>;
  /** sigma of a coordinator's error, by the rating that judges the advice. */
  readonly error: RatingLine;
  /** Score per style step, for options within `window` of the best score before style. */
  readonly coachStyle: { readonly bonusPerStep: number; readonly window: number };
  /** Lead over the best other option, in score, from which an option is confidence 2 and 3. */
  readonly confidence: { readonly likes: number; readonly strong: number };
  /** The top two are a close call when they are nearer than this. */
  readonly closeCall: number;
  /** Size of a contribution, in score, from which a factor is strength 2 and 3. */
  readonly strength: { readonly clear: number; readonly strong: number };
  /** The late try chart puts its choice this far ahead, in score, of the other one. */
  readonly lateChartLead: number;
  readonly clock: {
    /** Advise a kneel with a second-half lead, a timeout, or a spike, from this fitted share on. */
    readonly kneelShare: number;
    readonly timeoutShare: number;
    readonly spikeShare: number;
    /** How much of the tempo window one style step adds or takes away. */
    readonly tempoWindowPerStep: number;
  };
}

export interface ScoreWeights {
  readonly situation: number;
  readonly value: number;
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
  /** Expected points above (positive) or below another option. */
  | { readonly type: "gap"; readonly points: number; readonly than: string; readonly label: string }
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
  "situation.top": [],
  "situation.other": ["top"],
  "matchup.good": ["theirs"],
  "matchup.bad": ["theirs"],
  "opponentStyle.lean": ["lean"],
  "opponentTendency.count": ["situation", "group", "called", "snaps", "expected"],
  "personnel.better": [],
  "personnel.worse": [],
  "availability.replaced": ["out", "in"],
  "availability.unitLost": ["out", "unit"],
  "coachStyle.lean": ["coach", "lean"],
  "decision.common": ["share", "gap"],
  "decision.value": ["share", "gap"],
  "decision.style": ["coach", "lean", "share", "gap"],
  "decision.chart": ["margin", "clock", "share", "gap"],
  "decision.commonEven": ["share", "rival"],
  "decision.valueEven": ["share", "rival"],
  "decision.styleEven": ["coach", "lean", "share", "rival"],
  "decision.chartEven": ["margin", "clock", "share", "rival"],
  "decision.only": ["share"],
  "clock.kneel": ["margin", "clock"],
  "clock.kneelShare": ["share"],
  "clock.spike": ["share"],
  "clock.timeout": ["share"],
  "clock.hurryUp": ["margin", "clock"],
  "clock.runClock": ["margin", "clock"],
  "personnel.edge": ["strong", "weak", "leader"],
  "personnel.edgeAlone": ["strong", "leader"],
  "personnel.weakSpot": ["weak"],
  "personnel.standout": ["star"],
  "personnel.none.breakawayRun": ["whose"],
  "personnel.none.bigCatch": ["whose"],
  "personnel.none.deepBall": ["whose"],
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
    /** How a coordinator with each step of an axis calls, in the order of STYLE_STEPS. */
    readonly styles: Readonly<Record<StyleAxisId, readonly string[]>>;
    readonly decisions: Readonly<Record<DecisionId, string>>;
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

// ---------------------------------------------------------------- what the recommender returns

/**
 * What a factor rests on: `fitted` on real plays, `designed` on tables and rules made for the game,
 * `mixed` on both. The matchup table is designed.
 */
export const FACTOR_LABELS = {
  situation: "fitted",
  matchup: "designed",
  opponentStyle: "designed",
  opponentTendency: "mixed",
  personnel: "designed",
  availability: "designed",
  coachStyle: "designed",
  expectedPoints: "mixed",
  lateChart: "designed",
} as const satisfies Readonly<Record<string, "fitted" | "designed" | "mixed">>;
export type RecommendFactor = keyof typeof FACTOR_LABELS;

/** The call an option stands for, as the engine takes it. */
export type RecommendedCall =
  | { readonly side: "offense"; readonly call: string; readonly formation?: string; readonly twoPointPlay?: string }
  | { readonly side: "defense"; readonly call: string };

/** A run or pass with its formation. */
export interface PlayAndFormation {
  readonly play: string;
  readonly formation: string;
}

/** A player and the card rating that counts here. */
export interface LeadPlayer extends NamedPlayer {
  readonly rating: string;
  readonly value: number;
}

/** One rating an effect reads from one position group, averaged over the group as its cards show it. */
export interface RatingGroup {
  readonly position: Position;
  readonly rating: string;
  readonly average: number;
}

interface PersonnelRowBase {
  readonly id: string;
  /** The outcome classes it makes more or less likely, and by how much. */
  readonly classes: readonly string[];
  readonly multiplier: number;
  /** Expected points for the side being advised. Positive helps it. */
  readonly points: number;
}
export type PersonnelRow =
  | (PersonnelRowBase & { readonly kind: "effect"; readonly label: string; readonly groups: Readonly<Record<Whose, readonly RatingGroup[]>>; readonly leaders: Readonly<Record<Whose, LeadPlayer | null>> })
  | (PersonnelRowBase & { readonly kind: "standout"; readonly players: readonly LeadPlayer[] })
  /** Nobody on `side` stands out for this kind, so there is no player to name. */
  | (PersonnelRowBase & { readonly kind: "noStandout"; readonly side: Whose });

/** A player who can't play, whose unit this call or an expected opposing call uses. */
export interface Absence {
  readonly out: NamedPlayer;
  /** Who takes the place. Null when the unit can't be filled without him, so its calls are not expected. */
  readonly in: NamedPlayer | null;
  /** The formation or package. */
  readonly unit: string;
}

/** The facts behind a factor, for the breakdown. */
export type FactorDetails =
  | { readonly kind: "situation"; readonly share: number; readonly topShare: number }
  /** What the call gains or loses against each opposing call, times how often it is expected. Largest first. */
  | { readonly kind: "matchup"; readonly against: readonly { readonly call: string; readonly share: number; readonly points: number }[] }
  | { readonly kind: "opponentStyle"; readonly steps: readonly { readonly axis: StyleAxisId; readonly step: StyleStep }[] }
  | { readonly kind: "opponentTendency"; readonly classId: string; readonly snaps: number; readonly groups: readonly { readonly group: string; readonly called: number; readonly expected: number }[] }
  /** The rows for the one opposing call where the players count for most. They add up to the players' worth in that pair. */
  | { readonly kind: "personnel"; readonly call: PlayAndFormation; readonly preset: string; readonly rows: readonly PersonnelRow[] }
  | { readonly kind: "availability"; readonly absences: readonly Absence[] }
  | { readonly kind: "coachStyle"; readonly axis: StyleAxisId; readonly step: StyleStep }
  /** `points` is what the option leaves, `book` what the most common option leaves, both as the coordinator sees them. */
  | { readonly kind: "expectedPoints"; readonly points: number; readonly book: number }
  /** The designed late try chart's cell. */
  | { readonly kind: "lateChart"; readonly cell: string; readonly choice: string };

export type Step3 = 1 | 2 | 3;

/** One factor of one option. `contribution` is its part of the score as the coordinator sees it: positive helps, negative costs. */
export interface FactorEntry extends ReasonText {
  readonly id: RecommendFactor;
  readonly label: (typeof FACTOR_LABELS)[RecommendFactor];
  readonly contribution: number;
  /** 1 slight, 2 clear, 3 strong. */
  readonly strength: Step3;
  readonly details: FactorDetails;
}

export interface OptionReason extends ReasonText {
  /** The factor it comes from: its template and parts are that factor's. */
  readonly factor: RecommendFactor;
}

interface OptionBase {
  readonly call: RecommendedCall;
  /** A play design that makes this call, when there are designs. */
  readonly design?: string;
  /** The answer to the pending request that makes this call. */
  readonly path: readonly string[];
  /** How often real coaches make this call here: the fitted share among the calls it is ranked with. */
  readonly share: number;
  readonly score: number;
  /** 1 leans, 2 likes it, 3 strong pick. */
  readonly confidence: Step3;
  readonly reason: OptionReason;
  readonly factors: readonly FactorEntry[];
}
export type PlayOption = OptionBase;

export type DecisionId = "go" | "punt" | "fieldGoal" | "extraPoint" | "goForTwo";

/** A fourth-down or try option. For going, the call, the path and the design are the top play's. */
export interface DecisionOption extends OptionBase {
  readonly id: DecisionId;
  /** What it leaves, in expected points, as the coordinator sees it. */
  readonly expectedPoints: number;
}

export interface Decision {
  /** Best first. Empty when no option can line up (players out), so the UI must handle a decision with nothing to choose. The clock advice beside it still stands. */
  readonly options: readonly DecisionOption[];
}

export type ClockAction = "kneel" | "spike" | "timeout" | "hurryUp" | "runClock";
/** The rule behind a piece of clock advice, and what it rests on. */
export const CLOCK_RULES = { kneelOut: "designed", kneelShare: "fitted", spikeShare: "fitted", timeoutShare: "fitted", tempoWindow: "designed" } as const;

/** What the clock calls for. The rules are the average coach's own: there is no value model behind them. */
export interface ClockAdvice extends ReasonText {
  readonly action: ClockAction;
  readonly path: readonly string[];
  readonly rule: keyof typeof CLOCK_RULES;
  readonly label: (typeof CLOCK_RULES)[keyof typeof CLOCK_RULES];
  /** The fitted share behind a kneel by share, a spike or a timeout. */
  readonly share?: number;
}

/** Who is speaking, and the rating that judged this advice. */
export type RecommendCoach = Coordinator & { readonly judgedBy: CoordinatorRating };

export interface Recommendation {
  /** Best first. Empty when the request takes no play. */
  readonly plays: readonly PlayOption[];
  /** Go, punt or kick, or the choice on a try. Null when a kick isn't legal. */
  readonly decision: Decision | null;
  readonly clock: ClockAdvice | null;
  /** The top two are near each other: of the decision when there is one, else of the plays. */
  readonly closeCall: boolean;
  readonly coach: RecommendCoach;
}
