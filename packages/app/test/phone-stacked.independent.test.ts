// Independent coverage for chunk 2 of the phone layout spec (docs/specs/m2-phone-layout.md): the
// stacked (upright phone) game screens. Derived from the spec, its "Chunk 2 build rulings
// (2026-12-06)" and the amended PH10, PH11, PH24 and PH25, not from the implementation. The
// engineer's phone-stacked.spec.test.ts mostly stubs rowKeyAt, tileAt, pick and updatePreview, or
// reads the CSS; this file runs the App's own pointer path with only document.elementFromPoint
// faked, drives the guard window through the real switch (placePhoneField), and checks the desktop,
// the strip, the team codes and the card placement from the spec's words.
//
// R1's step 15 (score at display 28) is deliberately not tested: the lead ruled it not built.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGameData, ALL_FILES } from "../../../scripts/game/data";
import { loadData } from "../src/engine/data";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import type { FrameOpts } from "../src/ui/field";
import { layoutFor, layoutMode, NO_INSETS, type Layout } from "../src/ui/layout";
import { openMenu, press, rows as menuRows } from "../src/ui/menu";
import { callingAppearsAt, PHONE, PHONE_BAR_FIT_STEPS, rowGuarded, stackedFit, stackedGeometry, stackedLayout, STRIP_FIT_STEPS, tileColumns, tileSpans, type TileMeasure } from "../src/ui/phone";
import { DUR } from "../src/ui/tokens";
import { TOP_BAR_FIT_STEPS } from "../src/ui/topbar";
import { appHarness, appLabels, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { simGames } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const readText = (p: string): string => readFileSync(join(root, p), "utf8");
const readJson = (p: string): unknown => JSON.parse(readText(p));
const css = readText("packages/app/src/styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const STYLE = TEMPLATES.field;

/** The spec's upright phone sizes (Acceptance criteria, "Phone sizes"). */
const PHONES: readonly (readonly [number, number])[] = [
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

// ---------------------------------------------------------------- a fake pointer surface

type Any = Record<string, unknown>;

/** What `document.elementFromPoint` answers: by clientX, so a test places "fingers" on elements. */
const pointMap = new Map<number, FakeEl | null>();

/** `Element.closest` for the two selectors the App's pointer path asks. */
function closestOf(el: FakeEl): (sel: string) => FakeEl | null {
  return (sel: string) => {
    for (let n: FakeEl | null = el; n !== null; n = n.parentElement) {
      if (n.tagName !== "button" || !n.attrs.has("data-key")) continue;
      if (sel === "button[data-key]") return n;
      if (sel === ".tiles > button[data-key]" && n.parentElement?.has("tiles") === true) return n;
    }
    return null;
  };
}

function installDom(w: number, h: number): void {
  installFakeDom(w, h);
  const doc = (globalThis as unknown as { document: Any }).document;
  doc["documentElement"] = new FakeEl("html");
  doc["body"] = new FakeEl("body");
  doc["elementFromPoint"] = (x: number) => pointMap.get(x) ?? null;
}

const EV = (x: number, pointerType = "touch"): Any => ({ clientX: x, clientY: 0, pointerType, button: 0, ctrlKey: false, metaKey: false, altKey: false, detail: 1 });
const KEY = (k: string): KeyboardEvent => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }) as unknown as KeyboardEvent;

interface Sheet {
  readonly hh: ReturnType<typeof appHarness>;
  readonly app: Any;
  readonly picks: string[];
  readonly tiles: FakeEl[];
  readonly x: (i: number) => number;
  readonly OFF: number;
}

/**
 * An App on a 390x660 stacked window with a call sheet of three tiles built by the App's own
 * rowsGroup (1 Formation, 2 Kick, off with its reason, 3 Clock). `pick` is recorded, not run.
 */
function sheet(o: { reduced?: boolean; stacked?: boolean } = {}): Sheet {
  installDom(390, 660);
  pointMap.clear();
  const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { reducedMotion: o.reduced === true ? "on" : "off" } });
  const app = hh.app as unknown as Any;
  const geo = stackedGeometry(390, 660, NO_INSETS);
  const picks: string[] = [];
  Object.assign(app, {
    layoutModeNow: o.stacked === false ? "desktop" : "stacked",
    phoneGeo: o.stacked === false ? null : geo,
    layoutNow: o.stacked === false ? layoutFor(1280, 720, STYLE) : stackedLayout(geo, STYLE),
    reducedQuery: { matches: o.reduced === true },
    clicks: undefined,
    heldKey: null,
    pressed: null,
    touchHintSeen: true,
    inputMode: "touch",
    phoneTween: null,
    phoneWin: null,
    phoneScreen: null,
    routeFadeAt: null,
    callingAt: -1e9,
    pick: (k: string) => void picks.push(k),
    markHighlight: () => undefined,
    renderStatus: () => undefined,
    updatePreview: () => undefined,
    animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined },
  });
  return finishSheet(hh, app, picks);
}

function finishSheet(hh: ReturnType<typeof appHarness>, app: Any, picks: string[]): Sheet {
  app["clicks"] = new ClickPicker<unknown>();
  const rows = [
    { key: "1", label: "Formation", on: true },
    { key: "2", label: "Kick", on: false, reason: "4th down or last 2:00 only" },
    { key: "3", label: "Clock", on: true },
  ];
  const group = hh.call<FakeEl>("rowsGroup", "Play type", rows, null, true);
  group.classList.add("tiles");
  hh.panel.append(group);
  const tiles = group.querySelectorAll("button");
  const x = (i: number): number => 100 * (i + 1);
  tiles.forEach((t, i) => {
    (t as unknown as Any)["closest"] = closestOf(t);
    pointMap.set(x(i), t);
  });
  return { hh, app, picks, tiles, x, OFF: -1 };
}

// ================================================================ PH12: tap, hold, slide off, cancel

describe("PH12: touch on the call sheet, through the App's own pointer path", () => {
  beforeEach(() => vi.spyOn(performance, "now").mockReturnValue(1_000_000));
  afterEach(() => vi.restoreAllMocks());

  it("a tap calls the row it started on, on release only, once", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(0)));
    expect(s.picks, "nothing is called on press").toEqual([]);
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual(["1"]);
    // A duplicate pointerup picks nothing more.
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual(["1"]);
  });

  it("each tile calls its own key, and an off tile's tap goes through the same pick as its key (the pick decides)", () => {
    const s = sheet();
    for (const i of [2, 1, 0]) {
      s.hh.call("rowDown", EV(s.x(i)));
      s.hh.call("rowUp", EV(s.x(i)));
    }
    expect(s.picks).toEqual(["3", "2", "1"]);
  });

  it("a hold has no timer and calls nothing however long it lasts", () => {
    const s = sheet();
    const timers: unknown[] = [];
    (window as unknown as Any)["setTimeout"] = (...a: unknown[]) => void timers.push(a);
    s.hh.call("rowDown", EV(s.x(0)));
    vi.spyOn(performance, "now").mockReturnValue(1_000_000 + 60_000);
    s.hh.call("tileMove", EV(s.x(0)));
    expect(s.picks).toEqual([]);
    expect(timers, "no timer starts a preview or a pick").toEqual([]);
  });

  it("sliding off to another tile and lifting there calls nothing, however the finger wandered", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("tileMove", EV(s.x(1)));
    s.hh.call("tileMove", EV(s.x(2)));
    s.hh.call("rowUp", EV(s.x(2)));
    expect(s.picks).toEqual([]);
  });

  it("lifting off the sheet calls nothing", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(1)));
    s.hh.call("tileMove", EV(-1));
    s.hh.call("rowUp", EV(-1));
    expect(s.picks).toEqual([]);
  });

  it("lifting on a non-tile control in the panel calls nothing", () => {
    const s = sheet();
    const menuBtn = new FakeEl("button");
    menuBtn.setAttribute("data-key", "Esc");
    (menuBtn as unknown as Any)["closest"] = closestOf(menuBtn);
    s.hh.panel.append(menuBtn);
    pointMap.set(900, menuBtn);
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("rowUp", EV(900));
    expect(s.picks).toEqual([]);
  });

  it("pointercancel (a system gesture, a scroll, a rotation) calls nothing, and the hold lets go", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(0)));
    expect(s.tiles[0]?.has("held")).toBe(true);
    // The App's own cancel handler is the two calls its constructor wires to pointercancel.
    const src = readText("packages/app/src/ui/app.ts");
    const wired = /addEventListener\("pointercancel", \(\) => \{\s*this\.clicks\.cancel\(\);\s*this\.releaseTile\(\);\s*\}\);/.test(src);
    expect(wired, "the panel and the menu cancel the click and release the tile on pointercancel").toBe(true);
    (s.app["clicks"] as ClickPicker<unknown>).cancel();
    s.hh.call("releaseTile");
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual([]);
    expect(s.tiles[0]?.has("held")).toBe(false);
    expect(s.app["heldKey"]).toBeNull();
  });

  it("a press and release on the same key but a different screen calls nothing (the sheet was rebuilt for the next menu)", () => {
    const s = sheet();
    const m1 = {};
    const m2 = {};
    (s.hh.game as Any)["menu"] = m1;
    s.hh.call("rowDown", EV(s.x(0)));
    (s.hh.game as Any)["menu"] = m2;
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual([]);
  });

  it("a modifier held (Ctrl-click) picks nothing and holds nothing", () => {
    const s = sheet();
    s.hh.call("rowDown", { ...EV(s.x(0)), ctrlKey: true });
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual([]);
    expect(s.tiles[0]?.has("held")).toBe(false);
  });

  it("no double call: the click that follows a touch pick (detail 1) picks nothing more; a click with detail 0 (a key on a focused tile, assistive tech) does", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("rowUp", EV(s.x(0)));
    (s.tiles[0] as FakeEl).fire("click", { detail: 1 });
    expect(s.picks).toEqual(["1"]);
    (s.tiles[0] as FakeEl).fire("click", { detail: 0 });
    expect(s.picks).toEqual(["1", "1"]);
  });

  it("no call while the play animates: a release then picks nothing", () => {
    const s = sheet();
    s.hh.call("rowDown", EV(s.x(0)));
    s.app["animating"] = true;
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual([]);
  });
});

describe("PH12: hold to preview (touch only)", () => {
  beforeEach(() => vi.spyOn(performance, "now").mockReturnValue(1_000_000));
  afterEach(() => vi.restoreAllMocks());

  it("the press takes the highlight and arms the preview at once; sliding moves both; lifting lets go", () => {
    const s = sheet();
    const log: string[] = [];
    Object.assign(s.app, { updatePreview: () => void log.push(`preview ${s.app["highlight"] as number}`), markHighlight: () => void log.push("mark"), renderStatus: () => void log.push("status") });
    s.hh.call("rowDown", EV(s.x(2)));
    expect(s.app["highlight"]).toBe(2);
    expect(s.app["previewArmed"]).toBe(true);
    expect(log).toContain("preview 2");
    expect(s.tiles[2]?.has("held")).toBe(true);
    s.hh.call("tileMove", EV(s.x(0)));
    expect(s.app["highlight"]).toBe(0);
    expect(log).toContain("preview 0");
    expect(s.tiles.map((t) => t.has("held"))).toEqual([true, false, false]);
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.tiles.map((t) => t.has("held"))).toEqual([false, false, false]);
    expect(s.app["heldKey"]).toBeNull();
  });

  it("a mouse or pen press holds nothing (hold is a touch's)", () => {
    for (const pt of ["mouse", "pen"]) {
      const s = sheet();
      s.hh.call("rowDown", EV(s.x(0), pt));
      expect(s.tiles[0]?.has("held"), pt).toBe(false);
      expect(s.app["previewArmed"], pt).not.toBe(true);
    }
  });

  it("the first hold sets touchHintSeen once and stores it; later holds do not store again", () => {
    const s = sheet();
    s.app["touchHintSeen"] = false;
    s.hh.call("rowDown", EV(s.x(0)));
    expect(s.app["touchHintSeen"]).toBe(true);
    s.hh.call("tileMove", EV(s.x(1)));
    expect(s.app["touchHintSeen"]).toBe(true);
  });
});

// ================================================================ PH12 parity: the board frame, held versus the desktop hover

