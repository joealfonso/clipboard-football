// Game Day UI (docs/specs/m2-game-day-ui.md), acceptance tests written from the spec: GD59's list, and
// GD1, GD3 to GD5, GD12, GD13, GD26, GD27, GD30 to GD33, GD35, GD40, GD45, GD47 to GD50. Where section 15
// (the build rulings) differs from an earlier section, the ruling is what is tested.
//
// The repo has no jsdom and no browser: these use pure functions, the fake DOM, and the CSS itself.
// Fit, overlap, scrolling and what a screen looks like (GD51, GD53, GD55) need a real browser.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, GameEvent, PlayEvent } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { layoutFor, layoutMode, NO_INSETS, playStage, wideStage } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { MENU_FIELD, menuFieldView, paintMenuField } from "../src/ui/menu-field";
import { callingStage, displayK, heroBandHeight, playStageWide } from "../src/ui/stage";
import { callsParts } from "../src/ui/text";
import type * as Cascade from "./css-cascade";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { ctxOf, simGame, simGames, type SimGame } from "./sim-games";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const src = join(import.meta.dirname, "../src");
const text = (p: string): string => readFileSync(join(src, p), "utf8");
const gameDay = text("game-day.css");
const styles = text("styles.css");
type Any = Record<string, unknown>;

// ---------------------------------------------------------------- the fake DOM, with what the desktop frames also touch

/** The height a matchup slab leaves its play art; under 120 px the art is dropped (GD30). */
let artHeight = 200;

class GdEl extends FakeEl {
  innerHTML = "";
  clientWidth = 0;
  scrollWidth = 0;
  constructor(tag: string) {
    super(tag);
    let set = 0;
    Object.defineProperty(this, "clientHeight", { get: () => (this.has("matchup-art") ? artHeight : set), set: (v: number) => void (set = v) });
  }
  override removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  override prepend(...nodes: FakeEl[]): void {
    const rest = this.children;
    this.replaceChildren(...nodes);
    this.children.push(...rest);
  }
  after(...nodes: FakeEl[]): void {
    const p = this.parentElement;
    if (p === null) return;
    for (const n of nodes) n.parentElement = p;
    p.children.splice(p.children.indexOf(this) + 1, 0, ...nodes);
  }
  insertBefore(node: FakeEl, at: FakeEl): void {
    node.parentElement = this;
    this.children.splice(this.children.indexOf(at), 0, node);
  }
  /** Also selector lists, and `:not(.x)` on the last compound. */
  override querySelectorAll(sel: string): FakeEl[] {
    const found = sel.split(",").flatMap((one) => {
      const not = /:not\(\.([\w-]+)\)\s*$/.exec(one);
      const hits = super.querySelectorAll(not === null ? one : one.slice(0, not.index));
      return not === null ? hits : hits.filter((e) => !e.has(not[1] as string));
    });
    return this.all().filter((e) => found.includes(e));
  }
}

let html = new GdEl("html");

/** Sets the window; `html` stays the same element across a resize. */
function windowAt(w: number, h: number): void {
  installFakeDom(w, h);
  const g = globalThis as unknown as Any;
  const doc = g["document"] as Any;
  doc["createElement"] = (t: string) => new GdEl(t);
  doc["documentElement"] = html;
  doc["body"] = new GdEl("body");
  g["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px", lineHeight: "18px", fontSize: "20px" });
}

type Harness = ReturnType<typeof appHarness>;

/** What an App made without its constructor needs before its own onResize runs (after phone-fit.spec.test.ts). */
function wire(hh: Harness): Any {
  const app = hh.app as unknown as Any;
  const small = new GdEl("div");
  small.append(new GdEl("p"));
  const page = new GdEl("div");
  const menu = new GdEl("main");
  page.append(menu);
  Object.assign(app["root"] as Any, { small, menu, rail: new GdEl("aside"), panel: new GdEl("div"), topBar: new GdEl("header"), canvas: new GdEl("canvas") });
  Object.assign(app, {
    insetProbe: {},
    render: () => undefined,
    renderStatus: () => undefined,
    clicks: new ClickPicker<unknown>(),
    heldKey: null,
    pressed: null,
    touchHintSeen: true,
    inputMode: "mouse",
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
    animator: { cameraY: () => 0, rawCamera: () => 0, redraw: () => undefined, relayout: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined, stop: () => undefined, marks: () => [], skip: () => undefined, idle: () => undefined },
  });
  return app;
}

/** A game waiting on your offense call, with a play behind it. */
function scrimmage(): { g: SimGame; req: Extract<DecisionRequest, { kind: "offenseCall" }>; events: GameEvent[] } {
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
  readonly hh: Harness;
  readonly app: Any;
  readonly g: SimGame;
  readonly resize: (w: number, h: number) => void;
}

/** An App in a game, on a window, through its own onResize. */
function appAt(w: number, h: number, o: { textSize?: number; staged?: boolean } = {}): Run {
  html = new GdEl("html");
  windowAt(w, h);
  const { g, req, events } = scrimmage();
  const hh = appHarness({ matchup: g.matchup, human: g.human, events, settings: { textSize: (o.textSize ?? 100) as 100 } });
  const app = wire(hh);
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  Object.assign(hh.game, { state: { ...st, trySpots: null, playCount: 1 }, request: req, menu: openMenu(req), framePossession: st.possession });
  const resize = (rw: number, rh: number): void => {
    windowAt(rw, rh);
    hh.call("onResize");
  };
  if (o.staged !== false) resize(w, h);
  return { hh, app, g, resize };
}

const stage = (): string | null => html.getAttribute("data-stage");
const phoneClasses = (): string[] => html.classes.filter((c) => c.startsWith("layout-"));

beforeEach(() => {
  artHeight = 200;
});

// ---------------------------------------------------------------- GD1, GD4: the modes

describe("GD1: wideStage is width >= 1200, height >= 700 and text at most 125%", () => {
  it.each([
    [1200, 700, 1, true],
    [1199, 700, 1, false],
    [1200, 699, 1, false],
    [1199, 699, 1, false],
    [1200, 700, 1.25, true],
    [1200, 700, 1.26, false],
    [2560, 1440, 1.25, true],
    [2560, 1440, 1.5, false],
    [2560, 699, 1, false],
    [1199, 1440, 1, false],
  ])("%i x %i at %d is %s", (w, h, ts, want) => {
    expect(wideStage(w, h, ts)).toBe(want);
  });
});

