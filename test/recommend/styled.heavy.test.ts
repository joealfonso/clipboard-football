// H2 to H4, H6 and H7 (docs/specs/m3-recommendations.md): the committed measurements of milestone H. Like
// scored.heavy.test.ts it reads the summaries, works the verdicts out again, and plays the first games again.
// Until a summary exists its first test fails, and test/known-failures.heavy.json tracks it.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openDesk, playTask, type Arm } from "../../scripts/recommend/arms";
import { BOTS } from "../../scripts/recommend/bots";
import { STYLE_SLICE } from "../../scripts/recommend/center-styles";
import { STYLED_SUMMARY, styledCheck, styledRunFacts } from "../../scripts/recommend/check";
import { loadRecommendData, loadStyleCheck } from "../../scripts/recommend/data";
import { seatOf } from "../../scripts/recommend/drive";
import { readStyleSummary, STYLE_SUMMARY, styleInputs, styleVerdicts, type StyleSummary } from "../../scripts/recommend/style-summary";
import { leagueChoices, styleDesk } from "../../scripts/recommend/styles";
import { SLICE_PAIRS, verdicts, type Summary } from "../../scripts/recommend/summary";
import { digest, runSeeds } from "../../scripts/game/metrics";

const measures = readStyleSummary();
const check = loadStyleCheck();

it("H2, H3, H4 and H6 have been measured", () => {
  expect(measures !== null && measures.metrics !== null && measures.visible !== null && measures.belief !== null, `${STYLE_SUMMARY} is missing or not complete. Milestone H is not done`).toBe(true);
});

it("H7 has been run", () => {
  expect(existsSync(STYLED_SUMMARY), `H7 not run: there is no ${STYLED_SUMMARY}. Milestone H is not done`).toBe(true);
});

const measured = (summary: StyleSummary): void => {
  it("were made with this data", () => {
    expect(summary.inputs).toEqual(styleInputs());
  });

  it.each(styleVerdicts(summary, check))("$id passes", (v) => {
    expect(v.pass, v.text).toBe(true);
  });

  it("the first styled games play the same again", () => {
    const data = loadRecommendData();
    const { calibrationSeed, leagues } = data.game.config.league;
    const again: StyleSummary["slice"][number][] = [];
    leagueChoices(styleDesk(data.game, data.staff), runSeeds(calibrationSeed, leagues, 0).leagueSeeds.slice(0, 1), check.centering.checkSeed, STYLE_SLICE, true, (r) => again.push({ seed: r.seed, digest: digest(r) }));
    expect(again).toEqual(summary.slice);
  });
};
if (measures !== null) describe("the styles' measurements", () => measured(measures));

const rerun = (): void => {
  const summary = JSON.parse(readFileSync(STYLED_SUMMARY, "utf8")) as Summary;
  const styled = styledCheck();

  it("was made with these checks and this data", () => {
    expect({ checkSha256: summary.checkSha256, dataSha256: summary.dataSha256 }).toEqual(styledRunFacts());
  });

  it.each(["G2", "G3", "G4"] as const)("%s passes with styles on", (id) => {
    const v = verdicts(summary, styled).find((x) => x.id === id);
    expect(v?.pass, v?.text).toBe(true);
  });

  it("the first pairs play the same again", () => {
    const { leagueSeed, firstSeed } = styled.pairedGames;
    expect(summary.slice.map((s) => s.seed)).toEqual(Array.from({ length: SLICE_PAIRS }, (_, i) => firstSeed + i));
    const desk = openDesk(loadRecommendData(), true);
    for (const [i, s] of summary.slice.entries()) {
      for (const [n, bot] of BOTS.entries()) {
        const arm: Arm = { bot, rating: summary.medianRating, leagueSeed };
        expect(playTask(desk, arm, { arm: n, seed: s.seed, team: seatOf(i) }).digest, `seed ${s.seed}, ${bot}`).toBe(s.digests[bot]);
      }
    }
  });
};
if (existsSync(STYLED_SUMMARY)) describe("milestone G's check with styles on", rerun);
