// Spec tests for docs/specs/m2-usability-pass.md (P1, U1 to U9), written from the spec's
// acceptance criteria (AC 1 to 13) by test-writer. Expected values come from the spec and
// DESIGN.md, not from the implementation: the contrast figures and the swatch table are typed in
// from the spec, and the swatch rule is re-implemented here from its words.
// The animator and key-repeat fixes are in usability-pass-animator.spec.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Catalog } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { huddleSpots } from "../src/ui/art";
import { drawField, drawFrame, HUDDLE_LABEL, viewOf, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor } from "../src/ui/layout";
import { labelWidth, placeNumbers, type MarkPx } from "../src/ui/marks";
import { breadcrumb, openMenu, press, title, type MenuData, type MenuKey, type MenuState } from "../src/ui/menu";
import { MID_X } from "../src/ui/motion";
import { contrast, overlayBackground, placeOverlay, rgbOf, type Guard } from "../src/ui/overlay";
import { callingFrame, kickoffFrame } from "../src/ui/presnap";
import { settingsScreen, titleScreen } from "../src/ui/screens";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../src/ui/storage";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { catalogLabels } from "../src/ui/text";
import { at, timeline } from "../src/ui/timeline";
import { COLOR, FONT_MONO, FONT_UI, matchupColors, matchupSwatches, SWATCH_FAMILY, SWATCH_MIN_RATIO, SWATCHES, TEAM_END_ZONE, TEAM_OUTLINE } from "../src/ui/tokens";
import { COMPLETE, KICKOFF_RETURN } from "./fixtures";
import { playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motionJson = read("data/ui/motion.json") as { huddle: { offenseBehind: number; defensePast: number; markGapPx: number } };
const motion = parseMotion(motionJson);
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string>; offense: Record<string, Record<string, number>> };
const c = (a: string, b: string): number => contrast(rgbOf(a), rgbOf(b));

// ---------------------------------------------------------------- a recording canvas context

interface Fill {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly style: string;
}
interface Text {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly style: string;
  readonly font: string;
  readonly align: string;
  readonly baseline: string;
}

/** A strokeText call: the stroke drawn under on-field text (DESIGN.md: white text, dark stroke drawn first). */
interface StrokeText {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly style: string;
  readonly width: number;
  /** How many fillText calls came before it. */
  readonly beforeFill: number;
}

function recorder(): { g: CanvasRenderingContext2D; fills: Fill[]; texts: Text[]; strokes: StrokeText[] } {
  const fills: Fill[] = [];
  const texts: Text[] = [];
  const strokes: StrokeText[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, font: "10px sans-serif", globalAlpha: 1, textAlign: "start", textBaseline: "alphabetic" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "fillRect") return (x: number, y: number, w: number, h: number) => fills.push({ x, y, w, h, style: String(target["fillStyle"]) });
      if (prop === "strokeText") return (text: string, x: number, y: number) => strokes.push({ text, x, y, style: String(target["strokeStyle"]), width: Number(target["lineWidth"]), beforeFill: texts.length });
      if (prop === "fillText") return (text: string, x: number, y: number) => texts.push({ text, x, y, style: String(target["fillStyle"]), font: String(target["font"]), align: String(target["textAlign"]), baseline: String(target["textBaseline"]) });
      if (prop === "getLineDash") return () => [];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, fills, texts, strokes };
}

/** The color the last fillRect covering (x, y) painted. */
function paintedAt(fills: readonly Fill[], x: number, y: number): string | undefined {
  let out: string | undefined;
  for (const f of fills) {
    const [x0, x1] = [Math.min(f.x, f.x + f.w), Math.max(f.x, f.x + f.w)];
    const [y0, y1] = [Math.min(f.y, f.y + f.h), Math.max(f.y, f.y + f.h)];
    if (x >= x0 && x < x1 && y >= y0 && y < y1) out = f.style;
  }
  return out;
}

const L1280 = layoutFor(1280, 720, templates.field);
const scene = { los: 40, firstDown: null, bottomName: "Bears", topName: "Lions", endZoneYards: 10 };
const frameOpts = (over: Partial<FrameOpts> = {}): FrameOpts => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "all", routeAlpha: 1, textScale: 1, ...over });
const viewAt = (los: number) => viewOf(L1280, cameraAt(los, L1280.visibleYards, templates.field.losFromTop));

// ---------------------------------------------------------------- AC 1, 2: contrast

// DESIGN.md Palette ("Stadium grass", 2026-11-15), typed in from its token table.
const TOKENS: Readonly<Record<string, string>> = {
  turf: "#3C6A3C",
  turfStripe: "#4B7849",
  sideline: "#3C6A3C",
  line: "#F5F7F2",
  hash: "#D5E0D2",
  outlineDark: "#0A0D0B",
  ball: "#7A4A1E",
  panel: "#0F1E3D",
  panelRaise: "#1B3260",
  gold: "#FFCB3D",
  chalk: "#F5F2E8",
  chalkSoft: "#A9B3B8",
  signal: "#FFCB3D",
  paper: "#F5F2E8",
  paperShade: "#E6E0CF",
  ink: "#22272B",
  inkSoft: "#4F565B",
};

// DESIGN.md Team colors, typed in: [slot, fill, family, tier, outline, end zone, fill L, fill vs
// outline, fill vs light stripe, fill vs dark stripe, swatch on panel, white on end zone, dark on end zone].
type TeamRow = readonly [number, string, string, "light" | "dark", string, string, number, number, number, number, number, number, number];
const TEAM_TABLE: readonly TeamRow[] = [
  [0, "#F29A2E", "orange", "light", "#0A0D0B", "#B85A1E", 0.422, 8.78, 2.31, 2.84, 7.41, 4.31, 4.2],
  [1, "#C62F2F", "red", "dark", "#F5F7F2", "#CC4A3C", 0.142, 5.06, 1.06, 1.16, 3.02, 4.22, 4.29],
  [2, "#3263D2", "blue", "dark", "#F5F7F2", "#3263D2", 0.143, 5.06, 1.06, 1.16, 3.02, 5.06, 3.58],
  [3, "#C3CCD3", "neutral", "light", "#0A0D0B", "#5E6B78", 0.595, 11.99, 3.16, 3.89, 10.13, 5.06, 3.58],
  [4, "#1D1E22", "neutral", "dark", "#F5F7F2", "#62666C", 0.013, 15.44, 3.24, 2.63, 1.01, 5.35, 3.38],
  [5, "#7A4EBA", "purple", "dark", "#F5F7F2", "#7A4EBA", 0.131, 5.37, 1.13, 1.09, 2.85, 5.37, 3.37],
  [6, "#B99BE8", "purple", "light", "#0A0D0B", "#7656B0", 0.396, 8.29, 2.18, 2.69, 7.0, 5.22, 3.47],
  [7, "#45A8E6", "blue", "light", "#0A0D0B", "#1F6FA8", 0.35, 7.44, 1.96, 2.41, 6.28, 5.0, 3.62],
];

