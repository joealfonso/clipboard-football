// The pixel players' art at draw time (docs/specs/m2-8bit-players.md, D4 and D11): the whole-number
// scale, the grid to RGBA buffer, the atlas per team palette and scale, and the one blit per figure.
// Pure where it can be; the canvas is made by an injected factory, so tests run without a DOM.
// Colors come from a palette resolved per team through the grid's slot table (GRID_SLOTS),
// never from fixed characters, so a new look only adds characters and slots.

import { DOWN_GRID, PLAYER_GRIDS, POSITION_BUILD, type Build, type PlayerGrid } from "./playerGrids";
import { NO_SHADOW } from "./tokens";
import type { Facing4 } from "./poses";

/**
 * What each grid character means (the letters of playerGrids.ts): a named palette slot, resolved per
 * team through SLOT_COLORS. "clear" is transparent. A new look adds characters here and their slots
 * there; the grids, the atlas and the blit don't change. At most MAX_SLOTS characters. It lives here,
 * not in playerGrids.ts, so the artist's file replaces that one whole.
 */
export const GRID_SLOTS: Readonly<Record<string, string>> = { ".": "clear", o: "ring", f: "fill", h: "helmet", p: "pants", m: "mark" };

/** One team's colors as the palette reads them: fieldInk's fill and field ring, the team's trim, and its mark color. */
export interface FigureInk {
  readonly fill: string;
  readonly ring: string | null;
  readonly trim?: string;
  /** TeamInk.mark (the bold pass): the facemask bar and back stripe. Absent: the ring. */
  readonly mark?: string;
  /** TeamInk.pants: the fill or the trim. Absent: the trim. */
  readonly pants?: string;
}

/** A palette slot's color for one team on the field. Null: transparent. */
export type SlotColor = (ink: FigureInk) => string | null;

/**
 * The slots (DESIGN.md Marks, Player, and the Home Kit look): clear, the team fill (the jersey), the
 * team's field ring (fieldInk's, so the field ring exception holds), and the helmet and pants in the
 * team's trim (TEAM_TRIM; the fill when none is given). A side with no ring (none on the field
 * today) draws its ring pixels in its fill.
 */
export const SLOT_COLORS: Readonly<Record<string, SlotColor>> = {
  clear: () => null,
  fill: (ink) => ink.fill,
  ring: (ink) => ink.ring ?? ink.fill,
  helmet: (ink) => ink.trim ?? ink.fill,
  pants: (ink) => ink.pants ?? ink.trim ?? ink.fill,
  // The facemask bar and back stripe (bold pass, Joseph 2026-12-13): TeamInk.mark, which is the fill or the ring, never a fifth color.
  mark: (ink) => ink.mark ?? ink.ring ?? ink.fill,
};

/** At most this many grid characters (and so colors) in one palette. */
export const MAX_SLOTS = 8;

/** A resolved palette: each grid character to its CSS color, or null for transparent. A character mapped to undefined is not in it. */
export type Palette = Readonly<Record<string, string | null | undefined>>;

/** One team's palette: every character of `slots` through its slot's color function. */
export function resolvePalette(ink: FigureInk, slots: Readonly<Record<string, string>> = GRID_SLOTS, colors: Readonly<Record<string, SlotColor>> = SLOT_COLORS): Palette {
  const chars = Object.keys(slots);
  if (chars.length > MAX_SLOTS) throw new Error(`player grids: ${chars.length} slot characters, at most ${MAX_SLOTS}`);
  const out: Record<string, string | null> = {};
  for (const c of chars) {
    const slot = slots[c] as string;
    const f = colors[slot];
    if (f === undefined) throw new Error(`player grids: no color for slot "${slot}" (character "${c}")`);
    out[c] = f(ink);
  }
  return out;
}

/** The grids' height in source pixels (14): every grid has this many rows, and D4's scale reads it. */
export const GRID_SIZE = DOWN_GRID.length;

