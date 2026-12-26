// The exploit bot (M6 B, acceptance test B7, docs/specs/m6b-trade-answers-build.md): how much a user
// who can read every AI team's opinion gains by trading, with opinions on and off. Simulated
// leagues only; writes nothing.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/office-bot.ts --from <seed> --count <n> [--mode both|on|off] [--jobs 2] [--shard 1/4] [--gain-only] [--office <office.json>]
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
// Gain = the mean when trading closes minus the mean after the draft. Win% is the user's whole
// regular season, a tie counting half (through the deadline only with --gain-only, which stops there).
// With both modes and every seed it ends with the band, set before the first run and never moved: median
// gain on at most 2.0 above off, and at most 5.0. Tuning uses seeds 1 to 20; 1001 to 1100 are the gate.
// --shard k/n takes every nth seed from the kth; --merge reads the per-seed lines of saved outputs and
// prints the summary over all of them.

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { FranchiseData, FranchiseState, TeamId, TradeOffer } from "../../packages/shared/src/franchise";
import { createFranchise, draftedBy, overalls, playerIndex, proposeTrade, publicEye, rosterLimits, runDraft, setAutoDraft, simFranchiseWeek, standings, startersMean, tradeWindow } from "../../packages/sim/src/franchise/index";
import type { Eye, RatedPlayer } from "../../packages/sim/src/franchise/index";
import { opinionsOn, teamEye } from "../../packages/sim/src/franchise/opinion";
import { byOverallThenId } from "../../packages/sim/src/franchise/overall";
import { FRANCHISE_FILES, loadFranchise, readJson } from "./data";
import { must, USER_TEAM } from "./season";

const TRADES_A_WEEK = 10;
/** B7's band, in points of mean projected-starter overall. */
const BAND = { overOff: 2, most: 5 } as const;
/** Slack for float sums against the margin. */
const EPSILON = 1e-5;

type Mode = "on" | "off";

interface Run {
  readonly seed: number;
  readonly mode: Mode;
  readonly before: number;
  readonly gain: number;
  readonly trades: number;
  readonly uneven: number;
  readonly winPct: number;
}

type Lists = Readonly<Record<Position, readonly RatedPlayer[]>>;

/** A roster by position in depth order. */
function byPosition(roster: readonly RatedPlayer[]): Lists {
  return Object.fromEntries(POSITIONS.map((p) => [p, roster.filter((x) => x.position === p).sort(byOverallThenId)])) as unknown as Lists;
}

const change = (list: readonly RatedPlayer[], out: readonly RatedPlayer[], add: readonly RatedPlayer[]): RatedPlayer[] => [...list.filter((x) => !out.includes(x)), ...add].sort(byOverallThenId);

