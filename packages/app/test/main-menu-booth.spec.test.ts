// Spec tests for docs/specs/m2-main-menu-booth.md ("From the Booth", revision 2): the acceptance
// criteria MB1 to MB20 and the "Tests to add or change" table, written by test-writer from the spec,
// not the implementation. Every expected value (layout thresholds, sizes, colors, strings, the DOM
// contract's ids and classes) is typed in from the spec or DESIGN.md.
//
// How it runs in node (the repo has no jsdom): index.html and styles.css are read statically; the
// App's own menu methods run on the tiny fake DOM in fake-dom.ts (as selection-scroll and
// prime-time-chunk1 do); the field, the play and the loop paint into a recording canvas that tracks
// the canvas transform, so screen positions and text orientation can be read back.
//
// Not automatable here (needs a real layout engine or human eyes): MB17's scrollWidth check, MB21
// (screenshots reviewed by art-director) and MB22 (Joseph's playtest).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FromWorker, SavePeek } from "../src/engine/protocol";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import { Session, type SaveData } from "../src/engine/session";
import type { Team } from "../src/engine/types";
import { defenseArt, offenseArt, slotsFromCounts } from "../src/ui/art";
import { drawField, drawFrame, NEUTRAL_INK, viewOf, type FieldScene, type View } from "../src/ui/field";
import { COLUMN_YARDS, layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import { titleScreen } from "../src/ui/screens";
import { MENU_FIELD, MENU_LAYOUT, menuFieldView, menuLayout, menuScene, paintSplash, SPLASH_CALL, SPLASH_LOOP, splashFrame, splashPlay, SplashLoop } from "../src/ui/splash";
import type { SplashCall, SplashScript } from "../src/ui/splashSim";
import { clockText, periodText } from "../src/ui/text";
import { COLOR, darkTier, DUR, matchupInk, matchupSlots, matchupSwatches, MENU_ENTER, TEAM_END_ZONE } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";
import { prepared } from "./support";

// The app's save store, in memory: persist() and peekStored() read and write it as they would IndexedDB.
const store = vi.hoisted(() => ({ save: undefined as unknown, writes: 0 }));
vi.mock("../src/ui/storage", async (orig) => {
  const m = await orig<typeof import("../src/ui/storage")>();
  return {
    ...m,
    readSave: async (): Promise<unknown> => store.save,
    writeSave: async (save: unknown): Promise<void> => {
      store.writes++;
      store.save = save;
    },
  };
});

const root = join(import.meta.dirname, "../../..");
const appDir = join(import.meta.dirname, "..");
const readText = (p: string): string => readFileSync(join(appDir, p), "utf8");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));

const html = readText("index.html");
const css = readText("src/styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const appSource = readText("src/ui/app.ts");

const personnelJson = readJson("data/engine/personnel.json") as { offense: Record<string, Record<string, number>>; packages: Record<string, Record<string, number>> };
const art = (call: SplashCall, s: number) => splashFrame(TEMPLATES, { offense: personnelJson.offense[call.formation] ?? {}, defense: personnelJson.packages[call.pkg] ?? {} }, s, call);
const markPx = (s: number): number => Math.max(TEMPLATES.field.markMinPx, TEMPLATES.field.markYards * s);

// ---------------------------------------------------------------- color helpers

const normColor = (c: string): string => c.replace(/\s+/g, "").toUpperCase();
const same = (a: string, b: string): boolean => normColor(a) === normColor(b);

// ---------------------------------------------------------------- a recording canvas that tracks the transform

interface Pt {
  readonly x: number;
  readonly y: number;
}
interface Arc {
  readonly c: Pt;
  readonly r: number;
}
interface Op {
  readonly op: string;
  readonly fill: string;
  readonly stroke: string;
  readonly lineWidth: number;
  readonly alpha: number;
  readonly dash: readonly number[];
  readonly font: string;
  readonly align: string;
  readonly baseline: string;
  readonly shadow: { readonly color: string; readonly blur: number; readonly x: number; readonly y: number };
  /** Screen-space subpaths (moveTo / lineTo, rect edges) of a stroke or fill. */
  readonly subpaths: readonly (readonly Pt[])[];
  readonly arcs: readonly Arc[];
  /** fillText: the text, the font px, the screen angle of its baseline (0 upright, -90 bottom to top, 90 top to bottom), and its center on screen. */
  readonly text?: string;
  readonly px?: number;
  readonly angle?: number;
  readonly center?: Pt;
  /** fillRect / strokeRect: the screen corners. */
  readonly rect?: readonly Pt[];
  readonly image?: unknown;
}

/** Barlow-like advance for measureText: 0.476 em a character before letter-spacing (see MB6). */
const ADVANCE_EM = 0.476;
const pxOf = (font: string): number => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? "10");

interface Tracker {
  g: CanvasRenderingContext2D;
  ops: Op[];
  gradCalls: number;
}
function tracker(): Tracker {
  type M = [number, number, number, number, number, number];
  let m: M = [1, 0, 0, 1, 0, 0];
  const st: Record<string, unknown> = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineCap: "butt",
    lineJoin: "miter",
    letterSpacing: "0px",
    globalCompositeOperation: "source-over",
    imageSmoothingEnabled: true,
  };
  const saved: { m: M; st: Record<string, unknown>; dash: number[] }[] = [];
  let dash: number[] = [];
  let subs: Pt[][] = [];
  let arcs: Arc[] = [];
  const T = (x: number, y: number): Pt => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  const mul = (n: M): void => {
    m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  };
  const scaleOf = (): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const t: Tracker = { g: undefined as unknown as CanvasRenderingContext2D, ops: [], gradCalls: 0 };
  const spacingPx = (px: number): number => {
    const ls = String(st["letterSpacing"]);
    const em = /^(-?[\d.]+)em$/.exec(ls);
    if (em !== null) return Number(em[1]) * px;
    const p = /^(-?[\d.]+)px$/.exec(ls);
    return p === null ? 0 : Number(p[1]);
  };
  const measure = (s: string): number => {
    const px = pxOf(String(st["font"]));
    return s.length * (ADVANCE_EM * px + spacingPx(px));
  };
  const log = (op: string, extra: Partial<Op> = {}): void => {
    t.ops.push({
      op,
      fill: String(st["fillStyle"]),
      stroke: String(st["strokeStyle"]),
      lineWidth: Number(st["lineWidth"]),
      alpha: Number(st["globalAlpha"]),
      dash: [...dash],
      font: String(st["font"]),
      align: String(st["textAlign"]),
      baseline: String(st["textBaseline"]),
      shadow: { color: String(st["shadowColor"]), blur: Number(st["shadowBlur"]), x: Number(st["shadowOffsetX"]), y: Number(st["shadowOffsetY"]) },
      subpaths: subs.map((p) => [...p]),
      arcs: [...arcs],
      ...extra,
    });
  };
  const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)];
  const text = (op: string, s: string, x: number, y: number): void => {
    const px = pxOf(String(st["font"]));
    const w = measure(s);
    const align = String(st["textAlign"]);
    const base = String(st["textBaseline"]);
    const dx = align === "center" ? 0 : align === "right" || align === "end" ? -w / 2 : w / 2;
    const dy = base === "middle" ? 0 : base === "top" || base === "hanging" ? 0.35 * px : -0.35 * px;
    const o = T(0, 0);
    const e = T(1, 0);
    log(op, { text: String(s), px, angle: (Math.atan2(e.y - o.y, e.x - o.x) * 180) / Math.PI, center: T(x + dx, y + dy) });
  };
  const api: Record<string, unknown> = {
    save: () => saved.push({ m: [...m] as M, st: { ...st }, dash: [...dash] }),
    restore: () => {
      const s = saved.pop();
      if (s === undefined) return;
      m = s.m;
      Object.assign(st, s.st);
      dash = s.dash;
    },
    translate: (x: number, y: number) => mul([1, 0, 0, 1, x, y]),
    rotate: (a: number) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
    scale: (x: number, y: number) => mul([x, 0, 0, y, 0, 0]),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => mul([a, b, c, d, e, f]),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => (m = [a, b, c, d, e, f]),
    resetTransform: () => (m = [1, 0, 0, 1, 0, 0]),
    beginPath: () => {
      subs = [];
      arcs = [];
    },
    moveTo: (x: number, y: number) => subs.push([T(x, y)]),
    lineTo: (x: number, y: number) => {
      const last = subs[subs.length - 1];
      if (last === undefined) subs.push([T(x, y)]);
      else last.push(T(x, y));
    },
    closePath: () => undefined,
    rect: (x: number, y: number, w: number, h: number) => {
      const p = rectPts(x, y, w, h);
      subs.push([...p, p[0] as Pt]);
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      const p = rectPts(x, y, w, h);
      subs.push([...p, p[0] as Pt]);
    },
    arc: (x: number, y: number, r: number) => arcs.push({ c: T(x, y), r: r * scaleOf() }),
    ellipse: (x: number, y: number, rx: number, ry: number) => arcs.push({ c: T(x, y), r: ((rx + ry) / 2) * scaleOf() }),
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => (api["lineTo"] as (x: number, y: number) => void)(x, y),
    bezierCurveTo: (_a: number, _b: number, _c: number, _d: number, x: number, y: number) => (api["lineTo"] as (x: number, y: number) => void)(x, y),
    stroke: () => log("stroke"),
    fill: () => log("fill"),
    clip: () => undefined,
    fillRect: (x: number, y: number, w: number, h: number) => log("fillRect", { rect: rectPts(x, y, w, h), subpaths: [], arcs: [] }),
    strokeRect: (x: number, y: number, w: number, h: number) => {
      const p = rectPts(x, y, w, h);
      log("strokeRect", { rect: p, subpaths: [[...p, p[0] as Pt]], arcs: [] });
    },
    clearRect: () => undefined,
    fillText: (s: string, x: number, y: number) => text("fillText", s, x, y),
    strokeText: (s: string, x: number, y: number) => text("strokeText", s, x, y),
    measureText: (s: string) => {
      const px = pxOf(String(st["font"]));
      return { width: measure(s), actualBoundingBoxAscent: 0.7 * px, actualBoundingBoxDescent: 0, fontBoundingBoxAscent: 0.9 * px, fontBoundingBoxDescent: 0.2 * px };
    },
    setLineDash: (d: number[]) => (dash = [...d]),
    getLineDash: () => [...dash],
    drawImage: (img: unknown) => log("drawImage", { image: img, subpaths: [], arcs: [] }),
    createLinearGradient: () => (t.gradCalls++, { addColorStop: () => undefined }),
    createRadialGradient: () => (t.gradCalls++, { addColorStop: () => undefined }),
    createConicGradient: () => (t.gradCalls++, { addColorStop: () => undefined }),
    createPattern: () => null,
  };
  t.g = new Proxy(st, {
    get(target, prop: string) {
      if (prop in api) return api[prop];
      if (prop in target) return target[prop];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
    has(target, prop: string) {
      return prop in target || prop in api;
    },
  }) as unknown as CanvasRenderingContext2D;
  return t;
}

// ---------------------------------------------------------------- reading the recorded paint

const texts = (ops: readonly Op[]): Op[] => ops.filter((o) => (o.op === "fillText" || o.op === "strokeText") && (o.text ?? "").trim() !== "");
const isNumber = (o: Op): boolean => /^\d{1,2}$/.test((o.text ?? "").trim());
const segLen = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.y - a.y);
const polyLen = (p: readonly Pt[]): number => p.slice(1).reduce((s, q, i) => s + segLen(p[i] as Pt, q), 0);
function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}
const distToPoly = (p: Pt, poly: readonly Pt[]): number => (poly.length === 1 ? segLen(p, poly[0] as Pt) : Math.min(...poly.slice(1).map((q, i) => distToSeg(p, poly[i] as Pt, q))));
/** Screen bounding box of an op's geometry. */
function bbox(o: Op): { x0: number; x1: number; y0: number; y1: number } {
  const pts = [...(o.rect ?? []), ...o.subpaths.flat(), ...o.arcs.flatMap((a) => [{ x: a.c.x - a.r, y: a.c.y - a.r }, { x: a.c.x + a.r, y: a.c.y + a.r }])];
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
}
/** The color of the last fillRect covering a screen point (the paint on top there, rects only). */
function rectColorAt(ops: readonly Op[], p: Pt): string | undefined {
  let c: string | undefined;
  for (const o of ops) {
    if (o.op !== "fillRect" || o.rect === undefined) continue;
    const b = bbox(o);
    if (p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1) c = o.fill;
  }
  return c;
}
/** O marks: filled discs (one arc, r over 4 px), not the ball. */
const discs = (ops: readonly Op[]): Op[] => ops.filter((o) => o.op === "fill" && o.arcs.length === 1 && (o.arcs[0]?.r ?? 0) > 4 && !same(o.fill, COLOR.ball) && o.alpha > 0);
/** X marks: the cross's fill pass (3.5 px), two strokes. */
const crosses = (ops: readonly Op[]): Op[] => ops.filter((o) => o.op === "stroke" && o.lineWidth === 3.5 && o.subpaths.length === 2 && o.alpha > 0);
const crossCenter = (o: Op): Pt => {
  const pts = o.subpaths.flat();
  return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
};
/** Path strokes: solid, in a path weight (offense 3 over 5.5, defense 2 over 4), with a polyline. */
const pathStrokes = (ops: readonly Op[], widths: readonly number[] = [3, 2]): Op[] => ops.filter((o) => o.op === "stroke" && o.dash.length === 0 && widths.includes(o.lineWidth) && (o.subpaths[0]?.length ?? 0) >= 2 && o.alpha > 0);

