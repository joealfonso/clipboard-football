// R-C15's wall-clock budget (timeline() at 20 ms or less per play), report-only on CI (Joseph,
// 2026-12-05; docs/DECISIONS.md, "R-C15 timing report-only on CI"). GitHub's shared runners measure
// p95 around 25 ms against Joseph's Mac at about 2 ms, and pass or fail with the runner's load, so
// on CI (env CI set) the test passes and its numbers go to the job's step summary (the run's page;
// vitest prints a passing test's console only off CI), marked when over the budget. Everywhere else
// the budget is asserted exactly as before. The other assertions in each test are unchanged.

import { appendFileSync } from "node:fs";
import { expect } from "vitest";

/** True on CI: GitHub Actions sets CI=true. */
export const TIMING_REPORT_ONLY = process.env.CI === "true" || process.env.CI === "1";

/** Each measured value (ms) at or under `budgetMs`: asserted off CI, reported on CI. NaN counts as over. */
export function timingBudget(label: string, measured: Readonly<Record<string, number>>, budgetMs: number): void {
  const parts = Object.entries(measured).map(([k, v]) => `${k} ${v.toFixed(2)} ms`).join(", ");
  if (TIMING_REPORT_ONLY) {
    const over = Object.values(measured).some((v) => !(v <= budgetMs));
    const line = `R-C15 timing (report-only on CI): ${label}: ${parts}, ${over ? "OVER" : "within"} the ${budgetMs} ms budget`;
    console.log(line);
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary !== undefined && summary !== "") appendFileSync(summary, `- ${over ? "⚠️ " : ""}${line}\n`);
    return;
  }
  for (const [k, v] of Object.entries(measured)) expect(v, `${label}: ${k}`).toBeLessThanOrEqual(budgetMs);
}
