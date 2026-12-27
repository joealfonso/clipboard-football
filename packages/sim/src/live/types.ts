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
  readonly clock: {
    readonly tickMs: number;
    readonly maxTicks: number;
    /** After the handoff, a runner who has made no more than stoppedYards of forward progress in the last stoppedTicks, at no more than stoppedSpeed (yd/s) on every one of them, is whistled dead there. */
    readonly stoppedTicks: number;
    readonly stoppedYards: number;
    readonly stoppedSpeed: number;
  };
  readonly field: { readonly widthYards: number; readonly endZoneYards: number };
  readonly formations: readonly LiveFormation[];
  readonly body: {
    readonly radiusYards: number;
    /** Share of an overlap the separation removes in one tick (0 to 1). */
    readonly separationShare: number;
    /** How close the runner comes to a body he squeezes past: a teammate, a defender held in a block, a beaten one. */
    readonly squeezeYards: number;
    /** Two bodies closer than this share of a squared radius (squared distance) are nearly on one spot: the separation keeps going. */
    readonly tightShare: number;
    /** Most passes of the separation a tick, and most while two bodies are nearly on one spot (at least separationPasses). */
    readonly separationPasses: number;
    readonly tightPasses: number;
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
    /** The league-average rating: every rating table is centered on it, and a skill a player does not have counts as it. */
    readonly average: number;
    /** A rating's edge over the league average (0 at `average`), used by every contest. */
    readonly edge: LiveTable;
    /** When he may first move after the snap: ms by position plus noise. */
    readonly start: { readonly msByPosition: Readonly<Record<string, number>>; readonly noiseMs: number };
    /** How long after the read (the handoff, or the quarterback keeping) a defender reacts to it: ms by position, plus the Awareness table, plus noise. */
    readonly reaction: { readonly msByPosition: Readonly<Record<string, number>>; readonly byAwareness: LiveTable; readonly noiseMs: number };
    /** Uniform draws summed for one noise term (Irwin-Hall, never Box-Muller). */
    readonly noiseDraws: number;
  };
  readonly handoff: {
    readonly byFormation: Readonly<Record<LiveFormation, LiveHandoffSpot>>;
    /** The handoff starts when the back is this close to the quarterback: the ball then crosses from hand to hand, no faster than the back could carry it. */
    readonly reachYards: number;
    /** A quarterback still holding the ball this many ticks after the handoff tick runs with it. */
    readonly keepAfterTicks: number;
    /** A player heading to a spot slows inside this distance. */
    readonly arriveYards: number;
    /** Share of plays run mirrored (left for right), drawn once at the snap. */
    readonly mirrorShare: number;
    /** The back holds at meshMinEffort until a full-effort start meets the mesh on time, taking his average speed as meshStartShare of meshSpeed (yd/s). */
    readonly meshSpeed: number;
    readonly meshStartShare: number;
    readonly meshMinEffort: number;
    /** After the handoff the quarterback rolls out on a fake to this offset from his mesh spot, mirrored away from the called hole, then trails the play. */
    readonly qbFake: LivePoint;
    readonly qbFakeEffort: number;
    /** He turns up to trail the play within this distance (across) of the fake's spot. */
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
    /** His wanted direction never points further back than this (the y of a unit vector), but around a body in his way. */
    readonly minForward: number;
    /** A defender more than this far behind him (his y minus theirs) does not push his path. */
    readonly avoidBehindYards: number;
    /** Pressing the hole: short of pressUntilY (the line is 0) the carrier runs at pressEffort of his top speed, but not outside the box or on his way there. */
    readonly pressEffort: number;
    readonly pressUntilY: number;
    /** Carrying the ball, he runs at this share of his top speed. */
    readonly speedShare: number;
    /** Finding a way through bodies: he looks this many squeeze widths ahead. */
    readonly trafficLookWidths: number;
    /** A body is in his way inside this share of a squared squeeze width across his path, and against him inside this share of one from him. */
    readonly shoulderShare: number;
    readonly againstShare: number;
    /** Ways he tries to each side, a body's turn limit (body.turnPerTick) apart. */
    readonly trafficTurnSteps: number;
    /** How much his momentum counts, against a way's room and its nearness to the way he wants. */
    readonly momentumWeight: number;
    /** At speed, how far from his heading to the way he wants he leans each tick (0.5: halfway, 1: all the way). */
    readonly leanShare: number;
  };
  readonly offense: {
    /** A receiver stalking a defensive back stops closing inside this distance. */
    readonly stalkStopYards: number;
    readonly stalkEffort: number;
    /** A back without the ball leads the carrier, aiming this far ahead of him. */
    readonly leadBlockYards: number;
  };
  readonly defense: {
    /** Pursuers aim at where they meet the carrier (an intercept at their position's top speed times pursuitSpeedShare), at least leadSeconds and at most leadMaxSeconds ahead. */
    readonly leadSeconds: number;
    readonly leadMaxSeconds: number;
    readonly pursuitSpeedShare: number;
    /** Off the line, a pursuer aims no deeper than fillYards (y) while the carrier is behind the line, unless the carrier is within fillChaseYards. */
    readonly fillYards: number;
    /** ...and no farther from the line than this share of the line to gain (view.toGainY). */
    readonly fillToGainShare: number;
    readonly fillChaseYards: number;
    /** The second level's stagger: each defensive back's depth (yards) and reaction (ms) move off the front's by a snap-time noise term times these. */
    readonly dbDepthSpreadYards: number;
    readonly lbDepthSpreadYards: number;
    readonly dbReactionSpreadMs: number;
    /** Before his reaction a linebacker takes a read step, up and with the back's visible movement, and a defensive back backpedals, each at this effort (about 1 yd/s or more, so they are seen to move). */
    readonly lbStepEffort: number;
    readonly dbBackpedalEffort: number;
    /** Before his reaction a defensive lineman drives straight ahead to this y (just across the line). */
    readonly dlGapYards: number;
    /** A deep defender near the goal line lines up this far short of the end line. */
    readonly deepInsetYards: number;
  };
  /** The box: |x| at most halfWidthYards and y at most depthYards at the snap. */
  readonly box: { readonly halfWidthYards: number; readonly depthYards: number };
  readonly block: LiveBlockKnobs;
  readonly lanes: LiveLaneKnobs;
  readonly cut: LiveCutKnobs;
  readonly tackle: LiveTackleKnobs;
  readonly bigHit: {
    /** Closing speed (yd/s, the tackler's velocity toward the carrier minus the carrier's toward him) at or above which a hit is big. */
    readonly closingSpeed: number;
    /** The carrier is alone when no other player is within this distance of him. */
    readonly aloneYards: number;
    /** Wrap a big hit adds on top of the ordinary hit. */
    readonly wrapBonus: number;
  };
  readonly fumble: {
    /** Chance of a fumble at each new tackler's first wrap, before the two tables. */
    readonly perHit: number;
    /** Multiplier by the carrier's ballSecurity (a carrier without the skill counts as ratings.average). */
    readonly byBallSecurity: LiveTable;
    /** Multiplier by the hit's closing speed, yd/s. */
    readonly byForce: LiveTable;
    /** Share of fumbles the defense recovers. */
    readonly lostShare: number;
  };
}

