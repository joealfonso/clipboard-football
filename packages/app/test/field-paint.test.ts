// Engineer's tests for chunk 2 of the "Prime Time" revision (DESIGN.md Build order item 2): the
// field paint. Cased blue line of scrimmage and the down tag, end zone names sized to fill, the
// midfield home wordmark, solid paths told apart by weight and end cap, paths that draw on behind
// their marks, and the carrier trail. Values are typed in from DESIGN.md (Field, Marks, Tokens,
// Contrast checks, Prime Time additions). test-writer's spec tests are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boundaryPx, CAP_HEIGHT_EM, carrierTrail, downTagAlpha, downTagBox, drawField, drawFrame, ENDZONE, goalLinePx, MIDFIELD, PATH, TRAIL, viewOf, yardLinePx, yardNumberPx, type FrameOpts } from "../src/ui/field";
import { cameraAt, FIELD_WIDTH_YARDS, layoutFor, playStage } from "../src/ui/layout";
import { pathPrimitives, previewFade } from "../src/ui/marks";
import { blend, contrast, rgbOf } from "../src/ui/overlay";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline } from "../src/ui/timeline";
import * as tokens from "../src/ui/tokens";
import { COLOR, DUR } from "../src/ui/tokens";
import { COMPLETE, RUN } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };

// ---------------------------------------------------------------- a recording canvas

interface Op {
  readonly op: string;
  readonly fillStyle: unknown;
  readonly strokeStyle: string;
  readonly lineWidth: number;
  readonly lineCap: string;
  readonly dash: readonly number[];
  readonly alpha: number;
  readonly font: string;
  readonly baseline: string;
  readonly shadowBlur: number;
  readonly args: readonly number[];
  readonly text?: string;
}
interface LinGrad {
  readonly kind: "linear";
  readonly args: readonly number[];
  readonly stops: [number, string][];
}
function recorder(measure = (s: string, font: string): number => s.length * 0.5 * Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10)): { g: CanvasRenderingContext2D; ops: Op[] } {
  const ops: Op[] = [];
  let dash: number[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000000", strokeStyle: "#000000", font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, lineCap: "butt", shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", textAlign: "start", textBaseline: "alphabetic", letterSpacing: "0px" };
  const log = (op: string, args: number[], text?: string): void => {
    ops.push({ op, fillStyle: state["fillStyle"], strokeStyle: String(state["strokeStyle"]).toUpperCase(), lineWidth: Number(state["lineWidth"]), lineCap: String(state["lineCap"]), dash: [...dash], alpha: Number(state["globalAlpha"]), font: String(state["font"]), baseline: String(state["textBaseline"]), shadowBlur: Number(state["shadowBlur"]), args, ...(text === undefined ? {} : { text }) });
  };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: measure(s, String(target["font"])) });
      if (prop === "setLineDash") return (d: number[]) => (dash = [...d]);
      if (prop === "getLineDash") return () => [...dash];
      if (prop === "createRadialGradient") return () => ({ kind: "radial", addColorStop: () => undefined });
      if (prop === "createLinearGradient")
        return (...args: number[]) => {
          const gr: LinGrad & { addColorStop: (o: number, c: string) => void } = { kind: "linear", args, stops: [], addColorStop: (o, c) => gr.stops.push([o, c]) };
          return gr;
        };
      if (prop === "fillText" || prop === "strokeText") return (s: string, ...a: number[]) => log(prop, a, String(s));
      if (prop === "stroke" || prop === "strokeRect" || prop === "fill" || prop === "fillRect") return (...a: number[]) => log(prop, a);
      if (prop in target) return target[prop];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
}
const pxOf = (font: string): number => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? NaN);

const l = layoutFor(1280, 720, templates.field);
const stageCol = playStage(l, 1).column;
const viewAt = (los: number) => viewOf({ ...l, column: stageCol }, cameraAt(los, l.visibleYards, templates.field.losFromTop));
const scene = { los: 40, firstDown: 50, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10, homeName: "Cranes" };
const build = (ev = COMPLETE): Timeline => timeline({ event: ev, runoffSeconds: 0, human: "offense" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: l.s, markPx: l.markPx, motion });
const opts = (over: Partial<FrameOpts> = {}): FrameOpts => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, ...over });

