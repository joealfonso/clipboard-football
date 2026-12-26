// What the franchise measuring scripts share (rotation.ts, injuries.ts): a season's figures added up
// per mode, and the seeds run over worker threads. Scripts only.

import { Worker } from "node:worker_threads";
import { BASE_RATINGS, POSITION_SKILLS } from "../../packages/shared/src/engine";
import type { Player, Position } from "../../packages/shared/src/engine";
import type { FranchiseData } from "../../packages/shared/src/franchise";
import { boxScore, kickStands, physicalYards, playStands } from "../../packages/sim/src/loop/box";
import type { TeamBox } from "../../packages/sim/src/loop/box";
import type { GameRecord } from "../../packages/sim/src/loop/play";

export type Sums = Record<string, number>;
export type Mode = "off" | "on";

/** Per team-game, but star plays per game. runs20 and catches20: 20 yards or more on a play that stands; fieldGoals50: made from 50 or more. */
export const FIGURES = ["points", "yards", "turnovers", "sacks", "interceptions", "runs20", "catches20", "fieldGoals50", "starsPerGame", "homeWin", "marginSq"] as const;

export function add(s: Sums, key: string, x: number): void {
  s[key] = (s[key] ?? 0) + x;
}

export function figures(s: Sums, record: GameRecord, data: FranchiseData, mode: Mode): void {
  const box = boxScore(record, data.game.engine.rules);
  add(s, `${mode}.games`, 1);
  for (const b of [box.home, box.away] as readonly TeamBox[]) {
    add(s, `${mode}.points`, b.points / 2);
    add(s, `${mode}.yards`, (b.rushYards + b.passYards) / 2);
    add(s, `${mode}.netYards`, (b.rushYards + b.passYards - b.sackYards) / 2);
    add(s, `${mode}.turnovers`, (b.interceptions + b.fumblesLost) / 2);
    add(s, `${mode}.sacks`, b.sacks / 2);
    add(s, `${mode}.interceptions`, b.interceptions / 2);
  }
  const margin = box.home.points - box.away.points;
  add(s, `${mode}.homeWin`, margin > 0 ? 1 : margin === 0 ? 0.5 : 0);
  add(s, `${mode}.margin`, margin);
  add(s, `${mode}.marginSq`, margin * margin);
  const { rules } = data.game.engine;
  for (const e of record.events) {
    if (e.t !== "play") continue;
    const { play } = e;
    if (e.standout !== undefined) add(s, `${mode}.starsPerGame`, 1);
    if (play.kind === "fieldGoal" && play.good && kickStands(e, rules) && 100 - play.kickSpot + rules.field.endZoneYards >= 50) add(s, `${mode}.fieldGoals50`, 1 / 2);
    if (play.kind !== "run" && play.kind !== "scramble" && play.kind !== "pass") continue;
    if (!playStands(e, rules) || physicalYards(play, e.before.spot) < 20) continue;
    if (play.kind !== "pass") add(s, `${mode}.runs20`, 1 / 2);
    else if (play.incomplete !== true && play.turnover !== "interception") add(s, `${mode}.catches20`, 1 / 2);
  }
}

export const ratingNames = (p: Position): readonly string[] => [...BASE_RATINGS, ...POSITION_SKILLS[p]];
export const ratingAt = (p: Player, r: string): number => (p.ratings as Readonly<Record<string, number>>)[r] ?? (p.skills[r] as number);

export function total(rows: readonly Sums[]): Sums {
  const all: Sums = {};
  for (const r of rows) for (const [k, v] of Object.entries(r)) add(all, k, v);
  return all;
}

/** Off / on per figure, with the difference's SE over franchises. */
export function printFigures(rows: readonly Sums[]): void {
  const all = total(rows);
  console.log("\nLeague, off / on, difference (SE over franchises)");
  const per = (r: Sums, mode: Mode, f: string): number => (r[`${mode}.${f}`] ?? 0) / (r[`${mode}.games`] ?? 1);
  for (const f of FIGURES) {
    const root = f === "marginSq" ? Math.sqrt : (x: number): number => x;
    const diffs = rows.map((r) => root(per(r, "on", f)) - root(per(r, "off", f)));
    const m = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    const se = Math.sqrt(diffs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, diffs.length - 1) / diffs.length);
    const [off, on] = [root(per(all, "off", f)), root(per(all, "on", f))];
    console.log(`  ${f === "marginSq" ? "marginRms" : f}: ${off.toFixed(3)} / ${on.toFixed(3)}  ${(on - off).toFixed(3)} (${se.toFixed(3)})  ${((100 * (on - off)) / off).toFixed(1)}%`);
  }
}

/** Runs `script` in up to `jobs` worker threads, each with some of the seeds in its workerData; a worker posts { seed, sums } per seed. The rows are in seed order. */
export async function overWorkers(script: string, seeds: readonly number[], jobs: number, more: Readonly<Record<string, unknown>> = {}): Promise<Sums[]> {
  const rows: Sums[] = [];
  await Promise.all(
    Array.from({ length: Math.min(jobs, seeds.length) }, (_, j) =>
      new Promise<void>((resolve, reject) => {
        const w = new Worker(script, { workerData: { ...more, seeds: seeds.filter((_s, i) => i % jobs === j) } });
        w.on("message", (m: { seed: number; sums: Sums }) => (rows[seeds.indexOf(m.seed)] = m.sums));
        w.on("error", reject);
        w.on("exit", () => resolve());
      }),
    ),
  );
  return rows;
}
