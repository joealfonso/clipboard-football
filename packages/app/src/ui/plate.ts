// The standout plate (docs/specs/m2-in-game-fun.md C1, DESIGN.md Moments, moment.standout): its words
// and where it goes. Pure: no canvas, no DOM. The placement search is the result tag's candidate search
// (docs/specs/m2-result-label-and-replay.md, decision 3), written once here so that build can reuse it
// with its own anchor (the ball) and its own keep-clear list.

import type { StandoutWho } from "./moments";

/** A box in canvas px. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Something the placed box keeps clear of, by at least `pad` px. */
export interface KeepClear {
  readonly box: Box;
  readonly pad: number;
}

export interface PlaceInput {
  /** The point the box sits beside (the standout's mark; the ball for the result tag), canvas px. */
  readonly anchor: { readonly x: number; readonly y: number };
  readonly w: number;
  readonly h: number;
  readonly markPx: number;
  /** From the anchor to the box's near edge on the first step, px. Each later step is `markPx` further out. */
  readonly gap: number;
  /** The playing field's sidelines, canvas x. */
  readonly sidelines: { readonly left: number; readonly right: number };
  /** The view's visible rect, canvas px. */
  readonly view: Box;
  /** The ball: the box never touches it, even when nothing else is clear. */
  readonly ball: Box;
  /** Everything else to keep clear of (marks with their rings, labels, the flag square, the chips, the banner). */
  readonly keep: readonly KeepClear[];
}

/**
 * Placement constants (result tag spec, decision 3): 4 sides by 4 steps; valid means 4 px inside the
 * sidelines and the view; the ball's clearance is 2 px.
 */
export const PLACE = { sides: 4, steps: 4, insetPx: 4, ballPadPx: 2 } as const;

/** The candidate sides, in search order. */
export const PLACE_SIDES = ["right", "left", "above", "below"] as const;

const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const grow = (b: Box, p: number): Box => ({ x0: b.x0 - p, y0: b.y0 - p, x1: b.x1 + p, y1: b.y1 + p });
const clamp = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

/**
 * Where a box goes beside its anchor (result tag spec, decision 3, anchored as the caller says):
 * sixteen candidates, right, left, above and below at `gap`, then the same four each `markPx` further
 * out, up to three steps more. An above or below candidate that crosses a sideline (or the view's
 * side) slides sideways to 4 px inside it; a right or left one that crosses the view's top or bottom
 * slides up or down to 4 px inside. A slide keeps its side of the anchor. Valid: wholly inside the
 * sidelines and the view, 4 px in. Clear: at least each keep-clear box's pad from it, and 2 px from
 * the ball. The first valid, clear candidate wins; with none clear, the valid one with the least
 * overlap with the padded keep-clear boxes that doesn't touch the ball (ties to the earlier); with
 * none of those, null (not drawn on that frame). Same input, same output.
 */
export function placePlate(i: PlaceInput): { readonly box: Box; readonly index: number } | null {
  const inset = PLACE.insetPx;
  const left = Math.max(i.sidelines.left, i.view.x0) + inset;
  const right = Math.min(i.sidelines.right, i.view.x1) - inset;
  const top = i.view.y0 + inset;
  const bottom = i.view.y1 - inset;
  const ball = grow(i.ball, PLACE.ballPadPx);
  const keep = i.keep.map((k) => grow(k.box, k.pad));
  let best: { box: Box; index: number; area: number } | null = null;
  for (let index = 0; index < PLACE.sides * PLACE.steps; index++) {
    const side = PLACE_SIDES[index % PLACE.sides];
    const g = i.gap + Math.floor(index / PLACE.sides) * i.markPx;
    let x0: number;
    let y0: number;
    if (side === "right" || side === "left") {
      x0 = side === "right" ? i.anchor.x + g : i.anchor.x - g - i.w;
      y0 = clamp(i.anchor.y - i.h / 2, top, bottom - i.h);
    } else {
      x0 = clamp(i.anchor.x - i.w / 2, left, right - i.w);
      y0 = side === "above" ? i.anchor.y - g - i.h : i.anchor.y + g;
    }
    const box: Box = { x0, y0, x1: x0 + i.w, y1: y0 + i.h };
    if (box.x0 < left - 1e-9 || box.x1 > right + 1e-9 || box.y0 < top - 1e-9 || box.y1 > bottom + 1e-9) continue;
    if (overlap(box, ball) > 0) continue;
    const area = keep.reduce((sum, k) => sum + overlap(box, k), 0);
    if (area === 0) return { box, index };
    if (best === null || area < best.area) best = { box, index, area };
  }
  return best === null ? null : { box: best.box, index: best.index };
}

