// The selected row stays in sight (DESIGN.md hud.legend): at 1024x600 the pause sheet runs taller
// than its scroller, so a key that moves the highlight to a row off screen or under the sticky
// legend scrolls that row fully clear of the legend, by the smallest scroll that does it. A menu
// built with a highlight does the same. Hover never scrolls. The rows, the keys and render are the
// App's own; the fake DOM has no layout, so the panel's placeHighlights step (the last layout read
// before the reveal) is replaced here by a layout that puts each row where a browser would.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { DecisionRequest } from "../src/engine/types";
import { openMenu } from "../src/ui/menu";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGames } from "./sim-games";

beforeAll(() => installFakeDom(1024, 600));

const key = (k: string): KeyboardEvent => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }) as unknown as KeyboardEvent;

// Measured at 1024x600: the panel under the 64 px top bar, 536 px of scrollport, a 73 px legend.
const PORT = { top: 64, height: 536 };
const LEGEND = 73;
// The pause sheet's rows in content px from the panel's top (title and score above them).
const ROW = { first: 196, pitch: 52, height: 48 };
const LIMIT = PORT.top + PORT.height - LEGEND;

interface Probe {
  readonly h: ReturnType<typeof appHarness>;
  readonly reads: { sticky: boolean };
  rows(): FakeEl[];
  rowBox(i: number): { top: number; bottom: number };
  /** The roster's player line i (under its header line), in window px. */
  lineBox(i: number): { top: number; bottom: number };
  plateBox(): { top: number; bottom: number };
}

// The roster: its header line, then one 28 px line per player every 30 px.
const LINE = { first: 120, pitch: 30, height: 28 };
// The calling screen's situation line, near the panel's top.
const PLATE = { top: 24, height: 40 };

/**
 * The pause sheet over a calling screen (the first offense call). `top`: the overlay on the calling
 * screen (the pause sheet by default; null for the calling screen itself; or a roster).
 */
function pauseSheet(o: { highlight?: number; sticky?: boolean; legend?: number; top?: Record<string, unknown> | null } = {}): Probe {
  const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
  const h = appHarness({ matchup: g.matchup, human: g.human, events: [...g.events] });
  const req = g.requests.find((r) => r.kind === "offenseCall") as DecisionRequest;
  h.game["request"] = req;
  h.game["menu"] = openMenu(req);
  const reads = { sticky: o.sticky ?? true };
  const panel = h.panel;
  const rows = (): FakeEl[] => panel.all().filter((e) => e.tagName === "button" && e.attrs.has("data-i"));
  const at = (i: number): { top: number; bottom: number } => {
    const top = PORT.top + ROW.first + i * ROW.pitch - panel.scrollTop;
    return { top, bottom: top + ROW.height };
  };
  const line = (i: number): { top: number; bottom: number } => {
    const top = PORT.top + LINE.first + (i + 1) * LINE.pitch - panel.scrollTop;
    return { top, bottom: top + LINE.height };
  };
  const plate = (): { top: number; bottom: number } => ({ top: PORT.top + PLATE.top - panel.scrollTop, bottom: PORT.top + PLATE.top + PLATE.height - panel.scrollTop });
  // A browser's layout of the fresh build: every row, the legend and the scrollport.
  const layout = (): void => {
    panel.rect = { left: 0, top: PORT.top, width: 1024, height: PORT.height, right: 1024, bottom: PORT.top + PORT.height };
    panel.clientHeight = PORT.height;
    for (const b of rows()) {
      const i = Number(b.attrs.get("data-i"));
      b.getBoundingClientRect = () => ({ left: 24, width: 600, right: 624, height: ROW.height, ...at(i) });
    }
    const table = panel.querySelector(".roster");
    table?.elements.forEach((tr, j) => (tr.getBoundingClientRect = () => ({ left: 24, width: 600, right: 624, height: LINE.height, ...line(j - 1) })));
    const foot = panel.querySelector(".panel-foot");
    if (foot === null) throw new Error("no legend");
    foot.style["position"] = reads.sticky ? "sticky" : "static";
    const legend = o.legend ?? LEGEND;
    foot.rect = { left: 0, top: PORT.top + PORT.height - legend, width: 1024, height: legend, right: 1024, bottom: PORT.top + PORT.height };
  };
  (document as unknown as Record<string, unknown>)["documentElement"] = new FakeEl("html");
  Object.assign(h.app, {
    client: { send: () => undefined },
    screenTrail: { open: () => undefined, close: () => 0 },
    animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined },
    // Parts of render that draw things this test doesn't read (the top bar, the field, the board).
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    renderStatus: () => undefined,
    fitBoard: () => undefined,
    fitTracker: () => undefined,
    placeOverlays: () => undefined,
    placeCallingCard: () => undefined,
    updatePreview: () => undefined,
    placeHighlights: layout,
    bugShown: null,
    sheetShown: null,
    hlShown: null,
    menuEnter: null,
    pressed: null,
    pointerAt: null,
    highlight: o.highlight ?? 0,
  });
  const top = o.top === undefined ? { id: "pause" } : o.top;
  if (top !== null) (h.app["stack"] as unknown[]).push(top);
  h.call("render");
  return { h, reads, rows, rowBox: at, lineBox: line, plateBox: plate };
}

