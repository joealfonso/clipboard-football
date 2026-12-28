// M4 milestone H, the long runs (docs/specs/m4-franchise-core.md, "State, save and worker API (H)"):
// H1 in full, every checkpoint of the scripted franchise saved, loaded and played on to the
// champion, against the unsaved run; H4's restarted game played on to the champion; H5's save size
// after a full season. Written by the test-writer from the spec; helpers in
// packages/sim/test/franchise/spec-save-support.ts. The one-step checks are in
// packages/sim/test/franchise/spec-save.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseState } from "../../packages/shared/src/franchise";
import { BUILD_A, champion, H5_MAX_BYTES, load, OTHER_BUILDS, referenceRun, steps } from "../../packages/sim/test/franchise/spec-save-support";
import { shippedData } from "../../packages/sim/test/franchise/spec-support";
import { wpKit } from "../../packages/app/src/engine/wpText";
import { loadWpModel } from "../../scripts/game/wp-data";

// The franchise as the app's worker plays it: every game stores its win probability series
// (docs/specs/m3-win-probability.md), so H5 measures the save the app writes.
const plain = shippedData();
const data = { ...plain, winProbability: wpKit(plain.game, loadWpModel()) };
const STEPS = steps();
const LONG = 1_800_000;
let ref: FranchiseState[];
let end: FranchiseState;

beforeAll(() => {
  ref = referenceRun(data);
  end = ref[ref.length - 1] as FranchiseState;
}, LONG);

function runFrom(i: number, s: FranchiseState, build = BUILD_A): FranchiseState {
  let cur = s;
  for (const st of STEPS.slice(i)) cur = st.run(cur, data, build);
  return cur;
}

describe("H1: saved at any phase, the franchise continues to the same champion as the unsaved run", () => {
  it("the unsaved run ends with a champion", () => {
    expect(end.phase).toBe("complete");
    expect(champion(end)).not.toBeNull();
  });

  it.each(STEPS.map((st, i) => [i + 1, st.name] as const))(
    "saved after step %i (%s), loaded and played on: the same final state and champion",
    (i) => {
      const loaded = load(ref[i] as FranchiseState, data, BUILD_A);
      const final = runFrom(i, loaded.state);
      expect(champion(final)).toBe(champion(end));
      expect(final).toEqual(end);
    },
    LONG,
  );

  it(
    "saved and loaded after every step (a save each time): the same final state",
    () => {
      let cur = ref[0] as FranchiseState;
      for (const st of STEPS) cur = load(st.run(cur, data, BUILD_A), data, BUILD_A).state;
      expect(cur).toEqual(end);
    },
    LONG,
  );
});

describe("H4: the game in progress, restarted under another build, and the franchise played on", () => {
  it(
    "completes, and the franchise up to the restarted game is intact",
    () => {
      const inProgress = STEPS.findIndex((s) => s.name === "user game in progress") + 1;
      const build = OTHER_BUILDS.codeHash;
      const loaded = load(ref[inProgress] as FranchiseState, data, build);
      expect(loaded.userGame).toBe("restarted");
      const final = runFrom(inProgress, loaded.state, build);
      expect(final.phase).toBe("complete");
      expect(champion(final)).not.toBeNull();
      // The franchise up to that point survived the build change: teams, players, draft, trades and
      // every result before the restarted game are as saved.
      const saved = ref[inProgress] as FranchiseState;
      expect(final.teams).toEqual(saved.teams);
      expect(final.players).toEqual(saved.players);
      expect(final.draft).toEqual(saved.draft);
      expect(final.trades).toEqual(saved.trades);
      expect(final.season.results.slice(0, saved.season.results.length)).toEqual(saved.season.results);
    },
    LONG,
  );
});

describe("H5: save size after a full season", () => {
  it("the complete franchise's JSON is at most 5 MB, and PERF.md records the measurement", () => {
    const regular = ref.find((s) => s.phase === "playoffs") as FranchiseState;
    const bytes = { draftDone: Buffer.byteLength(JSON.stringify(ref.find((s) => s.phase === "regularSeason"))), regularSeason: Buffer.byteLength(JSON.stringify(regular)), complete: Buffer.byteLength(JSON.stringify(end)) };
    const lines = Buffer.byteLength(JSON.stringify(end.lines ?? {}));
    console.log(`H5 save size (seed ${end.seed}): ${JSON.stringify(bytes)} bytes, season stats ${lines}`);
    // Season stats S1.9 (docs/specs/m4-season-stats.md): the budget holds with win probability and stats both in the save.
    expect(Object.keys(end.lines ?? {}).length).toBeGreaterThan(1000);
    expect(end.season.results.every((r) => r.wp !== undefined)).toBe(true);
    expect(end.season.results).toHaveLength(272);
    expect(end.season.playoffs.results).toHaveLength(13);
    expect(bytes.complete).toBeLessThanOrEqual(H5_MAX_BYTES);
    const perf = readFileSync(join(import.meta.dirname, "../../docs/PERF.md"), "utf8");
    expect(perf).toMatch(/franchise save size[^\n]*H5/i);
    expect(perf).toContain(`\`lines\` is ${lines.toLocaleString("en-US")} bytes`);
  });
});
