// Spec tests for docs/specs/m2-play-calling-and-motion.md, "Revision 2026-11-16: live cap raised to
// 14 s": LC5 (a fumbled carry is timed to the fumble spot, and the return is the recoverer's) and its
// criterion LC-C5, written by test-writer from the spec, not the code.
//
//   LC-C5: "On the raw clock (drawn time from the snap / k), on every lost fumble that is not a sack
//   and has a detail.fumbleSpot, on the dead spot's y or off it:"
//   (a)  "The ball leaves the carrier with its y at the fumble spot (within 0.5 yd). When the carry is
//        at least 1 yd long, that happens at the twin's whistle, within one 25 ms key ... The twin is
//        the same event with no fumble: no turnover, no forcer or recoverer, no tackler, the offense in
//        possession, the dead spot at the fumble spot, and on a pass the same airYards. The two are
//        compared when both carries start at the same place and time: the first sample with the ball
//        on the carrier's mark is within one key and within 0.5 yd in both. That is every run, sneak
//        and scramble measured. A pass can differ ..."
//   (a2) As the lead worded it on 2026-11-20 (the file's wording was being changed while this was
//        written): "the fumble adds no speed. From the first sample with the ball on the carrier to
//        the last before it leaves him, the carrier's peak speed is no more than his no-fumble twin's
//        peak over the same window plus 0.01 x his own top (the twin is the same play with no fumble,
//        ending at the fumble spot)." The absolute bound of 1.15 x his top is NOT tested here: it
//        belongs to the general motion criteria (N1), which have their own tests.
//        "The same window" is read as (a) reads the comparison: the two carries start at the same
//        place and time (and then, by (a), end at the same time). It is also read on the same clock:
//        the two plays have the same k. A twin whose raw whistle is under live.minMs is stretched to
//        the 1.8 s floor (k > 1) while the fumbled play, longer by the return, is not, and the
//        governor does not give the same raw-clock profile at two time scales: such a twin peaks up
//        to 0.26 x his top lower over a carry of the same length and the same raw time (seed 32 play
//        145). The same goes for a fumbled play over the 14 s cap (k < 1). Those pairs are counted,
//        not compared, and (a)'s time still holds them. Reported to the lead as a gap in the wording.
//   (b)  "A known recoverer. The ball is never more than 3 yd from where it came loose until he
//        reaches it. He holds it from then to the whistle. The pick-up is at least 400 ms after the
//        ball came loose, within one key. At the whistle the ball is on the engine's dead spot and he
//        is the holder. His peak speed on the return is at most 1.15 x his own top, measured as in
//        LC-C4. On a play that does not end out of bounds, the time from his pick-up to the whistle is
//        d / his nat.top x 1000 + his nat.accelMs / 2 + decelMs / 2, within one 25 ms key, where d is
//        the straight-line distance from the ball at the pick-up to the ball at the whistle."
//   (c)  "No known recoverer. The whistle is 350 ms after the ball leaves the carrier, within one key.
//        At the whistle the ball is on the dead spot and nobody holds it."
//   (d)  "No fumble spot. An event with no detail.fumbleSpot (a kickoff or punt return, a fumble the
//        offense keeps, an old record) gives the same Timeline, key for key, as before LC5. What a test
//        can read: the ball leaves the carrier at the dead spot 350 ms before the whistle of the same
//        carry with no fumble, and with no known recoverer the whistle is that carry's whistle. A
//        fumble spot on the dead spot's y is no longer the same Timeline as none."
//   "A two-point try that loses a fumble meets (a) to (d) as a run or a pass does."
//
// How each term is read off the Timeline from timeline() at 1x (natural motion on, as the app draws):
// - The carrier: the mark of participants.ballCarrier, else .receiver, else .returner.
// - "The ball on the carrier's mark": within 0.1 yd of it. The carry starts at the first such sample
//   from the snap on. On a pass (a passer who is not the carrier) the ball has to have left the passer
//   first (more than 0.5 yd off him), so a play-action fake at the mesh is not read as the catch.
// - "The ball leaves the carrier": it has come loose once it is more than 0.5 yd from his mark. The
//   leave time is the last sample before that with the ball on him as he held it (to 0.001 yd), and
//   "where it came loose" is the ball's position then. These are the readings of LC-C4's sack time.
// - "The carry is at least 1 yd long": the ball's path from the start of the carry to the leave.
// - The twin: built from the event as the criterion lists. With no fumble it has no fumble class and
//   no detail.fumbleSpot either (timeline() draws class "fumble" and "fumbleCatch" as a fumble the
//   offense keeps), and the return's facts (touchdown, out of bounds) go with the return. Its whistle
//   is its liveEnd; its carry runs from its first sample with the ball on the carrier to its whistle.
// - "The raw clock": (t - snapAt) / k, k from the marks' nat. Every time below is compared in raw ms,
//   "within one key" is 25 raw ms.
// - (a2) peak speed: the spec's samples p_i = at(keys, snapAt + 25i), v_i = |p_(i+1) - p_(i-1)| /
//   0.05 s where i - 1 and i + 1 are both in the window, times k (the raw clock). "His own top" is
//   mark.nat.top.
// - (b) "the pick-up": the start of the hold that lasts to the whistle, that is the first sample of
//   the last run of samples with the ball on his mark (within 0.1 yd) at which it sits on him as it
//   does at the whistle (to 0.001 yd). "Until he reaches it" is read to the pick-up, not to the
//   first sample within 0.1 yd of his mark (LC-C4's reading): LC5 has the ball pop and roll for 400
//   ms or more "and it never jumps onto a recoverer who is already there", so a recoverer standing
//   by the carrier can have the ball pass within 0.1 yd of his mark before he picks it up ("LC5 as
//   built": seed 62 play 196 with no ratings).
// - (d) "350 ms before the whistle of the same carry with no fumble" is read where that carry lasts
//   350 ms or more. On a shorter one (a pass caught on the dead spot) the ball cannot leave him
//   before he has it; those are counted, and the key-for-key digest covers one.
// - (b) return speed "measured as in LC-C4": packages/app/test/strip-sack-ball.spec.test.ts, the
//   central difference and the forward 25 ms window over the keys from the pick-up to the whistle,
//   times k, against 1.15 x nat.top.
// - Reworded 2026-11-25 for docs/specs/m2-tackler-merged.md, section 3 ("Return time formulas (LC-C4,
//   LC-C5 b) are nat.top exact, and a return with a tackler may now be longer ... reword for plays
//   with a tackler only"), by test-writer at the lead's request. A play whose return ends in a
//   tackle (a named tackler, a holder at the whistle, no touchdown: the merged spec's "The whistle
//   extension applies to a return that ends in a tackle") may last longer (TM6). For it, (b) and (c)
//   read the formula and the 350 ms as lower bounds, and everything up to the tackler's own run
//   holds exactly: the same event drawn with the extension off (the test hook TimelineCtx.whistle
//   "planned") meets (b), (c) and (d) as written, and as drawn the ball leaves the carrier and the
//   recoverer picks it up at the planned build's raw times (2 raw ms, the 1 ms sampling at two
//   clocks), the whistle is never earlier, and the ball ends on the same spot. Every other play,
//   touchdowns and plays nobody holds at the whistle included, is held to (a) to (d) exactly.
// Positions are sampled every 1 ms. The field frame is yards from the offense's own goal line.
//
// The simulated games are the app's: playGame(seed, seed % 2 === 0 ? "home" : "away", seed), league
// seed 2026, seeds 1 to FUMBLE_CARRY_GAMES (default 150, the games "LC5 as built" measured). Play N
// is the N-th event with t === "play", counting from 1.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PlayResult } from "@clipboard-football/shared";
import { readDetail, type PlayEvent } from "../src/engine/types";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Key, type Pt, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { KICKOFF_UNIT, PUNT_RETURNED, snap } from "./fixtures";
import { KR_FUMBLE } from "./kickoff-return.fixtures";
import { stableHash } from "./stable-digest";
import { playRecordedGame as playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as {
  offense: Record<string, Record<string, number>>;
  packages: Record<string, Record<string, number>>;
  presetPackage: Record<string, string>;
};
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const tlOf = (event: PlayEvent, c: TimelineCtx = ctx): Timeline => timeline({ event, runoffSeconds: 0 }, templates, c);
/** The test hook of m2-tackler-merged.md: the carrier's own whistle, with no extension for the tackler. */
const plannedCtx = (c: TimelineCtx = ctx): TimelineCtx => ({ ...c, whistle: "planned" }) as TimelineCtx;
/**
 * A play that ends in a tackle (the lead's ruling, 2026-11-25), read from the event: the engine names a
 * tackler (on the field), it is not a touchdown, and the ball is not left unrecovered (a lost fumble
 * whose recoverer has no mark). A fumble the offense keeps ends in a tackle even where tl.holder is null.
 */
const endsInTackle = (tl: Timeline, ev: PlayEvent): boolean => {
  const parts = partsOf(ev);
  const unrecovered = (ev.play as { turnover?: string }).turnover === "fumble" && !tl.marks.some((m) => m.playerId === parts.fumbleRecoverer);
  return tl.tackler !== null && parts.tackler !== undefined && (ev.play as { touchdown?: boolean }).touchdown !== true && !unrecovered;
};
/** How far apart two raw times may be read and still be the same time (1 ms sampling on two clocks). */
const SAME_RAW_MS = 2;

const FORMATIONS = ["shotgun", "underCenter", "pistol", "empty", "heavy"] as const;
const RUN = ["insideRun", "outsideRun", "qbSneak"] as const;
const PASS = ["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"] as const;
const PRESETS = Object.keys(personnel.presetPackage);
const KEY = motion.keyMs;

/** The criterion's constants (test floors, never read from data). */
const C = {
  dt: 1,
  on: 0.1,
  exact: 0.001,
  loose: 0.5,
  /** (a) the ball's y at the leave against the fumble spot; the start of the two carries. */
  spotYards: 0.5,
  minCarryYards: 1,
  /** (a2) what the twin's peak may be exceeded by, as a share of his own top. */
  addTop: 0.01,
  /** (b) */
  nearYards: 3,
  pickUpMs: 400,
  topRatio: 1.15,
  /** (c) and (d) */
  afterLeaveMs: 350,
  deadYards: 0.01,
} as const;

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const speedYdS = (keys: readonly Key[], t0: number, t1: number): number => (dist(at(keys, t0), at(keys, t1)) / (t1 - t0)) * 1000;
type Mark = Timeline["marks"][number];
const kOf = (tl: Timeline): number => tl.marks.find((m) => m.nat !== undefined)?.nat?.k ?? 1;
/** Raw ms from the snap. */
const rawOf = (tl: Timeline, t: number): number => (t - tl.snapAt) / kOf(tl);

// ---------------------------------------------------------------- events shaped like the engine's

const ids = (prefix: string, counts: Record<string, number>): Record<string, string[]> => Object.fromEntries(Object.entries(counts).map(([pos, n]) => [pos, Array.from({ length: n }, (_, i) => `${prefix}-${pos}${i + 1}`)]));
const defenders = (preset: string): string[] => Object.values(ids("X", personnel.packages[personnel.presetPackage[preset] as string] as Record<string, number>)).flat();
const has = (formation: string, pos: string): boolean => ((personnel.offense[formation] as Record<string, number>)[pos] ?? 0) > 0;
/** Who carries a run in this formation: the QB on a sneak or with no back on the field, else the back. */
const runner = (formation: string, call: string): string => (call === "qbSneak" || !has(formation, "RB") ? "O-QB1" : "O-RB1");
/** The eligible receivers of a formation, in slot order. */
const eligible = (formation: string): string[] => Object.entries(ids("O", personnel.offense[formation] as Record<string, number>)).filter(([pos]) => pos === "WR" || pos === "TE" || pos === "RB").flatMap(([, v]) => v);

interface CarrySpec {
  /** "twoPoint": a try, run or pass by its call. */
  readonly kind: "run" | "scramble" | "pass" | "twoPoint";
  readonly formation: string;
  readonly call: string;
  readonly preset: string;
  /** The line of scrimmage, the fumble spot and the dead spot, in the offense's frame. */
  readonly los: number;
  readonly fumbleSpot?: number;
  readonly end: number;
  readonly carrier: string;
  readonly forcer?: string;
  readonly recoverer?: string;
  readonly tackler?: string;
  readonly airYards?: number;
  /** False: a fumble the offense keeps (class "fumble" or "fumbleCatch", no turnover). */
  readonly lost?: boolean;
}
const isRunCall = (call: string): boolean => (RUN as readonly string[]).includes(call);
/** A fumbled carry as the engine writes one (the shapes the app's games hold: see the sweep below). */
function mk(s: CarrySpec): PlayEvent {
  const lost = s.lost !== false;
  const onField = { offense: ids("O", personnel.offense[s.formation] as Record<string, number>), defense: ids("X", personnel.packages[personnel.presetPackage[s.preset] as string] as Record<string, number>) };
  const passLike = s.kind === "pass" || (s.kind === "twoPoint" && !isRunCall(s.call));
  const participants: Record<string, string> = passLike ? { passer: "O-QB1", target: s.carrier, receiver: s.carrier } : { ballCarrier: s.carrier };
  if (s.tackler !== undefined) participants["tackler"] = s.tackler;
  if (s.forcer !== undefined) participants["fumbleForcer"] = s.forcer;
  if (s.recoverer !== undefined) participants["fumbleRecoverer"] = s.recoverer;
  const detail: Record<string, unknown> = { participants, onField, headline: "h", yards: 0, class: s.kind === "scramble" ? "scramble" : passLike ? "fumbleCatch" : "fumble" };
  if (s.fumbleSpot !== undefined) detail["fumbleSpot"] = s.fumbleSpot;
  if (s.airYards !== undefined) detail["airYards"] = s.airYards;
  const end = { spot: s.end, possession: lost ? "defense" : "offense" };
  const play = (s.kind === "twoPoint" ? { kind: "twoPoint", seconds: 4, end, detail } : { kind: s.kind, seconds: 6, ...(lost ? { turnover: "fumble" } : {}), end, ...(lost && s.end < 0 ? { touchdown: true } : {}), detail }) as PlayResult;
  const before = s.kind === "twoPoint" ? snap({ phase: "try", spot: s.los, down: 0, distance: 0, clockRunning: false }) : snap({ spot: s.los, down: 1, distance: 10 });
  return {
    t: "play",
    before,
    offense: (s.kind === "twoPoint" ? { call: "goForTwo", twoPointPlay: s.call, formation: s.formation } : { call: s.call, formation: s.formation }) as PlayEvent["offense"],
    defense: s.preset,
    play,
    penalty: null,
    runoffTimeout: false,
    after: s.kind === "twoPoint" ? snap({ phase: "kickoff", spot: 35, down: 0, distance: 0 }) : lost ? snap({ possession: "away", spot: Math.max(0, 100 - s.end), down: 1, distance: 10 }) : snap({ spot: s.end, down: 2, distance: 10 }),
  };
}

const partsOf = (ev: PlayEvent): NonNullable<ReturnType<typeof readDetail>["participants"]> => readDetail(ev.play).participants ?? {};
const carrierIdOf = (ev: PlayEvent): string | undefined => partsOf(ev).ballCarrier ?? partsOf(ev).receiver ?? partsOf(ev).returner;
const endOf = (ev: PlayEvent): { spot: number; possession: string } => (ev.play as { end: { spot: number; possession: string } }).end;
const isKick = (ev: PlayEvent): boolean => ev.play.kind === "kickoff" || ev.play.kind === "punt";

/**
 * The same event with no fumble, its dead spot at `spot`: no turnover, no forcer or recoverer, the
 * carrier's side in possession, no fumble class and no fumble spot, airYards as it was. For LC-C5
 * (a) `spot` is the fumble spot and the tackler goes too ("no tackler"), with the touchdown and out
 * of bounds that belonged to the return; for (d) it is the event's own dead spot and the rest stays.
 */
function twinOf(ev: PlayEvent, spot: number, o: { readonly dropReturnFacts: boolean }): PlayEvent {
  const src = ev.play as unknown as Record<string, unknown>;
  const detail = { ...((src["detail"] ?? {}) as Record<string, unknown>) };
  const participants = { ...((detail["participants"] ?? {}) as Record<string, unknown>) };
  delete participants["fumbleForcer"];
  delete participants["fumbleRecoverer"];
  if (o.dropReturnFacts) delete participants["tackler"];
  delete detail["fumbleSpot"];
  if (detail["class"] === "fumble" || detail["class"] === "fumbleCatch") delete detail["class"];
  detail["participants"] = participants;
  const play: Record<string, unknown> = { ...src, end: { spot, possession: isKick(ev) ? "defense" : "offense" }, detail };
  delete play["turnover"];
  if (o.dropReturnFacts) {
    delete play["touchdown"];
    delete play["outOfBounds"];
  }
  const after = isKick(ev) ? { ...ev.after, possession: ev.before.possession === "home" ? ("away" as const) : ("home" as const), spot: 100 - spot } : { ...ev.after, possession: ev.before.possession, spot };
  return { ...ev, play: play as unknown as PlayResult, after };
}
/** LC-C5 (a)'s twin: no fumble, ending at the fumble spot. */
const twinAtFumbleSpot = (ev: PlayEvent): PlayEvent => twinOf(ev, readDetail(ev.play).fumbleSpot as number, { dropReturnFacts: true });
/** LC-C5 (d)'s "same carry with no fumble": no fumble, ending at the event's own dead spot. */
const twinAtDeadSpot = (ev: PlayEvent): PlayEvent => twinOf(ev, endOf(ev).spot, { dropReturnFacts: false });

// ---------------------------------------------------------------- the reading

interface Carry {
  readonly carrier: Mark;
  readonly k: number;
  /** His own top, yd/s on the raw clock. */
  readonly top: number;
  /** The first sample with the ball on his mark, and the ball then. */
  readonly startAt: number;
  readonly startSpot: Pt;
  /** The last sample with the ball on him before it leaves him, and the ball then (null: it is on him to the whistle). */
  readonly leaveAt: number | null;
  readonly leaveSpot: Pt | null;
  /** The end of the carry: the leave, or the whistle when the ball never leaves him. */
  readonly endAt: number;
  /** The ball's path from the start of the carry to its end, yd. */
  readonly yards: number;
  /** His peak speed over the carry on the raw clock (yd/s): the spec's central difference at the 25 ms keys inside it. */
  readonly peak: number;
}

/** Peak of the spec's v_i over the keys i with i - 1 and i + 1 both in [t0, t1], drawn yd/s. */
function peakCentral(tl: Timeline, keys: readonly Key[], t0: number, t1: number): number {
  let peak = 0;
  for (let i = Math.ceil((t0 - tl.snapAt) / KEY - 1e-9) + 1; tl.snapAt + (i + 1) * KEY <= t1 + 1e-9; i++) {
    const t = tl.snapAt + i * KEY;
    peak = Math.max(peak, speedYdS(keys, t - KEY, t + KEY));
  }
  return peak;
}

function carryOf(tl: Timeline, ev: PlayEvent): Carry {
  const parts = partsOf(ev);
  const id = carrierIdOf(ev);
  const carrier = tl.marks.find((m) => m.playerId === id);
  if (carrier === undefined) throw new Error(`no carrier mark (${id ?? "nobody named"})`);
  const gap = (keys: readonly Key[], t: number): number => dist(at(tl.ball, t), at(keys, t));
  // On a pass the ball leaves the passer before the carrier can catch it.
  let from = tl.snapAt;
  const passer = parts.passer !== undefined && parts.passer !== id ? tl.marks.find((m) => m.playerId === parts.passer) : undefined;
  if (passer !== undefined) {
    let thrown = NaN;
    for (let t = Math.max(tl.snapAt, tl.snapWindowEnd); t <= tl.liveEnd + 1e-9; t += C.dt) {
      if (gap(passer.keys, t) > C.loose) {
        thrown = t;
        break;
      }
    }
    if (Number.isNaN(thrown)) throw new Error("the ball never leaves the passer");
    from = thrown;
  }
  let startAt = NaN;
  for (let t = from; t <= tl.liveEnd + 1e-9; t += C.dt) {
    if (gap(carrier.keys, t) <= C.on) {
      startAt = t;
      break;
    }
  }
  if (Number.isNaN(startAt)) throw new Error("the ball is never on the carrier's mark");
  let looseAt = NaN;
  let held = Infinity;
  for (let t = startAt; t <= tl.liveEnd + 1e-9; t += C.dt) {
    const g = gap(carrier.keys, t);
    if (g > C.loose) {
      looseAt = t;
      break;
    }
    held = Math.min(held, g);
  }
  let leaveAt: number | null = null;
  if (!Number.isNaN(looseAt)) {
    leaveAt = looseAt;
    while (leaveAt > startAt && gap(carrier.keys, leaveAt) > held + C.exact) leaveAt -= C.dt;
  }
  const endAt = leaveAt ?? tl.liveEnd;
  let yards = 0;
  let prev = at(tl.ball, startAt);
  for (let t = startAt + C.dt; t < endAt - 1e-9; t += C.dt) {
    const p = at(tl.ball, t);
    yards += dist(prev, p);
    prev = p;
  }
  yards += dist(prev, at(tl.ball, endAt));
  const k = kOf(tl);
  const top = carrier.nat?.top ?? (motion.speed[carrier.position] as number);
  return { carrier, k, top, startAt, startSpot: at(tl.ball, startAt), leaveAt, leaveSpot: leaveAt === null ? null : at(tl.ball, leaveAt), endAt, yards, peak: peakCentral(tl, carrier.keys, startAt, endAt) * k };
}

interface Loose {
  readonly recoverer: Mark | null;
  /** The first sample after the leave with the ball within 0.1 yd of his mark (null: never). */
  readonly firstTouch: number | null;
  /** The start of the run of samples, ending at liveEnd, with the ball on him (null: he doesn't hold it at the whistle). */
  readonly heldFrom: number | null;
  /** The pick-up: the first sample of that run with the ball on him as at the whistle. */
  readonly pickUp: number | null;
  /** The ball's greatest distance from where it came loose, from the leave to the pick-up (to the whistle with no pick-up). */
  readonly looseMax: number;
  /** His peak speed on the return, drawn yd/s: the central difference and the forward 25 ms window (LC-C4's measurement). */
  readonly returnPeak: number;
  readonly returnPeakForward: number;
}

function looseOf(tl: Timeline, ev: PlayEvent, c: Carry): Loose {
  if (c.leaveAt === null || c.leaveSpot === null) throw new Error("the ball never leaves the carrier");
  const recoverer = tl.marks.find((m) => m.playerId === partsOf(ev).fumbleRecoverer) ?? null;
  const gap = (keys: readonly Key[], t: number): number => dist(at(tl.ball, t), at(keys, t));
  const times: number[] = [];
  for (let t = c.leaveAt + C.dt; t < tl.liveEnd - 1e-9; t += C.dt) times.push(t);
  times.push(tl.liveEnd);
  let firstTouch: number | null = null;
  let heldFrom: number | null = null;
  let pickUp: number | null = null;
  if (recoverer !== null) {
    firstTouch = times.find((t) => gap(recoverer.keys, t) <= C.on) ?? null;
    for (let i = times.length - 1; i >= 0 && gap(recoverer.keys, times[i] as number) <= C.on; i--) heldFrom = times[i] as number;
    if (heldFrom !== null) {
      const rest = gap(recoverer.keys, tl.liveEnd);
      const from = heldFrom;
      pickUp = times.find((t) => t >= from && gap(recoverer.keys, t) <= rest + C.exact) ?? null;
    }
  }
  const until = pickUp ?? tl.liveEnd;
  let looseMax = 0;
  for (let t = c.leaveAt; t < until - 1e-9; t += C.dt) looseMax = Math.max(looseMax, dist(at(tl.ball, t), c.leaveSpot));
  looseMax = Math.max(looseMax, dist(at(tl.ball, until), c.leaveSpot));
  let returnPeak = 0;
  let returnPeakForward = 0;
  if (recoverer !== null && pickUp !== null) {
    for (let i = Math.ceil((pickUp - tl.snapAt) / KEY); tl.snapAt + (i + 1) * KEY <= tl.liveEnd + 1e-9; i++) {
      const t = tl.snapAt + i * KEY;
      returnPeak = Math.max(returnPeak, speedYdS(recoverer.keys, t - KEY, t + KEY));
      returnPeakForward = Math.max(returnPeakForward, speedYdS(recoverer.keys, t, t + KEY));
    }
  }
  return { recoverer, firstTouch, heldFrom, pickUp, looseMax, returnPeak, returnPeakForward };
}

const ms = (x: number): string => x.toFixed(0);

/** What LC-C5 (a) and (a2) need from one play: the fumbled carry, its twin's, and whether the two are compared. */
interface Pair {
  readonly tl: Timeline;
  readonly c: Carry;
  readonly twinTl: Timeline;
  readonly twin: Carry;
  /** Raw ms between the two starts, and yards between the ball at them. */
  readonly startMs: number;
  readonly startYards: number;
  /** "Both carries start at the same place and time." */
  readonly sameStart: boolean;
  /** Compared for (a)'s time: the same start and a carry of 1 yd or more. */
  readonly compared: boolean;
  /** Both plays are drawn on the same clock (the same k). */
  readonly sameClock: boolean;
  /** Compared for (a2): the same window, on the same clock. */
  readonly a2Compared: boolean;
}
function pairOf(ev: PlayEvent, c0: TimelineCtx = ctx, drawn?: Timeline): Pair {
  const tl = drawn ?? tlOf(ev, c0);
  const c = carryOf(tl, ev);
  const twinEv = twinAtFumbleSpot(ev);
  const twinTl = tlOf(twinEv, c0);
  const twin = carryOf(twinTl, twinEv);
  const startMs = Math.abs(rawOf(tl, c.startAt) - rawOf(twinTl, twin.startAt));
  const startYards = dist(c.startSpot, twin.startSpot);
  const sameStart = startMs <= KEY + 1e-6 && startYards <= C.spotYards + 1e-6;
  const sameClock = Math.abs(c.k - twin.k) <= 1e-9;
  return { tl, c, twinTl, twin, startMs, startYards, sameStart, compared: sameStart && c.yards >= C.minCarryYards, sameClock, a2Compared: sameStart && sameClock };
}

/** LC-C5 (a) on one lost fumble with a fumble spot: the failures, in words (empty when it passes). */
function lcC5a(ev: PlayEvent, p: Pair): string[] {
  const bad: string[] = [];
  const fs = readDetail(ev.play).fumbleSpot as number;
  if (p.c.leaveAt === null || p.c.leaveSpot === null) return ["the ball never leaves the carrier"];
  if (!(Math.abs(p.c.leaveSpot.y - fs) <= C.spotYards + 1e-6)) bad.push(`the ball leaves the carrier at y ${p.c.leaveSpot.y.toFixed(2)}, the fumble spot is ${fs} (within ${C.spotYards})`);
  if (p.twin.leaveAt !== null) bad.push("the twin's carrier loses the ball (the twin is not a play with no fumble)");
  if (p.compared) {
    const leave = rawOf(p.tl, p.c.leaveAt);
    const whistle = rawOf(p.twinTl, p.twinTl.liveEnd);
    if (!(Math.abs(leave - whistle) <= KEY + 1e-6)) bad.push(`the ball leaves the carrier at ${ms(leave)} ms raw, the twin's whistle is at ${ms(whistle)} ms (${ms(leave - whistle)} ms apart, at most one ${KEY} ms key)`);
  }
  return bad;
}

/** LC-C5 (a2), the lead's wording, on a pair with the same window on the same clock: the fumbled carry's peak is at most the twin's plus 0.01 x his own top. */
function lcC5a2(p: Pair): string[] {
  if (p.c.leaveAt === null) return ["the ball never leaves the carrier"];
  if (!p.a2Compared) return [];
  const limit = p.twin.peak + C.addTop * p.c.top;
  return p.c.peak <= limit + 1e-6 ? [] : [`carrier peak ${p.c.peak.toFixed(2)} yd/s on the raw clock before the ball comes loose, his twin's ${p.twin.peak.toFixed(2)} (own top ${p.c.top.toFixed(2)}: ${(p.c.peak / p.c.top).toFixed(3)} x against ${(p.twin.peak / p.c.top).toFixed(3)} x, at most ${C.addTop} x more)`];
}

/** LC-C5 (b) on one lost fumble with a fumble spot and a known recoverer: the failures, in words. */
function lcC5b(tl: Timeline, ev: PlayEvent, c: Carry = carryOf(tl, ev), c0: TimelineCtx = ctx, exact: boolean = !endsInTackle(tl, ev)): string[] {
  if (c.leaveAt === null) return ["the ball never leaves the carrier"];
  const l = looseOf(tl, ev, c);
  const rec = l.recoverer;
  if (rec === null) return ["the recoverer has no mark"];
  const bad: string[] = [];
  const k = c.k;
  if (!(l.looseMax <= C.nearYards + 1e-6)) bad.push(`ball ${l.looseMax.toFixed(2)} yd from where it came loose before the recoverer picks it up (at most ${C.nearYards})`);
  if (l.heldFrom === null || l.pickUp === null) return [...bad, "the recoverer does not hold the ball at the whistle"];
  const wait = (l.pickUp - c.leaveAt) / k;
  if (!(wait >= C.pickUpMs - KEY - 1e-6)) bad.push(`the pick-up is ${ms(wait)} ms raw after the ball came loose (at least ${C.pickUpMs}, within one key)`);
  const rid = partsOf(ev).fumbleRecoverer;
  if (tl.holder !== rid) bad.push(`holder ${tl.holder ?? "null"}, the engine's recoverer is ${rid ?? "none"}`);
  const dead = at(tl.ball, tl.liveEnd);
  if (Math.abs(dead.y - endOf(ev).spot) > C.deadYards) bad.push(`ball at y ${dead.y.toFixed(2)} at the whistle, the engine's dead spot is ${endOf(ev).spot}`);
  const top = rec.nat?.top ?? (motion.speed[rec.position] as number);
  // Reworded at build (spec "Criteria reworded at build (none weakened)", LC-C5 (b); "Revision 2026-11-21:
  // long fumble returns fit the cap", LR2, LR-C4, LR-C6), as strip-sack-ball's LC-C4 is: a return whose
  // own-top whistle U = the pick-up + d / nat.top x 1000 + nat.accelMs / 2 + decelMs / 2 (raw) is more than
  // one key over live.maxMs is fitted. It is held to s in place of nat.top, in the formula and in the peak
  // bound (1.15 x s): s = d / (live.maxMs - the pick-up - that tail) x 1000, and at most
  // max(nat.top, fumble.returnMaxSpeed) (vmax, when the room is gone or too short). Unfitted (at least one
  // key under) keeps nat.top as written; within one key of the cap either reading passes.
  const tail = (rec.nat?.accelMs ?? 0) / 2 + motion.decelMs / 2;
  const dRet = dist(at(tl.ball, l.pickUp), dead);
  const pickRaw = (l.pickUp - tl.snapAt) / k;
  const U = pickRaw + (dRet / top) * 1000 + tail;
  const vmax = Math.max(top, motion.fumble.returnMaxSpeed);
  const room = motion.live.maxMs - pickRaw - tail;
  const sFit = room > 0 && (dRet / room) * 1000 <= vmax ? (dRet / room) * 1000 : vmax;
  const speeds = U > motion.live.maxMs + KEY ? [sFit] : U <= motion.live.maxMs - KEY ? [top] : [top, sFit];
  const ok = (f: (v: number) => boolean): boolean => speeds.some(f);
  const reading = speeds.length === 1 && speeds[0] !== top ? `fitted, s ${sFit.toFixed(2)}` : speeds.length === 2 ? `within a key of the cap, s ${sFit.toFixed(2)}` : "unfitted";
  for (const [name, peak] of [["central", l.returnPeak], ["forward", l.returnPeakForward]] as const)
    if (!ok((v) => peak * k <= C.topRatio * v + 1e-6)) bad.push(`return peak (${name}) ${peak.toFixed(2)} yd/s at k ${k.toFixed(3)}, own top ${top.toFixed(2)} (${((peak * k) / top).toFixed(3)} x on the raw clock, at most ${C.topRatio} x ${reading === "unfitted" ? "his top" : `the speed read (${reading})`})`);
  if ((ev.play as { outOfBounds?: boolean }).outOfBounds !== true) {
    if (rec.nat === undefined) bad.push("the recoverer has no nat record to read his top and accelMs from");
    else {
      const d = dRet;
      const wants = speeds.map((v) => (d / v) * 1000 + rec.nat!.accelMs / 2 + motion.decelMs / 2);
      const want = wants[0] as number;
      const got = (tl.liveEnd - l.pickUp) / k;
      if (exact) {
        if (!wants.some((w) => Math.abs(got - w) <= KEY + 1e-6)) bad.push(`the return takes ${ms(got)} ms raw over ${d.toFixed(2)} yd, the formula gives ${ms(want)} (${ms(got - want)} ms off, at most one ${KEY} ms key; ${reading})`);
      } else {
        // Ends in a tackle: the formula holds to his arrival at the dead spot, and he may then hold it there to the whistle.
        let arrive = tl.liveEnd;
        for (let t = tl.liveEnd; t >= l.pickUp; t -= 1) {
          if (dist(at(tl.ball, t), dead) > 1e-6) break;
          arrive = t;
        }
        const toSpot = (arrive - l.pickUp) / k;
        if (!wants.some((w) => Math.abs(toSpot - w) <= KEY + 1e-6)) bad.push(`the return reaches the dead spot ${ms(toSpot)} ms raw after the pick-up over ${d.toFixed(2)} yd, the formula gives ${ms(want)} (${ms(toSpot - want)} ms off, at most one ${KEY} ms key; a hold at the spot may follow)`);
      }
    }
  }
  if (exact) return bad;
  // A return that ends in a tackle: up to the tackler's own run it is the play with the extension off.
  const off = tlOf(ev, plannedCtx(c0));
  const oc = carryOf(off, ev);
  bad.push(...lcC5b(off, ev, oc, c0, true).map((b) => `with the extension off: ${b}`));
  const ol = looseOf(off, ev, oc);
  if (oc.leaveAt !== null && Math.abs(rawOf(tl, c.leaveAt) - rawOf(off, oc.leaveAt)) > SAME_RAW_MS) bad.push(`the ball leaves the carrier at ${ms(rawOf(tl, c.leaveAt))} ms raw, ${ms(rawOf(off, oc.leaveAt))} with the extension off`);
  if (ol.pickUp !== null && Math.abs(rawOf(tl, l.pickUp) - rawOf(off, ol.pickUp)) > SAME_RAW_MS) bad.push(`the pick-up is at ${ms(rawOf(tl, l.pickUp))} ms raw, ${ms(rawOf(off, ol.pickUp))} with the extension off`);
  if (rawOf(tl, tl.liveEnd) < rawOf(off, off.liveEnd) - 1e-6) bad.push(`the whistle is at ${ms(rawOf(tl, tl.liveEnd))} ms raw, earlier than with the extension off (${ms(rawOf(off, off.liveEnd))})`);
  if (dist(at(tl.ball, tl.liveEnd), at(off.ball, off.liveEnd)) > 1e-6) bad.push("the ball ends elsewhere than with the extension off");
  return bad;
}

/** LC-C5 (c) on one lost fumble with a fumble spot and no known recoverer: the failures, in words. */
function lcC5c(tl: Timeline, ev: PlayEvent, c0: TimelineCtx = ctx, exact: boolean = !endsInTackle(tl, ev)): string[] {
  const c = carryOf(tl, ev);
  if (c.leaveAt === null) return ["the ball never leaves the carrier"];
  const bad: string[] = [];
  const after = (tl.liveEnd - c.leaveAt) / c.k;
  if (!exact) {
    // Unreachable as (c) is worded (nobody holds the ball), kept so a tackler's return is never read as exact.
    const off = tlOf(ev, plannedCtx(c0));
    bad.push(...lcC5c(off, ev, c0, true).map((b) => `with the extension off: ${b}`));
    if (!(after >= C.afterLeaveMs - KEY - 1e-6)) bad.push(`the whistle is ${ms(after)} ms raw after the ball leaves the carrier (at least ${C.afterLeaveMs}, within one key)`);
  } else if (!(Math.abs(after - C.afterLeaveMs) <= KEY + 1e-6)) bad.push(`the whistle is ${ms(after)} ms raw after the ball leaves the carrier (${C.afterLeaveMs}, within one key)`);
  const dead = at(tl.ball, tl.liveEnd);
  if (Math.abs(dead.y - endOf(ev).spot) > C.deadYards) bad.push(`ball at y ${dead.y.toFixed(2)} at the whistle, the engine's dead spot is ${endOf(ev).spot}`);
  if (tl.holder !== null) bad.push(`holder ${tl.holder}, nobody holds the ball`);
  return bad;
}

/** LC-C5 (d), what a test can read, on one fumble with no fumble spot: the failures, in words. */
function lcC5d(ev: PlayEvent, c0: TimelineCtx = ctx): string[] {
  const tl = tlOf(ev, c0);
  if (tl.tackler === null) return lcC5dExact(ev, c0);
  // A tackler named: (d) as written with the extension off on both carries (the one with no fumble may end
  // in a tackle and be longer); as drawn the same leave, never an earlier whistle, and the same one where
  // this play does not end in a tackle.
  const off = tlOf(ev, plannedCtx(c0));
  const bad = lcC5dExact(ev, plannedCtx(c0)).map((b) => `with the extension off: ${b}`);
  const c = carryOf(tl, ev);
  const oc = carryOf(off, ev);
  if (c.leaveAt === null || oc.leaveAt === null) return [...bad, "the ball never leaves the carrier"];
  if (Math.abs(rawOf(tl, c.leaveAt) - rawOf(off, oc.leaveAt)) > SAME_RAW_MS) bad.push(`the ball leaves the carrier at ${ms(rawOf(tl, c.leaveAt))} ms raw, ${ms(rawOf(off, oc.leaveAt))} with the extension off`);
  if (rawOf(tl, tl.liveEnd) < rawOf(off, off.liveEnd) - 1e-6) bad.push("the whistle is earlier than with the extension off");
  if (!endsInTackle(tl, ev) && Math.abs(rawOf(tl, tl.liveEnd) - rawOf(off, off.liveEnd)) > 1e-6) bad.push(`no return ends in a tackle, yet the whistle is ${ms(rawOf(tl, tl.liveEnd) - rawOf(off, off.liveEnd))} ms raw later than with the extension off`);
  if (dist(at(tl.ball, tl.liveEnd), at(off.ball, off.liveEnd)) > 1e-6) bad.push("the ball ends elsewhere than with the extension off");
  return bad;
}
/** (d) as written, on one event drawn with `c0`. */
function lcC5dExact(ev: PlayEvent, c0: TimelineCtx): string[] {
  const tl = tlOf(ev, c0);
  const c = carryOf(tl, ev);
  if (c.leaveAt === null || c.leaveSpot === null) return ["the ball never leaves the carrier"];
  const twinEv = twinAtDeadSpot(ev);
  const twinTl = tlOf(twinEv, c0);
  const twin = carryOf(twinTl, twinEv);
  const bad: string[] = [];
  if (twin.leaveAt !== null) bad.push("the twin's carrier loses the ball (the twin is not a play with no fumble)");
  if (!(Math.abs(c.leaveSpot.y - endOf(ev).spot) <= C.spotYards + 1e-6)) bad.push(`the ball leaves the carrier at y ${c.leaveSpot.y.toFixed(2)}, the dead spot is ${endOf(ev).spot}`);
  if (!longEnough(twinTl, twin)) return bad;
  const leave = rawOf(tl, c.leaveAt);
  const twinWhistle = rawOf(twinTl, twinTl.liveEnd);
  if (!(Math.abs(twinWhistle - leave - C.afterLeaveMs) <= KEY + 1e-6)) bad.push(`the ball leaves the carrier at ${ms(leave)} ms raw, ${ms(twinWhistle - leave)} ms before the whistle of the same carry with no fumble (${ms(twinWhistle)} ms; ${C.afterLeaveMs}, within one key)`);
  const known = tl.marks.some((m) => m.playerId === partsOf(ev).fumbleRecoverer);
  if (!known) {
    const whistle = rawOf(tl, tl.liveEnd);
    if (!(Math.abs(whistle - twinWhistle) <= KEY + 1e-6)) bad.push(`no known recoverer: the whistle is at ${ms(whistle)} ms raw, the same carry with no fumble ends at ${ms(twinWhistle)}`);
  }
  return bad;
}
/** (d)'s timing can be read: the carry with no fumble lasts the 350 ms the ball is loose for, and a key. */
const longEnough = (twinTl: Timeline, twin: Carry): boolean => rawOf(twinTl, twinTl.liveEnd) - rawOf(twinTl, twin.startAt) >= C.afterLeaveMs + KEY;
/** Whether (d)'s timing can be read on this event. */
function dTimed(ev: PlayEvent, c0: TimelineCtx = ctx): boolean {
  const twinEv = twinAtDeadSpot(ev);
  const twinTl = tlOf(twinEv, c0);
  return longEnough(twinTl, carryOf(twinTl, twinEv));
}

/** Lost to the defense on a carry that is not a sack: LC-C5's plays (with or without a fumble spot). */
function lostCarry(ev: PlayEvent): boolean {
  const p = ev.play;
  const parts = partsOf(ev);
  if (p.kind === "run" || p.kind === "scramble" || p.kind === "pass") return p.turnover === "fumble" && p.end.possession === "defense";
  // A try's result has no `turnover`: the defense ends with the ball, nobody intercepted it and it was not a sack.
  if (p.kind === "twoPoint") return p.end.possession === "defense" && parts.interceptor === undefined && parts.sacker === undefined && carrierIdOf(ev) !== undefined;
  return false;
}

// ================================================================ built fixtures

interface Built {
  readonly name: string;
  readonly group: "run" | "scramble" | "pass" | "try";
  readonly shape: string;
  readonly ev: PlayEvent;
}

/** The line, the fumble spot and the dead spot. `onY`: the fumble spot is on the dead spot's y. */
const SHAPES = [
  { name: "66 yd return touchdown", los: 60, fumbleSpot: 65, end: -1 },
  { name: "9 yd return", los: 40, fumbleSpot: 47, end: 38 },
  { name: "recovered on the fumble spot's y", los: 40, fumbleSpot: 45, end: 45 },
  { name: "return upfield", los: 30, fumbleSpot: 34, end: 52 },
] as const;
const TRY_SHAPES = [
  { name: "try, recovered on the fumble spot's y", los: 98, fumbleSpot: 99, end: 99 },
  { name: "try, returned 30 yd", los: 98, fumbleSpot: 99, end: 69 },
] as const;

function builtFixtures(recovererOf: (preset: string, i: number) => string | undefined): Built[] {
  const out: Built[] = [];
  let i = 0;
  const rotate = (preset: string): { forcer: string; recoverer?: string } => {
    const d = defenders(preset);
    const recoverer = recovererOf(preset, i);
    // Every fourth case the forcer recovers his own strip.
    const forcer = i % 4 === 0 && recoverer !== undefined && d.includes(recoverer) ? recoverer : (d[(i * 7 + 3) % d.length] as string);
    return recoverer === undefined ? { forcer } : { forcer, recoverer };
  };
  for (const formation of FORMATIONS)
    for (const call of RUN)
      for (const preset of PRESETS) {
        const shape = SHAPES[i % SHAPES.length] as (typeof SHAPES)[number];
        const r = rotate(preset);
        i++;
        const carrier = runner(formation, call);
        out.push({ name: `run, ${shape.name}: ${formation} ${call} vs ${preset}, carrier ${carrier}, recoverer ${r.recoverer ?? "none"}`, group: "run", shape: shape.name, ev: mk({ kind: "run", formation, call, preset, ...shape, carrier, tackler: "O-OL3", ...r }) });
      }
  for (const formation of FORMATIONS)
    for (const call of PASS) {
      const preset = PRESETS[i % PRESETS.length] as string;
      const shape = SHAPES[i % SHAPES.length] as (typeof SHAPES)[number];
      const r = rotate(preset);
      i++;
      out.push({ name: `scramble, ${shape.name}: ${formation} ${call} vs ${preset}, recoverer ${r.recoverer ?? "none"}`, group: "scramble", shape: shape.name, ev: mk({ kind: "scramble", formation, call, preset, ...shape, carrier: "O-QB1", tackler: "O-OL3", ...r }) });
    }
  for (const formation of FORMATIONS)
    for (const call of PASS)
      for (const preset of PRESETS) {
        const shape = SHAPES[i % SHAPES.length] as (typeof SHAPES)[number];
        const r = rotate(preset);
        const e = eligible(formation);
        const carrier = e[i % e.length] as string;
        i++;
        // The engine writes no airYards today, so the catch is drawn from the call. Every other fixture
        // has them (the catch 4 yd short of the fumble spot, 1 yd past the line at least), which pins
        // the catch in the fumbled play and its twin alike.
        const air = i % 2 === 0 ? { airYards: Math.max(1, shape.fumbleSpot - shape.los - 4) } : {};
        out.push({ name: `pass, ${shape.name}: ${formation} ${call} vs ${preset}, receiver ${carrier}, recoverer ${r.recoverer ?? "none"}${"airYards" in air ? `, airYards ${air.airYards}` : ""}`, group: "pass", shape: shape.name, ev: mk({ kind: "pass", formation, call, preset, ...shape, carrier, tackler: "O-OL3", ...r, ...air }) });
      }
  for (const formation of FORMATIONS)
    for (const call of [...RUN, ...PASS]) {
      const preset = PRESETS[i % PRESETS.length] as string;
      const shape = TRY_SHAPES[i % TRY_SHAPES.length] as (typeof TRY_SHAPES)[number];
      const r = rotate(preset);
      const e = eligible(formation);
      const carrier = isRunCall(call) ? runner(formation, call) : (e[i % e.length] as string);
      i++;
      out.push({ name: `${shape.name}: ${formation} ${call} vs ${preset}, carrier ${carrier}, recoverer ${r.recoverer ?? "none"}`, group: "try", shape: shape.name, ev: mk({ kind: "twoPoint", formation, call, preset, ...shape, carrier, ...r }) });
    }
  return out;
}

/**
 * Floors on how many built fixtures each comparison holds, so an exemption cannot swallow the check.
 * Counted on the build of 2026-11-20 with a known recoverer: (a) compares 212 of the 325 passes (all
 * 162 with airYards start where the twin's does; 50 are carries under 1 yd) and all 235 runs,
 * scrambles and tries; (a2) compares 393 of 585 (513 start together; in 50 the fumbled play is over
 * the 14 s cap, in 114 the twin is under the 1.8 s floor). With no known recoverer (a2) compares 473
 * of 669.
 */
const PASSES_COMPARED = 150;
const A2_COMPARED = 300;

interface Checked extends Built {
  readonly p: Pair;
  readonly a: readonly string[];
  readonly a2: readonly string[];
}
const check = (b: Built): Checked => {
  const p = pairOf(b.ev);
  return { ...b, p, a: lcC5a(b.ev, p), a2: lcC5a2(p) };
};
const report = (bad: readonly string[]): void => {
  expect(bad.slice(0, 20)).toEqual([]);
  expect(bad.length).toBe(0);
};

describe("LC-C5 on built fumbled carries with a known recoverer: runs, sneaks, scrambles, passes and two-point tries", () => {
  const cases = builtFixtures((preset, i) => {
    const d = defenders(preset);
    return d[i % d.length] as string;
  });
  let memo: Checked[] | null = null;
  const checked = (): Checked[] => (memo ??= cases.map(check));

  it("the fixtures cover every run call and pass call in every formation against every preset, every shape, tries, and every defender position recovering", () => {
    const positions = new Set(cases.map((c) => (partsOf(c.ev).fumbleRecoverer ?? "").replace(/^X-|\d+$/g, "")));
    expect([...positions].sort()).toEqual(["CB", "DL", "LB", "S"]);
    expect(cases.filter((c) => c.group === "run").length).toBe(FORMATIONS.length * RUN.length * PRESETS.length);
    expect(cases.filter((c) => c.group === "pass").length).toBe(FORMATIONS.length * PASS.length * PRESETS.length);
    expect(cases.filter((c) => c.group === "scramble").length).toBe(FORMATIONS.length * PASS.length);
    expect(cases.filter((c) => c.group === "try").length).toBe(FORMATIONS.length * (RUN.length + PASS.length));
    for (const g of ["run", "pass"] as const) expect(new Set(cases.filter((c) => c.group === g).map((c) => c.shape)).size, g).toBe(SHAPES.length);
    // On the dead spot's y and off it.
    expect(cases.filter((c) => readDetail(c.ev.play).fumbleSpot === endOf(c.ev).spot).length).toBeGreaterThan(100);
    expect(cases.filter((c) => readDetail(c.ev.play).fumbleSpot !== endOf(c.ev).spot).length).toBeGreaterThan(300);
    expect(cases.every((c) => lostCarry(c.ev))).toBe(true);
  });

  it("(a) the ball leaves the carrier at the fumble spot; on every carry of 1 yd or more that starts where its twin's does, at the twin's whistle within one key", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => c.a.map((b) => `${c.name}: ${b}`)));
  });

  it("(a) every run, sneak, scramble and run try starts where its twin's does and is compared; so are most passes", { timeout: 300_000 }, () => {
    const runs = checked().filter((c) => c.group === "run" || c.group === "scramble" || (c.group === "try" && isRunCall(c.ev.offense.twoPointPlay ?? "")));
    report(runs.filter((c) => !c.p.sameStart).map((c) => `${c.name}: the carries start ${ms(c.p.startMs)} ms and ${c.p.startYards.toFixed(2)} yd apart`));
    expect(runs.filter((c) => c.p.compared).length).toBeGreaterThan(0.9 * runs.length);
    // "A pass can differ": the catch is drawn between the line and the dead spot when the engine gives no airYards.
    const passes = checked().filter((c) => c.group === "pass");
    expect(passes.filter((c) => c.p.compared).length).toBeGreaterThan(PASSES_COMPARED);
    const withAir = passes.filter((c) => readDetail(c.ev.play).airYards !== undefined);
    report(withAir.filter((c) => !c.p.sameStart).map((c) => `${c.name}: the carries start ${ms(c.p.startMs)} ms and ${c.p.startYards.toFixed(2)} yd apart`));
  });

  it("(a2) the fumble adds no speed: on every pair with the same window on the same clock, the carrier's peak before the ball comes loose is at most his twin's plus 0.01 x his own top", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => c.a2.map((b) => `${c.name}: ${b}`)));
    expect(checked().filter((c) => c.p.a2Compared).length).toBeGreaterThan(A2_COMPARED);
  });

  it("(b) the ball stays within 3 yd of where it came loose until he picks it up 400 ms or more later, he holds it to the whistle at the engine's dead spot, and his return is at his own speed for the formula's time", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => lcC5b(c.p.tl, c.ev, c.p.c).map((b) => `${c.name}: ${b}`)));
  });

  it("(b) holds with the fumble spot on the dead spot's y: the return is the short run from where the ball rolled back to the dead spot", { timeout: 300_000 }, () => {
    const onY = checked().filter((c) => readDetail(c.ev.play).fumbleSpot === endOf(c.ev).spot);
    expect(onY.length).toBeGreaterThan(100);
    for (const c of onY) {
      const l = looseOf(c.p.tl, c.ev, c.p.c);
      expect(l.pickUp, c.name).not.toBeNull();
      // He picks it up within 3 yd of the dead spot and the whistle comes after the pick-up, not with it.
      expect(dist(at(c.p.tl.ball, l.pickUp as number), at(c.p.tl.ball, c.p.tl.liveEnd)), c.name).toBeLessThanOrEqual(C.nearYards);
      expect(c.p.tl.liveEnd, c.name).toBeGreaterThan(l.pickUp as number);
    }
  });

  it("off the dead spot's y the recoverer carries the return: the ball is on his mark at every sample from the pick-up to the whistle", { timeout: 300_000 }, () => {
    const long = checked().filter((c) => c.shape === "66 yd return touchdown");
    expect(long.length).toBeGreaterThan(50);
    for (const c of long.filter((_, n) => n % 10 === 0)) {
      const l = looseOf(c.p.tl, c.ev, c.p.c);
      expect(l.pickUp, c.name).not.toBeNull();
      const rec = l.recoverer as Mark;
      expect(Math.abs(at(c.p.tl.ball, l.pickUp as number).y - at(c.p.tl.ball, c.p.tl.liveEnd).y), c.name).toBeGreaterThan(55);
      for (let t = l.pickUp as number; t <= c.p.tl.liveEnd; t += C.dt) expect(dist(at(c.p.tl.ball, t), at(rec.keys, t))).toBeLessThanOrEqual(C.on);
    }
  });

  it("LC5: the carrier is timed to the fumble spot, not to where the return ended (a QB sneak stripped 5 yd behind the line and returned 48 yd)", () => {
    // The shape of seed 68 play 89: before LC5 the QB took 5.7 s to reach the fumble spot.
    const ev = mk({ kind: "run", formation: "empty", call: "qbSneak", preset: "nickelCover3", los: 52, fumbleSpot: 47, end: -1, carrier: "O-QB1", forcer: "X-DL2", recoverer: "X-DL1" });
    const p = pairOf(ev);
    expect(lcC5a(ev, p)).toEqual([]);
    expect(p.compared).toBe(true);
    const carryMs = rawOf(p.tl, p.c.leaveAt as number) - rawOf(p.tl, p.c.startAt);
    // The path to the fumble spot at his own top speed, with slack: nowhere near the 48 yd return's time.
    expect(carryMs).toBeLessThan((p.c.yards / p.c.top) * 1000 + 1500);
    expect(rawOf(p.tl, p.tl.liveEnd) - rawOf(p.tl, p.c.leaveAt as number)).toBeGreaterThan(5000);
  });
});

