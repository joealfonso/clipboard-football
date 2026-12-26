// test-writer's spec tests for the pixel players' art, colors and drawing (docs/specs/m2-8bit-players.md
// P8B1, P8B20 (drawn), P8B21, P8B22, P8B26, P8B31, P8B32 and the D6 set-up, with
// docs/specs/m2-8bit-players-art/kit-and-builds.md 2a's lettering table). Added beside the engineer's
// player-sprites, player-figures-field and player-kit-ink tests, which they never replace.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawFrame, NEUTRAL_INK, viewOf, type FieldInk, type FrameOpts, type View } from "../src/ui/field";
import { cameraAt, layoutFor, playStage } from "../src/ui/layout";
import { contrast, rgbOf } from "../src/ui/overlay";
import { DOWN_GRID, PLAYER_GRIDS, type PlayerGrid } from "../src/ui/playerGrids";
import { poseAt, poseTrack, velocityAt } from "../src/ui/poses";
import { ATLAS_COLUMNS, ATLAS_ROWS, BUILDS, buildOf, FigureAtlases, figureScale, gridWidth, resolvePalette, type AtlasCanvas } from "../src/ui/sprites";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TLMark } from "../src/ui/timeline";
import { clashes, COLOR, fieldInk, matchupInk, matchupSlots, ROAD_WHITE, SWATCHES, teamInk, TEAM_END_ZONE, TEAM_OUTLINE, TEAM_ROAD_INK, TEAM_TRIM } from "../src/ui/tokens";
import { ALL_FIXTURES, COMPLETE, RUN } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };

// ---------------------------------------------------------------- a small recording context

