// C13 of docs/specs/m2-ai-coach-clock.md, from the spec: finished games, quick play, the two
// baselines. Each game is played with the app's setup and again with the average coach; where they
// part, a rule of the spec must explain it. The seeds were found by scanning league 2026; the two R2
// ones were found again when the deep ball changed the games.

import { describe, expect, it, vi } from "vitest";
import { simGame } from "../../../scripts/game/sim-game";
import { runLeagues } from "../../../scripts/game/metrics";
import { leagueFromSeed, setupGame, averageCoachFor } from "../../sim/src/loop/league";
import { playGame as headless, prepareGame, type GameRecord } from "../../sim/src/loop/play";
import { playCoachFor } from "../../sim/src/loop/clock-sense";
import { Rng } from "../../sim/src/rng";
import { matchupOf } from "../src/engine/session";
import { parting, withAverage } from "./clock-sense.spec-check-support";
import { playGame, prepared } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const p = prepared();

describe("C13: quick play's finished games act on the rules, both sides", () => {
  const cases = [
    { seed: 96, type: "regularSeason", rule: "R1", team: "home" },
    { seed: 115, type: "regularSeason", rule: "R1", team: "away" },
    { seed: 50, type: "regularSeason", rule: "R4", team: "home" },
    { seed: 29, type: "regularSeason", rule: "R4", team: "away" },
    { seed: 1, type: "regularSeason", rule: "R3", team: "home" },
    { seed: 445, type: "regularSeason", rule: "R2", team: "home" },
    { seed: 608, type: "postseason", rule: "R2", team: "away" },
    { seed: 96, type: "postseason", rule: "R1", team: "home" },
    { seed: 115, type: "postseason", rule: "R1", team: "away" },
  ] as const;

  for (const c of cases) {
    it(`${c.type} seed ${c.seed}: ${c.rule} by the ${c.team} team, and only that team's coach makes the difference`, () => {
      const setup = matchupOf(p, 2026, c.seed, c.type);
      const run = (s: typeof setup): GameRecord => headless(s, p.kit, Rng.fromSeed(c.seed));
      const on = run(setup);
      const off = run(withAverage(setup, p.data));
      expect(parting(off.events, on.events)).toEqual({ rule: c.rule, team: c.team });
      // Take the layer from the other team only: the parting stays. From this team only: it goes.
      const other = c.team === "home" ? "away" : "home";
      expect(parting(off.events, run(withAverage(setup, p.data, [other])).events)).toEqual({ rule: c.rule, team: c.team });
      expect(parting(off.events, run(withAverage(setup, p.data, [c.team])).events)?.team).not.toBe(c.team);
    });
  }

  for (const human of ["home", "away"] as const) {
    it(`through the worker's Session with the user ${human}, the AI opponent acts on a rule`, () => {
      const ai = human === "home" ? "away" : "home";
      let found: ReturnType<typeof parting> = null;
      for (let seed = 1; seed <= 80 && found === null; seed++) {
        const on = playGame(seed, human, 0, p);
        const off = playGame(seed, human, 0, { ...p, clockSense: "off" });
        found = parting(off.events, on.events);
      }
      expect(found).not.toBeNull();
      expect(found?.team).toBe(ai);
      expect(found?.rule).not.toBe("none");
    });
  }
});

describe("C13: the baselines do not carry the layer", () => {
  const data = p.data;
  const coach = averageCoachFor(data);

  it("sim:game plays the average coach's game on a seed where the layer would change it", () => {
    for (const standouts of [false, true]) {
      const kit = prepareGame(data, { standouts });
      const { teams } = leagueFromSeed(data, 2026);
      const layered = playCoachFor(data, p.clockSense);
      let changed = 0;
      for (let seed = 1; seed <= 60 && changed === 0; seed++) {
        const play = (c: typeof coach): string => JSON.stringify(headless(setupGame(teams, 2026, seed, () => c), kit, Rng.fromSeed(seed))) + "\n";
        const average = play(coach);
        if (play(layered) === average) continue;
        changed++;
        expect(simGame(["--seed", String(seed), "--format", "json", ...(standouts ? ["--standouts"] : [])])).toBe(average);
      }
      expect(changed, `standouts ${standouts}`).toBe(1);
    }
  });

  it("calibration's game loop (runLeagues) plays the average coach's games", () => {
    const kit = prepareGame(data);
    const layered = playCoachFor(data, p.clockSense);
    let changed = 0;
    runLeagues(
      data,
      {
        runSeed: 7,
        leagues: 1,
        gamesPerLeague: 30,
        onGame: (record, _box, g) => {
          const { teams } = leagueFromSeed(data, g.leagueSeed);
          const play = (c: typeof coach): string => JSON.stringify(headless(setupGame(teams, g.leagueSeed, g.seed, () => c), kit, Rng.fromSeed(g.seed)));
          const average = play(coach);
          expect(JSON.stringify(record)).toBe(average);
          if (play(layered) !== average) changed++;
        },
      },
      kit,
    );
    expect(changed).toBeGreaterThan(0);
  });
});
