// E4 (docs/specs/m5-rosters-systems.md): a finished season with every M5 switch and training on, win
// probability series included as the app stores them, saves in at most 5 MB (docs/PERF.md).

import { expect, it } from "vitest";
import { aiProjectPick, createFranchiseSave, runDraft, setAutoDraft, setDepthOrder, setProject, simFranchiseTo, stampBuild, teamDepth, trainProject } from "../../packages/sim/src/franchise/index";
import { BUILD_A, H5_MAX_BYTES, load } from "../../packages/sim/test/franchise/spec-save-support";
import { POSITIONS } from "../../packages/sim/test/franchise/spec-support";
import { must } from "../../packages/sim/test/franchise/support";
import { wpKit } from "../../packages/app/src/engine/wpText";
import { loadFranchise } from "../../scripts/franchise/data";
import { loadWpModel } from "../../scripts/game/wp-data";

it.each([7961, 7962])("seed %i: a full season with everything on fits the save budget", (seed) => {
  const plain = loadFranchise();
  const data = { ...plain, winProbability: wpKit(plain.game, loadWpModel()) };
  let s = must(createFranchiseSave(data, { seed, userTeam: "T00", standouts: true, closeCalls: true, roster: { depth: true, rotation: true, injuries: true } }, BUILD_A));
  s = must(runDraft(must(setAutoDraft(s, true)), data)).state;
  for (const p of POSITIONS) {
    const { order } = teamDepth(s, data, "T00")[p];
    if (order.length > 1) s = must(setDepthOrder(s, data, p, [...order].reverse()));
  }
  const pick = aiProjectPick(s, data, "T00") as NonNullable<ReturnType<typeof aiProjectPick>>;
  s = must(trainProject(must(setProject(s, data, pick.playerId)), data, pick.rating));
  s = must(simFranchiseTo(s, data, data.schedule.weeks + 1)).state;
  s = must(simFranchiseTo(s, data, data.schedule.weeks + data.playoffs.rounds.length + 2)).state;
  expect(s.phase).toBe("complete");
  expect(s.injuries?.length ?? 0).toBeGreaterThan(50);
  expect(s.training?.log.some((e) => e.playerId === pick.playerId)).toBe(true);
  s = stampBuild(s, data, BUILD_A);
  const bytes = Buffer.byteLength(JSON.stringify(s));
  console.log(`seed ${seed}: save ${bytes} bytes with everything on, season stats ${Buffer.byteLength(JSON.stringify(s.lines))}`);
  expect(Object.keys(s.lines ?? {}).length).toBeGreaterThan(1000);
  // The series are most of a real save: without them this would measure about 1 MB and prove nothing.
  expect(bytes).toBeGreaterThan(3_000_000);
  expect(bytes).toBeLessThanOrEqual(H5_MAX_BYTES);
  expect(load(s, data, BUILD_A).state).toEqual(s);
});
