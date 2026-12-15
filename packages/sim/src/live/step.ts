// One tick of the live play: step(world, intents) -> world. Controllers sit outside it; it reads
// only the world, the intents, the data and the world's Rng, so the same world and intents give
// the same next world on every engine (spec, Locked decision 4: + - * /, comparisons, abs, min,
// max, floor, imul only). It moves the world in place and returns it (no copy per tick, for speed).
//
// Order (spec, Tick loop): validate the intents; move (acceleration, top speed, turn limit), then
// soft separation; contests (milestone 1 has only the tackle: the nearest defender within reach
// who asks to tackle wraps the carrier); events and the whistle.

import { clampUnit, len2, sqrtN, tableAt } from "./math";
import { INTENT_ACTIONS, type Intent, type IntentAction, type LiveEvent, type LiveEventType } from "./types";
import type { World } from "./world";

const NO_INTENT: Intent = { move: { x: 0, y: 0 }, action: null, target: null };
const OFFENSE_ACTIONS: ReadonlySet<IntentAction> = new Set(["engage", "shed", "cut", "juke", "power", "dive"]);
const DEFENSE_ACTIONS: ReadonlySet<IntentAction> = new Set(["engage", "shed", "tackle"]);
const ACTIONS: ReadonlySet<string> = new Set(INTENT_ACTIONS);

/**
 * The sim's reading of a controller's intent for player i: a direction longer than 1 is cut to a
 * unit vector, a non-finite one is no move, an action his side cannot take or a target not on the
 * field is null. Idempotent: an already-valid intent comes back with the same bits.
 */
export function validateIntent(w: World, i: number, intent: Intent | undefined): Intent {
  if (intent === undefined || intent === null || typeof intent !== "object") return NO_INTENT;
  let mx = Number(intent.move?.x);
  let my = Number(intent.move?.y);
  if (!(mx - mx === 0) || !(my - my === 0)) {
    mx = 0;
    my = 0;
  }
  const move = { x: mx, y: my };
  clampUnit(mx, my, move);
  const a = intent.action;
  const allowed = w.side[i] === "O" ? OFFENSE_ACTIONS : DEFENSE_ACTIONS;
  const action = typeof a === "string" && ACTIONS.has(a) && allowed.has(a) ? a : null;
  const target = typeof intent.target === "string" && w.index.has(intent.target) ? intent.target : null;
  return { move, action, target };
}

function emit(w: World, type: LiveEventType, carrier: number, other: number, progress: number): void {
  const e: LiveEvent = { type, tick: w.tick, carrier: w.ids[carrier] as string, other: other < 0 ? null : (w.ids[other] as string), progress, swing: 0 };
  w.events.push(e);
  w.tickEvents.push(e);
}

function whistle(w: World, state: NonNullable<World["endState"]>): void {
  w.over = true;
  w.endState = state;
}

