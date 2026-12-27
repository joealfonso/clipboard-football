// The play a decision request shows before it asks (after the snap, before the play event), and
// the key that says the play event that follows is that same play, so it isn't animated twice.

import type { OffenseCallChoice, PlayResult } from "@clipboard-football/shared";
import type { DecisionRequest, GameEvent, PlayEvent } from "../engine/types";

export interface PendingPlay {
  readonly play: PlayResult;
  readonly offenseCall: OffenseCallChoice;
  readonly defenseCall: string | null;
}

/**
 * The play as the human saw it: a close call's verdict is stripped, because the requests show the
 * ruling without it while the committed play event (a ruling that stood) carries it (code review).
 */
export function pendingKey(play: PlayResult): string {
  return JSON.stringify(unruledPlay(play));
}

/** The play as a request showed it before the ruling: a close call without its verdict (else the play itself). */
export function unruledPlay(play: PlayResult): PlayResult {
  const detail = play.detail as Readonly<Record<string, unknown>> | undefined;
  const cc = detail?.["closeCall"];
  if (detail === undefined || cc === null || typeof cc !== "object" || !("verdict" in cc)) return play;
  const { verdict: _v, ...shown } = cc as Readonly<Record<string, unknown>>;
  void _v;
  return { ...play, detail: { ...detail, closeCall: shown } } as PlayResult;
}

/**
 * Whether a play event is a request's showing (app.ts `pendingEvent`): the play as run or ruled on
 * the field, with nothing enforced yet, so its `after` is its `before` itself and its score hasn't
 * moved. The sim's play events always take two snapshots (packages/sim loop/play.ts), so a committed
 * play is never read as pending.
 */
export function isPendingShowing(ev: PlayEvent): boolean {
  return ev.after === ev.before;
}

/**
 * The ruled play a request shows first: a penalty choice, a ten-second run-off, a challenge, or a
 * review starting (the booth's or the other coach's, which the human did not get to see first).
 */
export function pendingPlay(req: DecisionRequest | null): PendingPlay | null {
  if (req === null) return null;
  if (req.kind === "penalty" || req.kind === "runoff" || req.kind === "challenge") return { play: req.play, offenseCall: req.offenseCall, defenseCall: req.defenseCall };
  if (req.kind === "continue" && req.about.what === "underReview") return { play: req.about.play, offenseCall: req.about.offenseCall, defenseCall: req.about.defenseCall };
  return null;
}

/**
 * Whether a resumed game is still at the half: the last thing logged is its end, and what is asked is the
 * second half's kickoff itself. Once that is kicked, a flag, a challenge or a review is asked about before
 * the play is logged, so the log alone still ends at the half.
 */
export function stillAtHalf(events: readonly GameEvent[], req: DecisionRequest | null, periodsPerHalf: number): boolean {
  const end = events.at(-1);
  if (end?.t !== "endPeriod" || end.period !== periodsPerHalf || req === null) return false;
  // A timeout before the kick is the second half's.
  if (req.events.some((e) => e.t === "timeout")) return false;
  return req.kind === "kickoff" || (req.kind === "continue" && req.about.what === "theyKickOff");
}