describe("GD1: data-stage on the root", () => {
  it.each([
    [412, 780, "stacked"],
    [744, 1133, "stacked"],
    [915, 330, "short"],
    [667, 300, "short"],
    [150, 150, "tooSmall"],
  ])("absent at %ix%i (%s), and desk and wide are off", (w, h, mode) => {
    const r = appAt(w, h);
    expect(r.app["layoutModeNow"]).toBe(mode);
    expect(stage()).toBeNull();
    expect([r.app["desk"], r.app["wide"]]).toEqual([false, false]);
  });

  it.each([
    [800, 536, "desk"],
    [1024, 700, "desk"],
    [1199, 800, "desk"],
    [1200, 699, "desk"],
    [1200, 700, "wide"],
    [1280, 720, "wide"],
    [1920, 1080, "wide"],
    [2560, 1440, "wide"],
  ])("%ix%i is %s, with no phone class on the root", (w, h, want) => {
    const r = appAt(w, h);
    expect(layoutMode(w, h, NO_INSETS)).toBe("desktop");
    expect(stage()).toBe(want);
    expect(r.app["desk"]).toBe(true);
    expect(r.app["wide"]).toBe(want === "wide");
    expect(phoneClasses()).toEqual([]);
  });

  it("resizing sets, changes and removes it, and never leaves it with layout-stacked or layout-short", () => {
    const r = appAt(1280, 720);
    const steps: [number, number, string | null][] = [
      [412, 780, null],
      [1280, 720, "wide"],
      [1199, 720, "desk"],
      [1200, 700, "wide"],
      [1200, 699, "desk"],
      [915, 330, null],
      [800, 536, "desk"],
      [150, 150, null],
      [1440, 900, "wide"],
    ];
    for (const [w, h, want] of steps) {
      r.resize(w, h);
      expect(stage(), `${w}x${h}`).toBe(want);
      if (want !== null) expect(phoneClasses(), `${w}x${h}`).toEqual([]);
    }
  });

  it("the text size setting runs the same code: 100, 125 wide; 150, 200 desk; back to 100 wide", () => {
    const r = appAt(1280, 720);
    const seen: [unknown, string | null][] = [];
    for (let i = 0; i < 4; i++) {
      r.hh.call("act", { id: "settings" }, { key: "1", label: "Text size", action: "textSize", on: true });
      seen.push([(r.app["settings"] as Any)["textSize"], stage()]);
    }
    expect(seen).toEqual([
      [125, "wide"],
      [150, "desk"],
      [200, "desk"],
      [100, "wide"],
    ]);
  });

  it("GD56: crossing 1200x700 keeps the highlight, the open menu and the play on the rail", () => {
    const r = appAt(1280, 720);
    const menu = r.hh.game["menu"];
    const railPlay = { calls: [], phase: "snap" };
    Object.assign(r.app, { highlight: 2, railPlay });
    for (const [w, h] of [[1199, 699], [1200, 700], [800, 536], [1920, 1080]] as const) {
      r.resize(w, h);
      expect(r.app["highlight"]).toBe(2);
      expect(r.hh.game["menu"]).toBe(menu);
      expect(r.app["railPlay"]).toBe(railPlay);
    }
  });

  it("GD4: --display-k on the wide stage is 1 under 960 px tall, 1.15 from 960, 1.5 from 1300", () => {
    const r = appAt(1280, 720);
    for (const [h, k] of [[700, 1], [959, 1], [960, 1.15], [1299, 1.15], [1300, 1.5], [1440, 1.5]] as const) {
      expect(displayK(h), String(h)).toBe(k);
      r.resize(2560, h);
      expect(Number(html.style["--display-k"]), String(h)).toBe(k);
    }
  });
});

// ---------------------------------------------------------------- GD16, GD29: the wide layout math

const GD16 = [
  [1200, 700, 703, 495],
  [1280, 720, 725, 553],
  [1366, 768, 778, 586],
  [1280, 900, 840, 438],
  [1440, 900, 924, 514],
  [1920, 1080, 1123, 795],
  [2560, 1440, 1521, 1037],
  [1200, 1000, 760, 438],
] as const;

describe("GD16: callingStage", () => {
  it.each(GD16)("%ix%i: board %i, panel %i", (w, h, board, panel) => {
    const c = callingStage(layoutFor(w, h), false);
    expect([Math.round(c.boardW), Math.round(c.panelW)]).toEqual([board, panel]);
    expect(c.panelX).toBe(c.boardW + 2);
    expect(c.panelX + c.panelW).toBe(w);
    expect(c.sB).toBeCloseTo(c.boardW / 55.3, 9);
    expect(c.boardH).toBe(h - 64 - 40 - 48);
  });
  it("the scrub strip takes 44 px from the board and nothing else", () => {
    const l = layoutFor(1440, 900);
    const [off, on] = [callingStage(l, false), callingStage(l, true)];
    expect(on).toEqual({ ...off, boardH: off.boardH - 44 });
  });
});

describe("GD29: playStageWide", () => {
  it.each(GD16.filter(([w, h]) => !(w === 1200 && h === 1000)))("%ix%i: the field column flush left, the rail in the rest", (w, h) => {
    const l = layoutFor(w, h);
    const s = playStageWide(l);
    expect(s.column).toEqual({ ...l.column, left: 0 });
    expect(s.rail).toEqual({ left: l.column.width + 2, top: 64, width: w - l.column.width - 2, height: h - 64 });
  });
  it("1200x1000: under 300 px beside the column, today's stage and no rail", () => {
    const l = layoutFor(1200, 1000);
    expect(l.field.width - l.column.width).toBeLessThan(300);
    const s = playStageWide(l);
    expect(s.rail).toBeNull();
    expect(s.column).toEqual(playStage(l, 1).column);
  });
  it("the rule turns at exactly 300 px beside the column", () => {
    const base = layoutFor(1280, 720);
    const at = (rest: number): ReturnType<typeof playStageWide> => playStageWide({ ...base, column: { ...base.column, width: base.field.width - rest } });
    expect(at(299).rail).toBeNull();
    expect(at(300).rail).not.toBeNull();
  });
});

// ---------------------------------------------------------------- GD47 to GD50: the menu field

/** A 2D context that records what is painted. */
function recorder(): { ctx: unknown; texts: { t: string; x: number; y: number }[]; rects: { fill: string; box: number[] }[] } {
  const texts: { t: string; x: number; y: number }[] = [];
  const rects: { fill: string; box: number[] }[] = [];
  const state: Any = { fillStyle: "" };
  const ctx = new Proxy(state, {
    get: (s, k: string) => {
      if (k in s) return s[k];
      if (k === "fillText") return (t: string, x: number, y: number) => void texts.push({ t, x, y });
      if (k === "roundRect") return (...box: number[]) => void rects.push({ fill: String(s["fillStyle"]), box });
      if (k === "measureText") return (t: string) => ({ width: t.length * 10 });
      return () => undefined;
    },
    set: (s, k: string, v) => {
      s[k] = v;
      return true;
    },
  });
  return { ctx, texts, rects };
}
const canvasWith = (ctx: unknown): HTMLCanvasElement => ({ getContext: () => ctx, width: 0, height: 0 }) as unknown as HTMLCanvasElement;

