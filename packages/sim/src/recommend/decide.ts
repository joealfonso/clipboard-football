// Go, punt or kick, and the choice on a try (M3 recommendations, milestone E; mixed: fitted shares and
// expected points, designed weights and late try chart). The score is the plays' own formula with the
// decision weights. Its value part is the points an option leaves, so every option shares the points of
// the most common one: the factor `expectedPoints` is what an option leaves beyond that.

import type { Coordinator, Decision, DecisionId, DecisionOption, FactorEntry, PlayOption, RecommendData, ReasonPart, ReasonText, StyleStep } from "../../../shared/src/recommend";
import type { CoachView, DecisionRequest, Situation } from "../../../shared/src/types";
import { FORMATION_PLAYS, offenseShares } from "../caller/offense";
import { withoutTryChart } from "./belief";
import { coachMasks } from "./clock";
import { entry, label, leanPart, reasonOf } from "./factors";
import { kickValue, KICKS } from "./kicks";
import type { Matchup } from "./lineups";
import type { Misjudgment } from "./perceive";
import { readsAsEven } from "./reasons";
import { confidence, rank, timeScale, type Candidate } from "./score";
import type { ValueKit } from "./values";

const LAST_DOWN = 4;
/** The caller's trace level for a cell of the late try chart. */
const CHART_LEVEL = -2;
/** The order of the catalog, which breaks ties and keys each option's error. */
export const DECISIONS: readonly DecisionId[] = ["go", "punt", "fieldGoal", "extraPoint", "goForTwo"];

export interface DecideInput {
  readonly request: Extract<DecisionRequest, { kind: "offenseCall" | "try" }>;
  readonly situation: Situation;
  readonly view: CoachView;
  readonly teams: Matchup;
  readonly values: ValueKit;
  readonly data: RecommendData;
  /** The plays' list and what the first one leaves in truth: the option to go, or to go for two. */
  readonly plays: readonly PlayOption[];
  readonly topPlay: number | null;
  readonly judge: Misjudgment;
  readonly coach: Coordinator;
  readonly fourthDown: StyleStep;
}

interface Option {
  readonly id: DecisionId;
  readonly share: number;
  /** What it leaves in truth. */
  readonly points: number;
  readonly call: DecisionOption["call"];
  readonly path: readonly string[];
  readonly design?: string;
}

/** Whether a kick is legal on this request. */
export function kickLegal(request: DecisionRequest): boolean {
  return request.kind === "offenseCall" && request.screens[0]?.options.some((o) => o.id === "kick" && o.legal) === true;
}

interface Chart {
  readonly cell: string;
  readonly choice: DecisionId;
}

/** Every option this request takes, with its fitted share and value. */
function optionsFor({ request, situation, view, teams, values, data, plays, topPlay }: DecideInput): { readonly options: readonly Option[]; readonly chart: Chart | null } {
  const { caller } = data.game.engine;
  const top = plays[0];
  const play = (id: DecisionId, share: number): Option[] => (top === undefined || topPlay === null ? [] : [{ id, share, points: topPlay, call: top.call, path: top.path, ...(top.design === undefined ? {} : { design: top.design }) }]);
  if (request.kind === "try") {
    const charted = offenseShares(situation, caller).trace["oTry"];
    // The chart decides outright, so what coaches do here is read without it.
    const { leaves } = offenseShares(situation, withoutTryChart(caller));
    const share = (id: string): number => leaves.reduce((a, l) => a + (l.call === id ? l.p : 0), 0);
    const chart: Chart | null = charted?.level === CHART_LEVEL ? { cell: charted.key, choice: (charted.weights[1] ?? 0) > 0 ? "goForTwo" : "extraPoint" } : null;
    return { options: [{ id: "extraPoint", share: share("extraPoint"), points: values.extraPoint, call: { side: "offense", call: "extraPoint" }, path: ["extraPoint"] }, ...play("goForTwo", share("goForTwo"))], chart };
  }
  const { leaves } = offenseShares(situation, caller, coachMasks(data, view.clockRunning));
  const share = (id: string): number => leaves.find((l) => l.call === id)?.p ?? 0;
  const legal = (id: string): boolean => request.screens.find((s) => s.id === "offense.kick")?.options.some((o) => o.id === id && o.legal) === true;
  const kicks = KICKS.flatMap((id): Option[] => {
    if (!legal(id) || share(id) === 0) return [];
    const points = kickValue(values, situation, id, teams);
    return points === null ? [] : [{ id, share: share(id), points, call: { side: "offense", call: id }, path: ["kick", id] }];
  });
  return { options: [...play("go", FORMATION_PLAYS.reduce((a, id) => a + share(id), 0)), ...kicks], chart: null };
}

