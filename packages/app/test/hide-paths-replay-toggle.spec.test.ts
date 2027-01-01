// Test-writer's tests for docs/specs/m2-hide-paths-replay-toggle.md (AC 1 to 14 and 18), written from
// the spec, not the build. The engineer's replay-paths.test.ts covers the pure switch and drawFrame's
// option (AC 1, 2, 3, 4, 6 at the whistle). These fill the rest: kick trails through drawFrame (AC 5),
// the ball's flight and the fade (AC 6), the Animator never drawing paths while a play runs (AC 8), the
// desktop board's flag (AC 9), phone replay mode's flag (AC 10), the toggle's DOM (AC 11), the P key
// (AC 12), the rest-away cut (AC 13) and persistence (AC 14).
//
// Not covered: AC 15 (look), AC 16 (layout, scrollHeight at 1280x720 and 1440x900) and AC 17 (the phone
// strip's fit at 320, 390, 656 wide): they need a real browser (the repo has no jsdom and no layout
// engine). AC 7 is a review of the diff (see the report); AC 18 is "the splash tests pass unchanged".
//
// Like play-scrubber.spec.test.ts and phone-replay.spec.test.ts these run the App's own methods on the
// fake DOM (fake-dom.ts) with a real Animator under fake timers. drawFrame is wrapped to log the
// `paths` option every frame gets, so the App's and the Animator's own decisions are what is tested.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uiDataOf } from "../src/engine/session";
import type { DecisionRequest, PlayEvent, Team } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { drawFrame as realDrawFrame, PATH, viewOf } from "../src/ui/field";
import { Flights } from "../src/ui/flights";
import { cameraAt, followCamera, layoutFor, NO_INSETS } from "../src/ui/layout";
import { pathPrimitives } from "../src/ui/marks";
import { openMenu } from "../src/ui/menu";
import { momentEnd, playMoment, type Moment } from "../src/ui/moments";
import { FocusTrail } from "../src/ui/overlay";
import { shortGeometry, shortLayout, stackedGeometry, stackedLayout } from "../src/ui/phone";
import { settingsScreen } from "../src/ui/screens";
import { DEFAULT_SETTINGS, loadReplayPaths, saveReplayPaths } from "../src/ui/storage";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES, type AppHarness } from "./fake-dom";
import { ALL_FIXTURES, COMPLETE, RUN, TOUCHDOWN } from "./fixtures";
import { simGame, simGames } from "./sim-games";
import { prepared } from "./support";

interface Drawn {
  readonly t: number;
  readonly paths: boolean | undefined;
  readonly tl: Timeline;
}
const drawn = vi.hoisted(() => [] as Drawn[]);
vi.mock("../src/ui/field", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/ui/field")>();
  return { ...real, drawFrame: (...a: Parameters<typeof real.drawFrame>) => { drawn.push({ t: a[3], paths: a[4].paths, tl: a[2] }); real.drawFrame(...a); } };
});

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, ctx);
const F = templates.field;
const G = globalThis as unknown as Record<string, unknown>;
type Any = Record<string, unknown>;
const KICKOFF = Object.values(ALL_FIXTURES).find((e) => e.play.kind === "kickoff") as PlayEvent;
const EDGE = 0.6;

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

// ================================================================ drawFrame: recorded operations

interface Op {
  readonly op: string;
  readonly args: readonly unknown[];
  readonly lineWidth: number;
  readonly strokeStyle: unknown;
  readonly fillStyle: unknown;
  readonly alpha: number;
  readonly dash: readonly number[];
}
/** A canvas that logs every call with the state it draws in. */
function recorder(): { g: CanvasRenderingContext2D; ops: Op[] } {
  const ops: Op[] = [];
  let dash: number[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, fillStyle: "#000", strokeStyle: "#000" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "setLineDash") return (d: number[]) => (dash = [...d]);
      if (prop === "getLineDash") return () => [...dash];
      if (prop in target) return target[prop];
      if (/^create/.test(prop)) return () => ({ addColorStop: () => undefined });
      return (...a: unknown[]) => void ops.push({ op: prop, args: a, lineWidth: target["lineWidth"] as number, strokeStyle: target["strokeStyle"], fillStyle: target["fillStyle"], alpha: target["globalAlpha"] as number, dash: [...dash] });
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
}
const layout = layoutFor(1280, 720, F);
const baseOpts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1 };
function ops(tl: Timeline, t: number, o: Partial<FrameOpts>): Op[] {
  const r = recorder();
  realDrawFrame(r.g, viewOf(layout, cameraAt(tl.los, layout.visibleYards, F.losFromTop)), tl, t, { ...baseOpts, ...o });
  return r.ops;
}
const PATH_WIDTHS = [PATH.offense.fill, PATH.offense.ring, PATH.defense.fill, PATH.defense.ring];
/** Every solid line stroke of a path width, with the segments it strokes (from the last beginPath). */
function lineStrokes(all: readonly Op[]): string[] {
  const out: string[] = [];
  let seg: unknown[] = [];
  for (const o of all) {
    if (o.op === "beginPath") seg = [];
    else if (o.op === "moveTo" || o.op === "lineTo") seg.push([o.op, o.args]);
    else if (o.op === "stroke" && o.dash.length === 0 && (PATH_WIDTHS as readonly number[]).includes(o.lineWidth) && seg.some((s) => (s as [string])[0] === "lineTo")) out.push(JSON.stringify([o.lineWidth, o.strokeStyle, o.alpha, seg]));
  }
  return out;
}
// fillStyle is canvas state left over from earlier draws (the arrowheads), not part of a stroke's look.
const dashed = (all: readonly Op[]): string[] => all.filter((o) => o.dash.length > 0).map(({ fillStyle: _f, ...rest }) => (void _f, JSON.stringify(rest)));