/** One drawn path's fill pass (offense 3 px, defense 2 px): its polyline and the end cap stroked right after it. */
interface PathDraw {
  readonly poly: readonly Pt[];
  readonly width: number;
  readonly alpha: number;
  readonly cap: "arrow" | "block" | null;
}
/** An arrowhead: two 8 px strokes from the tip. A block tick: one 10 px stroke centered on the tip. */
function capOf(o: Op | undefined, prev: Op): "arrow" | "block" | null {
  if (o === undefined || o.op !== "stroke" || o.lineWidth !== prev.lineWidth || !same(o.stroke, prev.stroke) || o.dash.length > 0) return null;
  const poly = prev.subpaths[0] as Pt[];
  const tip = poly[poly.length - 1] as Pt;
  if (o.subpaths.length === 2 && o.subpaths.every((sp) => sp.length === 2 && segLen(sp[0] as Pt, tip) < 0.5 && Math.abs(polyLen(sp) - 8) < 0.5)) return "arrow";
  const sp = o.subpaths[0];
  if (o.subpaths.length === 1 && sp !== undefined && sp.length === 2 && Math.abs(polyLen(sp) - 10) < 0.5 && segLen({ x: ((sp[0] as Pt).x + (sp[1] as Pt).x) / 2, y: ((sp[0] as Pt).y + (sp[1] as Pt).y) / 2 }, tip) < 0.5) return "block";
  return null;
}
function pathDraws(ops: readonly Op[]): PathDraw[] {
  const out: PathDraw[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i] as Op;
    if (!(o.op === "stroke" && o.dash.length === 0 && (o.lineWidth === 3 || o.lineWidth === 2) && o.subpaths.length === 1 && (o.subpaths[0]?.length ?? 0) >= 2 && o.alpha > 0)) continue;
    const cap = capOf(ops[i + 1], o);
    out.push({ poly: o.subpaths[0] as Pt[], width: o.lineWidth, alpha: o.alpha, cap });
    if (cap !== null) i++;
  }
  return out;
}

/** Where a field point lands on the menu field (spec Decision 5): turn 90, the offense's own goal line 11 yards from the left edge; -90 mirrored. */
function toScreen(v: View, turn: 90 | -90, x: number, y: number): Pt {
  const oy = (v.height - COLUMN_YARDS * v.s) / 2;
  const sx = (11 + y) * v.s;
  const sy = oy + (1 + x) * v.s;
  return turn === 90 ? { x: sx, y: sy } : { x: v.width - sx, y: v.height - sy };
}

// ---------------------------------------------------------------- a fake canvas element for SplashLoop

class FakeCanvas {
  width = 0;
  height = 0;
  readonly style: Record<string, string> = {};
  isConnected = true;
  readonly t = tracker();
  getContext(kind: string): CanvasRenderingContext2D | null {
    return kind === "2d" ? this.t.g : null;
  }
}

let bandHeight = 300;
/** When set, the band's measured height comes from its content (see the Decision 15 tests). */
let bandModel: ((band: FakeEl) => number) | null = null;
let madeCanvases: FakeCanvas[] = [];
let rafQueue: ((now: number) => void)[] = [];
let rafCalls = 0;

beforeAll(() => {
  installFakeDom(1440, 900);
  const doc = document as unknown as { createElement(t: string): unknown; documentElement: FakeEl };
  const make = doc.createElement.bind(doc) as (t: string) => FakeEl;
  doc.createElement = (t: string): unknown => {
    if (t === "canvas") {
      const c = new FakeCanvas();
      madeCanvases.push(c);
      return c;
    }
    const e = make(t);
    // The band's height is what the browser would measure (spec Decision 4: "the build measures them").
    Object.defineProperty(e, "getBoundingClientRect", {
      value: () => {
        if (!e.has("menu-band")) return e.rect;
        const hgt = bandModel === null ? bandHeight : bandModel(e);
        return { left: 0, top: 0, width: 976, height: hgt, right: 976, bottom: hgt };
      },
    });
    return e;
  };
  doc.documentElement = new FakeEl("html");
  const g = globalThis as unknown as Record<string, unknown>;
  g["requestAnimationFrame"] = (cb: (now: number) => void): number => {
    rafCalls++;
    rafQueue.push(cb);
    return rafQueue.length;
  };
  g["cancelAnimationFrame"] = () => undefined;
});

