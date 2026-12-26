// What the trade AI accepts, with M4's need factors against M5's (milestone D,
// docs/specs/m5-rosters-systems.md): simulated leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/trades.ts [--seeds 7,11 | --from 100001 --count 6] [--margins 2] [--jobs 4]
//   ... --mode strength --from 100001 --count 4 [--margins 2]
//   ... --mode time --from 100001
//
// Each league is drafted all-AI and simmed with every M5 switch on. Before week 1, after week 5 and
// after week 9 (deadline day) the same rosters answer the same offers twice: "before" with the
// roster switches off, which is M4's model, and "after" at each margin asked for.
//
// Every 1-for-1 offer from the user's team to every AI team that both rosters' limits allow:
//   accepted        share of the offers
//   starterForBench accepted offers that take one of the AI's healthy projected starters for a man who goes to its bench
//   benchCovers     those of starterForBench who start now because a man above them is hurt
//   hurtForBench    the same for a starter who is out
//   fair            same position, both projected starters where they are, both healthy, his man 0 to 5 overall better: share accepted for each
//   quarterbacks    1-for-1 quarterback swaps accepted, of all; the share by which the user gets the better one
//   hurt            accepted offers that give, and that get, a man who is out
// chain (the first and third aim in the report): the user repeats the accepted offer that helps him most, 1-for-1 or two joined pairs with one
// team, until none adds CHAIN_STOP; the rise and the number of trades. Three aims: his projected
// starters' mean overall over the remaining games, where a third tight end counts as much as a tackle;
// the mean overall on the field, each man weighted by the snaps he is expected to play; and his own
// model value per man on the field (positions weighted, stars worth more). The pairs tried are the PAIRS best for him and the
// PAIRS best for the partner, so it is a floor, not a proof.
// outForSeason: AI men 80 or better who are out for the season and the lowest overall the user can
// send for one; how many could be back for the playoffs. discount: what a hurt AI starter costs
// against the same man healthy, in value points of the cheapest man accepted.
// strength: what those chains are worth on the field. Before week 1, his 17 games with the rosters each
// chain leaves (both teams'), REPLAYS times with other game seeds, no man hurt before a game: his mean
// margin less the one with the drafted rosters, same game seeds, with its SE over leagues.
// time: the mean cost of evaluateTrade, before and after, over the same offers.

import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { FranchiseData, FranchiseState, TeamId, TradeOffer } from "../../packages/shared/src/franchise";
import { aiAnswer, baseValue, createFranchise, currentPlayers, draftedBy, evaluateTrade, gamesLeft, gameSetup, needModel, overalls, playFranchiseGame, projectedStarters, regularGamesLeft, rosterLimits, rosterNeeds, runDraft, setAutoDraft, sideValue, simFranchiseWeek, starterMeans, startersMean, stateKit } from "../../packages/sim/src/franchise/index";
import type { NeedModel, RatedPlayer, RosterLimits, StarterMeans } from "../../packages/sim/src/franchise/index";
import { loadFranchise } from "./data";
import { add, overWorkers, total } from "./figures";
import type { Sums } from "./figures";
import { must, USER_TEAM } from "./season";

const WHEN = [1, 6, 10] as const;
const CHAIN_STOP = 0.01;
const CHAIN_MOST = 25;
const PAIRS = 15;
const REPLAYS = 12;
const FAIR_MOST = 5;

interface Side {
  readonly id: TeamId;
  readonly men: Map<Position, RatedPlayer[]>;
  readonly model: NeedModel | null;
  readonly baseline: StarterMeans;
}

interface League {
  readonly data: FranchiseData;
  readonly limits: RosterLimits;
  readonly margin: number | null;
  readonly user: Side;
  readonly others: Side[];
  /** The user's needs as the games are played, whatever model the AI answers with. */
  readonly truth: NeedModel;
}

function leagueOf(state: FranchiseState, data: FranchiseData, margin: number | null, truth: NeedModel): League {
  const limits = rosterLimits(data);
  const now = overalls(currentPlayers(state), data.overallWeights);
  const drafted = overalls(state.players, data.overallWeights);
  const position = new Map(state.players.map((p) => [p.id, p.position]));
  // Hurt men are hurt in both; M4's model doesn't look.
  const hurt = { ...state, settings: { ...state.settings, roster: { depth: true, rotation: true, injuries: true } } };
  const out = (id: string): number => gamesLeft(hurt, id);
  const side = (id: TeamId): Side => {
    const men = new Map<Position, RatedPlayer[]>(POSITIONS.map((p) => [p, []]));
    for (const x of state.rosters[id] ?? []) (men.get(position.get(x) as Position) as RatedPlayer[]).push({ id: x, position: position.get(x) as Position, overall: now.get(x) as number, out: out(x) });
    const model = needModel(state, data, id);
    return { id, men, model: model === null || margin === null ? model : { ...model, requiredMargin: margin }, baseline: starterMeans(draftedBy(state, id).map((x) => ({ id: x, position: position.get(x) as Position, overall: drafted.get(x) as number })), limits) };
  };
  const user = state.settings.userTeam;
  return { data, limits, margin, user: side(user), others: state.teams.filter((t) => t.id !== user).map((t) => side(t.id)), truth };
}

