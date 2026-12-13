// Phone layout spec (docs/specs/m2-phone-layout.md), Decision 15 "Under the floors, the page is laid
// out at the floor and drawn smaller" and tests PH35 to PH40 (PH41 is manual; PH27 as amended is in
// phone-short.spec.test.ts). Acceptance tests written from the spec's text, not from the build.
//
// The repo has no jsdom: like the other phone specs these use pure functions, the fake DOM
// (fake-dom.ts) for the App's own methods, and source checks. What none of that can measure is left
// to PH41 and a device: real transforms, the browser's hit testing under a transform (the fake
// elementFromPoint here hit-tests the drawn rects the spec says a browser reports), real text widths.
//
// engineer's fit-window.test.ts unit-tests the pure pieces; this file fills the PH list's gaps (PH37
// unchanged-where-it-passes, PH38 one scale applied once, backing stores, taps, the single read site,
// PH39 insets, PH40 edges and copy) and pins the spec's figures independently.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import { FIT_SCALE_MIN, fitWindow, layoutFor, layoutMode, NO_INSETS, PHONE_MIN_S, type Insets, type Layout } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { PHONE, shortGeometry, shortLayout, stackedGeometry, stackedLayout } from "../src/ui/phone";
import { SplashLoop } from "../src/ui/splash";
import { readInsets } from "../src/ui/viewport";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGames } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const srcDir = join(root, "packages/app/src");
const css = readFileSync(join(srcDir, "styles.css"), "utf8");
const STYLE = TEMPLATES.field;
// The first App build simulates games; give every test room.
vi.setConfig({ testTimeout: 60000 });
type Any = Record<string, unknown>;

const TURN_COPY = "This window is too small for the field. Make it larger, or turn your phone.";
const LARGER_COPY = "This window is too small for the field. Make it larger.";

// ---------------------------------------------------------------- the App on a window, as the phone specs build it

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

interface Run {
  hh: ReturnType<typeof appHarness>;
  app: Any;
  html: FakeEl;
  body: FakeEl;
  small: FakeEl;
  /** The too-small screen's words. */
  words: () => string;
  fit: () => { k: number; width: number; height: number; mode: string; insets: Insets; at: { x: number; y: number } };
}

/** An App on a window (CSS px) with window-px insets, run through its own onResize; `from` resizes there first. */
function appAt(w: number, h: number, o: { insets?: Insets; from?: [number, number] } = {}): Run {
  installFakeDom(w, h);
  const html = new FakeEl("html");
  const body = new FakeEl("body");
  const doc = (globalThis as unknown as { document: Any }).document;
  doc["documentElement"] = html;
  doc["body"] = body;
  const ins = o.insets ?? NO_INSETS;
  (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: `${ins.top}px`, paddingRight: `${ins.right}px`, paddingBottom: `${ins.bottom}px`, paddingLeft: `${ins.left}px`, lineHeight: "18px" });
  const { g, req, events } = scrimmage();
  const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { reducedMotion: "off" } });
  const app = hh.app as unknown as Any;
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  (app["root"] as Any)["small"] = small;
  Object.assign(app, {
    insetProbe: {},
    render: () => undefined,
    reducedQuery: { matches: false },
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
    animator: { cameraY: () => 0, rawCamera: () => 0, redraw: () => undefined, relayout: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined, marks: () => [], skip: () => undefined },
  });
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
  hh.game["request"] = req;
  hh.game["menu"] = openMenu(req);
  hh.game["framePossession"] = st.possession;
  if (o.from !== undefined) {
    installFakeDom(o.from[0], o.from[1]);
    doc["documentElement"] = html;
    doc["body"] = body;
    hh.call("onResize");
    installFakeDom(w, h);
    doc["documentElement"] = html;
    doc["body"] = body;
  }
  hh.call("onResize");
  return {
    hh,
    app,
    html,
    body,
    small,
    words: () => small.querySelector("p")?.textContent ?? "",
    fit: () => app["fitNow"] as ReturnType<Run["fit"]>,
  };
}

/** The inline declarations still set on an element (the fake's setProperty leaves "" for a cleared one). */
function declared(e: FakeEl): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(e.style)) if (k !== "setProperty" && typeof v === "string" && v !== "") out.push([k, v]);
  return out;
}

// ---------------------------------------------------------------- PH35: the fit window, pure

const COVERED = [
  // [width, height, mode, k as the spec table prints it, layout width, layout height]
  [280, 653, "stacked", 0.875, 320, 746.29],
  [320, 460, "stacked", 0.958, 333.91, 480],
  [288, 560, "stacked", 0.9, 320, 622.22],
  [640, 290, "short", 0.979, 654, 296.34],
  [640, 260, "short", 0.979, 654, 265.69],
  [568, 270, "short", 0.868, 654, 310.88],
  [653, 240, "short", 0.998, 654, 240.37],
  [256, 384, "stacked", 0.8, 320, 480],
  [524, 184, "short", 0.8, 655, 230],
] as const;
/** The spec's formula for k, written out: upright takes the 320x480 floor, sideways 654x230. */
const kOf = (w: number, h: number): number => (h >= w ? Math.min(w / 320, h / 480) : Math.min(w / 654, h / 230));

