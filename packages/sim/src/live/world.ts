// The live play's world: who is on the field, where they line up, their bodies (from ratings) and
// the snap-time draws. Built once per play; step.ts moves it tick by tick.

import type { Player, Position, Slots, TeamPool } from "../../../shared/src/engine";
import { onField } from "../engine/players";
import type { Rng } from "../rng";
import { len2, noise, tableAt } from "./math";
import type { Assignment, Intent, LiveData, LiveEndState, LiveEvent, LiveFormation, LiveHandoffSpot, LiveInput, LivePoint, LiveSide, LiveTable, LiveWeights, PlayerId } from "./types";

/** Error for a play the data cannot set up (a missing front, alignment or slot). */
export class LiveError extends Error {
  readonly code: "badInput" | "badData" | "badWhy";
  constructor(code: "badInput" | "badData" | "badWhy", message: string) {
    super(`${code}: ${message}`);
    this.name = "LiveError";
    this.code = code;
  }
}

export interface World {
  readonly data: LiveData;
  readonly rng: Rng;
  readonly input: LiveInput;
  readonly n: number;
  readonly ids: readonly PlayerId[];
  readonly index: ReadonlyMap<PlayerId, number>;
  readonly side: readonly LiveSide[];
  readonly position: readonly string[];
  readonly slot: readonly string[];
  readonly players: readonly Player[];
  readonly assignment: readonly Assignment[];
  // Body state, by player index.
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  /** Heading: a unit vector. */
  readonly hx: Float64Array;
  readonly hy: Float64Array;
  readonly speed: Float64Array;
  // Body limits and snap-time draws.
  readonly top: Float64Array;
  /** yd/s per tick of speed gained and lost. */
  readonly accelStep: Float64Array;
  readonly decelStep: Float64Array;
  readonly startMs: Float64Array;
  readonly reactionMs: Float64Array;
  /** 1 when a body, a sideline, a block or a tackle changed his motion this tick. */
  readonly contact: Uint8Array;
  // Contest powers, fixed at the snap from ratings (edges over the league average; no draws).
  /** Block contest: a blocker's power, a defender's power to shed. */
  readonly blockPow: Float64Array;
  readonly shedPow: Float64Array;
  /** Tackle contest: a defender's tackling power, a carrier's power to avoid or break it. */
  readonly tacklePow: Float64Array;
  readonly carryPow: Float64Array;
  /** Cut contest: the carrier's cut power and the share of speed he keeps on a cut; a defender's power against it. */
  readonly cutPow: Float64Array;
  readonly cutKeep: Float64Array;
  readonly cutDefPow: Float64Array;
  /** Wrap a tackler adds, times the data's wrapHit or wrapHold (his Strength table). */
  readonly wrapStr: Float64Array;
  /** The fumble chance multiplier by his ballSecurity (league average without the skill). */
  readonly ballSec: Float64Array;
  // Blocks, by player index.
  /** A blocker's defender, or -1. */
  readonly engagedTo: Int32Array;
  /** A defender's first and second blocker, or -1. */
  readonly blockA: Int32Array;
  readonly blockB: Int32Array;
  /** A defender's leverage: positive, his blockers are winning. */
  readonly lev: Float64Array;
  /** The block's axis, a unit vector from the first blocker to the defender when it formed. */
  readonly axisX: Float64Array;
  readonly axisY: Float64Array;
  /** The defender has shed a block this play. */
  readonly shed: Uint8Array;
  /** The blocker a freed defender has just shed, until he is in the runner's way (blockBeaten), blocked again or passed; else -1. */
  readonly shedFrom: Int32Array;
  /** Before this tick he cannot engage (a shed blocker) or tackle (a beaten tackler). */
  readonly stunUntil: Int32Array;
  /** The tick a defender was last beaten, and the share of his speed he kept: he recovers from it until stunUntil. */
  readonly beatenAt: Int32Array;
  readonly beatenShare: Float64Array;
  /** Before this tick the carrier cannot cut. */
  readonly cutUntil: Int32Array;
  // The tackle.
  /** A tackler wrapped up on the carrier. */
  readonly attached: Uint8Array;
  /** Wrap each tackler has put on the carrier. */
  readonly wrapBy: Float64Array;
  wrapTotal: number;
  /** The first tackler still wrapped on the carrier, or -1. */
  firstTackler: number;
  /** The carrier has crossed the line of scrimmage (the lane events are emitted once, at the crossing). */
  crossed: boolean;
  /** x of the called hole: the inside lane nearest the formation's laneX. Blocks wash defenders away from it. */
  readonly holeX: number;
  readonly dt: number;
  readonly tickMs: number;
  readonly handoff: LiveHandoffSpot;
  /** The called side, 1 or -1: the side a tie between left and right goes to, so a mirrored play mirrors exactly. */
  readonly hand: 1 | -1;
  readonly qb: number;
  readonly rb: number;
  readonly goalLineY: number;
  readonly ownGoalLineY: number;
  readonly endLineY: number;
  readonly ownEndLineY: number;
  readonly sidelineX: number;
  tick: number;
  carrier: number;
  ballX: number;
  ballY: number;
  handoffTick: number | null;
  /** The ball is on its way from the quarterback's hands to the back's. */
  exchanging: boolean;
  /** How close the quarterback and the back come at the mesh: the distance between their handoff spots. */
  readonly meshYards: number;
  /** The progress at each tick since the handoff, for the stopped-progress whistle. */
  readonly progressAt: Float64Array;
  /** The last tick the ball carrier moved faster than clock.stoppedSpeed: the same whistle waits for a whole second without one. */
  lastFast: number;
  /** The carrier's velocity at each tick (0 when slower than a first step from rest): he does not turn back on a way he ran within his braking time. */
  readonly ranX: Float64Array;
  readonly ranY: Float64Array;
  /** The tick those count from: when he got the ball, or his last cut. */
  ranFrom: number;
  /** Furthest y the ball reached with its current carrier (resets on a handoff). */
  progress: number;
  over: boolean;
  endState: LiveEndState | null;
  tickCapped: boolean;
  readonly events: LiveEvent[];
  /** Events of the latest tick (cleared at the start of each step). */
  tickEvents: LiveEvent[];
  /** The validated intents of the latest step, in index order. */
  intents: Intent[];
}

