// Types for the live deep pass prototype (one play, designed values, not calibrated, not part of the
// game). It sits beside the inside run and reuses its world, bodies, blocks and tackles. The data file
// is data/live/deep-pass.json; its schema is livePassSchema in packages/shared/src/live-schema.ts.

import type { Controller, Intent, LiveBlockKnobs, LiveEndState, LiveEventType, LiveFormation, LivePoint, LiveRecordPlayer, LiveTable, LiveTackleKnobs, PlayerId, PlayerView } from "../types";

export type PassFormation = Extract<LiveFormation, "shotgun" | "underCenter">;

/** A defender's job in a coverage. Zones are [x, y, width] and deep zones [x, width], yards. */
export interface PassJobData {
  readonly man?: string | undefined;
  readonly deep?: readonly [number, number] | undefined;
  readonly zone?: readonly [number, number, number] | undefined;
  readonly rush?: true | undefined;
}

export interface PassConcept {
  readonly id: string;
  readonly formation: PassFormation;
  /** Slot to route. An eligible slot left out stays in to block. */
  readonly routes: Readonly<Record<string, string>>;
  /** The deep receivers in the order the quarterback reads them. */
  readonly reads: readonly string[];
  /** The short receiver he goes to when nobody deep is open. */
  readonly outlet: string;
}

/** data/live/deep-pass.json. */
export interface LivePassData {
  readonly version: 0;
  readonly spikeOnly: true;
  readonly prototype: true;
  readonly label: "designed";
  readonly note: string;
  readonly formations: readonly PassFormation[];
  /** The ball travels from the center to the quarterback in this many ticks. */
  readonly snap: { readonly ticks: Readonly<Record<PassFormation, number>>; readonly fromY: number; readonly arcYards: number; readonly heldHeight: number };
  readonly qb: {
    readonly dropY: Readonly<Record<PassFormation, number>>;
    readonly dropEffort: number;
    /** After the drop he steps up this far. */
    readonly hitchYards: number;
    readonly hitchEffort: number;
    /** He reads his first receiver from readFromMs after the snap, and moves to the next every readMs. */
    readonly readFromMs: number;
    readonly readMs: number;
    /** The room (yards) a deep receiver needs, by seconds since the snap: late in the play he takes less. */
    readonly openBySeconds: LiveTable;
    readonly minDeepYards: number;
    /** He leads a deep receiver this much farther downfield. */
    readonly leadYards: number;
    readonly checkdownFromMs: number;
    readonly outletMargin: number;
    /** With nobody open by now he throws it away. */
    readonly giveUpMs: number;
    /** A free rusher he can see this close hurries him: he throws to the best man he has with hurryMargin of room, or gets rid of it. */
    readonly hurryYards: number;
    readonly hurryMargin: number;
    /** A rusher more than this far behind him is out of his sight. */
    readonly blindYards: number;
    readonly escapeEffort: number;
    /** The reaction he assumes a defender needs once the ball is in the air. */
    readonly assumedReactionMs: number;
    /** From deciding to throw until the ball leaves his hand. */
    readonly windupTicks: number;
    readonly awayYards: number;
  };
  readonly ball: {
    /** yd/s^2. */
    readonly gravity: number;
    readonly releaseHeight: number;
    readonly catchHeight: number;
    /** Flight time by distance: longer throws go higher. */
    readonly secondsByYards: LiveTable;
    readonly maxYardsByThrowPower: LiveTable;
    /** A tipped or dropped ball keeps this share of its speed across the ground. */
    readonly tipSpeedShare: number;
    /** Ticks from the ball hitting the ground to the whistle. */
    readonly deadTicks: number;
    /** Ticks a caught ball takes to come into the body from where it was caught. */
    readonly settleTicks: number;
  };
  /** Miss = noise x (baseYards + perYard x distance) x the accuracy table x hurried; across the throw by acrossShare of that. */
  readonly accuracy: { readonly baseYards: number; readonly perYard: number; readonly acrossShare: number; readonly byAccuracy: LiveTable; readonly hurried: number; readonly noiseDraws: number };
  readonly routes: {
    /** Share of top speed on a route before the ball is in the air. */
    readonly pace: number;
    /** He turns for the next leg inside this distance of a break. */
    readonly turnYards: number;
    /** Routes stay this far inside the sidelines and the end line. */
    readonly boundaryYards: number;
    readonly settleEffort: number;
    readonly shapes: Readonly<Record<string, readonly LivePoint[]>>;
  };
  readonly concepts: readonly PassConcept[];
  readonly coverage: {
    /** A man defender's backpedal effort by the room between him and his receiver. */
    readonly pedalByGap: LiveTable;
    /** Inside this he turns and runs. */
    readonly turnGapYards: number;
    readonly manLeadSeconds: number;
    readonly manInsideYards: number;
    /** A deep defender stays this far deeper than the deepest receiver in his zone, and at least deepStartYards deep. */
    readonly deepCushionYards: number;
    readonly deepStartYards: number;
    /** How far he leans from his landmark to that receiver (0 to 1). */
    readonly deepShade: number;
    readonly threatFromYards: number;
    readonly zoneEffort: number;
    /** An underneath defender matches a receiver this close to his landmark. */
    readonly zoneMatchYards: number;
    /** A man defender with nobody to cover drops this far instead. */
    readonly zoneDropYards: number;
    /** With nobody near, an underneath defender leans this far toward the nearest receiver, inside his zone. */
    readonly zoneLean: number;
    /** Seconds late to the ball a defender may be and still go for it rather than rally. */
    readonly breakSpare: number;
    /** Running with his head turned for the ball costs a defender some speed. */
    readonly ballEffort: number;
    readonly rallyEffort: number;
  };
  /**
   * The receiver's move on the nearest defender, once when he draws even with him and once at each
   * break of his route: the defender keeps a share of his speed (keepByEdge by routeRunning and
   * Agility against coverage and Agility, plus noise x spread). Under shookAt he was shaken.
   */
  readonly shake: { readonly withinYards: number; readonly evenYards: number; readonly fromYards: number; readonly keepByEdge: LiveTable; readonly spread: number; readonly leastKept: number; readonly shookAt: number };
  /** Preset to slot to job; a defensive lineman without one rushes. */
  readonly jobs: Readonly<Record<string, Readonly<Record<string, PassJobData>>>>;
  /** Yards per second by position on this play, in place of inside-run.json's. */
  readonly topSpeed: Readonly<Record<string, number>>;
  /** Replace inside-run.json's block and tackle values on this play. */
  readonly block: Pick<LiveBlockKnobs, "skill" | "defenderSkill" | "driftPerTick" | "biasPerTick" | "noisePerTick" | "startNoise" | "shedAt" | "driveAt" | "washLateral" | "pushByLeverage" | "stunTicks">;
  readonly tackle: Pick<LiveTackleKnobs, "tacklerBase" | "missStunTicks" | "missSpeedShare" | "fallByCarry">;
  readonly protect: { readonly setYards: number; readonly effort: number; readonly lineY: number };
  /** The contest where the ball comes down. */
  readonly catch: {
    readonly reachYards: number;
    readonly defenderReachYards: number;
    /** A defender this close to the receiver or the ball contests it. */
    readonly contestYards: number;
    /** A ball down this far past a sideline cannot be caught. */
    readonly sidelineYards: number;
    /** Chance of a catch by the yards between the receiver and the nearest defender. */
    readonly bySeparation: LiveTable;
    /** Added per yard the receiver has to reach. */
    readonly perReachYard: number;
    /** Added for each defender past the first inside contestYards of the receiver. */
    readonly perExtraDefender: number;
    /** Added times the hands edge; taken away times the defender's ballSkills edge. */
    readonly hands: number;
    readonly ballSkills: number;
    /** Chance of an interception by how much nearer the ball the defender is than the receiver, yards. */
    readonly intByAdvantage: LiveTable;
    /** The same with no receiver in reach. */
    readonly intAlone: number;
    /** Share of his speed a receiver keeps through the catch, by the yards to the nearest defender. */
    readonly keepSpeed: LiveTable;
  };
  /** The interception return: the first offensive player within touchYards brings him down. */
  readonly return: { readonly touchYards: number; readonly maxTicks: number; readonly avoidYards: number };
  readonly why: PassWhy;
}