/** WCAG relative luminance of a hex (DESIGN.md Colorblind simulation, step 1 and 3, no simulation). */
const lumOf = (hex: string): number => {
  const [r, g, b] = rgbOf(hex).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** A value at DESIGN.md's printed precision (two decimals), for its "between" and "or more" claims. */

describe("AC 1: every contrast figure in the spec and DESIGN.md, recomputed from the hex values", () => {
  it.each(Object.entries(TOKENS))("COLOR.%s is %s", (k, hex) => {
    expect((COLOR as Record<string, string>)[k]?.toUpperCase()).toBe(hex);
  });

  it("offense and defense colors are retired", () => {
    expect(Object.keys(COLOR)).not.toContain("offense");
    expect(Object.keys(COLOR)).not.toContain("defense");
  });

  // [label, a, b, figure as printed in DESIGN.md Contrast checks]
  const FIGURES: readonly [string, string, string, number][] = [
    ["line on turf, light stripe", COLOR.line, COLOR.turfStripe, 4.77],
    ["line on turf, dark stripe", COLOR.line, COLOR.turf, 5.87],
    ["hash on light stripe", COLOR.hash, COLOR.turfStripe, 3.78],
    ["hash on dark stripe", COLOR.hash, COLOR.turf, 4.65],
    ["stripe against stripe (decorative, widened so the bands read)", COLOR.turfStripe, COLOR.turf, 1.23],
    ["outlineDark (line of scrimmage) on light stripe", COLOR.outlineDark, COLOR.turfStripe, 3.8],
    ["outlineDark on dark stripe", COLOR.outlineDark, COLOR.turf, 3.09],
    ["signal (first-down line) on light stripe", COLOR.signal, COLOR.turfStripe, 3.4],
    ["signal on dark stripe", COLOR.signal, COLOR.turf, 4.18],
    ["mark label: line against its outlineDark stroke", COLOR.line, COLOR.outlineDark, 18.1],
    ["ball against its line outline", COLOR.ball, COLOR.line, 6.89],
    ["on-field label box (panel) on light stripe", COLOR.panel, COLOR.turfStripe, 3.21],
    ["on-field label box (panel) on dark stripe", COLOR.panel, COLOR.turf, 2.61],
    ["chalk on panel", COLOR.chalk, COLOR.panel, 14.72],
    ["chalkSoft on panel", COLOR.chalkSoft, COLOR.panel, 7.72],
    ["signal on panel", COLOR.signal, COLOR.panel, 10.89],
    ["gold on panel", COLOR.gold, COLOR.panel, 10.89],
    ["chalk on panelRaise", COLOR.chalk, COLOR.panelRaise, 11.21],
    ["chalkSoft bar fill on panelRaise track", COLOR.chalkSoft, COLOR.panelRaise, 5.88],
    ["panelRaise on panel", COLOR.panelRaise, COLOR.panel, 1.31],
    ["highlighted row: gold fill against panel", COLOR.gold, COLOR.panel, 10.89],
    ["highlighted row: ink on gold", COLOR.ink, COLOR.gold, 9.95],
    ["highlighted row: inkSoft on gold", COLOR.inkSoft, COLOR.gold, 4.93],
    ["ink on paper", COLOR.ink, COLOR.paper, 13.46],
    ["inkSoft on paper", COLOR.inkSoft, COLOR.paper, 6.66],
    ["inkSoft on paperShade (off play-card label)", COLOR.inkSoft, COLOR.paperShade, 5.66],
    ["ink against signal", COLOR.ink, COLOR.signal, 9.95],
    ["paper against panel", COLOR.paper, COLOR.panel, 14.72],
    ["chalk focus ring on panel", COLOR.chalk, COLOR.panel, 14.72],
    ["chalkSoft swatch outline on panel", COLOR.chalkSoft, COLOR.panel, 7.72],
    // Matchup rule: light against light.
    ["silver against lilac (lowest allowed matchup)", "#C3CCD3", "#B99BE8", 1.45],
    ["silver against azure", "#C3CCD3", "#45A8E6", 1.61],
  ];
  it.each(FIGURES)("%s is %d (+-0.05)", (_label, a, b, figure) => {
    expect(Math.abs(c(a, b) - figure)).toBeLessThanOrEqual(0.05);
  });

  // The bars the figures stand for: text 4.5:1, large text and non-text 3:1.
  const BARS: readonly [string, string, string, number][] = [
    ["yard numbers (line) on both stripes, as normal text", COLOR.line, COLOR.turfStripe, 4.5],
    ["yard numbers (line) on the dark stripe", COLOR.line, COLOR.turf, 4.5],
    ["hash on both stripes", COLOR.hash, COLOR.turfStripe, 3],
    ["line of scrimmage on the dark stripe", COLOR.outlineDark, COLOR.turf, 3],
    ["first-down line on the light stripe", COLOR.signal, COLOR.turfStripe, 3],
    ["chalk text in an on-field label box", COLOR.chalk, COLOR.panel, 4.5],
    ["chalkSoft text on panel", COLOR.chalkSoft, COLOR.panel, 4.5],
    ["inkSoft notes on the gold row", COLOR.inkSoft, COLOR.gold, 4.5],
    ["chalkSoft on panelRaise", COLOR.chalkSoft, COLOR.panelRaise, 4.5],
  ];
  it.each(BARS)("%s passes %d:1", (_label, a, b, bar) => {
    expect(c(a, b)).toBeGreaterThanOrEqual(bar);
  });

  const ROWS = TEAM_TABLE.map((row) => ({ slot: row[0], hex: row[1], row }));
  it.each(ROWS)("team slot $slot ($hex) matches DESIGN.md's row", ({ row }) => {
    const [slot, fill, family, tier, outline, endZone, l, vsOutline, vsLight, vsDark, onPanel, whiteEz, darkEz] = row;
    expect(SWATCHES[slot]?.toUpperCase()).toBe(fill);
    expect(SWATCH_FAMILY[slot]).toBe(family);
    expect(TEAM_OUTLINE[slot]?.toUpperCase()).toBe(outline);
    expect(outline).toBe(tier === "dark" ? TOKENS["line"] : TOKENS["outlineDark"]);
    expect(TEAM_END_ZONE[slot]?.toUpperCase()).toBe(endZone);
    expect(Math.abs(lumOf(fill) - l)).toBeLessThanOrEqual(0.005);
    for (const [got, want] of [
      [c(fill, outline), vsOutline],
      [c(fill, COLOR.turfStripe), vsLight],
      [c(fill, COLOR.turf), vsDark],
      [c(fill, COLOR.panel), onPanel],
      [c(COLOR.line, endZone), whiteEz],
      [c(COLOR.outlineDark, endZone), darkEz],
    ] as const)
      expect(Math.abs(got - want), `${got.toFixed(2)} vs ${want}`).toBeLessThanOrEqual(0.05);
  });

  it.each(ROWS)("team slot $slot ($hex) passes on grass: fill vs outline 3:1, outline on both stripes 3:1, header text 4.5:1", ({ slot }) => {
    const fill = SWATCHES[slot] as string;
    const outline = TEAM_OUTLINE[slot] as string;
    expect(c(fill, outline)).toBeGreaterThanOrEqual(3);
    // Text on a team fill (player card header) uses the slot's outline color.
    expect(c(fill, outline)).toBeGreaterThanOrEqual(4.5);
    for (const turf of [COLOR.turf, COLOR.turfStripe]) expect(c(outline, turf)).toBeGreaterThanOrEqual(3);
  });

  // DESIGN.md Team colors (restated 2026-11-15): "held to luminance 0.13 to 0.19 (0.131, purple, to
  // 0.181, red)". Compared raw, not rounded, so a drift of a few thousandths shows.
  it.each(ROWS)("end zone of slot $slot: luminance 0.13 to 0.19, both outlines 3:1 and a white name 3:1 (large text)", ({ slot }) => {
    const ez = TEAM_END_ZONE[slot] as string;
    expect(lumOf(ez)).toBeGreaterThanOrEqual(0.13);
    expect(lumOf(ez)).toBeLessThanOrEqual(0.19);
    expect(c(COLOR.outlineDark, ez)).toBeGreaterThanOrEqual(3);
    expect(c(COLOR.line, ez)).toBeGreaterThanOrEqual(3);
  });

  it("end zone luminance runs from 0.131 (purple) to 0.181 (red), as printed", () => {
    const ls = TEAM_END_ZONE.map((ez) => lumOf(ez));
    const lo = Math.min(...ls);
    const hi = Math.max(...ls);
    expect(Math.abs(lo - 0.131), `lowest ${lo.toFixed(4)}`).toBeLessThanOrEqual(0.0005);
    expect(Math.abs(hi - 0.181), `highest ${hi.toFixed(4)}`).toBeLessThanOrEqual(0.0005);
    expect(TEAM_END_ZONE[ls.indexOf(lo)]).toBe("#7A4EBA"); // Northgate purple
    expect(TEAM_END_ZONE[ls.indexOf(hi)]).toBe("#CC4A3C"); // Red Mesa red
  });

  it("the swatches on panel span 1.01 (black) to 10.13 (silver)", () => {
    const r = SWATCHES.map((s) => c(s, COLOR.panel));
    expect(Math.abs(Math.min(...r) - 1.01)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(Math.max(...r) - 10.13)).toBeLessThanOrEqual(0.05);
  });
});

// ---------------------------------------------------------------- DESIGN.md colorblind simulation

describe("DESIGN.md colorblind simulation (Machado, Oliveira and Fernandes 2009, severity 1.0), recomputed", () => {
  type M3 = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
  const SIM: Readonly<Record<"protanopia" | "deuteranopia" | "tritanopia", M3>> = {
    protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  };
  // Steps 1 to 3 of the method: linear RGB, the matrix, clamp to 0..1, relative luminance.
  const simL = (hex: string, m: M3): number => {
    const lin = rgbOf(hex).map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const [r, g, b] = m.map((row) => Math.min(1, Math.max(0, row[0] * (lin[0] as number) + row[1] * (lin[1] as number) + row[2] * (lin[2] as number)))) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const simC = (a: string, b: string, m: M3): number => {
    const [hi, lo] = [simL(a, m), simL(b, m)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const sims = Object.entries(SIM) as [keyof typeof SIM, M3][];
  const pairs = Array.from({ length: 64 }, (_, i) => [Math.floor(i / 8), i % 8] as const);
  const lowestFillVsOutline = (m: M3): number => Math.min(...SWATCHES.map((f, i) => simC(f, TEAM_OUTLINE[i] as string, m)));

  // The bars: every one must hold under every simulation.
  it.each(sims)("%s: white labels 4.5:1 and both outlines 3:1 on both stripes", (_name, m) => {
    for (const turf of [COLOR.turf, COLOR.turfStripe]) {
      expect(simC(COLOR.line, turf, m)).toBeGreaterThanOrEqual(4.5);
      expect(simC(COLOR.outlineDark, turf, m)).toBeGreaterThanOrEqual(3);
    }
  });
  it.each(sims)("%s: the first-down line (signal) is 3:1 on both stripes (else it needs its outlineDark casing)", (_name, m) => {
    for (const turf of [COLOR.turf, COLOR.turfStripe]) expect(simC(COLOR.signal, turf, m)).toBeGreaterThanOrEqual(3);
  });
  it.each(sims)("%s: every fill is 3:1 against its outline", (_name, m) => {
    expect(lowestFillVsOutline(m)).toBeGreaterThanOrEqual(3);
  });
  it.each(sims)("%s: every end zone keeps both outlines and the white name at 3:1", (_name, m) => {
    for (const ez of TEAM_END_ZONE) {
      expect(simC(COLOR.outlineDark, ez, m), ez).toBeGreaterThanOrEqual(3);
      expect(simC(COLOR.line, ez, m), ez).toBeGreaterThanOrEqual(3);
    }
  });
  it.each(sims)("%s: every allowed matchup's fills stay at least SWATCH_MIN_RATIO apart", (_name, m) => {
    for (const [a, h] of pairs) {
      const s = matchupSwatches(a, h);
      expect(simC(s.away, s.home, m), `away ${a} home ${h}`).toBeGreaterThanOrEqual(SWATCH_MIN_RATIO);
    }
  });

  // DESIGN.md's printed figures (hand-computed without the clamp), each to +-0.05.
  // [vision, turf L light, turf L dark, white light, white dark, dark light, dark dark, signal light, signal dark, lowest fill vs outline, silver vs lilac]
  const TABLE: readonly [keyof typeof SIM, number, number, number, number, number, number, number, number, number, number][] = [
    ["protanopia", 0.162, 0.123, 4.6, 5.64, 3.94, 3.21, 3.0, 3.69, 4.47, 1.46],
    ["deuteranopia", 0.149, 0.111, 4.9, 6.04, 3.7, 3.0, 3.67, 4.52, 4.28, 1.43],
    ["tritanopia", 0.152, 0.114, 4.81, 5.92, 3.76, 3.06, 3.17, 3.89, 4.43, 1.42],
  ];
  it.each(TABLE)("%s row of the table", (name, tl, td, wl, wd, dl, dd, sl, sd, fo, sv) => {
    const m = SIM[name];
    const got: [string, number, number, number][] = [
      ["turf L light", simL(COLOR.turfStripe, m), tl, 0.005],
      ["turf L dark", simL(COLOR.turf, m), td, 0.005],
      ["white on light", simC(COLOR.line, COLOR.turfStripe, m), wl, 0.05],
      ["white on dark", simC(COLOR.line, COLOR.turf, m), wd, 0.05],
      ["dark outline on light", simC(COLOR.outlineDark, COLOR.turfStripe, m), dl, 0.05],
      ["dark outline on dark", simC(COLOR.outlineDark, COLOR.turf, m), dd, 0.05],
      ["signal on light", simC(COLOR.signal, COLOR.turfStripe, m), sl, 0.05],
      ["signal on dark", simC(COLOR.signal, COLOR.turf, m), sd, 0.05],
      ["lowest fill vs outline", lowestFillVsOutline(m), fo, 0.05],
      ["silver vs lilac", simC("#C3CCD3", "#B99BE8", m), sv, 0.05],
    ];
    const off = got.filter(([, g, w, tol]) => Math.abs(g - w) > tol).map(([k, g, w]) => `${k}: computed ${g.toFixed(3)}, printed ${w}`);
    expect(off).toEqual([]);
  });

  // DESIGN.md (restated 2026-11-15): "0.12 to 0.22 (lowest 0.127, red under protanopia; highest
  // 0.216, red under deuteranopia)". Raw values, and the printed extremes to their 3 decimals.
  it("end zones stay at luminance 0.12 to 0.22 under all three; dark outline 3.29 or better (red, protanopia); white names 3.66 or better", () => {
    const off: string[] = [];
    const all: [string, string, number][] = [];
    for (const [name, m] of sims)
      for (const ez of TEAM_END_ZONE) {
        const l = simL(ez, m);
        all.push([name, ez, l]);
        if (l < 0.12 || l > 0.22) off.push(`${name} ${ez}: L ${l.toFixed(4)}`);
      }
    expect(off).toEqual([]);
    const lo = all.reduce((a, b) => (b[2] < a[2] ? b : a));
    const hi = all.reduce((a, b) => (b[2] > a[2] ? b : a));
    expect(Math.abs(lo[2] - 0.127), `lowest ${lo.join(" ")}`).toBeLessThanOrEqual(0.0005);
    expect([lo[0], lo[1]]).toEqual(["protanopia", "#CC4A3C"]);
    expect(Math.abs(hi[2] - 0.216), `highest ${hi.join(" ")}`).toBeLessThanOrEqual(0.0005);
    expect([hi[0], hi[1]]).toEqual(["deuteranopia", "#CC4A3C"]);
    const dark = Math.min(...sims.flatMap(([, m]) => TEAM_END_ZONE.map((ez) => simC(COLOR.outlineDark, ez, m))));
    const white = Math.min(...sims.flatMap(([, m]) => TEAM_END_ZONE.map((ez) => simC(COLOR.line, ez, m))));
    expect(Math.abs(dark - 3.29)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(white - 3.66)).toBeLessThanOrEqual(0.05);
  });

  it("cross-tier matchups stay at least 1.63 apart (azure against red, deuteranopia); red against orange 2.22 or more", () => {
    let cross = Infinity;
    for (const [, m] of sims)
      for (const [a, h] of pairs) {
        const s = matchupColors(a, h);
        if (s.away.outline !== s.home.outline) cross = Math.min(cross, simC(s.away.fill, s.home.fill, m));
      }
    expect(Math.abs(cross - 1.63)).toBeLessThanOrEqual(0.05);
    // The shipped red and orange fills (not the printed hexes), so a drift in tokens.ts shows here.
    const red = SWATCHES[SWATCH_FAMILY.indexOf("red")] as string;
    const orange = SWATCHES[SWATCH_FAMILY.indexOf("orange")] as string;
    const ro = sims.map(([name, m]) => [name, simC(red, orange, m)] as const);
    // "2.22 or more apart in lightness in every simulation (lowest 2.223, tritanopia)": raw.
    expect(ro.filter(([, r]) => r < 2.22).map(([n, r]) => `${n} ${r.toFixed(4)}`)).toEqual([]);
    const low = ro.reduce((a, b) => (b[1] < a[1] ? b : a));
    expect(low[0]).toBe("tritanopia");
    expect(Math.abs(low[1] - 2.223), `lowest ${low[1].toFixed(4)}`).toBeLessThanOrEqual(0.0005);
  });
});

describe("AC 2: the panel is the opaque dark board (U1)", () => {
  const rgba = (s: string): number[] => (s.match(/[\d.]+/g) ?? []).map(Number);
  it("overlayBackground() is COLOR.panel at alpha 1", () => {
    const [r, g, b, a] = rgba(overlayBackground());
    expect([r, g, b]).toEqual([...rgbOf(COLOR.panel)]);
    expect(a ?? 1).toBe(1);
  });
  it("chalk and chalkSoft on overlayBackground() are at least 4.5:1", () => {
    const [r, g, b] = rgba(overlayBackground()) as [number, number, number];
    expect(contrast(rgbOf(COLOR.chalk), [r, g, b])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgbOf(COLOR.chalkSoft), [r, g, b])).toBeGreaterThanOrEqual(4.5);
  });
});

// ---------------------------------------------------------------- AC 3: swatches

describe("AC 3: matchupSwatches always gives two different swatches (U4)", () => {
  const FAMILY: Readonly<Record<string, string>> = Object.fromEntries(TEAM_TABLE.map((r) => [r[1], r[2]]));
  const ORDER = Object.keys(FAMILY);
  const fam = (hex: string): string => FAMILY[hex.toUpperCase()] ?? `unknown ${hex}`;
  const pairs = Array.from({ length: 64 }, (_, i) => [Math.floor(i / 8), i % 8] as const);

  it.each(pairs)("away %d, home %d: different families and a luminance ratio of at least 1.4", (a, h) => {
    const m = matchupSwatches(a, h);
    expect(fam(m.away)).not.toBe(fam(m.home));
    expect(c(m.away, m.home)).toBeGreaterThanOrEqual(1.4);
  });

  it("away is SWATCHES[away mod 8] and home is the first slot from home onward that passes the rule", () => {
    for (const [a, h] of pairs) {
      const away = ORDER[a] as string;
      let home: string | undefined;
      for (let k = 0; k < 8 && home === undefined; k++) {
        const cand = ORDER[(h + k) % 8] as string;
        if (FAMILY[cand] !== FAMILY[away] && c(cand, away) >= 1.4) home = cand;
      }
      const m = matchupSwatches(a, h);
      expect(m.away.toUpperCase(), `away ${a}`).toBe(away);
      expect(m.home.toUpperCase(), `away ${a} home ${h}`).toBe(home);
    }
  });

  it("indices past 8 wrap (mod 8), as league indices can be up to 31", () => {
    for (const [a, h] of [[9, 2], [17, 30], [31, 8]] as const) expect(matchupSwatches(a, h)).toEqual(matchupSwatches(a % 8, h % 8));
  });

  it("no team slot is green (a green team would vanish on grass)", () => {
    expect(SWATCH_FAMILY).not.toContain("green");
  });

  it("matchupColors resolves the same two slots as the swatches: fill, outline and end zone per team", () => {
    for (const [a, h] of pairs) {
      const sw = matchupSwatches(a, h);
      const col = matchupColors(a, h);
      for (const side of ["away", "home"] as const) {
        const slot = SWATCHES.indexOf(sw[side] as (typeof SWATCHES)[number]);
        expect(col[side], `away ${a} home ${h} ${side}`).toEqual({ fill: sw[side], outline: TEAM_OUTLINE[slot], endZone: TEAM_END_ZONE[slot] });
      }
    }
  });

  it("a swatch under 3:1 on panel (only black and purple) is carried by its 1 px chalkSoft outline, which is 3:1 on panel", () => {
    expect(SWATCHES).toHaveLength(8);
    const under = SWATCHES.filter((s) => c(s, COLOR.panel) < 3.0).map((s) => s.toUpperCase());
    expect(under.sort()).toEqual(["#1D1E22", "#7A4EBA"]);
    expect(c(COLOR.chalkSoft, COLOR.panel)).toBeGreaterThanOrEqual(3.0);
    const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
    expect(css).toMatch(/\.swatch\s*\{[^}]*outline:\s*1px solid var\(--chalk-soft\)/);
  });

  it("app.ts no longer calls swatchFor directly", () => {
    const src = readFileSync(join(root, "packages/app/src/ui/app.ts"), "utf8");
    expect(src).not.toMatch(/\bswatchFor\s*\(/);
    expect(src).toMatch(/\bmatchupSwatches\s*\(/);
  });
});

// ---------------------------------------------------------------- AC 4, 5: menu headings

describe("AC 4, 5: menu headings and the So far line (U3)", () => {
  const catalog = read("data/calls/catalog.json") as Catalog;
  const data: MenuData = { catalog, labels: { ...catalogLabels(catalog), shotgun: "Shotgun" } };
  const at_ = (screens: string[], picks: string[] = []): MenuState => ({ request: { seq: 0, kind: "offenseCall", screens: [] } as unknown as DecisionRequest, screens, picks });

  const HEADINGS: Readonly<Record<string, string>> = {
    "offense.playType": "Play type",
    "offense.playType.try": "Two-point try: play type",
    "offense.formation": "Formation",
    "offense.playClass": "Run or pass",
    "offense.run": "Run plays",
    "offense.pass": "Pass plays",
    "offense.kick": "Kick",
    "offense.clock": "Clock and tempo",
    "offense.try": "After the touchdown",
    kickoff: "Kickoff",
    "defense.package": "Defensive package",
    "defense.base": "Base plays",
    "defense.nickel": "Nickel plays",
    "defense.dime": "Dime plays",
    "defense.specials": "Specials",
  };
  it.each(Object.entries(HEADINGS))("title() on %s is %s", (id, heading) => {
    expect(title(at_([id]))).toBe(heading);
  });

  const games = [playGame(21, "home"), playGame(22, "away")];
  const requests = games.flatMap((g) => g.requests);
  const allIds = [...new Set(requests.flatMap((r) => r.screens.map((s) => s.id)))];

  it("no heading on any screen of the engine's real requests contains 'Offense:' or 'Defense:'", () => {
    expect(allIds.length).toBeGreaterThan(10);
    for (const id of allIds) {
      expect(title(at_([id])), id).not.toMatch(/Offense:|Defense:/i);
      expect(title(at_([id])).length, id).toBeGreaterThan(0);
    }
  });

  // Walk a real request by option ids, as the player would.
  function walk(r: DecisionRequest, ids: readonly string[]): MenuState {
    let m = openMenu(r);
    for (const id of ids) {
      const scr = m.request.screens.find((s) => s.id === m.screens[m.screens.length - 1]);
      const i = scr?.options.findIndex((o) => o.id === id) ?? -1;
      if (i < 0) throw new Error(`no option ${id} on ${m.screens[m.screens.length - 1]}: ${scr?.options.map((o) => o.id).join(",")}`);
      m = press(m, String(i + 1) as MenuKey, data).menu;
    }
    return m;
  }
  const offenseReq = requests.find((r) => r.kind === "offenseCall" && r.screens[0]?.id === "offense.playType" && r.screens[0].options.some((o) => o.id === "formation" && o.legal));
  const tryReq = requests.find((r) => r.kind === "try" && r.screens[0]?.options.some((o) => o.id === "goForTwo" && o.legal));
  const defenseReq = requests.find((r) => r.kind === "defenseCall");

  it("playType > Formation > Shotgun > Run: heading 'Run plays', So far 'Shotgun'", () => {
    if (offenseReq === undefined) throw new Error("no offense request with a formation option");
    const m = walk(offenseReq, ["formation", "shotgun", "run"]);
    expect(m.screens[m.screens.length - 1]).toBe("offense.run");
    expect(title(m)).toBe("Run plays");
    expect(breadcrumb(m, data)).toBe("Shotgun");
  });

  it("the Formation screen reads 'Formation' with no So far line (no 'Formation: Formation')", () => {
    if (offenseReq === undefined) throw new Error("no offense request with a formation option");
    const m = walk(offenseReq, ["formation"]);
    expect(title(m)).toBe("Formation");
    expect(breadcrumb(m, data)).toBe("");
  });

  it("try > Go for two > playType > Formation > Shotgun > Pass gives 'Go for two, Shotgun'", () => {
    if (tryReq === undefined) throw new Error("no try request with go for two");
    // From the try screen: go for two, then the try's play type screen, formation, shotgun, pass.
    const m = walk(tryReq, ["goForTwo", "formation", "shotgun", "pass"]);
    expect(m.screens[m.screens.length - 1]).toBe("offense.pass");
    expect(title(m)).toBe("Pass plays");
    expect(breadcrumb(m, data)).toBe("Go for two, Shotgun");
  });

  it("the same paths built by hand give the same So far text (picks[i] is the pick on screens[i])", () => {
    expect(breadcrumb(at_(["offense.playType", "offense.formation", "offense.playClass", "offense.run"], ["formation", "shotgun", "run"]), data)).toBe("Shotgun");
    expect(breadcrumb(at_(["offense.try", "offense.playType.try", "offense.formation", "offense.playClass", "offense.pass"], ["goForTwo", "formation", "shotgun", "pass"]), data)).toBe("Go for two, Shotgun");
  });

  it("a defense path gives ''", () => {
    if (defenseReq === undefined) throw new Error("no defense request");
    const pkg = defenseReq.screens[0]?.options.find((o) => o.legal && o.opens !== undefined);
    if (pkg === undefined) throw new Error("no package option");
    const m = walk(defenseReq, [pkg.id]);
    expect(breadcrumb(m, data)).toBe("");
    expect(title(m)).not.toMatch(/Defense:/);
    expect(breadcrumb(at_(["defense.package", "defense.nickel"], ["nickel"]), data)).toBe("");
  });
});

// ---------------------------------------------------------------- AC 6: placement

describe("AC 6: placeOverlay in side mode fills the side column (U1)", () => {
  it("at 1280x720: left = side.left, top = field.top, width = side.width, maxHeight = field.height, fill", () => {
    expect(L1280.side).not.toBeNull();
    const side = L1280.side as { left: number; width: number };
    const guard: Guard = { los: 40, lineToGain: 50, side: "offense", depth: 8 };
    for (const g of [null, guard]) {
      const p = placeOverlay(L1280, 60, g, 1.4, 300);
      expect(p.left).toBe(side.left);
      expect(p.top).toBe(L1280.field.top);
      expect(p.width).toBe(side.width);
      expect(p.maxHeight).toBe(L1280.field.height);
      expect(p.fill).toBe(true);
    }
  });
  it("floating mode (no side column) doesn't fill", () => {
    const narrow = layoutFor(800, 520, templates.field);
    expect(narrow.side).toBeNull();
    expect(placeOverlay(narrow, 60, null, 1.4).fill).toBe(false);
  });
});

// ---------------------------------------------------------------- AC 7: huddle

describe("AC 7: the huddle is a horseshoe opening toward the ball (U6)", () => {
  it("motion.json moves the centers: offenseBehind 9, defensePast 10", () => {
    expect(motionJson.huddle.offenseBehind).toBe(9);
    expect(motionJson.huddle.defensePast).toBe(10);
    expect(motion.huddle.offenseBehind).toBe(9);
    expect(motion.huddle.defensePast).toBe(10);
  });

  const px = L1280.s;
  const markPx = L1280.markPx;
  const gap = motion.huddle.markGapPx;
  const chord = (markPx + gap) / px;
  const spots = (n: number, side: "O" | "X", los: number) => huddleSpots(n, side, los, px, markPx, motion.huddle.offenseBehind, motion.huddle.defensePast, gap, 10);

  for (const side of ["O", "X"] as const) {
    for (const n of [11, 10, 7]) {
      it(`${side}, ${n} players at 1280x720: n points on one ring, adjacent spacing at least the chord, opening on the line side`, () => {
        const los = 40;
        const pts = spots(n, side, los);
        expect(pts).toHaveLength(n);
        const cy = side === "O" ? los - motion.huddle.offenseBehind : los + motion.huddle.defensePast;
        const rs = pts.map((p) => Math.hypot(p.x - MID_X, p.y - cy));
        const r = rs[0] as number;
        for (const ri of rs) expect(ri).toBeCloseTo(r, 6);
        // The opening place points straight at the line of scrimmage.
        const open = { x: MID_X, y: side === "O" ? cy + r : cy - r };
        for (const p of pts) expect(Math.hypot(p.x - open.x, p.y - open.y)).toBeGreaterThanOrEqual(chord / 2 - 1e-6);
        // Adjacent around the ring (by angle from the opening), never across the opening.
        const ang = (p: { x: number; y: number }): number => {
          const a0 = Math.atan2(open.y - cy, open.x - MID_X);
          const a = Math.atan2(p.y - cy, p.x - MID_X) - a0;
          return ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        };
        const sorted = [...pts].sort((p, q) => ang(p) - ang(q));
        for (let i = 1; i < sorted.length; i++) {
          const a = sorted[i - 1] as { x: number; y: number };
          const b = sorted[i] as { x: number; y: number };
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(chord - 1e-6);
        }
        // The empty place: the two ends of the horseshoe sit about two places apart.
        const ends = Math.hypot((sorted[0] as { x: number }).x - (sorted[n - 1] as { x: number }).x, (sorted[0] as { y: number }).y - (sorted[n - 1] as { y: number }).y);
        expect(ends).toBeGreaterThan(chord * 1.5);
      });
    }
  }

  it("for X at 1280x720 scale every point is at least 6 yards past the line, about 7 for the nearest", () => {
    const los = 40;
    const pts = spots(11, "X", los);
    const near = Math.min(...pts.map((p) => p.y - los));
    expect(near).toBeGreaterThanOrEqual(6);
    expect(near).toBeGreaterThan(6.4);
    expect(near).toBeLessThan(7.6);
  });

  it("at 1280x720 the 11-mark ring has about a 3.3-yard radius", () => {
    const los = 40;
    const pts = spots(11, "X", los);
    const r = Math.hypot((pts[0] as { x: number }).x - MID_X, (pts[0] as { y: number }).y - (los + 10));
    expect(Math.abs(r - 3.3)).toBeLessThanOrEqual(0.2);
  });

  it("the offense's huddle is behind the line, the opening facing it", () => {
    const pts = spots(11, "O", 40);
    for (const p of pts) expect(p.y).toBeLessThan(40);
  });

  it("the end-line clamp stays: a huddle deep in the end zone stays inside the end lines", () => {
    for (const p of spots(11, "X", 97)) expect(p.y).toBeLessThanOrEqual(110);
    for (const p of spots(11, "O", 2)) expect(p.y).toBeGreaterThanOrEqual(-10);
  });
});

describe("U6: the 'Huddle' label (field.huddleLabel)", () => {
  const calling = (textScale = 1) => {
    const frame = callingFrame({ side: "offense", los: 40, firstDown: 50, unit: "shotgun", call: null, lineups: undefined, counts: personnel.offense["shotgun"] as Record<string, number>, opponentCount: 11, templates, motion, pxPerYard: L1280.s, markPx: L1280.markPx, endZoneYards: 10 });
    const r = recorder();
    drawFrame(r.g, viewAt(40), frame, 0, frameOpts({ textScale }));
    return { frame, ...r };
  };

  /** The label's box in canvas px, from where and how it was drawn (the stub measures 7 px a character). */
  const boxOf = (t: Text, px: number): { x0: number; x1: number; y0: number; y1: number } => {
    const w = t.text.length * 7;
    const x0 = t.align === "center" ? t.x - w / 2 : t.align === "right" || t.align === "end" ? t.x - w : t.x;
    const y0 = t.baseline === "middle" ? t.y - px / 2 : t.baseline === "top" || t.baseline === "hanging" ? t.y : t.y - px;
    return { x0, x1: x0 + w, y0, y1: y0 + px };
  };
  const frameAt = (side: "offense" | "defense", los: number, firstDown: number | null) =>
    side === "offense"
      ? callingFrame({ side, los, firstDown, unit: "shotgun", call: null, lineups: undefined, counts: personnel.offense["shotgun"] as Record<string, number>, opponentCount: 11, templates, motion, pxPerYard: L1280.s, markPx: L1280.markPx, endZoneYards: 10 })
      : callingFrame({ side, los, firstDown, unit: "nickel", call: null, lineups: undefined, counts: (read("data/engine/personnel.json") as { packages: Record<string, Record<string, number>> }).packages["nickel"] as Record<string, number>, opponentCount: 11, templates, motion, pxPerYard: L1280.s, markPx: L1280.markPx, endZoneYards: 10 });
  const labelIn = (side: "offense" | "defense", los: number, firstDown: number | null) => {
    const frame = frameAt(side, los, firstDown);
    const v = viewAt(los);
    const r = recorder();
    drawFrame(r.g, v, frame, 0, frameOpts());
    return { frame, v, labels: r.texts.filter((t) => t.text === "Huddle"), strokes: r.strokes.filter((t) => t.text === "Huddle") };
  };
  /** The label box overlaps a field line at yard y, or a mark (circle of markPx / 2). */
  const conflicts = (bx: ReturnType<typeof boxOf>, frame: ReturnType<typeof frameAt>, v: ReturnType<typeof viewAt>, firstDown: number | null): string[] => {
    const out: string[] = [];
    const Y = (y: number): number => (v.cameraY - y) * v.s;
    const lines: [string, number][] = [["line of scrimmage", frame.los], ["goal line 0", 0], ["goal line 100", 100]];
    if (firstDown !== null) lines.push(["line to gain", firstDown]);
    for (const [name, y] of lines) if (Y(y) > bx.y0 && Y(y) < bx.y1) out.push(name);
    const r = v.markPx / 2;
    for (const m of frame.marks) {
      const p = at(m.keys, 0);
      const cx = v.ox + (1 + p.x) * v.s;
      const cy = Y(p.y);
      const nx = Math.max(bx.x0, Math.min(cx, bx.x1));
      const ny = Math.max(bx.y0, Math.min(cy, bx.y1));
      if (Math.hypot(nx - cx, ny - cy) < r) out.push(`mark ${m.playerId}`);
    }
    return out;
  };

  it("a still Calling frame draws 'Huddle' once, in line white over a 3 px outlineDark stroke drawn first, UI font 600 14 px", () => {
    expect(HUDDLE_LABEL).toBe("Huddle");
    const { labels, strokes } = labelIn("offense", 40, null);
    expect(labels).toHaveLength(1);
    const lab = labels[0] as Text;
    expect(lab.style.toUpperCase()).toBe(COLOR.line.toUpperCase());
    expect(lab.font).toContain("600 14px");
    expect(lab.font).toContain(FONT_UI);
    expect(strokes).toHaveLength(1);
    const st = strokes[0] as StrokeText;
    expect(st.style.toUpperCase()).toBe(COLOR.outlineDark.toUpperCase());
    expect(st.width).toBe(3);
    expect([st.x, st.y]).toEqual([lab.x, lab.y]);
  });

  it("with no conflict it sits at the first spot: 1 yard right of the horseshoe's right edge, centered on it", () => {
    // 2nd & 3 at the 40 (line to gain at 43): the defense huddle (centered 10 yards past) is clear of every line.
    for (const firstDown of [null, 43]) {
      const { frame, v, labels } = labelIn("offense", 40, firstDown);
      expect(labels, `firstDown ${firstDown}`).toHaveLength(1);
      const bx = boxOf(labels[0] as Text, 14);
      const huddle = frame.marks.filter((m) => m.huddle).map((m) => at(m.keys, 0));
      const xs = huddle.map((p) => v.ox + (1 + p.x) * v.s);
      const ys = huddle.map((p) => (v.cameraY - p.y) * v.s);
      const edge = Math.max(...xs) + v.markPx / 2;
      expect(Math.abs(bx.x0 - (edge + v.s)), "left edge 1 yard right of the horseshoe").toBeLessThanOrEqual(1);
      expect(Math.abs((bx.y0 + bx.y1) / 2 - (Math.min(...ys) + Math.max(...ys)) / 2), "vertically centered").toBeLessThanOrEqual(1);
    }
  });

  it("1st & 10 (the huddle's center on the line to gain): drawn, and clear of the line to gain, the LOS, the goal lines and every mark", () => {
    const { frame, v, labels } = labelIn("offense", 40, 50);
    // Precondition: the first spot is taken here (it sits on the line to gain), so the rule must move it.
    const huddle = frame.marks.filter((m) => m.huddle).map((m) => at(m.keys, 0));
    const edge = Math.max(...huddle.map((p) => v.ox + (1 + p.x) * v.s)) + v.markPx / 2;
    const ys = huddle.map((p) => (v.cameraY - p.y) * v.s);
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const first = { x0: edge + v.s, x1: edge + v.s + 42, y0: cy - 7, y1: cy + 7 };
    expect(conflicts(first, frame, v, 50)).toContain("line to gain");
    expect(labels).toHaveLength(1);
    expect(conflicts(boxOf(labels[0] as Text, 14), frame, v, 50)).toEqual([]);
  });

  it("whenever it is drawn, it is clear of every line and mark (both sides, across the field)", () => {
    const cases: ["offense" | "defense", number, number | null][] = [
      ["offense", 40, 50],
      ["offense", 25, 35],
      ["offense", 75, 85],
      ["offense", 92, null],
      ["offense", 97, null],
      ["defense", 40, 50],
      ["defense", 30, 31],
      ["defense", 9, 19],
      ["defense", 3, 10],
    ];
    for (const [side, los, fd] of cases) {
      const { frame, v, labels } = labelIn(side, los, fd);
      expect(labels.length, `${side} ${los}`).toBeLessThanOrEqual(1);
      if (labels.length === 1) expect(conflicts(boxOf(labels[0] as Text, 14), frame, v, fd), `${side} at ${los}, line to gain ${fd}`).toEqual([]);
    }
  });

  it("scales with text size", () => {
    const lab = calling(1.5).texts.find((t) => t.text === "Huddle");
    expect(lab?.font).toContain("600 21px");
  });

  it("is not drawn in a play timeline, even while that side is still in its huddle", () => {
    // A scrimmage play with the human on offense: their defense starts in its huddle.
    const tl = timeline({ event: COMPLETE, runoffSeconds: 0, human: "offense" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: L1280.s, markPx: L1280.markPx, motion });
    expect(tl.marks.some((m) => m.huddle)).toBe(true);
    const r = recorder();
    drawFrame(r.g, viewAt(40), tl, 0, frameOpts());
    expect(r.texts.some((t) => t.text === "Huddle")).toBe(false);
  });
});

// ---------------------------------------------------------------- AC 9: settings

describe("AC 9: the label setting (U7, amended by Joseph: one label per mark)", () => {
  // Joseph's change to U7: "both" is gone. Values: "rating" (the overall, default) and "number".
  // Migration: saved "both" -> "rating"; legacy ratingLabels true -> "rating", false -> "number";
  // missing -> "rating".
  const original = (globalThis as { localStorage?: unknown }).localStorage;
  afterEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = original;
  });
  /** A localStorage that holds one raw settings value under any key. */
  const storeWith = (raw: string | null): void => {
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => raw, setItem: () => undefined, removeItem: () => undefined };
  };
  const lc = (): string => (loadSettings() as { labelContent: string }).labelContent;

  it("an old stored ratingLabels: true becomes labelContent 'rating'", () => {
    storeWith(JSON.stringify({ textSize: 125, reducedMotion: "on", markLabels: "all", speed: "2x", ratingLabels: true }));
    const s = loadSettings();
    expect(lc()).toBe("rating");
    // The other settings survive the migration.
    expect(s).toMatchObject({ textSize: 125, reducedMotion: "on", markLabels: "all", speed: "2x" });
    expect(s).not.toHaveProperty("ratingLabels");
  });

  it("an old stored ratingLabels: false becomes labelContent 'number'", () => {
    storeWith(JSON.stringify({ textSize: 100, ratingLabels: false }));
    expect(lc()).toBe("number");
  });

  it("a saved labelContent 'both' (removed) becomes 'rating'", () => {
    storeWith(JSON.stringify({ textSize: 100, labelContent: "both" }));
    expect(lc()).toBe("rating");
    storeWith(JSON.stringify({ textSize: 100, labelContent: "both", ratingLabels: false }));
    expect(lc()).toBe("rating");
  });

  it("the default labelContent is 'rating': nothing stored, the key missing, or blocked storage", () => {
    storeWith(null);
    expect(lc()).toBe("rating");
    expect((DEFAULT_SETTINGS as { labelContent: string }).labelContent).toBe("rating");
    storeWith(JSON.stringify({ textSize: 100 }));
    expect(lc()).toBe("rating");
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(lc()).toBe("rating");
  });

  it("'rating' and 'number' round-trip; an unknown value falls back to 'rating'", () => {
    const mem = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) };
    for (const v of ["number", "rating"] as const) {
      saveSettings({ ...DEFAULT_SETTINGS, labelContent: v });
      expect(lc()).toBe(v);
    }
    storeWith(JSON.stringify({ labelContent: "jersey" }));
    expect(lc()).toBe("rating");
  });

  it("settingsScreen still has 5 rows; row 4 is 'Mark label shows', noting Jersey number or Overall rating", () => {
    for (const [v, note] of [["number", "Jersey number"], ["rating", "Overall rating"]] as const) {
      const s = settingsScreen({ textSize: 100, reducedMotion: "system", markLabels: "involved", labelContent: v });
      expect(s.rows).toHaveLength(5);
      const r4 = s.rows[3];
      expect(r4?.key).toBe("4");
      expect(r4?.label).toBe("Mark label shows");
      expect(r4?.note).toBe(note);
    }
    // With no labelContent passed, the note is the default's.
    expect(settingsScreen({ textSize: 100, reducedMotion: "system", markLabels: "involved" }).rows[3]?.note).toBe("Overall rating");
  });
});

