// Engineer's tests for the pixel players' art at draw time (docs/specs/m2-8bit-players.md, P8B1 to
// P8B4, P8B26, P8B31 and P8B32, with the Home Kit and Builds of 2026-12-13: grid characters through
// a slot table, a palette resolved per team, three builds by position; and the bold pass: the mark
// letter 'm', big 16 wide; docs/specs/m2-8bit-players-art/kit-and-builds.md and bold-pass.md).
// test-writer's spec tests are separate.

import { describe, expect, it } from "vitest";
import { DOWN_GRID, DOWN_NOTCHES, NOTCHES, PLAYER_GRIDS, POSITION_BUILD, type PlayerGrid } from "../src/ui/playerGrids";
import { ATLAS_COLUMNS, ATLAS_ROWS, atlasPixels, BUILDS, buildOf, FigureAtlases, figurePx, figureScale, GRID_SIZE, GRID_SLOTS, gridWidth, MAX_SLOTS, resolvePalette, rgbaOf, SLOT_COLORS, spritePixels, type AtlasCanvas, type Palette } from "../src/ui/sprites";
import { COLOR, SWATCHES, TEAM_TRIM, teamInk } from "../src/ui/tokens";

const FACINGS = ["N", "E", "S"] as const;

/** Every grid of every build, and the shared down grid: name, its listed notches ([row, col]) and rows. */
type Notches = readonly (readonly [number, number])[];
const ALL_GRIDS: [string, Notches, PlayerGrid][] = [
  ...BUILDS.flatMap((b) => FACINGS.flatMap((f) => ATLAS_COLUMNS.map((p): [string, Notches, PlayerGrid] => [`${b} ${f} ${p}`, NOTCHES[b][f][p], PLAYER_GRIDS[b][f][p]]))),
  ["down (shared)", DOWN_NOTCHES, DOWN_GRID],
];

/** A team palette like the field's: cobalt (dark tier, white ring) with its trim, jersey-color marks and jersey-color pants. */
const INK = teamInk(2);
const PALETTE = resolvePalette(INK);
const key = (px: readonly number[]): string => px.join(",");

describe("P8B1: the grids are well formed, in every build", () => {
  it.each(ALL_GRIDS)("%s: 14 rows of 14 (16 for big), only characters of the slot table, no fill on the cell edge, no fill touching clear", (name, _notches, grid) => {
    expect(grid).toHaveLength(GRID_SIZE);
    expect(GRID_SIZE).toBe(14);
    const width = name.startsWith("big ") ? 16 : 14;
    if (!name.startsWith("down")) expect(gridWidth(name.split(" ")[0] as "big" | "mid" | "slim")).toBe(width);
    const slots = Object.keys(GRID_SLOTS);
    for (const row of grid) {
      expect(row).toHaveLength(width);
      for (const ch of row) expect(slots).toContain(ch);
    }
    // "Fill" here is every character that isn't clear or the ring: the jersey, helmet, pants and marks.
    const isFill = (ch: string | undefined): boolean => ch !== undefined && GRID_SLOTS[ch] !== "clear" && GRID_SLOTS[ch] !== "ring";
    const n = GRID_SIZE;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < width; c++) {
        const ch = (grid[r] as string)[c];
        if (!isFill(ch)) continue;
        expect(r === 0 || r === n - 1 || c === 0 || c === width - 1, `fill on the edge at r${r} c${c}`).toBe(false);
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) expect(GRID_SLOTS[(grid[r + dr] as string)[c + dc] as string], `fill at r${r} c${c} touches clear`).not.toBe("clear");
      }
  });

  it.each(ALL_GRIDS)("%s: every '.' with 'o' on three sides is a listed hand or arm notch (NOTCHES)", (name, notches, grid) => {
    const n = GRID_SIZE;
    const w = (grid[0] as string).length;
    const ring = (r: number, c: number): boolean => r >= 0 && r < n && c >= 0 && c < w && GRID_SLOTS[(grid[r] as string)[c] as string] === "ring";
    const found: string[] = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < w; c++) {
        if ((grid[r] as string)[c] !== ".") continue;
        const sides = [ring(r - 1, c), ring(r + 1, c), ring(r, c - 1), ring(r, c + 1)].filter(Boolean).length;
        if (sides >= 3) found.push(`r${r} c${c}`);
      }
    const listed = notches.map(([r, c]) => `r${r} c${c}`);
    for (const cell of found) expect(listed, `${name}: ${cell} is not a listed notch`).toContain(cell);
    // A listed notch is a clear pixel.
    for (const [r, c] of notches) expect((grid[r] as string)[c], `${name}: listed notch r${r} c${c}`).toBe(".");
  });

  it("every pose exists for N, E and S in every build, plus the shared DOWN_GRID", () => {
    for (const b of BUILDS) for (const f of FACINGS) for (const p of ATLAS_COLUMNS) expect(PLAYER_GRIDS[b][f][p]).toHaveLength(14);
    expect(DOWN_GRID).toHaveLength(14);
  });

  it("the slot table: at most 8 characters, '.' clear, 'f' fill, 'o' ring, 'h' helmet, 'p' pants, 'm' mark, and every slot has a color", () => {
    expect(Object.keys(GRID_SLOTS).length).toBeLessThanOrEqual(MAX_SLOTS);
    expect(GRID_SLOTS).toEqual({ ".": "clear", o: "ring", f: "fill", h: "helmet", p: "pants", m: "mark" });
    for (const slot of Object.values(GRID_SLOTS)) expect(SLOT_COLORS[slot]).toBeTypeOf("function");
  });
});

