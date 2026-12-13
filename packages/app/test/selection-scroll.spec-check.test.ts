// Test-writer check of the selected-row reveal (DESIGN.md hud.legend, the 2026-11-28 sentence: "When
// the keyboard moves the selection (or a screen opens on one), the selected row or card scrolls, by
// the smallest amount and at once, until it sits fully clear of the legend; hover never scrolls."),
// written from the acceptance criteria, apart from the engineer's selection-scroll.test.ts.
//
// The fake DOM has no layout, so this file gives it the one a browser would: every row and card
// built inside the scroller reports a box computed when it is read, from its place in the menu, the
// text size and the scroller's scrollTop at that moment; the scroller clamps scrollTop to its
// content like a browser's (the sticky legend ends the content). The scroller is the panel under
// the 64 px top bar at 1024x600 (536 px of scrollport), or #main-menu in menu mode (600 px). The
// legend (.panel-foot) is sticky on the game panel and in the flow on the main menu (styles.css
// .main-menu .panel-foot); its height is what the scenario says (52 px; 73 px at 150% text or with
// wrapped key lines). The App's own render, onKey, rows, cards and hover listeners run; only the
// parts of render that draw the top bar, field, board and tracker are stubbed.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { DecisionRequest } from "../src/engine/types";
import { openMenu } from "../src/ui/menu";
import { FocusTrail } from "../src/ui/overlay";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGames } from "./sim-games";

// ---------------------------------------------------------------- a browser's layout for the fake DOM

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

/** Where the current screen puts its rows and cards, in content px from the scroller's content top. */
interface Lay {
  readonly rowsAt: number;
  readonly pitch: number;
  readonly rowH: number;
  readonly card: { readonly cols: number; readonly h: number; readonly gap: number };
  /** Space between the last row and a legend in the flow (main menu margin-top 12). */
  readonly footGap: number;
}

interface Geo {
  readonly scroller: FakeEl;
  readonly port: { readonly top: number; readonly height: number };
  readonly lay: () => Lay;
  /** The legend's rendered height now (it can change between builds). */
  readonly legend: () => number;
}

let geo: Geo | null = null;

const box = (top: number, height: number): Box => ({ left: 24, top, width: 600, height, right: 624, bottom: top + height });
const inside = (e: FakeEl, s: FakeEl): boolean => {
  for (let p = e.parentElement; p !== null; p = p.parentElement) if (p === s) return true;
  return false;
};
const buttonsOf = (s: FakeEl): FakeEl[] => s.all().filter((e) => e.tagName === "button" && e.attrs.has("data-i"));

const linesOf = (s: FakeEl): FakeEl[] => s.all().filter((e) => e.tagName === "tr");
/** A roster table line (the header line, then one per player), px. */
const LINE_H = 36;

/**
 * Content-y and height of a row, card or roster line: a roster table's lines first (the roster's
 * body is above its rows), then a column of rows, or a grid of cards with the other rows under it.
 */
function placeOf(e: FakeEl, g: Geo): { y: number; h: number; offsetTop: number } | null {
  const l = g.lay();
  const lines = linesOf(g.scroller);
  const t = lines.indexOf(e);
  if (t >= 0) return { y: l.rowsAt + t * LINE_H, h: LINE_H, offsetTop: t * LINE_H };
  const rowsAt = l.rowsAt + (lines.length === 0 ? 0 : lines.length * LINE_H + 16);
  const all = buttonsOf(g.scroller);
  const cards = all.filter((b) => b.has("play-card"));
  const rest = all.filter((b) => !b.has("play-card"));
  const pitchC = l.card.h + l.card.gap;
  const k = cards.indexOf(e);
  if (k >= 0) {
    const r = Math.floor(k / l.card.cols);
    return { y: rowsAt + r * pitchC, h: l.card.h, offsetTop: r * pitchC };
  }
  const j = rest.indexOf(e);
  if (j < 0) return null;
  const y = rowsAt + Math.ceil(cards.length / l.card.cols) * pitchC + j * l.pitch;
  return { y, h: l.rowH, offsetTop: y };
}

/** The scroller's content height: the last row, card or line, then the legend (sticky or not, it is in the flow). */
function contentHeight(g: Geo): number {
  const ends = [...linesOf(g.scroller), ...buttonsOf(g.scroller)].map((b) => {
    const p = placeOf(b, g);
    return p === null ? 0 : p.y + p.h;
  });
  return ends.length === 0 ? 0 : Math.max(...ends) + g.lay().footGap + g.legend();
}

/** A browser clamps scrollTop to [0, scrollHeight - clientHeight] whenever it lays out. */
function clampScroll(g: Geo): void {
  let raw = 0;
  Object.defineProperty(g.scroller, "scrollTop", {
    configurable: true,
    get: (): number => (raw = Math.max(0, Math.min(raw, contentHeight(g) - g.port.height))),
    set: (v: number): void => void (raw = Math.max(0, Math.min(v, contentHeight(g) - g.port.height))),
  });
}

function rectOf(e: FakeEl): Box {
  const g = geo;
  if (g === null || !inside(e, g.scroller)) return e.rect;
  if (e.has("panel-foot")) return box(g.port.top + g.port.height - g.legend(), g.legend());
  const p = e.tagName === "button" || e.tagName === "tr" ? placeOf(e, g) : null;
  return p === null ? e.rect : box(g.port.top + p.y - g.scroller.scrollTop, p.h);
}