/** One team as the search sees it: its lists, and what a change at one position does to its value or its starters. */
class Side {
  readonly lists: Lists;
  private readonly bases = new Map<string, number>();
  private readonly now = new Map<Position, number>();
  private readonly cuts = new Map<Position, { readonly value: number; readonly id: string; readonly change: number } | null>();
  private readonly min: Readonly<Record<Position, number>>;
  private readonly eye: Eye;
  constructor(roster: readonly RatedPlayer[], min: Readonly<Record<Position, number>>, eye: Eye) {
    this.min = min;
    this.eye = eye;
    this.lists = byPosition(roster);
    for (const p of POSITIONS) this.now.set(p, this.sum(this.lists[p], p));
  }
  private sum(list: readonly RatedPlayer[], p: Position): number {
    let s = 0;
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
  /** The change in the team's value from these players leaving and joining at `p`. */
  value(p: Position, out: readonly RatedPlayer[], add: readonly RatedPlayer[]): number {
    return this.sum(change(this.lists[p], out, add), p) - (this.now.get(p) as number);
  }
  /** The change in the team's value when it cuts its least valued player at a position above its minimum (fill.ts leastMan), after `lists` replace its own. */
  cut(lists: Readonly<Partial<Record<Position, readonly RatedPlayer[]>>>): number {
    let least: { readonly value: number; readonly id: string; readonly change: number } | null = null;
    for (const p of POSITIONS) {
      const list = lists[p];
      let at = list === undefined ? this.cuts.get(p) : undefined;
      if (at === undefined) {
        at = this.leastAt(list ?? this.lists[p], p);
        if (list === undefined) this.cuts.set(p, at);
      }
      if (at !== null && (least === null || at.value < least.value || (at.value === least.value && at.id < least.id))) least = at;
    }
    return least?.change ?? 0;
  }
  private leastAt(list: readonly RatedPlayer[], p: Position): { readonly value: number; readonly id: string; readonly change: number } | null {
    if (list.length <= this.min[p]) return null;
    const value = (x: RatedPlayer, i: number): number => this.base(x) * this.eye.factor(i < this.min[p] ? "starter" : "bench");
    const least = list.map((x, i) => ({ x, value: value(x, i) })).reduce((a, b) => (b.value < a.value || (b.value === a.value && b.x.id < a.x.id) ? b : a));
    return { value: least.value, id: least.x.id, change: this.sum(list.filter((x) => x !== least.x), p) - this.sum(list, p) };
  }
  /** The change in the sum of the projected starters' public overalls at `p`. */
  starters(p: Position, out: readonly RatedPlayer[], add: readonly RatedPlayer[]): number {
    const top = (list: readonly RatedPlayer[]): number => list.slice(0, this.min[p]).reduce((s, x) => s + x.overall, 0);
    return top(change(this.lists[p], out, add)) - top(this.lists[p]);
  }
}

interface Partner {
  readonly id: TeamId;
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
}

/** The accepted trade that raises the user's mean the most, made; null when none raises it. */
function bestTrade(state: FranchiseState, data: FranchiseData): Made | null {
  const limits = rosterLimits(data);
  const min = Object.fromEntries(POSITIONS.map((p) => [p, limits[p].min])) as Record<Position, number>;
  const margin = data.tradeAi.requiredMargin;
  const { maxStarterDrop } = data.tradeAi.need;
  const index = playerIndex(state.players);
  const ovr = overalls(state.players, data.overallWeights);
  const rate = (ids: readonly string[]): RatedPlayer[] => ids.map((id) => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number }));
  const plain = publicEye(data.tradeAi);
  const roster = rate(state.rosters[USER_TEAM] ?? []);
  const user = new Side(roster, min, plain);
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
  /** Whether losing `get` leaves the partner short there, on public overalls, an empty spot a replacement. */
  const short = (t: Partner, give: readonly RatedPlayer[], get: RatedPlayer): boolean => {
    const p = get.position;
    const list = change(t.side.lists[p], [get], give.filter((x) => x.position === p));
    while (list.length < limits[p].min) list.push({ id: `~${list.length}`, position: p, overall: data.office.replacement[p] });
    const after = startersMean(list, p, limits) as number;
    const now = startersMean(t.side.lists[p], p, limits) as number;
    return after < now && (t.baseline[p] ?? now) - after > maxStarterDrop + EPSILON;
  };
  const offer = (c: Candidate): TradeOffer => ({ partner: c.partner.id, give: c.give.map((x) => x.id), get: [c.get.id] });

  const taken: Candidate[] = [];
  const missed: Candidate[] = [];
  for (const team of state.teams) {
    if (team.id === USER_TEAM) continue;
    const theirs = rate(state.rosters[team.id] ?? []);
    const side = new Side(theirs, min, opinionsOn(state) ? teamEye(state, data, team.id) : plain);
    const first = byPosition(rate(draftedBy(state, team.id)));
    const t: Partner = {
      id: team.id,
      side,
      baseline: Object.fromEntries(POSITIONS.flatMap((p) => (first[p].length === 0 ? [] : [[p, startersMean(first[p], p, limits)]]))) as Partial<Record<Position, number>>,
      joins: new Map(roster.map((x) => [x.id, side.value(x.position, [], [x])])),
      leaves: new Map(theirs.map((x) => [x.id, side.value(x.position, [x], [])])),
    };
    for (const get of theirs) {
      const gains = { raise: user.starters(get.position, [], [get]), keeps: user.value(get.position, [], [get]) };
      if (gains.raise <= 0) continue;
      for (const mine of roster) {
        const own = forUser([mine], get, gains);
        if (own === null || own.raise <= 0) continue;
        const c: Candidate = { partner: t, give: [mine], get, ...own, gap: forPartner(t, [mine], get) };
        const over = mine.position !== get.position && side.count(mine.position) + 1 > limits[mine.position].max;
        if (!over && c.gap >= margin - EPSILON && !short(t, c.give, get)) taken.push(c);
        else missed.push(c);
      }
    }
  }

  /** The first of these, best first, that the sim accepts. `sure`: the sums are complete, so a refusal is this script's mistake. */
  const firstAccepted = (list: Candidate[], sure: (c: Candidate) => boolean): { readonly c: Candidate; readonly made: Made } | null => {
    for (const c of list.sort(best)) {
      const r = proposeTrade(state, data, offer(c));
      if (r.answer.code === "accepted") return { c, made: { state: r.state, uneven: c.give.length > 1 } };
      if (sure(c) && r.answer.code !== "noJerseyNumber") throw new Error(`seed ${state.seed}: the bot's sums accept ${JSON.stringify(offer(c))} at gap ${c.gap}, the sim answers ${JSON.stringify(r.answer)}`);
    }
    return null;
  };
  // A partner left under a minimum signs a replacement, which these sums leave out.
  const one = firstAccepted(taken, (c) => c.gap > margin + EPSILON && ((c.give[0] as RatedPlayer).position === c.get.position || c.partner.side.count(c.get.position) > limits[c.get.position].min));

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
      const { side } = m.partner;
      const lists = Object.fromEntries([...new Set([m.get.position, ...give.map((x) => x.position)])].map((p) => [p, change(side.lists[p], p === m.get.position ? [m.get] : [], give.filter((x) => x.position === p))])) as Partial<Record<Position, RatedPlayer[]>>;
      const gap = forPartner(m.partner, give, m.get) + side.cut(lists);
      if (gap < margin - EPSILON || short(m.partner, give, m.get)) continue;
      pairs.push({ partner: m.partner, give, get: m.get, ...own, gap });
    }
  }
  // Likely, not sure: a cut can leave the partner short somewhere else, or a position over its maximum.
  return (firstAccepted(pairs, () => false) ?? one)?.made ?? null;
}

