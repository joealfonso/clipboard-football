// Test-writer's tests for phone layout chunk 4, replay mode on phones, written from the spec
// (docs/specs/m2-phone-layout.md: Decisions 7, 8 and 12; Layout, Replay mode; the screen and key
// tables; "Open question 9" (decided by Joseph 2026-12-06); PH16 (replay parts), PH18, PH22, PH23;
// rulings R7, R9, R12; DESIGN.md Layout, Phones; docs/specs/m2-play-scrubber.md PS6, PS9, PS16, PS17),
// not from the build. The engineer's own tests are in phone-replay.test.ts; these cover what they
// leave out: the buttons against the keys, the 8 px settle through pointer events, hold-to-repeat in
// timer time, Done and system back (frame, camera, focus), the unreachable call sheet, PS9, PS16 and
// PS17 in the mode, the PH22 frames through a real Animator, the R9 four-row fit across column
// heights, and rotation in the mode.
//
// The repo has no jsdom: like play-scrubber.spec.test.ts these run the App's own methods on the fake
// DOM (fake-dom.ts) with a real Animator under fake timers. What none of that can measure is left to
// a browser or device check (PH33): real track widths and the 32 px edge on a notched screen, the
// glyphs' pixels, the field's window height in replay mode, back-gesture edges, and a scripted game.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FromWorker } from "../src/engine/protocol";
import type { SaveData, SaveReplay } from "../src/engine/session";
import type { GameEvent, PlayEvent } from "../src/engine/types";
import { Flights } from "../src/ui/flights";
import { markPositions, viewOf } from "../src/ui/field";
import { Animator } from "../src/ui/animator";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { followCamera, layoutFor, NO_INSETS } from "../src/ui/layout";
import { shortGeometry, shortLayout, stackedGeometry, stackedLayout } from "../src/ui/phone";
import { FocusTrail } from "../src/ui/overlay";
import { jumpT, SCRUB, scrubMarkers, stepT, trackShare } from "../src/ui/scrub";
import { lastPlaySheetScreen } from "../src/ui/screens";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { appHarness, FakeEl, installFakeDom, TEMPLATES, type AppHarness } from "./fake-dom";
import { simGame } from "./sim-games";

const root = join(import.meta.dirname, "../../..");
const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
const G = globalThis as unknown as Record<string, unknown>;
const F = TEMPLATES.field;
type Any = Record<string, unknown>;

// ---------------------------------------------------------------- css helpers (spec numbers, not the build's literals)

