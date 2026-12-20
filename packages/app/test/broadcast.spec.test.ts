// Spec tests for the "Broadcast" visual revision in DESIGN.md (art-director, 2026-11-15), written
// by test-writer from DESIGN.md, not the implementation. Every expected value (token values,
// geometry examples, contrast figures, sizes) is typed in from DESIGN.md. Contrast is computed here
// with this file's own WCAG 2.x function, not the app's.
//
// There is no jsdom in the repo, so the DOM criteria are checked through what runs in node: the
// pure layout function, the recording canvas context, and static reads of index.html, styles.css
// (with a small brace-aware CSS reader that keeps @media context) and, for the score bug's cell
// order and the rail's show rule, app.ts source. Those static checks are marked where they appear.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawField, drawFrame, viewOf, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor, MIN_HEIGHT, MIN_WIDTH, playStage, TOP_BAR } from "../src/ui/layout";
import { OVERLAY_IDS, overlaysShown } from "../src/ui/overlay";
import { clipInk, diagramFit, type DiagramFit } from "../src/ui/clipboard";
import { clipDiagramView, paintRules, paintSplash, splashFrame, splashPlay } from "../src/ui/splash";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline } from "../src/ui/timeline";
import * as tokens from "../src/ui/tokens";
import { COLOR, DUR, FONT_DISPLAY, FONT_UI, RADIUS, SHADOW, SWATCHES } from "../src/ui/tokens";
import { COMPLETE } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const appDir = join(import.meta.dirname, "..");
const readText = (p: string): string => readFileSync(join(appDir, p), "utf8");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));