/** A weighted sum of rating edges: the skill (by position, from a skill map), and base ratings. */
export interface LiveWeights {
  readonly skill?: number | undefined;
  readonly speed?: number | undefined;
  readonly strength?: number | undefined;
  readonly agility?: number | undefined;
  readonly awareness?: number | undefined;
  readonly elusiveness?: number | undefined;
}

/** data/live/inside-run.json block: assignments at the snap and the leverage contest. */
export interface LiveBlockKnobs {
  /** Defenders at the snap with y at most this are the front (linemen and walked-up players); deeper box defenders are the second level. */
  readonly lineDepthYards: number;
  /** A line blocker takes a front defender within this x of him (man over)... */
  readonly overYards: number;
  /** ...or this far to his inside (inside shade). */
  readonly insideYards: number;
  /** An uncovered line blocker doubles a front defender within this distance, then climbs. */
  readonly doubleYards: number;
  /** The second man of a double leaves for his linebacker once the handoff is made or the linebacker is this close. */
  readonly climbYards: number;
  /** A blocker who has lost his man takes the nearest free defender within this distance, ignoring any more than searchBehindYards behind him. */
  readonly searchYards: number;
  readonly searchBehindYards: number;
  /** A blocker who asks to engage a defender within this distance engages him. */
  readonly engageYards: number;
  /** A blocker this far from his man (or no longer asking) drops the block. */
  readonly dropYards: number;
  /** Engaged bodies hold this distance apart. */
  readonly contactYards: number;
  /** Share of the gap to contact distance a blocker closes in one tick. */
  readonly holdShare: number;
  readonly maxBlockers: number;
  /** An engagement ends quietly once the carrier (after the handoff) is this far past the defender. */
  readonly releaseYards: number;
  readonly skill: Readonly<Record<string, string>>;
  readonly blockerWeights: LiveWeights;
  /** Power by the blocker's position, added to his weighted edges. */
  readonly blockerBase: Readonly<Record<string, number>>;
  readonly defenderSkill: Readonly<Record<string, string>>;
  readonly defenderWeights: LiveWeights;
  readonly defenderBase: Readonly<Record<string, number>>;
  /** A double team adds this, plus doubleShare of the second blocker's power. */
  readonly doubleBonus: number;
  readonly doubleShare: number;
  /** Taken from a defender's power on a tick he does not ask to shed. */
  readonly passivePenalty: number;
  /** Leverage per tick: driftPerTick x (blocker power - defender power) + biasPerTick + noise x noisePerTick. */
  readonly driftPerTick: number;
  readonly biasPerTick: number;
  readonly noisePerTick: number;
  /** Leverage at first contact: noise x startNoise (the get-off), before any drift. */
  readonly startNoise: number;
  readonly noiseDraws: number;
  /** At or above driveAt the defender is driven back and gets no arm tackle, unless the runner is right up against him; leverage is held at driveMax at most. */
  readonly driveAt: number;
  readonly driveMax: number;
  /** At or below -shedAt the defender sheds the block (blockBeaten). */
  readonly shedAt: number;
  /** The block's axis: downfield (1) plus this much sideways away from the called hole, made a unit vector. */
  readonly washLateral: number;
  /** A defender within this of the hole's x is washed away from his blocker's side instead. */
  readonly washCenterYards: number;
  /** Speed of the engaged pair along the block's axis by leverage, yd/s (negative: the defender pushes the blocker back). */
  readonly pushByLeverage: LiveTable;
  /** Share of a defender's top speed he can slide sideways along the block while engaged. */
  readonly slideShare: number;
  /** Ticks a shed blocker cannot engage. */
  readonly stunTicks: number;
}

