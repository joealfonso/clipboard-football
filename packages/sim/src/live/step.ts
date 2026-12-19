// One tick of the live play: step(world, intents) -> world. Controllers sit outside it; it reads
// only the world, the intents, the data and the world's Rng, so the same world and intents give
// the same next world on every engine (spec, Locked decision 4: + - * /, comparisons, abs, min,
// max, floor, imul only). It moves the world in place and returns it (no copy per tick, for speed).
//
// Order (spec, Tick loop): validate the intents; move (acceleration, top speed, turn limit, the
// carrier's cut), then engaged pairs and wrapped tacklers move together, then soft separation
// (never between two players locked in a block or a tackle); the ball (handoff, progress, goal
// lines, sidelines); contests in a fixed order, each drawing from the one Rng: blocks (engage,
// leverage, driven back or shed), the carrier's moves (cut, crossing the line), tackles (wrap,
// miss, break, down, fumble); the tick cap.

import { clampUnit, len2, sqrtN, tableAt } from "./math";
import { INTENT_ACTIONS, type Intent, type IntentAction, type LiveEvent, type LiveEventType, type LiveInsideRun, type LiveLane } from "./types";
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

function emit(w: World, type: LiveEventType, carrier: number, other: number, progress: number, blocker = -1, lane: LiveLane | null = null): void {
  const e: LiveEvent = { type, tick: w.tick, carrier: w.ids[carrier] as string, other: other < 0 ? null : (w.ids[other] as string), progress, swing: 0 };
  const out = blocker >= 0 || lane !== null ? { ...e, ...(blocker >= 0 ? { blocker: w.ids[blocker] as string } : {}), ...(lane !== null ? { lane } : {}) } : e;
  w.events.push(out);
  w.tickEvents.push(out);
}

/** The lane an x is in: A gap, B gap, or a bounce outside them (inside-run.json lanes). */
export function laneOf(ir: LiveInsideRun, x: number): LiveLane {
  const a = x < 0 ? -x : x;
  if (a < ir.lanes.aMaxX) return x < 0 ? "aLeft" : "aRight";
  if (a < ir.lanes.bMaxX) return x < 0 ? "bLeft" : "bRight";
  return "bounce";
}

/** Ends every block on defender j (he wrapped the carrier, or the play moved on). */
function releaseBlocks(w: World, j: number): void {
  if (w.blockers[j] === 0) return;
  for (let i = 0; i < w.n; i++) if (w.engagedTo[i] === j) w.engagedTo[i] = -1;
  w.blockers[j] = 0;
}

