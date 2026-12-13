// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 3: the short (sideways) game screens.
// Engineer's focused tests for the pure geometry and fit steps; the acceptance tests are test-writer's.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { cameraAt, COLUMN_YARDS, followCamera, layoutFor, layoutMode, NO_INSETS, PHONE_MIN_S, shortScale, type Insets } from "../src/ui/layout";
import { openMenu, rows as menuRows, type MenuState } from "../src/ui/menu";
import { PHONE, shortFit, shortGeometry, shortLastForm, shortLayout, STRIP_FIT_MORE, STRIP_FIT_STEPS } from "../src/ui/phone";
import { timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { PUNT_RETURNED, RUN } from "./fixtures";
import { simGames } from "./sim-games";

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
type Any = Record<string, unknown>;

/** The spec's sideways test sizes, after insets. */
const SIDEWAYS: readonly (readonly [number, number])[] = [
  [656, 300],
  [667, 330],
  [750, 360],
  [800, 280],
  [860, 330],
];

describe("short geometry (Layout, Short)", () => {
  it.each(SIDEWAYS)("%ix%i: short mode; s by the spec formula with the floor and the 40-yard raise; the group fits the window", (w, h) => {
    expect(layoutMode(w, h)).toBe("short");
    const geo = shortGeometry(w, h, NO_INSETS);
    const side = Math.min(420, Math.max(320, 0.42 * w));
    const widthTerm = (w - side - 16) / COLUMN_YARDS;
    const plain = Math.min(h / 50, widthTerm);
    const want = plain < PHONE_MIN_S && h >= 230 ? Math.min(PHONE_MIN_S, widthTerm) : plain;
    expect(geo.s).toBeCloseTo(want, 10);
    expect(geo.s).toBeGreaterThanOrEqual(PHONE_MIN_S - 1e-9);
    expect(geo.side.width).toBeCloseTo(side, 10);
    expect(geo.column.width).toBe(Math.floor(COLUMN_YARDS * geo.s));
    expect(geo.side.left).toBe(geo.column.left + geo.column.width + 16);
    expect(geo.column.left).toBeGreaterThanOrEqual(0);
    expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(w + 1e-9);
    // At least 50 yards, or at least 40 where the raise applies.
    const yards = h / geo.s;
    expect(yards).toBeGreaterThanOrEqual(plain < PHONE_MIN_S ? 40 : 50 - 1e-9);
    const l = shortLayout(geo, TEMPLATES.field);
    expect(l.s).toBe(geo.s);
    expect(l.view).toBeUndefined();
    expect(l.markPx).toBe(14);
    expect(l.field.height).toBe(h);
  });

  it("800x280 is the raise: s 5.75 and 48.7 yards", () => {
    const geo = shortGeometry(800, 280, NO_INSETS);
    expect(geo.s).toBe(PHONE_MIN_S);
    expect(280 / geo.s).toBeCloseTo(48.7, 1);
  });

  it("height-bound: the leftover width centers the group", () => {
    const geo = shortGeometry(1000, 500, NO_INSETS);
    expect(geo.s).toBeCloseTo(10, 10);
    const group = geo.column.width + 16 + geo.side.width;
    expect(geo.column.left).toBe(Math.floor((1000 - group) / 2));
  });

  it("the side insets come off before anything is placed (PH19); the top and bottom insets bound the field", () => {
    const ins: Insets = { top: 0, right: 47, bottom: 21, left: 47 };
    const geo = shortGeometry(844, 390, ins);
    expect(geo.s).toBeCloseTo(shortScale(750, 369), 10);
    expect(geo.column.left).toBeGreaterThanOrEqual(47);
    expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(844 - 47 + 1e-9);
    expect(geo.field).toEqual({ top: 0, bottom: 369 });
    expect(geo.bandBottom).toBe(56);
    expect(geo.stripBottom).toBe(100);
  });

  it("the bug's padding is 8 px in a side column under 360, else 12", () => {
    expect(shortGeometry(667, 330, NO_INSETS).bugPad).toBe(8);
    expect(shortGeometry(900, 500, NO_INSETS).bugPad).toBe(12);
  });
});

describe("short fit steps, in order, stopping at the first that fits", () => {
  const sheet = (base: number) => (note: boolean, compact: boolean): number => base - (note ? 0 : 21) - (compact ? 16 : 0);
  it("each step in turn", () => {
    expect(shortFit({ room: 300, lastPlay: "first", last: 60, sheet: sheet(240) })).toEqual({ step: 0, lastPlay: "first", note: true, compact: false });
    expect(shortFit({ room: 250, lastPlay: "first", last: 60, sheet: sheet(240) })).toEqual({ step: 1, lastPlay: "hidden", note: true, compact: false });
    expect(shortFit({ room: 220, lastPlay: "first", last: 60, sheet: sheet(240) })).toEqual({ step: 2, lastPlay: "hidden", note: false, compact: false });
    expect(shortFit({ room: 205, lastPlay: "first", last: 60, sheet: sheet(240) })).toEqual({ step: 3, lastPlay: "hidden", note: false, compact: true });
    expect(shortFit({ room: 100, lastPlay: "first", last: 60, sheet: sheet(240) })).toEqual({ step: 4, lastPlay: "hidden", note: false, compact: true });
  });

  it("the Last play line: the largest form in two lines; state 2 the first sentence; never cut", () => {
    expect(PHONE.shortLastLines).toBe(2);
    expect(shortLastForm({ full: 2, noWhy: 1, first: 1 }, false)).toBe("full");
    expect(shortLastForm({ full: 4, noWhy: 2, first: 1 }, false)).toBe("noWhy");
    expect(shortLastForm({ full: 4, noWhy: 3, first: 2 }, false)).toBe("first");
    expect(shortLastForm({ full: 5, noWhy: 4, first: 3 }, false)).toBe("first");
    expect(shortLastForm({ full: 1, noWhy: 1, first: 1 }, true)).toBe("first");
  });
});

describe("the App in short mode", () => {
  function resized(w: number, h: number): Record<string, unknown> {
    installFakeDom(w, h);
    const html = new FakeEl("html");
    (globalThis as Record<string, unknown>)["document"] = { ...(globalThis as unknown as { document: object }).document, documentElement: html };
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const app = hh.app as unknown as Record<string, unknown>;
    const small = new FakeEl("div");
    small.append(new FakeEl("p"));
    Object.assign(app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 } });
    (app["root"] as Record<string, unknown>)["small"] = small;
    hh.call("onResize");
    return { app, html, small, bar: (app["root"] as { topBar: FakeEl }).topBar };
  }

  it.each(SIDEWAYS)("%ix%i: no too-small screen; both phone classes; the bug's band over the side column", (w, h) => {
    const r = resized(w, h);
    const app = r["app"] as Record<string, unknown>;
    expect(app["layoutModeNow"]).toBe("short");
    expect((r["small"] as FakeEl).hidden).toBe(true);
    expect((app["layoutNow"] as { tooSmall: boolean }).tooSmall).toBe(false);
    expect((r["html"] as FakeEl).has("layout-stacked")).toBe(true);
    expect((r["html"] as FakeEl).has("layout-short")).toBe(true);
    const geo = shortGeometry(w, h, NO_INSETS);
    expect((r["bar"] as FakeEl).style["left"]).toBe(`${geo.side.left}px`);
    expect((r["bar"] as FakeEl).style["width"]).toBe(`${geo.side.width}px`);
  });

  it("the field's window is the whole column on the calling and the play screen (one field, PH7)", () => {
    const r = resized(750, 360);
    const app = r["app"] as Record<string, unknown> & { phoneTarget(): unknown };
    const geo = shortGeometry(750, 360, NO_INSETS);
    Object.assign(app, { phoneFit: { step: 0, tracker: false, lastPlay: "first", board: geo.field } });
    for (const screen of ["calling", "play"] as const) {
      app["phoneScreen"] = screen;
      expect((app["phoneTarget"] as () => unknown).call(app)).toEqual(geo.field);
    }
  });
});

