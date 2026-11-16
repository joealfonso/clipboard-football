// Completed passes that read on the field (lead, 2026-11-15: "I've never seen a pass be caught").
// The ball in flight is big enough and contrasts with both sides' marks under typical vision and the
// three colorblind simulations DESIGN.md uses; the catch beat (a "Caught" label, a pulse on the
// receiver's ring) and the ball-carrier ring come only at or after the catch or handoff, so no frame
// before the throw changes and nothing there shows the target.
//
// The Caught label's place and time against docs/DECISIONS.md's catch point is in
// routes-pace.spec.test.ts, next to expectedCatch.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { drawFrame, viewOf, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor } from "../src/ui/layout";
import { labelSlots, RING_GAP, type LabelBox } from "../src/ui/marks";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { BALL, CATCH_PULSE, COLOR, SWATCHES, TEAM_END_ZONE, TEAM_OUTLINE } from "../src/ui/tokens";
import { playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const L1280 = layoutFor(1280, 720, templates.field);
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: L1280.s, markPx: L1280.markPx, motion };
const tlOf = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, ctx);
const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "involved", routeAlpha: 0.4, textScale: 1 };
const viewFor = (tl: Timeline) => viewOf(L1280, cameraAt(tl.los, L1280.visibleYards, templates.field.losFromTop));

// ---------------------------------------------------------------- color, DESIGN.md's method

