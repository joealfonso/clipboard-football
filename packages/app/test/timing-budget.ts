// R-C15's wall-clock budget (timeline() at 20 ms or less per play), report-only on CI (Joseph,
// 2026-12-05; docs/DECISIONS.md, "R-C15 timing report-only on CI"). GitHub's shared runners measure
// p95 around 25 ms against Joseph's Mac at about 2 ms, and pass or fail with the runner's load, so
// on CI (env CI set) the test passes and its numbers go to the job's step summary (the run's page;
// vitest prints a passing test's console only off CI), marked when over the budget. The same goes for
// `pnpm test:heavy:local`, which sets TIMING_REPORT to the file the numbers go to: it runs many files
// at once, which slows every measurement. Everywhere else the budget is asserted exactly as before.
// The other assertions in each test are unchanged.

import { appendFileSync } from "node:fs";
import { expect } from "vitest";

const ON_CI = process.env.CI === "true" || process.env.CI === "1";
const REPORT_FILE = process.env.TIMING_REPORT || undefined;

/** True on CI (GitHub Actions sets CI=true) and in `pnpm test:heavy:local` (sets TIMING_REPORT). */
export const TIMING_REPORT_ONLY = ON_CI || REPORT_FILE !== undefined;

/** Each measured value (ms) at or under `budgetMs`: asserted, or only reported when TIMING_REPORT_ONLY. NaN counts as over. */
export function timingBudget(label: string, measured: Readonly<Record<string, number>>, budgetMs: number): void {
  const parts = Object.entries(measured).map(([k, v]) => `${k} ${v.toFixed(2)} ms`).join(", ");
  if (TIMING_REPORT_ONLY) {
    const over = Object.values(measured).some((v) => !(v <= budgetMs));
    const line = `R-C15 timing (report-only${ON_CI ? " on CI" : ""}): ${label}: ${parts}, ${over ? "OVER" : "within"} the ${budgetMs} ms budget`;
    console.log(line);
    const summary = REPORT_FILE ?? process.env.GITHUB_STEP_SUMMARY;
    if (summary !== undefined && summary !== "") appendFileSync(summary, `- ${over ? "⚠️ " : ""}${line}\n`);
    return;
  }
  for (const [k, v] of Object.entries(measured)) expect(v, `${label}: ${k}`).toBeLessThanOrEqual(budgetMs);
}