/** Advances the world one tick with one intent per player (index order). Does nothing once the whistle has blown. */
export function step(w: World, intents: readonly (Intent | undefined)[]): World {
  if (w.over) return w;
  const ir = w.data.insideRun;
  const n = w.n;
  const { x, y, vx, vy, hx, hy, speed, top, contact } = w;
  const dt = w.dt;
  w.tick += 1;
  w.tickEvents = [];
  contact.fill(0);
  const nowMs = w.tick * w.tickMs;
  const valid: Intent[] = new Array<Intent>(n);
  for (let i = 0; i < n; i++) valid[i] = validateIntent(w, i, intents[i]);
  w.intents = valid;

  // 1. Move: turn limit, then acceleration toward the wanted speed (never above top).
  const freeSpeed = ir.body.turnFreeSpeed;
  const c = ir.body.turnPerTick.cos;
  const s = ir.body.turnPerTick.sin;
  for (let i = 0; i < n; i++) {
    if (nowMs < (w.startMs[i] as number)) {
      vx[i] = 0;
      vy[i] = 0;
      speed[i] = 0;
      continue;
    }
    const m = (valid[i] as Intent).move;
    const effort = len2(m.x, m.y);
    let sp = speed[i] as number;
    let share = 1;
    if (effort > 0) {
      const dx = m.x / effort;
      const dy = m.y / effort;
      const ox = hx[i] as number;
      const oy = hy[i] as number;
      const dot = ox * dx + oy * dy;
      share = tableAt(ir.body.turnSpeedShare, dot);
      if (dot >= c) {
        hx[i] = dx;
        hy[i] = dy;
      } else if (sp >= freeSpeed) {
        // At speed, turn by the limit toward the wanted side (left on an exact reversal).
        const sgn = ox * dy - oy * dx >= 0 ? 1 : -1;
        const rx = ox * c - sgn * s * oy;
        const ry = oy * c + sgn * s * ox;
        const rl = len2(rx, ry);
        hx[i] = rx / rl;
        hy[i] = ry / rl;
      } else {
        // Slow: he plants and goes the new way from rest.
        sp = 0;
        hx[i] = dx;
        hy[i] = dy;
      }
    }
    const want = effort * (top[i] as number) * share;
    if (want > sp) sp = Math.min(want, sp + (w.accelStep[i] as number));
    else sp = Math.max(want, sp - (w.decelStep[i] as number));
    speed[i] = sp;
    vx[i] = (hx[i] as number) * sp;
    vy[i] = (hy[i] as number) * sp;
  }

  // 2. Soft separation, velocity level, sorted pairs: bodies do not stack.
  const minD = 2 * ir.body.radiusYards;
  const minD2 = minD * minD;
  const shareSep = (ir.body.separationShare * 0.5) / dt;
  for (let i = 0; i < n; i++) {
    const pix = (x[i] as number) + (vx[i] as number) * dt;
    const piy = (y[i] as number) + (vy[i] as number) * dt;
    for (let j = i + 1; j < n; j++) {
      const dx = pix - ((x[j] as number) + (vx[j] as number) * dt);
      if (dx >= minD || dx <= -minD) continue;
      const dy = piy - ((y[j] as number) + (vy[j] as number) * dt);
      if (dy >= minD || dy <= -minD) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD2) continue;
      const d = sqrtN(d2);
      const nx = d > 0 ? dx / d : 1;
      const ny = d > 0 ? dy / d : 0;
      const push = (minD - d) * shareSep;
      vx[i] = (vx[i] as number) + nx * push;
      vy[i] = (vy[i] as number) + ny * push;
      vx[j] = (vx[j] as number) - nx * push;
      vy[j] = (vy[j] as number) - ny * push;
      contact[i] = 1;
      contact[j] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    if (contact[i] === 0) continue;
    const sp = len2(vx[i] as number, vy[i] as number);
    const t = top[i] as number;
    if (sp > t) {
      vx[i] = ((vx[i] as number) * t) / sp;
      vy[i] = ((vy[i] as number) * t) / sp;
      speed[i] = t;
    } else speed[i] = sp;
  }

  // 3. Integrate. Everyone but the carrier stays on the field.
  const half = w.sidelineX;
  for (let i = 0; i < n; i++) {
    const ox = x[i] as number;
    const oy = y[i] as number;
    let nx = ox + (vx[i] as number) * dt;
    let ny = oy + (vy[i] as number) * dt;
    if (i !== w.carrier) {
      const cx = Math.max(-half, Math.min(half, nx));
      const cy = Math.max(w.ownEndLineY, Math.min(w.endLineY, ny));
      if (cx !== nx || cy !== ny) {
        nx = cx;
        ny = cy;
        vx[i] = (nx - ox) / dt;
        vy[i] = (ny - oy) / dt;
        speed[i] = len2(vx[i] as number, vy[i] as number);
        contact[i] = 1;
      }
    }
    x[i] = nx;
    y[i] = ny;
  }

  // 4. The ball: handoff, then progress, the goal lines and sidelines, then the tackle.
  if (w.handoffTick === null && w.carrier === w.qb && w.tick >= w.handoff.tick) {
    const dx = (x[w.qb] as number) - (x[w.rb] as number);
    const dy = (y[w.qb] as number) - (y[w.rb] as number);
    if (dx * dx + dy * dy <= ir.handoff.reachYards * ir.handoff.reachYards) {
      w.carrier = w.rb;
      w.handoffTick = w.tick;
      w.progress = y[w.rb] as number;
      emit(w, "handoff", w.rb, w.qb, w.progress);
    }
  }
  const k = w.carrier;
  w.ballX = x[k] as number;
  w.ballY = y[k] as number;
  w.progress = Math.max(w.progress, w.ballY);
  if (w.progress >= w.goalLineY) {
    w.progress = w.goalLineY;
    emit(w, "touchdown", k, -1, w.progress);
    whistle(w, "touchdown");
  } else if (w.ballY < w.ownEndLineY) {
    emit(w, "safety", k, -1, w.progress);
    whistle(w, "safety");
  } else if (w.ballX > half || w.ballX < -half) {
    if (w.progress < w.ownGoalLineY) {
      emit(w, "safety", k, -1, w.progress);
      whistle(w, "safety");
    } else {
      emit(w, "outOfBounds", k, -1, w.progress);
      whistle(w, "outOfBounds");
    }
  } else {
    const carrierId = w.ids[k];
    const r2 = ir.tackle.radiusYards * ir.tackle.radiusYards;
    let best = -1;
    let bestD2 = 0;
    for (let i = 0; i < n; i++) {
      if (w.side[i] !== "X") continue;
      const it = valid[i] as Intent;
      if (it.action !== "tackle" || it.target !== carrierId) continue;
      const dx = (x[i] as number) - w.ballX;
      const dy = (y[i] as number) - w.ballY;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2 && (best < 0 || d2 < bestD2)) {
        best = i;
        bestD2 = d2;
      }
    }
    if (best >= 0) {
      contact[best] = 1;
      contact[k] = 1;
      emit(w, "tackle", k, best, w.progress);
      if (w.progress < w.ownGoalLineY) {
        emit(w, "safety", k, best, w.progress);
        whistle(w, "safety");
      } else whistle(w, "tackled");
    }
  }
  if (!w.over && w.tick >= ir.clock.maxTicks) {
    // The cap is a safeguard, never a designed ending: the ball is dead at forward progress and the
    // play reads "whistled" (a safety behind his own goal line), never tackled or out of bounds
    // (spec, LiveRun and the review amendments, 2026-12-12).
    w.tickCapped = true;
    emit(w, "tickCap", k, -1, w.progress);
    whistle(w, w.progress < w.ownGoalLineY ? "safety" : "whistled");
  }
  return w;
}