const OFFENSE_ORDER: readonly Position[] = ["OL", "TE", "QB", "RB", "WR"];
const DEFENSE_ORDER: readonly Position[] = ["DL", "LB", "CB", "S"];

function rating(p: Player, name: "speed" | "strength" | "agility" | "awareness"): number {
  return p.ratings[name];
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new LiveError("badData", what);
  return v;
}

/** Slot name to player: the first n of each position in pool order, numbered from 1 (personnel.json). */
function slotsOf(pool: TeamPool, counts: Slots, order: readonly Position[], what: string): Map<string, Player> {
  const on = onField(pool, counts, what);
  const out = new Map<string, Player>();
  for (const pos of order) (on[pos] ?? []).forEach((p, i) => out.set(`${pos}${i + 1}`, p));
  for (const pos of Object.keys(counts) as Position[]) if ((counts[pos] ?? 0) > 0 && !order.includes(pos)) throw new LiveError("badData", `${what} puts ${pos} on the field, which the live sim has no spot for`);
  return out;
}

interface Placed {
  readonly slot: string;
  readonly player: Player;
  readonly side: LiveSide;
  readonly at: LivePoint;
}

/** The 22 players in index order: offense in the alignment's slot order, then defense in the front's. */
function place(input: LiveInput, data: LiveData, endLineY: number): Placed[] {
  const formationSlots = need(data.personnel.offense[input.formation], `personnel.json has no formation ${input.formation}`);
  const spots = need(data.alignments.formations[input.formation], `alignments.json has no formation ${input.formation}`);
  const pkg = need(data.personnel.presetPackage[input.preset], `personnel.json has no preset ${input.preset}`);
  const pkgSlots = need(data.personnel.packages[pkg], `personnel.json has no package ${pkg}`);
  const front = need(data.fronts.presets[input.preset], `fronts.json has no preset ${input.preset}`);
  const off = slotsOf(input.offense, formationSlots, OFFENSE_ORDER, `${input.formation}`);
  const def = slotsOf(input.defense, pkgSlots, DEFENSE_ORDER, `${input.preset}`);
  const out: Placed[] = [];
  for (const [slot, at] of Object.entries(spots)) out.push({ slot, at, side: "O", player: need(off.get(slot), `${input.formation} has no player for slot ${slot}`) });
  // Near the goal line the defense comes up: nobody deeper than deepInsetYards short of the end line.
  // A man called behind the box, inside its width, never comes up into it: he stops a body radius
  // behind it, or a body further back where another man already has that spot.
  const { box, body, defense } = data.insideRun;
  const deepY = endLineY - defense.deepInsetYards;
  const behindBox = (at: LivePoint): boolean => Math.abs(at.x) <= box.halfWidthYards && at.y > box.depthYards;
  const others = Object.values(front.spots).filter((at) => !behindBox(at)).map((at) => ({ x: at.x, y: Math.min(at.y, deepY) }));
  const comeUp = (at: LivePoint): number => {
    if (!behindBox(at)) return Math.min(at.y, deepY);
    const near = box.depthYards + body.radiusYards;
    const taken = others.some((o) => (o.x - at.x) * (o.x - at.x) + (o.y - near) * (o.y - near) < 4 * body.radiusYards * body.radiusYards);
    return Math.min(at.y, Math.max(deepY, taken ? box.depthYards + 2 * body.radiusYards : near));
  };
  for (const [slot, at] of Object.entries(front.spots)) out.push({ slot, at: { x: at.x, y: comeUp(at) }, side: "X", player: need(def.get(slot), `${input.preset} has no player for slot ${slot}`) });
  if (out.length !== 22 || off.size !== Object.keys(spots).length || def.size !== Object.keys(front.spots).length) {
    throw new LiveError("badData", `${input.formation} against ${input.preset} puts ${out.length} players on the field (offense ${off.size} for ${Object.keys(spots).length} spots, defense ${def.size} for ${Object.keys(front.spots).length})`);
  }
  return out;
}

