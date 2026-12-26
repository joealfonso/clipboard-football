// The separate counter the season stats tests compare `lines` with (docs/specs/m4-season-stats.md,
// S1.1): it adds up playerBoxScore over the games it is given, by field name, and knows nothing of
// how the state stores a line. The stored columns are written out here by hand from the spec's table.

import type { FranchiseData, FranchiseState, StoredSeasonLine } from "../../../shared/src/franchise";
import type { PlayerLine } from "../../../shared/src/game";
import type { GameRecord, GameSetup } from "../../src/loop/play";
import { playerBoxScore } from "../../src/loop/player-box";
import { SPEC_MIN } from "./spec-support";

export interface SeenGame {
  readonly setup: Pick<GameSetup, "home" | "away">;
  readonly record: GameRecord;
}

type Counts = Record<string, number>;

/** Player id -> "starts" and "group.stat" -> total. A `long` with nothing to be the longest of is left out. */
export function countGames(games: readonly SeenGame[], data: FranchiseData): Map<string, Counts> {
  const out = new Map<string, Counts>();
  const of = (id: string): Counts => {
    const got = out.get(id) ?? { starts: 0 };
    out.set(id, got);
    return got;
  };
  for (const { setup, record } of games) {
    for (const [id, line] of Object.entries(playerBoxScore(record, data.game.engine.rules).players)) {
      for (const group of ["passing", "rushing", "receiving", "defense", "kicking", "punting"] as const satisfies readonly (keyof PlayerLine)[]) {
        for (const [stat, value] of Object.entries(line[group] ?? {}) as [string, number][]) {
          if (group === "punting" && stat === "average") continue;
          const c = of(id);
          const key = `${group}.${stat}`;
          c[key] = c[key] === undefined ? value : stat === "long" ? Math.max(c[key], value) : c[key] + value;
        }
      }
    }
    for (const side of [setup.home, setup.away]) {
      for (const [position, need] of Object.entries(SPEC_MIN)) for (const p of side.pool.players.filter((x) => x.position === position).slice(0, need)) of(p.id)["starts"] = (of(p.id)["starts"] ?? 0) + 1;
    }
  }
  return out;
}

const COLUMNS: readonly (readonly [string, readonly string[]])[] = [
  ["passing", ["completions", "attempts", "yards", "touchdowns", "interceptions", "sacked", "sackYards"]],
  ["rushing", ["attempts", "yards", "touchdowns", "long"]],
  ["receiving", ["targets", "catches", "yards", "touchdowns", "long"]],
  ["defense", ["tackles", "sacks", "interceptions", "forcedFumbles", "recoveries"]],
  ["kicking", ["fieldGoalsMade", "fieldGoalAttempts", "long", "extraPointsMade", "extraPointAttempts"]],
  ["punting", ["punts", "yards"]],
];

/** The stored form the spec's table gives a player's counts. */
export function storedForm(c: Counts): StoredSeasonLine {
  const totals = COLUMNS.map(([group, stats]) => (Object.keys(c).some((k) => k.startsWith(`${group}.`)) ? stats.map((s) => c[`${group}.${s}`] ?? 0) : []));
  while (totals.length > 0 && totals[totals.length - 1]?.length === 0) totals.pop();
  return { starts: c["starts"] ?? 0, totals };
}

/** What `lines` must be after these games. */
export function expectedLines(games: readonly SeenGame[], data: FranchiseData): Record<string, StoredSeasonLine> {
  return Object.fromEntries([...countGames(games, data)].map(([id, c]) => [id, storedForm(c)]));
}

/** A franchise as a build from before season stats would have left it. */
export function beforeStats(s: FranchiseState): FranchiseState {
  const out = { ...s };
  Reflect.deleteProperty(out, "lines");
  Reflect.deleteProperty(out, "linesFrom");
  return out;
}
