// Pure geometry for drawing marks: paths that stop at a mark's edge, and where each jersey number
// goes (DESIGN.md Shapes and Spacing). No canvas here, so the rules can be tested.

import type { Art } from "./art";
import type { Key as TKey, Timeline } from "./timeline";
import { at as atKeys } from "./motion";

export interface P {
  readonly x: number;
  readonly y: number;
}

const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The polyline cut back by `d` from its end, so a path stops at the edge of the mark it leads to
 * (its arrowhead tip or block tick sits there, not under the mark). Null when the path is shorter than `d`.
 */
export function trimEnd(points: readonly P[], d: number): P[] | null {
  if (points.length < 2) return null;
  let left = d;
  const out = [...points];
  while (out.length >= 2) {
    const b = out[out.length - 1] as P;
    const a = out[out.length - 2] as P;
    const len = dist(a, b);
    if (len > left) {
      const f = (len - left) / len;
      out[out.length - 1] = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      return out;
    }
    left -= len;
    out.pop();
  }
  return null;
}

/** Designed: how far a short block's preview tick shows past the edge of the blocker's mark, yards. */
export const BLOCK_TICK_YARDS = 0.4;

/**
 * A run block's set path can be shorter than the edge-of-mark trim, so it would draw nothing. It
 * gets a minimum tick instead, in the block's direction, so every blocker has a preview path.
 */
export function blockTick(points: readonly P[], edgeYards: number): P[] | null {
  const a = points[0];
  const b = points[points.length - 1];
  if (a === undefined || b === undefined) return null;
  const len = dist(a, b);
  if (len < 1e-9) return null;
  const k = (edgeYards + BLOCK_TICK_YARDS) / len;
  return [a, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }];
}

export type NumberMode = "involved" | "all" | "none";

/**
 * Which marks show their number at time t. Default (DESIGN.md Spacing): every mark at the set,
 * only the players the engine named during the live play, every mark again at the whistle. In the
 * huddle (`lineup`, before the set) the side still in its huddle shows no numbers.
 */
export function numberShown(mode: NumberMode, phase: "lineup" | "set" | "live" | "whistle", named: boolean, inHuddle = false): boolean {
  if (mode === "none") return false;
  if (phase === "lineup" && inHuddle) return false;
  if (mode === "all") return true;
  return phase !== "live" || named;
}

// ---------------------------------------------------------------- paths as drawn

export interface PathPrim {
  readonly side: "O" | "X";
  readonly points: readonly P[];
  readonly end: "arrow" | "block" | "none";
  readonly dashed: boolean;
  /** 1 for a drawn path, the route alpha for the preview art. */
  readonly faint: boolean;
  readonly slot: string;
}

/**
 * Every path the field draws at time t, in field yards: before the snap the preview art of your
 * call (from the calls, never the result: P3); from the snap each mark's path up to its path end
 * (the read for unnamed players, the whistle for named ones: decision 13), cut back to the mark's
 * edge (DESIGN.md Shapes), ending in a block tick for linemen who blocked and an arrowhead for other
 * offense.
 */
export function pathPrimitives(tl: Timeline, t: number, edgeYards: number): PathPrim[] {
  const out: PathPrim[] = [];
  if (t < tl.snapAt) {
    const art: Art | null = tl.preview;
    for (const p of art?.paths ?? []) {
      const pts = trimEnd(p.points, edgeYards) ?? (p.kind === "block" ? blockTick(p.points, edgeYards) : null);
      if (pts !== null) out.push({ side: p.side, points: pts, end: p.end, dashed: p.side === "X" || p.kind === "fake", faint: true, slot: p.slot });
    }
    return out;
  }
  for (const m of tl.marks) {
    const upto = Math.min(t, m.pathEnd);
    if (upto <= tl.snapAt) continue;
    const keys = m.keys.filter((k: TKey) => k.t >= tl.snapAt && k.t < upto);
    const pts: P[] = [atKeys(m.keys, tl.snapAt), ...keys.map((k) => ({ x: k.x, y: k.y })), atKeys(m.keys, upto)];
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1] as P, pts[i] as P);
    if (len < 0.25) continue;
    // Cut back to the edge of the mark only where the mark is (the path's end is the mark now).
    const atMark = upto >= t - 1e-9;
    const drawn = atMark ? trimEnd(pts, edgeYards) : pts;
    if (drawn === null) continue;
    const ended = t >= m.pathEnd;
    out.push({ side: m.side, points: drawn, end: !ended ? "none" : m.pathStyle, dashed: m.side === "X", faint: false, slot: m.slot });
  }
  return out;
}

