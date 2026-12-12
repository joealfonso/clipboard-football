// Phone layout spec (docs/specs/m2-phone-layout.md), Decision 15: unit checks of the engineer's pure
// pieces (layout.ts fitWindow and forcedFit, viewport.ts tooSmallText, turnWouldPlay, fitScaleParam
// and pageStyle). The acceptance tests (PH35 to PH40) are test-writer's, written from the spec.

import { describe, expect, it } from "vitest";
import { FIT_SCALE_MIN, fitWindow, forcedFit, layoutMode, NO_INSETS, SHORT_FLOOR, STACKED_MIN, type Insets } from "../src/ui/layout";
import { FIT_SCALE_TEST_MIN, fitScaleParam, pageStyle, pageUnscaled, TOO_SMALL_DESKTOP_ONLY, TOO_SMALL_LARGER, TOO_SMALL_TEXT, tooSmallText, turnWouldPlay, type PageFit } from "../src/ui/viewport";

const usable = (w: number, h: number, i: Insets): { w: number; h: number } => ({ w: w - i.left - i.right, h: h - i.top - i.bottom });

describe("fitWindow", () => {
  it("returns the inputs themselves at k 1 wherever layoutMode doesn't say too small", () => {
    const ins: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
    for (const [w, h, i] of [[1280, 720, NO_INSETS], [390, 844, ins], [656, 300, NO_INSETS], [320, 480, NO_INSETS], [800, 536, NO_INSETS]] as const) {
      const f = fitWindow(w, h, i);
      expect(f.k).toBe(1);
      expect(f.width).toBe(w);
      expect(f.height).toBe(h);
      expect(f.insets).toBe(i);
      expect(f.mode).toBe(layoutMode(w, h, i));
    }
  });

  it("returns the inputs at k 1 with mode too small under FIT_SCALE_MIN", () => {
    for (const [w, h] of [[255, 384], [256, 383], [523, 300], [600, 183], [300, 300], [200, 150]] as const) {
      const f = fitWindow(w, h);
      expect(f).toEqual({ mode: "tooSmall", k: 1, width: w, height: h, insets: NO_INSETS });
    }
    expect(FIT_SCALE_MIN).toBe(0.8);
  });

  it("the covered sizes: the layout window is the input over k, one usable side on its floor, the mode from the layout window", () => {
    for (const [w, h, mode, lw, lh] of [
      [280, 653, "stacked", 320, 746.29],
      [320, 460, "stacked", 333.91, 480],
      [288, 560, "stacked", 320, 622.22],
      [640, 290, "short", 654, 296.34],
      [640, 260, "short", 654, 265.69],
      [568, 270, "short", 654, 310.88],
      [653, 240, "short", 654, 240.37],
      [256, 384, "stacked", 320, 480],
      [524, 184, "short", 655, 230],
    ] as const) {
      const f = fitWindow(w, h);
      const floor = h >= w ? STACKED_MIN : SHORT_FLOOR;
      expect(f.mode, `${w}x${h}`).toBe(mode);
      expect(f.k, `${w}x${h}`).toBeCloseTo(Math.min(w / floor.width, h / floor.height), 9);
      expect(f.k).toBeGreaterThanOrEqual(FIT_SCALE_MIN);
      expect(f.k).toBeLessThan(1);
      expect(f.width).toBeCloseTo(w / f.k, 6);
      expect(f.height).toBeCloseTo(h / f.k, 6);
      expect(f.width).toBeCloseTo(lw, 1);
      expect(f.height).toBeCloseTo(lh, 1);
      expect(layoutMode(f.width, f.height, f.insets)).toBe(mode);
    }
  });

  it("insets are divided by k too, and the usable layout side lands on the floor exactly", () => {
    const f = fitWindow(280, 653, { top: 24, right: 0, bottom: 0, left: 0 });
    expect(f.k).toBeCloseTo(0.875, 12);
    expect(f.insets.top).toBeCloseTo(24 / 0.875, 9);
    expect(f.width - f.insets.left - f.insets.right).toBe(320);
    const s = fitWindow(640, 290, { top: 0, right: 30, bottom: 0, left: 30 });
    expect(s.mode).toBe("short");
    expect(s.k).toBeCloseTo(580 / 654, 12);
    expect(s.insets.left).toBeCloseTo(30 / s.k, 9);
    expect(s.width - s.insets.left - s.insets.right).toBeGreaterThanOrEqual(654);
  });

  it("on a grid of windows under the floors: never too small at k >= 0.8 (no float slip under a floor), never desktop, k under 1", () => {
    const insetSets: Insets[] = [NO_INSETS, { top: 24, right: 0, bottom: 20, left: 0 }, { top: 0, right: 30, bottom: 21, left: 30 }, { top: 7.3, right: 1.1, bottom: 13.7, left: 0.9 }];
    let scaled = 0;
    for (const ins of insetSets)
      for (let w = 180; w <= 900; w += 3.7)
        for (let h = 150; h <= 700; h += 4.3) {
          const f = fitWindow(w, h, ins);
          if (layoutMode(w, h, ins) !== "tooSmall") continue;
          const u = usable(w, h, ins);
          const floor = u.h >= u.w ? STACKED_MIN : SHORT_FLOOR;
          const k = Math.min(u.w / floor.width, u.h / floor.height);
          if (k < FIT_SCALE_MIN) {
            expect(f.mode).toBe("tooSmall");
            continue;
          }
          scaled++;
          expect(f.mode, `${w}x${h}`).not.toBe("tooSmall");
          expect(f.mode).not.toBe("desktop");
          expect(f.mode).toBe(u.h >= u.w ? "stacked" : "short");
          expect(f.k).toBeLessThan(1);
          expect(f.k).toBeCloseTo(k, 9);
        }
    expect(scaled).toBeGreaterThan(500);
  });
});

