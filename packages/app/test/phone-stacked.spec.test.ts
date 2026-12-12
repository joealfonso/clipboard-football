// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 2: the stacked game screens. One describe
// per acceptance criterion this chunk covers (PH3, PH6, PH7, PH8, PH9 in part, PH10, PH12, PH13,
// PH24, PH25 in part, PH26), plus the approved data changes (touch.rowGuardMs, team codes).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { parseTeamCodes, teamCodesSchema } from "@clipboard-football/shared/team-codes";
import { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import { viewOf, type FieldScene, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor, NO_INSETS, type Insets } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { BANNER, bannerBox, fitMomentWord, WORD_FIT } from "../src/ui/moments";
import { callingAppearsAt, callingReturn, canvasCamera, canvasSpan, markAt, PHONE, PHONE_BAR_FIT_STEPS, phoneCardBox, playYards, reachLine, rowGuarded, STRIP_FIT_STEPS, stackedFit, stackedGeometry, stackedLayout, stackedScale, swipePage, thisPlayFit, tileColumns, tileSpans, tweenView, windowY } from "../src/ui/phone";
import { lastPlaySheetScreen } from "../src/ui/screens";
import { MotionError, parseMotion } from "../src/ui/templates";
import { DUR, ease, EASE } from "../src/ui/tokens";
import { fitBar, TOP_BAR_FIT_STEPS } from "../src/ui/topbar";
import type { Timeline } from "../src/ui/timeline";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { simGames } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const appSource = readFileSync(join(root, "packages/app/src/ui/app.ts"), "utf8");
const phoneSource = readFileSync(join(root, "packages/app/src/ui/phone.ts"), "utf8");
const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");

/** Upright phone windows, CSS px, from the 320x480 floor to the large phones. */
const PHONES: readonly (readonly [number, number])[] = [
  [320, 480],
  [320, 568],
  [360, 640],
  [360, 740],
  [375, 667],
  [390, 660],
  [390, 844],
  [393, 852],
  [412, 915],
  [430, 932],
];
const STYLE = TEMPLATES.field;

describe("PH3: the stacked scale", () => {
  it.each(PHONES)("%ix%i: s = (width less side insets) / 55.3, and markPx is 14", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    expect(geo.s).toBeCloseTo(w / 55.3, 10);
    const l = stackedLayout(geo, STYLE);
    expect(l.s).toBe(geo.s);
    expect(l.markPx).toBe(14);
    expect(l.tooSmall).toBe(false);
  });

  it("side insets come off the width; the height never changes s", () => {
    const ins: Insets = { top: 47, right: 12, bottom: 34, left: 20 };
    expect(stackedScale(390, ins)).toBeCloseTo((390 - 32) / 55.3, 10);
    for (const h of [480, 660, 844, 932, 1200]) expect(stackedGeometry(390, h, NO_INSETS).s).toBe(stackedGeometry(390, 660, NO_INSETS).s);
  });
});

describe("PH6: the stacked play screen shows at least 40 yards at every phone size (100% text)", () => {
  it.each(PHONES)("%ix%i", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    expect(playYards(geo)).toBeGreaterThanOrEqual(40);
    // The play screen's column: the height less the band (56), the strip (44), This play (42) and the bar (64).
    expect(geo.play.bottom - geo.play.top).toBe(h - 56 - 44 - 42 - 64);
  });

  it("the spec's worked figures: 390x660 is about 454 px and 64 yards; 320x480 about 274 px and 47 yards", () => {
    const a = stackedGeometry(390, 660, NO_INSETS);
    expect(a.play.bottom - a.play.top).toBe(454);
    expect(Math.round(playYards(a))).toBe(64);
    const b = stackedGeometry(320, 480, NO_INSETS);
    expect(b.play.bottom - b.play.top).toBe(274);
    expect(Math.floor(playYards(b))).toBe(47);
  });

  it("the insets come off: the top band and the play bar grow by them", () => {
    const geo = stackedGeometry(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });
    expect(geo.bandBottom).toBe(47 + 8 + 48);
    expect(geo.barTop).toBe(844 - 34 - 64);
  });
});

// ---------------------------------------------------------------- PH7: one field through the snap and the return

describe("PH7: one field, the snap and the return keep the line of scrimmage in the window on every frame", () => {
  const heights = { full: 90, noWhy: 66, first: 44 };

  it.each(PHONES)("%ix%i: board to play and back, frame by frame on ease.standard, the scale constant", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    const l = stackedLayout(geo, STYLE);
    const canvasTop = canvasSpan(geo).top;
    // A sheet of four tile lines (about 288 px at 390, the spec's example).
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: h - 288, s: geo.s, textScale: 1, state2: false, heights, hasTracker: true });
    if (fit.board === null) return; // Without the board: DESIGN.md's fade, not this motion.
    const boardYards = (fit.board.bottom - fit.board.top) / geo.s;
    for (const los of [5, 20, 50, 80, 99]) {
      for (const ownYs of [[], [los - 7], [los - 15]]) {
        const board = { win: fit.board, camera: canvasCamera(boardCameraOf(los, boardYards, ownYs), fit.board.top, canvasTop, geo.s) };
        // The play's camera as the animator starts it: 70% down its view, moved to the canvas's top.
        const play = { win: geo.play, camera: cameraAt(los, (l.view?.height ?? 0) / l.s, TEMPLATES.field.losFromTop) + (l.view?.top ?? 0) / l.s };
        for (const [a, b] of [
          [board, play],
          [play, board],
        ] as const) {
          for (let i = 0; i <= 40; i++) {
            const f = ease(EASE.standard, i / 40);
            const v = tweenView(a, b, f);
            const y = windowY(canvasTop, v.camera, los, l.s);
            expect(y, `los ${los} f ${f}`).toBeGreaterThanOrEqual(v.win.top - 1e-6);
            expect(y, `los ${los} f ${f}`).toBeLessThanOrEqual(v.win.bottom + 1e-6);
          }
        }
      }
    }
  });

  function boardCameraOf(los: number, yards: number, ownYs: readonly number[]): number {
    const base = cameraAt(los, yards, TEMPLATES.field.losFromTop);
    return ownYs.length === 0 ? base : Math.min(base, Math.min(...ownYs) - 1 + yards);
  }

  it("the animator puts the line of scrimmage 70% down the play's view, not the canvas, and draws at the override's camera", () => {
    installFakeDom(390, 660);
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const l = stackedLayout(geo, STYLE);
    const a = new Animator({ width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => ({}) as FrameOpts);
    a.still({ los: 40 } as unknown as Timeline, {} as FieldScene, 0);
    const y = windowY(l.field.top, a.rawCamera(), 40, l.s);
    expect(y).toBeCloseTo(geo.play.top + 0.7 * (geo.play.bottom - geo.play.top), 6);
    expect(a.cameraY()).toBe(a.rawCamera());
    a.cameraOverride = () => 77;
    expect(a.cameraY()).toBe(77);
    expect(a.rawCamera()).not.toBe(77);
  });

  it("desktop: a layout with no view draws exactly as before (the whole canvas, 70% down)", () => {
    installFakeDom(1280, 720);
    const l = layoutFor(1280, 720, STYLE);
    const a = new Animator({ width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => ({}) as FrameOpts);
    a.still({ los: 40 } as unknown as Timeline, {} as FieldScene, 0);
    expect(a.rawCamera()).toBe(cameraAt(40, l.visibleYards, TEMPLATES.field.losFromTop));
  });

  describe("through the App: the canvas stays shown and the window and camera move together", () => {
    beforeAll(() => installFakeDom(390, 660));
    afterEach(() => vi.restoreAllMocks());

    it("calling (board) to play and back: never hidden, s fixed, the line of scrimmage inside the window on every step", () => {
      const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
      const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { reducedMotion: "off" } });
      const app = hh.app as unknown as Record<string, unknown>;
      const geo = stackedGeometry(390, 660, NO_INSETS);
      const l = stackedLayout(geo, STYLE);
      const canvas = (app["root"] as { canvas: FakeEl }).canvas;
      const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, state2: false, heights, hasTracker: false });
      let now = 1000;
      vi.spyOn(performance, "now").mockImplementation(() => now);
      Object.assign(app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: l, phoneFit: fit, phoneWin: null, phoneScreen: null, phoneTween: null, routeFadeAt: null, callingAt: 0, reducedQuery: { matches: false } });
      const anim = new Animator(canvas as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => ({}) as FrameOpts);
      anim.cameraOverride = () => hh.call<number | null>("phoneCamera");
      app["animator"] = anim;
      // The coin toss stage: the 50 at 40% of the board window.
      anim.still({ los: 50 } as unknown as Timeline, {} as FieldScene, 0);
      hh.call("placePhoneField");
      const los = 50;
      const check = (label: string): void => {
        expect(canvas.style["visibility"], label).toBe("");
        const win = app["phoneWin"] as { top: number; bottom: number };
        const y = windowY(l.field.top, anim.cameraY(), los, l.s);
        expect(y, label).toBeGreaterThanOrEqual(win.top - 1e-6);
        expect(y, label).toBeLessThanOrEqual(win.bottom + 1e-6);
        expect(hh.call<{ s: number }>("fieldLayout").s, label).toBe(geo.s);
      };
      check("calling");
      expect(app["phoneWin"]).toEqual(fit.board);
      // The snap.
      app["animating"] = true;
      hh.call("placePhoneField");
      for (let t = 0; t <= 340; t += 20) {
        now = 1000 + t;
        (app["stepPhoneTween"] as () => void)();
        check(`snap ${t} ms`);
      }
      expect(app["phoneTween"]).toBeNull();
      expect(app["phoneWin"]).toEqual(geo.play);
      // The return.
      app["animating"] = false;
      const t0 = now;
      hh.call("placePhoneField");
      for (let t = 0; t <= 340; t += 20) {
        now = t0 + t;
        (app["stepPhoneTween"] as () => void)();
        check(`return ${t} ms`);
      }
      expect(app["phoneWin"]).toEqual(fit.board);
    });

    it("reduced motion: both are cuts (no tween)", () => {
      const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
      const hh = appHarness({ matchup: g.matchup, human: g.human });
      const app = hh.app as unknown as Record<string, unknown>;
      const geo = stackedGeometry(390, 660, NO_INSETS);
      const l = stackedLayout(geo, STYLE);
      const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, state2: false, heights, hasTracker: false });
      Object.assign(app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: l, phoneFit: fit, phoneWin: null, phoneScreen: null, phoneTween: null, routeFadeAt: null, callingAt: 0, animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null } });
      hh.call("placePhoneField");
      app["animating"] = true;
      hh.call("placePhoneField");
      expect(app["phoneTween"]).toBeNull();
      expect(app["phoneWin"]).toEqual(geo.play);
    });
  });
});

