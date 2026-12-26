// Who injuries leave alone (M5 milestone C): the seam between injuries.ts and training.

import type { FranchiseState } from "../../../shared/src/franchise";
import { currentProject } from "./current";

/**
 * The user's training project, who can't get hurt while roster-play.json's projectProtected is on, or
 * null when he has none. It can't change while a game of his is in progress (training.ts setProject,
 * and trades are closed then too), so the same man is protected from kickoff to the final play.
 */
export function trainingProject(state: FranchiseState): string | null {
  return currentProject(state);
}
