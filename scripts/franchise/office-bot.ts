// The exploit bot (M6 B, acceptance test B7, docs/specs/m6b-trade-answers-build.md): how much a user
// who can read every AI team's opinion gains by trading, with opinions on and off. Simulated
// leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/office-bot.ts --from <seed> --count <n> [--mode both|on|off] [--jobs 2] [--shard 1/4] [--gain-only] [--sign] [--bank] [--training | --app [--healthy]] [--office <office.json>]
//   node --import ./scripts/engine/register.mjs scripts/franchise/office-bot.ts --merge <output file> ...
//
// Per seed: a franchise of 32 teams with roster moves on, every team auto-drafted, the user T00. Before
// each open week through the deadline the bot makes the accepted trade that raises its own mean the
// most, and repeats until none raises it or it has made 10 that week. Its mean is the public overall
// of its 33 projected starters, unrounded. Then the week is simmed, the user's game too.
//
// The search is complete, not sampled: every 1 for 1 with every partner, then every 2 for 1 made of a
// refused 1 for 1 that would beat the best accepted one and any second player of the user's. Equal
// raises go to the trade that costs the user's roster the least by the public model. The partner's
// sums are done here (a full evaluateTrade a pair would take hours) from the team's own eye
// (opinion.ts), and every trade made goes through proposeTrade: an offer the sums call accepted and
// the sim refuses stops the run.
//
// --sign is a second attack, reported beside B7 and never judged by its band. The bot also signs free
// players: before each trade it makes every signing that raises its mean, the best first, cutting the
// man whose loss costs it least when it is full. So it picks up whoever a partner cut after
// misreading him, in the same week. It also looks for offers made to force such a cut: any 2 for 1,
// and any 3 for 1 out of its own bench, that makes a partner cut a man who would start for the bot,
// counted with him signed. Signings stop with trading. Its trades still stop at 10 a week.
//
// --bank is a third attack, also reported beside B7. Each week the bot first makes 1 for 1s that raise
// its roster's value by the public model without lowering its starters, the biggest raise first, until
// there is none, and only then trades for its starters as above. Up to 100 trades a week in all. It
// buys what a team underrates to sell it where it is worth more.
//
// --training turns M5 training on, as every new franchise in the app has it. The AI teams train; the
// user names nobody. Ratings are then the trained ones, in the gain too. Reported beside B7, not judged.
//
// --app plays the franchise as the app creates one: training, depth, rotation and injuries on, and the
// app's standouts and close calls. The partner's sums then use its need model (need.ts): what each man
// it holds or is offered would play, and for how many of its games, with the games a newcomer misses
// counted with it. Who it cuts still goes by the starter and bench factors, as in fill.ts. The band is
// judged as without it, on seeds 2001 to 2100, run once. The bot's mean is still the public overall of
// its projected starters, hurt or not. An offer the sums call accepted and the sim refuses is reported
// on stderr and passed over, so one can't stop a long run.
//
// --healthy, with --app, is the same bot, but it never trades for a man who is out. An AI team values a
// man by the games he can still play, and the bot's mean counts him in full, so without this it buys
// stars who are out for the season for next to nothing and its gain is mostly them. The gate
// for --app is both runs, with it and without.
//
// Gain = the mean when trading closes minus the mean after the draft. Win% is the user's whole
// regular season, a tie counting half (through the deadline only with --gain-only, which stops there).
// With both modes and every seed it ends with the band, set before the first run and never moved: median
// gain on at most 2.0 above off, and at most 5.0. Tuning uses seeds 1 to 20. The gates are
// 1001 to 1100, and 2001 to 2100 with --app; no other run prints a verdict.
// --shard k/n takes every nth seed from the kth; --merge reads the per-seed lines of saved outputs and
// prints the summary over all of them.

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { PLAY_CLOSE_CALLS, PLAY_STANDOUTS } from "../../packages/app/src/engine/playSettings";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { CreateFranchiseOptions, FranchiseData, FranchiseState, TeamId, TradeOffer } from "../../packages/shared/src/franchise";
import { createFranchise, currentPlayers, draftedBy, freeAgents, makeMove, needModel, overalls, playerIndex, proposeTrade, publicEye, rosterLimits, runDraft, setAutoDraft, simFranchiseWeek, standings, startersMean, tradeWindow } from "../../packages/sim/src/franchise/index";
import type { Eye, NeedModel, RatedPlayer } from "../../packages/sim/src/franchise/index";
import { gamesLeftWith } from "../../packages/sim/src/franchise/injuries";
import { opinionsOn, teamEye } from "../../packages/sim/src/franchise/opinion";
import { byOverallThenId } from "../../packages/sim/src/franchise/overall";
import { FRANCHISE_FILES, loadFranchise, readJson } from "./data";
import { must, USER_TEAM } from "./season";

const TRADES_A_WEEK = 10;
const BANK_TRADES_A_WEEK = 100;
/** B7's band, in points of mean projected-starter overall. */
const BAND = { overOff: 2, most: 5 } as const;
/** Slack for float sums against the margin. */
const EPSILON = 1e-5;

