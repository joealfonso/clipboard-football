// The score of an option and the order of a list (M3 recommendations; mixed: fitted shares, designed
// weights). The same formula ranks plays and decisions:
//
//   score = wSituation x ln(share / top share) + wValue x timeScale x (perceived value) + style
//
// Style moves only options within a window of the best, so it reorders good options and can't lift a
// poor one to the top.

import type { RecommendConfig, ScoreWeights, Step3 } from "../../../shared/src/recommend";
import type { CallerData, Situation } from "../../../shared/src/types";
import { binSituation } from "../caller/bins";

const TIME = "time5";

/** How much an expected point counts at this time. A try is read as the snap it follows, since the bins cover only scrimmage. */
export function timeScale(situation: Situation, caller: CallerData, config: RecommendConfig): number {
  const time = caller.config.dimensions[TIME];
  const bin = time === undefined ? null : binSituation({ ...situation, phase: "scrimmage" }, { [TIME]: time })[TIME];
  const scale = bin === null || bin === undefined ? undefined : config.timeScale[bin];
  if (scale === undefined) throw new RangeError(`no timeScale for ${String(bin)}`);
  return scale;
}

export interface Candidate {
  /** Its place in the catalog, which breaks ties. */
  readonly order: number;
  readonly share: number;
  /** Each value factor in expected points, as the coordinator sees it. */
  readonly edges: readonly number[];
  /** Expected points every option of the list shares. It is in the score and can't change the order. */
  readonly base?: number;
  /** Style steps in this option's favor. */
  readonly steps: number;
}

export interface Ranked<C extends Candidate> {
  readonly candidate: C;
  readonly score: number;
  /** The parts of the score. */
  readonly situation: number;
  readonly edges: readonly number[];
  readonly style: number;
}

/** Every candidate, best first. */
export function rank<C extends Candidate>(candidates: readonly C[], weights: ScoreWeights, scale: number, config: RecommendConfig): readonly Ranked<C>[] {
  const top = Math.max(...candidates.map((c) => c.share));
  const perPoint = weights.value * scale;
  const before = candidates.map((c) => {
    // The top share's own part is exactly 0. With no share anywhere the book has nothing to say.
    const situation = top === 0 || weights.situation === 0 ? 0 : weights.situation * Math.log(c.share / top);
    const edges = c.edges.map((e) => (e === 0 ? 0 : perPoint * e));
    return { candidate: c, situation, edges, sum: edges.reduce((a, e) => a + e, situation) + perPoint * (c.base ?? 0) };
  });
  const best = Math.max(...before.map((x) => x.sum));
  return before
    .map(({ candidate, situation, edges, sum }) => {
      const style = candidate.steps !== 0 && best - sum <= config.coachStyle.window ? config.coachStyle.bonusPerStep * candidate.steps : 0;
      return { candidate, situation, edges, style, score: sum + style };
    })
    .sort((a, b) => b.score - a.score || a.candidate.order - b.candidate.order);
}

/** 1, 2 or 3: how far an option leads the best other one. An option that doesn't lead, or has no rival to lead, is a 1. */
export function confidence(score: number, others: readonly number[], config: RecommendConfig): Step3 {
  if (others.length === 0) return 1;
  const lead = score - Math.max(...others);
  return lead >= config.confidence.strong ? 3 : lead >= config.confidence.likes ? 2 : 1;
}

/** Whether the top two of a ranked list are near each other. */
export function isCloseCall(scores: readonly number[], config: RecommendConfig): boolean {
  return scores.length > 1 && (scores[0] as number) - (scores[1] as number) < config.closeCall;
}

/** 1 slight, 2 clear, 3 strong. */
export function strength(contribution: number, config: RecommendConfig): Step3 {
  const size = Math.abs(contribution);
  return size >= config.strength.strong ? 3 : size >= config.strength.clear ? 2 : 1;
}