beforeEach(() => {
  madeCanvases = [];
  rafQueue = [];
  rafCalls = 0;
  bandHeight = 300;
  bandModel = null;
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- the peeks the tests use

/** Lanterns (league index 0, the orange slot) away, Herons (index 2) home, 7 to 10, 2nd quarter 14:53. */
const PEEK: SavePeek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 14 * 60 + 53, final: false, regulation: 4 };
const FINAL_PEEK: SavePeek = { ...PEEK, score: { away: 21, home: 24 }, period: 4, clock: 0, final: true };

// ================================================================= MB1: index.html as served

/** The inner HTML of the first element with this class (div nesting counted). */
function innerOfClass(cls: string, src = html): string | undefined {
  const open = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bclass="(?:[^"]*\\s)?${cls}(?:\\s[^"]*)?"[^>]*>`, "i").exec(src);
  if (open === null) return undefined;
  const tag = (open[1] ?? "").toLowerCase();
  let depth = 1;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  re.lastIndex = open.index + open[0].length;
  for (let mm = re.exec(src); mm !== null; mm = re.exec(src)) {
    depth += mm[1] === "/" ? -1 : 1;
    if (depth === 0) return src.slice(open.index + open[0].length, mm.index);
  }
  return undefined;
}
const textOf = (fragment: string): string => fragment.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

describe("MB1: index.html as served ships the band, no field box", () => {
  const menu = /<section\b[^>]*\bid="main-menu"[^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1] ?? "";

  it("MB1: #main-menu > .menu-frame.splash > .menu-band holds .menu-brand and .menu-rows-col", () => {
    expect(menu).toMatch(/<div\b[^>]*class="menu-frame splash"/);
    const frame = innerOfClass("menu-frame", menu) ?? "";
    const band = innerOfClass("menu-band", frame);
    expect(band, ".menu-band inside .menu-frame").toBeDefined();
    const brand = innerOfClass("menu-brand", band ?? "") ?? "";
    const rows = innerOfClass("menu-rows-col", band ?? "") ?? "";
    // The brand: h1.wordmark "Clipboard Football" with its two .wm-line spans, .menu-rule, p.tagline.
    const h1 = /<h1\b[^>]*class="wordmark"[^>]*>([\s\S]*?)<\/h1>/.exec(brand);
    expect(h1, "h1.wordmark in .menu-brand").not.toBeNull();
    expect(textOf(h1?.[1] ?? "")).toBe("Clipboard Football");
    expect((h1?.[1] ?? "").match(/class="wm-line"/g)).toHaveLength(2);
    expect(brand).toMatch(/class="menu-rule"/);
    expect(brand).toMatch(/<p\b[^>]*class="tagline"[^>]*>\s*Call the plays\. The X's and O's run them\.\s*<\/p>/);
    // The rows column: "Loading..." only.
    expect(rows).toMatch(/<p\b[^>]*class="menu-lead"/);
    expect(textOf(rows)).toBe("Loading...");
    // Brand first, then rows (reading order: brand left, rows right).
    expect((band ?? "").indexOf("menu-brand")).toBeLessThan((band ?? "").indexOf("menu-rows-col"));
  });

  it("MB1: .menu-cols and .menu-left are retired; no field box or canvas in the first paint (Decision 15)", () => {
    expect(html).not.toMatch(/menu-cols|menu-left/);
    expect(menu).not.toMatch(/menu-art-col|id="menu-art"|<canvas/);
  });

  it("MB1: #top-bar and #layout ship hidden; one h1 on the page", () => {
    expect(/<[a-z]+\b[^>]*\bid="top-bar"[^>]*>/.exec(html)?.[0]).toMatch(/\shidden(?=[\s>=/])/);
    expect(/<[a-z]+\b[^>]*\bid="layout"[^>]*>/.exec(html)?.[0]).toMatch(/\shidden(?=[\s>=/])/);
    expect(html.match(/<h1\b/gi)).toHaveLength(1);
  });
});

// ================================================================= MB2: menuLayout

describe("MB2: menuLayout, the one rule for the band, the wordmark and the field", () => {
  const lay = (windowWidth: number, windowHeight: number, textSize: number, bandH: number, canvas2d = true) => menuLayout({ windowWidth, windowHeight, textSize, canvas2d, bandHeight: bandH });

  it("MB2: the designed values sit in one place (DOM and code contract)", () => {
    expect(MENU_LAYOUT).toEqual({ rowsCol: 400, gap: 48, heroWord: 390, smallWord: 230, fieldGap: 32, minField: 640, maxText: 150 });
    expect(MENU_FIELD).toEqual({ lengthYards: 122, widthYards: COLUMN_YARDS, los: 35, box: { bottom: 10, top: 80 } });
    expect(COLUMN_YARDS).toBeCloseTo(55.3, 9);
  });

  it("MB2: the spec's six cases exactly", () => {
    expect(lay(1440, 900, 100, 300)).toEqual({ band: "two", hero: true, fieldWidth: 976 });
    expect(lay(1280, 720, 100, 300)).toEqual({ band: "two", hero: true, fieldWidth: 714 });
    expect(lay(1280, 720, 125, 375)).toEqual({ band: "two", hero: false, fieldWidth: null });
    expect(lay(900, 700, 100, 300)).toEqual({ band: "two", hero: false, fieldWidth: 670 });
    expect(lay(800, 536, 100, 470)).toEqual({ band: "one", hero: false, fieldWidth: null });
    expect(lay(1920, 1080, 150, 500)).toEqual({ band: "one", hero: false, fieldWidth: null });
  });

  it("MB2: canvas2d false gives no field at any size", () => {
    for (const [w, hh, t, b] of [[1440, 900, 100, 300], [3840, 2160, 100, 200], [1280, 720, 100, 300], [900, 700, 125, 300]] as const) expect(lay(w, hh, t, b, false).fieldWidth).toBeNull();
  });

  it("MB2: at 100%, hero iff W >= 838, two columns iff W >= 678 (W = min(1040, window - 64) - 64)", () => {
    // W = window - 128 under 1104 px.
    expect(lay(838 + 128, 2000, 100, 300)).toMatchObject({ band: "two", hero: true });
    expect(lay(837 + 128, 2000, 100, 300)).toMatchObject({ band: "two", hero: false });
    expect(lay(678 + 128, 2000, 100, 300)).toMatchObject({ band: "two", hero: false });
    expect(lay(677 + 128, 2000, 100, 300)).toMatchObject({ band: "one", hero: false });
    // Decision 2's worked case: 800 wide at 100% is W = 672, one column.
    expect(lay(800, 2000, 100, 300).band).toBe("one");
  });

  it("MB2: at 125%, two columns iff W >= 630 * 1.25 + 48 = 835.5; never hero (W is at most 976)", () => {
    expect(lay(836 + 128, 2000, 125, 300)).toMatchObject({ band: "two", hero: false });
    expect(lay(835 + 128, 2000, 125, 300)).toMatchObject({ band: "one", hero: false });
    expect(lay(3840, 2160, 125, 300)).toMatchObject({ band: "two", hero: false });
  });

  it("MB2: F = floor(min(W, H * 122 / 55.3)), H = window height - 96 - band; 640 shown, 639 hidden", () => {
    // Width-bound: W = 640 (a 768 px window) shows; 639 hides.
    expect(lay(768, 3000, 100, 300).fieldWidth).toBe(640);
    expect(lay(767, 3000, 100, 300).fieldWidth).toBeNull();
    // Height-bound: the smallest H with floor(H * 122 / 55.3) >= 640 is 291 (641.98...); H = 290 gives 639.
    expect(Math.floor((291 * 122) / 55.3)).toBe(641);
    expect(Math.floor((290 * 122) / 55.3)).toBe(639);
    expect(lay(1440, 96 + 400 + 291, 100, 400).fieldWidth).toBe(641);
    expect(lay(1440, 96 + 400 + 290, 100, 400).fieldWidth).toBeNull();
    // The worked case 1280x720 at 100%, band 300: H = 324, F = 714.
    expect(lay(1280, 720, 100, 300).fieldWidth).toBe(Math.floor((324 * 122) / 55.3));
    // The band's height moves F (it is an input, measured): a taller band shrinks the field.
    expect(lay(1280, 720, 100, 330).fieldWidth).toBe(Math.floor((294 * 122) / 55.3));
    expect(lay(1280, 720, 100, 340).fieldWidth).toBeNull();
  });

  it("MB2: text 150% and 200%: one column, small wordmark, no field, on every window", () => {
    for (const w of [800, 1280, 1920, 3840]) for (const t of [150, 200]) expect(lay(w, 2160, t, 200)).toEqual({ band: "one", hero: false, fieldWidth: null });
  });
});

// ================================================================= MB3: the app takes the band, wordmark and field from menuLayout

interface LoopSpy {
  running: boolean;
  runs: { width: number; art: unknown; still: boolean; scene: FieldScene; human: Team }[];
  scenes: { scene: FieldScene; human: Team }[];
  run(canvas: unknown, width: number, style: unknown, art: unknown, still: boolean, scene?: FieldScene, human?: Team): void;
  setScene(scene: FieldScene, human: Team): void;
  stop(): void;
}
function loopSpy(): LoopSpy {
  const spy: LoopSpy = {
    running: false,
    runs: [],
    scenes: [],
    run(_c, width, _s, a, still, scene, human) {
      spy.runs.push({ width, art: a, still, scene: scene ?? menuScene(null), human: human ?? "away" });
      spy.running = a !== null && !still;
    },
    setScene(scene, human) {
      spy.scenes.push({ scene, human });
    },
    stop() {
      spy.running = false;
    },
  };
  return spy;
}

interface MenuApp {
  readonly app: Record<string, unknown>;
  readonly menu: FakeEl;
  readonly loop: LoopSpy;
  readonly sent: unknown[];
  readonly timers: { fn: () => void; ms: number }[];
  call<T>(name: string, ...args: unknown[]): T;
  frame(): FakeEl;
}
function menuApp(o: { w?: number; h?: number; textSize?: 100 | 125 | 150 | 200; reduced?: boolean; hasSave?: boolean; storage?: boolean; checking?: boolean; canvas2d?: boolean; loading?: unknown; stack?: unknown[]; dataLoaded?: boolean } = {}): MenuApp {
  const win = window as unknown as Record<string, unknown>;
  win["innerWidth"] = o.w ?? 1440;
  win["innerHeight"] = o.h ?? 900;
  const timers: { fn: () => void; ms: number }[] = [];
  win["setTimeout"] = (fn: () => void, ms: number): number => (timers.push({ fn, ms }), timers.length);
  const g0 = simGame(1, "away");
  const hh = appHarness({ matchup: g0.matchup, human: g0.human, settings: { textSize: o.textSize ?? 100, reducedMotion: o.reduced === true ? "on" : "off" } });
  const menu = (hh.app["root"] as unknown as { menu: FakeEl }).menu;
  menu.setAttribute("class", "main-menu");
  const loop = loopSpy();
  const sent: unknown[] = [];
  const canvas = new FakeEl("canvas");
  canvas.setAttribute("id", "menu-art");
  canvas.setAttribute("class", "menu-art");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(hh.app, {
    game: null,
    stack: o.stack ?? [{ id: "title" }],
    client: { send: (m: unknown) => sent.push(m) },
    screenTrail: new FocusTrail(),
    menuArt: canvas,
    canvas2d: o.canvas2d ?? true,
    storage: o.storage ?? true,
    hasSave: o.hasSave ?? false,
    checking: o.checking ?? false,
    saveFailed: false,
    storageWarning: o.storage === false ? "saves aren't available in this browser window" : null,
    menuShown: null,
    heroEnter: undefined,
    splashLoop: loop,
    menuEnter: null,
    pressed: null,
    hlShown: null,
    autoHighlight: true,
    highlight: 0,
    menuArtKey: "",
    animator: { redraw: () => undefined },
    intro: null,
    loading: o.loading ?? null,
    reducedQuery: { matches: false, addEventListener: () => undefined },
    layoutNow: layoutFor(o.w ?? 1440, o.h ?? 900, TEMPLATES.field),
  });
  if (o.dataLoaded === false) Object.assign(hh.app, { ui: null, templates: null });
  return {
    app: hh.app,
    menu,
    loop,
    sent,
    timers,
    call: hh.call,
    frame: () => menu.elements[0] as FakeEl,
  };
}
const descendants = (e: FakeEl): FakeEl[] => e.all();
const byClass = (e: FakeEl, cls: string): FakeEl[] => descendants(e).filter((d) => d.has(cls));
const rowButtons = (e: FakeEl): FakeEl[] => descendants(e).filter((d) => d.tagName === "button" && d.has("row"));
const continueRow = (e: FakeEl): FakeEl | undefined => rowButtons(e).find((b) => b.attrs.get("data-key") === "2");

describe("MB3: app.ts sets small, band-one and no-art from menuLayout, and refits", () => {
  const cases = [
    { w: 1440, h: 900, t: 100, band: 300, small: false, one: false, field: 976 },
    { w: 1280, h: 720, t: 100, band: 300, small: false, one: false, field: 714 },
    { w: 1280, h: 720, t: 125, band: 375, small: true, one: false, field: null },
    { w: 900, h: 700, t: 100, band: 300, small: true, one: false, field: 670 },
    { w: 800, h: 536, t: 100, band: 470, small: true, one: true, field: null },
    { w: 1920, h: 1080, t: 150, band: 500, small: true, one: true, field: null },
  ] as const;
  for (const c of cases) {
    it(`MB3: ${c.w}x${c.h} at ${c.t}%, band ${c.band}: wordmark ${c.small ? "small" : "hero"}, ${c.one ? "one column" : "two columns"}, field ${String(c.field)}`, { timeout: 120_000 }, () => {
      bandHeight = c.band;
      const m = menuApp({ w: c.w, h: c.h, textSize: c.t });
      m.call("render");
      const f = m.frame();
      expect(f.has("menu-frame") && f.has("splash")).toBe(true);
      expect(byClass(f, "wordmark")[0]?.has("small")).toBe(c.small);
      expect(f.has("band-one")).toBe(c.one);
      expect(f.has("no-art")).toBe(c.field === null);
      // The band holds the brand and the rows column; the field box sits after the band, outside it.
      const band = byClass(f, "menu-band")[0] as FakeEl;
      expect(band.elements.map((e) => e.classes.find((k) => k.startsWith("menu-")))).toEqual(["menu-brand", "menu-rows-col"]);
      const artCol = byClass(f, "menu-art-col")[0];
      if (c.field === null) {
        // Hidden: no field box shows (no-art), and nothing is painted.
        expect(artCol === undefined || artCol.parentElement === null).toBe(true);
        expect(m.loop.runs.filter((r) => r.width > 0)).toEqual([]);
      } else {
        expect(artCol?.parentElement).toBe(f);
        expect(f.elements.indexOf(artCol as FakeEl)).toBeGreaterThan(f.elements.indexOf(band));
        expect(artCol?.elements[0]?.attrs.get("id")).toBe("menu-art");
        expect(m.loop.runs[m.loop.runs.length - 1]?.width).toBe(c.field);
      }
    });
  }

  it("MB3: no Canvas 2D: no-art at 1440x900", { timeout: 120_000 }, () => {
    const m = menuApp({ canvas2d: false });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
    expect(m.loop.runs).toEqual([]);
  });

  it("MB3: a resize recomputes: 1440x900 hero and field, then 800x536 one column, small, no field", { timeout: 120_000 }, () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    const win = window as unknown as Record<string, unknown>;
    win["innerWidth"] = 800;
    win["innerHeight"] = 536;
    bandHeight = 470;
    m.call("onResize");
    const f = m.frame();
    expect(f.has("band-one")).toBe(true);
    expect(f.has("no-art")).toBe(true);
    expect(byClass(f, "wordmark")[0]?.has("small")).toBe(true);
  });

  it("MB3: a text-size change recomputes: 1440x900 at 100% then 150% is one column, small, no field", { timeout: 120_000 }, () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    expect(m.frame().has("band-one")).toBe(false);
    (m.app["settings"] as { textSize: number }).textSize = 150;
    m.call("render");
    const f = m.frame();
    expect(f.has("band-one")).toBe(true);
    expect(f.has("no-art")).toBe(true);
    expect(byClass(f, "wordmark")[0]?.has("small")).toBe(true);
  });

  it("MB3: the field follows the band's measured height (it changes when Barlow arrives): 1280x720, band 300 shows 714, band 340 hides", { timeout: 120_000 }, () => {
    const m = menuApp({ w: 1280, h: 720 });
    bandHeight = 300;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    expect(m.loop.runs[m.loop.runs.length - 1]?.width).toBe(714);
    bandHeight = 340;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
  });

  it("MB3: document.fonts.ready re-renders the menu (static read: the fonts callback calls render)", () => {
    const cb = /whenCanvasFontsReady\(document\.fonts,\s*\(\)\s*=>\s*\{([\s\S]*?)\}\);/.exec(appSource)?.[1] ?? "";
    expect(cb).toMatch(/this\.render\(\)/);
    // The old one-off wordmark rule is gone: a second rule for the three classes would drift.
    expect(appSource).not.toMatch(/innerWidth\s*-\s*64\s*<\s*720/);
    expect(appSource).not.toMatch(/\bartShown\b|\bartColumnWidth\b/);
  });
});

// ================================================================= MB4: the landscape view

describe("MB4: menuFieldView, the whole field turned a quarter", () => {
  it("MB4: menuFieldView(976): s = 8.0 px per yard, height 442", () => {
    const v = menuFieldView(976, 14, 90);
    expect(v.s).toBe(8);
    expect(v.width).toBe(976);
    expect(v.height).toBe(442);
    expect(v.turn).toBe(90);
  });

  it("MB4: the whole field is in view: goal lines at 11 and 111 yards from the left edge, a boundary edge 1 yard in from each side", () => {
    const v = menuFieldView(976, 14, 90);
    const t = tracker();
    drawField(t.g, v, menuScene(null), 1);
    // Every painted thing lies inside the canvas box.
    for (const o of t.ops.filter((x) => x.op !== "fillText")) {
      const b = bbox(o);
      expect(b.x0, o.op).toBeGreaterThanOrEqual(-0.5);
      expect(b.x1, o.op).toBeLessThanOrEqual(976.5);
      expect(b.y0, o.op).toBeGreaterThanOrEqual(-0.5);
      expect(b.y1, o.op).toBeLessThanOrEqual(442.5);
    }
    // White paint running sideline to sideline (over 40 yards tall on screen) at an x.
    const across = (x: number): boolean =>
      t.ops.some((o) => {
        if (!same(o.op === "fillRect" || o.op === "fill" ? o.fill : o.stroke, COLOR.line)) return false;
        if (o.op === "stroke" || o.op === "strokeRect") return o.subpaths.some((p) => p.slice(1).some((q, i) => Math.abs(q.x - x) <= 3 && Math.abs((p[i] as Pt).x - x) <= 3 && Math.abs(q.y - (p[i] as Pt).y) >= 40 * 8));
        const b = bbox(o);
        return b.x1 - b.x0 <= 8 && Math.abs((b.x0 + b.x1) / 2 - x) <= 3 && b.y1 - b.y0 >= 40 * 8;
      });
    expect(across(11 * 8), "left goal line at x = 88").toBe(true);
    expect(across(111 * 8), "right goal line at x = 888").toBe(true);
    expect(across(1 * 8), "left end line at x = 8").toBe(true);
    expect(across(121 * 8), "right end line at x = 968").toBe(true);
  });

  it("MB4: turn 90 puts field yard 0 (the offense's own goal) left of yard 100; turn -90 right of it", () => {
    // The scene's bottom end zone is the offense's own (FieldScene): paint it in team color and find it.
    const scene = menuScene({ away: PEEK.away, home: PEEK.home });
    const own = scene.endZones?.bottom as string;
    const other = scene.endZones?.top as string;
    expect(own).toBeDefined();
    for (const turn of [90, -90] as const) {
      const v = menuFieldView(976, 14, turn);
      const t = tracker();
      drawField(t.g, v, scene, 1);
      const left = rectColorAt(t.ops, { x: 6 * 8, y: 221 });
      const right = rectColorAt(t.ops, { x: 116 * 8, y: 221 });
      if (turn === 90) {
        expect(same(left ?? "", own), `turn 90 left end zone ${String(left)}`).toBe(true);
        expect(same(right ?? "", other)).toBe(true);
      } else {
        expect(same(right ?? "", own), `turn -90 right end zone ${String(right)}`).toBe(true);
        expect(same(left ?? "", other)).toBe(true);
      }
    }
  });
});

// ================================================================= MB5: the neutral scene

describe("MB5: the neutral scene painted (no save)", () => {
  const v = menuFieldView(976, 14, 90);
  const t = tracker();
  drawField(t.g, v, menuScene(null), 1);

  it("MB5: menuScene(null) names no team, sets no end zone colors or ink, and leaves out both lines", () => {
    const s = menuScene(null);
    expect(s.bottomName).toBe("");
    expect(s.topName).toBe("");
    expect(s.homeName ?? "").toBe("");
    expect(s.endZones).toBeUndefined();
    expect(s.ink).toBeUndefined();
    expect(s.firstDown).toBeNull();
    expect(s.lines).toBe(false);
  });

  it("MB5: the only text is 18 yard numbers, upright, in two rows reading 10 20 30 40 50 40 30 20 10 at their yard lines", () => {
    const all = texts(t.ops);
    expect(all.filter((o) => !isNumber(o)).map((o) => o.text)).toEqual([]);
    expect(all).toHaveLength(18);
    for (const o of all) expect(Math.abs(o.angle ?? NaN), `${o.text} at ${o.angle}`).toBeLessThan(0.5);
    const top = all.filter((o) => (o.center?.y ?? 0) < v.height / 2).sort((a, b) => (a.center?.x ?? 0) - (b.center?.x ?? 0));
    const bottom = all.filter((o) => (o.center?.y ?? 0) >= v.height / 2).sort((a, b) => (a.center?.x ?? 0) - (b.center?.x ?? 0));
    const reading = ["10", "20", "30", "40", "50", "40", "30", "20", "10"];
    expect(top.map((o) => o.text)).toEqual(reading);
    expect(bottom.map((o) => o.text)).toEqual(reading);
    // At their yard lines: the k-th number sits on the line 10 * (k + 1) yards from the left goal line.
    for (const row of [top, bottom]) row.forEach((o, k) => expect(Math.abs((o.center?.x ?? 0) - (11 + 10 * (k + 1)) * 8), `${o.text} #${k}`).toBeLessThanOrEqual(16));
    // Inset 4 yards from the sidelines (the sidelines are 1 yard in from the canvas edges).
    for (const o of top) expect(o.center?.y ?? 0).toBeGreaterThan(1 * 8);
    for (const o of top) expect(o.center?.y ?? 0).toBeLessThan(12 * 8);
    for (const o of bottom) expect(o.center?.y ?? 0).toBeGreaterThan(v.height - 12 * 8);
  });

  it("MB5: each yard line is broken behind its number (no line paint across the digits)", () => {
    for (const n of texts(t.ops).filter(isNumber)) {
      const c = n.center as Pt;
      const cap = 0.7 * (n.px ?? 24);
      const lineX = Math.round((c.x / 8 - 11) / 10) * 10 * 8 + 11 * 8;
      const crossing = t.ops.filter(
        (o) =>
          o.op === "stroke" &&
          same(o.stroke, COLOR.line) &&
          o.subpaths.some((p) => p.slice(1).some((q, i) => {
            const a = p[i] as Pt;
            const vertical = Math.abs(a.x - lineX) <= 1.5 && Math.abs(q.x - lineX) <= 1.5;
            const lo = Math.min(a.y, q.y);
            const hi = Math.max(a.y, q.y);
            return vertical && lo < c.y + cap / 2 - 1 && hi > c.y - cap / 2 + 1;
          })),
      );
      expect(crossing, `the yard line at x ${lineX} runs through "${n.text}" at y ${c.y.toFixed(1)}`).toEqual([]);
    }
  });

  it("MB5: end zones filled color.turf; no stroke in color.signal; no cased line across the field (no line of scrimmage)", () => {
    expect(same(rectColorAt(t.ops, { x: 6 * 8, y: 221 }) ?? "", COLOR.turf)).toBe(true);
    expect(same(rectColorAt(t.ops, { x: 116 * 8, y: 221 }) ?? "", COLOR.turf)).toBe(true);
    expect(t.ops.filter((o) => (o.op === "stroke" || o.op === "strokeRect" || o.op === "fill" || o.op === "fillRect") && (same(o.stroke, COLOR.signal) && o.op.startsWith("stroke")))).toEqual([]);
    // The line of scrimmage is a color.los core cased in color.outlineDark across the field: no
    // outlineDark stroke spans 40 yards across, and no white line sits at the 35 that the yard line doesn't explain.
    const cased = t.ops.filter((o) => o.op === "stroke" && same(o.stroke, COLOR.outlineDark) && o.subpaths.some((p) => polyLen(p) >= 40 * 8));
    expect(cased).toEqual([]);
    const thick = t.ops.filter((o) => o.op === "stroke" && same(o.stroke, COLOR.los) && o.lineWidth > 3 && o.subpaths.some((p) => polyLen(p) >= 40 * 8));
    expect(thick, "a line wider than a goal line across the field").toEqual([]);
  });

  it("MB5: the neutral play: marks and paths only in color.line and color.outlineDark (the ball its own brown)", () => {
    const sc = splashPlay(art, v, 5);
    for (const step of [0, Math.floor(sc.steps / 2), sc.steps - 1]) {
      const p = tracker();
      paintSplash(p.g, v, sc, step, 1, menuScene(null).ink ?? NEUTRAL_INK);
      const strokes = p.ops.filter((o) => o.op === "stroke" || o.op === "strokeRect");
      const fills = p.ops.filter((o) => o.op === "fill" || o.op === "fillRect");
      expect(strokes.length).toBeGreaterThan(22);
      for (const o of strokes) expect([COLOR.line, COLOR.outlineDark].some((c) => same(c, o.stroke)), o.stroke).toBe(true);
      for (const o of fills) expect([COLOR.line, COLOR.outlineDark, COLOR.ball].some((c) => same(c, o.fill)), o.fill).toBe(true);
    }
  });
});

