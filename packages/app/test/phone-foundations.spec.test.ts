// Independent coverage for the phone layout spec's chunk 1, Foundations (docs/specs/m2-phone-layout.md):
// PH1, PH2, PH14, PH15, PH17, PH18, PH19 (safe-area variables, probe, too-small padding) and PH21.
// Derived from the spec's Decisions 1, 6, 11 and 12, "Touch for every key" and "Desktop: what changes
// and what doesn't", not from the implementation. phone-foundations.test.ts is the engineer's; this
// file pins what that one leaves open: every floor edge with insets, input-mode sequences, Back across
// quit and a new game, and the hidden-tab freeze as a timing identity at many moments.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Animator } from "../src/ui/animator";
import { appEntry, entryNumber, SystemBack, type BackLevel, type HistoryLike } from "../src/ui/back";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { nextInputMode, type InputMode, type InputSignal } from "../src/ui/input";
import { boardLayout, callingCardBox, layoutFor, layoutMode, playStage, type Insets } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { NO_MOMENT, playMoment, type Moment } from "../src/ui/moments";
import { timeline, type Timeline } from "../src/ui/timeline";
import { readInsets } from "../src/ui/viewport";
import { uiDataOf } from "../src/engine/session";
import type { DecisionRequest } from "../src/engine/types";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { TOUCHDOWN } from "./fixtures";
import { simGames } from "./sim-games";
import { prepared } from "./support";

const appDir = join(import.meta.dirname, "..");
const root = join(appDir, "../..");
const html = readFileSync(join(appDir, "index.html"), "utf8");
const cssRaw = readFileSync(join(appDir, "src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const ins = (o: Partial<Insets>): Insets => ({ ...NONE, ...o });

// ================================================================ PH1: every edge, with insets

/**
 * The spec's rule written out from Decisions 1 and 4, on the usable window (insets already off):
 * desktop iff 800x536 or more; stacked iff height at least width and 320x480 or more; short iff the
 * short scale min(h/50, (w - side - 16)/55.3), raised to 5.75 when the field is 40 yards at 5.75
 * (230 px), is at least 5.75; else too small. Side column: clamp(320, 42% of the width, 420).
 */
function specMode(w: number, h: number): string {
  if (w >= 800 && h >= 536) return "desktop";
  if (h >= w) return w >= 320 && h >= 480 ? "stacked" : "tooSmall";
  const side = Math.min(420, Math.max(320, 0.42 * w));
  const widthTerm = (w - side - 16) / 55.3;
  return h >= 230 && widthTerm >= 5.75 ? "short" : "tooSmall";
}

describe("PH1: each floor at its exact edge, with and without insets", () => {
  // [usable width, usable height, mode]: the one-pixel neighbors of every floor.
  const EDGES: readonly (readonly [number, number, string])[] = [
    [800, 536, "desktop"],
    [800, 535, "short"],
    [799, 536, "short"],
    [799, 535, "short"],
    [320, 480, "stacked"],
    [320, 479, "tooSmall"],
    [319, 480, "tooSmall"],
    [319, 2000, "tooSmall"],
    [320, 2000, "stacked"],
    [480, 480, "stacked"],
    [481, 480, "tooSmall"],
    [799, 800, "stacked"],
    [700, 700, "stacked"],
    [654, 230, "short"],
    [653, 230, "tooSmall"],
    [654, 229, "tooSmall"],
    [654, 231, "short"],
    [1000, 230, "short"],
    [1000, 229, "tooSmall"],
    [799, 535, "short"],
    [2000, 229, "tooSmall"],
    [2000, 230, "short"],
  ];

  it.each(EDGES)("usable %ix%i is %s", (w, h, mode) => {
    expect(layoutMode(w, h)).toBe(mode);
    expect(specMode(w, h), "the test's own reading of the spec agrees").toBe(mode);
  });

  // Every edge, reached again through each inset alone and through insets on both opposite sides:
  // the window is bigger by the inset, and the mode must still be the usable size's.
  it.each(EDGES)("usable %ix%i is %s however the insets make it up", (w, h, mode) => {
    const cases: readonly [string, Insets][] = [
      ["top", ins({ top: 47 })],
      ["bottom", ins({ bottom: 34 })],
      ["left", ins({ left: 44 })],
      ["right", ins({ right: 44 })],
      ["left and right", ins({ left: 47, right: 47 })],
      ["top and bottom", ins({ top: 20, bottom: 34 })],
      ["all four", { top: 3, right: 5, bottom: 7, left: 11 }],
    ];
    for (const [name, i] of cases) expect(layoutMode(w + i.left + i.right, h + i.top + i.bottom, i), name).toBe(mode);
  });

  it("an inset of one pixel on the wrong side of a floor flips the mode, on every edge", () => {
    // Window at the floor, one inset pixel takes it under.
    expect(layoutMode(800, 536, ins({ left: 1 }))).toBe("short");
    expect(layoutMode(800, 536, ins({ right: 1 }))).toBe("short");
    expect(layoutMode(800, 536, ins({ top: 1 }))).toBe("short");
    expect(layoutMode(800, 536, ins({ bottom: 1 }))).toBe("short");
    expect(layoutMode(320, 480, ins({ left: 1 }))).toBe("tooSmall");
    expect(layoutMode(320, 480, ins({ right: 1 }))).toBe("tooSmall");
    expect(layoutMode(320, 480, ins({ top: 1 }))).toBe("tooSmall");
    expect(layoutMode(320, 480, ins({ bottom: 1 }))).toBe("tooSmall");
    expect(layoutMode(654, 230, ins({ left: 1 }))).toBe("tooSmall");
    expect(layoutMode(654, 230, ins({ right: 1 }))).toBe("tooSmall");
    expect(layoutMode(654, 230, ins({ top: 1 }))).toBe("tooSmall");
    expect(layoutMode(654, 230, ins({ bottom: 1 }))).toBe("tooSmall");
    // The same pixels of inset, with the window one pixel bigger, hold the mode.
    expect(layoutMode(801, 536, ins({ left: 1 }))).toBe("desktop");
    expect(layoutMode(321, 480, ins({ right: 1 }))).toBe("stacked");
    expect(layoutMode(654, 231, ins({ top: 1 }))).toBe("short");
  });

  it("insets decide height against width too: usable height equal to usable width is stacked, one more width is not", () => {
    // 500x520 window, 20 off the top and bottom (480 usable) and nothing off the sides: 500x480, short? no, too small.
    expect(layoutMode(500, 520, ins({ top: 10, bottom: 30 }))).toBe("tooSmall");
    // 480 wide usable (500 less 10 and 10), 480 tall: stacked.
    expect(layoutMode(500, 480, ins({ left: 10, right: 10 }))).toBe("stacked");
    expect(layoutMode(500, 480, ins({ left: 9, right: 10 }))).toBe("tooSmall");
  });

  it("a sweep on a one-pixel grid around every floor, under four inset sets, matches the spec's rule", () => {
    const sets: readonly Insets[] = [NONE, ins({ top: 47, bottom: 34 }), ins({ left: 47, right: 47, bottom: 21 }), { top: 3, right: 5, bottom: 7, left: 11 }];
    const xs = [316, 317, 318, 319, 320, 321, 322, 478, 479, 480, 481, 482, 650, 651, 652, 653, 654, 655, 656, 797, 798, 799, 800, 801, 802, 1000];
    const ys = [226, 227, 228, 229, 230, 231, 232, 476, 477, 478, 479, 480, 481, 482, 533, 534, 535, 536, 537, 538, 799, 800, 801, 1000];
    let desktop = 0;
    for (const i of sets)
      for (const x of xs)
        for (const y of ys) {
          const want = specMode(x, y);
          if (want === "desktop") desktop++;
          expect(layoutMode(x + i.left + i.right, y + i.top + i.bottom, i), `${x}x${y} usable, insets ${JSON.stringify(i)}`).toBe(want);
        }
    expect(desktop).toBeGreaterThan(20);
  });

  it("the layout mode is a function of the size alone: the same window gives the same answer every time", () => {
    for (const [w, h] of [[390, 660], [750, 360], [800, 536], [310, 300]] as const) {
      const first = layoutMode(w, h);
      for (let i = 0; i < 3; i++) expect(layoutMode(w, h)).toBe(first);
    }
  });
});

// ================================================================ PH2: desktop unchanged, more windows

// Taken from layoutFor, playStage, boardLayout and callingCardBox as they stand in this branch's
// base (the diff leaves those four functions untouched), at sizes the engineer's golden file lacks.
const EXTRA_GOLDEN: Record<string, { l: unknown; st: unknown[]; b: unknown[]; c: unknown }> = {"801x537":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":801,"height":473},"column":{"left":139,"top":0,"width":523,"height":473},"side":null,"s":9.46,"visibleYards":49.99999999999999,"markPx":14},"st":[{"column":{"left":139,"top":0,"width":523,"height":473},"rail":null},{"column":{"left":139,"top":0,"width":523,"height":473},"rail":null}],"b":[null,null],"c":{"left":401,"top":200,"width":360,"maxHeight":257}},"900x536":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":900,"height":472},"column":{"left":0,"top":0,"width":522,"height":472},"side":{"left":522,"top":64,"width":378,"height":472},"s":9.44,"visibleYards":50,"markPx":14},"st":[{"column":{"left":189,"top":0,"width":522,"height":472},"rail":null},{"column":{"left":189,"top":0,"width":522,"height":472},"rail":null}],"b":[null,null],"c":{"left":450,"top":200,"width":360,"maxHeight":256}},"800x1000":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":800,"height":936},"column":{"left":0,"top":0,"width":800,"height":936},"side":null,"s":14.466546112115733,"visibleYards":64.701,"markPx":20.253164556962023},"st":[{"column":{"left":0,"top":0,"width":800,"height":936},"rail":null},{"column":{"left":0,"top":0,"width":800,"height":936},"rail":null}],"b":[null,null],"c":{"left":400,"top":200,"width":360,"maxHeight":720}},"1024x768":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":1024,"height":704},"column":{"left":123,"top":0,"width":778,"height":704},"side":null,"s":14.08,"visibleYards":50,"markPx":19.712},"st":[{"column":{"left":123,"top":0,"width":778,"height":704},"rail":null},{"column":{"left":123,"top":0,"width":778,"height":704},"rail":null}],"b":[{"boardW":529,"sB":9.446428571428571,"boardH":495,"callW":423,"content":976,"top":184},{"boardW":529,"sB":9.446428571428571,"boardH":461,"callW":423,"content":976,"top":200}],"c":{"left":512,"top":200,"width":360,"maxHeight":488}},"1366x768":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":1366,"height":704},"column":{"left":0,"top":0,"width":778,"height":704},"side":{"left":778,"top":64,"width":588,"height":704},"s":14.08,"visibleYards":50,"markPx":19.712},"st":[{"column":{"left":112,"top":0,"width":778,"height":704},"rail":{"left":914,"top":80,"width":340,"height":672}},{"column":{"left":72,"top":0,"width":778,"height":704},"rail":{"left":874,"top":80,"width":420,"height":672}}],"b":[{"boardW":560,"sB":10,"boardH":495,"callW":576,"content":1160,"top":184},{"boardW":560,"sB":10,"boardH":461,"callW":576,"content":1160,"top":200}],"c":{"left":683,"top":200,"width":360,"maxHeight":488}},"1536x864":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":1536,"height":800},"column":{"left":0,"top":0,"width":884,"height":800},"side":{"left":884,"top":64,"width":652,"height":800},"s":16,"visibleYards":50,"markPx":22.4},"st":[{"column":{"left":144,"top":0,"width":884,"height":800},"rail":{"left":1052,"top":80,"width":340,"height":768}},{"column":{"left":104,"top":0,"width":884,"height":800},"rail":{"left":1012,"top":80,"width":420,"height":768}}],"b":[{"boardW":560,"sB":10,"boardH":591,"callW":576,"content":1160,"top":184},{"boardW":560,"sB":10,"boardH":557,"callW":576,"content":1160,"top":200}],"c":{"left":768,"top":200,"width":360,"maxHeight":584}},"2560x1440":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":2560,"height":1376},"column":{"left":0,"top":0,"width":1521,"height":1376},"side":{"left":1521,"top":64,"width":1039,"height":1376},"s":27.52,"visibleYards":50,"markPx":38.528},"st":[{"column":{"left":337,"top":0,"width":1521,"height":1376},"rail":{"left":1882,"top":80,"width":340,"height":1344}},{"column":{"left":297,"top":0,"width":1521,"height":1376},"rail":{"left":1842,"top":80,"width":420,"height":1344}}],"b":[{"boardW":560,"sB":10,"boardH":1167,"callW":576,"content":1160,"top":184},{"boardW":560,"sB":10,"boardH":1133,"callW":576,"content":1160,"top":200}],"c":{"left":1280,"top":200,"width":360,"maxHeight":1160}},"1000x540":{"l":{"tooSmall":false,"field":{"left":0,"top":64,"width":1000,"height":476},"column":{"left":0,"top":0,"width":526,"height":476},"side":{"left":526,"top":64,"width":474,"height":476},"s":9.52,"visibleYards":50,"markPx":14},"st":[{"column":{"left":55,"top":0,"width":526,"height":476},"rail":{"left":605,"top":80,"width":340,"height":444}},{"column":{"left":237,"top":0,"width":526,"height":476},"rail":null}],"b":[null,null],"c":{"left":500,"top":200,"width":360,"maxHeight":260}}};