const html = readText("index.html");
const css = readText("src/styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const appSource = readText("src/ui/app.ts");

// ---------------------------------------------------------------- a brace-aware CSS reader

interface Rule {
  /** The enclosing at-rules, outermost first, e.g. ["@media (prefers-reduced-motion: reduce)"]. */
  readonly at: readonly string[];
  readonly selectors: readonly string[];
  readonly decls: Readonly<Record<string, string>>;
}

function parseCss(text: string): Rule[] {
  const out: Rule[] = [];
  const walk = (src: string, at: readonly string[]): void => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) return;
      const head = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (head.startsWith("@")) walk(body, [...at, head.replace(/\s+/g, " ")]);
      else {
        const decls: Record<string, string> = {};
        for (const d of body.split(";")) {
          const k = d.indexOf(":");
          if (k < 0) continue;
          decls[d.slice(0, k).trim()] = d.slice(k + 1).trim();
        }
        out.push({ at, selectors: head.split(",").map((s) => s.trim().replace(/\s+/g, " ")), decls });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
const rules = parseCss(css);
// Rules under `@media (hover: hover)` count as top level: the phone layout spec (Decision 6, PH14)
// moved every :hover rule there, in place, and they must keep meeting the same checks.
const topRules = rules.filter((r) => r.at.length === 0 || (r.at.length === 1 && r.at[0] === "@media (hover: hover)"));
const rootVars: Record<string, string> = Object.fromEntries(topRules.filter((r) => r.selectors.includes(":root")).flatMap((r) => Object.entries(r.decls).filter(([k]) => k.startsWith("--"))));

/** A value with :root custom properties substituted (not --text-scale). */
function resolve(value: string | undefined): string {
  let v = value ?? "";
  for (let i = 0; i < 10; i++) {
    const next = v.replace(/var\((--[a-z0-9-]+)\)/gi, (whole, name: string) => (name === "--text-scale" ? whole : (rootVars[name] ?? whole)));
    if (next === v) break;
    v = next;
  }
  return v;
}
/** Declarations of every top-level rule (no at-rule) whose selector list contains `selector`, later winning. */
function declsFor(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of topRules) if (r.selectors.includes(selector)) Object.assign(out, r.decls);
  return out;
}
/** Lowercase, single spaces, every number written as its shortest form (0.40 is 0.4, 0.90 is 0.9). */
const norm = (s: string | undefined): string =>
  (s ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(^|[^#0-9a-z])(\d*\.\d+|\d+)(?=[^0-9a-z#]|px|ms|%|deg|$)/g, (_m, pre: string, n: string) => `${pre}${String(Number(n))}`)
    .trim();
const kebab = (k: string): string => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// ---------------------------------------------------------------- WCAG 2.x, written for this file

type Rgb = readonly [number, number, number];
function parseColor(s: string): { rgb: Rgb; a: number } {
  const t = s.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(t);
  if (hex) {
    const n = hex[1] as string;
    return { rgb: [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as unknown as Rgb, a: 1 };
  }
  const m = /^rgba?\(([^)]*)\)$/i.exec(t);
  if (!m) throw new Error(`not a color: ${s}`);
  const p = (m[1] as string).split(",").map((x) => Number(x.trim()));
  return { rgb: [p[0], p[1], p[2]] as unknown as Rgb, a: p[3] ?? 1 };
}
const channel = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (c: Rgb): number => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
function ratio(a: Rgb, b: Rgb): number {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** A color (maybe translucent) composited in sRGB over an opaque one. */
function over(top: string | Rgb, under: Rgb, alpha?: number): Rgb {
  const t = typeof top === "string" ? parseColor(top) : { rgb: top, a: 1 };
  const a = alpha ?? t.a;
  return [0, 1, 2].map((i) => (t.rgb[i] as number) * a + (under[i] as number) * (1 - a)) as unknown as Rgb;
}
const rgb = (s: string): Rgb => parseColor(s).rgb;

// ================================================================ Layout: play screen geometry

// Amended by DESIGN.md Prime Time (2026-11-15): the top bar grows to 64 px and the floor to 800x536.
describe("Layout: the top bar and the window floor", () => {
  it("TOP_BAR is 64 and the minimum window is 800x536, and the canvas starts under the bar", () => {
    expect(TOP_BAR).toBe(64);
    expect([MIN_WIDTH, MIN_HEIGHT]).toEqual([800, 536]);
    expect(layoutFor(1280, 720).field.top).toBe(64);
    expect(layoutFor(800, 536).tooSmall).toBe(false);
    expect(layoutFor(800, 535).tooSmall).toBe(true);
  });

  it("styles.css puts the top bar at 64 px and the field layout under it", () => {
    expect(declsFor(".top-bar")["height"]).toBe("64px");
    expect(norm(declsFor(".layout")["inset"])).toBe("64px 0 0 0");
  });
});

describe("Layout, Play screen: playStage centers the field column and the rail together (DESIGN.md examples)", () => {
  // [window w, h, text scale, column width, column left, rail left or null, rail width]
  // DESIGN.md's examples (734, 601, 1132 px) are for the 56 px bar. Prime Time: "the 64 px top bar
  // takes 8 px more height from the column, so the column widths above shrink by a few pixels;
  // playStage and its tests recompute them, and the rule does not change." Recomputed by that rule:
  // floor(55.3 yards * min(w / 55.3, (h - 64) / 50)).
  const EXAMPLES: readonly [number, number, number, number, number, number | null, number][] = [
    // 1280x720: floor(55.3 * 656 / 50) = 725.
    [1280, 720, 1, 725, 95, 95 + 725 + 24, 340],
    // 1024x600: floor(55.3 * 536 / 50) = 592.
    [1024, 600, 1, 592, Math.floor((1024 - (592 + 24 + 340)) / 2), Math.floor((1024 - (592 + 24 + 340)) / 2) + 592 + 24, 340],
    // 1920x1080: floor(55.3 * 1016 / 50) = 1123.
    [1920, 1080, 1, 1123, Math.floor((1920 - (1123 + 24 + 340)) / 2), Math.floor((1920 - (1123 + 24 + 340)) / 2) + 1123 + 24, 340],
  ];
  it.each(EXAMPLES)("%ix%i at text scale %d: a %i px column at x %i, the rail at x %s, %i px wide", (w, h, ts, cw, cl, rl, rw) => {
    const l = layoutFor(w, h);
    const st = playStage(l, ts);
    expect(st.column.width).toBe(cw);
    expect(st.column.left).toBe(cl);
    expect(st.rail).not.toBeNull();
    expect(st.rail?.left).toBe(rl);
    expect(st.rail?.width).toBe(rw);
    // The gap between column and rail is 24 px.
    expect((st.rail?.left ?? 0) - (st.column.left + st.column.width)).toBe(24);
    // The group is centered: the space left of the column and right of the rail differ by at most 1 px.
    const rightSpace = w - ((st.rail?.left ?? 0) + (st.rail?.width ?? 0));
    expect(Math.abs(st.column.left - rightSpace)).toBeLessThanOrEqual(1);
  });

  it("the column runs the full height under the top bar; the rail is inset 16 px top and bottom", () => {
    for (const [w, h] of [[1280, 720], [1024, 600], [1920, 1080]] as const) {
      const l = layoutFor(w, h);
      const st = playStage(l, 1);
      expect(st.column.top).toBe(0);
      expect(st.column.height).toBe(h - TOP_BAR);
      expect(st.rail?.top).toBe(TOP_BAR + 16);
      expect((st.rail?.top ?? 0) + (st.rail?.height ?? 0)).toBe(h - 16);
    }
  });

  it("800x536 (the floor, Prime Time): no rail, the column centered alone", () => {
    const l = layoutFor(800, 536);
    const st = playStage(l, 1);
    expect(st.rail).toBeNull();
    expect(Math.abs(st.column.left * 2 + st.column.width - 800)).toBeLessThanOrEqual(1);
    expect(st.column.height).toBe(536 - TOP_BAR);
  });

  it("1024x600 at 125% text: no rail (the rail would be 420 px and the group no longer fits), the column centered", () => {
    const l = layoutFor(1024, 600);
    const st = playStage(l, 1.25);
    expect(st.rail).toBeNull();
    expect(Math.abs(st.column.left * 2 + st.column.width - 1024)).toBeLessThanOrEqual(1);
  });

  it("rail width is clamp(300, 340 * text scale, 420)", () => {
    const l = layoutFor(2560, 1440);
    const widths = [0.5, 0.8, 1, 1.1, 1.25, 1.5, 2].map((ts) => playStage(l, ts).rail?.width);
    expect(widths).toEqual([300, 300, 340, 374, 420, 420, 420]);
  });

  it("the rail shows exactly when column + 24 + rail fits inside the window less 24 px stage padding each side", () => {
    for (let w = 800; w <= 1400; w += 7) {
      for (const h of [536, 600, 720]) {
        for (const ts of [1, 1.25, 1.5]) {
          const l = layoutFor(w, h);
          const railW = Math.min(420, Math.max(300, 340 * ts));
          const fits = l.column.width + 24 + railW <= w - 48;
          const st = playStage(l, ts);
          expect(st.rail !== null, `${w}x${h} at ${ts}`).toBe(fits);
          if (st.rail === null) expect(Math.abs(st.column.left * 2 + st.column.width - w), `${w}x${h} centered`).toBeLessThanOrEqual(1);
          else {
            // Never off the stage padding, never overlapping the column.
            expect(st.column.left).toBeGreaterThanOrEqual(24);
            expect(st.rail.left + st.rail.width).toBeLessThanOrEqual(w - 24);
          }
        }
      }
    }
  });
});

// ================================================================ Tokens

describe("Tokens: tokens.ts holds DESIGN.md's token table", () => {
  // DESIGN.md Color tables (stage and surfaces; text and accent; field), typed in.
  const COLORS: Readonly<Record<string, string>> = {
    // Under the Lights (DESIGN.md Color: stage and surfaces, chunk 4, all flat): the stage is one flat
    // color.bg; the sheet is opaque. color.bgTop, color.bgBottom, color.panel, color.panelRaise and
    // color.surfaceSolid are removed (What changed from Prime Time).
    bg: "#0A0D14",
    surface: "#1E2638",
    surfaceRaised: "rgba(255, 255, 255, 0.06)",
    // Under the Lights (DESIGN.md Color: stage and surfaces): the overlay level (the player card,
    // Build delta chunk 2) and color.select, the one flat fill of a selected row or card (chunk 1).
    // color.rowRest and color.selectRing are removed (What changed from Prime Time).
    overlay: "#263046",
    select: "rgba(255, 255, 255, 0.10)",
    hairline: "rgba(255, 255, 255, 0.08)",
    hairlineStrong: "rgba(255, 255, 255, 0.14)",
    track: "rgba(255, 255, 255, 0.12)",
    // The win probability chart's one neutral area (DESIGN.md Color: stage and surfaces, art-director 2026-12-19).
    wpArea: "rgba(245, 242, 232, 0.10)",
    chalk: "#F5F2E8",
    chalkSoft: "#A9B3B8",
    gold: "#FFCB3D",
    signal: "#FFCB3D",
    // color.paper, color.paperShade and color.inkSoft are removed: cards are chalk on the dark (chunk 2).
    ink: "#22272B",
    // Under the Lights (DESIGN.md Color: field, chunk 3): the deep turf.
    turf: "#16461D",
    turfStripe: "#1A5422",
    sideline: "#16461D",
    line: "#F5F7F2",
    hash: "#D5E0D2",
    outlineDark: "#0A0D0B",
    ball: "#7A4A1E",
    tag: "rgba(7, 12, 22, 0.78)",
    // color.turfLight is removed: no light or shade on the grass (No gradients).
    // The well (chunk 4).
    scoreBox: "#06080D",
    // The white line of scrimmage, the mown-in midfield name, the dark zone fill and the trail's flat fill.
    los: "#F5F7F2",
    midfieldPaint: "rgba(0, 0, 0, 0.28)",
    zoneFill: "rgba(0, 0, 0, 0.22)",
    trail: "rgba(245, 247, 242, 0.45)",
    // The banner's sub line strip, color.surface at 0.96 (chunk 4).
    bannerStrip: "rgba(30, 38, 56, 0.96)",
    // The clipboard (DESIGN.md Color: the clipboard, main menu only; docs/specs/m2-clipboard-menu.md CL2, revision 2 CL31).
    clipBoard: "#8A5A32",
    clipSheet: "#F3F1EA",
    clipRule: "#DEDDD7",
    clipNote: "#566170",
    clipKey: "#E2E1DB",
    clipHighlight: "#F9DE94",
    clipRing: "rgba(34, 39, 43, 0.45)",
    clipSteel: "#DDE2E8",
    clipSteelDark: "#9AA3AE",
    clipShadow: "rgba(10, 13, 20, 0.45)",
    clipUnder: "#DAD5C8",
  };

  it.each(Object.entries(COLORS))("color.%s is %s", (k, want) => {
    const got = (COLOR as Record<string, string>)[k];
    expect(got, k).toBeDefined();
    expect(parseColor(got as string)).toEqual(parseColor(want));
  });

  it("COLOR holds no color DESIGN.md doesn't list (the retired offense and defense colors are gone)", () => {
    expect(Object.keys(COLOR).sort()).toEqual(Object.keys(COLORS).sort());
  });

  it("canvas shadows: shadow.mark (0.40, 6 px, 0 2), shadow.toast, glow.carrier, and no shadow.field", () => {
    expect(Object.keys(SHADOW).sort()).toEqual(["carrier", "mark", "toast"]);
    const want = {
      mark: ["rgba(0, 0, 0, 0.40)", 6, 2],
      toast: ["rgba(0, 0, 0, 0.40)", 12, 4],
      carrier: ["rgba(245, 247, 242, 0.55)", 8, 0],
    } as const;
    for (const [k, [color, blur, offsetY]] of Object.entries(want)) {
      const s = (SHADOW as Record<string, { color: string; blur: number; offsetY: number }>)[k];
      expect(s, k).toBeDefined();
      expect(parseColor(s?.color ?? ""), k).toEqual(parseColor(color));
      expect([s?.blur, s?.offsetY], k).toEqual([blur, offsetY]);
    }
  });

  // Amended by DESIGN.md Prime Time: dur.tick 360 ms (the odometer, the tracker and the possession
  // slide), dur.snap 320 ms and dur.wipe 220 ms (Motion (UI)).
  // radius.xl is removed (the player card uses radius.lg, What changed from Prime Time).
  it("radii 6, 10, 14, 999 and UI durations 120, 180, 260, 240, 360, 320, 220 ms", () => {
    expect(RADIUS).toEqual({ sm: 6, md: 10, lg: 14, pill: 999 });
    expect(DUR).toEqual({ fast: 120, base: 180, slow: 260, screen: 240, tick: 360, snap: 320, wipe: 220 });
  });

  it("two font families: FONT_UI and FONT_DISPLAY are the Typography variables; font.mono is retired (no FONT_MONO)", () => {
    expect(FONT_UI).toBe('"Inter", system-ui, -apple-system, "Segoe UI", sans-serif');
    expect(FONT_DISPLAY).toBe('"Barlow Condensed", "Inter", system-ui, sans-serif');
    expect(Object.keys(tokens)).not.toContain("FONT_MONO");
  });
});

describe("Tokens: styles.css :root mirrors them in kebab case", () => {
  it.each(Object.keys(COLOR))("color.%s has its kebab-case CSS variable", (k) => {
    const name = `--${kebab(k)}`;
    expect(rootVars[name], name).toBeDefined();
    expect(parseColor(rootVars[name] as string)).toEqual(parseColor((COLOR as Record<string, string>)[k] as string));
  });

  const CSS_TOKENS: Readonly<Record<string, string>> = {
    // Elevation: shadow.3 only (DESIGN.md Elevation).
    "--shadow-3": "0 16px 40px rgba(0, 0, 0, 0.45), 0 4px 12px rgba(0, 0, 0, 0.25)",
    // Radii.
    "--radius-sm": "6px",
    "--radius-md": "10px",
    "--radius-lg": "14px",
    "--radius-pill": "999px",
    // Motion.
    "--dur-fast": "120ms",
    "--dur-base": "180ms",
    "--dur-slow": "260ms",
    "--dur-screen": "240ms",
    "--dur-tick": "360ms",
    "--ease-standard": "cubic-bezier(0.2, 0, 0, 1)",
    "--ease-out": "cubic-bezier(0, 0, 0.2, 1)",
    // Typography.
    "--font-ui": '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
    "--font-display": '"Barlow Condensed", "Inter", system-ui, sans-serif',
  };
  it.each(Object.entries(CSS_TOKENS))("%s is %s", (name, want) => {
    expect(norm(rootVars[name])).toBe(norm(want));
  });

  // Under the Lights, Build delta chunks 1 to 3: the selection's gradient, ring and glow, the resting
  // row fill, the paper, the turf light and radius.xl are gone from :root.
  // Chunk 4, all flat: the stage, top bar and sheen gradients, their stops, the glass fallback's
  // surface-solid, the panel colors and shadow.1 and shadow.2.
  it.each(["--shadow-select", "--select-ring", "--row-rest", "--paper", "--paper-shade", "--ink-soft", "--turf-light", "--radius-xl", "--stage", "--top-bar", "--sheen", "--bg-top", "--bg-bottom", "--panel", "--panel-raise", "--surface-solid", "--shadow-1", "--shadow-2"])("%s is gone from :root", (name) => {
    expect(rootVars[name], name).toBeUndefined();
  });

  it("--select is color.select, one flat fill, not a gradient", () => {
    expect(rootVars["--select"]).not.toMatch(/gradient\(/);
    expect(parseColor(rootVars["--select"] as string)).toEqual(parseColor("rgba(255, 255, 255, 0.10)"));
  });

  it("the stage is one flat color.bg, the body background on every screen (DESIGN.md No gradients)", () => {
    const b = declsFor("body");
    expect(b["background"]).toBe("var(--bg)");
    expect(parseColor(resolve(b["background"]))).toEqual(parseColor("#0A0D14"));
    expect(b["background-image"]).toBeUndefined();
    // Every full-window stage (menu mode, the intro, the window-too-small state) is the same flat fill.
    for (const sel of [".main-menu", ".intro", ".too-small"]) expect(declsFor(sel)["background"], sel).toBe("var(--bg)");
    for (const r of rules) for (const [k, v] of Object.entries(r.decls)) expect(`${k}: ${v}`, r.selectors.join(", ")).not.toMatch(/gradient\(|var\(--stage\)|var\(--sheen\)|var\(--top-bar\)|backdrop-filter/);
  });
});

// ================================================================ Typography: no mono

describe("Typography: font.mono is retired, two families only", () => {
  const srcFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? srcFiles(p) : /\.(ts|css|html)$/.test(f) ? [p] : [];
    });
  const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

  it("no monospace, IBM Plex Mono or Atkinson Hyperlegible anywhere in the app's code, CSS or HTML", () => {
    for (const f of [...srcFiles(join(appDir, "src")), join(appDir, "index.html")]) {
      const code = stripComments(readFileSync(f, "utf8"));
      expect(code, f).not.toMatch(/monospace|plex mono|ibm plex|atkinson|ui-monospace|courier|menlo|consolas/i);
    }
  });

  it("every font-family in styles.css reads --font-ui or --font-display", () => {
    const fams = rules.flatMap((r) => Object.entries(r.decls).filter(([k]) => k === "font-family").map(([, v]) => ({ sel: r.selectors.join(", "), v })));
    expect(fams.length).toBeGreaterThan(0);
    for (const { sel, v } of fams) expect(["var(--font-ui)", "var(--font-display)", "inherit"], sel).toContain(norm(v));
  });

  it("no @import, CDN or Google Fonts link for fonts", () => {
    expect(css).not.toMatch(/@import/);
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|cdn/i);
  });
});

// ================================================================ Rows: rest, selected, off

describe("Rows (hud.playMenu): rest, key hint, selected, off", () => {
  // Under the Lights (DESIGN.md Rows): a row is a line in a list, not a box; no fill at rest.
  it("rest: no fill, radius.md, min height 48, padding 10 14, gap 12, 6 px between rows, weight 500, chalk", () => {
    const d = declsFor(".row");
    expect(d["background"]).toBe("transparent");
    expect(d["border-radius"]).toBe("var(--radius-md)");
    expect(d["min-height"]).toBe("48px");
    expect(norm(d["padding"])).toBe("10px 14px");
    expect(d["gap"]).toBe("12px");
    expect(d["font-weight"]).toBe("500");
    expect(d["color"]).toBe("var(--chalk)");
    expect(declsFor(".rows")["gap"]).toBe("6px");
  });

  it("key hint: at least 24 by 24, radius.sm, surfaceRaised fill, no border, 600 13 px tabular chalkSoft", () => {
    const d = declsFor(".row .key");
    expect(norm(d["min-width"])).toMatch(/^(24px|calc\(24px \* var\(--(?:text|bar)-scale\)\))$/);
    expect(norm(d["height"] ?? d["min-height"])).toMatch(/^(24px|calc\(24px \* var\(--(?:text|bar)-scale\)\))$/);
    expect(d["border-radius"]).toBe("var(--radius-sm)");
    expect(d["background"]).toBe("var(--surface-raised)");
    expect(["0", "none"]).toContain(d["border"]);
    expect(d["font-weight"]).toBe("600");
    expect(norm(d["font-size"])).toMatch(/^(13px|calc\(13px \* var\(--(?:text|bar)-scale\)\))$/);
    expect(d["font-variant-numeric"]).toBe("tabular-nums");
    expect(d["color"]).toBe("var(--chalk-soft)");
  });

  // Under the Lights (DESIGN.md Rows, Approved by Joseph 4): one flat color.select fill, and nothing
  // else: no tint, no ring, no glow, no outline, no lift.
  it.each([".row.hl", ".row:hover", ".row-hl"])("selected (%s): the color.select fill, rgba(255, 255, 255, 0.10), flat", (sel) => {
    const d = declsFor(sel);
    expect(d["background"]).toBe("var(--select)");
    expect(parseColor(resolve(d["background"]))).toEqual(parseColor("rgba(255, 255, 255, 0.10)"));
    expect(d["background-image"]).toBeUndefined();
  });

  it("selected: no ring, glow, outline, lift or border on any rule that paints a selected row or the highlight", () => {
    const sel = topRules.filter((r) => r.selectors.some((x) => /^(\.rows(\.[a-z]+)? > )?\.row(\.hl|:hover)|^\.row-hl/.test(x) && !/\.off/.test(x)));
    expect(sel.length).toBeGreaterThan(3);
    for (const r of sel) {
      const where = r.selectors.join(", ");
      expect(r.decls["box-shadow"] ?? "none", where).toBe("none");
      expect(r.decls["outline"] ?? "none", where).toBe("none");
      expect(r.decls["filter"], where).toBeUndefined();
      for (const [k, v] of Object.entries(r.decls)) {
        if (/^border/.test(k) && k !== "border-radius") expect(["0", "none"], `${where} ${k}: ${v}`).toContain(v);
        // The only transform on a selected row is the accent bar's scaleY: never a lift.
        if (k === "transform") expect(norm(v), where).toMatch(/^scaley\([01]\)$/);
      }
    }
    // The selection's gradient, ring and glow tokens are gone from the rows' rules too.
    for (const r of topRules.filter((x) => x.selectors.some((y) => /\.row/.test(y)))) for (const v of Object.values(r.decls)) expect(v, r.selectors.join(", ")).not.toMatch(/--shadow-select|--select-ring|--row-rest|gradient\(/);
  });

  it("selected: the note turns chalk (a selected row's note states a fact)", () => {
    expect(declsFor(".row.hl .note")["color"]).toBe("var(--chalk)");
  });

  it("selected is not the paper slab: no paper or chalk fill, no hard border, no inverted text color", () => {
    const selRules = topRules.filter((r) => r.selectors.some((s) => /^\.row(\.hl|:hover)$/.test(s)));
    expect(selRules.length).toBeGreaterThan(0);
    for (const r of selRules) {
      for (const [k, v] of Object.entries(r.decls)) {
        if (/^background/.test(k)) {
          expect(v, `${r.selectors.join(", ")} ${k}`).not.toMatch(/--paper|--chalk|--ink/);
          // The retired paper hex (#F5F2E8), typed in: chalk's hex, never a selection fill.
          expect(norm(resolve(v)), `${k}`).not.toContain(norm("#F5F2E8"));
        }
        if (/^border/.test(k) && k !== "border-radius") expect(["0", "none"], `${k}: ${v}`).toContain(v);
        if (k === "color") expect(v).not.toBe("var(--ink)");
      }
    }
  });

  it("selected: a 3 px color.gold accent bar on the left, inset 8 px top and bottom, radius 2 px, growing scaleY 0 to 1 over dur.base ease.standard", () => {
    const bar = declsFor(".row::before");
    expect(bar["width"]).toBe("3px");
    expect(bar["left"]).toBe("0");
    expect(bar["top"]).toBe("8px");
    expect(bar["bottom"]).toBe("8px");
    expect(bar["border-radius"]).toBe("2px");
    expect(bar["background"]).toBe("var(--gold)");
    expect(norm(bar["transform"])).toBe("scaley(0)");
    expect(norm(bar["transition"])).toContain("transform var(--dur-base) var(--ease-standard)");
    expect(norm(declsFor(".row.hl::before")["transform"])).toBe("scaley(1)");
  });

  it("selected: label weight 600, key hint filled gold with ink text (selection is never color alone)", () => {
    expect(declsFor(".row.hl .label")["font-weight"]).toBe("600");
    const k = declsFor(".row.hl .key");
    expect(k["background"]).toBe("var(--gold)");
    expect(k["color"]).toBe("var(--ink)");
  });

  // Amended by DESIGN.md Prime Time (Rows, Pressed): scale(0.98) for dur.fast, the key hint chalk with ink text.
  // Under the Lights: no shadow to transition, only the fill.
  it("fill transitions over dur.base ease.standard (no box-shadow); pressed is scale(0.98) over dur.fast, key hint chalk on ink", () => {
    const t = norm(declsFor(".row")["transition"]);
    expect(t).toMatch(/background(-color|-image)? var\(--dur-base\) var\(--ease-standard\)/);
    expect(t).not.toContain("box-shadow");
    expect(t).toContain("transform var(--dur-fast) var(--ease-standard)");
    expect(norm(declsFor(".row:active")["transform"])).toBe("scale(0.98)");
    const k = declsFor(".row:active .key");
    expect([k["background"], k["color"]]).toEqual(["var(--chalk)", "var(--ink)"]);
  });

  // Under the Lights (DESIGN.md Rows, Keyboard focus): the selected row is the focused row and draws
  // no ring of its own; a focused row that is not the selected one gets the standard 2 px chalk ring.
  it("keyboard focus: no ring on the selected row; a focused row that is not selected gets 2 px color.chalk, offset 2 px", () => {
    expect(declsFor(".row:focus-visible")["outline"]).toBe("none");
    const d = declsFor(".row:focus-visible:not(.hl)");
    expect(norm(d["outline"])).toBe("2px solid var(--chalk)");
    expect(d["outline-offset"]).toBe("2px");
    // No gold ring on a row, for any state.
    for (const r of topRules.filter((x) => x.selectors.some((y) => /^\.row/.test(y)))) expect(r.decls["outline"] ?? "", r.selectors.join(", ")).not.toMatch(/--gold/);
  });

  it("off: no fill, chalkSoft label and key with no fill; selected while off: 1 px dashed rgba(169, 179, 184, 0.6) inset 2 px, no gold anywhere", () => {
    const off = declsFor(".row.off");
    expect(["transparent", "none"]).toContain(off["background"]);
    expect(off["color"]).toBe("var(--chalk-soft)");
    expect(off["opacity"]).toBeUndefined();
    const key = declsFor(".row.off .key");
    expect(["transparent", "none"]).toContain(key["background"]);
    expect(key["color"]).toBe("var(--chalk-soft)");
    const sel = declsFor(".row.off.hl");
    expect(norm(sel["outline"])).toBe("1px dashed rgba(169, 179, 184, 0.6)");
    expect(sel["outline-offset"]).toBe("-2px");
    expect(["transparent", "none"]).toContain(sel["background"]);
    expect(sel["box-shadow"] ?? "none").toBe("none");
    expect(norm(declsFor(".row.off.hl::before")["transform"])).toBe("scaley(0)");
    const selKey = declsFor(".row.off.hl .key");
    expect(["transparent", "none"]).toContain(selKey["background"]);
    expect(selKey["color"]).toBe("var(--chalk-soft)");
    // No rule for an off row uses gold.
    for (const r of topRules.filter((x) => x.selectors.some((s) => s.startsWith(".row.off")))) {
      for (const v of Object.values(r.decls)) expect(v, r.selectors.join(", ")).not.toMatch(/--gold|--select|--signal/);
    }
  });
});

// ================================================================ Motion: reduced motion and UI transitions

describe("Motion (UI): reduced motion makes every UI transition 0 ms", () => {
  const animated = topRules.filter((r) => Object.entries(r.decls).some(([k, v]) => (k === "transition" || k === "animation") && !/^none/.test(v)));
  /** Pseudo-elements that carry a transition or animation (e.g. the selected row's accent bar on ::before). */
  const pseudos = [...new Set(animated.flatMap((r) => r.selectors.flatMap((s) => [...s.matchAll(/::?(before|after)\b/g)].map((m) => m[1] as string))))];

  it("precondition: the stylesheet animates something, including a pseudo-element (the accent bar)", () => {
    expect(animated.length).toBeGreaterThan(0);
    expect(pseudos).toContain("before");
  });

  const kills = (r: Rule): boolean => /^none\b/.test(r.decls["transition"] ?? "") && /^none\b/.test(r.decls["animation"] ?? "");

  it("@media (prefers-reduced-motion: reduce) sets transition and animation to none on every element and on every animated pseudo-element", () => {
    const media = rules.filter((r) => r.at.some((a) => /prefers-reduced-motion:\s*reduce/.test(a)) && kills(r));
    const sels = media.flatMap((r) => r.selectors);
    expect(sels).toContain("*");
    for (const p of pseudos) expect(sels.some((s) => s === `*::${p}` || s === `::${p}` || s === `*:${p}`), `::${p} under the system setting`).toBe(true);
  });

  it("the in-game setting (.reduce-motion on the root) does the same", () => {
    const sels = topRules.filter(kills).flatMap((r) => r.selectors);
    expect(sels).toContain(".reduce-motion *");
    for (const p of pseudos) expect(sels, `::${p} under the in-game setting`).toContain(`.reduce-motion *::${p}`);
    // Set on the document root by the app.
    expect(appSource).toMatch(/document\.documentElement\.classList\.toggle\(\s*"reduce-motion"/);
  });

  it("every transition and animation uses the dur and ease tokens, never a literal duration or curve", () => {
    for (const r of animated) {
      for (const k of ["transition", "animation"]) {
        const v = r.decls[k];
        if (v === undefined || /^none/.test(v)) continue;
        const literals = v.replace(/var\(--[a-z0-9-]+\)/gi, "");
        expect(literals, `${r.selectors.join(", ")} ${k}`).not.toMatch(/\b\d+(\.\d+)?m?s\b|cubic-bezier|\bease(-in|-out|-in-out)?\b|\blinear\b|steps\(/);
        // Prime Time adds dur.tick and dur.wipe (DESIGN.md Motion (UI)), and the timings DESIGN gives
        // in words for menu.enter (--menu-enter, and the clipboard's snap, --menu-enter-clip) and the
        // matchup intro (--intro-*), mirrored as variables.
        expect(v, `${r.selectors.join(", ")} ${k}`).toMatch(/var\(--(dur-(fast|base|slow|screen|tick|wipe)|menu-enter|menu-enter-clip|intro-[a-z-]+)\)/);
        // ease.slam (Prime Time) is the curve for text that slams in.
        expect(v, `${r.selectors.join(", ")} ${k}`).toMatch(/var\(--ease-(standard|out|slam)\)/);
      }
    }
  });

  it("no bounce or overshoot: every ease token's control points stay inside 0..1", () => {
    for (const name of ["--ease-standard", "--ease-out"]) {
      const m = /cubic-bezier\(([^)]*)\)/.exec(rootVars[name] ?? "");
      expect(m, name).not.toBeNull();
      for (const n of (m?.[1] ?? "").split(",").map(Number)) expect(n >= 0 && n <= 1, `${name} ${n}`).toBe(true);
    }
  });

  it("calling to play and play to calling: the incoming screen fades in over dur.screen with ease.out; the calling cards rise 8 px", () => {
    expect(norm(declsFor(".field.screen-in")["animation"])).toMatch(/var\(--dur-screen\) var\(--ease-out\)/);
    expect(norm(declsFor(".play-rail.screen-in")["animation"])).toMatch(/var\(--dur-screen\) var\(--ease-out\)/);
    const panel = norm(declsFor(".panel.screen-in")["animation"]);
    expect(panel).toMatch(/var\(--dur-screen\) var\(--ease-out\)/);
    const name = panel.split(" ")[0] as string;
    const from = rules.find((r) => r.at.some((a) => a === `@keyframes ${name}`) && r.selectors.includes("from"));
    expect(norm(from?.decls["transform"])).toBe("translatey(8px)");
    expect(from?.decls["opacity"]).toBe("0");
  });

  // Amended by DESIGN.md "Broadcast build review" 6: the outgoing screen hides in the same frame;
  // only the incoming screen fades in, and ease.in is removed from the tokens.
  it("no outgoing fade: ease.in is gone from the tokens and the CSS, and no keyframes fade anything out", () => {
    expect(rootVars["--ease-in"]).toBeUndefined();
    expect(css).not.toMatch(/--ease-in\b/);
    // Amended (DESIGN.md Prime Time adds ease.slam and ease.exit, which the canvas banner reads): tokens.EASE has no ease.in.
    expect(Object.keys(tokens.EASE)).not.toContain("in");
    // Prime Time names one fade-out outside the screens: the bug's old down and distance "moves up
    // 8 px and fades over dur.fast" (DESIGN.md "How the bug moves"). It is the only one allowed.
    const fadeOuts = rules.filter((r) => r.at.some((a) => a.startsWith("@keyframes")) && r.selectors.includes("to") && r.decls["opacity"] === "0");
    expect(fadeOuts.map((r) => r.at.join(" "))).toEqual(["@keyframes dd-out"]);
    const ddOut = rules.filter((r) => /^dd-out\b/.test(r.decls["animation"] ?? "")).map((r) => r.selectors.join(", "));
    expect(ddOut.sort()).toEqual([".sit-down.swap .sit-dd-old", ".swap .dd-old"]);
    // The app restarts an entrance on the incoming screen only.
    const body = /private placeOverlays\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).toMatch(/restartAnimation\(/);
    expect(body).not.toMatch(/fade-?out|screen-out/i);
  });

  // Amended by DESIGN.md "Broadcast build review" 5: the rail's result card is dropped.
  it("the rail has no result card: no .rail-in entrance, and renderRail builds no result or why line", () => {
    expect(rules.some((r) => r.selectors.includes(".rail-in"))).toBe(false);
    const body = /private renderRail\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).not.toBe("");
    expect(body).not.toMatch(/rail-result|rail-why|resultLine|whyHeadline|\.why\b|\.result\b/);
    expect(body).toMatch(/"This play"/);
    expect(body).toMatch(/rail-keys/);
  });
});

// ================================================================ HUD: the score bug

// Amended by DESIGN.md Prime Time (2026-11-15, HUD Score bug): the separate pill cells, the 6 by 28
// px team chip and the 34 px score are superseded by one fused bug with team name plates and dark
// score boxes. Every value below is typed in from that section.
// Under the Lights (DESIGN.md Top bar, chunk 4): the bar is a band of stage with no fill, no border
// and no shadow; the bug has its hairlineStrong ring and no shadow.
describe("HUD, score bug (hud.scoreboard): one fused bug on a band of stage", () => {
  it("top bar: no fill, no border, no shadow, no blur, the bug 16 px in, no gold rule", () => {
    const d = declsFor(".top-bar");
    expect(d["background"]).toBe("transparent");
    expect(d["border"]).toBe("0");
    expect(d["box-shadow"]).toBe("none");
    for (const k of ["backdrop-filter", "-webkit-backdrop-filter", "border-bottom", "background-image"]) expect(d[k], k).toBeUndefined();
    expect(norm(d["padding"])).toMatch(/^0 16px/);
    expect(d["align-items"]).toBe("center");
    // No gold rule: no top-bar rule paints a border, outline or background in gold.
    for (const r of topRules.filter((x) => x.selectors.some((s) => s.startsWith(".top-bar")))) {
      for (const [k, v] of Object.entries(r.decls)) if (/^(border|outline|background|box-shadow)/.test(k)) expect(v, `${r.selectors.join(", ")} ${k}`).not.toMatch(/--gold|--signal|255, 203, 61/);
    }
  });

  it("the bug: one unit 48 px tall, radius.md outer corners, overflow hidden, a 1 px hairlineStrong ring and no shadow; segments flush with 1 px hairline dividers", () => {
    const d = declsFor(".bug");
    expect(d["height"]).toBe("48px");
    expect(d["border-radius"]).toBe("var(--radius-md)");
    expect(d["overflow"]).toBe("hidden");
    expect(norm(d["box-shadow"])).toBe("0 0 0 1px var(--hairline-strong)");
    expect(d["gap"]).toBeUndefined();
    expect(norm(declsFor(".bug > .cell + .cell")["border-left"])).toBe("1px solid var(--hairline)");
    expect(norm(declsFor(".cell")["padding"])).toBe("0 14px");
  });

  it("name plate: the team fill set inline with the slot's outline color, padding 0 14, the tier's inset ring (0.35 light, 0.55 dark)", () => {
    expect(norm(declsFor(".plate")["box-shadow"])).toBe(norm("inset 0 0 0 1px rgba(255, 255, 255, 0.35)"));
    for (const sel of [".plate.dark", ".swatch.dark"]) expect(norm(declsFor(sel)["box-shadow"]), sel).toBe(norm("inset 0 0 0 1px rgba(255, 255, 255, 0.55)"));
    expect(norm(declsFor(".swatch")["box-shadow"])).toBe(norm("inset 0 0 0 1px rgba(255, 255, 255, 0.35)"));
    // Dark tier is exactly the four fills DESIGN.md rings in color.line: red, cobalt, black, purple.
    expect(SWATCHES.filter((f) => tokens.darkTier(f)).map((f) => f.toUpperCase())).toEqual(["#C62F2F", "#3263D2", "#1D1E22", "#7A4EBA"]);
    expect(appSource).toMatch(/darkTier\(ink\.fill\) \? "cell plate dark" : "cell plate"/);
    expect(appSource).toMatch(/el\.style\.background = ink\.fill;\s*el\.style\.color = ink\.ring;/);
    expect(readFileSync(join(appDir, "src/ui/dom.ts"), "utf8")).toMatch(/darkTier\(color\) \? "swatch dark" : "swatch"/);
  });

  it("name: type.bugName, display 700 22 px caps, 0.03em, in the plate's outline color; the You tag a scoreBox pill, small 600 chalk, padding 1 6", () => {
    const n = declsFor(".top-bar .name");
    expect(n["font-family"]).toBe("var(--font-display)");
    expect(n["font-weight"]).toBe("700");
    expect(norm(n["font-size"])).toBe("calc(22px * var(--bar-scale))");
    expect(n["text-transform"]).toBe("uppercase");
    expect(n["letter-spacing"]).toBe("0.03em");
    expect(n["color"]).toBe("inherit");
    const y = declsFor(".top-bar .you");
    expect(y["border-radius"]).toBe("var(--radius-pill)");
    expect(y["background"]).toBe("var(--score-box)");
    expect(y["color"]).toBe("var(--chalk)");
    expect(y["font-weight"]).toBe("600");
    expect(norm(y["font-size"])).toBe("calc(12px * var(--bar-scale))");
    expect(norm(y["padding"])).toBe("1px 6px");
  });

  it("timeouts: 14 by 4 px bars, radius 2 px, gap 3 px, 4 px under the name; left in the outline color, spent in it at 0.30", () => {
    const p = declsFor(".pip");
    expect([p["width"], p["height"], p["border-radius"]]).toEqual(["14px", "4px", "2px"]);
    expect(p["background"]).toBe("currentColor");
    expect(p["opacity"]).toBe("0.3");
    expect(declsFor(".pip.on")["opacity"]).toBe("1");
    expect(declsFor(".pips")["gap"]).toBe("3px");
    expect(declsFor(".plate")["gap"]).toBe("4px");
  });

  it("score box: color.scoreBox, min-width 64, padding 0 12; score display 700 44 px tabular, never above 44, min-width 2ch, right aligned, chalk, the largest text in the bar", () => {
    const b = declsFor(".score-box");
    expect(b["background"]).toBe("var(--score-box)");
    expect(b["min-width"]).toBe("64px");
    expect(norm(b["padding"])).toBe("0 12px");
    expect(norm(rootVars["--score-box"])).toBe("#06080d");
    const s = declsFor(".top-bar .score");
    expect(s["font-family"]).toBe("var(--font-display)");
    expect(s["font-weight"]).toBe("700");
    expect(norm(s["font-size"])).toBe("min(calc(44px * var(--bar-scale)), 44px)");
    expect(s["font-variant-numeric"]).toBe("tabular-nums");
    expect(s["min-width"]).toBe("2ch");
    expect(s["text-align"]).toBe("right");
    expect(s["color"]).toBe("var(--chalk)");
    // The odometer clips inside the box.
    expect(s["overflow"]).toBe("hidden");
    const px = (v: string | undefined): number => Number(/(\d+(?:\.\d+)?)px/.exec(v ?? "")?.[1] ?? 0);
    for (const sel of [".top-bar .name", ".clock", ".bar-dd", ".bar-spot", ".period", ".clock-state", ".tag", ".top-bar", ".top-bar .you"]) expect(px(declsFor(sel)["font-size"]), sel).toBeLessThan(44);
  });

  it("possession: a 12 by 7 px color.signal ellipse inside the score box, 6 px left of the digits; the word ball for screen readers", () => {
    const d = declsFor(".poss .dot");
    expect([d["width"], d["height"], d["border-radius"], d["background"]]).toEqual(["12px", "7px", "50%", "var(--signal)"]);
    expect(declsFor(".score-box")["gap"]).toBe("6px");
    expect(appSource).toMatch(/class: "visually-hidden" \}, "ball"/);
  });

  it("game segment: color.surface; period display 700 16 caps chalkSoft, clock ui 700 24 tabular chalk on one baseline; state small chalkSoft right aligned; under 2:00 the clock is signal and the tag is signal on gold at 0.16", () => {
    expect(declsFor(".seg")["background"]).toBe("var(--surface)");
    expect(declsFor(".game")["align-items"]).toBe("flex-end");
    expect(declsFor(".game-line")["align-items"]).toBe("baseline");
    expect(declsFor(".game-line")["gap"]).toBe("6px");
    const pe = declsFor(".period");
    expect([pe["font-family"], pe["font-weight"], pe["text-transform"], pe["color"]]).toEqual(["var(--font-display)", "700", "uppercase", "var(--chalk-soft)"]);
    expect(norm(pe["font-size"])).toBe("calc(16px * var(--bar-scale))");
    const c = declsFor(".clock");
    expect(c["font-weight"]).toBe("700");
    expect(norm(c["font-size"])).toBe("calc(24px * var(--bar-scale))");
    expect(c["font-variant-numeric"]).toBe("tabular-nums");
    expect(c["color"]).toBe("var(--chalk)");
    expect(c["font-family"] ?? "var(--font-ui)").toBe("var(--font-ui)");
    expect(declsFor(".clock.late")["color"]).toBe("var(--signal)");
    const st = declsFor(".clock-state");
    expect(st["color"]).toBe("var(--chalk-soft)");
    expect(norm(st["font-size"])).toBe("calc(12px * var(--bar-scale))");
    const late = declsFor(".late-tag");
    expect(parseColor(late["background"] ?? "")).toEqual(parseColor("rgba(255, 203, 61, 0.16)"));
    expect(late["color"]).toBe("var(--signal)");
    expect(declsFor(".tag")["border-radius"]).toBe("var(--radius-pill)");
    expect(declsFor(".tag")["font-weight"]).toBe("600");
  });

  it("down segment: color.surface (the .seg rule); down and distance display 700 26 px caps chalk, the spot small 600 chalkSoft under it; tempo chalkSoft on surfaceRaised", () => {
    const d = declsFor(".bar-dd");
    expect(d["font-family"]).toBe("var(--font-display)");
    expect(d["font-weight"]).toBe("700");
    expect(norm(d["font-size"])).toBe("calc(26px * var(--bar-scale))");
    expect(d["text-transform"]).toBe("uppercase");
    expect(d["color"]).toBe("var(--chalk)");
    const sp = declsFor(".bar-spot");
    expect([sp["color"], sp["font-weight"]]).toEqual(["var(--chalk-soft)", "600"]);
    expect(declsFor(".down")["flex-direction"]).toBe("column");
    const t = declsFor(".tempo");
    expect([t["background"], t["color"]]).toEqual(["var(--surface-raised)", "var(--chalk-soft)"]);
  });

  it("too narrow: drop key hint labels, then the clock state word, then the key hints; never the score, clock or down and distance", () => {
    const hidden = (cls: string): string[] => topRules.filter((r) => r.decls["display"] === "none").flatMap((r) => r.selectors).filter((s) => s.startsWith(`.top-bar.${cls} `)).map((s) => s.slice(`.top-bar.${cls} `.length));
    expect(hidden("fit-1")).toEqual([".chip-label"]);
    expect(hidden("fit-2")).toEqual([".clock-state"]);
    expect(hidden("fit-3")).toEqual([".bar-keys"]);
    // DESIGN.md "Broadcast build review" 4: then the tempo tag, the Under 2:00 tag, the You tag
    // (visually hidden), type at 100%, 85% with 8 px padding (Prime Time: and a 52 px score box),
    // and names at 16 px.
    expect(hidden("fit-4")).toEqual([".tempo"]);
    expect(hidden("fit-5")).toEqual([".late-tag"]);
    expect(declsFor(".top-bar.fit-6 .you")["clip-path"]).toBe("inset(50%)");
    expect(norm(declsFor(".top-bar.fit-7")["--bar-scale"])).toBe("min(var(--text-scale), 1)");
    expect(declsFor(".top-bar.fit-8")["--bar-scale"]).toBe("0.85");
    expect(norm(declsFor(".top-bar.fit-8 .cell")["padding"])).toBe("0 8px");
    expect(declsFor(".top-bar.fit-8 .score-box")["min-width"]).toBe("52px");
    expect(norm(declsFor(".top-bar.fit-9 .name")["font-size"])).toBe("calc(16px * var(--bar-scale))");
    expect(norm(rootVars["--bar-scale"] ?? declsFor(".top-bar")["--bar-scale"])).toBe("min(var(--text-scale), 1.25)");
    const steps = readFileSync(join(appDir, "src/ui/topbar.ts"), "utf8");
    expect([...steps.matchAll(/"(fit-\d+)"/g)].map((m) => m[1])).toEqual(["fit-1", "fit-2", "fit-3", "fit-4", "fit-5", "fit-6", "fit-7", "fit-8", "fit-9"]);
    // Names are never cut or hidden, at any step.
    for (const r of topRules.filter((x) => x.selectors.some((s) => /^\.top-bar\.fit-\d+/.test(s) && /\.(name|plate)(?![\w-])/.test(s)))) {
      for (const k of ["display", "clip-path", "max-width", "text-overflow", "visibility"]) expect(r.decls[k], `${r.selectors.join(", ")} ${k}`).toBeUndefined();
    }
    const all = topRules.filter((r) => r.decls["display"] === "none").flatMap((r) => r.selectors).filter((s) => s.startsWith(".top-bar"));
    for (const s of all) expect(s).not.toMatch(/\.score|\.clock(?!-state)|\.bar-dd|\.cell\b|\.bug\b|\.plate|\.name/);
  });

  // Static check of app.ts (no jsdom): the plate's and score box's children, and the bug left to
  // right: away plate, away score, home plate, home score, game, down; the tags and keys outside it.
  it("static: plate is name over timeouts and You; score box is possession then digits; the bug is away, home, game, down, with the Under 2:00 and tempo tags outside", () => {
    const body = /private renderTopBar\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).not.toBe("");
    expect(body).toMatch(/el\.append\(h\("span", \{ class: "name" \}, g\.matchup\[t\]\.nickname\), h\("span", \{ class: "plate-sub" \}, pips, t === g\.human \? h\("span", \{ class: "you" \}, "You"\) : null\)\)/);
    expect(body).toMatch(/box\.append\(h\("span", \{ class: "poss" \}[\s\S]*?\), digits\)/);
    expect(body).toMatch(/h\("div", \{ class: "bug" \}, plate\("away"\), scoreBox\("away"\), plate\("home"\), scoreBox\("home"\), game, down\), late, tempo, keys\]/);
  });

  it("the bug's motion: odometer and possession over dur.tick, the down swap (out dur.fast, in dur.base ease.out from 8 px below), one first-down flash after the swap", () => {
    expect(norm(rootVars["--dur-tick"])).toBe("360ms");
    expect(norm(declsFor(".odo .score-now")["animation"])).toMatch(/^odo-in var\(--dur-tick\) var\(--ease-standard\)/);
    expect(norm(declsFor(".odo .score-old")["animation"])).toMatch(/^odo-out var\(--dur-tick\) var\(--ease-standard\)/);
    expect(norm(declsFor(".poss .dot.slide")["animation"])).toMatch(/^poss-slide var\(--dur-tick\) var\(--ease-standard\)/);
    expect(norm(declsFor(".swap .dd-old")["animation"])).toMatch(/^dd-out var\(--dur-fast\)/);
    expect(norm(declsFor(".swap .dd-now")["animation"])).toMatch(/^dd-in var\(--dur-base\) var\(--ease-out\)/);
    const kf = (name: string, sel: string): Record<string, string> => rules.find((r) => r.at.includes(`@keyframes ${name}`) && r.selectors.includes(sel))?.decls ?? {};
    expect(norm(kf("odo-in", "from")["transform"])).toBe("translatey(100%)");
    expect(norm(kf("odo-out", "to")["transform"])).toBe("translatey(-100%)");
    expect(norm(kf("dd-in", "from")["transform"])).toBe("translatey(8px)");
    expect(norm(kf("dd-out", "to")["transform"])).toBe("translatey(-8px)");
    // The first-down flash starts dur.base in (after the swap) and runs 900 ms; ink on signal.
    expect(norm(declsFor(".down.first-down")["animation"])).toContain("calc(var(--dur-base) - var(--fd-since))");
    expect(norm(rootVars["--first-down-flash"])).toBe("900ms");
    expect(tokens.BUG_MOTION.firstDownFlash).toBe(900);
    expect(declsFor(".down.first-down-still")["background"]).toBe("var(--signal)");
    expect(declsFor(".down.first-down-still .bar-dd")["color"]).toBe("var(--ink)");
  });
});

// ================================================================ The play rail

describe("Play screen: the play rail (hud.playRail) is read only, beside the field, never an overlay", () => {
  const tag = /<[a-z]+\b[^>]*\bid="play-rail"[^>]*>/i.exec(html)?.[0] ?? "";

  it("index.html: #play-rail exists, starts hidden, and is not class overlay", () => {
    expect(tag).not.toBe("");
    expect(/\shidden(?=[\s>=/])/.test(tag)).toBe(true);
    const classes = (/\bclass="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/);
    expect(classes).toContain("play-rail");
    expect(classes).not.toContain("overlay");
  });

  it("the rail is not one of the overlays the field-cover rule shows or hides", () => {
    expect(OVERLAY_IDS as readonly string[]).not.toContain("play-rail");
    expect(Object.keys(overlaysShown({ animating: true, markCard: false }))).not.toContain("play-rail");
  });

  it("holds no menu: the rail's markup has no rows or buttons", () => {
    const body = /private renderRail\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).not.toBe("");
    expect(body).not.toMatch(/rowButton|"button"|class: "rows?"/);
  });

  // Static check of app.ts: shown only while a play animates in game mode, and only where playStage gives a rail.
  it("static: shown only during the play, in game mode, when playStage has room for it", () => {
    const body = /private renderRail\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    const show = /const show = ([^;]*);/.exec(body)?.[1] ?? "";
    expect(show).toContain("this.animating");
    expect(show).toMatch(/stage !== null/);
    expect(body).toMatch(/el\.hidden = !show/);
  });

  // Under the Lights (DESIGN.md Play screen, chunk 4): the rail is the field's caption, words on the
  // stage beside it, no cards and no surfaces.
  it("no cards: the rail's blocks have no fill, border, radius or shadow; the rail is inset 16 px top and bottom, its blocks 12 px apart", () => {
    expect(rules.some((r) => r.selectors.some((x) => /\.rail-card\b/.test(x)))).toBe(false);
    expect(appSource).not.toMatch(/rail-card/);
    for (const sel of [".play-rail", ".rail-play", ".rail-keys"]) {
      const d = declsFor(sel);
      for (const k of ["background", "background-color", "border", "border-radius", "box-shadow", "backdrop-filter"]) expect(d[k], `${sel} ${k}`).toBeUndefined();
    }
    // The 16 px inset is playStage's (RAIL.inset, checked above); the rail adds no padding of its own.
    expect(declsFor(".play-rail")["padding"]).toBeUndefined();
    expect(declsFor(".play-rail")["gap"]).toBe("12px");
    const body = /private renderRail\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).toMatch(/class: "rail-play"/);
    expect(body).toMatch(/class: "rail-keys"/);
  });

  it("each team's call in type.row chalk (ui 500, 17 / 1.3), led by that team's side glyph at 14 px", () => {
    const d = declsFor(".rail-calls");
    expect(norm(d["font-size"])).toBe("calc(17px * var(--text-scale))");
    expect([d["font-weight"], d["line-height"], d["color"]]).toEqual(["500", "1.3", "var(--chalk)"]);
    const body = /private renderRail\(\)[\s\S]*?\n {2}\}\n/.exec(appSource)?.[0] ?? "";
    expect(body).toMatch(/sideGlyph\(c\.mark, inks\[c\.team\], SIDE_GLYPH\.calls\)/);
    expect(appSource).toMatch(/const SIDE_GLYPH = \{ situation: 24, calls: 14 \} as const;/);
  });

  it("no glass anywhere: no .glass rule, no backdrop-filter, no @supports fallback for it", () => {
    expect(rules.some((r) => r.selectors.some((x) => /\.glass\b/.test(x)))).toBe(false);
    expect(rules.some((r) => r.at.some((a) => /@supports/.test(a)))).toBe(false);
    expect(css).not.toMatch(/backdrop-filter|--surface-solid/);
    expect(appSource).not.toMatch(/"[^"]*\bglass\b[^"]*"/);
  });
});

