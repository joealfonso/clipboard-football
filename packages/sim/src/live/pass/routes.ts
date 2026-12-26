// Where a route goes next from any spot on it. No memory: the leg is the one he is nearest to.

import type { LivePoint } from "../types";

/** The index of the point he is heading for (points[0] is his spot at the snap); the length when he is done. */
export function nextPoint(points: readonly LivePoint[], x: number, y: number, turnYards: number): number {
  let leg = 1;
  let best = Infinity;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1] as LivePoint;
    const b = points[k] as LivePoint;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const u = l2 === 0 ? 1 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    const ox = x - a.x - dx * u;
    const oy = y - a.y - dy * u;
    const d2 = ox * ox + oy * oy;
    if (d2 <= best + 1e-9) {
      best = d2;
      leg = k;
    }
  }
  const end = points[leg] as LivePoint;
  const dx = end.x - x;
  const dy = end.y - y;
  return dx * dx + dy * dy <= turnYards * turnYards ? leg + 1 : leg;
}

/** Where a runner on the route at (x, y) is after `yards` more of it. He stops at its end. */
export function along(points: readonly LivePoint[], x: number, y: number, yards: number, turnYards: number, len: (x: number, y: number) => number): LivePoint {
  let k = nextPoint(points, x, y, turnYards);
  let left = yards;
  let px = x;
  let py = y;
  for (; k < points.length; k++) {
    const b = points[k] as LivePoint;
    const l = len(b.x - px, b.y - py);
    if (l >= left) return l === 0 ? { x: px, y: py } : { x: px + ((b.x - px) * left) / l, y: py + ((b.y - py) * left) / l };
    left -= l;
    px = b.x;
    py = b.y;
  }
  return { x: px, y: py };
}