const swap = (men: readonly RatedPlayer[], out: readonly RatedPlayer[], into: readonly RatedPlayer[], p: Position): RatedPlayer[] => [...men.filter((x) => !out.includes(x)), ...into.filter((x) => x.position === p)];
const touched = (give: readonly RatedPlayer[], get: readonly RatedPlayer[]): Position[] => [...new Set([...give, ...get].map((x) => x.position))];

/** The partner's answer and gap. Only the positions the offer touches are valued: the rest cancel. Games left are not counted again with the new team, which can move one by a bye. */
function ask(l: League, them: Side, give: readonly RatedPlayer[], get: readonly RatedPlayer[]): { readonly code: string; readonly gap: number } {
  const ps = touched(give, get);
  for (const p of ps) {
    const { min, max } = l.limits[p];
    const d = give.filter((x) => x.position === p).length - get.filter((x) => x.position === p).length;
    const [mine, theirs] = [(l.user.men.get(p) as RatedPlayer[]).length - d, (them.men.get(p) as RatedPlayer[]).length + d];
    if (mine < min || mine > max || theirs < min || theirs > max) return { code: "invalidRoster", gap: 0 };
  }
  const before = ps.flatMap((p) => them.men.get(p) as RatedPlayer[]);
  const after = ps.flatMap((p) => swap(them.men.get(p) as RatedPlayer[], get, give, p));
  const side = sideValue(them.id, before, after, l.limits, l.data.tradeAi, them.model);
  return { code: aiAnswer(side, before, after, them.baseline, l.limits, l.data.tradeAi, them.model).code, gap: side.gap };
}

const starterCount = (l: League): number => POSITIONS.reduce((s, p) => s + l.limits[p].min, 0);

type Aim = "starters" | "field" | "value";
const AIMS: readonly Aim[] = ["starters", "field", "value"];

/** What the offer adds to the user's mean overall (or value) over his remaining games. */
function rise(l: League, aim: Aim, give: readonly RatedPlayer[], get: readonly RatedPlayer[]): number {
  let sum = 0;
  for (const p of touched(give, get)) {
    const men = l.user.men.get(p) as RatedPlayer[];
    sum += worth(l, aim, p, swap(men, give, get, p)) - worth(l, aim, p, men);
  }
  return sum;
}

function worth(l: League, aim: Aim, p: Position, men: readonly RatedPlayer[]): number {
  if (aim === "starters") return ((startersMean(men, p, l.limits, l.truth) as number) * l.limits[p].min) / starterCount(l);
  const needs = rosterNeeds(men, l.truth);
  if (aim === "value") return men.reduce((t, m) => t + baseValue(l.data.tradeAi, m) * (needs.get(m.id)?.share ?? 0) * (needs.get(m.id)?.available ?? 0), 0) / 22;
  // 22 men on the field; kickers and punters are not on a run or pass snap.
  return p === "K" || p === "P" ? 0 : men.reduce((t, m) => t + m.overall * (needs.get(m.id)?.share ?? 0) * (needs.get(m.id)?.available ?? 0), 0) / 22;
}

function apply(l: League, them: Side, give: readonly RatedPlayer[], get: readonly RatedPlayer[]): void {
  for (const p of touched(give, get)) {
    l.user.men.set(p, swap(l.user.men.get(p) as RatedPlayer[], give, get, p));
    them.men.set(p, swap(them.men.get(p) as RatedPlayer[], get, give, p));
  }
}

const all = (s: Side): RatedPlayer[] => POSITIONS.flatMap((p) => s.men.get(p) as RatedPlayer[]);

