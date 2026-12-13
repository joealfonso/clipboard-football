// The stacked (upright phone) game screens, docs/specs/m2-phone-layout.md, Layout (Stacked), and
// DESIGN.md Layout, Phones. Pure: window size, insets and measured heights in, pixel boxes out.
//
// One field (Decision 2): the calling screen's board and the play screen's field are one canvas at
// one scale, s = (width - side insets) / 55.3, which depends only on the width (Decision 4). What
// changes between the two screens is the field's visible rect: the board between the Last play line
// and the call sheet, or the play column between the "This play" lines and the play bar. The canvas
// covers both rects (their union) and a clip shows the visible one, so the snap and the return move
// the field's edges without ever hiding the canvas or changing its scale.

import { BOARD, CARD_MIN_HEIGHT, COLUMN_YARDS, cameraAt, SHORT_SIDE, shortScale, shortSideWidth, type FieldStyle, type Insets, type Layout } from "./layout";

/** Stacked mode's fixed figures, CSS px (Layout, Stacked; DESIGN.md Layout, Phones). */
export const PHONE = {
  /** The top band: the inset, 8 px, the 48 px bug, 0 px below. */
  bandPad: 8,
  bug: 48,
  /** The bug's left offset: 12 px, 8 px under 360 px wide. */
  bugLeft: 12,
  bugLeftNarrow: 8,
  narrowBelow: 360,
  /** The situation strip, flush under the bug, and its side padding. */
  strip: 44,
  sidePad: 12,
  /** The drive tracker's own line under the strip (only when the board stays 19 yards tall with it). */
  tracker: 28,
  /**
   * The play screen's "This play" lines under the strip: 42 px for two one-line calls. Each call
   * wraps (chunk 2 build rulings, R4), so the block takes its height as measured at the snap.
   */
  thisPlay: 42,
  /** R4: the play screen's field never under 40 yards (PH6); the lines drop from 125% to 100% text first. */
  playMinYards: 40,
  /** The play bar: 8 px, two 48 px buttons, 8 px, then the bottom inset. */
  barPad: 8,
  barButton: 48,
  /** Call tiles: at least 48 px tall, 6 px between lines, 8 px between columns; three from 600 px of sheet. */
  tileMin: 48,
  tileRowGap: 6,
  /** R3: a tile's off reason may take two lines and still share a line. */
  reasonMaxLines: 2,
  /**
   * PH11 as restated (chunk 2 build rulings, R3): a tile's top at least min(0.45 H, H - 363) px below
   * the visible top, the bottom 55% or within 363 px of the bottom, whichever reaches higher. A
   * designed proxy for reach, not a research figure.
   */
  reachShare: 0.45,
  reachPx: 363,
  tileColGap: 8,
  threeColumnsFrom: 600,
  /** The board's floor on a phone, in yards: BOARD.minH (180 px) over the desktop's 9.44 px per yard. */
  boardMinYards: 19,
  /** Text above this scale: no board, one tile per line (the desktop rule, BOARD.maxTextScale). */
  maxBoardText: BOARD.maxTextScale,
  /** Field labels on phones scale with min(text scale, 1.25), the bug's --bar-scale cap (Decision 4). */
  labelTextCap: 1.25,
  /** The return's stagger between the Last play line and the sheet (styles.css --phone-stagger). */
  stagger: 40,
  /** The player card: 16 px from its mark, never under CARD_MIN_HEIGHT (Decision 10). */
  cardGap: 16,
  /** A swipe that starts within 32 px of a screen edge belongs to the system's back gesture. */
  edgeSwipe: 32,
  /** Every tappable thing: at least 44 by 44 CSS px. */
  target: 44,
  /** A tap on a mark: hit circle max(22 px, markPx / 2 + 8 px), the nearer center wins. */
  markHitMin: 22,
  markHitPad: 8,
  /** The coin toss stage: the 50 at 40% from the top of the field area. */
  tossFromTop: 0.4,
  /** Short mode's Last play line: "one or two lines" of text under its label (Layout, Short). */
  shortLastLines: 2,
} as const;

