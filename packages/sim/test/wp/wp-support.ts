// Helpers for the win probability spec tests (docs/specs/m3-win-probability.md). Games come from the
// real engine with the shipped data; the series is built through the public function with a stub
// describer unless a test needs the app's real play text.

import { loadGameData } from "../../../../scripts/game/data";
import { loadWpModel } from "../../../../scripts/game/wp-data";
import type { WpModel, WinProbabilitySeries } from "../../../shared/src/franchise";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { playGame, prepareGame, type GameRecord } from "../../src/loop/play";
import { Rng } from "../../src/rng";
import { winProbabilitySeries } from "../../src/wp/series";

export const data = loadGameData();
export const kit = prepareGame(data);
export const model: WpModel = loadWpModel();
const coach = averageCoachFor(data);
const { teams } = leagueFromSeed(data, 2026);

export function game(seed: number, gameType: "regularSeason" | "postseason" = "regularSeason"): GameRecord {
  return playGame(setupGame(teams, 2026, seed, () => coach, gameType), kit, Rng.fromSeed(seed));
}

export const stub = (e: { before: { period: number; clock: number } }): string => `Q${e.before.period} ${e.before.clock}`;

export function series(record: GameRecord, neutralSite = false, m: WpModel = model): WinProbabilitySeries {
  const r = winProbabilitySeries(record, m, { neutralSite, describe: stub });
  if (!r.ok) throw new Error(`no series: ${r.error}`);
  return r.series;
}

/** Scrimmage play events of a record, in order. */
export function snaps(record: GameRecord): Extract<GameRecord["events"][number], { t: "play" }>[] {
  return record.events.flatMap((e) => (e.t === "play" && e.before.phase === "scrimmage" ? [e] : []));
}
