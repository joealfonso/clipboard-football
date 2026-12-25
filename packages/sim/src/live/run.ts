// runLiveInsideRun: one inside run, tick by tick, beside resolvePlay (never instead of it). Each tick
// it asks for every player's Intent in index order, and calls step(). A player with a controller of
// his own is asked through a PlayerView, a copy; the rest get the built-in AI, which reads the world
// through a Sight instead (sight.ts), so no view is built for them. The record keeps every tick's positions, ball, events,
// contacts and validated intents, so a play replays exactly from its seed and intents.

import type { Rng } from "../rng";
import { createAi } from "./ai";
import { sightOfWorld, type Sight } from "./sight";
import { step } from "./step";
import { LIVE_RECORD_KIND, type Controller, type ControllerSource, type Intent, type LiveData, type LiveInput, type LiveOptions, type LiveRecord, type LiveRecordPlayer, type LiveRecordTick, type LiveRun, type PlayerView, type SeenPlayer } from "./types";
import { renderWhy, fieldYards } from "./why";
import { createWorld, type World } from "./world";

const NO_COOLDOWNS: Readonly<Record<string, number>> = Object.freeze({});

const aiCache = new WeakMap<LiveData, (s: Sight) => Intent>();
function aiFor(data: LiveData): (s: Sight) => Intent {
  let ai = aiCache.get(data);
  if (ai === undefined) {
    ai = createAi(data);
    aiCache.set(data, ai);
  }
  return ai;
}

// The view is a copy (spec amendment 2026-12-12: nothing a controller does to it can change the
// play, the data or another controller's view). The view and its self are fresh for each player.
// The players list and the ball are built fresh each tick (when a controller first needs them) and
// frozen, so one list serves every view; the handoff spot and the assignments are the world's own frozen copies (createWorld).
// Only what is shared is frozen: freezing every view measurably slowed the tick.
function seenAll(w: World): readonly SeenPlayer[] {
  const out: SeenPlayer[] = new Array<SeenPlayer>(w.n);
  for (let i = 0; i < w.n; i++) {
    const engaged = (w.engagedTo[i] as number) >= 0 || (w.blockA[i] as number) >= 0;
    out[i] = Object.freeze({ id: w.ids[i] as string, side: w.side[i] as "O" | "X", position: w.position[i] as string, x: w.x[i] as number, y: w.y[i] as number, vx: w.vx[i] as number, vy: w.vy[i] as number, hasBall: i === w.carrier, engaged });
  }
  return Object.freeze(out);
}

/** Ticks until his actions can be used again (the next tick counts as one): fresh each view, empty when none. */
function cooldownsOf(w: World, i: number): PlayerView["self"]["cooldowns"] {
  const next = w.tick + 1;
  if (i === w.carrier) {
    const c = (w.cutUntil[i] as number) - next;
    return c > 0 ? { cut: c } : NO_COOLDOWNS;
  }
  const s = (w.stunUntil[i] as number) - next;
  if (s <= 0) return NO_COOLDOWNS;
  return w.side[i] === "X" ? { tackle: s } : { engage: s };
}

function ballOf(w: World): PlayerView["ball"] {
  return Object.freeze({ x: w.ballX, y: w.ballY, carrierId: w.ids[w.carrier] ?? null, handoffTick: w.handoffTick });
}

function viewOf(w: World, i: number, players: readonly SeenPlayer[], ball: PlayerView["ball"]): PlayerView {
  const me = players[i] as SeenPlayer;
  const nextMs = (w.tick + 1) * w.tickMs;
  const holds = w.side[i] === "O" ? (w.engagedTo[i] as number) : (w.blockA[i] as number);
  const status = i === w.carrier ? "carrier" : holds >= 0 ? "engaged" : nextMs < (w.startMs[i] as number) ? "waiting" : "moving";
  return {
    tick: w.tick,
    tickMs: w.tickMs,
    self: { id: me.id, side: me.side, position: me.position, x: me.x, y: me.y, vx: me.vx, vy: me.vy, hasBall: me.hasBall, engaged: me.engaged, index: i, hx: w.hx[i] as number, hy: w.hy[i] as number, status, reactionMs: w.reactionMs[i] as number, cooldowns: cooldownsOf(w, i), engagedWith: holds >= 0 ? (w.ids[holds] as string) : null },
    players,
    ball,
    handoff: w.handoff,
    goalLineY: w.goalLineY,
    toGainY: Math.min(w.input.distance, w.goalLineY),
    ownGoalLineY: w.ownGoalLineY,
    sidelineX: w.sidelineX,
    assignment: w.assignment[i] as World["assignment"][number],
  };
}