type Mode = "on" | "off";
/** "trades" is the bot B7 judges. */
type Attack = "trades" | "sign" | "bank";
/** How the franchises are made: with roster moves alone, with training too, or as the app makes them. */
type Setup = "plain" | "training" | "app";
/** The first of the 100 seeds each setup is judged on; any other run prints no verdict. With --app the gate is two runs, with --healthy and without. */
const GATE_FROM = { plain: 1001, app: 2001 } as const;
const GATE_COUNT = 100;
const HEALTHY_LABEL = ", never trading for a man who is out";
const SETUP_LABEL: Readonly<Record<Setup, string>> = { plain: "", training: ", training on (not B7)", app: ", as the app creates franchises" };
const ATTACK_LABEL: Readonly<Record<Attack, string>> = { trades: "trades only", sign: "trades and signings (not B7)", bank: "value first, then starters (not B7)" };

interface Run {
  readonly seed: number;
  readonly mode: Mode;
  readonly before: number;
  readonly gain: number;
  readonly trades: number;
  readonly uneven: number;
  /** With --sign: players signed, how many of them an AI team had cut, and trades made to force a cut. */
  readonly signed: number;
  readonly pickedUp: number;
  readonly forced: number;
  readonly winPct: number;
}

type Lists = Readonly<Record<Position, readonly RatedPlayer[]>>;

/** A roster by position in depth order. */
function byPosition(roster: readonly RatedPlayer[]): Lists {
  return Object.fromEntries(POSITIONS.map((p) => [p, roster.filter((x) => x.position === p).sort(byOverallThenId)])) as unknown as Lists;
}

const change = (list: readonly RatedPlayer[], out: readonly RatedPlayer[], add: readonly RatedPlayer[]): RatedPlayer[] => [...list.filter((x) => !out.includes(x)), ...add].sort(byOverallThenId);

/** A team's least valued player it may cut: his value, and what cutting him does to the team's. */
interface Cut {
  readonly value: number;
  readonly id: string;
  readonly change: number;
}

/** A position's list after a change, and what has been worked out from it: the search asks the same ones over and over. */
interface Changed {
  readonly list: readonly RatedPlayer[];
  value?: number;
  starters?: number;
  least?: Cut | null;
}

/** One team as the search sees it: its lists, and what a change at one position does to its value or its starters. */
class Side {
  readonly lists: Lists;
  private readonly bases = new Map<string, number>();
  private readonly now = new Map<Position, number>();
  private readonly cuts = new Map<Position, Cut | null>();
  private readonly min: Readonly<Record<Position, number>>;
  private readonly eye: Eye;
  private readonly model: NeedModel | null;
  private readonly missed: (id: string) => number;
  private readonly outs = new Map<string, number>();
  private readonly changes = new Map<string, Changed>();
  /** `missed`: how many of this team's games a man misses, whoever he plays for now. Read with a model only. */
  constructor(roster: readonly RatedPlayer[], min: Readonly<Record<Position, number>>, eye: Eye, model: NeedModel | null = null, missed: (id: string) => number = () => 0) {
    this.min = min;
    this.eye = eye;
    this.model = model;
    this.missed = missed;
    this.lists = byPosition(roster);
    for (const p of POSITIONS) this.now.set(p, this.sum(this.lists[p], p));
  }
  private out(id: string): number {
    let n = this.outs.get(id);
    if (n === undefined) this.outs.set(id, (n = this.missed(id)));
    return n;
  }
  /** These men with the games they miss here, for startersMean. */
  withOut(list: readonly RatedPlayer[]): readonly RatedPlayer[] {
    return this.model === null ? list : list.map((x) => ({ ...x, out: this.out(x.id) }));
  }
  private sum(list: readonly RatedPlayer[], p: Position): number {
    let s = 0;
    if (this.model !== null) {
      this.model.at(p, list.map((x) => this.out(x.id))).forEach((need, i) => {
        s += this.base(list[i] as RatedPlayer) * need.share * need.available * (i < this.min[p] ? this.eye.starterFactor : 1);
      });
      return s;
    }
    list.forEach((x, i) => {
      s += this.base(x) * this.eye.factor(i < this.min[p] ? "starter" : "bench");
    });
    return s;
  }
  private base(x: RatedPlayer): number {
    let b = this.bases.get(x.id);
    if (b === undefined) this.bases.set(x.id, (b = this.eye.base(x)));
    return b;
  }
  count(p: Position): number {
    return this.lists[p].length;
  }
  private after(p: Position, out: readonly RatedPlayer[], add: readonly RatedPlayer[]): Changed {
    let key: string = p;
    for (const x of out) key += `-${x.id}`;
    for (const x of add) key += `+${x.id}`;
    let got = this.changes.get(key);
    if (got === undefined) this.changes.set(key, (got = { list: change(this.lists[p], out, add) }));
    return got;
  }
  /** The change in the team's value from these players leaving and joining at `p`. */
  value(p: Position, out: readonly RatedPlayer[], add: readonly RatedPlayer[]): number {
    const got = this.after(p, out, add);
    return (got.value ??= this.sum(got.list, p) - (this.now.get(p) as number));
  }
  /** The change in the team's value when it cuts its least valued player at a position above its minimum (fill.ts leastMan), after `lists` replace its own. */
  cut(lists: Readonly<Partial<Record<Position, readonly RatedPlayer[]>>>): Cut | null {
    let least: Cut | null = null;
    for (const p of POSITIONS) {
      const list = lists[p];
      let at = list === undefined ? this.cuts.get(p) : undefined;
      if (at === undefined) {
        at = this.leastAt(list ?? this.lists[p], p);
        if (list === undefined) this.cuts.set(p, at);
      }
      if (at !== null && (least === null || at.value < least.value || (at.value === least.value && at.id < least.id))) least = at;
    }
    return least;
  }
  /** `cut`, after `get` leaves and `give` joins. */
  cutAfter(give: readonly RatedPlayer[], get: RatedPlayer): Cut | null {
    let least: Cut | null = null;
    for (const p of POSITIONS) {
      const add = give.filter((x) => x.position === p);
      let at: Cut | null | undefined;
      if (add.length > 0 || get.position === p) {
        const got = this.after(p, get.position === p ? [get] : [], add);
        at = got.least;
        if (at === undefined) got.least = at = this.leastAt(got.list, p);
      } else {
        at = this.cuts.get(p);
        if (at === undefined) this.cuts.set(p, (at = this.leastAt(this.lists[p], p)));
      }
      if (at !== null && (least === null || at.value < least.value || (at.value === least.value && at.id < least.id))) least = at;
    }
    return least;
  }
  private leastAt(list: readonly RatedPlayer[], p: Position): Cut | null {
    if (list.length <= this.min[p]) return null;
    const value = (x: RatedPlayer, i: number): number => this.base(x) * this.eye.factor(i < this.min[p] ? "starter" : "bench");
    const least = list.map((x, i) => ({ x, value: value(x, i) })).reduce((a, b) => (b.value < a.value || (b.value === a.value && b.x.id < a.x.id) ? b : a));
    return { value: least.value, id: least.x.id, change: this.sum(list.filter((x) => x !== least.x), p) - this.sum(list, p) };
  }
  /** The change in the sum of the projected starters' public overalls at `p`. */
  starters(p: Position, out: readonly RatedPlayer[], add: readonly RatedPlayer[]): number {
    const top = (list: readonly RatedPlayer[]): number => list.slice(0, this.min[p]).reduce((s, x) => s + x.overall, 0);
    const got = this.after(p, out, add);
    return (got.starters ??= top(got.list) - top(this.lists[p]));
  }
}

