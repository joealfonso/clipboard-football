// The seam between injuries (M5 milestone C) and the training project (PR 53, docs/specs/m5-your-guy-systems.md).

import type { FranchiseState } from "../../../shared/src/franchise";

/**
 * PR 53 SEAM: the user's current training project, or null when he has none. Training is not in this
 * build, so it is always null. When it is merged, return the project's id as it stands before the
 * next game; nothing else in the injury code changes.
 */
export function trainingProject(state: FranchiseState): string | null {
  void state;
  return null;
}
