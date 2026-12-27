// Live play spike, milestone 4: what a measuring command (scripts/live/fun.ts, ratings.ts) says of
// each check, and its exit code. Nothing in the sim reads this file.

/** split: the check passes on one reading of the spec and fails on another. It counts as failed. */
export type Status = "pass" | "fail" | "split";

export interface Verdict {
  readonly id: string;
  readonly status: Status;
  readonly text: string;
}

/** 0 only when every expected check has a verdict and every verdict is a pass; else 1. */
export function exitCode(ids: readonly string[], verdicts: readonly Verdict[]): 0 | 1 {
  return ids.length > 0 && ids.every((id) => verdicts.some((v) => v.id === id)) && verdicts.every((v) => v.status === "pass") ? 0 : 1;
}

/** Two readings of one check: a pass or a fail when they agree, else split. */
export function bothReadings(a: boolean, b: boolean): Status {
  return a !== b ? "split" : a ? "pass" : "fail";
}