// ================================================================ Calling screen

// Under the Lights (DESIGN.md Calling screen, chunk 4): two objects and some words. The call sheet is
// the one sheet; the situation line, the last play and the legend sit on the stage.
describe("Calling screen: content width, two columns, the one call sheet, the legend on the stage", () => {
  it("content at most 1160 px, side padding max(24px, (100% - 1160px) / 2), 24 px top padding", () => {
    expect(norm(declsFor(".panel.screen")["padding"])).toBe(norm("24px max(24px, calc((100% - 1160px) / 2)) 0"));
  });

  it("two columns: minmax(260px, 5fr) 7fr, gap 24", () => {
    const d = declsFor(".panel.wide");
    expect(norm(d["grid-template-columns"])).toBe("minmax(260px, 5fr) 7fr");
    expect(d["column-gap"] ?? d["gap"]).toBe("24px");
  });

  it("the call sheet: color.surface (opaque), 1 px hairline, radius.lg, padding 20 24, no shadow", () => {
    const g = declsFor(".sheet");
    expect(g["background"]).toBe("var(--surface)");
    expect(parseColor(resolve(g["background"])).a).toBe(1);
    expect(norm(g["border"])).toBe("1px solid var(--hairline)");
    expect(g["border-radius"]).toBe("var(--radius-lg)");
    expect(g["box-shadow"]).toBeUndefined();
    expect(norm(g["padding"])).toBe("20px 24px");
    // .ov-menu takes the sheet's padding (it carries .sheet), so no rule of its own overrides it.
    expect(declsFor(".ov-menu")["padding"]).toBeUndefined();
    expect(appSource).toMatch(/h\("section", \{ class: "ov-menu sheet", "aria-label": "Your call" \}/);
  });

  it("the last play and the situation line are words on the stage: no surface class, no padding, no fill", () => {
    // C5 (FUN30, Joseph 2026-12-13): one form, so the section has no compact class any more.
    expect(appSource).toMatch(/h\("section", \{ class: "ov-report", "aria-label": "Last play" \}, playText\)/);
    expect(appSource).not.toMatch(/ov-report compact/);
    expect(appSource).toMatch(/h\("section", \{ class: "situation-plate", "aria-label": "Situation" \}\)/);
    expect(declsFor(".ov-report")["padding"]).toBe("0");
    for (const sel of [".ov-report", ".ov-report.compact", ".situation-plate", ".panel > .situation-plate"]) {
      const d = declsFor(sel);
      for (const k of ["background", "border", "box-shadow"]) expect(d[k], `${sel} ${k}`).toBeUndefined();
    }
  });

  it("inside an overlay a section adds no surface of its own (no surface inside another)", () => {
    const d = declsFor(".panel:not(.screen) > .sheet");
    expect(d).toMatchObject({ background: "transparent", border: "0", padding: "0" });
  });

  it("legend: sticky at the bottom on color.bg at 0.85, no surface, no border, no blur, padding 10 0, type.small", () => {
    const d = declsFor(".panel-foot");
    expect(d["position"]).toBe("sticky");
    expect(d["bottom"]).toBe("0");
    const bg = parseColor(d["background"] ?? "");
    expect(bg.rgb).toEqual(rgb(COLOR.bg));
    expect(bg.a).toBeCloseTo(0.85, 9);
    expect(d["border"]).toBe("0");
    expect(d["border-top"]).toBeUndefined();
    expect(d["backdrop-filter"]).toBeUndefined();
    expect(norm(d["padding"])).toBe("10px 0");
    expect(norm(d["font-size"])).toBe("calc(13px * var(--text-scale))");
  });
});

// ================================================================ Contrast checks (dark surfaces, all flat)

// Under the Lights (DESIGN.md Contrast checks, Dark surfaces): every level is opaque and the stage is
// flat, so each figure is taken on the level itself. The "flat" figures replace the old stage
// gradient's (16.43, 8.61, 1.22, ...). Typed in from DESIGN.md.
describe("Contrast checks: the dark-surface figures, recomputed from the tokens (DESIGN.md Still open)", () => {
  const W: Rgb = [255, 255, 255];
  const stage = rgb(COLOR.bg);
  const sheet = rgb(COLOR.surface);
  const overlay = rgb(COLOR.overlay);
  const well = rgb(COLOR.scoreBox);
  const tol = 0.02;
  const near = (got: number, want: number): void => expect(Math.abs(got - want), `${got.toFixed(3)} vs ${want}`).toBeLessThanOrEqual(tol);
  const atLeast = (got: number, want: number): void => expect(got, `${got.toFixed(3)} vs ${want} or better`).toBeGreaterThanOrEqual(want - tol);

  it("stage (flat color.bg #0A0D14): chalk 17.35, chalkSoft 9.09", () => {
    near(ratio(rgb(COLOR.chalk), stage), 17.35);
    near(ratio(rgb(COLOR.chalkSoft), stage), 9.09);
  });

  it("sheet: chalk 13.49, chalkSoft 7.07; the sheet against the stage 1.29", () => {
    near(ratio(rgb(COLOR.chalk), sheet), 13.49);
    near(ratio(rgb(COLOR.chalkSoft), sheet), 7.07);
    near(ratio(sheet, stage), 1.29);
  });

  it("overlay: chalk 11.76, chalkSoft 6.17; the overlay against a sheet 1.15", () => {
    near(ratio(rgb(COLOR.chalk), overlay), 11.76);
    near(ratio(rgb(COLOR.chalkSoft), overlay), 6.17);
    near(ratio(overlay, sheet), 1.15);
  });

  it("a row at rest has no fill, so it is the level under it: chalk and chalkSoft pass 4.5 on every level", () => {
    for (const under of [stage, sheet, overlay]) {
      expect(ratio(rgb(COLOR.chalk), under)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(COLOR.chalkSoft), under)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("key hint (surfaceRaised over the level): chalkSoft 5.91 on a sheet, 5.13 on an overlay, higher on the stage", () => {
    near(ratio(rgb(COLOR.chalkSoft), over(COLOR.surfaceRaised, sheet)), 5.91);
    near(ratio(rgb(COLOR.chalkSoft), over(COLOR.surfaceRaised, overlay)), 5.13);
    expect(ratio(rgb(COLOR.chalkSoft), over(COLOR.surfaceRaised, stage))).toBeGreaterThan(5.91);
  });

  // DESIGN.md Contrast checks, "Selected row or card": color.select over the level under it,
  // everything on it in chalk, the gold bar against that fill, ink on the gold key hint.
  it("ink on the gold key hint 9.95", () => {
    near(ratio(rgb(COLOR.ink), rgb(COLOR.gold)), 9.95);
  });

  it.each([
    ["a sheet (color.surface)", COLOR.surface, 9.9, 7.32],
    ["an overlay (color.overlay)", COLOR.overlay, 8.61, 6.37],
    ["the flat stage (color.bg)", COLOR.bg, 13.66, 10.1],
  ] as const)("selected row on %s: chalk and the gold bar are DESIGN.md's figures", (_n, level, chalkFig, goldFig) => {
    const sel = over(COLOR.select, rgb(level));
    near(ratio(rgb(COLOR.chalk), sel), chalkFig);
    near(ratio(rgb(COLOR.gold), sel), goldFig);
  });

  // The canvas toast is gone (What changed from Prime Time); the moment banner's sub line is the strip over the field.
  it("moment banner sub line: chalk on color.bannerStrip 12.0 or better over any field pixel, white paint and end zones included", () => {
    const strip = parseColor(COLOR.bannerStrip);
    expect(strip.rgb).toEqual(sheet);
    expect(strip.a).toBeCloseTo(0.96, 9);
    for (const u of [COLOR.turf, COLOR.turfStripe, COLOR.line, COLOR.hash, ...tokens.TEAM_END_ZONE]) atLeast(ratio(rgb(COLOR.chalk), over(COLOR.bannerStrip, rgb(u))), 12.0);
  });

  it("score box (the well): chalk 17.9; the signal possession glyph on it 13.22", () => {
    near(ratio(rgb(COLOR.chalk), well), 17.9);
    near(ratio(rgb(COLOR.signal), well), 13.22);
  });

  it("bug game and down segments (color.surface): chalk 13.49, chalkSoft 7.07, the signal clock under 2:00 9.98; the Under 2:00 tag over the stage 9.25", () => {
    expect(declsFor(".seg")["background"]).toBe("var(--surface)");
    near(ratio(rgb(COLOR.chalk), sheet), 13.49);
    near(ratio(rgb(COLOR.chalkSoft), sheet), 7.07);
    near(ratio(rgb(COLOR.signal), sheet), 9.98);
    near(ratio(rgb(COLOR.signal), over(COLOR.signal, stage, 0.16)), 9.25);
  });

  it("name plate (flat team fill): the name and timeouts in the slot's outline color, 5.06 or better (red and cobalt lowest)", () => {
    const figs = SWATCHES.map((f, i) => ratio(rgb(tokens.TEAM_OUTLINE[i] as string), rgb(f)));
    for (const [i, x] of figs.entries()) expect(x, SWATCHES[i]).toBeGreaterThanOrEqual(4.5);
    near(Math.min(...figs), 5.06);
  });

  /** The team block inset ring by tier (DESIGN.md Contrast checks, "Team chip, swatch, plate and block edges"). */
  const ringFor = (f: string): Rgb => over(tokens.darkTier(f) ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0.35)", rgb(f));

  it("team block edges: black is 1.10 on a sheet without its ring; with it, 4.67 against an overlay, 5.36 a sheet, 6.89 the stage, 7.10 a score box", () => {
    near(ratio(rgb("#1D1E22"), sheet), 1.1);
    near(ratio(ringFor("#1D1E22"), overlay), 4.67);
    near(ratio(ringFor("#1D1E22"), sheet), 5.36);
    near(ratio(ringFor("#1D1E22"), stage), 6.89);
    near(ratio(ringFor("#1D1E22"), well), 7.1);
  });

  it("every slot's block keeps 3:1 against every dark level, by its fill or its inset ring", () => {
    for (const f of SWATCHES)
      for (const [name, level] of [["stage", stage], ["sheet", sheet], ["overlay", overlay], ["well", well]] as const) expect(Math.max(ratio(rgb(f), level), ratio(ringFor(f), level)), `${f} on ${name}`).toBeGreaterThanOrEqual(3);
    void W;
  });

  it("drive tracker: the track against the stage 1.35 (decorative); the gold first-down marker against the track 9.48; the ball's white outline 13.31", () => {
    const track = over(COLOR.track, stage);
    near(ratio(track, stage), 1.35);
    near(ratio(rgb(COLOR.signal), track), 9.48);
    near(ratio(rgb(COLOR.line), track), 13.31);
  });

  it("rating bars: chalkSoft on color.track 4.23 on an overlay, 4.86 on a sheet", () => {
    near(ratio(rgb(COLOR.chalkSoft), over(COLOR.track, overlay)), 4.23);
    near(ratio(rgb(COLOR.chalkSoft), over(COLOR.track, sheet)), 4.86);
  });

  it("focus ring (2 px chalk): 11.76 or better against every level", () => {
    for (const level of [stage, sheet, overlay, well]) atLeast(ratio(rgb(COLOR.chalk), level), 11.76);
  });
});

// ================================================================ Field: flat grass, no field shadow, the cased lines, mark shadows

interface Op {
  readonly op: string;
  readonly fillStyle: unknown;
  readonly strokeStyle: string;
  readonly lineWidth: number;
  readonly lineCap: string;
  readonly dash: readonly number[];
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly args: readonly number[];
  readonly text?: string;
}
interface Grad {
  readonly kind: "radial";
  readonly args: readonly number[];
  readonly stops: [number, string][];
}
function recorder(): { g: CanvasRenderingContext2D; ops: Op[]; grads: Grad[]; gradCalls: string[] } {
  const ops: Op[] = [];
  const grads: Grad[] = [];
  const gradCalls: string[] = [];
  let dash: number[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000000", strokeStyle: "#000000", font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, lineCap: "butt", shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", shadowOffsetY: 0, textAlign: "start", textBaseline: "alphabetic" };
  const log = (op: string, args: number[], text?: string): void => {
    ops.push({ op, fillStyle: state["fillStyle"], strokeStyle: String(state["strokeStyle"]).toUpperCase(), lineWidth: Number(state["lineWidth"]), lineCap: String(state["lineCap"]), dash: [...dash], shadowBlur: Number(state["shadowBlur"]), shadowColor: String(state["shadowColor"]), args, ...(text === undefined ? {} : { text }) });
  };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "setLineDash") return (d: number[]) => (dash = [...d]);
      if (prop === "getLineDash") return () => [...dash];
      if (prop === "createRadialGradient")
        return (...args: number[]) => {
          gradCalls.push(prop);
          const gr: Grad & { addColorStop: (o: number, c: string) => void } = { kind: "radial", args, stops: [], addColorStop: (o, c) => gr.stops.push([o, c]) };
          grads.push(gr);
          return gr;
        };
      if (prop === "createLinearGradient" || prop === "createConicGradient")
        return () => {
          gradCalls.push(prop);
          return { addColorStop: () => undefined };
        };
      if (prop === "fillText" || prop === "strokeText") return (s: string, ...a: number[]) => log(prop, a, String(s));
      if (prop === "stroke" || prop === "strokeRect" || prop === "fill" || prop === "fillRect") return (...a: number[]) => log(prop, a);
      if (prop in target) return target[prop];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops, grads, gradCalls };
}

/** The strokes that follow each 5 px round-capped outlineDark casing: the cores of the cased lines, in paint order. */
function casedCores(ops: readonly Op[]): { casing: Op; core: Op | undefined }[] {
  return ops.flatMap((o, i) => (o.op === "stroke" && o.strokeStyle === COLOR.outlineDark.toUpperCase() && o.lineWidth === 5 && o.lineCap === "round" ? [{ casing: o, core: ops.slice(i + 1).find((x) => x.op === "stroke") }] : []));
}

const templates = parseTemplates(readJson("data/ui/templates.json"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };

// Under the Lights (DESIGN.md Field, No gradients, Build delta chunk 3): the turf light and the field
// shadow are gone. The grass is two flat stripes and the column casts no shadow.
describe("Field: flat grass with no light or shade, no field shadow, the cased lines, mark shadows", () => {
  const l = layoutFor(1280, 720, templates.field);
  const stageCol = playStage(l, 1).column;
  const v = viewOf({ ...l, column: stageCol }, cameraAt(40, l.visibleYards, templates.field.losFromTop));
  const scene = { los: 40, firstDown: 50, bottomName: "Bears", topName: "Lions", endZoneYards: 10, homeName: "Lions" };

  it("no turf light: drawField makes no canvas gradient call and every fill is one flat color", () => {
    const r = recorder();
    drawField(r.g, v, scene, 1);
    expect(r.gradCalls).toEqual([]);
    const fills = r.ops.filter((o) => o.op === "fill" || o.op === "fillRect" || o.op === "fillText");
    expect(fills.length).toBeGreaterThan(0);
    for (const o of fills) expect(typeof o.fillStyle, `${o.op}`).toBe("string");
  });

  it("nothing lightens the grass: after the stripes, no translucent white fill is painted over the column", () => {
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const turfFills = r.ops.map((o, i) => [o, i] as const).filter(([o]) => o.op === "fillRect" && [COLOR.turf, COLOR.turfStripe].map((c) => c.toUpperCase()).includes(String(o.fillStyle).toUpperCase()));
    expect(turfFills.length).toBeGreaterThan(0);
    const after = r.ops.slice((turfFills[turfFills.length - 1]?.[1] ?? 0) + 1).filter((o) => o.op === "fill" || o.op === "fillRect");
    for (const o of after) {
      const c = parseColor(String(o.fillStyle));
      if (c.a < 1) expect(Math.max(...c.rgb), `${String(o.fillStyle)} is a tint over the grass`).toBe(0);
    }
  });

  it("no field shadow: nothing drawField paints casts a shadow, even with stage beside the column", () => {
    expect(v.width).toBeGreaterThan(v.columnWidth);
    expect(Object.keys(SHADOW)).not.toContain("field");
    const r = recorder();
    drawField(r.g, v, scene, 1);
    for (const o of r.ops) expect(o.shadowBlur === 0 || parseColor(o.shadowColor).a === 0, `${o.op} blur ${o.shadowBlur}`).toBe(true);
  });

  // Amended by the booth spec ("Tests to add or change"), then by the clipboard spec (CL14): the
  // splash is the play drawn on the clipboard's paper, its rules and marks; shadowBlur 0 on every draw.
  it("no field shadow on the splash either", () => {
    const fit = diagramFit(512, 445) as DiagramFit;
    const sv = clipDiagramView(fit, (s) => Math.max(14, 1.4 * s));
    const personnel = readJson("data/engine/personnel.json") as { offense: Record<string, Record<string, number>>; packages: Record<string, Record<string, number>> };
    const art = (call: { formation: string; pkg: string; play: string; preset: string }, s: number) => splashFrame(templates, { offense: personnel.offense[call.formation] ?? {}, defense: personnel.packages[call.pkg] ?? {} }, s, call);
    const p = splashPlay(art, sv, 4);
    const r = recorder();
    paintRules(r.g, sv, fit.yards);
    for (let step = 0; step < p.steps; step += 5) {
      paintSplash(r.g, sv, p, step, 1, clipInk(null));
      paintSplash(r.g, sv, p, step, 1, clipInk({ away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" } }));
    }
    expect(r.ops.length).toBeGreaterThan(100);
    for (const o of r.ops) expect(o.shadowBlur, `${o.op} shadowBlur`).toBe(0);
    expect(r.gradCalls).toEqual([]);
  });

  it("first-down line: solid color.signal 3 px over a 5 px color.outlineDark casing, round caps, never dashed", () => {
    const r = recorder();
    drawField(r.g, v, scene, 1);
    const core = r.ops.filter((o) => o.op === "stroke" && o.strokeStyle === COLOR.signal.toUpperCase());
    expect(casedCores(r.ops).map((c) => c.core?.strokeStyle)).toEqual([COLOR.los.toUpperCase(), COLOR.signal.toUpperCase()]);
    expect(core.length).toBeGreaterThan(0);
    for (const o of core) {
      expect(o.lineWidth).toBe(3);
      expect(o.dash).toEqual([]);
      expect(o.lineCap).toBe("round");
    }
    const coreAt = r.ops.indexOf(core[0] as Op);
    const casing = r.ops.slice(0, coreAt).filter((o) => o.op === "stroke" && o.strokeStyle === COLOR.outlineDark.toUpperCase() && o.lineWidth === 5);
    expect(casing.length).toBeGreaterThan(0);
    for (const o of casing) {
      expect(o.dash).toEqual([]);
      expect(o.lineCap).toBe("round");
    }
  });

  // Under the Lights (DESIGN.md Field, field.scrimmageLine, Approved by Joseph 3): the core is white
  // (color.los, the same hex as the paint), so the line is the stroke right after its casing.
  it("line of scrimmage: solid color.los (white, #F5F7F2) 3 px over a 5 px color.outlineDark casing, round caps", () => {
    expect(parseColor(COLOR.los)).toEqual(parseColor("#F5F7F2"));
    const r = recorder();
    drawField(r.g, v, { ...scene, firstDown: null }, 1);
    const cased = casedCores(r.ops);
    expect(cased).toHaveLength(1);
    const { casing, core } = cased[0] as { casing: Op; core: Op | undefined };
    expect(casing.dash).toEqual([]);
    expect(core?.strokeStyle).toBe(COLOR.los.toUpperCase());
    expect(core?.lineWidth).toBe(3);
    expect(core?.dash).toEqual([]);
    expect(core?.lineCap).toBe("round");
  });

  it("canvas shadows never fall on labels or tags: every text is drawn with no shadow", () => {
    const tl = timeline({ event: COMPLETE, runoffSeconds: 0 }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: l.s, markPx: l.markPx, motion });
    const ids = tl.marks.map((m) => m.playerId);
    const opts: FrameOpts = { numbers: Object.fromEntries(ids.map((id, i) => [id, i + 1])), ratings: Object.fromEntries(ids.map((id, i) => [id, 50 + i])), labelContent: "rating", focused: null, markLabels: "all", routeAlpha: 1, textScale: 1 };
    const fv = viewOf({ ...l, column: stageCol }, cameraAt(COMPLETE.before.spot, l.visibleYards, templates.field.losFromTop));
    for (const t of [0, tl.total]) {
      const r = recorder();
      drawFrame(r.g, fv, tl, t, opts);
      const texts = r.ops.filter((o) => o.op === "fillText" || o.op === "strokeText");
      expect(texts.length).toBeGreaterThan(0);
      for (const o of texts) expect(o.shadowBlur === 0 || parseColor(o.shadowColor).a === 0, `"${o.text}" at t ${t}`).toBe(true);
      // Mark shadows are shadow.mark (blur 6), the carrier glow (blur 8) or shadow.toast (12); no field shadow.
      const blurs = new Set(r.ops.filter((o) => o.shadowBlur > 0 && parseColor(o.shadowColor).a > 0).map((o) => o.shadowBlur));
      expect(blurs.size).toBeGreaterThan(0);
      for (const b of blurs) expect([6, 8, 12], `blur ${b}`).toContain(b);
    }
  });
});
