// The STANDOUT plate against the 8-bit figures (docs/specs/m2-8bit-players.md; the in-game fun pass,
// docs/specs/m2-in-game-fun.md C1). Driven through drawFrame on a recording canvas, reading
// FrameDrawn.plate. The boxes the plate must clear are built here from the figure's published size
// (16k/bs wide for big, 14k/bs tall, centered on the drawn spot) and from the ball's ellipse as the
// canvas saw it, not from plateBox's own arithmetic.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { uiDataOf } from "../src/engine/session";
import type { PlayEvent } from "../src/engine/types";
import { ballHeldDropPx, ballHeldShare, drawFrame, figureSizePx, figureWidthPx, PLATE_CLEAR, type FrameOpts, type View } from "../src/ui/field";
import { PLACE } from "../src/ui/plate";
import { buildOf } from "../src/ui/sprites";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { ALL_FIXTURES, COMPLETE, STANDOUT_RUN } from "./fixtures";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const tctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion, penalties: rules.penalties };

interface Box { x0: number; y0: number; x1: number; y1: number }
const withStar = (e: PlayEvent, player: string): PlayEvent => ({ ...e, standout: { player, number: 22, name: "D. Okafor", ratingLabel: "Speed", rating: "speed", value: 94, kind: "breakawayRun", multiplier: 1.4 } }) as unknown as PlayEvent;
const build = (e: PlayEvent): Timeline => timeline({ event: e, runoffSeconds: 0 }, templates, tctx);

/** A canvas that measures text at half an em per character and remembers each ellipse it was asked for. */
function recorder(): { g: CanvasRenderingContext2D; ellipses: { x: number; y: number; rx: number; ry: number }[] } {
  const ellipses: { x: number; y: number; rx: number; ry: number }[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000", strokeStyle: "#000", font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, shadowBlur: 0, letterSpacing: "0px" };
  const methods: Record<string, (...a: never[]) => unknown> = {
    measureText: (s: string) => ({ width: s.length * 0.5 * Number(/(\d+(?:\.\d+)?)px/.exec(String(state["font"]))?.[1] ?? 10) }),
    ellipse: (x: number, y: number, rx: number, ry: number) => void ellipses.push({ x, y, rx, ry }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    getLineDash: () => [],
  };
  const g = new Proxy(state, {
    get: (t, p: string) => (p in methods ? methods[p] : p in t ? t[p] : () => undefined),
    set: (t, p: string, v: unknown) => {
      t[p] = v;
      return true;
    },
    has: (t, p: string) => p in t || p in methods,
  }) as unknown as CanvasRenderingContext2D;
  return { g, ellipses };
}

const FIELD_W = 53.3;
const viewOf = (tl: Timeline, w: number, h: number, markPx = 14): View => {
  const s = w / (FIELD_W + 2);
  return { s, ox: 0, width: w, columnWidth: w, height: h, cameraY: at(tl.ball, tl.total).y + (h / s) * 0.4, markPx };
};
const X = (v: View, x: number): number => v.ox + (1 + x) * v.s;
const Y = (v: View, y: number): number => (v.cameraY - y) * v.s;

function draw(tl: Timeline, v: View, bs: number, textScale = 1) {
  const r = recorder();
  const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale, ink: { O: { fill: "#C62F2F", ring: "#F5F7F2" }, X: { fill: "#3263D2", ring: "#F5F7F2" } } as never, pixelRatio: bs };
  const drawn = drawFrame(r.g, v, tl, tl.total, opts);
  return { plate: drawn.plate, ellipses: r.ellipses };
}

/** The gap between two boxes along the axis they are furthest apart on (negative when they overlap). */
const gap = (a: Box, b: Box): number => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);

/** A player's figure box from the spec: 14k/bs tall, 16k/bs (big) or 14k/bs wide, centered on his drawn spot. */
function figureBox(tl: Timeline, v: View, bs: number, m: Timeline["marks"][number]): Box {
  const p = at(m.keys, tl.total);
  const w = figureWidthPx(v.markPx, bs, buildOf(m.position)) / 2;
  const h = figureSizePx(v.markPx, bs) / 2;
  return { x0: X(v, p.x) - w, y0: Y(v, p.y) - h, x1: X(v, p.x) + w, y1: Y(v, p.y) + h };
}

const bigOf = (tl: Timeline, side: "O" | "X"): string[] => tl.marks.filter((m) => m.side === side && buildOf(m.position) === "big").map((m) => m.playerId);

describe("the figure's size, as the spec gives it (precondition)", () => {
  it("at bs 2 and markPx 14 the big build is 16k/bs wide and 14k/bs tall, wider than the others", () => {
    const k = Math.max(1, Math.floor(((14 + 2) * 2 + 1e-9) / 14));
    expect(figureSizePx(14, 2)).toBeCloseTo((14 * k) / 2, 9);
    expect(figureWidthPx(14, 2, "big")).toBeCloseTo((16 * k) / 2, 9);
    expect(figureWidthPx(14, 2, "mid")).toBeCloseTo((14 * k) / 2, 9);
  });
});

