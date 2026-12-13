// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 3: the short (sideways phone) game
// screens. Acceptance tests written from the spec ("Short (sideways phone)", Decisions 1, 4 and 14,
// "Touch for every key", "States", "Motion and feel", PH1 to PH34 where they name short mode or
// sideways sizes, "Chunk 2 build rulings" and "Chunk 3 rulings" R6 and R7), not from the build.
//
// The repo has no jsdom: like phone-stacked.spec.test.ts these use pure geometry, the fake DOM
// (fake-dom.ts) for the App's own methods, and CSS source checks. What none of that can measure is
// listed per describe and is left to a browser or device check (PH33): real text widths (the bug
// fit at the 320 px side column, tile pairing, the Last play line's line count, the note line's
// height), font loading, the notch's real insets, and a full scripted game by touch.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { COLUMN_YARDS, cameraAt, followCamera, layoutFor, layoutMode, type Layout, MIN_HEIGHT, MIN_WIDTH, NO_INSETS, PHONE_MIN_S, playStage, shortScale, STACKED_MIN, type Insets, type LayoutMode } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { callingAppearsAt, PHONE, PHONE_BAR_FIT_STEPS, shortFit, shortGeometry, shortLayout, STRIP_FIT_MORE, STRIP_FIT_STEPS, stackedGeometry, stackedLayout, tileColumns, tossCamera } from "../src/ui/phone";
import type { Timeline } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { fitBar, TOP_BAR_FIT_STEPS } from "../src/ui/topbar";
import { readInsets, TOO_SMALL_TEXT, tooSmallText } from "../src/ui/viewport";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { simGames } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
const STYLE = TEMPLATES.field;
type Any = Record<string, unknown>;

/** The spec's sideways test sizes, "after insets" (acceptance criteria, opening paragraph). */
const SIDEWAYS: readonly (readonly [number, number])[] = [
  [656, 300],
  [667, 330],
  [750, 360],
  [800, 280],
  [860, 330],
];
/** The upright phone sizes the spec lists, for the rotation tests and PH1. */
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

// The spec's formula, written out here from Decision 4 and Layout (Short), independent of the build.
const sideOf = (w: number): number => Math.min(420, Math.max(320, 0.42 * w));
const widthTermOf = (w: number): number => (w - sideOf(w) - 16) / 55.3;
/** The scale: min(h / 50, width term); under 5.75 with a field of at least 230 px, raised to min(5.75, width term). */
function specScale(w: number, h: number): number {
  const plain = Math.min(h / 50, widthTermOf(w));
  return plain < 5.75 && h >= 230 ? Math.min(5.75, widthTermOf(w)) : plain;
}
/** The spec's mode rule, Decision 1 and PH1, on a window already less its insets. */
function specMode(w: number, h: number): LayoutMode {
  if (w >= 800 && h >= 536) return "desktop";
  if (h >= w) return w >= 320 && h >= 480 ? "stacked" : "tooSmall";
  return specScale(w, h) >= 5.75 ? "short" : "tooSmall";
}

// ---------------------------------------------------------------- PH1: the mode boundaries for short

describe("PH1: layoutMode, short and its neighbours", () => {
  it.each(SIDEWAYS)("sideways test size %ix%i is short", (w, h) => {
    expect(layoutMode(w, h)).toBe("short");
  });

  it.each(UPRIGHT)("upright test size %ix%i is stacked (never short)", (w, h) => {
    expect(layoutMode(w, h)).toBe("stacked");
  });

  it.each([
    [800, 536, "desktop"],
    [799, 536, "short"],
    [800, 535, "short"],
    [768, 1024, "stacked"],
    [1024, 768, "desktop"],
    [1000, 500, "short"],
  ] as const)("the named boundary %i x %i is %s", (w, h, want) => {
    expect(layoutMode(w, h)).toBe(want);
  });

  it("1000x500 is short with the 420 px side column and a height-bound scale of 10 (50 yards)", () => {
    const geo = shortGeometry(1000, 500, NO_INSETS);
    expect(geo.side.width).toBe(420);
    expect(geo.s).toBeCloseTo(10, 10);
    expect(500 / geo.s).toBeCloseTo(50, 8);
  });

  describe("the scale floor, 5.75 px per yard (and the 230 px field it needs)", () => {
    it("a width of 654 px is the least short window at 320 px of side column: 5.75 on the dot", () => {
      expect(widthTermOf(654)).toBeGreaterThanOrEqual(5.75);
      expect(layoutMode(654, 300)).toBe("short");
      expect(layoutMode(653, 300)).toBe("tooSmall");
      expect(layoutMode(640, 300)).toBe("tooSmall");
    });
    it("a field 230 px tall is the least: 40 yards at 5.75; 229 is too small", () => {
      expect(layoutMode(800, 230)).toBe("short");
      expect(layoutMode(800, 229)).toBe("tooSmall");
      expect(layoutMode(700, 240)).toBe("short");
    });
    it("the mode agrees with the spec rule on a grid of every non-desktop window from 300 to 1100 wide and 150 to 540 tall", () => {
      let shorts = 0;
      for (let w = 300; w <= 1100; w += 7)
        for (let h = 150; h <= 540; h += 5) {
          expect(layoutMode(w, h), `${w}x${h}`).toBe(specMode(w, h));
          if (layoutMode(w, h) === "short") {
            shorts++;
            // Whenever short: at the floor or above, and never under 40 yards of field.
            const s = shortGeometry(w, h, NO_INSETS).s;
            expect(s, `${w}x${h}`).toBeGreaterThanOrEqual(PHONE_MIN_S - 1e-9);
            expect(h / s, `${w}x${h}`).toBeGreaterThanOrEqual(40 - 1e-9);
          }
        }
      expect(shorts).toBeGreaterThan(100);
    });
    it("the floor constants are the spec's 5.75, 320 by 480 and 40 yards", () => {
      expect(PHONE_MIN_S).toBe(5.75);
      expect(STACKED_MIN).toEqual({ width: 320, height: 480 });
      expect(MIN_WIDTH).toBe(800);
      expect(MIN_HEIGHT).toBe(536);
    });
  });

  it("insets come off before the rule: 844x390 with 47 px side insets is a 750 px window", () => {
    const ins: Insets = { top: 0, right: 47, bottom: 0, left: 47 };
    expect(layoutMode(844, 390, ins)).toBe("short");
    // A 700x300 window with 24 px each side is a 652 px window, one pixel under the 654 floor.
    expect(layoutMode(700, 300, { top: 0, right: 24, bottom: 0, left: 24 })).toBe("tooSmall");
    expect(layoutMode(702, 300, { top: 0, right: 24, bottom: 0, left: 24 })).toBe("short");
    // Top and bottom insets shorten the field: 800x280 with 10 px top and bottom is 260, still 5.75.
    expect(layoutMode(800, 280, { top: 10, right: 0, bottom: 10, left: 0 })).toBe("short");
    expect(layoutMode(800, 250, { top: 11, right: 0, bottom: 10, left: 0 })).toBe("tooSmall");
  });
});

// ---------------------------------------------------------------- Decision 4 and PH6: s and visible yards

describe("Decision 4 and PH6: the short scale, and at least 50 yards (40 where the raise applies)", () => {
  it.each(SIDEWAYS)("%ix%i: s equals the spec formula; yards shown at least 50, or at least 40 where raised", (w, h) => {
    const geo = shortGeometry(w, h, NO_INSETS);
    expect(geo.s).toBeCloseTo(specScale(w, h), 10);
    const raised = Math.min(h / 50, widthTermOf(w)) < 5.75;
    const yards = h / geo.s;
    if (raised) {
      expect(yards).toBeGreaterThanOrEqual(40);
      expect(yards).toBeLessThan(50);
      expect(geo.s).toBeCloseTo(Math.min(5.75, widthTermOf(w)), 10);
    } else expect(yards).toBeGreaterThanOrEqual(50 - 1e-9);
    const l = shortLayout(geo, STYLE);
    expect(l.visibleYards).toBeCloseTo(yards, 10);
    expect(l.s).toBe(geo.s);
  });

  it("800x280 is the raise (PH6's 40-yard case): s 5.75 and about 48.7 yards, the spec's 'about 49'", () => {
    const geo = shortGeometry(800, 280, NO_INSETS);
    expect(geo.s).toBe(5.75);
    expect(280 / geo.s).toBeGreaterThanOrEqual(40);
    expect(Math.round(280 / geo.s)).toBe(49);
  });

  it("the other four sideways sizes are not raised: at least 50 yards", () => {
    for (const [w, h] of SIDEWAYS.filter(([w]) => w !== 800)) expect(h / shortGeometry(w, h, NO_INSETS).s, `${w}`).toBeGreaterThanOrEqual(50);
  });

  it("the spec's worked example: 844x390 less 47 px insets each side is 750 usable, height-bound near 7.2 at 360 tall", () => {
    const geo = shortGeometry(844, 390, { top: 0, right: 47, bottom: 30, left: 47 });
    expect(geo.s).toBeCloseTo(360 / 50, 10);
    // 42% of 750 is 315, under the 320 floor, so the column is 320. The spec's own example says "about
    // 336" for this window, which is 42% of 800: the example's arithmetic and its clamp disagree.
    expect(geo.side.width).toBe(320);
  });

  it("marks: 1.4 yards never under 14 px, which is 14 px at every short size (s under 10)", () => {
    for (const [w, h] of SIDEWAYS) expect(shortLayout(shortGeometry(w, h, NO_INSETS), STYLE).markPx, `${w}x${h}`).toBe(Math.max(14, 1.4 * specScale(w, h)));
    // A large short window can pass 10 px per yard: 1000x500 is 10, 1.4 yards is 14 exactly.
    expect(shortLayout(shortGeometry(1000, 500, NO_INSETS), STYLE).markPx).toBeCloseTo(14, 10);
    expect(shortLayout(shortGeometry(1100, 530, NO_INSETS), STYLE).markPx).toBeCloseTo(1.4 * 10.6, 8);
  });

  it("the camera is unchanged: the line of scrimmage 70% down the field column", () => {
    const geo = shortGeometry(750, 360, NO_INSETS);
    const yards = shortLayout(geo, STYLE).visibleYards;
    for (const los of [10, 50, 90]) expect(cameraAt(los, yards, STYLE.losFromTop) - los).toBeCloseTo(0.7 * yards, 10);
  });
});

// ---------------------------------------------------------------- the side column and the field column