// ================================================================= MB6: the matchup scene

describe("MB6: the matchup scene (Lanterns away, Herons home)", () => {
  const v = menuFieldView(976, 14, 90);
  const slots = matchupSlots(PEEK.away.index, PEEK.home.index);
  const paint = (away: string, home: string): Op[] => {
    const t = tracker();
    drawField(t.g, v, menuScene({ away: { ...PEEK.away, nickname: away }, home: { ...PEEK.home, nickname: home } }), 1);
    return t.ops;
  };
  const ops = paint("Lanterns", "Herons");
  const words = texts(ops).filter((o) => !isNumber(o));

  it("MB6: the text is LANTERNS, HERONS (end zone) and HERONS (midfield), plus the 18 yard numbers and nothing else", () => {
    expect(words.map((o) => o.text).sort()).toEqual(["HERONS", "HERONS", "LANTERNS"]);
    expect(texts(ops).filter(isNumber)).toHaveLength(18);
  });

  it("MB6: the left end zone fills away's TEAM_END_ZONE slot and says LANTERNS bottom to top", () => {
    expect(same(rectColorAt(ops, { x: 6 * 8, y: 221 }) ?? "", TEAM_END_ZONE[slots.away] as string)).toBe(true);
    const name = words.find((o) => o.text === "LANTERNS") as Op;
    expect(name.center?.x ?? 0).toBeGreaterThan(1 * 8);
    expect(name.center?.x ?? 0).toBeLessThan(11 * 8);
    expect(Math.abs((name.center?.y ?? 0) - 221)).toBeLessThan(20);
    expect(name.angle ?? NaN).toBeCloseTo(-90, 3);
    expect(same(name.fill, COLOR.line)).toBe(true);
  });

  it("MB6: the right end zone fills home's TEAM_END_ZONE slot and says HERONS top to bottom", () => {
    expect(same(rectColorAt(ops, { x: 116 * 8, y: 221 }) ?? "", TEAM_END_ZONE[slots.home] as string)).toBe(true);
    const name = words.find((o) => o.text === "HERONS" && (o.center?.x ?? 0) > 111 * 8) as Op;
    expect(name, "HERONS in the right end zone").toBeDefined();
    expect(name.center?.x ?? 0).toBeLessThan(121 * 8);
    expect(name.angle ?? NaN).toBeCloseTo(90, 3);
    expect(same(name.fill, COLOR.line)).toBe(true);
  });

  it("MB6: HERONS at midfield in color.midfieldPaint, upright, centered on the 50", () => {
    const mid = words.find((o) => o.text === "HERONS" && Math.abs((o.center?.x ?? 0) - 61 * 8) < 40) as Op;
    expect(mid, "HERONS at the 50").toBeDefined();
    expect(same(mid.fill, COLOR.midfieldPaint)).toBe(true);
    expect(Math.abs(mid.angle ?? NaN)).toBeLessThan(0.5);
    expect(Math.abs((mid.center?.y ?? 0) - 221)).toBeLessThan(20);
  });

  it("MB6: end zone name size: 57 px for LANTERNS at 8 px per yard (the 5-yard cap height)", () => {
    const name = words.find((o) => o.text === "LANTERNS") as Op;
    expect(Math.abs((name.px ?? 0) - 57)).toBeLessThanOrEqual(1);
  });

  it("MB6: end zone name size: 53 px for BADGERHOUNDS (the 0.8-of-53.3-yards width limit), with a Barlow-like advance", () => {
    // The measuring canvas gives 0.476 em a letter plus the 0.06 em spacing: about Barlow Condensed
    // 700's average advance, which the spec's 53 px figure came from.
    const b = texts(paint("Badgerhounds", "Herons")).find((o) => o.text === "BADGERHOUNDS") as Op;
    expect(b, "BADGERHOUNDS drawn").toBeDefined();
    expect(Math.abs((b.px ?? 0) - 53)).toBeLessThanOrEqual(1);
    expect(b.px ?? 0).toBeGreaterThanOrEqual(28);
  });

  it("MB6: the scene's ink is matchupInk's, so the menu wears the game's colors", () => {
    const ink = matchupInk(PEEK.away.index, PEEK.home.index);
    const s = menuScene({ away: PEEK.away, home: PEEK.home });
    expect(s.endZones).toEqual({ bottom: ink.away.endZone, top: ink.home.endZone });
    expect(s.ink?.O).toEqual({ fill: ink.away.fill, ring: ink.away.ring });
    expect(s.ink?.X).toEqual({ fill: ink.home.fill, ring: ink.home.ring });
    expect(s.lines).toBe(false);
  });
});

// ================================================================= the loop, driven frame by frame

interface Frame {
  readonly ops: Op[];
  readonly now: number;
}
/** Runs a SplashLoop on a fake canvas and records each frame's main-canvas paint. */
function driveLoop(o: { scene: FieldScene; human: Team; still?: boolean; frames: number; onFrame?: (i: number, loop: SplashLoop) => void; width?: number }): { frames: Frame[]; canvas: FakeCanvas; loop: SplashLoop; offscreens: () => FakeCanvas[] } {
  vi.spyOn(Math, "random").mockReturnValue(0.123);
  let now = 10_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const loop = new SplashLoop();
  vi.mocked(Math.random).mockRestore();
  const canvas = new FakeCanvas();
  madeCanvases = [];
  canvas.t.ops = [];
  loop.run(canvas as unknown as HTMLCanvasElement, o.width ?? 976, TEMPLATES.field, art, o.still ?? false, o.scene, o.human);
  const frames: Frame[] = [{ ops: canvas.t.ops, now }];
  for (let i = 0; i < o.frames; i++) {
    const cb = rafQueue.shift();
    if (cb === undefined) break;
    canvas.t.ops = [];
    now += 1000 / 60;
    cb(now);
    frames.push({ ops: canvas.t.ops, now });
    o.onFrame?.(i, loop);
  }
  loop.stop();
  return { frames, canvas, loop, offscreens: () => madeCanvases };
}
/** Each frame's offense disc fill (first disc), or null when no marks are drawn. */
const offenseFill = (f: Frame): string | null => {
  const d = discs(f.ops)[0];
  return d === undefined ? null : normColor(d.fill);
};
const runs = (xs: readonly (string | null)[]): string[] => xs.filter((x): x is string => x !== null).filter((x, i, a) => i === 0 || a[i - 1] !== x);

// ================================================================= MB7: ink by loop

describe("MB7: who has the ball, in whose colors, which way", () => {
  const ink = matchupInk(PEEK.away.index, PEEK.home.index);
  const scene = menuScene({ away: PEEK.away, home: PEEK.home });
  const LOOP_FRAMES = Math.ceil(((SPLASH_LOOP.fadeIn + SPLASH_LOOP.set + 7000 + SPLASH_LOOP.hold + SPLASH_LOOP.fadeOut) * 3.2) / (1000 / 60));

  for (const human of ["home", "away"] as const) {
    it(`MB7: human ${human}: loop 0 is ${human}'s ball, then the other team, alternating; offense in its fill, defense in the other's`, { timeout: 180_000 }, () => {
      const d = driveLoop({ scene, human, frames: LOOP_FRAMES });
      const other: Team = human === "home" ? "away" : "home";
      const seq = runs(d.frames.map(offenseFill));
      expect(seq.length, "at least three loops ran").toBeGreaterThanOrEqual(3);
      expect(seq.slice(0, 3)).toEqual([normColor(ink[human].fill), normColor(ink[other].fill), normColor(ink[human].fill)]);
      // In each frame the X's wear the defense's fill, and the O's ring is the offense's ring.
      for (const f of d.frames) {
        const o = offenseFill(f);
        if (o === null) continue;
        const off: Team = o === normColor(ink.home.fill) ? "home" : "away";
        const def: Team = off === "home" ? "away" : "home";
        for (const x of crosses(f.ops)) expect(normColor(x.stroke)).toBe(normColor(ink[def].fill));
        const discR = discs(f.ops)[0]?.arcs[0]?.r ?? 0;
        // The O mark's ring: the same radius as its disc (the ball's outline is a smaller ellipse).
        const rings = f.ops.filter((r) => r.op === "stroke" && r.lineWidth === 1.5 && r.arcs.length === 1 && Math.abs((r.arcs[0]?.r ?? 0) - discR) < 0.25);
        for (const r of rings) expect(normColor(r.stroke)).toBe(normColor(ink[off].ring ?? ""));
      }
    });
  }

  it("MB7: away's offense attacks right (lined up left of the defense, behind its own 35); home's attacks left", { timeout: 180_000 }, () => {
    const v = menuFieldView(976, markPx, 90);
    for (const offense of ["away", "home"] as const) {
      const d = driveLoop({ scene, human: offense, frames: 40 });
      // The first painted frame of loop 0: the set, at the offense's own 35.
      const f = d.frames.find((x) => discs(x.ops).length === 11) as Frame;
      expect(f, "a frame with 11 discs").toBeDefined();
      const ox = discs(f.ops).map((o) => o.arcs[0]?.c.x ?? NaN);
      const xx = crosses(f.ops).map((o) => crossCenter(o).x);
      expect(xx).toHaveLength(11);
      const mean = (a: number[]): number => a.reduce((s, q) => s + q, 0) / a.length;
      const los = offense === "away" ? toScreen(v, 90, 0, 35).x : toScreen(v, -90, 0, 35).x;
      if (offense === "away") {
        expect(mean(ox)).toBeLessThan(mean(xx));
        for (const x of ox) expect(x).toBeLessThanOrEqual(los + 1);
      } else {
        expect(mean(ox)).toBeGreaterThan(mean(xx));
        for (const x of ox) expect(x).toBeGreaterThanOrEqual(los - 1);
      }
    }
  });

  it("MB7: no save: NEUTRAL_INK every loop, both sides", { timeout: 180_000 }, () => {
    const d = driveLoop({ scene: menuScene(null), human: "away", frames: LOOP_FRAMES });
    expect(new Set(d.frames.map(offenseFill).filter((x) => x !== null))).toEqual(new Set([normColor(COLOR.line)]));
    for (const f of d.frames) {
      for (const x of crosses(f.ops)) expect(same(x.stroke, COLOR.line)).toBe(true);
      for (const p of pathStrokes(f.ops, [3, 5.5, 2, 4])) expect([COLOR.line, COLOR.outlineDark].some((c) => same(c, p.stroke)), p.stroke).toBe(true);
    }
  });
});

// ================================================================= MB8: the play's box

describe("MB8: every mark stays between the offense's own 10 and the opponent's 20, inside the sidelines", () => {
  for (const width of [640, 976]) {
    for (const turn of [90, -90] as const) {
      it(`MB8: 120 seeds at ${width} px, turn ${turn}`, { timeout: 300_000 }, () => {
        const v = menuFieldView(width, markPx, turn);
        for (let seed = 0; seed < 120; seed++) {
          const p = splashPlay(art, v, seed);
          const n = p.sides.length;
          expect(n).toBe(22);
          for (let i = 0; i < p.steps; i++) {
            for (let j = 0; j < n; j++) {
              const x = p.pos[(i * n + j) * 2] ?? NaN;
              const y = p.pos[(i * n + j) * 2 + 1] ?? NaN;
              if (!(y >= 10 && y <= 80 && x >= 0 && x <= 53.3)) expect.fail(`seed ${seed} step ${i} mark ${j} (${p.sides[j]} ${p.positions[j]}) at x ${x.toFixed(2)}, y ${y.toFixed(2)}`);
            }
          }
        }
      });
    }
  }
});

// ================================================================= MB9: one loop painted