// ---------------------------------------------------------------- tokens and contrast

// Under the Lights (DESIGN.md Color: field, Contrast checks, Field; Build delta chunk 3).
describe("field tokens and their contrast figures (DESIGN.md Contrast checks, Field)", () => {
  it("color.midfieldPaint is black at 0.28, color.zoneFill black at 0.22, color.trail white at 0.45; no GRADIENT table", () => {
    expect(COLOR.midfieldPaint).toBe("rgba(0, 0, 0, 0.28)");
    expect(COLOR.zoneFill).toBe("rgba(0, 0, 0, 0.22)");
    expect(COLOR.trail).toBe("rgba(245, 247, 242, 0.45)");
    expect(Object.keys(tokens)).not.toContain("GRADIENT");
  });

  it("the line of scrimmage is white: its core carries on turf alone (8.34 light stripe, 10.10 dark) and is 18.11 against its casing", () => {
    expect(COLOR.los).toBe(COLOR.line);
    expect(contrast(rgbOf(COLOR.los), rgbOf(COLOR.outlineDark))).toBeCloseTo(18.11, 1);
    expect(contrast(rgbOf(COLOR.los), rgbOf(COLOR.turfStripe))).toBeCloseTo(8.34, 1);
    expect(contrast(rgbOf(COLOR.los), rgbOf(COLOR.turf))).toBeCloseTo(10.1, 1);
    // The casing is an edge, never the part that carries the line: 2.17 and 1.79 on turf.
    expect(contrast(rgbOf(COLOR.outlineDark), rgbOf(COLOR.turfStripe))).toBeCloseTo(2.17, 1);
    expect(contrast(rgbOf(COLOR.outlineDark), rgbOf(COLOR.turf))).toBeCloseTo(1.79, 1);
    // The two lines against each other (white core, gold core) are 1.40: position tells them apart.
    expect(contrast(rgbOf(COLOR.los), rgbOf(COLOR.signal))).toBeCloseTo(1.4, 1);
  });

  it("the midfield name and zone fills are darker than the grass (1.29 to 1.38, 1.22 to 1.29), so a white ring over them gains", () => {
    const black = rgbOf("#000000");
    const white = rgbOf(COLOR.line);
    for (const [turf, name, zone] of [[COLOR.turf, 1.29, 1.22], [COLOR.turfStripe, 1.38, 1.29]] as const) {
      const grass = rgbOf(turf);
      const paint = blend(black, grass, 0.28);
      const fill = blend(black, grass, 0.22);
      expect(contrast(grass, paint), turf).toBeCloseTo(name, 1);
      expect(contrast(grass, fill), turf).toBeCloseTo(zone, 1);
      expect(contrast(white, paint)).toBeGreaterThan(contrast(white, grass));
      expect(contrast(white, fill)).toBeGreaterThan(contrast(white, grass));
    }
    // Both are black: they can only darken.
    for (const c of [COLOR.midfieldPaint, COLOR.zoneFill]) expect(c).toMatch(/^rgba\(0, 0, 0, 0\.\d+\)$/);
  });
});

// ---------------------------------------------------------------- the field

