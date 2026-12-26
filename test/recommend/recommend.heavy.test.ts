// D1, D2, D6, E1, E2 and E7 over 200 seeded games through the session API: every request gets sound advice, no
// answer is refused and nothing throws. One side follows the advice, going for it included.

import { expect, it } from "vitest";
import { driveGame, driveKit, follow, seatOf, type Asked } from "../../scripts/recommend/drive";
import { loadRecommendData } from "../../scripts/recommend/data";
import { recommendKit } from "../../packages/sim/src/recommend/recommend";
import { Rng } from "../../packages/sim/src/rng";
import { checkAdvice } from "../../packages/sim/test/recommend/advice";

const GAMES = 200;
/** How often a wandering seat takes the headline; else any option on offer. */
const HEADLINE = 0.5;

it(`${GAMES} games, every request answered from the list`, () => {
  const data = loadRecommendData();
  const kit = recommendKit(data, { standouts: true });
  const league = driveKit(data.game, 2026);
  let advised = 0;
  for (let i = 0; i < GAMES; i++) {
    const rng = Rng.fromSeed(i);
    // Half the games follow the headline. The others take any option, which reaches rarer states.
    const wander = (a: Asked): readonly string[] => {
      const plays = [...(a.advice?.plays ?? []), ...(a.advice?.decision?.options ?? [])];
      return plays.length === 0 || rng.nextFloat() < HEADLINE ? follow(a) : plays[Math.floor(rng.nextFloat() * plays.length)]!.path;
    };
    const standouts = i % 4 < 2;
    driveGame({ data, kit: standouts ? kit : recommendKit(data, { standouts }), league, leagueSeed: 2026, standouts, choose: i % 8 < 4 ? follow : wander }, 5000 + i, seatOf(i), (a) => {
      if (a.advice !== null) advised++;
      checkAdvice(a, data);
    });
  }
  console.log(`${GAMES} games, ${advised} recommendations`);
  expect(advised).toBeGreaterThan(20000);
});