describe("the palette (Home Kit): resolved per team through the slot table", () => {
  it("'.' is transparent, 'f' the fill, 'o' the field ring, 'h' the trim, 'p' TeamInk.pants, 'm' TeamInk.mark", () => {
    expect(PALETTE).toEqual({ ".": null, f: INK.fill, o: INK.ring, h: INK.trim, p: INK.pants, m: INK.mark });
    // Cobalt: jersey-color marks and (PANTS_FOLLOW_MARK) jersey-color pants.
    expect(INK.mark).toBe(INK.fill);
  });

  it("with no trim, mark or pants: helmet and pants are the fill and marks the ring; with no ring, the ring pixels are the fill", () => {
    expect(resolvePalette({ fill: "#123456", ring: null })).toEqual({ ".": null, f: "#123456", o: "#123456", h: "#123456", p: "#123456", m: "#123456" });
    expect(resolvePalette({ fill: "#123456", ring: "#FFFFFF", trim: "#ABCDEF" })).toEqual({ ".": null, f: "#123456", o: "#FFFFFF", h: "#ABCDEF", p: "#ABCDEF", m: "#FFFFFF" });
  });

  it("TEAM_TRIM is bold-pass.md's eight values, and black's trim is its fill (rule 4)", () => {
    expect(TEAM_TRIM).toEqual(["#CBBFAC", "#C0C2C7", "#B8C4D6", "#8E9CAE", "#1D1E22", "#C0BACD", "#C6BEB0", "#C9BFAE"]);
    expect(TEAM_TRIM[4]).toBe(SWATCHES[4]);
  });

  it("a slot table over 8 characters, or a slot with no color, is refused", () => {
    const nine = Object.fromEntries("abcdefghi".split("").map((c) => [c, "fill"]));
    expect(() => resolvePalette(INK, nine)).toThrow(/at most 8/);
    expect(() => resolvePalette(INK, { ".": "clear", x: "sleeve" })).toThrow(/no color for slot "sleeve"/);
  });
});

