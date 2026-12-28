// The coaches of the playable game (quick play and franchise mode). The order matters: the average
// coach, then his team's coordinators (styled.ts), then clock sense over both. A style replaces the
// offense's call outright, so clock sense under it would lose rules R1, R4 and R5 without an error.

import type { ClockSense } from "../../../shared/src/franchise";
import type { GameData } from "../../../shared/src/game";
import type { StaffConfig } from "../../../shared/src/recommend";
import { playCoachFor } from "../loop/clock-sense";
import type { CoachPolicies } from "../loop/coach";
import { styledCoaches } from "./styled";

export interface PlayCoachData {
  readonly game: GameData;
  readonly clockSense: ClockSense | "off";
  /** The coordinators' config, `enabled` as the game being played has it (withStyles); null plays without styles. */
  readonly staff: StaffConfig | null;
}

/** Every team's coach in a league, by the name its pool carries. */
export function playCoaches({ game, clockSense, staff }: PlayCoachData, leagueSeed: number): (team: { readonly name: string }) => CoachPolicies {
  if (staff === null || !staff.enabled) {
    const coach = playCoachFor(game, clockSense);
    return () => coach;
  }
  return (team) => playCoachFor(game, clockSense, (data) => styledCoaches({ game: data, staff }, leagueSeed)(team));
}
