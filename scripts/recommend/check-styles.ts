// H3, H4 and H6 (docs/specs/m3-recommendations.md), after center-styles.ts has written the centering:
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/check-styles.ts [--only metrics,visible,belief]
//
// Adds its numbers to data/recommend/style-summary.json and prints the verdicts. H3 plays the
// calibration's in-sample games with styles on and compares them with the same real seasons, 2016 to 2023.
// It never reads the holdout. A metric that newly fails is Joseph's to rule on. Exits 1 on any failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { TILTED_AXES, type RecommendData, type StyleCheck } from "../../packages/shared/src/recommend";
import { approvedFor, rows, type ActualMetric, type Row, type Tolerances } from "../game/calibrate";
import { REPO } from "../game/data";
import type { Metrics } from "../game/metrics";
import { writeReport } from "./check";
import { loadRecommendData, loadStyleCheck } from "./data";
import { readStyleSummary, styleInputs, styleVerdicts, writeStyleSummary, type MetricRow, type StyleSummary } from "./style-summary";
import { beliefErrors, styledLeagues, styleDesk, visibleRate, type BeliefAxis, type StyleDesk } from "./styles";

const IN_SAMPLE = "data/game/calibration.insample.json";
export const PARTS = ["metrics", "visible", "belief"] as const;
export type Part = (typeof PARTS)[number];

const readJson = (file: string): unknown => JSON.parse(readFileSync(join(REPO, file), "utf8"));

/** Each metric next to its in-sample calibration with styles off. */
export function metricRows(run: { readonly all: Metrics; readonly byLeague: readonly Metrics[] }): MetricRow[] {
  const tolerances = readJson("data/game/tolerances.json") as Tolerances;
  const { inSample } = readJson("data/game/actuals.json") as { readonly inSample: { readonly metrics: Record<string, ActualMetric> } };
  const off = new Map((readJson(IN_SAMPLE) as { readonly metrics: readonly Row[] }).metrics.map((r) => [r.id, r]));
  const accepted = approvedFor(tolerances, "insample");
  return rows(run.all, run.byLeague, inSample.metrics, tolerances, "insample").map((r) => {
    const before = off.get(r.id);
    if (before === undefined) throw new Error(`${IN_SAMPLE} has no ${r.id}`);
    return { id: r.id, label: r.label, unit: r.unit, actual: r.actual, off: before.predicted, on: r.predicted, tolerance: r.tolerance, gateN: r.gateN, minN: r.minN, accepted: accepted.has(r.id) };
  });
}

export function measureVisible(desk: StyleDesk, check: StyleCheck, games = check.visible.games): NonNullable<StyleSummary["visible"]> {
  const { leagueSeed, axes } = check.visible;
  const of = (axis: (typeof TILTED_AXES)[number]) => ({ low: visibleRate(desk, axis, -2, leagueSeed, axes[axis].firstSeed, games), high: visibleRate(desk, axis, 2, leagueSeed, axes[axis].firstSeed, games) });
  return { passLean: of("passLean"), fourthDown: of("fourthDown"), blitzLean: of("blitzLean") };
}

export function measureBelief(desk: StyleDesk, data: RecommendData, check: StyleCheck, games = check.belief.games): NonNullable<StyleSummary["belief"]> {
  const { leagueSeed, axes, ratings } = check.belief;
  return (["passLean", "blitzLean"] satisfies BeliefAxis[]).flatMap((axis) => ([-2, 2] as const).map((step) => ({ axis, step, ...beliefErrors(desk, data, axis, step, { leagueSeed, firstSeed: axes[axis].firstSeed, games, ratings }) })));
}

function main(only: readonly Part[]): number {
  const check = loadStyleCheck();
  let summary = readStyleSummary();
  if (summary === null) throw new Error("run scripts/recommend/center-styles.ts first");
  const inputs = styleInputs();
  if (JSON.stringify(summary.inputs) !== JSON.stringify(inputs)) throw new Error("data/recommend/style-summary.json was made with other files");
  if (!styleVerdicts(summary, check).every((v) => v.id !== "H2" || v.pass)) throw new Error("H2 fails: the styles are not centered");
  const data = loadRecommendData();
  const desk = styleDesk(data.game, data.staff);
  const { calibrationSeed, leagues, gamesPerLeague } = data.game.config.league;
  const from = performance.now();
  const say = (text: string): void => void process.stderr.write(`${((performance.now() - from) / 1000).toFixed(0)} s: ${text}\n`);
  if (only.includes("metrics")) {
    say("H3, the in-sample leagues with styles on");
    const run = styledLeagues(desk, { runSeed: calibrationSeed, leagues, gamesPerLeague }, (n) => n % 1000 === 0 && say(`${n} games`));
    summary = { ...summary, metrics: { games: leagues * gamesPerLeague, rows: metricRows(run) } };
    writeStyleSummary(summary);
  }
  if (only.includes("visible")) {
    say("H4, the two ends of each axis");
    summary = { ...summary, visible: measureVisible(desk, check) };
    writeStyleSummary(summary);
  }
  if (only.includes("belief")) {
    say("H6, beliefs about styled opponents");
    summary = { ...summary, belief: measureBelief(desk, data, check) };
    writeStyleSummary(summary);
  }
  say("done");
  const verdicts = styleVerdicts(summary, check);
  for (const v of verdicts) console.log(`${v.id} ${v.pass ? "pass" : "FAIL"}: ${v.text}`);
  if (writeReport()) console.log("rewrote docs/RECOMMEND_REPORT.md");
  return verdicts.every((v) => v.pass) ? 0 : 1;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { only: { type: "string", default: PARTS.join() } } });
  const only = values.only.split(",");
  const parts = PARTS.filter((p) => only.includes(p));
  if (parts.length !== only.length) throw new Error(`--only takes ${PARTS.join(", ")}`);
  process.exitCode = main(parts);
}
