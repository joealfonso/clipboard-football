// The live play's world: who is on the field, where they line up, their bodies (from ratings) and
// the snap-time draws. Built once per play; step.ts moves it tick by tick.

import type { Player, Position, Slots, TeamPool } from "../../../shared/src/engine";
import { onField } from "../engine/players";
import type { Rng } from "../rng";
import { noise, tableAt } from "./math";
import type { Assignment, Intent, LiveData, LiveEndState, LiveEvent, LiveFormation, LiveHandoffSpot, LiveInput, LivePoint, LiveSide, PlayerId } from "./types";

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
  /** 1 when a body, a sideline or a tackle changed his motion this tick. */
  readonly contact: Uint8Array;
  readonly dt: number;
  readonly tickMs: number;
  readonly handoff: LiveHandoffSpot;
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
  // A deep defender near the goal line stands inside the end zone, short of the end line.
  const deepY = endLineY - data.insideRun.defense.deepInsetYards;
  for (const [slot, at] of Object.entries(front.spots)) out.push({ slot, at: { x: at.x, y: Math.min(at.y, deepY) }, side: "X", player: need(def.get(slot), `${input.preset} has no player for slot ${slot}`) });
  if (out.length !== 22 || off.size !== Object.keys(spots).length || def.size !== Object.keys(front.spots).length) {
    throw new LiveError("badData", `${input.formation} against ${input.preset} puts ${out.length} players on the field (offense ${off.size} for ${Object.keys(spots).length} spots, defense ${def.size} for ${Object.keys(front.spots).length})`);
  }
  return out;
}

/** Milestone 1 assignments (designed): linemen and tight ends take the nearest box defender not yet taken, receivers the nearest defensive back. */
function assign(placed: readonly Placed[], data: LiveData): Assignment[] {
  const box = data.insideRun.box;
  const inBox = (p: Placed): boolean => p.side === "X" && Math.abs(p.at.x) <= box.halfWidthYards && p.at.y <= box.depthYards;
  const d2 = (a: LivePoint, b: LivePoint): number => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
  const nearest = (from: Placed, pool: readonly Placed[]): Placed | null => {
    let best: Placed | null = null;
    for (const q of pool) if (best === null || d2(from.at, q.at) < d2(from.at, best.at)) best = q;
    return best;
  };
  const boxDefenders = placed.filter(inBox);
  const dbs = placed.filter((p) => p.side === "X" && (p.player.position === "CB" || p.player.position === "S"));
  const taken = new Set<string>();
  return placed.map((p): Assignment => {
    const pos = p.player.position;
    if (p.side === "X") return { text: pos === "DL" ? "Rush the ball" : pos === "LB" ? "Read, then fill" : "Read, then support", target: null };
    if (pos === "QB") return { text: "Hand off", target: null };
    if (pos === "RB") return { text: "Carry: inside run", target: null };
    if (pos === "WR") {
      const t = nearest(p, dbs);
      return { text: t === null ? "Stalk" : `Stalk ${t.slot}`, target: t?.player.id ?? null };
    }
    const free = boxDefenders.filter((q) => !taken.has(q.player.id));
    const t = nearest(p, free.length > 0 ? free : boxDefenders);
    if (t === null) return { text: "Block", target: null };
    taken.add(t.player.id);
    return { text: `Block ${t.slot}`, target: t.player.id };
  });
}

/** Builds the world at the snap (tick 0) and makes the snap-time draws, 2 noise terms per player in index order. */
export function createWorld(input: LiveInput, rng: Rng, data: LiveData): World {
  const ir = data.insideRun;
  if (!ir.formations.includes(input.formation)) throw new LiveError("badInput", `the inside run is not built for formation ${input.formation}`);
  if (!Number.isInteger(input.yardLine100) || input.yardLine100 < 1 || input.yardLine100 > 99) throw new LiveError("badInput", `yardLine100 must be 1 to 99, got ${input.yardLine100}`);
  const goalLineY = input.yardLine100;
  const ownGoalLineY = input.yardLine100 - 100;
  const endLineY = goalLineY + ir.field.endZoneYards;
  const ownEndLineY = ownGoalLineY - ir.field.endZoneYards;
  const placed = place(input, data, endLineY);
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
  });
  const ids = placed.map((p) => p.player.id);
  const qb = placed.findIndex((p) => p.player.position === "QB");
  const rb = placed.findIndex((p) => p.player.position === "RB");
  if (qb < 0 || rb < 0) throw new LiveError("badData", `${input.formation} needs a quarterback and a running back for the inside run`);
  const spot = need(ir.handoff.byFormation[input.formation as LiveFormation], `inside-run.json has no handoff for ${input.formation}`);
  // The world's own frozen copies: controllers see these, so nothing they do reaches the data.
  const handoff: LiveHandoffSpot = Object.freeze({ tick: spot.tick, qb: Object.freeze({ x: spot.qb.x, y: spot.qb.y }), rb: Object.freeze({ x: spot.rb.x, y: spot.rb.y }), laneX: spot.laneX });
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
    dt,
    tickMs: ir.clock.tickMs,
    handoff,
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
    progress: y[qb] as number,
    over: false,
    endState: null,
    tickCapped: false,
    events: [],
    tickEvents: [],
    intents: [],
  };
}