function offers(l: League, s: Sums, key: string): void {
  const mine = all(l.user);
  for (const them of l.others) {
    const theirs = all(them);
    const starters = projectedStarters(theirs, l.limits);
    for (const x of mine) {
      for (const y of theirs) {
        const { code } = ask(l, them, [x], [y]);
        if (code === "invalidRoster") continue;
        const yes = code === "accepted";
        const tally = (name: string, when: boolean): void => {
          if (!when) return;
          add(s, `${key}.${name}.n`, 1);
          if (yes) add(s, `${key}.${name}.yes`, 1);
        };
        tally("offers", true);
        const same = x.position === y.position;
        tally("quarterbacks", same && x.position === "QB");
        tally("quarterbacksUp", same && x.position === "QB" && y.overall > x.overall);
        tally("giveHurt", (x.out ?? 0) > 0);
        tally("getHurt", (y.out ?? 0) > 0);
        if (!starters.has(y.id)) continue;
        const men = swap(them.men.get(x.position) as RatedPlayer[], [y], [x], x.position);
        const sits = !projectedStarters(men, l.limits).has(x.id);
        tally((y.out ?? 0) > 0 ? "hurtForBench" : "starterForBench", sits);
        const covers = sits && (x.out ?? 0) === 0 && (y.out ?? 0) === 0 && projectedStarters(men.filter((m) => (m.out ?? 0) === 0), l.limits).has(x.id);
        tally("benchCovers", covers);
        const better = x.overall - y.overall;
        if (same && !sits && better >= 0 && better <= FAIR_MOST && x.out === 0 && y.out === 0) tally(`fair${better}`, true);
      }
    }
  }
}

function chain(l: League, aim: Aim): { readonly rise: number; readonly trades: number } {
  let sum = 0;
  let trades = 0;
  for (; trades < CHAIN_MOST; trades++) {
    let best: { up: number; them: Side; give: RatedPlayer[]; get: RatedPlayer[] } | null = null;
    const look = (them: Side, give: RatedPlayer[], get: RatedPlayer[], up: number): void => {
      if (up >= CHAIN_STOP && (best === null || up > best.up) && ask(l, them, give, get).code === "accepted") best = { up, them, give, get };
    };
    for (const them of l.others) {
      const pairs: { x: RatedPlayer; y: RatedPlayer; up: number; gap: number }[] = [];
      for (const x of all(l.user)) for (const y of all(them)) {
        const a = ask(l, them, [x], [y]);
        if (a.code === "invalidRoster" && x.position === y.position) continue;
        const up = rise(l, aim, [x], [y]);
        pairs.push({ x, y, up, gap: a.gap });
        if (a.code === "accepted") look(them, [x], [y], up);
      }
      const forHim = [...pairs].sort((a, b) => b.up - a.up).slice(0, PAIRS);
      const forThem = [...pairs].sort((a, b) => b.gap + 20 * b.up - a.gap - 20 * a.up).slice(0, PAIRS);
      for (const a of forHim) for (const b of forThem) if (a.x !== b.x && a.y !== b.y) look(them, [a.x, b.x], [a.y, b.y], rise(l, aim, [a.x, b.x], [a.y, b.y]));
    }
    if (best === null) break;
    const { up, them, give, get } = best as { up: number; them: Side; give: RatedPlayer[]; get: RatedPlayer[] };
    apply(l, them, give, get);
    sum += up;
  }
  return { rise: sum, trades };
}

/** The cheapest man of the user's an AI team takes for y, by his value as a starter; null when none is accepted. */
function price(l: League, them: Side, y: RatedPlayer): RatedPlayer | null {
  let best: RatedPlayer | null = null;
  for (const x of all(l.user)) if ((x.out ?? 0) === 0 && (best === null || baseValue(l.data.tradeAi, x) < baseValue(l.data.tradeAi, best)) && ask(l, them, [x], [y]).code === "accepted") best = x;
  return best;
}

function hurtMarket(l: League, state: FranchiseState, s: Sums, key: string): void {
  const rounds = l.data.playoffs.rounds.length + 1;
  for (const them of l.others) {
    const games = regularGamesLeft(state, them.id);
    const starters = projectedStarters(all(them), l.limits);
    for (const y of all(them)) {
      const out = y.out ?? 0;
      if (out === 0) continue;
      if (out >= games) {
        if (y.overall < 80) continue;
        add(s, `${key}.gone.n`, 1);
        if (out < games + rounds) add(s, `${key}.gone.playoffs`, 1);
        const x = price(l, them, y);
        if (x !== null) {
          add(s, `${key}.gone.sold`, 1);
          add(s, `${key}.gone.price`, x.overall);
        }
      } else if (starters.has(y.id)) {
        const now = price(l, them, y);
        const well: RatedPlayer = { ...y, out: 0 };
        const p = y.position;
        const men = new Map(them.men).set(p, (them.men.get(p) as RatedPlayer[]).map((m) => (m === y ? well : m)));
        const later = price(l, { ...them, men }, well);
        if (now === null || later === null) continue;
        add(s, `${key}.discount.n`, 1);
        add(s, `${key}.discount.now`, baseValue(l.data.tradeAi, now));
        add(s, `${key}.discount.later`, baseValue(l.data.tradeAi, later));
        add(s, `${key}.discount.out`, out / games);
      }
    }
  }
}