describe("PH2: desktop windows the golden file doesn't cover", () => {
  const sizes = Object.keys(EXTRA_GOLDEN);

  it.each(sizes)("%s: desktop mode, and layoutFor, playStage, boardLayout and callingCardBox are today's values", (key) => {
    const [w, h] = key.split("x").map(Number) as [number, number];
    const want = EXTRA_GOLDEN[key];
    if (want === undefined) throw new Error("no golden");
    expect(layoutMode(w, h)).toBe("desktop");
    const l = layoutFor(w, h, TEMPLATES.field);
    expect(l).toEqual(want.l);
    expect([1, 1.5].map((ts) => playStage(l, ts))).toEqual(want.st);
    expect([1, 1.25].map((ts) => boardLayout({ width: w, height: h }, ts, 0))).toEqual(want.b);
    expect(callingCardBox({ left: Math.round(w / 2), top: 200, width: 420 }, h - 80, h)).toEqual(want.c);
  });

  it("layoutFor never reports too small for a desktop window, and does for the same windows one pixel under, as today", () => {
    for (const [w, h] of [[800, 536], [801, 537], [1024, 768], [2560, 1440]] as const) expect(layoutFor(w, h, TEMPLATES.field).tooSmall, `${w}x${h}`).toBe(false);
    expect(layoutFor(799, 536, TEMPLATES.field).tooSmall).toBe(true);
    expect(layoutFor(800, 535, TEMPLATES.field).tooSmall).toBe(true);
  });

  it("the desktop scale is never under 9.44, the desktop floor, and never over what the width and height allow", () => {
    for (const [w, h] of [[800, 536], [900, 600], [1280, 720], [1920, 1080], [2560, 1440]] as const) {
      const l = layoutFor(w, h, TEMPLATES.field);
      expect(l.s, `${w}x${h}`).toBeGreaterThanOrEqual(9.44);
      expect(l.visibleYards, `${w}x${h}`).toBeGreaterThanOrEqual(50);
    }
  });
});

// ---------------------------------------------------------------- App.onResize, run for real

describe("PH1 and PH2 through the App's own resize", () => {
  const GLOBALS = ["getComputedStyle"] as const;
  afterEach(() => {
    for (const k of GLOBALS) delete (globalThis as Record<string, unknown>)[k];
  });

  function resized(w: number, h: number, insets: Insets | null): { small: FakeEl; app: ReturnType<typeof appHarness>["app"]; words: () => string } {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const small = (hh.app as unknown as { root: { small: FakeEl } }).root.small;
    const p = new FakeEl("p");
    p.textContent = "Make the window larger to play.";
    small.append(p);
    (window as unknown as Record<string, unknown>)["innerWidth"] = w;
    (window as unknown as Record<string, unknown>)["innerHeight"] = h;
    const probe = new FakeEl("div");
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingTop: `${insets?.top ?? 0}px`, paddingRight: `${insets?.right ?? 0}px`, paddingBottom: `${insets?.bottom ?? 0}px`, paddingLeft: `${insets?.left ?? 0}px` });
    Object.assign(hh.app, { insetProbe: insets === null ? undefined : probe, animator: { redraw: () => undefined, pause: () => undefined, resume: () => undefined }, render: () => undefined });
    hh.call("onResize");
    return { small, app: hh.app, words: () => p.textContent };
  }

  it.each([[800, 536], [1024, 600], [1280, 720], [1440, 900], [1920, 1080], [1000, 540]] as const)("%ix%i: the field layout is layoutFor's, the too-small screen stays hidden, mode desktop", (w, h) => {
    const r = resized(w, h, NONE);
    expect(r.app["layoutNow"]).toEqual(layoutFor(w, h, TEMPLATES.field));
    expect(r.small.hidden, "the too-small screen is hidden on a desktop window").toBe(true);
    expect(r.app["layoutModeNow"]).toBe("desktop");
  });

  it("the insets the probe reports come off before the mode is chosen: 800x556 under a 21 px home indicator is not desktop", () => {
    const r = resized(800, 556, ins({ bottom: 21 }));
    expect(r.app["layoutModeNow"]).toBe("short");
    const plain = resized(800, 556, NONE);
    expect(plain.app["layoutModeNow"]).toBe("desktop");
  });

  it("with no probe the insets are 0 and the window decides", () => {
    expect(resized(800, 536, null).app["layoutModeNow"]).toBe("desktop");
    expect(resized(799, 536, null).app["layoutModeNow"]).toBe("short");
  });

  // Decision 15 (2026-12-08, PH40) amended this pin: turned, 300x300 still wouldn't play, so the copy
  // doesn't ask for a turn.
  it("under the floors the screen shows the new copy", () => {
    const r = resized(300, 300, NONE);
    expect(r.small.hidden, "the too-small screen shows").toBe(false);
    expect(r.app["layoutModeNow"]).toBe("tooSmall");
    expect(r.words()).toBe("This window is too small for the field. Make it larger.");
    // Chunk 2 changed this pin: a stacked window has its game screens now, so the too-small screen stays hidden.
    const s = resized(390, 660, NONE);
    expect(s.app["layoutModeNow"]).toBe("stacked");
    expect(s.small.hidden, "the too-small screen is hidden on a stacked window").toBe(true);
    expect((s.app["layoutNow"] as { tooSmall: boolean }).tooSmall).toBe(false);
  });
});