/** styles.css as getComputedStyle reads it here: .panel-foot is sticky, but static on the main menu. */
function positionOf(e: FakeEl): string {
  if (!e.has("panel-foot")) return e.style["position"] ?? "";
  for (let p = e.parentElement; p !== null; p = p.parentElement) if (p.has("main-menu")) return "static";
  return "sticky";
}

beforeAll(() => {
  installFakeDom(1024, 600);
  const doc = document as unknown as { createElement(t: string): FakeEl; documentElement: FakeEl };
  const make = doc.createElement.bind(doc);
  doc.createElement = (t: string): FakeEl => {
    const e = make(t);
    const placed = (): ReturnType<typeof placeOf> => (geo === null || !inside(e, geo.scroller) ? null : placeOf(e, geo));
    Object.defineProperty(e, "getBoundingClientRect", { value: () => rectOf(e) });
    Object.defineProperty(e, "offsetTop", { get: () => placed()?.offsetTop ?? 0 });
    Object.defineProperty(e, "offsetHeight", { get: () => placed()?.h ?? 0 });
    return e;
  };
  doc.documentElement = new FakeEl("html");
  (window as unknown as { getComputedStyle: (e: FakeEl) => { position: string } }).getComputedStyle = (e) => ({ position: positionOf(e) });
});

// ---------------------------------------------------------------- the App

const PORT = { top: 64, height: 536 };
const PORT_BOTTOM = PORT.top + PORT.height;
const LEGEND = { normal: 52, large: 73 };
const key = (k: string): KeyboardEvent => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }) as unknown as KeyboardEvent;
type AppRec = Record<string, unknown>;
const textScale = (app: AppRec): number => (app["settings"] as { textSize: number }).textSize / 100;
const topId = (app: AppRec): string | undefined => (app["stack"] as { id: string }[]).at(-1)?.id;
/** The legend's height by text size: one key line plus the label legend at 100%, wrapped taller at 150%. */
const legendByText = (app: AppRec): number => (textScale(app) >= 1.5 ? LEGEND.large : LEGEND.normal);

interface Scene {
  readonly h: ReturnType<typeof appHarness>;
  readonly g: Geo;
  press(k: string, n?: number): void;
  /** The live box of the row or card with data-i = i. */
  at(i: number): Box;
  hl(): number;
  scroll(): number;
  /** The legend's top edge in window px when it is sticky, else the scrollport's bottom. */
  limit(): number;
}

function scene(h: ReturnType<typeof appHarness>, g: Geo, sticky: boolean): Scene {
  const s = g.scroller;
  return {
    h,
    g,
    press: (k: string, n = 1): void => {
      geo = g;
      for (let x = 0; x < n; x++) h.call("onKey", key(k));
    },
    at: (i: number): Box => {
      geo = g;
      const b = s.querySelector(`button[data-i="${i}"]`);
      if (b === null) throw new Error(`no row ${i}`);
      return b.getBoundingClientRect();
    },
    hl: () => h.app["highlight"] as number,
    scroll: (): number => {
      geo = g;
      return s.scrollTop;
    },
    limit: () => g.port.top + g.port.height - (sticky ? g.legend() : 0),
  };
}

/** The offense call request at the start of a real game: Play type, 7 rows. */
function offenseRequest(): { game: ReturnType<typeof simGames>[number]; req: DecisionRequest } {
  const game = simGames(1)[0] as ReturnType<typeof simGames>[number];
  for (const m of game.sent) if (m.t === "step" && m.request?.kind === "offenseCall") return { game, req: m.request };
  throw new Error("no offense call");
}

/**
 * An App in a game at 1024x600 on the calling screen (or a sheet over it). The calling screen's
 * rows and cards start 300 px into the panel (under the situation plate and the Last play card); a
 * sheet's rows (pause, Controls) start 180 px in, under its title and score. All of it scales with
 * the text size.
 */
function inGame(o: { legend?: (app: AppRec) => number; highlight?: number; overlay?: "pause"; textSize?: 100 | 150 } = {}): Scene {
  const { game, req } = offenseRequest();
  const h = appHarness({ matchup: game.matchup, human: game.human, settings: { textSize: o.textSize ?? 100 } });
  h.game["request"] = req;
  h.game["menu"] = openMenu(req);
  h.game["state"] = { ...(req.state as object), trySpots: null, playCount: 1 };
  Object.assign(h.app, {
    client: { send: () => undefined },
    animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined, shown: () => null, skip: () => undefined },
    screenTrail: new FocusTrail(),
    // The parts of render that draw the top bar, the field, the board and the tracker.
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    fitBoard: () => undefined,
    fitTracker: () => undefined,
    placeOverlays: () => undefined,
    placeCallingCard: () => undefined,
    updatePreview: () => undefined,
    // Fields a constructed App starts with (Object.create skips the initializers).
    menuEnter: null,
    pressed: null,
    hlShown: null,
    sheetShown: null,
    trackerShown: null,
    boardCompact: false,
    textRowsFor: null,
    placement: null,
    highlight: o.highlight ?? 0,
  });
  const panel = h.panel;
  panel.rect = { left: 0, top: PORT.top, width: 1024, height: PORT.height, right: 1024, bottom: PORT_BOTTOM };
  panel.clientHeight = PORT.height;
  const legendOf = o.legend ?? legendByText;
  const lay = (): Lay => {
    const k = textScale(h.app);
    return { rowsAt: (topId(h.app) === "game" ? 300 : 180) * k, pitch: 56 * k, rowH: 48 * k, card: { cols: 2, h: 150, gap: 12 }, footGap: 0 };
  };
  const g: Geo = { scroller: panel, port: PORT, lay, legend: () => legendOf(h.app) };
  clampScroll(g);
  geo = g;
  if (o.overlay !== undefined) (h.app["stack"] as unknown[]).push({ id: o.overlay });
  h.call("render");
  return scene(h, g, true);
}