// ---------------------------------------------------------------- PH8: the board and the fit steps

describe("PH8: the stacked calling board shows iff it is 19 yards tall at its s and text is 125% or less; else the fit steps in order", () => {
  const geo = stackedGeometry(390, 660, NO_INSETS);
  const s = geo.s;
  const minH = 19 * s;
  const heights = { full: 90, noWhy: 66, first: 44 };
  const at = (sheetTop: number, o: Partial<Parameters<typeof stackedFit>[0]> = {}): ReturnType<typeof stackedFit> => stackedFit({ stripBottom: geo.stripBottom, sheetTop, s, textScale: 1, state2: false, heights, hasTracker: true, ...o });

  it("each step is the first that fits, in the listed order (heights forced)", () => {
    const top = geo.stripBottom;
    expect(at(top + 28 + 90 + minH).step).toBe(0);
    expect(at(top + 28 + 90 + minH).tracker).toBe(true);
    expect(at(top + 28 + 90 + minH - 1)).toMatchObject({ step: 1, tracker: false, lastPlay: "full" });
    expect(at(top + 90 + minH - 1)).toMatchObject({ step: 2, lastPlay: "noWhy" });
    expect(at(top + 66 + minH - 1)).toMatchObject({ step: 3, lastPlay: "first" });
    expect(at(top + 44 + minH - 1)).toMatchObject({ step: 4, lastPlay: "hidden" });
    expect(at(top + minH - 1)).toMatchObject({ step: 5, board: null });
  });

  it("the board is the gap from the last thing above it to the sheet, and at least 19 yards whenever it shows", () => {
    for (let sheetTop = geo.stripBottom; sheetTop < 660; sheetTop += 7) {
      const f = at(sheetTop);
      if (f.board === null) continue;
      expect(f.board.bottom).toBe(sheetTop);
      expect(f.board.bottom - f.board.top).toBeGreaterThanOrEqual(minH - 1e-9);
    }
  });

  it("state 2 draws the first sentence from the start, so steps 1 to 3 give the same line", () => {
    const top = geo.stripBottom;
    expect(at(top + 28 + 44 + minH, { state2: true })).toMatchObject({ step: 0, lastPlay: "first" });
    expect(at(top + 44 + minH, { state2: true })).toMatchObject({ step: 1, lastPlay: "first" });
  });

  it("R5: at step 5 the Last play line comes back in the largest form that fits between the strip and the sheet", () => {
    const top = geo.stripBottom;
    expect(at(top + 90)).toMatchObject({ step: 5, lastPlay: "full", board: null });
    expect(at(top + 89)).toMatchObject({ step: 5, lastPlay: "noWhy" });
    expect(at(top + 65)).toMatchObject({ step: 5, lastPlay: "first" });
    expect(at(top + 43)).toMatchObject({ step: 5, lastPlay: "hidden" });
    expect(at(top + 89, { state2: true })).toMatchObject({ step: 5, lastPlay: "first" });
  });

  it("the tracker's line takes its measured height (the quarter-end line score's 52 px)", () => {
    const top = geo.stripBottom;
    expect(at(top + 52 + 90 + minH, { trackerHeight: 52 })).toMatchObject({ step: 0, tracker: true });
    expect(at(top + 52 + 90 + minH - 1, { trackerHeight: 52 })).toMatchObject({ step: 1, tracker: false });
  });

  it("no tracker to show: step 0 has none", () => {
    expect(at(geo.stripBottom + 90 + minH, { hasTracker: false })).toMatchObject({ step: 0, tracker: false });
  });

  it.each([1.5, 2])("text at %d: no board, nothing else hides", (ts) => {
    expect(at(660, { textScale: ts })).toMatchObject({ step: 5, board: null, tracker: false, lastPlay: "full" });
  });

  it("19 yards is BOARD.minH (180 px) over the desktop's 9.44 px per yard", () => {
    expect(PHONE.boardMinYards).toBe(Math.round(180 / 9.44));
  });
});

// ---------------------------------------------------------------- PH9 and PH10: targets and tiles

describe("PH9 (CSS part): targets and tiles", () => {
  const block = (sel: string): string => {
    const i = css.indexOf(`${sel} {`);
    expect(i, sel).toBeGreaterThanOrEqual(0);
    return css.slice(i, css.indexOf("}", i));
  };
  it("tiles are at least 48 px tall; the strip's buttons and the play bar's at least 44 by 44", () => {
    expect(block("html.layout-stacked .rows.tiles > .row")).toMatch(/min-height: 48px/);
    expect(block(".strip-btn")).toMatch(/min-width: 44px/);
    expect(block(".strip-btn")).toMatch(/min-height: 44px/);
    expect(block(".bar-btn")).toMatch(/min-height: 48px/);
    expect(block(".phone-strip")).toMatch(/height: 44px/);
  });
});

