// Shared by motion-playtest.spec.test.ts and test/game/motion-playtest.heavy.test.ts: the measures of
// docs/specs/m2-motion-playtest-fixes.md, criteria PF-C1 to PF-C19, written by test-writer from the
// spec and Joseph's five rulings (docs/DECISIONS.md, "Motion playtest fixes (2026-12-11)"), not from the
// build. The definitions mirror scripts/game/motion-audit.ts (the audit the spec's bars were taken
// from), so a number here is the audit's number: same 25 ms key grid, same thresholds, the same plays
// (seed g, `playGame(g, g % 2 === 0 ? "home" : "away")`, ratings from the first step's matchup pools,
// timeline at 1x with `runoffSeconds: 0`, `ownStart: "lined"`).
//
// The bars are the spec's own, held as constants here so the data can't loosen its own test.

import { readDetail, type PlayEvent } from "../src/engine/types";
import { at, type Key, type Pt, type Timeline, type TLMark } from "../src/ui/timeline";
import { build, dist, motion, motionRaw, type Ratings } from "./player-reactions.checks";
import { playRecordedGame as playGame } from "./support";

export const STEP = 25;
export const d = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

// ---------------------------------------------------------------- the audit's sample

export interface AuditGame {
  readonly seed: number;
  readonly human: "home" | "away";
  readonly events: readonly PlayEvent[];
  readonly ratings: Ratings;
}
const cache = new Map<number, AuditGame>();
/** One game of the audit's sample, played once per process. */
export function auditGame(seed: number): AuditGame {
  const hit = cache.get(seed);
  if (hit !== undefined) return hit;
  const human = seed % 2 === 0 ? "home" : "away";
  const p = playGame(seed, human);
  const first = p.sent.find((m) => m.t === "step");
  if (first === undefined || first.t !== "step") throw new Error("no step");
  const players = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
  const g: AuditGame = { seed, human, events: p.events.filter((e): e is PlayEvent => e.t === "play"), ratings: Object.fromEntries(players.map((pl) => [pl.id, { ...pl.ratings, ...pl.skills }])) };
  cache.set(seed, g);
  return g;
}
/** The timeline the audit builds for play `idx` of game `seed`. */
export function auditBuild(seed: number, idx: number, m = motion): { ev: PlayEvent; tl: Timeline; ratings: Ratings } {
  const g = auditGame(seed);
  const ev = g.events[idx];
  if (ev === undefined) throw new Error(`seed ${seed} has no play ${idx}`);
  const human = ev.before.possession === g.human ? "offense" : "defense";
  return { ev, tl: build(ev, g.ratings, m, {}, human), ratings: g.ratings };
}

// ---------------------------------------------------------------- the audit's thresholds

export const STRAIGHT_DEG = 1.0;
export const JUMP_YD = 0.9;
export const SPEED_OVER = 1.35;
export const FREEZE_MS = 1200;
export const FREEZE_YD = 0.15;
export const STACK_YD = 0.6;
export const STACK_MS = 400;

const sample = (keys: readonly Key[], t0: number, t1: number): { t: number; p: Pt }[] => {
  const out: { t: number; p: Pt }[] = [];
  for (let t = t0; t <= t1 + 1e-6; t += STEP) out.push({ t, p: at(keys, t) });
  return out;
};
const heading = (a: Pt, b: Pt): number => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const turn = (h0: number, h1: number): number => {
  let x = Math.abs(h1 - h0) % 360;
  if (x > 180) x = 360 - x;
  return x;
};
/** His own top speed on the screen clock, yd/s (the audit's `top`). */
export const topOf = (m: TLMark): number => (m.nat === undefined ? 9 : m.nat.top / m.nat.k);

/** The audit's dead-straight reading on one mark: the longest run of 100 ms windows turning 1 degree or less. */
export function straightRun(m: TLMark, t0: number, t1: number): number {
  const s = sample(m.keys, t0, t1);
  let runStart = -1;
  let runLen = 0;
  let best = 0;
  let prevH: number | null = null;
  for (let i = 4; i < s.length; i += 4) {
    const a = s[i - 4] as { t: number; p: Pt };
    const b = s[i] as { t: number; p: Pt };
    const len = d(a.p, b.p);
    if (len < 0.05) {
      prevH = null;
      runStart = -1;
      runLen = 0;
      continue;
    }
    const h = heading(a.p, b.p);
    if (prevH !== null && turn(prevH, h) <= STRAIGHT_DEG && runStart >= 0) runLen += len;
    else {
      runStart = a.t;
      runLen = len;
    }
    best = Math.max(best, runLen);
    prevH = h;
  }
  return best;
}

