// The AI controller (designed): scripted assignments. The quarterback and the back meet at the
// formation's mesh spots; after his reaction the back reads the lanes (A and B gaps each side, a
// bounce each side) by open space and runs the best one until he is close to the line, then runs
// downhill away from defenders, cutting away from a free defender who closes in front of him.
// Linemen and tight ends engage the defender they were given, receivers stalk a defensive back.
// Defensive linemen attack their gap, linebackers step up and defensive backs backpedal until their
// reaction to the handoff (or to the quarterback keeping), then everyone pursues the carrier and
// asks to tackle him; a blocked defender works toward the carrier and asks to shed when he is near.
// It reads only the PlayerView and the data and draws no randomness (spec, The manual-mode seam).

import { len2, sqrtN } from "./math";
import type { Controller, Intent, LiveAimLane, LiveData, PlayerView, SeenPlayer } from "./types";

const STILL: Intent = { move: { x: 0, y: 0 }, action: null, target: null };

function toward(fromX: number, fromY: number, toX: number, toY: number, effort: number, action: Intent["action"] = null, target: string | null = null): Intent {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const l = len2(dx, dy);
  if (l === 0) return { move: { x: 0, y: 0 }, action, target };
  return { move: { x: (dx / l) * effort, y: (dy / l) * effort }, action, target };
}

function find(view: PlayerView, id: string | null): SeenPlayer | null {
  if (id === null) return null;
  for (const p of view.players) if (p.id === id) return p;
  return null;
}

