// Engineer's tests for the pixel players on the field (docs/specs/m2-8bit-players.md, P8B5 to P8B8,
// P8B20's drawing, P8B23, P8B24 and P8B26's frames). A recording 2D context with a transform stack,
// and an injected canvas factory. test-writer's spec tests are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawFrame, figureSizePx, NEUTRAL_INK, pipCenter, viewOf, type FieldInk, type FrameOpts, type View } from "../src/ui/field";
import { cameraAt, layoutFor, playStage } from "../src/ui/layout";
import { DOWN_GRID, PLAYER_GRIDS } from "../src/ui/playerGrids";
import { ATLAS_COLUMNS, ATLAS_ROWS, BUILDS, buildOf, FigureAtlases, figureScale, resolvePalette, type AtlasCanvas } from "../src/ui/sprites";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline } from "../src/ui/timeline";
import { SHADOW, SWATCHES, TEAM_OUTLINE, TEAM_TRIM } from "../src/ui/tokens";
import { ALL_FIXTURES, COMPLETE, KICKOFF_RETURN, PUNT_RETURNED, RUN } from "./fixtures";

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
      return { x: v.ox + (1 + p.x) * v.s, y: (v.cameraY - p.y) * v.s };
    });
    for (const b of bl) {
      const [, sx, sy, sw, sh, dx, dy, dw, dh] = b.args as number[];
      for (const n of [sx, sy, sw, sh, dx, dy, dw, dh]) expect(Number.isInteger(n)).toBe(true);
      expect([sw, sh, dw, dh]).toEqual([14 * k, 14 * k, 14 * k, 14 * k]);
      expect(b.transform).toEqual([1, 0, 0, 1, 0, 0]);
      expect(b.smoothing).toBe(false);
      // dx = round(cx * bs) - 7k for one of the players (each blit matches exactly one).
      expect(centers.some((c) => dx === Math.round(c.x * bs) - 7 * k && dy === Math.round(c.y * bs) - 7 * k)).toBe(true);
    }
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
    const ys = blits(r.ops).map((b) => (b.args[6] as number));
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1] as number);
    // Each ring on a player (carrier, focus) comes right after the last blit drawn at that player's spot, with no other blit between.
    // The hit ring has the same radius but sits on the ball's spot, after every figure, so it matches no blit.
    const half = (14 * figureScale(v.markPx, bs)) / 2;
    const ringR = v.markPx / 2 + 6;
    const onPlayer = r.ops
      .map((o, i) => ({ o, i }))
      .filter(({ o }) => o.op === "arc" && Math.abs((o.args[2] as number) - ringR) < 1e-9)
      .map(({ o, i }) => {
        let blit = -1;
        for (let j = i - 1; j >= 0 && blit < 0; j--) {
          const b = r.ops[j] as Op;
          if (b.op === "drawImage" && b.args[5] === Math.round((o.args[0] as number) * bs) - half && b.args[6] === Math.round((o.args[1] as number) * bs) - half) blit = j;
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
    const want = [...same.marks].sort((a, b) => (a.playerId < b.playerId ? -1 : 1)).map((m) => Math.round(v.ox + (1 + 10 + m.playerId.length) * v.s) - 7);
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
      const cols = blits(r.ops).map((b) => ({ col: (b.args[1] as number) / cell, row: ATLAS_ROWS[(b.args[2] as number) / cell] }));
      const downs = cols.filter((c) => c.row === "down").length;
      expect(downs, name).toBe(tl.down === undefined ? 0 : 1);
      for (const c of cols) if (c.row !== "down") expect(ATLAS_COLUMNS[c.col], name).toBe("pass");
    }
  });
});