/**
 * Blocking assignments at the snap (designed; spec, Blocking). Line blockers (linemen and tight
 * ends on the line), from the center out (two as far out as each other in slot order, so a mirrored
 * play gives every man the same job), take the front defender man over them or shaded to their
 * inside; an uncovered one doubles the nearest covered front defender and then climbs to the
 * nearest linebacker, or climbs straight away if no double is near; a back or tight end off the line
 * takes the nearest second-level defender left; receivers stalk the nearest defensive back.
 */
function assign(placed: readonly Placed[], data: LiveData): Assignment[] {
  const box = data.insideRun.box;
  const b = data.insideRun.block;
  const inBox = (p: Placed): boolean => p.side === "X" && Math.abs(p.at.x) <= box.halfWidthYards && p.at.y <= box.depthYards;
  const d2 = (a: LivePoint, c: LivePoint): number => (a.x - c.x) * (a.x - c.x) + (a.y - c.y) * (a.y - c.y);
  const nearest = (from: Placed, pool: readonly Placed[]): Placed | null => {
    let best: Placed | null = null;
    for (const q of pool) if (best === null || d2(from.at, q.at) < d2(from.at, best.at)) best = q;
    return best;
  };
  const front = placed.filter((p) => inBox(p) && p.at.y <= b.lineDepthYards);
  const second = placed.filter((p) => inBox(p) && p.at.y > b.lineDepthYards);
  const dbs = placed.filter((p) => p.side === "X" && (p.player.position === "CB" || p.player.position === "S"));
  const onLine = (p: Placed): boolean => p.side === "O" && (p.player.position === "OL" || p.player.position === "TE") && p.at.y > -b.lineDepthYards;
  const line = placed.filter(onLine).sort((p, q) => Math.abs(p.at.x) - Math.abs(q.at.x));
  const target = new Map<Placed, Placed>();
  const then = new Map<Placed, Placed>();
  const blockers = new Map<Placed, number>();
  const take = (who: Placed, t: Placed): void => {
    target.set(who, t);
    blockers.set(t, (blockers.get(t) ?? 0) + 1);
  };
  // Man over or inside shade.
  for (const ol of line) {
    const inward = ol.at.x > 0 ? -1 : ol.at.x < 0 ? 1 : 0;
    let best: Placed | null = null;
    for (const d of front) {
      if (blockers.has(d)) continue;
      const dx = d.at.x - ol.at.x;
      const ok = Math.abs(dx) <= b.overYards || (inward !== 0 && dx * inward > 0 && Math.abs(dx) <= b.insideYards);
      if (ok && (best === null || Math.abs(dx) < Math.abs(best.at.x - ol.at.x))) best = d;
    }
    if (best !== null) take(ol, best);
  }
  const climbTo = (who: Placed): Placed | null => nearest(who, second.filter((q) => !blockers.has(q)));
  // Uncovered: double a covered front defender near him, then climb; or climb now.
  for (const ol of line) {
    if (target.has(ol)) continue;
    const dbl = nearest(ol, front.filter((d) => (blockers.get(d) ?? 0) === 1 && d2(ol.at, d.at) <= b.doubleYards * b.doubleYards));
    const lb = climbTo(ol);
    if (dbl !== null) {
      take(ol, dbl);
      if (lb !== null) {
        then.set(ol, lb);
        blockers.set(lb, (blockers.get(lb) ?? 0) + 1);
      }
    } else if (lb !== null) take(ol, lb);
  }
  // Backs and tight ends off the line lead to the second level.
  for (const p of placed) {
    if (p.side !== "O" || onLine(p) || !(p.player.position === "TE")) continue;
    const t = climbTo(p) ?? nearest(p, [...front, ...second].filter((q) => !blockers.has(q)));
    if (t !== null) take(p, t);
  }
  return placed.map((p): Assignment => {
    const pos = p.player.position;
    if (p.side === "X") return { text: pos === "DL" ? "Rush the ball" : pos === "LB" ? "Read, then fill" : "Read, then support", target: null, then: null };
    if (pos === "QB") return { text: "Hand off", target: null, then: null };
    if (pos === "RB") return { text: "Carry: inside run", target: null, then: null };
    if (pos === "WR") {
      const t = nearest(p, dbs);
      return { text: t === null ? "Stalk" : `Stalk ${t.slot}`, target: t?.player.id ?? null, then: null };
    }
    const t = target.get(p);
    if (t === undefined) return { text: "Block", target: null, then: null };
    const n = then.get(p);
    return { text: n === undefined ? `Block ${t.slot}` : `Double ${t.slot}, then ${n.slot}`, target: t.player.id, then: n?.player.id ?? null };
  });
}