// ---------------------------------------------------------------- AC 10: mark labels

describe("AC 10: one label per mark (U7, amended)", () => {
  const mark = (id: string, x: number, y: number, over: Partial<MarkPx> = {}): MarkPx => ({ id, side: "O", x, y, ringed: false, named: false, number: 36, show: true, ...over });

  it("placeNumbers gives one label per box: the text alone, width labelWidth(text, numberPx), no second part", () => {
    for (const numberPx of [12, 18, 24]) {
      const boxes = placeNumbers([mark("a", 100, 100), mark("b", 300, 100, { number: 7 })], 14, numberPx);
      expect(boxes).toHaveLength(2);
      for (const b of boxes) {
        expect((b as { rating?: unknown }).rating).toBeUndefined();
        expect(b.w).toBeCloseTo(labelWidth(b.number, numberPx), 9);
      }
      expect(boxes.map((b) => b.number).sort()).toEqual(["36", "7"]);
    }
  });

  // Drawing: a whistle frame of a real play with both teams' ids in the maps. Offense ratings are
  // 50s, defense 70s, jersey numbers 1 to 22, so every drawn label says which map and side it is.
  const tl = timeline({ event: COMPLETE, runoffSeconds: 0 }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: L1280.s, markPx: L1280.markPx, motion });
  const oIds = tl.marks.filter((m) => m.side === "O").map((m) => m.playerId);
  const xIds = tl.marks.filter((m) => m.side === "X").map((m) => m.playerId);
  const numbers = Object.fromEntries([...oIds, ...xIds].map((id, i) => [id, 1 + i]));
  const ratings = Object.fromEntries([...oIds.map((id, i) => [id, 50 + i]), ...xIds.map((id, i) => [id, 70 + i])]);
  const draw = (labelContent: FrameOpts["labelContent"]) => {
    const r = recorder();
    drawFrame(r.g, viewAt(COMPLETE.before.spot), tl, tl.total, frameOpts({ numbers, ratings, labelContent, markLabels: "all" }));
    return r.texts.filter((t) => /^\d+$/.test(t.text));
  };
  const numSet = new Set(Object.values(numbers).map(String));
  const oRat = new Set(oIds.map((id) => String(ratings[id])));
  const xRat = new Set(xIds.map((id) => String(ratings[id])));

  it("'number': jersey numbers only, mono 600 12 px in line white, never team color", () => {
    const t = draw("number");
    expect(t.length).toBeGreaterThan(0);
    for (const x of t) {
      expect(numSet.has(x.text), x.text).toBe(true);
      expect(x.style.toUpperCase()).toBe(COLOR.line.toUpperCase());
      expect(x.font).toContain("600 12px");
      expect(x.font).toContain(FONT_MONO);
    }
  });

  it("every mark label has a 3 px outlineDark stroke drawn first, at the same spot", () => {
    const r = recorder();
    drawFrame(r.g, viewAt(COMPLETE.before.spot), tl, tl.total, frameOpts({ numbers, ratings, labelContent: "number", markLabels: "all" }));
    const fills = r.texts.map((t, i) => ({ t, i })).filter(({ t }) => /^\d+$/.test(t.text));
    expect(fills.length).toBeGreaterThan(0);
    for (const { t, i } of fills) {
      const st = r.strokes.find((s) => s.text === t.text && s.x === t.x && s.y === t.y);
      expect(st, t.text).toBeDefined();
      expect(st?.style.toUpperCase()).toBe(COLOR.outlineDark.toUpperCase());
      expect(st?.width).toBe(3);
      expect(st?.beforeFill).toBeLessThanOrEqual(i);
    }
  });

  it("'rating': the overall only, at the jersey number's size and weight (mono 600 12 px), in line white", () => {
    const t = draw("rating");
    const o = t.filter((x) => oRat.has(x.text));
    const xs = t.filter((x) => xRat.has(x.text));
    expect(o.length).toBeGreaterThan(0);
    expect(xs.length).toBeGreaterThan(0);
    // One label per mark: nothing drawn that isn't a rating, and no mark labeled twice.
    expect(t.length).toBe(o.length + xs.length);
    expect(new Set(t.map((x) => x.text)).size).toBe(t.length);
    for (const x of t) expect(x.style.toUpperCase()).toBe(COLOR.line.toUpperCase());
    for (const x of t) {
      expect(x.font).toContain("600 12px");
      expect(x.font).toContain(FONT_MONO);
    }
  });

  it("'rating' scales with text size like the number does", () => {
    const r = recorder();
    drawFrame(r.g, viewAt(COMPLETE.before.spot), tl, tl.total, frameOpts({ numbers, ratings, labelContent: "rating", markLabels: "all", textScale: 1.5 }));
    const t = r.texts.filter((x) => /^\d+$/.test(x.text));
    expect(t.length).toBeGreaterThan(0);
    for (const x of t) expect(x.font).toContain("600 18px");
  });
});