describe("fitWindow on square and near-square windows (code review FLAG 1)", () => {
  // Upright by Decision 1's tie: k = h / 480, and the layout width h / k must never round past the
  // 480 height (it did at 397x397 and 412x412, and the window fell back to too small).
  const squareInsets: Insets[] = [NO_INSETS, { top: 24, right: 0, bottom: 20, left: 0 }, { top: 0, right: 30, bottom: 21, left: 30 }, { top: 7.3, right: 1.1, bottom: 13.7, left: 0.9 }];

  it("an exact square window 384 to 479 plays stacked at k = side / 480", () => {
    for (let n = 384; n <= 479; n++) {
      const f = fitWindow(n, n);
      expect(f.mode, `${n}x${n}`).toBe("stacked");
      expect(f.k).toBeCloseTo(n / 480, 12);
      expect(f.height).toBe(480);
      expect(f.width).toBeLessThanOrEqual(f.height);
      expect(layoutMode(f.width, f.height, f.insets)).toBe("stacked");
    }
  });

  it("a usable square 384 to 479 inside each inset set plays stacked; so does a square window with those insets, by its usable shape", () => {
    for (const ins of squareInsets)
      for (let n = 384; n <= 479; n++) {
        const sq = fitWindow(n + ins.left + ins.right, n + ins.top + ins.bottom, ins);
        expect(sq.mode, `usable ${n}x${n}, ${JSON.stringify(ins)}`).toBe("stacked");
        expect(sq.k).toBeCloseTo(n / 480, 9);
        const win = fitWindow(n, n, ins);
        const u = usable(n, n, ins);
        const floor = u.h >= u.w ? STACKED_MIN : SHORT_FLOOR;
        if (Math.min(u.w / floor.width, u.h / floor.height) < FIT_SCALE_MIN) expect(win.mode).toBe("tooSmall");
        else expect(win.mode, `${n}x${n}, ${JSON.stringify(ins)}`).toBe(u.h >= u.w ? "stacked" : "short");
      }
  });

  it("fractional near-squares, a hair either side of the tie, keep their orientation (sideways ones this narrow are under the short floor's 80%)", () => {
    for (let n = 384; n <= 479; n += 0.37)
      for (const d of [0, 1e-9, 0.01, -1e-9, -0.01]) {
        const f = fitWindow(n, n + d);
        expect(f.mode, `${n}x${n + d}`).toBe(d >= 0 ? "stacked" : "tooSmall");
      }
    for (let n = 524; n <= 700; n += 0.37)
      for (const d of [-1e-9, -0.01]) {
        const f = fitWindow(n, n + d);
        expect(f.mode, `${n}x${n + d}`).toBe("short");
        expect(f.height).toBeLessThan(f.width);
      }
  });
});