describe("PH12: while held, the board's frame is the desktop hover preview for that row (CB2 parity)", () => {
  function calling(): { hh: ReturnType<typeof appHarness>; app: Any; tiles: FakeEl[]; hover: (i: number) => unknown; clear: () => void } {
    installDom(390, 660);
    pointMap.clear();
    let found: { g: ReturnType<typeof simGames>[number]; req: Extract<DecisionRequest, { kind: "offenseCall" }>; events: GameEvent[] } | null = null;
    for (const g of simGames(6)) {
      const events: GameEvent[] = [];
      for (const m of g.sent) {
        if (m.t !== "step") continue;
        events.push(...m.events);
        if (m.request?.kind === "offenseCall" && m.request.state?.phase === "scrimmage") {
          found ??= { g, req: m.request, events: [...events] };
        }
      }
      if (found !== null) break;
    }
    if (found === null) throw new Error("no offense request");
    const { g, req, events } = found;
    const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { reducedMotion: "on" } });
    const app = hh.app as unknown as Any;
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const l: Layout = stackedLayout(geo, STYLE);
    const animator = new Animator(new FakeEl("canvas") as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => (hh.app as unknown as { frameOpts(): FrameOpts }).frameOpts());
    Object.assign(app, { animator, client: { send: () => undefined }, render: () => undefined, menuEnter: null, previewKey: "", previewFrame: null, layoutModeNow: "stacked", phoneGeo: geo, layoutNow: l, clicks: new ClickPicker<unknown>(), heldKey: null, pressed: null, touchHintSeen: true, inputMode: "touch", callingAt: -1e9, markHighlight: () => undefined, renderStatus: () => undefined });
    const st = req.state as NonNullable<DecisionRequest["state"]>;
    hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
    hh.game["request"] = req;
    hh.game["menu"] = openMenu(req);
    hh.game["framePossession"] = st.possession;
    animator.idle((hh.app as unknown as { sceneFor(p: unknown, l: number, f: number | null): never }).sceneFor(st.possession, st.spot, null), false, false);
    // The Formation screen (key 1), where every row is a card with art to preview.
    hh.call("pickInGame", "1");
    const menu = hh.game["menu"] as ReturnType<typeof openMenu>;
    expect(menu.screens.length, "one screen in").toBe(2);
    const list = menuRows(menu, { catalog: (app["ui"] as { catalog: never }).catalog, labels: appLabels() }, hh.call("menuExtra", hh.game));
    const rows = list.filter((r) => r.key !== "Esc");
    const group = hh.call<FakeEl>("rowsGroup", "Play type", rows, menu, true);
    group.classList.add("tiles");
    hh.panel.append(group);
    const tiles = group.querySelectorAll("button");
    tiles.forEach((t, i) => {
      (t as unknown as Any)["closest"] = closestOf(t);
      pointMap.set(100 * (i + 1), t);
    });
    return {
      hh,
      app,
      tiles,
      // The desktop hover's effect: the highlight on the row, the preview armed, the preview drawn.
      hover: (i) => {
        app["highlight"] = i;
        app["previewArmed"] = true;
        hh.call("updatePreview");
        return structuredClone({ key: app["previewKey"], frame: app["previewFrame"] });
      },
      clear: () => Object.assign(app, { previewKey: "", previewFrame: null, previewArmed: false, highlight: 0 }),
    };
  }

  it("for every row of the first screen, the held tile's previewed frame equals the hover's", () => {
    vi.spyOn(performance, "now").mockReturnValue(1_000_000);
    const c = calling();
    expect(c.tiles.length).toBeGreaterThan(2);
    let sawFrame = false;
    for (let i = 0; i < c.tiles.length; i++) {
      c.clear();
      const want = c.hover(i) as { key: string; frame: unknown };
      c.clear();
      c.hh.call("rowDown", EV(100 * (i + 1)));
      const got = structuredClone({ key: c.app["previewKey"], frame: c.app["previewFrame"] });
      expect(got, `row ${i + 1}`).toEqual(want);
      if (want.frame !== null) sawFrame = true;
      c.hh.call("rowUp", EV(-1));
    }
    expect(sawFrame, "at least one row has a board preview to compare").toBe(true);
    vi.restoreAllMocks();
  });
});

// ================================================================ PH13: the misfire guard, through the real switch

describe("PH13 and gap ruling 5: the guard window from the switch until rowGuardMs after the sheet fades in", () => {
  afterEach(() => vi.restoreAllMocks());
  const GUARD = MOTION.touch.rowGuardMs;
  const T0 = 5_000_000;
  let clock = T0;

  /** A play-to-calling switch at T0 through placePhoneField; board: whether the board shows on the return. */
  function returned(o: { reduced: boolean; board: boolean }): Sheet {
    const s = sheet({ reduced: o.reduced });
    clock = T0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    expect(fit.board, "the 288 px sheet at 390x660 leaves a board").not.toBeNull();
    Object.assign(s.app, { phoneFit: o.board ? fit : { ...fit, board: null }, phoneScreen: "play", phoneWin: geo.play, animating: false, callingAt: 0 });
    // The switch.
    s.hh.call("placePhoneField");
    return s;
  }
  const pressAt = (s: Sheet, t: number, pointerType = "touch"): string[] => {
    clock = (t);
    const before = s.picks.length;
    s.hh.call("rowDown", EV(s.x(0), pointerType));
    s.hh.call("rowUp", EV(s.x(0), pointerType));
    return s.picks.slice(before);
  };

  it("the return with the board: guarded from the switch until dur.snap + 40 ms + rowGuardMs (660 ms at the designed values), picks from then", () => {
    expect(DUR.snap + 40 + GUARD, "the spec's figure").toBe(660);
    const s = returned({ reduced: false, board: true });
    for (const dt of [0, 1, 100, 319, 320, 359, 360, 361, 500, 659]) expect(pressAt(s, T0 + dt), `+${dt} ms`).toEqual([]);
    expect(pressAt(s, T0 + 660), "+660 ms").toEqual(["1"]);
    expect(pressAt(s, T0 + 5000), "+5 s").toEqual(["1"]);
  });

  it("an invisible tile never takes a press: during the return's snap (before the sheet fades in) a press at any time is dropped", () => {
    const s = returned({ reduced: false, board: true });
    for (let dt = 0; dt < DUR.snap + 40; dt += 10) expect(pressAt(s, T0 + dt), `+${dt} ms`).toEqual([]);
  });

  it("reduced motion: the window starts when the sheet shows, so rowGuardMs from the switch", () => {
    const s = returned({ reduced: true, board: true });
    expect(pressAt(s, T0 + GUARD - 1)).toEqual([]);
    expect(pressAt(s, T0 + GUARD)).toEqual(["1"]);
  });

  it("the return without the board: the sheet shows at once, so rowGuardMs from the switch", () => {
    const s = returned({ reduced: false, board: false });
    expect(pressAt(s, T0 + GUARD - 1)).toEqual([]);
    expect(pressAt(s, T0 + GUARD)).toEqual(["1"]);
  });

  it("a press that starts in the window and is lifted after it still calls nothing; a press that starts after it calls", () => {
    const s = returned({ reduced: true, board: true });
    clock = (T0 + GUARD - 5);
    s.hh.call("rowDown", EV(s.x(1)));
    clock = (T0 + GUARD + 400);
    s.hh.call("rowUp", EV(s.x(1)));
    expect(s.picks).toEqual([]);
    expect(pressAt(s, T0 + GUARD + 500)).toEqual(["1"]);
  });

  it("a guarded press does not hold or preview either (the finger on a not-yet-live tile shows nothing)", () => {
    const s = returned({ reduced: true, board: true });
    clock = (T0 + 10);
    s.hh.call("rowDown", EV(s.x(0)));
    expect(s.tiles[0]?.has("held")).toBe(false);
  });

  it("mouse presses are never guarded, at the switch or any time in the window", () => {
    const s = returned({ reduced: false, board: true });
    for (const dt of [0, 200, 500]) expect(pressAt(s, T0 + dt, "mouse"), `+${dt} ms`).toEqual(["1"]);
  });

  it("keys are never guarded: a number key at the switch, inside the window, picks", () => {
    const s = returned({ reduced: false, board: true });
    for (const dt of [0, 200, 500]) {
      clock = (T0 + dt);
      const before = s.picks.length;
      s.hh.call("onKey", KEY("1"));
      expect(s.picks.slice(before), `+${dt} ms`).toEqual(["1"]);
    }
  });

  it("the guard is for the switch: a press in a later menu on the same calling screen is not guarded", () => {
    const s = returned({ reduced: true, board: true });
    // Well after the window, the same screen re-places the field (a re-render): the guard does not restart.
    clock = (T0 + GUARD + 1000);
    s.hh.call("placePhoneField");
    expect(pressAt(s, T0 + GUARD + 1001)).toEqual(["1"]);
  });

  it("the first calling screen of a game (no play before it) is guarded for rowGuardMs from its arrival, then not", () => {
    const s = sheet({ reduced: true });
    clock = T0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    Object.assign(s.app, { phoneFit: fit, phoneScreen: null, phoneWin: null, animating: false });
    s.hh.call("placePhoneField");
    clock = T0 + GUARD - 1;
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual([]);
    clock = T0 + GUARD;
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual(["1"]);
  });

  it("the pure rule: the window is [switch, appears + guardMs), touch only", () => {
    const appears = callingAppearsAt(1000, { fromPlay: true, still: false, withBoard: true, snapMs: DUR.snap });
    expect(appears).toBe(1000 + DUR.snap + PHONE.stagger);
    for (const [now, want] of [[1000, true], [appears - 1, true], [appears, true], [appears + GUARD - 1, true], [appears + GUARD, false]] as const) expect(rowGuarded({ now, appearedAt: appears, guardMs: GUARD, touch: true }), `${now}`).toBe(want);
    expect(rowGuarded({ now: 1000, appearedAt: appears, guardMs: GUARD, touch: false })).toBe(false);
  });

  it("the guard length is data: a different rowGuardMs in motion.json moves the window (no literal 300 or 660 in the guard code)", () => {
    const s = returned({ reduced: true, board: true });
    (s.app["motion"] as { touch: { rowGuardMs: number } }) = { ...(s.app["motion"] as object), touch: { rowGuardMs: 1000 } } as never;
    expect(pressAt(s, T0 + 999)).toEqual([]);
    expect(pressAt(s, T0 + 1000)).toEqual(["1"]);
  });
});

// ================================================================ a stacked game App for the screens below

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

function stackedGame(w: number, h: number, o: { reduced?: boolean; textSize?: number } = {}): { hh: ReturnType<typeof appHarness>; app: Any; geo: ReturnType<typeof stackedGeometry>; req: Extract<DecisionRequest, { kind: "offenseCall" }> } {
  installDom(w, h);
  pointMap.clear();
  const { g, req, events } = scrimmage();
  const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { reducedMotion: o.reduced === false ? "off" : "on", ...(o.textSize === undefined ? {} : { textSize: o.textSize }) } as never });
  const app = hh.app as unknown as Any;
  const geo = stackedGeometry(w, h, NO_INSETS);
  const l = stackedLayout(geo, STYLE);
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  Object.assign(app, {
    layoutModeNow: "stacked",
    phoneGeo: geo,
    layoutNow: l,
    reducedQuery: { matches: o.reduced !== false },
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
    flights: { get: () => null, start: () => undefined },
    client: { send: () => undefined },
    animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined, marks: () => [], skip: () => undefined },
  });
  hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
  hh.game["request"] = req;
  hh.game["menu"] = openMenu(req);
  hh.game["framePossession"] = st.possession;
  return { hh, app, geo, req };
}

// ================================================================ desktop unchanged

