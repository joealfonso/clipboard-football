// E3: the recommender's value of a punt and of a field goal is what the engine's own draws leave on
// average, fouls aside. Draws, tolerance and seed are pre-registered in data/recommend/check.json.

import { describe, expect, it } from "vitest";
import { loadRecommendCheck } from "../../scripts/recommend/data";
import { createEngine } from "../../packages/sim/src/engine/resolve";
import { toSituation } from "../../packages/sim/src/game/situation";
import { kickValue, type Kick } from "../../packages/sim/src/recommend/kicks";
import { valueKit } from "../../packages/sim/src/recommend/values";
import { Rng } from "../../packages/sim/src/rng";
import { scrimmageState } from "../../packages/sim/test/support/engine-fixtures";
import { game, teams, valueOfPlay } from "../../packages/sim/test/recommend/support";

const { draws, tolerance, seed } = loadRecommendCheck().kickParity;
const CASES: readonly (readonly [Kick, number, number, boolean])[] = [
  ["punt", 3, 9, false],
  ["punt", 12, 8, true],
  ["punt", 28, 5, false],
  ["punt", 45, 2, true],
  ["punt", 60, 11, false],
  ["fieldGoal", 63, 7, true],
  ["fieldGoal", 68, 4, true],
  ["fieldGoal", 75, 12, false],
  ["fieldGoal", 85, 3, true],
  ["fieldGoal", 96, 2, false],
];
const pools = { home: teams[2]!.pool, away: teams[9]!.pool };
let worst = 0;

describe(`${draws} draws, within ${tolerance} points`, () => {
  it.each(CASES)("%s from %i, 4th and %i, standouts %s", (kick, spot, toGo, standouts) => {
    const resolve = createEngine(game.engine, { standouts });
    const s = scrimmageState(spot, 4, toGo);
    const rng = Rng.fromSeed(seed + CASES.findIndex((c) => c[0] === kick && c[1] === spot));
    let sum = 0;
    let n = 0;
    while (n < draws) {
      const play = resolve(s, { call: kick }, null, pools, rng);
      if (play.kind !== kick || (play.fouls ?? []).length > 0) continue;
      sum += valueOfPlay(s, play);
      n++;
    }
    const mine = kickValue(valueKit(game, { standouts }), toSituation(s, game.engine.rules), kick, { offense: { pool: pools.home }, defense: { pool: pools.away } })!;
    const gap = Math.abs(mine - sum / n);
    worst = Math.max(worst, gap);
    console.log(`${kick} from ${spot}: ${mine.toFixed(4)} against ${(sum / n).toFixed(4)}, worst gap so far ${worst.toFixed(4)}`);
    expect(gap).toBeLessThanOrEqual(tolerance);
  });
});
