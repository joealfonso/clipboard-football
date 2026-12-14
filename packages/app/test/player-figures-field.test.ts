// Engineer's tests for the pixel players on the field (docs/specs/m2-8bit-players.md, P8B5 to P8B8,
// P8B20's drawing, P8B23, P8B24, P8B26's frames and P8B34). A recording 2D context with a transform stack,
// and an injected canvas factory. test-writer's spec tests are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BALL_HELD_FADE_MS, ballHeldDropPx, ballHeldShare, drawFrame, figureSizePx, figureWidthPx, NEUTRAL_INK, pipCenter, viewOf, type FieldInk, type FrameOpts, type View } from "../src/ui/field";
import { cameraAt, layoutFor, playStage } from "../src/ui/layout";
import { DOWN_GRID, PLAYER_GRIDS } from "../src/ui/playerGrids";
import { ATLAS_COLUMNS, ATLAS_ROWS, atlasPixels, BUILDS, buildOf, FigureAtlases, figureScale, gridWidth, resolvePalette, rgbaOf, type AtlasCanvas, type Pixels } from "../src/ui/sprites";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline } from "../src/ui/timeline";
import { poseAt, poseTrackFor } from "../src/ui/poses";
import { COLOR, SHADOW, teamInk } from "../src/ui/tokens";
import type { PlayEvent } from "../src/engine/types";
import { ALL_FIXTURES, COMPLETE, INTERCEPTION, KICKOFF_RETURN, PUNT_RETURNED, RUN, SACK, TOUCHDOWN } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };

// ---------------------------------------------------------------- a recording context with a transform stack

