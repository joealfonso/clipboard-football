// What milestone H's measurements leave behind (docs/specs/m3-recommendations.md): the numbers of H2, H3,
// H4 and H6 in data/recommend/style-summary.json, the verdicts that follow from them, and their part of
// the report. The verdicts are worked out from the numbers every time. Nothing here plays a game.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TILTED_AXES, type StyleCentering, type StyleCheck, type StyleStep, type TiltedAxisId } from "../../packages/shared/src/recommend";
import { statusOf } from "../game/calibrate";
import { REPO, sha256 } from "../game/data";
import { RECOMMEND_FILES, STYLE_FILES } from "./data";
import type { BeliefAxis, BeliefErrors, Rate, Rates } from "./styles";
import { mean, standardError } from "./summary";

export const STYLE_SUMMARY = "data/recommend/style-summary.json";
/** What the measurements were made with. */
const INPUTS = [RECOMMEND_FILES.staff, RECOMMEND_FILES.config, STYLE_FILES.centering, STYLE_FILES.check] as const;

export interface Round {
  readonly centering: StyleCentering;
  readonly off: Rates;
  readonly on: Rates;
}

/** One calibration metric with styles off (the committed in-sample calibration) and on. */
export interface MetricRow {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly actual: number;
  readonly off: number;
  readonly on: number;
  readonly tolerance: number | null;
  readonly gateN: number;
  readonly minN: number;
  /** Accepted by Joseph for this sample (data/game/tolerances.json known_deviations). */
  readonly accepted: boolean;
}

export interface StyleSummary {
  readonly schemaVersion: 1;
  readonly inputs: Readonly<Record<string, string>>;
  readonly rounds: readonly Round[];
  readonly metrics: { readonly games: number; readonly rows: readonly MetricRow[] } | null;
  readonly visible: Readonly<Record<TiltedAxisId, { readonly low: Rate; readonly high: Rate }>> | null;
  readonly belief: readonly ({ readonly axis: BeliefAxis; readonly step: StyleStep } & BeliefErrors)[] | null;
  /** The first games of H2's check with styles on, to play again. */
  readonly slice: readonly { readonly seed: number; readonly digest: string }[];
}

export function styleInputs(): Record<string, string> {
  return Object.fromEntries(INPUTS.map((f) => [f, sha256(readFileSync(join(REPO, f)))]));
}

export function readStyleSummary(): StyleSummary | null {
  const path = join(REPO, STYLE_SUMMARY);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as StyleSummary) : null;
}

export function writeStyleSummary(s: StyleSummary): void {
  writeFileSync(join(REPO, STYLE_SUMMARY), JSON.stringify(s, null, 1) + "\n");
}

export interface StyleVerdict {
  readonly id: "H2" | "H3" | "H4" | "H6";
  readonly pass: boolean;
  readonly text: string;
}

export const AXIS_CALLS: Readonly<Record<TiltedAxisId, string>> = { passLean: "pass rate", fourthDown: "4th down go rate", blitzLean: "blitz rate" };
const pct = (x: number): string => `${(100 * x).toFixed(2)}%`;
const points = (x: number): string => `${x < 0 ? "-" : "+"}${Math.abs(100 * x).toFixed(2)}`;

export const metricStatus = (r: MetricRow, predicted: number): string =>
  statusOf({ id: r.id, predicted, actual: r.actual, tolerance: r.tolerance, gateN: r.gateN, minN: r.minN, gated: r.tolerance !== null }, new Set(r.accepted ? [r.id] : []));

/** Gated metrics that miss their tolerance with styles on and meet it with styles off. An accepted miss with styles off is no pass, and stays accepted. */
export const newFailures = (rows: readonly MetricRow[]): readonly MetricRow[] =>
  rows.filter((r) => metricStatus(r, r.off) === "pass" && metricStatus(r, r.on) !== "pass");

