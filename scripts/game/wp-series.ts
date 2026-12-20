// Prints one game's post-game win probability series (M3, docs/specs/m3-win-probability.md), for the
// playtester and the tests: the same game `pnpm sim:game` plays for the same seeds.
//
//   node --import ./scripts/engine/register.mjs scripts/game/wp-series.ts --seed <n> [--league-seed <n>] [--game-type regular|postseason] [--neutral] [--format text|json]
//
// text: the seeds, then one line per point (index, period and clock, situation, home WP, score, play
// line). json: the series exactly as the app receives it.

import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { winProbabilitySeries } from "../../packages/sim/src/wp/series";
import type { WinProbabilitySeries } from "../../packages/shared/src/franchise";
import { loadGameData } from "./data";
import { DEFAULT_LEAGUE_SEED, DEFAULT_SEED } from "./sim-game";
import { loadWpModel, scriptDescriber } from "./wp-data";

function arg(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function seedArg(args: readonly string[], name: string, fallback: number): number {
  const v = arg(args, name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error(`${name} must be a whole number from 0 to 4294967295, got ${v}`);
  return n;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function renderSeries(s: WinProbabilitySeries): string {
  const lines = [`home ${s.teams.home}, away ${s.teams.away}, neutral site ${String(s.neutralSite)}, result ${s.result}, ${s.points.length} points`];
  for (const p of s.points) {
    const sit = p.kind === "start" ? "kickoff" : `${p.possession} ${p.down}&${p.goalToGo ? "G" : p.distance} at own ${p.spot}`;
    lines.push(`${String(p.index).padStart(3)}  Q${p.period} ${clock(p.clock).padStart(5)}  ${sit.padEnd(24)} home ${(p.wp / 10).toFixed(1).padStart(5)}%  ${String(p.score.away).padStart(2)}-${String(p.score.home).padEnd(2)}  ${p.text}`);
  }
  return lines.join("\n") + "\n";
}

export function wpSeries(args: readonly string[]): string {
  const seed = seedArg(args, "--seed", DEFAULT_SEED);
  const leagueSeed = seedArg(args, "--league-seed", DEFAULT_LEAGUE_SEED);
  const format = arg(args, "--format") ?? "text";
  if (format !== "text" && format !== "json") throw new Error(`--format must be text or json, got ${format}`);
  const gameType = arg(args, "--game-type") ?? "regular";
  if (gameType !== "regular" && gameType !== "postseason") throw new Error(`--game-type must be regular or postseason, got ${gameType}`);
  const data = loadGameData();
  const model = loadWpModel();
  const { teams } = leagueFromSeed(data, leagueSeed);
  const coach = averageCoachFor(data);
  const setup = setupGame(teams, leagueSeed, seed, () => coach, gameType === "postseason" ? "postseason" : "regularSeason");
  const record = playGame(setup, prepareGame(data), Rng.fromSeed(seed));
  const r = winProbabilitySeries(record, model, { neutralSite: args.includes("--neutral"), describe: scriptDescriber(data)(record) });
  if (!r.ok) throw new Error(`no series: ${r.error}`);
  if (format === "json") return JSON.stringify(r.series) + "\n";
  return `seed ${seed}\nleague seed ${leagueSeed}\n${renderSeries(r.series)}`;
}

if (import.meta.main) {
  try {
    process.stdout.write(wpSeries(process.argv.slice(2).filter((a) => a !== "--")));
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exit(1);
  }
}
