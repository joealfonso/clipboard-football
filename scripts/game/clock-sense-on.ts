// AI coach clock sense, milestone 1 (docs/specs/m2-ai-coach-clock.md): plays the same games with
// the layer off and on (scripts/game/clock-sense-layer.ts) and compares them. Four sets of games:
//   counts    the clock counts' 10,000 games (scripts/game/clock-sense.ts), for C8
//   insample  the in-sample calibration's 10 leagues x 1,000 games (scripts/game/metrics.ts
//             runSeeds), for C9 and the step 5c and 5d checks (C10)
//   overtime  the checks' postseason soak, league 4242, game seeds 1-10,000 (C10)
//   soak      the calibration's 1,000 postseason games (C11). The state machine checks its
//             invariants after every input and throws, so a violation shows as a game with no record
// In every set a game with no reported change must be byte-identical to the same game with the
// layer off (C2), and the first games of each unit are played twice with it on (C3).
//
//   node --import ./scripts/engine/register.mjs scripts/game/clock-sense-on.ts --part 1/4 --out <dir> [--coach-styles]
//   node --import ./scripts/engine/register.mjs scripts/game/clock-sense-on.ts --merge <dir> [--write]
//   node --import ./scripts/engine/register.mjs scripts/game/clock-sense-on.ts --show
//
// Run every part (one process each, about 9 minutes on 4 cores), then merge. --merge prints the
// tables of docs/CLOCK_REPORT.md; --write also writes data/game/clock-sense.layer.json, which
// --show prints. Never touches the calibration, checks or clock-sense summaries, and never reads
// the holdout.
//
// --coach-styles plays both sides with every team's own coordinators calling, as the app does: off is
// then the styled coach alone, on the same coach with clock sense over him. --merge says so and writes no file.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GameData } from "../../packages/shared/src/types";
import type { GameType } from "../../packages/sim/src/game/types";
import { boxScore } from "../../packages/sim/src/loop/box";
import { styledCoaches, withStyles } from "../../packages/sim/src/coach/styled";
import type { CoachPolicies } from "../../packages/sim/src/loop/coach";
import { leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame, type GameKit, type GameRecord } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { loadStaffConfig } from "../recommend/data";
import { rows as calibrationRows, type ActualMetric, type Tolerances } from "./calibrate";
import { REAL_FILE as REAL_5C, measureChecks, measureMargins } from "./checks5c";
import { evaluate } from "./checks5c-rules";
import { REAL_FILE as REAL_5D, measure5d } from "./checks5d";
import { evaluate5d } from "./checks5d-rules";
import { GAMES_PER_LEAGUE, LEAGUE_SEEDS, SMALL_LEAGUES, itemsOf, measureItems, readSides } from "./clock-sense";
import { clockSenseCoaches, loadClockSense } from "./clock-sense-layer";
import { ROWS, type Counts } from "./clock-sense-rows";
import { REPO, loadGameData } from "./data";
import { Acc, addDiagnostics, addGame, digest, runSeeds, type Metrics } from "./metrics";

export const LAYER_FILE = "data/game/clock-sense.layer.json";
const OVERTIME_LEAGUE = 4242;
const OVERTIME_GAMES = 10_000;
const SOAK_GAMES = 1000;
const REPEATS = 50;

type SetName = "counts" | "insample" | "overtime" | "soak";
interface Unit {
  readonly set: SetName;
  /** League index, or the thousand of the overtime soak. */
  readonly index: number;
}
const MODES = ["off", "on"] as const;
type Mode = (typeof MODES)[number];
type Tally = Record<string, number>;

interface Side {
  readonly metrics: Metrics;
  readonly clock: Tally;
  readonly checks5c: Tally;
  readonly checks5d: Tally;
  readonly run: Tally;
  ms: number;
}
interface UnitResult extends Unit {
  /** Absent in parts from before the option: off. */
  readonly coachStyles?: boolean;
  readonly leagueSeed: number;
  readonly games: number;
  /** Changes the layer reported, by rule. */
  readonly changes: Tally;
  readonly changedGames: number;
  /** Games with no reported change that differ from the layer-off game. */
  readonly unreported: readonly string[];
  readonly repeatDiffs: readonly string[];
  readonly sides: Readonly<Record<Mode, Side>>;
  readonly problems: readonly string[];
}