// ---------------------------------------------------------------- review fixes and rulings R8 to R12

/** A short App with a calling menu up (not rendered), its animator stubbed, as the App's own fields would be. */
function shortApp(w: number, h: number, o: { inputMode?: "touch" | "mouse"; reduced?: boolean } = {}): { hh: ReturnType<typeof appHarness>; app: Any } {
  installFakeDom(w, h);
  const doc = (globalThis as unknown as { document: Any }).document;
  doc["documentElement"] = new FakeEl("html");
  (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
  let found: { g: ReturnType<typeof simGames>[number]; req: Extract<DecisionRequest, { kind: "offenseCall" }>; events: GameEvent[] } | null = null;
  for (const g of simGames(6)) {
    const events: GameEvent[] = [];
    for (const m of g.sent) {
      if (m.t !== "step" || found !== null) continue;
      events.push(...m.events);
      if (m.request?.kind === "offenseCall" && m.request.state?.phase === "scrimmage" && events.some((e) => e.t === "play")) found = { g, req: m.request, events: [...events] };
    }
    if (found !== null) break;
  }
  if (found === null) throw new Error("no scrimmage request");
  const hh = appHarness({ matchup: found.g.matchup, human: found.g.human, events: found.events, settings: { reducedMotion: o.reduced === true ? "on" : "off" } });
  const app = hh.app as unknown as Any;
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  (app["root"] as Any)["small"] = small;
  Object.assign(app, {
    insetProbe: {},
    render: () => undefined,
    reducedQuery: { matches: o.reduced === true },
    clicks: new ClickPicker<unknown>(),
    heldKey: null,
    pressed: null,
    trackerShown: null,
    bugShown: null,
    menuEnter: null,
    touchHintSeen: true,
    inputMode: o.inputMode ?? "touch",
    phoneTween: null,
    phoneWin: null,
    phoneScreen: null,
    routeFadeAt: null,
    callingAt: -1e9,
    railPlay: null,
    railKey: "",
    thisPlayKey: "",
    status: "",
    working: false,
    storageWarning: null,
    flights: { get: () => null, start: () => undefined },
    client: { send: () => undefined },
    animator: { cameraY: () => 0, rawCamera: () => 0, redraw: () => undefined, relayout: () => undefined, shown: () => null, marks: () => [], skip: () => undefined },
  });
  const st = found.req.state as NonNullable<DecisionRequest["state"]>;
  hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
  hh.game["request"] = found.req;
  hh.game["menu"] = openMenu(found.req);
  hh.game["framePossession"] = st.possession;
  hh.call("onResize");
  return { hh, app };
}

describe("R10: the Last play line steps down through its smaller forms before it hides", () => {
  const sheet = (note: boolean, compact: boolean): number => 240 - (note ? 0 : 21) - (compact ? 16 : 0);
  const smaller = [
    { form: "noWhy" as const, height: 60 },
    { form: "first" as const, height: 40 },
  ];
  it("full, then the result alone, then the first sentence, then hidden; one form at a time", () => {
    expect(shortFit({ room: 330, lastPlay: "full", last: 90, smaller, sheet })).toEqual({ step: 0, lastPlay: "full", note: true, compact: false });
    expect(shortFit({ room: 300, lastPlay: "full", last: 90, smaller, sheet })).toEqual({ step: 0, lastPlay: "noWhy", note: true, compact: false });
    expect(shortFit({ room: 280, lastPlay: "full", last: 90, smaller, sheet })).toEqual({ step: 0, lastPlay: "first", note: true, compact: false });
    expect(shortFit({ room: 279, lastPlay: "full", last: 90, smaller, sheet })).toEqual({ step: 1, lastPlay: "hidden", note: true, compact: false });
  });
  it("a line already at its first sentence (state 2) has nothing smaller and goes straight to hidden", () => {
    expect(shortFit({ room: 279, lastPlay: "first", last: 40, sheet })).toMatchObject({ step: 1, lastPlay: "hidden" });
  });
});

describe("review FLAG 1: the breadcrumb cell never grows when a status shows (PH10)", () => {
  it("the cell holds every status it can show on this menu, unseen: Working..., and by keyboard each off row's reason", () => {
    const r = shortApp(750, 360, { inputMode: "mouse" });
    const els = r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]);
    const cell = els.flatMap((e) => [e, ...e.all()]).find((e) => e.has("crumb-cell")) as FakeEl;
    const cands = cell.querySelectorAll(".crumb-cand").map((c) => c.textContent);
    expect(cands).toContain("Working...");
    const statusNow = r.hh.call<string>("statusText");
    if (statusNow !== "") expect(cands).toContain(statusNow);
    for (const c of cell.querySelectorAll(".crumb-cand")) expect(c.getAttribute("aria-hidden")).toBe("true");
  });
  it("R13: single parts only, never a join; the storage warning always counts", () => {
    const r = shortApp(750, 360);
    r.app["status"] = "Animation speed: 2x";
    const texts = r.hh.call<string[]>("crumbStatusTexts", r.hh.game, r.hh.game["menu"]);
    expect(texts).toContain("Animation speed: 2x");
    expect(texts).toContain("This game can't be saved in this browser window.");
    expect(texts.filter((t) => /Working\.\.\. ./.test(t) || / This game can't/.test(t))).toEqual([]);
  });
  it("CSS: the candidates take space only once the note line is hidden, and never show", () => {
    expect(css).toMatch(/\.crumb-cell > \.crumb-cand \{\s*display: none;/);
    expect(css).toMatch(/\.phone-call\.note-off \.crumb-cell > \.crumb-cand \{\s*display: block;/);
    expect(css).toMatch(/\.crumb-cell > \.crumb-status,\s*\.crumb-cell > \.crumb-cand \{[^}]*visibility: hidden/);
  });
});

describe("review FLAG 2: a turn recomputes the saved whistle frame's camera (PH20)", () => {
  it("restoreLast after relayout draws the whistle frame at followCamera for the new view", () => {
    installFakeDom(750, 360);
    const templates = TEMPLATES;
    const ctx: TimelineCtx = { presetPackage: { goalLine: "goalLine" }, endZoneYards: 10, numbers: {}, motion: MOTION };
    const tl = timeline({ event: RUN, runoffSeconds: 0 }, templates, ctx);
    let layout = layoutFor(390, 660, templates.field);
    const canvas = { width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement;
    const a = new Animator(canvas, () => layout, () => templates, () => ({}) as FrameOpts);
    const scene = { los: tl.los, firstDown: tl.firstDown, bottomName: "A", topName: "B", endZoneYards: 10 } as FieldScene;
    (a as unknown as Any)["last"] = { tl, scene, t: tl.total, camera: -999 };
    layout = shortLayout(shortGeometry(750, 360, NO_INSETS), templates.field);
    a.relayout();
    a.idle(scene, true, false);
    a.restoreLast(scene);
    expect(a.rawCamera()).toBeCloseTo(followCamera(tl, tl.total, layout.visibleYards, templates.field.losFromTop, templates.field.panEdgeYards), 9);
  });
});

describe("review minor: a press ends with any release, on the element or off it", () => {
  it("a mouse press released off the Last play line leaves nothing pressed: a later release on it opens nothing", () => {
    const r = shortApp(750, 360);
    const win = (globalThis as unknown as { window: Any }).window;
    const heard: { type: string; fn: () => void; signal: AbortSignal }[] = [];
    win["addEventListener"] = (type: string, fn: () => void, o: { signal: AbortSignal }) => heard.push({ type, fn, signal: o.signal });
    let opened = 0;
    Object.assign(r.app, { openLastPlaySheet: () => void opened++ });
    const sec = r.hh.call<FakeEl>("phoneLastPlay", r.hh.game);
    sec.rect = { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 };
    sec.fire("pointerdown", { button: 0 });
    // Released off the line: the element hears nothing, the window does.
    for (const l of heard.filter((x) => x.type === "pointerup" && !x.signal.aborted)) l.fn();
    expect(heard.every((x) => x.signal.aborted)).toBe(true);
    sec.fire("pointerup", { button: 0, clientX: 10, clientY: 10 });
    expect(opened).toBe(0);
    // A press and a release on it still opens it.
    sec.fire("pointerdown", { button: 0 });
    sec.fire("pointerup", { button: 0, clientX: 10, clientY: 10 });
    expect(opened).toBe(1);
  });
});

describe("R8: the strip's steps 4 and 5", () => {
  it("run after R2's three, in order: the side padding to 8 px plus the insets, then the strip at 100% text", () => {
    expect([...STRIP_FIT_STEPS, ...STRIP_FIT_MORE]).toEqual(["strip-fit-1", "strip-fit-2", "strip-fit-3", "strip-fit-4", "strip-fit-5"]);
    expect(css).toMatch(/\.phone-strip\.strip-fit-4 \{\s*padding: 0 calc\(var\(--safe-right\) \+ 8px\) 0 calc\(var\(--safe-left\) \+ 8px\);/);
    expect(css).toMatch(/\.phone-strip\.strip-fit-5 \.sit-dd,\s*\.phone-strip\.strip-fit-5 \.sit-dd-old,\s*\.phone-strip\.strip-fit-5 \.sit-yard \{\s*font-size: calc\(22px \* min\(var\(--text-scale\), 1\)\);/);
    expect(css).toMatch(/\.phone-strip\.strip-fit-5 \.strip-btn \{\s*font-size: calc\(15px \* min\(var\(--text-scale\), 1\)\);/);
    // Neither step hides anything, and both buttons keep their 44 px targets (no min-size in them).
    for (const m of css.matchAll(/\.phone-strip\.strip-fit-[45][^{]*\{([^}]*)\}/g)) expect(m[1]).not.toMatch(/display: none|visibility: hidden|min-(width|height)/);
  });
});

describe("R9: the Last play sheet in short mode", () => {
  it("spans the usable width under the bug's band; content in the field column's width on the left, the rows in the side column's on the right", () => {
    const r = shortApp(750, 360);
    r.app["stack"] = [{ id: "game" }, { id: "details" }];
    Object.assign(r.app, { markCard: null, sheetShown: null, screenShown: null, placement: null });
    const geo = shortGeometry(750, 360, NO_INSETS);
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    panel.replaceChildren(...r.hh.call<FakeEl[]>("panelContent"));
    r.hh.call("placeOverlays");
    expect(panel.style["left"]).toBe("0px");
    expect(panel.style["width"]).toBe("750px");
    expect(panel.style["top"]).toBe(`${geo.bandBottom}px`);
    expect(panel.has("short-split")).toBe(true);
    expect(panel.style["--split-left"]).toBe(`${geo.column.left}px`);
    expect(panel.style["--split-content-w"]).toBe(`${geo.column.width}px`);
    expect(panel.style["--split-rows-w"]).toBe(`${geo.side.width}px`);
    const [content, rows] = panel.elements;
    expect(content?.has("split-content")).toBe(true);
    expect(content?.querySelector("h1")).not.toBeNull();
    expect(content?.querySelector(".rows")).toBeNull();
    expect(rows?.has("split-rows")).toBe(true);
    expect(rows?.querySelector(".rows")).not.toBeNull();
    expect(css).toMatch(/html\.layout-short \.panel\.phone-sheet\.short-split \{[^}]*column-gap: 16px;/);
    expect(css).toMatch(/html\.layout-short \.short-split > \.split-rows \{[^}]*justify-content: flex-end;/);
    expect(css).toMatch(/html\.layout-short \.short-split > \.split-content \{[^}]*overflow-y: auto;/);
  });
  it("pause stays over the side column", () => {
    const r = shortApp(750, 360);
    r.app["stack"] = [{ id: "game" }, { id: "pause" }];
    Object.assign(r.app, { markCard: null, sheetShown: null, screenShown: null, placement: null });
    const geo = shortGeometry(750, 360, NO_INSETS);
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    r.hh.call("placeOverlays");
    expect(panel.style["left"]).toBe(`${geo.side.left}px`);
    expect(panel.style["width"]).toBe(`${geo.side.width}px`);
    expect(panel.has("short-split")).toBe(false);
  });
});

describe("R11: the This play lines and the play bar fade in together from the snap's first frame", () => {
  let now = 5000;
  beforeEach(() => {
    now = 5000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());
  it.each([
    [750, 360],
    [390, 660],
  ])("%ix%i: both get the same fade on the first frame, a rebuild during it resumes it, and none after it", (w, h) => {
    const r = shortApp(w, h);
    r.app["animating"] = true;
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    const parts = (): { lines: FakeEl; bar: FakeEl } => ({ lines: rail.querySelector(".phone-this-play") as FakeEl, bar: rail.querySelector(".play-bar") as FakeEl });
    r.hh.call("renderPhoneRail");
    let p = parts();
    for (const el of [p.lines, p.bar]) {
      expect(el.has("screen-fade")).toBe(true);
      expect(el.style["--since"]).toBe("0ms");
    }
    now += 100;
    r.hh.call("renderPhoneRail");
    p = parts();
    expect(p.bar.style["--since"]).toBe("100ms");
    expect(p.lines.style["--since"]).toBe("100ms");
    now += DUR.screen;
    r.hh.call("renderPhoneRail");
    p = parts();
    expect(p.bar.has("screen-fade")).toBe(false);
    expect(css).toMatch(/\.screen-fade \{\s*animation: fade-in var\(--dur-screen\) var\(--ease-out\) calc\(-1 \* var\(--since\)\) both;/);
  });
  it("reduced motion cuts: no fade", () => {
    const r = shortApp(750, 360, { reduced: true });
    r.app["animating"] = true;
    r.hh.call("renderPhoneRail");
    const rail = (r.app["root"] as { rail: FakeEl }).rail;
    expect(rail.querySelector(".play-bar")?.has("screen-fade")).toBe(false);
  });
});

describe("test-writer note: in short the calling screen's field window is the whole column, fit or no fit", () => {
  it("phoneTarget on the calling screen with no phoneFit yet is the column", () => {
    const r = shortApp(750, 360);
    Object.assign(r.app, { phoneFit: null, phoneScreen: "calling" });
    expect(r.hh.call("phoneTarget")).toEqual(shortGeometry(750, 360, NO_INSETS).field);
  });
});

describe("R12: in short the camera doesn't change at the snap or the return", () => {
  const G = globalThis as unknown as Any;
  /** A frame every 16 ms on the fake clock (after shortApp, whose fake DOM stubs the frames out). */
  const frames = (): void => {
    G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
    G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  });
  afterEach(() => vi.useRealTimers());
  const personnel = JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/engine/personnel.json"), "utf8")) as { presetPackage: Record<string, string> };
  const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion: MOTION };
  const cases: readonly (readonly [string, PlayEvent, Team])[] = [
    ["a scrimmage play", RUN, "home"],
    ["a punt", PUNT_RETURNED, "home"],
    ["a punt you receive", PUNT_RETURNED, "away"],
  ];
  for (const [w, h] of [
    [656, 300],
    [750, 360],
    [860, 330],
  ] as const)
    for (const [name, ev, human] of cases)
      it(`${w}x${h}, ${name}: the board's camera is the play's at the snap and at the return, and the line of scrimmage is in the field`, async () => {
        const r = shortApp(w, h);
        frames();
        r.hh.game["human"] = human;
        r.hh.game["framePossession"] = "home";
        const tl: Timeline = timeline({ event: ev, runoffSeconds: 0, human: human === "home" ? "offense" : "defense", ownStart: "lined" }, TEMPLATES, ctx);
        const scene: FieldScene = { los: tl.los, firstDown: tl.firstDown, bottomName: "A", topName: "B", endZoneYards: 10 };
        G["window"] = { ...(G["window"] as Any), devicePixelRatio: 1 };
        const canvas = { width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement;
        const a = new Animator(canvas, () => r.app["layoutNow"] as ReturnType<typeof layoutFor>, () => TEMPLATES, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 }) as unknown as FrameOpts);
        a.cameraOverride = () => r.hh.call<number | null>("phoneCamera");
        r.app["animator"] = a;
        const l = r.app["layoutNow"] as ReturnType<typeof layoutFor>;
        const inField = (cam: number): void => {
          const y = (cam - tl.los) * l.s;
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(l.field.height);
        };
        // The calling screen's board shows the call's lineup at the set (fitShort has run: the board is the column).
        r.app["phoneFit"] = { step: 0, tracker: false, lastPlay: "first", board: shortGeometry(w, h, NO_INSETS).field };
        r.app["animating"] = false;
        r.hh.call("placePhoneField");
        a.still(tl, scene, 0);
        const board = a.cameraY();
        expect(board).toBeCloseTo(cameraAt(tl.los, l.field.height / l.s, TEMPLATES.field.losFromTop), 9);
        inField(board);
        // The snap: the play screen, the play's first frame, and every frame of the set.
        r.app["animating"] = true;
        const done = a.play(tl, scene, { speed: "1x", reducedMotion: false, onClock: () => undefined });
        r.hh.call("placePhoneField");
        expect(r.app["phoneTween"]).toBeNull();
        expect(a.cameraY()).toBe(board);
        for (let t = 0; t < tl.snapAt; t += 16) {
          await vi.advanceTimersByTimeAsync(16);
          if ((a as unknown as { t: number }).t >= tl.snapAt) break;
          expect(a.cameraY()).toBe(board);
        }
        let guard = 0;
        while (a.playing && guard++ < 4000) await vi.advanceTimersByTimeAsync(50);
        await done;
        // The play's last frame, then the return: the same camera.
        const end = a.cameraY();
        r.app["animating"] = false;
        r.hh.call("placePhoneField");
        expect(r.app["phoneScreen"]).toBe("calling");
        expect(r.app["phoneTween"]).toBeNull();
        expect(a.cameraY()).toBe(end);
      });
});

// ---------------------------------------------------------------- re-review fixes

describe("re-review 1: a status that arrives with no rebuild is a candidate, and any other never paints past the cell", () => {
  it("the cell holds room for S's speeds, the copy results, a refused pick, the failed-save warning, and R's replay-off line under reduced motion", () => {
    const r = shortApp(750, 360, { reduced: true });
    const texts = r.hh.call<string[]>("crumbStatusTexts", r.hh.game, r.hh.game["menu"]);
    for (const t of ["Working...", "Animation speed: 1x", "Animation speed: 2x", "Animation speed: skip", "Copied.", "Couldn't copy: the browser blocked the clipboard.", "That call isn't allowed now.", "This game can't be saved in this browser window."]) expect(texts).toContain(t);
    expect(texts.some((t) => /^Replay is off with reduced motion/.test(t))).toBe(true);
    const full = shortApp(750, 360);
    expect(full.hh.call<string[]>("crumbStatusTexts", full.hh.game, full.hh.game["menu"]).some((t) => /Replay is off/.test(t))).toBe(false);
  });
  it("a status taller than the cell's held height isn't shown in it: the breadcrumb stays and the role=status line keeps the text", () => {
    const r = shortApp(750, 360);
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    panel.replaceChildren(...r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]));
    const sheet = panel.querySelector(".phone-call") as FakeEl;
    sheet.classList.add("note-off");
    const cell = sheet.querySelector(".crumb-cell") as FakeEl;
    const crumbStatus = cell.querySelector(".crumb-status") as FakeEl;
    cell.rect = { ...cell.rect, height: 21 };
    r.app["status"] = "A status no candidate covers, long enough to need a third line in a 320 px column, so it can't fit.";
    crumbStatus.rect = { ...crumbStatus.rect, height: 63 };
    (panel.querySelector(".note-line .status") as FakeEl).textContent = r.hh.call<string>("statusText");
    r.hh.call("renderNoteLine", panel);
    expect(cell.has("status-on")).toBe(false);
    expect(crumbStatus.textContent).toBe("");
    expect((panel.querySelector(".note-line .status") as FakeEl).textContent).toContain("no candidate covers");
    // One that fits shows in the breadcrumb's place.
    crumbStatus.rect = { ...crumbStatus.rect, height: 21 };
    r.hh.call("renderNoteLine", panel);
    expect(cell.has("status-on")).toBe(true);
  });
  it("CSS: the cell clips to its held height", () => {
    expect(css).toMatch(/\.crumb-cell \{[^}]*overflow: hidden;/);
  });
});

describe("re-review 2: a new view in the same phone mode re-lays out the field's cameras", () => {
  function resizedTo(r: { hh: ReturnType<typeof appHarness>; app: Any }, w: number, h: number): void {
    const html = (globalThis as unknown as { document: Any }).document["documentElement"];
    const small = (r.app["root"] as Any)["small"];
    installFakeDom(w, h);
    (globalThis as unknown as { document: Any }).document["documentElement"] = html;
    (r.app["root"] as Any)["small"] = small;
    r.hh.call("onResize");
  }
  it("656x300 to 656x280 (width-bound: fewer yards) re-lays out; 750x360 to 750x340 (height-bound: still 50 yards) doesn't", () => {
    const r = shortApp(656, 300);
    let n = 0;
    (r.app["animator"] as Any)["relayout"] = () => void n++;
    resizedTo(r, 656, 280);
    expect(r.app["layoutModeNow"]).toBe("short");
    expect(n).toBe(1);
    const q = shortApp(750, 360);
    let m = 0;
    (q.app["animator"] as Any)["relayout"] = () => void m++;
    resizedTo(q, 750, 340);
    expect(m).toBe(0);
  });
  it("stacked: the browser's bars changing the play window's yards re-lay out too", () => {
    const r = shortApp(390, 660);
    let n = 0;
    (r.app["animator"] as Any)["relayout"] = () => void n++;
    resizedTo(r, 390, 600);
    expect(r.app["layoutModeNow"]).toBe("stacked");
    expect(n).toBe(1);
  });
});

describe("re-review 3: a status over the breadcrumb hides it by sight only", () => {
  it("the heading stays in the accessibility tree (opacity, never visibility or display)", () => {
    const rule = /\.crumb-cell\.status-on > \.crumbs \{([^}]*)\}/.exec(css);
    expect(rule?.[1]).toMatch(/opacity: 0;/);
    expect(rule?.[1]).not.toMatch(/visibility|display/);
  });
});

describe("re-review: the snap fade's clock resets when the play screen is left", () => {
  it("leaving for desktop (renderRail off the phone) clears it, so the next phone play fades in from its own first frame", () => {
    const r = shortApp(750, 360);
    r.app["phoneRailAt"] = 1234;
    installFakeDom(1280, 720);
    r.hh.call("onResize");
    Object.assign(r.app, { animating: false });
    r.hh.call("renderRail");
    expect(r.app["phoneRailAt"]).toBeNull();
  });
});

describe("R13: the cell shows one part of the status at a time, by priority", () => {
  function cellOf(r: { hh: ReturnType<typeof appHarness>; app: Any }): { panel: FakeEl; cell: FakeEl; show: () => string; role: () => string } {
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    panel.replaceChildren(...r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]));
    (panel.querySelector(".phone-call") as FakeEl).classList.add("note-off");
    const cell = panel.querySelector(".crumb-cell") as FakeEl;
    const show = (): string => {
      (panel.querySelector(".note-line .status") as FakeEl).textContent = r.hh.call<string>("statusText");
      r.hh.call("renderNoteLine", panel);
      return cell.has("status-on") ? (cell.querySelector(".crumb-status") as FakeEl).textContent : "";
    };
    return { panel, cell, show, role: () => (panel.querySelector(".note-line .status") as FakeEl).textContent };
  }
  it("Working... first, then the press's status, then the storage warning; the role=status line keeps every part", () => {
    const r = shortApp(750, 360);
    const c = cellOf(r);
    const warning = "This game can't be saved in this browser window.";
    Object.assign(r.app, { working: true, status: "Copied.", storageWarning: warning });
    expect(c.show()).toBe("Working...");
    expect(c.role()).toBe(`Working... Copied. ${warning}`);
    r.app["working"] = false;
    expect(c.show()).toBe("Copied.");
    r.app["status"] = "";
    expect(c.show()).toBe(warning);
    // A failed save while the menu is up: the warning on the next status render, no rebuild.
    r.app["storageWarning"] = null;
    expect(c.show()).toBe("");
    const children = c.cell.children.length;
    r.app["storageWarning"] = warning;
    expect(c.show()).toBe(warning);
    expect(c.cell.children.length).toBe(children);
  });
  it("by keyboard, the highlighted off row's reason comes before the warning, and after a press's status", () => {
    const r = shortApp(750, 360, { inputMode: "mouse" });
    const c = cellOf(r);
    const list = menuRows(r.hh.game["menu"] as MenuState, r.hh.call("menuData"), r.hh.call("menuExtra", r.hh.game));
    const i = list.findIndex((x) => !x.on);
    expect(i).toBeGreaterThanOrEqual(0);
    Object.assign(r.app, { highlight: i, storageWarning: "This game can't be saved in this browser window." });
    const reason = r.hh.call<string>("offReason");
    expect(reason).not.toBe("");
    expect(c.show()).toBe(reason);
    r.app["status"] = "Animation speed: 2x";
    expect(c.show()).toBe("Animation speed: 2x");
  });
});

describe("R14: the stacked note line shows one text at a time", () => {
  const WARNING = "This game can't be saved in this browser window.";
  function lineOf(w: number, h: number, o: { inputMode?: "touch" | "mouse" } = {}): { r: ReturnType<typeof shortApp>; line: FakeEl; drawn: () => string; role: () => string; render: () => void } {
    const r = shortApp(w, h, o);
    const panel = (r.app["root"] as { panel: FakeEl }).panel;
    panel.replaceChildren(...r.hh.call<FakeEl[]>("phoneGamePanel", r.hh.game, r.hh.game["state"]));
    const line = panel.querySelector(".note-line") as FakeEl;
    const status = line.querySelector(".status") as FakeEl;
    const render = (): void => r.hh.call("renderStatus");
    // What is drawn: the status's visible part when the status is on, else the note candidate that is on.
    const drawn = (): string => {
      if (status.has("on")) return status.querySelectorAll(".part").filter((p) => p.has("vis")).map((p) => p.textContent).join("|");
      return line.querySelectorAll(".note-cand").filter((c) => c.has("on")).map((c) => c.textContent).join("|");
    };
    return { r, line, drawn, role: () => status.textContent, render };
  }
  const describedTile = (l: ReturnType<typeof lineOf>): number => Number(l.line.querySelector(".note-cand")?.getAttribute("data-note") ?? "-1");

  it.each([
    [320, 480],
    [390, 660],
  ])("%ix%i: warning at rest; a hold shows the tile's note (or nothing); lift brings the warning back; a press's status and Working... each show alone", (w, h) => {
    const l = lineOf(w, h);
    Object.assign(l.r.app, { storageWarning: WARNING, touchHintSeen: true });
    l.render();
    expect(l.drawn()).toBe(WARNING);
    const i = describedTile(l);
    expect(i).toBeGreaterThanOrEqual(0);
    Object.assign(l.r.app, { heldKey: "x", highlight: i });
    l.render();
    expect(l.drawn()).not.toBe("");
    expect(l.drawn()).not.toContain(WARNING);
    // The warning stays in the role=status line for screen readers while the hold note is drawn.
    expect(l.role()).toContain(WARNING);
    Object.assign(l.r.app, { highlight: 99 });
    l.render();
    expect(l.drawn()).toBe("");
    Object.assign(l.r.app, { heldKey: null });
    l.render();
    expect(l.drawn()).toBe(WARNING);
    l.r.app["status"] = "Copied.";
    l.render();
    expect(l.drawn()).toBe("Copied.");
    expect(l.role()).toBe(`Copied. ${WARNING}`);
    l.r.app["working"] = true;
    l.render();
    expect(l.drawn()).toBe("Working...");
    expect(l.role()).toBe(`Working... Copied. ${WARNING}`);
  });

  it("with no warning and the help unseen, the help shows at rest; the warning outranks it", () => {
    const l = lineOf(390, 660);
    Object.assign(l.r.app, { storageWarning: null, touchHintSeen: false });
    const panel = (l.r.app["root"] as { panel: FakeEl }).panel;
    panel.replaceChildren(...l.r.hh.call<FakeEl[]>("phoneGamePanel", l.r.hh.game, l.r.hh.game["state"]));
    const line = panel.querySelector(".note-line") as FakeEl;
    l.r.hh.call("renderStatus");
    expect(line.querySelectorAll(".note-cand").filter((c) => c.has("on")).map((c) => c.getAttribute("data-note"))).toEqual(["help"]);
    l.r.app["storageWarning"] = WARNING;
    l.r.hh.call("renderStatus");
    expect(line.querySelectorAll(".note-cand").filter((c) => c.has("on"))).toEqual([]);
    expect((line.querySelector(".status") as FakeEl).has("on")).toBe(true);
  });

  it("PH10: the line holds the tallest single text (every status part, the warning always) and a status change never changes its children", () => {
    const l = lineOf(390, 660);
    const sizers = l.line.querySelectorAll(".note-sizer").map((c) => c.textContent);
    for (const t of ["Working...", "Copied.", "Animation speed: skip", WARNING]) expect(sizers).toContain(t);
    expect(sizers.some((t) => / Copied\.|Working\.\.\. ./.test(t))).toBe(false);
    for (const c of l.line.querySelectorAll(".note-sizer")) expect(c.getAttribute("aria-hidden")).toBe("true");
    const kids = l.line.children.length;
    for (const [status, warning, working] of [["Copied.", WARNING, true], ["", WARNING, false], ["", null, false]] as const) {
      Object.assign(l.r.app, { status, storageWarning: warning, working });
      l.render();
      expect(l.line.children.length).toBe(kids);
    }
  });

  it("CSS: the role=status line stays in the tree; only the picked part is drawn, the others visually hidden (never display none)", () => {
    expect(css).toMatch(/\.note-line > \.status \{\s*visibility: visible;/);
    expect(css).toMatch(/\.note-line > \.status > \.part:not\(\.vis\) \{[^}]*clip-path: inset\(50%\)/);
  });
});
