// PF-C11 (docs/specs/m2-motion-playtest-fixes.md, F6; ruling 2 in docs/DECISIONS.md "Motion playtest
// fixes (2026-12-11)"): the one window in which contract 3's ring may give way. Shared by the amended
// ring checks so each allows the same thing and nothing else.

import type { PlayEvent } from "../src/engine/types";
import { RUN_LEAVES } from "../src/ui/art";
import type { Motion } from "../src/ui/templates";
import type { Timeline } from "../src/ui/timeline";

/**
 * The ring an unnamed defender must keep at t, given the ring R that applies there without F6. On a
 * non-OOB completion (no miss, no pick; a two-point pass counts) the catch is the end of the first ball
 * path, and for natural.catchGive.ms after it (catch excluded, catch + ms excluded) the ring may give way by
 * natural.catchGive.insideYards. Everywhere else, R.
 */
export function ringWithGive(ev: PlayEvent, tl: Timeline, motion: Motion): (t: number, R: number) => number {
  const p = ev.play as { kind: string; incomplete?: boolean; turnover?: string; outOfBounds?: boolean };
  const pass = p.kind === "pass" || (p.kind === "twoPoint" && !RUN_LEAVES.has(ev.offense.call === "goForTwo" ? (ev.offense.twoPointPlay ?? "") : ev.offense.call));
  const completed = pass && p.incomplete !== true && p.turnover !== "interception" && p.outOfBounds !== true;
  const from = completed ? tl.paths.find((f) => f.kind === "ball")?.end : undefined;
  const { ms, insideYards } = motion.natural.catchGive;
  if (from === undefined || ms <= 0) return (_t, R) => R;
  return (t, R) => (t > from + 1e-9 && t < from + ms - 1e-9 ? R - insideYards : R);
}
