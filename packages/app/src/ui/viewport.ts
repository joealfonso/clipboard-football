// The window as the phone layout spec reads it (docs/specs/m2-phone-layout.md, Decisions 1 and 11):
// the safe-area insets, measured from CSS, and the too-small screen's words.

import type { Insets, LayoutMode } from "./layout";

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

/**
 * The too-small screen's words for a mode. Stacked and short have their game screens (phone layout
 * spec, chunks 2 and 3), so the App shows the too-small screen only under the floors; the other
 * modes' words are the ones index.html ships for the first paint.
 */
export function tooSmallText(mode: LayoutMode): string {
  return mode === "tooSmall" ? TOO_SMALL_TEXT : TOO_SMALL_DESKTOP_ONLY;
}
