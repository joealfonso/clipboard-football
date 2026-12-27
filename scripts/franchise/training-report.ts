// The M5 training league check and centering tuning (docs/specs/m5-your-guy-systems.md, T3).
// Simulated leagues only. Seeds are split by hand, so no run has to be long:
//
//   R="node --import ./scripts/engine/register.mjs scripts/franchise/training-report.ts"
//   $R check --first 1 --count 7 --out a.json      plays each seed's regular season with and without training
//   $R report a.json b.json ...                    the check table, T3.2 and T3.3, against data/franchise/m5-training-tolerances.json
//   $R tune --first 100001 --count 10 --out t.json counts the standout factors with training (tuning seeds only)
//   $R center t1.json t2.json ... --write          sets training.json's centering to the inverse of the mean raw factor
//
// check and tune play with clock sense on, as the app does; --no-clock-sense plays with it off. Each
// part records which, and report and center --write take only parts played with it on. --coach-styles
// plays with every team's coordinators calling, as the app does; report says so and takes no mix,
// and center --write refuses them.
//
// The league: every team drafted by the AI policy (T00 on auto-draft), standouts on, close calls
// off, no trades. With training, T00 names the project aiProjectPick gives it and chooses no drill,
// so all 32 teams have one. A season is played week by week through trainWeek and gameSetup, as
// season.ts does, so each record can be read here; `check` replays its first seed's first weeks
// through simFranchiseTo and requires the same digests.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { FranchiseData, FranchiseState, SeasonResult, TrainingConfig } from "../../packages/shared/src/franchise";
import type { StandoutKindId } from "../../packages/shared/src/engine";
import { aiProjectPick, currentPlayers, depthChart, gameSetup, openWeek, playerIndex, rosterLimits, setProject, simFranchiseTo, starRatings, stateKit, trainWeek, trainingView } from "../../packages/sim/src/franchise/index";
import { resultOf } from "../../packages/sim/src/franchise/games";
import { emptyTraining } from "../../packages/sim/src/franchise/training";
import { boxScore, kickStands, physicalYards, playStands } from "../../packages/sim/src/loop/box";
import { playGame } from "../../packages/sim/src/loop/play";
import type { GameKit, GameRecord } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { REPO, sha256 } from "../game/data";
import { coachedFor, FRANCHISE_FILES, loadFranchiseFor, readJson } from "./data";
import { draftedLeague, newGameSums, observedKit } from "./measure";
import type { GameSums } from "./measure";

const TOLERANCES = "data/franchise/m5-training-tolerances.json";
/** Weeks the self-check replays through the shipped season code. */
const PROOF_WEEKS = 5;

type Bound = { readonly kind: "absolute"; readonly max: number } | { readonly kind: "relative"; readonly max: number } | { readonly kind: "range"; readonly min: number; readonly max: number };
interface Tolerances {
  readonly checkSeeds: { readonly first: number; readonly count: number };
  readonly tuningFirstSeed: number;
  readonly figures: Readonly<Record<string, Bound & { readonly definition: string }>>;
}

const COUNTS = ["games", "points", "yards", "turnovers", "sacks", "interceptions", "runs20", "catches20", "fieldGoals50Made", "starPlays"] as const;
type Counts = Record<(typeof COUNTS)[number], number>;
const noCounts = (): Counts => Object.fromEntries(COUNTS.map((k) => [k, 0])) as Counts;

/** A project that reached the threshold: his team's games and his star plays before and from the week he did. */
interface Reached {
  readonly seed: number;
  readonly teamId: string;
  readonly position: string;
  readonly week: number;
  readonly before: { games: number; stars: number };
  readonly after: { games: number; stars: number };
}

type ClockSenseMark = "on" | "off";
const clockSenseOf = (data: FranchiseData): ClockSenseMark => (data.clockSense === "off" ? "off" : "on");

/** Shipped numbers come from the app's games: refuses parts played with clock sense off, mixed, or from before parts recorded it. */
function requireClockSense(parts: readonly { readonly clockSense?: ClockSenseMark }[]): void {
  const marks = [...new Set(parts.map((p) => p.clockSense ?? "not recorded"))];
  if (marks.some((m) => m !== "on")) throw new Error(`report and center --write need every part played with clock sense on; these have: ${marks.join(", ")}`);
}