describe("PH10: tiles pair by width, keep key order, and the note line never changes height", () => {
  it("two tiles a line, three from 600 px of sheet", () => {
    expect(tileColumns(366)).toBe(2);
    expect(tileColumns(599)).toBe(2);
    expect(tileColumns(600)).toBe(3);
  });

  it("a tile shares a line iff its label fits the cell on one line, its personnel line on one line and its off reason in at most two lines (R3); at 150% and 200% each takes the line", () => {
    // A cell on a 366 px sheet: two columns 8 px apart, less the tile's 12 px side padding.
    const room = (366 - PHONE.tileColGap) / 2 - 24;
    const t = (label: number, o: { personnel?: number; reasonLines?: number } = {}): { label: number; room: number; personnel?: number; reasonLines?: number } => ({ label, room, ...o });
    expect(tileSpans([t(100), t(room), t(room + 1), t(400)], 1)).toEqual([false, false, true, true]);
    expect(tileSpans([t(80, { personnel: room }), t(80, { personnel: room + 1 })], 1)).toEqual([false, true]);
    expect(tileSpans([t(80, { reasonLines: 1 }), t(80, { reasonLines: 2 }), t(80, { reasonLines: 3 })], 1)).toEqual([false, false, true]);
    expect(tileSpans([t(100), t(100)], 1.25)).toEqual([false, false]);
    expect(tileSpans([t(100), t(100)], 1.5)).toEqual([true, true]);
    expect(tileSpans([t(100), t(100)], 2)).toEqual([true, true]);
  });

  it("PH11 restated: the reach line is min(0.45 H, H - 363) below the visible top", () => {
    expect(reachLine(660)).toBeCloseTo(297);
    expect(reachLine(480)).toBe(117);
    expect(reachLine(844)).toBeCloseTo(0.45 * 844);
  });

  it("tiles: the two-part form (label, then the personnel line or the reason in type.small) and the reach step to 44 px with 4 px gaps", () => {
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row > \.tile-sub \{[^}]*font-size: calc\(13px \* var\(--text-scale\)\)[^}]*color: var\(--chalk-soft\)/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row\.two-part \{[^}]*padding-top: 8px;[^}]*padding-bottom: 8px/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.reach \{[^}]*row-gap: 4px/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.reach > \.row \{[^}]*min-height: 44px/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.reach > \.row\.two-part \{[^}]*padding-top: 6px;[^}]*padding-bottom: 6px/);
  });

  it("tiles at rest have the surfaceRaised fill, off tiles none; the grid keeps key order (no dense packing)", () => {
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row \{[^}]*background: var\(--surface-raised\)/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row\.off \{[^}]*background: transparent/);
    expect(css).not.toMatch(/grid-auto-flow: [^;]*dense/);
  });

  it("the note line stacks every text in one cell and switches by visibility only, so its height is the tallest from the start", () => {
    expect(css).toMatch(/\.note-line \{[^}]*display: grid/);
    expect(css).toMatch(/\.note-line > \* \{[^}]*grid-area: 1 \/ 1;[^}]*visibility: hidden/);
    expect(css).toMatch(/\.note-line > \.on \{[^}]*visibility: visible/);
    expect(css).not.toMatch(/\.note-line[^{]*\{[^}]*display: none/);
  });

  it("the note line holds the status, every row's description and the one-time help, never an off reason (it is on the tile)", () => {
    installFakeDom(390, 660);
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const app = hh.app as unknown as Record<string, unknown>;
    Object.assign(app, { touchHintSeen: false, menu: null });
    const line = hh.call<FakeEl>("noteLine", { ...hh.game, menu: null });
    expect(line.querySelector(".status")).not.toBeNull();
    expect(line.querySelectorAll(".note-cand").map((c) => c.textContent)).toContain("Hold a row to see it on the field. Lift to call it, slide off to cancel.");
    app["touchHintSeen"] = true;
    expect(hh.call<FakeEl>("noteLine", { ...hh.game, menu: null }).querySelectorAll(".note-cand")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- PH12 and PH13: tap, hold, cancel, the misfire guard

describe("PH12 and PH13: a touch on a tile, through the same pick as its key; the misfire guard", () => {
  beforeAll(() => installFakeDom(390, 660));

  function stacked(o: { appearedAt?: number } = {}): { hh: ReturnType<typeof appHarness>; app: Record<string, unknown>; picks: string[]; tiles: FakeEl[]; previews: number[] } {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const app = hh.app as unknown as Record<string, unknown>;
    const picks: string[] = [];
    const previews: number[] = [];
    const tiles = ["1", "2", "3"].map((k, i) => {
      const b = new FakeEl("button");
      b.setAttribute("class", "row");
      b.setAttribute("data-key", k);
      b.setAttribute("data-i", String(i));
      return b;
    });
    const group = new FakeEl("div");
    group.setAttribute("class", "rows tiles");
    group.append(...tiles);
    hh.panel.append(group);
    const geo = stackedGeometry(390, 660, NO_INSETS);
    Object.assign(app, {
      layoutModeNow: "stacked",
      phoneGeo: geo,
      clicks: new ClickPicker<unknown>(),
      heldKey: null,
      touchHintSeen: true,
      callingAt: o.appearedAt ?? -1e9,
      // The point under the finger: a tile, or null off the sheet (document.elementFromPoint in a browser).
      rowKeyAt: (e: { at: FakeEl | null }) => e.at?.getAttribute("data-key") ?? null,
      tileAt: (e: { at: FakeEl | null }) => e.at,
      pick: (k: string) => void picks.push(k),
      updatePreview: () => void previews.push(app["highlight"] as number),
      renderStatus: () => undefined,
    });
    return { hh, app, picks, tiles, previews };
  }
  const ev = (at: FakeEl | null, pointerType = "touch"): unknown => ({ at, pointerType, button: 0, ctrlKey: false, metaKey: false, altKey: false, clientX: 0, clientY: 0 });

  it("a press and release on one tile picks it, by its key (the key's path)", () => {
    const t = stacked();
    t.hh.call("rowDown", ev(t.tiles[1] as FakeEl));
    t.hh.call("rowUp", ev(t.tiles[1] as FakeEl));
    expect(t.picks).toEqual(["2"]);
  });

  it("held, the tile shows the desktop hover's preview for its row: highlight on it, the preview armed and redrawn", () => {
    const t = stacked();
    t.hh.call("rowDown", ev(t.tiles[2] as FakeEl));
    expect(t.app["highlight"]).toBe(2);
    expect(t.app["previewArmed"]).toBe(true);
    expect(t.previews).toEqual([2]);
    expect((t.tiles[2] as FakeEl).has("held")).toBe(true);
    // Sliding to another tile moves the hold and its preview.
    t.hh.call("tileMove", ev(t.tiles[0] as FakeEl));
    expect(t.previews).toEqual([2, 0]);
    expect((t.tiles[2] as FakeEl).has("held")).toBe(false);
    expect((t.tiles[0] as FakeEl).has("held")).toBe(true);
  });

  it("a release on another tile, or off the sheet, picks nothing; pointercancel picks nothing", () => {
    const a = stacked();
    a.hh.call("rowDown", ev(a.tiles[0] as FakeEl));
    a.hh.call("tileMove", ev(a.tiles[1] as FakeEl));
    a.hh.call("rowUp", ev(a.tiles[1] as FakeEl));
    expect(a.picks).toEqual([]);
    const b = stacked();
    b.hh.call("rowDown", ev(b.tiles[0] as FakeEl));
    b.hh.call("tileMove", ev(null));
    b.hh.call("rowUp", ev(null));
    expect(b.picks).toEqual([]);
    const c = stacked();
    c.hh.call("rowDown", ev(c.tiles[0] as FakeEl));
    (c.app["clicks"] as ClickPicker<unknown>).cancel();
    c.hh.call("releaseTile");
    c.hh.call("rowUp", ev(c.tiles[0] as FakeEl));
    expect(c.picks).toEqual([]);
    expect((c.tiles[0] as FakeEl).has("held")).toBe(false);
  });

  it("PH13: a touch press within touch.rowGuardMs of the calling screen appearing picks nothing; one after it picks", () => {
    const guard = MOTION.touch.rowGuardMs;
    const now = performance.now();
    const early = stacked({ appearedAt: now - guard / 2 });
    early.hh.call("rowDown", ev(early.tiles[0] as FakeEl));
    early.hh.call("rowUp", ev(early.tiles[0] as FakeEl));
    expect(early.picks).toEqual([]);
    const late = stacked({ appearedAt: now - guard - 50 });
    late.hh.call("rowDown", ev(late.tiles[0] as FakeEl));
    late.hh.call("rowUp", ev(late.tiles[0] as FakeEl));
    expect(late.picks).toEqual(["1"]);
  });

  it("gap ruling 5: the guard runs until rowGuardMs after the sheet starts to fade in: dur.snap plus 40 ms on the return with the board, at once otherwise", () => {
    expect(callingAppearsAt(1000, { fromPlay: true, still: false, withBoard: true, snapMs: 320 })).toBe(1360);
    expect(callingAppearsAt(1000, { fromPlay: true, still: true, withBoard: true, snapMs: 320 })).toBe(1000);
    expect(callingAppearsAt(1000, { fromPlay: true, still: false, withBoard: false, snapMs: 320 })).toBe(1000);
    expect(callingAppearsAt(1000, { fromPlay: false, still: false, withBoard: true, snapMs: 320 })).toBe(1000);
    // A press before the sheet appears is guarded too (now - appearedAt is negative).
    expect(rowGuarded({ now: 1100, appearedAt: 1360, guardMs: 300, touch: true })).toBe(true);
    expect(rowGuarded({ now: 1661, appearedAt: 1360, guardMs: 300, touch: true })).toBe(false);
  });

  it("PH13: a mouse press is never guarded (only touch), and keys never are", () => {
    const now = performance.now();
    const m = stacked({ appearedAt: now });
    m.hh.call("rowDown", ev(m.tiles[0] as FakeEl, "mouse"));
    m.hh.call("rowUp", ev(m.tiles[0] as FakeEl, "mouse"));
    expect(m.picks).toEqual(["1"]);
    expect(rowGuarded({ now: 10, appearedAt: 0, guardMs: 300, touch: true })).toBe(true);
    expect(rowGuarded({ now: 300, appearedAt: 0, guardMs: 300, touch: true })).toBe(false);
    expect(rowGuarded({ now: 10, appearedAt: 0, guardMs: 300, touch: false })).toBe(false);
    // The key path (onKey) never reads the guard.
    const onKey = appSource.slice(appSource.indexOf("  private onKey("), appSource.indexOf("  private notePress("));
    expect(onKey).not.toMatch(/rowGuard|callingAt/);
  });

  it("PH13: the value comes from data/ui/motion.json (300 ms), not a literal in the code", () => {
    expect(MOTION.touch.rowGuardMs).toBe(300);
    expect(appSource).toMatch(/guardMs: this\.motion\?\.touch\.rowGuardMs/);
    expect(appSource).not.toMatch(/\b300\b/);
    expect(phoneSource).not.toMatch(/\b300\b/);
  });
});

describe("touch.rowGuardMs in data/ui/motion.json is checked when the data loads", () => {
  const raw = (): Record<string, unknown> => readJson("data/ui/motion.json") as Record<string, unknown>;
  it("missing or negative fails the check", () => {
    const a = raw();
    delete a["touch"];
    expect(() => parseMotion(a)).toThrow(MotionError);
    const b = raw();
    b["touch"] = { rowGuardMs: -1 };
    expect(() => parseMotion(b)).toThrow(MotionError);
    const c = raw();
    c["touch"] = { rowGuardMs: "300" };
    expect(() => parseMotion(c)).toThrow(MotionError);
  });
});

// ---------------------------------------------------------------- PH24: the player card on a phone

describe("PH24: the player card never covers its mark, and pages by buttons and by a swipe", () => {
  it.each(PHONES)("%ix%i: never intersects the tapped mark; at least 240 px tall wherever either side of the mark has 240", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    const r = 7;
    for (let y = geo.stripBottom + r; y <= geo.play.bottom - r; y += 3) {
      const mark = { top: y - r, bottom: y + r };
      const box = phoneCardBox(mark, { windowHeight: h, stripBottom: geo.stripBottom, bandBottom: geo.bandBottom });
      expect(box.bottom <= mark.top || box.top >= mark.bottom, `mark at ${y}`).toBe(true);
      const room = Math.max(h - (mark.bottom + 16), mark.top - 16 - geo.stripBottom);
      // Gap ruling 1: when neither side has 240, the taller side, the top side measured from under the bug.
      if (room >= 240) expect(box.bottom - box.top, `mark at ${y}`).toBeGreaterThanOrEqual(240);
      else expect(box.bottom - box.top, `mark at ${y}`).toBe(Math.max(h - (mark.bottom + 16), mark.top - 16 - geo.bandBottom));
    }
  });

  it("from the bottom when that leaves 240 px, else from under the strip", () => {
    expect(phoneCardBox({ top: 200, bottom: 214 }, { windowHeight: 844, stripBottom: 148, bandBottom: 104 })).toEqual({ top: 230, bottom: 844, from: "bottom" });
    expect(phoneCardBox({ top: 700, bottom: 714 }, { windowHeight: 844, stripBottom: 148, bandBottom: 104 })).toEqual({ top: 148, bottom: 684, from: "top" });
    // 320x480 (band bottom 56, strip bottom 100), a mark low on the field: neither side has 240; the
    // top side, from under the bug, is the taller.
    expect(phoneCardBox({ top: 300, bottom: 314 }, { windowHeight: 480, stripBottom: 100, bandBottom: 56 })).toEqual({ top: 56, bottom: 284, from: "top" });
  });

  it("a sideways swipe pages (left is Next), unless it starts within 32 px of an edge, is shorter than 44 px, or is more up and down than across", () => {
    expect(swipePage({ x: 200, y: 400 }, { x: 120, y: 410 }, 390)).toBe(1);
    expect(swipePage({ x: 200, y: 400 }, { x: 280, y: 410 }, 390)).toBe(-1);
    expect(swipePage({ x: 20, y: 400 }, { x: 200, y: 400 }, 390)).toBe(0);
    expect(swipePage({ x: 370, y: 400 }, { x: 200, y: 400 }, 390)).toBe(0);
    expect(swipePage({ x: 200, y: 400 }, { x: 170, y: 400 }, 390)).toBe(0);
    expect(swipePage({ x: 200, y: 400 }, { x: 140, y: 480 }, 390)).toBe(0);
  });

  it("a tap hits the nearest mark within max(22, markPx / 2 + 8) px; empty field hits nothing", () => {
    const marks = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 120, y: 100 },
    ];
    expect(markAt(marks, 108, 100, 14)?.id).toBe("a");
    expect(markAt(marks, 112, 100, 14)?.id).toBe("b");
    expect(markAt(marks, 100, 121, 14)?.id).toBe("a");
    expect(markAt(marks, 100, 123, 14)).toBeNull();
    expect(markAt(marks, 100, 127, 40)?.id).toBe("a");
  });

  it("the stacked card's footer has Previous, Next and Back", () => {
    installFakeDom(390, 660);
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: stackedGeometry(390, 660, NO_INSETS) });
    const foot = hh.call<FakeEl>("cardFooter");
    expect(foot.querySelectorAll("button").map((b) => b.textContent)).toEqual(["Previous", "Next", "Back"]);
  });
});