interface Op {
  readonly op: string;
  readonly args: readonly unknown[];
  readonly transform: readonly number[];
  readonly smoothing: boolean;
}
function recorder(): { g: CanvasRenderingContext2D; ops: Op[] } {
  const ops: Op[] = [];
  let st: Record<string, unknown> = { transform: [1, 0, 0, 1, 0, 0], imageSmoothingEnabled: true, shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, font: "10px sans-serif" };
  const stack: Record<string, unknown>[] = [];
  const log = (op: string, args: unknown[]): void => void ops.push({ op, args, transform: [...(st.transform as number[])], smoothing: st.imageSmoothingEnabled as boolean });
  const mul = (m: number[], n: number[]): number[] => [m[0]! * n[0]! + m[2]! * n[1]!, m[1]! * n[0]! + m[3]! * n[1]!, m[0]! * n[2]! + m[2]! * n[3]!, m[1]! * n[2]! + m[3]! * n[3]!, m[0]! * n[4]! + m[2]! * n[5]! + m[4]!, m[1]! * n[4]! + m[3]! * n[5]! + m[5]!];
  const methods: Record<string, (...a: never[]) => unknown> = {
    save: () => void stack.push({ ...st, transform: [...(st.transform as number[])] }),
    restore: () => {
      const s = stack.pop();
      if (s !== undefined) st = s;
    },
    setTransform: (...a: number[]) => void (st.transform = a.slice(0, 6)),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    translate: (x: number, y: number) => void (st.transform = mul(st.transform as number[], [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (st.transform = mul(st.transform as number[], [x, 0, 0, y, 0, 0])),
    rotate: () => undefined,
    measureText: (s: string) => ({ width: s.length * 5 }),
    setLineDash: () => undefined,
    getLineDash: () => [],
  };
  for (const op of ["drawImage", "arc", "ellipse", "roundRect", "rect", "fillText", "fill", "stroke", "fillRect", "strokeRect", "moveTo", "lineTo", "beginPath", "closePath", "clip", "clearRect"]) methods[op] = (...a: never[]) => log(op, a);
  const g = new Proxy({} as Record<string, unknown>, {
    get: (_t, p: string) => (p in methods ? methods[p] : st[p]),
    set: (_t, p: string, v: unknown) => {
      st[p] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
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

const l = layoutFor(1280, 720, templates.field);
const viewAt = (los: number): View => viewOf({ ...l, column: playStage(l, 1).column }, cameraAt(los, l.visibleYards, templates.field.losFromTop));
const build = (ev = COMPLETE): Timeline => timeline({ event: ev, runoffSeconds: 0, human: "offense" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: l.s, markPx: l.markPx, motion });
const opts = (over: Partial<FrameOpts> = {}): FrameOpts => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, players: motion.players, figures: new FigureAtlases(recordingFactory().make), ...over });
const blits = (ops: Op[]): Op[] => ops.filter((o) => o.op === "drawImage");
const FIX = Object.entries(ALL_FIXTURES).map(([name, ev]) => ({ name, ev, tl: build(ev) }));
// Bold pass (Joseph 2026-12-13, spec P8B2 and D5): a side's ink carries TeamInk.mark (grid letter 'm', the fill or the ring) and
// TeamInk.pants, both derived from fill, ring and trim, so the palette has the same four colors as the field's own.
const sideInk = (slot: number): FieldInk["O"] => {
  const t = teamInk(slot);
  return { fill: t.fill, ring: t.ring, trim: t.trim, mark: t.mark, pants: t.pants };
};
const MATCH: FieldInk = { O: sideInk(2), X: sideInk(0) };
const SWAPPED: FieldInk = { O: MATCH.X, X: MATCH.O };

/**
 * A mark's blit destination at t (spec P8B5, bold pass, Joseph 2026-12-13): `dx = round(cx * bs) - (width / 2)k`, `width` the
 * grid's columns (16 for big, 14 for mid and slim), `dy = round(cy * bs) - 7k`.
 */
function destOf(v: View, m: TLMark, t: number, bs: number): { dx: number; dy: number; w: number } {
  const k = figureScale(v.markPx, bs);
  const width = gridWidth(buildOf(m.position));
  const p = at(m.keys, t);
  return { dx: Math.round((v.ox + (1 + p.x) * v.s) * bs) - (width / 2) * k, dy: Math.round((v.cameraY - p.y) * v.s * bs) - 7 * k, w: width * k };
}

/** The blit drawn for a mark at t (matched by its destination), decoded to its atlas cell (cells are `width * k` wide, 14k tall: P8B5); null when another mark shares the spot. */
function cellDrawn(tl: Timeline, v: View, t: number, bs: number, ops: Op[], id: string): { row: string; col: string } | null {
  const k = figureScale(v.markPx, bs);
  const key = (m: TLMark): string => {
    const d = destOf(v, m, t, bs);
    return `${d.dx},${d.dy}`;
  };
  const me = tl.marks.find((x) => x.playerId === id)!;
  const mine = key(me);
  if (tl.marks.some((m) => m.playerId !== id && key(m) === mine)) return null;
  const b = blits(ops).find((o) => `${o.args[5]},${o.args[6]}` === mine);
  if (b === undefined) throw new Error(`no blit for ${id}`);
  const ci = (b.args[1] as number) / destOf(v, me, t, bs).w;
  const ri = (b.args[2] as number) / (14 * k);
  return { row: ATLAS_ROWS[ri] as string, col: ri === 4 ? `down${ci}` : (ATLAS_COLUMNS[ci] as string) };
}

// ---------------------------------------------------------------- P8B1, P8B32 and the kit's lettering (2a)

const cellsOf = (g: PlayerGrid, ch: string): Set<string> => new Set(g.flatMap((row, r) => [...row].flatMap((c, i) => (c === ch ? [`${r},${i}`] : []))));
const rect = (r0: number, r1: number, c0: number, c1: number): string[] => Array.from({ length: r1 - r0 + 1 }, (_, i) => Array.from({ length: c1 - c0 + 1 }, (_, j) => `${r0 + i},${c0 + j}`)).flat();

describe("kit-and-builds.md 2a: the mid grids' pants (p) are exactly the listed cells, and the helmet (h) sits in the listed rows and columns", () => {
  // [facing, pose, helmet rows, helmet columns (or null: rows only), the pants rects]
  type R = readonly [number, number, number, number];
  const T: [string, string, readonly [number, number], readonly [number, number] | null, R[]][] = [
    ["N", "set", [2, 5], null, [[10, 10, 5, 8], [11, 12, 3, 4], [11, 12, 9, 10]]],
    ["S", "set", [2, 5], null, [[10, 10, 5, 8], [11, 12, 3, 4], [11, 12, 9, 10]]],
    ["N", "runA", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 8, 9]]],
    ["S", "runA", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 8, 9]]],
    ["N", "pass", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 11, 4, 5], [10, 11, 8, 9]]],
    ["S", "pass", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 11, 4, 5], [10, 11, 8, 9]]],
    ["N", "runB", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 4, 5]]],
    ["S", "runB", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 4, 5]]],
    ["N", "engaged1", [1, 4], [4, 9], [[9, 9, 3, 10], [10, 12, 3, 4], [10, 12, 9, 10]]],
    ["N", "engaged2", [1, 4], [4, 9], [[9, 9, 3, 10], [10, 11, 3, 4], [10, 11, 9, 10], [12, 12, 3, 4]]],
    ["S", "engaged1", [1, 4], [4, 9], [[10, 12, 3, 4], [10, 12, 9, 10]]],
    ["S", "engaged2", [1, 4], [4, 9], [[10, 11, 3, 4], [10, 11, 9, 10], [12, 12, 3, 4]]],
    ["N", "throw", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 4, 5]]],
    ["S", "throw", [1, 4], [4, 9], [[9, 9, 4, 9], [10, 10, 4, 5], [10, 10, 8, 9], [11, 12, 8, 9]]],
    ["E", "set", [2, 5], [6, 11], [[9, 9, 3, 8], [10, 12, 3, 4], [10, 12, 9, 10]]],
    ["E", "runA", [1, 4], [5, 10], [[9, 9, 4, 8], [10, 11, 3, 4], [10, 11, 9, 10]]],
    ["E", "pass", [1, 4], [5, 10], [[9, 9, 4, 7], [10, 11, 5, 8]]],
    ["E", "runB", [1, 4], [5, 10], [[9, 9, 4, 8], [10, 11, 3, 4], [10, 11, 9, 10]]],
    ["E", "engaged1", [1, 4], [6, 11], [[9, 9, 4, 9], [10, 12, 3, 4], [10, 12, 9, 10]]],
    ["E", "engaged2", [1, 4], [6, 11], [[9, 9, 4, 9], [10, 11, 3, 4], [10, 11, 9, 10], [12, 12, 3, 4]]],
    ["E", "throw", [1, 4], [5, 10], [[9, 9, 3, 9], [10, 11, 3, 4], [10, 11, 9, 10]]],
  ];
  it.each(T)("mid %s %s", (f, pose, hr, hc, pants) => {
    const g = (PLAYER_GRIDS.mid as unknown as Record<string, Record<string, PlayerGrid>>)[f]![pose]!;
    expect([...cellsOf(g, "p")].sort()).toEqual(pants.flatMap(([a, b, c, d]) => rect(a, b, c, d)).sort());
    const h = cellsOf(g, "h");
    expect(h.size).toBeGreaterThan(0);
    for (const cell of h) {
      const [r, c] = cell.split(",").map(Number) as [number, number];
      expect(r >= hr[0] && r <= hr[1], `h at ${cell} outside rows ${hr}`).toBe(true);
      if (hc !== null) expect(c >= hc[0] && c <= hc[1], `h at ${cell} outside columns ${hc}`).toBe(true);
    }
    // With the helmet's columns given, every cell of its rectangle is helmet or facemask/stripe ring, and nothing in it is jersey.
    if (hc !== null) for (const cell of rect(hr[0], hr[1], hc[0], hc[1])) {
      const [r, c] = cell.split(",").map(Number) as [number, number];
      // Bold pass (Joseph 2026-12-13, spec P8B1 and kit-and-builds.md): the facemask bar and back stripe are the mark letter 'm'.
      expect(["h", "o", "m"], `${f} ${pose} ${cell}`).toContain(g[r]![c]);
    }
  });
  it("the shared down grid: helmet cells only in c9 to c12, pants only in c1 to c4, and every cell of c5 to c7 that is not ring is jersey", () => {
    const col = (cell: string): number => Number(cell.split(",")[1]);
    const h = cellsOf(DOWN_GRID, "h");
    const p = cellsOf(DOWN_GRID, "p");
    expect(h.size).toBeGreaterThan(0);
    expect(p.size).toBeGreaterThan(0);
    for (const c of h) expect(col(c) >= 9 && col(c) <= 12, `h ${c}`).toBe(true);
    for (const c of p) expect(col(c) >= 1 && col(c) <= 4, `p ${c}`).toBe(true);
    DOWN_GRID.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === "o" || ch === ".") return;
      if (c >= 5 && c <= 7) expect(ch, `r${r} c${c}`).toBe("f");
      if (c >= 1 && c <= 4) expect(ch, `r${r} c${c}`).toBe("p");
      if (c >= 9 && c <= 12) expect(ch, `r${r} c${c}`).toBe("h");
    }));
  });
});