describe("field.scrimmageLine, field.endzone, field.midfield", () => {
  // The core is white like the paint, so it is found as the round-capped 3 px stroke right after its casing.
  it("the line of scrimmage is a 3 px color.los core over a 5 px outlineDark casing, round caps, at the line", () => {
    const v = viewAt(40);
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const casings = r.ops.filter((o) => o.op === "stroke" && o.strokeStyle === COLOR.outlineDark.toUpperCase() && o.lineWidth === 5);
    expect(casings).toHaveLength(2);
    const i = r.ops.indexOf(casings[0] as Op);
    const core = r.ops[i + 1];
    expect(core?.op).toBe("stroke");
    expect(core?.strokeStyle).toBe(COLOR.los.toUpperCase());
    expect(core?.lineWidth).toBe(3);
    expect(core?.lineCap).toBe("round");
    expect(casings[0]?.lineCap).toBe("round");
    // The second cased line is the first-down line, gold.
    expect(r.ops[r.ops.indexOf(casings[1] as Op) + 1]?.strokeStyle).toBe(COLOR.signal.toUpperCase());
  });

  it("paint weights: yard lines full white, 1 px under s 14 and 2 px from 14 up; goal lines 3 and 4 px; never translucent", () => {
    expect([yardLinePx(13.9), yardLinePx(14), goalLinePx(13.9), goalLinePx(14)]).toEqual([1, 2, 3, 4]);
    for (const [w, h] of [[1280, 720], [1440, 900], [800, 536]] as const) {
      const lw = layoutFor(w, h, templates.field);
      const v = viewOf({ ...lw, column: playStage(lw, 1).column }, cameraAt(40, lw.visibleYards, templates.field.losFromTop));
      const r = recorder();
      drawField(r.g, v, { ...scene, firstDown: null }, 1);
      const white = r.ops.filter((o) => o.op === "stroke" && o.strokeStyle === COLOR.line.toUpperCase() && o.lineCap === "butt");
      const widths = new Set(white.map((o) => o.lineWidth));
      expect(widths, `${w}x${h} at s ${v.s}`).toEqual(new Set([v.s < 14 ? 1 : 2, v.s < 14 ? 3 : 4]));
      for (const o of white) expect(o.alpha).toBe(1);
      // 19 yard lines and the two goal lines.
      expect(white.filter((o) => o.lineWidth === yardLinePx(v.s))).toHaveLength(19);
      expect(white.filter((o) => o.lineWidth === goalLinePx(v.s))).toHaveLength(2);
    }
  });

  it("the boundary: a color.line band outside the sidelines and end lines, its inner edge on the line, 0.4 yard wide and never under 3 px", () => {
    expect(boundaryPx(5)).toBe(3);
    expect(boundaryPx(20)).toBeCloseTo(8, 9);
    const v = viewAt(40);
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const band = r.ops.filter((o) => o.op === "strokeRect");
    expect(band).toHaveLength(1);
    const o = band[0] as Op;
    const bw = Math.max(3, 0.4 * v.s);
    expect(o.lineWidth).toBeCloseTo(bw, 9);
    expect(o.strokeStyle).toBe(COLOR.line.toUpperCase());
    const [x, y, w, h] = o.args as [number, number, number, number];
    // The stroke is centered on its rectangle: its inner edge is bw / 2 inside it, on the field's edge.
    const left = v.ox + v.s;
    const top = (v.cameraY - 110) * v.s;
    expect(x + bw / 2).toBeCloseTo(left, 6);
    expect(y + bw / 2).toBeCloseTo(top, 6);
    expect(w - bw).toBeCloseTo(FIELD_WIDTH_YARDS * v.s, 6);
    expect(h - bw).toBeCloseTo(120 * v.s, 6);
    // Drawn inside the margin: the band's outer edge stays in the column.
    expect(x - bw / 2).toBeGreaterThanOrEqual(v.ox - 1e-6);
    expect(x + w + bw / 2).toBeLessThanOrEqual(v.ox + v.columnWidth + 1e-6);
  });

  it("yard numbers: display 700, cap height 2 yards (2 * s / 0.70), never under 24 px, and the same whatever the text size", () => {
    expect(yardNumberPx(5)).toBe(24);
    expect(yardNumberPx(16.7)).toBe(Math.round((2 * 16.7) / 0.7));
    const v = viewAt(40);
    for (const scale of [1, 2]) {
      const r = recorder();
      drawField(r.g, v, scene, scale);
      const nums = r.ops.filter((o) => o.op === "fillText" && /^\d+$/.test(o.text ?? ""));
      expect(nums).toHaveLength(18);
      for (const n of nums) {
        expect(n.font).toMatch(/^700 /);
        expect(pxOf(n.font)).toBe(Math.round(Math.max(24, (2 * v.s) / CAP_HEIGHT_EM)));
        expect(n.fillStyle).toBe(COLOR.line);
      }
    }
  });

  it("end zone names: display 700 caps, the smaller of a 5-yard cap height and 0.8 of the width, never under 28 px, centered in the end zone", () => {
    for (const name of ["Cranes", "Iron Hollow Smelters"]) {
      const v = viewAt(95);
      const r = recorder((s, font) => s.length * 0.5 * pxOf(font));
      drawField(r.g, v, { ...scene, topName: name, bottomName: name, homeName: "" }, 1);
      const texts = r.ops.filter((o) => o.op === "fillText" && o.text === name.toUpperCase());
      expect(texts).toHaveLength(2);
      for (const o of texts) {
        const px = pxOf(o.font);
        expect(o.font).toContain("700");
        expect(px).toBeGreaterThanOrEqual(ENDZONE.minPx);
        const byCap = (ENDZONE.capYards * v.s) / CAP_HEIGHT_EM;
        // The recorder's width: 0.5 em per letter plus 0.06 em spacing (the recorder has letterSpacing, so spacing is the canvas's).
        const byWidth = (ENDZONE.widthShare * FIELD_WIDTH_YARDS * v.s) / (name.length * 0.5);
        expect(px).toBeLessThanOrEqual(Math.max(ENDZONE.minPx, Math.min(byCap, byWidth)) + 1e-9);
        expect(px).toBeGreaterThanOrEqual(Math.max(ENDZONE.minPx, Math.min(byCap, byWidth)) - 1);
        expect(o.args[0]).toBeCloseTo(v.ox + (1 + FIELD_WIDTH_YARDS / 2) * v.s, 6);
      }
      // Top name: the middle of the top end zone (110 to 100 yd), baseline lowered by half the cap height.
      const top = texts[0] as Op;
      const mid = (v.cameraY - 105) * v.s;
      expect(top.args[1]).toBeCloseTo(mid + (pxOf(top.font) * CAP_HEIGHT_EM) / 2, 6);
      expect(top.baseline).toBe("alphabetic");
    }
  });

  it("field.midfield: the home name in color.midfieldPaint at the 50, cap height 3 yards or shrunk to fit 30 yards, after the stripes and before every line and number", () => {
    const v = viewAt(55);
    for (const name of ["Cranes", "Harborview Lanterns of the North"]) {
      const r = recorder((s, font) => s.length * 0.5 * pxOf(font));
      drawField(r.g, v, { ...scene, homeName: name }, 1);
      const mark = r.ops.filter((o) => o.op === "fillText" && o.fillStyle === COLOR.midfieldPaint);
      expect(mark).toHaveLength(1);
      const o = mark[0] as Op;
      expect(o.text).toBe(name.toUpperCase());
      const px = pxOf(o.font);
      expect(px).toBeLessThanOrEqual((MIDFIELD.capYards * v.s) / CAP_HEIGHT_EM + 1e-9);
      expect(name.length * 0.5 * px).toBeLessThanOrEqual(MIDFIELD.maxWidthYards * v.s + 1e-6);
      expect(o.args[0]).toBeCloseTo(v.ox + (1 + FIELD_WIDTH_YARDS / 2) * v.s, 6);
      const i = r.ops.indexOf(o);
      // No turf light any more: the wordmark follows the last stripe, and nothing is a gradient.
      expect(r.ops.some((x) => typeof x.fillStyle === "object" && x.fillStyle !== null)).toBe(false);
      const stripes = r.ops.map((x, k) => [x, k] as const).filter(([x]) => x.op === "fillRect" && (x.fillStyle === COLOR.turf || x.fillStyle === COLOR.turfStripe));
      expect(stripes.length).toBeGreaterThanOrEqual(20);
      for (const [, k] of stripes) expect(k).toBeLessThan(i);
      const paint = r.ops.map((x, k) => [x, k] as const).filter(([x]) => x.op === "stroke" || (x.op === "fillText" && x !== o));
      for (const [, k] of paint) expect(k).toBeGreaterThan(i);
    }
  });

  it("no home name, no wordmark (the splash and tests without a matchup)", () => {
    const r = recorder();
    drawField(r.g, viewAt(55), { ...scene, homeName: "" }, 1);
    expect(r.ops.some((o) => o.fillStyle === COLOR.midfieldPaint)).toBe(false);
  });
});