// ---------------------------------------------------------------- PH25: the phone bug's fit steps

describe("PH25 (order part): the phone bug's fit steps run after step 9 in the order 10 to 14 and stop at the first that fits", () => {
  it("phone: every step in order; stopping at the first that fits", () => {
    for (let fitsAfter = 0; fitsAfter <= 14; fitsAfter++) {
      const applied: string[] = [];
      const out = fitBar(
        () => applied.length < fitsAfter,
        (c) => applied.push(c),
        PHONE_BAR_FIT_STEPS,
      );
      expect(out).toEqual([...TOP_BAR_FIT_STEPS, ...PHONE_BAR_FIT_STEPS].slice(0, fitsAfter));
    }
    expect(PHONE_BAR_FIT_STEPS).toEqual(["fit-10", "fit-11", "fit-12", "fit-13", "fit-14"]);
  });

  it("desktop never gets a phone step", () => {
    const applied: string[] = [];
    fitBar(
      () => true,
      (c) => applied.push(c),
    );
    expect(applied).toEqual([...TOP_BAR_FIT_STEPS]);
  });

  it("the steps hide the down segment, swap in the code with the nickname kept for screen readers, and shrink the bars", () => {
    // Every phone step is scoped to stacked mode: a desktop bar never drops its down or its nicknames.
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-10 \.seg\.down \{[^}]*display: none/);
    expect(css).toMatch(/\n\.top-bar \.code \{[^}]*display: none/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-11 \.code \{[^}]*display: inline/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-11 \.nick \{[^}]*clip-path: inset\(50%\)/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-12 \.pip \{[^}]*width: 10px/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-12 \.pips \{[^}]*gap: 2px/);
    for (const m of css.matchAll(/([^{}]+)\{[^}]*\}/g)) if (/\.top-bar\.fit-1[0-5]/.test(m[1] ?? "")) expect((m[1] ?? "").trim()).toMatch(/^html\.layout-stacked /);
  });

  it("R1: 13 puts the period under the clock, 14 makes every cell 6 px a side with 8 px bars", () => {
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-13 \.game-line \{[^}]*display: contents/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-13 \.period \{[^}]*order: 1/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-14 \.cell \{[^}]*padding: 0 6px/);
    expect(css).toMatch(/html\.layout-stacked \.top-bar\.fit-14 \.pip \{[^}]*width: 8px/);
  });
});

