// Engineer's tests for DESIGN.md "Under the Lights" (approved 2026-11-27), Build delta chunks 1 to 6:
// selection (one fill, one bar, one key hint), chalk cards (the cream paper is gone), the field,
// surfaces (one sheet per screen, all flat), the type scale and the side glyph, and the acceptance
// test that nothing under packages/app/src is a gradient. Values are typed in from DESIGN.md (Rows;
// Play cards and the player card; Color: stage and surfaces; Typography; Marks; Report text;
// Contrast checks; No gradients). Contrast is computed here with the full WCAG 2.x formula, not the app's helper.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { cardArt, cardSvg } from "../src/ui/cards";
import { CHIP } from "../src/ui/field";
import { sideGlyphSvg } from "../src/ui/marks";
import { BANNER } from "../src/ui/moments";
import { layoutFor } from "../src/ui/layout";
import { callingPlacement, gameScreen } from "../src/ui/overlay";
import { playerCard } from "../src/ui/playerCard";
import { parseTemplates } from "../src/ui/templates";
import { callsLine, callsParts, type TextCtx } from "../src/ui/text";
import { COLOR, matchupInk, SWATCHES, TEAM_OUTLINE } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { COMPLETE, fixturePlayers } from "./fixtures";
import { simGames } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const appDir = join(import.meta.dirname, "..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const personnel = readJson("data/engine/personnel.json") as { offense: Record<string, Record<string, number>>; packages: Record<string, Record<string, number>>; presetPackage: Record<string, string> };
const css = readFileSync(join(appDir, "src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// ---------------------------------------------------------------- a small CSS reader (top-level rules only)

interface Rule {
  readonly selectors: readonly string[];
  readonly decls: Readonly<Record<string, string>>;
}
function topLevelRules(text: string): Rule[] {
  const out: Rule[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") depth--;
      j++;
    }
    if (!head.startsWith("@")) {
      const decls: Record<string, string> = {};
      for (const d of text.slice(open + 1, j - 1).split(";")) {
        const k = d.indexOf(":");
        if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).trim().replace(/\s+/g, " ");
      }
      out.push({ selectors: head.split(",").map((s) => s.trim().replace(/\s+/g, " ")), decls });
    }
    // The phone layout spec (Decision 6, PH14) moved every :hover rule under (hover: hover), in
    // place: those rules count as top level and meet the same checks.
    else if (head.replace(/\s+/g, " ") === "@media (hover: hover)") out.push(...topLevelRules(text.slice(open + 1, j - 1)));
    i = j;
  }
  return out;
}
const rules = topLevelRules(css);
const declsFor = (selector: string): Record<string, string> => Object.assign({}, ...rules.filter((r) => r.selectors.includes(selector)).map((r) => r.decls));

// ---------------------------------------------------------------- WCAG 2.x

type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as unknown as Rgb;
const lin = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (c: Rgb): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: Rgb, b: Rgb): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const white = (alpha: number, under: Rgb): Rgb => under.map((u) => 255 * alpha + u * (1 - alpha)) as unknown as Rgb;
const near = (got: number, want: number): void => expect(Math.abs(got - want), `${got.toFixed(3)} vs ${want}`).toBeLessThanOrEqual(0.02);

// ================================================================ Chunk 2: the play card diagram