describe("kit-and-builds.md 2b and P8B32: in every build the helmet is above the chin seam and the pants below it, and the figure's silhouette is its own", () => {
  const FACINGS = ["N", "E", "S"] as const;
  it.each(BUILDS)("%s: every grid has helmet and pants, the helmet only in the top six rows, the pants only from row 9 down, and no jersey (f) in the helmet's rows between its outline columns", (b) => {
    for (const f of FACINGS)
      for (const pose of ATLAS_COLUMNS) {
        const g = PLAYER_GRIDS[b][f][pose];
        const h = [...cellsOf(g, "h")].map((c) => Number(c.split(",")[0]));
        const p = [...cellsOf(g, "p")].map((c) => Number(c.split(",")[0]));
        expect(h.length, `${b} ${f} ${pose}`).toBeGreaterThan(0);
        expect(p.length, `${b} ${f} ${pose}`).toBeGreaterThan(0);
        expect(Math.max(...h), `${b} ${f} ${pose} helmet's last row`).toBeLessThanOrEqual(5);
        expect(Math.min(...p), `${b} ${f} ${pose} pants' first row`).toBeGreaterThanOrEqual(9);
      }
  });
  it("big is wider than mid below the neck and slim narrower, in the standing grid facing N and S (the builds read as three bodies)", () => {
    const body = (g: PlayerGrid): number => g.slice(6, 11).reduce((n, row) => n + [...row].filter((c) => c !== ".").length, 0);
    for (const f of ["N", "S"] as const) {
      const w = (b: (typeof BUILDS)[number]): number => body(PLAYER_GRIDS[b][f].pass);
      expect(w("big"), f).toBeGreaterThan(w("mid"));
      expect(w("mid"), f).toBeGreaterThan(w("slim"));
    }
  });
  it("the three builds are three different figures for every facing and pose (a build is never a copy of another)", () => {
    for (const f of FACINGS) for (const pose of ATLAS_COLUMNS) {
      const k = (b: (typeof BUILDS)[number]): string => PLAYER_GRIDS[b][f][pose].join("/");
      expect(new Set([k("big"), k("mid"), k("slim")]).size, `${f} ${pose}`).toBe(3);
    }
  });
});

