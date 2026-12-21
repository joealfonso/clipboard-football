// A LiveRun as a step 3 PlayResult (spec, Inputs and output; milestone 3 criterion 3.6), so a later
// bridge to the game is possible. The game never calls it: nothing outside this folder imports the
// live sim. The result is a run whose dead-ball spot is the line of scrimmage plus the whole-yard
// forward progress, in the offense's frame (0 its own goal line, 100 the other).

import type { ScrimmagePlay } from "../../../shared/src/play";
import type { LiveData, LiveInput, LiveRun } from "./types";

/** Dead-ball spots inside an end zone, as the engine writes them (resolve.ts IN_OWN_END_ZONE, IN_OPP_END_ZONE). */
const IN_OWN_END_ZONE = -1;
const IN_OPP_END_ZONE = 101;

/**
 * The PlayResult for a live run from `input`. A spot that rounds onto a goal line without the ball
 * crossing it stays in the field (the 1 or the 99). Seconds are the play's ticks in whole seconds,
 * halves up. A fumble the defense recovers in the offense's own end zone is a defensive touchdown;
 * one the offense keeps there ended the play as a safety already.
 */
export function liveRunToPlayResult(run: LiveRun, input: Pick<LiveInput, "yardLine100">, data: LiveData): ScrimmagePlay {
  const los = 100 - input.yardLine100;
  const seconds = Math.floor((run.ticks * data.insideRun.clock.tickMs) / 1000 + 0.5);
  const inField = Math.max(1, Math.min(99, los + run.yards));
  const tackle = run.events.find((e) => e.type === "tackle");
  const fumble = run.events.find((e) => e.type === "fumble");
  const carrier = run.events[run.events.length - 1]?.carrier;
  const participants = {
    ...(carrier === undefined ? {} : { ballCarrier: carrier }),
    ...(tackle?.other ? { tackler: tackle.other } : {}),
    ...(fumble?.other ? { fumbleForcer: fumble.other } : {}),
  };
  const detail = { why: run.why, live: true, seed: run.seed, participants };
  switch (run.endState) {
    case "touchdown":
      return { kind: "run", seconds, end: { spot: IN_OPP_END_ZONE, possession: "offense" }, touchdown: true, detail };
    case "safety":
      return { kind: "run", seconds, end: { spot: IN_OWN_END_ZONE, possession: "offense" }, detail };
    case "fumbleLost":
      if (run.progress < input.yardLine100 - 100) return { kind: "run", seconds, end: { spot: IN_OWN_END_ZONE, possession: "defense" }, turnover: "fumble", touchdown: true, detail };
      return { kind: "run", seconds, end: { spot: inField, possession: "defense" }, turnover: "fumble", detail };
    case "outOfBounds":
      return { kind: "run", seconds, end: { spot: inField, possession: "offense" }, outOfBounds: true, detail };
    case "tackled":
    case "fumbleRetained":
    case "whistled":
      return { kind: "run", seconds, end: { spot: inField, possession: "offense" }, detail };
  }
}
