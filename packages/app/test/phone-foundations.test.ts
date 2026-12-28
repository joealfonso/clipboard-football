// Engineer's tests for the phone layout spec's chunk 1, Foundations (docs/specs/m2-phone-layout.md,
// Build order 1): the layout mode (PH1), desktop unchanged (PH2), no touch hover (PH14), input mode
// (PH15), system back (PH17), no traps (PH18), the safe areas this chunk adds (PH19, in part) and the
// hidden-tab freeze (PH21). The replay rebuild (PH22) waits on the scrubber's record (PR #4).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Animator } from "../src/ui/animator";
import { appEntry, entryNumber, SystemBack, type BackLevel, type HistoryLike } from "../src/ui/back";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { hoverAllowed, nextInputMode, type InputMode, type InputSignal } from "../src/ui/input";
import { boardLayout, callingCardBox, COLUMN_YARDS, layoutFor, layoutMode, MIN_HEIGHT, MIN_WIDTH, NO_INSETS, PHONE_MIN_S, PHONE_MIN_YARDS, playStage, shortScale, SHORT_SIDE, STACKED_MIN, VISIBLE_YARDS, type LayoutMode } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { INTRO, matchupIntro } from "../src/ui/intro";
import { NO_MOMENT, playMoment, type Moment } from "../src/ui/moments";
import { timeline, type Timeline } from "../src/ui/timeline";
import { COLOR } from "../src/ui/tokens";
import { readInsets, TOO_SMALL_DESKTOP_ONLY, TOO_SMALL_TEXT, tooSmallText } from "../src/ui/viewport";
import { uiDataOf } from "../src/engine/session";
import type { DecisionRequest } from "../src/engine/types";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { TOUCHDOWN } from "./fixtures";
import { simGames } from "./sim-games";
import { prepared } from "./support";

const appDir = join(import.meta.dirname, "..");
const root = join(appDir, "../..");
const html = readFileSync(join(appDir, "index.html"), "utf8");
const css = readFileSync(join(appDir, "src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const appSource = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");

// ---------------------------------------------------------------- a brace-aware CSS reader

interface Rule {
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
      else if (!head.startsWith("@")) {
        const decls: Record<string, string> = {};
        for (const d of body.split(";")) {
          const k = d.indexOf(":");
          if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).trim().replace(/\s+/g, " ");
        }
        out.push({ at, selectors: head.split(",").map((s) => s.trim()), decls });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
const rules = parseCss(css);
const topDecls = (selector: string): Record<string, string> => Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes(selector)).map((r) => r.decls));

// ================================================================ PH1 mode

const UPRIGHT: readonly (readonly [number, number])[] = [
  [320, 480],
  [360, 560],
  [360, 700],
  [375, 548],
  [390, 660],
  [390, 760],
  [412, 780],
  [430, 740],
  [430, 860],
  [673, 841],
];
const SIDEWAYS: readonly (readonly [number, number])[] = [
  [656, 300],
  [667, 330],
  [750, 360],
  [800, 280],
  [860, 330],
];

describe("PH1: layoutMode chooses by window size less the safe-area insets", () => {
  it("the floors are the spec's: desktop 800x536, stacked 320x480, the phone field 5.75 px per yard, 40 yards", () => {
    expect([MIN_WIDTH, MIN_HEIGHT]).toEqual([800, 536]);
    expect(STACKED_MIN).toEqual({ width: 320, height: 480 });
    expect(PHONE_MIN_S).toBe(5.75);
    expect(PHONE_MIN_YARDS).toBe(40);
    expect(SHORT_SIDE).toEqual({ min: 320, share: 0.42, max: 420, gap: 16 });
  });

  it.each(UPRIGHT)("%ix%i (upright phone) is stacked", (w, h) => {
    expect(layoutMode(w, h)).toBe("stacked");
    // Stacked's field is width-bound; at 320 it is already over the phone floor.
    expect(w / COLUMN_YARDS).toBeGreaterThanOrEqual(PHONE_MIN_S);
  });

  it.each(SIDEWAYS)("%ix%i (sideways phone) is short, its field at least 5.75 px per yard and 40 yards", (w, h) => {
    expect(layoutMode(w, h)).toBe("short");
    const s = shortScale(w, h);
    expect(s).toBeGreaterThanOrEqual(PHONE_MIN_S);
    expect(h / s).toBeGreaterThanOrEqual(PHONE_MIN_YARDS);
  });

  it.each([
    [800, 536, "desktop"],
    [799, 536, "short"],
    [800, 535, "short"],
    [768, 1024, "stacked"],
    [1024, 768, "desktop"],
    [1000, 500, "short"],
    [1280, 720, "desktop"],
    [1920, 1080, "desktop"],
  ] as const)("%ix%i is %s", (w, h, mode) => {
    expect(layoutMode(w, h)).toBe(mode);
  });

  it("desktop iff at least 800x536, at every size from 300 to 1100 by 20 (and the floors' neighbors)", () => {
    const sizes = [299, 319, 320, 321, 479, 480, 535, 536, 653, 654, 799, 800];
    for (let w = 300; w <= 1100; w += 20) sizes.push(w);
    for (const w of sizes)
      for (const h of sizes) {
        const m = layoutMode(w, h);
        expect(m === "desktop", `${w}x${h}`).toBe(w >= 800 && h >= 536);
        if (m === "desktop") continue;
        // Stacked iff height at least width and at least 320x480; short iff height under width and the short scale holds.
        expect(m === "stacked", `${w}x${h}`).toBe(h >= w && w >= 320 && h >= 480);
        expect(m === "short", `${w}x${h}`).toBe(h < w && shortScale(w, h) >= PHONE_MIN_S);
        expect(m === "tooSmall", `${w}x${h}`).toBe(!(h >= w && w >= 320 && h >= 480) && !(h < w && shortScale(w, h) >= PHONE_MIN_S));
      }
  });

  it("one pixel under the stacked floor is too small; so is a short window whose scale falls under 5.75 (PH27's floors)", () => {
    expect(layoutMode(319, 480)).toBe("tooSmall");
    expect(layoutMode(320, 479)).toBe("tooSmall");
    // The draft's 640x300 short floor gave 5.50 px per yard (art-director review 1).
    expect(shortScale(640, 300)).toBeCloseTo(5.5, 2);
    expect(layoutMode(640, 300)).toBe("tooSmall");
    // With the 320 px side column the short floor is 654 px wide.
    expect(layoutMode(654, 300)).toBe("short");
    expect(layoutMode(653, 300)).toBe("tooSmall");
    // The 40-yard raise needs a field at least 230 px tall.
    expect(layoutMode(800, 230)).toBe("short");
    expect(layoutMode(800, 229)).toBe("tooSmall");
  });

  it("short scale: min(height / 50, (width - side - 16) / 55.3), the side column clamp(320, 42%, 420), raised to 5.75 with 40 yards", () => {
    // 750x360: side 320 (42% is 315), height-bound at 7.2.
    expect(shortScale(750, 360)).toBeCloseTo(Math.min(360 / VISIBLE_YARDS, (750 - 320 - 16) / COLUMN_YARDS), 9);
    // 1000x500: side 420 (42% is 420).
    expect(shortScale(1000, 500)).toBeCloseTo(Math.min(10, (1000 - 420 - 16) / COLUMN_YARDS), 9);
    // 800x280: the height term is 5.6, so the scale is raised to 5.75 and the field shows about 49 yards.
    expect(shortScale(800, 280)).toBe(5.75);
    expect(280 / shortScale(800, 280)).toBeCloseTo(48.7, 1);
  });

  it("the insets come off the window first: a notched phone sideways, a home indicator upright, a desktop window pushed under", () => {
    // 844x390 less 47 px each side: 750x390 usable, short.
    expect(layoutMode(844, 390, { top: 0, right: 47, bottom: 21, left: 47 })).toBe("short");
    // 390x844 less 47 top and 34 bottom: still stacked.
    expect(layoutMode(390, 844, { top: 47, right: 0, bottom: 34, left: 0 })).toBe("stacked");
    // 320 wide with any side inset is under the stacked floor.
    expect(layoutMode(320, 600, { top: 0, right: 0, bottom: 0, left: 1 })).toBe("tooSmall");
    // 800x556 with a 21 px bottom inset is 800x535 usable: not desktop.
    expect(layoutMode(800, 556, { top: 0, right: 0, bottom: 21, left: 0 })).toBe("short");
    expect(layoutMode(800, 556, NO_INSETS)).toBe("desktop");
  });

  it("the too-small words: the spec's new copy under the floors; stacked and short keep today's words until their screens are built", () => {
    expect(TOO_SMALL_TEXT).toBe("This window is too small for the field. Make it larger, or turn your phone.");
    expect(tooSmallText("tooSmall")).toBe(TOO_SMALL_TEXT);
    for (const m of ["stacked", "short", "desktop"] as const satisfies readonly LayoutMode[]) expect(tooSmallText(m)).toBe(TOO_SMALL_DESKTOP_ONLY);
    // index.html ships today's words (the first paint, before the app measures the window).
    expect(html).toContain(`<p>${TOO_SMALL_DESKTOP_ONLY}</p>`);
  });

  // Chunk 2 (stacked game screens) changed this pin: stacked has its screens now. Chunk 3 (short game
  // screens) changed it again: short has its screens too, so only the windows under the floors show
  // the too-small screen. Decision 15 (2026-12-08; PH27, PH38, PH40) changed it again: the mode is
  // run on the layout window (the window itself unless it is drawn at a scale), and the too-small
  // words name turning only when the turned window would play.
  it("the App shows the too-small screen for every mode but desktop, stacked and short, with the mode's words", () => {
    expect(appSource).toMatch(/const win = this\.layoutWindow\(\);\n\s*this\.fitNow = win;/);
    expect(appSource).toMatch(/this\.layoutModeNow = layoutMode\(win\.width, win\.height, insets\)/);
    expect(appSource).toMatch(/this\.layoutNow = this\.phoneGeo !== null \? stackedLayout\(this\.phoneGeo, [^)]*\) : this\.shortGeo !== null \? shortLayout\(this\.shortGeo, [^)]*\) : this\.layoutModeNow === "desktop" \? l : \{ \.\.\.l, tooSmall: true \}/);
    expect(appSource).toMatch(/words\.textContent = tooSmallText\(this\.layoutModeNow, turnWouldPlay\(win\.window\.width, win\.window\.height\)\)/);
  });
});