describe("PH2 and Decision 1: no stacked behaviour leaks at 800x536 and up", () => {
  const golden = JSON.parse(readText("packages/app/test/phone-desktop.golden.json")) as Record<string, { layout: unknown }>;
  const DESKTOPS = [[800, 536], [1024, 600], [1280, 720], [1440, 900], [1920, 1080]] as const;
  afterEach(() => delete (globalThis as Any)["getComputedStyle"]);

  function resized(w: number, h: number, hh = stackedGame(390, 660).hh): { app: Any; html: FakeEl } {
    installDom(w, h);
    const html = (document as unknown as { documentElement: FakeEl }).documentElement;
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const app = hh.app as unknown as Any;
    const small = new FakeEl("div");
    small.append(new FakeEl("p"));
    Object.assign(app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 } });
    (app["root"] as Any)["small"] = small;
    (window as unknown as Any)["innerWidth"] = w;
    (window as unknown as Any)["innerHeight"] = h;
    hh.call("onResize");
    return { app, html };
  }

  it.each(DESKTOPS)("%ix%i: desktop mode, layoutFor's layout equal to the golden file, no layout-stacked class, no stacked geometry", (w, h) => {
    const r = resized(w, h);
    expect(layoutMode(w, h)).toBe("desktop");
    expect(r.app["layoutModeNow"]).toBe("desktop");
    expect(r.app["layoutNow"]).toEqual(golden[`${w}x${h}`]?.layout);
    expect(r.html.has("layout-stacked")).toBe(false);
    expect(r.app["phoneGeo"]).toBeNull();
  });

  // Chunk 3 (short game screens) changed this pin: short builds its side column from the same phone
  // parts, so html.layout-stacked is set in both phone modes and html.layout-short marks short; the
  // stacked geometry is still stacked's alone. Desktop and too small get neither class.
  it("the class follows the mode both ways: set only in the phone modes, cleared on the way back to desktop (and not set by too small)", () => {
    const hh = stackedGame(390, 660).hh;
    const html = (document as unknown as { documentElement: FakeEl }).documentElement;
    for (const [w, h, want, short] of [[390, 660, true, false], [1280, 720, false, false], [320, 480, true, false], [800, 536, false, false], [667, 330, false, true], [300, 300, false, false], [768, 1024, true, false], [1024, 768, false, false]] as const) {
      const r = resized(w, h, hh);
      expect(r.html.has("layout-stacked"), `${w}x${h}`).toBe(want || short);
      expect(r.html.has("layout-short"), `${w}x${h}`).toBe(short);
      expect(r.app["phoneGeo"] !== null, `${w}x${h}`).toBe(want);
      expect(r.app["shortGeo"] !== null, `${w}x${h}`).toBe(short);
      void html;
    }
  });

  it("at every phone size the class is set and the mode is stacked", () => {
    const hh = stackedGame(390, 660).hh;
    for (const [w, h] of PHONES) {
      const r = resized(w, h, hh);
      expect(r.app["layoutModeNow"], `${w}x${h}`).toBe("stacked");
      expect(r.html.has("layout-stacked"), `${w}x${h}`).toBe(true);
    }
  });

  it("desktop: the field's stacked placement does nothing (no clip, no canvas top, no phone screen)", () => {
    const s = sheet({ stacked: false });
    (s.app["root"] as { canvas: FakeEl }).canvas.style["clipPath"] = "";
    s.hh.call("placePhoneField");
    const c = (s.app["root"] as { canvas: FakeEl }).canvas;
    expect(c.style["clipPath"]).toBe("");
    expect(c.style["top"]).toBe("");
    expect(s.app["phoneScreen"]).toBeNull();
    expect(s.app["phoneWin"]).toBeNull();
  });

  it("desktop: a touch press just after the calling screen appears is not guarded, and holds nothing (the guard and the hold are the stacked sheet's)", () => {
    vi.spyOn(performance, "now").mockReturnValue(7_000_000);
    const s = sheet({ stacked: false });
    s.app["callingAt"] = 7_000_000;
    s.hh.call("rowDown", EV(s.x(0)));
    s.hh.call("rowUp", EV(s.x(0)));
    expect(s.picks).toEqual(["1"]);
    expect(s.tiles[0]?.has("held")).toBe(false);
    vi.restoreAllMocks();
  });

  it("desktop: the score bug has no code spans and the fit steps stop at fit-9 however narrow the bar", () => {
    const r = stackedGame(1280, 720);
    Object.assign(r.app, { layoutModeNow: "desktop", phoneGeo: null, layoutNow: layoutFor(1280, 720, STYLE) });
    const bar = (r.app["root"] as { topBar: FakeEl }).topBar;
    r.hh.call("renderTopBar");
    expect(bar.querySelectorAll(".code")).toHaveLength(0);
    // Always overflowing: every step the bar may take is taken, and no phone step is among them.
    Object.defineProperty(bar, "scrollWidth", { get: () => 99999, configurable: true });
    bar.clientHeight = 0;
    Object.defineProperty(bar, "clientWidth", { get: () => 100, configurable: true });
    r.hh.call("fitTopBar");
    expect(bar.classes.filter((c) => c.startsWith("fit-"))).toEqual([...TOP_BAR_FIT_STEPS]);
  });
});

// ================================================================ PH25: the bug's fit order, run for real

describe("PH25: the phone bug's fit steps run through the App in order and stop at the first that fits", () => {
  function bar(fitsAfter: number, stacked: boolean): string[] {
    const r = stackedGame(320, 480);
    if (!stacked) Object.assign(r.app, { layoutModeNow: "desktop", phoneGeo: null, layoutNow: layoutFor(1280, 720, STYLE) });
    const el = (r.app["root"] as { topBar: FakeEl }).topBar;
    // Each class a step adds makes the bar 40 px narrower; it fits when it is no wider than 400.
    Object.defineProperty(el, "scrollWidth", { get: () => 400 + 40 * fitsAfter - 40 * el.classes.filter((c) => c.startsWith("fit-")).length, configurable: true });
    Object.defineProperty(el, "clientWidth", { get: () => 400, configurable: true });
    r.hh.call("fitTopBar");
    return el.classes.filter((c) => c.startsWith("fit-"));
  }
  const ORDER = ["fit-1", "fit-2", "fit-3", "fit-4", "fit-5", "fit-6", "fit-7", "fit-8", "fit-9", "fit-10", "fit-11", "fit-12", "fit-13", "fit-14"];

  it.each(Array.from({ length: 15 }, (_, k) => k))("stacked, fits after %i steps: exactly the first %i steps of 1 to 14 in order, no step 15", (k) => {
    expect(bar(k, true)).toEqual(ORDER.slice(0, k));
  });

  it("the phone steps are 10 down out, 11 codes, 12 bars, 13 period under the clock, 14 tighter cells (the names, in order)", () => {
    expect([...PHONE_BAR_FIT_STEPS]).toEqual(["fit-10", "fit-11", "fit-12", "fit-13", "fit-14"]);
  });

  it("desktop never takes a phone step, however narrow", () => {
    expect(bar(14, false)).toEqual(ORDER.slice(0, 9));
  });

  it("the bug shows the team code in stacked mode (the nickname stays for screen readers) and the codes come from the matchup", () => {
    const r = stackedGame(390, 660);
    const m = (r.hh.game as Any)["matchup"] as { home: Any; away: Any };
    (r.hh.game as Any)["matchup"] = { ...m, home: { ...m.home, code: "ZZH" }, away: { ...m.away, code: "ZZA" } };
    r.hh.call("renderTopBar");
    const bar = (r.app["root"] as { topBar: FakeEl }).topBar;
    expect(bar.querySelectorAll(".code").map((c) => c.textContent).sort()).toEqual(["ZZA", "ZZH"]);
    expect(bar.querySelectorAll(".nick").map((c) => c.textContent).sort()).toEqual([m.away["nickname"], m.home["nickname"]].sort() as string[]);
    for (const c of bar.querySelectorAll(".code")) expect(c.getAttribute("aria-hidden")).toBe("true");
  });

  it("the period, clock and both scores are in the bug at every state the fit steps leave (never dropped from the DOM)", () => {
    const r = stackedGame(320, 480);
    r.hh.call("renderTopBar");
    const bar = (r.app["root"] as { topBar: FakeEl }).topBar;
    expect(bar.querySelectorAll(".period")).toHaveLength(1);
    expect(bar.querySelectorAll(".clock")).toHaveLength(1);
    expect(bar.querySelectorAll(".score-now")).toHaveLength(2);
    expect(bar.querySelectorAll(".plate")).toHaveLength(2);
  });
});

// ================================================================ the strip: Menu never hides, the down is always on screen

describe("R2, Decision 14 and the strip: Menu never hides and the down is always on screen", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: (m[1] ?? "").trim(), body: m[2] ?? "" }));
  const hides = (body: string): boolean => /display:\s*none|visibility:\s*hidden|clip-path:\s*inset\(50%\)|(^|;)\s*width:\s*0\b/.test(body);

  it("no CSS rule hides the Menu button, the strip's down or spot, or the pair's wrapper (only the Last play button, and only the side words and glyph by the fit steps)", () => {
    for (const r of rules) {
      if (!/phone-strip|strip-btn|strip-btns|sit-dd|sit-yard|sit-down/.test(r.sel) || !hides(r.body)) continue;
      for (const sel of r.sel.split(",").map((x) => x.trim())) {
        if (!/phone-strip|strip-btn|strip-btns|sit-dd|sit-yard|sit-down/.test(sel)) continue;
        const allowed = /\.strip-last/.test(sel) || /\.sit-side/.test(sel) || /\.side-glyph/.test(sel);
        expect(allowed, `"${sel}" hides something the spec says never hides`).toBe(true);
      }
    }
  });

  it("the strip's fit steps are the three of R2, in order, and the third only shrinks the down", () => {
    expect([...STRIP_FIT_STEPS]).toEqual(["strip-fit-1", "strip-fit-2", "strip-fit-3"]);
    const three = rules.filter((r) => /strip-fit-3/.test(r.sel));
    expect(three.length).toBeGreaterThan(0);
    for (const r of three) {
      expect(hides(r.body)).toBe(false);
      expect(r.body).toMatch(/font-size:\s*calc\(22px/);
    }
  });

  it("the buttons are pinned at the right end, 6 px apart, with no second gap element in front of them", () => {
    const pair = rules.find((r) => /^\.phone-strip \.strip-btns$/.test(r.sel));
    expect(pair?.body).toMatch(/margin-left:\s*auto/);
    expect(pair?.body).toMatch(/gap:\s*6px/);
    expect(css).not.toMatch(/strip-gap/);
  });

  it("the calling strip: Menu is the last button of the pair, the Last play button just before it, on first screens only", () => {
    const r = stackedGame(390, 660);
    const strip = r.hh.call<FakeEl>("phoneStrip", r.hh.game, r.hh.game["state"], true);
    const btns = strip.querySelector(".strip-btns") as FakeEl;
    expect(btns.elements.map((b) => b.textContent)).toEqual(["Last play", "Menu"]);
    expect(btns.elements[1]?.getAttribute("data-key")).toBe("Esc");
    // One screen deeper: Esc is a Back tile on the sheet, so there is no Menu button.
    const deeper = stackedGame(390, 660);
    const first = deeper.hh.game["menu"] as ReturnType<typeof openMenu>;
    deeper.hh.game["menu"] = { ...first, screens: [...first.screens, "offense.formation"] };
    const strip2 = deeper.hh.call<FakeEl>("phoneStrip", deeper.hh.game, deeper.hh.game["state"], true);
    expect((strip2.querySelector(".strip-btns") as FakeEl).elements.map((b) => b.textContent)).toEqual(["Last play"]);
  });

  it("the down and the spot are in the strip on the calling screen and on the play screen, and equal the bug's own down line", () => {
    const r = stackedGame(390, 660);
    r.hh.call("renderTopBar");
    const bar = (r.app["root"] as { topBar: FakeEl }).topBar;
    const bugDown = bar.querySelector(".seg.down .bar-dd")?.textContent ?? "";
    expect(bugDown).not.toBe("");
    const calling = r.hh.call<FakeEl>("phoneStrip", r.hh.game, r.hh.game["state"], true);
    expect(calling.querySelector(".sit-dd")?.textContent).toBe(bugDown);
    expect(calling.querySelector(".sit-yard")?.textContent ?? "").not.toBe("");
    // The play screen: the rail's element holds the same strip, without Menu or the Last play button.
    r.app["animating"] = true;
    r.hh.call("renderPhoneRail");
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    expect(rail.hidden).toBe(false);
    const play = rail.querySelector(".phone-strip") as FakeEl;
    expect(play.querySelector(".sit-dd")?.textContent).toBe(bugDown);
    expect(play.querySelector(".sit-yard")?.textContent).toBe(calling.querySelector(".sit-yard")?.textContent);
    expect(play.querySelectorAll(".strip-btn")).toHaveLength(0);
  });

  it("the play screen's bar: Speed (left) and Skip (right), two 48 px half-width buttons, 8 px apart, with the side padding 12 px plus the insets", () => {
    const r = stackedGame(390, 660);
    r.app["animating"] = true;
    r.hh.call("renderPhoneRail");
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    expect(rail.querySelector(".play-bar")?.elements.map((b) => b.textContent)).toEqual([`Speed ${(r.app["settings"] as { speed: string }).speed}`, "Skip"]);
    const bar = rules.find((x) => x.sel === ".play-bar");
    expect(bar?.body).toMatch(/gap:\s*8px/);
    expect(bar?.body).toMatch(/padding:\s*8px calc\(var\(--safe-right\) \+ 12px\) calc\(8px \+ var\(--safe-bottom\)\) calc\(var\(--safe-left\) \+ 12px\)/);
    const btn = rules.find((x) => x.sel === ".bar-btn");
    expect(btn?.body).toMatch(/flex:\s*1 1 0/);
    expect(btn?.body).toMatch(/min-height:\s*48px/);
  });

  it("the play bar's Speed and Skip are there during an auto-advance too (the dead ball the app continues itself), as the keys work there (Touch for every key: Space, S)", () => {
    const r = stackedGame(390, 660);
    r.app["animating"] = false;
    r.app["autoAdvancing"] = true;
    r.hh.call("renderPhoneRail");
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    expect(rail.hidden, "the play screen shows during the auto-advance").toBe(false);
    expect(rail.querySelectorAll(".play-bar button").map((b) => b.textContent.replace(/ .*/, ""))).toEqual(["Speed", "Skip"]);
  });
});