export interface MarkPx {
  readonly id: string;
  readonly side: "O" | "X";
  /** Center in canvas px. */
  readonly x: number;
  readonly y: number;
  readonly ringed: boolean;
  readonly named: boolean;
  /** The one label: the overall, or the jersey number (the label content setting, U7). */
  readonly number: number;
  readonly show: boolean;
}

export interface NumberBox {
  readonly id: string;
  /** The label as drawn. */
  readonly number: string;
  /** Center of the box, px. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The width a label's tag pill takes at `px`: 0.62 em per character (an upper bound for Inter's
 * digits) plus the pill's 2 px padding each side (DESIGN.md Marks, mark.label).
 */
export function labelWidth(text: string, px: number): number {
  return text.length * px * 0.62 + 4;
}

/** The height of a label's tag pill at `px`: 14 px at the 12 px label (DESIGN.md Marks). */
export function labelHeight(px: number): number {
  return px + 2;
}

/** Ring 6 px outside the mark (DESIGN.md mark.ballCarrier), 2 px stroke. */
export const RING_GAP = 6;

function boxHitsCircle(b: NumberBox, c: P, r: number): boolean {
  const nx = Math.max(b.x - b.w / 2, Math.min(c.x, b.x + b.w / 2));
  const ny = Math.max(b.y - b.h / 2, Math.min(c.y, b.y + b.h / 2));
  return Math.hypot(nx - c.x, ny - c.y) < r;
}

function boxesHit(a: NumberBox, b: NumberBox): boolean {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
}

/**
 * Places every shown label (one per mark): under an O, above an X, 2 px off the mark (outside the
 * ring when ringed); to the right, then the left, when that spot is on another mark. Named players
 * go first; a label that would still collide is hidden, except a named player's, which always
 * draws (DESIGN.md Spacing: "the named player's number is drawn and the other is hidden").
 */
export function placeNumbers(marks: readonly MarkPx[], markPx: number, numberPx: number): NumberBox[] {
  const r = markPx / 2;
  const placed: NumberBox[] = [];
  const order = [...marks.filter((m) => m.show && m.named), ...marks.filter((m) => m.show && !m.named)];
  for (const m of order) {
    const h = labelHeight(numberPx);
    const reach = (m.ringed ? r + RING_GAP + 1 : r) + 2;
    const number = String(m.number);
    const w = labelWidth(number, numberPx);
    const candidates: NumberBox[] = [
      { id: m.id, number, x: m.x, y: m.side === "O" ? m.y + reach + h / 2 : m.y - reach - h / 2, w, h },
      { id: m.id, number, x: m.x + reach + w / 2, y: m.y, w, h },
      { id: m.id, number, x: m.x - reach - w / 2, y: m.y, w, h },
    ];
    const free = (b: NumberBox): boolean => marks.every((o) => o.id === m.id || !boxHitsCircle(b, o, r)) && placed.every((p) => !boxesHit(b, p));
    const pick = candidates.find(free) ?? (m.named ? candidates[0] : undefined);
    if (pick !== undefined) placed.push(pick);
  }
  return placed;
}

/**
 * Where field.huddleLabel goes (usability pass U6), in canvas px: the label's center, or null when
 * no spot is free. It never crosses a line (the line of scrimmage, the line to gain, a goal line:
 * `lineYs`, canvas y) or touches a mark, and stays between the sidelines. First choice is 1 yard
 * right of the horseshoe, centered on it; then the same spot stepped up and down; then the left
 * side; then above and below the horseshoe.
 */
export function placeHuddleLabel(
  huddle: readonly P[],
  marks: readonly P[],
  lineYs: readonly number[],
  o: { readonly w: number; readonly h: number; readonly markPx: number; readonly yardPx: number; readonly left: number; readonly right: number },
): P | null {
  if (huddle.length === 0) return null;
  const r = o.markPx / 2;
  const xs = huddle.map((p) => p.x);
  const ys = huddle.map((p) => p.y);
  const x0 = Math.min(...xs) - r;
  const x1 = Math.max(...xs) + r;
  const y0 = Math.min(...ys) - r;
  const y1 = Math.max(...ys) + r;
  const cy = (y0 + y1) / 2;
  const cx = (x0 + x1) / 2;
  const pad = 2;
  const box = (c: P): NumberBox => ({ id: "", number: "", x: c.x, y: c.y, w: o.w + 2 * pad, h: o.h + 2 * pad });
  const free = (c: P): boolean => {
    const b = box(c);
    if (b.x - b.w / 2 < o.left || b.x + b.w / 2 > o.right) return false;
    if (lineYs.some((ly) => Math.abs(ly - b.y) * 2 < b.h)) return false;
    return marks.every((m) => !boxHitsCircle(b, m, r));
  };
  const steps = [0, -1, 1, -2, 2, -3, 3, -4, 4].map((k) => k * o.h);
  const candidates: P[] = [
    ...steps.map((dy) => ({ x: x1 + o.yardPx + o.w / 2, y: cy + dy })),
    ...steps.map((dy) => ({ x: x0 - o.yardPx - o.w / 2, y: cy + dy })),
    { x: cx, y: y0 - o.yardPx / 2 - o.h / 2 },
    { x: cx, y: y1 + o.yardPx / 2 + o.h / 2 },
  ];
  return candidates.find(free) ?? null;
}

// ---------------------------------------------------------------- field labels

/** A field label's box in canvas px at its own place (slot 0), with when it shows. */
export interface LabelBox {
  /** Center x. */
  readonly x: number;
  /** Slot 0's top edge. */
  readonly top: number;
  readonly w: number;
  readonly h: number;
  readonly t: number;
  /** Shown until this time; absent means it stays. */
  readonly until?: number;
  /** Stacks downward (a label drawn below its point) instead of upward. */
  readonly below: boolean;
}

/** The box of a label in stack slot k (0 is its own place; each slot one label height further from its point). */
export function slotBox(b: LabelBox, k: number): { x0: number; x1: number; y0: number; y1: number } {
  const top = b.below ? b.top + k * b.h : b.top - k * b.h;
  return { x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: top, y1: top + b.h };
}

/**
 * Each label's stack slot (DESIGN.md fx.catch): labels in the order they appear; a label takes the
 * first slot whose box is clear of every label already showing at that moment, and keeps it for as
 * long as it shows, so it never moves while you read it (a "Touchdown" stacked over "Caught" stays
 * put when "Caught" goes). Depends only on the labels, never on the frame time.
 */
export function labelSlots(boxes: readonly LabelBox[]): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => (boxes[a] as LabelBox).t - (boxes[b] as LabelBox).t || a - b);
  const slots: number[] = boxes.map(() => 0);
  const placed: number[] = [];
  const hit = (p: { x0: number; x1: number; y0: number; y1: number }, q: typeof p): boolean => p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0;
  for (const i of order) {
    const b = boxes[i] as LabelBox;
    const showing = placed.filter((j) => (boxes[j] as LabelBox).until === undefined || b.t < ((boxes[j] as LabelBox).until as number));
    let k = 0;
    while (showing.some((j) => hit(slotBox(b, k), slotBox(boxes[j] as LabelBox, slots[j] as number)))) k++;
    slots[i] = k;
    placed.push(i);
  }
  return slots;
}