const m4 = (state: FranchiseState): FranchiseState => {
  const { roster: _roster, ...settings } = state.settings;
  void _roster;
  return { ...state, settings };
};

function drafted(data: FranchiseData, seed: number): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, roster: { depth: true, rotation: true, injuries: true } }), `seed ${seed}`);
  return must(runDraft(must(setAutoDraft(made, true), "auto"), data), "draft").state;
}

function measure(data: FranchiseData, seed: number, margins: readonly number[]): Sums {
  const s: Sums = {};
  let state = drafted(data, seed);
  for (let week = 1; week <= Math.max(...WHEN); week++) {
    if ((WHEN as readonly number[]).includes(week)) {
      for (const [name, at, margin] of [["before", m4(state), null], ...margins.map((m) => [`after ${m}`, state, m] as const)] as const) {
        const key = `${week}/${name}`;
        const truth = needModel(state, data, USER_TEAM) as NeedModel;
        const l = leagueOf(at, data, margin, truth);
        offers(l, s, key);
        hurtMarket(l, state, s, key);
        for (const aim of ["starters", "value"] as const) {
          const c = chain(leagueOf(at, data, margin, truth), aim);
          s[`${key}.${aim}.rise`] = c.rise;
          s[`${key}.${aim}.trades`] = c.trades;
        }
      }
    }
    state = must(simFranchiseWeek(state, data, { includeUser: true }), `week ${week}`).state;
  }
  return s;
}

function rostersOf(l: League): Record<TeamId, string[]> {
  return Object.fromEntries([l.user, ...l.others].map((t) => [t.id, all(t).map((p) => p.id)]));
}

function strength(data: FranchiseData, seed: number, margins: readonly number[]): Sums {
  const s: Sums = {};
  const state = drafted(data, seed);
  const kit = stateKit(state, data);
  const truth = needModel(state, data, USER_TEAM) as NeedModel;
  const play = (rosters: FranchiseState["rosters"]): number => {
    const now = { ...state, rosters };
    let margin = 0;
    let games = 0;
    for (const g of state.season.schedule.filter((x) => x.home === USER_TEAM || x.away === USER_TEAM)) {
      const setup = gameSetup(now, data, g);
      for (let i = 0; i < REPLAYS; i++) {
        const { home, away } = playFranchiseGame(now, data, { ...setup, seed: setup.seed - i }, kit).final.score;
        margin += g.home === USER_TEAM ? home - away : away - home;
        games++;
      }
    }
    return margin / games;
  };
  const base = play(state.rosters);
  s["base"] = base;
  for (const [name, at, margin] of [["before", m4(state), null], ...margins.map((m) => [`after ${m}`, state, m] as const)] as const) {
    for (const aim of AIMS) {
      const l = leagueOf(at, data, margin, truth);
      s[`${name}.${aim}.rise`] = chain(l, aim).rise;
      s[`${name}.${aim}.margin`] = play(rostersOf(l)) - base;
    }
  }
  return s;
}

function reportStrength(rows: readonly Sums[], margins: readonly number[]): void {
  const stats = (k: string): string => {
    const xs = rows.map((x) => x[k] as number);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return `${mean.toFixed(2)} (${Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1) / xs.length).toFixed(2)})`;
  };
  console.log(`His margin a game with the drafted rosters: ${stats("base")}`);
  for (const name of ["before", ...margins.map((m) => `after ${m}`)]) for (const aim of AIMS) console.log(`  ${name}, chain for ${aim}: +${stats(`${name}.${aim}.rise`)} ${aim === "value" ? "value" : "overall"}, ${stats(`${name}.${aim}.margin`)} points a game`);
}