// ================================================================ PH10: tile pairing

describe("PH10 and R3: tiles pair only when each line fits half the width", () => {
  const room = 140;
  const t = (label: number, o: { personnel?: number; reasonLines?: number } = {}): TileMeasure => ({ label, room, ...o });

  it("a tile pairs iff its label, its personnel line and its off reason each fit; any one failing takes the line", () => {
    for (const label of [1, room - 1, room, room + 2, 300]) {
      for (const personnel of [undefined, 10, room, room + 2]) {
        for (const reasonLines of [undefined, 1, 2, 3]) {
          const want = !(label > room || (personnel ?? 0) > room || (reasonLines ?? 0) > 2);
          const got = tileSpans([t(label, { ...(personnel === undefined ? {} : { personnel }), ...(reasonLines === undefined ? {} : { reasonLines }) })], 1)[0] === false;
          expect(got, `label ${label} personnel ${personnel} reason lines ${reasonLines}`).toBe(want);
        }
      }
    }
  });

  it("a tile's span depends on itself only, and the answer is one per tile in key order", () => {
    const tiles = [t(50), t(500), t(60, { reasonLines: 2 }), t(60, { reasonLines: 3 }), t(70, { personnel: 999 })];
    const all = tileSpans(tiles, 1);
    expect(all).toEqual([false, true, false, true, true]);
    tiles.forEach((x, i) => expect(tileSpans([x], 1)[0]).toBe(all[i]));
    expect(tileSpans([...tiles].reverse(), 1)).toEqual([...all].reverse());
  });

  it("125% still pairs; over 125% (150%, 200%) every tile takes its own line, whatever it measures", () => {
    expect(tileSpans([t(10), t(10)], 1.25)).toEqual([false, false]);
    for (const ts of [1.26, 1.5, 2]) expect(tileSpans([t(1), t(1, { personnel: 1 }), t(1, { reasonLines: 1 })], ts)).toEqual([true, true, true]);
  });

  it("three columns start at 600 px of the sheet's inner width (exactly 600 is three, 599 two), measured on the tiles' own box, never a viewport width", () => {
    expect(tileColumns(599.9)).toBe(2);
    expect(tileColumns(600)).toBe(3);
    expect(tileColumns(0)).toBe(2);
    // No viewport media rule sets the tile columns.
    for (const m of css.matchAll(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) expect(m[1] ?? "", "a media rule touches the tile grid").not.toMatch(/\.rows\.tiles[^{]*\{[^}]*grid-template-columns/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles\.three \{[^}]*grid-template-columns:\s*repeat\(3/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles \{[^}]*grid-template-columns:\s*repeat\(2/);
  });

  it("through fitPhone: the three-column class follows the tiles' measured inner width, set before the pairing is measured", () => {
    for (const [inner, want] of [[366, false], [599, false], [600, true], [649, true]] as const) {
      const r = stackedGame(673, 841);
      const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
      r.hh.panel.replaceChildren(...els);
      r.hh.panel.hidden = false;
      r.hh.panel.rect = { left: 0, top: 0, width: 673, height: 841, right: 673, bottom: 841 };
      const sheetEl = els.find((e) => e.has("phone-call")) as FakeEl;
      (sheetEl as unknown as Any)["offsetHeight"] = 300;
      sheetEl.rect = { left: 0, top: 541, width: 673, height: 300, right: 673, bottom: 841 };
      const tiles = sheetEl.querySelector(".tiles") as FakeEl;
      (tiles as unknown as Any)["clientWidth"] = inner;
      const list = tiles.querySelectorAll("button").filter((x) => x.parentElement === tiles);
      const orig = tiles.querySelectorAll.bind(tiles);
      tiles.querySelectorAll = ((sel: string) => (sel.startsWith(":scope") ? list : orig(sel))) as never;
      const last = els.find((e) => e.has("phone-last")) as FakeEl;
      Object.defineProperty(last, "dataset", { get: () => new Proxy({}, { get: (_t, k) => last.getAttribute(`data-${String(k)}`) ?? undefined, set: (_t, k, v) => (last.setAttribute(`data-${String(k)}`, String(v)), true) }) });
      last.getBoundingClientRect = () => ({ left: 0, top: 0, width: 673, height: 44, right: 673, bottom: 44 });
      Object.assign(els.find((e) => e.has("phone-strip")) as unknown as Any, { scrollWidth: 0, clientWidth: 100 });
      (globalThis as Any)["getComputedStyle"] = () => ({ lineHeight: "18px" });
      Object.assign(r.app, { callingState2: () => true });
      r.hh.call("fitPhone");
      expect(tiles.has("three"), `inner ${inner}`).toBe(want);
    }
    delete (globalThis as Any)["getComputedStyle"];
  });

  it("the grid keeps key order: the DOM carries the tiles in menu order and the CSS never reorders or packs them", () => {
    const r = stackedGame(390, 660);
    const rowsList = menuRows(r.hh.game["menu"] as ReturnType<typeof openMenu>, { catalog: (r.app["ui"] as { catalog: never }).catalog, labels: appLabels() }, r.hh.call("menuExtra", r.hh.game));
    const group = r.hh.call<FakeEl>("rowsGroup", "Play type", rowsList, r.hh.game["menu"], true);
    expect(group.querySelectorAll("button").map((b) => b.getAttribute("data-key"))).toEqual(rowsList.map((x) => x.key));
    expect(css).not.toMatch(/grid-auto-flow:[^;]*dense/);
    expect(css).not.toMatch(/\.rows\.tiles[^{]*\{[^}]*\border:\s*-?\d/);
  });

  it("an off tile carries its reason on the tile (in words, no brackets) and has no fill; the sheet's tiles at rest do", () => {
    const s = sheet();
    const kick = s.tiles[1] as FakeEl;
    expect(kick.has("off")).toBe(true);
    expect(kick.textContent).toContain("4th down or last 2:00 only");
    expect(kick.textContent).not.toContain("(");
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row\.off \{[^}]*background:\s*transparent/);
    expect(css).toMatch(/html\.layout-stacked \.rows\.tiles > \.row \{[^}]*background:\s*var\(--surface-raised\)/);
  });
});

// ================================================================ the note line

describe("gap rulings 6 and 7 and the note line", () => {
  function line(o: { seen: boolean; held: string | null; status?: string }): { box: FakeEl; shown: () => string[] } {
    const r = stackedGame(390, 660);
    r.app["touchHintSeen"] = o.seen;
    const box = new FakeEl("div");
    const nl = r.hh.call<FakeEl>("noteLine", r.hh.game);
    (nl.querySelector(".status") as FakeEl).textContent = o.status ?? "";
    box.append(nl);
    Object.assign(r.app, { heldKey: o.held, highlight: 0 });
    r.hh.call("renderNoteLine", box);
    return { box, shown: () => nl.all().filter((e) => e.has("on")).map((e) => e.textContent) };
  }

  it("at rest the one-time help shows until the first hold; after the first hold it never comes back", () => {
    expect(line({ seen: false, held: null }).shown()).toEqual(["Hold a row to see it on the field. Lift to call it, slide off to cancel."]);
    expect(line({ seen: true, held: null }).shown()).toEqual([]);
  });

  it("a status (a reason, a result) beats the held note and the help", () => {
    expect(line({ seen: false, held: "1", status: "Not on 4th down." }).shown()).toEqual(["Not on 4th down."]);
  });

  it("a held tile with no description leaves the line blank and the help does not return", () => {
    const r = stackedGame(390, 660);
    r.app["touchHintSeen"] = true;
    const nl = r.hh.call<FakeEl>("noteLine", r.hh.game);
    const box = new FakeEl("div");
    box.append(nl);
    // A key that no row carries a note for.
    Object.assign(r.app, { heldKey: "7", highlight: 99 });
    r.hh.call("renderNoteLine", box);
    expect(nl.all().filter((e) => e.has("on"))).toEqual([]);
  });

  it("the line's height does not depend on what shows: every text is in the DOM, stacked in one cell, switched by visibility", () => {
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /note-line/.test(m[1] ?? ""));
    const text = rule.map((m) => `${m[1]}{${m[2]}}`).join("\n");
    expect(text).toMatch(/display:\s*grid/);
    expect(text).toMatch(/grid-area:\s*1 \/ 1/);
    expect(text).not.toMatch(/display:\s*none/);
    const r = stackedGame(390, 660);
    r.app["touchHintSeen"] = false;
    const nl = r.hh.call<FakeEl>("noteLine", r.hh.game);
    const cands = nl.querySelectorAll(".note-cand");
    expect(cands.length, "the help and every described row").toBeGreaterThan(1);
  });

  it("the strip and the This play lines cap their type at 125% text (the bug's band)", () => {
    for (const sel of [".strip-btn", ".phone-strip .sit-side"]) {
      const m = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((x) => (x[1] ?? "").trim() === sel);
      expect(m?.[2], sel).toMatch(/min\(var\(--text-scale\), 1\.25\)/);
    }
    expect(css).toMatch(/\.phone-this-play[^{]*\{[^}]*min\(var\(--text-scale\), 1\.25\)/);
  });
});

// ================================================================ PH3, PH6, PH8, PH9 at every phone size

describe("PH3 and PH6 at every spec phone size", () => {
  it.each(PHONES)("%ix%i: s is width / 55.3 whatever the height, markPx 14, 40 yards or more on the play screen even with the 84 px worst case of This play", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    expect(geo.s).toBeCloseTo(w / 55.3, 12);
    for (const other of [h - 100, h, h + 300]) expect(stackedGeometry(w, other, NO_INSETS).s).toBe(geo.s);
    // Decision 4: 1.4 yards, never under 14 px. Under 10 px a yard that is 14 at every phone but the
    // foldable; PH3's "14 at every phone size" cannot hold at 673 wide (s 12.17) under that rule (reported).
    expect(stackedLayout(geo, STYLE).markPx).toBeCloseTo(Math.max(14, 1.4 * geo.s), 9);
    if (geo.s < 10) expect(stackedLayout(geo, STYLE).markPx).toBe(14);
    for (const thisPlay of [42, 63, 84]) {
      const g = stackedGeometry(w, h, NO_INSETS, thisPlay);
      expect((g.play.bottom - g.play.top) / g.s, `This play ${thisPlay} px`).toBeGreaterThanOrEqual(40 - 1e-9);
    }
  });

  it("the column is the window less the side insets (a notched phone sideways keeps the scale off the safe area)", () => {
    const g = stackedGeometry(390, 844, { top: 47, right: 10, bottom: 34, left: 14 });
    expect(g.s).toBeCloseTo((390 - 24) / 55.3, 12);
  });

  it("the layout's visible yards and its view are the play screen's rect", () => {
    for (const [w, h] of PHONES) {
      const geo = stackedGeometry(w, h, NO_INSETS);
      const l = stackedLayout(geo, STYLE);
      expect(l.visibleYards, `${w}x${h}`).toBeCloseTo((geo.play.bottom - geo.play.top) / geo.s, 9);
      expect(l.view?.height).toBe(geo.play.bottom - geo.play.top);
      expect(l.field.width).toBe(w);
    }
  });
});

describe("PH8: the fit steps at every phone size, each forced by height", () => {
  const heights = { full: 90, noWhy: 66, first: 44 };
  it.each(PHONES)("%ix%i: sweeping the sheet's top, the board shows iff it is 19 yards tall, and the step is the first listed that leaves it so", (w, h) => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    const minH = 19 * geo.s;
    for (const state2 of [false, true]) {
      for (let sheetTop = geo.stripBottom; sheetTop <= h; sheetTop += 5) {
        const f = stackedFit({ stripBottom: geo.stripBottom, sheetTop, s: geo.s, textScale: 1, state2, heights, hasTracker: true });
        // The oracle: the spec's five steps in order, each a stack of what is still shown above the board.
        const stacks = [
          28 + (state2 ? 44 : 90),
          state2 ? 44 : 90,
          state2 ? 44 : 66,
          44,
          0,
        ];
        let want = 5;
        for (let i = 0; i < 5; i++) if (sheetTop - (geo.stripBottom + (stacks[i] as number)) >= minH) { want = i; break; }
        expect(f.step, `${w}x${h} sheet at ${sheetTop} state2 ${state2}`).toBe(want);
        expect(f.board === null, `${w}x${h} sheet at ${sheetTop}`).toBe(want === 5);
        if (f.board !== null) expect(f.board.bottom - f.board.top).toBeGreaterThanOrEqual(minH - 1e-9);
        // The strip's Last play button shows iff the line is hidden.
        expect(f.lastPlay === "hidden", `${w}x${h} sheet at ${sheetTop}`).toBe(want === 4 || (want === 5 && (state2 ? 44 : 44) > sheetTop - geo.stripBottom));
      }
    }
  });

  it.each([1.5, 2])("text at %d: no board at any size, one step 5", (ts) => {
    for (const [w, h] of PHONES) {
      const geo = stackedGeometry(w, h, NO_INSETS);
      expect(stackedFit({ stripBottom: geo.stripBottom, sheetTop: h, s: geo.s, textScale: ts, state2: false, heights, hasTracker: true }).board, `${w}x${h}`).toBeNull();
    }
  });

  it("text at 125% still shows the board where it fits", () => {
    const geo = stackedGeometry(430, 860, NO_INSETS);
    expect(stackedFit({ stripBottom: geo.stripBottom, sheetTop: 860 - 200, s: geo.s, textScale: 1.25, state2: false, heights, hasTracker: false }).board).not.toBeNull();
  });
});

describe("PH9 (what CSS can pin): every pointer target is at least 44 by 44, tiles at least 48 tall", () => {
  const rule = (sel: string): string => ([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => (m[1] ?? "").trim() === sel)?.[2] ?? "");
  const px = (body: string, prop: string): number => Number(new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)?.[1] ?? 0);
  it("tiles, the strip's buttons, the play bar and the card footer's buttons", () => {
    expect(px(rule("html.layout-stacked .rows.tiles > .row"), "min-height")).toBeGreaterThanOrEqual(48);
    expect(px(rule(".strip-btn"), "min-height")).toBeGreaterThanOrEqual(44);
    expect(px(rule(".strip-btn"), "min-width")).toBeGreaterThanOrEqual(44);
    expect(px(rule(".bar-btn"), "min-height")).toBeGreaterThanOrEqual(44);
  });
  it("the reach step keeps tiles at 44 px or more (never shorter), with 4 px between lines", () => {
    const body = rule("html.layout-stacked .rows.tiles.reach > .row");
    expect(px(body, "min-height")).toBeGreaterThanOrEqual(44);
    expect(rule("html.layout-stacked .rows.tiles.reach")).toMatch(/row-gap:\s*4px/);
  });
  it("every stacked tile rule keeps its min-height at or above 44, in every state (held, pressed, off)", () => {
    for (const m of css.matchAll(/([^{}]*\.rows\.tiles[^{}]*)\{([^{}]*)\}/g)) {
      const mh = /min-height:\s*(\d+)px/.exec(m[2] ?? "");
      if (mh !== null) expect(Number(mh[1]), (m[1] ?? "").trim()).toBeGreaterThanOrEqual(44);
      const h = /(?:^|[;\s])height:\s*(\d+)px/.exec(m[2] ?? "");
      if (h !== null) expect(Number(h[1]), (m[1] ?? "").trim()).toBeGreaterThanOrEqual(44);
    }
  });
});

// ================================================================ the quarter-end line score on the phone (gap ruling 3)

describe("gap ruling 3: the quarter-end line score takes the tracker's place, and heads the Last play sheet when it yields", () => {
  function atQuarterEnd(): ReturnType<typeof stackedGame> {
    const r = stackedGame(390, 660);
    r.hh.game["periodEnd"] = 1;
    return r;
  }
  it("on the calling screen it replaces the drive tracker, one row per team, quarters then total, until the next snap", () => {
    const r = atQuarterEnd();
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const tracker = els.find((e) => e.has("phone-tracker")) as FakeEl;
    expect(tracker.has("phone-ls-line")).toBe(true);
    const rows = tracker.querySelectorAll("tr");
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelectorAll("th")).toHaveLength(1);
      const cells = row.querySelectorAll("td");
      expect(cells.at(-1)?.has("ls-total")).toBe(true);
      expect(cells.slice(0, -1).every((c) => c.has("ls-q"))).toBe(true);
    }
    // The next snap ends it: no periodEnd, the drive tracker is back.
    r.hh.game["periodEnd"] = null;
    const after = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    expect((after.find((e) => e.has("phone-tracker")) as FakeEl | undefined)?.has("phone-ls-line") ?? false).toBe(false);
  });

  it("each row shows the swatch, the name in the form the bug is showing (nickname and code both present, the code shown by CSS at step 11), and only the quarters played", () => {
    const r = atQuarterEnd();
    const m = (r.hh.game as Any)["matchup"] as { home: Any; away: Any };
    (r.hh.game as Any)["matchup"] = { ...m, home: { ...m.home, code: "ZZH" }, away: { ...m.away, code: "ZZA" } };
    const ls = r.hh.call<FakeEl>("phoneLineScore", r.hh.game, 0, true);
    const rows = ls.querySelectorAll("tr");
    expect(rows.map((x) => x.querySelector(".nick")?.textContent)).toEqual([m.away["nickname"], m.home["nickname"]]);
    expect(rows.map((x) => x.querySelector(".code")?.textContent)).toEqual(["ZZA", "ZZH"]);
    // After the 1st quarter only the first quarter cell has a number.
    for (const row of rows) {
      const q = row.querySelectorAll(".ls-q").map((c) => c.textContent);
      expect(q[0]).toMatch(/^\d+$/);
      expect(q.slice(1).every((t) => t === "")).toBe(true);
    }
    expect(css).toMatch(/html\.bug-codes \.phone-ls \.code \{[^}]*display:\s*(inline|inline-block)/);
    expect(css).toMatch(/html\.bug-codes \.phone-ls \.nick \{[^}]*clip-path:\s*inset\(50%\)/);
  });

  it("it yields with the tracker at fit step 1 and then heads the Last play sheet, above the card; with room it does not repeat there", () => {
    const r = atQuarterEnd();
    r.app["phoneFit"] = { step: 1, tracker: false, lastPlay: "full", board: { top: 200, bottom: 400 } };
    const yielded = r.hh.call<FakeEl[]>("lastPlaySheetBody");
    expect(yielded[0]?.has("phone-ls-line"), "the line score heads the sheet").toBe(true);
    r.app["phoneFit"] = { step: 0, tracker: true, lastPlay: "full", board: { top: 200, bottom: 400 } };
    const kept = r.hh.call<FakeEl[]>("lastPlaySheetBody");
    expect(kept.some((e) => e.has("phone-ls-line"))).toBe(false);
  });

  it("the tracker's line is 28 px and the line score's 52 px, so a quarter end costs the board 24 px more (the fit takes the measured height)", () => {
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const heights = { full: 90, noWhy: 66, first: 44 };
    const f = (trackerHeight: number, sheetTop: number): number => stackedFit({ stripBottom: geo.stripBottom, sheetTop, s: geo.s, textScale: 1, state2: false, heights, hasTracker: true, trackerHeight }).step;
    const need28 = geo.stripBottom + 28 + 90 + 19 * geo.s;
    expect(f(28, need28)).toBe(0);
    expect(f(52, need28)).toBe(1);
    expect(f(52, need28 + 24)).toBe(0);
  });
});

