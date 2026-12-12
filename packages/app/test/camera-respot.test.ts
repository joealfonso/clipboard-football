// Engineer's tests for "Chunk 3 rulings" R16 (docs/specs/m2-phone-layout.md): the camera's pan to a
// respotted ball (layout.ts followCamera, respotOf, respotCamera) and the stacked board's limit on the
// deepest-mark move (phone.ts stackedBoardCamera). Test-writer's spec tests are phone-r16.spec.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import { downTagReachPx, type FieldScene, type FrameOpts } from "../src/ui/field";
import { boardCamera, followCamera, layoutFor, NO_INSETS, panCamera, respotOf, type Layout } from "../src/ui/layout";
import { at } from "../src/ui/motion";
import { PHONE, stackedBoardCamera, stackedFit, stackedGeometry, stackedLayout } from "../src/ui/phone";
import { timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { appHarness, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";
import type { TextSize } from "../src/ui/screens";

const F = TEMPLATES.field;
const g = simGame(1);
installFakeDom(390, 660);
const ctx = appHarness({ matchup: g.matchup, human: g.human }).call<TimelineCtx>("timelineCtx");
const tls: { ev: PlayEvent; i: number; tl: Timeline }[] = [];
for (const [i, ev] of g.plays.entries()) {
  try {
    tls.push({ ev, i, tl: timeline({ event: ev, runoffSeconds: 0, human: ev.before.possession === g.human ? "offense" : "defense" }, TEMPLATES, ctx) });
  } catch {
    /* a kick try needs its spot; not a camera case */
  }
}
const pan = { ms: DUR.snap, reduced: false };
const YARDS = [64, 50, 40, 25.8];
const ts = (tl: Timeline): number[] => {
  const out: number[] = [];
  for (let t = 0; t <= tl.total; t += 25) out.push(t);
  return [...out, tl.liveEnd, tl.total];
};

describe("R16: the respot", () => {
  it("every respot the timeline draws is found at the whistle, on the ball's drawn spot", () => {
    let found = 0;
    for (const { tl } of tls) {
      const r = respotOf(tl);
      if (r === null) continue;
      found++;
      expect(r.t).toBeGreaterThanOrEqual(tl.liveEnd - 1e-6);
      expect(at(tl.ball, r.t).y).toBe(r.y);
      expect(at(tl.ball, tl.total).y).toBe(r.y);
    }
    expect(found).toBeGreaterThan(0);
  });

  it("seed 1 plays 24 and 92 (deep incompletions) respot to the line of scrimmage", () => {
    for (const i of [24, 92]) {
      const p = tls.find((x) => x.i === i) as (typeof tls)[number];
      expect(p.ev.play.kind).toBe("pass");
      const r = respotOf(p.tl);
      expect(r?.y).toBe(p.tl.los);
    }
  });
});

describe("R16: followCamera with the respot pan", () => {
  it("the default is the pan at dur.snap with motion", () => {
    for (const { tl } of tls.filter((x) => respotOf(x.tl) !== null).slice(0, 10)) for (const t of ts(tl)) expect(followCamera(tl, t, 25.8, F.losFromTop, F.panEdgeYards)).toBe(followCamera(tl, t, 25.8, F.losFromTop, F.panEdgeYards, pan));
  });

  it("golden: with no out-of-view respot, every t gives today's camera; before a respot, too", () => {
    for (const { tl } of tls)
      for (const y of YARDS) {
        const r = respotOf(tl);
        const old = (t: number): number => followCamera(tl, t, y, F.losFromTop, F.panEdgeYards, null);
        const inView = r === null || panCamera(old(r.t), r.y, y, F.panEdgeYards) === old(r.t);
        for (const t of ts(tl)) if (inView || t < (r as { t: number }).t) expect(followCamera(tl, t, y, F.losFromTop, F.panEdgeYards, pan)).toBe(old(t));
      }
  });

  it("an out-of-view respot: today's camera at the jump, the pan's end from dur.snap later, monotonic on ease.standard between; a cut under reduced motion", () => {
    let panned = 0;
    for (const { tl } of tls)
      for (const y of YARDS) {
        const r = respotOf(tl);
        if (r === null) continue;
        const c0 = followCamera(tl, r.t, y, F.losFromTop, F.panEdgeYards, null);
        const end = panCamera(c0, r.y, y, F.panEdgeYards);
        if (end === c0) continue;
        panned++;
        expect(followCamera(tl, r.t, y, F.losFromTop, F.panEdgeYards, pan)).toBe(c0);
        expect(tl.total - r.t).toBeGreaterThanOrEqual(DUR.snap);
        expect(followCamera(tl, r.t + DUR.snap, y, F.losFromTop, F.panEdgeYards, pan)).toBeCloseTo(end, 9);
        expect(followCamera(tl, tl.total, y, F.losFromTop, F.panEdgeYards, pan)).toBeCloseTo(end, 9);
        let prev = c0;
        for (let t = r.t; t <= r.t + DUR.snap; t += 10) {
          const c = followCamera(tl, t, y, F.losFromTop, F.panEdgeYards, pan);
          expect((c - prev) * Math.sign(end - c0)).toBeGreaterThanOrEqual(-1e-12);
          prev = c;
        }
        // The spot is drawn inside the view at rest.
        expect(r.y).toBeLessThanOrEqual(end + 1e-9);
        expect(r.y).toBeGreaterThanOrEqual(end - y - 1e-9);
        expect(followCamera(tl, r.t, y, F.losFromTop, F.panEdgeYards, { ...pan, reduced: true })).toBeCloseTo(end, 9);
      }
    // Plays 24 and 92 pan on the 25.8-yard board at least.
    expect(panned).toBeGreaterThan(0);
  });

  it("short's return keeps one camera: every respot's pan ends inside the whistle hold (templates.json holdMs 400 against dur.snap 320)", () => {
    expect(TEMPLATES.timing.holdMs).toBeGreaterThanOrEqual(DUR.snap);
    for (const { tl } of tls) {
      const r = respotOf(tl);
      if (r === null) continue;
      expect(tl.total - r.t).toBeGreaterThanOrEqual(DUR.snap);
      // The play's last frame and the board's whistle frame are the same t in short: one camera.
      for (const y of [40, 50]) expect(followCamera(tl, tl.total, y, F.losFromTop, F.panEdgeYards, pan)).toBe(followCamera(tl, tl.total + 1000, y, F.losFromTop, F.panEdgeYards, pan));
    }
  });
});

describe("R16: the stacked board's deepest-mark limit", () => {
  const s = 5.8;
  const yards = 230 / s;
  const reach = downTagReachPx(1);

  it("unchanged when the line sits a yard inside both edges with its tag on the board", () => {
    const cam = boardCamera(50, yards, [44, 46], "O", F.losFromTop);
    expect(stackedBoardCamera(cam, 50, yards, s, reach)).toBe(cam);
  });

  it("a deep man that pushes the line under the bottom: the camera nearest boardCamera with the line a yard up", () => {
    const los = 50;
    // A man as deep as the board is tall pulls the camera up until the line falls off the bottom (seed 1 play 10's kind of case).
    const cam = boardCamera(los, yards, [los + yards], "X", F.losFromTop);
    expect((cam - los) * s).toBeGreaterThan(230 - s);
    const lim = stackedBoardCamera(cam, los, yards, s, reach);
    expect((lim - los) * s).toBeCloseTo(230 - s, 9);
  });

  it("the tag binds at the top: the pill's top stays on the board", () => {
    const los = 60;
    // Your deepest man so deep the move puts the line half a yard under the top, its tag off it.
    const cam = boardCamera(los, yards, [los - yards + 1.5], "O", F.losFromTop);
    expect((cam - los) * s).toBeLessThan(reach);
    const lim = stackedBoardCamera(cam, los, yards, s, reach);
    expect((lim - los) * s - reach).toBeGreaterThanOrEqual(-1e-9);
    expect((lim - los) * s).toBeGreaterThanOrEqual(s - 1e-9);
  });

  it("larger text grows the tag's reach", () => {
    expect(downTagReachPx(2)).toBeGreaterThan(downTagReachPx(1));
  });
});

// Review fixes (chunk 4 final review, FLAG 1 and NOTE 2): the live loop's camera around the respot.
describe("R16 review: the animator's live camera at a respot", () => {
  const base = layoutFor(390, 660, F);
  // A phone-like view of `yards` field yards starting `top` px down the canvas.
  const viewed = (yards: number, top = 0): Layout => ({ ...base, view: { top, height: yards * base.s } });
  const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 };
  let lay: Layout = viewed(25.8);
  let animator: Animator;
  const stubCtx = (): CanvasRenderingContext2D =>
    new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : k === "measureText" ? (x: string) => ({ width: x.length * 7 }) : () => undefined),
      set: (o, k: string, v: unknown) => ((o[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
  const last = (): { t: number; camera: number } => (animator as unknown as { last: { t: number; camera: number } }).last;
  const p24 = (tls.find((x) => x.i === 24) as (typeof tls)[number]).tl;
  const r24 = respotOf(p24) as { t: number; y: number };
  const scene: FieldScene = { los: p24.los, firstDown: null, bottomName: "A", topName: "B", endZoneYards: 10 };
  const endAt = (l: Layout): number => followCamera(p24, p24.total, (l.view as { height: number }).height / l.s, F.losFromTop, F.panEdgeYards, pan) + (l.view as { top: number }).top / l.s;

  beforeEach(() => {
    const G = globalThis as Record<string, unknown>;
    G["window"] = { devicePixelRatio: 1 };
    G["requestAnimationFrame"] = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16);
    G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    const c = stubCtx();
    lay = viewed(25.8);
    animator = new Animator({ width: 0, height: 0, style: {}, getContext: () => c } as unknown as HTMLCanvasElement, () => lay, () => TEMPLATES, () => opts);
  });
  afterEach(() => {
    vi.useRealTimers();
    const G = globalThis as Record<string, unknown>;
    delete G["window"];
    delete G["requestAnimationFrame"];
    delete G["cancelAnimationFrame"];
  });

  it("play 24 pans at the respot on a 25.8-yard view (the cases below need a pan)", () => {
    const c0 = followCamera(p24, r24.t, 25.8, F.losFromTop, F.panEdgeYards, null);
    expect(Math.abs(panCamera(c0, r24.y, 25.8, F.panEdgeYards) - c0)).toBeGreaterThan(1);
  });

  it("a skip 100 ms into the pan saves the pan's end, at t = total, not a half-panned camera", async () => {
    void animator.play(p24, scene, { speed: "1x", reducedMotion: false, onClock: () => undefined });
    await vi.advanceTimersByTimeAsync(r24.t + 100);
    expect(animator.shown()?.t ?? 0).toBeGreaterThan(r24.t);
    expect(animator.shown()?.t ?? Infinity).toBeLessThan(r24.t + DUR.snap);
    // Mid-pan: the live camera is between the jump's and the end's.
    expect(Math.abs(animator.rawCamera() - endAt(lay))).toBeGreaterThan(1e-3);
    animator.skip();
    await vi.advanceTimersByTimeAsync(50);
    expect(last().t).toBe(p24.total);
    expect(last().camera).toBeCloseTo(endAt(lay), 9);
    expect(animator.rawCamera()).toBeCloseTo(endAt(lay), 9);
  });

  it.each([
    [40, 2],
    [64, 0],
  ])("a turn 100 ms into the pan to a %i-yard view (offset %i yards): the pan ends at the new view's camera", async (yards, offYards) => {
    let done = false;
    void animator.play(p24, scene, { speed: "1x", reducedMotion: false, onClock: () => undefined }).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(r24.t + 100);
    expect(animator.shown()?.t ?? Infinity).toBeLessThan(r24.t + DUR.snap);
    lay = viewed(yards, offYards * base.s);
    animator.relayout();
    await vi.advanceTimersByTimeAsync(p24.total - r24.t + 1000);
    expect(done).toBe(true);
    expect(last().camera).toBeCloseTo(endAt(lay), 9);
    // Not the old view's end.
    expect(Math.abs(endAt(lay) - endAt(viewed(25.8)))).toBeGreaterThan(1e-3);
    // On 64 yards the spot is in the new view: no pan, the camera is the new view's at the jump.
    if (yards === 64) expect(endAt(lay)).toBeCloseTo(followCamera(p24, r24.t, 64, F.losFromTop, F.panEdgeYards, null), 9);
  });
});

// Review fix (NOTE 3): the limit reads the down tag at the size it is drawn, the phone's capped label size.
describe("R16 review: the stacked limit at large text", () => {
  it("320x480, seed 1's calling screens: at 200% text the board camera is the one 125% (PHONE.labelTextCap) gives", { timeout: 300_000 }, () => {
    // With the uncapped 200% reach (12 px more) the two differ on seed 1's frames: checked against the old code.
    expect(PHONE.labelTextCap).toBe(1.25);
    installFakeDom(320, 480);
    const geo = stackedGeometry(320, 480, NO_INSETS);
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 480 - 250, s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    const cams = (textSize: TextSize): number[] => {
      const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { textSize } });
      Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: stackedLayout(geo, F), phoneFit: fit });
      return tls.map(({ ev, tl }) => {
        Object.assign(hh.game, { state: ev.before, framePossession: ev.before.possession });
        Object.assign(hh.app, { animator: { shown: () => ({ tl, scene: {}, t: tl.snapAt }), replayRecord: () => null } });
        return hh.call<number | null>("boardCanvasCamera") as number;
      });
    };
    expect(cams(200)).toEqual(cams(125));
  });
});