/** The unrounded mean public overall of the user's projected starters. */
function userMean(state: FranchiseState, data: FranchiseData): number {
  const limits = rosterLimits(data);
  const index = playerIndex(state.players);
  const ovr = overalls(state.players, data.overallWeights);
  const lists = byPosition((state.rosters[USER_TEAM] ?? []).map((id) => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number })));
  const starters = POSITIONS.flatMap((p) => lists[p].slice(0, limits[p].min));
  return starters.reduce((s, x) => s + x.overall, 0) / starters.length;
}

export function runBot(data: FranchiseData, seed: number, mode: Mode, gainOnly: boolean): Run {
  const what = `seed ${seed} ${mode}`;
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, office: { moves: true, opinions: mode === "on" } }), what);
  let s = must(runDraft(must(setAutoDraft(made, true), what), data), what).state;
  const before = userMean(s, data);
  let trades = 0;
  let uneven = 0;
  for (let week = 1; week <= data.schedule.weeks; week++) {
    const open = tradeWindow(s, data) === null;
    if (!open && gainOnly) break;
    for (let n = 0; open && n < TRADES_A_WEEK; n++) {
      const next = bestTrade(s, data);
      if (next === null) break;
      s = next.state;
      trades++;
      if (next.uneven) uneven++;
    }
    const run = must(simFranchiseWeek(s, data, { includeUser: true }), `${what} week ${week}`);
    if (run.failed !== null) throw new Error(`${what} week ${week}, game ${run.failed.gameId}: ${run.failed.message}`);
    s = run.state;
  }
  const row = must(standings(s, data), what).teams.find((t) => t.teamId === USER_TEAM);
  if (row === undefined) throw new Error(`${what}: no standings row`);
  return { seed, mode, before, gain: userMean(s, data) - before, trades, uneven, winPct: (row.wins + row.ties / 2) / Math.max(1, row.wins + row.losses + row.ties) };
}