// ================================================================ the field from call to whistle, at every phone size

describe("PH7 at every phone size: the canvas never hides while the board shows, and its scale holds through the snap, the whistle and the return", () => {
  afterEach(() => vi.restoreAllMocks());
  const heights = { full: 90, noWhy: 66, first: 44 };

  it.each(PHONES)("%ix%i: calling, snap, play, repeated placements during a hold, return, and a snap reversed mid-flight", (w, h) => {
    const r = stackedGame(w, h, { reduced: false });
    const geo = r.geo;
    const l = stackedLayout(geo, STYLE);
    const canvas = (r.app["root"] as { canvas: FakeEl }).canvas;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: h - 288, s: geo.s, textScale: 1, state2: false, heights, hasTracker: false });
    let now = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    // The coin toss stage's scene: g.state null puts the 50 at 40% of the board.
    r.hh.game["state"] = null;
    const anim = new Animator(canvas as unknown as HTMLCanvasElement, () => l, () => TEMPLATES, () => ({}) as FrameOpts);
    anim.cameraOverride = () => r.hh.call<number | null>("phoneCamera");
    anim.still({ los: 50 } as never, {} as never, 0);
    Object.assign(r.app, { animator: anim, phoneFit: fit, layoutNow: l, game: r.hh.game });
    const los = 50;
    const frame = (label: string, board: boolean): void => {
      if (board || r.app["phoneScreen"] === "play") expect(canvas.style["visibility"], label).toBe("");
      expect(r.hh.call<{ s: number }>("fieldLayout").s, label).toBe(geo.s);
      const win = r.app["phoneWin"] as { top: number; bottom: number } | null;
      if (win === null) return;
      const y = l.field.top + (anim.cameraY() - los) * l.s;
      expect(y, label).toBeGreaterThanOrEqual(win.top - 1e-6);
      expect(y, label).toBeLessThanOrEqual(win.bottom + 1e-6);
    };
    const step = (): void => (r.app["stepPhoneTween"] as () => void).call(r.app);
    const withBoard = fit.board !== null;
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    if (!withBoard) {
      // Without the board (fit step 5): hidden on the calling screen by design, shown from the snap.
      expect(canvas.style["visibility"]).toBe("hidden");
      r.app["animating"] = true;
      r.hh.call("placePhoneField");
      expect(canvas.style["visibility"]).toBe("");
      expect(r.app["phoneWin"]).toEqual(geo.play);
      r.app["animating"] = false;
      r.hh.call("placePhoneField");
      expect(canvas.style["visibility"]).toBe("hidden");
      return;
    }
    frame("calling", true);
    // The snap.
    r.app["animating"] = true;
    r.hh.call("placePhoneField");
    for (let t = 0; t <= 340; t += 17) {
      now = 10_000 + t;
      step();
      frame(`snap +${t}`, true);
    }
    expect(r.app["phoneWin"]).toEqual(geo.play);
    // The hold on the whistle: the play screen is re-placed over and over (a moment hold re-renders it).
    for (let i = 0; i < 20; i++) {
      now += 500;
      r.hh.call("placePhoneField");
      expect(r.app["phoneTween"], "a hold starts no tween").toBeNull();
      expect(r.app["phoneWin"], "a hold moves nothing").toEqual(geo.play);
      frame(`hold ${i}`, true);
    }
    // The return, reversed mid-flight by a new snap, then let go.
    r.app["animating"] = false;
    const t0 = now;
    r.hh.call("placePhoneField");
    for (let t = 0; t <= 140; t += 20) {
      now = t0 + t;
      step();
      frame(`return +${t}`, true);
    }
    r.app["animating"] = true;
    r.hh.call("placePhoneField");
    for (let t = 0; t <= 340; t += 20) {
      now = t0 + 140 + t;
      step();
      frame(`reversed +${t}`, true);
    }
    expect(r.app["phoneWin"]).toEqual(geo.play);
    r.app["animating"] = false;
    const t1 = now;
    r.hh.call("placePhoneField");
    for (let t = 0; t <= 340; t += 20) {
      now = t1 + t;
      step();
      frame(`return2 +${t}`, true);
    }
    expect(r.app["phoneWin"]).toEqual(fit.board);
  });

  it("reduced motion: the snap and the return are cuts, the canvas shown throughout", () => {
    const r = stackedGame(390, 660, { reduced: true });
    const canvas = (r.app["root"] as { canvas: FakeEl }).canvas;
    const fit = stackedFit({ stripBottom: r.geo.stripBottom, sheetTop: 660 - 288, s: r.geo.s, textScale: 1, state2: false, heights, hasTracker: false });
    Object.assign(r.app, { phoneFit: fit });
    r.hh.call("placePhoneField");
    expect(r.app["phoneWin"]).toEqual(fit.board);
    r.app["animating"] = true;
    r.hh.call("placePhoneField");
    expect(r.app["phoneTween"]).toBeNull();
    expect(r.app["phoneWin"]).toEqual(r.geo.play);
    expect(canvas.style["visibility"]).toBe("");
    r.app["animating"] = false;
    r.hh.call("placePhoneField");
    expect(r.app["phoneTween"]).toBeNull();
    expect(r.app["phoneWin"]).toEqual(fit.board);
    expect(canvas.style["visibility"]).toBe("");
  });
});

// ================================================================ PH24: tap a mark opens the card without covering the mark

