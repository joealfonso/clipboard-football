// Layout math. Pure: window size in, pixel boxes out.
//
// Joseph's amendment (docs/specs/m2-play-calling-and-motion.md, "Amended (Joseph, 2026-11-14):
// full-screen field, menus over it"): the field takes the whole window under the top bar, and the
// menus are overlays over it (ui/overlay.ts places them). The field stays portrait (DESIGN.md
// decision 3). The scale is the largest that still shows the full width (sideline to sideline plus
// a yard of margin each side) and at least VISIBLE_YARDS of field length. With a wide enough margin
// the column sits flush left and overlays go in the margin (SIDE_MARGIN_MIN); otherwise it is centered.

import { at } from "./motion";
import type { Timeline } from "./timeline";
import { DUR, EASE, ease } from "./tokens";

/**
 * The smallest window the field still fits in: at 800x536 the scale is 9.44 px per yard, so marks
 * stay 14 px with a gap on the line (layout.test, art.test), and an overlay still has room.
 * DESIGN.md Prime Time (2026-11-15) raised it from 528 with the 64 px top bar, keeping that scale.
 */
export const MIN_WIDTH = 800;
export const MIN_HEIGHT = 536;
export const TOP_BAR = 64;
export const FIELD_WIDTH_YARDS = 53.3;
export const COLUMN_YARDS = FIELD_WIDTH_YARDS + 2;
/** Field length the canvas always shows, so there is room above or below the line for an overlay. */
export const VISIBLE_YARDS = 50;
/**
 * Spare width beside the field at which overlays go in a side margin and cover nothing: the column
 * moves flush left and the spare width is one margin on the right (field left, menus right, as in
 * the design's decision 5). Narrower than this, the column is centered and overlays sit over it.
 */
export const SIDE_MARGIN_MIN = 300;

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface Layout {
  readonly tooSmall: boolean;
  /** The canvas: the whole window under the top bar, in window px. */
  readonly field: Box;
  /** The field column (sideline to sideline plus a yard each side), in canvas px: flush left with a side margin, else centered. */
  readonly column: Box;
  /** The margin right of the column, in window px, when it is at least SIDE_MARGIN_MIN wide; else null. */
  readonly side: Box | null;
  /** Pixels per yard. */
  readonly s: number;
  /** Yards of field length the canvas shows. */
  readonly visibleYards: number;
  /** Mark diameter in px: 1.4 yards, never under 14 px. */
  readonly markPx: number;
  /**
   * Stacked mode only (phone layout spec, Decision 2): the play screen's part of the canvas, in canvas
   * px from its top. The canvas also covers the calling board's window, and the play's camera puts the
   * line of scrimmage in this part. Absent: the whole canvas (desktop).
   */
  readonly view?: { readonly top: number; readonly height: number };
}

export interface FieldStyle {
  readonly markYards: number;
  readonly markMinPx: number;
}

export function layoutFor(width: number, height: number, style: FieldStyle = { markYards: 1.4, markMinPx: 14 }): Layout {
  const tooSmall = width < MIN_WIDTH || height < MIN_HEIGHT;
  const fieldHeight = Math.max(0, height - TOP_BAR);
  const s = Math.max(0, Math.min(width / COLUMN_YARDS, fieldHeight / VISIBLE_YARDS));
  const columnWidth = Math.floor(COLUMN_YARDS * s);
  const spare = width - columnWidth;
  const sided = spare >= SIDE_MARGIN_MIN;
  return {
    tooSmall,
    field: { left: 0, top: TOP_BAR, width, height: fieldHeight },
    column: { left: sided ? 0 : Math.floor(spare / 2), top: 0, width: columnWidth, height: fieldHeight },
    side: sided ? { left: columnWidth, top: TOP_BAR, width: spare, height: fieldHeight } : null,
    s,
    visibleYards: s > 0 ? fieldHeight / s : 0,
    markPx: Math.max(style.markMinPx, style.markYards * s),
  };
}

// ---------------------------------------------------------------- layout modes (phone layout spec)

/**
 * docs/specs/m2-phone-layout.md, Decision 1: the layout is chosen by window size, never by device.
 * Desktop is today's layout at MIN_WIDTH x MIN_HEIGHT and up, unchanged. Stacked (upright) and short
 * (sideways) are the phone layouts; anything smaller is too small.
 */
export type LayoutMode = "desktop" | "stacked" | "short" | "tooSmall";