/** A rating or skill; a skill the player does not have counts as the league average (ratings.average). */
function value(p: Player, name: string, average: number): number {
  const r = (p.ratings as Readonly<Record<string, number>>)[name];
  if (r !== undefined) return r;
  return p.skills[name] ?? average;
}

/** The weighted sum of a player's rating edges over the league average; `skill` reads the position's skill from the map. */
function power(p: Player, w: LiveWeights, skills: Readonly<Record<string, string>> | null, edge: LiveTable, average: number): number {
  let s = 0;
  const skill = skills === null ? undefined : skills[p.position];
  if (w.skill !== undefined && skill !== undefined) s += w.skill * tableAt(edge, value(p, skill, average));
  if (w.speed !== undefined) s += w.speed * tableAt(edge, p.ratings.speed);
  if (w.strength !== undefined) s += w.strength * tableAt(edge, p.ratings.strength);
  if (w.agility !== undefined) s += w.agility * tableAt(edge, p.ratings.agility);
  if (w.awareness !== undefined) s += w.awareness * tableAt(edge, p.ratings.awareness);
  if (w.elusiveness !== undefined) s += w.elusiveness * tableAt(edge, value(p, "elusiveness", average));
  return s;
}

/**
 * Builds the world at the snap (tick 0) and makes the snap-time draws: first the run's direction
 * (one draw: half the plays are the formation, front and handoff mirrored left for right), then 2
 * noise terms per player in index order, then one more per linebacker (his depth) and 2 per
 * defensive back (his depth and reaction stagger) in index order.
 */