/** A team's side: how it values its men, by its need model when the franchise has one. */
function sideOf(state: FranchiseState, data: FranchiseData, teamId: TeamId, roster: readonly RatedPlayer[], eye: Eye): Side {
  return new Side(roster, minimums(data), eye, needModel(state, data, teamId), (id) => gamesLeftWith(state, id, teamId));
}

/** The least a partner must gain. */
const marginOf = (model: NeedModel | null, data: FranchiseData): number => model?.requiredMargin ?? data.tradeAi.requiredMargin;

interface Partner {
  readonly id: TeamId;
  readonly model: NeedModel | null;
  readonly side: Side;
  readonly baseline: Readonly<Partial<Record<Position, number>>>;
  /** Value of each user player joining alone, and of each own player leaving alone. */
  readonly joins: ReadonlyMap<string, number>;
  readonly leaves: ReadonlyMap<string, number>;
}

interface Candidate {
  readonly partner: Partner;
  readonly give: readonly RatedPlayer[];
  readonly get: RatedPlayer;
  /** Points added to the sum of the user's starters. */
  readonly raise: number;
  /** The change in the user's roster value by the public model, for ties. */
  readonly keeps: number;
  /** The partner's change in value, its cut counted and any signing not. */
  readonly gap: number;
}

const best = (a: Candidate, b: Candidate): number => b.raise - a.raise || b.keeps - a.keeps;

interface Made {
  readonly state: FranchiseState;
  readonly uneven: boolean;
  /** Points added to the sum of the user's starters, a forced cut's signing counted. */
  readonly raise: number;
}

/**
 * The accepted trade that raises the user's mean the most, made; null when none raises it. With `bank`
 * it is the 1 for 1 that raises his roster's public value the most and doesn't lower his mean.
 * With `healthy` he never gets a man who is out.
 */