describe("PH35: the fit window is a pure function of the window and its insets", () => {
  it.each(COVERED)("%ix%i is %s; k and the layout window follow the formula to 1e-6 and match the table to its rounding", (w, h, mode, kTable, lw, lh) => {
    const f = fitWindow(w, h);
    expect(layoutMode(w, h)).toBe("tooSmall");
    expect(f.mode).toBe(mode);
    expect(Math.abs(f.k - kOf(w, h))).toBeLessThan(1e-6);
    expect(Math.abs(f.k - kTable)).toBeLessThan(0.001);
    expect(Math.abs(f.width - w / f.k)).toBeLessThan(1e-6);
    expect(Math.abs(f.height - h / f.k)).toBeLessThan(1e-6);
    expect(Math.abs(f.width - lw)).toBeLessThan(0.006);
    expect(Math.abs(f.height - lh)).toBeLessThan(0.006);
    expect(layoutMode(f.width, f.height, f.insets), "layoutMode on the layout window returns the mode").toBe(mode);
    expect(f.insets).toEqual(NO_INSETS);
  });

  it("the three pinned examples: 280x653 stacked 0.875 320x746.29; 640x290 short 640/654 654x296.34", () => {
    const a = fitWindow(280, 653);
    expect([a.mode, a.k]).toEqual(["stacked", 0.875]);
    expect(a.width).toBeCloseTo(320, 6);
    expect(a.height).toBeCloseTo(746.2857142857143, 6);
    const b = fitWindow(640, 290);
    expect(b.mode).toBe("short");
    expect(b.k).toBeCloseTo(640 / 654, 9);
    expect(b.width).toBeCloseTo(654, 6);
    expect(b.height).toBeCloseTo(296.34375, 2);
  });

  it("where layoutMode is not too small, k is exactly 1 and the layout window and insets are the inputs", () => {
    const ins: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
    const plays: [number, number, Insets][] = [
      [1280, 720, NO_INSETS],
      [800, 536, NO_INSETS],
      [412, 780, NO_INSETS],
      [393, 659, ins],
      [915, 330, NO_INSETS],
      [852, 330, { top: 0, right: 59, bottom: 21, left: 59 }],
      [320, 480, NO_INSETS],
      [654, 230, NO_INSETS],
      [744, 1133, NO_INSETS],
    ];
    for (const [w, h, i] of plays) {
      expect(layoutMode(w, h, i), `${w}x${h} precondition`).not.toBe("tooSmall");
      const f = fitWindow(w, h, i);
      expect(f.k, `${w}x${h}`).toBe(1);
      expect([f.width, f.height], `${w}x${h}`).toEqual([w, h]);
      expect(f.insets, `${w}x${h}`).toEqual(i);
      expect(f.mode, `${w}x${h}`).toBe(layoutMode(w, h, i));
    }
  });

  it("the mode is never desktop and never too small for a window that scales: one usable side sits on its floor", () => {
    for (const [w, h] of COVERED) {
      const f = fitWindow(w, h);
      const floor = h >= w ? { w: 320, h: 480 } : { w: 654, h: 230 };
      expect(f.mode).not.toBe("desktop");
      expect(f.mode).not.toBe("tooSmall");
      const onFloor = Math.abs(f.width - floor.w) < 1e-6 || Math.abs(f.height - floor.h) < 1e-6;
      expect(onFloor, `${w}x${h}`).toBe(true);
      expect(f.width).toBeGreaterThanOrEqual(floor.w - 1e-9);
      expect(f.height).toBeGreaterThanOrEqual(floor.h - 1e-9);
    }
  });

  it("insets: 280x653 with a 24 px top inset gives k 0.875, a 27.43 px top inset in the layout window, and a usable layout width of exactly 320", () => {
    const f = fitWindow(280, 653, { top: 24, right: 0, bottom: 0, left: 0 });
    expect(f.mode).toBe("stacked");
    expect(f.k).toBeCloseTo(0.875, 9);
    expect(f.insets.top).toBeCloseTo(27.43, 2);
    expect(f.insets.top).toBeCloseTo(24 / 0.875, 9);
    expect(f.width - f.insets.left - f.insets.right).toBe(320);
  });

  it("insets come off before the floor is chosen: orientation is the usable window's, and a tie (height equals width) is upright", () => {
    // 420x400 with 80 px side insets is a 260x400 usable window: upright, so the 320x480 floor, k = min(260/320, 400/480).
    const f = fitWindow(420, 400, { top: 0, right: 80, bottom: 0, left: 80 });
    expect(f.mode).toBe("stacked");
    expect(f.k).toBeCloseTo(260 / 320, 9);
    // 400x400 usable is height >= width, so upright: k = min(400/320, 400/480).
    const t = fitWindow(400, 400);
    expect(t.mode).toBe("stacked");
    expect(t.k).toBeCloseTo(400 / 480, 9);
    // A sideways usable window: 640x290 less 30 px side insets is 580x290, k = 580/654.
    const s = fitWindow(640, 290, { top: 0, right: 30, bottom: 0, left: 30 });
    expect(s.mode).toBe("short");
    expect(s.k).toBeCloseTo(580 / 654, 9);
    expect(s.insets.left).toBeCloseTo(30 / s.k, 9);
    expect(s.insets.right).toBeCloseTo(30 / s.k, 9);
    expect(s.width - s.insets.left - s.insets.right).toBeGreaterThanOrEqual(654 - 1e-9);
  });

  describe("exact squares are upright by the tie rule: k = h / 480, stacked", () => {
    const SQ = [384, 397, 400, 412, 450, 479];
    const WITH: Insets[] = [NO_INSETS, { top: 24, right: 0, bottom: 20, left: 0 }, { top: 0, right: 10, bottom: 0, left: 10 }];
    for (const n of SQ)
      for (const ins of WITH) {
        it(`${n}x${n} with insets ${JSON.stringify(ins)}`, () => {
          const uw = n - ins.left - ins.right;
          const uh = n - ins.top - ins.bottom;
          const f = fitWindow(n, n, ins);
          const k = Math.min(uw / 320, uh / 480);
          // Usable height >= width means upright; else this is a sideways case the squares test does not mean.
          if (uh < uw) return;
          if (k < FIT_SCALE_MIN) {
            expect(f.mode).toBe("tooSmall");
            return;
          }
          expect(f.mode, "plays, upright").toBe("stacked");
          expect(f.k).toBeCloseTo(k, 9);
          const lw = f.width - f.insets.left - f.insets.right;
          const lh = f.height - f.insets.top - f.insets.bottom;
          expect(lh).toBeGreaterThanOrEqual(480 - 1e-9);
          expect(lw).toBeGreaterThanOrEqual(320 - 1e-9);
          // Decision 1 on the layout window gives stacked, and the layout window is still upright (height at least width).
          expect(layoutMode(f.width, f.height, f.insets)).toBe("stacked");
          expect(f.height - f.insets.top - f.insets.bottom).toBeGreaterThanOrEqual(f.width - f.insets.left - f.insets.right);
        });
      }
    it("397x397 and 412x412 give k = h / 480 and a layout window of 480 usable each way", () => {
      for (const n of [397, 412]) {
        const f = fitWindow(n, n);
        expect(f.mode).toBe("stacked");
        expect(f.k).toBeCloseTo(n / 480, 12);
        expect(Math.abs(f.height - 480)).toBeLessThan(1e-6);
        expect(Math.abs(f.width - 480)).toBeLessThan(1e-6);
        expect(f.height).toBeGreaterThanOrEqual(f.width);
      }
    });
    it("through the App the square plays: no too-small screen at 397x397 and 412x412", () => {
      for (const n of [397, 412]) {
        const r = appAt(n, n);
        expect(r.small.hidden, `${n}`).toBe(true);
        expect(r.app["layoutModeNow"]).toBe("stacked");
      }
    });
  });

  it("is a pure function: the same inputs give the same answer, and the inputs are not changed", () => {
    const ins: Insets = { top: 24, right: 0, bottom: 20, left: 0 };
    const before = JSON.stringify(ins);
    const a = fitWindow(280, 653, ins);
    const b = fitWindow(280, 653, ins);
    expect(a).toEqual(b);
    expect(JSON.stringify(ins)).toBe(before);
  });
});

// ---------------------------------------------------------------- PH36: the floors hold in layout px