// ================================================================ (c) no known recoverer

describe("LC-C5 (c) on built fumbled carries with a fumble spot and no known recoverer", () => {
  const unnamed = builtFixtures(() => undefined);
  // A recoverer the engine names who has no mark on the field is not known either.
  const offField = builtFixtures(() => "X-LB9").filter((_, n) => n % 7 === 0);
  let memo: Checked[] | null = null;
  const checked = (): Checked[] => (memo ??= [...unnamed, ...offField].map(check));

  it("the fixtures name no recoverer on the field", () => {
    expect(unnamed.length).toBeGreaterThan(500);
    expect(offField.length).toBeGreaterThan(50);
    for (const c of [...unnamed, ...offField].filter((_, n) => n % 25 === 0)) expect(tlOf(c.ev).marks.some((m) => m.playerId === partsOf(c.ev).fumbleRecoverer), c.name).toBe(false);
  });

  it("(c) the whistle is 350 ms after the ball leaves the carrier, the ball is on the dead spot and nobody holds it", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => lcC5c(c.p.tl, c.ev).map((b) => `${c.name}: ${b}`)));
  });

  it("(a) holds with no known recoverer too: the ball leaves the carrier at the fumble spot, at the twin's whistle", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => c.a.map((b) => `${c.name}: ${b}`)));
  });

  it("(a2) holds with no known recoverer too: the fumble adds no speed", { timeout: 300_000 }, () => {
    report(checked().flatMap((c) => c.a2.map((b) => `${c.name}: ${b}`)));
    expect(checked().filter((c) => c.p.a2Compared).length).toBeGreaterThan(A2_COMPARED);
  });

  it("no return is drawn: no defender is moved to the dead spot of a long return", { timeout: 300_000 }, () => {
    const long = checked().filter((c) => c.shape === "66 yd return touchdown" && partsOf(c.ev).fumbleRecoverer === undefined);
    expect(long.length).toBeGreaterThan(50);
    for (const c of long.filter((_, n) => n % 10 === 0)) {
      const dead = at(c.p.tl.ball, c.p.tl.liveEnd);
      for (const m of c.p.tl.marks.filter((x) => x.side === "X")) expect(dist(at(m.keys, c.p.tl.liveEnd), dead), `${c.name} ${m.slot}`).toBeGreaterThan(5);
    }
  });
});