export interface PassWhy {
  readonly units: { readonly one: string; readonly many: string };
  /** A defender this far from the receiver at the catch leaves him clear, else it was tight. */
  readonly clearYards: number;
  /** A run this long after the catch names the last defender who missed him. */
  readonly runYards: number;
  readonly hurried: string;
  readonly hurriedFree: string;
  readonly sackBeat: string;
  readonly sack: string;
  readonly awayPressure: string;
  readonly away: string;
  readonly catchClear: string;
  readonly catchTight: string;
  readonly catchShook: string;
  readonly catchAlone: string;
  readonly outlet: string;
  readonly outletHurried: string;
  readonly drop: string;
  readonly breakup: string;
  readonly interception: string;
  readonly long: string;
  readonly short: string;
  readonly wide: string;
  readonly slipped: string;
  readonly gainTackle: string;
  readonly gainOut: string;
  readonly gainTouchdown: string;
  readonly gainFumble: string;
  readonly sackFumble: string;
  readonly returnTouchdown: string;
  readonly plain: string;
}

// ---------------------------------------------------------------- the seam

/** What a player was told before the snap. Only his own. */
export type PassJob =
  | { readonly kind: "passer"; readonly dropY: number; readonly reads: readonly PassRead[]; readonly outlet: PassRead }
  | { readonly kind: "route"; readonly points: readonly LivePoint[] }
  | { readonly kind: "protect"; readonly target: PlayerId | null }
  | { readonly kind: "rush" }
  | { readonly kind: "man"; readonly target: PlayerId }
  | { readonly kind: "deep"; readonly x: number; readonly width: number }
  | { readonly kind: "zone"; readonly x: number; readonly y: number; readonly width: number };