/** The safe-area insets (`env(safe-area-inset-*)`), CSS px. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The phone field floor, px per yard (Decision 4, `PHONE_MIN_S`); the desktop floor stays 9.44. */
export const PHONE_MIN_S = 5.75;
/** Stacked mode's floor: at least 320 wide and 480 tall (Decision 1). */
export const STACKED_MIN = { width: 320, height: 480 } as const;
/** The fewest yards of field length a phone field may show (Decision 4, the 40-yard raise). */
export const PHONE_MIN_YARDS = 40;
/** Short mode's side column: clamp(320, 42% of the usable width, 420), 16 px from the field (Layout, Short). */
export const SHORT_SIDE = { min: 320, share: 0.42, max: 420, gap: 16 } as const;

/** Short mode's side column for a usable width (insets already taken off): clamp(320, 42%, 420). */
export function shortSideWidth(width: number): number {
  return Math.min(SHORT_SIDE.max, Math.max(SHORT_SIDE.min, SHORT_SIDE.share * width));
}

/**
 * Short mode's field scale (Decision 4) for a usable window (insets already taken off):
 * min(height / 50, (width - side column - 16) / 55.3). When the height term is under PHONE_MIN_S but
 * the field is at least PHONE_MIN_YARDS at that floor (230 px), the scale is raised to
 * min(PHONE_MIN_S, width term) and the field shows height / s yards, never under 40.
 */
export function shortScale(width: number, height: number): number {
  const side = shortSideWidth(width);
  const widthTerm = (width - side - SHORT_SIDE.gap) / COLUMN_YARDS;
  const s = Math.min(height / VISIBLE_YARDS, widthTerm);
  if (s < PHONE_MIN_S && height >= PHONE_MIN_S * PHONE_MIN_YARDS) return Math.min(PHONE_MIN_S, widthTerm);
  return s;
}

/**
 * The layout mode for a window (CSS px) less its safe-area insets (Decision 1, PH1): desktop iff at
 * least MIN_WIDTH x MIN_HEIGHT; stacked iff not desktop, height at least width, and at least
 * STACKED_MIN; short iff not desktop, height under width, and shortScale at least PHONE_MIN_S;
 * else too small.
 */
export function layoutMode(width: number, height: number, insets: Insets = NO_INSETS): LayoutMode {
  const w = width - insets.left - insets.right;
  const h = height - insets.top - insets.bottom;
  if (w >= MIN_WIDTH && h >= MIN_HEIGHT) return "desktop";
  if (h >= w) return w >= STACKED_MIN.width && h >= STACKED_MIN.height ? "stacked" : "tooSmall";
  return shortScale(w, h) >= PHONE_MIN_S ? "short" : "tooSmall";
}

/**
 * docs/specs/m2-game-day-ui.md, GD1: a desktop window with room for the wide stage (ui/stage.ts):
 * the field flush left, everything else docked to its right. `textScale`: 1 is 100%.
 */
export const WIDE_STAGE = { minW: 1200, minH: 700, maxTextScale: 1.25 } as const;
export function wideStage(width: number, height: number, textScale: number): boolean {
  return width >= WIDE_STAGE.minW && height >= WIDE_STAGE.minH && textScale <= WIDE_STAGE.maxTextScale;
}

// ---------------------------------------------------------------- under the floors (Decision 15)

/**
 * docs/specs/m2-phone-layout.md, Decision 15: the smallest scale a window under a floor is drawn at
 * (`FIT_SCALE_MIN`, designed; P5, Open question 10). Under it the too-small screen stays.
 */
export const FIT_SCALE_MIN = 0.8;
/** Short mode's floor for the fit (Decision 15): Decision 4's 653.98 rounded up to 654, so the width term clears 5.75; 40 yards at 5.75 tall. */
export const SHORT_FLOOR = { width: 654, height: 230 } as const;

/**
 * A window fitted to the layout (Decision 15): its mode, the scale k the page is drawn at, and the
 * layout window and its insets (the window's divided by k). k is exactly 1, and the window and
 * insets are the inputs themselves, wherever Decision 1 already plays or shows the too-small screen.
 */
export interface FitWindow {
  readonly mode: LayoutMode;
  readonly k: number;
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
}

/**
 * The usable window's orientation, decided once (upright: height at least width, a tie included, as
 * Decision 1 has it), its floor (upright: stacked's; sideways: short's) and each side's share of it.
 */
