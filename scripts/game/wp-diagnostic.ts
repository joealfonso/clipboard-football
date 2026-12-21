// M3 win probability sim diagnostic (docs/specs/m3-win-probability.md, "MODEL.md label"; reported,
// not gated, never tuned toward): the model applied to the calibration's 10 leagues x 1,000 sim games
// (scripts/game/calibrate.ts's league and seed scheme), at every scrimmage snap's state before the
// snap, binned like the real holdout (data/game/wp-tolerances.json) against the sim's home result.
// Also the size and build time of the stored series over the first 1,000 games. Writes
// data/game/wp.sim-diagnostic.json, then re-renders docs/WP_REPORT.md.
//
//   node --import ./scripts/engine/register.mjs scripts/game/wp-diagnostic.ts

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gameFrame, packSeries, snapshotWinProbability, startWinProbability, winProbabilitySeries } from "../../packages/sim/src/wp/index";
import { REPO, loadGameData } from "./data";
import { runLeagues } from "./metrics";
import { loadWpModel, scriptDescriber } from "./wp-data";

const COMMAND = "node --import ./scripts/engine/register.mjs scripts/game/wp-diagnostic.ts";
const SERIES_GAMES = 1000;

interface Tolerances {
  readonly calibration: { readonly bins: number };
}

const data = loadGameData();
const model = loadWpModel();
const describe = scriptDescriber(data);
const tol = JSON.parse(readFileSync(join(REPO, "data/game/wp-tolerances.json"), "utf8")) as Tolerances;
const lg = data.config.league;

// The same bins as pipeline/game/wp.py bins_of: the bottom and top 1%, then equal-width bins.
const bins: { id: string; lo: number; hi: number }[] = [{ id: "bottom1", lo: 0, hi: 0.01 }];
for (let i = 0; i < tol.calibration.bins; i++) {
  const lo = i / tol.calibration.bins;
  const hi = (i + 1) / tol.calibration.bins;
  bins.push({ id: `${lo.toFixed(1)}-${hi.toFixed(1)}`, lo, hi });
}
bins.push({ id: "top1", lo: 0.99, hi: 1 });
const inBin = (p: number, lo: number, hi: number): boolean => (lo <= p && p < hi) || (hi === 1 && p === 1);
const acc = bins.map(() => ({ pred: 0, actual: 0, snaps: 0, games: new Set<number>() }));

let snaps = 0;
let brier = 0;
let homeWins = 0;
let ties = 0;
let startSum = 0;
let games = 0;
const points: number[] = [];
const bytes: number[] = [];
const ms: number[] = [];

runLeagues(data, {
  runSeed: lg.calibrationSeed,
  leagues: lg.leagues,
  gamesPerLeague: lg.gamesPerLeague,
  onGame: (record) => {
    const g = games++;
    const { home, away } = record.final.score;
    const y = home > away ? 1 : home === away ? 0.5 : 0;
    if (y === 1) homeWins++;
    if (y === 0.5) ties++;
    const f = gameFrame(record);
    const first = record.events.find((e) => e.t === "play");
    startSum += startWinProbability(model, f, first?.t === "play" ? first.before.timeouts : { home: 3, away: 3 }, false);
    for (const e of record.events) {
      if (e.t !== "play" || e.before.phase !== "scrimmage") continue;
      const p = snapshotWinProbability(e.before, model, f, false);
      snaps++;
      brier += (p - y) ** 2;
      bins.forEach((b, i) => {
        if (!inBin(p, b.lo, b.hi)) return;
        const a = acc[i] as (typeof acc)[number];
        a.pred += p;
        a.actual += y;
        a.snaps++;
        a.games.add(g);
      });
    }
    if (g < SERIES_GAMES) {
      const t0 = performance.now();
      const r = winProbabilitySeries(record, model, { neutralSite: false, describe: describe(record) });
      ms.push(performance.now() - t0);
      if (!r.ok) throw new Error(`game ${record.seed}: no series (${r.error})`);
      points.push(r.series.points.length);
      const packed = packSeries(r.series, f.regulationPeriods, f.periodSeconds);
      if (packed === null) throw new Error(`game ${record.seed}: the series does not pack`);
      bytes.push(Buffer.byteLength(JSON.stringify(packed)));
    }
  },
});

const round = (x: number, d = 6): number => Number(x.toFixed(d));
const sorted = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);
const pct = (xs: number[], q: number): number => sorted(xs)[Math.min(xs.length - 1, Math.floor(q * xs.length))] as number;
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

const out = {
  schemaVersion: 1,
  note: "Reported, not gated, never tuned toward (docs/specs/m3-win-probability.md). Written by scripts/game/wp-diagnostic.ts.",
  command: COMMAND,
  scheme: `scripts/game/calibrate.ts's scheme: run seed ${lg.calibrationSeed}, ${lg.leagues} leagues x ${lg.gamesPerLeague} games, regular season, home site`,
  games,
  snaps,
  homeWinRate: round(homeWins / games),
  tieRate: round(ties / games),
  startWp: round(startSum / games),
  brier: round(brier / snaps),
  bins: bins.map((b, i) => {
    const a = acc[i] as (typeof acc)[number];
    const predicted = a.snaps === 0 ? 0 : a.pred / a.snaps;
    const actual = a.snaps === 0 ? 0 : a.actual / a.snaps;
    return { bin: b.id, predicted: round(predicted), actual: round(actual), gap: round(predicted - actual), snaps: a.snaps, games: a.games.size };
  }),
  // Size and time vary with the machine (time) only; the sizes are the stored form's JSON length.
  series: {
    games: points.length,
    pointsMean: round(mean(points), 2),
    pointsP5: pct(points, 0.05),
    pointsP95: pct(points, 0.95),
    bytesMean: round(mean(bytes), 1),
    bytesP95: pct(bytes, 0.95),
    msMedian: round(pct(ms, 0.5), 3),
  },
};

writeFileSync(join(REPO, "data/game/wp.sim-diagnostic.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote data/game/wp.sim-diagnostic.json: ${games} games, ${snaps} snaps, home win rate ${out.homeWinRate}, Brier ${out.brier}`);
const r = spawnSync("uv", ["run", "--project", "pipeline", "python", "-m", "pipeline.game.wp_report"], { cwd: REPO, stdio: "inherit" });
if (r.status !== 0) {
  console.error("re-rendering docs/WP_REPORT.md failed; run `uv run --project pipeline python -m pipeline.game.wp_report`");
  process.exitCode = 1;
}
