// What injuries do over drafted leagues (M5 milestone C, docs/specs/m5-rosters-systems.md). Simulated
// leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/injuries.ts [--mode report|time] [--from 100001] [--count 20] [--jobs 4]
//
// Each franchise is drafted all-AI, then plays its season to the champion with rotation and injuries
// on, and the same regular-season games with every M5 switch off, standouts on. Seeds 100001 and up only.
//
// report (the default): injuries per 1,000 run and pass snaps and the same-game return by position
// against injury-rates.json (C1); injuries and notices per game; players out per team by week; how
// often a man plays hurt; first quarterbacks lost; the league's figures on against off, each with its
// SE over franchises; and the level of play, each rating's mean on the field off less on, beside
// roster-play.json's `level` (a report for milestone E). It stops on a man on the field who is out,
// and on stored injuries that differ from the ones the record gives.
// time: one process, one season, whole 16-game weeks, all off, rotation, and rotation with injuries in turn.

import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import type { Player, Position } from "../../packages/shared/src/engine";
import { INJURY_POSITIONS, ROTATING_POSITIONS } from "../../packages/shared/src/franchise";
import type { FranchiseData, FranchiseState, RosterSettings } from "../../packages/shared/src/franchise";
import { createFranchise, gameAvailability, gameInjuryNotices, gameSetup, injuryData, mostGames, openRound, openWeek, playFranchiseGame, playoffKit, runDraft, setAutoDraft, simFranchiseWeek, stateKit, storedInjuries, teamDepth, teamHurt } from "../../packages/sim/src/franchise/index";
import { snapField } from "../../packages/sim/src/franchise/snaps";
import type { GameRecord } from "../../packages/sim/src/loop/play";
import { loadFranchise } from "./data";
import { add, figures, overWorkers, printFigures, ratingAt, ratingNames, total } from "./figures";
import type { Mode, Sums } from "./figures";
import { must, USER_TEAM } from "./season";

const ON: RosterSettings = { depth: true, rotation: true, injuries: true };

function drafted(data: FranchiseData, seed: number): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, roster: ON, training: false }), `seed ${seed}`);
  return must(runDraft(must(setAutoDraft(made, true), "auto"), data), "draft").state;
}

function switched(state: FranchiseState, roster: RosterSettings | null): FranchiseState {
  const { roster: _roster, ...settings } = state.settings;
  void _roster;
  return { ...state, settings: roster === null ? settings : { ...settings, roster } };
}

/** The mean card rating of each position's men on the field, as the engine's rating effects read a unit. */
function units(s: Sums, record: GameRecord, cards: ReadonlyMap<string, Player>, mode: Mode): void {
  for (const e of record.events) {
    const field = snapField(e);
    if (field === null) continue;
    for (const side of [field.offense, field.defense]) {
      for (const p of ROTATING_POSITIONS) {
        const ids = side[p] ?? [];
        if (ids.length === 0) continue;
        add(s, `${mode}.unitN.${p}`, 1);
        for (const r of ratingNames(p)) add(s, `${mode}.unit.${p}.${r}`, ids.reduce((sum, id) => sum + ratingAt(cards.get(id) as Player, r), 0) / ids.length);
      }
    }
  }
}

