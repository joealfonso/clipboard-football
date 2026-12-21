// M3 post-game win probability (docs/specs/m3-win-probability.md). Nothing in engine/, game/ or loop/
// imports this directory; the franchise imports it at one place (games.ts resultOf), to keep a
// final game's series.
export { exp } from "./exp";
export { toPermille, winProbability, wpLogit } from "./model";
export { packSeries, storedPoints, unpackPoints } from "./pack";
export { elapsedAt, gameFrame, snapshotWinProbability, startWinProbability, stateOf, winProbabilitySeries } from "./series";
export type { GameFrame, SeriesResult } from "./series";
export type { Describe, SeriesError, SeriesOptions, WinProbabilityKit, WpGame, WpPlayEvent } from "./types";