describe("P8B2: spritePixels(grid, palette, k)", () => {
  it.each(ALL_GRIDS.flatMap(([n, , g]) => [1, 2, 3].map((k) => [`${n} at k ${k}`, g, k] as const)))("%s: width k by 14k of only the palette's colors, each source pixel a solid k by k block", (_n, grid, k) => {
    const px = spritePixels(grid, PALETTE, k);
    const cols = (grid[0] as string).length;
    expect(px.width).toBe(cols * k);
    expect(px.height).toBe(14 * k);
    expect(px.data.length).toBe(cols * k * 14 * k * 4);
    const allowed = new Set(Object.values(PALETTE).map((c) => (c === null || c === undefined ? "0,0,0,0" : key(rgbaOf(c)))));
    const seen = new Set<string>();
    for (let y = 0; y < px.height; y++)
      for (let x = 0; x < px.width; x++) {
        const i = (y * px.width + x) * 4;
        const v = key([...px.data.slice(i, i + 4)]);
        seen.add(v);
        const src = (grid[Math.floor(y / k)] as string)[Math.floor(x / k)] as string;
        const want = PALETTE[src] ?? null;
        expect(v).toBe(want === null ? "0,0,0,0" : key(rgbaOf(want)));
      }
    for (const v of seen) expect(allowed.has(v)).toBe(true);
  });

  it.each(BUILDS)("%s: every team's atlas carries exactly transparent, the fill, the ring and the trim (three colors when the trim is the fill); 'm' and 'p' add none", (b) => {
    const grids = [...FACINGS.flatMap((f) => ATLAS_COLUMNS.map((p) => PLAYER_GRIDS[b][f][p])), DOWN_GRID];
    for (const ch of ["h", "p", "m"]) expect(grids.some((g) => g.some((row) => row.includes(ch))), `${b} uses '${ch}'`).toBe(true);
    for (let slot = 0; slot < 8; slot++) {
      const t = teamInk(slot);
      // Every team as matchupInk gives it, and as the clash kit gives it (white ring, trim = fill).
      for (const ink of [t, { ...t, ring: COLOR.line, trim: t.fill, mark: COLOR.line, pants: t.fill }]) {
        const px = atlasPixels(resolvePalette(ink), 1, PLAYER_GRIDS[b]);
        const seen = new Set<string>();
        for (let i = 0; i < px.data.length; i += 4) seen.add(key([...px.data.slice(i, i + 4)]));
        const want = new Set(["0,0,0,0", key(rgbaOf(ink.fill)), key(rgbaOf(ink.ring)), key(rgbaOf(ink.trim))]);
        expect([...seen].sort(), `${b} slot ${slot}`).toEqual([...want].sort());
        expect(seen.size).toBeLessThanOrEqual(ink.trim === ink.fill ? 3 : 4);
      }
    }
  });

  it("a grid character missing from the palette is refused, not drawn", () => {
    expect(() => spritePixels(["x".repeat(14), ...Array.from({ length: 13 }, () => ".".repeat(14))], PALETTE, 1)).toThrow(/not in the slot table/);
  });
});

describe("P8B3: the atlas's W row is E mirrored, and head left is head right mirrored, in every build", () => {
  const k = 2;
  const cell = 14 * k;
  it.each(BUILDS)("%s: 7 cells of the build's width by 5 rows, pixel for pixel; the shared down grid centered in the cell", (b) => {
    const cw = gridWidth(b) * k;
    const px = atlasPixels(PALETTE, k, PLAYER_GRIDS[b]);
    const at = (x: number, y: number): string => key([...px.data.slice((y * px.width + x) * 4, (y * px.width + x) * 4 + 4)]);
    expect(px.width).toBe(ATLAS_COLUMNS.length * cw);
    expect(px.height).toBe(ATLAS_ROWS.length * cell);
    const rowY = (r: (typeof ATLAS_ROWS)[number]): number => ATLAS_ROWS.indexOf(r) * cell;
    for (let ci = 0; ci < ATLAS_COLUMNS.length; ci++)
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cw; x++) expect(at(ci * cw + x, rowY("W") + y)).toBe(at(ci * cw + cw - 1 - x, rowY("E") + y));
    for (let y = 0; y < cell; y++) for (let x = 0; x < cw; x++) expect(at(cw + x, rowY("down") + y)).toBe(at(cw - 1 - x, rowY("down") + y));
    // And the E row is the build's own E grids, so the mirror is of the right art.
    const e = spritePixels(PLAYER_GRIDS[b].E.runA, PALETTE, k);
    for (let y = 0; y < cell; y++) for (let x = 0; x < cw; x++) expect(at(ATLAS_COLUMNS.indexOf("runA") * cw + x, rowY("E") + y)).toBe(key([...e.data.slice((y * cw + x) * 4, (y * cw + x) * 4 + 4)]));
    // The down grid (14 wide) sits centered in a wider cell: clear columns either side.
    const d = spritePixels(DOWN_GRID, PALETTE, k);
    const inset = (cw - d.width) / 2;
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cw; x++) {
        const inside = x >= inset && x < inset + d.width;
        expect(at(x, rowY("down") + y)).toBe(inside ? key([...d.data.slice((y * d.width + x - inset) * 4, (y * d.width + x - inset) * 4 + 4)]) : "0,0,0,0");
      }
  });
});