// ================================================================ PH2 desktop unchanged

describe("PH2: desktop windows get exactly today's layout", () => {
  // Today's values, taken from layoutFor, playStage, boardLayout and callingCardBox at m2/phone-layout
  // 5d9e19a, before this chunk (test/phone-desktop.golden.json).
  const golden = JSON.parse(readFileSync(join(appDir, "test/phone-desktop.golden.json"), "utf8")) as Record<string, { layout: unknown; stage: unknown[]; board: unknown[][]; card: unknown }>;
  const sizes = [
    [800, 536],
    [1024, 600],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ] as const;

  it("the golden file covers the spec's five windows", () => {
    expect(Object.keys(golden).sort()).toEqual(sizes.map(([w, h]) => `${w}x${h}`).sort());
  });

  it.each(sizes)("%ix%i: desktop mode; layoutFor, playStage, boardLayout and callingCardBox equal the golden values", (w, h) => {
    expect(layoutMode(w, h)).toBe("desktop");
    const want = golden[`${w}x${h}`];
    if (want === undefined) throw new Error("no golden");
    const l = layoutFor(w, h, TEMPLATES.field);
    expect(l).toEqual(want.layout);
    expect([1, 1.25, 1.5, 2].map((ts) => playStage(l, ts))).toEqual(want.stage);
    expect([1, 1.25, 1.5].map((ts) => [0, 120].map((lp) => boardLayout({ width: w, height: h }, ts, lp)))).toEqual(want.board);
    expect(callingCardBox({ left: Math.round(w / 2), top: 200, width: 420 }, h - 80, h)).toEqual(want.card);
  });
});

// ================================================================ PH14 and PH15 input mode

const touchDown: InputSignal = { type: "pointerdown", pointerType: "touch" };
const keyPress = (key: string, mod: Partial<Record<"ctrlKey" | "metaKey" | "altKey", boolean>> = {}): InputSignal => ({ type: "keydown", key, ctrlKey: false, metaKey: false, altKey: false, ...mod });