/**
 * The phone bug's own fit steps (Decision 14), after the desktop's nine (ui/topbar.ts), in stacked
 * mode only: 10, the down segment leaves the bug (the strip carries it); 11, the team codes take the
 * nicknames' place (the nickname stays for screen readers); 12, the timeout bars shrink; then (chunk 2
 * build rulings, R1) 13, the period moves under the clock; 14, every cell's side padding 6 px and
 * 8 by 4 px bars. R1's step 15 (the score at display 28) is not built: it conflicts with pinned tests
 * (broadcast-fixes.test.ts, under-the-lights.spec-check.test.ts), and the measured worst case fits
 * by step 14 at 320 px. Score, period, clock and both teams stay. styles.css scopes each to
 * html.layout-stacked.
 */
export const PHONE_BAR_FIT_STEPS = ["fit-10", "fit-11", "fit-12", "fit-13", "fit-14"] as const;

/**
 * The situation strip's fit steps (chunk 2 build rulings, R2), in order, stopping at the first that
 * fits: 1, the side words are visually hidden; 2, the side glyph hides; 3, the down drops from
 * display 28 to 22. The down, the spot, Menu and the Last play button never hide.
 */
export const STRIP_FIT_STEPS = ["strip-fit-1", "strip-fit-2", "strip-fit-3"] as const;

/**
 * The strip's steps after STRIP_FIT_STEPS (Chunk 3 rulings, R8), in order, on every phone strip: 4,
 * the side padding drops from 12 to 8 px plus the insets; 5, everything in the strip drops to 100%
 * text (min(text scale, 1) in place of the 125% cap), the down staying at the spot's 22 px. Menu is
 * never the thing that gives.
 */
export const STRIP_FIT_MORE = ["strip-fit-4", "strip-fit-5"] as const;

/** A vertical stretch of the window, CSS px from the window's top. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

export interface StackedGeometry {
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  /** Pixels per yard: (width - side insets) / 55.3. */
  readonly s: number;
  /** The top band's bottom: inset + 8 + 48. The strip starts here. */
  readonly bandBottom: number;
  readonly stripBottom: number;
  /** The play screen's field: under the "This play" lines, over the play bar. */
  readonly play: Span;
  /** The play bar's top (its height runs to the window's bottom, inset included). */
  readonly barTop: number;
}

/** Decision 4: the stacked scale depends only on the width less the side insets. */
export function stackedScale(width: number, insets: Insets): number {
  return Math.max(0, width - insets.left - insets.right) / COLUMN_YARDS;
}

/** `thisPlay`: the "This play" block's height, as measured at the snap (R4); 42 px until then. */
export function stackedGeometry(width: number, height: number, insets: Insets, thisPlay: number = PHONE.thisPlay): StackedGeometry {
  const bandBottom = insets.top + PHONE.bandPad + PHONE.bug;
  const stripBottom = bandBottom + PHONE.strip;
  const barTop = height - insets.bottom - PHONE.barPad * 2 - PHONE.barButton;
  return { width, height, insets, s: stackedScale(width, insets), bandBottom, stripBottom, play: { top: stripBottom + thisPlay, bottom: barTop }, barTop };
}

/**
 * The canvas, stacked: from the strip's bottom to the play bar's top, full bleed, so it holds both
 * the board's window (calling) and the play's (under the "This play" lines). Its `view` is the play's
 * window, where the play's camera puts the line of scrimmage; a clip shows only the visible window.
 */
export function canvasSpan(geo: StackedGeometry): Span {
  return { top: geo.stripBottom, bottom: geo.play.bottom };
}