// ---------------------------------------------------------------- R2 and R4: the strip and the "This play" lines

describe("R2: the strip keeps Menu pinned right and fits by its own steps", () => {
  it("the steps, in order: side words visually hidden, side glyph hidden, the down at 22 px", () => {
    expect(STRIP_FIT_STEPS).toEqual(["strip-fit-1", "strip-fit-2", "strip-fit-3"]);
    expect(css).toMatch(/\.phone-strip\.strip-fit-1 \.sit-side \{[^}]*clip-path: inset\(50%\)/);
    expect(css).toMatch(/\.phone-strip\.strip-fit-2 > \.side-glyph \{[^}]*display: none/);
    expect(css).toMatch(/\.phone-strip\.strip-fit-3 \.sit-dd,\s*\.phone-strip\.strip-fit-3 \.sit-dd-old \{[^}]*font-size: calc\(22px \* min\(var\(--text-scale\), 1\.25\)\)/);
  });

  it("the buttons sit together at the right end, 6 px apart, and everything in the strip caps at 125% text", () => {
    expect(css).toMatch(/\.phone-strip \.strip-btns \{[^}]*gap: 6px;[^}]*margin-left: auto/);
    expect(css).not.toMatch(/\.strip-gap/);
    expect(css).toMatch(/\.strip-btn \{[^}]*font: 600 calc\(15px \* min\(var\(--text-scale\), 1\.25\)\)/);
    expect(css).toMatch(/\.phone-strip \.sit-side \{[^}]*font-size: calc\(15px \* min\(var\(--text-scale\), 1\.25\)\)/);
    expect(css).toMatch(/\.panel\.phone-last-hidden \.strip-btn\.strip-last \{[^}]*display: inline-flex/);
  });
});

describe("R4: the This play lines wrap, take their measured height and drop to 100% before the field goes under 40 yards", () => {
  it("wraps with a hanging indent, never clipped or kept on one line", () => {
    expect(css).toMatch(/\.phone-this-play \.rail-calls \{[^}]*padding-left: 20px;[^}]*text-indent: -20px/);
    expect(css).not.toMatch(/\.phone-this-play[^{]*\{[^}]*(white-space: nowrap|overflow: hidden)/);
  });

  it("125% unless that leaves under 40 yards; then 100%", () => {
    const geo = stackedGeometry(320, 480, NO_INSETS);
    const at = (capped: number, plain: number, ts: number): ReturnType<typeof thisPlayFit> => thisPlayFit(geo, ts, (c) => (c ? capped : plain));
    expect(at(52, 42, 1.25)).toEqual({ at100: false, height: 52 });
    expect(at(110, 84, 1.25)).toEqual({ at100: true, height: 84 });
    expect(at(84, 84, 1)).toEqual({ at100: false, height: 84 });
    // The worst case at 100% (84 px) leaves 40 yards or more at 320x480 (PH6).
    expect(playYards(stackedGeometry(320, 480, NO_INSETS, 84))).toBeGreaterThanOrEqual(40);
  });
});

// ---------------------------------------------------------------- PH26: moment words on a phone

describe("PH26: every moment word fits its block at 36 px or more on a phone, on one line or broken at the space nearest its middle", () => {
  // Barlow Condensed 700 caps, about 0.47 em a letter with the 0.02 em tracking (an estimate, not a
  // measurement of the font: a browser check confirms it).
  const EM = 0.47;
  const WORDS = ["TOUCHDOWN", "FIELD GOAL", "SAFETY", "INTERCEPTION", "FUMBLE", "TURNOVER ON DOWNS", "NO GOOD", "BLOCKED", "TWO-POINT TRY", "TURNOVER"];
  it.each(PHONES.map(([w]) => w))("column %i px", (w) => {
    const box = Math.min(w - BANNER.sideGap, BANNER.maxW);
    const avail = box - 32;
    const base = w < BANNER.narrowBelow ? BANNER.wordPxNarrow : BANNER.wordPx;
    for (const word of WORDS) {
      const fit = fitMomentWord(word, avail, base, w, (t) => t.length * EM * base);
      expect(fit.px, word).toBeGreaterThanOrEqual(WORD_FIT.phoneFloorPx);
      for (const line of fit.lines) expect(line.length * EM * fit.px, `${word} at ${w}`).toBeLessThanOrEqual(avail + 1e-6);
      expect(fit.lines.length * fit.px * WORD_FIT.lineHeight, word).toBeLessThanOrEqual(BANNER.hNarrow);
    }
  });

  it('"TURNOVER ON DOWNS" breaks into "TURNOVER" over "ON DOWNS" at 320', () => {
    const fit = fitMomentWord("TURNOVER ON DOWNS", 320 - 48 - 32, 56, 320, (t) => t.length * EM * 56);
    expect(fit.lines).toEqual(["TURNOVER", "ON DOWNS"]);
  });

  it("desktop columns keep today's rule: shrink, never under 48, one line", () => {
    const fit = fitMomentWord("TURNOVER ON DOWNS", 200, 72, 900, (t) => t.length * EM * 72);
    expect(fit).toEqual({ px: 48, lines: ["TURNOVER ON DOWNS"] });
  });
});