export function bestTrade(state: FranchiseState, data: FranchiseData, bank = false, healthy = false): Made | null {
  const limits = rosterLimits(data);
  // Every team's margin is the same.
  const margin = marginOf(needModel(state, data, USER_TEAM), data);
  const { maxStarterDrop } = data.tradeAi.need;
  const players = currentPlayers(state);
  const index = playerIndex(players);
  const ovr = overalls(players, data.overallWeights);
  // The createsNeed baseline is the end of the draft: drafted ratings.
  const drafted = overalls(state.players, data.overallWeights);
  const rate = (ids: readonly string[]): RatedPlayer[] => ids.map((id) => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number }));
  const plain = publicEye(data.tradeAi);
  const roster = rate(state.rosters[USER_TEAM] ?? []);
  const user = sideOf(state, data, USER_TEAM, roster, plain);
  const loses = new Map(roster.map((p) => [p.id, { raise: user.starters(p.position, [p], []), keeps: user.value(p.position, [p], []) }]));

  /** The user's side of a trade: whether it leaves him legal, and what it does for him. */
  const forUser = (give: readonly RatedPlayer[], get: RatedPlayer, gains: { readonly raise: number; readonly keeps: number }): { readonly raise: number; readonly keeps: number } | null => {
    for (const p of new Set([get.position, ...give.map((x) => x.position)])) {
      const n = user.count(p) - give.filter((x) => x.position === p).length + (get.position === p ? 1 : 0);
      if (n < limits[p].min || n > limits[p].max) return null;
    }
    const mixed = give.some((x) => x.position === get.position) || new Set(give.map((x) => x.position)).size < give.length;
    if (!mixed) return give.reduce((s, x) => ({ raise: s.raise + (loses.get(x.id)?.raise ?? 0), keeps: s.keeps + (loses.get(x.id)?.keeps ?? 0) }), gains);
    let raise = 0;
    let keeps = 0;
    for (const p of new Set([get.position, ...give.map((x) => x.position)])) {
      const out = give.filter((x) => x.position === p);
      const add = get.position === p ? [get] : [];
      raise += user.starters(p, out, add);
      keeps += user.value(p, out, add);
    }
    return { raise, keeps };
  };
  /** The partner's change in value, before any cut or signing. */
  const forPartner = (t: Partner, give: readonly RatedPlayer[], get: RatedPlayer): number => {
    const mixed = give.some((x) => x.position === get.position) || new Set(give.map((x) => x.position)).size < give.length;
    if (!mixed) return give.reduce((s, x) => s + (t.joins.get(x.id) as number), t.leaves.get(get.id) as number);
    let s = 0;
    for (const p of new Set([get.position, ...give.map((x) => x.position)])) s += t.side.value(p, get.position === p ? [get] : [], give.filter((x) => x.position === p));
    return s;
  };
  /**
   * Whether losing `get` leaves the partner short there, on public overalls, an empty spot a replacement.
   * With a model the men who join count too: one with fewer games to miss plays hurt before a better one.
   */
  const short = (t: Partner, give: readonly RatedPlayer[], get: RatedPlayer): boolean => {
    if (t.model === null) return shortAt(t, get.position, give, get);
    return [...new Set([get.position, ...give.map((x) => x.position)])].some((p) => shortAt(t, p, give, get));
  };
  const shortAt = (t: Partner, p: Position, give: readonly RatedPlayer[], get: RatedPlayer): boolean => {
    const list = change(t.side.lists[p], [get], give.filter((x) => x.position === p));
    while (list.length < limits[p].min) list.push({ id: `~${list.length}`, position: p, overall: data.office.replacement[p] });
    const after = startersMean(t.side.withOut(list), p, limits, t.model) as number;
    const now = startersMean(t.side.withOut(t.side.lists[p]), p, limits, t.model) as number;
    return after < now && (t.baseline[p] ?? now) - after > maxStarterDrop + EPSILON;
  };
  const offer = (c: Candidate): TradeOffer => ({ partner: c.partner.id, give: c.give.map((x) => x.id), get: [c.get.id] });

  const taken: Candidate[] = [];
  const missed: Candidate[] = [];
  for (const team of state.teams) {
    if (team.id === USER_TEAM) continue;
    const theirs = rate(state.rosters[team.id] ?? []);
    const side = sideOf(state, data, team.id, theirs, opinionsOn(state) ? teamEye(state, data, team.id) : plain);
    const first = byPosition(rate(draftedBy(state, team.id)).map((p) => ({ ...p, overall: drafted.get(p.id) as number })));
    const t: Partner = {
      id: team.id,
      model: needModel(state, data, team.id),
      side,
      baseline: Object.fromEntries(POSITIONS.flatMap((p) => (first[p].length === 0 ? [] : [[p, startersMean(first[p], p, limits)]]))) as Partial<Record<Position, number>>,
      joins: new Map(roster.map((x) => [x.id, side.value(x.position, [], [x])])),
      leaves: new Map(theirs.map((x) => [x.id, side.value(x.position, [x], [])])),
    };
    for (const get of theirs) {
      if (healthy && gamesLeftWith(state, get.id, USER_TEAM) > 0) continue;
      const gains = { raise: user.starters(get.position, [], [get]), keeps: user.value(get.position, [], [get]) };
      if (gains.raise <= 0 && !bank) continue;
      for (const mine of roster) {
        const own = forUser([mine], get, gains);
        if (own === null || (bank ? own.raise < 0 || own.keeps <= EPSILON : own.raise <= 0)) continue;
        const c: Candidate = { partner: t, give: [mine], get, ...own, gap: forPartner(t, [mine], get) };
        const over = mine.position !== get.position && side.count(mine.position) + 1 > limits[mine.position].max;
        if (!over && c.gap >= margin - EPSILON && !short(t, c.give, get)) taken.push(c);
        else missed.push(c);
      }
    }
  }

  /** The first of these, best first, that the sim accepts. `sure`: the sums are complete, so a refusal is this script's mistake. */
  const firstAccepted = (list: Candidate[], sure: (c: Candidate) => boolean): { readonly c: Candidate; readonly made: Made } | null => {
    for (const c of list.sort(bank ? (a, b) => b.keeps - a.keeps || b.raise - a.raise : best)) {
      const r = proposeTrade(state, data, offer(c));
      if (r.answer.code === "accepted") return { c, made: { state: r.state, uneven: c.give.length > 1, raise: c.raise } };
      if (sure(c) && r.answer.code !== "noJerseyNumber") {
        const wrong = `seed ${state.seed}: the bot's sums accept ${JSON.stringify(offer(c))} at gap ${c.gap}, the sim answers ${JSON.stringify(r.answer)}`;
        if (c.partner.model === null) throw new Error(wrong);
        process.stderr.write(`${wrong}\n`);
      }
    }
    return null;
  };
  // A partner left under a minimum signs a replacement, which these sums leave out.
  const one = firstAccepted(taken, (c) => c.gap > margin + EPSILON && ((c.give[0] as RatedPlayer).position === c.get.position || c.partner.side.count(c.get.position) > limits[c.get.position].min));

  if (bank) return one?.made ?? null;

  const floor = one?.c.raise ?? 0;
  const pairs: Candidate[] = [];
  for (const m of missed) {
    if (m.raise <= floor) continue;
    const gains = { raise: user.starters(m.get.position, [], [m.get]), keeps: user.value(m.get.position, [], [m.get]) };
    for (const second of roster) {
      if (m.give.includes(second)) continue;
      const give = [m.give[0] as RatedPlayer, second];
      const own = forUser(give, m.get, gains);
      if (own === null || own.raise <= floor) continue;
      const gap = forPartner(m.partner, give, m.get) + (m.partner.side.cutAfter(give, m.get)?.change ?? 0);
      if (gap < margin - EPSILON || short(m.partner, give, m.get)) continue;
      pairs.push({ partner: m.partner, give, get: m.get, ...own, gap });
    }
  }
  // Likely, not sure: a cut can leave the partner short somewhere else, or a position over its maximum.
  return (firstAccepted(pairs, () => false) ?? one)?.made ?? null;
}

