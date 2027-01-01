// B2 (docs/specs/m3-recommendations.md): the recommender's expected value of a call against a call
// equals the mean value of the engine's own draws that carry no foul, within the pre-registered
// tolerance in data/recommend/check.json. Written by the engineer: it is what holds the mirrored
// steps in packages/sim/src/recommend (odds.ts, values.ts) to engine/resolve.ts.
//
//   ./node_modules/.bin/vitest run --config vitest.heavy.config.ts test/recommend/value-parity.heavy.test.ts

import { afterAll, describe, expect, it } from "vitest";
import { createEngine } from "../../packages/sim/src/engine/resolve";
import { toSituation } from "../../packages/sim/src/game/situation";
import type { GameState } from "../../packages/sim/src/game/types";
import { createValuer, valueKit } from "../../packages/sim/src/recommend/values";
import { Rng } from "../../packages/sim/src/rng";
import { scrimmageState } from "../../packages/sim/test/support/engine-fixtures";
import { game, teams, valueOfPlay } from "../../packages/sim/test/recommend/support";
import { loadRecommendCheck } from "../../scripts/recommend/data";

const { seed, draws, tolerance } = loadRecommendCheck().valueParity;
const players = { home: teams[2]!.pool, away: teams[3]!.pool };
const matchup = { offense: { pool: players.home }, defense: { pool: players.away } };
const onTry = { phase: "try" as const, trySpots: { kick: 85, twoPoint: 98 } };

type Pair = readonly [play: string, formation: string, preset: string];
/** Mid-quarter states: each down, short and long, own side, red zone, goal line and a try. Every run and pass call and every preset is used. */
const STATES: readonly (readonly [string, GameState, readonly Pair[]])[] = [
  ["1st and 10, own 25", scrimmageState(25, 1, 10), [["insideRun", "underCenter", "baseCover3"], ["playAction", "underCenter", "runStuff"]]],
  ["1st and 10, own 4", scrimmageState(4, 1, 10), [["outsideRun", "pistol", "baseCover2"], ["deepPass", "shotgun", "nickelCover1Blitz"]]],
  ["1st and 10, midfield", scrimmageState(50, 1, 10), [["deepPass", "shotgun", "nickelCover4"], ["screenPass", "shotgun", "nickelCover3"]]],
  ["2nd and 2, own 40", scrimmageState(40, 2, 2), [["insideRun", "heavy", "goalLine"], ["shortPass", "pistol", "nickelCover1"]]],
  ["2nd and 12, own 33", scrimmageState(33, 2, 12), [["intermediatePass", "empty", "nickelCover2"], ["outsideRun", "shotgun", "dimeCover4"]]],
  ["3rd and 1, their 45", scrimmageState(55, 3, 1), [["qbSneak", "underCenter", "runStuff"], ["playAction", "heavy", "goalLine"]]],
  ["3rd and 9, own 30", scrimmageState(30, 3, 9), [["intermediatePass", "shotgun", "nickel2Man"], ["shortPass", "empty", "dimeCover0Blitz"]]],
  ["3rd and 16, own 20", scrimmageState(20, 3, 16), [["screenPass", "shotgun", "prevent"], ["insideRun", "shotgun", "dimeCover4"]]],
  ["4th and 1, their 38", scrimmageState(62, 4, 1), [["qbSneak", "heavy", "goalLine"], ["shortPass", "shotgun", "nickelCover3"]]],
  ["4th and 8, their 35", scrimmageState(65, 4, 8), [["deepPass", "empty", "dimeCover0Blitz"], ["intermediatePass", "pistol", "nickelCover4"]]],
  ["1st and 10, their 18", scrimmageState(82, 1, 10), [["outsideRun", "underCenter", "nickelCover2"], ["playAction", "pistol", "baseCover3"]]],
  ["2nd and goal, their 7", scrimmageState(93, 2, 7), [["shortPass", "shotgun", "nickelCover1Blitz"], ["insideRun", "pistol", "nickel2Man"]]],
  ["3rd and goal, their 2", scrimmageState(98, 3, 2), [["insideRun", "heavy", "goalLine"], ["shortPass", "empty", "nickelCover1"]]],
  ["two-point try", scrimmageState(98, 0, 0, onTry), [["shortPass", "shotgun", "nickelCover1"], ["insideRun", "heavy", "goalLine"]]],
];

let worst = { gap: 0, where: "" };
afterAll(() => console.log(`B2: ${draws} draws a pair, worst gap ${worst.gap.toFixed(4)} points (${worst.where}), tolerance ${tolerance}`));

describe.each([false, true])("B2: parity of values (standouts %s)", (standouts) => {
  const resolve = createEngine(game.engine, { standouts });
  const kit = valueKit(game, { standouts });
  // Every pair without standouts; the first pair of each state again with them.
  it.each(STATES)("%s", (name, state, pairs) => {
    const valuer = createValuer(kit, toSituation(state, game.engine.rules)).against(matchup);
    for (const [play, formation, preset] of standouts ? pairs.slice(0, 1) : pairs) {
      const call = state.phase === "try" ? { call: "goForTwo", twoPointPlay: play, formation } : { call: play, formation };
      const rng = Rng.fromSeed(seed);
      let n = 0;
      let sum = 0;
      while (n < draws) {
        const result = resolve(state, call, preset, players, rng);
        if ((result.fouls ?? []).length > 0) continue;
        sum += valueOfPlay(state, result);
        n++;
      }
      const gap = Math.abs(sum / n - valuer.value({ play, formation }, preset));
      if (gap > worst.gap) worst = { gap, where: `${name}, ${play} ${formation} against ${preset}, standouts ${String(standouts)}` };
      expect(gap, `${play} ${formation} against ${preset}`).toBeLessThanOrEqual(tolerance);
    }
  }, 900_000);
});