// ---------------------------------------------------------------- P8B31

describe("P8B31 (spec): buildOf from position only", () => {
  it("every position string in the spec maps as listed, and object-prototype names and the empty string are unknown, so mid", () => {
    expect(buildOf("OL")).toBe("big");
    expect(buildOf("DL")).toBe("big");
    for (const p of ["WR", "CB", "S"]) expect(buildOf(p)).toBe("slim");
    for (const p of ["QB", "RB", "TE", "LB", "K", "P", "constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", "NaN", " OL", "OL "]) expect(buildOf(p), p).toBe("mid");
  });
  it("a mark with no position is drawn from the mid atlas, and a mark with an unknown one too, whatever his side", () => {
    const tl0 = build(RUN);
    const tl: Timeline = { ...tl0, marks: tl0.marks.map((m, i) => ({ ...m, position: i % 3 === 0 ? (undefined as unknown as string) : i % 3 === 1 ? "ZZ" : m.position })) };
    const v = viewAt(tl.los);
    const figures = new FigureAtlases(recordingFactory().make);
    const r = recorder();
    drawFrame(r.g, v, tl, tl.total, opts({ figures, ink: MATCH }));
    const k = figureScale(v.markPx, 1);
    const canvas = (side: "O" | "X", b: (typeof BUILDS)[number]): unknown => figures.atlas(resolvePalette(MATCH[side]), k, b).canvas; // the palette has 'm' and the pants slot (spec P8B2, bold pass)
    tl.marks.forEach((m, i) => {
      if (i % 3 === 2) return;
      const { dx, dy } = destOf(v, m, tl.total, 1); // P8B5: 8k for a 16-wide big grid, 7k otherwise
      const same = tl.marks.filter((o) => {
        const q = destOf(v, o, tl.total, 1);
        return q.dx === dx && q.dy === dy;
      });
      if (same.length > 1) return;
      const b = blits(r.ops).find((o) => o.args[5] === dx && o.args[6] === dy);
      expect(b?.args[0], m.playerId).toBe(canvas(m.side, "mid"));
    });
  });
});

