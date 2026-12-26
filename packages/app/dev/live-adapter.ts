// Live play spike viewer (dev only, docs/specs/spike-live-play-sim.md, Display): turns the live
// sim's record into the dense keys the existing field code draws (a Timeline), interpolating the
// 50 ms ticks linearly to 25 ms keys and moving the line-of-scrimmage frame to the app's (x from
// the offense's left sideline, y from the offense's goal line). It reads the record only and
// decides nothing: no Rng, no outcome logic, and only types from the sim.

import type { LiveEventType, LiveRecord } from "../../sim/src/live/types";
import type { Key, TLLabel, TLMark, Timeline } from "../src/ui/timeline";

/** Display timing, ms (dev only): the key step, the still set before the snap, the hold after the whistle. */
export const LIVE_VIEW = { keyMs: 25, setMs: 600, holdMs: 1200 } as const;

/** Mid-field x in the app's frame (FIELD_WIDTH / 2, packages/app/src/ui/motion.ts). */
const MID_X = 53.3 / 2;

/** The scrub bar's and the field's word for each event (display only). */
export const EVENT_WORDS: Readonly<Record<LiveEventType, string>> = {
  handoff: "Handoff",
  holeOpened: "Hole",
  blockBeaten: "Shed",
  cut: "Cut",
  bounce: "Bounce",
  missedTackle: "Missed tackle",
  brokenTackle: "Broken tackle",
  stuffed: "Stuffed",
  bigHit: "Big hit",
  fumble: "Fumble",
  tackle: "Tackle",
  touchdown: "Touchdown",
  safety: "Safety",
  outOfBounds: "Out of bounds",
  tickCap: "Whistle",
};

/** The events that end a play. */
const ENDINGS: ReadonlySet<LiveEventType> = new Set(["tackle", "touchdown", "safety", "outOfBounds", "fumble", "tickCap"]);

/** The events a defender did (their `other`): the word goes at him. Every other word goes at the ball. */
const BY_DEFENDER: ReadonlySet<LiveEventType> = new Set(["blockBeaten", "missedTackle", "brokenTackle", "bigHit"]);

/** Every key time from the snap to the whistle: each keyMs, and the whistle itself. */
export function keyTimes(snapAt: number, liveEnd: number, keyMs: number): number[] {
  const out: number[] = [];
  for (let t = snapAt; t < liveEnd; t += keyMs) out.push(t);
  out.push(liveEnd);
  return out;
}

export function recordToTimeline(rec: LiveRecord, view: typeof LIVE_VIEW = LIVE_VIEW): Timeline {
  const los = 100 - rec.yardLine100;
  const snapAt = view.setMs;
  const last = rec.ticks.length - 1;
  const liveEnd = snapAt + last * rec.tickMs;
  const times = keyTimes(snapAt, liveEnd, view.keyMs);
  /** Linear between the two ticks around t, in the app's frame. */
  const sample = (t: number, get: (tick: number) => readonly [number, number]): Key => {
    const u = (t - snapAt) / rec.tickMs;
    const a = Math.min(last, Math.floor(u));
    const b = Math.min(last, a + 1);
    const f = u - a;
    const [ax, ay] = get(a);
    const [bx, by] = get(b);
    return { t, x: MID_X + ax + (bx - ax) * f, y: los + ay + (by - ay) * f };
  };
  const tickAt = (tick: number): number => snapAt + tick * rec.tickMs;
  const events = rec.ticks.flatMap((t) => t.events);
  const handoff = events.find((e) => e.type === "handoff");
  const read = handoff === undefined ? snapAt : tickAt(handoff.tick);
  const tackle = events.find((e) => e.type === "tackle");
  const holder = rec.ticks[last]?.ball.carrierId ?? null;
  const involved = [...new Set(events.flatMap((e) => (e.other === null ? [e.carrier] : [e.carrier, e.other])))];
  const marks: TLMark[] = rec.players.map((p, i) => ({
    slot: p.slot,
    side: p.side,
    position: p.position,
    playerId: p.id,
    keys: times.map((t) => sample(t, (k) => [rec.ticks[k]?.positions[2 * i] as number, rec.ticks[k]?.positions[2 * i + 1] as number])),
    roles: [],
    fact: involved.includes(p.id),
    pathEnd: involved.includes(p.id) ? liveEnd : read,
    pathStyle: p.side === "O" ? "arrow" : "none",
    huddle: false,
  }));
  const ballAt = (k: number): readonly [number, number] => [rec.ticks[k]?.ball.x as number, rec.ticks[k]?.ball.y as number];
  // On a tick with the play's ending and another event (a shed on the tackle's tick), the ending
  // comes first, so the scrub bar names the ending there (it keeps the first label at a time).
  const ending = (e: (typeof events)[number]): number => (ENDINGS.has(e.type) ? 0 : 1);
  const labels: TLLabel[] = [...events].sort((a, b) => a.tick - b.tick || ending(a) - ending(b)).map((e) => {
    const who = BY_DEFENDER.has(e.type) ? rec.players.findIndex((p) => p.id === e.other) : -1;
    const spots = rec.ticks[e.tick]?.positions;
    const [x, y] = who < 0 ? ballAt(e.tick) : [spots?.[2 * who] as number, spots?.[2 * who + 1] as number];
    return { text: EVENT_WORDS[e.type], at: { x: MID_X + x, y: los + y }, t: tickAt(e.tick), source: `live.${e.type}` };
  });
  return {
    los,
    firstDown: rec.distance > 0 && los + rec.distance < 100 ? los + rec.distance : null,
    lineUpMs: 0,
    runoffMs: 0,
    runoff: null,
    setAt: 0,
    snapAt,
    liveEnd,
    settleMs: 0,
    holdMs: view.holdMs,
    total: liveEnd + view.holdMs,
    marks,
    ball: times.map((t) => sample(t, ballAt)),
    ballScale: [{ t: 0, s: 1 }],
    paths: [],
    labels,
    flags: [],
    holder,
    tackler: tackle?.other ?? null,
    involved,
    rings: holder === null ? [] : [holder],
    snapWindowEnd: read,
    read,
    preview: null,
  };
}