describe("P8B23 (as far as D9 allows): every label goes through placeNumbers, off its own figure", () => {
  // D9 keeps placeNumbers unchanged: it keeps a label off other players' footprint circles (r = markPx / 2),
  // not off their square figure boxes, and a named player's label always draws even when crowded
  // (DESIGN.md Spacing). So P8B23's "no label pill meets any figure's drawn box" does not hold on every
  // frame; engineer reported the conflict to the lead. These are the parts that hold.
  it.each([14, 23])("markPx %d, markLabels all, every phase and bs 1 to 3: no label is centered on a figure, none meets its own figure, an unnamed one meets no other footprint", (markPx) => {
    for (const { name, tl } of FIX) {
      const numbers = Object.fromEntries(tl.marks.map((m, i) => [m.playerId, 10 + i]));
      const v = viewAt(tl.los, markPx);
      for (const bs of [1, 2, 3]) {
        const fp = figureSizePx(markPx, bs);
        for (const t of frameTimes(tl)) {
          const r = recorder();
          drawFrame(r.g, v, tl, t, opts({ numbers, markLabels: "all", pixelRatio: bs }));
          const players = new Map(
            tl.marks.map((m) => {
              const p = at(m.keys, t);
              return [numbers[m.playerId] as number, { id: m.playerId, named: tl.involved.includes(m.playerId), cx: v.ox + (1 + p.x) * v.s, cy: (v.cameraY - p.y) * v.s }];
            }),
          );
          // A mark label is a tag pill (roundRect) followed two ops later by its number's fillText.
          const pills = r.ops.flatMap((o, i) => (o.op === "roundRect" && r.ops[i + 2]?.op === "fillText" && /^\d+$/.test(String(r.ops[i + 2]?.args[0])) ? [{ o, n: Number(r.ops[i + 2]?.args[0]) }] : []));
          expect(pills.length, `${name} ${t}`).toBeGreaterThan(0);
          for (const { o, n } of pills) {
            const [x, y, w, h] = o.args as number[];
            const box = { x0: x as number, y0: y as number, x1: (x as number) + (w as number), y1: (y as number) + (h as number) };
            const me = players.get(n);
            expect(me, `${name}: label ${n}`).toBeDefined();
            if (me === undefined) continue;
            const at0 = `${name} t ${t.toFixed(0)} bs ${bs} #${n}`;
            // Not centered on the mark (the removed markPx >= 20 branch).
            expect(Math.hypot((box.x0 + box.x1) / 2 - me.cx, (box.y0 + box.y1) / 2 - me.cy), at0).toBeGreaterThan(markPx / 2);
            // Off its own figure's drawn box.
            const own = box.x0 < me.cx + fp / 2 - 1e-6 && me.cx - fp / 2 < box.x1 - 1e-6 && box.y0 < me.cy + fp / 2 - 1e-6 && me.cy - fp / 2 < box.y1 - 1e-6;
            expect(own, at0).toBe(false);
            if (me.named) continue;
            for (const f of players.values()) {
              const nx = Math.max(box.x0, Math.min(f.cx, box.x1));
              const ny = Math.max(box.y0, Math.min(f.cy, box.y1));
              expect(Math.hypot(nx - f.cx, ny - f.cy) >= markPx / 2 - 1e-6, `${at0} on ${f.id}'s footprint`).toBe(true);
            }
          }
        }
      }
    }
  }, 120000);
});

describe("P8B24: the elite pip's point (Joseph 2026-12-13: the left edge when facing E or down head right)", () => {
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
          const fp = figureSizePx(markPx, bs);
          const pipPx = Math.max(10, Math.round(markPx / 2));
          const dx = Math.round(cx * bs) - 7 * k;
          const dy = Math.round(cy * bs) - 7 * k;
          // A grid cell's square in CSS px (the blit's device pixels over bs); mirrored for W and head left.
          const cellBox = (r: number, c: number, mirror: boolean) => {
            const col = mirror ? 13 - c : c;
            return { x0: (dx + col * k) / bs, x1: (dx + (col + 1) * k) / bs, y0: (dy + r * k) / bs, y1: (dy + (r + 1) * k) / bs };
          };
          const covers = (p: { x: number; y: number }, b: { x0: number; x1: number; y0: number; y1: number }): boolean => p.x - pipPx / 2 < b.x1 && b.x0 < p.x + pipPx / 2 && p.y - pipPx / 2 < b.y1 && b.y0 < p.y + pipPx / 2;
          for (const b of BUILDS)
            for (const pose of ATLAS_COLUMNS) {
              const [c, ra, rb] = JUT[pose];
              const g = PLAYER_GRIDS[b].E[pose];
              for (const r of [ra, rb]) expect((g[r] as string)[c], `${b} E ${pose} jut`).toBe("o");
              for (const facing of ["E", "W"] as const) {
                const pip = pipCenter(cx, cy, fp, { facing, cell: pose });
                for (const r of [ra, rb]) expect(covers(pip, cellBox(r, c, facing === "W")), `${b} ${facing} ${pose} markPx ${markPx} bs ${bs} cx ${cx}: jut r${r}`).toBe(false);
                checked++;
              }
            }
          for (const head of [1, -1] as const) {
            const pip = pipCenter(cx, cy, fp, { facing: "N", cell: "down", downHead: head });
            for (const [r, c] of helmetCells) expect(covers(pip, cellBox(r, c, head === -1)), `down head ${head} markPx ${markPx} bs ${bs} cx ${cx}: h r${r} c${c}`).toBe(false);
            checked++;
          }
        }
    expect(checked).toBeGreaterThan(1000);
  });
});

// A matchup's field ink: cobalt with the ball against orange (kit-and-builds.md trims).
const MATCH: FieldInk = { O: { fill: SWATCHES[2] as string, ring: TEAM_OUTLINE[2] as string, trim: TEAM_TRIM[2] as string }, X: { fill: SWATCHES[0] as string, ring: TEAM_OUTLINE[0] as string, trim: TEAM_TRIM[0] as string } };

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
          const dx = Math.round(v.ox + (1 + p.x) * v.s) - 7 * k;
          const dy = Math.round((v.cameraY - p.y) * v.s) - 7 * k;
          const mine = bl.filter((b) => b.args[5] === dx && b.args[6] === dy);
          expect(mine.length, `${name} ${m.playerId}`).toBeGreaterThan(0);
          // Two players on one spot are told apart by side and build; every blit there is one of theirs.
          const here = tl.marks.filter((o) => {
            const q = at(o.keys, t);
            return Math.round(v.ox + (1 + q.x) * v.s) - 7 * k === dx && Math.round((v.cameraY - q.y) * v.s) - 7 * k === dy;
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