export type LiveLane = "aLeft" | "aRight" | "bLeft" | "bRight" | "bounce";

/** data/live/inside-run.json lanes: the designed lanes the carrier reads. */
export interface LiveLaneKnobs {
  /** The four inside lanes by x at the line. */
  readonly inside: readonly { readonly id: Exclude<LiveLane, "bounce">; readonly x: number }[];
  /** A carrier who crosses the line at |x| at or past this has bounced. */
  readonly bounceX: number;
  /** The bounce lane he reads is at this |x|, on the designed lane's side. */
  readonly bounceAimX: number;
  /** The lane point's y (just past the line). */
  readonly readY: number;
  /** His heading names the lane he is committed to once its downfield part is over this. */
  readonly commitHeadingY: number;
  /** Open space is the distance from the lane point to the nearest defender, at most this. */
  readonly openCapYards: number;
  /** An engaged defender counts this much farther from a lane. */
  readonly engagedExtraYards: number;
  /** Score lost per yard the lane is across from the carrier. */
  readonly distanceCost: number;
  /** Score added to the called lane (nearest the formation's laneX). */
  readonly designBonus: number;
  /** Score added, after his read, to the lane he is already heading for. */
  readonly commitBonus: number;
  /** Within creaseFromYards of the lane line he aims at the crease: the most room between bodies at the line, over creaseSteps steps each side of his lane out to creaseSpanYards. */
  readonly creaseFromYards: number;
  readonly creaseSpanYards: number;
  readonly creaseSteps: number;
  /** At the tick he crosses the line, no free defender within this distance in front of him means the hole opened. */
  readonly holeYards: number;
  /** The hole's event names the nearest held defender (and his blocker) inside this share of holeYards squared (squared distance). */
  readonly heldHoleShare: number;
}