/** Worst 100 ms speed over his own top (the audit's "speed" flag value), over [t0, t1]. */
export function peakSpeedShare(m: TLMark, t0: number, t1: number, window = 100): number {
  const top = topOf(m);
  const w = Math.round(window / STEP);
  const s = sample(m.keys, t0, t1);
  let worst = 0;
  for (let i = w; i < s.length; i++) worst = Math.max(worst, d((s[i - w] as { p: Pt }).p, (s[i] as { p: Pt }).p) / ((window / 1000) * top));
  return worst;
}

/** The audit's per-key (25 ms) speed over top, over [t0, t1]. */
export function peakKeySpeedShare(m: TLMark, t0: number, t1: number): number {
  const top = topOf(m);
  let worst = 0;
  for (let t = Math.ceil(t0 / STEP) * STEP; t <= t1 + 1e-6; t += STEP) worst = Math.max(worst, (d(at(m.keys, t), at(m.keys, t - STEP)) / STEP) * 1000 / top);
  return worst;
}

export const isCarrierRole = (m: TLMark): boolean => m.roles.some((r) => ["ballCarrier", "receiver", "returner", "interceptor", "fumbleRecoverer"].includes(r));

export interface Metrics {
  readonly plays: number;
  /** Plays with 3 or more stacked pairs (< 0.6 yd) of 1 s or more, counting defense marks not engaged in a block only (lead's calls, 2026-12-12). */
  readonly pileUpPlays: string[];
  readonly stacked1s: number;
  readonly stacked2s: number;
  /** The same three counts over every pair (the audit's own reading): the report line, not asserted. */
  readonly allPileUpPlays: number;
  readonly allStacked1s: number;
  readonly allStacked2s: number;
  /** Stacked pairs (>= 1 s) of a strip-sack's sacker with the QB he hit: a tackle, reported, not counted (lead's calls after review, 2026-12-12). */
  readonly stripSackReported: string[];
  /** Carriers dead straight 25 yd or more in F2's scope: in bounds, in the open field after his designed path, not a kick return. */
  readonly carrierStraight25: string[];
  readonly carrierStraight20: number;
  /** Carriers dead straight 25 yd or more over the audit's whole window, split by why they are outside F2's scope (printed, not asserted). */
  readonly carrierStraightOutside: { outOfBounds: number; kickReturn: number; beforeHold: number };
  readonly otherStraight25: number;
  readonly interceptorOver135: string[];
  readonly interceptorFreeze: string[];
  readonly kneelSpikeOlSpeed: string[];
  /** DL over 1.5 x top within catchGive.ms after a non-OOB completion's catch (PF-C7). */
  readonly catchJumps: string[];
  readonly jumps: number;
  readonly speedOver2: number;
}

/** True when the mark is inside its engaged window [from, to] at key t (the flag is per play, the window is what a block is). */
export const engagedAt = (m: TLMark, t: number): boolean => m.nat?.engaged !== undefined && t >= m.nat.engaged.from && t <= m.nat.engaged.to;

/**
 * A defense mark not engaged in a block at key t: side X, or either side after a turnover (the pursuers and the
 * escorts). Only keys inside the mark's engaged window [engaged.from, engaged.to] are excluded: a lineman who
 * releases and pursues counts from the moment his block ends (lead's calls, 2026-12-12).
 */
export const freeDefense = (m: TLMark, turnover: boolean, t: number): boolean => !engagedAt(m, t) && (m.side === "X" || turnover);

/** The sacker and the passer of a strip-sack (a fumble turnover with a sacker and a passer named by the engine), else null. */
export function stripSackOf(ev: PlayEvent): { sacker: string; passer: string } | null {
  const pl = ev.play as { turnover?: string };
  if (pl.turnover !== "fumble") return null;
  const parts = readDetail(ev.play).participants as { sacker?: string; passer?: string } | undefined;
  return parts?.sacker !== undefined && parts.passer !== undefined ? { sacker: parts.sacker, passer: parts.passer } : null;
}

/** react.easedAt by player id (TM6b.4's eased pursuers; the test hook ctx.reportEased, as motion.test's easedOf reads it), on the same draw as auditBuild. */
export function easedAtOf(seed: number, idx: number): Map<string, number> {
  const g = auditGame(seed);
  const ev = g.events[idx];
  if (ev === undefined) throw new Error(`seed ${seed} has no play ${idx}`);
  const human = ev.before.possession === g.human ? "offense" : "defense";
  const tl = build(ev, g.ratings, motion, { reportEased: true }, human);
  const out = new Map<string, number>();
  for (const m of tl.marks) {
    const e = m.nat?.react?.easedAt;
    if (e !== undefined) out.set(m.playerId, e);
  }
  return out;
}

