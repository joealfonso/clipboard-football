// What the Why sheet says about a pick (docs/specs/m3-calling-screen-playbook-and-routes.md, "First
// slice", The Why sheet). The share and the points gap are here and nowhere else before the snap, in the
// shipped sentence (FS6). A factor's direction and size are words; its contribution and the option's
// score are never shown. Pure.

import type { FactorEntry, OptionReason, ReasonText, RecommendFactor, Recommendation } from "@clipboard-football/shared";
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
  /** It is the pick's reason, said here and not over the rows. Its row is the first, and it the first in it. */
  readonly lead: boolean;
}

/** What a sentence compares: how often coaches do it and how it stands against the best other choice, with everything else it says and which way it points. Null when it isn't such a sentence. */
function comparison({ parts, contribution }: FactorEntry): string | null {
  return parts["share"] === undefined || (parts["gap"] === undefined && parts["rival"] === undefined) ? null : JSON.stringify([contribution > 0, ...Object.entries(parts).sort(([a], [b]) => a.localeCompare(b))]);
}

export interface WhyRow {
  readonly title: string;
  readonly notes: readonly WhyNote[];
}

export interface Why {
  /** The pick's reason as shipped, with its numbers; "" when a row leads with it. */
  readonly reason: string;
  /** The clock advice as shipped, "" when there is none. */
  readonly clock: string;
  readonly rows: readonly WhyRow[];
}

/** Whether a factor has what a row needs. The types say so; a reply from the worker can still lack it. */
const readable = (f: Partial<FactorEntry> | null): boolean => f?.id !== undefined && Object.hasOwn(TITLES, f.id) && Number.isFinite(f.contribution) && f.strength !== undefined && Object.hasOwn(SIZE, f.strength);

/** Without a note that gives the same facts as the one before it and points the same way, whatever its words and size (ruling, 2026-12-27). */
function onceEach(notes: readonly (WhyNote & { readonly facts: string | null })[]): WhyNote[] {
  return notes.filter(({ facts }, i) => facts === null || facts !== notes[i - 1]?.facts).map(({ size, text, lead }) => ({ size, text, lead }));
}

/** `play`: a call among calls, not a fourth-down or try choice. */
export function whyOf(option: { readonly reason: OptionReason; readonly factors: readonly FactorEntry[] }, play: boolean, clock: Recommendation["clock"], facts: ReasonFacts, warn: (text: string) => void): Why {
  const say = (reason: ReasonText): string => {
    const problem = reasonProblem(reason, facts);
    if (problem === null) return fullReason(reason, facts.reasons);
    warn(`A sentence on the Why sheet isn't shown: ${problem}.`);
    return "";
  };
  const list: readonly FactorEntry[] | null = Array.isArray(option.factors) ? option.factors : null;
  const factors = (list ?? []).filter(readable);
  const lost = (list?.length ?? 1) - factors.length;
  if (lost > 0) warn(`The Why sheet leaves out ${list === null ? "every factor: there is no list" : `${lost} it can't read`}.`);
  const reason = reasonProblem(option.reason, facts) === null ? say(option.reason) : "";
  let led = "";
  const rows = new Map<string, (WhyNote & { readonly facts: string | null })[]>();
  const add = (title: string, id: RecommendFactor, size: string, text: string, facts: string | null = null): void => {
    const lead = led === "" && reason !== "" && id === option.reason.factor && text === reason;
    if (lead) led = title;
    const others = rows.get(title) ?? [];
    rows.set(title, lead ? [{ size, text, lead, facts }, ...others] : [...others, { size, text, lead, facts }]);
  };
  // The most common call gains nothing by being common, so it comes with no situation factor. One that can't be read might be it.
  if (play && lost === 0 && !factors.some((f) => f.id === "situation")) add(SITUATION, "situation", "", facts.reasons.templates["situation.top"]);
  for (const f of factors) {
    const title = TITLES[f.id] === STYLE ? `${facts.coach.name}'s ${STYLE}` : TITLES[f.id];
    const text = say(f);
    add(title, f.id, `${f.contribution > 0 ? "For" : "Against"}, ${SIZE[f.strength]}`, text, text === "" ? null : comparison(f));
  }
  const inOrder = [...rows].map(([title, notes]) => ({ title, notes: onceEach(notes) }));
  return { reason: led !== "" ? "" : reason === "" ? "No reason to show." : reason, clock: clock === null ? "" : say(clock), rows: [...inOrder.filter((r) => r.title === led), ...inOrder.filter((r) => r.title !== led)] };
}