describe("forcedFit (PH41's fitScale hook)", () => {
  it("upright: the width lands on the 320 floor, the height fills the window, drawn at k", () => {
    const f = forcedFit(412, 780, NO_INSETS, 0.875);
    expect(f.k).toBe(0.875);
    expect(f.width).toBe(320);
    expect(f.height).toBeCloseTo(780 / 0.875, 9);
    expect(f.mode).toBe("stacked");
  });

  it("sideways: the width lands on the 654 floor", () => {
    const f = forcedFit(915, 330, NO_INSETS, 0.87);
    expect(f.k).toBe(0.87);
    expect(f.width).toBe(654);
    expect(f.height).toBeCloseTo(330 / 0.87, 9);
    expect(f.mode).toBe("short");
  });

  it("a forced k never turns the window: sideways stays short, upright stays stacked (code review N4)", () => {
    const side = forcedFit(1440, 900, NO_INSETS, 0.9);
    expect(side.mode).toBe("short");
    expect(side.width).toBeCloseTo(654, 9);
    expect(side.height).toBeLessThan(side.width);
    const up = forcedFit(800, 900, NO_INSETS, 0.9);
    expect(up.mode).toBe("stacked");
    expect(up.height).toBe(480);
    expect(up.width).toBeLessThanOrEqual(up.height);
    for (const [w, h] of [[1920, 1080], [1024, 768], [915, 330], [768, 1024], [412, 780], [1000, 1000]] as const)
      for (const k of [0.5, 0.75, 0.8, 0.875, 1]) expect(forcedFit(w, h, NO_INSETS, k).mode, `${w}x${h} at ${k}`).toBe(h >= w ? "stacked" : "short");
  });

  it("k is cut to what the window holds; under FIT_SCALE_MIN of its floor the window gets fitWindow's answer", () => {
    expect(forcedFit(280, 653, NO_INSETS, 0.95).k).toBeCloseTo(0.875, 12);
    expect(forcedFit(200, 300, NO_INSETS, 0.9)).toEqual(fitWindow(200, 300));
    expect(forcedFit(412, 780, NO_INSETS, 0)).toEqual(fitWindow(412, 780));
  });
});

describe("the too-small words (Decision 15)", () => {
  it("the turn copy only when the turned window would play; the plain copy otherwise; other modes keep index.html's words", () => {
    expect(TOO_SMALL_LARGER).toBe("This window is too small for the field. Make it larger.");
    expect(tooSmallText("tooSmall")).toBe(TOO_SMALL_TEXT);
    expect(tooSmallText("tooSmall", true)).toBe(TOO_SMALL_TEXT);
    expect(tooSmallText("tooSmall", false)).toBe(TOO_SMALL_LARGER);
    expect(tooSmallText("stacked", false)).toBe(TOO_SMALL_DESKTOP_ONLY);
    expect(turnWouldPlay(240, 560)).toBe(true);
    expect(turnWouldPlay(500, 300)).toBe(true);
    expect(turnWouldPlay(300, 300)).toBe(false);
    expect(turnWouldPlay(200, 150)).toBe(false);
  });
});

describe("fitScaleParam", () => {
  it("reads a number over 0 and at most 1, raised to 0.5 when under it; anything else is null", () => {
    expect(FIT_SCALE_TEST_MIN).toBe(0.5);
    expect(fitScaleParam("?fitScale=0.875")).toBe(0.875);
    expect(fitScaleParam("?fitScale=0.75")).toBe(0.75);
    expect(fitScaleParam("?fitScale=0.3")).toBe(0.5);
    expect(fitScaleParam("?a=1&fitScale=0.8")).toBe(0.8);
    expect(fitScaleParam("?fitScale=1")).toBe(1);
    for (const q of ["", "?fitScale=", "?fitScale=0", "?fitScale=-0.5", "?fitScale=1.2", "?fitScale=abc", "?fitscale=0.8"]) expect(fitScaleParam(q), q).toBeNull();
  });
});

describe("pageStyle", () => {
  const fit = (k: number, at = { x: 0, y: 0 }): PageFit => ({ mode: "stacked", k, width: 320, height: 746.25, insets: NO_INSETS, window: { width: 280, height: 653 }, at });

  it("scale(k) from the top left, the root sized to the layout window, --safe-* as env() over k", () => {
    const s = pageStyle(fit(0.875));
    expect(s["transform"]).toBe("scale(0.875)");
    expect(s["transform-origin"]).toBe("top left");
    expect(s["width"]).toBe("320px");
    expect(s["height"]).toBe("746.25px");
    expect(s["--layout-w"]).toBe("320px");
    expect(s["--layout-h"]).toBe("746.25px");
    for (const side of ["top", "right", "bottom", "left"]) expect(s[`--safe-${side}`]).toBe(`calc(env(safe-area-inset-${side}, 0px) / 0.875)`);
  });

  it("the test hook's centering moves the page before the scale", () => {
    expect(pageStyle(fit(0.8, { x: 50, y: 0 }))["transform"]).toBe("translate(50px, 0px) scale(0.8)");
  });

  it("unscaled means k 1 at the corner", () => {
    expect(pageUnscaled(fit(1))).toBe(true);
    expect(pageUnscaled(fit(0.9))).toBe(false);
    expect(pageUnscaled(fit(1, { x: 4, y: 0 }))).toBe(false);
  });
});
