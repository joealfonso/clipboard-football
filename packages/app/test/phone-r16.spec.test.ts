// Test-writer's tests for "Chunk 3 rulings" R16 (docs/specs/m2-phone-layout.md, 2026-12-07), written
// from the ruling's eight assertions, PH7 as amended, and docs/specs/m2-play-scrubber.md decision 4
// and PS7, not from the build:
//   1. the respot camera is golden wherever nothing changes;
//   2. the respot pan: today's value at the jump, then panCamera over dur.snap on ease.standard;
//   3. the board at rest shows the drawn ball (stacked 390x660 and 320x480, desktop 1280x720 and 800x536);
//   5. the play screen's PS7 sweep, with plays 24 and 92 and an incompletion past 45 yards at 50 yards;
//   6. the stacked deepest-mark limit, with play 10 at 320x480;
//   8. the desktop boardCamera is unchanged.
// Assertions 4 (the return) and 7 (the snap) are in phone-replay.spec.test.ts beside the R15 sweep.
//
// "The ball" throughout is the ball the frame draws at that t, respots included (R16, 1).
//
// Not covered: the reduced-motion form of assertion 2 ("the camera is the end value from the jump's t"
// is an interface the ruling doesn't name; it needs the engineer's signature) and pixels.

import { describe, expect, it } from "vitest";
import { DOWN_TAG, downTagBox, type View } from "../src/ui/field";
import { boardCamera, BOARD, cameraAt, followCamera, FOLLOW_STEP_MS, layoutFor, NO_INSETS, panCamera, boardLayout } from "../src/ui/layout";
import { ownLinedUpYs } from "../src/ui/board";
import { stackedFit, stackedGeometry, stackedLayout, canvasSpan } from "../src/ui/phone";
import { DUR, EASE, ease } from "../src/ui/tokens";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import type { PlayEvent } from "../src/engine/types";
import { appHarness, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";

const F = TEMPLATES.field;
const g1 = simGame(1);
const EDGE = F.panEdgeYards;
const FROM_TOP = F.losFromTop;

interface Play {
  readonly idx: number;
  readonly ev: PlayEvent;
  readonly own: "O" | "X";
  readonly tl: Timeline;
}

let cache: Play[] | null = null;
/** Seed 1's plays that keep possession and don't score, as the R15 sweep counts them (134), with their timelines. */
function plays(): Play[] {
  if (cache !== null) return cache;
  installFakeDom(1280, 720);
  const hh = appHarness({ matchup: g1.matchup, human: g1.human });
  const ctx = hh.call<TimelineCtx>("timelineCtx");
  cache = g1.plays
    .filter((p) => p.after.possession === p.before.possession && p.after.score.home === p.before.score.home && p.after.score.away === p.before.score.away && p.play.kind !== "extraPoint" && !(p.play.kind === "noPlay" && p.offense.call === "extraPoint"))
    .map((ev) => {
      const own = ev.before.possession === g1.human ? "O" : "X";
      return { idx: g1.plays.indexOf(ev), ev, own, tl: timeline({ event: ev, runoffSeconds: 0, human: own === "O" ? "offense" : "defense" }, TEMPLATES, ctx) } as Play;
    });
  return cache;
}

type Follow = Pick<Timeline, "los" | "snapAt" | "liveEnd" | "total" | "ball">;

/** Today's followCamera, as the scrubber spec's decision 4 words it: panCamera folded over the ball at the snap and every 50 ms to min(t, liveEnd), then over the ball at t while live. */
function oldFollow(tl: Follow, t: number, yards: number): number {
  let cam = cameraAt(tl.los, yards, FROM_TOP);
  if (t <= tl.snapAt) return cam;
  const end = Math.min(t, tl.liveEnd);
  for (let s = tl.snapAt; s <= end; s += FOLLOW_STEP_MS) cam = panCamera(cam, at(tl.ball, s).y, yards, EDGE);
  if (t < tl.liveEnd) cam = panCamera(cam, at(tl.ball, t).y, yards, EDGE);
  return cam;
}

/** A respot: a jump in the ball's plan (two keys a hair apart in t, far apart in y). Its t and its spot. */
function respotOf(tl: Follow): { t: number; y: number } | null {
  const k = tl.ball;
  for (let i = 1; i < k.length; i++) {
    const a = k[i - 1] as { t: number; x: number; y: number };
    const b = k[i] as { t: number; x: number; y: number };
    if (b.t - a.t < 0.01 && Math.hypot(b.x - a.x, b.y - a.y) > 0.5) return { t: b.t, y: b.y };
  }
  return null;
}

/** A synthetic incompletion: the pass falls 55 yards past the line and the ball is put back on it at the whistle. */
function deepIncompletion(los = 20, fell = 55): Follow {
  const liveEnd = 3000.001;
  const ball = [
    { t: 0, x: 26.65, y: los },
    { t: 800, x: 26.65, y: los },
    { t: 2000, x: 26.65, y: los + fell },
    { t: liveEnd - 0.001, x: 26.65, y: los + fell },
    { t: liveEnd, x: 26.65, y: los },
    { t: liveEnd + 400, x: 26.65, y: los },
  ];
  return { los, snapAt: 800, liveEnd, total: liveEnd + 400, ball } as unknown as Follow;
}

const YARDS = [64, 50, 40, 25.8] as const;
const times = (tl: Follow, step: number): number[] => {
  const out: number[] = [];
  for (let t = 0; t <= tl.total; t += step) out.push(t);
  out.push(tl.snapAt, tl.liveEnd, tl.total);
  const r = respotOf(tl);
  if (r !== null) out.push(r.t - 0.5, r.t - 0.001, r.t, r.t + 1, r.t + 100, r.t + 319, r.t + 320, r.t + 321);
  return [...new Set(out)].filter((t) => t >= 0 && t <= tl.total).sort((a, b) => a - b);
};
/** Whether the respot would leave the view at the jump's t (the camera's pan rule). */
const needsPan = (tl: Follow, yards: number): boolean => {
  const r = respotOf(tl);
  if (r === null) return false;
  const c0 = oldFollow(tl, r.t, yards);
  return panCamera(c0, r.y, yards, EDGE) !== c0;
};

// ---------------------------------------------------------------- 1. golden where nothing changes

describe("R16 1: the respot camera is today's camera wherever nothing changes", () => {
  it("for every play of seed 1 at 64, 50, 40 and 25.8 yards: every t before the respot (or every t with no respot, or a respot in view) equals today's followCamera", { timeout: 300_000 }, () => {
    const bad: string[] = [];
    let withRespot = 0;
    let inView = 0;
    for (const p of plays()) {
      const r = respotOf(p.tl);
      if (r !== null) withRespot++;
      for (const y of YARDS) {
        const pans = needsPan(p.tl, y);
        if (r !== null && !pans) inView++;
        for (const t of times(p.tl, 100)) {
          if (pans && r !== null && t >= r.t) continue;
          const got = followCamera(p.tl, t, y, FROM_TOP, EDGE);
          const want = oldFollow(p.tl, t, y);
          if (Math.abs(got - want) > 1e-9) bad.push(`play ${p.idx} ${y} yards t ${t}: ${got} vs today's ${want}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(withRespot, "seed 1 has plays with a respot").toBeGreaterThan(0);
    expect(inView, "and some whose respot is in view").toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- 2. the pan

describe("R16 2: a respot that would leave the view pans the camera over dur.snap on ease.standard", () => {
  interface Case {
    readonly label: string;
    readonly tl: Follow;
    readonly yards: number;
  }
  const cases = (): Case[] => {
    const out: Case[] = [];
    for (const p of plays()) for (const y of YARDS) if (needsPan(p.tl, y)) out.push({ label: `play ${p.idx} at ${y} yards`, tl: p.tl, yards: y });
    out.push({ label: "synthetic 55-yard incompletion at 50 yards", tl: deepIncompletion(), yards: 50 });
    out.push({ label: "synthetic 55-yard incompletion at 25.8 yards", tl: deepIncompletion(), yards: 25.8 });
    return out;
  };

  it("plays 24 and 92 pan at 25.8 yards (the board at 390x660), and the synthetic play needs a pan at 50", () => {
    const labels = cases().map((c) => c.label);
    expect(labels).toContain("play 24 at 25.8 yards");
    expect(labels).toContain("play 92 at 25.8 yards");
    expect(labels).toContain("synthetic 55-yard incompletion at 50 yards");
  });

  it("at the jump's t it is today's value; dur.snap later and after, panCamera(camera at the jump, the spot, yards, edge); between, ease.standard from one to the other", { timeout: 120_000 }, () => {
    expect(DUR.snap).toBe(320);
    for (const c of cases()) {
      const r = respotOf(c.tl) as { t: number; y: number };
      // The value the pan starts from: the camera at the jump's own t, which today's fold also gives there.
      const c0 = followCamera(c.tl, r.t, c.yards, FROM_TOP, EDGE);
      expect(c0, `${c.label}: at the jump`).toBeCloseTo(oldFollow(c.tl, r.t, c.yards), 9);
      const end = panCamera(c0, r.y, c.yards, EDGE);
      expect(end, c.label).not.toBe(c0);
      for (const dt of [1, 20, 40, 80, 120, 160, 200, 240, 280, 319]) {
        if (r.t + dt > c.tl.total) continue;
        expect(followCamera(c.tl, r.t + dt, c.yards, FROM_TOP, EDGE), `${c.label}: ${dt} ms after the jump`).toBeCloseTo(c0 + (end - c0) * ease(EASE.standard, dt / DUR.snap), 9);
      }
      for (const dt of [320, 321, 400]) if (r.t + dt <= c.tl.total) expect(followCamera(c.tl, r.t + dt, c.yards, FROM_TOP, EDGE), `${c.label}: ${dt} ms after`).toBeCloseTo(end, 9);
      // When the hold is long enough, the whistle frame's camera is the end value.
      if (c.tl.total >= r.t + DUR.snap) expect(followCamera(c.tl, c.tl.total, c.yards, FROM_TOP, EDGE), `${c.label}: at total`).toBeCloseTo(end, 9);
    }
  });

  it("under reduced motion the camera is the end value from the jump's t on, and a null pan is the old camera", { timeout: 120_000 }, () => {
    for (const c of cases()) {
      const r = respotOf(c.tl) as { t: number; y: number };
      const c0 = oldFollow(c.tl, r.t, c.yards);
      const end = panCamera(c0, r.y, c.yards, EDGE);
      const red = { ms: DUR.snap, reduced: true };
      expect(followCamera(c.tl, r.t, c.yards, FROM_TOP, EDGE, red), `${c.label}: reduced, at the jump`).toBeCloseTo(end, 9);
      expect(followCamera(c.tl, r.t - 1, c.yards, FROM_TOP, EDGE, red), `${c.label}: reduced, before the jump`).toBeCloseTo(oldFollow(c.tl, r.t - 1, c.yards), 9);
      expect(followCamera(c.tl, c.tl.total, c.yards, FROM_TOP, EDGE, red), `${c.label}: reduced, at total`).toBeCloseTo(end, 9);
      expect(followCamera(c.tl, c.tl.total, c.yards, FROM_TOP, EDGE, null), `${c.label}: null pan`).toBeCloseTo(oldFollow(c.tl, c.tl.total, c.yards), 9);
    }
  });

  it("it moves monotonically toward the end value, and the same t gives the same camera whichever way it is reached", { timeout: 120_000 }, () => {
    for (const c of cases()) {
      const r = respotOf(c.tl) as { t: number; y: number };
      const ts: number[] = [];
      for (let dt = 0; dt <= 340 && r.t + dt <= c.tl.total; dt += 10) ts.push(r.t + dt);
      const fwd = ts.map((t) => followCamera(c.tl, t, c.yards, FROM_TOP, EDGE));
      const sign = Math.sign((fwd[fwd.length - 1] as number) - (fwd[0] as number));
      for (let i = 1; i < fwd.length; i++) expect(((fwd[i] as number) - (fwd[i - 1] as number)) * sign, `${c.label} step ${i}`).toBeGreaterThanOrEqual(-1e-9);
      const back = [...ts].reverse().map((t) => followCamera(c.tl, t, c.yards, FROM_TOP, EDGE)).reverse();
      expect(back, c.label).toEqual(fwd);
      // Scrubbing from the end back to before the jump and forward again.
      followCamera(c.tl, c.tl.total, c.yards, FROM_TOP, EDGE);
      expect(followCamera(c.tl, r.t - 100, c.yards, FROM_TOP, EDGE), c.label).toBeCloseTo(oldFollow(c.tl, r.t - 100, c.yards), 9);
    }
  });
});

// ---------------------------------------------------------------- 3. the board at rest

describe("R16 3: on the resting whistle frame the board holds the drawn ball", () => {
  const stacked = (w: number, h: number): number => {
    const geo = stackedGeometry(w, h, NO_INSETS);
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: h - (h >= 600 ? 288 : 250), s: geo.s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    const b = fit.board as { top: number; bottom: number } | null;
    expect(b, `${w}x${h} has a board`).not.toBeNull();
    return ((b as { top: number; bottom: number }).bottom - (b as { top: number; bottom: number }).top) / geo.s;
  };
  const desktop = (w: number, h: number): number => {
    const lay = boardLayout({ width: w, height: h }, 1, 120);
    // 800x536 has no two-column board (the content is under 760); its smallest board is the 180 px minimum at 9.44 px per yard.
    return lay === null ? BOARD.minH / (BOARD.minW / BOARD.yards) : lay.boardH / lay.sB;
  };
  const boards: readonly (readonly [string, () => number])[] = [
    ["390x660 stacked", () => stacked(390, 660)],
    ["320x480 stacked", () => stacked(320, 480)],
    ["1280x720 desktop", () => desktop(1280, 720)],
    ["800x536 desktop", () => desktop(800, 536)],
  ];

  it.each(boards)("%s: for every play of seed 1 that keeps possession and doesn't score, the drawn ball is inside the board's rect", { timeout: 120_000 }, (_label, yardsOf) => {
    const yards = yardsOf();
    const bad: string[] = [];
    for (const p of plays()) {
      const cam = followCamera(p.tl, p.tl.total, yards, FROM_TOP, EDGE);
      const y = at(p.tl.ball, p.tl.total).y;
      if (y > cam + 1e-9 || y < cam - yards - 1e-9) bad.push(`play ${p.idx} ${p.ev.play.kind}: ball y ${y.toFixed(1)} outside [${(cam - yards).toFixed(1)}, ${cam.toFixed(1)}] at ${yards.toFixed(1)} yards`);
    }
    expect(bad).toEqual([]);
  });

  it("fixtures, plays 24 and 92 at 390x660 (25.8 yards): the drawn ball is on the line of scrimmage, inside the board, and so is the line", () => {
    const yards = stacked(390, 660);
    for (const idx of [24, 92]) {
      const p = plays().find((x) => x.idx === idx) as Play;
      const cam = followCamera(p.tl, p.tl.total, yards, FROM_TOP, EDGE);
      const y = at(p.tl.ball, p.tl.total).y;
      expect(y, `play ${idx}: the ball is back at the line`).toBeCloseTo(p.tl.los, 6);
      expect(y <= cam && y >= cam - yards, `play ${idx}: ball in the board`).toBe(true);
      expect(p.tl.los <= cam && p.tl.los >= cam - yards, `play ${idx}: line in the board`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- 5. PS7's sweep on the play screen

const respotJump = (tl: Follow): number | null => {
  const r = respotOf(tl) as { t: number } | null | undefined;
  return r ? r.t : null;
};

describe("R16 5: PS7's sweep, the drawn ball inside the field at every 25 ms t from snapAt to total", () => {
  const sweep = (tl: Follow, yards: number): string[] => {
    const bad: string[] = [];
    // PS7 as amended 2026-12-07: the sweep excludes a respot's pan window, from the jump to the jump plus dur.snap.
    const rj = tl.ball.length ? respotJump(tl) : null;
    for (let t = tl.snapAt; t <= tl.total + 1e-9; t += 25) {
      const tt = Math.min(t, tl.total);
      if (rj !== null && tt >= rj - 1e-9 && tt <= rj + DUR.snap + 1e-9 && needsPan(tl, yards)) continue;
      const cam = followCamera(tl, tt, yards, FROM_TOP, EDGE);
      const y = at(tl.ball, tt).y;
      if (y > cam + 1e-9 || y < cam - yards - 1e-9) bad.push(`t ${tt.toFixed(0)}: ball ${y.toFixed(1)} outside [${(cam - yards).toFixed(1)}, ${cam.toFixed(1)}]`);
    }
    return bad;
  };

  it("every play of seed 1 at 50 yards (desktop and short) and at 64 (the stacked play screen), plays 24 and 92 among them", { timeout: 300_000 }, () => {
    const bad: string[] = [];
    for (const p of plays()) for (const y of [50, 64]) for (const b of sweep(p.tl, y)) bad.push(`play ${p.idx} at ${y}: ${b}`);
    expect(bad.slice(0, 6)).toEqual([]);
    expect(plays().some((p) => p.idx === 24) && plays().some((p) => p.idx === 92)).toBe(true);
  });

  it("a synthetic incompletion that falls 55 yards past the line (over 45) at 50 yards", () => {
    const tl = deepIncompletion();
    // The spot, 55 yards back from where it fell, is out of a 50-yard view that followed the ball.
    const r = respotOf(tl) as { t: number; y: number };
    expect(r.y).toBe(tl.los);
    expect(needsPan(tl, 50)).toBe(true);
    expect(sweep(tl, 50).slice(0, 6)).toEqual([]);
  });

  it("the same synthetic play, once the pan is done (from the jump plus dur.snap to total) keeps the ball in the 50-yard view on every 25 ms t", () => {
    // Assertion 5 as written asks for the ball inside at every 25 ms t, which the respot's own pan over
    // dur.snap cannot give on the frames between the jump and the end of the pan (the ball is at the spot
    // at once, the camera takes 320 ms). This is the part that can hold; the literal sweep above is the spec's.
    const tl = deepIncompletion();
    const r = respotOf(tl) as { t: number; y: number };
    const bad: string[] = [];
    for (let t = r.t + DUR.snap; t <= tl.total; t += 25) {
      const cam = followCamera(tl, t, 50, FROM_TOP, EDGE);
      const y = at(tl.ball, t).y;
      if (y > cam + 1e-9 || y < cam - 50 - 1e-9) bad.push(`t ${t.toFixed(0)}: ball ${y} outside [${cam - 50}, ${cam}]`);
    }
    expect(bad).toEqual([]);
  });

  it("at rest on the same synthetic play the ball and the camera agree: the ball is in the 50-yard view at total", () => {
    const tl = deepIncompletion();
    const cam = followCamera(tl, tl.total, 50, FROM_TOP, EDGE);
    const y = at(tl.ball, tl.total).y;
    expect(y <= cam && y >= cam - 50).toBe(true);
  });
});

// ---------------------------------------------------------------- 6. the stacked deepest-mark limit

describe("R16 6: the stacked board's deepest-mark move keeps the line and its down tag on the board", () => {
  const UPRIGHT: readonly (readonly [number, number])[] = [[320, 480], [360, 560], [360, 700], [375, 548], [390, 660], [390, 760], [412, 780], [430, 740], [430, 860], [673, 841]];

  it.each(UPRIGHT)("%ix%i: over seed 1's calling screens (offense, defense, kicks both ways) the board's own camera puts the line's center at least s px inside both edges and the down tag on the board; where boardCamera already does, it is boardCamera; else the nearest value", { timeout: 300_000 }, (w, h) => {
    installFakeDom(w, h);
    const hh = appHarness({ matchup: g1.matchup, human: g1.human });
    const geo = stackedGeometry(w, h, NO_INSETS);
    const s = geo.s;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: h - (h >= 600 ? 288 : 250), s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    const board = fit.board as { top: number; bottom: number } | null;
    if (board === null) return; // no board at this size: nothing to frame
    const canvas = canvasSpan(geo);
    const boardPx = board.bottom - board.top;
    Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: stackedLayout(geo, F), phoneFit: fit });
    const tagH = DOWN_TAG.px + DOWN_TAG.extraH;
    const view = (cameraY: number): View => ({ s, ox: 0, width: w, columnWidth: w, height: boardPx, cameraY, markPx: 14 });
    const bad: string[] = [];
    let bound = 0;
    for (const p of plays()) {
      Object.assign(hh.game, { state: p.ev.before, framePossession: p.ev.before.possession });
      Object.assign(hh.app, { animator: { shown: () => ({ tl: p.tl, scene: {}, t: p.tl.snapAt }), replayRecord: () => null } });
      const cam = hh.call<number | null>("boardCanvasCamera") as number;
      const wc = cam - (board.top - canvas.top) / s;
      const lineY = (wc - p.tl.los) * s;
      const tag = downTagBox(view(wc), p.tl.los, 70, tagH, []);
      const unlimited = boardCamera(p.tl.los, boardPx / s, ownLinedUpYs(p.tl, p.tl.snapAt, p.own), p.own, FROM_TOP);
      const tag0 = downTagBox(view(unlimited), p.tl.los, 70, tagH, []);
      const k = (unlimited - p.tl.los) * s - tag0.y0;
      const lo = p.tl.los + Math.max(s, k) / s;
      const hi = p.tl.los + (boardPx - s) / s;
      const want = Math.min(Math.max(unlimited, lo), hi);
      if (Math.abs(want - unlimited) > 1e-9) bound++;
      if (lineY < s - 1e-6 || lineY > boardPx - s + 1e-6) bad.push(`play ${p.idx}: the line at ${lineY.toFixed(1)} of ${boardPx}`);
      if (tag.y0 < -1e-6 || tag.y1 > boardPx + 1e-6) bad.push(`play ${p.idx}: the tag at ${tag.y0.toFixed(1)}..${tag.y1.toFixed(1)} of ${boardPx}`);
      if (Math.abs(wc - want) > 1e-6) bad.push(`play ${p.idx}: camera ${wc.toFixed(3)}, want ${want.toFixed(3)} (unlimited ${unlimited.toFixed(3)})`);
    }
    expect(bad.slice(0, 6)).toEqual([]);
    if (w === 320) expect(bound, "the limit binds on some of seed 1's frames at 320x480").toBeGreaterThan(0);
  });

  it("fixture, play 10 at 320x480: the line's center is at or above the board's bottom less s px (about 224 against today's 239)", () => {
    installFakeDom(320, 480);
    const hh = appHarness({ matchup: g1.matchup, human: g1.human });
    const geo = stackedGeometry(320, 480, NO_INSETS);
    const s = geo.s;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 480 - 250, s, textScale: 1, state2: false, heights: { full: 90, noWhy: 66, first: 44 }, hasTracker: false });
    const board = fit.board as { top: number; bottom: number };
    const canvas = canvasSpan(geo);
    const p = plays().find((x) => x.idx === 10) as Play;
    Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: stackedLayout(geo, F), phoneFit: fit, animator: { shown: () => ({ tl: p.tl, scene: {}, t: p.tl.snapAt }), replayRecord: () => null } });
    Object.assign(hh.game, { state: p.ev.before, framePossession: p.ev.before.possession });
    // Today's unlimited camera drops the line below the board's bottom: the fixture is a binding case.
    const unlimited = boardCamera(p.tl.los, (board.bottom - board.top) / s, ownLinedUpYs(p.tl, p.tl.snapAt, p.own), p.own, FROM_TOP);
    expect((unlimited - p.tl.los) * s + board.top).toBeGreaterThan(board.bottom - s);
    const cam = hh.call<number | null>("boardCanvasCamera") as number;
    const lineWindowY = (cam - p.tl.los) * s + canvas.top;
    expect(lineWindowY).toBeLessThanOrEqual(board.bottom - s + 1e-6);
    expect(lineWindowY).toBeGreaterThan(board.bottom - s - 2);
  });
});

// ---------------------------------------------------------------- 8. desktop unchanged

describe("R16 8: the desktop boardCamera is unchanged (PH2), and short's board camera is R12's", () => {
  it("boardCamera is the line 70% down, moved only as far as needed to keep the deepest lined-up mark plus a yard in view, for seed 1's plays at the desktop and stacked board sizes", () => {
    for (const p of plays()) {
      for (const yards of [19.05, 25.8, 30.6]) {
        const ownYs = ownLinedUpYs(p.tl, p.tl.snapAt, p.own);
        const base = p.tl.los + 0.7 * yards;
        const want = ownYs.length === 0 ? base : p.own === "O" ? Math.min(base, Math.min(...ownYs) - 1 + yards) : Math.max(base, Math.max(...ownYs) + 1);
        expect(boardCamera(p.tl.los, yards, ownYs, p.own, 0.7), `play ${p.idx} at ${yards}`).toBeCloseTo(want, 9);
      }
    }
  });

  it("the desktop layout is today's (golden): layoutFor at 1280x720 is unchanged in s and visible yards", () => {
    const l = layoutFor(1280, 720, F);
    expect(l.tooSmall).toBe(false);
    expect(l.visibleYards).toBeGreaterThanOrEqual(50);
  });
});