// ---------------------------------------------------------------- the down tag

describe("field.downTag", () => {
  const tl = build();
  const v = viewAt(tl.los);

  it("shows in the set phase only and fades out over dur.base from the snap", () => {
    expect(downTagAlpha(tl, tl.setAt - 1, DUR.base)).toBe(0);
    expect(downTagAlpha(tl, tl.setAt, DUR.base)).toBe(1);
    expect(downTagAlpha(tl, tl.snapAt - 1, DUR.base)).toBe(1);
    expect(downTagAlpha(tl, tl.snapAt + DUR.base / 2, DUR.base)).toBeCloseTo(0.5, 6);
    expect(downTagAlpha(tl, tl.snapAt + DUR.base, DUR.base)).toBe(0);
  });

  it("a color.tag pill 22 px tall, display 700 16 px caps, 4 px above the casing, left edge 1 yard in", () => {
    const r = recorder();
    drawFrame(r.g, v, tl, (tl.setAt + tl.snapAt) / 2, opts({ downTag: "3rd & 4" }));
    const text = r.ops.find((o) => o.op === "fillText" && o.text === "3RD & 4");
    expect(text).toBeDefined();
    expect(text?.font).toBe(`700 16px ${'"Barlow Condensed", "Inter", system-ui, sans-serif'}`);
    const pillAt = r.ops.indexOf(text as Op) - 1;
    expect(r.ops[pillAt]?.fillStyle).toBe(COLOR.tag);
    const box = downTagBox(v, tl.los, 60, 22, []);
    expect(box.y1).toBeCloseTo((v.cameraY - tl.los) * v.s - 2.5 - 4, 6);
    expect(box.y1 - box.y0).toBe(22);
    expect(box.x0).toBeCloseTo(v.ox + 2 * v.s, 6);
  });

  it("moves right until it clears a yard number it would overlap", () => {
    const y = (v.cameraY - tl.los) * v.s;
    const number = { x0: v.ox + 2 * v.s, y0: y - 20, x1: v.ox + 2 * v.s + 30, y1: y };
    const box = downTagBox(v, tl.los, 60, 22, [number]);
    expect(box.x0).toBeGreaterThanOrEqual(number.x1);
  });

  it("not drawn after the fade, nor when the scene has none", () => {
    for (const [t, tag] of [[tl.snapAt + DUR.base + 1, "3rd & 4"], [(tl.setAt + tl.snapAt) / 2, undefined]] as const) {
      const r = recorder();
      drawFrame(r.g, v, tl, t, opts(tag === undefined ? {} : { downTag: tag }));
      expect(r.ops.some((o) => o.text === "3RD & 4")).toBe(false);
    }
  });
});

