// Live deep pass prototype viewer (dev only): turns the pass record into the keys the existing field
// code draws, and the camera and the ball's height the page adds. It reads the record only: no Rng, no
// outcome logic, and only types from the sim.

import type { LivePassRecord, PassEvent, PassEventType } from "../../sim/src/live/pass/types";
import { cameraAt } from "../src/ui/layout";
import type { Key, TLLabel, TLMark, Timeline } from "../src/ui/timeline";
import { at } from "../src/ui/timeline";
import { keyTimes, LIVE_VIEW } from "./live-adapter";

const MID_X = 53.3 / 2;

/** The field's word for each event, and the group it is placed with (live-labels.ts). None: not drawn. */
const WORDS: Readonly<Partial<Record<PassEventType, readonly [word: string, group: string]>>> = {
  sack: ["Sack", "tackle"],
  tackle: ["Tackle", "tackle"],
  touchdown: ["Touchdown", "touchdown"],
  safety: ["Safety", "safety"],
  outOfBounds: ["Out of bounds", "outOfBounds"],
  fumble: ["Fumble", "fumble"],
  tickCap: ["Whistle", "tickCap"],
  returnEnd: ["Down", "tackle"],
  interception: ["Intercepted", "bigHit"],
  breakup: ["Broken up", "tackle"],
  drop: ["Dropped", "tackle"],
  missed: ["Incomplete", "tackle"],
  throwaway: ["Thrown away", "handoff"],
  catch: ["Catch", "handoff"],
  pressure: ["Pressure", "missedTackle"],
  shook: ["Open", "cut"],
  blockBeaten: ["Beat his block", "blockBeaten"],
  missedTackle: ["Missed tackle", "missedTackle"],
  brokenTackle: ["Broken tackle", "brokenTackle"],
  bigHit: ["Big hit", "bigHit"],
};
/** Events whose word goes at the other player, not at the ball or the carrier. */
const AT_OTHER: ReadonlySet<PassEventType> = new Set(["pressure", "blockBeaten", "missedTackle", "brokenTackle", "bigHit"]);

/** The field's timeline plus the ball's height in yards, and whether someone holds it, by tick. */
export interface PassTimeline extends Timeline {
  /** When a thrown ball was caught, tipped or fell past catch height; null without a throw. */
  readonly landAt: number | null;
  readonly height: readonly { readonly t: number; readonly z: number; readonly held: boolean }[];
}