export function stackedLayout(geo: StackedGeometry, style: FieldStyle): Layout {
  const c = canvasSpan(geo);
  const h = Math.max(0, c.bottom - c.top);
  const colW = Math.max(0, geo.width - geo.insets.left - geo.insets.right);
  const view = { top: geo.play.top - c.top, height: Math.max(0, geo.play.bottom - geo.play.top) };
  return {
    tooSmall: false,
    field: { left: 0, top: c.top, width: geo.width, height: h },
    column: { left: geo.insets.left, top: 0, width: colW, height: h },
    side: null,
    s: geo.s,
    visibleYards: geo.s > 0 ? view.height / geo.s : 0,
    markPx: Math.max(style.markMinPx, style.markYards * geo.s),
    view,
  };
}

/** Yards of field length a stacked play screen shows (PH6: at least 40 at every phone size). */
export function playYards(geo: StackedGeometry): number {
  return geo.s > 0 ? (geo.play.bottom - geo.play.top) / geo.s : 0;
}

/**
 * R4: the "This play" lines' type at the snap. They take min(textScale, 1.25); if the block measured
 * at that scale would leave the play screen under 40 yards, they drop to 100% first. `height(capped)`
 * measures the block at the capped scale (true) or at 100% (false). A block that still leaves under
 * 40 yards at 100% keeps its lines: words win over yards (PH6 reports it).
 */
export function thisPlayFit(geo: StackedGeometry, textScale: number, height: (capped: boolean) => number): { readonly at100: boolean; readonly height: number } {
  const yardsWith = (h: number): number => (geo.s > 0 ? (geo.play.bottom - (geo.stripBottom + h)) / geo.s : 0);
  const capped = height(true);
  if (Math.min(textScale, PHONE.labelTextCap) <= 1 || yardsWith(capped) >= PHONE.playMinYards) return { at100: false, height: capped };
  return { at100: true, height: height(false) };
}

// ---------------------------------------------------------------- the calling screen's fit steps

/** How the Last play line is drawn: full (result and why), without the why, the first sentence only, or hidden. */
export type LastPlayForm = "full" | "noWhy" | "first" | "hidden";

export interface StackedFit {
  /** The first fit step that leaves the board 19 yards tall (0: none needed; 5: no board). */
  readonly step: 0 | 1 | 2 | 3 | 4 | 5;
  readonly tracker: boolean;
  /** The Last play line's form; the strip's Last play button shows when, and only when, it is "hidden" (R2, R5). */
  readonly lastPlay: LastPlayForm;
  /** The board's rect, or null (step 5, or text over 125%). */
  readonly board: Span | null;
}

/**
 * The stacked calling fit steps (spec, Layout, Stacked), in order, stopping at the first that leaves
 * the board at least 19 yards tall: 1, the drive tracker line hides; 2, the why headline leaves the
 * line; 3, the line shows the result's first sentence only; 4, the line hides (the strip gains a
 * "Last play" button); 5, the board hides. `heights`: the Last play line measured in each form.
 * State 2 (past the first screen of a call) draws the first sentence only, so steps 1 to 3 give the
 * same line there. At step 5 the board's space goes to the Last play line in the largest form that
 * fits between the strip and the sheet (chunk 2 build rulings, R5): state 1 tries the full line, then
 * without the why, then the first sentence; state 2 the first sentence; else it stays hidden. Text
 * over 125%: no board, the line as in state 1 or 2, nothing else hides.
 */
