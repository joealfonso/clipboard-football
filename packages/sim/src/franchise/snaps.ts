// The run and pass snaps of a game and who was on the field for them, read from its events: what
// snap shares, the tired dip and injuries count (M5). Kicks, kneels, spikes, tries and plays a flag
// wiped out before the snap don't.

import type { Position } from "../../../shared/src/engine";
import type { GameEvent } from "../loop/play";

const SNAP_KINDS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);

type SideIds = Readonly<Partial<Record<Position, readonly string[]>>>;

/** Both sides' players on the field, by position; null when the event is no run or pass snap. */
export function snapField(e: GameEvent): { readonly offense: SideIds; readonly defense: SideIds } | null {
  if (e.t !== "play" || !SNAP_KINDS.has(e.play.kind)) return null;
  return (e.play.detail?.["onField"] as { readonly offense: SideIds; readonly defense: SideIds } | undefined) ?? null;
}
