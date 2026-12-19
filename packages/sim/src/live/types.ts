// Types for the live play spike (docs/specs/spike-live-play-sim.md): its data files
// (data/live/*.json, version 0, spike only), the Controller and Intent seam, the per-tick record
// and the LiveRun result. Plain types only. The schemas that validate LiveData are in
// packages/shared/src/live-schema.ts; a test checks the two agree.
//
// Frame: the line-of-scrimmage frame. x is yards across from the middle of the field, positive to
// the offense's right; y is yards downfield from the line of scrimmage, positive toward the
// defense's goal line. The offense attacks +y.

import type { Personnel, TeamPool } from "../../../shared/src/engine";

// ---------------------------------------------------------------- data (data/live)

/** Every part of the live model carries one of these (docs/MODEL.md convention). */
export type LivePartLabel = "fitted" | "designed" | "mixed";

/** A piecewise-linear table: [x, y] points, x strictly rising. Held flat past both ends. */
export type LiveTable = readonly (readonly [number, number])[];

export interface LivePoint {
  readonly x: number;
  readonly y: number;
}

/** The four formations that can call the inside run (spec, Locked decision 9). */
export type LiveFormation = "shotgun" | "underCenter" | "pistol" | "heavy";

export interface LiveHandoffSpot {
  /** Tick at or after which the handoff can happen. */
  readonly tick: number;
  /** Where the quarterback and the back meet. */
  readonly qb: LivePoint;
  readonly rb: LivePoint;
  /** The x the carrier aims at after the handoff (his lane). */
  readonly laneX: number;
}

