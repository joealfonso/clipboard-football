// The window as the phone layout spec reads it (docs/specs/m2-phone-layout.md, Decisions 1, 11 and
// 15): the safe-area insets, measured from CSS, the too-small screen's words, and the page root's
// scale under the floors.

import { fitWindow, type FitWindow, type Insets, type LayoutMode } from "./layout";

/**
 * The safe-area insets, CSS px, read from a probe element whose padding is
 * `env(safe-area-inset-*)` (styles.css `.safe-probe`). 0 where the browser has none.
 */
export function readInsets(style: { readonly paddingTop: string; readonly paddingRight: string; readonly paddingBottom: string; readonly paddingLeft: string }): Insets {
  const px = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
}

/** Decision 1: the too-small screen under the phone floors. */
export const TOO_SMALL_TEXT = "This window is too small for the field. Make it larger, or turn your phone.";
/** The words index.html ships, kept while a phone layout (stacked, short) has no screens yet: turning the phone would not help. */
export const TOO_SMALL_DESKTOP_ONLY = "Make the window larger to play.";

/** Decision 15: the too-small screen's words when the window turned wouldn't play either. */
export const TOO_SMALL_LARGER = "This window is too small for the field. Make it larger.";

/**
 * The too-small screen's words for a mode. Stacked and short have their game screens (phone layout
 * spec, chunks 2 and 3), so the App shows the too-small screen only under the floors; the other
 * modes' words are the ones index.html ships for the first paint. Under the floors (Decision 15),
 * the turn copy only when turning the window would help (`turnHelps`, turnWouldPlay).
 */
export function tooSmallText(mode: LayoutMode, turnHelps = true): string {
  if (mode !== "tooSmall") return TOO_SMALL_DESKTOP_ONLY;
  return turnHelps ? TOO_SMALL_TEXT : TOO_SMALL_LARGER;
}

/** Decision 15: the window turned (width and height swapped, insets left out) would play, at a scale or not. */
export function turnWouldPlay(width: number, height: number): boolean {
  return fitWindow(height, width).mode !== "tooSmall";
}

/** The smallest scale the `fitScale` test hook forces: under FIT_SCALE_MIN, so Open question 10's 0.75 can be tried. */
export const FIT_SCALE_TEST_MIN = 0.5;

/**
 * PH41's test hook: the `fitScale` query parameter, read once at load and linked from nothing. A
 * number over 0 and at most 1 forces the page's scale (layout.ts forcedFit), raised to
 * FIT_SCALE_TEST_MIN when it is under it; anything else is null.
 */
export function fitScaleParam(search: string): number | null {
  const raw = new URLSearchParams(search).get("fitScale");
  if (raw === null || raw.trim() === "") return null;
  const k = Number(raw);
  return Number.isFinite(k) && k > 0 && k <= 1 ? Math.max(FIT_SCALE_TEST_MIN, k) : null;
}

/**
 * The page as drawn (Decision 15): the fit, the window it came from (CSS px, insets included), and
 * where the page's top left corner lands in that window (0, 0 but under the test hook, which centers it).
 */
export interface PageFit extends FitWindow {
  readonly window: { readonly width: number; readonly height: number };
  readonly at: { readonly x: number; readonly y: number };
}

/** True when the page is drawn as laid out: k 1 at the window's corner. Every window Decision 1 plays (PH37). */
export function pageUnscaled(fit: PageFit): boolean {
  return fit.k === 1 && fit.at.x === 0 && fit.at.y === 0;
}

const SIDES = ["top", "right", "bottom", "left"] as const;

/**
 * The page root's inline declarations while it is drawn at a scale (Decision 15, "One scale, applied
 * once"): `scale(k)` from the top left (after a move to `at` under the test hook), the root sized to
 * the layout window, every `--safe-*` as `env() / k` so each inset is counted once, and the layout
 * window's size for the `vw` and `vh` sizes in styles.css. Every name, so the App can clear them.
 */
export function pageStyle(fit: PageFit): Readonly<Record<string, string>> {
  const move = fit.at.x === 0 && fit.at.y === 0 ? "" : `translate(${fit.at.x}px, ${fit.at.y}px) `;
  const out: Record<string, string> = {
    transform: `${move}scale(${fit.k})`,
    "transform-origin": "top left",
    width: `${fit.width}px`,
    height: `${fit.height}px`,
    "--layout-w": `${fit.width}px`,
    "--layout-h": `${fit.height}px`,
  };
  for (const s of SIDES) out[`--safe-${s}`] = `calc(env(safe-area-inset-${s}, 0px) / ${fit.k})`;
  return out;
}