type M6 = [number, number, number, number, number, number];
interface Op {
  readonly op: string;
  readonly args: readonly unknown[];
  readonly transform: M6;
  readonly smoothing: boolean;
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly fillStyle: unknown;
}
function recorder(): { g: CanvasRenderingContext2D; ops: Op[]; state: () => { transform: M6; smoothing: boolean } } {
  const ops: Op[] = [];
  let st = { transform: [1, 0, 0, 1, 0, 0] as M6, imageSmoothingEnabled: true, shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", fillStyle: "#000000" as unknown, strokeStyle: "#000000" as unknown, globalAlpha: 1, lineWidth: 1, font: "10px sans-serif" };
  const stack: (typeof st)[] = [];
  const mul = (m: M6, n: M6): M6 => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const log = (op: string, args: unknown[]): void => void ops.push({ op, args, transform: [...st.transform] as M6, smoothing: st.imageSmoothingEnabled, shadowBlur: st.shadowBlur, shadowColor: st.shadowColor, fillStyle: st.fillStyle });
  const methods: Record<string, (...a: never[]) => unknown> = {
    save: () => void stack.push({ ...st, transform: [...st.transform] as M6 }),
    restore: () => {
      const s = stack.pop();
      if (s !== undefined) st = s;
    },
    setTransform: (...a: number[]) => void (st.transform = a.slice(0, 6) as M6),
    getTransform: () => ({ a: st.transform[0], b: st.transform[1], c: st.transform[2], d: st.transform[3], e: st.transform[4], f: st.transform[5] }),
    translate: (x: number, y: number) => void (st.transform = mul(st.transform, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (st.transform = mul(st.transform, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => void (st.transform = mul(st.transform, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    measureText: (s: string) => ({ width: s.length * 0.5 * Number(/(\d+(?:\.\d+)?)px/.exec(st.font)?.[1] ?? 10) }),
    setLineDash: () => undefined,
    getLineDash: () => [],
  };
  for (const op of ["drawImage", "arc", "ellipse", "roundRect", "rect", "fillText", "fill", "stroke", "fillRect", "strokeRect", "moveTo", "lineTo", "beginPath", "closePath", "clip", "clearRect"]) methods[op] = (...a: never[]) => log(op, a);
  const g = new Proxy({} as Record<string, unknown>, {
    get: (_t, p: string) => (p in methods ? methods[p] : (st as Record<string, unknown>)[p]),
    set: (_t, p: string, v: unknown) => {
      (st as Record<string, unknown>)[p] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops, state: () => ({ transform: [...st.transform] as M6, smoothing: st.imageSmoothingEnabled }) };
}

function recordingFactory(): { make: (w: number, h: number) => AtlasCanvas; made: AtlasCanvas[] } {
  const made: AtlasCanvas[] = [];
  return {
    made,
    make: (w, h) => {
      const c: AtlasCanvas = { width: w, height: h, getContext: () => ({ createImageData: (iw: number, ih: number) => ({ data: new Uint8ClampedArray(iw * ih * 4) }), putImageData: () => undefined }) };
      made.push(c);
      return c;
    },
  };
}

// ---------------------------------------------------------------- views and frames

const l = layoutFor(1280, 720, templates.field);
const viewAt = (los: number, markPx = l.markPx): View => ({ ...viewOf({ ...l, column: playStage(l, 1).column }, cameraAt(los, l.visibleYards, templates.field.losFromTop)), markPx });
const build = (ev = COMPLETE): Timeline => timeline({ event: ev, runoffSeconds: 0, human: "offense" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: l.s, markPx: l.markPx, motion });
const opts = (over: Partial<FrameOpts> = {}): FrameOpts => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, players: motion.players, figures: new FigureAtlases(recordingFactory().make), ...over });
const blits = (ops: Op[]): Op[] => ops.filter((o) => o.op === "drawImage");
const FIX = Object.entries(ALL_FIXTURES).map(([name, ev]) => ({ name, tl: build(ev) }));
const frameTimes = (tl: Timeline): number[] => [0, tl.setAt, (tl.setAt + tl.snapAt) / 2, tl.snapAt + 1, (tl.snapAt + tl.liveEnd) / 2, tl.liveEnd, tl.total].filter((t) => Number.isFinite(t));

describe("P8B5: every figure blit is a whole-number 1:1 drawImage under the identity transform, smoothing off, snapped to the device pixel", () => {
  it.each([1, 1.5, 2, 2.625, 3])("at bs %d", (bs) => {
    const tl = build(RUN);
    const v = viewAt(tl.los);
    const k = figureScale(v.markPx, bs);
    const r = recorder();
    r.g.setTransform(bs, 0, 0, bs, 0, 0);
    r.g.imageSmoothingEnabled = true;
    const before = r.state();
    const t = (tl.snapAt + tl.liveEnd) / 2;
    drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs }));
    expect(r.state()).toEqual(before);
    const bl = blits(r.ops);
    expect(bl).toHaveLength(tl.marks.length);
    const centers = tl.marks.map((m) => {
      const p = at(m.keys, t);
      return { x: v.ox + (1 + p.x) * v.s, y: (v.cameraY - p.y) * v.s, position: m.position };
    });
    let wide = 0;
    for (const b of bl) {
      const [, sx, sy, sw, sh, dx, dy, dw, dh] = b.args as number[];
      for (const n of [sx, sy, sw, sh, dx, dy, dw, dh]) expect(Number.isInteger(n)).toBe(true);
      // The cell is the build's width by 14, times k (bold pass: 16k for big, 14k for mid and slim).
      expect([16 * k, 14 * k]).toContain(sw);
      expect([sh, dw, dh]).toEqual([14 * k, sw, 14 * k]);
      if (sw === 16 * k) wide++;
      expect(b.transform).toEqual([1, 0, 0, 1, 0, 0]);
      expect(b.smoothing).toBe(false);
      // dx = round(cx * bs) - (width / 2)k for one of the players of that build (each blit matches one).
      expect(centers.some((c) => gridWidth(buildOf(c.position)) * k === sw && dx === Math.round(c.x * bs) - (sw as number) / 2 && dy === Math.round(c.y * bs) - 7 * k)).toBe(true);
    }
    // The run fixture's linemen are big: 16k wide.
    expect(wide).toBe(tl.marks.filter((m) => buildOf(m.position) === "big").length);
    expect(wide).toBeGreaterThan(0);
  });
});

describe("P8B6: one figure per player, and drawFrame never draws a disc or an X", () => {
  it("on every fixture and phase, exactly one blit per mark, and no arc or stroke at the mark's center other than his rings", () => {
    for (const { name, tl } of FIX) {
      const v = viewAt(tl.los);
      for (const t of frameTimes(tl)) {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts());
        expect(blits(r.ops), `${name} ${t}`).toHaveLength(tl.marks.length);
        // drawMark's disc is an arc of radius markPx / 2 - 0.75 and its X a 3.5 px stroke: neither appears.
        const disc = r.ops.filter((o) => o.op === "arc" && Math.abs((o.args[2] as number) - (v.markPx / 2 - 0.75)) < 1e-9);
        expect(disc, `${name} ${t}`).toHaveLength(0);
      }
    }
  });
});

describe("P8B7: no shadow on the figures; the ball keeps shadow.mark", () => {
  it("no figure blit has a shadow blur or a shadow color other than transparent", () => {
    for (const { name, tl } of FIX) {
      const r = recorder();
      // A leftover shadow on the context must not reach the figures.
      r.g.shadowBlur = 9;
      r.g.shadowColor = "rgba(0, 0, 0, 0.4)";
      drawFrame(r.g, viewAt(tl.los), tl, tl.liveEnd, opts());
      for (const b of blits(r.ops)) {
        expect(b.shadowBlur, name).toBe(0);
        expect(b.shadowColor, name).toBe("rgba(0, 0, 0, 0)");
      }
      const ball = r.ops.filter((o) => o.op === "ellipse");
      expect(ball.length).toBeGreaterThan(0);
      const fill = r.ops.indexOf(ball[ball.length - 1] as Op) + 1;
      expect(r.ops[fill]?.shadowBlur).toBe(SHADOW.mark.blur);
    }
  });
});

describe("P8B8: screen-y order, ties by playerId, each player's rings right after his own figure", () => {
  it("blits ascend in screen y; a ringed player's ring comes after his blit and before the next", () => {
    const tl = build(RUN);
    const v = viewAt(tl.los);
    const t = tl.total;
    const r = recorder();
    const bs = 2;
    drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs, focused: tl.marks[3]?.playerId ?? null }));
    // P8B8 as amended (lead 2026-12-14): after the snap the ball's holder (here the downed carrier at
    // the whistle) is the last blit, so the order is checked on the others; the holder is checked below.
    const all = blits(r.ops);
    const ys = all.slice(0, -1).map((b) => (b.args[6] as number));
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1] as number);
    const rb = tl.marks.find((m) => m.playerId === tl.holder);
    if (rb === undefined) throw new Error("RUN has a holder at the whistle");
    const q = at(rb.keys, t);
    const kk = figureScale(v.markPx, bs);
    expect(all.at(-1)?.args.slice(5, 7)).toEqual([Math.round((v.ox + (1 + q.x) * v.s) * bs) - (gridWidth(buildOf(rb.position)) / 2) * kk, Math.round((v.cameraY - q.y) * v.s * bs) - 7 * kk]);
    // Each ring on a player (carrier, focus) comes right after the last blit drawn at that player's spot, with no other blit between.
    // The hit ring has the same radius but sits on the ball's spot, after every figure, so it matches no blit.
    const k = figureScale(v.markPx, bs);
    const ringR = v.markPx / 2 + 6;
    const onPlayer = r.ops
      .map((o, i) => ({ o, i }))
      .filter(({ o }) => o.op === "arc" && Math.abs((o.args[2] as number) - ringR) < 1e-9)
      .map(({ o, i }) => {
        let blit = -1;
        for (let j = i - 1; j >= 0 && blit < 0; j--) {
          const b = r.ops[j] as Op;
          // Half the blit's own width (8k for big, 7k otherwise) and 7k down.
          if (b.op === "drawImage" && b.args[5] === Math.round((o.args[0] as number) * bs) - (b.args[7] as number) / 2 && b.args[6] === Math.round((o.args[1] as number) * bs) - 7 * k) blit = j;
        }
        return { i, blit };
      })
      .filter((ring) => ring.blit >= 0);
    expect(onPlayer.length).toBeGreaterThanOrEqual(2);
    for (const { i, blit } of onPlayer) {
      expect(i).toBeGreaterThan(blit);
      expect(r.ops.slice(blit + 1, i).some((o) => o.op === "drawImage")).toBe(false);
    }
  });
  it("ties go by playerId", () => {
    const tl = build(RUN);
    const same: Timeline = { ...tl, marks: tl.marks.slice(0, 4).map((m) => ({ ...m, keys: [{ t: 0, x: 10 + m.playerId.length, y: 40 }] })) };
    const r = recorder();
    const v = viewAt(40);
    drawFrame(r.g, v, same, 0, opts());
    const xs = blits(r.ops).map((b) => b.args[5] as number);
    const want = [...same.marks].sort((a, b) => (a.playerId < b.playerId ? -1 : 1)).map((m) => Math.round(v.ox + (1 + 10 + m.playerId.length) * v.s) - gridWidth(buildOf(m.position)) / 2);
    expect(xs).toEqual(want);
  });
});

describe("P8B20 (drawn): reduced motion and Skip draw the final frame's poses", () => {
  it("the final frame blits nobody from a run, engaged or throw column; the holder from the down row exactly when tl.down is present", () => {
    for (const { name, tl } of FIX) {
      const v = viewAt(tl.los);
      const r = recorder();
      drawFrame(r.g, v, tl, tl.total, opts());
      const cell = 14 * figureScale(v.markPx, 1);
      // A column is the blit's own cell width (16k for big).
      const cols = blits(r.ops).map((b) => ({ col: (b.args[1] as number) / (b.args[3] as number), row: ATLAS_ROWS[(b.args[2] as number) / cell] }));
      const downs = cols.filter((c) => c.row === "down").length;
      expect(downs, name).toBe(tl.down === undefined ? 0 : 1);
      for (const c of cols) if (c.row !== "down") expect(ATLAS_COLUMNS[c.col], name).toBe("pass");
    }
  });
});