describe("(a) the plate keeps softPx off the standout's figure and every other figure", () => {
  const soft = PLATE_CLEAR.softPx;
  const cases: [string, "O" | "X"][] = [["an OL standout", "O"], ["a DL standout", "X"]];
  for (const [name, side] of cases) {
    for (const [w, h] of [[700, 900], [560, 800], [420, 800], [330, 700]] as const) {
      it(`${name} at bs 2, ${w} wide: clear of his figure box and of the other figures' boxes`, () => {
        const ids = bigOf(build(STANDOUT_RUN), side);
        expect(ids.length).toBeGreaterThan(0);
        let placed = 0;
        for (const id of ids) {
          const tl = build(withStar(STANDOUT_RUN, id));
          const v = viewOf(tl, w, h);
          const { plate } = draw(tl, v, 2);
          if (plate === null) continue;
          placed++;
          expect(plate.player).toBe(id);
          for (const m of tl.marks) {
            const g = gap(plate.box, figureBox(tl, v, 2, m));
            expect(g, `${id}: plate vs ${m.playerId}`).toBeGreaterThanOrEqual(soft - 1e-9);
          }
        }
        expect(placed, "the plate was drawn for at least one big standout").toBeGreaterThan(0);
      });
    }
  }

  it("the standout's own gap is measured from the far side of a big figure: his box is wider than his half-height", () => {
    // Guards the geometry: a plate placed only half a disc away would sit inside a 16k/bs figure.
    const tl = build(withStar(STANDOUT_RUN, bigOf(build(STANDOUT_RUN), "O")[0] as string));
    const v = viewOf(tl, 700, 900);
    const { plate } = draw(tl, v, 2);
    const m = tl.marks.find((x) => x.playerId === plate?.player) as Timeline["marks"][number];
    const fb = figureBox(tl, v, 2, m);
    expect(fb.x1 - fb.x0).toBeGreaterThan(v.markPx);
    expect(gap(plate?.box as Box, fb)).toBeGreaterThanOrEqual(soft - 1e-9);
  });
});

describe("(b) the plate never covers the ball as drawn, held drop included", { timeout: 120000 }, () => {
  /** The ball the canvas was asked to draw: the only ellipse of the ball's 2.5 by 3.5 px (scale 1). */
  const ballOf = (e: { x: number; y: number; rx: number; ry: number }[]): Box | null => {
    const b = e.filter((s) => Math.abs(s.rx - 2.5) < 1e-9 && Math.abs(s.ry - 3.5) < 1e-9).pop();
    return b === undefined ? null : { x0: b.x - b.rx, y0: b.y - b.ry, x1: b.x + b.rx, y1: b.y + b.ry };
  };
  const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  const scan = (bs: number, widths: readonly number[], heights: readonly number[], textScale: number) => {
    let held = 0;
    let drawn = 0;
    const bad: string[] = [];
    for (const [fname, fx] of Object.entries(ALL_FIXTURES)) {
      const base = build(withStar(fx, "H-RB1"));
      for (const m of base.marks) {
        // The same timeline with another player as the standout: the plate follows tl.standout.
        const tl: Timeline = { ...base, standout: { ...(base.standout as object), player: m.playerId } as never };
        for (const w of widths) for (const h of heights) {
          const v = viewOf(tl, w, h);
          const { plate, ellipses } = draw(tl, v, bs, textScale);
          const ball = ballOf(ellipses);
          if (plate === null || ball === null) continue;
          drawn++;
          if (ballHeldShare(tl, tl.total, 0) > 0) held++;
          if (overlaps(plate.box, ball)) bad.push(`${fname}/${m.playerId} ${w}x${h}`);
        }
      }
    }
    return { held, drawn, bad };
  };

  it("the drawn ball sits ballHeldDropPx below its spot when held (the ball box includes the drop)", () => {
    // Find a fixture whose ball is held at the whistle and check the recorder's ball against the drop.
    let found = false;
    for (const fx of Object.values(ALL_FIXTURES)) {
      const tl = build(withStar(fx, "H-RB1"));
      const share = ballHeldShare(tl, tl.total, 0);
      if (share <= 0) continue;
      found = true;
      const v = viewOf(tl, 700, 900);
      const { ellipses } = draw(tl, v, 2);
      const b = ellipses.filter((s) => Math.abs(s.rx - 2.5) < 1e-9 && Math.abs(s.ry - 3.5) < 1e-9).pop();
      expect(b).toBeDefined();
      expect((b as { y: number }).y - Y(v, at(tl.ball, tl.total).y)).toBeGreaterThan(0);
      expect(ballHeldDropPx(v.markPx, 2)).toBeGreaterThan(0);
    }
    expect(found, "some fixture holds the ball at the whistle").toBe(true);
  });

  it("over every fixture and every mark as the standout, the plate misses the ball, in roomy and tight views, bs 1 and 2", () => {
    let held = 0;
    let drawn = 0;
    for (const bs of [1, 2]) {
      const r = scan(bs, [700, 330], [900, 260], 1);
      expect(r.bad, `bs ${bs}`).toEqual([]);
      held += r.held;
      drawn += r.drawn;
    }
    expect(drawn).toBeGreaterThan(100);
    expect(held, "the scan includes frames with the ball held (a drop to protect)").toBeGreaterThan(0);
  });

  it("with big text in a narrow, short view (so candidates collide), the plate still misses the ball", () => {
    const r = scan(2, [300, 360], [200, 240], 1.5);
    expect(r.bad).toEqual([]);
  });
});