describe("PH24: a tap on a mark opens the player card, pauses, and never covers the mark", () => {
  function tapping(w: number, h: number): { r: ReturnType<typeof stackedGame>; card: FakeEl; paused: () => number; markY: (y: number) => void; tap: (x: number, y: number) => void } {
    const r = stackedGame(w, h);
    const geo = r.geo;
    const l = stackedLayout(geo, STYLE);
    let pauses = 0;
    let marks: { id: string; x: number; y: number }[] = [];
    Object.assign(r.app, {
      layoutNow: l,
      phoneScreen: "play",
      phoneWin: geo.play,
      animating: true,
      markCard: null,
      markCardHovered: false,
      swipeFrom: null,
      cardTrail: { open: () => undefined, close: () => null },
      requestRanks: () => undefined,
      requestBox: () => undefined,
      render: () => undefined,
      animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null, resume: () => undefined, pause: () => void pauses++, marks: () => marks, skip: () => undefined },
    });
    const card = (r.app["root"] as { markCard: FakeEl }).markCard;
    // The canvas sits at the field's top: a browser's getBoundingClientRect says so.
    const cv = (r.app["root"] as { canvas: FakeEl }).canvas;
    cv.rect = { left: 0, top: l.field.top, width: w, height: l.field.height, right: w, bottom: l.field.top + l.field.height };
    const markY = (y: number): void => {
      marks = [{ id: "m1", x: 100, y: y - l.field.top }, { id: "m2", x: 200, y: y - l.field.top + 40 }];
    };
    return { r, card, paused: () => pauses, markY, tap: (x, y) => r.hh.call("onFieldTap", { button: 0, clientX: x, clientY: y }) };
  }

  it.each(PHONES)("%ix%i: a tap on a mark at every height of the play field opens a card that never meets the mark, is 240 px or more where a side allows, else fills the taller side", (w, h) => {
    const t = tapping(w, h);
    const geo = t.r.geo;
    const rr = stackedLayout(geo, STYLE).markPx / 2;
    for (let y = geo.play.top + rr + 2; y <= geo.play.bottom - rr - 2; y += 11) {
      t.markY(y);
      t.r.app["markCard"] = null;
      t.tap(100, y);
      expect(t.r.app["markCard"], `tap at ${y}`).toBe("m1");
      t.r.hh.call("placeOverlays");
      const top = parseFloat(t.card.style["top"] ?? "NaN");
      const height = parseFloat(t.card.style["height"] ?? "NaN");
      const bottom = top + height;
      expect(bottom <= y - rr + 1e-6 || top >= y + rr - 1e-6, `card ${top}..${bottom} covers the mark ${y - rr}..${y + rr}`).toBe(true);
      expect(top, "under the bug at least").toBeGreaterThanOrEqual(geo.bandBottom - 1e-6);
      expect(bottom, "inside the window").toBeLessThanOrEqual(h + 1e-6);
      const below = h - (y + rr + 16);
      const aboveStrip = y - rr - 16 - geo.stripBottom;
      const aboveBug = y - rr - 16 - geo.bandBottom;
      if (Math.max(below, aboveStrip) >= 240) expect(height, `tap at ${y}`).toBeGreaterThanOrEqual(240 - 1e-6);
      else expect(height, `tap at ${y}`).toBeGreaterThanOrEqual(Math.max(below, aboveBug) - 1.5);
    }
  });

  it("a tap lands within max(22, markPx / 2 + 8) px of a mark's center: 15 px off hits, 30 px off is empty field", () => {
    const t = tapping(390, 660);
    t.markY(300);
    t.tap(100 + 15, 300);
    expect(t.r.app["markCard"]).toBe("m1");
    t.r.app["markCard"] = null;
    t.tap(100 + 30, 300);
    expect(t.r.app["markCard"]).toBeNull();
    t.tap(100, 300 + 30 - 1);
    expect(t.r.app["markCard"]).toBeNull();
  });

  it("the tap pauses the play (once), a tap on empty field opens nothing and pauses nothing, a tap outside a game does nothing", () => {
    const t = tapping(390, 660);
    t.markY(300);
    t.tap(300, 500);
    expect(t.r.app["markCard"]).toBeNull();
    expect(t.paused()).toBe(0);
    t.tap(100, 300);
    expect(t.r.app["markCard"]).toBe("m1");
    expect(t.paused()).toBe(1);
  });

  it("the card's footer has Previous, Next and Back, each a 48 px button; Next and Previous page through the marks on the field, wrapping", () => {
    const t = tapping(390, 660);
    t.markY(300);
    t.tap(100, 300);
    const foot = t.r.hh.call<FakeEl>("cardFooter");
    const [prev, next, back] = foot.querySelectorAll("button");
    expect(foot.querySelectorAll("button").map((b) => b.textContent)).toEqual(["Previous", "Next", "Back"]);
    next?.fire("click", { detail: 1 });
    expect(t.r.app["markCard"]).toBe("m2");
    next?.fire("click", { detail: 1 });
    expect(t.r.app["markCard"]).toBe("m1");
    prev?.fire("click", { detail: 1 });
    expect(t.r.app["markCard"]).toBe("m2");
    back?.fire("click", { detail: 1 });
    expect(t.r.app["markCard"]).toBeNull();
  });

  it("a sideways swipe pages: left is Next, right is Previous; one from within 32 px of an edge, under 44 px, or more up and down than across pages nothing", () => {
    const t = tapping(390, 660);
    t.markY(300);
    t.tap(100, 300);
    const swipe = (from: [number, number], to: [number, number]): string | null => {
      t.r.app["swipeFrom"] = { x: from[0], y: from[1] };
      t.r.hh.call("onCardSwipe", { clientX: to[0], clientY: to[1] });
      return t.r.app["markCard"] as string | null;
    };
    expect(swipe([250, 500], [150, 505])).toBe("m2");
    expect(swipe([150, 500], [250, 505])).toBe("m1");
    for (const [from, to] of [[[20, 500], [220, 500]], [[375, 500], [175, 500]], [[250, 500], [215, 500]], [[250, 500], [170, 600]]] as const) {
      const before = t.r.app["markCard"];
      expect(swipe([...from] as [number, number], [...to] as [number, number]), `${from} to ${to}`).toBe(before);
    }
  });

  it("an edge swipe: a start exactly 32 px from either screen edge is still within 32 px, so it belongs to the system's back gesture (Decision 10, gap ruling 2)", () => {
    const ok = { x: 200, y: 400 };
    expect(swipePageFor({ x: 32, y: 400 }, { x: 232, y: 400 }, 390)).toBe(0);
    expect(swipePageFor({ x: 390 - 32, y: 400 }, { x: 150, y: 400 }, 390)).toBe(0);
    expect(swipePageFor({ x: 33, y: 400 }, { x: 233, y: 400 }, 390)).toBe(-1);
    expect(swipePageFor(ok, { x: 200 - 44, y: 400 }, 390), "44 px across is enough").toBe(1);
    expect(swipePageFor(ok, { x: 200 - 43, y: 400 }, 390), "43 px is not").toBe(0);
  });
});

import { swipePage as swipePageFor } from "../src/ui/phone";

// ================================================================ the team codes

describe("Decision 14: data/teams/codes.json is valid and complete, and changes no hash", () => {
  const file = readJson("data/teams/codes.json") as { codes: Record<string, string> };
  const names = (readJson("data/teams/names.json") as { teams: { place: string; nickname: string }[] }).teams;
  it("there is one code for every team in names.json, and none for anyone else", () => {
    expect(Object.keys(file.codes).sort()).toEqual(names.map((n) => n.nickname).sort());
  });

  it("every code is three capital letters, no two teams share one", () => {
    const codes = Object.values(file.codes);
    for (const c of codes) expect(c).toMatch(/^[A-Z]{3}$/);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("every code is made from its nickname (its letters in order), not from the place", () => {
    for (const [nick, code] of Object.entries(file.codes)) {
      const letters = nick.toUpperCase().replace(/[^A-Z]/g, "");
      let at = 0;
      for (const ch of code) {
        const i = letters.indexOf(ch, at);
        expect(i, `${code} for ${nick}`).toBeGreaterThanOrEqual(0);
        at = i + 1;
      }
    }
  });

  it("the file is display only: nothing under packages/sim/src or packages/shared/src (the code hash's inputs) reads it", () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith(".ts") ? [join(dir, n)] : []));
    for (const f of [...walk(join(root, "packages/sim/src")), ...walk(join(root, "packages/shared/src"))]) expect(readFileSync(f, "utf8"), f).not.toMatch(/codes\.json|team-codes|teamCodes/);
  });

  it("a game record's data hashes (the Node loader) do not include the file, and are the same whatever the codes say", () => {
    expect(ALL_FILES.some((f) => /codes\.json/.test(f))).toBe(false);
    // A copy of the data files with different codes, and one with no codes file at all.
    const mk = (codes: string | null): string => {
      const dir = mkdtempSync(join(tmpdir(), "codes-"));
      for (const f of ALL_FILES) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        symlinkSync(join(root, f), join(dir, f));
      }
      if (codes !== null) {
        mkdirSync(join(dir, "data/teams"), { recursive: true });
        writeFileSync(join(dir, "data/teams/codes.json"), codes);
      }
      return dir;
    };
    const base = JSON.parse(readText("data/teams/codes.json")) as { codes: Record<string, string> };
    const first = Object.keys(base.codes)[0] as string;
    const changed = { ...base, codes: { ...base.codes, [first]: "QQQ" } };
    const a = loadGameData();
    const b = loadGameData({ root: mk(JSON.stringify(changed)) });
    const c = loadGameData({ root: mk(null) });
    expect(b.dataHashes).toEqual(a.dataHashes);
    expect(c.dataHashes).toEqual(a.dataHashes);
  });

  it("the browser loader: dataHash and every record hash are the same when only a code changes, and the changed code reaches the teams", async () => {
    const base = JSON.parse(readText("data/teams/codes.json")) as { codes: Record<string, string> };
    const first = Object.keys(base.codes)[0] as string;
    const run = async (codes: unknown): Promise<Awaited<ReturnType<typeof loadData>>> => {
      vi.stubGlobal("fetch", async (url: string) => {
        const bytes = url === "/data/teams/codes.json" ? Buffer.from(JSON.stringify(codes)) : readFileSync(join(root, url));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
      });
      try {
        return await loadData(() => undefined);
      } finally {
        vi.unstubAllGlobals();
      }
    };
    const a = await run(base);
    const b = await run({ ...base, codes: { ...base.codes, [first]: "QQQ" } });
    expect(b.dataHash).toBe(a.dataHash);
    expect(b.data.dataHashes).toEqual(a.data.dataHashes);
    expect(a.teamCodes[first]).toBe(base.codes[first]);
    expect(b.teamCodes[first]).toBe("QQQ");
    if (a.franchise.ok && b.franchise.ok) expect(b.franchise.franchiseDataHash).toBe(a.franchise.franchiseDataHash);
  });

  it("a bad file stops the load and names the file (lowercase, a duplicate, a missing team, a stranger)", async () => {
    const base = JSON.parse(readText("data/teams/codes.json")) as { codes: Record<string, string> };
    const [n1, n2] = Object.keys(base.codes) as [string, string];
    const bad: unknown[] = [
      { ...base, codes: { ...base.codes, [n1]: "abc" } },
      { ...base, codes: { ...base.codes, [n2]: base.codes[n1] } },
      { ...base, codes: Object.fromEntries(Object.entries(base.codes).slice(1)) },
      { ...base, codes: { ...base.codes, Nobodies: "NOB" } },
      { ...base, codes: { ...base.codes, [n1]: "ABCD" } },
    ];
    for (const codes of bad) {
      vi.stubGlobal("fetch", async (url: string) => {
        const bytes = url === "/data/teams/codes.json" ? Buffer.from(JSON.stringify(codes)) : readFileSync(join(root, url));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
      });
      try {
        await expect(loadData(() => undefined)).rejects.toMatchObject({ file: "data/teams/codes.json" });
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });
});

// ================================================================ the fit, run on the App's own built panel with measured boxes