/** data/live/inside-run.json cut: the carrier's cut and the contest with the defender closing on him. */
export interface LiveCutKnobs {
  /** The AI cuts when a free defender in front of him is within this distance; the sim resolves a cut on a defender within it. */
  readonly rangeYards: number;
  /** In front: the cosine between his heading and the defender is at least this. */
  readonly frontCos: number;
  readonly cooldownTicks: number;
  /** The largest heading change on a cut tick (unit rotation, no trig in the sim). */
  readonly turnPerTick: { readonly cos: number; readonly sin: number };
  /** Share of his speed he keeps on a cut, by his cut edge. */
  readonly keepByEdge: LiveTable;
  readonly carrierWeights: LiveWeights;
  readonly defenderWeights: LiveWeights;
  /** Chance the cut beats the defender, by the carrier's cut power minus the defender's. */
  readonly winByEdge: LiveTable;
  /** A beaten defender cannot tackle for this many ticks and keeps this share of his speed, which he gets back evenly over the same ticks. */
  readonly stunTicks: number;
  readonly stunSpeedShare: number;
}

/** data/live/inside-run.json tackle: the tackle contest and the wrap total. */
export interface LiveTackleKnobs {
  /** A free defender within this distance who asks to tackle rolls a contest each tick. */
  readonly radiusYards: number;
  readonly skill: Readonly<Record<string, string>>;
  /** Tackler weights for a position with a tackling skill, and for one without (corners and safeties: Strength and Speed). */
  readonly withSkill: LiveWeights;
  readonly noSkill: LiveWeights;
  readonly tacklerBase: Readonly<Record<string, number>>;
  readonly carrierWeights: LiveWeights;
  /** Added to the tackler's score by the cosine between the carrier's heading and the line from tackler to carrier (-1 head on, 1 from behind). */
  readonly angleEdge: LiveTable;
  /** First contact, by score (tackler minus carrier): chance of a wrap, and of the carrier running through (the rest is a miss). */
  readonly wrapByScore: LiveTable;
  readonly breakByScore: LiveTable;
  /** Each later tick a wrapped tackler holds on, the chance the carrier breaks free, by score. */
  readonly holdBreakByScore: LiveTable;
  /** A defender held in a block who reaches for the carrier: chance of a wrap by score (an arm tackle: a wrap or nothing). */
  readonly offBlockWrapByScore: LiveTable;
  /** Wrap added by the first contact and by each tick held, times the tackler's Strength table. */
  readonly wrapHit: number;
  readonly wrapHold: number;
  readonly wrapByStrength: LiveTable;
  /** The carrier is down when the wrap total reaches this. */
  readonly downAt: number;
  /** Down, he falls forward: forward progress gains this many yards by his carry power's edge. */
  readonly fallByCarry: LiveTable;
  /** Speed (yd/s) the carrier loses each tick for each tackler on him. */
  readonly dragPerTackler: number;
  /** A missed tackler cannot tackle for this many ticks and keeps this share of his speed, which he gets back evenly over the same ticks. */
  readonly missStunTicks: number;
  readonly missSpeedShare: number;
  /** A tackler the carrier broke cannot tackle for this many ticks, and slows and recovers as a missed one does (missSpeedShare). */
  readonly brokenStunTicks: number;
  /** A defender being driven back can still reach a runner inside this share of a squared squeeze width (squared distance). */
  readonly lapShare: number;
}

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
  /** Par for a run, in yards: a defender's event is worth the yards the play fell short of it. */
  readonly par: number;
  /** Tie order for the decisive event, first wins. Only these types can be decisive. */
  readonly order: readonly LiveEventType[];
  /** Templates by event type and by the gain's sign: gain (more than 0), none (0), loss (less than 0). */
  readonly templates: Readonly<Partial<Record<LiveEventType, { readonly gain: string; readonly none: string; readonly loss: string }>>>;
  /** Endings told after the decisive event when they are not it: the play's last event of these types. */
  readonly tell: readonly LiveEventType[];
  /** The line for a play with no decisive event: only the gain, never a cause. */
  readonly plain: { readonly gain: string; readonly none: string; readonly loss: string };
  readonly units: { readonly one: string; readonly many: string };
  /** The {lane} slot's words. */
  readonly lanes: Readonly<Record<LiveLane, string>>;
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
  /** Locked in a block (a blocker and the defender he holds); anyone can see it. */
  readonly engaged: boolean;
}

