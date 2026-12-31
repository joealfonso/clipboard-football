// An AI team's answer to a legal offer with opinions on (M6 B, designed,
// docs/specs/m6b-trade-answers-build.md). The rule is the trade AI's (trade-ai.ts aiAnswer): the
// team's whole-roster value, by its own eye (opinion.ts), must rise by the margin, and no position may
// be left short on public overalls. The answer holds no number: a refusal names the one factor that
// weighed most. Each factor that is not neutral already is set to neutral on its own, the roster the
// team decides on is made again and the gap worked out again; the factor that helps the offer most is
// the reason, if it helps by office.json `reasonMin`. An injury comes before all of them when the offer
// would be a yes with the user's hurt players healthy (Joseph, 2026-12-26). Ties go to the first in TradeReason's order,
// then to the lower player id.

import { POSITIONS } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, OpinionAnswer, TeamId, TradeReason, TradeSideValue, TradeValueNumbers } from "../../../shared/src/franchise";
import { fillRoster } from "./fill";
import type { FreeMen } from "./fill";
import { rosterLimits } from "./limits";
import type { NeedModel } from "./need";
import { isContender, opinion, seasonRecord, styleMultipliers, teamEye } from "./opinion";
import type { Neutral } from "./opinion";
import { aiAnswer, publicEye, roundValue, sideValue } from "./trade-ai";
import type { Eye, RatedPlayer, StarterMeans } from "./trade-ai";

/** A legal offer as the partner sees it. */
export interface Deal {
  readonly state: FranchiseState;
  readonly data: FranchiseData;
  readonly partner: TeamId;
  /** The partner's need model, or null with rotation and injuries off. */
  readonly model: NeedModel | null;
  /** The partner's roster now, and with the trade made and nobody cut or signed. With a model each man has the games he misses. */
  readonly before: readonly RatedPlayer[];
  readonly gets: readonly RatedPlayer[];
  /** The user's players in the offer and the partner's, each sorted by id. */
  readonly give: readonly RatedPlayer[];
  readonly get: readonly RatedPlayer[];
  /** The replacement-level men who fill the spots an offer leaves empty. */
  readonly men: FreeMen;
}

/** The roster a team decides on and its value before and after, by one eye. */
export interface Decision {
  readonly side: TradeSideValue;
  readonly after: readonly RatedPlayer[];
}

function decide(deal: Deal, eye: Eye): Decision {
  const { data, partner, model, before, gets, men } = deal;
  const limits = rosterLimits(data);
  const after = fillRoster(gets, before.length, men, limits, data.tradeAi, eye).roster;
  return { side: sideValue(partner, before, after, limits, data.tradeAi, model, eye), after };
}

/** The numbers a logged trade carries: the public model's, as if the team had no opinions, style or record. */
export function publicNumbers(deal: Deal): TradeValueNumbers {
  const { valueBefore, valueAfter, gap } = decide(deal, publicEye(deal.data.tradeAi)).side;
  return { valueBefore, valueAfter, gap, margin: deal.model?.requiredMargin ?? deal.data.tradeAi.requiredMargin };
}

/** Why an offer under the margin was refused. `made` is the decision the refusal came from. */
function refusalReason(deal: Deal, made: Decision, baseline: StarterMeans): TradeReason {
  const { state, data, partner, model, give, get } = deal;
  let best: { readonly reason: TradeReason; readonly help: number } = { reason: { code: "value" }, help: 0 };
  const weigh = (reason: TradeReason, help: number): void => {
    if (help >= data.office.reasonMin && help > best.help) best = { reason, help };
  };
  const without = (neutral: Neutral): number => roundValue(decide(deal, teamEye(state, data, partner, neutral)).side.gap - made.side.gap);

  // The men in `gets` carry the games they miss counted with this team; without a model nobody's injury counts.
  const given = new Set(give.map((p) => p.id));
  const hurt = model === null ? [] : deal.gets.filter((p) => given.has(p.id) && (p.out ?? 0) > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
  const healed = (ids: ReadonlySet<string>): Decision => decide({ ...deal, gets: deal.gets.map((p) => (ids.has(p.id) ? { ...p, out: 0 } : p)) }, teamEye(state, data, partner));
  const injuries = hurt.map((p) => {
    const d = healed(new Set([p.id]));
    return {
      playerId: p.id,
      help: roundValue(d.side.gap - made.side.gap),
      clears: aiAnswer(d.side, deal.before, d.after, baseline, rosterLimits(data), data.tradeAi, model).code === "accepted",
    };
  });
  const [first] = injuries;
  if (first !== undefined) {
    const all = healed(new Set(hurt.map((p) => p.id)));
    // Named however little it takes: he is all that stands in the way. A man whose healing alone clears the offer beats one who doesn't.
    if (aiAnswer(all.side, deal.before, all.after, baseline, rosterLimits(data), data.tradeAi, model).code === "accepted") {
      return { code: "injury", playerId: injuries.reduce((a, b) => ((b.clears !== a.clears ? b.clears : b.help > a.help) ? b : a), first).playerId };
    }
  }
  for (const { playerId, help } of injuries) weigh({ code: "injury", playerId }, help);

  for (const [code, players] of [["opinionGive", give], ["opinionGet", get]] as const) {
    for (const p of players) {
      const read = opinion(state, data, partner, p);
      if (read !== p.overall) weigh({ code, playerId: p.id, direction: read < p.overall ? "lower" : "higher" }, without({ playerId: p.id }));
    }
  }
  const style = styleMultipliers(state, data, partner);
  // Only a position someone in the offer plays: a cut or a signing elsewhere can turn on the style too, but naming it would baffle.
  const offered = new Set([...give, ...get].map((p) => p.position));
  for (const position of POSITIONS.filter((p) => offered.has(p))) {
    const multiplier = style[position] ?? 1;
    if (multiplier !== 1) weigh({ code: "style", position, direction: multiplier < 1 ? "less" : "more" }, without({ position }));
  }
  if (data.office.contender.starterFactor !== 1 && isContender(state, data, partner)) {
    const { wins, losses, ties } = seasonRecord(state, partner);
    weigh({ code: "contender", wins, losses, ties }, without("contender"));
  }
  const kept = new Set(made.after.map((p) => p.id));
  const eye = teamEye(state, data, partner);
  /** What keeping him past the roster size would add: his bench value, or with a model what the team could use of him behind the rest. */
  const extra = (p: RatedPlayer): number => (model === null ? roundValue(eye.base(p) * eye.factor("bench")) : sideValue(partner, made.after, [...made.after, p], rosterLimits(data), data.tradeAi, model, eye).gap);
  for (const p of deal.gets) if (given.has(p.id) && !kept.has(p.id)) weigh({ code: "noRosterSpot", playerId: p.id }, extra(p));
  return best.reason;
}

/** The partner's answer to a legal offer it has been asked about. `made` is its decision by its own eye. */
export function judgeOffer(deal: Deal, made: Decision, baseline: StarterMeans): OpinionAnswer {
  const answer = aiAnswer(made.side, deal.before, made.after, baseline, rosterLimits(deal.data), deal.data.tradeAi, deal.model);
  if (answer.code === "accepted") return { code: "accepted" };
  if (answer.code === "createsNeed") return { code: "createsNeed", teamId: answer.teamId, position: answer.position };
  return { code: "refused", reason: refusalReason(deal, made, baseline) };
}