// ================================================================ PH15 and PH14: input mode sequences

const touchDown: InputSignal = { type: "pointerdown", pointerType: "touch" };
const mouseMove: InputSignal = { type: "pointermove", pointerType: "mouse" };
const touchMove: InputSignal = { type: "pointermove", pointerType: "touch" };
const key = (k: string, mod: Partial<Record<"ctrlKey" | "metaKey" | "altKey", boolean>> = {}): InputSignal => ({ type: "keydown", key: k, ctrlKey: false, metaKey: false, altKey: false, ...mod });
const run = (start: InputMode, ...events: InputSignal[]): InputMode => events.reduce<InputMode>((m, e) => nextInputMode(m, e), start);

describe("PH15 and Decision 6: a tap never flips the phone back to keyboard mode", () => {
  it("the events a real tap makes reach the mode in pointer events only: press, small touch moves, release", () => {
    // pointerdown, pointermove (touch, a jittering finger), pointerup (not an input signal). The
    // compatibility mouseenter, mousemove, mousedown and mouseup that follow are mouse events, not pointer events.
    expect(run("keys", touchDown, touchMove, touchMove)).toBe("touch");
    expect(run("touch", touchDown, touchMove, touchMove, touchDown, touchMove)).toBe("touch");
  });

  it("many taps in a row stay in touch mode", () => {
    let m: InputMode = "keys";
    for (let i = 0; i < 50; i++) {
      m = nextInputMode(m, touchDown);
      m = nextInputMode(m, touchMove);
      expect(m, `tap ${i}`).toBe("touch");
    }
  });

  it("only a mouse pointer's move, or a key without a modifier, brings keys back, and then a touch takes it again", () => {
    expect(run("touch", mouseMove)).toBe("keys");
    expect(run("touch", key("a"))).toBe("keys");
    expect(run("touch", key("Enter"))).toBe("keys");
    expect(run("touch", key("ArrowDown"))).toBe("keys");
    expect(run("touch", key("Escape"))).toBe("keys");
    expect(run("touch", key(" "))).toBe("keys");
    expect(run("touch", key("Tab"))).toBe("keys");
    expect(run("touch", key("1"))).toBe("keys");
    expect(run("touch", key("a"), touchDown)).toBe("touch");
    expect(run("touch", mouseMove, touchDown)).toBe("touch");
    expect(run("touch", mouseMove, touchDown, touchMove)).toBe("touch");
  });

  it("a key with a modifier held is not a key press for the mode (Ctrl+R, Cmd+Tab, Alt+Tab), nor is a lone modifier", () => {
    expect(run("touch", key("r", { ctrlKey: true }))).toBe("touch");
    expect(run("touch", key("r", { metaKey: true }))).toBe("touch");
    expect(run("touch", key("Tab", { altKey: true }))).toBe("touch");
    for (const m of ["Shift", "Control", "Alt", "Meta"]) expect(run("touch", key(m)), m).toBe("touch");
  });

  it("a touch pointermove never switches to keys, in either direction; a mouse pointerdown does not make touch", () => {
    expect(run("keys", touchMove)).toBe("keys");
    expect(run("touch", touchMove)).toBe("touch");
    expect(run("keys", { type: "pointerdown", pointerType: "mouse" })).toBe("keys");
  });

  it("the start is keys, and a keyboard-only session never reaches touch", () => {
    expect(run("keys", key("1"), key("ArrowDown"), mouseMove, key("Enter"))).toBe("keys");
  });

  it("no mouse event type is an input signal: the module takes pointer and key events only", () => {
    const src = readFileSync(join(appDir, "src/ui/app.ts"), "utf8");
    const calls = [...src.matchAll(/this\.noteInput\(\{ type: "([a-z]+)"/g)].map((m) => m[1]);
    expect(calls.sort()).toEqual(["keydown", "pointerdown", "pointermove"]);
    expect(src).not.toMatch(/addEventListener\("mousemove", \(e\) => this\.noteInput/);
    expect(src).not.toMatch(/addEventListener\("mouseenter", \(e\) => this\.noteInput/);
  });

  it("the input mode and the layout mode never touch: the same window is the same mode in either input mode", () => {
    for (const [w, h] of [[390, 660], [750, 360], [1280, 720]] as const) {
      const before = layoutMode(w, h);
      run("keys", touchDown);
      run("touch", key("a"));
      expect(layoutMode(w, h)).toBe(before);
    }
  });
});

describe("PH14 and PH15 in the App: a tap's compatibility mouse events change nothing", () => {
  function pauseRows(mode: InputMode): { h: ReturnType<typeof appHarness>; row(i: number): FakeEl; html: FakeEl } {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human, events: [...g.events] });
    const req = g.requests.find((r) => r.kind === "offenseCall") as DecisionRequest;
    h.game["request"] = req;
    h.game["menu"] = openMenu(req);
    const html = new FakeEl("html");
    (document as unknown as Record<string, unknown>)["documentElement"] = html;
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
    return { h, row, html };
  }

  it("a whole tap on row 3 (pointer press, then the legacy mouseenter, mousemove) leaves touch mode on and the highlight where it was", () => {
    const p = pauseRows("keys");
    // The page listens in the capture phase: the press reaches noteInput before the row's handlers.
    p.h.call("noteInput", touchDown);
    expect(p.html.classList.contains("input-touch")).toBe(true);
    p.row(3).fire("mouseenter");
    p.row(3).fire("pointermove", { movementX: 0, movementY: 0, clientX: 5, clientY: 5 }); // legacy: no pointerType
    expect(p.h.app["inputMode"]).toBe("touch");
    expect(p.html.classList.contains("input-touch")).toBe(true);
    expect(p.h.app["highlight"]).toBe(0);
  });

  it("a pen's pointer move takes no highlight either", () => {
    const p = pauseRows("keys");
    p.row(3).fire("pointermove", { pointerType: "pen", movementX: 5, movementY: 5, clientX: 9, clientY: 9 });
    expect(p.h.app["highlight"]).toBe(0);
  });

  it("a key press after a touch brings the hints back and changes no layout", () => {
    const p = pauseRows("keys");
    const layout = p.h.app["layoutNow"];
    const modeNow = p.h.app["layoutModeNow"];
    p.h.call("noteInput", touchDown);
    expect(p.html.classList.contains("input-touch")).toBe(true);
    p.h.call("noteInput", key("Shift"));
    expect(p.html.classList.contains("input-touch")).toBe(true);
    p.h.call("noteInput", key("ArrowDown"));
    expect(p.html.classList.contains("input-touch")).toBe(false);
    expect(p.h.app["layoutNow"]).toBe(layout);
    expect(p.h.app["layoutModeNow"]).toBe(modeNow);
  });

  it("a mouse that moves after touch brings keyboard-and-mouse mode and hover back", () => {
    const p = pauseRows("touch");
    p.h.call("noteInput", mouseMove);
    expect(p.h.app["inputMode"]).toBe("keys");
    p.row(2).fire("mouseenter");
    expect(p.h.app["highlight"]).toBe(2);
  });
});

// ---------------------------------------------------------------- CSS the input mode and hover scoping rest on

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
const rules = parseCss(cssRaw);
const declsOf = (sel: string): Record<string, string> => Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes(sel)).map((r) => r.decls));

