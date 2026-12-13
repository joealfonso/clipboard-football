// The main menu's clipboard (docs/specs/m2-clipboard-menu.md): engineer's focused tests for what the
// booth and main-menu spec tests don't already pin: the clip's parts and placement (CL1, CL8), the
// tokens' mirrors (CL2), the chrome's media query (CL5), the paper rows and the cursor arrow (CL10,
// CL11), the diagram key (CL18), the no-blur rule (CL23) and field.ts's new defaults (CL24). The
// acceptance tests are test-writer's.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/ui/app";
import { CLIP_SVG, CLIPBOARD, clipInk, clipSvg, cursorArrowSvg } from "../src/ui/clipboard";
import { ClickPicker } from "../src/ui/click";
import { drawBall, drawBallFlight, drawMark, viewOf } from "../src/ui/field";
import { layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import { COLOR, SWATCHES, TEAM_END_ZONE, TEAM_MARKER } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";

// The app's save store, in memory: nothing here reaches IndexedDB.
vi.mock("../src/ui/storage", async (orig) => {
  const m = await orig<typeof import("../src/ui/storage")>();
  return { ...m, readSave: async (): Promise<unknown> => undefined, writeSave: async (): Promise<void> => undefined };
});

type Any = Record<string, unknown>;
const appDir = join(import.meta.dirname, "..");
const cssRaw = readFileSync(join(appDir, "src/styles.css"), "utf8");
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
const html = readFileSync(join(appDir, "index.html"), "utf8");
const norm = (s: string | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** The declarations of the first top-level-or-nested rule whose selector list is exactly `sel`. */
function decls(sel: string, text = css): Record<string, string> {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const sels = (m[1] as string).split(",").map((x) => norm(x));
    if (!sels.includes(sel)) continue;
    const out: Record<string, string> = {};
    for (const d of (m[2] as string).split(";")) {
      const i = d.indexOf(":");
      if (i > 0) out[d.slice(0, i).trim()] = norm(d.slice(i + 1));
    }
    return out;
  }
  return {};
}
const rootVars = (() => {
  const out: Record<string, string> = {};
  const body = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1] as string] = norm(m[2]);
  return out;
})();
const kebab = (k: string): string => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

describe("CL1, CL8: the clip", () => {
  it("index.html ships the clip open, its markup equal to CLIP_SVG once whitespace is normalized", () => {
    const m = /<svg class="clip open"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
    const squash = (s: string): string => s.replace(/>\s+</g, "><").replace(/\s+/g, " ").replace(/\s*\/>/g, "/>");
    expect(squash(m)).toBe(squash(CLIP_SVG));
  });

  it("four parts in paint order (shadow, plate, roll, jaw), filled by class only, the jaw centered on x 100", () => {
    installFakeDom();
    for (const open of [true, false]) {
      const svg = clipSvg(open) as unknown as FakeEl;
      expect(svg.getAttribute("class")).toBe(open ? "clip open" : "clip");
      expect(svg.getAttribute("viewBox")).toBe("0 0 200 64");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("focusable")).toBe("false");
      const parts = svg.children as unknown as FakeEl[];
      expect(parts.map((p) => p.getAttribute("class"))).toEqual(["clip-shadow clip-jaw-part", "clip-plate", "clip-roll", "clip-jaw clip-jaw-part"]);
      for (const p of parts) for (const a of ["fill", "stroke", "style"]) expect(p.getAttribute(a), a).toBeNull();
    }
    // The jaw's corners: symmetric about 100; the shadow is the jaw moved 3 down; the plate and roll centered.
    const jaw = [[54, 40], [146, 40], [158, 56], [42, 56]];
    expect(CLIP_SVG).toContain(`d="M${jaw.map(([x, y]) => `${x} ${y}`).join(" L")} Z"`);
    expect(CLIP_SVG).toContain(`d="M${jaw.map(([x, y]) => `${x} ${(y as number) + 3}`).join(" L")} Z"`);
    for (const [x0, w] of [[30, 140], [56, 88]] as const) expect(x0 + w / 2).toBe(100);
  });

  it("CSS: fills from the three clip tokens only; 200 px times --clip-scale, centered, the sheet's top at y 42 of the box", () => {
    expect(decls(".clip-plate")["fill"]).toBe("var(--clip-steel-dark)");
    expect(decls(".clip-roll")["fill"]).toBe("var(--clip-steel)");
    expect(decls(".clip-jaw")["fill"]).toBe("var(--clip-steel)");
    expect(decls(".clip-shadow")["fill"]).toBe("var(--clip-shadow)");
    const c = decls(".clip");
    expect(c["position"]).toBe("absolute");
    expect(c["left"]).toBe("50%");
    expect(c["width"]).toBe("calc(200px * var(--clip-scale))");
    expect(c["top"]).toBe("calc(var(--clip-board-top) - 42px * var(--clip-scale))");
    expect(c["transform"]).toBe("translateX(-50%)");
    // 200 px regular, 160 compact and on phones.
    expect(CLIPBOARD.chrome.regular.clipScale * 200).toBe(200);
    expect(CLIPBOARD.chrome.compact.clipScale * 200).toBe(160);
    expect(CLIPBOARD.chrome.phone.clipScale * 200).toBe(160);
    expect(CLIPBOARD.clipBox.sheetTopAt).toBe(42);
  });
});

