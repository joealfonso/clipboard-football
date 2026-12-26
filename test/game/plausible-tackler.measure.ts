// The measurements behind docs/specs/m2-plausible-tackler.md (Milestone 0 rows 0.1 and 0.2, and
// the Milestone 1 rows 1.5, 1.7, 1.8 and 1.10), written by test-writer from the spec. Shared by
// plausible-tackler.heavy.test.ts and the committed baseline (plausible-tackler.baseline.json), so
// the baseline and the gates are the same measurement. No gate lives here.
//
// - "Ball point" for a completion is the timeline's catch x (Terms): where the ball's flight ends.
// - "Alignment x" is art.ts alignment() from templates.json, before line spacing, from the middle.
// - The N1 measure is natural-motion.spec.test.ts's: |p(t+25) - p(t-25)| / 50 ms, per 25 ms key,
//   from the first key after the departure to the last one before liveEnd. Both neighbours are
//   inside the window, so what he did before the departure is not in it.
// - "Extension" is an estimate made for Milestone 2's bounds, not the timeline's: the raw ms the
//   whistle would have to move for a straight run from where the tackler is at the R-C9 read to the
//   dead spot, starting and ending at rest, at his own top speed with 300 ms of speed-up and 300 ms
//   of stop. A tackler already moving at the read needs less, one facing a detour more.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlayEvent } from "../../packages/app/src/engine/types";
import { readDetail } from "../../packages/app/src/engine/types";
import { alignment, receiverRoles } from "../../packages/app/src/ui/art";
import { MID_X, type Key } from "../../packages/app/src/ui/motion";
import { parseMotion, parseTemplates } from "../../packages/app/src/ui/templates";
import { at, timeline, type Timeline, type TLMark } from "../../packages/app/src/ui/timeline";
// The baseline's games were recorded with the old defensive timeout order, so they are replayed in it.
import { playRecordedGame as playGame } from "../../packages/app/test/support";

export const ROOT = join(import.meta.dirname, "../..");
export const readJson = (p: string): unknown => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
export const templates = parseTemplates(readJson("data/ui/templates.json"));
export const motion = parseMotion(readJson("data/ui/motion.json"));
export const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string>; offense: Record<string, Record<string, number>>; kick: Record<string, Record<string, number>>; packages: Record<string, Record<string, number>> };

const KEY = 25;
/** M2's "top speed with his own speed-up and stop", as the run to the dead spot is estimated here. */
const SPEED_UP_MS = 300;
const STOP_MS = 300;

export const KINDS = ["run", "completion", "scramble", "sack-fumble", "interception return", "kickoff", "punt", "two-point"] as const;
export type Kind = (typeof KINDS)[number];
/** Positions whose shares 1.8 compares: the defense's four, and everyone on kick coverage. */
export const GROUPS = ["run", "insideRun", "outsideRun", "qbSneak", "completion", "completion |x|>=12", "completion c20", "scramble", "kick coverage", "kickoff", "punt"] as const;
export type Group = (typeof GROUPS)[number];

export interface Row {
  readonly seed: number;
  /** 0-based index among the game's play events. */
  readonly idx: number;
  readonly kind: Kind;
  readonly leaf: string;
  readonly formation: string | null;
  readonly defense: string | null;
  readonly cls: string | null;
  readonly pos: string;
  readonly slot: string;
  readonly side: "O" | "X";
  /** He has legs of his own before his run to the ball (the kicker's follow-through, the passer, anyone credited with a second role). */
  readonly own: boolean;
  /** Lateral x of the tackler's alignment, and of the ball point; null where the ball point is not defined. */
  readonly alignX: number | null;
  readonly ballX: number | null;
  /** The receiver's slot on a completion. */
  readonly target: string | null;
  /** His own top on the screen clock (top / k). */
  readonly top: number;
  /** Peak over the window as a multiple of his top: per key (N1), over a 100 ms window; from his departure, and over the whole play. */
  readonly pkDep: number;
  readonly pkDep100: number;
  readonly pkAll: number;
  readonly pkAll100: number;
  /** The leg from departure to the whistle: required straight-line mean, x top; whether the timeline lists it as anchor-demanded. */
  readonly needMean: number;
  readonly demanded: boolean;
  /** ms on the raw clock from the snap: his departure today, the R-C9 read, the whistle. */
  readonly dep: number;
  readonly read: number;
  readonly whistle: number;
  readonly clamp: "max" | "min" | null;
  /** Yards from him to the dead spot at the R-C9 read, and the estimated extension (raw ms). */
  readonly distRead: number;
  readonly ext: number;
}

