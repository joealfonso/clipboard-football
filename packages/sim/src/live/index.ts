// The live play spike (docs/specs/spike-live-play-sim.md). Beside resolvePlay, never instead of
// it: nothing in the game imports this folder, and packages/sim/src/index.ts does not export it.

export { createAiController } from "./ai";
export { replayBins, replayHarnessPlay, replayInsideRuns, replayMetrics } from "./calibrate";
export type { ReplayedPlay, ReplayMetricOptions, ReplayOptions, ReplayPlay, ReplayRow, ReplaySituation, ReplayTargets, ReplayTolerances } from "./calibrate";
export { len2, noise, sqrtN, tableAt } from "./math";
export { liveRunToPlayResult } from "./result";
export { replayControllers, runLiveInsideRun } from "./run";
export { step, validateIntent } from "./step";
export { decisiveEvent, fieldYards, renderWhy, toldEnding, wholeYards } from "./why";
export { createWorld, LiveError } from "./world";
export type { World } from "./world";
export * from "./types";