describe("P8B23: every label goes through placeNumbers, off its own figure; unnamed labels off every other footprint (lead 2026-12-13)", () => {
  // Rewritten for P8B23 as the lead ruled it (2026-12-13, ruling 4): placeNumbers and DESIGN.md Spacing
  // are unchanged. A label never meets its own figure's drawn box, except one moved to the side of a big
  // figure, which may overlap that figure's sideways overflow by under 0.5 CSS px (the replaced strict
  // check). An unnamed label stays off every other mark's footprint circle. A named player's label always
  // draws; the frames where it meets another figure's box are counted and printed, not failed. bs 1.5 and
  // 2.625 are here for big linemen at the ratios where they overflow most.
  it.each([14, 23])("markPx %d, markLabels all, every phase and bs 1 to 3", (markPx) => {
    let namedOver = 0;
    let frames = 0;
    let sideOnBig = 0;
    for (const { name, tl } of FIX) {
      const numbers = Object.fromEntries(tl.marks.map((m, i) => [m.playerId, 10 + i]));
      const v = viewAt(tl.los, markPx);
      for (const bs of [1, 1.5, 2, 2.625, 3]) {
        const fh = figureSizePx(markPx, bs);
        for (const t of frameTimes(tl)) {
          frames++;
          const r = recorder();
          drawFrame(r.g, v, tl, t, opts({ numbers, markLabels: "all", pixelRatio: bs }));
          const players = new Map(
            tl.marks.map((m) => {
              const p = at(m.keys, t);
              const b = buildOf(m.position);
              return [numbers[m.playerId] as number, { id: m.playerId, big: b === "big", fw: figureWidthPx(markPx, bs, b), named: tl.involved.includes(m.playerId), cx: v.ox + (1 + p.x) * v.s, cy: (v.cameraY - p.y) * v.s }];
            }),
          );
          // A figure's drawn box, CSS px: its build's width by 14k / bs, centered on its spot.
          const boxOf = (f: { fw: number; cx: number; cy: number }) => ({ x0: f.cx - f.fw / 2, x1: f.cx + f.fw / 2, y0: f.cy - fh / 2, y1: f.cy + fh / 2 });
          const overlapX = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }): number =>
            a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6 ? Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) : -1;
          // A mark label is a tag pill (roundRect) followed two ops later by its number's fillText.
          const pills = r.ops.flatMap((o, i) => (o.op === "roundRect" && r.ops[i + 2]?.op === "fillText" && /^\d+$/.test(String(r.ops[i + 2]?.args[0])) ? [{ o, n: Number(r.ops[i + 2]?.args[0]) }] : []));
          expect(pills.length, `${name} ${t}`).toBeGreaterThan(0);
          let named = false;
          for (const { o, n } of pills) {
            const [x, y, w, h] = o.args as number[];
            const box = { x0: x as number, y0: y as number, x1: (x as number) + (w as number), y1: (y as number) + (h as number) };
            const me = players.get(n);
            expect(me, `${name}: label ${n}`).toBeDefined();
            if (me === undefined) continue;
            const at0 = `${name} t ${t.toFixed(0)} bs ${bs} #${n}`;
            // Not centered on the mark (the removed markPx >= 20 branch).
            expect(Math.hypot((box.x0 + box.x1) / 2 - me.cx, (box.y0 + box.y1) / 2 - me.cy), at0).toBeGreaterThan(markPx / 2);
            // Off its own figure's drawn box; a side label on a big figure may overlap its overflow by under 0.5 CSS px.
            const side = Math.abs((box.y0 + box.y1) / 2 - me.cy) < 1e-6;
            const own = overlapX(box, boxOf(me));
            if (side && me.big) {
              sideOnBig++;
              expect(own, `${at0}: side label on a big figure`).toBeLessThan(0.5);
            } else expect(own <= 1e-6, `${at0}: on its own figure by ${own.toFixed(2)}`).toBe(true);
            if (me.named) {
              for (const f of players.values()) if (f.id !== me.id && overlapX(box, boxOf(f)) > 1e-6) named = true;
              continue;
            }
            for (const f of players.values()) {
              const nx = Math.max(box.x0, Math.min(f.cx, box.x1));
              const ny = Math.max(box.y0, Math.min(f.cy, box.y1));
              expect(Math.hypot(nx - f.cx, ny - f.cy) >= markPx / 2 - 1e-6, `${at0} on ${f.id}'s footprint`).toBe(true);
            }
          }
          if (named) namedOver++;
        }
      }
    }
    console.log(`P8B23 markPx ${markPx}: a named label meets another figure's box on ${namedOver} of ${frames} frames (counted, not failed); side labels on big figures: ${sideOnBig}`);
  }, 180000);
});

describe("The big build's overflow against the carrier and focus rings (lead 2026-12-13, ruling 4)", () => {
  it("at every size and ratio the ring's inner edge (markPx / 2 + RING_GAP - 1) clears the widest figure's half-width", () => {
    for (const markPx of [14, 18, 23])
      for (const bs of [1, 1.5, 2, 2.625, 3]) {
        const inner = markPx / 2 + 6 - 1;
        for (const b of BUILDS) {
          const half = figureWidthPx(markPx, bs, b) / 2;
          expect(half, `${b} markPx ${markPx} bs ${bs}`).toBeLessThan(inner);
        }
      }
    // The ruling's worst case: 14 px on a 2.625 Android, big is 48 device px, 9.14 CSS px a side, under the inner edge 12.
    expect(figureWidthPx(14, 2.625, "big") / 2).toBeCloseTo(9.14, 2);
  });
});