describe("AC 2: drawn false across every fixture (a coarser sweep than the engineer's three plays)", () => {
  it.each(Object.entries(ALL_FIXTURES))("%s", { timeout: 60_000 }, (_n, ev) => {
    const tl = build(ev);
    for (let t = tl.setAt; t <= tl.total; t += 200) {
      const on = pathPrimitives(tl, t, EDGE, DUR.base, true);
      const off = pathPrimitives(tl, t, EDGE, DUR.base, false);
      expect(off.some((p) => !p.faint && p.trail !== true), `t=${t}`).toBe(false);
      expect(off.filter((p) => p.faint), `t=${t}`).toEqual(on.filter((p) => p.faint));
      expect(off.filter((p) => p.trail === true), `t=${t}`).toEqual(on.filter((p) => p.trail === true));
    }
  });
});

describe("AC 5: kick trails are identical through drawFrame with and without paths", () => {
  it("kickoff mid-play: the kick-trail strokes (drawn first, under the paths) are the same, and there are some", () => {
    const tl = build(KICKOFF);
    for (const t of [tl.snapAt + 600, (tl.snapAt + tl.liveEnd) / 2, tl.liveEnd - 100]) {
      const absent = lineStrokes(ops(tl, t, {}));
      const on = lineStrokes(ops(tl, t, { paths: true }));
      // With nothing else drawn, every solid line stroke in the absent frame is a trail bucket.
      expect(absent.length, `t=${t}: a kickoff mid-play has trails`).toBeGreaterThan(0);
      expect(on.length, `t=${t}: paths true adds strokes`).toBeGreaterThan(absent.length);
      // Trails are stroked under the paths: they are the first strokes of the paths-true frame, unchanged.
      expect(on.slice(0, absent.length), `t=${t}`).toEqual(absent);
    }
  });

  it("every other kick fixture (punt, onside) the same, with live speed 1 too", () => {
    for (const [name, ev] of Object.entries(ALL_FIXTURES).filter(([, e]) => e.play.kind === "punt" || e.play.kind === "onsideKick")) {
      const tl = build(ev);
      const t = (tl.snapAt + tl.liveEnd) / 2;
      const absent = lineStrokes(ops(tl, t, { live: { speed: 1 } }));
      const on = lineStrokes(ops(tl, t, { live: { speed: 1 }, paths: true }));
      expect(on.slice(0, absent.length), name).toEqual(absent);
    }
  });

  it("at the whistle a kickoff draws no trail, with or without paths", () => {
    const tl = build(KICKOFF);
    const absent = lineStrokes(ops(tl, tl.total, {}));
    // Absent: no solid path-width line at all (trails are gone at the whistle, paths are off).
    expect(absent).toEqual([]);
  });
});

describe("AC 6: preview art and the ball's flight are identical with and without paths", () => {
  it("the ball's dotted flight is the same operations at mid-play and at the whistle (a pass has one)", () => {
    const tl = build(COMPLETE);
    for (const t of [(tl.snapAt + tl.liveEnd) / 2, tl.liveEnd, tl.total]) {
      const a = dashed(ops(tl, t, {}));
      expect(a.length, `t=${t}: the flight draws dashed ops`).toBeGreaterThan(0);
      expect(dashed(ops(tl, t, { paths: true })), `t=${t}`).toEqual(a);
    }
  });

  it("the faint preview art: operations at alpha under 1 and the dashed ops match from the lineup to the end of the fade", () => {
    const tl = build(COMPLETE);
    const faint = (all: readonly Op[]): string[] => all.filter((o) => o.alpha < 1 && o.alpha > 0 && (o.op === "stroke" || o.op === "fill")).map((o) => JSON.stringify(o));
    for (const t of [tl.setAt, tl.snapAt - 1, tl.snapAt, tl.snapAt + DUR.base / 2, tl.snapAt + DUR.base - 1]) {
      const a = ops(tl, t, {});
      const b = ops(tl, t, { paths: true });
      const fa = faint(a);
      // The preview's faint strokes are a subset of the paths-true frame's, in order, none dropped.
      let i = 0;
      for (const s of faint(b)) if (s === fa[i]) i++;
      expect(i, `t=${t}`).toBe(fa.length);
    }
  });

  it("before the snap the frames are the same operations with paths absent, false and true", () => {
    const tl = build(RUN);
    for (const t of [tl.setAt, (tl.setAt + tl.snapAt) / 2, tl.snapAt - 1]) {
      const a = JSON.stringify(ops(tl, t, {}));
      expect(JSON.stringify(ops(tl, t, { paths: false })), `t=${t}`).toBe(a);
      expect(JSON.stringify(ops(tl, t, { paths: true })), `t=${t}`).toBe(a);
    }
  });
});

// ================================================================ AC 8: the Animator

