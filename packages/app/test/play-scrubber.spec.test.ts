// Test-writer's tests for the play scrub bar, from docs/specs/m2-play-scrubber.md (PS1 to PS20) and
// DESIGN.md's Look for the bar. They fill the gaps the engineer's scrub.test.ts leaves (the pure
// module: markers, track map, followCamera sweep): the Animator's record and scrub behavior (PS1,
// PS7, PS9, PS13) and the App's key handling and visibility (PS2, PS3, PS5, PS6, PS9 to PS14, PS16
// to PS18), run on the repo's fake DOM (there is no jsdom), with a real Animator under fake timers.
//
// Not covered here: PS8 pixels (needs a canvas), PS10's pointer capture in a browser, PS15 contrast
// and look (CSS), PS19 (perf figure), PS3's measured scrollHeight at 125% text (no layout engine).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uiDataOf } from "../src/engine/session";
import type { DecisionRequest, PlayEvent, Team } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { Flights } from "../src/ui/flights";
import { followCamera, layoutFor } from "../src/ui/layout";
import { openMenu } from "../src/ui/menu";
import { momentEnd, playMoment, type Moment } from "../src/ui/moments";
import { SCRUB_NAMES, scrubMarkers } from "../src/ui/scrub";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { COMPLETE, PUNT_RETURNED, RUN, TOUCHDOWN } from "./fixtures";
import { simGames } from "./sim-games";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, ctx);
const F = templates.field;
const layout = layoutFor(1280, 720, F);
const G = globalThis as unknown as Record<string, unknown>;

