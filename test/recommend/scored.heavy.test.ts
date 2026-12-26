// G2, G3 and G4 (docs/specs/m3-recommendations.md): the committed scored run. It reads the summary that
// scripts/recommend/check.ts --scored wrote and works the verdicts out again from its counts and
// data/recommend/check.json, so a margin outside the band fails here. The run itself is 16,000 games,
// too many for CI, so the first pairs are played again and must give the same records: a change to
// the game or the advice that moves them makes the summary stale.
//
// Until the run has been made the first test fails, and test/known-failures.heavy.json tracks it. CI
// refuses skipped tests, so the others don't exist until there is a summary for them to read.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openDesk, playTask, type Arm } from "../../scripts/recommend/arms";
import { BOTS } from "../../scripts/recommend/bots";
import { REPORT, runFacts, SUMMARY } from "../../scripts/recommend/check";
import { loadRecommendCheck } from "../../scripts/recommend/data";
import { seatOf } from "../../scripts/recommend/drive";
import { reportText, SLICE_PAIRS, verdicts, type Summary } from "../../scripts/recommend/summary";

const check = loadRecommendCheck();

it("G2 to G4 have been run", () => {
  expect(existsSync(SUMMARY), `G2 to G4 not run: there is no ${SUMMARY}. Milestone G is not done`).toBe(true);
});

it("the summary and the report come together", () => {
  expect(existsSync(REPORT)).toBe(existsSync(SUMMARY));
});

const theRun = (): void => {
  const summary = JSON.parse(readFileSync(SUMMARY, "utf8")) as Summary;

  it("was made with these checks and this data", () => {
    expect({ checkSha256: summary.checkSha256, dataSha256: summary.dataSha256 }).toEqual(runFacts());
  });

  it.each(["G2", "G3", "G4"] as const)("%s passes", (id) => {
    const v = verdicts(summary, check).find((x) => x.id === id);
    expect(v?.pass, v?.text).toBe(true);
  });

  it("the report is the summary's", () => {
    expect(readFileSync(REPORT, "utf8")).toBe(reportText(summary, check));
  });

  it("the first pairs play the same again", () => {
    const { leagueSeed, firstSeed } = check.pairedGames;
    expect(summary.slice.map((s) => s.seed)).toEqual(Array.from({ length: SLICE_PAIRS }, (_, i) => firstSeed + i));
    const desk = openDesk();
    for (const [i, s] of summary.slice.entries()) {
      for (const [n, bot] of BOTS.entries()) {
        const arm: Arm = { bot, rating: summary.medianRating, leagueSeed };
        expect(playTask(desk, arm, { arm: n, seed: s.seed, team: seatOf(i) }).digest, `seed ${s.seed}, ${bot}`).toBe(s.digests[bot]);
      }
    }
  });
};
if (existsSync(SUMMARY)) describe("the scored run", theRun);