describe("P8B4: figureScale(markPx, bs), the largest whole k with 14k <= (markPx + 2) * bs, never under 1", () => {
  // D4's table: markPx, bs, k, figurePx.
  const TABLE: [number, number, number, number][] = [
    [14, 3, 3, 14],
    [14, 2, 2, 14],
    [14, 2.625, 3, 16],
    [18, 1, 1, 14],
    [23, 1, 1, 14],
    [18, 1.5, 2, 18.7],
    [18, 2, 2, 14],
    [23, 2, 3, 21],
  ];
  it.each(TABLE)("markPx %d at bs %d: k %d, figurePx %d", (markPx, bs, k, px) => {
    expect(figureScale(markPx, bs)).toBe(k);
    expect(figurePx(k, bs)).toBeCloseTo(px, 1);
  });
  it("1 whenever 14 > (markPx + 2) * bs, and never fractional", () => {
    for (const [m, bs] of [[14, 0.5], [10, 0.8], [14, 0.85], [1, 1]] as const) {
      expect(14 > (m + 2) * bs).toBe(true);
      expect(figureScale(m, bs)).toBe(1);
    }
    for (let m = 14; m <= 40; m += 0.5) for (const bs of [1, 1.25, 1.5, 2, 2.625, 3, 3.5]) {
      const k = figureScale(m, bs);
      expect(Number.isInteger(k)).toBe(true);
      expect(14 * k).toBeLessThanOrEqual((m + 2) * bs + 1e-9);
      if (k > 1) expect(14 * (k + 1)).toBeGreaterThan((m + 2) * bs);
    }
  });
});

/** A canvas factory that records every canvas it makes and what is put on it. */
function recordingFactory(): { make: (w: number, h: number) => AtlasCanvas; made: { w: number; h: number; puts: number }[] } {
  const made: { w: number; h: number; puts: number }[] = [];
  return {
    made,
    make: (w, h) => {
      const rec = { w, h, puts: 0 };
      made.push(rec);
      return { width: w, height: h, getContext: () => ({ createImageData: (iw: number, ih: number) => ({ data: new Uint8ClampedArray(iw * ih * 4) }), putImageData: () => void rec.puts++ }) };
    },
  };
}

describe("P8B32: the helmet is the same in every build, at the same place relative to the cell's center (one column right in big's 16-wide grid)", () => {
  /** Mid's helmet window: the crown outline row to the last 'h' row; the outline column left of the 'h' to the one right of it, plus the jut column in E. */
  function windowOf(mid: PlayerGrid, f: (typeof FACINGS)[number]): { r0: number; r1: number; c0: number; c1: number } {
    const hs: [number, number][] = [];
    mid.forEach((row, r) => [...row].forEach((ch, c) => ch === "h" && hs.push([r, c])));
    expect(hs.length).toBeGreaterThan(0);
    return { r0: Math.min(...hs.map((p) => p[0])) - 1, r1: Math.max(...hs.map((p) => p[0])), c0: Math.max(0, Math.min(...hs.map((p) => p[1])) - 1), c1: Math.min(13, Math.max(...hs.map((p) => p[1])) + (f === "E" ? 2 : 1)) };
  }
  /** The column offset of a build's grid against mid's, center to center: (width - 14) / 2 (1 for big). */
  const shift = (b: "big" | "mid" | "slim"): number => (gridWidth(b) - 14) / 2;
  const hPixels = (g: PlayerGrid, dc = 0): string[] => g.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === "h" ? [`r${r} c${c - dc}`] : [])));
  it.each(["big", "slim"] as const)("%s: every facing and pose has exactly mid's 'h' pixels and every pixel of mid's helmet window, at the same offset from the cell's center", (b) => {
    const dc = shift(b);
    expect(dc).toBe(b === "big" ? 1 : 0);
    for (const f of FACINGS)
      for (const p of ATLAS_COLUMNS) {
        const g = PLAYER_GRIDS[b][f][p];
        const mid = PLAYER_GRIDS.mid[f][p];
        expect(hPixels(g, dc), `${b} ${f} ${p}`).toEqual(hPixels(mid));
        const w = windowOf(mid, f);
        for (let r = w.r0; r <= w.r1; r++) for (let c = w.c0; c <= w.c1; c++) expect((g[r] as string)[c + dc], `${b} ${f} ${p} r${r} c${c + dc}`).toBe((mid[r] as string)[c]);
      }
  });
  it.each(BUILDS)("%s: the E jut is where mid's is (shifted with the cell's center): c12 rows 3 and 4 (runA, pass, runB, throw), c13 rows 4 and 5 (set), c13 rows 3 and 4 (engaged)", (b) => {
    const jut: Readonly<Record<(typeof ATLAS_COLUMNS)[number], readonly [number, number, number]>> = { runA: [12, 3, 4], pass: [12, 3, 4], runB: [12, 3, 4], throw: [12, 3, 4], set: [13, 4, 5], engaged1: [13, 3, 4], engaged2: [13, 3, 4] };
    for (const p of ATLAS_COLUMNS) {
      const g = PLAYER_GRIDS[b].E[p];
      const [c0, ra, rb] = jut[p];
      const c = c0 + shift(b);
      expect((g[ra] as string)[c], `${b} E ${p} r${ra} c${c}`).toBe("o");
      expect((g[rb] as string)[c], `${b} E ${p} r${rb} c${c}`).toBe("o");
    }
  });
});