describe("PH15: the input mode follows the last input, never the layout", () => {
  it("a touch press sets touch; a key without a modifier, or a mouse pointer's move, sets keys", () => {
    expect(nextInputMode("keys", touchDown)).toBe("touch");
    expect(nextInputMode("touch", keyPress("1"))).toBe("keys");
    expect(nextInputMode("touch", keyPress("ArrowDown"))).toBe("keys");
    expect(nextInputMode("touch", keyPress("Escape"))).toBe("keys");
    expect(nextInputMode("touch", { type: "pointermove", pointerType: "mouse" })).toBe("keys");
  });

  it("nothing else switches it: a modifier, a lone modifier key, a touch or pen move, a mouse or pen press", () => {
    for (const m of ["keys", "touch"] as const satisfies readonly InputMode[]) {
      expect(nextInputMode(m, keyPress("c", { ctrlKey: true }))).toBe(m);
      expect(nextInputMode(m, keyPress("c", { metaKey: true }))).toBe(m);
      expect(nextInputMode(m, keyPress("c", { altKey: true }))).toBe(m);
      for (const k of ["Shift", "Control", "Alt", "Meta"]) expect(nextInputMode(m, keyPress(k)), k).toBe(m);
      expect(nextInputMode(m, { type: "pointermove", pointerType: "touch" })).toBe(m);
      expect(nextInputMode(m, { type: "pointermove", pointerType: "pen" })).toBe(m);
      expect(nextInputMode(m, { type: "pointerdown", pointerType: "mouse" })).toBe(m);
      expect(nextInputMode(m, { type: "pointerdown", pointerType: "pen" })).toBe(m);
    }
  });

  it("the App sets the mode from window listeners in the capture phase, so a row's own handlers see it", () => {
    expect(appSource).toMatch(/window\.addEventListener\("pointerdown", \(e\) => this\.noteInput\(\{ type: "pointerdown", pointerType: e\.pointerType \}\), \{ capture: true \}\)/);
    expect(appSource).toMatch(/window\.addEventListener\("pointermove", \(e\) => this\.noteInput\(\{ type: "pointermove", pointerType: e\.pointerType \}\), \{ capture: true \}\)/);
    expect(appSource).toMatch(/this\.noteInput\(\{ type: "keydown", key: e\.key, ctrlKey: e\.ctrlKey, metaKey: e\.metaKey, altKey: e\.altKey \}\)/);
  });

  it("touch mode hides the key hints (keeping their space), the legend's keys and the resting highlight", () => {
    for (const sel of [".input-touch .row .key", ".input-touch .play-card .key", ".input-touch .chip", ".input-touch .row-hl"]) expect(topDecls(sel)["visibility"], sel).toBe("hidden");
    expect(topDecls(".input-touch .row.hl")["background"]).toBe("transparent");
    expect(topDecls(".input-touch .row.hl::before")["transform"]).toBe("scaleY(0)");
    expect(topDecls(".input-touch .play-card.hl::before")["transform"]).toBe("scaleY(0)");
    expect(topDecls(".input-touch .row.hl .label")["font-weight"]).toBe("500");
    expect(topDecls(".input-touch .play-card.hl")["background"]).toBe("var(--surface-raised)");
    // Nothing in touch mode changes a box: no display, size, margin or padding (the layout never changes).
    for (const r of rules.filter((x) => x.selectors.some((s) => s.startsWith(".input-touch")))) for (const k of Object.keys(r.decls)) expect(k, r.selectors.join(", ")).not.toMatch(/^(display|width|height|min-|max-|margin|padding|position|inset|top|left|right|bottom|flex|grid)/);
  });

  it("the App's root class follows the mode, and a switch to the same mode touches nothing", () => {
    const html = new FakeEl("html");
    (document as unknown as Record<string, unknown>)["documentElement"] = html;
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    const layout = h.app["layoutNow"];
    h.call("noteInput", touchDown);
    expect(html.classList.contains("input-touch")).toBe(true);
    expect(h.app["inputMode"]).toBe("touch");
    h.call("noteInput", { type: "pointermove", pointerType: "touch" });
    expect(html.classList.contains("input-touch")).toBe(true);
    h.call("noteInput", keyPress("2"));
    expect(html.classList.contains("input-touch")).toBe(false);
    expect(h.app["inputMode"]).toBe("keys");
    // The layout is untouched by the mode.
    expect(h.app["layoutNow"]).toBe(layout);
  });
});

describe("PH14: no touch hover", () => {
  it("hover paths run only for a mouse (or no pointer seen yet) outside touch mode", () => {
    expect(hoverAllowed("keys", undefined)).toBe(true);
    expect(hoverAllowed(undefined, undefined)).toBe(true);
    expect(hoverAllowed("keys", "mouse")).toBe(true);
    expect(hoverAllowed("touch", undefined)).toBe(false);
    expect(hoverAllowed("touch", "mouse")).toBe(false);
    expect(hoverAllowed("keys", "touch")).toBe(false);
    expect(hoverAllowed("keys", "pen")).toBe(false);
    expect(hoverAllowed("keys", "")).toBe(false);
  });

  it("every :hover rule in styles.css sits under @media (hover: hover), and each hover rule still has its twin", () => {
    const hover = rules.filter((r) => r.selectors.some((s) => s.includes(":hover")));
    expect(hover.length).toBeGreaterThan(10);
    for (const r of hover) expect(r.at, r.selectors.join(", ")).toEqual(["@media (hover: hover)"]);
    // No :hover hides inside a selector list with a non-hover selector (it would apply on touch too).
    for (const r of hover) for (const s of r.selectors) expect(s, r.selectors.join(", ")).toContain(":hover");
    // The selected row's look is unchanged on a mouse: .row:hover keeps .row.hl's fill.
    const hoverRow = rules.find((r) => r.selectors.includes(".row:hover"));
    expect(hoverRow?.decls["background"]).toBe(topDecls(".row.hl")["background"]);
  });

  /** The pause sheet over the calling screen, built by the App's own render (as selection-scroll.test). */
  function pauseRows(mode: InputMode): { h: ReturnType<typeof appHarness>; row(i: number): FakeEl } {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human, events: [...g.events] });
    const req = g.requests.find((r) => r.kind === "offenseCall") as DecisionRequest;
    h.game["request"] = req;
    h.game["menu"] = openMenu(req);
    (document as unknown as Record<string, unknown>)["documentElement"] = new FakeEl("html");
    Object.assign(h.app, {
      client: { send: () => undefined },
      screenTrail: { open: () => undefined, close: () => 0 },
      animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined },
      renderTopBar: () => undefined,
      renderRail: () => undefined,
      renderStatus: () => undefined,
      fitBoard: () => undefined,
      fitTracker: () => undefined,
      placeOverlays: () => undefined,
      placeCallingCard: () => undefined,
      updatePreview: () => undefined,
      placeHighlights: () => undefined,
      revealHighlight: () => undefined,
      bugShown: null,
      sheetShown: null,
      hlShown: null,
      menuEnter: null,
      pressed: null,
      pointerAt: null,
      highlight: 0,
      inputMode: mode,
    });
    (h.app["stack"] as unknown[]).push({ id: "pause" });
    h.call("render");
    const row = (i: number): FakeEl => {
      const b = h.panel.all().find((e) => e.tagName === "button" && e.attrs.get("data-i") === String(i));
      if (b === undefined) throw new Error(`no row ${i}`);
      return b;
    };
    return { h, row };
  }

  it("touch mode: a tap's mouseenter and a finger's pointermove never move the highlight", () => {
    const p = pauseRows("touch");
    p.row(3).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(0);
    p.row(4).fire("pointermove", { pointerType: "touch", movementX: 5, movementY: 5, clientX: 10, clientY: 10 });
    expect(p.h.app["highlight"]).toBe(0);
    // A legacy mouse event from the tap (no pointerType) takes nothing either.
    p.row(5).fire("pointermove", { movementX: 5, movementY: 5, clientX: 20, clientY: 20 });
    expect(p.h.app["highlight"]).toBe(0);
  });

  it("a mouse that really moves takes the highlight back, as today", () => {
    const p = pauseRows("touch");
    p.h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    p.row(3).fire("pointermove", { pointerType: "mouse", movementX: 4, movementY: 2, clientX: 30, clientY: 30 });
    expect(p.h.app["highlight"]).toBe(3);
  });

  it("keys mode: mouseenter and a mouse move hover exactly as before", () => {
    const p = pauseRows("keys");
    p.row(2).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(2);
    p.row(4).fire("pointermove", { pointerType: "mouse", movementX: 3, movementY: 0, clientX: 40, clientY: 40 });
    expect(p.h.app["highlight"]).toBe(4);
  });

  it("the field's and the board's mouse hover open no player card in touch mode", () => {
    expect(appSource).toMatch(/private onFieldHover\(e: MouseEvent\): void \{\s*\/\/[^\n]*\n\s*if \(!hoverAllowed\(this\.inputMode, this\.lastPointer\)\) return;/);
    expect(appSource).toMatch(/private onBoardHover\(e: MouseEvent\): void \{\s*\/\/[^\n]*\n\s*if \(!hoverAllowed\(this\.inputMode, this\.lastPointer\)\) return;/);
    // The play cards' hover paths too.
    expect(appSource).toMatch(/if \(!this\.keyedSinceMove && hoverAllowed\(this\.inputMode, this\.lastPointer\)\) take\(\);/);
  });

  // Code review flag 2: a pen tap keeps keys mode, and the legacy mouse events after it carry no
  // pointerType; they must hover nothing.
  it("a pen tap's legacy mouseenter moves no highlight; a mouse's still does", () => {
    const p = pauseRows("keys");
    p.h.call("noteInput", { type: "pointerdown", pointerType: "pen" });
    expect(p.h.app["inputMode"]).toBe("keys");
    expect(p.h.app["lastPointer"]).toBe("pen");
    p.row(3).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(0);
    p.h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    p.row(3).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(3);
  });

  it("a pen tap's legacy mousemove over the field opens no player card (and so pauses nothing); a mouse's does", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    const opened: string[] = [];
    const canvas = h.app["root"] as unknown as { canvas: FakeEl };
    canvas.canvas.rect = { left: 0, top: 64, width: 1280, height: 656, right: 1280, bottom: 720 };
    Object.assign(h.app, { animator: { marks: () => [{ id: "p1", x: 100, y: 100 }] }, openMarkCard: (id: string) => opened.push(id), closeMarkCard: () => undefined });
    const over = { clientX: 100, clientY: 164 } as MouseEvent;
    h.call("noteInput", { type: "pointerdown", pointerType: "pen" });
    h.call("onFieldHover", over);
    expect(opened).toEqual([]);
    h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    h.call("onFieldHover", over);
    expect(opened).toEqual(["p1"]);
  });
});

