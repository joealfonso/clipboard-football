// Spec-check tests for docs/specs/m2-clipboard-menu.md, revisions 1, 2 and 2.1 (the criteria in force:
// CL1 to CL29 as revision 2 left them, CL30 to CL47, CL48 to CL54), written by test-writer from the
// spec's criteria and DESIGN.md "Main menu (menu mode)", not from the implementation. They fill the
// gaps the booth, main-menu, phone and engineer's clipboard-menu tests leave: see the criterion to
// test map in the report. Every expected value is typed from the spec or DESIGN.md, except where a
// comment says the value is read from the shipped token (CLIPBOARD, COLOR) that the spec names.
// Where a criterion was replaced or amended, the test carries its number: CL34 and CL35 (the board and
// the sheet, replacing CL6 and CL7), CL36 (the clip, replacing CL8), CL38 and CL39 (the ladder and the
// play's place, replacing CL19 and CL20), CL33 (columns), CL40 (wordmark), CL45 (assets rows), CL49
// (the key's line, amending CL18), and the revision 2.1 block at the end (CL48 to CL53). The revision
// 2.1 gaps beyond it are in clipboard-menu-r21.spec-check.test.ts.
//
// Runs in node on the repo's tiny fake DOM (no jsdom, no layout engine): styles.css and index.html are
// read as text; the App's own menu methods run on the fake DOM with measured heights supplied.
//
// Not covered here (needs a browser or a human): CL43 (no scroll at the listed sizes, which replaced
// CL25), CL44 (measured forms and plays), CL46 (art-director screenshots, which replaced CL28), CL47
// (Joseph's playtest, which replaced CL29), CL54 (the play at three laptop sizes).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SavePeek } from "../src/engine/protocol";
import { App } from "../src/ui/app";
import { CLIPBOARD, clipInk } from "../src/ui/clipboard";
import { ClickPicker } from "../src/ui/click";
import { layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import { COLOR, MENU_ENTER, TEAM_MARKER, matchupSlots } from "../src/ui/tokens";
import { clipRects } from "./clip-fake-layout";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";

// The app's save store, in memory (as the booth spec test does): nothing here reaches IndexedDB.
vi.mock("../src/ui/storage", async (orig) => {
  const m = await orig<typeof import("../src/ui/storage")>();
  return { ...m, readSave: async (): Promise<unknown> => undefined, writeSave: async (): Promise<void> => undefined };
});

type Any = Record<string, unknown>;
const appDir = join(import.meta.dirname, "..");
const root = join(appDir, "../..");
const cssRaw = readFileSync(join(appDir, "src/styles.css"), "utf8");
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
const html = readFileSync(join(appDir, "index.html"), "utf8");
const norm = (s: string | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

interface Rule {
  readonly selectors: readonly string[];
  readonly decls: Readonly<Record<string, string>>;
}
const rules: Rule[] = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => {
  const decls: Record<string, string> = {};
  for (const d of (m[2] as string).split(";")) {
    const i = d.indexOf(":");
    if (i > 0) decls[d.slice(0, i).trim()] = norm(d.slice(i + 1));
  }
  return { selectors: (m[1] as string).split(",").map((s) => norm(s)), decls };
});
/** The declarations of the first rule whose selector list holds exactly `sel`. */
const decls = (sel: string): Readonly<Record<string, string>> => rules.find((r) => r.selectors.includes(sel))?.decls ?? {};
/** Every rule that has `sel` in its selector list. */
const rulesFor = (sel: string): Rule[] => rules.filter((r) => r.selectors.includes(sel));
/** The body of `@keyframes name { ... }`, braces matched. */
function keyframes(name: string): string {
  const at = css.indexOf(`@keyframes ${name} {`);
  if (at < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", at) + 1, i);
  }
  return "";
}
const px = (v: string | undefined): number => Number(/^(-?[\d.]+)px$/.exec(v ?? "")?.[1] ?? NaN);

// ---------------------------------------------------------------- a fake menu app with measured heights

// Revision 2 (Fit rule, the spec's estimate): the brand 105 px on one wordmark line, the desktop rows
// column 381 (360 plus the status line's second line); the fit steps take off the tagline (41) and
// about 28 px of rows.
let brandText = 105;
let rowsH = 381;
let keyLine = 17;
/**
 * The lead's FLAG on R21-0: when set, the rows column is measured from its rows rather than given as
 * one constant. Each row is its padding and its label line, plus on a phone (notes under the labels)
 * a note line for each note or reason it has (two for Continue's mini bug), and at least the lines it
 * holds (bug-slot two, note-slot one); on desktop the notes are inline and only Continue's slot adds
 * height. The status line and the footer keys' line add 82 px. A row that loses or gains a note line
 * when the save check settles changes this height, as it would in a browser.
 */
let rowsFromNotes = false;
const modelRows = (frame: FakeEl | null): number => {
  const group = frame === null ? undefined : byClass(frame, "rows")[0];
  if (group === undefined) return rowsH;
  const phone = group.has("notes-under");
  let total = 82;
  for (const b of group.elements.filter((c) => c.has("row"))) {
    const held = b.has("bug-slot") ? 2 : b.has("note-slot") ? 1 : 0;
    const lines = b.elements.reduce((n, c) => n + (c.has("bug-note") ? 2 : c.has("note") || c.has("reason") ? 1 : 0), 0);
    total += phone ? Math.max(48, 20 + 22.1 + 21 * Math.max(held, lines)) : b.has("bug-slot") ? 62 : 48;
  }
  return total;
};
let textNow = 100;
const frameOf = (e: FakeEl): FakeEl | null => {
  for (let x: FakeEl | null = e; x !== null; x = x.parentElement) if (x.has("menu-frame") && x.has("splash")) return x;
  return null;
};

/** A fresh fake DOM whose elements report the heights a browser would measure for the three columns, and (revision 2) the board and the play's room from them. */
function freshDom(w: number, h: number): void {
  installFakeDom(w, h);
  const doc = document as unknown as { createElement(t: string): unknown; documentElement: FakeEl };
  const make = doc.createElement.bind(doc) as (t: string) => FakeEl;
  doc.createElement = (t: string): unknown => {
    const e = make(t);
    const box = (hgt: number) => ({ left: 0, top: 0, width: 976, height: hgt, right: 976, bottom: hgt });
    Object.defineProperty(e, "getBoundingClientRect", {
      value: () => {
        if (e.has("menu-brand")) return box(brandText + (e.elements.some((c) => c.has("menu-art-col")) ? CLIPBOARD.playGap : 0));
        if (e.has("menu-rows-col")) return box(rowsFromNotes ? modelRows(frameOf(e)) : rowsH);
        if (e.has("diagram-key")) return box(keyLine);
        const f = e.has("clip-board") || e.has("menu-art-col") ? frameOf(e) : null;
        if (f !== null) return clipRects(f, { brand: brandText, tagline: 41, rows: rowsFromNotes ? modelRows(f) : rowsH, rows44: 28, footer: 40, key: keyLine, textSize: textNow })[e.has("clip-board") ? "board" : "art"];
        return e.rect;
      },
    });
    return e;
  };
  doc.documentElement = new FakeEl("html");
}

interface Spy {
  runs: { fit: { s: number; yards: number }; art: unknown; still: boolean; teams: unknown; human: string; onLoop?: ((offense: "away" | "home", ink: unknown) => void) | undefined }[];
  running: boolean;
  run(c: unknown, fit: { s: number; yards: number }, style: unknown, art: unknown, still: boolean, teams?: unknown, human?: string, k?: number, onLoop?: (o: "away" | "home", ink: unknown) => void): void;
  setScene(): void;
  stop(): void;
}
function loopSpy(): Spy {
  const spy: Spy = {
    runs: [],
    running: false,
    run(_c, fit, _s, art, still, teams, human, _k, onLoop) {
      spy.runs.push({ fit, art, still, teams: teams ?? null, human: human ?? "away", onLoop });
      spy.running = art !== null && !still;
    },
    setScene() {},
    stop() {
      spy.running = false;
    },
  };
  return spy;
}

interface MenuApp {
  readonly app: Any & App;
  readonly menu: FakeEl;
  readonly loop: Spy;
  readonly picked: string[];
  call<T>(name: string, ...args: unknown[]): T;
  frame(): FakeEl;
}
function menuApp(o: { w?: number; h?: number; textSize?: 100 | 125 | 150 | 200; reduced?: "on" | "off" | "system"; queryMatches?: boolean; hasSave?: boolean; storage?: boolean; canvas2d?: boolean; loading?: unknown; stack?: unknown[]; highlight?: number; touch?: boolean } = {}): MenuApp {
  const w = o.w ?? 1440;
  const h = o.h ?? 900;
  freshDom(w, h);
  textNow = o.textSize ?? 100;
  const win = window as unknown as Record<string, unknown>;
  win["setTimeout"] = (): number => 1;
  const g0 = simGame(1, "away");
  const hh = appHarness({ matchup: g0.matchup, human: g0.human, settings: { textSize: o.textSize ?? 100, reducedMotion: o.reduced ?? "off" } });
  const menu = (hh.app["root"] as unknown as { menu: FakeEl }).menu;
  menu.setAttribute("class", "main-menu");
  const loop = loopSpy();
  const canvas = new FakeEl("canvas");
  canvas.setAttribute("id", "menu-art");
  canvas.setAttribute("class", "menu-art");
  canvas.setAttribute("aria-hidden", "true");
  const picked: string[] = [];
  Object.assign(hh.app, {
    game: null,
    stack: o.stack ?? [{ id: "title" }],
    client: { send: () => undefined },
    screenTrail: new FocusTrail(),
    menuArt: canvas,
    canvas2d: o.canvas2d ?? true,
    storage: o.storage ?? true,
    hasSave: o.hasSave ?? false,
    checking: false,
    saveFailed: false,
    storageWarning: null,
    menuShown: null,
    heroEnter: undefined,
    splashLoop: loop,
    menuEnter: null,
    pressed: null,
    hlShown: null,
    autoHighlight: true,
    highlight: o.highlight ?? 0,
    menuArtKey: "",
    animator: { redraw: () => undefined },
    intro: null,
    loading: o.loading ?? null,
    reducedQuery: { matches: o.queryMatches ?? false, addEventListener: () => undefined },
    layoutNow: layoutFor(w, h, TEMPLATES.field),
    clicks: new ClickPicker<unknown>(),
    pick: (k: string) => picked.push(k),
  });
  return { app: hh.app, menu, loop, picked, call: hh.call, frame: () => menu.elements[0] as FakeEl };
}
const all = (e: FakeEl): FakeEl[] => e.all();
const byClass = (e: FakeEl, cls: string): FakeEl[] => all(e).filter((d) => d.has(cls));
const rowButtons = (e: FakeEl): FakeEl[] => all(e).filter((d) => d.tagName === "button" && d.has("row"));
const clipOf = (f: FakeEl): FakeEl => byClass(f, "clip")[0] as FakeEl;
const key = (k: string) => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => undefined });