function report(rows: readonly Sums[], margins: readonly number[]): void {
  const sum = total(rows);
  const at = (k: string): number => sum[k] ?? 0;
  const pct = (k: string): string => `${((100 * at(`${k}.yes`)) / Math.max(1, at(`${k}.n`))).toFixed(1)}% of ${at(`${k}.n`)}`;
  for (const week of WHEN) {
    console.log(`\nOpen week ${week}`);
    for (const name of ["before", ...margins.map((m) => `after ${m}`)]) {
      const k = `${week}/${name}`;
      console.log(`  ${name}: accepted ${pct(`${k}.offers`)}; starterForBench ${at(`${k}.starterForBench.yes`)} (${((100 * at(`${k}.starterForBench.yes`)) / Math.max(1, at(`${k}.offers.yes`))).toFixed(2)}% of accepted; by league ${rows.map((r) => `${r[`${k}.starterForBench.yes`] ?? 0}/${r[`${k}.offers.yes`] ?? 0}`).join(" ")}), of them starting now for a hurt man ${at(`${k}.benchCovers.yes`)}`);
      console.log(`    fair, his man 0 to ${FAIR_MOST} better: ${Array.from({ length: FAIR_MOST + 1 }, (_, i) => pct(`${k}.fair${i}`)).join(", ")}; quarterbacks ${pct(`${k}.quarterbacks`)}, he gets the better one ${pct(`${k}.quarterbacksUp`)}; gives a hurt man ${pct(`${k}.giveHurt`)}, gets one ${pct(`${k}.getHurt`)}`);
      console.log(`    chain, ${(["starters", "value"] as const).map((a) => `${a} +${(at(`${k}.${a}.rise`) / rows.length).toFixed(2)} (most ${Math.max(...rows.map((r) => r[`${k}.${a}.rise`] ?? 0)).toFixed(2)}) in ${(at(`${k}.${a}.trades`) / rows.length).toFixed(1)} trades`).join(", ")}; hurtForBench ${at(`${k}.hurtForBench.yes`)}; out for the season, 80 or better: ${at(`${k}.gone.n`)}, ${at(`${k}.gone.sold`)} for sale at a mean overall of ${(at(`${k}.gone.price`) / Math.max(1, at(`${k}.gone.sold`))).toFixed(1)}, ${at(`${k}.gone.playoffs`)} could be back for the playoffs; hurt starter's price ${(at(`${k}.discount.now`) / Math.max(1, at(`${k}.discount.n`))).toFixed(1)}, healthy ${(at(`${k}.discount.later`) / Math.max(1, at(`${k}.discount.n`))).toFixed(1)} (${at(`${k}.discount.n`)}, out for ${((100 * at(`${k}.discount.out`)) / Math.max(1, at(`${k}.discount.n`))).toFixed(0)}% of the games)`);
    }
  }
}

function time(data: FranchiseData, seed: number): void {
  let state = drafted(data, seed);
  for (let week = 1; week <= 5; week++) state = must(simFranchiseWeek(state, data, { includeUser: true }), `week ${week}`).state;
  const mine = state.rosters[USER_TEAM] as readonly string[];
  const others = state.teams.filter((t) => t.id !== USER_TEAM);
  const list: TradeOffer[] = Array.from({ length: 600 }, (_, i) => {
    const partner = (others[i % others.length] as (typeof others)[number]).id;
    return { partner, give: [mine[(7 * i) % mine.length] as string], get: [(state.rosters[partner] as readonly string[])[(11 * i) % 53 % (state.rosters[partner] as readonly string[]).length] as string] };
  });
  for (let round = 0; round < 3; round++) {
    for (const [name, s] of [["before", m4(state)], ["after", state]] as const) {
      const t0 = performance.now();
      for (const o of list) evaluateTrade(s, data, o);
      console.log(`${name}: ${((performance.now() - t0) / list.length).toFixed(2)} ms an offer`);
    }
  }
}

async function main(): Promise<void> {
  const text = (name: string): string | undefined => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const from = Number(text("from") ?? 100001);
  const mode = text("mode") ?? "report";
  if (mode === "time") return time(loadFranchise(), from);
  if (mode !== "report" && mode !== "strength") throw new Error(`--mode is report, strength or time, got ${mode}`);
  const seeds = text("seeds")?.split(",").map(Number) ?? Array.from({ length: Number(text("count") ?? 6) }, (_, i) => from + i);
  const margins = (text("margins") ?? String(loadFranchise().tradeAi.rotation.requiredMargin)).split(",").map(Number);
  const rows = await overWorkers(fileURLToPath(import.meta.url), seeds, Number(text("jobs") ?? 4), { margins, mode });
  console.log(`Franchise seeds ${seeds.join(", ")}: before is M4's model, after M5's at each margin`);
  if (mode === "report") report(rows, margins);
  else reportStrength(rows, margins);
}

if (isMainThread) await main();
else {
  const data = loadFranchise();
  const job = workerData as { seeds: number[]; margins: number[]; mode: string };
  for (const seed of job.seeds) parentPort?.postMessage({ seed, sums: (job.mode === "report" ? measure : strength)(data, seed, job.margins) });
}
