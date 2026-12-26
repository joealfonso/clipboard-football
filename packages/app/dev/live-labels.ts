// Live play spike viewer (dev only): which event words are on the field at a moment, and where. The
// timeline keeps every event (each one is a tick on the scrub bar); this only thins what is drawn.
// Display only: no Rng, no outcome logic, and no event is added or reworded.
//
// The rule, fixed for every play:
// 1. A word shows for 0.9 s from its event. One that ends the play stays up.
// 2. Words are placed most important first: endings, then tackle events (big hit, broken tackle,
//    missed tackle), then the runner's own moves and the handoff, then sheds. The earlier event
//    goes first within a group.
// 3. A word sits beside its anchor: above, right, left or below. Of the spots that stay clear of the
//    ball and its carrier, and of every word already placed, for as long as the word shows, it takes
//    the one over the fewest players, in that order on a tie.
// 4. With no clear spot it isn't drawn.

import type { TLLabel, TLMark, Timeline } from "../src/ui/timeline";
import { at } from "../src/ui/timeline";

export const LIVE_LABELS = { showMs: 900, stepMs: 25, gapPx: 4, numberPx: 16 } as const;

const GROUPS: readonly (readonly string[])[] = [
  ["live.tackle", "live.touchdown", "live.safety", "live.outOfBounds", "live.fumble", "live.tickCap", "live.stuffed"],
  ["live.bigHit", "live.brokenTackle", "live.missedTackle"],
  ["live.handoff", "live.holeOpened", "live.cut", "live.bounce"],
  ["live.blockBeaten"],
];
const groupOf = (l: TLLabel): number => {
  const g = GROUPS.findIndex((s) => s.includes(l.source));
  return g < 0 ? GROUPS.length : g;
};

/** How the field draws a word: px per yard, the figure's size, the pill's height and a word's pill width, px. */
export interface LabelPx {
  readonly s: number;
  readonly markPx: number;
  readonly h: number;
  readonly width: (text: string) => number;
}

export interface PlacedLabel {
  /** The label with the spot the field's own code draws it from. */
  readonly label: TLLabel;
  readonly from: number;
  readonly to: number;
  /** The word's box, px from the field's left sideline and the offense's goal line (y down). */
  readonly box: Box;
}
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const boxesMeet = (a: Box, b: Box): boolean => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

/** The ball and the figure of the man carrying it. */
export function ballBox(tl: Timeline, t: number, px: LabelPx): Box {
  const b = at(tl.ball, t);
  return { x: b.x * px.s, y: -b.y * px.s, w: px.markPx + 4, h: px.markPx + 4 };
}

/** A player's figure and his number (under an offensive player, above a defender). */
function playerBox(m: TLMark, t: number, px: LabelPx): Box {
  const p = at(m.keys, t);
  const n = LIVE_LABELS.numberPx;
  return { x: p.x * px.s, y: -p.y * px.s + (m.side === "O" ? n / 2 : -n / 2), w: px.markPx, h: px.markPx + n };
}

/** Every word the play draws, in the order placed. */
export function placeLabels(tl: Timeline, px: LabelPx): PlacedLabel[] {
  const { showMs, stepMs, gapPx, numberPx } = LIVE_LABELS;
  const out: PlacedLabel[] = [];
  const r = px.markPx / 2;
  // The field's own spot for a word: this far above its point, kept inside the sidelines (field.ts eventLabels).
  const lift = r + 10 + px.h / 2;
  const order = [...tl.labels].sort((a, b) => groupOf(a) - groupOf(b) || a.t - b.t);
  for (const l of order) {
    const from = l.t;
    const to = groupOf(l) === 0 ? tl.total : Math.min(tl.total, from + showMs);
    const w = px.width(l.text);
    const near = r + gapPx;
    const x0 = l.at.x * px.s;
    const y0 = -l.at.y * px.s;
    const left = -px.s + w / 2 + 4;
    const right = 54.3 * px.s - w / 2 - 4;
    const up = near + numberPx + px.h / 2;
    const spots = [[0, -up], [near + w / 2, 0], [-near - w / 2, 0], [0, up]] as const;
    const players = tl.marks.map((m) => playerBox(m, from, px));
    let best: { box: Box; over: number } | null = null;
    for (const [dx, dy] of spots) {
      const box: Box = { x: Math.min(Math.max(x0 + dx, left), right), y: y0 + dy, w, h: px.h };
      if (out.some((p) => p.from < to && from < p.to && boxesMeet(p.box, box))) continue;
      let clear = true;
      for (let t = from; clear && t <= to; t += stepMs) clear = !boxesMeet(ballBox(tl, t, px), box);
      if (!clear) continue;
      const over = players.filter((p) => boxesMeet(p, box)).length;
      if (best === null || over < best.over) best = { box, over };
    }
    if (best === null) continue;
    out.push({ label: { ...l, at: { x: best.box.x / px.s, y: -(best.box.y + lift) / px.s } }, from, to, box: best.box });
  }
  return out;
}

/** The words up at t. */
export function labelsAt(placed: readonly PlacedLabel[], t: number): PlacedLabel[] {
  return placed.filter((p) => t >= p.from && (t < p.to || groupOf(p.label) === 0));
}
