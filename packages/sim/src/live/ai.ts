// The AI controller (designed). The quarterback and the back meet at the formation's mesh spots;
// after his read the back scores the designed lanes (A and B gaps on both sides, the bounce on the
// called side) by open space, heads for the best (the lane he is already heading for gets a commit
// bonus, so he holds his choice without any memory), runs to daylight past the line and asks to cut
// when a free defender closes in front of him. Blockers engage their assignment (a double team's
// second man climbs to his linebacker), receivers stalk a defensive back; defensive linemen attack
// their gap, linebackers step up and defensive backs backpedal until their reaction to the handoff
// (or to the quarterback keeping), then everyone pursues the carrier and asks to tackle him; an
// engaged defender asks to shed. It reads only the PlayerView and the data and draws no randomness
// (spec, The manual-mode seam); the reaction delay is applied here, not by the step.

import { len2, sqrtN } from "./math";
import type { Controller, Intent, LiveData, PlayerView, SeenPlayer } from "./types";

const STILL: Intent = { move: { x: 0, y: 0 }, action: null, target: null };

function toward(fromX: number, fromY: number, toX: number, toY: number, effort: number, action: Intent["action"] = null, target: string | null = null): Intent {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const l = len2(dx, dy);
  if (l === 0) return { move: { x: 0, y: 0 }, action, target };
  return { move: { x: (dx / l) * effort, y: (dy / l) * effort }, action, target };
}