// ================================================================ (d) no fumble spot

/** Every drawn key of a Timeline and what ends it, as one digest. */
// Rounded to 1e-6 before hashing, so the digests hold across platforms (stable-digest.ts).
const digest = (tl: Timeline): string => stableHash({ marks: tl.marks.map((m) => [m.side, m.slot, m.keys]), ball: tl.ball, scale: tl.ballScale, snapAt: tl.snapAt, liveEnd: tl.liveEnd, total: tl.total, holder: tl.holder, labels: tl.labels });

describe("LC-C5 (d): an event with no detail.fumbleSpot is drawn as before LC5", () => {
  const base = { formation: "shotgun", preset: "nickelCover3", los: 40, end: 47, tackler: "O-OL3", forcer: "X-LB1" } as const;
  const kickFumble = (o: { recoverer?: string; fumbleSpot?: number; end?: number }): PlayEvent => {
    const src = KR_FUMBLE.play as unknown as { detail: Record<string, unknown> };
    const detail: Record<string, unknown> = { ...src.detail, onField: KICKOFF_UNIT, participants: { kicker: "H-K1", returner: "A-S1", fumbleForcer: "H-LB2", ...(o.recoverer === undefined ? {} : { fumbleRecoverer: o.recoverer }) } };
    delete detail["fumbleSpot"];
    if (o.fumbleSpot !== undefined) detail["fumbleSpot"] = o.fumbleSpot;
    return { ...KR_FUMBLE, play: { ...(KR_FUMBLE.play as object), end: { spot: o.end ?? 72, possession: "offense" }, detail } as unknown as PlayResult };
  };
  const puntFumble = (recoverer?: string): PlayEvent => {
    const src = PUNT_RETURNED.play as unknown as { detail: Record<string, unknown> };
    const detail = { ...src.detail, class: "fumble", participants: { punter: "H-P1", returner: "A-WR1", fumbleForcer: "H-LB1", ...(recoverer === undefined ? {} : { fumbleRecoverer: recoverer }) } };
    return { ...PUNT_RETURNED, play: { ...(PUNT_RETURNED.play as object), turnover: "fumble", end: { spot: 78, possession: "offense" }, detail } as unknown as PlayResult, after: snap({ possession: "home", spot: 78, down: 1, distance: 10 }) };
  };
  /** Old records and the engine's plays that carry no fumble spot. */
  const NO_SPOT: Readonly<Record<string, PlayEvent>> = {
    "run lost, known recoverer": mk({ kind: "run", call: "insideRun", carrier: "O-RB1", recoverer: "X-CB1", ...base }),
    "run lost, no recoverer": mk({ kind: "run", call: "outsideRun", carrier: "O-RB1", ...base }),
    "sneak lost, known recoverer": mk({ kind: "run", call: "qbSneak", carrier: "O-QB1", recoverer: "X-DL2", ...base, formation: "underCenter", end: 41 }),
    "scramble lost, no recoverer": mk({ kind: "scramble", call: "deepPass", carrier: "O-QB1", ...base }),
    "pass lost, known recoverer": mk({ kind: "pass", call: "shortPass", carrier: "O-WR2", recoverer: "X-S1", ...base, end: 52 }),
    "pass lost, no recoverer": mk({ kind: "pass", call: "intermediatePass", carrier: "O-TE1", ...base, end: 55 }),
    "run fumble the offense keeps": mk({ kind: "run", call: "insideRun", carrier: "O-RB1", lost: false, ...base }),
    "run fumble the offense keeps, no forcer named": mk({ kind: "run", call: "outsideRun", carrier: "O-RB1", lost: false, formation: "pistol", preset: "baseCover3", los: 40, end: 44 }),
    "pass fumble the offense keeps": mk({ kind: "pass", call: "shortPass", carrier: "O-WR1", lost: false, ...base, end: 50 }),
    "try lost on a run, known recoverer": mk({ kind: "twoPoint", call: "insideRun", carrier: "O-RB1", recoverer: "X-LB2", formation: "shotgun", preset: "goalLine", los: 98, end: 99 }),
    "try lost on a pass, no recoverer": mk({ kind: "twoPoint", call: "shortPass", carrier: "O-WR1", formation: "shotgun", preset: "goalLine", los: 98, end: 99 }),
    "kickoff return fumble, kicking team recovers, known recoverer": kickFumble({ recoverer: "H-CB1" }),
    "kickoff return fumble, no recoverer": kickFumble({}),
    "punt return fumble, kicking team recovers, known recoverer": puntFumble("H-LB2"),
    "punt return fumble, no recoverer": puntFumble(),
  };
  /**
   * digest() of each NO_SPOT event's Timeline as drawn by the timeline.ts of commit 59e1f6f, the last
   * before LC3 and LC5 (the rest of the tree, data included, as of 2026-11-20). A fixed reference:
   * recapture it only when a change to plays with no fumble spot was meant, never to make (d) pass.
   */
  const BEFORE_LC5: Readonly<Record<string, string>> = {
    // Re-recorded 2026-12-12 on the merge of origin/m2/playable (docs/DECISIONS.md, "Three last rulings", ruling 9, and "Merged into
    // m2/playable (2026-12-12)"): every value below is the digest on merge commit bd1677f, the motion playtest fixes on m2/playable; 13 of 15 changed.
    // Re-recorded 2026-12-03 from the merged tree at commit 88486a6 (docs/DECISIONS.md, "CI merge: references re-recorded, far-side tackler and two carries accepted" (Joseph, 2026-12-03)): every value below is that tree's digest; the CI motion changes moved them all.
    // Rounded 2026-12-05: re-recorded from commit f457edd under Node 24 with digest() rounding every number to 1e-6
    // (stable-digest.ts), as the CI run of 2026-12-04 showed a one-ulp difference on Linux x64; the drawing is unchanged.
    "run lost, known recoverer": "972424a9617b1529",
    "run lost, no recoverer": "bc55bc10154f27d5",
    "sneak lost, known recoverer": "b5485bd71b4280cb",
    "scramble lost, no recoverer": "7d2b3fc62014ebad",
    "pass lost, known recoverer": "f4f0f3bd859c3088",
    "pass lost, no recoverer": "c4ab0ef4a6453602",
    "run fumble the offense keeps": "143b4f6683da85da",
    // Re-saved once, Joseph 2026-11-30 ("Yes, re-save once"; DECISIONS.md, Plausible tackler): old value
    // 4ae9b3a2e584ca28. Drawn on the working tree (timeline.ts sha256 bbd7913c9726...); the same digest with the
    // OL-tackler fight-end hunk reverted, and the play names no tackler, so it is never extended.
    // Re-recorded 2026-12-07 by docs/DECISIONS.md, "R-C8 stalk fallback on miss" (Joseph, 2026-12-07; "Yes, re-record"): old value 3333c1ce7db76a10. Its unrated WR1 never locks on his shadow and takes the fallback engagement after the read; drawn on the working tree.
    "run fumble the offense keeps, no forcer named": "553907f8fd60db83",
    "pass fumble the offense keeps": "88fd811e7c188f05",
    // Re-recorded 2026-12-07 by docs/DECISIONS.md, "R-C8 stalk fallback on miss" (Joseph, 2026-12-07; "Yes, re-record"): old value 8ff25e0b1fa0d485. Its unrated WR1 never locks on his shadow and takes the fallback engagement after the read; drawn on the working tree.
    "try lost on a run, known recoverer": "00aaf8c69c1d9257",
    "try lost on a pass, no recoverer": "97264c0f0461a678",
    // Re-saved once, Joseph 2026-11-30 ("Yes, re-save once"): old values 24f6b01750aa6666 and
    // 6c98403392206cda. Kicks, never extended; the same digests with the OL-tackler fight-end hunk reverted.
    "kickoff return fumble, kicking team recovers, known recoverer": "b22ea762a89cbb3c",
    "kickoff return fumble, no recoverer": "59622439d9447e58",
    "punt return fumble, kicking team recovers, known recoverer": "b65401e85227c7dd",
    "punt return fumble, no recoverer": "480d70bb9ec64f08",
  };

  /**
   * The same drawings with the named tackler's own mark left out (m2-tackler-merged.md: his departure
   * moves to the throw or handoff plus his delay, TM2, and a return that ends in a tackle may last
   * longer, TM6). Captured 2026-11-25 by test-writer from the tree just before the timeline half,
   * whose full digests equal BEFORE_LC5 for every entry, so it is the same drawing. Never recaptured to
   * make (d) pass.
   */
  const BEFORE_LC5_BUT_TACKLER: Readonly<Record<string, string>> = {
    // Re-recorded 2026-12-12 on the merge of origin/m2/playable (docs/DECISIONS.md, "Three last rulings", ruling 9, and "Merged into
    // m2/playable (2026-12-12)"): every value below is the digest on merge commit bd1677f, the motion playtest fixes on m2/playable; 8 of 8 changed.
    // Re-recorded 2026-12-03 from the merged tree at commit 88486a6 (docs/DECISIONS.md, "CI merge: references re-recorded, far-side tackler and two carries accepted" (Joseph, 2026-12-03)): every value below is that tree's digest; the CI motion changes moved them all.
    // Rounded 2026-12-05: re-recorded from commit f457edd under Node 24 with digest() rounding every number to 1e-6
    // (stable-digest.ts), as the CI run of 2026-12-04 showed a one-ulp difference on Linux x64; the drawing is unchanged.
    "run lost, known recoverer": "e4d80d0969abfa71",
    "run lost, no recoverer": "f6a89238984e6383",
    // Re-recorded 2026-12-07 by docs/DECISIONS.md, "R-C8 stalk fallback on miss" (Joseph, 2026-12-07; "Yes, re-record"): old value a74d9721ff03d46b. Its unrated WR1 and WR2 never lock on their shadows and take the fallback engagement after the read; drawn on the working tree.
    "sneak lost, known recoverer": "fedffba360ecc6f5",
    "scramble lost, no recoverer": "f19e82f54eb6825b",
    "pass lost, known recoverer": "d7d3d155afd20ce9",
    // Recaptured 2026-11-28 by Joseph's decision, for the NM3 anchor correction in timeline.ts offRing
    // (an anchor key stays exact). Old value 3dc9f689b7310ded. A frame diff of this drawing with and
    // without that one guard showed one change only: carrier O-TE1's key at his leave anchor (t 2914.0 ms)
    // was pushed 1.5 yd off it (x 19.17) and now sits on it (x 20.67, y 55); every other mark key, every
    // ball key, the whistle and the total are unchanged. The ball no longer leaves him 14 ms early.
    "pass lost, no recoverer": "42815c57399872a2",
    // Re-recorded 2026-12-07 by docs/DECISIONS.md, "R-C8 stalk fallback on miss" (Joseph, 2026-12-07; "Yes, re-record"): old value 8a0ddff8c3f478ed. Its unrated WR1 never locks on his shadow and takes the fallback engagement after the read; drawn on the working tree.
    "run fumble the offense keeps": "254ee5c7f2d5f008",
    "pass fumble the offense keeps": "c385ae466e799f69",
  };
  const butTackler = (tl: Timeline): string => digest({ ...tl, marks: tl.marks.filter((m) => m.playerId !== tl.tackler) });

  it("the same Timeline, key for key, as the build before LC5", () => {
    expect(Object.keys(BEFORE_LC5).sort()).toEqual(Object.keys(NO_SPOT).sort());
    // With no tackler named: the whole Timeline, as written.
    const plain = Object.entries(NO_SPOT).filter(([name]) => BEFORE_LC5_BUT_TACKLER[name] === undefined);
    expect(plain.length).toBeGreaterThan(5);
    expect(Object.fromEntries(plain.map(([name, ev]) => [name, digest(tlOf(ev))]))).toEqual(Object.fromEntries(plain.map(([name]) => [name, BEFORE_LC5[name]])));
  });

  it("with a tackler named: every mark but his and the ball key for key as before LC5, as drawn where the play does not end in a tackle and with the extension off where it does", () => {
    const named = Object.entries(NO_SPOT).filter(([name]) => BEFORE_LC5_BUT_TACKLER[name] !== undefined);
    expect(named.length).toBeGreaterThan(5);
    expect(named.some(([, ev]) => endsInTackle(tlOf(ev), ev)) && named.some(([, ev]) => !endsInTackle(tlOf(ev), ev))).toBe(true);
    const got = Object.fromEntries(named.map(([name, ev]) => { const tl = tlOf(ev); return [name, butTackler(endsInTackle(tl, ev) ? tlOf(ev, plannedCtx()) : tl)]; }));
    expect(got).toEqual(Object.fromEntries(named.map(([name]) => [name, BEFORE_LC5_BUT_TACKLER[name]])));
  });

  for (const [name, ev] of Object.entries(NO_SPOT)) {
    it(`${name}: the ball leaves the carrier at the dead spot 350 ms before the whistle of the same carry with no fumble, and with no known recoverer that is the whistle`, () => {
      expect(readDetail(ev.play).fumbleSpot).toBeUndefined();
      expect(lcC5d(ev)).toEqual([]);
      // Only the try pass, caught on the dead spot, is too short a carry for the timing to be read.
      expect(dTimed(ev)).toBe(name !== "try lost on a pass, no recoverer");
    });
  }

  it("a fumble spot on the dead spot's y is no longer the same Timeline as none (run, pass and kickoff return)", () => {
    const pairs: [string, PlayEvent, PlayEvent][] = [
      ["run", NO_SPOT["run lost, known recoverer"] as PlayEvent, mk({ kind: "run", call: "insideRun", carrier: "O-RB1", recoverer: "X-CB1", ...base, fumbleSpot: base.end })],
      ["pass", NO_SPOT["pass lost, known recoverer"] as PlayEvent, mk({ kind: "pass", call: "shortPass", carrier: "O-WR2", recoverer: "X-S1", ...base, end: 52, fumbleSpot: 52 })],
      ["kickoff return", kickFumble({ recoverer: "H-CB1" }), kickFumble({ recoverer: "H-CB1", fumbleSpot: 72 })],
    ];
    for (const [name, none, onY] of pairs) {
      const a = tlOf(none);
      const b = tlOf(onY);
      expect(digest(b), name).not.toBe(digest(a));
      // With the spot the carrier keeps the ball 350 ms longer: nothing is taken off his time.
      const ca = carryOf(a, none);
      const cb = carryOf(b, onY);
      expect(rawOf(b, cb.leaveAt as number) - rawOf(a, ca.leaveAt as number), name).toBeGreaterThan(C.afterLeaveMs - KEY - 1);
    }
  });

  it("LC5 on a kickoff return with a fumble spot (reached only from a built fixture): the returner loses the ball at the fumble spot and the kicking team's recoverer returns it", () => {
    const ev = kickFumble({ recoverer: "H-CB1", fumbleSpot: 72, end: 80 });
    const tl = tlOf(ev);
    const c = carryOf(tl, ev);
    expect(c.leaveSpot).not.toBeNull();
    expect(Math.abs((c.leaveSpot as Pt).y - 72)).toBeLessThanOrEqual(C.spotYards);
    expect(lcC5b(tl, ev, c)).toEqual([]);
  });

  it("the digest can fail: one key moved by a hundredth of a yard, or the whistle by a millisecond, changes it", () => {
    const tl = tlOf(NO_SPOT["run lost, known recoverer"] as PlayEvent);
    const moved: Timeline = { ...tl, ball: tl.ball.map((k, n) => (n === tl.ball.length - 1 ? { ...k, y: k.y + 0.01 } : k)) };
    expect(digest(moved)).not.toBe(digest(tl));
    expect(digest({ ...tl, liveEnd: tl.liveEnd + 1 })).not.toBe(digest(tl));
    const m0 = tl.marks[0] as Mark;
    expect(digest({ ...tl, marks: [{ ...m0, keys: m0.keys.map((k) => ({ ...k, t: k.t + 1 })) }, ...tl.marks.slice(1)] })).not.toBe(digest(tl));
  });
});