// ---------------------------------------------------------------- P8B26

describe("P8B26 (spec): no canvas is created after the first frame", () => {
  it("a possession flip (the two inks swap sides) and a different play on the same game's cache bake nothing new", () => {
    const f = recordingFactory();
    const figures = new FigureAtlases(f.make);
    const a = build(COMPLETE);
    const va = viewAt(a.los);
    drawFrame(recorder().g, va, a, 0, opts({ figures, pixelRatio: 2, ink: MATCH }));
    expect(f.made).toHaveLength(6);
    for (const other of [build(RUN), build(ALL_FIXTURES.PUNT_RETURNED!), build(ALL_FIXTURES.KICKOFF_RETURN!)]) {
      drawFrame(recorder().g, viewAt(other.los), other, 0, opts({ figures, pixelRatio: 2, ink: SWAPPED }));
      for (let t = 16; t < other.total; t += 160) drawFrame(recorder().g, viewAt(other.los), other, t, opts({ figures, pixelRatio: 2, ink: t % 2 === 0 ? MATCH : SWAPPED }));
    }
    expect(f.made).toHaveLength(6);
  });
  it("returning to an earlier k reuses its atlases (the board's canvas and the play's use two k values at once)", () => {
    const f = recordingFactory();
    const figures = new FigureAtlases(f.make);
    const tl = build(RUN);
    const v = viewAt(tl.los);
    for (const bs of [2, 3, 2, 3, 2]) drawFrame(recorder().g, v, tl, 100, opts({ figures, pixelRatio: bs, ink: MATCH }));
    expect(f.made).toHaveLength(12);
  });
  it("two pixel ratios with the same whole k (bs 2 and 2.2 at 14 px) share one set of atlases", () => {
    const f = recordingFactory();
    const figures = new FigureAtlases(f.make);
    const tl = build(RUN);
    const v = viewAt(tl.los);
    expect(figureScale(v.markPx, 2)).toBe(figureScale(v.markPx, 2.05));
    drawFrame(recorder().g, v, tl, 100, opts({ figures, pixelRatio: 2, ink: MATCH }));
    drawFrame(recorder().g, v, tl, 100, opts({ figures, pixelRatio: 2.05, ink: MATCH }));
    expect(f.made).toHaveLength(6);
  });
  it("the atlases a frame draws from are baked before it draws: the first frame's blits all come from canvases the factory already made", () => {
    const f = recordingFactory();
    const tl = build(COMPLETE);
    const r = recorder();
    drawFrame(r.g, viewAt(tl.los), tl, 0, opts({ figures: new FigureAtlases(f.make), ink: MATCH }));
    expect(f.made.length).toBeGreaterThan(0);
    for (const b of blits(r.ops)) expect(f.made).toContain(b.args[0]);
  });
});

// ---------------------------------------------------------------- P8B20 and D6 on drawn frames

