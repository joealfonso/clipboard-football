// DESIGN.md "Stadium grass" (draft 2026-11-15), checked on what the canvas is asked to paint and
// on styles.css. Field, Shapes, Shading, HUD and Motion, for what a recorded canvas can observe.
// Every expectation below is DESIGN.md's text; the code is read only for its interface.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent, Team } from "../src/engine/types";
import { drawBall, drawField, drawFrame, viewOf, type FieldScene, type FrameOpts, type View } from "../src/ui/field";
import { placeNumbers, type MarkPx } from "../src/ui/marks";
import { cameraAt, layoutFor } from "../src/ui/layout";
import { at } from "../src/ui/motion";
import { callingFrame, kickoffFrame } from "../src/ui/presnap";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { scaleAt, timeline, type Timeline } from "../src/ui/timeline";
import { COLOR, fieldTeams, SWATCHES, TEAM_END_ZONE, TEAM_OUTLINE, type FieldTeams } from "../src/ui/tokens";
import { fontPx, fontWeight, paintAt, recorder, segDist, segments, strokeReach, type Op, type Pt, type Recording } from "./canvas-recorder";
import { drawnReach } from "./mark-reach";
import { playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string>; offense: Record<string, Record<string, number>> };
const L = layoutFor(1280, 720, templates.field);

// DESIGN.md Palette hexes, as printed (not read from tokens.ts).
const TURF = "#3C6A3C";
const TURF_STRIPE = "#4B7849";
const SIDELINE = "#3C6A3C";
const LINE = "#F5F7F2";
const HASH = "#D5E0D2";
const OUTLINE_DARK = "#0A0D0B";
const BALL = "#7A4A1E";
const PANEL = "#0F1E3D";
const CHALK = "#F5F2E8";
const SIGNAL = "#FFCB3D";
const RETIRED = ["#005A96", "#A84300"];

// Field geometry from DESIGN.md Field: 53.3 yards wide, 10-yard end zones, hashes 70 ft 9 in in,
// goal post crossbar 18 ft 6 in.
const WIDTH = 53.3;
const MID = WIDTH / 2;
const HASH_IN = (70 * 12 + 9) / 36;
const CROSSBAR = (18 * 12 + 6) / 36;

// Canvas mapping (View interface): field x from the offense's left sideline, field y from its goal line.
const X = (v: View, x: number): number => v.ox + (1 + x) * v.s;
const Y = (v: View, y: number): number => (v.cameraY - y) * v.s;

/** A view tall enough to hold the whole field, end line to end line, with a margin. */
const whole: View = { ...viewOf(L, 112), height: 124 * L.s };

// Two matchups with one light-tier (dark outline) and one dark-tier (white outline) team, both ways
// round, so a mark's outline is shown to follow its team and not its side.
const LIGHT_OFF = fieldTeams(0, 2, "away"); // offense slot 0 orange (outlineDark), defense slot 2 cobalt (line)
const DARK_OFF = fieldTeams(0, 2, "home"); // offense cobalt, defense orange
const TEAM_SETS: readonly [string, FieldTeams][] = [
  ["light-tier offense", LIGHT_OFF],
  ["dark-tier offense", DARK_OFF],
];

const scene = (teams: FieldTeams, over: Partial<FieldScene> = {}): FieldScene => ({ los: 25, firstDown: 35, bottomName: "Harborview Lanterns", topName: "Cobalt Bay Herons", endZoneYards: 10, teams, ...over });

function field(v: View, s: FieldScene, textScale = 1): Recording {
  const r = recorder();
  drawField(r.g, v, s, textScale);
  return r;
}

const isLineStroke = (o: Op, style: string, width: number): boolean => (o.op === "stroke" || o.op === "strokeRect") && o.style === style && Math.abs(o.width - width) < 1e-6 && o.dash.length === 0;

/** Whether canvas point p lies on (within tol px of the centerline of) a stroke op passing `pred`. */
function onStroke(ops: readonly Op[], pred: (o: Op) => boolean, p: Pt, tol = 0.75): boolean {
  return ops.some((o) => pred(o) && segments(o).some(([a, b]) => segDist(p, a, b) <= tol));
}

/** Center of a text op, using the recorder's measureText (0.6 em per character). */
function textCenter(o: Op): Pt {
  const px = fontPx(o.font);
  const w = (o.text ?? "").length * px * 0.6;
  const [x, y] = o.at as Pt;
  const cx = o.align === "center" ? x : o.align === "right" || o.align === "end" ? x - w / 2 : x + w / 2;
  const cy = o.baseline === "middle" ? y : o.baseline === "top" || o.baseline === "hanging" ? y + 0.35 * px : y - 0.35 * px;
  return [cx, cy];
}

const band = (k: number): string => (Math.min(k, 19 - k) % 2 === 0 ? TURF : TURF_STRIPE);

// ---------------------------------------------------------------- Field

