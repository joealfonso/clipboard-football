// Types of the post-game win probability series (M3). The series contract itself is shared
// (packages/shared/src/wp.ts) because the app's chart reads it.

import type { StoredWinProbability, WpModel } from "../../../shared/src/franchise";
import type { GameEvent, GameSetup } from "../loop/play";
import type { Team } from "../game/types";

export type WpPlayEvent = Extract<GameEvent, { t: "play" }>;

/** The play's line as the game log writes it. The sim imports no UI text: the worker supplies this. */
export type Describe = (event: WpPlayEvent) => string;

export interface SeriesOptions {
  /** The franchise's title game; the record does not say. Quick play: false. */
  readonly neutralSite: boolean;
  readonly describe: Describe;
}

/** Why a record has no series. The record is never touched either way. */
export type SeriesError = "notFinal" | "noSnaps" | "badRecord";

/** One game as the play text needs it: its setup as played (pools), both teams' names, and the user's side, null for an AI-only game. */
export interface WpGame {
  readonly setup: GameSetup;
  readonly teams: Readonly<Record<Team, { readonly name: string; readonly nickname: string }>>;
  readonly userSide: Team | null;
}

/**
 * What a franchise needs to keep each game's series (M3): the model and, for each game, the play text.
 * Runtime only, never saved and in no hash: the worker hangs it on the franchise data it passes in
 * (WithWinProbability). Absent: games are kept with no series, as before this feature.
 */
export interface WinProbabilityKit {
  readonly model: WpModel;
  readonly describer: (game: WpGame) => Describe;
  /** What is wrong with a series about to be kept, or null: the worker's schema check, which the sim can't import. */
  readonly problem?: (stored: StoredWinProbability) => string | null;
  /** Told why a game kept no series, for the worker to log. The game is kept either way. */
  readonly onNoSeries?: (gameId: string, reason: unknown) => void;
}