describe("Play cards (card.play): the coach's diagram in chalk, one color, no background of its own", () => {
  const svgs: { name: string; side: "offense" | "defense"; svg: string }[] = [];
  for (const f of Object.keys(personnel.offense)) {
    svgs.push({ name: f, side: "offense", svg: cardSvg(cardArt("formation", f, null, personnel.offense[f] as Record<string, number>, templates), "offense") });
    for (const leaf of ["insideRun", "outsideRun", "shortPass", "deepPass", "playAction", "screenPass"])
      svgs.push({ name: `${f} ${leaf}`, side: "offense", svg: cardSvg(cardArt("play", f, leaf, personnel.offense[f] as Record<string, number>, templates), "offense") });
  }
  for (const [preset, pkg] of Object.entries(personnel.presetPackage)) svgs.push({ name: preset, side: "defense", svg: cardSvg(cardArt("coverage", pkg, preset, personnel.packages[pkg] as Record<string, number>, templates), "defense") });

  it("covers formations, plays and coverages", () => {
    expect(svgs.length).toBeGreaterThan(20);
    expect(svgs.some((s) => /class="zone"/.test(s.svg))).toBe(true);
    expect(svgs.some((s) => /class="band"/.test(s.svg))).toBe(true);
    expect(svgs.some((s) => /class="path fake"/.test(s.svg))).toBe(true);
  });

  it("no paper: no background rect, and every color in the SVG is currentColor (no hex, rgb or team color)", () => {
    for (const { name, svg } of svgs) {
      // The only rects are the zones and bands.
      for (const m of svg.matchAll(/<rect\b[^>]*>/g)) expect(m[0], name).toMatch(/class="(zone|band)"/);
      for (const m of svg.matchAll(/(?:fill|stroke)="([^"]*)"/g)) expect(["currentColor", "none"], `${name}: ${m[0]}`).toContain(m[1]);
      expect(svg, name).not.toMatch(/#[0-9a-f]{3,6}\b|rgba?\(/i);
    }
  });

  it("zones and bands: the diagram color at 10% with a solid 1 px edge", () => {
    for (const { name, svg } of svgs)
      for (const m of svg.matchAll(/<rect class="(?:zone|band)"[^>]*>/g)) {
        expect(m[0], name).toMatch(/fill="currentColor" fill-opacity="0\.1" stroke="currentColor" stroke-width="1"/);
        expect(m[0], name).not.toMatch(/dasharray/);
      }
  });

  it("the line of scrimmage is a 1 px line; paths are 1.5 px with round caps and joins", () => {
    for (const { name, svg } of svgs) {
      expect(svg, name).toMatch(/<line x1="0" y1="[\d.]+" x2="160" y2="[\d.]+" stroke="currentColor" stroke-width="1"\/>/);
      for (const m of svg.matchAll(/<polyline class="path [^"]*"[^>]*>/g)) expect(m[0], name).toMatch(/stroke-width="1\.5" stroke-linejoin="round" stroke-linecap="round"/);
    }
  });

  it("a fake is the one dashed path: defense paths are solid and end in a dot", () => {
    for (const { name, svg } of svgs) {
      for (const m of svg.matchAll(/<[^>]*stroke-dasharray[^>]*>/g)) expect(m[0], name).toMatch(/class="path fake"/);
    }
    const defense = svgs.filter((s) => s.side === "defense" && /class="path (drop|rush)"/.test(s.svg));
    expect(defense.length).toBeGreaterThan(0);
    for (const { name, svg } of defense) {
      const paths = [...svg.matchAll(/class="path (?:drop|rush)"/g)].length;
      const dots = [...svg.matchAll(/<circle class="dot"[^>]*fill="currentColor"/g)].length;
      expect(dots, name).toBe(paths);
    }
  });
});

describe("Play cards in styles.css: a surfaceRaised tile, the row's selection, chalk diagrams", () => {
  it("at rest: color.surfaceRaised, radius.md, 8 px padding, no shadow, no border; the diagram in chalkSoft", () => {
    const d = declsFor(".play-card");
    expect(d["background"]).toBe("var(--surface-raised)");
    expect(d["border-radius"]).toBe("var(--radius-md)");
    expect(d["padding"]).toBe("8px");
    expect(d["box-shadow"]).toBeUndefined();
    expect(["0", "none"]).toContain(d["border"]);
    expect(d["color"]).toBe("var(--chalk)");
    expect(declsFor(".play-card-art")["color"]).toBe("var(--chalk-soft)");
    expect(declsFor(".play-card-label")["font-weight"]).toBe("600");
    expect(declsFor(".play-card-personnel")["color"]).toBe("var(--chalk-soft)");
  });

  it.each([".play-card.hl", ".play-card:hover"])("selected (%s): the color.select fill, the gold bar and key hint, the diagram in chalk; no outline, no lift", (sel) => {
    const d = declsFor(sel);
    expect(d["background"]).toBe("var(--select)");
    expect(d["outline"]).toBeUndefined();
    expect(d["transform"]).toBeUndefined();
    expect(d["box-shadow"]).toBeUndefined();
    expect(declsFor(`${sel}::before`)["transform"]).toBe("scaleY(1)");
    expect(declsFor(`${sel} .key`)).toMatchObject({ background: "var(--gold)", color: "var(--ink)" });
    expect(declsFor(`${sel} .play-card-art`)["color"]).toBe("var(--chalk)");
  });

  it("the gold bar: 3 px on the left edge, inset 8 px, radius 2 px, hidden at rest", () => {
    const bar = declsFor(".play-card::before");
    expect(bar).toMatchObject({ left: "0", top: "8px", bottom: "8px", width: "3px", "border-radius": "2px", background: "var(--gold)", transform: "scaleY(0)" });
  });

  it("no focus ring on the selected card; a focused card that is not selected gets 2 px chalk", () => {
    expect(declsFor(".play-card:focus-visible")["outline"]).toBe("none");
    expect(declsFor(".play-card:focus-visible:not(.hl)")).toMatchObject({ outline: "2px solid var(--chalk)", "outline-offset": "2px" });
  });

  it("off: no fill, chalkSoft label, the diagram at half opacity; selected while off: the dashed outline, no gold", () => {
    expect(declsFor(".play-card.off")).toMatchObject({ background: "transparent", color: "var(--chalk-soft)" });
    expect(declsFor(".play-card.off .play-card-art")["opacity"]).toBe("0.5");
    const sel = declsFor(".play-card.off.hl");
    expect(sel).toMatchObject({ background: "transparent", outline: "1px dashed rgba(169, 179, 184, 0.6)", "outline-offset": "-2px" });
    expect(declsFor(".play-card.off::before")["transform"]).toBe("scaleY(0)");
    expect(declsFor(".play-card.off.hl .key")).toMatchObject({ background: "transparent", color: "var(--chalk-soft)" });
  });

  it("the tile's figures: label chalk 11.28 and diagram chalkSoft 5.91 at rest on a sheet; chalk 9.9 when selected", () => {
    const sheet = hex("#1E2638");
    near(ratio(hex(COLOR.chalk), white(0.06, sheet)), 11.28);
    near(ratio(hex(COLOR.chalkSoft), white(0.06, sheet)), 5.91);
    near(ratio(hex(COLOR.chalk), white(0.1, sheet)), 9.9);
  });
});

// ================================================================ Chunk 2: the player card

describe("The player card (card.panel): an overlay, chalk on the dark, the name in type.cardName", () => {
  it("the play-screen card: color.overlay, radius.lg, shadow.3, 1 px hairlineStrong, chalk text", () => {
    expect(COLOR.overlay).toBe("#263046");
    const d = declsFor(".mark-card");
    expect(d).toMatchObject({ background: "var(--overlay)", "border-radius": "var(--radius-lg)", "box-shadow": "var(--shadow-3)", border: "1px solid var(--hairline-strong)", color: "var(--chalk)" });
    for (const sel of [".mark-card h3", ".ratings dt", ".ratings .rank", ".pc-stats .pc-table thead th", ".pc-label", ".pc-note", ".mark-card .hint"]) expect(declsFor(sel)["color"], sel).toBe("var(--chalk-soft)");
    expect(declsFor(".ratings .val")["color"]).toBe("var(--chalk)");
    expect(declsFor(".ratings > div")["border-bottom"]).toBe("1px solid var(--hairline)");
    expect(declsFor(".mark-card:focus-visible")).toMatchObject({ outline: "2px solid var(--chalk)", "outline-offset": "2px" });
  });

  it("the roster card: chalk text, no paper, and no surface of its own inside the roster's sheet (DESIGN.md Principles 6)", () => {
    expect(declsFor(".card")).toMatchObject({ background: "transparent", border: "0", color: "var(--chalk)" });
    expect(declsFor(".card")["box-shadow"]).toBeUndefined();
    expect(declsFor(".card .soft")["color"]).toBe("var(--chalk-soft)");
  });

  it("the header: the name first in display 700 28 / 1 caps; the number and position in type.note at 600, tabular", () => {
    // The name is first in the DOM (app.ts), not moved there by CSS order.
    expect(declsFor(".card-head .name")["order"]).toBeUndefined();
    expect(declsFor(".card-head .name")).toMatchObject({ "font-family": "var(--font-display)", "font-weight": "700", "font-size": "calc(28px * var(--text-scale))", "line-height": "1", "text-transform": "uppercase" });
    expect(declsFor(".card-head")).toMatchObject({ "font-size": "calc(15px * var(--text-scale))", "font-weight": "600", "font-variant-numeric": "tabular-nums" });
  });

  it("rating bars: a chalkSoft fill on a color.track track on every surface; 4.23 on an overlay", () => {
    expect(declsFor(".bar-track")["background"]).toBe("var(--track)");
    expect(declsFor(".bar-fill")["background"]).toBe("var(--chalk-soft)");
    expect(rules.some((r) => r.selectors.some((s) => /\.card \.bar-/.test(s)))).toBe(false);
    near(ratio(hex(COLOR.chalkSoft), white(0.12, hex(COLOR.overlay))), 4.23);
    expect(ratio(hex(COLOR.chalk), hex(COLOR.overlay))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(hex(COLOR.chalkSoft), hex(COLOR.overlay))).toBeGreaterThanOrEqual(4.5);
  });

  it("no paper anywhere: styles.css reads no --paper, --paper-shade or --ink-soft", () => {
    expect(css).not.toMatch(/--paper|--ink-soft/);
    for (const k of ["paper", "paperShade", "inkSoft"]) expect(Object.keys(COLOR), k).not.toContain(k);
  });
});

// ================================================================ No gradients (Build delta, Acceptance)

describe("No gradients (DESIGN.md No gradients; Build delta, Acceptance): nothing under packages/app/src is a gradient", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  // Each name followed by "(", so a comment that only names a gradient does not trip it.
  const GRADIENT_CALL = /\b(?:repeating-)?(?:linear|radial|conic)-gradient\(|\bcreate(?:Linear|Radial|Conic)Gradient\(/g;
  const src = join(appDir, "src");
  // Every file type: binary files are read as latin1, so a gradient in an SVG or any other text asset still matches.
  const all = files(src).map((f) => f.split(sep).join("/"));

  it("reads every file under packages/app/src, of every type", () => {
    expect(all.some((f) => f.endsWith("styles.css"))).toBe(true);
    expect(all.some((f) => f.endsWith("ui/field.ts"))).toBe(true);
    expect(all.some((f) => f.endsWith("ui/app.ts"))).toBe(true);
  });

  it("no file contains a CSS gradient function or a canvas gradient call (the allowlist is empty)", () => {
    const found: Record<string, number> = {};
    for (const f of all) {
      const n = [...readFileSync(f, "latin1").matchAll(GRADIENT_CALL)].length;
      if (n > 0) found[f.slice(src.length + 1)] = n;
    }
    expect(found).toEqual({});
  });

  it("the matcher catches every form it must (and not a name with no call)", () => {
    for (const t of ["linear-gradient(", "radial-gradient(", "conic-gradient(", "repeating-linear-gradient(", "repeating-radial-gradient(", "repeating-conic-gradient(", "g.createLinearGradient(", "g.createRadialGradient(", "g.createConicGradient("]) expect([...t.matchAll(GRADIENT_CALL)].length, t).toBe(1);
    expect([..."gradient.teamBlock, the sheen, createLinearGradient".matchAll(GRADIENT_CALL)].length).toBe(0);
  });

  it("the tokens that were gradients or fed them are gone: --stage, --top-bar, --sheen, bgTop, bgBottom", () => {
    expect(css).not.toMatch(/--stage\b|--top-bar\b|--sheen\b|--bg-top\b|--bg-bottom\b/);
    for (const k of ["bgTop", "bgBottom"]) expect(Object.keys(COLOR), k).not.toContain(k);
    expect(css).not.toMatch(/--select:\s*[a-z-]*gradient/);
    const field = readFileSync(join(appDir, "src/ui/field.ts"), "utf8");
    expect(field).not.toMatch(/turfLight|GRADIENT|sheen/);
  });
});

// ================================================================ Chunk 4: surfaces, all flat

describe("Surfaces (DESIGN.md Color: stage and surfaces): three levels and one well, opaque, flat", () => {
  it("the levels are typed in: stage #0A0D14, sheet #1E2638, overlay #263046, well #06080D; the old navy, panel and glass tokens are gone", () => {
    expect([COLOR.bg, COLOR.surface, COLOR.overlay, COLOR.scoreBox]).toEqual(["#0A0D14", "#1E2638", "#263046", "#06080D"]);
    for (const k of ["bgTop", "bgBottom", "panel", "panelRaise", "surfaceSolid"]) expect(Object.keys(COLOR), k).not.toContain(k);
    expect(css).not.toMatch(/--bg-top|--bg-bottom|--panel\b|--panel-raise|--surface-solid|--shadow-1|--shadow-2|backdrop-filter|\.glass\b|\.rail-card\b/);
  });

  it("the stage is background: var(--bg) on the full window, every screen, both modes", () => {
    for (const sel of ["body", ".main-menu", ".intro", ".too-small"]) expect(declsFor(sel)["background"], sel).toBe("var(--bg)");
    expect(declsFor(":root")["background"]).toBe("var(--bg)");
  });

  it("no shadow on anything that sits on the stage: the top bar, the bug, the board, the face-off band, the splash art and the sheet", () => {
    for (const sel of [".top-bar", ".faceoff", ".call-board", ".menu-art-col"]) expect(declsFor(sel)["box-shadow"], sel).toBe("none");
    expect(declsFor(".bug")["box-shadow"]).toBe("0 0 0 1px var(--hairline-strong)");
    expect(declsFor(".sheet")["box-shadow"]).toBeUndefined();
    // docs/specs/m2-clipboard-menu.md revision 2 (CL34, CL35): the clipboard sits on the stage with no
    // shadow or ring; its sheet's one box-shadow is the sheet under it, zero blur and spread.
    expect(declsFor(".clip-board")["box-shadow"]).toBeUndefined();
    expect(declsFor(".clip-sheet")["box-shadow"]).toBe("3px 4px 0 0 var(--clip-under)");
    // shadow.3 is for overlays and the VS disc only.
    const users = rules.filter((r) => Object.values(r.decls).some((v) => v.includes("var(--shadow-3)"))).flatMap((r) => r.selectors);
    // .draft-overlay-panel: the draft room's overlays (docs/specs/m4-franchise-screens.md F5c, F5d: color.overlay, shadow.3).
    expect(users.sort()).toEqual([".draft-overlay-panel", ".fo-vs", ".mark-card", ".panel"]);
  });

  it("team blocks are flat: the face-off halves are the team fill alone", () => {
    expect(declsFor(".fo-half")["background"]).toBe("var(--team-fill)");
  });

  it("the calling screen's estimates follow the spec: a 64 px situation line, the last play with no card padding", async () => {
    const { CALLING_ESTIMATE } = await import("../src/ui/layout");
    expect(CALLING_ESTIMATE).toEqual({ panelTop: 24, plate: 64, legend: 73 });
    expect(declsFor(".situation-plate")["min-height"]).toBe("64px");
    expect(declsFor(".ov-report")["padding"]).toBe("0");
    expect(rules.some((r) => r.selectors.includes(".ov-report.compact"))).toBe(false);
  });
});

// ================================================================ Chunk 5: the type scale

describe("Type scale (DESIGN.md Typography): ten sizes off the field, the bug's own two", () => {
  const sizes = (scale: string): number[] => [...css.matchAll(new RegExp(`calc\\((\\d+)px \\* var\\(--${scale}\\)\\)`, "g"))].map((m) => Number(m[1]));

  it("every text-scaled size is one of Inter 13, 15, 17, 24 and display 22, 28, 44, 56, 72, 96", () => {
    const got = sizes("text-scale");
    expect(got.length).toBeGreaterThan(30);
    for (const n of got) expect([13, 15, 17, 22, 24, 28, 44, 56, 72, 96], `${n}px`).toContain(n);
    // The sizes the root variables set: type.hero 96, type.wordmark 56, type.screenTitle 44.
    expect([declsFor(":root")["--menu-hero-size"], declsFor(":root")["--menu-wordmark-size"], declsFor(":root")["--menu-title-size"]]).toEqual(["96px", "56px", "44px"]);
  });

  it("the bar's sizes use --bar-scale and are the bug's (12, 16, 22, 24, 26, 44) or Inter 13 and 15", () => {
    for (const n of sizes("bar-scale")) expect([12, 13, 15, 16, 22, 24, 26, 44], `${n}px`).toContain(n);
  });

  // C5 (FUN36, Joseph 2026-12-13): the one-column block's minimum is the label row plus two short lines (was four lines of type.result).
  it("type.result 24 / 1.25 at 600; type.small 13 / 1.3 for the drive line and the legend; the one-column last play keeps the label row and two short lines", () => {
    expect(declsFor(".result")).toMatchObject({ "font-size": "calc(24px * var(--text-scale))", "line-height": "1.25", "font-weight": "600" });
    for (const sel of [".drive-line", ".panel-foot", ".chip"]) expect(declsFor(sel), sel).toMatchObject({ "font-size": "calc(13px * var(--text-scale))", "line-height": "1.3" });
    expect(declsFor(".panel:not(.wide) .ov-report .report")["min-height"]).toBe("calc(24px * var(--text-scale) + 4px + 2 * 22px * 1.1 * var(--text-scale))");
  });

  it("the snapped sizes (What changed from Prime Time): tagline, h2, h3, .hint, .note, .log-event, the face-off city, the window-too-small text", () => {
    const want: [string, string][] = [
      [".tagline", "calc(17px * var(--text-scale))"],
      [".panel h2", "calc(17px * var(--text-scale))"],
      [".panel h3", "calc(15px * var(--text-scale))"],
      [".hint", "calc(13px * var(--text-scale))"],
      [".note", "calc(15px * var(--text-scale))"],
      [".log-event", "calc(13px * var(--text-scale))"],
      [".fo-city", "calc(17px * var(--text-scale))"],
      [".too-small", "calc(17px * var(--text-scale))"],
    ];
    for (const [sel, size] of want) expect(declsFor(sel)["font-size"], sel).toBe(size);
  });

  it("display sizes: plateDown 56, screenTitle 44, faceoffName 72, the canvas chip 28, the banner word 72 (56 narrow) and its sub line 17", () => {
    expect(declsFor(".sit-dd")["font-size"]).toBe("calc(56px * var(--text-scale))");
    expect(declsFor(".panel h1")["font-size"]).toBe("calc(44px * var(--text-scale))");
    expect(declsFor(".fo-name")["font-size"]).toBe("calc(72px * var(--text-scale))");
    expect(CHIP.px).toBe(28);
    expect([BANNER.wordPx, BANNER.wordPxNarrow, BANNER.subPx]).toEqual([72, 56, 17]);
  });
});

// ================================================================ Chunk 6: the side glyph

describe("Side glyph (DESIGN.md Marks, hud.sideGlyph): a mark off the field, exactly as on it", () => {
  it("a disc: the fill, a 1.5 px ring on radius px / 2 - 0.75; no shadow, no label", () => {
    const svg = sideGlyphSvg("O", "#C62F2F", COLOR.line, 24);
    expect(svg).toMatch(/^<svg [^>]*width="24" height="24" viewBox="0 0 24 24"/);
    expect(svg).toContain('<circle cx="12" cy="12" r="11.25" fill="#C62F2F" stroke="#F5F7F2" stroke-width="1.5"/>');
    expect(svg).not.toMatch(/filter|shadow|<text|gradient/i);
  });

  it("an X: corner to corner, half-diagonal (px / 2 - 1) * 0.707 * 1.2, round caps, 6 px in the ring color then 3.5 px in the fill", () => {
    const svg = sideGlyphSvg("X", "#F29A2E", COLOR.outlineDark, 14);
    const k = Number(((7 - 1) * Math.SQRT1_2 * 1.2).toFixed(3));
    const paths = [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([\d.]+)" stroke-linecap="round"\/>/g)];
    expect(paths.map((m) => [m[2], m[3]])).toEqual([
      [COLOR.outlineDark, "6"],
      ["#F29A2E", "3.5"],
    ]);
    expect(paths[0]?.[1]).toBe(`M${7 - k} ${7 - k}L${7 + k} ${7 + k}M${7 + k} ${7 - k}L${7 - k} ${7 + k}`);
    expect(svg).not.toMatch(/<circle|filter|shadow|<text/);
  });

  const ctx: TextCtx = {
    human: "home",
    teams: { home: { name: "Riverbend Pilots", nickname: "Pilots" }, away: { name: "Harborview Lanterns", nickname: "Lanterns" } },
    players: fixturePlayers(),
    labels: { shotgun: "Shotgun", shortPass: "Short pass", nickelCover3: "Nickel Cover 3" },
    regulationPeriods: 4,
    endZoneYards: 10,
  };

  it("the calls line in parts: a disc before the offense's call and an X before the defense's, each with its team; your call first", () => {
    expect(callsParts(COMPLETE, ctx)).toEqual([
      { team: COMPLETE.before.possession, mark: "O", text: "You: Shotgun, Short pass." },
      { team: COMPLETE.before.possession === "home" ? "away" : "home", mark: "X", text: "They: Nickel Cover 3." },
    ]);
    const away = { ...ctx, human: "away" as const };
    expect(callsParts(COMPLETE, away).map((p) => [p.mark, p.text])).toEqual([
      ["X", "You: Nickel Cover 3."],
      ["O", "They: Shotgun, Short pass."],
    ]);
    // The words are the calls line's, unchanged.
    for (const c of [ctx, away]) expect(callsParts(COMPLETE, c).map((p) => p.text).join(" ")).toBe(callsLine(COMPLETE, c));
    // No defense call (a kick): only the kicking side's call, led by a disc.
    expect(callsParts({ ...COMPLETE, offense: { call: "punt" }, defense: null }, ctx).map((p) => p.mark)).toEqual(["O"]);
  });

  describe("on the calling screen", () => {
    beforeAll(() => installFakeDom(1280, 720));

    // Joseph removed the calls line from the Last play card on 2026-11-28 (docs/DECISIONS.md), so
    // the glyphs are checked where the calls line still shows: each play row of the game log.
    it("the game log's calls lines: each call led by its team's 14 px glyph in that team's colors", () => {
      const g = simGames(1)[0];
      if (g === undefined) throw new Error("no game");
      const events = g.events.slice(0, 80);
      const h = appHarness({ matchup: g.matchup, human: g.human, events });
      const inks = matchupInk(g.matchup.away.index, g.matchup.home.index);
      const list = h.call<FakeEl[]>("gameLogBody", h.game)[0] as FakeEl;
      const rows = list.querySelectorAll(".log-play");
      // The log is newest first.
      const plays = events.filter((e) => e.t === "play").reverse() as typeof g.plays;
      expect(rows.length).toBe(plays.length);
      let checked = 0;
      for (const [i, ev] of plays.entries()) {
        const calls = (rows[i] as FakeEl).querySelector(".calls");
        if (calls === null) continue;
        const spans = calls.elements.filter((e) => e.has("call"));
        expect(spans.length).toBe(ev.defense === null ? 1 : 2);
        for (const sp of spans) {
          const glyph = sp.elements[0] as FakeEl;
          expect(glyph.has("side-glyph")).toBe(true);
          const svg = String((glyph as unknown as { innerHTML: string }).innerHTML);
          expect(svg).toMatch(/width="14" height="14"/);
          const isOffense = sp.textContent.startsWith(ev.before.possession === g.human ? "You:" : "They:");
          const team = isOffense ? ev.before.possession : ev.before.possession === "home" ? "away" : "home";
          expect(glyph.has(isOffense ? "disc" : "x"), sp.textContent).toBe(true);
          expect(svg).toContain(inks[team].fill);
        }
        checked++;
      }
      expect(checked).toBeGreaterThan(10);
    });
  });

  it("the calls line is type.note in chalk (it states a fact); the glyph sits 6 px before its call", () => {
    expect(declsFor(".calls")).toMatchObject({ color: "var(--chalk)" });
    expect(declsFor(".call > .side-glyph")["margin-right"]).toBe("6px");
    expect(declsFor(".side-glyph svg")["overflow"]).toBe("visible");
  });

  it("the down block's team tint and the team edge are gone from the situation line", () => {
    const app = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    expect(app).not.toMatch(/sit-edge|sit-divider|down\.style\.background/);
    expect(app).toMatch(/sideGlyph\(ownMark, this\.inks\(g\.matchup\)\[g\.human\], SIDE_GLYPH\.situation\)/);
  });

  it("the name on a team block reads 5.06 or better in the slot's outline color (the glyph's ring is that same color)", () => {
    for (const [i, f] of SWATCHES.entries()) expect(ratio(hex(TEAM_OUTLINE[i] as string), hex(f)), f).toBeGreaterThanOrEqual(5.06 - 0.02);
  });
});

// ================================================================ Review fixes (2026-11-27)

describe("Every sheet has the spec's padding wherever it sits (DESIGN.md Main menu, other screens)", () => {
  beforeAll(() => installFakeDom(1280, 720));

  it("the pause screen over a game: the panel takes the calling screen's placement, its section is the sheet, and the sheet has padding 20 px 24 px", () => {
    const g = simGames(1)[0];
    if (g === undefined) throw new Error("no game");
    const h = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(h.app, { stack: [{ id: "game" }, { id: "pause" }], pressed: null, menuEnter: null });
    const kids = h.call<FakeEl[]>("panelContent");
    const sheets = kids.filter((e) => e.has("sheet"));
    expect(sheets).toHaveLength(1);
    // Over a game the screen is "calling" whatever is on top, so the panel is placed as .panel.screen.
    expect(gameScreen({ inGame: true, animating: false })).toBe("calling");
    expect(callingPlacement(layoutFor(1280, 720)).where).toBe("screen");
    // Every rule that can reach a sheet on the calling screen (.panel.screen > .sheet) keeps the padding.
    expect(declsFor(".sheet")["padding"]).toBe("20px 24px");
    // Phone layout spec R21.2 (and DESIGN.md Pregame, "On a phone"): the phone pregame sheet takes the phone
    // sheet's 16 px plus the insets. Its rule is scoped to html.layout-stacked or html.layout-short and sits
    // under .menu-frame, so it can't reach the desktop calling screen's sheet; those selectors are left out.
    // Every other rule that sets a sheet's padding is still checked.
    const phoneOrMenu = (x: string): boolean => /^html\.layout-(stacked|short)\b/.test(x.trim()) || /\.menu-frame\b/.test(x);
    const reaching = rules.filter((r) => r.selectors.some((x) => /\.sheet\b/.test(x) && !/:not\(\.screen\)/.test(x) && !phoneOrMenu(x)) && r.decls["padding"] !== undefined);
    expect(reaching.length).toBeGreaterThan(0);
    for (const r of reaching) expect(r.decls["padding"], r.selectors.join(", ")).toBe("20px 24px");
    // The desktop calling screen's sheet (.panel.screen > .sheet) is still 20px 24px: no phone-scoped rule changes it.
    expect(declsFor(".sheet")["padding"]).toBe("20px 24px");
    expect(rules.filter((r) => r.selectors.some((x) => /^\.panel\.screen > \.sheet$/.test(x.trim())) && r.decls["padding"] !== undefined).every((r) => r.decls["padding"] === "20px 24px")).toBe(true);
    // Only a panel placed as an overlay drops it (the overlay is the surface).
    expect(declsFor(".panel:not(.screen) > .sheet")["padding"]).toBe("0");
  });
});

describe("Focus (DESIGN.md Rows, Keyboard focus; Contrast checks, Focus ring)", () => {
  it("every focusable gets the 2 px chalk ring at offset 2 px for :focus-visible; rows and cards override it so the selected one draws none", () => {
    expect(declsFor(":focus-visible")).toMatchObject({ outline: "2px solid var(--chalk)", "outline-offset": "2px" });
    expect(declsFor(".row:focus-visible")["outline"]).toBe("none");
    expect(declsFor(".play-card:focus-visible")["outline"]).toBe("none");
    expect(declsFor(".mark-card:focus-visible")).toMatchObject({ outline: "2px solid var(--chalk)", "outline-offset": "2px" });
    expect(declsFor(".game-log:focus-visible")).toMatchObject({ outline: "2px solid var(--chalk)", "outline-offset": "2px" });
    expect(rules.some((r) => r.selectors.includes(".mark-card:focus"))).toBe(false);
    expect(css).not.toMatch(/#f5c84c/i);
  });
});

describe("Small review fixes", () => {
  it("the window-too-small text and the VS are on the text scale", () => {
    expect(declsFor(".too-small")["font-size"]).toBe("calc(17px * var(--text-scale))");
    expect(declsFor(".fo-vs")["font-size"]).toBe("calc(28px * var(--text-scale))");
  });

  it("the play rail has no padding of its own: playStage's 16 px inset is the only one", async () => {
    const { RAIL } = await import("../src/ui/layout");
    expect(RAIL.inset).toBe(16);
    expect(declsFor(".play-rail")["padding"]).toBeUndefined();
  });

  it("the player card's name is first in the DOM (no CSS order), so screen readers read it first", () => {
    expect(declsFor(".card-head .name")["order"]).toBeUndefined();
    installFakeDom();
    const ink = { fill: SWATCHES[0] as string, ring: TEAM_OUTLINE[0] as string };
    // One builder for every card (docs/specs/m2-player-cards.md): with a team, and without one.
    for (const team of [{ nickname: "Foxes", block: ink, figure: ink }, null]) {
      const head = (playerCard({ name: "Al Smith", position: "QB", number: 7, overall: 80, team, facts: [], ratingsHead: "Ratings", ratings: [] }, 1) as unknown as FakeEl[])[0] as FakeEl;
      expect(head.classes).toContain("card-head");
      const read = head.elements.filter((e) => e.getAttribute("aria-hidden") !== "true");
      expect(read[0]?.elements.map((e) => e.classes[0])).toEqual(["name", "pc-meta"]);
      expect(head.textContent).toBe(`Al Smith#7 QB${team === null ? "" : " Foxes"}, 80 overall`);
    }
    // No screen builds a header of its own.
    for (const f of ["app.ts", "draftDom.ts"]) expect(readFileSync(join(appDir, "src/ui", f), "utf8")).not.toContain('"card-head');
  });

  it("a resting pointer over a row that is not the selected one gets a quiet color.surfaceRaised fill, no bar or ring", () => {
    const d = declsFor(".rows.travel > .row:hover:not(.hl):not(.off)");
    expect(d["background"]).toBe("var(--surface-raised)");
    for (const k of ["outline", "box-shadow", "border"]) expect(d[k], k).toBeUndefined();
    expect(declsFor(".rows.travel > .row:hover::before")["transform"]).toBe("scaleY(0)");
  });
});