const pause = (o: { legend?: (app: AppRec) => number; highlight?: number; textSize?: 100 | 150 } = {}): Scene => inGame({ overlay: "pause", ...o });
const playType = (o: { legend?: (app: AppRec) => number; highlight?: number } = {}): Scene => inGame(o);
/** Play type, 1 (Formation): five formation cards in two columns, then Back. */
function formationCards(): Scene {
  const s = playType();
  s.h.call("pickInGame", "1");
  s.h.app["highlight"] = 0;
  s.h.call("render");
  return s;
}

/** The main menu in menu mode: #main-menu fills the 600 px window and is the scroller; its legend sits in the flow. */
function mainMenu(): Scene {
  const g0 = simGames(1)[0] as ReturnType<typeof simGames>[number];
  const h = appHarness({ matchup: g0.matchup, human: g0.human });
  const menu = (h.app["root"] as unknown as { menu: FakeEl }).menu;
  menu.setAttribute("class", "main-menu");
  menu.rect = { left: 0, top: 0, width: 1024, height: 600, right: 1024, bottom: 600 };
  menu.clientHeight = 600;
  Object.assign(h.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: () => undefined },
    screenTrail: new FocusTrail(),
    menuArt: new FakeEl("canvas"),
    canvas2d: false,
    storage: true,
    hasSave: false,
    checking: false,
    saveFailed: false,
    menuShown: null,
    heroEnter: null,
    splashLoop: { running: false, run: () => undefined },
    menuEnter: null,
    pressed: null,
    hlShown: null,
    autoHighlight: true,
    highlight: 0,
  });
  // Under the wordmark, the rule and the tagline the rows start 420 px down: the 4th row runs past the window.
  const g: Geo = { scroller: menu, port: { top: 0, height: 600 }, lay: () => ({ rowsAt: 420, pitch: 56, rowH: 48, card: { cols: 1, h: 0, gap: 0 }, footGap: 12 }), legend: () => LEGEND.normal };
  clampScroll(g);
  geo = g;
  h.call("render");
  return scene(h, g, false);
}

const fullyClear = (s: Scene, i: number): void => {
  const b = s.at(i);
  expect(b.top, `row ${i}: top at or below the scroller's top edge`).toBeGreaterThanOrEqual(s.g.port.top);
  expect(b.bottom, `row ${i}: bottom at or above the legend's top`).toBeLessThanOrEqual(s.limit());
};
const labelOf = (s: Scene, i: number): string => buttonsOf(s.g.scroller).find((b) => b.attrs.get("data-i") === String(i))?.textContent ?? "";

// ---------------------------------------------------------------- 1. keys bring the row clear of the legend

describe("1. a key that puts the highlight under the legend or below the scrollport scrolls it clear", () => {
  it("the pause sheet at 1024x600: 7 rows; Down to Controls (half under the legend) and Quit (under it)", () => {
    const s = pause();
    expect(buttonsOf(s.h.panel)).toHaveLength(7);
    expect(s.at(5).top).toBeLessThan(s.limit());
    expect(s.at(5).bottom).toBeGreaterThan(s.limit());
    expect(s.at(6).top).toBeGreaterThan(s.limit());
    s.press("ArrowDown", 5);
    expect(s.hl()).toBe(5);
    expect(labelOf(s, 5)).toContain("Controls");
    expect(s.at(5).bottom, "Controls' bottom on the legend's top").toBe(s.limit());
    s.press("ArrowDown");
    expect(s.hl()).toBe(6);
    expect(labelOf(s, 6)).toContain("Quit");
    expect(s.at(6).bottom, "Quit's bottom on the legend's top").toBe(s.limit());
    fullyClear(s, 6);
  });

  it("the calling screen's Play type menu (7 rows): Down through rows below the window, each lands just clear", () => {
    const s = playType();
    expect(buttonsOf(s.h.panel)).toHaveLength(7);
    expect(s.h.panel.querySelector(".crumbs")?.textContent).toBe("Play type");
    expect(s.at(5).top, "row 6 starts below the window").toBeGreaterThan(600);
    for (let i = 1; i <= 6; i++) {
      s.press("ArrowDown");
      expect(s.hl()).toBe(i);
      fullyClear(s, i);
      // Rows 1 to 3 were in sight; from row 4 on each key scrolls exactly to the legend's top.
      if (i >= 3) expect(s.at(i).bottom, `row ${i + 1}`).toBe(s.limit());
      else expect(s.scroll(), `row ${i + 1}`).toBe(0);
    }
    expect(labelOf(s, 6)).toContain("Menu");
  });

  it("a card grid (Formation: 5 cards in 2 columns, then Back): Right, Down by a column, Right, Down to Back", () => {
    const s = formationCards();
    expect(s.h.panel.querySelectorAll(".cards .play-card"), "the formation screen shows cards at 100% text").toHaveLength(5);
    expect(s.h.call<number>("gridColumns")).toBe(2);
    // Card rows at 364, 526 and 688 px (150 px cards, 12 px gap), Back at 850: card row 1 in sight,
    // card row 2 under the legend and below the window, card row 3 and Back below it.
    s.press("ArrowRight");
    expect(s.hl()).toBe(1);
    expect(s.scroll(), "card 2 is in sight: no scroll").toBe(0);
    s.press("ArrowDown");
    expect(s.hl()).toBe(3);
    fullyClear(s, 3);
    expect(s.at(3).bottom, "card 4: just clear").toBe(s.limit());
    s.press("ArrowRight");
    expect(s.hl()).toBe(4);
    fullyClear(s, 4);
    expect(s.at(4).bottom, "card 5: just clear").toBe(s.limit());
    s.press("ArrowDown");
    expect(s.hl(), "Down from the last card row: Back").toBe(5);
    fullyClear(s, 5);
    expect(s.at(5).bottom).toBe(s.limit());
  });

  it("card grid: Left from the first card wraps to Back, below the window, and scrolls it clear", () => {
    const s = formationCards();
    expect(s.at(5).top).toBeGreaterThan(600);
    s.press("ArrowLeft");
    expect(s.hl()).toBe(5);
    expect(s.at(5).bottom).toBe(s.limit());
  });
});