describe("MB9: the set's designed paths, the fade at the snap, the draw-on, the whistle, the one dotted line", () => {
  const v = menuFieldView(976, markPx, 90);
  const r = v.markPx / 2;
  const S = (q: Pt): Pt => toScreen(v, 90, q.x, q.y);
  const plays = Array.from({ length: 16 }, (_, seed) => splashPlay(art, v, seed));
  const paintAt = (p: SplashScript, step: number): Op[] => {
    const t = tracker();
    paintSplash(t.g, v, p, step, 1, NEUTRAL_INK);
    return t.ops;
  };
  const fadeSteps = Math.ceil(DUR.base / ((1000 * 1) / 60));

  it("MB9: the screen mapping matches the painted marks (sanity: O discs sit where the script puts them)", () => {
    const p = plays[0] as SplashScript;
    const ops = paintAt(p, 0);
    const n = p.sides.length;
    const want = p.sides.map((s, j) => ({ s, q: S({ x: p.pos[j * 2] ?? 0, y: p.pos[j * 2 + 1] ?? 0 }) })).filter((m) => m.s === "O");
    const got = discs(ops).map((o) => o.arcs[0]?.c as Pt);
    expect(got).toHaveLength(11);
    for (const g of got) expect(Math.min(...want.map((w) => segLen(w.q, g)))).toBeLessThan(0.5);
    expect(n).toBe(22);
  });

  it("MB9: at the set every designed path draws at full strength with its end: arrowheads, block ticks, defense dots", () => {
    for (const p of plays.slice(0, 6)) {
      const ops = paintAt(p, 0);
      const strokes = pathDraws(ops);
      expect(strokes.length).toBeGreaterThan(0);
      expect(strokes.every((o) => o.alpha === 1), "full strength at the set").toBe(true);
      // Ring passes under each fill: offense 5.5, defense 4.
      expect(pathStrokes(ops, [5.5]).length).toBeGreaterThan(0);
      expect(pathStrokes(ops, [4]).length).toBeGreaterThan(0);
      const dots = ops.filter((o) => o.op === "fill" && o.arcs.length === 1 && (o.arcs[0]?.r ?? 0) > 1 && (o.arcs[0]?.r ?? 0) <= 3);
      // Paths that reach past their own mark's edge (the play card's rule cuts each path back to it).
      for (const d of p.designed.filter((x) => polyLen(x.points.map(S)) >= r + 1 + v.s / 2)) {
        const start = S(d.points[0] as Pt);
        const w = d.side === "O" ? 3 : 2;
        const hits = strokes.filter((o) => o.width === w && segLen(o.poly[0] as Pt, start) < 1);
        expect(hits.length, `${p.call.formation}/${p.call.play} ${d.side} ${d.slot} ${d.kind}: drawn at the set`).toBeGreaterThan(0);
        const hit = hits.find((o) => distToPoly(o.poly[o.poly.length - 1] as Pt, d.points.map(S)) < 1 && segLen(o.poly[o.poly.length - 1] as Pt, S(d.points[d.points.length - 1] as Pt)) < v.markPx) ?? hits[0];
        if (hit === undefined) continue;
        const tip = hit.poly[hit.poly.length - 1] as Pt;
        if (d.side === "X") expect(dots.some((o) => segLen(o.arcs[0]?.c as Pt, tip) < 1), `${d.slot} ends in a dot`).toBe(true);
        else if (d.end === "arrow") expect(hit.cap, `${d.slot} arrowhead`).toBe("arrow");
        else if (d.end === "block") expect(hit.cap, `${d.slot} block tick`).toBe("block");
      }
      expect(p.designed.some((d) => d.side === "O" && d.end === "arrow")).toBe(true);
      expect(p.designed.some((d) => d.side === "X")).toBe(true);
    }
  });

  it(`MB9: after the snap the designed paths fade out over dur.base (${DUR.base} ms): faint between, gone from step ${fadeSteps}`, () => {
    const p = plays.find((x) => x.whistleStep > fadeSteps + 5) as SplashScript;
    let last = 1;
    for (let step = 1; step < fadeSteps; step++) {
      const faint = pathStrokes(paintAt(p, step)).filter((o) => o.alpha < 1);
      expect(faint.length, `step ${step}: the designed paths are still fading`).toBeGreaterThan(0);
      const a = Math.max(...faint.map((o) => o.alpha));
      expect(a).toBeLessThanOrEqual(last);
      last = a;
    }
    for (const step of [fadeSteps, fadeSteps + 1, fadeSteps + 10]) expect(pathStrokes(paintAt(p, step)).filter((o) => o.alpha < 1), `step ${step}`).toEqual([]);
  });

  it("MB9: during the live play each path is on its designed path, starts at its mark's start, and is never longer than his distance along it", { timeout: 120_000 }, () => {
    let checked = 0;
    for (const p of plays) {
      const n = p.sides.length;
      for (let step = fadeSteps; step < p.whistleStep; step += 7) {
        const ops = paintAt(p, step);
        for (const o of pathDraws(ops)) {
          const side = o.width === 3 ? "O" : "X";
          const poly = o.poly;
          const j = p.routes.findIndex((rt, k) => p.sides[k] === side && rt.points.length >= 2 && segLen(S(rt.points[0] as Pt), poly[0] as Pt) < 1);
          expect(j, `seed path at step ${step} starts at no ${side} mark's start`).toBeGreaterThanOrEqual(0);
          const route = (p.routes[j]?.points ?? []).map(S);
          for (const q of poly) expect(distToPoly(q, route), `off the designed path at step ${step}`).toBeLessThan(0.5);
          const along = p.along[step * n + j] ?? 0;
          expect(polyLen(poly) / v.s, `mark ${j} at step ${step}: drawn ${(polyLen(poly) / v.s).toFixed(2)} yd, along ${along.toFixed(2)} yd`).toBeLessThanOrEqual(along + 1e-3);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it("MB9: a mark's distance along his path never shrinks and never passes its end", () => {
    for (const p of plays) {
      const n = p.sides.length;
      for (let j = 0; j < n; j++) {
        const len = p.routes[j]?.length ?? 0;
        for (let i = 1; i < p.steps; i++) {
          const a = p.along[i * n + j] ?? 0;
          const b = p.along[(i - 1) * n + j] ?? 0;
          expect(a).toBeGreaterThanOrEqual(b - 1e-6);
          expect(a).toBeLessThanOrEqual(len + 1e-3);
        }
      }
    }
  });

  it("MB9: from the whistle every designed path is drawn in full with its end cap (DESIGN.md Draw-on: after the whistle every path is drawn in full)", () => {
    const short: string[] = [];
    for (const p of plays) {
      for (const step of [p.whistleStep, p.steps - 1]) {
        const ops = paintAt(p, step);
        const strokes = pathDraws(ops);
        p.routes.forEach((rt, j) => {
          if (rt.points.length < 2 || rt.length < 0.5) return;
          const side = p.sides[j];
          const start = S(rt.points[0] as Pt);
          const hit = strokes.find((o) => o.width === (side === "O" ? 3 : 2) && segLen(o.poly[0] as Pt, start) < 1);
          const drawn = hit === undefined ? 0 : polyLen(hit.poly) / v.s;
          // In full: the whole designed path, less at most the mark's edge cut where he stands on its end.
          if (drawn < rt.length - (r + 1) / v.s - 0.05) short.push(`seed ${plays.indexOf(p)} step ${step} ${side} ${p.positions[j]}: ${drawn.toFixed(1)} of ${rt.length.toFixed(1)} yd`);
          if (hit === undefined) return;
          if (side === "O" && rt.end === "arrow") expect(hit.cap, "arrowhead at the whistle").toBe("arrow");
          if (side === "O" && rt.end === "block") expect(hit.cap, "block tick at the whistle").toBe("block");
          if (side === "X") {
            const tip = hit.poly[hit.poly.length - 1] as Pt;
            expect(ops.some((o) => o.op === "fill" && o.arcs.length === 1 && (o.arcs[0]?.r ?? 0) <= 3 && segLen(o.arcs[0]?.c as Pt, tip) < 1), "defense dot at the whistle").toBe(true);
          }
        });
      }
    }
    expect(short, `${short.length} paths not drawn in full at the whistle`).toEqual([]);
  });

  it("MB9: the only dashed stroke on the canvas is the ball's flight (color.line, 2 px, dash 2 5), and only after the throw", () => {
    for (const p of plays) {
      for (let step = 0; step < p.steps; step += 5) {
        const ops = paintAt(p, step);
        const dashed = ops.filter((o) => (o.op === "stroke" || o.op === "strokeRect") && o.dash.length > 0);
        const flying = p.throwStep >= 0 && step > p.throwStep;
        expect(dashed.length, `step ${step}`).toBe(flying ? 1 : 0);
        for (const o of dashed) {
          expect(same(o.stroke, COLOR.line)).toBe(true);
          expect(o.dash).toEqual([2, 5]);
          expect(o.lineWidth).toBe(2);
        }
      }
    }
    expect(plays.some((p) => p.throwStep >= 0)).toBe(true);
  });

  it("MB9: the play writes no text and no rects (no label, ring, flag, down tag or result)", () => {
    for (const p of plays.slice(0, 6)) {
      for (const step of [0, Math.floor(p.steps / 2), p.whistleStep, p.steps - 1]) {
        const ops = paintAt(p, step);
        expect(texts(ops).map((o) => o.text)).toEqual([]);
        expect(ops.filter((o) => o.op === "fillRect" || o.op === "strokeRect")).toEqual([]);
        // Rings and focus rings would be arcs over a mark's size: only marks (r about markPx / 2) and dots.
        const big = ops.filter((o) => o.arcs.some((a) => a.r > v.markPx / 2 + 1));
        expect(big).toEqual([]);
      }
    }
  });
});

// ================================================================= MB10: the field painted once

describe("MB10: the field is painted once per (width, device pixel ratio, scene)", () => {
  it("MB10: over 60 frames the yard numbers are drawn once (offscreen), and each frame copies the cached field", { timeout: 120_000 }, () => {
    const d = driveLoop({ scene: menuScene({ away: PEEK.away, home: PEEK.home }), human: "home", frames: 60 });
    expect(d.frames.length).toBe(61);
    const mainText = d.frames.flatMap((f) => texts(f.ops));
    expect(mainText, "the visible canvas draws no field text itself").toEqual([]);
    const offText = d.offscreens().flatMap((c) => texts(c.t.ops).filter(isNumber));
    expect(offText).toHaveLength(18);
    for (const f of d.frames.slice(1)) {
      const copies = f.ops.filter((o) => o.op === "drawImage");
      expect(copies, "one copy of the cached field a frame").toHaveLength(1);
      expect(d.offscreens()).toContain(copies[0]?.image);
    }
  });
});

// ================================================================= MB11: the worker's save peek

describe("MB11: peekSave / savePeek, read only", () => {
  const g = simGame(41, "away");
  const steps = g.sent.filter((m): m is Extract<FromWorker, { t: "step" }> => m.t === "step");
  const peekOf = (save: unknown): { reply: FromWorker | undefined; session: Session } => {
    const sent: FromWorker[] = [];
    const session = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    session.handle({ t: "peekSave", save });
    return { reply: sent[sent.length - 1], session };
  };
  const resumeOf = (save: unknown): Extract<FromWorker, { t: "step" }> => {
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "resume", save });
    const first = sent[0];
    if (first?.t !== "step") throw new Error(`resume gave ${String(first?.t)}`);
    return first;
  };

  it("MB11: the protocol accepts both messages and checks the peek's shape", () => {
    expect(isToWorker({ t: "peekSave", save: { any: 1 } })).toBe(true);
    expect(isFromWorker({ t: "savePeek", peek: null })).toBe(true);
    expect(isFromWorker({ t: "savePeek", peek: PEEK })).toBe(true);
    expect(isFromWorker({ t: "savePeek", peek: { ...PEEK, away: { index: 0 } } })).toBe(false);
    expect(isFromWorker({ t: "savePeek", peek: { ...PEEK, final: "no" } })).toBe(false);
  });

  it("MB11: for a usable save the peek equals what resuming it shows at its first step: both teams, the human, score, period, clock, final", { timeout: 300_000 }, () => {
    const cuts = [3, 40, Math.floor(steps.length / 2), steps.length - 2, steps.length - 1];
    let compared = 0;
    for (const cut of cuts) {
      const at = steps[cut];
      if (at === undefined) continue;
      const save = JSON.parse(JSON.stringify(at.save)) as unknown;
      const { reply } = peekOf(save);
      expect(reply?.t).toBe("savePeek");
      if (reply?.t !== "savePeek") continue;
      const resumed = resumeOf(save);
      const s = resumed.state;
      if (s === null) continue;
      const shown = resumed.request?.state === undefined ? s : { ...s, ...resumed.request.state };
      expect(reply.peek, `cut ${cut}`).not.toBeNull();
      expect(reply.peek).toMatchObject({
        away: { index: resumed.matchup.away.index, nickname: resumed.matchup.away.nickname },
        home: { index: resumed.matchup.home.index, nickname: resumed.matchup.home.nickname },
        human: resumed.human,
        score: { away: shown.score.away, home: shown.score.home },
        period: shown.period,
        clock: shown.clock,
        final: shown.phase === "final",
      });
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(4);
    // The finished game's save says final.
    const last = steps[steps.length - 1];
    const { reply } = peekOf(JSON.parse(JSON.stringify(last?.save)));
    expect(reply?.t === "savePeek" && reply.peek?.final).toBe(true);
  });

  it("MB11: an older or damaged save, or a log that doesn't replay, peeks null", () => {
    const good = steps[10]?.save as SaveData;
    const bad: unknown[] = [{ ...good, dataHash: "other" }, { ...good, codeHash: "an-older-build" }, { nonsense: true }, null, "save", { ...good, human: "both" }, { ...good, log: good.log.map((a, i) => (i === 2 ? { seq: a.seq, path: ["teleport"] } : a)) }];
    for (const save of bad) {
      const { reply } = peekOf(save);
      expect(reply, JSON.stringify(save)?.slice(0, 60)).toEqual({ t: "savePeek", peek: null });
    }
  });

  it("MB11: the worker's game is the same object before and after a peek, and still plays on", () => {
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    expect((s as unknown as { game: unknown }).game ?? null).toBeNull();
    s.handle({ t: "peekSave", save: JSON.parse(JSON.stringify(steps[20]?.save)) });
    expect((s as unknown as { game: unknown }).game ?? null, "a peek starts no game").toBeNull();
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 77, human: "home" });
    const first = sent[sent.length - 1];
    if (first?.t !== "step" || first.request === null) throw new Error("no request");
    const before = (s as unknown as { game: unknown }).game;
    s.handle({ t: "peekSave", save: JSON.parse(JSON.stringify(steps[steps.length - 1]?.save)) });
    expect(sent[sent.length - 1]?.t).toBe("savePeek");
    expect((s as unknown as { game: unknown }).game).toBe(before);
    // The game still takes its own request's answer and stays the seed-77 game.
    s.handle({ t: "answer", answer: { seq: first.request.seq, path: [first.request.screens[0]?.options[0]?.id ?? ""] } });
    const next = sent[sent.length - 1];
    expect(next?.t).toBe("step");
    if (next?.t === "step") expect(next.matchup).toEqual(first.matchup);
  });

  it("MB11: a finished game's save answers inside the 250 ms budget (median of 5 on this machine, 3x allowance in CI)", { timeout: 120_000 }, () => {
    const save = JSON.parse(JSON.stringify(steps[steps.length - 1]?.save)) as unknown;
    const s = new Session(prepared(), () => undefined);
    s.handle({ t: "peekSave", save });
    const times: number[] = [];
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      s.handle({ t: "peekSave", save });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    console.info(`MB11 peek of a finished game's save: ${times.map((x) => x.toFixed(0)).join(", ")} ms`);
    // Same CI allowance as the engine speed test (purity-speed C9): shared runners are slower.
    const budget = process.env["CI"] === undefined ? 250 : 750;
    expect(times[2]).toBeLessThanOrEqual(budget);
  });
});

// ================================================================= MB12: Continue's mini bug note

describe("MB12: Continue carries a mini bug when the save can be read", () => {
  const peekApp = (peek: SavePeek | null, o: { highlight?: number } = {}): MenuApp => {
    const m = menuApp({ hasSave: true });
    m.call("onWorker", { t: "savePeek", peek });
    if (o.highlight !== undefined) {
      m.app["autoHighlight"] = false;
      m.app["highlight"] = o.highlight;
      m.call("render");
    }
    return m;
  };

  it('MB12: the note reads "Lanterns 7, Herons 10, 2nd 14:53", the bug\'s own periodText and clockText', { timeout: 120_000 }, () => {
    expect(periodText(2, 4)).toBe("2nd");
    expect(clockText(893)).toBe("14:53");
    const b = continueRow(peekApp(PEEK).frame()) as FakeEl;
    expect(b.attrs.get("aria-disabled")).toBeUndefined();
    const note = byClass(b, "note")[0] as FakeEl;
    expect(note.textContent.replace(/\s+/g, " ").trim()).toBe("Lanterns 7, Herons 10, 2nd 14:53");
  });

  it('MB12: a finished game\'s save: "Lanterns 21, Herons 24, Final"', { timeout: 120_000 }, () => {
    const b = continueRow(peekApp(FINAL_PEEK).frame()) as FakeEl;
    expect((byClass(b, "note")[0] as FakeEl).textContent.replace(/\s+/g, " ").trim()).toBe("Lanterns 21, Herons 24, Final");
  });

  it("MB12: overtime and a late clock take the bug's text too (OT, m:ss)", { timeout: 120_000 }, () => {
    const p = { ...PEEK, period: 5, clock: 125.4 };
    const b = continueRow(peekApp(p).frame()) as FakeEl;
    expect((byClass(b, "note")[0] as FakeEl).textContent.replace(/\s+/g, " ").trim()).toBe(`Lanterns 7, Herons 10, ${periodText(5, 4)} ${clockText(125.4)}`);
  });

  it("MB12: two swatches, away then home, in the matchup's fills, aria-hidden, the dark tier with its ring class", { timeout: 120_000 }, () => {
    const b = continueRow(peekApp(PEEK).frame()) as FakeEl;
    const sw = byClass(b, "swatch");
    expect(sw).toHaveLength(2);
    const fills = matchupSwatches(PEEK.away.index, PEEK.home.index);
    expect(sw.map((s) => normColor(s.style["background"] ?? s.style["backgroundColor"] ?? ""))).toEqual([normColor(fills.away), normColor(fills.home)]);
    for (const s of sw) expect(s.attrs.get("aria-hidden")).toBe("true");
    sw.forEach((s, i) => expect(s.has("dark")).toBe(darkTier(i === 0 ? fills.away : fills.home)));
  });

  it("MB12: hud.teamSwatch is 12 px with an inset ring, stronger on the dark tier", () => {
    const rule = (sel: string): string => /\{([^}]*)\}/.exec(css.slice(css.search(new RegExp(`(^|[}\\s,])${sel.replace(/\./g, "\\.")}\\s*[,{]`, "m"))))?.[1] ?? "";
    const base = rule(".swatch");
    expect(base).toMatch(/width:\s*12px/);
    expect(base).toMatch(/height:\s*12px/);
    expect(base).toMatch(/box-shadow:\s*inset\b/);
    expect(css).toMatch(/\.swatch\.dark\s*\{[^}]*box-shadow:\s*inset\b/);
  });

  it('MB12: the accessible name is "Continue, Lanterns 7, Herons 10, 2nd 14:53"; the swatches add nothing to it', { timeout: 120_000 }, () => {
    const b = continueRow(peekApp(PEEK).frame()) as FakeEl;
    expect(b.attrs.get("aria-label")).toBe("Continue, Lanterns 7, Herons 10, 2nd 14:53");
  });

  it("MB12: each swatch, name, score group stays on one line (white-space: nowrap); the note wraps between groups", { timeout: 120_000 }, () => {
    const b = continueRow(peekApp(PEEK).frame()) as FakeEl;
    const groups = byClass(b, "swatch").map((s) => s.parentElement as FakeEl);
    expect(groups.map((gr) => gr.textContent.replace(/\s+/g, " ").trim())).toEqual(["Lanterns 7,", "Herons 10,"]);
    for (const gr of groups) {
      const cls = gr.classes;
      expect(cls.length, "the group has a class to style").toBeGreaterThan(0);
      const nowrap = cls.some((c) => new RegExp(`\\.${c}\\s*\\{[^}]*white-space:\\s*nowrap`).test(css));
      expect(nowrap, `.${cls.join(".")} white-space: nowrap`).toBe(true);
    }
    // The note itself may wrap (no nowrap on it).
    const note = byClass(b, "note")[0] as FakeEl;
    for (const c of note.classes) expect(new RegExp(`(^|[}\\s])\\.${c}\\s*\\{[^}]*white-space:\\s*nowrap`).test(css), `.${c}`).toBe(false);
  });

  it("MB12: the note is chalk at rest and selected; every chalkSoft note rule an on row can meet has a chalk bug-note override", { timeout: 120_000 }, () => {
    const note = byClass(continueRow(peekApp(PEEK, { highlight: 0 }).frame()) as FakeEl, "note")[0] as FakeEl;
    const extra = note.classes.filter((c) => c !== "note");
    expect(extra.length, "the bug note has its own class").toBeGreaterThan(0);
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((mm) => ({ sels: (mm[1] ?? "").split(",").map((s) => s.trim().replace(/\s+/g, " ")), body: mm[2] ?? "" }));
    const colorOf = (body: string): string | undefined => /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1]?.trim();
    const soft = rules.flatMap((r) => (colorOf(r.body) === "var(--chalk-soft)" ? r.sels : [])).filter((s) => /\.note$/.test(s) && !/\.off\b/.test(s));
    expect(soft).toContain(".row .note");
    for (const s of soft) {
      const ok = extra.some((c) => rules.some((r) => r.sels.includes(`${s}.${c}`) && colorOf(r.body) === "var(--chalk)"));
      expect(ok, `${s} turns the bug note chalkSoft with no ${s}.${extra.join("/")} { color: var(--chalk) }`).toBe(true);
    }
    // Quick play's note stays help: chalkSoft at rest.
    expect(rules.some((r) => r.sels.includes(".row .note") && colorOf(r.body) === "var(--chalk-soft)")).toBe(true);
  });

  it("MB12: no peek yet, or a peek of null: Continue on with no note (as built)", { timeout: 120_000 }, () => {
    for (const m of [menuApp({ hasSave: true }), peekApp(null)]) {
      m.call("render");
      const b = continueRow(m.frame()) as FakeEl;
      expect(b.attrs.get("aria-disabled")).toBeUndefined();
      expect(byClass(b, "note")).toEqual([]);
      expect(byClass(b, "swatch")).toEqual([]);
      expect(b.attrs.get("aria-label")).toBeUndefined();
    }
  });

  it("MB12: titleScreen carries the note only on an on Continue", () => {
    const sw = matchupSwatches(0, 2);
    const on = titleScreen({ hasSave: true, storage: true, checking: false, continueNote: "Lanterns 7, Herons 10, 2nd 14:53", swatches: sw }).rows[1];
    expect(on?.note).toBe("Lanterns 7, Herons 10, 2nd 14:53");
    for (const o of [{ hasSave: false, storage: true, checking: false }, { hasSave: true, storage: false, checking: false }, { hasSave: true, storage: true, checking: true }]) {
      const r = titleScreen({ ...o, continueNote: "Lanterns 7, Herons 10, 2nd 14:53", swatches: sw }).rows[1];
      expect(r?.on).toBe(false);
      expect(r?.note).toBeUndefined();
    }
    expect(titleScreen({ hasSave: true, storage: true, checking: false }).rows[1]?.note).toBeUndefined();
  });
});

