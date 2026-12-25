// What rotation and stamina do over drafted leagues (M5 milestone B, docs/specs/m5-rosters-systems.md),
// and the measured parts of data/franchise/roster-play.json: `rotation.onField`, `tired.offset` and
// `level`. Simulated leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/rotation.ts [--mode report|measure|time] [--from 100001] [--count 8] [--jobs 4] [--no-level]
//
// Each franchise is drafted all-AI and plays its 272 regular-season games twice, rotation off and on,
// standouts on. Tune on seeds 100001 and up only.
//
// report (the default): how many of each position are on the field on run and pass snaps; each depth
// slot's mean share against its target (B2); snap share by stamina (B3); the tired dip per position and
// overall (B6); the level of play, each rating's mean on the field against rotation off, before and
// after the file's `level`; and the league's figures on against off, each with its SE over franchises.
// measure: only the measured blocks, as JSON to put in the file. All three come from who was on the
// field, off and on, so `level` does not depend on the `level` in the file. Milestone E runs it again
// with injuries on.
// --no-level plays with every `level` at 0, for the figures before it.
// time: one process, one season, the 16-game weeks of simFranchiseWeek, off and on in turn.

import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { BASE_RATINGS, POSITION_SKILLS, POSITIONS } from "../../packages/shared/src/engine";
import type { Player, Position } from "../../packages/shared/src/engine";
import { ROTATING_POSITIONS, type RotatingPosition } from "../../packages/shared/src/franchise";
import type { FranchiseData, OverallWeights, RosterPlayConfig } from "../../packages/shared/src/franchise";
import type { OnField } from "../../packages/shared/src/play";
import { createFranchise, franchiseKit, gameSetup, playFranchiseGame, rotationData, runDraft, setAutoDraft, simFranchiseWeek, slotShares, tiredPoints } from "../../packages/sim/src/franchise/index";
import type { RotationData } from "../../packages/sim/src/franchise/index";
import { boxScore, kickStands, physicalYards, playStands } from "../../packages/sim/src/loop/box";
import type { TeamBox } from "../../packages/sim/src/loop/box";
import type { GameRecord, GameSetup } from "../../packages/sim/src/loop/play";
import { loadFranchise } from "./data";
import { must, USER_TEAM } from "./season";

type Sums = Record<string, number>;
const MODES = ["off", "on"] as const;
type Mode = (typeof MODES)[number];
const SNAPS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);
const ROTATING: ReadonlySet<string> = new Set(ROTATING_POSITIONS);
const LOW = 20;
const HIGH = 80;
/** Above any count of one position on the field. */
const MOST = 8;

/** Per team-game, but star plays per game. runs20 and catches20: 20 yards or more on a play that stands; fieldGoals50: made from 50 or more. */
const FIGURES = ["points", "yards", "turnovers", "sacks", "interceptions", "runs20", "catches20", "fieldGoals50", "starsPerGame", "homeWin", "marginSq"] as const;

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

const ratingNames = (p: Position): readonly string[] => [...BASE_RATINGS, ...POSITION_SKILLS[p]];
const ratingAt = (p: Player, r: string): number => (p.ratings as Readonly<Record<string, number>>)[r] ?? (p.skills[r] as number);

/** Who was on the field, snap by snap. */
function field(s: Sums, record: GameRecord, setup: GameSetup, stamina: Readonly<Record<string, number>>, play: RosterPlayConfig, mode: Mode): void {
  const played = new Map<string, number>();
  const cards = new Map([...setup.home.pool.players, ...setup.away.pool.players].map((p) => [p.id, p]));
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
      if (ids.length > 0 && ROTATING.has(p)) {
        // The unit's mean, as the engine's rating effects read it (engine/effects.ts deviation).
        add(s, `${mode}.unitN.${p}`, 1);
        for (const r of ratingNames(p)) add(s, `${mode}.unit.${p}.${r}`, ids.reduce((sum, id) => sum + ratingAt(cards.get(id) as Player, r), 0) / ids.length);
      }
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
      const record = playFranchiseGame(states[mode], data, setup, kit);
      figures(s, record, data, mode);
      field(s, record, setup, on.stamina as Record<string, number>, rotation.play, mode);
    }
  });
  return s;
}

function total(rows: readonly Sums[]): Sums {
  const all: Sums = {};
  for (const r of rows) for (const [k, v] of Object.entries(r)) add(all, k, v);
  return all;
}

/** What rotation takes off a rating's mean on the field, in points of card rating. */
const lost = (all: Sums, p: RotatingPosition, r: string): number => (["off", "on"] as const).map((m) => (all[`${m}.unit.${p}.${r}`] ?? 0) / (all[`${m}.unitN.${p}`] ?? 1)).reduce((off, on) => off - on);

/** The measured blocks of roster-play.json. */
function measured(rows: readonly Sums[], weights: OverallWeights): string {
  const all = total(rows);
  const at = (k: string): number => all[k] ?? 0;
  const round = (x: number, places: number): number => Number(x.toFixed(places));
  const onField = ROTATING_POSITIONS.map((p) => {
    const counts = Array.from({ length: MOST }, (_, i) => at(`on.count.${p}.${i}`));
    while (counts[counts.length - 1] === 0) counts.pop();
    const sum = counts.reduce((a, b) => a + b, 0);
    const shares = counts.map((c) => round(c / sum, 4));
    const most = shares.indexOf(Math.max(...shares));
    shares[most] = round((shares[most] as number) + 1 - shares.reduce((a, b) => a + b, 0), 4);
    return [p, shares] as const;
  });
  const offset = POSITIONS.map((p) => [p, at(`on.dipN.${p}`) === 0 ? 0 : round(at(`on.dip.${p}`) / at(`on.dipN.${p}`), 3)] as const);
  // Depth goes by overall, so a rating the overall doesn't weigh is the same all the way down: what shows there is noise.
  const level = ROTATING_POSITIONS.map((p) => [p, Object.fromEntries(ratingNames(p).map((r) => [r, weights[p]?.[r] === undefined ? 0 : round(lost(all, p, r), 2)]))] as const);
  const lines = (rows2: readonly (readonly [string, unknown])[]): string => `{\n${rows2.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}`;
  return `"tired.offset": ${lines(offset)},\n"level": ${lines(level)},\n"rotation.onField": ${lines(onField)}`;
}