// ================================================================ the checks can fail

describe("LC-C5: the checks can fail", () => {
  const ev = mk({ kind: "run", formation: "shotgun", call: "insideRun", preset: "nickelCover3", los: 40, fumbleSpot: 47, end: 12, carrier: "O-RB1", forcer: "X-LB1", recoverer: "X-S1", tackler: "O-OL3" });
  const good = pairOf(ev);
  /** Every key after `t0` moved `by` ms earlier, on every mark and the ball: what follows `t0` starts sooner. */
  const earlier = (tl: Timeline, t0: number, by: number): Timeline => {
    const f = (keys: readonly Key[]): Key[] => keys.map((key) => (key.t <= t0 ? key : { ...key, t: Math.max(t0, key.t - by) }));
    return { ...tl, ball: f(tl.ball), marks: tl.marks.map((m) => ({ ...m, keys: f(m.keys) })), liveEnd: tl.liveEnd - by };
  };
  /** The keys between t0 and t1 squeezed into the first `share` of that time, and everything after moved up. */
  const squeeze = (tl: Timeline, t0: number, t1: number, share: number): Timeline => {
    const cut = (t1 - t0) * (1 - share);
    const f = (keys: readonly Key[]): Key[] => keys.map((key) => (key.t <= t0 ? key : key.t >= t1 ? { ...key, t: key.t - cut } : { ...key, t: t0 + (key.t - t0) * share }));
    return { ...tl, ball: f(tl.ball), marks: tl.marks.map((m) => ({ ...m, keys: f(m.keys) })), liveEnd: tl.liveEnd - cut };
  };

  it("the fixture passes (a), (a2) and (b) as drawn", () => {
    expect(good.compared).toBe(true);
    expect(lcC5a(ev, good)).toEqual([]);
    expect(lcC5a2(good)).toEqual([]);
    expect(lcC5b(good.tl, ev, good.c)).toEqual([]);
    expect(good.a2Compared).toBe(true);
  });

  it("(a) and (a2): a carry run 350 ms short (the first build of LC5) is caught on both", () => {
    const c = good.c;
    const span = (c.leaveAt as number) - c.startAt;
    const short = squeeze(good.tl, c.startAt, c.leaveAt as number, (span - 350 * c.k) / span);
    const p = pairOf(ev, ctx, short);
    expect(lcC5a(ev, p).join("; ")).toMatch(/the twin's whistle is at/);
    expect(lcC5a2(p).join("; ")).toMatch(/carrier peak/);
  });

  it("(a): a carrier timed from the path to the dead spot (before LC5), and a ball that leaves him somewhere else, are caught", () => {
    const c = good.c;
    const slow = squeeze(good.tl, c.startAt, c.leaveAt as number, 3);
    expect(lcC5a(ev, pairOf(ev, ctx, slow)).join("; ")).toMatch(/the twin's whistle is at/);
    const elsewhere: Timeline = { ...good.tl, ball: good.tl.ball.map((key) => ({ ...key, y: key.y + 2 })), marks: good.tl.marks.map((m) => ({ ...m, keys: m.keys.map((key) => ({ ...key, y: key.y + 2 })) })) };
    expect(lcC5a(ev, pairOf(ev, ctx, elsewhere)).join("; ")).toMatch(/the fumble spot is 47/);
  });

  it("(b): a ball that flies to the dead spot, a pick-up 200 ms after it came loose, a squeezed return and a dropped ball are caught", () => {
    const tl = good.tl;
    const c = good.c;
    const l = looseOf(tl, ev, c);
    const leave = c.leaveAt as number;
    const pick = l.pickUp as number;
    const dead = at(tl.ball, tl.liveEnd);
    const flown: Timeline = { ...tl, ball: [...tl.ball.filter((key) => key.t <= leave), { t: leave + 300, x: dead.x, y: dead.y }, { t: tl.liveEnd, x: dead.x, y: dead.y }] };
    expect(lcC5b(flown, ev).join("; ")).toMatch(/yd from where it came loose/);
    // The first build: the roll and the wait for the recoverer cut short, so he has it 200 ms after it came loose.
    const early = earlier(tl, leave + 200 * c.k, pick - leave - 200 * c.k);
    expect(lcC5b(early, ev).join("; ")).toMatch(/the pick-up is \d+ ms raw after the ball came loose/);
    const fast = squeeze(tl, pick, tl.liveEnd, 1 / 3);
    const fastBad = lcC5b(fast, ev).join("; ");
    expect(fastBad).toMatch(/return peak/);
    expect(fastBad).toMatch(/the formula gives/);
    // A return stretched by 350 ms (the first build on the dead spot's y) is off the formula too, on a
    // play whose return does not end in a tackle; one that ends in a tackle may be longer, never shorter.
    const span = tl.liveEnd - pick;
    expect(endsInTackle(tl, ev)).toBe(true);
    expect(lcC5b(squeeze(tl, pick, tl.liveEnd, (span + 350 * c.k) / span), ev, undefined, ctx, true).join("; ")).toMatch(/the formula gives/);
    const rec = l.recoverer as Mark;
    const want = (dist(at(tl.ball, pick), dead) / (rec.nat?.top ?? 1)) * 1000 + (rec.nat?.accelMs ?? 0) / 2 + motion.decelMs / 2;
    expect(lcC5b(squeeze(tl, pick, tl.liveEnd, ((want - 100) * c.k) / span), ev).join("; ")).toMatch(/the formula gives/);
    // A return stretched to the spot, then a hold, is still off the formula to the spot.
    expect(lcC5b(squeeze(tl, pick, tl.liveEnd, (span + 350 * c.k) / span), ev).join("; ")).toMatch(/the formula gives/);
    // And up to the tackler's run it is the play with the extension off: a pick-up 100 ms late is caught.
    const late = { ...tl, ball: tl.ball.map((key) => (key.t > leave ? { ...key, t: key.t + 100 * c.k } : key)), marks: tl.marks.map((m) => ({ ...m, keys: m.keys.map((key) => (key.t > leave ? { ...key, t: key.t + 100 * c.k } : key)) })), liveEnd: tl.liveEnd + 100 * c.k };
    expect(lcC5b(late, ev).join("; ")).toMatch(/the pick-up is at \d+ ms raw, \d+ with the extension off/);
    const dropped: Timeline = { ...tl, ball: [...tl.ball.filter((key) => key.t <= tl.liveEnd - 500), { t: tl.liveEnd - 400, x: dead.x + 4, y: dead.y + 4 }, { t: tl.liveEnd, x: dead.x + 4, y: dead.y + 4 }] };
    expect(lcC5b(dropped, ev).join("; ")).toMatch(/does not hold the ball at the whistle|dead spot/);
    expect(lcC5b({ ...tl, holder: null }, ev).join("; ")).toMatch(/holder null/);
  });

  it("(c): a whistle 300 ms or 700 ms after the ball leaves the carrier, and a holder, are caught", () => {
    const none = mk({ kind: "run", formation: "shotgun", call: "insideRun", preset: "nickelCover3", los: 40, fumbleSpot: 47, end: 12, carrier: "O-RB1", forcer: "X-LB1", tackler: "O-OL3" });
    const tl = tlOf(none);
    expect(lcC5c(tl, none)).toEqual([]);
    const c = carryOf(tl, none);
    const leave = c.leaveAt as number;
    expect(lcC5c(earlier(tl, leave + 100 * c.k, 50 * c.k), none).join("; ")).toMatch(/the whistle is 300 ms raw after/);
    const dead = at(tl.ball, tl.liveEnd);
    const late: Timeline = { ...tl, ball: [...tl.ball, { t: tl.liveEnd + 350 * c.k, x: dead.x, y: dead.y }], liveEnd: tl.liveEnd + 350 * c.k };
    expect(lcC5c(late, none, ctx, true).join("; ")).toMatch(/the whistle is 700 ms raw after/);
    // Nobody holds the ball here, so it is read exactly whatever the tackler (no return ends in a tackle).
    expect(endsInTackle(tl, none)).toBe(false);
    expect(lcC5c({ ...tl, holder: "X-S1" }, none).join("; ")).toMatch(/holder X-S1/);
  });

  it("(d): with no fumble spot, a ball that leaves the carrier at the whistle of the carry with no fumble (nothing taken off) is caught", () => {
    const none = mk({ kind: "run", formation: "shotgun", call: "insideRun", preset: "nickelCover3", los: 40, end: 47, carrier: "O-RB1", forcer: "X-LB1", tackler: "O-OL3" });
    expect(lcC5d(none)).toEqual([]);
    // The same play given a fumble spot is LC5's timing, which is not the old one.
    const spot = mk({ kind: "run", formation: "shotgun", call: "insideRun", preset: "nickelCover3", los: 40, fumbleSpot: 47, end: 47, carrier: "O-RB1", forcer: "X-LB1", tackler: "O-OL3" });
    const tl = tlOf(spot, plannedCtx());
    const twin = tlOf(twinAtDeadSpot(spot), plannedCtx());
    expect(Math.abs(rawOf(tl, carryOf(tl, spot).leaveAt as number) - rawOf(twin, twin.liveEnd))).toBeLessThanOrEqual(KEY);
  });
});

// ================================================================ the app's games

interface Found {
  readonly seed: number;
  readonly play: number;
  readonly where: string;
  readonly ev: PlayEvent;
  readonly ctx: TimelineCtx;
}

describe("LC-C5 on the fumbled carries of simulated games (the app's games)", () => {
  const GAMES = Number(process.env["FUMBLE_CARRY_GAMES"] ?? 150);
  const FULL = GAMES >= 150;
  /** Lost fumbles on a carry, with a fumble spot. */
  const found: Found[] = [];
  /** Fumbles the offense keeps: no turnover, no fumble spot. */
  const kept: Found[] = [];
  /** Lost fumbles on a carry with no fumble spot (the engine should write none). */
  const noSpot: Found[] = [];
  let plays = 0;

  beforeAll(() => {
    for (let seed = 1; seed <= GAMES; seed++) {
      const g = playGame(seed, seed % 2 === 0 ? "home" : "away", seed);
      const first = g.sent.find((m) => m.t === "step");
      if (first === undefined || first.t !== "step") throw new Error("no step");
      // What the app passes to timeline() (app.ts numbers() and motionRatings()).
      const players = [...first.matchup.home.pool.players, ...first.matchup.away.pool.players];
      const gameCtx: TimelineCtx = {
        ...ctx,
        numbers: Object.fromEntries(players.map((p) => [p.id, p.number])),
        ratings: Object.fromEntries(players.map((p) => [p.id, { speed: p.ratings.speed, agility: p.ratings.agility, awareness: p.ratings.awareness }])),
      };
      let n = 0;
      for (const ev of g.events) {
        if (ev.t !== "play") continue;
        n++;
        plays++;
        const d = readDetail(ev.play);
        const f: Found = { seed, play: n, where: `seed ${seed} play ${n} (${ev.play.kind} ${ev.offense.formation ?? ""} ${ev.offense.twoPointPlay ?? ev.offense.call} vs ${ev.defense ?? ""})`, ev, ctx: gameCtx };
        if (lostCarry(ev)) (d.fumbleSpot === undefined ? noSpot : found).push(f);
        else if ((ev.play.kind === "run" || ev.play.kind === "pass") && (d.class === "fumble" || d.class === "fumbleCatch") && !("turnover" in ev.play && ev.play.turnover !== undefined)) kept.push(f);
      }
    }
  }, 600_000);

  const VIEWS = [["with the app's ratings", (f: Found): TimelineCtx => f.ctx], ["with no ratings (position speeds)", (): TimelineCtx => ctx]] as const;
  const pairs = new Map<string, Pair>();
  const pairFor = (f: Found, label: string, c: TimelineCtx): Pair => {
    const key = `${label}|${f.seed}|${f.play}`;
    let p = pairs.get(key);
    if (p === undefined) pairs.set(key, (p = pairOf(f.ev, c)));
    return p;
  };
  const at1 = (seed: number, play: number): Found => {
    const f = found.find((x) => x.seed === seed && x.play === play);
    if (f === undefined) throw new Error(`seed ${seed} play ${play} is not a lost fumble on a carry with a fumble spot`);
    return f;
  };

  it("the games hold lost fumbles on runs, a scramble and passes, on the dead spot's y and off it, every one with a fumble spot and a recoverer on the field", () => {
    expect(plays).toBeGreaterThan(150 * GAMES);
    expect(found.length).toBeGreaterThanOrEqual(FULL ? 45 : Math.floor(GAMES / 5));
    // The engine sets a fumble spot on every lost fumble on a scrimmage play (docs/specs/m2-strip-sack-yards.md, A3).
    expect(noSpot.map((f) => f.where)).toEqual([]);
    if (FULL) {
      expect(found.filter((f) => f.ev.play.kind === "run").length).toBeGreaterThanOrEqual(20);
      expect(found.filter((f) => f.ev.play.kind === "pass").length).toBeGreaterThanOrEqual(20);
      expect(found.filter((f) => f.ev.play.kind === "scramble").length).toBeGreaterThanOrEqual(1);
      expect(found.filter((f) => readDetail(f.ev.play).fumbleSpot === endOf(f.ev).spot).length).toBeGreaterThanOrEqual(20);
      expect(found.filter((f) => readDetail(f.ev.play).fumbleSpot !== endOf(f.ev).spot).length).toBeGreaterThanOrEqual(10);
    }
  });

  for (const [label, pick] of VIEWS) {
    it(`${label}: (a) the ball leaves the carrier at the fumble spot, and on every compared carry at the twin's whistle within one key`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      let compared = 0;
      for (const f of found) {
        const p = pairFor(f, label, pick(f));
        if (p.compared) compared++;
        for (const b of lcC5a(f.ev, p)) bad.push(`${f.where}: ${b}`);
      }
      expect(bad).toEqual([]);
      // "LC5 as built": 42 of the 52 in seeds 1 to 150 are compared.
      expect(compared).toBeGreaterThanOrEqual(Math.floor(0.7 * found.length));
    });

    it(`${label}: (a) every run, sneak and scramble starts where its twin's does and is compared when it is 1 yd or longer`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      for (const f of found) {
        if (f.ev.play.kind === "pass") continue;
        const p = pairFor(f, label, pick(f));
        if (!p.sameStart) bad.push(`${f.where}: the carries start ${ms(p.startMs)} ms and ${p.startYards.toFixed(2)} yd apart`);
      }
      expect(bad).toEqual([]);
    });

    it(`${label}: (a2) the fumble adds no speed: on every pair with the same window on the same clock, the carrier's peak before the ball comes loose is at most his twin's plus 0.01 x his own top`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      let compared = 0;
      for (const f of found) {
        const p = pairFor(f, label, pick(f));
        if (p.a2Compared) compared++;
        for (const b of lcC5a2(p)) bad.push(`${f.where}: ${b}`);
      }
      expect(bad).toEqual([]);
      // Seeds 1 to 150 with no ratings: 37 of 52 (4 passes caught somewhere else than the twin's, 11 runs whose twin is under the 1.8 s floor).
      expect(compared).toBeGreaterThanOrEqual(Math.floor(0.6 * found.length));
    });

    it(`${label}: (b) on every one with a known recoverer the ball stays within 3 yd of where it came loose until he picks it up 400 ms or more later, he holds it to the whistle at the engine's dead spot, and his return is at his own speed for the formula's time`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      let known = 0;
      for (const f of found) {
        const p = pairFor(f, label, pick(f));
        if (!p.tl.marks.some((m) => m.playerId === partsOf(f.ev).fumbleRecoverer)) continue;
        known++;
        for (const b of lcC5b(p.tl, f.ev, p.c, pick(f))) bad.push(`${f.where}: ${b}`);
      }
      expect(known).toBeGreaterThanOrEqual(FULL ? 45 : Math.floor(GAMES / 5));
      expect(bad).toEqual([]);
    });

    // A guard: in seeds 1 to 150 every lost fumble names a recoverer on the field, so this checks nothing
    // there. The built fixtures above are what cover (c).
    it(`${label}: (c) every one with no known recoverer ends 350 ms after the ball leaves the carrier, on the dead spot, with nobody holding it`, { timeout: 300_000 }, () => {
      const bad: string[] = [];
      for (const f of found) {
        const p = pairFor(f, label, pick(f));
        if (p.tl.marks.some((m) => m.playerId === partsOf(f.ev).fumbleRecoverer)) continue;
        for (const b of lcC5c(p.tl, f.ev, pick(f))) bad.push(`${f.where}: ${b}`);
      }
      expect(bad).toEqual([]);
    });

    it(`${label}: (d) every fumble the offense keeps (no turnover, no fumble spot) leaves the carrier at the dead spot 350 ms before the whistle of the same carry with no fumble`, { timeout: 300_000 }, () => {
      expect(kept.length).toBeGreaterThanOrEqual(FULL ? 40 : Math.floor(GAMES / 5));
      const bad: string[] = [];
      let timed = 0;
      for (const f of kept) {
        expect(readDetail(f.ev.play).fumbleSpot, f.where).toBeUndefined();
        if (dTimed(f.ev, pick(f))) timed++;
        for (const b of lcC5d(f.ev, pick(f))) bad.push(`${f.where}: ${b}`);
      }
      expect(bad).toEqual([]);
      expect(timed).toBeGreaterThanOrEqual(Math.floor(0.5 * kept.length));
    });
  }

  it.runIf(FULL)("seed 68 play 89, a sneak from the 52 stripped at the 47 and returned for a touchdown: the QB reaches the fumble spot when his twin does, and the rest is the return", () => {
    const f = at1(68, 89);
    expect(f.ev.offense.call).toBe("qbSneak");
    expect(f.ev.before.spot).toBe(52);
    expect(readDetail(f.ev.play).fumbleSpot).toBe(47);
    expect(endOf(f.ev)).toEqual({ spot: -1, possession: "defense" });
    for (const [label, pick] of VIEWS) {
      const p = pairFor(f, label, pick(f));
      expect(p.compared, label).toBe(true);
      expect(lcC5a(f.ev, p), label).toEqual([]);
      expect(lcC5b(p.tl, f.ev, p.c, pick(f)), label).toEqual([]);
      const leave = rawOf(p.tl, p.c.leaveAt as number);
      // Before LC5 the QB took 5.7 s over these yards and the raw whistle was 16,982 ms.
      expect(leave, label).toBeLessThan(2500);
      const l = looseOf(p.tl, f.ev, p.c);
      // The 48 yd to the goal line are the recoverer's.
      expect(Math.abs(at(p.tl.ball, l.pickUp as number).y - at(p.tl.ball, p.tl.liveEnd).y), label).toBeGreaterThan(40);
    }
  });

  // Re-saved once, Joseph 2026-11-30 ("Yes, re-save once"; DECISIONS.md, Plausible tackler): the plays
  // were seed 78 play 6, seed 103 play 168 and seed 62 play 4; on timeline.ts 71cb1ca94f94 the first two no
  // longer peak over 1.15 x top. A scan of every lost fumble with a fumble spot (no ratings, a2 compared)
  // found exactly these three over it, in the carry and the twin alike.
  it.runIf(FULL)("the carries that peak over 1.15 x their top do so in the twin too: the fumble adds nothing (seed 40 play 112, seed 62 play 4, seed 136 play 108)", () => {
    for (const [seed, play] of [[40, 112], [62, 4], [136, 108]] as const) {
      const f = at1(seed, play);
      const p = pairFor(f, VIEWS[1][0], ctx);
      expect(p.a2Compared, f.where).toBe(true);
      expect(lcC5a2(p), f.where).toEqual([]);
      // These are the plays an absolute 1.15 x bound trips on. That bound is N1's, not LC-C5's.
      expect(p.c.peak, f.where).toBeGreaterThan(C.topRatio * p.c.top);
      expect(p.twin.peak, f.where).toBeGreaterThan(C.topRatio * p.c.top);
    }
  });
});
