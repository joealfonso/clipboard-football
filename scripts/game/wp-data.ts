// M3 win probability for the headless scripts: data/game/wp.json through the shared zod schema, and
// the play text the app's game log writes (packages/app/src/engine/wpText.ts), so a script's series
// is the series the app would show for the same record.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describerFor } from "../../packages/app/src/engine/wpText";
import { parseWpModel } from "../../packages/shared/src/wp-schema";
import type { GameData } from "../../packages/shared/src/types";
import type { WpModel } from "../../packages/shared/src/franchise";
import { leagueFromSeed, setupGame, averageCoachFor } from "../../packages/sim/src/loop/league";
import type { GameRecord } from "../../packages/sim/src/loop/play";
import type { Describe } from "../../packages/sim/src/wp/types";
import { REPO } from "./data";

export const WP_FILE = "data/game/wp.json";

export function loadWpModel(root: string = REPO): WpModel {
  return parseWpModel(JSON.parse(readFileSync(join(root, WP_FILE), "utf8")));
}

/** The play text of a quick-play style game (two league teams), yard lines from the user's side when given, else by team name. */
export function scriptDescriber(data: GameData): (record: GameRecord, userSide?: "home" | "away") => Describe {
  const make = describerFor(data);
  const coach = averageCoachFor(data);
  const leagues = new Map<number, ReturnType<typeof leagueFromSeed>["teams"]>();
  return (record, userSide) => {
    if (record.leagueSeed === null) throw new Error("a series script needs a league game (leagueSeed set)");
    let teams = leagues.get(record.leagueSeed);
    if (teams === undefined) {
      teams = leagueFromSeed(data, record.leagueSeed).teams;
      leagues.set(record.leagueSeed, teams);
    }
    const setup = setupGame(teams, record.leagueSeed, record.seed, () => coach, record.gameType);
    const name = (n: string): { name: string; nickname: string } => {
      const t = data.teamNames.teams.find((x) => `${x.place} ${x.nickname}` === n);
      return { name: n, nickname: t?.nickname ?? n };
    };
    return make({ setup, teams: { home: name(setup.home.name), away: name(setup.away.name) }, userSide: userSide ?? null });
  };
}