describe("Layout (Short): the side column clamp(320, 42% of the usable width, 420) and the field column", () => {
  it.each([
    [320, 320],
    [656, 320],
    [761, 320],
    [762, 320.04],
    [800, 336],
    [900, 378],
    [1000, 420],
    [1001, 420],
    [1400, 420],
  ])("a usable width of %i gives a %f px side column", (w, want) => {
    const geo = shortGeometry(w, Math.min(w - 1, 500), NO_INSETS);
    // Tiny windows (under the floor) still follow the clamp.
    expect(geo.side.width).toBeCloseTo(want, 6);
  });

  it.each(SIDEWAYS)("%ix%i: the field column is full height and left of the side column; nothing overlaps or leaves the window", (w, h) => {
    const geo = shortGeometry(w, h, NO_INSETS);
    expect(geo.field).toEqual({ top: 0, bottom: h });
    const colRight = geo.column.left + geo.column.width;
    expect(geo.column.left).toBeGreaterThanOrEqual(0);
    expect(geo.side.left).toBeGreaterThanOrEqual(colRight + 16 - 1e-9);
    expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(w + 1e-9);
    // The column is the 55.3 yards at s, in whole px.
    expect(Math.abs(geo.column.width - COLUMN_YARDS * geo.s)).toBeLessThan(1);
    // The side column is at least 320 px.
    expect(geo.side.width).toBeGreaterThanOrEqual(320);
  });

  it("the smallest short windows have a side column of about 320 px (656x300: exactly 320, field 320 px wide at 5.79)", () => {
    const geo = shortGeometry(656, 300, NO_INSETS);
    expect(geo.side.width).toBe(320);
    expect(geo.s).toBeCloseTo(320 / 55.3, 6);
  });

  it("field left, sheet right (M2 decision 5's order); a height-bound field centers the leftover width, like playStage", () => {
    for (const [w, h] of [
      [1000, 500],
      [900, 420],
      [800, 400],
    ] as const) {
      const geo = shortGeometry(w, h, NO_INSETS);
      expect(geo.column.left + geo.column.width).toBeLessThan(geo.side.left);
      const group = geo.column.width + 16 + geo.side.width;
      const spare = w - group;
      // Height-bound here, so there is spare width and it is split about evenly either side.
      expect(spare).toBeGreaterThanOrEqual(0);
      expect(Math.abs(geo.column.left - (w - group) / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(w - (geo.side.left + geo.side.width) - geo.column.left)).toBeLessThanOrEqual(2);
    }
  });

  it("the bug's band tops the side column: top inset, 8 px, the 48 px bug; the strip is 44 px flush under it", () => {
    const geo = shortGeometry(750, 360, { top: 12, right: 0, bottom: 0, left: 0 });
    expect(geo.bandBottom).toBe(12 + 8 + 48);
    expect(geo.stripBottom).toBe(12 + 8 + 48 + 44);
  });

  it("the bug's side padding is 8 px in a side column under 360, else 12 (the stacked band's rule, at the column's width)", () => {
    expect(shortGeometry(667, 330, NO_INSETS).bugPad).toBe(8);
    expect(shortGeometry(1000, 500, NO_INSETS).bugPad).toBe(12);
    // 360 is the edge: 0.42 * 857 = 360.
    expect(shortGeometry(900, 450, NO_INSETS).bugPad).toBe(12);
  });

  it("stacked at the same window is not affected: its s depends on the width alone (Decision 4)", () => {
    expect(stackedGeometry(390, 660, NO_INSETS).s).toBeCloseTo(390 / 55.3, 10);
  });
});

// ---------------------------------------------------------------- the short calling fit steps

describe("Short calling fit steps, in order: Last play becomes the strip's button, note line hides, tiles 44 px with 4 px gaps, sheet scrolls", () => {
  /** An independent oracle: the spec's four steps after the (unbuilt, R6) matchup strip, first that fits. */
  function oracle(room: number, last: number, sheet: (note: boolean, compact: boolean) => number): { step: number; lastHidden: boolean; note: boolean; compact: boolean } {
    const tries = [
      { step: 0, lastHidden: false, note: true, compact: false },
      { step: 1, lastHidden: true, note: true, compact: false },
      { step: 2, lastHidden: true, note: false, compact: false },
      { step: 3, lastHidden: true, note: false, compact: true },
    ];
    for (const t of tries) if ((t.lastHidden ? 0 : last) + sheet(t.note, t.compact) <= room + 0.5) return t;
    return { step: 4, lastHidden: true, note: false, compact: true };
  }
  // A sheet of 240 px that gives 21 px when the note line hides and 16 px when tiles go to 44 px.
  const sheet = (note: boolean, compact: boolean): number => 240 - (note ? 0 : 21) - (compact ? 16 : 0);

  it("every room from 120 to 400 gives the oracle's step, and the steps only advance as the room shrinks", () => {
    let prev = 0;
    for (let room = 400; room >= 120; room -= 1) {
      const fit = shortFit({ room, lastPlay: "first", last: 60, sheet });
      const want = oracle(room, 60, sheet);
      expect(fit.step, `room ${room}`).toBe(want.step);
      expect(fit.lastPlay === "hidden", `room ${room}`).toBe(want.lastHidden);
      expect(fit.note, `room ${room}`).toBe(want.note);
      expect(fit.compact, `room ${room}`).toBe(want.compact);
      expect(fit.step, `room ${room}`).toBeGreaterThanOrEqual(prev);
      prev = fit.step;
    }
  });

  it("the Last play line goes first, even when only it needs to go; step 4 is the sheet scrolling inside itself", () => {
    expect(shortFit({ room: 260, lastPlay: "full", last: 70, sheet }).step).toBe(1);
    expect(shortFit({ room: 100, lastPlay: "full", last: 70, sheet })).toMatchObject({ step: 4, lastPlay: "hidden", note: false, compact: true });
  });

  it("each step undoes nothing that an earlier step did (no step brings a hidden part back)", () => {
    const seen: ReturnType<typeof shortFit>[] = [];
    for (let room = 300; room >= 100; room -= 5) seen.push(shortFit({ room, lastPlay: "first", last: 60, sheet }));
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1] as ReturnType<typeof shortFit>;
      const b = seen[i] as ReturnType<typeof shortFit>;
      if (a.lastPlay === "hidden") expect(b.lastPlay).toBe("hidden");
      if (!a.note) expect(b.note).toBe(false);
      if (a.compact) expect(b.compact).toBe(true);
    }
  });

  it("the field never hides in short mode: its layout always has a positive scale and the full-height column", () => {
    for (const [w, h] of SIDEWAYS) {
      const l = shortLayout(shortGeometry(w, h, NO_INSETS), STYLE);
      expect(l.tooSmall).toBe(false);
      expect(l.s).toBeGreaterThan(0);
      expect(l.field.height).toBe(h);
    }
  });

  it("CSS: the shared phone rules apply in short (both classes on html); the compact step is 44 px tiles and 4 px gaps; the note line hides by step 2; the sheet scrolls inside itself", () => {
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.reach \{[^}]*row-gap: 4px/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.reach > \.row \{[^}]*min-height: 44px/);
    expect(css).toMatch(/html\.layout-stacked \.phone-call \{[^}]*overflow-y: auto/);
    expect(css).toMatch(/html\.layout-short \.phone-call\.note-off > \.note-line \{[^}]*(clip-path: inset\(50%\)|display: none)/);
    // Hiding the note line must not drop its status from screen readers: not display none.
    expect(css).not.toMatch(/html\.layout-short \.phone-call\.note-off > \.note-line \{[^}]*display: none/);
  });

  it("R6: the matchup strip is hidden and reserves no space: no step, no constant, no CSS block for it in short mode", () => {
    expect(css).not.toMatch(/matchup-strip|phone-matchup/);
    expect(Object.keys(PHONE).filter((k) => /matchup/i.test(k))).toEqual([]);
    expect(Object.keys(shortGeometry(750, 360, NO_INSETS)).filter((k) => /matchup/i.test(k))).toEqual([]);
  });

  it("tile columns: the side column is at most 420 px, so its sheet's inner width is under 600 and tiles are two to a line, never three", () => {
    for (const w of [656, 800, 1000, 1400]) {
      const inner = shortGeometry(w, Math.min(w - 1, 500), NO_INSETS).side.width - 24;
      expect(tileColumns(inner), `${w}`).toBe(2);
    }
  });
});

// ---------------------------------------------------------------- App-level tests (fake DOM)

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

interface ShortApp {
  hh: ReturnType<typeof appHarness>;
  app: Any;
  html: FakeEl;
  small: FakeEl;
  bar: FakeEl;
  calls: { relayout: number; redraw: number };
}

/** An App on a window with `insets`, run through its own onResize, with a calling menu up (not yet rendered). */
function appAt(w: number, h: number, o: { insets?: Insets; reduced?: boolean; from?: [number, number] } = {}): ShortApp {
  installFakeDom(w, h);
  const html = new FakeEl("html");
  const doc = (globalThis as unknown as { document: Any }).document;
  doc["documentElement"] = html;
  doc["body"] = new FakeEl("body");
  const ins = o.insets ?? NO_INSETS;
  (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: `${ins.top}px`, paddingRight: `${ins.right}px`, paddingBottom: `${ins.bottom}px`, paddingLeft: `${ins.left}px` });
  const { g, req, events } = scrimmage();
  const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { reducedMotion: o.reduced === true ? "on" : "off" } });
  const app = hh.app as unknown as Any;
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  (app["root"] as Any)["small"] = small;
  const calls = { relayout: 0, redraw: 0 };
  Object.assign(app, {
    insetProbe: {},
    render: () => undefined,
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
    animator: { cameraY: () => 0, rawCamera: () => 0, redraw: () => void calls.redraw++, relayout: () => void calls.relayout++, shown: () => null, pause: () => undefined, resume: () => undefined, marks: () => [], skip: () => undefined },
  });
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
  hh.game["request"] = req;
  hh.game["menu"] = openMenu(req);
  hh.game["framePossession"] = st.possession;
  if (o.from !== undefined) {
    installFakeDom(o.from[0], o.from[1]);
    hh.call("onResize");
    installFakeDom(w, h);
  }
  hh.call("onResize");
  return { hh, app, html, small, bar: (app["root"] as { topBar: FakeEl }).topBar, calls };
}

describe("the App in short mode: classes, too-small, the bug over the side column", () => {
  it.each(SIDEWAYS)("%ix%i: short, no too-small screen, both phone classes on html, the bug's band over the side column", (w, h) => {
    const r = appAt(w, h);
    const geo = shortGeometry(w, h, NO_INSETS);
    expect(r.app["layoutModeNow"]).toBe("short");
    expect(r.small.hidden).toBe(true);
    expect(r.html.has("layout-short")).toBe(true);
    expect(r.html.has("layout-stacked")).toBe(true);
    expect(r.bar.style["left"]).toBe(`${geo.side.left}px`);
    expect(r.bar.style["width"]).toBe(`${geo.side.width}px`);
    expect((r.app["layoutNow"] as { s: number }).s).toBe(geo.s);
  });

  it("PH25 (short column at its minimum): the bug has 304 px inside its 8 px padding at 320, the room the spec measured 288.8 px of the worst case into", () => {
    const geo = shortGeometry(656, 300, NO_INSETS);
    expect(geo.side.width).toBe(320);
    const room = geo.side.width - 2 * geo.bugPad;
    expect(room).toBe(304);
    // Chunk 2 build rulings, R1: the worst case fits at step 14 at 320 (288.8 of 304 px). The same
    // column and padding hold here. The real fit is a browser measure (PH33, PH25's report-the-width rule).
    expect(288.8).toBeLessThanOrEqual(room);
  });

  it("PH25 (order): the phone bug's steps are 10 to 14 after the nine, each scoped to html.layout-stacked, which short carries", () => {
    expect(PHONE_BAR_FIT_STEPS).toEqual(["fit-10", "fit-11", "fit-12", "fit-13", "fit-14"]);
    for (let fitsAfter = 0; fitsAfter <= 14; fitsAfter++) {
      const applied: string[] = [];
      const out = fitBar(
        () => applied.length < fitsAfter,
        (c) => applied.push(c),
        PHONE_BAR_FIT_STEPS,
      );
      expect(out).toEqual([...TOP_BAR_FIT_STEPS, ...PHONE_BAR_FIT_STEPS].slice(0, fitsAfter));
    }
    for (const m of css.matchAll(/([^{}]+)\{[^}]*\}/g)) if (/\.top-bar\.fit-1[0-5]/.test(m[1] ?? "")) expect((m[1] ?? "").trim()).toMatch(/^html\.layout-stacked /);
    // The class is set in short mode, so the steps apply there (the stacked test holds the rules themselves).
    expect(appAt(656, 300).html.has("layout-stacked")).toBe(true);
  });

  it("PH25: the bug never takes a second row in short: the band is one 48 px row (top inset, 8 px, 48 px) in the column", () => {
    expect(css).toMatch(/html\.layout-short \.top-bar \{[^}]*padding: calc\(var\(--safe-top\) \+ 8px\) var\(--bug-pad, 12px\) 0/);
    expect(PHONE.bug).toBe(48);
  });
});