const bump = (t: Tally, k: string, v = 1): void => {
  t[k] = (t[k] ?? 0) + v;
};
/** A counts map as the measures want it, writing through to a plain object. */
const asMap = (t: Tally): Map<string, number> => {
  const m = new Map(Object.entries(t));
  const set = m.set.bind(m);
  m.set = (k, v) => {
    t[k] = v;
    return set(k, v);
  };
  return m;
};

function runUnit(unit: Unit, data: GameData, kit: GameKit, coachStyles: boolean): UnitResult {
  const { set, index } = unit;
  const lg = data.config.league;
  let leagueSeed: number;
  let seeds: number[];
  const upTo = (n: number, from = 1): number[] => Array.from({ length: n }, (_, i) => from + i);
  if (set === "counts") {
    leagueSeed = LEAGUE_SEEDS[index] as number;
    seeds = upTo(GAMES_PER_LEAGUE);
  } else if (set === "overtime") {
    leagueSeed = OVERTIME_LEAGUE;
    seeds = upTo(1000, index * 1000 + 1);
  } else {
    const s = set === "insample" ? runSeeds(lg.calibrationSeed, lg.leagues, lg.gamesPerLeague) : runSeeds(lg.calibrationSeed + 1, 1, SOAK_GAMES);
    leagueSeed = s.leagueSeeds[index] as number;
    seeds = s.games(data, index);
  }
  const gameType: GameType = set === "counts" || set === "insample" ? "regularSeason" : "postseason";
  const { teams } = leagueFromSeed(data, leagueSeed);
  const sense = loadClockSense();
  const staff = withStyles(loadStaffConfig(), coachStyles);
  const own = (t: { readonly name: string }) => (game: GameData): CoachPolicies => styledCoaches({ game, staff }, leagueSeed)(t);
  const plain = new Map(teams.map((t) => [t.name, own(t)(data)]));
  let reported = 0;
  const changes: Tally = {};
  const layered = clockSenseCoaches(data, sense, (c) => {
    reported++;
    bump(changes, c.rule);
  }, own);
  const quiet = clockSenseCoaches(data, sense, undefined, own);
  const side = (): Side => ({ metrics: new Map(), clock: {}, checks5c: {}, checks5d: {}, run: {}, ms: 0 });
  const sides = { off: side(), on: side() };
  const c5 = { off: asMap(sides.off.checks5c), on: asMap(sides.on.checks5c) };
  const d5 = { off: asMap(sides.off.checks5d), on: asMap(sides.on.checks5d) };
  const unreported: string[] = [];
  const repeatDiffs: string[] = [];
  const problems: string[] = [];
  let changedGames = 0;

  seeds.forEach((seed, i) => {
    const digests: Record<Mode, string | null> = { off: null, on: null };
    reported = 0;
    for (const mode of MODES) {
      const out = sides[mode];
      const t0 = performance.now();
      let g: GameRecord;
      try {
        g = playGame(setupGame(teams, leagueSeed, seed, mode === "on" ? layered : (t) => plain.get(t.name) as CoachPolicies, gameType), kit, Rng.fromSeed(seed));
      } catch (e) {
        bump(out.run, "noRecord");
        problems.push(`${mode} ${leagueSeed}/${seed}: ${(e as Error).message}`);
        continue;
      }
      out.ms += performance.now() - t0;
      digests[mode] = digest(g);
      bump(out.run, "games");
      if (g.final.result === null || g.final.result.winner === null) bump(out.run, "ties");
      if (g.final.phase !== "final" || g.final.result === null) problems.push(`${mode} ${leagueSeed}/${seed}: did not end`);
      if (g.events.some((e) => e.t === "timeout" && e.left < 0)) problems.push(`${mode} ${leagueSeed}/${seed}: timeouts below 0`);
      if (set === "counts") measureItems(itemsOf(g.events, data.engine.rules), (k) => bump(out.clock, k));
      if (set === "insample") {
        const box = boxScore(g, data.engine.rules);
        addGame(out.metrics, box);
        addDiagnostics(out.metrics, g);
        measureChecks(g, data, c5[mode]);
        measureMargins(g, c5[mode]);
        measure5d(g, d5[mode]);
      }
      if (set === "overtime") measure5d(g, d5[mode]);
    }
    if (reported > 0) changedGames++;
    else if (digests.on !== digests.off) unreported.push(`${leagueSeed}/${seed}`);
    if (i < REPEATS && digests.on !== digest(playGame(setupGame(teams, leagueSeed, seed, quiet, gameType), kit, Rng.fromSeed(seed)))) repeatDiffs.push(`${leagueSeed}/${seed}`);
  });
  return { set, index, coachStyles, leagueSeed, games: seeds.length, changes, changedGames, unreported, repeatDiffs, sides, problems };
}