// ---------------------------------------------------------------- the plate's words and size

/**
 * moment.standout's type and padding at text scale 1 (DESIGN.md Typography and Moments): "STANDOUT" in
 * display 700 22 px caps with 0.02em spacing on a team block padded 6 by 10 px, over the strip in
 * Inter 600 15 px padded 4 by 10 px. Everything times `min(textScale, 1.25)`. The block is one word,
 * so it never wraps (Joseph 2026-12-13).
 */
export const PLATE = { blockPx: 22, blockSpacingEm: 0.02, blockLineHeight: 1.1, stripPx: 15, stripLineHeight: 1.3, blockPadY: 6, stripPadY: 4, padX: 10, scaleCap: 1.25 } as const;

/** What the plate reads of its player. */
export type PlateWho = Pick<StandoutWho, "ratingLabel" | "value" | "called" | "first">;

/** The plate's block word: a moment word, the same every time (C1). */
export const PLATE_WORD = "STANDOUT";

/**
 * The plate's two parts (C1 Words, Joseph 2026-12-13): "STANDOUT" over the rating, sentence case
 * ("Speed 94"). No name and no jersey number, but for the franchise project (docs/specs/m5-your-guy-design.md):
 * his surname takes the block, and his first star play leads the strip. No rating label: the block alone (`strip` null).
 */
export function plateWords(s: PlateWho): { readonly block: string; readonly strip: string | null } {
  const label = s.ratingLabel;
  const first = s.first === true ? "First star play. " : "";
  return { block: s.called?.toUpperCase() ?? PLATE_WORD, strip: label === undefined ? (first === "" ? null : first.trim()) : `${first}${label.charAt(0).toUpperCase()}${label.slice(1)} ${s.value}` };
}

/** The plate's scale at a text size: `min(textScale, 1.25)`, the bug's cap. */
export const plateScale = (textScale: number): number => Math.min(textScale, PLATE.scaleCap);

export interface PlateLayout {
  readonly block: string;
  /** The strip's words, or null: the block alone. */
  readonly strip: string | null;
  readonly blockPx: number;
  readonly stripPx: number;
  readonly w: number;
  readonly blockH: number;
  /** 0 with no strip. */
  readonly stripH: number;
  readonly padX: number;
}

/**
 * The plate's size: both parts as wide as the wider (never cut). `measureBlock` and `measureStrip`
 * give a text's width at `blockPx` and `stripPx` (letter-spacing included).
 */
export function plateLayout(s: PlateWho, textScale: number, measureBlock: (text: string, px: number) => number, measureStrip: (text: string, px: number) => number): PlateLayout {
  const k = plateScale(textScale);
  const words = plateWords(s);
  const blockPx = Math.round(PLATE.blockPx * k);
  const stripPx = Math.round(PLATE.stripPx * k);
  const padX = PLATE.padX * k;
  const inner = Math.max(measureBlock(words.block, blockPx), words.strip === null ? 0 : measureStrip(words.strip, stripPx));
  const blockH = Math.ceil(blockPx * PLATE.blockLineHeight + 2 * PLATE.blockPadY * k);
  const stripH = words.strip === null ? 0 : Math.ceil(stripPx * PLATE.stripLineHeight + 2 * PLATE.stripPadY * k);
  return { block: words.block, strip: words.strip, blockPx, stripPx, w: Math.ceil(inner + 2 * padX), blockH, stripH, padX };
}

/**
 * When the plate's wipe starts, wall ms after the whistle (or the commit), C1 Motion as ruled by
 * art-director 2026-12-13: once everything else the whistle brings has arrived. At once with nothing
 * else; after a chip's pop (dur.base); after a banner's sub strip has landed (subAt plus dur.base).
 */
export function plateStart(m: { readonly banner: unknown; readonly firstDown: boolean; readonly stop: boolean; readonly bigPlay: number | null }, base: number, subAt: number): number {
  if (m.banner !== null) return subAt + base;
  return m.firstDown || m.stop || m.bigPlay !== null ? base : 0;
}