export function createWorld(input: LiveInput, rng: Rng, data: LiveData): World {
  const ir = data.insideRun;
  if (!ir.formations.includes(input.formation)) throw new LiveError("badInput", `the inside run is not built for formation ${input.formation}`);
  if (!Number.isInteger(input.yardLine100) || input.yardLine100 < 1 || input.yardLine100 > 99) throw new LiveError("badInput", `yardLine100 must be 1 to 99, got ${input.yardLine100}`);
  // The distance sets the line to gain the linebackers read (PlayerView.toGainY, capped at the goal
  // line): it must be a finite number of yards, at least 1.
  if (typeof input.distance !== "number" || !Number.isFinite(input.distance) || input.distance < 1) throw new LiveError("badInput", `distance must be a finite number of yards, at least 1, got ${input.distance}`);
  const goalLineY = input.yardLine100;
  const ownGoalLineY = input.yardLine100 - 100;
  const endLineY = goalLineY + ir.field.endZoneYards;
  const ownEndLineY = ownGoalLineY - ir.field.endZoneYards;
  // The run's direction (lead 2026-12-18): one draw, then the whole play is mirrored across the
  // middle of the field (offense, front and handoff), so every formation runs both ways.
  const mirror = rng.nextFloat() < ir.handoff.mirrorShare;
  const placed = mirror ? place(input, data, endLineY).map((p) => ({ ...p, at: { x: -p.at.x, y: p.at.y } })) : place(input, data, endLineY);
  const m = mirror ? -1 : 1;
  const n = placed.length;
  const f64 = (): Float64Array => new Float64Array(n);
  const x = f64();
  const y = f64();
  const hx = f64();
  const hy = f64();
  const top = f64();
  const accelStep = f64();
  const decelStep = f64();
  const startMs = f64();
  const reactionMs = f64();
  const blockPow = f64();
  const shedPow = f64();
  const tacklePow = f64();
  const carryPow = f64();
  const cutPow = f64();
  const cutKeep = f64();
  const cutDefPow = f64();
  const wrapStr = f64();
  const ballSec = f64();
  const none = (): Int32Array => new Int32Array(n).fill(-1);
  const dt = ir.clock.tickMs / 1000;
  const r = ir.ratings;
  placed.forEach((p, i) => {
    x[i] = p.at.x;
    y[i] = p.at.y;
    // Offense faces downfield, defense faces the offense.
    hx[i] = 0;
    hy[i] = p.side === "O" ? 1 : -1;
    const pos = p.player.position;
    const t = need(r.topSpeed.byPosition[pos], `inside-run.json has no top speed for ${pos}`) * tableAt(r.topSpeed.bySpeed, rating(p.player, "speed"));
    top[i] = t;
    const accelS = (need(r.accel.msByPosition[pos], `inside-run.json has no accel for ${pos}`) * tableAt(r.accel.byAgility, rating(p.player, "agility"))) / 1000;
    accelStep[i] = (t / accelS) * dt;
    decelStep[i] = (t / (r.decelMs / 1000)) * dt;
    // Snap-time draws, in index order: the start, then the reaction.
    const startNoise = noise(rng, r.noiseDraws);
    const reactNoise = noise(rng, r.noiseDraws);
    startMs[i] = Math.max(0, need(r.start.msByPosition[pos], `inside-run.json has no start for ${pos}`) + startNoise * r.start.noiseMs);
    reactionMs[i] = Math.max(0, need(r.reaction.msByPosition[pos], `inside-run.json has no reaction for ${pos}`) + tableAt(r.reaction.byAwareness, rating(p.player, "awareness")) + reactNoise * r.reaction.noiseMs);
    // Contest powers (no draws).
    const pl = p.player;
    const edge = r.edge;
    const bk = ir.block;
    const tk = ir.tackle;
    blockPow[i] = (bk.blockerBase[pos] ?? 0) + power(pl, bk.blockerWeights, bk.skill, edge, r.average);
    shedPow[i] = (bk.defenderBase[pos] ?? 0) + power(pl, bk.defenderWeights, bk.defenderSkill, edge, r.average);
    tacklePow[i] = (tk.tacklerBase[pos] ?? 0) + power(pl, tk.skill[pos] === undefined ? tk.noSkill : tk.withSkill, tk.skill, edge, r.average);
    carryPow[i] = power(pl, tk.carrierWeights, null, edge, r.average);
    cutPow[i] = power(pl, ir.cut.carrierWeights, null, edge, r.average);
    cutKeep[i] = tableAt(ir.cut.keepByEdge, cutPow[i] as number);
    cutDefPow[i] = power(pl, ir.cut.defenderWeights, null, edge, r.average);
    wrapStr[i] = tableAt(tk.wrapByStrength, pl.ratings.strength);
    ballSec[i] = tableAt(ir.fumble.byBallSecurity, value(pl, "ballSecurity", r.average));
  });
  // The second level's stagger (designed): each linebacker and defensive back, in index order, draws
  // his own depth off the front's spot, and a defensive back his own reaction too, so they do not
  // arrive as one wave. Never in front of their own line, where they would be offside, never past the
  // end line's inset, and the box is the one the call shows: a man called in it stays in it, whatever
  // his position, and a man called deeper than it, inside its width, lines up a body behind it at
  // least. Nor on top of another man: a spot
  // within two body radii of one is not taken, and he stands where the front puts him. The assignments
  // read the front's spots, as called.
  const deepY = endLineY - ir.defense.deepInsetYards;
  const apart2 = 4 * ir.body.radiusYards * ir.body.radiusYards;
  const lineY = Math.min(...placed.filter((p) => p.side === "X" && p.player.position === "DL").map((p) => p.at.y));
  placed.forEach((p, i) => {
    const pos = p.player.position;
    const db = pos === "CB" || pos === "S";
    if (!db && pos !== "LB") return;
    const depthNoise = noise(rng, r.noiseDraws);
    const box = ir.box;
    const over = Math.abs(p.at.x) <= box.halfWidthYards;
    const called = over && p.at.y <= box.depthYards;
    // Near the goal line a man kept behind the box may already stand deeper than deepY: he drifts no deeper.
    const deepest = Math.max(p.at.y, called ? Math.min(deepY, box.depthYards) : deepY);
    const nearest = over && !called ? box.depthYards + ir.body.radiusYards : lineY;
    const spotY = Math.min(deepest, Math.max(nearest, (y[i] as number) + depthNoise * (db ? ir.defense.dbDepthSpreadYards : ir.defense.lbDepthSpreadYards)));
    if (placed.every((_, j) => j === i || ((x[j] as number) - (x[i] as number)) * ((x[j] as number) - (x[i] as number)) + ((y[j] as number) - spotY) * ((y[j] as number) - spotY) >= apart2)) y[i] = spotY;
    if (db) reactionMs[i] = Math.max(0, (reactionMs[i] as number) + noise(rng, r.noiseDraws) * ir.defense.dbReactionSpreadMs);
  });
  const ids = placed.map((p) => p.player.id);
  const qb = placed.findIndex((p) => p.player.position === "QB");
  const rb = placed.findIndex((p) => p.player.position === "RB");
  if (qb < 0 || rb < 0) throw new LiveError("badData", `${input.formation} needs a quarterback and a running back for the inside run`);
  const spot = need(ir.handoff.byFormation[input.formation as LiveFormation], `inside-run.json has no handoff for ${input.formation}`);
  // The world's own frozen copies: controllers see these, so nothing they do reaches the data.
  const handoff: LiveHandoffSpot = Object.freeze({ tick: spot.tick, qb: Object.freeze({ x: m * spot.qb.x, y: spot.qb.y }), rb: Object.freeze({ x: m * spot.rb.x, y: spot.rb.y }), laneX: m * spot.laneX });
  return {
    data,
    rng,
    input,
    n,
    ids,
    index: new Map(ids.map((id, i) => [id, i])),
    side: placed.map((p) => p.side),
    position: placed.map((p) => p.player.position),
    slot: placed.map((p) => p.slot),
    players: placed.map((p) => p.player),
    assignment: Object.freeze(assign(placed, data).map((a) => Object.freeze(a))),
    x,
    y,
    vx: f64(),
    vy: f64(),
    hx,
    hy,
    speed: f64(),
    top,
    accelStep,
    decelStep,
    startMs,
    reactionMs,
    contact: new Uint8Array(n),
    blockPow,
    shedPow,
    tacklePow,
    carryPow,
    cutPow,
    cutKeep,
    cutDefPow,
    wrapStr,
    ballSec,
    engagedTo: none(),
    blockA: none(),
    blockB: none(),
    lev: f64(),
    axisX: f64(),
    axisY: f64(),
    shed: new Uint8Array(n),
    shedFrom: none(),
    stunUntil: new Int32Array(n),
    beatenAt: new Int32Array(n),
    beatenShare: f64(),
    cutUntil: new Int32Array(n),
    attached: new Uint8Array(n),
    wrapBy: f64(),
    wrapTotal: 0,
    firstTackler: -1,
    crossed: false,
    holeX: ir.lanes.inside.reduce((best, l) => (Math.abs(l.x - handoff.laneX) < Math.abs(best - handoff.laneX) ? l.x : best), Infinity),
    dt,
    tickMs: ir.clock.tickMs,
    handoff,
    hand: handoff.laneX < 0 ? -1 : 1,
    qb,
    rb,
    goalLineY,
    ownGoalLineY,
    endLineY,
    ownEndLineY,
    sidelineX: ir.field.widthYards / 2,
    tick: 0,
    carrier: qb,
    ballX: x[qb] as number,
    ballY: y[qb] as number,
    handoffTick: null,
    exchanging: false,
    meshYards: len2(handoff.qb.x - handoff.rb.x, handoff.qb.y - handoff.rb.y),
    progressAt: new Float64Array(ir.clock.maxTicks + 1),
    lastFast: 0,
    ranX: new Float64Array(ir.clock.maxTicks + 1),
    ranY: new Float64Array(ir.clock.maxTicks + 1),
    ranFrom: 1,
    progress: y[qb] as number,
    over: false,
    endState: null,
    tickCapped: false,
    events: [],
    tickEvents: [],
    intents: [],
  };
}