describe("PH36: the floors hold in layout px at the covered sizes' layout windows", () => {
  it.each(COVERED)("%ix%i: the layout window is stacked or short with the phone floors met (s at least 5.75, a short field of at least 40 yards, a stacked play screen of at least 19 yards of board)", (w, h, mode) => {
    const f = fitWindow(w, h);
    if (mode === "stacked") {
      const geo = stackedGeometry(f.width, f.height, f.insets);
      expect(geo.s).toBeGreaterThanOrEqual(PHONE_MIN_S - 1e-9);
      expect(geo.s).toBeCloseTo((f.width - f.insets.left - f.insets.right) / 55.3, 9);
      const lay = stackedLayout(geo, STYLE);
      expect(lay.s).toBe(geo.s);
      expect(lay.visibleYards).toBeGreaterThan(0);
    } else {
      const geo = shortGeometry(f.width, f.height, f.insets);
      expect(geo.s).toBeGreaterThanOrEqual(PHONE_MIN_S - 1e-9);
      expect(geo.field.bottom - geo.field.top).toBeGreaterThanOrEqual(230 - 1e-6);
      expect((geo.field.bottom - geo.field.top) / geo.s).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(shortLayout(geo, STYLE).field.height).toBeCloseTo(geo.field.bottom - geo.field.top, 9);
    }
  });

  it.each(COVERED)("%ix%i through the App: every figure is computed on the layout window, with no new fit step", (w, h, mode) => {
    const r = appAt(w, h);
    const f = fitWindow(w, h);
    expect(r.app["layoutModeNow"]).toBe(mode);
    expect(r.small.hidden).toBe(true);
    if (mode === "stacked") {
      expect(r.app["phoneGeo"]).toEqual(stackedGeometry(f.width, f.height, f.insets));
      expect(r.app["layoutNow"]).toEqual(stackedLayout(stackedGeometry(f.width, f.height, f.insets), STYLE));
      expect(r.app["shortGeo"]).toBeNull();
    } else {
      expect(r.app["shortGeo"]).toEqual(shortGeometry(f.width, f.height, f.insets));
      expect(r.app["layoutNow"]).toEqual(shortLayout(shortGeometry(f.width, f.height, f.insets), STYLE));
      expect(r.app["phoneGeo"]).toBeNull();
    }
  });

  it("the sizes list's nine layout windows are the spec's (320x746.29, 333.91x480, 320x622.22, 654x296.34, 654x265.69, 654x310.88, 654x240.37, 320x480, 655x230)", () => {
    const got = COVERED.map(([w, h]) => {
      const f = fitWindow(w, h);
      return [Math.round(f.width * 100) / 100, Math.round(f.height * 100) / 100];
    });
    expect(got).toEqual([
      [320, 746.29],
      [333.91, 480],
      [320, 622.22],
      [654, 296.34],
      [654, 265.69],
      [654, 310.88],
      [654, 240.37],
      [320, 480],
      [655, 230],
    ]);
  });
});

// ---------------------------------------------------------------- PH37: unchanged where it passes

const PASSING = [
  [412, 780],
  [915, 330],
  [375, 553],
  [667, 300],
  [393, 659],
  [852, 330],
  [360, 620],
  [740, 300],
  [744, 1133],
  [800, 536],
  [1024, 600],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [320, 480],
  [654, 230],
  [656, 300],
  [800, 280],
] as const;

/** What the App computed at a window before Decision 15: the mode, layout, and phone geometries, from the window and its insets directly. */
function before(w: number, h: number, ins: Insets): { mode: string; layout: Layout; stacked: unknown; short: unknown } {
  const mode = layoutMode(w, h, ins);
  const stacked = mode === "stacked" ? stackedGeometry(w, h, ins, PHONE.thisPlay) : null;
  const short = mode === "short" ? shortGeometry(w, h, ins) : null;
  const l = layoutFor(w, h, STYLE);
  const layout = stacked !== null ? stackedLayout(stacked, STYLE) : short !== null ? shortLayout(short, STYLE) : mode === "desktop" ? l : { ...l, tooSmall: true };
  return { mode, layout, stacked, short };
}

