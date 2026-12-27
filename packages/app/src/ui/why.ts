// What the Why sheet says about a pick (docs/specs/m3-calling-screen-playbook-and-routes.md, "First
// slice", The Why sheet). The share and the points gap are here and nowhere else before the snap, in the
// shipped sentence (FS6). A factor's direction and size are words; its contribution and the option's
// score are never shown. Pure.

import type { FactorEntry, ReasonText, RecommendFactor, Recommendation } from "@clipboard-football/shared";
import { fullReason, reasonProblem, type ReasonFacts } from "./advice";

const SIZE = { 1: "slight", 2: "clear", 3: "strong" } as const;
const SITUATION = "Situation";
const STYLE = "style";
/** The factors' row titles. The coordinator's own style takes the name in front. */
const TITLES: Readonly<Record<RecommendFactor, string>> = {
  situation: SITUATION,
  expectedPoints: SITUATION,
  lateChart: SITUATION,
  matchup: "Their likely call",
  opponentStyle: "Their likely call",
  opponentTendency: "Their tendencies today",
  personnel: "Likely matchups",
  availability: "Availability",
  coachStyle: STYLE,
};

/** One factor's part of a row: "For, strong" and its sentence. Either can be "", when there is none to show. */
export interface WhyNote {
  readonly size: string;
  readonly text: string;
}

export interface WhyRow {
  readonly title: string;
  readonly notes: readonly WhyNote[];
}

export interface Why {
  /** The pick's reason as shipped, with its numbers. */
  readonly reason: string;
  /** The clock advice as shipped, "" when there is none. */
  readonly clock: string;
  readonly rows: readonly WhyRow[];
}

/** `play`: a call among calls, not a fourth-down or try choice. */
export function whyOf(option: { readonly reason: ReasonText; readonly factors: readonly FactorEntry[] }, play: boolean, clock: Recommendation["clock"], facts: ReasonFacts, warn: (text: string) => void): Why {
  const say = (reason: ReasonText): string => {
    const problem = reasonProblem(reason, facts);
    if (problem === null) return fullReason(reason, facts.reasons);
    warn(`A sentence on the Why sheet isn't shown: ${problem}.`);
    return "";
  };
  const rows = new Map<string, WhyNote[]>();
  // The most common call gains nothing by being common, so it comes with no situation factor.
  if (play && !option.factors.some((f) => f.id === "situation")) rows.set(SITUATION, [{ size: "", text: facts.reasons.templates["situation.top"] }]);
  for (const f of option.factors) {
    const title = TITLES[f.id] === STYLE ? `${facts.coach.name}'s ${STYLE}` : TITLES[f.id];
    rows.set(title, [...(rows.get(title) ?? []), { size: `${f.contribution > 0 ? "For" : "Against"}, ${SIZE[f.strength]}`, text: say(f) }]);
  }
  return { reason: reasonProblem(option.reason, facts) === null ? say(option.reason) : "No reason to show.", clock: clock === null ? "" : say(clock), rows: [...rows].map(([title, notes]) => ({ title, notes })) };
}
