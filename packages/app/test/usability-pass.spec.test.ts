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
import { blend, contrast, overlayBackground, placeOverlay, rgbOf, type Guard } from "../src/ui/overlay";
import { callingFrame, kickoffFrame } from "../src/ui/presnap";
import { settingsScreen, titleScreen } from "../src/ui/screens";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../src/ui/storage";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { catalogLabels } from "../src/ui/text";
import { at, timeline } from "../src/ui/timeline";
import { COLOR, darkTier, FONT_UI, matchupSwatches, SWATCH_FAMILY, SWATCHES, TEAM_END_ZONE, TEAM_OUTLINE } from "../src/ui/tokens";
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

interface Stroked {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly style: string;
  readonly width: number;
}

/** A rounded rectangle filled as a path (DESIGN.md Broadcast: tag pills, toasts, the flag marker). */
type Pill = Fill;

function recorder(): { g: CanvasRenderingContext2D; fills: Fill[]; texts: Text[]; strokedTexts: Stroked[]; pills: Pill[]; clears: Omit<Fill, "style">[] } {
  const fills: Fill[] = [];
  const texts: Text[] = [];
  const strokedTexts: Stroked[] = [];
  const pills: Pill[] = [];
  const clears: Omit<Fill, "style">[] = [];
  let path: { x: number; y: number; w: number; h: number }[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000000", font: "10px sans-serif", globalAlpha: 1, textAlign: "start", textBaseline: "alphabetic" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "beginPath") return () => (path = []);
      if (prop === "roundRect") return (x: number, y: number, w: number, h: number) => path.push({ x, y, w, h });
      if (prop === "fill") return () => pills.push(...path.map((r) => ({ ...r, style: String(target["fillStyle"]) })));
      if (prop === "clearRect") return (x: number, y: number, w: number, h: number) => clears.push({ x, y, w, h });
      if (prop === "fillRect") return (x: number, y: number, w: number, h: number) => fills.push({ x, y, w, h, style: String(target["fillStyle"]) });
      if (prop === "fillText") return (text: string, x: number, y: number) => texts.push({ text, x, y, style: String(target["fillStyle"]), font: String(target["font"]), align: String(target["textAlign"]), baseline: String(target["textBaseline"]) });
      if (prop === "strokeText") return (text: string, x: number, y: number) => strokedTexts.push({ text, x, y, style: String(target["strokeStyle"]), width: Number(target["lineWidth"]) });
      if (prop === "getLineDash") return () => [];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, fills, texts, strokedTexts, pills, clears };
}

/** The color.tag pill a text sits on: a pill centered on the text (DESIGN.md Broadcast: every small word on the grass is on a tag). */
function tagUnder(t: Text, pills: readonly Pill[]): Pill | undefined {
  return pills.find((p) => p.style === COLOR.tag && Math.abs(p.x + p.w / 2 - t.x) < 1e-6 && Math.abs(p.y + p.h / 2 - t.y) < 1e-6);
}

/**
 * Each drawn text is centered on a color.tag pill wider than the text and `height` px tall, drawn
 * before it, and has no stroked outline (DESIGN.md Marks: white on a dark tag pill, superseding the stroke).
 */