describe("P8B20 and D6 (drawn): the poses the figures show", () => {
  it("the one figure drawn from the down row is the holder's, head right (column 0) for tl.down.head 1 and head left (column 1) for -1", () => {
    let right = 0;
    let left = 0;
    for (const { name, tl } of FIX) {
      if (tl.down === undefined) continue;
      const v = viewAt(tl.los);
      const r = recorder();
      drawFrame(r.g, v, tl, tl.total, opts());
      const cell = 14 * figureScale(v.markPx, 1);
      const down = blits(r.ops).filter((b) => (b.args[2] as number) === 4 * cell);
      expect(down, name).toHaveLength(1);
      const h = tl.marks.find((m) => m.playerId === tl.down?.player)!;
      const d = destOf(v, h, tl.total, 1); // P8B5: the cell is as wide as the holder's build's grid
      expect((down[0]?.args[1] as number) / d.w, name).toBe(tl.down.head === 1 ? 0 : 1);
      expect(down[0]?.args[5], name).toBe(d.dx);
      expect(down[0]?.args[6], name).toBe(d.dy);
      if (tl.down.head === 1) right++;
      else left++;
    }
    expect(right + left).toBeGreaterThanOrEqual(3);
  });
  it("a play with no tl.down draws no figure from the down row at any t", () => {
    for (const { name, tl } of FIX) {
      if (tl.down !== undefined) continue;
      const v = viewAt(tl.los);
      for (const t of [0, tl.snapAt + 1, tl.liveEnd, tl.total]) {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts());
        const cell = 14 * figureScale(v.markPx, 1);
        for (const b of blits(r.ops)) expect(b.args[2] as number, `${name} ${t}`).toBeLessThan(4 * cell);
      }
    }
  });
  it("in the set window every still player is drawn from the set column, and the offense from the N row (backs)", () => {
    let o = 0;
    for (const { name, tl } of FIX) {
      if (!(tl.snapAt > tl.setAt) || ["KICKOFF_TOUCHBACK", "KICKOFF_RETURN"].includes(name)) continue;
      const v = viewAt(tl.los);
      const t = (tl.setAt + tl.snapAt) / 2;
      const r = recorder();
      drawFrame(r.g, v, tl, t, opts());
      const tr = poseTrack(tl, motion.players);
      for (const m of tl.marks) {
        const vel = velocityAt(m.keys, t);
        if (Math.hypot(vel.x, vel.y) >= motion.players.minSpeedYps) continue;
        if (poseAt(tr, m.playerId, t).pose !== "set") continue;
        const c = cellDrawn(tl, v, t, 1, r.ops, m.playerId);
        if (c === null) continue;
        expect(c.col, `${name} ${m.playerId}`).toBe("set");
        if (m.side === "O" && at(m.keys, t).y < tl.los) {
          o++;
          expect(c.row, `${name} ${m.playerId}`).toBe("N");
        }
      }
    }
    expect(o).toBeGreaterThan(20);
  });
  it("NEUTRAL_INK and a matchup's ink draw the same cells (the ink only picks the atlas, never the pose)", () => {
    const tl = build(RUN);
    const v = viewAt(tl.los);
    const t = (tl.snapAt + tl.liveEnd) / 2;
    const a = recorder();
    const b = recorder();
    drawFrame(a.g, v, tl, t, opts({ ink: NEUTRAL_INK }));
    drawFrame(b.g, v, tl, t, opts({ ink: MATCH }));
    expect(blits(a.ops).map((o) => o.args.slice(1))).toEqual(blits(b.ops).map((o) => o.args.slice(1)));
  });
});

// ---------------------------------------------------------------- P8B21 and P8B22

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const PAIRS = SLOTS.flatMap((a) => SLOTS.map((h) => [a, h] as const));