describe("(b2) with the ball held, a sweep of tight views keeps the plate its pad away from the drawn ball", { timeout: 300000 }, () => {
  it("every held-ball fixture, every mark as the standout, widths 200 to 700 and heights 150 to 600, bs 1 and 2: gap to the ball's ellipse is at least PLACE.ballPadPx", () => {
    let held = 0;
    let checked = 0;
    const bad: string[] = [];
    for (const bs of [1, 2]) {
      for (const [fname, fx] of Object.entries(ALL_FIXTURES)) {
        const base = build(withStar(fx, "H-RB1"));
        if (!(ballHeldShare(base, base.total, 0) > 0)) continue;
        held++;
        for (const m of base.marks) {
          const tl: Timeline = { ...base, standout: { ...(base.standout as object), player: m.playerId } as never };
          for (let w = 200; w <= 700; w += 25) {
            for (let h = 150; h <= 600; h += 10) {
              const v = viewOf(tl, w, h);
              const r = draw(tl, v, bs);
              const b = r.ellipses.filter((s) => Math.abs(s.rx - 2.5) < 1e-9 && Math.abs(s.ry - 3.5) < 1e-9).pop();
              if (r.plate === null || b === undefined) continue;
              checked++;
              const g = gap(r.plate.box, { x0: b.x - 2.5, y0: b.y - 3.5, x1: b.x + 2.5, y1: b.y + 3.5 });
              if (g < PLACE.ballPadPx) bad.push(`bs${bs} ${fname}/${m.playerId} ${w}x${h} gap ${g.toFixed(2)}`);
            }
          }
        }
      }
    }
    expect(held, "fixtures that hold the ball at the whistle").toBeGreaterThan(0);
    expect(checked).toBeGreaterThan(1000);
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("(c) a quarterback's deep ball: the plate is his, beside the catch (docs/specs/m5-qb-star-play.md, Q8)", () => {
  // A 45-yard gain, so he is far behind the ball and off a phone's field.
  const deep = { ...COMPLETE, offense: { call: "deepPass", formation: "shotgun" }, play: { ...COMPLETE.play, end: { spot: 85, possession: "offense" }, detail: { ...(COMPLETE.play.detail as Record<string, unknown>), yards: 45, class: "c20" } }, after: { ...COMPLETE.after, spot: 85 }, standout: { player: "H-QB1", number: 7, name: "D. Okafor", ratingLabel: "Throw power", rating: "throwPower", value: 92, kind: "deepBall", multiplier: 1.35 } } as unknown as PlayEvent;
  const tl = build(deep);

  it("rings the man with the ball and not the quarterback", () => {
    expect(tl.standout).toMatchObject({ player: "H-QB1", beside: "H-WR2" });
    expect(tl.rings).toContain("H-WR2");
    expect(tl.rings).not.toContain("H-QB1");
  });

  it.each([[700, 900], [420, 800], [330, 560]] as const)("%i by %i: on screen, near the catch, clear of every figure, and a tap on it is his", (w, h) => {
    const v = viewOf(tl, w, h);
    const { plate } = draw(tl, v, 2);
    expect(plate?.player).toBe("H-QB1");
    const box = plate?.box as Box;
    expect(box.x0).toBeGreaterThanOrEqual(0);
    expect(box.y0).toBeGreaterThanOrEqual(0);
    expect(box.x1).toBeLessThanOrEqual(w);
    expect(box.y1).toBeLessThanOrEqual(h);
    const boxOf = (id: string): Box => figureBox(tl, v, 2, tl.marks.find((m) => m.playerId === id) as Timeline["marks"][number]);
    expect(gap(box, boxOf("H-WR2"))).toBeLessThan(gap(box, boxOf("H-QB1")));
    for (const m of tl.marks) expect(gap(box, figureBox(tl, v, 2, m)), m.playerId).toBeGreaterThanOrEqual(PLATE_CLEAR.softPx - 1e-9);
  });
});