// ---------------------------------------------------------------- output

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const LINE = /^seed (\d+) (on|off): start ([\d.]+) gain (-?[\d.]+) trades (\d+) \((\d+) uneven\) win% ([\d.]+)$/;
const line = (r: Run): string => `seed ${r.seed} ${r.mode}: start ${r.before.toFixed(3)} gain ${r.gain.toFixed(4)} trades ${r.trades} (${r.uneven} uneven) win% ${r.winPct.toFixed(4)}`;

function summary(runs: readonly Run[]): string[] {
  const out: string[] = [];
  const of = (mode: Mode): Run[] => runs.filter((r) => r.mode === mode);
  for (const mode of ["off", "on"] as const) {
    const rs = of(mode);
    if (rs.length === 0) continue;
    const g = rs.map((r) => r.gain);
    out.push(`opinions ${mode}, ${rs.length} seeds: median gain ${median(g).toFixed(3)}, mean ${mean(g).toFixed(3)}, least ${Math.min(...g).toFixed(3)}, most ${Math.max(...g).toFixed(3)}; trades ${mean(rs.map((r) => r.trades)).toFixed(1)} a season, ${mean(rs.map((r) => r.uneven)).toFixed(1)} uneven; win% ${mean(rs.map((r) => r.winPct)).toFixed(3)}`);
  }
  const on = of("on");
  const off = of("off");
  const same = on.length === off.length && on.every((r) => off.some((o) => o.seed === r.seed));
  if (on.length === 0 || !same) return out;
  const m = median(on.map((r) => r.gain));
  const o = median(off.map((r) => r.gain));
  const verdict = (ok: boolean): string => (ok ? "pass" : "FAIL");
  out.push(`B7 ${verdict(m - o <= BAND.overOff)}: median gain on minus off ${(m - o).toFixed(3)} (at most ${BAND.overOff.toFixed(1)})`);
  out.push(`B7 ${verdict(m <= BAND.most)}: median gain on ${m.toFixed(3)} (at most ${BAND.most.toFixed(1)})`);
  if (o > BAND.most) out.push(`off alone is over ${BAND.most.toFixed(1)}: a finding for Joseph, not a miss of the opinions`);
  return out;
}

interface Job {
  readonly seeds: readonly number[];
  readonly modes: readonly Mode[];
  readonly office: unknown;
  readonly gainOnly: boolean;
}

async function main(args: readonly string[]): Promise<void> {
  const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  if (args.includes("--merge")) {
    const runs = args.slice(args.indexOf("--merge") + 1).flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((l): Run[] => {
        const m = LINE.exec(l);
        return m === null ? [] : [{ seed: Number(m[1]), mode: m[2] as Mode, before: Number(m[3]), gain: Number(m[4]), trades: Number(m[5]), uneven: Number(m[6]), winPct: Number(m[7]) }];
      }),
    );
    if (new Set(runs.map((r) => `${r.seed} ${r.mode}`)).size !== runs.length) throw new Error("a seed is in the files twice");
    for (const l of summary(runs)) console.log(l);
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
  console.log(`franchise seeds ${from} to ${from + count - 1}, shard ${shard} of ${shards}, opinions ${mode}, office ${file ?? FRANCHISE_FILES.office}, win% ${gainOnly ? "through the deadline" : "over the regular season"}`);
  const parts = await Promise.all(
    Array.from({ length: Math.min(jobs, seeds.length) }, (_, j) => {
      const job: Job = { seeds: seeds.filter((_, i) => i % jobs === j), modes, office, gainOnly };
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
  for (const l of summary(runs)) console.log(l);
}

const job = isMainThread ? undefined : (workerData as { officeBot?: Job } | null)?.officeBot;
if (job !== undefined) {
  const data = loadFranchise({ office: job.office });
  for (const seed of job.seeds) for (const mode of job.modes) parentPort?.postMessage(runBot(data, seed, mode, job.gainOnly));
  parentPort?.postMessage(null);
} else if (isMainThread && process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