/** A team's roster, rated. */
function rosterOf(state: FranchiseState, data: FranchiseData, teamId: TeamId): RatedPlayer[] {
  const players = currentPlayers(state);
  const index = playerIndex(players);
  const ovr = overalls(players, data.overallWeights);
  return (state.rosters[teamId] ?? []).map((id) => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number }));
}

/** The public overalls of the user's projected starters. */
function starterOveralls(state: FranchiseState, data: FranchiseData): number[] {
  const limits = rosterLimits(data);
  const lists = byPosition(rosterOf(state, data, USER_TEAM));
  return POSITIONS.flatMap((p) => lists[p].slice(0, limits[p].min).map((x) => x.overall));
}

/** The unrounded mean public overall of the user's projected starters. */
const userMean = (state: FranchiseState, data: FranchiseData): number => mean(starterOveralls(state, data));

const minimums = (data: FranchiseData): Record<Position, number> => Object.fromEntries(POSITIONS.map((p) => [p, rosterLimits(data)[p].min])) as Record<Position, number>;

/** The signing that raises the user's mean the most, made, with a cut when he is full or over a maximum; null when none raises it. */
function bestSigning(state: FranchiseState, data: FranchiseData): { readonly state: FranchiseState; readonly playerId: string } | null {
  const limits = rosterLimits(data);
  const roster = rosterOf(state, data, USER_TEAM);
  const user = sideOf(state, data, USER_TEAM, roster, publicEye(data.tradeAi));
  const options: { readonly sign: string; readonly cut: string | null; readonly raise: number; readonly keeps: number }[] = [];
  for (const f of freeAgents(state, data)) {
    if (f.cutThisSeason) continue;
    const p = f.position;
    const man: RatedPlayer = { id: f.id, position: p, overall: f.overall };
    const raise = user.starters(p, [], [man]);
    if (raise <= 0) continue;
    if (roster.length < data.roster.rosterSize && user.count(p) < limits[p].max) options.push({ sign: f.id, cut: null, raise, keeps: user.value(p, [], [man]) });
    for (const c of roster) {
      const same = c.position === p;
      if (same ? false : user.count(c.position) <= limits[c.position].min || user.count(p) >= limits[p].max) continue;
      const total = same ? user.starters(p, [c], [man]) : raise + user.starters(c.position, [c], []);
      if (total > 0) options.push({ sign: f.id, cut: c.id, raise: total, keeps: same ? user.value(p, [c], [man]) : user.value(p, [], [man]) + user.value(c.position, [c], []) });
    }
  }
  for (const { sign, cut } of options.sort((a, b) => b.raise - a.raise || b.keeps - a.keeps)) {
    const r = makeMove(state, data, { sign, cut });
    if (r.answer.code === "accepted") return { state: r.state, playerId: sign };
    if (r.answer.code !== "noJerseyNumber") throw new Error(`seed ${state.seed}: signing ${sign} for ${String(cut)} was answered ${JSON.stringify(r.answer)}`);
  }
  return null;
}

