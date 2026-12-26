// Spec check for DESIGN.md revision "Under the Lights" (approved by Joseph 2026-11-27, with the
// all-flat amendment), written by test-writer from DESIGN.md alone. Every expected value below is
// typed in from DESIGN.md (Tokens, Team colors, Contrast checks, Typography, HUD, Layout, Main menu,
// Build delta), never read from the build. Contrast is computed with this file's own WCAG 2.x
// helper; translucent colors are blended in sRGB over the base the spec names (its worst pixel).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import * as tokens from "../src/ui/tokens";
import { COLOR, DUR, EASE, FONT_DISPLAY, FONT_UI, RADIUS, SHADOW, SWATCHES, TEAM_END_ZONE, TEAM_MARKER, TEAM_OUTLINE } from "../src/ui/tokens";

const appDir = join(import.meta.dirname, "..");
const srcDir = join(appDir, "src");
const rawCss = readFileSync(join(srcDir, "styles.css"), "utf8");
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

// ---------------------------------------------------------------- a small brace-aware CSS reader

interface CssRule {
  readonly at: readonly string[];
  readonly selector: string;
  readonly decls: ReadonlyArray<readonly [string, string]>;
}

function readCss(text: string): CssRule[] {
  const out: CssRule[] = [];
  const walk = (src: string, at: readonly string[]): void => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) return;
      const head = src.slice(i, open).trim().replace(/\s+/g, " ");
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (head.startsWith("@") && body.includes("{")) walk(body, [...at, head]);
      else {
        const decls: [string, string][] = [];
        for (const d of body.split(";")) {
          const k = d.indexOf(":");
          if (k < 0) continue;
          decls.push([d.slice(0, k).trim(), d.slice(k + 1).trim()]);
        }
        out.push({ at, selector: head, decls });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}

const rules = readCss(css);
const rootRule = rules.find((r) => r.at.length === 0 && r.selector === ":root");
const rootVars = new Map<string, string>(rootRule ? rootRule.decls.filter(([k]) => k.startsWith("--")) : []);
const decl = (selector: string, prop: string): string | undefined => {
  const hits = rules.filter((r) => r.at.length === 0 && r.selector === selector).flatMap((r) => r.decls.filter(([k]) => k === prop));
  return hits.length > 0 ? (hits[hits.length - 1] as readonly [string, string])[1] : undefined;
};

// ---------------------------------------------------------------- colors and WCAG contrast

interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function parseColor(s: string): Rgba {
  const t = s.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(t);
  if (hex) {
    const n = parseInt(hex[1] as string, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(t);
  if (!fn) throw new Error(`not a color: ${s}`);
  return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]), a: fn[4] === undefined ? 1 : Number(fn[4]) };
}

/** Two color strings are the same color (hex case, 0.1 vs 0.10). */
function sameColor(a: string, b: string): boolean {
  const x = parseColor(a);
  const y = parseColor(b);
  return x.r === y.r && x.g === y.g && x.b === y.b && Math.abs(x.a - y.a) < 1e-9;
}

/** `top` alpha-composited over `base` in sRGB, unrounded. The base is taken as opaque. */
function over(top: string, ...bases: string[]): Rgba {
  let under = parseColor(bases[bases.length - 1] as string);
  for (let k = bases.length - 2; k >= 0; k--) under = blendOn(parseColor(bases[k] as string), under);
  return blendOn(parseColor(top), under);
}
function blendOn(t: Rgba, u: Rgba): Rgba {
  return { r: t.a * t.r + (1 - t.a) * u.r, g: t.a * t.g + (1 - t.a) * u.g, b: t.a * t.b + (1 - t.a) * u.b, a: 1 };
}

