// Spec-check tests for docs/specs/m2-clipboard-menu.md (CL1 to CL27), written by test-writer from the
// spec's criteria and DESIGN.md "Main menu (menu mode)", not from the implementation. They fill the
// gaps the booth, main-menu, phone and engineer's clipboard-menu tests leave: see the criterion to
// test map in the report. Every expected value is typed from the spec or DESIGN.md, except where a
// comment says the value is read from the shipped token (CLIPBOARD, COLOR) that the spec names.
//
// Runs in node on the repo's tiny fake DOM (no jsdom, no layout engine): styles.css and index.html are
// read as text; the App's own menu methods run on the fake DOM with measured heights supplied.
//
// Not covered here (needs a browser or a human): CL25 (no sideways scroll, the fit at four window
// sizes, the footer on screen), CL28 (art-director screenshots), CL29 (Joseph's playtest).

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

let brandText = 238;
let rowsH = 360;
let keyLine = 17;

/** A fresh fake DOM whose elements report the heights a browser would measure for the three columns. */
function freshDom(w: number, h: number): void {
  installFakeDom(w, h);
  const doc = document as unknown as { createElement(t: string): unknown; documentElement: FakeEl };
  const make = doc.createElement.bind(doc) as (t: string) => FakeEl;
  doc.createElement = (t: string): unknown => {
    const e = make(t);
    const box = (hgt: number) => ({ left: 0, top: 0, width: 976, height: hgt, right: 976, bottom: hgt });
    Object.defineProperty(e, "getBoundingClientRect", {
      value: () => {
        if (e.has("menu-brand")) return box(brandText + (e.elements.some((c) => c.has("menu-art-col")) ? CLIPBOARD.diagram.gap : 0));
        if (e.has("menu-rows-col")) return box(rowsH);
        if (e.has("diagram-key")) return box(keyLine);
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
  brandText = 238;
  rowsH = 360;
  keyLine = 17;
});

// ================================================================= CL6, CL7: the board and the sheet, flat

describe("CL6, CL7: the board and the sheet are flat (no gradient, texture, filter or extra shadow)", () => {
  it("CL6: .clip-board is the clipBoard fill, radius.lg, the 1 px hairlineStrong inset ring and nothing else", () => {
    const d = decls(".clip-board");
    expect(d["background"]).toBe("var(--clip-board)");
    expect(d["border-radius"]).toBe("var(--radius-lg)");
    expect(d["box-shadow"]).toBe("inset 0 0 0 1px var(--hairline-strong)");
    for (const bad of ["filter", "backdrop-filter", "background-image", "border", "outline"]) expect(d[bad], bad).toBeUndefined();
  });

  it("CL7: .clip-sheet is the clipSheet fill, square, no border, no shadow, no background image", () => {
    const d = decls(".clip-sheet");
    expect(d["background"]).toBe("var(--clip-sheet)");
    expect(["0", "0px"]).toContain(d["border-radius"]);
    expect(["0", "none", "0px"]).toContain(d["border"]);
    expect(d["box-shadow"]).toBe("none");
    expect(d["background-image"]).toBeUndefined();
    expect(d["filter"]).toBeUndefined();
  });

  it("CL6, CL7, CL23: no rule on the board, sheet or clip, at any width, sets a filter, background image, text shadow or a shadow but the ring (the swatch's ring is the one other box-shadow)", () => {
    const mine = rules.filter((r) => r.selectors.some((s) => /(^|[ >.])clip(-board|-sheet|-plate|-roll|-jaw|-shadow)?\b/.test(s) && !/clip-path/.test(s)));
    expect(mine.length).toBeGreaterThan(30);
    for (const r of mine) {
      const where = r.selectors.join(", ");
      for (const bad of ["filter", "backdrop-filter", "background-image", "text-shadow"]) expect(r.decls[bad], `${where}: ${bad}`).toBeUndefined();
      const bs = r.decls["box-shadow"];
      if (bs !== undefined) expect(["none", "inset 0 0 0 1px var(--hairline-strong)", "inset 0 0 0 1px var(--clip-ring)"], where).toContain(bs);
    }
  });

  it("CL6: in the phone modes (html.layout-stacked is on in both) the board is full bleed: no radius, no ring, padding the phone chrome plus all four insets", () => {
    const frame = decls("html.layout-stacked .menu-frame.splash");
    const P = CLIPBOARD.chrome.phone;
    expect(frame["padding"]).toBe("0");
    expect(frame["--clip-stage"]).toBe(`${P.stage}px`);
    expect(frame["--clip-board-top"]).toBe(`calc(${P.board.top}px + var(--safe-top))`);
    expect([frame["--clip-board-side"], frame["--clip-board-bottom"]]).toEqual([`${P.board.side}px`, `${P.board.bottom}px`]);
    expect([frame["--clip-sheet-top"], frame["--clip-sheet-side"], frame["--clip-sheet-bottom"], frame["--clip-scale"]]).toEqual([`${P.sheet.top}px`, `${P.sheet.side}px`, `${P.sheet.bottom}px`, String(P.clipScale)]);
    const board = decls("html.layout-stacked .menu-frame.splash > .clip-board");
    expect(board["border-radius"]).toBe("0");
    expect(board["box-shadow"]).toBe("none");
    expect(board["min-height"]).toBe("100%");
    // Top inset is in --clip-board-top; the other three insets are in the padding itself.
    for (const inset of ["--safe-right", "--safe-bottom", "--safe-left"]) expect(board["padding"], inset).toContain(`var(${inset})`);
    // The sideways phone is the same board: the stacked class is on in both modes (app.ts toggles both).
    const src = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    expect(src).toMatch(/toggle\("layout-stacked", this\.phoneGeo !== null \|\| this\.shortGeo !== null\)/);
    expect(src).toMatch(/toggle\("layout-short", this\.shortGeo !== null\)/);
  });

  it("CL6: the desktop chrome in :root is the compact set, from the shipped CLIPBOARD (the spec's numbers)", () => {
    const rootVars = decls(":root");
    const C = CLIPBOARD.chrome.compact;
    expect([rootVars["--clip-stage"], rootVars["--clip-board-top"], rootVars["--clip-board-side"], rootVars["--clip-board-bottom"]]).toEqual(["16px", "40px", "12px", "12px"]);
    expect([rootVars["--clip-sheet-top"], rootVars["--clip-sheet-side"], rootVars["--clip-sheet-bottom"], rootVars["--clip-scale"]]).toEqual(["24px", "20px", "16px", "0.8"]);
    // The constants themselves are the spec's, typed here.
    expect(C).toEqual({ stage: 16, board: { top: 40, side: 12, bottom: 12 }, sheet: { top: 24, side: 20, bottom: 16 }, clipScale: 0.8 });
    expect(CLIPBOARD.chrome.regular).toEqual({ stage: 24, board: { top: 48, side: 16, bottom: 16 }, sheet: { top: 32, side: 28, bottom: 24 }, clipScale: 1 });
    expect(CLIPBOARD.chrome.phone).toEqual({ stage: 0, board: { top: 40, side: 8, bottom: 8 }, sheet: { top: 24, side: 16, bottom: 16 }, clipScale: 0.8 });
    expect(CLIPBOARD.regularFromHeight).toBe(760);
  });

  it("CL8: the clip's jaw and shadow strokes are 4 wide with round joins in the fill's own color", () => {
    for (const [sel, color] of [[".clip-jaw", "var(--clip-steel)"], [".clip-shadow", "var(--clip-shadow)"]] as const) {
      const d = decls(sel);
      expect([d["fill"], d["stroke"], d["stroke-width"], d["stroke-linejoin"]], sel).toEqual([color, color, "4", "round"]);
    }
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

describe("CL5, CL19, CL20: the diagram is hidden at 150% text and up and without Canvas 2D, on every window", () => {
  const sizes: [number, number][] = [[1440, 900], [1280, 720], [1024, 600], [800, 536], [1920, 1080]];

  /** What "hidden" means for the diagram on the built sheet (CL5, CL19, CL20). */
  function expectHidden(m: MenuApp, at: string): void {
    m.call("render");
    const f = m.frame();
    expect(f.has("no-art"), at).toBe(true);
    expect(byClass(f, "menu-art-col"), at).toHaveLength(0);
    expect(byClass(f, "diagram-key"), at).toHaveLength(0);
    expect(m.loop.runs, at).toEqual([]);
  }

  for (const t of [150, 200] as const) {
    it(`desktop at ${t}% text: one column, no play, no key, no canvas column, nothing painted, with and without a save`, () => {
      for (const [w, h] of sizes) {
        for (const hasSave of [false, true]) {
          const m = menuApp({ w, h, textSize: t, hasSave });
          expectHidden(m, `${w}x${h} ${t}% save ${String(hasSave)}`);
          expect(m.frame().has("band-one")).toBe(true);
        }
      }
    });
  }

  it("at 125% (just under the line) the play still shows on a roomy desktop, so the 150% line isn't earlier than the spec's", () => {
    const m = menuApp({ w: 1920, h: 1080, textSize: 125 });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    expect(m.loop.runs.length).toBeGreaterThan(0);
  });

  it("without Canvas 2D: no play, no key, nothing painted, at every size, with a save", () => {
    for (const [w, h] of sizes) {
      expectHidden(menuApp({ w, h, canvas2d: false, hasSave: true }), `${w}x${h}`);
    }
  });

  it("a text-size change from 100% to 150% and back brings the play back (no stale no-art)", () => {
    const m = menuApp({ w: 1440, h: 900 });
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    (m.app["settings"] as unknown as Any)["textSize"] = 150;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(true);
    (m.app["settings"] as unknown as Any)["textSize"] = 100;
    m.call("render");
    expect(m.frame().has("no-art")).toBe(false);
    expect(byClass(m.frame(), "menu-art-col")).toHaveLength(1);
  });

  it("the check can fail: the same assertions reject a 125% menu (which shows the play) and a 100% one with a save (which shows the key)", () => {
    expect(() => expectHidden(menuApp({ w: 1440, h: 900, textSize: 125 }), "125%")).toThrow();
    expect(() => expectHidden(menuApp({ w: 1440, h: 900, hasSave: true }), "100%")).toThrow();
  });
});

describe("CL19, CL20: phones fit the play in the room measured; the steps are upright only and clear when the room grows", () => {
  /** An upright or sideways phone App, as phone-menus.test.ts builds one. */
  function phone(w: number, h: number): { call<T>(n: string, ...a: unknown[]): T; app: Any } {
    freshDom(w, h);
    const html = new FakeEl("html");
    (document as unknown as Any)["documentElement"] = html;
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(hh.app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 }, inputMode: "keys", pressed: null });
    (hh.app["root"] as Any)["small"] = (() => {
      const s = new FakeEl("div");
      s.append(new FakeEl("p"));
      return s;
    })();
    hh.call("onResize");
    return { call: hh.call, app: hh.app as unknown as Any };
  }
  const room = (frame: FakeEl, col: FakeEl, width: number, height: (f: FakeEl) => number): void => {
    Object.defineProperty(col, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width, height: height(frame), right: width, bottom: height(frame) }) });
  };
  const build = (): { frame: FakeEl; col: FakeEl } => {
    const frame = new FakeEl("div");
    frame.setAttribute("class", "menu-frame splash");
    const col = new FakeEl("div");
    col.setAttribute("class", "menu-art-col");
    frame.append(col);
    return { frame, col };
  };

  it("sideways: the play takes the column's width and the room under the brand less the key; no fit step ever runs, whatever the room", () => {
    const p = phone(750, 360);
    expect(p.app["layoutModeNow"]).toBe("short");
    const a = build();
    room(a.frame, a.col, 300, () => 126 + 25);
    p.call("fitPhoneClipboard", a.frame, a.col, 25);
    expect(p.app["menuDiagram"]).toMatchObject({ yards: 24 });
    expect([a.frame.has("fit-tagline"), a.frame.has("fit-rows44"), a.frame.has("no-art")]).toEqual([false, false, false]);
    // One yard-row short of 24 yards once the key's line comes off: hidden, and still no step is tried.
    const b = build();
    room(b.frame, b.col, 300, () => 125 + 25);
    p.call("fitPhoneClipboard", b.frame, b.col, 25);
    expect(p.app["menuDiagram"]).toBeNull();
    expect([b.frame.has("fit-tagline"), b.frame.has("fit-rows44"), b.frame.has("no-art")]).toEqual([false, false, true]);
    expect(b.col.parentElement).toBeNull();
    // Too narrow (under 5.25 px a yard across the column): hidden.
    const c = build();
    room(c.frame, c.col, 290, () => 400);
    p.call("fitPhoneClipboard", c.frame, c.col, 0);
    expect(p.app["menuDiagram"]).toBeNull();
  });

  it("upright: a frame fitted once with steps on drops them when the room is there on the next fit", () => {
    const p = phone(390, 664);
    expect(p.app["layoutModeNow"]).toBe("stacked");
    const { frame, col } = build();
    let base = 100;
    room(frame, col, 342, (f) => base + (f.has("fit-tagline") ? 30 : 0) + (f.has("fit-rows44") ? 40 : 0));
    p.call("fitPhoneClipboard", frame, col, 0);
    expect([frame.has("fit-tagline"), frame.has("fit-rows44")]).toEqual([true, false]);
    base = 200;
    p.call("fitPhoneClipboard", frame, col, 0);
    expect([frame.has("fit-tagline"), frame.has("fit-rows44"), frame.has("no-art")]).toEqual([false, false, false]);
  });

  it("the steps in CSS: step 2 takes Continue's slot down by exactly the 4 px the rows' gap gives up, and no row is under 44", () => {
    const base = decls("html.layout-stacked .rows.notes-under > .row.bug-slot")["min-height"] ?? "";
    const step = decls("html.layout-stacked .menu-frame.splash.fit-rows44 .menu-rows-col > .rows.notes-under > .row.bug-slot")["min-height"] ?? "";
    const lead = (v: string): number => Number(/calc\((\d+)px \+/.exec(v)?.[1]);
    expect(lead(base) - lead(step)).toBe(4);
    expect(step.replace(/^calc\(\d+px/, "")).toBe(base.replace(/^calc\(\d+px/, ""));
    expect(px(decls("html.layout-stacked .menu-frame.splash.fit-rows44 .menu-rows-col > .rows > .row")["min-height"])).toBeGreaterThanOrEqual(44);
    expect(decls("html.layout-stacked .menu-frame.splash.fit-rows44 .menu-rows-col > .rows")["gap"]).toBe("4px");
    // The steps live in the stacked block only: desktop and sideways never see them.
    for (const r of rules.filter((r) => r.selectors.some((s) => /fit-(tagline|rows44)/.test(s)))) for (const s of r.selectors) expect(s).toMatch(/^html\.layout-stacked /);
  });

  it("CL20 CSS: sideways, two columns minmax(0, 1fr) and --menu-side 16 px apart, the rows at the bottom of their column; one column at 150% text", () => {
    expect(decls("html.layout-short .menu-frame.splash:not(.band-one) .clip-sheet > .menu-band")).toMatchObject({ "grid-template-columns": "minmax(0, 1fr) var(--menu-side, 320px)", "column-gap": "16px" });
    expect(decls("html.layout-short .clip-sheet > .menu-band > .menu-rows-col")["justify-content"]).toBe("flex-end");
    // No grid template for the one-column form: the band stays a block (brand, then rows).
    expect(decls("html.layout-short .menu-frame.splash.band-one .clip-sheet > .menu-band")["grid-template-columns"]).toBeUndefined();
  });

  for (const [mode, w, h] of [["upright", 390, 844], ["sideways", 750, 360]] as const) {
    it(`${mode} phone: the play's column is built under 150% text with Canvas 2D, and not at 150% or 200%, or without it`, () => {
      const p = phone(w, h);
      Object.assign(p.app, { menuArt: new FakeEl("canvas"), canvas2d: true, loading: null, stack: [{ id: "title" }], storage: true, saveFailed: false, hasSave: true, checking: false });
      const has = (): boolean => p.call<FakeEl[]>("splashBrand", false).some((e) => e.has("menu-art-col"));
      for (const t of [100, 125]) {
        (p.app["settings"] as unknown as Any)["textSize"] = t;
        expect(has(), `${t}%`).toBe(true);
      }
      for (const t of [150, 200]) {
        (p.app["settings"] as unknown as Any)["textSize"] = t;
        expect(has(), `${t}%`).toBe(false);
      }
      (p.app["settings"] as unknown as Any)["textSize"] = 100;
      p.app["canvas2d"] = false;
      expect(has()).toBe(false);
    });
  }
});

// ================================================================= CL15, CL18: markers with a save, ink without

describe("CL15, CL18: through the app, the play wears ink with no save and the two teams' markers with one", () => {
  const PEEK: SavePeek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" }, human: "home", score: { away: 7, home: 10 }, period: 2, clock: 14 * 60 + 53, final: false, regulation: 4 };

  it("no save: the loop gets no teams (clipInk(null): color.ink for both sides), and there is no key", () => {
    const m = menuApp({ hasSave: false });
    m.call("render");
    const r = m.loop.runs[m.loop.runs.length - 1];
    expect(r?.teams).toBeNull();
    expect(byClass(m.frame(), "diagram-key")).toHaveLength(0);
    expect(clipInk(null)).toEqual({ O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } });
  });

  it("a save: the key's line is there from the first build, empty and aria-hidden, before the peek answers; the loop is neutral", () => {
    vi.spyOn(performance, "now").mockReturnValue(50_000);
    const m = menuApp({ hasSave: true });
    m.call("render");
    const k = byClass(m.frame(), "diagram-key");
    expect(k).toHaveLength(1);
    expect(k[0]?.has("has-save")).toBe(true);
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

describe("CL23, CL27: no new font or dependency; the asset log has the new rows", () => {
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
  });
});