const MATRIX: Record<string, readonly (readonly number[])[]> = {
  typical: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  // Machado, Oliveira and Fernandes (2009), severity 1.0 (DESIGN.md, Colorblind simulation).
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const linear = (hex: string): number[] => {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
};
const simulated = (hex: string, vision: string): number[] => (MATRIX[vision] as number[][]).map((row) => Math.min(1, Math.max(0, row.reduce((s, m, i) => s + m * (linear(hex)[i] as number), 0))));
const lum = (c: readonly number[]): number => 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
const ratio = (a: string, b: string, vision: string): number => {
  const [hi, lo] = [lum(simulated(a, vision)), lum(simulated(b, vision))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

// ---------------------------------------------------------------- a canvas that records every call

interface Op {
  readonly op: string;
  readonly args: readonly unknown[];
  readonly fillStyle: string;
  readonly strokeStyle: string;
  readonly lineWidth: number;
}
function recorder(): { g: CanvasRenderingContext2D; ops: Op[] } {
  const ops: Op[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, font: "10px sans-serif", globalAlpha: 1, textAlign: "start", textBaseline: "alphabetic", lineCap: "butt" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      return (...args: unknown[]) => {
        ops.push({ op: prop, args: args.map((a) => (typeof a === "number" ? Math.round(a * 1e6) / 1e6 : a)), fillStyle: String(target["fillStyle"]), strokeStyle: String(target["strokeStyle"]), lineWidth: Number(target["lineWidth"]) });
      };
    },
    set(target, prop: string, value: unknown) {
      ops.push({ op: `set ${prop}`, args: [Array.isArray(value) ? [...(value as unknown[])] : value], fillStyle: "", strokeStyle: "", lineWidth: 0 });
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
}
const frameOps = (tl: Timeline, t: number): string => {
  const r = recorder();
  drawFrame(r.g, viewFor(tl), tl, t, opts);
  return JSON.stringify(r.ops);
};
/** The ball as drawn at t: the last ellipse, with its fill and outline. */
function ballAt(tl: Timeline, t: number): { rx: number; ry: number; fill: string; edge: string; edgePx: number; ops: Op[] } {
  const r = recorder();
  drawFrame(r.g, viewFor(tl), tl, t, opts);
  const i = r.ops.map((o) => o.op).lastIndexOf("ellipse");
  const e = r.ops[i] as Op;
  const fill = r.ops.slice(i).find((o) => o.op === "fill") as Op;
  const stroke = r.ops.slice(i).find((o) => o.op === "stroke") as Op;
  return { rx: e.args[2] as number, ry: e.args[3] as number, fill: fill.fillStyle, edge: stroke.strokeStyle, edgePx: stroke.lineWidth, ops: r.ops };
}

// ---------------------------------------------------------------- plays

const plays: PlayEvent[] = [101, 102, 103].flatMap((seed) => playGame(seed, seed % 2 === 0 ? "home" : "away", seed).events.filter((e): e is PlayEvent => e.t === "play"));
const isCompletion = (e: PlayEvent): boolean => e.play.kind === "pass" && !("incomplete" in e.play && e.play.incomplete === true) && !("turnover" in e.play && e.play.turnover === "interception");
const completions = plays.filter(isCompletion);
const flightOf = (tl: Timeline): Timeline["paths"][number] | undefined => tl.paths.find((p) => p.kind === "ball");

describe("the ball in flight is visible", () => {
  it("the sample has completions to draw", () => {
    expect(completions.length).toBeGreaterThan(20);
  });

  // What touches what (art-director, 2026-11-15), on the stadium grass since the 04874a6 merge:
  // a dark fill inside a light keyline. The fill must stand off its keyline; on the grass and the
  // end zones both tones must stand off it (the ball's mass and its edge); on paint and marks at
  // least one tone must, since a light keyline merges with white paint and light marks, and the
  // dark fill with dark marks and dark rings.
  const VISIONS = Object.keys(MATRIX);
  it("its fill is at least 3:1 against its keyline under typical vision and the three simulations", () => {
    for (const vision of VISIONS) expect(ratio(COLOR.ballFill, COLOR.ballEdge, vision), vision).toBeGreaterThanOrEqual(3);
  });

  it("on the turf, the light stripe and every team end zone: fill and keyline each at least 3:1, under every simulation", () => {
    for (const vision of VISIONS)
      for (const ground of [COLOR.turf, COLOR.turfStripe, ...TEAM_END_ZONE]) {
        expect(ratio(COLOR.ballFill, ground, vision), `${vision}: fill on ${ground}`).toBeGreaterThanOrEqual(3);
        expect(ratio(COLOR.ballEdge, ground, vision), `${vision}: keyline on ${ground}`).toBeGreaterThanOrEqual(3);
      }
  });

  it("on white paint, every team mark fill and both ring colors: at least one tone at least 3:1, under every simulation", () => {
    for (const vision of VISIONS)
      for (const under of [COLOR.line, COLOR.hash, ...SWATCHES, ...TEAM_OUTLINE, COLOR.outlineDark])
        expect(Math.max(ratio(COLOR.ballFill, under, vision), ratio(COLOR.ballEdge, under, vision)), `${vision}: ball on ${under}`).toBeGreaterThanOrEqual(3);
  });

  it("the pass line is round white dots: at least 3:1 on turf and the light stripe under every simulation", () => {
    for (const vision of VISIONS) for (const ground of [COLOR.turf, COLOR.turfStripe]) expect(ratio(COLOR.line, ground, vision)).toBeGreaterThanOrEqual(3);
    const tl = tlOf(completions[0] as PlayEvent);
    const f = flightOf(tl) as Timeline["paths"][number];
    const r = recorder();
    drawFrame(r.g, viewFor(tl), tl, (f.start + f.end) / 2, opts);
    const dots = r.ops.filter((o) => o.op === "stroke" && o.lineWidth === BALL.pathPx);
    expect(dots.length).toBeGreaterThan(0);
    for (const d of dots) expect(d.strokeStyle).toBe(COLOR.line);
  });

  it("as drawn mid-flight on every completion: the fill and keyline tokens, at least 7.5 by 10 px with a 1.5 px keyline, larger than at rest, no trail", () => {
    let n = 0;
    for (const e of completions) {
      const tl = tlOf(e);
      const f = flightOf(tl);
      if (f === undefined) continue;
      n++;
      const mid = (f.start + f.end) / 2;
      const b = ballAt(tl, mid);
      expect(b.fill, "fill").toBe(COLOR.ballFill);
      expect(b.edge, "outline").toBe(COLOR.ballEdge);
      expect(b.edgePx).toBeGreaterThanOrEqual(1.5);
      // Outer size, outline included: an O is 14 px, the old ball was 5 by 7.
      expect(2 * b.rx + b.edgePx, "width px").toBeGreaterThanOrEqual(7.5);
      expect(2 * b.ry + b.edgePx, "height px").toBeGreaterThanOrEqual(10);
      const rest = ballAt(tl, tl.snapAt);
      expect(b.ry, "grows with its height").toBeGreaterThan(rest.ry);
      // No trail (art-director, 2026-11-15): nothing is stroked after the labels but the ball's own keyline.
      const ell = b.ops.map((o) => o.op).lastIndexOf("ellipse");
      const labelsFrom = b.ops.slice(0, ell).map((o) => o.op).lastIndexOf("set font");
      expect(b.ops.slice(labelsFrom, ell).filter((o) => o.op === "stroke" || o.op === "lineTo"), "a trail").toEqual([]);
    }
    expect(n).toBe(completions.length);
  });

  it("caught, it still shows inside the receiver's O: its outer half-height fits inside the O's stroke", () => {
    const inner = L1280.markPx / 2 - 2;
    expect(BALL.ry + BALL.edgePx / 2).toBeLessThanOrEqual(inner);
    expect(BALL.ry * 2).toBeGreaterThan(7);
  });
});

// ---------------------------------------------------------------- the catch beat and the carrier ring

describe("the 'Caught' label and stacked labels (art-director, 2026-11-15)", () => {
  /**
   * A label's toast box (DESIGN.md fx.score style, since the 04874a6 merge): the text is drawn in
   * caps after three rounded rects, the box, its hairline and the accent bar; the box is the first.
   */
  const boxOf = (ops: readonly Op[], text: string): { x0: number; x1: number; y0: number; y1: number } | null => {
    const i = ops.findIndex((o) => o.op === "fillText" && o.args[0] === text.toUpperCase());
    if (i < 0) return null;
    const rect = ops.slice(0, i).filter((o) => o.op === "roundRect").at(-3) as Op;
    const [x, y, w, h] = rect.args as number[];
    return { x0: x as number, x1: (x as number) + (w as number), y0: y as number, y1: (y as number) + (h as number) };
  };
  const hitsCircle = (b: { x0: number; x1: number; y0: number; y1: number }, cx: number, cy: number, rad: number): boolean => Math.hypot(Math.max(b.x0, Math.min(cx, b.x1)) - cx, Math.max(b.y0, Math.min(cy, b.y1)) - cy) < rad;

  it("on every completion, every frame of its 900 ms: the box never touches the catcher's mark or his ring, the pulse included", { timeout: 120_000 }, () => {
    let frames = 0;
    for (const e of completions) {
      const tl = tlOf(e);
      const rcv = readDetail(e.play).participants?.receiver;
      const l = tl.labels.find((x) => x.text === "Caught");
      const m = tl.marks.find((x) => x.playerId === rcv);
      if (l === undefined || m === undefined) continue;
      const v = viewFor(tl);
      for (let t = l.t; t < (l.until as number); t += motion.keyMs) {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts);
        const box = boxOf(r.ops, "Caught");
        expect(box, "drawn during its beat").not.toBeNull();
        const p = at(m.keys, t);
        const left = Math.max(0, 1 - (t - l.t) / CATCH_PULSE.ms);
        const ring = L1280.markPx / 2 + RING_GAP + CATCH_PULSE.growPx * left + (2 + (CATCH_PULSE.widthPx - 2) * left) / 2;
        expect(hitsCircle(box as NonNullable<typeof box>, v.ox + (1 + p.x) * v.s, (v.cameraY - p.y) * v.s, ring), `${e.offense.call} ${(t - l.t).toFixed(0)} ms after the catch: below ${String(l.below)} box ${JSON.stringify(box)} mark ${(v.ox + (1 + p.x) * v.s).toFixed(1)},${((v.cameraY - p.y) * v.s).toFixed(1)} ring ${ring.toFixed(1)} labels ${tl.labels.map((x) => x.text).join("/")}`).toBe(false);
        frames++;
      }
      const r = recorder();
      drawFrame(r.g, v, tl, l.until as number, opts);
      expect(boxOf(r.ops, "Caught"), "gone after its beat").toBeNull();
    }
    expect(frames).toBeGreaterThan(500);
  });

  it("'Caught' sits below the catch point (toward the line) when he runs on upfield", () => {
    let n = 0;
    for (const e of completions) {
      const tl = tlOf(e);
      const l = tl.labels.find((x) => x.text === "Caught");
      if (l === undefined || ("end" in e.play && e.play.end !== undefined && e.play.end.spot < l.at.y)) continue;
      n++;
      const v = viewFor(tl);
      const r = recorder();
      drawFrame(r.g, v, tl, l.t, opts);
      const box = boxOf(r.ops, "Caught") as NonNullable<ReturnType<typeof boxOf>>;
      expect(box.y0).toBeGreaterThan((v.cameraY - l.at.y) * v.s);
    }
    expect(n).toBeGreaterThan(20);
  });

  it("labelSlots: a stacked label keeps its slot when the one under it expires", () => {
    const base = { x: 100, top: 200, w: 80, h: 22, below: false };
    const caught: LabelBox = { ...base, t: 0, until: 900 };
    const td: LabelBox = { ...base, t: 500 };
    expect(labelSlots([caught, td])).toEqual([0, 1]);
    // A label that appears after the first one has gone takes the free slot.
    expect(labelSlots([caught, { ...base, t: 900 }])).toEqual([0, 0]);
    // Below-the-point labels stack too, and order is by appearance, not by list order.
    expect(labelSlots([{ ...base, t: 500, below: true }, { ...base, t: 0, below: true }])).toEqual([1, 0]);
  });

  it("drawn: 'Touchdown' stacked over 'Caught' stays at the same y when 'Caught' goes", () => {
    const tl0 = tlOf(completions[0] as PlayEvent);
    const p = { x: 26.65, y: tl0.los + 8 };
    const tl: Timeline = { ...tl0, labels: [{ text: "Caught", at: p, t: tl0.snapAt + 100, until: tl0.snapAt + 1000, source: "participants.receiver" }, { text: "Touchdown", at: p, t: tl0.snapAt + 500, source: "after.score" }] };
    const v = viewFor(tl);
    const yAt = (t: number): number | undefined => {
      const r = recorder();
      drawFrame(r.g, v, tl, t, opts);
      return boxOf(r.ops, "Touchdown")?.y0;
    };
    // After its rise-in (dur.slow), while "Caught" still shows, then after "Caught" goes.
    const before = yAt(tl0.snapAt + 850) as number;
    const after = yAt(tl0.snapAt + 1100) as number;
    expect(before).toBeDefined();
    expect(after).toBe(before);
    const r = recorder();
    drawFrame(r.g, v, tl, tl0.snapAt + 850, opts);
    expect(before).toBeLessThan((boxOf(r.ops, "Caught") as NonNullable<ReturnType<typeof boxOf>>).y0);
  });
});

describe("the catch beat and the carrier ring come only at the catch or handoff", () => {
  it("every completion: a pulse on the receiver at the catch, his carrier ring from the catch, nothing before the throw", () => {
    for (const e of completions) {
      const tl = tlOf(e);
      const f = flightOf(tl);
      const rcv = readDetail(e.play).participants?.receiver;
      if (f === undefined || rcv === undefined) continue;
      expect(tl.pulses, "one pulse").toEqual([{ id: rcv, t: f.end }]);
      const ring = (tl.carriers ?? []).filter((c) => c.id === rcv);
      expect(ring.length, "a carrier ring on the receiver").toBeGreaterThan(0);
      expect((ring[0] as { from: number }).from).toBeCloseTo(f.end, 6);
      for (const c of tl.carriers ?? []) expect(c.from, `${c.id} ringed before the catch`).toBeGreaterThanOrEqual(f.end - 1e-6);
    }
  });

  it("every handoff run: the carrier ring starts at the handoff (the read), never before", () => {
    let n = 0;
    for (const e of plays.filter((x) => x.play.kind === "run")) {
      const tl = tlOf(e);
      const carrier = readDetail(e.play).participants?.ballCarrier;
      if (carrier === undefined) continue;
      for (const c of tl.carriers ?? []) expect(c.from, `${c.id} ringed before the read`).toBeGreaterThanOrEqual(tl.read - 1e-6);
      if ((tl.carriers ?? []).some((c) => c.id === carrier)) n++;
    }
    expect(n).toBeGreaterThan(20);
  });

  it("the receiver's ring is drawn during his run after the catch, and the pulse ring is wider at the catch", () => {
    let n = 0;
    for (const e of completions) {
      const tl = tlOf(e);
      const f = flightOf(tl);
      const rcv = readDetail(e.play).participants?.receiver;
      if (f === undefined || rcv === undefined || tl.liveEnd - f.end < 500) continue;
      const m = tl.marks.find((x) => x.playerId === rcv);
      if (m === undefined) continue;
      n++;
      const v = viewFor(tl);
      const ringsAround = (t: number): number[] => {
        const r = recorder();
        drawFrame(r.g, v, tl, t, opts);
        const p = at(m.keys, t);
        const cx = v.ox + (1 + p.x) * v.s;
        const cy = (v.cameraY - p.y) * v.s;
        return r.ops.filter((o) => o.op === "arc" && Math.abs((o.args[0] as number) - cx) < 1e-3 && Math.abs((o.args[1] as number) - cy) < 1e-3 && (o.args[2] as number) > L1280.markPx / 2).map((o) => o.args[2] as number);
      };
      const atCatch = ringsAround(f.end + 1);
      const later = ringsAround(f.end + 450);
      expect(atCatch.length, "a ring at the catch").toBe(1);
      expect(later.length, "a ring during his run").toBe(1);
      expect(atCatch[0] as number).toBeGreaterThan(later[0] as number);
      expect(ringsAround(f.end - 1), "no ring before the catch").toEqual([]);
    }
    expect(n).toBeGreaterThan(5);
  });
});

// ---------------------------------------------------------------- the leak rule

/** The timeline without anything the catch beat added: what every pre-throw frame drew before it. */
const strip = (tl: Timeline): Timeline => ({ ...tl, carriers: [], pulses: [], labels: tl.labels.filter((l) => l.text !== "Caught") });

describe("leak rule: no frame before the throw (or the handoff) changes", () => {
  it("every pass and run of three games: each 25 ms frame from t = 0 to the throw or handoff draws exactly what it drew without the catch beat", { timeout: 120_000 }, () => {
    let frames = 0;
    for (const e of plays.filter((x) => x.play.kind === "pass" || x.play.kind === "run")) {
      const tl = tlOf(e);
      const bare = strip(tl);
      const until = flightOf(tl)?.start ?? tl.read;
      for (let t = 0; t < until; t += motion.keyMs) {
        expect(frameOps(tl, t), `${e.offense.call} at ${t.toFixed(0)} ms (throw ${until.toFixed(0)})`).toBe(frameOps(bare, t));
        frames++;
      }
    }
    expect(frames).toBeGreaterThan(5000);
  });

  it("same calls, another receiver: every frame before either throw draws the same (unclamped plays)", { timeout: 120_000 }, () => {
    let n = 0;
    for (const e of completions) {
      const d = readDetail(e.play);
      const p = d.participants ?? {};
      const other = (d.onField?.offense ?? []).find((s) => s.position === "WR" && s.id !== p.receiver);
      if (other === undefined || p.receiver === undefined) continue;
      // The engine's own detail shape (readDetail normalizes it), with the receiver and target swapped.
      const raw = (e.play.detail ?? {}) as Record<string, unknown>;
      const rawParts = (raw["participants"] ?? {}) as Record<string, unknown>;
      const swapped: PlayEvent = { ...e, play: { ...e.play, detail: { ...raw, participants: { ...rawParts, receiver: other.id, target: other.id } } } as PlayEvent["play"] };
      const A = tlOf(e);
      const B = tlOf(swapped);
      const clamped = (x: Timeline): boolean => x.liveEnd - x.snapAt >= motion.live.maxMs - 1 || x.liveEnd - x.snapAt <= motion.live.minMs + 1;
      if (clamped(A) || clamped(B)) continue;
      const fa = flightOf(A);
      const fb = flightOf(B);
      if (fa === undefined || fb === undefined) continue;
      n++;
      const until = Math.min(fa.start, fb.start);
      for (let t = 0; t < until; t += motion.keyMs) expect(frameOps(A, t), `${e.offense.call} at ${(t - A.snapAt).toFixed(0)} ms after the snap`).toBe(frameOps(B, t));
    }
    expect(n).toBeGreaterThan(5);
  });
});