describe("GD48 to GD50: the menu field", () => {
  it.each([
    [800, 536],
    [1280, 720],
    [1920, 1080],
    [1200, 1600],
    [2560, 1440],
  ])("%ix%i: covers the window, centered both ways, the 50 at the middle", (w, h) => {
    const v = menuFieldView(w, h);
    expect(v.s).toBeCloseTo(Math.max(w / 55.3, h / 50), 9);
    expect(v.ox + v.columnWidth / 2).toBeCloseTo(w / 2, 6);
    expect(v.columnWidth).toBeCloseTo(55.3 * v.s, 6);
    expect(v.columnWidth).toBeGreaterThanOrEqual(w - 1e-6);
    expect((v.cameraY - 50) * v.s).toBeCloseTo(h / 2, 6);
    expect([v.width, v.height]).toEqual([w, h]);
  });

  it("paints yard numbers and no names, the two 50s on the window's middle line, either side of center", () => {
    const r = recorder();
    expect(paintMenuField(canvasWith(r.ctx), 1280, 720, 1, null)).toBe(true);
    expect(r.texts.length).toBeGreaterThan(0);
    expect(r.texts.filter((x) => !/^[1-5]0$/.test(x.t))).toEqual([]);
    const fifties = r.texts.filter((x) => x.t === "50");
    expect(fifties).toHaveLength(2);
    for (const f of fifties) expect(Math.abs(f.y - 360)).toBeLessThanOrEqual(1);
    expect(((fifties[0]?.x ?? 0) + (fifties[1]?.x ?? 0)) / 2).toBeCloseTo(640, 0);
  });

  it("the clipboard's flat shadow is its box offset 10 right and 12 down; none without a board", () => {
    const box = { left: 200, top: 40, width: 600, height: 500, radius: 9 };
    const withBoard = recorder();
    paintMenuField(canvasWith(withBoard.ctx), 1280, 720, 1, box);
    expect(withBoard.rects.at(-1)?.box.slice(0, 4)).toEqual([210, 52, 600, 500]);
    const bare = recorder();
    paintMenuField(canvasWith(bare.ctx), 1280, 720, 1, null);
    expect(bare.rects.some((x) => x.box[2] === 600)).toBe(false);
    expect([MENU_FIELD.shadowX, MENU_FIELD.shadowY]).toEqual([10, 12]);
  });

  it("GD49: with no 2D context it paints nothing and says so, and the CSS behind it is flat turf", () => {
    expect(paintMenuField(canvasWith(null), 1280, 720, 1, null)).toBe(false);
    expect(rules().find((r) => r.selector === "html[data-stage] .menu-field")?.decls["background"]).toBe("var(--turf)");
  });

  it("GD47: one canvas, hidden from assistive tech, before #main-menu, made by code; shown on the split frame and hidden off it", () => {
    const f = franchiseApp(1280, 720);
    f.show({ id: "settings" });
    f.hh.call("drawMenuField", f.frame());
    f.hh.call("drawMenuField", f.frame());
    const menu = (f.app["root"] as Any)["menu"] as FakeEl;
    const page = menu.parentElement as FakeEl;
    const canvases = page.elements.filter((e) => e.has("menu-field"));
    expect(canvases).toHaveLength(1);
    const c = canvases[0] as FakeEl & { ariaHidden?: string };
    expect(c.tagName).toBe("canvas");
    expect(c.getAttribute("aria-hidden") ?? c.ariaHidden).toBe("true");
    expect(page.elements.indexOf(c)).toBeLessThan(page.elements.indexOf(menu));
    expect(c.hidden).toBe(false);
    expect(menu.has("on-field")).toBe(true);
    f.show({ id: "franchiseTeam", f: f.newFranchise, sel: 0 });
    f.hh.call("drawMenuField", f.frame());
    expect(c.hidden).toBe(true);
    expect(menu.has("on-field")).toBe(false);
    expect(readFileSync(join(src, "../index.html"), "utf8")).not.toContain("menu-field");
  });
});

// ---------------------------------------------------------------- GD30 to GD33: no call before the snap

interface Shot {
  readonly text: string;
  readonly sides: FakeEl[];
  readonly svgs: number;
  readonly rail: FakeEl;
}

function shoot(app: Any): Shot {
  const rail = (app["root"] as Any)["rail"] as GdEl;
  return { text: rail.textContent, sides: rail.querySelectorAll(".matchup-side"), svgs: rail.all().filter((e) => e instanceof GdEl && e.innerHTML.includes("<svg")).length, rail };
}

/** Runs one play through the App's own animate(), looking at the rail before the snap and after it. */
async function playThrough(r: Run, ev: PlayEvent): Promise<{ pre: Shot; snap: Shot }> {
  const shots: Shot[] = [];
  const look = (): void => {
    r.hh.call("renderRail");
    const live = shoot(r.app);
    shots.push({ ...live, sides: [...live.sides] });
  };
  (r.app["animator"] as Any)["play"] = (_tl: unknown, _scene: unknown, o: { onSnap: () => void }) => {
    look();
    o.onSnap();
    look();
    return Promise.resolve();
  };
  r.app["renderTopBar"] = () => undefined;
  await r.hh.call<Promise<void>>("animate", r.hh.app["game"], ev, 0, null, false);
  return { pre: shots[0] as Shot, snap: shots[1] as Shot };
}

const callWords = (t: string): string => t.replace(/^(You|They): /, "").replace(/\.$/, "");