describe("P8B31: buildOf(position), from TLMark.position only", () => {
  it("OL and DL big; WR, CB and S slim; QB, RB, TE, LB, K and P mid", () => {
    for (const p of ["OL", "DL"]) expect(buildOf(p)).toBe("big");
    for (const p of ["WR", "CB", "S"]) expect(buildOf(p)).toBe("slim");
    for (const p of ["QB", "RB", "TE", "LB", "K", "P"]) expect(buildOf(p)).toBe("mid");
  });
  it("an unknown string and a missing position are mid", () => {
    for (const p of [undefined, "", "LS", "FB", "FS", "SS", "ol", "huddle", "constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"]) expect(buildOf(p)).toBe("mid");
  });
  it("POSITION_BUILD names only big and slim (mid is the default)", () => {
    expect(POSITION_BUILD).toEqual({ OL: "big", DL: "big", WR: "slim", CB: "slim", S: "slim" });
  });
});

describe("P8B26 (cache part): one atlas per palette, build and k, baked once", () => {
  it("the same palette and k reuses its atlas; a new k or palette bakes one more; clear drops them", () => {
    const f = recordingFactory();
    const cache = new FigureAtlases(f.make);
    const a = cache.atlas(PALETTE, 3);
    expect(cache.atlas(PALETTE, 3)).toBe(a);
    expect(cache.atlas(resolvePalette({ ...INK }), 3)).toBe(a);
    expect(f.made).toHaveLength(1);
    expect(f.made[0]).toEqual({ w: 7 * 42, h: 5 * 42, puts: 1 });
    // Big's cells are 16k wide.
    cache.atlas(PALETTE, 3, "big");
    expect(f.made[1]).toEqual({ w: 7 * 48, h: 5 * 42, puts: 1 });
    cache.clear();
    cache.atlas(PALETTE, 3);
    cache.atlas(PALETTE, 2);
    cache.atlas(resolvePalette({ fill: SWATCHES[0] as string, ring: COLOR.outlineDark }), 3);
    expect(f.made).toHaveLength(5);
    expect(cache.size).toBe(3);
    cache.clear();
    expect(cache.size).toBe(0);
    cache.atlas(PALETTE, 3);
    expect(f.made).toHaveLength(6);
  });

  it("the build is in the key: each build of one palette is its own atlas, baked from its own grids", () => {
    const f = recordingFactory();
    const cache = new FigureAtlases(f.make);
    const atlases = BUILDS.map((b) => cache.atlas(PALETTE, 3, b));
    expect(new Set(atlases).size).toBe(3);
    expect(f.made).toHaveLength(3);
    for (const b of BUILDS) expect(cache.atlas(PALETTE, 3, b)).toBe(atlases[BUILDS.indexOf(b)]);
    expect(cache.atlas(PALETTE, 3)).toBe(atlases[BUILDS.indexOf("mid")]);
    expect(f.made).toHaveLength(3);
  });

  it("baking both teams' atlases for all three builds at k = 3 takes under 15 ms median (the bake itself, pixels to canvas)", () => {
    const pals: Palette[] = [PALETTE, resolvePalette({ fill: SWATCHES[0] as string, ring: COLOR.outlineDark, trim: TEAM_TRIM[0] as string })];
    const times: number[] = [];
    for (let i = 0; i < 25; i++) {
      const cache = new FigureAtlases(recordingFactory().make);
      const t0 = performance.now();
      for (const p of pals) for (const b of BUILDS) cache.atlas(p, 3, b);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    console.log(`P8B26 bake, 2 inks x 3 builds at k 3 (Node): median ${(times[Math.floor(times.length / 2)] as number).toFixed(2)} ms`);
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(15);
  });
});
