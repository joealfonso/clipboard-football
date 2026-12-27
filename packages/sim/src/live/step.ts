// One tick of the live play: step(world, intents) -> world. Controllers sit outside it; it reads
// only the world, the intents, the data and the world's Rng, so the same world and intents give
// the same next world on every engine (spec, Locked decision 4: + - * /, comparisons, abs, min,
// max, floor, imul only). It moves the world in place and returns it (no copy per tick, for speed).
//
// Order (spec, Tick loop): validate the intents; move (free players by acceleration, top speed and
// turn limit, a carrier's cut by its own turn and speed share; engaged pairs by their leverage;
// tacklers wrapped on the carrier with him), then soft separation; the ball (the handoff from hand to hand, the lane he
// crosses the line in, the goal lines and sidelines); then the contests in a fixed order, each
// drawing from the one Rng: blocks (engage, release, leverage, shed), the carrier's cut, tackles
// (wrap, miss, break, big hit, fumble); then the whistle.

import { clampUnit, len2, noise, sqrtN, tableAt } from "./math";
import { INTENT_ACTIONS, type Intent, type IntentAction, type LiveEvent, type LiveEventType, type LiveLane } from "./types";
import { fieldYards } from "./why";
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

function emit(w: World, type: LiveEventType, carrier: number, other: number, progress: number, blocker = -1, lane: LiveLane | null = null, stopped = false): void {
  const e: LiveEvent = {
    type,
    tick: w.tick,
    carrier: w.ids[carrier] as string,
    other: other < 0 ? null : (w.ids[other] as string),
    blocker: blocker < 0 ? null : (w.ids[blocker] as string),
    lane,
    progress,
    swing: 0,
    ...(stopped ? { stopped } : {}),
  };
  w.events.push(e);
  w.tickEvents.push(e);
}

/** The y where the carrier crossed the sideline this tick, when that was before the goal line; else null. On a tie he scores. */
function outBeforeGoal(w: World, k: number): number | null {
  const nx = Math.abs(w.x[k] as number);
  if (nx <= w.sidelineX) return null;
  const side = (w.x[k] as number) < 0 ? -1 : 1;
  const stepX = side * (w.vx[k] as number) * w.dt;
  const stepY = (w.vy[k] as number) * w.dt;
  const y = (w.y[k] as number) - (stepY * (nx - w.sidelineX)) / stepX;
  return y < w.goalLineY ? y : null;
}

function whistle(w: World, state: NonNullable<World["endState"]>): void {
  w.over = true;
  w.endState = state;
}

/** Speed of player i cut to his top speed; writes vx, vy and speed. */
function setVelocity(w: World, i: number, vx: number, vy: number): void {
  const t = w.top[i] as number;
  const sp = len2(vx, vy);
  if (sp > t) {
    w.vx[i] = (vx * t) / sp;
    w.vy[i] = (vy * t) / sp;
    w.speed[i] = t;
  } else {
    w.vx[i] = vx;
    w.vy[i] = vy;
    w.speed[i] = sp;
  }
}

/** Ends defender j's block: his blockers are free (stunned until `stun` if he shed them). */
function release(w: World, j: number, stun: number): void {
  for (const b of [w.blockA[j] as number, w.blockB[j] as number]) {
    if (b < 0) continue;
    w.engagedTo[b] = -1;
    if (stun > w.tick) w.stunUntil[b] = stun;
  }
  w.blockA[j] = -1;
  w.blockB[j] = -1;
}

/** Takes blocker b off defender j's block (he stopped asking, or drifted off). */
function dropBlocker(w: World, j: number, b: number): void {
  w.engagedTo[b] = -1;
  if (w.blockA[j] === b) {
    w.blockA[j] = w.blockB[j] as number;
    w.blockB[j] = -1;
  } else if (w.blockB[j] === b) w.blockB[j] = -1;
}

function detach(w: World, i: number): void {
  w.attached[i] = 0;
  w.wrapTotal -= w.wrapBy[i] as number;
  w.wrapBy[i] = 0;
  if (w.firstTackler === i) {
    w.firstTackler = -1;
    for (let j = 0; j < w.n; j++) if (w.attached[j] === 1) {
      w.firstTackler = j;
      break;
    }
  }
}

/**
 * Beats defender i for `ticks`: he cannot tackle, keeps `share` of his speed, and gets his feet back
 * over the same ticks (recovery), so he falls behind the runner instead of gliding along beside him.
 */
function stun(w: World, i: number, ticks: number, share: number): void {
  w.stunUntil[i] = w.tick + ticks;
  w.beatenAt[i] = w.tick;
  w.beatenShare[i] = share;
  w.vx[i] = (w.vx[i] as number) * share;
  w.vy[i] = (w.vy[i] as number) * share;
  w.speed[i] = (w.speed[i] as number) * share;
  w.contact[i] = 1;
}

/** The share of his top speed a beaten defender can reach: from the share he kept, evenly back to all of it when he may tackle again. */
function recovery(w: World, i: number): number {
  const until = w.stunUntil[i] as number;
  if (w.side[i] !== "X" || w.tick >= until) return 1;
  const kept = w.beatenShare[i] as number;
  const at = w.beatenAt[i] as number;
  return kept + ((1 - kept) * (w.tick - at)) / (until - at);
}