/** data/live/inside-run.json. Every number that moves an outcome is here, never in code. */
export interface LiveInsideRun {
  readonly version: 0;
  readonly spikeOnly: true;
  readonly note: string;
  readonly labels: Readonly<Record<string, LivePartLabel>>;
  readonly clock: { readonly tickMs: number; readonly maxTicks: number };
  readonly field: { readonly widthYards: number; readonly endZoneYards: number };
  readonly formations: readonly LiveFormation[];
  readonly body: {
    readonly radiusYards: number;
    /** Share of an overlap the separation removes in one tick (0 to 1). */
    readonly separationShare: number;
    /** Below this speed (yd/s) a player turns freely, but a turn past the limit plants him (speed 0). */
    readonly turnFreeSpeed: number;
    /** The largest heading change in one tick at or above turnFreeSpeed, as a unit rotation (no trig in the sim). */
    readonly turnPerTick: { readonly cos: number; readonly sin: number };
    /** Speed share by the cosine between his heading and the wanted direction (slow down to turn). */
    readonly turnSpeedShare: LiveTable;
  };
  readonly ratings: {
    /** Yards per second by position, times the Speed table. */
    readonly topSpeed: { readonly byPosition: Readonly<Record<string, number>>; readonly bySpeed: LiveTable };
    /** Milliseconds from rest to top speed by position, times the Agility table. */
    readonly accel: { readonly msByPosition: Readonly<Record<string, number>>; readonly byAgility: LiveTable };
    /** Milliseconds from top speed to rest. */
    readonly decelMs: number;
    /** When he may first move after the snap: ms by position plus noise. */
    readonly start: { readonly msByPosition: Readonly<Record<string, number>>; readonly noiseMs: number };
    /** How long after the read (the handoff, or the quarterback keeping) a defender reacts to it: ms by position, plus the Awareness table, plus noise. */
    readonly reaction: { readonly msByPosition: Readonly<Record<string, number>>; readonly byAwareness: LiveTable; readonly noiseMs: number };
    /** Uniform draws summed for one noise term (Irwin-Hall, never Box-Muller). */
    readonly noiseDraws: number;
  };
  readonly handoff: {
    readonly byFormation: Readonly<Record<LiveFormation, LiveHandoffSpot>>;
    /** The ball changes hands when the back is this close to the quarterback. */
    readonly reachYards: number;
    /** A quarterback still holding the ball this many ticks after the handoff tick runs with it. */
    readonly keepAfterTicks: number;
    /** A player heading to a spot slows inside this distance. */
    readonly arriveYards: number;
    /** After the handoff the quarterback carries out his fake toward this offset from his mesh spot, mirrored away from the back. */
    readonly qbFake: LivePoint;
    readonly qbFakeEffort: number;
    /** He stops the fake within this distance of its spot. */
    readonly qbFakeStopYards: number;
  };
  readonly carrier: {
    /** He aims this far ahead of himself, at his lane. */
    readonly aimYards: number;
    /** Defenders within this distance and not behind him push his path away. */
    readonly avoidYards: number;
    readonly avoidWeight: number;
    /** Inside this distance of a sideline he is pushed back toward the middle. */
    readonly sidelineYards: number;
    readonly sidelineWeight: number;
    /** His wanted direction never points further back than this (the y of a unit vector). */
    readonly minForward: number;
    /** A defender more than this far behind him (his y minus theirs) does not push his path. */
    readonly avoidBehindYards: number;
  };
  readonly offense: {
    /** A receiver stalking a defensive back stops closing inside this distance. */
    readonly stalkStopYards: number;
    readonly stalkEffort: number;
    /** A back without the ball leads the carrier, aiming this far ahead of him. */
    readonly leadBlockYards: number;
  };
  readonly defense: {
    /** Pursuers aim at where the carrier will be leadSeconds plus leadPerYard x their distance to him ahead, at most leadMaxSeconds (milestone 3 added the distance term). */
    readonly leadSeconds: number;
    readonly leadPerYard: number;
    readonly leadMaxSeconds: number;
    /** Before his reaction a linebacker steps toward the line, a defensive back backpedals. */
    readonly lbStepEffort: number;
    readonly dbBackpedalEffort: number;
    /** Before his reaction a defensive lineman drives straight ahead to this y (just across the line). */
    readonly dlGapYards: number;
    /** A deep defender near the goal line lines up this far short of the end line. */
    readonly deepInsetYards: number;
    /** A blocked defender asks to shed when the carrier is this close (milestone 3). */
    readonly shedReachYards: number;
  };
  /** The box: |x| at most halfWidthYards and y at most depthYards at the snap. */
  readonly box: { readonly halfWidthYards: number; readonly depthYards: number };
  /** The carrier's lanes (milestone 3, designed): x of each aiming point, and where a lane's x range ends. */
  readonly lanes: {
    /** |x| below this is an A gap, below bMaxX a B gap, else a bounce (outside the tackles). */
    readonly aMaxX: number;
    readonly bMaxX: number;
    /** The aiming x of each lane the carrier reads: A and B gaps each side, and a bounce each side. */
    readonly aim: Readonly<Record<LiveAimLane, number>>;
  };
  /** The carrier's read of the lanes after the handoff (milestone 3, designed; the AI only). */
  readonly read: {
    /** A lane's open space is measured at its aiming x, this far past the line. */
    readonly pointYards: number;
    /** An engaged defender counts as this many times further from the lane point. */
    readonly engagedFactor: number;
    /** Open space is counted up to this distance. */
    readonly openCapYards: number;
    /** Score bonus for the play's designed lane (handoff.laneX's lane). */
    readonly designBonusYards: number;
    /** Score cost per yard of sideways distance from the carrier to the lane. */
    readonly lateralCost: number;
    /** Score bonus for the lane nearest where he is heading (his x plus his x speed times stickSeconds). */
    readonly stickYards: number;
    readonly stickSeconds: number;
    /** Inside this distance behind the line he stops reading and runs what he picked. */
    readonly commitYards: number;
    /** An engaged defender pushes his path this share as hard as a free one. */
    readonly engagedAvoidShare: number;
  };
  /** The carrier's cut (milestone 3, designed). */
  readonly cut: {
    /** The AI cuts when a free defender is this close, ahead of him and inside laneHalfWidthYards of his x. */
    readonly triggerYards: number;
    readonly laneHalfWidthYards: number;
    /** The cut's wanted direction: sideways away from the defender, and forward. */
    readonly lateral: number;
    readonly forward: number;
    /** Ticks before he can cut again. */
    readonly cooldownTicks: number;
    /** A cut needs at least this speed (yd/s). */
    readonly minSpeed: number;
    /** The largest heading change of one cut, as a unit rotation (no trig in the sim). */
    readonly maxTurn: { readonly cos: number; readonly sin: number };
    /** Share of his speed he keeps through a cut, by his elusion (the elusion mix). */
    readonly keepShare: LiveTable;
  };
  /** How ratings become contest powers: (rating - center) / spread, so a 65 is 0 and a 99 is +1. */
  readonly ratingScale: { readonly center: number; readonly spread: number };
  /** Rating mixes by position (milestone 3, designed): `base` plus weight x the scaled rating, for each rating or skill named. */
  readonly mixes: {
    readonly blockPower: LiveMix;
    readonly shedPower: LiveMix;
    readonly tacklePower: LiveMix;
    /** The carrier's strength against a tackle (a broken tackle). */
    readonly breakPower: LiveMix;
    /** The carrier's elusion (a missed tackle, a cut). */
    readonly elusion: LiveMix;
    readonly ballSecurity: LiveMix;
  };
  /** The block contest (milestone 3, designed): a leverage value per engagement. */
  readonly block: {
    /** A blocker asking to engage his target takes him on inside this distance. */
    readonly engageYards: number;
    /** At most this many blockers on one defender (a double team at 2). */
    readonly maxBlockers: number;
    /** Leverage drift per second: base, plus perEdge x (block power - shed power), plus doubleTeam on a double team, minus shedAction when the defender asks to shed. */
    readonly driftBase: number;
    readonly driftPerEdge: number;
    readonly doubleTeam: number;
    readonly shedAction: number;
    /** Each tick leverage moves by a uniform draw in [-noise, noise). */
    readonly noise: number;
    /** At driveAt the defender is driven back (holeOpened); at -shedAt he sheds (blockBeaten). */
    readonly driveAt: number;
    readonly shedAt: number;
    /** Leverage is held at or under this. */
    readonly leverCap: number;
    /** The pair moves along the blocker-to-defender line at leverSpeed x leverage (yd/s). */
    readonly leverSpeed: number;
    /** An engaged defender keeps this share of his own wanted velocity. */
    readonly moveShare: number;
    /** A beaten blocker cannot engage for this many ticks. */
    readonly beatenStunTicks: number;
  };
  readonly tackle: {
    /** A free defender within this distance who asks to tackle rolls the tackle contest. */
    readonly radiusYards: number;
    /** Wrap chance by the tackle edge: tackle power - break power + closingWeight x closing speed. */
    readonly wrapChance: LiveTable;
    readonly closingWeight: number;
    /** Of a failed tackle, the share that is a miss (the rest are broken), by elusion - break power. */
    readonly missShare: LiveTable;
    /** An engaged defender's wrap chance is times this (an arm tackle off a block). */
    readonly engagedShare: number;
    /** Each attached tackler adds his wrap each tick (base plus perPower x tackle power); the carrier is down at wrapThreshold. */
    readonly wrapBase: number;
    readonly wrapPerPower: number;
    readonly wrapThreshold: number;
    /** The carrier's wanted speed is times this per attached tackler (the pile moves). */
    readonly dragShare: number;
    /** A tackler who falls this far from the carrier loses his grip (brokenTackle). */
    readonly gripYards: number;
    /** A defender who missed, or whose tackle was broken, cannot tackle for this many ticks, at stunSpeedShare of his speed. */
    readonly missStunTicks: number;
    readonly brokenStunTicks: number;
    readonly stunSpeedShare: number;
    /** The carrier keeps this share of his speed through a broken tackle. */
    readonly brokenSpeedShare: number;
    /** A tackle at or behind this forward progress (yards) is also a stuff. */
    readonly stuffedMaxYards: number;
    /** A big hit: a defender who shed a block, alone (no teammate within openFieldYards of the carrier), closing at closingSpeed or more. Adds wrap. */
    readonly bigHit: { readonly closingSpeed: number; readonly openFieldYards: number; readonly wrap: number };
  };
  /** The fumble (milestone 3, designed rule; rate and lost share are the fitted targets): rolled once when the carrier is down by a tackle. */
  readonly fumble: {
    readonly base: number;
    /** Times the base, by the carrier's ball security mix. */
    readonly bySecurity: LiveTable;
    /** Times the base, by the hardest closing speed of a wrap on him (yd/s). */
    readonly byHit: LiveTable;
    /** Share of fumbles the defense recovers. */
    readonly lostShare: number;
  };
}

