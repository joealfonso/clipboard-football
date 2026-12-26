// evaluateTrade as the tests with opinions off call it: the same preview, typed with the partner's
// values, which only opinions hide. It fails a test whose preview has none. No test file.

import type { FranchiseData, FranchiseState, OpinionTradePreview, TradeOffer, TradePreview } from "../../../shared/src/franchise";
import { evaluateTrade as evaluate } from "../../src/franchise/index";

const shown = (p: TradePreview | OpinionTradePreview): p is TradePreview => p.values === null || p.values.partner !== null;

export function evaluateTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradePreview {
  const preview = evaluate(state, data, offer);
  if (!shown(preview)) throw new Error("the preview hides the partner's values with opinions off");
  return preview;
}