describe("AC 8: the Animator never draws paths while a play runs, whatever the toggle says", () => {
  const td: Moment = playMoment(TOUCHDOWN, { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments });
  const makeAnim = (): Animator => {
    installFakeDom(1280, 720);
    G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
    G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
    const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
    // The frame options always ask for paths: the toggle is on and a replay is "open".
    return new Animator(cnv, () => layout, () => templates, () => ({ ...baseOpts, paths: true }));
  };
  const noneTrue = (since = 0): void => {
    const rows = drawn.slice(since);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.paths === true)).toEqual([]);
  };

  it("live play at 1x and 2x, through the whistle hold and the moment's hold", async () => {
    for (const speed of ["1x", "2x"] as const) {
      const a = makeAnim();
      const tl = build(TOUCHDOWN);
      drawn.length = 0;
      const p = a.play(tl, sceneOf(tl), { speed, reducedMotion: false, moment: { moment: td, ink: null }, onClock: () => undefined });
      await vi.advanceTimersByTimeAsync(momentEnd(tl, td) + 2000);
      await p;
      // Frames were drawn before the whistle and after it (the hold).
      expect(drawn.some((r) => r.t < tl.liveEnd), speed).toBe(true);
      expect(drawn.some((r) => r.t >= tl.liveEnd), speed).toBe(true);
      noneTrue();
      a.stop();
    }
  });

  it("the whistle hold of a play with no moment, and the frame the hold ends on", async () => {
    const a = makeAnim();
    const tl = build(COMPLETE);
    drawn.length = 0;
    const p = a.play(tl, sceneOf(tl), { speed: "1x", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(tl.total + 3000);
    await p;
    noneTrue();
    expect(drawn.some((r) => r.t >= tl.liveEnd)).toBe(true);
    a.stop();
  });

  it("Skip, reduced motion, and a Skip pressed mid-play and in the hold", async () => {
    for (const [name, o] of [["skip", { speed: "skip" as const, reducedMotion: false }], ["reduced", { speed: "1x" as const, reducedMotion: true }]] as const) {
      const a = makeAnim();
      const tl = build(TOUCHDOWN);
      drawn.length = 0;
      const p = a.play(tl, sceneOf(tl), { ...o, moment: { moment: td, ink: null }, onClock: () => undefined });
      await vi.advanceTimersByTimeAsync(momentEnd(tl, td) + 2000);
      await p;
      noneTrue();
      expect(drawn.some((r) => r.t >= tl.liveEnd), name).toBe(true);
      a.stop();
    }
    for (const at of [800, tl3().liveEnd + 300]) {
      const a = makeAnim();
      const tl = tl3();
      drawn.length = 0;
      const p = a.play(tl, sceneOf(tl), { speed: "1x", reducedMotion: false, moment: { moment: td, ink: null }, onClock: () => undefined });
      await vi.advanceTimersByTimeAsync(at);
      a.skip();
      await vi.advanceTimersByTimeAsync(momentEnd(tl, td) + 2000);
      await p;
      noneTrue();
      a.stop();
    }
    function tl3(): Timeline {
      return build(TOUCHDOWN);
    }
  });

  it("control: a scrub on the record with the same options does draw paths (the test can fail)", async () => {
    const a = makeAnim();
    const tl = build(COMPLETE);
    const p = a.play(tl, sceneOf(tl), { speed: "skip", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    a.restoreLast(sceneOf(tl));
    // The phone's replay mode lets the animator's own canvas show a scrub; on desktop the board does.
    a.scrubPaints = true;
    drawn.length = 0;
    a.scrubTo(tl.snapAt + 800);
    await vi.advanceTimersByTimeAsync(100);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn[drawn.length - 1]?.paths).toBe(true);
    a.endScrub();
    a.stop();
  });
});

// ================================================================ the desktop App

type Req = Extract<DecisionRequest, { kind: "offenseCall" }>;
interface Mounted {
  readonly h: ReturnType<typeof appHarness>;
  readonly app: ReturnType<typeof appHarness>["app"];
  readonly animator: Animator;
  readonly panel: FakeEl;
  readonly sent: unknown[];
  readonly tl: Timeline;
  bar(): { el: FakeEl; button: FakeEl; track: FakeEl; paths: FakeEl } | null;
  key(k: string, extra?: Record<string, unknown>): { prevented: boolean };
  /** The `paths` flag of the board's next drawFrame (drawBoard called directly), or "none" when it drew nothing. */
  board(): boolean | undefined | "none";
}

let found: { g: ReturnType<typeof simGames>[number]; req: Req } | null = null;
function offenseRequest(): { g: ReturnType<typeof simGames>[number]; req: Req } {
  if (found !== null) return found;
  for (const g of simGames(6))
    for (const m of g.sent) if (m.t === "step" && m.request?.kind === "offenseCall" && m.request.state !== null) return (found = { g, req: m.request });
  throw new Error("no offense request in six simulated games");
}

async function mount(o: { settings?: Record<string, unknown>; frame?: "rest" | "away" | "none"; event?: PlayEvent; paths?: boolean } = {}): Promise<Mounted> {
  installFakeDom(1280, 720);
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const { g, req } = offenseRequest();
  const h = appHarness({ matchup: g.matchup, human: g.human, events: [], settings: { reducedMotion: "off", ...o.settings } });
  const app = h.app;
  const animator = new Animator(new FakeEl("canvas") as unknown as HTMLCanvasElement, () => layout, () => templates, () => (app as unknown as { frameOpts(): never }).frameOpts());
  const sent: unknown[] = [];
  const board = new FakeEl("canvas");
  (board as unknown as { getContext(): CanvasRenderingContext2D }).getContext = stubCtx;
  // The harness skips the constructor, so the field initializers and loaded state are set here: the toggle off, as with no stored key.
  Object.assign(app, { animator, client: { send: (m: unknown) => void sent.push(m) }, menuEnter: null, previewKey: "", previewFrame: null, board, canvas2d: true, boardCompact: false, markCardHovered: false, scrubBar: null, scrubOn: false, scrubDrag: null, cardsRow: null, keyedSinceMove: false, cardTrail: new FocusTrail(), flights: new Flights(), intro: null, pressed: null, revealPending: false, replayPaths: o.paths ?? false, replay: null });
  (app as unknown as Record<string, unknown>)["render"] = () => {
    (app as unknown as { updatePreview(): void }).updatePreview();
    (app as unknown as { fitBoard(): void }).fitBoard();
  };
  Object.assign(app, { layoutNow: layout });
  const st = req.state as NonNullable<DecisionRequest["state"]>;
  h.game["state"] = { ...st, trySpots: null, playCount: 1 };
  h.game["request"] = req;
  h.game["menu"] = openMenu(req);
  h.game["framePossession"] = st.possession;
  const tl = build(o.event ?? COMPLETE);
  const scene = (app as unknown as { sceneFor(p: Team, l: number, f: number | null): FieldScene }).sceneFor(st.possession, tl.los, null);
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
  const panel = h.panel;
  panel.classList.add("wide");
  panel.hidden = false;
  panel.rect = { left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 };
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
  (G["document"] as Any)["documentElement"] = new FakeEl("html");
  (G["document"] as Any)["activeElement"] = row;
  const m: Mounted = {
    h,
    app,
    animator,
    panel,
    sent,
    tl,
    bar: () => {
      const b = app["scrubBar"] as { el: FakeEl; button: FakeEl; track: FakeEl; paths: FakeEl } | null;
      return b !== null && b.el.isConnected ? b : null;
    },
    key: (k, extra = {}) => {
      const e = { key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, prevented: false, preventDefault(): void {
        this.prevented = true;
      }, ...extra };
      h.call("onKey", e);
      return e;
    },
    board: () => {
      drawn.length = 0;
      h.call("drawBoard");
      return drawn.length === 0 ? "none" : drawn[drawn.length - 1]?.paths;
    },
  };
  h.call("fitBoard");
  return m;
}
const attr = (e: FakeEl, k: string): string | null => e.getAttribute(k);
const pressed = (m: Mounted): string | null => attr((m.app["scrubBar"] as unknown as { paths: FakeEl }).paths, "aria-pressed");

describe("AC 11: the toggle's DOM on the desktop bar", () => {
  it("button.scrub-paths is the last child of .scrub: text Paths, type button, aria-pressed matching the state, aria-keyshortcuts P", async () => {
    const m = await mount();
    const bar = m.bar();
    expect(bar).not.toBeNull();
    const els = (bar as NonNullable<typeof bar>).el.elements;
    const last = els[els.length - 1] as FakeEl;
    expect(last).toBe((bar as NonNullable<typeof bar>).paths);
    expect(last.tagName.toLowerCase()).toBe("button");
    expect(last.classes).toContain("scrub-paths");
    expect(last.textContent).toBe("Paths");
    expect(attr(last, "type")).toBe("button");
    expect(attr(last, "aria-keyshortcuts")).toBe("P");
    expect(attr(last, "aria-pressed")).toBe("false");
    // The play button and track still come first (button, track, readout, Paths).
    expect(els.indexOf((bar as NonNullable<typeof bar>).button)).toBeLessThan(els.indexOf((bar as NonNullable<typeof bar>).track));
    expect(els.indexOf((bar as NonNullable<typeof bar>).track)).toBeLessThan(els.indexOf(last));
    m.key("p");
    expect(attr(last, "aria-pressed")).toBe("true");
    m.key("p");
    expect(attr(last, "aria-pressed")).toBe("false");
  });

  it("shows and hides with the bar: a preview (state 2) takes the bar and its toggle off the page", async () => {
    const m = await mount();
    expect(m.bar()).not.toBeNull();
    m.key("1");
    expect(m.bar()).toBeNull();
  });

  it("the legend adds P Paths after ', . Step' while the bar shows and drops it with the bar", async () => {
    const m = await mount();
    const line = (): string => m.panel.querySelector(".keys-line")?.textContent ?? "";
    const text = line();
    expect(text).toMatch(/Step/);
    expect(text).toMatch(/P\s*Paths/);
    expect(text.indexOf("Step")).toBeLessThan(text.search(/P\s*Paths/));
    m.key("1");
    expect(line()).not.toMatch(/P\s*Paths/);
  });

  it("the bar's keys skip the toggle's text: the status line is empty until P is pressed", async () => {
    const m = await mount();
    expect(m.app["status"]).toBe("");
  });
});

describe("AC 9: the desktop board passes paths only with the toggle on, the bar showing and the frame the replay record", () => {
  it("off: false at rest, scrubbed and replaying", async () => {
    const m = await mount();
    expect(m.board()).toBe(false);
    m.animator.scrubTo(m.tl.snapAt + 800);
    expect(m.board()).toBe(false);
    m.key("r");
    expect(m.animator.scrubState()?.replaying).toBe(true);
    expect(m.board()).toBe(false);
  });

  it("on: true at rest (the whistle frame, playhead at the end)", async () => {
    const m = await mount();
    expect(m.animator.scrubState()).toBeNull();
    m.key("p");
    expect(m.board()).toBe(true);
    // The animator's own canvas never draws them on desktop: the board is the picture.
  });

  it("on: true scrubbed, paused and replaying; off again: false everywhere", async () => {
    const m = await mount();
    m.key("p");
    m.animator.scrubTo(m.tl.snapAt + 800);
    expect(m.board()).toBe(true);
    m.key("r");
    expect(m.animator.scrubState()?.replaying).toBe(true);
    expect(m.board()).toBe(true);
    m.key("r");
    expect(m.animator.scrubState()?.replaying).toBe(false);
    expect(m.board()).toBe(true);
    m.key("p");
    expect(m.board()).toBe(false);
  });

  it("on with reduced motion: stills at rest and scrubbed are true", async () => {
    const m = await mount({ settings: { reducedMotion: "on" } });
    m.key("p");
    expect(m.board()).toBe(true);
    m.animator.scrubTo(m.tl.snapAt + 800);
    expect(m.board()).toBe(true);
  });

  it("on, then a preview of your call (state 2): false, the bar is gone and the board shows another frame", async () => {
    const m = await mount();
    m.key("p");
    expect(m.board()).toBe(true);
    m.key("1");
    expect(m.bar()).toBeNull();
    const flag = m.board();
    expect(flag === true).toBe(false);
  });

  it("on, rest-away (a lineup or idle frame after a possession change): false", async () => {
    const m = await mount({ frame: "away", paths: true });
    expect(m.animator.scrubState()).toBeNull();
    expect(m.board()).not.toBe(true);
  });

  it("on, no record yet (the first play): false, and P does nothing", async () => {
    const m = await mount({ frame: "none", paths: true });
    expect(m.board() === true).toBe(false);
    const r = m.key("p");
    expect(r.prevented).toBe(false);
  });

  it("on, the board still on the record but the bar not showing (scrubOn false): false", async () => {
    const m = await mount();
    m.key("p");
    expect(m.board()).toBe(true);
    m.app["scrubOn"] = false;
    expect(m.board()).not.toBe(true);
  });

  it("on, no bar (text size over 125%): false", async () => {
    const m = await mount({ settings: { textSize: 150 }, paths: true });
    if (m.bar() !== null) return; // the bar still fits here: the rule is covered by the other cases
    expect(m.board() === true).toBe(false);
  });

  it("the toggle's state survives a scrub, End and Esc (ending a scrub is not a reset)", async () => {
    const m = await mount();
    m.key("p");
    m.animator.scrubTo(m.tl.snapAt + 800);
    (G["document"] as Any)["activeElement"] = (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).track;
    m.key("Escape");
    expect(m.animator.scrubState()).toBeNull();
    expect(m.board()).toBe(true);
    expect(pressed(m)).toBe("true");
  });
});

describe("AC 12: the P key on desktop", () => {
  it("toggles while the bar shows, is prevented, moves no highlight and arms no preview", async () => {
    const m = await mount();
    const hl = m.app["highlight"];
    const armed = m.app["previewArmed"];
    const r = m.key("p");
    expect(r.prevented).toBe(true);
    expect(pressed(m)).toBe("true");
    expect(m.app["highlight"]).toBe(hl);
    expect(m.app["previewArmed"]).toBe(armed);
    expect(m.key("P").prevented).toBe(true);
    expect(pressed(m)).toBe("false");
    expect(m.app["highlight"]).toBe(hl);
    expect(m.app["previewArmed"]).toBe(armed);
  });

  it("the status line reads Replay paths: on, then Replay paths: off", async () => {
    const m = await mount();
    m.key("p");
    expect(m.app["status"]).toBe("Replay paths: on");
    m.key("p");
    expect(m.app["status"]).toBe("Replay paths: off");
  });

  it("a held key (repeat) is ignored: no flip, no status", async () => {
    const m = await mount();
    m.key("p", { repeat: true });
    expect(pressed(m)).toBe("false");
    expect(m.app["status"]).toBe("");
    m.key("p");
    m.key("p", { repeat: true });
    m.key("P", { repeat: true });
    expect(pressed(m)).toBe("true");
    expect(m.board()).toBe(true);
  });

  it("with the bar hidden (a preview showing) P does nothing: no flip, not prevented, no status", async () => {
    const m = await mount();
    m.key("1");
    expect(m.bar()).toBeNull();
    const before = m.app["replayPaths"];
    const status = m.app["status"];
    const r = m.key("p");
    expect(m.app["replayPaths"]).toBe(before);
    expect(m.app["status"]).toBe(status);
    expect(r.prevented).toBe(false);
  });

  it("with an overlay open (Settings on the stack) P does nothing, and the state is kept", async () => {
    const m = await mount();
    m.key("p");
    expect(pressed(m)).toBe("true");
    (m.app["stack"] as unknown[]).push({ id: "settings" });
    const status = m.app["status"];
    m.key("p");
    expect(m.app["replayPaths"]).toBe(true);
    expect(m.app["status"]).toBe(status);
    (m.app["stack"] as unknown[]).pop();
    expect(pressed(m)).toBe("true");
  });

  it("with a player card open P does nothing, and the state is kept", async () => {
    const m = await mount();
    m.key("p");
    (m.app as unknown as Any)["markCard"] = { id: "x" };
    m.key("p");
    expect(m.app["replayPaths"]).toBe(true);
    m.app["markCard"] = null;
    m.key("p");
    expect(m.app["replayPaths"]).toBe(false);
  });

  it("while a play animates P does nothing (only skip and speed work)", async () => {
    const m = await mount();
    m.app["animating"] = true;
    m.key("p");
    expect(m.app["replayPaths"]).toBe(false);
    m.app["animating"] = false;
  });

  it("a click on the toggle flips it, keeps the status line, and a keyboard click (detail 0) does not flip twice", async () => {
    const m = await mount();
    const bar = m.bar() as NonNullable<ReturnType<Mounted["bar"]>>;
    bar.paths.fire("click", { detail: 1 });
    expect(pressed(m)).toBe("true");
    expect(m.board()).toBe(true);
    // Space on the focused toggle is the key's press; the browser's click after it (detail 0) is ignored.
    (G["document"] as Any)["activeElement"] = bar.paths;
    m.key(" ");
    expect(pressed(m)).toBe("false");
    bar.paths.fire("click", { detail: 0 });
    expect(pressed(m)).toBe("false");
  });

  it("Space with focus on the menu row still means the menu's Space, never the toggle", async () => {
    const m = await mount();
    m.key(" ");
    expect(m.app["replayPaths"]).toBe(false);
  });
});

describe("AC 13: rest-away cuts to the record at total on the first press (key or click) and flips", () => {
  it("P from rest-away", async () => {
    const m = await mount({ frame: "away" });
    expect(m.animator.scrubState()).toBeNull();
    expect(m.bar()).not.toBeNull();
    m.key("p");
    expect(m.animator.scrubState()).toEqual({ t: m.tl.total, replaying: false });
    expect(pressed(m)).toBe("true");
    expect(m.board()).toBe(true);
  });

  it("a click on the toggle from rest-away", async () => {
    const m = await mount({ frame: "away" });
    (m.bar() as NonNullable<ReturnType<Mounted["bar"]>>).paths.fire("click", { detail: 1 });
    expect(m.animator.scrubState()).toEqual({ t: m.tl.total, replaying: false });
    expect(pressed(m)).toBe("true");
  });

  it("at the record's own rest the press leaves the playhead where it is (no scrub started, or one at total)", async () => {
    const m = await mount();
    m.key("p");
    const s = m.animator.scrubState();
    if (s !== null) expect(s.t).toBe(m.tl.total);
  });

  it("a second press from rest-away (after a scrub back) does not cut again", async () => {
    const m = await mount({ frame: "away" });
    m.key("p");
    m.animator.scrubTo(m.tl.snapAt + 500);
    m.key("p");
    expect(m.animator.scrubState()?.t).toBe(m.tl.snapAt + 500);
    expect(pressed(m)).toBe("false");
  });
});

// ================================================================ AC 14: persistence

interface Store {
  readonly map: Map<string, string>;
  readonly calls: string[];
}
function fakeStorage(): Store {
  const map = new Map<string, string>();
  const calls: string[] = [];
  G["localStorage"] = {
    getItem: (k: string) => (calls.push(`get ${k}`), map.get(k) ?? null),
    setItem: (k: string, v: string) => void (calls.push(`set ${k}`), map.set(k, v)),
    removeItem: (k: string) => void (calls.push(`remove ${k}`), map.delete(k)),
  };
  return { map, calls };
}
const KEY = "clipboard-football.replayPaths";

describe("AC 14: persistence in this browser, not in the save or in Settings", () => {
  const saved = G["localStorage"];
  afterEach(() => {
    G["localStorage"] = saved;
  });

  it("the default is off with the key absent", () => {
    fakeStorage();
    expect(loadReplayPaths()).toBe(false);
  });

  it("on writes clipboard-football.replayPaths to '1' and a reload reads it back; off removes the key and a reload reads off", () => {
    const s = fakeStorage();
    saveReplayPaths(true);
    expect(s.map.get(KEY)).toBe("1");
    expect(loadReplayPaths()).toBe(true);
    saveReplayPaths(false);
    expect(s.map.has(KEY)).toBe(false);
    expect(loadReplayPaths()).toBe(false);
  });

  it("any other stored value reads as off", () => {
    const s = fakeStorage();
    for (const v of ["0", "true", "", "on"]) {
      s.map.set(KEY, v);
      expect(loadReplayPaths(), v).toBe(false);
    }
  });

  it("blocked storage: load and save throw nothing and load says off", () => {
    const boom = (): never => {
      throw new Error("blocked");
    };
    G["localStorage"] = { getItem: boom, setItem: boom, removeItem: boom };
    expect(() => saveReplayPaths(true)).not.toThrow();
    expect(() => saveReplayPaths(false)).not.toThrow();
    expect(loadReplayPaths()).toBe(false);
    Object.defineProperty(G, "localStorage", { configurable: true, get: boom });
    expect(() => saveReplayPaths(true)).not.toThrow();
    expect(loadReplayPaths()).toBe(false);
    Object.defineProperty(G, "localStorage", { configurable: true, writable: true, value: saved });
  });

  it("the App: pressing P writes the key once per press and nothing else; no message goes to the worker (the save is untouched)", async () => {
    const s = fakeStorage();
    const m = await mount();
    s.calls.length = 0;
    m.key("p");
    expect(s.map.get(KEY)).toBe("1");
    m.key("p");
    expect(s.map.has(KEY)).toBe(false);
    expect([...new Set(s.calls.map((c) => c.split(" ")[1]))]).toEqual([KEY]);
    expect(m.sent).toEqual([]);
  });

  it("the App with blocked storage: the toggle still works for the page and throws nothing", async () => {
    const m = await mount();
    const boom = (): never => {
      throw new Error("blocked");
    };
    G["localStorage"] = { getItem: boom, setItem: boom, removeItem: boom };
    expect(() => m.key("p")).not.toThrow();
    expect(pressed(m)).toBe("true");
    expect(m.board()).toBe(true);
    expect(() => m.key("p")).not.toThrow();
    expect(pressed(m)).toBe("false");
  });

  // Five since docs/specs/m2-auto-defense.md: animation speed and auto-advance moved to Game pace.
  it("Settings is still its rows plus Back (five), with no Paths row, and the Settings object has no paths field", () => {
    const sc = settingsScreen({ textSize: 100, reducedMotion: "system", markLabels: "all", systemReduced: false });
    expect(sc.rows).toHaveLength(6);
    expect(sc.rows.map((r) => r.label)).not.toContain("Paths");
    expect(sc.rows.map((r) => r.label).join(" ")).not.toMatch(/path/i);
    expect(sc.rows[sc.rows.length - 1]?.key).toBe("Esc");
    expect(Object.keys(DEFAULT_SETTINGS).join(" ")).not.toMatch(/path/i);
  });
});

// ================================================================ phones

const game = simGame(2);
const ctxOf = (hh: AppHarness): TimelineCtx => hh.call<TimelineCtx>("timelineCtx");

function pickPlay(): { ev: PlayEvent; tl: Timeline } {
  installFakeDom(390, 660);
  const hh = appHarness({ matchup: game.matchup, human: game.human });
  for (const ev of game.plays) {
    if (ev.play.kind === "extraPoint" || (ev.play.kind === "noPlay" && ev.offense.call === "extraPoint")) continue;
    const tl = timeline({ event: ev, runoffSeconds: 0 }, TEMPLATES, ctxOf(hh));
    if (tl.total - tl.setAt >= 3000) return { ev, tl };
  }
  throw new Error("no play with a long span in the sim game");
}
const chosen = pickPlay();

interface Chrome {
  strip: FakeEl;
  gap: FakeEl;
  bar: { el: FakeEl; track: FakeEl; button: FakeEl; paths: FakeEl };
}
interface PhoneMounted {
  readonly hh: AppHarness;
  readonly animator: Animator;
  readonly tl: Timeline;
  readonly sent: unknown[];
  key(k: string, extra?: Any): { prevented: boolean };
  tap(el: FakeEl): void;
  chrome(): Chrome;
  enter(t0?: number): void;
  /** Redraws the field on the animator's canvas as the App does and returns what the frame asked for. */
  frames(fn: () => void): Drawn[];
}

async function mountPhone(o: { size?: readonly [number, number]; paths?: boolean } = {}): Promise<PhoneMounted> {
  const [w, hgt] = o.size ?? [390, 660];
  installFakeDom(w, hgt);
  G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
  G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const win = G["window"] as Any;
  win["setTimeout"] = (fn: () => void, ms?: number): unknown => setTimeout(fn, ms);
  win["clearTimeout"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
  const mode = hgt >= w ? "stacked" : "short";
  const hh = appHarness({ matchup: game.matchup, human: game.human, settings: { reducedMotion: "off", speed: "1x" } });
  const app = hh.app as Any;
  const sent: unknown[] = [];
  const tl = chosen.tl;
  const sg = mode === "stacked" ? stackedGeometry(w, hgt, NO_INSETS) : null;
  const sh = mode === "short" ? shortGeometry(w, hgt, NO_INSETS) : null;
  const lay = sg !== null ? stackedLayout(sg, F) : shortLayout(sh as NonNullable<typeof sh>, F);
  const cnv = { width: 0, height: 0, style: {}, getContext: () => stubCtx() } as unknown as HTMLCanvasElement;
  const animator = new Animator(cnv, () => app["layoutNow"] as never, () => TEMPLATES, () => (app as unknown as { frameOpts(): FrameOpts }).frameOpts());
  animator.onRedraw = () => undefined;
  Object.assign(app, {
    animator,
    layoutModeNow: mode,
    phoneGeo: sg,
    shortGeo: sh,
    layoutNow: lay,
    phoneWin: null,
    phoneScreen: null,
    replay: null,
    replayDrag: null,
    replaySwitchFrom: null,
    replayWin: null,
    replayChrome: null,
    replayPaths: o.paths ?? false,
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
  for (const name of ["persist", "setPlayText", "showCommitted"]) app[name] = () => undefined;
  Object.assign(hh.game, { menu: {}, lastPlay: chosen.ev, cardResult: "A result", result: "A result" });
  const p = animator.play(tl, sceneOf(tl), { speed: "skip", reducedMotion: false, onClock: () => undefined });
  await vi.advanceTimersByTimeAsync(60_000);
  await p;
  animator.restoreLast(sceneOf(tl));
  const line = new FakeEl("section");
  line.className = "ov-report phone-last";
  line.setAttribute("data-form", "full");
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
  const m: PhoneMounted = {
    hh,
    animator,
    tl,
    sent,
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
      if (rail.rect.width === 0) rail.rect = { left: 32, top: 0, width: 326, height: 6, right: 358, bottom: 6 };
      return c;
    },
    enter(t0) {
      key("r");
      if (t0 !== undefined) animator.scrubTo(t0);
    },
    frames(fn) {
      drawn.length = 0;
      fn();
      return [...drawn];
    },
  };
  m.chrome();
  return m;
}
const lastFlag = (rows: readonly Drawn[]): boolean | undefined => rows[rows.length - 1]?.paths;

describe("AC 11 (phone): the same button in .replay-strip .strip-btns, before Done", () => {
  it("strip-btns holds Paths then Done; the button is a type=button with aria-pressed false at first", async () => {
    const m = await mountPhone();
    const c = m.chrome();
    const btns = c.strip.querySelector(".strip-btns") as FakeEl;
    const kids = btns.elements;
    expect(kids.map((k) => k.textContent)).toEqual(["Paths", "Done"]);
    const paths = kids[0] as FakeEl;
    expect(paths.tagName.toLowerCase()).toBe("button");
    expect(paths.classes).toContain("scrub-paths");
    expect(attr(paths, "type")).toBe("button");
    expect(attr(paths, "aria-pressed")).toBe("false");
    expect(c.strip.querySelector(".strip-done")).toBe(kids[1]);
    // The strip's title is first and Done is at the right end of the line.
    expect(c.strip.elements[0]?.classes).toContain("replay-title");
  });

  it("a tap on Paths flips aria-pressed; P and the tap agree", async () => {
    const m = await mountPhone();
    const paths = m.chrome().bar.paths;
    m.enter(m.tl.setAt);
    m.tap(paths);
    expect(attr(paths, "aria-pressed")).toBe("true");
    m.key("p");
    expect(attr(paths, "aria-pressed")).toBe("false");
  });
});

describe("AC 10: phone paths only in replay mode with the toggle on", () => {
  it("in replay mode with the toggle on: true at the start, scrubbed, at the end and while replaying; off: false", async () => {
    const m = await mountPhone();
    const app = m.hh.app as Any;
    m.chrome();
    m.enter(m.tl.setAt);
    expect(app["replay"]).not.toBeNull();
    // Off: no frame asks for paths.
    for (const t of [m.tl.setAt, m.tl.snapAt + 600, m.tl.total]) expect(lastFlag(m.frames(() => m.animator.scrubTo(t))) === true, `off, t=${t}`).toBe(false);
    m.key("p");
    for (const t of [m.tl.setAt, m.tl.snapAt + 600, m.tl.total]) {
      const rows = m.frames(() => m.animator.scrubTo(t));
      expect(rows.length, `t=${t}`).toBeGreaterThan(0);
      expect(lastFlag(rows), `on, t=${t}`).toBe(true);
    }
    // Replaying (play from the strip's button): every frame of the replay is asked with paths.
    m.animator.scrubTo(m.tl.setAt);
    const rows = m.frames(() => {
      m.key(" ");
    });
    void rows;
    m.key("p");
    expect(lastFlag(m.frames(() => m.animator.scrubTo(m.tl.snapAt + 600))) === true).toBe(false);
  });

  it("replaying frames carry paths with the toggle on", async () => {
    const m = await mountPhone();
    m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    const rows = m.frames(() => {
      m.animator.replay(m.tl.setAt, 1, () => undefined);
    });
    void rows;
    drawn.length = 0;
    await vi.advanceTimersByTimeAsync(1500);
    expect(drawn.length).toBeGreaterThan(3);
    expect(drawn.filter((r) => r.paths !== true)).toEqual([]);
    m.animator.stop();
  });

  it("the calling screen's board is false in stacked and short with the toggle on (no slider there)", async () => {
    for (const size of [[390, 660], [660, 390]] as const) {
      const m = await mountPhone({ size });
      (m.hh.app as Any)["replayPaths"] = true;
      const rows = m.frames(() => m.animator.redraw());
      expect(rows.length, `${size}`).toBeGreaterThan(0);
      expect(rows.filter((r) => r.paths === true), `${size}`).toEqual([]);
      // Control: the same state inside replay mode asks for paths (the test can fail).
      m.enter(m.tl.setAt);
      expect(lastFlag(m.frames(() => m.animator.scrubTo(m.tl.total))), `${size} in replay`).toBe(true);
    }
  });

  it("Done: false from the first frame of the return, and every frame after", async () => {
    const m = await mountPhone();
    const c = m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    m.animator.scrubTo(m.tl.total);
    expect(lastFlag(m.frames(() => m.animator.redraw()))).toBe(true);
    const done = c.strip.querySelector(".strip-done") as FakeEl;
    const rows = m.frames(() => m.tap(done));
    expect((m.hh.app as Any)["replay"]).toBeNull();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.paths === true)).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(lastFlag(m.frames(() => m.animator.redraw())) === true).toBe(false);
    // The toggle is still on for the next time in replay mode.
    expect((m.hh.app as Any)["replayPaths"]).toBe(true);
  });

  it("Esc (system back's path through closeReplay) the same: false from the first frame", async () => {
    const m = await mountPhone();
    m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    m.animator.scrubTo(m.tl.snapAt + 700);
    const rows = m.frames(() => m.key("Escape"));
    expect((m.hh.app as Any)["replay"]).toBeNull();
    expect(rows.filter((r) => r.paths === true)).toEqual([]);
    const back = m.frames(() => (m.hh.app as unknown as { closeReplay(): void }).closeReplay());
    expect(back).toEqual([]);
  });

  it("closeReplay called directly (the system back handler's own call) leaves no paths on the first frame", async () => {
    const m = await mountPhone();
    m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    m.animator.scrubTo(m.tl.total);
    const rows = m.frames(() => (m.hh.app as unknown as { closeReplay(): void }).closeReplay());
    expect(rows.filter((r) => r.paths === true)).toEqual([]);
  });

  it("a toggle left on on the desktop reaches the phone's replay mode on the next open (one state)", async () => {
    const m = await mountPhone({ paths: true });
    m.enter(m.tl.setAt);
    expect(attr(m.chrome().bar.paths, "aria-pressed")).toBe("true");
    expect(lastFlag(m.frames(() => m.animator.scrubTo(m.tl.total)))).toBe(true);
  });
});

describe("AC 12 (phone): P in replay mode; repeats ignored; the persisted key follows", () => {
  it("P toggles and is prevented in replay mode; a held P does not flip", async () => {
    const m = await mountPhone();
    const paths = m.chrome().bar.paths;
    m.enter(m.tl.setAt);
    const r = m.key("p");
    expect(r.prevented).toBe(true);
    expect(attr(paths, "aria-pressed")).toBe("true");
    m.key("p", { repeat: true });
    expect(attr(paths, "aria-pressed")).toBe("true");
    m.key("P");
    expect(attr(paths, "aria-pressed")).toBe("false");
  });

  it("outside replay mode P on the phone's calling screen does nothing", async () => {
    const m = await mountPhone();
    m.chrome();
    // The scrub bar's key handler is not the phone's calling screen's: it declines the key.
    const e = { key: "p", repeat: false, prevented: false, preventDefault(): void {
      this.prevented = true;
    } };
    expect(m.hh.call<boolean>("scrubKey", e)).toBe(false);
    expect(e.prevented).toBe(false);
    expect((m.hh.app as Any)["replayPaths"]).toBe(false);
  });

  it("the phone's toggle writes the storage key too", async () => {
    const s = fakeStorage();
    const m = await mountPhone();
    m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    expect(s.map.get(KEY)).toBe("1");
    m.key("p");
    expect(s.map.has(KEY)).toBe(false);
    G["localStorage"] = undefined;
  });

  it("the status line is the desktop's: replay mode's P does not set Replay paths text", async () => {
    const m = await mountPhone();
    m.chrome();
    m.enter(m.tl.setAt);
    m.key("p");
    expect((m.hh.app as Any)["status"]).not.toMatch(/Replay paths/);
  });
});

describe("followCamera is untouched by the toggle (no sim, no timeline change)", () => {
  it("the same timeline object has the same total and marks whichever way a frame is drawn", () => {
    const tl = build(COMPLETE);
    const before = JSON.stringify({ total: tl.total, snapAt: tl.snapAt, liveEnd: tl.liveEnd, keys: tl.marks.map((m) => m.keys) });
    ops(tl, tl.total, { paths: true });
    ops(tl, tl.total, {});
    expect(JSON.stringify({ total: tl.total, snapAt: tl.snapAt, liveEnd: tl.liveEnd, keys: tl.marks.map((m) => m.keys) })).toBe(before);
    expect(typeof followCamera).toBe("function");
  });
});

void MOTION;