describe("PH27: floors, the too-small screen and its new copy", () => {
  it("the new copy, exactly, from Decision 1", () => {
    expect(TOO_SMALL_TEXT).toBe("This window is too small for the field. Make it larger, or turn your phone.");
    expect(tooSmallText("tooSmall")).toBe(TOO_SMALL_TEXT);
  });

  // Amended 2026-12-08 (Decision 15; PH27 as amended): these six windows showed the too-small
  // screen. They now play, laid out at the floor and drawn at k under 1. PH1 is unchanged: layoutMode
  // on the window itself still says too small; the App runs it on the layout window.
  it.each([
    [653, 300, "short", 653 / 654, 654, 300.46],
    [640, 300, "short", 640 / 654, 654, 306.56],
    [800, 229, "short", 229 / 230, 803.49, 230],
    [600, 280, "short", 600 / 654, 654, 305.2],
    [319, 480, "stacked", 319 / 320, 320, 481.5],
    [320, 479, "stacked", 479 / 480, 320.67, 480],
  ] as const)("%ix%i plays %s at k %s, laid out at %sx%s, with no too-small screen", (w, h, mode, k, lw, lh) => {
    expect(layoutMode(w, h)).toBe("tooSmall");
    const r = appAt(w, h);
    expect(r.app["layoutModeNow"]).toBe(mode);
    expect(r.small.hidden).toBe(true);
    const fit = r.app["fitNow"] as { k: number; width: number; height: number };
    expect(fit.k).toBeCloseTo(k, 6);
    expect(fit.width).toBeCloseTo(w / k, 6);
    expect(fit.height).toBeCloseTo(h / k, 6);
    expect(fit.width).toBeCloseTo(lw, 1);
    expect(fit.height).toBeCloseTo(lh, 1);
    expect(layoutMode(fit.width, fit.height)).toBe(mode);
    expect(r.html.has("layout-stacked")).toBe(true);
    expect(r.html.has("layout-short")).toBe(mode === "short");
  });

  it("a window under Decision 15's last floor shows the too-small screen with its copy and no phone classes (523x300: turned, it would play)", () => {
    const r = appAt(523, 300);
    expect(r.app["layoutModeNow"]).toBe("tooSmall");
    expect(r.small.hidden).toBe(false);
    expect(r.small.querySelector("p")?.textContent).toBe(TOO_SMALL_TEXT);
    expect(r.html.has("layout-short")).toBe(false);
    expect(r.html.has("layout-stacked")).toBe(false);
  });

  it("656x300 and 800x280 play: short, not too small, with a field of at least 40 yards (the full scripted game is a browser check)", () => {
    for (const [w, h] of [
      [656, 300],
      [800, 280],
    ] as const) {
      const r = appAt(w, h);
      expect(r.app["layoutModeNow"]).toBe("short");
      expect(r.small.hidden).toBe(true);
      expect((r.app["layoutNow"] as { visibleYards: number }).visibleYards).toBeGreaterThanOrEqual(40);
    }
  });

  // Amended 2026-12-08 (Decision 15, PH27): 653 wide was too small; it now plays short at k 653 / 654.
  it("one pixel under the scale floor (653 wide) plays short drawn at k 653 / 654; 654 plays at k 1", () => {
    expect(appAt(654, 300).app["layoutModeNow"]).toBe("short");
    expect((appAt(654, 300).app["fitNow"] as { k: number }).k).toBe(1);
    const r = appAt(653, 300);
    expect(r.app["layoutModeNow"]).toBe("short");
    expect((r.app["fitNow"] as { k: number }).k).toBeCloseTo(653 / 654, 6);
  });
});