describe("DESIGN.md Field: surface", () => {
  it("turf runs in 5-yard bands goal line to goal line, alternating, starting with turf at each goal line", () => {
    const r = field(whole, scene(LIGHT_OFF));
    const wrong: string[] = [];
    for (let k = 0; k < 20; k++) {
      for (const dy of [0.2, 2.5, 4.8]) {
        for (const x of [0.3, 12, MID, 41, WIDTH - 0.3]) {
          const got = paintAt(r.ops, X(whole, x), Y(whole, 5 * k + dy))?.style;
          if (got !== band(k)) wrong.push(`band ${5 * k}-${5 * k + 5} at x ${x}, y +${dy}: ${got}, want ${band(k)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    // "so the 50 sits between matching bands"
    expect(band(9)).toBe(band(10));
    expect(band(0)).toBe(TURF);
    expect(band(19)).toBe(TURF);
  });

  it("the bands are fixed to the field and pan with it", () => {
    const wrong: string[] = [];
    for (const los of [3, 18, 37, 50, 63, 82, 97]) {
      const v = viewOf(L, cameraAt(los, L.visibleYards, templates.field.losFromTop));
      const r = field(v, scene(LIGHT_OFF, { los, firstDown: null }));
      for (let y = 0.5; y < 100; y += 1) {
        const cy = Y(v, y);
        if (cy < 0 || cy > v.height) continue;
        const got = paintAt(r.ops, X(v, 13), cy)?.style;
        if (got !== band(Math.floor(y / 5))) wrong.push(`los ${los}, y ${y}: ${got}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("the margin outside each sideline is flat color.sideline, no stripes", () => {
    const r = field(whole, scene(LIGHT_OFF));
    const wrong: string[] = [];
    for (let y = -9.5; y < 110; y += 2.5) {
      for (const x of [-0.5, WIDTH + 0.5]) {
        const got = paintAt(r.ops, X(whole, x), Y(whole, y))?.style;
        if (got !== SIDELINE) wrong.push(`x ${x}, y ${y}: ${got}`);
      }
    }
    expect(wrong).toEqual([]);
    // sideline is a token of its own; with stripes leaking into the margin half the samples would be turfStripe
    expect(COLOR.sideline.toUpperCase()).toBe(SIDELINE);
  });

  it("the sideline margin is 1 yard wide on each side, the navy board past it", () => {
    // A window whose field column is centered, so there is canvas on both sides of the column.
    const centered = layoutFor(1000, 720, templates.field);
    expect(centered.column.left).toBeGreaterThan(0);
    const v: View = { ...viewOf(centered, 112), height: 124 * centered.s };
    const r = field(v, scene(LIGHT_OFF));
    const wrong: string[] = [];
    for (const y of [-5, 12.5, 50, 87.5, 105]) {
      for (const [out, want] of [
        [0.9, SIDELINE],
        [1.1, PANEL],
      ] as const)
        for (const x of [-out, WIDTH + out]) {
          const got = paintAt(r.ops, X(v, x), Y(v, y))?.style;
          if (got !== want) wrong.push(`${x < 0 ? "left" : "right"}, ${out} yd out, y ${y}: ${got}, want ${want}`);
        }
    }
    expect(wrong).toEqual([]);
  });

  it("no grass texture beyond the two stripes: every area fill on the field is one flat palette color", () => {
    const r = field(whole, scene(LIGHT_OFF));
    const allowed = new Set([TURF, TURF_STRIPE, SIDELINE, LINE, PANEL, LIGHT_OFF.offense.endZone.toUpperCase(), LIGHT_OFF.defense.endZone.toUpperCase()]);
    const fills = r.ops.filter((o) => o.op === "fill" || o.op === "fillRect").map((o) => o.style);
    expect(fills.filter((s) => !allowed.has(s))).toEqual([]);
  });
});

describe("DESIGN.md Field: paint", () => {
  const r = field(whole, scene(LIGHT_OFF));

  it("sidelines and end lines in color.line, 3 px", () => {
    const pred = (o: Op): boolean => isLineStroke(o, LINE, 3);
    const missing: string[] = [];
    for (let y = -10; y <= 110; y += 1) for (const x of [0, WIDTH]) if (!onStroke(r.ops, pred, [X(whole, x), Y(whole, y)])) missing.push(`sideline x ${x} y ${y}`);
    for (let x = 0; x <= WIDTH; x += 1) for (const y of [-10, 110]) if (!onStroke(r.ops, pred, [X(whole, x), Y(whole, y)])) missing.push(`end line y ${y} x ${x}`);
    expect(missing).toEqual([]);
  });

  it("goal lines in color.line, 3 px, sideline to sideline", () => {
    const pred = (o: Op): boolean => isLineStroke(o, LINE, 3);
    const missing: string[] = [];
    for (let x = 0; x <= WIDTH; x += 0.5) for (const y of [0, 100]) if (!onStroke(r.ops, pred, [X(whole, x), Y(whole, y)])) missing.push(`goal line y ${y} x ${x}`);
    expect(missing).toEqual([]);
  });

  it("yard lines: color.line, 1 px, every 5 yards, sideline to sideline (broken only behind the numbers)", () => {
    const pred = (o: Op): boolean => isLineStroke(o, LINE, 1);
    const missing: string[] = [];
    for (let y = 5; y < 100; y += 5) {
      for (let x = 0.2; x <= WIDTH - 0.2; x += 0.5) {
        const nearNumber = y % 10 === 0 && (Math.abs(x - 4) < 2 || Math.abs(x - (WIDTH - 4)) < 2);
        if (!nearNumber && !onStroke(r.ops, pred, [X(whole, x), Y(whole, y)])) missing.push(`y ${y} x ${x}`);
      }
    }
    expect(missing).toEqual([]);
    // and nowhere else: every 1 px white stroke lies on a 5-yard line between the sidelines
    const stray: string[] = [];
    for (const o of r.ops.filter(pred))
      for (const [a, b] of segments(o)) {
        const ya = whole.cameraY - a[1] / whole.s;
        const yb = whole.cameraY - b[1] / whole.s;
        if (Math.abs(ya - yb) > 0.01 || Math.abs(ya - Math.round(ya / 5) * 5) > 0.01 || ya <= 0 || ya >= 100) stray.push(`segment at y ${ya.toFixed(2)}..${yb.toFixed(2)}`);
      }
    expect(stray).toEqual([]);
  });

  const numbers = r.ops.filter((o) => o.op === "fillText" && /^\d+$/.test(o.text ?? ""));

  it("yard numbers every 10 yards, 10 to 50 to 10, one near each sideline inset 4 yards, centered on the yard line", () => {
    const got: string[] = [];
    for (const o of numbers) {
      const [cx, cy] = textCenter(o);
      const yl = whole.cameraY - cy / whole.s;
      const fromLeft = (cx - whole.ox) / whole.s - 1;
      const side = fromLeft < MID ? "left" : "right";
      const inset = side === "left" ? fromLeft : WIDTH - fromLeft;
      const ylr = Math.round(yl / 10) * 10;
      const centered = Math.abs(yl - ylr) * whole.s <= 0.25 * fontPx(o.font);
      got.push(`${o.text} at ${ylr} ${side}${centered ? "" : " off its line"}${Math.abs(inset - 4) <= 1 ? "" : ` inset ${inset.toFixed(1)}`}`);
    }
    const want: string[] = [];
    for (let y = 10; y <= 90; y += 10) for (const side of ["left", "right"]) want.push(`${Math.min(y, 100 - y)} at ${y} ${side}`);
    expect(got.sort()).toEqual(want.sort());
  });

  it("yard numbers: font.display, weight 700, color.line, at least 24 px, upright", () => {
    expect(numbers.length).toBe(18);
    for (const o of numbers) {
      expect(o.font, o.text).toContain("Barlow Condensed");
      expect(fontWeight(o.font), o.text).toBe(700);
      expect(fontPx(o.font) * o.scale, o.text).toBeGreaterThanOrEqual(24);
      expect(o.style, o.text).toBe(LINE);
      expect(o.rotated, o.text).toBe(false);
    }
  });

  it("the yard line is broken behind the digits, and no box is painted behind them", () => {
    const pred = (o: Op): boolean => o.op === "stroke" && o.style === LINE && Math.abs(o.width - 1) < 1e-6;
    const wrong: string[] = [];
    for (const o of numbers) {
      const [cx, cy] = textCenter(o);
      const half = ((o.text ?? "").length * fontPx(o.font) * 0.6) / 2 - 2;
      for (let dx = -half; dx <= half; dx += 1) if (onStroke(r.ops, pred, [cx + dx, cy], 1)) wrong.push(`${o.text} at ${cy.toFixed(0)}: line under the digits at dx ${dx.toFixed(0)}`);
      const under = paintAt(r.ops, cx, cy, o.i)?.style;
      if (under !== TURF && under !== TURF_STRIPE) wrong.push(`${o.text} at ${cy.toFixed(0)}: painted on ${under}`);
    }
    expect(wrong).toEqual([]);
  });

  it("hash marks: color.hash, 1 yard wide, every yard between the 5-yard lines, two columns 70 ft 9 in from each sideline", () => {
    const ticks = r.ops.filter((o) => o.op === "stroke" && o.style === HASH).flatMap((o) => segments(o));
    const got: string[] = [];
    for (const [a, b] of ticks) {
      const y = whole.cameraY - a[1] / whole.s;
      const flat = Math.abs(a[1] - b[1]) < 0.01;
      const len = Math.abs(b[0] - a[0]) / whole.s;
      const mid = ((a[0] + b[0]) / 2 - whole.ox) / whole.s - 1;
      const col = Math.abs(mid - HASH_IN) <= 0.6 ? "left" : Math.abs(mid - (WIDTH - HASH_IN)) <= 0.6 ? "right" : `x ${mid.toFixed(2)}`;
      got.push(`${Math.round(y)} ${col}${flat ? "" : " not horizontal"}${Math.abs(len - 1) <= 0.05 ? "" : ` ${len.toFixed(2)} yd`}${Math.abs(y - Math.round(y)) < 0.01 ? "" : ` off the yard`}`);
    }
    const want: string[] = [];
    for (let y = 1; y < 100; y++) if (y % 5 !== 0) want.push(`${y} left`, `${y} right`);
    expect(got.sort()).toEqual(want.sort());
  });

  it("goal posts on each end line: a 2 px color.line crossbar 18 ft 6 in wide centered, a filled color.line dot of 4 px radius (8 px across) at each end", () => {
    for (const y of [-10, 110]) {
      const cy = Y(whole, y);
      const bar = r.ops.filter((o) => isLineStroke(o, LINE, 2)).flatMap((o) => segments(o)).filter(([a, b]) => Math.abs(a[1] - cy) < 0.5 && Math.abs(b[1] - cy) < 0.5);
      expect(bar, `crossbar on y ${y}`).toHaveLength(1);
      const [[ax], [bx]] = bar[0] as [Pt, Pt];
      const [l, rt] = [Math.min(ax, bx), Math.max(ax, bx)];
      expect(Math.abs(l - X(whole, MID - CROSSBAR / 2)), `left end, y ${y}`).toBeLessThan(1);
      expect(Math.abs(rt - X(whole, MID + CROSSBAR / 2)), `right end, y ${y}`).toBeLessThan(1);
      for (const ex of [l, rt]) {
        const dot = r.ops.find((o) => o.op === "fill" && o.style === LINE && o.subs.length === 1 && o.subs[0]?.round?.full === true && Math.hypot((o.subs[0].round.cx) - ex, o.subs[0].round.cy - cy) < 1);
        expect(dot, `upright dot at ${ex.toFixed(0)}, y ${y}`).toBeDefined();
        expect(dot?.subs[0]?.round?.rx ?? 0).toBeCloseTo(4, 1);
      }
    }
  });

  it("line of scrimmage: solid color.outlineDark, 3 px, horizontal at the line", () => {
    const los = r.ops.filter((o) => o.op === "stroke" && o.style === OUTLINE_DARK);
    expect(los).toHaveLength(1);
    const o = los[0] as Op;
    expect(o.width).toBe(3);
    expect(o.dash).toEqual([]);
    for (const [a, b] of segments(o)) {
      expect(Math.abs(a[1] - Y(whole, 25))).toBeLessThan(0.5);
      expect(Math.abs(b[1] - Y(whole, 25))).toBeLessThan(0.5);
    }
  });

  it("first-down line: dashed color.signal, 3 px, dash 8 gap 6, horizontal at the line to gain; none when there is no line to gain", () => {
    const fd = r.ops.filter((o) => o.op === "stroke" && o.style === SIGNAL);
    expect(fd).toHaveLength(1);
    const o = fd[0] as Op;
    expect(o.width).toBe(3);
    expect(o.dash).toEqual([8, 6]);
    for (const [a, b] of segments(o)) {
      expect(Math.abs(a[1] - Y(whole, 35))).toBeLessThan(0.5);
      expect(Math.abs(b[1] - Y(whole, 35))).toBeLessThan(0.5);
    }
    const none = field(whole, scene(LIGHT_OFF, { firstDown: null }));
    expect(none.ops.filter((x) => x.op === "stroke" && x.style === SIGNAL)).toEqual([]);
  });

  it("layer order: turf first, field paint over it", () => {
    const lastTurf = Math.max(...r.ops.filter((o) => (o.op === "fillRect" || o.op === "fill") && (o.style === TURF || o.style === TURF_STRIPE)).map((o) => o.i));
    const paint = r.ops.filter((o) => o.op !== "fillRect" && o.op !== "fill");
    expect(paint.filter((o) => o.i < lastTurf).map((o) => `${o.op} ${o.style}`)).toEqual([]);
  });
});

describe("DESIGN.md Field: end zones", () => {
  it.each(TEAM_SETS)("%s: each end zone is flat in the end zone color of the team it belongs to, 10 yards deep", (_n, teams) => {
    const r = field(whole, scene(teams));
    const wrong: string[] = [];
    // Bottom: the offense's own end zone (it defends it, its name is in it). Top: the defense's.
    for (const [ys, want] of [
      [[-0.3, -5, -9.7], teams.offense.endZone],
      [[100.3, 105, 109.7], teams.defense.endZone],
    ] as const)
      for (const y of ys)
        for (const x of [0.3, 15, MID, 40, WIDTH - 0.3]) {
          const got = paintAt(r.ops, X(whole, x), Y(whole, y))?.style;
          if (got !== want.toUpperCase()) wrong.push(`y ${y} x ${x}: ${got}, want ${want}`);
        }
    expect(wrong).toEqual([]);
  });

  it("the defending team's name in its end zone: color.line, font.display 700, block caps, at least 28 px, upright, no outline", () => {
    const s = scene(LIGHT_OFF);
    const r = field(whole, s);
    for (const [name, y0, y1] of [
      [s.bottomName, -10, 0],
      [s.topName, 100, 110],
    ] as const) {
      const caps = name.toUpperCase();
      const o = r.ops.find((x) => x.op === "fillText" && x.text === caps);
      expect(o, `${caps} drawn in block caps`).toBeDefined();
      if (o === undefined) continue;
      const [, cy] = textCenter(o);
      expect(cy, name).toBeGreaterThan(Y(whole, y1));
      expect(cy, name).toBeLessThan(Y(whole, y0));
      expect(o.style).toBe(LINE);
      expect(o.font).toContain("Barlow Condensed");
      expect(fontWeight(o.font)).toBe(700);
      expect(fontPx(o.font) * o.scale).toBeGreaterThanOrEqual(28);
      expect(o.rotated).toBe(false);
      expect(r.ops.filter((x) => x.op === "strokeText" && x.text?.toUpperCase() === caps)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------- frames of whole games

interface Frame {
  readonly what: string;
  readonly tl: Timeline;
  readonly t: number;
  readonly v: View;
  readonly r: Recording;
  readonly teams: FieldTeams;
}

const optsFor = (tl: Timeline, over: Partial<FrameOpts> = {}): FrameOpts => ({
  numbers: Object.fromEntries(tl.marks.map((m, k) => [m.playerId, 1 + (k % 98)])),
  ratings: Object.fromEntries(tl.marks.map((m, k) => [m.playerId, 60 + (k % 39)])),
  labelContent: "rating",
  focused: null,
  markLabels: "all",
  routeAlpha: 0.4,
  textScale: 1,
  ...over,
});

function draw(tl: Timeline, t: number, teams: FieldTeams, over: Partial<FrameOpts> = {}): { v: View; r: Recording } {
  const v = viewOf(L, cameraAt(tl.los, L.visibleYards, templates.field.losFromTop));
  const r = recorder();
  drawFrame(r.g, v, tl, t, optsFor(tl, over), teams);
  return { v, r };
}

const timelineOf = (ev: PlayEvent, human: Team, markPx = L.markPx): Timeline =>
  timeline({ event: ev, runoffSeconds: 0, human: ev.before.possession === human ? "offense" : "defense", ownStart: "lined" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: L.s, markPx, motion });

/** Each game played once for the whole file. Seeds 1 and 2 feed every frame below; seed 5 adds sack standouts (ringed X marks). */
const GAME_SEEDS = [
  [1, "home"],
  [2, "away"],
  [5, "home"],
] as const;
const played = GAME_SEEDS.map(([seed, human]) => ({ seed, human: human as Team, plays: playGame(seed, human as Team) }));

const timelines: { what: string; tl: Timeline }[] = [];
for (const { seed, human, plays: p } of played.slice(0, 2)) {
  for (const ev of p.events.filter((e): e is PlayEvent => e.t === "play")) {
    const tl = timelineOf(ev, human);
    timelines.push({ what: `seed ${seed} ${ev.play.kind} at ${ev.before.spot}`, tl });
  }
  for (const r of p.requests.filter((q) => q.kind === "kickoff").slice(0, 2)) {
    const s = r.state;
    if (s !== null) timelines.push({ what: `seed ${seed} kickoff still`, tl: kickoffFrame({ los: s.spot, humanKicks: s.possession === human, templates, pxPerYard: L.s }) });
  }
}
const calling = callingFrame({ side: "offense", los: 40, firstDown: 50, unit: "shotgun", call: "shortPass", lineups: undefined, counts: personnel.offense["shotgun"] ?? {}, opponentCount: 11, templates, motion, pxPerYard: L.s, markPx: L.markPx, endZoneYards: 10 });
timelines.push({ what: "calling still", tl: calling });

const timesOf = (tl: Timeline): number[] =>
  Number.isFinite(tl.setAt) ? [...new Set([(tl.setAt + tl.snapAt) / 2, tl.snapAt, (tl.snapAt + tl.liveEnd) / 2, tl.total])] : [0];

const frames: Frame[] = [];
for (const [n, teams] of TEAM_SETS)
  for (const { what, tl } of timelines)
    for (const t of timesOf(tl)) {
      const { v, r } = draw(tl, t, teams);
      frames.push({ what: `${n}, ${what}, t ${t.toFixed(0)}`, tl, t, v, r, teams });
    }

const markCenters = (f: Frame): { id: string; side: "O" | "X"; c: Pt }[] =>
  f.tl.marks.map((m) => {
    const p = at(m.keys, f.t);
    return { id: m.playerId, side: m.side, c: [X(f.v, p.x), Y(f.v, p.y)] as Pt };
  });

/** Whether a stroke op is an X (two 2-point subpaths crossing at c). */
const isXAt = (o: Op, c: Pt): boolean =>
  o.subs.length === 2 && o.subs.every((s) => s.pts.length === 2 && Math.hypot((s.pts[0]![0] + s.pts[1]![0]) / 2 - c[0], (s.pts[0]![1] + s.pts[1]![1]) / 2 - c[1]) < 0.5);
const isOAt = (o: Op, c: Pt): boolean => o.subs.length === 1 && o.subs[0]?.round?.full === true && Math.hypot(o.subs[0].round.cx - c[0], o.subs[0].round.cy - c[1]) < 0.01;
const sameGeometry = (a: Op, b: Op): boolean =>
  a.subs.length === b.subs.length && a.subs.every((s, k) => s.pts.length === b.subs[k]?.pts.length && s.pts.every((p, j) => Math.hypot(p[0] - b.subs[k]!.pts[j]![0], p[1] - b.subs[k]!.pts[j]![1]) < 0.01));

/** A recording's 2 px and 5 px strokes, indexed once (the mark checks run over every mark of every frame). */
const strokeIndex = new WeakMap<Recording, { w2: Op[]; w5: Op[] }>();
function strokesBy(r: Recording): { w2: Op[]; w5: Op[] } {
  let x = strokeIndex.get(r);
  if (x === undefined) {
    x = { w2: r.ops.filter((o) => o.op === "stroke" && o.width === 2), w5: r.ops.filter((o) => o.op === "stroke" && o.width === 5) };
    strokeIndex.set(r, x);
  }
  return x;
}

/**
 * How far a mark's drawn shape reaches from its center, measured from what was drawn: the farthest
 * point of its full-strength 5 px outline stroke, plus the stroke's reach past that point (half the
 * width for a round cap or a circle; less for a butt end, more for a square one). Null if no outline.
 */
function outerExtent(r: Recording, c: Pt, side: "O" | "X"): number | null {
  const o = strokesBy(r).w5.find((x) => x.alpha === 1 && (side === "O" ? isOAt(x, c) : isXAt(x, c)));
  if (o === undefined) return null;
  return strokeReach(o, c, side === "O").radial;
}

/** Mark strokes of a frame: any O or X stroke at some mark's center. */
function isMarkStroke(f: Frame, o: Op, centers = markCenters(f)): boolean {
  return o.op === "stroke" && (o.width === 2 || o.width === 5) && centers.some((m) => (m.side === "O" ? isOAt(o, m.c) : isXAt(o, m.c)));
}

describe("DESIGN.md Shading and Palette on the field: flat, tokens only", () => {
  const allowed = new Set([...Object.values(COLOR), ...SWATCHES, ...TEAM_OUTLINE, ...TEAM_END_ZONE].map((s) => s.toUpperCase()));

  it("frames were drawn across both games, kickoffs, the calling still and both team sets", () => {
    expect(frames.length).toBeGreaterThan(400);
  });

  it("no gradient, pattern, image, shadow or filter, on the field or in any frame", () => {
    const all = [field(whole, scene(LIGHT_OFF)), field(whole, scene(DARK_OFF)), ...frames.map((f) => f.r)];
    expect(all.flatMap((r) => r.banned)).toEqual([]);
    expect(all.flatMap((r) => r.nonColorStyles)).toEqual([]);
    expect(all.flatMap((r) => r.effects)).toEqual([]);
  });

  it("every color painted is a palette token or a team color, and the retired offense blue and defense orange appear nowhere", () => {
    const used = new Set<string>();
    for (const r of [field(whole, scene(LIGHT_OFF)), ...frames.map((f) => f.r)]) for (const o of r.ops) used.add(o.style);
    expect([...used].filter((s) => !allowed.has(s))).toEqual([]);
    for (const hex of RETIRED) expect(used.has(hex), hex).toBe(false);
  });

  it("the retired hexes are gone from the app source and styles.css", () => {
    const dir = join(root, "packages/app/src");
    const files = ["styles.css", ...readdirSync(join(dir, "ui")).map((f) => `ui/${f}`), ...readdirSync(join(dir, "engine")).map((f) => `engine/${f}`)];
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8").toUpperCase();
      for (const hex of RETIRED) if (text.includes(hex)) hits.push(`${f}: ${hex}`);
    }
    expect(hits).toEqual([]);
  });
});

// ---------------------------------------------------------------- Shapes

describe("DESIGN.md Shapes: marks", () => {
  it("every O and X is two strokes on one path: the team outline at 5 px first, the team fill at 2 px on top", () => {
    const wrong: string[] = [];
    for (const f of frames) {
      for (const m of markCenters(f)) {
        const team = m.side === "O" ? f.teams.offense : f.teams.defense;
        const at = m.side === "O" ? isOAt : isXAt;
        const idx = strokesBy(f.r);
        const fills = idx.w2.filter((o) => o.style === team.fill.toUpperCase() && at(o, m.c));
        const fill = fills.find((o) => o.alpha === 1) ?? fills[0];
        if (fill === undefined) {
          wrong.push(`${f.what} ${m.side} ${m.id}: no ${team.fill} 2 px stroke`);
          continue;
        }
        const outline = idx.w5.find((o) => o.i < fill.i && sameGeometry(o, fill));
        if (outline === undefined) wrong.push(`${f.what} ${m.side} ${m.id}: no 5 px outline under its fill`);
        else if (outline.style !== team.outline.toUpperCase()) wrong.push(`${f.what} ${m.side} ${m.id}: outline ${outline.style}, team outline ${team.outline}`);
        if (fill.alpha !== 1 || (outline?.alpha ?? 1) !== 1) wrong.push(`${f.what} ${m.side} ${m.id}: mark drawn faint`);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("an O's fill reaches the mark's size and 1.5 px of outline shows each side (14 px mark, 17 px drawn)", () => {
    const wrong: string[] = [];
    for (const f of frames.slice(0, 60)) {
      for (const m of markCenters(f).filter((x) => x.side === "O")) {
        const fill = f.r.ops.find((o) => o.op === "stroke" && o.width === 2 && o.alpha === 1 && isOAt(o, m.c));
        const r = fill?.subs[0]?.round?.rx ?? NaN;
        // fill outer edge = r + 1 = markPx / 2; outline outer edge = r + 2.5 = markPx / 2 + 1.5
        if (!(Math.abs(2 * (r + 1) - f.v.markPx) < 0.05)) wrong.push(`${f.what} ${m.id}: fill ${2 * (r + 1)} px across, mark ${f.v.markPx}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("an X is two crossed strokes", () => {
    const wrong: string[] = [];
    for (const f of frames.slice(0, 60)) {
      for (const m of markCenters(f).filter((x) => x.side === "X")) {
        const fill = f.r.ops.find((o) => o.op === "stroke" && o.width === 2 && o.alpha === 1 && isXAt(o, m.c));
        if (fill === undefined) continue; // reported by the two-stroke test
        const [s1, s2] = fill.subs.map((s) => [s.pts[1]![0] - s.pts[0]![0], s.pts[1]![1] - s.pts[0]![1]]) as [number[], number[]];
        const cross = Math.abs(s1[0]! * s2[1]! - s1[1]! * s2[0]!) / (Math.hypot(s1[0]!, s1[1]!) * Math.hypot(s2[0]!, s2[1]!));
        if (cross < 0.5) wrong.push(`${f.what} ${m.id}: strokes not crossed (sin ${cross.toFixed(2)})`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("the ball: a 7 by 5 px color.ball ellipse, long axis up the field, with a 1.5 px color.line outline", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames) {
      const balls = f.r.ops.filter((o) => o.op === "fill" && o.style === BALL);
      if (balls.length !== 1) {
        wrong.push(`${f.what}: ${balls.length} balls drawn`);
        continue;
      }
      const b = balls[0] as Op;
      const rd = b.subs[0]?.round;
      const k = f.tl.ball.length > 0 ? scaleAt(f.tl.ballScale, f.t) : 1;
      if (k === 1) {
        n++;
        if (rd === undefined || Math.abs(rd.rx * 2 - 5) > 0.01 || Math.abs(rd.ry * 2 - 7) > 0.01) wrong.push(`${f.what}: ball ${rd === undefined ? "not an ellipse" : `${rd.rx * 2} wide by ${rd.ry * 2} tall`}`);
      }
      const ring = f.r.ops.find((o) => o.op === "stroke" && o.style === LINE && o.width === 1.5 && sameGeometry(o, b));
      if (ring === undefined) wrong.push(`${f.what}: no 1.5 px color.line outline on the ball`);
    }
    expect(n).toBeGreaterThan(50);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("drawBall on its own draws the same ball", () => {
    const r = recorder();
    const v = viewOf(L, 50);
    drawBall(r.g, v, 20, 30);
    const fill = r.ops.find((o) => o.op === "fill");
    expect(fill?.style).toBe(BALL);
    expect(fill?.subs[0]?.round?.cx).toBeCloseTo(X(v, 20), 5);
    expect(fill?.subs[0]?.round?.cy).toBeCloseTo(Y(v, 30), 5);
    expect((fill?.subs[0]?.round?.rx ?? 0) * 2).toBeCloseTo(5, 5);
    expect((fill?.subs[0]?.round?.ry ?? 0) * 2).toBeCloseTo(7, 5);
    const outline = r.ops.find((o) => o.op === "stroke");
    expect(outline?.style).toBe(LINE);
    expect(outline?.width).toBe(1.5);
  });

  it("mark labels: font.mono 12 px weight 600, color.line fill over a 3 px color.outlineDark stroke drawn first, round joins", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames) {
      for (const o of f.r.ops.filter((x) => x.op === "fillText" && /^\d+$/.test(x.text ?? ""))) {
        n++;
        const tag = `${f.what} label ${o.text}`;
        if (o.style !== LINE) wrong.push(`${tag}: fill ${o.style}`);
        if (!o.font.includes("IBM Plex Mono") || fontPx(o.font) !== 12 || fontWeight(o.font) !== 600) wrong.push(`${tag}: font ${o.font}`);
        const under = f.r.ops.find((x) => x.op === "strokeText" && x.i < o.i && x.text === o.text && Math.hypot(x.at![0] - o.at![0], x.at![1] - o.at![1]) < 0.01);
        if (under === undefined) wrong.push(`${tag}: no stroke drawn under it`);
        else if (under.style !== OUTLINE_DARK || under.width !== 3 || under.join !== "round") wrong.push(`${tag}: stroke ${under.style} ${under.width} px ${under.join} joins`);
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("mark labels scale with the text-size setting", () => {
    const f = frames.find((x) => x.tl.marks.length >= 22 && Number.isFinite(x.tl.setAt));
    const { r } = draw(f!.tl, f!.tl.snapAt, LIGHT_OFF, { textScale: 1.5 });
    const labels = r.ops.filter((x) => x.op === "fillText" && /^\d+$/.test(x.text ?? ""));
    expect(labels.length).toBeGreaterThan(0);
    for (const o of labels) expect(fontPx(o.font)).toBe(18);
  });

  // DESIGN.md mark.label: under an O, above an X; the one exception is mark labels "all" with marks
  // 20 px or wider, where the label is centered inside the mark in the same style.
  it.each([
    [1920, 1080, "all", "inside"],
    [1920, 1080, "involved", "off"],
    [1280, 720, "all", "off"],
    [1280, 720, "involved", "off"],
  ] as const)("%ix%i, mark labels '%s': labels drawn %s the mark", (w, h, mode, where) => {
    const lay = layoutFor(w, h, templates.field);
    expect(lay.markPx >= 20, `markPx ${lay.markPx}`).toBe(w === 1920);
    const wrong: string[] = [];
    let n = 0;
    for (const { what, tl } of timelines.filter((x) => Number.isFinite(x.tl.setAt)).slice(0, 20)) {
      const tSet = (tl.setAt + tl.snapAt) / 2;
      const v = viewOf(lay, cameraAt(tl.los, lay.visibleYards, templates.field.losFromTop));
      const r = recorder();
      drawFrame(r.g, v, tl, tSet, optsFor(tl, { markLabels: mode }), LIGHT_OFF);
      for (const o of r.ops.filter((x) => x.op === "fillText" && /^\d+$/.test(x.text ?? ""))) {
        n++;
        const [cx, cy] = textCenter(o);
        const dists = tl.marks.map((m) => {
          const p = at(m.keys, tSet);
          return { m, d: Math.hypot(X(v, p.x) - cx, Y(v, p.y) - cy) };
        });
        const near = dists.reduce((a, b) => (b.d < a.d ? b : a));
        if (where === "inside" && near.d > 1) wrong.push(`${what}: label ${o.text} ${near.d.toFixed(1)} px from the nearest mark's center`);
        if (where === "off" && near.d < v.markPx / 2) wrong.push(`${what}: label ${o.text} drawn on ${near.m.side} ${near.m.playerId}`);
        // same style either way
        const under = r.ops.find((x) => x.op === "strokeText" && x.i < o.i && x.text === o.text && Math.hypot(x.at![0] - o.at![0], x.at![1] - o.at![1]) < 0.01);
        if (o.style !== LINE || !o.font.includes("IBM Plex Mono") || fontPx(o.font) !== 12 || fontWeight(o.font) !== 600 || under?.style !== OUTLINE_DARK || under.width !== 3) wrong.push(`${what}: label ${o.text} style ${o.style} ${o.font} / ${under?.style} ${under?.width}`);
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  // DESIGN.md mark.label: "2 px gap from the mark's outline (from the ring's outer edge when the mark
  // is ringed)". Measured from each shape as drawn at 14 px: a label under an O or above an X clears
  // the outline's vertical reach; a ring clears the outline's radial reach by 6 px and is 2 px wide.
  const setTl = timelines.find((x) => Number.isFinite(x.tl.setAt) && x.tl.marks.some((m) => m.side === "O") && x.tl.marks.some((m) => m.side === "X"))!.tl;
  const reachO = drawnReach(setTl, "O", 14);
  const reachX = drawnReach(setTl, "X", 14);

  it("a mark label sits 2 px from the mark's outline: under an O, above an X", () => {
    expect(reachO.vertical).toBeCloseTo(8.5, 6); // DESIGN.md: 1.5 px of outline past a 14 px O
    const mk = (id: string, x: number, side: "O" | "X"): MarkPx => ({ id, side, x, y: 100, ringed: false, named: false, number: 77, show: true });
    const [o, x] = placeNumbers([mk("o", 100, "O"), mk("x", 300, "X")], 14, 12);
    expect((o?.y ?? 0) - (o?.h ?? 0) / 2).toBeCloseTo(100 + reachO.vertical + 2, 1);
    expect((x?.y ?? 0) + (x?.h ?? 0) / 2).toBeCloseTo(100 - reachX.vertical - 2, 1);
  });

  it("a ringed mark's label sits 2 px past the ring's outer edge", () => {
    const mk = (id: string, x: number, side: "O" | "X"): MarkPx => ({ id, side, x, y: 100, ringed: true, named: true, number: 77, show: true });
    const [o, x] = placeNumbers([mk("o", 100, "O"), mk("x", 300, "X")], 14, 12);
    expect((o?.y ?? 0) - (o?.h ?? 0) / 2).toBeCloseTo(100 + reachO.radial + 6 + 2 + 2, 1);
    expect((x?.y ?? 0) + (x?.h ?? 0) / 2).toBeCloseTo(100 - reachX.radial - 6 - 2 - 2, 1);
  });

  it("ball-carrier ring: 2 px color.line, its inner edge 6 px outside the mark's outline, on the ringed marks only", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames) {
      const centers = markCenters(f);
      const markPath = f.v.markPx / 2 - 1; // an O's path radius (its fill reaches markPx / 2)
      const ringed = new Set<string>();
      const want = f.t >= f.tl.liveEnd ? new Set(f.tl.rings) : new Set<string>();
      // A ring: a full white circle on a mark's center, larger than the mark (a dark-tier team's 5 px
      // white outline is a full white circle at the mark's path radius; the ball's outline is smaller).
      for (const o of f.r.ops.filter((x) => x.op === "stroke" && x.style === LINE && x.subs.length === 1 && x.subs[0]?.round?.full === true)) {
        const rd = o.subs[0]!.round!;
        if (rd.rx <= markPath + 0.05) continue;
        // Marks can share a center (a tackle): credit the ring to the ringed one if there is one.
        const at0 = centers.filter((c) => Math.hypot(c.c[0] - rd.cx, c.c[1] - rd.cy) < 0.5);
        const m = at0.find((c) => want.has(c.id)) ?? at0[0];
        if (m === undefined) continue;
        n++;
        ringed.add(m.id);
        if (o.width !== 2) wrong.push(`${f.what} ring on ${m.id}: ${o.width} px`);
        const edge = outerExtent(f.r, m.c, m.side);
        const gap = edge === null ? NaN : rd.rx - o.width / 2 - edge;
        if (!(Math.abs(gap - 6) <= 0.25)) wrong.push(`${f.what} ring on ${m.side} ${m.id}: inner edge ${gap.toFixed(2)} px past the outline's outer reach`);
      }
      for (const id of want) if (!ringed.has(id)) wrong.push(`${f.what}: ${id} should be ringed`);
      for (const id of ringed) if (!want.has(id)) wrong.push(`${f.what}: ${id} ringed but not in the timeline's rings`);
    }
    expect(n).toBeGreaterThan(50);
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe("DESIGN.md Shapes: the ring's 6 px gap past the outline, for O and X, at two mark sizes", () => {
  // The ring is a circle; an X's outline reaches farther than an O's (its arm tips plus the cap), so
  // the gap is measured from each mark's own drawn outline, not from markPx / 2 + 1.5.
  it.each([14, 20])("%i px marks: every ring's inner edge sits 6 px past its mark's outline, O and X", (markPx) => {
    const wrong: string[] = [];
    const seen = { O: 0, X: 0 };
    for (const { seed, human, plays: p } of played) {
      for (const ev of p.events.filter((e): e is PlayEvent => e.t === "play")) {
        const tl = timelineOf(ev, human, markPx);
        if (tl.rings.length === 0) continue;
        const v: View = { ...viewOf(L, cameraAt(tl.los, L.visibleYards, templates.field.losFromTop)), markPx };
        const r = recorder();
        drawFrame(r.g, v, tl, tl.total, optsFor(tl), LIGHT_OFF);
        for (const id of new Set(tl.rings)) {
          const mk = tl.marks.find((m) => m.playerId === id);
          if (mk === undefined) continue;
          const q = at(mk.keys, tl.total);
          const c: Pt = [X(v, q.x), Y(v, q.y)];
          const ring = r.ops.find((o) => o.op === "stroke" && o.style === LINE && o.subs.length === 1 && o.subs[0]?.round?.full === true && o.subs[0].round.rx > markPx / 2 && Math.hypot(o.subs[0].round.cx - c[0], o.subs[0].round.cy - c[1]) < 0.5);
          const edge = outerExtent(r, c, mk.side);
          if (ring === undefined || edge === null) {
            wrong.push(`seed ${seed} ${ev.play.kind}: ${mk.side} ${id} ${ring === undefined ? "has no ring" : "has no outline"}`);
            continue;
          }
          seen[mk.side]++;
          const gap = ring.subs[0]!.round!.rx - ring.width / 2 - edge;
          if (Math.abs(gap - 6) > 0.25) wrong.push(`seed ${seed} ${ev.play.kind}: ${mk.side} ${id} ring inner edge ${gap.toFixed(2)} px past an outline reaching ${edge.toFixed(2)} px`);
        }
      }
    }
    expect(seen.O).toBeGreaterThan(10);
    expect(seen.X).toBeGreaterThan(0);
    expect(wrong.slice(0, 6)).toEqual([]);
  });
});

describe("DESIGN.md Shapes: play paths", () => {
  /** Path strokes of a frame: team-colored or ball strokes that are not marks. */
  function pathStrokes(f: Frame): { route: Op[]; ball: Op[] } {
    const centers = markCenters(f);
    const teamStyles = new Set([f.teams.offense.fill, f.teams.offense.outline, f.teams.defense.fill, f.teams.defense.outline].map((s) => s.toUpperCase()));
    const route: Op[] = [];
    const ball: Op[] = [];
    for (const o of f.r.ops) {
      if (o.op !== "stroke" || isMarkStroke(f, o, centers)) continue;
      if (o.style === LINE && o.width === 2 && o.dash.length > 0) ball.push(o);
      else if ((o.width === 2 || o.width === 5) && teamStyles.has(o.style) && o.subs.every((s) => s.round === undefined)) route.push(o);
    }
    return { route, ball };
  }

  it("every path: its team's fill at 2 px over its team's outline color at 5 px; offense solid, defense dashed 6 4 with the outline dashed to match", () => {
    const wrong: string[] = [];
    let off = 0;
    let def = 0;
    for (const f of frames.filter((x) => x.t === x.tl.total)) {
      const { route } = pathStrokes(f);
      for (const o of route.filter((x) => x.width === 2)) {
        const team = o.style === f.teams.offense.fill.toUpperCase() ? "offense" : o.style === f.teams.defense.fill.toUpperCase() ? "defense" : null;
        if (team === null) continue;
        if (team === "offense") off++;
        else def++;
        const tc = f.teams[team];
        const wantDash = team === "offense" ? [] : [6, 4];
        if (JSON.stringify(o.dash) !== JSON.stringify(wantDash)) wrong.push(`${f.what}: ${team} path dash [${o.dash}]`);
        const outline = f.r.ops.find((x) => x.op === "stroke" && x.i < o.i && x.width === 5 && sameGeometry(x, o));
        if (outline === undefined) wrong.push(`${f.what}: ${team} path with no 5 px outline under it`);
        else {
          if (outline.style !== tc.outline.toUpperCase()) wrong.push(`${f.what}: ${team} path outline ${outline.style}, want ${tc.outline}`);
          if (JSON.stringify(outline.dash) !== JSON.stringify(wantDash)) wrong.push(`${f.what}: ${team} path outline dash [${outline.dash}]`);
        }
      }
    }
    expect(off).toBeGreaterThan(100);
    expect(def).toBeGreaterThan(100);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("every dashed stroke keeps its gaps open: defense path and zone-edge outlines don't close them with round or square caps", () => {
    // DESIGN.md: "Defense paths dashed (6, 4), the outline dashed to match"; zone edges dashed with
    // the team's outline. A round or square cap adds half the line width to each end of every dash,
    // so a dashed stroke's gap stays open only if gap > width with those caps.
    const wrong: string[] = [];
    let outlines = 0;
    let zones = 0;
    for (const f of frames) {
      for (const o of f.r.ops.filter((x) => (x.op === "stroke" || x.op === "strokeRect") && x.dash.length > 0)) {
        if (o.width === 5) outlines++;
        if (o.op === "strokeRect" && o.width === 5) zones++;
        const grow = o.cap === "round" || o.cap === "square" ? o.width : 0;
        const gaps = o.dash.filter((_d, k) => k % 2 === 1);
        const shut = gaps.filter((gp) => gp - grow <= 0);
        if (shut.length > 0) wrong.push(`${f.what}: ${o.op} ${o.style} ${o.width} px dash [${o.dash}] cap ${o.cap}: gaps closed`);
      }
    }
    expect(outlines).toBeGreaterThan(100);
    expect(zones).toBeGreaterThan(0);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("the ball path: dotted color.line, 2 px (dot 2, gap 5), drawn above the routes", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames.filter((x) => x.t === x.tl.total)) {
      const { route, ball } = pathStrokes(f);
      for (const b of ball) {
        n++;
        if (JSON.stringify(b.dash) !== "[2,5]") wrong.push(`${f.what}: ball path dash [${b.dash}]`);
        const above = route.filter((o) => o.i > b.i);
        if (above.length > 0) wrong.push(`${f.what}: ${above.length} route strokes drawn over the ball path`);
      }
    }
    expect(n).toBeGreaterThan(10);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("pre-snap the routes are drawn faint, outline included (the route opacity), and full strength after the whistle", () => {
    const wrong: string[] = [];
    let faint = 0;
    for (const f of frames) {
      const pre = Number.isFinite(f.tl.setAt) ? f.t < f.tl.snapAt : true;
      const { route } = pathStrokes(f);
      for (const o of route) {
        if (pre) {
          faint++;
          if (Math.abs(o.alpha - 0.4) > 1e-6) wrong.push(`${f.what}: pre-snap ${o.width} px path at alpha ${o.alpha}`);
        } else if (f.t === f.tl.total && o.alpha !== 1) wrong.push(`${f.what}: path after the whistle at alpha ${o.alpha}`);
      }
    }
    expect(faint).toBeGreaterThan(0);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});

// ---------------------------------------------------------------- Motion

describe("DESIGN.md Motion: ball on top, markers and on-field text", () => {
  it("the ball is always drawn, on top of marks and labels", () => {
    const wrong: string[] = [];
    for (const f of frames) {
      const ball = f.r.ops.find((o) => o.op === "fill" && o.style === BALL);
      if (ball === undefined) {
        wrong.push(`${f.what}: no ball`);
        continue;
      }
      const centers = markCenters(f);
      const over = f.r.ops.filter((o) => o.i > ball.i && (isMarkStroke(f, o, centers) || ((o.op === "fillText" || o.op === "strokeText") && /^\d+$/.test(o.text ?? ""))));
      if (over.length > 0) wrong.push(`${f.what}: ${over.length} mark or label ops over the ball`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  const shown = (f: Frame, text: string): boolean => f.tl.labels.concat(f.tl.flags).some((l) => l.text === text && f.t >= l.t);

  it("flag: a 12 px color.signal square with a 2 px color.outlineDark outline, and 'Flag' in font.ui 14 px color.line over a 3 px outlineDark stroke", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames.filter((x) => x.tl.flags.length > 0 && x.t === x.tl.total)) {
      n++;
      const sq = f.r.ops.find((o) => o.op === "fillRect" && o.style === SIGNAL);
      const rect = sq?.subs[0]?.rect;
      if (rect === undefined || Math.abs(rect.w - 12) > 0.01 || Math.abs(rect.h - 12) > 0.01) wrong.push(`${f.what}: flag square ${rect === undefined ? "missing" : `${rect.w}x${rect.h}`}`);
      else {
        const edge = f.r.ops.find((o) => o.op === "strokeRect" && o.style === OUTLINE_DARK && o.width === 2 && JSON.stringify(o.subs[0]?.rect) === JSON.stringify(rect));
        if (edge === undefined) wrong.push(`${f.what}: flag square without its 2 px outlineDark outline`);
      }
      const text = f.r.ops.find((o) => o.op === "fillText" && o.text === "Flag");
      if (text === undefined || text.style !== LINE || !text.font.includes("Atkinson Hyperlegible") || fontPx(text.font) !== 14) wrong.push(`${f.what}: Flag text ${text?.style} ${text?.font}`);
      else {
        const st = f.r.ops.find((o) => o.op === "strokeText" && o.text === "Flag" && o.i < text.i);
        if (st === undefined || st.style !== OUTLINE_DARK || st.width !== 3) wrong.push(`${f.what}: Flag text stroke ${st?.style} ${st?.width}`);
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("score and turnover text ('Touchdown', 'Interception', a fumble): font.display 700, 18 px or more, color.chalk in a flat color.panel box", () => {
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const f of frames.filter((x) => x.t === x.tl.total)) {
      for (const l of f.tl.labels.filter((x) => x.source === "after.score" || x.source === "turnover" || x.source.startsWith("participants.fumbleRecoverer"))) {
        if (!shown(f, l.text)) continue;
        seen.add(l.source);
        const o = f.r.ops.find((x) => x.op === "fillText" && x.text === l.text);
        if (o === undefined) {
          wrong.push(`${f.what}: ${l.text} not drawn`);
          continue;
        }
        if (o.style !== CHALK || !o.font.includes("Barlow Condensed") || fontWeight(o.font) !== 700 || fontPx(o.font) < 18) wrong.push(`${f.what}: ${l.text} ${o.style} ${o.font}`);
        const [cx, cy] = textCenter(o);
        const box = paintAt(f.r.ops, cx, cy, o.i);
        if (box?.style !== PANEL) wrong.push(`${f.what}: ${l.text} on ${box?.style}, not a panel box`);
      }
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(["after.score", "turnover"]));
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("standout: the ring plus 'Standout' by the mark in the flag's text style (font.ui 14 px, color.line over a 3 px outlineDark stroke)", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const f of frames.filter((x) => x.t === x.tl.total && x.tl.labels.some((l) => l.source === "standout"))) {
      n++;
      const o = f.r.ops.find((x) => x.op === "fillText" && x.text === "Standout");
      if (o === undefined) {
        wrong.push(`${f.what}: Standout not drawn`);
        continue;
      }
      if (o.style !== LINE || !o.font.includes("Atkinson Hyperlegible") || fontPx(o.font) !== 14) wrong.push(`${f.what}: Standout text ${o.style} ${o.font}`);
      const st = f.r.ops.find((x) => x.op === "strokeText" && x.text === "Standout" && x.i < o.i);
      if (st === undefined || st.style !== OUTLINE_DARK || st.width !== 3) wrong.push(`${f.what}: Standout text stroke ${st === undefined ? "missing" : `${st.style} ${st.width}`}`);
    }
    expect(n).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  // DESIGN.md fx.standout: "the ball-carrier ring plus the text 'Standout' by the mark". By the mark
  // where it is when the text is drawn, clear of the ring and of the mark's own label. "By" is read
  // here as: the text's box comes within 14 px (one line of the 14 px text) of the ring's outer edge.
  it("standout: 'Standout' sits by the standout player's mark where it is at that moment, clear of its ring and its label", () => {
    type Box = { x0: number; x1: number; y0: number; y1: number };
    const boxOf = (o: Op): Box => {
      const px = fontPx(o.font);
      const w = (o.text ?? "").length * px * 0.6;
      const [x, y] = o.at as Pt;
      const x0 = o.align === "center" ? x - w / 2 : o.align === "right" || o.align === "end" ? x - w : x;
      const y0 = o.baseline === "middle" ? y - px / 2 : o.baseline === "bottom" || o.baseline === "ideographic" ? y - px : o.baseline === "top" || o.baseline === "hanging" ? y : y - 0.8 * px;
      const pad = 1.5; // half the 3 px stroke
      return { x0: x0 - pad, x1: x0 + w + pad, y0: y0 - pad, y1: y0 + px + pad };
    };
    const distTo = (b: Box, c: Pt): number => Math.hypot(Math.max(b.x0 - c[0], 0, c[0] - b.x1), Math.max(b.y0 - c[1], 0, c[1] - b.y1));
    const overlap = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const wrong: string[] = [];
    let moved = 0;
    let checked = 0;
    for (const { seed, human, plays: p } of played) {
      for (const ev of p.events.filter((e): e is PlayEvent => e.t === "play" && (e as { standout?: unknown }).standout != null)) {
        const who = (ev as unknown as { standout: { player: string } }).standout.player;
        const tl = timelineOf(ev, human);
        const label = tl.labels.find((l) => l.source === "standout");
        const mk = tl.marks.find((m) => m.playerId === who);
        if (label === undefined || mk === undefined) {
          wrong.push(`seed ${seed} ${ev.play.kind}: standout ${who} ${label === undefined ? "has no label" : "has no mark"}`);
          continue;
        }
        const a0 = at(mk.keys, tl.snapAt);
        const a1 = at(mk.keys, tl.total);
        if (Math.hypot(a1.x - a0.x, a1.y - a0.y) > 1) moved++;
        const opts = optsFor(tl, { markLabels: "involved" });
        for (const t of [...new Set([label.t, (label.t + tl.total) / 2, tl.total])]) {
          const v = viewOf(L, cameraAt(tl.los, L.visibleYards, templates.field.losFromTop));
          const r = recorder();
          drawFrame(r.g, v, tl, t, opts, LIGHT_OFF);
          const tag = `seed ${seed} ${ev.play.kind} ${mk.side} ${who} t ${t.toFixed(0)}`;
          const text = r.ops.find((o) => o.op === "fillText" && o.text === "Standout");
          if (text === undefined) {
            wrong.push(`${tag}: no Standout text`);
            continue;
          }
          checked++;
          const q = at(mk.keys, t);
          const c: Pt = [X(v, q.x), Y(v, q.y)];
          const box = boxOf(text);
          const ring = r.ops.find((o) => o.op === "stroke" && o.style === LINE && o.subs.length === 1 && o.subs[0]?.round?.full === true && o.subs[0].round.rx > v.markPx / 2 && Math.hypot(o.subs[0].round.cx - c[0], o.subs[0].round.cy - c[1]) < 0.5);
          if (ring === undefined) {
            wrong.push(`${tag}: no ring on the standout's mark`);
            continue;
          }
          const ringOuter = ring.subs[0]!.round!.rx + ring.width / 2;
          const d = distTo(box, c);
          if (d <= ringOuter) wrong.push(`${tag}: text box ${d.toFixed(1)} px from the mark's center, inside the ring (${ringOuter.toFixed(1)})`);
          if (d > ringOuter + 14) wrong.push(`${tag}: text box ${d.toFixed(1)} px from the mark's center, not by it (ring edge ${ringOuter.toFixed(1)})`);
          const want = String(opts.ratings[who]);
          const own = r.ops.filter((o) => o.op === "fillText" && o.text === want).sort((x, y) => Math.hypot(x.at![0] - c[0], x.at![1] - c[1]) - Math.hypot(y.at![0] - c[0], y.at![1] - c[1]))[0];
          if (own !== undefined && Math.hypot(own.at![0] - c[0], own.at![1] - c[1]) < 3 * v.markPx && overlap(box, boxOf(own))) wrong.push(`${tag}: text overlaps the mark's label ${want}`);
        }
      }
    }
    expect(moved).toBeGreaterThan(0);
    expect(checked).toBeGreaterThan(5);
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it("huddle label: 'Huddle' in font.ui 14 px, color.line over a 3 px color.outlineDark stroke", () => {
    const f = frames.find((x) => x.tl === calling);
    const o = f?.r.ops.find((x) => x.op === "fillText" && x.text === "Huddle");
    expect(o).toBeDefined();
    expect(o?.style).toBe(LINE);
    expect(o?.font).toContain("Atkinson Hyperlegible");
    expect(fontPx(o?.font ?? "")).toBe(14);
    const st = f?.r.ops.find((x) => x.op === "strokeText" && x.text === "Huddle" && x.i < (o?.i ?? 0));
    expect(st?.style).toBe(OUTLINE_DARK);
    expect(st?.width).toBe(3);
  });
});

// ---------------------------------------------------------------- HUD (styles.css)

describe("DESIGN.md HUD: styles.css", () => {
  const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: { sel: string[]; decl: Record<string, string> }[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl: Record<string, string> = {};
    for (const d of (m[2] ?? "").split(";")) {
      const k = d.indexOf(":");
      if (k > 0) decl[d.slice(0, k).trim()] = d.slice(k + 1).trim();
    }
    rules.push({ sel: (m[1] ?? "").split(",").map((s) => s.trim().replace(/\s+/g, " ")), decl });
  }
  const vars: Record<string, string> = {};
  for (const r of rules.filter((x) => x.sel.includes(":root"))) for (const [k, v] of Object.entries(r.decl)) if (k.startsWith("--")) vars[k] = v;
  const resolve = (v: string | undefined): string | undefined => v?.replace(/var\((--[\w-]+)\)/g, (_m, n: string) => vars[n] ?? `?${n}`).toUpperCase();
  /** The value the last rule naming exactly this selector gives the property. */
  const prop = (sel: string, p: string): string | undefined => {
    let out: string | undefined;
    for (const r of rules) if (r.sel.includes(sel) && p in r.decl) out = r.decl[p];
    return resolve(out);
  };

  it("the CSS tokens mirror the palette", () => {
    const want: Record<string, string> = { "--turf": TURF, "--turf-stripe": TURF_STRIPE, "--sideline": SIDELINE, "--line": LINE, "--hash": HASH, "--outline-dark": OUTLINE_DARK, "--ball": BALL, "--panel": PANEL, "--panel-raise": "#1B3260", "--gold": "#FFCB3D", "--chalk": CHALK, "--chalk-soft": "#A9B3B8", "--signal": SIGNAL, "--paper": "#F5F2E8", "--paper-shade": "#E6E0CF", "--ink": "#22272B", "--ink-soft": "#4F565B" };
    for (const [k, hex] of Object.entries(want)) expect(vars[k]?.toUpperCase(), k).toBe(hex);
  });

  it("highlighted and hovered menu rows: flat gold fill, ink text, notes in inkSoft, key chip outline ink", () => {
    for (const s of [".row.hl", ".row:hover"]) {
      expect(prop(s, "background") ?? prop(s, "background-color"), s).toBe("#FFCB3D");
      expect(prop(s, "color"), s).toBe("#22272B");
      expect(prop(`${s} .note`, "color"), `${s} .note`).toBe("#4F565B");
      expect(prop(`${s} .key`, "border-color"), `${s} .key`).toBe("#22272B");
    }
  });

  it("keyboard focus: a 2 px chalk ring outside the row", () => {
    expect(prop(".row:focus-visible", "outline")).toBe("2PX SOLID #F5F2E8");
    expect(Number.parseFloat(prop(".row:focus-visible", "outline-offset") ?? "-1")).toBeGreaterThanOrEqual(0);
  });

  it("off rows: chalkSoft text and the reason, never opacity alone", () => {
    expect(prop(".row.off", "color")).toBe("#A9B3B8");
    expect(prop(".row.off .reason", "color")).toBe("#A9B3B8");
    const fade = rules.filter((r) => r.sel.some((s) => s.startsWith(".row")) && "opacity" in r.decl);
    expect(fade.map((r) => r.sel.join(", "))).toEqual([]);
  });

  it("top bar: navy with a 2 px gold rule along its bottom edge", () => {
    expect(prop(".top-bar", "background") ?? prop(".top-bar", "background-color")).toBe(PANEL);
    expect(prop(".top-bar", "border-bottom")).toBe("2PX SOLID #FFCB3D");
  });

  it("top bar text: abbreviation font.display 700 20 px chalk, score font.display 700 32 px, the score the largest text in the bar", () => {
    expect(prop(".top-bar .name", "font-family")).toBe(resolve("var(--font-display)"));
    expect(resolve("var(--font-display)")).toContain("BARLOW CONDENSED");
    expect(prop(".top-bar .name", "font-weight")).toBe("700");
    expect(prop(".top-bar .name", "font-size")).toMatch(/^CALC\(20PX/);
    expect(prop(".top-bar", "color")).toBe(CHALK);
    expect(prop(".top-bar .score", "font-family")).toBe(resolve("var(--font-display)"));
    expect(prop(".top-bar .score", "font-weight")).toBe("700");
    expect(prop(".top-bar .score", "font-size")).toMatch(/^CALC\(32PX/);
    const sizes = rules.filter((r) => r.sel.some((s) => s.startsWith(".top-bar") || s === ".clock") && !r.sel.includes(".top-bar .score") && "font-size" in r.decl).map((r) => Number(/(\d+(?:\.\d+)?)px/.exec(r.decl["font-size"] ?? "")?.[1] ?? 0));
    expect(Math.max(...sizes)).toBeLessThan(32);
  });

  it("the clock turns signal under 2:00", () => {
    expect(prop(".clock.late", "color")).toBe(SIGNAL);
  });

  it("team swatch: a 14 px square with a 1 px chalkSoft outline", () => {
    expect(prop(".swatch", "width")).toBe("14PX");
    expect(prop(".swatch", "height")).toBe("14PX");
    expect(prop(".swatch", "border-radius")).toBeUndefined();
    expect(prop(".swatch", "outline")).toBe("1PX SOLID #A9B3B8");
  });

  it("flat: no gradients, shadows or glows anywhere in styles.css", () => {
    const bad = rules.flatMap((r) => Object.entries(r.decl).filter(([k, v]) => /gradient\(/i.test(v) || (/(^|-)shadow$/.test(k) && v !== "none") || /drop-shadow|blur\(/i.test(v)).map(([k, v]) => `${r.sel.join(", ")} { ${k}: ${v} }`));
    expect(bad).toEqual([]);
  });
});