describe("PH14: hover styles exist only for a hovering pointer", () => {
  it("no rule outside @media (hover: hover) mentions :hover, even inside a selector list or a nested selector", () => {
    for (const r of rules) {
      const hovers = r.selectors.some((s) => s.includes(":hover"));
      if (hovers) expect(r.at, r.selectors.join(" | ")).toEqual(["@media (hover: hover)"]);
    }
    // And the stylesheet's raw text agrees: every ":hover" sits at media depth 1.
    let depth = 0;
    const mediaDepth: number[] = [];
    for (let i = 0; i < cssRaw.length; i++) {
      const c = cssRaw[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (cssRaw.startsWith(":hover", i)) mediaDepth.push(depth);
    }
    expect(mediaDepth.length).toBeGreaterThan(10);
    for (const d of mediaDepth) expect(d).toBeGreaterThanOrEqual(1);
  });

  it("no :hover rule sits under a different media query (a hover rule under prefers-reduced-motion alone would still apply on touch)", () => {
    for (const r of rules.filter((x) => x.selectors.some((s) => s.includes(":hover")))) expect(r.at.every((a) => a.includes("(hover: hover)"))).toBe(true);
  });

  it("every control that shows a key hint keeps the hint out of touch mode: all kbd and .key live under a hidden selector", () => {
    for (const sel of [".input-touch .row .key", ".input-touch .play-card .key", ".input-touch .chip"]) expect(declsOf(sel)["visibility"], sel).toBe("hidden");
    // The resting highlight: the gold bar and fill are off, nothing is hidden by display (the row keeps its box).
    expect(declsOf(".input-touch .row.hl")["background"]).toBe("transparent");
    expect(declsOf(".input-touch .row.hl::before")["transform"]).toBe("scaleY(0)");
  });

  it("touch mode still draws a highlight while a finger holds a row: no rule hides the .active or :active state", () => {
    const touchRules = rules.filter((r) => r.selectors.some((s) => s.startsWith(".input-touch")));
    for (const r of touchRules) for (const s of r.selectors) expect(s, "touch mode must not suppress a held row").not.toMatch(/:active|\.held|\.pressed|\.down/);
  });
});

// ================================================================ PH17: system back across a whole session

// The entry rules here are those of docs/specs/m2-close-and-back.md (Browser and phone Back), which replaced
// "no entry in menus, exactly one in a game": one entry for each screen over the main menu, and a spare where
// Esc opens a menu. A game's calling screen holds two (its level and the spare), Pause over it two as well.
const MENU: BackLevel = { level: 0, spare: false };
const CALLING: BackLevel = { level: 1, spare: true };
const PAUSE: BackLevel = { level: 2, spare: false };
/** Esc in a game: Pause, and out of it. */
const escaped = (on: BackLevel): BackLevel => (on === CALLING ? PAUSE : on === PAUSE ? CALLING : on);

/** A browser's history for one tab: pushState adds, go() queues a popstate that flush() delivers. */
class Browser implements HistoryLike {
  entries: unknown[] = ["site"];
  private queued: number[] = [];
  /** Where Back would leave the site: the entry under the app's. */
  left = false;
  private deliver: () => void = () => undefined;
  attach(onPop: () => void): void {
    this.deliver = onPop;
  }
  get state(): unknown {
    return this.entries[this.entries.length - 1];
  }
  pushState(data: unknown): void {
    this.entries.push(data);
  }
  go(delta: number): void {
    this.queued.push(delta);
  }
  /** The popstate for each step the app made. */
  flush(): void {
    for (let d = this.queued.shift(); d !== undefined; d = this.queued.shift()) {
      this.entries.splice(d);
      this.deliver();
    }
  }
  /** The user's Back: a popstate if the app's entry is on top, else the browser leaves. */
  userBack(): void {
    this.flush();
    if (this.entries.length <= 1) {
      this.left = true;
      return;
    }
    this.entries.pop();
    this.deliver();
    this.flush();
  }
  get appEntries(): number {
    return this.entries.length - 1;
  }
}

describe("PH17: system back across a session (entries: docs/specs/m2-close-and-back.md)", () => {
  function session(): { b: Browser; sb: SystemBack; escapes: { n: number; onEsc: (() => void) | null }; setGame(on: boolean): void } {
    const b = new Browser();
    let on = MENU;
    const escapes = { n: 0, onEsc: null as (() => void) | null };
    const sb = new SystemBack(b, () => {
      escapes.n++;
      if (escapes.onEsc !== null) escapes.onEsc();
      else on = escaped(on);
    }, () => on);
    b.attach(() => sb.pop());
    // His tap, then the screen it brings.
    return { b, sb, escapes, setGame: (g) => (sb.input(), (on = g ? CALLING : MENU), sb.sync()) };
  }

  it("before any game, Back leaves the site: the app has no entry and does no Esc", () => {
    const s = session();
    s.sb.sync();
    s.sb.input();
    expect(s.b.appEntries).toBe(0);
    s.b.userBack();
    expect(s.b.left).toBe(true);
    expect(s.escapes.n).toBe(0);
  });

  it("in a game, Back is one Esc and the user is still in the game, with the entry back at his next touch", () => {
    const s = session();
    s.setGame(true);
    expect(s.b.appEntries).toBe(2);
    s.b.userBack();
    expect(s.escapes.n).toBe(1);
    expect(s.b.left).toBe(false);
    expect(s.b.appEntries, "nothing is added in answer to a Back").toBe(1);
    s.sb.input();
    expect(s.b.appEntries).toBe(2);
  });

  it("two Backs in a row are two Escs; a touch, and the next Back is a third", () => {
    const s = session();
    s.setGame(true);
    s.b.userBack();
    s.b.userBack();
    expect(s.escapes.n).toBe(2);
    expect(s.b.left).toBe(false);
    s.sb.input();
    expect(s.b.appEntries).toBe(2);
    s.b.userBack();
    expect(s.escapes.n).toBe(3);
    expect(s.b.left).toBe(false);
  });

  it("an Esc that quits to the menu: the Back after it leaves the site, with no second Esc", () => {
    const s = session();
    s.setGame(true);
    // The first Back's Esc ends the game (e.g. Quit from a pause menu).
    s.escapes.onEsc = () => s.setGame(false);
    s.b.userBack();
    expect(s.escapes.n).toBe(1);
    expect(s.b.appEntries).toBe(0);
    s.b.userBack();
    expect(s.b.left).toBe(true);
    expect(s.escapes.n).toBe(1);
  });

  it("quit by menu (not by Back) takes the entries off; the next Back leaves the site", () => {
    const s = session();
    s.setGame(true);
    s.setGame(false);
    s.b.flush();
    expect(s.b.appEntries).toBe(0);
    s.b.userBack();
    expect(s.b.left).toBe(true);
    expect(s.escapes.n).toBe(0);
  });

  it("quit, then a new game: two entries, and Back is Esc again", () => {
    const s = session();
    s.setGame(true);
    s.setGame(false);
    s.b.flush();
    s.setGame(true);
    expect(s.b.appEntries).toBe(2);
    s.b.userBack();
    expect(s.escapes.n).toBe(1);
    expect(s.b.left).toBe(false);
  });

  it("quit and a new game before the quit's own popstate arrives: still one Esc per Back and never a leave", () => {
    const s = session();
    s.setGame(true);
    s.setGame(false);
    s.setGame(true); // no flush in between
    s.b.flush();
    expect(s.escapes.n, "the app's own step is not an Esc").toBe(0);
    expect(s.b.appEntries, "it settles on the screen showing when the step lands").toBe(2);
    s.b.userBack();
    expect(s.escapes.n).toBe(1);
    expect(s.b.left).toBe(false);
  });

  it("many quit and new game cycles never accumulate entries or phantom Escs", () => {
    const s = session();
    for (let i = 0; i < 6; i++) {
      s.setGame(true);
      expect(s.b.appEntries).toBe(2);
      s.setGame(false);
      s.b.flush();
      expect(s.b.appEntries).toBe(0);
    }
    expect(s.escapes.n).toBe(0);
  });

  it("repeated game mode changes that stay in game mode push nothing more", () => {
    const s = session();
    s.setGame(true);
    s.sb.sync();
    s.sb.input();
    s.sb.sync();
    expect(s.b.appEntries).toBe(2);
  });

  it("a stray popstate with no game and no own step does nothing (a hash change, another script)", () => {
    const s = session();
    s.sb.pop();
    expect(s.escapes.n).toBe(0);
    expect(s.b.appEntries).toBe(0);
  });
});

describe("PH17 in the App: popstate is exactly Esc on the current screen, through every screen the game has", () => {
  const g0 = simGames(1)[0] as ReturnType<typeof simGames>[number];
  const req = g0.requests.find((r) => r.kind === "offenseCall") as DecisionRequest;
  const esc = { key: "Escape", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined } as unknown as KeyboardEvent;

  function game(): ReturnType<typeof appHarness> {
    const h = appHarness({ matchup: g0.matchup, human: g0.human, events: [...g0.events] });
    Object.assign(h.app, { client: { send: () => undefined }, render: () => undefined, screenTrail: { open: () => undefined, close: () => 0 }, animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined } });
    h.game["request"] = req;
    h.game["menu"] = openMenu(req);
    return h;
  }
  const snapshot = (h: ReturnType<typeof appHarness>): string => JSON.stringify({ stack: h.app["stack"], menu: h.game["menu"] });

  it("on a first screen: Back opens pause, Back again closes it, Back again opens it; the same as three Esc keys", () => {
    for (const n of [1, 2, 3, 4]) {
      const a = game();
      const b = game();
      const hist = new Browser();
      const sb = new SystemBack(hist, () => b.call("systemEscape"), () => b.call("backLevel"));
      hist.attach(() => sb.pop());
      for (let i = 0; i < n; i++) {
        // A touch between presses puts back what the last one used (docs/specs/m2-close-and-back.md).
        sb.input();
        a.call("onKey", esc);
        hist.userBack();
      }
      expect(snapshot(b), `${n} presses`).toBe(snapshot(a));
      sb.input();
      expect(hist.appEntries).toBe(2);
    }
  });

  it("two screens deep: Back goes up one menu at a time, then to pause, as Esc does", () => {
    const a = game();
    const b = game();
    a.call("onKey", { ...esc, key: "1" });
    b.call("onKey", { ...esc, key: "1" });
    const hist = new Browser();
    const sb = new SystemBack(hist, () => b.call("systemEscape"), () => b.call("backLevel"));
    hist.attach(() => sb.pop());
    for (let i = 0; i < 3; i++) {
      sb.input();
      a.call("onKey", esc);
      hist.userBack();
      expect(snapshot(b), `after ${i + 1}`).toBe(snapshot(a));
    }
  });

  it("Back never changes the game: no call is sent to the worker, no answer is given", () => {
    const sent: unknown[] = [];
    const h = game();
    (h.app as unknown as Record<string, unknown>)["client"] = { send: (m: unknown) => sent.push(m) };
    const before = JSON.stringify(h.game["events"]);
    for (let i = 0; i < 3; i++) h.call("systemEscape");
    expect(sent).toEqual([]);
    expect(JSON.stringify(h.game["events"])).toBe(before);
  });

  it("applyMode keeps the entry in step with the app's own state: a game's calling screen holds two, game gone takes them off", () => {
    const hist = new Browser();
    let escapes = 0;
    const h = game();
    const sb = new SystemBack(hist, () => escapes++, () => h.call("backLevel"));
    hist.attach(() => sb.pop());
    Object.assign(h.app, { systemBack: sb });
    sb.input();
    h.call("applyMode");
    h.call("applyMode");
    expect(hist.appEntries).toBe(2);
    h.app["game"] = null;
    h.app["stack"] = [{ id: "title" }];
    h.call("applyMode");
    hist.flush();
    expect(hist.appEntries).toBe(0);
    h.call("applyMode");
    hist.userBack();
    expect(hist.left, "no game, so Back leaves").toBe(true);
    expect(escapes).toBe(0);
  });
});

