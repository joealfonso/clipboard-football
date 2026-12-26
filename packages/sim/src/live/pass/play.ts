// runLiveDeepPass: one deep pass, tick by tick (a prototype beside the inside run; nothing in the
// game calls it). Each tick every player's controller gets a PassView, the inside run's step() moves
// the 22 and resolves blocks, cuts and tackles, and then this file moves the ball: the snap, the
// throw, the flight, the contest where it comes down, the return of an interception, the bounce of
// an incompletion. Every draw comes from the one Rng, so the same seed and input give the same play.

import type { Rng } from "../../rng";
import { len2, noise, tableAt } from "../math";
import { step } from "../step";
import type { Intent, LiveData, LiveInput, LiveRecordPlayer, PlayerId, SeenPlayer } from "../types";
import { fieldYards, wholeYards } from "../why";
import { createPassAi } from "./ai";
import { flightTicks, flightTo, type Flight } from "./ball";
import { nextPoint } from "./routes";
import { passLiveData, setUpPass } from "./setup";
import { LIVE_PASS_RECORD_KIND, type BallState, type LivePassData, type LivePassRecord, type LivePassRun, type PassController, type PassEvent, type PassEventType, type PassFormation, type PassFrame, type PassIntent, type PassJob, type PassOutcome, type PassRecordTick, type PassView, type ThrowKind } from "./types";
import { passWhy } from "./why";

/** The run's events a pass keeps. Its lanes and its stuffs mean nothing here. */
const KEPT: ReadonlySet<string> = new Set(["blockBeaten", "cut", "missedTackle", "brokenTackle", "bigHit", "fumble", "tackle", "touchdown", "safety", "outOfBounds", "tickCap"]);

interface Prepared {
  readonly live: LiveData;
  readonly ai: PassController;
}
const prepared = new WeakMap<LivePassData, { readonly from: LiveData; readonly made: Prepared }>();
function prepare(live: LiveData, d: LivePassData): Prepared {
  const old = prepared.get(d);
  if (old !== undefined && old.from === live) return old.made;
  const own = passLiveData(live, d);
  const made = { live: own, ai: createPassAi(own, d) };
  prepared.set(d, { from: live, made });
  return made;
}

/** The ball now. */
interface Ball {
  state: BallState;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** The player holding it, or -1. */
  holder: number;
  /** Held: where it was caught, from the holder, coming in to nothing over settleTicks. */
  ox: number;
  oy: number;
  oz: number;
  heldFrom: number;
}

interface Throw {
  readonly kind: ThrowKind;
  readonly target: number;
  readonly flight: Flight;
  readonly tick: number;
}