// ================================================================ PH17 system back

// The entry rules here are those of docs/specs/m2-close-and-back.md (Browser and phone Back), which replaced
// "no entry in menus, exactly one in a game": one entry for each screen over the main menu, and a spare where
// Esc opens a menu. A game's calling screen holds two (its level and the spare), Pause over it two as well.
const MENU: BackLevel = { level: 0, spare: false };
const CALLING: BackLevel = { level: 1, spare: true };
const PAUSE: BackLevel = { level: 2, spare: false };

class FakeHistory implements HistoryLike {
  entries: unknown[] = [null];
  steps: number[] = [];
  get state(): unknown {
    return this.entries[this.entries.length - 1];
  }
  pushState(data: unknown): void {
    this.entries.push(data);
  }
  go(delta: number): void {
    this.steps.push(delta);
    this.entries.splice(delta);
  }
}

describe("PH17: system back does what Esc does in a game; the main menu keeps no entry (docs/specs/m2-close-and-back.md)", () => {
  it("the main menu pushes nothing; a game's calling screen keeps exactly two entries, once he has touched the page", () => {
    const hist = new FakeHistory();
    let on = MENU;
    const back = new SystemBack(hist, () => undefined, () => on);
    back.sync();
    back.input();
    back.sync();
    expect(hist.entries).toEqual([null]);
    on = CALLING;
    back.sync();
    back.sync();
    expect(hist.entries).toEqual([null, appEntry(1), appEntry(2)]);
    // With no touch yet, the entries wait for one.
    const cold = new FakeHistory();
    const waits = new SystemBack(cold, () => undefined, () => on);
    waits.sync();
    expect(cold.entries).toEqual([null]);
    waits.input();
    expect(cold.entries).toEqual([null, appEntry(1), appEntry(2)]);
  });

  it("a popstate in a game is Esc, and the entry goes back on at his next touch, not in answer to the Back", () => {
    const hist = new FakeHistory();
    let escapes = 0;
    let on = CALLING;
    const back = new SystemBack(hist, () => {
      escapes++;
      on = on === CALLING ? PAUSE : CALLING;
    }, () => on);
    back.input();
    hist.entries.pop(); // the browser took the entry off: Back
    back.pop();
    expect(escapes).toBe(1);
    expect(hist.entries).toEqual([null, appEntry(1)]);
    // Three more, a touch before each: never more than two entries, still Esc each time.
    for (let i = 0; i < 3; i++) {
      back.input();
      expect(hist.entries).toEqual([null, appEntry(1), appEntry(2)]);
      hist.entries.pop();
      back.pop();
    }
    expect(escapes).toBe(4);
    expect(hist.steps).toEqual([]);
  });

  it("leaving the game takes its entries off in one step, and that popstate is not a Back", () => {
    const hist = new FakeHistory();
    let escapes = 0;
    let on = CALLING;
    const back = new SystemBack(hist, () => escapes++, () => on);
    back.input();
    on = MENU;
    back.sync();
    // Until the browser reports the step, no other is started.
    back.sync();
    expect(hist.steps).toEqual([-2]);
    expect(hist.entries).toEqual([null]);
    back.pop();
    expect(escapes).toBe(0);
    // A popstate on the main menu afterwards is the browser's own: the app does nothing.
    back.pop();
    expect(escapes).toBe(0);
    expect(hist.entries).toEqual([null]);
  });

  it("the App routes popstate to Esc and syncs the entries with the screen showing", () => {
    expect(appSource).toMatch(/new SystemBack\(window\.history, \(\) => this\.systemEscape\(\), \(\) => this\.backLevel\(\)\)/);
    expect(appSource).toMatch(/window\.addEventListener\("popstate", \(\) => this\.systemBack\?\.pop\(\)\)/);
    expect(appSource).toMatch(/this\.systemBack\?\.sync\(\)/);
  });

  it("systemEscape is the Esc key: one menu back on a deeper call screen, the pause menu on a first screen", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const req = g.requests.find((r) => r.kind === "offenseCall") as DecisionRequest;
    const esc = { key: "Escape", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined } as unknown as KeyboardEvent;
    const run = (how: "key" | "back"): { menu: unknown; stack: unknown } => {
      const h = appHarness({ matchup: g.matchup, human: g.human, events: [...g.events] });
      Object.assign(h.app, { client: { send: () => undefined }, render: () => undefined, screenTrail: { open: () => undefined, close: () => 0 }, animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined } });
      h.game["request"] = req;
      h.game["menu"] = openMenu(req);
      // One screen deeper (the first row), then Back.
      h.call("onKey", { ...esc, key: "1" });
      if (how === "key") h.call("onKey", esc);
      else h.call("systemEscape");
      const deeper = h.game["menu"];
      if (how === "key") h.call("onKey", esc);
      else h.call("systemEscape");
      return { menu: [deeper, h.game["menu"]], stack: h.app["stack"] };
    };
    const byKey = run("key");
    expect(run("back")).toEqual(byKey);
    expect(byKey.stack).toEqual([{ id: "game" }, { id: "pause" }]);
  });
});

