// The bridge from a live run to the step 3 machine (spec, Inputs and output; milestone 3 criterion
// 3.6): a LiveRun becomes the ScrimmagePlay that `applyPlay` takes. The spike never calls it from
// the game; it exists so a later bridge is possible and so the run's results are checked against
// the rules machine. Frame: the play's spots are yards from the offense's own goal line (0) to the
// opponent's (100); the line of scrimmage is 100 - yardLine100.

import type { ScrimmagePlay } from "../../../shared/src/play";
import type { LiveData, LiveInput, LiveRun } from "./types";

/** A spot in the offense's end zone (a safety, or a fumble the defense recovers there). */
const IN_OWN_END_ZONE = -1;
/** A spot in the opponent's end zone (a touchdown). */
const IN_OPP_END_ZONE = 101;

/**
 * The step 3 play for a live run and the input it ran from. Game seconds are the
 * play's own time from the snap to the whistle, in whole seconds (halves up). A lost fumble is a
 * turnover at the spot of forward progress, or a defensive touchdown when that spot is in the
 * offense's end zone; a retained fumble is a run that ends where he was down.
 */
export function liveRunToPlayResult(run: LiveRun, input: Pick<LiveInput, "yardLine100">, data: LiveData): ScrimmagePlay {
  const los = 100 - input.yardLine100;
  const seconds = Math.floor((run.ticks * data.insideRun.clock.tickMs) / 1000 + 0.5);
  const detail = { why: run.why, seed: run.seed, live: { endState: run.endState, tickCapped: run.tickCapped } };
  switch (run.endState) {
    case "touchdown":
      return { kind: "run", seconds, end: { spot: IN_OPP_END_ZONE, possession: "offense" }, touchdown: true, detail };
    case "safety":
      return { kind: "run", seconds, end: { spot: IN_OWN_END_ZONE, possession: "offense" }, detail };
    case "fumbleLost":
      // The ball is placed where he was down (no loose-ball motion): behind his own goal line, the defense recovers in the end zone.
      if (los + run.progress < 0) return { kind: "run", seconds, end: { spot: IN_OWN_END_ZONE, possession: "defense" }, turnover: "fumble", touchdown: true, detail };
      return { kind: "run", seconds, end: { spot: endSpot(los + run.yards), possession: "defense" }, turnover: "fumble", detail };
    case "outOfBounds":
      return { kind: "run", seconds, end: { spot: endSpot(los + run.yards), possession: "offense" }, outOfBounds: true, detail };
    default:
      // tackled, fumbleRetained, whistled: the ball is dead at forward progress, in the field.
      return { kind: "run", seconds, end: { spot: endSpot(los + run.yards), possession: "offense" }, detail };
  }
}

/**
 * A dead-ball spot for a play the sim did not end in an end zone, in whole yards inside the field:
 * forward progress within half a yard of a goal line, short of it, rounds onto the line, and the
 * ball is spotted a yard out (not a safety or touchdown: the sim said the ball never crossed).
 */
function endSpot(spot: number): number {
  return Math.max(1, Math.min(99, spot));
}