function snapshot(w: World): LiveRecordTick {
  const positions = new Array<number>(2 * w.n);
  const contacts: number[] = [];
  for (let i = 0; i < w.n; i++) {
    positions[2 * i] = w.x[i] as number;
    positions[2 * i + 1] = w.y[i] as number;
    if (w.contact[i] === 1) contacts.push(i);
  }
  return { positions, ball: { x: w.ballX, y: w.ballY, carrierId: w.ids[w.carrier] ?? null }, status: w.over ? "dead" : "live", events: w.tickEvents, contacts, intents: w.intents };
}

function toSource(controllers: ReadonlyMap<string, Controller> | ControllerSource | undefined): ControllerSource | undefined {
  if (controllers === undefined) return undefined;
  if ("controllerFor" in controllers && typeof controllers.controllerFor === "function") return controllers;
  const m = controllers as ReadonlyMap<string, Controller>;
  return { controllerFor: (id) => m.get(id) };
}

/**
 * Runs one inside run. `rng` must come from `input.seed` (the seed is logged with the play). The
 * snap-time draws (2 noise terms per player, index order) come first; after the snap the only
 * randomness is the contests' draws inside step().
 * `controllers` maps a player id to his controller, or is read every tick through controllerFor;
 * anyone without one gets the AI.
 */
export function runLiveInsideRun(input: LiveInput, rng: Rng, data: LiveData, controllers?: ReadonlyMap<string, Controller> | ControllerSource, options: LiveOptions = {}): LiveRun {
  const w = createWorld(input, rng, data);
  const ai = aiFor(data);
  const sight = sightOfWorld(w);
  const source = toSource(controllers);
  const keep = options.record !== false;
  const ticks: LiveRecordTick[] = [];
  if (keep) ticks.push(snapshot(w));
  const intents = new Array<Intent>(w.n);
  while (!w.over) {
    let players: readonly SeenPlayer[] | null = null;
    let ball: PlayerView["ball"] | null = null;
    sight.look();
    for (let i = 0; i < w.n; i++) {
      const c = source?.controllerFor(w.ids[i] as string, w.tick);
      // Nobody else has him (null too, from a source that is not type checked): the AI.
      if (c === undefined || c === null) {
        intents[i] = ai(sight.as(i));
        continue;
      }
      players ??= seenAll(w);
      ball ??= ballOf(w);
      intents[i] = c.decide(viewOf(w, i, players, ball));
    }
    step(w, intents);
    if (keep) ticks.push(snapshot(w));
  }
  // Swing: forward progress from each event to the next (the last to the whistle).
  const evs = w.events;
  for (let k = 0; k < evs.length; k++) {
    const e = evs[k] as (typeof evs)[number];
    const next = evs[k + 1];
    e.swing = (next === undefined ? w.progress : next.progress) - e.progress;
  }
  const players: LiveRecordPlayer[] = w.players.map((p, i) => ({ id: p.id, side: w.side[i] as "O" | "X", position: p.position, slot: w.slot[i] as string, number: p.number, name: p.name }));
  // Short of a goal line never rounds onto it (fieldYards); the why line counts the same way.
  const yards = fieldYards(w.progress, input.yardLine100);
  const names = new Map(players.map((p) => [p.id, p.name]));
  const record: LiveRecord | null = keep
    ? { version: 0, kind: LIVE_RECORD_KIND, seed: input.seed, tickMs: w.tickMs, yardLine100: input.yardLine100, down: input.down, distance: input.distance, formation: input.formation, preset: input.preset, players, ticks }
    : null;
  return {
    seed: input.seed,
    yards,
    progress: w.progress,
    endState: w.endState ?? "tackled",
    tickCapped: w.tickCapped,
    ticks: w.tick,
    events: evs,
    why: renderWhy(data.why, evs, yards, names, input.yardLine100),
    players,
    record,
  };
}

/**
 * Controllers that replay a record's validated intents: player i at view tick t gets the intent
 * stored at tick t + 1 (the tick it produced). With the same seed and input the play is the same.
 */
export function replayControllers(record: LiveRecord): ControllerSource {
  const index = new Map(record.players.map((p, i) => [p.id, i]));
  return {
    controllerFor(id, tick) {
      const i = index.get(id);
      const intent = i === undefined ? undefined : record.ticks[tick + 1]?.intents[i];
      if (intent === undefined) return undefined;
      return { decide: () => intent };
    },
  };
}