/**
 * One browser tab's session history, with documents (code review flag 1). Each entry remembers the
 * document that made it; a reload gives the current entry a new document. A traversal between
 * entries of one document fires popstate; onto another document's entry it loads the page, which
 * boots a new App (a new SystemBack) in menu mode on that entry. Back from the first entry leaves.
 * `sameDocAfterReload`: Chromium as the coordinator measured it (port 5199, 2026-12-05): after a
 * reload, traversing to the tab's other same-URL entries is still a same-document popstate, so a
 * reload gives every entry the new document.
 */
class Tab implements HistoryLike {
  entries: { state: unknown; doc: number }[] = [{ state: null, doc: 1 }];
  index = 0;
  private doc = 1;
  loads = 1;
  pushes = 0;
  escapes = 0;
  left = false;
  /** What shows: the main menu, or in a game the calling screen or Pause (docs/specs/m2-close-and-back.md). */
  on: BackLevel = MENU;
  sb!: SystemBack;
  constructor(private readonly sameDocAfterReload = false) {
    this.boot();
  }
  get game(): boolean {
    return this.on !== MENU;
  }
  get state(): unknown {
    return this.entries[this.index]?.state;
  }
  get length(): number {
    return this.entries.length;
  }
  /** A page load on the current entry: the App starts in menu mode. */
  private boot(): void {
    this.on = MENU;
    this.sb = new SystemBack(this, () => {
      this.escapes++;
      this.on = this.on === CALLING ? PAUSE : CALLING;
    }, () => this.on);
    this.sb.sync();
  }
  pushState(data: unknown): void {
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push({ state: data, doc: this.doc });
    this.index++;
    this.pushes++;
  }
  go(delta: number): void {
    const to = this.index + delta;
    if (to < 0) {
      this.left = true;
      return;
    }
    if (to >= this.entries.length) return;
    this.index = to;
    const e = this.entries[to] as { doc: number };
    if (e.doc === this.doc) this.sb.pop();
    else {
      this.doc = ++this.loads;
      e.doc = this.doc;
      this.boot();
    }
  }
  back(): void {
    this.go(-1);
  }
  forward(): void {
    this.go(1);
  }
  /** Reload, or a phone discarding the tab and loading it again on return. */
  reload(): void {
    this.doc = ++this.loads;
    if (this.sameDocAfterReload) for (const e of this.entries) e.doc = this.doc;
    else (this.entries[this.index] as { doc: number }).doc = this.doc;
    this.boot();
  }
  /** A tap or a key that changes no screen. */
  touch(): void {
    this.sb.input();
  }
  /** Continue or a new game (on), quit to the main menu (off): his tap, then the new screen. */
  setGame(on: boolean): void {
    this.touch();
    this.on = on ? CALLING : MENU;
    this.sb.sync();
  }
  /** Back presses until the tab leaves the site (at most 10). */
  backsToLeave(): number {
    for (let n = 1; n <= 10; n++) {
      this.back();
      if (this.left) return n;
    }
    return Infinity;
  }
}

describe("PH17 after a reload or a discarded tab (code review flag 1), where traversal after a reload loads the other document: the app's old entries are adopted, never stacked", () => {
  it("a fresh tab: a game, Back is Esc, quit, and one Back leaves", () => {
    const t = new Tab();
    t.setGame(true);
    expect(t.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(1);
    t.touch();
    expect(t.length).toBe(3);
    t.setGame(false);
    expect(t.index).toBe(0);
    expect(t.backsToLeave()).toBe(1);
  });

  it("entryNumber compares by value (history.state is a structured clone)", () => {
    expect(entryNumber({ clipboardFootball: 3 })).toBe(3);
    expect(entryNumber(appEntry(1))).toBe(1);
    // The one entry of a page from before entries had numbers.
    expect(entryNumber({ clipboardFootball: "game" })).toBe(1);
    for (const x of [null, undefined, "game", 1, {}, { clipboardFootball: "menu" }, { clipboardFootball: 0 }, { clipboardFootball: 1.5 }]) expect(entryNumber(x)).toBe(0);
  });

  it("reload mid-game, then Back from the menu: no entry pushed or taken off at boot; the earlier document's entries one by one, then out", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    expect(t.pushes).toBe(2);
    expect(t.length).toBe(3);
    // The two entries under this one belong to the document before the reload, so each Back is one load of
    // the site (in menu mode), then Back leaves. No history API removes those entries. Browsers that
    // traverse in the same document take two presses (below).
    expect(t.backsToLeave()).toBe(3);
    expect(t.loads).toBe(4);
    expect(t.escapes).toBe(0);
  });

  it("reload, Continue, quit, Back: Continue pushes nothing, quit takes nothing off, and Back leaves as above", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    expect(t.pushes).toBe(2);
    expect(t.length).toBe(3);
    t.setGame(false);
    expect(t.index).toBe(2);
    expect(t.loads).toBe(2);
    expect(t.backsToLeave()).toBe(3);
  });

  it("five reloads mid-game never add an entry: the Backs to leave stay 3", () => {
    const t = new Tab();
    for (let i = 0; i < 5; i++) {
      t.setGame(true);
      t.reload();
      expect(t.length, `reload ${i + 1}`).toBe(3);
    }
    t.setGame(true);
    t.setGame(false);
    expect(t.length).toBe(3);
    expect(t.backsToLeave()).toBe(3);
  });

  it("Back in a game on an adopted entry is the browser's: it loads the menu (Continue resumes the save), and from that load the entry rules hold again", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    t.back();
    expect(t.escapes).toBe(0);
    expect(t.game).toBe(false);
    expect(t.index).toBe(1);
    // A game on the freshly loaded entry adds the one it is short of, and Back is Esc again.
    t.setGame(true);
    expect(t.length).toBe(3);
    t.back();
    t.touch();
    expect(t.length).toBe(3);
  });

  it("Forward from the menu onto the app's old entry: in the same document it is undone at once; the next game still keeps two entries", () => {
    const t = new Tab();
    t.setGame(true);
    t.setGame(false);
    expect(t.index).toBe(0);
    t.forward();
    expect(t.index).toBe(0);
    expect(t.escapes).toBe(0);
    t.setGame(true);
    expect(t.length).toBe(3);
    t.setGame(false);
    expect(t.backsToLeave()).toBe(1);
  });

  it("Forward onto the app's entry after a reload (another document) adopts it: a game there pushes nothing", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    t.back(); // loads the entry under it
    t.forward(); // loads the app's entry again
    expect(entryNumber(t.state)).toBe(2);
    t.setGame(true);
    expect(t.length).toBe(3);
    expect(t.pushes).toBe(2);
  });

  it("the App reads history.state at boot through window.history", () => {
    expect(appSource).toMatch(/this\.systemBack = new SystemBack\(window\.history, \(\) => this\.systemEscape\(\), \(\) => this\.backLevel\(\)\);/);
  });
});