describe("selection scroll: the keyboard's row comes fully clear of the sticky legend", () => {
  it("the pause sheet has 7 rows and the last ones start under the legend at 1024x600", () => {
    const p = pauseSheet();
    expect(p.rows()).toHaveLength(7);
    expect(p.rowBox(6).top).toBeGreaterThan(LIMIT);
    expect(p.h.panel.scrollTop, "row 1 is in sight: the build moves nothing").toBe(0);
  });

  it("Down to a visible row moves nothing; Down to Quit to main menu scrolls it just clear of the legend", () => {
    const p = pauseSheet();
    const scrolls: number[] = [];
    for (let n = 0; n < 6; n++) {
      p.h.call("onKey", key("ArrowDown"));
      scrolls.push(p.h.panel.scrollTop);
      const i = p.h.app["highlight"] as number;
      const box = p.rowBox(i);
      expect(box.top, `row ${i} below the top`).toBeGreaterThanOrEqual(PORT.top);
      expect(box.bottom, `row ${i} above the legend`).toBeLessThanOrEqual(LIMIT);
    }
    expect(p.h.app["highlight"]).toBe(6);
    expect(p.rows().find((b) => b.attrs.get("data-i") === "6")?.textContent).toContain("Quit");
    // Rows 2 to 5 were in sight: no scroll. Rows 6 and 7 each scroll by just what clears them.
    expect(scrolls.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(p.rowBox(6).bottom, "the smallest scroll: the row's bottom on the legend's top").toBe(LIMIT);
    expect(p.h.panel.style["--legend-clear"]).toBe(`${LEGEND}px`);
    // Up to a row that is still in sight moves nothing.
    const before = p.h.panel.scrollTop;
    p.h.call("onKey", key("ArrowUp"));
    expect(p.h.panel.scrollTop).toBe(before);
  });

  it("Up to a row above the scrollport scrolls it back to the top edge, no further", () => {
    const p = pauseSheet();
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowDown"));
    // The wheel took row 6 above the top edge (its top at 20 px).
    p.h.panel.scrollTop = 500;
    expect(p.rowBox(5).top).toBeLessThan(PORT.top);
    p.h.call("onKey", key("ArrowUp"));
    expect(p.rowBox(5).top).toBe(PORT.top);
  });

  it("a sheet built with its highlight off screen opens with that row clear of the legend", () => {
    const p = pauseSheet({ highlight: 6 });
    expect(p.rowBox(6).bottom).toBe(LIMIT);
  });

  it("hover never scrolls: not on mouseenter, not on the next build of the same screen", () => {
    const p = pauseSheet();
    const row5 = p.rows().find((b) => b.attrs.get("data-i") === "5");
    if (row5 === undefined) throw new Error("no row 6");
    // Row 6 shows a strip above the legend; the pointer enters it there.
    expect(p.rowBox(5).top).toBeLessThan(LIMIT);
    expect(p.rowBox(5).bottom).toBeGreaterThan(LIMIT);
    row5.fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(5);
    expect(p.h.panel.scrollTop).toBe(0);
    p.h.call("render");
    expect(p.h.panel.scrollTop, "a rebuild that no key asked for").toBe(0);
    // The keyboard takes over from there: Down scrolls row 7 clear.
    p.h.call("onKey", key("ArrowDown"));
    expect(p.rowBox(6).bottom).toBe(LIMIT);
  });

  it("with no sticky legend (the main menu's sits in the flow) the clearance is 0", () => {
    const p = pauseSheet({ sticky: false });
    expect(p.h.panel.style["--legend-clear"]).toBe("0px");
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowDown"));
    expect(p.rowBox(6).bottom).toBe(PORT.top + PORT.height);
  });

  it("the scroller's scroll-padding-bottom is the measured legend height (styles.css)", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const overlay = /(^|\n)\.overlay \{([^}]*)\}/.exec(css)?.[2] ?? "";
    expect(overlay).toMatch(/scroll-padding-bottom:\s*var\(--legend-clear,\s*0px\)/);
    expect(css).not.toMatch(/scroll-behavior:\s*smooth/);
  });
  it("a screen that opens starts at the top: pause scrolled to Quit, Esc, the calling screen's situation line in full", () => {
    const p = pauseSheet();
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowDown"));
    expect(p.h.panel.scrollTop).toBeGreaterThan(0);
    p.h.call("onKey", key("Escape"));
    expect((p.h.app["stack"] as { id: string }[]).map((x) => x.id)).toEqual(["game"]);
    expect(p.h.panel.querySelector(".situation-plate"), "the calling screen is built").not.toBeNull();
    expect(p.h.panel.scrollTop).toBe(0);
    expect(p.plateBox().top, "the situation line is not cut off at the top").toBeGreaterThanOrEqual(PORT.top);
  });

  it.each([
    ["an off row's key", (rows: FakeEl[]): string | undefined => rows.find((b) => b.has("off"))?.attrs.get("data-key")],
    ["a number with no row", (rows: FakeEl[]): string | undefined => ["1", "2", "3", "4", "5", "6", "7"].find((k) => !rows.some((b) => b.attrs.get("data-key") === k))],
  ])("%s on the calling screen sends the highlight to row 1 and scrolls to the top", (_, pickKey) => {
    const p = pauseSheet({ top: null });
    const menu = p.h.game["menu"];
    const k = pickKey(p.rows());
    if (k === undefined) throw new Error("no such key on this screen");
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowDown"));
    expect(p.h.app["highlight"]).toBe(6);
    // The wheel took the panel down until row 1 sits above the top edge.
    p.h.panel.scrollTop = 300;
    expect(p.rowBox(0).top).toBeLessThan(PORT.top);
    p.h.call("onKey", key(k));
    expect(p.h.game["menu"], "the same screen").toBe(menu);
    expect(p.h.app["highlight"]).toBe(0);
    // The first row: the panel's top, so what sits above row 1 (situation line, breadcrumb) shows.
    expect(p.h.panel.scrollTop).toBe(0);
  });

  it("the roster: Down past the legend scrolls the selected player's line just clear of it", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const p = pauseSheet({ top: { id: "roster", team: g.human, unit: "Offense", sel: 0 } });
    const table = p.h.panel.querySelector(".roster");
    if (table === null) throw new Error("no roster");
    const players = table.elements.length - 1;
    // The first line whose bottom is past the legend's top.
    const past = [...Array(players).keys()].find((i) => p.lineBox(i).bottom > LIMIT);
    if (past === undefined) throw new Error("the roster fits");
    for (let k = 0; k < past - 1; k++) p.h.call("onKey", key("ArrowDown"));
    expect(p.h.panel.scrollTop, "lines in sight move nothing").toBe(0);
    p.h.call("onKey", key("ArrowDown"));
    const sel = p.h.panel.querySelector(".roster .sel");
    expect(sel, "the selected line").toBe(p.h.panel.querySelector(".roster")?.elements[past + 1]);
    expect(p.lineBox(past).bottom).toBe(LIMIT);
  });

  it("after a key, rows sliding under a resting pointer don't take the highlight; a real pointer move does", () => {
    const p = pauseSheet();
    const row = (i: number): FakeEl => {
      const b = p.rows().find((x) => x.attrs.get("data-i") === String(i));
      if (b === undefined) throw new Error(`no row ${i + 1}`);
      return b;
    };
    const settings = p.rows().findIndex((b) => b.textContent.includes("Settings"));
    expect(settings, "a Settings row").toBeGreaterThan(0);
    // The mouse puts the highlight on Settings and rests there.
    row(settings).fire("pointermove", { movementX: 3, movementY: 2 });
    row(settings).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(settings);
    // The keys take it down to Quit; each reveal can slide another row under the still cursor.
    for (let n = settings; n < 6; n++) {
      p.h.call("onKey", key("ArrowDown"));
      const under = p.h.app["highlight"] as number;
      row(under - 1).fire("mouseenter");
      row(under - 1).fire("pointermove", { movementX: 0, movementY: 0 });
      expect(p.h.app["highlight"], "a resting pointer never takes it back").toBe(under);
    }
    expect(p.h.app["highlight"]).toBe(6);
    expect(p.rowBox(6).bottom).toBe(LIMIT);
    // The mouse really moves: hover works again, on the row under it and on the next one it enters.
    row(4).fire("pointermove", { movementX: 0, movementY: -4 });
    expect(p.h.app["highlight"]).toBe(4);
    row(3).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(3);
  });

  it("the play cards follow the same rule", () => {
    const p = pauseSheet({ top: null });
    p.h.call("onKey", key("1"));
    const cards = p.h.panel.all().filter((e) => e.has("play-card"));
    expect(cards.length, "a card screen").toBeGreaterThan(1);
    const card = (i: number): FakeEl => cards[i] as FakeEl;
    p.h.call("onKey", key("ArrowRight"));
    expect(p.h.app["highlight"]).toBe(1);
    card(0).fire("mouseenter");
    expect(p.h.app["highlight"], "a resting pointer").toBe(1);
    card(0).fire("pointermove", { movementX: 2, movementY: 0 });
    expect(p.h.app["highlight"], "a moving pointer").toBe(0);
    card(1).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(1);
  });
  it("a key that picks nothing leaves no reveal waiting: hover, then a build no key asked for, scrolls nothing", () => {
    const p = pauseSheet();
    const k = ["1", "2", "3", "4", "5", "6", "7", "T"].find((x) => !p.rows().some((b) => b.attrs.get("data-key") === x));
    if (k === undefined) throw new Error("every key has a row");
    p.h.call("onKey", key(k));
    expect((p.h.app["stack"] as { id: string }[]).at(-1)?.id, "still the pause sheet").toBe("pause");
    const row5 = p.rows().find((b) => b.attrs.get("data-i") === "5");
    if (row5 === undefined) throw new Error("no row 6");
    // The mouse moves onto row 6's strip above the legend.
    row5.fire("pointermove", { movementX: 0, movementY: 5 });
    expect(p.h.app["highlight"]).toBe(5);
    p.h.call("render");
    expect(p.h.panel.scrollTop, "hover never scrolls").toBe(0);
  });

  it("float noise in a box moves nothing", () => {
    // Row 5's bottom sits 0.0000001 px past the legend's top.
    const p = pauseSheet({ legend: PORT.top + PORT.height - (PORT.top + ROW.first + 4 * ROW.pitch + ROW.height) + 1e-7 });
    for (let n = 0; n < 4; n++) p.h.call("onKey", key("ArrowDown"));
    expect(p.h.app["highlight"]).toBe(4);
    expect(p.h.panel.scrollTop).toBe(0);
  });

  it("Up to the first row scrolls to the top, not just to the row", () => {
    const p = pauseSheet();
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowDown"));
    // The wheel took the panel further down, row 1 above the edge.
    p.h.panel.scrollTop = 400;
    for (let n = 0; n < 6; n++) p.h.call("onKey", key("ArrowUp"));
    expect(p.h.app["highlight"]).toBe(0);
    expect(p.h.panel.scrollTop).toBe(0);
  });

  it("the roster: a wrap to the last line scrolls it clear; a wrap back to the first scrolls to the top", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const p = pauseSheet({ top: { id: "roster", team: g.human, unit: "Offense", sel: 0 } });
    const players = (p.h.panel.querySelector(".roster")?.elements.length ?? 1) - 1;
    expect(p.lineBox(players - 1).bottom, "the last line starts under the legend").toBeGreaterThan(LIMIT);
    p.h.call("onKey", key("ArrowUp"));
    expect(p.lineBox(players - 1).bottom).toBe(LIMIT);
    p.h.call("onKey", key("ArrowDown"));
    expect((p.h.app["stack"] as { sel?: number }[]).at(-1)?.sel).toBe(0);
    expect(p.h.panel.scrollTop).toBe(0);
  });

  it("a device that reports 0 movement: after a key, a pointermove to a new place takes the highlight; one at the same place doesn't", () => {
    const p = pauseSheet();
    const row = (i: number): FakeEl => p.rows().find((x) => x.attrs.get("data-i") === String(i)) as FakeEl;
    const at = (x: number, y: number): Record<string, number> => ({ movementX: 0, movementY: 0, clientX: x, clientY: y });
    // The mouse comes to rest on row 2 (this device sends no movement, only places).
    row(1).fire("pointermove", at(300, 330));
    row(1).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(1);
    p.h.call("onKey", key("ArrowDown"));
    p.h.call("onKey", key("ArrowDown"));
    expect(p.h.app["highlight"]).toBe(3);
    // A row slides under the resting pointer: same place, no take.
    row(1).fire("mouseenter");
    row(1).fire("pointermove", at(300, 330));
    expect(p.h.app["highlight"]).toBe(3);
    // The pointer really moves, to row 5: it takes the highlight, and the next mouseenter hovers.
    row(4).fire("pointermove", at(300, 476));
    expect(p.h.app["highlight"]).toBe(4);
    row(5).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(5);
  });
});