describe("CL2: the clipboard tokens", () => {
  const clipKeys = ["clipBoard", "clipSheet", "clipRule", "clipNote", "clipKey", "clipHighlight", "clipRing", "clipSteel", "clipSteelDark", "clipShadow"] as const;

  it("each of the ten is mirrored in :root as its kebab-case variable", () => {
    for (const k of clipKeys) expect(norm(rootVars[kebab(k)]).toLowerCase(), k).toBe(norm(COLOR[k]).toLowerCase());
  });

  it('no COLOR key and no CSS variable contains "paper"', () => {
    expect(Object.keys(COLOR).filter((k) => /paper/i.test(k))).toEqual([]);
    expect([...css.matchAll(/--[a-z0-9-]*paper[a-z0-9-]*/gi)].map((m) => m[0])).toEqual([]);
  });

  it("TEAM_MARKER[i] is the darker of SWATCHES[i] and TEAM_END_ZONE[i] for all eight slots", () => {
    const lum = (hex: string): number => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
    };
    expect(TEAM_MARKER).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      const a = SWATCHES[i] as string;
      const b = TEAM_END_ZONE[i] as string;
      expect((TEAM_MARKER[i] as string).toUpperCase(), `slot ${i}`).toBe((lum(a) <= lum(b) ? a : b).toUpperCase());
    }
  });
});

describe("CL5: the chrome's media query", () => {
  it("the regular chrome comes in at CLIPBOARD.regularFromHeight, on html:not(.layout-stacked), with the regular values", () => {
    const m = /@media \(min-height: (\d+)px\) \{\s*html:not\(\.layout-stacked\) \{([^}]*)\}/.exec(css);
    expect(m).not.toBeNull();
    expect(Number(m?.[1])).toBe(CLIPBOARD.regularFromHeight);
    const r = CLIPBOARD.chrome.regular;
    const want = { "--clip-stage": r.stage, "--clip-board-top": r.board.top, "--clip-board-side": r.board.side, "--clip-board-bottom": r.board.bottom, "--clip-sheet-top": r.sheet.top, "--clip-sheet-side": r.sheet.side, "--clip-sheet-bottom": r.sheet.bottom };
    for (const [k, v] of Object.entries(want)) expect(m?.[2]).toMatch(new RegExp(`${k}: ${v}px;`));
    expect(m?.[2]).toMatch(/--clip-scale: 1;/);
    // The compact set is :root's.
    const c = CLIPBOARD.chrome.compact;
    expect([rootVars["--clip-stage"], rootVars["--clip-board-top"], rootVars["--clip-sheet-side"], rootVars["--clip-scale"]]).toEqual([`${c.stage}px`, `${c.board.top}px`, `${c.sheet.side}px`, String(c.clipScale)]);
  });
});

