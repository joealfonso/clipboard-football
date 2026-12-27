// The AI controller (designed). The quarterback and the back meet at the formation's mesh spots;
// after his read the back scores the designed lanes (A and B gaps on both sides, the bounce on the
// called side) by open space, heads for the best (the lane he is already heading for gets a commit
// bonus, so he holds his choice without any memory), finds a way through the bodies in front of him,
// runs to daylight past the line and asks to cut when a free defender closes in front of him. The
// quarterback rolls out on a fake and trails the play. Blockers engage their assignment (a double team's
// second man climbs to his linebacker), then find a free defender within reach, else follow the
// ball at a jog; receivers stalk a defensive back; defensive linemen attack
// their gap, linebackers step up and defensive backs backpedal until their reaction to the handoff
// (or to the quarterback keeping), then everyone pursues the carrier and asks to tackle him; an
// engaged defender asks to shed. It reads only a Sight (sight.ts: what a PlayerView shows, by player
// index) and the data and draws no randomness (spec, The manual-mode seam); the reaction delay is
// applied here, not by the step.

import { len2, sqrtN } from "./math";
import { sightOfView, type Sight } from "./sight";
import type { Controller, Intent, LiveData } from "./types";

const STILL: Intent = { move: { x: 0, y: 0 }, action: null, target: null };

function toward(fromX: number, fromY: number, toX: number, toY: number, effort: number, action: Intent["action"] = null, target: string | null = null): Intent {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const l = len2(dx, dy);
  if (l === 0) return { move: { x: 0, y: 0 }, action, target };
  return { move: { x: (dx / l) * effort, y: (dy / l) * effort }, action, target };
}

const idOf = (s: Sight, i: number): string => s.ids[i] as string;

/** How far player i is from the one deciding. */
const distanceTo = (s: Sight, i: number): number => len2((s.x[i] as number) - s.myX, (s.y[i] as number) - s.myY);

/**
 * (x, y) is longer than `limit` for certain, told without a root. The hair of slack is far wider than
 * sqrtN's rounding, so a length near the limit is left to the exact test and no decision changes.
 */
const beyond = (x: number, y: number, limit: number): boolean => x * x + y * y > limit * limit * (1 + 1e-9);

/** Straight at player i, naming him when there is an action. */
const towardPlayer = (s: Sight, i: number, effort: number, action: Intent["action"] = null): Intent =>
  toward(s.myX, s.myY, s.x[i] as number, s.y[i] as number, effort, action, action === null ? null : idOf(s, i));

/** The AI as an outside controller: it decides from the PlayerView it is given. */
export function createAiController(data: LiveData): Controller {
  const decide = createAi(data);
  return { decide: (view) => decide(sightOfView(view)) };
}