describe("Big's corner outline under the carrier and focus ring stroke (accepted, lead 2026-12-13)", () => {
  // The ring (D9's geometry): radius markPx / 2 + RING_GAP, stroke 2, so its inner edge is markPx / 2 + 5.
  // Big's 16-wide cell puts its bottom corner outline pixels (r13 c0 and c15, and r1 and r12 at 23 px)
  // a little past that edge: under the stroke by 0.15 px (14 px at bs 2.625; 18 px at 1.5 and 3) up to
  // 1.22 px (23 px at bs 3). Only ring-colored outline pixels, only on big. Accepted by the lead
  // (2026-12-13), not fixed; this pins the current maximum so it can't grow. Measured from the blit's
  // cell center, each pixel's farthest corner, every build, facing, pose and the down grid.
  it("the furthest drawn pixel corner reaches past the ring's inner edge by at most the pinned 1.22 CSS px, and only big's does", () => {
    const PINNED = 1.22;
    let worst = 0;
    let where = "";
    for (const markPx of [14, 18, 23])
      for (const bs of [1, 1.5, 2, 2.625, 3]) {
        const k = figureScale(markPx, bs);
        const inner = markPx / 2 + 6 - 1;
        for (const b of BUILDS) {
          const W = gridWidth(b);
          const grids = [...(["N", "E", "S"] as const).flatMap((f) => ATLAS_COLUMNS.map((p) => [`${f} ${p}`, PLAYER_GRIDS[b][f][p], 0] as const)), ["down", DOWN_GRID, (W - 14) / 2] as const];
          for (const [name, g, inset] of grids)
            g.forEach((row, r) =>
              [...row].forEach((ch, c0) => {
                if (ch === ".") return;
                const c = c0 + inset;
                const d = Math.max(...[c, c + 1].flatMap((cc) => [r, r + 1].map((rr) => Math.hypot(((cc - W / 2) * k) / bs, ((rr - 7) * k) / bs))));
                const over = d - inner;
                if (over > 1e-9 && b !== "big") expect.fail(`${b} ${name} r${r} c${c0} reaches past the ring at markPx ${markPx} bs ${bs}`);
                if (over > worst) {
                  worst = over;
                  where = `${b} ${name} r${r} c${c0} ${ch} at markPx ${markPx} bs ${bs}`;
                }
              }),
            );
        }
      }
    console.log(`big's furthest corner past the ring's inner edge: ${worst.toFixed(3)} CSS px (${where})`);
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(PINNED);
  });
});

describe("P8B24: the elite pip's point (Joseph 2026-12-13: the left edge when facing E or down head right; figurePx is the drawn width, 16k / bs for big)", () => {
  const stand = (facing: "N" | "E" | "S" | "W") => ({ facing, cell: "pass" as const });
  it("right edge for N, S, W and down head left; left edge for E and down head right; on the footprint's center line", () => {
    const fp = figureSizePx(14, 3);
    for (const f of ["N", "S", "W"] as const) expect(pipCenter(100, 50, fp, stand(f))).toEqual({ x: 107, y: 50 });
    expect(pipCenter(100, 50, fp, stand("E"))).toEqual({ x: 93, y: 50 });
    expect(pipCenter(100, 50, fp, { facing: "E", cell: "down", downHead: 1 })).toEqual({ x: 93, y: 50 });
    expect(pipCenter(100, 50, fp, { facing: "E", cell: "down", downHead: -1 })).toEqual({ x: 107, y: 50 });
    // At 14 px on a phone the right-edge point is the old (x + markPx / 2, y).
    expect(pipCenter(100, 50, figureSizePx(14, 2), stand("N"))).toEqual({ x: 107, y: 50 });
    expect(pipCenter(100, 50, figureSizePx(23, 2), stand("S"))).toEqual({ x: 110.5, y: 50 });
    // Big's drawn width: 16k / bs (at 14 px and bs 3, 16 CSS px, so the edge is 8 out).
    expect(figureWidthPx(14, 3, "big")).toBe(16);
    expect(figureWidthPx(14, 3, "mid")).toBe(14);
    expect(pipCenter(100, 50, figureWidthPx(14, 3, "big"), stand("N"))).toEqual({ x: 108, y: 50 });
    expect(pipCenter(100, 50, figureWidthPx(14, 3, "big"), stand("E"))).toEqual({ x: 92, y: 50 });
  });

  it("the pip's footprint square covers no E or W jut pixel and no down helmet 'h' pixel, in every build, pose, size and pixel ratio", () => {
    // The E jut, per pose (review.md, P8B32's helmet window): [col, row, row].
    const JUT: Readonly<Record<(typeof ATLAS_COLUMNS)[number], readonly [number, number, number]>> = { runA: [12, 3, 4], pass: [12, 3, 4], runB: [12, 3, 4], throw: [12, 3, 4], set: [13, 4, 5], engaged1: [13, 3, 4], engaged2: [13, 3, 4] };
    const helmetCells = DOWN_GRID.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === "h" ? [[r, c] as const] : [])));
    expect(helmetCells.length).toBeGreaterThan(0);
    let checked = 0;
    for (const markPx of [14, 18, 23])
      for (const bs of [1, 1.5, 2, 2.625, 3])
        for (const cx of [100, 100.3, 100.5, 100.77]) {
          const cy = 50.4;
          const k = figureScale(markPx, bs);
          const pipPx = Math.max(10, Math.round(markPx / 2));
          const dy = Math.round(cy * bs) - 7 * k;
          // A grid cell's square in CSS px (the blit's device pixels over bs), in a cell `width` wide; mirrored for W and head left.
          const cellBox = (width: number, r: number, c: number, mirror: boolean) => {
            const dx = Math.round(cx * bs) - (width / 2) * k;
            const col = mirror ? width - 1 - c : c;
            return { x0: (dx + col * k) / bs, x1: (dx + (col + 1) * k) / bs, y0: (dy + r * k) / bs, y1: (dy + (r + 1) * k) / bs };
          };
          const covers = (p: { x: number; y: number }, b: { x0: number; x1: number; y0: number; y1: number }): boolean => p.x - pipPx / 2 < b.x1 && b.x0 < p.x + pipPx / 2 && p.y - pipPx / 2 < b.y1 && b.y0 < p.y + pipPx / 2;
          for (const b of BUILDS) {
            const width = gridWidth(b);
            const fp = figureWidthPx(markPx, bs, b);
            for (const pose of ATLAS_COLUMNS) {
              const [c0, ra, rb] = JUT[pose];
              // P8B32: the jut sits where mid's does relative to the cell's center (one column right in big's 16).
              const c = c0 + (width - 14) / 2;
              const g = PLAYER_GRIDS[b].E[pose];
              for (const r of [ra, rb]) expect((g[r] as string)[c], `${b} E ${pose} jut`).toBe("o");
              for (const facing of ["E", "W"] as const) {
                const pip = pipCenter(cx, cy, fp, { facing, cell: pose });
                for (const r of [ra, rb]) expect(covers(pip, cellBox(width, r, c, facing === "W")), `${b} ${facing} ${pose} markPx ${markPx} bs ${bs} cx ${cx}: jut r${r}`).toBe(false);
                checked++;
              }
            }
            // The down grid is 14 wide, centered in the build's cell; its helmet against this build's pip.
            const inset = (width - 14) / 2;
            for (const head of [1, -1] as const) {
              const pip = pipCenter(cx, cy, fp, { facing: "N", cell: "down", downHead: head });
              for (const [r, c] of helmetCells) expect(covers(pip, cellBox(width, r, c + inset, head === -1)), `${b} down head ${head} markPx ${markPx} bs ${bs} cx ${cx}: h r${r} c${c}`).toBe(false);
              checked++;
            }
          }
        }
    expect(checked).toBeGreaterThan(1000);
  });
});