describe("PH37: unchanged where it passes", () => {
  it.each(PASSING)("%ix%i: the App's mode, layout, phoneGeo and shortGeo are today's, k is 1, and nothing is scaled", (w, h) => {
    const r = appAt(w, h);
    const want = before(w, h, NO_INSETS);
    expect(want.mode, "precondition: Decision 1 plays this window").not.toBe("tooSmall");
    expect(r.app["layoutModeNow"]).toBe(want.mode);
    expect(r.app["layoutNow"]).toEqual(want.layout);
    expect(r.app["phoneGeo"]).toEqual(want.stacked);
    expect(r.app["shortGeo"]).toEqual(want.short);
    const fit = r.fit();
    expect(fit.k).toBe(1);
    expect([fit.width, fit.height]).toEqual([w, h]);
    expect(declared(r.body), "no inline style on the page root").toEqual([]);
    expect(r.body.getAttribute("style")).toBeNull();
    expect(r.body.classes, "no class on the page root").toEqual([]);
    expect(r.html.classes.filter((c) => !/^layout-(stacked|short)$/.test(c)), "no new class on html").toEqual([]);
    expect(r.small.hidden).toBe(true);
    expect(declared(r.small)).toEqual([]);
  });

  it.each([
    [393, 659, { top: 47, right: 0, bottom: 34, left: 0 }],
    [852, 330, { top: 0, right: 59, bottom: 21, left: 59 }],
    [412, 780, { top: 24, right: 0, bottom: 0, left: 0 }],
    [800, 556, { top: 0, right: 0, bottom: 21, left: 0 }],
  ] as const)("%ix%i with insets %j: still today's values, and the insets are the probe's own (not divided)", (w, h, ins) => {
    const r = appAt(w, h, { insets: ins });
    const want = before(w, h, ins);
    expect(want.mode).not.toBe("tooSmall");
    expect(r.app["layoutModeNow"]).toBe(want.mode);
    expect(r.app["layoutNow"]).toEqual(want.layout);
    expect(r.app["phoneGeo"]).toEqual(want.stacked);
    expect(r.app["shortGeo"]).toEqual(want.short);
    expect(r.fit().k).toBe(1);
    expect(r.fit().insets).toEqual(ins);
    expect(declared(r.body)).toEqual([]);
  });

  it("phone-desktop.golden.json is byte for byte today's, and the App's layout at each of its windows is the golden's", () => {
    const file = readFileSync(join(root, "packages/app/test/phone-desktop.golden.json"));
    expect(createHash("sha256").update(file).digest("hex")).toBe("39bc06c90f420f8746960cbef4cc152061f579b0cf520d6f7e4a10c2a2910b40");
    const golden = JSON.parse(file.toString("utf8")) as Record<string, { layout: unknown }>;
    expect(Object.keys(golden)).toEqual(["800x536", "1024x600", "1280x720", "1440x900", "1920x1080"]);
    for (const [key, want] of Object.entries(golden)) {
      const [w, h] = key.split("x").map(Number) as [number, number];
      const r = appAt(w, h);
      expect(JSON.parse(JSON.stringify(r.app["layoutNow"])), key).toEqual(want.layout);
      expect(r.app["layoutModeNow"]).toBe("desktop");
      expect(declared(r.body)).toEqual([]);
    }
  });

  it("--safe-* are env() as today: the :root default is unchanged and an unscaled page never sets them", () => {
    for (const side of ["top", "right", "bottom", "left"]) expect(css).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px);`);
    const r = appAt(412, 780);
    expect(declared(r.body).filter(([k]) => k.startsWith("--"))).toEqual([]);
  });

  it("a page that stops being scaled is clean again: 280x653 then 412x780 leaves no transform, size or --safe-* on the root", () => {
    const r = appAt(412, 780, { from: [280, 653] });
    expect(r.fit().k).toBe(1);
    expect(declared(r.body)).toEqual([]);
    expect(r.body.getAttribute("style")).toBeNull();
    expect(r.app["layoutModeNow"]).toBe("stacked");
  });

  it("the fit rule's window sizes are not drawn smaller: 654x230 and 320x480 are the floors themselves, at k 1", () => {
    for (const [w, h] of [
      [320, 480],
      [654, 230],
    ] as const) expect(fitWindow(w, h).k).toBe(1);
  });
});

// ---------------------------------------------------------------- PH38: one scale, applied once

/** Every .ts file under src, comments stripped. */
function sources(dir = srcDir): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push({ file: p, text: readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1") });
  }
  return out;
}

describe("PH38: one scale, applied once", () => {
  it.each([
    [280, 653],
    [640, 290],
  ] as const)("%ix%i: the page root carries scale(k) from its top left, sized to the layout window; #too-small is at scale 1", (w, h) => {
    const r = appAt(w, h);
    const f = fitWindow(w, h);
    const s = r.body.style;
    const m = /^scale\(([\d.]+)\)$/.exec(s["transform"] ?? "");
    expect(m, `transform was ${s["transform"]}`).not.toBeNull();
    expect(Math.abs(Number(m?.[1]) - f.k)).toBeLessThan(1e-6);
    expect(s["transform-origin"]).toBe("top left");
    expect(Math.abs(parseFloat(s["width"] ?? "") - f.width)).toBeLessThan(0.01);
    expect(Math.abs(parseFloat(s["height"] ?? "") - f.height)).toBeLessThan(0.01);
    expect(r.fit().k).toBeCloseTo(f.k, 9);
    // The too-small screen is not shown and is never itself transformed.
    expect(r.small.hidden).toBe(true);
    expect(declared(r.small)).toEqual([]);
    // Nothing else is scaled a second time.
    expect(declared(r.html).filter(([k]) => /transform|zoom/.test(k))).toEqual([]);
    const main = (r.app["root"] as { main: FakeEl }).main;
    for (const e of [main, (r.app["root"] as { canvas: FakeEl }).canvas, (r.app["root"] as { panel: FakeEl }).panel]) expect(declared(e).filter(([k]) => /transform|zoom/.test(k)), "no second scale on a child").toEqual([]);
  });

  it("the too-small screen is never scaled: at 240x560 and 200x150 the page root has no transform and k is 1", () => {
    for (const [w, h] of [
      [240, 560],
      [200, 150],
    ] as const) {
      const r = appAt(w, h);
      expect(r.small.hidden).toBe(false);
      expect(r.fit().k).toBe(1);
      expect(declared(r.body)).toEqual([]);
      expect(declared(r.small)).toEqual([]);
    }
  });

  it("the window's size is read in one place: one function reads innerWidth and innerHeight, and no other source does", () => {
    const reads = sources().flatMap(({ file, text }) => [...text.matchAll(/\binner(Width|Height)\b/g)].map((m) => ({ file, at: m.index ?? 0, what: m[0], text })));
    expect(reads.length, "the window is read somewhere").toBeGreaterThanOrEqual(2);
    expect(new Set(reads.map((r) => r.file)).size, "all in one file").toBe(1);
    // All the reads sit in one method body: no method signature between the first and the last.
    const text = reads[0]?.text ?? "";
    const first = Math.min(...reads.map((r) => r.at));
    const last = Math.max(...reads.map((r) => r.at));
    const between = text.slice(first, last);
    expect(between.match(/^\s{2}(private |public |protected )?[A-Za-z_]\w*\([^)]*\)[^;{]*\{\s*$/gm) ?? [], "no other method starts between the reads").toEqual([]);
    // And nothing else reads the viewport's size another way.
    for (const { file, text: t } of sources()) {
      expect(t, file).not.toMatch(/visualViewport/);
      expect(t, file).not.toMatch(/\bscreen\.(width|height|availWidth|availHeight)\b/);
      expect(t, file).not.toMatch(/documentElement\.(clientWidth|clientHeight)/);
    }
  });

  it("at run time every read of the window's size comes from the same function (resize, tap and swipe paths)", () => {
    const r = appAt(280, 653);
    const names = new Set<string>();
    const win = (globalThis as unknown as { window: Any }).window;
    for (const [key, value] of [
      ["innerWidth", 280],
      ["innerHeight", 653],
    ] as const)
      Object.defineProperty(win, key, {
        configurable: true,
        get: () => {
          const frames = (new Error().stack ?? "").split("\n").slice(2);
          names.add(/at (?:async )?([\w.$<>]+)/.exec(frames[0] ?? "")?.[1] ?? "?");
          return value;
        },
      });
    r.hh.call("onResize");
    r.hh.call("onResize");
    expect(names.size, [...names].join(", ")).toBe(1);
    expect([...names][0]).toMatch(/\w/);
  });

  it("styles.css has no vw or vh size left but the two variables that take the window; every other uses the layout window's size", () => {
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const uses = [...stripped.matchAll(/(-?\d*\.?\d+)\s*(vw|vh|dvh|dvw|svh|svw|lvh|lvw)\b/g)].map((m) => m[0]);
    expect(uses.sort()).toEqual(["100vh", "100vw"]);
    expect(stripped).toMatch(/--layout-w:\s*100vw/);
    expect(stripped).toMatch(/--layout-h:\s*100vh/);
    expect(stripped).toMatch(/var\(--layout-w\)/);
  });

  describe("every canvas's backing store is its CSS size times the pixel ratio times k", () => {
    function canvas(): { width: number; height: number; style: Record<string, string>; getContext: () => unknown } {
      const ctx = new Proxy({}, { get: (t, p) => (p in t ? (t as Any)[p as string] : p === "measureText" ? () => ({ width: 10 }) : () => undefined), set: (t, p, v) => ((t as Any)[p as string] = v, true) });
      return { width: 0, height: 0, style: {}, getContext: () => ctx };
    }

    it.each([
      [1, 1],
      [2, 0.875],
      [3, 0.8],
      [2, 0.978593],
      [1.5, 1],
    ] as const)("the field canvas at pixel ratio %s, k %s", (dpr, k) => {
      installFakeDom(320, 746);
      (window as unknown as Any)["devicePixelRatio"] = dpr;
      const cv = canvas();
      const a = new Animator(cv as never, () => ({ field: { left: 0, top: 56, width: 320, height: 500 } }) as Layout, () => TEMPLATES, () => ({}) as never, () => k);
      (a as unknown as { ctx(): unknown }).ctx();
      expect(Math.abs(cv.width - 320 * dpr * k)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(cv.height - 500 * dpr * k)).toBeLessThanOrEqual(0.5);
      // The CSS size stays the layout size: the transform does the drawing at k.
      expect(cv.style["width"]).toBe("320px");
      expect(cv.style["height"]).toBe("500px");
    });

    it.each([
      [1, 1],
      [2, 0.875],
      [3, 0.8],
    ] as const)("the main menu's field at pixel ratio %s, k %s", (dpr, k) => {
      installFakeDom(320, 746);
      (window as unknown as Any)["devicePixelRatio"] = dpr;
      const cv = canvas();
      try {
        // The clipboard's diagram (clipboard spec CL17): 300 px across, its 55.3 yards at 300 / 55.3 px a yard.
        new SplashLoop().run(cv as never, { s: 300 / 55.3, yards: 40 }, { markYards: 1.4, markMinPx: 14 }, null, true, undefined, "away", k);
      } catch {
        // Painting the field needs a real 2D context; the backing store is sized before any paint.
      }
      expect(cv.width).toBeGreaterThan(0);
      const cssW = parseFloat(cv.style["width"] ?? "");
      const cssH = parseFloat(cv.style["height"] ?? "");
      expect(Math.abs(cv.width - cssW * dpr * k)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(cv.height - cssH * dpr * k)).toBeLessThanOrEqual(0.5);
      expect(cssW).toBeCloseTo(300, 6);
    });

    it("the App hands the page's k to every canvas it sizes (the field, the menu field and the call board)", () => {
      const app = readFileSync(join(srcDir, "ui/app.ts"), "utf8");
      expect(app).toMatch(/new Animator\([^;]*\(\) => this\.pageK\(\)\)/);
      // The menu field takes k as an argument (pageScale; the upright portrait frame comes after it).
      expect(app).toMatch(/splashLoop\.run\([^;]*this\.pageK\(\)[,)]/);
      expect([...app.matchAll(/devicePixelRatio \|\| 1\) \* this\.pageK\(\)/g)].length, "the board's size and its paint").toBeGreaterThanOrEqual(2);
      for (const { file, text } of sources()) {
        const sized = [...text.matchAll(/\b\w+\.(width|height) = Math\.(round|max)[^;]*devicePixelRatio[^;]*;/g)];
        for (const m of sized) expect(m[0], `${file}: ${m[0]}`).toMatch(/pageK|pageScale|dpr/);
      }
    });
  });

  describe("a touch at window point (x, y) picks what a touch at layout point (x / k, y / k) picks", () => {
    interface MarkApp {
      r: Run;
      opened: string[];
      marks: { id: string; x: number; y: number }[];
      canvasTop: number;
      canvasLeft: number;
      k: number;
    }
    function marksAt(w: number, h: number): MarkApp {
      const r = appAt(w, h);
      const k = r.fit().k;
      const lay = r.app["layoutNow"] as Layout;
      const opened: string[] = [];
      const win = lay.field.height;
      const marks = [
        { id: "m1", x: 100, y: 60 },
        { id: "m2", x: 220, y: 110 },
        { id: "m3", x: 160, y: Math.min(win - 30, 220) },
      ];
      Object.assign(r.app, {
        animator: { cameraY: () => 0, redraw: () => undefined, shown: () => null, resume: () => undefined, pause: () => undefined, marks: () => marks, skip: () => undefined },
        phoneWin: { top: lay.field.top, bottom: lay.field.top + lay.field.height },
        openMarkCard: (id: string) => void opened.push(id),
        markCardHovered: true,
      });
      // The canvas as a browser reports it: in window px, so layout px times k from the page's corner.
      const cv = (r.app["root"] as { canvas: FakeEl }).canvas;
      cv.rect = { left: lay.field.left * k, top: lay.field.top * k, width: lay.field.width * k, height: lay.field.height * k, right: (lay.field.left + lay.field.width) * k, bottom: (lay.field.top + lay.field.height) * k };
      return { r, opened, marks, canvasTop: lay.field.top, canvasLeft: lay.field.left, k };
    }
    const tap = (m: MarkApp, x: number, y: number): void => void m.r.hh.call("onFieldTap", { button: 0, clientX: x, clientY: y });

    it.each([
      [280, 653],
      [640, 290],
      [256, 384],
      [524, 184],
    ] as const)("%ix%i: a mark tapped at its drawn center opens that player's card", (w, h) => {
      const m = marksAt(w, h);
      expect(m.k).toBeLessThan(1);
      for (const mark of m.marks) {
        m.opened.length = 0;
        // Drawn center: the mark's layout position on the canvas, times k, from the page's corner.
        tap(m, (m.canvasLeft + mark.x) * m.k, (m.canvasTop + mark.y) * m.k);
        expect(m.opened, `${mark.id} at ${w}x${h}`).toEqual([mark.id]);
      }
    });

    it("a few drawn pixels off a mark's center still hits it, and a tap on empty field opens nothing", () => {
      const m = marksAt(280, 653);
      const mark = m.marks[0] as { x: number; y: number };
      tap(m, (m.canvasLeft + mark.x) * m.k + 3, (m.canvasTop + mark.y) * m.k - 3);
      expect(m.opened).toEqual(["m1"]);
      m.opened.length = 0;
      tap(m, (m.canvasLeft + 20) * m.k, (m.canvasTop + 170) * m.k);
      expect(m.opened).toEqual([]);
    });

    it("a tap at the layout point's own number (not its drawn place) does not open the mark: the scale is divided out once, not zero or twice", () => {
      const m = marksAt(280, 653);
      const mark = m.marks[1] as { x: number; y: number };
      tap(m, m.canvasLeft + mark.x, m.canvasTop + mark.y);
      expect(m.opened).not.toContain("m2");
    });

    it("unscaled, a tap is untouched: at 412x780 a mark tapped at its place opens it", () => {
      const m = marksAt(412, 780);
      expect(m.k).toBe(1);
      const mark = m.marks[1] as { x: number; y: number };
      tap(m, m.canvasLeft + mark.x, m.canvasTop + mark.y);
      expect(m.opened).toEqual(["m2"]);
    });

    interface TileApp {
      r: Run;
      picks: string[];
      tiles: FakeEl[];
      k: number;
    }
    function tilesAt(w: number, h: number): TileApp {
      const r = appAt(w, h);
      const k = r.fit().k;
      const picks: string[] = [];
      const lay = r.app["layoutNow"] as Layout;
      const tiles = ["1", "2", "3", "4"].map((key, i) => {
        const b = new FakeEl("button");
        b.setAttribute("class", "row");
        b.setAttribute("data-key", key);
        b.setAttribute("data-i", String(i));
        // Layout px: a 2-column grid of 48 px tiles near the docked sheet; the browser reports them at k times that.
        const left = 12 + (i % 2) * 150;
        const top = lay.field.top + 300 + Math.floor(i / 2) * 54;
        const L = { left, top, width: 144, height: 48 };
        b.rect = { left: L.left * k, top: L.top * k, width: L.width * k, height: L.height * k, right: (L.left + L.width) * k, bottom: (L.top + L.height) * k };
        (b as unknown as Any)["closest"] = () => b;
        return b;
      });
      const group = new FakeEl("div");
      group.setAttribute("class", "rows tiles");
      group.append(...tiles);
      r.hh.panel.append(group);
      // What document.elementFromPoint reports in a browser: the element drawn under the viewport point.
      (globalThis as unknown as { document: Any }).document["elementFromPoint"] = (x: number, y: number) => tiles.find((t) => x >= t.rect.left && x < t.rect.right && y >= t.rect.top && y < t.rect.bottom) ?? null;
      Object.assign(r.app, { pick: (key: string) => void picks.push(key), updatePreview: () => undefined, renderStatus: () => undefined, markHighlight: () => undefined, animating: false });
      return { r, picks, tiles, k };
    }
    const ev = (x: number, y: number): unknown => ({ clientX: x, clientY: y, pointerType: "touch", button: 0, ctrlKey: false, metaKey: false, altKey: false });
    const center = (t: FakeEl): [number, number] => [(t.rect.left + t.rect.right) / 2, (t.rect.top + t.rect.bottom) / 2];

    it.each([
      [280, 653],
      [640, 290],
      [256, 384],
    ] as const)("%ix%i: a tile tapped at its drawn center is picked, each of four", (w, h) => {
      const t = tilesAt(w, h);
      expect(t.k).toBeLessThan(1);
      t.tiles.forEach((tile, i) => {
        t.picks.length = 0;
        const [x, y] = center(tile);
        t.r.hh.call("rowDown", ev(x, y));
        t.r.hh.call("rowUp", ev(x, y));
        expect(t.picks, `tile ${i + 1}`).toEqual([String(i + 1)]);
      });
    });

    it("a press on one tile and a release on another picks nothing (the scaled hit test is the same rule)", () => {
      const t = tilesAt(280, 653);
      const [x0, y0] = center(t.tiles[0] as FakeEl);
      const [x1, y1] = center(t.tiles[3] as FakeEl);
      t.r.hh.call("rowDown", ev(x0, y0));
      t.r.hh.call("rowUp", ev(x1, y1));
      expect(t.picks).toEqual([]);
    });
  });

  describe("with the same game state and measured heights, the fit at the scaled window equals the fit at its layout window", () => {
    /**
     * The calling screen built by phoneGamePanel on an App at (w, h), with every measured box given in
     * window px: layout px times `m` (the page's k, or 1 on a window that is its own layout window).
     */
    function fitted(w: number, h: number, o: { sheetH: number; lastH: { full: number; noWhy: number; first: number }; reason: number }): Any {
      const r = appAt(w, h);
      const m = r.fit().k;
      const lw = r.fit().width;
      const lh = r.fit().height;
      const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
      const panel = r.hh.panel;
      panel.replaceChildren(...els);
      panel.hidden = false;
      const box = (left: number, top: number, width: number, height: number): FakeEl["rect"] => ({ left: left * m, top: top * m, width: width * m, height: height * m, right: (left + width) * m, bottom: (top + height) * m });
      panel.rect = box(0, 0, lw, lh);
      const sheet = els.find((e) => e.has("phone-call")) as FakeEl;
      const sheetTop = lh - o.sheetH;
      (sheet as unknown as Any)["offsetHeight"] = o.sheetH;
      sheet.rect = box(0, sheetTop, lw, o.sheetH);
      const tiles = sheet.querySelector(".tiles") as FakeEl;
      (tiles as unknown as Any)["clientWidth"] = 296;
      const list = tiles.querySelectorAll("button").filter((b) => b.parentElement === tiles);
      const orig = tiles.querySelectorAll.bind(tiles);
      tiles.querySelectorAll = ((sel: string) => (sel.startsWith(":scope") ? list : orig(sel))) as never;
      list.forEach((b, i) => {
        b.rect = box(0, sheetTop + 40 + 56 * Math.floor(i / 2), 144, 55);
        const label = b.querySelector(".label");
        if (label !== null) Object.assign(label as unknown as Any, { scrollWidth: 50 + (i === 1 ? 120 : 0), clientWidth: 140 });
        const pers = b.querySelector(".tile-sub.personnel");
        if (pers !== null) Object.assign(pers as unknown as Any, { scrollWidth: 90 });
        const reason = b.querySelector(".tile-sub.reason");
        if (reason !== null) reason.rect = box(0, 0, 100, 18 * o.reason);
      });
      const last = els.find((e) => e.has("phone-last")) as FakeEl;
      Object.defineProperty(last, "dataset", { get: () => new Proxy({}, { get: (_t, k) => last.getAttribute(`data-${String(k)}`) ?? undefined, set: (_t, k, v) => (last.setAttribute(`data-${String(k)}`, String(v)), true) }) });
      last.getBoundingClientRect = () => {
        const f = last.getAttribute("data-form") ?? "full";
        const height = f === "full" ? o.lastH.full : f === "noWhy" ? o.lastH.noWhy : f === "first" ? o.lastH.first : 0;
        return box(0, 0, lw, height);
      };
      for (const p of last.querySelectorAll(".lp-result, .lp-why")) p.rect = box(0, 0, lw, 18);
      const tracker = els.find((e) => e.has("phone-tracker")) ?? null;
      if (tracker !== null) tracker.getBoundingClientRect = () => box(0, 0, lw, 28);
      const strip = els.find((e) => e.has("phone-strip")) as FakeEl;
      Object.assign(strip as unknown as Any, { scrollWidth: 0, clientWidth: 100 });
      Object.assign(r.app, { thisPlayH: undefined, tossFor: r.hh.game, callingState2: () => false });
      r.hh.call("fitPhone");
      return {
        phoneFit: r.app["phoneFit"],
        form: last.getAttribute("data-form"),
        hiddenClass: panel.has("phone-last-hidden"),
        trackerHidden: tracker?.hidden ?? null,
        wide: list.map((b) => b.has("wide")),
        reach: tiles.has("reach"),
        three: tiles.has("three"),
        noteOff: sheet.has("note-off"),
        geo: r.app["phoneGeo"] ?? r.app["shortGeo"],
      };
    }

    it("stacked: 280x653 equals 320x746.29 (the step, the Last play form, the tracker, the tile pairing, the reach step, the board rect)", () => {
      const lay = fitWindow(280, 653);
      const steps = new Set<unknown>();
      for (const sheetH of [150, 250, 330, 420, 520]) {
        for (const reason of [1, 3]) {
          const o = { sheetH, lastH: { full: 90, noWhy: 66, first: 44 }, reason };
          const scaled = fitted(280, 653, o);
          const plain = fitted(lay.width, lay.height, o);
          expect(scaled, `sheet ${sheetH}, reason lines ${reason}`).toEqual(plain);
          steps.add(JSON.stringify([(scaled["phoneFit"] as { step: number }).step, scaled["form"]]));
        }
      }
      expect(steps.size, "the cases reach more than one step").toBeGreaterThan(1);
    });

    it("stacked: 256x384 equals 320x480 and 320x460 equals 333.91x480", () => {
      for (const [w, h] of [
        [256, 384],
        [320, 460],
        [288, 560],
      ] as const) {
        const lay = fitWindow(w, h);
        for (const sheetH of [200, 330]) {
          const o = { sheetH, lastH: { full: 90, noWhy: 66, first: 44 }, reason: 2 };
          expect(fitted(w, h, o), `${w}x${h} sheet ${sheetH}`).toEqual(fitted(lay.width, lay.height, o));
        }
      }
    });

    it("short: 640x290 equals 654x296.34, and 568x270 equals 654x310.88 (the short fit, the form, the note line, the tile steps)", () => {
      const seen = new Set<string>();
      for (const [w, h] of [
        [640, 290],
        [568, 270],
        [524, 184],
      ] as const) {
        const lay = fitWindow(w, h);
        for (const sheetH of [90, 150, 210, 280]) {
          const o = { sheetH, lastH: { full: 80, noWhy: 60, first: 40 }, reason: 1 };
          const a = fitted(w, h, o);
          const b = fitted(lay.width, lay.height, o);
          expect(a, `${w}x${h} sheet ${sheetH}`).toEqual(b);
          seen.add(JSON.stringify((a["phoneFit"] as { step: number }).step));
        }
      }
      expect(seen.size, "the cases reach more than one short fit step").toBeGreaterThan(1);
    });
  });
});

// ---------------------------------------------------------------- PH39: safe areas under the scale

describe("PH39: safe areas under the scale", () => {
  it("280x653 with a 24 px top and 20 px bottom inset: each inset is counted once, in layout px, env() / k", () => {
    const ins: Insets = { top: 24, right: 0, bottom: 20, left: 0 };
    const r = appAt(280, 653, { insets: ins });
    const k = r.fit().k;
    expect(k).toBeCloseTo(0.875, 9);
    const lay = r.fit().insets;
    expect(lay.top).toBeCloseTo(24 / 0.875, 9);
    expect(lay.bottom).toBeCloseTo(20 / 0.875, 9);
    // The geometry takes the layout inset once: the band starts under it, the play bar ends above it.
    const geo = r.app["phoneGeo"] as ReturnType<typeof stackedGeometry>;
    expect(geo.insets).toEqual(lay);
    expect(geo.bandBottom).toBeCloseTo(24 / 0.875 + PHONE.bandPad + PHONE.bug, 9);
    // The CSS variables: env() over k, so padding that uses them is the same inset, drawn at k.
    for (const [side, px] of [
      ["top", 24],
      ["right", 0],
      ["bottom", 20],
      ["left", 0],
    ] as const) {
      const v = r.body.style[`--safe-${side}`] ?? "";
      const m = /^calc\(env\(safe-area-inset-(\w+), 0px\) \/ ([\d.]+)\)$/.exec(v);
      expect(m, `--safe-${side} was ${v}`).not.toBeNull();
      expect(m?.[1]).toBe(side);
      expect(Math.abs(Number(m?.[2]) - k)).toBeLessThan(1e-6);
      // In layout px that is px / k; drawn at k it is px again.
      expect((px / Number(m?.[2])) * k).toBeCloseTo(px, 6);
    }
    // Drawn at k: nothing sits inside an inset. The band's content starts at or below 24 window px, the bar ends at or above 633.
    expect(geo.bandBottom * k).toBeGreaterThanOrEqual(24);
    expect((geo.barTop + PHONE.barPad * 2 + PHONE.barButton) * k).toBeLessThanOrEqual(653 - 20 + 1e-6);
    expect(geo.height * k).toBeCloseTo(653, 6);
    const l = r.app["layoutNow"] as Layout;
    expect((l.field.top + l.field.height) * k, "the field ends above the bottom inset").toBeLessThanOrEqual(653 - 20 + 1e-6);
    expect(l.field.top * k, "the field starts below the top inset").toBeGreaterThanOrEqual(24);
  });

  it("640x290 with 30 px left and right insets: the field and side column sit inside them, drawn at k", () => {
    const ins: Insets = { top: 0, right: 30, bottom: 0, left: 30 };
    const r = appAt(640, 290, { insets: ins });
    const k = r.fit().k;
    expect(k).toBeCloseTo(580 / 654, 9);
    const lay = r.fit().insets;
    expect(lay.left).toBeCloseTo(30 / k, 9);
    expect(lay.right).toBeCloseTo(30 / k, 9);
    expect(r.fit().width - lay.left - lay.right).toBeGreaterThanOrEqual(654 - 1e-9);
    const geo = r.app["shortGeo"] as ReturnType<typeof shortGeometry>;
    expect(geo.insets).toEqual(lay);
    expect(geo.column.left * k, "the field column starts inside the left inset").toBeGreaterThanOrEqual(30 - 1e-6);
    expect((geo.side.left + geo.side.width) * k, "the side column ends inside the right inset").toBeLessThanOrEqual(640 - 30 + 1e-6);
    for (const side of ["left", "right"] as const) {
      const m = /\/ ([\d.]+)\)$/.exec(r.body.style[`--safe-${side}`] ?? "");
      expect(Math.abs(Number(m?.[1]) - k)).toBeLessThan(1e-6);
    }
  });

  it("the inset probe reads env() itself, in window px: it sits on the document root, outside the scaled page root, where --safe-* is still env()", () => {
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = /\.safe-probe\s*\{([^}]*)\}/.exec(stripped);
    expect(rule, "the probe's rule").not.toBeNull();
    // Its padding is the --safe-* values (or env() itself). Those are env() on :root, and the scale divides them only on the page root.
    expect(rule?.[1] ?? "").toMatch(/padding:[^;]*(var\(--safe-top\)|env\(safe-area-inset-top)/);
    for (const side of ["top", "right", "bottom", "left"]) expect(stripped).toContain(`--safe-${side}: env(safe-area-inset-${side}, 0px);`);
    const app = readFileSync(join(srcDir, "ui/app.ts"), "utf8");
    expect(app).toMatch(/document\.documentElement\.append\(this\.insetProbe\)/);
    // Scaled, the divided variables are on body only: html (the probe's ancestor) keeps env().
    const r = appAt(280, 653, { insets: { top: 24, right: 0, bottom: 20, left: 0 } });
    expect(declared(r.html).filter(([k]) => k.startsWith("--safe"))).toEqual([]);
    expect(r.body.style["--safe-top"]).toMatch(/env\(safe-area-inset-top/);
    expect(readInsets({ paddingTop: "24px", paddingRight: "0px", paddingBottom: "20px", paddingLeft: "0px" })).toEqual({ top: 24, right: 0, bottom: 20, left: 0 });
  });

  it("through the App the probe's window-px insets are what k is computed from: a 24 px top inset moves k at 280x653 only through the usable height", () => {
    const plain = appAt(320, 460);
    const withTop = appAt(320, 460, { insets: { top: 24, right: 0, bottom: 0, left: 0 } });
    expect(plain.fit().k).toBeCloseTo(460 / 480, 9);
    expect(withTop.fit().k).toBeCloseTo(436 / 480, 9);
  });
});

// ---------------------------------------------------------------- PH40: the last floor and its copy

describe("PH40: the last floor and its copy", () => {
  it("FIT_SCALE_MIN is 0.8, one constant: defined once, and no other 0.8 gates the fit", () => {
    expect(FIT_SCALE_MIN).toBe(0.8);
    const defs = sources().filter(({ text }) => /\bFIT_SCALE_MIN\s*=\s*[\d.]+/.test(text));
    expect(defs.length).toBe(1);
    // Used by fitWindow: a window whose k is just under the constant is too small, and one at it plays.
    expect(fitWindow(FIT_SCALE_MIN * 320, 480).mode).toBe("stacked");
    expect(fitWindow(FIT_SCALE_MIN * 320 - 0.01, 480).mode).toBe("tooSmall");
    expect(fitWindow(320, FIT_SCALE_MIN * 480).mode).toBe("stacked");
    expect(fitWindow(320, FIT_SCALE_MIN * 480 - 0.01).mode).toBe("tooSmall");
  });

  it.each([
    [256, 384, "stacked"],
    [524, 184, "short"],
  ] as const)("%ix%i plays %s at k 0.8, with no too-small screen", (w, h, mode) => {
    expect(layoutMode(w, h)).toBe("tooSmall");
    const f = fitWindow(w, h);
    expect(f.mode).toBe(mode);
    expect(f.k).toBeCloseTo(0.8, 12);
    const r = appAt(w, h);
    expect(r.app["layoutModeNow"]).toBe(mode);
    expect(r.small.hidden).toBe(true);
    expect(r.fit().k).toBeCloseTo(0.8, 12);
  });

  it.each([
    [255, 384],
    [256, 383],
    [523, 300],
    [600, 183],
  ] as const)("%ix%i is too small: k is 1, the screen shows, and no phone class is set", (w, h) => {
    const f = fitWindow(w, h);
    expect(f.mode).toBe("tooSmall");
    expect(f.k).toBe(1);
    const r = appAt(w, h);
    expect(r.app["layoutModeNow"]).toBe("tooSmall");
    expect(r.small.hidden).toBe(false);
    expect(r.html.has("layout-stacked")).toBe(false);
    expect(r.html.has("layout-short")).toBe(false);
    expect(declared(r.body), "the too-small screen has no scale").toEqual([]);
    expect(declared(r.small)).toEqual([]);
  });

  it("the edges one pixel either side, upright and sideways, on both axes", () => {
    const mode = (w: number, h: number): string => fitWindow(w, h).mode;
    expect(mode(256, 384)).toBe("stacked");
    expect(mode(255, 384)).toBe("tooSmall");
    expect(mode(256, 383)).toBe("tooSmall");
    expect(mode(257, 385)).toBe("stacked");
    expect(mode(524, 184)).toBe("short");
    expect(mode(523, 184)).toBe("tooSmall");
    expect(mode(524, 183)).toBe("tooSmall");
    expect(mode(523, 300)).toBe("tooSmall");
    expect(mode(600, 183)).toBe("tooSmall");
    expect(mode(600, 184)).toBe("short");
  });

  it.each([
    [240, 560, TURN_COPY],
    [500, 300, TURN_COPY],
    [523, 300, TURN_COPY],
    [300, 300, LARGER_COPY],
    [200, 150, LARGER_COPY],
  ] as const)("%ix%i shows exactly: %s", (w, h, copy) => {
    const r = appAt(w, h);
    expect(r.small.hidden).toBe(false);
    expect(r.words()).toBe(copy);
  });

  it("the copy follows whether the turned window would play (width and height swapped, insets left out), also for windows where neither plays", () => {
    // 255x384 turned is 384x255: sideways, k = 384/654 under 0.8, so turning does not help.
    expect(appAt(255, 384).words()).toBe(LARGER_COPY);
    // 600x183 turned is 183x600: upright, k = 183/320 under 0.8.
    expect(appAt(600, 183).words()).toBe(LARGER_COPY);
    // 560x240 would play, so 240x560 asks for the turn; a window already playing never shows words at all.
    expect(appAt(240, 560).words()).toBe(TURN_COPY);
    expect(appAt(412, 780).small.hidden).toBe(true);
  });

  it("the turned window's insets are left out: 300x500 turned plays at k 0.9375 whatever insets the real window has", () => {
    const r = appAt(500, 300, { insets: { top: 0, right: 0, bottom: 50, left: 0 } });
    expect(r.small.hidden).toBe(false);
    expect(r.words()).toBe(TURN_COPY);
  });

  it("the copy sweeps with the window: dragging from 300x300 to 500x300 and back changes the words, never the screen's scale", () => {
    const a = appAt(500, 300, { from: [300, 300] });
    expect(a.words()).toBe(TURN_COPY);
    const b = appAt(300, 300, { from: [500, 300] });
    expect(b.words()).toBe(LARGER_COPY);
    expect(declared(b.body)).toEqual([]);
  });
});

beforeEach(() => {
  // Each test builds its own fake DOM; nothing carries over.
  delete (globalThis as Any)["getComputedStyle"];
});

void PHONE_MIN_S;
