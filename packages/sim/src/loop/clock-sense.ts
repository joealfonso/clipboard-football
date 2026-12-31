// AI coach clock sense (docs/specs/m2-ai-coach-clock.md, milestone 1): a designed layer over the
// average coach, or over a team's styled one (coach/play.ts), that replaces a few late-clock
// decisions. The rules' conditions are data (data/game/clock-sense.json); this file holds only what
// each rule does. On for every team in quick play and franchise mode (playCoachFor); off in the
// calibrated baseline, which uses averageCoachFor.
//
// Every decision is first made by the wrapped coach, with its own draws. The layer draws nothing
// unless it changes that decision, so a game with no reported change is byte-identical to the same
// game without the layer. It acts through the team's policies, and the loop never asks a human
// team's coach for a call or a timeout; tempo (a human's Normal) passes through. The app does when he
// hands calls over (coachAnswer in packages/app/src/engine/session.ts), for every rule but R2.

import type { ClockRuleId, ClockSense, ClockState } from "../../../shared/src/franchise";
import type { CoachView, GameData, Situation } from "../../../shared/src/types";
import { offenseShares, type OffenseCall } from "../caller/offense";
import { fieldGoalMakeChance } from "../caller/range";
import type { Rng } from "../rng";
import type { CoachPolicies, OffenseClock } from "./coach";
import { averageCoachFor } from "./league";

export type { ClockRuleId, ClockSense, ClockState };

/** One decision the layer replaced: a call id, or "timeout" and "noTimeout". */
export interface ClockSenseChange {
  readonly rule: ClockRuleId;
  readonly was: string;
  readonly now: string;
  /** What the coach saw when it decided. */
  readonly view: Situation | CoachView;
}

export function inClockState(view: Situation | CoachView, state: ClockState): boolean {
  const fields = view as unknown as Readonly<Record<string, number | boolean | string | undefined>>;
  return Object.entries(state).every(([field, want]) => {
    const v = fields[field];
    if (typeof want === "boolean") {
      if (typeof v !== "boolean") throw new RangeError(`clock sense: the view has no flag ${field}`);
      return v === want;
    }
    if (typeof v !== "number") throw new RangeError(`clock sense: the view has no field ${field}`);
    return (want.min === undefined || v >= want.min) && (want.max === undefined || v <= want.max);
  });
}

/** A coach built on any game data: the average coach, or a team's own (coach/play.ts). */
export type CoachMaker = (data: GameData) => CoachPolicies;

/** `coach` with its own early-kneel mask (step 5c milestone F) covering `quarter` too. */
function withoutKneel(coach: CoachMaker, data: GameData, quarter: number): CoachPolicies {
  const rules = data.config.clockRules;
  const earlyKneel = { quarters: [quarter], halfEndQuarter: quarter, secondsAbove: 0 };
  return coach({ ...data, config: { ...data.config, clockRules: { ...rules, callerMasks: { ...rules?.callerMasks, earlyKneel } } } });
}

/**
 * `base` with clock sense. `coach` is what built `base` from the data: a rule that has the coach
 * choose again asks it for the same coach without the kneel, so a styled coach needs his own here.
 * `report` hears every change as it is made; a paused human session replays its dead ball, so there
 * it can hear the same change more than once.
 */
export function withClockSense(base: CoachPolicies, data: GameData, sense: ClockSense, report?: (change: ClockSenseChange) => void, coach: CoachMaker = averageCoachFor): CoachPolicies {
  const { R1, R2, R3, R4, R5 } = sense.rules;
  const { rules, special, caller } = data.engine;
  const range = { ...special.fieldGoals, endZoneYards: rules.field.endZoneYards };
  const canMake = (view: Situation): boolean => fieldGoalMakeChance(view.yardLine100, range) > 0;

  /**
   * The coach's own choice with the kneel removed: a fresh draw from its shares, each other call
   * keeping its relative weight. On 4th down a cell with nothing else left falls back to a punt the
   * coach never gave a share to; that becomes a field goal where one can be made. (A style never
   * takes a share to or from 0, so the fitted shares answer that for every coach.)
   */
  const chooseAgain = (view: Situation, rng: Rng, clock: OffenseClock | undefined): OffenseCall => {
    const again = withoutKneel(coach, data, view.quarter).offenseCall(view, rng, clock);
    if (again.call !== "punt" || !canMake(view)) return again;
    const own = offenseShares(view, caller).leaves.find((l) => l.call === "punt");
    return own !== undefined && own.p > 0 ? again : { call: "fieldGoal" };
  };

  return {
    ...base,
    offenseCall(view, rng, clock) {
      const called = base.offenseCall(view, rng, clock);
      if (view.phase !== "scrimmage") return called;
      const change = (rule: ClockRuleId, now: OffenseCall): OffenseCall => {
        report?.({ rule, was: called.call, now: now.call, view });
        return now;
      };
      if (called.call !== "fieldGoal" && inClockState(view, R1.state) && canMake(view)) return change("R1", { call: "fieldGoal" });
      if (called.call !== "kneel") return called;
      if (inClockState(view, R4.state)) {
        const kick = inClockState(view, R4.kick) && canMake(view);
        return change("R4", kick ? { call: "fieldGoal" } : chooseAgain(view, rng, clock));
      }
      if (inClockState(view, R5.state)) return change("R5", chooseAgain(view, rng, clock));
      return called;
    },
    timeout(view, side, rng) {
      const wants = base.timeout(view, side, rng);
      if (!wants || side !== "offense" || !inClockState(view, R3.state)) return wants;
      report?.({ rule: "R3", was: "timeout", now: "noTimeout", view });
      return false;
    },
    clockOut(view) {
      if (base.clockOut?.(view) === true) return true;
      if (view.offenseTimeoutsThisDeadBall >= rules.timeouts.perTeamPerDeadBall || !inClockState(view, R2.state)) return false;
      report?.({ rule: "R2", was: "noTimeout", now: "timeout", view });
      return true;
    },
  };
}

/**
 * The coach of a team in quick play and franchise mode, the human's included: `coach` (the average
 * one, or the team's styled one from coach/play.ts) with clock sense. "off" is for tests and scripts
 * that need the games as they were without the layer. It has to be written out: the loaders only
 * ever return the rules, and no default is off.
 */
export function playCoachFor(data: GameData, sense: ClockSense | "off", coach: CoachMaker = averageCoachFor): CoachPolicies {
  const base = coach(data);
  return sense === "off" ? base : withClockSense(base, data, sense, undefined, coach);
}