// A matchup's field ink: cobalt with the ball against orange (the bold kit: trims, marks and pants).
const MATCH: FieldInk = { O: teamInk(2), X: teamInk(0) };

describe("P8B26 (frames): every atlas is baked on a play's first frame, and no canvas is made after it", () => {
  it.each([["KICKOFF_RETURN", KICKOFF_RETURN], ["PUNT_RETURNED", PUNT_RETURNED], ["COMPLETE", COMPLETE]] as const)("%s: two inks times three builds on frame 0 (before the snap), then none", (_n, ev) => {
    const tl = build(ev);
    const f = recordingFactory();
    const o = opts({ figures: new FigureAtlases(f.make), pixelRatio: 2, ink: MATCH });
    const v = viewAt(tl.los);
    drawFrame(recorder().g, v, tl, 0, o);
    expect(f.made).toHaveLength(6);
    for (let t = 16; t <= tl.total; t += 16) drawFrame(recorder().g, v, tl, t, o);
    expect(f.made).toHaveLength(6);
    // A change of k bakes the six again, once.
    drawFrame(recorder().g, v, tl, 0, { ...o, pixelRatio: 3 });
    drawFrame(recorder().g, v, tl, 16, { ...o, pixelRatio: 3 });
    expect(f.made).toHaveLength(12);
  });
  it("with no matchup (NEUTRAL_INK, both sides alike) there is one atlas per build", () => {
    const f = recordingFactory();
    const tl = build(RUN);
    drawFrame(recorder().g, viewAt(tl.los), tl, 0, opts({ figures: new FigureAtlases(f.make), ink: NEUTRAL_INK }));
    expect(f.made).toHaveLength(3);
  });
});

describe("P8B31 (drawn): each player is blitted from his own side's atlas for buildOf(his position)", () => {
  it("on every fixture and phase; nothing else (role, phase, rating) changes it", () => {
    const seen = new Set<string>();
    for (const { name, tl } of FIX) {
      const v = viewAt(tl.los);
      const figures = new FigureAtlases(recordingFactory().make);
      const k = figureScale(v.markPx, 1);
      const canvasOf = (side: "O" | "X", b: (typeof BUILDS)[number]): unknown => figures.atlas(resolvePalette(MATCH[side]), k, b).canvas;
      for (const t of frameTimes(tl)) {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts({ figures, ink: MATCH, ratings: Object.fromEntries(tl.marks.map((m, i) => [m.playerId, 40 + i])) }));
        const bl = blits(r.ops);
        for (const m of tl.marks) {
          const p = at(m.keys, t);
          const half = (gridWidth(buildOf(m.position)) / 2) * k;
          const dx = Math.round(v.ox + (1 + p.x) * v.s) - half;
          const dy = Math.round((v.cameraY - p.y) * v.s) - 7 * k;
          const mine = bl.filter((b) => b.args[5] === dx && b.args[6] === dy);
          expect(mine.length, `${name} ${m.playerId}`).toBeGreaterThan(0);
          // Two players on one spot are told apart by side and build; every blit there is one of theirs.
          const here = tl.marks.filter((o) => {
            const q = at(o.keys, t);
            return Math.round(v.ox + (1 + q.x) * v.s) - (gridWidth(buildOf(o.position)) / 2) * k === dx && Math.round((v.cameraY - q.y) * v.s) - 7 * k === dy;
          });
          if (here.length === 1) expect(mine.map((b) => b.args[0]), `${name} ${m.playerId} ${m.position}`).toEqual([canvasOf(m.side, buildOf(m.position))]);
          seen.add(`${m.position}:${buildOf(m.position)}`);
        }
      }
    }
    // The fixtures draw all three builds.
    expect([...seen].some((x) => x.endsWith(":big"))).toBe(true);
    expect([...seen].some((x) => x.endsWith(":slim"))).toBe(true);
    expect([...seen].some((x) => x.endsWith(":mid"))).toBe(true);
    console.log(`positions on the fixtures' marks: ${[...seen].sort().join(", ")}`);
  }, 120000);
});

/**
 * The holder, read without tl.held (code review 2026-12-14): from the snap on, outside the ball's
 * flights (tl.paths), every mark whose drawn spot is within RIDE_YARDS of the ball's path on this
 * frame and the one before (the ball rides its holder's drawn keys). `since` is the first frame of
 * that ride; a rider who takes the ball straight from another (a hand-off) keeps the giver's.
 * Call once per frame, in time order. Shared by P8B34 and P8B8.
 */
// Tight, since a holder's keys are the ball's (0.0000 yd in every fixture hold): a runner closing on a
// loose ball at 9 yd/s is inside it about 0.1 ms before his pickup, which RIDE_MARGIN_MS covers.
const RIDE_YARDS = 0.001;
const RIDE_MARGIN_MS = 1;
const holdTracker = (tl: Timeline): ((t: number) => { player: string; since: number }[]) => {
  const flights = tl.paths.filter((p) => p.kind === "ball");
  let prev = new Map<string, number>();
  return (t) => {
    const now = new Map<string, number>();
    if (t >= tl.snapAt && !flights.some((p) => t >= p.start && t <= p.end)) {
      const b = at(tl.ball, t);
      const inherited = prev.size > 0 ? Math.min(...prev.values()) : t;
      for (const m of tl.marks) {
        const q = at(m.keys, t);
        if (Math.hypot(q.x - b.x, q.y - b.y) < RIDE_YARDS) now.set(m.playerId, prev.get(m.playerId) ?? inherited);
      }
    }
    const out = [...now].filter(([id]) => prev.has(id)).map(([player, since]) => ({ player, since }));
    prev = now;
    return out;
  };
};