describe("PH17 after a reload, Chromium (traversal stays same-document): an adopted entry is the app's own entry", () => {
  it("reload mid-game, Continue, Back: Esc, and a touch puts the entry back on; Back again is Esc again; the count stays 3", () => {
    const t = new Tab(true);
    t.setGame(true);
    t.reload();
    t.setGame(true);
    expect(t.pushes).toBe(2);
    t.back();
    expect(t.loads, "no page load").toBe(2);
    expect(t.escapes).toBe(1);
    expect(t.game).toBe(true);
    t.touch();
    expect(entryNumber(t.state)).toBe(2);
    expect(t.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(2);
    t.touch();
    expect(t.length).toBe(3);
    expect(t.left).toBe(false);
    // Quit takes off what this page added; the entry left from before goes with the first Back, and the next leaves.
    t.setGame(false);
    expect(t.index).toBe(1);
    expect(t.backsToLeave()).toBe(2);
    expect(t.escapes).toBe(2);
  });

  it("reload mid-game into the menu: the first Back clears the app's entries and does nothing else, and the next Back leaves", () => {
    const t = new Tab(true);
    t.setGame(true);
    t.reload();
    expect(t.backsToLeave()).toBe(2);
    expect(t.escapes).toBe(0);
    expect(t.loads).toBe(2);
    expect(t.pushes).toBe(2);
  });

  it("reload, Continue, quit, then Back twice leaves; quit takes nothing off the adopted entries", () => {
    const t = new Tab(true);
    t.setGame(true);
    t.reload();
    t.setGame(true);
    t.setGame(false);
    expect(t.index).toBe(2);
    expect(t.backsToLeave()).toBe(2);
    expect(t.escapes).toBe(0);
  });

  it("after a menu Back off the adopted entries, a new game pushes exactly two and Back is Esc", () => {
    const t = new Tab(true);
    t.setGame(true);
    t.reload();
    t.back();
    expect(t.index).toBe(0);
    t.setGame(true);
    expect(t.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(1);
    expect(t.length).toBe(3);
  });

  it("reload into the menu, Back, then Forward onto the old game entry: undone at once; nothing grows", () => {
    const t = new Tab(true);
    t.setGame(true);
    t.reload();
    t.back();
    t.forward();
    expect(t.index).toBe(0);
    expect(t.escapes).toBe(0);
    t.setGame(true);
    expect(t.length).toBe(3);
  });

  it("five rounds of reload mid-game, Continue and Back-as-Esc never add an entry", () => {
    const t = new Tab(true);
    for (let i = 0; i < 5; i++) {
      t.setGame(true);
      t.reload();
      t.setGame(true);
      t.back();
      expect(t.length, `round ${i + 1}`).toBe(3);
      expect(t.escapes, `round ${i + 1}`).toBe(i + 1);
    }
    t.setGame(false);
    expect(t.backsToLeave()).toBeLessThanOrEqual(2);
  });
});

// ================================================================ PH18 no traps

describe("PH18: no page scroll, no pull to refresh, zoom allowed", () => {
  it("the viewport meta has viewport-fit=cover and neither maximum-scale nor user-scalable=no", () => {
    const meta = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1];
    expect(meta).toBeDefined();
    expect(meta).toContain("viewport-fit=cover");
    expect(meta).toContain("width=device-width");
    expect(meta).not.toMatch(/maximum-scale|user-scalable/);
  });

  it("theme-color is color.bg, so the browser's bars read as the stage (DESIGN.md delta 16)", () => {
    const theme = /<meta name="theme-color" content="([^"]*)"/.exec(html)?.[1];
    expect(theme?.toLowerCase()).toBe(COLOR.bg.toLowerCase());
  });

  it("html and body never scroll; in a game they never bounce or pull to refresh", () => {
    const d = topDecls("html");
    const b = topDecls("body");
    for (const x of [d, b]) {
      expect(x["overflow"]).toBe("hidden");
      expect(x["height"]).toBe("100%");
    }
    expect(d["-webkit-text-size-adjust"]).toBe("100%");
    expect(topDecls("html.in-game")["overscroll-behavior"]).toBe("none");
    expect(topDecls("html.in-game body")["overscroll-behavior"]).toBe("none");
  });

  // Code review flag 3: outside a game the browser keeps its gestures (Chrome on macOS swipes back
  // and forward with two fingers, and may leave the site from the menu).
  it("overscroll-behavior is set only under html.in-game, never on html or body outright", () => {
    const set = rules.filter((r) => Object.keys(r.decls).some((k) => k.startsWith("overscroll-behavior")));
    expect(set.length).toBeGreaterThan(0);
    for (const r of set) for (const sel of r.selectors) expect(sel, sel).toMatch(/^html\.in-game( body)?$/);
  });

  it("the App sets html.in-game exactly in game mode (applyMode)", () => {
    const root = new FakeEl("html");
    (document as unknown as Record<string, unknown>)["documentElement"] = root;
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    h.call("applyMode");
    expect(root.classList.contains("in-game")).toBe(true);
    h.app["game"] = null;
    h.call("applyMode");
    expect(root.classList.contains("in-game")).toBe(false);
  });

  it("controls and the field: no double-tap zoom, no callout, no text selection", () => {
    for (const sel of ["button", "canvas"]) {
      const d = topDecls(sel);
      expect(d["touch-action"], sel).toBe("manipulation");
      expect(d["-webkit-touch-callout"], sel).toBe("none");
      expect(d["user-select"], sel).toBe("none");
    }
  });
});

// ================================================================ PH19 safe areas (this chunk's part)

describe("PH19 (chunk 1): the safe-area insets are read and kept clear", () => {
  it("styles.css names each env(safe-area-inset-*) once, as --safe-*, and the probe's padding is them", () => {
    const root = topDecls(":root");
    expect(root["--safe-top"]).toBe("env(safe-area-inset-top, 0px)");
    expect(root["--safe-right"]).toBe("env(safe-area-inset-right, 0px)");
    expect(root["--safe-bottom"]).toBe("env(safe-area-inset-bottom, 0px)");
    expect(root["--safe-left"]).toBe("env(safe-area-inset-left, 0px)");
    const probe = topDecls(".safe-probe");
    expect(probe["padding"]).toBe("var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)");
    expect(probe["position"]).toBe("fixed");
    expect(probe["visibility"]).toBe("hidden");
    expect(probe["box-sizing"]).toBe("content-box");
  });

  it("readInsets parses the computed padding; anything unreadable is 0", () => {
    expect(readInsets({ paddingTop: "47px", paddingRight: "0px", paddingBottom: "34px", paddingLeft: "0px" })).toEqual({ top: 47, right: 0, bottom: 34, left: 0 });
    expect(readInsets({ paddingTop: "", paddingRight: "auto", paddingBottom: "-3px", paddingLeft: "12.5px" })).toEqual({ top: 0, right: 0, bottom: 0, left: 12.5 });
  });

  it("the too-small words clear every inset", () => {
    const p = topDecls(".too-small p")["padding"] ?? "";
    for (const side of ["top", "right", "bottom", "left"]) expect(p).toContain(`var(--safe-${side})`);
  });
});

