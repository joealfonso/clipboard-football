// T2.3 (docs/specs/m5-your-guy-systems.md): a finished season's save with win probability series,
// training and player lines is at most H5's 5 MB, the size recorded in docs/PERF.md.

import { expect, it } from "vitest";
import { createFranchiseSave, runDraft, setAutoDraft, setProject, simFranchiseTo, stampBuild, trainingView } from "../../packages/sim/src/franchise/index";
import { BUILD_A, H5_MAX_BYTES, load } from "../../packages/sim/test/franchise/spec-save-support";
import { must } from "../../packages/sim/test/franchise/support";
import { wpKit } from "../../packages/app/src/engine/wpText";
import { loadFranchise } from "../../scripts/franchise/data";
import { loadWpModel } from "../../scripts/game/wp-data";

it.each([1, 2, 3])("seed %i: a full season with series, training and lines fits the save budget", (seed) => {
  const plain = loadFranchise();
  const data = { ...plain, winProbability: wpKit(plain.game, loadWpModel()) };
  let s = must(createFranchiseSave(data, { seed, userTeam: "T00", standouts: true, closeCalls: true, training: true }, BUILD_A));
  s = must(runDraft(must(setAutoDraft(s, true)), data)).state;
  const pick = trainingView(s, data).candidates.find((c) => c.starter && c.star !== null) as { playerId: string };
  s = must(setProject(s, data, pick.playerId));
  s = must(simFranchiseTo(s, data, data.schedule.weeks + 1)).state;
  s = must(simFranchiseTo(s, data, data.schedule.weeks + data.playoffs.rounds.length + 2)).state;
  expect(s.phase).toBe("complete");
  s = stampBuild(s, data, BUILD_A);
  const bytes = (x: unknown): number => Buffer.byteLength(JSON.stringify(x));
  console.log(`seed ${seed}: save ${bytes(s)} bytes, training log ${bytes(s.training?.log)} (${s.training?.log.length} entries), lines ${bytes(s.training?.lines)} (${s.training?.lines.length} games)`);
  expect(bytes(s)).toBeLessThanOrEqual(H5_MAX_BYTES);
  expect(load(s, data, BUILD_A).state).toEqual(s);
});
