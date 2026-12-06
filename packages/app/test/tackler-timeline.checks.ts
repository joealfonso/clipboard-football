// Shared by tackler-timeline.spec.test.ts and test/game/tackler-timeline.heavy.test.ts: the
// measures behind docs/specs/m2-tackler-merged.md (TM1 to TM9, TM-C1 to TM-C13, TM-C18) and
// Milestone 2 of docs/specs/m2-plausible-tackler.md (2.1 to 2.9), written by test-writer from the
// specs, not the code. Scrimmage plays only, kicks belong to step 5k.
//
// Readings:
// - E: the throw (the ball path's start) on a play with a throw, else tl.read. D: nat.react.pursueAt.
// - N1's v_i: natural-motion.spec.test.ts's, on the 25 ms keys from the snap.
// - "Plain": no role but tackler, and no fact anchor but the tackle. Anyone else is TM7's.
// - Raw clock: (t - snapAt) / k.
// - "Off": the same build with the whistle extension off (the engineer's test hook, offCtx()).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlayResult } from "@clipboard-football/shared";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { at, timeline, type Key, type Pt, type Timeline, type TimelineCtx, type TLMark } from "../src/ui/timeline";
import { FAR_TACKLER } from "./far-tackler.fixture";
import { ALL_FIXTURES } from "./fixtures";
import { build, ctxOf, dist, flightOf, KEY, markOf, measure, mk, motion, natOf, personnel, reactOf, SCRIMMAGE_KINDS, specRead, tableRatings, templates, topOf, unclamped, type Ratings, type Sample } from "./player-reactions.checks";
import { prDigestOf } from "./pr-digest";
import { simGame } from "./sim-games";
import { stableHash } from "./stable-digest";

export { build, dist, flightOf, markOf, natOf, reactOf, topOf, unclamped };

/** The spec's constants (test constants, never data). */
export const CAP = { top: 1.15, ceiling: 1.5, ownPathMs: 50, catchYards: 2.5, carrierYps: 0.05, places: 1e-6 } as const;

// ---------------------------------------------------------------- the hook

/** Set by hand only when the search below can't tell how the hook turns the extension off. */
const HOOK_OVERRIDE: Record<string, unknown> | null = null;

export interface Hook {
  readonly off: Partial<TimelineCtx>;
  readonly name: string;
  /** The hook also takes a number, the raw whistle (MPT: "or sets the raw whistle"). */
  readonly number: boolean;
}
/**
 * The TimelineCtx field that turns the whistle extension off (MPT 2.5, 2.7: "a TimelineCtx field like
 * forceMiss, engineer's name"), found by its doc comment: it says it is a test hook and names the
 * extension or the whistle. A boolean named no..., ...off, without... or skip... is off when true,
 * any other boolean when false. A
 * string literal in its type (with or without number, the raw whistle) is the off value.
 */
export function findHook(src: string): Hook | string {
  if (HOOK_OVERRIDE !== null) return { off: HOOK_OVERRIDE as Partial<TimelineCtx>, name: Object.keys(HOOK_OVERRIDE).join(), number: false };
  const body = /export interface TimelineCtx \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? "";
  const hits = [...body.matchAll(/\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*readonly (\w+)\?: ([^;]+);/g)].filter((m) => /test hook/i.test(m[1] as string) && /exten|whistle/i.test(m[1] as string));
  if (hits.length !== 1) return `the test hook that turns the tackler's whistle extension off (MPT 2.5 and 2.7, m2-tackler-merged.md "What changes in MPT") is ${hits.length === 0 ? "missing from TimelineCtx" : `ambiguous: ${hits.map((m) => m[2]).join(", ")}`}. It is an optional TimelineCtx field whose comment says "Test hook" and names the whistle or the extension`;
  const [, , name, type] = hits[0] as unknown as [string, string, string, string];
  const lits = [...type.matchAll(/"([^"]+)"/g)].map((m) => m[1] as string);
  if (lits.length === 1) return { off: { [name]: lits[0] } as Partial<TimelineCtx>, name, number: /\bnumber\b/.test(type) };
  if (type.trim() !== "boolean") return `the whistle hook ${name} is a ${type.trim()}, which says no off value: set HOOK_OVERRIDE in tackler-timeline.checks.ts`;
  return { off: { [name]: /^(no|skip|without)|off$/i.test(name) } as Partial<TimelineCtx>, name, number: false };
}
let hook: Hook | string | null = null;
export function offCtx(): Partial<TimelineCtx> {
  hook ??= findHook(readFileSync(join(import.meta.dirname, "../src/ui/timeline.ts"), "utf8"));
  if (typeof hook === "string") throw new Error(hook);
  return hook.off;
}
/**
 * The hook holding the raw whistle at `ms`, or, where it takes no number, off (the carrier's own
 * whistle). Either way two builds of one carry share a clock.
 */
export function heldCtx(ms: number): Partial<TimelineCtx> {
  const off = offCtx();
  return (hook as Hook).number ? ({ [(hook as Hook).name]: ms } as Partial<TimelineCtx>) : off;
}
export const holds = (): boolean => {
  offCtx();
  return (hook as Hook).number;
};
export const buildOff = (ev: PlayEvent, ratings?: Ratings, extra: Partial<TimelineCtx> = {}): Timeline => build(ev, ratings, motion, { ...offCtx(), ...extra });

// ---------------------------------------------------------------- samples