/** Scales i's velocity to at most `cap` and points his heading along it. */
function setVelocity(w: World, i: number, vx: number, vy: number, cap: number): void {
  let sp = len2(vx, vy);
  if (sp > cap) {
    vx = (vx * cap) / sp;
    vy = (vy * cap) / sp;
    sp = cap;
  }
  w.vx[i] = vx;
  w.vy[i] = vy;
  w.speed[i] = sp;
  if (sp > 0) {
    w.hx[i] = vx / sp;
    w.hy[i] = vy / sp;
  }
  w.contact[i] = 1;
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
  const { x, y, vx, vy, hx, hy, speed, top, contact, engagedTo, blockers, attached } = w;
  const dt = w.dt;
  w.tick += 1;
  w.tickEvents = [];
  w.cutFrom = -1;
  contact.fill(0);
  const tick = w.tick;
  const nowMs = tick * w.tickMs;
  const valid: Intent[] = new Array<Intent>(n);
  for (let i = 0; i < n; i++) valid[i] = validateIntent(w, i, intents[i]);
  w.intents = valid;
  const k0 = w.carrier;
  let wrapped = 0;
  for (let i = 0; i < n; i++) wrapped += attached[i] as number;

  // 1. Move: turn limit (or the carrier's cut), then acceleration toward the wanted speed (never above top).
  const freeSpeed = ir.body.turnFreeSpeed;
  const c = ir.body.turnPerTick.cos;
  const s = ir.body.turnPerTick.sin;
  const cut = ir.cut;
  for (let i = 0; i < n; i++) {
    if (nowMs < (w.startMs[i] as number)) {
      vx[i] = 0;
      vy[i] = 0;
      speed[i] = 0;
      continue;
    }
    const it = valid[i] as Intent;
    const m = it.move;
    const effort = len2(m.x, m.y);
    let sp = speed[i] as number;
    let share = 1;
    if (effort > 0) {
      const dx = m.x / effort;
      const dy = m.y / effort;
      const ox = hx[i] as number;
      const oy = hy[i] as number;
      const dot = ox * dx + oy * dy;
      const from = i === k0 && it.action === "cut" && it.target !== null ? (w.index.get(it.target) as number) : -1;
      if (from >= 0 && w.side[from] === "X" && tick >= w.cutReadyAt && sp >= cut.minSpeed) {
        // The cut: a heading change past the turn limit, up to cut.maxTurn, at a cost in speed.
        if (dot >= cut.maxTurn.cos) {
          hx[i] = dx;
          hy[i] = dy;
        } else {
          const sgn = ox * dy - oy * dx >= 0 ? 1 : -1;
          const rx = ox * cut.maxTurn.cos - sgn * cut.maxTurn.sin * oy;
          const ry = oy * cut.maxTurn.cos + sgn * cut.maxTurn.sin * ox;
          const rl = len2(rx, ry);
          hx[i] = rx / rl;
          hy[i] = ry / rl;
        }
        sp *= tableAt(cut.keepShare, w.elusion[i] as number);
        share = tableAt(ir.body.turnSpeedShare, (hx[i] as number) * dx + (hy[i] as number) * dy);
        w.cutReadyAt = tick + cut.cooldownTicks;
        w.cutFrom = from;
      } else {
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
    }
    let want = effort * (top[i] as number) * share;
    if ((w.busyUntil[i] as number) > tick) want *= ir.tackle.stunSpeedShare;
    if (i === k0) for (let q = 0; q < wrapped; q++) want *= ir.tackle.dragShare;
    if (want > sp) sp = Math.min(want, sp + (w.accelStep[i] as number));
    else sp = Math.max(want, sp - (w.decelStep[i] as number));
    speed[i] = sp;
    vx[i] = (hx[i] as number) * sp;
    vy[i] = (hy[i] as number) * sp;
  }

  // 2. Locked bodies move together. A blocked defender keeps moveShare of his own velocity and is
  // moved along each blocker-to-defender line by leverSpeed x leverage; his blockers move with him.
  // A wrapped tackler moves with the carrier. Each at most his own top speed.
  const bl = ir.block;
  for (let j = 0; j < n; j++) {
    if (blockers[j] === 0) continue;
    let px = (vx[j] as number) * bl.moveShare;
    let py = (vy[j] as number) * bl.moveShare;
    let cap = top[j] as number;
    for (let i = 0; i < n; i++) {
      if (engagedTo[i] !== j) continue;
      const dx = (x[j] as number) - (x[i] as number);
      const dy = (y[j] as number) - (y[i] as number);
      const d = len2(dx, dy);
      const push = bl.leverSpeed * (w.lever[i] as number);
      if (d > 0) {
        px += (dx / d) * push;
        py += (dy / d) * push;
      }
      cap = Math.min(cap, top[i] as number);
    }
    setVelocity(w, j, px, py, cap);
    for (let i = 0; i < n; i++) if (engagedTo[i] === j) setVelocity(w, i, vx[j] as number, vy[j] as number, cap);
  }
  if (wrapped > 0) {
    contact[k0] = 1;
    for (let i = 0; i < n; i++) if (attached[i] === 1) setVelocity(w, i, vx[k0] as number, vy[k0] as number, top[i] as number);
  }

  // 3. Soft separation, velocity level, sorted pairs: bodies do not stack, except two locked in a block or a tackle.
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
      if (engagedTo[i] === j || engagedTo[j] === i || (i === k0 && attached[j] === 1) || (j === k0 && attached[i] === 1)) continue;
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

  // 4. Integrate. Everyone but the carrier stays on the field.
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

  // 5. The ball: handoff, then progress, the goal lines and sidelines.
  if (w.handoffTick === null && w.carrier === w.qb && tick >= w.handoff.tick) {
    const dx = (x[w.qb] as number) - (x[w.rb] as number);
    const dy = (y[w.qb] as number) - (y[w.rb] as number);
    if (dx * dx + dy * dy <= ir.handoff.reachYards * ir.handoff.reachYards) {
      w.carrier = w.rb;
      w.handoffTick = tick;
      w.progress = y[w.rb] as number;
      // A new carrier: whoever was wrapped on the quarterback lets go.
      attached.fill(0);
      w.wrap = 0;
      w.firstWrap = -1;
      w.hardestHit = 0;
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
    blocks(w, valid);
    carrierMoves(w, k);
    tackles(w, valid, k);
  }
  if (!w.over && tick >= ir.clock.maxTicks) {
    // The cap is a safeguard, never a designed ending: the ball is dead at forward progress and the
    // play reads "whistled" (a safety behind his own goal line), never tackled or out of bounds
    // (spec, LiveRun and the review amendments, 2026-12-12).
    w.tickCapped = true;
    emit(w, "tickCap", k, -1, w.progress);
    whistle(w, w.progress < w.ownGoalLineY ? "safety" : "whistled");
  }
  return w;
}

/**
 * Blocks, in blocker index order: a blocker asking to engage his target within engageYards takes
 * him on; every engagement's leverage moves by its drift and one uniform draw; at driveAt the
 * defender is driven back (holeOpened, once per engagement), at -shedAt he sheds (blockBeaten).
 */
function blocks(w: World, valid: readonly Intent[]): void {
  const ir = w.data.insideRun;
  const bl = ir.block;
  const { x, y, engagedTo, blockers, lever } = w;
  const tick = w.tick;
  const k = w.carrier;
  const reach2 = bl.engageYards * bl.engageYards;
  for (let i = 0; i < w.n; i++) {
    if (w.side[i] !== "O" || i === k) continue;
    if ((engagedTo[i] as number) < 0) {
      const it = valid[i] as Intent;
      if (it.action !== "engage" || it.target === null || (w.busyUntil[i] as number) > tick) continue;
      const j = w.index.get(it.target) as number;
      if (w.side[j] !== "X" || w.attached[j] === 1 || (blockers[j] as number) >= bl.maxBlockers) continue;
      const dx = (x[j] as number) - (x[i] as number);
      const dy = (y[j] as number) - (y[i] as number);
      if (dx * dx + dy * dy > reach2) continue;
      engagedTo[i] = j;
      blockers[j] = (blockers[j] as number) + 1;
      lever[i] = 0;
      w.drove[i] = 0;
      w.contact[i] = 1;
      w.contact[j] = 1;
      continue;
    }
    const j = engagedTo[i] as number;
    const edge = (w.blockPow[i] as number) - (w.shedPow[j] as number);
    let drift = bl.driftBase + bl.driftPerEdge * edge;
    if ((blockers[j] as number) >= 2) drift += bl.doubleTeam;
    if ((valid[j] as Intent).action === "shed") drift -= bl.shedAction;
    let l = (lever[i] as number) + drift * w.dt + (2 * w.rng.nextFloat() - 1) * bl.noise;
    if (l > bl.leverCap) l = bl.leverCap;
    lever[i] = l;
    if (w.drove[i] === 0 && l >= bl.driveAt) {
      w.drove[i] = 1;
      emit(w, "holeOpened", k, j, w.progress, i, laneOf(ir, x[j] as number));
    }
    if (l <= -bl.shedAt) {
      engagedTo[i] = -1;
      blockers[j] = (blockers[j] as number) - 1;
      w.busyUntil[i] = tick + bl.beatenStunTicks;
      w.shed[j] = 1;
      emit(w, "blockBeaten", k, j, w.progress, i);
    }
  }
}

/** The carrier's moves: the cut he made this tick, and crossing the line of scrimmage (a bounce outside the B gaps). */
function carrierMoves(w: World, k: number): void {
  if (w.cutFrom >= 0) emit(w, "cut", k, w.cutFrom, w.progress);
  if (!w.crossed && w.ballY >= 0) {
    w.crossed = true;
    const lane = laneOf(w.data.insideRun, w.ballX);
    if (lane === "bounce") emit(w, "bounce", k, -1, w.progress, -1, lane);
  }
}

/**
 * Tackles, in defender index order: a wrapped tackler who fell gripYards behind lets go (a broken
 * tackle); a wrapped one adds his wrap; a free defender within reach who asks to tackle rolls one
 * draw: wrap, miss or broken. At the wrap threshold the carrier is down (tackle, a stuff at or
 * behind the line), and one draw decides a fumble, one more whether the defense recovers it.
 */
function tackles(w: World, valid: readonly Intent[], k: number): void {
  const ir = w.data.insideRun;
  const t = ir.tackle;
  const { x, y, vx, vy, attached } = w;
  const tick = w.tick;
  const carrierId = w.ids[k] as string;
  const r2 = t.radiusYards * t.radiusYards;
  const grip2 = t.gripYards * t.gripYards;
  const cx = x[k] as number;
  const cy = y[k] as number;
  for (let i = 0; i < w.n; i++) {
    if (w.side[i] !== "X") continue;
    const dx = cx - (x[i] as number);
    const dy = cy - (y[i] as number);
    const d2 = dx * dx + dy * dy;
    if (attached[i] === 1) {
      if (d2 > grip2) {
        attached[i] = 0;
        w.busyUntil[i] = tick + t.brokenStunTicks;
        emit(w, "brokenTackle", k, i, w.progress);
        continue;
      }
      w.wrap += Math.max(0, t.wrapBase + t.wrapPerPower * (w.tacklePow[i] as number));
      continue;
    }
    const it = valid[i] as Intent;
    if (it.action !== "tackle" || it.target !== carrierId || d2 > r2 || (w.busyUntil[i] as number) > tick) continue;
    const d = sqrtN(d2);
    // Closing speed: how fast he comes at the carrier along the line between them.
    const closing = d > 0 ? (((vx[i] as number) - (vx[k] as number)) * dx + ((vy[i] as number) - (vy[k] as number)) * dy) / d : 0;
    const engaged = (w.blockers[i] as number) > 0;
    let pw = tableAt(t.wrapChance, (w.tacklePow[i] as number) - (w.breakPow[k] as number) + t.closingWeight * closing);
    if (engaged) pw *= t.engagedShare;
    const u = w.rng.nextFloat();
    w.contact[i] = 1;
    w.contact[k] = 1;
    if (u < pw) {
      attached[i] = 1;
      releaseBlocks(w, i);
      if (w.firstWrap < 0) w.firstWrap = i;
      if (closing > w.hardestHit) w.hardestHit = closing;
      if (w.shed[i] === 1 && closing >= t.bigHit.closingSpeed && alone(w, i, k)) {
        w.wrap += t.bigHit.wrap;
        emit(w, "bigHit", k, i, w.progress);
      }
      w.wrap += Math.max(0, t.wrapBase + t.wrapPerPower * (w.tacklePow[i] as number));
    } else if (u - pw < tableAt(t.missShare, (w.elusion[k] as number) - (w.breakPow[k] as number)) * (1 - pw)) {
      w.busyUntil[i] = tick + t.missStunTicks;
      emit(w, "missedTackle", k, i, w.progress);
    } else {
      w.busyUntil[i] = tick + t.brokenStunTicks;
      vx[k] = (vx[k] as number) * t.brokenSpeedShare;
      vy[k] = (vy[k] as number) * t.brokenSpeedShare;
      w.speed[k] = (w.speed[k] as number) * t.brokenSpeedShare;
      emit(w, "brokenTackle", k, i, w.progress);
    }
  }
  if (w.firstWrap >= 0 && attached[w.firstWrap] === 0) {
    // The first tackler lost his grip: the next one still on him is the tackler; with nobody on him the wrap starts over.
    w.firstWrap = attached.indexOf(1);
    if (w.firstWrap < 0) {
      w.wrap = 0;
      w.hardestHit = 0;
    }
  }
  if (w.wrap < t.wrapThreshold || w.firstWrap < 0) return;
  const by = w.firstWrap;
  emit(w, "tackle", k, by, w.progress);
  if (w.progress <= t.stuffedMaxYards) emit(w, "stuffed", k, by, w.progress);
  const f = ir.fumble;
  if (w.rng.nextFloat() < f.base * tableAt(f.bySecurity, w.security[k] as number) * tableAt(f.byHit, w.hardestHit)) {
    emit(w, "fumble", k, by, w.progress);
    if (w.rng.nextFloat() < f.lostShare) {
      whistle(w, "fumbleLost");
      return;
    }
    if (w.progress < w.ownGoalLineY) {
      emit(w, "safety", k, by, w.progress);
      whistle(w, "safety");
    } else whistle(w, "fumbleRetained");
    return;
  }
  if (w.progress < w.ownGoalLineY) {
    emit(w, "safety", k, by, w.progress);
    whistle(w, "safety");
  } else whistle(w, "tackled");
}

/** No other defender within bigHit.openFieldYards of the carrier. */
function alone(w: World, i: number, k: number): boolean {
  const r = w.data.insideRun.tackle.bigHit.openFieldYards;
  for (let j = 0; j < w.n; j++) {
    if (j === i || w.side[j] !== "X") continue;
    const dx = (w.x[j] as number) - (w.x[k] as number);
    const dy = (w.y[j] as number) - (w.y[k] as number);
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}