export function stackedFit(o: {
  readonly stripBottom: number;
  readonly sheetTop: number;
  readonly s: number;
  readonly textScale: number;
  readonly state2: boolean;
  readonly heights: { readonly full: number; readonly noWhy: number; readonly first: number };
  /** Whether there is a tracker to show (a drive on the field); false skips step 0's tracker. */
  readonly hasTracker: boolean;
  /** The tracker line's height: 28 px, or the quarter-end line score's, which takes its place (gap ruling 3). */
  readonly trackerHeight?: number;
}): StackedFit {
  const own: LastPlayForm = o.state2 ? "first" : "full";
  const minH = PHONE.boardMinYards * o.s;
  const tall = (form: LastPlayForm): number => (form === "hidden" ? 0 : o.heights[form]);
  if (o.textScale > PHONE.maxBoardText) return { step: 5, tracker: false, lastPlay: own, board: null };
  const tries: readonly { step: StackedFit["step"]; tracker: boolean; lastPlay: LastPlayForm }[] = [
    { step: 0, tracker: o.hasTracker, lastPlay: own },
    { step: 1, tracker: false, lastPlay: own },
    { step: 2, tracker: false, lastPlay: o.state2 ? "first" : "noWhy" },
    { step: 3, tracker: false, lastPlay: "first" },
    { step: 4, tracker: false, lastPlay: "hidden" },
  ];
  for (const t of tries) {
    const top = o.stripBottom + (t.tracker ? (o.trackerHeight ?? PHONE.tracker) : 0) + tall(t.lastPlay);
    if (o.sheetTop - top >= minH) return { ...t, board: { top, bottom: o.sheetTop } };
  }
  const forms: readonly LastPlayForm[] = o.state2 ? ["first"] : ["full", "noWhy", "first"];
  const room = o.sheetTop - o.stripBottom;
  return { step: 5, tracker: false, lastPlay: forms.find((f) => tall(f) <= room) ?? "hidden", board: null };
}

// ---------------------------------------------------------------- short (sideways phone), chunk 3

/**
 * Short mode (spec, Layout, Short; DESIGN.md Layout, Phones, Short). The usable window is the window
 * less every safe-area inset. The field column sits on the left at the usable height, at shortScale's
 * s (the 40-yard raise included); the side column, clamp(320, 42%, 420), sits 16 px to its right; when
 * the field is height-bound the leftover width centers the group. The side column holds the bug's
 * band, the strip, and the call sheet (calling) or "This play" and the play bar (play). The field is
 * the same column on both screens: its rect and s never change at the snap or the return.
 */
export interface ShortGeometry {
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  readonly s: number;
  /** The field column, window px: 55.3 yards at s, whole px. */
  readonly column: { readonly left: number; readonly width: number };
  /** The field's vertical span: inside the top and bottom insets. */
  readonly field: Span;
  /** The side column, window px. */
  readonly side: { readonly left: number; readonly width: number };
  /** The bug's side padding in the side column: 12 px, 8 px under 360 (the stacked band's rule, at the column's width). */
  readonly bugPad: number;
  /** The bug's band (inset, 8 px, the 48 px bug) and the strip under it, as stacked. */
  readonly bandBottom: number;
  readonly stripBottom: number;
}

export function shortGeometry(width: number, height: number, insets: Insets): ShortGeometry {
  const w = Math.max(0, width - insets.left - insets.right);
  const h = Math.max(0, height - insets.top - insets.bottom);
  const side = shortSideWidth(w);
  const s = Math.max(0, shortScale(w, h));
  const colW = Math.floor(COLUMN_YARDS * s);
  const left = insets.left + Math.floor(Math.max(0, w - (colW + SHORT_SIDE.gap + side)) / 2);
  const bandBottom = insets.top + PHONE.bandPad + PHONE.bug;
  return {
    width,
    height,
    insets,
    s,
    column: { left, width: colW },
    field: { top: insets.top, bottom: height - insets.bottom },
    side: { left: left + colW + SHORT_SIDE.gap, width: side },
    bugPad: side < PHONE.narrowBelow ? PHONE.bugLeftNarrow : PHONE.bugLeft,
    bandBottom,
    stripBottom: bandBottom + PHONE.strip,
  };
}

/** The canvas in short mode: the field column at its full height; no view (the whole canvas is the field). */
export function shortLayout(geo: ShortGeometry, style: FieldStyle): Layout {
  const h = Math.max(0, geo.field.bottom - geo.field.top);
  return {
    tooSmall: false,
    field: { left: 0, top: geo.field.top, width: geo.column.left + geo.column.width, height: h },
    column: { left: geo.column.left, top: 0, width: geo.column.width, height: h },
    side: null,
    s: geo.s,
    visibleYards: geo.s > 0 ? h / geo.s : 0,
    markPx: Math.max(style.markMinPx, style.markYards * geo.s),
  };
}

