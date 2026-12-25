// What rotation and stamina do over drafted leagues (M5 milestone B, docs/specs/m5-rosters-systems.md),
// and the two measured parts of data/franchise/roster-play.json: `rotation.onField` and `tired.offset`.
// Simulated leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/rotation.ts [--from 100001] [--count 8] [--jobs 4]
//
// Each franchise is drafted all-AI and plays its 272 regular-season games twice, rotation off and on,
// standouts on. Prints: how many of each position are on the field on run and pass snaps (off, then on);
// each depth slot's mean share against its target (B2); snap share by stamina, as a ratio to the slot's
// mean (B3); the tired dip per position and overall (B6); the league's figures on against off, each
// difference with its SE over franchises; and the time a game takes. Tune on seeds 100001 and up only.
// `onField` and `tired.offset` come from the "on" run: put them in the file and run again.

import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import { ROTATING_POSITIONS } from "../../packages/shared/src/franchise";
import type { FranchiseData, RosterPlayConfig } from "../../packages/shared/src/franchise";
import type { OnField } from "../../packages/shared/src/play";
import { createFranchise, franchiseKit, gameSetup, playFranchiseGame, rotationData, runDraft, setAutoDraft, slotShares, tiredPoints } from "../../packages/sim/src/franchise/index";
import type { RotationData } from "../../packages/sim/src/franchise/index";
import { boxScore } from "../../packages/sim/src/loop/box";
import type { TeamBox } from "../../packages/sim/src/loop/box";
import type { GameRecord, GameSetup } from "../../packages/sim/src/loop/play";
import { loadFranchise } from "./data";
import { must, USER_TEAM } from "./season";

type Sums = Record<string, number>;
const MODES = ["off", "on"] as const;
type Mode = (typeof MODES)[number];
const SNAPS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);
const LOW = 20;
const HIGH = 80;
/** Above any count of one position on the field. */
const MOST = 8;

/** Per team-game, unless the name says per game. */
const FIGURES = ["points", "yards", "turnovers", "sacks", "interceptions", "starsPerGame", "homeWin", "marginSq"] as const;

function add(s: Sums, key: string, x: number): void {
  s[key] = (s[key] ?? 0) + x;
}

function figures(s: Sums, record: GameRecord, data: FranchiseData, mode: Mode): void {
  const box = boxScore(record, data.game.engine.rules);
  add(s, `${mode}.games`, 1);
  for (const b of [box.home, box.away] as readonly TeamBox[]) {
    add(s, `${mode}.points`, b.points / 2);
    add(s, `${mode}.yards`, (b.rushYards + b.passYards) / 2);
    add(s, `${mode}.turnovers`, (b.interceptions + b.fumblesLost) / 2);
    add(s, `${mode}.sacks`, b.sacks / 2);
    add(s, `${mode}.interceptions`, b.interceptions / 2);
  }
  const margin = box.home.points - box.away.points;
  add(s, `${mode}.homeWin`, margin > 0 ? 1 : margin === 0 ? 0.5 : 0);
  add(s, `${mode}.marginSq`, margin * margin);
  for (const e of record.events) if (e.t === "play" && e.standout !== undefined) add(s, `${mode}.starsPerGame`, 1);
}

/** Who was on the field, snap by snap. */
function field(s: Sums, record: GameRecord, setup: GameSetup, stamina: Readonly<Record<string, number>>, play: RosterPlayConfig, mode: Mode): void {
  const played = new Map<string, number>();
  const snaps = { home: { offense: 0, defense: 0 }, away: { offense: 0, defense: 0 } };
  for (const e of record.events) {
    if (e.t !== "play" || !SNAPS.has(e.play.kind)) continue;
    const on = (e.play.detail as { readonly onField: OnField }).onField;
    const offense = e.before.possession;
    snaps[offense].offense++;
    snaps[offense === "home" ? "away" : "home"].defense++;
    for (const p of POSITIONS) {
      const ids = on[p === "DL" || p === "LB" || p === "CB" || p === "S" ? "defense" : "offense"][p] ?? [];
      add(s, `${mode}.count.${p}.${ids.length}`, 1);
      for (const id of ids) {
        const n = played.get(id) ?? 0;
        played.set(id, n + 1);
        add(s, `${mode}.dip.${p}`, tiredPoints(n, stamina[id] as number, play));
        add(s, `${mode}.dipN.${p}`, 1);
      }
    }
  }
  if (mode === "off") return;
  for (const team of ["home", "away"] as const) {
    const slot = {} as Record<Position, number>;
    for (const p of setup[team].pool.players) {
      const i = (slot[p.position] = (slot[p.position] ?? 0) + 1);
      const share = (played.get(p.id) ?? 0) / snaps[team][["DL", "LB", "CB", "S"].includes(p.position) ? "defense" : "offense"];
      const men = setup[team].pool.players.filter((x) => x.position === p.position).length;
      add(s, `share.${p.position}.${i}`, share);
      add(s, `shareN.${p.position}.${i}`, 1);
      add(s, `men.${p.position}.${men}.${i}`, 1);
      const group = (stamina[p.id] as number) >= HIGH ? "high" : (stamina[p.id] as number) <= LOW ? "low" : null;
      if (group === null) continue;
      add(s, `${group}.${p.position}.${i}`, share);
      add(s, `${group}N.${p.position}.${i}`, 1);
    }
  }
}