describe("CL10, CL11: the paper rows and the cursor arrow", () => {
  /** Every selector of the clipboard block that mentions a row. */
  const block = css.slice(css.indexOf(".menu-frame.splash {"), css.indexOf(".menu-brand > .menu-art-col"));
  const rowSelectors = [...block.matchAll(/([^{}]+)\{/g)].map((m) => norm(m[1])).filter((s) => !s.startsWith("@") && /\.row|hl-arrow|\.swatch/.test(s)).flatMap((s) => s.split(",").map((x) => norm(x)));

  it("every paper row rule is scoped under .clip-sheet (the dark rows are untouched)", () => {
    expect(rowSelectors.length).toBeGreaterThan(20);
    for (const s of rowSelectors) expect(s, s).toMatch(/^(\.input-touch )?\.clip-sheet /);
  });

  it("at rest: ink label, clipNote note, the key clipKey with clipNote, 34 px left padding, no gold bar", () => {
    expect(decls(".clip-sheet .row")).toMatchObject({ color: "var(--ink)", "padding-left": "34px" });
    expect(decls(".clip-sheet .row::before")["display"]).toBe("none");
    expect(decls(".clip-sheet .row .note")["color"]).toBe("var(--clip-note)");
    expect(decls(".clip-sheet .row .key")).toMatchObject({ background: "var(--clip-key)", color: "var(--clip-note)" });
  });

  it("selected: the highlighter, note ink, the key ink with the sheet's color; pressed: the key gold with ink", () => {
    expect(decls(".clip-sheet .row.hl")["background"]).toBe("var(--clip-highlight)");
    expect(decls(".clip-sheet .row.hl .note")["color"]).toBe("var(--ink)");
    expect(decls(".clip-sheet .row.hl .key")).toMatchObject({ background: "var(--ink)", color: "var(--clip-sheet)" });
    expect(decls(".clip-sheet .row:active .key")).toMatchObject({ background: "var(--gold)", color: "var(--ink)" });
    expect(decls(".clip-sheet .row")["--row-press-fill"]).toBe("var(--gold)");
  });

  it("off: clipNote, the key with no fill; off and selected a 1 px dashed clipNote outline and no fill", () => {
    expect(decls(".clip-sheet .row.off .key")).toMatchObject({ background: "transparent", color: "var(--clip-note)" });
    expect(decls(".clip-sheet .row.off.hl")).toMatchObject({ background: "transparent", outline: "1px dashed var(--clip-note)", "outline-offset": "-2px" });
    expect(decls(".clip-sheet .row:focus-visible:not(.hl)")).toMatchObject({ outline: "2px solid var(--ink)", "outline-offset": "2px" });
    expect(decls(".clip-sheet .swatch")["box-shadow"]).toBe("inset 0 0 0 1px var(--clip-ring)");
  });

  it("the arrow: 16 by 12 at 8 px in the highlight, centered, ink; one round 2.5 px path in currentColor", () => {
    expect(decls(".clip-sheet .row-hl")["background"]).toBe("var(--clip-highlight)");
    expect(decls(".clip-sheet .row-hl::before")["display"]).toBe("none");
    expect(decls(".clip-sheet .row-hl > .hl-arrow")).toEqual({ position: "absolute", left: "8px", top: "50%", width: "16px", height: "12px", transform: "translateY(-50%)", color: "var(--ink)" });
    installFakeDom();
    const svg = cursorArrowSvg() as unknown as FakeEl;
    expect(svg.getAttribute("class")).toBe("hl-arrow");
    expect([svg.getAttribute("width"), svg.getAttribute("height"), svg.getAttribute("aria-hidden")]).toEqual(["16", "12", "true"]);
    const paths = svg.children as unknown as FakeEl[];
    expect(paths).toHaveLength(1);
    const p = paths[0] as FakeEl;
    expect([p.getAttribute("stroke"), p.getAttribute("stroke-width"), p.getAttribute("stroke-linecap"), p.getAttribute("stroke-linejoin"), p.getAttribute("fill")]).toEqual(["currentColor", "2.5", "round", "round", "none"]);
  });

  it("the arrow rides only in the main menu's highlight (app.ts appends it in splashRows alone)", () => {
    const src = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    expect(src.match(/cursorArrowSvg\(\)/g)).toHaveLength(1);
    const rows = src.slice(src.indexOf("  private splashRows(): HTMLElement[] {"), src.indexOf("  private splashRows(): HTMLElement[] {") + 2000);
    expect(rows).toContain('rows.querySelector<HTMLElement>(".row-hl")?.append(cursorArrowSvg());');
  });
});

describe("CL18: the diagram key", () => {
  const peek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" } };
  let app: Any;
  let menu: FakeEl;
  const call = <T>(name: string, ...args: unknown[]): T => (App.prototype as unknown as Record<string, (...a: unknown[]) => T>)[name]?.apply(app, args) as T;

  beforeEach(() => {
    installFakeDom();
    menu = new FakeEl("section");
    app = Object.create(App.prototype) as Any;
    Object.assign(app, { root: { menu }, hasSave: true, storage: true, checking: false, menuInk: null, menuKey: null });
  });

  it("no save, no storage, or still checking: no key", () => {
    for (const s of [{ hasSave: false }, { storage: false }, { checking: true }]) {
      Object.assign(app, { hasSave: true, storage: true, checking: false }, s);
      expect(call("diagramKey")).toBeNull();
    }
  });

  it("with a save, before the peek: the line is there (its height held), empty, aria-hidden", () => {
    const k = call<FakeEl>("diagramKey");
    expect(k.has("diagram-key")).toBe(true);
    expect(k.has("has-save")).toBe(true);
    expect(k.getAttribute("aria-hidden")).toBe("true");
    expect(k.children).toHaveLength(0);
    expect(decls(".diagram-key.has-save")["min-height"]).toMatch(/var\(--text-scale\)/);
    expect(decls(".diagram-key")).toMatchObject({ "white-space": "nowrap", color: "var(--clip-note)", margin: "8px 0 0" });
  });

  it("each loop: the offense's disc and nickname, then the defense's X and nickname, in their markers, no ring", () => {
    const key = call<FakeEl>("diagramKey");
    menu.append(key);
    const ink = call<ReturnType<typeof clipInk>>("inkOf", peek);
    expect(ink).toEqual(clipInk(peek));
    // The same object for the same peek (so the key knows the loop shows these teams).
    expect(call("inkOf", peek)).toBe(ink);
    call("setDiagramKey", "away", ink);
    const read = (): { name: string; svg: string }[] =>
      (key.children as unknown as FakeEl[]).map((c) => ({ name: c.textContent, svg: String(((c.children as unknown as FakeEl[])[0] as unknown as Any)["innerHTML"]) }));
    let parts = read();
    expect(parts.map((p) => p.name)).toEqual(["Lanterns", "Herons"]);
    expect(parts[0]?.svg).toContain("<circle");
    expect(parts[0]?.svg).toContain(ink.O.fill);
    expect(parts[1]?.svg).not.toContain("<circle");
    expect(parts[1]?.svg).toContain(ink.X.fill);
    for (const p of parts) expect(p.svg).toMatch(/width="14" height="14"/);
    // Herons' ball next loop: Herons first, still in Herons' marker.
    call("setDiagramKey", "home", ink);
    parts = read();
    expect(parts.map((p) => p.name)).toEqual(["Herons", "Lanterns"]);
    expect(parts[0]?.svg).toContain(ink.X.fill);
    expect(parts[0]?.svg).toContain("<circle");
    // A neutral loop (no teams yet): the key empties; its line stays.
    call("setDiagramKey", "away", clipInk(null));
    expect(key.children).toHaveLength(0);
  });
});

// Review notes (a) and (b): the key follows the loop's teams by their colors, and empties when the
// play shows no marks (after a game the save is read again and the loop restarts with none).
describe("CL18: the key's teams, by key, and cleared when the play has no marks", () => {
  const peek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" } };
  let app: Any;
  let menu: FakeEl;
  const call = <T>(name: string, ...args: unknown[]): T => (App.prototype as unknown as Record<string, (...a: unknown[]) => T>)[name]?.apply(app, args) as T;

  beforeEach(() => {
    installFakeDom();
    menu = new FakeEl("section");
    app = Object.create(App.prototype) as Any;
    Object.assign(app, { root: { menu }, hasSave: true, storage: true, checking: false, menuInk: null, menuKey: null });
  });

  it("an equal ink that is a different object still names the save's teams", () => {
    const key = call<FakeEl>("diagramKey");
    menu.append(key);
    call("inkOf", peek);
    call("setDiagramKey", "home", clipInk(peek));
    expect((key.children as unknown as FakeEl[]).map((c) => c.textContent)).toEqual(["Herons", "Lanterns"]);
    // Other teams' colors: not this save's, so no names.
    call("setDiagramKey", "home", clipInk({ away: { index: 1, nickname: "A" }, home: { index: 3, nickname: "B" } }));
    expect(key.children).toHaveLength(0);
  });

  it("drawMenuArt with the play not settled (no marks): the key empties and the loop runs with no art", () => {
    const key = call<FakeEl>("diagramKey");
    menu.append(key);
    const ink = call<ReturnType<typeof clipInk>>("inkOf", peek);
    call("setDiagramKey", "away", ink);
    expect(key.children).toHaveLength(2);
    const canvas = new FakeEl("canvas");
    menu.append(canvas);
    const runs: unknown[][] = [];
    Object.assign(app, {
      menuArt: canvas,
      menuDiagram: { s: 9, yards: 40, width: 498, height: 360 },
      templates: null,
      ui: null,
      settings: { textSize: 100 },
      menuArtKey: "",
      peek: undefined,
      splashLoop: { running: false, run: (...a: unknown[]) => runs.push(a), setScene: () => undefined },
      reducedMotion: () => false,
      pageK: () => 1,
    });
    call("drawMenuArt");
    expect(runs).toHaveLength(1);
    expect(runs[0]?.[3]).toBeNull();
    expect(key.children).toHaveLength(0);
    expect(app["menuKey"]).toBeNull();
  });
});

// Coordinator FLAG 3 (CL11): in touch mode the highlight and arrow are hidden at rest and show on a
// main menu row while a finger holds it; they hide when it lifts or slides off.
describe("CL11: a held finger on a main menu row", () => {
  let app: Any;
  let menu: FakeEl;
  let rows: FakeEl;
  let marked = 0;
  const call = <T>(name: string, ...args: unknown[]): T => (App.prototype as unknown as Record<string, (...a: unknown[]) => T>)[name]?.apply(app, args) as T;

  beforeEach(() => {
    installFakeDom();
    menu = new FakeEl("section");
    const sheet = new FakeEl("div");
    sheet.setAttribute("class", "clip-sheet");
    rows = new FakeEl("div");
    rows.setAttribute("class", "rows travel");
    for (const [k, i] of [["1", "0"], ["2", "1"], ["3", "2"]]) {
      const b = new FakeEl("button");
      b.setAttribute("class", "row");
      b.setAttribute("data-key", k as string);
      b.setAttribute("data-i", i as string);
      rows.append(b);
    }
    sheet.append(rows);
    menu.append(sheet);
    marked = 0;
    app = Object.create(App.prototype) as Any;
    Object.assign(app, { root: { menu, panel: new FakeEl("section") }, highlight: 0, menuHeld: null, heldKey: null, markHighlight: () => (marked += 1), renderStatus: () => undefined });
  });

  it("the CSS: .holding shows the highlight and its arrow in touch mode, with no slide, on the paper only", () => {
    expect(decls(".input-touch .clip-sheet .rows.holding > .row-hl")).toEqual({ visibility: "visible", transition: "none" });
    expect(decls(".input-touch .row-hl")["visibility"]).toBe("hidden");
    const held = [...css.matchAll(/([^{}]+)\{/g)].map((m) => norm(m[1])).filter((x) => /\.holding/.test(x));
    for (const x of held) expect(x, x).toMatch(/^\.input-touch \.clip-sheet /);
  });

  it("holding a row moves the highlight to it and marks the group; sliding off or lifting lets go", () => {
    call("holdMenuRow", "3");
    expect(app["menuHeld"]).toBe("3");
    expect(app["highlight"]).toBe(2);
    expect(marked).toBe(1);
    expect(rows.has("holding")).toBe(true);
    // A move still over the held row keeps it.
    Object.assign(app, { rowKeyAt: () => "3" });
    call("tileMove", { pointerType: "touch" });
    expect(rows.has("holding")).toBe(true);
    // Sliding onto another row (or off every row) lets go.
    Object.assign(app, { rowKeyAt: () => "2" });
    call("tileMove", { pointerType: "touch" });
    expect(rows.has("holding")).toBe(false);
    expect(app["menuHeld"]).toBeNull();
    // Holding again, then the finger lifts (rowUp lets go before it picks).
    call("holdMenuRow", "1");
    expect(rows.has("holding")).toBe(true);
    call("releaseMenuRow");
    expect(rows.has("holding")).toBe(false);
    call("releaseMenuRow");
    expect(app["menuHeld"]).toBeNull();
  });

  it("rowDown holds only by touch, only on the main menu, and never a call tile", () => {
    const down = (pointerType: string, splash: boolean, tile: unknown = null): void => {
      Object.assign(app, { menuHeld: null, tabFocus: false, frState: { room: null }, animating: false, clicks: { down: () => undefined }, clickScreen: () => "title", rowKeyAt: () => "2", tileAt: () => tile, splashScreen: () => splash, callingAt: 0, motion: null });
      rows.classList.remove("holding");
      call("rowDown", { pointerType, ctrlKey: false, metaKey: false, altKey: false, button: 0, target: null });
    };
    down("touch", true);
    expect(rows.has("holding")).toBe(true);
    down("mouse", true);
    expect(rows.has("holding")).toBe(false);
    down("touch", false);
    expect(rows.has("holding")).toBe(false);
  });

  // Re-review FLAG: a rebuild while a finger holds a row (the peek answering, its 1 s wait, the
  // franchise probe) keeps the highlight on the held row, not the opening row.
  it("a rebuild under a held finger keeps the highlight, the arrow's row and .holding on the held row", () => {
    installFakeDom(1440, 900);
    (document as unknown as { documentElement: FakeEl }).documentElement = new FakeEl("html");
    (window as unknown as Any)["setTimeout"] = (): number => 1;
    const g0 = simGame(1, "away");
    const hh = appHarness({ matchup: g0.matchup, human: g0.human, settings: { textSize: 100, reducedMotion: "off" } });
    const real = hh.app as unknown as Any;
    const m = (real["root"] as { menu: FakeEl }).menu;
    m.setAttribute("class", "main-menu");
    const canvas = new FakeEl("canvas");
    canvas.setAttribute("class", "menu-art");
    Object.assign(real, {
      game: null, stack: [{ id: "title" }], client: { send: () => undefined }, screenTrail: new FocusTrail(), menuArt: canvas, canvas2d: true, storage: true,
      hasSave: true, checking: false, saveFailed: false, storageWarning: null, menuShown: null, heroEnter: undefined,
      splashLoop: { running: false, run: () => undefined, setScene: () => undefined, stop: () => undefined }, menuEnter: null, pressed: null, hlShown: null,
      autoHighlight: true, highlight: 0, menuArtKey: "", animator: { redraw: () => undefined }, intro: null, loading: null,
      reducedQuery: { matches: false, addEventListener: () => undefined }, layoutNow: layoutFor(1440, 900, TEMPLATES.field), clicks: new ClickPicker<unknown>(), pick: () => undefined,
    });
    const hlKey = (): string | undefined => m.querySelectorAll(".clip-sheet .row").find((b) => b.has("hl"))?.getAttribute("data-key") ?? undefined;
    hh.call("render");
    // With a save the opening highlight is Continue (2).
    expect(hlKey()).toBe("2");
    hh.call("holdMenuRow", "4");
    expect(hlKey()).toBe("4");
    // The peek answers (or its wait ends) mid-hold: the menu rebuilds.
    real["peek"] = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "away", score: { away: 0, home: 0 }, period: 1, clock: 900, final: false, regulation: 4 };
    hh.call("render");
    expect(real["highlight"]).toBe(3);
    expect(hlKey()).toBe("4");
    expect((m.querySelector(".clip-sheet .rows") as FakeEl).has("holding")).toBe(true);
    // Lifted: the next rebuild is the opening highlight's again (the hold chose nothing).
    hh.call("releaseMenuRow");
    hh.call("render");
    expect(hlKey()).toBe("2");
    expect((m.querySelector(".clip-sheet .rows") as FakeEl).has("holding")).toBe(false);
  });

  it("holding a row re-renders the status line (an off row's reason follows the hold)", () => {
    let statuses = 0;
    Object.assign(app, { renderStatus: () => (statuses += 1) });
    call("holdMenuRow", "2");
    expect(statuses).toBe(1);
  });

  it("a rebuild under a held finger keeps the hold showing (splashRows)", () => {
    const src = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    const rowsSrc = src.slice(src.indexOf("  private splashRows(): HTMLElement[] {"), src.indexOf("  private splashRows(): HTMLElement[] {") + 2400);
    expect(rowsSrc).toContain('if (this.menuHeld != null) rows.classList.add("holding");');
  });
});

describe("CL23: no blur, drop shadow or backdrop filter in the clipboard's CSS", () => {
  it("the clipboard block and the phone clipboard rules", () => {
    const desk = css.slice(css.indexOf("@media (min-height: 760px)"), css.indexOf(".call-left"));
    const phone = css.slice(css.lastIndexOf("html.layout-stacked .menu-frame.splash"));
    for (const b of [desk, phone]) {
      expect(b.length).toBeGreaterThan(200);
      expect(b).not.toMatch(/backdrop-filter|drop-shadow|blur\(|gradient/);
    }
  });
});

describe("CL24: field.ts's new parameters default to the old paint", () => {
  type Op = string;
  function rec(): { g: CanvasRenderingContext2D; ops: Op[] } {
    const ops: Op[] = [];
    const state: Record<string, unknown> = { fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, shadowBlur: 0, shadowColor: "rgba(0, 0, 0, 0)", globalAlpha: 1, font: "10px sans-serif" };
    const g = new Proxy(state, {
      get(t, p: string) {
        if (p === "measureText") return (s: string) => ({ width: s.length * 7 });
        if (p in t) return t[p];
        return (...a: unknown[]) => ops.push(`${p}(${a.map(String).join(",")}) fill=${String(t["fillStyle"])} stroke=${String(t["strokeStyle"])} w=${String(t["lineWidth"])} blur=${String(t["shadowBlur"])}`);
      },
      set(t, p: string, v: unknown) {
        t[p] = v;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    return { g, ops };
  }
  const v = viewOf(layoutFor(1280, 720), 50);

  it("drawMark: the default equals shadowed = true; shadowed = false casts no shadow", () => {
    for (const ink of [{ fill: "#B85A1E", ring: "#FFFFFF" }, { fill: "#3263D2", ring: null }]) {
      for (const side of ["O", "X"] as const) {
        const a = rec();
        const b = rec();
        const c = rec();
        drawMark(a.g, side, ink, 100, 100, 7);
        drawMark(b.g, side, ink, 100, 100, 7, true);
        drawMark(c.g, side, ink, 100, 100, 7, false);
        expect(a.ops).toEqual(b.ops);
        // The old paint casts shadow.mark on the disc and the X's ring pass (an X with no ring has none).
        expect(a.ops.some((o) => !o.endsWith("blur=0"))).toBe(side === "O" || ink.ring !== null);
        expect(c.ops.length).toBeGreaterThan(0);
        expect(c.ops.every((o) => o.endsWith("blur=0"))).toBe(true);
      }
    }
  });

  it("drawBall and drawBallFlight: the defaults equal the old explicit values", () => {
    const a = rec();
    const b = rec();
    drawBall(a.g, v, 20, 30);
    drawBall(b.g, v, 20, 30, 1, { outline: COLOR.line, shadowed: true });
    expect(a.ops).toEqual(b.ops);
    expect(a.ops.length).toBeGreaterThan(0);
    const c = rec();
    drawBall(c.g, v, 20, 30, 1, { outline: COLOR.clipSheet, shadowed: false });
    expect(c.ops.every((o) => o.endsWith("blur=0"))).toBe(true);
    const f = rec();
    const h = rec();
    drawBallFlight(f.g, v, { x: 20, y: 30 }, { x: 30, y: 50 });
    drawBallFlight(h.g, v, { x: 20, y: 30 }, { x: 30, y: 50 }, COLOR.line);
    expect(f.ops).toEqual(h.ops);
    expect(f.ops.length).toBeGreaterThan(0);
  });
});
