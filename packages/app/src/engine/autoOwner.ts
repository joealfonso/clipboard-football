// Defense on Auto (docs/specs/m2-auto-defense.md, What Auto answers): which requests are Auto's. Pure
// and free of the sim, because the UI thread (when to ask) and the worker (what it may answer) share it.

import type { DecisionRequest } from "./types";

/** Their scrimmage snaps and tries. Everything else, the kickoffs and tosses included, is the player's. */
export function autoOwns(req: DecisionRequest): boolean {
  const s = req.state;
  return s !== null && s.possession !== req.team && (s.phase === "scrimmage" || s.phase === "try");
}