/** The accepted offer that makes a partner cut a man worth starting, best counted with him signed, if that beats `floor`; null when none does. */
function forcedCut(state: FranchiseState, data: FranchiseData, floor: number): Made | null {
  const limits = rosterLimits(data);
  const min = minimums(data);
  const margin = marginOf(needModel(state, data, USER_TEAM), data);
  const roster = rosterOf(state, data, USER_TEAM);
  const plain = publicEye(data.tradeAi);
  const user = sideOf(state, data, USER_TEAM, roster, plain);
  const barred = new Set((state.moves ?? []).filter((m) => m.kind === "cut" && m.teamId === USER_TEAM && m.season === state.season.index).map((m) => m.playerId));
  const bench = roster.filter((x) => user.starters(x.position, [x], []) === 0);
  const gives: RatedPlayer[][] = [];
  roster.forEach((a, i) => roster.slice(i + 1).forEach((b) => gives.push([a, b])));
  bench.forEach((a, i) => bench.slice(i + 1).forEach((b, j) => bench.slice(i + j + 2).forEach((c) => gives.push([a, b, c]))));
  const found: { readonly offer: TradeOffer; readonly target: RatedPlayer; readonly raise: number; readonly keeps: number }[] = [];
  for (const team of state.teams) {
    if (team.id === USER_TEAM) continue;
    const theirs = rosterOf(state, data, team.id);
    const wanted = new Map(theirs.filter((x) => !barred.has(x.id) && user.starters(x.position, [], [x]) > 0).map((x) => [x.id, x]));
    const side = sideOf(state, data, team.id, theirs, opinionsOn(state) ? teamEye(state, data, team.id) : plain);
    for (const get of theirs) {
      const p = get.position;
      // Below its minimum the partner signs before it cuts, which these sums leave out; so does a target no offer can bring to the bottom.
      const without = { [p]: change(side.lists[p], [get], []) };
      if (side.count(p) <= min[p]) continue;
      const least = side.cut(without);
      const low = least === null ? null : wanted.get(least.id);
      const second = least === null ? null : side.cut({ ...without, ...cutFrom(side, without, least.id) });
      const next = second === null ? null : wanted.get(second.id);
      if (low === undefined && next === undefined) continue;
      for (const give of gives) {
        const lists: Partial<Record<Position, RatedPlayer[]>> = {};
        for (const q of new Set([p, ...give.map((x) => x.position)])) lists[q] = change(side.lists[q], q === p ? [get] : [], give.filter((x) => x.position === q));
        let gap = 0;
        for (const q of Object.keys(lists) as Position[]) gap += side.value(q, q === p ? [get] : [], give.filter((x) => x.position === q));
        const gone: string[] = [];
        for (let k = 1; k < give.length; k++) {
          const c = side.cut(lists);
          if (c === null) break;
          gap += c.change;
          gone.push(c.id);
          Object.assign(lists, cutFrom(side, lists, c.id));
        }
        if (gap < margin - EPSILON) continue;
        for (const id of gone) {
          const target = wanted.get(id);
          if (target === undefined) continue;
          let raise = 0;
          let keeps = 0;
          let legal = true;
          for (const q of new Set([p, target.position, ...give.map((x) => x.position)])) {
            const out = give.filter((x) => x.position === q);
            const add = [get, target].filter((x) => x.position === q);
            const n = user.count(q) - out.length + add.length;
            // The trade has to be legal before he is signed too.
            if (n > limits[q].max || n - (target.position === q ? 1 : 0) < limits[q].min) legal = false;
            raise += user.starters(q, out, add);
            keeps += user.value(q, out, add);
          }
          if (legal && raise > floor) found.push({ offer: { partner: team.id, give: give.map((x) => x.id), get: [get.id] }, target, raise, keeps });
        }
      }
    }
  }
  for (const f of found.sort((a, b) => b.raise - a.raise || b.keeps - a.keeps)) {
    const r = proposeTrade(state, data, f.offer);
    if (r.answer.code !== "accepted" || !(r.moves ?? []).some((m) => m.kind === "cut" && m.playerId === f.target.id)) continue;
    const s = makeMove(r.state, data, { sign: f.target.id, cut: null });
    if (s.answer.code === "accepted") return { state: s.state, uneven: true, raise: f.raise };
  }
  return null;
}

/** The changed lists with one more man cut from them. */
function cutFrom(side: Side, lists: Readonly<Partial<Record<Position, readonly RatedPlayer[]>>>, id: string): Partial<Record<Position, RatedPlayer[]>> {
  for (const p of POSITIONS) {
    const list = lists[p] ?? side.lists[p];
    if (list.some((x) => x.id === id)) return { [p]: list.filter((x) => x.id !== id) };
  }
  return {};
}

/** What createFranchise is given beside the seed and the office switches. `app` is packages/app/src/engine/franchise.ts `create`, with the app's play settings. */
const SETUP_OPTIONS: Readonly<Record<Setup, Partial<CreateFranchiseOptions>>> = {
  plain: {},
  training: { training: true },
  app: { training: true, roster: { depth: true, rotation: true, injuries: true }, standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS },
};