function floorOf(width: number, height: number, insets: Insets): { readonly upright: boolean; readonly floor: { readonly width: number; readonly height: number }; readonly kw: number; readonly kh: number } {
  const w = width - insets.left - insets.right;
  const h = height - insets.top - insets.bottom;
  const upright = h >= w;
  const floor = upright ? STACKED_MIN : SHORT_FLOOR;
  return { upright, floor, kw: w / floor.width, kh: h / floor.height };
}

/** The next float up from a positive side. */
function stepUp(s: number): number {
  return s + Math.max(Math.abs(s) * Number.EPSILON, Number.MIN_VALUE);
}

/**
 * A layout side: `usable` (never under `floor`) plus its two insets, raised by float steps until the
 * usable part as layoutMode takes it (side - a - b) is at least the floor, so rounding never drops a
 * fitted window an ulp under its floor.
 */
function layoutSide(usable: number, floor: number, a: number, b: number): number {
  let s = Math.max(usable, floor) + a + b;
  while (s - a - b < floor) s = stepUp(s);
  return s;
}

/**
 * The window laid out at its floor and drawn at k (k at most the window's own floor scale): the side
 * that binds lands on its floor, the other is its usable length over k, never past the bound side
 * the orientation allows (a forced k can't turn a sideways window upright, or the reverse); insets
 * are over k. The orientation is the usable window's, kept through rounding: a near-square window's
 * sides can come out an ulp the wrong way round, so the side that keeps it grows by float steps
 * (upright: the height; sideways: the width) until layoutMode reads the same orientation. Null if
 * Decision 1 on that layout window still says too small (it can't, by the floors' arithmetic).
 */
function fitAt(width: number, height: number, insets: Insets, k: number): FitWindow | null {
  const { upright, floor, kw, kh } = floorOf(width, height, insets);
  const ins: Insets = { top: insets.top / k, right: insets.right / k, bottom: insets.bottom / k, left: insets.left / k };
  const byWidth = kw <= kh;
  const freeW = (width - insets.left - insets.right) / k;
  const freeH = (height - insets.top - insets.bottom) / k;
  const uw = byWidth ? floor.width : upright ? Math.min(freeW, floor.height) : freeW;
  const uh = byWidth ? (upright ? freeH : Math.min(freeH, floor.width)) : floor.height;
  let w = layoutSide(uw, floor.width, ins.left, ins.right);
  let h = layoutSide(uh, floor.height, ins.top, ins.bottom);
  if (upright) while (h - ins.top - ins.bottom < w - ins.left - ins.right) h = stepUp(h);
  else while (!(h - ins.top - ins.bottom < w - ins.left - ins.right)) w = stepUp(w);
  const mode = layoutMode(w, h, ins);
  return mode === "tooSmall" ? null : { mode, k, width: w, height: h, insets: ins };
}

/**
 * Decision 15 (PH35): where Decision 1 says too small, the usable window takes its orientation's
 * floor (upright 320x480, sideways 654x230), k = min(usable width / floor width, usable height /
 * floor height), and the layout window and insets are the inputs over k, in the mode Decision 1
 * gives that layout window. Under FIT_SCALE_MIN, and wherever Decision 1 doesn't say too small, k is
 * 1 and the window is the input.
 */
export function fitWindow(width: number, height: number, insets: Insets = NO_INSETS): FitWindow {
  const mode = layoutMode(width, height, insets);
  const same: FitWindow = { mode, k: 1, width, height, insets };
  if (mode !== "tooSmall") return same;
  const { kw, kh } = floorOf(width, height, insets);
  const k = Math.min(kw, kh);
  if (!(k >= FIT_SCALE_MIN)) return same;
  return fitAt(width, height, insets, k) ?? same;
}

/**
 * PH41's test hook (the `fitScale` query parameter): the page laid out at the floor and drawn at
 * `k`, whatever the window, so a phone shows the game at the size a smaller one would. The side that
 * binds is on its floor, the other fills the window as far as the window's orientation allows. k is
 * cut to what the window holds; a window under FIT_SCALE_MIN of its floor gets fitWindow's answer.
 */
export function forcedFit(width: number, height: number, insets: Insets, k: number): FitWindow {
  const { kw, kh } = floorOf(width, height, insets);
  if (!(Math.min(kw, kh) >= FIT_SCALE_MIN) || !(k > 0)) return fitWindow(width, height, insets);
  return fitAt(width, height, insets, Math.min(k, kw, kh)) ?? fitWindow(width, height, insets);
}