function measure(data: FranchiseData, seed: number): Sums {
  const s: Sums = {};
  const injuries = must(injuryData(data), "injuryData");
  const on = drafted(data, seed);
  const off = switched(on, null);
  const kit = stateKit(on, data);
  const records = new Map<string, string>();
  let state = on;
  while (state.phase !== "complete") {
    const regular = state.phase === "regularSeason";
    const [week, round] = [openWeek(state), openRound(state)];
    const games = regular ? state.season.schedule.filter((g) => g.week === week) : state.season.playoffs.games.filter((g) => g.round === round);
    for (const g of games) {
      const setup = gameSetup(state, data, g, regular ? "regularSeason" : "postseason");
      const gameKit = regular ? kit : playoffKit(data, kit, g as (typeof state.season.playoffs.games)[number]);
      const record = playFranchiseGame(state, data, setup, gameKit);
      const cards = new Map([...setup.home.pool.players, ...setup.away.pool.players].map((p) => [p.id, p]));
      add(s, "games", 1);
      if (regular) {
        const plain = playFranchiseGame(off, data, setup, gameKit);
        figures(s, plain, data, "off");
        figures(s, record, data, "on");
        units(s, plain, cards, "off");
        units(s, record, cards, "on");
      }
      const notices = must(gameInjuryNotices(state, data, setup, gameKit, record), "notices");
      add(s, "notices", notices.length);
      const where = new Map(notices.filter((n) => n.kind === "hurt").map((n) => [`${n.play} ${n.left?.playerId}`, n.position]));
      const who = gameAvailability(state, data, injuries, setup);
      const played = new Map<string, number>();
      const hurtMen = new Set<string>();
      record.events.forEach((e, i) => {
        // Seen again is on any later play, kicks included, as pipeline/roster.py counts it.
        const seen = e.t === "play" ? (e.play.detail?.["onField"] as ReturnType<typeof snapField> | undefined) : undefined;
        for (const side of [seen?.offense, seen?.defense]) for (const ids of Object.values(side ?? {})) for (const id of ids ?? []) played.set(id, i);
        const field = snapField(e);
        if (field === null) return;
        const now = who({ events: record.events.slice(0, i) });
        for (const side of [field.offense, field.defense]) {
          for (const [p, ids] of Object.entries(side) as [Position, readonly string[]][]) {
            for (const id of ids) {
              if (now.out.has(id)) throw new Error(`seed ${seed} ${g.id} event ${i}: ${id} is out and on the field`);
              add(s, `snaps.${p}`, 1);
              if (now.playsHurt.has(id)) {
                hurtMen.add(id);
                add(s, `hurtSnaps.${p}`, 1);
              }
            }
          }
        }
      });
      for (const [key, p] of where) {
        const [play, id] = key.split(" ") as [string, string];
        add(s, `hurt.${p}`, 1);
        if ((played.get(id) as number) > Number(play)) add(s, `again.${p}`, 1);
      }
      for (const n of notices) if (n.kind === "back") add(s, `back.${n.position}`, 1);
      const named = [g.home, g.away].flatMap((t) => must(teamHurt(state, data, t), "teamHurt").filter((h) => h.playsHurt));
      if (regular) {
        add(s, "teamGames", 2);
        add(s, "namedHurt", named.length);
        for (const h of named) add(s, `namedHurt.${h.position}`, 1);
        add(s, "snappedHurt", hurtMen.size);
        for (const id of hurtMen) add(s, `snappedHurt.${(cards.get(id) as Player).position}`, 1);
        for (const t of [g.home, g.away]) {
          const hurt = must(teamHurt(state, data, t), "teamHurt");
          const qb1 = teamDepth(state, data, t).QB.order[0];
          if (hurt.some((h) => h.playerId === qb1)) add(s, "qb1Out", 1);
          else if (notices.some((n) => n.kind === "hurt" && n.left?.playerId === qb1)) add(s, "qb1Left", 1);
          add(s, `out.${g.week}`, hurt.filter((h) => !h.playsHurt).length);
          add(s, `outN.${g.week}`, 1);
        }
      }
      const kept = storedInjuries(state, data, g, setup, record);
      add(s, "stored", kept.length);
      records.set(g.id, JSON.stringify(kept));
    }
    const next = must(simFranchiseWeek(state, data, { includeUser: true }), "week");
    if (next.failed !== null) throw new Error(`seed ${seed}: ${next.failed.gameId} ${next.failed.message}`);
    state = next.state;
    for (const g of games) {
      const got = JSON.stringify((state.injuries ?? []).filter((x) => x.gameId === g.id));
      if (got !== records.get(g.id)) throw new Error(`seed ${seed} ${g.id}: stored ${got}, the record gives ${String(records.get(g.id))}`);
    }
  }
  for (const x of state.injuries ?? []) add(s, x.gamesOut === mostGames(data) ? "season" : "shorter", 1);
  return s;
}