// ================================================================ PH18 and PH19: traps and safe areas

describe("PH18: no traps", () => {
  const meta = /<meta\s+name="viewport"\s+content="([^"]*)"/.exec(html)?.[1] ?? "";
  const tokens = meta.split(",").map((t) => t.trim());

  it("the viewport meta holds viewport-fit=cover, width=device-width and neither zoom limit", () => {
    expect(tokens).toContain("viewport-fit=cover");
    expect(tokens).toContain("width=device-width");
    expect(meta).not.toMatch(/maximum-scale/i);
    expect(meta).not.toMatch(/user-scalable/i);
    expect(meta).not.toMatch(/minimum-scale\s*=\s*1(\.0)?$/i);
  });

  it("there is exactly one viewport meta", () => {
    expect((html.match(/name="viewport"/g) ?? []).length).toBe(1);
  });

  it("overscroll-behavior: none is on html.in-game and html.in-game body, and NOT on bare html or body (the menu and desktop keep the swipe)", () => {
    const sel = (s: string): Record<string, string> => Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes(s)).map((r) => r.decls));
    expect(sel("html.in-game")["overscroll-behavior"] ?? sel("html.in-game")["overscroll-behavior-y"]).toBe("none");
    expect(sel("html.in-game body")["overscroll-behavior"] ?? sel("html.in-game body")["overscroll-behavior-y"]).toBe("none");
    // No rule that applies outside a game turns it off: bare html or body, :root, *, or a media-wrapped copy.
    for (const r of rules)
      for (const [k, v] of Object.entries(r.decls)) {
        if (!k.startsWith("overscroll-behavior") || v === "auto") continue;
        for (const s of r.selectors) expect(s, `overscroll-behavior ${v} on ${s}`).toMatch(/^html\.in-game( body)?$/);
      }
  });

  it("html and body fill the window and hide overflow, so a page can't scroll", () => {
    const body = Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes("body")).map((r) => r.decls));
    expect(body["overflow"]).toBe("hidden");
    expect(body["height"]).toBe("100%");
  });

  it("no rule outside a media query turns overscroll or overflow back on for html or body", () => {
    for (const r of rules.filter((x) => x.selectors.some((s) => s === "html" || s === "body")))
      for (const [k, v] of Object.entries(r.decls)) {
        if (k.startsWith("overscroll-behavior")) expect(v).toBe("none");
        if (k === "overflow" || k === "overflow-y") expect(v).not.toMatch(/auto|scroll/);
      }
  });

  it("double-tap zoom is off on buttons, and the callout and selection are off on buttons and the canvas, not on text", () => {
    const d = declsOf("button");
    expect(d["touch-action"]).toBe("manipulation");
    expect(d["-webkit-touch-callout"]).toBe("none");
    expect(d["user-select"]).toBe("none");
    const sel = rules.find((r) => r.at.length === 0 && r.selectors.includes("button") && r.selectors.includes("canvas"));
    expect(sel, "buttons and canvas share the rule").toBeDefined();
    // Never on body, p or table: text in sheets stays selectable.
    for (const s of ["body", "html", "p", "td", "table", "*"]) expect(declsOf(s)["user-select"], s).toBeUndefined();
    // No rule disables touch-action in a way that blocks pinch zoom of the page.
    for (const r of rules) {
      const ta = r.decls["touch-action"];
      if (ta !== undefined) expect(ta, r.selectors.join(",")).not.toMatch(/^none$/);
    }
  });
});