// ================================================================= MB13: when the field changes

describe("MB13: the field changes from neutral to the matchup only before the first loop or at a loop boundary", () => {
  it("MB13: SplashLoop.setScene mid-play: the play finishes neutral, the teams arrive with the next loop's fade-in", { timeout: 180_000 }, () => {
    const scene = menuScene({ away: PEEK.away, home: PEEK.home });
    const ink = matchupInk(PEEK.away.index, PEEK.home.index);
    let setAt = -1;
    const d = driveLoop({
      scene: menuScene(null),
      human: "away",
      frames: 1400,
      onFrame: (i, loop) => {
        // About 1.2 s in: inside the set or the live play of loop 0.
        if (i === 70) {
          loop.setScene(scene, "home");
          setAt = i + 1;
        }
      },
    });
    expect(setAt).toBeGreaterThan(0);
    const fills = d.frames.map(offenseFill);
    const copyOf = (f: Frame): unknown => f.ops.find((o) => o.op === "drawImage")?.image;
    const neutralField = copyOf(d.frames[1] as Frame);
    // The boundary: the first frame whose field copy is no longer the neutral field.
    const boundary = d.frames.findIndex((f, i) => i >= 1 && copyOf(f) !== neutralField);
    expect(boundary, "the teams arrive").toBeGreaterThan(setAt);
    const teamField = copyOf(d.frames[boundary] as Frame) as FakeCanvas;
    expect(teamField.t.ops.some((o) => o.op === "fillRect" && same(o.fill, ink.away.endZone)), "the new field has the teams' end zones").toBe(true);
    // Before it every mark is neutral; from it every mark wears the teams' colors.
    for (const f of fills.slice(0, boundary)) if (f !== null) expect(f).toBe(normColor(COLOR.line));
    const after = fills.slice(boundary).filter((f): f is string => f !== null);
    expect(after.length).toBeGreaterThan(0);
    expect(after[0]).toBe(normColor(ink.home.fill));
    for (const f of after) expect([normColor(ink.home.fill), normColor(ink.away.fill)]).toContain(f);
    // The loop that was playing ran out (faded out), and the matchup came in with the next fade-in.
    const lastNeutral = d.frames.slice(0, boundary).reverse().find((f) => offenseFill(f) !== null) as Frame;
    expect(Math.max(...discs(lastNeutral.ops).map((o) => o.alpha)), "the neutral play ended in its fade-out").toBeLessThan(0.25);
    const firstTeam = d.frames.slice(boundary).find((f) => offenseFill(f) !== null) as Frame;
    expect(Math.max(...discs(firstTeam.ops).map((o) => o.alpha)), "the matchup arrived with a fade-in").toBeLessThan(0.25);
    // The time from setScene to the boundary is the rest of the loop, not a cut.
    expect(((d.frames[boundary] as Frame).now - (d.frames[setAt] as Frame).now) / 1000).toBeGreaterThan((SPLASH_LOOP.hold + SPLASH_LOOP.fadeOut) / 1000);
  });

  it("MB13: in the app, while the peek is awaited the field is neutral with no marks; 1 s after ready the first loop starts neutral; a late peek reaches the running loop via setScene, not a restart", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const m = menuApp({ hasSave: true });
    // The save check found a save and asked the worker (the data is already in: ready has come).
    m.call("askPeek", { save: "the stored save" });
    expect(m.sent).toContainEqual({ t: "peekSave", save: { save: "the stored save" } });
    const wait = m.timers.find((t) => t.ms === 1000);
    expect(wait, "a 1 s wait is armed").toBeDefined();
    m.call("render");
    const first = m.loop.runs[m.loop.runs.length - 1];
    expect(first?.art, "no marks while the peek is awaited").toBeNull();
    expect(first?.scene.endZones).toBeUndefined();
    // 1 s later, still no answer: the loop starts neutral.
    now += 1001;
    wait?.fn();
    const started = m.loop.runs[m.loop.runs.length - 1];
    expect(started?.art).not.toBeNull();
    expect(started?.scene.endZones).toBeUndefined();
    expect(started?.scene.bottomName).toBe("");
    const runsBefore = m.loop.runs.length;
    // The peek arrives during the play: no restart, the teams wait for the boundary.
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    expect(m.loop.runs.length, "the running loop is not restarted").toBe(runsBefore);
    const handed = m.loop.scenes[m.loop.scenes.length - 1];
    expect(handed?.human).toBe("home");
    expect(handed?.scene.endZones).toEqual(menuScene({ away: PEEK.away, home: PEEK.home }).endZones);
    // The note appears when the peek answers.
    expect((byClass(continueRow(m.frame()) as FakeEl, "note")[0] as FakeEl).textContent.replace(/\s+/g, " ").trim()).toBe("Lanterns 7, Herons 10, 2nd 14:53");
  });

  it("MB13: a peek inside the wait starts the first loop with the teams and the human's side", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const m = menuApp({ hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    now += 300;
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    const r = m.loop.runs[m.loop.runs.length - 1];
    expect(r?.art).not.toBeNull();
    expect(r?.human).toBe("home");
    expect(r?.scene).toEqual(menuScene({ away: PEEK.away, home: PEEK.home }));
  });

  it("MB13 (States): no save and blocked storage start the neutral loop at once", { timeout: 120_000 }, () => {
    for (const o of [{ hasSave: false }, { hasSave: false, storage: false }]) {
      const m = menuApp(o);
      m.call("render");
      const r = m.loop.runs[m.loop.runs.length - 1];
      expect(r?.art).not.toBeNull();
      expect(r?.scene.endZones).toBeUndefined();
      expect(r?.scene.homeName ?? "").toBe("");
    }
  });

  it("MB13 (States, Decision 15): loading league data: the field box is there and painted neutral with no marks; the rows column shows the meter", { timeout: 120_000 }, () => {
    const m = menuApp({ loading: { file: "data/teams/names.json", done: 2, total: 8 }, dataLoaded: false });
    m.call("render");
    const f = m.frame();
    expect(byClass(f, "menu-art-col")).toHaveLength(1);
    const rows = byClass(f, "menu-rows-col")[0] as FakeEl;
    expect(rows.textContent).toContain("Loading league data");
    expect(rows.textContent).toContain("2 of 8 files");
    expect(descendants(rows).some((e) => e.attrs.get("role") === "progressbar")).toBe(true);
    const r = m.loop.runs[m.loop.runs.length - 1];
    expect(r?.art).toBeNull();
    expect(r?.scene.endZones).toBeUndefined();
  });

  it("MB13 (States): checking for a save: Continue off, the field neutral with no marks", { timeout: 120_000 }, () => {
    const m = menuApp({ checking: true });
    m.call("render");
    const b = continueRow(m.frame()) as FakeEl;
    expect(b.attrs.get("aria-disabled")).toBe("true");
    expect(b.textContent).toContain("checking for a saved game");
    expect(m.loop.runs[m.loop.runs.length - 1]?.art).toBeNull();
  });
});