// ================================================================ PH21 hidden tab

describe("PH21: a hidden tab freezes the play; it resumes from the same frame", () => {
  const personnel = JSON.parse(readFileSync(join(root, "data/engine/personnel.json"), "utf8")) as { presetPackage: Record<string, string> };
  const layout = layoutFor(1280, 720, TEMPLATES.field);
  const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 };
  const scene: FieldScene = { los: 40, firstDown: null, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10 };
  const tl: Timeline = timeline({ event: TOUCHDOWN, runoffSeconds: 0 }, TEMPLATES, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: layout.s, markPx: layout.markPx, motion: MOTION });
  const rules = uiDataOf(prepared(), null, null).rules;
  const td: Moment = playMoment(TOUCHDOWN, { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: MOTION.moments });
  const FRAME = 16;
  const GAP = 10_000;

  let animator: Animator;
  /** The browser stops animation frames in a hidden tab; `runWhileHidden` models one that throttles instead. */
  let hidden = false;
  let runWhileHidden = false;
  let held: ((t: number) => void)[] = [];

  beforeEach(() => {
    hidden = false;
    runWhileHidden = false;
    held = [];
    const g = globalThis as Record<string, unknown>;
    g["window"] = { devicePixelRatio: 1 };
    g["requestAnimationFrame"] = (cb: (t: number) => void) =>
      setTimeout(() => {
        if (hidden && !runWhileHidden) held.push(cb);
        else cb(performance.now());
      }, FRAME);
    g["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : () => undefined),
      set: (t, k: string, v: unknown) => ((t[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    animator = new Animator({ width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement, () => layout, () => TEMPLATES, () => opts);
  });
  afterEach(() => {
    vi.useRealTimers();
    const g = globalThis as Record<string, unknown>;
    delete g["window"];
    delete g["requestAnimationFrame"];
    delete g["cancelAnimationFrame"];
  });

  const hide = (): void => {
    hidden = true;
    animator.setHidden(true);
  };
  const show = (): void => {
    hidden = false;
    animator.setHidden(false);
    // The frames the browser held while hidden run on its next frame.
    for (const cb of held.splice(0)) setTimeout(() => cb(performance.now()), FRAME);
  };
  const tNow = (): number => animator.shown()?.t ?? -1;
  const start = (speed: "1x" | "2x" | "skip", moment: Moment = td): { resolved(): number | null } => {
    let at: number | null = null;
    void animator.play(tl, scene, { speed, reducedMotion: false, onClock: () => undefined, moment: { moment, ink: null } }).then(() => (at = performance.now()));
    return { resolved: () => at };
  };

  it("the fixture's play is shorter than the time away, so a clock that ran on would have finished it", () => {
    expect(tl.total).toBeLessThan(GAP);
  });

  for (const throttled of [false, true]) {
    it(`mid-play at 1x: 10 s hidden moves the play under one frame, then it carries on (${throttled ? "frames throttled" : "frames stopped"} while hidden)`, async () => {
      runWhileHidden = throttled;
      const p = start("1x", NO_MOMENT);
      await vi.advanceTimersByTimeAsync(tl.snapAt + 400);
      const before = tNow();
      expect(before).toBeGreaterThan(tl.snapAt);
      expect(before).toBeLessThan(tl.liveEnd);
      hide();
      await vi.advanceTimersByTimeAsync(GAP);
      expect(tNow() - before).toBeLessThan(FRAME + 1);
      show();
      await vi.advanceTimersByTimeAsync(FRAME * 2 + 1);
      expect(tNow() - before, "advanced by under one frame across the gap").toBeLessThan(FRAME + 1);
      expect(p.resolved()).toBeNull();
      await vi.advanceTimersByTimeAsync(300);
      expect(tNow() - before, "it carries on at once").toBeGreaterThan(250);
      await vi.advanceTimersByTimeAsync(tl.total);
      expect(p.resolved()).not.toBeNull();
    });
  }

  it("a moment's hold stops too: hidden 10 s in the touchdown hold, it ends the rest of its hold after return", async () => {
    const p = start("1x");
    await vi.advanceTimersByTimeAsync(tl.liveEnd + 500);
    expect(p.resolved()).toBeNull();
    hide();
    await vi.advanceTimersByTimeAsync(GAP);
    expect(p.resolved()).toBeNull();
    show();
    // About 1300 ms of the 1800 ms hold are left.
    await vi.advanceTimersByTimeAsync(1100);
    expect(p.resolved()).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(p.resolved()).not.toBeNull();
  });

  it("the whistle hold after a jump to the end (Skip) stops and keeps what is left of it", async () => {
    const p = start("skip");
    await vi.advanceTimersByTimeAsync(500);
    hide();
    await vi.advanceTimersByTimeAsync(GAP);
    expect(p.resolved()).toBeNull();
    show();
    await vi.advanceTimersByTimeAsync(1200);
    expect(p.resolved()).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(p.resolved()).not.toBeNull();
  });

  it("a player card's pause and the hidden tab are separate: neither return ends the other", async () => {
    const p = start("1x", NO_MOMENT);
    await vi.advanceTimersByTimeAsync(tl.snapAt + 200);
    const before = tNow();
    animator.pause();
    hide();
    await vi.advanceTimersByTimeAsync(GAP);
    show();
    await vi.advanceTimersByTimeAsync(500);
    expect(tNow() - before, "the card still holds the play").toBeLessThan(FRAME + 1);
    hide();
    animator.resume();
    await vi.advanceTimersByTimeAsync(500);
    expect(tNow() - before, "the hidden tab still holds it").toBeLessThan(FRAME + 1);
    show();
    await vi.advanceTimersByTimeAsync(300);
    expect(tNow() - before).toBeGreaterThan(250);
    expect(p.resolved()).toBeNull();
  });

  it("a moment on an already shown play (replayMoment) stops while hidden", async () => {
    const first = start("skip", NO_MOMENT);
    await vi.advanceTimersByTimeAsync(5000);
    expect(first.resolved()).not.toBeNull();
    let done: number | null = null;
    void animator.replayMoment({ moment: td, ink: null }, { speed: "1x", reducedMotion: false }).then(() => (done = performance.now()));
    await vi.advanceTimersByTimeAsync(500);
    hide();
    await vi.advanceTimersByTimeAsync(GAP);
    expect(done).toBeNull();
    show();
    await vi.advanceTimersByTimeAsync(1100);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(done).not.toBeNull();
  });

  it("the App freezes on visibilitychange, and starts frozen in a tab that opens hidden", () => {
    expect(appSource).toMatch(/document\.addEventListener\("visibilitychange", \(\) => this\.onVisibility\(document\.hidden\)\);/);
    expect(appSource).toMatch(/\n {4}this\.onVisibility\(document\.hidden\);/);
  });

  it("onVisibility pauses the bug's running intro-bug animation through getAnimations and plays it on return; nothing else on the bar", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(h.app, { animator: { setHidden: () => undefined }, intro: { skip: () => undefined, setHidden: () => undefined } });
    const bar = (h.app["root"] as unknown as { topBar: FakeEl }).topBar;
    const introBug = new FakeAnimation("intro-bug", "running");
    const flash = new FakeAnimation("first-down-flash", "running");
    const { asked } = withAnimations(bar, [introBug, flash]);
    h.call("onVisibility", true);
    // A second hide (an intro started while already hidden) keeps what the first one paused.
    h.call("onVisibility", true);
    expect(introBug.log).toEqual(["pause"]);
    h.call("onVisibility", false);
    expect(introBug.log).toEqual(["pause", "play"]);
    expect(flash.log).toEqual([]);
    expect(asked.every((o) => (o as { subtree?: boolean }).subtree === false)).toBe(true);
    // A bar with no getAnimations (an old browser) is left alone without throwing.
    const plain = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(plain.app, { animator: { setHidden: () => undefined }, intro: { skip: () => undefined, setHidden: () => undefined } });
    expect(() => {
      plain.call("onVisibility", true);
      plain.call("onVisibility", false);
    }).not.toThrow();
  });

  it("onVisibility freezes the animator, the matchup intro and the bug's intro animation, and thaws all three", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    const calls: string[] = [];
    Object.assign(h.app, { animator: { setHidden: (x: boolean) => calls.push(`animator ${x}`) }, intro: { skip: () => undefined, setHidden: (x: boolean) => calls.push(`intro ${x}`) } });
    const bar = (h.app["root"] as unknown as { topBar: FakeEl }).topBar;
    h.call("onVisibility", true);
    expect(bar.classList.contains("intro-frozen")).toBe(true);
    h.call("onVisibility", false);
    expect(bar.classList.contains("intro-frozen")).toBe(false);
    expect(calls).toEqual(["animator true", "intro true", "animator false", "intro false"]);
    // With no intro running, the bar is never frozen.
    h.app["intro"] = null;
    h.call("onVisibility", true);
    expect(bar.classList.contains("intro-frozen")).toBe(false);
  });
});

// ================================================================ the matchup intro (test writer's note 4)

/** A Web Animations API animation that records pause and play (code review round 2). */
class FakeAnimation {
  readonly log: string[] = [];
  constructor(
    readonly animationName: string,
    public playState: "running" | "paused" | "finished",
  ) {}
  pause(): void {
    this.log.push("pause");
    this.playState = "paused";
  }
  play(): void {
    this.log.push("play");
    this.playState = "running";
  }
}
/** Gives a fake element getAnimations: its own animations, and with subtree its descendants' too. */
function withAnimations(el: FakeEl, own: FakeAnimation[], sub: FakeAnimation[] = []): { asked: unknown[] } {
  const asked: unknown[] = [];
  (el as unknown as { getAnimations: (o?: { subtree?: boolean }) => FakeAnimation[] }).getAnimations = (o) => {
    asked.push(o);
    return o?.subtree === true ? [...own, ...sub] : own;
  };
  return { asked };
}

describe("Decision 12: a hidden tab freezes the matchup intro, which ends after the time it had left", () => {
  const TEAMS = {
    away: { fill: "#1F4E9C", ring: "#F5F2E8", place: "Cinder Hill", nickname: "Embers" },
    home: { fill: "#8C1C13", ring: "#F5F2E8", place: "Lantern Bay", nickname: "Lanterns" },
  };
  let savedWindow: unknown;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    const g = globalThis as Record<string, unknown>;
    savedWindow = g["window"];
    g["window"] = { setTimeout, clearTimeout };
  });
  afterEach(() => {
    vi.useRealTimers();
    (globalThis as Record<string, unknown>)["window"] = savedWindow;
  });

  it("10 s hidden at 1000 ms: done only after the remaining 1300 ms once shown; the overlay's animations pause meanwhile", () => {
    let done = 0;
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => done++);
    const el = intro.el as unknown as FakeEl;
    vi.advanceTimersByTime(1000);
    intro.setHidden(true);
    expect(el.classList.contains("frozen")).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(done).toBe(0);
    intro.setHidden(false);
    expect(el.classList.contains("frozen")).toBe(false);
    vi.advanceTimersByTime(INTRO.totalMs - 1000 - 1);
    expect(done).toBe(0);
    vi.advanceTimersByTime(2);
    expect(done).toBe(1);
  });

  it("hide and show twice in a row change nothing more; a skip while hidden still ends it once; after the end setHidden does nothing", () => {
    let done = 0;
    const intro = matchupIntro(TEAMS, "away", () => ({ away: null, home: null }), () => done++);
    vi.advanceTimersByTime(500);
    intro.setHidden(true);
    intro.setHidden(true);
    vi.advanceTimersByTime(3000);
    intro.setHidden(false);
    intro.setHidden(false);
    vi.advanceTimersByTime(INTRO.totalMs - 500 - 1);
    expect(done).toBe(0);
    intro.setHidden(true);
    intro.skip();
    expect(done).toBe(1);
    intro.setHidden(false);
    vi.advanceTimersByTime(5000);
    expect(done).toBe(1);
  });

  it("hidden pauses the intro's running animations (subtree) through getAnimations; shown plays exactly those, never one that had finished", () => {
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => undefined);
    const wipe = new FakeAnimation("intro-wipe-left", "finished");
    const shrink = new FakeAnimation("intro-shrink", "running");
    const vs = new FakeAnimation("intro-vs-out", "running");
    const { asked } = withAnimations(intro.el as unknown as FakeEl, [], [wipe, shrink, vs]);
    vi.advanceTimersByTime(1000);
    intro.setHidden(true);
    expect(asked).toEqual([{ subtree: true }]);
    expect([shrink.log, vs.log, wipe.log]).toEqual([["pause"], ["pause"], []]);
    vi.advanceTimersByTime(10_000);
    intro.setHidden(false);
    expect([shrink.log, vs.log, wipe.log]).toEqual([["pause", "play"], ["pause", "play"], []]);
    // A second show plays nothing again.
    intro.setHidden(false);
    expect(shrink.log).toEqual(["pause", "play"]);
    intro.skip();
  });

  it("without getAnimations (an old browser, the fake DOM) hide and show still work on the timer alone", () => {
    let done = 0;
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => done++);
    expect(() => intro.setHidden(true)).not.toThrow();
    vi.advanceTimersByTime(5000);
    expect(() => intro.setHidden(false)).not.toThrow();
    vi.advanceTimersByTime(INTRO.totalMs);
    expect(done).toBe(1);
  });

  it("styles.css pauses the intro's and the bug's intro animations while frozen", () => {
    for (const sel of [".intro.frozen", ".intro.frozen *", ".top-bar.intro-wait.intro-frozen"]) expect(topDecls(sel)["animation-play-state"], sel).toBe("paused");
  });

  it("an intro started in a hidden tab starts frozen", () => {
    expect(appSource).toMatch(/if \(document\.hidden\) this\.onVisibility\(true\);/);
  });
});

beforeAll(() => installFakeDom(1280, 720));