// ---------------------------------------------------------------- 2. a row above the scrollport

describe("2. a row other than the first, above the visible area, scrolls so its top is at the scroller's top edge", () => {
  // At 150% text the pause sheet runs 919 px: the wheel can take its first rows above the edge.
  it("pause sheet at 150% text: Up to Last play details, partly above the top edge", () => {
    const s = pause({ textSize: 150 });
    s.press("ArrowDown", 2);
    s.h.panel.scrollTop = 380;
    expect(s.at(1).top).toBeLessThan(PORT.top);
    expect(s.at(1).bottom).toBeGreaterThan(PORT.top);
    s.press("ArrowUp");
    expect(s.hl()).toBe(1);
    expect(s.at(1).top, "row 2's top on the scroller's top edge").toBe(PORT.top);
  });

  it("roster: Up to a line wholly above the top edge stops it at the edge, not at scrollTop 0", () => {
    const r = roster();
    r.press("ArrowDown", 3);
    expect(r.scroll()).toBe(0);
    r.g.scroller.scrollTop = 10_000; // the wheel, to the bottom
    expect(r.line(2).bottom).toBeLessThan(0);
    r.press("ArrowUp");
    expect(r.sel()).toBe(2);
    expect(r.line(2).top).toBe(0);
    expect(r.scroll()).toBeGreaterThan(0);
  });

  it("card grid: Up by a column to a card row above the top edge", () => {
    const s = formationCards();
    s.press("ArrowLeft"); // to Back
    s.h.panel.scrollTop = 10_000; // the wheel, to the bottom: card row 1 runs above the edge
    expect(s.at(0).top).toBeLessThan(PORT.top);
    s.press("ArrowUp"); // Back (5) -> card 4 (3), in sight
    expect(s.hl()).toBe(3);
    s.press("ArrowUp"); // card 4 -> card 2 (1), above the edge
    expect(s.hl()).toBe(1);
    expect(s.at(1).top).toBe(PORT.top);
  });
});

// ---------------------------------------------------------------- 3. the smallest scroll

describe("3. the smallest scroll: nothing for a row in sight; a scroll stops with the row on the edge it crossed", () => {
  it("pause sheet: Down through the rows already in sight never scrolls, nor Up back through them", () => {
    const s = pause();
    for (let i = 1; i <= 4; i++) {
      s.press("ArrowDown");
      expect(s.scroll(), `row ${i + 1}`).toBe(0);
    }
    s.press("ArrowUp", 4);
    expect(s.scroll()).toBe(0);
  });

  it("Play type: Up after scrolling down moves nothing while the row is in sight", () => {
    const s = playType();
    s.press("ArrowDown", 6);
    const after = s.scroll();
    expect(after).toBeGreaterThan(0);
    s.press("ArrowUp");
    expect(s.scroll(), "row 6 is in sight").toBe(after);
    s.press("ArrowUp");
    expect(s.scroll(), "row 5 is in sight").toBe(after);
  });

  it("a row whose bottom is exactly on the legend's top does not scroll; one pixel more scrolls by one pixel", () => {
    // Settings (row 5) ends at 64 + 180 + 4 * 56 + 48 = 516 px: an 84 px legend's top is there.
    const exact = pause({ legend: () => 84 });
    exact.press("ArrowDown", 4);
    expect(exact.at(4).bottom).toBe(exact.limit());
    expect(exact.scroll()).toBe(0);
    const over = pause({ legend: () => 85 });
    over.press("ArrowDown", 4);
    expect(over.scroll()).toBe(1);
    expect(over.at(4).bottom).toBe(over.limit());
  });

  it("a scroll down to clear the legend keeps the row's whole height in sight (top not pushed past the edge)", () => {
    const s = pause({ textSize: 150 });
    s.press("ArrowDown", 6);
    expect(s.at(6).bottom).toBe(s.limit());
    expect(s.at(6).top).toBe(s.limit() - 72);
  });
});

// ---------------------------------------------------------------- 4. instant

/** Every source file under packages/app/src, and the page shell. */
function sources(): { path: string; text: string }[] {
  const root = join(import.meta.dirname, "..");
  const out: { path: string; text: string }[] = [];
  const walk = (dir: string): void => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|css|html)$/.test(n)) out.push({ path: p, text: readFileSync(p, "utf8") });
    }
  };
  walk(join(root, "src"));
  for (const n of readdirSync(root)) if (n.endsWith(".html")) out.push({ path: join(root, n), text: readFileSync(join(root, n), "utf8") });
  return out;
}