/** The audit's headline numbers over the given plays. */
export function measure(plays: Iterable<{ game: number; idx: number; ev: PlayEvent; tl: Timeline }>): Metrics {
  const out = { plays: 0, pileUpPlays: [] as string[], stacked1s: 0, stacked2s: 0, allPileUpPlays: 0, allStacked1s: 0, allStacked2s: 0, stripSackReported: [] as string[], carrierStraight25: [] as string[], carrierStraight20: 0, carrierStraightOutside: { outOfBounds: 0, kickReturn: 0, beforeHold: 0 }, otherStraight25: 0, interceptorOver135: [] as string[], interceptorFreeze: [] as string[], kneelSpikeOlSpeed: [] as string[], catchJumps: [] as string[], jumps: 0, speedOver2: 0 };
  const giveMs = (motion.natural as { catchGive?: { ms: number } }).catchGive?.ms ?? 0; // absent before F6 (864efdd): the count is then 0
  for (const { game, idx, ev, tl } of plays) {
    out.plays++;
    const tag = `seed ${game} play ${idx}`;
    const t0 = tl.snapAt;
    const t1 = tl.liveEnd;
    const kind = ev.play.kind;
    const pl = ev.play as { incomplete?: boolean; turnover?: string; outOfBounds?: boolean };
    const catchT = kind === "pass" && pl.incomplete !== true && pl.turnover !== "interception" && pl.outOfBounds !== true ? tl.paths.find((x) => x.kind === "ball")?.end : undefined;
    const tracks: { t: number; p: Pt }[][] = [];
    for (const m of tl.marks) {
      if (catchT !== undefined && m.position === "DL" && m.side === "X") {
        for (let t = Math.ceil(catchT / STEP) * STEP; t <= catchT + giveMs + 1e-6 && t <= t1; t += STEP)
          if ((d(at(m.keys, t), at(m.keys, t - STEP)) / STEP) * 1000 / topOf(m) > 1.5) {
            out.catchJumps.push(`${tag} ${m.side}${m.slot}`);
            break;
          }
      }
      const s = sample(m.keys, t0, t1);
      tracks.push(s);
      const top = topOf(m);
      let worstJump = 0;
      let spike = 0;
      for (let i = 1; i < s.length; i++) {
        worstJump = Math.max(worstJump, d((s[i - 1] as { p: Pt }).p, (s[i] as { p: Pt }).p));
        if (i >= 4) spike = Math.max(spike, d((s[i - 4] as { p: Pt }).p, (s[i] as { p: Pt }).p) / (((s[i] as { t: number }).t - (s[i - 4] as { t: number }).t) / 1000) / top);
      }
      if (worstJump > JUMP_YD) out.jumps++;
      if (spike > 2) out.speedOver2++;
      if (spike > SPEED_OVER) {
        if (m.roles.includes("interceptor")) out.interceptorOver135.push(`${tag} ${m.side}${m.slot}`);
        if ((kind === "kneel" || kind === "spike") && m.position === "OL") out.kneelSpikeOlSpeed.push(`${tag} ${m.side}${m.slot}`);
      }
      const whole = straightRun(m, t0, t1);
      if (whole >= 25 && !isCarrierRole(m)) out.otherStraight25++;
      if (isCarrierRole(m) && whole >= 20) {
        // F2's scope as the spec words it: in bounds, in the open field after his designed path. Out-of-bounds runs
        // (the sideline path owns them), every kick return (kickoff, onside, punt, field goal, extra point: lead's calls after review, 2026-12-12) and the run before he holds the ball (a receiver's
        // route, a returner's lane) are printed, not asserted (lead's calls, 2026-12-12). Kick returns stay out of the
        // failing count because the spec says "kick returns keep their own cut (KR6) and take no weave" and KR8
        // forbids changing them; they are still reported (carrierStraightOutside.kickReturn).
        const kickReturn = kind === "kickoff" || kind === "onsideKick" || kind === "punt" || kind === "fieldGoal" || kind === "extraPoint";
        const oob = pl.outOfBounds === true;
        const holdAt = kind === "pass" ? (tl.paths.find((x) => x.kind === "ball")?.end ?? t0) : t0;
        const best = kickReturn || oob ? 0 : holdAt > t0 ? straightRun(m, holdAt, t1) : whole;
        if (kickReturn || oob || best < 20) {
          if (whole >= 25) {
            if (kickReturn) out.carrierStraightOutside.kickReturn++;
            else if (oob) out.carrierStraightOutside.outOfBounds++;
            else out.carrierStraightOutside.beforeHold++;
          }
        } else {
          out.carrierStraight20++;
          if (best >= 25) out.carrierStraight25.push(`${tag} ${m.side}${m.slot} ${best.toFixed(1)} yd`);
        }
      }
      if (m.roles.includes("interceptor") && freezeMs(m, s) > 0) out.interceptorFreeze.push(`${tag} ${m.side}${m.slot}`);
    }
    // Stacked pairs: the audit's reading, every pair but the tackler with the holder.
    const win = Math.round(STACK_MS / STEP);
    let pairs1s = 0;
    let allPairs1s = 0;
    const turnover = pl.turnover !== undefined;
    const stripSack = stripSackOf(ev);
    for (let a = 0; a < tl.marks.length; a++)
      for (let b = a + 1; b < tl.marks.length; b++) {
        const A = tl.marks[a] as TLMark;
        const B = tl.marks[b] as TLMark;
        const ids = [A.playerId, B.playerId];
        if (ids.includes(tl.tackler ?? "~") && ids.includes(tl.holder ?? "~")) continue;
        // A strip-sack's sacker lying on the QB is a tackle: found from the play's facts (the fumble turnover, the
        // sacker and the passer the engine named), not from positions. Reported, not counted.
        const strip = stripSack !== null && ids.includes(stripSack.sacker) && ids.includes(stripSack.passer);
        const sa = tracks[a] as { t: number; p: Pt }[];
        const sb = tracks[b] as { t: number; p: Pt }[];
        let run = 0;
        let best = 0;
        let freeRun = 0;
        let freeBest = 0;
        for (let i = 0; i < sa.length; i++) {
          const near = d((sa[i] as { p: Pt }).p, (sb[i] as { p: Pt }).p) < STACK_YD;
          if (near) run++;
          else run = 0;
          best = Math.max(best, run);
          // The counted run breaks at any key where either mark is inside its engaged window.
          const t = (sa[i] as { t: number }).t;
          if (near && freeDefense(A, turnover, t) && freeDefense(B, turnover, t)) freeRun++;
          else freeRun = 0;
          freeBest = Math.max(freeBest, freeRun);
        }
        // Ruling 5 lets only defenders move, so the counts cover defense marks not engaged in a block (pursuers, and
        // X escorts after a turnover), at the keys outside each mark's engaged window. Engaged OL/DL pairs and
        // offensive template stacks are the report line.
        if (best >= win && best * STEP >= 1000) {
          allPairs1s++;
          out.allStacked1s++;
        }
        if (best * STEP >= 2000) out.allStacked2s++;
        if (strip) {
          if (freeBest * STEP >= 1000) out.stripSackReported.push(tag);
          continue;
        }
        if (freeBest >= win && freeBest * STEP >= 1000) {
          out.stacked1s++;
          pairs1s++;
        }
        if (freeBest * STEP >= 2000) out.stacked2s++;
      }
    if (allPairs1s >= 3) out.allPileUpPlays++;
    if (pairs1s >= 3) out.pileUpPlays.push(tag);
  }
  return out;
}