afterEach(() => {
  vi.restoreAllMocks();
  brandText = 105;
  rowsH = 381;
  keyLine = 17;
  textNow = 100;
});

// ================================================================= CL6, CL7: the board and the sheet, flat

describe("CL6, CL7: the board and the sheet are flat (no gradient, texture, filter or extra shadow)", () => {
  // Revision 2 (CL34, CL35): the ring goes; the sheet's one box-shadow is the sheet under it.
  it("CL34: .clip-board is the clipBoard fill, the chrome's radius, sized from boardBox, with no ring, shadow, border or texture", () => {
    const d = decls(".clip-board");
    expect(d["background"]).toBe("var(--clip-board)");
    expect(d["border-radius"]).toBe("var(--clip-board-radius)");
    expect(d["width"]).toMatch(/^var\(--board-w,/);
    expect(d["min-height"]).toMatch(/^var\(--board-h,/);
    expect(d["padding"]).toBe("var(--clip-band) var(--clip-board-side) var(--clip-board-bottom)");
    for (const bad of ["box-shadow", "filter", "backdrop-filter", "background-image", "border", "outline"]) expect(d[bad], bad).toBeUndefined();
    expect(decls(".menu-frame.splash.turned > .clip-board")["padding"]).toBe("var(--clip-board-side) var(--clip-board-side) var(--clip-board-side) var(--clip-band)");
  });

  it("CL35: .clip-sheet is the clipSheet fill, square, no border, no background image, and exactly one zero-blur box-shadow, the sheet under it", () => {
    const d = decls(".clip-sheet");
    expect(d["background"]).toBe("var(--clip-sheet)");
    expect(["0", "0px"]).toContain(d["border-radius"]);
    expect(["0", "none", "0px"]).toContain(d["border"]);
    expect(d["box-shadow"]).toBe("3px 4px 0 0 var(--clip-under)");
    expect(d["background-image"]).toBeUndefined();
    expect(d["filter"]).toBeUndefined();
  });

  it("CL23, CL34, CL35: no rule on the board, sheet or clip, at any width, sets a filter, background image, text shadow or a shadow but the sheet under (the swatch's ring is the one other box-shadow)", () => {
    const mine = rules.filter((r) => r.selectors.some((s) => /(^|[ >.])clip(-board|-sheet|-plate|-roll|-jaw|-shadow|-rivet|-lever|-lip)?\b/.test(s) && !/clip-path/.test(s)));
    expect(mine.length).toBeGreaterThan(30);
    for (const r of mine) {
      const where = r.selectors.join(", ");
      for (const bad of ["filter", "backdrop-filter", "background-image", "text-shadow"]) expect(r.decls[bad], `${where}: ${bad}`).toBeUndefined();
      const bs = r.decls["box-shadow"];
      if (bs !== undefined) expect(["none", "3px 4px 0 0 var(--clip-under)", "inset 0 0 0 1px var(--clip-ring)"], where).toContain(bs);
      if (bs !== undefined && bs.includes("clip-under")) expect(r.selectors, where).toEqual([".clip-sheet"]);
    }
    expect(css).not.toMatch(/blur\(/);
  });

  it("CL34: on phones the board is never full bleed: the frame's padding is the stage margin plus each inset, radius 16, the phone sets the constants", () => {
    const frame = decls("html.layout-stacked .menu-frame.splash");
    const P = CLIPBOARD.chrome.phone;
    // Revision 2.1 (CL34, R21-2): the board reaches into the bottom inset; only the part of it the stage,
    // the board's bottom padding and the sheet's don't cover is kept clear (boardBox's `extra`).
    expect(frame["padding"]).toBe("calc(var(--clip-stage) + var(--safe-top)) calc(var(--clip-stage) + var(--safe-right)) calc(var(--clip-stage) + max(0px, var(--safe-bottom) - (var(--clip-stage) + var(--clip-board-bottom) + var(--clip-sheet-bottom)))) calc(var(--clip-stage) + var(--safe-left))");
    expect(decls("html.layout-short .menu-frame.splash")["padding-bottom"]).toBe("calc(var(--clip-stage) + max(0px, var(--safe-bottom) - (var(--clip-stage) + var(--clip-board-side) + var(--clip-sheet-bottom))))");
    // At the iPhone insets in U1 and S1 that is the stage margin alone (34 - 36 and 21 - 22 are under 0).
    expect(Math.max(0, 34 - (8 + 14 + 14))).toBe(0);
    expect(Math.max(0, 21 - (6 + 8 + 8))).toBe(0);
    expect([frame["--clip-stage"], frame["--clip-band"], frame["--clip-board-side"], frame["--clip-board-bottom"], frame["--clip-board-radius"]]).toEqual([`${P.stage}px`, `${P.band}px`, `${P.side}px`, `${P.bottom}px`, "16px"]);
    expect([frame["--clip-sheet-top"], frame["--clip-sheet-side"], frame["--clip-sheet-bottom"], frame["--clip-scale"]]).toEqual([`${P.sheet.top}px`, `${P.sheet.side}px`, `${P.sheet.bottom}px`, String(P.clipScale)]);
    const T = CLIPBOARD.chrome.phoneTurned;
    const turned = decls("html.layout-short .menu-frame.splash");
    expect([turned["--clip-stage"], turned["--clip-band"], turned["--clip-board-side"], turned["--clip-board-bottom"], turned["--clip-board-radius"]]).toEqual([`${T.stage}px`, `${T.band}px`, `${T.side}px`, `${T.bottom}px`, "16px"]);
    expect([turned["--clip-sheet-top"], turned["--clip-sheet-side"], turned["--clip-sheet-bottom"], turned["--clip-scale"]]).toEqual([`${T.sheet.top}px`, `${T.sheet.side}px`, `${T.sheet.bottom}px`, String(T.clipScale)]);
    // No full-bleed rule is left on the phone board.
    expect(rulesFor("html.layout-stacked .menu-frame.splash > .clip-board")).toEqual([]);
    // The sideways phone is the same board: the stacked class is on in both modes (app.ts toggles both).
    const src = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    expect(src).toMatch(/toggle\("layout-stacked", this\.phoneGeo !== null \|\| this\.shortGeo !== null\)/);
    expect(src).toMatch(/toggle\("layout-short", this\.shortGeo !== null\)/);
  });

  it("CL34: the desktop chrome in :root is the compact set, from the shipped CLIPBOARD (the spec's numbers)", () => {
    const rootVars = decls(":root");
    // Revision 2.1 (R21-1): the slimmer compact set.
    expect([rootVars["--clip-stage"], rootVars["--clip-band"], rootVars["--clip-board-side"], rootVars["--clip-board-bottom"], rootVars["--clip-board-radius"]]).toEqual(["12px", "56px", "16px", "12px", "20px"]);
    expect([rootVars["--clip-sheet-top"], rootVars["--clip-sheet-side"], rootVars["--clip-sheet-bottom"], rootVars["--clip-scale"]]).toEqual(["16px", "24px", "12px", "0.8"]);
    expect(rootVars["--clip-board-top"]).toBeUndefined();
    // The constants themselves are the spec's, typed here.
    expect(CLIPBOARD.chrome).toEqual({
      regular: { stage: 24, band: 72, side: 20, bottom: 20, radius: 20, sheet: { top: 24, side: 28, bottom: 20 }, clipScale: 1 },
      compact: { stage: 12, band: 56, side: 16, bottom: 12, radius: 20, sheet: { top: 16, side: 24, bottom: 12 }, clipScale: 0.8 },
      phone: { stage: 8, band: 56, side: 12, bottom: 14, radius: 16, sheet: { top: 16, side: 12, bottom: 14 }, clipScale: 0.7 },
      phoneTurned: { stage: 6, band: 48, side: 8, bottom: 8, radius: 16, sheet: { top: 8, side: 14, bottom: 8 }, clipScale: 0.6 },
    });
    // CL5 (2.1): the regular chrome from 900 px tall, in CSS too; turning only under 760.
    expect(CLIPBOARD.regularFromHeight).toBe(900);
    expect(CLIPBOARD.turnBelowHeight).toBe(760);
    expect(css).toContain("@media (min-height: 900px) {\n  html:not(.layout-stacked) {");
    expect([CLIPBOARD.playGap, CLIPBOARD.noPlayGap, CLIPBOARD.wordmarkFit]).toEqual([16, 24, { max: 44, min: 28 }]);
  });

  it("CL8, CL36: the clip's jaw, lever and shadow strokes are 4 wide with round joins in the fill's own color; the lever even-odd", () => {
    for (const [sel, color] of [[".clip-jaw", "var(--clip-steel)"], [".clip-lever", "var(--clip-steel)"], [".clip-shadow", "var(--clip-shadow)"]] as const) {
      const d = decls(sel);
      expect([d["fill"], d["stroke"], d["stroke-width"], d["stroke-linejoin"]], sel).toEqual([color, color, "4", "round"]);
    }
    expect(decls(".clip-lever")["fill-rule"]).toBe("evenodd");
  });
});

// ================================================================= CL10, CL11: the paper rows and the arrow

describe("CL10: the paper rows keep the dark rows' geometry and states, only the colors and the gutter change", () => {
  it("geometry: min height 48, padding 10 and 14, 6 px apart; the paper changes only the left padding (34) and never the right, top or bottom", () => {
    expect(decls(".row")).toMatchObject({ "min-height": "48px", padding: "10px 14px" });
    expect(decls(".rows")["gap"]).toBe("6px");
    const paper = decls(".clip-sheet .row");
    expect(paper["padding-left"]).toBe(`${CLIPBOARD.rowGutter}px`);
    expect(CLIPBOARD.rowGutter).toBe(34);
    for (const k of ["padding", "padding-right", "padding-top", "padding-bottom", "min-height", "gap", "border-radius", "font-size"]) expect(paper[k], k).toBeUndefined();
  });

  it("the selected label is weight 600 on the paper too (no paper rule lowers it outside touch mode)", () => {
    expect(decls(".row.hl .label")["font-weight"]).toBe("600");
    const lowering = rules.filter((r) => r.selectors.some((s) => /\.clip-sheet/.test(s) && /\.label/.test(s)) && r.decls["font-weight"] !== undefined);
    expect(lowering.map((r) => r.selectors.join(", "))).toEqual([]);
  });

  it("a resting pointer on a row that isn't selected: the clipKey fill, nothing else; on a selected row (hover: hover) the highlighter", () => {
    const rest = rules.find((r) => r.selectors.includes(".clip-sheet .rows.travel > .row:hover:not(.hl):not(.off)"));
    expect(rest?.decls).toEqual({ background: "var(--clip-key)" });
    expect(css).toMatch(/@media \(hover: hover\) \{\s*\.clip-sheet \.row:hover \{\s*background: var\(--clip-highlight\);/);
    // Never under a plain (non-hover) pointer: the same rule outside the media query doesn't exist.
    const outside = css.replace(/@media \(hover: hover\) \{[\s\S]*?\n\}\n/g, "");
    expect(outside).not.toMatch(/\.clip-sheet \.row:hover \{/);
  });

  it("pressed: scale(0.98) over dur.fast as in Rows, and the paper's key gold with ink text for dur.fast", () => {
    expect(decls(".row:active")["transform"]).toBe("scale(0.98)");
    expect(decls(".row")["transition"]).toMatch(/transform var\(--dur-fast\)/);
    expect(decls(".clip-sheet .row:active .key")).toMatchObject({ background: "var(--gold)", color: "var(--ink)" });
    // The paper's pressed key animation keeps the base animation's duration (only the name changes).
    expect(decls(".row.pressed .key")["animation"]).toMatch(/var\(--dur-fast\)/);
    expect(decls(".clip-sheet .row.pressed .key")["animation-name"]).toBe("press-key-paper");
    expect(decls(".clip-sheet .row.pressed .key")["animation"]).toBeUndefined();
    const kf = keyframes("press-key-paper");
    expect(kf).toContain("var(--row-press-fill)");
    expect(kf).toContain("color: var(--ink)");
  });

  it("the gold is only on the paper at the pressed key and the accent bar (the sheet's rows never use gold at rest or selected)", () => {
    const users = rules.filter((r) => r.selectors.some((s) => /\.clip-sheet/.test(s)) && Object.values(r.decls).some((v) => v.includes("var(--gold)"))).flatMap((r) => r.selectors);
    expect(users.sort()).toEqual([".clip-sheet .row", ".clip-sheet .row:active .key"].sort());
  });

  it("off: no hover highlight on an off row; off and selected has no arrow (the arrow is in the highlight, which the off row's rule hides with its fill)", () => {
    expect(decls(".clip-sheet .row.off.hl")).toMatchObject({ background: "transparent", outline: "1px dashed var(--clip-note)" });
    expect(css).toMatch(/\.clip-sheet \.row\.off:hover \{[^}]*background: transparent;[^}]*outline: 1px dashed var\(--clip-note\)/);
  });
});

describe("CL11: the arrow rides in the sliding highlight", () => {
  it("it has no motion of its own: it slides with .row-hl (dur.base, ease.standard) because it is a child of it", () => {
    const hl = decls(".row-hl")["transition"] ?? "";
    expect(hl).toContain("transform var(--dur-base) var(--ease-standard)");
    expect(decls(":root")["--dur-base"]).toBeDefined();
    expect(decls(":root")["--ease-standard"]).toBeDefined();
    for (const r of rules.filter((r) => r.selectors.some((s) => s.includes("hl-arrow")))) {
      expect(r.decls["transition"], r.selectors.join(", ")).toBeUndefined();
      expect(r.decls["animation"], r.selectors.join(", ")).toBeUndefined();
    }
  });

  it("it jumps under reduced motion: every transition is off for the system setting and the in-game setting", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\*,\s*\*::before,\s*\*::after \{\s*transition: none !important;\s*animation: none !important;/);
    expect(css).toMatch(/\.reduce-motion \*,\s*\.reduce-motion \*::before,\s*\.reduce-motion \*::after \{\s*transition: none !important;\s*animation: none !important;/);
  });

  it("in the built main menu: one arrow, inside the .row-hl span, which is outside every button; no other menu screen has one", () => {
    const m = menuApp({ hasSave: true });
    m.call("render");
    const arrows = byClass(m.frame(), "hl-arrow");
    expect(arrows).toHaveLength(1);
    const hl = arrows[0]?.parentElement as FakeEl;
    expect(hl.has("row-hl")).toBe(true);
    expect(hl.getAttribute("aria-hidden")).toBe("true");
    for (let p: FakeEl | null = hl; p !== null; p = p.parentElement) expect(p.tagName, "the highlight sits outside the buttons").not.toBe("button");
    expect(arrows[0]?.getAttribute("aria-hidden")).toBe("true");
    for (const id of ["settings", "controls"]) {
      const n = menuApp({ stack: [{ id: "title" }, { id }] });
      n.call("render");
      expect(all(n.menu).filter((e) => e.has("hl-arrow") || e.has("clip-board")), id).toEqual([]);
    }
  });

  it("touch mode: the highlight and so the arrow are hidden at rest", () => {
    expect(decls(".input-touch .row-hl")["visibility"]).toBe("hidden");
    expect(decls(".input-touch .clip-sheet .row.hl")["background"]).toBe("transparent");
  });

  // CL11: "hidden at rest in touch mode, shown under a held finger." DESIGN.md Rows, touch mode, says the
  // same of the highlight. In the build, a held finger shows nothing on the main menu's rows: the only
  // hold (heldKey, .held) is on the call tiles, and the one rule that hides .row-hl in touch mode has no
  // held counterpart. This test states the criterion; see FLAG CL11 in the report.
  it("touch mode: some rule shows the highlight (or the arrow) on the row under a held finger", () => {
    const shows = rules.filter(
      (r) => r.selectors.some((s) => /input-touch/.test(s) && /(\.row-hl|\.hl-arrow)/.test(s) && /(:active|\.held|\.pressed|\.touching|\.holding)/.test(s)) && r.decls["visibility"] === "visible",
    );
    expect(shows.length).toBeGreaterThan(0);
  });
});

// ================================================================= CL12: the Continue row's note

describe("CL12: Continue's note on the paper", () => {
  it("is color.ink at rest and selected, in every row state the note can meet, and the swatch ring is the paper's", () => {
    expect(decls(".clip-sheet .row .note.bug-note")["color"]).toBe("var(--ink)");
    expect(decls(".clip-sheet .swatch")["box-shadow"]).toBe("inset 0 0 0 1px var(--clip-ring)");
    expect(decls(".clip-sheet .swatch.dark")["box-shadow"]).toBe("inset 0 0 0 1px var(--clip-ring)");
    // Touch mode lowers every plain note to clipNote but never the bug note.
    expect(decls(".input-touch .clip-sheet .row.hl .note:not(.bug-note)")["color"]).toBe("var(--clip-note)");
    // The travelling hover rule that sets a plain note to clipNote has its bug-note override.
    expect(decls(".clip-sheet .rows.travel > .row:hover:not(.hl) .note.bug-note")["color"]).toBe("var(--ink)");
    // No paper rule colors a bug note chalk, chalkSoft or clipNote.
    const bad = rules.filter((r) => r.selectors.some((s) => /\.clip-sheet/.test(s) && /\.bug-note$/.test(s)) && /var\(--(chalk|chalk-soft|clip-note)\)/.test(r.decls["color"] ?? ""));
    expect(bad.map((r) => r.selectors.join(", "))).toEqual([]);
  });

  it("the words come from the built row: Continue's note carries the bug's text, with a save and a peek", () => {
    const peek: SavePeek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 14 * 60 + 53, final: false, regulation: 4 };
    const m = menuApp({ hasSave: true });
    vi.spyOn(performance, "now").mockReturnValue(10_000);
    m.call("render");
    m.call("onWorker", { t: "savePeek", peek });
    const cont = rowButtons(m.frame()).find((b) => b.attrs.get("data-key") === "2") as FakeEl;
    expect(norm(byClass(cont, "note")[0]?.textContent)).toBe("Lanterns 7, Herons 10, 2nd 14:53");
    expect(cont.getAttribute("aria-label") ?? cont.textContent).toContain("Lanterns 7, Herons 10, 2nd 14:53");
  });
});

// ================================================================= CL21: the snap, once

describe("CL21: the clip is open while loading and snaps shut once, on the first show only", () => {
  const sequence = (m: MenuApp): { open: boolean; enter: boolean }[] => {
    const out: { open: boolean; enter: boolean }[] = [];
    const snap = (): void => {
      const f = m.frame();
      out.push({ open: clipOf(f).has("open"), enter: f.has("enter") });
    };
    let now = 80_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    m.app["loading"] = { file: "data/teams/names.json", done: 1, total: 8 };
    m.call("render");
    snap();
    m.call("render");
    snap();
    m.app["loading"] = null;
    m.call("render"); // the first show
    snap();
    m.call("render"); // a status change, a resize: the same screen
    snap();
    now += 5000; // the entrance is over
    m.app["stack"] = [{ id: "title" }, { id: "settings" }];
    m.call("render");
    m.app["stack"] = [{ id: "title" }];
    m.call("render"); // a later return to the main menu
    snap();
    m.app["loading"] = { file: "data/x.json", done: 1, total: 2 }; // the splash again (a reload of data)
    m.call("render");
    snap();
    m.app["loading"] = null;
    m.call("render");
    snap();
    return out;
  };

  it("open while loading with no entrance; shut in the frame that takes the entrance; never open again on a later render, return or loading screen", () => {
    const seq = sequence(menuApp({ hasSave: false }));
    expect(seq.map((s) => s.open)).toEqual([true, true, false, false, false, false, false]);
    // The entrance runs on the first show only; a rebuild of that screen still inside its window may keep it.
    expect(seq.slice(0, 2).map((s) => s.enter)).toEqual([false, false]);
    expect(seq[2]?.enter).toBe(true);
    expect(seq.slice(4).map((s) => s.enter), "a later return, and the loading screen after it, take no entrance").toEqual([false, false, false]);
  });

  it("the check can fail: with the clip never shut, the sequence shows open after the first show", () => {
    const m = menuApp({ hasSave: false });
    vi.spyOn(App.prototype as unknown as Record<string, () => void>, "menuMotion").mockImplementation(() => undefined);
    const seq = sequence(m);
    expect(seq.map((s) => s.open)).not.toEqual([true, true, false, false, false, false, false]);
  });

  for (const [name, o] of [
    ["the in-game setting on", { reduced: "on" as const }],
    ["the system setting, with the OS asking", { reduced: "system" as const, queryMatches: true }],
  ] as const) {
    it(`reduced motion (${name}): no entrance class, no animation clock, the clip shut in the one frame the rows show, still frame asked for`, () => {
      vi.spyOn(performance, "now").mockReturnValue(80_000);
      const m = menuApp({ ...o, loading: { file: "data/teams/names.json", done: 1, total: 8 } });
      m.call("render");
      expect(clipOf(m.frame()).has("open"), "open while loading").toBe(true);
      m.app["loading"] = null;
      m.call("render");
      const f = m.frame();
      expect(clipOf(f).classes).toEqual(["clip"]);
      expect(f.has("enter")).toBe(false);
      expect(f.style["--since"]).toBeUndefined();
      expect(byClass(f, "rows").some((r) => r.has("enter"))).toBe(false);
      expect(m.loop.runs[m.loop.runs.length - 1]?.still).toBe(true);
    });
  }

  it("with motion allowed (system setting, the OS not asking) the entrance runs and the frame carries its clock", () => {
    vi.spyOn(performance, "now").mockReturnValue(80_000);
    const m = menuApp({ reduced: "system", queryMatches: false });
    m.call("render");
    expect(m.frame().has("enter")).toBe(true);
    expect(m.frame().style["--since"]).toBeDefined();
  });

  it("CSS: the snap is one fast stop (no overshoot, no repeat, no transition) and runs only inside .menu-frame.enter", () => {
    const slam = /cubic-bezier\(([^)]+)\)/.exec(decls(":root")["--ease-slam"] ?? "")?.[1]?.split(",").map(Number) ?? [];
    expect(slam).toHaveLength(4);
    // A curve that overshoots has a control point's y outside 0 to 1.
    expect((slam[1] as number) >= 0 && (slam[1] as number) <= 1 && (slam[3] as number) >= 0 && (slam[3] as number) <= 1).toBe(true);
    const anim = rules.filter((r) => /clip-snap/.test(`${r.decls["animation"] ?? ""} ${r.decls["animation-name"] ?? ""}`));
    expect(anim.length).toBeGreaterThanOrEqual(2);
    for (const r of anim) for (const s of r.selectors) expect(s, "the snap only under .enter").toMatch(/^\.menu-frame\.enter /);
    const jaw = decls(".menu-frame.enter .clip .clip-jaw-part")["animation"] ?? "";
    expect(jaw).toMatch(/^clip-snap var\(--menu-enter-clip\) var\(--ease-slam\) /);
    expect(jaw).not.toMatch(/infinite|alternate|\bboth\b|\d+ (?!var)/);
    for (const name of ["clip-snap", "clip-snap-shadow"]) {
      const body = keyframes(name);
      expect([...body.matchAll(/(\d+%|from|to)\s*\{/g)].map((m) => m[1]), name).toEqual(["from"]);
    }
    for (const sel of [".clip", ".clip-jaw-part", ".clip-jaw", ".clip-shadow", ".clip-plate", ".clip-roll"]) for (const r of rulesFor(sel)) expect(r.decls["transition"], sel).toBeUndefined();
  });

  it("the mirrored timings are the spec's numbers", () => {
    expect([MENU_ENTER.clipAt, MENU_ENTER.clipMs, MENU_ENTER.clipOpenScale, MENU_ENTER.clipOpenDrop]).toEqual([280, 140, 0.6, 7]);
    const v = decls(":root");
    expect([v["--menu-enter-clip-at"], v["--menu-enter-clip"]]).toEqual(["280ms", "140ms"]);
  });
});

// ================================================================= CL19, CL20: the diagram's hide rules and the phone fit

// Revision 2 retires the 150% line (CL39): the play shows wherever the measured room holds it, at any
// text size; the Canvas 2D half of CL5, CL19 and CL20 holds.
describe("CL39 (amends CL5, CL19, CL20): the play shows wherever it fits, at any text size; hidden without Canvas 2D, on every window", () => {
  const sizes: [number, number][] = [[1440, 900], [1280, 720], [1024, 600], [800, 536], [1920, 1080]];

  /** What "hidden" means for the diagram on the built sheet. */
  function expectHidden(m: MenuApp, at: string): void {
    m.call("render");
    const f = m.frame();
    expect(f.has("no-art"), at).toBe(true);
    expect(byClass(f, "menu-art-col"), at).toHaveLength(0);
    expect(byClass(f, "diagram-key"), at).toHaveLength(0);
    expect(m.loop.runs, at).toEqual([]);
  }

  for (const t of [150, 200] as const) {
    it(`at ${t}% text the play shows where the measured room holds it (no 150% rule), and is hidden where it doesn't`, () => {
      // 1920x1080: an 864 px inner sheet. A brand of 140 and rows of 500, with 2.1's 16 px gaps, leave
      // 192 px, 167 less the key's held line (8 + 17): 31 yards at 5.25.
      brandText = 140;
      rowsH = 500;
      const m = menuApp({ w: 1920, h: 1080, textSize: t });
      m.call("render");
      expect(m.frame().has("no-art")).toBe(false);
      expect(byClass(m.frame(), "menu-art-col")).toHaveLength(1);
      expect(m.app["menuDiagram"]).toMatchObject({ yards: 31 });
      expect(m.loop.runs.length).toBeGreaterThan(0);
      // Rows of 700 leave under 24 yards: hidden, at the same text size.
      rowsH = 700;
      expectHidden(menuApp({ w: 1920, h: 1080, textSize: t }), `${t}% rows 700`);
    });
  }

  it("without Canvas 2D: no play, no key, nothing painted, at every size, with a save", () => {
    for (const [w, h] of sizes) {
      expectHidden(menuApp({ w, h, canvas2d: false, hasSave: true }), `${w}x${h}`);
    }
  });

  it("a change that takes the room away and gives it back brings the play back (no stale no-art)", () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    (m.app["settings"] as unknown as Any)["textSize"] = 200;
    rowsH = 700;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
    (m.app["settings"] as unknown as Any)["textSize"] = 100;
    rowsH = 381;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    expect(byClass(m.frame(), "menu-art-col")).toHaveLength(1);
  });

  it("the check can fail: the same assertions reject a 150% menu with room (which shows the play) and a 100% one with a save (which shows the key)", () => {
    brandText = 140;
    rowsH = 500;
    expect(() => expectHidden(menuApp({ w: 1920, h: 1080, textSize: 150 }), "150%")).toThrow();
    brandText = 105;
    rowsH = 381;
    expect(() => expectHidden(menuApp({ w: 1440, h: 900, hasSave: true }), "100%")).toThrow();
  });
});

describe("CL38: one measured ladder on every form (fitClipboard); CL33's columns when turned", () => {
  /** A desktop, upright or sideways App, as phone-menus.test.ts builds one. */
  function appAt(w: number, h: number, textSize: 100 | 125 | 150 | 200 = 100): { call<T>(n: string, ...a: unknown[]): T; app: Any } {
    freshDom(w, h);
    const html = new FakeEl("html");
    (document as unknown as Any)["documentElement"] = html;
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { textSize } });
    Object.assign(hh.app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 }, inputMode: "keys", pressed: null });
    (hh.app["root"] as Any)["small"] = (() => {
      const s = new FakeEl("div");
      s.append(new FakeEl("p"));
      return s;
    })();
    hh.call("onResize");
    Object.assign(hh.app, { stack: [{ id: "title" }], loading: null, fatal: null });
    return { call: hh.call, app: hh.app as unknown as Any };
  }
  // Revision 2.1's order: the rows at 44 px, the tagline hidden, then the footer (desktop) or the fitted wordmark (upright phone).
  const STEPS = ["turned", "fit-rows44", "fit-tagline", "fit-footer", "fit-wordmark", "no-art"] as const;
  const state = (f: FakeEl): string => STEPS.filter((c) => f.has(c)).join(" ") || "-";
  /**
   * A frame the ladder measures: the board's height is its --board-h plus `over(frame)` (the content
   * that doesn't fit), the art column `room(frame)`. Every board measure records the classes on, so
   * the order the steps were tried in can be read back.
   */
  function frameFor(over: (f: FakeEl) => number, room: (f: FakeEl) => { w: number; h: number }): { frame: FakeEl; col: FakeEl; tried: string[] } {
    const frame = new FakeEl("div");
    frame.setAttribute("class", "menu-frame splash");
    const board = new FakeEl("div");
    board.setAttribute("class", "clip-board");
    const sheet = new FakeEl("div");
    sheet.setAttribute("class", "clip-sheet");
    const col = new FakeEl("div");
    col.setAttribute("class", "menu-art-col");
    frame.append(board);
    board.append(sheet);
    sheet.append(col);
    const tried: string[] = [];
    Object.defineProperty(board, "getBoundingClientRect", {
      value: () => {
        tried.push(state(frame));
        const h = Number.parseFloat(frame.style["--board-h"] ?? "0") + over(frame);
        return { left: 0, top: 0, width: Number.parseFloat(frame.style["--board-w"] ?? "0"), height: h, right: 0, bottom: h };
      },
    });
    Object.defineProperty(col, "getBoundingClientRect", {
      value: () => {
        const r = room(frame);
        return { left: 0, top: 0, width: r.w, height: r.h, right: r.w, bottom: r.h };
      },
    });
    return { frame, col, tried };
  }
  const fits = (): number => 0;
  const tiny = (): { w: number; h: number } => ({ w: 400, h: 50 });

  it("(a) everything fits: the play with no step, upright, measured once", () => {
    const p = appAt(1440, 900);
    const { frame, tried } = frameFor(fits, () => ({ w: 517, h: 300 }));
    p.call("fitClipboard", frame);
    expect(state(frame)).toBe("-");
    expect(tried).toEqual(["-"]);
    expect(p.app["menuDiagram"]).toMatchObject({ yards: 40 });
    expect([frame.style["--board-w"], frame.style["--board-h"]]).toEqual(["613px", "852px"]);
  });

  it("(b) the steps in order (rows 44, tagline, footer), each measured, and the first count that shows the play is kept", () => {
    const p = appAt(1440, 900);
    // The play fits only with the rows at 44 px: 120 px is 22 yards, 161 px is 30.
    const one = frameFor(fits, (f) => ({ w: 517, h: 120 + (f.has("fit-rows44") ? 41 : 0) }));
    p.call("fitClipboard", one.frame);
    expect(one.tried).toEqual(["-", "fit-rows44"]);
    expect(state(one.frame)).toBe("fit-rows44");
    expect(p.app["menuDiagram"]).toMatchObject({ yards: 30 });
    // Only with the tagline hidden too: 100, 110, then 130 px (24 yards).
    const two = frameFor(fits, (f) => ({ w: 517, h: 100 + (f.has("fit-rows44") ? 10 : 0) + (f.has("fit-tagline") ? 20 : 0) }));
    p.call("fitClipboard", two.frame);
    expect(two.tried).toEqual(["-", "fit-rows44", "fit-rows44 fit-tagline"]);
    expect(state(two.frame)).toBe("fit-rows44 fit-tagline");
    expect(p.app["menuDiagram"]).toMatchObject({ yards: 24 });
    // Only with the footer keys' line removed too (desktop's step 3): 100, 105, 110, then 130 px.
    const three = frameFor(fits, (f) => ({ w: 517, h: 100 + (f.has("fit-rows44") ? 5 : 0) + (f.has("fit-tagline") ? 5 : 0) + (f.has("fit-footer") ? 20 : 0) }));
    p.call("fitClipboard", three.frame);
    expect(three.tried).toEqual(["-", "fit-rows44", "fit-rows44 fit-tagline", "fit-rows44 fit-tagline fit-footer"]);
    expect(state(three.frame)).toBe("fit-rows44 fit-tagline fit-footer");
    expect(p.app["menuDiagram"]).toMatchObject({ yards: 24 });
    // A count at which the board overflows is passed over, even where the room would hold the play.
    const over = frameFor((f) => (f.has("fit-tagline") ? 0 : 12), () => ({ w: 517, h: 300 }));
    p.call("fitClipboard", over.frame);
    expect(state(over.frame)).toBe("fit-rows44 fit-tagline");
    expect(p.app["menuDiagram"]).not.toBeNull();
    // An upright phone's step 3 is the fitted wordmark; a sideways phone stops at two.
    const up = appAt(390, 664);
    const w = frameFor(fits, (f) => ({ w: 326, h: 100 + (f.has("fit-wordmark") ? 30 : 0) }));
    up.call("fitClipboard", w.frame);
    expect(w.tried).toEqual(["-", "fit-rows44", "fit-rows44 fit-tagline", "fit-rows44 fit-tagline fit-wordmark"]);
    const side = appAt(844, 390);
    const n = frameFor(() => 80, tiny);
    side.call("fitClipboard", n.frame);
    expect(n.tried.every((x) => !x.includes("fit-footer") && !x.includes("fit-wordmark"))).toBe(true);
    expect(n.tried.slice(0, 3)).toEqual(["turned", "turned fit-rows44", "turned fit-rows44 fit-tagline"]);
  });

  it("(c) no count shows the play: hidden, with the fewest steps that stop the overflow (none when none is needed)", () => {
    const p = appAt(1440, 900);
    const none = frameFor(fits, tiny);
    p.call("fitClipboard", none.frame);
    expect(state(none.frame)).toBe("no-art");
    expect(p.app["menuDiagram"]).toBeNull();
    expect(none.col.parentElement, "the art column leaves the sheet").toBeNull();
    // Overflowing until the rows are at 44 px (the play's column out of the flow): step 1 only.
    const one = frameFor((f) => (f.has("fit-rows44") ? 0 : 10), tiny);
    p.call("fitClipboard", one.frame);
    expect(state(one.frame)).toBe("fit-rows44 no-art");
    expect(one.tried.slice(-2), "after the play's four counts, the play hidden with none, then one step").toEqual(["no-art", "fit-rows44 no-art"]);
  });

  it("(c) a desktop window under 760 px keeps the upright board when it shows the play, turns when only the turned board shows it, and without the play anywhere takes upright, then turned, with the fewest steps", () => {
    const p = appAt(1024, 600);
    // Upright shows the play: it stays upright (the turned board is never tried).
    const keep = frameFor(fits, () => ({ w: 456, h: 200 }));
    p.call("fitClipboard", keep.frame);
    expect(state(keep.frame)).toBe("-");
    expect(keep.tried.some((x) => x.includes("turned"))).toBe(false);
    // Upright holds the sheet but never the play; turned shows it: turned, with the play (R21-6).
    const t = frameFor(fits, (f) => ({ w: f.has("turned") ? 428 : 0, h: 310 }));
    p.call("fitClipboard", t.frame);
    expect(state(t.frame)).toBe("turned");
    expect(t.tried.slice(0, 4).every((x) => !x.includes("turned"))).toBe(true);
    expect(t.tried[4]).toBe("turned");
    expect([t.frame.style["--board-w"], t.frame.style["--board-h"]]).toEqual(["1000px", "576px"]);
    expect(p.app["menuDiagram"]).toMatchObject({ width: 428, height: 310 });
    // The play nowhere, upright fits without it: upright, no step.
    const u = frameFor(fits, tiny);
    p.call("fitClipboard", u.frame);
    expect(state(u.frame)).toBe("no-art");
    expect(u.tried.slice(-1)).toEqual(["no-art"]);
    // The play nowhere, upright overflows even with every step: turned without it.
    const tn = frameFor((f) => (f.has("turned") ? 0 : 50), tiny);
    p.call("fitClipboard", tn.frame);
    expect(state(tn.frame)).toBe("turned no-art");
    // Neither fits: back upright, every step, no play, and the board taller than --board-h (the menu scrolls).
    const n = frameFor(() => 50, tiny);
    p.call("fitClipboard", n.frame);
    expect(state(n.frame)).toBe("fit-rows44 fit-tagline fit-footer no-art");
    expect(n.frame.style["--board-h"]).toBe("576px");
    expect(n.tried.some((x) => x.includes("turned"))).toBe(true);
  });

  it("(d), (e) a window 760 px tall or more never turns; upright phones never turn and sideways phones always do; nothing fitting leaves every step, no play, the board taller", () => {
    for (const [w, h, form, all] of [
      [1440, 900, "upright", "fit-rows44 fit-tagline fit-footer no-art"],
      [1440, 760, "upright", "fit-rows44 fit-tagline fit-footer no-art"],
      [390, 844, "upright", "fit-rows44 fit-tagline fit-wordmark no-art"],
      [844, 390, "turned", "turned fit-rows44 fit-tagline no-art"],
    ] as const) {
      const p = appAt(w, h);
      const n = frameFor(() => 80, tiny);
      p.call("fitClipboard", n.frame);
      expect(n.tried.some((x) => x.includes("turned")), `${w}x${h}`).toBe(form === "turned");
      expect(n.tried.every((x) => x.includes("turned")), `${w}x${h}`).toBe(form === "turned");
      expect(state(n.frame), `${w}x${h}`).toBe(all);
    }
    // 759 px tall may turn.
    const t = appAt(1440, 759);
    const n = frameFor(() => 80, tiny);
    t.call("fitClipboard", n.frame);
    expect(n.tried.some((x) => x.includes("turned"))).toBe(true);
    // A sideways phone with room: turned, the play, no step.
    const s = appAt(844, 390);
    const ok = frameFor(fits, () => ({ w: 294, h: 200 }));
    s.call("fitClipboard", ok.frame);
    expect(state(ok.frame)).toBe("turned");
    expect(s.app["menuDiagram"]).not.toBeNull();
  });

  it("(f) no fit class is left on that the outcome didn't need: a frame fitted with steps drops them when the room is there", () => {
    const p = appAt(390, 664);
    let base = 100;
    const { frame } = frameFor(fits, (f) => ({ w: 326, h: base + (f.has("fit-rows44") ? 40 : 0) + (f.has("fit-tagline") ? 30 : 0) }));
    p.call("fitClipboard", frame);
    expect(state(frame)).toBe("fit-rows44");
    base = 200;
    p.call("fitClipboard", frame);
    expect(state(frame)).toBe("-");
  });

  it("(g) the ladder's result is the same whatever inputMode, hasSave, peek and checking are (it reads none of them)", () => {
    const peek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 893, final: false, regulation: 4 };
    for (const [w, h] of [[1280, 720], [1024, 600], [390, 664], [844, 390]] as const) {
      const outs: string[] = [];
      for (const st of [
        { inputMode: "keys", hasSave: false, peek: undefined, checking: false },
        { inputMode: "touch", hasSave: false, peek: undefined, checking: false },
        { inputMode: "keys", hasSave: true, peek: undefined, checking: true },
        { inputMode: "touch", hasSave: true, peek, checking: false },
      ]) {
        const p = appAt(w, h);
        Object.assign(p.app, st);
        const f = frameFor((x) => (x.has("fit-tagline") ? 0 : 20), (x) => ({ w: 326, h: 120 + (x.has("fit-rows44") ? 20 : 0) }));
        p.call("fitClipboard", f.frame);
        outs.push(JSON.stringify([state(f.frame), f.frame.has("band-one"), f.frame.style["--board-w"], f.frame.style["--board-h"], f.frame.style["--wordmark-size"] ?? "", p.app["menuDiagram"], f.col.style["--diagram-y"] ?? ""]));
      }
      expect(new Set(outs).size, `${w}x${h}: ${outs[0]}`).toBe(1);
    }
  });

  it("CL33 through the ladder: the turned sheet has two columns when its inner width holds the rows, the gap and 200 px of brand (sheetColumns), else one", () => {
    // 1024x600 turned: inner 880 wide (2.1's compact chrome). Two at 100% and 150% (400 or 600 + 40 + 200 <= 880), one at 200% (1040).
    for (const [t, two] of [[100, true], [150, true], [200, false]] as const) {
      const p = appAt(1024, 600, t);
      const f = frameFor((x) => (x.has("turned") ? 0 : 50), () => ({ w: 0, h: 0 }));
      p.call("fitClipboard", f.frame);
      expect(f.frame.has("turned"), `${t}%`).toBe(true);
      expect(f.frame.has("band-one"), `${t}%`).toBe(!two);
    }
    // Upright is always one column.
    const u = appAt(1440, 900);
    const f = frameFor(fits, tiny);
    u.call("fitClipboard", f.frame);
    expect(f.frame.has("band-one")).toBe(true);
  });

  it("CL39: upright the play is centered across its column on a whole pixel (--diagram-x); the play and its key's line centered in its height (--diagram-y), both forms; turned the CSS puts it and its key back at the left", () => {
    const p = appAt(1440, 900);
    const { frame, col } = frameFor(fits, () => ({ w: 517, h: 183 }));
    // The key's held line, 17 px, 8 px under the play.
    const key = new FakeEl("p");
    key.setAttribute("class", "diagram-key");
    key.rect = { left: 0, top: 0, width: 165, height: 17, right: 165, bottom: 17 };
    col.append(key);
    p.call("fitClipboard", frame);
    const fit = p.app["menuDiagram"] as { width: number; height: number };
    expect(fit).toMatchObject({ yards: Math.floor((183 - 25) / 5.25) });
    expect(col.style["--diagram-x"]).toBe(`${Math.floor((517 - fit.width) / 2)}px`);
    expect(col.style["--diagram-y"]).toBe(`${Math.floor((183 - (fit.height + 8 + 17)) / 2)}px`);
    // Turned: the same vertical centering.
    const t = appAt(1024, 600);
    const tf = frameFor((x) => (x.has("turned") ? 0 : 50), () => ({ w: 440, h: 420 }));
    t.call("fitClipboard", tf.frame);
    const tfit = t.app["menuDiagram"] as { height: number };
    expect(tf.frame.has("turned")).toBe(true);
    expect(tf.col.style["--diagram-y"]).toBe(`${Math.floor((420 - tfit.height) / 2)}px`);
    expect(decls(".menu-art-col > .menu-art")).toMatchObject({ left: "var(--diagram-x, 0px)", top: "var(--diagram-y, 0px)" });
    expect(decls(".menu-art-col > .diagram-key")).toMatchObject({ left: "var(--key-x, 0px)", top: "calc(var(--diagram-y, 0px) + var(--diagram-h, 0px) + 8px)" });
    expect(decls(".menu-brand > .menu-art-col")["margin-top"]).toBe("16px");
    expect(decls(".menu-frame.splash.turned .menu-art-col > .menu-art")["left"]).toBe("0");
    expect(decls(".menu-frame.splash.turned .menu-art-col > .diagram-key")["left"]).toBe("0");
  });

  it("the steps in CSS, on every form: the tagline visually hidden, the rows 44 px and 4 px apart, Continue's slot down by the same 4 px in both note layouts", () => {
    const lead = (v: string): number => Number(/calc\((\d+)px \+/.exec(v)?.[1]);
    // Notes beside the labels (desktop): the base slot is 20 + 42t, the step's 16 + 42t.
    const deskBase = decls(".row.bug-slot")["min-height"] ?? "";
    const deskStep = decls(".menu-frame.splash.fit-rows44 .menu-rows-col > .rows > .row.bug-slot")["min-height"] ?? "";
    expect(lead(deskBase) - lead(deskStep)).toBe(4);
    expect(deskStep.replace(/^calc\(\d+px/, "")).toBe(deskBase.replace(/^calc\(\d+px/, ""));
    // Notes under the labels (phones): the built phone rule.
    const base = decls("html.layout-stacked .rows.notes-under > .row.bug-slot")["min-height"] ?? "";
    const step = decls("html.layout-stacked .menu-frame.splash.fit-rows44 .menu-rows-col > .rows.notes-under > .row.bug-slot")["min-height"] ?? "";
    expect(lead(base) - lead(step)).toBe(4);
    expect(step.replace(/^calc\(\d+px/, "")).toBe(base.replace(/^calc\(\d+px/, ""));
    expect(px(decls(".menu-frame.splash.fit-rows44 .menu-rows-col > .rows > .row")["min-height"])).toBeGreaterThanOrEqual(44);
    expect(decls(".menu-frame.splash.fit-rows44 .menu-rows-col > .rows")["gap"]).toBe("4px");
    expect(decls(".menu-frame.splash.fit-tagline .tagline")).toMatchObject({ position: "absolute", width: "1px", height: "1px", overflow: "hidden", "clip-path": "inset(50%)" });
    // 2.1: step 3 on desktop removes the footer keys' line; the upright phone's step 3 has no CSS of its own.
    expect(decls(".menu-frame.splash.fit-footer .menu-rows-col > .panel-foot")).toEqual({ display: "none" });
    expect(css).not.toMatch(/\.fit-wordmark\b/);
  });

  it("CL39 (2.1, R21-7): without the play, desktop upright puts the rows 24 px under the brand; the upright phone and the turned left column center the brand", () => {
    expect(decls("html:not(.layout-stacked) .menu-frame.splash:not(.turned).no-art .clip-sheet > .menu-band > .menu-brand")).toEqual({ flex: "0 0 auto" });
    expect(decls("html:not(.layout-stacked) .menu-frame.splash:not(.turned).no-art .clip-sheet > .menu-band > .menu-rows-col")).toEqual({ "margin-top": `${CLIPBOARD.noPlayGap}px`, "padding-top": "0" });
    expect(decls("html.layout-stacked .menu-frame.splash.no-art .clip-sheet > .menu-band > .menu-brand")).toEqual({ "justify-content": "center" });
    expect(decls(".menu-frame.splash.turned:not(.band-one).no-art .clip-sheet > .menu-band > .menu-brand")).toEqual({ "justify-content": "center" });
  });

  it("CL33 CSS: turned, two columns minmax(0, 1fr) and the rows column (400 px times the text scale, 40 px apart; phones --menu-side, 16 px apart), the rows at the bottom of their column", () => {
    expect(decls(".menu-frame.splash.turned:not(.band-one) .clip-sheet > .menu-band")).toMatchObject({ display: "grid", "grid-template-columns": "minmax(0, 1fr) minmax(0, calc(var(--menu-rows) * var(--text-scale)))", "column-gap": "var(--menu-gap)", "align-items": "stretch" });
    expect(decls(".menu-frame.splash.turned:not(.band-one) .clip-sheet > .menu-band > .menu-rows-col")).toMatchObject({ "justify-content": "flex-end", "padding-top": "0", "margin-top": "0" });
    expect(decls("html.layout-short .menu-frame.splash.turned:not(.band-one) .clip-sheet > .menu-band")).toMatchObject({ "grid-template-columns": "minmax(0, 1fr) var(--menu-side, 320px)", "column-gap": "16px" });
    // Upright, and turned in one column: the sheet's own column, the rows at the bottom with 16 px above them (2.1).
    expect(decls(".menu-frame.splash .clip-sheet > .menu-band")["display"]).toBe("contents");
    expect(decls(".menu-frame.splash .clip-sheet > .menu-band > .menu-rows-col")).toMatchObject({ "margin-top": "auto", "padding-top": `${CLIPBOARD.playGap}px` });
  });

  for (const [mode, w, h] of [["upright", 390, 844], ["sideways", 844, 390], ["desktop", 1440, 900]] as const) {
    it(`${mode}: the play's column is built at every text size with Canvas 2D, and not without it`, () => {
      const p = appAt(w, h);
      Object.assign(p.app, { menuArt: new FakeEl("canvas"), canvas2d: true, loading: null, stack: [{ id: "title" }], storage: true, saveFailed: false, hasSave: true, checking: false });
      const has = (): boolean => p.call<FakeEl[]>("splashBrand").some((e) => e.has("menu-art-col"));
      for (const t of [100, 125, 150, 200]) {
        (p.app["settings"] as unknown as Any)["textSize"] = t;
        expect(has(), `${t}%`).toBe(true);
      }
      p.app["canvas2d"] = false;
      expect(has()).toBe(false);
    });
  }
});

// ================================================================= CL15, CL18: markers with a save, ink without

describe("CL15, CL18: through the app, the play wears ink with no save and the two teams' markers with one", () => {
  const PEEK: SavePeek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 14 * 60 + 53, final: false, regulation: 4 };

  // Revision 2.1 (CL49): the key's line is held whenever the play shows, empty and aria-hidden without a save.
  it("no save: the loop gets no teams (clipInk(null): color.ink for both sides), and the key's line is there, empty and aria-hidden", () => {
    const m = menuApp({ hasSave: false });
    m.call("render");
    const r = m.loop.runs[m.loop.runs.length - 1];
    expect(r?.teams).toBeNull();
    const k = byClass(m.frame(), "diagram-key");
    expect(k).toHaveLength(1);
    expect(k[0]?.parentElement?.has("menu-art-col")).toBe(true);
    expect(k[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(k[0]?.children).toHaveLength(0);
    expect(clipInk(null)).toEqual({ O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } });
  });

  it("a save: the key's line is there from the first build, empty and aria-hidden, before the peek answers; the loop is neutral", () => {
    vi.spyOn(performance, "now").mockReturnValue(50_000);
    const m = menuApp({ hasSave: true });
    m.call("render");
    const k = byClass(m.frame(), "diagram-key");
    expect(k).toHaveLength(1);
    expect(k[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(k[0]?.children).toHaveLength(0);
    expect(m.loop.runs[m.loop.runs.length - 1]?.teams).toBeNull();
  });

  it("a save and its peek: the loop's teams are the markers of the matchup's slots with no ring (never the swatch fill), and the key names them offense first at each loop", () => {
    vi.spyOn(performance, "now").mockReturnValue(50_000);
    const m = menuApp({ hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    const r = m.loop.runs[m.loop.runs.length - 1];
    const slots = matchupSlots(0, 2);
    const teams = r?.teams as { O: { fill: string; ring: null }; X: { fill: string; ring: null } };
    expect(teams.O).toEqual({ fill: TEAM_MARKER[slots.away], ring: null });
    expect(teams.X).toEqual({ fill: TEAM_MARKER[slots.home], ring: null });
    expect(r?.human).toBe("home");
    // The loop reports who has the ball at each start; the key follows it (the human's team first, loop 0).
    const names = (): string[] => byClass(m.frame(), "key-team").map((e) => norm(e.textContent));
    r?.onLoop?.("home", r.teams);
    expect(names()).toEqual(["Herons", "Lanterns"]);
    r?.onLoop?.("away", r.teams);
    expect(names()).toEqual(["Lanterns", "Herons"]);
    // The glyph colors are the markers: the offense's disc in its team's marker, the defense's X in the other's.
    const glyphs = byClass(m.frame(), "side-glyph").map((e) => String((e as unknown as Any)["innerHTML"]));
    expect(glyphs[0]).toContain("<circle");
    expect(glyphs[0]).toContain(teams.O.fill);
    expect(glyphs[1]).not.toContain("<circle");
    expect(glyphs[1]).toContain(teams.X.fill);
    for (const g of glyphs) expect(g).not.toMatch(/stroke="(?!none)[^"]*"[^>]*<circle|<circle[^>]*stroke=/);
  });

  it("a neutral loop after the key was filled empties the key; the key never shows teams with no save", () => {
    vi.spyOn(performance, "now").mockReturnValue(50_000);
    const m = menuApp({ hasSave: true });
    m.call("askPeek", { save: 1 });
    m.call("render");
    m.call("onWorker", { t: "savePeek", peek: PEEK });
    const r = m.loop.runs[m.loop.runs.length - 1];
    r?.onLoop?.("home", r.teams);
    expect(byClass(m.frame(), "key-team")).toHaveLength(2);
    r?.onLoop?.("away", clipInk(null));
    expect(byClass(m.frame(), "key-team")).toHaveLength(0);
  });
});

// ================================================================= CL26: the five rows, unchanged

describe("CL26: the five rows' keyboard, focus and pointer behavior is unchanged by the clipboard", () => {
  const labels = ["Quick play", "Continue", "Franchise", "Settings", "Controls"];

  it("five rows in the sheet, keys 1 to 5, in that order, labelled as before", () => {
    for (const hasSave of [false, true]) {
      const m = menuApp({ hasSave });
      m.call("render");
      const rows = rowButtons(m.frame());
      expect(rows.map((b) => b.attrs.get("data-key"))).toEqual(["1", "2", "3", "4", "5"]);
      expect(rows.map((b) => norm(byClass(b, "label")[0]?.textContent))).toEqual(labels);
      expect(rows.map((b) => b.attrs.get("data-i"))).toEqual(["0", "1", "2", "3", "4"]);
      // They are in the sheet, which is in the board: one group, five children and the highlight.
      for (const b of rows) expect(b.closest(".clip-sheet")).not.toBeNull();
      expect(byClass(m.frame(), "rows")).toHaveLength(1);
    }
  });

  it("the only things Tab can reach in the main menu are the five rows, in order: the clip, the arrow, the play, the key and the footer take no focus", () => {
    const m = menuApp({ hasSave: true });
    m.call("render");
    const focusable = all(m.frame()).filter((e) => ["button", "a", "input", "select", "textarea"].includes(e.tagName) || e.attrs.has("tabindex"));
    expect(focusable.map((e) => e.attrs.get("data-key"))).toEqual(["1", "2", "3", "4", "5"]);
    expect(focusable.every((e) => e.tagName === "button" && e.has("row"))).toBe(true);
    for (const e of all(m.frame())) if (!focusable.includes(e) && e.attrs.has("tabindex")) throw new Error("a stray tabindex");
    // The decoration is aria-hidden and not focusable.
    const clip = clipOf(m.frame());
    expect([clip.getAttribute("aria-hidden"), clip.getAttribute("focusable")]).toEqual(["true", "false"]);
    expect(byClass(m.frame(), "menu-art").every((c) => c.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(byClass(m.frame(), "hl-arrow")[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(byClass(m.frame(), "diagram-key").every((k) => k.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("number keys 1 to 5 pick their rows, Enter picks the highlighted row, and the arrows move the highlight one row at a time", () => {
    const m = menuApp({ hasSave: true, highlight: 1 });
    m.call("render");
    for (const k of ["1", "2", "3", "4", "5"]) m.call("onKey", key(k));
    expect(m.picked).toEqual(["1", "2", "3", "4", "5"]);
    m.picked.length = 0;
    m.call("onKey", key("Enter"));
    expect(m.picked).toEqual(["2"]);
    expect(m.app["highlight"]).toBe(1);
    m.call("onKey", key("ArrowDown"));
    expect(m.app["highlight"]).toBe(2);
    m.call("onKey", key("ArrowDown"));
    expect(m.app["highlight"]).toBe(3);
    m.call("onKey", key("ArrowUp"));
    expect(m.app["highlight"]).toBe(2);
    m.picked.length = 0;
    m.call("onKey", key("Enter"));
    expect(m.picked).toEqual(["3"]);
  });

  it("the highlighted row is the one with .hl, and it is the one the menu focuses", () => {
    for (const [hasSave, want] of [[false, 0], [true, 1]] as const) {
      const m = menuApp({ hasSave, highlight: want });
      m.call("render");
      const rows = rowButtons(m.frame());
      expect(rows.filter((b) => b.has("hl")).map((b) => b.attrs.get("data-i"))).toEqual([String(want)]);
      expect(rows.filter((b) => b.focused).map((b) => b.attrs.get("data-i")), "focus goes to the highlighted row").toEqual([String(want)]);
    }
  });

  it("a pointer press and release on the same row picks it, even though the row now sits in the clipboard's sheet; a press on the sheet's paper, the clip or the diagram picks nothing", () => {
    const m = menuApp({ hasSave: true });
    m.call("render");
    const rows = rowButtons(m.frame());
    const at = (el: FakeEl | null): void => {
      (document as unknown as Any)["elementFromPoint"] = () => el;
    };
    const ev = { clientX: 0, clientY: 0, button: 0, pointerType: "mouse", ctrlKey: false, metaKey: false, altKey: false, target: null };
    // The menu's container must see the row inside the board: the real handler asks for contains().
    expect(m.menu.contains(rows[3])).toBe(true);
    at(rows[3] as FakeEl);
    m.call("onRowPointerDown", ev);
    m.call("onRowPointerUp", ev);
    expect(m.picked).toEqual(["4"]);
    m.picked.length = 0;
    for (const other of [byClass(m.frame(), "clip-sheet")[0], clipOf(m.frame()), byClass(m.frame(), "menu-art-col")[0]] as FakeEl[]) {
      at(other);
      m.call("onRowPointerDown", ev);
      m.call("onRowPointerUp", ev);
    }
    expect(m.picked).toEqual([]);
    // Pressed on one row, released on another: nothing (click.ts's rule, unchanged).
    at(rows[0] as FakeEl);
    m.call("onRowPointerDown", ev);
    at(rows[4] as FakeEl);
    m.call("onRowPointerUp", ev);
    expect(m.picked).toEqual([]);
  });

  it("touch mode (index.html's class on <html>) leaves the five rows and their keys alone: the key hints are hidden by CSS, not removed", () => {
    const m = menuApp({ hasSave: true, touch: true });
    m.call("render");
    for (const b of rowButtons(m.frame())) expect(byClass(b, "key")).toHaveLength(1);
    expect(decls(".input-touch .row .key")["visibility"]).toBe("hidden");
    expect(decls(".input-touch .row.off.hl")["outline"]).toBe("none");
    expect(decls(".input-touch .clip-sheet .row.off.hl")["outline"]).toBe("none");
  });
});

// ================================================================= CL23, CL27: no new font, dependency, and the assets rows

describe("CL23, CL27 (CL45): no new font or dependency; the asset log has the new rows", () => {
  it("CL23: the only faces are Inter and Barlow Condensed; no marker or handwriting family is named anywhere in the app's source", () => {
    const families = [...css.matchAll(/@font-face \{[^}]*font-family: "([^"]+)"/g)].map((m) => m[1]);
    expect([...new Set(families)].sort()).toEqual(["Barlow Condensed", "Inter"]);
    for (const bad of ["Caveat", "Permanent Marker", "Patrick Hand", "Kalam", "Shadows Into Light", "Rock Salt", "Reenie Beanie", "Gloria Hallelujah", "cursive", "Comic"]) {
      expect(css, bad).not.toContain(bad);
      expect(html, bad).not.toContain(bad);
    }
  });

  it("CL23: packages/app/package.json names the same runtime dependencies (the two workspace packages) and the one dev dependency, vite", () => {
    const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@clipboard-football/shared", "@clipboard-football/sim"]);
    expect(Object.keys(pkg.devDependencies)).toEqual(["vite"]);
  });

  it("CL23: no gradient function and no canvas gradient call anywhere in the app's source or index.html", () => {
    const files = ["src/styles.css", "index.html", "src/ui/clipboard.ts", "src/ui/splash.ts", "src/ui/app.ts", "src/ui/field.ts"];
    for (const f of files) expect(readFileSync(join(appDir, f), "utf8"), f).not.toMatch(/(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(|createLinearGradient|createRadialGradient|createConicGradient/);
  });

  it("CL27: docs/ASSETS.md has a row for each of menu.board, menu.sheet, menu.clip, menu.cursor and menu.diagramKey, and menu.splashArt says it is the diagram on the paper", () => {
    const assets = readFileSync(join(root, "docs/ASSETS.md"), "utf8");
    const row = (id: string): string => assets.split("\n").find((l) => l.startsWith("|") && l.includes(`\`${id}\``)) ?? "";
    for (const id of ["menu.board", "menu.sheet", "menu.clip", "menu.cursor", "menu.diagramKey"]) expect(row(id), id).not.toBe("");
    expect(row("menu.splashArt").toLowerCase()).toMatch(/diagram on the (clipboard's )?paper/);
    // Revision 2 (CL45): the three rows describe the new drawing.
    expect(row("menu.board")).toMatch(/hardboard/i);
    expect(row("menu.board")).toMatch(/no ring/i);
    expect(row("menu.board")).toMatch(/never full bleed/i);
    expect(row("menu.sheet")).toMatch(/clipUnder/);
    expect(row("menu.sheet")).toMatch(/zero-blur/);
    expect(row("menu.clip")).toMatch(/240 by 84/);
    for (const part of ["plate", "rivets", "lever", "hang hole", "lip", "roll", "jaw", "shadow"]) expect(row("menu.clip"), part).toContain(part);
  });
});

// ================================================================= revision 2.1: one layout (CL48 to CL53)

describe("Revision 2.1: one layout, whatever the input mode, the save or its check (CL48, CL49, CL50, CL53)", () => {
  const PEEK: SavePeek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 14 * 60 + 53, final: false, regulation: 4 };
  const STATES = [
    { inputMode: "keys", hasSave: false, checking: false, peek: undefined },
    { inputMode: "touch", hasSave: false, checking: false, peek: undefined },
    { inputMode: "keys", hasSave: true, checking: true, peek: undefined },
    { inputMode: "keys", hasSave: true, checking: false, peek: undefined },
    { inputMode: "touch", hasSave: true, checking: false, peek: PEEK },
    { inputMode: "keys", hasSave: true, checking: false, peek: PEEK },
  ] as const;
  const FIT = ["turned", "band-one", "fit-rows44", "fit-tagline", "fit-footer", "fit-wordmark", "no-art"] as const;
  /** Everything CL48 lists that the fake DOM can show: the board, every fit class, --wordmark-size, the play's fit and --diagram-y, and what holds each row's height. */
  const signature = (m: MenuApp): string => {
    const f = m.frame();
    const col = byClass(f, "menu-art-col")[0];
    const rows = rowButtons(f).map((b) => `${b.getAttribute("data-key")}:${b.has("bug-slot") ? "bug" : ""}${b.has("note-slot") ? "note" : ""}`);
    return JSON.stringify([FIT.filter((c) => f.has(c)), f.style["--board-w"], f.style["--board-h"], f.style["--wordmark-size"] ?? "", m.app["menuDiagram"], col?.style["--diagram-y"] ?? null, byClass(f, "diagram-key").length, rows]);
  };

  for (const [w, h] of [[1440, 900], [1470, 823], [1366, 768], [1280, 720], [1024, 600], [800, 536], [1920, 1080]] as const) {
    it(`CL48: ${w}x${h}: the input mode both ways, the save check settling and a save written and read leave the fit unchanged, and every loop's fit is the same`, () => {
      // The spec's 2.1 estimates (brand 95 with the tagline, rows 363 with the footer).
      brandText = 95;
      rowsH = 363;
      const m = menuApp({ w, h });
      const sigs: string[] = [];
      for (const st of STATES) {
        Object.assign(m.app, st);
        m.call("render");
        sigs.push(signature(m));
      }
      expect(new Set(sigs).size, sigs[0]).toBe(1);
      // Every loop the sweep started (the save check settling starts the marked loop, Decision 12) has the same fit.
      expect(new Set(m.loop.runs.map((r) => JSON.stringify(r.fit))).size).toBeLessThanOrEqual(1);
    });
  }

  it("CL49: the key's line is in the art column, aria-hidden, the same element empty and filled, and counted in the play's room", () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    const k = byClass(m.frame(), "diagram-key");
    expect(k).toHaveLength(1);
    expect(k[0]?.parentElement?.has("menu-art-col")).toBe(true);
    expect(k[0]?.getAttribute("aria-hidden")).toBe("true");
    const with17 = m.app["menuDiagram"] as { height: number };
    // A taller key line takes its room from the play: it is counted with no save.
    keyLine = 60;
    m.call("render");
    expect((m.app["menuDiagram"] as { height: number }).height).toBeLessThan(with17.height);
  });

  it("CL50: Continue holds its two-line note room with no save, while checking and with a save; on a phone Quick play holds one note line, with or without a save", () => {
    for (const phone of [false, true]) {
      for (const st of [{ hasSave: false, checking: false }, { hasSave: true, checking: true }, { hasSave: true, checking: false }]) {
        const m = menuApp({ w: 1440, h: 900 });
        Object.assign(m.app, st, { phone: () => phone });
        const rows = m.call<FakeEl[]>("splashRows")[0] as FakeEl;
        const at = (k: string): FakeEl => rows.querySelectorAll(".row").find((b) => b.getAttribute("data-key") === k) as FakeEl;
        const where = `${phone ? "phone" : "desktop"} ${JSON.stringify(st)}`;
        expect(at("2").has("bug-slot"), where).toBe(true);
        expect(at("1").has("note-slot"), where).toBe(phone);
        // The lead's FLAG on R21-0: Franchise's note follows the save check, so it is one line, held on a phone.
        expect(at("3").has("note-slot"), where).toBe(phone);
        expect(at("3").has("note-hold"), where).toBe(true);
        for (const k of ["4", "5"]) expect(at(k).has("note-slot") || at(k).has("bug-slot") || at(k).has("note-hold"), `${where} row ${k}`).toBe(false);
      }
    }
    // The CSS: Quick play's slot is its padding, its label line and one note line (Continue's with one line in place of two).
    const lead = (v: string): string => v.replace(/\s+/g, " ");
    expect(lead(decls("html.layout-stacked .rows.notes-under > .row.note-slot")["min-height"] ?? "")).toBe("calc(20px + 22.1px * var(--text-scale) + 21px * var(--text-scale))");
    expect(lead(decls("html.layout-stacked .menu-frame.splash.fit-rows44 .menu-rows-col > .rows.notes-under > .row.note-slot")["min-height"] ?? "")).toBe("calc(16px + 22.1px * var(--text-scale) + 21px * var(--text-scale))");
  });

  // The lead's FLAG on R21-0: the Franchise row's note is "(checking for a saved franchise)" while the
  // save is checked, then the stored franchise's short form, its full form once the worker answers, or
  // nothing; with the data missing, a reason. None of those may change the row's height or the fit.
  const FRANCHISE = { team: { id: 3, nickname: "Herons" }, phase: "regularSeason" };
  const FR_STATES: readonly [string, Record<string, unknown>, Record<string, unknown>][] = [
    ["checking", { checking: true }, { off: null, stored: null, phase: null, facts: {} }],
    ["settled, no franchise", { checking: false }, { off: null, stored: null, phase: null, facts: {} }],
    ["settled, the short form", { checking: false }, { off: null, stored: FRANCHISE, phase: null, facts: {} }],
    ["settled, the full form", { checking: false }, { off: null, stored: FRANCHISE, phase: "regularSeason", facts: { season: { openWeek: 12 }, standings: { teams: [{ teamId: 3, wins: 9, losses: 2, ties: 0 }] } } }],
    ["franchise data missing", { checking: false }, { off: "franchise data didn't load", stored: null, phase: null, facts: {} }],
  ];
  for (const [w, h, phone] of [[390, 844, true], [1280, 720, false], [1366, 768, false], [360, 740, true]] as const) {
    it(`R21-0 (the lead's FLAG): ${w}x${h} ${phone ? "phone" : "desktop"}: the save check settling and the Franchise note's every form leave the rows column's height and the fit unchanged`, () => {
      rowsFromNotes = true;
      brandText = 95;
      try {
        const sigs = FR_STATES.map(([label, app, fr]) => {
          const m = menuApp({ w, h });
          Object.assign(m.app, app, { phone: () => phone });
          Object.assign(m.app["fr"] as object, fr);
          m.call("render");
          const f = m.frame();
          const franchise = rowButtons(f).find((b) => b.getAttribute("data-key") === "3") as FakeEl;
          const notes = franchise.elements.filter((c) => c.has("note") || c.has("reason")).length;
          expect(notes, `${label}: the Franchise row has at most one note`).toBeLessThanOrEqual(1);
          return JSON.stringify([modelRows(f), FIT.filter((c) => f.has(c)), f.style["--board-w"], f.style["--board-h"], f.style["--wordmark-size"] ?? "", m.app["menuDiagram"], byClass(f, "menu-art-col")[0]?.style["--diagram-y"] ?? null]);
        });
        expect(new Set(sigs).size, sigs.join("\n")).toBe(1);
      } finally {
        rowsFromNotes = false;
      }
    });
  }

  it("the Franchise note's one line in CSS: nowrap, cut with an ellipsis, allowed to shrink", () => {
    for (const sel of [".clip-sheet .row.note-hold > .note", ".clip-sheet .row.note-hold > .reason"]) {
      expect(decls(sel), sel).toMatchObject({ "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis", "min-width": "0" });
    }
  });

  it("CL51: on a phone's main menu a press on an off row leaves its reason on the row, not in the status; desktop says why", () => {
    for (const phone of [true, false]) {
      const m = menuApp({ w: 1440, h: 900, hasSave: false });
      Object.assign(m.app, { phone: () => phone });
      m.call("render");
      (App.prototype as unknown as { pick(this: unknown, k: string): void }).pick.call(m.app, "2");
      expect(m.app["status"], phone ? "phone" : "desktop").toBe(phone ? "" : "Continue: no saved game.");
      expect(m.call<{ text: string }[]>("statusParts").map((x) => x.text)).toEqual(phone ? [] : ["Continue: no saved game."]);
    }
  });

  it("CL53: the play is never clipped: the art column holds --diagram-y, the canvas, 8 px and the key's line, and the canvas sits inside it", () => {
    for (const [w, h, brand, rows] of [[1440, 900, 95, 363], [1470, 823, 95, 363], [1366, 768, 95, 363], [1280, 720, 95, 363], [1024, 600, 166, 381], [1920, 1080, 95, 363], [1920, 1080, 140, 500]] as const) {
      brandText = brand;
      rowsH = rows;
      for (const st of STATES) {
        const m = menuApp({ w, h });
        Object.assign(m.app, st);
        m.call("render");
        const fit = m.app["menuDiagram"] as { width: number; height: number } | null;
        const col = byClass(m.frame(), "menu-art-col")[0];
        if (fit === null || col === undefined) continue;
        const r = col.getBoundingClientRect();
        const y = px(col.style["--diagram-y"]);
        const x = px(col.style["--diagram-x"]);
        const where = `${w}x${h} ${JSON.stringify(st)}`;
        expect(r.height, where).toBeGreaterThanOrEqual(y + fit.height + CLIPBOARD.diagram.keyGap + keyLine);
        expect(y, where).toBeGreaterThanOrEqual(0);
        expect(x + fit.width, where).toBeLessThanOrEqual(r.width);
      }
    }
  });
});