// ---------------------------------------------------------------- the Last play sheet and the team codes

describe("Decision 7: the Last play sheet's rows", () => {
  // Updated 2026-12-06 for Open question 9 (decided by Joseph): the sheet is now four choices, Copy
  // details, Game log, Replay, Back (Decision 7). A spec change, not a weaker test: the three-row form
  // is retired, Copy keeps its off reason, and Replay is the third row, on when a record exists.
  it("Copy details, Game log, Replay, Back: four choices (Open question 9); Copy is off with its reason before any play", () => {
    const m = lastPlaySheetScreen({ hasPlay: true, hasReplay: true });
    expect(m.rows.map((r) => [r.key, r.label, r.on])).toEqual([
      ["1", "Copy details", true],
      ["2", "Game log", true],
      ["R", "Replay", true],
      ["Esc", "Back", true],
    ]);
    expect(lastPlaySheetScreen({ hasPlay: false }).rows[0]).toMatchObject({ on: false, reason: "no play yet" });
  });
});

describe("Decision 14: team.<id>.code in data/teams/codes.json", () => {
  const file = readJson("data/teams/codes.json") as { codes: Record<string, string> };
  const nicknames = (readJson("data/teams/names.json") as { teams: { nickname: string }[] }).teams.map((t) => t.nickname);
  it("every team has a unique code of three capital letters, keyed by its nickname, and the schema checks it", () => {
    expect(() => teamCodesSchema.parse(file)).not.toThrow();
    expect(parseTeamCodes(file, nicknames)).toEqual(file.codes);
    expect(Object.keys(file.codes).sort()).toEqual([...nicknames].sort());
    const codes = Object.values(file.codes);
    for (const c of codes) expect(c).toMatch(/^[A-Z]{3}$/);
    expect(new Set(codes).size).toBe(codes.length);
    const [first, second] = nicknames as [string, string];
    const dup = structuredClone(file);
    dup.codes[second] = dup.codes[first] as string;
    expect(() => teamCodesSchema.parse(dup)).toThrow();
    const lower = structuredClone(file);
    lower.codes[first] = "abc";
    expect(() => teamCodesSchema.parse(lower)).toThrow();
    const none = structuredClone(file);
    delete none.codes[first];
    expect(() => parseTeamCodes(none, nicknames)).toThrow(first);
    const extra = structuredClone(file);
    extra.codes["Nobodies"] = "NOB";
    expect(() => parseTeamCodes(extra, nicknames)).toThrow("Nobodies");
  });
});

// ---------------------------------------------------------------- chunk 2 review fixes

type Any = Record<string, unknown>;

/** A scrimmage offense call from a simulated game, with the events before it. */
function scrimmage(): { g: ReturnType<typeof simGames>[number]; req: Extract<DecisionRequest, { kind: "offenseCall" }>; events: GameEvent[] } {
  for (const g of simGames(6)) {
    const events: GameEvent[] = [];
    for (const m of g.sent) {
      if (m.t !== "step") continue;
      events.push(...m.events);
      if (m.request?.kind === "offenseCall" && m.request.state?.phase === "scrimmage" && events.some((e) => e.t === "play")) return { g, req: m.request, events: [...events] };
    }
  }
  throw new Error("no scrimmage request");
}

/** An App on a stacked window with this offense call up (its menu open), not yet rendered. */
function callingApp(w: number, h: number, o: { reduced?: boolean } = {}): { hh: ReturnType<typeof appHarness>; app: Any; geo: ReturnType<typeof stackedGeometry> } {
  installFakeDom(w, h);
  const doc = (globalThis as unknown as { document: Any }).document;
  doc["documentElement"] = new FakeEl("html");
  doc["body"] = new FakeEl("body");
  const { g, req, events } = scrimmage();
  const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { reducedMotion: o.reduced === true ? "on" : "off" } });
  const app = hh.app as unknown as Any;
  const geo = stackedGeometry(w, h, NO_INSETS);
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  Object.assign(app, {
    layoutModeNow: "stacked",
    phoneGeo: geo,
    layoutNow: stackedLayout(geo, STYLE),
    reducedQuery: { matches: o.reduced === true },
    clicks: new ClickPicker<unknown>(),
    heldKey: null,
    pressed: null,
    touchHintSeen: true,
    inputMode: "touch",
    phoneTween: null,
    phoneWin: null,
    phoneScreen: null,
    routeFadeAt: null,
    callingAt: -1e9,
    railPlay: null,
    bugShown: null,
    trackerShown: null,
    menuEnter: null,
    railKey: "",
    thisPlayKey: "",
    status: "",
    flights: { get: () => null, start: () => undefined },
    client: { send: () => undefined },
    animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined, marks: () => [], skip: () => undefined },
  });
  hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
  hh.game["request"] = req;
  hh.game["menu"] = openMenu(req);
  hh.game["framePossession"] = st.possession;
  return { hh, app, geo };
}

describe("Review fix 1: the return's rise class and the misfire guard come from one fit", () => {
  afterEach(() => vi.restoreAllMocks());
  const heights = { full: 90, noWhy: 66, first: 44 };

  it("callingReturn: rise-after exactly when the sheet appears dur.snap + 40 ms after the switch; rise-now without the board; none on other arrivals or under reduced motion", () => {
    for (const fromPlay of [true, false])
      for (const still of [true, false])
        for (const withBoard of [true, false]) {
          const r = callingReturn(1000, { fromPlay, still, withBoard, snapMs: 320 });
          const label = JSON.stringify({ fromPlay, still, withBoard });
          expect(r.rise, label).toBe(fromPlay && !still ? (withBoard ? "rise-after" : "rise-now") : null);
          expect(r.appearsAt, label).toBe(r.rise === "rise-after" ? 1360 : 1000);
          expect(callingAppearsAt(1000, { fromPlay, still, withBoard, snapMs: 320 }), label).toBe(r.appearsAt);
        }
  });

  /**
   * The return from a play: the panel is built while the fit is the last calling screen's (`stale`),
   * then fitPhone's fresh fit for this screen (`fresh`) is in place when placePhoneField switches.
   */
  function returnFrom(o: { stale: boolean; fresh: boolean; reduced?: boolean }): { app: Any; sheet: FakeEl; last: FakeEl; now: number } {
    const r = callingApp(390, 660, o.reduced === true ? { reduced: true } : {});
    const now = 5_000_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const geo = r.geo;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, state2: false, heights, hasTracker: false });
    expect(fit.board).not.toBeNull();
    const noBoard = { ...fit, board: null };
    Object.assign(r.app, { phoneFit: o.stale ? fit : noBoard, phoneScreen: "play", phoneWin: geo.play, animating: false, callingAt: 0 });
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    r.hh.panel.replaceChildren(...els);
    r.app["phoneFit"] = o.fresh ? fit : noBoard;
    r.hh.call("placePhoneField");
    return { app: r.app, sheet: els.find((e) => e.has("phone-call")) as FakeEl, last: els.find((e) => e.has("phone-last")) as FakeEl, now };
  }

  it("board on the last screen, none on this one: the sheet rises at once (rise-now), and the guard starts at the switch", () => {
    const t = returnFrom({ stale: true, fresh: false });
    expect(t.sheet.has("rise-now") && t.sheet.has("rise-2")).toBe(true);
    expect(t.sheet.has("rise-after")).toBe(false);
    expect(t.last.has("rise-now")).toBe(true);
    expect(t.last.has("rise-after")).toBe(false);
    expect(t.app["callingAt"]).toBe(t.now);
  });

  it("no board on the last screen, one on this: the sheet rises after the field shrinks back (rise-after), and the guard starts when it appears", () => {
    const t = returnFrom({ stale: false, fresh: true });
    expect(t.sheet.has("rise-after") && t.sheet.has("rise-2")).toBe(true);
    expect(t.sheet.has("rise-now")).toBe(false);
    expect(t.last.has("rise-after")).toBe(true);
    expect(t.app["callingAt"]).toBe(t.now + DUR.snap + PHONE.stagger);
  });

  it("reduced motion: no rise class, the guard from the switch; a later render on the same calling screen adds none", () => {
    const t = returnFrom({ stale: false, fresh: true, reduced: true });
    for (const el of [t.sheet, t.last]) expect(el.classes.filter((c) => c.startsWith("rise"))).toEqual([]);
    expect(t.app["callingAt"]).toBe(t.now);
    const again = returnFrom({ stale: true, fresh: true });
    expect(again.sheet.has("rise-after")).toBe(true);
    // The calling screen stays up: no new switch, no new rise.
    const panel = (again.app["root"] as { panel: FakeEl }).panel;
    const fresh = (again.app as unknown as { phoneGamePanel: (g: unknown, s: unknown) => FakeEl[] }).phoneGamePanel.call(again.app, again.app["game"], (again.app["game"] as Any)["state"]);
    panel.replaceChildren(...fresh);
    (again.app as unknown as { placePhoneField: () => void }).placePhoneField.call(again.app);
    for (const el of fresh) expect(el.classes.filter((c) => c.startsWith("rise")), el.classes.join(" ")).toEqual([]);
  });

  it("phoneGamePanel no longer picks a rise class (placePhoneField does, after fitPhone)", () => {
    const body = appSource.slice(appSource.indexOf("private phoneGamePanel("), appSource.indexOf("private phoneStrip("));
    expect(body).not.toMatch(/rise-after|rise-now/);
  });
});