/** The lanes the carrier aims at. */
export type LiveAimLane = "aLeft" | "aRight" | "bLeft" | "bRight" | "bounceLeft" | "bounceRight";
/** The lanes events name: A and B gaps each side, or a bounce outside the tackles. */
export type LiveLane = "aLeft" | "aRight" | "bLeft" | "bRight" | "bounce";

/** Position to { base, rating or skill name: weight } (inside-run.json mixes). */
export type LiveMix = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** data/live/alignments.json: offense spots by formation, slot to point, in index order. */
export interface LiveAlignments {
  readonly version: 0;
  readonly spikeOnly: true;
  readonly label: LivePartLabel;
  readonly note: string;
  readonly formations: Readonly<Record<LiveFormation, Readonly<Record<string, LivePoint>>>>;
}

export interface LiveFront {
  /** Defenders in the box at the snap (checked against the spots and the box in inside-run.json). */
  readonly box: number;
  /** Slot to point, in index order. Slots are the preset's package positions, numbered in pool order. */
  readonly spots: Readonly<Record<string, LivePoint>>;
}

/** data/live/fronts.json: every defense preset's front. */
export interface LiveFronts {
  readonly version: 0;
  readonly spikeOnly: true;
  readonly label: LivePartLabel;
  readonly note: string;
  readonly presets: Readonly<Record<string, LiveFront>>;
}