/** The play rail (DESIGN.md Play screen): width clamp(300, 340 * text scale, 420), gap and stage padding. */
export const RAIL = { min: 300, base: 340, max: 420, gap: 24, pad: 24, inset: 16 } as const;

export interface PlayStage {
  /** The field column, in canvas px (the canvas covers the window under the top bar). */
  readonly column: Box;
  /** The read-only play rail, in window px; null when the column and rail don't fit side by side. */
  readonly rail: Box | null;
}

/**
 * The play screen (DESIGN.md Layout, Play screen): the field column and the rail centered together
 * on the stage when `column + gap + rail` fits inside the window less the stage padding; otherwise
 * the column centered alone and no rail. The rail runs the field's height less 16 px top and bottom.
 */
export function playStage(l: Layout, textScale: number): PlayStage {
  const w = l.field.width;
  const cw = l.column.width;
  const railW = Math.min(RAIL.max, Math.max(RAIL.min, Math.round(RAIL.base * textScale)));
  const group = cw + RAIL.gap + railW;
  if (group <= w - 2 * RAIL.pad) {
    const left = Math.floor((w - group) / 2);
    return {
      column: { ...l.column, left },
      rail: { left: left + cw + RAIL.gap, top: l.field.top + RAIL.inset, width: railW, height: Math.max(0, l.field.height - 2 * RAIL.inset) },
    };
  }
  return { column: { ...l.column, left: Math.floor((w - cw) / 2) }, rail: null };
}

/** Canvas x of a field x (yards from the offense's left sideline). */
export function screenX(l: Layout, x: number): number {
  return l.column.left + (1 + x) * l.s;
}

/** Canvas y of a field y (yards from the offense's goal line; grows up the screen). */
export function screenY(l: Layout, cameraY: number, y: number): number {
  return (cameraY - y) * l.s;
}

/** The camera (field y at the canvas's top edge) that puts the line of scrimmage 70% down. */
export function cameraAt(los: number, visibleYards: number, fromTop = 0.7): number {
  return los + fromTop * visibleYards;
}

/** Pans only when the ball comes within `edge` yards of the top or bottom (design "Camera"). */
export function panCamera(cameraY: number, ballY: number, visibleYards: number, edge = 5): number {
  if (ballY > cameraY - edge) return ballY + edge;
  if (ballY < cameraY - visibleYards + edge) return ballY - edge + visibleYards;
  return cameraY;
}

/** The ball's sample step for the camera fold (the jump to the end's, and the scrub bar's), ms. */
export const FOLLOW_STEP_MS = 50;

/**
 * The camera's pan to a respotted ball (phone layout spec, "Chunk 3 rulings" R16; DESIGN.md Camera):
 * `ms` is dur.snap (tokens DUR.snap), on ease.standard; under reduced motion the camera cuts.
 */
export interface RespotPan {
  readonly ms: number;
  readonly reduced: boolean;
}

/**
 * The ball's respot the live fold never sees: a jump (timeline.ts keeps one as a pair of keys 1
 * microsecond apart) at or after liveEnd, where the ball is drawn on its new spot. Every respot the
 * timeline draws is at the whistle (an incompletion's, a spike's); a jump inside the live span is
 * folded as the ball moving, as before. Null: none.
 */
export function respotOf(tl: Pick<Timeline, "ball" | "liveEnd">): { readonly t: number; readonly y: number } | null {
  const k = tl.ball;
  for (let i = k.length - 1; i > 0; i--) {
    const a = k[i - 1] as (typeof k)[number];
    const b = k[i] as (typeof k)[number];
    if (b.t < tl.liveEnd - 1e-6) return null;
    if (b.t - a.t < 0.01 && Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) return { t: b.t, y: b.y };
  }
  return null;
}

/**
 * The live play's camera as a function of t (docs/specs/m2-play-scrubber.md, decision 4, PS7): at or
 * before the snap the line of scrimmage `losFromTop` down; after it, panCamera folded over the ball
 * at the snap and then every 50 ms up to min(t, liveEnd), then over the ball at t itself while the
 * play is live. From the whistle on it is exactly the fold the jump to the end uses, so it is
 * constant after liveEnd, unless the ball is respotted where it would leave the view ("Chunk 3
 * rulings" R16): then, given `pan`, it pans from its value at the jump to panCamera(that value, the
 * spot) over pan.ms (or to `total`, if the hold is shorter) on ease.standard, in the timeline's t, and
 * stays there; under reduced motion it takes the end value at the jump. `pan` defaults to dur.snap
 * with motion; null gives the camera with no respot pan (the value before R16, for comparison).
 * Pure: the same t always gives the same camera, whichever way you got there.
 */