export interface InterceptorRow {
  readonly seed: number;
  readonly idx: number;
  readonly slot: string;
  /** Peak, x top: per key from the snap to the whistle, and from the throw to the catch. */
  readonly pkAll: number;
  readonly pkFlight: number;
}

/** A completion, for 1.5. */
export interface CatchRow {
  readonly seed: number;
  readonly idx: number;
  readonly formation: string;
  readonly leaf: string;
  readonly target: string;
  readonly cls: string | null;
  readonly catchX: number;
}

export interface GameRows {
  readonly seed: number;
  readonly plays: number;
  readonly rows: Row[];
  readonly interceptors: InterceptorRow[];
  readonly catches: CatchRow[];
  /** Plays with a tackler credited, by the tackler's team (1.10). */
  readonly tackles: { readonly home: number; readonly away: number };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The N1 measure over [t0, t1]: yd/s per key, both neighbours inside. */
export function keyPeak(keys: readonly Key[], snapAt: number, t0: number, t1: number): number {
  let pk = 0;
  for (let i = 0; ; i++) {
    const t = snapAt + i * KEY;
    if (t + KEY > t1 + 1e-9) break;
    if (t - KEY < t0 - 1e-9) continue;
    pk = Math.max(pk, (dist(at(keys, t - KEY), at(keys, t + KEY)) / (2 * KEY)) * 1000);
  }
  return pk;
}

/** The debugger's measure: distance over any 100 ms, every 12.5 ms. */
export function windowPeak(keys: readonly Key[], t0: number, t1: number): number {
  let pk = 0;
  for (let t = t0; t + 100 <= t1 + 1e-6; t += 12.5) pk = Math.max(pk, dist(at(keys, t), at(keys, t + 100)) * 10);
  return pk;
}

/** ms for a straight run of d yards at `top` (yd/s), from rest to rest. */
export function runMs(d: number, top: number): number {
  const ramp = (SPEED_UP_MS + STOP_MS) / 2000; // s lost to the ramps on a run that reaches his top
  return d >= top * ramp ? (d / top + ramp) * 1000 : 2 * Math.sqrt((d * ramp) / top) * 1000;
}

export function kindOf(e: PlayEvent): Kind | null {
  const p = e.play;
  switch (p.kind) {
    case "run":
      return "run";
    case "scramble":
      return "scramble";
    case "sack":
      return "sack-fumble";
    case "pass":
      return p.turnover === "interception" ? "interception return" : "completion";
    case "twoPoint":
      return "two-point";
    case "kickoff":
    case "onsideKick":
      return "kickoff";
    case "punt":
      return "punt";
    default:
      return null;
  }
}

interface SlotsLike {
  readonly slot: string;
  readonly position: string;
  readonly id: string;
}

/** A slot's lateral x at the set, before line spacing: art.ts alignment() on the unit's templates. */
export function alignX(e: PlayEvent, kind: Kind, side: "O" | "X", slots: readonly SlotsLike[], id: string): number | null {
  const i = slots.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const kick = kind === "punt" ? "punt" : kind === "kickoff" ? "kickoff" : null;
  const refs = slots.map((s) => ({ slot: s.slot, position: s.position })) as unknown as Parameters<typeof alignment>[0];
  let tmpl: Parameters<typeof alignment>[1];
  let over: Parameters<typeof alignment>[4];
  if (side === "O") tmpl = kick !== null ? templates.kick[kick] : templates.offense[e.offense.formation ?? ""];
  else if (kick !== null) tmpl = templates.returnUnits[kick];
  else {
    const preset = e.defense ?? "";
    tmpl = templates.defense[personnel.presetPackage[preset] ?? preset];
    over = templates.presetAlignment[preset];
  }
  return (alignment(refs, tmpl, side, 50, over)[i] as { x: number }).x - MID_X;
}

/** The formation's strong side, +1 right or -1 left (art.ts receiverRoles on the formation). */
export function strongOf(formation: string): 1 | -1 {
  const counts = personnel.offense[formation] ?? {};
  const refs = ["QB", "RB", "WR", "TE", "OL"].flatMap((p) => Array.from({ length: counts[p] ?? 0 }, (_, i) => ({ slot: `${p}${i + 1}`, position: p }))) as unknown as Parameters<typeof alignment>[0];
  return receiverRoles(refs, alignment(refs, templates.offense[formation], "O", 50)).strong;
}

export function measurePlay(e: PlayEvent, tl: Timeline, seed: number, idx: number): { row: Row | null; icp: InterceptorRow | null; catch: CatchRow | null } {
  const d = readDetail(e.play);
  const parts = d.participants ?? {};
  const kind = kindOf(e);
  const S = tl.snapAt;
  const E = tl.liveEnd;
  let row: Row | null = null;
  let icp: InterceptorRow | null = null;
  let ctch: CatchRow | null = null;
  if (E <= S || kind === null) return { row, icp, catch: ctch };
  const flight = tl.paths.find((p) => p.kind === "ball");
  const mark = (id: string | undefined): TLMark | undefined => (id === undefined ? undefined : tl.marks.find((m) => m.playerId === id));
  const natOf = (m: TLMark): NonNullable<TLMark["nat"]> => {
    if (m.nat === undefined) throw new Error(`seed ${seed} play ${idx}: ${m.slot} has no natural-motion record`);
    return m.nat;
  };

  const im = mark(parts.interceptor);
  if (kind === "interception return" && im !== undefined && flight !== undefined) {
    const top = natOf(im).top / natOf(im).k;
    icp = { seed, idx, slot: im.slot, pkAll: keyPeak(im.keys, S, S, E) / top, pkFlight: keyPeak(im.keys, S, flight.start, flight.end) / top };
  }

  const passed = flight !== undefined && e.offense.call !== null && parts.passer !== undefined && (kind === "completion" || kind === "interception return" || (kind === "two-point" && parts.receiver !== undefined));
  const rcv = d.onField?.offense.find((s) => s.id === parts.receiver);
  const catchX = flight !== undefined && rcv !== undefined && (kind === "completion" || (kind === "two-point" && passed)) ? (flight.points.at(-1) as { x: number }).x - MID_X : null;
  if (kind === "completion" && rcv !== undefined && catchX !== null && e.offense.formation !== undefined) ctch = { seed, idx, formation: e.offense.formation, leaf: e.offense.call, target: rcv.slot, cls: d.class ?? null, catchX };

  const m = mark(parts.tackler);
  if (m === undefined || d.onField === undefined || tl.tackler !== m.playerId) return { row, icp, catch: ctch };
  const nat = natOf(m);
  const top = nat.top / nat.k;
  const readT = passed ? (flight as { start: number }).start : tl.read;
  const raw = (t: number): number => (t - S) / nat.k;
  const whistle = raw(E);
  const dead = at(tl.ball, E);
  const distRead = dist(at(m.keys, Math.min(E, readT)), dead);
  // "Departs when the last of his own legs ends, or at the read, whichever is later": the kicker
  // follows through for 1,500 ms after the approach, the passer for 500 ms after the catch on an
  // interception. His nat.dep is 0 in both cases, so it can't say.
  const own = ["K", "P", "QB"].includes(m.position) || m.roles.some((r) => r !== "tackler");
  const ownEnd = m.position === "K" ? S + (motion.kickoff.approachMs + 1500) * nat.k : m.position === "QB" && flight !== undefined && kind === "interception return" ? flight.end + 500 * nat.k : S;
  const startT = own ? Math.min(E, Math.max(readT, ownEnd, m.nat?.dep ?? 0)) : readT;
  const depT = Math.max(S, Math.min(E, own ? startT : nat.dep));
  const ext = Math.max(0, raw(startT) + runMs(dist(at(m.keys, startT), dead), nat.top) - whistle);
  const slots = m.side === "O" ? d.onField.offense : d.onField.defense;
  let ballX: number | null = null;
  if (kind === "completion" || kind === "two-point") ballX = catchX;
  // A run the QB carries is drawn up the middle; a back's outside run goes to the strong side at 9 yd (Terms).
  const leaf = e.offense.call === "goForTwo" ? ((e.offense as { twoPointPlay?: string }).twoPointPlay ?? "") : e.offense.call;
  const qbCarries = parts.ballCarrier === undefined || d.onField.offense.find((s) => s.id === parts.ballCarrier)?.position === "QB";
  if (kind === "run" || (kind === "two-point" && !passed)) ballX = leaf === "outsideRun" && !qbCarries ? 9 * strongOf(e.offense.formation ?? "") : 0;
  if (kind === "scramble" || kind === "kickoff" || kind === "punt" || kind === "interception return") ballX = 0;
  row = {
    seed,
    idx,
    kind,
    leaf,
    formation: e.offense.formation ?? null,
    defense: e.defense,
    cls: d.class ?? null,
    pos: m.position,
    slot: m.slot,
    side: m.side,
    own,
    alignX: alignX(e, kind, m.side, slots, m.playerId),
    ballX,
    target: rcv?.slot ?? null,
    top,
    pkDep: keyPeak(m.keys, S, depT, E) / top,
    pkDep100: windowPeak(m.keys, depT, E) / top,
    pkAll: keyPeak(m.keys, S, S, E) / top,
    pkAll100: windowPeak(m.keys, S, E) / top,
    needMean: E > depT ? ((dist(at(m.keys, depT), dead) / (E - depT)) * 1000) / top : Infinity,
    demanded: nat.demanded.some((x) => x.t1 >= E - KEY - 1e-9 && x.t0 <= Math.max(depT, E - 2 * KEY)),
    dep: raw(depT),
    read: raw(readT),
    whistle,
    clamp: nat.k < 1 - 1e-9 ? "max" : nat.k > 1 + 1e-9 ? "min" : null,
    distRead,
    ext,
  };
  return { row, icp, catch: ctch };
}

/** One game of the app's worker Session with the scripted human (he coaches away on odd seeds), each live play drawn as the app draws it. */
export function measureGame(seed: number): GameRows {
  const g = playGame(seed, seed % 2 === 0 ? "home" : "away");
  const first = g.sent.find((m) => m.t === "step");
  if (first === undefined || first.t !== "step") throw new Error("no step");
  const pool = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
  const ctx = {
    presetPackage: personnel.presetPackage,
    endZoneYards: 10,
    numbers: Object.fromEntries(pool.map((p) => [p.id, p.number])),
    ratings: Object.fromEntries(pool.map((p) => [p.id, { ...p.ratings, ...p.skills }])),
    pxPerYard: 9.26,
    markPx: 14,
    motion,
  } as unknown as Parameters<typeof timeline>[2];
  const home = new Set(first.matchup.home.pool.players.map((p) => p.id));
  const out: GameRows = { seed, plays: 0, rows: [], interceptors: [], catches: [], tackles: { home: 0, away: 0 } };
  const tackles = { home: 0, away: 0 };
  let plays = 0;
  (g.events.filter((e) => e.t === "play") as PlayEvent[]).forEach((e, idx) => {
    const t = readDetail(e.play).participants?.tackler;
    if (t !== undefined) tackles[home.has(t) ? "home" : "away"]++;
    const tl = timeline({ event: e, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, ctx);
    if (tl.liveEnd > tl.snapAt) plays++;
    const r = measurePlay(e, tl, seed, idx);
    if (r.row !== null) out.rows.push(r.row);
    if (r.icp !== null) out.interceptors.push(r.icp);
    if (r.catch !== null) out.catches.push(r.catch);
  });
  return { ...out, plays, tackles };
}

// ------------------------------------------------------------------ the summary

export const quantile = (xs: readonly number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? NaN;
};

export interface KindSummary {
  readonly n: number;
  /** Plays peaking above 1.15, 1.5 and 2 x top, by the per-key measure and the 100 ms window, from departure and over the whole play. */
  readonly over: { readonly dep: readonly number[]; readonly dep100: readonly number[]; readonly all: readonly number[]; readonly all100: readonly number[] };
  readonly peakDep: readonly number[];
  readonly peakAll: readonly number[];
  readonly needMean: readonly number[];
  readonly demanded: number;
  readonly dep: readonly number[];
  readonly read: readonly number[];
  readonly whistle: readonly number[];
  readonly clampedMax: number;
  readonly clampedMin: number;
  readonly clampedMaxAfterExt: number;
  readonly distRead: readonly number[];
  readonly ext: readonly number[];
  readonly extPositive: number;
}

const LIVE_MAX = motion.live.maxMs;
/** [p50, p95, max] to two decimals. */
const q3 = (xs: readonly number[], f = 100): number[] => [quantile(xs, 0.5), quantile(xs, 0.95), xs.reduce((a, b) => Math.max(a, b), -Infinity)].map((x) => Math.round(x * f) / f);

export function kindSummary(rows: readonly Row[]): KindSummary {
  const over = (f: (r: Row) => number): number[] => [1.15, 1.5, 2].map((x) => rows.filter((r) => f(r) > x + 1e-9).length);
  return {
    n: rows.length,
    over: { dep: over((r) => r.pkDep), dep100: over((r) => r.pkDep100), all: over((r) => r.pkAll), all100: over((r) => r.pkAll100) },
    peakDep: q3(rows.map((r) => r.pkDep)),
    peakAll: q3(rows.map((r) => r.pkAll)),
    needMean: q3(rows.map((r) => r.needMean).filter((x) => Number.isFinite(x))),
    demanded: rows.filter((r) => r.demanded).length,
    dep: q3(rows.map((r) => r.dep), 1),
    read: q3(rows.map((r) => r.read), 1),
    whistle: q3(rows.map((r) => r.whistle), 1),
    clampedMax: rows.filter((r) => r.clamp === "max").length,
    clampedMin: rows.filter((r) => r.clamp === "min").length,
    clampedMaxAfterExt: rows.filter((r) => r.whistle + r.ext > LIVE_MAX).length,
    distRead: q3(rows.map((r) => r.distRead), 10),
    ext: q3(rows.map((r) => r.ext), 1),
    extPositive: rows.filter((r) => r.ext > 0).length,
  };
}

/** Which credit groups a row counts in (defensive tacklers on runs, completions and scrambles; the kicking team on kicks). */
export function groupsOf(r: Row): Group[] {
  if (r.kind === "kickoff" || r.kind === "punt") return r.side === "O" ? ["kick coverage", r.kind] : [];
  if (r.side !== "X") return [];
  if (r.kind === "scramble") return ["scramble"];
  if (r.kind === "run") return ["run", ...(GROUPS.includes(r.leaf as Group) ? [r.leaf as Group] : [])];
  if (r.kind === "completion") return ["completion", ...(r.ballX !== null && Math.abs(r.ballX) >= 12 ? (["completion |x|>=12"] as const) : []), ...(r.cls === "c20" ? (["completion c20"] as const) : [])];
  return [];
}

/** 0.2's measure: a completion tackler who lined up on the other side of the middle from the ball, both 4 yd or more off it. */
export const isFar = (r: Row): boolean => r.kind === "completion" && r.side === "X" && r.alignX !== null && r.ballX !== null && Math.abs(r.alignX) >= 4 && Math.abs(r.ballX) >= 4 && Math.sign(r.alignX) !== Math.sign(r.ballX);

export interface Summary {
  readonly games: number;
  readonly firstSeed: number;
  readonly plays: number;
  readonly overall: KindSummary;
  readonly kinds: Readonly<Record<string, KindSummary>>;
  /** Tackles by position per group. */
  readonly credits: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly far: { readonly n: number; readonly eligible: number; readonly far: number };
  readonly interceptor: { readonly n: number; readonly over115All: number; readonly peakAll: readonly number[]; readonly over115Flight: number; readonly peakFlight: readonly number[] };
  /** Plays with a tackler by tackler's team, per game in seed order: [home, away]. */
  readonly tackles: readonly (readonly [number, number])[];
}

export function summarize(games: readonly GameRows[]): Summary {
  const gs = [...games].sort((a, b) => a.seed - b.seed);
  const rows = gs.flatMap((g) => g.rows);
  const icps = gs.flatMap((g) => g.interceptors);
  const credits: Record<string, Record<string, number>> = {};
  for (const g of GROUPS) credits[g] = {};
  for (const r of rows) for (const g of groupsOf(r)) (credits[g] as Record<string, number>)[r.pos] = ((credits[g] as Record<string, number>)[r.pos] ?? 0) + 1;
  const comp = rows.filter((r) => r.kind === "completion" && r.side === "X" && r.ballX !== null);
  return {
    games: gs.length,
    firstSeed: gs[0]?.seed ?? 0,
    plays: gs.reduce((a, g) => a + g.plays, 0),
    overall: kindSummary(rows),
    kinds: Object.fromEntries(KINDS.map((k) => [k, kindSummary(rows.filter((r) => r.kind === k))])),
    credits,
    far: { n: comp.length, eligible: comp.filter((r) => Math.abs(r.alignX ?? 0) >= 4 && Math.abs(r.ballX ?? 0) >= 4).length, far: comp.filter(isFar).length },
    interceptor: {
      n: icps.length,
      over115All: icps.filter((r) => r.pkAll > 1.15 + 1e-9).length,
      peakAll: q3(icps.map((r) => r.pkAll)),
      over115Flight: icps.filter((r) => r.pkFlight > 1.15 + 1e-9).length,
      peakFlight: q3(icps.map((r) => r.pkFlight)),
    },
    tackles: gs.map((g) => [g.tackles.home, g.tackles.away] as const),
  };
}

export const shareOf = (c: Readonly<Record<string, number>> | undefined, pos: string): number => {
  const n = Object.values(c ?? {}).reduce((a, b) => a + b, 0);
  return n === 0 ? NaN : (c?.[pos] ?? 0) / n;
};

const pct = (n: number, d: number): string => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);

/** The PERF.md block. */
export function markdown(s: Summary, commit: string): string {
  const kinds: [string, KindSummary][] = [...KINDS.map((k): [string, KindSummary] => [k, s.kinds[k] as KindSummary]), ["all", s.overall]];
  const three = (x: readonly number[]): string => x.join(" / ");
  return [
    `Seeds ${s.firstSeed} to ${s.firstSeed + s.games - 1} (${s.games} games), league 2026, 1x, ratings as the app passes them. ${s.plays} live plays, ${s.overall.n} with a tackler. ${commit}`,
    "",
    "Peak from departure to the whistle and over the whole play, x his own top (N1 per-key measure). Ranges are p50 / p95 / max.",
    "",
    "| Kind | Plays | > 1.15x | > 1.5x | > 2x | Peak from departure | Peak whole play | > 1.15x whole play | > 1.15x, 100 ms window | Leg mean needed (x top) | Demanded |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...kinds.map(([k, v]) => `| ${k} | ${v.n} | ${v.over.dep[0]} (${pct(v.over.dep[0] ?? 0, v.n)}) | ${v.over.dep[1]} | ${v.over.dep[2]} | ${three(v.peakDep)} | ${three(v.peakAll)} | ${v.over.all[0]} (${pct(v.over.all[0] ?? 0, v.n)}) | ${v.over.dep100[0]} (${pct(v.over.dep100[0] ?? 0, v.n)}) | ${three(v.needMean)} | ${v.demanded} |`),
    "",
    "Raw ms from the snap; distance in yards from the tackler to the dead spot at the R-C9 read (throw, handoff, landing). Extension is an estimate: how much later the whistle must be for a straight run from there at his top, 300 ms speed-up and 300 ms stop, from rest. Ranges are p50 / p95 / max.",
    "",
    "| Kind | Departure today | R-C9 read | Whistle | Clamped at maxMs now (after extension) | Distance at the read | Extension | Plays extended |",
    "|---|---|---|---|---|---|---|---|",
    ...kinds.map(([k, v]) => `| ${k} | ${three(v.dep)} | ${three(v.read)} | ${three(v.whistle)} | ${v.clampedMax} (${v.clampedMaxAfterExt}) | ${three(v.distRead)} | ${three(v.ext)} | ${v.extPositive} (${pct(v.extPositive, v.n)}) |`),
    "",
    "Credits, share of tackles by position:",
    "",
    "| Group | Tackles | DL | LB | CB | S | Other |",
    "|---|---|---|---|---|---|---|",
    ...GROUPS.map((g) => {
      const c = s.credits[g] ?? {};
      const n = Object.values(c).reduce((a, b) => a + b, 0);
      const main = ["DL", "LB", "CB", "S"].map((p) => pct(c[p] ?? 0, n));
      const rest = Object.entries(c).filter(([p]) => !["DL", "LB", "CB", "S"].includes(p)).map(([p, k]) => `${p} ${pct(k, n)}`).join(", ");
      return `| ${g} | ${n} | ${main.join(" | ")} | ${rest} |`;
    }),
    "",
    `Completion tacklers lined up on the other side of the middle from the catch (both 4 yd or more off it): ${s.far.far} of ${s.far.n} (${pct(s.far.far, s.far.n)}); of the ${s.far.eligible} with both 4 yd or more off it, ${pct(s.far.far, s.far.eligible)}.`,
    `Interceptor, peak x top: whole play ${three(s.interceptor.peakAll)}, over 1.15x on ${s.interceptor.over115All} of ${s.interceptor.n}; throw to catch ${three(s.interceptor.peakFlight)}, over 1.15x on ${s.interceptor.over115Flight}.`,
    "",
  ].join("\n");
}