/** data/live/why.json: the why line's templates, by event type, and how a gain reads. */
export interface LiveWhy {
  readonly version: 0;
  readonly spikeOnly: true;
  readonly label: LivePartLabel;
  readonly note: string;
  /** Tie order for the decisive event, first wins. Only these types can be decisive. */
  readonly order: readonly LiveEventType[];
  /** Templates by event type and by the gain's sign: gain (more than 0), none (0), loss (less than 0). */
  readonly templates: Readonly<Partial<Record<LiveEventType, { readonly gain: string; readonly none: string; readonly loss: string }>>>;
  /** The line for a play with no decisive event: only the gain, never a cause. */
  readonly plain: { readonly gain: string; readonly none: string; readonly loss: string };
  readonly units: { readonly one: string; readonly many: string };
}

export interface LiveData {
  readonly insideRun: LiveInsideRun;
  readonly alignments: LiveAlignments;
  readonly fronts: LiveFronts;
  readonly why: LiveWhy;
  /** personnel.json's presetPackage and packages: which slots a preset puts on the field. */
  readonly personnel: Pick<Personnel, "offense" | "packages" | "presetPackage">;
}

// ---------------------------------------------------------------- the seam

export type PlayerId = string;
/** O is the offense (has the ball at the snap), X the defense, as on the app's field. */
export type LiveSide = "O" | "X";

export const INTENT_ACTIONS = ["engage", "shed", "tackle", "cut", "juke", "power", "dive"] as const;
export type IntentAction = (typeof INTENT_ACTIONS)[number];

/** What a controller asks for one player for one tick. The sim validates and clamps it. */
export interface Intent {
  /** Desired direction; its length 0 to 1 is the effort. Longer is clamped to 1. */
  readonly move: { readonly x: number; readonly y: number };
  readonly action: IntentAction | null;
  /** The player engaged or tackled. */
  readonly target: PlayerId | null;
}

/** What anyone could see of another player at this tick. */
export interface SeenPlayer {
  readonly id: PlayerId;
  readonly side: LiveSide;
  readonly position: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly hasBall: boolean;
  /** In a block, or wrapped on the carrier (anyone can see two players locked up). */
  readonly engaged: boolean;
}

export type LivePlayerStatus = "waiting" | "moving" | "carrier" | "engaged" | "down";

/** A player's assignment at the snap, as text, with the player it names (if any). */
export interface Assignment {
  readonly text: string;
  readonly target: PlayerId | null;
}

/**
 * A read-only snapshot of what a person steering `self` could see at this tick. No Rng, no
 * future state, no other player's ratings, no result.
 */
export interface PlayerView {
  readonly tick: number;
  readonly tickMs: number;
  readonly self: SeenPlayer & {
    readonly index: number;
    /** Unit vector he is facing. */
    readonly hx: number;
    readonly hy: number;
    readonly status: LivePlayerStatus;
    /** His own reaction to the handoff, ms (he knows himself). */
    readonly reactionMs: number;
    /** Ticks until each action can be used again (the cut, milestone 3). */
    readonly cooldowns: Readonly<Partial<Record<IntentAction, number>>>;
  };
  /** Every player on the field, in index order, including self. */
  readonly players: readonly SeenPlayer[];
  readonly ball: { readonly x: number; readonly y: number; readonly carrierId: PlayerId | null; readonly handoffTick: number | null };
  /** The formation's handoff spots and tick (the play call, which both teams' coaches know once it is run). */
  readonly handoff: LiveHandoffSpot;
  /** Line of scrimmage is y = 0. */
  readonly goalLineY: number;
  readonly ownGoalLineY: number;
  readonly sidelineX: number;
  readonly assignment: Assignment;
}