/** The lines that compare an option with its best rival. Each has an `Even` twin for a gap too small to print. */
type GapTemplate = "decision.common" | "decision.value" | "decision.style" | "decision.chart";

interface Judged extends Candidate {
  readonly option: Option;
  /** What it leaves as the coordinator sees it. */
  readonly seen: number;
}

/** The options, best first. Empty when no option can line up. */
export function decide(input: DecideInput): Decision {
  const { situation, data, judge, coach, fourthDown } = input;
  const { config } = data;
  const { options, chart } = optionsFor(input);
  if (options.length === 0) return { options: [] };
  const book = options.reduce((a, o) => (o.share > a.share ? o : a));
  // The most common option and the chart's choice are on the list however rare they are: at the end of
  // a half coaches may do nothing here but spike or kneel.
  const kept = options.filter((o) => o.share >= config.minShare || o === book || o.id === chart?.choice);
  const candidates = kept.map((option): Judged => {
    const order = DECISIONS.indexOf(option.id);
    const gain = option.points - book.points;
    const edge = gain === 0 ? 0 : gain * judge.at(order, 0);
    // One of those two can be under minShare. It counts as minShare, so its score stays a number.
    return { option, order, share: Math.max(option.share, config.minShare), edges: [edge], base: book.points, steps: option.id === "go" && situation.down === LAST_DOWN ? fourthDown : 0, seen: book.points + edge };
  });
  const ranked = rank(candidates, config.weights.decision, timeScale(situation, data.game.engine.caller, config), config).map((r) => ({ ...r, lead: 0 }));
  const charted = ranked.findIndex((r) => r.candidate.option.id === chart?.choice);
  if (charted >= 0) {
    // Enough to put it ahead of the other option by the lead, and to be its largest factor.
    const [r] = ranked.splice(charted, 1) as [(typeof ranked)[number]];
    const behind = Math.max(0, ...ranked.map((x) => x.score - r.score));
    const lead = Math.max(behind, r.edges[0] ?? 0, r.style) + config.lateChartLead;
    ranked.unshift({ ...r, lead, score: r.score + lead });
  }

  const words = data.reasons.words;
  const scores = ranked.map((r) => r.score);
  return {
    options: ranked.map((r, i): DecisionOption => {
      const { option, seen } = r.candidate;
      const others = ranked.filter((x) => x !== r).map((x) => x.candidate);
      const rival = others.length === 0 ? null : others.reduce((a, x) => (x.seen > a.seen ? x : a));
      const share: ReasonPart = { type: "share", value: option.share };
      // Every line quotes how often coaches do it and how it compares with the best other option.
      const say = (template: GapTemplate, more: ReasonText["parts"] = {}): ReasonText => {
        if (rival === null) return { template: "decision.only", parts: { share } };
        const { id } = rival.option;
        const points = seen - rival.seen;
        if (readsAsEven(points)) return { template: `${template}Even`, parts: { ...more, share, rival: label(id, words.decisions[id]) } };
        return { template, parts: { ...more, share, gap: { type: "gap", points, than: id, label: words.decisions[id] } } };
      };
      const common = say("decision.common");
      const factors: FactorEntry[] = [];
      if (r.situation !== 0) factors.push(entry("situation", r.situation, { ...common, details: { kind: "situation", share: option.share, topShare: book.share } }, data));
      const gain = r.edges[0] ?? 0;
      if (gain !== 0) factors.push(entry("expectedPoints", gain, { ...say("decision.value"), details: { kind: "expectedPoints", points: seen, book: book.points } }, data));
      if (r.style !== 0) factors.push(entry("coachStyle", r.style, { ...say("decision.style", { coach: label(coach.role, coach.name), lean: leanPart("fourthDown", fourthDown, words) }), details: { kind: "coachStyle", axis: "fourthDown", step: fourthDown } }, data));
      if (r.lead !== 0 && chart !== null) {
        const when: ReasonText["parts"] = { margin: { type: "margin", value: situation.scoreDiff }, clock: { type: "clock", seconds: situation.secondsLeftInGame } };
        factors.push(entry("lateChart", r.lead, { ...say("decision.chart", when), details: { kind: "lateChart", cell: chart.cell, choice: chart.choice } }, data));
      }
      return {
        id: option.id,
        call: option.call,
        ...(option.design === undefined ? {} : { design: option.design }),
        path: option.path,
        share: option.share,
        expectedPoints: seen,
        score: r.score,
        confidence: confidence(r.score, scores.filter((_s, j) => j !== i), config),
        reason: reasonOf(factors, common),
        factors,
      };
    }),
  };
}