/** Advances the world one tick with one intent per player (index order). Does nothing once the whistle has blown. */
export function step(w: World, intents: readonly (Intent | undefined)[]): World {
  if (w.over) return w;
  const ir = w.data.insideRun;
  const n = w.n;
  const { x, y, vx, vy, hx, hy, speed, top, contact, engagedTo, blockA, blockB, attached } = w;
  const dt = w.dt;
  w.tick += 1;
  w.tickEvents = [];
  contact.fill(0);
  const nowMs = w.tick * w.tickMs;
  const valid: Intent[] = new Array<Intent>(n);
  for (let i = 0; i < n; i++) valid[i] = validateIntent(w, i, intents[i]);
  w.intents = valid;
  const k0 = w.carrier;
  const wasVx = vx[k0] as number;
  const wasVy = vy[k0] as number;
  let tacklers = 0;
  let slowest = Infinity;
  for (let i = 0; i < n; i++) if (attached[i] === 1) {
    tacklers++;
    slowest = Math.min(slowest, top[i] as number);
  }

  // 1. Move free players: turn limit, then acceleration toward the wanted speed (never above top).
  const freeSpeed = ir.body.turnFreeSpeed;
  for (let i = 0; i < n; i++) {
    if ((engagedTo[i] as number) >= 0 || (blockA[i] as number) >= 0 || attached[i] === 1) continue;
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
    // A carrier's cut: his own turn limit, and he keeps only his cut share of his speed.
    const cutting = i === k0 && it.action === "cut" && w.tick >= (w.cutUntil[i] as number) && effort > 0;
    const c = cutting ? ir.cut.turnPerTick.cos : ir.body.turnPerTick.cos;
    const s = cutting ? ir.cut.turnPerTick.sin : ir.body.turnPerTick.sin;
    let share = 1;
    // A beaten man off his feet: what a bump gave him last tick does not carry him along.
    const feet = recovery(w, i);
    sp = Math.min(sp, feet * (top[i] as number));
    if (cutting) {
      sp *= w.cutKeep[i] as number;
      w.ranFrom = w.tick;
    }
    if (effort > 0) {
      const dx = m.x / effort;
      const dy = m.y / effort;
      const ox = hx[i] as number;
      const oy = hy[i] as number;
      const dot = ox * dx + oy * dy;
      share = cutting ? 1 : tableAt(ir.body.turnSpeedShare, dot);
      if (dot >= c) {
        hx[i] = dx;
        hy[i] = dy;
      } else if (sp >= freeSpeed) {
        // At speed, turn by the limit toward the wanted side. An exact reversal has none: he comes around
        // through downfield, or, straight up or down the field, through the called side.
        const cross = ox * dy - oy * dx;
        const sgn = cross !== 0 ? (cross > 0 ? 1 : -1) : ox !== 0 ? (ox > 0 ? 1 : -1) : oy > 0 ? -w.hand : w.hand;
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
    // Carrying the ball he runs at carrier.speedShare of his top speed.
    const want = effort * (top[i] as number) * share * (i === k0 ? ir.carrier.speedShare : feet);
    if (want > sp) sp = Math.min(want, sp + (w.accelStep[i] as number));
    else sp = Math.max(want, sp - (w.decelStep[i] as number));
    // Tacklers wrapped on him drag him down, and he goes no faster than the slowest of them.
    if (i === k0 && tacklers > 0) {
      sp = Math.max(0, Math.min(sp, (speed[i] as number) - ir.tackle.dragPerTackler * tacklers, slowest));
      contact[i] = 1;
    }
    speed[i] = sp;
    vx[i] = (hx[i] as number) * sp;
    vy[i] = (hy[i] as number) * sp;
  }

  // 1b. Engaged pairs move along the block's axis by leverage; the defender slides along it.
  const bk = ir.block;
  for (let j = 0; j < n; j++) {
    const a = blockA[j] as number;
    if (a < 0) continue;
    const ax = w.axisX[j] as number;
    const ay = w.axisY[j] as number;
    const push = tableAt(bk.pushByLeverage, w.lev[j] as number);
    const m = (valid[j] as Intent).move;
    const slide = (m.x * -ay + m.y * ax) * (top[j] as number) * bk.slideShare;
    setVelocity(w, j, ax * push - ay * slide, ay * push + ax * slide);
    hx[j] = -ax;
    hy[j] = -ay;
    contact[j] = 1;
    const pjx = (x[j] as number) + (vx[j] as number) * dt;
    const pjy = (y[j] as number) + (vy[j] as number) * dt;
    // Two men on one defender stand shoulder to shoulder across the axis, each on the side he is on
    // already: held on one spot they would be stacked, and still are when the second one climbs.
    const mate = blockB[j] as number;
    const apartBy = mate < 0 ? 0 : ((x[a] as number) - (x[mate] as number)) * ay - ((y[a] as number) - (y[mate] as number)) * ax;
    const across = mate < 0 ? 0 : (apartBy !== 0 ? apartBy : w.hand) > 0 ? ir.body.radiusYards : -ir.body.radiusYards;
    for (const b of [a, mate]) {
      if (b < 0) continue;
      // He holds contact distance behind the defender along the axis.
      const off = b === a ? across : -across;
      const tx = pjx - ax * bk.contactYards + ay * off;
      const ty = pjy - ay * bk.contactYards - ax * off;
      setVelocity(w, b, (tx - (x[b] as number)) * (bk.holdShare / dt), (ty - (y[b] as number)) * (bk.holdShare / dt));
      hx[b] = ax;
      hy[b] = ay;
      contact[b] = 1;
    }
  }

  // 1c. Tacklers wrapped on the carrier go with him.
  for (let i = 0; i < n; i++) {
    if (attached[i] !== 1) continue;
    setVelocity(w, i, vx[k0] as number, vy[k0] as number);
    contact[i] = 1;
  }

  // 2. Soft separation, velocity level, sorted pairs: bodies do not stack. A block's bodies
  // are held at arm's length (contactYards), so they are kept apart too; only a tackle's bodies are
  // in contact on purpose and are left together.
  const minD = 2 * ir.body.radiusYards;
  const minD2 = minD * minD;
  // Two bodies this deep in each other keep the solver going: a later pass settles the ones an earlier pass pushed into a third.
  const tight2 = ir.body.tightShare * ir.body.radiusYards * ir.body.radiusYards;
  const shareSep = (ir.body.separationShare * 0.5) / dt;
  const meshing = w.handoffTick === null || w.exchanging;
  for (let pass = 0, touching = true, tight = true; touching && (pass < ir.body.separationPasses || (tight && pass < ir.body.tightPasses)); pass++) {
    touching = false;
    tight = false;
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
        // The quarterback and the back come as close as the mesh spots are. The runner squeezes past his
        // own men, a defender held in a block and a beaten one: they are in his way, not in his hole.
        // In the pile on him they are in contact on purpose, no closer than that.
        let apart = minD;
        if (meshing && (i === w.qb || i === w.rb) && (j === w.qb || j === w.rb)) apart = w.meshYards;
        else if ((attached[i] === 1 || i === k0) && (attached[j] === 1 || j === k0)) apart = ir.body.squeezeYards;
        else if (i === k0 ? squeezed(w, j) : j === k0 && squeezed(w, i)) apart = ir.body.squeezeYards;
        if (d2 >= apart * apart) continue;
        if (d2 < tight2) tight = true;
        const d = sqrtN(d2);
        const nx = d > 0 ? dx / d : w.hand;
        const ny = d > 0 ? dy / d : 0;
        const push = (apart - d) * shareSep;
        // Two bodies share the push. The runner gives up his speed into a body, not his ground: past
        // that the other man takes it, so a crowd stops or turns him and never throws him about.
        let pi = push;
        let pj = push;
        const stacked = d2 < tight2 && pass >= ir.body.separationPasses;
        if (stacked) {
          // Still nearly on one spot: he gives ground too.
        } else if (i === k0) {
          pi = Math.min(push, Math.max(0, -((vx[i] as number) * nx + (vy[i] as number) * ny)));
          pj = 2 * push - pi;
        } else if (j === k0) {
          pj = Math.min(push, Math.max(0, (vx[j] as number) * nx + (vy[j] as number) * ny));
          pi = 2 * push - pj;
        }
        // Too slow to run past them, he puts his shoulder into his own men and beaten ones: they give all
        // of it, so they never pin him. A defender held in a block stands his ground against him, but a
        // teammate who is blocking takes the shove into his man: the runner pushes the pile.
        const met = i === k0 ? j : j === k0 ? i : -1;
        if (met >= 0 && !meshing && !stacked && (speed[k0] as number) < freeSpeed && shouldered(w, met)) {
          pi = i === k0 ? 0 : 2 * push;
          pj = i === k0 ? 2 * push : 0;
        } else if (i === k0 && brushed(w, i, j, dx, dy, apart)) pj = 0;
        else if (j === k0 && brushed(w, j, i, -dx, -dy, apart)) pi = 0;
        vx[i] = (vx[i] as number) + nx * pi;
        vy[i] = (vy[i] as number) + ny * pi;
        vx[j] = (vx[j] as number) - nx * pj;
        vy[j] = (vy[j] as number) - ny * pj;
        contact[i] = 1;
        contact[j] = 1;
        touching = true;
      }
    }
    // Each pass ends at no more than top speed, so a man bumped at full speed gives up ground to the next pass.
    // Nor is anyone but the runner pushed off the field: against its edge he stands, and the other man gives.
    for (let i = 0; i < n; i++) {
      if (contact[i] === 0) continue;
      if (i !== k0) {
        vx[i] = Math.max((-w.sidelineX - (x[i] as number)) / dt, Math.min((w.sidelineX - (x[i] as number)) / dt, vx[i] as number));
        vy[i] = Math.max((w.ownEndLineY - (y[i] as number)) / dt, Math.min((w.endLineY - (y[i] as number)) / dt, vy[i] as number));
      }
      const sp = len2(vx[i] as number, vy[i] as number);
      const t = top[i] as number;
      if (sp > t) {
        vx[i] = ((vx[i] as number) * t) / sp;
        vy[i] = ((vy[i] as number) * t) / sp;
        speed[i] = t;
      } else speed[i] = sp;
    }
    // Nobody reverses in one tick: a runner turned right back by a body plants his feet first.
    if (contact[k0] === 1 && (vx[k0] as number) * wasVx + (vy[k0] as number) * wasVy < 0) {
      vx[k0] = 0;
      vy[k0] = 0;
      speed[k0] = 0;
    }
    noTurningBack(w, k0);
  }

  standApart(w);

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

  // 4. The ball: handoff, then progress, the line, the goal lines and sidelines.
  // A quarterback already wrapped up cannot hand off.
  if (w.handoffTick === null && w.carrier === w.qb && w.tick >= w.handoff.tick && w.firstTackler < 0) {
    const dx = (x[w.qb] as number) - (x[w.rb] as number);
    const dy = (y[w.qb] as number) - (y[w.rb] as number);
    if (dx * dx + dy * dy <= ir.handoff.reachYards * ir.handoff.reachYards) {
      w.carrier = w.rb;
      w.handoffTick = w.tick;
      w.exchanging = true;
      w.progress = Math.min(w.ballY, y[w.rb] as number);
      emit(w, "handoff", w.rb, w.qb, w.progress);
    }
  }
  const k = w.carrier;
  if (k !== k0) w.ranFrom = w.tick;
  if ((speed[k] as number) >= (w.accelStep[k] as number)) {
    w.ranX[w.tick] = vx[k] as number;
    w.ranY[w.tick] = vy[k] as number;
  }
  const kx = x[k] as number;
  const ky = y[k] as number;
  if (w.exchanging) exchange(w, k);
  else {
    w.ballX = kx;
    w.ballY = ky;
  }
  // One tick can carry him over the goal line and the sideline: the line he crossed first decides.
  const outY = ky >= w.goalLineY ? outBeforeGoal(w, k) : null;
  // Between the two men the ball counts only as far as the back has come.
  w.progress = Math.max(w.progress, outY ?? Math.min(w.ballY, ky));
  if (!w.crossed && ky >= 0) crossLine(w, k);
  if (w.progress >= w.goalLineY) {
    w.progress = w.goalLineY;
    emit(w, "touchdown", k, -1, w.progress);
    whistle(w, "touchdown");
  } else if (ky < w.ownEndLineY) {
    emit(w, "safety", k, -1, w.progress);
    whistle(w, "safety");
  } else if (kx > half || kx < -half) {
    if (w.progress < w.ownGoalLineY) {
      emit(w, "safety", k, -1, w.progress);
      whistle(w, "safety");
    } else {
      emit(w, "outOfBounds", k, -1, w.progress);
      whistle(w, "outOfBounds");
    }
  } else {
    blocks(w, valid, k);
    beaten(w, k);
    cut(w, valid, k);
    tackles(w, valid, k);
  }
  w.progressAt[w.tick] = w.progress;
  if ((speed[k] as number) > ir.clock.stoppedSpeed) w.lastFast = w.tick;
  if (!w.over && progressStopped(w)) {
    // Designed (Joseph, 2026-12-26), looser than Rule 7-2-1 (b): nobody has to be holding him. The ball
    // is dead at forward progress; behind his own goal line that is a safety, as for any other whistle.
    if (w.progress < w.ownGoalLineY) {
      emit(w, "safety", k, -1, w.progress);
      whistle(w, "safety");
    } else {
      emit(w, "tickCap", k, -1, w.progress, -1, null, true);
      whistle(w, "whistled");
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

/**
 * The runner has the ball from the handoff, and in the last stoppedTicks his forward progress grew by
 * no more than stoppedYards while he never moved faster than stoppedSpeed. A back running sideways or
 * back is still running, and one who plants to cut was running a moment ago. Never before the handoff, nor on a quarterback who kept it.
 */
function progressStopped(w: World): boolean {
  const c = w.data.insideRun.clock;
  const from = w.tick - c.stoppedTicks;
  return w.handoffTick !== null && from >= w.handoffTick && from >= w.lastFast && w.progress - (w.progressAt[from] as number) <= c.stoppedYards;
}

/**
 * A runner does not turn back on a way he ran within the time he takes to brake from top speed, by his
 * own steps or a bump: what would carry him back is taken off, and he goes across it or stands. Only a
 * cut turns him sooner. Between two such ways with no room left, he plants.
 */
function noTurningBack(w: World, k: number): void {
  const { vx, vy, ranX, ranY } = w;
  const from = Math.max(w.ranFrom, w.tick - Math.floor((w.top[k] as number) / (w.decelStep[k] as number) + 0.5));
  for (const plant of [false, true]) {
    for (let t = w.tick - 1; t >= from; t--) {
      const rx = ranX[t] as number;
      const ry = ranY[t] as number;
      const back = (vx[k] as number) * rx + (vy[k] as number) * ry;
      if (back >= 0) continue;
      // A hair past square, so rounding never leaves him going back.
      const off = plant ? 0 : back / (rx * rx + ry * ry) - 1e-6;
      vx[k] = plant ? 0 : (vx[k] as number) - off * rx;
      vy[k] = plant ? 0 : (vy[k] as number) - off * ry;
      w.speed[k] = len2(vx[k] as number, vy[k] as number);
    }
  }
}

/**
 * Two men the solver could not keep a body radius apart this tick (both at top speed, or one held
 * against others) stop where they are instead. A man who stops can be in the next one's way, so it
 * runs until nobody is: everyone stopped is last tick's spots, so it always ends.
 */
function standApart(w: World): void {
  const { x, y, vx, vy, speed, contact, n, dt } = w;
  const r = w.data.insideRun.body.radiusYards;
  // The field's edge stops a man too, so it counts first.
  for (let i = 0; i < n; i++) {
    if (i === w.carrier) continue;
    const ex = Math.max((-w.sidelineX - (x[i] as number)) / dt, Math.min((w.sidelineX - (x[i] as number)) / dt, vx[i] as number));
    const ey = Math.max((w.ownEndLineY - (y[i] as number)) / dt, Math.min((w.endLineY - (y[i] as number)) / dt, vy[i] as number));
    if (ex === vx[i] && ey === vy[i]) continue;
    vx[i] = ex;
    vy[i] = ey;
    speed[i] = len2(ex, ey);
    contact[i] = 1;
  }
  for (let stopped = true; stopped; ) {
    stopped = false;
    for (let i = 0; i < n; i++) {
      const px = (x[i] as number) + (vx[i] as number) * dt;
      const py = (y[i] as number) + (vy[i] as number) * dt;
      for (let j = i + 1; j < n; j++) {
        const dx = px - ((x[j] as number) + (vx[j] as number) * dt);
        if (dx >= r || dx <= -r) continue;
        const dy = py - ((y[j] as number) + (vy[j] as number) * dt);
        if (dx * dx + dy * dy >= r * r) continue;
        for (const k of [i, j]) {
          if (vx[k] === 0 && vy[k] === 0) continue;
          vx[k] = 0;
          vy[k] = 0;
          speed[k] = 0;
          contact[k] = 1;
          stopped = true;
        }
        if (stopped) break;
      }
      if (stopped) break;
    }
  }
}

/** The runner can squeeze past player i: a teammate, a defender held in a block, or a beaten one. */
function squeezed(w: World, i: number): boolean {
  return w.side[i] === "O" || (w.blockA[i] as number) >= 0 || (w.stunUntil[i] as number) > w.tick;
}

/** A runner stopped against player i can shove him aside: a teammate, blocking or not, or a beaten defender nobody blocks. */
function shouldered(w: World, i: number): boolean {
  return w.side[i] === "O" || ((w.blockA[i] as number) < 0 && (w.stunUntil[i] as number) > w.tick);
}

/**
 * A beaten defender in the runner's path is brushed aside, not carried along: he moves across the
 * runner's way, to the side he is on, until the two are `apart`. (dx, dy) is from him to the runner.
 * False when he is not beaten, or the runner is too slow to run past him: then the two share the push.
 */
function brushed(w: World, k: number, j: number, dx: number, dy: number, apart: number): boolean {
  if (w.side[j] !== "X" || w.tick >= (w.stunUntil[j] as number) || (w.blockA[j] as number) >= 0) return false;
  const kvx = w.vx[k] as number;
  const kvy = w.vy[k] as number;
  const sp = len2(kvx, kvy);
  if (sp < w.data.insideRun.body.turnFreeSpeed) return false;
  // Along and across the runner's way, from him to the beaten man.
  const along = -(dx * kvx + dy * kvy) / sp;
  if (along <= 0) return false;
  const across = (dx * kvy - dy * kvx) / sp;
  const side = across > 0 ? -1 : across < 0 ? 1 : w.hand;
  const give = (sqrtN(Math.max(0, apart * apart - along * along)) - Math.abs(across)) / w.dt;
  if (give <= 0) return false;
  w.vx[j] = (w.vx[j] as number) + (side * kvy * give) / sp;
  w.vy[j] = (w.vy[j] as number) - (side * kvx * give) / sp;
  return true;
}

/** The handoff from hand to hand: the ball goes to the back no faster than he could carry it, until he has it. */
function exchange(w: World, k: number): void {
  const dx = (w.x[k] as number) - w.ballX;
  const dy = (w.y[k] as number) - w.ballY;
  const d = len2(dx, dy);
  const reach = (w.top[k] as number) * w.data.insideRun.carrier.speedShare * w.dt;
  if (d <= reach) {
    w.ballX = w.x[k] as number;
    w.ballY = w.y[k] as number;
    w.exchanging = false;
    return;
  }
  w.ballX += (dx / d) * reach;
  w.ballY += (dy / d) * reach;
}

/** The carrier crosses the line: the lane he crossed in; a hole if no free defender is near in front, a bounce outside the box. */
function crossLine(w: World, k: number): void {
  const L = w.data.insideRun.lanes;
  w.crossed = true;
  const cx = w.x[k] as number;
  const cy = w.y[k] as number;
  if (Math.abs(cx) >= L.bounceX) {
    emit(w, "bounce", k, -1, w.progress, -1, "bounce");
    return;
  }
  let lane: LiveLane = "aLeft";
  let best = Infinity;
  for (const l of L.inside) {
    const d = Math.abs(l.x - cx);
    if (d < best || (d === best && l.x * w.hand > 0)) {
      best = d;
      lane = l.id;
    }
  }
  const r2 = L.holeYards * L.holeYards;
  let held = -1;
  let heldD2 = Infinity;
  for (let i = 0; i < w.n; i++) {
    if (w.side[i] !== "X") continue;
    const dx = (w.x[i] as number) - cx;
    const dy = (w.y[i] as number) - cy;
    const d2 = dx * dx + dy * dy;
    if ((w.blockA[i] as number) >= 0) {
      if (d2 < heldD2) {
        held = i;
        heldD2 = d2;
      }
      continue;
    }
    if (dy >= -w.data.insideRun.body.radiusYards && d2 <= r2 && w.tick >= (w.stunUntil[i] as number)) return;
  }
  const near = held >= 0 && heldD2 <= L.heldHoleShare * r2;
  emit(w, "holeOpened", k, near ? held : -1, w.progress, near ? (w.blockA[held] as number) : -1, lane);
}

/** Blocks: release, engage, then each engaged defender's leverage contest (index order), with the shed. */
function blocks(w: World, valid: readonly Intent[], k: number): void {
  const bk = w.data.insideRun.block;
  const n = w.n;
  const past = w.handoffTick !== null || k !== w.qb;
  // Release: a blocker who stops asking, or drifts off; the whole block once the carrier is past.
  for (let j = 0; j < n; j++) {
    if ((w.blockA[j] as number) < 0) continue;
    if (past && (w.y[k] as number) > (w.y[j] as number) + bk.releaseYards) {
      release(w, j, 0);
      continue;
    }
    for (const b of [w.blockB[j] as number, w.blockA[j] as number]) {
      if (b < 0) continue;
      const it = valid[b] as Intent;
      const dx = (w.x[b] as number) - (w.x[j] as number);
      const dy = (w.y[b] as number) - (w.y[j] as number);
      if (it.action !== "engage" || it.target !== w.ids[j] || dx * dx + dy * dy > bk.dropYards * bk.dropYards) dropBlocker(w, j, b);
    }
  }
  // Engage: a blocker who asks, in range, on a defender with room for him.
  const e2 = bk.engageYards * bk.engageYards;
  for (let i = 0; i < n; i++) {
    if (w.side[i] !== "O" || i === k || (w.engagedTo[i] as number) >= 0 || w.tick < (w.stunUntil[i] as number)) continue;
    const it = valid[i] as Intent;
    if (it.action !== "engage" || it.target === null) continue;
    const j = w.index.get(it.target) as number;
    if (w.side[j] !== "X" || w.attached[j] === 1 || (w.blockB[j] as number) >= 0 || (bk.maxBlockers < 2 && (w.blockA[j] as number) >= 0)) continue;
    const dx = (w.x[j] as number) - (w.x[i] as number);
    const dy = (w.y[j] as number) - (w.y[i] as number);
    if (dx * dx + dy * dy > e2) continue;
    w.engagedTo[i] = j;
    w.shedFrom[j] = -1;
    if ((w.blockA[j] as number) < 0) {
      w.blockA[j] = i;
      // The get-off: who wins the first step starts the block ahead (a contest draw at contact).
      w.lev[j] = noise(w.rng, bk.noiseDraws) * bk.startNoise;
      // The block washes him downfield and away from the called hole (toward his side of it; a
      // defender on the hole goes away from his blocker's side).
      let side = (w.x[j] as number) - w.holeX;
      if (side > -bk.washCenterYards && side < bk.washCenterYards) side = dx;
      const ax = side > 0 ? bk.washLateral : side < 0 ? -bk.washLateral : 0;
      const l = len2(ax, 1);
      w.axisX[j] = ax / l;
      w.axisY[j] = 1 / l;
    } else w.blockB[j] = i;
    w.contact[i] = 1;
    w.contact[j] = 1;
  }
  // Leverage: drift from the rating edge plus noise; driven back at one threshold, shed at the
  // other (only by a defender who asks to shed).
  for (let j = 0; j < n; j++) {
    const a = w.blockA[j] as number;
    if (a < 0) continue;
    const b = w.blockB[j] as number;
    const B = (w.blockPow[a] as number) + (b >= 0 ? bk.doubleBonus + bk.doubleShare * (w.blockPow[b] as number) : 0);
    const shedding = (valid[j] as Intent).action === "shed";
    const D = (w.shedPow[j] as number) - (shedding ? 0 : bk.passivePenalty);
    let lev = (w.lev[j] as number) + bk.driftPerTick * (B - D) + bk.biasPerTick + noise(w.rng, bk.noiseDraws) * bk.noisePerTick;
    // He sheds only on a tick he asks to; otherwise he is held at the edge.
    if (lev <= -bk.shedAt && !shedding) lev = -bk.shedAt;
    else if (lev <= -bk.shedAt) {
      w.shed[j] = 1;
      w.shedFrom[j] = a;
      release(w, j, w.tick + bk.stunTicks);
      lev = 0;
    }
    w.lev[j] = Math.min(lev, bk.driveMax);
  }
}

/**
 * A block is beaten when the man gets off it in time to matter: he is free and in the runner's way
 * (inside avoidYards and not avoidBehindYards behind him, the free defenders the runner himself
 * steers by). The event waits for that tick. A defender the runner is already past, or who is blocked
 * again first, beat nobody: the block did its job, and nothing is said.
 */
function beaten(w: World, k: number): void {
  const c = w.data.insideRun.carrier;
  for (let j = 0; j < w.n; j++) {
    const b = w.shedFrom[j] as number;
    if (b < 0) continue;
    const dx = (w.x[k] as number) - (w.x[j] as number);
    const dy = (w.y[k] as number) - (w.y[j] as number);
    const past = dy > c.avoidBehindYards;
    if (!past && dx * dx + dy * dy >= c.avoidYards * c.avoidYards) continue;
    w.shedFrom[j] = -1;
    if (!past) emit(w, "blockBeaten", k, j, w.progress, b);
  }
}

/** The carrier's cut: one contest against the defender he cut on. */
function cut(w: World, valid: readonly Intent[], k: number): void {
  const it = valid[k] as Intent;
  if (it.action !== "cut" || w.tick < (w.cutUntil[k] as number) || len2(it.move.x, it.move.y) === 0) return;
  const ck = w.data.insideRun.cut;
  w.cutUntil[k] = w.tick + ck.cooldownTicks;
  if (it.target === null) return;
  const j = w.index.get(it.target) as number;
  if (w.side[j] !== "X" || (w.blockA[j] as number) >= 0 || w.attached[j] === 1 || w.tick < (w.stunUntil[j] as number)) return;
  const dx = (w.x[j] as number) - (w.x[k] as number);
  const dy = (w.y[j] as number) - (w.y[k] as number);
  if (dx * dx + dy * dy > ck.rangeYards * ck.rangeYards) return;
  if (w.rng.nextFloat() < tableAt(ck.winByEdge, (w.cutPow[k] as number) - (w.cutDefPow[j] as number))) {
    stun(w, j, ck.stunTicks, ck.stunSpeedShare);
    emit(w, "cut", k, j, w.progress);
  }
}

/**
 * Tackles: each defender in reach who asks rolls a contest (index order); the wrap total puts the
 * carrier down. A free one wraps, misses or is run through; one held in a block gets only an arm
 * tackle (offBlockWrapByScore), which ends his block if he wraps, and none while driven back
 * (leverage at block.driveAt or more) unless the runner is right up against him.
 */
function tackles(w: World, valid: readonly Intent[], k: number): void {
  const ir = w.data.insideRun;
  const tk = ir.tackle;
  const n = w.n;
  const carrierId = w.ids[k];
  const r2 = tk.radiusYards * tk.radiusYards;
  // Up against him: about as close as he squeezes past a body.
  const lap2 = tk.lapShare * ir.body.squeezeYards * ir.body.squeezeYards;
  const kx = w.x[k] as number;
  const ky = w.y[k] as number;
  const ksp = w.speed[k] as number;
  const khx = ksp > 0 ? (w.vx[k] as number) / ksp : (w.hx[k] as number);
  const khy = ksp > 0 ? (w.vy[k] as number) / ksp : (w.hy[k] as number);
  for (let i = 0; i < n; i++) {
    if (w.side[i] !== "X") continue;
    const it = valid[i] as Intent;
    // A wrapped tackler who stops asking to tackle the carrier lets go (no event, no stun).
    if (it.action !== "tackle" || it.target !== carrierId) {
      if (w.attached[i] === 1) detach(w, i);
      continue;
    }
    if (w.tick < (w.stunUntil[i] as number)) continue;
    const held = (w.blockA[i] as number) >= 0;
    const dx = kx - (w.x[i] as number);
    const dy = ky - (w.y[i] as number);
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) {
      // Pushed out of reach, a wrapped tackler loses his grip: he cannot drag a man he does not touch.
      if (w.attached[i] === 1) detach(w, i);
      continue;
    }
    // Driven back (leverage at driveAt or more), he is out of the play: no arm tackle, unless the runner
    // is right up against him.
    if (held && (w.lev[i] as number) >= ir.block.driveAt && d2 > lap2) continue;
    const d = sqrtN(d2);
    const ux = d > 0 ? dx / d : -khx;
    const uy = d > 0 ? dy / d : -khy;
    // Score: his tackling and the angle (head on is best) against the carrier's.
    const score = (w.tacklePow[i] as number) + tableAt(tk.angleEdge, khx * ux + khy * uy) - (w.carryPow[k] as number);
    w.contact[i] = 1;
    w.contact[k] = 1;
    const u = w.rng.nextFloat();
    if (held) {
      // An arm tackle off a block: only a wrap counts (he comes off the block); else the block held.
      if (u >= tableAt(tk.offBlockWrapByScore, score)) continue;
      release(w, i, 0);
      w.attached[i] = 1;
      if (w.firstTackler < 0) w.firstTackler = i;
      const add = tk.wrapHit * (w.wrapStr[i] as number);
      w.wrapBy[i] = add;
      w.wrapTotal += add;
      if (fumbleAt(w, k, i, 0)) return;
      continue;
    }
    if (w.attached[i] === 1) {
      if (u < tableAt(tk.holdBreakByScore, score)) {
        detach(w, i);
        stun(w, i, tk.brokenStunTicks, tk.missSpeedShare);
        emit(w, "brokenTackle", k, i, w.progress);
      } else {
        const add = tk.wrapHold * (w.wrapStr[i] as number);
        w.wrapBy[i] = (w.wrapBy[i] as number) + add;
        w.wrapTotal += add;
      }
      continue;
    }
    // First contact.
    const closing = ((w.vx[i] as number) - (w.vx[k] as number)) * ux + ((w.vy[i] as number) - (w.vy[k] as number)) * uy;
    const big = w.shed[i] === 1 && closing >= ir.bigHit.closingSpeed && alone(w, k, i);
    const pWrap = tableAt(tk.wrapByScore, score);
    if (big || u < pWrap) {
      w.attached[i] = 1;
      if (w.firstTackler < 0) w.firstTackler = i;
      const add = tk.wrapHit * (w.wrapStr[i] as number) + (big ? ir.bigHit.wrapBonus : 0);
      w.wrapBy[i] = add;
      w.wrapTotal += add;
      if (big) emit(w, "bigHit", k, i, w.progress);
      if (fumbleAt(w, k, i, closing)) return;
    } else if (u < pWrap + tableAt(tk.breakByScore, score)) {
      stun(w, i, tk.brokenStunTicks, tk.missSpeedShare);
      emit(w, "brokenTackle", k, i, w.progress);
    } else {
      stun(w, i, tk.missStunTicks, tk.missSpeedShare);
      emit(w, "missedTackle", k, i, w.progress);
    }
  }
  if (w.wrapTotal >= tk.downAt && w.firstTackler >= 0) {
    const t = w.firstTackler;
    // He falls forward: the ball comes down ahead of him by fallByCarry (his carry power's edge).
    // The ball is there in the record, so forward progress stays the furthest point the ball
    // reached; a fall across the goal line breaks the plane.
    const fall = (w.y[k] as number) + tableAt(tk.fallByCarry, w.carryPow[k] as number);
    if (!w.exchanging && fall > w.progress) {
      w.progress = fall;
      w.ballY = fall;
    }
    if (w.progress >= w.goalLineY) {
      w.progress = w.goalLineY;
      emit(w, "touchdown", k, -1, w.progress);
      whistle(w, "touchdown");
      return;
    }
    emit(w, "tackle", k, t, w.progress);
    if (w.progress < w.ownGoalLineY) {
      emit(w, "safety", k, t, w.progress);
      whistle(w, "safety");
      return;
    }
    if (fieldYards(w.progress, w.input.yardLine100) <= 0) emit(w, "stuffed", k, t, w.progress);
    whistle(w, "tackled");
  }
}

/**
 * A fumble, at tackle contact only (a new tackler's wrap): the chance from the carrier's
 * ballSecurity and the hit's closing speed; lost or kept by the lost share. No loose ball: the play
 * ends at the spot (kept behind his own goal line, it is a safety). True when he fumbled.
 */
function fumbleAt(w: World, k: number, tackler: number, closing: number): boolean {
  const f = w.data.insideRun.fumble;
  if (w.rng.nextFloat() >= f.perHit * (w.ballSec[k] as number) * tableAt(f.byForce, closing)) return false;
  emit(w, "fumble", k, tackler, w.progress);
  const lost = w.rng.nextFloat() < f.lostShare;
  if (!lost && w.progress < w.ownGoalLineY) {
    emit(w, "safety", k, tackler, w.progress);
    whistle(w, "safety");
  } else whistle(w, lost ? "fumbleLost" : "fumbleRetained");
  return true;
}

/**
 * The carrier is alone with the tackler: no other defender within aloneYards of him, and no
 * teammate who could help (one engaged in a block or just shed is out of it).
 */
function alone(w: World, k: number, tackler: number): boolean {
  const r = w.data.insideRun.bigHit.aloneYards;
  const kx = w.x[k] as number;
  const ky = w.y[k] as number;
  for (let i = 0; i < w.n; i++) {
    if (i === k || i === tackler) continue;
    if (w.side[i] === "O" && ((w.engagedTo[i] as number) >= 0 || w.tick < (w.stunUntil[i] as number))) continue;
    const dx = (w.x[i] as number) - kx;
    const dy = (w.y[i] as number) - ky;
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}