function stubCtx(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 7, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 });
      if (/^create/.test(k)) return () => ({ addColorStop: () => undefined });
      if (k === "getTransform") return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      return () => undefined;
    },
    set(t, k: string, v: unknown) {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const sceneOf = (tl: Timeline): FieldScene => ({ los: tl.los, firstDown: tl.firstDown, bottomName: "A", topName: "B", endZoneYards: 10 });

beforeEach(() => {
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------- the Animator

describe("the Animator's replay record and scrub (PS1, PS7, PS9, PS13)", () => {
  const rules = uiDataOf(prepared(), null, null).rules;
  const td: Moment = playMoment(TOUCHDOWN, { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments });
  const calls = { clock: 0, snap: 0, moment: 0 };
  const spies = { onClock: () => void calls.clock++, onSnap: () => void calls.snap++, onMoment: () => void calls.moment++ };
  const make = (): Animator => {
    G["window"] = { devicePixelRatio: 1 };
    const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
    return new Animator(cnv, () => layout, () => templates, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 }) as FrameOpts);
  };
  const played = async (tl: Timeline, speed: "1x" | "2x" | "skip" = "skip"): Promise<Animator> => {
    const a = make();
    const p = a.play(tl, sceneOf(tl), { speed, reducedMotion: false, ...spies });
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    return a;
  };
  beforeEach(() => {
    calls.clock = calls.snap = calls.moment = 0;
  });

  it("PS1: idle (either keepLast), still, restoreLast and replayMoment neither clear nor change the record", async () => {
    const tl = build(COMPLETE);
    const a = await played(tl);
    const rec = a.replayRecord();
    expect(rec?.tl).toBe(tl);
    a.idle(sceneOf(tl), true, false);
    expect(a.replayRecord()).toBe(rec);
    a.idle(sceneOf(tl), false, false);
    expect(a.replayRecord()).toBe(rec);
    a.still(build(RUN), sceneOf(tl), 0);
    expect(a.replayRecord()).toBe(rec);
    a.restoreLast(sceneOf(tl));
    expect(a.replayRecord()).toBe(rec);
    const p = a.replayMoment({ moment: td, ink: null }, { speed: "skip", reducedMotion: false, onMoment: () => undefined });
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(a.replayRecord()).toBe(rec);
  });

  it("PS1: the next play() replaces the record; before any play there is none", async () => {
    const a = make();
    expect(a.replayRecord()).toBeNull();
    const first = build(COMPLETE);
    const second = build(RUN);
    const p1 = a.play(first, sceneOf(first), { speed: "skip", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    await p1;
    expect(a.replayRecord()?.tl).toBe(first);
    const p2 = a.play(second, sceneOf(second), { speed: "skip", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    await p2;
    expect(a.replayRecord()?.tl).toBe(second);
  });

  it("PS1: after any scrub or replay, restoreLast gives the same frame, t and camera as before", async () => {
    const tl = build(COMPLETE);
    const a = await played(tl);
    a.restoreLast(sceneOf(tl));
    const before = { shown: a.shown(), cam: a.cameraY() };
    expect(before.shown?.t).toBe(tl.total);
    a.scrubTo(tl.snapAt + 200);
    a.scrubTo(tl.setAt);
    a.replay(tl.setAt + 100, 2, () => undefined);
    await vi.advanceTimersByTimeAsync(500);
    a.pauseReplay();
    a.scrubTo(tl.total - 50);
    a.endScrub();
    expect({ shown: a.shown(), cam: a.cameraY() }).toEqual(before);
    a.scrubTo(tl.snapAt + 300);
    a.restoreLast(sceneOf(tl));
    expect({ shown: a.shown(), cam: a.cameraY() }).toEqual(before);
    expect(a.scrubState()).toBeNull();
  });

  it("PS1: replayMoment gives the same frame, t and camera after a scrub as it did before one", async () => {
    const tl = build(TOUCHDOWN);
    const a = await played(tl);
    const momentFrame = async (): Promise<{ t: number | undefined; cam: number }> => {
      a.restoreLast(sceneOf(tl));
      const p = a.replayMoment({ moment: td, ink: null }, { speed: "skip", reducedMotion: false, onMoment: () => undefined });
      await vi.advanceTimersByTimeAsync(momentEnd(tl, td) - tl.liveEnd + 10);
      const f = { t: a.shown()?.t, cam: a.cameraY() };
      await vi.advanceTimersByTimeAsync(10_000);
      await p;
      return f;
    };
    const before = await momentFrame();
    a.scrubTo(tl.snapAt + 400);
    a.replay(tl.setAt, 1, () => undefined);
    await vi.advanceTimersByTimeAsync(300);
    a.endScrub();
    expect(await momentFrame()).toEqual(before);
  });

  it("PS7: the camera at the end of a play is followCamera at total with the play screen's visible yards", async () => {
    for (const ev of [COMPLETE, RUN, PUNT_RETURNED]) {
      const tl = build(ev);
      const a = await played(tl);
      expect(a.cameraY()).toBe(followCamera(tl, tl.total, layout.visibleYards, F.losFromTop, F.panEdgeYards));
    }
  });

  it("PS7: a scrub reaches the same camera forward and back, and a replay's frame has the camera of the same t scrubbed", async () => {
    const tl = build(COMPLETE);
    const a = await played(tl);
    const ts: number[] = [];
    for (let t = tl.setAt; t <= tl.total; t += 150) ts.push(t);
    const fwd = new Map<number, number>();
    for (const t of ts) {
      a.scrubTo(t);
      fwd.set(t, a.cameraY());
    }
    for (const t of [...ts].reverse()) {
      a.scrubTo(t);
      expect(a.cameraY(), `t=${t}`).toBe(fwd.get(t));
      expect(a.cameraY(), `t=${t}`).toBe(followCamera(tl, t, layout.visibleYards, F.losFromTop, F.panEdgeYards));
    }
    a.endScrub();
  });

  it("PS9: scrubbing, replaying to the end and ending the scrub never call onClock, onSnap or onMoment, and never start a play", async () => {
    const tl = build(TOUCHDOWN);
    const a = make();
    const p = a.play(tl, sceneOf(tl), { speed: "skip", reducedMotion: false, moment: { moment: td, ink: null }, ...spies });
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    const after = { ...calls };
    expect(after.moment).toBeGreaterThan(0);
    a.scrubTo(tl.snapAt);
    a.scrubTo(tl.liveEnd);
    a.replay(tl.setAt, 1, () => undefined);
    await vi.advanceTimersByTimeAsync(tl.total + 2000);
    expect(a.scrubState()).toEqual({ t: tl.total, replaying: false });
    a.scrubTo(tl.snapAt + 100);
    a.endScrub();
    a.restoreLast(sceneOf(tl));
    expect(calls).toEqual(after);
    expect(a.playing).toBe(false);
  });

  it("PS13: a replay runs at the speed it is given (2x covers twice the track in the same wall time), from the playhead", async () => {
    const tl = build(COMPLETE);
    const a = await played(tl);
    const run = async (speed: number, from: number): Promise<number> => {
      a.replay(from, speed, () => undefined);
      await vi.advanceTimersByTimeAsync(480);
      const t = a.scrubState()?.t as number;
      a.pauseReplay();
      return t - from;
    };
    const d1 = await run(1, tl.setAt);
    const d2 = await run(2, tl.setAt);
    expect(d1).toBeGreaterThan(400);
    expect(d1).toBeLessThan(520);
    expect(d2 / d1).toBeGreaterThan(1.8);
    expect(d2 / d1).toBeLessThan(2.2);
    a.endScrub();
  });

  it("PS13: a replay shows the carrier trail speed only while it runs; a still, a pause and the end have none", async () => {
    const tl = build(RUN);
    const a = await played(tl);
    a.scrubTo(tl.snapAt + 200);
    expect(a.replaySpeed()).toBeNull();
    a.replay(tl.snapAt, 1, () => undefined);
    expect(a.replaySpeed()).toBe(1);
    await vi.advanceTimersByTimeAsync(100);
    a.pauseReplay();
    expect(a.replaySpeed()).toBeNull();
    a.replay(tl.total - 100, 1, () => undefined);
    await vi.advanceTimersByTimeAsync(400);
    expect(a.scrubState()).toEqual({ t: tl.total, replaying: false });
    expect(a.replaySpeed()).toBeNull();
  });
});

// ---------------------------------------------------------------- the App

type Req = Extract<DecisionRequest, { kind: "offenseCall" }>;
interface Mounted {
  readonly h: ReturnType<typeof appHarness>;
  readonly app: ReturnType<typeof appHarness>["app"];
  readonly animator: Animator;
  readonly left: FakeEl;
  readonly panel: FakeEl;
  readonly sent: unknown[];
  readonly tl: Timeline;
  readonly scene: FieldScene;
  readonly rest: { shown: ReturnType<Animator["shown"]>; cam: number };
  bar(): { el: FakeEl; button: FakeEl; track: FakeEl; markers: readonly { t: number; name: string }[] } | null;
  key(k: string, extra?: Record<string, unknown>): { prevented: boolean };
  focusTrack(): void;
  fit(): void;
}

let windowFire: (type: string, e: unknown) => void = () => undefined;
let found: { g: ReturnType<typeof simGames>[number]; req: Req } | null = null;
function offenseRequest(): { g: ReturnType<typeof simGames>[number]; req: Req } {
  if (found !== null) return found;
  for (const g of simGames(6))
    for (const m of g.sent) if (m.t === "step" && m.request?.kind === "offenseCall" && m.request.state !== null) return (found = { g, req: m.request });
  throw new Error("no offense request in six simulated games");
}

interface MountOpts {
  readonly settings?: Record<string, unknown>;
  /** "rest" (this play's whistle frame), "away" (a possession change: another frame), "none" (no play yet). */
  readonly frame?: "rest" | "away" | "none";
  readonly event?: PlayEvent;
  /** The panel's bottom edge; the board's height follows it (default 720 gives a 451 px board). */
  readonly panelBottom?: number;
}

async function mount(o: MountOpts = {}): Promise<Mounted> {
  installFakeDom(1280, 720);
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const winListeners = new Map<string, ((e: unknown) => void)[]>();
  (G["window"] as Record<string, unknown>)["addEventListener"] = (t: string, fn: (e: unknown) => void): void => void winListeners.set(t, [...(winListeners.get(t) ?? []), fn]);
  (G["window"] as Record<string, unknown>)["removeEventListener"] = (t: string, fn: (e: unknown) => void): void => void winListeners.set(t, (winListeners.get(t) ?? []).filter((f) => f !== fn));
  windowFire = (t, e) => (winListeners.get(t) ?? []).forEach((f) => f(e));
  const { g, req } = offenseRequest();
  const h = appHarness({ matchup: g.matchup, human: g.human, events: [], settings: { reducedMotion: "off", ...o.settings } });
  const app = h.app;
  const animator = new Animator(new FakeEl("canvas") as unknown as HTMLCanvasElement, () => layout, () => templates, () => (app as unknown as { frameOpts(): never }).frameOpts());
  const sent: unknown[] = [];
  const board = new FakeEl("canvas");
  (board as unknown as { getContext(): CanvasRenderingContext2D }).getContext = stubCtx;
  const { FocusTrail } = await import("../src/ui/overlay");
  Object.assign(app, { animator, client: { send: (m: unknown) => void sent.push(m) }, menuEnter: null, previewKey: "", previewFrame: null, board, canvas2d: true, boardCompact: false, markCardHovered: false, scrubBar: null, scrubOn: false, scrubDrag: null, cardsRow: null, keyedSinceMove: false, cardTrail: new FocusTrail(), flights: new Flights(), intro: null, pressed: null, revealPending: false });
  Object.assign(app, { render: () => (app as unknown as { updatePreview(): void; fitBoard(): void }).updatePreview(), layoutNow: layout });
  (app as unknown as Record<string, unknown>)["render"] = () => {
    (app as unknown as { updatePreview(): void }).updatePreview();
    (app as unknown as { fitBoard(): void }).fitBoard();
  };
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  h.game["state"] = { ...st, trySpots: null, playCount: 1 };
  h.game["request"] = req;
  h.game["menu"] = openMenu(req);
  h.game["framePossession"] = st.possession;
  const tl = build(o.event ?? COMPLETE);
  const scene = (app as unknown as { sceneFor(p: Team, l: number, f: number | null): FieldScene }).sceneFor(st.possession, tl.los, null);
  // As the App's constructor wires it: the board, then the bar follows what the board shows.
  animator.onRedraw = () => {
    (app as unknown as { drawBoard(): void }).drawBoard();
    (app as unknown as { syncScrub(): void }).syncScrub();
  };
  if ((o.frame ?? "rest") === "none") animator.idle(scene, false, false);
  else {
    const p = animator.play(tl, scene, { speed: "skip", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    if (o.frame === "away") animator.idle(scene, false, false);
    else animator.restoreLast(scene);
  }
  const rest = { shown: animator.shown(), cam: animator.cameraY() };

  // The panel as render builds it: the plate, the left column (Last play card, then the board and the bar), the call column, the footer.
  const panel = h.panel;
  panel.classList.add("wide");
  panel.hidden = false;
  panel.rect = { left: 0, top: 0, width: 1280, height: o.panelBottom ?? 720, right: 1280, bottom: o.panelBottom ?? 720 };
  const plate = new FakeEl("section");
  plate.classList.add("situation-plate");
  plate.rect = { left: 0, top: 24, width: 1160, height: 64, right: 1160, bottom: 88 };
  const left = new FakeEl("div");
  left.classList.add("call-left");
  const report = new FakeEl("div");
  report.classList.add("ov-report");
  report.rect = { left: 0, top: 104, width: 560, height: 60, right: 560, bottom: 164 };
  const compact = new FakeEl("div");
  compact.classList.add("compact-card");
  report.append(compact);
  left.append(report);
  const menu = new FakeEl("div");
  menu.classList.add("ov-menu");
  const row = new FakeEl("button");
  row.setAttribute("data-i", "0");
  menu.append(row);
  const foot = (app as unknown as { footer(game: boolean): FakeEl }).footer(true);
  foot.rect = { left: 0, top: 0, width: 1160, height: 73, right: 1160, bottom: 73 };
  panel.append(plate, left, menu, foot);
  (G["document"] as Record<string, unknown>)["documentElement"] = new FakeEl("html");
  const m: Mounted = {
    h,
    app,
    animator,
    left,
    panel,
    sent,
    tl,
    scene,
    rest,
    bar: () => {
      const b = app["scrubBar"] as { el: FakeEl; button: FakeEl; track: FakeEl; markers: { t: number; name: string }[] } | null;
      return b !== null && b.el.isConnected ? b : null;
    },
    key: (k, extra = {}) => {
      const e = { key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, prevented: false, preventDefault(): void {
        this.prevented = true;
      }, ...extra };
      h.call("onKey", e);
      return e;
    },
    focusTrack: () => {
      (G["document"] as Record<string, unknown>)["activeElement"] = m.bar()?.track ?? null;
    },
    fit: () => h.call("fitBoard"),
  };
  (G["document"] as Record<string, unknown>)["activeElement"] = row;
  m.fit();
  return m;
}

const state = (m: Mounted): { t: number; replaying: boolean } | null => m.animator.scrubState();
const attr = (e: FakeEl, k: string): string | null => e.getAttribute(k);

describe("PS2: visibility", () => {
  it("shows in state 1 with a record: under the board in the left column, scrubbing the play just run", async () => {
    const m = await mount();
    const bar = m.bar();
    expect(bar).not.toBeNull();
    expect(bar?.el.parentElement).toBe(m.left);
    const kids = m.left.elements;
    // Last play card, then the board, then the bar (the bar is 8 px under the board).
    expect(kids.map((k) => k.tagName + "." + k.classes[0])).toEqual(["div.ov-report", "canvas.undefined", "div.scrub"]);
    expect(m.animator.replayRecord()?.tl).toBe(m.tl);
  });

  it("is absent with no replay record (first call of the game)", async () => {
    const m = await mount({ frame: "none" });
    expect(m.bar()).toBeNull();
    expect(m.panel.querySelectorAll(".scrub")).toHaveLength(0);
  });

  it("is absent in state 2 (an input on the first screen) and comes back at rest on Esc to the first screen", async () => {
    const m = await mount();
    expect(m.bar()).not.toBeNull();
    m.key("1");
    expect(m.bar()).toBeNull();
    expect(state(m)).toBeNull();
    m.key("Escape");
    expect(m.bar()).not.toBeNull();
    expect(state(m)).toBeNull();
    expect(m.bar()?.el.querySelector(".scrub-head")?.hidden).toBe(false);
  });

  it("is absent while a play animates, during auto-advance, and when the top of the stack is not the game", async () => {
    const m = await mount();
    m.app["animating"] = true;
    m.fit();
    expect(m.bar()).toBeNull();
    m.app["animating"] = false;
    m.app["autoAdvancing"] = true;
    m.fit();
    expect(m.bar()).toBeNull();
    m.app["autoAdvancing"] = false;
    m.fit();
    expect(m.bar()).not.toBeNull();
    (m.app["stack"] as unknown[]).push({ id: "pause" });
    m.fit();
    expect(m.bar()).toBeNull();
  });

  it("is absent when the record has no track (total not past setAt)", async () => {
    const m = await mount();
    const rec = m.animator.replayRecord() as { tl: Timeline };
    const flat = { ...rec.tl, total: rec.tl.setAt };
    Object.assign(m.animator, { record: { tl: flat, scene: m.scene } });
    m.fit();
    expect(m.bar()).toBeNull();
  });

  it("is absent when the board would keep under 180 px with the bar, and the board then keeps its full height", async () => {
    // Board height 200 without the bar (panel bottom 469): 160 with it.
    const m = await mount({ panelBottom: 469 });
    expect(m.bar()).toBeNull();
    const lay = m.app["boardShown"] as { boardH: number } | null;
    expect(lay?.boardH).toBe(200);
    // 220 without the bar: 180 with it, which is the floor.
    const ok = await mount({ panelBottom: 489 });
    expect(ok.bar()).not.toBeNull();
    expect((ok.app["boardShown"] as { boardH: number }).boardH).toBe(180);
  });

  it("is absent with no board (a one-column window)", async () => {
    const m = await mount();
    (G["window"] as Record<string, unknown>)["innerWidth"] = 700;
    m.fit();
    expect(m.bar()).toBeNull();
    expect(m.app["boardShown"]).toBeNull();
  });
});

describe("PS3: layout", () => {
  it("the board gives up 40 px (8 gap + 32 row) and the left column still fits the cards row", async () => {
    const plain = await mount({ frame: "none" });
    const withBar = await mount();
    const a = (plain.app["boardShown"] as { boardH: number }).boardH;
    const lay = withBar.app["boardShown"] as { boardH: number; top: number };
    expect(a - lay.boardH).toBe(40);
    // top + board + 8 + 32 <= legend top - 16 (CB5 with the bar).
    const legendTop = 720 - 73;
    expect(lay.top + lay.boardH + 40).toBeLessThanOrEqual(legendTop - 16);
    expect(withBar.bar()?.el.style["width"]).toBe(`${(withBar.app["boardShown"] as { boardW: number }).boardW}px`);
  });
});

describe("PS18: legend", () => {
  it("adds R Replay and , . Step after M Player cards while the bar shows, and takes them away with it", async () => {
    const m = await mount();
    const text = (): string => m.panel.querySelector(".keys-line")?.textContent ?? "";
    expect(text()).toMatch(/M\s*Player cards.*R\s*Replay.*,\s*\.\s*Step/);
    m.key("1");
    expect(m.panel.querySelectorAll(".scrub-key")).toHaveLength(0);
    expect(text()).not.toMatch(/Replay|Step/);
    const none = await mount({ frame: "none" });
    expect(none.panel.querySelector(".keys-line")?.textContent).not.toMatch(/Replay|Step/);
  });
});

describe("PS5, PS12, PS14: the bar at rest and its slider", () => {
  it("rests on the whistle frame: playhead at the end, track filled, readout is the whistle marker's name, frame untouched", async () => {
    const m = await mount();
    const bar = m.bar();
    expect(state(m)).toBeNull();
    expect(m.animator.shown()).toEqual(m.rest.shown);
    expect(m.animator.shown()?.t).toBe(m.tl.total);
    expect(bar?.el.querySelector(".scrub-head")?.style["left"]).toBe("100%");
    expect(bar?.el.querySelector(".scrub-fill")?.style["width"]).toBe("100%");
    const last = [...scrubMarkers(m.tl)].reverse().find((x) => x.t <= m.tl.total);
    const on = bar?.el.querySelectorAll(".name").filter((n) => n.has("on")).map((n) => n.getAttribute("data-name"));
    expect(on).toEqual([last?.name]);
  });

  it("the track is a slider with the spec's attributes", async () => {
    const m = await mount();
    const tr = (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).track;
    const span = m.tl.total - m.tl.setAt;
    expect(attr(tr, "role")).toBe("slider");
    expect(attr(tr, "aria-label")).toBe("Last play replay");
    expect(attr(tr, "aria-valuemin")).toBe("0");
    expect(attr(tr, "aria-valuemax")).toBe(String(Math.round(span)));
    expect(attr(tr, "aria-valuenow")).toBe(String(Math.round(span)));
    expect(attr(tr, "aria-valuetext")).toMatch(/^.+, 100% through the play$/);
    m.key(",");
    expect(attr(tr, "aria-valuenow")).toBe(String(Math.round(span - 100)));
    expect(attr(tr, "aria-valuetext")).toBe(`${attr(tr, "aria-valuetext")?.split(",")[0]}, ${Math.round(((span - 100) / span) * 100)}% through the play`);
  });

  it("every readout name is one of the allowed names or a timeline label's text; nothing is marked for read or miss", async () => {
    for (const ev of [COMPLETE, RUN, PUNT_RETURNED, TOUCHDOWN]) {
      const m = await mount({ event: ev });
      const allowed = new Set<string>([SCRUB_NAMES.before, SCRUB_NAMES.snap, SCRUB_NAMES.whistle, SCRUB_NAMES.flag, SCRUB_NAMES.away, ...m.tl.labels.map((l) => l.text)]);
      const names = (m.bar()?.el.querySelectorAll(".name") ?? []).map((n) => n.getAttribute("data-name") as string);
      expect(names.length).toBeGreaterThan(2);
      for (const n of names) expect(allowed.has(n), n).toBe(true);
      // One tick per marker, no more.
      expect(m.bar()?.el.querySelectorAll(".scrub-tick")).toHaveLength(scrubMarkers(m.tl).length);
      expect(m.bar()?.markers.every((x) => x.t >= m.tl.setAt && x.t <= m.tl.total)).toBe(true);
    }
  });

  it("DOM order puts the button, then the track (a slider with tabindex 0), after the Last play card and before the call sheet", async () => {
    const m = await mount();
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    expect(bar.el.elements[0]).toBe(bar.button);
    expect(bar.el.elements[1]).toBe(bar.track);
    expect(bar.button.tagName).toBe("button");
    expect(attr(bar.track, "tabindex")).toBe("0");
    const order = m.panel.all();
    expect(order.indexOf(m.left.querySelector(".ov-report") as FakeEl)).toBeLessThan(order.indexOf(bar.button));
    expect(order.indexOf(bar.track)).toBeLessThan(order.indexOf(m.panel.querySelector(".ov-menu") as FakeEl));
  });

  it("the button's label and glyph follow the replay state", async () => {
    const m = await mount();
    const b = (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).button;
    expect(attr(b, "aria-label")).toBe("Replay from here (R)");
    m.key("r");
    expect(attr(b, "aria-label")).toBe("Pause (R)");
    m.key("r");
    expect(attr(b, "aria-label")).toBe("Replay from here (R)");
  });
});

describe("PS11: global keys while the bar shows", () => {
  it(", and . move 100 ms, < and > jump between markers; none moves the highlight or arms a preview", async () => {
    const m = await mount();
    const total = m.tl.total;
    const e1 = m.key(",");
    expect(e1.prevented).toBe(true);
    expect(state(m)).toEqual({ t: total - 100, replaying: false });
    m.key(".");
    expect(state(m)?.t).toBe(total);
    m.key(".");
    expect(state(m)?.t).toBe(total);
    const stops = [...new Set([m.tl.setAt, ...scrubMarkers(m.tl).map((x) => x.t), total])].sort((a, b) => a - b);
    m.key("<");
    const prev = [...stops].reverse().find((s) => s < total) as number;
    expect(state(m)?.t).toBe(prev);
    m.key(">");
    expect(state(m)?.t).toBe(total);
    m.key("<");
    m.key("<");
    const t2 = [...stops].reverse().filter((s) => s < total)[1] ?? m.tl.setAt;
    expect(state(m)?.t).toBe(t2);
    expect(m.app["highlight"]).toBe(0);
    expect(m.app["previewArmed"]).toBe(false);
    expect(m.sent).toEqual([]);
  });

  it(", and . clamp at the start of the set", async () => {
    const m = await mount();
    m.focusTrack();
    m.key("Home");
    for (let i = 0; i < 5; i++) m.key(",");
    expect(state(m)?.t).toBe(m.tl.setAt);
  });

  it("with no bar the keys do nothing (state 2, no record)", async () => {
    const none = await mount({ frame: "none" });
    for (const k of [",", ".", "<", ">", "r", "R"]) none.key(k);
    expect(state(none)).toBeNull();
    const armed = await mount();
    armed.key("1");
    for (const k of [",", ".", "<", ">", "r"]) armed.key(k);
    expect(state(armed)).toBeNull();
  });

  it("with an overlay up or a player card open the bar's keys do nothing", async () => {
    const m = await mount();
    m.key(",");
    const at = state(m);
    (m.app["stack"] as unknown[]).push({ id: "pause" });
    m.key(",");
    m.key("r");
    expect(state(m)).toEqual(at);
    (m.app["stack"] as unknown[]).pop();
    m.app["markCard"] = "someone";
    m.key(".");
    m.key("r");
    expect(state(m)).toEqual(at);
  });

  it("R replays from the set when the playhead is at the end, ignores key repeat, and a second R pauses", async () => {
    const m = await mount();
    m.key("r", { repeat: true });
    expect(state(m)).toBeNull();
    m.key("R");
    expect(state(m)).toEqual({ t: m.tl.setAt, replaying: true });
    m.key("r", { repeat: true });
    expect(state(m)?.replaying).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(state(m)?.t).toBeGreaterThan(m.tl.setAt);
    m.key("r");
    const held = state(m);
    expect(held?.replaying).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(state(m)).toEqual(held);
  });

  it("R from a scrubbed playhead replays from there, not from the set", async () => {
    const m = await mount();
    m.focusTrack();
    m.key("Home");
    (G["document"] as Record<string, unknown>)["activeElement"] = null;
    m.key(">");
    const from = state(m)?.t as number;
    expect(from).toBeGreaterThan(m.tl.setAt);
    m.key("r");
    expect(state(m)?.t).toBe(from);
    await vi.advanceTimersByTimeAsync(100);
    expect(state(m)?.t).toBeGreaterThan(from);
  });
});

describe("PS12: the focused bar", () => {
  it("arrows, pages, Home and End drive the bar, never the menu", async () => {
    const m = await mount();
    m.focusTrack();
    m.key("Home");
    expect(state(m)?.t).toBe(m.tl.setAt);
    const from = m.tl.setAt;
    m.key("ArrowRight");
    expect(state(m)?.t).toBe(from + 100);
    m.key("ArrowUp");
    expect(state(m)?.t).toBe(from + 200);
    m.key("ArrowLeft");
    m.key("ArrowDown");
    expect(state(m)?.t).toBe(from);
    m.key("PageUp");
    expect(state(m)?.t).toBe(Math.min(m.tl.total, from + 1000));
    m.key("PageDown");
    expect(state(m)?.t).toBe(from);
    m.key("End");
    expect(state(m)?.t).toBe(m.tl.total);
    expect(m.app["highlight"]).toBe(0);
    expect(m.app["previewArmed"]).toBe(false);
    expect(m.sent).toEqual([]);
  });

  it("with focus elsewhere the arrows belong to the menu and leave the bar alone", async () => {
    const m = await mount();
    (G["document"] as Record<string, unknown>)["activeElement"] = null;
    m.key("ArrowDown");
    m.key("Home");
    m.key("PageUp");
    expect(state(m)).toBeNull();
    expect(m.app["previewArmed"]).toBe(true);
  });

  it("Space and Enter on the track replay or pause, and are not a menu pick", async () => {
    const m = await mount();
    m.focusTrack();
    m.key(" ");
    expect(state(m)?.replaying).toBe(true);
    m.key("Enter");
    expect(state(m)?.replaying).toBe(false);
    expect(m.sent).toEqual([]);
    expect(m.app["previewArmed"]).toBe(false);
  });

  it("Esc and Backspace end scrubbing: the resting frame and playhead, focus to the selected row, no pause menu, no Back", async () => {
    for (const k of ["Escape", "Backspace"]) {
      const m = await mount();
      m.focusTrack();
      m.key("Home");
      expect(state(m)).not.toBeNull();
      const stack = [...(m.app["stack"] as unknown[])];
      const menu = m.h.game["menu"];
      const e = m.key(k);
      expect(e.prevented).toBe(true);
      expect(state(m)).toBeNull();
      expect({ shown: m.animator.shown(), cam: m.animator.cameraY() }).toEqual(m.rest);
      expect(m.app["stack"]).toEqual(stack);
      expect(m.h.game["menu"]).toBe(menu);
      const row = m.panel.querySelector('button[data-i="0"]') as FakeEl;
      expect(row.focused).toBe(true);
      expect(m.bar()?.el.querySelector(".scrub-head")?.style["left"]).toBe("100%");
    }
  });

  it("render() keeps focus on the bar while it has it", async () => {
    const m = await mount();
    m.focusTrack();
    const row = m.panel.querySelector('button[data-i="0"]') as FakeEl;
    row.focused = false;
    m.fit();
    m.h.call("fitBoard");
    expect(row.focused).toBe(false);
    expect((G["document"] as Record<string, unknown>)["activeElement"]).toBe(m.bar()?.track);
  });
});

describe("PS6: rest-away", () => {
  it("shows the frame it shows today with no playhead, no fill and the readout 'Last play'", async () => {
    const m = await mount({ frame: "away" });
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    expect(bar).not.toBeNull();
    expect(m.animator.shown()?.tl).not.toBe(m.tl);
    expect(m.animator.shown()).toEqual(m.rest.shown);
    expect(bar.el.querySelector(".scrub-head")?.hidden).toBe(true);
    expect(bar.el.querySelector(".scrub-fill")?.style["width"]).toBe("0%");
    expect(attr(bar.track, "aria-valuetext")).toBe("Last play");
    expect(bar.el.querySelectorAll(".name").filter((n) => n.has("on")).map((n) => n.getAttribute("data-name"))).toEqual(["Last play"]);
    expect(state(m)).toBeNull();
  });

  const firstTouch: readonly [string, (m: Mounted) => void, (m: Mounted) => number][] = [
    [",", (m) => void m.key(","), (m) => m.tl.total],
    [".", (m) => void m.key("."), (m) => m.tl.total],
    ["<", (m) => void m.key("<"), (m) => m.tl.total],
    [">", (m) => void m.key(">"), (m) => m.tl.total],
    ["Home (focused)", (m) => (m.focusTrack(), void m.key("Home")), (m) => m.tl.total],
    ["End (focused)", (m) => (m.focusTrack(), void m.key("End")), (m) => m.tl.total],
  ];
  for (const [name, press, want] of firstTouch)
    it(`the first ${name} cuts to the last play at its end`, async () => {
      const m = await mount({ frame: "away" });
      press(m);
      expect(m.animator.shown()?.tl).toBe(m.tl);
      expect(state(m)?.t).toBe(want(m));
    });

  it("the first R replays from the set", async () => {
    const m = await mount({ frame: "away" });
    m.key("r");
    expect(m.animator.shown()?.tl).toBe(m.tl);
    expect(state(m)).toEqual({ t: m.tl.setAt, replaying: true });
  });

  it("a click or a drag on the track goes to the pointer's t (PS4 map, PS10)", async () => {
    const m = await mount({ frame: "away" });
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    const rail = bar.track.querySelector(".scrub-rail") as FakeEl;
    rail.rect = { left: 100, top: 0, width: 400, height: 6, right: 500, bottom: 6 };
    const pe = { button: 0, pointerId: 7, clientX: 300, preventDefault: () => undefined };
    Object.assign(bar.track, { setPointerCapture: () => undefined, releasePointerCapture: () => undefined, hasPointerCapture: () => true });
    const span = m.tl.total - m.tl.setAt;
    bar.track.fire("pointerdown", pe);
    expect(m.animator.shown()?.tl).toBe(m.tl);
    expect(state(m)?.t).toBeCloseTo(m.tl.setAt + span / 2, 6);
    // A drag redraws on the next animation frame, coalesced: three moves, one scrub.
    const scrubs: number[] = [];
    const orig = m.animator.scrubTo.bind(m.animator);
    m.animator.scrubTo = (t: number): void => (scrubs.push(t), orig(t));
    for (const x of [200, 250, 500]) bar.track.fire("pointermove", { ...pe, clientX: x });
    expect(scrubs).toEqual([]);
    await vi.advanceTimersByTimeAsync(20);
    expect(scrubs).toEqual([m.tl.total]);
    // Past the track's ends clamps; release leaves it paused at that t and focus goes to the selected row.
    bar.track.fire("pointerup", { ...pe, clientX: -50 });
    expect(state(m)).toEqual({ t: m.tl.setAt, replaying: false });
    expect((m.panel.querySelector('button[data-i="0"]') as FakeEl).focused).toBe(true);
  });

  it("Esc, Backspace (focused) or a state 2 input gives back exactly the resting frame", async () => {
    for (const how of ["Escape", "Backspace", "state2"]) {
      const m = await mount({ frame: "away" });
      m.key(".");
      expect(m.animator.shown()?.tl).toBe(m.tl);
      if (how === "state2") {
        m.app["previewArmed"] = true;
        m.h.call("updatePreview");
      } else {
        m.focusTrack();
        m.key(how);
      }
      expect(state(m), how).toBeNull();
      expect({ shown: m.animator.shown(), cam: m.animator.cameraY() }, how).toEqual(m.rest);
    }
  });
});

describe("PS9: no side effects", () => {
  it("scrubbing and replay send nothing to the worker, set neither animating nor autoAdvancing, and leave the game view alone", async () => {
    const m = await mount();
    const keep = ["lastPlay", "result", "cardResult", "drive", "save", "why", "calls", "eventLines", "state", "request", "menu"] as const;
    const snap = keep.map((k) => m.h.game[k]);
    for (const k of [",", ".", "<", ">", "r"]) m.key(k);
    m.focusTrack();
    for (const k of ["Home", "End", "ArrowLeft", "PageDown", " "]) m.key(k);
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.sent).toEqual([]);
    expect(m.app["animating"]).toBe(false);
    expect(m.app["autoAdvancing"]).toBe(false);
    expect(keep.map((k) => m.h.game[k])).toEqual(snap);
    expect(m.animator.playing).toBe(false);
  });

  it("every menu key works during a replay: a number key moves the menu and stops the replay", async () => {
    const m = await mount();
    m.key("r");
    expect(state(m)?.replaying).toBe(true);
    const before = m.h.game["menu"];
    m.key("1");
    expect(m.h.game["menu"]).not.toBe(before);
    expect(state(m)).toBeNull();
    expect(m.bar()).toBeNull();
  });

  it("an overlay stops the replay and keeps its position; the bar ignores keys while it is up", async () => {
    const m = await mount();
    m.key(",");
    m.key("r");
    await vi.advanceTimersByTimeAsync(200);
    const t = state(m)?.t as number;
    expect(t).toBeGreaterThan(m.tl.setAt);
    (m.app["stack"] as unknown[]).push({ id: "box", tab: "Game log" });
    m.fit();
    expect(state(m)).toEqual({ t: expect.closeTo(t, -2), replaying: false });
    const held = state(m);
    await vi.advanceTimersByTimeAsync(500);
    expect(state(m)).toEqual(held);
    m.key(",");
    expect(state(m)).toEqual(held);
  });
});

describe("PS13: replay", () => {
  it("runs at the speed setting and Skip replays at 1x; it never loops and ends paused at the whistle frame", async () => {
    const rate = async (speed: string): Promise<number> => {
      const m = await mount({ settings: { speed } });
      m.key("r");
      await vi.advanceTimersByTimeAsync(480);
      return (state(m)?.t as number) - m.tl.setAt;
    };
    const one = await rate("1x");
    const two = await rate("2x");
    const skip = await rate("skip");
    expect(two / one).toBeGreaterThan(1.8);
    expect(two / one).toBeLessThan(2.2);
    expect(skip / one).toBeGreaterThan(0.9);
    expect(skip / one).toBeLessThan(1.1);
    const m = await mount({ settings: { speed: "2x" } });
    m.key("r");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state(m)).toEqual({ t: m.tl.total, replaying: false });
    expect(m.animator.replaySpeed()).toBeNull();
    expect(attr((m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).button, "aria-label")).toBe("Replay from here (R)");
    // At the end, R starts from the set again.
    m.key("r");
    expect(state(m)).toEqual({ t: m.tl.setAt, replaying: true });
  });

  it("the button's click toggles it, a keyboard click (detail 0) is left to the key, and focus returns to the selected row", async () => {
    const m = await mount();
    const b = (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).button;
    b.fire("click", { detail: 0 });
    expect(state(m)).toBeNull();
    b.fire("click", { detail: 1 });
    expect(state(m)?.replaying).toBe(true);
    expect((m.panel.querySelector('button[data-i="0"]') as FakeEl).focused).toBe(true);
    b.fire("click", { detail: 1 });
    expect(state(m)?.replaying).toBe(false);
  });
});

describe("PS16: player cards", () => {
  it("pressing on the bar closes a card opened by hover, but not one opened with M", async () => {
    const m = await mount();
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    const rail = bar.track.querySelector(".scrub-rail") as FakeEl;
    rail.rect = { left: 0, top: 0, width: 400, height: 6, right: 400, bottom: 6 };
    Object.assign(bar.track, { setPointerCapture: () => undefined, releasePointerCapture: () => undefined, hasPointerCapture: () => false });
    const press = (): void => bar.track.fire("pointerdown", { button: 0, pointerId: 1, clientX: 100, preventDefault: () => undefined });
    m.app["markCard"] = "p1";
    m.app["markCardHovered"] = true;
    press();
    expect(m.app["markCard"]).toBeNull();
    m.app["markCard"] = "p1";
    m.app["markCardHovered"] = false;
    press();
    expect(m.app["markCard"]).toBe("p1");
  });

  it("the shown frame's marks are the scrubbed frame's: board marks follow the playhead", async () => {
    const m = await mount();
    const at = (t: number): string => {
      m.animator.scrubTo(t);
      return JSON.stringify(m.animator.marks());
    };
    expect(at(m.tl.setAt)).not.toBe(at(m.tl.total));
    expect(at(m.tl.snapAt + 300)).toBe(at(m.tl.snapAt + 300));
  });
});

describe("PS7 at the board: the last play's frame follows the ball at the board's own visible length", () => {
  it("at rest and scrubbed the board's camera is followCamera(tl, t, boardH / sB); a preview keeps boardCamera", async () => {
    const m = await mount();
    const lay = m.app["boardShown"] as { boardH: number; sB: number };
    const vis = lay.boardH / lay.sB;
    const camAt = (): number => (m.app["boardView"] as { cameraY: number }).cameraY;
    expect(camAt()).toBe(followCamera(m.tl, m.tl.total, vis, F.losFromTop, F.panEdgeYards));
    for (const t of [m.tl.setAt, m.tl.snapAt, m.tl.snapAt + 500, m.tl.liveEnd, m.tl.total]) {
      m.animator.scrubTo(t);
      expect(camAt(), `t=${t}`).toBe(followCamera(m.tl, t, vis, F.losFromTop, F.panEdgeYards));
    }
    // Same camera by dragging backward as forward.
    m.animator.scrubTo(m.tl.liveEnd);
    const fwd = camAt();
    m.animator.scrubTo(m.tl.total);
    m.animator.scrubTo(m.tl.liveEnd);
    expect(camAt()).toBe(fwd);
  });
});

describe("PS17: reduced motion", () => {
  it("steps and jumps show still frames; R and the button say why replay is off and start nothing; the button is off", async () => {
    const m = await mount({ settings: { reducedMotion: "on" } });
    const b = (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).button;
    expect(attr(b, "aria-disabled")).toBe("true");
    expect(b.has("off")).toBe(true);
    m.key(",");
    m.key("<");
    expect(state(m)?.replaying).toBe(false);
    expect(state(m)?.t).toBeLessThan(m.tl.total);
    const want = "Replay is off with reduced motion. Step with , and .";
    m.key("r");
    expect(m.app["status"]).toBe(want);
    expect(state(m)?.replaying).toBe(false);
    m.app["status"] = "";
    b.fire("click", { detail: 1 });
    expect(m.app["status"]).toBe(want);
    await vi.advanceTimersByTimeAsync(2000);
    expect(state(m)?.replaying).toBe(false);
    const stay = state(m);
    await vi.advanceTimersByTimeAsync(2000);
    expect(state(m)).toEqual(stay);
  });

  it("with reduced motion off the button is on", async () => {
    const m = await mount({ settings: { reducedMotion: "off" } });
    expect(attr((m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).button, "aria-disabled")).toBe("false");
  });
});

describe("regressions found after the first review", () => {
  it("Esc back to the first screen through render() puts the bar at rest (playhead at the end, not rest-away)", async () => {
    const m = await mount();
    const read = (): { text: string | null; head: boolean | undefined; left: string | undefined; shown: unknown } => {
      const b = m.bar();
      return { text: b === null ? null : attr(b.track, "aria-valuetext"), head: b?.el.querySelector(".scrub-head")?.hidden, left: b?.el.querySelector(".scrub-head")?.style["left"], shown: m.animator.shown()?.tl === m.tl };
    };
    const first = read();
    expect(first).toMatchObject({ head: false, left: "100%", shown: true });
    expect(first.text).not.toBe("Last play");
    m.key("1");
    expect(m.bar()).toBeNull();
    m.key("Escape");
    const back = read();
    expect(back.text).not.toBeNull();
    expect(back.text).not.toBe("Last play");
    expect(back).toEqual(first);
    expect(m.bar()?.el.querySelectorAll(".name").filter((n) => n.has("on")).map((n) => n.getAttribute("data-name"))).not.toEqual(["Last play"]);
  });

  it("a new or resumed game has no replay record: the first call shows no bar", async () => {
    const m = await mount();
    expect(m.bar()).not.toBeNull();
    const { g } = offenseRequest();
    const first = g.sent.find((x) => x.t === "step");
    if (first === undefined || first.t !== "step") throw new Error("no step message");
    // A resumed game, and a new one (another seed); a same-seed step is not fresh.
    for (const resumed of [true, false]) {
      const again = await mount();
      expect(again.animator.replayRecord()).not.toBeNull();
      // Reach the fresh branch of onStep; what it does after the reset is not under test here.
      try {
        await again.h.call<Promise<void>>("onStep", { ...first, resumed, matchup: resumed ? first.matchup : { ...first.matchup, seed: first.matchup.seed + 1 } });
      } catch {
        /* the harness has no worker or storage for the rest of onStep */
      }
      expect(again.animator.replayRecord(), `resumed ${resumed}`).toBeNull();
      expect(again.animator.scrubState()).toBeNull();
      (again.app as unknown as { render(): void }).render();
      expect(again.bar(), `resumed ${resumed}`).toBeNull();
    }
  });

  it("a drag ends on any release: after a rebuild mid-drag, a pointerup off the track ends it and a later hover never scrubs", async () => {
    const m = await mount();
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    const rail = bar.track.querySelector(".scrub-rail") as FakeEl;
    rail.rect = { left: 0, top: 0, width: 400, height: 6, right: 400, bottom: 6 };
    Object.assign(bar.track, { setPointerCapture: () => undefined, releasePointerCapture: () => undefined, hasPointerCapture: () => false });
    const span = m.tl.total - m.tl.setAt;
    bar.track.fire("pointerdown", { button: 0, buttons: 1, pointerId: 3, clientX: 100, preventDefault: () => undefined });
    expect(bar.el.has("dragging")).toBe(true);
    // The panel is rebuilt mid-drag (the capture is lost with the old element).
    m.fit();
    m.h.call("fitBoard");
    // The button comes up somewhere else: the window hears it, the track does not.
    windowFire("pointerup", { pointerId: 3, clientX: 900 });
    expect(bar.el.has("dragging")).toBe(false);
    expect(m.app["scrubDrag"]).toBeNull();
    const held = { shown: m.animator.shown(), t: state(m)?.t };
    expect(held.t).toBeCloseTo(m.tl.setAt + span * 0.25, 6);
    bar.track.fire("pointermove", { pointerId: 3, buttons: 0, clientX: 350 });
    await vi.advanceTimersByTimeAsync(50);
    expect({ shown: m.animator.shown(), t: state(m)?.t }).toEqual(held);
  });

  it("a hover with no button down ends a drag that the release missed, and does not scrub", async () => {
    const m = await mount();
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    const rail = bar.track.querySelector(".scrub-rail") as FakeEl;
    rail.rect = { left: 0, top: 0, width: 400, height: 6, right: 400, bottom: 6 };
    Object.assign(bar.track, { setPointerCapture: () => undefined, releasePointerCapture: () => undefined, hasPointerCapture: () => false });
    bar.track.fire("pointerdown", { button: 0, buttons: 1, pointerId: 4, clientX: 100, preventDefault: () => undefined });
    const held = state(m)?.t;
    bar.track.fire("pointermove", { pointerId: 4, buttons: 0, clientX: 380 });
    await vi.advanceTimersByTimeAsync(50);
    expect(bar.el.has("dragging")).toBe(false);
    expect(state(m)?.t).toBe(held);
  });
});