// ================================================================= MB14: entrance and reduced motion

describe("MB14: the entrance leaves the field alone; reduced motion is one still set frame", () => {
  it("MB14: MENU_ENTER is the spec's: the wordmark 400 ms rising 12 px, the bar from 200 ms, the rows from 240 ms", () => {
    expect(MENU_ENTER).toEqual({ wordmarkMs: 400, ruleAt: 200, rowsAt: 240, risePx: 12 });
  });

  it("MB14: no CSS animation or transition on .menu-art-col, .menu-art or #menu-art, and the .enter rules don't reach them", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((mm) => ({ sels: (mm[1] ?? "").split(",").map((s) => s.trim()), body: mm[2] ?? "" }));
    const field = rules.filter((r) => r.sels.some((s) => /menu-art|#menu-art/.test(s)));
    for (const r of field) expect(r.body, r.sels.join(", ")).not.toMatch(/\b(animation|transition)\s*:/);
    const enter = rules.filter((r) => r.sels.some((s) => /\.enter\b/.test(s)) && /\banimation/.test(r.body));
    for (const r of enter) for (const s of r.sels) expect(s, "an entrance animation on the frame itself would move the field").not.toMatch(/^\.menu-frame\.enter$|^\.enter$|menu-art/);
  });

  it("MB14: first show after load: the frame and rows enter; the field box and canvas carry no animation class or style; keys act on the first frame", { timeout: 120_000 }, () => {
    vi.spyOn(performance, "now").mockReturnValue(80_000);
    const m = menuApp({ hasSave: false });
    m.call("render");
    const f = m.frame();
    expect(f.has("enter")).toBe(true);
    expect(byClass(f, "rows")[0]?.has("enter")).toBe(true);
    const col = byClass(f, "menu-art-col")[0] as FakeEl;
    expect(col.classes).toEqual(["menu-art-col"]);
    expect(Object.keys(col.style).filter((k) => k !== "setProperty")).toEqual([]);
    const canvas = col.elements[0] as FakeEl;
    expect(canvas.classes).toEqual(["menu-art"]);
    // Keys work from the first frame: Down moves the highlight while the entrance runs.
    expect(m.app["highlight"]).toBe(0);
    m.call("onKey", { key: "ArrowDown", repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => undefined });
    expect(m.app["highlight"]).not.toBe(0);
  });

  it("MB14: reduced motion: no entrance class, and the app asks for the still frame", { timeout: 120_000 }, () => {
    const m = menuApp({ reduced: true });
    m.call("render");
    expect(m.frame().has("enter")).toBe(false);
    expect(byClass(m.frame(), "rows")[0]?.has("enter") ?? false).toBe(false);
    expect(m.loop.runs[m.loop.runs.length - 1]?.still).toBe(true);
  });

  it("MB14, Decision 14: the still frame is SPLASH_CALL (shotgun play action against nickel Cover 3) at the set, the human's team on offense, no requestAnimationFrame", () => {
    expect(SPLASH_CALL).toEqual({ formation: "shotgun", play: "playAction", pkg: "nickel", preset: "nickelCover3" });
    const ink = matchupInk(PEEK.away.index, PEEK.home.index);
    for (const human of ["home", "away"] as const) {
      rafCalls = 0;
      const d = driveLoop({ scene: menuScene({ away: PEEK.away, home: PEEK.home }), human, still: true, frames: 5 });
      expect(rafCalls, "no requestAnimationFrame under reduced motion").toBe(0);
      expect(d.frames).toHaveLength(1);
      const ops = d.frames[0]?.ops ?? [];
      // The human's team has the ball, in its colors.
      const ds = discs(ops);
      expect(ds).toHaveLength(11);
      for (const o of ds) expect(normColor(o.fill)).toBe(normColor(ink[human].fill));
      // Lined up as the play cards draw shotgun play action and nickel Cover 3 at the offense's own 35.
      const v = menuFieldView(976, markPx, 90);
      const turn = human === "away" ? 90 : -90;
      const off = offenseArt("shotgun", "playAction", slotsFromCounts(personnelJson.offense["shotgun"] ?? {}), TEMPLATES, 35, v.s);
      const def = defenseArt("nickel", "nickelCover3", slotsFromCounts(personnelJson.packages["nickel"] ?? {}), TEMPLATES, 35, v.s);
      for (const mk of off.marks) {
        const q = toScreen(v, turn, mk.x, mk.y);
        expect(Math.min(...ds.map((o) => segLen(o.arcs[0]?.c as Pt, q))), `O ${mk.x.toFixed(1)},${mk.y.toFixed(1)}`).toBeLessThan(0.5);
      }
      const xs = crosses(ops).map(crossCenter);
      expect(xs).toHaveLength(11);
      for (const mk of def.marks) {
        const q = toScreen(v, turn, mk.x, mk.y);
        expect(Math.min(...xs.map((c) => segLen(c, q))), `X ${mk.x.toFixed(1)},${mk.y.toFixed(1)}`).toBeLessThan(0.5);
      }
      // At the set: the designed paths at full strength, no ball flight.
      const paths = pathStrokes(ops);
      expect(paths.length).toBeGreaterThan(5);
      expect(paths.every((o) => o.alpha === 1)).toBe(true);
      expect(ops.filter((o) => o.dash.length > 0 && o.op === "stroke")).toEqual([]);
    }
  });

  it("MB14: the still frame with no save is neutral", () => {
    const d = driveLoop({ scene: menuScene(null), human: "away", still: true, frames: 5 });
    expect(rafCalls).toBe(0);
    const ds = discs(d.frames[0]?.ops ?? []);
    expect(ds).toHaveLength(11);
    for (const o of ds) expect(same(o.fill, COLOR.line)).toBe(true);
  });
});

// ================================================================= MB15: contrast and colorblind figures

describe("MB15: the new contrast figures, by the full method", () => {
  const parse = (hex: string): [number, number, number] => {
    const h6 = hex.replace("#", "");
    return [parseInt(h6.slice(0, 2), 16), parseInt(h6.slice(2, 4), 16), parseInt(h6.slice(4, 6), 16)];
  };
  const linear = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  type Mat = readonly (readonly [number, number, number])[];
  // Machado, Oliveira and Fernandes (2009), severity 1.0, with the clamp (DESIGN.md Colorblind simulation).
  const MACHADO: Record<string, Mat> = {
    typical: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    protanopia: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
    deuteranopia: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    tritanopia: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
  };
  const lumOf = (hex: string, m: Mat): number => {
    const v = parse(hex).map(linear);
    const out = m.map((row) => Math.min(1, Math.max(0, row[0] * (v[0] as number) + row[1] * (v[1] as number) + row[2] * (v[2] as number))));
    return 0.2126 * (out[0] as number) + 0.7152 * (out[1] as number) + 0.0722 * (out[2] as number);
  };
  const ratio = (a: string, b: string, vision: string): number => {
    const x = lumOf(a, MACHADO[vision] as Mat);
    const y = lumOf(b, MACHADO[vision] as Mat);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const visions = ["typical", "protanopia", "deuteranopia", "tritanopia"] as const;
  const near = (got: number, want: number, what: string): void => expect(Math.abs(got - want), `${what}: ${got.toFixed(4)} vs ${want}`).toBeLessThanOrEqual(0.01);

  it("MB15: the method reproduces DESIGN.md's typical figures (chalk 17.35, chalkSoft 9.09 on the stage)", () => {
    near(ratio(COLOR.chalk, COLOR.bg, "typical"), 17.35, "chalk on the stage");
    near(ratio(COLOR.chalkSoft, COLOR.bg, "typical"), 9.09, "chalkSoft on the stage");
  });

  it("MB15: boundary band color.line against the sideline margin: 10.10, 9.73, 10.38, 10.17 (all 3:1 or better)", () => {
    const want = [10.1, 9.73, 10.38, 10.17];
    visions.forEach((vis, i) => {
      const r = ratio(COLOR.line, COLOR.sideline, vis);
      near(r, want[i] as number, `line on sideline, ${vis}`);
      expect(r).toBeGreaterThanOrEqual(3);
    });
  });

  it("MB15: the sideline margin on the stage: 1.78, 1.85, 1.74, 1.77 (decorative)", () => {
    const want = [1.78, 1.85, 1.74, 1.77];
    visions.forEach((vis, i) => near(ratio(COLOR.sideline, COLOR.bg, vis), want[i] as number, `sideline on stage, ${vis}`));
  });

  it("MB15: end zone names, color.line on the lowest slot: 4.22 typical (red), 4.47 protanopia (cobalt), 3.66 deuteranopia (red), 4.24 tritanopia (red); all 3:1 or better", () => {
    const want = [4.22, 4.47, 3.66, 4.24];
    visions.forEach((vis, i) => {
      const lows = TEAM_END_ZONE.map((ez) => ratio(COLOR.line, ez, vis));
      const low = Math.min(...lows);
      near(low, want[i] as number, `lowest end zone, ${vis}`);
      expect(low).toBeGreaterThanOrEqual(3);
    });
  });

  it("MB15: the orange slot (LANTERNS): 4.31, 5.24, 3.86, 4.34", () => {
    const orange = TEAM_END_ZONE[0] as string;
    const [r, g, b] = parse(orange);
    expect(r > g && g > b, `${orange} is the orange slot`).toBe(true);
    const want = [4.31, 5.24, 3.86, 4.34];
    visions.forEach((vis, i) => near(ratio(COLOR.line, orange, vis), want[i] as number, `orange end zone, ${vis}`));
  });
});

// ================================================================= MB16: no gradients

describe("MB16: no gradient anywhere", () => {
  const cssGradient = /\b(repeating-)?(linear|radial|conic)-gradient\s*\(/i;
  const canvasGradient = /\bcreate(Linear|Radial|Conic)Gradient\s*\(/;
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

  it("MB16: no file under packages/app/src, and not index.html, holds a CSS gradient function or a canvas gradient call", () => {
    const hits = [...files(join(appDir, "src")), join(appDir, "index.html")].filter((f) => {
      const t = readFileSync(f, "utf8");
      return cssGradient.test(t) || canvasGradient.test(t);
    });
    expect(hits).toEqual([]);
  });

  it("MB16: painting the menu field and a whole play makes no gradient", () => {
    const v = menuFieldView(976, markPx, 90);
    const t = tracker();
    drawField(t.g, v, menuScene({ away: PEEK.away, home: PEEK.home }), 1);
    const p = splashPlay(art, v, 3);
    for (let step = 0; step < p.steps; step += 10) paintSplash(t.g, v, p, step, 1, NEUTRAL_INK);
    expect(t.gradCalls).toBe(0);
  });
});

// ================================================================= MB17: what node can check of MM13

describe("MB17 (partial; the scrollWidth check needs a browser): rows reachable, footer shown", () => {
  for (const [w, h, t] of [[1280, 720, 100], [1280, 720, 200], [800, 536, 100], [800, 536, 200]] as const) {
    // Five rows since docs/specs/m4-franchise-screens.md F1 added 3 Franchise.
    it(`MB17: ${w}x${h} at ${t}%: five row buttons in the tab order and the footer keys in the rows column`, { timeout: 120_000 }, () => {
      bandHeight = t === 200 ? 700 : 300;
      const m = menuApp({ w, h, textSize: t, hasSave: true });
      m.call("onWorker", { t: "savePeek", peek: PEEK });
      const f = m.frame();
      const rows = rowButtons(f);
      expect(rows).toHaveLength(5);
      for (const b of rows) {
        expect(b.attrs.get("tabindex") ?? "0", `${b.textContent}`).not.toBe("-1");
        expect(b.attrs.has("disabled")).toBe(false);
      }
      const col = byClass(f, "menu-rows-col")[0] as FakeEl;
      const foot = descendants(col).find((e) => e.has("panel-foot"));
      expect(foot, "footer keys in the rows column").toBeDefined();
      expect(foot?.textContent).toMatch(/Move/);
      expect(foot?.textContent).toMatch(/Pick/);
    });
  }

  it("MB17: the band's columns can shrink (minmax(0, ...)) and the window never scrolls sideways", () => {
    const band = /\.menu-band\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(band).toMatch(/display:\s*grid/);
    expect(band).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*calc\(var\(--menu-rows\)\s*\*\s*var\(--text-scale\)\)\)|grid-template-columns:\s*minmax\(0,\s*1fr\)\s+calc\(var\(--menu-rows\)\s*\*\s*var\(--text-scale\)\)/);
    expect(band).toMatch(/column-gap:\s*(48px|var\(--menu-gap\))/);
    expect(/--menu-rows:\s*400px/.test(css)).toBe(true);
    expect(/--menu-field-gap:\s*32px/.test(css)).toBe(true);
    expect(/\.menu-frame\.band-one \.menu-band\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)[^}]*max-width:\s*var\(--menu-narrow-max\)/.test(css)).toBe(true);
    expect(/--menu-narrow-max:\s*640px/.test(css)).toBe(true);
    expect(/\.menu-art-col\s*\{[^}]*margin-top:\s*var\(--menu-field-gap\)/.test(css)).toBe(true);
  });
});

// ================================================================= MB18: the portrait field is unchanged