/**
 * The Last play line in the side column, "one or two lines" (Layout, Short): the largest form whose
 * text (result and why, under the label) takes at most two lines; in state 2 the first sentence. When
 * not even the first sentence fits two lines it still shows whole: words are never cut.
 */
export function shortLastForm(lines: { readonly full: number; readonly noWhy: number; readonly first: number }, state2: boolean): LastPlayForm {
  const forms: readonly ("full" | "noWhy" | "first")[] = state2 ? ["first"] : ["full", "noWhy", "first"];
  return forms.find((f) => lines[f] <= PHONE.shortLastLines) ?? "first";
}

export interface ShortFit {
  /** The first step at which the side column fits (0: the Last play line shows, in `lastPlay`; 4: the sheet scrolls). */
  readonly step: 0 | 1 | 2 | 3 | 4;
  /** The Last play line's form: its own, or a smaller one (R10); "hidden" from step 1, when the strip's Last play button shows. */
  readonly lastPlay: LastPlayForm;
  /** The note line shows (else the status takes the breadcrumb's place while it shows). */
  readonly note: boolean;
  /** Tiles 44 px tall with 4 px between lines (the reach step's compaction). */
  readonly compact: boolean;
}

/**
 * The short calling fit steps (Layout, Short; Chunk 3 rulings, R10), in order, stopping at the first
 * at which the side column's content fits its height: the Last play line takes its next smaller form,
 * one at a time, down to the first sentence (step 0 in each); 1, the line becomes the strip's "Last
 * play" button; 2, the note line hides; 3, tiles drop to 44 px with 4 px gaps; 4, the sheet scrolls
 * inside itself. The matchup strip's step comes first once it is built (R6); it is not built, so it
 * takes no space and has no step here. The field never hides. `room`: the side column's height under
 * the strip; `last`: the Last play line's height in `lastPlay`; `smaller`: its smaller forms in order,
 * each with its height (none when `lastPlay` is already the first sentence); `sheet(note, compact)`:
 * the call sheet's own height so.
 */
export function shortFit(o: {
  readonly room: number;
  readonly lastPlay: LastPlayForm;
  readonly last: number;
  readonly smaller?: readonly { readonly form: LastPlayForm; readonly height: number }[];
  readonly sheet: (note: boolean, compact: boolean) => number;
}): ShortFit {
  const lines: readonly { readonly form: LastPlayForm; readonly height: number }[] = [{ form: o.lastPlay, height: o.last }, ...(o.smaller ?? [])];
  const full = o.sheet(true, false);
  for (const l of lines) if ((l.form === "hidden" ? 0 : l.height) + full <= o.room + 0.5) return { step: 0, lastPlay: l.form, note: true, compact: false };
  const tries: readonly ShortFit[] = [
    { step: 1, lastPlay: "hidden", note: true, compact: false },
    { step: 2, lastPlay: "hidden", note: false, compact: false },
    { step: 3, lastPlay: "hidden", note: false, compact: true },
  ];
  for (const t of tries) if (o.sheet(t.note, t.compact) <= o.room + 0.5) return t;
  return { step: 4, lastPlay: "hidden", note: false, compact: true };
}

// ---------------------------------------------------------------- the canvas, its clip and its camera

/** The canvas covers both rects, so the visible one is only ever a clip of it. */
export function union(a: Span, b: Span): Span {
  return { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) };
}

export function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

export function lerpSpan(a: Span, b: Span, f: number): Span {
  return { top: lerp(a.top, b.top, f), bottom: lerp(a.bottom, b.bottom, f) };
}

/**
 * A camera (field y at a rect's top edge) moved to another rect's top on the same canvas: a rect
 * whose top is lower on the window by d px shows the field d / s yards lower at its top.
 */
export function rebaseCamera(camera: number, fromTop: number, toTop: number, s: number): number {
  return s > 0 ? camera - (toTop - fromTop) / s : camera;
}