/** The AI's decisions, the only copy: run.ts feeds them the world's sight, createAiController a view's. */
export function createAi(data: LiveData): (s: Sight) => Intent {
  const ir = data.insideRun;
  const arrive = ir.handoff.arriveYards;
  const L = ir.lanes;

  /** Toward a spot, slowing inside arriveYards. */
  const goTo = (s: Sight, tx: number, ty: number): Intent => {
    const l = len2(tx - s.myX, ty - s.myY);
    return toward(s.myX, s.myY, tx, ty, Math.min(1, l / arrive));
  };

  // Every tie between left and right goes to the called side, so a mirrored play mirrors exactly.
  const handOf = (s: Sight): 1 | -1 => (s.handoff.laneX < 0 ? -1 : 1);
  /** The lanes he reads, from the middle out, the called side first, then the bounce: by the called side. */
  const lanesFor = (hand: 1 | -1): readonly number[] => [...L.inside.map((l) => l.x).sort((a, b) => Math.abs(a) - Math.abs(b) || (b - a) * hand), hand * L.bounceAimX];
  const toRight = lanesFor(1);
  const toLeft = lanesFor(-1);

  /** The called lane's x: the inside lane nearest the formation's laneX. */
  const designX = (laneX: number): number => {
    let best = laneX;
    let d = Infinity;
    for (const l of L.inside) if (Math.abs(l.x - laneX) < d) {
      d = Math.abs(l.x - laneX);
      best = l.x;
    }
    return best;
  };

  /** Open space at a lane point: distance to the nearest defender (an engaged one counts farther), capped. */
  const openAt = (s: Sight, px: number, py: number): number => {
    let open = L.openCapYards;
    for (let i = 0; i < s.n; i++) {
      if (s.side[i] === "O") continue;
      const dx = (s.x[i] as number) - px;
      const dy = (s.y[i] as number) - py;
      // Farther than the best so far already: no root needed.
      if (dx * dx + dy * dy >= open * open) continue;
      const d = len2(dx, dy) + (s.engaged[i] === 1 ? L.engagedExtraYards : 0);
      if (d < open) open = d;
    }
    return open;
  };

  /** The lane x he reads: the best score of open space, minus the run across, plus the called and committed bonuses. */
  const chooseLane = (s: Sight, read: boolean): number => {
    const design = designX(s.handoff.laneX);
    if (!read) return design;
    // Where his heading meets the lane line: the lane he is already heading for.
    const ahead = s.myHy > L.commitHeadingY ? s.myX + (s.myHx * (L.readY - s.myY)) / s.myHy : s.myX;
    const lanes = handOf(s) > 0 ? toRight : toLeft;
    let bestX = design;
    let bestScore = -Infinity;
    let committed = 0;
    let cd = Infinity;
    for (const lx of lanes) {
      if (Math.abs(lx - ahead) < cd) {
        cd = Math.abs(lx - ahead);
        committed = lx;
      }
    }
    for (const lx of lanes) {
      const score = openAt(s, lx, L.readY) - L.distanceCost * Math.abs(lx - s.myX) + (lx === design ? L.designBonus : 0) + (lx === committed ? L.commitBonus : 0);
      if (score > bestScore) {
        bestScore = score;
        bestX = lx;
      }
    }
    return bestX;
  };

  /** Near the line: the x around his lane with the most room between bodies (either side) at the lane line; ties go to the lane. */
  const crease = (s: Sight, lane: number): number => {
    let bestX = lane;
    let bestRoom = -1;
    for (let k = 0; k <= 2 * L.creaseSteps; k++) {
      const off = ((k + 1) >> 1) * (k % 2 === 1 ? handOf(s) : -handOf(s)) * (L.creaseSpanYards / L.creaseSteps);
      const cx = lane + off;
      // Squared room: the order is the same and no root is needed.
      let room = L.openCapYards * L.openCapYards;
      for (let i = 0; i < s.n; i++) {
        if (i === s.me) continue;
        const dx = (s.x[i] as number) - cx;
        const dy = (s.y[i] as number) - L.readY;
        const d = dx * dx + dy * dy;
        if (d < room) room = d;
      }
      if (room > bestRoom) {
        bestRoom = room;
        bestX = cx;
      }
    }
    return bestX;
  };

  /** Two bodies this close are in each other's way: how near the runner squeezes past one. */
  const width = ir.body.squeezeYards;
  const look = ir.carrier.trafficLookWidths * width;
  /** The most room worth looking for: one body past the first. */
  const clearRoom = width / ir.body.radiusYards;

  /**
   * The room along the unit direction (dx, dy) before a body stands in his way, in body radii, up to
   * clearRoom. The bodies are his own men and defenders in a block (a free defender is what he steers
   * away from). Against a body already it is below 0, the squarer it stands in his way the lower, down
   * to -1: he can slide off a shoulder, not through a chest.
   */
  const roomAlong = (s: Sight, dx: number, dy: number): number => {
    let room = clearRoom;
    for (let i = 0; i < s.n; i++) {
      if (i === s.me || (s.side[i] !== "O" && s.engaged[i] !== 1)) continue;
      const ax = (s.x[i] as number) - s.myX;
      const ay = (s.y[i] as number) - s.myY;
      const along = ax * dx + ay * dy;
      if (along <= 0 || along >= look) continue;
      const off = ax * dy - ay * dx;
      // A hair inside a width, so a body he brushes shoulder to shoulder is not in his way.
      if (off * off >= width * width * ir.carrier.shoulderShare) continue;
      const d2 = ax * ax + ay * ay;
      const r = d2 < width * width * ir.carrier.againstShare ? -along / sqrtN(d2) : Math.max(0, along - width) / ir.body.radiusYards;
      if (r < room) room = r;
    }
    return room;
  };

  /** Slower than a back's first step from rest, as a share of turnFreeSpeed: with a body in his way, he is stuck there. */
  const stuck = ((ir.ratings.topSpeed.byPosition.RB as number) * ir.clock.tickMs) / (ir.ratings.accel.msByPosition.RB as number) / ir.body.turnFreeSpeed;

  /** The way through traffic nearest (dx, dy): turned in steps of the body's turn limit, never losing ground. */
  const through = (s: Sight, dx: number, dy: number): { x: number; y: number } => {
    const best = { x: dx, y: dy };
    const open = roomAlong(s, dx, dy);
    if (open >= clearRoom) return best;
    // Each way scores by its room, by how near it is to the way he wants, and by his momentum: at speed
    // he holds his line, stopped against a body he goes wherever there is room.
    const free = ir.body.turnFreeSpeed;
    let mx = (s.vx[s.me] as number) / free;
    let my = (s.vy[s.me] as number) / free;
    const slow = mx * mx + my * my;
    if (slow < 1 && (slow >= stuck * stuck || roomAlong(s, s.myHx, s.myHy) >= 0)) {
      mx = s.myHx;
      my = s.myHy;
    }
    mx *= ir.carrier.momentumWeight;
    my *= ir.carrier.momentumWeight;
    const scoreOf = (room: number, x: number, y: number): number => room + x * dx + y * dy + x * mx + y * my;
    let bestScore = scoreOf(open, dx, dy);
    const { cos, sin } = ir.body.turnPerTick;
    for (const side of [handOf(s), -handOf(s)]) {
      let x = dx;
      let y = dy;
      for (let k = 0; k < ir.carrier.trafficTurnSteps; k++) {
        const nx = x * cos - side * sin * y;
        y = y * cos + side * sin * x;
        x = nx;
        if (y < 0) break;
        const score = scoreOf(roomAlong(s, x, y), x, y);
        if (score <= bestScore) continue;
        bestScore = score;
        best.x = x;
        best.y = y;
      }
    }
    return best;
  };

  const carry = (s: Sight): Intent => {
    const c = ir.carrier;
    let forward = c.minForward;
    let dx: number;
    let dy: number;
    // Outside the box there is no hole to press: there, and on his way there, he runs.
    let outside = Math.abs(s.myX) >= L.bounceX;
    if (s.myY < 0) {
      // Behind the line: at his lane, just past the line. He reads after his reaction to the handoff.
      const ho = s.handoffTick ?? s.tick;
      const read = s.tick * s.tickMs >= ho * s.tickMs + s.reactionMs;
      const lane = s.myPosition === "RB" ? chooseLane(s, read) : s.myX;
      // Bouncing it outside he runs flatter than anywhere else, until he is as wide as the bounce goes:
      // there he turns up. A lineman running along with him must not string him out to the sideline.
      if (Math.abs(lane) === L.bounceAimX && Math.abs(s.myX) < L.bounceAimX) {
        forward = L.commitHeadingY;
        outside = true;
      }
      const lx = read && L.readY - s.myY <= L.creaseFromYards ? crease(s, lane) : lane;
      dx = lx - s.myX;
      dy = Math.max(L.readY - s.myY, c.minForward);
    } else {
      dx = 0;
      dy = c.aimYards;
    }
    const l0 = len2(dx, dy);
    dx /= l0;
    dy /= l0;
    // Away from free defenders near and not behind him.
    for (let i = 0; i < s.n; i++) {
      if (s.side[i] === "O" || s.engaged[i] === 1) continue;
      const ax = s.myX - (s.x[i] as number);
      const ay = s.myY - (s.y[i] as number);
      if (ay > c.avoidBehindYards || beyond(ax, ay, c.avoidYards)) continue;
      const d = len2(ax, ay);
      if (d >= c.avoidYards || d === 0) continue;
      const wgt = (c.avoidWeight * (1 - d / c.avoidYards)) / d;
      dx += ax * wgt;
      dy += ay * wgt;
    }
    // Back toward the middle near a sideline.
    const room = s.sidelineX - Math.abs(s.myX);
    if (room < c.sidelineYards) dx += (s.myX > 0 ? -1 : 1) * c.sidelineWeight * (1 - room / c.sidelineYards);
    const l = len2(dx, dy);
    if (l === 0) return { move: { x: 0, y: 1 }, action: null, target: null };
    let ux = dx / l;
    let uy = dy / l;
    // He presses the hole: short of pressUntilY, at pressEffort. A bounce is no hole.
    const press = s.myY < c.pressUntilY && !outside ? c.pressEffort : 1;
    if (uy < forward) {
      // Turned as far across as he goes: he keeps the side he is running to (only a cut changes it).
      // Within one tick's turn of straight ahead he is running to neither, and goes the way he wants.
      const side = Math.abs(s.myHx) > ir.body.turnPerTick.sin && s.myHy > 0 ? s.myHx : ux;
      uy = forward;
      ux = ((side !== 0 ? side : handOf(s)) < 0 ? -1 : 1) * sqrtN(1 - uy * uy);
    }
    // The cut: a free defender closing in front of him, inside the cut range.
    const ck = ir.cut;
    if (s.cutWait <= 0) {
      let threat = -1;
      let td = ck.rangeYards;
      for (let i = 0; i < s.n; i++) {
        if (s.side[i] === "O" || s.engaged[i] === 1) continue;
        const ax = (s.x[i] as number) - s.myX;
        const ay = (s.y[i] as number) - s.myY;
        if (beyond(ax, ay, td)) continue;
        const d = len2(ax, ay);
        if (d === 0 || d > td || (s.myHx * ax + s.myHy * ay) / d < ck.frontCos) continue;
        threat = i;
        td = d;
      }
      if (threat >= 0) {
        // Away from his side of the carrier's heading, as far as the cut's turn allows.
        const on = s.myHx * ((s.y[threat] as number) - s.myY) - s.myHy * ((s.x[threat] as number) - s.myX);
        const side = (on !== 0 ? on : handOf(s)) > 0 ? -1 : 1;
        const cc = ck.turnPerTick.cos;
        const cs = ck.turnPerTick.sin * side;
        let rx = s.myHx * cc - cs * s.myHy;
        let ry = s.myHy * cc + cs * s.myHx;
        if (ry < c.minForward) {
          ry = c.minForward;
          rx = ((rx !== 0 ? rx : handOf(s)) < 0 ? -1 : 1) * sqrtN(1 - ry * ry);
        }
        return { move: { x: rx * press, y: ry * press }, action: "cut", target: idOf(s, threat) };
      }
    }
    const way = through(s, ux, uy);
    // At speed he leans into a turn, leanShare of the way from his heading to the way he wants each tick; only a cut is sharper.
    const vx = s.vx[s.me] as number;
    const vy = s.vy[s.me] as number;
    const free = ir.body.turnFreeSpeed;
    if (vx * vx + vy * vy >= free * free) {
      const keep = (1 - c.leanShare) / c.leanShare;
      const bx = way.x + s.myHx * keep;
      const by = way.y + s.myHy * keep;
      const bl = len2(bx, by);
      if (bl > 0) {
        way.x = bx / bl;
        way.y = by / bl;
      }
    }
    return { move: { x: way.x * press, y: way.y * press }, action: null, target: null };
  };

  /** Nobody to block: he follows the ball at a jog, his feet never still. */
  const trail = (s: Sight): Intent => (s.carrier < 0 ? STILL : towardPlayer(s, s.carrier, ir.offense.stalkEffort));

  const block = (s: Sight): Intent => {
    const b = ir.block;
    const then = s.then;
    // The double team's second man is due to climb: the handoff is made, or his linebacker is near.
    const climbs = then >= 0 && (s.handoffTick !== null || distanceTo(s, then) <= b.climbYards);
    if (s.engagedWith >= 0) {
      // Held: keep the block unless a double team's second man is due to climb.
      if (!climbs || s.target !== s.engagedWith || s.engaged[then] === 1) return { move: { x: 0, y: 0 }, action: "engage", target: idOf(s, s.engagedWith) };
      return towardPlayer(s, then, 1, "engage");
    }
    if (s.engageWait > 0) return trail(s);
    const first = s.target;
    let t = first;
    if (climbs || (then >= 0 && first >= 0 && s.engaged[first] === 1)) t = then;
    // A double team's first target may already be held; anyone else's must be free.
    if (t >= 0 && s.engaged[t] === 1 && !(t === first && then >= 0)) t = -1;
    if (t < 0) {
      // Lost his man: the nearest free defender in front of him, within reach of a climb (searchYards).
      // Nobody farther off: a line that ran the deep men down broke long runs, most from heavy, which
      // has the blockers to spare (docs/DECISIONS.md, "Milestone 4: after the playtest").
      let best = b.searchYards;
      for (let i = 0; i < s.n; i++) {
        if (s.side[i] === "O" || s.engaged[i] === 1) continue;
        const dx = (s.x[i] as number) - s.myX;
        const dy = (s.y[i] as number) - s.myY;
        if (dy < -b.searchBehindYards || beyond(dx, dy, best)) continue;
        const d = len2(dx, dy);
        if (d >= best) continue;
        best = d;
        t = i;
      }
    }
    if (t < 0) return trail(s);
    const effort = s.myPosition === "WR" && distanceTo(s, t) <= ir.offense.stalkStopYards ? ir.offense.stalkEffort : 1;
    return towardPlayer(s, t, effort, "engage");
  };

  /**
   * The pursuit angle: aim where he meets the carrier if both hold their line, at his position's
   * speed (data) times pursuitSpeedShare: the smallest t > 0 with |r + v t| = s t. No meeting
   * (the carrier is faster) aims leadMaxSeconds ahead. When the carrier is getting farther from him,
   * past him or going wide of him, he aims no farther ahead than it takes to cover the gap. Held to leadSeconds to leadMaxSeconds.
   */
  const pursue = (s: Sight): Intent => {
    const d = ir.defense;
    const sp = (ir.ratings.topSpeed.byPosition[s.myPosition] ?? 0) * d.pursuitSpeedShare;
    const cx = s.x[s.carrier] as number;
    const cy = s.y[s.carrier] as number;
    const cvx = s.vx[s.carrier] as number;
    const cvy = s.vy[s.carrier] as number;
    const rx = cx - s.myX;
    const ry = cy - s.myY;
    const a = cvx * cvx + cvy * cvy - sp * sp;
    const b = 2 * (rx * cvx + ry * cvy);
    const c = rx * rx + ry * ry;
    let t = d.leadMaxSeconds;
    if (a < -1e-9) t = (-b - sqrtN(b * b - 4 * a * c)) / (2 * a);
    else if (a <= 1e-9 && b < 0) t = -c / b;
    else if (b * b - 4 * a * c >= 0 && b < 0) t = (-b - sqrtN(b * b - 4 * a * c)) / (2 * a);
    // The runner is getting away from him, past him or going wide: a point 2 s ahead is a line beside the runner, never closer. He runs at the
    // man instead, aiming no farther ahead than it takes to cover the ground between them.
    if (b >= 0) t = Math.min(t, sqrtN(c) / sp);
    const lead = Math.max(d.leadSeconds, Math.min(d.leadMaxSeconds, t));
    let ty = cy + cvy * lead;
    // Gap integrity: off the line, he fills at the line and does not chase into the backfield
    // while the carrier is behind it and coming forward (unless the carrier is right there). A
    // carrier who stops or turns back is chased.
    // He fills no deeper than fillToGainShare of the line to gain: on short yardage and at the goal
    // line he plays downhill. Already shallower than that (walked down by the call), he holds his ground:
    // nobody backs up to fill.
    if (s.myPosition !== "DL" && cy < 0 && cvy > 0 && c > d.fillChaseYards * d.fillChaseYards) ty = Math.max(ty, Math.min(d.fillYards, d.fillToGainShare * s.toGainY, s.myY));
    return toward(s.myX, s.myY, cx + cvx * lead, ty, 1, "tackle", idOf(s, s.carrier));
  };

  /** How fast the back is moving across the field, as a share of a back's top speed: 0 when he stands. */
  const flow = (s: Sight): number => {
    const back = s.position.indexOf("RB");
    return back < 0 ? 0 : (s.vx[back] as number) / (ir.ratings.topSpeed.byPosition.RB as number);
  };

  return (s: Sight): Intent => {
    const carrier = s.carrier;
    if (s.mySide === "O") {
      const qbKeeps = s.tick >= s.handoff.tick + ir.handoff.keepAfterTicks;
      if (s.hasBall && (s.myPosition !== "QB" || qbKeeps)) return carry(s);
      if (s.myPosition === "QB") {
        if (s.hasBall) return goTo(s, s.handoff.qb.x, s.handoff.qb.y);
        // The fake: he rolls away from the called hole; past its spot he turns up and trails the play.
        const away = s.handoff.laneX >= 0 ? 1 : -1;
        const f = ir.handoff.qbFake;
        const fx = s.handoff.qb.x + f.x * away;
        const left = (fx - s.myX) * (f.x * away >= 0 ? 1 : -1);
        if (left > ir.handoff.qbFakeStopYards) return toward(s.myX, s.myY, fx, s.handoff.qb.y + f.y, ir.handoff.qbFakeEffort);
        return carrier < 0 ? STILL : toward(s.myX, s.myY, s.myX, Math.max(s.myY, s.y[carrier] as number), ir.handoff.qbFakeEffort);
      }
      if (s.myPosition === "RB") {
        if (s.handoffTick === null && carrier >= 0 && s.position[carrier] === "QB") {
          // Timed to meet the mesh at the handoff tick at speed: he holds (at meshMinEffort) until
          // a full-effort start from here arrives on time (accelerating, he averages about
          // meshStartShare of meshSpeed), then goes.
          const left = (s.handoff.tick - s.tick) * s.tickMs * 0.001;
          const d = len2(s.handoff.rb.x - s.myX, s.handoff.rb.y - s.myY);
          const effort = left <= 0 || d >= left * ir.handoff.meshSpeed * ir.handoff.meshStartShare ? 1 : ir.handoff.meshMinEffort;
          return toward(s.myX, s.myY, s.handoff.rb.x, s.handoff.rb.y, effort);
        }
        return carrier < 0 ? STILL : toward(s.myX, s.myY, s.x[carrier] as number, (s.y[carrier] as number) + ir.offense.leadBlockYards, 1);
      }
      return block(s);
    }
    if (carrier < 0) return STILL;
    if (s.engagedWith >= 0) {
      // Held: fight to shed, leaning toward the ball; grab the carrier if he is in reach.
      const { move } = towardPlayer(s, carrier, 1);
      if (distanceTo(s, carrier) <= ir.tackle.radiusYards) return { move, action: "tackle", target: idOf(s, carrier) };
      return { move, action: "shed", target: idOf(s, s.engagedWith) };
    }
    // The read: the handoff, or the quarterback keeping (whichever comes first), so the defense
    // chases whoever carries the ball even when the mesh never happens.
    const keep = s.handoff.tick + ir.handoff.keepAfterTicks;
    const read = s.handoffTick === null ? keep : Math.min(s.handoffTick, keep);
    if (s.tick * s.tickMs >= read * s.tickMs + s.reactionMs) return pursue(s);
    // Before his read a lineman attacks his gap, straight ahead to just across the line.
    if (s.myPosition === "DL") return toward(s.myX, s.myY, s.myX, ir.defense.dlGapYards, 1);
    // A linebacker takes his read step, up and with the back's flow: only what he can see, never the
    // call. The back still, or coming straight at him, it is straight up. A defensive back backpedals.
    if (s.myPosition === "LB") return toward(s.myX, s.myY, s.myX + flow(s), s.myY - 1, ir.defense.lbStepEffort);
    return { move: { x: 0, y: ir.defense.dbBackpedalEffort }, action: null, target: null };
  };
}