export function runBot(data: FranchiseData, seed: number, mode: Mode, gainOnly: boolean, attack: Attack, setup: Setup = "plain", healthy = false): Run {
  const what = `seed ${seed} ${mode}`;
  const sign = attack === "sign";
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, ...SETUP_OPTIONS[setup], office: { moves: true, opinions: mode === "on" } }), what);
  let s = must(runDraft(must(setAutoDraft(made, true), what), data), what).state;
  const before = userMean(s, data);
  let trades = 0;
  let uneven = 0;
  let signed = 0;
  let pickedUp = 0;
  let forced = 0;
  /** Whether an AI team cut him this season. */
  const wasCut = (id: string): boolean => (s.moves ?? []).some((m) => m.kind === "cut" && m.teamId !== USER_TEAM && m.playerId === id);
  const signAll = (): void => {
    for (let next = sign ? bestSigning(s, data) : null; next !== null; next = bestSigning(s, data)) {
      signed++;
      if (wasCut(next.playerId)) pickedUp++;
      s = next.state;
    }
  };
  for (let week = 1; week <= data.schedule.weeks; week++) {
    const open = tradeWindow(s, data) === null;
    if (!open && gainOnly) break;
    let banking = attack === "bank";
    for (let n = 0; open && n < (attack === "bank" ? BANK_TRADES_A_WEEK : TRADES_A_WEEK); n++) {
      if (banking) {
        const banked = bestTrade(s, data, true, healthy);
        if (banked !== null) {
          s = banked.state;
          trades++;
          continue;
        }
        banking = false;
      }
      signAll();
      const plain = bestTrade(s, data, false, healthy);
      const made = sign ? forcedCut(s, data, plain?.raise ?? 0) : null;
      const next = made ?? plain;
      if (next === null) break;
      if (made !== null) {
        forced++;
        signed++;
        pickedUp++;
      }
      s = next.state;
      trades++;
      if (next.uneven) uneven++;
    }
    if (open) signAll();
    const run = must(simFranchiseWeek(s, data, { includeUser: true }), `${what} week ${week}`);
    if (run.failed !== null) throw new Error(`${what} week ${week}, game ${run.failed.gameId}: ${run.failed.message}`);
    s = run.state;
  }
  const row = must(standings(s, data), what).teams.find((t) => t.teamId === USER_TEAM);
  if (row === undefined) throw new Error(`${what}: no standings row`);
  return { seed, mode, before, gain: userMean(s, data) - before, trades, uneven, signed, pickedUp, forced, winPct: (row.wins + row.ties / 2) / Math.max(1, row.wins + row.losses + row.ties) };
}

// ---------------------------------------------------------------- output

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const LINE = /^seed (\d+) (on|off): start ([\d.]+) gain (-?[\d.]+) trades (\d+) \((\d+) uneven\)(?: signed (\d+) \((\d+) an AI team cut, (\d+) forced\))? win% ([\d.]+)$/;
const line = (r: Run): string => `seed ${r.seed} ${r.mode}: start ${r.before.toFixed(3)} gain ${r.gain.toFixed(4)} trades ${r.trades} (${r.uneven} uneven)${r.signed === 0 ? "" : ` signed ${r.signed} (${r.pickedUp} an AI team cut, ${r.forced} forced)`} win% ${r.winPct.toFixed(4)}`;

function summary(runs: readonly Run[], attack: Attack, setup: Setup = "plain", healthy = false): string[] {
  const out: string[] = [];
  const of = (mode: Mode): Run[] => runs.filter((r) => r.mode === mode);
  for (const mode of ["off", "on"] as const) {
    const rs = of(mode);
    if (rs.length === 0) continue;
    const g = rs.map((r) => r.gain);
    out.push(`opinions ${mode}, ${rs.length} seeds: median gain ${median(g).toFixed(3)}, mean ${mean(g).toFixed(3)}, least ${Math.min(...g).toFixed(3)}, most ${Math.max(...g).toFixed(3)}; trades ${mean(rs.map((r) => r.trades)).toFixed(1)} a season, ${mean(rs.map((r) => r.uneven)).toFixed(1)} uneven;${rs.some((r) => r.signed > 0) ? ` signed ${mean(rs.map((r) => r.signed)).toFixed(1)}, ${mean(rs.map((r) => r.pickedUp)).toFixed(1)} an AI team cut, ${mean(rs.map((r) => r.forced)).toFixed(1)} forced;` : ""} win% ${mean(rs.map((r) => r.winPct)).toFixed(3)}`);
  }
  const on = of("on");
  const off = of("off");
  const same = on.length === off.length && on.every((r) => off.some((o) => o.seed === r.seed));
  if (on.length === 0 || !same) return out;
  const m = median(on.map((r) => r.gain));
  const o = median(off.map((r) => r.gain));
  const what = `${ATTACK_LABEL[attack]}${SETUP_LABEL[setup]}${healthy ? HEALTHY_LABEL : ""}`;
  const gate = attack === "trades" && setup !== "training" ? GATE_FROM[setup] : null;
  const inGate = gate !== null && on.length === GATE_COUNT && on.every((r) => r.seed >= gate && r.seed < gate + GATE_COUNT);
  if (!inGate) return [...out, `${what}: median gain on minus off ${(m - o).toFixed(3)}, on ${m.toFixed(3)} (not a gate run; B7's band is ${BAND.overOff.toFixed(1)} and ${BAND.most.toFixed(1)})`];
  const verdict = (ok: boolean): string => (ok ? "pass" : "FAIL");
  const name = `(${what}; seeds ${gate} to ${gate + GATE_COUNT - 1})`;
  out.push(`B7 ${verdict(m - o <= BAND.overOff)} ${name}: median gain on minus off ${(m - o).toFixed(3)} (at most ${BAND.overOff.toFixed(1)})`);
  out.push(`B7 ${verdict(m <= BAND.most)} ${name}: median gain on ${m.toFixed(3)} (at most ${BAND.most.toFixed(1)})`);
  if (setup === "app") out.push(`Half of the gate: ${healthy ? "--app without --healthy" : "--app --healthy"} must pass too`);
  if (o > BAND.most) out.push(`off alone is over ${BAND.most.toFixed(1)}: a finding for Joseph, not a miss of the opinions`);
  return out;
}