export function followCamera(tl: Pick<Timeline, "los" | "snapAt" | "liveEnd" | "ball"> & { readonly total?: number }, t: number, visibleYards: number, losFromTop: number, panEdgeYards: number, pan: RespotPan | null = { ms: DUR.snap, reduced: false }): number {
  let cam = cameraAt(tl.los, visibleYards, losFromTop);
  if (t <= tl.snapAt) return cam;
  const end = Math.min(t, tl.liveEnd);
  for (let s = tl.snapAt; s <= end; s += FOLLOW_STEP_MS) cam = panCamera(cam, at(tl.ball, s).y, visibleYards, panEdgeYards);
  if (t < tl.liveEnd) cam = panCamera(cam, at(tl.ball, t).y, visibleYards, panEdgeYards);
  if (pan === null) return cam;
  const r = respotOf(tl);
  if (r === null || t < r.t) return cam;
  return respotCamera(cam, r, t, visibleYards, panEdgeYards, pan, tl.total);
}

/** The camera at t on the respot's pan from `from`, its value at the jump (R16); `from` itself when the spot is in view. */
export function respotCamera(from: number, r: { readonly t: number; readonly y: number }, t: number, visibleYards: number, panEdgeYards: number, pan: RespotPan, total?: number): number {
  const to = panCamera(from, r.y, visibleYards, panEdgeYards);
  if (to === from) return from;
  const span = total === undefined ? pan.ms : Math.min(pan.ms, total - r.t);
  const f = pan.reduced || span <= 0 ? 1 : Math.min(1, Math.max(0, (t - r.t) / span));
  return from + (to - from) * ease(EASE.standard, f);
}

// ---------------------------------------------------------------- the calling screen's board (U1)

/**
 * The calling screen's board (docs/specs/m2-calling-screen-pass.md, U1): 56 yards across (53.3 plus
 * 1.35 yards each side), never under 529 px (9.44 px per yard, the floor the art tests prove).
 */
export const BOARD = { maxW: 560, minW: 529, yards: 56, gap: 24, minCallW: 400, minH: 180, maxTextScale: 1.25, rowGap: 16, twoColumnMin: 760, contentMax: 1160, padX: 24 } as const;

/**
 * Estimates of the calling screen's fixed blocks at 100% text (styles.css: the 24 px panel top
 * padding, the situation line at its 64 px minimum (DESIGN.md Calling screen, hud.situation), and
 * about 73 px of legend: 10 px padding top and bottom, no border, the 24 px key hint line and one
 * type.small line (13 px at 1.3), with 4 px between and around them). The app measures the real
 * ones; these stand in where there is no DOM (tests). Measured figures: docs/PERF.md (taken with
 * the 96 px Prime Time plate and the 74 px Prime Time legend: 12 px text at 1.45 and a 1 px border).
 */
export const CALLING_ESTIMATE = { panelTop: 24, plate: 64, legend: 73 } as const;

/** The calling screen's content width: the window less 24 px each side, at most 1160 px. */
export function callingContent(windowWidth: number): number {
  return Math.min(BOARD.contentMax, windowWidth - 2 * BOARD.padX);
}

export interface CardsRow {
  /** Window y of the cards row's top (16 px under the situation plate). */
  readonly top: number;
  /** Window y of the legend's top; the cards row ends 16 px above it. */
  readonly legendTop: number;
}

/** The cards row from the estimates (no DOM): under the top bar, the panel padding, the plate and a 16 px gap; above the legend. */
export function estimatedCardsRow(windowHeight: number, textScale = 1): CardsRow {
  const top = TOP_BAR + CALLING_ESTIMATE.panelTop + Math.round(CALLING_ESTIMATE.plate * Math.max(1, textScale)) + BOARD.rowGap;
  return { top, legendTop: windowHeight - Math.round(CALLING_ESTIMATE.legend * textScale) };
}

