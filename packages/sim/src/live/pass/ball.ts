// The ball's flight: a straight line across the ground and a parabola in height. Used by the sim to
// move it, by the quarterback to judge a throw, and by the players to judge where it comes down.

import { sqrtN, tableAt } from "../math";
import type { LivePassData } from "./types";

export interface Flight {
  readonly x0: number;
  readonly y0: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly ticks: number;
}

/** Whole ticks a throw of `yards` is in the air. */
export function flightTicks(d: LivePassData, yards: number, dt: number): number {
  return Math.max(3, Math.floor(tableAt(d.ball.secondsByYards, yards) / dt + 0.5));
}

/** The throw from (x0, y0) that reaches catch height at (x, y) after `ticks`. */
export function flightTo(d: LivePassData, x0: number, y0: number, x: number, y: number, ticks: number, dt: number): Flight {
  const t = ticks * dt;
  const b = d.ball;
  return { x0, y0, vx: (x - x0) / t, vy: (y - y0) / t, vz: (b.catchHeight - b.releaseHeight) / t + 0.5 * b.gravity * t, ticks };
}

/** Seconds until a ball at height z rising at vz is down to height h, 0 when it already is. */
export function secondsDownTo(gravity: number, z: number, vz: number, h: number): number {
  const s = vz * vz + 2 * gravity * (z - h);
  return s <= 0 ? 0 : Math.max(0, (vz + sqrtN(s)) / gravity);
}