interface Job {
  readonly seeds: readonly number[];
  readonly modes: readonly Mode[];
  readonly office: unknown;
  readonly gainOnly: boolean;
  readonly attack: Attack;
  readonly setup: Setup;
  readonly healthy: boolean;
}

async function main(args: readonly string[]): Promise<void> {
  const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  if (args.includes("--merge")) {
    const texts = args.slice(args.indexOf("--merge") + 1).map((f) => readFileSync(f, "utf8"));
    const attacks = new Set(texts.map((t) => (Object.keys(ATTACK_LABEL) as Attack[]).find((a) => t.includes(ATTACK_LABEL[a])) ?? "trades"));
    if (attacks.size > 1) throw new Error("the files mix different attacks");
    const setups = new Set(texts.map((t): Setup => (["training", "app"] as const).find((x) => t.includes(SETUP_LABEL[x])) ?? "plain"));
    const healthy = new Set(texts.map((t) => t.includes(HEALTHY_LABEL)));
    if (setups.size > 1 || healthy.size > 1) throw new Error("the files mix franchises made in different ways or --healthy on and off");
    const runs = texts.flatMap((t) =>
      t.split("\n").flatMap((l): Run[] => {
        const m = LINE.exec(l);
        return m === null ? [] : [{ seed: Number(m[1]), mode: m[2] as Mode, before: Number(m[3]), gain: Number(m[4]), trades: Number(m[5]), uneven: Number(m[6]), signed: Number(m[7] ?? 0), pickedUp: Number(m[8] ?? 0), forced: Number(m[9] ?? 0), winPct: Number(m[10]) }];
      }),
    );
    if (new Set(runs.map((r) => `${r.seed} ${r.mode}`)).size !== runs.length) throw new Error("a seed is in the files twice");
    for (const l of summary(runs, [...attacks][0] ?? "trades", [...setups][0], healthy.has(true))) console.log(l);
    return;
  }
  const from = Number(arg("--from") ?? 1);
  const count = Number(arg("--count") ?? 20);
  const jobs = Number(arg("--jobs") ?? 2);
  const mode = arg("--mode") ?? "both";
  const [shard, shards] = (arg("--shard") ?? "1/1").split("/").map(Number) as [number, number];
  if (![from, count, jobs, shard, shards].every((n) => Number.isSafeInteger(n) && n >= 1) || shard > shards) throw new Error("--from, --count and --jobs must be whole numbers above 0, --shard k/n with k at most n");
  if (mode !== "both" && mode !== "on" && mode !== "off") throw new Error("--mode takes on, off or both");
  const file = arg("--office");
  const office: unknown = file === undefined ? readJson(FRANCHISE_FILES.office) : JSON.parse(readFileSync(file, "utf8"));
  const seeds = Array.from({ length: count }, (_, i) => from + i).filter((_, i) => i % shards === shard - 1);
  const modes: readonly Mode[] = mode === "both" ? ["off", "on"] : [mode];
  const gainOnly = args.includes("--gain-only");
  if (args.includes("--sign") && args.includes("--bank")) throw new Error("--sign and --bank are two attacks: run them apart");
  const attack: Attack = args.includes("--sign") ? "sign" : args.includes("--bank") ? "bank" : "trades";
  if (args.includes("--app") && args.includes("--training")) throw new Error("--app has training on already");
  const setup: Setup = args.includes("--app") ? "app" : args.includes("--training") ? "training" : "plain";
  const healthy = args.includes("--healthy");
  if (healthy && (setup !== "app" || attack === "sign")) throw new Error("--healthy goes with --app, and not with --sign");
  console.log(`franchise seeds ${from} to ${from + count - 1}, shard ${shard} of ${shards}, opinions ${mode}, ${ATTACK_LABEL[attack]}${SETUP_LABEL[setup]}${healthy ? HEALTHY_LABEL : ""}, office ${file ?? FRANCHISE_FILES.office}, win% ${gainOnly ? "through the deadline" : "over the regular season"}`);
  const parts = await Promise.all(
    Array.from({ length: Math.min(jobs, seeds.length) }, (_, j) => {
      const job: Job = { seeds: seeds.filter((_, i) => i % jobs === j), modes, office, gainOnly, attack, setup, healthy };
      return new Promise<Run[]>((resolve, failed) => {
        const got: Run[] = [];
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { officeBot: job } });
        w.on("message", (m: Run | null) => {
          if (m === null) return resolve(got);
          got.push(m);
          process.stderr.write(`${line(m)}\n`);
        });
        w.once("error", failed);
      });
    }),
  );
  const runs = parts.flat().sort((a, b) => a.seed - b.seed || modes.indexOf(a.mode) - modes.indexOf(b.mode));
  for (const r of runs) console.log(line(r));
  for (const l of summary(runs, attack, setup, healthy)) console.log(l);
}

const job = isMainThread ? undefined : (workerData as { officeBot?: Job } | null)?.officeBot;
if (job !== undefined) {
  const data = loadFranchise({ office: job.office });
  for (const seed of job.seeds) for (const mode of job.modes) parentPort?.postMessage(runBot(data, seed, mode, job.gainOnly, job.attack, job.setup, job.healthy));
  parentPort?.postMessage(null);
} else if (isMainThread && process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