interface Part {
  readonly mode: "check";
  readonly clockSense: ClockSenseMark;
  /** Absent in parts from before the option: off. */
  readonly coachStyles?: boolean;
  readonly trainingSha256: string;
  readonly seeds: number[];
  readonly off: Counts;
  readonly on: Counts;
  readonly byWeek: { readonly off: number[]; readonly on: number[] };
  readonly reached: Reached[];
  readonly facts: { seed: number; canReach: number; projects: number; newStars: number; starsBefore: number; userCandidates: number }[];
}

function addRecord(c: Counts, record: GameRecord, data: FranchiseData): void {
  const { rules } = data.game.engine;
  c.games++;
  const box = boxScore(record, rules);
  for (const b of [box.home, box.away]) {
    c.points += b.points;
    c.yards += b.rushYards + b.passYards - b.sackYards;
    c.turnovers += b.interceptions + b.fumblesLost;
    c.sacks += b.sacks;
    c.interceptions += b.interceptions;
  }
  for (const e of record.events) {
    if (e.t !== "play") continue;
    if (e.standout !== undefined) c.starPlays++;
    const { play, before } = e;
    if (before.phase === "try") continue;
    if (play.kind === "fieldGoal") {
      const distance = (play.detail as { distance?: number } | undefined)?.distance ?? 0;
      if (play.good && distance >= 50 && kickStands(e, rules)) c.fieldGoals50Made++;
      continue;
    }
    if ((play.kind !== "run" && play.kind !== "scramble" && play.kind !== "pass") || !playStands(e, rules) || physicalYards(play, before.spot) < 20) continue;
    const { participants } = (play.detail ?? {}) as { participants?: { receiver?: string } };
    if (play.kind !== "pass") c.runs20++;
    else if (play.incomplete !== true && play.turnover !== "interception" && participants?.receiver !== undefined) c.catches20++;
  }
}

function withTraining(state: FranchiseState, data: FranchiseData): FranchiseState {
  const on: FranchiseState = { ...state, training: emptyTraining() };
  const pick = aiProjectPick(on, data, state.settings.userTeam);
  if (pick === null) return on;
  const named = setProject(on, data, pick.playerId);
  if (!named.ok) throw new Error(JSON.stringify(named.error));
  return named.value;
}

/** Plays the regular season, handing every record over with the state it was played from. */
function playSeason(start: FranchiseState, data: FranchiseData, kit: GameKit, see: (record: GameRecord, state: FranchiseState, game: { id: string; week: number; home: string; away: string }) => void, weeks = data.schedule.weeks): FranchiseState {
  let state = start;
  for (let week = openWeek(state); week !== null && week <= weeks; week = openWeek(state)) {
    state = trainWeek(state, data);
    const done: SeasonResult[] = [];
    for (const game of state.season.schedule) {
      if (game.week !== week) continue;
      const setup = gameSetup(state, data, game);
      const record = playGame(setup, kit, Rng.fromSeed(setup.seed));
      see(record, state, game);
      done.push(resultOf(game, record, data.game.engine.rules, "sim"));
    }
    state = { ...state, season: { ...state.season, results: [...state.season.results, ...done] } };
  }
  return state;
}

/** Every drafted starter with his star ratings: for the 80 to 89 counts and the stars there before training. */
function starterStars(state: FranchiseState, data: FranchiseData): Map<string, { best: number }[]> {
  const index = playerIndex(currentPlayers(state));
  const limits = rosterLimits(data);
  return new Map(
    state.teams.map((t) => {
      const chart = depthChart(state, data, t.id);
      const rows = Object.values(chart).flatMap((players) =>
        players.slice(0, limits[players[0]?.position ?? "QB"].min).flatMap((v) => {
          const p = index.get(v.id);
          if (p === undefined) return [];
          const values = starRatings(data, p.position).map((r) => (p.ratings as Readonly<Record<string, number>>)[r] ?? p.skills[r] ?? 0);
          return values.length === 0 ? [] : [{ best: Math.max(...values) }];
        }),
      );
      return [t.id, rows];
    }),
  );
}

function proof(state: FranchiseState, data: FranchiseData, seed: number): void {
  const mine = playSeason(state, data, stateKit(state, data), () => undefined, PROOF_WEEKS);
  const theirs = simFranchiseTo(state, data, PROOF_WEEKS + 1);
  if (!theirs.ok) throw new Error(JSON.stringify(theirs.error));
  const digests = (s: FranchiseState): string => s.season.results.map((r) => `${r.gameId} ${r.digest}`).join("\n");
  if (digests(mine) !== digests(theirs.value.state)) throw new Error(`seed ${seed}: this script's season is not simFranchiseTo's`);
}

