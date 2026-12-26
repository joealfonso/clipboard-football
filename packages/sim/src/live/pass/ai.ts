// The deep pass AI (designed). One decision for one player from his PassView, no Rng and no memory of
// its own: anything he is slow to notice he reads from view.pass.past, a reaction time ago, and
// carries forward at the speed he saw. So a receiver's break, a beaten block and a throw each reach a
// defender (or the quarterback) late by that man's own reaction.
//
// Once a receiver has caught the ball the inside run's AI takes over for the carrier and the defense
// (../ai.ts): the same open-field running, cuts, pursuit angles and tackles.

import { createAiController } from "../ai";
import { len2, tableAt } from "../math";
import type { Intent, LiveData, LivePoint, PlayerId } from "../types";
import { flightTicks, secondsDownTo } from "./ball";
import { along, nextPoint } from "./routes";
import type { LivePassData, PassController, PassIntent, PassJob, PassRead, PassView, ThrowKind } from "./types";

const STILL: Intent = { move: { x: 0, y: 0 }, action: null, target: null };

interface Seen {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

export function createPassAi(live: LiveData, d: LivePassData): PassController {
  const ir = live.insideRun;
  const run = createAiController(live);
  const cov = d.coverage;
  const topOf = (position: string): number => ir.ratings.topSpeed.byPosition[position] ?? 0;

  const go = (v: PassView, x: number, y: number, effort: number, action: Intent["action"] = null, target: PlayerId | null = null): Intent => {
    const dx = x - v.self.x;
    const dy = y - v.self.y;
    const l = len2(dx, dy);
    return l === 0 ? { move: { x: 0, y: 0 }, action, target } : { move: { x: (dx / l) * effort, y: (dy / l) * effort }, action, target };
  };
  /** Toward a spot, easing in over the last yard and a half. */
  const settle = (v: PassView, x: number, y: number, effort: number): Intent => go(v, x, y, effort * Math.min(1, len2(x - v.self.x, y - v.self.y) / ir.handoff.arriveYards));

  const lag = (v: PassView): number => Math.max(1, Math.floor(v.self.reactionMs / v.tickMs + 0.5));
  /** Player i as this man has taken him in: where he was a reaction ago, carried forward at that speed. */
  const seen = (v: PassView, i: number): Seen => {
    const back = Math.min(v.tick, lag(v));
    const f = v.pass.past[v.tick - back];
    const p = v.players[i] as PassView["players"][number];
    if (f === undefined) return p;
    const s = (back * v.tickMs) / 1000;
    const vx = f[4 * i + 2] as number;
    const vy = f[4 * i + 3] as number;
    return { x: (f[4 * i] as number) + vx * s, y: (f[4 * i + 1] as number) + vy * s, vx, vy };
  };
  const indexOf = (v: PassView, id: PlayerId | null): number => (id === null ? -1 : v.players.findIndex((p) => p.id === id));

  /** The throw has been in the air at least this man's reaction. */
  const sawThrow = (v: PassView): boolean => v.pass.ball.thrownTick !== null && (v.tick - v.pass.ball.thrownTick) * v.tickMs >= v.self.reactionMs;
  /** Where and when the ball comes down to catch height, judged from its flight. */
  const landing = (v: PassView): { x: number; y: number; seconds: number } => {
    const b = v.pass.ball;
    const seconds = secondsDownTo(d.ball.gravity, b.z, b.vz, d.ball.catchHeight);
    return { x: v.ball.x + b.vx * seconds, y: v.ball.y + b.vy * seconds, seconds };
  };

  // ---------------------------------------------------------------- the quarterback

  interface Look {
    readonly read: PassRead;
    readonly at: LivePoint;
    readonly room: number;
  }

  /** Where a throw to this receiver would meet him, and how much room he would have there. */
  const look = (v: PassView, read: PassRead, lead: number): Look | null => {
    const i = indexOf(v, read.id);
    if (i < 0) return null;
    const r = seen(v, i);
    const windup = d.qb.windupTicks * v.tickMs * 0.001;
    const speed = topOf((v.players[i] as PassView["players"][number]).position) * d.routes.pace;
    let at: LivePoint = r;
    let air = 0;
    for (let k = 0; k < 5; k++) {
      air = flightTicks(d, len2(at.x - v.self.x, at.y - v.self.y), v.tickMs / 1000) * v.tickMs * 0.001;
      at = along(read.points, r.x, r.y, speed * (air + windup) + lead, d.routes.turnYards, len2);
    }
    const chase = Math.max(0, windup + air - d.qb.assumedReactionMs / 1000);
    let room = Infinity;
    for (let j = 0; j < v.players.length; j++) {
      const p = v.players[j] as PassView["players"][number];
      if (p.side === "O" || p.engaged || p.position === "DL") continue;
      const s = seen(v, j);
      room = Math.min(room, len2(s.x - at.x, s.y - at.y) - topOf(p.position) * chase);
    }
    return { read, at, room };
  };

  const throwTo = (l: Look, kind: ThrowKind, move: Intent["move"]): PassIntent => ({ move, action: null, target: null, throw: { target: l.read.id, x: l.at.x, y: l.at.y, kind } });

  const passer = (v: PassView, job: PassJob & { kind: "passer" }): PassIntent => {
    const q = d.qb;
    if (v.pass.ball.state === "snap") return STILL;
    if (v.pass.ball.state !== "held" || !v.self.hasBall) return STILL;
    const ms = v.tick * v.tickMs;
    // The nearest free rusher he can see.
    let rx = 0;
    let ry = 0;
    let rush = Infinity;
    for (let j = 0; j < v.players.length; j++) {
      const p = v.players[j] as PassView["players"][number];
      if (p.side === "O" || p.engaged) continue;
      const s = seen(v, j);
      if (s.y < v.self.y - q.blindYards) continue;
      const l = len2(s.x - v.self.x, s.y - v.self.y);
      if (l < rush) {
        rush = l;
        rx = s.x - v.self.x;
        ry = s.y - v.self.y;
      }
    }
    const hurried = rush <= q.hurryYards;
    // Set up: drop, then step up; slide away from a rusher who is on him.
    let move = settle(v, 0, job.dropY, q.dropEffort).move;
    if (ms >= q.readFromMs - 400) move = settle(v, v.self.x, job.dropY + q.hitchYards, q.hitchEffort).move;
    if (hurried && rush > 0) {
      const side = rx > 0 ? -1 : 1;
      const mx = side * Math.abs(ry) - rx * 0.4;
      const my = Math.abs(rx) - ry * 0.4;
      const l = len2(mx, my);
      if (l > 0) move = { x: (mx / l) * q.escapeEffort, y: (my / l) * q.escapeEffort };
    }
    const none: PassIntent = { move, action: null, target: null };
    if (ms < q.readFromMs && !hurried) return none;
    const deep = job.reads.map((r) => look(v, r, q.leadYards)).filter((l): l is Look => l !== null && l.at.y >= q.minDeepYards);
    const best = deep.reduce<Look | null>((b, l) => (b === null || l.room > b.room ? l : b), null);
    if (hurried) {
      if (best !== null && best.room >= q.hurryMargin) return throwTo(best, "deep", move);
      const o = look(v, job.outlet, 0);
      if (o !== null && o.room >= q.hurryMargin) return throwTo(o, "outlet", move);
      if (ms < q.readFromMs) return none;
      return away(v, move);
    }
    // In rhythm: the receiver whose turn it is, or one he has already looked at.
    const turn = Math.min(job.reads.length - 1, Math.floor((ms - q.readFromMs) / q.readMs));
    const need = tableAt(q.openBySeconds, ms / 1000);
    let pick: Look | null = null;
    for (let k = 0; k <= turn; k++) {
      const l = deep.find((x) => x.read.id === job.reads[k]?.id);
      if (l !== undefined && l.room >= need && (pick === null || l.room > pick.room)) pick = l;
    }
    if (pick !== null) return throwTo(pick, "deep", move);
    if (ms >= q.checkdownFromMs) {
      const o = look(v, job.outlet, 0);
      if (o !== null && o.room >= q.outletMargin) return throwTo(o, "outlet", move);
    }
    return ms >= q.giveUpMs ? away(v, move) : none;
  };

  /** Over the nearer sideline, past the line. */
  const away = (v: PassView, move: Intent["move"]): PassIntent => ({ move, action: null, target: null, throw: { target: null, x: (v.self.x < 0 ? -1 : 1) * (v.sidelineX + 4), y: Math.max(4, v.self.y + d.qb.awayYards), kind: "away" } });

  // ---------------------------------------------------------------- the offense

  const route = (v: PassView, points: readonly LivePoint[]): Intent => {
    const k = nextPoint(points, v.self.x, v.self.y, d.routes.turnYards);
    const p = points[k];
    // Done: he drifts back toward the quarterback to stay open.
    if (p === undefined) return go(v, v.self.x * 0.5, v.self.y - 3, d.routes.settleEffort);
    // Eases into the last point of a route that ends.
    const last = k === points.length - 1;
    return last ? settle(v, p.x, p.y, d.routes.pace) : go(v, p.x, p.y, d.routes.pace);
  };

  /** Runs under the ball: as fast as it takes to be there when it is. */
  const track = (v: PassView, x: number, y: number, seconds: number): Intent => {
    const l = len2(x - v.self.x, y - v.self.y);
    if (l < 0.3) return go(v, x, y, 0.15);
    const need = l / Math.max(0.05, seconds) / topOf(v.self.position);
    return go(v, x, y, Math.min(1, need * 1.08));
  };

  const protect = (v: PassView, target: PlayerId | null): Intent => {
    if (v.self.engagedWith !== null) return { move: { x: 0, y: 0 }, action: "engage", target: v.self.engagedWith };
    if ((v.self.cooldowns.engage ?? 0) > 0) return STILL;
    const qb = v.players.find((p) => p.side === "O" && p.position === "QB") as PassView["players"][number];
    let j = indexOf(v, target);
    if (j >= 0 && (v.players[j] as PassView["players"][number]).engaged) j = -1;
    // Nobody of his own: the free rusher nearest the quarterback, else help on the nearest block.
    if (j < 0) {
      let bd = Infinity;
      v.players.forEach((p, i) => {
        if (p.side === "O" || p.y > 3.5 || (p.position !== "DL" && p.vy > -1)) return;
        const l = len2(p.x - v.self.x, p.y - v.self.y) + (p.engaged ? 4 : 0);
        if (l < bd) {
          bd = l;
          j = i;
        }
      });
    }
    if (j < 0) return settle(v, v.self.x, d.protect.lineY - 1, 0.4);
    const r = v.players[j] as PassView["players"][number];
    const dx = qb.x - r.x;
    const dy = qb.y - r.y;
    const l = len2(dx, dy);
    const k = l === 0 ? 0 : Math.min(1, d.protect.setYards / l);
    const spot = settle(v, r.x + dx * k, Math.min(d.protect.lineY, r.y + dy * k), d.protect.effort);
    return { ...spot, action: "engage", target: r.id };
  };

  /** After a catch a teammate without the ball runs with the carrier and gets in the way of the nearest defender. */
  const escort = (v: PassView, c: PassView["players"][number]): Intent => {
    if (v.self.engagedWith !== null) return { move: { x: 0, y: 0 }, action: "engage", target: v.self.engagedWith };
    if (v.self.position === "OL" || v.self.position === "QB") return go(v, c.x, c.y, 0.35);
    let near: PassView["players"][number] | null = null;
    let bd = 5;
    for (const p of v.players) {
      if (p.side === "O" || p.engaged || p.y < v.self.y - 1) continue;
      const l = len2(p.x - v.self.x, p.y - v.self.y);
      if (l < bd) {
        bd = l;
        near = p;
      }
    }
    if (near !== null) return go(v, near.x, near.y, 0.8, "engage", near.id);
    return go(v, c.x + (v.self.x < c.x ? -2 : 2), c.y + 3, 0.75);
  };

  const offense = (v: PassView, job: PassJob): Intent => {
    const b = v.pass.ball;
    if (b.state === "loose") return go(v, v.self.x + v.self.hx, v.self.y + v.self.hy, 0.2);
    if (b.intercepted) {
      if (v.self.engagedWith !== null) return STILL;
      const c = v.players.find((p) => p.hasBall);
      if (c === undefined) return STILL;
      const s = Math.min(1, len2(c.x - v.self.x, c.y - v.self.y) / 12);
      return go(v, c.x + c.vx * s, c.y + c.vy * s, 1);
    }
    if (b.thrownTick !== null && b.state === "held") {
      const c = v.players.find((p) => p.hasBall);
      return c === undefined ? STILL : escort(v, c);
    }
    if (job.kind === "protect") return protect(v, job.target);
    if (job.kind !== "route") return STILL;
    if (b.state === "air" && sawThrow(v)) {
      const at = landing(v);
      const l = len2(at.x - v.self.x, at.y - v.self.y);
      // His ball if he can be there: the others look back and run on.
      if (l <= topOf(v.self.position) * (at.seconds + 0.35) + d.catch.reachYards && Math.abs(at.x) < v.sidelineX + 1) return track(v, at.x, at.y, at.seconds);
    }
    return route(v, job.points);
  };

  // ---------------------------------------------------------------- the defense

  const rush = (v: PassView): Intent => {
    const q = v.players.find((p) => p.side === "O" && p.position === "QB") as PassView["players"][number];
    const l = len2(q.x - v.self.x, q.y - v.self.y);
    if (v.self.engagedWith !== null) {
      const it = go(v, q.x, q.y, 1);
      return l <= ir.tackle.radiusYards ? { ...it, action: "tackle", target: q.id } : { ...it, action: "shed", target: v.self.engagedWith };
    }
    const s = Math.min(0.35, l / 12);
    return go(v, q.x + q.vx * s, q.y + q.vy * s, 1, "tackle", q.id);
  };

  /** Stays between his receiver and the goal line while he can, then turns and runs with him. */
  const man = (v: PassView, target: PlayerId): Intent => {
    const i = indexOf(v, target);
    const r = seen(v, i);
    const gap = v.self.y - r.y;
    if (gap > cov.turnGapYards && r.vy >= 0) {
      const dx = Math.max(-1, Math.min(1, r.x - v.self.x));
      const effort = tableAt(cov.pedalByGap, gap);
      const l = len2(dx * 0.6, 1);
      return { move: { x: ((dx * 0.6) / l) * effort, y: effort / l }, action: null, target: null };
    }
    const inside = r.x > 0 ? -1 : 1;
    const tx = r.x + r.vx * cov.manLeadSeconds + inside * cov.manInsideYards;
    const ty = r.y + r.vy * cov.manLeadSeconds;
    // Running, he aims ahead along the receiver's line, so he runs beside him, not at his heels.
    const far = 0.35;
    return go(v, tx + r.vx * far, ty + r.vy * far, 1);
  };

  const deep = (v: PassView, x: number, width: number): Intent => {
    let bestY = -Infinity;
    let bx = x;
    v.players.forEach((p, i) => {
      if (p.side === "X" || (p.position !== "WR" && p.position !== "TE" && p.position !== "RB")) return;
      const r = seen(v, i);
      if (r.y < cov.threatFromYards || Math.abs(r.x + r.vx * 0.3 - x) > width / 2) return;
      if (r.y > bestY) {
        bestY = r.y;
        bx = r.x + r.vx * 0.3;
      }
    });
    const ty = Math.min(v.goalLineY + 8, Math.max(cov.deepStartYards, bestY + cov.deepCushionYards));
    const tx = x + (bx - x) * cov.deepShade;
    return settle(v, tx, ty, 1);
  };

  const zone = (v: PassView, x: number, y: number, width: number): Intent => {
    let near = -1;
    let bd = Infinity;
    v.players.forEach((p, i) => {
      if (p.side === "X" || (p.position !== "WR" && p.position !== "TE" && p.position !== "RB")) return;
      const r = seen(v, i);
      const l = len2(r.x - x, r.y - y);
      if (l < bd) {
        bd = l;
        near = i;
      }
    });
    if (near < 0) return settle(v, x, y, cov.zoneEffort);
    const r = seen(v, near);
    if (bd > cov.zoneMatchYards || Math.abs(r.x - x) > width / 2 + 1) {
      const lean = (d0: number, most: number): number => Math.max(-most, Math.min(most, d0 * cov.zoneLean));
      return settle(v, x + lean(r.x - x, width / 2), y + lean(r.y - y, 3), cov.zoneEffort);
    }
    return settle(v, r.x + r.vx * 0.2, Math.max(r.y + 1.5, y - 3), 1);
  };

  const defense = (v: PassView, job: PassJob): Intent => {
    const b = v.pass.ball;
    if (b.state === "loose") return go(v, v.self.x + v.self.hx, v.self.y + v.self.hy, 0.2);
    if (b.intercepted) {
      const c = v.players.find((p) => p.hasBall);
      if (c === undefined) return STILL;
      if (c.id === v.self.id) return returnIt(v);
      return go(v, c.x + (v.self.x < c.x ? -3 : 3), c.y - 4, 0.8);
    }
    if (b.state === "held" && b.thrownTick !== null) return run.decide(v);
    if (b.state === "air" && sawThrow(v)) {
      if (v.self.engagedWith !== null) return STILL;
      const at = landing(v);
      const l = len2(at.x - v.self.x, at.y - v.self.y);
      const late = l / topOf(v.self.position) - at.seconds;
      const mine = job.kind === "man" || late <= cov.breakSpare;
      if (Math.abs(at.x) > v.sidelineX + 1) return go(v, at.x, at.y, 0.4);
      if (mine && v.self.position !== "DL") return late < -0.4 ? track(v, at.x, at.y + 0.8, at.seconds) : go(v, at.x, at.y, cov.ballEffort);
      return go(v, at.x, at.y, v.self.position === "DL" ? 0.6 : cov.rallyEffort);
    }
    if (job.kind === "rush") return b.state === "air" ? go(v, v.self.x + v.self.hx, v.self.y + v.self.hy, 0.3) : rush(v);
    if (job.kind === "man") return man(v, job.target);
    if (job.kind === "deep") return deep(v, job.x, job.width);
    if (job.kind === "zone") return zone(v, job.x, job.y, job.width);
    return STILL;
  };

  /** Home, away from whoever is in front of him. */
  const returnIt = (v: PassView): Intent => {
    let dx = 0;
    for (const p of v.players) {
      if (p.side === "X") continue;
      const ax = v.self.x - p.x;
      const ay = v.self.y - p.y;
      const l = len2(ax, ay);
      if (l === 0 || l >= d.return.avoidYards || ay < -1) continue;
      dx += (ax / l) * (1 - l / d.return.avoidYards) * 1.5;
    }
    const room = v.sidelineX - Math.abs(v.self.x);
    if (room < 4) dx += (v.self.x > 0 ? -1 : 1) * (1 - room / 4);
    dx = Math.max(-1.2, Math.min(1.2, dx));
    const l = len2(dx, 1);
    return { move: { x: dx / l, y: -1 / l }, action: null, target: null };
  };

  return {
    decide(v) {
      const job = v.pass.job;
      if (v.self.side === "X") return defense(v, job);
      const b = v.pass.ball;
      if (v.self.hasBall && b.state === "held" && b.thrownTick !== null) return run.decide(v);
      if (job.kind === "passer" && b.thrownTick === null) return passer(v, job);
      return offense(v, job);
    },
  };
}