// ---------------------------------------------------------------- paths

describe("paths: solid, weight and end cap, drawn on behind their marks", () => {
  const tl = build();
  const v = viewAt(tl.los);
  const edge = (v.markPx / 2 + 1) / v.s;

  it("no stroke on the field is dashed except the ball's dotted flight (2 on, 5 off)", () => {
    for (const t of [tl.snapAt - 1, tl.snapAt + 50, (tl.snapAt + tl.liveEnd) / 2, tl.total]) {
      const r = recorder();
      // Paths as a replay with Paths on draws them (docs/specs/m2-hide-paths-replay-toggle.md, AC 7).
      drawFrame(r.g, v, tl, t, opts({ paths: true }));
      for (const o of r.ops.filter((x) => x.op === "stroke" || x.op === "strokeRect")) {
        if (o.dash.length > 0) {
          expect(o.dash).toEqual([2, 5]);
          expect(o.strokeStyle).toBe(COLOR.line.toUpperCase());
          expect(o.lineWidth).toBe(2);
        }
      }
    }
  });

  it("offense paths 3 px over 5.5 px, defense 2 px over 4 px; defense ends on a 6 px dot after its path ends", () => {
    const r = recorder();
    // Paths as a replay with Paths on draws them (docs/specs/m2-hide-paths-replay-toggle.md, AC 7).
    drawFrame(r.g, v, tl, tl.total, opts({ ink: { O: { fill: "#F29A2E", ring: COLOR.outlineDark }, X: { fill: "#C62F2F", ring: COLOR.line } }, paths: true }));
    const strokes = r.ops.filter((o) => o.op === "stroke");
    const widths = (c: string) => new Set(strokes.filter((o) => o.strokeStyle === c.toUpperCase()).map((o) => o.lineWidth));
    expect(widths("#F29A2E").has(PATH.offense.fill)).toBe(true);
    expect(widths(COLOR.outlineDark).has(PATH.offense.ring)).toBe(true);
    expect(widths("#C62F2F").has(PATH.defense.fill)).toBe(true);
    expect(widths(COLOR.line).has(PATH.defense.ring)).toBe(true);
    expect([PATH.offense, PATH.defense, PATH.arrowPx, PATH.tickPx, PATH.dotPx]).toEqual([{ fill: 3, ring: 5.5 }, { fill: 2, ring: 4 }, 8, 10, 6]);
    expect(PATH.arrowRad).toBeCloseTo(Math.PI / 6, 12);
    const dots = pathPrimitives(tl, tl.total, edge).filter((p) => p.side === "X");
    expect(dots.length).toBeGreaterThan(0);
    for (const p of dots) expect(p.end).toBe("dot");
    expect(r.ops.filter((o) => o.op === "fill" && o.fillStyle === "#C62F2F").length).toBeGreaterThanOrEqual(dots.length);
  });

  it("during the live play a path never runs ahead of its mark: its last point is at most the edge trim from where he is", () => {
    for (const ev of [COMPLETE, RUN]) {
      const t1 = build(ev);
      for (let t = t1.snapAt + 40; t < t1.liveEnd; t += 120) {
        for (const p of pathPrimitives(t1, t, edge, DUR.base)) {
          if (p.faint) continue;
          const m = t1.marks.find((x) => x.slot === p.slot && x.side === p.side);
          if (m === undefined || t > m.pathEnd) continue;
          const here = at(m.keys, t);
          const last = p.points[p.points.length - 1];
          expect(last, p.slot).toBeDefined();
          expect(Math.hypot((last?.x ?? 0) - here.x, (last?.y ?? 0) - here.y), `${p.slot} at ${t}`).toBeLessThanOrEqual(edge + 1e-6);
        }
      }
    }
  });

  it("the faint preview fades out over dur.base after the snap and is gone after; at the whistle every path is drawn at full opacity", () => {
    expect(previewFade(tl, tl.snapAt - 1, DUR.base)).toBe(1);
    expect(previewFade(tl, tl.snapAt + DUR.base / 2, DUR.base)).toBeCloseTo(0.5, 6);
    expect(previewFade(tl, tl.snapAt + DUR.base, DUR.base)).toBe(0);
    const mid = pathPrimitives(tl, tl.snapAt + DUR.base / 2, edge, DUR.base).filter((p) => p.faint);
    if (tl.preview !== null && tl.preview.paths.length > 0) expect(mid.length).toBeGreaterThan(0);
    for (const p of mid) expect(p.fade).toBeCloseTo(0.5, 6);
    expect(pathPrimitives(tl, tl.snapAt + DUR.base + 1, edge, DUR.base).some((p) => p.faint)).toBe(false);
    expect(pathPrimitives(tl, tl.total, edge, DUR.base).every((p) => !p.faint && p.fade === 1)).toBe(true);
  });
});

