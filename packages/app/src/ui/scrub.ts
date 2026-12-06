// The calling screen's scrub bar (docs/specs/m2-play-scrubber.md): the pure part. The track's
// markers from a timeline, the map between track x and t, and the step and jump math. No DOM.
// It reads only facts the timeline already carries (decision 5) and decides nothing.

import type { Timeline } from "./timeline";

/** Sizes and steps (DESIGN.md Layout, the scrub bar; PS11, PS12). */
export const SCRUB = {
  /** Gap above the row (under the board) and the row's height, px: the board gives up both. */
  gap: 8,
  rowH: 32,
  /** The board keeps at least this much height with the bar (U1's floor). */
  minBoardH: 180,
  /** `,` `.` and the focused arrows; PageUp and PageDown. Timeline ms. */
  stepMs: 100,
  pageMs: 1000,
} as const;

/** Every name the readout can show besides a label's own text (PS14). */
export const SCRUB_NAMES = { before: "Before the snap", snap: "Snap", whistle: "Whistle", flag: "Flag", away: "Last play" } as const;

export type ScrubMarkerKind = "label" | "flag" | "snap" | "whistle";

export interface ScrubMarker {
  readonly t: number;
  readonly name: string;
  /** What names it: a flag tick draws in color.signal, every other tick in chalk. */
  readonly kind: ScrubMarkerKind;
}

/** Which name wins when marks share a time (decision 5): a label's text, then Flag, then Snap or Whistle. */
const RANK: Readonly<Record<ScrubMarkerKind, number>> = { label: 0, flag: 1, snap: 2, whistle: 3 };

/**
 * The track's markers, one per distinct time in [setAt, total], sorted by t: the snap, each
 * `tl.labels` entry but Standout (it is about a player, not a moment), each `tl.flags` time as
 * "Flag", and the whistle. Nothing else: no read, no miss.
 */
export function scrubMarkers(tl: Pick<Timeline, "setAt" | "snapAt" | "liveEnd" | "total" | "labels" | "flags">): ScrubMarker[] {
  const all: ScrubMarker[] = [
    { t: tl.snapAt, name: SCRUB_NAMES.snap, kind: "snap" },
    ...tl.labels.filter((l) => l.source !== "standout").map((l): ScrubMarker => ({ t: l.t, name: l.text, kind: "label" })),
    ...tl.flags.map((f): ScrubMarker => ({ t: f.t, name: SCRUB_NAMES.flag, kind: "flag" })),
    { t: tl.liveEnd, name: SCRUB_NAMES.whistle, kind: "whistle" },
  ];
  const byT = new Map<number, ScrubMarker>();
  for (const m of all) {
    if (!(m.t >= tl.setAt && m.t <= tl.total)) continue;
    const had = byT.get(m.t);
    // Stable: the first of a kind at a time keeps its place (the first label in tl.labels order).
    if (had === undefined || RANK[m.kind] < RANK[had.kind]) byT.set(m.t, m);
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

/** The readout: the name of the last marker at or before t, or "Before the snap" before the first. */
export function readoutAt(markers: readonly ScrubMarker[], t: number): string {
  let name: string = SCRUB_NAMES.before;
  for (const m of markers) if (m.t <= t) name = m.name;
  return name;
}

/** Every name this play's readout can show, for its width (measured once per play): the widest sets it. */
export function readoutNames(markers: readonly ScrubMarker[]): string[] {
  return [...new Set([SCRUB_NAMES.before, SCRUB_NAMES.away, ...markers.map((m) => m.name)])];
}

/** t clamped to the track, [setAt, total]. */
export function clampT(tl: Pick<Timeline, "setAt" | "total">, t: number): number {
  return Math.max(tl.setAt, Math.min(tl.total, t));
}

/** The track's share (0..1) at t: linear in [setAt, total], clamped (PS4). */
export function trackShare(tl: Pick<Timeline, "setAt" | "total">, t: number): number {
  const span = tl.total - tl.setAt;
  return span <= 0 ? 1 : (clampT(tl, t) - tl.setAt) / span;
}

/** The t at track x (px from the track's left edge) on a track `width` px long, clamped at both ends (PS4). */
export function tAtTrackX(tl: Pick<Timeline, "setAt" | "total">, x: number, width: number): number {
  const f = width <= 0 ? 1 : Math.max(0, Math.min(1, x / width));
  return tl.setAt + f * (tl.total - tl.setAt);
}

/** t moved by `ms` timeline ms, clamped. */
export function stepT(tl: Pick<Timeline, "setAt" | "total">, t: number, ms: number): number {
  return clampT(tl, t + ms);
}

/**
 * The next (`dir` 1) or previous (-1) stop strictly past t: the markers and the track's two ends.
 * At an end with nothing past it, t stays.
 */
export function jumpT(tl: Pick<Timeline, "setAt" | "total">, markers: readonly ScrubMarker[], t: number, dir: 1 | -1): number {
  const stops = [...new Set([tl.setAt, ...markers.map((m) => m.t), tl.total])].sort((a, b) => a - b);
  const eps = 1e-6;
  if (dir > 0) return stops.find((s) => s > t + eps) ?? clampT(tl, t);
  return [...stops].reverse().find((s) => s < t - eps) ?? clampT(tl, t);
}

/** Where a replay starts (PS13): the playhead, or the set when the playhead is at the end. */
export function replayFrom(tl: Pick<Timeline, "setAt" | "total">, t: number): number {
  return t >= tl.total ? tl.setAt : clampT(tl, t);
}

/** Replay's speed (decision 9): the speed setting, and Skip replays at 1x. */
export function replaySpeed(speed: "1x" | "2x" | "skip"): number {
  return speed === "2x" ? 2 : 1;
}

/** The slider's text (PS12): "{readout}, {n}% through the play". */
export function scrubValueText(tl: Pick<Timeline, "setAt" | "total">, markers: readonly ScrubMarker[], t: number): string {
  return `${readoutAt(markers, t)}, ${Math.round(trackShare(tl, t) * 100)}% through the play`;
}