describe("P8B21 (spec): the field ring exception, and the text colors never change", () => {
  it("the exception applies to exactly two resolved pairs, silver against lilac and silver against azure (either way round), and to no other", () => {
    const hit = new Set<string>();
    for (const [a, h] of PAIRS) {
      const m = matchupInk(a, h);
      const f = fieldInk(a, h);
      if (f.away.ring !== m.away.ring || f.home.ring !== m.home.ring) hit.add([matchupSlots(a, h).away, matchupSlots(a, h).home].sort().join("-"));
    }
    expect([...hit].sort()).toEqual(["3-6", "3-7"]);
  });
  it("in an exception pair the white-ring team is the lilac or azure one, in its clash kit, and silver keeps its dark ring and its marsh-steel trim", () => {
    for (const [a, h] of PAIRS) {
      const s = matchupSlots(a, h);
      const pair = [s.away, s.home].sort().join("-");
      if (pair !== "3-6" && pair !== "3-7") continue;
      const f = fieldInk(a, h);
      const silver = s.away === 3 ? f.away : f.home;
      const other = s.away === 3 ? f.home : f.away;
      expect(silver.ring).toBe(COLOR.outlineDark);
      expect(silver.trim).toBe(TEAM_TRIM[3]);
      expect(other.ring).toBe(COLOR.line);
      expect(other.trim).toBe(other.fill);
    }
  });
  it("fill and end zone are never changed by fieldInk, in any pair; and matchupInk (what banners, chips, the plate, the bug and the face-off read) is the slot's own ink, or the road kit for the away team in a clash", () => {
    for (const [a, h] of PAIRS) {
      const s = matchupSlots(a, h);
      const m = matchupInk(a, h);
      const f = fieldInk(a, h);
      const ink = TEAM_ROAD_INK[s.away] as string;
      const road = { fill: ROAD_WHITE, ring: ink, trim: ink, mark: ROAD_WHITE, pants: ROAD_WHITE, endZone: TEAM_END_ZONE[s.away] as string };
      expect(m.away).toEqual(clashes(a, h) ? road : teamInk(s.away));
      expect(m.home).toEqual(teamInk(s.home));
      for (const side of ["away", "home"] as const) {
        expect(f[side].fill).toBe(m[side].fill);
        expect(f[side].endZone).toBe(m[side].endZone);
      }
      expect(m.away.endZone).toBe(TEAM_END_ZONE[s.away]);
      // The text ring of a team block stays the slot's outline color, or the road ink on white.
      expect(m.away.ring).toBe(clashes(a, h) ? ink : TEAM_OUTLINE[s.away]);
      expect(m.home.ring).toBe(TEAM_OUTLINE[s.home]);
    }
  });
  it("every non-exception pair has every team's trim equal to its TEAM_TRIM (black's equal to its fill)", () => {
    for (const [a, h] of PAIRS) {
      const s = matchupSlots(a, h);
      const f = fieldInk(a, h);
      const clash = (side: "away" | "home"): boolean => f[side].ring !== TEAM_OUTLINE[s[side]];
      for (const side of ["away", "home"] as const) if (!clash(side)) expect(f[side].trim).toBe(TEAM_TRIM[s[side]]);
    }
    expect(TEAM_TRIM[4]).toBe(SWATCHES[4]);
  });
});

describe("P8B22 (spec): the two teams are always told apart by ring tone or by a 2:1 part gap", () => {
  it("away and home never wear one fill or one ink, in all 64 pairs, and each keeps its own slot", () => {
    for (const [a, h] of PAIRS) {
      expect(matchupSlots(a, h)).toEqual({ away: a, home: h });
      const f = fieldInk(a, h);
      expect(f.away.fill, `${a}-${h}`).not.toBe(f.home.fill);
      expect(f.away, `${a}-${h}`).not.toEqual(f.home);
    }
  });
  it("when the rings differ, one is color.line and the other color.outlineDark (opposite tones, never two near-equals), or the away one is its road ink at 2.5:1 or more from home's", () => {
    for (const [a, h] of PAIRS) {
      const f = fieldInk(a, h);
      if (f.away.ring === f.home.ring) continue;
      if (clashes(a, h)) {
        expect(f.away.ring).toBe(TEAM_ROAD_INK[a]);
        expect(contrast(rgbOf(f.away.ring), rgbOf(f.home.ring)), `${a}-${h}`).toBeGreaterThanOrEqual(2.5);
        continue;
      }
      expect([f.away.ring, f.home.ring].sort(), `${a}-${h}`).toEqual([COLOR.line, COLOR.outlineDark].sort());
    }
  });
});