function expectTagged(texts: readonly Text[], pills: readonly Pill[], strokes: readonly Stroked[], height: number, padX: number): void {
  for (const t of texts) {
    const p = tagUnder(t, pills);
    expect(p, `tag under ${t.text}`).toBeDefined();
    expect(p?.h).toBe(height);
    expect(p?.w).toBeCloseTo(t.text.length * 7 + 2 * padX, 9);
    expect(t.align).toBe("center");
    expect(t.baseline).toBe("middle");
    expect(strokes.some((k) => k.text === t.text && k.x === t.x && k.y === t.y), `no stroke under ${t.text}`).toBe(false);
  }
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

describe("AC 1: every contrast figure in the spec and DESIGN.md, recomputed from the hex values", () => {
  // [label, a, b, figure as printed]
  const FIGURES: readonly [string, string, string, number][] = [
    // Under the Lights (DESIGN.md Contrast checks, Dark surfaces, all flat), recomputed here as its
    // Still open asks. The navy panel and panelRaise are gone: a panel over the field is an overlay,
    // the call sheet is color.surface, the stage is flat color.bg.
    ["chalk on an overlay (a panel over the field)", COLOR.chalk, COLOR.overlay, 11.76],
    ["chalkSoft on an overlay", COLOR.chalkSoft, COLOR.overlay, 6.17],
    ["chalk focus ring on an overlay (the lowest level)", COLOR.chalk, COLOR.overlay, 11.76],
    ["the overlay against a sheet", COLOR.overlay, COLOR.surface, 1.15],
    ["chalk on a sheet", COLOR.chalk, COLOR.surface, 13.49],
    ["chalkSoft on a sheet", COLOR.chalkSoft, COLOR.surface, 7.07],
    ["the sheet against the stage (flat)", COLOR.surface, COLOR.bg, 1.29],
    ["chalk on the stage (flat)", COLOR.chalk, COLOR.bg, 17.35],
    ["chalkSoft on the stage (flat)", COLOR.chalkSoft, COLOR.bg, 9.09],
    ["chalk on a score box (the well)", COLOR.chalk, COLOR.scoreBox, 17.9],
    ["signal possession glyph on a score box", COLOR.signal, COLOR.scoreBox, 13.22],
    ["signal clock under 2:00 on the bug's segments (color.surface)", COLOR.signal, COLOR.surface, 9.98],
    ["ink on gold (highlighted row)", COLOR.ink, COLOR.gold, 9.95],
    ["ink against signal", COLOR.ink, COLOR.signal, 9.95],
    // Under the Lights (DESIGN.md Contrast checks): the player card is an overlay, chalk on the dark
    // (the paper, paperShade and inkSoft figures are retired with the cream cards).
    ["player card body: chalk on overlay", COLOR.chalk, COLOR.overlay, 11.76],
    ["player card labels: chalkSoft on overlay", COLOR.chalkSoft, COLOR.overlay, 6.17],
    // Field paint on the two flat turf stripes (light / dark), DESIGN.md Contrast checks, Field.
    ["line on turfStripe", COLOR.line, COLOR.turfStripe, 8.34],
    ["line on turf", COLOR.line, COLOR.turf, 10.1],
    ["hash on turfStripe", COLOR.hash, COLOR.turfStripe, 6.6],
    ["hash on turf", COLOR.hash, COLOR.turf, 8.0],
    ["los (the white line of scrimmage core) on turfStripe", COLOR.los, COLOR.turfStripe, 8.34],
    ["los core against its outlineDark casing", COLOR.los, COLOR.outlineDark, 18.11],
    ["outlineDark (an edge, never the carrier) on turfStripe", COLOR.outlineDark, COLOR.turfStripe, 2.17],
    ["outlineDark (an edge, never the carrier) on turf", COLOR.outlineDark, COLOR.turf, 1.79],
    ["signal (first-down line core) on turfStripe", COLOR.signal, COLOR.turfStripe, 5.94],
    ["signal (first-down line core) on turf", COLOR.signal, COLOR.turf, 7.19],
    ["signal core against its casing", COLOR.signal, COLOR.outlineDark, 12.89],
    ["the two lines against each other (white core, gold core)", COLOR.los, COLOR.signal, 1.4],
    ["turfStripe against turf (bands you can see)", COLOR.turfStripe, COLOR.turf, 1.21],
    ["sideline is turf's hex", COLOR.sideline, COLOR.turf, 1],
    // Light-tier fills carry their marks on grass (DESIGN.md Team colors, "Fill vs turf").
    ["slot 0 orange fill on turfStripe", "#F29A2E", COLOR.turfStripe, 4.04],
    ["slot 6 lilac fill on turfStripe", "#B99BE8", COLOR.turfStripe, 3.82],
    ["slot 7 azure fill on turfStripe (the lowest)", "#45A8E6", COLOR.turfStripe, 3.42],
    ["slot 3 silver fill on turfStripe", "#C3CCD3", COLOR.turfStripe, 5.52],
    // Marks, rings and the ball on grass.
    ["line against outlineDark (the two ring colors)", COLOR.line, COLOR.outlineDark, 18.1],
    ["ball against its line outline", COLOR.ball, COLOR.line, 6.89],
    // Team fills against their rings (DESIGN.md Team colors, "Fill vs outline").
    ["slot 0 orange #F29A2E against its outlineDark ring", "#F29A2E", COLOR.outlineDark, 8.78],
    ["slot 1 red #C62F2F against its line ring", "#C62F2F", COLOR.line, 5.06],
    ["slot 2 cobalt #3263D2 against its line ring", "#3263D2", COLOR.line, 5.06],
    ["slot 3 silver #C3CCD3 against its outlineDark ring", "#C3CCD3", COLOR.outlineDark, 11.99],
    ["slot 4 black iron #1D1E22 against its line ring", "#1D1E22", COLOR.line, 15.44],
    ["slot 5 purple #7A4EBA against its line ring", "#7A4EBA", COLOR.line, 5.37],
    ["slot 6 lilac #B99BE8 against its outlineDark ring", "#B99BE8", COLOR.outlineDark, 8.29],
    ["slot 7 azure #45A8E6 against its outlineDark ring", "#45A8E6", COLOR.outlineDark, 7.44],
    // U4: matchup pairs (DESIGN.md Colorblind simulation, "Lowest allowed matchup").
    ["silver against lilac (lowest allowed pair)", "#C3CCD3", "#B99BE8", 1.45],
    ["red against cobalt (fails the rule)", "#C62F2F", "#3263D2", 1.0],
  ];
  it.each(FIGURES)("%s is %d (+-0.05)", (_label, a, b, figure) => {
    expect(Math.abs(c(a, b) - figure)).toBeLessThanOrEqual(0.05);
  });

  // Under the Lights (DESIGN.md Contrast checks): figures over translucent paint, blended in sRGB
  // over the worst pixel. The grass has no light or shade, so the flat light stripe is the worst pixel
  // for everything light on it and the dark stripe for everything dark.
  it("Under the Lights: tags, the midfield name and zone fills, and the marks' carriers keep their figures on the flat stripes", () => {
    const near = (got: number, want: number, what: string): void => expect(Math.abs(got - want), `${what}: ${got.toFixed(2)}`).toBeLessThanOrEqual(0.05);
    const stripe = rgbOf(COLOR.turfStripe);
    const turf = rgbOf(COLOR.turf);
    // color.tag is rgba(7, 12, 22, 0.78).
    expect(COLOR.tag).toBe("rgba(7, 12, 22, 0.78)");
    near(contrast(rgbOf(COLOR.line), blend([7, 12, 22], stripe, 0.78)), 16.32, "line on a tag on the light stripe");
    near(contrast(rgbOf(COLOR.line), blend([7, 12, 22], rgbOf(COLOR.line), 0.78)), 9.71, "line on a tag fully over white paint");
    for (const ez of TEAM_END_ZONE) expect(contrast(rgbOf(COLOR.line), blend([7, 12, 22], rgbOf(ez), 0.78)), ez).toBeGreaterThanOrEqual(13);
    // The big-play chip: chalk on color.tag, 15.72 on turf and 9.35 over white paint.
    near(contrast(rgbOf(COLOR.chalk), blend([7, 12, 22], stripe, 0.78)), 15.72, "chalk on a tag on the light stripe");
    near(contrast(rgbOf(COLOR.chalk), blend([7, 12, 22], rgbOf(COLOR.line), 0.78)), 9.35, "chalk on a tag over white paint");
    // The midfield name (black 0.28) and zone fills (black 0.22) are darker than the grass, so the
    // white ring over them gains.
    for (const g of [turf, stripe]) {
      expect(contrast(rgbOf(COLOR.line), blend([0, 0, 0], g, 0.28))).toBeGreaterThan(contrast(rgbOf(COLOR.line), g));
      expect(contrast(rgbOf(COLOR.line), blend([0, 0, 0], g, 0.22))).toBeGreaterThan(contrast(rgbOf(COLOR.line), g));
    }
    // Every mark on grass has one light part at 3:1 or better on both stripes: the white ring of a
    // dark-tier fill, the fill itself of a light-tier one (the dark ring is only an edge).
    SWATCHES.forEach((fill, k) => {
      const carrier = TEAM_OUTLINE[k] === COLOR.line ? COLOR.line : fill;
      for (const under of [COLOR.turf, COLOR.turfStripe]) expect(c(carrier, under), `slot ${k} on ${under}`).toBeGreaterThanOrEqual(3);
    });
  });

  // DESIGN.md Team colors (Under the Lights, recomputed 2026-11-20), typed in: the slot fills and "Swatch on sheet".
  const SWATCH_TABLE: readonly [number, string, string, number][] = [
    [0, "#F29A2E", "orange", 6.79],
    [1, "#C62F2F", "red", 2.77],
    [2, "#3263D2", "blue", 2.77],
    [3, "#C3CCD3", "neutral", 9.28],
    [4, "#1D1E22", "neutral", 1.1],
    [5, "#7A4EBA", "purple", 2.61],
    [6, "#B99BE8", "purple", 6.42],
    [7, "#45A8E6", "blue", 5.75],
  ];
  it.each(SWATCH_TABLE)("swatch slot %d (%s, %s) is %d on a sheet (+-0.02)", (slot, hex, _family, figure) => {
    expect(SWATCHES[slot]?.toUpperCase()).toBe(hex);
    expect(Math.abs(c(hex, COLOR.surface) - figure)).toBeLessThanOrEqual(0.02);
  });

  it("the swatches on the sheet span 1.10 to 9.28", () => {
    const r = SWATCHES.map((s) => c(s, COLOR.surface));
    expect(Math.abs(Math.min(...r) - 1.1)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(Math.max(...r) - 9.28)).toBeLessThanOrEqual(0.02);
  });

  it("rating bars: the chalkSoft fill on color.track (white at 0.12) is 4.23 on an overlay and 4.86 on a sheet", () => {
    expect(COLOR.track).toBe("rgba(255, 255, 255, 0.12)");
    expect(Math.abs(contrast(rgbOf(COLOR.chalkSoft), blend([255, 255, 255], rgbOf(COLOR.overlay), 0.12)) - 4.23)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(contrast(rgbOf(COLOR.chalkSoft), blend([255, 255, 255], rgbOf(COLOR.surface), 0.12)) - 4.86)).toBeLessThanOrEqual(0.02);
  });

  it("each slot's ring and end zone are DESIGN.md's: dark tier takes color.line, light tier color.outlineDark", () => {
    expect([...TEAM_OUTLINE].map((x) => x.toUpperCase())).toEqual(["outlineDark", "line", "line", "outlineDark", "line", "line", "outlineDark", "outlineDark"].map((k) => COLOR[k as "line" | "outlineDark"].toUpperCase()));
    expect([...TEAM_END_ZONE].map((x) => x.toUpperCase())).toEqual(["#B85A1E", "#CC4A3C", "#3263D2", "#5E6B78", "#62666C", "#7A4EBA", "#7656B0", "#1F6FA8"]);
  });

  // Under the Lights (What changed from Prime Time): color.panel and color.panelRaise are removed.
  it("the navy panel and panelRaise are gone; the levels are the flat stage, the sheet, the overlay and the well", () => {
    for (const k of ["panel", "panelRaise", "surfaceSolid", "bgTop", "bgBottom"]) expect(Object.keys(COLOR), k).not.toContain(k);
    expect([COLOR.bg, COLOR.surface, COLOR.overlay, COLOR.scoreBox].map((x) => x.toUpperCase())).toEqual(["#0A0D14", "#1E2638", "#263046", "#06080D"]);
  });
});

describe("AC 2: the panel is the opaque dark board (U1)", () => {
  const rgba = (s: string): number[] => (s.match(/[\d.]+/g) ?? []).map(Number);
  // Under the Lights: a panel placed over the field is an overlay (DESIGN.md Color: stage and surfaces).
  it("overlayBackground() is COLOR.overlay at alpha 1", () => {
    const [r, g, b, a] = rgba(overlayBackground());
    expect([r, g, b]).toEqual([...rgbOf(COLOR.overlay)]);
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
  // DESIGN.md Team colors (Broadcast), typed in.
  const FAMILY: Readonly<Record<string, string>> = {
    "#F29A2E": "orange",
    "#C62F2F": "red",
    "#3263D2": "blue",
    "#C3CCD3": "neutral",
    "#1D1E22": "neutral",
    "#7A4EBA": "purple",
    "#B99BE8": "purple",
    "#45A8E6": "blue",
  };
  const ORDER = Object.keys(FAMILY);
  const fam = (hex: string): string => FAMILY[hex.toUpperCase()] ?? `unknown ${hex}`;
  const pairs = Array.from({ length: 64 }, (_, i) => [Math.floor(i / 8), i % 8] as const);

  // docs/specs/m2-team-colors.md, section 3: neutral is not a hue, so silver may meet black.
  it.each(pairs)("away %d, home %d: different hues and a luminance ratio of at least 1.4", (a, h) => {
    const m = matchupSwatches(a, h);
    expect(m.away.toUpperCase()).not.toBe(m.home.toUpperCase());
    if (fam(m.away) !== "neutral") expect(fam(m.away)).not.toBe(fam(m.home));
    expect(c(m.away, m.home)).toBeGreaterThanOrEqual(1.4);
  });

  it("home is always SWATCHES[home mod 8]; away is its own slot, or the road white with its road ink in exactly the 26 clash pairs", () => {
    // Section 3's table and section 4's inks, typed in: by home slot, the road slots that wear white.
    const WHITE: readonly (readonly number[])[] = [[0, 3, 6, 7], [1, 2, 5], [1, 2, 5, 7], [0, 3], [4], [1, 2, 5, 6], [0, 5, 6, 7], [0, 2, 6, 7]];
    const ROAD_INK = ["#A85018", "#C62F2F", "#3263D2", "#4A5560", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"];
    let white = 0;
    for (const [a, h] of pairs) {
      const clash = (WHITE[h] as readonly number[]).includes(a);
      if (clash) white++;
      const m = matchupSwatches(a, h);
      expect(m.home.toUpperCase(), `away ${a} home ${h}`).toBe(ORDER[h]);
      expect(m.away.toUpperCase(), `away ${a} home ${h}`).toBe(clash ? "#F4F4F0" : ORDER[a]);
      expect(m.roadInk, `away ${a} home ${h}`).toBe(clash ? ROAD_INK[a] : undefined);
    }
    expect(white).toBe(26);
  });

  it("indices past 8 wrap (mod 8), as league indices can be up to 31", () => {
    for (const [a, h] of [[9, 2], [17, 30], [31, 8]] as const) expect(matchupSwatches(a, h)).toEqual(matchupSwatches(a % 8, h % 8));
  });

  // DESIGN.md Broadcast: there is no green family (a green team would vanish on grass), so red
  // never meets green, the pair red-green color blindness confuses most.
  it("no slot is green, so a matchup never pairs red with green", () => {
    expect(new Set(Object.values(FAMILY)).has("green")).toBe(false);
    expect(SWATCH_FAMILY).not.toContain("green");
    for (const [a, h] of pairs) {
      const m = matchupSwatches(a, h);
      expect([fam(m.away), fam(m.home)], `away ${a} home ${h}`).not.toContain("green");
    }
  });

  // DESIGN.md Contrast checks ("Team chip, swatch, plate and block edges"): black (1.10 on a sheet)
  // and purple, red and cobalt (2.61 to 2.77) fall under 3:1 on the dark, so every swatch carries the
  // tier's 1 px inset ring (0.55 dark tier, 0.35 light tier); the team name is always beside it.
  it("every swatch's edge, its fill or its tier's inset ring, is at least 3.0:1 on the stage, a sheet and an overlay, and the CSS draws the ring", () => {
    expect(SWATCHES).toHaveLength(8);
    for (const s of SWATCHES) {
      const ring = blend([255, 255, 255], rgbOf(s), darkTier(s) ? 0.55 : 0.35);
      for (const level of [COLOR.bg, COLOR.surface, COLOR.overlay]) expect(Math.max(c(s, level), contrast(ring, rgbOf(level))), `${s} on ${level}`).toBeGreaterThanOrEqual(3.0);
    }
    const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // DESIGN.md Prime Time: the bug's team chip became the name plate (hud.teamSwatch in the bug), same ring.
    for (const sel of [".swatch", ".plate"]) {
      const body = new RegExp(`(?:^|\\n|\\})\\s*\\${sel}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      expect(body.replace(/\s+/g, " "), sel).toContain("box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35)");
    }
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

  const games = [playGame(21, "home"), playGame(22, "away"), playGame(22, "home")];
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
    return { frame, v, labels: r.texts.filter((t) => t.text === "Huddle"), strokes: r.strokedTexts, pills: r.pills };
  };
  /** The label's tag pill as a box (DESIGN.md Broadcast: the pill is the label's footprint, 18 px tall, 6 px padding). */
  const pillBox = (t: Text, pills: readonly Pill[]): { x0: number; x1: number; y0: number; y1: number } => {
    const p = tagUnder(t, pills);
    expect(p, `tag under ${t.text}`).toBeDefined();
    const q = p as Pill;
    return { x0: q.x, x1: q.x + q.w, y0: q.y, y1: q.y + q.h };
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

  // DESIGN.md Broadcast: on-field tags are a color.tag pill, Inter 600 14 px color.line, 18 px tall, 6 px padding.
  it("a still Calling frame draws 'Huddle' once, in line on an 18 px color.tag pill, UI font 600 14 px", () => {
    expect(HUDDLE_LABEL).toBe("Huddle");
    const { labels, strokes, pills } = labelIn("offense", 40, null);
    expect(labels).toHaveLength(1);
    const lab = labels[0] as Text;
    expect(lab.style.toUpperCase()).toBe(COLOR.line.toUpperCase());
    expectTagged(labels, pills, strokes, 18, 6);
    expect(lab.font).toContain("600 14px");
    expect(lab.font).toContain(FONT_UI);
  });

  it("with no conflict it sits at the first spot: 1 yard right of the horseshoe's right edge, centered on it", () => {
    // 2nd & 3 at the 40 (line to gain at 43): the defense huddle (centered 10 yards past) is clear of every line.
    for (const firstDown of [null, 43]) {
      const { frame, v, labels, pills } = labelIn("offense", 40, firstDown);
      expect(labels, `firstDown ${firstDown}`).toHaveLength(1);
      const bx = pillBox(labels[0] as Text, pills);
      const huddle = frame.marks.filter((m) => m.huddle).map((m) => at(m.keys, 0));
      const xs = huddle.map((p) => v.ox + (1 + p.x) * v.s);
      const ys = huddle.map((p) => (v.cameraY - p.y) * v.s);
      const edge = Math.max(...xs) + v.markPx / 2;
      expect(Math.abs(bx.x0 - (edge + v.s)), "left edge 1 yard right of the horseshoe").toBeLessThanOrEqual(1);
      expect(Math.abs((bx.y0 + bx.y1) / 2 - (Math.min(...ys) + Math.max(...ys)) / 2), "vertically centered").toBeLessThanOrEqual(1);
    }
  });

  it("1st & 10 (the huddle's center on the line to gain): drawn, and clear of the line to gain, the LOS, the goal lines and every mark", () => {
    const { frame, v, labels, pills } = labelIn("offense", 40, 50);
    // Precondition: the first spot is taken here (it sits on the line to gain), so the rule must move it.
    const huddle = frame.marks.filter((m) => m.huddle).map((m) => at(m.keys, 0));
    const edge = Math.max(...huddle.map((p) => v.ox + (1 + p.x) * v.s)) + v.markPx / 2;
    const ys = huddle.map((p) => (v.cameraY - p.y) * v.s);
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const first = { x0: edge + v.s, x1: edge + v.s + 42, y0: cy - 7, y1: cy + 7 };
    expect(conflicts(first, frame, v, 50)).toContain("line to gain");
    expect(labels).toHaveLength(1);
    expect(conflicts(boxOf(labels[0] as Text, 14), frame, v, 50)).toEqual([]);
    expect(conflicts(pillBox(labels[0] as Text, pills), frame, v, 50)).toEqual([]);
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
      const { frame, v, labels, pills } = labelIn(side, los, fd);
      expect(labels.length, `${side} ${los}`).toBeLessThanOrEqual(1);
      if (labels.length === 1) expect(conflicts(boxOf(labels[0] as Text, 14), frame, v, fd), `${side} at ${los}, line to gain ${fd}`).toEqual([]);
      if (labels.length === 1) expect(conflicts(pillBox(labels[0] as Text, pills), frame, v, fd), `${side} at ${los}, line to gain ${fd} (the pill)`).toEqual([]);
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

  // Amended by docs/specs/m2-main-menu.md (decision 6): Animation speed is row 5, so 6 rows; then by
  // docs/specs/m2-calling-screen-pass.md (Q1): Auto-advance is row 6, so 7; then by
  // docs/specs/m2-auto-defense.md: both moved to row 5, Game pace, so 6. The rows changed, not the rule.
  it("settingsScreen has 6 rows; row 4 is 'Mark label shows', noting Jersey number or Overall rating", () => {
    for (const [v, note] of [["number", "Jersey number"], ["rating", "Overall rating"]] as const) {
      const s = settingsScreen({ textSize: 100, reducedMotion: "system", markLabels: "involved", labelContent: v });
      expect(s.rows).toHaveLength(6);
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
    const t = r.texts.filter((x) => /^\d+$/.test(x.text));
    // DESIGN.md Broadcast mark.label: a color.tag pill 14 px tall with 2 px horizontal padding.
    expectTagged(t, r.pills, r.strokedTexts, 14, 2);
    return t;
  };
  const numSet = new Set(Object.values(numbers).map(String));
  const oRat = new Set(oIds.map((id) => String(ratings[id])));
  const xRat = new Set(xIds.map((id) => String(ratings[id])));

  it("'number': jersey numbers only, Inter 600 12 px in line on a tag pill", () => {
    const t = draw("number");
    expect(t.length).toBeGreaterThan(0);
    for (const x of t) {
      expect(numSet.has(x.text), x.text).toBe(true);
      expect(x.style.toUpperCase()).toBe(COLOR.line.toUpperCase());
      expect(x.font).toContain("600 12px");
      expect(x.font).toContain(FONT_UI);
    }
  });

  it("'rating': the overall only, at the jersey number's size and weight (Inter 600 12 px), in line on a tag pill", () => {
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
      expect(x.font).toContain(FONT_UI);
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

// Amended by DESIGN.md Broadcast (2026-11-15): "Outside the column, the canvas is transparent
// (clearRect), and the stage gradient shows from CSS. The canvas never paints the stage."
describe("U1, as amended by Broadcast: the canvas outside the field column is transparent", () => {
  it("drawField clears the canvas, paints nothing outside the column, sideline in the margin and the 5-yard turf band inside it", () => {
    const v = viewAt(40);
    expect(v.width).toBeGreaterThan(v.columnWidth);
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const y = v.height / 2;
    expect(r.clears).toContainEqual({ x: 0, y: 0, w: v.width, h: v.height });
    // Left of the column (if any) and right of it: no fill, so the stage shows through.
    if (v.ox > 2) expect(paintedAt(r.fills, v.ox / 2, y)).toBeUndefined();
    expect(paintedAt(r.fills, v.ox + v.columnWidth + 2, y)).toBeUndefined();
    expect(paintedAt(r.fills, v.width - 2, y)).toBeUndefined();
    // The margin outside the left sideline: flat sideline.
    expect(paintedAt(r.fills, v.ox + v.s / 2, y)).toBe(COLOR.sideline);
    // Inside the sidelines: the mowing band, turf at each goal line, alternating toward the 50.
    for (const yard of [2, 7, 12, 47, 52, 88, 97]) {
      const k = Math.floor((yard < 50 ? yard : 99 - yard) / 5);
      const cy = (v.cameraY - yard) * v.s;
      const want = k % 2 === 0 ? COLOR.turf : COLOR.turfStripe;
      expect(paintedAt(r.fills, v.ox + v.columnWidth / 2 + 3, cy), `yard ${yard}`).toBe(want);
    }
  });
});

// ---------------------------------------------------------------- U9: title screen and copy

describe("U9: new game with a save, and out-of-date copy", () => {
  it("with a save, row 1 reads Quick play with the note 'replaces your saved game'; no confirm step", () => {
    const s = titleScreen({ hasSave: true, storage: true });
    expect(s.rows[0]?.key).toBe("1");
    expect(s.rows[0]?.label).toBe("Quick play");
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