export function createAiController(data: LiveData): Controller {
  // Where each id last was in a view's players list: a lookup hint only (every hit is checked, a
  // miss searches), so it never changes a decision. Per controller, never shared between them.
  const seenAt = new Map<string, number>();

  function find(view: PlayerView, id: string | null): SeenPlayer | null {
    if (id === null) return null;
    const players = view.players;
    const at = seenAt.get(id);
    if (at !== undefined && players[at]?.id === id) return players[at] as SeenPlayer;
    for (let i = 0; i < players.length; i++) {
      if ((players[i] as SeenPlayer).id === id) {
        seenAt.set(id, i);
        return players[i] as SeenPlayer;
      }
    }
    return null;
  }

  const ir = data.insideRun;
  const arrive = ir.handoff.arriveYards;
  const L = ir.lanes;

  /** Toward a spot, slowing inside arriveYards. */
  const goTo = (me: SeenPlayer, tx: number, ty: number): Intent => {
    const l = len2(tx - me.x, ty - me.y);
    return toward(me.x, me.y, tx, ty, Math.min(1, l / arrive));
  };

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
  const openAt = (view: PlayerView, px: number, py: number): number => {
    let open = L.openCapYards;
    for (const p of view.players) {
      if (p.side === "O") continue;
      const dx = p.x - px;
      const dy = p.y - py;
      // Farther than the best so far already: no root needed.
      if (dx * dx + dy * dy >= open * open) continue;
      const d = len2(dx, dy) + (p.engaged ? L.engagedExtraYards : 0);
      if (d < open) open = d;
    }
    return open;
  };

  /** The lane x he reads: the best score of open space, minus the run across, plus the called and committed bonuses. */
  const chooseLane = (view: PlayerView, read: boolean): number => {
    const me = view.self;
    const design = designX(view.handoff.laneX);
    if (!read) return design;
    // Where his heading meets the lane line: the lane he is already heading for.
    const ahead = me.hy > L.commitHeadingY ? me.x + (me.hx * (L.readY - me.y)) / me.hy : me.x;
    const bounce = (view.handoff.laneX < 0 ? -1 : 1) * L.bounceAimX;
    let bestX = design;
    let bestScore = -Infinity;
    let committed = 0;
    let cd = Infinity;
    for (const lx of [L.inside[0]?.x ?? design, L.inside[1]?.x ?? design, L.inside[2]?.x ?? design, L.inside[3]?.x ?? design, bounce]) {
      if (Math.abs(lx - ahead) < cd) {
        cd = Math.abs(lx - ahead);
        committed = lx;
      }
    }
    for (const lx of [L.inside[0]?.x ?? design, L.inside[1]?.x ?? design, L.inside[2]?.x ?? design, L.inside[3]?.x ?? design, bounce]) {
      const score = openAt(view, lx, L.readY) - L.distanceCost * Math.abs(lx - me.x) + (lx === design ? L.designBonus : 0) + (lx === committed ? L.commitBonus : 0);
      if (score > bestScore) {
        bestScore = score;
        bestX = lx;
      }
    }
    return bestX;
  };

  /** Near the line: the x around his lane with the most room between bodies (either side) at the lane line; ties go to the lane. */
  const crease = (view: PlayerView, lane: number): number => {
    const me = view.self;
    let bestX = lane;
    let bestRoom = -1;
    for (let k = 0; k <= 2 * L.creaseSteps; k++) {
      const off = ((k + 1) >> 1) * (k % 2 === 1 ? 1 : -1) * (L.creaseSpanYards / L.creaseSteps);
      const cx = lane + off;
      // Squared room: the order is the same and no root is needed.
      let room = L.openCapYards * L.openCapYards;
      for (const p of view.players) {
        if (p.id === me.id) continue;
        const dx = p.x - cx;
        const dy = p.y - L.readY;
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

  const carry = (view: PlayerView): Intent => {
    const me = view.self;
    const c = ir.carrier;
    let dx: number;
    let dy: number;
    if (me.y < 0) {
      // Behind the line: at his lane, just past the line. He reads after his reaction to the handoff.
      const ho = view.ball.handoffTick ?? view.tick;
      const read = view.tick * view.tickMs >= ho * view.tickMs + me.reactionMs;
      const lane = me.position === "RB" ? chooseLane(view, read) : me.x;
      const lx = read && L.readY - me.y <= L.creaseFromYards ? crease(view, lane) : lane;
      dx = lx - me.x;
      dy = Math.max(L.readY - me.y, c.minForward);
    } else {
      dx = 0;
      dy = c.aimYards;
    }
    const l0 = len2(dx, dy);
    dx /= l0;
    dy /= l0;
    // Away from free defenders near and not behind him.
    for (const p of view.players) {
      if (p.side === "O" || p.engaged) continue;
      const ax = me.x - p.x;
      const ay = me.y - p.y;
      if (ay > c.avoidBehindYards) continue;
      const d = len2(ax, ay);
      if (d >= c.avoidYards || d === 0) continue;
      const wgt = (c.avoidWeight * (1 - d / c.avoidYards)) / d;
      dx += ax * wgt;
      dy += ay * wgt;
    }
    // Back toward the middle near a sideline.
    const room = view.sidelineX - Math.abs(me.x);
    if (room < c.sidelineYards) dx += (me.x > 0 ? -1 : 1) * c.sidelineWeight * (1 - room / c.sidelineYards);
    const l = len2(dx, dy);
    if (l === 0) return { move: { x: 0, y: 1 }, action: null, target: null };
    let ux = dx / l;
    let uy = dy / l;
    // He presses the hole: short of pressUntilY, at pressEffort.
    const press = me.y < c.pressUntilY ? c.pressEffort : 1;
    if (uy < c.minForward) {
      uy = c.minForward;
      ux = (ux < 0 ? -1 : 1) * sqrtN(1 - uy * uy);
    }
    // The cut: a free defender closing in front of him, inside the cut range.
    const ck = ir.cut;
    if ((me.cooldowns.cut ?? 0) <= 0) {
      let threat: SeenPlayer | null = null;
      let td = ck.rangeYards;
      for (const p of view.players) {
        if (p.side === "O" || p.engaged) continue;
        const ax = p.x - me.x;
        const ay = p.y - me.y;
        const d = len2(ax, ay);
        if (d === 0 || d > td || (me.hx * ax + me.hy * ay) / d < ck.frontCos) continue;
        threat = p;
        td = d;
      }
      if (threat !== null) {
        // Away from his side of the carrier's heading, as far as the cut's turn allows.
        const side = me.hx * (threat.y - me.y) - me.hy * (threat.x - me.x) >= 0 ? -1 : 1;
        const cc = ck.turnPerTick.cos;
        const cs = ck.turnPerTick.sin * side;
        let rx = me.hx * cc - cs * me.hy;
        let ry = me.hy * cc + cs * me.hx;
        if (ry < c.minForward) {
          ry = c.minForward;
          rx = (rx < 0 ? -1 : 1) * sqrtN(1 - ry * ry);
        }
        return { move: { x: rx * press, y: ry * press }, action: "cut", target: threat.id };
      }
    }
    return { move: { x: ux * press, y: uy * press }, action: null, target: null };
  };

  const block = (view: PlayerView): Intent => {
    const me = view.self;
    const b = ir.block;
    if (me.engagedWith !== null) {
      // Held: keep the block unless a double team's second man is due to climb.
      const then = find(view, view.assignment.then);
      const climb = then !== null && view.assignment.target === me.engagedWith && !then.engaged && (view.ball.handoffTick !== null || len2(then.x - me.x, then.y - me.y) <= b.climbYards);
      if (!climb) return { move: { x: 0, y: 0 }, action: "engage", target: me.engagedWith };
      return toward(me.x, me.y, then.x, then.y, 1, "engage", then.id);
    }
    if ((me.cooldowns.engage ?? 0) > 0) return STILL;
    const first = find(view, view.assignment.target);
    const then = find(view, view.assignment.then);
    let t: SeenPlayer | null = first;
    if (then !== null && (view.ball.handoffTick !== null || len2(then.x - me.x, then.y - me.y) <= b.climbYards || (first !== null && first.engaged))) t = then;
    // A double team's first target may already be held; anyone else's must be free.
    if (t !== null && t.engaged && !(t === first && then !== null)) t = null;
    if (t === null) {
      // Lost his man: the nearest free defender in front of him within reach of a climb.
      let best = b.searchYards;
      for (const p of view.players) {
        if (p.side === "O" || p.engaged || p.y < me.y - b.searchBehindYards) continue;
        const d = len2(p.x - me.x, p.y - me.y);
        if (d < best) {
          best = d;
          t = p;
        }
      }
    }
    if (t === null) return STILL;
    if (me.position === "WR") {
      const d = len2(t.x - me.x, t.y - me.y);
      return toward(me.x, me.y, t.x, t.y, d > ir.offense.stalkStopYards ? 1 : ir.offense.stalkEffort, "engage", t.id);
    }
    return toward(me.x, me.y, t.x, t.y, 1, "engage", t.id);
  };

  /**
   * The pursuit angle: aim where he meets the carrier if both hold their line, at his position's
   * speed (data) times pursuitSpeedShare: the smallest t > 0 with |r + v t| = s t. No meeting
   * (the carrier is faster and running away) aims leadMaxSeconds ahead. Held to leadSeconds to
   * leadMaxSeconds.
   */
  const pursue = (view: PlayerView, carrier: SeenPlayer): Intent => {
    const me = view.self;
    const d = ir.defense;
    const sp = (ir.ratings.topSpeed.byPosition[me.position] ?? 0) * d.pursuitSpeedShare;
    const rx = carrier.x - me.x;
    const ry = carrier.y - me.y;
    const a = carrier.vx * carrier.vx + carrier.vy * carrier.vy - sp * sp;
    const b = 2 * (rx * carrier.vx + ry * carrier.vy);
    const c = rx * rx + ry * ry;
    let t = d.leadMaxSeconds;
    if (a < -1e-9) t = (-b - sqrtN(b * b - 4 * a * c)) / (2 * a);
    else if (a <= 1e-9 && b < 0) t = -c / b;
    else if (b * b - 4 * a * c >= 0 && b < 0) t = (-b - sqrtN(b * b - 4 * a * c)) / (2 * a);
    const lead = Math.max(d.leadSeconds, Math.min(d.leadMaxSeconds, t));
    let ty = carrier.y + carrier.vy * lead;
    // Gap integrity: off the line, he fills at the line and does not chase into the backfield
    // while the carrier is behind it and coming forward (unless the carrier is right there). A
    // carrier who stops or turns back is chased.
    // He fills no deeper than fillToGainShare of the line to gain: on short yardage and at the goal
    // line he plays downhill.
    if (me.position !== "DL" && carrier.y < 0 && carrier.vy > 0 && c > d.fillChaseYards * d.fillChaseYards) ty = Math.max(ty, Math.min(d.fillYards, d.fillToGainShare * view.toGainY));
    return toward(me.x, me.y, carrier.x + carrier.vx * lead, ty, 1, "tackle", carrier.id);
  };

  return {
    decide(view: PlayerView): Intent {
      const me = view.self;
      const carrier = find(view, view.ball.carrierId);
      if (me.side === "O") {
        const qbKeeps = view.tick >= view.handoff.tick + ir.handoff.keepAfterTicks;
        if (me.hasBall && (me.position !== "QB" || qbKeeps)) return carry(view);
        if (me.position === "QB") {
          if (me.hasBall) return goTo(me, view.handoff.qb.x, view.handoff.qb.y);
          // The fake: away from the back's side of the mesh.
          const away = view.handoff.rb.x >= view.handoff.qb.x ? 1 : -1;
          const f = ir.handoff.qbFake;
          const fake = toward(me.x, me.y, view.handoff.qb.x + f.x * away, view.handoff.qb.y + f.y, ir.handoff.qbFakeEffort);
          return len2(view.handoff.qb.x + f.x * away - me.x, view.handoff.qb.y + f.y - me.y) < ir.handoff.qbFakeStopYards ? STILL : fake;
        }
        if (me.position === "RB") {
          if (view.ball.handoffTick === null && carrier !== null && carrier.position === "QB") {
            // Timed to meet the mesh at the handoff tick at speed: he holds (at meshMinEffort) until
            // a full-effort start from here arrives on time (accelerating, he averages about
            // meshStartShare of meshSpeed), then goes.
            const left = (view.handoff.tick - view.tick) * view.tickMs * 0.001;
            const d = len2(view.handoff.rb.x - me.x, view.handoff.rb.y - me.y);
            const effort = left <= 0 || d >= left * ir.handoff.meshSpeed * ir.handoff.meshStartShare ? 1 : ir.handoff.meshMinEffort;
            return toward(me.x, me.y, view.handoff.rb.x, view.handoff.rb.y, effort);
          }
          return carrier === null ? STILL : toward(me.x, me.y, carrier.x, carrier.y + ir.offense.leadBlockYards, 1);
        }
        return block(view);
      }
      if (carrier === null) return STILL;
      if (me.engagedWith !== null) {
        // Held: fight to shed, leaning toward the ball; grab the carrier if he is in reach.
        const lean = toward(me.x, me.y, carrier.x, carrier.y, 1);
        if (len2(carrier.x - me.x, carrier.y - me.y) <= ir.tackle.radiusYards) return { move: lean.move, action: "tackle", target: carrier.id };
        return { move: lean.move, action: "shed", target: me.engagedWith };
      }
      // The read: the handoff, or the quarterback keeping (whichever comes first), so the defense
      // chases whoever carries the ball even when the mesh never happens.
      const keep = view.handoff.tick + ir.handoff.keepAfterTicks;
      const read = view.ball.handoffTick === null ? keep : Math.min(view.ball.handoffTick, keep);
      if (view.tick * view.tickMs >= read * view.tickMs + me.reactionMs) return pursue(view, carrier);
      // Before his read a lineman attacks his gap, straight ahead to just across the line.
      if (me.position === "DL") return toward(me.x, me.y, me.x, ir.defense.dlGapYards, 1);
      if (me.position === "LB") return { move: { x: 0, y: -ir.defense.lbStepEffort }, action: null, target: null };
      return { move: { x: 0, y: ir.defense.dbBackpedalEffort }, action: null, target: null };
    },
  };
}