/** A build's grid width in source pixels (bold pass, Joseph 2026-12-13: 16 for big, 14 for mid and slim). */
export function gridWidth(build: Build): number {
  return (PLAYER_GRIDS[build].N.set[0] ?? "").length;
}

/** The builds, in bake order. */
export const BUILDS: readonly Build[] = ["big", "mid", "slim"];

/** A player's build from his position (POSITION_BUILD) only; a missing or unknown position is mid (P8B31). */
export function buildOf(position: string | undefined): Build {
  // Own keys only: "constructor", "toString" and the like are unknown positions, so mid.
  return position !== undefined && Object.hasOwn(POSITION_BUILD, position) ? (POSITION_BUILD[position] as Build) : "mid";
}

/**
 * The figure's whole-number scale (D4): the largest k with `size * k <= (markPx + 2) * bs`, never
 * under 1. `bs` is the canvas's device pixels per CSS px (the pixel ratio times the page scale).
 */
export function figureScale(markPx: number, bs: number, size: number = GRID_SIZE): number {
  return Math.max(1, Math.floor(((markPx + 2) * bs + 1e-9) / size));
}

/** The figure's drawn size in CSS px at scale k: `size * k / bs` (its height; pass a build's gridWidth for its width). */
export function figurePx(k: number, bs: number, size: number = GRID_SIZE): number {
  return (size * k) / bs;
}

/** An RGBA buffer, row by row, 4 bytes a pixel. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** "#RRGGBB" or "rgb(a)(r, g, b[, a])" to RGBA bytes. */
export function rgbaOf(css: string): readonly [number, number, number, number] {
  const h = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (h !== null) {
    const n = parseInt(h[1] as string, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  }
  const m = /^rgba?\(([^)]+)\)$/i.exec(css.trim());
  if (m !== null) {
    const p = (m[1] as string).split(",").map((s) => Number(s.trim()));
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, Math.round(255 * (p[3] ?? 1))];
  }
  throw new Error(`player grids: can't read the color "${css}"`);
}

/**
 * One grid at scale k (P8B2): an RGBA buffer `width * k` wide and `rows * k` tall (width the grid's
 * columns) in which each source pixel is a solid k by k block of its palette color, transparent where
 * the palette says null. `mirror` flips it left to right (facing W from E, head left from head right).
 */
export function spritePixels(grid: PlayerGrid, palette: Palette, k: number, mirror = false): Pixels {
  const w = (grid[0] ?? "").length * k;
  const h = grid.length * k;
  const data = new Uint8ClampedArray(w * h * 4);
  paintGrid(data, w, 0, 0, grid, palette, k, mirror);
  return { width: w, height: h, data };
}

function paintGrid(data: Uint8ClampedArray, stride: number, x0: number, y0: number, grid: PlayerGrid, palette: Palette, k: number, mirror: boolean): void {
  const rows = grid.length;
  const width = (grid[0] ?? "").length;
  const rgba = new Map<string, readonly [number, number, number, number] | null>();
  for (let r = 0; r < rows; r++) {
    const row = grid[r] as string;
    if (row.length !== width) throw new Error(`player grids: row ${r} is ${row.length} wide, not ${width}`);
    for (let c = 0; c < width; c++) {
      const ch = row[mirror ? width - 1 - c : c] as string;
      let px = rgba.get(ch);
      if (px === undefined) {
        if (palette[ch] === undefined) throw new Error(`player grids: character "${ch}" is not in the slot table`);
        const css = palette[ch];
        px = css === null ? null : rgbaOf(css);
        rgba.set(ch, px);
      }
      if (px === null) continue;
      for (let dy = 0; dy < k; dy++) {
        let i = ((y0 + r * k + dy) * stride + x0 + c * k) * 4;
        for (let dx = 0; dx < k; dx++, i += 4) {
          data[i] = px[0];
          data[i + 1] = px[1];
          data[i + 2] = px[2];
          data[i + 3] = px[3];
        }
      }
    }
  }
}

