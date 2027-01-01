// The AI teams' injury replacements over full seasons (M6, docs/specs/m6b-trade-answers-build.md, "AI
// teams sign injury replacements"): how many they sign and cut, how often a hurt man still plays, who
// gets cut, what is left of the free pool and how big the save is. Simulated leagues only; writes
// nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/replacements.ts [--from 1] [--count 20] [--jobs 4]
//
// Each season is a franchise as the app creates one, with roster moves and opinions on: every team
// auto-drafted, every game simmed to the title. The user (T00) makes no move, so he isn't counted,
// and every AI signing is a replacement for a hurt man: no trade ever leaves a roster short.

import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { PLAY_CLOSE_CALLS, PLAY_STANDOUTS } from "../../packages/app/src/engine/playSettings";
import { describerFor } from "../../packages/app/src/engine/wpText";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { FranchiseState } from "../../packages/shared/src/franchise";
import { createFranchise, currentPlayers, freeAgents, gamesLeft, overalls, playerIndex, rosterLimits, runDraft, setAutoDraft, simFranchiseWeek, simPlayoffsTo, stampBuild, stateKit, titleRound, weekPlayers } from "../../packages/sim/src/franchise/index";
import { byOverallThenId } from "../../packages/sim/src/franchise/overall";
import { loadWpModel } from "../game/wp-data";
import { loadFranchise } from "./data";
import { must, USER_TEAM } from "./season";

type Counts = Record<Position, number>;
const zero = (): Counts => Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Counts;

interface Season {
  readonly seed: number;
  /** Per AI team. */
  readonly signings: readonly number[];
  readonly cuts: readonly number[];
  readonly signedAt: Counts;
  readonly cutAt: Counts;
  /** AI team-games of the regular season, those with a man playing hurt at kickoff, and those men by position. */
  readonly teamGames: number;
  readonly withHurt: number;
  readonly hurtAt: Counts;
  /** After a week closed: AI teams still short of healthy men, by position, and those with no healthy man free there. */
  readonly shortAt: Counts;
  readonly dryAt: Counts;
  /** The men cut: public overall, hurt or not, and whether he was a projected starter. */
  readonly cutMen: readonly { readonly what: string; readonly overall: number; readonly hurt: boolean; readonly starter: boolean }[];
  /** Cuts of a man the team had signed this season; signings of a man some team had signed or cut before; moves of the last week to close. */
  readonly cutSigned: number;
  readonly signedBefore: number;
  readonly lastWeek: number;
  /** Best healthy free man by position, before week 1 and after the last week, and how many are free then. */
  readonly bestStart: Counts;
  readonly bestEnd: Counts;
  readonly freeStart: Counts;
  readonly freeEnd: Counts;
  readonly saveBytes: number;
}