function units(data: GameData): Unit[] {
  const of = (set: SetName, n: number): Unit[] => Array.from({ length: n }, (_, index) => ({ set, index }));
  return [...of("counts", LEAGUE_SEEDS.length), ...of("insample", data.config.league.leagues), ...of("overtime", OVERTIME_GAMES / 1000), ...of("soak", 1)];
}

// ---------------------------------------------------------------- merge

type StoredAcc = { readonly kind: Acc["kind"] } & Readonly<Record<"n" | "s" | "s2", number>>;
type StoredUnit = Omit<UnitResult, "sides"> & { readonly sides: Readonly<Record<Mode, Omit<Side, "metrics"> & { readonly metrics: Readonly<Record<string, StoredAcc>> }>> };

const store = (u: UnitResult): unknown => ({ ...u, sides: Object.fromEntries(MODES.map((m) => [m, { ...u.sides[m], metrics: Object.fromEntries(u.sides[m].metrics) }])) });

function addTally(into: Tally, from: Readonly<Tally>): Tally {
  for (const [k, v] of Object.entries(from)) bump(into, k, v);
  return into;
}
const sumOf = (ts: readonly Readonly<Tally>[]): Tally => {
  const t = ts.reduce<Tally>(addTally, {});
  return Object.fromEntries(Object.entries(t).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
};

/** The accumulators of several units as one (plain sums, so the order doesn't matter). */
function poolMetrics(parts: readonly Readonly<Record<string, StoredAcc>>[]): Metrics {
  const sums = new Map<string, { kind: Acc["kind"]; n: number; s: number; s2: number }>();
  for (const p of parts) {
    for (const [id, a] of Object.entries(p)) {
      const t = sums.get(id) ?? { kind: a.kind, n: 0, s: 0, s2: 0 };
      sums.set(id, { kind: a.kind, n: t.n + a.n, s: t.s + a.s, s2: t.s2 + a.s2 });
    }
  }
  return new Map([...sums].map(([id, a]) => [id, Object.assign(new Acc(a.kind), a)]));
}

const readJson = <T>(f: string): T => JSON.parse(readFileSync(join(REPO, f), "utf8")) as T;

/** One gated metric or check, off and on. `spread` is the lowest and highest of the ten leagues. */
export interface Compared {
  readonly id: string;
  readonly unit: string;
  readonly actual: number | null;
  readonly off: number;
  readonly on: number;
  readonly statusOff: string;
  readonly statusOn: string;
  readonly spreadOff: readonly [number, number] | null;
  readonly spreadOn: readonly [number, number] | null;
  /** On minus off, league by league on the same games: the mean and its standard error. */
  readonly change: { readonly mean: number; readonly se: number } | null;
  /** C9 and C10: a pass lost, or an accepted miss further from the real value. */
  readonly regressed: boolean;
}

export interface LayerSummary {
  readonly generated: true;
  readonly counts: { readonly off: Counts; readonly on: Counts; readonly off4k: Counts; readonly on4k: Counts };
  readonly calibration: readonly Compared[];
  readonly checks5c: readonly Compared[];
  readonly checks5d: readonly Compared[];
  readonly sets: Readonly<Record<string, { readonly games: number; readonly changedGames: number; readonly changes: Tally; readonly unreported: number; readonly repeated: number; readonly repeatDiffs: number; readonly problems: number; readonly off: Tally; readonly on: Tally }>>;
}

const span = (xs: readonly number[]): [number, number] => [Math.min(...xs), Math.max(...xs)];
/** The paired change over the leagues. */
export function pairedChange(off: readonly number[], on: readonly number[]): Compared["change"] {
  const d = on.map((v, i) => v - (off[i] as number));
  if (d.length < 2 || d.length !== off.length || d.some(Number.isNaN)) return null;
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const variance = d.reduce((a, b) => a + (b - mean) ** 2, 0) / (d.length - 1);
  return { mean, se: Math.sqrt(variance / d.length) };
}
const worse = (on: number, off: number, actual: number): boolean => Math.abs(on - actual) > Math.abs(off - actual) + 1e-9;

export function merge(all: readonly StoredUnit[]): LayerSummary {
  const of = (set: SetName): StoredUnit[] => all.filter((u) => u.set === set).sort((a, b) => a.index - b.index);
  const clock = of("counts");
  const inSample = of("insample");
  const overtime = of("overtime");

  const tol = readJson<Tolerances>("data/game/tolerances.json");
  const actual = readJson<{ inSample: { metrics: Record<string, ActualMetric> } }>("data/game/actuals.json").inSample.metrics;
  const pooled = (m: Mode): Metrics => poolMetrics(inSample.map((u) => u.sides[m].metrics));
  const byLeague = (m: Mode): Metrics[] => inSample.map((u) => poolMetrics([u.sides[m].metrics]));
  const table = (m: Mode) => calibrationRows(pooled(m), byLeague(m), actual, tol, "insample");
  const [tOff, tOn] = [table("off"), table("on")];
  const leagues = { off: byLeague("off"), on: byLeague("on") };
  const leagueRows = (m: Mode) => leagues[m].map((l) => calibrationRows(l, [l], actual, tol, "insample"));
  const [rOff, rOn] = [leagueRows("off"), leagueRows("on")];
  const calibration: Compared[] = tOff.map((o, i) => {
    const n = tOn[i] as (typeof tOn)[number];
    const regressed = (o.status === "pass" && n.status !== "pass") || (o.status === "accepted" && worse(n.predicted, o.predicted, o.actual));
    const ofRow = (ls: typeof rOff): number[] => ls.map((l) => (l[i] as (typeof l)[number]).predicted);
    return { id: o.id, unit: o.unit, actual: o.actual, off: o.predicted, on: n.predicted, statusOff: o.status, statusOn: n.status, spreadOff: o.spread, spreadOn: n.spread, change: pairedChange(ofRow(rOff), ofRow(rOn)), regressed };
  });
  // The accepted diagnostics (step 5b C3) are not in the gated table.
  const diag = [...new Set(tol.known_deviations.filter((d) => d.scope === "insample" && d.metric.startsWith("diag.")).map((d) => d.metric))];
  const totals = { off: pooled("off"), on: pooled("on") };
  for (const id of diag) {
    const v = (m: Metrics): number => m.get(id)?.value() ?? 0;
    const a = actual[id]?.value ?? null;
    const [off, on] = [v(totals.off), v(totals.on)];
    calibration.push({ id, unit: "rate", actual: a, off, on, statusOff: "accepted", statusOn: "accepted", spreadOff: span(leagues.off.map(v)), spreadOn: span(leagues.on.map(v)), change: pairedChange(leagues.off.map(v), leagues.on.map(v)), regressed: a !== null && worse(on, off, a) });
  }

  const ot = (m: Mode) => {
    const t = sumOf(overtime.map((u) => u.sides[m].run));
    const c = sumOf(overtime.map((u) => u.sides[m].checks5d));
    return { games: overtime.reduce((n, u) => n + u.games, 0), noRecord: t["noRecord"] ?? 0, ties: t["ties"] ?? 0, tries: c["try.otDown2.tries"] ?? 0, two: c["try.otDown2.two"] ?? 0 };
  };
  interface CheckLike { readonly id: string; readonly unit: string; readonly sim: number; readonly real: number | null; readonly pass: boolean; readonly gated?: boolean }
  const compare = (key: "checks5c" | "checks5d", acceptedFile: string, run: (counts: Tally, o: ReturnType<typeof ot> | null) => readonly CheckLike[]): Compared[] => {
    const accepted = new Set(readJson<{ accepted: { check: string; approved_by: string }[] }>(acceptedFile).accepted.filter((a) => a.approved_by === "Joseph").map((a) => a.check));
    const rowsOf = (m: Mode) => run(sumOf(inSample.map((u) => u.sides[m][key])), ot(m));
    const perLeague = (m: Mode) => inSample.map((u) => run(u.sides[m][key], null));
    const status = (r: CheckLike): string => (r.gated === false ? "not gated" : r.pass ? "pass" : accepted.has(r.id) ? "accepted" : "fail");
    const [off, on] = [rowsOf("off"), rowsOf("on")];
    const [lOff, lOn] = [perLeague("off"), perLeague("on")];
    return off.map((o, i) => {
      const n = on[i] as CheckLike;
      const sims = (ls: readonly (readonly CheckLike[])[]): number[] => ls.map((l) => (l[i] as CheckLike).sim);
      const spread = (ls: readonly (readonly CheckLike[])[]): [number, number] | null => {
        const xs = sims(ls);
        return o.unit === "count" || xs.some(Number.isNaN) ? null : span(xs);
      };
      const regressed = o.gated !== false && ((o.pass && !n.pass) || (!o.pass && o.real !== null && worse(n.sim, o.sim, o.real)));
      return { id: o.id, unit: o.unit, actual: o.real, off: o.sim, on: n.sim, statusOff: status(o), statusOn: status(n), spreadOff: spread(lOff), spreadOn: spread(lOn), change: o.unit === "count" ? null : pairedChange(sims(lOff), sims(lOn)), regressed };
    });
  };
  const real5c = readJson<{ counts: Tally }>(REAL_5C).counts;
  const real5d = readJson<{ counts: Tally }>(REAL_5D).counts;

  const small = clock.slice(0, SMALL_LEAGUES);
  const counts = (us: readonly StoredUnit[], m: Mode): Tally => sumOf(us.map((u) => u.sides[m].clock));
  const sets = Object.fromEntries(
    (["counts", "insample", "overtime", "soak"] as const).map((s) => {
      const us = of(s);
      const total = (f: (u: StoredUnit) => number): number => us.reduce((n, u) => n + f(u), 0);
      return [s, {
        games: total((u) => u.games), changedGames: total((u) => u.changedGames), changes: sumOf(us.map((u) => u.changes)), unreported: total((u) => u.unreported.length),
        repeated: total((u) => Math.min(REPEATS, u.games)), repeatDiffs: total((u) => u.repeatDiffs.length), problems: total((u) => u.problems.length),
        off: sumOf(us.map((u) => u.sides.off.run)), on: sumOf(us.map((u) => u.sides.on.run)),
      }];
    }),
  );
  return {
    generated: true,
    counts: { off: counts(clock, "off"), on: counts(clock, "on"), off4k: counts(small, "off"), on4k: counts(small, "on") },
    calibration,
    checks5c: compare("checks5c", "data/game/step5c-accepted.json", (c, o) => evaluate({ counts: c, ot: o }, real5c)),
    checks5d: compare("checks5d", "data/game/step5d-accepted.json", (c, o) => evaluate5d({ counts: c, ot: o }, real5d)),
    sets,
  };
}

/** The before and after table of docs/CLOCK_REPORT.md. */
export function renderBeforeAfter(c: LayerSummary["counts"], real: Counts): string {
  const head = ["| Row | Measure | Before, 4,000 games | After, 4,000 games | Before, 10,000 games | After, 10,000 games | Real, 2,095 games |", "|---|---|---|---|---|---|---|"];
  return [...head, ...ROWS.map(([id, what, cell]) => `| ${id} | ${what} | ${[c.off4k, c.on4k, c.off, c.on, real].map(cell).join(" | ")} |`)].join("\n") + "\n";
}

export function renderCompared(rows: readonly Compared[]): string {
  const f = (v: number | null): string => (v === null || Number.isNaN(v) ? "-" : String(Number(v.toFixed(4))));
  const s = (x: readonly [number, number] | null): string => (x === null ? "-" : `${f(x[0])} to ${f(x[1])}`);
  const c = (x: Compared["change"]): string => (x === null ? "-" : `${f(x.mean)} (${f(x.se)})`);
  const head = ["| Metric | Unit | Real | Off | On | Off, by league | On, by league | Change (se) | Status off | Status on |", "|---|---|---|---|---|---|---|---|---|---|"];
  return [...head, ...rows.map((r) => `| ${r.id} | ${r.unit} | ${f(r.actual)} | ${f(r.off)} | ${f(r.on)} | ${s(r.spreadOff)} | ${s(r.spreadOn)} | ${c(r.change)} | ${r.statusOff} | ${r.statusOn}${r.regressed ? ", WORSE" : ""} |`)].join("\n") + "\n";
}

function main(): void {
  const args = process.argv.slice(2);
  const at = (flag: string): string | undefined => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const tables = (l: LayerSummary): string => [renderBeforeAfter(l.counts, readSides().real.counts), renderCompared(l.calibration), renderCompared(l.checks5c), renderCompared(l.checks5d), ...Object.entries(l.sets).map(([k, v]) => `${k}: ${JSON.stringify(v)}`)].join("\n") + "\n";
  if (args.includes("--show")) {
    process.stdout.write(tables(readJson<LayerSummary>(LAYER_FILE)));
    return;
  }
  const mergeDir = at("--merge");
  if (mergeDir !== undefined) {
    const files = readdirSync(mergeDir).filter((f) => f.endsWith(".json"));
    const all = files.map((f) => JSON.parse(readFileSync(join(mergeDir, f), "utf8")) as StoredUnit);
    const missing = units(loadGameData()).filter((u) => !all.some((a) => a.set === u.set && a.index === u.index));
    if (missing.length > 0) throw new Error(`missing units: ${missing.map((u) => `${u.set}-${u.index}`).join(", ")}`);
    const styles = [...new Set(all.map((u) => u.coachStyles === true))];
    if (styles.length !== 1) throw new Error("the parts mix coach styles on and off");
    if (styles[0] === true && args.includes("--write")) throw new Error(`${LAYER_FILE} is the average coach's: nothing written for coach styles`);
    const out = merge(all);
    if (args.includes("--write")) writeFileSync(join(REPO, LAYER_FILE), JSON.stringify(out, null, 1) + "\n");
    const speed = MODES.map((m) => `${m} ${(all.reduce((n, u) => n + u.sides[m].ms, 0) / all.reduce((n, u) => n + u.games, 0)).toFixed(1)}`).join(", ");
    const notes = all.flatMap((u) => [...u.unreported.map((x) => `unreported change ${x}`), ...u.repeatDiffs.map((x) => `repeat differs ${x}`), ...u.problems]);
    process.stdout.write((styles[0] === true ? "Coach styles on.\n\n" : "") + tables(out) + [`ms per game: ${speed}`, ...notes].join("\n") + "\n");
    return;
  }
  const [k, n] = (at("--part") ?? "").split("/").map(Number);
  const dir = at("--out");
  if (k === undefined || n === undefined || !(k >= 1 && k <= n) || dir === undefined) throw new Error("--part k/n and --out <dir>, or --merge <dir>, or --show, are required");
  mkdirSync(dir, { recursive: true });
  const data = loadGameData();
  const kit = prepareGame(data);
  units(data).forEach((u, i) => {
    if (i % n !== k - 1) return;
    const t0 = performance.now();
    const r = runUnit(u, data, kit, args.includes("--coach-styles"));
    writeFileSync(join(dir, `${u.set}-${u.index}.json`), JSON.stringify(store(r)));
    process.stderr.write(`[clock-sense-on] ${u.set}-${u.index}: ${r.games} games in ${((performance.now() - t0) / 1000).toFixed(0)} s, ${r.changedGames} changed\n`);
  });
}

if (import.meta.main) main();