describe("P8B34: a held ball sits below the holder's helmet; before the snap and on a down figure it sits on the spot; after the release its drop shrinks to zero (lead 2026-12-14)", () => {
  // figurePx 14 at ratios 1 and 3, 16 at 2.625 (the Android), all at markPx 14.
  const CASES = [
    { bs: 1, px: 14 },
    { bs: 3, px: 14 },
    { bs: 2.625, px: 16 },
  ];
  const STEP = 1000 / 60;
  const EPS = 1e-6;
  /** The ball's ellipse in the frame: the last one filled with color.ball. */
  const ballOp = (ops: Op[]): { x: number; y: number; ry: number } => {
    const e = ops.filter((o) => o.op === "ellipse" && o.fillStyle === COLOR.ball).at(-1);
    if (e === undefined) throw new Error("no ball drawn");
    const [x, y, , ry] = e.args as number[];
    return { x: x as number, y: y as number, ry: ry as number };
  };
  const spotY = (v: View, tl: Timeline, t: number): number => (v.cameraY - at(tl.ball, t).y) * v.s;
  const lastHelmetRow = (rows: readonly string[]): number => rows.reduce((last, r, i) => (r.includes("h") ? i : last), -1);

  it.each(CASES)("at bs $bs (figurePx $px), on every fixture frame", ({ bs, px }) => {
    expect(figureSizePx(14, bs)).toBe(px);
    const k = figureScale(14, bs);
    const drop = ballHeldDropPx(14, bs);
    let upright = 0;
    let presnap = 0;
    let down = 0;
    for (const { name, tl } of FIX) {
      const v = viewAt(tl.los, 14);
      const track = poseTrackFor(tl, motion.players);
      const riders = holdTracker(tl);
      for (let t = 0; t <= tl.total; t += STEP) {
        const ride = riders(t);
        const r = recorder();
        r.g.setTransform(bs, 0, 0, bs, 0, 0);
        drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs }));
        const b = ballOp(r.ops);
        const at0 = `${name} t ${t.toFixed(1)}`;
        if (t < tl.snapAt) {
          // Before the snap the ball's center is the spot.
          expect(b.y, at0).toBeCloseTo(spotY(v, tl, t), 9);
          presnap++;
          continue;
        }
        if (tl.down !== undefined && t >= tl.down.t) {
          // On a down figure the ball's center is the spot.
          expect(b.y, at0).toBeCloseTo(spotY(v, tl, t), 9);
          down++;
          continue;
        }
        // An upright figure holds the ball (the tracker, not tl.held). Inside the ruling's fade-in on an
        // arrival (snap receipt, catch, recovery: ballHeldFadeMs from the ride's first frame, which is at
        // or after the arrival) the drop is still growing, so the box is checked from its end.
        const holders = ride.filter((h) => t - h.since >= BALL_HELD_FADE_MS + RIDE_MARGIN_MS);
        for (const h of holders) {
          const m = tl.marks.find((x) => x.playerId === h.player);
          if (m === undefined) throw new Error(`${at0}: holder ${h.player} not drawn`);
          const pose = poseAt(track, m.playerId, t);
          expect(pose.cell, at0).not.toBe("down");
          if (pose.cell === "down") continue;
          // W is E mirrored across, so it has E's rows.
          const grid = PLAYER_GRIDS[buildOf(m.position)][pose.facing === "W" ? "E" : pose.facing][pose.cell];
          const cy = (v.cameraY - at(m.keys, t).y) * v.s;
          // The blit's top row (P8B5: round(cy * bs) - 7k device px) plus the rows through the last h row.
          const helmetBottom = (Math.round(cy * bs) - 7 * k + (lastHelmetRow(grid) + 1) * k) / bs;
          // The ball's outlined box: its ellipse plus half the 1.5 px outline.
          expect(b.y - b.ry - 0.75, `${at0} ${h.player}`).toBeGreaterThanOrEqual(helmetBottom - 1e-9);
          // Its center is the full drop below the spot, on the device pixel.
          expect(b.y - spotY(v, tl, t), `${at0} ${h.player}`).toBeCloseTo(drop, 9);
          expect(Number.isInteger(Math.round(drop * bs * 1e9) / 1e9)).toBe(true);
        }
        if (holders.length > 0) upright++;
      }
    }
    expect(upright).toBeGreaterThan(500);
    expect(presnap).toBeGreaterThan(100);
    expect(down).toBeGreaterThan(50);
  }, 240000);

  it.each(CASES)("at bs $bs, after every release the offset from the path shrinks every frame to zero over throwHoldMs", ({ bs }) => {
    const hold = motion.players.throwHoldMs;
    let throws = 0;
    for (const { name, tl } of FIX) {
      if (tl.throw === undefined) continue;
      const v = viewAt(tl.los, 14);
      const off = (t: number): number => {
        const r = recorder();
        r.g.setTransform(bs, 0, 0, bs, 0, 0);
        drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs }));
        return ballOp(r.ops).y - spotY(v, tl, t);
      };
      // At the release the ball is at the held low point.
      expect(off(tl.throw.t), name).toBeCloseTo(ballHeldDropPx(14, bs), 9);
      let prev = off(tl.throw.t);
      for (let t = tl.throw.t + STEP; t < tl.throw.t + hold; t += STEP) {
        const o = off(t);
        expect(o, `${name} t ${t.toFixed(1)}`).toBeLessThan(prev);
        expect(o, `${name} t ${t.toFixed(1)}`).toBeGreaterThan(0);
        prev = o;
      }
      expect(off(tl.throw.t + hold), name).toBeCloseTo(0, 9);
      expect(off(tl.throw.t + hold + STEP), name).toBeCloseTo(0, 9);
      throws++;
    }
    expect(throws).toBeGreaterThanOrEqual(3);
  });

  it("a sacked QB keeps the full drop until he is down: the ball never leaves him after the sack (code review 2026-12-14)", () => {
    const bs = 3;
    const drop = ballHeldDropPx(14, bs);
    const tl = build(SACK);
    const v = viewAt(tl.los, 14);
    const qb = tl.marks.find((m) => m.roles.includes("passer"));
    if (qb === undefined || tl.down === undefined) throw new Error("SACK has a passer who goes down");
    expect(tl.down.player).toBe(qb.playerId);
    const riders = holdTracker(tl);
    let seen = 0;
    for (let t = 0; t < tl.down.t; t += STEP) {
      const ride = riders(t);
      const mine = ride.find((h) => h.player === qb.playerId);
      // The last 400 ms before he goes down: the sack time and the walk to the whistle.
      if (t < tl.down.t - 400) continue;
      expect(mine, `t ${t.toFixed(1)}`).toBeDefined();
      const r = recorder();
      r.g.setTransform(bs, 0, 0, bs, 0, 0);
      drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs }));
      expect(ballOp(r.ops).y - spotY(v, tl, t), `t ${t.toFixed(1)}`).toBeCloseTo(drop, 9);
      seen++;
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("the share never jumps more than one fade step between 60 fps frames: every fixture, and synthetic 1 ms and 30 ms holds (code review 2026-12-14)", () => {
    const hold = motion.players.throwHoldMs;
    const maxStep = STEP / BALL_HELD_FADE_MS + 1e-9;
    type ShareTl = Parameters<typeof ballHeldShare>[0];
    const check = (name: string, tl: ShareTl, end: number): number => {
      let frames = 0;
      for (const phase of [0, STEP / 4, STEP / 2, (3 * STEP) / 4]) {
        let prev: number | undefined;
        for (let t = tl.snapAt + phase; t <= end; t += STEP) {
          // At the snap and when he goes down the ball is set on the spot by rule (P8B34): not a fade.
          if (tl.down !== undefined && t >= tl.down.t) break;
          const s = ballHeldShare(tl, t, hold);
          expect(s, `${name} t ${t.toFixed(2)}`).toBeGreaterThanOrEqual(0);
          expect(s, `${name} t ${t.toFixed(2)}`).toBeLessThanOrEqual(1);
          if (prev !== undefined) expect(Math.abs(s - prev), `${name} t ${t.toFixed(2)}`).toBeLessThanOrEqual(maxStep);
          prev = s;
          frames++;
        }
      }
      return frames;
    };
    for (const { name, tl } of FIX) check(name, tl, tl.total);
    const base = { snapAt: 0, liveEnd: 2000, holder: "B" } as const;
    const SYN: { name: string; tl: ShareTl }[] = [
      { name: "1 ms hold", tl: { ...base, holder: null, held: [{ player: "A", from: 500, to: 501 }] } },
      { name: "30 ms hold", tl: { ...base, holder: null, held: [{ player: "A", from: 500, to: 530 }] } },
      { name: "30 ms hold, then a catch inside its fade-out", tl: { ...base, held: [{ player: "A", from: 500, to: 530 }, { player: "B", from: 560, to: 2000 }] } },
      { name: "a hand-off at snap + 50", tl: { ...base, held: [{ player: "A", from: 0, to: 50 }, { player: "B", from: 50, to: 2000 }] } },
      { name: "1 ms hold handed on", tl: { ...base, held: [{ player: "A", from: 0, to: 1 }, { player: "B", from: 1, to: 2000 }] } },
      { name: "a throw 30 ms after the receipt", tl: { ...base, holder: null, throw: { player: "A", t: 30, to: { x: 0, y: 0 } }, held: [{ player: "A", from: 0, to: 30 }] } },
    ];
    for (const { name, tl } of SYN) expect(check(name, tl, tl.liveEnd + 500), name).toBeGreaterThan(100);
    // The hand-off receiver starts from the giver's share, not from 1 (the jump the review found).
    const handOff = (SYN[3] as { tl: ShareTl }).tl;
    expect(ballHeldShare(handOff, 50, hold)).toBeCloseTo(0.5, 9);
    expect(ballHeldShare(handOff, 100, hold)).toBeCloseTo(1, 9);
    // A 30 ms hold fades out from the 0.3 it reached.
    const short = (SYN[1] as { tl: ShareTl }).tl;
    expect(ballHeldShare(short, 530, hold)).toBeCloseTo(0.3, 9);
    expect(ballHeldShare(short, 580, hold)).toBeCloseTo(0.15, 9);
    expect(ballHeldShare(short, 630, hold)).toBeCloseTo(0, 9);
  });

  it("a hand-off keeps the full drop; a snap receipt and a catch fade it in over ballHeldFadeMs", () => {
    const bs = 3;
    const drop = ballHeldDropPx(14, bs);
    const off = (tl: Timeline, t: number): number => {
      const v = viewAt(tl.los, 14);
      const r = recorder();
      r.g.setTransform(bs, 0, 0, bs, 0, 0);
      drawFrame(r.g, v, tl, t, opts({ pixelRatio: bs }));
      return ballOp(r.ops).y - spotY(v, tl, t);
    };
    const run = build(RUN);
    const [qb, rb] = run.held ?? [];
    if (qb === undefined || rb === undefined) throw new Error("RUN has a snap receipt and a hand-off");
    expect(Math.abs(qb.to - rb.from)).toBeLessThan(EPS);
    expect(off(run, rb.from + 1)).toBeCloseTo(drop, 9);
    expect(off(run, qb.from)).toBeCloseTo(0, 9);
    expect(off(run, qb.from + BALL_HELD_FADE_MS / 2)).toBeCloseTo(drop / 2, 9);
    expect(off(run, qb.from + BALL_HELD_FADE_MS)).toBeCloseTo(drop, 9);
    const pass = build(COMPLETE);
    const catcher = (pass.held ?? []).find((h) => h.player === pass.holder);
    if (catcher === undefined) throw new Error("COMPLETE has a catch");
    expect(off(pass, catcher.from)).toBeCloseTo(0, 9);
    expect(off(pass, catcher.from + BALL_HELD_FADE_MS / 2)).toBeCloseTo(drop / 2, 9);
    expect(off(pass, catcher.from + BALL_HELD_FADE_MS)).toBeCloseTo(drop, 9);
  });
});

