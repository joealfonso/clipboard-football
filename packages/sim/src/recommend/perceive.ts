// A coordinator's misjudgment (M3 recommendations; designed, data/recommend/config.json `error`). He
// gets the size of a real edge wrong, never its sign, and never sees an edge that isn't there. His
// error comes from a stream of its own, so asking again before the same snap gives the same advice.

import type { RatingLine } from "../../../shared/src/recommend";
import { stream } from "../franchise/streams";
import { normal } from "../loop/league";
import { exp } from "../wp/exp";
import { onLine } from "./tendency";

/**
 * The stream id of the recommender ("reco" in ASCII). Far above the franchise's own ids, which share
 * the hash and count up from 1.
 */
const RECOMMEND_STREAM = 0x7265636f;

/** What is being judged. Never renumber one: it is part of the seed. */
export const JUDGED = { offenseCall: 1, defenseCall: 2, try: 3, decision: 4 } as const;

/** `at(option, factor)` is what a true edge is multiplied by: always above 0, and 1 on average. */
export interface Misjudgment {
  at(option: number, factor: number): number;
}

/**
 * One error per option and value factor, for every option of the catalog whether or not it is a
 * candidate, so a call keeps its error when the candidates change within a dead ball. It reads the
 * game's seed and snap count, never the game's generator.
 */
export function misjudgment(gameSeed: number, playCount: number, judged: keyof typeof JUDGED, rating: number, line: RatingLine, options: number, factors: number): Misjudgment {
  const sigma = onLine(line, rating);
  if (sigma === 0) return { at: () => 1 };
  const rng = stream(gameSeed, RECOMMEND_STREAM, playCount, JUDGED[judged]);
  const m = Array.from({ length: options * factors }, () => exp(sigma * normal(rng) - (sigma * sigma) / 2));
  return { at: (option, factor) => m[option * factors + factor] as number };
}
