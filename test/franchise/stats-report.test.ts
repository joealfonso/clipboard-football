// M4 season stats, S2.5 (docs/specs/m4-season-stats.md): the report's figures come from the season
// totals and the in-sample block only, and neither it nor the soak overwrites the other's section.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadFranchise } from "../../scripts/franchise/data";
import { playRegularSeason } from "../../scripts/franchise/season";
import { keepOtherSections } from "../../scripts/franchise/soak";
import { renderStats, STATS_HEADING, statsDraft, statsSeason, withStatsSection } from "../../scripts/franchise/stats-report";
import { REPO } from "../../scripts/game/data";

const read = (f: string): string => readFileSync(join(REPO, f), "utf8");
const report = read("docs/FRANCHISE_REPORT.md");
const actuals = JSON.parse(read("data/game/actuals.json")) as { inSample: Parameters<typeof renderStats>[2] };
const section = report.slice(report.indexOf(STATS_HEADING));

describe("S2.5: the season stats report", () => {
  it("one season's totals are the sums of its team boxes, and its row and leaders are the committed ones", () => {
    const data = loadFranchise();
    const season = statsSeason(data, 1);
    const { results } = playRegularSeason(statsDraft(data, 1, true), data).season;
    const sum = (k: "sacks" | "interceptions" | "punts" | "fieldGoalAttempts"): number => results.reduce((n, r) => n + r.box.home[k] + r.box.away[k], 0);
    expect(season.totals).toEqual({ sacks: sum("sacks"), interceptions: sum("interceptions"), punts: sum("punts"), fieldGoalAttempts: sum("fieldGoalAttempts") });
    const row = renderStats([season], [season], actuals.inSample).split("\n").find((l) => l.startsWith("| 1 |")) as string;
    expect(section).toContain(row);
  }, 600_000);

  it("covers seeds 1 to 20 beside 2016 to 2023, with no pass band, and never reads the holdout", () => {
    for (let seed = 1; seed <= 20; seed++) expect(section).toContain(`\n| ${seed} | `);
    expect(section).toContain("there is no pass band");
    expect(section).toContain("| NFL 2016 to 2023 |");
    expect(section).toContain(`| ${(actuals.inSample.metrics["sacks.perTeamGame"] as { value: number }).value.toFixed(2)} |`);
    const code = read("scripts/franchise/stats-report.ts");
    expect(code).not.toMatch(/holdout|2024|2025/);
  });

  it("each script keeps the other's section", () => {
    const soak = "# Franchise soak report\n\n## I2: invariants\n\nnew\n\n## I5: the league's spread\n\nnew\n";
    const old = "# Franchise soak report\n\n## I2: invariants\n\nold\n\n## I5: the league's spread\n\nold\n\n## M5: training\n\nkept\n";
    const both = withStatsSection(old, `${STATS_HEADING}\n\nstats\n`);
    expect(keepOtherSections(soak, both)).toBe(`${soak}\n## M5: training\n\nkept\n\n${STATS_HEADING}\n\nstats\n`);
    expect(keepOtherSections(soak, "")).toBe(soak);
    const middle = `# R\n\n${STATS_HEADING}\n\nstats\n\n## M5: training\n\nkept\n`;
    expect(withStatsSection(middle, `${STATS_HEADING}\n\nagain\n`)).toBe(`# R\n\n${STATS_HEADING}\n\nagain\n\n## M5: training\n\nkept\n`);
  });
});