describe("P8B8 as amended: from the snap on, the ball's holder is the last figure blit; otherwise screen-y order (lead 2026-12-14)", () => {
  // The review's five: sack, tackle for loss, goal-line pile, completion, interception. The tackle for
  // loss and the goal-line pile are RUN and TOUCHDOWN moved (a loss of 3; a 1-yard score from the 1).
  const TFL = { ...RUN, play: { ...RUN.play, end: { spot: 37, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -3 } }, after: { ...RUN.after, spot: 37, down: 3, distance: 10 } } as PlayEvent;
  const PILE = { ...TOUCHDOWN, before: { ...TOUCHDOWN.before, spot: 99, distance: 1, goalToGo: true }, offense: { call: "insideRun", formation: "shotgun" }, play: { ...TOUCHDOWN.play, detail: { ...(TOUCHDOWN.play.detail as object), yards: 1 } } } as PlayEvent;
  const CASES = [["SACK", SACK], ["TFL", TFL], ["PILE", PILE], ["COMPLETE", COMPLETE], ["INTERCEPTION", INTERCEPTION]] as const;
  const STEP = 1000 / 60;
  const BS = 2;

  it.each(CASES)("%s: every 60 fps frame", (name, ev) => {
    const tl = build(ev);
    const v = viewAt(tl.los);
    const k = figureScale(v.markPx, BS);
    const flights = tl.paths.filter((p) => p.kind === "ball");
    const blitOf = (id: string, t: number): readonly [number, number] => {
      const m = tl.marks.find((x) => x.playerId === id) as Timeline["marks"][number];
      const q = at(m.keys, t);
      return [Math.round((v.ox + (1 + q.x) * v.s) * BS) - (gridWidth(buildOf(m.position)) / 2) * k, Math.round((v.cameraY - q.y) * v.s * BS) - 7 * k];
    };
    const riders = holdTracker(tl);
    let held = 0;
    let open = 0;
    for (let t = 0; t <= tl.total; t += STEP) {
      const ride = riders(t);
      const r = recorder();
      drawFrame(r.g, v, tl, t, opts({ pixelRatio: BS }));
      const bl = blits(r.ops);
      expect(bl, `${name} t ${t.toFixed(1)}`).toHaveLength(tl.marks.length);
      const ys = bl.map((b) => b.args[6] as number);
      const ascending = (xs: readonly number[]): boolean => xs.every((y, i) => i === 0 || y >= (xs[i - 1] as number));
      // Everyone but the last blit is always in screen-y order.
      expect(ascending(ys.slice(0, -1)), `${name} t ${t.toFixed(1)}`).toBe(true);
      if (t < tl.snapAt || flights.some((p) => t >= p.start && t <= p.end)) {
        // Before the snap and with the ball in flight nobody holds it: D8 unchanged, all ascending.
        expect(ascending(ys), `${name} t ${t.toFixed(1)}`).toBe(true);
        open++;
      } else if (ride.length > 0) {
        // The ball rides a holder (read from the drawn ball and marks, not tl.held): his blit is last.
        const last = (bl.at(-1) as Op).args.slice(5, 7);
        expect(ride.map((h) => [...blitOf(h.player, t)]), `${name} t ${t.toFixed(1)}`).toContainEqual(last);
        held++;
      }
    }
    expect(held, name).toBeGreaterThan(20);
    expect(open, name).toBeGreaterThan(20);
  });

  it("a hand-off and a catch move the new holder to the top on that frame", () => {
    for (const [name, ev] of [["RUN", RUN], ["COMPLETE", COMPLETE]] as const) {
      const tl = build(ev);
      const v = viewAt(tl.los);
      const k = figureScale(v.markPx, BS);
      const to = (tl.held ?? []).find((h) => h.player === tl.holder);
      if (to === undefined) throw new Error(`${name} has a holder at the whistle`);
      const m = tl.marks.find((x) => x.playerId === to.player) as Timeline["marks"][number];
      const lastAt = (t: number): readonly unknown[] => {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts({ pixelRatio: BS }));
        return (blits(r.ops).at(-1) as Op).args.slice(5, 7);
      };
      const q = at(m.keys, to.from);
      expect(lastAt(to.from), name).toEqual([Math.round((v.ox + (1 + q.x) * v.s) * BS) - (gridWidth(buildOf(m.position)) / 2) * k, Math.round((v.cameraY - q.y) * v.s * BS) - 7 * k]);
    }
  });

  // The fixture's sacker comes from above the QB on screen, so screen-y order alone already draws the
  // QB on top there. "On his spot" is the review's frame (seed 24 play 30): the same play with the
  // sacker's mark on the QB's, a tenth of a yard lower on screen, where D8 alone would draw him over.
  const SACK_TL = build(SACK);
  const qbOf = (tl: Timeline): Timeline["marks"][number] => tl.marks.find((m) => m.roles.includes("passer")) as Timeline["marks"][number];
  const ON_SPOT: Timeline = { ...SACK_TL, marks: SACK_TL.marks.map((m) => (m.roles.includes("sacker") ? { ...m, keys: qbOf(SACK_TL).keys.map((q) => ({ ...q, y: q.y - 0.1 })) } : m)) };
  it.each([["the fixture", SACK_TL], ["the sacker on his spot", ON_SPOT]] as const)("SACK, %s: between the hit and the down, the pixel at the center of the QB's helmet window is the QB's trim, not the sacker's", (_n, tl) => {
    const v = viewAt(tl.los);
    const k = figureScale(v.markPx, BS);
    const figures = new FigureAtlases(recordingFactory().make);
    const palette = { O: resolvePalette(MATCH.O), X: resolvePalette(MATCH.X) };
    const qb = tl.marks.find((m) => m.roles.includes("passer"));
    const sacker = tl.marks.find((m) => m.roles.includes("sacker"));
    if (qb === undefined || sacker === undefined || tl.down === undefined) throw new Error("SACK has a QB, a sacker and a down");
    expect(qb.side).not.toBe(sacker.side);
    const trim = (side: "O" | "X"): string => rgbaOf(palette[side].h as string).join(",");
    expect(trim(qb.side)).not.toBe(trim(sacker.side));
    // Every atlas canvas, with its pixels, to composite the frame's blits in order.
    const px = new Map<unknown, Pixels>();
    for (const side of ["O", "X"] as const) for (const b of BUILDS) px.set(figures.atlas(palette[side], k, b).canvas, atlasPixels(palette[side], k, PLAYER_GRIDS[b]));
    const track = poseTrackFor(tl, motion.players);
    let covered = 0;
    // Between the hit and the down: the last 400 ms before he goes down (the sack time comes about
    // 300 ms before the whistle), while he holds the ball.
    for (let t = tl.down.t - 400; t < tl.down.t; t += STEP) {
      const pose = poseAt(track, qb.playerId, t);
      if (pose.cell === "down") continue;
      // The QB's helmet window center: the h pixel nearest the centroid of his grid's h pixels.
      const grid = PLAYER_GRIDS[buildOf(qb.position)][pose.facing === "W" ? "E" : pose.facing][pose.cell];
      const cols = (grid[0] ?? "").length;
      const hs = grid.flatMap((row, ri) => [...row].map((c, ci) => ({ c, ri, ci: pose.facing === "W" ? cols - 1 - ci : ci })).filter((x) => x.c === "h"));
      const cr = hs.reduce((a, x) => a + x.ri, 0) / hs.length;
      const cc = hs.reduce((a, x) => a + x.ci, 0) / hs.length;
      const hc = hs.reduce((a, x) => (Math.hypot(x.ri - cr, x.ci - cc) < Math.hypot(a.ri - cr, a.ci - cc) ? x : a));
      const q = at(qb.keys, t);
      const dx = Math.round((v.ox + (1 + q.x) * v.s) * BS) - (cols / 2) * k;
      const dy = Math.round((v.cameraY - q.y) * v.s * BS) - 7 * k;
      const X0 = dx + hc.ci * k + Math.floor(k / 2);
      const Y0 = dy + hc.ri * k + Math.floor(k / 2);
      const r = recorder();
      drawFrame(r.g, v, tl, t, opts({ pixelRatio: BS, ink: MATCH, figures }));
      // Composite: the last blit with an opaque pixel there wins. Note whether the sacker's covers it.
      let color: string | null = null;
      let sackerOpaque = false;
      const s = at(sacker.keys, t);
      const sdx = Math.round((v.ox + (1 + s.x) * v.s) * BS) - (gridWidth(buildOf(sacker.position)) / 2) * k;
      const sdy = Math.round((v.cameraY - s.y) * v.s * BS) - 7 * k;
      for (const b of blits(r.ops)) {
        const [img, sx, sy, sw, sh, bx, by] = b.args as [unknown, number, number, number, number, number, number];
        if (X0 < bx || X0 >= bx + sw || Y0 < by || Y0 >= by + sh) continue;
        const p = px.get(img) as Pixels;
        const i = ((sy + Y0 - by) * p.width + (sx + X0 - bx)) * 4;
        if ((p.data[i + 3] as number) === 0) continue;
        color = [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]].join(",");
        if (bx === sdx && by === sdy) sackerOpaque = true;
      }
      if (!sackerOpaque) continue;
      // The sacker's figure is opaque on the QB's helmet center on this frame: the QB's trim shows.
      expect(color, `t ${t.toFixed(1)}`).toBe(trim(qb.side));
      covered++;
    }
    // The hit: the sacker's figure covers the QB's helmet center on several frames before the down.
    expect(covered).toBeGreaterThan(3);
  });
});
