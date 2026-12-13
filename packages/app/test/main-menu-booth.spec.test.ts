// Spec tests for docs/specs/m2-main-menu-booth.md ("From the Booth", revision 2): the acceptance
// criteria MB1 to MB20 and the "Tests to add or change" table, written by test-writer from the spec,
// not the implementation. Every expected value (layout thresholds, sizes, colors, strings, the DOM
// contract's ids and classes) is typed in from the spec or DESIGN.md.
//
// Amended for docs/specs/m2-clipboard-menu.md ("Tests that assert the old look, and how each
// changes"): the main menu is a clipboard, the booth field is retired, and the play is drawn on the
// sheet in marker. Each block that moved names the clipboard criterion it now checks (CL1 to CL26).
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
import { CLIP_SVG, CLIPBOARD, clipInk, clipLayout, diagramBox, diagramFit, type DiagramFit } from "../src/ui/clipboard";
import { drawField, drawFrame, drawMark, NEUTRAL_INK, viewOf, withTurn, type FieldInk, type FieldScene, type View } from "../src/ui/field";
import { layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import { titleScreen } from "../src/ui/screens";
import { clipDiagramView, paintRules, paintSplash, SPLASH_CALL, SPLASH_LOOP, splashFrame, splashPlay, SplashLoop } from "../src/ui/splash";
import type { SplashCall, SplashScript } from "../src/ui/splashSim";
import { clockText, periodText } from "../src/ui/text";
import { COLOR, darkTier, DUR, matchupSlots, matchupSwatches, MENU_ENTER, SWATCHES, TEAM_END_ZONE, TEAM_MARKER } from "../src/ui/tokens";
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
/** Where a field point lands on the clipboard's diagram (clipboard spec CL13): x 0 a yard in from the left edge, the box's top yard at the top edge, the offense attacking up. */
function toScreen(v: View, x: number, y: number): Pt {
  return { x: v.ox + (1 + x) * v.s, y: (v.cameraY - y) * v.s };
}
/** The diagram at the clipboard spec's case A (512 by 370 px, 40 yards): the size the loop tests paint at. */
const FIT_A = diagramFit(512, 445) as DiagramFit;
const viewAt = (fit: Pick<DiagramFit, "s" | "yards">): View => clipDiagramView(fit, markPx);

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

// What the browser would measure (clipboard spec Layout rule: "the build measures"): the brand
// column's text (wordmark through storage line), the rows column and the diagram key's line. The
// brand column also holds the play (its column is laid out empty here, 0 px, 24 px under the text).
let brandText = 238;
let rowsH = 360;
let keyLine = 17;
/** When set, the rows column's measured height comes from its content (see the Decision 15 tests). */
let rowsModel: ((col: FakeEl) => number) | null = null;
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
    const box = (hgt: number) => ({ left: 0, top: 0, width: 976, height: hgt, right: 976, bottom: hgt });
    Object.defineProperty(e, "getBoundingClientRect", {
      value: () => {
        if (e.has("menu-brand")) return box(brandText + (e.elements.some((c) => c.has("menu-art-col")) ? CLIPBOARD.diagram.gap : 0));
        if (e.has("menu-rows-col")) return box(rowsModel === null ? rowsH : rowsModel(e));
        if (e.has("diagram-key")) return box(keyLine);
        return e.rect;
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
  brandText = 238;
  rowsH = 360;
  keyLine = 17;
  rowsModel = null;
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
describe("MB1 (clipboard spec CL1): index.html as served ships the clipboard, the clip open, no canvas", () => {
  const menu = /<section\b[^>]*\bid="main-menu"[^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1] ?? "";
  const norm = (s: string): string => s.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

  it("MB1: #main-menu > .menu-frame.splash > .clip-board holds svg.clip.open and .clip-sheet > .menu-band with .menu-brand and .menu-rows-col", () => {
    expect(menu).toMatch(/<div\b[^>]*class="menu-frame splash"/);
    const frame = innerOfClass("menu-frame", menu) ?? "";
    const board = innerOfClass("clip-board", frame);
    expect(board, ".clip-board inside .menu-frame").toBeDefined();
    expect(board ?? "").toMatch(/<svg\b[^>]*class="clip open"[^>]*aria-hidden="true"[^>]*focusable="false"/);
    const sheet = innerOfClass("clip-sheet", board ?? "");
    expect(sheet, ".clip-sheet inside .clip-board").toBeDefined();
    // The clip comes before the sheet in the board.
    expect((board ?? "").indexOf("<svg")).toBeLessThan((board ?? "").indexOf("clip-sheet"));
    const band = innerOfClass("menu-band", sheet ?? "");
    expect(band, ".menu-band inside .clip-sheet").toBeDefined();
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

  it("MB1: the clip's markup equals clipboard.ts's CLIP_SVG once whitespace is normalized", () => {
    const svg = /<svg\b[^>]*class="clip open"[\s\S]*?<\/svg>/.exec(menu)?.[0] ?? "";
    expect(norm(svg)).toBe(norm(CLIP_SVG));
    // No color written into the markup: CSS fills each part from its class.
    expect(svg).not.toMatch(/\b(fill|stroke)="/);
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

// ================================================================= MB2: clipLayout and diagramFit (clipboard spec CL3, CL4)

const fitOf = (d: DiagramFit | null): { s: number; yards: number; width: number; height: number } | null => (d === null ? null : { s: Math.round(d.s * 10000) / 10000, yards: d.yards, width: d.width, height: d.height });

describe("MB2 (clipboard spec CL3, CL4): clipLayout, the one rule for the sheet, the wordmark and the play; diagramFit", () => {
  const lay = (windowWidth: number, windowHeight: number, textSize: number, brandHeight: number, rowsHeight: number, keyHeight: number, canvas2d = true) => clipLayout({ windowWidth, windowHeight, textSize, canvas2d, brandHeight, rowsHeight, keyHeight });
  const row = (l: ReturnType<typeof lay>) => ({ chrome: l.chrome, band: l.band, colW: l.colW, hero: l.hero, diagram: fitOf(l.diagram) });

  it("MB2: the designed values sit in one place (clipboard.ts CLIPBOARD)", () => {
    expect(CLIPBOARD).toEqual({
      boardMax: 1040,
      oneColumnInner: 640,
      regularFromHeight: 760,
      chrome: {
        regular: { stage: 24, board: { top: 48, side: 16, bottom: 16 }, sheet: { top: 32, side: 28, bottom: 24 }, clipScale: 1 },
        compact: { stage: 16, board: { top: 40, side: 12, bottom: 12 }, sheet: { top: 24, side: 20, bottom: 16 }, clipScale: 0.8 },
        phone: { stage: 0, board: { top: 40, side: 8, bottom: 8 }, sheet: { top: 24, side: 16, bottom: 16 }, clipScale: 0.8 },
      },
      clipBox: { width: 200, height: 64, sheetTopAt: 42, hingeY: 31 },
      rowsCol: 400,
      gap: 40,
      shortGap: 16,
      heroWord: 390,
      smallWord: 230,
      maxText: 150,
      rowGutter: 34,
      diagram: { widthYards: 55.3, yards: 40, minYards: 24, minS: 5.25, losShare: 0.3, los: 35, gap: 24, keyGap: 8 },
    });
  });

  it("MB2: the worked cases A to J exactly", () => {
    expect(row(lay(1440, 900, 100, 238, 360, 25))).toEqual({ chrome: "regular", band: "two", colW: 512, hero: true, diagram: { s: 9.2586, yards: 40, width: 512, height: 370 } });
    expect(row(lay(1280, 720, 100, 117, 360, 25))).toEqual({ chrome: "compact", band: "two", colW: 536, hero: false, diagram: { s: 9.6926, yards: 40, width: 536, height: 388 } });
    expect(row(lay(1024, 600, 100, 117, 360, 25))).toEqual({ chrome: "compact", band: "two", colW: 488, hero: false, diagram: { s: 7.75, yards: 40, width: 429, height: 310 } });
    expect(row(lay(800, 536, 100, 222, 360, 0))).toEqual({ chrome: "compact", band: "two", colW: 264, hero: false, diagram: null });
    expect(row(lay(900, 700, 100, 197, 360, 25))).toEqual({ chrome: "compact", band: "two", colW: 364, hero: false, diagram: { s: 6.5823, yards: 40, width: 364, height: 263 } });
    expect(row(lay(1280, 720, 125, 238, 450, 29))).toEqual({ chrome: "compact", band: "two", colW: 436, hero: false, diagram: { s: 7.625, yards: 40, width: 422, height: 305 } });
    expect(row(lay(1280, 800, 100, 238, 360, 25))).toEqual({ chrome: "regular", band: "two", colW: 512, hero: true, diagram: { s: 8.625, yards: 40, width: 477, height: 345 } });
    // J: the rows column is the floor (availH 314 from the rows, not 270 from the window).
    expect(row(lay(1024, 560, 100, 117, 480, 25))).toEqual({ chrome: "compact", band: "two", colW: 488, hero: false, diagram: { s: 7.85, yards: 40, width: 434, height: 314 } });
    // G: 150% text, one column at most 640 wide, no play, on any brand and rows height.
    for (const [b, r] of [[238, 360], [500, 700]] as const) expect(row(lay(1920, 1080, 150, b, r, 0))).toEqual({ chrome: "regular", band: "one", colW: 640, hero: false, diagram: null });
  });

  it("MB2: H: canvas2d false gives no play at any size", () => {
    for (const [w, hh, t, b] of [[1440, 900, 100, 238], [3840, 2160, 100, 200], [1280, 720, 100, 117], [900, 700, 125, 197]] as const) expect(lay(w, hh, t, b, 360, 25, false).diagram).toBeNull();
  });

  it("MB2: the edges: two columns at Wp 670 and not 669 at 100%; hero at colW 390 with regular chrome; regular at 760 tall, compact at 759", () => {
    // Compact chrome: Wp = window - 2 * 16 - 2 * 12 - 2 * 20 = window - 96.
    expect(lay(766, 700, 100, 200, 360, 0).band).toBe("two");
    expect(lay(765, 700, 100, 200, 360, 0).band).toBe("one");
    // Regular chrome: Wp = window - 2 * 24 - 2 * 16 - 2 * 28 = window - 136; colW = Wp - 440.
    expect(lay(966, 900, 100, 238, 360, 0)).toMatchObject({ band: "two", colW: 390, hero: true });
    expect(lay(965, 900, 100, 238, 360, 0)).toMatchObject({ band: "two", colW: 389, hero: false });
    // The same width with compact chrome is never hero.
    expect(lay(1440, 759, 100, 238, 360, 0)).toMatchObject({ chrome: "compact", hero: false });
    expect(lay(1440, 760, 100, 238, 360, 0)).toMatchObject({ chrome: "regular", hero: true });
  });

  it("MB2 (CL4): diagramFit's six cases", () => {
    expect(fitOf(diagramFit(512, 445))).toEqual({ s: 9.2586, yards: 40, width: 512, height: 370 });
    expect(fitOf(diagramFit(488, 180))).toEqual({ s: 5.25, yards: 34, width: 290, height: 179 });
    expect(diagramFit(488, 120)).toBeNull();
    expect(diagramFit(290, 400)).toBeNull();
    expect(fitOf(diagramFit(291, 400))).toEqual({ s: 5.2622, yards: 40, width: 291, height: 210 });
    expect(fitOf(diagramFit(342, 126))).toEqual({ s: 5.25, yards: 24, width: 290, height: 126 });
  });
});

// ================================================================= MB3: the app takes the sheet, wordmark and play from clipLayout (CL5)

interface LoopRun {
  readonly fit: Pick<DiagramFit, "s" | "yards">;
  readonly art: unknown;
  readonly still: boolean;
  readonly teams: FieldInk | null;
  readonly human: Team;
}
interface LoopSpy {
  running: boolean;
  runs: LoopRun[];
  scenes: { teams: FieldInk | null; human: Team }[];
  run(canvas: unknown, fit: Pick<DiagramFit, "s" | "yards">, style: unknown, art: unknown, still: boolean, teams?: FieldInk | null, human?: Team): void;
  setScene(teams: FieldInk | null, human: Team): void;
  stop(): void;
}
function loopSpy(): LoopSpy {
  const spy: LoopSpy = {
    running: false,
    runs: [],
    scenes: [],
    run(_c, fit, _s, a, still, teams, human) {
      spy.runs.push({ fit, art: a, still, teams: teams ?? null, human: human ?? "away" });
      spy.running = a !== null && !still;
    },
    setScene(teams, human) {
      spy.scenes.push({ teams, human });
    },
    stop() {
      spy.running = false;
    },
  };
  return spy;
}
const sizeOf = (r: LoopRun | undefined): { width: number; height: number } | null => (r === undefined ? null : { width: Math.round(CLIPBOARD.diagram.widthYards * r.fit.s), height: Math.round(r.fit.yards * r.fit.s) });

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

describe("MB3 (clipboard spec CL5): app.ts sets small, band-one and no-art from clipLayout, and refits", () => {
  // The worked cases (CL3) through the app: the brand text, the rows column and, with a save, the key's line as measured.
  const cases = [
    { name: "A", w: 1440, h: 900, t: 100, brand: 238, rows: 360, save: true, key: 17, small: false, one: false, fit: { width: 512, height: 370 } },
    { name: "B", w: 1280, h: 720, t: 100, brand: 117, rows: 360, save: true, key: 17, small: true, one: false, fit: { width: 536, height: 388 } },
    { name: "C", w: 1024, h: 600, t: 100, brand: 117, rows: 360, save: true, key: 17, small: true, one: false, fit: { width: 429, height: 310 } },
    { name: "D", w: 800, h: 536, t: 100, brand: 222, rows: 360, save: false, key: 17, small: true, one: false, fit: null },
    { name: "E", w: 900, h: 700, t: 100, brand: 197, rows: 360, save: true, key: 17, small: true, one: false, fit: { width: 364, height: 263 } },
    { name: "F", w: 1280, h: 720, t: 125, brand: 238, rows: 450, save: true, key: 21, small: true, one: false, fit: { width: 422, height: 305 } },
    { name: "I", w: 1280, h: 800, t: 100, brand: 238, rows: 360, save: true, key: 17, small: false, one: false, fit: { width: 477, height: 345 } },
    { name: "J", w: 1024, h: 560, t: 100, brand: 117, rows: 480, save: true, key: 17, small: true, one: false, fit: { width: 434, height: 314 } },
    { name: "G", w: 1920, h: 1080, t: 150, brand: 238, rows: 360, save: false, key: 17, small: true, one: true, fit: null },
  ] as const;
  for (const c of cases) {
    it(`MB3: case ${c.name}, ${c.w}x${c.h} at ${c.t}%: wordmark ${c.small ? "small" : "hero"}, ${c.one ? "one column" : "two columns"}, play ${c.fit === null ? "hidden" : `${c.fit.width} by ${c.fit.height}`}`, { timeout: 120_000 }, () => {
      brandText = c.brand;
      rowsH = c.rows;
      keyLine = c.key;
      const m = menuApp({ w: c.w, h: c.h, textSize: c.t, hasSave: c.save });
      m.call("render");
      const f = m.frame();
      expect(f.has("menu-frame") && f.has("splash")).toBe(true);
      expect(byClass(f, "wordmark")[0]?.has("small")).toBe(c.small);
      expect(f.has("band-one")).toBe(c.one);
      expect(f.has("no-art")).toBe(c.fit === null);
      // The clipboard: the board holds the clip and the sheet; the sheet holds the band.
      const board = f.elements[0] as FakeEl;
      expect(board.has("clip-board")).toBe(true);
      expect(board.elements.map((e) => e.classes[0])).toEqual(["clip", "clip-sheet"]);
      const band = byClass(f, "menu-band")[0] as FakeEl;
      expect(band.parentElement?.has("clip-sheet")).toBe(true);
      expect(band.elements.map((e) => e.classes.find((k) => k.startsWith("menu-")))).toEqual(["menu-brand", "menu-rows-col"]);
      const artCol = byClass(f, "menu-art-col")[0];
      if (c.fit === null) {
        // Hidden: no play shows (no-art), and nothing is painted.
        expect(artCol === undefined || artCol.parentElement === null).toBe(true);
        expect(m.loop.runs).toEqual([]);
      } else {
        // The play sits in the brand column, under the brand's text.
        expect(artCol?.parentElement?.has("menu-brand")).toBe(true);
        expect(artCol?.elements[0]?.attrs.get("id")).toBe("menu-art");
        expect(sizeOf(m.loop.runs[m.loop.runs.length - 1])).toEqual(c.fit);
      }
    });
  }

  it("MB3: no Canvas 2D: no-art at 1440x900", { timeout: 120_000 }, () => {
    const m = menuApp({ canvas2d: false });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
    expect(m.loop.runs).toEqual([]);
  });

  it("MB3: a resize recomputes: 1440x900 hero and play, then 800x536 two columns, small, no play (case D)", { timeout: 120_000 }, () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    const win = window as unknown as Record<string, unknown>;
    win["innerWidth"] = 800;
    win["innerHeight"] = 536;
    brandText = 222;
    m.call("onResize");
    const f = m.frame();
    expect(f.has("band-one")).toBe(false);
    expect(f.has("no-art")).toBe(true);
    expect(byClass(f, "wordmark")[0]?.has("small")).toBe(true);
  });

  it("MB3: a text-size change recomputes: 1440x900 at 100% then 150% is one column, small, no play", { timeout: 120_000 }, () => {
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

  it("MB3: the play follows the brand's and the rows' measured heights (they change when Barlow arrives): B, then a taller brand, J's rows floor", { timeout: 120_000 }, () => {
    const m = menuApp({ w: 1280, h: 720, hasSave: true });
    brandText = 117;
    m.call("render");
    expect(sizeOf(m.loop.runs[m.loop.runs.length - 1])).toEqual({ width: 536, height: 388 });
    // A taller brand: availH 720 - 124 - 300 - 24 - 25 = 247, still 40 yards.
    brandText = 300;
    m.call("render");
    expect(sizeOf(m.loop.runs[m.loop.runs.length - 1])).toEqual({ width: 341, height: 247 });
    // Taller still: 147 px is 28 yards at 5.25; 77 px is under 24 yards, hidden.
    brandText = 400;
    m.call("render");
    expect(m.loop.runs[m.loop.runs.length - 1]?.fit.yards).toBe(28);
    brandText = 470;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
    // J: the rows column sets the floor at 1024x560.
    const j = menuApp({ w: 1024, h: 560, hasSave: true });
    brandText = 117;
    rowsH = 360;
    j.call("render");
    expect(sizeOf(j.loop.runs[j.loop.runs.length - 1])).toEqual({ width: 373, height: 270 });
    rowsH = 480;
    j.call("render");
    expect(sizeOf(j.loop.runs[j.loop.runs.length - 1])).toEqual({ width: 434, height: 314 });
  });

  it("MB3: document.fonts.ready re-renders the menu (static read: the fonts callback calls render)", () => {
    const cb = /whenCanvasFontsReady\(document\.fonts,\s*\(\)\s*=>\s*\{([\s\S]*?)\}\);/.exec(appSource)?.[1] ?? "";
    expect(cb).toMatch(/this\.render\(\)/);
    // The old one-off wordmark rule is gone: a second rule for the three classes would drift.
    expect(appSource).not.toMatch(/innerWidth\s*-\s*64\s*<\s*720/);
    expect(appSource).not.toMatch(/\bartShown\b|\bartColumnWidth\b/);
    // One rule: the sheet's classes come from clipLayout only.
    expect(appSource).not.toMatch(/\bmenuLayout\(/);
  });
});
// ================================================================= MB4: the diagram's view (clipboard spec CL13)

describe("MB4 (clipboard spec CL13): clipDiagramView and diagramBox, the play on the sheet, attacking up", () => {
  it("MB4: diagramBox: the line of scrimmage at the offense's own 35, 30% up: 40 yards is 23 to 63, 34 is 25 to 59, 24 is 28 to 52", () => {
    expect(diagramBox(40)).toEqual({ bottom: 23, top: 63 });
    expect(diagramBox(34)).toEqual({ bottom: 25, top: 59 });
    expect(diagramBox(24)).toEqual({ bottom: 28, top: 52 });
  });

  it("MB4: the view takes s, width and height from the fit; x 0 is a yard in; the box's top yard is the top edge; marks max(14, 1.4 s); no turn", () => {
    for (const fit of [FIT_A, diagramFit(488, 180) as DiagramFit, diagramFit(342, 126) as DiagramFit]) {
      const v = clipDiagramView(fit, (s) => Math.max(14, 1.4 * s));
      expect(v.s).toBe(fit.s);
      expect(v.width).toBe(fit.width);
      expect(v.height).toBe(fit.height);
      expect(v.ox).toBe(0);
      expect(v.columnWidth).toBeCloseTo(55.3 * fit.s, 9);
      expect(v.cameraY).toBe(diagramBox(fit.yards).top);
      expect(v.markPx).toBe(Math.max(14, 1.4 * fit.s));
      expect(v.turn).toBeUndefined();
      // The offense attacks up: the box's top yard at the top edge, its bottom yard at the bottom edge.
      expect(toScreen(v, 0, diagramBox(fit.yards).top).y).toBeCloseTo(0, 9);
      expect(Math.abs(toScreen(v, 0, diagramBox(fit.yards).bottom).y - v.height)).toBeLessThanOrEqual(0.5);
    }
  });
});

// ================================================================= MB5: the paper paint, no save (clipboard spec CL14)

/** The full-width line of scrimmage: one 2 px stroke from x 1 straight across. */
const isLos = (o: Op): boolean => o.op === "stroke" && o.lineWidth === 2 && o.dash.length === 0 && o.subpaths.length === 1 && (o.subpaths[0]?.length ?? 0) === 2 && Math.abs((o.subpaths[0]?.[0]?.x ?? NaN) - 1) < 0.01 && Math.abs((o.subpaths[0]?.[0]?.y ?? 0) - (o.subpaths[0]?.[1]?.y ?? NaN)) < 0.01;
/** The colors the paper must never show (DESIGN.md The play on the sheet): grass, white paint, the dark ring, signal. */
const FIELD_COLORS = [COLOR.turf, COLOR.turfStripe, COLOR.sideline, COLOR.line, COLOR.outlineDark, COLOR.signal];

describe("MB5 (clipboard spec CL14): the play painted on the paper, no save", () => {
  const LOOP_FRAMES = Math.ceil((SPLASH_LOOP.fadeIn + SPLASH_LOOP.set + 7000 + SPLASH_LOOP.hold + SPLASH_LOOP.fadeOut) / (1000 / 60));
  // Driven once, on first use (the fake DOM is installed in beforeAll).
  let painted: { frames: Frame[]; rules: Op[]; v: View; all: Op[] } | null = null;
  const paint = (): { frames: Frame[]; rules: Op[]; v: View; all: Op[] } => {
    if (painted !== null) return painted;
    const out = driveLoop({ teams: null, human: "away", frames: LOOP_FRAMES });
    painted = { frames: out.frames, rules: out.offscreens().flatMap((c) => c.t.ops), v: viewAt(FIT_A), all: out.frames.flatMap((f) => f.ops) };
    return painted;
  };

  it("MB5: a whole loop runs and paints marks", { timeout: 120_000 }, () => {
    const d = paint();
    expect(d.frames.filter((f) => discs(f.ops).length === 11).length).toBeGreaterThan(100);
  });

  it("MB5: no text, no grass, no white paint, no dark ring, no signal, and no shadow on any draw", { timeout: 120_000 }, () => {
    const d = paint();
    const all = d.all;
    expect(texts(all).map((o) => o.text)).toEqual([]);
    expect(texts(d.rules)).toEqual([]);
    for (const o of [...all, ...d.rules]) {
      const c = o.op.startsWith("fill") ? o.fill : o.op.startsWith("stroke") ? o.stroke : null;
      if (c !== null) expect(FIELD_COLORS.some((x) => same(x, c)), `${o.op} in ${c}`).toBe(false);
      expect(o.shadow.blur, `${o.op} shadowBlur`).toBe(0);
    }
  });

  it("MB5: the printed rules: 1 px color.clipRule across the full width every 5 yards from the bottom edge, never on an edge, on half pixels", { timeout: 120_000 }, () => {
    const d = paint();
    const v = d.v;
    const strokes = d.rules.filter((o) => o.op === "stroke");
    expect(strokes).toHaveLength(1);
    const s = strokes[0] as Op;
    expect(same(s.stroke, COLOR.clipRule)).toBe(true);
    expect(s.lineWidth).toBe(1);
    expect(s.dash).toEqual([]);
    const ys = s.subpaths.map((p) => p[0]?.y ?? NaN);
    // 40 yards: 5, 10, ... 35 yards up (7 rules), none at 0 or 40.
    expect(ys).toHaveLength(7);
    ys.forEach((y, i) => {
      expect(Math.abs(y - (v.height - 5 * (i + 1) * v.s)), `rule ${i + 1}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs((y % 1) - 0.5), `rule ${i + 1} on a half pixel`).toBeLessThan(1e-9);
    });
    for (const p of s.subpaths) {
      expect(p[0]?.x).toBe(0);
      expect(p[1]?.x).toBe(v.width);
    }
  });

  it("MB5: the line of scrimmage is one 2 px color.ink stroke, full width, under everything else on the sheet", { timeout: 120_000 }, () => {
    const d = paint();
    for (const f of d.frames.filter((x) => discs(x.ops).length === 11)) {
      const los = f.ops.filter(isLos);
      expect(los).toHaveLength(1);
      expect(same((los[0] as Op).stroke, COLOR.ink)).toBe(true);
      expect(Math.abs(((los[0] as Op).subpaths[0]?.[1]?.x ?? 0) - (d.v.width - 1))).toBeLessThan(0.01);
      // First on the sheet: drawn before any path or mark.
      const first = f.ops.findIndex((o) => o.op === "stroke" || o.op === "fill");
      expect(f.ops[first]).toBe(los[0]);
    }
  });

  it("MB5: marks and paths only in color.ink, single strokes (3 px offense and blocks, 2 px defense) with no wider stroke under them; the ball color.ball with a 1.5 px color.clipSheet outline", { timeout: 120_000 }, () => {
    const d = paint();
    const all = d.all;
    for (const o of all) {
      if (o.op === "drawImage" || o.alpha === 0) continue;
      if (o.op === "fill" || o.op === "fillRect") expect([COLOR.ink, COLOR.ball].some((c) => same(c, o.fill)), `fill ${o.fill}`).toBe(true);
      if (o.op === "stroke" || o.op === "strokeRect") {
        const ballOutline = same(o.stroke, COLOR.clipSheet) && o.lineWidth === 1.5 && o.arcs.length === 1;
        expect(same(o.stroke, COLOR.ink) || ballOutline, `stroke ${o.stroke} at ${o.lineWidth} px`).toBe(true);
        expect([5.5, 4, 6], `no ring pass (${o.lineWidth} px)`).not.toContain(o.lineWidth);
      }
    }
    // The ball: a brown fill, then its paper outline.
    const balls = all.filter((o) => o.op === "fill" && same(o.fill, COLOR.ball));
    expect(balls.length).toBeGreaterThan(0);
    for (const f of d.frames) {
      const i = f.ops.findIndex((o) => o.op === "fill" && same(o.fill, COLOR.ball));
      if (i < 0) continue;
      const out = f.ops[i + 1] as Op;
      expect(out.op).toBe("stroke");
      expect(same(out.stroke, COLOR.clipSheet)).toBe(true);
      expect(out.lineWidth).toBe(1.5);
    }
    // Paths are 3 and 2 px; X marks one 3.5 px pass.
    expect(pathStrokes(all, [3]).length).toBeGreaterThan(0);
    expect(pathStrokes(all, [2]).filter((o) => !isLos(o)).length).toBeGreaterThan(0);
    expect(crosses(all).length).toBeGreaterThan(0);
  });

  it("MB5: the only dashed stroke is the ball's flight in color.ink, 2 px, dash 2 5", { timeout: 120_000 }, () => {
    const d = paint();
    const all = d.all;
    const dashed = all.filter((o) => o.op.startsWith("stroke") && o.dash.length > 0);
    for (const o of dashed) {
      expect(same(o.stroke, COLOR.ink)).toBe(true);
      expect(o.dash).toEqual([2, 5]);
      expect(o.lineWidth).toBe(2);
    }
    expect(d.rules.filter((o) => o.dash.length > 0)).toEqual([]);
  });
});

// ================================================================= MB6: the markers (clipboard spec CL2, CL15)

describe("MB6 (clipboard spec CL2, CL15): with a save, the two teams' markers (Lanterns away, Herons home)", () => {
  const slots = matchupSlots(PEEK.away.index, PEEK.home.index);
  const lum = (hex: string): number => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
  };

  it("MB6: TEAM_MARKER is the darker of each slot's fill and end zone color", () => {
    expect(TEAM_MARKER).toHaveLength(8);
    TEAM_MARKER.forEach((m, i) => {
      const fill = SWATCHES[i] as string;
      const ez = TEAM_END_ZONE[i] as string;
      expect(normColor(m), `slot ${i}`).toBe(normColor(lum(fill) <= lum(ez) ? fill : ez));
    });
  });

  it("MB6: clipInk: no save, color.ink both ways with no ring; a save, away and home in their slots' markers (matchupSlots), no ring", () => {
    expect(clipInk(null)).toEqual({ O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } });
    expect(clipInk(PEEK)).toEqual({ O: { fill: TEAM_MARKER[slots.away], ring: null }, X: { fill: TEAM_MARKER[slots.home], ring: null } });
  });

  it("MB6: painted with a save, a loop shows only the two markers, the ball and its paper outline: no other hue, no text", () => {
    const d = driveLoop({ teams: clipInk(PEEK), human: "home", frames: 500 });
    const all = d.frames.flatMap((f) => f.ops);
    expect(texts(all)).toEqual([]);
    const allowed = [TEAM_MARKER[slots.away] as string, TEAM_MARKER[slots.home] as string, COLOR.ink, COLOR.ball, COLOR.clipSheet];
    for (const o of all) {
      const c = o.op.startsWith("fill") ? o.fill : o.op.startsWith("stroke") ? o.stroke : null;
      if (c === null || o.alpha === 0) continue;
      expect(allowed.some((x) => same(x, c)), `${o.op} in ${c}`).toBe(true);
    }
    // The line of scrimmage and the ball's flight stay color.ink; marks and paths wear the markers.
    for (const o of discs(all)) expect([TEAM_MARKER[slots.away], TEAM_MARKER[slots.home]].map((x) => normColor(x as string))).toContain(normColor(o.fill));
  });
});

// ================================================================= the loop, driven frame by frame

interface Frame {
  readonly ops: Op[];
  readonly now: number;
}
/** Runs a SplashLoop on a fake canvas and records each frame's main-canvas paint. */
function driveLoop(o: { teams: FieldInk | null; human: Team; still?: boolean; frames: number; onFrame?: (i: number, loop: SplashLoop) => void; fit?: Pick<DiagramFit, "s" | "yards">; onLoop?: (offense: Team, teams: FieldInk) => void }): { frames: Frame[]; canvas: FakeCanvas; loop: SplashLoop; offscreens: () => FakeCanvas[] } {
  vi.spyOn(Math, "random").mockReturnValue(0.123);
  let now = 10_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const loop = new SplashLoop();
  vi.mocked(Math.random).mockRestore();
  const canvas = new FakeCanvas();
  madeCanvases = [];
  canvas.t.ops = [];
  loop.run(canvas as unknown as HTMLCanvasElement, o.fit ?? FIT_A, TEMPLATES.field, art, o.still ?? false, o.teams, o.human, 1, o.onLoop);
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

describe("MB7 (clipboard spec CL13, CL15): who has the ball, in whose marker, attacking up", () => {
  const slots = matchupSlots(PEEK.away.index, PEEK.home.index);
  const marker: Record<Team, string> = { away: TEAM_MARKER[slots.away] as string, home: TEAM_MARKER[slots.home] as string };
  const LOOP_FRAMES = Math.ceil(((SPLASH_LOOP.fadeIn + SPLASH_LOOP.set + 7000 + SPLASH_LOOP.hold + SPLASH_LOOP.fadeOut) * 3.2) / (1000 / 60));

  for (const human of ["home", "away"] as const) {
    it(`MB7: human ${human}: loop 0 is ${human}'s ball, then the other team, alternating; offense in its marker, defense in the other's, no ring`, { timeout: 180_000 }, () => {
      const offenses: Team[] = [];
      const d = driveLoop({ teams: clipInk(PEEK), human, frames: LOOP_FRAMES, onLoop: (off) => offenses.push(off) });
      const other: Team = human === "home" ? "away" : "home";
      const seq = runs(d.frames.map(offenseFill));
      expect(seq.length, "at least three loops ran").toBeGreaterThanOrEqual(3);
      expect(seq.slice(0, 3)).toEqual([normColor(marker[human]), normColor(marker[other]), normColor(marker[human])]);
      // onLoop names each loop's offense as it starts (the diagram key's input).
      expect(offenses.slice(0, 3)).toEqual([human, other, human]);
      for (const f of d.frames) {
        const o = offenseFill(f);
        if (o === null) continue;
        const off: Team = o === normColor(marker.home) ? "home" : "away";
        const def: Team = off === "home" ? "away" : "home";
        for (const x of crosses(f.ops)) expect(normColor(x.stroke)).toBe(normColor(marker[def]));
        // No ring on the O marks: no 1.5 px stroke at a disc's radius.
        const discR = discs(f.ops)[0]?.arcs[0]?.r ?? 0;
        expect(f.ops.filter((r) => r.op === "stroke" && r.lineWidth === 1.5 && r.arcs.length === 1 && Math.abs((r.arcs[0]?.r ?? 0) - discR) < 0.25)).toEqual([]);
      }
    });
  }

  it("MB7: the offense attacks up whoever has the ball: its O's sit on or below the line of scrimmage, under the X's", { timeout: 180_000 }, () => {
    for (const offense of ["away", "home"] as const) {
      const d = driveLoop({ teams: clipInk(PEEK), human: offense, frames: 40 });
      // The first painted frame of loop 0: the set.
      const f = d.frames.find((x) => discs(x.ops).length === 11) as Frame;
      expect(f, "a frame with 11 discs").toBeDefined();
      const oy = discs(f.ops).map((o) => o.arcs[0]?.c.y ?? NaN);
      const xy = crosses(f.ops).map((o) => crossCenter(o).y);
      expect(xy).toHaveLength(11);
      const mean = (a: number[]): number => a.reduce((s, q) => s + q, 0) / a.length;
      expect(mean(oy)).toBeGreaterThan(mean(xy));
      const los = (f.ops.find(isLos) as Op).subpaths[0]?.[0]?.y ?? NaN;
      for (const y of oy) expect(y).toBeGreaterThanOrEqual(los - 1);
    }
  });

  it("MB7: no save: clipInk(null) every loop, both sides color.ink", { timeout: 180_000 }, () => {
    const d = driveLoop({ teams: null, human: "away", frames: LOOP_FRAMES });
    expect(new Set(d.frames.map(offenseFill).filter((x) => x !== null))).toEqual(new Set([normColor(COLOR.ink)]));
    for (const f of d.frames) {
      for (const x of crosses(f.ops)) expect(same(x.stroke, COLOR.ink)).toBe(true);
      for (const p of pathStrokes(f.ops, [3, 2])) expect(same(p.stroke, COLOR.ink), p.stroke).toBe(true);
    }
  });
});

// ================================================================= MB8: the play's box (clipboard spec CL16)

describe("MB8 (clipboard spec CL16): every mark stays inside the diagram's box and inside the sidelines", () => {
  for (const yards of [40, 34, 24]) {
    it(`MB8: 120 seeds at ${yards} yards`, { timeout: 300_000 }, () => {
      const box = diagramBox(yards);
      const v = viewAt({ s: yards === 40 ? FIT_A.s : 5.25, yards });
      for (let seed = 0; seed < 120; seed++) {
        const p = splashPlay(art, v, seed, undefined, box);
        const n = p.sides.length;
        expect(n).toBe(22);
        for (let i = 0; i < p.steps; i++) {
          for (let j = 0; j < n; j++) {
            const x = p.pos[(i * n + j) * 2] ?? NaN;
            const y = p.pos[(i * n + j) * 2 + 1] ?? NaN;
            if (!(y >= box.bottom && y <= box.top && x >= 0 && x <= 53.3)) expect.fail(`seed ${seed} step ${i} mark ${j} (${p.sides[j]} ${p.positions[j]}) at x ${x.toFixed(2)}, y ${y.toFixed(2)}`);
          }
        }
      }
    });
  }
});

// ================================================================= MB9: one loop painted

describe("MB9 (clipboard spec CL14): the set's designed paths, the fade at the snap, the draw-on, the whistle, the one dotted line", () => {
  const v = viewAt(FIT_A);
  const r = v.markPx / 2;
  const S = (q: Pt): Pt => toScreen(v, q.x, q.y);
  const plays = Array.from({ length: 16 }, (_, seed) => splashPlay(art, v, seed));
  const paintAt = (p: SplashScript, step: number): Op[] => {
    const t = tracker();
    paintSplash(t.g, v, p, step, 1, clipInk(null));
    return t.ops.filter((o) => !isLos(o));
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
      // Marker on paper: single strokes, no ring pass under them (offense 5.5, defense 4 in the game).
      expect(pathStrokes(ops, [5.5, 4])).toEqual([]);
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

  it("MB9: the only dashed stroke on the canvas is the ball's flight (color.ink, 2 px, dash 2 5), and only after the throw", () => {
    for (const p of plays) {
      for (let step = 0; step < p.steps; step += 5) {
        const ops = paintAt(p, step);
        const dashed = ops.filter((o) => (o.op === "stroke" || o.op === "strokeRect") && o.dash.length > 0);
        const flying = p.throwStep >= 0 && step > p.throwStep;
        expect(dashed.length, `step ${step}`).toBe(flying ? 1 : 0);
        for (const o of dashed) {
          expect(same(o.stroke, COLOR.ink)).toBe(true);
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

// ================================================================= MB10: the rules painted once (clipboard spec CL17)

describe("MB10 (clipboard spec CL17): the printed rules are painted once per (width, height, device pixel ratio, page scale)", () => {
  it("MB10: over 60 frames the rules are drawn once (offscreen), and each frame copies them", { timeout: 120_000 }, () => {
    const d = driveLoop({ teams: clipInk(PEEK), human: "home", frames: 60 });
    expect(d.frames.length).toBe(61);
    const mainRules = d.frames.flatMap((f) => f.ops.filter((o) => o.op === "stroke" && same(o.stroke, COLOR.clipRule)));
    expect(mainRules, "the visible canvas draws no rule itself").toEqual([]);
    expect(d.offscreens()).toHaveLength(1);
    const offRules = d.offscreens().flatMap((c) => c.t.ops.filter((o) => o.op === "stroke" && same(o.stroke, COLOR.clipRule)));
    expect(offRules).toHaveLength(1);
    for (const f of d.frames) {
      const copies = f.ops.filter((o) => o.op === "drawImage");
      expect(copies, "one copy of the cached rules a frame").toHaveLength(1);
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

  it("MB12 (clipboard spec CL12): on the paper the note is color.ink at rest and selected; every clipNote note rule an on row can meet has an ink bug-note override; the swatch ring is clipRing", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((mm) => ({ sels: (mm[1] ?? "").split(",").map((s) => s.trim().replace(/\s+/g, " ")), body: mm[2] ?? "" }));
    const colorOf = (body: string): string | undefined => /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1]?.trim();
    expect(rules.some((r) => r.sels.includes(".clip-sheet .row .note.bug-note") && colorOf(r.body) === "var(--ink)")).toBe(true);
    const soft = rules.flatMap((r) => (colorOf(r.body) === "var(--clip-note)" ? r.sels : [])).filter((s) => s.startsWith(".clip-sheet") && /\.note$/.test(s) && !/\.off\b/.test(s));
    expect(soft).toContain(".clip-sheet .row .note");
    for (const s of soft) expect(rules.some((r) => r.sels.includes(`${s}.bug-note`) && colorOf(r.body) === "var(--ink)"), `${s} turns the bug note clipNote with no ${s}.bug-note { color: var(--ink) }`).toBe(true);
    // Selected: the note is ink on the highlighter.
    expect(rules.some((r) => r.sels.includes(".clip-sheet .row.hl .note") && colorOf(r.body) === "var(--ink)")).toBe(true);
    // Both swatch tiers take the paper's ring.
    for (const sel of [".clip-sheet .swatch", ".clip-sheet .swatch.dark"]) expect(rules.some((r) => r.sels.includes(sel) && /box-shadow:\s*inset 0 0 0 1px var\(--clip-ring\)/.test(r.body)), sel).toBe(true);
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
describe("MB13: the play changes from neutral to the matchup only before the first loop or at a loop boundary", () => {
  it("MB13: SplashLoop.setScene mid-play: the play finishes neutral, the teams arrive with the next loop's fade-in", { timeout: 180_000 }, () => {
    const slots = matchupSlots(PEEK.away.index, PEEK.home.index);
    let setAt = -1;
    const d = driveLoop({
      teams: null,
      human: "away",
      frames: 1400,
      onFrame: (i, loop) => {
        // About 1.2 s in: inside the set or the live play of loop 0.
        if (i === 70) {
          loop.setScene(clipInk(PEEK), "home");
          setAt = i + 1;
        }
      },
    });
    expect(setAt).toBeGreaterThan(0);
    const fills = d.frames.map(offenseFill);
    // The boundary: the first frame whose marks wear a team's marker.
    const boundary = fills.findIndex((f) => f !== null && f !== normColor(COLOR.ink));
    expect(boundary, "the teams arrive").toBeGreaterThan(setAt);
    // Before it every mark is neutral; from it every mark wears the teams' markers.
    for (const f of fills.slice(0, boundary)) if (f !== null) expect(f).toBe(normColor(COLOR.ink));
    const after = fills.slice(boundary).filter((f): f is string => f !== null);
    expect(after.length).toBeGreaterThan(0);
    expect(after[0]).toBe(normColor(TEAM_MARKER[slots.home] as string));
    for (const f of after) expect([normColor(TEAM_MARKER[slots.home] as string), normColor(TEAM_MARKER[slots.away] as string)]).toContain(f);
    // The loop that was playing ran out (faded out), and the matchup came in with the next fade-in.
    const lastNeutral = d.frames.slice(0, boundary).reverse().find((f) => offenseFill(f) !== null) as Frame;
    expect(Math.max(...discs(lastNeutral.ops).map((o) => o.alpha)), "the neutral play ended in its fade-out").toBeLessThan(0.25);
    const firstTeam = d.frames[boundary] as Frame;
    expect(Math.max(...discs(firstTeam.ops).map((o) => o.alpha)), "the matchup arrived with a fade-in").toBeLessThan(0.25);
    // The time from setScene to the boundary is the rest of the loop, not a cut.
    expect(((d.frames[boundary] as Frame).now - (d.frames[setAt] as Frame).now) / 1000).toBeGreaterThan((SPLASH_LOOP.hold + SPLASH_LOOP.fadeOut) / 1000);
  });

  it("MB13: in the app, while the peek is awaited the play is neutral with no marks; 1 s after ready the first loop starts neutral; a late peek reaches the running loop via setScene, not a restart", { timeout: 120_000 }, () => {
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
    expect(first?.teams).toBeNull();
    // 1 s later, still no answer: the loop starts neutral.
    now += 1001;
    wait?.fn();
    const started = m.loop.runs[m.loop.runs.length - 1];
    expect(started?.art).not.toBeNull();
    expect(started?.teams).toBeNull();
    const runsBefore = m.loop.runs.length;
    // The peek arrives during the play: no restart, the teams wait for the boundary.
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    expect(m.loop.runs.length, "the running loop is not restarted").toBe(runsBefore);
    const handed = m.loop.scenes[m.loop.scenes.length - 1];
    expect(handed?.human).toBe("home");
    expect(handed?.teams).toEqual(clipInk(PEEK));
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
    expect(r?.teams).toEqual(clipInk(PEEK));
  });

  it("MB13 (States): no save and blocked storage start the neutral loop at once", { timeout: 120_000 }, () => {
    for (const o of [{ hasSave: false }, { hasSave: false, storage: false }]) {
      const m = menuApp(o);
      m.call("render");
      const r = m.loop.runs[m.loop.runs.length - 1];
      expect(r?.art).not.toBeNull();
      expect(r?.teams).toBeNull();
    }
  });

  it("MB13 (States, Decision 15): loading league data: the play's column is there and painted neutral with no marks; the rows column shows the meter", { timeout: 120_000 }, () => {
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
    expect(r?.teams).toBeNull();
  });

  it("MB13 (States): checking for a save: Continue off, the play neutral with no marks", { timeout: 120_000 }, () => {
    const m = menuApp({ checking: true });
    m.call("render");
    const b = continueRow(m.frame()) as FakeEl;
    expect(b.attrs.get("aria-disabled")).toBe("true");
    expect(b.textContent).toContain("checking for a saved game");
    expect(m.loop.runs[m.loop.runs.length - 1]?.art).toBeNull();
  });
});

// ================================================================= MB14: entrance and reduced motion
describe("MB14 (clipboard spec CL21): the entrance leaves the play alone, the clip snaps shut once; reduced motion is one still set frame", () => {
  it("MB14: MENU_ENTER is the spec's: the wordmark 400 ms rising 12 px, the bar from 200 ms, the rows from 240 ms, the clip from 280 ms over 140 ms, open at scaleY(0.6) and 7 units down", () => {
    expect(MENU_ENTER).toEqual({ wordmarkMs: 400, ruleAt: 200, rowsAt: 240, risePx: 12, clipAt: 280, clipMs: 140, clipOpenScale: 0.6, clipOpenDrop: 7 });
  });

  it("MB14: no CSS animation or transition on .menu-art-col, .menu-art or #menu-art, and the .enter rules don't reach them", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((mm) => ({ sels: (mm[1] ?? "").split(",").map((s) => s.trim()), body: mm[2] ?? "" }));
    const field = rules.filter((r) => r.sels.some((s) => /menu-art|#menu-art/.test(s)));
    for (const r of field) expect(r.body, r.sels.join(", ")).not.toMatch(/\b(animation|transition)\s*:/);
    const enter = rules.filter((r) => r.sels.some((s) => /\.enter\b/.test(s)) && /\banimation/.test(r.body));
    for (const r of enter) for (const s of r.sels) expect(s, "an entrance animation on the frame itself would move the play").not.toMatch(/^\.menu-frame\.enter$|^\.enter$|menu-art/);
  });

  it("MB14: while loading the clip is open; on the first show after load it loses open in the frame that takes the entrance; the play's column and canvas carry no animation class or style; keys act on the first frame", { timeout: 120_000 }, () => {
    vi.spyOn(performance, "now").mockReturnValue(80_000);
    const m = menuApp({ hasSave: false, loading: { file: "data/teams/names.json", done: 2, total: 8 } });
    m.call("render");
    expect(byClass(m.frame(), "clip")[0]?.classes).toEqual(["clip", "open"]);
    m.app["loading"] = null;
    m.call("render");
    const f = m.frame();
    expect(f.has("enter")).toBe(true);
    expect(byClass(f, "clip")[0]?.classes).toEqual(["clip"]);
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

  it("MB14: a later return to the main menu shows the clip shut with no snap", { timeout: 120_000 }, () => {
    let now = 80_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const m = menuApp({});
    m.call("render");
    now += 5000;
    m.app["stack"] = [{ id: "title" }, { id: "settings" }];
    m.call("render");
    m.app["stack"] = [{ id: "title" }];
    m.call("render");
    const f = m.frame();
    expect(f.has("enter")).toBe(false);
    expect(byClass(f, "clip")[0]?.classes).toEqual(["clip"]);
  });

  it("MB14: reduced motion: no entrance class, the clip shut in one frame when the rows show, and the app asks for the still frame", { timeout: 120_000 }, () => {
    const m = menuApp({ reduced: true });
    m.call("render");
    expect(m.frame().has("enter")).toBe(false);
    expect(byClass(m.frame(), "clip")[0]?.classes).toEqual(["clip"]);
    expect(byClass(m.frame(), "rows")[0]?.has("enter") ?? false).toBe(false);
    expect(m.loop.runs[m.loop.runs.length - 1]?.still).toBe(true);
  });

  it("MB14, Decision 14: the still frame is SPLASH_CALL (shotgun play action against nickel Cover 3) at the set, the human's team on offense in its marker, attacking up, no requestAnimationFrame", () => {
    expect(SPLASH_CALL).toEqual({ formation: "shotgun", play: "playAction", pkg: "nickel", preset: "nickelCover3" });
    const slots = matchupSlots(PEEK.away.index, PEEK.home.index);
    const marker: Record<Team, string> = { away: TEAM_MARKER[slots.away] as string, home: TEAM_MARKER[slots.home] as string };
    const v = viewAt(FIT_A);
    for (const human of ["home", "away"] as const) {
      rafCalls = 0;
      let keyed: Team | null = null;
      const d = driveLoop({ teams: clipInk(PEEK), human, still: true, frames: 5, onLoop: (off) => (keyed = off) });
      expect(rafCalls, "no requestAnimationFrame under reduced motion").toBe(0);
      expect(d.frames).toHaveLength(1);
      expect(keyed, "the key is set once for the still frame").toBe(human);
      const ops = d.frames[0]?.ops ?? [];
      // The human's team has the ball, in its marker.
      const ds = discs(ops);
      expect(ds).toHaveLength(11);
      for (const o of ds) expect(normColor(o.fill)).toBe(normColor(marker[human]));
      // Lined up as the play cards draw shotgun play action and nickel Cover 3 at the offense's own 35,
      // moved as one by the toy's fit shift (fitShift, unchanged) when the 40-yard box needs it: the
      // painted line of scrimmage says where the 35 went.
      const losY = (ops.find(isLos) as Op).subpaths[0]?.[0]?.y ?? NaN;
      const dy = v.cameraY - losY / v.s - 35;
      expect(Math.abs(dy), "the shift is a few yards at most").toBeLessThanOrEqual(5);
      const off = offenseArt("shotgun", "playAction", slotsFromCounts(personnelJson.offense["shotgun"] ?? {}), TEMPLATES, 35, v.s);
      const def = defenseArt("nickel", "nickelCover3", slotsFromCounts(personnelJson.packages["nickel"] ?? {}), TEMPLATES, 35, v.s);
      for (const mk of off.marks) {
        const q = toScreen(v, mk.x, mk.y + dy);
        expect(Math.min(...ds.map((o) => segLen(o.arcs[0]?.c as Pt, q))), `O ${mk.x.toFixed(1)},${mk.y.toFixed(1)}`).toBeLessThan(0.5);
      }
      const xs = crosses(ops).map(crossCenter);
      expect(xs).toHaveLength(11);
      for (const mk of def.marks) {
        const q = toScreen(v, mk.x, mk.y + dy);
        expect(Math.min(...xs.map((c) => segLen(c, q))), `X ${mk.x.toFixed(1)},${mk.y.toFixed(1)}`).toBeLessThan(0.5);
      }
      // At the set: the designed paths at full strength, no ball flight.
      const paths = pathStrokes(ops).filter((o) => !isLos(o));
      expect(paths.length).toBeGreaterThan(5);
      expect(paths.every((o) => o.alpha === 1)).toBe(true);
      expect(ops.filter((o) => o.dash.length > 0 && o.op === "stroke")).toEqual([]);
    }
  });

  it("MB14: the still frame with no save is color.ink on the paper", () => {
    const d = driveLoop({ teams: null, human: "away", still: true, frames: 5 });
    expect(rafCalls).toBe(0);
    const ds = discs(d.frames[0]?.ops ?? []);
    expect(ds).toHaveLength(11);
    for (const o of ds) expect(same(o.fill, COLOR.ink)).toBe(true);
  });
});

// ================================================================= MB15: contrast and colorblind figures

describe("MB15 (clipboard spec CL22): the clipboard contrast figures, by the full method", () => {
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
  /** An rgba() color flattened over an opaque hex, as the eye sees it on that ground. */
  const over = (rgba: string, base: string): string => {
    const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(rgba);
    if (m === null) return rgba;
    const a = Number(m[4]);
    const b = parse(base);
    const mix = [1, 2, 3].map((i, k) => Math.round(a * Number(m[i]) + (1 - a) * (b[k] as number)));
    return `#${mix.map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  };

  it("MB15: the method reproduces DESIGN.md's typical figures (chalk 17.35, chalkSoft 9.09 on the stage)", () => {
    near(ratio(COLOR.chalk, COLOR.bg, "typical"), 17.35, "chalk on the stage");
    near(ratio(COLOR.chalkSoft, COLOR.bg, "typical"), 9.09, "chalkSoft on the stage");
  });

  it("MB15 (clipboard spec CL22): text on the sheet: ink 13.34, clipNote 5.56, clipNote on a key hint 4.80, ink on a key hint 11.50, on the highlighter 11.42, on gold 9.95 (all 4.5:1 or better)", () => {
    const pairs: [string, string, number, string][] = [
      [COLOR.ink, COLOR.clipSheet, 13.34, "ink on the paper"],
      [COLOR.clipNote, COLOR.clipSheet, 5.56, "clipNote on the paper"],
      [COLOR.clipNote, COLOR.clipKey, 4.8, "clipNote on a key hint"],
      [COLOR.ink, COLOR.clipKey, 11.5, "ink on a key hint"],
      [COLOR.clipSheet, COLOR.ink, 13.34, "the selected key hint"],
      [COLOR.ink, COLOR.clipHighlight, 11.42, "ink on the highlighter"],
      [COLOR.ink, COLOR.gold, 9.95, "ink on the pressed key"],
    ];
    for (const [a, b, want, what] of pairs) {
      const r = ratio(a, b, "typical");
      near(r, want, what);
      expect(r, what).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("MB15 (clipboard spec CL22): the team markers on the paper: 4.11 typical at the lowest slot, 3:1 or better in every simulation (protanopia 4.25, deuteranopia 3.70, tritanopia 4.14)", () => {
    const want = [4.11, 4.25, 3.7, 4.14];
    visions.forEach((vis, i) => {
      const low = Math.min(...TEAM_MARKER.map((m) => ratio(m, COLOR.clipSheet, vis)));
      near(low, want[i] as number, `lowest marker, ${vis}`);
      expect(low).toBeGreaterThanOrEqual(3);
    });
  });

  it("MB15 (clipboard spec CL22): the ball 6.58 on the paper; the swatch ring over each swatch 3.45 or better against the paper (slot 3 the lowest)", () => {
    near(ratio(COLOR.ball, COLOR.clipSheet, "typical"), 6.58, "the ball on the paper");
    const rings = SWATCHES.map((s) => ratio(over(COLOR.clipRing, s), COLOR.clipSheet, "typical"));
    const low = Math.min(...rings);
    expect(low).toBeGreaterThanOrEqual(3.45);
    expect(rings.indexOf(low)).toBe(3);
  });

  it("MB15 (clipboard spec CL22): the decorative pairs as DESIGN.md gives them: rules 1.20, highlighter 1.17, the gold bar 1.34, the board on the stage 1.51, the paper on the board 11.38, the steels on the board 8.04 and 4.14", () => {
    near(ratio(COLOR.clipRule, COLOR.clipSheet, "typical"), 1.2, "rules on the paper");
    near(ratio(COLOR.clipHighlight, COLOR.clipSheet, "typical"), 1.17, "highlighter on the paper");
    near(ratio(COLOR.gold, COLOR.clipSheet, "typical"), 1.34, "the gold bar on the paper");
    near(ratio(COLOR.clipBoard, COLOR.bg, "typical"), 1.51, "the board on the stage");
    near(ratio(COLOR.clipSheet, COLOR.clipBoard, "typical"), 11.38, "the paper on the board");
    near(ratio(COLOR.clipSteel, COLOR.clipBoard, "typical"), 8.04, "clipSteel on the board");
    near(ratio(COLOR.clipSteelDark, COLOR.clipBoard, "typical"), 4.14, "clipSteelDark on the board");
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

  it("MB16: painting the sheet's rules and a whole play makes no gradient", () => {
    const v = viewAt(FIT_A);
    const t = tracker();
    paintRules(t.g, v, FIT_A.yards);
    const p = splashPlay(art, v, 3);
    for (let step = 0; step < p.steps; step += 10) paintSplash(t.g, v, p, step, 1, clipInk(PEEK));
    expect(t.gradCalls).toBe(0);
  });
});

// ================================================================= MB17: what node can check of MM13

describe("MB17 (partial; the scrollWidth check needs a browser): rows reachable, footer shown", () => {
  for (const [w, h, t] of [[1280, 720, 100], [1280, 720, 200], [800, 536, 100], [800, 536, 200]] as const) {
    // Five rows since docs/specs/m4-franchise-screens.md F1 added 3 Franchise.
    it(`MB17: ${w}x${h} at ${t}%: five row buttons in the tab order and the footer keys in the rows column`, { timeout: 120_000 }, () => {
      rowsH = t === 200 ? 700 : 360;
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
    // The sheet's gap (clipboard spec, styles.css :root): 40 px, CLIPBOARD.gap.
    expect(/--menu-gap:\s*40px/.test(css)).toBe(true);
    expect(/\.menu-frame\.band-one \.menu-band\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)[^}]*max-width:\s*var\(--menu-narrow-max\)/.test(css)).toBe(true);
    expect(/--menu-narrow-max:\s*640px/.test(css)).toBe(true);
    // The play sits 24 px under the brand's text, in the brand column (clipboard spec, styles.css Diagram).
    expect(/\.menu-brand > \.menu-art-col\s*\{[^}]*margin-top:\s*24px/.test(css)).toBe(true);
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
  // The menu no longer turns the field (clipboard spec, field.ts stays put): the turned frame is
  // built here directly, and the marks drawn with drawMark's defaults (shadowed).
  const pos = (q: Pt, pv: View): Pt => ({ x: pv.ox + (1 + q.x) * pv.s, y: (pv.cameraY - q.y) * pv.s });
  for (const turn of [90, -90] as const) {
    it(`MB19: turn ${turn}: every shadowed pass has shadowOffsetY 2 and shadowOffsetX 0`, () => {
      const v: View = { s: 8, ox: 0, width: 976, height: 442, columnWidth: 55.3 * 8, cameraY: 0, markPx: 14, turn };
      const p = splashPlay(art, viewAt(FIT_A), 2);
      const n = p.sides.length;
      const at = Math.floor(p.steps / 2);
      const t = tracker();
      withTurn(t.g, v, (pv) => {
        for (let j = 0; j < n; j++) {
          const side = p.sides[j] === "X" ? "X" : "O";
          const q = pos({ x: p.pos[(at * n + j) * 2] ?? 0, y: 80 - (p.pos[(at * n + j) * 2 + 1] ?? 0) }, pv);
          drawMark(t.g, side, NEUTRAL_INK[side], q.x, q.y, pv.markPx / 2);
        }
      });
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
 * The rows column as the browser would lay it out at 100% text: 360 px with one-line rows; a row is as
 * tall as its content (48 px, or 20 px of padding plus two 21 px type.note lines when Continue's mini
 * bug wraps in the 400 px column, as the spec says it often will) or its CSS min-height, whichever is more.
 */
const contentRows = (col: FakeEl): number =>
  360 +
  col
    .all()
    .filter((e) => e.tagName === "button" && e.has("row"))
    .reduce((sum, row) => sum + Math.max(48, rowMinHeight(row), row.all().some((x) => x.has("note") && x.all().some((y) => y.has("swatch"))) ? 20 + 2 * 21 : 48) - 48, 0);

describe("Decision 15, MB13 (clipboard spec CL18): the play doesn't move when Continue's note or the key arrives (1280x720, height-limited)", () => {
  it("Decision 15: with a save, the play's size and the loop stay put when the peek answers before the 1 s wait ends", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    rowsModel = contentRows;
    const m = menuApp({ w: 1280, h: 720, hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    const before = m.loop.runs[m.loop.runs.length - 1];
    expect(sizeOf(before), "the play shows at 1280x720").not.toBeNull();
    expect(before?.art, "no marks while the peek is awaited").toBeNull();
    now += 300;
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    expect((byClass(continueRow(m.frame()) as FakeEl, "note")[0] as FakeEl).textContent).toContain("Lanterns 7");
    const after = m.loop.runs[m.loop.runs.length - 1];
    expect(after?.art, "the first loop starts").not.toBeNull();
    expect(after?.fit, "the play is the same size as before the note").toEqual(before?.fit);
    expect(m.frame().has("no-art")).toBe(false);
  });

  it("MB13: with a save, a peek that answers after the loop started neither resizes the field nor restarts the loop", { timeout: 120_000 }, () => {
    let now = 50_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    rowsModel = contentRows;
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
    expect(m.loop.scenes[m.loop.scenes.length - 1]?.teams).toEqual(clipInk(PEEK));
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
  it("Continue turns on with its note and swatches, and the play takes the teams at the next loop boundary", { timeout: 120_000 }, async () => {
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
    expect(handed?.teams).toEqual(clipInk(pk.peek));
    expect(handed?.human).toBe(pk.peek.human);
  });
});

function steps41(): Extract<FromWorker, { t: "step" }>[] {
  return simGame(41, "away").sent.filter((m): m is Extract<FromWorker, { t: "step" }> => m.t === "step");
}