function check(first: number, count: number): Part {
  const data = loadFranchiseFor(args);
  const { threshold } = data.game.engine.standouts;
  const zeros = (): number[] => Array.from({ length: data.schedule.weeks }, () => 0);
  const part: Part = { mode: "check", clockSense: clockSenseOf(data), coachStyles: args.includes("--coach-styles"), trainingSha256: fileHash(), seeds: [], off: noCounts(), on: noCounts(), byWeek: { off: zeros(), on: zeros() }, reached: [], facts: [] };
  for (let seed = first; seed < first + count; seed++) {
    const base = drafted(data, seed);
    const start = withTraining(base, data);
    if (seed === first) proof(start, data, seed);
    const star = (arm: "off" | "on") => (record: GameRecord, _: FranchiseState, game: { week: number }): void => {
      const had = part[arm].starPlays;
      addRecord(part[arm], record, data);
      (part.byWeek[arm][game.week - 1] as number) += part[arm].starPlays - had;
    };
    playSeason(base, data, stateKit(base, data), star("off"));

    const stars = new Map<string, number>();
    const end = playSeason(start, data, stateKit(start, data), (record, s, game) => {
      star("on")(record, s, game);
      for (const e of record.events) if (e.t === "play" && e.standout !== undefined) stars.set(`${e.standout.player}/${game.week}`, (stars.get(`${e.standout.player}/${game.week}`) ?? 0) + 1);
    });

    const drafted0 = playerIndex(base.players);
    const now = playerIndex(currentPlayers(end));
    const log = end.training?.log ?? [];
    let newStars = 0;
    for (const t of end.teams) {
      const mine = log.filter((e) => e.teamId === t.id);
      const e0 = mine[0];
      if (e0 === undefined) continue;
      const p = drafted0.get(e0.playerId);
      const value = (q: typeof p): number => (q === undefined ? 0 : ((q.ratings as Readonly<Record<string, number>>)[e0.rating] ?? q.skills[e0.rating] ?? 0));
      if (p === undefined || value(now.get(e0.playerId)) < threshold) continue;
      if (!starRatings(data, p.position).some((r) => ((p.ratings as Readonly<Record<string, number>>)[r] ?? p.skills[r] ?? 0) >= threshold)) newStars++;
      let at = value(p);
      const week = (mine.find((e) => (at += e.points) >= threshold) as (typeof mine)[number]).week;
      const r: Reached = { seed, teamId: t.id, position: p.position, week, before: { games: 0, stars: 0 }, after: { games: 0, stars: 0 } };
      for (const g of end.season.schedule) {
        if (g.home !== t.id && g.away !== t.id) continue;
        const side = g.week < week ? r.before : r.after;
        side.games++;
        side.stars += stars.get(`${e0.playerId}/${g.week}`) ?? 0;
      }
      part.reached.push(r);
    }
    const starting = starterStars(base, data);
    const low = threshold - data.training.teamSeasonCap;
    part.facts.push({
      seed,
      canReach: [...starting.values()].filter((rows) => rows.some((x) => x.best >= low && x.best < threshold)).length,
      projects: new Set(log.map((e) => e.teamId)).size,
      newStars,
      starsBefore: [...starting.values()].flat().filter((x) => x.best >= threshold).length,
      userCandidates: trainingView(start, data).candidates.filter((c) => c.starter && c.star !== null && c.star.trainingsToGo > 0 && c.star.reachable).length,
    });
    part.seeds.push(seed);
  }
  return part;
}

/** An all-AI draft with standouts on. The draft reads no setting, so it is the league any other check drafts. */
function drafted(data: FranchiseData, seed: number): FranchiseState {
  const s = draftedLeague(data, seed);
  return coachedFor({ ...s, settings: { ...s.settings, standouts: true } }, args);
}

interface TunePart {
  readonly mode: "tune";
  readonly clockSense: ClockSenseMark;
  readonly coachStyles?: boolean;
  readonly centering: TrainingConfig["standoutCentering"];
  readonly first: number;
  readonly count: number;
  readonly factors: GameSums["factors"];
}

function tune(first: number, count: number): TunePart {
  const { tuningFirstSeed } = readJson(TOLERANCES) as Tolerances;
  if (first < tuningFirstSeed) throw new Error(`tuning reads seeds ${tuningFirstSeed} and up only`);
  const data = loadFranchiseFor(args);
  const sums = newGameSums();
  for (let seed = first; seed < first + count; seed++) {
    const start = withTraining(drafted(data, seed), data);
    playSeason(start, data, observedKit(stateKit(start, data), sums, true), () => undefined);
  }
  return { mode: "tune", clockSense: clockSenseOf(data), coachStyles: args.includes("--coach-styles"), centering: data.training.standoutCentering, first, count, factors: sums.factors };
}