export interface Controller {
  decide(view: PlayerView): Intent;
}

/** Who controls a player this tick. Read every tick, so control can change at a tick boundary. */
export interface ControllerSource {
  controllerFor(id: PlayerId, tick: number): Controller | undefined;
}

// ---------------------------------------------------------------- events, record, result

export const LIVE_EVENT_TYPES = [
  "handoff",
  "holeOpened",
  "blockBeaten",
  "cut",
  "bounce",
  "missedTackle",
  "brokenTackle",
  "stuffed",
  "bigHit",
  "fumble",
  "tackle",
  "touchdown",
  "safety",
  "outOfBounds",
  "tickCap",
] as const;
export type LiveEventType = (typeof LIVE_EVENT_TYPES)[number];

export interface LiveEvent {
  readonly type: LiveEventType;
  readonly tick: number;
  /** The ball carrier the event is about. */
  readonly carrier: PlayerId;
  /**
   * The other player in it: the quarterback on a handoff; the defender on a block event (holeOpened,
   * blockBeaten), a cut (the one he cut away from) and every tackle event (tackle, missedTackle,
   * brokenTackle, stuffed, bigHit, fumble: the tackler); else null.
   */
  readonly other: PlayerId | null;
  /** The blocker on a block event (holeOpened: who drove him back, blockBeaten: who was beaten). */
  readonly blocker?: PlayerId;
  /** The lane of a holeOpened (the defender's side) or a bounce. */
  readonly lane?: LiveLane;
  /** The carrier's forward progress at the event, yards from the line of scrimmage. */
  readonly progress: number;
  /** Change in forward progress from this event to the next event (or the whistle). Set when the play ends. */
  swing: number;
}

/** whistled is only the tick-cap safeguard: the ball dead at forward progress (spec, LiveRun, amended 2026-12-12). */
export type LiveEndState = "tackled" | "touchdown" | "safety" | "fumbleLost" | "fumbleRetained" | "outOfBounds" | "whistled";

export const LIVE_RECORD_KIND = "clipboard-football/live-record";

export interface LiveRecordPlayer {
  readonly id: PlayerId;
  readonly side: LiveSide;
  readonly position: string;
  readonly slot: string;
  readonly number: number;
  readonly name: string;
}

export interface LiveRecordTick {
  /** x0, y0, x1, y1, ... in player index order. */
  readonly positions: readonly number[];
  readonly ball: { readonly x: number; readonly y: number; readonly carrierId: PlayerId | null };
  readonly status: "live" | "dead";
  readonly events: readonly LiveEvent[];
  /** Indices of players whose motion this tick was changed by a body, a sideline or a tackle. */
  readonly contacts: readonly number[];
  /** The validated intents that produced this tick, in index order (empty at tick 0, the snap). */
  readonly intents: readonly Intent[];
}

/** The display contract and the replay log: everything to draw or replay a play. */
export interface LiveRecord {
  readonly version: 0;
  readonly kind: typeof LIVE_RECORD_KIND;
  readonly seed: number;
  readonly tickMs: number;
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  readonly formation: LiveFormation;
  readonly preset: string;
  readonly players: readonly LiveRecordPlayer[];
  readonly ticks: readonly LiveRecordTick[];
}

export interface LiveInput {
  /** Logged with the play. The Rng passed in must come from it (Rng.fromSeed(seed)). */
  readonly seed: number;
  /** Yards to the opponent's goal line, 1 to 99. */
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  readonly formation: LiveFormation;
  readonly preset: string;
  readonly offense: TeamPool;
  readonly defense: TeamPool;
}

export interface LiveRun {
  readonly seed: number;
  /** Whole yards of forward progress at the whistle (a touchdown: yardLine100). */
  readonly yards: number;
  /** Forward progress, yards, unrounded. */
  readonly progress: number;
  readonly endState: LiveEndState;
  /** The play reached the tick cap with the ball alive and was whistled at forward progress. */
  readonly tickCapped: boolean;
  readonly ticks: number;
  readonly events: readonly LiveEvent[];
  readonly why: string;
  readonly players: readonly LiveRecordPlayer[];
  /** Null in headless mode. */
  readonly record: LiveRecord | null;
}

export interface LiveOptions {
  /** Keep the full per-tick record (the viewer, replay). Default true. Headless keeps only events. */
  readonly record?: boolean;
}