type Parts = Record<string, string>;
const play = (ev: PlayEvent, over: Record<string, unknown>, detail: Record<string, unknown> = {}, offense?: Record<string, unknown>): PlayEvent => ({ ...ev, ...(offense === undefined ? {} : { offense: offense as unknown as PlayEvent["offense"] }), play: { ...ev.play, ...over, detail: { ...(ev.play.detail as Record<string, unknown>), ...detail } } as PlayResult });
const run = (call: string, gain: number, parts: Parts, preset = "baseCover3", formation = "shotgun"): PlayEvent => mk({ formation, call, preset, result: "run", gain, runLocation: call === "outsideRun" ? "left" : "middle", parts });
const pass = (call: string, gain: number, parts: Parts, preset = "nickelCover3"): PlayEvent => mk({ formation: "shotgun", call, preset, result: "complete", gain, parts: { passer: "O-QB1", ...parts } });
const twoPoint = (ev: PlayEvent, leaf: string): PlayEvent => ({ ...play(ev, { kind: "twoPoint" }, {}, { call: "goForTwo", formation: "shotgun", twoPointPlay: leaf }), before: { ...ev.before, phase: "try", spot: 98 } });

/** Kinds and far tacklers that ALL_FIXTURES has none of. The engine need never pick them (MPT, edge cases). */
export const BUILT: Readonly<Record<string, PlayEvent>> = {
  FAR_CB_RUN: run("outsideRun", 6, { ballCarrier: "O-RB1", tackler: "X-CB2" }),
  FAR_CB_RUN_OTHER: run("outsideRun", 6, { ballCarrier: "O-RB1", tackler: "X-CB1" }),
  SHORT_RUN_S: run("insideRun", 1, { ballCarrier: "O-RB1", tackler: "X-S2" }),
  LOSS_RUN_CB: run("insideRun", -3, { ballCarrier: "O-RB1", tackler: "X-CB1" }),
  LONG_RUN_LB: run("insideRun", 38, { ballCarrier: "O-RB1", tackler: "X-LB1" }),
  DL_RUN: run("insideRun", 2, { ballCarrier: "O-RB1", tackler: "X-DL1" }),
  DL_LONG_RUN: run("outsideRun", 14, { ballCarrier: "O-RB1", tackler: "X-DL4" }),
  SNEAK: run("qbSneak", 1, { ballCarrier: "O-QB1", tackler: "X-LB2" }, "baseCover3", "underCenter"),
  SNEAK_FAR_S: run("qbSneak", 2, { ballCarrier: "O-QB1", tackler: "X-S1" }, "baseCover3", "underCenter"),
  SCRAMBLE: play(run("intermediatePass", 7, { ballCarrier: "O-QB1", tackler: "X-CB1" }, "nickelCover3"), { kind: "scramble" }),
  CATCH_AT_SPOT_CB1: pass("shortPass", 1, { target: "O-WR1", receiver: "O-WR1", tackler: "X-CB2" }, "baseCover2"),
  CATCH_AT_SPOT_CB2: pass("shortPass", 1, { target: "O-WR2", receiver: "O-WR2", tackler: "X-CB1" }, "baseCover2"),
  SCREEN_DL: pass("screenPass", 5, { target: "O-RB1", receiver: "O-RB1", tackler: "X-DL3" }),
  SCREEN_S: pass("screenPass", 8, { target: "O-RB1", receiver: "O-RB1", tackler: "X-S1" }),
  DEEP_LB: pass("deepPass", 32, { target: "O-WR1", receiver: "O-WR1", tackler: "X-LB2" }),
  PLAY_ACTION_S: pass("playAction", 21, { target: "O-TE1", receiver: "O-TE1", tackler: "X-S1" }),
  INT_RETURN_OL: mk({ formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", result: "interception", gain: 2, parts: { passer: "O-QB1", target: "O-WR2", interceptor: "X-S1", tackler: "O-OL1" } }),
  INT_RETURN_RB: mk({ formation: "shotgun", call: "deepPass", preset: "nickelCover3", result: "interception", gain: 14, parts: { passer: "O-QB1", target: "O-WR2", interceptor: "X-CB1", tackler: "O-RB1" } }),
  TWO_POINT_RUN: twoPoint(mk({ formation: "shotgun", call: "insideRun", preset: "baseCover3", result: "run", gain: 1, spot: 98, parts: { ballCarrier: "O-RB1", tackler: "X-LB1" } }), "insideRun"),
  TWO_POINT_PASS: twoPoint(mk({ formation: "shotgun", call: "shortPass", preset: "baseCover3", result: "complete", gain: 1, spot: 98, parts: { passer: "O-QB1", target: "O-WR1", receiver: "O-WR1", tackler: "X-CB2" } }), "shortPass"),
  FUMBLE_RETURN: play(run("insideRun", 4, { ballCarrier: "O-RB1", fumbleForcer: "X-LB2", fumbleRecoverer: "X-LB1", tackler: "O-TE1" }), { turnover: "fumble", end: { spot: 30, possession: "defense" } }, { class: "fumble", fumbleSpot: 39 }),
  STRIP_SACK_RETURN: play(mk({ formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", result: "sack", gain: -12, parts: { passer: "O-QB1", sacker: "X-DL2", fumbleForcer: "X-DL2", fumbleRecoverer: "X-DL1", tackler: "O-OL2" } }), { turnover: "fumble", end: { spot: 23, possession: "defense" } }, { class: "sackFumble" }),
};

const named = (o: Readonly<Record<string, PlayEvent>>): Sample[] => Object.entries(o).map(([name, ev]) => ({ name, ev, ratings: tableRatings(ev) }));
export const isScrimmage = (ev: PlayEvent): boolean => SCRIMMAGE_KINDS.includes(ev.play.kind);
/** MPT's fixtures: ALL_FIXTURES with FAR_TACKLER in it (2.1), scrimmage only. */
export const SPEC_FIXTURES: readonly Sample[] = named({ ...ALL_FIXTURES, FAR_TACKLER }).filter((s) => isScrimmage(s.ev));
export const FIX: readonly Sample[] = [...SPEC_FIXTURES, ...named(BUILT)];

const poolRatings = new Map<number, Ratings>();
/** Every scrimmage play of one simulated game (run, pass, sack, scramble, try), with the app's ratings. */
export function gameScrimmage(seed: number): Sample[] {
  const g = simGame(seed);
  const ratings = poolRatings.get(seed) ?? Object.fromEntries([...g.matchup.home.pool.players, ...g.matchup.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
  poolRatings.set(seed, ratings);
  return g.plays.flatMap((ev, i) => (isScrimmage(ev) ? [{ name: `seed ${seed} play ${i + 1} ${ev.play.kind} ${ev.offense.call}`, ev, ratings }] : []));
}
export const games = (from: number, to: number): Sample[] => Array.from({ length: to - from + 1 }, (_, i) => gameScrimmage(from + i)).flat();

// ---------------------------------------------------------------- the tackler

export const tacklerOf = (tl: Timeline): TLMark | undefined => (tl.tackler === null ? undefined : tl.marks.find((m) => m.playerId === tl.tackler));
/** The one exemption both specs list: the sacker who is also the tackler. */
export const isSacker = (m: TLMark): boolean => m.roles.includes("sacker");
export const isPlain = (m: TLMark): boolean => m.roles.every((r) => r === "tackler") && natOf(m).anchors.length <= 1;
export const eventOf = (tl: Timeline): number => specRead(tl);
export const departOf = (m: TLMark): number => {
  const d = reactOf(m).pursueAt;
  if (d === null) throw new Error(`${m.slot}: a tackler with no pursueAt (TM8)`);
  return d;
};
export const rawWhistle = (tl: Timeline): number => (tl.liveEnd - tl.snapAt) / natOf(tl.marks[0] as TLMark).k;
/** A tackler play this half gates: a scrimmage play with a tackler who is not its sacker. */
export function gated(tl: Timeline): TLMark | null {
  const m = tacklerOf(tl);
  return m === undefined || isSacker(m) || tl.liveEnd <= tl.snapAt ? null : m;
}
/** The same event with another man of his side named as the tackler. */
export function retackled(ev: PlayEvent, tl: Timeline, m: TLMark): PlayEvent | null {
  const other = tl.marks.find((x) => x.side === m.side && x.playerId !== m.playerId && !tl.involved.includes(x.playerId) && (m.side === "X" ? ["LB", "CB", "S"] : ["WR", "TE", "RB", "OL"]).includes(x.position));
  if (other === undefined) return null;
  const parts = readDetail(ev.play).participants ?? {};
  return { ...ev, play: { ...ev.play, detail: { ...(ev.play.detail as Record<string, unknown>), participants: { ...parts, tackler: other.playerId } } } as PlayEvent["play"] };
}

export interface Reach {
  /** N1's peak from D to the whistle, over his own top on the screen clock. */
  readonly n1: number;
  /** The same, both neighbours inside [D, whistle] (the Milestone 0 sweep's reading). */
  readonly inside: number;
  /** The most he moves in one 60 Hz frame, over what his top covers in one (and in yd). */
  readonly frame: number;
  readonly frameYards: number;
  readonly demanded: boolean;
  readonly where: number;
}
export function reach(tl: Timeline, m: TLMark, D = departOf(m), toBall = true): Reach {
  const top = topOf(m);
  const M = measure(tl, m);
  let n1 = 0;
  let inside = 0;
  let where = D;
  M.v.forEach((v, i) => {
    const t = M.t[i] as number;
    if (Number.isNaN(v) || t < D - 1e-9 || t > tl.liveEnd + 1e-9) return;
    if (v / top > n1) {
      n1 = v / top;
      where = t;
    }
    if (t - KEY >= D - 1e-9 && t + KEY <= tl.liveEnd + 1e-9) inside = Math.max(inside, v / top);
  });
  const F = 1000 / 60;
  let frameYards = 0;
  // Every phase a 60 Hz clock can have, in quarter frames.
  for (let t = D; t < tl.liveEnd - 1e-9; t += F / 4) frameYards = Math.max(frameYards, dist(at(m.keys, t), at(m.keys, Math.min(t + F, tl.liveEnd))));
  // A departure at or past the whistle leaves no key: what he still has to cover is a teleport.
  const left = toBall && D >= tl.liveEnd - KEY ? dist(at(m.keys, Math.min(D, tl.liveEnd)), at(tl.ball, tl.liveEnd)) : 0;
  if (D >= tl.liveEnd - 1e-9) n1 = Math.max(n1, left > CAP.places ? Infinity : 0);
  const demanded = natOf(m).demanded.some((d) => Math.min(d.t1, tl.liveEnd) - Math.max(d.t0, D) > 1e-6);
  return { n1, inside, frame: frameYards / ((top * F) / 1000), frameYards, demanded, where: where - tl.snapAt };
}
/** TM-C1 and N1-T on one build: what is over, or nothing. */
export function tmC1(name: string, tl: Timeline, cap: number = CAP.top, ev?: PlayEvent): string[] {
  const m = gated(tl);
  if (m === null) return [];
  const r = reach(tl, m, departOf(m), ev === undefined || !noTackle(tl, ev));
  const bad: string[] = [];
  if (r.n1 > cap + 1e-9) bad.push(`${name} ${m.side}${m.slot}: ${r.n1.toFixed(3)} x his top (${topOf(m).toFixed(2)} yd/s) ${r.where.toFixed(0)} ms after the snap; he departs at ${(departOf(m) - tl.snapAt).toFixed(0)}, whistle ${(tl.liveEnd - tl.snapAt).toFixed(0)}${r.inside <= cap ? " (the key's neighbour is outside [D, whistle])" : ""}`);
  if (cap === CAP.top && r.demanded) bad.push(`${name} ${m.side}${m.slot}: his leg to the tackle is anchor-demanded`);
  return bad;
}
/** N1-cap (2.3): v <= 1.5 x top on every anchor-demanded leg. */
export function n1Cap(name: string, tl: Timeline): string[] {
  const bad: string[] = [];
  for (const m of tl.marks)
    for (const d of natOf(m).demanded) {
      const M = measure(tl, m);
      const worst = Math.max(0, ...M.v.filter((v, i) => !Number.isNaN(v) && (M.t[i] as number) >= d.t0 - 1e-9 && (M.t[i] as number) <= d.t1 + 1e-9));
      if (worst > CAP.ceiling * topOf(m) + 1e-9) bad.push(`${name} ${m.side}${m.slot} (${m.roles.join(", ")}): ${worst.toFixed(2)} yd/s, ${(worst / topOf(m)).toFixed(2)} x his top, on the leg ${(d.t0 - tl.snapAt).toFixed(0)} to ${(d.t1 - tl.snapAt).toFixed(0)} ms`);
    }
  return bad;
}
/**
 * The lead's ruling (2026-11-25): a play that ends without a tackle (a touchdown, or nobody holds the
 * ball at the whistle) has no "tackler at the ball". The named tackler pursues at his own top from D,
 * and the whistle is not extended for him.
 */
export const noTackle = (tl: Timeline, ev: PlayEvent): boolean => {
  // Read from the event (ruling of 2026-11-25): a touchdown, or a lost fumble whose recoverer has no mark.
  // A fumble the offense keeps ends in a tackle even where tl.holder is null.
  const parts = readDetail(ev.play).participants ?? {};
  const unrecovered = (ev.play as { turnover?: string }).turnover === "fumble" && !tl.marks.some((m) => m.playerId === parts.fumbleRecoverer);
  return tl.tackler !== null && ((ev.play as { touchdown?: boolean }).touchdown === true || unrecovered);
};
/** The ball, its holder and the tackler at the whistle (the tackler only where the play ends in a tackle, when `ev` is given). */
export function atBall(name: string, tl: Timeline, ev?: PlayEvent): string[] {
  const fin = at(tl.ball, tl.liveEnd);
  return [tl.holder, ev !== undefined && noTackle(tl, ev) ? null : tl.tackler].flatMap((id) => {
    const m = id === null ? undefined : tl.marks.find((x) => x.playerId === id);
    const d = m === undefined ? 0 : dist(at(m.keys, tl.liveEnd), fin);
    return d > CAP.places ? [`${name} ${m?.side}${m?.slot}: ${d.toFixed(4)} yd from the ball at the whistle`] : [];
  });
}

/**
 * The ring's radius R by side, read where the ring code reads it, never hard-coded (the lead's ruling
 * of 2026-11-29 on TM-C20 and TM-C25): the defense's is templates.json's field.clearOfBallYards (the
 * timeline's `ring`), the offense's the one literal its ringFix calls give a side that is not "X".
 */
let ringRadii: { readonly X: number; readonly O: number } | null = null;
export function ringR(side: string): number {
  if (ringRadii === null) {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/timeline.ts"), "utf8");
    if (!/const ring = templates\.field\.clearOfBallYards;/.test(src)) throw new Error("the defense's ring is no longer templates.field.clearOfBallYards in timeline.ts: re-read ringR");
    const lits = [...new Set([...src.matchAll(/(?:ringFix\([^\n]*?|const R1 = )side === "X" \? ring : ([\d.]+)/g)].map((m) => Number(m[1])))];
    if (lits.length !== 1) throw new Error(`the offense's ring in timeline.ts's ringFix calls is ${lits.length === 0 ? "not found" : `ambiguous: ${lits.join(", ")}`}: re-read ringR`);
    ringRadii = { X: templates.field.clearOfBallYards, O: lits[0] as number };
  }
  return side === "X" ? ringRadii.X : ringRadii.O;
}
/**
 * The band past R that natural motion's idle sway reads as "near the ball" (natural.ts, `d < rg.radius + N`),
 * read from the code as ringR reads R (the second debugger reading, 2026-11-29: TM-C20's ring exemption reads
 * R + that band on drawn keys).
 */
/**
 * The ring's release distance as a share of R: ringFix (motion.ts) keeps pushing a mark it has pushed
 * until he is `ring * N` from the ball (`d >= ring * N`), read from the code (TM-C24's last 23, 2026-11-29).
 */
let releaseShare: number | null = null;
export function ringRelease(): number {
  if (releaseShare === null) {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/motion.ts"), "utf8");
    const lits = [...new Set([...src.matchAll(/d >= ring \* ([\d.]+)/g)].map((m) => Number(m[1])))];
    if (lits.length !== 1) throw new Error(`ringFix's release share in motion.ts is ${lits.length === 0 ? "not found" : `ambiguous: ${lits.join(", ")}`}: re-read ringRelease`);
    releaseShare = lits[0] as number;
  }
  return releaseShare;
}
/**
 * Pursue's brake zone for an eased pursuer (Eased pursuers at the pile, debugger 2026-11-30): his pursuit
 * ring and motion.json's pursuit.brakeYards, both read where timeline.ts's eased() calls read them, never
 * hard-coded. The ring: templates.json's clearOfBallYards for the defense (the timeline's `ring`), and for
 * the offense the one literal its eased(...) calls give `ring: side === "X" ? ring : N`.
 */
let easedRing: { readonly X: number; readonly O: number; readonly brake: number } | null = null;
export function easedBrakeZone(side: string): { readonly ring: number; readonly brake: number } {
  if (easedRing === null) {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/timeline.ts"), "utf8");
    const calls = [...src.matchAll(/eased\(s\.id, top, accel, \{([\s\S]*?)\}\),/g)].map((m) => m[1] as string);
    if (calls.length === 0) throw new Error("no eased(s.id, top, accel, {...}) call in timeline.ts: re-read easedBrakeZone");
    if (!calls.every((c) => /brakeYards: M\.pursuit\.brakeYards/.test(c))) throw new Error("an eased() call no longer reads M.pursuit.brakeYards: re-read easedBrakeZone");
    const lits = [...new Set(calls.flatMap((c) => [...c.matchAll(/ring: side === "X" \? ring : ([\d.]+)/g)].map((m) => Number(m[1]))))];
    if (lits.length !== 1) throw new Error(`the offense's pursuit ring in eased() calls is ${lits.length === 0 ? "not found" : `ambiguous: ${lits.join(", ")}`}: re-read easedBrakeZone`);
    easedRing = { X: templates.field.clearOfBallYards, O: lits[0] as number, brake: motion.pursuit.brakeYards };
  }
  return { ring: side === "X" ? easedRing.X : easedRing.O, brake: easedRing.brake };
}
/**
 * Pursue's deceleration as a share of its acceleration: pursue slows `speed - N * accel` a key, so a full stop
 * takes his own accelMs / N (Eased pursuers at the pile, debugger 2026-11-30: he eases down at his own
 * deceleration after he leaves the brake zone). Read from motion.ts's pursue, never hard-coded.
 */
let pursueDecelShare: number | null = null;
export function pursueDecel(): number {
  if (pursueDecelShare === null) {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/motion.ts"), "utf8");
    const body = /export function pursue\(o: PursueOpts\): Key\[\] \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? "";
    const lits = [...new Set([...body.matchAll(/speed - ([\d.]+) \* accel/g)].map((m) => Number(m[1])))];
    if (lits.length !== 1) throw new Error(`pursue's deceleration in motion.ts is ${lits.length === 0 ? "not found" : `ambiguous: ${lits.join(", ")}`}: re-read pursueDecel`);
    pursueDecelShare = lits[0] as number;
  }
  return pursueDecelShare;
}
let swayBand: number | null = null;
export function ringBand(): number {
  if (swayBand === null) {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/natural.ts"), "utf8");
    const lits = [...new Set([...src.matchAll(/d < rg\.radius \+ ([\d.]+)/g)].map((m) => Number(m[1])))];
    if (lits.length !== 1) throw new Error(`the idle sway's band past the ring in natural.ts is ${lits.length === 0 ? "not found" : `ambiguous: ${lits.join(", ")}`}: re-read ringBand`);
    swayBand = lits[0] as number;
  }
  return swayBand;
}
const ringless = { ...templates, field: { ...templates.field, clearOfBallYards: 0 } };
/**
 * TM4: the first key at or after E (read from the key before it) at which the ring pushes his unnamed
 * self, on the raw builds at the same raw whistle (or with the extension off) and another man named. Null when it never does.
 */
export function ringPushFrom(s: Sample, tl: Timeline, m: TLMark): number | null {
  const ev = retackled(s.ev, tl, m);
  if (ev === null) return null;
  // rawFlightRingOff (the engineer's test hook, lead's ruling 2026-11-29): natural motion stays off, and the
  // raw ring pushes nobody while the ball is in the air, as with natural motion on.
  const extra = { ...heldCtx(rawWhistle(tl)), natural: false, rawFlightRingOff: true };
  const a = build(ev, s.ratings, motion, extra);
  const b = timeline({ event: ev, runoffSeconds: 0, human: null, ownStart: "lined" }, ringless, ctxOf(s.ratings, motion, extra));
  if (a.snapAt !== b.snapAt || a.liveEnd !== b.liveEnd) return null;
  const E = eventOf(a);
  const ka = markOf(a, m.playerId).keys;
  const kb = markOf(b, m.playerId).keys;
  for (const k of ka) if (k.t > E - KEY && k.t < a.liveEnd - 1e-9 && dist(at(ka, k.t), at(kb, k.t)) > 1e-9) return k.t;
  return null;
}
export function ringBound(s: Sample, tl: Timeline, m: TLMark): boolean {
  const push = ringPushFrom(s, tl, m);
  const E = eventOf(tl);
  const D = departOf(m);
  if (push === null) return false;
  // "No later than the key before": up to one key earlier. "A self the ring already holds off at E leaves at E".
  return (push > D + 1e-6 && push <= D + KEY + 1e-6) || (push <= E + KEY + 1e-6 && D - E <= KEY);
}
/** TM2, TM8 and TM-C2 on one build: early for no listed reason, or counted from the wrong event. */
export function tmC2(s: Sample, tl: Timeline, rated: boolean, bound: (m: TLMark) => boolean): { bad: string[]; plain: boolean; ring: boolean; waits: boolean } {
  const m = gated(tl);
  if (m === null) return { bad: [], plain: false, ring: false, waits: false };
  const r = reactOf(m);
  const E = eventOf(tl);
  const who = `${s.name} ${m.side}${m.slot}`;
  const bad: string[] = [];
  if (isPlain(m) && Math.abs(departOf(m) - r.delayMs - E) > 1e-6) bad.push(`${who}: pursueAt - delayMs is ${(departOf(m) - r.delayMs - E).toFixed(1)} ms off the ${flightOf(tl) === undefined ? "read" : "throw"}`);
  if (departOf(m) < E - 1e-6) bad.push(`${who}: departs ${(E - departOf(m)).toFixed(1)} ms before it`);
  if (!isPlain(m) || !rated) {
    if (Math.abs(r.delayMs) > 1e-6 && (isPlain(m) || !rated)) bad.push(`${who}: unrated, delayMs ${r.delayMs.toFixed(1)}`);
    return { bad, plain: isPlain(m), ring: false, waits: false };
  }
  let ring = false;
  if (Math.abs(r.delayMs - r.readMs) > 1e-6) {
    // "Anyone early": ring-bound only ever makes him earlier (TM4).
    if (r.delayMs < r.readMs && bound(m)) ring = true;
    else bad.push(`${who}: delayMs ${r.delayMs.toFixed(1)}, readMs ${r.readMs.toFixed(1)}`);
  }
  return { bad, plain: true, ring, waits: r.delayMs > 0 };
}
/**
 * TM-C3 and TM5: his keys against his unnamed self's, on the same clock. The first gap, or null.
 * `dlRead`: the read (tl.read) when he is a named DL tackler. TM5 as amended 2026-11-29 (Joseph, "Yes,
 * stop the drift.", then "Yes, tackler only."; TM-C3's amended row): his held drift and hand-fight
 * offset stop after the read, so the window ends at the read if that comes before its usual end.
 */
export function selfGap(keys: readonly Key[], self: readonly Key[], E: number, D: number, rated: boolean, dlRead?: number): string | null {
  const t1 = Math.min(rated ? Math.max(E, D - CAP.ownPathMs) : Math.max(E, D), dlRead ?? Infinity);
  const gap = (t: number): string | null => {
    const d = dist(at(keys, t), at(self, t));
    return d > CAP.places ? `${d.toFixed(4)} yd off his unnamed self ${(t - E).toFixed(0)} ms after the event, ${(D - t).toFixed(0)} ms before he departs` : null;
  };
  for (let t = 0; t <= t1 + 1e-9; t += KEY) {
    const g = gap(t);
    if (g !== null) return g;
  }
  for (let t = Math.max(0, E - 200); t <= t1 + 1e-9; t += 1) {
    const g = gap(t);
    if (g !== null) return g;
  }
  return null;
}
/** The first of the given marks (and the ball) that differs between two builds up to t1. */
export function firstOff(a: Timeline, b: Timeline, t1: number, skip: ReadonlySet<string> = new Set(), tol = 1e-9): string | null {
  for (const m of a.marks) {
    if (skip.has(m.playerId)) continue;
    const n = markOf(b, m.playerId);
    for (let t = 0; t <= t1 + 1e-9; t += 5) {
      const d = dist(at(m.keys, t), at(n.keys, t));
      if (d > tol) return `${m.side}${m.slot} differs by ${d.toFixed(4)} yd ${(t - a.snapAt).toFixed(0)} ms after the snap (compared to ${(t1 - a.snapAt).toFixed(0)})`;
    }
  }
  for (let t = 0; t <= t1 + 1e-9; t += 5) if (dist(at(a.ball, t), at(b.ball, t)) > tol) return `the ball differs ${(t - a.snapAt).toFixed(0)} ms after the snap`;
  return null;
}
/** The holder's carry: from the catch, the pick, the handoff or (sneak, scramble) E. */
export const carryFrom = (tl: Timeline): number => flightOf(tl)?.end ?? tl.read;
export function carrierPeak(tl: Timeline): number | null {
  const m = tl.holder === null ? undefined : tl.marks.find((x) => x.playerId === tl.holder);
  if (m === undefined) return null;
  const M = measure(tl, m);
  const t0 = carryFrom(tl);
  return Math.max(0, ...M.v.filter((v, i) => !Number.isNaN(v) && (M.t[i] as number) >= t0 + KEY - 1e-9 && (M.t[i] as number) <= tl.liveEnd + 1e-9));
}
/**
 * The lead's ruling on TM-C7 and 2.7 (2026-11-25): the carrier on the raw clock, sampled at the same
 * raw times in both builds (raw t = 25 i from the snap, screen time snapAt + t k), v_i = |p(t+25) -
 * p(t-25)| / 0.05 raw s. His peak over his own carry, from one key after it starts to the whistle.
 */
export function carrierPeakRaw(tl: Timeline): number | null {
  const m = tl.holder === null ? undefined : tl.marks.find((x) => x.playerId === tl.holder);
  if (m === undefined) return null;
  const k = natOf(m).k;
  const p = (raw: number): Pt => at(m.keys, tl.snapAt + raw * k);
  const r0 = (carryFrom(tl) - tl.snapAt) / k;
  const r1 = (tl.liveEnd - tl.snapAt) / k;
  let pk = 0;
  for (let i = Math.ceil((r0 + KEY) / KEY - 1e-9); i * KEY <= r1 + 1e-9; i++) pk = Math.max(pk, dist(p(i * KEY + KEY), p(i * KEY - KEY)) / 0.05);
  return pk;
}
/** The holder's drawn line: the worst distance between two builds' lines, with their lengths' difference. */
export function lineGap(a: readonly Key[], aEnd: number, b: readonly Key[], bEnd: number, t0: number): { gap: number; len: number } {
  const line = (keys: readonly Key[], t1: number): { p: Pt; s: number }[] => {
    const out: { p: Pt; s: number }[] = [];
    let s = 0;
    for (const t of [...Array.from({ length: Math.max(0, Math.ceil((t1 - t0) / 2)) }, (_, i) => t0 + 2 * i), t1]) {
      const p = at(keys, t);
      if (out.length > 0) s += dist((out.at(-1) as { p: Pt }).p, p);
      out.push({ p: { x: p.x, y: p.y }, s });
    }
    return out;
  };
  const A = line(a, aEnd);
  const B = line(b, bEnd);
  const L = (x: { s: number }[]): number => x.at(-1)?.s ?? 0;
  // The nearest point of the other line within 0.3 yd of the same arc length: the same points drawn at
  // two paces are sampled apart along the line (25 ms keys), never off it.
  const off = (X: { p: Pt; s: number }[], Y: { p: Pt; s: number }[]): number => {
    let worst = 0;
    let lo = 0;
    for (const u of X) {
      if (u.s > Math.min(L(A), L(B))) break;
      while (lo < Y.length - 2 && (Y[lo + 1] as { s: number }).s < u.s - 0.3) lo++;
      let d = Infinity;
      for (let j = lo; j < Y.length - 1 && (Y[j] as { s: number }).s <= u.s + 0.3; j++) {
        const p = (Y[j] as { p: Pt }).p;
        const q = (Y[j + 1] as { p: Pt }).p;
        const L2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        const w = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((u.p.x - p.x) * (q.x - p.x) + (u.p.y - p.y) * (q.y - p.y)) / L2));
        d = Math.min(d, Math.hypot(u.p.x - p.x - w * (q.x - p.x), u.p.y - p.y - w * (q.y - p.y)));
        if (d < 1e-9) break;
      }
      if (d < Infinity) worst = Math.max(worst, d);
    }
    return worst;
  };
  const gap = A.length < 2 || B.length < 2 ? 0 : Math.max(off(A, B), off(B, A));
  return { gap, len: Math.abs(L(A) - L(B)) };
}
/** The reading's own error: corners of one path sampled at two paces (calibrated by the retimed copy in the spec test). */
export const LINE_TOL = 0.05;

export interface Pair {
  readonly on: Timeline;
  readonly off: Timeline;
}
/** TM6 and TM-C7, one play: the whistle and the carrier, with the extension on and off. */
export function whistleAndCarrier(name: string, { on, off }: Pair): { shorter: string[]; needless: string[]; faster: string[]; fasterRaw: string[]; ext: number; fits: boolean } {
  const ext = rawWhistle(on) - rawWhistle(off);
  const fits = tmC1(name, off).length === 0;
  const k = (tl: Timeline): number => natOf(tl.marks[0] as TLMark).k;
  const a = carrierPeak(on);
  const b = carrierPeak(off);
  const ar = carrierPeakRaw(on);
  const br = carrierPeakRaw(off);
  return {
    ext,
    fits,
    shorter: ext < -1e-6 ? [`${name}: ${(-ext).toFixed(1)} raw ms shorter`] : [],
    needless: fits && ext > KEY + 1e-6 ? [`${name}: ${ext.toFixed(0)} raw ms longer, and TM-C1 holds without it`] : [],
    faster: a !== null && b !== null && a > b + CAP.carrierYps + 1e-9 ? [`${name}: the carrier peaks at ${a.toFixed(3)} yd/s, ${b.toFixed(3)} with the extension off (k ${k(on).toFixed(2)} and ${k(off).toFixed(2)})`] : [],
    fasterRaw: ar !== null && br !== null && ar > br + CAP.carrierYps + 1e-9 ? [`${name}: the carrier peaks at ${ar.toFixed(3)} yd/s on the raw clock (raw-aligned samples), ${br.toFixed(3)} with the extension off`] : [],
  };
}
/** Places, and on unclamped plays the times up to the carry: the extension on against off (TM6, TM-C6, 2.7). */
export function placesMoved(name: string, { on, off }: Pair): string[] {
  const bad: string[] = [];
  const d = dist(at(on.ball, on.liveEnd), at(off.ball, off.liveEnd));
  if (d > CAP.places) bad.push(`${name}: the ball is ${d.toFixed(4)} yd elsewhere at the whistle`);
  const fa = flightOf(on);
  const fb = flightOf(off);
  if ((fa === undefined) !== (fb === undefined)) bad.push(`${name}: a throw in one build only`);
  if (fa !== undefined && fb !== undefined) {
    const c = dist(fa.points.at(-1) as Pt, fb.points.at(-1) as Pt);
    if (c > CAP.places) bad.push(`${name}: the catch is ${c.toFixed(4)} yd elsewhere`);
  }
  if (on.holder !== off.holder || on.tackler !== off.tackler) bad.push(`${name}: another holder or tackler`);
  if (on.labels.map((l) => l.text).join("|") !== off.labels.map((l) => l.text).join("|")) bad.push(`${name}: another label`);
  if (!unclamped(on) || !unclamped(off)) return bad;
  for (const [what, x, y] of [["snap", on.snapAt, off.snapAt], ["read", on.read, off.read], ["throw", fa?.start ?? 0, fb?.start ?? 0], ["catch", fa?.end ?? 0, fb?.end ?? 0]] as const) if (Math.abs(x - y) > 1e-6) bad.push(`${name}: the ${what} moves ${(x - y).toFixed(1)} ms`);
  return bad;
}
/** TM9 and TM-C18: inside 2.5 yd of the catch point between D and the arrival. `listed` when he already was at D. */
export function catchCrowd(name: string, tl: Timeline): { bad: string[]; listed: boolean; read: boolean } {
  const m = gated(tl);
  const f = flightOf(tl);
  if (m === null || f === undefined || !isPlain(m)) return { bad: [], listed: false, read: false };
  const C = f.points.at(-1) as Pt;
  const D = departOf(m);
  if (D >= f.end) return { bad: [], listed: false, read: false };
  if (dist(at(m.keys, D), C) < CAP.catchYards - 1e-6) return { bad: [], listed: true, read: true };
  for (const k of m.keys) {
    const d = dist(k, C);
    if (k.t >= D - 1e-9 && k.t < f.end - 1e-6 && d < CAP.catchYards - 1e-6) return { bad: [`${name} ${m.slot}: ${d.toFixed(2)} yd from the catch point ${(f.end - k.t).toFixed(0)} ms before the ball`], listed: false, read: true };
  }
  return { bad: [], listed: false, read: true };
}
/** TM-C13: his fastest step away from the ball, starting within 3.5 yd of it, from 60 ms before `from` to 600 ms after it. */
export function awayShare(tl: Timeline, m: TLMark, from: number): { share: number; t: number } {
  let share = 0;
  let when = from;
  const t0 = from - 60;
  const t1 = Math.min(from + 600, tl.liveEnd);
  const ts = [...new Set([t0, ...m.keys.map((k) => k.t).filter((t) => t > t0 && t < t1), t1])].sort((a, b) => a - b);
  for (let i = 1; i < ts.length; i++) {
    const a = ts[i - 1] as number;
    const b = ts[i] as number;
    if (b - a < 1e-3) continue;
    const p = at(m.keys, a);
    const q = at(m.keys, b);
    const ball = at(tl.ball, a);
    const d = dist(p, ball);
    if (d < 1e-6 || d > 3.5) continue;
    const away = (((q.x - p.x) * (p.x - ball.x) + (q.y - p.y) * (p.y - ball.y)) / d / (b - a)) * 1000;
    if (away / topOf(m) > share) {
      share = away / topOf(m);
      when = a;
    }
  }
  return { share, t: when - from };
}

// ---------------------------------------------------------------- the frozen reference

/**
 * tackler-timeline.frozen.json: play events captured once, frozen whole (so no later engine can
 * change them), with how the tree before step 5 draws them. Never recaptured to make a test pass:
 * a kick entry is replaced at step 5k only, and any other by a person who has checked that another
 * approved build (MPR slices 3 to 5) meant the change.
 */
export interface FrozenPlay {
  readonly name: string;
  readonly ev: PlayEvent;
  readonly cls: "kick" | "dead" | "noTackler" | "tackler";
  /** Whole Timeline digests: no ratings, and the table's. Classes but "tackler". */
  readonly none?: string;
  readonly rated?: string;
  /** Class "tackler": the raw whistle, and a hash of all 22 marks and the ball up to E (the rated one without the tackler, who may differ there today, PR6). */
  readonly whistle?: number;
  readonly preNone?: string;
  readonly preRated?: string;
}
export function preHash(tl: Timeline, skip: string | null): string {
  const E = eventOf(tl);
  const ts = [...Array.from({ length: Math.floor(E / KEY) + 1 }, (_, i) => i * KEY), E];
  const pts = (ks: readonly Key[]): string => ts.map((t) => at(ks, t)).map((p) => `${(p.x + 1e-12).toFixed(5)},${(p.y + 1e-12).toFixed(5)}`).join(";");
  const rows = [...tl.marks.filter((m) => m.playerId !== skip).map((m) => `${m.side}${m.slot}:${pts(m.keys)}`)].sort();
  // Rounded to 1e-6 before hashing, so the digest holds across platforms (stable-digest.ts).
  return stableHash([E - tl.snapAt, rows, pts(tl.ball)]);
}
export function digestPlay(ev: PlayEvent): Omit<FrozenPlay, "name" | "ev"> {
  const none = build(ev);
  const rated = build(ev, tableRatings(ev));
  const k = ev.play.kind;
  if (k === "kneel" || k === "spike" || k === "noPlay") return { cls: "dead", none: prDigestOf(none), rated: prDigestOf(rated) };
  if (!isScrimmage(ev)) return { cls: "kick", none: prDigestOf(none), rated: prDigestOf(rated) };
  if (none.tackler === null) return { cls: "noTackler", none: prDigestOf(none), rated: prDigestOf(rated) };
  // No hash for a play that already shows its tackler before E (TM-C4 asks those frames to change).
  const keep = (tl: Timeline, r: Ratings | undefined, skip: string | null): boolean => {
    const m = tacklerOf(tl);
    const other = m === undefined ? null : retackled(ev, tl, m);
    return unclamped(tl) && other !== null && firstOff(tl, build(other, r), eventOf(tl), new Set(skip === null ? [] : [skip])) === null;
  };
  return { cls: "tackler", whistle: rawWhistle(none), ...(keep(none, undefined, null) ? { preNone: preHash(none, null) } : {}), ...(keep(rated, tableRatings(ev), rated.tackler) ? { preRated: preHash(rated, rated.tackler) } : {}) };
}
export const frozen = (): { readonly meta: Record<string, string>; readonly plays: readonly FrozenPlay[] } => JSON.parse(readFileSync(join(import.meta.dirname, "tackler-timeline.frozen.json"), "utf8")) as { meta: Record<string, string>; plays: FrozenPlay[] };
export const presetPackage = personnel.presetPackage;