/**
 * The stacked board's limit on the deepest-mark move ("Chunk 3 rulings" R16; PH7): the board camera
 * (field y at its top edge) nearest `camera` (boardCamera's, unlimited) that keeps the line of
 * scrimmage's center at least 1 yard (`s` px) inside the board's top and bottom edges and the down
 * tag's pill, which reaches `tagReachPx` above the line, wholly on the board. Unchanged when it
 * already does.
 */
export function stackedBoardCamera(camera: number, los: number, yards: number, s: number, tagReachPx: number): number {
  if (s <= 0) return camera;
  const lo = los + Math.max(s, tagReachPx) / s;
  const hi = los + yards - 1;
  // An empty range can't happen on a stacked board: it is at least PHONE.boardMinYards (19) tall, so
  // hi - los is at least 18 yards, and the tag's reach (32.5 px at the 125% label cap) is under 18
  // yards at any s above 1.8 px a yard. Kept as a fallback to the unlimited camera, not an error.
  if (lo > hi) return camera;
  return Math.min(hi, Math.max(lo, camera));
}

/** The coin toss stage's camera for a field `yards` tall: the 50 at 40% from the top. */
export function tossCamera(yards: number): number {
  return cameraAt(50, yards, PHONE.tossFromTop);
}

// ---------------------------------------------------------------- tiles

/** Tiles per line on a sheet this wide (its inner width, inside its insets and padding): two, three from 600 px. */
export function tileColumns(sheetInner: number): number {
  return sheetInner >= PHONE.threeColumnsFrom ? 3 : 2;
}

/**
 * One tile as drawn in a shared cell at the current text scale: its label's one-line width, its
 * personnel line's (formation and package tiles), the lines its off reason takes, and the width the
 * cell gives its text.
 */
export interface TileMeasure {
  readonly label: number;
  readonly personnel?: number;
  readonly reasonLines?: number;
  readonly room: number;
}

/**
 * Which tiles take the whole line (PH10 as amended, chunk 2 build rulings R3): a tile shares a line
 * only when its label fits the cell on one line, its personnel line fits on one line and its off
 * reason in at most two lines. Over 125% text every tile takes the line.
 */
export function tileSpans(tiles: readonly TileMeasure[], textScale: number): boolean[] {
  return tiles.map((t) => textScale > PHONE.maxBoardText || t.label > t.room + 0.5 || (t.personnel ?? 0) > t.room + 0.5 || (t.reasonLines ?? 0) > PHONE.reasonMaxLines);
}

/** PH11 as restated: how far below the visible top a tile's top must be, for a visible height `h`. */
export function reachLine(h: number): number {
  return Math.min(PHONE.reachShare * h, h - PHONE.reachPx);
}

// ---------------------------------------------------------------- the misfire guard

/** The return's rise: after the field shrinks back (with the board), or at once (without it). */
export type CallingRise = "rise-after" | "rise-now";

/**
 * The calling screen's arrival, one answer for both its parts so they never disagree. `rise`: the
 * class the Last play line and the sheet take, on the return from the play screen only and never
 * under reduced motion ("rise-after" with the board, "rise-now" without it). `appearsAt`: when the
 * sheet starts to fade in, for the misfire guard (gap ruling 5): dur.snap plus the 40 ms stagger
 * after the switch on a rise-after; at once on any other arrival. Tile presses are guarded from the
 * switch until `guardMs` after `appearsAt`. `withBoard` comes from the fit made for this arrival.
 */
export function callingReturn(now: number, o: { readonly fromPlay: boolean; readonly still: boolean; readonly withBoard: boolean; readonly snapMs: number }): { readonly appearsAt: number; readonly rise: CallingRise | null } {
  const rise: CallingRise | null = o.fromPlay && !o.still ? (o.withBoard ? "rise-after" : "rise-now") : null;
  return { appearsAt: now + (rise === "rise-after" ? o.snapMs + PHONE.stagger : 0), rise };
}

/** callingReturn's `appearsAt` alone. */
export function callingAppearsAt(now: number, o: { readonly fromPlay: boolean; readonly still: boolean; readonly withBoard: boolean; readonly snapMs: number }): number {
  return callingReturn(now, o).appearsAt;
}