function measure(data: FranchiseData, seed: number): Sums {
  const s: Sums = {};
  const rotation = must(rotationData(data), "rotationData");
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, roster: { rotation: true } }), `seed ${seed}`);
  const on = must(runDraft(must(setAutoDraft(made, true), "auto"), data), "draft").state;
  const { roster: _roster, ...settings } = on.settings;
  void _roster;
  const kit = franchiseKit(data, on.settings);
  const states = { off: { ...on, settings }, on };
  on.season.schedule.forEach((game, g) => {
    const setup = gameSetup(on, data, game);
    // Which goes first alternates, so neither mode always runs on the warmer code.
    for (const mode of g % 2 === 0 ? MODES : ([...MODES].reverse() as Mode[])) {
      const t0 = performance.now();
      const record = playFranchiseGame(states[mode], data, setup, kit);
      add(s, `${mode}.ms`, performance.now() - t0);
      figures(s, record, data, mode);
      field(s, record, setup, on.stamina as Record<string, number>, rotation.play, mode);
    }
  });
  return s;
}

const n4 = (x: number): string => x.toFixed(4);

function report(rows: readonly Sums[], rotation: RotationData): void {
  const all: Sums = {};
  for (const r of rows) for (const [k, v] of Object.entries(r)) add(all, k, v);
  const at = (k: string): number => all[k] ?? 0;
  for (const mode of MODES) {
    console.log(`\nOn-field counts on run and pass snaps, rotation ${mode} (share of snaps with 0, 1, 2, ... men)`);
    for (const p of ROTATING_POSITIONS) {
      const counts = Array.from({ length: MOST }, (_, i) => at(`${mode}.count.${p}.${i}`));
      const total = counts.reduce((a, b) => a + b, 0);
      console.log(`  "${p}": [${counts.map((c) => n4(c / total)).join(", ")}]  mean ${n4(counts.reduce((a, c, i) => a + c * i, 0) / total)}`);
    }
  }
  console.log("\nB2: mean share by depth slot, got / target (weighted over roster sizes)");
  let worst = 0;
  for (const p of ROTATING_POSITIONS) {
    const cells: string[] = [];
    for (let i = 1; at(`shareN.${p}.${i}`) > 0; i++) {
      let target = 0;
      for (let men = i; men <= 60; men++) if (at(`men.${p}.${men}.${i}`) > 0) target += at(`men.${p}.${men}.${i}`) * (slotShares(rotation, p, men)[i - 1] as number);
      target /= at(`shareN.${p}.${i}`);
      const got = at(`share.${p}.${i}`) / at(`shareN.${p}.${i}`);
      worst = Math.max(worst, Math.abs(got - target));
      cells.push(`${got.toFixed(3)}/${target.toFixed(3)}`);
    }
    console.log(`  ${p}: ${cells.join("  ")}`);
  }
  console.log(`  worst difference ${n4(worst)}; QB1 ${n4(at("share.QB.1") / at("shareN.QB.1"))}`);
  console.log(`\nB3: mean share, stamina ${HIGH}+ / ${LOW} or less, by slot (player-games)`);
  for (const p of ROTATING_POSITIONS) {
    const cells: string[] = [];
    for (let i = 1; at(`shareN.${p}.${i}`) > 0; i++) {
      if (at(`highN.${p}.${i}`) > 0 && at(`lowN.${p}.${i}`) > 0) cells.push(`${i}: ${(at(`high.${p}.${i}`) / at(`highN.${p}.${i}`)).toFixed(3)}/${(at(`low.${p}.${i}`) / at(`lowN.${p}.${i}`)).toFixed(3)}`);
    }
    console.log(`  ${p}: ${cells.join("  ")}`);
  }
  console.log("\nB6: mean tired points per player-snap (rotation on), and with the file's offset");
  let sum = 0;
  let count = 0;
  for (const p of POSITIONS) {
    const n = at(`on.dipN.${p}`);
    if (n === 0) continue;
    const dip = at(`on.dip.${p}`) / n;
    const net = rotation.play.tired.offset[p] - dip;
    sum += net * n;
    count += n;
    console.log(`  "${p}": ${dip.toFixed(3)}  net ${net.toFixed(4)}`);
  }
  console.log(`  league net ${n4(sum / count)}`);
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
  console.log(`\nMilliseconds a game: off ${per(all, "off", "ms").toFixed(2)}, on ${per(all, "on", "ms").toFixed(2)}`);
}

async function main(): Promise<void> {
  const arg = (name: string, fallback: number): number => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : Number(process.argv[i + 1]);
  };
  const [from, count, jobs] = [arg("from", 100001), arg("count", 8), arg("jobs", 4)];
  const seeds = Array.from({ length: count }, (_, i) => from + i);
  const rows: Sums[] = [];
  await Promise.all(
    Array.from({ length: Math.min(jobs, count) }, (_, j) =>
      new Promise<void>((resolve, reject) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { rotation: seeds.filter((_s, i) => i % jobs === j) } });
        w.on("message", (m: { seed: number; sums: Sums }) => (rows[m.seed - from] = m.sums));
        w.on("error", reject);
        w.on("exit", () => resolve());
      }),
    ),
  );
  console.log(`Franchise seeds ${from} to ${from + count - 1}, ${rows.length} leagues, 272 games each way`);
  report(rows, must(rotationData(loadFranchise()), "rotationData"));
}

if (isMainThread) await main();
else {
  const data = loadFranchise();
  for (const seed of (workerData as { rotation: number[] }).rotation) parentPort?.postMessage({ seed, sums: measure(data, seed) });
}