// ---------------------------------------------------------------- AC 11: kickoff frame

describe("AC 11: kickoffFrame lines up both kickoff units (U8)", () => {
  const px = L1280.s;
  const base = { los: 35, humanKicks: true, templates, pxPerYard: px };

  it("returns 22 marks, 11 O and 11 X, on the template slots", () => {
    const f = kickoffFrame(base);
    expect(f.marks).toHaveLength(22);
    const o = f.marks.filter((m) => m.side === "O");
    const x = f.marks.filter((m) => m.side === "X");
    expect(o).toHaveLength(11);
    expect(x).toHaveLength(11);
    expect(o.map((m) => m.slot).sort()).toEqual(Object.keys(templates.kick["kickoff"] ?? {}).sort());
    expect(x.map((m) => m.slot).sort()).toEqual(Object.keys(templates.returnUnits["kickoff"] ?? {}).sort());
  });

  it("puts each mark at its template depth: kickers attack up from the spot, the return unit past it", () => {
    const f = kickoffFrame(base);
    for (const m of f.marks) {
      const tmpl = (m.side === "O" ? templates.kick["kickoff"] : templates.returnUnits["kickoff"]) ?? {};
      const pair = tmpl[m.slot] as readonly [number, number];
      const p = at(m.keys, 0);
      expect(p.y, m.slot).toBeCloseTo(m.side === "O" ? 35 - pair[1] : 35 + pair[1], 6);
    }
  });

  it("matches the live kickoff timeline's marks at t = 0 at the same layout, so the cut moves no mark", () => {
    const f = kickoffFrame(base);
    const tl = timeline({ event: KICKOFF_RETURN, runoffSeconds: 0 }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: px, markPx: L1280.markPx, motion });
    for (const m of f.marks) {
      const live = tl.marks.find((x) => x.side === m.side && x.slot === m.slot);
      expect(live, `${m.side} ${m.slot}`).toBeDefined();
      const a = at(m.keys, 0);
      const b = at(live?.keys ?? [], 0);
      expect(a.x, `${m.side} ${m.slot} x`).toBeCloseTo(b.x, 6);
      expect(a.y, `${m.side} ${m.slot} y`).toBeCloseTo(b.y, 6);
    }
  });

  it("no mark id resolves to a jersey number: generic own: and huddle: ids only, and none drawn", () => {
    for (const humanKicks of [true, false]) {
      const f = kickoffFrame({ ...base, humanKicks });
      const ids = f.marks.map((m) => m.playerId);
      expect(new Set(ids).size).toBe(22);
      for (const id of ids) expect(id).toMatch(/^(own|huddle):/);
      // Real players' numbers in the map: the frame still draws no number or rating.
      const r = recorder();
      drawFrame(r.g, viewAt(35), f, 0, frameOpts({ numbers: { "H-K1": 4, "A-S1": 22 }, ratings: { "H-K1": 70, "A-S1": 66 }, labelContent: "rating", markLabels: "all" }));
      expect(r.texts.filter((t) => /^\d+$/.test(t.text))).toEqual([]);
    }
  });

  it("reads no field of a PlayResult: only the spot, who kicks, the templates and the scale", () => {
    const read_ = new Set<string>();
    const opts = new Proxy({ ...base, humanKicks: false }, {
      get(t, k: string) {
        read_.add(k);
        return (t as Record<string, unknown>)[k];
      },
    });
    const f = kickoffFrame(opts);
    expect(f.marks).toHaveLength(22);
    for (const k of read_) expect(["los", "humanKicks", "templates", "pxPerYard"], k).toContain(k);
    // And the frame is a still: it never reaches the set, the snap or a result label.
    expect(f.setAt).toBe(Infinity);
    expect(f.labels).toEqual([]);
    expect(f.paths).toEqual([]);
  });
});