describe("4. instant: no smooth scrolling anywhere in packages/app/src", () => {
  it('no CSS scroll-behavior: smooth and no behavior: "smooth" in JS', () => {
    const files = sources();
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      expect(f.text, f.path).not.toMatch(/scroll-behavior\s*:\s*smooth/i);
      expect(f.text, f.path).not.toMatch(/behavior\s*:\s*["'`]smooth["'`]/);
      expect(f.text, f.path).not.toMatch(/["']scroll-behavior["']\s*,\s*["']smooth/);
      expect(f.text, f.path).not.toMatch(/scrollBehavior\s*=\s*["'`]smooth/);
    }
  });

  it("the scroll is done when the key's handler returns: no frame or timer is needed to finish it", () => {
    const s = pause();
    const g = globalThis as unknown as Record<string, unknown>;
    const w = window as unknown as Record<string, unknown>;
    const raf = g["requestAnimationFrame"];
    const st = w["setTimeout"];
    const later: unknown[] = [];
    g["requestAnimationFrame"] = (f: unknown): number => later.push(f);
    w["setTimeout"] = (f: unknown): number => later.push(f);
    try {
      s.press("ArrowDown", 6);
      expect(s.at(6).bottom).toBe(s.limit());
      for (const f of later) if (typeof f === "function") (f as (t: number) => void)(0);
      expect(s.at(6).bottom, "and nothing scheduled moves it afterwards").toBe(s.limit());
    } finally {
      g["requestAnimationFrame"] = raf;
      w["setTimeout"] = st;
    }
  });
});

// ---------------------------------------------------------------- 5. hover never scrolls

describe("5. hover never scrolls, and neither does a render no key asked for", () => {
  it("pause sheet: mouseenter (and mousemove) on the half-hidden Controls row moves the highlight, not the sheet", () => {
    const s = pause();
    const row = buttonsOf(s.h.panel)[5];
    if (row === undefined) throw new Error("no row 6");
    expect(s.at(5).bottom).toBeGreaterThan(s.limit());
    row.fire("mouseenter");
    row.fire("mousemove", { movementX: 4, movementY: 2 });
    row.fire("pointermove", { movementX: 4, movementY: 2 });
    expect(s.hl()).toBe(5);
    expect(s.scroll()).toBe(0);
    s.h.call("render");
    s.h.call("render");
    expect(s.scroll(), "later builds no key asked for").toBe(0);
  });

  it("Play type: hover onto a row under the legend after a key scrolled, then a rebuild: scrollTop stays", () => {
    const s = playType();
    s.press("ArrowDown", 3);
    const after = s.scroll();
    const target = [4, 5, 6].find((i) => s.at(i).bottom > s.limit());
    if (target === undefined) throw new Error("no row under the legend");
    // The pointer really moves onto the row (after a key, a bare mouseenter from rows sliding under a
    // resting cursor is ignored by the App; either way nothing may scroll).
    buttonsOf(s.h.panel)[target]?.fire("mouseenter");
    expect(s.scroll()).toBe(after);
    buttonsOf(s.h.panel)[target]?.fire("pointermove", { movementX: 2, movementY: 3 });
    buttonsOf(s.h.panel)[target]?.fire("mouseenter");
    expect(s.hl()).toBe(target);
    expect(s.scroll()).toBe(after);
    s.h.call("render");
    expect(s.scroll()).toBe(after);
  });

  it("card grid: mouseenter on a card under the legend moves the highlight, not the panel", () => {
    const s = formationCards();
    const card = s.h.panel.querySelectorAll(".cards .play-card")[3];
    if (card === undefined) throw new Error("no card 4");
    expect(s.at(3).bottom).toBeGreaterThan(s.limit());
    card.fire("pointermove", { movementX: 2, movementY: 3 });
    card.fire("mouseenter");
    expect(s.hl()).toBe(3);
    expect(s.scroll()).toBe(0);
    s.h.call("render");
    expect(s.scroll()).toBe(0);
  });

  it("pause sheet: a key that picks nothing (T, no row) then a hover onto the half-hidden row: the next build doesn't scroll", () => {
    const s = pause();
    s.press("t"); // reaches pick, which finds no row and builds nothing
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    const row = buttonsOf(s.h.panel)[5];
    if (row === undefined) throw new Error("no row 6");
    expect(s.at(5).bottom).toBeGreaterThan(s.limit());
    row.fire("mouseenter"); // a resting pointer after a key takes nothing...
    row.fire("pointermove", { movementX: 3, movementY: 1 }); // ...a moving one does
    expect(s.hl()).toBe(5);
    expect(s.scroll()).toBe(0);
    s.h.call("render");
    expect(s.scroll(), "a build no key asked for, after the hover").toBe(0);
  });

  it("main menu: a moving pointer onto the half-hidden 4th row takes the highlight; the menu doesn't scroll", () => {
    const s = mainMenu();
    // Five rows since docs/specs/m4-franchise-screens.md F1 added 3 Franchise; the 4th is still half hidden.
    expect(buttonsOf(s.g.scroller)).toHaveLength(5);
    expect(s.at(3).bottom).toBeGreaterThan(600);
    buttonsOf(s.g.scroller)[3]?.fire("pointermove", { movementX: 3, movementY: 1 });
    expect(s.hl()).toBe(3);
    expect(s.scroll()).toBe(0);
    s.h.call("render");
    expect(s.scroll()).toBe(0);
  });
});

// ---------------------------------------------------------------- 6'. a screen that opens starts at the top

// DESIGN.md hud.legend (revised): "A screen that opens starts at the top, then shows its selected
// row clear of the legend the same way." The pause sheet, its sheets and the calling screen share
// one scroller (the panel), so a kept scroll would open the next screen part way down.
describe("6'. a screen that opens starts at scrollTop 0, then reveals its selected row only if it is hidden there", () => {
  it("Play type built with the highlight on row 7 (below the window): the smallest scroll from the top", () => {
    const s = playType({ highlight: 6 });
    fullyClear(s, 6);
    expect(s.at(6).bottom).toBe(s.limit());
    // From 0: row 7's bottom was at 64 + 300 + 6 * 56 + 48 = 748, so the scroll is 748 - 548.
    expect(s.scroll()).toBe(200);
  });

  it("Enter on Controls in a scrolled pause sheet opens Controls from the top: its Back row (under the key table) just clear", () => {
    const s = pause();
    s.press("ArrowDown", 5);
    expect(s.scroll()).toBe(24);
    s.press("Enter");
    expect(topId(s.h.app)).toBe("controls");
    expect(s.hl()).toBe(0);
    // Controls' key table (n lines of 36 px, header included) starts 180 px in; the Back row (the
    // selected row) follows 16 px under it. At scrollTop 0 its bottom is 64 + 180 + 36n + 16 + 48:
    // below the legend's top, so the reveal from 0 brings it just clear. Kept from the sheet (24) it
    // would not be.
    const n = linesOf(s.h.panel).length;
    const bottomAt0 = PORT.top + 180 + n * LINE_H + 16 + 48;
    expect(bottomAt0, "Back is hidden at scrollTop 0").toBeGreaterThan(s.limit());
    fullyClear(s, 0);
    expect(s.at(0).bottom).toBe(s.limit());
    expect(s.scroll()).toBe(bottomAt0 - s.limit());
  });

  it("Back from a scrolled Controls lands on the pause sheet's Controls row: from the top, just clear of the legend", () => {
    const s = pause();
    s.press("ArrowDown", 6); // Quit: the sheet scrolls to 80
    s.press("ArrowUp"); // Controls, in sight: still 80
    expect(s.scroll()).toBe(80);
    s.press("Enter");
    expect(topId(s.h.app)).toBe("controls");
    s.h.panel.scrollTop = 10_000; // the wheel, on Controls
    s.press("Escape");
    expect(topId(s.h.app)).toBe("pause");
    expect(s.hl()).toBe(5);
    fullyClear(s, 5);
    // Controls is hidden at 0 (its bottom at 572): the smallest scroll from the top is 24, not the 80 the sheet had.
    expect(s.at(5).bottom).toBe(s.limit());
    expect(s.scroll()).toBe(24);
  });

  it("in a game, Esc from the scrolled Play type menu opens the pause sheet at scrollTop 0, Resume in sight", () => {
    const s = playType();
    s.press("ArrowDown", 6);
    expect(s.scroll()).toBeGreaterThan(0);
    s.press("Escape");
    expect(topId(s.h.app)).toBe("pause");
    expect(buttonsOf(s.h.panel)).toHaveLength(7);
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    fullyClear(s, 0);
  });

  it("at 150% text, Esc from Play type scrolled to the bottom opens the pause sheet at scrollTop 0 with Resume fully visible", () => {
    const s = inGame({ textSize: 150 });
    s.press("ArrowDown", 6);
    s.h.panel.scrollTop = 10_000;
    expect(s.scroll()).toBeGreaterThan(0);
    s.press("Escape");
    expect(topId(s.h.app)).toBe("pause");
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    fullyClear(s, 0);
  });

  it("Resume from the pause sheet back to a calling screen that was scrolled: it opens at scrollTop 0, the situation line in sight", () => {
    const s = playType();
    s.press("ArrowDown", 6);
    expect(s.scroll()).toBe(200);
    s.press("Escape");
    expect(topId(s.h.app)).toBe("pause");
    s.press("Enter"); // Resume
    expect(topId(s.h.app)).toBe("game");
    expect(s.h.panel.querySelector(".crumbs")?.textContent).toBe("Play type");
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    fullyClear(s, 0);
  });

  it("the same at 150% text, where row 1 is under the legend at 0: the reveal from 0 is the smallest (59 px), not the kept scroll", () => {
    const s = inGame({ textSize: 150 });
    s.press("ArrowDown", 6);
    expect(s.scroll()).toBeGreaterThan(59);
    s.press("Escape");
    s.press("Enter"); // Resume
    expect(topId(s.h.app)).toBe("game");
    expect(s.hl()).toBe(0);
    // Row 1 at 0: 64 + 450 to 586, under the 73 px legend (top 527).
    expect(s.at(0).bottom).toBe(s.limit());
    expect(s.scroll()).toBe(586 - 527);
  });
});

// ---------------------------------------------------------------- 7. the legend's real height

describe("7. the clearance is the legend's height now; a legend in the flow gives none", () => {
  it("pause sheet: the legend grows from 52 to 73 px at 150% text between two builds; the next keys clear the taller one", () => {
    const s = pause();
    s.press("ArrowDown", 5);
    expect(s.at(5).bottom).toBe(PORT_BOTTOM - LEGEND.normal);
    // Settings: Text size 150%. The App rebuilds the sheet (no key): no scroll.
    (s.h.app["settings"] as { textSize: number }).textSize = 150;
    const kept = s.scroll();
    s.h.call("render");
    expect(s.scroll()).toBe(kept);
    s.press("ArrowUp");
    expect(s.hl()).toBe(4);
    fullyClear(s, 4);
    expect(s.at(4).bottom, "Settings, below the window at 150%: just clear of the 73 px legend").toBe(PORT_BOTTOM - LEGEND.large);
    s.press("ArrowDown");
    expect(s.at(5).bottom).toBe(PORT_BOTTOM - LEGEND.large);
  });

  it("Play type: the legend wraps from 52 to 73 px between two builds (same text size); the next key clears 73", () => {
    let legend = LEGEND.normal;
    const s = playType({ legend: () => legend });
    s.press("ArrowDown", 4);
    expect(s.at(4).bottom).toBe(PORT_BOTTOM - LEGEND.normal);
    legend = LEGEND.large;
    s.h.call("render");
    s.press("ArrowDown");
    expect(s.at(5).bottom).toBe(PORT_BOTTOM - LEGEND.large);
  });

  it("Play type: two builds with different legends put the same row at different heights", () => {
    const short = playType({ legend: () => LEGEND.normal });
    short.press("ArrowDown", 6);
    expect(short.at(6).bottom).toBe(600 - LEGEND.normal);
    const tall = playType({ legend: () => LEGEND.large });
    tall.press("ArrowDown", 6);
    expect(tall.at(6).bottom).toBe(600 - LEGEND.large);
  });

  it("main menu in menu mode: the legend is in the flow, so Down to the 4th row scrolls it to the window's bottom, not above a legend", () => {
    const s = mainMenu();
    s.press("ArrowDown", 2);
    expect(s.scroll(), "row 3 is in sight").toBe(0);
    s.press("ArrowDown");
    expect(s.hl()).toBe(3);
    expect(s.at(3).bottom).toBe(600);
  });
});

// ---------------------------------------------------------------- 8. every key that reaches pick reveals

describe("8. a key that reaches pick reveals: an off row's key or a number with no row sends the highlight to row 1, which goes to the top, then is revealed from there", () => {
  // At 150% text the Play type menu runs 1099 px: scrolled to its last row, row 1 is above the edge.
  const scrolledPlayType = (): Scene => {
    const s = inGame({ textSize: 150 });
    s.press("ArrowDown", 6);
    expect(s.hl()).toBe(6);
    expect(s.at(0).bottom, "row 1 above the edge").toBeLessThan(PORT.top);
    return s;
  };

  it("2 (Kick, off on this down): the highlight goes to row 1 (Formation), its top on the scrollport top", () => {
    const s = scrolledPlayType();
    expect(labelOf(s, 1)).toContain("Kick");
    expect(buttonsOf(s.h.panel)[1]?.has("off")).toBe(true);
    s.press("2");
    expect(s.h.panel.querySelector(".crumbs")?.textContent, "still Play type").toBe("Play type");
    expect(s.hl()).toBe(0);
    expect(labelOf(s, 0)).toContain("Formation");
    // Criterion 10: scrollTop 0 first; at 150% row 1 is under the 73 px legend there (64 + 450 to
    // 586, the legend's top at 527), so the reveal from 0 scrolls it just clear.
    expect(s.at(0).bottom).toBe(s.limit());
    expect(s.scroll()).toBe(586 - 527);
  });

  it("6 and 7 (numbers with no row): the same", () => {
    for (const k of ["6", "7"]) {
      const s = scrolledPlayType();
      expect(buttonsOf(s.h.panel).some((b) => b.attrs.get("data-key") === k), `no row ${k}`).toBe(false);
      s.press(k);
      expect(s.h.panel.querySelector(".crumbs")?.textContent).toBe("Play type");
      expect(s.hl()).toBe(0);
      expect(s.at(0).bottom, k).toBe(s.limit());
      expect(s.scroll(), k).toBe(586 - 527);
    }
  });
});

// ---------------------------------------------------------------- 9. the roster

/**
 * The roster (pregame, Your roster), in menu mode: #main-menu is the scroller (600 px) and its
 * legend sits in the flow. The title takes 120 px; the table's header line and one 36 px line per
 * player follow, then the rows. Lines 1 to 12 are in sight at the top.
 */
function roster(): Scene & { sel(): number; line(p: number): Box; players: number } {
  const g0 = simGames(1)[0] as ReturnType<typeof simGames>[number];
  const h = appHarness({ matchup: g0.matchup, human: g0.human });
  const menu = (h.app["root"] as unknown as { menu: FakeEl }).menu;
  menu.setAttribute("class", "main-menu");
  menu.rect = { left: 0, top: 0, width: 1024, height: 600, right: 1024, bottom: 600 };
  menu.clientHeight = 600;
  const top = { id: "roster", team: g0.human, unit: "Offense", sel: 0 };
  Object.assign(h.app, {
    game: null,
    matchup: g0.matchup,
    human: g0.human,
    stack: [{ id: "title" }, { id: "pregame" }, top],
    client: { send: () => undefined },
    screenTrail: new FocusTrail(),
    menuArt: new FakeEl("canvas"),
    canvas2d: false,
    storage: true,
    hasSave: false,
    checking: false,
    saveFailed: false,
    menuShown: null,
    heroEnter: null,
    splashLoop: { running: false, run: () => undefined },
    menuEnter: null,
    pressed: null,
    hlShown: null,
    autoHighlight: false,
    highlight: 0,
  });
  const g: Geo = { scroller: menu, port: { top: 0, height: 600 }, lay: () => ({ rowsAt: 120, pitch: 56, rowH: 48, card: { cols: 1, h: 0, gap: 0 }, footGap: 12 }), legend: () => LEGEND.normal };
  clampScroll(g);
  geo = g;
  h.call("render");
  const s = scene(h, g, false);
  const players = linesOf(menu).length - 1;
  return {
    ...s,
    players,
    sel: () => top.sel,
    line: (p: number): Box => {
      geo = g;
      const tr = linesOf(menu)[p + 1];
      if (tr === undefined) throw new Error(`no line ${p}`);
      return tr.getBoundingClientRect();
    },
  };
}

describe("9. the roster: Up and Down move the selected player's line, which scrolls clear; lines in sight don't scroll", () => {
  it("Down through the lines in sight never scrolls; Down to the 13th scrolls it just to the bottom edge", () => {
    const r = roster();
    expect(r.players, "a roster long enough to scroll").toBeGreaterThan(14);
    expect(r.g.scroller.querySelector(".roster .sel")).not.toBeNull();
    for (let p = 1; p <= 11; p++) {
      r.press("ArrowDown");
      expect(r.sel()).toBe(p);
      expect(r.scroll(), `line ${p + 1}`).toBe(0);
    }
    r.press("ArrowDown");
    expect(r.sel()).toBe(12);
    // The selected line is the one the App marks .sel.
    expect(r.g.scroller.querySelector(".roster .sel")).toBe(linesOf(r.g.scroller)[13]);
    expect(r.line(12).bottom, "just clear: on the scroller's bottom (the legend is in the flow)").toBe(600);
    expect(r.scroll()).toBe(24);
  });

  it("Up from the first line wraps to the last, below the window: it scrolls clear; Up through lines in sight then moves nothing", () => {
    const r = roster();
    r.press("ArrowUp");
    const last = r.players - 1;
    expect(r.sel()).toBe(last);
    expect(r.line(last).bottom).toBe(600);
    const after = r.scroll();
    expect(after).toBeGreaterThan(0);
    r.press("ArrowUp", 3);
    expect(r.scroll()).toBe(after);
  });

  it("Down from the last line wraps to the first, above the edge: the roster goes back to scrollTop 0 (the table header shows)", () => {
    const r = roster();
    r.press("ArrowUp"); // to the last line, scrolled
    r.g.scroller.scrollTop = 10_000; // the wheel, to the bottom of the menu
    expect(r.line(0).bottom).toBeLessThan(0);
    r.press("ArrowDown");
    expect(r.sel()).toBe(0);
    expect(r.scroll()).toBe(0);
    expect(r.line(0).top, "the first line under the table header").toBe(120 + LINE_H);
  });

  it("a rebuild no key asked for leaves the roster's scroll alone", () => {
    const r = roster();
    r.press("ArrowUp");
    const after = r.scroll();
    r.h.call("render");
    expect(r.scroll()).toBe(after);
  });
});

// ---------------------------------------------------------------- 10. the first item goes to the top

describe("10. selecting the first item sets scrollTop 0, then reveals it the usual way", () => {
  it("pause sheet at 150% text: Up to Resume from a scrolled sheet goes to scrollTop 0 (the title shows), Resume in sight", () => {
    const s = pause({ textSize: 150 });
    s.press("ArrowDown");
    s.h.panel.scrollTop = 10_000;
    expect(s.at(0).bottom, "Resume wholly above the edge").toBeLessThan(PORT.top);
    s.press("ArrowUp");
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    fullyClear(s, 0);
  });

  it("Play type at 100%: Up to row 1 from a scrolled menu goes to scrollTop 0", () => {
    const s = playType();
    s.press("ArrowDown", 6);
    expect(s.scroll()).toBe(200);
    s.press("ArrowUp", 6);
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
  });

  it("Play type at 150%: Up to row 1 goes to the top, then scrolls just clear of the legend from there", () => {
    const s = inGame({ textSize: 150 });
    s.press("ArrowDown", 6);
    s.press("ArrowUp", 6);
    expect(s.hl()).toBe(0);
    expect(s.at(0).bottom).toBe(s.limit());
    expect(s.scroll()).toBe(586 - 527);
  });

  it("card grid: Right from Back wraps to the first card: scrollTop 0", () => {
    const s = formationCards();
    s.press("ArrowLeft"); // to Back, scrolled
    expect(s.scroll()).toBeGreaterThan(0);
    s.press("ArrowRight");
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
    fullyClear(s, 0);
  });

  it("roster: switching the unit (1) puts the selection on the first line of the new unit: scrollTop 0", () => {
    const r = roster();
    r.press("ArrowUp"); // to the last line, scrolled
    expect(r.scroll()).toBeGreaterThan(0);
    r.press("1");
    const top = (r.h.app["stack"] as { id: string; unit?: string; sel?: number }[]).at(-1);
    expect(top?.unit).not.toBe("Offense");
    expect(top?.sel).toBe(0);
    expect(r.scroll()).toBe(0);
  });

  it("main menu: Up back to the first row goes to scrollTop 0", () => {
    const s = mainMenu();
    s.press("ArrowDown", 3);
    expect(s.scroll()).toBeGreaterThan(0);
    s.press("ArrowUp", 3);
    expect(s.hl()).toBe(0);
    expect(s.scroll()).toBe(0);
  });
});