/** The quarterback knows the routes his receivers run. */
export interface PassRead {
  readonly id: PlayerId;
  readonly points: readonly LivePoint[];
}

/**
 * snap: on its way to the quarterback. held: in someone's hands. air: thrown. loose: on its way to
 * the ground, or dead on it.
 */
export type BallState = "snap" | "held" | "air" | "loose";

export interface SeenBall {
  readonly state: BallState;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  /** When it left the quarterback's hand; null before. Anyone can see him throw. */
  readonly thrownTick: number | null;
  /** An interception: the defender with the ball. */
  readonly intercepted: boolean;
}

/** Everyone's positions and speeds at one past tick, x, y, vx, vy per player in index order. */
export type PassFrame = readonly number[];

/**
 * The inside run's PlayerView plus what a pass needs: the ball in flight, the player's own job, and
 * what he has already seen this play (so a player can act on what he saw a reaction time ago). No
 * Rng, no ratings, no future, no one else's job.
 */
export interface PassView extends PlayerView {
  readonly pass: { readonly ball: SeenBall; readonly job: PassJob; readonly past: readonly PassFrame[] };
}

export type ThrowKind = "deep" | "outlet" | "away";

/** An Intent, plus the quarterback's throw. The sim turns the asked-for spot into a real throw. */
export interface PassIntent extends Intent {
  readonly throw?: { readonly target: PlayerId | null; readonly x: number; readonly y: number; readonly kind: ThrowKind } | null;
}

export interface PassController extends Controller {
  decide(view: PassView): PassIntent;
}

// ---------------------------------------------------------------- events, record, result

export type PassEventType =
  | Extract<LiveEventType, "blockBeaten" | "cut" | "missedTackle" | "brokenTackle" | "bigHit" | "fumble" | "tackle" | "touchdown" | "safety" | "outOfBounds" | "tickCap">
  | "shook"
  | "pressure"
  | "throw"
  | "throwaway"
  | "sack"
  | "catch"
  | "drop"
  | "breakup"
  | "missed"
  | "interception"
  | "returnEnd";

export interface PassEvent {
  readonly type: PassEventType;
  readonly tick: number;
  /** The player with the ball, or on shook the receiver, on throw the quarterback; on drop, breakup, missed and interception the receiver it was meant for. */
  readonly carrier: PlayerId;
  /** The other player in it: the target of a throw, else the defender (on returnEnd the player who touched the returner). */
  readonly other: PlayerId | null;
  /** The blocker on blockBeaten, and on pressure and sack the one the rusher had beaten, if any. */
  readonly blocker: PlayerId | null;
  /** throw: what kind. missed: long, short or wide of the receiver. */
  readonly kind: ThrowKind | "long" | "short" | "wide" | null;
  /**
   * catch, drop: yards from the receiver to that defender. missed: yards from the receiver to the
   * ball. throw: the distance downfield from the line it was aimed at. Else null.
   */
  readonly yards: number | null;
  /** Yards downfield of the line of scrimmage where it happened. */
  readonly progress: number;
}

export type PassOutcome = "complete" | "incomplete" | "intercepted" | "sacked";

export const LIVE_PASS_RECORD_KIND = "clipboard-football/live-pass-record";

export interface PassRecordTick {
  /** x0, y0, x1, y1, ... in player index order. */
  readonly positions: readonly number[];
  readonly ball: { readonly x: number; readonly y: number; readonly z: number; readonly state: BallState; readonly carrierId: PlayerId | null };
  readonly status: "live" | "dead";
  readonly events: readonly PassEvent[];
}

export interface LivePassRecord {
  readonly version: 0;
  readonly kind: typeof LIVE_PASS_RECORD_KIND;
  readonly seed: number;
  readonly tickMs: number;
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  readonly formation: PassFormation;
  readonly preset: string;
  readonly concept: string;
  readonly players: readonly LiveRecordPlayer[];
  readonly ticks: readonly PassRecordTick[];
}

export interface LivePassRun {
  readonly seed: number;
  readonly concept: string;
  readonly outcome: PassOutcome;
  /** incomplete: the pass fell. Else as the inside run ends; an interception ends as its return did. */
  readonly endState: LiveEndState | "incomplete";
  /** Whole yards gained: 0 on an incompletion or an interception. */
  readonly yards: number;
  /** Whole yards from the line to where the ball came down, null without a throw to a receiver. */
  readonly airYards: number | null;
  readonly throwKind: ThrowKind | null;
  /** Snap to release, null when he never threw. */
  readonly throwSeconds: number | null;
  readonly hurried: boolean;
  readonly tickCapped: boolean;
  readonly ticks: number;
  readonly events: readonly PassEvent[];
  readonly why: string;
  readonly players: readonly LiveRecordPlayer[];
  /** Null in headless mode. */
  readonly record: LivePassRecord | null;
}