/** The atlas's columns (D11), left to right. */
export const ATLAS_COLUMNS = ["set", "runA", "pass", "runB", "engaged1", "engaged2", "throw"] as const;
export type AtlasColumn = (typeof ATLAS_COLUMNS)[number];
/** The atlas's rows (D11), top to bottom: four facings (W the E grids mirrored), then the down row (head right, head left). */
export const ATLAS_ROWS = ["N", "E", "S", "W", "down"] as const;

/** The canvas the atlas is baked into: the browser's OffscreenCanvas or canvas, or a test's. */
export interface AtlasCanvas {
  width: number;
  height: number;
  getContext(kind: "2d"): unknown;
}
export type CanvasFactory = (width: number, height: number) => AtlasCanvas;

/** A context that can take the baked pixels (the subset of CanvasRenderingContext2D the bake uses). */
interface BakeContext {
  createImageData(w: number, h: number): { readonly data: Uint8ClampedArray };
  putImageData(img: unknown, x: number, y: number): void;
}

/** A canvas with no DOM (Node, tests that inject nothing): it holds the size and accepts the bake, and draws nothing. */
function headlessCanvas(width: number, height: number): AtlasCanvas {
  const ctx: BakeContext = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => undefined };
  return { width, height, getContext: () => ctx };
}

/** The browser's offscreen canvas where there is one, else a DOM canvas, else the headless one. */
export const defaultCanvasFactory: CanvasFactory = (width, height) => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height) as unknown as AtlasCanvas;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c as unknown as AtlasCanvas;
  }
  return headlessCanvas(width, height);
};

/** One baked atlas: its canvas, the scale, the cell's height (`cell`, 14k) and width (`w`: the build's grid width times k), device px. */
export interface Atlas {
  readonly canvas: AtlasCanvas;
  readonly k: number;
  readonly cell: number;
  readonly w: number;
}

/**
 * The atlas's whole RGBA buffer for one palette at scale k (pure: what the cache puts on its canvas).
 * Cells are the grids' width by 14, times k. The shared down grid is centered in a wider cell (big's).
 */
export function atlasPixels(palette: Palette, k: number, grids: (typeof PLAYER_GRIDS)[Build] = PLAYER_GRIDS.mid, down: PlayerGrid = DOWN_GRID): Pixels {
  const cols = (grids.N.set[0] ?? "").length;
  const cw = cols * k;
  const ch = GRID_SIZE * k;
  const width = ATLAS_COLUMNS.length * cw;
  const height = ATLAS_ROWS.length * ch;
  const data = new Uint8ClampedArray(width * height * 4);
  const downCols = (down[0] ?? "").length;
  if (downCols > cols || (cols - downCols) % 2 !== 0) throw new Error(`player grids: the down grid (${downCols} wide) can't center in a ${cols}-wide cell`);
  const inset = ((cols - downCols) / 2) * k;
  ATLAS_ROWS.forEach((row, ri) => {
    const y = ri * ch;
    if (row === "down") {
      paintGrid(data, width, inset, y, down, palette, k, false);
      paintGrid(data, width, cw + inset, y, down, palette, k, true);
      return;
    }
    const src = row === "W" ? grids.E : grids[row];
    ATLAS_COLUMNS.forEach((col, ci) => {
      const g = src[col];
      if ((g[0] ?? "").length !== cols || g.length !== GRID_SIZE) throw new Error(`player grids: ${row} ${col} is not ${cols} by ${GRID_SIZE}`);
      paintGrid(data, width, ci * cw, y, g, palette, k, row === "W");
    });
  });
  return { width, height, data };
}