describe("PH19 (the part chunk 1 adds): safe-area variables, the probe, the too-small padding", () => {
  const rootVars = (): Record<string, string> => Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.some((s) => s === ":root" || s === "html")).map((r) => r.decls));

  it.each(["top", "right", "bottom", "left"])("--safe-%s is env(safe-area-inset-%s) with a 0 fallback, so a desktop gets 0", (side) => {
    expect(rootVars()[`--safe-${side}`]).toMatch(new RegExp(`^env\\(safe-area-inset-${side}, ?0(px)?\\)$`));
  });

  it("the probe's padding is the four insets, in CSS order top, right, bottom, left; it takes no room and no clicks", () => {
    const d = declsOf(".safe-probe");
    expect(d["padding"]).toBe("var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)");
    expect(d["pointer-events"]).toBe("none");
    expect(d["position"]).toBe("fixed");
    expect(d["display"], "display none would hide the padding from some engines").not.toBe("none");
  });

  it("the too-small words keep every inset plus 24 px", () => {
    const d = Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes(".too-small p")).map((r) => r.decls));
    expect(d["padding"]).toBe("calc(var(--safe-top) + 24px) calc(var(--safe-right) + 24px) calc(var(--safe-bottom) + 24px) calc(var(--safe-left) + 24px)");
  });

  it("readInsets: px values read, a missing or odd value is 0, a negative is 0, fractions kept", () => {
    expect(readInsets({ paddingTop: "47px", paddingRight: "0px", paddingBottom: "34px", paddingLeft: "0.5px" })).toEqual({ top: 47, right: 0, bottom: 34, left: 0.5 });
    expect(readInsets({ paddingTop: "", paddingRight: "auto", paddingBottom: "NaNpx", paddingLeft: "-5px" })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("the HTML ships a theme-color meta of color.bg", () => {
    expect(html).toMatch(/<meta name="theme-color" content="#0a0d14"/i);
  });
});

// ================================================================ PH21: a hidden tab, as a timing identity

describe("PH21: hidden for G ms, the play ends G ms later, wherever the tab was hidden", { timeout: 120_000 }, () => {
  const personnel = JSON.parse(readFileSync(join(root, "data/engine/personnel.json"), "utf8")) as { presetPackage: Record<string, string> };
  const layout = layoutFor(1280, 720, TEMPLATES.field);
  const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 };
  const scene: FieldScene = { los: 40, firstDown: null, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10 };
  const tl: Timeline = timeline({ event: TOUCHDOWN, runoffSeconds: 0 }, TEMPLATES, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: layout.s, markPx: layout.markPx, motion: MOTION });
  const rulesData = uiDataOf(prepared(), null, null).rules;
  const td: Moment = playMoment(TOUCHDOWN, { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rulesData.penalties, moments: MOTION.moments });
  const FRAME = 16;
  const TOL = FRAME * 3;
  const GAP = 10_000;

  type Act = "hide" | "show" | "pause" | "resume" | "skip";
  interface Step {
    readonly at: number;
    readonly do: Act;
  }
  interface Out {
    /** ms from the start to the resolve, or null. */
    readonly end: number | null;
    /** The play's t at 5 ms before each step, then at the end of the run. */
    readonly ts: readonly number[];
  }

  /** One fresh animator, one play, a script of steps at ms from the start. `frames`: what a hidden tab does to animation frames. */
  async function scenario(o: { speed: "1x" | "2x" | "skip"; moment: Moment; steps: readonly Step[]; frames?: "stopped" | "throttled"; startHidden?: boolean; replay?: boolean }): Promise<Out> {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    let hidden = o.startHidden === true;
    let held: ((t: number) => void)[] = [];
    const g = globalThis as Record<string, unknown>;
    g["window"] = { devicePixelRatio: 1 };
    g["requestAnimationFrame"] = (cb: (t: number) => void) =>
      setTimeout(() => {
        if (hidden && o.frames !== "throttled") held.push(cb);
        else cb(performance.now());
      }, FRAME);
    g["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : () => undefined),
      set: (t, k: string, v: unknown) => ((t[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    const a = new Animator({ width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement, () => layout, () => TEMPLATES, () => opts);
    try {
      if (o.startHidden === true) a.setHidden(true);
      let end: number | null = null;
      if (o.replay === true) {
        void a.play(tl, scene, { speed: "skip", reducedMotion: false, onClock: () => undefined, moment: { moment: NO_MOMENT, ink: null } }).then(() => void 0);
        await vi.advanceTimersByTimeAsync(5000);
      }
      const s0 = performance.now();
      const p = o.replay === true ? a.replayMoment({ moment: o.moment, ink: null }, { speed: o.speed, reducedMotion: false }) : a.play(tl, scene, { speed: o.speed, reducedMotion: false, onClock: () => undefined, moment: { moment: o.moment, ink: null } });
      void p.then(() => (end = performance.now() - s0));
      const ts: number[] = [];
      let now = 0;
      for (const st of o.steps) {
        const lead = Math.max(0, st.at - 5 - now);
        await vi.advanceTimersByTimeAsync(lead);
        now += lead;
        ts.push(a.shown()?.t ?? -1);
        const rest = st.at - now;
        await vi.advanceTimersByTimeAsync(rest);
        now += rest;
        if (st.do === "hide") {
          hidden = true;
          a.setHidden(true);
        } else if (st.do === "show") {
          hidden = false;
          a.setHidden(false);
          for (const cb of held.splice(0)) setTimeout(() => cb(performance.now()), FRAME);
        } else if (st.do === "pause") a.pause();
        else if (st.do === "resume") a.resume();
        else a.skip();
      }
      await vi.advanceTimersByTimeAsync(30_000);
      ts.push(a.shown()?.t ?? -1);
      held = [];
      return { end, ts };
    } finally {
      a.stop();
      vi.useRealTimers();
      for (const k of ["window", "requestAnimationFrame", "cancelAnimationFrame"]) delete g[k];
    }
  }

  const hideFor = (at: number, gap = GAP): Step[] => [
    { at, do: "hide" },
    { at: at + gap, do: "show" },
  ];

  it("the baseline: an undisturbed touchdown with its moment takes longer than the 10 s gap's frame, and ends", async () => {
    const base = await scenario({ speed: "1x", moment: td, steps: [] });
    expect(base.end).not.toBeNull();
    expect(base.end as number).toBeGreaterThan(tl.liveEnd);
    expect(base.end as number).toBeLessThan(GAP);
  });

  it("hidden at 20 moments from the first frame through the whistle hold and the moment hold, in a stopped-frames tab, the end moves by exactly the gap", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    const points: number[] = [];
    for (let at = 40; at < base - 20; at += Math.floor((base - 60) / 20)) points.push(at);
    expect(points.length).toBeGreaterThanOrEqual(19);
    for (const at of points) {
      const r = await scenario({ speed: "1x", moment: td, steps: hideFor(at) });
      expect(r.end, `hidden at ${at}`).not.toBeNull();
      expect(Math.abs((r.end as number) - (base + GAP)), `hidden at ${at} of ${Math.round(base)}: ended ${r.end}, wanted ${Math.round(base + GAP)}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("the same with a throttled tab (frames keep coming, slowly): nothing runs on while hidden", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    for (const at of [200, tl.snapAt + 100, tl.liveEnd - 50, tl.liveEnd + 40, tl.liveEnd + 700, base - 100]) {
      const r = await scenario({ speed: "1x", moment: td, steps: hideFor(at), frames: "throttled" });
      expect(r.end, `hidden at ${at}`).not.toBeNull();
      expect(Math.abs((r.end as number) - (base + GAP)), `hidden at ${at}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("exactly across the moment's start: hidden 1 ms before, at and 1 ms after the live play ends", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    for (const at of [tl.liveEnd - 1, tl.liveEnd, tl.liveEnd + 1, tl.liveEnd + 16, tl.liveEnd + 17]) {
      const r = await scenario({ speed: "1x", moment: td, steps: hideFor(at) });
      expect(Math.abs((r.end as number) - (base + GAP)), `hidden at ${at}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("a play with no moment: the whistle hold alone freezes and keeps what is left of it", async () => {
    const base = (await scenario({ speed: "1x", moment: NO_MOMENT, steps: [] })).end as number;
    for (const at of [300, tl.snapAt + 200, tl.liveEnd - 100, tl.liveEnd + 50, base - 80]) {
      const r = await scenario({ speed: "1x", moment: NO_MOMENT, steps: hideFor(at) });
      expect(Math.abs((r.end as number) - (base + GAP)), `hidden at ${at}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("2x and skip: the same identity (skip jumps to the whistle hold at once, then the hold freezes)", async () => {
    for (const speed of ["2x", "skip"] as const) {
      const base = (await scenario({ speed, moment: td, steps: [] })).end as number;
      for (const frac of [0.1, 0.4, 0.7, 0.95]) {
        const at = Math.max(20, Math.floor(base * frac));
        const r = await scenario({ speed, moment: td, steps: hideFor(at) });
        expect(Math.abs((r.end as number) - (base + GAP)), `${speed} hidden at ${at} of ${Math.round(base)}`).toBeLessThanOrEqual(TOL);
      }
    }
  });

  it("the play's t does not move while hidden, in a throttled tab, at three moments of the live play", async () => {
    for (const at of [tl.snapAt + 300, tl.snapAt + 900, Math.floor((tl.snapAt + tl.liveEnd) / 2)]) {
      const r = await scenario({
        speed: "1x",
        moment: NO_MOMENT,
        frames: "throttled",
        steps: [
          { at, do: "hide" },
          { at: at + 5000, do: "show" },
        ],
      });
      // ts[0] is t just before hiding; ts[1] is t just before showing, 5 s later.
      const [before, during] = r.ts as [number, number];
      expect(during - before, `hidden at ${at}`).toBeLessThanOrEqual(FRAME * 1.5);
    }
  });

  it("hidden twice, then shown once: the play resumes (a second hidden event does not need a second show)", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    const r = await scenario({
      speed: "1x",
      moment: td,
      steps: [
        { at: 600, do: "hide" },
        { at: 1500, do: "hide" },
        { at: 600 + GAP, do: "show" },
      ],
    });
    expect(r.end, "it resumed after one show").not.toBeNull();
    expect(Math.abs((r.end as number) - (base + GAP)), "frozen from 600 to 10600, the second hide is not a restart").toBeLessThanOrEqual(TOL);
  });

  it("shown without ever being hidden: nothing moves, at three moments", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    for (const at of [300, tl.liveEnd + 100, base - 200]) {
      const r = await scenario({ speed: "1x", moment: td, steps: [{ at, do: "show" }] });
      expect(Math.abs((r.end as number) - base), `a stray show at ${at}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("shown twice after one hide: the second show changes nothing", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    const r = await scenario({
      speed: "1x",
      moment: td,
      steps: [
        { at: 500, do: "hide" },
        { at: 500 + 4000, do: "show" },
        { at: 500 + 4200, do: "show" },
      ],
    });
    expect(Math.abs((r.end as number) - (base + 4000)), "frozen 4 s, then a no-op show").toBeLessThanOrEqual(TOL);
  });

  it("hidden, shown and hidden again with a short gap each: the frozen times add up", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    const r = await scenario({
      speed: "1x",
      moment: td,
      steps: [
        { at: 400, do: "hide" },
        { at: 2400, do: "show" },
        { at: 3000, do: "hide" },
        { at: 8000, do: "show" },
        { at: tl.liveEnd + 5000, do: "hide" },
        { at: tl.liveEnd + 6000, do: "show" },
      ],
    });
    // Frozen 2000 + 5000 + 1000 = 8000 ms in all.
    expect(r.end).not.toBeNull();
    expect(Math.abs((r.end as number) - (base + 8000)), "the three hidden spans add").toBeLessThanOrEqual(TOL * 2);
  });

  it("a tab that opens hidden holds the play at the start until it shows (frames run, as a throttled tab does)", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [] })).end as number;
    const r = await scenario({ speed: "1x", moment: td, frames: "throttled", startHidden: true, steps: [{ at: 7000, do: "show" }] });
    expect(r.end, "it plays once shown").not.toBeNull();
    expect(Math.abs((r.end as number) - (base + 7000)), "7 s hidden at the start").toBeLessThanOrEqual(TOL);
  });

  it("a card's pause and the hidden tab in each order, in the whistle hold: the hold is kept whole", async () => {
    const base = (await scenario({ speed: "1x", moment: NO_MOMENT, steps: [] })).end as number;
    const at = tl.liveEnd + 100;
    // pause, hide, resume, show: the card is open 3 s; frozen 3 s in all (they overlap).
    const a = await scenario({
      speed: "1x",
      moment: NO_MOMENT,
      steps: [
        { at, do: "pause" },
        { at: at + 1000, do: "hide" },
        { at: at + 2000, do: "resume" },
        { at: at + 3000, do: "show" },
      ],
    });
    expect(Math.abs((a.end as number) - (base + 3000)), "pause, hide, resume, show").toBeLessThanOrEqual(TOL);
    // hide, pause, show, resume.
    const b = await scenario({
      speed: "1x",
      moment: NO_MOMENT,
      steps: [
        { at, do: "hide" },
        { at: at + 1000, do: "pause" },
        { at: at + 2000, do: "show" },
        { at: at + 3000, do: "resume" },
      ],
    });
    expect(Math.abs((b.end as number) - (base + 3000)), "hide, pause, show, resume").toBeLessThanOrEqual(TOL);
  });

  it("a moment replayed on a play already shown freezes too, wherever the tab hides", async () => {
    const base = (await scenario({ speed: "1x", moment: td, steps: [], replay: true })).end as number;
    expect(base).toBeGreaterThan(500);
    for (const frac of [0.2, 0.6, 0.9]) {
      const at = Math.floor(base * frac);
      const r = await scenario({ speed: "1x", moment: td, steps: hideFor(at), replay: true });
      expect(r.end, `hidden at ${at}`).not.toBeNull();
      expect(Math.abs((r.end as number) - (base + GAP)), `replay hidden at ${at}`).toBeLessThanOrEqual(TOL);
    }
  });

  it("a skip pressed while hidden does not wait for the tab: the hold ends the play on the next show", async () => {
    // Skip is a key; a hidden tab gets none, so this only pins that skip after show still works from a frozen state.
    const base = (await scenario({ speed: "1x", moment: NO_MOMENT, steps: [] })).end as number;
    const r = await scenario({
      speed: "1x",
      moment: NO_MOMENT,
      steps: [
        { at: 500, do: "hide" },
        { at: 3000, do: "show" },
        { at: 3100, do: "skip" },
      ],
    });
    expect(r.end).not.toBeNull();
    expect(r.end as number).toBeLessThan(base + 2500 + 1500);
  });
});


// ================================================================ round 2: the engineer's fixes, against the spec

import { hoverAllowed } from "../src/ui/input";
import { INTRO, matchupIntro } from "../src/ui/intro";

describe("Decision 11 and PH18: no bounce in game mode only", () => {
  function modeApp(): { h: ReturnType<typeof appHarness>; html: FakeEl } {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    const html = new FakeEl("html");
    (document as unknown as Record<string, unknown>)["documentElement"] = html;
    return { h, html };
  }

  it("in-game is on exactly when a game is on, through start, quit, start again, and repeated applyMode", () => {
    const { h, html } = modeApp();
    const game = h.app["game"];
    expect(game).not.toBeNull();
    h.call("applyMode");
    h.call("applyMode");
    expect(html.classList.contains("in-game")).toBe(true);
    h.app["game"] = null;
    h.call("applyMode");
    expect(html.classList.contains("in-game"), "menu mode").toBe(false);
    h.call("applyMode");
    expect(html.classList.contains("in-game")).toBe(false);
    h.app["game"] = game;
    h.call("applyMode");
    expect(html.classList.contains("in-game")).toBe(true);
  });

  it("the class is independent of input mode and of the too-small screen", () => {
    const { h, html } = modeApp();
    h.call("applyMode");
    h.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    h.call("noteInput", key("a"));
    expect(html.classList.contains("in-game")).toBe(true);
    h.app["game"] = null;
    h.call("applyMode");
    h.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(html.classList.contains("in-game")).toBe(false);
    expect(html.classList.contains("input-touch")).toBe(true);
  });

  it("the page can never scroll in either mode: bare html and body keep overflow hidden", () => {
    for (const s of ["html", "body"]) expect(Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes(s)).map((r) => r.decls))["overflow"] ?? "", s).toMatch(/hidden|^$/);
    expect(Object.assign({}, ...rules.filter((r) => r.at.length === 0 && r.selectors.includes("body")).map((r) => r.decls))["overflow"]).toBe("hidden");
  });
});

describe("Decision 6: hover is for a mouse only (pen and unknown pointers included)", () => {
  it.each([
    ["keys", "mouse", true],
    ["keys", undefined, true],
    ["keys", "touch", false],
    ["keys", "pen", false],
    ["keys", "", false],
    ["keys", "unknown", false],
    ["touch", "mouse", false],
    ["touch", undefined, false],
    [undefined, "mouse", true],
    [undefined, "pen", false],
  ] as const)("mode %s, pointer %s: hover %s", (mode, pt, want) => {
    expect(hoverAllowed(mode as InputMode | undefined, pt)).toBe(want);
  });

  function rows(): { h: ReturnType<typeof appHarness>; row(i: number): FakeEl } {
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
      renderTopBar: () => undefined, renderRail: () => undefined, renderStatus: () => undefined, fitBoard: () => undefined, fitTracker: () => undefined,
      placeOverlays: () => undefined, placeCallingCard: () => undefined, updatePreview: () => undefined, placeHighlights: () => undefined, revealHighlight: () => undefined,
      bugShown: null, sheetShown: null, hlShown: null, menuEnter: null, pressed: null, pointerAt: null, highlight: 0, inputMode: "keys",
    });
    (h.app["stack"] as unknown[]).push({ id: "pause" });
    h.call("render");
    return { h, row: (i) => h.panel.all().find((e) => e.tagName === "button" && e.attrs.get("data-i") === String(i)) as FakeEl };
  }

  it("after a pen press, the legacy mouseenter takes nothing, even though the mode is not touch", () => {
    const r = rows();
    r.h.call("noteInput", { type: "pointerdown", pointerType: "pen" });
    expect(r.h.app["inputMode"]).toBe("keys");
    r.row(3).fire("mouseenter");
    expect(r.h.app["highlight"]).toBe(0);
  });

  it.each(["pen", "touch", "", "unknown"])("a pointermove of type %j takes nothing; a mouse move after it does", (pt) => {
    const r = rows();
    r.h.call("noteInput", { type: "pointermove", pointerType: pt });
    r.row(2).fire("pointermove", { pointerType: pt, movementX: 5, movementY: 5, clientX: 9, clientY: 9 });
    expect(r.h.app["highlight"]).toBe(0);
    r.h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    r.row(4).fire("pointermove", { pointerType: "mouse", movementX: 5, movementY: 5, clientX: 20, clientY: 20 });
    expect(r.h.app["highlight"]).toBe(4);
  });

  it("a touch tap then a real mouse: the mouse's own moves and its mouseenter hover again", () => {
    const r = rows();
    r.h.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    r.row(1).fire("mouseenter");
    expect(r.h.app["highlight"]).toBe(0);
    r.h.call("noteInput", { type: "pointermove", pointerType: "mouse" });
    r.row(3).fire("mouseenter");
    expect(r.h.app["highlight"]).toBe(3);
  });

  it("a fresh page with no pointer seen hovers as a mouse does", () => {
    const r = rows();
    r.row(2).fire("mouseenter");
    expect(r.h.app["highlight"]).toBe(2);
  });
});

// ---------------------------------------------------------------- adopting the app's entry after a reload

interface Entry {
  state: unknown;
  doc: number;
}
/** One tab's session history across reloads. Back to an entry of another document loads it afresh (no popstate). */
class Tab {
  entries: Entry[] = [{ state: null, doc: 0 }];
  idx = 0;
  doc = 0;
  left = false;
  loads = 0;
  /** Chromium's measured behaviour after a reload: Back to an earlier document's entry is same-document (popstate, no load). */
  sameDocument = false;
  private queued: number[] = [];
  sb!: SystemBack;
  /** What shows (docs/specs/m2-close-and-back.md). */
  on: BackLevel = MENU;
  escapes = 0;
  steps = 0;
  constructor() {
    this.load(false);
  }
  /** A document load (first visit, reload, or a cross-document Back) on the current entry. */
  load(keepEntryDoc: boolean): void {
    this.doc++;
    this.loads++;
    this.on = MENU; // every load starts in menu mode; Continue or a new game follows
    const cur = this.entries[this.idx] as Entry;
    if (!keepEntryDoc) cur.doc = this.doc;
    cur.doc = this.doc;
    const hist = {
      pushState: (d: unknown): void => {
        this.entries.length = this.idx + 1;
        this.entries.push({ state: d, doc: this.doc });
        this.idx++;
      },
      go: (delta: number): void => {
        this.steps++;
        this.queued.push(delta);
      },
    };
    Object.defineProperty(hist, "state", { get: () => (this.entries[this.idx] as Entry).state });
    this.sb = new SystemBack(hist, () => {
      this.escapes++;
      this.on = escaped(this.on);
    }, () => this.on);
    this.sb.sync();
  }
  reload(): void {
    this.queued = [];
    this.load(true);
  }
  /** A tap or a key that changes no screen. */
  touch(): void {
    this.sb.input();
  }
  setGame(on: boolean): void {
    this.touch();
    this.on = on ? CALLING : MENU;
    this.sb.sync();
  }
  flush(): void {
    for (let d = this.queued.shift(); d !== undefined; d = this.queued.shift()) {
      this.idx += d;
      this.sb.pop();
    }
  }
  back(): void {
    this.flush();
    if (this.idx === 0) {
      this.left = true;
      return;
    }
    this.idx--;
    const target = this.entries[this.idx] as Entry;
    if (target.doc === this.doc || this.sameDocument) {
      this.sb.pop();
      this.flush();
    } else {
      target.doc = this.doc + 1;
      this.load(true);
    }
  }
  forward(): void {
    this.flush();
    if (this.idx >= this.entries.length - 1) return;
    this.idx++;
    this.sb.pop();
    this.flush();
  }
  /** Back presses until the browser leaves the site (cap 10). */
  pressesToLeave(): number {
    let n = 0;
    while (!this.left && n < 10) {
      this.back();
      n++;
    }
    return n;
  }
}

describe("Decision 11: a reload on the app's own entry adopts it, and the dead-Back count never grows", () => {
  it("no game ever: one Back leaves", () => {
    expect(new Tab().pressesToLeave()).toBe(1);
  });

  it("a game, no reload: Back is Esc, and a touch puts the entry back", () => {
    const t = new Tab();
    t.setGame(true);
    expect(t.entries.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(1);
    expect(t.entries.length).toBe(3);
    expect(t.left).toBe(false);
  });

  it("a reload in a game: the entry is adopted, never pushed over, and nothing was added", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    expect(t.entries.length).toBe(3);
    t.setGame(true); // Continue
    expect(t.entries.length, "nothing over the adopted ones").toBe(3);
    t.setGame(false);
    t.flush();
    expect(t.steps, "an adopted entry is never taken off").toBe(0);
    expect(t.entries.length).toBe(3);
  });

  it.each([1, 2, 3, 5, 8])("after %i reloads, leaving the site takes the same three presses from the menu where each old entry loads the page (two where it does not, below)", (k) => {
    const t = new Tab();
    t.setGame(true);
    for (let i = 0; i < k; i++) {
      t.reload();
      t.setGame(true); // Continue each time
      expect(t.entries.length, `after reload ${i + 1}`).toBe(3);
    }
    t.reload(); // back to the menu on the adopted entry
    expect(t.pressesToLeave()).toBe(3);
  });

  it("the count is the same after reloads in the menu, not only in the game", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    t.reload();
    t.reload();
    const base = new Tab();
    base.setGame(true);
    base.reload();
    expect(t.pressesToLeave()).toBe(base.pressesToLeave());
  });

  it("in a game on an adopted entry, Back reloads to the menu (no Esc, no game thrown away by a popstate), and the entry rules hold again", () => {
    const t = new Tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    const loads = t.loads;
    t.back();
    expect(t.loads, "the browser loaded the earlier entry").toBe(loads + 1);
    expect(t.escapes).toBe(0);
    expect(t.left).toBe(false);
    // Fresh page on the first of the old entries: a new game adds only the one it is short of.
    t.setGame(true);
    expect(t.entries.length).toBe(3);
    expect(t.idx).toBe(2);
    expect(t.left).toBe(false);
  });

  it("reload in the menu with no game never makes entries: the count stays one", () => {
    const t = new Tab();
    for (let i = 0; i < 4; i++) t.reload();
    expect(t.entries.length).toBe(1);
    expect(t.pressesToLeave()).toBe(1);
  });

  it("forward onto the app's old entry from the menu is undone, so a game started after it still keeps two entries", () => {
    const t = new Tab();
    t.setGame(true);
    t.setGame(false);
    t.flush();
    expect(t.idx).toBe(0);
    t.forward();
    expect(t.idx, "forward to the stale game entry is undone").toBe(0);
    expect(t.escapes).toBe(0);
    t.setGame(true);
    expect(t.entries.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(1);
  });

  it("the app's state value is the marker an adoption reads, by value", () => {
    const t = new Tab();
    t.setGame(true);
    expect(t.entries.map((e) => entryNumber(e.state))).toEqual([0, 1, 2]);
    // A structured clone (what history.state returns) of the marker still adopts.
    const hist = { state: JSON.parse(JSON.stringify(appEntry(2))) as unknown, pushState: () => { throw new Error("pushed over an adopted entry"); }, go: () => { throw new Error("took an adopted entry off"); } };
    let on = CALLING;
    const sb = new SystemBack(hist, () => undefined, () => on);
    sb.input();
    on = MENU;
    sb.sync();
    on = CALLING;
    sb.sync();
  });

  it("a foreign history state (another script's) is not adopted: a game pushes its own", () => {
    let pushed = 0;
    const sb = new SystemBack({ state: { other: 1 }, pushState: () => void pushed++, go: () => undefined }, () => undefined, () => CALLING);
    sb.input();
    expect(pushed).toBe(2);
    const nul = new SystemBack({ state: null, pushState: () => void pushed++, go: () => undefined }, () => undefined, () => CALLING);
    nul.input();
    expect(pushed).toBe(4);
  });
});

describe("Decision 11: after a reload the browser traverses same-document (Chromium), popstate and no load", () => {
  const tab = (): Tab => {
    const t = new Tab();
    t.sameDocument = true;
    return t;
  };

  it("Back in a game after a reload is Esc, no page load, and the entry returns at a touch", () => {
    const t = tab();
    t.setGame(true);
    t.reload();
    t.setGame(true); // Continue, on the adopted entry
    expect(t.entries.length).toBe(3);
    const loads = t.loads;
    t.back();
    expect(t.escapes).toBe(1);
    expect(t.loads, "no reload").toBe(loads);
    expect(t.left).toBe(false);
    t.touch();
    expect(t.entries.length, "the entry is back").toBe(3);
    expect((t.entries[t.idx] as Entry).state).toEqual(appEntry(2));
    // And it keeps working: more Backs are more Escs.
    t.back();
    t.touch();
    t.back();
    expect(t.escapes).toBe(3);
    expect(t.entries.length).toBe(3);
    expect(t.left).toBe(false);
  });

  it.each([1, 2, 4, 7])("after %i reloads the entries never grow and Back is still one Esc", (k) => {
    const t = tab();
    t.setGame(true);
    for (let i = 0; i < k; i++) {
      t.reload();
      t.setGame(true);
      expect(t.entries.length, `after reload ${i + 1}`).toBe(3);
    }
    t.back();
    expect(t.escapes).toBe(1);
    expect(t.entries.length).toBe(3);
    expect(t.left).toBe(false);
  });

  it.each([1, 2, 4, 7])("after %i reloads, leaving from the menu takes at most 2 presses, never more", (k) => {
    const t = tab();
    t.setGame(true);
    for (let i = 0; i < k; i++) t.reload();
    expect(t.pressesToLeave()).toBeLessThanOrEqual(2);
    expect(t.escapes, "the menu never takes a Back as Esc").toBe(0);
  });

  it("a Back in the menu on the adopted entry does nothing to the page: no Esc, no load", () => {
    const t = tab();
    t.setGame(true);
    t.reload();
    const loads = t.loads;
    t.back();
    expect(t.escapes).toBe(0);
    expect(t.loads).toBe(loads);
    expect(t.left).toBe(false);
  });

  it("after Quit, one Back leaves: without a reload", () => {
    const t = tab();
    t.setGame(true);
    t.setGame(false);
    expect(t.pressesToLeave()).toBe(1);
    expect(t.escapes).toBe(0);
  });

  it("after Quit, one Back leaves: after a reload and one Back (Esc) in the game, what is left from before it takes one more at most", () => {
    const t = tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    t.back(); // Esc; the touch that quits puts an entry of this page on, and Quit takes it off
    t.setGame(false); // Quit
    t.flush();
    expect(t.idx).toBe(1);
    expect(t.pressesToLeave()).toBe(2);
  });

  it("after a reload and Quit with no Back in between, leaving takes at most 2 presses, with no Esc", () => {
    const t = tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    t.setGame(false);
    expect(t.pressesToLeave()).toBeLessThanOrEqual(2);
    expect(t.escapes).toBe(0);
  });

  it("a new game after a reload and Quit keeps the entry rules and Back is Esc", () => {
    const t = tab();
    t.setGame(true);
    t.reload();
    t.setGame(true);
    t.setGame(false);
    t.setGame(true);
    expect(t.entries.length).toBe(3);
    t.back();
    expect(t.escapes).toBe(1);
    expect(t.entries.length).toBe(3);
    expect(t.left).toBe(false);
  });

  it("a reload with no game, same-document: still one Back to leave", () => {
    const t = tab();
    t.reload();
    t.reload();
    expect(t.pressesToLeave()).toBe(1);
  });
});

// ---------------------------------------------------------------- the matchup intro under a hidden tab

describe("Decision 12: the matchup intro, hidden and shown at many moments", { timeout: 60_000 }, () => {
  const TEAMS = {
    away: { fill: "#1F4E9C", ring: "#F5F2E8", place: "Cinder Hill", nickname: "Embers" },
    home: { fill: "#8C1C13", ring: "#F5F2E8", place: "Lantern Bay", nickname: "Lanterns" },
  };
  let saved: unknown;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    const g = globalThis as Record<string, unknown>;
    saved = g["window"];
    g["window"] = { setTimeout, clearTimeout };
  });
  afterEach(() => {
    vi.useRealTimers();
    (globalThis as Record<string, unknown>)["window"] = saved;
  });

  /** The ms from the start at which `done` runs, with the tab hidden over each [from, to) span. */
  function endsAt(spans: readonly (readonly [number, number])[]): number | null {
    let done: number | null = null;
    const t0 = performance.now();
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => (done = performance.now() - t0));
    let now = 0;
    for (const [from, to] of spans) {
      vi.advanceTimersByTime(from - now);
      intro.setHidden(true);
      vi.advanceTimersByTime(to - from);
      intro.setHidden(false);
      now = to;
    }
    vi.advanceTimersByTime(20_000);
    return done;
  }

  it("the baseline is 2300 ms", () => {
    expect(endsAt([])).toBe(INTRO.totalMs);
  });

  it.each([0, 1, 400, 1000, 1899, 1900, 2000, 2299])("hidden for 10 s starting at %i ms: it ends 10 s later", (at) => {
    expect(endsAt([[at, at + 10_000]])).toBe(INTRO.totalMs + 10_000);
  });

  it("three hidden spans add up", () => {
    expect(endsAt([[100, 1100], [1500, 4500], [6000, 6500]])).toBe(INTRO.totalMs + 1000 + 3000 + 500);
  });

  it("it never ends while hidden, however long", () => {
    let done = 0;
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => done++);
    vi.advanceTimersByTime(300);
    intro.setHidden(true);
    vi.advanceTimersByTime(3_600_000);
    expect(done).toBe(0);
    intro.setHidden(false);
    vi.advanceTimersByTime(INTRO.totalMs - 300);
    expect(done).toBe(1);
  });

  it("App.onVisibility drives a real intro and the bar's frozen class, so the whole chain freezes", () => {
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const h = appHarness({ matchup: g.matchup, human: g.human });
    let done = 0;
    const intro = matchupIntro(TEAMS, "home", () => ({ away: null, home: null }), () => done++);
    const bar = new FakeEl("header");
    Object.assign(h.app, { intro, animator: { setHidden: () => undefined }, root: { ...(h.app as unknown as { root: object }).root, topBar: bar } });
    vi.advanceTimersByTime(800);
    h.call("onVisibility", true);
    expect(bar.classList.contains("intro-frozen")).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(done).toBe(0);
    h.call("onVisibility", false);
    expect(bar.classList.contains("intro-frozen")).toBe(false);
    vi.advanceTimersByTime(INTRO.totalMs - 800 - 1);
    expect(done).toBe(0);
    vi.advanceTimersByTime(2);
    expect(done).toBe(1);
  });
});

beforeAll(() => installFakeDom(1280, 720));