/** The time of whole weeks, bye weeks left out, off and on taking turns at going first. */
function time(data: FranchiseData, seed: number): void {
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, roster: { rotation: true } }), `seed ${seed}`);
  const on = must(runDraft(must(setAutoDraft(made, true), "auto"), data), "draft").state;
  const { roster: _roster, ...settings } = on.settings;
  void _roster;
  const states = { off: { ...on, settings }, on };
  const ms: Record<Mode, number[]> = { off: [], on: [] };
  for (let week = 1; week <= data.schedule.weeks; week++) {
    for (const mode of week % 2 === 0 ? MODES : ([...MODES].reverse() as Mode[])) {
      const t0 = performance.now();
      const run = must(simFranchiseWeek(states[mode], data, { includeUser: true }), `week ${week}`);
      const spent = performance.now() - t0;
      states[mode] = run.state;
      // Week 1 warms the code up.
      if (week > 1 && run.played.length === 16) ms[mode].push(spent);
    }
  }
  for (const mode of MODES) {
    const xs = ms[mode].sort((a, b) => a - b);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    console.log(`rotation ${mode}: ${(mean / 16).toFixed(1)} ms a game; a 16-game week mean ${mean.toFixed(0)}, median ${(xs[Math.floor(xs.length / 2)] as number).toFixed(0)}, slowest ${(xs[xs.length - 1] as number).toFixed(0)} ms (${xs.length} weeks)`);
  }
}

const n4 = (x: number): string => x.toFixed(4);

function report(rows: readonly Sums[], rotation: RotationData): void {
  const all = total(rows);
  const at = (k: string): number => all[k] ?? 0;
  for (const mode of MODES) {
    console.log(`\nOn-field counts on run and pass snaps, rotation ${mode} (share of snaps with 0, 1, 2, ... men)`);
    for (const p of ROTATING_POSITIONS) {
      const counts = Array.from({ length: MOST }, (_, i) => at(`${mode}.count.${p}.${i}`));
      const snaps = counts.reduce((a, b) => a + b, 0);
      console.log(`  "${p}": [${counts.map((c) => n4(c / snaps)).join(", ")}]  mean ${n4(counts.reduce((a, c, i) => a + c * i, 0) / snaps)}`);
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
  console.log("\nLevel of play: points rotation takes off each rating's mean on the field, then what is left after the file's level");
  for (const p of ROTATING_POSITIONS) console.log(`  ${p}: ${ratingNames(p).map((r) => `${r} ${lost(all, p, r).toFixed(2)} ${(lost(all, p, r) - (rotation.play.level[p][r] as number)).toFixed(2)}`).join("  ")}`);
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

/** The franchise data, with every `level` at 0 when asked. */
function bundle(noLevel: boolean): FranchiseData {
  const data = loadFranchise();
  if (!noLevel || data.rosterPlay === undefined) return data;
  const level = Object.fromEntries(ROTATING_POSITIONS.map((p) => [p, Object.fromEntries(ratingNames(p).map((r) => [r, 0]))])) as unknown as RosterPlayConfig["level"];
  return { ...data, rosterPlay: { ...data.rosterPlay, level } };
}

async function main(): Promise<void> {
  const arg = (name: string, fallback: number): number => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : Number(process.argv[i + 1]);
  };
  const [from, count, jobs] = [arg("from", 100001), arg("count", 8), arg("jobs", 4)];
  const at = process.argv.indexOf("--mode");
  const mode = at < 0 ? "report" : process.argv[at + 1];
  if (mode !== "report" && mode !== "measure" && mode !== "time") throw new Error(`--mode is report, measure or time, got ${String(mode)}`);
  if (mode === "time") return time(loadFranchise(), from);
  const seeds = Array.from({ length: count }, (_, i) => from + i);
  const noLevel = process.argv.includes("--no-level");
  const rows: Sums[] = [];
  await Promise.all(
    Array.from({ length: Math.min(jobs, count) }, (_, j) =>
      new Promise<void>((resolve, reject) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { rotation: seeds.filter((_s, i) => i % jobs === j), noLevel } });
        w.on("message", (m: { seed: number; sums: Sums }) => (rows[m.seed - from] = m.sums));
        w.on("error", reject);
        w.on("exit", () => resolve());
      }),
    ),
  );
  console.log(`Franchise seeds ${from} to ${from + count - 1}, ${rows.length} leagues, 272 games each way${noLevel ? ", level 0" : ""}`);
  if (mode === "measure") console.log(measured(rows, loadFranchise().overallWeights));
  else report(rows, must(rotationData(bundle(noLevel)), "rotationData"));
}

if (isMainThread) await main();
else {
  const job = workerData as { rotation: number[]; noLevel: boolean };
  const data = bundle(job.noLevel);
  for (const seed of job.rotation) parentPort?.postMessage({ seed, sums: measure(data, seed) });
}