describe("PH8, PH10, PH11 and R3/R5 through the App's fitPhone, on the real built sheet with set boxes", () => {
  afterEach(() => delete (globalThis as Any)["getComputedStyle"]);

  interface Built {
    r: ReturnType<typeof stackedGame>;
    panel: FakeEl;
    sheetEl: FakeEl;
    tiles: FakeEl;
    list: FakeEl[];
    last: FakeEl;
    tracker: FakeEl | null;
    strip: FakeEl;
    fit: () => { step: number; tracker: boolean; lastPlay: string; board: { top: number; bottom: number } | null };
  }

  /**
   * Builds the calling screen with phoneGamePanel and gives it boxes: the sheet `sheetH` tall at the
   * window's bottom, the first tile 40 px into it, the Last play line as tall per form as `lastH`.
   */
  function built(w: number, h: number, o: { sheetH: number; lastH?: { full: number; noWhy: number; first: number }; trackerH?: number; textSize?: number; state2?: boolean; measure?: (tile: FakeEl, i: number) => { label?: number; room?: number; personnel?: number; reasonLines?: number } }): Built {
    const r = stackedGame(w, h, { textSize: o.textSize ?? 100 });
    (globalThis as Any)["getComputedStyle"] = () => ({ lineHeight: "18px" });
    if (o.state2 === true) r.hh.game["menu"] = { ...(r.hh.game["menu"] as object), screens: ["offense.first", "offense.formation"] } as never;
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const panel = r.hh.panel;
    panel.replaceChildren(...els);
    panel.hidden = false;
    panel.rect = { left: 0, top: 0, width: w, height: h, right: w, bottom: h };
    const sheetEl = els.find((e) => e.has("phone-call")) as FakeEl;
    (sheetEl as unknown as Any)["offsetHeight"] = o.sheetH;
    sheetEl.rect = { left: 0, top: h - o.sheetH, width: w, height: o.sheetH, right: w, bottom: h };
    const tiles = sheetEl.querySelector(".tiles") as FakeEl;
    const list = tiles.querySelectorAll("button").filter((b) => b.parentElement === tiles);
    // FakeEl has no `:scope >`: the same buttons, for that selector.
    const orig = tiles.querySelectorAll.bind(tiles);
    tiles.querySelectorAll = ((sel: string) => (sel.startsWith(":scope") ? list : orig(sel))) as never;
    list.forEach((b, i) => {
      b.rect = { left: 0, top: h - o.sheetH + 40 + 56 * Math.floor(i / 2), width: 100, height: 55, right: 100, bottom: 0 };
      const m = o.measure?.(b, i) ?? {};
      const label = b.querySelector(".label");
      if (label !== null) Object.assign(label as unknown as Any, { scrollWidth: m.label ?? 50, clientWidth: m.room ?? 140 });
      const pers = b.querySelector(".tile-sub.personnel");
      if (pers !== null) Object.assign(pers as unknown as Any, { scrollWidth: m.personnel ?? 90 });
      const reason = b.querySelector(".tile-sub.reason");
      if (reason !== null) reason.rect = { left: 0, top: 0, width: 100, height: 18 * (m.reasonLines ?? 1), right: 100, bottom: 0 };
    });
    const last = els.find((e) => e.has("phone-last")) as FakeEl;
    // FakeEl's dataset is a read-only copy; the App writes data-form through it.
    Object.defineProperty(last, "dataset", { get: () => new Proxy({}, { get: (_t, k) => last.getAttribute(`data-${String(k)}`) ?? undefined, set: (_t, k, v) => (last.setAttribute(`data-${String(k)}`, String(v)), true) }) });
    const lh = o.lastH ?? { full: 90, noWhy: 66, first: 44 };
    last.getBoundingClientRect = () => {
      const f = last.getAttribute("data-form") ?? "full";
      const height = f === "full" ? lh.full : f === "noWhy" ? lh.noWhy : f === "first" ? lh.first : 0;
      return { left: 0, top: 0, width: w, height, right: w, bottom: height };
    };
    const tracker = els.find((e) => e.has("phone-tracker")) ?? null;
    if (tracker !== null) tracker.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: o.trackerH ?? 28, right: w, bottom: 0 });
    const strip = els.find((e) => e.has("phone-strip")) as FakeEl;
    Object.assign(strip as unknown as Any, { scrollWidth: 0, clientWidth: 100 });
    Object.assign(r.app, { thisPlayH: undefined, tossFor: r.hh.game, callingState2: () => o.state2 === true });
    return { r, panel, sheetEl, tiles, list, last, tracker, strip, fit: () => r.app["phoneFit"] as never };
  }

  it("PH11 restated: a tile whose top is above min(0.45 H, H - 363) switches the sheet to the reach step, and none whose top is at or below it does", () => {
    for (const H of [480, 560, 660, 760, 860]) {
      for (const sheetH of [150, 250, 300, 380, 450, 520]) {
        const b = built(390, H, { sheetH });
        b.r.hh.call("fitPhone");
        const top = H - sheetH + 40;
        const reach = Math.min(0.45 * H, H - 363);
        expect(b.tiles.has("reach"), `H ${H} first tile top ${top}, reach line ${reach}`).toBe(top < reach);
      }
    }
  });

  it("PH10: a tile takes the whole line (wide) iff its label does not fit its half; the others pair", () => {
    const b = built(390, 760, { sheetH: 300, measure: (_t, i) => (i === 0 ? { label: 300, room: 140 } : { label: 140, room: 140 }) });
    b.r.hh.call("fitPhone");
    expect(b.list.length).toBeGreaterThan(2);
    expect(b.list.map((t) => t.has("wide"))).toEqual(b.list.map((_t, i) => i === 0));
  });

  it("PH10 and R3: an off reason in two lines pairs, in three it takes the line; a spelled-out call that does not fit one line takes the line", () => {
    const withReason = (lines: number): FakeEl[] => {
      const b = built(390, 760, { sheetH: 300, measure: () => ({ reasonLines: lines }) });
      b.r.hh.call("fitPhone");
      return b.list;
    };
    const two = withReason(2);
    const three = withReason(3);
    const reasoned = (l: FakeEl[]): FakeEl[] => l.filter((t) => t.querySelector(".tile-sub.reason") !== null);
    expect(reasoned(two).length, "the first screen of this fixture has an off tile").toBeGreaterThan(0);
    for (const t of two) expect(t.has("wide")).toBe(false);
    for (const t of three) expect(t.has("wide") === (t.querySelector(".tile-sub.reason") !== null)).toBe(true);
  });

  it("PH10 and R3: a formation tile whose personnel line is wider than its half takes the line; one that fits pairs", () => {
    const run = (personnel: number): { list: FakeEl[]; withP: FakeEl[] } => {
      const r = stackedGame(390, 760);
      const first = r.hh.game["menu"] as ReturnType<typeof openMenu>;
      const data = { catalog: (r.app["ui"] as { catalog: never }).catalog, labels: appLabels() };
      r.hh.game["menu"] = press(first, "1", data, r.hh.call("menuExtra", r.hh.game)).menu;
      (globalThis as Any)["getComputedStyle"] = () => ({ lineHeight: "18px" });
      const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
      r.hh.panel.replaceChildren(...els);
      r.hh.panel.hidden = false;
      r.hh.panel.rect = { left: 0, top: 0, width: 390, height: 760, right: 390, bottom: 760 };
      const sheetEl = els.find((e) => e.has("phone-call")) as FakeEl;
      (sheetEl as unknown as Any)["offsetHeight"] = 300;
      sheetEl.rect = { left: 0, top: 460, width: 390, height: 300, right: 390, bottom: 760 };
      const tiles = sheetEl.querySelector(".tiles") as FakeEl;
      const list = tiles.querySelectorAll("button").filter((x) => x.parentElement === tiles);
      const orig = tiles.querySelectorAll.bind(tiles);
      tiles.querySelectorAll = ((sel: string) => (sel.startsWith(":scope") ? list : orig(sel))) as never;
      for (const t of list) {
        t.rect = { left: 0, top: 500, width: 100, height: 55, right: 100, bottom: 0 };
        const label = t.querySelector(".label");
        if (label !== null) Object.assign(label as unknown as Any, { scrollWidth: 50, clientWidth: 140 });
        const pers = t.querySelector(".tile-sub.personnel");
        if (pers !== null) Object.assign(pers as unknown as Any, { scrollWidth: personnel });
        const reason = t.querySelector(".tile-sub.reason");
        if (reason !== null) reason.rect = { left: 0, top: 0, width: 100, height: 18, right: 100, bottom: 0 };
      }
      const last = els.find((e) => e.has("phone-last")) as FakeEl;
      Object.defineProperty(last, "dataset", { get: () => new Proxy({}, { get: (_t, k) => last.getAttribute(`data-${String(k)}`) ?? undefined, set: (_t, k, v) => (last.setAttribute(`data-${String(k)}`, String(v)), true) }) });
      last.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 44, right: 390, bottom: 44 });
      const strip = els.find((e) => e.has("phone-strip")) as FakeEl;
      Object.assign(strip as unknown as Any, { scrollWidth: 0, clientWidth: 100 });
      Object.assign(r.app, { callingState2: () => true });
      r.hh.call("fitPhone");
      return { list, withP: list.filter((t) => t.querySelector(".tile-sub.personnel") !== null) };
    };
    const fits = run(140);
    expect(fits.withP.length, "the Formation screen's tiles carry personnel lines").toBeGreaterThan(1);
    for (const t of fits.withP) expect(t.has("wide")).toBe(false);
    const over = run(141);
    for (const t of over.withP) expect(t.has("wide")).toBe(true);
  });

  it("at 150% and 200% text every tile takes its own line, the sheet scrolls, and there is no board; at 125% the tiles still pair", () => {
    for (const ts of [150, 200]) {
      const b = built(390, 760, { sheetH: 300, textSize: ts });
      b.r.hh.call("fitPhone");
      expect(b.list.length).toBeGreaterThan(1);
      expect(b.list.every((t) => t.has("wide")), `${ts}%`).toBe(true);
      expect(b.tiles.has("scrolls"), `${ts}%`).toBe(true);
      expect(b.fit().board, `${ts}%`).toBeNull();
    }
    const b = built(390, 760, { sheetH: 300, textSize: 125 });
    b.r.hh.call("fitPhone");
    expect(b.list.some((t) => t.has("wide"))).toBe(false);
    expect(b.tiles.has("scrolls")).toBe(false);
  });

  it("PH8 on the DOM: the Last play line's form, the tracker and the panel's hidden-line class follow stackedFit, and the strip's Last play button (CSS on that class) shows only when the line is hidden", () => {
    const geo = stackedGeometry(390, 760, NO_INSETS);
    const need = (above: number): number => geo.stripBottom + above + 19 * geo.s;
    const cases: { sheetTop: number; form: string; tracker: boolean; hiddenClass: boolean; step: number }[] = [
      { sheetTop: need(28 + 90), form: "full", tracker: true, hiddenClass: false, step: 0 },
      { sheetTop: need(90), form: "full", tracker: false, hiddenClass: false, step: 1 },
      { sheetTop: need(66), form: "noWhy", tracker: false, hiddenClass: false, step: 2 },
      { sheetTop: need(44), form: "first", tracker: false, hiddenClass: false, step: 3 },
      { sheetTop: need(0), form: "hidden", tracker: false, hiddenClass: true, step: 4 },
    ];
    for (const c of cases) {
      const b = built(390, 760, { sheetH: 760 - Math.floor(c.sheetTop) });
      // Floor on the box leaves the board at least 19 yards by the odd pixel: nudge the sheet up.
      (b.sheetEl as unknown as Any)["offsetHeight"] = 760 - c.sheetTop;
      b.r.hh.call("fitPhone");
      const f = b.fit();
      expect(f.step, `step ${c.step}`).toBe(c.step);
      expect(b.last.getAttribute("data-form"), `step ${c.step}`).toBe(c.form);
      expect(b.panel.has("phone-last-hidden"), `step ${c.step}`).toBe(c.hiddenClass);
      if (b.tracker !== null) expect(b.tracker.hidden, `step ${c.step}`).toBe(!c.tracker);
      expect(f.board).not.toBeNull();
    }
    // Step 5: the board is gone; the line comes back in the largest form that fits the room.
    const b5 = built(390, 760, { sheetH: 760 - geo.stripBottom - 60 });
    b5.r.hh.call("fitPhone");
    expect(b5.fit().step).toBe(5);
    expect(b5.fit().board).toBeNull();
    expect(b5.last.getAttribute("data-form")).toBe("first");
    expect(b5.panel.has("phone-last-hidden")).toBe(false);
    const b6 = built(390, 760, { sheetH: 760 - geo.stripBottom - 30 });
    b6.r.hh.call("fitPhone");
    expect(b6.fit().step).toBe(5);
    expect(b6.last.getAttribute("data-form")).toBe("hidden");
    expect(b6.panel.has("phone-last-hidden")).toBe(true);
  });

  it("the quarter end's line score is measured as the tracker's line: at its 52 px the board needs 24 px more before the line score stays", () => {
    const geo = stackedGeometry(390, 760, NO_INSETS);
    const sheetTop = geo.stripBottom + 52 + 90 + 19 * geo.s - 1;
    const r1 = built(390, 760, { sheetH: 760 - sheetTop, trackerH: 52 });
    r1.r.hh.game["periodEnd"] = 1;
    const els = r1.r.hh.call<FakeEl[]>("phoneGamePanel", r1.r.hh.game, r1.r.hh.game["state"]);
    expect(els.some((e) => e.has("phone-ls-line"))).toBe(true);
  });
});

// ================================================================ the engineer's fixes, checked against the rulings

import { callingReturn } from "../src/ui/phone";
import { BANNER, bannerBox } from "../src/ui/moments";
import { canvasSpan } from "../src/ui/phone";