/**
 * Decision 9: in touch mode, a call-sheet row ignores a press that starts within `guardMs` of the
 * calling screen appearing (and any press before it appears). Keys are never guarded.
 */
export function rowGuarded(o: { readonly now: number; readonly appearedAt: number; readonly guardMs: number; readonly touch: boolean }): boolean {
  return o.touch && o.now - o.appearedAt < o.guardMs;
}

// ---------------------------------------------------------------- marks and the player card

/** The mark a tap at (x, y) hits: the nearest center within max(22, markPx / 2 + 8) px, or null. */
export function markAt<T extends { readonly x: number; readonly y: number }>(marks: readonly T[], x: number, y: number, markPx: number): T | null {
  const r = Math.max(PHONE.markHitMin, markPx / 2 + PHONE.markHitPad);
  let best: T | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const m of marks) {
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= r && d < bestD) {
      best = m;
      bestD = d;
    }
  }
  return best;
}

/**
 * Decision 10: the player card opens from the bottom up to 16 px under the tapped mark; if that
 * leaves under 240 px, from under the strip down to 16 px above the mark. It never covers its mark.
 * When neither side has 240 px (a short window, a mark mid-screen), it takes the taller side, the top
 * side then measured from under the bug, as every phone sheet opens (gap ruling 1).
 */
export function phoneCardBox(mark: Span, o: { readonly windowHeight: number; readonly stripBottom: number; readonly bandBottom: number }): Span & { readonly from: "bottom" | "top" } {
  const below = { top: mark.bottom + PHONE.cardGap, bottom: o.windowHeight };
  const hb = below.bottom - below.top;
  if (hb >= CARD_MIN_HEIGHT) return { ...below, from: "bottom" };
  const above = { top: o.stripBottom, bottom: mark.top - PHONE.cardGap };
  if (above.bottom - above.top >= CARD_MIN_HEIGHT) return { ...above, from: "top" };
  const underBug = { top: o.bandBottom, bottom: mark.top - PHONE.cardGap };
  return hb >= underBug.bottom - underBug.top ? { ...below, from: "bottom" } : { ...underBug, from: "top" };
}

/**
 * A sideways swipe on the player card pages it (Decision 10): -1 back, 1 on, 0 none. It must travel
 * at least a target's width (44 px) and more sideways than up or down, and one that starts within
 * 32 px of a screen edge belongs to the system's back gesture. `edge`: that zone in the points' px
 * (under Decision 15's scale the points are layout px and the zone, measured in window px by the
 * system, is PHONE.edgeSwipe / k).
 */
export function swipePage(start: { readonly x: number; readonly y: number }, end: { readonly x: number; readonly y: number }, windowWidth: number, edge: number = PHONE.edgeSwipe): -1 | 0 | 1 {
  if (start.x <= edge || start.x >= windowWidth - edge) return 0;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < PHONE.target || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * One frame of the snap or the return: the visible window and the camera, both on the same curve
 * (`f` already eased), so the line of scrimmage, inside both ends' windows, stays inside every
 * frame's window (PH7). Window px; the camera is the canvas's (field y at the canvas's top).
 */
export function tweenView(from: { readonly win: Span; readonly camera: number }, to: { readonly win: Span; readonly camera: number }, f: number): { readonly win: Span; readonly camera: number } {
  return { win: lerpSpan(from.win, to.win, f), camera: lerp(from.camera, to.camera, f) };
}

/** Where field y `y` is drawn on the window, for a canvas whose top is at `canvasTop`. */
export function windowY(canvasTop: number, camera: number, y: number, s: number): number {
  return canvasTop + (camera - y) * s;
}

/** The board camera for the canvas: the board's own camera (at its window's top) moved to the canvas's top. */
export function canvasCamera(windowCamera: number, windowTop: number, canvasTop: number, s: number): number {
  return rebaseCamera(windowCamera, windowTop, canvasTop, s);
}
