// The drawn reach of an O and an X at a given mark size, measured by drawing them (test helper).
// Expected label and ring positions are derived from DESIGN.md's rule and these measurements, never
// from the app's own geometry helpers.

import { drawFrame, viewOf } from "../src/ui/field";
import { layoutFor } from "../src/ui/layout";
import { at } from "../src/ui/motion";
import type { Timeline } from "../src/ui/timeline";
import { recorder, strokeReach, type Pt } from "./canvas-recorder";

export function drawnReach(tl: Timeline, side: "O" | "X", markPx: number): { radial: number; vertical: number } {
  const L = layoutFor(1280, 720);
  const v = { ...viewOf(L, tl.los + 30), markPx };
  const r = recorder();
  drawFrame(r.g, v, tl, tl.snapAt, { numbers: {}, ratings: {}, labelContent: "rating", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1 });
  const mk = tl.marks.find((m) => m.side === side);
  if (mk === undefined) throw new Error(`no ${side} mark`);
  const p = at(mk.keys, tl.snapAt);
  const c: Pt = [v.ox + (1 + p.x) * v.s, (v.cameraY - p.y) * v.s];
  const near = (q: Pt): boolean => Math.hypot(q[0] - c[0], q[1] - c[1]) < 0.5;
  const outline = r.ops.find(
    (o) =>
      o.op === "stroke" &&
      o.width === 5 &&
      o.alpha === 1 &&
      (side === "O"
        ? o.subs.length === 1 && o.subs[0]?.round?.full === true && near([o.subs[0].round.cx, o.subs[0].round.cy])
        : o.subs.length === 2 && o.subs.every((s) => s.pts.length === 2 && near([(s.pts[0]![0] + s.pts[1]![0]) / 2, (s.pts[0]![1] + s.pts[1]![1]) / 2]))),
  );
  if (outline === undefined) throw new Error(`no 5 px outline on the ${side}`);
  return strokeReach(outline, c, side === "O");
}