function report(rows: readonly Sums[], data: FranchiseData): void {
  const all = total(rows);
  const at = (k: string): number => all[k] ?? 0;
  const { rates, play } = must(injuryData(data), "injuryData");
  console.log("\nC1: injuries per 1,000 player-snaps, got / fitted (events); same-game return: on the field again / able to play again / fitted");
  const sum = { hurt: 0, snaps: 0, again: 0, back: 0, expected: 0 };
  for (const p of INJURY_POSITIONS) {
    const [hurt, snaps] = [at(`hurt.${p}`), at(`snaps.${p}`)];
    const fitted = rates.positions[p];
    const got = (1000 * hurt) / snaps;
    sum.hurt += hurt;
    sum.snaps += snaps;
    sum.again += at(`again.${p}`);
    sum.back += at(`back.${p}`);
    sum.expected += hurt * fitted.sameGameReturnShare;
    console.log(`  ${p}: ${got.toFixed(3)} / ${fitted.injuriesPer1000Snaps.toFixed(3)} (${hurt}) ${(100 * (got / fitted.injuriesPer1000Snaps - 1)).toFixed(1)}%   ${(at(`again.${p}`) / hurt).toFixed(3)} / ${(at(`back.${p}`) / hurt).toFixed(3)} / ${fitted.sameGameReturnShare.toFixed(3)}`);
  }
  console.log(`  all: ${((1000 * sum.hurt) / sum.snaps).toFixed(3)} (${sum.hurt})   ${(sum.again / sum.hurt).toFixed(3)} / ${(sum.back / sum.hurt).toFixed(3)} / ${(sum.expected / sum.hurt).toFixed(3)}; K and P hurt: ${at("hurt.K") + at("hurt.P")}`);
  const teamGames = 2 * at("games");
  console.log(`  per team-game: ${(sum.hurt / teamGames).toFixed(3)} injuries, ${(sum.snaps / teamGames / 11).toFixed(1)} run and pass snaps on offense and defense together, ${(at("stored") / teamGames).toFixed(3)} that cost a later game (${((100 * at("season")) / at("stored")).toFixed(0)}% of those for the season); notices per game ${(at("notices") / at("games")).toFixed(2)}`);
  const weeks = Array.from({ length: data.schedule.weeks }, (_, i) => i + 1);
  console.log(`\nPlayers out per team, by week: ${weeks.map((w) => (at(`out.${w}`) / at(`outN.${w}`)).toFixed(1)).join(" ")}`);
  const seasons = 32 * rows.length;
  const byPosition = (key: string): string => INJURY_POSITIONS.filter((p) => at(`${key}.${p}`) > 0).map((p) => `${p} ${(at(`${key}.${p}`) / seasons).toFixed(2)}`).join(", ");
  console.log(`Player-games per team-season (regular season): named to play hurt ${(at("namedHurt") / seasons).toFixed(2)} (${byPosition("namedHurt")}); with a run or pass snap while hurt ${(at("snappedHurt") / seasons).toFixed(2)} (${byPosition("snappedHurt")})`);
  console.log(`First quarterback, per team-season: ${(at("qb1Out") / seasons).toFixed(2)} games out, ${(at("qb1Left") / seasons).toFixed(2)} games hurt in`);
  printFigures(rows);
  console.log("\nLevel of play: points taken off each rating's mean on the field (roster-play.json's level)");
  const mean = (mode: Mode, p: Position, r: string): number => at(`${mode}.unit.${p}.${r}`) / at(`${mode}.unitN.${p}`);
  for (const p of ROTATING_POSITIONS) console.log(`  ${p}: ${ratingNames(p).filter((r) => data.overallWeights[p]?.[r] !== undefined).map((r) => `${r} ${(mean("off", p, r) - mean("on", p, r)).toFixed(2)} (${(play.level[p][r] as number).toFixed(2)})`).join("  ")}`);
}

function time(data: FranchiseData, seed: number): void {
  const start = drafted(data, seed);
  const modes = { "all off": null, rotation: { ...ON, injuries: false }, "rotation and injuries": ON } as const;
  const names = Object.keys(modes) as (keyof typeof modes)[];
  const states = Object.fromEntries(names.map((n) => [n, switched(start, modes[n])])) as Record<keyof typeof modes, FranchiseState>;
  const ms = Object.fromEntries(names.map((n) => [n, [] as number[]])) as Record<keyof typeof modes, number[]>;
  for (let week = 1; week <= data.schedule.weeks; week++) {
    for (let k = 0; k < names.length; k++) {
      const n = names[(week + k) % names.length] as keyof typeof modes;
      const t0 = performance.now();
      const run = must(simFranchiseWeek(states[n], data, { includeUser: true }), `week ${week}`);
      const spent = performance.now() - t0;
      states[n] = run.state;
      // Week 1 warms the code up.
      if (week > 1 && run.played.length === 16) ms[n].push(spent);
    }
  }
  for (const n of names) console.log(`${n}: ${(ms[n].reduce((a, b) => a + b, 0) / ms[n].length / 16).toFixed(1)} ms a game, slowest 16-game week ${Math.max(...ms[n]).toFixed(0)} ms (${ms[n].length} weeks)`);
}

async function main(): Promise<void> {
  const arg = (name: string, fallback: number): number => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : Number(process.argv[i + 1]);
  };
  const [from, count, jobs] = [arg("from", 100001), arg("count", 20), arg("jobs", 4)];
  const at = process.argv.indexOf("--mode");
  const mode = at < 0 ? "report" : process.argv[at + 1];
  if (mode !== "report" && mode !== "time") throw new Error(`--mode is report or time, got ${String(mode)}`);
  const data = loadFranchise();
  if (mode === "time") return time(data, from);
  const rows = await overWorkers(fileURLToPath(import.meta.url), Array.from({ length: count }, (_, i) => from + i), jobs);
  console.log(`Franchise seeds ${from} to ${from + count - 1}, ${rows.length} leagues to the champion, rotation and injuries on; the league's figures against all off over the regular season`);
  report(rows, data);
}

if (isMainThread) await main();
else {
  const data = loadFranchise();
  for (const seed of (workerData as { seeds: number[] }).seeds) parentPort?.postMessage({ seed, sums: measure(data, seed) });
}