export function runLiveDeepPass(input: LiveInput, rng: Rng, liveData: LiveData, d: LivePassData, controllers?: ReadonlyMap<PlayerId, PassController>, options: { readonly record?: boolean } = {}): LivePassRun {
  const { live, ai } = prepare(liveData, d);
  const { w, concept, jobs } = setUpPass(input, rng, live, d);
  const n = w.n;
  const dt = w.dt;
  const qb = w.qb;
  const formation = input.formation as PassFormation;
  const snapTicks = d.snap.ticks[formation];
  const ball: Ball = { state: "snap", x: 0, y: d.snap.fromY, z: 0.2, vx: 0, vy: 0, vz: 0, holder: -1, ox: 0, oy: 0, oz: 0, heldFrom: 0 };
  const events: PassEvent[] = [];
  let tickEvents: PassEvent[] = [];
  let thrown: Throw | null = null;
  let windup: { readonly at: number; readonly from: number; readonly want: NonNullable<PassIntent["throw"]> } | null = null;
  let outcome: PassOutcome | null = null;
  let endState: LivePassRun["endState"] | null = null;
  let hurried = false;
  let pressed = false;
  let groundedAt = -1;
  let returnFrom = -1;
  let airYards: number | null = null;
  /** The blocker each defender has beaten, by index. */
  const beat = new Map<number, number>();

  const id = (i: number): PlayerId => w.ids[i] as PlayerId;
  const emit = (type: PassEventType, carrier: number, other: number, progress: number, extra: { readonly blocker?: number; readonly kind?: PassEvent["kind"]; readonly yards?: number } = {}): void => {
    const b = extra.blocker ?? -1;
    const e: PassEvent = { type, tick: w.tick, carrier: id(carrier), other: other < 0 ? null : id(other), blocker: b < 0 ? null : id(b), kind: extra.kind ?? null, yards: extra.yards ?? null, progress };
    events.push(e);
    tickEvents.push(e);
  };
  const end = (o: PassOutcome, s: LivePassRun["endState"]): void => {
    outcome = o;
    endState = s;
    w.over = true;
  };
  const hold = (i: number): void => {
    ball.state = "held";
    ball.holder = i;
    ball.ox = ball.x - (w.x[i] as number);
    ball.oy = ball.y - (w.y[i] as number);
    ball.oz = ball.z - d.snap.heldHeight;
    ball.heldFrom = w.tick;
  };
  /** Someone has hold of the carrier. */
  const wrapped = (): boolean => w.attached.some((a) => a === 1);
  const free = (i: number): boolean => (w.blockA[i] as number) < 0;
  const gapTo = (i: number, x: number, y: number): number => len2((w.x[i] as number) - x, (w.y[i] as number) - y);
  const nearest = (x: number, y: number, ok: (i: number) => boolean): { readonly i: number; readonly d: number } => {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!ok(i)) continue;
      const g = gapTo(i, x, y);
      if (g < bd) {
        bd = g;
        best = i;
      }
    }
    return { i: best, d: bd };
  };
  const defender = (i: number): boolean => w.side[i] === "X";
  const upright = (i: number): boolean => defender(i) && free(i) && w.tick >= (w.stunUntil[i] as number);
  /** Edge over the league average in a skill, -1 to 1. */
  const edge = (i: number, skill: string): number => tableAt(live.insideRun.ratings.edge, w.players[i]?.skills[skill] ?? live.insideRun.ratings.average);

  const quick = (i: number): number => tableAt(live.insideRun.ratings.edge, w.players[i]?.ratings.agility ?? live.insideRun.ratings.average);
  /** The route point each receiver is heading for, and whether he has drawn even with a defender yet. */
  const legs = new Int32Array(n).fill(1);
  const drewEven = new Uint8Array(n);

  // ---------------------------------------------------------------- the throw

  /** The ball leaves his hand: the arm limits how far, his accuracy and the rush how close. */
  const release = (want: NonNullable<PassIntent["throw"]>): void => {
    const x0 = w.x[qb] as number;
    const y0 = w.y[qb] as number;
    const p = w.players[qb];
    const avg = live.insideRun.ratings.average;
    const most = tableAt(d.ball.maxYardsByThrowPower, p?.skills["throwPower"] ?? avg);
    let dx = want.x - x0;
    let dy = want.y - y0;
    let dist = Math.max(0.5, len2(dx, dy));
    if (dist > most) {
      dx = (dx * most) / dist;
      dy = (dy * most) / dist;
      dist = most;
    }
    hurried = nearest(x0, y0, (i) => defender(i) && free(i)).d <= d.qb.hurryYards;
    const target = want.target === null ? -1 : (w.index.get(want.target) ?? -1);
    if (want.kind !== "away") {
      const a = d.accuracy;
      const size = (a.baseYards + a.perYard * dist) * tableAt(a.byAccuracy, p?.skills["accuracy"] ?? avg) * (hurried ? a.hurried : 1);
      const long = noise(rng, a.noiseDraws) * size;
      const wide = noise(rng, a.noiseDraws) * size * a.acrossShare;
      const ux = dx / dist;
      const uy = dy / dist;
      dx += ux * long - uy * wide;
      dy += uy * long + ux * wide;
    }
    const flight = flightTo(d, x0, y0, x0 + dx, y0 + dy, flightTicks(d, len2(dx, dy), dt), dt);
    thrown = { kind: want.kind, target, flight, tick: w.tick };
    ball.state = "air";
    ball.holder = -1;
    ball.x = x0;
    ball.y = y0;
    ball.z = d.ball.releaseHeight;
    ball.vx = flight.vx;
    ball.vy = flight.vy;
    ball.vz = flight.vz;
    if (want.kind === "away" || target < 0) emit("throwaway", qb, -1, y0);
    else {
      emit("throw", qb, target, y0, { kind: want.kind, yards: want.y });
      airYards = wholeYards(y0 + dy);
    }
  };

  /** Down to catch height: who gets it. */
  const comeDown = (t: Throw): void => {
    const c = d.catch;
    const bx = ball.x;
    const by = ball.y;
    const playable = Math.abs(bx) <= w.sidelineX + c.sidelineYards && by <= w.endLineY && t.kind !== "away" && t.target >= 0;
    if (!playable) {
      if (t.target >= 0) miss(t);
      ball.state = "loose";
      return;
    }
    const eligible = (i: number): boolean => w.side[i] === "O" && jobs[i]?.kind === "route" && w.tick >= (w.stunUntil[i] as number);
    const own = gapTo(t.target, bx, by);
    const rec = own <= c.reachYards ? { i: t.target, d: own } : nearest(bx, by, eligible);
    const receiver = rec.d <= c.reachYards ? rec.i : -1;
    const toBall = nearest(bx, by, upright);
    if (receiver < 0) {
      if (toBall.d <= c.defenderReachYards) {
        if (rng.nextFloat() < c.intAlone) return intercept(t, toBall.i);
        emit("breakup", t.target, toBall.i, by);
        tip();
        return;
      }
      miss(t);
      ball.state = "loose";
      return;
    }
    const cover = nearest(w.x[receiver] as number, w.y[receiver] as number, defender);
    const near = nearest(w.x[receiver] as number, w.y[receiver] as number, upright);
    const contested = toBall.d <= c.contestYards || near.d <= c.contestYards;
    const rival = toBall.d <= c.contestYards ? toBall.i : near.i;
    let pInt = 0;
    let pCatch = tableAt(c.bySeparation, near.d) + c.perReachYard * rec.d + c.hands * edge(receiver, "hands");
    if (contested) {
      const skill = edge(rival, "ballSkills");
      let crowd = 0;
      for (let i = 0; i < n; i++) if (upright(i) && gapTo(i, w.x[receiver] as number, w.y[receiver] as number) <= c.contestYards) crowd++;
      pCatch += c.perExtraDefender * Math.max(0, crowd - 1) - c.ballSkills * skill;
      if (toBall.d <= c.defenderReachYards) pInt = Math.max(0, tableAt(c.intByAdvantage, rec.d - toBall.d) * (1 + 0.4 * skill));
    }
    pCatch = Math.max(0.05, Math.min(0.97, pCatch));
    const u = rng.nextFloat();
    if (u < pInt) return intercept(t, toBall.i);
    if (u < pInt + (1 - pInt) * pCatch) {
      const y = w.y[receiver] as number;
      emit("catch", receiver, cover.i, y, { yards: cover.d });
      hold(receiver);
      const kept = tableAt(c.keepSpeed, cover.d);
      w.vx[receiver] = (w.vx[receiver] as number) * kept;
      w.vy[receiver] = (w.vy[receiver] as number) * kept;
      w.speed[receiver] = (w.speed[receiver] as number) * kept;
      w.carrier = receiver;
      w.handoffTick = w.tick;
      w.progress = y;
      if (y >= w.goalLineY) {
        w.progress = w.goalLineY;
        emit("touchdown", receiver, -1, w.goalLineY);
        end("complete", "touchdown");
      }
      return;
    }
    if (contested) emit("breakup", receiver, rival, by);
    else emit("drop", receiver, cover.i, by, { yards: cover.d });
    tip();
  };
  const tip = (): void => {
    ball.state = "loose";
    ball.vx *= d.ball.tipSpeedShare;
    ball.vy *= d.ball.tipSpeedShare;
    ball.vz = 1;
  };
  const miss = (t: Throw): void => {
    const rx = ball.x - (w.x[t.target] as number);
    const ry = ball.y - (w.y[t.target] as number);
    const l = len2(t.flight.vx, t.flight.vy);
    const long = (rx * t.flight.vx + ry * t.flight.vy) / l;
    const wide = Math.abs(rx * t.flight.vy - ry * t.flight.vx) / l;
    emit("missed", t.target, -1, ball.y, { kind: wide > Math.abs(long) ? "wide" : long > 0 ? "long" : "short", yards: len2(rx, ry) });
  };
  const intercept = (t: Throw, i: number): void => {
    emit("interception", t.target, i, w.y[i] as number);
    hold(i);
    returnFrom = w.tick;
    // A pick in his own end zone is downed there.
    if ((w.y[i] as number) >= w.goalLineY) {
      emit("returnEnd", i, -1, w.y[i] as number);
      end("intercepted", "whistled");
    }
  };

  // ---------------------------------------------------------------- what everyone sees

  const past: PassFrame[] = [];
  const remember = (): void => {
    const f = new Array<number>(4 * n);
    for (let i = 0; i < n; i++) {
      f[4 * i] = w.x[i] as number;
      f[4 * i + 1] = w.y[i] as number;
      f[4 * i + 2] = w.vx[i] as number;
      f[4 * i + 3] = w.vy[i] as number;
    }
    past.push(Object.freeze(f));
  };
  const handoff = Object.freeze({ ...w.handoff, tick: 0 });
  const views = (): ((i: number) => PassView) => {
    const holder = ball.holder;
    const players: readonly SeenPlayer[] = Object.freeze(
      w.ids.map((pid, i) =>
        Object.freeze({ id: pid, side: w.side[i] as "O" | "X", position: w.position[i] as string, x: w.x[i] as number, y: w.y[i] as number, vx: w.vx[i] as number, vy: w.vy[i] as number, hasBall: i === holder, engaged: (w.engagedTo[i] as number) >= 0 || (w.blockA[i] as number) >= 0 }),
      ),
    );
    const seenBall = Object.freeze({ x: ball.x, y: ball.y, carrierId: holder < 0 ? null : id(holder), handoffTick: 0 });
    const passBall = Object.freeze({ state: ball.state, z: ball.z, vx: ball.vx, vy: ball.vy, vz: ball.vz, thrownTick: thrown?.tick ?? null, intercepted: returnFrom >= 0 });
    const story = Object.freeze([...past]);
    const next = w.tick + 1;
    return (i) => {
      const holds = (w.side[i] === "O" ? w.engagedTo[i] : w.blockA[i]) as number;
      const cut = (w.cutUntil[i] as number) - next;
      const stun = (w.stunUntil[i] as number) - next;
      const status = i === holder ? "carrier" : holds >= 0 ? "engaged" : next * w.tickMs < (w.startMs[i] as number) ? "waiting" : "moving";
      return {
        tick: w.tick,
        tickMs: w.tickMs,
        self: { ...(players[i] as SeenPlayer), index: i, hx: w.hx[i] as number, hy: w.hy[i] as number, status, reactionMs: w.reactionMs[i] as number, cooldowns: i === holder ? (cut > 0 ? { cut } : {}) : stun <= 0 ? {} : w.side[i] === "X" ? { tackle: stun } : { engage: stun }, engagedWith: holds >= 0 ? id(holds) : null },
        players,
        ball: seenBall,
        handoff,
        goalLineY: w.goalLineY,
        toGainY: Math.min(input.distance, w.goalLineY),
        ownGoalLineY: w.ownGoalLineY,
        sidelineX: w.sidelineX,
        assignment: { text: (jobs[i] as PassJob).kind, target: null, then: null },
        pass: { ball: passBall, job: jobs[i] as PassJob, past: story },
      };
    };
  };

  // ---------------------------------------------------------------- the ticks

  const keep = options.record !== false;
  const ticks: PassRecordTick[] = [];
  const snapshot = (): void => {
    if (!keep) return;
    const positions: number[] = [];
    for (let i = 0; i < n; i++) positions.push(w.x[i] as number, w.y[i] as number);
    ticks.push({ positions, ball: { x: ball.x, y: ball.y, z: ball.z, state: ball.state, carrierId: ball.holder < 0 ? null : id(ball.holder) }, status: w.over ? "dead" : "live", events: tickEvents });
  };
  remember();
  snapshot();
  const intents = new Array<Intent>(n);
  while (!w.over) {
    tickEvents = [];
    const viewOf = views();
    let ask: PassIntent["throw"] = null;
    for (let i = 0; i < n; i++) {
      const v = viewOf(i);
      const it = (controllers?.get(id(i)) ?? ai).decide(v);
      intents[i] = it;
      if (i === qb) ask = it?.throw ?? null;
    }
    // Until he is hit, the quarterback's own drop is not progress to take back.
    if (w.carrier === qb && !wrapped()) w.progress = -Infinity;
    step(w, intents);
    for (const e of w.tickEvents) {
      if (!KEPT.has(e.type)) continue;
      const c = w.index.get(e.carrier) as number;
      const o = e.other === null ? -1 : (w.index.get(e.other) as number);
      const b = e.blocker === null || e.blocker === undefined ? -1 : (w.index.get(e.blocker) as number);
      if (e.type === "blockBeaten") {
        if (thrown !== null) continue;
        beat.set(o, b);
      }
      const sacked = c === qb && thrown === null;
      if (sacked && (e.type === "tackle" || e.type === "fumble")) emit("sack", qb, o, e.progress, { blocker: beat.get(o) ?? -1 });
      if (sacked && e.type === "tackle") continue;
      emit(e.type as PassEventType, c, o, e.progress, { blocker: b });
    }
    if (!w.over) shakenOff();
    if (!w.over && thrown === null) shakes();
    if (w.over) {
      ball.x = w.ballX;
      ball.y = w.ballY;
      outcome = thrown === null ? "sacked" : w.carrier === qb ? "incomplete" : "complete";
      endState = w.endState ?? "whistled";
    } else moveBall(ask);
    remember();
    snapshot();
  }

  function moveBall(ask: PassIntent["throw"]): void {
    if (ball.state === "snap") {
      const u = Math.min(1, w.tick / snapTicks);
      ball.x = (w.x[qb] as number) * u;
      ball.y = d.snap.fromY + ((w.y[qb] as number) - d.snap.fromY) * u;
      ball.z = 0.2 + (d.snap.heldHeight - 0.2) * u + 4 * d.snap.arcYards * u * (1 - u);
      if (w.tick >= snapTicks) hold(qb);
      return;
    }
    if (ball.state === "held") {
      const h = ball.holder;
      const left = Math.max(0, 1 - (w.tick - ball.heldFrom) / d.ball.settleTicks);
      ball.x = (w.x[h] as number) + ball.ox * left;
      ball.y = (w.y[h] as number) + ball.oy * left;
      ball.z = d.snap.heldHeight + ball.oz * left;
      if (thrown === null) passerTick(ask);
      else if (returnFrom >= 0) returnTick(h);
      return;
    }
    if (ball.state === "air" && thrown !== null) {
      const t = (w.tick - thrown.tick) * dt;
      const f = thrown.flight;
      ball.x = f.x0 + f.vx * t;
      ball.y = f.y0 + f.vy * t;
      ball.vz = f.vz - d.ball.gravity * t;
      ball.z = d.ball.releaseHeight + f.vz * t - 0.5 * d.ball.gravity * t * t;
      if (w.tick - thrown.tick >= f.ticks) comeDown(thrown);
      return;
    }
    // Loose: falling, then dead on the ground.
    if (groundedAt < 0) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.vz -= d.ball.gravity * dt;
      ball.z = Math.max(0, ball.z + ball.vz * dt);
      if (ball.z === 0) groundedAt = w.tick;
    } else if (w.tick - groundedAt >= d.ball.deadTicks) end("incomplete", "incomplete");
  }

  /**
   * A tackler pushed out of reach by the bodies around him has lost his grip. step() leaves him holding
   * on (he neither adds to the tackle nor lets go), which would hold a quarterback in the pocket for good.
   */
  function shakenOff(): void {
    const reach = live.insideRun.tackle.radiusYards;
    const c = w.carrier;
    for (let i = 0; i < n; i++) {
      if (w.attached[i] !== 1 || gapTo(i, w.x[c] as number, w.y[c] as number) <= reach) continue;
      w.attached[i] = 0;
      w.wrapTotal -= w.wrapBy[i] as number;
      w.wrapBy[i] = 0;
      if (w.firstTackler === i) w.firstTackler = w.attached.indexOf(1);
    }
  }

  /** Each receiver's moves on the man covering him (LivePassData.shake), in index order. */
  function shakes(): void {
    const s = d.shake;
    for (let i = 0; i < n; i++) {
      const job = jobs[i];
      if (job?.kind !== "route" || (w.y[i] as number) < s.fromYards) continue;
      const x = w.x[i] as number;
      const y = w.y[i] as number;
      const leg = nextPoint(job.points, x, y, d.routes.turnYards);
      const broke = leg > (legs[i] as number);
      legs[i] = Math.max(leg, legs[i] as number);
      const c = nearest(x, y, (j) => defender(j) && w.position[j] !== "DL" && free(j));
      if (c.i < 0 || c.d > s.withinYards) continue;
      const even = drewEven[i] === 0 && (w.y[c.i] as number) - y <= s.evenYards;
      if (even) drewEven[i] = 1;
      if (!even && !broke) continue;
      const move = 0.6 * edge(i, "routeRunning") + 0.4 * quick(i) - 0.6 * edge(c.i, "coverage") - 0.4 * quick(c.i);
      const kept = Math.max(s.leastKept, Math.min(1, tableAt(s.keepByEdge, move) + noise(rng, 2) * s.spread));
      w.vx[c.i] = (w.vx[c.i] as number) * kept;
      w.vy[c.i] = (w.vy[c.i] as number) * kept;
      w.speed[c.i] = (w.speed[c.i] as number) * kept;
      if (kept <= s.shookAt) emit("shook", i, c.i, y);
    }
  }

  function passerTick(ask: PassIntent["throw"]): void {
    const x0 = w.x[qb] as number;
    const y0 = w.y[qb] as number;
    if (!pressed) {
      const r = nearest(x0, y0, (i) => defender(i) && free(i));
      if (r.d <= d.qb.hurryYards) {
        pressed = true;
        emit("pressure", qb, r.i, y0, { blocker: beat.get(r.i) ?? -1 });
      }
    }
    // Wrapped up, he can't throw.
    if (wrapped()) {
      windup = null;
      return;
    }
    if (windup === null) {
      if (ask !== null && ask !== undefined && ask.x - ask.x === 0 && ask.y - ask.y === 0) windup = { at: w.tick + d.qb.windupTicks, from: w.tick, want: ask };
      return;
    }
    const u = (w.tick - windup.from) / Math.max(1, windup.at - windup.from);
    ball.z = d.snap.heldHeight + (d.ball.releaseHeight - d.snap.heldHeight) * Math.min(1, u);
    if (w.tick >= windup.at) release(windup.want);
  }

  function returnTick(i: number): void {
    const x = w.x[i] as number;
    const y = w.y[i] as number;
    if (y <= w.ownGoalLineY) {
      emit("touchdown", i, -1, y);
      end("intercepted", "touchdown");
      return;
    }
    if (Math.abs(x) >= w.sidelineX - 1e-6) {
      emit("outOfBounds", i, -1, y);
      end("intercepted", "outOfBounds");
      return;
    }
    const t = nearest(x, y, (k) => w.side[k] === "O" && (w.engagedTo[k] as number) < 0);
    if (w.tick - returnFrom > 3 && (t.d <= d.return.touchYards || w.tick - returnFrom >= d.return.maxTicks)) {
      emit("returnEnd", i, t.i, y);
      end("intercepted", "tackled");
    }
  }

  const done = endState ?? "whistled";
  const result = outcome ?? "incomplete";
  const yards = result === "complete" || result === "sacked" ? fieldYards(w.progress, input.yardLine100) : 0;
  const players: LiveRecordPlayer[] = w.players.map((p, i) => ({ id: p.id, side: w.side[i] as "O" | "X", position: p.position, slot: w.slot[i] as string, number: p.number, name: p.name }));
  const t = thrown as Throw | null;
  const record: LivePassRecord | null = keep
    ? { version: 0, kind: LIVE_PASS_RECORD_KIND, seed: input.seed, tickMs: w.tickMs, yardLine100: input.yardLine100, down: input.down, distance: input.distance, formation, preset: input.preset, concept: concept.id, players, ticks }
    : null;
  return {
    seed: input.seed,
    concept: concept.id,
    outcome: result,
    endState: done,
    yards,
    airYards,
    throwKind: t?.kind ?? null,
    throwSeconds: t === null ? null : t.tick * dt,
    hurried,
    tickCapped: w.tickCapped,
    ticks: w.tick,
    events,
    why: passWhy(d.why, events, { outcome: result, endState: done, yards, airYards, hurried }, new Map(players.map((p) => [p.id, p.name]))),
    players,
    record,
  };
}