// ---------------------------------------------------------------- the carrier trail

// Under the Lights (DESIGN.md Field, Pre-snap art and Preview strength): zones and depth bands are
// filled with color.zoneFill (darker than the grass) times the preview strength; never a white tint.
describe("pre-snap art: zone and band fills", () => {
  const tl0 = build();
  const v = viewAt(tl0.los);
  const zone = { slot: "CB1", x0: 5, x1: 15, y0: tl0.los + 5, y1: tl0.los + 15, deep: false };
  const tl: Timeline = { ...tl0, preview: { marks: [], paths: [], zones: [zone], bands: [{ y0: tl0.los + 2, y1: tl0.los + 8 }], tethers: [] } as unknown as NonNullable<Timeline["preview"]> };
  const fills = (routeAlpha: number): Op[] => {
    const r = recorder();
    drawFrame(r.g, v, tl, tl.setAt, opts({ routeAlpha }));
    return r.ops.filter((o) => o.op === "fillRect");
  };

  it.each([1, 0.4])("at preview strength %s every zone and band fill is color.zoneFill at that alpha", (k) => {
    const f = fills(k);
    expect(f).toHaveLength(2);
    for (const o of f) {
      expect(o.fillStyle).toBe(COLOR.zoneFill);
      expect(o.alpha).toBeCloseTo(k, 9);
    }
    // No white (color.line) fill anywhere in the preview: nothing lightens the grass.
    expect(f.some((o) => o.fillStyle === COLOR.line)).toBe(false);
  });
});