describe("Review fix 2: the moment banner is placed in the play's window, not the whole canvas", () => {
  it("320x480 with an 84 px This play block: the box sits inside geo.play in every slot, and the slot follows the ball's half of the window", () => {
    const geo = stackedGeometry(320, 480, NO_INSETS, 84);
    const l = stackedLayout(geo, STYLE);
    const v = viewOf(l, 0);
    expect(v.window).toEqual(l.view);
    const win = v.window as { top: number; height: number };
    const top = canvasSpan(geo).top;
    expect(top + win.top).toBe(geo.play.top);
    expect(top + win.top + win.height).toBe(geo.play.bottom);
    const inside = (b: { y: number; blockH: number; stripH: number }, label: string): void => {
      expect(top + b.y, label).toBeGreaterThanOrEqual(geo.play.top);
      expect(top + b.y + b.blockH + b.stripH, label).toBeLessThanOrEqual(geo.play.bottom);
    };
    for (let ball = win.top; ball <= win.top + win.height; ball += 8) {
      const b = bannerBox({ left: v.ox, width: v.columnWidth }, win.height, ball, [], 0, win.top);
      inside(b, `ball at ${ball}`);
      // The ball in the window's lower half: the banner's center at 30% of the window, else 70%.
      const center = b.y + (b.blockH + b.stripH) / 2;
      expect(center, `ball at ${ball}`).toBeCloseTo(win.top + (ball - win.top >= win.height / 2 ? 0.3 : 0.7) * win.height, 6);
    }
    // A ball in the canvas's lower half but the window's upper half takes the lower slot (the old
    // whole-canvas rule took the upper one).
    const ball = win.top + win.height / 2 - 10;
    expect(ball).toBeGreaterThan(v.height / 2);
    const b = bannerBox({ left: v.ox, width: v.columnWidth }, win.height, ball, [], 0, win.top);
    expect(b.y + (b.blockH + b.stripH) / 2).toBeCloseTo(win.top + 0.7 * win.height, 6);
    // Avoiding the carrier still stays inside the window.
    inside(bannerBox({ left: v.ox, width: v.columnWidth }, win.height, win.top + 200, [win.top + 60], 14, win.top), "around the carrier");
  });

  it("desktop is unchanged: its view has no window, and a zero window top is the old box", () => {
    const l = layoutFor(1280, 720, STYLE);
    expect(viewOf(l, 0).window).toBeUndefined();
    for (const ball of [100, 400, 650]) expect(bannerBox({ left: 100, width: 734 }, 656, ball, [300], 14, 0)).toEqual(bannerBox({ left: 100, width: 734 }, 656, ball, [300], 14));
  });
});

describe("Review fix 3: a held tile's note is never masked by the status line", () => {
  it("stacked: the status never carries an off reason by touch or while a tile is held; by keys, unheld, it does (desktop's U2)", () => {
    const r = callingApp(390, 660);
    r.app["offReason"] = () => "Kick: 4th down or last 2:00 only.";
    r.app["working"] = false;
    r.app["inputMode"] = "touch";
    expect(r.hh.call<string>("statusText")).toBe("");
    r.app["heldKey"] = "2";
    expect(r.hh.call<string>("statusText")).toBe("");
    r.app["inputMode"] = "keys";
    expect(r.hh.call<string>("statusText")).toBe("");
    r.app["heldKey"] = null;
    expect(r.hh.call<string>("statusText")).toBe("Kick: 4th down or last 2:00 only.");
  });

  it("a hold clears a stale status (the Speed button's), so the held tile's description shows", () => {
    const r = callingApp(390, 660);
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    r.hh.panel.replaceChildren(...els);
    Object.assign(r.app, { status: "Animation speed: 2x", markHighlight: () => undefined, updatePreview: () => undefined });
    r.hh.call("renderStatus");
    const line = r.hh.panel.querySelector(".note-line") as FakeEl;
    expect((line.querySelector(".status") as FakeEl).textContent).toBe("Animation speed: 2x");
    const tiles = r.hh.panel.querySelectorAll(".tiles button").filter((b) => b.getAttribute("data-key") !== null);
    const i = tiles.findIndex((b) => line.querySelectorAll(".note-cand").some((c) => c.getAttribute("data-note") === b.getAttribute("data-i")));
    expect(i, "a tile with a description").toBeGreaterThanOrEqual(0);
    r.app["heldKey"] = "";
    r.hh.call("holdTile", tiles[i]);
    expect(r.app["status"]).toBe("");
    expect((line.querySelector(".status") as FakeEl).textContent).toBe("");
    const on = line.querySelectorAll(".note-cand").filter((c) => c.has("on"));
    expect(on.map((c) => c.getAttribute("data-note"))).toEqual([tiles[i]?.getAttribute("data-i")]);
  });

  it("fitPhone sets the note line's height with this screen's status in its cell; a status change after it leaves the height alone", () => {
    const r = callingApp(390, 660);
    r.hh.game["menu"] = null;
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const panel = r.hh.panel;
    panel.replaceChildren(...els);
    panel.hidden = false;
    panel.rect = { left: 0, top: 0, width: 390, height: 660, right: 390, bottom: 660 };
    const sheetEl = els.find((e) => e.has("phone-call")) as FakeEl;
    (sheetEl as unknown as Any)["offsetHeight"] = 120;
    const line = sheetEl.querySelector(".note-line") as FakeEl;
    const status = line.querySelector(".status") as FakeEl;
    // One line of 21 px while the status has text; nothing in the cell otherwise.
    Object.defineProperty(line, "offsetHeight", { get: () => (status.textContent !== "" ? 21 : 0) });
    Object.assign(r.app, { status: "Animation speed: 2x", inputMode: "keys" });
    r.hh.call("fitPhone");
    expect(status.textContent).toBe("Animation speed: 2x");
    expect(line.style["height"]).toBe("21px");
    r.app["status"] = "";
    r.hh.call("renderStatus");
    expect(status.textContent).toBe("");
    expect(line.style["height"]).toBe("21px");
  });
});