const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (c: Rgba): number => 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
const asRgb = (c: string | Rgba): Rgba => (typeof c === "string" ? parseColor(c) : c);
function ratio(a: string | Rgba, b: string | Rgba): number {
  const x = lum(asRgb(a));
  const y = lum(asRgb(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Machado, Oliveira and Fernandes (2009), severity 1.0 (DESIGN.md Colorblind simulation, step 2).
// Folding each matrix with the luminance weights gives DESIGN.md's own weight rows (protanopia
// 0.1140 R + 0.7827 G + 0.1034 B and so on), which is checked below.
type Mat = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
const MACHADO: Record<"protanopia" | "deuteranopia" | "tritanopia", Mat> = {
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
const IDENTITY: Mat = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
function simLum(hex: string, m: Mat): number {
  const c = parseColor(hex);
  const v = [linear(c.r), linear(c.g), linear(c.b)] as const;
  const out = m.map((row) => Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
  return 0.2126 * (out[0] as number) + 0.7152 * (out[1] as number) + 0.0722 * (out[2] as number);
}
const simRatio = (a: string, b: string, m: Mat): number => {
  const x = simLum(a, m);
  const y = simLum(b, m);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const TOL = 0.02;

// ---------------------------------------------------------------- Tokens: value for value

// DESIGN.md Tokens, Color: stage and surfaces / text and accent / field. color.driveBand has no
// fixed value ("the fill of the team with the ball, solid"), so it is not in the table.
const SPEC_COLOR: Readonly<Record<string, string>> = {
  bg: "#0A0D14",
  surface: "#1E2638",
  overlay: "#263046",
  scoreBox: "#06080D",
  surfaceRaised: "rgba(255, 255, 255, 0.06)",
  select: "rgba(255, 255, 255, 0.10)",
  hairline: "rgba(255, 255, 255, 0.08)",
  hairlineStrong: "rgba(255, 255, 255, 0.14)",
  track: "rgba(255, 255, 255, 0.12)",
  bannerStrip: "rgba(30, 38, 56, 0.96)",
  chalk: "#F5F2E8",
  chalkSoft: "#A9B3B8",
  gold: "#FFCB3D",
  signal: "#FFCB3D",
  ink: "#22272B",
  turf: "#16461D",
  turfStripe: "#1A5422",
  sideline: "#16461D",
  line: "#F5F7F2",
  hash: "#D5E0D2",
  los: "#F5F7F2",
  outlineDark: "#0A0D0B",
  ball: "#7A4A1E",
  tag: "rgba(7, 12, 22, 0.78)",
  midfieldPaint: "rgba(0, 0, 0, 0.28)",
  zoneFill: "rgba(0, 0, 0, 0.22)",
  trail: "rgba(245, 247, 242, 0.45)",
  // The win probability chart's one neutral area (DESIGN.md Color: stage and surfaces, art-director 2026-12-19).
  wpArea: "rgba(245, 242, 232, 0.10)",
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
const kebab = (name: string): string => `--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
const colorTable = Object.entries(SPEC_COLOR);

describe("Tokens: tokens.ts COLOR matches the DESIGN.md color tables value for value", () => {
  it.each(colorTable)("color.%s is %s", (name, value) => {
    const got = (COLOR as Record<string, string>)[name];
    expect(got, `COLOR.${name}`).toBeDefined();
    expect(sameColor(got as string, value), `COLOR.${name} = ${got}`).toBe(true);
  });

  it("COLOR holds exactly the DESIGN.md color tokens, no more (color.driveBand is the team fill, not a constant)", () => {
    expect(Object.keys(COLOR).sort()).toEqual(Object.keys(SPEC_COLOR).sort());
  });
});

describe("Tokens: the styles.css :root block mirrors every color token, in kebab case", () => {
  it.each(colorTable)("%s: --kebab-name in :root is %s", (name, value) => {
    const v = rootVars.get(kebab(name));
    expect(v, `${kebab(name)} in :root`).toBeDefined();
    expect(sameColor(v as string, value), `${kebab(name)}: ${v}`).toBe(true);
  });

  it("the :root background is the flat stage, var(--bg)", () => {
    expect(rootRule?.decls.find(([k]) => k === "background")?.[1]).toBe("var(--bg)");
  });
});

describe("Tokens: Elevation, radii, motion and the font variables", () => {
  it("shadow.3 is the one CSS shadow: 0 16px 40px rgba(0, 0, 0, 0.45), 0 4px 12px rgba(0, 0, 0, 0.25)", () => {
    expect(rootVars.get("--shadow-3")?.replace(/\s+/g, " ")).toBe("0 16px 40px rgba(0, 0, 0, 0.45), 0 4px 12px rgba(0, 0, 0, 0.25)");
  });

  it("canvas shadows: shadow.mark 0.40 / 6 / 0,2; shadow.toast 0.40 / 12 / 0,4; glow.carrier line at 0.55 / 8 / 0,0; nothing else", () => {
    expect(Object.keys(SHADOW).sort()).toEqual(["carrier", "mark", "toast"]);
    const want = {
      mark: ["rgba(0, 0, 0, 0.40)", 6, 2],
      toast: ["rgba(0, 0, 0, 0.40)", 12, 4],
      carrier: ["rgba(245, 247, 242, 0.55)", 8, 0],
    } as const;
    for (const [k, [color, blur, offsetY]] of Object.entries(want)) {
      const s = SHADOW[k as keyof typeof SHADOW];
      expect(sameColor(s.color, color), `SHADOW.${k}.color ${s.color}`).toBe(true);
      expect([k, s.blur, s.offsetY]).toEqual([k, blur, offsetY]);
    }
  });

  it("radii: sm 6, md 10, lg 14, pill 999 in TS and as --radius-* in :root; no other radius token", () => {
    expect({ ...RADIUS }).toEqual({ sm: 6, md: 10, lg: 14, pill: 999 });
    for (const [k, v] of Object.entries({ sm: 6, md: 10, lg: 14, pill: 999 })) expect(rootVars.get(`--radius-${k}`)).toBe(`${v}px`);
    expect([...rootVars.keys()].filter((k) => k.startsWith("--radius-")).sort()).toEqual(["--radius-lg", "--radius-md", "--radius-pill", "--radius-sm"]);
  });

  it("durations: fast 120, base 180, slow 260, screen 240, tick 360, snap 320, wipe 220, mirrored as --dur-*", () => {
    const want = { fast: 120, base: 180, slow: 260, screen: 240, tick: 360, snap: 320, wipe: 220 };
    expect({ ...DUR }).toEqual(want);
    for (const [k, v] of Object.entries(want)) expect(rootVars.get(`--dur-${k}`)).toBe(`${v}ms`);
  });

  it("easings: standard, out, slam, exit as in Motion (UI), mirrored as --ease-*", () => {
    const want = { standard: [0.2, 0, 0, 1], out: [0, 0, 0.2, 1], slam: [0.05, 0.7, 0.1, 1], exit: [0.4, 0, 1, 1] };
    expect(Object.fromEntries(Object.entries(EASE).map(([k, v]) => [k, [...v]]))).toEqual(want);
    for (const [k, v] of Object.entries(want)) expect(rootVars.get(`--ease-${k}`)).toBe(`cubic-bezier(${v.join(", ")})`);
  });

  it("font variables: --font-ui and --font-display as typed in Typography, and FONT_UI / FONT_DISPLAY mirror them", () => {
    const ui = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
    const display = '"Barlow Condensed", "Inter", system-ui, sans-serif';
    expect(rootVars.get("--font-ui")).toBe(ui);
    expect(rootVars.get("--font-display")).toBe(display);
    expect(FONT_UI).toBe(ui);
    expect(FONT_DISPLAY).toBe(display);
  });
});

// DESIGN.md Team colors: "This revision changes no team color."
const TEAM_TABLE = [
  ["#F29A2E", "outlineDark", "#B85A1E"],
  ["#C62F2F", "line", "#CC4A3C"],
  ["#3263D2", "line", "#3263D2"],
  ["#C3CCD3", "outlineDark", "#5E6B78"],
  ["#1D1E22", "line", "#62666C"],
  ["#7A4EBA", "line", "#7A4EBA"],
  ["#B99BE8", "outlineDark", "#7656B0"],
  ["#45A8E6", "outlineDark", "#1F6FA8"],
] as const;

describe("Team colors: SWATCHES, TEAM_OUTLINE and TEAM_END_ZONE match the slot table", () => {
  it.each(TEAM_TABLE.map((row, i) => [i, ...row] as const))("slot %d: fill %s, outline %s, end zone %s", (i, fill, outline, endZone) => {
    expect(SWATCHES[i]?.toUpperCase()).toBe(fill);
    expect(TEAM_OUTLINE[i]).toBe(outline === "line" ? SPEC_COLOR.line : SPEC_COLOR.outlineDark);
    expect(TEAM_END_ZONE[i]?.toUpperCase()).toBe(endZone);
  });
});

// ---------------------------------------------------------------- removed tokens

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}
const srcFiles = filesUnder(srcDir).filter((p) => !/\.(woff2?|png|jpe?g|gif|webp|ico)$/i.test(p));
const srcText = srcFiles.map((p) => ({ file: relative(appDir, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));
const hitsOf = (re: RegExp): string[] =>
  srcText.flatMap(({ file, text }) =>
    text.split("\n").flatMap((line, n) => (new RegExp(re.source, re.flags.replace("g", "")).test(line) ? [`${file}:${n + 1}: ${line.trim()}`] : [])),
  );

describe("Removed tokens (DESIGN.md What changed from Prime Time): none is defined or referenced", () => {
  it("COLOR has none of the removed color tokens", () => {
    const removed = ["bgTop", "bgBottom", "turfLight", "turfShade", "paper", "paperShade", "inkSoft", "rowRest", "selectRing", "selectTint", "surfaceSolid", "panel", "panelRaise"];
    expect(removed.filter((k) => k in COLOR)).toEqual([]);
  });

  it("tokens.ts exports no GRADIENT or blur table; SHADOW has no field, 1, 2 or select; RADIUS has no xl", () => {
    const exported = Object.keys(tokens);
    expect(exported.filter((k) => /gradient|blur/i.test(k))).toEqual([]);
    expect(["field", "1", "2", "select"].filter((k) => k in SHADOW)).toEqual([]);
    expect("xl" in RADIUS).toBe(false);
  });

  it("no source file references a removed TS token name", () => {
    const re = /\b(bgTop|bgBottom|turfLight|turfShade|paperShade|inkSoft|rowRest|selectRing|selectTint|surfaceSolid|panelRaise|GRADIENT)\b|COLOR\.(paper|panel)\b|SHADOW\.(field|select)\b|SHADOW\[|RADIUS\.xl\b|\bBLUR\b/;
    expect(hitsOf(re)).toEqual([]);
  });

  it("no source file defines or reads a removed CSS custom property", () => {
    const names = [
      "bg-top",
      "bg-bottom",
      "turf-light",
      "turf-shade",
      "paper",
      "paper-shade",
      "ink-soft",
      "row-rest",
      "select-ring",
      "select-tint",
      "surface-solid",
      "panel",
      "panel-raise",
      "stage",
      "top-bar",
      "sheen",
      "shadow-1",
      "shadow-2",
      "shadow-select",
      "shadow-field",
      "blur-glass",
      "glass",
      "radius-xl",
    ];
    const re = new RegExp(`--(${names.join("|")})(?![\\w-])|--gradient-`);
    expect(hitsOf(re)).toEqual([]);
  });

  it("no backdrop blur anywhere (How depth works: no backdrop blur; blur.glass removed)", () => {
    expect(hitsOf(/backdrop-filter|\bblur\(/)).toEqual([]);
  });
});

describe("No gradients (DESIGN.md No gradients; Build delta, Acceptance)", () => {
  const cssGradient = /\b(repeating-)?(linear|radial|conic)-gradient\s*\(/i;
  const canvasGradient = /\bcreate(Linear|Radial|Conic)Gradient\s*\(/;

  it("the matchers catch each form and skip a bare name", () => {
    for (const s of ["linear-gradient(", "repeating-radial-gradient (", "conic-gradient(", "g.createLinearGradient(0", "createRadialGradient (", "createConicGradient("]) {
      expect(cssGradient.test(s) || canvasGradient.test(s), s).toBe(true);
    }
    expect(cssGradient.test("the linear-gradient was removed") || canvasGradient.test("no createRadialGradient here")).toBe(false);
  });

  it("no file under packages/app/src, of any type, contains a CSS gradient function or a canvas gradient call", () => {
    expect(srcText.length).toBeGreaterThan(10);
    expect([...hitsOf(cssGradient), ...hitsOf(canvasGradient)]).toEqual([]);
  });

  it("index.html has no gradient either", () => {
    const html = readFileSync(join(appDir, "index.html"), "utf8");
    expect(cssGradient.test(html) || canvasGradient.test(html)).toBe(false);
  });
});

// ---------------------------------------------------------------- Typography: the type scale

interface FontSize {
  readonly where: string;
  readonly raw: string;
  readonly px: number | null;
  readonly scale: "text" | "bar" | "none" | "inherit";
}
const fontSizes: FontSize[] = rules.flatMap((r) =>
  r.decls
    .filter(([k]) => k === "font-size")
    .map(([, raw]) => {
      const v = raw.replace(/var\((--menu-[\w-]+-size)\)/g, (m, name: string) => rootVars.get(name) ?? m);
      const where = `${r.at.length > 0 ? `${r.at.join(" ")} ` : ""}${r.selector}`;
      if (/^(inherit|unset|initial)$/.test(v)) return { where, raw, px: null, scale: "inherit" as const };
      const px = /(\d+(?:\.\d+)?)px/.exec(v);
      const scale = v.includes("--bar-scale") ? ("bar" as const) : v.includes("--text-scale") ? ("text" as const) : ("none" as const);
      return { where, raw, px: px ? Number(px[1]) : null, scale };
    }),
);

// "Off the field there are ten sizes: Inter 13, 15, 17, 24 and display 22, 28, 44, 56, 72, 96."
const TEN = [13, 15, 17, 24, 22, 28, 44, 56, 72, 96];
// The bug's sizes (type.bug*, bug small) and fit step 9's 16 px names. "Two sizes exist only here, 26 and 12."
const BUG = [44, 26, 24, 22, 16, 12];

describe("Typography: every font-size in styles.css is on the DESIGN.md type scale", () => {
  it("found the font sizes (sanity)", () => {
    expect(fontSizes.length).toBeGreaterThan(40);
    expect(fontSizes.every((f) => f.scale === "inherit" || f.px !== null)).toBe(true);
  });

  it("every size scaled by --text-scale is one of the ten: 13, 15, 17, 24, 22, 28, 44, 56, 72, 96", () => {
    const off = fontSizes.filter((f) => f.scale === "text" && !TEN.includes(f.px as number));
    expect(off.map((f) => `${f.where}: ${f.raw}`)).toEqual([]);
  });

  it("every size scaled by --bar-scale is a bug size (44, 26, 24, 22, 16, 12) or on the ten", () => {
    const off = fontSizes.filter((f) => f.scale === "bar" && !BUG.includes(f.px as number) && !TEN.includes(f.px as number));
    expect(off.map((f) => `${f.where}: ${f.raw}`)).toEqual([]);
  });

  it("12 and 26 exist only in the bug: every use is scaled by --bar-scale", () => {
    const off = fontSizes.filter((f) => (f.px === 12 || f.px === 26) && f.scale !== "bar");
    expect(off.map((f) => `${f.where}: ${f.raw}`)).toEqual([]);
  });

  it("every font size in the bar (.top-bar rules) uses --bar-scale", () => {
    const off = fontSizes.filter((f) => /(^|\s|,)\.top-bar\b/.test(f.where) && f.scale !== "bar" && f.scale !== "inherit");
    expect(off.map((f) => `${f.where}: ${f.raw}`)).toEqual([]);
  });

  it("the bug score never goes above 44 px", () => {
    const score = fontSizes.filter((f) => f.px === 44 && f.scale === "bar");
    expect(score.length).toBeGreaterThan(0);
    for (const f of score) expect(f.raw.replace(/\s+/g, ""), f.where).toMatch(/^min\(calc\(44px\*var\(--bar-scale\)\),44px\)$/);
  });

  it("CSS sizes are times var(--text-scale) (or --bar-scale in the bar): no fixed px font size, except the phone wordmark, a fixed 44 px (phone spec R17, PH29)", () => {
    const fixed = fontSizes.filter((f) => f.scale === "none");
    // The one named exception: the main menu's wordmark rule (the phone one, on every form since the clipboard
    // spec's revision 2, CL40), resolved through --menu-title-size to 44 px (on the ten).
    // Any other fixed size, or another value on that rule, fails.
    // Revision 2.1 (CL40): through --wordmark-size (the fitted one-line size, 28 to 44 px), falling back to 44.
    expect(fixed.map((f) => `${f.where}: ${f.raw} = ${f.px}px`)).toEqual([".menu-frame.splash .wordmark, .menu-frame.splash .wordmark.small: var(--wordmark-size, var(--menu-title-size)) = 44px"]);
    expect(TEN).toContain(fixed[0]?.px);
  });

  it("the type variables in :root: hero 96, wordmark 56, screen title 44", () => {
    expect(rootVars.get("--menu-hero-size")).toBe("96px");
    expect(rootVars.get("--menu-wordmark-size")).toBe("56px");
    expect(rootVars.get("--menu-title-size")).toBe("44px");
  });

  it("bar scale: --bar-scale is min(var(--text-scale), 1.25) on the bar", () => {
    expect(decl(".top-bar", "--bar-scale")?.replace(/\s+/g, "")).toBe("min(var(--text-scale),1.25)");
  });
});

// ---------------------------------------------------------------- Contrast checks, computed from tokens

const C = COLOR;
const darkRing = tokens.CHIP_RING.dark;
const black = SWATCHES[4] as string;

// [name, fg, bg, DESIGN.md figure, "eq" (within 0.02) or "min" (the figure is a floor: "or better")]
type Check = readonly [string, string | Rgba, string | Rgba, number, "eq" | "min"];
const DARK: Check[] = [
  ["stage: chalk", C.chalk, C.bg, 17.35, "eq"],
  ["stage: chalkSoft", C.chalkSoft, C.bg, 9.09, "eq"],
  ["sheet: chalk", C.chalk, C.surface, 13.49, "eq"],
  ["sheet: chalkSoft", C.chalkSoft, C.surface, 7.07, "eq"],
  ["sheet against the stage", C.surface, C.bg, 1.29, "eq"],
  ["overlay: chalk", C.chalk, C.overlay, 11.76, "eq"],
  ["overlay: chalkSoft", C.chalkSoft, C.overlay, 6.17, "eq"],
  ["overlay against a sheet", C.overlay, C.surface, 1.15, "eq"],
  ["key hint on a sheet: chalkSoft", C.chalkSoft, over(C.surfaceRaised, C.surface), 5.91, "eq"],
  ["key hint on an overlay: chalkSoft", C.chalkSoft, over(C.surfaceRaised, C.overlay), 5.13, "eq"],
  ["key hint on the stage: higher than on a sheet", C.chalkSoft, over(C.surfaceRaised, C.bg), 5.91, "min"],
  ["play card tile at rest: label chalk", C.chalk, over(C.surfaceRaised, C.surface), 11.28, "eq"],
  ["play card tile at rest: diagram chalkSoft", C.chalkSoft, over(C.surfaceRaised, C.surface), 5.91, "eq"],
  ["selected on a sheet: chalk", C.chalk, over(C.select, C.surface), 9.9, "eq"],
  ["selected on an overlay: chalk", C.chalk, over(C.select, C.overlay), 8.61, "eq"],
  ["selected on the stage: chalk", C.chalk, over(C.select, C.bg), 13.66, "eq"],
  ["gold bar vs selected fill on a sheet", C.gold, over(C.select, C.surface), 7.32, "eq"],
  ["gold bar vs selected fill on an overlay", C.gold, over(C.select, C.overlay), 6.37, "eq"],
  ["gold bar vs selected fill on the stage", C.gold, over(C.select, C.bg), 10.1, "eq"],
  ["selected key hint: ink on gold", C.ink, C.gold, 9.95, "eq"],
  ["score box: chalk", C.chalk, C.scoreBox, 17.9, "eq"],
  ["score box: signal possession glyph", C.signal, C.scoreBox, 13.22, "eq"],
  ["black block edge on a sheet (no ring)", black, C.surface, 1.1, "eq"],
  ["black block's inset ring vs an overlay", over(darkRing, black), C.overlay, 4.67, "eq"],
  ["black block's inset ring vs a sheet", over(darkRing, black), C.surface, 5.36, "eq"],
  ["black block's inset ring vs the stage", over(darkRing, black), C.bg, 6.89, "eq"],
  ["black block's inset ring vs a score box", over(darkRing, black), C.scoreBox, 7.1, "eq"],
  ["bug segments: signal clock under 2:00", C.signal, C.surface, 9.98, "eq"],
  ["Under 2:00 tag: signal on gold at 0.16 over the stage", C.signal, over("rgba(255, 203, 61, 0.16)", C.bg), 9.25, "eq"],
  ["first-down flash: ink on signal", C.ink, C.signal, 9.95, "eq"],
  ["drive tracker: track against the stage", over(C.track, C.bg), C.bg, 1.35, "eq"],
  ["drive tracker: gold marker vs the track", C.signal, over(C.track, C.bg), 9.48, "eq"],
  ["drive tracker: ball's white outline vs the track", C.line, over(C.track, C.bg), 13.31, "eq"],
  ["rating bar on an overlay: chalkSoft on track", C.chalkSoft, over(C.track, C.overlay), 4.23, "eq"],
  ["rating bar on a sheet: chalkSoft on track", C.chalkSoft, over(C.track, C.surface), 4.86, "eq"],
  ["moment banner sub line over white paint (worst field pixel)", C.chalk, over(C.bannerStrip, C.line), 12.0, "min"],
  ["moment banner sub line over the light stripe", C.chalk, over(C.bannerStrip, C.turfStripe), 12.0, "min"],
  ["focus ring: chalk vs the overlay (the worst level)", C.chalk, C.overlay, 11.76, "min"],
  ["focus ring: chalk vs a sheet", C.chalk, C.surface, 11.76, "min"],
  ["focus ring: chalk vs the stage", C.chalk, C.bg, 11.76, "min"],
];

const FIELD: Check[] = [
  ["the two stripes", C.turfStripe, C.turf, 1.21, "eq"],
  ["white paint on the light stripe", C.line, C.turfStripe, 8.34, "eq"],
  ["white paint on the dark stripe", C.line, C.turf, 10.1, "eq"],
  ["hash on the light stripe", C.hash, C.turfStripe, 6.6, "eq"],
  ["hash on the dark stripe", C.hash, C.turf, 8.0, "eq"],
  ["line of scrimmage core vs its casing", C.los, C.outlineDark, 18.11, "eq"],
  ["line of scrimmage core on the light stripe", C.los, C.turfStripe, 8.34, "min"],
  ["first-down core on the light stripe", C.signal, C.turfStripe, 5.94, "eq"],
  ["first-down core on the dark stripe", C.signal, C.turf, 7.19, "eq"],
  ["first-down core vs its casing", C.signal, C.outlineDark, 12.89, "eq"],
  ["the two lines against each other", C.los, C.signal, 1.4, "eq"],
  ["outlineDark on the light stripe", C.outlineDark, C.turfStripe, 2.17, "eq"],
  ["outlineDark on the dark stripe", C.outlineDark, C.turf, 1.79, "eq"],
  ["azure fill on the light stripe (lowest light-tier fill)", SWATCHES[7] as string, C.turfStripe, 3.42, "eq"],
  ["midfield name vs the light stripe (darker by)", over(C.midfieldPaint, C.turfStripe), C.turfStripe, 1.38, "eq"],
  ["midfield name vs the dark stripe (darker by)", over(C.midfieldPaint, C.turf), C.turf, 1.29, "eq"],
  ["zone fill vs the light stripe (darker by)", over(C.zoneFill, C.turfStripe), C.turfStripe, 1.29, "eq"],
  ["zone fill vs the dark stripe (darker by)", over(C.zoneFill, C.turf), C.turf, 1.22, "eq"],
  ["tag pill on turf (light stripe, the worst)", C.line, over(C.tag, C.turfStripe), 16.32, "eq"],
  ["tag pill fully over white paint", C.line, over(C.tag, C.line), 9.71, "eq"],
  ["big-play chip on turf: chalk on tag", C.chalk, over(C.tag, C.turfStripe), 15.72, "eq"],
  ["big-play chip over white paint", C.chalk, over(C.tag, C.line), 9.35, "eq"],
];

const check = ([name, fg, bg, figure, mode]: Check): void => {
  const got = ratio(fg, bg);
  if (mode === "eq") expect(Math.abs(got - figure), `${name}: computed ${got.toFixed(3)}, DESIGN.md ${figure}`).toBeLessThanOrEqual(TOL);
  else expect(got, `${name}: computed ${got.toFixed(3)}, DESIGN.md ${figure} or better`).toBeGreaterThanOrEqual(figure - TOL);
};

describe("Contrast checks, dark surfaces: each DESIGN.md figure computed from tokens.ts within 0.02", () => {
  it.each(DARK.map((c) => [c[0], c] as const))("%s", (_n, c) => check(c));
});

describe("Contrast checks, field: each DESIGN.md figure computed from tokens.ts within 0.02", () => {
  it.each(FIELD.map((c) => [c[0], c] as const))("%s", (_n, c) => check(c));
});

// DESIGN.md Contrast checks, "Main menu clipboard" (docs/specs/m2-clipboard-menu.md CL22), typical vision.
const CLIP: Check[] = [
  ["ink on the paper", C.ink, C.clipSheet, 13.34, "eq"],
  ["clipNote on the paper", C.clipNote, C.clipSheet, 5.56, "eq"],
  ["clipNote on a key hint", C.clipNote, C.clipKey, 4.8, "eq"],
  ["ink on a key hint", C.ink, C.clipKey, 11.5, "eq"],
  ["the selected key hint: the paper on ink", C.clipSheet, C.ink, 13.34, "eq"],
  ["ink on gold (the pressed key)", C.ink, C.gold, 9.95, "eq"],
  ["ink on the highlighter", C.ink, C.clipHighlight, 11.42, "eq"],
  ["the highlighter vs the paper (decorative)", C.clipHighlight, C.clipSheet, 1.17, "eq"],
  ["the dashed off outline: clipNote on the paper", C.clipNote, C.clipSheet, 5.56, "eq"],
  ["the ball on the paper", C.ball, C.clipSheet, 6.58, "eq"],
  ["the swatch ring over the lowest swatch (slot 3) vs the paper", over(C.clipRing, SWATCHES[3] as string), C.clipSheet, 3.45, "min"],
  ["the printed rules (decorative)", C.clipRule, C.clipSheet, 1.2, "eq"],
  ["the gold bar on the paper (decorative)", C.gold, C.clipSheet, 1.34, "eq"],
  // Revision 2 (CL42) replaces the board, paper, steel and jaw figures.
  ["the board vs the stage (decorative)", C.clipBoard, C.bg, 3.32, "eq"],
  ["the paper vs the board (decorative)", C.clipSheet, C.clipBoard, 5.18, "eq"],
  ["clipUnder vs the board (decorative)", C.clipUnder, C.clipBoard, 3.99, "eq"],
  ["clipUnder vs the paper (decorative)", C.clipUnder, C.clipSheet, 1.3, "eq"],
  ["clipSteel on the board (decorative)", C.clipSteel, C.clipBoard, 4.49, "eq"],
  ["clipSteelDark on the board (decorative)", C.clipSteelDark, C.clipBoard, 2.29, "eq"],
  ["the two steels (decorative)", C.clipSteel, C.clipSteelDark, 1.96, "eq"],
  ["the jaw on the paper (decorative)", C.clipSteel, C.clipSheet, 1.15, "eq"],
];

// CL22: the typical figures hold within 0.01 of DESIGN.md (tighter than the file's 0.02).
describe("Contrast checks, the main menu clipboard: each DESIGN.md figure computed from tokens.ts within 0.01", () => {
  it.each(CLIP.map((c) => [c[0], c] as const))("%s", (_n, [name, fg, bg, figure, mode]) => {
    const got = ratio(fg, bg);
    if (mode === "eq") expect(Math.abs(got - figure), `${name}: computed ${got.toFixed(3)}, DESIGN.md ${figure}`).toBeLessThanOrEqual(0.01);
    else expect(got, `${name}: computed ${got.toFixed(3)}, DESIGN.md ${figure} or better`).toBeGreaterThanOrEqual(figure);
  });

  it("the team markers on the paper: 4.11 at the lowest slot (slot 0), every slot 3:1 or better", () => {
    const rs = TEAM_MARKER.map((m) => ratio(m, C.clipSheet));
    const low = Math.min(...rs);
    expect(Math.abs(low - 4.11)).toBeLessThanOrEqual(0.01);
    expect(rs.indexOf(low)).toBe(0);
    for (const r of rs) expect(r).toBeGreaterThanOrEqual(3);
  });
});

// Team colors table figure columns (carried and recomputed), from SWATCHES and the tokens.
const TEAM_FIGURES = [
  // fill L, fill vs outline, fill vs light stripe, fill vs dark stripe, swatch on sheet
  [0.422, 8.78, 4.04, 4.9, 6.79],
  [0.142, 5.06, 1.65, 2.0, 2.77],
  [0.143, 5.06, 1.65, 2.0, 2.77],
  [0.595, 11.99, 5.52, 6.69, 9.28],
  [0.013, 15.44, 1.85, 1.53, 1.1],
  [0.131, 5.37, 1.55, 1.88, 2.61],
  [0.396, 8.29, 3.82, 4.63, 6.42],
  [0.35, 7.44, 3.42, 4.15, 5.75],
] as const;

describe("Contrast checks, team slots: the Team colors table's figure columns", () => {
  it.each(TEAM_FIGURES.map((row, i) => [i, ...row] as const))("slot %d: L %d, vs outline %d, vs turf %d / %d, on a sheet %d", (i, l, vsOutline, vsLight, vsDark, onSheet) => {
    const fill = SWATCHES[i] as string;
    expect(Math.abs(lum(parseColor(fill)) - l)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(ratio(fill, TEAM_OUTLINE[i] as string) - vsOutline)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(ratio(fill, C.turfStripe) - vsLight)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(ratio(fill, C.turf) - vsDark)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(ratio(fill, C.surface) - onSheet)).toBeLessThanOrEqual(TOL);
  });

  it("name plates and banner words: the outline color on every team fill is 5.06 or better", () => {
    for (let i = 0; i < SWATCHES.length; i++) expect(ratio(SWATCHES[i] as string, TEAM_OUTLINE[i] as string)).toBeGreaterThanOrEqual(5.06 - TOL);
  });

  it("the inset rings are white at 0.55 on dark-tier fills and 0.35 on light-tier fills", () => {
    expect(sameColor(tokens.CHIP_RING.dark, "rgba(255, 255, 255, 0.55)")).toBe(true);
    expect(sameColor(tokens.CHIP_RING.light, "rgba(255, 255, 255, 0.35)")).toBe(true);
  });
});

// ---------------------------------------------------------------- Colorblind simulation

const LIGHT_TIER = [0, 3, 6, 7];
type Row = readonly [string, Mat, number, number, number, number, number, number, number, number, number];
// Vision, matrix, turf L light / dark, white light / dark, lowest light-tier fill, gold light / dark, lowest fill vs ring, lowest matchup
const CB: Row[] = [
  ["typical", IDENTITY, 0.067, 0.046, 8.34, 10.1, 3.42, 5.94, 7.19, 5.06, 1.45],
  ["protanopia", MACHADO.protanopia, 0.072, 0.05, 7.97, 9.73, 3.33, 5.21, 6.35, 4.47, 1.46],
  ["deuteranopia", MACHADO.deuteranopia, 0.063, 0.044, 8.62, 10.38, 3.29, 6.45, 7.77, 4.28, 1.43],
];

const cbFigures = (m: Mat) => {
  const fills = SWATCHES as readonly string[];
  const pairs: number[] = [];
  for (let a = 0; a < 8; a++)
    for (let h = 0; h < 8; h++) {
      if (tokens.SWATCH_FAMILY[a] === tokens.SWATCH_FAMILY[h]) continue;
      if (ratio(fills[a] as string, fills[h] as string) < tokens.SWATCH_MIN_RATIO) continue;
      pairs.push(simRatio(fills[a] as string, fills[h] as string, m));
    }
  return {
    turfL: [simLum(C.turfStripe, m), simLum(C.turf, m)],
    white: [simRatio(C.line, C.turfStripe, m), simRatio(C.line, C.turf, m)],
    lightFill: Math.min(...LIGHT_TIER.map((i) => simRatio(fills[i] as string, C.turfStripe, m))),
    gold: [simRatio(C.signal, C.turfStripe, m), simRatio(C.signal, C.turf, m)],
    fillVsRing: Math.min(...fills.map((f, i) => simRatio(f, TEAM_OUTLINE[i] as string, m))),
    matchup: Math.min(...pairs),
  };
};

describe("Colorblind simulation (DESIGN.md Colorblind simulation, full Machado method with the clamp)", () => {
  it("the matrices fold into DESIGN.md's weight rows (so these are the matrices the spec names)", () => {
    const fold = (m: Mat): number[] => ([0, 1, 2] as const).map((c) => 0.2126 * m[0][c] + 0.7152 * m[1][c] + 0.0722 * m[2][c]);
    const want = { protanopia: [0.114, 0.7827, 0.1034], deuteranopia: [0.2776, 0.667, 0.0554], tritanopia: [0.2112, 0.6993, 0.0895] };
    for (const [k, w] of Object.entries(want)) fold(MACHADO[k as keyof typeof MACHADO]).forEach((v, c) => expect(Math.abs(v - (w[c] as number)), `${k} ${c}`).toBeLessThan(0.0002));
  });

  it.each(CB.map((r) => [r[0], r] as const))("%s row: every figure within 0.02", (_n, r) => {
    const [, m, tl, td, wl, wd, lf, gl, gd, fr, mu] = r;
    const f = cbFigures(m);
    expect(Math.abs((f.turfL[0] as number) - tl)).toBeLessThanOrEqual(0.001);
    expect(Math.abs((f.turfL[1] as number) - td)).toBeLessThanOrEqual(0.001);
    expect(Math.abs((f.white[0] as number) - wl)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((f.white[1] as number) - wd)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(f.lightFill - lf)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((f.gold[0] as number) - gl)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((f.gold[1] as number) - gd)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(f.fillVsRing - fr)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(f.matchup - mu)).toBeLessThanOrEqual(TOL);
  });

  // The tritanopia row's hand figures skip the clamp. The full method clamps gold's and cobalt's red
  // channel above 1, which lowers three of them (reported to the caller as a spec issue, not pinned
  // here). The PASS claims the row supports are checked instead.
  it("tritanopia: the PASS claims hold (white 8.41 / 10.17, light-tier fill 3.29 or better, gold core 5.21 or better, matchup 1.42)", () => {
    const f = cbFigures(MACHADO.tritanopia);
    expect(Math.abs((f.white[0] as number) - 8.41)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((f.white[1] as number) - 10.17)).toBeLessThanOrEqual(TOL);
    expect(f.lightFill).toBeGreaterThanOrEqual(3.29 - TOL);
    expect(f.gold[0]).toBeGreaterThanOrEqual(5.21 - TOL);
    expect(Math.abs(f.matchup - 1.42)).toBeLessThanOrEqual(TOL);
  });

  it("every mark on grass has a light part at 3.29 or better in every simulation (the white ring or a light-tier fill)", () => {
    for (const m of [IDENTITY, MACHADO.protanopia, MACHADO.deuteranopia, MACHADO.tritanopia]) {
      expect(simRatio(C.line, C.turfStripe, m)).toBeGreaterThanOrEqual(3.29 - TOL);
      for (const i of LIGHT_TIER) expect(simRatio(SWATCHES[i] as string, C.turfStripe, m)).toBeGreaterThanOrEqual(3.29 - TOL);
    }
  });
});

// ---------------------------------------------------------------- focus, gold, HUD, layout, main menu

const focusRules = rules.filter((r) => /:focus\b|:focus-visible\b/.test(r.selector));

describe("Rows, keyboard focus: a 2 px chalk ring, offset 2 px, for :focus-visible only", () => {
  it("every focus outline is none, the 2 px chalk ring at offset 2 px, or the dashed off outline", () => {
    const bad: string[] = [];
    for (const r of focusRules) {
      const outline = r.decls.find(([k]) => k === "outline")?.[1];
      if (outline === undefined || outline === "none" || outline === "0") continue;
      const offset = r.decls.find(([k]) => k === "outline-offset")?.[1];
      const chalkRing = outline.replace(/\s+/g, " ") === "2px solid var(--chalk)" && offset === "2px";
      const dashedOff = outline.replace(/\s+/g, " ") === "1px dashed rgba(169, 179, 184, 0.6)";
      // docs/specs/m2-clipboard-menu.md (Paper rows, Focus): on the clipboard's paper the ring is the
      // same 2 px at offset 2 px in color.ink, and only under .clip-sheet.
      const paperRing = r.selector.split(",").every((x) => x.trim().startsWith(".clip-sheet ")) && outline.replace(/\s+/g, " ") === "2px solid var(--ink)" && offset === "2px";
      if (!chalkRing && !dashedOff && !paperRing) bad.push(`${r.selector}: outline ${outline}; offset ${offset ?? "none"}`);
    }
    expect(bad).toEqual([]);
  });

  it("no plain :focus rule draws a ring (the ring is for :focus-visible only)", () => {
    const bad = focusRules
      .filter((r) => /:focus(?!-)/.test(r.selector))
      .filter((r) => {
        const o = r.decls.find(([k]) => k === "outline")?.[1];
        return o !== undefined && o !== "none" && o !== "0";
      })
      .map((r) => r.selector);
    expect(bad).toEqual([]);
  });
});

describe("color.gold is the cursor only: the accent bar, the key hint and the main menu bar", () => {
  it("every var(--gold) in styles.css is on a selected row, card or roster line, or the menu rule", () => {
    const cursor = /\.row|\.play-card|\.roster|\.menu-rule|^:root$/;
    const bad = rules.filter((r) => r.decls.some(([, v]) => v.includes("var(--gold"))).filter((r) => !cursor.test(r.selector));
    expect(bad.map((r) => r.selector)).toEqual([]);
  });
});

describe("HUD, Layout and Main menu values from DESIGN.md", () => {
  it("top bar: 64 px of stage, no fill, no border, no shadow", () => {
    expect(decl(".top-bar", "height")).toBe("64px");
    expect(["transparent", "none"]).toContain(decl(".top-bar", "background"));
    expect(["0", "none"]).toContain(decl(".top-bar", "border"));
    expect(decl(".top-bar", "box-shadow")).toBe("none");
  });

  it("score bug: 48 px, radius.md, overflow hidden, a 1 px hairlineStrong ring and no shadow", () => {
    expect(decl(".bug", "height")).toBe("48px");
    expect(decl(".bug", "border-radius")).toBe("var(--radius-md)");
    expect(decl(".bug", "overflow")).toBe("hidden");
    expect(decl(".bug", "box-shadow")?.replace(/\s+/g, " ")).toBe("0 0 0 1px var(--hairline-strong)");
  });

  it("rows: no fill at rest, radius.md, min height 48, padding 10 14, gap 12, 6 px between rows", () => {
    expect(decl(".row", "background")).toBe("transparent");
    expect(decl(".row", "border-radius")).toBe("var(--radius-md)");
    expect(decl(".row", "min-height")).toBe("48px");
    expect(decl(".row", "padding")).toBe("10px 14px");
    expect(decl(".row", "gap")).toBe("12px");
    expect(decl(".rows", "gap")).toBe("6px");
  });

  it("the selection highlight: color.select fill, a 3 px gold bar inset 8 px with radius 2 px, sliding over dur.base ease.standard", () => {
    expect(decl(".row-hl", "background")).toBe("var(--select)");
    expect(decl(".row-hl::before", "width")).toBe("3px");
    expect(decl(".row-hl::before", "top")).toBe("8px");
    expect(decl(".row-hl::before", "bottom")).toBe("8px");
    expect(decl(".row-hl::before", "border-radius")).toBe("2px");
    expect(decl(".row-hl::before", "background")).toBe("var(--gold)");
    expect(decl(".row-hl", "transition")).toMatch(/transform var\(--dur-base\) var\(--ease-standard\)/);
  });

  it("the sheet: color.surface, 1 px hairline, radius.lg, no shadow", () => {
    expect(decl(".sheet", "background")).toBe("var(--surface)");
    expect(decl(".sheet", "border")).toBe("1px solid var(--hairline)");
    expect(decl(".sheet", "border-radius")).toBe("var(--radius-lg)");
    expect(decl(".sheet", "box-shadow") ?? "none").toBe("none");
  });

  it("the board: radius.lg, overflow hidden, 1 px hairline, no shadow", () => {
    expect(decl(".call-board", "border-radius")).toBe("var(--radius-lg)");
    expect(decl(".call-board", "overflow")).toBe("hidden");
    expect(decl(".call-board", "border")).toBe("1px solid var(--hairline)");
    expect(decl(".call-board", "box-shadow") ?? "none").toBe("none");
  });

  it("calling screen content: at most 1160 px, side padding max(24px, (100% - 1160px) / 2), 24 px under the bar", () => {
    expect(decl(".panel.screen", "padding")?.replace(/\s+/g, " ")).toBe("24px max(24px, calc((100% - 1160px) / 2)) 0");
  });

  it("main menu: flat color.bg; the accent bar 64 by 4 px, radius 2 px, gold, 16 px under the wordmark", () => {
    expect(decl(".main-menu", "background")).toBe("var(--bg)");
    expect(decl(".menu-rule", "width")).toBe("64px");
    expect(decl(".menu-rule", "height")).toBe("4px");
    expect(decl(".menu-rule", "border-radius")).toBe("2px");
    expect(decl(".menu-rule", "margin-top")).toBe("16px");
    expect(rootVars.get("--menu-rule")).toBe("var(--gold)");
    expect(rootVars.get("--menu-frame-max")).toBe("1040px");
    // Amended by docs/specs/m2-clipboard-menu.md (CL6, revision 2 CL34): the main menu's frame is the stage
    // margin around the clipboard, from the chrome variables (compact in :root; regular from 900 px tall, revision 2.1).
    expect(decl(".menu-frame.splash", "padding")).toBe("var(--clip-stage)");
    // Revision 2.1 (R21-1): the slimmer compact set.
    expect(["--clip-stage", "--clip-band", "--clip-board-side", "--clip-board-bottom", "--clip-board-radius", "--clip-sheet-top", "--clip-sheet-side", "--clip-sheet-bottom", "--clip-scale"].map((k) => rootVars.get(k))).toEqual(["12px", "56px", "16px", "12px", "20px", "16px", "24px", "12px", "0.8"]);
  });

  it("the legend backing where it is sticky is color.bg at 0.85", () => {
    expect(css).toMatch(/rgba\(10, 13, 20, 0\.85\)/);
  });

  it("box-shadow elevation is shadow.3 only: no other blurred CSS shadow (spread-only rings and insets are edges)", () => {
    const bad = rules.flatMap((r) =>
      r.decls
        .filter(([k, v]) => k === "box-shadow" && v !== "none" && v !== "var(--shadow-3)")
        .filter(([, v]) => v.split(/,(?![^(]*\))/).some((part) => !/^\s*(inset\s+)?(-?\d+(\.\d+)?px|0)\s+(-?\d+(\.\d+)?px|0)\s+0\s+/.test(part)))
        .map(([, v]) => `${r.selector}: ${v}`),
    );
    expect(bad).toEqual([]);
  });
});