/** The verdicts of what has been measured. A part that hasn't been has none. */
export function styleVerdicts(s: StyleSummary, check: StyleCheck): StyleVerdict[] {
  const out: StyleVerdict[] = [];
  const last = s.rounds.at(-1);
  if (last !== undefined) {
    const moved = TILTED_AXES.map((a) => ({ a, by: last.on[a].expected - last.off[a].expected }));
    out.push({
      id: "H2",
      pass: s.rounds.length <= check.centering.rounds && moved.every(({ by }) => Math.abs(100 * by) <= check.centering.tolerance),
      text: `${moved.map(({ a, by }) => `The ${AXIS_CALLS[a]} moves by ${points(by)}`).join(". ")} points. Each may move by ${check.centering.tolerance}. Rounds: ${s.rounds.length} of ${check.centering.rounds}.`,
    });
  }
  if (s.metrics !== null) {
    const failing = newFailures(s.metrics.rows);
    out.push({
      id: "H3",
      pass: failing.length === 0,
      text: `${failing.length === 0 ? "No gated metric newly fails" : `Newly failing: ${failing.map((r) => `${r.id} (${r.off.toFixed(2)} off, ${r.on.toFixed(2)} on, actual ${r.actual.toFixed(2)}, tolerance ${r.tolerance ?? ""})`).join("; ")}`} over ${s.metrics.games} in-sample games.`,
    });
  }
  if (s.visible !== null) {
    const { visible } = s;
    const spread = TILTED_AXES.map((a) => ({ a, by: visible[a].high.called - visible[a].low.called, least: check.visible.axes[a].minimum }));
    out.push({
      id: "H4",
      pass: spread.every(({ by, least }) => 100 * by >= least),
      text: `${spread.map(({ a, by, least }) => `${AXIS_CALLS[a]} ${points(by)} points from -2 to +2 (at least ${least})`).join("; ")}.`,
    });
  }
  if (s.belief !== null) {
    const gated = s.belief.map((b) => ({ b, at: b.beliefs.find((x) => x.scouting === check.belief.gated) }));
    out.push({
      id: "H6",
      pass: gated.length === 2 * Object.keys(check.belief.axes).length && gated.every(({ b, at }) => at !== undefined && b.prior.n === check.belief.games && mean(at.error) < mean(b.prior)),
      text: `At Scouting ${check.belief.gated}, the belief's error against the prior's: ${gated.map(({ b, at }) => `${b.axis} ${b.step > 0 ? "+" : ""}${b.step} ${at === undefined ? "not measured" : `${pct(mean(at.error))} against ${pct(mean(b.prior))}`}`).join("; ")}.`,
    });
  }
  return out;
}

const table = (head: readonly string[], rows: readonly (readonly string[])[]): string[] => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`);

/** The report's part on H2, H3, H4 and H6. */
export function styleMeasuresText(s: StyleSummary, check: StyleCheck): string[] {
  const { rounds, visible, belief, metrics } = s;
  return [
    ...table(["criterion", "result", "numbers"], styleVerdicts(s, check).map((v) => [v.id, v.pass ? "pass" : "FAIL", v.text])),
    ...rounds.flatMap((r, i) => [
      "",
      `Centering, round ${i + 1}. The expected rate is the mean of the shares the calls were drawn from.`,
      "",
      ...table(
        ["", "centering", "expected, off", "expected, on", "called, off", "called, on"],
        TILTED_AXES.map((a) => [AXIS_CALLS[a], String(r.centering[a]), pct(r.off[a].expected), pct(r.on[a].expected), pct(r.off[a].called), pct(r.on[a].called)]),
      ),
    ]),
    ...(visible === null ? [] : ["", "What a team at each end of an axis calls:", "", ...table(["", "at -2", "at +2"], TILTED_AXES.map((a) => [AXIS_CALLS[a], pct(visible[a].low.called), pct(visible[a].high.called)]))]),
    ...(belief === null
      ? []
      : [
          "",
          "Mean absolute error from the opponent's true shares, per call, in percentage points:",
          "",
          ...table(
            ["opponent", "fitted prior", ...check.belief.ratings.map((r) => `belief, Scouting ${r}`)],
            belief.map((b) => [`${b.axis} ${b.step > 0 ? "+" : ""}${b.step}`, (100 * mean(b.prior)).toFixed(3), ...b.beliefs.map((x) => `${(100 * mean(x.error)).toFixed(3)} (better by ${(100 * mean(x.gain)).toFixed(3)}, standard error ${(100 * standardError(x.gain)).toFixed(3)})`)]),
          ),
        ]),
    ...(metrics === null
      ? []
      : ["", "The calibration's gated metrics, in-sample:", "", ...table(["metric", "actual", "off", "on", "tolerance", "off", "on"], metrics.rows.filter((r) => r.tolerance !== null).map((r) => [r.id, r.actual.toFixed(2), r.off.toFixed(2), r.on.toFixed(2), String(r.tolerance), metricStatus(r, r.off), metricStatus(r, r.on)]))]),
    "",
  ];
}