describe("PH19: safe-area side insets", () => {
  const ins: Insets = { top: 0, right: 47, bottom: 21, left: 47 };

  it("the side insets come off the width before anything is placed; the field and side column sit inside them", () => {
    const geo = shortGeometry(844, 390, ins);
    expect(geo.column.left).toBeGreaterThanOrEqual(47);
    expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(844 - 47 + 1e-9);
    expect(geo.s).toBeCloseTo(shortScale(844 - 94, 390 - 21), 10);
  });

  it("an inset on one side only (a notch on the left) moves the group right, never past the right edge", () => {
    for (const left of [0, 20, 44, 59]) {
      const geo = shortGeometry(800, 390, { top: 0, right: 0, bottom: 0, left });
      expect(geo.column.left).toBeGreaterThanOrEqual(left);
      expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(800 + 1e-9);
    }
    for (const right of [20, 44, 59]) {
      const geo = shortGeometry(800, 390, { top: 0, right, bottom: 0, left: 0 });
      expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(800 - right + 1e-9);
    }
  });

  it("the top inset pushes the bug's band down and the field's top; the bottom inset ends the field", () => {
    const geo = shortGeometry(844, 390, { top: 20, right: 47, bottom: 21, left: 47 });
    expect(geo.bandBottom).toBe(20 + 8 + 48);
    expect(geo.field).toEqual({ top: 20, bottom: 390 - 21 });
    expect(shortLayout(geo, STYLE).field.height).toBe(390 - 41);
  });

  it("through the App: the insets are read from the probe and the bug's band lands inside them", () => {
    const r = appAt(844, 390, { insets: ins });
    const geo = shortGeometry(844, 390, ins);
    expect(r.app["layoutModeNow"]).toBe("short");
    expect(r.bar.style["left"]).toBe(`${geo.side.left}px`);
    expect(geo.side.left).toBeGreaterThanOrEqual(47 + geo.column.width);
  });

  it("readInsets: negative or absent insets read as 0", () => {
    expect(readInsets({ paddingTop: "", paddingRight: "-3px", paddingBottom: "auto", paddingLeft: "12.5px" })).toEqual({ top: 0, right: 0, bottom: 0, left: 12.5 });
  });

  it("CSS: the env() insets are defined once; the top band, the call sheet's bottom padding and the play bar include them", () => {
    for (const side of ["top", "right", "bottom", "left"]) expect(css).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px);`);
    expect(css).toMatch(/html\.layout-short \.top-bar \{[^}]*padding: calc\(var\(--safe-top\) \+ 8px\)/);
    expect(css).toMatch(/html\.layout-stacked \.phone-call \{[^}]*padding: 12px calc\(var\(--safe-right\) \+ 12px\) calc\(12px \+ var\(--safe-bottom\)\)/);
    expect(css).toMatch(/\.play-bar \{[^}]*padding: 8px calc\(var\(--safe-right\) \+ 12px\) calc\(8px \+ var\(--safe-bottom\)\)/);
  });

  it("CSS: the side column's parts take no side inset a second time (the geometry already did), and the bottom inset stays", () => {
    const m = /html\.layout-short \.top-bar,[^{]*\{([^}]*)\}/.exec(css);
    expect(m, "the short reset rule").not.toBeNull();
    const body = m?.[1] ?? "";
    expect(body).toMatch(/--safe-left: 0px/);
    expect(body).toMatch(/--safe-right: 0px/);
    expect(body).not.toMatch(/--safe-(top|bottom)/);
    for (const sel of ["html.layout-short .top-bar", "html.layout-short .panel", "html.layout-short .play-rail", "html.layout-short .mark-card-overlay"]) expect(m?.[0]).toContain(sel);
  });
  // Left to a device (PH19, manual): a notched iPhone upright and sideways both ways; the real values of env().
});

// ---------------------------------------------------------------- the side column's order

/** The classes of a built element that name a part of the phone screen. */
const PARTS = ["phone-strip", "phone-tracker", "phone-last", "phone-matchup", "phone-call", "phone-this-play", "play-bar", "board-gap"] as const;
const partOf = (e: FakeEl): string => PARTS.find((p) => e.has(p)) ?? e.classes.join(".");

describe("Layout (Short): the side column's order", () => {
  it.each([
    [656, 300],
    [750, 360],
    [800, 280],
  ])("%ix%i calling: bug above the panel, then the strip, the Last play line, the call sheet; no tracker line, no board gap", (w, h) => {
    const r = appAt(w, h);
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    expect(els.map(partOf)).toEqual(["phone-strip", "phone-last", "phone-call"]);
    // The matchup strip (R6) is hidden and takes no space: nothing in the panel names it.
    expect(els.some((e) => e.classes.some((c) => /matchup/.test(c)))).toBe(false);
    // The bug is the first thing in the column: its band is placed over the side column's left and width.
    const geo = shortGeometry(w, h, NO_INSETS);
    expect(r.bar.style["left"]).toBe(`${geo.side.left}px`);
    // The panel is placed under the bug's band, in the side column.
    r.hh.call("placeOverlays");
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    expect(panel.style["left"]).toBe(`${geo.side.left}px`);
    expect(panel.style["width"]).toBe(`${geo.side.width}px`);
    expect(panel.style["top"]).toBe(`${geo.bandBottom}px`);
  });

  it("calling: the sheet's rows keep key order and Esc Menu leaves the sheet for the strip's Menu button (Decision 5); Back rows stay as tiles", () => {
    const r = appAt(750, 360);
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const strip = els.find((e) => e.has("phone-strip")) as FakeEl;
    expect(strip.querySelectorAll("button").some((b) => /^Menu$/.test(b.textContent))).toBe(true);
    const sheet = els.find((e) => e.has("phone-call")) as FakeEl;
    const keys = sheet.querySelectorAll(".tiles button").map((b) => b.getAttribute("data-key"));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys).not.toContain("Esc");
    const numeric = keys.filter((k): k is string => k !== null && /^\d$/.test(k)).map(Number);
    expect(numeric).toEqual([...numeric].sort((a, b) => a - b));
  });

  it("calling: the Last play line is one block in the column, and its button in the strip shows only when it hides (R2, R5)", () => {
    expect(css).toMatch(/\.panel\.phone-last-hidden \.strip-btn\.strip-last \{[^}]*display: inline-flex/);
    expect(css).toMatch(/\.strip-btn\.strip-last \{[^}]*display: none/);
  });

  it("play: the strip's down line, the This play lines, then the play bar last (Speed left, Skip right), all in the side column", () => {
    const r = appAt(750, 360);
    Object.assign(r.app, { animating: true });
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    r.hh.call("renderPhoneRail");
    const geo = shortGeometry(750, 360, NO_INSETS);
    expect(rail.hidden).toBe(false);
    expect(rail.style["left"]).toBe(`${geo.side.left}px`);
    expect(rail.style["width"]).toBe(`${geo.side.width}px`);
    expect(rail.style["top"]).toBe(`${geo.bandBottom}px`);
    const order = rail.elements.map(partOf).filter((p) => p !== "board-gap");
    expect(order).toEqual(["phone-strip", "phone-this-play", "play-bar"]);
    const bar = rail.elements.find((e) => e.has("play-bar")) as FakeEl;
    const labels = bar.querySelectorAll("button").map((b) => b.textContent);
    expect(labels).toHaveLength(2);
    expect(labels[0]).toMatch(/^Speed /);
    expect(labels[1]).toBe("Skip");
    // No rail block, no matchup strip on the play screen (R6, "Unchanged").
    expect(rail.elements.some((e) => e.classes.some((c) => /matchup|on-the-field/.test(c)))).toBe(false);
  });

  it("play bar: two half-width buttons at least 48 px tall (PH9)", () => {
    expect(css).toMatch(/\.bar-btn \{[^}]*flex: 1 1 0;[^}]*min-height: 48px/);
    expect(css).toMatch(/\.play-bar \{[^}]*display: flex/);
  });

  it("the strip and its buttons keep the 44 px target in the side column (PH9)", () => {
    expect(css).toMatch(/\.phone-strip \{[^}]*height: 44px/);
    expect(css).toMatch(/\.strip-btn \{[^}]*min-width: 44px/);
    expect(css).toMatch(/\.strip-btn \{[^}]*min-height: 44px/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row \{[^}]*min-height: 48px/);
  });
});

// ---------------------------------------------------------------- PH7: one field through the snap and the return

describe("PH7: in short mode the field column is never hidden and its s never changes, calling to play and back", () => {
  let now = 1000;
  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [656, 300],
    [750, 360],
    [800, 280],
    [860, 330],
  ])("%ix%i: the visible window is the whole column on every frame of the snap and the return, the canvas stays shown", (w, h) => {
    const r = appAt(w, h);
    const geo = shortGeometry(w, h, NO_INSETS);
    const canvas = (r.app["root"] as { canvas: FakeEl }).canvas;
    const sBefore = (r.app["layoutNow"] as { s: number }).s;
    // What fitShort leaves for the calling screen: the whole column is the board.
    r.app["phoneFit"] = { step: 0, tracker: false, lastPlay: "first", board: geo.field };
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    expect(r.app["phoneScreen"]).toBe("calling");
    expect(r.app["phoneWin"]).toEqual(geo.field);
    expect(canvas.style["visibility"]).toBe("");
    // The snap, then the return. A tween may run (the camera may differ between the board's and the
    // play's), but the field's edges never move: the window is the whole column on every frame.
    const frames = (): void => {
      expect(r.app["phoneWin"]).toEqual(geo.field);
      expect(canvas.style["visibility"]).toBe("");
      expect(r.hh.call<{ s: number }>("fieldLayout").s).toBe(geo.s);
    };
    for (const [animating, screen] of [
      [true, "play"],
      [false, "calling"],
    ] as const) {
      r.app["animating"] = animating;
      const t0 = now;
      r.hh.call("placePhoneField");
      expect(r.app["phoneScreen"]).toBe(screen);
      frames();
      for (let t = 0; t <= 400; t += 20) {
        now = t0 + t;
        (r.app["stepPhoneTween"] as () => void).call(r.app);
        frames();
      }
      expect(r.app["phoneTween"]).toBeNull();
    }
    // The scale, and the layout the field is drawn with, are what they were.
    expect((r.app["layoutNow"] as { s: number }).s).toBe(sBefore);
    expect(r.hh.call<{ s: number }>("fieldLayout").s).toBe(geo.s);
  });

  it("the canvas is not clipped in either screen: its clip is the whole column", () => {
    const r = appAt(750, 360);
    r.app["phoneFit"] = { step: 0, tracker: false, lastPlay: "first", board: shortGeometry(750, 360, NO_INSETS).field };
    const canvas = (r.app["root"] as { canvas: FakeEl }).canvas;
    for (const animating of [false, true, false]) {
      r.app["animating"] = animating;
      r.hh.call("placePhoneField");
      expect(canvas.style["clipPath"]).toBe("inset(0px 0 0px 0)");
    }
  });

  it("the line of scrimmage stays inside the field's visible rect at every yard line, both screens (the camera puts it 70% down)", () => {
    for (const [w, h] of SIDEWAYS) {
      const l = shortLayout(shortGeometry(w, h, NO_INSETS), STYLE);
      for (let los = 1; los <= 99; los++) {
        const cam = cameraAt(los, l.visibleYards, STYLE.losFromTop);
        const y = (cam - los) * l.s;
        expect(y, `${w}x${h} los ${los}`).toBeGreaterThanOrEqual(0);
        expect(y, `${w}x${h} los ${los}`).toBeLessThanOrEqual(l.field.height + 1e-6);
      }
    }
  });

  it("the side column swaps in one frame and the guard starts with it (the return needs no wait for a field that doesn't shrink)", () => {
    const r = appAt(750, 360);
    r.app["animating"] = true;
    r.hh.call("placePhoneField");
    r.app["animating"] = false;
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    (r.app["root"] as { panel: FakeEl }).panel.replaceChildren(...els);
    r.hh.call("placePhoneField");
    // Not the stacked return's dur.snap plus 40 ms: nothing is waiting on a field change.
    expect(r.app["callingAt"]).toBe(callingAppearsAt(1000, { fromPlay: true, still: false, withBoard: false, snapMs: DUR.snap }));
    expect(r.app["callingAt"]).toBe(1000);
  });

  it("the guard value is data, not a literal (PH13, short too)", () => {
    expect(MOTION.touch.rowGuardMs).toBe(300);
  });
});

// ---------------------------------------------------------------- rotation: Decision 12, PH20, States

describe("Rotation between stacked and short keeps the call and the play (Decision 12, PH20, States)", () => {
  it.each([
    [390, 660, 750, 360],
    [320, 480, 656, 300],
    [430, 860, 860, 330],
  ] as const)("calling at %ix%i turned to %ix%i: the game, the menu and the highlight are kept; a held finger is cancelled and picks nothing", (w0, h0, w1, h1) => {
    const r = appAt(w0, h0);
    expect(r.app["layoutModeNow"]).toBe("stacked");
    const game = r.hh.game;
    const menu = game["menu"];
    const request = game["request"];
    r.app["highlight"] = 2;
    const picks: string[] = [];
    r.app["pick"] = (k: string) => void picks.push(k);
    // A finger down on a tile.
    const tile = new FakeEl("button");
    tile.setAttribute("class", "row");
    tile.setAttribute("data-key", "3");
    tile.setAttribute("data-i", "2");
    const group = new FakeEl("div");
    group.setAttribute("class", "rows tiles");
    group.append(tile);
    r.hh.panel.append(group);
    Object.assign(r.app, { rowKeyAt: (e: { at: FakeEl | null }) => e.at?.getAttribute("data-key") ?? null, tileAt: (e: { at: FakeEl | null }) => e.at, updatePreview: () => undefined, renderStatus: () => undefined, callingAt: -1e9 });
    const ev = { at: tile, pointerType: "touch", button: 0, ctrlKey: false, metaKey: false, altKey: false, clientX: 0, clientY: 0 };
    r.hh.call("rowDown", ev);
    // Turn the phone.
    installFakeDom(w1, h1);
    (globalThis as unknown as { document: Any })["document"]["documentElement"] = r.html;
    (r.app["root"] as Any)["small"] = r.small;
    r.hh.call("onResize");
    expect(r.app["layoutModeNow"]).toBe("short");
    r.hh.call("rowUp", ev);
    expect(picks).toEqual([]);
    expect(r.hh.game["menu"]).toBe(menu);
    expect(r.hh.game["request"]).toBe(request);
    expect(r.app["highlight"]).toBe(2);
    expect(r.html.has("layout-short")).toBe(true);
  });

  it("short back to stacked: the classes follow, the side column's band is released, the animator re-lays out", () => {
    const r = appAt(750, 360);
    expect(r.html.has("layout-short")).toBe(true);
    expect(r.bar.style["left"]).not.toBe("");
    installFakeDom(390, 660);
    (globalThis as unknown as { document: Any })["document"]["documentElement"] = r.html;
    (r.app["root"] as Any)["small"] = r.small;
    const before = r.calls.relayout;
    r.hh.call("onResize");
    expect(r.app["layoutModeNow"]).toBe("stacked");
    expect(r.html.has("layout-short")).toBe(false);
    expect(r.html.has("layout-stacked")).toBe(true);
    expect(r.bar.style["left"]).toBe("");
    expect(r.bar.style["width"]).toBe("");
    expect(r.calls.relayout).toBe(before + 1);
    expect(r.app["shortGeo"]).toBeNull();
  });

  it("a turn with the mode unchanged (the browser's bars moving) does not cancel anything or re-lay out", () => {
    const r = appAt(750, 360);
    const before = r.calls.relayout;
    installFakeDom(750, 340);
    (globalThis as unknown as { document: Any })["document"]["documentElement"] = r.html;
    (r.app["root"] as Any)["small"] = r.small;
    r.hh.call("onResize");
    expect(r.app["layoutModeNow"]).toBe("short");
    expect(r.calls.relayout).toBe(before);
  });

  it("PH20 (the animator): a turn mid-play keeps t and puts the ball in view at the new visible yards", () => {
    // A pass play: the ball goes 40 yards up the field after the snap at 500 ms.
    const tl = {
      los: 30,
      snapAt: 500,
      liveEnd: 3500,
      total: 4000,
      ball: [
        { t: 0, x: 26, y: 30 },
        { t: 500, x: 26, y: 30 },
        { t: 3500, x: 26, y: 72 },
      ],
    } as unknown as Timeline;
    // Start in the stacked layout's field (with its play view), play to the middle, then turn.
    let layout: Layout = stackedLayout(stackedGeometry(390, 660, NO_INSETS), STYLE);
    const canvas = { width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement;
    const a = new Animator(canvas, () => layout, () => TEMPLATES, () => ({}) as FrameOpts);
    a.still(tl, {} as FieldScene, 0);
    (a as unknown as Any)["t"] = 2000;
    const tBefore = (a as unknown as { t: number }).t;
    layout = shortLayout(shortGeometry(750, 360, NO_INSETS), STYLE);
    a.relayout();
    expect((a as unknown as { t: number }).t).toBe(tBefore);
    const yards = layout.visibleYards;
    const cam = a.rawCamera();
    expect(cam).toBeCloseTo(followCamera(tl, 2000, yards, STYLE.losFromTop, STYLE.panEdgeYards), 8);
    // The ball at t is inside the field's visible rect at the new view.
    const ballY = 30 + (42 * (2000 - 500)) / 3000;
    expect(ballY).toBeLessThanOrEqual(cam);
    expect(ballY).toBeGreaterThanOrEqual(cam - yards);
  });
});

// ---------------------------------------------------------------- PH2: desktop unchanged

describe("PH2: desktop is exactly today's layout at 800x536 and up (short mode adds nothing to it)", () => {
  // The desktop rule written out: s = min(width / 55.3, (height - 64) / 50), the column flush left
  // with a side margin of 300 or more, else centered.
  const golden = (w: number, h: number): { s: number; col: number; left: number; side: boolean } => {
    const s = Math.min(w / 55.3, (h - 64) / 50);
    const col = Math.floor(55.3 * s);
    const spare = w - col;
    return { s, col, left: spare >= 300 ? 0 : Math.floor(spare / 2), side: spare >= 300 };
  };
  it.each([
    [800, 536],
    [1024, 600],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ])("%ix%i: layoutFor and playStage give the desktop values; the mode is desktop", (w, h) => {
    expect(layoutMode(w, h)).toBe("desktop");
    const l = layoutFor(w, h, STYLE);
    const g = golden(w, h);
    expect(l.tooSmall).toBe(false);
    expect(l.s).toBeCloseTo(g.s, 10);
    expect(l.field).toEqual({ left: 0, top: 64, width: w, height: h - 64 });
    expect(l.column.width).toBe(g.col);
    expect(l.column.left).toBe(g.left);
    expect(l.side !== null).toBe(g.side);
    expect(l.markPx).toBeCloseTo(Math.max(14, 1.4 * g.s), 10);
    expect(l.view).toBeUndefined();
    expect(l.visibleYards).toBeCloseTo((h - 64) / g.s, 8);
    // The rail beside the column when it fits, as today.
    const st = playStage(l, 1);
    expect(st.column.width).toBe(g.col);
  });

  it("800x536 is 9.44 px per yard and 50 yards (the desktop floor, untouched)", () => {
    const l = layoutFor(800, 536, STYLE);
    expect(l.s).toBeCloseTo(9.44, 10);
    expect(l.visibleYards).toBeCloseTo(50, 10);
  });

  it.each([
    [800, 536],
    [1024, 600],
    [1280, 720],
  ])("the App at %ix%i has neither phone class, no band offset, and no too-small screen", (w, h) => {
    const r = appAt(w, h);
    expect(r.app["layoutModeNow"]).toBe("desktop");
    expect(r.html.has("layout-short")).toBe(false);
    expect(r.html.has("layout-stacked")).toBe(false);
    expect(r.bar.style["left"]).toBe("");
    expect(r.bar.style["width"]).toBe("");
    expect(r.small.hidden).toBe(true);
    expect(r.app["shortGeo"]).toBeNull();
    expect((r.app["layoutNow"] as { s: number }).s).toBeCloseTo(golden(w, h).s, 10);
  });

  it("every layout-short rule is scoped to html.layout-short, so none can touch the desktop", () => {
    for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{[^}]*\}/g)) {
      const sel = (m[1] ?? "").trim();
      if (/layout-short/.test(sel)) for (const part of sel.split(",")) expect(part.trim(), sel).toMatch(/^html\.layout-short /);
    }
  });
});

// ---------------------------------------------------------------- R7 and PH18: touch-action

describe("R7 and PH18: no rule sets touch-action: none; the short call tiles use pinch-zoom or manipulation", () => {
  it("no touch-action: none anywhere in the stylesheet", () => {
    expect(css).not.toMatch(/touch-action:\s*none/);
  });
  it("the tiles (shared with short) take a slide, so touch-action is pinch-zoom (or pan-y pinch-zoom where the sheet scrolls)", () => {
    const m = /html\.layout-stacked \.rows\.tiles > \.row \{[^}]*touch-action: ([^;]+);/.exec(css);
    expect(m?.[1]).toMatch(/^(pan-y )?pinch-zoom$/);
  });
});

// ================================================================ Chunk 3 rulings R8 to R12 and PH10 (short)

/** The strip's fit steps in the order R2 and R8 give them: three, then two. */
const STRIP_ORDER = ["strip-fit-1", "strip-fit-2", "strip-fit-3", "strip-fit-4", "strip-fit-5"];

describe("R8: the strip's fit steps 4 and 5 follow 1 to 3 (stacked and short, 320 and 360 wide)", () => {
  it("the five steps in order: R2's three, then the side padding, then 100% text", () => {
    expect([...STRIP_FIT_STEPS, ...STRIP_FIT_MORE]).toEqual(STRIP_ORDER);
    // R2's list is still the first three: R8 says "two steps follow step 3", so the pins on
    // STRIP_FIT_STEPS (phone-stacked.spec.test.ts:605, phone-stacked.independent.test.ts:727) stay as they are.
    expect([...STRIP_FIT_STEPS]).toEqual(STRIP_ORDER.slice(0, 3));
    expect([...STRIP_FIT_MORE]).toEqual(STRIP_ORDER.slice(3));
  });

  it("CSS step 4: the side padding is 8 px plus the side insets (not 12); nothing gets smaller", () => {
    const m = /\.phone-strip\.strip-fit-4 \{([^}]*)\}/.exec(css);
    expect(m?.[1]).toMatch(/padding: 0 calc\(var\(--safe-right\) \+ 8px\) 0 calc\(var\(--safe-left\) \+ 8px\)/);
    expect(m?.[1]).not.toMatch(/font-size|width/);
  });

  it("CSS step 5: the down, the spot, the side words and both buttons use min(text scale, 1) in place of the 125% cap; the down stays at 22 px; targets stay 44 px", () => {
    const block = (sel: string): string => new RegExp(`${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    for (const sel of [".phone-strip.strip-fit-5 .sit-dd", ".phone-strip.strip-fit-5 .strip-btn", ".phone-strip.strip-fit-5 .sit-side"]) expect(css, sel).toContain(sel);
    expect(css).toMatch(/\.phone-strip\.strip-fit-5 \.sit-dd,[^{]*\.sit-yard \{[^}]*font-size: calc\(22px \* min\(var\(--text-scale\), 1\)\)/);
    expect(block(".phone-strip.strip-fit-5 .sit-side")).toMatch(/font-size: calc\(15px \* min\(var\(--text-scale\), 1\)\)/);
    expect(block(".phone-strip.strip-fit-5 .strip-btn")).toMatch(/font-size: calc\(15px \* min\(var\(--text-scale\), 1\)\)/);
    expect(block(".phone-strip.strip-fit-5 .strip-btn")).not.toMatch(/min-width|min-height|width|height|padding/);
    // Step 3 (the 22 px down) was already at the 125% cap; step 5 is the only one at 100%.
    expect(css).toMatch(/\.phone-strip\.strip-fit-3 \.sit-dd,\s*\.phone-strip\.strip-fit-3 \.sit-dd-old \{[^}]*min\(var\(--text-scale\), 1\.25\)/);
  });

  describe("the loop, with the widths the spec reports standing in for a browser's scrollWidth", () => {
    // Fake DOM has no layout. Widths follow the classes from R2 and R8's own figures: 365 px after
    // step 3 (R8, measured at 125%), about 357 after step 4 (R8's estimate) and about 300 after
    // step 5 (R8's estimate); each of steps 1 to 3 saves 20 px (invented: only the order is under test).
    // The browser measurement of the real strip is left to a device or headless check (PH33).
    const proto = FakeEl.prototype as unknown as Any;
    const saved = { sw: Object.getOwnPropertyDescriptor(proto, "scrollWidth"), cw: Object.getOwnPropertyDescriptor(proto, "clientWidth") };
    let clientW = 320;
    const widthOf = (el: FakeEl, base: number): number => {
      const n = STRIP_ORDER.filter((c) => el.has(c)).length;
      if (n >= 5) return base - 60 - 8 - 57;
      if (n === 4) return base - 60 - 8;
      return base - 20 * Math.min(n, 3);
    };
    let base = 425;
    beforeEach(() => {
      Object.defineProperty(proto, "scrollWidth", { configurable: true, get(this: FakeEl) { return this.has("phone-strip") ? widthOf(this, base) : 0; } });
      Object.defineProperty(proto, "clientWidth", { configurable: true, get(this: FakeEl) { return this.has("phone-strip") ? clientW : 0; } });
    });
    afterEach(() => {
      for (const [k, d] of [["scrollWidth", saved.sw], ["clientWidth", saved.cw]] as const) {
        if (d === undefined) delete proto[k];
        else Object.defineProperty(proto, k, d);
      }
    });

    const cases: [number, number, number, string[]][] = [
      // clientWidth, base (the strip before step 1), text scale, the steps that must run
      [360, 425, 1.25, STRIP_ORDER.slice(0, 4)],
      [320, 425, 1.25, STRIP_ORDER],
      [320, 425, 2, STRIP_ORDER],
      [360, 425, 2, STRIP_ORDER.slice(0, 4)],
      [320, 335, 1, STRIP_ORDER.slice(0, 1)],
      [360, 335, 1, []],
    ];
    for (const mode of ["stacked", "short"] as const)
      for (const [cw, b, ts, want] of cases)
        it(`${mode}, strip ${cw} px, text ${ts * 100}%: steps ${want.length} run, in order, and stop at the first that fits`, () => {
          const [w, h] = mode === "stacked" ? [cw, 640] : [cw === 320 ? 656 : 800, cw === 320 ? 300 : 300];
          const r = appAt(w, h);
          clientW = cw;
          base = b;
          r.app["settings"] = { ...(r.app["settings"] as Any), textSize: ts * 100 };
          Object.assign(r.app, { animating: true });
          const rail = (r.app["root"] as { rail: FakeEl }).rail;
          r.hh.call("renderPhoneRail");
          const strip = rail.elements.find((e) => e.has("phone-strip")) as FakeEl;
          expect(STRIP_ORDER.filter((c) => strip.has(c))).toEqual(want);
          expect(widthOf(strip, base)).toBeLessThanOrEqual(clientW);
        });

    it("a strip that fits nowhere runs all five and still has Menu and Last play inside it; Menu is never the thing that gives", () => {
      const r = appAt(320, 480);
      clientW = 320;
      base = 600;
      const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
      const strip = els.find((e) => e.has("phone-strip")) as FakeEl;
      const labels = strip.querySelectorAll("button").map((b) => b.textContent);
      expect(labels).toContain("Menu");
      expect(labels).toContain("Last play");
      // The Menu button is a child of the strip, at its right end after the Last play button.
      const btns = strip.querySelector(".strip-btns") as FakeEl;
      expect(btns.querySelectorAll("button").map((b) => b.textContent).slice(-1)).toEqual(["Menu"]);
    });
  });

  it("both buttons, Menu pinned right and 44 px, at 320 and 360 (the strip's CSS: auto left margin, 6 px apart, min 44 by 44)", () => {
    expect(css).toMatch(/\.phone-strip \.strip-btns \{[^}]*gap: 6px;[^}]*margin-left: auto/);
    expect(css).toMatch(/\.strip-btn \{[^}]*min-width: 44px;[^}]*min-height: 44px/);
    // Menu is the one button that never gets display: none; only Last play toggles.
    expect(css).not.toMatch(/\.strip-menu[^{]*\{[^}]*display: none/);
  });
});