// ---------------------------------------------------------------- U1: canvas outside the column

describe("U1: the canvas outside the field column is the dark board", () => {
  it("drawField paints panel outside the column and striped turf inside it", () => {
    const v = viewAt(40);
    expect(v.width).toBeGreaterThan(v.columnWidth);
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const y = v.height / 2;
    // Left of the column (if any) and right of it, into the side column.
    if (v.ox > 2) expect(paintedAt(r.fills, v.ox / 2, y)).toBe(COLOR.panel);
    expect(paintedAt(r.fills, v.ox + v.columnWidth + 2, y)).toBe(COLOR.panel);
    expect(paintedAt(r.fills, v.width - 2, y)).toBe(COLOR.panel);
    // Inside the column, between the sidelines: the 5-yard band's stripe (DESIGN.md Field:
    // turf at each goal line, alternating, so the 50 sits between matching bands).
    const stripeAt = (fy: number): string => {
      const band = Math.floor(fy / 5);
      return Math.min(band, 19 - band) % 2 === 0 ? COLOR.turf : COLOR.turfStripe;
    };
    for (const fy of [41, 46, 49, 51, 56, 62]) {
      const cy = (v.cameraY - fy) * v.s;
      expect(paintedAt(r.fills, v.ox + v.columnWidth / 2 + 3, cy), `yard ${fy}`).toBe(stripeAt(fy));
    }
    // The margin outside the sideline: sideline, unstriped.
    expect(paintedAt(r.fills, v.ox + v.s / 2, y)).toBe(COLOR.sideline);
  });

  it("each end zone is in the end zone color of the team whose name it holds: offense at the bottom, defense at the top", () => {
    const m = matchupColors(1, 3);
    for (const teams of [{ offense: m.away, defense: m.home }, { offense: m.home, defense: m.away }]) {
      const r = recorder();
      const v = viewOf(L1280, 105);
      drawField(r.g, v, { ...scene, teams }, 1);
      expect(paintedAt(r.fills, v.ox + v.columnWidth / 2, (v.cameraY - 105) * v.s)).toBe(teams.defense.endZone);
      const vb = viewOf(L1280, 50);
      const rb = recorder();
      drawField(rb.g, vb, { ...scene, teams }, 1);
      expect(paintedAt(rb.fills, vb.ox + vb.columnWidth / 2, (vb.cameraY + 5) * vb.s)).toBe(teams.offense.endZone);
    }
  });
});

// ---------------------------------------------------------------- U9: title screen and copy

describe("U9: new game with a save, and out-of-date copy", () => {
  it("with a save, row 1 reads New game with the note 'replaces your saved game'; no confirm step", () => {
    const s = titleScreen({ hasSave: true, storage: true });
    expect(s.rows[0]?.key).toBe("1");
    expect(s.rows[0]?.label).toBe("New game");
    expect(s.rows[0]?.note).toBe("replaces your saved game");
    expect(s.rows[0]?.action).toBe("newGame");
  });
  it("without a save, there is no note", () => {
    expect(titleScreen({ hasSave: false, storage: true }).rows[0]?.note).toBeUndefined();
  });
  it("app.ts drops 'Challenges aren't in the game yet.' and the engine-names copy", () => {
    const src = readFileSync(join(root, "packages/app/src/ui/app.ts"), "utf8");
    expect(src).not.toContain("Challenges aren't in the game yet");
    expect(src).not.toContain("the engine doesn't name the players in each play yet");
  });
});
