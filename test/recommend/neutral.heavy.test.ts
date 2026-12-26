// G6 (docs/specs/m3-recommendations.md): the CI calibration slice's records are today's, byte for byte,
// with both sides' advice computed before the snaps and ignored. The committed digests are the baseline.
//
// Advice at every dead ball of the 1,000 games takes about 25 minutes on one core, so CI asks at one in
// ADVISE_EVERY, a different set in each game. RECOMMEND_ADVISE_EVERY=1 asks at all of them.

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { toSituation } from "../../packages/sim/src/game/situation";
import { averageCoachFor, leagueFromSeed, setupGame, type LeagueTeam } from "../../packages/sim/src/loop/league";
import { gamePlayers, prepareGame, recordOf, requestState, startGame, stepGame } from "../../packages/sim/src/loop/play";
import { defenseRequest, offenseRequest, tryRequest, type RequestBody } from "../../packages/sim/src/loop/requests";
import { recommend, recommendKit } from "../../packages/sim/src/recommend/recommend";
import { recommendInput } from "../../packages/sim/src/recommend/session";
import { staffFor } from "../../packages/sim/src/coach/staff";
import { Rng } from "../../packages/sim/src/rng";
import { loadRecommendData } from "../../scripts/recommend/data";
import { digest } from "../../scripts/game/metrics";

const ADVISE_EVERY = Number(process.env["RECOMMEND_ADVISE_EVERY"] ?? 40);

interface Slice {
  readonly leagueSeeds: readonly number[];
  readonly slice: readonly { readonly league: number; readonly seed: number; readonly digest: string }[];
}
const sliceOf = (file: string): Slice => {
  const { leagueSeeds, slice } = JSON.parse(readFileSync(file, "utf8")) as Slice;
  return { leagueSeeds, slice };
};

it("G6: the calibration slice's records don't change when advice is computed", () => {
  const { leagueSeeds, slice } = sliceOf("data/game/calibration.json");
  // Both summaries log the same games, so one pass covers both.
  expect(sliceOf("data/game/calibration.insample.json")).toEqual({ leagueSeeds, slice });

  const data = loadRecommendData();
  const { game } = data;
  expect(slice.length).toBe(game.config.league.ciSliceGames);
  const { rules, caller, special, names, ratings } = game.engine;
  const kit = prepareGame(game);
  const advisor = recommendKit(data, { standouts: false });
  const coach = averageCoachFor(game);
  const leagues = new Map<number, readonly LeagueTeam[]>();
  let advised = 0;
  const changed: number[] = [];
  for (const g of slice) {
    const leagueSeed = leagueSeeds[g.league] as number;
    let league = leagues.get(leagueSeed);
    if (league === undefined) leagues.set(leagueSeed, (league = leagueFromSeed(game, leagueSeed).teams));
    const setup = setupGame(league, leagueSeed, g.seed, () => coach);
    const players = gamePlayers(setup, game);
    const staff = (name: string) => staffFor(leagueSeed, name, { staff: data.staff, ratings, names });
    const sidelines = { players, staffs: { home: staff(setup.home.name), away: staff(setup.away.name) } };
    const rng = Rng.fromSeed(g.seed);
    let run = startGame(setup, game, rng);
    for (let ball = g.seed; run.state.phase !== "final"; ball++) {
      const s = run.state;
      if (ball % ADVISE_EVERY === 0 && (s.phase === "scrimmage" || s.phase === "try")) {
        const defense = s.possession === "home" ? "away" : "home";
        const bodies: RequestBody[] = [
          s.phase === "try" ? tryRequest(s, rules, caller.catalog, s.possession, null) : offenseRequest(s, rules, caller.catalog, toSituation(s, rules), s.possession, "normal", null, special.fieldGoals.kickDepth),
          defenseRequest(s, rules, caller.catalog, defense, null, true),
        ];
        const before = JSON.stringify([rng.getState(), run]);
        for (const body of bodies) {
          const request = { ...body, seq: 1, state: requestState(s), events: [] } as DecisionRequest;
          const input = recommendInput(request, run, sidelines, data);
          if (input !== null && recommend(advisor, input) !== null) advised++;
        }
        expect(JSON.stringify([rng.getState(), run]) === before, `seed ${g.seed}, play ${s.playCount}: advice changed the game's state`).toBe(true);
      }
      run = stepGame(run, setup, kit, players, rng);
    }
    if (digest(recordOf(run, setup, game)) !== g.digest) changed.push(g.seed);
  }
  console.log(`${slice.length} games, advice at one dead ball in ${ADVISE_EVERY}: ${advised} recommendations`);
  expect(changed).toEqual([]);
  expect(advised).toBeGreaterThan((slice.length * 200) / ADVISE_EVERY);
}, 7_200_000);