function play(data: ReturnType<typeof loadFranchise>, seed: number): Season {
  const what = `seed ${seed}`;
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, training: true, roster: { depth: true, rotation: true, injuries: true }, standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS, office: { moves: true, opinions: true } }), what);
  let s = must(runDraft(must(setAutoDraft(made, true), what), data), what).state;
  const limits = rosterLimits(data);
  const index = playerIndex(s.players);
  const at = (id: string): Position => (index.get(id) as { position: Position }).position;
  const ai = s.teams.map((t) => t.id).filter((t) => t !== USER_TEAM);
  const free = (state: FranchiseState): { best: Counts; count: Counts } => {
    const best = zero();
    const count = zero();
    for (const f of freeAgents(state, data)) {
      count[f.position]++;
      if (gamesLeft(state, f.id) === 0) best[f.position] = Math.max(best[f.position], f.overall);
    }
    return { best, count };
  };
  const first = free(s);
  const [signedAt, cutAt, hurtAt, shortAt, dryAt] = [zero(), zero(), zero(), zero(), zero()];
  const cutMen: { what: string; overall: number; hurt: boolean; starter: boolean }[] = [];
  const signedBy = new Set<string>();
  const seen = new Set<string>();
  let teamGames = 0;
  let withHurt = 0;
  let cutSigned = 0;
  let signedBefore = 0;
  let lastWeek = 0;
  for (let week = 1; week <= data.schedule.weeks; week++) {
    for (const g of s.season.schedule) {
      if (g.week !== week) continue;
      for (const t of [g.home, g.away]) {
        if (t === USER_TEAM) continue;
        teamGames++;
        const who = weekPlayers(s, data, t);
        for (const p of POSITIONS) hurtAt[p] += who[p].hurt.length;
        if (POSITIONS.some((p) => who[p].hurt.length > 0)) withHurt++;
      }
    }
    const before = s.moves?.length ?? 0;
    const run = must(simFranchiseWeek(s, data, { includeUser: true }), what);
    if (run.failed !== null) throw new Error(`${what} week ${week}: ${run.failed.message}`);
    const was = s;
    s = run.state;
    const overall = overalls(currentPlayers(s), data.overallWeights);
    const moves = (s.moves ?? []).slice(before);
    lastWeek = moves.length;
    for (const m of moves) {
      const p = at(m.playerId);
      const key = `${m.teamId} ${m.playerId}`;
      if (m.kind === "sign") {
        signedAt[p]++;
        if (seen.has(m.playerId)) signedBefore++;
        signedBy.add(key);
      } else {
        cutAt[p]++;
        if (signedBy.has(key)) cutSigned++;
        const mates = (was.rosters[m.teamId] ?? []).filter((id) => at(id) === p).map((id) => ({ id, overall: overall.get(id) ?? 0 })).sort(byOverallThenId);
        // His injury as his old team counted it: he is on no team now.
        const hurt = gamesLeft({ ...s, rosters: { ...s.rosters, [m.teamId]: [...(s.rosters[m.teamId] ?? []), m.playerId] } }, m.playerId) > 0;
        const place = mates.findIndex((x) => x.id === m.playerId);
        cutMen.push({ what: `${p} ${m.playerId} of ${m.teamId}, seed ${seed} week ${week}`, overall: overall.get(m.playerId) ?? 0, hurt, starter: place >= 0 && place < limits[p].min });
      }
      seen.add(m.playerId);
    }
    const left = free(s).best;
    for (const t of ai) {
      const who = weekPlayers(s, data, t);
      for (const p of POSITIONS) {
        if (who[p].healthy.length >= limits[p].min) continue;
        shortAt[p]++;
        if (left[p] === 0) dryAt[p]++;
      }
    }
  }
  const last = free(s);
  const count = (kind: "sign" | "cut"): number[] => ai.map((t) => (s.moves ?? []).filter((m) => m.teamId === t && m.kind === kind).length);
  const [signings, cuts] = [count("sign"), count("cut")];
  const end = must(simPlayoffsTo(s, data, stateKit(s, data), titleRound(data) + 1), what).state;
  if (end.phase !== "complete") throw new Error(`${what}: the season isn't complete`);
  const saveBytes = Buffer.byteLength(JSON.stringify(stampBuild(end, data, { dataHash: "0".repeat(64), franchiseDataHash: "0".repeat(64), codeHash: "0".repeat(64) })));
  return { seed, signings, cuts, signedAt, cutAt, teamGames, withHurt, hurtAt, shortAt, dryAt, cutMen, cutSigned, signedBefore, lastWeek, bestStart: first.best, bestEnd: last.best, freeStart: first.count, freeEnd: last.count, saveBytes };
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const mean = (xs: readonly number[]): number => (xs.length === 0 ? 0 : sum(xs) / xs.length);
const quantile = (xs: readonly number[], q: number): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))] ?? 0;

