// The field animation as data: timeline(input, templates, ctx) returns dense keys (every 25 ms)
// for every mark, the ball and its height, the paths and the labels. Pure, with no Rng and no
// outcome logic (spec A1): the same event always gives the same timeline.
//
// docs/specs/m2-play-calling-and-motion.md:
// - Pre-snap: t = 0 starts the line-up. A side still in its huddle breaks it to its alignment
//   (450 ms, with the run-off clock running at the same time), then everyone is set (300 ms), then
//   the snap. Huddle spots come from the layout only, never from anyone's call (P1).
// - Facts are anchors, fixed in time and place: the snap, handoff, throw, catch, interception,
//   fumble, sack, kick, landing, the dead spot at the whistle, the tackler at the ball (decision 10).
//   Only the engine's named players touch the ball.
// - Everyone else moves from the snap (Joseph: all 22 move as in a real play), starting within
//   150 ms: the line blocks and rushes and stops at contact, receivers run routes, backs run, block
//   or check down, linebackers read then flow or drop, defensive backs backpedal and cover, and
//   once the ball is caught or handed off everyone pursues. Unnamed defenders keep 2.5 yards from
//   the ball and out of the carrier's lane (contract 3), so nothing implies a different result.
// - Screen time comes from geometry (distances and speeds), clamped to motion.json's live range
//   (1.8 to 14.0 s since revision 2026-11-16, was 7.0 s; decision 11).
// - Revision 2026-11-14 (real routes and slower pace): receivers run their role's route at their
//   own pace with a plant at each break, then their finish (sit, continue, block, stalk) until the
//   read; the target leaves his route where it comes nearest the catch; the throw waits for him up
//   to throwHold; defenders read-step, pedal, sink in zones, trail in man and rotate, all from the
//   calls (and on runs the play side, from runLocation) only, never the target or the result.
// - The set preview is drawn from the calls (playArt), never from the result (P3).
// - Player reactions (docs/specs/m2-player-reactions.md, slices 1 and 2, PR1 to PR8): on scrimmage
//   plays a player's own ratings set his reaction to the read (and a DL's release), how it varies from
//   play to play (a hash of his id and the state before the snap, no Rng) and how he pursues (lead,
//   turn). The engine's tackler: next point.
// - The tackler (docs/specs/m2-tackler-merged.md, TM1 to TM9), scrimmage plays: he leaves his unnamed
//   track at the throw, the handoff or a QB's read plus his own reaction, runs at no more than his own
//   top speed (TOP_SHARE), and the raw whistle is extended only as far as that needs (tackleExt).
//   Before the read they set his man trail and cushion, his stalk lag, his bite on play action and
//   his pace through a break, from ids, ratings and calls only. With no ratings, and on every kick,
//   kneel and spike, nothing changes.
//
// Frame: the play's frame. y is yards from the offense's goal line (0) to the other goal line
// (100), the end lines at -10 and 110 (from the rule set); x is 0 to 53.3 from the offense's left.

import type { BaseRating, PlayResult, POSITION_SKILLS } from "@clipboard-football/shared";
import { besideOf, PARTICIPANT_ROLES, readDetail, type OnFieldSlot, type ParticipantRole, type PlayEvent } from "../engine/types";
import { defenseArt, ELIGIBLE, huddleSpots, landmark, lineContactFor, lineKeys, lineUp, lookup, offenseArt, PASS_LEAVES, placeRoute, readFamily, receiverRoles, routeChain, routeKey, RUN_LEAVES, type Art, type Bounds, type FieldWp, type Sides } from "./art";
import { at, clampX, creep, cursorAt, creepAlong, cruise, drive, FIELD_WIDTH, fillet, follow, grid, join, MID_X, pursue, RAMP, ringFix, runRoute, settleWarp, withRouteMemo, sitDrift, stretch, velocity, acrossOut, type Across, type FollowOpts, type Key, type PursueSpread, type RingEase, type Pt, type RouteWp } from "./motion";
import { decorateBoth, hashUnit, periodOf, stratify, type DecorateOpts } from "./natural";
import { facingAt } from "./poses";
import { chooseCatch, sidelinePath, type SidelineOpts } from "./sideline";
import type { Motion, Pair, RatingBy, Route, Templates } from "./templates";

export { at, FIELD_WIDTH, MID_X, type Key, type Pt };

export interface TLMark {
  readonly slot: string;
  readonly side: "O" | "X";
  readonly position: string;
  readonly playerId: string;
  readonly keys: readonly Key[];
  /** Roles the engine credited this player with on this play. */
  readonly roles: readonly ParticipantRole[];
  /** Moved by facts (or the unit that handles the ball by the call), not by the diagram. */
  readonly fact: boolean;
  /** The path is drawn up to this time: the read for unnamed players (decision 13), the whistle for named ones. */
  readonly pathEnd: number;
  /** How the drawn path ends: a block tick for engaged offensive linemen, an arrowhead for other offense, nothing for defense. */
  readonly pathStyle: "block" | "arrow" | "none";
  /** Starts the play in a huddle (no number until the set). */
  readonly huddle: boolean;
  /** Natural motion (spec revision 2026-11-15): his own values and what the governor used, for tests. */
  readonly nat?: MarkNat;
  /**
   * Display only (docs/specs/m2-8bit-players.md, Timeline additions): the hand fight's window and
   * partner, the same value as nat.engaged without its axis, for the figure's engaged pose. Moves no key.
   */
  readonly engaged?: { readonly from: number; readonly to: number; readonly partner: string | null };
  /**
   * Display only (docs/specs/m2-8bit-players.md, the pose measures, lead 2026-12-13): his sway-free
   * path, the same drawing with the idle sway's weight at zero (every other offset, the ring, the
   * speed limits and the settle applied the same), which the figure's speed, heading and stride read.
   * Present only where it differs from `keys`. Moves no key.
   */
  readonly poseKeys?: readonly Key[];
}

/**
 * One mark's natural-motion record (NM1 to NM8), for tests and playtest only: his own top speed,
 * acceleration, reaction and start offset (NM4, from his id), the time scale, his departure, the
 * fact anchors he meets exactly, the designed arcs, the anchor-demanded legs and, for an engaged
 * lineman, the hand fight's window and axis. Never shown.
 */
export interface MarkNat {
  /** Own top speed, yd/s at 1x on the raw clock (divide by k for the screen clock). */
  readonly top: number;
  readonly accelMs: number;
  readonly reactionMs: number;
  /** His start offset from the spread (ms, added to the table start). */
  readonly startSpreadMs: number;
  /** The live time scale (decision 11). */
  readonly k: number;
  readonly dep: number;
  readonly anchors: readonly Key[];
  readonly arcs: readonly (readonly [number, number])[];
  readonly demanded: readonly { readonly t0: number; readonly t1: number; readonly mean: number }[];
  /** The settle's slow-down starts here (Infinity for the holder, tackler and sacker). */
  readonly settleFrom: number;
  readonly engaged?: { readonly from: number; readonly to: number; readonly axis: Pt; readonly partner: string | null };
  /**
   * Player reactions (docs/specs/m2-player-reactions.md, PR15), on scrimmage plays only: his
   * scheduled reaction to the read with every term (readMs), the delay applied (equal to readMs for
   * an unnamed mark, at most that for a named one, PR6; for the tackler his departure minus his event,
   * TM8, so the event is pursueAt - delayMs, and 0 when he has legs of his own), the screen time he
   * leaves his track for the ball as scheduled (it may be past liveEnd; null for a mark that never pursues), his play
   * variation v for the read in [-1, 1] (PR4), and his pursuit values (PR5): the lead, his share on
   * the turn rate and the lateral limit, and that limit in yd/s^2 on the raw clock. Slice 2, from his
   * id, the calls and ratings only: the defender he shadows when he stalks (stalkOf, else null), and,
   * present when they apply to him, the lag and cushion of his man trail, his stalk lag (ms and yards
   * as drawn, all terms in), and his shares on a play-action bite and on the pace of a break (PR7, PR8).
   */
  readonly react?: {
    readonly readMs: number;
    readonly delayMs: number;
    readonly pursueAt: number | null;
    readonly vary: number;
    readonly leadMs: number;
    readonly turnShare: number;
    readonly lateralAccel: number;
    readonly stalkOf: string | null;
    readonly manLagMs?: number;
    readonly cushionYards?: number;
    readonly stalkLagMs?: number;
    readonly biteShare?: number;
    readonly breakPaceShare?: number;
    /** Only with the test hook ctx.reportEased: the old whistle (screen ms) from which eased() eased his pursuit. */
    readonly easedAt?: number;
  };
}

/** A rating motion can read by name: a base rating or a position skill. */
type RatingName = BaseRating | (typeof POSITION_SKILLS)[keyof typeof POSITION_SKILLS][number];

export interface TLPath {
  readonly kind: "offense" | "defense" | "ball";
  readonly points: readonly Pt[];
  readonly start: number;
  readonly end: number;
}

export interface TLLabel {
  readonly text: string;
  readonly at: Pt;
  readonly t: number;
  /** The PlayResult (or after-snapshot) field the label states, so a test can check it. */
  readonly source: string;
}

export interface ScaleKey {
  readonly t: number;
  readonly s: number;
}

export interface Timeline {
  readonly los: number;
  readonly firstDown: number | null;
  /** The line-up phase: huddles break and the run-off clock counts down (0 when neither happens). */
  readonly lineUpMs: number;
  readonly runoffMs: number;
  readonly runoff: { readonly from: number; readonly to: number } | null;
  /** The set starts here; the snap at snapAt. */
  readonly setAt: number;
  readonly snapAt: number;
  readonly liveEnd: number;
  /** The settle runs from liveEnd for settleMs, inside the hold. */
  readonly settleMs: number;
  readonly holdMs: number;
  readonly total: number;
  readonly marks: readonly TLMark[];
  readonly ball: readonly Key[];
  /** The ball's drawn size (1 at rest; larger with height in flight). */
  readonly ballScale: readonly ScaleKey[];
  readonly paths: readonly TLPath[];
  readonly labels: readonly TLLabel[];
  readonly flags: readonly TLLabel[];
  /** The player holding the ball at the whistle, from the engine; null when nobody does or the engine didn't say. */
  readonly holder: string | null;
  /** The engine's tackler, whose mark ends at the ball. */
  readonly tackler: string | null;
  /** Players named in the play: their numbers show during the live play. */
  readonly involved: readonly string[];
  /** Marks with the ring: the holder at the whistle, a pre-snap fouler, a standout. */
  readonly rings: readonly string[];
  /** After the snap window the center and QB no longer handle the ball. */
  readonly snapWindowEnd: number;
  /** The read: the handoff, the throw, a QB crossing the line, or a kick landing. Pursuit starts here. */
  readonly read: number;
  /** The human's own call drawn faint from the set to the snap (decision 9): from the calls only. */
  readonly preview: Art | null;
  /**
   * Kickoffs, onside kicks and punts (calling screen pass Q4): every player the result doesn't name
   * draws a trail fading out over fadeMs (timeline ms) behind him, and no path at the whistle.
   * Absent on every other play (scrimmage paths draw as before).
   */
  readonly kickTrail?: { readonly fadeMs: number };
  /**
   * Data problems met while building (States: a mark that resolves no template), each naming the
   * file and key. timeline() stays pure; the caller logs them. Absent on frames built elsewhere.
   */
  readonly warnings?: readonly string[];
  /**
   * How an incompletion was drawn (spec amendment 2026-11-15, A3), for tests and the PERF report
   * only: a display guess, never shown as text and never a fact. Absent on every other play.
   */
  readonly miss?: { readonly kind: MissKind | null; readonly breaker: string | null; readonly at: Pt; readonly catchT: number; readonly throwT: number };
  /**
   * A kickoff return (spec amendment 2026-11-15, KR1 to KR9), for tests and playtest only: the
   * returner, the blockers and the coverage as KR defines them, the planned blocks (blocker,
   * coverage man, contact time), the side he cut to (null on a return too short to cut) and whether
   * that side was the id hash's (a tie at the cut). Absent on every other play.
   */
  readonly kickReturn?: { readonly returner: string; readonly blockers: readonly string[]; readonly coverage: readonly string[]; readonly blocks: readonly { readonly blocker: string; readonly coverage: string; readonly from: number }[]; readonly cutSide: -1 | 1 | null; readonly hashSide: -1 | 1 };
  /**
   * Display only (docs/specs/m2-8bit-players.md, Timeline additions), for the passer's throw pose: the
   * mark with the passer role, the ball path's start (the release) and its last point. Present only on
   * a pass with a drawn passer mark and a ball path. Moves no key.
   */
  readonly throw?: { readonly player: string; readonly t: number; readonly to: Pt };
  /**
   * Display only (same spec), for the down pose: the holder at the whistle, when the engine named a
   * tackler or sacker, the play ended neither out of bounds nor in a touchdown, and the ball stays on
   * him from the whistle to the end. `t` is liveEnd; `head` 1 is head to the right, away from the man
   * who brought him down. Moves no key.
   */
  readonly down?: { readonly player: string; readonly t: number; readonly head: -1 | 1 };
  /**
   * Display only (same spec, the held ball, lead 2026-12-14): who holds the ball when, from the
   * engine's ball segments (a carry, a passer up to his release, a receiver from his catch), in
   * timeline ms, each player's back-to-back holds as one, only for drawn marks. field.ts reads it to
   * draw a held ball on the torso below the helmet. Absent when nobody holds the ball. Moves no key.
   */
  readonly held?: readonly { readonly player: string; readonly from: number; readonly to: number }[];
  /**
   * fx.hit (docs/specs/m2-in-game-fun.md C4): the contact the engine named, at most one a play (a strip
   * beats a sack, which beats a tackle for a loss), at the ball's spot at `t` (timeline ms), by the
   * defender it names. Display only: built from the plan's anchors, it moves no key and adds no scrub
   * tick. Every hit ends by the whistle (`t + dur.slow <= liveEnd`). Absent on a play with none.
   */
  readonly hits?: readonly Hit[];
  /**
   * moment.standout (C1): the play event's standout, when his mark is drawn; the plate goes beside
   * his mark where the play ended. The same fields as moments.StandoutWho. Absent on every other play.
   */
  readonly standout?: { readonly player: string; readonly number: number; readonly name?: string; readonly ratingLabel?: string; readonly value: number; readonly beside?: string; readonly called?: string; readonly first?: boolean };
}

/**
 * fx.hit's run, timeline ms: tokens.ts DUR.slow, written here because timeline.ts imports no UI
 * module (A1). in-game-fun.test.ts holds the two equal.
 */
export const HIT_MS = 260;

/**
 * Whether a play counts as run, as topbar.playStood reads it (the sim's playStands), for fx.hit's
 * tackle for a loss: not a no-play, no offsetting fouls, any accepted foul enforced after the down.
 */
function stoodFor(ev: PlayEvent, penalties: Readonly<Record<string, { readonly enforcement: string }>>): boolean {
  if (ev.play.kind === "noPlay") return false;
  const p = ev.penalty;
  if (p === null || (p.kind !== "offset" && p.kind !== "accept")) return true;
  if (p.kind === "offset") return false;
  const foul = (ev.play.fouls ?? [])[p.foul ?? -1] as { readonly penalty?: string } | undefined;
  return foul === undefined || penalties[foul.penalty ?? ""]?.enforcement === "succeedingSpot";
}

/** The gain from scrimmage as text.gainOf reads it: the engine's yards when the offense kept the ball, else to the end spot. */
function gainFor(ev: PlayEvent): number {
  const { play, before } = ev;
  if (!("end" in play) || play.end === undefined) return 0;
  const yards = readDetail(play).yards;
  if (yards !== undefined && play.end.possession === "offense") return Math.min(yards, 100 - before.spot);
  return Math.max(0, Math.min(100, play.end.spot)) - before.spot;
}

/** One fx.hit: when (timeline ms) and where (field yards) the ring starts, and whose contact it is. */
export interface Hit {
  readonly t: number;
  readonly at: Pt;
  readonly by: string;
  readonly kind: "strip" | "sack" | "loss";
}

/** How timeline() builds a kickoff return (KR7): the cut's side and how far upfield he runs before it. */
interface KrOpt {
  readonly side?: -1 | 1;
  readonly up?: number;
  /** Stop after planning the blocks and return the cut choices (timeline()'s plan-only pass). */
  readonly planOnly?: boolean;
  /** The plan-only pass's blocks, used again by the build (they don't depend on the cut). */
  readonly blocks?: KrBlocks;
}

/** The planned blocks of a kickoff return and what the leaders are built from, for one time scale. */
interface KrBlocks {
  readonly k: number;
  readonly liveEnd: number;
  readonly keys: ReadonlyMap<string, { ks: Key[]; readFor: number }>;
  readonly pairs: readonly KrPair[];
  readonly blockers: readonly string[];
  readonly sorted: readonly string[];
  readonly usedB: ReadonlySet<string>;
  readonly setup: ReadonlyMap<string, { B1: Pt; t1: number; upfield: boolean; keys: Key[] }>;
  readonly tacklerAts: readonly ((t: number) => Pt)[];
  readonly offTackler: number;
}

/** A cut the planned blocks support: his side, how far upfield (yd) before the corner, and whether blocks decide it (else a tie). */
interface KrChoice extends KrOpt {
  readonly side: -1 | 1;
  readonly up: number;
  readonly decided: boolean;
}

/** A planned kickoff return block: the blocker meets the coverage man at `from`; `axis` points from the blocker to him. */
interface KrPair {
  readonly blocker: string;
  readonly coverage: string;
  readonly from: number;
  readonly axis: Pt;
}

interface KrPlan {
  readonly keys: Map<string, { ks: Key[]; readFor: number }>;
  readonly pairs: readonly KrPair[];
  readonly blockers: readonly string[];
  readonly coverage: readonly string[];
  /** Every return-unit mark's hang setup, from the set to his reaction after the catch (a recoverer's track until his read). */
  readonly setup: ReadonlyMap<string, readonly Key[]>;
}

/** The kinds of drawn miss (A3). */
export type MissKind = "breakup" | "overthrow" | "behind" | "short";

export interface TimelineInput {
  readonly event: PlayEvent;
  /** Seconds the clock ran before this snap (the run-off event), 0 for none. */
  readonly runoffSeconds: number;
  /** The try's kick spot in the offense's frame (GameState.trySpots.kick), for an extra point. */
  readonly tryKickSpot?: number;
  /** The side the human coaches on this play; null or absent for none (no huddle, no preview). */
  readonly human?: "offense" | "defense" | null;
  /** The human's side starts lined up (after the Calling state) or in its huddle (Same call). */
  readonly ownStart?: "lined" | "huddle";
}

export interface TimelineCtx {
  /** personnel.json presetPackage: the defense alignment for a preset. */
  readonly presetPackage: Readonly<Record<string, string>>;
  readonly endZoneYards: number;
  /** Jersey numbers by player id, for labels that name a player ("Fumble, recovered by #55"). */
  readonly numbers: Readonly<Record<string, number>>;
  /** Pixels per yard of the current layout, for the line's spacing and the huddle; absent means none. */
  readonly pxPerYard?: number;
  readonly markPx?: number;
  readonly motion: Motion;
  /** Test hook (R-C20): draw every incompletion with this kind of miss, whatever the geometry says. */
  readonly forceMiss?: MissKind;
  /** Test hook (natural motion, States): false draws the raw keys, with no governor (N6 and playtest A/B only). */
  readonly natural?: boolean;
  /** Test hook (round 6): false draws the ring's push in one key, as before the 2026-11-28 easing (ringEase), to compare against. */
  readonly ringEase?: boolean;
  /**
   * Test hook (the ring-push readers ringPushFrom and PR-C7's firstRingPush): with `natural` false,
   * true pushes nobody while a ball is in the air (flightR gives 0, as with natural motion on).
   * Absent or false, and always with natural motion on: no effect. Shipped builds never set it.
   */
  readonly rawFlightRingOff?: boolean;
  /**
   * Test hook (round 10, M5): true adds react.easedAt to each unnamed pursuer TM6b.4's eased() eased on
   * this drawing. Absent or false, the Timeline is byte-identical to a build without the hook. Shipped
   * builds never set it.
   */
  readonly reportEased?: boolean;
  /**
   * Test hook (m2-tackler-merged, TM-C3, TM-C7): on a scrimmage play with a tackler, "planned" draws the
   * carrier's own whistle with no extension, and a number sets the raw whistle (ms after the snap on the
   * unscaled clock: live time / nat.k), never before the planned one. Absent: the whistle is extended as needed.
   */
  readonly whistle?: "planned" | number;
  /**
   * Card ratings by player id (base ratings and his position's skills, 0 to 99), passed like
   * `numbers`: they set how fast each player runs, accelerates and reacts (Joseph, 2026-11-15,
   * decision 12 reversed; motion.json ratings), and how he covers, blocks and breaks
   * (docs/specs/m2-player-reactions.md). A player with none moves at his position's values.
   */
  readonly ratings?: Readonly<Record<string, Readonly<Partial<Record<RatingName, number>>>>>;
  /**
   * rules.penalties (each penalty's enforcement), for whether a tackle for a loss stood (fx.hit, C4,
   * read as the result line reads it). Absent: a play with an accepted foul counts as not standing.
   */
  readonly penalties?: Readonly<Record<string, { readonly enforcement: string }>>;
}

// ---------------------------------------------------------------- units

const LOCATION_X: Readonly<Record<string, number>> = { left: 10, middle: MID_X, right: FIELD_WIDTH - 10 };
const PUNT_LABELS: Readonly<Record<string, string>> = {
  touchback: "Touchback",
  fairCatchShort: "Fair catch",
  fairCatchLong: "Fair catch",
  downedShort: "Downed",
  downedLong: "Downed",
  outOfBoundsShort: "Out of bounds",
  outOfBoundsLong: "Out of bounds",
  muffed: "Muffed",
  blocked: "Blocked",
};

/** An incompletion (spec amendment 2026-11-15, A4, final): the ball's size when it lands (on the ground, at most 0.6). */
const MISS_GROUND = 0.6;
/**
 * R-C18's reading of "a mark holds the ball": the ball within HOLD_YARDS of him for HOLD_MS or more.
 * A miss is placed so the ball never does that with the target (test-writer's reading, 0.5 yd for
 * 150 ms, with a margin: these are checks, not tuning).
 */
const HOLD_YARDS = 0.7;
/** PR6 and TM5: the tackler may leave his unnamed self's path at most this long before he departs, and never before his event. */
const OWN_PATH_MS = 50;
/** TM9: the margin (yd) on the ring kept around the catch point, so a wobble or a chord between keys stays outside it. */
const OFF_CATCH = 0.1;
const HOLD_MS = 100;

type Family = "run" | "pass" | "kick" | "kickoff" | "clock" | "none";

interface Unit {
  readonly offense: { readonly group: "offense" | "kick"; readonly name: string };
  readonly defense: { readonly group: "defense" | "returnUnits"; readonly name: string };
  readonly family: Family;
  readonly leaf: string;
  /** Unnamed offense routes and unnamed defense drops (template keys). */
  readonly routes: string;
  readonly drops: string;
  /** Snap time key in motion.snapMs. */
  readonly snapKey: string;
}

function unitOf(event: PlayEvent): Unit {
  const { play, offense, defense } = event;
  const k = play.kind;
  const leaf = offense.call === "goForTwo" ? (offense.twoPointPlay ?? "") : offense.call;
  if (k === "kickoff" || k === "onsideKick" || (k === "noPlay" && event.before.phase === "kickoff"))
    return { offense: { group: "kick", name: "kickoff" }, defense: { group: "returnUnits", name: "kickoff" }, family: "kickoff", leaf, routes: "cover", drops: "return", snapKey: "kickoff" };
  if (k === "punt" || leaf === "punt") return { offense: { group: "kick", name: "punt" }, defense: { group: "returnUnits", name: "punt" }, family: "kick", leaf: "punt", routes: "cover", drops: "return", snapKey: "punt" };
  if (k === "fieldGoal" || k === "extraPoint" || leaf === "fieldGoal" || leaf === "extraPoint") {
    const name = leaf === "extraPoint" || k === "extraPoint" ? "extraPoint" : "fieldGoal";
    return { offense: { group: "kick", name }, defense: { group: "returnUnits", name: "fieldGoal" }, family: "kick", leaf: name, routes: "kick", drops: "kick", snapKey: name };
  }
  if (k === "kneel" || k === "spike" || leaf === "kneel" || leaf === "spike")
    return { offense: { group: "offense", name: "underCenter" }, defense: { group: "defense", name: "base" }, family: "clock", leaf: k === "spike" || leaf === "spike" ? "spike" : "kneel", routes: "kick", drops: "kick", snapKey: "kneel" };
  const formation = offense.formation ?? "shotgun";
  return { offense: { group: "offense", name: formation }, defense: { group: "defense", name: defense ?? "" }, family: RUN_LEAVES.has(leaf) ? "run" : PASS_LEAVES.has(leaf) ? "pass" : "none", leaf, routes: routeKey(leaf), drops: "", snapKey: formation };
}

// ---------------------------------------------------------------- the plan (raw ms from the snap)

/** A fact mark's movement between two anchors. */
interface Leg {
  readonly pts: readonly Pt[];
  readonly t0: number;
  readonly t1: number;
  readonly restStart: boolean;
  readonly restEnd: boolean;
  /** t0 is a start time in screen ms after the snap (not scaled), as for a mark's first move. */
  readonly fixedStart?: boolean;
  /** A settle (sit drift) from pts[0] toward pts[1]: from speed v0 (yards per raw ms), at most L yards. */
  readonly drift?: { readonly v0: number; readonly L: number; readonly rampMs?: number };
  /** Its own break rounding (a kick returner's cut, KR6); motion.json fillet when absent. */
  readonly fillet?: Motion["fillet"];
  /** The whistle's extension (TM6): this leg's last `ms` (raw) were added; the same run, slowed from `from` (raw) on. */
  readonly stretch?: { readonly from: number; readonly ms: number };
}

type BallSeg =
  | { readonly kind: "hold"; readonly id: string; readonly t0: number; readonly t1: number }
  | {
      readonly kind: "move";
      readonly pts: readonly Pt[];
      readonly t0: number;
      readonly t1: number;
      readonly apex: number;
      readonly endScale: number;
      /** The size it starts at (1 when absent); a ball already on the ground starts low. */
      readonly startScale?: number;
      /** The next segment carries on from this one's size, so it doesn't spring back to 1 at the end. */
      readonly keepScale?: boolean;
      /** The same flight as the segment before it (one path, one flight for the ring). */
      readonly joinPrev?: boolean;
    }
  | { readonly kind: "jump"; readonly to: Pt; readonly t: number };

interface Plan {
  /** The whistle, raw ms from the snap. */
  whistle: number;
  /** Fixed live length (kneel 900, spike 700), else null for the clamp. */
  fixed: number | null;
  read: number;
  legs: Map<string, Leg[]>;
  ball: BallSeg[];
  holder: string | null;
  labels: { text: string; at: Pt; t: number; source: string }[];
  /** The carrier's handoff or catch time (for the release of the line). */
  releaseAt: number;
  /** TM1, the tackler's event on a pass: the throw. Null: the event is the read. */
  event: number | null;
  /** The catch or the pick: when and where the ball arrives (TM9). */
  arrive: { readonly t: number; readonly at: Pt } | null;
  /** The engine's target: he runs his template to the R7 leave point, then to the catch point at catchT. */
  target: { readonly id: string; readonly throwT: number; readonly catchT: number; readonly at: Pt } | null;
  /** Fact marks that settle (a sit drift) after their last leg instead of drifting to the ball. */
  sitAfter: Set<string>;
  /**
   * Named defenders who run their template until the read, then converge on their fact (R9): the
   * interceptor (read: the throw) and the sacker (read: the drop's end).
   */
  converge: Map<string, { readonly read: number; readonly t: number; readonly at: Pt; readonly around?: boolean }>;
  /**
   * An incompletion (spec amendment 2026-11-15, A1 to A5): the throw and the arrival at the aim
   * point, from the calls and the target only. Where the ball lands is resolved on the screen
   * clock, once it is known, so nothing before the throw depends on the kind of miss.
   */
  miss: { readonly id: string | null; readonly throwT: number; readonly catchT: number; readonly from: Pt; readonly aim: Pt; readonly apex: number } | null;
  /** fx.hit's anchors (docs/specs/m2-in-game-fun.md C4), raw ms: the ball leaving the fumbling carrier (the end of his last hold), and the sack. */
  loose?: number;
  sackAt?: number;
}

/** N1 and NM3: a mark runs at most this share of his own top speed; a leg whose mean is above it is anchor-demanded. */
const TOP_SHARE = 1.15;

/**
 * The ring fix (docs/specs/m2-sideline-ring-fix.md, change 1): on an out-of-bounds play the ball counts
 * as carried laterally when it moves faster than this (yd/s, screen clock) over one key, more across the
 * field than up it. A designed shape constant, display only: no data key holds a speed like it.
 */
const LATERAL_BALL_YPS = 2;


/** F1's separation (ruling 5) is held this share inside pursuit.separation.capYards. A display shape constant. */
const SEP_MARGIN = 0.02;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** The distance from p to the segment a-b. */
const segDist = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const u = L < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};
const smoothstepT = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

/** A miss point the drawing showed a defender near, and who (the clear check on the drawn marks). */
interface MissSeen {
  readonly P: Pt;
  readonly id: string;
  readonly d: number;
  /** Where he was drawn at the arrival. */
  readonly at: Pt;
}
/** How many times an incompletion is redrawn when a defender is drawn within clearYards of P. */
const MISS_REDRAWS = 4;

/**
 * The id-hash spreads (NM4) inside one timeline() call, by salt (speed, round 14): every drawing of the
 * play has the same players on the field, so the same spreads. Nothing is kept between calls.
 */
let spreadMemo: Map<string, Map<string, number>> | null = null;

/**
 * The clear check (A3) on where defenders are actually drawn: a miss that is not a break-up is
 * drawn again, with P and the nearest defender recorded, when a defender's drawn mark is within
 * miss.clearYards of P at the arrival. The redraw applies A3 with what was seen: that defender
 * becomes the breaker when he is eligible and within the break-up's pace, else P goes where it
 * reads as a miss. The first drawing's estimate (predictAt) is usually right, so this is rare. Only
 * what happens after the throw changes: frames up to it never depend on P (R-C20).
 */
export function timeline(input: TimelineInput, templates: Templates, ctx: TimelineCtx): Timeline {
  if (spreadMemo !== null) return withRouteMemo(() => timelineOnce(input, templates, ctx));
  spreadMemo = new Map();
  try {
    return withRouteMemo(() => timelineOnce(input, templates, ctx));
  } finally {
    spreadMemo = null;
  }
}

function timelineOnce(input: TimelineInput, templates: Templates, ctx: TimelineCtx): Timeline {
  // A kickoff return: the blocks are planned once (a plan-only pass) and the cut is chosen from them.
  if (input.event.play.kind === "kickoff") {
    const choices = drawCore(input, templates, ctx, [], { planOnly: true });
    if (Array.isArray(choices) && choices.length > 0) return drawReturn(input, templates, ctx, choices);
  }
  const play0 = input.event.play;
  if ("turnover" in play0 && play0.turnover === "interception" && (ctx as DrawCtx).pickFrom === undefined) {
    // F4: the interceptor's place at the throw, from a first drawing with no ratings, so nobody's rating moves the
    // pick, the ball or anyone else (PR-C3); the play is drawn from it.
    const sink: { from?: PickFrom; flight?: PickFlight } = {};
    const { ratings: _ratings, ...unrated } = ctx;
    void _ratings;
    const pre = drawCore(input, templates, { ...unrated, pickSink: sink } satisfies DrawCtx, [], undefined, { ext: 0 });
    if (sink.from !== undefined) {
      const tl0 = pre !== null && !Array.isArray(pre) && "marks" in pre ? (pre as Timeline) : null;
      const thrown = tl0?.paths.find((f) => f.kind === "ball")?.start;
      const line = tl0 === null || thrown === undefined ? [] : tl0.marks.filter((m) => m.position === "OL" || m.position === "DL").map((m) => cursorAt(m.keys)(thrown));
      return drawPlay(input, templates, { ...ctx, pickFrom: { ...sink.from, line, ...(sink.flight === undefined ? {} : { flight: sink.flight }) } } satisfies DrawCtx);
    }
  }
  const first = drawPlay(input, templates, ctx);
  const seen = CHOSE.get(first);
  if (seen === undefined) return first;
  // S6's catch is chosen once by the fall-back (catchChoice), judged on the natural drawing with the
  // caller's ratings, and this drawing catches there (the raw drawing too). Spec, section 4.
  const chosen = catchChoice(input, templates, ctx, first);
  const at = CHOSE.get(chosen) as Pt;
  if (at.x === seen.x && at.y === seen.y) return first;
  // With natural motion on (the caller's drawing), the fall-back's drawing is the one that catches
  // there: the same play and ctx, and the pick only sets the catch point (speed: no redraw).
  return ctx.natural !== false ? chosen : drawPlay(input, templates, { ...ctx, catchPick: { at } } satisfies DrawCtx);
}

/**
 * How a drawing picks S6's catch (internal: only timelineOnce and catchChoice set it): skip the
 * chooser's first n legal points, keep the base catch, or catch at a given point.
 */
type CatchPick = number | "base" | { readonly at: Pt };
/** The context a drawing reads: the caller's, and the fall-back's pick (absent: the chooser's first choice). */
interface DrawCtx extends TimelineCtx {
  readonly catchPick?: CatchPick;
  /**
   * F4 on an interception (internal: only timelineOnce sets it): where the interceptor is at the throw and how he
   * moves then (raw yd per ms), read off a first drawing of the same play. Nothing before the throw depends on the
   * pick (R-C9), so it is where he is on this drawing too; the pick and the ball's hang are timed from it.
   */
  readonly pickFrom?: PickFrom;
  /** The first drawing writes the interceptor's place at the throw here. */
  readonly pickSink?: { from?: PickFrom; flight?: PickFlight };
}
interface PickFrom {
  readonly p: Pt;
  readonly v: Pt;
  /** Every OL and DL at the throw on the same first drawing (no ratings), for the pick's line of flight. */
  readonly line?: readonly Pt[];
  /**
   * The throw on that first drawing (no ratings): where the ball leaves and its flight time to a point. The throw's time
   * and place follow the target's and the QB's ratings, so the pick's place is read from these (PR-C3).
   */
  readonly flight?: PickFlight;
}
interface PickFlight {
  readonly from: Pt;
  readonly fly: (to: Pt) => number;
}
/** The drawings whose catch S6's chooser moved off the base (the fall-back checks only those). */
const MOVED = new WeakSet<Timeline>();
/** The catch point S6 drew, on each drawing that ran S6's choice. */
const CHOSE = new WeakMap<Timeline, Pt>();
/** S6's fall-back: at most this many of the chooser's legal points are drawn (docs/specs/m2-sideline-ring-fix.md, change 4). */
const CATCH_TRIES = 3;
/** PR-C10's peak reading: speeds over keys at least this far apart (ms), so a respot's pair of keys is never read as a speed. */
const PEAK_GAP_MS = 5;

/**
 * Each unnamed mark's (not the tackler, not a named player) fastest drawn speed from the snap to the
 * whistle, as a share of his own top, read as PR-C10 reads it. A mark with no natural-motion record is left out.
 */
function unnamedPeaks(tl: Timeline): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of tl.marks) {
    if (m.playerId === tl.tackler || tl.involved.includes(m.playerId) || m.nat === undefined) continue;
    const ks = m.keys.filter((q) => q.t >= tl.snapAt - 1e-9 && q.t <= tl.liveEnd + 1e-9);
    let v = 0;
    let j = 0;
    for (let i = 0; i < ks.length; i++) {
      const a = ks[i] as Key;
      j = Math.max(j, i);
      while (j < ks.length && (ks[j] as Key).t - a.t < PEAK_GAP_MS - 1e-9) j++;
      if (j >= ks.length) break;
      const b = ks[j] as Key;
      v = Math.max(v, (dist(a, b) / (b.t - a.t)) * 1000);
    }
    out.set(m.playerId, v / (m.nat.top / m.nat.k));
  }
  return out;
}

/**
 * S6's catch and its fall-back (docs/specs/m2-sideline-ring-fix.md, change 4 as amended 2026-12-06;
 * display only). The choice is judged on the natural drawing with the caller's ratings, so the raw
 * drawing catches where the natural one does. A drawing whose catch the chooser moved stands only if
 * no unnamed mark is drawn faster than TOP_SHARE x max(1, his peak with the base catch) of his top.
 * Else the chooser's next legal point is drawn, at most CATCH_TRIES in all; when none stands, the
 * drawing (those tried and the base catch's) whose worst unnamed mark over his top is slowest is kept.
 * Returns the natural drawing kept (its catch: CHOSE). chooseCatch stays pure: this loop is the redraw.
 */
function catchChoice(input: TimelineInput, templates: Templates, ctx: TimelineCtx, first: Timeline): Timeline {
  const plain: TimelineCtx = { ...ctx, natural: true };
  const same = ctx.natural !== false;
  const draw = (pick: CatchPick): Timeline => drawPlay(input, templates, { ...plain, catchPick: pick } satisfies DrawCtx);
  const tl0 = same ? first : draw(0);
  if (!MOVED.has(tl0)) return tl0;
  // The worst unnamed mark's peak over his top.
  const worst = (pk: Map<string, number>): number => Math.max(0, ...pk.values());
  const pk0 = unnamedPeaks(tl0);
  // The bar is never under TOP_SHARE, so a drawing with every unnamed mark at or under it stands
  // whatever the base catch draws: the base drawing is made only when one is over (speed).
  if (worst(pk0) <= TOP_SHARE + 1e-9) return tl0;
  const base = draw("base");
  const before = unnamedPeaks(base);
  const fits = (pk: Map<string, number>): boolean => [...pk].every(([id, v]) => v <= TOP_SHARE * Math.max(1, before.get(id) ?? 0) + 1e-9);
  let best = base;
  let bestW = worst(before);
  for (let i = 0; i < CATCH_TRIES; i++) {
    const tl = i === 0 ? tl0 : draw(i);
    // No legal point left: the chooser gave the base.
    if (!MOVED.has(tl)) break;
    const pk = i === 0 ? pk0 : unnamedPeaks(tl);
    if (fits(pk)) return tl;
    const w = worst(pk);
    if (w < bestW) {
      best = tl;
      bestW = w;
    }
  }
  return best;
}

/** One drawing of a play that is not a kickoff return: the tackler's extension (TM6) or the incompletion's redraws (A3). */
function drawPlay(input: TimelineInput, templates: Templates, ctx: DrawCtx): Timeline {
  const ext = tackleExt(input, templates, ctx);
  if (ext !== null) return ext.draw();
  const seen: MissSeen[] = [];
  for (let i = 0; ; i++) {
    const tl = drawTimeline(input, templates, ctx, seen);
    const m = tl.miss;
    if (m === undefined || m.kind === null || m.kind === "breakup" || ctx.forceMiss !== undefined) return tl;
    let near: { id: string; d: number; at: Pt } | null = null;
    for (const x of tl.marks) {
      if (x.side !== "X") continue;
      const q = at(x.keys, m.catchT);
      const dd = dist(q, m.at);
      if (dd < ctx.motion.miss.clearYards && (near === null || dd < near.d)) near = { id: x.playerId, d: dd, at: { x: q.x, y: q.y } };
    }
    if (near === null) return tl;
    if (i >= MISS_REDRAWS) return { ...tl, warnings: [...(tl.warnings ?? []), `miss: ${near.id} is drawn ${near.d.toFixed(2)} yd from the loose ball after ${MISS_REDRAWS} redraws`] };
    seen.push({ P: m.at, ...near });
  }
}

/** The tackler's drawn run, for the whistle's extension (TM6): his fastest key from his departure, as a share of his cap. */
interface TackleProbe {
  /** 1 or less: his run fits (TM-C1). Infinity: he can't have left yet. */
  readonly over: number;
  /** The time he has for it (ms). */
  readonly legMs: number;
  /** With TackleOpt.setup (round 13): what the search reads off the drawing with no extension. */
  readonly rawBall?: readonly Key[];
  readonly carrierPeak?: number | undefined;
}
/** How drawCore treats the whistle on a scrimmage play with a tackler (TM6): the extension (raw ms), and with `probe` only the marks his run depends on, returning its TackleProbe (null when the play has no such tackler). */
interface TackleOpt {
  /** Raw ms added to the whistle; absent: ctx.whistle's, else none. */
  readonly ext?: number;
  readonly probe?: boolean;
  /** The carrier's peak speed (yd/s, raw clock) as drawn with no extension: the re-timed carry is never drawn faster (TM-C7). */
  readonly carrierCap?: number;
  /** TM6b.3: the ball (raw keys, before natural motion) of the same play drawn with no extension, which every key up to F reads ahead. */
  readonly offBall?: readonly Key[];
  /**
   * With `probe` (round 13, speed): the probe also returns the raw ball and the carrier's peak, which the
   * search otherwise reads off the full drawing with no extension, so a play the search extends never
   * draws that full play (the probe's marks are drawn as on the full drawing: the search's own premise).
   */
  readonly setup?: boolean;
}
/** The carrier's fastest 50 ms (raw) over his carry, read on the raw 25 ms grid from one step after it starts to the whistle (TM-C7's reading). */
function carrierPeakRaw(tl: Timeline): number | undefined {
  const m = tl.holder === null ? undefined : tl.marks.find((x) => x.playerId === tl.holder);
  return carrierPeakOf(m, tl.snapAt, tl.paths.find((x) => x.kind === "ball")?.end ?? tl.read, tl.liveEnd);
}
/** carrierPeakRaw on his mark, the snap, the start of his carry (the first flight's end, else the read) and the whistle. */
function carrierPeakOf(m: TLMark | undefined, snapAt: number, from: number, liveEnd: number): number | undefined {
  if (m === undefined || m.nat === undefined) return undefined;
  const k = m.nat.k;
  const p = (raw: number): Pt => at(m.keys, snapAt + raw * k);
  const r0 = (from - snapAt) / k;
  const r1 = (liveEnd - snapAt) / k;
  let pk = 0;
  for (let i = Math.ceil((r0 + 25) / 25 - 1e-9); i * 25 <= r1 + 1e-9; i++) pk = Math.max(pk, (dist(p(i * 25 + 25), p(i * 25 - 25)) / 50) * 1000);
  return pk;
}

/** The tackler's run as read on a full drawing (scrimmage plays with a tackler only), so the search needn't probe it again. */
const PROBED = new WeakMap<Timeline, TackleProbe>();
/** The ball as built (raw keys, the one pursuit reads) on a drawing with a tackler, for TM6b.3's look ahead. */
const RAW_BALL = new WeakMap<Timeline, readonly Key[]>();
/** A compute cap on the search, not tuning: no play needs this many keys. */
const EXT_KEYS = 1200;

/**
 * TM6: the smallest extension of the raw whistle (on the key grid) at which the tackler's run, as drawn,
 * is at or under TOP_SHARE x his own top speed from his departure to the whistle. Null on every play
 * with no tackler, on every kick, and when the sacker is the tackler: those are drawn as before.
 */
function tackleExt(input: TimelineInput, templates: Templates, ctx: DrawCtx): { readonly draw: () => Timeline } | null {
  const parts = readDetail(input.event.play).participants;
  if (parts?.tackler === undefined || ctx.whistle === "planned") return null;
  const step = ctx.motion.keyMs;
  if (typeof ctx.whistle === "number") {
    // The raw whistle held (a test hook): the carrier is capped as the extension would cap him at that whistle.
    const t0 = drawCore(input, templates, ctx, [], undefined, { ext: 0 }) as Timeline;
    if (!PROBED.has(t0)) return null;
    const k0 = t0.marks[0]?.nat?.k ?? 1;
    if (ctx.whistle <= (t0.liveEnd - t0.snapAt) / k0 + 1e-6) return { draw: () => t0 };
    const cap = carrierPeakRaw(t0);
    const ob0 = RAW_BALL.get(t0);
    return { draw: () => drawCore(input, templates, ctx, [], undefined, { ...(cap === undefined ? {} : { carrierCap: cap }), ...(ob0 === undefined ? {} : { offBall: ob0 }) }) as Timeline };
  }
  // His run with no extension, read first on a probe (round 13, speed): on most plays it fits, and the
  // play as drawn with no extension is the drawing; when it doesn't, that full drawing is never needed.
  const p0 = drawCore(input, templates, ctx, [], undefined, { ext: 0, probe: true, setup: true }) as TackleProbe | null;
  if (p0 === null || p0.over <= 1) {
    const tl = drawCore(input, templates, ctx, [], undefined, { ext: 0 }) as Timeline;
    return { draw: () => tl };
  }
  let tl0: Timeline | null = null;
  const full0 = (): Timeline => (tl0 ??= drawCore(input, templates, ctx, [], undefined, { ext: 0 }) as Timeline);
  // TM6b.3: every drawing with an extension reads ahead on the extension-off ball up to F.
  const offBall = p0.rawBall;
  const probe = (n: number): TackleProbe | null => drawCore(input, templates, ctx, [], undefined, { ext: n * step, probe: true, ...(offBall === undefined ? {} : { offBall }) }) as TackleProbe | null;
  const draw = (n: number, warn?: string, cap?: number): Timeline => {
    const tl = n === 0 ? full0() : (drawCore(input, templates, ctx, [], undefined, { ext: n * step, ...(cap !== undefined ? { carrierCap: cap } : {}), ...(offBall !== undefined ? { offBall } : {}) }) as Timeline);
    if (warn === undefined) return tl;
    const w: Timeline = { ...tl, warnings: [...(tl.warnings ?? []), warn] };
    if (MOVED.has(tl)) MOVED.add(w);
    const at = CHOSE.get(tl);
    if (at !== undefined) CHOSE.set(w, at);
    return w;
  };
  const cap = p0.carrierPeak;
  // `lo` doesn't fit, `hi` does. His speed goes as one over his time less a fixed part (his speed-up and
  // stop), so the next guess comes from the last two probes; bisection when a guess lands outside (lo, hi).
  const seen: { n: number; over: number; leg: number }[] = [{ n: 0, over: p0.over, leg: p0.legMs }];
  let lo = 0;
  let hi = Infinity;
  for (let i = 0; hi - lo > 1; i++) {
    const f = seen.filter((x) => Number.isFinite(x.over));
    const x = f[f.length - 1];
    const y = f[f.length - 2];
    let want = Infinity;
    if (x !== undefined && i < 6) {
      const c = y === undefined || Math.abs(x.over - y.over) < 1e-9 ? 0 : (x.over * x.leg - y.over * y.leg) / (x.over - y.over);
      want = Math.ceil(x.n + (c + x.over * (x.leg - c) - x.leg) / step - 1e-9);
    }
    const n = Math.min(EXT_KEYS, want > lo && want < hi ? want : hi === Infinity ? lo + Math.max(4, lo) : (lo + hi) >> 1);
    if (lo >= EXT_KEYS) return { draw: () => draw(0, "tackler: no extension of the whistle fits his run") };
    const q = probe(n) as TackleProbe;
    seen.push({ n, over: q.over, leg: q.legMs });
    if (q.over <= 1) hi = n;
    else lo = n;
  }
  return { draw: () => draw(hi, undefined, cap) };
}

/**
 * KR7: at his first cut the returner turns to the side with more blockers engaged at that key (as
 * KR4 defines engaged, on the drawn marks), the id hash's side on a tie. The plan-only pass plans
 * the blocks against a band that holds whichever way he cuts, so they are the same for every cut,
 * and lists the cuts their geometry supports (krChoices): the play is then built once with the
 * first. The drawing is checked, and only when it reads otherwise is the next choice built, at most
 * KR_DRAWS in all. The choice is checked on the natural drawing also when the caller asks for raw
 * keys (natural: false, a test hook), so both drawings cut at the same place.
 */
function drawReturn(input: TimelineInput, templates: Templates, ctx: TimelineCtx, choices: readonly KrChoice[]): Timeline {
  const natCtx: TimelineCtx = ctx.natural === false ? { ...ctx, natural: true } : ctx;
  let first: Timeline | null = null;
  for (const c of choices.slice(0, KR_DRAWS)) {
    const x = drawTimeline(input, templates, natCtx, [], c);
    first ??= x;
    if (cutReads(x, ctx.motion)) return ctx.natural === false ? drawTimeline(input, templates, ctx, [], c) : x;
  }
  const f = ctx.natural === false ? drawTimeline(input, templates, ctx, [], choices[0] as KrChoice) : (first as Timeline);
  return { ...f, warnings: [...(f.warnings ?? []), "kickReturn: no cut tried reads toward the drawn blocks"] };
}

/** At most this many builds of one kickoff return (a compute cap, not tuning): the first choice, then fallbacks. */
const KR_DRAWS = 3;

/** His first cut points to the side with more engaged blockers, or on a tie to the id hash's side. */
function cutReads(tl: Timeline, M: Motion): boolean {
  const kr = tl.kickReturn;
  if (kr === undefined || kr.cutSide === null) return true;
  const r = cutCount(tl, M);
  return r !== null && r.got === (r.more === 0 ? kr.hashSide : r.more);
}

/**
 * The returner's first heading change of kickReturn.cutDeg or more after the catch (headings over
 * kickReturn.headingMs before and after, from headingMs after the catch), and at that key the side with more blockers
 * engaged (KR4: within engageYards of a coverage mark, in a contact that began where he wasn't
 * behind the carrier by more than behindToleranceYards): +1 right, -1 left, 0 a tie. `got` is the
 * side his new heading points to. Null when he never turns that much.
 */
export function cutCount(tl: Timeline, M: Motion): { t: number; more: -1 | 0 | 1; got: -1 | 1 } | null {
  const kr = tl.kickReturn;
  if (kr === undefined) return null;
  const keysOf = new Map(tl.marks.map((m) => [m.playerId, m.keys]));
  const car = keysOf.get(kr.returner);
  if (car === undefined) return null;
  const K = M.kickReturn;
  const W = K.headingMs;
  const p = (t: number): Pt => at(car, t);
  const grid0 = (t: number): number => Math.ceil(t / M.keyMs - 1e-9) * M.keyMs;
  // From the first key he is upfieldYards past the catch (KR6's upfield phase), at least 300 ms after it.
  const catchPt = p(tl.read);
  let tU = Infinity;
  for (let t = grid0(tl.read); t <= tl.liveEnd + 1e-6; t += M.keyMs)
    if (catchPt.y - p(t).y >= K.upfieldYards - 1e-9) {
      tU = t;
      break;
    }
  if (tU === Infinity) return null;
  let tc: number | null = null;
  for (let t = grid0(Math.max(tU, tl.read + W)); t <= tl.liveEnd - W + 1e-6; t += M.keyMs) {
    const a = p(t - W);
    const b = p(t);
    const c = p(t + W);
    const h0 = Math.atan2(b.y - a.y, b.x - a.x);
    const h1 = Math.atan2(c.y - b.y, c.x - b.x);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.3 || Math.hypot(c.x - b.x, c.y - b.y) < 0.3) continue;
    const d = Math.abs(((h1 - h0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (d >= (K.cutDeg * Math.PI) / 180) {
      tc = t;
      break;
    }
  }
  if (tc === null) return null;
  const here = p(tc);
  let left = 0;
  let right = 0;
  for (const b of kr.blockers) {
    const bk = keysOf.get(b);
    if (bk === undefined) continue;
    const q = at(bk, tc);
    const engaged = kr.coverage.some((c) => {
      const ck = keysOf.get(c);
      if (ck === undefined || dist(q, at(ck, tc)) > K.engageYards) return false;
      let t0 = tc;
      while (t0 - M.keyMs >= tl.snapAt && dist(at(bk, t0 - M.keyMs), at(ck, t0 - M.keyMs)) <= K.engageYards) t0 -= M.keyMs;
      return at(bk, t0).y - p(t0).y <= K.behindToleranceYards;
    });
    if (!engaged) continue;
    if (q.x < here.x) left++;
    else if (q.x > here.x) right++;
  }
  const after = p(tc + W);
  return { t: tc, more: right > left ? 1 : left > right ? -1 : 0, got: after.x >= here.x ? 1 : -1 };
}

function drawTimeline(input: TimelineInput, templates: Templates, ctx: DrawCtx, missSeen: readonly MissSeen[], krOpt?: KrOpt): Timeline {
  return drawCore(input, templates, ctx, missSeen, krOpt) as Timeline;
}

/** The whole drawing, or with krOpt.planOnly the kickoff return's cut choices only (no marks are built), or with tackle.probe the tackler's run only. */
function drawCore(input: TimelineInput, templates: Templates, ctx: DrawCtx, missSeen: readonly MissSeen[], krOpt?: KrOpt, tackle?: TackleOpt): Timeline | KrChoice[] | TackleProbe | null {
  const M = ctx.motion;
  // The sway-free pose path (TLMark.poseKeys) is for the figures: a tackle probe reads only the tackler's drawn keys, so it draws none.
  const wantFree = tackle?.probe !== true;
  const { event } = input;
  const { play, before, after } = event;
  const d = readDetail(play);
  // M2 F (code review): the loop's final standout (a candidate whose play stood), the detail hook as a fallback.
  const star = event.standout ?? d.standout;
  const parts = d.participants ?? {};
  // A deep ball shows at the catch: the plate goes there, and the ring stays on the man with the ball.
  const starBeside = star === undefined ? undefined : besideOf(star.kind, parts);
  const unit = unitOf(event);
  const isKickTry = play.kind === "extraPoint" || (play.kind === "noPlay" && event.offense.call === "extraPoint");
  const los = isKickTry && input.tryKickSpot !== undefined ? input.tryKickSpot : before.spot;
  const endLine = 100 + ctx.endZoneYards;
  const tm = templates.timing;

  // ------------------------------------------------------------ marks at the set
  const onField = d.onField;
  const offSlots = onField?.offense ?? [];
  const defSlots = onField?.defense ?? [];
  const pkg = unit.defense.group === "defense" ? (ctx.presetPackage[unit.defense.name] ?? unit.defense.name) : unit.defense.name;
  const offTmpl = unit.offense.group === "offense" ? templates.offense[unit.offense.name] : templates.kick[unit.offense.name];
  const defTmpl = unit.defense.group === "defense" ? templates.defense[pkg] : templates.returnUnits[unit.defense.name];
  const preset = unit.defense.group === "defense" ? unit.defense.name : null;
  const offStart = lineUp(offSlots, offTmpl, "O", los, templates, ctx.pxPerYard);
  const defStart = lineUp(defSlots, defTmpl, "X", los, templates, ctx.pxPerYard, preset === null ? undefined : templates.presetAlignment[preset]);
  // Receiver roles and the strong side (R1), the play side (R3: runLocation, else strong), the clamps.
  const offRefs = offSlots.map((s) => ({ slot: s.slot, position: s.position }));
  const { roles, strong } = receiverRoles(offRefs, offStart);
  const playSign = d.runLocation === "left" ? -1 : d.runLocation === "right" ? 1 : strong;
  const sides: Sides = { strong, play: playSign };
  const bounds: Bounds = { margin: M.sidelineMarginYards, maxY: endLine - 1 };
  const startOf = new Map<string, Pt>();
  offSlots.forEach((s, i) => startOf.set(s.id, offStart[i] as Pt));
  defSlots.forEach((s, i) => startOf.set(s.id, defStart[i] as Pt));
  const slotOf = new Map<string, OnFieldSlot & { side: "O" | "X"; index: number }>();
  offSlots.forEach((s, i) => slotOf.set(s.id, { ...s, side: "O", index: i }));
  defSlots.forEach((s, i) => slotOf.set(s.id, { ...s, side: "X", index: i }));
  const known = (id: string | undefined): id is string => id !== undefined && startOf.has(id);
  const firstAt = (position: string, slots: readonly OnFieldSlot[]): string | undefined => slots.find((s) => s.position === position)?.id;

  // ------------------------------------------------------------ NM4: each player's own values
  // A stratified spread within each side and position group, from the hash of the player id: never
  // from the calls, the target or the result, and never changing a route, a choice or a card.
  const NAT = M.natural;
  const natural = ctx.natural !== false;
  const spreadOf = (salt: string): Map<string, number> => {
    const hit = spreadMemo?.get(salt);
    if (hit !== undefined) return hit;
    const out = new Map<string, number>();
    const groups = new Map<string, string[]>();
    for (const [id, sl] of slotOf) groups.set(`${sl.side}|${sl.position}`, [...(groups.get(`${sl.side}|${sl.position}`) ?? []), id]);
    for (const ids of groups.values()) for (const [id, v] of stratify(ids, salt)) out.set(id, v);
    spreadMemo?.set(salt, out);
    return out;
  };
  const sTop = spreadOf("top");
  const sAcc = spreadOf("accel");
  const sReact = spreadOf("reaction");
  const sStart = spreadOf("start");
  // The kick rush (spec "Revision 2026-11-29", natural.kickRush; KS-C1 to KS-C6): on a field goal or an
  // extra point each defender leaves his own 0 to releaseMs after the line's release and rushes at his
  // own 1 +- paceShare of today's pace, both stratified per group from the id hash (NM4), never the result.
  const fieldKick = play.kind === "fieldGoal" || play.kind === "extraPoint";
  /** Any kick (F1 and F2 are off on all of them: kick returns take no weave and no sidestep, KR8). */
  const kickKind = fieldKick || play.kind === "kickoff" || play.kind === "onsideKick" || play.kind === "punt";
  /** An interception: F4 holds its ball in the air as long as the interceptor needs, so linemen near it are bounded (boundNear). */
  const picked = "turnover" in play && play.turnover === "interception";
  const sKickRel = spreadOf("kickRush:release");
  const sKickPace = spreadOf("kickRush:pace");
  /**
   * His kick-rush release delay (raw ms) and pace multiplier; 0 and 1 off a field goal or extra point,
   * for the kicking team, and (engineer, 2026-11-29, for the lead) for defenders who don't rush from
   * the line: on LB2 the delay put him under the kick (timeline.test A3, seed 6 play 966, 0.85 yd).
   */
  const rusher = (id: string): boolean => fieldKick && slotOf.get(id)?.side === "X" && slotOf.get(id)?.position === "DL";
  const kickDelay = (id: string): number => (rusher(id) ? (NAT.kickRush.releaseMs * (1 + (sKickRel.get(id) ?? 0))) / 2 : 0);
  const kickPace = (id: string): number => (rusher(id) ? 1 + NAT.kickRush.paceShare * (sKickPace.get(id) ?? 0) : 1);
  // The snap is an anchor: the QB and the snapper (the lineman over the ball) start on the table.
  const snapper = offSlots.filter((x) => x.position === "OL").reduce<{ id: string; d: number } | null>((b, x) => {
    const q = startOf.get(x.id) as Pt;
    const d = Math.abs(q.x - MID_X) + Math.abs(q.y - los);
    return b === null || d < b.d ? { id: x.id, d } : b;
  }, null)?.id;
  /** His own top speed (yd/s at 1x, raw clock), acceleration time, reaction and start offset. */
  // Ratings drive motion (decision 12 reversed): speed scales his top speed, agility his accelMs,
  // awareness his reaction and his start; the hash spread above only breaks ties.
  const RT = M.ratings;
  const rated = (id: string | undefined, r: "speed" | "agility" | "awareness", pick: (b: (typeof RT)["default"]) => readonly [number, number]): number => {
    const v = ctx.ratings?.[id ?? ""]?.[r];
    if (v === undefined) return 0;
    const band = pick(RT.byPosition[slotOf.get(id ?? "")?.position ?? ""] ?? RT.default);
    const f = Math.max(0, Math.min(1, (v - RT.lo) / (RT.hi - RT.lo)));
    return band[0] + (band[1] - band[0]) * f;
  };
  const topOf = (id: string | undefined): number => {
    const pos = slotOf.get(id ?? "")?.position ?? "WR";
    return (M.speed[pos] ?? 13) * (1 + rated(id, "speed", (b) => b.topShare) + NAT.spread.topShare * (sTop.get(id ?? "") ?? 0));
  };
  const accOf = (id: string | undefined): number => {
    const pos = slotOf.get(id ?? "")?.position ?? "WR";
    return (M.accelMs[pos] ?? 300) * (1 + rated(id, "agility", (b) => b.accelShare) + NAT.spread.accelShare * (sAcc.get(id ?? "") ?? 0));
  };
  const reactTable = (pos: string): number => M.reactionMs[pos] ?? M.reactionMs["other"] ?? 150;
  const reactOf = (id: string | undefined): number => {
    const pos = slotOf.get(id ?? "")?.position ?? "WR";
    return Math.max(0, reactTable(pos) + rated(id, "awareness", (b) => b.reactionMs) + NAT.spread.reactionMs * (sReact.get(id ?? "") ?? 0));
  };
  const startSpread = (id: string): number => (slotOf.get(id)?.position === "QB" || id === snapper ? 0 : rated(id, "awareness", (b) => b.startMs) + NAT.spread.startMs * (sStart.get(id) ?? 0));
  /** His start after the snap (ms): the table, the slot offset and his spread, at least 0, at most maxStartMs. */
  const startAfter = (id: string, slowest = false): number => {
    const sl = slotOf.get(id);
    const pos = sl?.position ?? "WR";
    // `slowest`: his start at the slowest end of the awareness band (his own spread kept), PR3's ring release (Joseph, 2026-11-28, B).
    const spread = slowest && pos !== "QB" && id !== snapper && ctx.ratings?.[id]?.awareness !== undefined ? Math.max(...(RT.byPosition[pos] ?? RT.default).startMs) + NAT.spread.startMs * (sStart.get(id) ?? 0) : startSpread(id);
    return Math.min(M.maxStartMs, Math.max(0, (M.startMs[pos] ?? 0) + ((sl?.index ?? 0) % 3) * M.slotOffsetMs + spread));
  };

  // ------------------------------------------------------------ player reactions: own read and pursuit
  // docs/specs/m2-player-reactions.md, slice 1 (PR1 to PR6), designed, display only. On scrimmage
  // plays a player's ratings set his reaction to the read, how it varies from play to play and how
  // he pursues. Every effect is an added term that is nothing without the rating it reads (PR1), and
  // every kick, kneel and spike is drawn as before with or without ratings (PR2: ownRating gives
  // nothing there). Times are screen ms and never scale with k (PR13).
  const SC = RT.scrimmage;
  const scrimmage = unit.family === "run" || unit.family === "pass";
  /** The rating `by` names for his position, on a scrimmage play; undefined when he has none (then he moves as before). */
  const ownRating = (id: string | undefined, by: RatingBy): number | undefined => {
    if (!scrimmage || id === undefined) return undefined;
    const name = by[slotOf.get(id)?.position ?? ""] ?? by.default;
    const v = (ctx.ratings?.[id] as Readonly<Record<string, number | undefined>> | undefined)?.[name];
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  };
  const bandAt = (v: number, band: Pair): number => band[0] + (band[1] - band[0]) * Math.max(0, Math.min(1, (v - RT.lo) / (RT.hi - RT.lo)));
  // PR4: v in [-1, 1] from the hash of his id and the game state before the snap: no Rng, and
  // nothing from the play, the calls, the participants or the state after it.
  const varySalt = `${before.period}|${before.clock}|${before.spot}|${before.down}|${before.distance}|${before.score.home}|${before.score.away}`;
  const varyOf = (id: string, kind: "vary:read" | "vary:lead"): number => 2 * hashUnit(id, `${kind}|${varySalt}`) - 1;
  /**
   * PR3: his scheduled reaction to the read. With the rating: a defender's is max(read.minMs, his
   * table value + his band + his NM4 spread + his variation), the floor last so a higher rating is
   * never later; an offensive mark's the same, added to the 0 he reacts in without it; a defensive
   * lineman's is max(0, his band + his variation), after the line's release. Without the rating it
   * is what it was: reactOf for a defender off the line, 0 for everyone else.
   */
  const readOf = (id: string): number => {
    const sl = slotOf.get(id);
    const lineDL = scrimmage && sl?.side === "X" && sl.position === "DL";
    const a = ownRating(id, SC.by.read);
    if (a === undefined || sl === undefined) return sl?.side === "X" && !lineDL ? reactOf(id) : 0;
    const vary = bandAt(a, SC.read.varyMs) * varyOf(id, "vary:read");
    if (lineDL) return Math.max(0, bandAt(a, SC.read.releaseMs) + vary);
    const base = sl.side === "X" ? reactTable(sl.position) + bandAt(a, SC.read.defenseMs) : bandAt(a, SC.read.offenseMs);
    return Math.max(SC.read.minMs, base + NAT.spread.reactionMs * (sReact.get(id) ?? 0) + vary);
  };
  /** PR5: his pursuit lead (ms): pursuit.leadMs + his band + his variation, kept in leadMinMs to leadMaxMs; pursuit.leadMs without the rating. */
  const pursuitLead = (id: string): number => {
    const a = ownRating(id, SC.by.lead);
    return a === undefined ? M.pursuit.leadMs : Math.max(SC.pursuit.leadMinMs, Math.min(SC.pursuit.leadMaxMs, M.pursuit.leadMs + bandAt(a, SC.pursuit.leadMs) + bandAt(a, SC.pursuit.leadVaryMs) * varyOf(id, "vary:lead")));
  };
  /** PR5: his share on the lateral limit and the turn rate in pursuit (0 without the rating). */
  const turnShareOf = (id: string | undefined): number => {
    const a = ownRating(id, SC.by.turn);
    return a === undefined ? 0 : bandAt(a, SC.pursuit.turnShare);
  };
  const pursuitTurn = (id: string): number => M.pursuit.turnDegPerS * (1 + turnShareOf(id));
  /** A band's value for his rating, added to an effect (0 without the rating it reads, PR1). */
  const ownBand = (id: string, by: RatingBy, band: Pair): number => {
    const v = ownRating(id, by);
    return v === undefined ? 0 : bandAt(v, band);
  };
  /** PR7: how far behind his receiver's template a man defender trails (ms): his coverage and the receiver's route running, at least minLagMs. */
  const manLagOf = (id: string, rcv: string): number => Math.max(Math.min(SC.man.minLagMs, M.man.lagMs), M.man.lagMs + ownBand(id, SC.by.manLag, SC.man.lagMs) + ownBand(rcv, SC.by.receiverLag, SC.man.receiverLagMs));
  /** PR7: a man defender's cushion (yd): the one his drop set uses, and his own term. */
  const manCushionOf = (id: string, dropsName: string): number => (dropsName === "blitz" ? M.man.pressCushionYards : M.man.cushionYards) + ownBand(id, SC.by.cushion, SC.man.cushionYards);
  /** PR7: how far behind his defender a stalking receiver moves (ms). */
  const stalkLagOf = (id: string): number => M.stalk.lagMs + ownBand(id, SC.by.stalkLag, SC.stalk.lagMs);
  /** PR7: his share on the waypoints of a play-action read step (the bite). */
  const biteShareOf = (id: string): number => ownBand(id, SC.by.bite, SC.biteShare);
  /** PR8: the break rounding at his own pace (the pace only: his route's shape is the same). */
  const breakShareOf = (id: string): number => ownBand(id, SC.by.breakPace, SC.breakPaceShare);
  const ownFillet = (id: string): Motion["fillet"] => ({ ...M.fillet, sharpPace: M.fillet.sharpPace * (1 + breakShareOf(id)), roundPace: M.fillet.roundPace * (1 + breakShareOf(id)) });

  // ------------------------------------------------------------ pre-snap phases
  const publicLineup = unit.family === "kick" || unit.family === "kickoff" || unit.family === "clock";
  const human = input.human ?? null;
  const huddled = (side: "O" | "X"): boolean => {
    if (human === null || publicLineup) return false;
    const own = (human === "offense" ? "O" : "X") === side;
    return own ? input.ownStart === "huddle" : true;
  };
  const anyHuddle = offSlots.length > 0 && (huddled("O") || huddled("X"));
  const runoffMs = input.runoffSeconds > 0 ? M.preSnap.runoffMaxMs : 0;
  const lineUpMs = Math.max(anyHuddle ? M.preSnap.lineUpMs : 0, runoffMs);
  const setAt = lineUpMs;
  const snapAt = lineUpMs + M.preSnap.setMs;
  const px = ctx.pxPerYard ?? 11.5;
  const markPx = ctx.markPx ?? Math.max(templates.field.markMinPx, templates.field.markYards * px);
  const huddleOf = (side: "O" | "X", n: number): Pt[] => huddleSpots(n, side, los, px, markPx, M.huddle.offenseBehind, M.huddle.defensePast, M.huddle.markGapPx, ctx.endZoneYards);
  const offHuddle = huddleOf("O", offSlots.length);
  const defHuddle = huddleOf("X", defSlots.length);

  // ------------------------------------------------------------ the plan
  const spotX = (loc: string | undefined): number => (loc === undefined ? MID_X : (LOCATION_X[loc] ?? MID_X));
  const end = "end" in play && play.end !== undefined ? play.end : undefined;
  const ob = "outOfBounds" in play && play.outOfBounds === true;
  /** `hint` (out of bounds only): the sideline when the engine sent no side, -1 for x = 0 (the play side on runs and QB carries, S3 and S4). */
  const endPt = (fromX: number, hint?: -1 | 1): Pt => {
    const y = end?.spot ?? los;
    const side = d.runLocation ?? d.passLocation;
    // DECISIONS.md, "Dead spot x follows the carrier" (designed, display only): the engine gives only
    // the dead spot's y. With no run or pass location the carrier finishes straight upfield from where
    // he turned up or caught it, inside the sideline margin, never back to the middle of the field.
    const inField = Math.max(M.sidelineMarginYards, Math.min(FIELD_WIDTH - M.sidelineMarginYards, fromX));
    const near = hint !== undefined ? hint < 0 : fromX < MID_X;
    const x = ob ? (side === "left" ? 0 : side === "right" ? FIELD_WIDTH : near ? 0 : FIELD_WIDTH) : side !== undefined ? spotX(side) : inField;
    return { x, y };
  };
  const speedOf = (id: string | undefined): number => topOf(id);
  /** His position's top and speed-up with his own spread but no rating: where one man's rating may move nobody else (F4's pick). */
  const plainTop = (id: string | undefined): number => (M.speed[slotOf.get(id ?? "")?.position ?? "WR"] ?? 13) * (1 + NAT.spread.topShare * (sTop.get(id ?? "") ?? 0));
  const plainAcc = (id: string | undefined): number => (M.accelMs[slotOf.get(id ?? "")?.position ?? "WR"] ?? 300) * (1 + NAT.spread.accelShare * (sAcc.get(id ?? "") ?? 0));
  /**
   * The drawn speed limit natural motion keeps to (yd per ms, screen clock): just under TOP_SHARE x
   * his top, and x his top without the hash spread when that is lower, so the tie-breaker never
   * lets the decoration past 1.15 x his position's (or his rating's) top speed.
   */
  const capOf = (id: string): number => {
    const pos = slotOf.get(id)?.position ?? "WR";
    const plain = (M.speed[pos] ?? 13) * (1 + rated(id, "speed", (b) => b.topShare));
    return ((TOP_SHARE - 0.005) * Math.min(topOf(id), plain)) / k / 1000;
  };
  const travel = (a: Pt, b: Pt, id: string | undefined): number => (dist(a, b) / speedOf(id)) * 1000 + M.decelMs / 2;
  // Every use is a fixedStart leg, which the leg builder caps at maxStartMs too.
  const startMs = (id: string): number => startAfter(id);
  const recoveredText = (id: string | undefined): string => {
    const n = id === undefined ? undefined : ctx.numbers[id];
    return n === undefined ? "Fumble" : `Fumble, recovered by #${n}`;
  };
  const fumbled = d.class === "fumble" || d.class === "fumbleCatch" || ("turnover" in play && play.turnover === "fumble");
  /** A fumble the offense keeps with no recoverer named (carry(), the old timing). */
  let keptByOffense = false;
  /** TM6b.4: on a drawing whose whistle was extended, the old whistle (screen ms), where a `continue` finish winds down; else null. */
  let windAt: number | null = null;
  /** The unnamed pursuers eased() eased on this drawing (reported only with ctx.reportEased). */
  const easedIds = new Set<string>();
  /** S6's chooser moved the catch off the base on this drawing (the fall-back's test, catchChoice). */
  let catchMoved = false;
  /** The catch S6 drew (absent when S6's choice didn't run). */
  let catchAt: Pt | undefined;
  const plan: Plan = { whistle: 0, fixed: null, read: 0, legs: new Map(), ball: [], holder: null, labels: [], releaseAt: 0, event: null, arrive: null, target: null, sitAfter: new Set(), converge: new Map(), miss: null };
  // Kickoff return pass (KR1 to KR9): the returner on a return, his cut (raw clock), and the tie-break side.
  const KR = M.kickReturn;
  let krReturner: string | null = null;
  // The cut (raw clock), with how far upfield its corner may be (minUp to maxUp yd past the catch).
  let krCut: { readonly side: -1 | 1; readonly up: Pt; readonly minUp: number; readonly maxUp: number } | null = null;
  let krLand: Pt | null = null;
  const krHashSide = (ret: string): -1 | 1 => (hashUnit(`${ret}|${parts.kicker ?? ""}`, "krCut") < 0.5 ? -1 : 1);
  /**
   * A fumble recoverer (R9): his unnamed track until the R-C9 `read` (the handoff or catch, the drop's
   * end on a sack), then on to the ball. He gets there no sooner than `loose` (when the ball is
   * free) and no faster than his top speed: returns when he recovers it. Until then the ball stays
   * loose near the fumble spot. A player with a path already (the sacker) goes on from its end.
   */
  const recover = (id: string, read: number, loose: number, to: Pt): number => {
    const time = (from: Pt): number => (dist(from, to) / speedOf(id)) * 1000 + accOf(id) / 2 + M.decelMs / 2;
    const conv = plan.converge.get(id);
    const legs = plan.legs.get(id);
    const lastLeg = legs?.[legs.length - 1];
    if (conv !== undefined || lastLeg !== undefined) {
      const from = conv !== undefined ? conv.at : (lastLeg?.pts[lastLeg.pts.length - 1] as Pt);
      const t0 = conv !== undefined ? conv.t : (lastLeg?.t1 as number);
      const tRec = Math.max(loose, t0 + time(from));
      leg(id, { pts: [from, to], t0, t1: tRec, restStart: true, restEnd: false });
      return tRec;
    }
    const tRec = Math.max(loose, read + time(startOf.get(id) as Pt));
    plan.converge.set(id, { read, t: tRec, at: to });
    return tRec;
  };
  const leg = (id: string | undefined, l: Leg): void => {
    if (!known(id)) return;
    plan.legs.set(id, [...(plan.legs.get(id) ?? []), l]);
  };
  const qb = firstAt("QB", offSlots);
  const q0 = qb !== undefined ? (startOf.get(qb) as Pt) : { x: MID_X, y: los - 4 };
  const ball0: Pt = { x: MID_X, y: los };
  const snapMs = M.snapMs[unit.snapKey] ?? 120;
  const kind = play.kind === "twoPoint" ? (RUN_LEAVES.has(unit.leaf) ? "run" : "pass") : play.kind;

  /**
   * The points after `a` on a carrier's way to `b` (DECISIONS.md, "Out-of-bounds carry runs up the
   * sideline", designed, display only; docs/specs/m2-sideline-run.md S1): on a play the engine ends
   * out of bounds he gets to a lane just inside the sideline, runs up it and steps out at the dead
   * spot (sideline.ts). Every other play: the straight line. Both ends are facts. `lane`: 0 for a
   * point already in the lane (a fumble's loose point), so he runs up it rather than stepping in.
   */
  const obPath = (a: Pt, b: Pt, laneBy?: number, lead?: SidelineOpts["lead"], lane: number = M.sidelineMarginYards): Pt[] => {
    if (!ob) return [b];
    return sidelinePath(a, b, { laneYards: lane, bevelDeg: M.fillet.sharpDeg, bevelYards: M.fillet.roundRadius, ...(laneBy === undefined ? {} : { laneBy }), ...(lead === undefined ? {} : { lead }) });
  };
  const pathLen = (r: readonly Pt[]): number => {
    let len = 0;
    for (let i = 1; i < r.length; i++) len += dist(r[i - 1] as Pt, r[i] as Pt);
    return len;
  };
  /**
   * S2 (docs/specs/m2-sideline-run.md): out of bounds a carry or a return is timed by its filleted
   * length (each piece over its pace, as drive runs it), so his corners never push his straights over
   * his top speed. Every other play: its length.
   */
  const runLen = (path: readonly Pt[], fil: Motion["fillet"] = M.fillet): number => {
    if (!ob) return pathLen(path);
    const f = fillet(path, fil);
    let len = 0;
    for (let i = 1; i < f.pts.length; i++) len += dist(f.pts[i - 1] as Pt, f.pts[i] as Pt) / Math.max(0.2, f.speed[i - 1] ?? 1);
    return len;
  };
  /**
   * A ball that came loose at `from` at `tl`, with a known recoverer: one rule for a fumbled carry
   * (LC5) and a strip-sack (LC3). It pops 1.5 yd and rolls `fumble.rollYards` until he gets there;
   * the roll lasts at least as long as the pop (200 ms), so the ball never jumps onto a recoverer who
   * is already there. He returns it to the dead spot `e` at his own top speed, with his speed-up
   * and his stop (as recover() gives his run in), and the whistle is when he gets there.
   * In bounds (LC5): the pop and roll go toward +x unless that would end past the far sideline
   * (FIELD_WIDTH, where clampX stops the recoverer's mark); then they go toward -x.
   */
  const looseBall = (rec: string, from: Pt, tl: number, read: number, e: Pt, labelAt: Pt): void => {
    const dir = from.x + 1.5 + M.fumble.rollYards > FIELD_WIDTH ? -1 : 1;
    const pop = { x: from.x + dir * 1.5, y: from.y };
    plan.ball.push({ kind: "move", pts: [from, pop], t0: tl, t1: tl + 200, apex: 0.8, endScale: 0.8 });
    const roll = { x: pop.x + dir * M.fumble.rollYards, y: pop.y };
    const tRec = recover(rec, read, tl + 400, roll);
    plan.ball.push({ kind: "move", pts: [pop, roll], t0: tl + 200, t1: tRec, apex: 1, endScale: 1 });
    const back = [roll, ...obPath(roll, e)];
    // LR1 and LR2 (spec "Revision 2026-11-21: long fumble returns fit the cap", Joseph 2026-11-29): at his
    // own top unless the whistle would then pass the live cap; then at the speed that puts it on the cap,
    // never over max(his own top, fumble.returnMaxSpeed). Only the return's end and the whistle move.
    const L = runLen(back);
    const own = speedOf(rec);
    const A = accOf(rec) / 2 + M.decelMs / 2;
    const U = tRec + (L / own) * 1000 + A;
    const vmax = Math.max(own, M.fumble.returnMaxSpeed);
    const room = M.live.maxMs - tRec - A;
    const t2 = U <= M.live.maxMs ? U : room > 0 && (L / room) * 1000 <= vmax ? M.live.maxMs : tRec + (L / vmax) * 1000 + A;
    leg(rec, { pts: back, t0: tRec, t1: t2, restStart: false, restEnd: true });
    plan.ball.push({ kind: "hold", id: rec, t0: tRec, t1: t2 });
    plan.holder = rec;
    plan.labels.push({ text: recoveredText(rec), at: labelAt, t: t2, source: "participants.fumbleRecoverer" });
    plan.whistle = t2;
  };
  /** The carrier from `from` (holding the ball from t0) to the dead spot, with a fumble when the engine says so. */
  /** `read` is the play's R-C9 read (a fumble recoverer follows his unnamed track until it); t0 by default. */
  /**
   * Out of bounds only (docs/specs/m2-sideline-run.md, S1 to S4): `laneBy`, the y by which a run is in
   * the sideline lane; `sideHint`, the sideline when the engine sent none; `lead`, how far he goes on
   * along his heading before the sideline path (the turn after a handoff or a QB's read).
   */
  const carry = (carrier: string | undefined, pts: Pt[], t0: number, ballT0: number = t0, read: number = t0, fil?: Motion["fillet"], laneBy?: number, sideHint?: -1 | 1, lead?: SidelineOpts["lead"]): void => {
    const withFil = fil === undefined ? {} : { fillet: fil };
    const last = pts[pts.length - 1] as Pt;
    const e = endPt(last.x, sideHint);
    const route = [...pts, ...obPath(last, e, laneBy, lead)];
    // Natural motion (NM6): room for his smooth speed-up and stop, so the carry is run at about his
    // top speed (a carry from rest needs his whole ramp; one already moving about half of it).
    const slack = Math.max(M.convergeMs, (RAMP / 2) * M.decelMs + (RAMP / 2) * accOf(carrier ?? qb) * (t0 === 0 ? 1 : 0.5));
    /** When a carry over `path` ends: its length (S2: filleted out of bounds) at his top speed, plus the slack. */
    const endOf = (path: readonly Pt[]): number => t0 + (runLen(path, fil) / speedOf(carrier ?? qb)) * 1000 + slack;
    const t1 = endOf(route);
    if (fumbled) {
      const rec = parts.fumbleRecoverer;
      if (d.fumbleSpot !== undefined) {
        // LC5 (spec revision 2026-11-16, live cap): with the engine's fumble spot the carrier runs
        // there on the clock of the same carry with no fumble (his own path at his own top speed, plus
        // the slack: nothing taken off, so he is never drawn over his top speed to get there), and
        // the ball comes loose when he arrives. Never sized from the path to the dead spot, where the
        // defense's return ended. Out of bounds (S7) it comes loose in the sideline lane, never on the
        // line, and he runs up the lane to it (the lane is the loose point's own x).
        const loose = { x: ob ? (e.x < MID_X ? M.sidelineMarginYards : FIELD_WIDTH - M.sidelineMarginYards) : e.x, y: d.fumbleSpot };
        const toLoose = [...pts, ...obPath(last, loose, laneBy, lead, 0)];
        const tl = endOf(toLoose);
        plan.loose = tl;
        leg(carrier, { pts: toLoose, t0, t1: tl, restStart: t0 === 0, restEnd: true, ...withFil });
        if (known(carrier)) plan.ball.push({ kind: "hold", id: carrier, t0: ballT0, t1: tl });
        else plan.ball.push({ kind: "move", pts: toLoose, t0, t1: tl, apex: 1, endScale: 1 });
        if (known(rec)) {
          looseBall(rec, loose, tl, read, e, loose);
          return;
        }
        // Nobody known to return it (LC3's fallback): the ball pops, then goes to the dead spot at once; no return drawn.
        const pop = { x: loose.x + 1.5, y: loose.y };
        plan.ball.push({ kind: "move", pts: [loose, pop], t0: tl, t1: tl + 200, apex: 0.8, endScale: 0.8 });
        plan.ball.push({ kind: "move", pts: [pop, e], t0: tl + 200, t1: tl + 350, apex: 1, endScale: 1 });
        plan.labels.push({ text: "Fumble", at: loose, t: tl + 350, source: "participants.fumbleRecoverer" });
        plan.whistle = tl + 350;
        return;
      }
      // No fumble spot (a fumble the offense keeps, an old record): the ball comes loose at the dead
      // spot, 350 ms before the carry's end, with the timing these plays have always had. Kept key for
      // key. The engine sets no fumble on a kickoff or punt today, so a kick return gets here only
      // from a built fixture or an old record.
      const tl = t1 - 350;
      plan.loose = tl;
      leg(carrier, { pts: route, t0, t1: tl, restStart: t0 === 0, restEnd: true, ...withFil });
      if (known(carrier)) plan.ball.push({ kind: "hold", id: carrier, t0: ballT0, t1: tl });
      else plan.ball.push({ kind: "move", pts: route, t0, t1: tl, apex: 1, endScale: 1 });
      const pop = { x: e.x + 1.5, y: e.y };
      plan.ball.push({ kind: "move", pts: [e, pop], t0: tl, t1: tl + 200, apex: 0.8, endScale: 0.8 });
      if (known(rec)) {
        // R9: his unnamed track until the read, then to the ball; it rolls a little until he gets there.
        const roll = { x: pop.x + M.fumble.rollYards, y: pop.y };
        const tRec = recover(rec, read, tl + 200, roll);
        plan.ball.push({ kind: "move", pts: [pop, roll], t0: tl + 200, t1: tRec, apex: 1, endScale: 1 });
        // His return from the ball to the dead spot, at his own speed (it used to be squeezed into a fixed 150 ms).
        const back = [roll, ...obPath(roll, e)];
        const t2 = tRec + Math.max(t1 - (tl + 200), (runLen(back) / speedOf(rec)) * 1000 + M.decelMs / 2);
        leg(rec, { pts: back, t0: tRec, t1: t2, restStart: false, restEnd: true });
        plan.ball.push({ kind: "hold", id: rec, t0: tRec, t1: t2 });
        plan.holder = rec;
        plan.labels.push({ text: recoveredText(rec), at: e, t: t2, source: "participants.fumbleRecoverer" });
        plan.whistle = t2;
        return;
      }
      plan.ball.push({ kind: "move", pts: [pop, e], t0: tl + 200, t1, apex: 1, endScale: 1 });
      // The offense keeps it with nobody named to recover it: the ball ends in the offense's hands at the dead
      // spot, so a play with a tackler ends in a tackle (lead ruling, 2026-11-25). The holder stays the engine's.
      if (end?.possession === "offense") keptByOffense = true;
      plan.labels.push({ text: "Fumble", at: e, t: t1, source: "participants.fumbleRecoverer" });
      plan.whistle = t1;
      return;
    }
    leg(carrier, { pts: route, t0, t1, restStart: t0 === 0, restEnd: true, ...withFil });
    if (known(carrier)) {
      plan.ball.push({ kind: "hold", id: carrier, t0: ballT0, t1 });
      plan.holder = carrier;
    } else plan.ball.push({ kind: "move", pts: route, t0, t1, apex: 1, endScale: 1 });
    plan.whistle = t1;
  };

  const warnings = new Set<string>();
  /** A template's waypoints placed from a start, on this play's sides and clamps. */
  const place = (start: Pt, route: Route | undefined): FieldWp[] => placeRoute(start, route, sides, bounds);
  /** The route a diagram offense player runs on this play (the R1 lookup chain). */
  const routeFor = (s: OnFieldSlot): Route | undefined => lookup(templates.routes[unit.routes], routeChain(roles.get(s.slot), s.position));

  /**
   * A player's template track (R5): his route at routePace x top from his start, then his finish to
   * `horizon`, on a clock whose origin is the snap and whose speeds are top / kk. From the calls and
   * the play side only. A stalk finish follows `stalkOf`'s defender when given, else he sits.
   */
  function trackOf(id: string, origin: number, kk: number, horizon: number, stalkOf?: (id: string) => readonly Key[] | undefined, quiet = false): { keys: Key[]; finish: string; releaseEnd: number } {
    const s = slotOf.get(id) as OnFieldSlot & { index: number };
    const set = startOf.get(id) as Pt;
    const pos = s.position;
    const top = topOf(id) / kk;
    const t0 = origin + startAfter(id);
    let route = routeFor(s);
    if (route === undefined) {
      // States (unreachable in shipped data): the old check-down to the flat, and a warning naming
      // the file and key, which the caller logs.
      if (!quiet) warnings.add(`data/ui/templates.json: routes.${unit.routes} has no template for ${s.slot} (${routeChain(roles.get(s.slot), pos).join(", ")}); drawn as a check-down`);
      route = { pts: [{ p: [-3, 2], pauseMs: 0, pace: 1 }], finish: "sit", axis: "in" };
    }
    const wps = place(set, route);
    const endPace = route.finish === "continue" ? M.continuePace : M.sit.pace;
    const r = runRoute(set, wps, t0, { top, pace: M.routePace, endPace, accelMs: accOf(id), decelMs: M.decelMs, keyMs: M.keyMs, fillet: ownFillet(id), pause: M.sit, smoothMs: NAT.smoothMs });
    const head: Key[] = join([{ t: origin, ...set }, { t: t0, ...set }], r.keys);
    if (horizon <= r.end) return { keys: underBackLine(head, set), finish: route.finish, releaseEnd: r.end };
    let tail: Key[];
    const stalkKeys = route.finish === "stalk" ? stalkOf?.(id) : undefined;
    // A continue finish keeps on at continuePace x top, reaching it at his own acceleration if he arrived slower.
    // TM6b.4: on an extended drawing, from the old whistle he winds down to sit.pace x top at his own acceleration.
    const windDown = windAt !== null && origin === snapAt ? { windDown: { at: windAt, vTarget: (M.sit.pace * top) / 1000 } } : {};
    if (route.finish === "continue") tail = cruise(r.at, r.dir, r.speed, r.end, horizon, { margin: M.sidelineMarginYards, maxY: bounds.maxY, turnDegPerS: M.pursuit.turnDegPerS, sitYards: sitYards(M.sit.maxYards), keyMs: M.keyMs, vTarget: (M.continuePace * top) / 1000, accel: top / 1000 / Math.max(1, accOf(id)), lateral: NAT.lateralAccel / 1e6 / kk, ...windDown });
    else if (stalkKeys !== undefined && stalkKeys.length > 0) {
      // Shadow the defender at contact distance, on the side he released to, a reaction lag behind.
      const D0 = at(stalkKeys, r.end);
      const off = Math.hypot(r.at.x - D0.x, r.at.y - D0.y) < 1e-6 ? { x: 0, y: -1 } : { x: (r.at.x - D0.x) / Math.hypot(r.at.x - D0.x, r.at.y - D0.y), y: (r.at.y - D0.y) / Math.hypot(r.at.x - D0.x, r.at.y - D0.y) };
      const reach = (ms: number): number => M.stalk.contactYards + (topOf(stalkTarget(id)?.id) * ms) / 1000;
      const within = reach(M.stalk.lagMs);
      const shadow = (lag: number, lock: FollowOpts["lock"]): Key[] => follow({ start: r.at, vel: { x: r.dir.x * r.speed, y: r.dir.y * r.speed }, t0: r.end, t1: horizon, target: (t) => { const q = at(stalkKeys, t - lag); return { x: q.x + off.x * M.stalk.contactYards, y: q.y + off.y * M.stalk.contactYards }; }, top, accelMs: accOf(id), brakeYards: M.pursuit.brakeYards, keyMs: M.keyMs, ...(lock === undefined ? {} : { lock }), lockBlendMs: NAT.smoothMs });
      // PR7: a slower blocker engages later, never sooner, by the part of his lag past the best one's:
      // when the best at his speed would engage, at the distance the slowest could keep up from, is
      // read first, the same whatever his own rating. From then on he closes to contact and
      // sees his man, and so mirrors him, the part of his lag past the plain one late. He engages
      // no earlier than `notBefore`.
      const engage = (notBefore: number): Key[] => {
        const lag = stalkLagOf(id);
        const best = M.stalk.lagMs + Math.min(...SC.stalk.lagMs);
        let met = Infinity;
        shadow(best, { to: (t) => at(stalkKeys, t), within: reach(M.stalk.lagMs + Math.max(...SC.stalk.lagMs)), met: (t) => (met = t) });
        const late = Math.max(0, lag - M.stalk.lagMs);
        return shadow(lag, { to: (t) => at(stalkKeys, t - late), within: M.stalk.contactYards, own: { at: Math.max(met + lag - best, notBefore), man: (t) => at(stalkKeys, t), clear: SC.stalk.clearYards } });
      };
      if (ownRating(id, SC.by.stalkLag) !== undefined) tail = engage(-Infinity);
      else {
        let locked = false;
        tail = shadow(M.stalk.lagMs, { to: (t) => at(stalkKeys, t), within, met: () => (locked = true) });
        // R-C8 amendment 2026-12-07 (DECISIONS.md "R-C8 stalk fallback on miss", designed, an exception
        // to PR1): if he never locks by this call's horizon (the whistle, or the catch for toCatch) he takes the rated engagement at the neutral lag
        // (his band is 0), engaging no earlier than the read (the throw or the handoff). Until he
        // engages that track is this shadow's key for key (he is never inside either gate), so no key
        // at or before the read changes. A play that ends before the read has no fallback.
        const readAt = origin + (plan.event ?? plan.read) * kk;
        if (!locked && readAt < horizon) tail = engage(readAt);
      }
    } else {
      const sd = settleDir(r.at, r.dir, r.speed, set, top);
      tail = sitDrift(r.at, sd.dir, sd.v0, sitYards(route.finish === "block" ? M.sit.blockMaxYards : M.sit.maxYards), r.end, horizon, M.keyMs);
    }
    return { keys: underBackLine(join(head, tail), set), finish: route.finish, releaseEnd: r.end };
  }

  /** A sit or block finish's eased stop leaves room for the idle sway inside its distance (NM7). */
  function sitYards(L: number): number {
    return Math.max(0, L - NAT.idle.swayYards / 2);
  }

  /**
   * A settle's direction and start speed: on along his heading, or sideways (toward the middle) when
   * the end line stops him, so a red-zone drop clamped there still creeps instead of standing dead (R5).
   */
  function settleDir(p: Pt, dir: Pt, v0: number, set: Pt, top: number): { dir: Pt; v0: number } {
    const cap = Math.max(bounds.maxY, set.y);
    if (p.y < cap - 0.05 || dir.y <= 0) return { dir, v0 };
    return { dir: { x: p.x <= MID_X ? 1 : -1, y: 0 }, v0: Math.max(v0, (M.sit.pace * top) / 1000) };
  }

  /** States: nobody's template track goes past the end line minus 1 yd (unless he lines up past it). */
  function underBackLine(keys: Key[], set: Pt): Key[] {
    const cap = Math.max(bounds.maxY, set.y);
    return keys.some((q) => q.y > cap) ? keys.map((q) => (q.y > cap ? { ...q, y: cap } : q)) : keys;
  }

  /**
   * A fact mark that holds between two anchors (the QB in the pocket, a play-action fake's pause)
   * settles instead of freezing (R5): a sit drift toward `toward`, at most `maxYards`. Returns where
   * he ends; the drift's end is the same at any time scale (its speed scales with the clock).
   */
  const settleLeg = (id: string | undefined, from: Pt, toward: Pt, t0: number, t1: number, maxYards: number, speed?: number): Pt => {
    if (!known(id) || t1 <= t0 + 1e-6) return from;
    // Natural motion: a creep from rest that takes the whole throw hold to cover maxYards, so he is
    // never still in the pocket and his position never depends on when the throw comes. With
    // `speed` (yards per raw ms) it is a quicker step at that pace instead (the QB's hitch up in
    // the pocket, DECISIONS.md "The QB sets and steps up", 2026-11-15): still from the calls only.
    const v0 = speed ?? maxYards / Math.max(1, M.throwHold.maxMs);
    const D = dist(from, toward);
    if (D < 1e-9 || maxYards <= 0) return from;
    const tau = t1 - t0;
    // The step's ease in and out is short enough that it reaches `speed` (the creep's own ramp caps
    // it at maxYards / rampMs, about 4 yd/s), so the data sets the step's pace.
    const rampMs = speed === undefined ? NAT.idle.rampMs : Math.min(NAT.idle.rampMs, maxYards / Math.max(1e-9, speed));
    const sAt = creepAlong(v0, maxYards, rampMs, tau);
    leg(id, { pts: [from, toward], t0, t1, restStart: false, restEnd: false, drift: { v0, L: maxYards, ...(speed === undefined ? {} : { rampMs }) } });
    return { x: from.x + ((toward.x - from.x) / D) * sAt, y: from.y + ((toward.y - from.y) / D) * sAt };
  };

  /**
   * The QB's drop on a pass play, from the calls only: his template to his drop point, at rest by the
   * drop end plus the hitch (a play-action fake, its pause and the boot first). A sack draws the
   * same legs (QD4, spec revision 2026-11-16), so nothing differs before a sack's read.
   */
  /** A plant throw (QD2): its raw time, the planned release point and the drop end plus the hitch. */
  let plant: { throwT: number; from: Pt; gapEnd: number } | null = null;
  const dropLegs = (who: string, drop: number, qWps: readonly FieldWp[]): void => {
        const fake = unit.leaf === "playAction" && qWps.length > 1 ? (qWps[0] as FieldWp) : undefined;
        if (fake !== undefined) {
          // The fake, the hold of the ball out (its pause), then the boot. The boot gets the time it
          // takes at routePace x his own top speed from rest to rest (its length over his top, plus half his
          // speed-up and his stop), so it is never drawn faster than he runs: the pause gives way
          // first, never past the fake's end (DECISIONS.md, "Play-action boot at his own speed").
          const boot = qWps.slice(1).map((w) => w.p);
          const bootMs = (pathLen([fake.p, ...boot]) / (M.routePace * speedOf(who))) * 1000 + (RAMP * (accOf(who) + M.decelMs)) / 2;
          const leave = Math.max(M.fakeMs, Math.min(drop - 2 * M.keyMs, M.fakeMs + fake.pauseMs, drop + M.hitchMs - bootMs));
          leg(who, { pts: [q0, fake.p], t0: 0, t1: M.fakeMs, restStart: true, restEnd: true, fixedStart: true });
          const held = settleLeg(who, fake.p, boot[0] as Pt, M.fakeMs, leave, Math.min(M.sit.maxYards, M.sit.pauseLegShare * dist(fake.p, boot[0] as Pt)));
          leg(who, { pts: [held, ...boot], t0: leave, t1: drop + M.hitchMs, restStart: true, restEnd: true });
          // Natural motion (NM6): he reaches his drop point at rest by the earliest throw (the drop end
          // plus the hitch), so a short drop stays inside his own acceleration and jerk. Calls only.
        } else leg(who, { pts: [q0, ...qWps.map((w) => w.p)], t0: 0, t1: drop + M.hitchMs, restStart: true, restEnd: true, fixedStart: true });
  };

  switch (kind) {
    case "run":
    case "scramble":
    case "kneel": {
      const carrier = parts.ballCarrier ?? (kind === "run" ? undefined : parts.passer);
      plan.ball.push({ kind: "move", pts: [ball0, q0], t0: 0, t1: snapMs, apex: 1, endScale: 1 });
      if (kind === "kneel") {
        const who = known(carrier) ? carrier : qb;
        const e = endPt(q0.x);
        if (who !== undefined) {
          // Down to the dead spot by 600 ms, not 500: in 420 ms rest to rest he peaked at 10.3 yd/s against
          // his 8.4 top (N1, 2026-11-29). Not later: at 800 the DL pair the ring pushes off him moved together
          // long enough to read as clones (N3 KNEEL DL2/DL3 0.117).
          leg(who, { pts: [q0, e], t0: snapMs, t1: 600, restStart: true, restEnd: true });
          plan.ball.push({ kind: "hold", id: who, t0: snapMs, t1: 900 });
        }
        plan.holder = known(carrier) ? carrier : null;
        plan.labels.push({ text: "Kneel", at: e, t: 900, source: "kind" });
        plan.whistle = 900;
        plan.fixed = M.live.kneelMs;
        plan.read = 300;
        break;
      }
      const gap: Pt = { x: spotX(d.runLocation), y: los };
      const qbCarries = (carrier !== undefined && slotOf.get(carrier)?.position === "QB") || (carrier === undefined && unit.leaf === "qbSneak") || kind === "scramble";
      if (qbCarries) {
        const who = carrier ?? qb;
        if (qb !== undefined && qb !== who) leg(qb, { pts: [q0, { x: q0.x - 1, y: q0.y - 1 }], t0: 0, t1: 500, restStart: true, restEnd: true, fixedStart: true });
        /**
         * S4 (docs/specs/m2-sideline-run.md, amended 2026-11-25 and 2026-12-05): out of bounds he keeps
         * his line to the gap to his read (0.6 of the way) and goes on along it to ringYards behind the
         * line, or 1 yd past the read when he is already nearer the line, so the turn and any slowing
         * for it come after the read (SR11). Then level and up the play side's sideline lane.
         */
        const qbCarry = (from: Pt, t0: number, ballT0: number, readT: number): void => {
          if (!ob) {
            carry(known(who) ? who : undefined, [from, gap], t0, ballT0, readT);
            return;
          }
          const L = dist(from, gap);
          const u = L < 1e-9 ? { x: 0, y: 1 } : { x: (gap.x - from.x) / L, y: (gap.y - from.y) / L };
          const R: Pt = { x: from.x + (gap.x - from.x) * 0.6, y: from.y + (gap.y - from.y) * 0.6 };
          const toRing = los - M.pursuit.ringYards - R.y;
          const yards = toRing > 0 && u.y > 1e-9 ? toRing / u.y : 1;
          carry(known(who) ? who : undefined, [from, R], t0, ballT0, readT, undefined, los + 1, playSign, { dir: u, yards });
        };
        if (kind === "scramble") {
          const back = { x: q0.x, y: q0.y - 2 };
          const t0 = snapMs + 500;
          if (known(who)) leg(who, { pts: [q0, back], t0: 0, t1: t0, restStart: true, restEnd: false, fixedStart: true });
          plan.ball.push({ kind: known(who) ? "hold" : "move", ...(known(who) ? { id: who } : { pts: [q0, back], apex: 1, endScale: 1 }), t0: snapMs, t1: t0 } as BallSeg);
          const readT = t0 + travel(back, gap, who) * 0.6;
          qbCarry(back, t0, t0, readT);
          plan.read = readT;
        } else {
          // A sneak: he moves at the snap and the ball meets him on his way to the line.
          const readT = travel(q0, gap, who) * 0.6;
          qbCarry(q0, 0, snapMs, readT);
          plan.read = readT;
        }
        plan.releaseAt = plan.read;
        break;
      }
      // A handoff: the QB meets the back at the mesh point, then carries out his fake.
      const rbId = known(carrier) ? carrier : firstAt("RB", offSlots);
      const rb0 = rbId !== undefined ? (startOf.get(rbId) as Pt) : { x: q0.x, y: q0.y - 2 };
      // R10: the mesh from data, toward the play side; the QB carries out his fake away from it.
      const m = templates.mesh[unit.leaf];
      const mesh: Pt = m !== undefined ? { x: clampX(MID_X + playSign * m[0]), y: los - m[1] } : { x: (q0.x + rb0.x) / 2 + (rb0.x <= q0.x ? 0.5 : -0.5), y: Math.max(q0.y, rb0.y) + 0.6 };
      const H = M.handoffMs;
      if (qb !== undefined) {
        leg(qb, { pts: [q0, mesh], t0: 0, t1: H, restStart: true, restEnd: false, fixedStart: true });
        const co = place(mesh, lookup(templates.routes[unit.routes], ["QB"])).map((w) => w.p);
        const out = co.length > 0 ? co : [{ x: mesh.x - playSign * 3, y: mesh.y - 1.5 }];
        let L = 0;
        for (let i = 0; i < out.length; i++) L += dist(i === 0 ? mesh : (out[i - 1] as Pt), out[i] as Pt);
        leg(qb, { pts: [mesh, ...out], t0: H, t1: H + (L / speedOf(qb)) * 1000 + M.decelMs, restStart: false, restEnd: true });
        plan.sitAfter.add(qb);
        plan.ball.push({ kind: "hold", id: qb, t0: snapMs, t1: H });
      }
      // The outside run stretches toward the play side (never the back's own side), then turns up.
      const stretch: Pt[] = unit.leaf === "outsideRun" ? [{ x: clampX(MID_X + playSign * 9), y: los - 1 }] : [];
      const toGap: Pt = unit.leaf === "outsideRun" ? { x: (stretch[0] as Pt).x, y: los + 1 } : gap;
      if (known(carrier)) leg(carrier, { pts: [rb0, mesh], t0: startMs(carrier), t1: H, restStart: true, restEnd: false, fixedStart: true });
      if (ob) {
        // S3 (docs/specs/m2-sideline-run.md, amended 2026-11-25 and 2026-12-05): out of bounds, from the
        // mesh straight to a sideline lane (no stretch, no gap), level behind the line and in the lane by
        // los + 1. The sideline is the one his heading into the mesh points to when that is not the play
        // side and the engine sent no runLocation, so he never turns back after the handoff; else the
        // play side. He goes on along that heading first, far enough for the turn to take the full
        // roundRadius (2 x roundRadius x tan(turn / 2)), never past the line.
        const L = dist(rb0, mesh);
        const u = L < 1e-9 ? { x: 0, y: 1 } : { x: (mesh.x - rb0.x) / L, y: (mesh.y - rb0.y) / L };
        // Only when the engine sent no runLocation (endPt reads it first, and playSign follows it).
        const side: -1 | 1 = d.runLocation === undefined && Math.abs(u.x) > 1e-6 && Math.sign(u.x) !== playSign ? (u.x < 0 ? -1 : 1) : playSign;
        const turn = Math.acos(Math.max(-1, Math.min(1, side * u.x)));
        const want = 2 * M.fillet.roundRadius * Math.tan(turn / 2);
        const yards = L < 1e-9 ? 0 : u.y > 1e-9 ? Math.max(0, Math.min(want, (los - mesh.y) / u.y)) : want;
        carry(known(carrier) ? carrier : undefined, [mesh], H, H, H, undefined, los + 1, side, yards > 1e-6 ? { dir: u, yards } : undefined);
      } else carry(known(carrier) ? carrier : undefined, [mesh, ...stretch, toGap], H);
      plan.read = H;
      plan.releaseAt = H + travel(mesh, toGap, carrier) + (3 / speedOf(carrier)) * 1000;
      break;
    }
    case "pass": {
      const drop = M.dropMs[unit.leaf] ?? 700;
      // The QB's drop is his template (a play-action fake reaches its point at fakeMs and pauses).
      const qWps = place(q0, lookup(templates.routes[unit.routes], ["QB"]));
      const dropPt: Pt = qWps.length > 0 ? (qWps[qWps.length - 1] as FieldWp).p : { x: q0.x, y: q0.y - 1.5 };
      plan.ball.push({ kind: "move", pts: [ball0, q0], t0: 0, t1: snapMs, apex: 1, endScale: 1 });
      if (qb !== undefined) {
        dropLegs(qb, drop, qWps);
        plan.ball.push({ kind: "hold", id: qb, t0: snapMs, t1: drop });
      }
      const px0 = spotX(d.passLocation);
      const flight = (to: Pt): number => Math.max(M.flight.minMs, Math.min(M.flight.maxMs, M.flight.baseMs + M.flight.perYardMs * dist(dropPt, to)));
      // R8's hold by class (throwHold.leafMaxMs, designed): longer on a deep shot so deep routes
      // (backs 7 yd deep included) can develop (Joseph, 2026-11-15, Open item 2), shorter on short,
      // screen and play-action throws so the QB doesn't hold the ball (DECISIONS.md, "QB throw pace").
      const holdMs = M.throwHold.leafMaxMs[unit.leaf] ?? M.throwHold.maxMs;
      /**
       * R8: the throw waits for the target's route (his arrival at the point of his template nearest
       * the catch, at natural pace, minus the flight), at most throwHold after the drop ends.
       */
      // The ball before the throw on the raw clock, from the calls only: the snap to the QB, then the
      // QB on his planned drop legs (he holds his drop point after them).
      const qbRawKeys: Key[] = join(
        ...((qb !== undefined ? plan.legs.get(qb) : undefined) ?? []).map((l) => {
          const t0 = l.fixedStart === true ? Math.min(l.t0, M.maxStartMs) : l.t0;
          return drive(l.pts, t0, Math.max(t0 + M.keyMs, l.t1), { accelMs: accOf(qb), decelMs: M.decelMs, restStart: l.restStart, restEnd: l.restEnd, keyMs: M.keyMs, fillet: M.fillet });
        }),
      );
      const ballRaw = (t: number): Pt => {
        if (t < snapMs) {
          const f = Math.max(0, t) / Math.max(1, snapMs);
          return { x: ball0.x + (q0.x - ball0.x) * f, y: ball0.y + (q0.y - ball0.y) * f };
        }
        return qbRawKeys.length > 0 ? at(qbRawKeys, t) : q0;
      };
      /**
       * The track he is actually drawn on (R8's "his route", the lead 2026-11-15): his template, kept
       * off the ball by the offense's 1.5 yd clearance exactly as the field does before the throw.
       */
      const drawnTrack = (id: string, horizon: number): Key[] => ringFix(trackOf(id, 0, 1, horizon).keys, ballRaw, 1.5, Math.max(120, snapMs), horizon, "radial", -1);
      /** A flight's time from where the ball leaves (QD2: on the drop leg when thrown on the plant). */
      const flightFrom = (p: Pt, to: Pt): number => Math.max(M.flight.minMs, Math.min(M.flight.maxMs, M.flight.baseMs + M.flight.perYardMs * dist(p, to)));
      /** His whole template track as R8 reads it, well past any throw. */
      const latest = Math.max(drop + holdMs + M.flight.maxMs, M.throwHold.searchMs);
      /** `track`: his drawnTrack to `latest` when the caller has it already (the S6 chooser), the same keys. */
      const throwFor = (id: string | undefined, c: Pt, track?: readonly Key[]): number => {
        const early = drop + M.hitchMs;
        if (!known(id) || slotOf.get(id)?.side !== "O") return early;
        const tr = track ?? drawnTrack(id, latest);
        let best = Infinity;
        let bestD = Infinity;
        for (const q of tr) {
          const dd = dist(q, c);
          if (dd < bestD - 1e-9) {
            bestD = dd;
            best = q.t + (dd / speedOf(id)) * 1000;
          }
        }
        // QD2, the plant throw (spec revision 2026-11-16, designed): when the ball goes nearer the
        // line than his track at the earliest throw, the QB may throw from the start of his plant,
        // RAMP x decelMs before it. intermediatePass and deepPass only, the classes whose drop the
        // revision lengthened (R-C31 keeps the others unchanged). From the calls and the catch point only.
        const plant = (unit.leaf === "intermediatePass" || unit.leaf === "deepPass") && at(tr, early).y > c.y ? early - RAMP * M.decelMs : early;
        const t1 = Math.max(plant, Math.min(best - flight(c), drop + holdMs));
        // A plant throw leaves from his place on the drop leg, so it is timed with the flight from there.
        if (t1 >= early - 1e-6 || qbRawKeys.length === 0) return t1;
        return Math.max(plant, Math.min(best - flightFrom(at(qbRawKeys, t1), c), early));
      };
      const apex = (to: Pt): number => Math.min(M.flight.apexMax, 1 + dist(dropPt, to) * M.flight.apexPerYard);
      /** The throw: the read, and the QB settles in the pocket from the drop until it (stepping up). */
      const thrown = (throwT: number): Pt => {
        plan.read = throwT;
        plan.event = throwT;
        plan.releaseAt = throwT + M.release.afterThrowMs;
        // He sets at his drop point and steps up a hitch (sit.maxYards at pocket.pace x his top), then
        // stands tall: no slow slide across the whole hold (DECISIONS.md, "The QB sets and steps up").
        return settleLeg(qb, dropPt, { x: dropPt.x, y: dropPt.y + 1 }, drop + M.hitchMs, throwT, M.sit.maxYards, (M.pocket.pace * speedOf(qb)) / 1000);
      };
      /**
       * The release (QD2): before the drop end plus the hitch he is still on his drop leg, so the ball
       * leaves from where he is on it, he finishes his stop at his drop point and follows through from
       * there. Otherwise the ball leaves from his step up and he follows through at once. The ball is
       * in his hands until the throw either way.
       */
      const release = (throwT: number): { from: Pt; qbFrom: Pt; t0: number; fly: (to: Pt) => number } => {
        const E = drop + M.hitchMs;
        const settled = thrown(throwT);
        if (throwT >= E - 1e-6) return { from: settled, qbFrom: settled, t0: throwT, fly: flight };
        plan.ball = plan.ball.map((sg) => (sg.kind === "hold" && sg.id === qb && sg.t1 > throwT ? { ...sg, t1: throwT } : sg));
        const from = qbRawKeys.length > 0 ? at(qbRawKeys, throwT) : dropPt;
        plant = { throwT, from, gapEnd: E };
        return { from, qbFrom: dropPt, t0: E, fly: (to) => flightFrom(from, to) };
      };
      /**
       * His follow-through after the throw: `base` yards upfield, or more when he throws mid step so
       * he eases out of the step's speed inside his own stop (RAMP x decelMs) rather than braking on
       * a too-short leg (code review, 2026-11-16). From the step's own shape, so from the calls only.
       */
      const through = (from: Pt, throwT: number, base: number): Pt => {
        const v = (M.pocket.pace * speedOf(qb)) / 1000;
        const L = M.sit.maxYards;
        const ramp = Math.min(NAT.idle.rampMs, L / Math.max(1e-9, v));
        const tau = throwT - (drop + M.hitchMs);
        const vNow = tau <= 1 ? 0 : creepAlong(v, L, ramp, tau) - creepAlong(v, L, ramp, tau - 1);
        return { x: from.x, y: from.y + Math.max(base, vNow * RAMP * M.decelMs) };
      };
      // The neutral catch point on a receiver's route (DECISIONS.md, "Neutral catch x", designed,
      // display only): the point of his template track that comes nearest the catch depth c0.y, at
      // a time a throw can reach (R8 window), its x kept inside the engine's passLocation third when
      // there is one, else inside the field; the depth kept in [yLo, yHi]. From the calls only, so
      // nothing before the throw changes; R8 then throws for that point.
      const third = d.passLocation === "left" ? 0 : d.passLocation === "middle" ? 1 : d.passLocation === "right" ? 2 : -1;
      const onRoute = (id: string, c0: Pt, yLo: number, yHi: number): Pt => {
        const w = FIELD_WIDTH / 3;
        const [lo, hi] = third >= 0 ? [third * w, (third + 1) * w] : [M.sidelineMarginYards, FIELD_WIDTH - M.sidelineMarginYards];
        const first = drop + M.hitchMs + M.flight.minMs;
        const last = drop + holdMs + M.flight.maxMs;
        // Only points a throw can time: his arrival there minus that throw's flight inside the hold (R8).
        const win = drawnTrack(id, last).filter((q) => q.t >= first && q.t - flight(q) <= drop + holdMs);
        // The first time his route reaches the catch depth. When it never does (a swing that stays
        // shallow, a screen back sitting deep, a stalker), his reachable track point nearest that
        // depth, and with no air yards the catch depth follows it (DECISIONS.md, "Neutral catch
        // depth", amended 2026-11-15), kept inside the band: a screen's depth behind the line stands.
        const reached = win.find((q) => Math.abs(q.y - c0.y) <= 0.5);
        let best: Key | undefined = reached;
        if (best === undefined) for (const q of win) if (best === undefined || Math.abs(q.y - c0.y) < Math.abs(best.y - c0.y) - 1e-9) best = q;
        if (best === undefined) return c0;
        // Backfield routes (amended 2026-11-15): a route that stays behind the line may be caught
        // there, down to screenFloorYards; still between that floor and the dead spot.
        const floor = best.y < los ? Math.min(yLo, los + templates.screenFloorYards) : yLo;
        const y = reached === undefined && d.airYards === undefined ? Math.max(Math.max(floor, los + templates.screenFloorYards), Math.min(yHi, best.y)) : c0.y;
        return { x: Math.max(lo, Math.min(hi, best.x)), y };
      };
      // The deep catch floor (DECISIONS.md, "Deep completions are caught deep", designed, display
      // only): with no air yards, at least this far past the line.
      const catchFloor = d.airYards === undefined ? templates.catchFloorYards[unit.leaf] : undefined;
      if ("incomplete" in play && play.incomplete === true) {
        // DECISIONS.md, "Incompletions drawn as misses" (A2): the ball is aimed where a completion
        // to him would be caught, on his template with no gain cap (no dead spot), the band's top
        // at the class depth (clamped at the end line minus 1 yd), the deep floor included. With no
        // known offensive target it is the class depth at the engine's pass third.
        const depth = d.airYards ?? templates.passDepth[unit.leaf] ?? 8;
        const target = parts.target;
        const aimed = known(target) && slotOf.get(target)?.side === "O";
        const top = Math.min(los + depth, bounds.maxY);
        let aim: Pt = { x: px0, y: top };
        if (aimed) {
          const yLo = d.airYards === undefined && depth < 0 ? los + templates.screenFloorYards : Math.min(los, top);
          aim = onRoute(target, aim, yLo, top);
          if (catchFloor !== undefined) aim = { x: aim.x, y: Math.max(aim.y, Math.min(los + catchFloor, bounds.maxY)) };
        }
        const throwT = throwFor(target, aim);
        const rel = release(throwT);
        const from = rel.from;
        const catchT = throwT + rel.fly(aim);
        // A4: the roll or deflection (miss.rollMs, when the label shows), then the ball rests where it
        // stopped (miss.restMs) until the whistle and the respot. One value each, from motion.json.
        const whistle = catchT + M.miss.rollMs + M.miss.restMs;
        if (qb !== undefined) leg(qb, { pts: [rel.qbFrom, through(rel.qbFrom, throwT, 1)], t0: rel.t0, t1: whistle, restStart: false, restEnd: true });
        if (throwT > drop) plan.ball.push({ kind: "hold", id: qb ?? "", t0: drop, t1: throwT });
        // Where it lands, its roll or deflection, the label and the breaker: resolveMiss(), below.
        plan.miss = { id: aimed ? target : null, throwT, catchT, from, aim, apex: apex(aim) };
        plan.whistle = whistle;
        break;
      }
      if ("turnover" in play && play.turnover === "interception") {
        const e0 = endPt(px0);
        const depth = d.airYards ?? templates.passDepth[unit.leaf] ?? 10;
        // F4 (PF-C14; Open 1: the engine gives the pass's third, its air yards, the interceptor and the dead
        // spot, the drawing chooses where in the third and when): where the interceptor can't reach the third's
        // own spot in the ball's flight from where he is at the throw (at his own top with his speed-up), the pick is
        // drawn nearer him, toward that place inside the engine's third (anywhere when it names none, inside
        // the sideline margin), only as far as that flight needs; where even his side of the third is too far, the
        // ball stays in the air as long as he needs, within flight.maxMs. Read from the set, his place at the throw
        // (pickFrom: frames up to the throw never depend on the pick) and the result only, and the throw is timed as
        // before, so nothing before it moves.
        const icp0 = parts.interceptor;
        const s0 = known(icp0) ? (startOf.get(icp0) as Pt) : undefined;
        const cy = Math.max(los + depth, e0.y);
        // The throw is timed as before, for the target at the third's own spot.
        const throwT = throwFor(parts.target, { x: px0, y: cy });
        const rel = release(throwT);
        const from = rel.from;
        // The throw as the drawing with no ratings has it (PR-C3): the pick's place is read from it, never from
        // this drawing's throw, which the target's and the QB's ratings move.
        if (ctx.pickSink !== undefined && ctx.pickSink.flight === undefined) ctx.pickSink.flight = { from, fly: rel.fly };
        const plainThrow: PickFlight = ctx.pickFrom?.flight ?? { from, fly: rel.fly };
        const fly0 = plainThrow.fly({ x: px0, y: cy });
        // His time to the pick at his top: from where he is at the throw and how he moves then (pickFrom, read off a
        // first drawing), his speed-up shorter as he already moves toward it; else from his set spot, from rest.
        // Rating-free throughout (PR-C3): his position's top and speed-up with his own spread, and his place on the
        // drawing with no ratings, so his ratings change how he runs to it and nothing else.
        const pf = ctx.pickFrom;
        const needAt = (x: number): number => {
          if (s0 === undefined) return 0;
          if (pf === undefined) return (dist(s0, { x, y: cy }) / plainTop(icp0)) * 1000 + plainAcc(icp0) / 2;
          const L = dist(pf.p, { x, y: cy });
          const toward = L < 1e-9 ? 0 : ((x - pf.p.x) * pf.v.x + (cy - pf.p.y) * pf.v.y) / L / (plainTop(icp0) / 1000);
          return (L / plainTop(icp0)) * 1000 + (plainAcc(icp0) / 2) * (1 - Math.max(-1, Math.min(1, toward)));
        };
        let cx = px0;
        if (s0 !== undefined && needAt(px0) > fly0) {
          const third = d.passLocation === "left" ? 0 : d.passLocation === "middle" ? 1 : d.passLocation === "right" ? 2 : -1;
          const lo = Math.max(M.sidelineMarginYards, third < 0 ? 0 : (third * FIELD_WIDTH) / 3);
          const hi = Math.min(FIELD_WIDTH - M.sidelineMarginYards, third < 0 ? FIELD_WIDTH : ((third + 1) * FIELD_WIDTH) / 3);
          const far = Math.max(lo, Math.min(hi, (pf?.p ?? s0).x));
          // The point nearest the third's own spot, on the way toward him, that he reaches in that flight (bisection).
          let a = 0;
          let b = 1;
          if (needAt(far) <= fly0)
            for (let i = 0; i < 30; i++) {
              const u = (a + b) / 2;
              if (needAt(px0 + (far - px0) * u) > fly0) a = u;
              else b = u;
            }
          cx = px0 + (far - px0) * b;
          // PR-C10 (ruling 10): where the first pursuit.pickLineMs of that flight passes within pursuit.pickLineYards of a
          // lineman (where he stands at the throw on the first drawing), no step clear at his top can start in time (R-C9:
          // none before the throw), so the pick moves on toward the interceptor, the nearest place inside the third that
          // clears them (else the clearest); he reaches it sooner still.
          const ln = pf?.line ?? [];
          const { pickLineYards, pickLineMs } = M.pursuit;
          const clearOf = (x: number): number => {
            const q = { x, y: cy };
            const f0 = plainThrow.from;
            const L = dist(f0, q);
            if (L < 1e-9) return Infinity;
            const reach = Math.min(L, (L * pickLineMs) / Math.max(1, plainThrow.fly(q)));
            const e = { x: f0.x + ((q.x - f0.x) / L) * reach, y: f0.y + ((q.y - f0.y) / L) * reach };
            return ln.reduce((m, p) => Math.min(m, segDist(p, f0, e)), Infinity);
          };
          if (ln.length > 0 && clearOf(cx) < pickLineYards) {
            let best = cx;
            let bestC = clearOf(cx);
            const n = Math.ceil(Math.abs(far - cx) / 0.25);
            for (let i = 1; i <= n; i++) {
              const x = cx + ((far - cx) * i) / n;
              const c0 = clearOf(x);
              if (c0 >= pickLineYards) {
                best = x;
                break;
              }
              if (c0 > bestC + 1e-9) {
                best = x;
                bestC = c0;
              }
            }
            cx = best;
          }
        }
        const c: Pt = { x: cx, y: cy };
        // The return keeps its own path: where the pick moved toward him, the dead spot's x (the engine gives only
        // its y; DECISIONS.md, "Dead spot x follows the carrier") moves toward the catch, as far as the point
        // where he and the tackler, from his set spot, get there together (all the way with no tackler), so
        // he neither runs sideways back to the third's own spot nor waits there for a slow tackler; inside the
        // sideline margin. An out-of-bounds return keeps its spot on the sideline.
        const tk0 = parts.tackler;
        const sT = known(tk0) ? startOf.get(tk0) : undefined;
        let u = 0;
        if (cx !== px0 && !ob && sT !== undefined) {
          // At u the dead spot is e0 + u (cx - px0) along x: when the tackler gets there before him, u grows.
          const gap = (v: number): number => {
            const q = { x: e0.x + v * (cx - px0), y: e0.y };
            return dist(c, q) / plainTop(icp0) - dist(sT, q) / plainTop(tk0);
          };
          let lo = 0;
          let hi = 1;
          if (gap(1) >= 0) lo = 1;
          else if (gap(0) > 0)
            for (let n = 0; n < 30; n++) {
              const v = (lo + hi) / 2;
              if (gap(v) > 0) lo = v;
              else hi = v;
            }
          u = lo;
        } else if (cx !== px0 && !ob) u = 1;
        const inside = (x: number): number => Math.max(M.sidelineMarginYards, Math.min(FIELD_WIDTH - M.sidelineMarginYards, x));
        let ex = inside(e0.x + u * (cx - px0));
        // F4: he never stands at the dead spot waiting for a slow tackler (PF-C5, PF-C14): where the tackler, run from
        // his set spot, would get there pursuit.pickWaitMs later than he does, its x moves to the nearest x (inside the
        // sideline margin) where the wait is no longer, else to where it is least: toward the tackler, or away from
        // him with the tackler chasing. The estimate leaves out the tackler's head start, so the bar is above the
        // spec's 400 ms.
        if (!ob && sT !== undefined && known(tk0)) {
          // pursuit.pickWaitMs (ruling 7): the estimate leaves out the tackler's head start, so the bar is above 400 ms.
          const pickWait = M.pursuit.pickWaitMs / 1000;
          const waitAt = (x: number): number => dist(sT, { x, y: e0.y }) / plainTop(tk0) - dist(c, { x, y: e0.y }) / plainTop(icp0);
          if (waitAt(ex) > pickWait) {
            let best = ex;
            let bestW = waitAt(ex);
            let bestD = Infinity;
            for (let x = M.sidelineMarginYards; x <= FIELD_WIDTH - M.sidelineMarginYards + 1e-9; x += 0.25) {
              const w = waitAt(x);
              const dd = Math.abs(x - ex);
              if (w <= pickWait ? bestW > pickWait || dd < bestD : bestW > pickWait && w < bestW) {
                best = x;
                bestW = w;
                bestD = w <= pickWait ? dd : Infinity;
              }
            }
            ex = best;
          }
        }
        const e: Pt = { x: ex, y: e0.y };
        const catchT = throwT + Math.max(rel.fly(c), Math.min(M.flight.maxMs, needAt(cx)));
        if (qb !== undefined) leg(qb, { pts: [rel.qbFrom, through(rel.qbFrom, throwT, 2)], t0: rel.t0, t1: catchT + 500, restStart: false, restEnd: true });
        if (throwT > drop) plan.ball.push({ kind: "hold", id: qb ?? "", t0: drop, t1: throwT });
        plan.ball.push({ kind: "move", pts: [from, c], t0: throwT, t1: catchT, apex: apex(c), endScale: 1 });
        const icp = parts.interceptor;
        if (known(icp)) plan.converge.set(icp, { read: throwT, t: catchT, at: c });
        plan.arrive = { t: catchT, at: c };
        plan.labels.push({ text: "Interception", at: c, t: catchT, source: "turnover" });
        plan.read = catchT;
        const regained = end?.possession === "offense";
        const back = catchT + travel(c, e, icp);
        if (regained) {
          const rec = parts.fumbleRecoverer;
          leg(icp, { pts: [c, e], t0: catchT, t1: back, restStart: false, restEnd: true });
          plan.ball.push({ kind: known(icp) ? "hold" : "move", ...(known(icp) ? { id: icp } : { pts: [c, e], apex: 1, endScale: 1 }), t0: catchT, t1: back } as BallSeg);
          const tRec = known(rec) ? recover(rec, catchT, back + 300, e) : back + 300;
          plan.holder = known(rec) ? rec : null;
          plan.labels.push({ text: known(rec) ? recoveredText(rec) : "Fumble", at: e, t: tRec, source: "defensePossessedDuringPlay" });
          plan.whistle = tRec;
        } else {
          leg(icp, { pts: [c, e], t0: catchT, t1: back, restStart: false, restEnd: true });
          if (known(icp)) {
            plan.ball.push({ kind: "hold", id: icp, t0: catchT, t1: back });
            plan.holder = icp;
          } else plan.ball.push({ kind: "move", pts: [c, e], t0: catchT, t1: back, apex: 1, endScale: 1 });
          plan.whistle = back;
        }
        break;
      }
      // Complete: the catch point is the air yards when the engine gives them. Without them it is a
      // neutral depth (DECISIONS.md, "Neutral catch depth", designed, display only): the class's
      // passDepth past the line, as an incompletion uses, capped at the gain and kept between the
      // line and the dead spot (a screen's depth behind the line stands); he runs on to the dead spot.
      const e = endPt(px0);
      const neutral = (): Pt => {
        const depth = templates.passDepth[unit.leaf];
        if (depth === undefined) return e;
        const lo = Math.min(los, e.y, los + depth);
        const hi = Math.max(los, e.y);
        return { x: px0, y: Math.max(lo, Math.min(hi, los + depth)) };
      };
      const c0: Pt = d.airYards !== undefined ? { x: px0, y: los + d.airYards } : neutral();
      const rcv = parts.receiver;
      let c = c0;
      // onRoute's floor, which S6's chooser keeps too (lead, 2026-12-05).
      let routeLo = los;
      if (known(rcv) && slotOf.get(rcv)?.side === "O") {
        // The allowed depths (DECISIONS.md, "Neutral catch depth"): between the line and the dead spot,
        // a screen's depth behind the line included.
        const depth = d.airYards ?? templates.passDepth[unit.leaf] ?? 0;
        // A screen (a depth behind the line) may follow a route that sits deeper, to screenFloorYards.
        const yLo = d.airYards === undefined && depth < 0 ? los + templates.screenFloorYards : Math.min(los, e.y, los + depth);
        routeLo = yLo;
        c = onRoute(rcv, c0, yLo, Math.max(los, e.y));
      }
      // B1: a deep completion is caught at least catchFloorYards past the line, or at the dead spot
      // on a shorter gain; the x is unchanged and R7 bends his path after the throw.
      if (catchFloor !== undefined) c = { x: c.x, y: Math.max(c.y, los + Math.min(catchFloor, e.y - los)) };
      // S6 (docs/specs/m2-sideline-run.md; DECISIONS.md, "Out-of-bounds carry runs up the sideline"): on
      // an out-of-bounds completion whose catch point the engine left to the drawing, the catch is
      // moved, when it must be, to where the sideline run is possible, inside R8's window and the depth band.
      let rcvTrack: Key[] | undefined;
      const pick = ctx.catchPick ?? 0;
      if (ob && !fumbled && known(rcv) && slotOf.get(rcv)?.side === "O" && d.airYards === undefined && d.passLocation === undefined) {
        const track = drawnTrack(rcv, latest);
        rcvTrack = track;
        const first = drop + M.hitchMs + M.flight.minMs;
        const last = drop + holdMs + M.flight.maxMs;
        const top = speedOf(rcv) / 1000;
        const classDepth = templates.passDepth[unit.leaf];
        const base = c;
        // The fall-back (catchChoice) may ask for the chooser's next legal point or the base catch, and the
        // drawing it serves for its chosen point.
        if (typeof pick === "object") c = pick.at;
        else if (pick !== "base")
          c = chooseCatch({
            base: c,
            deadY: e.y,
            ...(d.runLocation === "left" ? { side: -1 as const } : d.runLocation === "right" ? { side: 1 as const } : {}),
            laneYards: M.sidelineMarginYards,
            // The floor onRoute used (a screen's screenFloorYards, every other class at or past the line,
            // or the dead spot on a loss), raised to B1's on a deep pass (lead, 2026-12-05, from code review).
            yLo: catchFloor !== undefined ? Math.max(routeLo, los + Math.min(catchFloor, e.y - los)) : routeLo,
            yHi: Math.min(e.y, Math.max(c.y, classDepth === undefined ? c.y : los + classDepth)),
            track,
            window: track.filter((q) => q.t <= last && q.t >= first && q.t - flight(q) <= drop + holdMs),
            throwAt: (cc) => throwFor(rcv, cc, track),
            flight,
            top,
            accel: top / Math.max(1, accOf(rcv)),
            pace: M.continuePace,
            maxTurnDeg: M.fillet.sharpDeg,
            skip: pick,
          });
        catchMoved = c.x !== base.x || c.y !== base.y;
        catchAt = c;
      }
      const throwT = throwFor(rcv, c, rcvTrack);
      const rel = release(throwT);
      const from = rel.from;
      const catchT = throwT + rel.fly(c);
      if (qb !== undefined) leg(qb, { pts: [rel.qbFrom, through(rel.qbFrom, throwT, 1)], t0: rel.t0, t1: catchT + 300, restStart: false, restEnd: true });
      if (throwT > drop) plan.ball.push({ kind: "hold", id: qb ?? "", t0: drop, t1: throwT });
      plan.ball.push({ kind: "move", pts: [from, c], t0: throwT, t1: catchT, apex: apex(c), endScale: 1 });
      if (known(rcv) && slotOf.get(rcv)?.side === "O") plan.target = { id: rcv, throwT, catchT, at: c };
      plan.arrive = { t: catchT, at: c };
      plan.read = catchT;
      // Only an exact catch at the dead spot settles; a catch just short of it still carries onto it,
      // so the ball always ends on the engine's spot.
      if (dist(c, endPt(c.x)) < 1e-6 && !fumbled) {
        // Caught at the dead spot: he settles there.
        if (known(rcv)) leg(rcv, { pts: [c, c], t0: catchT, t1: catchT + M.convergeMs, restStart: false, restEnd: true });
        if (known(rcv)) {
          plan.ball.push({ kind: "hold", id: rcv, t0: catchT, t1: catchT + M.convergeMs });
          plan.holder = rcv;
        }
        plan.whistle = catchT + M.convergeMs;
      } else carry(known(rcv) ? rcv : undefined, [c], catchT, catchT, catchT, undefined, c.y < los ? los + 1 : undefined);
      break;
    }
    case "spike": {
      const g: Pt = { x: q0.x, y: q0.y + 0.6 };
      plan.ball.push({ kind: "move", pts: [ball0, q0], t0: 0, t1: snapMs, apex: 1, endScale: 1 });
      plan.ball.push({ kind: "move", pts: [q0, g], t0: snapMs, t1: 250, apex: 1, endScale: 1 });
      if (qb !== undefined) leg(qb, { pts: [q0, { x: q0.x, y: q0.y + 0.4 }], t0: 0, t1: 400, restStart: true, restEnd: true, fixedStart: true });
      plan.labels.push({ text: "Spike", at: q0, t: 700, source: "kind" });
      plan.whistle = 700;
      plan.fixed = M.live.spikeMs;
      plan.read = 250;
      plan.ball.push({ kind: "jump", to: { x: MID_X, y: end?.spot ?? los }, t: 700 });
      break;
    }
    case "punt": {
      const punter = firstAt("P", offSlots);
      const p0 = punter !== undefined ? (startOf.get(punter) as Pt) : { x: MID_X, y: los - 14 };
      const kickT = snapMs + M.punt.kickAfterSnapMs;
      plan.ball.push({ kind: "move", pts: [ball0, p0], t0: 0, t1: snapMs, apex: 1, endScale: 1 });
      if (punter !== undefined) {
        leg(punter, { pts: [p0, { x: p0.x, y: p0.y + 1 }], t0: 0, t1: kickT, restStart: true, restEnd: false, fixedStart: true });
        leg(punter, { pts: [{ x: p0.x, y: p0.y + 1 }, { x: p0.x, y: p0.y + 4 }], t0: kickT, t1: kickT + 700, restStart: false, restEnd: true });
        plan.ball.push({ kind: "hold", id: punter, t0: snapMs, t1: kickT });
      }
      const kp: Pt = { x: p0.x, y: p0.y + 1 };
      const e = endPt(MID_X);
      if (d.class === "blocked") {
        plan.ball.push({ kind: "move", pts: [kp, e], t0: kickT, t1: kickT + 300, apex: 0.9, endScale: 1 });
        plan.labels.push({ text: "Blocked", at: e, t: kickT + 300, source: "detail.class" });
        plan.whistle = kickT + 600;
        plan.read = kickT;
        break;
      }
      const landY = d.gross !== undefined ? Math.min(los + d.gross, endLine) : e.y;
      const land: Pt = { x: d.class?.startsWith("outOfBounds") === true ? FIELD_WIDTH : MID_X, y: landY };
      const hang = Math.min(M.punt.hangMaxMs, M.punt.hangBaseMs + M.punt.hangPerYardMs * (d.gross ?? dist(kp, land)));
      const landT = kickT + hang;
      plan.ball.push({ kind: "move", pts: [kp, land], t0: kickT, t1: landT, apex: M.punt.apex, endScale: 1 });
      plan.read = landT;
      const ret = parts.returner;
      if (known(ret)) leg(ret, { pts: [startOf.get(ret) as Pt, land], t0: startMs(ret), t1: landT, restStart: true, restEnd: dist(land, e) < 0.5, fixedStart: true });
      const lbl = d.class === undefined ? undefined : PUNT_LABELS[d.class];
      if (lbl !== undefined) plan.labels.push({ text: lbl, at: land, t: landT, source: "detail.class" });
      if (known(ret) && dist(land, e) >= 0.5) carry(ret, [land], landT);
      else {
        if (known(ret)) {
          plan.ball.push({ kind: "hold", id: ret, t0: landT, t1: landT + 300 });
          plan.holder = ret;
        } else if (dist(land, e) >= 0.5) plan.ball.push({ kind: "move", pts: [land, e], t0: landT, t1: landT + 300, apex: 1, endScale: 1 });
        plan.whistle = landT + 300;
      }
      break;
    }
    case "fieldGoal":
    case "extraPoint": {
      const holder = firstAt("P", offSlots);
      const kicker = firstAt("K", offSlots);
      const kickY = play.kind === "fieldGoal" ? play.kickSpot : los - 7;
      const hp: Pt = { x: MID_X, y: kickY };
      const holdT = M.fieldGoal.holdMs;
      const kickT = M.fieldGoal.kickMs;
      plan.ball.push({ kind: "move", pts: [ball0, hp], t0: 0, t1: holdT, apex: 1, endScale: 1 });
      if (holder !== undefined) leg(holder, { pts: [startOf.get(holder) as Pt, { x: MID_X + 0.5, y: kickY }], t0: 0, t1: holdT, restStart: true, restEnd: true, fixedStart: true });
      if (kicker !== undefined) {
        const k0 = startOf.get(kicker) as Pt;
        leg(kicker, { pts: [k0, { x: MID_X - 0.6, y: kickY - 0.6 }], t0: 0, t1: kickT, restStart: true, restEnd: false, fixedStart: true });
        leg(kicker, { pts: [{ x: MID_X - 0.6, y: kickY - 0.6 }, { x: MID_X - 0.2, y: kickY + 1.5 }], t0: kickT, t1: kickT + 500, restStart: false, restEnd: true });
      }
      if (d.class === "blocked") {
        const e = end !== undefined ? endPt(MID_X) : { x: MID_X, y: los - 1 };
        plan.ball.push({ kind: "move", pts: [hp, e], t0: kickT, t1: kickT + 300, apex: 0.9, endScale: 1 });
        plan.labels.push({ text: "Blocked", at: e, t: kickT + 300, source: "detail.class" });
        plan.whistle = kickT + 600;
        plan.read = kickT;
        break;
      }
      const posts: Pt = { x: MID_X, y: endLine };
      const fl = Math.min(M.fieldGoal.flightMaxMs, M.fieldGoal.flightBaseMs + M.fieldGoal.flightPerYardMs * dist(hp, posts));
      plan.ball.push({ kind: "move", pts: [hp, posts], t0: kickT, t1: kickT + fl, apex: M.fieldGoal.apex, endScale: M.fieldGoal.endScale });
      if (end !== undefined) plan.ball.push({ kind: "jump", to: endPt(MID_X), t: kickT + fl + 200 });
      const good = "good" in play && play.good;
      plan.labels.push({ text: good ? (play.kind === "fieldGoal" ? "Field goal good" : "Good") : "No good", at: posts, t: kickT + fl, source: "good" });
      plan.whistle = kickT + fl + 200;
      plan.read = kickT;
      break;
    }
    case "kickoff":
    case "onsideKick": {
      const kicker = firstAt("K", offSlots);
      const isOnside = play.kind === "onsideKick";
      const outcome = "outcome" in play ? play.outcome : "inPlay";
      const landingSpot = "landingSpot" in play ? play.landingSpot : undefined;
      const approach = M.kickoff.approachMs;
      if (kicker !== undefined) {
        leg(kicker, { pts: [startOf.get(kicker) as Pt, ball0], t0: 0, t1: approach, restStart: true, restEnd: false, fixedStart: true });
        leg(kicker, { pts: [ball0, { x: MID_X, y: los + 10 }], t0: approach, t1: approach + 1500, restStart: false, restEnd: true });
      }
      let land: Pt;
      if (outcome === "touchbackEndZone" || outcome === "touchbackLandingZone") land = { x: MID_X, y: 100 + ctx.endZoneYards / 2 };
      else if (outcome === "outOfBounds") land = { x: FIELD_WIDTH, y: landingSpot ?? los + 40 };
      else if (landingSpot !== undefined) land = { x: MID_X, y: landingSpot };
      else if (isOnside) land = { x: MID_X, y: end?.spot ?? los + 10 };
      // A kick with no landing spot lands 62 yd from the kick spot, at most at the 3 (2026-11-29): from the
      // 35 that is the 3 as before; a free kick from the 20 lands where its return unit is set, not 17 yd
      // behind it (its returner, set at the kick spot + 60, could not reach the 3 in the hang within his top).
      else land = { x: MID_X, y: Math.max(end?.spot ?? 97, Math.min(97, los + 62)) };
      const hang = isOnside ? M.kickoff.onsideMs : Math.min(M.kickoff.hangMaxMs, M.kickoff.hangBaseMs + M.kickoff.hangPerYardMs * dist(ball0, land));
      const landT = approach + hang;
      plan.ball.push({ kind: "move", pts: [ball0, land], t0: approach, t1: landT, apex: isOnside ? M.kickoff.onsideApex : M.kickoff.apex, endScale: 1 });
      plan.read = landT;
      // A kick out of bounds is respotted in the middle (no carrier, so "Dead spot x follows the
      // carrier" doesn't apply); a return's carry picks its own x from the landing.
      const e = end !== undefined ? endPt(outcome === "outOfBounds" ? MID_X : land.x) : land;
      const ret = parts.returner ?? (isOnside ? parts.fumbleRecoverer : undefined);
      if (known(ret)) leg(ret, { pts: [startOf.get(ret) as Pt, land], t0: startMs(ret), t1: landT, restStart: true, restEnd: end === undefined || dist(land, e) < 0.5, fixedStart: true });
      if (outcome === "touchbackEndZone" || outcome === "touchbackLandingZone") plan.labels.push({ text: "Touchback", at: land, t: landT, source: "outcome" });
      else if (outcome === "outOfBounds") plan.labels.push({ text: "Out of bounds", at: land, t: landT, source: "outcome" });
      else if (outcome === "fairCatch") plan.labels.push({ text: "Fair catch", at: land, t: landT, source: "outcome" });
      if (known(ret) && end !== undefined && dist(land, e) >= 0.5) {
        // Kickoff return pass (KR6): on a return of cutMinReturnYards or more he runs upfieldYards
        // straight (or on, to the place timeline() chose from the blocks), then cuts cutYards to one
        // side over cutDepthYards and runs on to the dead spot, whose x follows him (endPt). The side
        // is timeline()'s choice, else (the plan-only pass) the id hash's. The path's length, so the
        // whistle and the time scale, is the same wherever and whichever way he cuts.
        // Display only: the dead spot's y is the engine's.
        const stopY = fumbled && d.fumbleSpot !== undefined ? d.fumbleSpot : e.y;
        if (!isOnside && outcome === "inPlay" && land.y - stopY >= KR.cutMinReturnYards) {
          const sideX = krOpt?.side ?? krHashSide(ret);
          // Straight for upfieldYards, or longer when timeline() puts the cut just after a block.
          // The cut is rounded at cutRadiusYards (its own fillet: the play's 2 yd one is too tight at
          // a returner's speed for breakLateralAccel), which starts a tangent length before each
          // corner, so the first corner is that far past upfieldYards and the last leaves room for it.
          // The radius follows his speed on the screen clock: v^2 / cutLateralAccel, so a quick man
          // turns wide and a slow one sharp (each still reads as a cut), at most cutRadiusYards. The
          // time scale isn't known until the whistle is: estimated here from the carry's length.
          const estLen = KR.cutMinReturnYards + (land.y - stopY);
          const estWhistle = landT + (estLen / speedOf(ret)) * 1000;
          const kEst = estWhistle > M.live.maxMs ? M.live.maxMs / estWhistle : 1;
          // A fumble's carry with no fumble spot is run 350 ms short of its length's time (carry()), so that much faster.
          const estMs = (estLen / speedOf(ret)) * 1000;
          const vS = ((KR.cutPace * speedOf(ret)) / kEst) * (fumbled && d.fumbleSpot === undefined ? estMs / Math.max(1, estMs - 350) : 1);
          const rCut = Math.max(M.fillet.roundRadius, Math.min(KR.cutRadiusYards, (vS * vS) / KR.cutLateralAccel));
          const fil = { ...M.fillet, roundRadius: rCut, roundPace: KR.cutPace, sharpDeg: Math.max(M.fillet.sharpDeg, 89) };
          const tan = rCut * Math.tan(Math.atan2(KR.cutYards, KR.cutDepthYards) / 2);
          const minUp = KR.upfieldYards + tan;
          const maxUp = Math.max(minUp, land.y - stopY - KR.cutDepthYards - tan - 0.5);
          const upY = Math.max(minUp, Math.min(krOpt?.up ?? minUp, maxUp));
          const up: Pt = { x: land.x, y: land.y - upY };
          const cx = Math.max(M.sidelineMarginYards, Math.min(FIELD_WIDTH - M.sidelineMarginYards, land.x + sideX * KR.cutYards));
          krCut = { side: sideX, up, minUp, maxUp };
          carry(ret, [land, up, { x: cx, y: up.y - KR.cutDepthYards }], landT, landT, landT, fil);
        } else carry(ret, [land], landT);
        // Only a return (KR8): a fair catch, a touchback or a kick out of bounds keeps its drawing.
        if (!isOnside && outcome === "inPlay") {
          krReturner = ret;
          krLand = land;
        }
      } else {
        if (known(ret) && end !== undefined) {
          plan.ball.push({ kind: "hold", id: ret, t0: landT, t1: landT + 300 });
          plan.holder = ret;
        } else if (dist(land, e) >= 0.5) plan.ball.push({ kind: "move", pts: [land, e], t0: landT, t1: landT + 300, apex: 1, endScale: 1 });
        plan.whistle = landT + 300;
      }
      if (isOnside && end !== undefined) plan.labels.push({ text: end.possession === "offense" ? "Recovered by the kicking team" : "Recovered by the receivers", at: e, t: plan.whistle, source: "end.possession" });
      break;
    }
    default:
      // No snap: everyone stays set, the flag goes down at the line.
      plan.whistle = 0;
  }
  if (kind === "sack") {
    // The sacker reaches the QB at the sack time below; the QB settles in the pocket until then.
    const drop = M.dropMs[unit.leaf] ?? 700;
    const qWps = place(q0, lookup(templates.routes[unit.routes], ["QB"]));
    const dropPt: Pt = qWps.length > 0 ? (qWps[qWps.length - 1] as FieldWp).p : { x: q0.x, y: q0.y - 1.5 };
    const e = endPt(q0.x);
    // Where the QB goes down: the dead spot, or on a strip-sack the fumble spot (never where the return ended).
    const sp: Pt = { x: q0.x, y: fumbled ? (d.fumbleSpot ?? dropPt.y) : e.y };
    // The sack time (DECISIONS.md, "Sack time from the sacker's arrival", designed): the drop end +
    // sack.minDelayMs, or later when the sacker can't get there that soon from where his unnamed track is at
    // the drop end (a DL at the end of his line step, others at their set), at his top speed with
    // accel and decel, around his blocker's outside shoulder. The QB settles in the pocket until then.
    const sacker0 = parts.sacker;
    let arrive = 0;
    if (known(sacker0)) {
      const ss = slotOf.get(sacker0) as OnFieldSlot & { side: "O" | "X"; index: number };
      const set = startOf.get(sacker0) as Pt;
      const fam = unit.family === "pass" ? "pass" : "run";
      const step0 = ss.position === "DL" || ss.position === "OL" ? place(set, lineContactFor(templates, unit.leaf, fam, lineKeys(defSlots.map((x) => ({ slot: x.slot, position: x.position })), defStart, ss.slot, ss.position))) : [];
      const atDrop = step0.length > 0 ? (step0[step0.length - 1] as FieldWp).p : set;
      arrive = drop + ((dist(atDrop, sp) + 2 * M.sackArc.outYards) / speedOf(sacker0)) * 1000 + accOf(sacker0) / 2 + M.decelMs / 2;
    }
    const passer = parts.passer ?? qb;
    // QD3 (spec revision 2026-11-16, designed): nor before the QB can walk from his drop point to the
    // sack spot at his own top speed, from rest to rest (his drop ends at rest at drop + hitch).
    const walk = known(passer) ? (dist(dropPt, sp) / speedOf(passer)) * 1000 + (RAMP * (accOf(passer) + M.decelMs)) / 2 : 0;
    const sackT = Math.max(drop + M.sack.minDelayMs, arrive, drop + M.hitchMs + walk);
    plan.sackAt = sackT;
    if (fumbled) plan.loose = sackT;
    if (known(passer)) {
      // QD4: the same drop legs as the pass (to drop + hitch), so nothing differs before the read.
      plan.legs.delete(passer);
      dropLegs(passer, drop, qWps);
      leg(passer, { pts: [dropPt, sp], t0: drop + M.hitchMs, t1: sackT, restStart: true, restEnd: true });
      plan.ball = [{ kind: "move", pts: [ball0, q0], t0: 0, t1: snapMs, apex: 1, endScale: 1 }, { kind: "hold", id: passer, t0: snapMs, t1: sackT }];
    }
    const sacker = parts.sacker;
    if (known(sacker)) {
      plan.legs.delete(sacker);
      plan.converge.set(sacker, { read: drop, t: sackT, at: sp, around: true });
    }
    plan.read = drop;
    plan.releaseAt = drop + M.release.afterThrowMs;
    if (fumbled) {
      // LC3 (spec revision 2026-11-16, live cap): a strip-sack's ball pops and rolls near the sack spot,
      // as on a carry's fumble; the recoverer picks it up there and returns it to the dead spot at his
      // own speed (it used to fly from the sack spot to the dead spot, up to 90 yd, in 300 ms).
      const rec = parts.fumbleRecoverer;
      if (known(rec)) looseBall(rec, sp, sackT, drop, e, e);
      else {
        plan.ball.push({ kind: "move", pts: [sp, e], t0: sackT, t1: sackT + 300, apex: 0.8, endScale: 0.8 });
        plan.holder = null;
        plan.labels.push({ text: "Fumble", at: e, t: sackT + 300, source: "participants.fumbleRecoverer" });
        plan.whistle = sackT + 300;
      }
    } else {
      plan.holder = known(parts.passer) ? (parts.passer as string) : null;
      plan.whistle = sackT + 300;
    }
  }

  // ------------------------------------------------------------ the whistle's extension (TM6)
  // Scrimmage plays with a tackler only (not the sacker, who stays on the QB he brought down, TM7).
  /** The time scale the play had with no extension (TM-C7 compares the carrier on the raw clock). */
  let kPlain = 1;
  /** The whistle was extended on this drawing. */
  let extended = false;
  /** On a fumble, the carrier who lost the ball: his carry up to it is never re-timed by the extension. */
  const fumbler = fumbled ? (parts.ballCarrier ?? parts.receiver ?? (kind === "scramble" ? parts.passer : undefined)) : undefined;
  const tackles = scrimmage && plan.whistle > 0 && plan.fixed === null && known(parts.tackler) && !(kind === "sack" && parts.tackler === parts.sacker);
  // The whistle waits for him only on a play that ends in a tackle: someone holds the ball at the whistle
  // and it is not a touchdown. On the others he leaves and runs as on any (TM2 to TM5), and nothing is lengthened.
  const scoredTd = ("touchdown" in play && play.touchdown === true) || Math.abs(after.score.home - before.score.home) >= 6 || Math.abs(after.score.away - before.score.away) >= 6;
  const extends_ = tackles && (plan.holder !== null || keptByOffense) && !scoredTd;
  if (tackle?.probe === true && !extends_) return null;
  /** The whistle before the extension (raw ms): TM6b's old whistle. */
  let oldWhistle = plan.whistle;
  if (tackles) {
    const W0 = plan.whistle;
    oldWhistle = W0;
    const ms = extends_ ? Math.max(0, tackle?.ext ?? (typeof ctx.whistle === "number" ? ctx.whistle - W0 : 0)) : 0;
    const W1 = W0 + ms;
    const ends = (t: number): boolean => Math.abs(t - W0) < 1e-6;
    if (ms > 1e-9) {
      // The last run with the ball (or the hold at the spot, or the loose ball's last roll) ends at the new
      // whistle. No earlier fact moves: a carry that began before the event (a sneak) is slowed from it on.
      // On a fumble the recoverer (or the carrier who keeps it) keeps his own timing (recover()): he gets to
      // the dead spot as before and holds the ball there until the tackler arrives, like a catch at the spot.
      const own = plan.holder === null || fumbled ? undefined : plan.legs.get(plan.holder);
      if (plan.holder !== null && own !== undefined) plan.legs.set(plan.holder, own.map((l) => (ends(l.t1) && l.drift === undefined ? { ...l, t1: W1, stretch: { from: Math.max(l.t0, plan.event ?? plan.read), ms } } : l)));
      plan.ball = plan.ball.map((sg) => (sg.kind !== "jump" && ends(sg.t1) && (sg.kind === "hold" || !fumbled) ? { ...sg, t1: W1 } : sg));
      plan.labels = plan.labels.map((l) => (ends(l.t) ? { ...l, t: W1 } : l));
      plan.whistle = W1;
      extended = true;
    }
    kPlain = plan.fixed !== null ? plan.fixed / W0 : Math.max(M.live.minMs, Math.min(M.live.maxMs, W0)) / W0;
  }

  // ------------------------------------------------------------ scale into screen time
  const live = plan.whistle <= 0 ? 0 : plan.fixed ?? Math.max(M.live.minMs, Math.min(M.live.maxMs, plan.whistle));
  const k = plan.whistle <= 0 ? 1 : live / plan.whistle;
  const T = (raw: number): number => snapAt + raw * k;
  const liveEnd = snapAt + live;
  const read = T(plan.read);
  /** TM1: the tackler's event E, the throw on a pass, else the read. */
  const eventT = T(plan.event ?? plan.read);
  /** The first key at or after it: marks are keyed every keyMs, so a change by this key would show before the event (R-C9). */
  const afterEvent = Math.ceil(eventT / M.keyMs - 1e-9) * M.keyMs;
  const step = M.keyMs;
  /**
   * TM6b.2: the fixed point F, the first key at or after the latest of E and every time the extension does
   * not move (the catch or the pick; on a fumble its recovery and the recoverer's arrival at the dead spot,
   * which is the old whistle). No key at or before it changes on an unclamped play. Only read when extended.
   */
  const fixedF = Math.ceil(T(Math.max(plan.event ?? plan.read, plan.arrive?.t ?? -Infinity, fumbled ? oldWhistle : -Infinity)) / step - 1e-9) * step;
  /**
   * The first key whose raw place may change: the one after F. A drawn key at F reads his raw keys a few ms
   * ahead (NM5's wobble is a time warp of up to share x period / 2 pi, 7 ms), which falls between F and the
   * key after it, so that key is kept too, or the keys at F would move by the stretch (TM-C20, TM-C8).
   */
  const changeFrom = fixedF + step;
  if (extended) windAt = T(oldWhistle);
  /** The line's release cutoff reads the whistle before the extension, on this clock (TM-C23, the lead's ruling of 2026-11-29). */
  const lineCutEnd = extended ? T(oldWhistle) : liveEnd;

  // Fact marks: their legs on the scaled clock.
  const factKeys = new Map<string, Key[]>();
  /**
   * A fact mark's legs on the scaled clock. NM6: a leg that doesn't start from rest starts at the
   * speed his previous leg ended with, or for his first leg at `v0First` (the speed he caught the
   * ball at, say) when given.
   */
  /**
   * TM6b (keep moving at speed): a stretched carry (only an extended drawing has one) is re-timed from F, the
   * first key at or after the event and the catch (TM6b.2): every pursuer reads the extension-off ball ahead
   * up to F (TM6b.3), so nothing before it sees the stretch, and the old wait for their look ahead is dropped.
   * His clock then eases down over the shortest of a few spans, from his own stop's (RAMP x decelMs) to the
   * whole rest of the carry, whose peak deceleration (N1's measure, from keys) is at or under his own run's
   * with no extension (TM-C21). `base` is that run, `t0` its start and `end` its end.
   */
  const peakDecel = (keys: readonly Key[], a: number, b: number): number => {
    let best = 0;
    let prev: number | null = null;
    for (let t = Math.ceil(a / step - 1e-9) * step + step; t <= b - step + 1e-9; t += step) {
      const v = dist(at(keys, t - step), at(keys, t + step)) / (2 * step);
      if (prev !== null) best = Math.max(best, (prev - v) / step);
      prev = v;
    }
    return best;
  };
  const retimed = (base: Key[], t0: number, end: number, t1: number, keepBefore: boolean, plain?: readonly Key[]): Key[] => {
    const from0 = Math.max(t0, changeFrom);
    const w0 = RAMP * M.decelMs;
    // Up to where it starts his keys are exactly the run with no extension (`plain`, on the key grid, when the base is finer).
    const up = (r: Key[], from: number): Key[] => (plain === undefined ? r : join(plain.filter((q) => q.t <= from + 1e-9), r.filter((q) => q.t > from + 1e-9)));
    // TM-C21 (second debugger reading): every leg is bounded, a short one too (under RAMP x decelMs).
    const short = end - from0 <= w0;
    const bar = peakDecel(base, t0, end) * (1 + 1e-9);
    // A carry already braking hard at F (a short run after a catch) can't take the clock's ease on top of it
    // there: the ease then starts a key later, and later, until it fits. The longest one at the last start is the fallback.
    const fits = (from: number, w: number): Key[] | null => {
      const r = up(stretch(base, from, t1, step, w, keepBefore), from);
      return peakDecel(r, t0, t1) <= bar ? r : null;
    };
    const ladder = (from: number): Key[] | null => {
      const was = end - from;
      // A floor of one key per rung, so the ladder ends even with RAMP x decelMs at 0.
      for (let w = Math.min(Math.max(w0, step), was); ; w = Math.min(was, Math.max(w * 1.25, w + step))) {
        const r = fits(from, w);
        if (r !== null || w >= was) return r;
      }
    };
    // A short leg first tries the ease it always had (RAMP x decelMs, past its end), and falls back to it.
    const old = short ? fits(from0, w0) : null;
    if (old !== null) return old;
    if (end - from0 < step) return up(stretch(base, from0, t1, step, w0, keepBefore), from0);
    const first = ladder(from0);
    if (first !== null) return first;
    // The earliest later start whose longest ease fits, by bisection on the key grid (a later start is
    // slower there, so it fits at least as well), then the shortest ease that fits at it.
    let lo = 0;
    let hi = Math.floor((end - step - from0) / step + 1e-9);
    if (hi < 1 || fits(from0 + hi * step, end - from0 - hi * step) === null) return up(stretch(base, from0, t1, step, short ? w0 : end - from0, keepBefore), from0);
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fits(from0 + mid * step, end - from0 - mid * step) !== null) hi = mid;
      else lo = mid;
    }
    return ladder(from0 + hi * step) as Key[];
  };
  const factRuns = (id: string, legs: readonly Leg[], v0First?: number): Key[] => {
    let prev: Key[] | null = null;
    const qAll = (legs.some((l) => l.stretch !== undefined) || (extended && id === fumbler)) && Math.abs(k - kPlain) > 1e-9 ? k / kPlain : 1;
    const runs = legs.map((l, li) => {
      const t0 = l.fixedStart === true ? snapAt + Math.min(l.t0, M.maxStartMs) : T(l.t0);
      const t1 = Math.max(t0 + step, T(l.t1));
      let r: Key[];
      if (l.drift !== undefined) {
        const a = l.pts[0] as Pt;
        const b = l.pts[1] ?? a;
        const L = dist(a, b);
        // The creep's speed and ramp follow the clock, so where he is at a raw time doesn't change with k.
        r = creep(a, L < 1e-9 ? { x: 0, y: 1 } : { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, l.drift.v0 / k, l.drift.L, (l.drift.rampMs ?? NAT.idle.rampMs) * k, t0, t1, step);
      } else {
        const p0: Key[] | null = prev;
        const v00 = l.restStart ? undefined : p0 !== null && p0.length > 1 ? Math.hypot(velocity(p0, (p0[p0.length - 1] as Key).t, step).x, velocity(p0, (p0[p0.length - 1] as Key).t, step).y) : li === 0 ? v0First : undefined;
        // Every leg carries on at no more than his top speed (a catch at a closing speed the curve needed, say), as a filleted one always did.
        const v0 = v00 !== undefined ? Math.min(v00, topOf(id) / k / 1000) : v00;
        const runTo = (end: number, keyMs: number): Key[] => drive(l.pts, t0, end, { accelMs: accOf(id), decelMs: M.decelMs, restStart: l.restStart, restEnd: l.restEnd, keyMs, fillet: l.fillet ?? M.fillet, ...(v0 === undefined ? {} : { v0 }) });
        // PR-C9 (b): when the extension rescales the play, a leg that starts at the snap is drawn on the clock the
        // play had without it too, so his place at any raw time (the snap's hand-off, a plant throw) doesn't move.
        const q = qAll !== 1 ? qAll : extended && l.fixedStart === true && l.t0 === 0 && Math.abs(k - kPlain) > 1e-9 ? k / kPlain : 1;
        const end = l.stretch === undefined ? T(l.t1) : T(l.t1 - l.stretch.ms);
        if (q === 1) r = l.stretch === undefined ? runTo(t1, step) : retimed(runTo(Math.max(t0 + step, end), step / 5), t0, Math.max(t0 + step, end), t1, false, runTo(Math.max(t0 + step, end), step));
        else {
          // TM6 when the extension changes the time scale (a play at the 1.8 s floor or the 14 s cap): each of
          // his legs is driven on the clock the play had without it (kPlain), keyed on that clock's grid, and
          // mapped back, so on the raw clock he runs exactly that, keys and ramps included, until the last leg is slowed (TM-C7).
          const back = (t: number): number => snapAt + (t - snapAt) * q;
          const a0 = l.fixedStart === true ? t0 : snapAt + (t0 - snapAt) / q;
          const base = drive(l.pts, a0, Math.max(a0 + step, snapAt + (end - snapAt) / q), { accelMs: accOf(id), decelMs: M.decelMs, restStart: l.restStart, restEnd: l.restEnd, keyMs: step, fillet: l.fillet ?? M.fillet, ...(v0 === undefined ? {} : { v0: v0 * q }) }).map((x) => ({ ...x, t: back(x.t) }));
          r = l.stretch === undefined ? base : retimed(base, back(a0), (base[base.length - 1] as Key).t, t1, true);
        }
      }
      prev = r;
      return r;
    });
    return join(...runs);
  };
  /**
   * F2, long straight lines (docs/specs/m2-motion-playtest-fixes.md; natural.weave, designed): a carrier's own
   * keys in each of his holds (a ballCarrier, a receiver after the catch, a punt returner, an interceptor, a
   * fumble recoverer; not the passer's hold before his throw), once he has run weave.minRunYards since his
   * last designed break (or his first key) and is holding the ball, weave on x until endMs before the hold
   * ends, so the catch, the dead spot and every hold's ends stay exact. The weave is a train of swings, one to
   * a side and back, then the other (each 1 - cos, so it starts and ends on his own track with no sideways
   * speed, and nothing jumps): two to a period from his id hash, as many as fit, each as long as the span
   * shares out; the first side and the amplitude from his id hash too. A swing's amplitude grows from nothing
   * over rampMs from the start and falls to nothing over rampMs to the end (taken at the swing's middle). Not
   * on a kick (a kickoff, an onside kick, a punt, a field goal or an extra point: kick returns take no weave, a
   * return's cut is KR6's, and one with no return keeps its drawing, KR8), a kneel or a spike, or an out-of-bounds play (the sideline path owns it). On a drawing the extension stretched, it is out by the old whistle, so nothing up to F depends
   * on the stretch (TM-C20). Its amplitude is scaled down (by quarters, to none) where it would turn him
   * harder than natural.lateralAccel or run him faster than N1's share of his top less his wobble's (or than
   * he ran, if faster).
   *
   * TM-C7 (the carrier's path is the same with the extension on and off): where his carry is stretched, `plain`
   * is the same carry unstretched, his keys as the drawing with the extension off has them. The weave is laid
   * out on those keys, exactly as that drawing lays it out, and carried over to the stretched keys by distance
   * run along his track, so it bends the same path at the same places and adds none after the old end.
   */
  const weaveOn = live > 0 && !kickKind && plan.fixed === null && !ob;
  /** The carry with the extension's stretch taken out (only an unclamped extended drawing, whose clock the stretch alone changes). */
  const plainRuns = (id: string, legs: readonly Leg[], v0First?: number): Key[] | undefined =>
    extended && Math.abs(k - kPlain) < 1e-9 && legs.some((l) => l.stretch !== undefined)
      ? factRuns(id, legs.map((l): Leg => {
          if (l.stretch === undefined) return l;
          const { stretch: st, ...rest } = l;
          return { ...rest, t1: l.t1 - st.ms };
        }), v0First)
      : undefined;
  const weaveFact = (id: string, keys: Key[], plain?: Key[]): Key[] => {
    if (!weaveOn || keys.length < 2 || id === parts.passer) return keys;
    // TM-C7: the stretched keys' time on the plain keys' clock, by distance run (the two are one track keyed at
    // two paces): the same time until they part, then the plain time at which he had run as far.
    const toPlain = ((): ((t: number) => number) | null => {
      if (plain === undefined || plain.length < 2) return null;
      const arc = (ks: readonly Key[]): number[] => {
        const s = [0];
        for (let i = 1; i < ks.length; i++) s.push((s[i - 1] as number) + dist(ks[i - 1] as Key, ks[i] as Key));
        return s;
      };
      const sOn = arc(keys);
      const sPl = arc(plain);
      let part = Infinity;
      for (let i = 0; i < keys.length; i++) {
        const q = keys[i] as Key;
        const r = at(plain, q.t);
        if (Math.abs(r.x - q.x) > 1e-9 || Math.abs(r.y - q.y) > 1e-9) {
          part = i > 0 ? (keys[i - 1] as Key).t : q.t;
          break;
        }
      }
      // Cursors: the keys are read in time order, so each search goes on from where the last one stopped.
      let i = 1;
      let j = 1;
      let last = -Infinity;
      return (t: number): number => {
        if (t <= part) return t;
        if (t < last) {
          i = 1;
          j = 1;
        }
        last = t;
        while (i < keys.length - 1 && (keys[i] as Key).t < t) i++;
        const ka = keys[i - 1] as Key;
        const kb = keys[i] as Key;
        const u = kb.t > ka.t ? Math.max(0, Math.min(1, (t - ka.t) / (kb.t - ka.t))) : 1;
        const want = (sOn[i - 1] as number) + u * ((sOn[i] as number) - (sOn[i - 1] as number));
        while (j < plain.length && ((plain[j] as Key).t <= part || (sPl[j] as number) < want - 1e-12)) j++;
        if (j >= plain.length) return (plain[plain.length - 1] as Key).t + 1;
        const a = plain[j - 1] as Key;
        const b = plain[j] as Key;
        const d = (sPl[j] as number) - (sPl[j - 1] as number);
        return d < 1e-12 ? a.t : a.t + ((want - (sPl[j - 1] as number)) / d) * (b.t - a.t);
      };
    })();
    const W = NAT.weave;
    const spans: [number, number][] = [];
    for (const sg of plan.ball) {
      if (sg.kind !== "hold" || sg.id !== id) continue;
      const a = T(sg.t0);
      const b = Math.min(liveEnd, Math.max(a + 1, T(sg.t1)));
      const last = spans[spans.length - 1];
      if (last !== undefined && Math.abs(last[1] - a) < 1e-6) last[1] = b;
      else spans.push([a, b]);
    }
    if (spans.length === 0) return keys;
    const A0 = W.amplitudeYards[0] + (W.amplitudeYards[1] - W.amplitudeYards[0]) * hashUnit(id, "weave:amp");
    const P = periodOf(id, "weave", W.periodMinMs, W.periodMaxMs).period;
    const side0 = hashUnit(id, "weave:side") < 0.5 ? -1 : 1;
    const cap = ((TOP_SHARE - NAT.wobble.share) * topOf(id)) / k;
    let out = keys;
    // The keys the weave is laid out on: the plain ones where the carry is stretched (TM-C7), else his own.
    let lay = toPlain === null ? keys : (plain as Key[]);
    for (const [a, b0] of spans) {
      const b = extended && windAt !== null ? Math.min(b0, windAt) : b0;
      // Where, holding the ball, he has run minRunYards since his last designed break.
      let run = 0;
      let ts = Infinity;
      for (let i = 1; i < lay.length; i++) {
        const q = lay[i] as Key;
        const p = lay[i - 1] as Key;
        if (q.t >= b) break;
        if (q.arc === true) run = 0;
        else run += dist(p, q);
        if (run >= W.minRunYards && q.t >= a - 1e-9) {
          ts = q.t;
          break;
        }
      }
      const te = b - W.endMs;
      if (!(ts < te - step)) continue;
      const n = Math.max(1, Math.round((te - ts) / (P / 2)));
      const L = (te - ts) / n;
      const f = (t: number, A: number): number => {
        if (t <= ts || t >= te) return 0;
        const j = Math.min(n - 1, Math.floor((t - ts) / L));
        const mid = ts + (j + 0.5) * L;
        const amp = A * Math.min(1, (mid - ts) / Math.max(1, W.rampMs), (te - mid) / Math.max(1, W.rampMs));
        return (j % 2 === 0 ? side0 : -side0) * amp * 0.5 * (1 - Math.cos((2 * Math.PI * (t - ts - j * L)) / L));
      };
      const span = lay.filter((q) => q.t > ts - step - 1e-9 && q.t < te + step + 1e-9);
      const fits = (A: number): boolean => {
        for (let t = ts + step; t < te; t += step) if ((Math.abs(f(t + step, A) - 2 * f(t, A) + f(t - step, A)) / (step * step)) * 1e6 > NAT.lateralAccel) return false;
        for (let i = 1; i < span.length; i++) {
          const p = span[i - 1] as Key;
          const q = span[i] as Key;
          const dtk = (q.t - p.t) / 1000;
          if (dtk <= 0) continue;
          const now = Math.hypot(q.x + f(q.t, A) - p.x - f(p.t, A), q.y - p.y) / dtk;
          if (now > Math.max(dist(p, q) / dtk, cap) + 1e-9) return false;
        }
        return true;
      };
      let A = A0;
      for (let tries = 0; tries < 8 && !fits(A); tries++) A *= 0.75;
      if (!fits(A)) continue;
      const lo = M.sidelineMarginYards;
      const hi = FIELD_WIDTH - M.sidelineMarginYards;
      const weave = (ks: Key[], tf: (t: number) => number): Key[] =>
        ks.map((q) => {
          const t = tf(q.t);
          if (t <= ts || t >= te) return q;
          const x = q.x + f(t, A);
          return { ...q, x: Math.max(Math.min(q.x, lo), Math.min(Math.max(q.x, hi), x)) };
        });
      if (toPlain === null) out = weave(out, (t) => t);
      else {
        out = weave(out, toPlain);
        lay = weave(lay, (t) => t);
      }
    }
    return out;
  };
  for (const [id, legs] of plan.legs) factKeys.set(id, weaveFact(id, factRuns(id, legs), plainRuns(id, legs)));
  // A plant throw leaves from where the QB is drawn at the throw (his keys on the screen clock), not
  // from his raw-clock plan, so the ball never jumps at the release (QD2, code review 2026-11-16).
  const pl = plant as { throwT: number; from: Pt; gapEnd: number } | null;
  const plantKeys = pl !== null && qb !== undefined ? factKeys.get(qb) : undefined;
  if (pl !== null && plantKeys !== undefined) {
    const was = pl.from;
    const now = at(plantKeys, T(pl.throwT));
    plan.ball = plan.ball.map((sg) => (sg.kind === "move" && sg.pts[0] === was ? { ...sg, pts: [now, ...sg.pts.slice(1)] } : sg));
    if (plan.miss !== null && plan.miss.from === was) plan.miss = { ...plan.miss, from: now };
  }

  // The tackler meets the ball at the whistle; none on a touchdown, an incompletion or a kick out of play.
  const tackler = parts.tackler !== undefined && known(parts.tackler) ? parts.tackler : null;
  const sacker = kind === "sack" && known(parts.sacker) ? parts.sacker : null;

  // ------------------------------------------------------------ every mark
  const ring = templates.field.clearOfBallYards;
  /**
   * F1 (docs/specs/m2-motion-playtest-fixes.md) applies on scrimmage plays: not on a kick (a kickoff, an onside
   * kick, a punt, a field goal or an extra point: a return is KR's, and every punt keeps its drawing, KR8), a kneel
   * or a spike.
   */
  const f1On = live > 0 && !kickKind && plan.fixed === null;
  /** An offensive lineman's ring off the ball (his unnamed keys and his jog keep the same one). */
  const lineRingO = 1.5;
  /** TM-C23's pile radius (the lead's ruling of 2026-11-28): clearOfBallYards + 0.5 yd. */
  const pileYards = templates.field.clearOfBallYards + 0.5;
  const offMarks: TLMark[] = [];
  const defMarks: TLMark[] = [];
  const roleOf = (id: string): ParticipantRole[] => PARTICIPANT_ROLES.filter((r) => parts[r] === id);
  const named = new Set<string>([...PARTICIPANT_ROLES.map((r) => parts[r]).filter((x): x is string => x !== undefined)]);
  // Engaged pairs drift toward the play side on runs (R10), never toward the end spot.
  const runDrift = unit.family === "run" ? playSign * (M.runDrift[unit.leaf] ?? 0) : 0;
  const contactFamily = unit.family === "run" ? "run" : unit.family === "pass" ? "pass" : unit.family === "kick" || unit.family === "clock" ? "kick" : null;
  const releaseT = T(plan.releaseAt > 0 ? plan.releaseAt : plan.read);
  /**
   * PR3: a defensive lineman's own release, with the rating: the line's plus his reaction, and no
   * later than the ball's ring reaches him: the key before the first one, from the line's release
   * to one key past his own, at which the ring would push him where he stands engaged (never
   * before the line's release). So
   * his own delay never holds him where the ball is about to shove him sideways. Drawn from the
   * ball's place, as the ring is, a key ahead (pursuit looks further), and it decides nothing. His
   * engaged keys don't depend on when he releases (they only end there), so they are read to the
   * latest he could. `ballFn` and `radius` are the ball and its ring as the caller draws them.
   * Without the rating: the line's release, with nothing read.
   */
  const releaseWith = (id: string, ballFn: (t: number) => Pt, radius: (t: number) => number): number => {
    if (ownRating(id, SC.by.read) === undefined) return releaseT;
    const late = releaseT + readOf(id);
    const sl = slotOf.get(id) as OnFieldSlot & { side: "O" | "X"; index: number };
    // The line's release, then the key grid, to one key past his own release: the same keys are
    // tested whatever his rating, so a sharper DL (an earlier `late`) never releases later than a slower
    // one. His hold is built that far too, so the last key tested is where he is and not where he stopped.
    const own = linemanSteps(sl, sl.side, defStart, startOf.get(id) as Pt, snapAt + startAfter(id), topOf(id) / k, accOf(id), contactFamily as string, late + step);
    const held = own.engaged;
    // Joseph's ruling B (2026-11-28): the ring is tested over every get-off from his own to the slowest
    // his awareness band allows, so a sharper DL (an earlier get-off) is tested on a superset and never
    // releases later, and he is never pushed. Every get-off runs the same step (runRoute) shifted in
    // time, so at a key t the selves still stepping lie on his own step path between where he was at
    // t - dt and where he is (dt the slowest get-off's lag), not on the chord: a step with two waypoints
    // bends. Selves that have made contact lie on the straight drift from the contact point to his own
    // place, or, once the slowest has made contact too, between the slowest self's place and his. The
    // run push after the handoff moves every self by the same amount at t, so it is added to the lot.
    const slowStart = snapAt + startAfter(id, true);
    const dt = slowStart - (snapAt + startAfter(id));
    const slow = dt > 1e-9 ? linemanSteps(sl, sl.side, defStart, startOf.get(id) as Pt, slowStart, topOf(id) / k, accOf(id), contactFamily as string, late + step, slowStart) : null;
    const base = own.base;
    const near = (t: number): number => {
      const p = at(held, t);
      const b = ballFn(t);
      if (slow === null) return dist(p, b);
      const u = at(base, t);
      const push = { x: p.x - u.x, y: p.y - u.y };
      const lo = t - dt;
      const hi = Math.min(t, own.engageEnd);
      const pts: Pt[] = [];
      if (lo >= own.engageEnd) pts.push(at(slow.base, t), u);
      else {
        pts.push(at(base, lo));
        for (const q of base) {
          if (q.t >= hi) break;
          if (q.t > lo) pts.push(q);
        }
        pts.push(at(base, hi));
        if (t > own.engageEnd) pts.push(u);
      }
      let d = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const a0 = pts[i - 1] as Pt;
        const a1 = pts[i] as Pt;
        d = Math.min(d, segDist(b, { x: a0.x + push.x, y: a0.y + push.y }, { x: a1.x + push.x, y: a1.y + push.y }));
      }
      return d;
    };
    const last = Math.min(late + step, liveEnd);
    for (let t = releaseT; t <= last + 1e-9; t = t === releaseT ? Math.floor(releaseT / step + 1e-9) * step + step : t + step)
      if (near(t) < radius(t)) return Math.min(late, Math.max(releaseT, t - step));
    return late;
  };
  /** A defensive lineman's release as build() draws it, the same for everyone who reads it. */
  const relCache = new Map<string, number>();
  const relOf = (id: string): number => {
    let rel = relCache.get(id);
    if (rel === undefined) {
      rel = releaseWith(id, ballAt, (t) => (inFlight(t) ? Math.min(ring, NAT.flightRingYards) : ring)) + kickDelay(id) * k;
      relCache.set(id, rel);
    }
    return rel;
  };
  const snapWindowEnd = Math.min(liveEnd, snapAt + Math.max(120, snapMs * k));
  const family = readFamily(unit.leaf);
  const defRefs = defSlots.map((s) => ({ slot: s.slot, position: s.position }));

  // The offense's template tracks on the screen clock, for the man trail and the zone sink: from the
  // calls only (a stalk finish sits here), never from the target or the result (R9).
  const tplCache = new Map<string, Key[]>();
  const tpl = (id: string): Key[] => {
    let ks = tplCache.get(id);
    if (ks === undefined) {
      // Quiet: a run's carrier has no template and needs none (his path is the engine's).
      ks = live > 0 ? trackOf(id, snapAt, k, liveEnd, undefined, true).keys : [{ t: 0, ...(startOf.get(id) as Pt) }];
      tplCache.set(id, ks);
    }
    return ks;
  };
  const receivers = offSlots.filter((s) => ELIGIBLE.has(s.position) || s.position === "RB").map((s) => s.id);
  const nearestReceiver = (p: Pt): string | undefined => {
    let best: string | undefined;
    let bd = Infinity;
    for (const id of receivers) {
      const q = startOf.get(id) as Pt;
      const dd = dist(p, q);
      if (dd < bd - 1e-9) {
        bd = dd;
        best = id;
      }
    }
    return best;
  };

  /** Stalk targets (R9): the nearest CB or S at the set on his side; none when that defender is named. */
  const stalkTarget = (id: string): { id: string; named: boolean } | undefined => {
    const me = startOf.get(id) as Pt;
    const side = Math.sign(me.x - MID_X);
    const cands = defSlots.filter((s) => s.position === "CB" || s.position === "S");
    const pool = cands.filter((s) => Math.sign((startOf.get(s.id) as Pt).x - MID_X) === side);
    let best: string | undefined;
    let bd = Infinity;
    for (const s of pool.length > 0 ? pool : cands) {
      const dd = dist(me, startOf.get(s.id) as Pt);
      if (dd < bd - 1e-9) {
        bd = dd;
        best = s.id;
      }
    }
    return best === undefined ? undefined : { id: best, named: named.has(best) || best === tackler };
  };
  // Natural motion records, filled while building: each named mark's departure (NM2), the ring the
  // governor keeps him off (contract 3, NM6), each lineman's contact, and when the settle starts.
  const depOf = new Map<string, number>();
  // PR15: when each mark leaves his track for the ball as scheduled (null: he never pursues), the
  // delay applied where it is not his read, and PR6's tacklers, drawn as their unnamed selves until they
  // leave, each with that unnamed self's keys and ring and the time it would start to slow for the whistle (NM8).
  let tackleLate = false;
  const pursueAtOf = new Map<string, number | null>();
  const delayOf = new Map<string, number>();
  /** A named DL tackler's held drift: from when (TM5 as amended), so his idle sway stays off while it holds. */
  const driftHeld = new Map<string, number>();
  /** A released lineman's jog (TM-C23): from when, so his idle sway stays off while he jogs. */
  const jogFrom = new Map<string, number>();
  /** A mark's ring: its radius, to when it holds, a lineman's sideways push, and on an out-of-bounds play the ring fix's push (acrossOf). */
  /** `give` (F6): from the catch on a non-OOB completion the ring may give way to `inside` yd inside it until `to`. */
  type RingRec = { readonly R: number; readonly to: number; readonly sideways: boolean; readonly across?: Across; readonly give?: { readonly from: number; readonly to: number; readonly inside: number } };
  const selfUntil = new Map<string, { readonly settleAt: number; readonly keys: Key[]; readonly ring: RingRec }>();
  const ringOf = new Map<string, RingRec>();
  const lineInfo = new Map<string, { readonly contact: Pt; readonly engageEnd: number }>();
  const settleFromOf = new Map<string, number>();
  /** A breaker or a QB after his throw: his settle's earliest start (WS-C1, WS-C5); the latest start that fits N2 is found in naturalPass. */
  const fitFrom = new Map<string, number>();
  const lineStepCache = new Map<string, { steps: ReturnType<typeof runRoute>; w: FieldWp[]; start: number }>();
  // M6's pairs, from the set alone: each DL with the nearest free OL (NM7 pairs them the same way).
  const pairPre = new Map<string, string>();
  if (contactFamily !== null) {
    const dls = defSlots.filter((x) => x.position === "DL").map((x) => x.id);
    const ols = offSlots.filter((x) => x.position === "OL").map((x) => x.id);
    const cands: { d: string; o: string; dd: number }[] = [];
    for (const d0 of dls) for (const o0 of ols) cands.push({ d: d0, o: o0, dd: dist(startOf.get(d0) as Pt, startOf.get(o0) as Pt) });
    cands.sort((a, b) => a.dd - b.dd || (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o < b.o ? -1 : 1));
    for (const c of cands)
      if (!pairPre.has(c.d) && !pairPre.has(c.o)) {
        pairPre.set(c.d, c.o);
        pairPre.set(c.o, c.d);
      }
  }
  const speedAt = (keys: readonly Key[], t: number): number => Math.hypot(velocity(keys, t, step).x, velocity(keys, t, step).y);
  // An incompletion: where the ball lands, its roll or deflection, the breaker (A2 to A5).
  const missOut = plan.miss === null ? null : resolveMiss(plan.miss);

  // The ball: held, flying (with its height as size) or jumping to a respot.
  const ballKeys: Key[] = [{ t: 0, ...ball0 }, { t: snapAt, ...ball0 }];
  const scale: ScaleKey[] = [{ t: 0, s: 1 }];
  const jumps = new Set<number>();
  for (const seg of plan.ball) {
    if (seg.kind === "jump") {
      const t = T(seg.t);
      ballKeys.push({ t, ...seg.to });
      jumps.add(t);
      continue;
    }
    const t0 = T(seg.t0);
    const t1 = Math.max(t0 + 1, T(seg.t1));
    if (seg.kind === "hold") {
      const keys = factKeys.get(seg.id);
      if (keys === undefined) continue;
      for (const t of grid(t0, t1, step)) ballKeys.push({ t, ...at(keys, t) });
      continue;
    }
    const path = seg.pts;
    const s0 = seg.startScale ?? 1;
    const shaped = s0 !== 1 || seg.apex !== 1 || seg.endScale !== 1;
    let L = 0;
    for (let i = 1; i < path.length; i++) L += dist(path[i - 1] as Pt, path[i] as Pt);
    for (const t of grid(t0, t1, step)) {
      const f = (t - t0) / (t1 - t0);
      let left = f * L;
      let p = path[0] as Pt;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1] as Pt;
        const b = path[i] as Pt;
        const len = dist(a, b);
        if (left <= len || i === path.length - 1) {
          const s = len === 0 ? 1 : Math.min(1, left / len);
          p = { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
          break;
        }
        left -= len;
      }
      ballKeys.push({ t, ...p });
      if (shaped) {
        // A parabola through the start size at release (1 unless it starts on the ground), the apex at mid-flight and the end scale at the end.
        const s = (1 - f) * (1 - 2 * f) * s0 + 4 * f * (1 - f) * seg.apex + f * (2 * f - 1) * seg.endScale;
        scale.push({ t, s });
      }
    }
    if (shaped && seg.keepScale !== true) scale.push({ t: t1 + 0.5, s: 1 });
  }
  ballKeys.sort((a, b) => a.t - b.t);
  const ball = dedupe(ballKeys, jumps);
  if (live > 0) ball.push({ t: liveEnd + M.settleMs, ...at(ball, liveEnd) });
  // Memoized by exact t (speed, round 12): every mark reads the ball at the same key times. Cleared
  // whenever `ball` changes (NM6's re-driven catch below), so every read is at()'s own answer.
  const ballMemo = new Map<number, Pt>();
  const ballAt = (t: number): Pt => {
    let p = ballMemo.get(t);
    if (p === undefined) {
      p = at(ball, Math.min(t, liveEnd - 1));
      ballMemo.set(t, p);
    }
    return p;
  };
  /**
   * TM6b.3: what a look ahead reads. A key at or before F reads the ball as drawn with no extension (at the
   * same raw time: the same screen time on an unclamped play), so none of those keys can see the stretch;
   * a key after F reads the ball as drawn. Undefined (pursuit reads `ballAt`) on every other drawing.
   */
  const offBall = extended ? tackle?.offBall : undefined;
  const ahead = ((): ((t: number, u: number) => Pt) | undefined => {
    if (offBall === undefined) return undefined;
    const offLive = Math.max(M.live.minMs, Math.min(M.live.maxMs, oldWhistle));
    const offEnd = snapAt + offLive;
    const q = offLive / oldWhistle / k;
    return (t, u) => (t < changeFrom + 1e-9 ? at(offBall, Math.min(snapAt + (u - snapAt) * q, offEnd - 1)) : ballAt(u));
  })();
  /** The look ahead as a pursue option, on an extended drawing only. */
  const aheadOpt: { ahead?: (t: number, u: number) => Pt } = ahead === undefined ? {} : { ahead };
  // Kickoff return (KR7, KR9): the carry as it would be run straight, the same wherever and
  // whichever way he cuts. The kicking team's coverage and the blocks are planned against it, kept
  // out of a band that widens by cutYards past upfieldYards (where his cut can take him), so the
  // blocks are the same for every cut and the cut can be chosen from them. Without a cut it is the ball.
  const krEnv = ((): { at: (t: number) => Pt; extra: (p: Pt) => number } => {
    const plain = { at: ballAt, extra: () => 0 };
    const land0 = krLand as Pt | null;
    if (krReturner === null || krCut === null || land0 === null || live <= 0) return plain;
    const carryLeg = (plan.legs.get(krReturner) ?? []).find((l) => Math.abs(l.t0 - plan.read) < 1e-6);
    const fk = factKeys.get(krReturner);
    if (carryLeg === undefined || fk === undefined) return plain;
    const endY = (carryLeg.pts[carryLeg.pts.length - 1] as Pt).y;
    const t0 = T(carryLeg.t0);
    const v0 = Math.min(speedAt(fk, t0 - step), topOf(krReturner) / k / 1000);
    const ks = drive([land0, { x: land0.x, y: endY }], t0, Math.max(t0 + step, T(carryLeg.t1)), { accelMs: accOf(krReturner), decelMs: M.decelMs, restStart: false, restEnd: true, keyMs: step, v0 });
    const upLine = land0.y - KR.upfieldYards;
    const ksAt = cursorAt(ks);
    return { at: (t) => (t <= read ? ballAt(t) : ksAt(t)), extra: (p) => (p.y <= upLine + 1e-6 ? KR.cutYards : 0) };
  })();
  // On an incompletion every mark kept off the ball gets a key at the throw itself, so every frame up
  // to the throw is the same whatever the kind of miss (R-C20): marks are keyed every keyMs, and
  // the first key after the throw, kept off a ball already flying to its landing spot, would
  // otherwise pull the frames before it.
  const missThrowT = missOut?.target?.throwT ?? null;
  const atThrow = (keys: Key[]): Key[] => {
    if (missThrowT === null || keys.some((q) => Math.abs(q.t - missThrowT) < 1e-9)) return keys;
    const i = keys.findIndex((q) => q.t > missThrowT);
    if (i <= 0) return keys;
    return [...keys.slice(0, i), { t: missThrowT, ...at(keys, missThrowT) }, ...keys.slice(i)];
  };
  const finalBall = at(ball, liveEnd);
  /** The ball for the raw ring push; while it is in the air the ring is flightRingYards (NM-Open 1), done by passing the ball as farther away. */
  // TM6b (round 8, TM-C25): on an extended drawing the ring reads the ball at the old whistle a ms early, as
  // the extension-off drawing's ring does at its whistle (ringFix reads to - 1 there), so the push on that knot
  // is the same and nothing after the old whistle reaches a frame before it.
  const oldW = windAt;
  const ringBallRaw = oldW === null ? ballAt : (t: number): Pt => ballAt(Math.abs(t - oldW) < 1e-6 ? t - 1 : t);

  // The fact anchors (decision 10): every change of who has the ball, the converge points, the tackle.
  const anchorsOf = new Map<string, number[]>();
  const addAnchor = (id: string, t: number): void => {
    if (live <= 0 || t < snapAt - 1e-9 || t > liveEnd + 1e-9) return;
    const l = anchorsOf.get(id) ?? [];
    if (!l.some((x) => Math.abs(x - t) < 1e-6)) l.push(t);
    anchorsOf.set(id, l);
  };
  // Holds of one player back to back (the QB's drop, then his pocket) are one hold: the ball
  // changes hands, and so is anchored, only at its ends.
  const holdsOf = new Map<string, [number, number][]>();
  for (const seg of plan.ball)
    if (seg.kind === "hold" && known(seg.id)) {
      const a = T(seg.t0);
      const b = Math.min(liveEnd, Math.max(a + 1, T(seg.t1)));
      const l = holdsOf.get(seg.id) ?? [];
      const last = l[l.length - 1];
      if (last !== undefined && Math.abs(last[1] - a) < 1e-6) last[1] = b;
      else l.push([a, b]);
      holdsOf.set(seg.id, l);
    }
  for (const [id, l] of holdsOf)
    for (const [a, b] of l) {
      addAnchor(id, a);
      addAnchor(id, b);
    }
  /** Where a fact mark's own legs change (a tackler's run to the ball, a target's bend): for the anchor-demanded check. */
  const legStops = new Map<string, number[]>();
  for (const [id, c] of plan.converge) addAnchor(id, T(c.t));
  if (tackler !== null && (extends_ || !tackles)) addAnchor(tackler, liveEnd);
  // Flights (a pass or a kick in the air): the ring is flightRingYards then (NM-Open 1, approved).
  const flights: (readonly [number, number])[] = [];
  for (const x of plan.ball)
    if (x.kind === "move" && (x.apex > 1 || x.joinPrev === true)) {
      const prev = flights[flights.length - 1];
      // A flight in two pieces (an incompletion's) is one flight.
      if (x.joinPrev === true && prev !== undefined) flights[flights.length - 1] = [prev[0], Math.max(prev[0] + 1, T(x.t1))];
      else flights.push([T(x.t0), Math.max(T(x.t0) + 1, T(x.t1))]);
    }
  // An unnamed mark's departure: the throw on a pass (or a kick), else the read.
  const playDep = Math.min(read, ...flights.map((f) => f[0]));
  const inFlight = (t: number): boolean => flights.some(([a, b]) => t >= a && t <= b);
  /**
   * F3 (PF-C13): the line's release. Every hand fight (each pair and an unpaired lineman) ends on the first key
   * at or after the earlier of: the ball held natural.line.release.farYards past the line after the read, or
   * afterReadMs after the read. Never before the read (R-C9). Infinity when that is the play's last key or later.
   */
  // On a play with a tackler (one TM6b may extend) the ball is read only up to F, which every build of the
  // play draws alike, so the release is the same with the extension on and off (TM-C20, TM-C25).
  const unextendedBall = (u: number): Pt => (ahead === undefined ? ballAt(u) : ahead(-Infinity, u));
  const lineEnd = ((): number => {
    const LR = NAT.line.release;
    if (live <= 0) return Infinity;
    let end = Math.ceil((read + LR.afterReadMs) / step - 1e-9) * step;
    const farTo = tackler === null ? end : Math.min(end, changeFrom);
    for (let t = Math.ceil(read / step - 1e-9) * step; t < farTo; t += step)
      if (!inFlight(t) && Math.abs(ballAt(t).y - los) >= LR.farYards) {
        end = t;
        break;
      }
    return end < lineCutEnd - step ? end : Infinity;
  })();
  /**
   * Round 6 (code review 2026-11-30): the ring's eased push never pulls a key back across a later engine
   * event either (each ball hold's start and end, each flight's start and end: a catch, a pick-up, a
   * fumble, a kick's landing): nothing is pulled across one (round 7: neither the last key before it
   * nor the first at or after it).
   */
  /**
   * The ring's easing for a mark of this top (screen clock), or none with the test hook off. A defender
   * on an out-of-bounds play also clears the held ring at each catch point before the catch (the ring
   * fix's pre-clear, docs/specs/m2-sideline-ring-fix.md, change 2): in the last pursuit.leadMs, the ring
   * growing from nothing two keys inside that window to the full ring two keys before the catch.
   */
  // PF-C9 (F5): a kneel or a spike is drawn from the call alone, so the center may start his step clear of
  // the QB coming up from the snap, at his own pace, instead of in the keys after the read.
  const clockStep = unit.family === "clock";
  const easeOf = (top: number, sd: "O" | "X"): RingEase | undefined =>
    ctx.ringEase === false ? undefined : { vmax: top / 1000, lock: clockStep ? snapAt : afterEvent + step, locks: clockStep ? [] : easeLocks, ...(clockStep ? { pullFrom: snapAt } : {}), ...(ob && sd === "X" ? { catchClear: { flights, windowMs: M.pursuit.leadMs, rampMs: 2 * step } } : {}) };
  // On a play the extension can stretch (TM6b: a scrimmage play with a tackler), its own two times too:
  // the key after F, from which the extension may move a key, and the old whistle (windAt), up to which a
  // mark that doesn't pursue is held to the off build (TM-C20). Locked whether or not this drawing is
  // extended, so the extended build and its extension-off twin are eased alike up to them. Round 7.
  const easeLocks: number[] = [...new Set([...[...holdsOf.values()].flat().flat(), ...flights.flat(), ...(tackles ? [changeFrom, T(oldWhistle)] : [])])].sort((x, y) => x - y);
  // While the ball is in the air the ring is flightRingYards (NM-Open 1); with natural motion on,
  // the raw keys aren't pushed then at all: decorate steers clear of the ball's path from the throw,
  // so nobody is shoved aside at the ball's speed.
  const flightR = (R: number): ((t: number) => number) => (t) => (inFlight(t) ? (natural || ctx.rawFlightRingOff === true ? 0 : Math.min(R, NAT.flightRingYards)) : R);
  /**
   * The ring fix's push for a lineman of ring R (docs/specs/m2-sideline-ring-fix.md, change 1): on an
   * out-of-bounds play only, from the read, yielding within the lane plus his ring of a sideline.
   */
  const acrossOf = (R: number): Across | undefined => (ob ? { read, edgeYards: M.sidelineMarginYards + R, lateralYards: (LATERAL_BALL_YPS * step) / 1000, keyMs: step } : undefined);

  /**
   * F6 (ruling 2, 2026-12-11; PF-C10): on a non-OOB completion the catch is the first key the held ring
   * returns, and an unnamed defender the flight ring let stand inside it used to be pushed out in one key.
   * From the catch his ring grows instead, from where he stands at the catch (at most the give's depth) to the held ring at catch +
   * catchGive.ms, and the eased push (ringEase) follows it at catchGive.pace x his top: the ring gives way for that
   * long and is whole again at its end. Natural motion keeps the drawn keys no more than catchGive.insideYards
   * inside it (decorate's give); the raw drawing (natural off) keeps that floor here. Nothing before the catch
   * moves (the catch is one of the ring's locks). OOB plays keep PR 7's pre-clear; named men are unchanged.
   */
  const completed = kind === "pass" && plan.arrive !== null && !("turnover" in play && play.turnover === "interception");
  const giveFrom = completed && !ob && live > 0 && NAT.catchGive.ms > 0 ? T((plan.arrive as { t: number }).t) : null;
  const giveRing = (on: boolean, free: readonly Key[], R: number, base: (t: number) => number, fix: (radius: (t: number) => number, paced: (e: RingEase | undefined) => RingEase | undefined) => Key[], sidewaysVmax?: number): Key[] => {
    const first = fix(base, (e) => e);
    if (!on || giveFrom === null) return first;
    const until = giveFrom + NAT.catchGive.ms;
    // Only a mark the ring moves inside the window is drawn again.
    if (!first.some((q, i) => q.t > giveFrom + 1e-9 && q.t < until + step && dist(q, free[i] as Key) > 1e-9)) return first;
    const ic = first.findIndex((q) => q.t > giveFrom + 1e-9) - 1;
    if (ic < 0) return first;
    const c = first[ic] as Key;
    // From where he stands at the catch, and never more than the give's own depth: a man on the ring's edge
    // at the catch whom the carrier runs at gives way too, instead of being shoved at the carrier's speed.
    const d0 = Math.min(R - NAT.catchGive.insideYards, dist(c, ringBallRaw(c.t)));
    const floor = natural ? 0 : R - NAT.catchGive.insideYards;
    const lin = (t: number): number => Math.max(floor, Math.min(R, d0 + ((R - d0) * (t - giveFrom)) / NAT.catchGive.ms));
    // PF-C7 (a lineman, pushed sideways): the ring grows no faster than he can step aside from where the push left him
    // the key before, at catchGive.pace x his top (or his own step, if longer), so a carrier who runs at him after the
    // catch never throws him aside in one key. Read key by key, forward only; whole by the window's end where he can be.
    const paced = new Map<number, number>();
    if (sidewaysVmax !== undefined) {
      let prev: Pt = { x: c.x, y: c.y };
      for (let i = ic + 1; i < free.length; i++) {
        const q = free[i] as Key;
        if (q.t >= until - 1e-9) break;
        const f0 = free[i - 1] as Key;
        const b = ringBallRaw(q.t);
        const lim = Math.max(sidewaysVmax * NAT.catchGive.pace * (q.t - f0.t), dist(q, f0));
        const side = Math.abs(prev.x - b.x) > 1e-9 ? Math.sign(prev.x - b.x) : Math.abs(q.x - b.x) > 1e-9 ? Math.sign(q.x - b.x) : 1;
        const reach = Math.hypot(prev.x + side * lim - b.x, q.y - b.y);
        const own = dist(q, b);
        // Never so far behind that the rest of the window, at that pace, can't make the whole ring by its end.
        const need = R - sidewaysVmax * NAT.catchGive.pace * (until - q.t);
        const r = Math.min(lin(q.t), Math.max(own, reach, need));
        paced.set(q.t, r);
        prev = own >= r ? { x: q.x, y: q.y } : { x: b.x + side * Math.sqrt(Math.max(0, r * r - (q.y - b.y) * (q.y - b.y))), y: q.y };
      }
    }
    return fix(
      (t) => (t > giveFrom + 1e-9 && t < until - 1e-9 ? (paced.get(t) ?? lin(t)) : base(t)),
      (e) => (e === undefined ? e : { ...e, give: { from: giveFrom, to: until, pace: NAT.catchGive.pace } }),
    );
  };

  // NM6: the target's run after the catch starts at the speed he caught it with. It is re-driven
  // here, before anyone is built against the ball, and the ball's hold follows it. (A target whose
  // finish is a stalk shadows a defender not built yet: his carry keeps its plain start.)
  const curveOf = new Map<string, Key[]>();
  if (live > 0 && plan.target !== null && plan.legs.has(plan.target.id)) {
    const tg = plan.target;
    const sl = slotOf.get(tg.id);
    if (sl !== undefined && routeFor(sl)?.finish !== "stalk") {
      const curve = toCatch(tg.id, T(tg.throwT), T(tg.catchT), tg.at, () => undefined);
      curveOf.set(tg.id, curve);
      const v0c = speedAt(curve, T(tg.catchT));
      const after = weaveFact(tg.id, factRuns(tg.id, plan.legs.get(tg.id) ?? [], v0c), plainRuns(tg.id, plan.legs.get(tg.id) ?? [], v0c));
      factKeys.set(tg.id, after);
      const holds = holdsOf.get(tg.id) ?? [];
      for (let i = 0; i < ball.length; i++) {
        const q = ball[i] as Key;
        if (holds.some(([a, b]) => q.t >= a - 1e-9 && q.t <= b + 1e-9)) ball[i] = { t: q.t, ...at(after, q.t) };
      }
      ballMemo.clear();
    }
  }

  // Defense marks by player id, built first so a stalking receiver can shadow his man.
  const defKeysById = new Map<string, readonly Key[]>();
  // He shadows his defender until the read whoever the engine names (anything else would show who
  // makes the tackle); after it, a named defender's blocker releases and pursues.
  const stalkOf = (id: string): readonly Key[] | undefined => {
    const st = stalkTarget(id);
    return st === undefined ? undefined : defKeysById.get(st.id);
  };

  // Kickoff return pass: the kicking team's unnamed coverage (not the kicker or the engine's tackler).
  const krCover = new Set<string>(krReturner === null || live <= 0 ? [] : offSlots.filter((x) => x.id !== parts.kicker && x.id !== tackler && !named.has(x.id) && !(parts.foulers ?? []).includes(x.id)).map((x) => x.id));
  /**
   * An unnamed mark's diagram track and pursuit (not a lineman): his route or drop to the read, then
   * he flows to the ball; a stalk block holds to the whistle. Side X, and on a kickoff return the
   * kicking team's unnamed coverage (KR9), keep out of the carrier's corridor (contract 3).
   */
  function unnamedTrack(s: OnFieldSlot, side: "O" | "X", set: Pt, at0: readonly Key[], start: number, top: number, accel: number): { ks: Key[]; readFor: number } {
    // The kick rush's own delay (natural.kickRush) holds him where he is a little longer; his diagram
    // path still ends where it did (M10), so `readFor` is returned without it.
    const rushDelay = kickDelay(s.id) * k;
    let readFor = Math.max(start + 4 * step, read + readOf(s.id)) + rushDelay;
    let dk: Key[];
    let pursueFrom = true;
    let finish: string;
    if (side === "O") {
      const tr = trackOf(s.id, snapAt, k, liveEnd, stalkOf);
      dk = tr.keys;
      finish = tr.finish;
      if (tr.finish === "stalk") {
        const st = stalkTarget(s.id);
        // A named defender: he shadows him until the read like any stalker (never released
        // earlier: that would show who makes the tackle), then releases and pursues.
        if (st !== undefined && !st.named && stalkOf(s.id) !== undefined) pursueFrom = false;
        else {
          // TM-C4: a blocker on the engine's tackler holds his block until two keys after the event, so the
          // keys his frames up to the event are drawn from are the same whoever is named.
          const hold = tackles && st !== undefined && st.id === tackler ? afterEvent + step : -Infinity;
          readFor = Math.max(readFor, read, hold);
          // A rated blocker's own read never holds him on a man who has left for his fact: he lets go when that man does.
          const dep = st === undefined || ownRating(s.id, SC.by.read) === undefined ? undefined : depOf.get(st.id);
          if (dep !== undefined && Math.max(start + 4 * step, dep, hold) < readFor) {
            readFor = Math.max(start + 4 * step, dep, hold);
            delayOf.set(s.id, Math.max(0, readFor - read));
          }
        }
      }
    } else {
      dk = defenseTrack(s, set, start, liveEnd);
      // His finish as defenseTrack draws it: a zone sink, a man trail (TM6b.4's trail row: it continues as
      // built), or a settle at the end of a plain drop (a sit).
      const cp = windAt === null ? null : coverPlan(s, set);
      finish = cp === null || cp.lm !== undefined ? "sink" : cp.manSpot !== undefined && manReceiver(cp.manSpot) !== undefined ? "trail" : "sit";
    }
    pursueAtOf.set(s.id, pursueFrom ? readFor : null);
    if (!pursueFrom || readFor >= liveEnd - 3 * step) {
      const ks0 = join(at0, dk.filter((q) => q.t <= liveEnd), [{ t: liveEnd, ...at(dk, liveEnd) }]);
      return { ks: pursueFrom && (finish === "sit" || finish === "block" || finish === "sink") ? sitJog(ks0, s.id, side) : ks0, readFor: readFor - rushDelay };
    }
    const cut = join(at0, dk.filter((q) => q.t < readFor), [{ t: readFor, ...at(dk, readFor) }]);
    const p = at(cut, readFor);
    const lane = side === "X" ? M.pursuit.corridorHalfYards : krCover.has(s.id) ? M.pursuit.corridorHalfYards + KR.corridorMarginYards : null;
    // Kickoff coverage reads the straight carry and keeps out of the band around it (krEnv).
    const cover = side === "O" && lane !== null;
    const ks = join(
      cut,
      eased(s.id, top, accel, {
        start: p,
        vel: velocity(cut, readFor, step),
        t0: readFor,
        t1: liveEnd,
        ball: cover ? krEnv.at : ballAt,
        topSpeed: top * kickPace(s.id),
        // The kick rush's pace scales his cruise only: his speed-up and slow-down rates stay his own (KS-C3, N2).
        accelMs: accel * kickPace(s.id),
        leadMs: pursuitLead(s.id),
        turnDegPerS: pursuitTurn(s.id),
        ring: side === "X" ? ring : 2,
        ringAt: flightR(side === "X" ? ring : 2),
        brakeYards: M.pursuit.brakeYards,
        ...(side === "O" && ownRating(s.id, SC.by.read) !== undefined ? { ringCap: true } : {}),
        // A defender caught in the carrier's lane gets out of it at his own top speed (Joseph, 2026-11-24, for rated
        // marks; for everyone since 2026-11-29, as the ring's push: a one-key push there was a pop, and a
        // stalker locked on him copied it).
        ...(lane !== null ? { corridor: { half: lane, ms: M.pursuit.corridorMs, ease: true } } : {}),
        ...(cover ? { aim: containAim(s.id, p, krEnv.at(readFor), lane), corridorExtra: krEnv.extra } : spreadOpt(s.id, side, readFor)),
        ...aheadOpt,
        keyMs: step,
        lateral: latOf(s.id),
      }),
    );
    return { ks, readFor: readFor - rushDelay };
  }

  /**
   * Kickoff coverage contains (KR9): it steers for a point beside the carrier on its own side,
   * containYards outside his corridor, and when the carrier's path over twice the corridor's look
   * ahead comes within that of him, steers away from it too. Steering, never a push, so he turns
   * off the lane in time instead of being shoved out of it.
   */
  function containAim(id: string, p: Pt, carrier: Pt, lane: number): (t: number, at: Pt) => Pt {
    const sgn = Math.abs(p.x - carrier.x) > 1e-6 ? Math.sign(p.x - carrier.x) : hashUnit(id, "contain") < 0.5 ? -1 : 1;
    const want = lane + KR.containYards;
    return (t, q) => {
      // The nearest point of the carry's band (krEnv: the straight carry, widened past upfieldYards).
      let best: Pt | null = null;
      let bd = Infinity;
      let bx = 0;
      for (let u = t; u <= Math.min(liveEnd, t + 2 * M.pursuit.corridorMs) + 1e-6; u += 4 * step) {
        const b = krEnv.at(u);
        const ex = krEnv.extra(b);
        const dd = dist(q, b) - ex;
        if (dd < bd) {
          bd = dd;
          best = b;
          bx = ex;
        }
      }
      const off = { x: sgn * (want + bx), y: 0 };
      if (best === null || bd >= want) return off;
      // Away from the nearest point of his path, harder the nearer it is (an aim, so the turn rate limits it).
      const dc = bd + bx;
      const away = dc < 1e-6 ? { x: sgn, y: 0 } : { x: (q.x - best.x) / dc, y: (q.y - best.y) / dc };
      const push = 3 * (want - bd);
      return { x: off.x + away.x * push, y: off.y + away.y * push };
    };
  }

  /** A kicking-team mark's ring: the corridor's half-width for kickoff coverage (KR9), else the offense's 1.5 yd. */
  function krCoverR(id: string): number {
    return krCover.has(id) ? Math.max(1.5, M.pursuit.corridorHalfYards) : 1.5;
  }

  /**
   * The kickoff return pass (KR2 to KR5, KR9), designed, display only. During the hang each blocker
   * sets up toward his lane in the wall (from the set and the landing spot only, so nothing before
   * the catch knows the result, KR7). From the catch he meets a coverage man where that man stays out
   * of the carrier's corridor, the pair holds contact and drifts together (nobody drawn winning); a
   * blocker with nobody to block leads the carrier. Pairs are picked greedily, earliest contact first;
   * the engine's tackler is never blocked. Built on the screen clock, before build() draws anyone.
   */
  function planKickReturn(): KrPlan | null {
    if (krReturner === null || live <= 0) return null;
    // The blocks don't depend on the cut (krEnv): the plan-only pass's are used again when the
    // time scale is the same (a fumble's recovery can change it, and then they are planned again).
    const cached = krOpt?.blocks;
    if (cached !== undefined && cached.k === k && Math.abs(cached.liveEnd - liveEnd) < 1e-6) return leadersOn(cached);
    // Uniform scaling (decision 11): speeds are top / k, so ramps run k times as long, and a long
    // return drawn faster keeps the shape it has at 1x.
    const accK = (id: string): number => accOf(id) * k;
    const decK = M.decelMs * k;
    const tCatch = read;
    const land = at(ball, tCatch);
    const at0Of = (id: string): Key[] => join([{ t: 0, ...(startOf.get(id) as Pt) }], [{ t: snapAt, ...(startOf.get(id) as Pt) }]);
    // The whole return unit but the returner sets up from the lineup alone (KR7: a fouler or a
    // recoverer named by the result can't move anyone's lane, or stand still, before the catch).
    const crew = defSlots.filter((x) => x.id !== krReturner).map((x) => x.id);
    const sorted = [...crew].sort((a, b) => (startOf.get(a) as Pt).x - (startOf.get(b) as Pt).x || (a < b ? -1 : 1));
    const n = sorted.length;
    // After the catch only the unnamed, unflagged ones block (KR2 to KR5's blockers).
    const blockers = sorted.filter((id) => !named.has(id) && !(parts.foulers ?? []).includes(id));
    const lo = M.sidelineMarginYards;
    const hi = FIELD_WIDTH - M.sidelineMarginYards;
    const keys = new Map<string, { ks: Key[]; readFor: number }>();
    // The straight carry's path, sampled, for the corridor check (KR9), against its band (krEnv).
    const lanePts = (t: number): Pt[] => {
      const out: Pt[] = [];
      const t1 = Math.min(liveEnd, t + M.pursuit.corridorMs);
      for (let u = t; u < t1 + 1e-6; u += 4 * step) out.push(krEnv.at(Math.min(u, t1)));
      out.push(krEnv.at(t1));
      return out;
    };
    const toPath = (p: Pt, pts: readonly Pt[]): number => {
      let best = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1] as Pt;
        const b = pts[i] as Pt;
        const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const f = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
        best = Math.min(best, Math.hypot(p.x - (a.x + (b.x - a.x) * f), p.y - (a.y + (b.y - a.y) * f)) - Math.max(krEnv.extra(a), krEnv.extra(b)));
      }
      return pts.length === 1 ? dist(p, pts[0] as Pt) - krEnv.extra(pts[0] as Pt) : best;
    };
    const laneCache = new Map<number, Pt[]>();
    const laneAt = (t: number): Pt[] => {
      const key = Math.round(t / (2 * step));
      let v = laneCache.get(key);
      if (v === undefined) {
        v = lanePts(key * 2 * step);
        laneCache.set(key, v);
      }
      return v;
    };
    // Each blocker's setup: toward his lane in a staggered wall in front of the landing spot.
    const setup = new Map<string, { B1: Pt; t1: number; upfield: boolean; keys: Key[] }>();
    sorted.forEach((id, i) => {
      const set = startOf.get(id) as Pt;
      const start = snapAt + startAfter(id);
      const top = topOf(id) / k;
      const acc = accK(id);
      const t1 = Math.max(start + 4 * step, tCatch + reactOf(id));
      const laneX = n <= 1 ? land.x : Math.max(lo, Math.min(hi, land.x - KR.wallWidthYards / 2 + (KR.wallWidthYards * i) / (n - 1)));
      const deepest = land.y - ring - 1;
      // Men set deeper than the wall (the returner's partner) come up to it.
      let W: Pt = { x: laneX, y: Math.min(deepest, land.y - KR.wallDepthYards - (i % 2) * KR.wallRowYards) };
      // Everyone moves in the hang, at least setupYards.
      if (dist(set, W) < KR.setupYards) W = { x: W.x, y: Math.min(deepest, set.y + KR.setupYards) };
      // A man set more than wallDepthYards short of the landing spot drops at least setupYards toward it (KR2).
      const gain = land.y - set.y > KR.wallDepthYards ? Math.min(deepest - set.y, KR.setupYards + 0.5) : 0;
      if (gain > 0 && W.y < set.y + gain) W = { x: W.x, y: set.y + gain };
      const L = dist(set, W);
      const Lmax = ((KR.setupPace * top) / 1000) * Math.max(0, t1 - start - 0.5 * (acc + decK));
      let B1: Pt = W;
      if (L > Lmax) {
        // Out of reach in the hang: the depth he must gain first, then as far toward his lane as he gets.
        const fy = W.y - set.y;
        const dy = Math.sign(fy) * Math.min(Lmax, Math.max(Math.min(Math.abs(fy), gain), (Math.abs(fy) * Lmax) / L));
        const dx = Math.sqrt(Math.max(0, Lmax * Lmax - dy * dy));
        B1 = { x: set.x + Math.sign(W.x - set.x) * Math.min(Math.abs(W.x - set.x), dx), y: set.y + dy };
      }
      // A man coming up to the wall is still moving upfield at the catch; one dropping back to it stops there.
      const upfield = B1.y < set.y - 1e-6;
      setup.set(id, { B1, t1, upfield, keys: join(at0Of(id), drive([set, B1], start, t1, { accelMs: acc, decelMs: decK, restStart: true, restEnd: !upfield, keyMs: step })) });
    });
    const velAt = (id: string): Pt => {
      const su = setup.get(id) as { t1: number; upfield: boolean; keys: Key[] };
      return su.upfield ? velocity(su.keys, su.t1, step) : { x: 0, y: 0 };
    };
    // Coverage as it would be drawn unblocked.
    const free = new Map<string, Key[]>();
    for (const id of krCover) {
      const sl = slotOf.get(id) as OnFieldSlot & { index: number };
      free.set(id, unnamedTrack(sl, "O", startOf.get(id) as Pt, at0Of(id), snapAt + startAfter(id), topOf(id) / k, accOf(id)).ks);
    }
    // The engine's tackler as build() draws him (his template to the read, then to the ball): never
    // blocked, nobody engaged with him (KR5). The ball's last spot follows the cut, so he is traced
    // to the dead spot either way he cuts, and blocks keep off both.
    const finals: Pt[] = krCut === null ? [finalBall] : ([-1, 1] as const).map((sd) => ({ x: Math.max(M.sidelineMarginYards, Math.min(FIELD_WIDTH - M.sidelineMarginYards, land.x + sd * KR.cutYards)), y: finalBall.y }));
    const tacklerAts = ((): ((t: number) => Pt)[] => {
      if (tackler === null) return [];
      const fk = factKeys.get(tackler);
      return finals.map((fin) => {
        if (fk !== undefined && fk.length > 0) {
          // As build() draws a tackler with legs of his own (the kicker): his legs, then on to the ball.
          const last = fk[fk.length - 1] as Key;
          const cut = Math.min(last.t, liveEnd - M.convergeMs);
          const head = join(fk.filter((q) => q.t < cut), [{ t: cut, ...at(fk, cut) }]);
          const tk = join(head, tacklerRun(head[head.length - 1] as Key, liveEnd, speedAt(fk, cut), fin));
          return cursorAt(tk);
        }
        const sl = slotOf.get(tackler) as OnFieldSlot & { side: "O" | "X" };
        const st = snapAt + startAfter(tackler);
        const dk = sl.side === "O" ? trackOf(tackler, snapAt, k, liveEnd).keys : defenseTrack(sl, startOf.get(tackler) as Pt, st, liveEnd);
        const cut = Math.min(Math.max(read, st + step), liveEnd - step);
        const drop = join(dk.filter((q) => q.t < cut), [{ t: cut, ...at(dk, cut) }]);
        const tk = join(drop, tacklerRun(drop[drop.length - 1] as Key, liveEnd, speedAt(dk, cut), fin));
        return cursorAt(tk);
      });
    })();
    const offTackler = KR.engageYards + 0.8;
    // Candidate blocks: for each blocker and coverage man, the earliest contact that works.
    const tol = KR.behindToleranceYards;
    const cands: { b: string; c: string; tk: number; tb: number; p0: Pt; v: number; S: Pt; u: Pt }[] = [];
    // The pair drifts together at blockDriftYps, eased in over blockEaseMs, away from the blocker's
    // side (he drives his man back), to the whistle: always moving, nobody drawn winning (KR5, N5).
    const drift = (S: Pt, u: Pt, tk: number) => {
      const v = KR.blockDriftYps / 1000 / k;
      const E = Math.max(1, KR.blockEaseMs);
      return (t: number): Pt => {
        const tau = Math.max(0, t - tk);
        const f = tau < E ? (v * tau * tau) / (2 * E) : v * (tau - E / 2);
        return { x: clampX(S.x - u.x * f), y: S.y - u.y * f };
      };
    };
    // Each coverage man's stop, for a contact at each key (the same whoever blocks him).
    const stops = new Map<string, Map<number, { p0: Pt; vel: Pt; S: Pt }>>();
    const stopAt = (c: string, tk: number): { p0: Pt; vel: Pt; S: Pt } => {
      let m = stops.get(c);
      if (m === undefined) stops.set(c, (m = new Map()));
      const key = Math.round(tk * 8);
      let v = m.get(key);
      if (v === undefined) {
        const C = free.get(c) as Key[];
        const tb = tk - decK;
        const p0 = at(C, tb);
        const vel = velocity(C, tb, step);
        v = { p0, vel, S: { x: clampX(p0.x + (vel.x * decK) / 2), y: p0.y + (vel.y * decK) / 2 } };
        m.set(key, v);
      }
      return v;
    };
    for (const b of blockers) {
      const { B1, t1 } = setup.get(b) as { B1: Pt; t1: number };
      const vb = (KR.blockPace * topOf(b)) / k / 1000;
      const ab = accK(b);
      for (const c of krCover) {
        for (let tk = t1 + 4 * step; tk <= liveEnd - KR.minBlockMs + 1e-6; tk += step) {
          const tb = tk - decK;
          if (tb < tCatch) continue;
          const { p0, vel, S } = stopAt(c, tk);
          const dd = dist(B1, S);
          const u = dd < 1e-9 ? { x: 0, y: -1 } : { x: (B1.x - S.x) / dd, y: (B1.y - S.y) / dd };
          const P = { x: S.x + u.x * KR.contactYards, y: S.y + u.y * KR.contactYards };
          if (dist(B1, P) > vb * Math.max(0, tk - t1 - 0.5 * (ab + decK))) continue;
          const eb = krEnv.at(tk);
          if (dist(P, eb) - krEnv.extra(eb) < ring + 0.3) continue;
          // Never behind the carrier on his way to the block (KR4).
          let ahead = true;
          for (let t = t1; t <= tk + 1e-6 && ahead; t += 4 * step) {
            const f = (t - t1) / Math.max(1e-6, tk - t1);
            if (B1.y + (P.y - B1.y) * f - krEnv.at(t).y > tol - 0.25) ahead = false;
          }
          if (!ahead) continue;
          // Never near the tackler, on the way or in the block.
          if (tacklerAts.length > 0) {
            const H0 = drift(S, u, tk);
            let near = false;
            for (let t = t1; t <= liveEnd + 1e-6 && !near; t += 2 * step) {
              const f = Math.min(1, (t - t1) / Math.max(1e-6, tk - t1));
              const h = H0(t);
              const q = t < tk ? { x: B1.x + (P.x - B1.x) * f, y: B1.y + (P.y - B1.y) * f } : { x: h.x + u.x * KR.contactYards, y: h.y + u.y * KR.contactYards };
              if (tacklerAts.some((ta) => dist(q, ta(t)) < offTackler)) near = true;
            }
            if (near) continue;
          }
          // The coverage man stays outside the carrier's corridor from his stop to the whistle (KR9).
          const H = drift(S, u, tk);
          const need = M.pursuit.corridorHalfYards + KR.corridorMarginYards;
          let clear = true;
          for (let t = tb; t <= liveEnd + 1e-6 && clear; t += 2 * step) {
            const f = Math.min(1, Math.max(0, (t - tb) / decK));
            const q = t < tk ? { x: p0.x + (S.x - p0.x) * f, y: p0.y + (S.y - p0.y) * f } : H(t);
            if (toPath(q, laneAt(t)) < need) clear = false;
          }
          if (!clear) continue;
          cands.push({ b, c, tk, tb, p0, v: Math.hypot(vel.x, vel.y), S, u });
          break;
        }
      }
    }
    // Earliest contact first.
    cands.sort((x, y) => x.tk - y.tk || (x.b < y.b ? -1 : x.b > y.b ? 1 : x.c < y.c ? -1 : 1));
    const usedB = new Set<string>();
    const usedC = new Set<string>();
    const pairs: KrPair[] = [];
    for (const cd of cands) {
      if (usedB.has(cd.b) || usedC.has(cd.c)) continue;
      usedB.add(cd.b);
      usedC.add(cd.c);
      const { B1, t1, keys: pre } = setup.get(cd.b) as { B1: Pt; t1: number; keys: Key[] };
      const H = drift(cd.S, cd.u, cd.tk);
      const hold = grid(cd.tk, liveEnd, step).map((t) => ({ t, ...H(t) }));
      const C = free.get(cd.c) as Key[];
      const brake = drive([cd.p0, cd.S], cd.tb, cd.tk, { accelMs: accK(cd.c), decelMs: decK, restStart: false, restEnd: true, keyMs: step, v0: cd.v });
      keys.set(cd.c, { ks: join(C.filter((q) => q.t < cd.tb - 1e-9), [{ t: cd.tb, ...cd.p0 }], brake, hold), readFor: read });
      const P = { x: cd.S.x + cd.u.x * KR.contactYards, y: cd.S.y + cd.u.y * KR.contactYards };
      const v1 = velAt(cd.b);
      const sp = Math.hypot(v1.x, v1.y);
      const run = drive([B1, P], t1, cd.tk, { accelMs: accK(cd.b), decelMs: decK, restStart: sp < 1e-6, restEnd: true, keyMs: step, ...(sp < 1e-6 ? {} : { v0: sp }) });
      const with_ = hold.map((q) => ({ t: q.t, x: clampX(q.x + cd.u.x * KR.contactYards), y: q.y + cd.u.y * KR.contactYards }));
      keys.set(cd.b, { ks: join(pre, run, with_), readFor: t1 });
      pairs.push({ blocker: cd.b, coverage: cd.c, from: cd.tk, axis: { x: -cd.u.x, y: -cd.u.y } });
    }
    // Unblocked coverage is drawn from the same free track (build() would make it again).
    for (const c of krCover) if (!keys.has(c)) keys.set(c, { ks: free.get(c) as Key[], readFor: Math.max(snapAt + startAfter(c) + 4 * step, read) });
    const blocks: KrBlocks = { k, liveEnd, keys, pairs, blockers, sorted, usedB, setup, tacklerAts, offTackler };
    krBlocksOut = blocks;
    return leadersOn(blocks);
  }

  /**
   * The leaders on top of the planned blocks: every return-unit mark not blocking, not the returner
   * and not a recoverer. They run with the carrier as he is drawn (his cut included), so they are
   * the only part of the plan built again for each cut.
   */
  function leadersOn(B: KrBlocks): KrPlan {
    const { pairs, blockers, sorted, usedB, setup, tacklerAts, offTackler } = B;
    const keys = new Map(B.keys);
    const accK = (id: string): number => accOf(id) * k;
    const velAt = (id: string): Pt => {
      const su = setup.get(id) as { t1: number; upfield: boolean; keys: Key[] };
      return su.upfield ? velocity(su.keys, su.t1, step) : { x: 0, y: 0 };
    };
    // A blocker with nobody to block leads the carrier: leadYards in front of him, keeping toward his
    // lane, and wide of the tackler and of every coverage man (a contact would read as a block, KR5).
    // So does a named man or a fouler of the return unit; a recoverer goes for the ball (converge).
    const others: { readonly at: (t: number) => Pt; readonly R: number }[] = [];
    // The tackler gets more room than the coverage: the run that chases the moved path lags it a little.
    for (const ta of tacklerAts) others.push({ at: ta, R: offTackler + 1.2 });
    for (const c of krCover) {
      const ck = (keys.get(c) as { ks: Key[] }).ks;
      others.push({ at: cursorAt(ck), R: KR.engageYards + 0.6 });
    }
    for (const b of sorted) {
      if (usedB.has(b) || plan.converge.has(b) || plan.legs.has(b)) continue;
      const { B1, t1, keys: pre } = setup.get(b) as { B1: Pt; t1: number; keys: Key[] };
      // He keeps the gap he had at the catch, from leadYards to twice it (a man far upfield waits for
      // the carrier rather than running into the coverage), so he runs with the carrier.
      const gap = Math.min(2 * KR.leadYards, Math.max(KR.leadYards, ballAt(t1).y - B1.y));
      const target = (t: number): Pt => {
        const q = ballAt(t);
        return { x: B1.x + (q.x - B1.x) * 0.5, y: Math.min(B1.y, q.y - gap) };
      };
      // He runs for his point at leadPace and goes wide of the tackler and the coverage, inside his
      // own top speed (N1): a first run at leadPace finds where he would come near them, a smooth
      // offset (roomOffset) moves that path off them, and a second run chases the moved path at no
      // more than his top speed. His speed comes only from follow, never from moving keys.
      // Up to three times: the offset from the run as drawn, then a run that chases the moved path.
      let lead = follow({ start: B1, vel: velAt(b), t0: t1, t1: liveEnd, target, top: (KR.leadPace * topOf(b)) / k, accelMs: accK(b), brakeYards: M.pursuit.brakeYards, keyMs: step });
      for (let it = 0; it < 3; it++) {
        const off = roomOffset(lead, others, 600 * k);
        if (off === null) break;
        const pathAt = cursorAt(lead);
        const moved = (t: number): Pt => {
          const p = pathAt(t);
          const o = off(t);
          return { x: clampX(p.x + o.x), y: p.y + o.y };
        };
        lead = follow({ start: B1, vel: velAt(b), t0: t1, t1: liveEnd, target: moved, top: topOf(b) / k, accelMs: accK(b), brakeYards: M.pursuit.brakeYards, keyMs: step });
      }
      keys.set(b, { ks: join(pre, lead), readFor: t1 });
    }
    return { keys, pairs, blockers, coverage: [...krCover], setup: new Map([...setup].map(([id, v]) => [id, v.keys])) };
  }
  /**
   * Where a leader's run would come within a mark's R, the offset that moves him off it: a moving
   * average (a triangle over W ms either side) of the push, a few times over so it covers the
   * closest pass. Continuous, so the point he runs for drifts off the tackler and the coverage
   * smoothly. Null when he never comes near anyone.
   */
  function roomOffset(ks: readonly Key[], avoid: readonly { readonly at: (t: number) => Pt; readonly R: number }[], W: number): ((t: number) => Pt) | null {
    if (avoid.length === 0 || ks.length === 0) return null;
    const n = ks.length;
    const ox = new Array<number>(n).fill(0);
    const oy = new Array<number>(n).fill(0);
    const half = Math.max(1, Math.round(W / step));
    let touched = false;
    // Where each mark is at each of his keys: the same every pass, so read once (speed, round 12).
    const tps: Pt[][] = avoid.map((o) => ks.map((q) => o.at(q.t)));
    for (let it = 0; it < 8; it++) {
      const nx = new Array<number>(n).fill(0);
      const ny = new Array<number>(n).fill(0);
      let any = false;
      for (let i = 0; i < n; i++) {
        const q = ks[i] as Key;
        const p = { x: q.x + (ox[i] as number), y: q.y + (oy[i] as number) };
        for (let oi = 0; oi < avoid.length; oi++) {
          const o = avoid[oi] as (typeof avoid)[number];
          const tp = (tps[oi] as Pt[])[i] as Pt;
          const dd = dist(p, tp);
          if (dd >= o.R) continue;
          any = true;
          const u = dd < 1e-9 ? { x: p.x <= tp.x ? -1 : 1, y: 0 } : { x: (p.x - tp.x) / dd, y: (p.y - tp.y) / dd };
          nx[i] = (nx[i] as number) + u.x * (o.R - dd) * 1.5;
          ny[i] = (ny[i] as number) + u.y * (o.R - dd) * 1.5;
        }
      }
      if (!any) break;
      touched = true;
      for (let i = 0; i < n; i++) {
        let sx = 0;
        let sy = 0;
        let sw = 0;
        for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
          const w = 1 - Math.abs(j - i) / (half + 1);
          sx += (nx[j] as number) * w;
          sy += (ny[j] as number) * w;
          sw += w;
        }
        ox[i] = (ox[i] as number) + (sx / sw) * 2;
        oy[i] = (oy[i] as number) + (sy / sw) * 2;
      }
    }
    if (!touched) return null;
    const offKeys: Key[] = ks.map((q, i) => ({ t: q.t, x: ox[i] as number, y: oy[i] as number }));
    return cursorAt(offKeys);
  }

  /**
   * F1, pile-up and single file (docs/specs/m2-motion-playtest-fixes.md; pursuit.fan, giveUp and escort, designed).
   * On scrimmage plays (not a kick: a kickoff, an onside kick, a punt, a field goal's or extra point's rush; not a kneel or
   * a spike), after the read, an unnamed mark's open-field pursuit, a released lineman's jog and a fact mark's idle
   * after his legs: a pursuer steers for his own lane off the carrier's track (the fan), a man of the carrier's own
   * team keeps beside it and out of his wake (the escort), and one who can't close eases to a jog (the give-up).
   * Never the engine's tackler. Each reads only the ball and his own keys, never another mark's, so one man's
   * rating or a tackle probe moves nobody else (PR-C3), and nothing before the read changes (SR11, R-C2).
   */
  /** Who holds the ball when (holdsOf), with his side. */
  const holdSpans: { readonly a: number; readonly b: number; readonly side: "O" | "X"; readonly id: string }[] = [];
  for (const [id, l] of holdsOf) for (const [a, b] of l) holdSpans.push({ a, b, side: slotOf.get(id)?.side ?? "O", id });
  const holdAt = (t: number): { readonly a: number; readonly side: "O" | "X"; readonly id: string } | null => holdSpans.find((h) => t >= h.a - 1e-9 && t <= h.b + 1e-9) ?? null;
  /** The fan: every mark of a side ranked by his id hash, a pair to a lane, the lanes even from minYards to maxYards, sides alternating by rank. */
  const fanOf = new Map<string, number>();
  for (const sideSlots of [offSlots, defSlots]) {
    const ranked = sideSlots.map((x) => ({ id: x.id, u: hashUnit(x.id, "pursuit:fan") })).sort((a, b) => a.u - b.u || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const lanes = Math.max(1, Math.ceil(ranked.length / 2));
    const F = M.pursuit.fan;
    ranked.forEach((r, i) => fanOf.set(r.id, (i % 2 === 0 ? 1 : -1) * (F.minYards + (lanes === 1 ? 0 : ((F.maxYards - F.minYards) * Math.floor(i / 2)) / (lanes - 1)))));
  }
  const f1Spread = (id: string, side: "O" | "X"): PursueSpread | undefined => {
    if (!f1On || id === tackler) return undefined;
    const P = M.pursuit;
    const fan = fanOf.get(id) ?? 0;
    return {
      // Nothing before the read: there he runs as he always did.
      role: (t) => {
        if (t <= read + 1e-9) return 0;
        const h = holdAt(t);
        return h === null || h.id === id ? 0 : h.side === side ? 1 : -1;
      },
      fan,
      widenYards: P.fan.widenYards,
      // The escort: sideYards out at least, farther by his lane's width, and ahead of or behind the carrier's lead point by his lane.
      escortYards: P.escort.sideYards + Math.abs(fan) - P.fan.minYards,
      escortAlong: fan,
      sign: hashUnit(id, "pursuit:escort") < 0.5 ? -1 : 1,
      giveUp: { gapYards: P.giveUp.gapYards, afterMs: P.giveUp.afterMs, easeMs: P.giveUp.easeMs, jog: (P.giveUp.jogShare * topOf(id)) / k },
      // The escort keeps the carrier's track behind him clear (never in his wake): apartYards off on his raw keys,
      // with his idle sway's room to spare, so the drawn mark keeps it.
      wake: { yards: P.apartYards + NAT.idle.swayYards, from: (t) => holdAt(t)?.a ?? null },
    };
  };
  /** Ruling 5: when each defender's open-field pursuit (a pursue() with the F1 spread) begins, for the separation below. */
  const sepFrom = new Map<string, number>();
  /** A turnover: the offense pursues the new carrier, so its open-field pursuers take the separation too (lead's calls, 2026-12-12). */
  const turned = "turnover" in play && play.turnover !== undefined;
  const spreadOpt = (id: string, side: "O" | "X", from?: number): { spread?: PursueSpread } => {
    const sp = f1Spread(id, side);
    if (sp !== undefined && (side === "X" || turned) && from !== undefined) sepFrom.set(id, Math.min(sepFrom.get(id) ?? Infinity, from));
    return sp === undefined ? {} : { spread: sp };
  };

  /**
   * Ruling 5 (Joseph, 2026-12-12, "Allow sidestepping"; pursuit.separation, designed): after the read a defender
   * in open-field pursuit (an unnamed one whose pursue() took the F1 spread, while someone holds the ball) sidesteps
   * off his teammates, so the chase doesn't stack up. Where a teammate is (or is stepping) within
   * pursuit.apartYards plus the idle sway's room, he moves off his own track along the line across the carrier's
   * track (read from the ball alone), away from that track, by the least amount that clears them and never more
   * than separation.capYards: a teammate's rating moves him by at most that much, and nobody else moves. All of
   * them at once, key by key, the man farthest off the track first, read forward only; eased at
   * natural.lateralAccel and at most paceShare x his top, never further inside the ring or the carrier's corridor
   * or off the field, and held from just before the whistle through the settle (stepped back onto his own track
   * by then where that track ends in the pile, or where TM6b eases him at the old whistle). Never before the read, on the
   * engine's tackler, a named mark, the men a tackle probe draws (so a probe draws them as the full drawing does),
   * an offensive mark, or where F1 is off (kickoffs, onside kicks, field goal and extra point rushes, kneels, spikes).
   */
  function separate(marks: TLMark[], sideOf0: "O" | "X"): void {
    const SP = M.pursuit.separation;
    if (!f1On || SP.capYards <= 0) return;
    const A = M.pursuit.apartYards + NAT.idle.swayYards;
    // The men a tackle probe draws (as `only` below): they keep their keys, so a probe draws them as the full drawing does.
    const core = new Set<string>([...(tackler === null ? [] : [tackler, ...(pairPre.has(tackler) ? [pairPre.get(tackler) as string] : [])]), ...holdsOf.keys()]);
    for (const id of [...core]) {
      const sl = slotOf.get(id);
      const st = sl?.side === "O" && routeFor(sl)?.finish === "stalk" ? stalkTarget(id) : undefined;
      if (st !== undefined) core.add(st.id);
    }
    // The line across the carrier's track at each key from the read: his heading over the last 100 ms, turned at
    // most pursuit.turnDegPerS, kept while the ball stands still. Causal: a key reads the ball up to its own time.
    const t0 = Math.ceil(read / step - 1e-9) * step;
    const across: Pt[] = [];
    {
      let dir: Pt | null = null;
      const turn = (M.pursuit.turnDegPerS * Math.PI) / 180 / (1000 / step);
      for (let t = t0; t <= liveEnd + step; t += step) {
        const b1 = ballAt(t);
        const b0 = ballAt(t - 4 * step);
        const d = Math.hypot(b1.x - b0.x, b1.y - b0.y);
        if (d > 0.05) {
          const want = { x: (b1.x - b0.x) / d, y: (b1.y - b0.y) / d };
          if (dir === null) dir = want;
          else {
            const ang = Math.atan2(dir.x * want.y - dir.y * want.x, dir.x * want.x + dir.y * want.y);
            const th = Math.max(-turn, Math.min(turn, ang));
            dir = { x: dir.x * Math.cos(th) - dir.y * Math.sin(th), y: dir.x * Math.sin(th) + dir.y * Math.cos(th) };
          }
        }
        const u = dir ?? { x: 0, y: 1 };
        across.push({ x: -u.y, y: u.x });
      }
    }
    const acrossAt = (t: number): Pt => across[Math.max(0, Math.min(across.length - 1, Math.round((t - t0) / step)))] as Pt;
    const ringR = flightR(ring);
    const look = (t: number, u: number): Pt => (ahead === undefined ? ballAt(u) : ahead(t, u));
    const laneDist = (p: Pt, lane: readonly Pt[]): number => {
      let best = Infinity;
      for (let i = 1; i < lane.length; i++) {
        const a = lane[i - 1] as Pt;
        const b = lane[i] as Pt;
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const L2 = vx * vx + vy * vy;
        const f = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2));
        best = Math.min(best, Math.hypot(p.x - a.x - f * vx, p.y - a.y - f * vy));
      }
      return best;
    };
    const N = 20;
    // Held SEP_MARGIN inside capYards: natural motion is drawn over the sidestep (the wobble's time warp reads his
    // speed), so on screen it can differ by a few thousandths of a yard more than on his raw keys (ruling 5, PR-C3).
    const cap = SP.capYards * (1 - SEP_MARGIN);
    // A sidestep's own speed-up: natural.lateralAccel, as a turn's.
    const acc = NAT.lateralAccel / (k * k);
    interface Side {
      readonly i: number;
      readonly a: number;
      readonly top: number;
      readonly rate: number;
      readonly holdFrom: number;
      /** TM6b eased him at the old whistle: from holdFrom he steps back onto his own track instead of holding. */
      readonly back: boolean;
      /** The line across the carrier's track where his hold began: a held sidestep keeps its direction. */
      nHold: Pt | null;
      readonly fanSide: -1 | 1;
      readonly raw: (t: number) => Pt;
      sgn: -1 | 1;
      mm: number;
      /** Where his sidestep is heading (yards): his teammates keep off that, so only one of two men steps. */
      tgt: number;
      v: number;
      prevRaw: Pt | null;
      prevDrawn: Pt | null;
      readonly off: Pt[];
    }
    const xs = marks.map((m, i) => ({ m, i })).filter((e) => e.m.side === sideOf0);
    const sides: Side[] = [];
    for (const { m, i } of xs) {
      const id = m.playerId;
      const from = sepFrom.get(id);
      if (from === undefined || named.has(id) || id === tackler || core.has(id) || (pursueAtOf.get(id) ?? null) === null) continue;
      const a = Math.max(read, from);
      if (a >= liveEnd - step) continue;
      const top = topOf(id) / k;
      const rate = SP.paceShare * top;
      const fanSide = (fanOf.get(id) ?? 1) < 0 ? -1 : 1;
      // From here to the whistle he keeps the sidestep he has, slowing its change to a stop by then, in the
      // direction it had (TM-C23: no drift that cancels his own run). A pursuer TM6b eases at the old whistle steps
      // back onto his own track by then instead, so his jog to the ball is his own (TM6b.4), and so does a man whose
      // own track ends in the pile at the whistle (inside the pile radius of the ball): the pile at the tackle is
      // exempt from the separation, and he joins it as he would have. On a play TM6b may extend, never at or before
      // F, so those keys are the extension-off build's (TM-C20).
      const eased = easedIds.has(id) && windAt !== null;
      const endRaw = cursorAt(m.keys)(liveEnd);
      const endBall = ballAt(liveEnd);
      const back = eased || Math.hypot(endRaw.x - endBall.x, endRaw.y - endBall.y) <= pileYards;
      const until = eased ? Math.min(liveEnd, windAt as number) : liveEnd;
      const holdFrom = Math.max(until - ((back ? cap / rate : 0) + rate / acc) * 1000 - step, tackler !== null ? changeFrom : -Infinity);
      sides.push({ i, a, top, rate, holdFrom, back, nHold: null, fanSide, raw: cursorAt(m.keys), sgn: fanSide, mm: 0, tgt: 0, v: 0, prevRaw: null, prevDrawn: null, off: [] });
    }
    if (sides.length === 0) return;
    const rawOf = new Map(xs.map((e) => [e.i, cursorAt(e.m.keys)] as const));
    const sideOf = new Map(sides.map((x) => [x.i, x] as const));
    const g0 = Math.ceil(Math.min(...sides.map((x) => x.a)) / step - 1e-9) * step;
    const dt = step / 1000;
    // Everyone at once, key by key: the man farthest off the carrier's track steps first, so the outer man of a
    // file steps out and the inner one keeps his track.
    for (let t = g0; t <= liveEnd + 1e-9; t += step) {
      const n = acrossAt(t);
      const b = ballAt(t);
      const pos = new Map<number, Pt>();
      for (const e of xs) {
        const p = (rawOf.get(e.i) as (t: number) => Pt)(t);
        const x = sideOf.get(e.i);
        const nx = x?.nHold ?? n;
        pos.set(e.i, x === undefined || x.tgt === 0 ? p : { x: p.x + x.sgn * x.tgt * nx.x, y: p.y + x.sgn * x.tgt * nx.y });
      }
      const live = sides.filter((x) => t > x.a + 1e-9);
      const outward = (x: Side): number => {
        const p = x.raw(t);
        return Math.abs((p.x - b.x) * n.x + (p.y - b.y) * n.y);
      };
      const order = live.map((x) => ({ x, o: outward(x) })).sort((u, w) => w.o - u.o || u.x.i - w.x.i);
      const h = holdAt(t);
      const dRawOf = new Map<number, number>();
      let lane: Pt[] | null = null;
      for (const { x: sd } of order) {
        const q = sd.raw(t);
        if (sd.prevRaw === null || sd.prevDrawn === null) {
          sd.prevRaw = q;
          sd.prevDrawn = q;
          sd.off.push({ x: 0, y: 0 });
          continue;
        }
        if (sd.mm === 0) {
          // His sidestep's side: away from the carrier's track (off the ring), from his own keys where it begins.
          const c0 = (q.x - b.x) * n.x + (q.y - b.y) * n.y;
          sd.sgn = c0 > 1e-6 ? 1 : c0 < -1e-6 ? -1 : sd.fanSide;
        }
        const sg = sd.sgn;
        if (t >= sd.holdFrom && sd.nHold === null) sd.nHold = n;
        const nn = sd.nHold ?? n;
        const placed = (x: number): Pt => ({ x: q.x + sg * x * nn.x, y: q.y + sg * x * nn.y });
        const dRaw = dRawOf.get(sd.i) ?? Math.hypot(q.x - b.x, q.y - b.y);
        const R = Math.min(ringR(t), dRaw);
        if (lane === null) {
          lane = [b];
          for (let j = 1; j <= 5; j++) lane.push(look(t, Math.min(liveEnd, t + (j * M.pursuit.corridorMs) / 5)));
        }
        const ln = lane;
        const C = Math.min(M.pursuit.corridorHalfYards, laneDist(q, ln));
        const valid = (x: number): boolean => {
          if (x <= 0) return true;
          const c = placed(x);
          if (Math.hypot(c.x - b.x, c.y - b.y) < R - 1e-9) return false;
          if (laneDist(c, ln) < C - 1e-9) return false;
          return !((c.x < bounds.margin && c.x < q.x) || (c.x > FIELD_WIDTH - bounds.margin && c.x > q.x));
        };
        let target = t >= sd.holdFrom && !sd.back ? sd.mm : 0;
        // While someone else holds the ball (on offense, after a turnover: a defender), or on defense while it lies
        // loose on the ground (a fumble: they chase it as a carrier).
        const chase = h === null ? sideOf0 === "X" && !inFlight(t) : sideOf0 === "X" ? h.id !== (marks[sd.i] as TLMark).playerId : slotOf.get(h.id)?.side === "X";
        if (t < sd.holdFrom && chase) {
          const others: Pt[] = [];
          for (const [j, p] of pos) if (j !== sd.i) others.push(p);
          const room = (c: Pt): number => others.reduce((r, o) => Math.min(r, Math.hypot(c.x - o.x, c.y - o.y)), Infinity);
          let best = room(q);
          if (best < A) {
            for (let j = 1; j <= N; j++) {
              const x = (cap * j) / N;
              if (!valid(x)) continue;
              const r = room(placed(x));
              if (r >= A) {
                target = x;
                break;
              }
              if (r > best + 1e-9) {
                best = r;
                target = x;
              }
            }
          }
        }
        // Eased toward the target: at most paceShare x his top, speeding up and slowing at natural.lateralAccel.
        const vT = Math.max(-sd.rate, Math.min(sd.rate, (target - sd.mm) / 0.1));
        sd.v = sd.v < vT ? Math.min(vT, sd.v + acc * dt) : Math.max(vT, sd.v - acc * dt);
        let next = Math.max(0, Math.min(cap, sd.mm + sd.v * dt));
        // Never faster than his top (or his own step, if that is faster), never further inside the ring or the lane.
        const pr = sd.prevRaw;
        const pd = sd.prevDrawn;
        const stepRaw = Math.hypot(q.x - pr.x, q.y - pr.y);
        const lim = Math.max(stepRaw, sd.top * dt) + 1e-9;
        // Nor slower than his jog (giveUp.jogShare x his top) where his own step is at least that (PF-C15).
        const low = Math.min(stepRaw, M.pursuit.giveUp.jogShare * sd.top * dt) - 1e-9;
        const fits = (x: number): boolean => {
          const c = placed(x);
          const dd = Math.hypot(c.x - pd.x, c.y - pd.y);
          return dd <= lim && dd >= low && valid(x);
        };
        if (!fits(next)) {
          let lo = 0;
          let hi = 1;
          for (let it = 0; it < 12; it++) {
            const f = (lo + hi) / 2;
            if (fits(sd.mm + (next - sd.mm) * f)) lo = f;
            else hi = f;
          }
          next = sd.mm + (next - sd.mm) * lo;
          if (!valid(next)) {
            // The ring or the lane came to him: back toward his own track, to the nearest place they allow, as
            // fast as his limit lets him (never a jump; the ring's own governor takes what is left).
            let ok = next;
            while (ok > 0 && !valid(ok)) ok = Math.max(0, ok - cap / N);
            const from = next;
            const quick = (x: number): boolean => {
              const c = placed(x);
              return Math.hypot(c.x - pd.x, c.y - pd.y) <= lim;
            };
            let lo2 = 0;
            let hi2 = 1;
            for (let it = 0; it < 12; it++) {
              const f = (lo2 + hi2) / 2;
              if (quick(from + (ok - from) * f)) lo2 = f;
              else hi2 = f;
            }
            next = from + (ok - from) * lo2;
          }
        }
        sd.v = (next - sd.mm) / dt;
        sd.mm = next <= 1e-9 ? 0 : next;
        if (sd.mm === 0 && target === 0) sd.v = 0;
        const c = placed(sd.mm);
        sd.prevRaw = q;
        sd.prevDrawn = c;
        sd.off.push({ x: c.x - q.x, y: c.y - q.y });
        sd.tgt = sd.mm === 0 && target === 0 ? 0 : target;
        pos.set(sd.i, placed(sd.tgt));
      }
    }
    // His keys take the sidestep (between two grid keys, as they fall; after the whistle, the one he has there).
    for (const sd of sides) {
      if (!sd.off.some((o) => o.x !== 0 || o.y !== 0)) continue;
      const first = Math.ceil(sd.a / step + 1e-9) * step;
      const offAt = (t: number): Pt => {
        const f = (Math.min(t, liveEnd) - first) / step;
        if (f < 0) return { x: 0, y: 0 };
        const j = Math.floor(f + 1e-9);
        const o0 = sd.off[Math.min(j, sd.off.length - 1)] as Pt;
        const o1 = sd.off[Math.min(j + 1, sd.off.length - 1)] as Pt;
        const w = Math.max(0, Math.min(1, f - j));
        return { x: o0.x + (o1.x - o0.x) * w, y: o0.y + (o1.y - o0.y) * w };
      };
      const m = marks[sd.i] as TLMark;
      marks[sd.i] = {
        ...m,
        keys: m.keys.map((q) => {
          if (q.t <= sd.a + 1e-9) return q;
          const o = offAt(q.t);
          return o.x === 0 && o.y === 0 ? q : { ...q, x: q.x + o.x, y: q.y + o.y };
        }),
      };
    }
  }

  let krBlocksOut: KrBlocks | null = null;
  const krPlan = planKickReturn();
  if (krOpt?.planOnly === true) return krChoices(krPlan).map((c) => (krBlocksOut === null ? c : { ...c, blocks: krBlocksOut }));

  /**
   * KR7: where and which way he cuts, from the planned blocks alone (they are the same for every
   * cut, krEnv), counted as KR4 reads them on the plan's keys (net, below). His corner comes one of cutLagsMs after a block, at the first
   * such time where one side has more blocks all through stableMs either side of readLeadMs before
   * the corner (where KR6's heading change reads), and inside the upfield room the return allows.
   * Last, the late cut: lateCutMs after the first block, toward the side the planned count reads
   * there, the id hash's on a tie. At most KR_DRAWS in all.
   */
  function krChoices(p: KrPlan | null): KrChoice[] {
    const cut = krCut as { readonly minUp: number; readonly maxUp: number } | null;
    const land = krLand as Pt | null;
    if (p === null || cut === null || land === null || krReturner === null) return [];
    const pairs = [...p.pairs].sort((a, b) => a.from - b.from || (a.blocker < b.blocker ? -1 : 1));
    // The count as KR4 reads it, on the plan's own keys: a blocker within engageYards of a coverage
    // man, in a contact that began where he wasn't behind the (straight) carrier; on his side of the
    // catch x, or unreadable within deadbandYards of it. Memoized by key.
    const keysOf = (id: string): Key[] => p.keys.get(id)?.ks ?? [];
    // Each mark's keys read through its own cursor (speed, round 13: at()'s answers).
    const curOf = new Map<string, (t: number) => Pt>();
    const atOf = (id: string): ((t: number) => Pt) => {
      let c = curOf.get(id);
      if (c === undefined) {
        c = cursorAt(keysOf(id));
        curOf.set(id, c);
      }
      return c;
    };
    const memo = new Map<number, number | null>();
    const net = (t0: number): number | null => {
      const t = Math.round(t0 / step) * step;
      const hit = memo.get(t);
      if (hit !== undefined) return hit;
      let n: number | null = 0;
      for (const b of p.blockers) {
        const bk = atOf(b);
        const q = bk(t);
        const on = p.coverage.some((c) => {
          const ck = atOf(c);
          if (dist(q, ck(t)) > KR.engageYards) return false;
          let s0 = t;
          while (s0 - step >= read && dist(bk(s0 - step), ck(s0 - step)) <= KR.engageYards) s0 -= step;
          return bk(s0).y - krEnv.at(s0).y <= KR.behindToleranceYards;
        });
        if (!on) continue;
        const dx = q.x - land.x;
        if (Math.abs(dx) < KR.deadbandYards) {
          n = null;
          break;
        }
        n += Math.sign(dx);
      }
      memo.set(t, n);
      return n;
    };
    const upAt = (t: number): number => land.y - krEnv.at(t).y;
    const cands: { tc: number; side: -1 | 1; up: number }[] = [];
    for (const lag of KR.cutLagsMs)
      for (const q of pairs) {
        const tc = q.from + lag;
        const tr = tc - KR.readLeadMs;
        let sign = 0;
        let ok = true;
        for (let t = tr - KR.stableMs; t <= tr + KR.stableMs + 1e-6 && ok; t += step) {
          const v = net(t);
          if (v === null || v === 0 || (sign !== 0 && Math.sign(v) !== sign)) ok = false;
          else sign = Math.sign(v);
        }
        const up = upAt(tc);
        if (ok && up >= cut.minUp - 1e-6 && up <= cut.maxUp + 1e-6) cands.push({ tc, side: sign as -1 | 1, up });
      }
    cands.sort((a, b) => a.tc - b.tc || a.side - b.side);
    const out: KrChoice[] = [];
    const seen = new Set<string>();
    for (const c of cands) {
      const key = `${c.side}|${c.up.toFixed(1)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ side: c.side, up: c.up, decided: true });
      if (out.length >= KR_DRAWS - 1) break;
    }
    // The late cut: toward the side with more planned blocks where it reads, the id hash's on a tie.
    const first = pairs[0];
    const upTie = first === undefined ? cut.minUp : Math.max(cut.minUp, Math.min(cut.maxUp, upAt(first.from + KR.lateCutMs)));
    let tTie = read;
    while (tTie < liveEnd && upAt(tTie) < upTie - 1e-6) tTie += step;
    const vTie = net(tTie - KR.readLeadMs);
    out.push({ side: vTie !== null && vTie !== 0 ? (Math.sign(vTie) as -1 | 1) : krHashSide(krReturner), up: upTie, decided: vTie !== null && vTie !== 0 });
    return out;
  }

  const build = (slots: readonly OnFieldSlot[], side: "O" | "X", setPts: readonly Pt[], huddlePts: readonly Pt[], into: TLMark[], only: ReadonlySet<string> | null, contactOnly?: string): void => {
    slots.forEach((s, i) => {
      if (only !== null && !only.has(s.id)) return;
      const set = setPts[i] as Pt;
      const huddle = huddled(side);
      const pre: Key[] = huddle && lineUpMs > 0 ? drive([huddlePts[i] as Pt, set], 0, Math.max(step, lineUpMs - 1), { accelMs: 150, decelMs: 150, restStart: true, restEnd: true, keyMs: step }) : [{ t: 0, ...set }];
      const at0: Key[] = join(pre, [{ t: snapAt, ...set }]);
      const pos = s.position;
      const accel = accOf(s.id);
      // Everyone moves at the same compressed or stretched pace as the anchored players (decision 11: uniform scaling).
      const top = topOf(s.id) / k;
      const start = snapAt + startAfter(s.id);
      const base = { slot: s.slot, side, position: pos, playerId: s.id, roles: roleOf(s.id), huddle };
      const push = (m: TLMark): void => {
        into.push(m);
        if (side === "X") defKeysById.set(s.id, stalkedKeys(s.id, m.keys));
      };
      if (live <= 0) {
        // No snap: nobody moves (a huddle side still lines up first).
        push({ ...base, keys: huddle && lineUpMs > 0 ? at0 : [{ t: 0, ...set }], fact: false, pathEnd: snapAt, pathStyle: "none" });
        return;
      }
      /**
       * The mark as he is drawn unnamed, kept off the ball: a lineman's step to contact, his hold and
       * (a DL) his release at his own time, or anyone else's route or drop and his pursuit.
       */
      const unnamedSelf = (give = false): { keys: Key[]; free: Key[]; ring: RingRec; pathEnd: number; lineman: boolean } => {
        const lineman = (pos === "OL" || pos === "DL") && contactFamily !== null;
        if (lineman) {
          const { engaged, engageEnd } = linemanSteps(s, side, setPts, set, start, top, accel, contactFamily);
          let ks = join(at0, engaged);
          const rel = pos === "DL" ? relOf(s.id) : releaseT;
          const R1 = side === "X" ? ring : lineRingO;
          let ease = easeOf(top, side);
          // PR-C10: on a fumble, while the ball lies loose or a defender returns it, a DL's push off it is the lesser of
          // sideways and radial (RingEase.loose): a return run at him backs him off instead of throwing him aside.
          if (fumbled && side === "X" && ease !== undefined)
            ease = { ...ease, loose: (t: number) => t > snapWindowEnd && !inFlight(t) && (holdAt(t)?.side ?? "X") === "X" };
          if (pos === "DL" && rel < lineCutEnd - 3 * step) {
            // His pursuit leaves from his own track; pursue's ring moves him at most his top a key (its
            // default since 2026-11-28), so his track doesn't jump there, and ringFix below eases the push.
            const p = at(ks, rel);
            const kp = kickPace(s.id);
            ks = join(
              ks.filter((q) => q.t <= rel),
              eased(s.id, top, accel, { start: p, vel: velocity(ks, rel, step), t0: rel, t1: liveEnd, ball: ballAt, topSpeed: top * kp, accelMs: accel * kp, leadMs: pursuitLead(s.id), turnDegPerS: pursuitTurn(s.id), ring, brakeYards: M.pursuit.brakeYards, keyMs: step, lateral: latOf(s.id), ringAt: flightR(ring), ...aheadOpt, ...spreadOpt(s.id, side, rel) }),
            );
          }
          pursueAtOf.set(s.id, pos === "DL" ? rel : null);
          // The ring may have released him before his own read: the delay applied is what he waited.
          if (pos === "DL") delayOf.set(s.id, rel - releaseT);
          // F3: from the line's release an unnamed lineman jogs toward the play; the ring below eases him clear.
          // His ring's eased push never pulls a key back across the release (a lock), so his keys before it are
          // the fight's on every build, the extension's off build included (TM-C25).
          // A DL already released into pursuit keeps it (TM6b eases him after the old whistle).
          const jogged = named.has(s.id) || (pos === "DL" && rel < lineCutEnd - 3 * step) ? ks : lineJog(ks, s.id, side);
          if (jogged !== ks && ease !== undefined) ease = { ...ease, locks: [...(ease.locks ?? []), lineEnd] };
          ks = jogged;
          const free = atThrow(ks);
          const across = acrossOf(R1);
          return { keys: giveRing(give && side === "X", free, R1, flightR(R1), (radius, paced) => ringFix(free, ringBallRaw, R1, snapWindowEnd, liveEnd, "sideways", side === "O" ? -1 : 1, radius, paced(ease), across), ease?.vmax), free, ring: { R: R1, to: side === "X" ? liveEnd + M.settleMs : liveEnd, sideways: true, ...(across === undefined ? {} : { across }) }, pathEnd: Math.min(rel, engageEnd), lineman };
        }
        const { ks, readFor } = krPlan?.keys.get(s.id) ?? unnamedTrack(s, side, set, at0, start, top, accel);
        const R0 = side === "X" ? ring : krCoverR(s.id);
        const free = atThrow(ks);
        // The defense's 2.5 yd ring is eased (A2, 2026-11-28); the offense's 1.5 yd clearance keeps its
        // one-key push: eased, a stalker running near his limit leaves his man long before the carrier comes by (R-C8).
        return { keys: giveRing(give && side === "X", free, R0, flightR(R0), (radius, paced) => ringFix(free, ringBallRaw, R0, snapWindowEnd, liveEnd, "radial", side === "O" ? -1 : 1, radius, side === "X" ? paced(easeOf(top, side)) : undefined)), free, ring: { R: R0, to: side === "X" ? liveEnd + M.settleMs : liveEnd, sideways: false }, pathEnd: Math.min(readFor, liveEnd), lineman };
      };
      /**
       * TM2 to TM5: the engine's tackler on a scrimmage play is his unnamed self (kept off the ball as
       * that self is, a DL released when that self releases) until he departs, at his event (TM1) plus
       * his own reaction (0 without the rating), then runs to the ball. Nothing but the ball's ring
       * makes him earlier (TM4): the whistle waits for him (TM6). `late`: he can't have left by the whistle.
       */
      const selfTackle = (): { keys: Key[]; self: Key[]; selfRing: RingRec; cut: number; ring: RingRec; settleAt: number } => {
        const self = unnamedSelf();
        // TM4: he departs no later than the key before the ball's ring would first push his unnamed self
        // at or after the event (never before the event), so he goes to the ball without being thrown away
        // from it first. `shove` is that pushed key: the first at or after the event where the ring
        // has that self off his own track (ringFix keeps the keys one for one). A self the ring is
        // already holding off at the event leaves at the event, from where it holds him.
        // Pushed: off his own track by ringFix, or held on the ring's edge by his own pursuit (pursue's ring).
        const R = flightR(self.ring.R);
        const pushed = (i: number): boolean => {
          if (i < 0) return false;
          const q = self.keys[i] as Key;
          return dist(q, self.free[i] as Key) > 1e-9 || (q.t >= snapWindowEnd && q.t <= self.ring.to && dist(q, ringBallRaw(q.t)) <= R(q.t) + 1e-6);
        };
        const i0 = self.keys.findIndex((q, i) => q.t >= eventT - 1e-9 && pushed(i));
        const shove = i0 < 0 ? undefined : (self.keys[i0] as Key).t;
        const held = i0 > 0 && pushed(i0 - 1);
        const d = ownRating(s.id, SC.by.read) === undefined ? 0 : readOf(s.id);
        const want0 = shove === undefined ? d : held ? 0 : Math.min(d, Math.max(0, shove - step - eventT));
        // A DL whose unnamed self the ring released early (PR3, ruling B: a slower self's contact may set it)
        // leaves no later than that release, as he did when only his own contact set it (the key before the push).
        const ringRel = pos === "DL" && self.lineman && d > 0 && relOf(s.id) < releaseT + readOf(s.id) - 1e-9 ? relOf(s.id) : Infinity;
        const want = Math.min(want0, Math.max(0, ringRel - eventT));
        const cut = leaveAt(Math.max(eventT + want, start + step));
        // Where he leaves from: his unnamed self there, and when the next key is the shove, that self's own track (not a point part-way into the push).
        const src0 = shove !== undefined && !held && cut < shove - 1e-9 ? self.free : self.keys;
        // A named DL's held drift (Joseph, 2026-11-29, "Yes, stop the drift.", then "Yes, tackler
        // only."; TM5 as amended): from the read, never before E, he holds his spot until he goes. Only
        // his own keys hold: his unnamed self (`self`, which the ring, the settle and PR6's drawing
        // read) is the one any other build draws. The hold starts the wobble's largest forward warp
        // (NM5: share x period / 2 pi) after the first key at or after the later of the read and E,
        // so no knot up to either reads it, on a key valued as his keys are drawn there today.
        const tH = Math.ceil(Math.max(read, eventT) / step - 1e-9) * step + (NAT.wobble.share * NAT.wobble.periodMaxMs) / (2 * Math.PI);
        const holdDrift = (ks: Key[]): Key[] => {
          if (pos !== "DL" || !self.lineman || cut <= tH + 1e-9) return ks;
          const p = at(ks, tH);
          return [...ks.filter((q) => q.t < tH - 1e-9), { t: tH, x: p.x, y: p.y }, ...ks.filter((q) => q.t > tH + 1e-9).map((q) => ({ t: q.t, x: p.x, y: p.y }))];
        };
        const src = holdDrift(src0);
        if (src !== src0) driftHeld.set(s.id, tH);
        const head = join(holdDrift(self.keys).filter((q) => q.t < cut), [{ t: cut, ...at(src, cut) }]);
        const run = tackleRun(s.id, head[head.length - 1] as Key, velocity(src, cut, step));
        const live0 = join(self.keys.filter((q) => q.t < liveEnd - 1e-9), [{ t: liveEnd, ...at(self.keys, liveEnd) }]);
        const settleAt = Math.min(liveEnd, Math.max(liveEnd + M.settleMs - settleWindow(live0, s.id), playDep, snapAt));
        return { keys: join(head, run), self: live0, selfRing: self.ring, cut, ring: { ...self.ring, to: cut }, settleAt };
      };
      const fact = factKeys.get(s.id);
      const target = plan.target !== null && plan.target.id === s.id ? plan.target : null;
      const missTarget = missOut?.target ?? null;
      let keys: Key[];
      let pathEnd = liveEnd;
      let isFact = false;
      const conv = plan.converge.get(s.id);
      if (conv !== undefined) {
        // R9: exactly what he would do unnamed until the read, then on to his fact (the catch, the sack).
        isFact = true;
        const lineman = (pos === "OL" || pos === "DL") && contactFamily !== null;
        // A kick returner's teammate (a return-team recoverer) runs the hang setup every return-unit mark runs (KR7).
        const krSet = side === "X" ? krPlan?.setup.get(s.id) : undefined;
        let raw = krSet !== undefined ? [...krSet] : lineman ? join(at0, linemanSteps(s, side, setPts, set, start, top, accel, contactFamily as string).engaged) : join(at0, side === "O" ? trackOf(s.id, snapAt, k, liveEnd, stalkOf).keys : defenseTrack(s, set, start, liveEnd));
        // His read may come after an unnamed man's pursuit has begun (a recoverer): pursue the same way until it.
        const pFrom = lineman ? (pos === "DL" ? relOf(s.id) : Infinity) : side === "X" ? Math.max(start + 4 * step, read + readOf(s.id)) : Infinity;
        // PR15: his read's delay applies only when his unnamed pursuit starts before his own departure.
        const pursues = pFrom < Math.min(T(conv.read), liveEnd - 3 * step);
        pursueAtOf.set(s.id, pursues ? pFrom : null);
        delayOf.set(s.id, pursues ? (lineman ? pFrom - releaseT : readOf(s.id)) : 0);
        if (pursues) {
          const p0 = at(raw, pFrom);
          raw = join(
            raw.filter((q) => q.t <= pFrom),
            pursue({ start: p0, vel: velocity(raw, pFrom, step), t0: pFrom, t1: liveEnd, ball: ballAt, topSpeed: top, accelMs: accel, leadMs: pursuitLead(s.id), turnDegPerS: pursuitTurn(s.id), ring, brakeYards: M.pursuit.brakeYards, ...(lineman ? {} : { corridor: { half: M.pursuit.corridorHalfYards, ms: M.pursuit.corridorMs, ease: true } }), keyMs: step, lateral: latOf(s.id), ringAt: flightR(ring), ...aheadOpt }),
          );
        }
        // Natural motion: the raw keys keep the ring push; the governor smooths it and slides along the ring (NM6).
        const across = lineman ? acrossOf(side === "X" ? ring : 1.5) : undefined;
        const fixed = ringFix(atThrow(raw), ringBallRaw, side === "X" ? ring : 1.5, snapWindowEnd, liveEnd, lineman ? "sideways" : "radial", side === "O" ? -1 : 1, flightR(side === "X" ? ring : 1.5), easeOf(top, side), across);
        const tr = Math.min(Math.max(T(conv.read), start + step), T(conv.t) - step);
        const pre = join(fixed.filter((q) => q.t < tr), [{ t: tr, ...at(fixed, tr) }]);
        const p = at(pre, tr);
        if (s.id === parts.interceptor && ctx.pickSink !== undefined && ctx.pickSink.from === undefined) {
          const v = velocity(fixed, tr, step);
          ctx.pickSink.from = { p: { x: p.x, y: p.y }, v: { x: v.x * k, y: v.y * k } };
        }
        depOf.set(s.id, tr);
        ringOf.set(s.id, { R: side === "X" ? ring : 1.5, to: tr, sideways: lineman, ...(across === undefined ? {} : { across }) });
        // A sacker comes around his blocker's outside shoulder, never through him.
        const out = p.x <= MID_X ? -1 : 1;
        const pts = conv.around === true && dist(p, conv.at) > M.sackArc.minYards ? [p, { x: clampX(p.x + out * M.sackArc.outYards), y: Math.min(p.y, conv.at.y + (p.y - conv.at.y) * M.sackArc.depthShare) }, conv.at] : [p, conv.at];
        const run = drive(pts, tr, Math.max(tr + step, T(conv.t)), { accelMs: accel, decelMs: M.decelMs, restStart: false, restEnd: conv.around === true, keyMs: step, fillet: M.fillet, v0: speedAt(fixed, tr) });
        // His run after the fact (an interception return) keeps the leg's own start: the ball was built from it.
        const after = fact ?? [];
        keys = join(pre, run, after.filter((q) => q.t > T(conv.t) + 1e-6));
        const last = keys[keys.length - 1] as Key;
        if (s.id === sacker) keys = join(keys.filter((q) => q.t <= liveEnd), [{ t: liveEnd, ...at(keys, Math.min(last.t, liveEnd)) }]);
        else if (s.id === tackler && tackles) {
          keys = ownLegsTackle(s.id, keys);
        } else if (s.id === tackler) {
          const cut = Math.min(last.t, liveEnd - M.convergeMs);
          keys = join(keys.filter((q) => q.t < cut), [{ t: cut, ...at(keys, cut) }]);
          keys = join(keys, tacklerRun(keys[keys.length - 1] as Key, liveEnd, speedAt(keys, cut)));
          legStops.set(s.id, [cut]);
        } else if (last.t < liveEnd - step) keys = join(keys, idleUntil(last, liveEnd, s.id, side, pos));
        else if (last.t > liveEnd) keys = join(keys.filter((q) => q.t < liveEnd), [{ t: liveEnd, ...at(keys, liveEnd) }]);
      } else if (missTarget !== null && missTarget.id === s.id) {
        // A1: on an incompletion the target runs his template and finish to the whistle (kept off
        // the ball until the throw like everyone), reaching toward the ball around the arrival.
        isFact = true;
        // A stalker shadows his man's coverage track (the same before the throw; after it, the man's pursuit is ignored).
        // His template track kept off the ball until the throw (resolveMiss built it); the reach is
        // added after natural motion (naturalPass), so it can't be smoothed away.
        const tr = missTarget.track;
        depOf.set(s.id, missTarget.throwT);
        ringOf.set(s.id, { R: 1.5, to: missTarget.throwT, sideways: false });
        keys = join(at0, tr);
      } else if (target !== null) {
        // R7: his template exactly to the leave point, then a curve to the catch at catch time.
        isFact = true;
        // NM6: his run after the catch starts at the speed he caught it with (re-driven above).
        const curve = curveOf.get(s.id) ?? toCatch(s.id, T(target.throwT), T(target.catchT), target.at);
        const after = factKeys.get(s.id) ?? fact ?? [];
        keys = join(at0, curve, after);
        depOf.set(s.id, T(target.throwT));
        ringOf.set(s.id, { R: 1.5, to: T(target.throwT), sideways: false });
        const last = keys[keys.length - 1] as Key;
        if (last.t < liveEnd - step) keys = join(keys, idleUntil(last, liveEnd, s.id, side, pos));
        else if (last.t > liveEnd) keys = join(keys.filter((q) => q.t < liveEnd), [{ t: liveEnd, ...at(keys, liveEnd) }]);
      } else if (fact !== undefined) {
        isFact = true;
        const first = fact[0] as Key;
        keys = join(at0, first.t > snapAt ? [{ t: first.t, ...set }] : [], fact);
        let last = keys[keys.length - 1] as Key;
        if (s.id === tackler && tackles) {
          keys = ownLegsTackle(s.id, keys);
        } else if (s.id === tackler) {
          // His own legs (a passer after the throw, say) stop where his run to the tackle starts.
          const cut = Math.min(last.t, liveEnd - M.convergeMs);
          const here = at(keys, cut);
          keys = join(keys.filter((q) => q.t < cut), [{ t: cut, ...here }]);
          last = keys[keys.length - 1] as Key;
          keys = join(keys, tacklerRun(last, liveEnd, speedAt(keys, cut)));
          legStops.set(s.id, [cut]);
          pursueAtOf.set(s.id, cut);
        } else if (s.id === sacker || (sacker !== null && s.id === parts.passer)) {
          // The sacker stays on the QB he brought down (Joseph's playtest: he used to bounce off to the
          // ring), and the sacked QB stays down where he was hit, even when someone else recovers his fumble.
          keys = join(keys.filter((q) => q.t <= liveEnd), [{ t: liveEnd, ...at(keys, Math.min(last.t, liveEnd)) }]);
        } else if (last.t < liveEnd - step) keys = join(keys, plan.sitAfter.has(s.id) ? sitJog(join(keys, sitAfter(keys, last, liveEnd, s.id)), s.id, side, last.t).filter((q) => q.t > last.t + 1e-9) : idleUntil(last, liveEnd, s.id, side, pos));
        else if (last.t > liveEnd) keys = join(keys.filter((q) => q.t < liveEnd), [{ t: liveEnd, ...at(keys, liveEnd) }]);
      } else if (s.id === tackler) {
        isFact = true;
        if (tackles) {
          const own = selfTackle();
          keys = own.keys;
          depOf.set(s.id, own.cut);
          legStops.set(s.id, [own.cut]);
          ringOf.set(s.id, own.ring);
          selfUntil.set(s.id, { settleAt: own.settleAt, keys: own.self, ring: own.selfRing });
          pursueAtOf.set(s.id, own.cut);
          delayOf.set(s.id, own.cut - eventT);
        } else {
          // Until the read he does what he would unnamed: a lineman his line steps, others their template.
          const lineman = (pos === "OL" || pos === "DL") && contactFamily !== null;
          const dk = lineman ? linemanSteps(s, side, setPts, set, start, top, accel, contactFamily as string).engaged : side === "O" ? trackOf(s.id, snapAt, k, liveEnd).keys : defenseTrack(s, set, start, liveEnd);
          const cut = Math.min(Math.max(read, start + step), liveEnd - step);
          const drop = join(dk.filter((q) => q.t < cut), [{ t: cut, ...at(dk, cut) }]);
          keys = join(at0, drop, tacklerRun(drop[drop.length - 1] as Key, liveEnd, speedAt(dk, cut)));
          depOf.set(s.id, cut);
          legStops.set(s.id, [cut]);
          pursueAtOf.set(s.id, cut);
          delayOf.set(s.id, 0);
        }
      } else {
        // An unnamed mark. A lineman steps to contact, holds and (a DL) releases. Everyone else runs
        // his route or drop to the read, then flows to the ball; a stalk block holds to the whistle.
        // On a kickoff return the return unit sets its wall and blocks, and blocked coverage holds
        // its block (krPlan).
        if (s.id === contactOnly) {
          // A probe reads the tackler's unnamed line partner only for their hand fight's contact (lineInfo,
          // which linemanSteps records): he is not drawn (speed, round 14).
          if ((pos === "OL" || pos === "DL") && contactFamily !== null) linemanSteps(s, side, setPts, set, start, top, accel, contactFamily);
          return;
        }
        const self = unnamedSelf(true);
        keys = self.keys;
        ringOf.set(s.id, side === "X" && giveFrom !== null ? { ...self.ring, give: { from: giveFrom, to: giveFrom + NAT.catchGive.ms, inside: NAT.catchGive.insideYards } } : self.ring);
        if (self.lineman) {
          // TM-C23 (Joseph, 2026-11-29, "Ease them to a jog"; second debugger reading): on an extended
          // drawing a released lineman, an OL whose DL has left (the tackler included) or a DL released
          // with no pursuit, who would end the added time slower than a jog, eases to a jog (sitJog:
          // sit.pace x his top) from the old whistle, or from the release when it comes later, braking
          // inside the pile radius, instead of coming to rest.
          if (windAt !== null) {
            const mt = pairPre.get(s.id);
            const own = pos === "DL" ? relOf(s.id) : Infinity;
            const mateRel = pos === "OL" && mt !== undefined && slotOf.get(mt)?.position === "DL" ? (mt === tackler ? Math.min(relOf(mt), liveEnd - 2 * step) : relOf(mt)) : Infinity;
            const left = pos === "DL" ? (own >= lineCutEnd - 3 * step ? own : Infinity) : mateRel;
            // Never while his pair is still fighting: handFight ends a pair's fight at the line's release
            // (before the cutoff) or at the tackler's departure, and otherwise it runs to the whistle.
            const fightOver = mt === undefined || mt === tackler || releaseT < lineCutEnd - 3 * step;
            if (fightOver && left < liveEnd - step) {
              const before = keys;
              keys = sitJog(keys, s.id, side, left, true);
              // Only a jog that gets going (past the sway's own minYps within two keys): one that starts
              // braking near the ball keeps the sway, which is what keeps him moving there.
              const j0 = Math.max(windAt, left);
              if (keys !== before && speedAt(keys, j0 + 2 * step) * 1000 >= NAT.idle.minYps) jogFrom.set(s.id, j0);
            }
          }
          const namedLineman = named.has(s.id) || (parts.foulers ?? []).includes(s.id);
          pathEnd = namedLineman ? liveEnd : self.pathEnd;
          push({ ...base, keys: settleOf(keys, side, s.id), fact: false, pathEnd, pathStyle: side === "O" ? "block" : "none" });
          return;
        }
        pathEnd = self.pathEnd;
      }
      // Named players keep their whole path: the roles the engine credited and the fouling players.
      const named0 = named.has(s.id) || s.id === tackler || (parts.foulers ?? []).includes(s.id);
      push({
        ...base,
        keys: s.id === plan.holder || s.id === tackler || s.id === sacker || (sacker !== null && s.id === parts.passer) ? hold(keys) : settleOf(keys, side, s.id),
        fact: isFact,
        pathEnd: named0 ? liveEnd : pathEnd,
        pathStyle: side === "O" ? "arrow" : "none",
      });
    });
  };

  /**
   * A lineman's diagram steps to contact and his engaged drift (shared by the unnamed lineman and
   * a named one before his read, so they are the same drawing): his step from data, then the pair
   * drifts together (toward the play side on runs, set back on passes); nobody is drawn winning.
   */
  /** A lineman's step to contact (his own values), shared by linemanSteps and his pair mate's schedule. */
  function lineStep(id: string, family: string, startAt?: number): { steps: ReturnType<typeof runRoute>; w: FieldWp[]; start: number } {
    const hit = startAt === undefined ? lineStepCache.get(id) : undefined;
    if (hit !== undefined) return hit;
    const sl = slotOf.get(id) as OnFieldSlot & { side: "O" | "X"; index: number };
    const setPts = sl.side === "O" ? offStart : defStart;
    const set = startOf.get(id) as Pt;
    const start = startAt ?? snapAt + startAfter(id);
    const lkeys = lineKeys(sl.side === "O" ? offRefs : defRefs, setPts, sl.slot, sl.position);
    const w = place(set, lineContactFor(templates, unit.leaf, family, lkeys));
    const steps = runRoute(set, w, start, { top: topOf(id) / k, pace: 1, endPace: 0, accelMs: accOf(id), decelMs: M.decelMs, keyMs: step, fillet: M.fillet, pause: M.sit, smoothMs: NAT.smoothMs });
    const r = { steps, w, start };
    if (startAt === undefined) lineStepCache.set(id, r);
    return r;
  }

  function linemanSteps(s: OnFieldSlot, side: "O" | "X", setPts: readonly Pt[], set: Pt, start: number, top: number, accel: number, family: string, until?: number, startAt?: number): { engaged: Key[]; base: Key[]; contact: Pt; engageEnd: number } {
    const pos = s.position;
    void setPts;
    void accel;
    // `startAt`: a what-if get-off (PR3's ring release), which records nothing.
    const { steps, w } = lineStep(s.id, family, startAt);
    const contact = steps.at;
    const engageEnd = Math.max(steps.end, start + step);
    if (startAt === undefined) lineInfo.set(s.id, { contact, engageEnd });
    // NM7: a pair sets or drifts together: from when both have made contact, at their mean pace, so
    // contact holds (M6) and nobody is drawn winning.
    const mate = pairPre.get(s.id);
    const mateEnd = mate === undefined ? engageEnd : Math.max(lineStep(mate, family).steps.end, lineStep(mate, family).start + step);
    const driftStart = Math.max(engageEnd, mateEnd);
    const topPair = mate === undefined ? top : (top + topOf(mate) / k) / 2;
    // The pocket: on passes each engaged pair is pushed back together (motion.json pocket).
    const hold: Pt = { x: clampX(contact.x + runDrift), y: contact.y - (family === "pass" ? M.pocket.yards : 0) };
    // With no drift (a sneak, a kick) the pair still shuffles together upfield, at most the block shuffle (R5).
    const L0 = dist(contact, hold);
    const L = L0 < 1e-9 ? M.sit.blockMaxYards : L0;
    const dir = L0 < 1e-9 ? { x: 0, y: 1 } : { x: (hold.x - contact.x) / L0, y: (hold.y - contact.y) / L0 };
    // A DL's hold ends at his release (`until` when the caller is still working that out).
    const holdEnd = Math.max(engageEnd + 2 * step, pos === "DL" ? Math.min(until ?? relOf(s.id), liveEnd) : liveEnd);
    const v0 = ((family === "pass" ? M.pocket.pace : M.sit.pace) * topPair) / 1000;
    // NM7: the set or drift is eased (smoothstep over the time it takes at that pace, its peak speed
    // the pace), not hyperbolic; the hand fight goes on top of it in the governor.
    const D0 = (1.5 * L) / Math.max(1e-9, v0);
    // TM6b (round 8, TM-C25): on an extended drawing the drift has a knot at the old whistle too, where the
    // extension-off drawing's last knot is, so up to the old whistle it reads off the same curve (no key after
    // it reaches a frame before it).
    const knots = grid(engageEnd, holdEnd, step);
    if (windAt !== null && windAt > engageEnd + 1e-6 && windAt < holdEnd - 1e-6 && !knots.some((t) => Math.abs(t - (windAt as number)) < 1e-6)) knots.splice(knots.findIndex((t) => t > (windAt as number)), 0, windAt);
    const eased = knots.map((t) => {
      const f = smoothstepT((t - driftStart) / D0) * L;
      return { t, x: contact.x + dir.x * f, y: contact.y + dir.y * f };
    });
    const base = join(w.length > 0 ? steps.keys : [{ t: start, ...set }], eased);
    let engaged = base;
    if (family === "run" && end !== undefined) {
      // After the handoff (never before: R9), the pair is pushed together with the run: back on a
      // loss, on on a gain, at most pocket.yards. Nobody is drawn winning.
      const gain = end.spot - los;
      const D = Math.sign(gain) * Math.min(Math.abs(gain), M.pocket.yards);
      const r0 = read;
      const pv = (M.pocket.pace * topPair) / 1000;
      const DD = (1.5 * Math.abs(D)) / Math.max(1e-9, pv);
      if (Math.abs(D) > 1e-6) engaged = engaged.map((q) => (q.t <= r0 ? q : { ...q, y: q.y + D * smoothstepT((q.t - r0) / DD) }));
    }
    return { engaged, base, contact, engageEnd };
  }

  /**
   * A defender's diagram motion from his start (R9), from the calls (and on runs the play side)
   * only: a read step (non-rushers on scrimmage plays), his drop set's steps (the pedal), then his
   * zone landmark and the sink toward the nearest receiver's template, or the man trail of his
   * receiver's template, or a settle at the end of a plain drop.
   */
  /** A defender's assignment from the calls (R9): his zone landmark, his man spot, his drop steps, and whether he rushes. */
  function coverPlan(s: OnFieldSlot, set: Pt): { lm: ReturnType<typeof landmark>; manSpot: Pair | undefined; dropsName: string; steps: FieldWp[]; rusher: boolean } {
    const pos = s.position;
    const lm = preset === null || pos === "DL" ? undefined : landmark(templates, preset, s.slot, los, bounds.maxY);
    const manSpot = preset === null || pos === "DL" || lm !== undefined ? undefined : templates.manTargets[preset]?.[s.slot];
    const dropsName = unit.drops !== "" ? unit.drops : (templates.presetDrops[event.defense ?? ""] ?? "zone");
    const steps = place(set, lookup(templates.drops[dropsName], [s.slot, pos]));
    const rusher = lm === undefined && manSpot === undefined && steps.length > 0 && (steps[steps.length - 1] as FieldWp).p.y < set.y;
    return { lm, manSpot, dropsName, steps, rusher };
  }

  /** His read step from the calls; on play action (the bite) its offsets are scaled by his own share (PR7), or by `share` when given. */
  function readStepOf(s: OnFieldSlot, share?: number): Route | undefined {
    const route = lookup(templates.readStep[family], [s.position]);
    if (route === undefined || family !== "playAction") return route;
    const f = 1 + (share ?? biteShareOf(s.id));
    return { ...route, pts: route.pts.map((w) => ({ ...w, p: [w.p[0] * f, w.p[1] * f] as const })) };
  }

  /**
   * PR7's recovery is his drop from where the bite left him. When his own larger bite already took him
   * as far as that drop (a run front's drop is downhill too), there is none left to run: he goes
   * straight on to his assignment rather than back to the drop's spot first.
   */
  function biteTookDrop(s: OnFieldSlot, set: Pt, bite: readonly FieldWp[], drop: readonly FieldWp[]): boolean {
    const b = bite[bite.length - 1]?.p;
    const d = drop[drop.length - 1]?.p;
    if (family !== "playAction" || b === undefined || d === undefined || biteShareOf(s.id) <= 0) return false;
    const L = dist(set, d);
    return L > 1e-9 && ((b.x - set.x) * (d.x - set.x) + (b.y - set.y) * (d.y - set.y)) / L >= L;
  }

  /** The turn at b on the way from a to c, in degrees. */
  function turnDeg(a: Pt, b: Pt, c: Pt): number {
    const n = dist(a, b) * dist(b, c);
    return n < 1e-9 ? 0 : (Math.acos(Math.max(-1, Math.min(1, ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / n))) * 180) / Math.PI;
  }

  /** The receiver a man defender trails, from his man spot. */
  function manReceiver(manSpot: Pair): string | undefined {
    return nearestReceiver({ x: MID_X + manSpot[0], y: los - manSpot[1] });
  }

  /** The slice 2 fields of his test record (PR15), from his id, the calls and ratings: never from what the play made of him. */
  function reactBeforeRead(id: string): Pick<NonNullable<MarkNat["react"]>, "stalkOf" | "manLagMs" | "cushionYards" | "stalkLagMs" | "biteShare" | "breakPaceShare"> {
    const sl = slotOf.get(id) as OnFieldSlot & { side: "O" | "X"; index: number };
    // The QB runs fact legs and a lineman his step to contact: neither breaks on a route.
    if (sl.position === "QB" || sl.position === "OL" || sl.position === "DL") return { stalkOf: null };
    const breakPaceShare = breakShareOf(id);
    if (sl.side === "O") {
      const man = routeFor(sl)?.finish === "stalk" ? stalkTarget(id)?.id : undefined;
      return { stalkOf: man ?? null, ...(man === undefined ? {} : { stalkLagMs: stalkLagOf(id) }), breakPaceShare };
    }
    const { manSpot, dropsName, rusher } = coverPlan(sl, startOf.get(id) as Pt);
    const rcv = manSpot === undefined ? undefined : manReceiver(manSpot);
    return {
      stalkOf: null,
      ...(rcv === undefined ? {} : { manLagMs: manLagOf(id, rcv), cushionYards: manCushionOf(id, dropsName) }),
      ...(family === "playAction" && !rusher && readStepOf(sl) !== undefined ? { biteShare: biteShareOf(id) } : {}),
      breakPaceShare,
    };
  }

  function defenseTrack(s: OnFieldSlot, set: Pt, t0: number, horizon: number): Key[] {
    const pos = s.position;
    const top = topOf(s.id) / k;
    const accel = accOf(s.id);
    const { lm, manSpot, dropsName, steps, rusher } = coverPlan(s, set);
    const readStep = scrimmage && !rusher && pos !== "DL" ? place(set, readStepOf(s)) : [];
    const wps: RouteWp[] = [...readStep, ...(biteTookDrop(s, set, readStep, steps) ? [] : steps)];
    if (lm !== undefined) wps.push({ p: lm.at, pauseMs: 0, pace: 1 });
    // A bite scaled by his rating keeps the kind of every break it turns into (round or sharp) as the
    // step's own, so a deeper bite is not cut off by a break that flips kind with his rating.
    if (readStep.length > 0 && family === "playAction" && ownRating(s.id, SC.by.bite) !== undefined) {
      const plain = [set, ...place(set, readStepOf(s, 0)).map((w) => w.p), ...wps.slice(readStep.length).map((w) => w.p)];
      for (let i = 0; i + 2 < plain.length; i++) wps[i] = { ...(wps[i] as RouteWp), sharp: turnDeg(plain[i] as Pt, plain[i + 1] as Pt, plain[i + 2] as Pt) > M.fillet.sharpDeg };
    }
    // Defensive backs always backpedal at least a little; nobody stands still.
    if (wps.length === 0) wps.push({ p: { x: set.x, y: Math.min(bounds.maxY, set.y + 2) }, pauseMs: 0, pace: 1 });
    const endPace = lm !== undefined ? M.zoneDrift.pace : M.sit.pace;
    const r = runRoute(set, wps, t0, { top, pace: 1, endPace, accelMs: accel, decelMs: M.decelMs, keyMs: step, fillet: ownFillet(s.id), pause: M.sit, smoothMs: NAT.smoothMs });
    const head = join([{ t: snapAt, ...set }, { t: t0, ...set }], r.keys);
    if (horizon <= r.end) return underBackLine(head, set);
    const vel = { x: r.dir.x * r.speed, y: r.dir.y * r.speed };
    if (lm !== undefined) {
      // Zone sink: toward the nearest receiver's template position, inside his zone, near his landmark.
      const z = lm.zone;
      const [x0, x1] = [Math.min(z.x0, z.x1), Math.max(z.x0, z.x1)];
      const [y0, y1] = [Math.min(z.y0, z.y1), Math.max(z.y0, z.y1)];
      // Each receiver's template read through its own cursor (speed, round 12: at()'s answers), made on the
      // first read in the order the reads were made before.
      let curs: ((t: number) => Pt)[] | null = null;
      const sink = (t: number): Pt => {
        let best: Pt | undefined;
        let bd = Infinity;
        curs ??= receivers.map((id) => cursorAt(tpl(id)));
        for (const c of curs) {
          const q = c(t);
          const dd = dist(q, lm.at);
          if (dd < bd) {
            bd = dd;
            best = q;
          }
        }
        if (best === undefined) return lm.at;
        const f = bd > M.zoneDrift.maxYards ? M.zoneDrift.maxYards / bd : 1;
        return { x: Math.max(x0, Math.min(x1, lm.at.x + (best.x - lm.at.x) * f)), y: Math.max(y0, Math.min(y1, lm.at.y + (best.y - lm.at.y) * f)) };
      };
      return underBackLine(join(head, follow({ start: r.at, vel, t0: r.end, t1: horizon, target: sink, top: top * M.zoneDrift.pace, accelMs: accel, brakeYards: M.pursuit.brakeYards, keyMs: step })), set);
    }
    if (manSpot !== undefined) {
      // Man trail: his receiver's template, a reaction lag behind, with cushion over the top, holding his depth until the receiver gets to it.
      const rcv = manReceiver(manSpot);
      if (rcv !== undefined) {
        const cushion = manCushionOf(s.id, dropsName);
        const lag = manLagOf(s.id, rcv);
        const holdY = r.at.y;
        let cur: ((t: number) => Pt) | null = null;
        const trail = (t: number): Pt => {
          cur ??= cursorAt(tpl(rcv));
          const q = cur(t - lag);
          return { x: Math.max(bounds.margin, Math.min(FIELD_WIDTH - bounds.margin, q.x)), y: Math.min(bounds.maxY, Math.max(q.y + cushion, holdY)) };
        };
        return underBackLine(join(head, follow({ start: r.at, vel, t0: r.end, t1: horizon, target: trail, top, accelMs: accel, brakeYards: M.pursuit.brakeYards, keyMs: step })), set);
      }
    }
    const sd = settleDir(r.at, r.dir, r.speed, set, top);
    return underBackLine(join(head, sitDrift(r.at, sd.dir, sd.v0, sitYards(M.sit.maxYards), r.end, horizon, step)), set);
  }

  /**
   * The target (R7): his template track exactly up to the point nearest the catch that he can
   * reach by catch time at his top speed, then a curve (tangent to his motion there) to the catch
   * point, arriving at catch time.
   */
  function toCatch(id: string, tThrow: number, tc: number, c: Pt, stalk: (id: string) => readonly Key[] | undefined = stalkOf): Key[] {
    // Until the throw he is kept off the ball exactly as an unnamed receiver is (ringFix), so his path can't show he's the target.
    const tk = trackOf(id, snapAt, k, tc, stalk).keys;
    const tr = ringFix(tk, ringBallRaw, 1.5, snapWindowEnd, tThrow, "radial", -1, flightR(1.5));
    // Never before the throw (decision 9, P3): until the ball is out he runs his template like
    // everyone else. When no leave point at or after the throw is reachable at top speed, he speeds
    // up after the throw (R8).
    const top = (speedOf(id) / k) / 1000;
    let bestD = Infinity;
    let bestNeed = Infinity;
    /** The bend's lead-in along his heading: up to 1.5 yd when the catch is ahead of him, none when it is beside or behind. */
    const leadOf = (pq: Pt, q: Pt, dd: number): number => {
      const h = dist(pq, q);
      if (h < 1e-6 || dd < 1e-6) return 0;
      const cos = ((q.x - pq.x) * (c.x - q.x) + (q.y - pq.y) * (c.y - q.y)) / (h * dd);
      return Math.min(M.bend.leadYards, dd * M.bend.leadShare) * Math.max(0, cos);
    };
    /** The bend's length from key i: on along his heading a little, then to the catch point. */
    const bendLen = (i: number): number => {
      const q = tr[i] as Key;
      const pq = tr[Math.max(0, i - 1)] as Key;
      const h = dist(pq, q);
      const dd = dist(q, c);
      if (h < 1e-6 || dd <= 0.5) return dd;
      const lead = leadOf(pq, q, dd);
      return lead + dist({ x: q.x + ((q.x - pq.x) / h) * lead, y: q.y + ((q.y - pq.y) / h) * lead }, c);
    };
    let li0 = tr.findIndex((q) => q.t >= tThrow - 1e-6);
    if (li0 < 0) li0 = tr.length - 1;
    let li = li0;
    let needI = li0;
    // Natural motion (NM6): a leave point counts only if the bend can be run from the speed he has
    // there within his acceleration (no burst from a standstill to the catch).
    const acc = top / Math.max(1, accOf(id));
    const feasible = (i: number): boolean => {
      const q = tr[i] as Key;
      const tau = Math.max(1e-6, tc - q.t);
      const v = dist(q, tr[Math.max(0, i - 1)] as Key) / step;
      const ramp = Math.min(tau, Math.max(0, top - v) / acc);
      return bendLen(i) <= v * ramp + 0.5 * acc * ramp * ramp + Math.min(top, v + acc * ramp) * (tau - ramp) + 1e-9;
    };
    for (let i = li0; i < tr.length; i++) {
      const q = tr[i] as Key;
      if (q.t > tc - step && i > li0) break;
      const dd = dist(q, c);
      const need = bendLen(i) / Math.max(1e-6, tc - q.t);
      if (need <= top && feasible(i) && dd < bestD - 1e-9) {
        bestD = dd;
        li = i;
      }
      if (need < bestNeed) {
        bestNeed = need;
        needI = i;
      }
    }
    if (bestD === Infinity) li = needI;
    else {
      // He keeps running his template as long as he stays this close to the best leave point (within
      // 0.5 yd more), so a receiver who gets there early sits in his route rather than standing on the spot.
      for (let i = li + 1; i < tr.length; i++) {
        const q = tr[i] as Key;
        if (q.t > tc - step) break;
        if (dist(q, c) <= bestD + 0.5 && bendLen(i) / Math.max(1e-6, tc - q.t) <= top && feasible(i)) li = i;
      }
    }
    // He keeps his speed into the catch (DECISIONS.md, "Receivers keep their speed into the catch",
    // 2026-11-15, designed, display only): when the bend from there would have him brake below
    // continuePace x the speed he has, he stays on his template a little longer and eases into the
    // ball. Never a reversal: a later leave point counts only while the catch is still ahead of him
    // (his turn to it at most fillet.sharpDeg, so the rounded fillet applies), the bend's pace is at
    // most routePace x his top, within his acceleration (he arrives at catch time, with the ball) and
    // within natural.lateralAccel through the turn as drawn (measured on the built keys). The lead
    // point stays on the field: the lead along his heading is shortened, never bent. The catch point
    // and the throw stay as they are.
    const vOf = (i: number): number => dist(tr[i] as Key, tr[Math.max(0, i - 1)] as Key) / step;
    const leadPts = (i: number, lead0: number): Pt[] => {
      const q = tr[i] as Key;
      const pq = tr[Math.max(0, i - 1)] as Key;
      const h = dist(pq, q);
      if (h < 1e-6 || dist(q, c) <= 0.5) return [q, c];
      const ux = (q.x - pq.x) / h;
      const uy = (q.y - pq.y) / h;
      // The longest lead along his heading that stays inside the sideline margins and the end line.
      let lead = lead0;
      const lo = M.sidelineMarginYards;
      const hi = FIELD_WIDTH - M.sidelineMarginYards;
      if (ux > 1e-9) lead = Math.min(lead, Math.max(0, (hi - q.x) / ux));
      if (ux < -1e-9) lead = Math.min(lead, Math.max(0, (lo - q.x) / ux));
      if (uy > 1e-9) lead = Math.min(lead, Math.max(0, (bounds.maxY - q.y) / uy));
      if (lead <= 1e-3) return [q, c];
      return [q, { x: q.x + ux * lead, y: q.y + uy * lead }, c];
    };
    /** The most lateral acceleration (yd/s^2, screen clock) along built keys, from his heading's turn between keys. */
    const lateralOf = (ks: readonly Key[]): number => {
      let mx = 0;
      for (let j = 2; j < ks.length; j++) {
        const a0 = ks[j - 2] as Key;
        const a1 = ks[j - 1] as Key;
        const a2 = ks[j] as Key;
        const v1x = (a1.x - a0.x) / step;
        const v1y = (a1.y - a0.y) / step;
        const v2x = (a2.x - a1.x) / step;
        const v2y = (a2.y - a1.y) / step;
        const sp1 = Math.hypot(v1x, v1y);
        if (sp1 < 1e-9) continue;
        mx = Math.max(mx, (Math.abs(v1x * v2y - v1y * v2x) / sp1 / step) * 1e6);
      }
      return mx;
    };
    /** His turn at the lead point toward the catch, in degrees (0 when straight on). */
    const turnOf = (pts: readonly Pt[], i: number): number => {
      const q = tr[i] as Key;
      const pq = tr[Math.max(0, i - 1)] as Key;
      const a = pts.length > 2 ? (pts[1] as Pt) : q;
      const hx = q.x - pq.x;
      const hy = q.y - pq.y;
      const cx = c.x - a.x;
      const cy = c.y - a.y;
      const n = Math.hypot(hx, hy) * Math.hypot(cx, cy);
      return n < 1e-9 ? 0 : (Math.acos(Math.max(-1, Math.min(1, (hx * cx + hy * cy) / n))) * 180) / Math.PI;
    };
    const lenOf = (pts: readonly Pt[]): number => pts.reduce((s2, q, j) => (j === 0 ? 0 : s2 + dist(pts[j - 1] as Pt, q)), 0);
    let eased: Key[] | null = null;
    if (bestD !== Infinity && bendLen(li) / Math.max(1e-6, tc - (tr[li] as Key).t) < M.continuePace * vOf(li)) {
      for (let i = li + 1; i < tr.length; i++) {
        const q = tr[i] as Key;
        const tau = tc - q.t;
        if (q.t > tc - step) break;
        const pts = leadPts(i, leadOf(tr[Math.max(0, i - 1)] as Key, q, dist(q, c)));
        const turn = turnOf(pts, i);
        if (turn > M.fillet.sharpDeg) break;
        const need = lenOf(pts) / Math.max(1e-6, tau);
        if (need > M.routePace * top) break;
        const v = vOf(i);
        if (need < M.continuePace * v || Math.abs(need - v) / Math.max(1e-9, acc) > tau / 2) continue;
        const built = drive(pts, q.t, Math.max(q.t + step, tc), { accelMs: accOf(id), decelMs: M.decelMs, restStart: false, restEnd: false, keyMs: step, fillet: M.fillet, v0: speedAt(tr, q.t) });
        if (lateralOf(join([tr[Math.max(0, i - 1)] as Key], built)) / 1e6 <= latOf()) {
          li = i;
          eased = built;
          break;
        }
      }
    }
    const p0 = tr[li] as Key;
    const prev = tr[Math.max(0, li - 1)] as Key;
    const hd = dist(prev, p0);
    const dd = dist(p0, c);
    // The bend: on along his heading a little, then a rounded turn to the catch point, at one speed.
    const lead = leadOf(prev, p0, dd);
    const bendPts = hd > 1e-6 && dd > 0.5 && lead > 1e-3 ? [p0, { x: p0.x + ((p0.x - prev.x) / hd) * lead, y: p0.y + ((p0.y - prev.y) / hd) * lead }, c] : [p0, c];
    legStops.set(id, [p0.t]);
    const curve = eased ?? drive(bendPts, p0.t, Math.max(p0.t + step, tc), { accelMs: accOf(id), decelMs: M.decelMs, restStart: false, restEnd: false, keyMs: step, fillet: M.fillet, v0: speedAt(tr, p0.t) });
    return join(tr.slice(0, li + 1), curve);
  }

  /**
   * An incompletion on the screen clock (DECISIONS.md, "Incompletions drawn as misses", designed,
   * display only; spec amendment 2026-11-15, A2 to A5). The throw and the arrival are already
   * fixed by the aim point; here geometry picks where the ball lands at the arrival, never chance:
   * a break-up by the coverage defender who can get a hand there at his top speed or slower, else
   * an overthrow (he runs upfield), a throw behind him (he crosses) or a short throw (he sits or
   * comes back). Pushes the ball's flight, its roll or deflection, the jump to the spot, the label
   * and the breaker's converge. Nothing here changes a frame before the throw.
   */
  function resolveMiss(m: NonNullable<Plan["miss"]>): { kind: MissKind | null; at: Pt; breaker: { id: string; hand: Pt } | null; target: { id: string; throwT: number; catchT: number; reach: Pt; track: Key[]; drawn: Key[]; drawnFree: Key[] } | null } {
    const MS = M.miss;
    const tThrow = T(m.throwT);
    const tCatch = T(m.catchT);
    const unitOf2 = (a: Pt, b: Pt): Pt | null => {
      const L = dist(a, b);
      return L < 1e-9 ? null : { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    };
    const plus = (a: Pt, u: Pt, n: number): Pt => ({ x: a.x + u.x * n, y: a.y + u.y * n });
    // Off the field: up to outYards past a sideline or an end line, clamped there.
    const out = (q: Pt): Pt => ({ x: Math.max(-MS.outYards, Math.min(FIELD_WIDTH + MS.outYards, q.x)), y: Math.max(-ctx.endZoneYards - MS.outYards, Math.min(endLine + MS.outYards, q.y)) });
    // The drawn miss, set by the rules below (a closure sets the break-up, so it is one object).
    const sel: { kind: MissKind | null; P: Pt; breaker: string | null; hand: Pt | null } = { kind: null, P: out(m.aim), breaker: null, hand: null };
    let reach: Pt = { x: 0, y: 0 };
    let track: Key[] = [];
    let drawnTarget: Key[] = [];
    let drawnTargetFree: Key[] = [];
    let deflectFor: ((P: Pt, hand: Pt) => Pt) | null = null;
    if (m.id !== null) {
      const id = m.id;
      const coverOf = new Map<string, Key[]>();
      const cover = (x: OnFieldSlot & { index: number }): Key[] => {
        let ks = coverOf.get(x.id);
        if (ks === undefined) {
          const start = snapAt + startAfter(x.id);
          ks = defenseTrack(x, startOf.get(x.id) as Pt, start, liveEnd);
          coverOf.set(x.id, ks);
        }
        return ks;
      };
      // The ball until the throw, as it is drawn (the snap, then in the QB's hands), for the ring
      // that keeps marks off it: a breaker's spot at the throw is his drawn spot.
      const qk = qb !== undefined ? factKeys.get(qb) : undefined;
      const snapEnd = T(snapMs);
      const ballPre = (t: number): Pt => {
        if (t < snapEnd) {
          const f = Math.max(0, t - snapAt) / Math.max(1e-9, snapEnd - snapAt);
          return { x: ball0.x + (q0.x - ball0.x) * f, y: ball0.y + (q0.y - ball0.y) * f };
        }
        return qk !== undefined ? at(qk, t) : q0;
      };
      const stalkCover = (rid: string): readonly Key[] | undefined => {
        const st = stalkTarget(rid);
        const x = st === undefined ? undefined : slotOf.get(st.id);
        return x === undefined ? undefined : cover(x);
      };
      // His template track, the raw keys he is drawn from (a stalker shadows his man's coverage track).
      const md = missTargetDrawn(id, trackOf(id, snapAt, k, liveEnd, stalkCover).keys, tThrow, tCatch, ballPre);
      track = md.raw;
      drawnTarget = md.drawn;
      drawnTargetFree = md.drawnFree;
      // Where he is drawn at the arrival (natural motion on: through the governor), so the gap at
      // the arrival is the drawn gap.
      const drawn = md.drawn;
      const T0 = at(drawn, tCatch);
      // How the ball would ride with him: the longest stretch (ms) it stays within holdYards of his
      // drawn track, reach included, from just after the throw to the whistle, flight, roll and rest.
      const tWhistle = T(plan.whistle);
      const tRolled = T(m.catchT + MS.rollMs);
      const Rr = Math.min(MS.reachMs, tCatch - tThrow);
      const holdRisk = (P: Pt, F: Pt): number => {
        const u = unitOf2(at(drawn, tCatch), P);
        const rch = u === null ? { x: 0, y: 0 } : plus({ x: 0, y: 0 }, u, Math.min(MS.reachYards, dist(at(drawn, tCatch), P)));
        let run = 0;
        let worst = 0;
        for (let t = tThrow + 100; t <= tWhistle - step + 1e-9; t += step) {
          const b = t <= tCatch ? { x: m.from.x + ((P.x - m.from.x) * (t - tThrow)) / (tCatch - tThrow), y: m.from.y + ((P.y - m.from.y) * (t - tThrow)) / (tCatch - tThrow) } : t <= tRolled ? { x: P.x + ((F.x - P.x) * (t - tCatch)) / Math.max(1e-6, tRolled - tCatch), y: P.y + ((F.y - P.y) * (t - tCatch)) / Math.max(1e-6, tRolled - tCatch) } : F;
          const f = Rr <= 0 ? 0 : Math.max(0, Math.min(1, t <= tCatch ? (t - (tCatch - Rr)) / Rr : (tCatch + Rr - t) / Rr));
          const wv = f * f * (3 - 2 * f);
          const q = at(drawn, t);
          const d0 = Math.hypot(q.x + rch.x * wv - b.x, q.y + rch.y * wv - b.y);
          run = d0 < HOLD_YARDS ? run + step : 0;
          worst = Math.max(worst, run);
        }
        return worst;
      };
      const rollTo = (P: Pt): Pt => out(plus(P, unitOf2(m.from, P) ?? { x: 0, y: 1 }, MS.rollYards));
      deflectFor = (P: Pt, hand: Pt): Pt => {
        // Across the line between the target and the breaker (P lies on it, so "away from their
        // midpoint" along it would fly into one of them): the side where the ball rides with nobody,
        // else the side the ball was flying.
        const reachedT = at(drawn, tCatch);
        const line = unitOf2(reachedT, hand);
        const fly = unitOf2(m.from, P) ?? { x: 0, y: 1 };
        if (line === null) return out(plus(P, fly, MS.breakup.deflectYards));
        const n = { x: -line.y, y: line.x };
        const side = n.x * fly.x + n.y * fly.y >= 0 ? 1 : -1;
        const A = out(plus(P, { x: n.x * side, y: n.y * side }, MS.breakup.deflectYards));
        const B = out(plus(P, { x: -n.x * side, y: -n.y * side }, MS.breakup.deflectYards));
        return holdRisk(P, A) < HOLD_MS || holdRisk(P, B) >= holdRisk(P, A) ? A : B;
      };
      const v = velocity(drawn, tCatch, step);
      const vRaw = Math.hypot(v.x, v.y) * 1000 * k;
      const heading: Pt = vRaw > 1e-9 ? { x: v.x / Math.hypot(v.x, v.y), y: v.y / Math.hypot(v.x, v.y) } : { x: 0, y: 1 };
      // The breakers: non-rushing CBs, safeties and linebackers the event doesn't name (A3): no
      // participant, fouler or standout, so nobody whose number or ring shows is drawn breaking it up.
      const shown = new Set<string>([...named, ...(parts.foulers ?? []), ...(tackler !== null ? [tackler] : []), ...(star !== undefined ? [star.player] : [])]);
      const cands = defSlots
        .map((x) => slotOf.get(x.id) as OnFieldSlot & { index: number })
        .filter((x) => (x.position === "CB" || x.position === "S" || x.position === "LB") && !shown.has(x.id) && !coverPlan(x, startOf.get(x.id) as Pt).rusher);
      const dt = Math.max(1, tCatch - tThrow);
      const breakupWith = (x: OnFieldSlot & { index: number }): { P: Pt; hand: Pt; pace: number } => {
        const S = at(ringFix(cover(x), ballPre, ring, snapWindowEnd, tThrow, "radial", 1), tThrow);
        const u = unitOf2(T0, S) ?? { x: 0, y: 1 };
        const p = out(plus(T0, u, MS.breakup.gapYards));
        // His hand at handYards from the ball on his side of it, never on top of it.
        const h = plus(p, unitOf2(p, S) ?? u, MS.breakup.handYards);
        const D = dist(S, h);
        const top = (topOf(x.id) / k) / 1000;
        const pace = D / (Math.max(1, dt - accOf(x.id) / 2) * top);
        return { P: p, hand: h, pace };
      };
      let best: { x: OnFieldSlot & { index: number }; P: Pt; hand: Pt; pace: number } | null = null;
      for (const x of cands) {
        const b = breakupWith(x);
        if (best === null || b.pace < best.pace - 1e-9) best = { x, ...b };
      }
      const force = ctx.forceMiss;
      const useBreakup = (b: NonNullable<typeof best>): void => {
        sel.kind = "breakup";
        sel.P = b.P;
        sel.hand = b.hand;
        sel.breaker = b.x.id;
      };
      if (best !== null && (force === "breakup" || (force === undefined && best.pace <= MS.breakup.maxPace))) useBreakup(best);
      else {
        const up = heading.y;
        const moving = vRaw >= MS.movingYps;
        const geo: MissKind = moving && up >= Math.SQRT1_2 ? "overthrow" : moving && up > -Math.SQRT1_2 ? "behind" : "short";
        const pOf = (kind: MissKind, extra = 0): Pt =>
          kind === "overthrow" ? out(plus(T0, heading, MS.overYards + extra)) : kind === "behind" ? out(plus(T0, heading, -(MS.behindYards + extra))) : out(plus(T0, unitOf2(T0, m.from) ?? { x: 0, y: -1 }, MS.shortYards + extra));
        if (force !== undefined && force !== "breakup") {
          sel.kind = force;
          sel.P = pOf(force);
        } else {
          // The clear check (A3): a defender this near a loose ball would read as a dropped
          // interception. Every defender counts, where he will be drawn at the arrival.
          const near = (P: Pt): { x: OnFieldSlot & { index: number }; d: number } | null => {
            let n: { x: OnFieldSlot & { index: number }; d: number } | null = null;
            // A point an earlier drawing of this play showed a defender near (timeline's redraw):
            // where he was actually drawn, not the estimate.
            const was = missSeen.find((w) => dist(w.P, P) < 1e-6 && slotOf.has(w.id));
            if (was !== undefined) return { x: slotOf.get(was.id) as OnFieldSlot & { index: number }, d: was.d };
            // A defender an earlier drawing showed near the ball counts where he was drawn, too: a
            // pursuer at the arrival is about there wherever nearby the ball lands.
            for (const w of missSeen) {
              const dd = dist(w.at, P);
              if (slotOf.has(w.id) && dd < MS.clearYards + MS.clearMarginYards && (n === null || dd < n.d)) n = { x: slotOf.get(w.id) as OnFieldSlot & { index: number }, d: dd };
            }
            for (const s0 of defSlots) {
              const x = slotOf.get(s0.id) as OnFieldSlot & { index: number };
              const dd = dist(predictAt(x, P, tThrow, tCatch, m.from, ballPre, cover), P);
              if (dd < MS.clearYards + MS.clearMarginYards && (n === null || dd < n.d)) n = { x, d: dd };
            }
            return n;
          };
          // A miss is drawn only where it reads as one: nobody within clearYards of P at the
          // arrival, and the ball never rides along with the target (R-C18) on its flight, roll or rest.
          // And the ball lands at least the smallest miss distance off where he is drawn (R-C16), which
          // a point clamped at an end line or sideline (outYards) may not be.
          const missMin = Math.min(MS.overYards, MS.behindYards, MS.shortYards);
          const farEnough = (P: Pt): boolean => dist(T0, P) >= missMin - 1e-9;
          const ok = (P: Pt): boolean => near(P) === null && farEnough(P) && holdRisk(P, rollTo(P)) < HOLD_MS;
          sel.kind = geo;
          sel.P = pOf(geo);
          const n0 = near(sel.P);
          // That defender breaks it up when he can: an eligible one, inside the break-up's pace limit.
          const redrawn = n0 !== null && cands.some((c) => c.id === n0.x.id) ? { x: n0.x, ...breakupWith(n0.x) } : null;
          if (redrawn !== null && redrawn.pace <= MS.breakup.maxPace) useBreakup(redrawn);
          else if (!ok(sel.P)) {
            // One who can't (a lineman, a rusher, or too far to get a hand there), or a ball that
            // would ride with him: the ball goes where it reads as a miss. The other kinds of miss
            // in order, then his kind's distance in other directions around him, nearest to his
            // kind's first, then farther off; else wherever it is clearest (engineer, 2026-11-15,
            // display only; an open reading in the spec amendment).
            const tries: { kind: MissKind; P: Pt }[] = [];
            for (const kk of [geo, ...(["overthrow", "behind", "short"] as const).filter((x) => x !== geo)]) tries.push({ kind: kk, P: pOf(kk) });
            const g0 = pOf(geo);
            const r0 = Math.max(1e-6, dist(T0, g0));
            const a0 = Math.atan2(g0.y - T0.y, g0.x - T0.x);
            for (const extra of [0, 1, 2])
              for (const deg of [30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
                const ang = a0 + (deg * Math.PI) / 180;
                tries.push({ kind: geo, P: out({ x: T0.x + Math.cos(ang) * (r0 + extra), y: T0.y + Math.sin(ang) * (r0 + extra) }) });
              }
            let pick: { kind: MissKind; P: Pt; score: number } | null = null;
            for (const t of tries) {
              const nn = near(t.P);
              const held = holdRisk(t.P, rollTo(t.P)) >= HOLD_MS || !farEnough(t.P);
              const score = (nn === null ? 100 : nn.d) - (held ? 1000 : 0);
              if (pick === null || score > pick.score + 1e-9) pick = { ...t, score };
              if (nn === null && !held) break;
            }
            if (pick !== null) {
              sel.kind = pick.kind;
              sel.P = pick.P;
            }
          }
        }
      }
      // A1: in the last reachMs he may reach toward the ball, at most reachYards off his track.
      const toBall = unitOf2(T0, sel.P);
      reach = toBall === null ? { x: 0, y: 0 } : plus({ x: 0, y: 0 }, toBall, Math.min(MS.reachYards, dist(T0, sel.P)));
    }
    const { kind, P, breaker, hand } = sel;
    // A4: the flight ends at P on the ground at the arrival, then a deflection (a break-up) or a roll.
    // For its first two keys it flies as if to the aim point A, whatever the kind of miss: every
    // mark's first key after the throw is then the same for each kind, so no frame up to the throw
    // can depend on it (R-C20). Two keys, not one: that first key (at most one key after the throw)
    // reads the ball half a key past itself for the ball's line of flight (natural motion's ring,
    // decorate), and a frame just before the throw is drawn between the key before it and that one.
    // The same parabola of size over the whole flight, in two pieces.
    const flightRaw = Math.max(1e-6, m.catchT - m.throwT);
    const d1 = Math.min(flightRaw / 2, (2 * step) / k);
    const f1 = d1 / flightRaw;
    const size = (f: number): number => (1 - f) * (1 - 2 * f) + 4 * f * (1 - f) * m.apex + f * (2 * f - 1) * MISS_GROUND;
    const E: Pt = { x: m.from.x + (m.aim.x - m.from.x) * f1, y: m.from.y + (m.aim.y - m.from.y) * f1 };
    plan.ball.push({ kind: "move", pts: [m.from, E], t0: m.throwT, t1: m.throwT + d1, apex: size(f1 / 2), endScale: size(f1), keepScale: true });
    plan.ball.push({ kind: "move", pts: [E, P], t0: m.throwT + d1, t1: m.catchT, startScale: size(f1), apex: size((1 + f1) / 2), endScale: MISS_GROUND, keepScale: true, joinPrev: true });
    const F: Pt = kind === "breakup" && hand !== null && deflectFor !== null ? (deflectFor as (P: Pt, hand: Pt) => Pt)(P, hand) : out(plus(P, unitOf2(m.from, P) ?? { x: 0, y: 1 }, MS.rollYards));
    const rolled = m.catchT + MS.rollMs;
    plan.ball.push({ kind: "move", pts: [P, F], t0: m.catchT, t1: rolled, apex: MISS_GROUND, endScale: MISS_GROUND, startScale: MISS_GROUND, keepScale: true });
    plan.labels.push({ text: "Incomplete", at: F, t: rolled, source: "incomplete" });
    // It rests there, on the ground beside its label, until the whistle; then it jumps to the spot.
    plan.ball.push({ kind: "move", pts: [F, F], t0: rolled, t1: plan.whistle, apex: MISS_GROUND, endScale: MISS_GROUND, startScale: MISS_GROUND });
    plan.ball.push({ kind: "jump", to: { x: MID_X, y: end?.spot ?? los }, t: plan.whistle });
    // A5: the breaker is exactly his unnamed self until the throw (he is built and governed as
    // one), then gets a hand to the ball and idles (naturalPass redraws him from the throw on).
    return { kind, at: P, breaker: breaker !== null && hand !== null ? { id: breaker, hand } : null, target: m.id === null ? null : { id: m.id, throwT: tThrow, catchT: tCatch, reach, track, drawn: drawnTarget, drawnFree: drawnTargetFree } };
  }

  /**
   * The clear check's view of a defender at the arrival (A3), with the ball flying from `from` at
   * the throw to P at the arrival: his coverage track (a lineman his engaged step), then his pursuit
   * from his read, as build() draws him. An estimate: the governor may still move him a little,
   * which miss.clearMarginYards allows for.
   */
  function predictAt(x: OnFieldSlot & { index: number }, P: Pt, tThrow: number, tCatch: number, from: Pt, ballPre: (t: number) => Pt, cover: (x: OnFieldSlot & { index: number }) => Key[]): Pt {
    const set = startOf.get(x.id) as Pt;
    const start = snapAt + startAfter(x.id);
    const top = topOf(x.id) / k;
    const accel = accOf(x.id);
    const lineman = x.position === "DL" && contactFamily !== null;
    // The ball as it will be drawn: the flight to P, then its roll on along the flight.
    const L = dist(from, P);
    const F = L < 1e-9 ? P : { x: P.x + ((P.x - from.x) / L) * M.miss.rollYards, y: P.y + ((P.y - from.y) / L) * M.miss.rollYards };
    const tRoll = tCatch + M.miss.rollMs * k;
    const fly = (t: number): Pt => (t <= tThrow ? ballPre(t) : t <= tCatch ? { x: from.x + ((P.x - from.x) * (t - tThrow)) / (tCatch - tThrow), y: from.y + ((P.y - from.y) * (t - tThrow)) / (tCatch - tThrow) } : t <= tRoll ? { x: P.x + ((F.x - P.x) * (t - tCatch)) / (tRoll - tCatch), y: P.y + ((F.y - P.y) * (t - tCatch)) / (tRoll - tCatch) } : F);
    // A lineman's release is read against this ball (the drawn one doesn't exist yet), its ring smaller in the air.
    const t0 = lineman ? releaseWith(x.id, fly, (t) => (t > tThrow && t < tCatch ? Math.min(ring, NAT.flightRingYards) : ring)) : Math.max(start + 4 * step, read + readOf(x.id));
    const keys = lineman ? linemanSteps(x, "X", defStart, set, start, top, accel, contactFamily as string, t0).engaged : cover(x);
    if (t0 >= tCatch - 1e-9) return at(keys, tCatch);
    const chase = pursue({ start: at(keys, t0), vel: velocity(keys, t0, step), t0, t1: tCatch, ball: fly, topSpeed: top, accelMs: accel, leadMs: pursuitLead(x.id), turnDegPerS: pursuitTurn(x.id), ring, brakeYards: M.pursuit.brakeYards, ...(lineman ? {} : { corridor: { half: M.pursuit.corridorHalfYards, ms: M.pursuit.corridorMs, ease: true } }), keyMs: step, lateral: latOf(x.id) });
    // Nearer of the two: chasing as drawn, or still in his coverage or block (the drawn chase eases
    // in, and the ring in flight is smaller than the one pursuit keeps).
    const c = at(chase, tCatch);
    const still = at(keys, tCatch);
    return dist(c, P) <= dist(still, P) ? c : still;
  }

  /**
   * A1: the miss target's raw keys (his template track, kept off the ball until the throw) and how
   * he is drawn: natural motion's decorate with the options naturalPass gives a mark like him (no
   * anchors, no hand fight, his ring to the throw, the settle from the whistle), the ball before the
   * throw as it is drawn. naturalPass draws him from these keys, so P is placed off where he is.
   */
  function missTargetDrawn(id: string, track: readonly Key[], tThrow: number, tCatch: number, ballPre: (t: number) => Pt): { raw: Key[]; drawn: Key[]; drawnFree: Key[] } {
    const set = startOf.get(id) as Pt;
    const R0 = 1.5;
    const inAir = (t: number): boolean => t >= tThrow - 1e-9 && t <= tCatch + 1e-9;
    const radius = (t: number): number => (inAir(t) ? Math.min(R0, NAT.flightRingYards) : R0);
    const raw = ringFix([...track], ballPre, R0, snapWindowEnd, tThrow, "radial", -1, radius);
    const keys = join([{ t: 0, ...set }, { t: snapAt, ...set }], raw).filter((q) => q.t <= liveEnd + 1e-9);
    if (!natural || live <= 0) return { raw, drawn: keys, drawnFree: keys };
    const topS = topOf(id) / k;
    const accMs = accOf(id);
    const { keys: drawn, free: drawnFree } = decorateBoth(keys, {
      keyMs: step,
      from: snapAt,
      live: liveEnd,
      dep: tThrow,
      top: topS / 1000,
      anchors: [],
      blendMs: NAT.anchorBlendMs,
      arcs: [],
      wobble: { share: NAT.wobble.share, ...periodOf(id, "wobble", NAT.wobble.periodMinMs, NAT.wobble.periodMaxMs) },
      offset: null,
      idle: { yards: NAT.idle.swayYards, ...periodOf(id, "idle", NAT.idle.periodMinMs, NAT.idle.periodMaxMs), minYps: NAT.idle.minYps, rampMs: NAT.idle.rampMs, from: snapAt + startAfter(id) + accMs / 2, holds: [] },
      ring: { ball: ballPre, radius: Math.min(R0, NAT.flightRingYards), heldRadius: R0, from: snapWindowEnd, to: tThrow, sideways: false, flights: [[tThrow, Math.max(tThrow + 1, tCatch)]] },
      settleFrom: liveEnd,
      demanded: [],
      cap: capOf(id),
    }, wantFree);
    return { raw, drawn, drawnFree };
  }

  /**
   * A1: the target's reach toward the ball, an offset of `r` blended in over the last reachMs
   * before the arrival and back out over the same time (never before the throw).
   */
  function withReach(tr: Key[], tThrow: number, tc: number, r: Pt): Key[] {
    const R = Math.min(M.miss.reachMs, tc - tThrow);
    if (Math.hypot(r.x, r.y) < 1e-9 || R <= 0) return tr;
    const a = tc - R;
    const b = Math.min(tc + R, liveEnd);
    const w = (t: number): number => {
      const f = Math.max(0, Math.min(1, t <= tc ? (t - a) / R : (tc + R - t) / R));
      return f * f * (3 - 2 * f);
    };
    const mid = [...grid(a, tc, step), ...grid(tc, b, step).slice(1)].map((t) => {
      const p = at(tr, t);
      const ww = w(t);
      return { t, x: p.x + r.x * ww, y: p.y + r.y * ww };
    });
    return join(tr.filter((q) => q.t < a - 1e-9), mid, tr.filter((q) => q.t > b + 1e-9));
  }

  /**
   * A5: the breaker from the throw on: from where he is drawn at the throw to his hand point at the
   * arrival (resolveMiss checked the pace), then a settle. Before the throw his keys are untouched.
   */
  function breakerRun(ks: readonly Key[], id: string, tThrow: number, tc: number, hand: Pt): Key[] {
    const p = at(ks, tThrow);
    const head = join(ks.filter((q) => q.t < tThrow - 1e-9), [{ t: tThrow, ...p }]);
    const run = drive([p, hand], tThrow, Math.max(tThrow + step, tc), { accelMs: accOf(id), decelMs: M.decelMs, restStart: false, restEnd: false, keyMs: step, v0: speedAt(ks, tThrow) });
    const keys = join(head, run);
    const last = keys[keys.length - 1] as Key;
    return last.t < liveEnd - step ? join(keys, sitAfter(keys, last, liveEnd, id)) : keys;
  }

  /** After his last leg a fact mark that settles (the QB after his run fake): a sit drift. */
  function sitAfter(keys: readonly Key[], last: Key, t1: number, id: string): Key[] {
    const prev = at(keys, last.t - step);
    const L = dist(prev, last);
    const dir = L < 1e-9 ? { x: 0, y: -1 } : { x: (last.x - prev.x) / L, y: (last.y - prev.y) / L };
    return sitDrift(last, dir, (M.sit.pace * topOf(id)) / k / 1000, sitYards(M.sit.maxYards), last.t, t1, step).slice(1);
  }

  /**
   * His cruise wobble (NM5). When the extension rescales the play, the ball carrier's is set on the clock the
   * play had without it (its period, phase and fade scale with k / kPlain), so on the raw clock he is drawn as
   * with no extension (TM-C7). Everyone else, and every play the extension doesn't rescale, as before.
   */
  function wobbleOf(id: string): { share: number; period: number; phase: number; rampScale?: number } {
    const w = periodOf(id, "wobble", NAT.wobble.periodMinMs, NAT.wobble.periodMaxMs);
    const q = k / kPlain;
    if (!extended || (id !== plan.holder && id !== fumbler) || Math.abs(q - 1) < 1e-12) return { share: NAT.wobble.share, ...w };
    const P = w.period * q;
    return { share: NAT.wobble.share, period: P, phase: w.phase + (2 * Math.PI * snapAt) / w.period - (2 * Math.PI * snapAt) / P, rampScale: q };
  }

  /**
   * TM-C7: a re-timed carry is drawn no faster than `capYps` (yd/s, raw clock), his peak with no extension.
   * From the first key after the event and the start of his carry on, his progress along his own drawn path is held to that speed and
   * catches up when he is slower, so his places and his place at the whistle are unchanged.
   */
  function capCarry(g: Key[], capYps: number): Key[] {
    // From the event and the start of his carry (the catch): his place there is kept, so no frame before them changes.
    const carryAt = Math.min(...(holdsOf.get(plan.holder as string) ?? [[liveEnd, liveEnd]]).map((h) => h[0]));
    // A carry with no run (caught on the dead spot) is held from the catch itself.
    const from = carryAt <= eventT + 1e-9 || capYps < 0.05 ? Math.max(eventT, carryAt) : Math.max(afterEvent, Math.ceil(carryAt / step - 1e-9) * step);
    if (from >= liveEnd - step) return g;
    const dt = 5;
    // On the 5 ms grid after `from` (which holds every key time), so a key up to F (TM6b.2) is a sample of
    // his own and never mixes in a place after it.
    const ts: number[] = [from];
    for (let t = Math.floor(from / dt + 1e-9) * dt + dt; t < liveEnd - 1e-9; t += dt) ts.push(t);
    ts.push(liveEnd);
    const P = ts.map((t) => at(g, t));
    const S: number[] = [0];
    for (let i = 1; i < P.length; i++) S.push((S[i - 1] as number) + dist(P[i - 1] as Pt, P[i] as Pt));
    const per = (capYps / 1000) / k;
    let s = 0;
    let j = 0;
    const keys: Key[] = ts.map((t, i) => {
      if (i > 0) s = i === ts.length - 1 ? (S[i] as number) : Math.min(s + per * (t - (ts[i - 1] as number)), Math.max(S[i] as number, s));
      while (j < P.length - 2 && (S[j + 1] as number) < s) j++;
      const a = P[j] as Pt;
      const b = P[j + 1] ?? a;
      const L = (S[j + 1] ?? S[j] as number) - (S[j] as number);
      const f = L < 1e-12 ? 0 : (s - (S[j] as number)) / L;
      return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    });
    return join(g.filter((q) => q.t < from - 1e-9), keys, g.filter((q) => q.t > liveEnd + 1e-9));
  }

  /**
   * His idle sway (NM7): for the ball carrier or the fumbler on a play the extension rescales, on the clock the
   * play had without it (period, phase, ramp and the speed it starts below), as his wobble is (TM-C7, LC-C5).
   */
  function idleOf(id: string): { period: number; phase: number; minYps: number; rampMs: number } {
    const w = periodOf(id, "idle", NAT.idle.periodMinMs, NAT.idle.periodMaxMs);
    const q = k / kPlain;
    if (!extended || (id !== plan.holder && id !== fumbler) || Math.abs(q - 1) < 1e-12) return { ...w, minYps: NAT.idle.minYps, rampMs: NAT.idle.rampMs };
    const P = w.period * q;
    return { period: P, phase: w.phase + (2 * Math.PI * snapAt) / w.period - (2 * Math.PI * snapAt) / P, minYps: NAT.idle.minYps / q, rampMs: NAT.idle.rampMs * q };
  }

  /**
   * A tackler on a play that ends in no tackle (he pursues, TM-C1): from his departure, N1's speed at every
   * key (over the keys either side) is held to `capYps` by pulling the key after toward the one before.
   */
  function capPerKey(g: Key[], from: number, capYps: number): Key[] {
    const A = (capYps / 1000) * 2 * step;
    const i0 = Math.ceil(from / step - 1e-9);
    const iN = Math.floor(liveEnd / step + 1e-9);
    if (iN <= i0) return g;
    const P = new Map<number, Pt>();
    for (let i = i0 - 1; i <= iN + 1; i++) P.set(i, at(g, Math.min(i * step, liveEnd)));
    for (let i = i0; i <= iN; i++) {
      const a = P.get(i - 1) as Pt;
      const b = P.get(i + 1) as Pt;
      const d = dist(a, b);
      if (d > A) P.set(i + 1, { x: a.x + ((b.x - a.x) * A) / d, y: a.y + ((b.y - a.y) * A) / d });
    }
    const keys: Key[] = [];
    for (let i = i0 + 1; i <= iN; i++) keys.push({ t: i * step, ...(P.get(i) as Pt) });
    if (iN * step < liveEnd - 1e-9) keys.push({ t: liveEnd, ...(P.get(iN + 1) as Pt) });
    return join(g.filter((q) => q.t <= i0 * step + 1e-9), keys, g.filter((q) => q.t > liveEnd + 1e-9));
  }

  /** TM-C1's reading of the tackler as drawn: N1's speed at every key from his departure to the whistle, against TOP_SHARE x his own top. */
  function probeOf(m: TLMark): TackleProbe {
    const dep = pursueAtOf.get(m.playerId) ?? eventT;
    const legMs = liveEnd - dep;
    const cap = (TOP_SHARE * topOf(m.playerId)) / k;
    if (tackleLate) return { over: Infinity, legMs };
    let v = 0;
    for (let t = Math.ceil(dep / step - 1e-9) * step; t <= liveEnd + 1e-9; t += step) v = Math.max(v, (dist(at(m.keys, t - step), at(m.keys, t + step)) / (2 * step)) * 1000);
    for (const d of m.nat?.demanded ?? []) if (d.t0 >= dep - 1e-6) v = Math.max(v, d.mean);
    return { over: v / (cap * (1 - 1e-9)), legMs };
  }

  /** What a stalking blocker shadows: the tackler's departure reaches him from two keys after the event, so none of his frames up to it change (R-C9). */
  function stalkedKeys(id: string, keys: readonly Key[]): readonly Key[] {
    const self = selfUntil.get(id);
    const from = afterEvent + step;
    if (self === undefined || (depOf.get(id) ?? Infinity) > from) return keys;
    return join(
      keys.filter((q) => q.t < from + NAT.anchorBlendMs).map((q) => {
        const f = 1 - smoothstepT((q.t - from) / NAT.anchorBlendMs);
        const p = at(self.keys, q.t);
        return { t: q.t, x: q.x + (p.x - q.x) * f, y: q.y + (p.y - q.y) * f };
      }),
      keys.filter((q) => q.t >= from + NAT.anchorBlendMs),
    );
  }

  /** When the tackler leaves (TM2): at `t`, or a key before a whistle too early for him, which the extension moves (TM6). */
  function leaveAt(t: number): number {
    if (t > liveEnd - 2 * step) tackleLate = true;
    return Math.min(t, liveEnd - step);
  }

  /** TM7: a tackler with legs of his own leaves when the last of them ends, or at his event if that is later. */
  function ownLegsTackle(id: string, keys: readonly Key[]): Key[] {
    const cut = leaveAt(Math.max(eventT, (keys[keys.length - 1] as Key).t));
    const head = join(keys.filter((q) => q.t < cut), [{ t: cut, ...at(keys, cut) }]);
    legStops.set(id, [cut]);
    pursueAtOf.set(id, cut);
    delayOf.set(id, 0);
    return join(head, tackleRun(id, head[head.length - 1] as Key, velocity(keys, cut, step)));
  }

  /**
   * TM6, TM9: the tackler's run on a scrimmage play, from where he leaves to the ball at the whistle,
   * arriving at rest, with his own speed-up (from the part of his speed that goes his way). Until a pass
   * arrives he keeps `ring` yards from the catch point, unless he was inside that when he left: he goes around it
   * on the way to a dead spot outside it, else comes up to its edge and closes when the ball is there.
   */
  function tackleRun(id: string, from: Key, vel: Pt): Key[] {
    const F = finalBall;
    // A play that ends in no tackle (a touchdown, nobody holding the ball): nobody is tackled, so he
    // pursues the ball at no more than his own top speed and may arrive late or not at all (lead ruling, 2026-11-25).
    if (!extends_) {
      const side = slotOf.get(id)?.side ?? "X";
      const R = side === "X" ? ring : 2;
      const v = Math.hypot(vel.x, vel.y);
      const vmax = topOf(id) / k / 1000;
      const v0 = v > vmax ? { x: (vel.x / v) * vmax, y: (vel.y / v) * vmax } : vel;
      return pursue({ start: from, vel: v0, t0: from.t, t1: liveEnd, ball: ballAt, topSpeed: topOf(id) / k, accelMs: accOf(id), leadMs: pursuitLead(id), turnDegPerS: pursuitTurn(id), ring: R, ringAt: flightR(R), ringCap: true, brakeYards: M.pursuit.brakeYards, keyMs: step, lateral: latOf(id) });
    }
    if (from.t >= liveEnd - step) return [{ t: liveEnd, ...F }];
    const len = dist(from, F);
    const run = (pts: readonly Pt[], t0: number, t1: number, v0: number, stop: boolean): Key[] => drive(pts, t0, t1, { accelMs: accOf(id), decelMs: M.convergeMs, restStart: false, restEnd: stop, keyMs: step, fillet: M.fillet, v0 });
    const toward = (p: Pt): number => {
      const L = dist(from, p);
      return L < 1e-9 ? 0 : Math.max(0, Math.min(topOf(id) / k / 1000, (vel.x * (p.x - from.x) + vel.y * (p.y - from.y)) / L));
    };
    const bow = Math.min(1, len / 10);
    const mid: Pt = { x: (from.x + F.x) / 2 + (from.x <= F.x ? -bow : bow), y: (from.y + F.y) / 2 };
    const straight = run([from, mid, F], from.t, liveEnd, toward(mid), true);
    const c = plan.arrive?.at;
    const tc = plan.arrive === null ? 0 : T(plan.arrive.t);
    if (c === undefined || tc <= from.t + 1e-6 || dist(from, c) < ring) return straight;
    const R = Math.min(ring + OFF_CATCH, dist(from, c));
    const near = (ks: readonly Key[]): boolean => grid(from.t, Math.min(tc, liveEnd), step / 2).some((t) => dist(at(ks, t), c) < R - 1e-6);
    if (!near(straight)) return straight;
    if (dist(F, c) > R) {
      const pts = around(from, F, c, R);
      const wide = run(pts, from.t, liveEnd, toward(pts[1] ?? F), true);
      if (!near(wide)) return wide;
    }
    if (tc >= liveEnd - step) return straight;
    const u = { x: (from.x - c.x) / dist(from, c), y: (from.y - c.y) / dist(from, c) };
    const edge = { x: c.x + u.x * R, y: c.y + u.y * R };
    const up = run([from, edge], from.t, tc, toward(edge), false);
    const vIn = dist(from, edge) < 1e-6 ? 0 : speedAt(up, tc);
    return join(up, [{ t: tc, ...edge }], run([edge, F], tc, liveEnd, vIn, true));
  }

  /** The way from a to b around the circle of radius R at c, on the shorter side: a tangent, the arc, a tangent. */
  function around(a: Pt, b: Pt, c: Pt, R: number): Pt[] {
    const angle = (p: Pt): number => Math.atan2(p.y - c.y, p.x - c.x);
    const open = (p: Pt): number => Math.acos(Math.min(1, R / Math.max(R, dist(p, c))));
    const turn = ((angle(b) - angle(a) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const sgn = turn >= 0 ? 1 : -1;
    const a0 = angle(a) + sgn * open(a);
    const sweep = Math.abs(turn) - open(a) - open(b);
    if (sweep <= 0) return [a, b];
    const n = Math.max(1, Math.ceil(sweep / (Math.PI / 6)));
    // Corners a little outside the circle, so the rounded line between them stays off it.
    const Rc = R / Math.cos(sweep / n / 2);
    return [a, ...Array.from({ length: n }, (_, i) => a0 + sgn * ((i + 0.5) * sweep) / n).map((th) => ({ x: clampX(c.x + Rc * Math.cos(th)), y: c.y + Rc * Math.sin(th) })), b];
  }

  /** The engine's tackler: from where he is to the ball at the whistle, arriving at rest. */
  function tacklerRun(from: Key, t1: number, v0?: number, to: Pt = finalBall): Key[] {
    if (from.t >= t1 - step) return [{ t: t1, ...to }];
    const mid: Pt = { x: (from.x + to.x) / 2 + (from.x <= to.x ? -1 : 1), y: (from.y + to.y) / 2 };
    return drive([from, mid, to], from.t, t1, { accelMs: 300, decelMs: M.convergeMs, restStart: false, restEnd: true, keyMs: step, fillet: M.fillet, ...(v0 === undefined ? {} : { v0 }) });
  }

  /** After a fact mark's last leg: he keeps moving gently toward the ball (nobody idle), clear of it. */
  function idleUntil(from: Key, t1: number, id: string, side: "O" | "X", pos: string): Key[] {
    if (id === plan.holder) return [{ t: t1, x: from.x, y: from.y }];
    void pos;
    return pursue({ start: from, vel: { x: 0, y: 0 }, t0: from.t, t1, ball: ballAt, topSpeed: (topOf(id) * 0.6) / k, accelMs: 400, leadMs: M.pursuit.leadMs, turnDegPerS: M.pursuit.turnDegPerS, ring: side === "X" ? ring : 2, brakeYards: M.pursuit.brakeYards, keyMs: step, lateral: latOf(), ringAt: flightR(side === "X" ? ring : 2), ...aheadOpt, ...spreadOpt(id, side) }).slice(1);
  }

  /**
   * TM6b.4, a sit or block finish or a zone sink on an extended drawing: where his designed track comes to rest
   * in the added time and he was still moving at the old whistle, he goes on from there with a jog toward
   * the ball (idleUntil's pursuit, clear of the ring) at sit.pace x top instead of 0.6 x top. One already at
   * rest by the old whistle stays at rest: his designed motion already stood.
   */
  /**
   * F3 (PF-C13): from the line's release (lineEnd) an unnamed lineman slower than natural.line.release.jogShare x
   * his top eases to that jog toward the play, at his own acceleration, keeping his own ring (2.5 yd on defense,
   * lineRingO on offense) and braking inside the pile radius as a released lineman does (TM-C23). One already
   * moving faster (a DL released into pursuit) keeps his keys.
   */
  function lineJog(keys: Key[], id: string, side: "O" | "X"): Key[] {
    if (!Number.isFinite(lineEnd)) return keys;
    const w = lineEnd;
    const jogPace = (NAT.line.release.jogShare * topOf(id)) / k;
    if (speedAt(keys, w) * 1000 >= jogPace) return keys;
    const R = side === "X" ? ring : lineRingO;
    const brake = Math.max(step / 1000, pileYards - R);
    const accelMs = (accOf(id) * jogPace) / Math.max(1e-9, topOf(id) / k);
    const from: Key = { t: w, ...at(keys, w) };
    // To the old whistle he jogs at the ball as drawn without the extension, as the extension-off build does (TM-C20).
    const ballJ = (u: number): Pt => (u < lineCutEnd - 1e-9 ? unextendedBall(u) : ballAt(u));
    const aheadJ = ahead === undefined ? {} : { ahead: (t: number, u: number): Pt => (t < lineCutEnd - 1e-9 ? unextendedBall(u) : ballAt(u)) };
    const jog = pursue({ start: from, vel: velocity(keys, w, step), t0: w, t1: liveEnd, ball: ballJ, topSpeed: jogPace, accelMs, leadMs: M.pursuit.leadMs, turnDegPerS: M.pursuit.turnDegPerS, ring: R, brakeYards: brake, keyMs: step, lateral: latOf(), ringAt: flightR(R), ...aheadJ, ...spreadOpt(id, side, w) });
    return join(keys.filter((q) => q.t < w - 1e-9), jog);
  }

  function sitJog(keys: Key[], id: string, side: "O" | "X", notBefore = -Infinity, lineman = false): Key[] {
    // `notBefore`: a fact mark's last leg's end, so a leg that runs past the old whistle is never cut.
    if (windAt === null || Math.max(windAt, notBefore) >= liveEnd - step) return keys;
    const w = Math.max(windAt, notBefore);
    const jogPace = (M.sit.pace * topOf(id)) / k;
    // A released lineman (TM-C23, second and third readings): still slowing at the old whistle or already
    // at rest there, unless he ends the added time at a jog or faster anyway.
    if (lineman ? speedAt(keys, liveEnd - step) * 1000 >= jogPace : speedAt(keys, w) < 1e-6 || speedAt(keys, liveEnd - step) > 1e-6) return keys;
    const from: Key = { t: w, ...at(keys, w) };
    // A lineman keeps the ring his own keys were held to (unnamedSelf's, lineRingO on offense), so the
    // jog's hard ring never snaps him out to a wider one in a key.
    const R = side === "X" ? ring : lineman ? lineRingO : 2;
    // A lineman brakes inside the pile radius (clearOfBallYards + 0.5, the TM-C23 ruling's), not outside it.
    const brake = lineman ? Math.max(step / 1000, pileYards - R) : M.pursuit.brakeYards;
    // A lineman's jog starts at his own acceleration (his top over his accelMs, as his pursuit has it), not
    // the sit jog's 400 ms ramp to the jog pace, so from rest he is past 0.3 yd/s within a key or so (third reading).
    const accelMs = lineman ? (accOf(id) * jogPace) / Math.max(1e-9, topOf(id) / k) : 400;
    const jog = pursue({ start: from, vel: velocity(keys, w, step), t0: w, t1: liveEnd, ball: ballAt, topSpeed: jogPace, accelMs, leadMs: M.pursuit.leadMs, turnDegPerS: M.pursuit.turnDegPerS, ring: R, brakeYards: brake, keyMs: step, lateral: latOf(), ringAt: flightR(R), ...aheadOpt });
    return join(keys.filter((q) => q.t < w - 1e-9), jog);
  }

  /**
   * TM6b (Joseph, 2026-11-28, "Yes, ease them"): on an extended drawing an unnamed pursuer who can't reach the
   * ball before the whistle (from where he is at the old whistle to the ball's ring at the new one, at his top
   * with half his speed-up and his stop, as recover() times a run) eases from the old whistle to sit.pace x
   * top, his own pace, instead of running at top for seconds. Everyone else's pursuit is as built.
   */
  function eased(id: string, top0: number, accel0: number, o: Parameters<typeof pursue>[0]): Key[] {
    // His own top and speed-up at the kick rush's pace, as every caller's topSpeed and accelMs take them
    // (round 10; a kick is never extended, so this changes no key today).
    const top = top0 * kickPace(id);
    const accel = accel0 * kickPace(id);
    const ks = pursue(o);
    if (windAt === null || windAt <= o.t0 || windAt >= liveEnd - step) return ks;
    const p = at(ks, windAt);
    const R = o.ringAt?.(liveEnd) ?? o.ring;
    const need = (Math.max(0, dist(p, finalBall) - R) / top) * 1000 + accel / 2 + M.decelMs / 2;
    if (need <= liveEnd - windAt) return ks;
    easedIds.add(id);
    return pursue({ ...o, ease: { at: windAt, top: M.sit.pace * top } });
  }

  /** The ball, holder and tackler don't move in the settle. */
  function hold(keys: Key[]): Key[] {
    const p = at(keys, liveEnd);
    return join(keys.filter((q) => q.t <= liveEnd), [{ t: liveEnd, ...p }, { t: liveEnd + M.settleMs, ...p }]);
  }

  /**
   * NM8: the settle eases from his speed to rest at the end of the settle, on settleClock, within his
   * limits: a fast mark starts slowing before the whistle (never before his departure or his last
   * anchor), a slow one only after it. The ring is the governor's (natural off: the keys as they are).
   */
  function settleOf(keys: Key[], side: "O" | "X", id: string): Key[] {
    void side;
    const end = liveEnd + M.settleMs;
    const live0 = join(keys.filter((q) => q.t < liveEnd - 1e-9), [{ t: liveEnd, ...at(keys, liveEnd) }]);
    const W = settleWindow(live0, id);
    let S0 = Math.min(liveEnd, Math.max(end - W, depOf.get(id) ?? playDep, ...(anchorsOf.get(id) ?? []), snapAt));
    // A1: the miss target runs his template to the whistle; A5: the breaker gets his hand to the ball first.
    if (missOut?.target !== null && missOut?.target?.id === id) S0 = liveEnd;
    if (missOut?.breaker?.id === id && missOut.target !== null) S0 = Math.max(S0, Math.min(liveEnd, missOut.target.catchT + step));
    // Joseph, 2026-11-29 (spec "Revision 2026-11-29 (round 4)"): the settle starts at the whistle, with no
    // slow-down before it, for an engaged lineman, the pass breaker, and the QB in his follow-through
    // after the throw.
    const pos = slotOf.get(id)?.position;
    // Engaged (the engineer's reading, 2026-11-29): an OL on a line play (he holds his block whether his man
    // has released or not, and settleWindow treats him as fighting to the whistle), or a DL not released before it.
    const engagedLine = contactFamily !== null && (pos === "OL" || (pos === "DL" && relOf(id) >= liveEnd - 3 * step));
    // The QB who threw, unless he is the engine's holder or tackler at the whistle.
    const threw = plan.ball.some((sg) => sg.kind === "move" && sg.apex > 1);
    const followThrough = kind === "pass" && threw && (id === qb || id === parts.passer) && id !== plan.holder && id !== tackler;
    if (engagedLine) S0 = liveEnd;
    else if (followThrough || (missOut?.breaker?.id === id && missOut.target !== null)) {
      // A breaker or QB still fast at the whistle starts just early enough that his stop fits N2's slow-down
      // limit (lead's call, 2026-11-29): the latest start that fits, never earlier, for him only. It is
      // found on his drawn keys (naturalPass, latestFit), no earlier than the old start.
      fitFrom.set(id, S0);
      S0 = liveEnd;
    }
    settleFromOf.set(id, S0);
    // The governor runs to the whistle; the settle's clock is applied to what it draws (naturalPass).
    return live0;
  }

  /** How long before the settle's end a mark starts to slow (NM8), from the speed his keys have at the whistle. */
  function settleWindow(live0: readonly Key[], id: string): number {
    const topS = topOf(id) / k / 1000;
    const r = Math.min(1.5, speedAt(live0, liveEnd) / Math.max(1e-9, topS));
    // At least twice the settle, so the slow-down is under way at the whistle and a lineman's hand
    // fight can't speed him up after it; longer for a fast mark, so he stops within his limits.
    // A lineman still fighting at the whistle starts easing before it, so the fight can't speed him up
    // in the settle; anyone fast too, so he stops within a decelMs-like slow-down.
    // A kickoff return's block pair fights to the whistle too (KR5).
    const fighting = (contactFamily !== null && (slotOf.get(id)?.position === "OL" || slotOf.get(id)?.position === "DL")) || (krPlan?.pairs.some((p) => p.blocker === id || p.coverage === id) ?? false);
    return Math.max(fighting ? 2 * M.settleMs : M.settleMs, 1.1 * Math.max(1.5 * r * M.decelMs, Math.sqrt(6 * r * accOf(id) * NAT.smoothMs)));
  }

  /** A leg's mean speed (yd/s) from a to b along the keys, key by key (NM3). */
  function legMean(keys: readonly Key[], a: number, b: number): number {
    let L = 0;
    let prev = at(keys, a);
    for (let t = a + step; t < b + step - 1e-9; t += step) {
      const q = at(keys, Math.min(t, b));
      L += dist(prev, q);
      prev = q;
    }
    return (L / (b - a)) * 1000;
  }

  /** The designed arcs in a mark's keys, from their flags, a measuring window wide either side. */
  function arcsOf(keys: readonly Key[]): [number, number][] {
    const arcs: [number, number][] = [];
    for (const q of keys)
      if (q.arc === true) {
        const last = arcs[arcs.length - 1];
        if (last !== undefined && q.t - 2 * step <= last[1]) last[1] = q.t + 2 * step;
        else arcs.push([q.t - 2 * step, q.t + 2 * step]);
      }
    return arcs;
  }

  /** Turns limited to the lateral acceleration (NM6), on the screen clock; with `id`, his own limit in pursuit (PR5). */
  function latOf(id?: string): number {
    return (NAT.lateralAccel * (1 + turnShareOf(id))) / 1e6 / k;
  }

  /**
   * NM7: the line's hand fight. Each DL is paired with the nearest free OL at the set (as M6 pairs
   * them); both get the same push and give along the pair's axis and the same shuffle across it, a
   * sum of two sines each from the OL's hash, ramped in from contact, so contact holds and the fight
   * averages to nothing: nobody wins. A DL leaves at his release with the offset he had. An unpaired
   * lineman fights on his own hash.
   */
  function handFight(): { offset: Map<string, (t: number) => Pt>; engaged: Map<string, { from: number; to: number; axis: Pt; partner: string | null }> } {
    const offset = new Map<string, (t: number) => Pt>();
    const engaged = new Map<string, { from: number; to: number; axis: Pt; partner: string | null }>();
    if (live <= 0) return { offset, engaged };
    const L = NAT.line;
    const dls = defSlots.filter((x) => x.position === "DL" && lineInfo.has(x.id)).map((x) => x.id);
    const ols = offSlots.filter((x) => x.position === "OL" && lineInfo.has(x.id)).map((x) => x.id);
    const pairOf = new Map([...pairPre].filter(([a, b]) => lineInfo.has(a) && lineInfo.has(b)));
    // The pair's fight ends when the line releases, or when a named DL departs (a tackler fought as
    // his unnamed self until he left, and to the first key after his event, so no frame before it changes). PR3: a rated DL's own reaction comes after it
    // (he holds his spot, then goes), so his blocker's motion never depends on that DL's rating.
    const lineRel = releaseT < lineCutEnd - 3 * step ? releaseT : Infinity;
    const releaseOf = (id: string): number => {
      // An OL the engine names as the tackler (an interception return) stops fighting when he departs,
      // as a named DL does: his DL is not drawn shaking with him on his run to the tackle (TM-C25).
      if (slotOf.get(id)?.position === "OL" && id === tackler) {
        const d = depOf.get(id);
        return d === undefined ? Infinity : selfUntil.has(id) ? Math.max(d, afterEvent) : d;
      }
      if (slotOf.get(id)?.position !== "DL") return Infinity;
      const dep = depOf.get(id);
      if (dep !== undefined) return selfUntil.has(id) ? Math.min(Math.max(dep, afterEvent), lineRel) : dep;
      return lineRel;
    };
    const fight = (hashId: string, from: number, axis: Pt, pushYards: number = L.pushYards): ((t: number) => Pt) => {
      const w = [1, 2, 3, 4].map((n) => periodOf(hashId, `line${n}`, L.periodMinMs, L.periodMaxMs));
      const nrm = { x: -axis.y, y: axis.x };
      const sine = (n: number, t: number): number => Math.sin((2 * Math.PI * t) / (w[n] as { period: number }).period + (w[n] as { phase: number }).phase);
      return (t) => {
        if (t <= from) return { x: 0, y: 0 };
        const r = smoothstepT((t - from) / L.rampMs);
        const push = pushYards * (0.6 * sine(0, t) + 0.4 * sine(1, t)) * r;
        const shuffle = L.shuffleYards * (0.6 * sine(2, t) + 0.4 * sine(3, t)) * r;
        return { x: axis.x * push + nrm.x * shuffle, y: axis.y * push + nrm.y * shuffle };
      };
    };
    // Kickoff return blocks (KR5): the pair gets the linemen's hand fight from contact to the
    // whistle, the same offset for both, so contact holds and nobody is drawn winning.
    for (const p of krPlan?.pairs ?? []) {
      // From just before contact, as both slow into it, so neither stands still at the hit.
      // The shuffle across the pair only: a push along it doesn't average out over a short block (KR5).
      const f0 = fight(p.blocker, p.from - KR.blockEaseMs, p.axis, 0);
      // Held where it is two keys before the whistle: the settle then eases the pair's drift alone,
      // with no swing of the shuffle carried past the whistle (N6).
      const tf = liveEnd - 2 * step;
      const f = (t: number): Pt => f0(Math.min(t, tf));
      for (const m of [p.blocker, p.coverage]) {
        offset.set(m, f);
        engaged.set(m, { from: p.from, to: liveEnd, axis: p.axis, partner: m === p.blocker ? p.coverage : p.blocker });
      }
    }
    const done = new Set<string>();
    for (const id of [...ols, ...dls]) {
      if (done.has(id)) continue;
      const mate = pairOf.get(id);
      const ol = slotOf.get(id)?.position === "OL" ? id : mate;
      const dl = slotOf.get(id)?.position === "DL" ? id : mate;
      const a = lineInfo.get(id) as { contact: Pt; engageEnd: number };
      const b = mate === undefined ? undefined : lineInfo.get(mate);
      // From the first contact in the pair: both get the same offset, so their distance is unchanged.
      const from = Math.min(a.engageEnd, b?.engageEnd ?? Infinity);
      let axis: Pt = { x: 0, y: slotOf.get(id)?.side === "O" ? 1 : -1 };
      if (ol !== undefined && dl !== undefined) {
        const co = (lineInfo.get(ol) as { contact: Pt }).contact;
        const cd = (lineInfo.get(dl) as { contact: Pt }).contact;
        const dd = dist(co, cd);
        if (dd > 1e-6) axis = { x: (cd.x - co.x) / dd, y: (cd.y - co.y) / dd };
      }
      // TM6b.4 (lead's ruling, 2026-11-28): on an extended drawing the fight goes on in the added time, not held.
      const f = fight(ol ?? id, from, axis);
      for (const m of [id, ...(mate === undefined ? [] : [mate])]) {
        const rel = releaseOf(m);
        // At the DL's release the fight stops for both: it fades out over rampMs from where it was.
        // The named DL tackler's is held instead (Joseph, 2026-11-29, tackler only; TM5 as amended:
        // a fade would carry him off toward or away from the ball after the read), and fades only in
        // the NM3 blend before his anchors. The hold starts on the first key at or after the later of
        // the release and E, so no knot before either changes.
        const r1 = Math.min(rel, mate === undefined ? Infinity : releaseOf(m === id ? mate : id));
        // F3 (PF-C13): the line's release ends it for both on the same key, faded over release.easeMs.
        const r0 = Math.min(r1, lineEnd);
        const fadeMs = lineEnd < r1 ? NAT.line.release.easeMs : NAT.line.rampMs;
        const faded = (t: number): Pt => { const q = f(Math.min(t, r0)); const w = t <= r0 ? 1 : 1 - smoothstepT((t - r0) / fadeMs); return { x: q.x * w, y: q.y * w }; };
        const h = (m === tackler || (tackler === null && m === sacker)) && slotOf.get(m)?.position === "DL" ? Math.ceil(Math.max(r0, eventT) / step - 1e-9) * step : Infinity;
        // The sacker's hold ends at the sack (plan.converge's time for him): it fades out over rampMs from
        // there, as the fight's own fade does, so a strip-sack return starts from where he is drawn, with no
        // held offset blended out across it (LC-C4). The tackler's lasts to his anchors.
        const conv = m === sacker && m !== tackler ? plan.converge.get(m) : undefined;
        const hEnd = conv === undefined ? Infinity : T(conv.t);
        const fh = Number.isFinite(h) && hEnd > h ? faded(h) : null;
        const held = (t: number): Pt => {
          if (fh === null) return faded(t);
          if (t <= h) return faded(t);
          if (t <= hEnd) return fh;
          const w = 1 - smoothstepT((t - hEnd) / NAT.line.rampMs);
          return { x: fh.x * w, y: fh.y * w };
        };
        offset.set(m, Number.isFinite(r0) ? (fh === null ? faded : held) : f);
        // Engaged: from when both are in contact (the fight itself starts at the first contact).
        engaged.set(m, { from: Math.max(a.engageEnd, b?.engageEnd ?? -Infinity), to: Math.min(liveEnd, r0), axis, partner: m === id ? (mate ?? null) : id });
        done.add(m);
      }
    }
    return { offset, engaged };
  }

  /**
   * Natural motion on every mark's built keys (decorate: the wobble, hand fight, sway and steering
   * clear of a ball in the air, blended out before each anchor), then the settle. The ball's
   * holders go first so the ball rides their final keys (NM3) and everyone else keeps clear of the
   * ball as drawn. With ctx.natural false the keys are the built ones (States), same records.
   */
  /** A mark with his sway-free path (TLMark.poseKeys) where it differs from his drawn keys. */
  function withPose(m: TLMark, free: readonly Key[]): TLMark {
    if (free === m.keys) return m;
    const ks = m.keys;
    const same = free.length === ks.length && free.every((q, j) => {
      const r = ks[j] as Key;
      return q.t === r.t && q.x === r.x && q.y === r.y;
    });
    return same ? m : { ...m, poseKeys: free };
  }

  function naturalPass(raw: readonly TLMark[]): { marks: TLMark[]; ball: Key[] } {
    let ballG: Key[] = [...ball];
    if (live <= 0) return { marks: [...raw], ball: ballG };
    const end = liveEnd + M.settleMs;
    const { offset, engaged } = handFight();
    const inHold = (id: string, t: number): boolean => (holdsOf.get(id) ?? []).some(([a, b]) => t >= a - 1e-9 && t <= b + 1e-9);
    const holdMark = (id: string): boolean => id === plan.holder || id === tackler || id === sacker || (sacker !== null && id === parts.passer);
    // Memoized by exact t; cleared whenever ballG changes (a holder's drawn hold, below).
    const ringMemo = new Map<number, Pt>();
    const ringBall = (t: number): Pt => {
      let p = ringMemo.get(t);
      if (p === undefined) {
        p = t < liveEnd ? at(ballG, Math.min(t, liveEnd - 1)) : at(ballG, liveEnd);
        ringMemo.set(t, p);
      }
      return p;
    };
    const firstHold = (id: string): number => Math.min(...(holdsOf.get(id) ?? []).map((h) => h[0]));
    const order = raw.map((m, i) => ({ m, i, h: holdsOf.has(m.playerId) ? firstHold(m.playerId) : Infinity })).sort((a, b) => a.h - b.h || a.i - b.i);
    const out: TLMark[] = new Array<TLMark>(raw.length);
    // A probe reads only the tackler's drawing (with `setup`, the holder's too) and the ball the holders
    // carry: nobody else is drawn, and another holder only as far as the ball (speed, round 14).
    const drawn = (id: string): boolean => tackle?.probe !== true || id === tackler || (tackle.setup === true && id === plan.holder);
    for (const { m, i } of order) {
      const id = m.playerId;
      if (!drawn(id) && (!natural || !holdsOf.has(id))) {
        out[i] = m;
        continue;
      }
      const topS = topOf(id) / k;
      const accMs = accOf(id);
      const factMark = depOf.has(id) ? false : m.fact;
      // A fact mark is factual from the snap, the QB until he gives the ball up; a named one leaves
      // his unnamed track at his departure; an unnamed one "leaves" at the play's read.
      const qbHold = slotOf.get(id)?.position === "QB" && holdsOf.has(id) ? Math.min(...(holdsOf.get(id) ?? []).map((h) => h[1])) : undefined;
      const dep = depOf.get(id) ?? (qbHold !== undefined ? qbHold : factMark ? snapAt : playDep);
      const anchorTs = [...(anchorsOf.get(id) ?? [])].sort((a, b) => a - b);
      // Designed arcs, from the raw keys' flags, a measuring window wide either side.
      const arcs = arcsOf(m.keys);
      // Anchor-demanded legs (NM3): from one anchor (or the departure) to the next, a mean speed over
      // 1.15 x top. For a mark that is a fact from the snap (his departure is the snap) the first leg
      // runs from the snap (spec NM3, revision 2026-11-28/29).
      const demanded: { t0: number; t1: number; mean: number }[] = [];
      const fromSnap = factMark && Math.abs(dep - snapAt) < 1e-9;
      const stops = [...new Set([...(dep > snapAt && dep < liveEnd ? [dep] : fromSnap ? [snapAt] : []), ...anchorTs, ...(legStops.get(id) ?? [])])].sort((a, b) => a - b);
      for (let j = 1; j < stops.length; j++) {
        const a = stops[j - 1] as number;
        const b = stops[j] as number;
        if (b - a < step) continue;
        const mean = legMean(m.keys, a, b);
        if (mean > TOP_SHARE * topS) demanded.push({ t0: a, t1: b, mean });
      }
      const hm = holdMark(id);
      let S0 = hm ? Infinity : (settleFromOf.get(id) ?? Infinity);
      /**
       * WS-C1, WS-C5: the latest settle start, on the 25 ms grid back from the whistle, at which his stop on
       * these keys keeps N2's slow-down limit (1.25 x top / decelMs, measured as N2 measures), never earlier than lo.
       */
      const latestFit = (ks: readonly Key[], warp: (k0: readonly Key[], s0: number) => Key[], lo: number): number => {
        const lim = (1.25 * (topOf(id) / k)) / (M.decelMs / 1000);
        const fits = (w: readonly Key[], s0: number): boolean => {
          const ts: number[] = [];
          for (let t = snapAt + Math.ceil((s0 - snapAt) / step - 1e-9) * step - 2 * step; t <= end + 1e-9; t += step) ts.push(t);
          // N2's central differences: over two keys (2 x step ms, in s).
          const span = (2 * step) / 1000;
          const v = ts.map((t) => dist(at(w, t + step), at(w, t - step)) / span);
          for (let i = 1; i + 1 < ts.length; i++) if ((ts[i] as number) >= s0 - 1e-9 && ((v[i - 1] as number) - (v[i + 1] as number)) / span > lim + 1e-9) return false;
          return true;
        };
        for (let s0 = liveEnd; s0 >= lo - 1e-9; s0 -= step) if (fits(warp(ks, s0), s0)) return s0;
        return lo;
      };
      // PR6: when a rated tackler's unnamed self would start to slow before he leaves, else null.
      const self = selfUntil.get(id);
      const selfSlow = self !== undefined && self.settleAt < dep - 1e-9 ? self.settleAt : null;
      // No sway on a kneel or spike; the tackler, the sacker and the sacked QB stop swaying from their
      // departure (before it each is his unnamed self, sway included: R-C9).
      const exemptIdle = plan.fixed !== null;
      const eng = engaged.get(id);
      const noSway: [number, number][] = [...(holdsOf.get(id) ?? [])];
      // Engaged, the hand fight moves him; once the fight has faded out the idle sway may.
      if (eng !== undefined) noSway.push([eng.from - 4 * step, eng.to + NAT.line.rampMs]);
      const selfSway = [...noSway];
      if (id === tackler || id === sacker || (sacker !== null && id === parts.passer)) noSway.push([dep, end]);
      // A held drift (seed 3 play 149): no sway ramped in while he holds his spot and then cut at his departure.
      const held = driftHeld.get(id);
      if (held !== undefined) noSway.push([held, end]);
      // A jogging lineman (the spec's ruling on TM-C23, SCRAMBLE OOL2): the sway fades out from his jog's
      // start, over one sway ramp, rather than a key or two later against his start from rest.
      const jog = jogFrom.get(id);
      if (jog !== undefined) noSway.push([jog, jog + NAT.idle.rampMs]);
      // QD2 and R-C28 (code review 2026-11-16): after a plant throw he finishes his stop at his drop
      // point with no sway through his follow-through, and on a pass or a sack the QB never wobbles while
      // he holds the ball, so the frames before a throw don't depend on when it comes and his walk to a
      // sack stays within his top (R-C30).
      const qbHolds = (kind === "pass" || kind === "sack") && (id === qb || id === parts.passer) ? (holdsOf.get(id) ?? []) : [];
      // The gap runs to the end of his follow-through (his last leg), so no sway steps him back toward
      // his drop point on the way (R-C28 d).
      const ftEnd = pl !== null && id === qb ? Math.max(pl.gapEnd, ...(plan.legs.get(id) ?? []).map((l) => l.t1)) : 0;
      const gap: [number, number][] = pl !== null && id === qb ? [[T(pl.throwT), T(ftEnd)]] : [];
      noSway.push(...gap);
      const rg = ringOf.get(id);
      const nat: MarkNat = {
        top: topOf(id),
        accelMs: accMs,
        // PR3: on a scrimmage play, with the rating, his scheduled reaction is his own read.
        reactionMs: ownRating(id, SC.by.read) === undefined ? reactOf(id) : readOf(id),
        startSpreadMs: startSpread(id),
        k,
        dep,
        anchors: anchorTs.map((t) => ({ t, ...at(m.keys, t) })),
        arcs,
        demanded,
        settleFrom: S0,
        ...(eng === undefined ? {} : { engaged: eng }),
        // PR15: an unnamed mark's delay is his read; a named one's is what was applied to him.
        ...(scrimmage ? { react: { readMs: readOf(id), delayMs: delayOf.get(id) ?? (m.fact ? 0 : readOf(id)), pursueAt: pursueAtOf.get(id) ?? null, vary: varyOf(id, "vary:read"), leadMs: pursuitLead(id), turnShare: turnShareOf(id), lateralAccel: NAT.lateralAccel * (1 + turnShareOf(id)), ...reactBeforeRead(id), ...(ctx.reportEased === true && windAt !== null && easedIds.has(id) ? { easedAt: windAt } : {}) } } : {}),
      };
      // NM8: the settle on the drawn keys: the holder, tackler and sacker stand still; everyone else
      // runs on settleClock from S0, so he eases to rest and never speeds up.
      // Contract 3 holds while he slows before the whistle, the ball still moving: off the ring if need be.
      /** The ring at t: the flight ring in the air, and inside the catch's give (F6) only its floor. */
      const ringRAt = (t: number): number => {
        if (rg === undefined) return 0;
        if (inFlight(t)) return Math.min(rg.R, NAT.flightRingYards);
        return rg.give !== undefined && t >= rg.give.from - 1e-9 && t < rg.give.to - 1e-9 ? rg.R - rg.give.inside : rg.R;
      };
      const offRing = (w: Key[], from: number, to: number): Key[] => {
        if (rg === undefined) return w;
        const pushed = w.map((q) => {
          // NM3: an anchor key stays exact (a settle clamped up to his last anchor starts on it).
          if (q.t < from || q.t >= to || anchorTs.some((a) => Math.abs(a - q.t) < 1e-6)) return q;
          const b = ringBall(q.t);
          const R = ringRAt(q.t);
          const d = dist(q, b);
          if (d >= R) return q;
          // An out-of-bounds play's lineman: the ring fix's push, as ringFix's (on the field, in depth on a lateral ball).
          if (rg.sideways && rg.across !== undefined) return { ...q, ...acrossOut(q, b, R, q.t, ringBall, rg.across) };
          if (rg.sideways) {
            const dy = q.y - b.y;
            if (Math.abs(dy) >= R) return q;
            const side = q.x === b.x ? (q.x <= MID_X ? -1 : 1) : Math.sign(q.x - b.x);
            return { ...q, x: clampX(b.x + side * Math.sqrt(R * R - dy * dy)) };
          }
          const u = d < 1e-9 ? { x: q.x <= b.x ? -1 : 1, y: 0 } : { x: (q.x - b.x) / d, y: (q.y - b.y) / d };
          return { ...q, x: clampX(b.x + u.x * R), y: b.y + u.y * R };
        });
        // The push is eased to his drawn limit, as ringFix's is (lead's call, 2026-11-29): no pushed key
        // moves him from the key before faster than capOf, or than his keys did there. Anchors stay exact.
        const vmax = capOf(id);
        const out: Key[] = [];
        pushed.forEach((q, i) => {
          const p0 = out[i - 1];
          const was = w[i] as Key;
          const lagging = p0 !== undefined && dist(p0, w[i - 1] as Key) > 1e-9;
          if (p0 === undefined || (q.x === was.x && q.y === was.y && !lagging) || anchorTs.some((a) => Math.abs(a - q.t) < 1e-6)) {
            out.push(q);
            return;
          }
          const L = Math.max(vmax * (q.t - p0.t), dist(was, w[i - 1] as Key));
          const d = dist(q, p0);
          const held = d <= L + 1e-12 ? q : { ...q, x: clampX(p0.x + ((q.x - p0.x) * L) / d), y: p0.y + ((q.y - p0.y) * L) / d };
          // Contract 3 still wins (round 6): a held key inside the ring keeps the pushed key.
          const inside = q.t >= from && q.t < to && dist(held, ringBall(q.t)) < ringRAt(q.t) - 1e-9;
          out.push(inside ? q : held);
        });
        return out;
      };
      // PR6: a rated tackler who leaves at the read after his unnamed self had begun to slow for the
      // whistle (a tackle right at the catch) slowed with it until then, on the same settle clock and
      // off the same ring, so the two are one drawing until he leaves. The small lag that leaves him
      // with is eased out over his run and is gone before the tackle.
      const asSelf = (ks: Key[]): Key[] => {
        if (selfSlow === null) return ks;
        const w = settleWarp(ks.filter((q) => q.t <= dep + 1e-9), selfSlow, end, step);
        const here = at(ks, dep);
        const there = at(w, dep);
        const B = Math.max(step, Math.min(NAT.anchorBlendMs, liveEnd - dep));
        const run = ks.filter((q) => q.t >= dep - 1e-9).map((q) => {
          const f = 1 - smoothstepT((q.t - dep) / B);
          return { ...q, x: q.x + (there.x - here.x) * f, y: q.y + (there.y - here.y) * f };
        });
        return join(offRing(w.filter((q) => q.t < dep - 1e-9), selfSlow, dep), run);
      };
      const settled = (ks: readonly Key[]): Key[] => {
        if (hm || !Number.isFinite(S0)) return hold(asSelf([...ks]));
        return offRing(settleWarp(ks.filter((q) => q.t <= liveEnd + 1e-9), S0, end, step, liveEnd, M.settleMaxYards, ownRating(id, SC.by.read) !== undefined), S0, liveEnd);
      };
      // An incompletion (A1, A5): the target is drawn from his decorated template track (resolveMiss
      // placed the ball off it) with his reach added on top; the breaker is his decorated unnamed self
      // up to the throw, then runs to his hand point and idles.
      const mt = missOut?.target ?? null;
      if (mt !== null && mt.id === id) {
        const kt = settled(withReach(mt.drawn, mt.throwT, mt.catchT, mt.reach));
        out[i] = withPose({ ...m, keys: kt, nat }, mt.drawnFree === mt.drawn ? kt : settled(withReach(mt.drawnFree, mt.throwT, mt.catchT, mt.reach)));
        continue;
      }
      const brk = missOut?.breaker ?? null;
      const breakerHere = brk !== null && mt !== null && brk.id === id;
      // His run after the throw is decorated like anyone's (2026-11-28), from his drawn place at the throw
      // to his hand at the ball, both kept exact; no ring (he runs to the ball) and no hand fight.
      const asBreaker = (ks: readonly Key[], deco?: Omit<DecorateOpts, "from" | "dep" | "anchors" | "arcs" | "offset" | "ring" | "demanded">, ksFree?: readonly Key[]): TLMark => {
        const { throwT, catchT } = mt as { throwT: number; catchT: number };
        const runOf = (kk: readonly Key[]): Key[] => breakerRun(kk, id, throwT, catchT, (brk as { hand: Pt }).hand).filter((q) => q.t <= liveEnd + 1e-9);
        const run = runOf(ks);
        const dOpts = (r: readonly Key[]): DecorateOpts => ({ ...(deco as NonNullable<typeof deco>), from: throwT, dep: throwT, anchors: [throwT, ...(catchT < liveEnd - 1e-9 ? [catchT] : [])], arcs: arcsOf(r), offset: null, ring: null, demanded: [] });
        const both = deco === undefined ? { keys: run, free: run } : decorateBoth(run, dOpts(run), wantFree);
        const drawn = both.keys;
        const lo = fitFrom.get(id);
        const s0 = lo === undefined ? S0 : latestFit(drawn, (k0, x) => settleWarp(k0, x, end, step), lo);
        const kd = settleWarp(drawn, s0, end, step);
        // The sway-free path (the pose measures): his run from his sway-free keys, decorated with the sway's weight at zero, the same settle.
        let free = kd;
        if (deco !== undefined && (ksFree !== undefined && ksFree !== ks ? true : both.free !== drawn)) {
          // From the same raw run, the free path decorate already drew (no second decorate).
          const fr = ksFree === undefined || ksFree === ks ? both.free : decorateBoth(runOf(ksFree), dOpts(runOf(ksFree)), wantFree).free;
          free = settleWarp(fr, s0, end, step);
        }
        return withPose({ ...m, fact: true, keys: kd, nat: { ...nat, settleFrom: s0 } }, free);
      };
      // The QB after his throw starts his settle at the latest time that fits N2 (WS-C1, WS-C5), on the keys
      // as they are drawn: raw keys with natural off too (round 6), so the two drawings agree.
      const fitSettle = (ks: readonly Key[]): void => {
        const lo = breakerHere ? undefined : fitFrom.get(id);
        if (lo !== undefined && !hm) S0 = latestFit(ks, (k0, x) => offRing(settleWarp(k0.filter((q) => q.t <= liveEnd + 1e-9), x, end, step, liveEnd, M.settleMaxYards, ownRating(id, SC.by.read) !== undefined), x, liveEnd), lo);
      };
      const fitNat = (): MarkNat => (!breakerHere && fitFrom.has(id) && !hm ? { ...nat, settleFrom: S0 } : nat);
      if (!natural) {
        fitSettle(m.keys);
        out[i] = breakerHere ? asBreaker(m.keys) : { ...m, keys: settled(m.keys), nat: fitNat() };
        continue;
      }
      const ringWith = (r: RingRec): DecorateOpts["ring"] => ({ ball: ringBall, radius: Math.min(r.R, NAT.flightRingYards), heldRadius: r.R, from: snapWindowEnd, to: r.to, sideways: r.sideways, flights, ...(r.across === undefined ? {} : { across: r.across }), ...(r.give === undefined ? {} : { give: r.give }), ...(ob && m.side === "X" && ctx.ringEase !== false ? { catchClear: { windowMs: M.pursuit.leadMs, rampMs: 2 * step } } : {}), ...(r.sideways && picked ? { boundNear: ring } : {}) });
      // Round 9 (LC-C5 b, LC-C4): a fumble recoverer's run to the loose ball is anchored at the pick-up, so the
      // cap leaves it alone as it does the tackler's run (a capped run falls behind and makes it up in the key
      // before the pick-up). His return keeps the cap.
      const pickUp = id === parts.fumbleRecoverer ? Math.min(...(holdsOf.get(id) ?? []).map((h) => h[0])) : undefined;
      const recRun: (readonly [number, number])[] = pickUp !== undefined && Number.isFinite(pickUp) && dep < pickUp - 1e-9 ? [[dep, pickUp]] : [];
      const opts: DecorateOpts = {
        keyMs: step,
        from: snapAt,
        live: liveEnd,
        dep,
        top: topS / 1000,
        anchors: anchorTs,
        blendMs: extended && (id === plan.holder || id === fumbler) ? (NAT.anchorBlendMs * k) / kPlain : NAT.anchorBlendMs,
        arcs: [...arcs, ...qbHolds, ...gap],
        wobble: wobbleOf(id),
        offset: offset.get(id) ?? null,
        idle: exemptIdle ? null : { yards: NAT.idle.swayYards, ...idleOf(id), from: snapAt + startAfter(id) + accMs / 2, holds: noSway },
        ring: rg === undefined ? null : ringWith(rg),
        settleFrom: selfSlow ?? S0,
        demanded: demanded.map((d) => [d.t0, d.t1] as const),
        // PF-C9 (F5): on a kneel or spike a lineman's offsets ride on his step clear of the QB at his top, so his
        // limit there is his top, leaving contract 3's push the room under 1.15 x it.
        cap: clockStep && (slotOf.get(id)?.position === "OL" || slotOf.get(id)?.position === "DL") ? Math.min(capOf(id), topS / 1000) : capOf(id),
        // Round 10: from his departure the named tackler's limit is the N1 bar TM6's search reads (TOP_SHARE x
        // his top), so his wobble keeps its swing under it and the search's extension is the drawing's.
        // Before it he is his unnamed self, with the unnamed limit (TM-C3).
        ...(id === tackler ? { capFrom: [dep, ((TOP_SHARE * topOf(id)) / k / 1000) * (1 - 1e-6)] as const } : {}),
        // Round 8: a carry with the ball (a fact leg, the last re-timed by the extension) is timed by its
        // anchors, not the cap (round 10: no longer the tackler's run, see cap). A fumble recoverer's return
        // keeps the cap: LR1 fits it to the 14 s cap and LC-C4 and LR-C6 bound it; his run to the loose
        // ball is free of it (round 9).
        capFree: id === parts.fumbleRecoverer ? recRun : (holdsOf.get(id) ?? []).map(([a, b]) => [a, b] as const),
        // Round 9: the recoverer's wobble starts again from nothing at the pick-up, as at a departure.
        ...(id === parts.fumbleRecoverer && pickUp !== undefined ? { wobbleFrom: pickUp } : {}),
      };
      const both = decorateBoth(m.keys.filter((q) => q.t <= liveEnd + 1e-9), opts, wantFree);
      let g = both.keys;
      // His sway-free path (the pose measures, lead 2026-12-13): every step below applied to it the same.
      let gF = both.free;
      if (self !== undefined) {
        // PR6: until OWN_PATH_MS before his departure a rated tackler is drawn from his unnamed self's own
        // keys, so nothing of his run (a wobble that reads a few ms ahead, a ring that ends at his
        // departure) is drawn before that. Inside it he is drawn from his own, so he is not shoved with
        // that self by a ring he is about to run through (Joseph, 2026-11-24).
        const from = Math.max(eventT, dep - OWN_PATH_MS);
        const idle = opts.idle === null ? null : { ...opts.idle, holds: selfSway };
        const gsBoth = decorateBoth(self.keys, { ...opts, dep: playDep, anchors: [], arcs: arcsOf(self.keys), idle, ring: ringWith(self.ring), settleFrom: self.settleAt, demanded: [] }, wantFree);
        // What the two drawings differ by there (a ball in the air that self was easing clear of) fades out over his run.
        const B = Math.max(step, Math.min(NAT.anchorBlendMs, liveEnd - from));
        const blendSelf = (gs: readonly Key[], gg: readonly Key[]): Key[] => {
          const a = at(gs, from);
          const b = at(gg, from);
          const own = gg.filter((q) => q.t > from + 1e-9).map((q) => {
            const f = 1 - smoothstepT((q.t - from) / B);
            return f <= 0 ? q : { ...q, x: clampX(q.x + (a.x - b.x) * f), y: q.y + (a.y - b.y) * f };
          });
          return join(gs.filter((q) => q.t < from - 1e-9), [{ t: from, ...a }], own);
        };
        const swayFree = gF !== g || gsBoth.free !== gsBoth.keys;
        g = blendSelf(gsBoth.keys, g);
        gF = swayFree ? blendSelf(gsBoth.free, gF) : g;
      }
      // KR6: the kick returner's drawn keys keep his cut arcs' flags (only his: every other mark is drawn as before).
      const arcT = id === krReturner ? new Set(m.keys.filter((q) => q.arc === true).map((q) => Math.round(q.t * 1000))) : null;
      // The ball rides his keys as drawn before the cap up to the first key at or after the event, so
      // nobody's frames before the event (kept off the ball there) change with it (R-C9).
      const hasFree = gF !== g;
      if (tackles && !extends_ && id === tackler) {
        g = capPerKey(g, dep, (TOP_SHARE - 0.005) * topS);
        gF = hasFree ? capPerKey(gF, dep, (TOP_SHARE - 0.005) * topS) : g;
      }
      const gFree = g;
      if (tackle?.carrierCap !== undefined && id === plan.holder && !fumbled) {
        g = capCarry(g, tackle.carrierCap);
        gF = hasFree ? capCarry(gF, tackle.carrierCap) : g;
      }
      const gk = arcT === null || arcT.size === 0 ? g : g.map((q) => (arcT.has(Math.round(q.t * 1000)) ? { ...q, arc: true as const } : q));
      if (drawn(id)) {
        fitSettle(gk);
        if (breakerHere) out[i] = asBreaker(gk, opts, hasFree ? gF : gk);
        else {
          const kd = settled(gk);
          out[i] = withPose({ ...m, keys: kd, nat: fitNat() }, hasFree ? settled(gF) : kd);
        }
      } else out[i] = m;
      // The ball rides its holder's final keys.
      if (holdsOf.has(id)) {
        ballG = ballG.map((q) => (inHold(id, q.t) ? { t: q.t, ...at(q.t <= afterEvent + 1e-9 ? gFree : g, q.t) } : q));
        ringMemo.clear();
      }
    }
    // TLMark.engaged (docs/specs/m2-8bit-players.md): the hand fight's window and partner, display only.
    for (let i = 0; i < out.length; i++) {
      const m = out[i] as TLMark;
      const e = engaged.get(m.playerId);
      if (e !== undefined) out[i] = { ...m, engaged: { from: e.from, to: e.to, partner: e.partner } };
    }
    return { marks: out, ball: ballG };
  }

  // A probe builds only the marks his run is drawn from: him, the ball's holders and the man he fights on the line
  // (on either side). One of those on offense whose finish is a stalk shadows his man as that man is built
  // (stalkOf): the man is built too (speed, round 14; defense is built first, and no one else's keys read his).
  let only: Set<string> | null = null;
  if (tackle?.probe === true) {
    const core = [tackler as string, ...holdsOf.keys(), ...(pairPre.has(tackler as string) ? [pairPre.get(tackler as string) as string] : [])];
    only = new Set(core);
    for (const id of core) {
      const sl = slotOf.get(id);
      const st = sl?.side === "O" && routeFor(sl)?.finish === "stalk" ? stalkTarget(id) : undefined;
      if (st !== undefined) only.add(st.id);
    }
  }
  const contactOnly = only === null ? undefined : pairPre.get(tackler as string);
  build(defSlots, "X", defStart, defHuddle, defMarks, only, contactOnly);
  build(offSlots, "O", offStart, offHuddle, offMarks, only, contactOnly);
  if (only === null) {
    separate(defMarks, "X");
    if (turned) separate(offMarks, "O");
  }
  const { marks, ball: ballOut } = naturalPass([...offMarks, ...defMarks]);
  if (tackle?.probe === true) {
    const pr = probeOf(marks.find((m) => m.playerId === tackler) as TLMark);
    if (tackle.setup !== true) return pr;
    // The first ball path's end, as the full drawing's paths have it (below), for carrierPeakRaw's reading.
    let flightEnd: number | undefined;
    for (const sg of plan.ball) {
      if (sg.kind !== "move" || !(sg.apex > 1 || sg.joinPrev === true)) continue;
      if (flightEnd === undefined || sg.joinPrev === true) flightEnd = T(sg.t1);
      else break;
    }
    return { ...pr, rawBall: ball, carrierPeak: carrierPeakOf(plan.holder === null ? undefined : marks.find((m) => m.playerId === plan.holder), snapAt, flightEnd ?? read, liveEnd) };
  }

  // ------------------------------------------------------------ labels, flags, preview
  const labels: TLLabel[] = plan.labels.map((l) => ({ ...l, t: T(l.t) }));
  const off = before.possession;
  const def = off === "home" ? "away" : "home";
  const gOff = after.score[off] - before.score[off];
  const gDef = after.score[def] - before.score[def];
  if (play.kind !== "fieldGoal" && play.kind !== "extraPoint") {
    if (play.kind === "twoPoint") labels.push({ text: gOff === 2 ? "Two-point try good" : "No good", at: finalBall, t: liveEnd, source: "after.score" });
    else if (gOff >= 6 || gDef >= 6) labels.push({ text: "Touchdown", at: finalBall, t: liveEnd, source: "after.score" });
    else if (gDef === 2 && after.safetyKick) labels.push({ text: "Safety", at: finalBall, t: liveEnd, source: "after.score" });
  }
  // The standout's entry stays a fact of the drawing (its hold, the scrub bar skips it), but the field
  // never draws it as a tag (docs/specs/m2-in-game-fun.md C1, FUN8): the plate, from `standout` below,
  // names him beside his mark where the play ended.
  if (star !== undefined) labels.push({ text: "Standout", at: startOf.get(star.player) ?? finalBall, t: liveEnd, source: "standout" });
  const flags: TLLabel[] = (play.fouls ?? []).map((f) => ({ text: "Flag", at: { x: MID_X + 4, y: f.spot ?? los }, t: play.kind === "noPlay" ? snapAt : liveEnd, source: "fouls" }));

  let preview: Art | null = null;
  if (human === "offense" && unit.offense.group === "offense" && unit.family !== "clock") preview = offenseArt(unit.offense.name, unit.leaf, offSlots, templates, los, ctx.pxPerYard, bounds);
  else if (human === "defense" && preset !== null) preview = defenseArt(pkg, preset, defSlots, templates, los, ctx.pxPerYard, bounds);

  const scored = labels.some((l) => l.source === "after.score" || l.source === "standout") || (play.kind === "fieldGoal" && play.good);
  const caught = labels.some((l) => l.source === "turnover" || l.source === "participants.fumbleRecoverer") || tackler !== null || kind === "pass";
  const holdMs = scored ? tm.scoreHoldMs : caught ? tm.holdMs : 0;
  const settleMs = live > 0 ? M.settleMs : 0;
  const involved = [...new Set([...named, ...(parts.foulers ?? [])])].filter((id) => startOf.has(id));
  const rings = [plan.holder, play.kind === "noPlay" ? (parts.foulers?.[0] ?? null) : null, starBeside === undefined ? (star?.player ?? null) : null].filter((x): x is string => x !== null && startOf.has(x));
  const paths: TLPath[] = [];
  for (const sg of plan.ball) {
    if (sg.kind !== "move" || !(sg.apex > 1 || sg.joinPrev === true)) continue;
    const prev = paths[paths.length - 1];
    // A flight in two pieces (an incompletion's) is one path.
    if (sg.joinPrev === true && prev !== undefined) paths[paths.length - 1] = { ...prev, points: [...prev.points, ...sg.pts.slice(1)], end: T(sg.t1) };
    else paths.push({ kind: "ball", points: sg.pts, start: T(sg.t0), end: T(sg.t1) });
  }
  scale.sort((a, b) => a.t - b.t);

  // fx.hit (C4): the play as drawn (on a pending play, the ruling on the field). Scrimmage plays only,
  // never a kick. A strip (a named fumble forcer with a mark) at the ball leaving the carrier, beats a
  // sack (a named sacker) at the sack, beats a run or scramble that stood and that a named tackler
  // stopped behind the line, dur.slow before the whistle. Each ends by the whistle, so it never shares
  // a frame with the carrier ring.
  const hits: Hit[] = [];
  const hitAt = (raw: number): number => Math.min(T(raw), liveEnd - HIT_MS);
  const contact = play.kind === "run" || play.kind === "pass" || play.kind === "sack" || play.kind === "scramble";
  if (contact && fumbled && known(parts.fumbleForcer) && plan.loose !== undefined) {
    const t = hitAt(plan.loose);
    hits.push({ t, at: at(ballOut, t), by: parts.fumbleForcer, kind: "strip" });
  } else if (play.kind === "sack" && known(parts.sacker) && plan.sackAt !== undefined) {
    const t = hitAt(plan.sackAt);
    hits.push({ t, at: at(ballOut, t), by: parts.sacker, kind: "sack" });
  } else if ((play.kind === "run" || play.kind === "scramble") && tackler !== null && stoodFor(event, ctx.penalties ?? {}) && gainFor(event) < 0) {
    const t = liveEnd - HIT_MS;
    hits.push({ t, at: at(ballOut, t), by: tackler, kind: "loss" });
  }
  // C1: the standout's words read only these fields (the loop's standout has a name and a rating label; the detail hook has neither).
  const starWords = (star ?? {}) as { readonly name?: unknown; readonly ratingLabel?: unknown };
  const who: Timeline["standout"] | null = star === undefined ? null : { player: star.player, number: star.number, value: star.value, ...(typeof starWords.name === "string" && starWords.name !== "" ? { name: starWords.name } : {}), ...(typeof starWords.ratingLabel === "string" && starWords.ratingLabel !== "" ? { ratingLabel: starWords.ratingLabel } : {}), ...(starBeside === undefined ? {} : { beside: starBeside }) };
  // Timeline.throw (docs/specs/m2-8bit-players.md): the passer's release and where the ball goes.
  const passerMark = kind === "pass" ? marks.find((m) => m.roles.includes("passer")) : undefined;
  const flight = paths.find((p) => p.kind === "ball");
  const throwTo = flight?.points[flight.points.length - 1];
  const thrown = passerMark === undefined || flight === undefined || throwTo === undefined ? undefined : { player: passerMark.playerId, t: flight.start, to: throwTo };
  // Timeline.held (the held ball, lead 2026-12-14): the same holds the ball rides, for drawn marks only.
  const drawnIds = new Set(marks.map((m) => m.playerId));
  // The ball's last engine segment: when it is a hold by the holder at the whistle, the ball never
  // leaves him after it (a sack: his hold ends at the sack time, the whistle comes later), so his hold
  // runs to the whistle. A strip-sack's ball pops after it, so it is not the last segment. Display only.
  let tail: BallSeg | undefined;
  for (const sg of plan.ball) if (tail === undefined || (sg.kind === "jump" ? sg.t : sg.t1) >= (tail.kind === "jump" ? tail.t : tail.t1)) tail = sg;
  const tailHold = tail?.kind === "hold" && tail.id === plan.holder ? Math.min(liveEnd, Math.max(T(tail.t0) + 1, T(tail.t1))) : undefined;
  const held = [...holdsOf]
    .filter(([id]) => drawnIds.has(id))
    .flatMap(([player, l]) => l.map(([from, to]) => ({ player, from, to: tailHold !== undefined && player === plan.holder && Math.abs(to - tailHold) < 1e-6 ? Math.max(to, liveEnd) : to })))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const base: Timeline = {
    los,
    firstDown: before.phase === "scrimmage" && !before.goalToGo ? Math.min(100, before.spot + before.distance) : null,
    lineUpMs,
    runoffMs: runoffMs === 0 ? 0 : lineUpMs,
    runoff: input.runoffSeconds > 0 ? { from: before.clock + input.runoffSeconds, to: before.clock } : null,
    setAt,
    snapAt,
    liveEnd,
    settleMs,
    holdMs,
    total: liveEnd + Math.max(holdMs, settleMs),
    marks,
    ball: ballOut,
    ballScale: scale,
    paths,
    labels,
    flags,
    holder: plan.holder,
    tackler,
    involved,
    rings,
    snapWindowEnd,
    read,
    preview,
    ...(play.kind === "punt" || play.kind === "kickoff" || play.kind === "onsideKick" ? { kickTrail: { fadeMs: M.kickTrail.fadeMs } } : {}),
    warnings: [...warnings],
    ...(krReturner === null || krPlan === null ? {} : { kickReturn: { returner: krReturner, blockers: krPlan.blockers, coverage: krPlan.coverage, blocks: krPlan.pairs.map((p) => ({ blocker: p.blocker, coverage: p.coverage, from: p.from })), cutSide: (krCut as { readonly side: -1 | 1 } | null)?.side ?? null, hashSide: krHashSide(krReturner) } }),
    ...(hits.length === 0 ? {} : { hits }),
    ...(who !== null && startOf.has(who.player) ? { standout: who } : {}),
    ...(missOut === null ? {} : { miss: { kind: missOut.kind, breaker: missOut.breaker?.id ?? null, at: missOut.at, catchT: missOut.target?.catchT ?? T((plan.miss as NonNullable<Plan["miss"]>).catchT), throwT: missOut.target?.throwT ?? T((plan.miss as NonNullable<Plan["miss"]>).throwT) } }),
    ...(thrown === undefined ? {} : { throw: thrown }),
    ...(held.length === 0 ? {} : { held }),
  };
  const downed = downOf(base, ("outOfBounds" in play && play.outOfBounds === true) || scoredTd, templates.field.markYards / 2, M);
  const out: Timeline = downed === undefined ? base : { ...base, down: downed };
  const tk = extends_ && tackler !== null ? marks.find((m) => m.playerId === tackler) : undefined;
  if (tk !== undefined) {
    PROBED.set(out, probeOf(tk));
    RAW_BALL.set(out, ball);
  }
  if (catchMoved) MOVED.add(out);
  if (catchAt !== undefined) CHOSE.set(out, catchAt);
  return out;
}

/**
 * Timeline.down (docs/specs/m2-8bit-players.md, Timeline additions): the holder lies down from the
 * whistle when he is drawn, the engine named a tackler or sacker (a mark with that role), the play
 * ended neither out of bounds nor in a touchdown (`ended`), and the ball's drawn position stays
 * within `footYards` of him from the whistle to the end (P8B17: the down grid is only drawn with the
 * ball on it). His head falls away from the tackler (or, with none, the sacker); within 0.25 yards
 * across, toward his facing at the whistle, and facing up or down, toward the field's center.
 */
export function downOf(tl: Timeline, ended: boolean, footYards: number, M: Pick<Motion, "players">): Timeline["down"] {
  if (ended || tl.holder === null) return undefined;
  const holder = tl.marks.find((m) => m.playerId === tl.holder);
  const by = tl.marks.find((m) => m.playerId !== tl.holder && m.roles.includes("tackler")) ?? tl.marks.find((m) => m.playerId !== tl.holder && m.roles.includes("sacker"));
  if (holder === undefined || by === undefined) return undefined;
  const t0 = tl.liveEnd;
  for (let t = t0; ; t = Math.min(tl.total, t + 25)) {
    const b = at(tl.ball, t);
    const h = at(holder.keys, t);
    if (Math.hypot(b.x - h.x, b.y - h.y) > footYards + 1e-9) return undefined;
    if (t >= tl.total) break;
  }
  const hx = at(holder.keys, t0).x;
  const dx = hx - at(by.keys, t0).x;
  let head: -1 | 1;
  if (Math.abs(dx) >= 0.25) head = dx > 0 ? 1 : -1;
  else {
    const f = facingAt(tl, M.players, holder.playerId, t0);
    head = f === "E" ? 1 : f === "W" ? -1 : hx <= MID_X ? 1 : -1;
  }
  return { player: holder.playerId, t: t0, head };
}

/**
 * Keys in time order with no two at one time, except a jump (a respot), kept as a pair: the key
 * before it moves back 1 microsecond, so at the jump's own time the ball is already on its new spot.
 */
function dedupe(keys: readonly Key[], jumps: ReadonlySet<number> = new Set()): Key[] {
  const out: Key[] = [];
  for (const k of keys) {
    const last = out[out.length - 1];
    if (last !== undefined && Math.abs(k.t - last.t) < 1e-9) {
      // A respot is kept as a pair however short, so the ball ends its last move where that move ends.
      if (Math.hypot(k.x - last.x, k.y - last.y) > (jumps.has(k.t) ? 1e-6 : 0.5)) {
        out[out.length - 1] = { ...last, t: last.t - 1e-3 };
        out.push(k);
      } else out[out.length - 1] = k;
      continue;
    }
    out.push(k);
  }
  return out;
}

/** Ball size at t (1 at rest). */
export function scaleAt(s: readonly ScaleKey[], t: number): number {
  let last = 1;
  for (let i = 0; i < s.length; i++) {
    const k = s[i] as ScaleKey;
    if (k.t > t) {
      const p = s[i - 1];
      if (p === undefined) return 1;
      const f = (t - p.t) / (k.t - p.t);
      return p.s + (k.s - p.s) * f;
    }
    last = k.s;
  }
  return last;
}

/** The PlayResult kinds the timeline draws, for tests. */
export type DrawnKind = PlayResult["kind"];