export interface BoardLayout {
  /** Board column width (px), its scale (px per yard) and height (px). */
  readonly boardW: number;
  readonly sB: number;
  readonly boardH: number;
  /** The call column's width: content - 24 - boardW. */
  readonly callW: number;
  readonly content: number;
  /** Window y of the board's top: under the Last play card and a 16 px gap. */
  readonly top: number;
}

/**
 * Where the board goes, or null when it doesn't show (U1 "When it shows"): the two-column layout,
 * text at 125% or less, a call column of at least 400 px and a board at least 180 px tall. The
 * height is what the cards row leaves under the Last play card, so the board never adds height.
 */
export function boardLayout(window: { readonly width: number; readonly height: number }, textScale: number, lastPlayHeight: number, row: CardsRow = estimatedCardsRow(window.height, textScale)): BoardLayout | null {
  const content = callingContent(window.width);
  if (content < BOARD.twoColumnMin || textScale > BOARD.maxTextScale) return null;
  const boardW = Math.max(BOARD.minW, Math.min(BOARD.maxW, Math.floor((content - BOARD.gap) / 2)));
  const callW = content - BOARD.gap - boardW;
  if (callW < BOARD.minCallW) return null;
  const top = row.top + lastPlayHeight + BOARD.rowGap;
  const boardH = Math.floor(row.legendTop - BOARD.rowGap - top);
  if (boardH < BOARD.minH) return null;
  return { boardW, sB: boardW / BOARD.yards, boardH, callW, content, top };
}

/**
 * The board's camera (field y at its top edge): the line of scrimmage 70% of the way down, moved
 * only as far as needed to keep your deepest lined-up mark plus 1 yard in view. `ownYs`: your
 * lined-up marks' field y; `own` says which way your unit is deep: "O" below the line (offense,
 * kicking team), "X" above it (defense, return unit).
 */
export function boardCamera(los: number, visibleYards: number, ownYs: readonly number[], own: "O" | "X", fromTop = 0.7): number {
  const base = cameraAt(los, visibleYards, fromTop);
  if (ownYs.length === 0) return base;
  if (own === "O") return Math.min(base, Math.min(...ownYs) - 1 + visibleYards);
  return Math.max(base, Math.max(...ownYs) + 1);
}

/**
 * Q3: the player card on the calling screen opens over the call column, top aligned with the cards
 * row, min(360, call column) wide, down to the legend's top; it never covers the plate, the Last
 * play card or the board.
 */
export function callingCardBox(callColumn: { readonly left: number; readonly top: number; readonly width: number }, legendTop: number, windowBottom = Number.POSITIVE_INFINITY): { readonly left: number; readonly top: number; readonly width: number; readonly maxHeight: number } {
  // A usable minimum (code review S4): in one column at large text the call card can start near the
  // legend; the card then runs over the legend, never off the window, and scrolls inside its box.
  // When the call card starts below the window (the screen scrolled, code review N1), the card's top
  // comes up so that minimum fits, never above the top bar.
  const room = Math.max(0, windowBottom - TOP_BAR - 16);
  const min = Math.min(CARD_MIN_HEIGHT, room);
  // Pulled up into the window, the card can cover the Last play card or the plate (review N-b): kept
  // on purpose, since a usable card beats one off-screen, and the covered rows are inert while it is open.
  const top = Number.isFinite(windowBottom) ? Math.max(TOP_BAR + 8, Math.min(callColumn.top, windowBottom - 8 - min)) : callColumn.top;
  return { left: callColumn.left, top, width: Math.min(360, callColumn.width), maxHeight: Math.max(min, legendTop - top) };
}

/** The smallest card art the call card shrinks to before it falls back to text rows, px (designed). */
export const CARD_ART_MIN = 56;

/**
 * The call card must end above the legend (calling spec K5: no call screen scrolls). Given how far
 * it runs past (`over`, px), how many rows of cards it has and how tall their art is now, the art
 * height that makes it fit, or "rows" when even CARD_ART_MIN doesn't (the screen then uses the text
 * rows with personnel notes, the existing compact fallback), or null when it already fits.
 */
export function callCardFit(over: number, cardRows: number, artHeight: number): number | "rows" | null {
  if (over <= 0.5) return null;
  if (cardRows <= 0) return "rows";
  const target = Math.floor(artHeight - over / cardRows);
  return target >= CARD_ART_MIN ? target : "rows";
}

/** The calling screen player card's smallest height, px (S4): the header band and a few rating rows. */
export const CARD_MIN_HEIGHT = 240;