export function createAiController(data: LiveData): Controller {
  const ir = data.insideRun;
  const arrive = ir.handoff.arriveYards;

  /** Toward a spot, slowing inside arriveYards. */
  const goTo = (me: SeenPlayer, tx: number, ty: number): Intent => {
    const l = len2(tx - me.x, ty - me.y);
    return toward(me.x, me.y, tx, ty, Math.min(1, l / arrive));
  };

  const lanes = Object.keys(ir.lanes.aim) as LiveAimLane[];
  const rd = ir.read;
  const cut = ir.cut;

  /** The aiming x of the lane with the best score: open space at the lane, less the sideways run to it, plus the designed lane's bonus and the bonus for the lane he is heading to. */
  const readLane = (view: PlayerView): number => {
    const me = view.self;
    const near = (to: number): LiveAimLane => {
      let best = lanes[0] as LiveAimLane;
      for (const l of lanes) if (Math.abs(ir.lanes.aim[l] - to) < Math.abs(ir.lanes.aim[best] - to)) best = l;
      return best;
    };
    const designed = near(view.handoff.laneX);
    const heading = near(me.x + me.vx * rd.stickSeconds);
    let bestX = view.handoff.laneX;
    let bestScore = -Infinity;
    for (const l of lanes) {
      const lx = ir.lanes.aim[l];
      let open = rd.openCapYards;
      for (const p of view.players) {
        if (p.side === "O") continue;
        const d = len2(p.x - lx, p.y - rd.pointYards) * (p.engaged ? rd.engagedFactor : 1);
        if (d < open) open = d;
      }
      let score = open - rd.lateralCost * Math.abs(lx - me.x);
      if (l === designed) score += rd.designBonusYards;
      if (l === heading) score += rd.stickYards;
      if (score > bestScore) {
        bestScore = score;
        bestX = lx;
      }
    }
    return bestX;
  };

  /** A cut away from the nearest free defender closing in front of him, or null. */
  const cutAway = (view: PlayerView): Intent | null => {
    const me = view.self;
    if ((me.cooldowns.cut ?? 0) > 0 || len2(me.vx, me.vy) < cut.minSpeed) return null;
    let from: SeenPlayer | null = null;
    let fromD = cut.triggerYards;
    for (const p of view.players) {
      if (p.side === "O" || p.engaged) continue;
      const dx = p.x - me.x;
      const dy = p.y - me.y;
      if (dy < 0 || Math.abs(dx) > cut.laneHalfWidthYards) continue;
      const d = len2(dx, dy);
      if (d <= fromD) {
        from = p;
        fromD = d;
      }
    }
    if (from === null) return null;
    const side = me.x >= from.x ? 1 : -1;
    const l = len2(cut.lateral, cut.forward);
    return { move: { x: (side * cut.lateral) / l, y: cut.forward / l }, action: "cut", target: from.id };
  };

  const carry = (view: PlayerView): Intent => {
    const me = view.self;
    const c = ir.carrier;
    const cutting = cutAway(view);
    if (cutting !== null) return cutting;
    // In the backfield the back runs the designed lane until his read, then the lane he reads, until he is commitYards from the line.
    let aimX = me.x;
    if (me.position === "RB" && me.y < -rd.commitYards) {
      const since = view.ball.handoffTick === null ? -1 : (view.tick - view.ball.handoffTick) * view.tickMs;
      aimX = since >= me.reactionMs ? readLane(view) : view.handoff.laneX;
    }
    let dx = aimX - me.x;
    let dy = c.aimYards;
    const l0 = len2(dx, dy);
    dx /= l0;
    dy /= l0;
    // Away from defenders near and not behind him.
    for (const p of view.players) {
      if (p.side === "O") continue;
      const ax = me.x - p.x;
      const ay = me.y - p.y;
      if (ay > c.avoidBehindYards) continue;
      const d = len2(ax, ay);
      if (d >= c.avoidYards || d === 0) continue;
      const wgt = ((p.engaged ? rd.engagedAvoidShare : 1) * c.avoidWeight * (1 - d / c.avoidYards)) / d;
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
    if (uy < c.minForward) {
      uy = c.minForward;
      ux = (ux < 0 ? -1 : 1) * sqrtN(1 - uy * uy);
    }
    return { move: { x: ux, y: uy }, action: null, target: null };
  };

  const pursue = (view: PlayerView, carrier: SeenPlayer): Intent => {
    const me = view.self;
    // Further away, he aims further ahead (a pursuit angle), up to leadMaxSeconds.
    const df = ir.defense;
    const lead = Math.min(df.leadMaxSeconds, df.leadSeconds + df.leadPerYard * len2(carrier.x - me.x, carrier.y - me.y));
    return toward(me.x, me.y, carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead, 1, "tackle", carrier.id);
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
          if (view.ball.handoffTick === null && carrier !== null && carrier.position === "QB") return goTo(me, view.handoff.rb.x, view.handoff.rb.y);
          return carrier === null ? STILL : toward(me.x, me.y, carrier.x, carrier.y + ir.offense.leadBlockYards, 1);
        }
        const target = find(view, view.assignment.target);
        if (target === null) return STILL;
        if (me.position === "WR") {
          const d = len2(target.x - me.x, target.y - me.y);
          return toward(me.x, me.y, target.x, target.y, d > ir.offense.stalkStopYards ? 1 : ir.offense.stalkEffort, "engage", target.id);
        }
        return toward(me.x, me.y, target.x, target.y, 1, "engage", target.id);
      }
      if (carrier === null) return STILL;
      // The read: the handoff, or the quarterback keeping (whichever comes first), so the defense
      // chases whoever carries the ball even when the mesh never happens.
      const keep = view.handoff.tick + ir.handoff.keepAfterTicks;
      const read = view.ball.handoffTick === null ? keep : Math.min(view.ball.handoffTick, keep);
      if (view.tick * view.tickMs >= read * view.tickMs + me.reactionMs) {
        const chase = pursue(view, carrier);
        if (!me.engaged) return chase;
        // Blocked: work toward the carrier, tackle him if he is in reach, shed when he is near.
        const d = len2(carrier.x - me.x, carrier.y - me.y);
        if (d <= ir.tackle.radiusYards) return chase;
        return { move: chase.move, action: d <= ir.defense.shedReachYards ? "shed" : null, target: null };
      }
      // Before his read a lineman attacks his gap, straight ahead to just across the line.
      if (me.position === "DL") return toward(me.x, me.y, me.x, ir.defense.dlGapYards, 1);
      if (me.position === "LB") return { move: { x: 0, y: -ir.defense.lbStepEffort }, action: null, target: null };
      return { move: { x: 0, y: ir.defense.dbBackpedalEffort }, action: null, target: null };
    },
  };
}