export type LivePlayerStatus = "waiting" | "moving" | "carrier" | "engaged" | "down";

/** A player's assignment at the snap, as text, with the player it names (if any). */
export interface Assignment {
  readonly text: string;
  readonly target: PlayerId | null;
  /** A blocker's second target: the linebacker he climbs to after a double team. */
  readonly then: PlayerId | null;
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
    /** Ticks until each action can be used again: cut (the carrier), tackle (a defender who missed or was beaten), engage (a blocker who was shed). */
    readonly cooldowns: Readonly<Partial<Record<IntentAction, number>>>;
    /** Who he is locked in a block with (for a defender held by two, the first blocker); else null. */
    readonly engagedWith: PlayerId | null;
  };
  /** Every player on the field, in index order, including self. */
  readonly players: readonly SeenPlayer[];
  readonly ball: { readonly x: number; readonly y: number; readonly carrierId: PlayerId | null; readonly handoffTick: number | null };
  /** The formation's handoff spots and tick (the play call, which both teams' coaches know once it is run). */
  readonly handoff: LiveHandoffSpot;
  /** Line of scrimmage is y = 0. */
  readonly goalLineY: number;
  /** The line to gain (the first-down line, or the goal line when it is nearer), y from the line of scrimmage: what the scoreboard shows. */
  readonly toGainY: number;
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
  "handoff", "holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "tackle", "touchdown", "safety", "outOfBounds", "tickCap",
] as const;
export type LiveEventType = (typeof LIVE_EVENT_TYPES)[number];

export interface LiveEvent {
  readonly type: LiveEventType;
  readonly tick: number;
  /** The ball carrier at the event (the quarterback before the handoff). */
  readonly carrier: PlayerId;
  /**
   * The other player in it: the quarterback on a handoff; the defender on blockBeaten (who shed),
   * cut (who was beaten), missedTackle, brokenTackle, bigHit, fumble (who hit him), tackle and
   * stuffed (the first tackler still on him); on holeOpened the engaged defender nearest the hole,
   * if any; else null.
   */
  readonly other: PlayerId | null;
  /** The offensive blocker in it: blockBeaten (who was beaten), holeOpened (who holds the defender in other); else null. */
  readonly blocker?: PlayerId | null;
  /** holeOpened and bounce: the lane he crossed the line in; else null. */
  readonly lane?: LiveLane | null;
  /** The carrier's forward progress at the event, yards from the line of scrimmage. */
  readonly progress: number;
  /** tickCap only: the whistle came because the runner's progress stopped, not at the cap. */
  readonly stopped?: true;
  /** Change in forward progress from this event to the next event (or the whistle). Set when the play ends. */
  swing: number;
}

/**
 * whistled: the ball dead at forward progress with nobody making a tackle, because the runner's
 * progress stopped (Joseph's ruling, 2026-12-26) or, as a safeguard, at the tick cap (spec, LiveRun,
 * amended 2026-12-12; LiveRun.tickCapped tells the two apart). Its event is tickCap for both.
 */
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
  /**
   * Logged with the play. The Rng passed in must come from it (Rng.fromSeed(seed)), either fresh or
   * after draws made the same way every time before the play: the replay harness draws the defense
   * preset first, so its plays replay through replayHarnessPlay, not from the seed alone.
   */
  readonly seed: number;
  /** Yards to the opponent's goal line, 1 to 99. */
  readonly yardLine100: number;
  readonly down: number;
  /** Yards to the line to gain, at least 1. A distance past the goal line plays as goal to go: the line to gain is capped at the goal line, not refused. */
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