describe("R10: the short Last play line steps down through its smaller forms, one at a time, before it becomes the strip's button", () => {
  const sheet = (note: boolean, compact: boolean): number => 240 - (note ? 0 : 21) - (compact ? 16 : 0);
  const smaller = [
    { form: "noWhy" as const, height: 50 },
    { form: "first" as const, height: 30 },
  ];

  it("room for the full line: it stays full at step 0", () => {
    expect(shortFit({ room: 240 + 70, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 0, lastPlay: "full", note: true, compact: false });
  });
  it("one pixel short of the full line: the result line without the why", () => {
    expect(shortFit({ room: 240 + 70 - 1, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 0, lastPlay: "noWhy" });
    expect(shortFit({ room: 240 + 50, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 0, lastPlay: "noWhy" });
  });
  it("then the first sentence, still at step 0 (it is a fit step, the note line keeps showing)", () => {
    expect(shortFit({ room: 240 + 49, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 0, lastPlay: "first", note: true });
    expect(shortFit({ room: 240 + 30, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 0, lastPlay: "first" });
  });
  it("only when not even the first sentence fits does the line become the strip's button (step 1), then the note line, tiles, scroll", () => {
    expect(shortFit({ room: 240 + 29, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 1, lastPlay: "hidden", note: true });
    expect(shortFit({ room: 240 - 1, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 2, lastPlay: "hidden", note: false, compact: false });
    expect(shortFit({ room: 240 - 21 - 1, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 3, compact: true });
    expect(shortFit({ room: 100, lastPlay: "full", last: 70, smaller, sheet })).toMatchObject({ step: 4, lastPlay: "hidden" });
  });
  it("a line that starts at the first sentence has nothing smaller: it goes straight to the button", () => {
    expect(shortFit({ room: 240 + 29, lastPlay: "first", last: 30, sheet })).toMatchObject({ step: 1, lastPlay: "hidden" });
  });
  it("the largest form that fits wins at every room, and the form only ever gets smaller as the room shrinks", () => {
    const rank = { full: 3, noWhy: 2, first: 1, hidden: 0 } as const;
    let prev = 4;
    for (let room = 330; room >= 150; room--) {
      const f = shortFit({ room, lastPlay: "full", last: 70, smaller, sheet });
      expect(rank[f.lastPlay], `room ${room}`).toBeLessThanOrEqual(prev);
      prev = rank[f.lastPlay];
    }
  });
});

describe("R11: the This play lines and the play bar fade in together at the snap, over dur.screen on ease.out, no rise", () => {
  let now = 5000;
  beforeEach(() => {
    now = 5000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  function railAt(w: number, h: number, reduced = false): { r: ShortApp; rail: FakeEl } {
    const r = appAt(w, h, { reduced });
    r.app["animating"] = true;
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    return { r, rail };
  }
  const pieces = (rail: FakeEl): { lines: FakeEl; bar: FakeEl; strip: FakeEl } => ({ lines: rail.elements.find((e) => e.has("phone-this-play")) as FakeEl, bar: rail.elements.find((e) => e.has("play-bar")) as FakeEl, strip: rail.elements.find((e) => e.has("phone-strip")) as FakeEl });

  it.each([
    ["short", 750, 360],
    ["stacked", 390, 660],
  ] as const)("%s: on the snap's first frame the lines and the bar carry the same fade, with 0 ms elapsed; the strip's down line does not", (_m, w, h) => {
    const { r, rail } = railAt(w, h);
    r.hh.call("renderPhoneRail");
    const p = pieces(rail);
    expect(p.lines.has("screen-fade")).toBe(true);
    expect(p.bar.has("screen-fade")).toBe(true);
    expect(p.lines.style["--since"]).toBe("0ms");
    expect(p.bar.style["--since"]).toBe("0ms");
    expect(p.strip.has("screen-fade")).toBe(false);
    for (const el of [p.lines, p.bar]) expect(el.classes.filter((c) => /rise/.test(c))).toEqual([]);
  });

  it.each([
    ["short", 750, 360],
    ["stacked", 390, 660],
  ] as const)("%s: a rebuild part-way resumes the fade where it was; after dur.screen there is no fade", (_m, w, h) => {
    const { r, rail } = railAt(w, h);
    r.hh.call("renderPhoneRail");
    now += 100;
    r.hh.call("renderPhoneRail");
    let p = pieces(rail);
    expect(p.lines.style["--since"]).toBe("100ms");
    expect(p.bar.style["--since"]).toBe("100ms");
    now += DUR.screen;
    r.hh.call("renderPhoneRail");
    p = pieces(rail);
    expect(p.bar.has("screen-fade")).toBe(false);
    expect(p.lines.has("screen-fade")).toBe(false);
  });

  it.each([
    ["short", 750, 360],
    ["stacked", 390, 660],
  ] as const)("%s: reduced motion cuts: no fade class on either", (_m, w, h) => {
    const { r, rail } = railAt(w, h, true);
    r.hh.call("renderPhoneRail");
    const p = pieces(rail);
    for (const el of [p.lines, p.bar]) expect(el.classes.filter((c) => /fade|rise/.test(c))).toEqual([]);
  });

  it("Skip and Speed are in the DOM, enabled, and take presses from the first frame (the fade is opacity only, never a pointer guard)", () => {
    const { r, rail } = railAt(750, 360);
    r.hh.call("renderPhoneRail");
    const bar = pieces(rail).bar;
    for (const b of bar.querySelectorAll("button")) expect(b.getAttribute("disabled")).toBeNull();
    const block = /\.screen-fade \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).not.toMatch(/pointer-events|visibility/);
    expect(css).not.toMatch(/\.play-bar[^{]*\{[^}]*pointer-events: none/);
  });

  it("CSS: dur.screen on ease.out, starting at once (no positive delay), opacity only, and the keyframes carry no transform", () => {
    expect(css).toMatch(/\.screen-fade \{[^}]*animation: fade-in var\(--dur-screen\) var\(--ease-out\) calc\(-1 \* var\(--since\)\) both/);
    const kf = /@keyframes fade-in \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(kf).toMatch(/opacity/);
    expect(kf).not.toMatch(/transform|translate/);
  });

  it("the return is unchanged: the play bar hides in one frame (no fade-out class), and the stacked rise classes stay on the calling screen's parts", () => {
    expect(css).toMatch(/html\.layout-stacked \.rise-after \{[^}]*rise-in var\(--dur-screen\) var\(--ease-out\) var\(--dur-snap\)/);
    expect(css).toMatch(/html\.layout-stacked \.rise-now \{[^}]*rise-in var\(--dur-screen\) var\(--ease-out\)/);
    const { r, rail } = railAt(750, 360);
    r.hh.call("renderPhoneRail");
    r.app["animating"] = false;
    r.hh.call("renderPhoneRail");
    expect(rail.hidden).toBe(true);
  });
});

describe("R12: in short the camera does not change at the snap or the return, and the line of scrimmage stays in the field's rect", () => {
  let now = 1000;
  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  /** A short App with a real Animator on the real layout, holding a set at `los`. */
  function withField(w: number, h: number, los: number): { r: ShortApp; anim: Animator; l: ReturnType<typeof shortLayout>; geo: ReturnType<typeof shortGeometry> } {
    const r = appAt(w, h);
    const geo = shortGeometry(w, h, NO_INSETS);
    const l = shortLayout(geo, STYLE);
    const canvas = (r.app["root"] as { canvas: FakeEl }).canvas;
    const anim = new Animator(canvas as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => ({}) as FrameOpts);
    r.app["animator"] = anim;
    r.app["layoutNow"] = l;
    r.app["phoneFit"] = { step: 0, tracker: false, lastPlay: "first", board: geo.field };
    anim.idle({ los } as unknown as FieldScene, false, false);
    return { r, anim, l, geo };
  }

  it.each(SIDEWAYS.filter(([w]) => [656, 750, 860].includes(w)))("%ix%i: the board's camera is the play's camera at the set (the line 70% down the whole column), for every line of scrimmage", (w, h) => {
    for (const los of [3, 12, 25, 50, 75, 88, 97]) {
      const { r, anim, l } = withField(w, h, los);
      r.app["animating"] = false;
      r.hh.call("placePhoneField");
      const board = r.hh.call<number | null>("phoneCamera");
      const want = cameraAt(los, l.visibleYards, STYLE.losFromTop);
      expect(board, `los ${los}`).toBeCloseTo(want, 8);
      // The play's camera at the set is the animator's own start camera: the same number.
      expect(anim.rawCamera(), `los ${los}`).toBeCloseTo(want, 8);
    }
  });

  it.each(SIDEWAYS.filter(([w]) => [656, 750, 860].includes(w)))("%ix%i: from the last calling frame through the snap's frames the camera never moves, and the return starts where the play ended", (w, h) => {
    const los = 40;
    const { r, anim, l } = withField(w, h, los);
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    const last = r.hh.call<number | null>("phoneCamera") as number;
    const cams: number[] = [];
    r.app["animating"] = true;
    const t0 = now;
    r.hh.call("placePhoneField");
    for (let t = 0; t <= 400; t += 20) {
      now = t0 + t;
      if (r.app["phoneTween"] !== null) (r.app["stepPhoneTween"] as () => void).call(r.app);
      cams.push(r.hh.call<number | null>("phoneCamera") ?? anim.rawCamera());
    }
    for (const c of cams) expect(c).toBeCloseTo(last, 8);
    // The line of scrimmage is inside the field's rect on the last calling frame and on every snap frame.
    for (const c of [last, ...cams]) {
      const y = (c - los) * l.s;
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(l.field.height);
    }
    // The return: the play's camera at its end is the camera the board starts the return with.
    const playEnd = anim.rawCamera();
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    const t1 = now;
    for (let t = 0; t <= 400; t += 20) {
      now = t1 + t;
      if (r.app["phoneTween"] !== null) (r.app["stepPhoneTween"] as () => void).call(r.app);
      const c = r.hh.call<number | null>("phoneCamera") ?? anim.rawCamera();
      // The board shows the whistle frame at the play's own camera, so nothing moves on the return.
      expect(c, `t ${t}`).toBeCloseTo(playEnd, 8);
    }
  });

  it.each([
    ["a punt: our punter 20 yards behind the line", "O", -20],
    ["a punt we receive: our returner 45 yards past the line", "X", 45],
  ] as const)("%s: no deepest-mark move in short, the camera is the line 70% down", (_label, own, dy) => {
    const los = 30;
    const { r, l } = withField(800, 280, los);
    const g = r.hh.game as Any;
    g["framePossession"] = own === "O" ? (g["human"] as { id: string }) : null;
    // The frame the board shows has a lined-up mark of ours far from the line.
    const tl = { los, snapAt: 0, liveEnd: 0, ball: [], marks: [{ side: own, huddle: false, playerId: "p1", keys: [{ t: 0, x: 26, y: los + dy }] }] };
    r.app["animator"] = { cameraY: () => 0, rawCamera: () => 0, redraw: () => undefined, relayout: () => undefined, shown: () => ({ tl, scene: {}, t: 0 }), replayRecord: () => null };
    r.app["animating"] = false;
    r.app["phoneScreen"] = "calling";
    expect(r.hh.call<number | null>("phoneCamera")).toBeCloseTo(cameraAt(los, l.visibleYards, STYLE.losFromTop), 8);
  });

  it("the coin toss keeps tossCamera: the 50 at 40% of the column", () => {
    const { r, l } = withField(750, 360, 50);
    r.hh.game["state"] = null;
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    expect(r.hh.call<number | null>("phoneCamera")).toBeCloseTo(tossCamera(l.visibleYards), 8);
  });

  it("stacked is unchanged: its board still takes boardCamera and moves with the field's edges (the tween exists there)", () => {
    const r = appAt(390, 660);
    expect(r.app["layoutModeNow"]).toBe("stacked");
    expect(r.hh.call("shortBoardCamera") === undefined).toBe(false);
  });
});

describe("R9: the Last play sheet in short mode: content left, rows right, one sheet over the full usable width", () => {
  it("CSS: a two-column grid with a 16 px gap and no divider; the content scrolls, the rows are pinned to the bottom", () => {
    expect(css).toMatch(/html\.layout-short \.panel\.phone-sheet\.short-split \{[^}]*display: grid;[^}]*grid-template-columns: var\(--split-content-w, 1fr\) var\(--split-rows-w, 1fr\);[^}]*column-gap: 16px/);
    expect(css).toMatch(/html\.layout-short \.short-split > \.split-content \{[^}]*overflow-y: auto/);
    expect(css).toMatch(/html\.layout-short \.short-split > \.split-rows \{[^}]*justify-content: flex-end/);
    expect(css).not.toMatch(/\.split-(content|rows)[^{]*\{[^}]*(border-(left|right)|box-shadow)/);
    // One surface: the content's section has no background of its own.
    expect(css).toMatch(/\.short-split:not\(\.screen\) > \.split-content > \.sheet \{[^}]*background: transparent/);
  });

  it("the stacked sheet keeps its single-column form: the split rules exist only under html.layout-short", () => {
    for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{[^}]*\}/g)) {
      const sel = (m[1] ?? "").trim();
      if (/short-split|split-content|split-rows/.test(sel)) for (const part of sel.split(",")) expect(part.trim(), sel).toMatch(/^html\.layout-short /);
    }
  });

  it.each(SIDEWAYS)("%ix%i: the sheet is placed under the bug over the full usable width; the content column is the field column's width and the rows column the side column's, 16 px apart", (w, h) => {
    const r = appAt(w, h, { insets: { top: 0, right: 0, bottom: 0, left: 0 } });
    const geo = shortGeometry(w, h, NO_INSETS);
    r.app["stack"] = [{ id: "game" }, { id: "details" }];
    r.hh.call("placeOverlays");
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    expect(panel.has("short-split")).toBe(true);
    expect(panel.has("phone-sheet")).toBe(true);
    expect(panel.style["left"]).toBe("0px");
    expect(panel.style["width"]).toBe(`${w}px`);
    expect(panel.style["top"]).toBe(`${geo.bandBottom}px`);
    expect(panel.style["--split-content-w"]).toBe(`${geo.column.width}px`);
    expect(panel.style["--split-rows-w"]).toBe(`${geo.side.width}px`);
    expect(panel.style["--split-left"]).toBe(`${geo.column.left}px`);
    // The rows sit where the side column is: content + 16 px gap + rows lands on the side column's left.
    expect(geo.column.left + geo.column.width + 16).toBe(geo.side.left);
  });

  it("inside the side insets: the sheet starts at the left inset and spans the width less both", () => {
    const ins: Insets = { top: 0, right: 47, bottom: 21, left: 47 };
    const r = appAt(844, 390, { insets: ins });
    r.app["stack"] = [{ id: "game" }, { id: "details" }];
    r.hh.call("placeOverlays");
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    expect(panel.style["left"]).toBe("47px");
    expect(panel.style["width"]).toBe(`${844 - 94}px`);
  });

  it("other sheets (pause, settings) stay over the side column; the stacked mode never splits", () => {
    const r = appAt(750, 360);
    const geo = shortGeometry(750, 360, NO_INSETS);
    r.app["stack"] = [{ id: "game" }, { id: "pause" }];
    r.hh.call("placeOverlays");
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    expect(panel.has("short-split")).toBe(false);
    expect(panel.style["left"]).toBe(`${geo.side.left}px`);
    const s = appAt(390, 660);
    s.app["stack"] = [{ id: "game" }, { id: "details" }];
    s.hh.call("placeOverlays");
    expect((s.app["root"] as { panel: FakeEl }).panel.has("short-split")).toBe(false);
  });
});

describe("PH10 (short): the breadcrumb cell holds every status the menu can show, so no tile moves when the status changes", () => {
  it("the cell stacks the crumb, the status and every candidate in one grid cell; candidates take space only while the note line is hidden", () => {
    expect(css).toMatch(/\.crumb-cell \{[^}]*display: grid/);
    expect(css).toMatch(/\.crumb-cell > \.crumb-status,\s*\.crumb-cell > \.crumb-cand \{[^}]*visibility: hidden/);
    expect(css).toMatch(/\.crumb-cell > \.crumb-cand \{\s*display: none/);
    expect(css).toMatch(/\.phone-call\.note-off \.crumb-cell > \.crumb-cand \{\s*display: block/);
  });

  it("R13: in short the cell's candidates are single parts, never joins: Working..., each press status, the keyboard off reasons, the storage warning", () => {
    const r = appAt(750, 360);
    r.app["status"] = "Animation speed: 2x";
    r.app["storageWarning"] = "This game can't be saved in this browser window.";
    const cands = (): string[] => {
      const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
      return (els.find((e) => e.has("phone-call")) as FakeEl).querySelectorAll(".crumb-cand").map((c) => c.textContent);
    };
    const touch = cands();
    expect(touch).toEqual(expect.arrayContaining(["Working...", "Animation speed: 2x", "Animation speed: 1x", "Animation speed: skip", "Copied.", "That call isn't allowed now.", "Couldn't copy: the browser blocked the clipboard.", "This game can't be saved in this browser window."]));
    // Joins are gone from the cell: no candidate holds two parts.
    expect(touch).not.toContain("Working... Animation speed: 2x");
    for (const t of touch) {
      expect(t.startsWith("Working...") && t !== "Working...", t).toBe(false);
      expect(t.includes("This game can't be saved") && t !== "This game can't be saved in this browser window.", t).toBe(false);
    }
    // By keyboard the off rows' reasons are candidates too, and still no joins.
    r.app["inputMode"] = "keys";
    const keys = cands();
    expect(keys.length).toBeGreaterThanOrEqual(touch.length);
    expect(keys).not.toContain("Working... Animation speed: 2x");
  });

  it("a status that arrives while the note line is hidden changes text, never the cell's children", () => {
    const r = appAt(750, 360);
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    r.hh.panel.replaceChildren(...els);
    const sheet = els.find((e) => e.has("phone-call")) as FakeEl;
    sheet.classList.add("note-off");
    const cell = sheet.querySelector(".crumb-cell") as FakeEl;
    const before = cell.children.length;
    const tiles = sheet.querySelector(".tiles") as FakeEl;
    const tilesBefore = tiles.children.length;
    for (const status of ["Working...", "Animation speed: 2x", ""]) {
      r.app["status"] = status;
      r.hh.call("renderNoteLine", r.hh.panel);
      expect(cell.children.length).toBe(before);
      expect(tiles.children.length).toBe(tilesBefore);
    }
  });
});

// ================================================================ R13 and R14: one status part at a time

const WARN = "This game can't be saved in this browser window.";
const PRESS = "Animation speed: 2x";

/** Everything about the sheet's shape that could move a tile, with the toggled state classes and the status text left out. */
function shape(el: FakeEl): unknown {
  const ignore = new Set(["on", "vis", "status-on", "held"]);
  // The status element's own spans come and go with the status; they share the line's one cell with the
  // sizers that hold its height, so what is inside them is not part of the shape.
  const text = el.has("status") || el.has("crumb-status");
  return [el.tagName, el.classes.filter((c) => !ignore.has(c)).sort(), text ? [] : el.elements.map(shape)];
}

/** An App with the calling screen built into its panel, the sheet marked as the fit would. */
function sheetApp(w: number, h: number, o: { text?: number; noteOff?: boolean } = {}): { r: ShortApp; panel: FakeEl; sheet: FakeEl } {
  const r = appAt(w, h);
  r.app["settings"] = { ...(r.app["settings"] as Any), textSize: o.text ?? 100 };
  Object.assign(r.app, { markHighlight: () => undefined, updatePreview: () => undefined, working: false, storageWarning: null, touchHintSeen: true });
  const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
  r.hh.panel.replaceChildren(...els);
  const sheet = els.find((e) => e.has("phone-call")) as FakeEl;
  if (o.noteOff === true) sheet.classList.add("note-off");
  return { r, panel: r.hh.panel, sheet };
}
const statusEl = (sheet: FakeEl): FakeEl => sheet.querySelector(".status") as FakeEl;
const visibleParts = (sheet: FakeEl): string[] => statusEl(sheet).querySelectorAll(".part").filter((p) => p.has("vis")).map((p) => p.textContent);

describe("R13: the short breadcrumb cell shows one status part at a time, held at the tallest single part", () => {
  const cases = [
    [656, 300, 100],
    [656, 300, 125],
    [750, 360, 100],
    [750, 360, 125],
  ] as const;

  describe.each(cases)("%ix%i at %i%% text", (w, h, text) => {
    const cellOf = (sheet: FakeEl): FakeEl => sheet.querySelector(".crumb-cell") as FakeEl;
    const shows = (sheet: FakeEl): string => {
      const c = cellOf(sheet);
      return c.has("status-on") ? (c.querySelector(".crumb-status") as FakeEl).textContent : "";
    };
    function set(r: ShortApp, o: { working?: boolean; press?: string; warn?: boolean }): void {
      r.app["working"] = o.working === true;
      r.app["status"] = o.press ?? "";
      r.app["storageWarning"] = o.warn === true ? WARN : null;
      r.hh.call("renderStatus");
    }

    it("each priority case shows only the first part: Working, then the press's status, then the warning; none set shows the breadcrumb", () => {
      const { r, sheet } = sheetApp(w, h, { text, noteOff: true });
      const before = JSON.stringify(shape(sheet));
      set(r, { working: true, press: PRESS, warn: true });
      expect(shows(sheet)).toBe("Working...");
      set(r, { press: PRESS, warn: true });
      expect(shows(sheet)).toBe(PRESS);
      set(r, { warn: true });
      expect(shows(sheet)).toBe(WARN);
      set(r, {});
      expect(shows(sheet)).toBe("");
      // The cell's own and the tiles' structure never changes with the status, so the first tile's top
      // (the cell's held height above it) can't move. The real pixel check is a browser's (PH10).
      expect(JSON.stringify(shape(sheet))).toBe(before);
    });

    it("the structure under the cell is the same in all three cases and with no status", () => {
      const { r, sheet } = sheetApp(w, h, { text, noteOff: true });
      const shapes = new Set<string>();
      for (const o of [{ working: true, press: PRESS, warn: true }, { press: PRESS, warn: true }, { warn: true }, {}]) {
        set(r, o);
        shapes.add(JSON.stringify(shape(sheet)));
      }
      expect(shapes.size).toBe(1);
    });

    it("the note line's role=status still holds every part, joined", () => {
      const { r, sheet } = sheetApp(w, h, { text, noteOff: true });
      set(r, { working: true, press: PRESS, warn: true });
      expect(statusEl(sheet).getAttribute("role")).toBe("status");
      expect(statusEl(sheet).textContent).toBe(`Working... ${PRESS} ${WARN}`);
    });

    it("a failed save while the menu is up shows the warning in the cell on the next frame, nothing rebuilt", () => {
      const { r, sheet } = sheetApp(w, h, { text, noteOff: true });
      const before = JSON.stringify(shape(sheet));
      const tiles = sheet.querySelector(".tiles") as FakeEl;
      const kids = [...tiles.children];
      expect(shows(sheet)).toBe("");
      r.app["storageWarning"] = WARN;
      r.hh.call("renderStatus");
      expect(shows(sheet)).toBe(WARN);
      expect(tiles.children).toEqual(kids);
      expect(JSON.stringify(shape(sheet))).toBe(before);
    });

    it("the warning holds the cell whenever Working and a press clear, and comes back with no rebuild", () => {
      const { r, sheet } = sheetApp(w, h, { text, noteOff: true });
      set(r, { warn: true });
      set(r, { warn: true, press: PRESS });
      expect(shows(sheet)).toBe(PRESS);
      set(r, { warn: true });
      expect(shows(sheet)).toBe(WARN);
    });
  });

  it("the cell holds the tallest single part: candidates include the storage warning (always) and the copy blocked line, each alone", () => {
    const r = appAt(656, 300);
    r.app["storageWarning"] = null;
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const cands = (els.find((e) => e.has("phone-call")) as FakeEl).querySelectorAll(".crumb-cand").map((c) => c.textContent);
    expect(cands).toContain(WARN);
    expect(cands).toContain("Couldn't copy: the browser blocked the clipboard.");
    // A warning set at the start is the same text: it is not added twice.
    expect(cands.filter((t) => t === WARN)).toHaveLength(1);
  });

  it("an unknown status that no candidate covered and that doesn't fit never moves a tile: the breadcrumb stays (the fallback)", () => {
    const { r, sheet } = sheetApp(656, 300, { noteOff: true });
    const cell = sheet.querySelector(".crumb-cell") as FakeEl;
    cell.rect = { left: 0, top: 0, width: 296, height: 21, right: 296, bottom: 21 };
    const cs = cell.querySelector(".crumb-status") as FakeEl;
    Object.defineProperty(cs, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width: 296, height: 63, right: 296, bottom: 63 }) });
    r.app["status"] = "A status nobody planned for that runs well past the line the cell was held at, on and on.";
    r.hh.call("renderStatus");
    expect(cell.has("status-on")).toBe(false);
    expect(cs.textContent).toBe("");
    expect(statusEl(sheet).textContent).toContain("A status nobody planned for");
  });

  it("CSS: the cell stacks its texts in one grid cell, and its candidates take height only while the note line is hidden", () => {
    expect(css).toMatch(/\.crumb-cell \{[^}]*display: grid/);
    expect(css).toMatch(/\.crumb-cell > \.crumb-cand \{\s*display: none/);
    expect(css).toMatch(/\.phone-call\.note-off \.crumb-cell > \.crumb-cand \{\s*display: block/);
  });
});

describe("R14: the stacked note line shows one text at a time, held at the tallest single text", () => {
  const cases = [
    [320, 480, 100],
    [320, 480, 125],
    [390, 660, 100],
    [390, 660, 125],
  ] as const;

  describe.each(cases)("%ix%i at %i%% text", (w, h, text) => {
    const onCands = (sheet: FakeEl): FakeEl[] => (sheet.querySelector(".note-line") as FakeEl).querySelectorAll(".note-cand").filter((c) => c.has("on"));
    /** What the line draws now: the visible status part, else the lit note or help. */
    const drawn = (sheet: FakeEl): string[] => [...visibleParts(sheet), ...onCands(sheet).map((c) => c.textContent)];
    function setup(): ReturnType<typeof sheetApp> & { noteIndex: number; bareIndex: number } {
      const t = sheetApp(w, h, { text });
      const line = t.sheet.querySelector(".note-line") as FakeEl;
      const withNote = line.querySelectorAll(".note-cand").filter((c) => c.getAttribute("data-note") !== "help").map((c) => Number(c.getAttribute("data-note")));
      const all = t.sheet.querySelectorAll(".tiles button").map((b) => Number(b.getAttribute("data-i")));
      return { ...t, noteIndex: withNote[0] ?? -1, bareIndex: all.find((i) => !withNote.includes(i)) ?? -1 };
    }
    const hold = (r: ShortApp, i: number): void => {
      r.app["heldKey"] = "1";
      r.app["highlight"] = i;
      r.app["status"] = "";
      r.hh.call("renderStatus");
    };
    const lift = (r: ShortApp): void => {
      r.app["heldKey"] = null;
      r.hh.call("renderStatus");
    };

    it("with the warning set: at rest the warning; held, that tile's note, or nothing for a tile with none; on lift the warning is back", () => {
      const { r, sheet, noteIndex, bareIndex } = setup();
      r.app["storageWarning"] = WARN;
      r.hh.call("renderStatus");
      expect(drawn(sheet)).toEqual([WARN]);
      if (noteIndex >= 0) {
        hold(r, noteIndex);
        const note = (sheet.querySelector(".note-line") as FakeEl).querySelectorAll(".note-cand").find((c) => c.getAttribute("data-note") === String(noteIndex)) as FakeEl;
        expect(drawn(sheet)).toEqual([note.textContent]);
        lift(r);
        expect(drawn(sheet)).toEqual([WARN]);
      }
      if (bareIndex >= 0) {
        hold(r, bareIndex);
        expect(drawn(sheet)).toEqual([]);
        lift(r);
        expect(drawn(sheet)).toEqual([WARN]);
      }
    });

    it("a press's status shows alone (the warning is not joined to it); Working... alone", () => {
      const { r, sheet } = setup();
      r.app["storageWarning"] = WARN;
      r.app["status"] = PRESS;
      r.hh.call("renderStatus");
      expect(drawn(sheet)).toEqual([PRESS]);
      r.app["working"] = true;
      r.hh.call("renderStatus");
      expect(drawn(sheet)).toEqual(["Working..."]);
    });

    it("with no warning and the help unseen, the help shows at rest", () => {
      const { r, sheet } = setup();
      r.app["touchHintSeen"] = false;
      const t = sheetApp(w, h, { text });
      t.r.app["touchHintSeen"] = false;
      const els = t.r.hh.call<FakeEl[]>("phoneGamePanel", t.r.hh.game, t.r.hh.game["state"]);
      t.r.hh.panel.replaceChildren(...els);
      Object.assign(t.r.app, { working: false, storageWarning: null, status: "" });
      t.r.hh.call("renderStatus");
      expect(drawn(els.find((e) => e.has("phone-call")) as FakeEl)).toEqual(["Hold a row to see it on the field. Lift to call it, slide off to cancel."]);
      void r;
      void sheet;
    });

    it("the warning outranks the help; the help waits until the warning clears", () => {
      const t = sheetApp(w, h, { text });
      t.r.app["touchHintSeen"] = false;
      const els = t.r.hh.call<FakeEl[]>("phoneGamePanel", t.r.hh.game, t.r.hh.game["state"]);
      t.r.hh.panel.replaceChildren(...els);
      const sheet = els.find((e) => e.has("phone-call")) as FakeEl;
      Object.assign(t.r.app, { working: false, storageWarning: WARN, status: "" });
      t.r.hh.call("renderStatus");
      expect(drawn(sheet)).toEqual([WARN]);
      t.r.app["storageWarning"] = null;
      t.r.hh.call("renderStatus");
      expect(drawn(sheet)[0]).toMatch(/^Hold a row/);
    });

    it("a failed save while the menu is up shows the warning on the next frame; the structure (so the first tile's top) is unchanged", () => {
      const { r, sheet } = setup();
      const before = JSON.stringify(shape(sheet));
      expect(drawn(sheet)).toEqual([]);
      r.app["storageWarning"] = WARN;
      r.hh.call("renderStatus");
      expect(drawn(sheet)).toEqual([WARN]);
      expect(JSON.stringify(shape(sheet))).toBe(before);
    });

    it("PH10: the structure never changes with the status, a hold starting or ending, or a save failing", () => {
      const { r, sheet, noteIndex } = setup();
      const before = JSON.stringify(shape(sheet));
      for (const step of [
        () => (r.app["status"] = PRESS),
        () => (r.app["working"] = true),
        () => ((r.app["status"] = ""), (r.app["working"] = false), (r.app["storageWarning"] = WARN)),
        () => ((r.app["heldKey"] = "1"), (r.app["highlight"] = Math.max(0, noteIndex))),
        () => (r.app["heldKey"] = null),
        () => (r.app["storageWarning"] = null),
      ]) {
        step();
        r.hh.call("renderStatus");
        expect(JSON.stringify(shape(sheet))).toBe(before);
      }
    });

    it("the role=status text holds every status part", () => {
      const { r, sheet } = setup();
      Object.assign(r.app, { working: true, status: PRESS, storageWarning: WARN });
      r.hh.call("renderStatus");
      expect(statusEl(sheet).getAttribute("role")).toBe("status");
      expect(statusEl(sheet).textContent).toBe(`Working... ${PRESS} ${WARN}`);
    });
  });

  it("the line holds the tallest single text: sizers for each status part (the warning always), the help while unseen, each row's note; no joined sizer", () => {
    const t = sheetApp(320, 480);
    t.r.app["touchHintSeen"] = false;
    const els = t.r.hh.call<FakeEl[]>("phoneGamePanel", t.r.hh.game, t.r.hh.game["state"]);
    const line = (els.find((e) => e.has("phone-call")) as FakeEl).querySelector(".note-line") as FakeEl;
    const sizers = line.querySelectorAll(".note-sizer").map((c) => c.textContent);
    expect(sizers).toEqual(expect.arrayContaining(["Working...", WARN, "Couldn't copy: the browser blocked the clipboard."]));
    for (const z of sizers) expect(z.startsWith("Working...") && z !== "Working...", z).toBe(false);
    expect(line.querySelectorAll(".note-cand").some((c) => c.getAttribute("data-note") === "help")).toBe(true);
  });

  it("desktop is unchanged: its status line is one joined text under the rows", () => {
    installFakeDom(1280, 720);
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(hh.app, { working: true, status: PRESS, storageWarning: WARN, inputMode: "keys", heldKey: null });
    const el = new FakeEl("p");
    hh.call("writeStatus", el);
    expect(el.textContent).toBe(`Working... ${PRESS} ${WARN}`);
    expect(el.querySelectorAll(".part")).toHaveLength(0);
  });
});