describe("fx.carrierTrail", () => {
  const tl = build(RUN);
  const v = viewAt(tl.los);
  const mid = (tl.snapAt + tl.liveEnd) / 2;

  it("none before the snap or at the whistle", () => {
    expect(carrierTrail(tl, tl.snapAt, 500, 8, DUR.base)).toBeNull();
    expect(carrierTrail(tl, tl.liveEnd, 500, 8, DUR.base)).toBeNull();
  });

  it("in the live play: head at the ball, along the ball's last 0.5 s, at most 8 yards", () => {
    let seen = 0;
    for (const ev of [RUN, COMPLETE]) {
      const t1 = build(ev);
      for (let t = t1.snapAt + 20; t < t1.liveEnd; t += 60) {
        const tr = carrierTrail(t1, t, TRAIL.windowMs, TRAIL.maxYards, DUR.base);
        if (tr === null) continue;
        seen++;
        const head = tr.pts[0];
        const ball = at(t1.ball, t);
        expect(head).toEqual(ball);
        let len = 0;
        for (let i = 1; i < tr.pts.length; i++) len += Math.hypot((tr.pts[i]?.x ?? 0) - (tr.pts[i - 1]?.x ?? 0), (tr.pts[i]?.y ?? 0) - (tr.pts[i - 1]?.y ?? 0));
        expect(len).toBeLessThanOrEqual(TRAIL.maxYards + 1e-6);
        // Every point lies on the ball's track within the window.
        const tail = tr.pts[tr.pts.length - 1];
        const from = at(t1.ball, Math.max(t1.snapAt, t - TRAIL.windowMs));
        expect(Math.hypot((tail?.x ?? 0) - ball.x, (tail?.y ?? 0) - ball.y)).toBeLessThanOrEqual(Math.hypot(from.x - ball.x, from.y - ball.y) + TRAIL.maxYards);
        expect(tr.f).toBeGreaterThan(0);
        expect(tr.f).toBeLessThanOrEqual(1);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("shrinks to nothing over dur.base once the ball stops", () => {
    const still: Pick<Timeline, "ball" | "snapAt" | "liveEnd"> = { snapAt: 0, liveEnd: 5000, ball: [{ t: 0, x: 20, y: 30 }, { t: 1000, x: 20, y: 40 }] };
    const moving = carrierTrail(still, 1000, 500, 8, DUR.base);
    expect(moving?.f).toBe(1);
    const half = carrierTrail(still, 1000 + DUR.base / 2, 500, 8, DUR.base);
    expect(half?.f).toBeGreaterThan(0.3);
    expect(half?.f).toBeLessThan(0.7);
    expect(carrierTrail(still, 1000 + DUR.base + 30, 500, 8, DUR.base)).toBeNull();
  });

  // Under the Lights (DESIGN.md Marks, fx.carrierTrail; No gradients): one flat fill of color.trail
  // along its whole length, the taper the only thing that fades it.
  it("drawn only in a live frame, one flat color.trail fill (no gradient), after the paths and before every mark", () => {
    const off = recorder();
    drawFrame(off.g, v, tl, mid, opts());
    const isTrail = (o: Op) => o.op === "fill" && o.fillStyle === COLOR.trail;
    expect(off.ops.some(isTrail)).toBe(false);
    const on = recorder();
    drawFrame(on.g, v, tl, mid, opts({ live: { speed: 1 } }));
    const i = on.ops.findIndex(isTrail);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(on.ops.filter(isTrail)).toHaveLength(1);
    expect(on.ops[i]?.alpha).toBe(1);
    // Nothing in a live frame is filled with a gradient object.
    expect(on.ops.some((o) => typeof o.fillStyle === "object" && o.fillStyle !== null)).toBe(false);
    // Marks are the first draws with shadow.mark (blur 6).
    const firstMark = on.ops.findIndex((o) => o.shadowBlur === 6);
    expect(firstMark).toBeGreaterThan(i);
  });
});