describe("Review fix 5: the edge swipe", () => {
  it("a swipe that starts at exactly 32 px from either edge belongs to the system; 33 px in pages", () => {
    expect(swipePage({ x: 32, y: 300 }, { x: 132, y: 300 }, 390)).toBe(0);
    expect(swipePage({ x: 390 - 32, y: 300 }, { x: 200, y: 300 }, 390)).toBe(0);
    expect(swipePage({ x: 33, y: 300 }, { x: 133, y: 300 }, 390)).toBe(-1);
    expect(swipePage({ x: 390 - 33, y: 300 }, { x: 200, y: 300 }, 390)).toBe(1);
  });
});

describe("Review fix 6: in touch mode, call tiles give up the hidden key hint's space", () => {
  it("CSS: a keyless tile has no chip (display none) and no column for it; its height stays; touch mode alone still only hides hints (desktop rows keep the slot)", () => {
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.keyless > \.row > \.key \{[^}]*display: none/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.keyless > \.row \{[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*grid-template-areas:\s*"label"\s*"sub"/);
    const keyless = css.slice(css.indexOf("html.layout-stacked .rows.tiles.keyless > .row {"));
    expect(keyless.slice(0, keyless.indexOf("}"))).not.toMatch(/min-height|padding/);
    expect(css).toMatch(/\.input-touch \.row \.key,\s*\.input-touch \.play-card \.key,\s*\.input-touch \.chip \{\s*visibility: hidden;/);
  });

  it("the sheet's tiles carry keyless only when the App's tile state says so", () => {
    const r = callingApp(390, 660);
    const tilesOf = (): FakeEl => (r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]).find((e) => e.has("phone-call")) as FakeEl).querySelector(".tiles") as FakeEl;
    expect(tilesOf().has("keyless")).toBe(false);
    r.app["tileKeyless"] = true;
    expect(tilesOf().has("keyless")).toBe(true);
  });

  it("the flip to touch that comes with a press waits for its release; a flip while a tile is held waits for the release; a key press flips at once", () => {
    const r = callingApp(390, 660);
    let renders = 0;
    Object.assign(r.app, { inputMode: "keys", tileKeyless: false, render: () => void renders++ });
    const tiles = new FakeEl("div");
    tiles.setAttribute("class", "rows tiles");
    r.hh.panel.replaceChildren(tiles);
    // A finger goes down: touch mode at once (the hints), the tiles not yet.
    r.hh.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(r.app["inputMode"]).toBe("touch");
    expect(r.app["tileKeyless"]).toBe(false);
    r.app["heldKey"] = "1";
    // A release while something still holds a tile changes nothing.
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(false);
    r.app["heldKey"] = null;
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(true);
    expect(renders).toBe(1);
    // A key while a tile is held: the hints come back, the tiles wait for the release.
    r.app["heldKey"] = "2";
    r.hh.call("noteInput", { type: "keydown", key: "1", ctrlKey: false, metaKey: false, altKey: false });
    expect(r.app["inputMode"]).toBe("keys");
    expect(r.app["tileKeyless"]).toBe(true);
    r.app["heldKey"] = null;
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(false);
    expect(renders).toBe(2);
    // Nothing held: a key press flips the tiles at once; the same mode again changes nothing.
    r.app["tileKeyless"] = true;
    r.app["inputMode"] = "touch";
    r.hh.call("noteInput", { type: "keydown", key: "1", ctrlKey: false, metaKey: false, altKey: false });
    expect(r.app["tileKeyless"]).toBe(false);
    expect(renders).toBe(3);
    r.hh.call("applyTileKeyless");
    expect(renders).toBe(3);
  });

  it("pairing is measured without the chip: a label that fits only the chip's slot too pairs when keyless, and takes the line when the chip keeps its slot", () => {
    for (const keyless of [true, false]) {
      const r = callingApp(390, 660);
      r.app["tileKeyless"] = keyless;
      const { tiles, list } = fitted(r, 390, 660, 366);
      expect(tiles.has("keyless")).toBe(keyless);
      // The chip's slot (its width and the 8 px gap) is 30 px of the cell: the label's room grows by it when keyless.
      for (const b of list) Object.defineProperty(b.querySelector(".label") as FakeEl, "clientWidth", { get: () => (tiles.has("keyless") ? 150 : 120) });
      for (const b of list) Object.assign(b.querySelector(".label") as unknown as Any, { scrollWidth: 140 });
      r.hh.call("fitPhone");
      expect(list.map((b) => b.has("wide")), `keyless ${keyless}`).toEqual(list.map(() => !keyless));
    }
  });
});

/** The calling screen built by phoneGamePanel with boxes for fitPhone: the sheet 300 px tall, the tiles `inner` px wide. */
function fitted(r: ReturnType<typeof callingApp>, w: number, h: number, inner: number): { tiles: FakeEl; list: FakeEl[] } {
  (globalThis as Any)["getComputedStyle"] = () => ({ lineHeight: "18px" });
  const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
  const panel = r.hh.panel;
  panel.replaceChildren(...els);
  panel.hidden = false;
  panel.rect = { left: 0, top: 0, width: w, height: h, right: w, bottom: h };
  const sheetEl = els.find((e) => e.has("phone-call")) as FakeEl;
  (sheetEl as unknown as Any)["offsetHeight"] = 300;
  const tiles = sheetEl.querySelector(".tiles") as FakeEl;
  (tiles as unknown as Any)["clientWidth"] = inner;
  const list = tiles.querySelectorAll("button").filter((b) => b.parentElement === tiles);
  // FakeEl has no `:scope >`: the same buttons, for that selector.
  const orig = tiles.querySelectorAll.bind(tiles);
  tiles.querySelectorAll = ((sel: string) => (sel.startsWith(":scope") ? list : orig(sel))) as never;
  return { tiles, list };
}

describe("Review fix 7: the Last play line opens its sheet by Enter or Space", () => {
  it("Enter and Space open the Last play sheet; a repeat, a modifier or another key does not", () => {
    const r = callingApp(390, 660);
    const opened: unknown[] = [];
    r.app["openOverlay"] = (o: unknown) => void opened.push(o);
    const last = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]).find((e) => e.has("phone-last")) as FakeEl;
    expect(last.getAttribute("role")).toBe("button");
    let prevented = 0;
    const key = (k: string, o: { repeat?: boolean; ctrlKey?: boolean } = {}): unknown => ({ key: k, repeat: o.repeat ?? false, ctrlKey: o.ctrlKey ?? false, metaKey: false, altKey: false, preventDefault: () => void prevented++ });
    last.fire("keydown", key("Enter"));
    last.fire("keydown", key(" "));
    expect(opened).toEqual([{ id: "details" }, { id: "details" }]);
    expect(prevented).toBe(2);
    last.fire("keydown", key("Enter", { repeat: true }));
    last.fire("keydown", key("Enter", { ctrlKey: true }));
    last.fire("keydown", key("1"));
    expect(opened).toHaveLength(2);
    // Handled there, the key goes no further: the window's listener skips onKey for it.
    expect(appSource).toMatch(/if \(e\.defaultPrevented\) return;\s*this\.onKey\(e\);/);
  });
});

describe("Review fix 8: three tiles a line from 600 px of the sheet's own inner width", () => {
  it("the CSS switches by a class the App sets from the measured width, not by a viewport media query", () => {
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.three \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
    expect(css).not.toMatch(/@media[^{]*\{\s*html\.layout-stacked \.rows\.tiles \{/);
  });

  it.each([
    [599, false],
    [600, true],
    [366, false],
  ])("fitPhone: tiles %i px wide inside the sheet: three a line %s", (inner, three) => {
    const r = callingApp(640, 900);
    const { tiles } = fitted(r, 640, 900, inner);
    r.hh.call("fitPhone");
    expect(tiles.has("three")).toBe(three);
  });
});