const round = (x: number, places: number): number => Math.round(x * 10 ** places) / 10 ** places;

function center(parts: readonly TunePart[], write: boolean): void {
  if (write) requireClockSense(parts);
  if (write && parts.some((p) => p.coachStyles === true)) throw new Error("center --write needs parts played without coach styles, as the shipped centering was tuned");
  console.error(`[center] clock sense: ${[...new Set(parts.map((p) => p.clockSense ?? "not recorded"))].join(", ")}`);
  const file = readJson(FRANCHISE_FILES.training) as TrainingConfig;
  const kinds = Object.keys(file.standoutCentering) as StandoutKindId[];
  const firsts = parts.map((p) => p.first).sort((a, b) => a - b);
  const leagues = parts.reduce((s, p) => s + p.count, 0);
  if (new Set(parts.map((p) => JSON.stringify(p.centering))).size !== 1) throw new Error("the parts ran under different centerings");
  const standoutCentering = Object.fromEntries(
    kinds.map((k) => {
      const n = parts.reduce((s, p) => s + (p.factors[k]?.n ?? 0), 0);
      const x = parts.reduce((s, p) => s + (p.factors[k]?.x ?? 0), 0);
      console.error(`[center] ${k}: ${n} plays, mean factor ${(x / n).toFixed(6)} under ${(parts[0] as TunePart).centering[k]}`);
      return [k, round((parts[0] as TunePart).centering[k] / (x / n), 6)];
    }),
  ) as TrainingConfig["standoutCentering"];
  console.error(`[center] ${JSON.stringify(standoutCentering)}`);
  if (!write) return;
  const tuning: TrainingConfig["tuning"] = {
    date: new Date().toISOString().slice(0, 10),
    command: "node --import ./scripts/engine/register.mjs scripts/franchise/training-report.ts tune (in parts), then center --write",
    firstSeed: firsts[0] as number,
    leagues,
    passes: 1,
    note: "The inverse of each standout kind's mean raw factor over full regular seasons with every team training one player by the AI rule.",
  };
  const line = (x: object): string => `{ ${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;
  const path = join(REPO, FRANCHISE_FILES.training);
  const text = readFileSync(path, "utf8")
    .replace(/"standoutCentering": \{[^}]*\}/, `"standoutCentering": ${line(standoutCentering)}`)
    .replace(/"tuning": \{[^}]*\}/, `"tuning": ${line(tuning)}`);
  writeFileSync(path, text);
}

const fileHash = (): string => sha256(readFileSync(join(REPO, FRANCHISE_FILES.training), "utf8"));

function report(parts: readonly Part[]): string {
  requireClockSense(parts);
  const tol = readJson(TOLERANCES) as Tolerances;
  const styles = [...new Set(parts.map((p) => p.coachStyles === true))];
  if (styles.length !== 1) throw new Error("the parts mix coach styles on and off");
  const seeds = parts.flatMap((p) => p.seeds).sort((a, b) => a - b);
  const want = Array.from({ length: tol.checkSeeds.count }, (_, i) => tol.checkSeeds.first + i);
  if (new Set(parts.map((p) => p.trainingSha256)).size !== 1) throw new Error("the parts ran under different training.json files");
  const sum = (arm: "off" | "on"): Counts => parts.reduce((t, p) => Object.fromEntries(COUNTS.map((k) => [k, t[k] + p[arm][k]])) as Counts, noCounts());
  const off = sum("off");
  const on = sum("on");
  const perTeamGame: Record<string, keyof Counts> = { pointsPerTeamGame: "points", yardsPerTeamGame: "yards", turnoversPerTeamGame: "turnovers" };
  const out: string[] = [];
  out.push(`Seeds ${seeds.join(", ")}${JSON.stringify(seeds) === JSON.stringify(want) ? "" : " (NOT the check seeds)"}${styles[0] === true ? ", coach styles on" : ""}; ${on.games} games an arm. training.json sha256 ${(parts[0] as Part).trainingSha256}; tolerances sha256 ${sha256(readFileSync(join(REPO, TOLERANCES), "utf8"))}.`, "");
  out.push("| League figure | Without | With | Difference | Allowed | Result |", "| --- | --- | --- | --- | --- | --- |");
  let pass = true;
  for (const [name, b] of Object.entries(tol.figures)) {
    const per = perTeamGame[name];
    const v = (c: Counts): number => (per === undefined ? c[name as keyof Counts] : c[per] / (2 * c.games));
    const diff = b.kind === "absolute" ? v(on) - v(off) : v(on) / v(off) - 1;
    const good = b.kind === "range" ? diff >= b.min && diff <= b.max : Math.abs(diff) <= b.max;
    pass &&= good;
    const pct = (x: number): string => `${x > 0 ? "+" : ""}${(100 * x).toFixed(1)}%`;
    const show = (x: number): string => (per === undefined ? String(x) : x.toFixed(3));
    const moved = b.kind === "absolute" ? `${diff > 0 ? "+" : ""}${diff.toFixed(3)}` : pct(diff);
    const allowed = b.kind === "range" ? `${pct(b.min)} to ${pct(b.max)}` : b.kind === "absolute" ? `±${b.max}` : `±${(100 * b.max).toFixed(0)}%`;
    out.push(`| ${name} | ${show(v(off))} | ${show(v(on))} | ${moved} | ${allowed} | ${good ? "pass" : "FAIL"} |`);
  }
  out.push("", `T3.1: ${pass ? "pass" : "FAIL"}. Star plays per game: ${(off.starPlays / off.games).toFixed(2)} without, ${(on.starPlays / on.games).toFixed(2)} with.`);
  const weeks = (parts[0] as Part).byWeek.off.map((_, i) => ({ off: parts.reduce((t, p) => t + (p.byWeek.off[i] as number), 0), on: parts.reduce((t, p) => t + (p.byWeek.on[i] as number), 0) }));
  out.push(`Star plays by week, with over without: ${weeks.map((w) => (w.on / w.off).toFixed(2)).join(", ")}.`);

  const reached = parts.flatMap((p) => p.reached);
  const rate = (x: { games: number; stars: number }): number => x.stars / x.games;
  const both = reached.filter((r) => r.before.games > 0 && r.after.games > 0);
  const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  const b = mean(both.map((r) => rate(r.before)));
  const a = mean(both.map((r) => rate(r.after)));
  out.push("", `T3.2: ${a > b ? "pass" : "FAIL"}. ${both.length} projects reached 90 with games before and after: ${b.toFixed(3)} star plays a game before, ${a.toFixed(3)} after (mean over projects).`);
  for (const pos of [...new Set(both.map((r) => r.position))].sort()) {
    const mine = both.filter((r) => r.position === pos);
    out.push(`- ${pos}: ${mine.length} projects, ${mean(mine.map((r) => rate(r.before))).toFixed(3)} before, ${mean(mine.map((r) => rate(r.after))).toFixed(3)} after.`);
  }
  const facts = parts.flatMap((p) => p.facts);
  const teams = 32 * facts.length;
  const total = (k: "canReach" | "projects" | "newStars" | "starsBefore"): number => facts.reduce((s, f) => s + f[k], 0);
  out.push("", `T3.3: ${total("canReach")} of ${teams} teams (${((100 * total("canReach")) / teams).toFixed(1)}%) have a starter whose best star rating is 80 to 89. ${total("projects")} teams trained somebody; ${reached.length} projects reached 90 in the regular season, ${(total("newStars") / facts.length).toFixed(1)} new stars a season, against ${(total("starsBefore") / facts.length).toFixed(1)} starters already at 90 after the draft. Mean week reached: ${mean(reached.map((r) => r.week)).toFixed(1)}. T00 had no reachable starter in ${facts.filter((f) => f.userCandidates === 0).length} of ${facts.length} leagues.`);
  return out.join("\n");
}

const [mode, ...args] = process.argv.slice(2);
const option = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const files = (): unknown[] => args.filter((a) => a.endsWith(".json")).map((f) => JSON.parse(readFileSync(resolve(f), "utf8")) as unknown);
if (mode === "check" || mode === "tune") {
  const first = Number(option("--first"));
  const count = Number(option("--count"));
  const out = option("--out");
  if (!Number.isInteger(first) || !Number.isInteger(count) || count < 1 || out === undefined) throw new Error(`usage: ${mode} --first <seed> --count <n> --out <file>`);
  writeFileSync(resolve(out), JSON.stringify(mode === "check" ? check(first, count) : tune(first, count)));
} else if (mode === "center") center(files() as TunePart[], args.includes("--write"));
else if (mode === "report") console.log(report(files() as Part[]));
else throw new Error("usage: training-report.ts check | tune | center | report (see the file's head)");