describe("MB18: turn absent or 0 paints exactly the portrait field", () => {
  const l = layoutFor(1280, 720, TEMPLATES.field);
  const scene: FieldScene = { los: 35, firstDown: 45, bottomName: "LANTERNS", topName: "HERONS", endZoneYards: 10, homeName: "HERONS", endZones: { bottom: TEAM_END_ZONE[0] as string, top: TEAM_END_ZONE[2] as string } };
  const strip = (ops: readonly Op[]): string => JSON.stringify(ops.map((o) => ({ ...o, image: undefined })));

  it("MB18: drawField with no turn and with turn 0 record the same operations", () => {
    for (const cam of [30, 60]) {
      const v = viewOf(l, cam);
      const a = tracker();
      const b = tracker();
      drawField(a.g, v, scene, 1);
      drawField(b.g, { ...v, turn: 0 }, scene, 1);
      expect(strip(b.ops)).toBe(strip(a.ops));
      expect(texts(a.ops).every((o) => Math.abs(o.angle ?? 0) < 0.5 || Math.abs(Math.abs(o.angle ?? 0) - 180) < 0.5)).toBe(true);
    }
  });

  it("MB18: a game frame (drawFrame) with no turn and with turn 0 record the same operations", () => {
    // A still timeline (the play-card art); game timelines are covered by the existing portrait tests.
    const still = splashFrame(TEMPLATES, { offense: personnelJson.offense["shotgun"] ?? {}, defense: personnelJson.packages["nickel"] ?? {} }, l.s);
    const v = viewOf(l, 60);
    const opts = { numbers: {}, ratings: {}, labelContent: "rating", focused: null, markLabels: "involved", routeAlpha: 1, textScale: 1 } as const;
    const a = tracker();
    const b = tracker();
    drawFrame(a.g, v, still, 0, opts);
    drawFrame(b.g, { ...v, turn: 0 }, still, 0, opts);
    expect(a.ops.length).toBeGreaterThan(0);
    expect(strip(b.ops)).toBe(strip(a.ops));
  });
});

// ================================================================= MB19: shadows fall down the screen

describe("MB19: under a turn every mark's shadow still falls 2 px down the screen", () => {
  for (const turn of [90, -90] as const) {
    it(`MB19: turn ${turn}: every shadowed pass has shadowOffsetY 2 and shadowOffsetX 0`, () => {
      const v = menuFieldView(976, markPx, turn);
      const p = splashPlay(art, v, 2);
      const t = tracker();
      paintSplash(t.g, v, p, Math.floor(p.steps / 2), 1, NEUTRAL_INK);
      const shadowed = t.ops.filter((o) => o.shadow.blur > 0 && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(o.shadow.color));
      expect(shadowed.length, "one shadow pass a mark at least").toBeGreaterThanOrEqual(22);
      for (const o of shadowed) expect({ x: o.shadow.x, y: o.shadow.y }).toEqual({ x: 0, y: 2 });
    });
  }
});

// ================================================================= MB20 and Decision 16: the rows and the other screens

describe("MB20, Decision 16: the rows behave as built; other menu screens show no field", () => {
  // Five rows since docs/specs/m4-franchise-screens.md F1 added 3 Franchise.
  it("MB20: five rows, 1 Quick play, 2 Continue, 3 Franchise, 4 Settings, 5 Controls; highlight on Continue with a save; the storage line once under the tagline when storage is blocked", { timeout: 120_000 }, () => {
    const m = menuApp({ hasSave: true });
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    const rows = rowButtons(m.frame());
    expect(rows.map((b) => b.attrs.get("data-key"))).toEqual(["1", "2", "3", "4", "5"]);
    expect(rows[0]?.textContent).toContain("Quick play");
    expect(rows[0]?.textContent).toContain("replaces your saved game");
    expect(rows[1]?.has("hl")).toBe(true);
    const blocked = menuApp({ storage: false });
    blocked.call("render");
    const f = blocked.frame();
    // The storage line (main menu spec MM20), not Continue's reason.
    const line = "This game can't be saved in this browser window.";
    const brand = byClass(f, "menu-brand")[0] as FakeEl;
    const inBrand = descendants(brand).filter((e) => e.tagName === "p" && e.textContent === line);
    expect(inBrand, "the storage line once, in the brand column").toHaveLength(1);
    const tag = descendants(brand).findIndex((e) => e.has("tagline"));
    expect(descendants(brand).indexOf(inBrand[0] as FakeEl)).toBeGreaterThan(tag);
    expect(descendants(f).filter((e) => e.tagName === "p" && e.textContent === line)).toHaveLength(1);
  });

  it("Decision 16: Settings and Controls in menu mode show no field box and no canvas", { timeout: 120_000 }, () => {
    for (const id of ["settings", "controls"]) {
      const m = menuApp({ stack: [{ id: "title" }, { id }] });
      m.call("render");
      const f = m.frame();
      expect(byClass(f, "menu-art-col"), id).toEqual([]);
      expect(descendants(f).filter((e) => e.tagName === "canvas"), id).toEqual([]);
      expect(byClass(f, "menu-band"), id).toEqual([]);
    }
  });

  it("Accessibility: the field is aria-hidden and not a target; one h1 in the built menu", { timeout: 120_000 }, () => {
    const m = menuApp({});
    m.call("render");
    const f = m.frame();
    const canvas = descendants(f).find((e) => e.tagName === "canvas") as FakeEl;
    expect(canvas.attrs.get("aria-hidden")).toBe("true");
    expect(canvas.attrs.get("id")).toBe("menu-art");
    expect(descendants(f).filter((e) => e.tagName === "h1")).toHaveLength(1);
    expect(descendants(byClass(f, "menu-art-col")[0] as FakeEl).filter((e) => e.tagName === "button" || e.attrs.has("tabindex"))).toEqual([]);
  });
});

// ================================================================= follow-ups after the MB9 fix and code review

/** The CSS min-height of a row from every class-only rule its classes satisfy (".row", ".row.x"), at 100% text. */
function rowMinHeight(row: FakeEl): number {
  let best = 0;
  for (const mm of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = (mm[1] ?? "").split(",").map((x) => x.trim());
    const mh = /(?:^|;)\s*min-height:\s*([^;]+)/.exec(mm[2] ?? "")?.[1]?.trim();
    if (mh === undefined) continue;
    if (!sels.some((sel) => /^(\.[a-z0-9-]+)+$/.test(sel) && sel.split(".").filter((c) => c !== "").every((c) => row.has(c)))) continue;
    const calc = /^calc\((\d+(?:\.\d+)?)px \+ (\d+(?:\.\d+)?)px \* var\(--text-scale\)\)$/.exec(mh);
    const px = /^(\d+(?:\.\d+)?)px$/.exec(mh);
    const v = calc !== null ? Number(calc[1]) + Number(calc[2]) : px !== null ? Number(px[1]) : 0;
    best = Math.max(best, v);
  }
  return best;
}
/**
 * The band as the browser would lay it out at 100% text: 300 px with four one-line rows; a row is as
 * tall as its content (48 px, or 20 px of padding plus two 21 px type.note lines when Continue's mini
 * bug wraps in the 400 px column, as the spec says it often will) or its CSS min-height, whichever is more.
 */
const contentBand = (band: FakeEl): number =>
  300 +
  band
    .all()
    .filter((e) => e.tagName === "button" && e.has("row"))
    .reduce((sum, row) => sum + Math.max(48, rowMinHeight(row), row.all().some((x) => x.has("note") && x.all().some((y) => y.has("swatch"))) ? 20 + 2 * 21 : 48) - 48, 0);

describe("Decision 15, MB13: the field doesn't move when Continue's note arrives (1280x720, height-limited)", () => {
  it("Decision 15: with a save, the field's width and the loop stay put when the peek answers before the 1 s wait ends", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    bandModel = contentBand;
    const m = menuApp({ w: 1280, h: 720, hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    const before = m.loop.runs[m.loop.runs.length - 1];
    expect(before?.width, "the field shows at 1280x720").toBeGreaterThanOrEqual(640);
    expect(before?.art, "no marks while the peek is awaited").toBeNull();
    now += 300;
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    expect((byClass(continueRow(m.frame()) as FakeEl, "note")[0] as FakeEl).textContent).toContain("Lanterns 7");
    const after = m.loop.runs[m.loop.runs.length - 1];
    expect(after?.art, "the first loop starts").not.toBeNull();
    expect(after?.width, "the field is the same width as before the note").toBe(before?.width);
    expect(m.frame().has("no-art")).toBe(false);
  });

  it("MB13: with a save, a peek that answers after the loop started neither resizes the field nor restarts the loop", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    bandModel = contentBand;
    const m = menuApp({ w: 1280, h: 720, hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    now += 1001;
    m.timers.find((t) => t.ms === 1000)?.fn();
    const started = m.loop.runs[m.loop.runs.length - 1];
    expect(started?.art, "the loop started neutral after 1 s").not.toBeNull();
    const count = m.loop.runs.length;
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    expect((byClass(continueRow(m.frame()) as FakeEl, "note")[0] as FakeEl).textContent).toContain("Lanterns 7");
    expect(m.loop.runs.length, "no restart (a new run would be a new width or a cut mid-play)").toBe(count);
    expect(m.loop.scenes[m.loop.scenes.length - 1]?.scene.endZones).toEqual(menuScene({ away: PEEK.away, home: PEEK.home }).endZones);
    expect(m.frame().has("no-art")).toBe(false);
    // Another rebuild (a key press, a status change) still doesn't move it.
    m.call("render");
    expect(m.loop.runs.length).toBe(count);
  });
});

describe("Decision 10, MB11: a save made before the coin toss", () => {
  const g = simGame(41, "away");
  const steps = g.sent.filter((m): m is Extract<FromWorker, { t: "step" }> => m.t === "step");
  const pre = steps.find((x) => x.state === null);

  it("MB11: the peek of a pre-toss save says 0 to 0 and not started, as the resumed game does", () => {
    expect(pre, "the game's first step is before the toss").toBeDefined();
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "peekSave", save: JSON.parse(JSON.stringify(pre?.save)) });
    const reply = sent[sent.length - 1];
    if (reply?.t !== "savePeek" || reply.peek === null) throw new Error("no peek");
    expect(reply.peek.score).toEqual({ away: 0, home: 0 });
    expect(reply.peek.final).toBe(false);
    expect(reply.peek.started).toBe(false);
    expect(reply.peek.away.nickname).toBe(pre?.matchup.away.nickname);
    const resumed: FromWorker[] = [];
    const r = new Session(prepared(), (m) => resumed.push(structuredClone(m)));
    r.handle({ t: "resume", save: JSON.parse(JSON.stringify(pre?.save)) });
    const first = resumed[0];
    expect(first?.t === "step" && first.state).toBeNull();
  });

  it("Decision 10: its Continue note ends with the bug's own pre-toss text, and the bug on resume says the same", { timeout: 120_000 }, () => {
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "peekSave", save: JSON.parse(JSON.stringify(pre?.save)) });
    const reply = sent[sent.length - 1];
    if (reply?.t !== "savePeek" || reply.peek === null) throw new Error("no peek");
    // What the bug shows on resuming that save: the game view with no committed state yet.
    const hh = appHarness({ matchup: pre?.matchup as never, human: pre?.human ?? "away" });
    Object.assign(hh.app, { bugShown: null, clockOverride: null, animator: { redraw: () => undefined } });
    hh.call("renderTopBar");
    const bar = (hh.app["root"] as unknown as { topBar: FakeEl }).topBar;
    const period = bar.all().find((e) => e.has("period"))?.textContent ?? "";
    expect(period).toBe("Coin toss");
    const m = menuApp({ hasSave: true });
    m.call("onWorker", { t: "savePeek", peek: reply.peek });
    const note = (byClass(continueRow(m.frame()) as FakeEl, "note")[0] as FakeEl).textContent.replace(/\s+/g, " ").trim();
    const away = pre?.matchup.away.nickname ?? "";
    const home = pre?.matchup.home.nickname ?? "";
    expect(note).toBe(`${away} 0, ${home} 0, ${period}`);
    expect(note).not.toMatch(/1st|15:00/);
  });
});

describe("Decision 10, 12: a first save written while the main menu is up", () => {
  it("Continue turns on with its note and swatches, and the field takes the teams at the next loop boundary", { timeout: 120_000 }, async () => {
    store.save = undefined;
    const m = menuApp({ hasSave: false });
    m.call("render");
    const b0 = continueRow(m.frame()) as FakeEl;
    expect(b0.attrs.get("aria-disabled")).toBe("true");
    expect(b0.textContent).toContain("no saved game");
    expect(m.loop.running, "the neutral loop runs").toBe(true);
    const runs = m.loop.runs.length;
    const save = steps41()[10]?.save as SaveData;
    m.call("persist", save);
    for (let k = 0; k < 10; k++) await new Promise((r) => setTimeout(r, 0));
    expect(store.writes).toBe(1);
    // The menu asks the worker what the new save holds.
    expect(m.sent).toContainEqual({ t: "peekSave", save });
    const b1 = continueRow(m.frame()) as FakeEl;
    expect(b1.attrs.get("aria-disabled"), "Continue is on").toBeUndefined();
    // The worker's answer: the note and the swatches appear.
    const reply: FromWorker[] = [];
    new Session(prepared(), (x) => reply.push(structuredClone(x))).handle({ t: "peekSave", save });
    const pk = reply[0];
    if (pk?.t !== "savePeek" || pk.peek === null) throw new Error("no peek");
    m.call("onWorker", pk);
    const b2 = continueRow(m.frame()) as FakeEl;
    expect(b2.attrs.get("aria-disabled")).toBeUndefined();
    expect((byClass(b2, "note")[0] as FakeEl).textContent).toContain(`${pk.peek.away.nickname} ${pk.peek.score.away}`);
    const sw = byClass(b2, "swatch");
    const fills = matchupSwatches(pk.peek.away.index, pk.peek.home.index);
    expect(sw.map((x) => normColor(x.style["background"] ?? ""))).toEqual([normColor(fills.away), normColor(fills.home)]);
    // The running loop gets the teams for its next boundary, not a restart.
    expect(m.loop.runs.length).toBe(runs);
    const handed = m.loop.scenes[m.loop.scenes.length - 1];
    expect(handed?.scene).toEqual(menuScene({ away: pk.peek.away, home: pk.peek.home }));
    expect(handed?.human).toBe(pk.peek.human);
  });
});

function steps41(): Extract<FromWorker, { t: "step" }>[] {
  return simGame(41, "away").sent.filter((m): m is Extract<FromWorker, { t: "step" }> => m.t === "step");
}
