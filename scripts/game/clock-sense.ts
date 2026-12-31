// AI coach clock sense, milestone 0 (docs/specs/m2-ai-coach-clock.md): the sim side of the counts
// behind the clock rules, on average coach v average coach games. `measureItems` mirrors
// measure_items in pipeline/game/clock_sense.py line by line; see its docstring for the
// definitions. Changes no table, config or sim code.
//
//   node --import ./scripts/engine/register.mjs scripts/game/clock-sense.ts [--show]
//
// Plays league seeds 2026 and 1-9, game seeds 1-1000 (about 4 minutes) and writes
// data/game/clock-sense.sim.json: the counts of all 10,000 games, of the first 4,000 (league seeds
// 2026, 1, 2, 3), and the first games behind the counts a rule would change. `--show` prints the
// rows of both sides instead (docs/CLOCK_REPORT.md).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RuleSet } from "../../packages/shared/src/types";
import { kickStands, playStands } from "../../packages/sim/src/loop/box";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame, type GameEvent } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { renderRows, type ClockSenseReal, type ClockSenseSim } from "./clock-sense-rows";
import { REPO, loadGameData } from "./data";

export const SIM_FILE = "data/game/clock-sense.sim.json";
export const REAL_FILE = "data/game/clock-sense.real.json";
export const LEAGUE_SEEDS: readonly number[] = [2026, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const SMALL_LEAGUES = 4;
export const GAMES_PER_LEAGUE = 1000;
const FIXTURES = 5;
const RANGE = 42;
const PLAY_CLOCK = 40;

type PlayEvent = Extract<GameEvent, { t: "play" }>;
type Call = "runPass" | "punt" | "fieldGoal" | "kneel" | "spike";
const CALLS: Readonly<Record<string, Call>> = { run: "runPass", pass: "runPass", sack: "runPass", scramble: "runPass", punt: "punt", fieldGoal: "fieldGoal", kneel: "kneel", spike: "spike" };

export interface Snap {
  readonly t: "snap";
  readonly q: number;
  readonly team: string;
  readonly clock: number;
  readonly d: number;
  readonly yl: number;
  readonly down: number;
  readonly call: Call;
  readonly own: number;
  readonly wiped: boolean;
  readonly endYl: number;
  readonly lost: boolean;
  readonly running: boolean;
  readonly endedBy: "play" | "runoff" | "other";
}
export type Item = Snap | { readonly t: "timeout"; readonly q: number; readonly team: string } | { readonly t: "break"; readonly q: number };

/** What used up the clock after event `i`, when no snap follows it in its period. */
function endedBy(ev: readonly GameEvent[], i: number): Snap["endedBy"] {
  const e = ev[i] as PlayEvent;
  const q = e.before.period;
  if (e.after.clock === 0 || e.after.period !== q || e.after.phase === "final") return "play";
  for (const x of ev.slice(i + 1)) {
    if (x.t === "endPeriod") break;
    if (x.t === "runoff" && (x.after.clock === 0 || x.after.period !== q)) return "runoff";
  }
  return "other";
}

/** One game's events as the items the measures count (pipeline/game/clock_sense.py items_of). */
export function itemsOf(ev: readonly GameEvent[], rules: RuleSet): Item[] {
  const out: Item[] = [];
  ev.forEach((e, i) => {
    if (e.t === "timeout") out.push({ t: "timeout", q: e.before.period, team: e.team });
    if (e.t !== "play") return;
    const { before: b, after: a, play } = e;
    if (b.phase !== "scrimmage") {
      out.push({ t: "break", q: b.period });
      return;
    }
    const call = CALLS[play.kind];
    if (call === undefined) return; // a pre-snap foul
    const off = b.possession;
    const kept = a.phase === "scrimmage" && a.possession === off;
    const end = "end" in play ? play.end : undefined;
    const spot = kept ? a.spot : end?.possession === "offense" ? end.spot : b.spot;
    out.push({
      t: "snap", q: b.period, team: off, clock: b.clock, d: b.score[off] - b.score[off === "home" ? "away" : "home"], yl: 100 - b.spot, down: b.down, call,
      own: b.timeouts[off],
      wiped: !(call === "punt" || call === "fieldGoal" ? kickStands(e, rules) : playStands(e, rules)),
      endYl: 100 - spot,
      lost: end !== undefined && (end.possession !== "offense" || end.spot >= 100 || end.spot <= 0),
      running: kept && a.clockRunning && (call === "runPass" || call === "kneel"),
      endedBy: endedBy(ev, i),
    });
  });
  return out;
}

const periodOf = (q: number): "q4" | "ot" | null => (q === 4 ? "q4" : q > 4 ? "ot" : null);
const closeOf = (d: number): "tied" | "trail1to3" | null => (d === 0 ? "tied" : d >= -3 && d < 0 ? "trail1to3" : null);
const thenOf = (n: Snap | null): string => (n === null ? "noMoreSnap" : n.call === "fieldGoal" ? "thenFieldGoal" : n.call === "kneel" ? "thenKneel" : "thenOther");

/** Adds one game's counts through `add`. Mirror of measure_items in pipeline/game/clock_sense.py. */
export function measureItems(items: readonly Item[], add: (key: string) => void): void {
  add("games");
  items.forEach((s, i) => {
    if (s.t !== "snap") return;
    // What follows: the timeouts in the dead ball after the snap, and this offense's next snap.
    let nxt: Snap | null = null; // the same offense's next snap
    let spot: number | null = null; // where the ball next lay for it, wiped-out plays included
    let ended = false; // something else came next (other offense, kick, new period)
    let first: "own" | "other" | null = null; // the first timeout called
    let ownTimeout = false;
    for (const x of items.slice(i + 1)) {
      if (x.q !== s.q || x.t === "break") {
        ended = x.q === s.q;
        break;
      }
      if (x.t === "timeout") {
        if (spot !== null) continue; // after a wiped-out play it belongs to a later dead ball
        ownTimeout ||= x.team === s.team;
        first ??= x.team === s.team ? "own" : "other";
        continue;
      }
      if (x.team !== s.team) {
        ended = true;
        break;
      }
      spot ??= x.yl;
      if (x.wiped) continue;
      nxt = x;
      break;
    }
    const p = periodOf(s.q);
    const close = closeOf(s.d);
    const call = s.call;
    const pre = s.wiped ? "wiped." : "";
    if (p !== null && close !== null && s.clock <= 8 && s.yl <= 51) {
      const reach = s.yl <= 40 ? "y40" : s.yl <= RANGE ? "y41to42" : "y43to51";
      add(`${pre}kick.${p}.${s.clock <= 4 ? "le4" : "5to8"}.${reach}.${close}.${call}`);
    }
    if (s.q === 2 && s.yl <= RANGE) {
      add(`${pre}q2Range.snaps`);
      if (s.clock <= 60) add(`${pre}q2Range.final60.snaps`);
      if (call === "kneel") add(`${pre}q2Range.kneels`);
      if (s.clock <= 4) add(`${pre}q2End.${s.yl <= 2 ? "y1to2" : s.yl <= 10 ? "y3to10" : "y11to42"}.${s.d === 0 ? "tied" : s.d > 0 ? "ahead" : "behind"}.${call}`);
    }
    if (p !== null && s.down === 4 && s.d >= 1 && s.d <= 8 && s.clock > 10) {
      add(`${pre}lead4th.${p}.snaps`);
      if (call === "kneel") add(`${pre}lead4th.${p}.kneels`);
    }
    const to = s.own === 0 ? "TO0" : "TO1";
    if (p !== null && close !== null && s.yl <= RANGE) {
      const state = s.d < 0 ? `trailRange.${p}.d${-s.d}.${to}` : `tiedRange.${p}`;
      if (s.d < 0) add(`${pre}${state}.snaps`);
      if (call === "kneel") add(`${pre}${state}.kneel.${thenOf(nxt)}`);
    }
    if (s.wiped) return;
    if (s.q === 2 && call === "kneel") {
      add("q2Kneel.kneels");
      if (nxt !== null) add("q2Kneel.again");
      if (ownTimeout) add("q2Kneel.ownTimeout");
      if (s.yl > RANGE && s.clock > 20) add("q2Far.kneelsOver20");
    }
    if (s.q === 4 && s.d > 0 && call === "kneel") {
      add("leadKneel.kneels");
      if (ownTimeout) add(`leadKneel.ownTimeout.down${s.down}.${nxt?.call ?? "noMoreSnap"}`);
    }
    if (p === null || close === null || call === "punt" || call === "fieldGoal") return;
    const end = spot ?? s.endYl;
    if (s.lost || end <= 0 || end > RANGE) return;
    const expired = nxt === null && !ended;
    if (p === "q4" && expired && !items.slice(i + 1).some((x) => x.t === "snap" && x.q === s.q && x.wiped && x.call === "fieldGoal")) {
      add(`noKick.${close}.${to}.${s.endedBy}.${call}`);
    }
    if (s.d === 0 && s.own > 0 && s.clock <= PLAY_CLOCK && s.running && !ended) {
      if (first !== null) add(`tiedDeadBall.${p}.${first}Timeout`);
      else if (spot !== null) add(`tiedDeadBall.${p}.snap`);
      else if (s.endedBy === "runoff") add(`tiedDeadBall.${p}.expired`);
    }
  });
}

/** The counts whose first games are kept as fixtures: what each rule would change. */
const FIXTURE_KEYS: readonly (readonly [string, RegExp])[] = [
  ["R1", /^kick\.q4\.le4\.y40\..*\.(runPass|kneel|punt|spike)$/],
  ["R2", /^tiedDeadBall\.q4\.expired$/],
  ["R3", /^q2Kneel\.ownTimeout$/],
  ["R4", /^q2Range\.kneels$/],
  ["R5", /^lead4th\..*\.kneels$/],
  ["R6", /^trailRange\.q4\..*\.TO0\.kneel\.(thenOther|noMoreSnap)$/],
];

export function simClockSense(leagueSeeds: readonly number[] = LEAGUE_SEEDS, gamesPerLeague = GAMES_PER_LEAGUE): ClockSenseSim {
  const data = loadGameData();
  const kit = prepareGame(data);
  const coach = averageCoachFor(data);
  const all = new Map<string, number>();
  const small = new Map<string, number>();
  const fixtures: Record<string, string[]> = Object.fromEntries(FIXTURE_KEYS.map(([id]) => [id, []]));
  leagueSeeds.forEach((league, l) => {
    const { teams } = leagueFromSeed(data, league);
    for (let seed = 1; seed <= gamesPerLeague; seed++) {
      const game = playGame(setupGame(teams, league, seed, () => coach, "regularSeason"), kit, Rng.fromSeed(seed));
      const ref = `${league}/${seed}`;
      measureItems(itemsOf(game.events, data.engine.rules), (key) => {
        all.set(key, (all.get(key) ?? 0) + 1);
        if (l < SMALL_LEAGUES) small.set(key, (small.get(key) ?? 0) + 1);
        for (const [id, rx] of FIXTURE_KEYS) {
          const refs = fixtures[id] as string[];
          if (refs.length < FIXTURES && rx.test(key) && !refs.includes(ref)) refs.push(ref);
        }
      });
    }
  });
  const sorted = (m: Map<string, number>): Record<string, number> => Object.fromEntries([...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { generated: true, leagueSeeds: [...leagueSeeds], gamesPerLeague, counts: sorted(all), counts4k: sorted(small), fixtures };
}

export function readSides(): { sim: ClockSenseSim; real: ClockSenseReal } {
  const read = <T>(f: string): T => JSON.parse(readFileSync(join(REPO, f), "utf8")) as T;
  return { sim: read<ClockSenseSim>(SIM_FILE), real: read<ClockSenseReal>(REAL_FILE) };
}

if (import.meta.main) {
  if (process.argv.includes("--show")) {
    const { sim, real } = readSides();
    process.stdout.write(renderRows(sim, real));
  } else {
    const out = simClockSense();
    writeFileSync(join(REPO, SIM_FILE), JSON.stringify(out, null, 1) + "\n");
    process.stdout.write(`wrote ${SIM_FILE} (${out.counts["games"]} games)\n`);
  }
}
