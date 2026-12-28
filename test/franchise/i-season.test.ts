// M4 milestone I (docs/specs/m4-franchise-core.md): I1, the headless season CLI, and I2's CI slice,
// the soak's first three franchises against the digests committed in
// test/fixtures/franchise-season-digests.json. The 100-franchise soak is in i-soak.heavy.test.ts.
// And C15 of docs/specs/m2-ai-coach-clock.md: with clock sense off, the digests from before it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadFranchise, withoutClockSense } from "../../scripts/franchise/data";
import { simSeason } from "../../scripts/franchise/season";
import { CI_SLICE, DIGESTS_FILE, SOAK_FIRST_SEED, soakFranchise } from "../../scripts/franchise/soak";
import type { FranchiseDigests } from "../../scripts/franchise/soak";
import { REPO } from "../../scripts/game/data";

const LONG = 600_000;
const data = loadFranchise();

describe("I1: pnpm sim:season", () => {
  it("prints the seed, the first round, the team summaries, standings by division, seeds, the bracket with scores and the champion; the same seed twice is byte-identical", () => {
    const text = simSeason(["--seed", "1"], data);
    const lines = text.split("\n");
    expect(lines[0]).toBe("seed 1");
    for (const heading of ["Draft, round 1", "Teams after the draft", "Final standings", "Playoff seeds", "Playoffs (", "Champion: "]) expect(text).toContain(heading);
    const after = lines.slice(lines.findIndex((l) => l.startsWith("Draft, round 1")) + 1);
    expect(after.indexOf("")).toBe(32);
    for (const c of data.league.conferences) for (const d of data.league.divisions) expect(text).toContain(`${c.name} ${d}`);
    expect(text).toContain(data.league.titleGame);
    expect(simSeason(["--seed", "1"], data)).toBe(text);
  }, LONG);

  it("refuses a bad seed", () => {
    expect(() => simSeason(["--seed", "-1"], data)).toThrow(/--seed/);
    expect(() => simSeason(["--seed", "x"], data)).toThrow(/--seed/);
  });
});

describe("I2: the CI slice", () => {
  const pinned = (JSON.parse(readFileSync(join(REPO, DIGESTS_FILE), "utf8")) as { franchises: FranchiseDigests[] }).franchises;

  it(`the first ${CI_SLICE} soak franchises run clean and match the committed digests`, () => {
    expect(pinned.map((d) => d.seed)).toEqual(Array.from({ length: CI_SLICE }, (_, i) => SOAK_FIRST_SEED + i));
    for (const want of pinned) {
      const f = soakFranchise(data, want.seed);
      expect(f.problems, `seed ${want.seed}`).toEqual([]);
      expect(f.digests, `seed ${want.seed}`).toEqual(want);
    }
  }, LONG);
});

describe("C15 (AI coach clock sense): turning the layer on is the only change to a franchise's games", () => {
  const before = (JSON.parse(readFileSync(join(REPO, "test/fixtures/franchise-season-digests.no-clock-sense.json"), "utf8")) as { franchises: FranchiseDigests[] }).franchises;

  it("with the layer off, the digests recorded before it still match", () => {
    expect(before).toHaveLength(CI_SLICE);
    const off = withoutClockSense(data);
    for (const want of before) expect(soakFranchise(off, want.seed).digests, `seed ${want.seed}`).toEqual(want);
  }, LONG);
});