function report(seasons: readonly Season[]): void {
  for (const [name, of] of [["signings", (x: Season) => x.signings], ["cuts", (x: Season) => x.cuts]] as const) {
    const all = seasons.flatMap(of);
    console.log(`${name} per AI team-season: mean ${mean(all).toFixed(2)}, median ${quantile(all, 0.5)}, 90th percentile ${quantile(all, 0.9)}, most ${Math.max(...all)}; none in ${((100 * all.filter((n) => n === 0).length) / all.length).toFixed(1)}%`);
  }
  const games = sum(seasons.map((x) => x.teamGames));
  const hurt = sum(seasons.map((x) => sum(Object.values(x.hurtAt))));
  console.log(`a man plays hurt at kickoff in ${((100 * sum(seasons.map((x) => x.withHurt))) / games).toFixed(2)}% of AI team-games (${sum(seasons.map((x) => x.withHurt))} of ${games}), ${(hurt / games).toFixed(3)} men a team-game`);
  const men = seasons.flatMap((x) => x.cutMen);
  const overall = men.map((m) => m.overall);
  if (men.length > 0) console.log(`men cut: overall mean ${mean(overall).toFixed(1)}, 90th percentile ${quantile(overall, 0.9)}, best ${Math.max(...overall)}; ${men.filter((m) => m.hurt).length} of ${men.length} hurt, ${men.filter((m) => m.starter).length} projected starters`);
  console.log(`cuts of a man the team had signed: ${sum(seasons.map((x) => x.cutSigned))}; signings of a man already signed or cut by a team: ${sum(seasons.map((x) => x.signedBefore))}; moves after the last week, a season: ${mean(seasons.map((x) => x.lastWeek)).toFixed(1)}`);
  for (const m of [...men].sort((a, b) => Number(b.starter) - Number(a.starter) || b.overall - a.overall).slice(0, 5)) console.log(`  ${m.overall} ${m.what}${m.hurt ? ", hurt" : ""}${m.starter ? ", a projected starter" : ""}`);
  const bytes = seasons.map((x) => x.saveBytes);
  console.log(`save after the title: mean ${Math.round(mean(bytes))} bytes, most ${Math.max(...bytes)} (limit 5 MB)`);
  console.log("\nper season      signed  share    cut  play hurt  short after fill  nobody free   best free: start  end  lowest end   free: start  end");
  const signed = sum(seasons.map((x) => sum(Object.values(x.signedAt))));
  const cell = (x: string | number, w: number): string => String(x).padStart(w);
  for (const p of POSITIONS) {
    const per = (of: (x: Season) => Counts): string => mean(seasons.map((x) => of(x)[p])).toFixed(1);
    console.log(
      `${p.padEnd(12)}${cell(per((x) => x.signedAt), 10)}${cell(`${((100 * sum(seasons.map((x) => x.signedAt[p]))) / Math.max(1, signed)).toFixed(1)}%`, 7)}${cell(per((x) => x.cutAt), 7)}${cell(per((x) => x.hurtAt), 11)}${cell(per((x) => x.shortAt), 18)}${cell(per((x) => x.dryAt), 13)}${cell(per((x) => x.bestStart), 19)}${cell(per((x) => x.bestEnd), 5)}${cell(Math.min(...seasons.map((x) => x.bestEnd[p])), 12)}${cell(per((x) => x.freeStart), 14)}${cell(per((x) => x.freeEnd), 5)}`,
    );
  }
}

async function main(args: readonly string[]): Promise<void> {
  const option = (name: string, fallback: number): number => {
    const i = args.indexOf(`--${name}`);
    const n = i < 0 ? fallback : Number(args[i + 1]);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0`);
    return n;
  };
  const from = option("from", 1);
  const seeds = Array.from({ length: option("count", 20) }, (_, i) => from + i);
  const jobs = Math.min(option("jobs", 4), seeds.length);
  console.log(`injury replacements, franchise seeds ${from} to ${from + seeds.length - 1}`);
  const parts = await Promise.all(
    Array.from({ length: jobs }, (_, j) =>
      new Promise<Season[]>((resolve, failed) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { replacements: seeds.filter((_seed, i) => i % jobs === j) } });
        w.once("message", resolve);
        w.once("error", failed);
      }),
    ),
  );
  report(parts.flat().sort((a, b) => a.seed - b.seed));
}

const mine = isMainThread ? undefined : (workerData as { replacements?: number[] } | null)?.replacements;
if (mine !== undefined) {
  // As in the app, every game keeps its win probability series: most of a save's size.
  const plain = loadFranchise();
  const data = { ...plain, winProbability: { model: loadWpModel(), describer: describerFor(plain.game) } };
  parentPort?.postMessage(mine.map((seed) => play(data, seed)));
} else if (isMainThread) await main(process.argv.slice(2));
