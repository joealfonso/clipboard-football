// M4 milestone I, I2 and I5 (docs/specs/m4-franchise-core.md): the soak, 100 all-AI franchises from
// the draft to the champion with every invariant of A to G checked (scripts/franchise/soak.ts),
// the first three matching the CI slice's committed digests, and the I5 report's figures present.
// The report's numbers are reported, not gated.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadFranchise } from "../../scripts/franchise/data";
import { CI_SLICE, DIGESTS_FILE, runSoak, SOAK_COUNT, SOAK_FIRST_SEED, soakReport } from "../../scripts/franchise/soak";
import type { FranchiseDigests, SoakFranchise } from "../../scripts/franchise/soak";
import { REPO } from "../../scripts/game/data";

const LONG = 3_600_000;
let rows: SoakFranchise[] = [];

beforeAll(() => {
  rows = runSoak(loadFranchise(), SOAK_FIRST_SEED, SOAK_COUNT);
}, LONG);

describe("I2: the soak", () => {
  it(`${SOAK_COUNT} franchises reach a champion with no invariant broken`, () => {
    expect(rows).toHaveLength(SOAK_COUNT);
    expect(rows.flatMap((r) => r.problems)).toEqual([]);
    for (const r of rows) expect(r.champion, `seed ${r.seed}`).toMatch(/^T\d\d$/);
  });

  it("its first franchises are the CI slice's committed digests", () => {
    const pinned = (JSON.parse(readFileSync(join(REPO, DIGESTS_FILE), "utf8")) as { franchises: FranchiseDigests[] }).franchises;
    expect(rows.slice(0, CI_SLICE).map((r) => r.digests)).toEqual(pinned);
  });
});

describe("I5: the report", () => {
  it("gives the win-percentage SD, margin SD, team spread after the draft and the top seed's title rate", () => {
    const rep = soakReport(rows);
    expect(rep.teamSeasons).toBe(SOAK_COUNT * 32);
    for (const x of [rep.winPctSd, rep.marginSd, rep.spreadSd, rep.topSeedTitles]) expect(Number.isFinite(x)).toBe(true);
    expect(rep.championSeeds.reduce((a, b) => a + b, 0)).toBe(SOAK_COUNT);
  });
});