describe("GD31: the rail holds no call before the snap", () => {
  it("wide: through a stretch of a real game, both nicknames and nothing about the calls, then both calls and their art", async () => {
    const r = appAt(1440, 900);
    const labels = r.app["labels"] as Record<string, string>;
    const nick = { home: r.g.matchup.home.nickname, away: r.g.matchup.away.nickname };
    const foe = r.g.human === "home" ? "away" : "home";
    let withBoth = 0;
    let noFormation = 0;
    const seen = new Set<string>();
    const picked = r.g.plays.filter((ev) => {
      const k = `${ev.before.possession}|${ev.offense.call}|${ev.offense.formation === undefined}|${ev.defense === null}`;
      return !seen.has(k) && seen.add(k).size > 0;
    });
    expect(picked.length).toBeGreaterThan(8);
    for (const ev of picked) {
      const { pre, snap } = await playThrough(r, ev);
      const parts = callsParts(ev, ctxOf(r.g, labels));
      expect(pre.sides, "two slabs").toHaveLength(2);
      expect(pre.sides.map((s) => s.textContent)).toEqual([nick[r.g.human], nick[foe]]);
      expect(pre.svgs, "no glyph and no art").toBe(0);
      for (const p of parts) expect(pre.text).not.toContain(callWords(p.text));
      // GD30: you first in the DOM, whichever side of the ball you are on; GD32: no formation, no art.
      const artExpected = (ev.offense.formation === undefined ? 0 : 1) + (ev.defense === null ? 0 : 1);
      if (ev.offense.formation === undefined) noFormation++;
      expect(snap.rail.querySelectorAll(".matchup-art")).toHaveLength(artExpected);
      [r.g.human, foe].forEach((team, i) => {
        const part = parts.find((p) => p.team === team);
        const side = snap.sides[i] as FakeEl;
        expect(side.has(team === ev.before.possession ? "offense" : "defense")).toBe(true);
        // GD33: a side with no call of its own keeps its nickname.
        if (part === undefined) expect(side.textContent).toBe(nick[team as "home" | "away"]);
        else {
          expect(side.textContent).toContain(callWords(part.text));
          expect(side.textContent).toContain(team === r.g.human ? "You" : "They");
          expect(side.textContent).not.toMatch(/\.$/);
        }
      });
      if (parts.length === 2) withBoth++;
    }
    expect(withBoth).toBeGreaterThan(0);
    expect(noFormation, "a kick, kneel or spike was among them").toBeGreaterThan(0);
  });

  it("wide: a resize and a new text size before the snap still show no call", async () => {
    const r = appAt(1440, 900);
    const ev = r.g.plays.find((p) => p.defense !== null && p.offense.formation !== undefined) as PlayEvent;
    const words = callsParts(ev, ctxOf(r.g, r.app["labels"] as Record<string, string>)).map((p) => callWords(p.text));
    const texts: string[] = [];
    (r.app["animator"] as Any)["play"] = () => {
      for (const [w, h] of [[1440, 900], [1920, 1080], [1280, 720]] as const) {
        r.resize(w, h);
        r.hh.call("renderRail");
        texts.push(shoot(r.app).text);
      }
      return Promise.resolve();
    };
    r.app["renderTopBar"] = () => undefined;
    await r.hh.call<Promise<void>>("animate", r.hh.app["game"], ev, 0, null, false);
    expect(texts).toHaveLength(3);
    for (const t of texts) {
      expect(t).toContain(r.g.matchup.home.nickname);
      for (const w of words) expect(t).not.toContain(w);
    }
  });

  it("desk with a rail (1440x900 at 150% text): today's rail, empty before the snap, the calls from it", async () => {
    const r = appAt(1440, 900, { textSize: 150 });
    expect(stage()).toBe("desk");
    const ev = r.g.plays.find((p) => p.defense !== null && p.offense.formation !== undefined) as PlayEvent;
    const parts = callsParts(ev, ctxOf(r.g, r.app["labels"] as Record<string, string>));
    const { pre, snap } = await playThrough(r, ev);
    expect(snap.rail.hidden, "precondition: this window has a rail").toBe(false);
    expect(pre.sides).toHaveLength(0);
    for (const p of parts) {
      expect(pre.text).not.toContain(callWords(p.text));
      expect(snap.text).toContain(callWords(p.text));
    }
  });

  it("GD33, GD34: the rail is still called \"This play\"; a play your auto defense called says \"You (auto)\"", async () => {
    const r = appAt(1440, 900);
    const ev = r.g.plays.find((p) => p.defense !== null && p.before.possession !== r.g.human) as PlayEvent;
    const mine = await playThrough(r, ev);
    expect(mine.snap.text).not.toContain("(auto)");
    expect(mine.snap.rail.querySelector(".matchup")?.getAttribute("aria-label")).toBe("This play");
    r.app["autoPlay"] = true;
    const { pre, snap } = await playThrough(r, ev);
    expect(pre.text).not.toContain("(auto)");
    expect(snap.sides[0]?.textContent).toMatch(/^You \(auto\)/);
    expect(snap.sides[1]?.textContent).toMatch(/^They/);
  });

  it("GD30: a slab that would leave its art under 120 px drops it and keeps the call", async () => {
    const r = appAt(1440, 900);
    const ev = r.g.plays.find((p) => p.defense !== null && p.offense.formation !== undefined) as PlayEvent;
    artHeight = 119;
    const tight = await playThrough(r, ev);
    expect(tight.snap.rail.querySelectorAll(".matchup-art")).toHaveLength(0);
    for (const p of callsParts(ev, ctxOf(r.g, r.app["labels"] as Record<string, string>))) expect(tight.snap.text).toContain(callWords(p.text));
    artHeight = 120;
    expect((await playThrough(r, ev)).snap.rail.querySelectorAll(".matchup-art")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------- franchise screens and menu mode

const franchiseData = loadFranchise();
const franchisePrepared = prepareFranchise({ ok: true, data: franchiseData, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

type Top = { id: string } & Any;

/** The App in menu mode with a real franchise worker, on a window, through its own onResize. */
function franchiseApp(w: number, h: number) {
  html = new GdEl("html");
  windowAt(w, h);
  const store = new Map<string, string>();
  (globalThis as Any)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const g = simGame(1);
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const app = wire(hh);
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(franchisePrepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => void (m.t === "franchise" && queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req })) },
    storage: false,
    hasSave: false,
    checking: false,
    screenTrail: { open: () => undefined, close: () => 0 },
  });
  const pump = (): void => {
    for (let q = queue.shift(); q !== undefined; q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const top = (): Top => (app["stack"] as Top[]).at(-1) as Top;
  const resize = (rw: number, rh: number): void => {
    windowAt(rw, rh);
    hh.call("onResize");
  };
  resize(w, h);
  const newFranchise: Any = { seed: 2026, slot: 6, team: null, teams: null, picks: null, building: false, reseeded: false };
  return {
    hh,
    app,
    fs,
    key,
    pump,
    top,
    resize,
    newFranchise,
    fr: (): Any => app["fr"] as Any,
    show: (o: Top): void => void (app["stack"] = [{ id: "title" }, o]),
    frame: (): FakeEl => hh.call<FakeEl>("menuFrame"),
  };
}
type Franchise = ReturnType<typeof franchiseApp>;

/** Every command on a screen: its key, all its text and its accessible name. */
const commands = (root: FakeEl): [string | null, string, string | null][] => root.querySelectorAll("button").filter((b) => b.attrs.has("data-i")).map((b) => [b.getAttribute("data-key"), b.textContent, b.getAttribute("aria-label")]);

/** The same screen as an App that never ran onResize builds it (GD1: desk and wide read as false). */
function unstaged<T>(app: Any, build: () => T): T {
  const was = [app["desk"], app["wide"]];
  Object.assign(app, { desk: undefined, wide: undefined });
  try {
    return build();
  } finally {
    Object.assign(app, { desk: was[0], wide: was[1] });
  }
}

/** Where the first element matching each selector stands in document order; -1 when it is missing. */
function positions(root: FakeEl, sels: readonly string[]): number[] {
  const all = root.all();
  return sels.map((s) => {
    const e = root.querySelector(s);
    return e === null ? -1 : all.indexOf(e);
  });
}
const ascending = (xs: readonly number[]): boolean => xs.every((x, i) => x >= 0 && (i === 0 || x > (xs[i - 1] as number)));

// ---------------------------------------------------------------- GD12: names unchanged

/** The brackets of a row's note and reason, as spans with class paren. */
function bracketSpans(root: FakeEl): FakeEl[] {
  return root.querySelectorAll(".note, .reason").filter((e) => e.querySelector(".paren") !== null);
}

describe("GD12, GD57: a row's text and accessible name do not change; its brackets are their own spans", () => {
  const rows = [
    { key: "1", label: "Timeout", on: true, note: "3 left" },
    { key: "2", label: "Challenge", on: false, reason: "none left" },
    { key: "3", label: "Trades", on: false, note: "Week 9", reason: "closed" },
    { key: "4", label: "Kneel", on: false },
    { key: "5", label: "Punt", on: true },
  ];
  const wantText = ["1Timeout(3 left)", "2Challenge(none left)", "3Trades(Week 9)(closed)", "4Kneel(not now)", "5Punt"];

  it.each([
    [1280, 720, "wide"],
    [1024, 700, "desk"],
  ])("%ix%i (%s): \"(\", the note, \")\", each bracket in span.paren", (w, h, want) => {
    const r = appAt(w, h);
    expect(stage()).toBe(want);
    const built = rows.map((x, i) => r.hh.call<FakeEl>("rowButton", x, i, () => undefined));
    expect(built.map((b) => b.textContent)).toEqual(wantText);
    expect(built.map((b) => b.getAttribute("aria-label"))).toEqual(rows.map(() => null));
    const notes = built.flatMap((b) => b.querySelectorAll(".note, .reason"));
    expect(notes).toHaveLength(5);
    for (const n of notes) {
      expect(n.children.map((c) => (c instanceof FakeEl ? `${c.classes.join(".")}:${c.textContent}` : "text"))).toEqual(["paren:(", "text", "paren:)"]);
    }
  });

  it("an App that never ran onResize, and a phone, build no .paren and say the same words", () => {
    const bare = appAt(1280, 720, { staged: false });
    const phone = appAt(412, 780);
    for (const r of [bare, phone]) {
      const built = rows.map((x, i) => r.hh.call<FakeEl>("rowButton", x, i, () => undefined));
      expect(built.map((b) => b.textContent)).toEqual(wantText);
      expect(built.flatMap((b) => b.querySelectorAll(".paren"))).toEqual([]);
    }
  });

  it.each([
    [1280, 720],
    [1024, 700],
  ])("%ix%i: the calling screen's commands, every request of a game, keep their keys, text and names", (w, h) => {
    const r = appAt(w, h);
    let bracketed = 0;
    for (const req of r.g.requests.filter((_, i) => i % 6 === 0)) {
      const st = req.state;
      if (st === null || st === undefined) continue;
      Object.assign(r.hh.game, { state: { ...st, trySpots: null }, request: req, menu: openMenu(req), framePossession: st.possession });
      const build = (): FakeEl => {
        const box = new GdEl("div");
        box.append(...r.hh.call<FakeEl[]>("gamePanel"));
        return box;
      };
      const before = commands(unstaged(r.app, build));
      const now = build();
      // Ruling 12: a call with no personnel no longer reads "0 DL, 0 LB, 0 DB" on desktop.
      const want = before.map(([k, t, a]) => [k, t.replace(/\(0 [A-Z]{2}, 0 [A-Z]{2}, 0 [A-Z]{2}\)/, ""), a]);
      expect(commands(now), `${req.kind} ${req.seq}`).toEqual(want);
      expect(before.length, `${req.kind}`).toBeGreaterThan(0);
      bracketed += bracketSpans(now).length;
    }
    expect(bracketed).toBeGreaterThan(0);
  });

  it("the CSS clips .paren to 1 px and never uses display: none, visibility or a zero size", () => {
    const paren = rules().filter((r) => /\.paren\b/.test(r.selector));
    expect(paren.length).toBeGreaterThan(0);
    for (const r of paren) {
      expect(r.decls["display"], r.selector).toBeUndefined();
      expect(r.decls["visibility"], r.selector).toBeUndefined();
      expect(r.decls).toMatchObject({ position: "absolute", "clip-path": "inset(50%)" });
    }
    expect(styles).not.toContain(".paren");
  });
});

// ---------------------------------------------------------------- GD40: the split frame

const notice = { id: "notice", title: "Autosave", lines: ["Your game saves after every play."], done: () => undefined };
/** The split screens whose one row was the way out: Close is it now (docs/specs/m2-close-and-back.md). */
const BARE = new Set(["controls", "franchiseRoute"]);
const MENU_SPLIT: { name: string; top: (f: Franchise) => Top }[] = [
  { name: "settings", top: () => ({ id: "settings" }) },
  { name: "gamePace", top: () => ({ id: "gamePace" }) },
  { name: "controls", top: () => ({ id: "controls" }) },
  { name: "franchise", top: () => ({ id: "franchise" }) },
  { name: "franchiseNew", top: (f) => ({ id: "franchiseNew", f: f.newFranchise }) },
  { name: "franchiseReplace", top: () => ({ id: "franchiseReplace" }) },
  { name: "franchiseRoute", top: () => ({ id: "franchiseRoute", phase: "draft" }) },
  { name: "saveError", top: () => ({ id: "saveError", reason: "damaged" }) },
  { name: "franchiseSaveError", top: () => ({ id: "franchiseSaveError", reason: "damaged", message: "bad" }) },
  { name: "notice", top: () => notice },
];

/** GD40's order (ruling 13 puts the status line at the dock's foot, after the commands): title, body, commands, status, footer. */
function checkSplit(root: FakeEl, title: string, bare: boolean): void {
  const heads = root.querySelectorAll("h1");
  expect(heads.map((x) => x.textContent)).toEqual([title]);
  // docs/specs/m2-close-and-back.md: a screen with no row but Esc draws Close alone, in the rows' place in the order.
  expect(ascending(positions(root, ["h1", bare ? ".close-btn" : ".rows", ".status", ".panel-foot"])), "title, commands, status, footer").toBe(true);
  expect(root.querySelectorAll(".rows"), "one list of commands").toHaveLength(bare ? 0 : 1);
  expect(root.querySelectorAll(".status")).toHaveLength(1);
}

describe("GD40: the split frame, desk and wide", () => {
  for (const [w, h] of [[1280, 720], [1024, 700]] as const)
    it.each(MENU_SPLIT)(`$name at ${w}x${h}: keeps menu-frame, one order, the same choices as before`, ({ name, top }) => {
      const f = franchiseApp(w, h);
      f.show(top(f));
      const before = unstaged(f.app, () => f.frame());
      const now = f.frame();
      expect(now.has("menu-frame")).toBe(true);
      expect(now.has("narrow"), "not the 640 px centered frame").toBe(false);
      expect(now.has("stage-frame")).toBe(true);
      checkSplit(now, before.querySelector("h1")?.textContent ?? "missing", BARE.has(name));
      expect(commands(now)).toEqual(commands(before));
      expect(commands(now).length + now.querySelectorAll(".close-btn").length).toBeGreaterThan(0);
      // Every line the screen had is still on it.
      for (const p of before.querySelectorAll("p")) if (p.textContent !== "") expect(now.textContent).toContain(p.textContent);
    });

  it("help text sits between the title and the commands; the controls' key table comes after the title and Close (docs/specs/m2-close-and-back.md)", () => {
    const f = franchiseApp(1280, 720);
    f.show(notice);
    const n = f.frame();
    const line = n.querySelectorAll("p").find((p) => p.textContent === notice.lines[0]) as FakeEl;
    const at = n.all().indexOf(line);
    const [h1, rowsAt] = positions(n, ["h1", ".rows"]) as [number, number];
    expect(at).toBeGreaterThan(h1);
    expect(at).toBeLessThan(rowsAt);
    f.show({ id: "controls" });
    expect(ascending(positions(f.frame(), ["h1", ".close-btn", "table", ".status", ".panel-foot"]))).toBe(true);
  });

  it.each([
    ["wide", 1280, 720],
    ["desk", 1024, 700],
  ])("in a game (%s) pause, settings and controls take it too, on your team's color; the panel's only child", (_n, w, h) => {
    const r = appAt(w, h);
    for (const id of ["pause", "settings", "gamePace", "controls"]) {
      r.app["stack"] = [{ id: "game" }, { id }];
      const old = new GdEl("div");
      old.append(...unstaged(r.app, () => r.hh.call<FakeEl[]>("panelContent")));
      const parts = r.hh.call<FakeEl[]>("panelContent");
      expect(parts, id).toHaveLength(1);
      const now = parts[0] as FakeEl;
      expect(now.has("menu-frame"), id).toBe(false);
      checkSplit(now, old.querySelector("h1")?.textContent ?? "missing", BARE.has(id));
      expect(commands(now), id).toEqual(commands(old));
      const slab = now.querySelectorAll(".slab");
      expect(slab, id).toHaveLength(1);
      expect(slab[0]?.querySelector("h1"), "the title is on it").not.toBeNull();
      const ink = r.hh.call<Record<string, { fill: string; ring: string }>>("inks", r.g.matchup)[r.g.human];
      expect([slab[0]?.style["--team-fill"], slab[0]?.style["--team-ink"]]).toEqual([ink?.fill, ink?.ring]);
    }
  });

  it("a phone builds none of it", () => {
    const f = franchiseApp(412, 780);
    f.show({ id: "settings" });
    expect(f.frame().has("stage-frame")).toBe(false);
    expect(f.frame().querySelectorAll(".sf-dock")).toEqual([]);
  });
});

// ---------------------------------------------------------------- GD35, GD45: the hero band and the hub

describe("GD35: the band's height", () => {
  it.each([
    [700, 308],
    [900, 396],
    [1080, 475],
    [1440, 520],
    [600, 300],
  ])("a %i px window gives a %i px band: 44%%, from 300 to 520", (h, want) => {
    for (const id of ["pregame", "halftime", "hub"]) expect(heroBandHeight(h, id), id).toBe(want);
  });
  it("ruling 14: Final's band is 38%, in the same limits", () => {
    expect(heroBandHeight(1000, "end")).toBe(380);
    expect(heroBandHeight(700, "end")).toBe(300);
    expect(heroBandHeight(1440, "end")).toBe(520);
  });
});

describe("GD45: the franchise hub on the wide stage", () => {
  let f: Franchise;
  beforeAll(() => {
    f = franchiseApp(1440, 900);
    f.fr()["record"] = null;
    f.key("3");
    const nf = f.top()["f"] as { seed: number; slot: number };
    nf.seed = 2026;
    f.hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
    f.pump();
    nf.slot = 6;
    // The last Escape is "Not now" on Pick your guy, which follows the draft recap (docs/specs/m5-your-guy-design.md).
    for (const k of ["4", "Escape", "2", "1", "1", "Escape"]) f.key(k);
    if (f.top().id !== "hub") throw new Error(`not on the hub: ${f.top().id}`);
  });
  beforeEach(() => {
    windowAt(1440, 900);
    f.hh.call("onResize");
  });

  const nickname = (): string => {
    const id = f.hh.call<string>("userTeamId");
    return f.hh.call<string>("seasonNick", id);
  };
  const dock = (root: FakeEl): FakeEl => root.querySelector(".rows")?.parentElement as FakeEl;

  it("the week, the face-off, the status, your season, then the commands and the legend, in that DOM order", () => {
    const hub = f.frame();
    expect(hub.has("menu-frame")).toBe(true);
    const title = hub.querySelectorAll(".sf-title").find((e) => /week/i.test(e.textContent));
    expect(title, "the week is the block on the seam").toBeDefined();
    const all = hub.all();
    const table = all.findIndex((e) => e.tagName === "table");
    const [band, rowsAt, status, foot] = positions(hub, [".faceoff", ".rows", ".status", ".panel-foot"]) as [number, number, number, number];
    expect(ascending([all.indexOf(title as FakeEl), band, status, table, rowsAt, foot])).toBe(true);
    // GD35: the band takes the hero height inline.
    expect((hub.querySelector(".faceoff") as FakeEl).style["--fo-h"]).toBe("396px");
    // Your record and standing, the division table and the playoff line are content, not commands.
    const before = all.slice(band, rowsAt).map((e) => e.textContent).join(" ");
    expect(before).toContain(nickname());
    expect(before).toMatch(/0-0/);
    expect(before).toMatch(/playoff|seed/i);
    expect(dock(hub).querySelectorAll("table")).toEqual([]);
  });

  it("choices, order, names and keys are the older hub's, wide and desk", () => {
    const before = commands(unstaged(f.app, () => f.frame()));
    expect(before.length).toBeGreaterThan(3);
    expect(commands(f.frame())).toEqual(before);
    f.resize(1024, 700);
    expect(commands(f.frame())).toEqual(before);
  });

  it("desk keeps the older layout: the same elements in the same order", () => {
    const shape = (root: FakeEl): string[] => root.all().filter((e) => !e.has("paren")).map((e) => `${e.tagName}.${e.classes.join(".")}`);
    f.resize(1024, 700);
    expect(shape(f.frame())).toEqual(shape(unstaged(f.app, () => f.frame())));
    expect(f.frame().has("stage-frame")).toBe(false);
  });

  it.each([
    ["bye", "Bye week."],
    ["firstRoundBye", "First-round bye."],
    ["ownFinal", "Your game is final."],
    ["out", "season is over"],
  ])("no game to show (%s): one slab with your nickname and record, and the state's line leads the content", (kind, line) => {
    f.app["hubNow"] = () => ({ kind, game: null, result: null, playoffs: kind === "firstRoundBye" || kind === "out" });
    try {
      const hub = f.frame();
      expect(hub.querySelectorAll(".faceoff")).toEqual([]);
      const slabs = hub.querySelectorAll(".slab");
      expect(slabs).toHaveLength(1);
      expect(slabs[0]?.textContent).toContain(nickname());
      expect(slabs[0]?.textContent).toMatch(/\d+-\d+/);
      expect(slabs[0]?.style["--team-fill"]).toMatch(/^#/);
      const body = hub.querySelector(".sf-body") as FakeEl;
      const said = body.elements.map((e) => e.textContent).filter((t) => t !== "");
      expect(said[0], "the first words under the band").toContain(line);
      const before = commands(unstaged(f.app, () => f.frame()));
      expect(commands(hub)).toEqual(before);
    } finally {
      delete f.app["hubNow"];
    }
  });

  it("no em dash on the hub or any split frame", () => {
    const said = [f.frame().textContent];
    const stack = f.app["stack"];
    for (const s of MENU_SPLIT) {
      f.show(s.top(f));
      said.push(f.frame().textContent);
    }
    f.app["stack"] = stack;
    expect(said.filter((t) => t.includes("\u2014"))).toEqual([]);
  });
});

// ---------------------------------------------------------------- game-day.css

interface CssRule {
  readonly selector: string;
  readonly decls: Readonly<Record<string, string>>;
}

/** Every style rule of game-day.css, media queries opened, one entry a selector; keyframe steps left out. */
function rules(): CssRule[] {
  const css = gameDay.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: CssRule[] = [];
  const split = (s: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let cur = "";
    for (const c of s) {
      if (c === "(") depth++;
      if (c === ")") depth--;
      if (c === "," && depth === 0) {
        parts.push(cur);
        cur = "";
      } else cur += c;
    }
    return [...parts, cur].map((p) => p.trim().replace(/\s+/g, " "));
  };
  const walk = (from: number, to: number): void => {
    let i = from;
    for (;;) {
      const open = css.indexOf("{", i);
      if (open < 0 || open >= to) return;
      let depth = 0;
      let close = open;
      for (; close < css.length; close++) {
        if (css[close] === "{") depth++;
        else if (css[close] === "}" && --depth === 0) break;
      }
      const head = css.slice(i, open).trim();
      if (/^@(media|supports|container)/.test(head)) walk(open + 1, close);
      else if (!head.startsWith("@keyframes")) {
        if (head.startsWith("@")) throw new Error(`unread at-rule ${head}`);
        const decls: Record<string, string> = {};
        for (const d of css.slice(open + 1, close).split(";")) {
          const k = d.indexOf(":");
          if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).trim().replace(/\s+/g, " ");
        }
        for (const selector of split(head)) out.push({ selector, decls });
      }
      i = close + 1;
    }
  };
  walk(0, css.length);
  return out;
}
const declarations = (): { selector: string; prop: string; value: string }[] => rules().flatMap((r) => Object.entries(r.decls).map(([prop, value]) => ({ selector: r.selector, prop, value })));
const show = (d: { selector: string; prop: string; value: string }): string => `${d.selector} { ${d.prop}: ${d.value} }`;

describe("GD59: the scan of game-day.css", () => {
  it("reads the whole file (a check on this scan)", () => {
    expect(rules().length).toBeGreaterThan(150);
  });

  it("GD3: every selector starts with html[data-stage], and none names a phone class", () => {
    expect(rules().map((r) => r.selector).filter((s) => !/^html\[data-stage(="(desk|wide)")?\](\s|$)/.test(s))).toEqual([]);
    expect(rules().filter((r) => /layout-(stacked|short)/.test(r.selector))).toEqual([]);
  });

  it("GD3: imported right after styles.css, which holds nothing of the stage", () => {
    const imports = [...text("main.ts").matchAll(/^import\s+"(\.\/[^"]+\.css)"/gm)].map((m) => m[1]);
    const at = imports.indexOf("./styles.css");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(imports[at + 1]).toBe("./game-day.css");
    expect(styles).not.toContain("data-stage");
  });

  it("no gradient, blur, vw or vh", () => {
    expect(declarations().filter((d) => /gradient|blur|backdrop/.test(`${d.prop}:${d.value}`)).map(show)).toEqual([]);
    expect(declarations().filter((d) => /\d(d|s|l)?v(w|h|min|max|i|b)\b/.test(d.value)).map(show)).toEqual([]);
  });

  it("colors by token: no hex, rgb(), hsl() or named color", () => {
    const colorProps = /^(color|background(-color)?|border(-[a-z]+)*|outline(-color)?|box-shadow|fill|stroke|text-shadow)$/;
    const literal = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|lab|lch)\(|\b(white|black|red|green|blue|gold|gray|grey|silver|yellow|orange|brown|navy)\b/i;
    expect(declarations().filter((d) => (colorProps.test(d.prop) || d.prop.startsWith("--")) && literal.test(d.value.replace(/var\([^)]*\)/g, ""))).map(show)).toEqual([]);
  });

  it("no shadow, outline or border on a highlighted row or card", () => {
    const onHl = rules().filter((r) => /\.hl(?![\w-])[^\s>+~]*$/.test(r.selector) || /\.row-hl[^\s>+~]*$/.test(r.selector));
    expect(onHl.length, "the scan finds the selected rows").toBeGreaterThan(0);
    const bad = onHl.flatMap((r) => Object.entries(r.decls).map(([prop, value]) => ({ selector: r.selector, prop, value }))).filter((d) => /^(box-shadow|outline.*|border(?!-radius).*)$/.test(d.prop) && !/^(0|none)$/.test(d.value));
    expect(bad.map(show)).toEqual([]);
  });

  it("GD13, ruling 2: the selection's gold bar is 6 px, the row's full height", () => {
    const bar = rules().find((r) => /\.row-hl::before$/.test(r.selector));
    expect(bar?.decls).toMatchObject({ width: "6px", top: "0", bottom: "0" });
    expect(rules().find((r) => /\.play-card::before$/.test(r.selector))?.decls).toMatchObject({ width: "6px" });
  });

  it("GD4, GD59: every font size goes through --text-scale (or --bar-scale, which is built from it)", () => {
    expect(styles).toMatch(/--bar-scale:\s*min\(var\(--text-scale\)/);
    expect(declarations().filter((d) => d.prop === "font-size" && !/var\(--(text|bar)-scale\)/.test(d.value)).map(show)).toEqual([]);
  });

  it("no em dash in the files this work added", () => {
    const files = ["game-day.css", "ui/stage.ts", "ui/menu-field.ts"].filter((p) => text(p).includes("\u2014"));
    expect(files).toEqual([]);
  });
});

// ---------------------------------------------------------------- what the two style sheets come to together

describe("GD5, GD9, GD26, GD27: styles.css then game-day.css, as they cascade", () => {
  let c: typeof Cascade;
  const env = { width: 1280, height: 720 };

  beforeAll(async () => {
    // css-cascade.ts reads one file and no bare [attr] or `:not(.a *)`: give it both sheets with those two written so it can.
    const dir = mkdtempSync(join(tmpdir(), "game-day-"));
    const file = join(dir, "both.css");
    writeFileSync(file, `${styles}\n${gameDay}`.replaceAll("html[data-stage]", 'html[data-staged="yes"]').replaceAll(":not(.clip-sheet *)", ":not(.in-clip-sheet)"));
    const was = process.env["PHONE_MENUS_CSS"];
    process.env["PHONE_MENUS_CSS"] = file;
    try {
      c = await import("./css-cascade");
    } finally {
      if (was === undefined) delete process.env["PHONE_MENUS_CSS"];
      else process.env["PHONE_MENUS_CSS"] = was;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  type Stage = "phone" | "desk" | "wide";
  const rootFor = (s: Stage, scale = 1): Cascade.El => c.el("html", s === "phone" ? ["layout-stacked"] : [], null, { "--text-scale": String(scale), "--display-k": "1" }, s === "phone" ? {} : { "data-stage": s, "data-staged": "yes" });
  const under = (root: Cascade.El, ...parts: string[]): Cascade.El => parts.reduce((p, cls) => c.el("div", cls.split("."), p), root);
  const size = (s: Stage, scale: number, ...parts: string[]): number => c.fontSizePx(under(rootFor(s, scale), ...parts), env);

  it("GD5: radii are 2, 3 and 4 on both stages; phones keep 6, 10 and 14; the pill is 999 everywhere", () => {
    const radii = (s: Stage): (string | null)[] => ["--radius-sm", "--radius-md", "--radius-lg", "--radius-pill"].map((p) => c.declaredValue(rootFor(s), p, env));
    expect(radii("phone")).toEqual(["6px", "10px", "14px", "999px"]);
    expect(radii("desk")).toEqual(["2px", "3px", "4px", "999px"]);
    expect(radii("wide")).toEqual(["2px", "3px", "4px", "999px"]);
  });

  it("GD9: a command's label is 28 px wide and 22 px at desk, times the text size", () => {
    for (const ts of [1, 1.25]) {
      expect(size("wide", ts, "panel.screen.wide", "ov-menu", "rows", "row", "label")).toBeCloseTo(28 * ts, 6);
      expect(size("desk", ts, "panel.screen", "ov-menu", "rows", "row", "label")).toBeCloseTo(22 * ts, 6);
    }
  });

  const cell = (kind: string, fit: readonly string[] = []): string[] => [["top-bar", ...fit].join("."), "bug", kind === "name" ? "cell.plate" : kind === "score" ? "cell.score-box" : "cell.seg", kind];
  const WIDE = [["name", 28], ["score", 56], ["clock", 30], ["bar-dd", 32], ["period", 18]] as const;

  it.each(WIDE)("GD26: the bug's %s is %i px on the wide stage, and today's size at desk", (kind, px) => {
    expect(size("wide", 1, ...cell(kind))).toBeCloseTo(px, 6);
    // Desk type is what styles.css alone gives (a root with no stage).
    const bare = c.el("html", [], null, { "--text-scale": "1" });
    expect(size("desk", 1, ...cell(kind))).toBe(c.fontSizePx(under(bare, ...cell(kind)), env));
    expect(size("desk", 1, ...cell(kind))).toBeLessThan(px);
  });

  it("GD26: the score is 56 at every text size, never more", () => {
    for (const ts of [1, 1.25, 1.5, 2]) expect(size("wide", ts, ...cell("score"))).toBe(56);
  });

  it("GD27: a fit step wins over the wide type: step 9's team names are 16 px times the bar scale, and step 8 shrinks the rest", () => {
    const upTo = (n: number): string[] => Array.from({ length: n }, (_, i) => `fit-${i + 1}`);
    expect(size("wide", 1, ...cell("name", upTo(9)))).toBeCloseTo(16 * 0.85, 6);
    for (const [kind] of WIDE) expect(size("wide", 1, ...cell(kind, upTo(8))), kind).toBeLessThan(size("wide", 1, ...cell(kind)));
    const plate = under(rootFor("wide"), ["top-bar", ...upTo(8)].join("."), "bug", "cell.plate");
    expect(c.declaredValue(plate, "padding", env)).toBe("0 8px");
    const box = under(rootFor("wide"), ["top-bar", ...upTo(8)].join("."), "bug", "cell.score-box");
    expect(c.declaredValue(box, "min-width", env)).toBe("52px");
  });

  it("GD25: the bar is 64 px, square, flush, on surface; on a phone none of it applies", () => {
    for (const s of ["desk", "wide"] as const) {
      const bug = under(rootFor(s), "top-bar", "bug");
      expect(c.lengthPx(bug, "height", env)).toBe(64);
      expect(c.declaredValue(bug, "border-radius", env)).toBe("0");
      expect(c.declaredValue(bug, "box-shadow", env)).toBe("none");
      const bar = under(rootFor(s), "top-bar");
      expect(c.declaredValue(bar, "padding", env)).toBe("0");
      expect(c.declaredValue(bar, "background", env)).toBe("var(--surface)");
    }
    expect(c.declaredValue(under(rootFor("phone"), "top-bar"), "background", env)).not.toBe("var(--surface)");
  });
});