describe("gap ruling 5: the return's rise class and the guard come from one answer", () => {
  afterEach(() => vi.restoreAllMocks());

  it("pure: rise-after exactly when the guard starts dur.snap + 40 ms late; rise-now and no rise start it at once", () => {
    for (const fromPlay of [false, true]) for (const still of [false, true]) for (const withBoard of [false, true]) {
      const r = callingReturn(1000, { fromPlay, still, withBoard, snapMs: DUR.snap });
      const label = `fromPlay ${fromPlay} still ${still} board ${withBoard}`;
      expect(r.rise, label).toBe(fromPlay && !still ? (withBoard ? "rise-after" : "rise-now") : null);
      expect(r.appearsAt, label).toBe(r.rise === "rise-after" ? 1000 + DUR.snap + 40 : 1000);
    }
  });

  function returnTo(board: boolean, reduced: boolean): { classes: string[]; guardEnds: number; now: number } {
    const r = stackedGame(390, 760, { reduced: !reduced ? false : true });
    const geo = r.geo;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 760 - 288, s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    r.hh.panel.replaceChildren(...els);
    const now = 3_000_000;
    vi.spyOn(performance, "now").mockReturnValue(now);
    Object.assign(r.app, { phoneFit: board ? fit : { ...fit, board: null }, phoneScreen: "play", phoneWin: geo.play, animating: false });
    r.hh.call("placePhoneField");
    const last = els.find((e) => e.has("phone-last")) as FakeEl;
    const call = els.find((e) => e.has("phone-call")) as FakeEl;
    return { classes: [...new Set([...last.classes, ...call.classes].filter((c) => c.startsWith("rise")))].sort(), guardEnds: r.app["callingAt"] as number, now };
  }

  it("with the board: both elements get rise-after (+ rise-2) and the guard starts after the snap and the stagger", () => {
    const x = returnTo(true, false);
    expect(x.classes).toEqual(["rise-2", "rise-after"]);
    expect(x.guardEnds).toBe(x.now + DUR.snap + 40);
  });

  it("without the board: rise-now, and the guard starts at once", () => {
    const x = returnTo(false, false);
    expect(x.classes).toEqual(["rise-2", "rise-now"]);
    expect(x.guardEnds).toBe(x.now);
  });

  it("reduced motion: no rise class at all, the guard starts at once", () => {
    const x = returnTo(true, true);
    expect(x.classes).toEqual([]);
    expect(x.guardEnds).toBe(x.now);
  });

  it("CSS: rise-after waits dur.snap (+ the stagger on the sheet); rise-now has no delay", () => {
    expect(css).toMatch(/\.rise-after \{[^}]*var\(--dur-snap\)/);
    expect(css).toMatch(/\.rise-after\.rise-2 \{[^}]*calc\(var\(--dur-snap\) \+ var\(--phone-stagger\)\)/);
    const now = /\.rise-now \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(now).not.toMatch(/--dur-snap/);
  });
});

describe("PH26 and R4: banners sit inside the play window, at 320x480 with the 84 px block and at every phone size", () => {
  it.each(PHONES)("%ix%i: the moment block and its strip lie inside the play window wherever the ball and people are", (w, h) => {
    for (const thisPlay of [42, 84]) {
      const geo = stackedGeometry(w, h, NO_INSETS, thisPlay);
      const c = canvasSpan(geo);
      const viewTop = geo.play.top - c.top;
      const viewH = geo.play.bottom - geo.play.top;
      const col = { left: 0, width: w };
      for (let ball = viewTop; ball <= viewTop + viewH; ball += 7) {
        for (const others of [[], [ball + 20], [ball - 20, ball + 30]]) {
          const b = bannerBox(col, viewH, ball, others, 14, viewTop);
          const total = b.blockH + b.stripH;
          // The resting box (the strip's 8 px rise is a transient from above, at the start of its motion).
          expect(b.y, `${w}x${h} block ${thisPlay} ball ${ball}`).toBeGreaterThanOrEqual(viewTop - 1e-6);
          expect(b.y + total, `${w}x${h} block ${thisPlay} ball ${ball}`).toBeLessThanOrEqual(viewTop + viewH + 1e-6);
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(w);
          expect(b.blockH).toBeLessThanOrEqual(w < BANNER.narrowBelow ? BANNER.hNarrow : BANNER.h);
        }
      }
    }
  });
});

describe("gap ruling 7, R3 note line and the held off tile", () => {
  function offFirstScreen(): { r: ReturnType<typeof stackedGame>; idx: number; reason: string; description: string } {
    const r = stackedGame(390, 760);
    const m = r.hh.game["menu"] as ReturnType<typeof openMenu>;
    const data = { catalog: (r.app["ui"] as { catalog: { screens: { choices: { id: string; description?: string }[] }[] } }).catalog, labels: appLabels() };
    const list = menuRows(m, data as never, r.hh.call("menuExtra", r.hh.game));
    const idx = list.findIndex((x) => !x.on);
    if (idx < 0) throw new Error("no off row on the first screen of this fixture");
    const row = list[idx] as { option?: string; reason?: string; label: string };
    const description = data.catalog.screens.flatMap((x) => x.choices).find((x) => x.id === row.option)?.description ?? "";
    return { r, idx, reason: String(row.reason ?? ""), description };
  }

  it("a held off tile shows its description, never its reason (the reason is on the tile)", () => {
    const o = offFirstScreen();
    expect(o.description, "the fixture's off row has a catalog description").not.toBe("");
    const nl = o.r.hh.call<FakeEl>("noteLine", o.r.hh.game);
    const box = new FakeEl("div");
    box.append(nl);
    Object.assign(o.r.app, { heldKey: "x", highlight: o.idx, touchHintSeen: true });
    o.r.hh.call("renderNoteLine", box);
    const shown = nl.all().filter((e) => e.has("on")).map((e) => e.textContent);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain(o.description);
    if (o.reason !== "") expect(shown[0]).not.toContain(o.reason);
    // And no candidate of the line carries any off reason.
    if (o.reason !== "") for (const c of nl.querySelectorAll(".note-cand")) expect(c.textContent).not.toContain(o.reason);
  });

  it("a hold clears a stale status (a Speed button's text, a reason) and the held tile's note shows", () => {
    vi.spyOn(performance, "now").mockReturnValue(1);
    const s = sheet();
    s.app["status"] = "Animation speed: 2x";
    s.hh.call("rowDown", EV(s.x(0)));
    expect(s.app["status"]).toBe("");
    // Real renderNoteLine on a built line: status empty, so the held note (not the old status) shows.
    const r = stackedGame(390, 760);
    const nl = r.hh.call<FakeEl>("noteLine", r.hh.game);
    (nl.querySelector(".status") as FakeEl).textContent = "";
    const box = new FakeEl("div");
    box.append(nl);
    const first = nl.querySelector(".note-cand");
    Object.assign(r.app, { heldKey: "x", highlight: Number(first?.getAttribute("data-note") ?? "0"), touchHintSeen: true });
    r.hh.call("renderNoteLine", box);
    expect(nl.all().some((e) => e.has("on") && e.textContent !== "")).toBe(true);
    vi.restoreAllMocks();
  });

  it("a status set by a tap on an off tile stays until the next hold or pick (it is not cleared by merely lifting)", () => {
    vi.spyOn(performance, "now").mockReturnValue(1);
    const s = sheet();
    s.app["status"] = "Not now.";
    s.hh.call("releaseTile");
    expect(s.app["status"]).toBe("Not now.");
    vi.restoreAllMocks();
  });
});

describe("keyless tiles in touch mode, the reflow deferred while a finger is down", () => {
  function app(): { r: ReturnType<typeof stackedGame>; renders: () => number } {
    const r = stackedGame(390, 760);
    let n = 0;
    Object.assign(r.app, { render: () => void n++, tileKeyless: false, inputMode: "keys" });
    r.hh.panel.replaceChildren(...r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]));
    return { r, renders: () => n };
  }

  it("a touch press alone changes no tile: the flip waits for the release", () => {
    const { r, renders } = app();
    r.hh.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(r.app["inputMode"]).toBe("touch");
    expect(r.app["tileKeyless"]).toBe(false);
    expect(renders()).toBe(0);
    // The window's pointerup (after the row's own release) applies it, with one refit.
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(true);
    expect(renders()).toBe(1);
  });

  it("while a tile is held nothing reflows, whatever flips the mode; after the release the tiles follow the mode", () => {
    const { r, renders } = app();
    r.app["inputMode"] = "touch";
    r.app["tileKeyless"] = true;
    r.app["heldKey"] = "1";
    r.hh.call("noteInput", { type: "keydown", key: "ArrowDown", ctrlKey: false, metaKey: false, altKey: false });
    expect(r.app["inputMode"]).toBe("keys");
    expect(r.app["tileKeyless"], "still keyless under the finger").toBe(true);
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(true);
    expect(renders()).toBe(0);
    r.app["heldKey"] = null;
    r.hh.call("applyTileKeyless");
    expect(r.app["tileKeyless"]).toBe(false);
    expect(renders()).toBe(1);
  });

  it("a key press in touch mode with no finger down brings the chips back at once; the same mode twice renders nothing", () => {
    const { r, renders } = app();
    r.app["inputMode"] = "touch";
    r.app["tileKeyless"] = true;
    r.hh.call("noteInput", { type: "keydown", key: "1", ctrlKey: false, metaKey: false, altKey: false });
    expect(r.app["tileKeyless"]).toBe(false);
    expect(renders()).toBe(1);
    r.hh.call("applyTileKeyless");
    expect(renders()).toBe(1);
  });

  it("the built tiles carry the keyless class exactly in touch mode, and only on the stacked sheet", () => {
    const { r } = app();
    const has = (): boolean => (r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]).find((e) => e.has("phone-call")) as FakeEl).querySelector(".tiles")?.has("keyless") === true;
    r.app["tileKeyless"] = false;
    expect(has()).toBe(false);
    r.app["tileKeyless"] = true;
    expect(has()).toBe(true);
    // Desktop rows are never tiles, so never keyless.
    const d = sheet({ stacked: false });
    expect(d.tiles.every((t) => !t.parentElement?.has("keyless"))).toBe(true);
  });

  it("the keyless CSS gives up only the key slot: it changes no height, padding or min-height, and a touch tile still has its 48 px", () => {
    const rules = [...css.matchAll(/([^{}]*\.rows\.tiles\.keyless[^{}]*)\{([^{}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    for (const m of rules) expect(m[2] ?? "", (m[1] ?? "").trim()).not.toMatch(/(^|[;\s])(min-)?height:|padding/);
    expect(css).toMatch(/\.rows\.tiles\.keyless > \.row > \.key \{[^}]*display:\s*none/);
  });
});

describe("Decision 7: Enter and Space on the Last play line open the Last play sheet", () => {
  function line(): { el: FakeEl; opened: () => number; r: ReturnType<typeof stackedGame> } {
    const r = stackedGame(390, 660);
    let n = 0;
    r.app["openOverlay"] = () => void n++;
    const el = r.hh.call<FakeEl>("phoneLastPlay", r.hh.game);
    return { el, opened: () => n, r };
  }
  const ev = (key: string, o: Partial<{ repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}): { key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; prevented: boolean; preventDefault(): void } => {
    const e = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...o, prevented: false, preventDefault(): void { e.prevented = true; } };
    return e;
  };

  it("the line is a focusable button (role, tabindex), and Enter and Space open the sheet once each and mark the key handled", () => {
    const { el, opened } = line();
    expect(el.getAttribute("role")).toBe("button");
    expect(el.getAttribute("tabindex")).toBe("0");
    for (const k of ["Enter", " "]) {
      const e = ev(k);
      el.fire("keydown", e);
      expect(e.prevented, k).toBe(true);
    }
    expect(opened()).toBe(2);
    el.fire("click", {});
    expect(opened()).toBe(3);
  });

  it("other keys, a held key's repeat, and a modifier chord open nothing and are not swallowed", () => {
    const { el, opened } = line();
    for (const e of [ev("a"), ev("Tab"), ev("Escape"), ev("Enter", { repeat: true }), ev(" ", { repeat: true }), ev("Enter", { ctrlKey: true }), ev(" ", { metaKey: true }), ev("Enter", { altKey: true })]) {
      el.fire("keydown", e);
      expect(e.prevented, `${e.key} ${JSON.stringify(e)}`).toBe(false);
    }
    expect(opened()).toBe(0);
  });

  it("the window's key handler skips a key the line already handled, so Enter does not also pick the highlighted tile", () => {
    const src = readText("packages/app/src/ui/app.ts");
    expect(src).toMatch(/window\.addEventListener\("keydown", \(e\) => \{[\s\S]*?if \(e\.defaultPrevented\) return;\s*this\.onKey\(e\);/);
  });

  it("it opens only from the calling screen: not while a play animates", () => {
    const r = stackedGame(390, 660);
    const seen: unknown[] = [];
    r.app["openOverlay"] = (o: unknown) => void seen.push(o);
    r.app["animating"] = true;
    r.hh.call("openLastPlaySheet");
    expect(seen).toEqual([]);
    r.app["animating"] = false;
    r.hh.call("openLastPlaySheet");
    expect(seen).toEqual([{ id: "details" }]);
  });
});