/** The declarations of every rule whose selector list holds `sel` exactly, joined in source order. */
function decls(sel: string): string {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m !== null; m = re.exec(css)) {
    const sels = (m[1] as string).replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((s) => s.trim());
    if (sels.includes(sel)) out.push(m[2] as string);
  }
  return out.join("\n");
}
/** One property's last value in a block of declarations, or null. */
function prop(block: string, name: string): string | null {
  const all = [...block.matchAll(new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+);`, "g"))];
  return all.length === 0 ? null : (all[all.length - 1] as RegExpMatchArray)[1]?.trim() ?? null;
}
/** The fixed px a CSS length list adds on one side (the safe-area vars and calc wrappers aside). */
function fixedPx(value: string): number {
  return [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].reduce((a, m) => a + Number(m[1]), 0);
}
/** A shorthand's [top, right, bottom, left] terms (split on spaces outside parentheses). */
function sides(value: string): [string, string, string, string] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of value.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === " " && depth === 0) {
      if (cur !== "") parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur !== "") parts.push(cur);
  const [a = "0", b = a, c = a, d = b] = parts;
  return [a, b, c, d];
}

// ---------------------------------------------------------------- mounting a phone game on the fake DOM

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
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
});
afterEach(() => {
  vi.useRealTimers();
});

const TRACK_W = 326; // 390 less 32 px each side, the spec's track at 390
const game = simGame(2);
const ctxOf = (hh: AppHarness): TimelineCtx => hh.call<TimelineCtx>("timelineCtx");

/** The first play with a long enough span and a tick well away from every other tick on a 326 px track. */
function pickPlay(): { ev: PlayEvent; tl: Timeline; isolated: number[] } {
  installFakeDom(390, 660);
  const hh = appHarness({ matchup: game.matchup, human: game.human });
  for (const ev of game.plays) {
    if (ev.play.kind === "extraPoint" || (ev.play.kind === "noPlay" && ev.offense.call === "extraPoint")) continue;
    const tl = timeline({ event: ev, runoffSeconds: 0 }, TEMPLATES, ctxOf(hh));
    if (tl.total - tl.setAt < 3000) continue;
    const ms = scrubMarkers(tl);
    const xs = ms.map((m) => trackShare(tl, m.t) * TRACK_W);
    const isolated = ms.filter((m, i) => xs.every((x, j) => j === i || Math.abs(x - (xs[i] as number)) >= 24) && (xs[i] as number) > 24 && (xs[i] as number) < TRACK_W - 24).map((m) => m.t);
    if (ms.length >= 3 && isolated.length >= 1) return { ev, tl, isolated };
  }
  throw new Error("no play with a long span and an isolated tick in the sim game");
}
const chosen = pickPlay();

/** Replay mode's chrome as the fake DOM holds it (the App's replayDom). */
interface Chrome {
  strip: FakeEl;
  gap: FakeEl;
  bar: { el: FakeEl; track: FakeEl; button: FakeEl; buttons: Record<string, FakeEl>; markers: { t: number; name: string }[] };
}

interface Mounted {
  readonly hh: AppHarness;
  readonly animator: Animator;
  readonly tl: Timeline;
  readonly sent: unknown[];
  readonly spied: string[];
  readonly panel: FakeEl;
  readonly line: FakeEl;
  readonly stripLast: FakeEl;
  readonly mode: "stacked" | "short";
  readonly calls: { scrubTo: number[]; at: number[] };
  key(k: string, extra?: Any): { prevented: boolean };
  /** A tap: press and lift inside the element. */
  tap(el: FakeEl): void;
  chrome(): Chrome;
  state(): { t: number; replaying: boolean } | null;
  openFromSheet(): void;
  /** Opens the mode by R, then pauses on t0 (when given). */
  enter(t0?: number): void;
  resize(w: number, h: number): void;
}

async function mount(o: { size?: readonly [number, number]; reduced?: boolean; speed?: "1x" | "2x" | "skip"; record?: boolean; lastPlay?: boolean; lineHidden?: boolean } = {}): Promise<Mounted> {
  const [w, hgt] = o.size ?? [390, 660];
  installFakeDom(w, hgt);
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const win = G["window"] as Any;
  win["setTimeout"] = (fn: () => void, ms?: number): unknown => setTimeout(fn, ms);
  win["clearTimeout"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const mode = hgt >= w ? "stacked" : "short";
  const hh = appHarness({ matchup: game.matchup, human: game.human, settings: { reducedMotion: o.reduced === true ? "on" : "off", speed: o.speed ?? "1x" } });
  const app = hh.app as Any;
  const sent: unknown[] = [];
  const spied: string[] = [];
  const tl = chosen.tl;
  const sg = mode === "stacked" ? stackedGeometry(w, hgt, NO_INSETS) : null;
  const sh = mode === "short" ? shortGeometry(w, hgt, NO_INSETS) : null;
  const layout = sg !== null ? stackedLayout(sg, F) : shortLayout(sh as NonNullable<typeof sh>, F);
  const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
  const animator = new Animator(cnv, () => app["layoutNow"] as never, () => TEMPLATES, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 }) as FrameOpts);
  const calls = { scrubTo: [] as number[], at: [] as number[] };
  const realScrubTo = animator.scrubTo.bind(animator);
  animator.scrubTo = (t: number): void => {
    calls.scrubTo.push(t);
    calls.at.push(performance.now());
    realScrubTo(t);
  };
  animator.onRedraw = () => undefined;
  Object.assign(app, {
    animator,
    layoutModeNow: mode,
    phoneGeo: sg,
    shortGeo: sh,
    layoutNow: layout,
    phoneWin: null,
    phoneScreen: null,
    replay: null,
    replayDrag: null,
    replaySwitchFrom: null,
    replayWin: null,
    replayChrome: null,
    stack: [{ id: "game" }],
    inputMode: "touch",
    reducedQuery: { matches: false },
    client: { send: (m: unknown) => void sent.push(m) },
    clicks: { cancel: () => undefined },
    screenTrail: { close: () => null },
    cardTrail: new FocusTrail(),
    markCard: null,
    ranks: new Map(),
    box: null,
    renderPhoneRail: () => undefined,
    render: () => void 0,
  });
  for (const name of ["persist", "setPlayText", "showCommitted"]) app[name] = () => void spied.push(name);
  Object.assign(hh.game, { menu: {}, lastPlay: o.lastPlay === false ? null : chosen.ev, cardResult: o.lastPlay === false ? "" : "A result", result: "A result" });
  if (o.record !== false) {
    const p = animator.play(tl, sceneOf(tl), { speed: "skip", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    animator.restoreLast(sceneOf(tl));
  }
  // The calling screen's panel, with the Last play line and the strip's Last play button.
  const line = new FakeEl("section");
  line.className = "ov-report phone-last";
  line.setAttribute("data-form", o.lineHidden === true ? "hidden" : "full");
  const stripLast = new FakeEl("button");
  stripLast.className = "strip-btn strip-last";
  hh.panel.append(line, stripLast);
  const key = (k: string, extra: Any = {}): { prevented: boolean } => {
    const e = { key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, prevented: false, preventDefault(): void {
      this.prevented = true;
    }, ...extra };
    hh.call("onKey", e);
    return e;
  };
  const m: Mounted = {
    hh,
    animator,
    tl,
    sent,
    spied,
    panel: hh.panel,
    line,
    stripLast,
    mode,
    calls,
    key,
    tap(el) {
      el.rect = { left: 0, top: 0, width: 44, height: 44, right: 44, bottom: 44 };
      const e = { button: 0, pointerId: 1, pointerType: "touch", clientX: 10, clientY: 10, detail: 1, preventDefault: () => undefined };
      el.fire("pointerdown", e);
      el.fire("pointerup", e);
      el.fire("click", e);
    },
    chrome() {
      const c = hh.call<unknown>("replayDom") as Chrome;
      const rail = c.bar.track.querySelector(".scrub-rail") as FakeEl;
      if (rail.rect.width === 0) rail.rect = { left: 32, top: 0, width: TRACK_W, height: 6, right: 32 + TRACK_W, bottom: 6 };
      return c;
    },
    state: () => animator.scrubState(),
    openFromSheet() {
      (app["stack"] as unknown[]).push({ id: "details" });
      hh.call("pick", "R");
    },
    enter(t0) {
      key("r");
      if (t0 !== undefined) animator.scrubTo(t0);
    },
    resize(nw, nh) {
      const wnd = G["window"] as Any;
      wnd["innerWidth"] = nw;
      wnd["innerHeight"] = nh;
      hh.call("onResize");
    },
  };
  m.chrome();
  return m;
}

const stateEq = (a: { t: number; replaying: boolean } | null, b: { t: number; replaying: boolean } | null, tol = 0): void => {
  expect(a === null).toBe(b === null);
  if (a !== null && b !== null) {
    expect(a.replaying).toBe(b.replaying);
    expect(Math.abs(a.t - b.t)).toBeLessThanOrEqual(tol);
  }
};
const rowsOf = (m: Mounted): { key: string; label: string; on?: boolean; reason?: string }[] => (m.hh.call<{ rows: { key: string; label: string; on?: boolean; reason?: string }[] }>("screenModel")).rows;
const SIZES: readonly (readonly [number, number])[] = [[390, 660], [320, 480], [750, 360], [656, 300]];

// ---------------------------------------------------------------- PH23: the sheet's rows, through the App

describe("PH23, Decision 7, Open question 9: the Last play sheet's rows in the App, both modes", () => {
  it.each(SIZES)("at %ix%i the sheet is Copy details, Game log, Replay, Back, in that order, all on with a record", async (w, h) => {
    const m = await mount({ size: [w, h] });
    (m.hh.app["stack"] as unknown[]).push({ id: "details" });
    const rows = rowsOf(m);
    expect(rows.map((r) => [r.key, r.label])).toEqual([["1", "Copy details"], ["2", "Game log"], ["R", "Replay"], ["Esc", "Back"]]);
    expect(rows.every((r) => r.on !== false)).toBe(true);
  });

  it("a play with no record: Replay is off (not removed) with 'no replay for this play'; Back is still the fourth row", async () => {
    const m = await mount({ record: false });
    (m.hh.app["stack"] as unknown[]).push({ id: "details" });
    const rows = rowsOf(m);
    expect(rows.map((r) => r.key)).toEqual(["1", "2", "R", "Esc"]);
    expect(rows[2]?.on).toBe(false);
    expect(rows[2]?.reason).toMatch(/^no replay for this play\.?$/i);
    expect(rows[0]?.on).not.toBe(false);
    expect(rows[3]).toMatchObject({ key: "Esc", label: "Back" });
  });

  it("before the first play: Replay is off with Copy details' reason, 'no play yet'", async () => {
    const m = await mount({ record: false, lastPlay: false });
    (m.hh.app["stack"] as unknown[]).push({ id: "details" });
    const rows = rowsOf(m);
    expect(rows.map((r) => r.key)).toEqual(["1", "2", "R", "Esc"]);
    expect(rows[2]).toMatchObject({ on: false, reason: "no play yet" });
    expect(rows[0]).toMatchObject({ on: false, reason: "no play yet" });
  });

  it("under reduced motion the row is on", async () => {
    const m = await mount({ reduced: true });
    (m.hh.app["stack"] as unknown[]).push({ id: "details" });
    expect(rowsOf(m)[2]?.on).not.toBe(false);
  });

  it("a rotation with the sheet open keeps the rows and their order (Replay stays third)", async () => {
    const m = await mount({ size: [390, 660] });
    (m.hh.app["stack"] as unknown[]).push({ id: "details" });
    const before = rowsOf(m).map((r) => r.key);
    m.resize(750, 360);
    expect(rowsOf(m).map((r) => r.key)).toEqual(before);
    expect(rowsOf(m)[2]?.label).toBe("Replay");
  });

  it("the pure sheet model: off reasons for the three states, and nothing but the four rows", () => {
    expect(lastPlaySheetScreen({ hasPlay: true, hasReplay: true }).rows).toHaveLength(4);
    expect(lastPlaySheetScreen({ hasPlay: true, hasReplay: false }).rows[2]).toMatchObject({ label: "Replay", on: false });
    expect(lastPlaySheetScreen({ hasPlay: false, hasReplay: false }).rows[2]).toMatchObject({ label: "Replay", on: false, reason: "no play yet" });
  });

  it("the Last play line has no Replay control in any form: no button inside it, no 'Replay' in its text or label", async () => {
    const m = await mount();
    const line = m.hh.call<FakeEl>("phoneLastPlay", m.hh.game);
    expect(line.querySelectorAll("button")).toEqual([]);
    expect(line.textContent).not.toMatch(/replay/i);
    expect(line.getAttribute("aria-label") ?? "").not.toMatch(/replay/i);
    // Its one target is the line itself, which opens the sheet.
    expect(line.getAttribute("role")).toBe("button");
  });
});

// ---------------------------------------------------------------- PH23: entering at the set, at the speed setting

describe("PH23, Layout (Replay mode): R and the row start at setAt at the speed setting", () => {
  it.each(SIZES)("at %ix%i R on the calling screen opens the mode at setAt, replaying; the sheet is not on the stack", async (w, h) => {
    const m = await mount({ size: [w, h] });
    m.key("r");
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: true });
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
    expect(m.hh.app["replay"]).not.toBeNull();
  });

  it("the sheet's row (key R with the sheet up) starts at setAt too, and the sheet is gone on the mode's first frame", async () => {
    const m = await mount();
    m.openFromSheet();
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: true });
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
  });

  it("it runs at the speed setting: 2x covers about twice the span of 1x in the same time", async () => {
    const rate = async (speed: "1x" | "2x"): Promise<number> => {
      const m = await mount({ speed });
      m.key("r");
      await vi.advanceTimersByTimeAsync(480);
      return (m.state()?.t as number) - m.tl.setAt;
    };
    const one = await rate("1x");
    const two = await rate("2x");
    expect(one).toBeGreaterThan(300);
    expect(two / one).toBeGreaterThan(1.8);
    expect(two / one).toBeLessThan(2.2);
  });

  it("it plays once to the whistle and ends paused at the end; it never loops", async () => {
    const m = await mount({ speed: "2x" });
    m.key("r");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.state()).toEqual({ t: m.tl.total, replaying: false });
  });
});

// ---------------------------------------------------------------- PH23: the five buttons do exactly R , . < >

describe("PH23: the five buttons do exactly R, comma, period, < and >", () => {
  const MID = (m: Mounted): number => {
    // A time between the snap and the whistle that is not on a marker and has markers each side.
    const ms = scrubMarkers(m.tl);
    const a = (ms[0] as { t: number }).t;
    const b = (ms[1] as { t: number }).t;
    return (a + b) / 2;
  };

  it("previous marker equals '<' and next marker equals '>' from several playheads, and each lands on a marker or an end", async () => {
    const stops = (m: Mounted): number[] => [m.tl.setAt, ...scrubMarkers(m.tl).map((x) => x.t), m.tl.total];
    for (const frac of [0.05, 0.3, 0.5, 0.8, 0.97]) {
      const t0Of = (m: Mounted): number => m.tl.setAt + frac * (m.tl.total - m.tl.setAt);
      for (const [name, k, dir] of [["prevMarker", "<", -1], ["nextMarker", ">", 1]] as const) {
        const a = await mount();
        a.enter(t0Of(a));
        a.key(k);
        const viaKey = a.state();
        const b = await mount();
        b.enter(t0Of(b));
        b.tap(b.chrome().bar.buttons[name] as FakeEl);
        stateEq(b.state(), viaKey);
        expect(viaKey?.replaying).toBe(false);
        expect(stops(a)).toContain(viaKey?.t);
        expect(viaKey?.t).toBe(jumpT(a.tl, scrubMarkers(a.tl), t0Of(a), dir));
        // Direction: strictly toward it.
        if (dir > 0) expect(viaKey?.t as number).toBeGreaterThan(t0Of(a));
        else expect(viaKey?.t as number).toBeLessThan(t0Of(a));
      }
    }
  });

  it("step back equals ',' (minus 100 ms) and step forward equals '.' (plus 100 ms), still frames, one step per tap", async () => {
    for (const [name, k, d] of [["stepBack", ",", -100], ["stepForward", ".", 100]] as const) {
      const a = await mount();
      const t0 = MID(a);
      a.enter(t0);
      a.key(k);
      expect(a.state()).toEqual({ t: stepT(a.tl, t0, d), replaying: false });
      const b = await mount();
      b.enter(t0);
      b.tap(b.chrome().bar.buttons[name] as FakeEl);
      await vi.advanceTimersByTimeAsync(2000);
      // One tap is one step, however long it stays on screen afterwards.
      expect(b.state()).toEqual({ t: stepT(b.tl, t0, d), replaying: false });
    }
  });

  it("the play button equals R: from a paused playhead it replays from there; pressed again it pauses where it is; from the end it starts at setAt", async () => {
    const run = async (via: "key" | "button"): Promise<{ started: { t: number; replaying: boolean } | null; later: { t: number; replaying: boolean } | null; paused: { t: number; replaying: boolean } | null; fromEnd: { t: number; replaying: boolean } | null }> => {
      const m = await mount();
      const press = (): void => (via === "key" ? void m.key("r") : m.tap(m.chrome().bar.buttons["play"] as FakeEl));
      m.enter(MID(m));
      press();
      const started = m.state();
      await vi.advanceTimersByTimeAsync(300);
      const later = m.state();
      press();
      await vi.advanceTimersByTimeAsync(500);
      const paused = m.state();
      m.animator.scrubTo(m.tl.total);
      press();
      const fromEnd = m.state();
      return { started, later, paused, fromEnd };
    };
    const k = await run("key");
    const b = await run("button");
    expect(k.started).toEqual({ t: MID(await mount()), replaying: true });
    stateEq(b.started, k.started);
    stateEq(b.later, k.later);
    expect((k.later?.t as number) - (k.started?.t as number)).toBeGreaterThan(200);
    stateEq(b.paused, k.paused);
    expect(k.paused?.replaying).toBe(false);
    // Paused where it was pressed: a later time does not move it.
    expect(k.paused?.t).toBeCloseTo(k.later?.t as number, -2);
    stateEq(b.fromEnd, k.fromEnd);
    expect(k.fromEnd?.t).toBe(chosen.tl.setAt);
    expect(k.fromEnd?.replaying).toBe(true);
  });

  it("each button has the spec's name for its key (aria-label), in the spec's order, and no button is a disc or a 'Replay from here' desktop button", async () => {
    const m = await mount();
    const b = m.chrome().bar.el.querySelectorAll("button").map((x) => x.getAttribute("aria-label"));
    expect(b).toEqual(["Previous marker", "Step back", "Replay", "Step forward", "Next marker"]);
    m.key("r");
    expect(m.chrome().bar.button.getAttribute("aria-label")).toBe("Pause");
  });
});

// ---------------------------------------------------------------- PH23: hold-to-repeat

describe("PH23: the step buttons repeat after a 400 ms hold, then every 100 ms", () => {
  const hold = async (name: "stepBack" | "stepForward", releaseWith: "pointerup" | "pointercancel" | "pointerleave" | "lostpointercapture" | null, heldMs: number) => {
    const m = await mount();
    const span = m.tl.total - m.tl.setAt;
    expect(span).toBeGreaterThan(2500);
    m.enter(name === "stepBack" ? m.tl.total : m.tl.setAt);
    m.calls.scrubTo.length = 0;
    m.calls.at.length = 0;
    const btn = m.chrome().bar.buttons[name] as FakeEl;
    const down = { button: 0, pointerId: 1, pointerType: "touch", clientX: 10, clientY: 10, detail: 0, preventDefault: () => undefined };
    const t0 = performance.now();
    btn.fire("pointerdown", down);
    await vi.advanceTimersByTimeAsync(heldMs);
    if (releaseWith !== null) btn.fire(releaseWith, down);
    const during = [...m.calls.at].map((x) => x - t0);
    await vi.advanceTimersByTimeAsync(1000);
    return { m, during, total: m.calls.at.length };
  };

  it("one step on the press, none for 399 ms, then one every 100 ms until it is let go", async () => {
    const r = await hold("stepForward", "pointerup", 1000);
    // The press steps at once.
    expect(r.during[0]).toBe(0);
    // Nothing between the press and 400 ms.
    expect(r.during.filter((x) => x > 0 && x < 400)).toEqual([]);
    // The repeats start at 400 ms (a 100 ms-late reading, 500, would also be a wait of 400 before repeating), then are 100 ms apart.
    const repeats = r.during.slice(1);
    expect(repeats.length).toBeGreaterThanOrEqual(6);
    expect(repeats[0] as number).toBeGreaterThanOrEqual(400);
    expect(repeats[0] as number).toBeLessThanOrEqual(500);
    for (let i = 1; i < repeats.length; i++) expect((repeats[i] as number) - (repeats[i - 1] as number)).toBe(100);
    // Released at 1000 ms: nothing more after it.
    expect(r.total).toBe(r.during.length);
    const finalT = (r.m.state()?.t as number) - r.m.tl.setAt;
    expect(finalT).toBe((r.during.length) * 100);
  });

  it("step back repeats the same way, toward setAt, and stops at the end of the track", async () => {
    const r = await hold("stepBack", "pointerup", 1000);
    expect(r.during.filter((x) => x > 0 && x < 400)).toEqual([]);
    expect(r.m.tl.total - (r.m.state()?.t as number)).toBe(r.during.length * 100);
    // A hold longer than the track just stops at the start.
    const m = await mount();
    m.enter(m.tl.setAt + 250);
    const btn = m.chrome().bar.buttons["stepBack"] as FakeEl;
    btn.fire("pointerdown", { button: 0, pointerId: 1, detail: 0, preventDefault: () => undefined });
    await vi.advanceTimersByTimeAsync(2000);
    expect(m.state()?.t).toBe(m.tl.setAt);
    btn.fire("pointerup", { button: 0, pointerId: 1 });
  });

  it.each(["pointerup", "pointercancel", "pointerleave", "lostpointercapture"] as const)("a %s before 400 ms stops it: exactly the one step", async (type) => {
    const r = await hold("stepForward", type, 300);
    expect(r.total).toBe(1);
  });

  it("a release in the middle of the repeats stops them at once", async () => {
    const r = await hold("stepForward", "pointerup", 650);
    // Steps at 0, 400, 500, 600.
    expect(r.during).toEqual([0, 400, 500, 600]);
    expect(r.total).toBe(4);
  });

  it("a hold of the other step button after the first one's release starts its own 400 ms wait", async () => {
    const m = await mount();
    m.enter(MIDOF(m));
    const fwd = m.chrome().bar.buttons["stepForward"] as FakeEl;
    const back = m.chrome().bar.buttons["stepBack"] as FakeEl;
    const e = { button: 0, pointerId: 1, detail: 0, preventDefault: () => undefined };
    fwd.fire("pointerdown", e);
    await vi.advanceTimersByTimeAsync(350);
    fwd.fire("pointerup", e);
    back.fire("pointerdown", e);
    m.calls.at.length = 0;
    await vi.advanceTimersByTimeAsync(350);
    // 350 ms into the second hold: still only the press step (taken before the log was cleared).
    expect(m.calls.at).toEqual([]);
    back.fire("pointerup", e);
  });
});
function MIDOF(m: Mounted): number {
  return m.tl.setAt + (m.tl.total - m.tl.setAt) / 2;
}

// ---------------------------------------------------------------- PH23: the 8 px settle, through the pointer

describe("PH23: a release within 8 px of a tick settles on its marker; at 9 px it does not", () => {
  const release = async (m: Mounted, markerT: number, offsetPx: number) => {
    m.enter();
    const c = m.chrome();
    const rail = c.bar.track.querySelector(".scrub-rail") as FakeEl;
    const x = rail.rect.left + trackShare(m.tl, markerT) * rail.rect.width + offsetPx;
    const e = (cx: number): Any => ({ button: 0, pointerId: 7, pointerType: "touch", clientX: cx, preventDefault: () => undefined });
    // Press well away from every tick, then slide to the release point and lift.
    const start = rail.rect.left + 2;
    c.bar.track.fire("pointerdown", e(start));
    c.bar.track.fire("pointermove", e((start + x) / 2));
    c.bar.track.fire("pointermove", e(x));
    await vi.advanceTimersByTimeAsync(40);
    c.bar.track.fire("pointerup", e(x));
    await vi.advanceTimersByTimeAsync(40);
    return { t: m.state()?.t as number, free: m.tl.setAt + ((x - rail.rect.left) / rail.rect.width) * (m.tl.total - m.tl.setAt) };
  };

  it.each([-7, -3, 0, 3, 7])("released %i px from the tick it lands exactly on the marker's time", async (off) => {
    for (const markerT of chosen.isolated) {
      const m = await mount();
      const r = await release(m, markerT, off);
      expect(r.t, `marker ${markerT} at ${off}px`).toBe(markerT);
    }
  });

  it.each([-9, -12, 9, 12])("released %i px from the tick it stays where the finger was let go", async (off) => {
    for (const markerT of chosen.isolated) {
      const m = await mount();
      const r = await release(m, markerT, off);
      expect(r.t).not.toBe(markerT);
      expect(r.t).toBeCloseTo(r.free, 4);
    }
  });

  it("a drag leaves it paused, and a press during the replay pauses it where it was pressed", async () => {
    const m = await mount();
    m.key("r");
    await vi.advanceTimersByTimeAsync(300);
    const c = m.chrome();
    const rail = c.bar.track.querySelector(".scrub-rail") as FakeEl;
    c.bar.track.fire("pointerdown", { button: 0, pointerId: 3, clientX: rail.rect.left + 5, preventDefault: () => undefined });
    expect(m.state()?.replaying).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    const t = m.state()?.t as number;
    c.bar.track.fire("pointerup", { button: 0, pointerId: 3, clientX: rail.rect.left + 5 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.state()).toEqual({ t, replaying: false });
  });
});

// ---------------------------------------------------------------- PH23, R7, PH18: the track's geometry and touch-action

describe("PH23, R7, PH18: the track sits 32 px from the screen edges, 44 px tall, with touch-action pinch-zoom", () => {
  const panel = decls(".scrub.phone-scrub");
  const track = decls(".phone-scrub .scrub-track");
  const pad = sides(prop(panel, "padding") ?? "0");
  const mar = sides(prop(track, "margin") ?? "0");

  it("the panel runs the full width of the screen (no margin), so its padding and the track's margin are the edge", () => {
    expect(fixedPx(prop(panel, "margin") ?? "0")).toBe(0);
    // And in stacked the rail's element spans the window: left and width are the geometry's.
    for (const [w, h] of [[390, 660], [320, 480], [430, 860]] as const) {
      const g = stackedGeometry(w, h, NO_INSETS);
      expect(g.width).toBe(w);
    }
  });

  it("left and right: fixed padding plus fixed margin is 32 px each side (the safe-area inset is counted once, on top)", () => {
    expect(fixedPx(pad[3]) + fixedPx(mar[3])).toBe(32);
    expect(fixedPx(pad[1]) + fixedPx(mar[1])).toBe(32);
    expect(pad[3]).toMatch(/safe-left/);
    expect(pad[1]).toMatch(/safe-right/);
    expect(mar[3]).not.toMatch(/safe/);
  });

  it("the touch area is 44 px tall, and the track fills the width between", () => {
    expect(prop(track, "height")).toBe("44px");
    expect(prop(decls(".scrub-track"), "flex")).toBe("1");
  });

  it("touch-action is pinch-zoom on the track (inherited from .scrub-track, never overridden), and no rule anywhere sets none (PH18)", () => {
    expect(prop(decls(".scrub-track"), "touch-action")).toBe("pinch-zoom");
    expect(prop(track, "touch-action")).toBeNull();
    expect(css).not.toMatch(/touch-action:\s*none/);
  });

  it("the five buttons are 44 by 44 and 12 px apart", () => {
    expect(prop(decls(".phone-scrub .scrub-button"), "width")).toBe("44px");
    expect(prop(decls(".phone-scrub .scrub-button"), "height")).toBe("44px");
    expect(prop(decls(".phone-scrub .scrub-buttons"), "gap")).toBe("12px");
  });

  it("the Done button is a 44 px target", () => {
    expect(prop(decls(".strip-btn"), "min-width")).toBe("44px");
    expect(prop(decls(".strip-btn"), "min-height")).toBe("44px");
  });

  it("the track is a slider element the pointer drives with capture, in the panel's order: readout, track, buttons", async () => {
    const m = await mount();
    const c = m.chrome();
    expect(c.bar.el.elements.map((e) => e.classes[0])).toEqual(["scrub-readout", "scrub-track", "scrub-buttons"]);
    expect(c.bar.track.getAttribute("role")).toBe("slider");
  });
});

// ---------------------------------------------------------------- the strip line

describe("Layout, Replay mode: the strip line reads 'Replay: last play' with Done at the right end", () => {
  it("the line is exactly 'Replay: last play'; Done is the last thing in it; it holds no down, Menu or Last play button", async () => {
    const m = await mount();
    const { strip } = m.chrome();
    const title = strip.querySelector(".replay-title") as FakeEl;
    expect(title.textContent).toBe("Replay: last play");
    const buttons = strip.querySelectorAll("button");
    // The Paths toggle sits before Done (docs/specs/m2-hide-paths-replay-toggle.md, AC 11).
    expect(buttons.map((b) => b.textContent)).toEqual(["Paths", "Done"]);
    expect(strip.elements[0]).toBe(title);
    // Done (now the last of the two) is in the strip's last element.
    expect(strip.elements[strip.elements.length - 1]?.contains(buttons[buttons.length - 1])).toBe(true);
    // Decision 14: replay mode replaces the strip's down with its own line.
    expect(strip.querySelectorAll(".sit-dd")).toEqual([]);
    expect(strip.textContent).not.toMatch(/Menu|Last play button/);
  });
});

// ---------------------------------------------------------------- Done and system back

describe("PH23: Done and system back return to the calling screen with the exact resting frame, camera and focus", () => {
  const frame = (m: Mounted): string => JSON.stringify({ marks: m.animator.marks(), ball: m.animator.ballX(), cam: m.animator.cameraY(), shown: m.animator.shown()?.t, state: m.animator.scrubState() });

  for (const via of ["Done", "system back"] as const) {
    it.each(SIZES)(`${via} at %ix%i: calling screen, not the sheet; the resting frame and camera come back after watching, stepping and dragging`, async (w, h) => {
      const m = await mount({ size: [w, h] });
      const rest = frame(m);
      const cam = m.animator.cameraY();
      m.openFromSheet();
      await vi.advanceTimersByTimeAsync(700);
      m.key(".");
      m.key(">");
      const c = m.chrome();
      const rail = c.bar.track.querySelector(".scrub-rail") as FakeEl;
      c.bar.track.fire("pointerdown", { button: 0, pointerId: 2, clientX: rail.rect.left + 100, preventDefault: () => undefined });
      c.bar.track.fire("pointerup", { button: 0, pointerId: 2, clientX: rail.rect.left + 100 });
      expect(frame(m)).not.toBe(rest);
      if (via === "Done") m.tap(c.strip.querySelector(".strip-done") as FakeEl);
      else m.hh.call("systemEscape");
      expect(m.hh.app["replay"] ?? null).toBeNull();
      // The calling screen: the game screen alone on the stack, no sheet and no pause menu.
      expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
      expect(m.animator.scrubState()).toBeNull();
      expect(frame(m)).toBe(rest);
      expect(m.animator.cameraY()).toBe(cam);
      expect(m.sent).toEqual([]);
    });
  }

  it("focus lands on the Last play line when it shows", async () => {
    const m = await mount();
    m.key("r");
    m.tap(m.chrome().strip.querySelector(".strip-done") as FakeEl);
    expect(m.line.focused).toBe(true);
    expect(m.stripLast.focused).toBe(false);
  });

  it("focus lands on the strip's Last play button when the line is hidden", async () => {
    const m = await mount({ lineHidden: true });
    m.key("r");
    m.hh.call("systemEscape");
    expect(m.stripLast.focused).toBe(true);
    expect(m.line.focused).toBe(false);
  });

  it("Done during a replay in progress stops it and returns the resting frame", async () => {
    const m = await mount();
    const rest = frame(m);
    m.key("r");
    await vi.advanceTimersByTimeAsync(400);
    expect(m.state()?.replaying).toBe(true);
    m.tap(m.chrome().strip.querySelector(".strip-done") as FakeEl);
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.animator.scrubState()).toBeNull();
    expect(frame(m)).toBe(rest);
  });

  it("a held step button's repeat does not outlive Done", async () => {
    const m = await mount();
    m.key("r");
    m.animator.scrubTo(m.tl.setAt + 500);
    const fwd = m.chrome().bar.buttons["stepForward"] as FakeEl;
    fwd.fire("pointerdown", { button: 0, pointerId: 1, detail: 0, preventDefault: () => undefined });
    m.tap(m.chrome().strip.querySelector(".strip-done") as FakeEl);
    m.calls.scrubTo.length = 0;
    await vi.advanceTimersByTimeAsync(2000);
    expect(m.calls.scrubTo).toEqual([]);
  });

  it("the mode can be entered again after Done, from the start", async () => {
    const m = await mount();
    m.key("r");
    await vi.advanceTimersByTimeAsync(500);
    m.hh.call("systemEscape");
    m.key("r");
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: true });
  });
});

// ---------------------------------------------------------------- the call sheet is unreachable

describe("PH23, Layout (Replay mode): the call sheet can't be reached in the mode", () => {
  it.each(["1", "2", "3", "4", "5", "6", "7", "t", "T", "Enter", " ", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"])("key %j picks nothing, moves no highlight, arms no preview, leaves the menu and the worker alone", async (k) => {
    const m = await mount();
    m.key("r");
    const menu = m.hh.game["menu"];
    let picked = 0;
    Object.assign(m.hh.app, { pick: () => void picked++, pickInGame: () => void picked++, answer: () => void picked++ });
    const hi = m.hh.app["highlight"];
    m.key(k);
    expect(picked).toBe(0);
    expect(m.hh.game["menu"]).toBe(menu);
    expect(m.hh.app["highlight"]).toBe(hi);
    expect(m.hh.app["previewArmed"]).toBe(false);
    expect(m.sent).toEqual([]);
    expect(m.hh.app["replay"]).not.toBeNull();
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
  });

  it("Esc ends the mode (Done) and does not open the pause menu or go back a menu", async () => {
    const m = await mount();
    m.key("r");
    m.key("Escape");
    expect(m.hh.app["replay"] ?? null).toBeNull();
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
    expect(m.hh.game["menu"]).toEqual({});
  });
});

// ---------------------------------------------------------------- PS9

describe("PS9 in the mode: no worker message, no state change", () => {
  const snap = (m: Mounted): string => JSON.stringify({ g: ["lastPlay", "result", "cardResult", "drive", "save", "why", "calls", "eventLines", "state", "request", "events"].map((k) => m.hh.game[k]), s: m.hh.app["settings"], status: m.hh.app["status"], an: [m.hh.app["animating"], m.hh.app["autoAdvancing"], m.hh.app["autoPlay"]] });

  it("a full session (open from the sheet, play, every button and key, drag, play to the end, Done) sends nothing and changes no game state", async () => {
    const m = await mount();
    const before = snap(m);
    m.openFromSheet();
    await vi.advanceTimersByTimeAsync(400);
    const b = m.chrome().bar.buttons as Record<string, FakeEl>;
    for (const name of ["playPause", "prevMarker", "nextMarker", "stepBack", "stepForward", "play"]) if (b[name] !== undefined) m.tap(b[name] as FakeEl);
    for (const k of [",", ".", "<", ">", "r", "r", "Home", "End"]) m.key(k);
    const rail = m.chrome().bar.track.querySelector(".scrub-rail") as FakeEl;
    for (const x of [40, 120, 220]) {
      m.chrome().bar.track.fire("pointerdown", { button: 0, pointerId: 4, clientX: rail.rect.left + x, preventDefault: () => undefined });
      m.chrome().bar.track.fire("pointermove", { button: 0, pointerId: 4, clientX: rail.rect.left + x + 10 });
      await vi.advanceTimersByTimeAsync(40);
      m.chrome().bar.track.fire("pointerup", { button: 0, pointerId: 4, clientX: rail.rect.left + x + 10 });
    }
    m.key("r");
    await vi.advanceTimersByTimeAsync(60_000);
    m.tap(m.chrome().strip.querySelector(".strip-done") as FakeEl);
    expect(m.sent).toEqual([]);
    expect(m.spied).toEqual([]);
    expect(snap(m)).toBe(before);
  });

  it("while the mode is up animating and autoAdvancing stay false and the animator never starts a play", async () => {
    const m = await mount();
    m.key("r");
    for (const ms of [0, 100, 500, 3000]) {
      await vi.advanceTimersByTimeAsync(ms);
      expect(m.hh.app["animating"]).toBe(false);
      expect(m.hh.app["autoAdvancing"]).toBe(false);
      expect(m.animator.playing).toBe(false);
    }
  });
});

// ---------------------------------------------------------------- PS16

describe("PS16 in the mode: a player card pauses the replay and closing it resumes", () => {
  it("opening a card freezes the playhead for as long as it is open; closing it carries on from the same t", async () => {
    const m = await mount();
    m.key("r");
    await vi.advanceTimersByTimeAsync(400);
    const t = m.state()?.t as number;
    expect(t).toBeGreaterThan(m.tl.setAt + 300);
    m.hh.call("openMarkCard", "p1");
    const frozen = m.state()?.t as number;
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.state()?.t).toBe(frozen);
    expect(frozen - t).toBeLessThan(40);
    m.hh.call("closeMarkCard");
    await vi.advanceTimersByTimeAsync(400);
    expect((m.state()?.t as number) - frozen).toBeGreaterThan(300);
    // It plays on to the whistle and stops there.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.state()).toEqual({ t: m.tl.total, replaying: false });
  });

  it("a card opened on a paused playhead leaves it where it is, and opening it does not end the mode", async () => {
    const m = await mount();
    m.key("r");
    m.animator.scrubTo(MIDOF(m));
    m.hh.call("openMarkCard", "p1");
    await vi.advanceTimersByTimeAsync(2000);
    expect(m.state()).toEqual({ t: MIDOF(m), replaying: false });
    expect(m.hh.app["replay"]).not.toBeNull();
  });

  it("the shown frame's marks are the playhead's: the board's marks at the set and at the whistle differ", async () => {
    const m = await mount();
    m.key("r");
    m.animator.scrubTo(m.tl.setAt);
    const a = JSON.stringify(m.animator.marks());
    m.animator.scrubTo(m.tl.total);
    expect(JSON.stringify(m.animator.marks())).not.toBe(a);
  });
});

// ---------------------------------------------------------------- PS17

describe("PS17 in the mode: reduced motion shows stills, the play button is off with its reason, stepping, markers and drag work", () => {
  it("the Replay row is on and opens the mode on the set's still: nothing plays, however long it waits", async () => {
    const m = await mount({ reduced: true });
    m.openFromSheet();
    expect(m.hh.app["replay"]).not.toBeNull();
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: false });
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: false });
  });

  it("R on the calling screen opens it on the still too", async () => {
    const m = await mount({ reduced: true });
    m.key("r");
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: false });
  });

  it("the play button is off (aria-disabled, off class); pressing it, or R, starts nothing and puts the reason in the readout", async () => {
    const m = await mount({ reduced: true });
    m.key("r");
    const bar = m.chrome().bar;
    expect(bar.button.getAttribute("aria-disabled")).toBe("true");
    expect(bar.button.has("off")).toBe(true);
    const shown = (): string => bar.el.querySelectorAll(".name").filter((n) => n.has("on")).map((n) => n.textContent).join("|");
    m.tap(bar.button);
    expect(shown()).toMatch(/Replay is off with reduced motion/);
    m.key("r");
    expect(shown()).toMatch(/Replay is off with reduced motion/);
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.state()).toEqual({ t: m.tl.setAt, replaying: false });
    expect(m.sent).toEqual([]);
  });

  it("with reduced motion off the play button is on", async () => {
    const m = await mount();
    m.key("r");
    const bar = m.chrome().bar;
    expect(bar.button.getAttribute("aria-disabled")).toBe("false");
    expect(bar.button.has("off")).toBe(false);
  });

  it("stepping, the marker jumps, drag and Home and End work as still frames", async () => {
    const m = await mount({ reduced: true });
    m.key("r");
    const b = m.chrome().bar.buttons as Record<string, FakeEl>;
    m.tap(b["stepForward"] as FakeEl);
    expect(m.state()).toEqual({ t: m.tl.setAt + 100, replaying: false });
    m.tap(b["nextMarker"] as FakeEl);
    const next = jumpT(m.tl, scrubMarkers(m.tl), m.tl.setAt + 100, 1);
    expect(m.state()).toEqual({ t: next, replaying: false });
    m.key(",");
    expect(m.state()).toEqual({ t: next - 100, replaying: false });
    m.tap(b["prevMarker"] as FakeEl);
    expect(m.state()?.t as number).toBeLessThan(next - 100);
    const rail = m.chrome().bar.track.querySelector(".scrub-rail") as FakeEl;
    m.chrome().bar.track.fire("pointerdown", { button: 0, pointerId: 5, clientX: rail.rect.left + 200, preventDefault: () => undefined });
    m.chrome().bar.track.fire("pointerup", { button: 0, pointerId: 5, clientX: rail.rect.left + 200 });
    expect(m.state()?.t).toBeCloseTo(m.tl.setAt + (200 / TRACK_W) * (m.tl.total - m.tl.setAt), 3);
    m.key("End");
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.state()?.replaying).toBe(false);
  });

  it("a stepped still draws the same frame as the same t reached by a drag (PS8)", async () => {
    const m = await mount({ reduced: true });
    m.key("r");
    const t = m.tl.setAt + 300;
    m.animator.scrubTo(t);
    const viaCall = JSON.stringify([m.animator.marks(), m.animator.cameraY()]);
    m.animator.scrubTo(m.tl.total);
    m.animator.scrubTo(m.tl.setAt);
    m.key(".");
    m.key(".");
    m.key(".");
    expect(JSON.stringify([m.animator.marks(), m.animator.cameraY()])).toBe(viaCall);
  });
});

// ---------------------------------------------------------------- PH22

// Decision 12 and the save's replay hint (docs/DECISIONS.md, "Save: the last play's replay inputs",
// Joseph 2026-12-07). The oracle is the record the live onStep path actually kept for each step's last
// play, never a guess at the run-off. The resumed App is fed the way the worker feeds it on Continue:
// one resumed step with the whole log and the stored save.

type StepMsg = Extract<FromWorker, { t: "step" }>;
interface LiveStep {
  readonly m: StepMsg;
  readonly events: readonly GameEvent[];
  readonly last: PlayEvent;
  readonly live: Timeline;
  readonly save: SaveData;
}

/** An animator that keeps what play() and setRecord() are given, and draws nothing. */
function recordingAnimator(): { anim: Record<string, unknown>; rec: () => Timeline | null } {
  let record: Timeline | null = null;
  const own: Record<string, unknown> = {
    play: (tl: Timeline) => {
      record = tl;
      return Promise.resolve();
    },
    setRecord: (tl: Timeline) => void (record = tl),
    clearRecord: () => void (record = null),
    replayRecord: () => (record === null ? null : { tl: record, scene: {} }),
    replayMoment: () => Promise.resolve(),
    cameraY: () => 0,
    shown: () => null,
    scrubState: () => null,
    marks: () => [],
    scrubPaints: false,
  };
  return { anim: new Proxy(own, { get: (t, k: string) => (k in t ? t[k] : () => undefined) }), rec: () => record };
}

const wire = (hh: AppHarness, anim: Record<string, unknown>, saves: SaveData[]): void => {
  Object.assign(hh.app, { animator: anim, client: { send: () => undefined }, flights: new Flights(), persist: (x: SaveData) => void saves.push(x), render: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, renderStatus: () => undefined, wait: () => Promise.resolve(), requestBox: () => undefined });
};

const liveCache = new Map<number, Promise<LiveStep[]>>();
function liveGame(seed: number): Promise<LiveStep[]> {
  const hit = liveCache.get(seed);
  if (hit !== undefined) return hit;
  const p = (async (): Promise<LiveStep[]> => {
    const g = simGame(seed);
    installFakeDom(1280, 720);
    (G["document"] as Any)["documentElement"] = new FakeEl("html");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const { anim, rec } = recordingAnimator();
    const saves: SaveData[] = [];
    wire(hh, anim, saves);
    // The record before a request's showing of the next ruled play replaces it: that is the last play's.
    let before: Timeline | null | undefined;
    const showPending = (hh.app as unknown as { showPending(g: unknown, r: unknown): Promise<void> }).showPending;
    (hh.app as Any)["showPending"] = function (this: unknown, gv: unknown, r: unknown) {
      before = rec();
      return showPending.call(this, gv, r);
    };
    const out: LiveStep[] = [];
    const events: GameEvent[] = [];
    for (const m of g.sent) {
      if (m.t !== "step") continue;
      before = undefined;
      await hh.call<Promise<void>>("onStep", m);
      events.push(...m.events);
      const plays = m.events.filter((e): e is PlayEvent => e.t === "play");
      const live = before === undefined ? rec() : before;
      if (plays.length > 0 && live !== null) out.push({ m, events: [...events], last: plays[plays.length - 1] as PlayEvent, live, save: saves[saves.length - 1] as SaveData });
    }
    return out;
  })();
  liveCache.set(seed, p);
  return p;
}

const isKickTry = (ev: PlayEvent): boolean => ev.play.kind === "extraPoint" || (ev.play.kind === "noPlay" && ev.offense.call === "extraPoint");

describe("PH22: a resumed game's record is the one the live session kept", () => {
  const view = viewOf(layoutFor(1280, 720, TEMPLATES.field), 0);
  const frame = (tl: Timeline, t: number): string => JSON.stringify({ marks: markPositions(view, tl, t), ball: at(tl.ball, t) });
  const offsets = (tl: Timeline): number[] => [0, 50, 250, 700, 1500, 3000, tl.total - tl.setAt].filter((d) => tl.setAt + d <= tl.total);
  const same = (a: Timeline, b: Timeline): boolean => a.total - a.setAt === b.total - b.setAt && offsets(b).every((d) => frame(a, a.setAt + d) === frame(b, b.setAt + d));

  /** Continue: the worker's resumed step, over a fresh App, with the stored save as given. */
  async function resume(seed: number, s: LiveStep, save: SaveData, layout: "desktop" | "phone" = "desktop") {
    const g = simGame(seed);
    installFakeDom(layout === "desktop" ? 1280 : 390, layout === "desktop" ? 720 : 660);
    (G["document"] as Any)["documentElement"] = new FakeEl("html");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const { anim, rec } = recordingAnimator();
    wire(hh, anim, []);
    if (layout === "phone") Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: stackedGeometry(390, 660, NO_INSETS) });
    await hh.call<Promise<void>>("onStep", { ...s.m, resumed: true, events: s.events, save });
    return { hh, rec };
  }
  const noHint = (save: SaveData): SaveData => {
    const copy = { ...save } as Record<string, unknown>;
    delete copy["replay"];
    return copy as unknown as SaveData;
  };
  /** Every sixth step, so the three games stay quick but cover runs, passes, penalties and kick tries. */
  const sampled = (steps: LiveStep[]): LiveStep[] => steps.filter((_, i) => i % 6 === 0);

  it("with the save's hint the record equals the live one, kick tries included, with the Replay row on", { timeout: 300_000 }, async () => {
    let checked = 0;
    let tries = 0;
    for (const seed of [4, 5]) {
      for (const s of sampled(await liveGame(seed))) {
        expect(s.save.replay, `seed ${seed}`).toBeDefined();
        const { rec } = await resume(seed, s, s.save);
        const got = rec();
        expect(got, `seed ${seed} play ${s.save.replay?.plays}`).not.toBeNull();
        if (got === null) continue;
        expect(same(got, s.live), `seed ${seed} play ${s.save.replay?.plays}`).toBe(true);
        checked++;
        if (isKickTry(s.last)) tries++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(tries, "a kick try was resumed").toBeGreaterThan(0);
  });

  it("an older save (no hint) is never drawn wrong: it has no record or the live one; a kick try has none; both outcomes occur; a refused play's row reads 'no replay for this play'", { timeout: 300_000 }, async () => {
    let none = 0;
    let built = 0;
    let rowsChecked = 0;
    for (const seed of [4, 5]) {
      for (const s of await liveGame(seed)) {
        const { hh, rec } = await resume(seed, s, noHint(s.save), "phone");
        const got = rec();
        if (isKickTry(s.last)) expect(got, "a kick try's spot is not in the event").toBeNull();
        if (got === null) {
          none++;
          if (rowsChecked < 6) {
            (hh.app["stack"] as unknown[]).push({ id: "details" });
            const row = (hh.call<{ rows: { key: string; on?: boolean; reason?: string }[] }>("screenModel")).rows[2];
            expect(row).toMatchObject({ key: "R", on: false });
            expect(row?.reason).toMatch(/no replay for this play/i);
            rowsChecked++;
          }
        } else {
          built++;
          expect(same(got, s.live), `seed ${seed} play ${s.save.replay?.plays}: a rebuilt record must be the live one`).toBe(true);
        }
      }
    }
    expect(none, "some plays are ambiguous without the hint").toBeGreaterThan(0);
    expect(built, "some plays rebuild without the hint").toBeGreaterThan(0);
    expect(rowsChecked).toBeGreaterThan(0);
  });

  it("a hint naming a different play is ignored: the result is exactly what the same save without a hint gives", { timeout: 300_000 }, async () => {
    let compared = 0;
    for (const s of await liveGame(4)) {
      const hint = s.save.replay as SaveReplay;
      if (hint.runoffSeconds <= 0 && !hint.pending && hint.tryKickSpot === undefined) continue;
      const bare = (await resume(4, s, noHint(s.save))).rec();
      for (const plays of [hint.plays - 1, hint.plays + 1]) {
        const got = (await resume(4, s, { ...s.save, replay: { ...hint, plays } })).rec();
        expect(got === null, `play ${hint.plays} named ${plays}`).toBe(bare === null);
        if (got !== null && bare !== null) expect(same(got, bare)).toBe(true);
      }
      if (++compared >= 12) break;
    }
    expect(compared).toBeGreaterThan(3);
  });

  it("desktop, a resumed game before its first play: the record rebuilds and the scrub bar shows rest-away (no fill, no playhead, readout 'Last play'); the first touch cuts to the record", { timeout: 300_000 }, async () => {
    const s = (await liveGame(4)).find((x) => !isKickTry(x.last)) as LiveStep;
    const g = simGame(4);
    installFakeDom(1280, 720);
    (G["document"] as Any)["documentElement"] = new FakeEl("html");
    (G["window"] as Any)["setTimeout"] = (fn: () => void, ms?: number): unknown => setTimeout(fn, ms);
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
    const animator = new Animator(cnv, () => hh.app["layoutNow"] as never, () => TEMPLATES, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 }) as FrameOpts);
    wire(hh, animator as unknown as Record<string, unknown>, []);
    await hh.call<Promise<void>>("onStep", { ...s.m, resumed: true, events: s.events, save: s.save });
    const rec = animator.replayRecord();
    expect(rec).not.toBeNull();
    expect(animator.scrubState()).toBeNull();
    // Rest-away: the board shows an idle frame, not this record.
    expect(animator.shown()?.tl).not.toBe(rec?.tl);
    const { ScrubBar } = await import("../src/ui/scrubbar");
    const bar = new ScrubBar();
    bar.setRecord((rec as NonNullable<typeof rec>).tl);
    Object.assign(hh.app, { scrubBar: bar, scrubOn: true });
    hh.call("syncScrub");
    const on = (bar.el as unknown as FakeEl).querySelectorAll(".name").filter((n) => n.has("on")).map((n) => n.textContent);
    expect(on).toEqual(["Last play"]);
    expect((bar.el as unknown as FakeEl).querySelector(".scrub-head")?.hidden).toBe(true);
    // The first touch switches the board to the record with a cut.
    animator.scrubTo((rec as NonNullable<typeof rec>).tl.setAt + 400);
    expect(animator.shown()?.tl).toBe(rec?.tl);
    expect(animator.scrubState()?.t).toBe((rec as NonNullable<typeof rec>).tl.setAt + 400);
  });
});

// ---------------------------------------------------------------- R15: the camera through the snap and the return

// PH7 as amended by R15: the snap keeps the line of scrimmage inside the field's visible rect on every
// frame; the return keeps the ball inside it on every frame and on the resting whistle frame, and the
// line too whenever it is inside both the play's last frame and the board's whistle frame; the return's
// last camera is the resting frame's. Driven through the App's own placePhoneField and stepPhoneTween
// with a real Animator holding each of seed 1's plays that keep possession and don't score.

import { DUR } from "../src/ui/tokens";
import { canvasCamera, canvasSpan, stackedFit } from "../src/ui/phone";

interface R15Row {
  readonly idx: number;
  readonly kind: string;
  readonly yards: number;
  readonly snapLineIn: boolean;
  readonly returnBallIn: boolean;
  readonly restBallIn: boolean;
  readonly lineBothEnds: boolean;
  readonly returnLineIn: boolean;
  readonly lineAtRest: boolean;
  readonly lastCamEqualsRest: boolean;
  readonly restCamIsFollow: boolean;
  readonly detail: string;
}

async function r15Sweep(w: number, h: number, o: { snapOnly?: boolean } = {}): Promise<{ rows: R15Row[]; yards: number }> {
  const g1 = simGame(1);
  const mode = h >= w ? "stacked" : "short";
  const rows: R15Row[] = [];
  const geo = mode === "stacked" ? stackedGeometry(w, h, NO_INSETS) : null;
  const sgeo = mode === "short" ? shortGeometry(w, h, NO_INSETS) : null;
  const layout = geo !== null ? stackedLayout(geo, F) : shortLayout(sgeo as NonNullable<typeof sgeo>, F);
  const fit = geo !== null ? stackedFit({ stripBottom: geo.stripBottom, sheetTop: h - (h >= 600 ? 288 : 250), s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false }) : { step: 0, tracker: false, lastPlay: "first", board: (sgeo as NonNullable<typeof sgeo>).field };
  const board = fit.board as { top: number; bottom: number };
  expect(board, `${w}x${h}: the calling screen shows the board`).not.toBeNull();
  const canvas = geo !== null ? canvasSpan(geo) : (sgeo as NonNullable<typeof sgeo>).field;
  const s = layout.s;
  const boardYards = (board.bottom - board.top) / s;
  const keep = g1.plays.filter((p) => p.after.possession === p.before.possession && p.after.score.home === p.before.score.home && p.after.score.away === p.before.score.away && p.play.kind !== "extraPoint" && !(p.play.kind === "noPlay" && p.offense.call === "extraPoint"));
  for (const ev of keep) {
    installFakeDom(w, h);
    G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
    G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
    const hh = appHarness({ matchup: g1.matchup, human: g1.human, settings: { reducedMotion: "off" } });
    const app = hh.app as Any;
    const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
    const animator = new Animator(cnv, () => app["layoutNow"] as never, () => TEMPLATES, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 }) as FrameOpts);
    animator.onRedraw = () => undefined;
    animator.cameraOverride = () => hh.call<number | null>("phoneCamera");
    Object.assign(app, { animator, layoutModeNow: mode, phoneGeo: geo, shortGeo: sgeo, layoutNow: layout, phoneFit: fit, phoneTween: null, phoneWin: null, phoneScreen: null, routeFadeAt: null, callingAt: -1e9, reducedQuery: { matches: false }, stack: [{ id: "game" }], animating: false, autoAdvancing: false, replay: null, inputMode: "touch" });
    Object.assign(hh.game, { state: ev.before, framePossession: ev.before.possession });
    const own = ev.before.possession === g1.human ? "O" : "X";
    const tl = timeline({ event: ev, runoffSeconds: 0, human: own === "O" ? "offense" : "defense" }, TEMPLATES, hh.call<TimelineCtx>("timelineCtx"));
    const scene = sceneOf(tl);
    const px = (cam: number, y: number): number => (cam - y) * s + canvas.top;
    const inWin = (win: { top: number; bottom: number }, cam: number, y: number): boolean => px(cam, y) >= win.top - 1e-6 && px(cam, y) <= win.bottom + 1e-6;
    const win = (): { top: number; bottom: number } => app["phoneWin"] as { top: number; bottom: number };
    const camNow = (): number => hh.call<number | null>("phoneCamera") ?? animator.rawCamera();
    const step = async (ms: number): Promise<void> => {
      await vi.advanceTimersByTimeAsync(ms);
      if (app["phoneTween"] != null) (app["stepPhoneTween"] as () => void).call(app);
    };

    // The calling screen on this play's lineup (the board's own camera, R16), then the snap as render()
    // does it: the field's edges start to move, then the play starts.
    const realShown = animator.shown.bind(animator);
    animator.shown = () => ({ tl, scene, t: tl.snapAt });
    app["animating"] = false;
    hh.call("placePhoneField");
    const lineupCam = camNow();
    app["animating"] = true;
    hh.call("placePhoneField");
    animator.shown = realShown;
    const p = animator.play(tl, scene, { speed: "1x", reducedMotion: false, onClock: () => undefined });
    let snapLineIn = inWin(win(), lineupCam, tl.los);
    for (let t = 0; t <= DUR.snap + 40; t += 10) {
      snapLineIn &&= inWin(win(), camNow(), tl.los);
      await step(10);
    }
    if (o.snapOnly === true) {
      rows.push({ idx: g1.plays.indexOf(ev), kind: ev.play.kind, yards: 0, snapLineIn, returnBallIn: true, restBallIn: true, lineBothEnds: false, returnLineIn: true, lineAtRest: true, lastCamEqualsRest: true, restCamIsFollow: true, detail: `play ${g1.plays.indexOf(ev)} ${ev.play.kind} los ${tl.los} snap` });
      continue;
    }
    animator.skip();
    await vi.advanceTimersByTimeAsync(30_000);
    await p;

    // The whistle: the board shows the last play's frame; the field shrinks back.
    animator.restoreLast(scene);
    // The ball the frame draws at the whistle, respots included (R16): an incompletion's ball is back on the line.
    const endY = at(tl.ball, tl.total).y;
    const playEndCam = animator.rawCamera();
    const playEndWin = win();
    app["animating"] = false;
    hh.call("placePhoneField");
    const restCam = canvasCamera(followCamera(tl, tl.total, boardYards, F.losFromTop, F.panEdgeYards), board.top, canvas.top, s);
    const frames: { win: { top: number; bottom: number }; cam: number }[] = [{ win: { ...playEndWin }, cam: playEndCam }];
    for (let t = 0; t <= DUR.snap + 40; t += 10) {
      frames.push({ win: { ...win() }, cam: camNow() });
      await step(10);
    }
    const last = frames[frames.length - 1] as (typeof frames)[number];
    const rest = { win: win(), cam: camNow() };
    const lineBoth = inWin(playEndWin, playEndCam, tl.los) && inWin(rest.win, rest.cam, tl.los);
    const yardsGained = Math.abs(endY - tl.los);
    rows.push({
      idx: g1.plays.indexOf(ev),
      kind: ev.play.kind,
      yards: Math.round(yardsGained * 10) / 10,
      snapLineIn,
      returnBallIn: frames.every((f) => inWin(f.win, f.cam, endY)),
      restBallIn: inWin(rest.win, rest.cam, endY),
      lineBothEnds: lineBoth,
      returnLineIn: frames.every((f) => inWin(f.win, f.cam, tl.los)),
      lineAtRest: inWin(rest.win, rest.cam, tl.los),
      lastCamEqualsRest: Math.abs(last.cam - rest.cam) < 1e-9 && Math.abs(rest.cam - restCam) < 1e-9 || mode === "short",
      restCamIsFollow: Math.abs(rest.cam - restCam) < 1e-9 || mode === "short",
      detail: `play ${g1.plays.indexOf(ev)} ${ev.play.kind} los ${tl.los} ball ${endY.toFixed(1)}`,
    });
  }
  return { rows, yards: boardYards };
}

describe("R15 and PH7: the snap anchors on the line of scrimmage, the return on the ball (seed 1, plays that keep possession and don't score)", () => {
  it.each([[390, 660], [320, 480], [750, 360]] as const)("%ix%i", { timeout: 900_000 }, async (w, h) => {
    const { rows } = await r15Sweep(w, h);
    expect(rows.length, "seed 1's plays that keep possession and don't score").toBe(134);
    const bad = (pick: (r: R15Row) => boolean): string[] => rows.filter((r) => !pick(r)).map((r) => r.detail);
    expect(bad((r) => r.snapLineIn), "the line of scrimmage is inside the field's rect on every snap frame").toEqual([]);
    expect(bad((r) => r.returnBallIn), "the ball is inside on every return frame").toEqual([]);
    expect(bad((r) => r.restBallIn), "the ball is inside on the resting whistle frame").toEqual([]);
    expect(bad((r) => !r.lineBothEnds || r.returnLineIn), "the line is inside every return frame when it is inside both ends").toEqual([]);
    expect(bad((r) => r.lastCamEqualsRest), "the return's last camera is the resting frame's").toEqual([]);
    expect(bad((r) => r.restCamIsFollow), "the resting whistle frame's camera is followCamera at the board's yards").toEqual([]);
    if (w === 390) {
      // The four measured plays: with the line off the board at the end of the return.
      // R16: the two deep incompletions (24 and 92, 33 yards past the line) now rest with the ball back
      // on the line, so the line is on the board; the 24-yard pass and the 25-yard run still end with
      // the line off it, the ball in view.
      const off = rows.filter((r) => !r.lineAtRest);
      expect(off.map((r) => [r.idx, r.kind, r.yards])).toEqual([[81, "pass", 24], [186, "run", 25]]);
    }
  });
});

describe("R16 assertion 7 and PH7: the snap clause at every upright phone size, from the lineup's own camera", () => {
  const UPRIGHT_SIZES: readonly (readonly [number, number])[] = [[320, 480], [360, 560], [360, 700], [375, 548], [390, 660], [390, 760], [412, 780], [430, 740], [430, 860], [673, 841]];
  it.each(UPRIGHT_SIZES)("%ix%i: on the calling frame and on every snap frame the line of scrimmage is inside the field's rect, over seed 1", { timeout: 900_000 }, async (w, h) => {
    const { rows } = await r15Sweep(w, h, { snapOnly: true });
    expect(rows.length).toBe(134);
    expect(rows.filter((r) => !r.snapLineIn).map((r) => r.detail)).toEqual([]);
  });
});

// ---------------------------------------------------------------- R9: four rows in short

describe("R9, Open question 9, answer 4: short's four rows are 48 px with 6 px gaps; if they don't fit they drop to 44 px with 4 px gaps; Back is never scrolled out of reach", () => {
  /** The pinned column with a rows group whose height follows the spec: 4x48 + 3x6 = 210, or 4x44 + 3x4 = 188; bottom aligned. */
  function fit(columnH: number) {
    installFakeDom(800, 280);
    (G["window"] as Any)["getComputedStyle"] = () => ({ paddingTop: "0px" });
    (G as Any)["getComputedStyle"] = () => ({ paddingTop: "0px" });
    const hh = appHarness({ matchup: game.matchup, human: game.human });
    const sh = shortGeometry(800, 280, NO_INSETS);
    Object.assign(hh.app, { layoutModeNow: "short", shortGeo: sh, phoneGeo: null, stack: [{ id: "game" }, { id: "details" }] });
    const col = new FakeEl("div");
    col.className = "split-rows";
    col.rect = { left: 0, top: 56, width: 200, height: columnH, right: 200, bottom: 56 + columnH };
    Object.assign(col, { scrollHeight: 300 });
    const rows = new FakeEl("div");
    rows.className = "rows";
    rows.getBoundingClientRect = (): FakeEl["rect"] => {
      const hgt = col.classes.includes("rows-44") ? 188 : 210;
      return { left: 0, top: 56 + columnH - hgt, width: 200, height: hgt, right: 200, bottom: 56 + columnH };
    };
    col.append(rows);
    hh.panel.append(col);
    hh.call("fitSplitRows");
    return col;
  }

  it("48 px with 6 px gaps is the default form (four rows, three gaps: 210 px)", () => {
    expect(4 * 48 + 3 * 6).toBe(210);
    expect(4 * 44 + 3 * 4).toBe(188);
    const col = fit(210);
    expect(col.classes).toEqual(["split-rows"]);
  });

  it.each([260, 230, 211, 210])("a %i px column holds the 48 px rows as they are", (h) => {
    expect(fit(h).classes).not.toContain("rows-44");
  });

  it.each([209, 200, 189, 188])("a %i px column takes the 44 px step and no scroll", (h) => {
    const col = fit(h);
    expect(col.classes).toContain("rows-44");
    expect(col.classes).not.toContain("rows-over");
  });

  it.each([187, 160, 120, 60])("a %i px column takes the 44 px step, then scrolls inside itself held at the bottom so Back stays in reach", (h) => {
    const col = fit(h);
    expect(col.classes).toContain("rows-44");
    expect(col.classes).toContain("rows-over");
    expect(col.scrollTop).toBe((col as unknown as { scrollHeight: number }).scrollHeight);
  });

  it("the 44 px form in CSS: rows min-height 44 (the target minimum), gap 4; the scrolling column is held with the rows at its bottom", () => {
    const sel = "html.layout-short .short-split > .split-rows.rows-44 > .rows";
    expect(prop(decls(sel), "gap")).toBe("4px");
    expect(prop(decls(`${sel} > .row`), "min-height")).toBe("44px");
    const over = decls("html.layout-short .short-split > .split-rows.rows-over");
    expect(prop(over, "overflow-y")).toBe("auto");
    expect(prop(decls("html.layout-short .short-split > .split-rows.rows-over > .rows"), "margin-top")).toBe("auto");
  });
});

// ---------------------------------------------------------------- rotation in the mode

describe("Decision 12, PH20, States: rotation while in replay mode", () => {
  const viewYards = (l: { view?: { top: number; height: number }; s: number; visibleYards: number }): number => (l.view === undefined || l.s <= 0 ? l.visibleYards : l.view.height / l.s);
  const offset = (l: { view?: { top: number; height: number }; s: number }): number => (l.view === undefined || l.s <= 0 ? 0 : l.view.top / l.s);

  it("paused on a frame: the same t after turning, the mode stays up, the camera is followCamera at the new visible yards, nothing is sent", async () => {
    const m = await mount({ size: [390, 660] });
    m.key("r");
    m.animator.scrubTo(MIDOF(m));
    const gameBefore = JSON.stringify([m.hh.game["lastPlay"], m.hh.game["state"], m.hh.game["menu"]]);
    m.resize(750, 360);
    expect(m.hh.app["layoutModeNow"]).toBe("short");
    expect(m.hh.app["replay"]).not.toBeNull();
    expect(m.state()).toEqual({ t: MIDOF(m), replaying: false });
    const l = m.hh.app["layoutNow"] as Parameters<typeof viewYards>[0];
    expect(m.animator.cameraY()).toBeCloseTo(followCamera(m.tl, MIDOF(m), viewYards(l), F.losFromTop, F.panEdgeYards) + offset(l), 6);
    expect(JSON.stringify([m.hh.game["lastPlay"], m.hh.game["state"], m.hh.game["menu"]])).toBe(gameBefore);
    expect(m.sent).toEqual([]);
    // And back the other way.
    m.resize(390, 660);
    expect(m.hh.app["replay"]).not.toBeNull();
    expect(m.state()).toEqual({ t: MIDOF(m), replaying: false });
  });

  it("replaying: the play keeps running on the same t, without restarting or jumping more than one frame, and still ends at the whistle", async () => {
    const m = await mount({ size: [390, 660] });
    m.key("r");
    await vi.advanceTimersByTimeAsync(500);
    const before = m.state()?.t as number;
    m.resize(750, 360);
    const after = m.state() as { t: number; replaying: boolean };
    expect(after.replaying).toBe(true);
    expect(Math.abs(after.t - before)).toBeLessThanOrEqual(17);
    await vi.advanceTimersByTimeAsync(300);
    expect((m.state()?.t as number) - after.t).toBeGreaterThan(250);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.state()).toEqual({ t: m.tl.total, replaying: false });
  });

  it("Done after a rotation goes to the calling screen of the new mode, with the resting frame", async () => {
    const m = await mount({ size: [390, 660] });
    const restTl = m.animator.shown()?.tl;
    m.key("r");
    await vi.advanceTimersByTimeAsync(300);
    m.resize(750, 360);
    m.hh.call("systemEscape");
    expect(m.hh.app["replay"] ?? null).toBeNull();
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
    expect(m.animator.scrubState()).toBeNull();
    expect(m.animator.shown()?.tl).toBe(restTl);
  });

  it("a finger held on the track is cancelled by the turn: after pointercancel, later moves and the lift change nothing", async () => {
    const m = await mount({ size: [390, 660] });
    m.key("r");
    const c = m.chrome();
    const rail = c.bar.track.querySelector(".scrub-rail") as FakeEl;
    const at = (x: number): Any => ({ button: 0, pointerId: 9, clientX: rail.rect.left + x, preventDefault: () => undefined });
    c.bar.track.fire("pointerdown", at(60));
    c.bar.track.fire("pointermove", at(120));
    await vi.advanceTimersByTimeAsync(40);
    const held = m.state()?.t as number;
    m.resize(750, 360);
    c.bar.track.fire("pointercancel", at(120));
    c.bar.track.fire("pointermove", at(250));
    await vi.advanceTimersByTimeAsync(40);
    c.bar.track.fire("pointerup", at(250));
    await vi.advanceTimersByTimeAsync(40);
    expect(m.state()).toEqual({ t: held, replaying: false });
  });

  it.each([[390, 660, 750, 360], [750, 360, 390, 660], [320, 480, 656, 300]] as const)("%ix%i to %ix%i with the mode paused on a frame: same t, same mode, and every button still works", async (w, h, nw, nh) => {
    const m = await mount({ size: [w, h] });
    m.key("r");
    m.animator.scrubTo(MIDOF(m));
    m.resize(nw, nh);
    expect(m.state()?.t).toBe(MIDOF(m));
    m.key(".");
    expect(m.state()?.t).toBe(MIDOF(m) + 100);
    m.tap(m.chrome().bar.buttons["stepBack"] as FakeEl);
    expect(m.state()?.t).toBe(MIDOF(m));
  });
});

// ---------------------------------------------------------------- stepping constants the spec fixes

describe("the spec's numbers", () => {
  it("a step is 100 ms", () => {
    expect(SCRUB.stepMs).toBe(100);
  });
});