/** The audit's freeze: ms still in the open (under FREEZE_YD over FREEZE_MS) while not engaged; 0 when none. */
export function freezeMs(m: TLMark, s: { t: number; p: Pt }[]): number {
  const eng = m.nat?.engaged === undefined ? null : [m.nat.engaged.from, m.nat.engaged.to];
  const win = Math.round(FREEZE_MS / STEP);
  let worst = 0;
  for (let i = 0; i + win < s.length; i += 4) {
    const a = s[i] as { t: number; p: Pt };
    const b = s[i + win] as { t: number; p: Pt };
    if (eng !== null && a.t < (eng[1] as number) && b.t > (eng[0] as number)) continue;
    let maxd = 0;
    for (let j = i; j <= i + win; j += 4) maxd = Math.max(maxd, d(a.p, (s[j] as { p: Pt }).p));
    if (maxd < FREEZE_YD) {
      let j = i + win;
      while (j + 1 < s.length && d(a.p, (s[j + 1] as { p: Pt }).p) < FREEZE_YD) j++;
      worst = Math.max(worst, (s[j] as { t: number }).t - a.t);
      i = j;
    }
  }
  return worst;
}

// ---------------------------------------------------------------- data the criteria name

export const PURSUIT = (motionRaw["pursuit"] as { apartYards: number; giveUp: { jogShare: number }; fan: { widenYards: number }; escort: { sideYards: number } });
export const NATURAL = motion.natural;
export const CATCH_GIVE = motion.natural.catchGive;
export const RELEASE = ((motionRaw["natural"] as { line: { release: { farYards: number; afterReadMs: number; easeMs: number; jogShare: number } } }).line.release);
export const WEAVE = ((motionRaw["natural"] as { weave: { minRunYards: number; amplitudeYards: [number, number]; endMs: number } }).weave);
export const LATERAL_ACCEL = motion.natural.lateralAccel;

/** The first ball path's end: the catch of a completion (the throw's landing), or undefined. */
export const catchOf = (tl: Timeline): number | undefined => tl.paths.find((x) => x.kind === "ball")?.end;

export { dist };