/** The characters a build's grids use (with the shared down grid): the atlas key reads only these. */
const USED = new Map<Build, readonly string[]>();
function usedChars(build: Build): readonly string[] {
  let u = USED.get(build);
  if (u === undefined) {
    const set = new Set<string>();
    const g = PLAYER_GRIDS[build];
    for (const f of ["N", "E", "S"] as const) for (const c of ATLAS_COLUMNS) for (const row of g[f][c]) for (const ch of row) set.add(ch);
    for (const row of DOWN_GRID) for (const ch of row) set.add(ch);
    u = [...set].sort();
    USED.set(build, u);
  }
  return u;
}

/**
 * The atlas cache (D11): one baked canvas per (palette, k), baked on first use and never recolored
 * after. `clear` on a new game. It never holds more than `limit` atlases (a guard: a game uses two
 * palettes times the scales in use).
 */
export class FigureAtlases {
  private readonly cache = new Map<string, Atlas>();
  constructor(
    private readonly factory: CanvasFactory = defaultCanvasFactory,
    // Two inks times three builds, for up to three k values at once.
    private readonly limit = 18,
  ) {}

  /** How many atlases are baked now. */
  get size(): number {
    return this.cache.size;
  }

  /** The atlas for this palette and build at scale k, baked now if it isn't yet. */
  atlas(palette: Palette, k: number, build: Build = "mid"): Atlas {
    // Keyed by the colors of the characters this build draws: two palettes that paint it alike share an atlas.
    const key = `${build}|${k}|${usedChars(build)
      .map((c) => `${c}=${palette[c] === undefined ? "?" : (palette[c] ?? "")}`)
      .join(",")}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    if (this.cache.size >= this.limit) this.cache.clear();
    const px = atlasPixels(palette, k, PLAYER_GRIDS[build]);
    const canvas = this.factory(px.width, px.height);
    // A context without ImageData (a stand-in canvas in a test page) leaves the atlas blank rather than throwing.
    const g = canvas.getContext("2d") as Partial<BakeContext> | null;
    const img = typeof g?.createImageData === "function" ? g.createImageData(px.width, px.height) : undefined;
    if (img?.data !== undefined && typeof g?.putImageData === "function") {
      img.data.set(px.data);
      g.putImageData(img, 0, 0);
    }
    const a: Atlas = { canvas, k, cell: GRID_SIZE * k, w: gridWidth(build) * k };
    this.cache.set(key, a);
    return a;
  }

  /** Drops every atlas (a new game). */
  clear(): void {
    this.cache.clear();
  }
}

/** The app's atlases; app.ts clears them on a new game. */
export const FIGURES = new FigureAtlases();

/** Where a cell sits in the atlas, device px. */
export function cellOf(a: Atlas, row: Facing4 | "down", col: AtlasColumn | 0 | 1): { readonly sx: number; readonly sy: number } {
  const ci = typeof col === "number" ? col : ATLAS_COLUMNS.indexOf(col);
  return { sx: ci * a.w, sy: ATLAS_ROWS.indexOf(row) * a.cell };
}

/**
 * One figure (D11, P8B5): a 1:1 drawImage from the atlas under the identity transform with image
 * smoothing off and no shadow, its cell's center on the device pixel nearest (cx, cy) CSS px:
 * `dx = round(cx * bs) - (width / 2)k` (8k for big's 16-wide cell, 7k otherwise), `dy = round(cy * bs) - 7k`.
 * The context's state is restored after it.
 */
export function blitFigure(g: CanvasRenderingContext2D, a: Atlas, cell: { readonly sx: number; readonly sy: number }, cx: number, cy: number, bs: number): void {
  const dx = Math.round(cx * bs) - Math.floor(a.w / 2);
  const dy = Math.round(cy * bs) - Math.floor(a.cell / 2);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.shadowBlur = 0;
  g.shadowColor = NO_SHADOW.color;
  g.drawImage(a.canvas as CanvasImageSource, cell.sx, cell.sy, a.w, a.cell, dx, dy, a.w, a.cell);
  g.restore();
}