export function passTimeline(rec: LivePassRecord): PassTimeline {
  const los = 100 - rec.yardLine100;
  const snapAt = LIVE_VIEW.setMs;
  const last = rec.ticks.length - 1;
  const liveEnd = snapAt + last * rec.tickMs;
  const times = keyTimes(snapAt, liveEnd, LIVE_VIEW.keyMs);
  const tickAt = (tick: number): number => snapAt + tick * rec.tickMs;
  const sample = (t: number, get: (tick: number) => readonly [number, number]): Key => {
    const u = (t - snapAt) / rec.tickMs;
    const a = Math.min(last, Math.floor(u));
    const b = Math.min(last, a + 1);
    const [ax, ay] = get(a);
    const [bx, by] = get(b);
    return { t, x: MID_X + ax + (bx - ax) * (u - a), y: los + ay + (by - ay) * (u - a) };
  };
  const events = rec.ticks.flatMap((t) => t.events);
  const thrown = events.find((e) => e.type === "throw" || e.type === "throwaway");
  const release = thrown === undefined ? null : tickAt(thrown.tick);
  const holder = rec.ticks[last]?.ball.carrierId ?? null;
  const ender = [...events].reverse().find((e) => e.type === "tackle" || e.type === "sack" || e.type === "returnEnd");
  const downed = ender !== undefined && holder !== null && ender.other !== null && !events.some((e) => e.type === "touchdown" || e.type === "outOfBounds");
  const involved = [...new Set(events.filter((e) => e.type !== "shook" && e.type !== "blockBeaten").flatMap((e) => (e.other === null ? [e.carrier] : [e.carrier, e.other])))];
  const spot = (tick: number, i: number): readonly [number, number] => [rec.ticks[tick]?.positions[2 * i] as number, rec.ticks[tick]?.positions[2 * i + 1] as number];
  const ballAt = (k: number): readonly [number, number] => [rec.ticks[k]?.ball.x as number, rec.ticks[k]?.ball.y as number];
  const marks: TLMark[] = rec.players.map((p, i) => ({
    slot: p.slot,
    side: p.side,
    position: p.position,
    playerId: p.id,
    keys: times.map((t) => sample(t, (k) => spot(k, i))),
    // The figures' poses read these: the passer drops and throws, a tackler faces his man.
    roles: p.position === "QB" ? ["passer"] : downed && ender?.other === p.id ? ["tackler"] : [],
    fact: involved.includes(p.id),
    // Only the routes: 22 trails hide the ball.
    pathEnd: p.side === "O" && p.position !== "OL" && p.position !== "QB" ? (release ?? liveEnd) : snapAt,
    pathStyle: p.side === "O" && p.position !== "OL" && p.position !== "QB" ? "arrow" : "none",
    huddle: false,
  }));
  const wordAt = (e: PassEvent): readonly [number, number] => {
    const id = AT_OTHER.has(e.type) ? e.other : e.type === "shook" ? e.carrier : null;
    const i = id === null ? -1 : rec.players.findIndex((p) => p.id === id);
    return i < 0 ? ballAt(e.tick) : spot(e.tick, i);
  };
  // Only the receiver he throws to is called open: the rest is noise on the field.
  const target = thrown?.other ?? null;
  const labels: TLLabel[] = events.flatMap((e) => {
    const word = WORDS[e.type];
    if (word === undefined || (e.type === "shook" && e.carrier !== target)) return [];
    if (e.type === "tackle" && events.some((o) => o.type === "fumble" && o.tick === e.tick)) return [];
    const [x, y] = wordAt(e);
    return [{ text: word[0], at: { x: MID_X + x, y: los + y }, t: tickAt(e.tick), source: `live.${word[1]}` }];
  });
  // Who holds the ball when, for the figure's pose and the ball on his chest.
  const held: { player: string; from: number; to: number }[] = [];
  rec.ticks.forEach((t, k) => {
    const id = t.ball.carrierId;
    if (id === null) return;
    const h = held[held.length - 1];
    if (h !== undefined && h.player === id && h.to === tickAt(k - 1)) h.to = tickAt(k);
    else held.push({ player: id, from: tickAt(k), to: tickAt(k) });
  });
  const land = thrown === undefined ? undefined : rec.ticks.findIndex((t, k) => k > thrown.tick && t.ball.state !== "air");
  const end = land === undefined || land < 0 ? null : ballAt(land);
  if (release !== null && held[0] !== undefined) held[0].to = release;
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
    holdMs: LIVE_VIEW.holdMs,
    total: liveEnd + LIVE_VIEW.holdMs,
    marks,
    ball: times.map((t) => sample(t, ballAt)),
    // The page draws the ball itself off the ground (drawAirBall), so the field's is hidden then.
    ballScale: rec.ticks.map((t, k) => ({ t: tickAt(k), s: t.ball.carrierId === null ? 0 : 1 })),
    paths: [],
    labels,
    flags: [],
    holder,
    tackler: downed ? (ender?.other ?? null) : null,
    involved,
    rings: holder === null ? [] : [holder],
    snapWindowEnd: release ?? liveEnd,
    read: release ?? liveEnd,
    preview: null,
    held,
    ...(thrown === undefined || release === null || end === null ? {} : { throw: { player: thrown.carrier, t: release, to: { x: MID_X + end[0], y: los + end[1] } } }),
    ...(downed && holder !== null ? { down: { player: holder, t: liveEnd, head: 1 as const } } : {}),
    landAt: land === undefined || land < 0 ? null : tickAt(land),
    height: rec.ticks.map((t, k) => ({ t: tickAt(k), z: t.ball.z, held: t.ball.carrierId !== null })),
  };
}

/** The ball's height (yards) at t, or null while someone holds it (the field draws it then). */
export function airHeight(tl: PassTimeline, t: number): number | null {
  const h = tl.height;
  if (h.length === 0) return null;
  const step = h.length < 2 ? 1 : (h[1] as (typeof h)[number]).t - (h[0] as (typeof h)[number]).t;
  const u = Math.max(0, Math.min(h.length - 1, (t - tl.snapAt) / step));
  const a = h[Math.floor(u)] as (typeof h)[number];
  const b = h[Math.min(h.length - 1, Math.floor(u) + 1)] as (typeof h)[number];
  if (a.held) return null;
  return a.z + (b.z - a.z) * (u - Math.floor(u));
}

/** The line of scrimmage sits this far down the view, so the drop shows below it and the routes above. */
const LOS_FROM_TOP = 0.76;
/** While the ball is up the camera makes for where it comes down, this many yards from the top, and keeps the ball this many from the bottom. */
const LANDING_ROOM = 13;
const BALL_ROOM = 7;
/** Once it is down the ball stays this many yards from either edge. */
const EDGE_YARDS = 13;
/** The camera closes this share of its gap every 25 ms, so it starts and stops softly. */
const EASE_SHARE = 0.07;

/**
 * The camera at t (the field y at the top edge): still until the throw, then with the ball.
 * A function of t alone, so scrubbing to a moment shows what playing to it showed.
 */
export function passCamera(tl: PassTimeline, t: number, visibleYards: number): number {
  let cam = cameraAt(tl.los, visibleYards, LOS_FROM_TOP);
  const from = tl.throw?.t;
  if (from === undefined || tl.throw === undefined) return cam;
  const down = tl.landAt ?? from;
  const land = tl.throw.to.y + LANDING_ROOM;
  for (let s = from; s <= t; s += LIVE_VIEW.keyMs) {
    const y = at(tl.ball, Math.min(s, tl.liveEnd)).y;
    const low = y - EDGE_YARDS + visibleYards;
    const want = s < down ? Math.min(Math.max(cam, land), y - BALL_ROOM + visibleYards) : Math.max(y + EDGE_YARDS, Math.min(low, cam));
    cam += (want - cam) * EASE_SHARE;
  }
  return cam;
}
