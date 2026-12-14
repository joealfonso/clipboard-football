// Spec tests for docs/specs/m2-play-calling-and-motion.md, "Amendment 2026-12-07 to R-C8: a stalker
// who misses falls back to the rated engagement" (RC8-1 to RC8-10 and its edge cases), written by
// test-writer from the spec. Headless, on the Timeline from timeline() at 1x.
//
// Readings of the spec, where it needed one:
// - "Unrated" is a build with no ratings, so every mark has the neutral values.
// - "Missed" is not read from the drawing (after the fallback the stalker closes to contact like a
//   locked one, so the keys can't tell). The plays below are named because the pre-fix build (HEAD of
//   timeline.ts before the amendment) left their stalker outside the lock gate all play. Each is
//   guarded by a precondition read from the keys: he is outside the gate at the read.
// - RC8-2, RC8-3 and RC8-5 say "exactly as before", which only the pre-fix build can tell. The
//   DIGESTS below were taken from that build: sha1 of every key (t, x, y rounded to 1e-6) of the
//   named marks. They pin "unchanged" and are not a statement that the old drawing was right. If a
//   later, unrelated change moves any of those marks they must be re-taken, with the reason logged.
// - The fallback "is the rated engagement at the neutral lag": a rated stalker at the rating where
//   the stalk lag band is 0, with every other band zeroed (abMotionFor), draws the same path as the
//   unrated stalker who missed, on plays where the read does not bind.
// - The read floor never binds in the shipped data (met + 40 lands 199 ms or more after the read). To
//   force it, WIDE_MET raises the top of the stalk lag band in a copy of the motion data: the rated
//   engagement then has met the man at the start of his tail, well before the read, so a build that
//   engaged at met + 40 would move him before the read. The copy is test-only; no data file changes.

import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import type { Motion } from "../src/ui/templates";
import { at, type Key, type Timeline, type TLMark } from "../src/ui/timeline";
import { abMotionFor, build, dist, KEY, markOf, mk, motion, n1, nearestDb, ring, specRead, tableRatings, topOf, type Built } from "./player-reactions.checks";

/** The pre-fix build's digests: HEAD's timeline.ts, run with RC8_GEN=1, which prints them instead of comparing (header). */
const PRE_FIX: Record<string, string> = {
  // Re-taken 2026-12-12 on the merge into the motion playtest fixes (docs/DECISIONS.md, "Three last rulings", ruling 9,
  // and "Merged into m2/playable (2026-12-12)"): the locked, rated, sack and far entries moved with F1 to F6 alone. Taken with
  // RC8_GEN=1 on the merged timeline.ts with the R-C8 fallback line switched off (the pre-fix build); the merged build gives the
  // same 9 digests, and the other 11 entries are unchanged. Old values: locked 3bffab4e13, 561e4459e0, 9c1b8d42bf; rated
  // c3b775f2a7, 054c37caa4, e1f033c019; sack 6544f2b3f1, e6d5b9ce71; far 750ede499d.
  "pre underCenter outsideRun right +4": "d04ffc62d9",
  "pre underCenter outsideRun no location +4": "d04ffc62d9",
  "pre underCenter insideRun no location +15": "2f35dc8719",
  "pre shotgun qbSneak no location +4": "ba5a782f0e",
  "pre underCenter qbSneak no location +4": "7dfe8f9691",
  "floor pre underCenter complete -1": "7845fd054b",
  "floor whole underCenter complete -1": "95afe33528",
  "floor pre pistol complete -1": "19fd7e9a0b",
  "floor whole pistol complete -1": "6f426c842d",
  "floor pre underCenter interception 0": "b78c66031a",
  "floor whole underCenter interception 0": "1c3dfc8f55",
  "locked shotgun insideRun left +4": "b6d591ca6f",
  "locked shotgun outsideRun left +4": "d14da1fdcc",
  "locked underCenter insideRun left +4": "59201a6fa9",
  "rated underCenter outsideRun right +4": "07dd743fc5",
  "rated underCenter outsideRun no location +4": "13babea7f0",
  "rated underCenter insideRun no location +15": "ee042e35e3",
  "sack shotgun": "6594962bb9",
  "sack underCenter": "c0b974d243",
  "far shotgun screen": "6b9cdb6830",
};
const GEN = process.env["RC8_GEN"] === "1";
const digest = (keys: readonly Key[], upTo = Infinity): string => createHash("sha1").update(JSON.stringify(keys.filter((k) => k.t <= upTo).map((k) => [k.t, k.x, k.y].map((v) => Math.round(v * 1e6) / 1e6)))).digest("hex").slice(0, 10);
const digestAll = (tl: Timeline, upTo = Infinity): string => createHash("sha1").update(tl.marks.map((m) => `${m.playerId}:${digest(m.keys, upTo)}`).join("|")).digest("hex").slice(0, 10);
const found: Record<string, string> = {};
/** Compares to the pre-fix digest, or in generate mode (RC8_GEN=1) records it. */
function pinned(name: string, got: string, want: string | undefined): void {
  if (GEN) found[name] = got;
  else expect(got, `${name}: pre-fix digest ${want}`).toBe(want);
}
afterEach(() => {
  if (GEN && Object.keys(found).length > 0) console.log("RC8_DIGESTS " + JSON.stringify(found));
});

const CLEAR = motion.ratings.scrimmage.stalk.clearYards;
const CONTACT = motion.stalk.contactYards;
const LAG = motion.stalk.lagMs;

interface Run {
  readonly f: string;
  readonly leaf: "insideRun" | "outsideRun" | "qbSneak";
  readonly loc?: "left" | "right";
  readonly gain: number;
}
const runEv = (r: Run, preset = "nickelCover3"): PlayEvent =>
  mk({ formation: r.f, call: r.leaf, preset, result: "run", gain: r.gain, parts: { ballCarrier: r.leaf === "qbSneak" || r.f === "empty" ? "O-QB1" : "O-RB1", tackler: "X-LB1" }, ...(r.loc === undefined ? {} : { runLocation: r.loc }) });
const screenEv = (f: string, result: "complete" | "incomplete" | "interception" | "sack", gain: number, preset = "nickelCover3"): PlayEvent =>
  mk({ formation: f, call: "screenPass", preset, result, gain, parts: result === "sack" ? { sacker: "X-DL1" } : { passer: "O-QB1", target: "O-RB1" } });

/** The gate he must get inside to lock: contact + his man's own top x the neutral lag. */
const gateOf = (D: TLMark): number => CONTACT + (topOf(D) * LAG) / 1000;
const gapAt = (tl: Timeline, W: TLMark, D: TLMark, t: number): number => dist(at(W.keys, t), at(D.keys, t));
const minGap = (tl: Timeline, W: TLMark, D: TLMark, t0 = tl.snapAt): number => {
  let m = Infinity;
  for (let t = t0; t <= tl.liveEnd; t += KEY) m = Math.min(m, gapAt(tl, W, D, t));
  return m;
};

// ---------------------------------------------------------------- the plays

/** Unrated WR1 on CB1, underCenter, nickelCover3: the two plays the spec names, and one more that missed. */
const NAMED: readonly Run[] = [
  { f: "underCenter", leaf: "outsideRun", loc: "right", gain: 4 },
  { f: "underCenter", leaf: "outsideRun", gain: 4 },
  { f: "underCenter", leaf: "insideRun", gain: 15 },
];
/** Short plays (1.8 s live floor) where the stalker also missed. */
const SHORT: readonly (Run & { readonly slot: string })[] = [
  { f: "shotgun", leaf: "qbSneak", gain: 4, slot: "WR1" },
  { f: "underCenter", leaf: "qbSneak", gain: 4, slot: "WR2" },
];
const label = (r: Run): string => `${r.f} ${r.leaf} ${r.loc ?? "no location"} +${r.gain}`;


/** Plays where every unrated WR stalker gets inside the lock gate (RC8-2). */
const LOCKED: readonly Run[] = [
  { f: "shotgun", leaf: "insideRun", loc: "left", gain: 4 },
  { f: "shotgun", leaf: "outsideRun", loc: "left", gain: 4 },
  { f: "underCenter", leaf: "insideRun", loc: "left", gain: 4 },
];

/** The stalking WRs of a build: unnamed, on the offense, with their man. */
const wrs = (tl: Timeline): { W: TLMark; D: TLMark }[] => tl.marks.filter((m) => m.side === "O" && m.position === "WR" && !tl.involved.includes(m.playerId)).map((W) => ({ W, D: nearestDb(tl, W) }));
const ownerOf = (tl: Timeline, slot: string): { W: TLMark; D: TLMark } => wrs(tl).find((x) => x.W.slot === slot) as { W: TLMark; D: TLMark };

/** The band's rating where the stalk lag band is 0, from the data's own band: lo + (hi - lo) x a / (a - b). */
const neutralRating = (band: readonly [number, number]): number => motion.ratings.lo + ((motion.ratings.hi - motion.ratings.lo) * band[0]) / (band[0] - band[1]);
/** Only the stalk lag band live, so a rating moves nothing else. */
const STALK_ONLY: Motion = abMotionFor("awareness", "stalk.lagMs");
/** The same with the top of the lag band at 600 ms (test-only): the rated engagement has met his man at the start of his tail. */
const WIDE_MET: Motion = ((): Motion => {
  const m = structuredClone(STALK_ONLY);
  (m.ratings.scrimmage.stalk as unknown as { lagMs: [number, number] }).lagMs = [600, -40];
  return m;
})();

// ================================================================ RC8-1 and RC8-8: the fallback engages and holds

describe("RC8-1, RC8-8: an unrated stalker who misses closes to the rated engagement band", () => {
  it.each(NAMED.map((x) => [label(x), x] as const))("%s: WR1 starts outside the gate, and ends within contact + 0.35 yd of CB1, never nearer than the 1.2 yd back-off", (_n, r) => {
    const tl = build(runEv(r));
    const { W, D } = ownerOf(tl, "WR1");
    expect(gapAt(tl, W, D, specRead(tl)), "outside the lock gate at the read").toBeGreaterThan(gateOf(D));
    // The pre-fix build ended these at 4.4 to 5.1 yd. The band is read from motion.json's own values.
    const end = gapAt(tl, W, D, tl.liveEnd);
    expect(end, `gap at the whistle ${end.toFixed(2)}`).toBeLessThanOrEqual(CONTACT + 0.35);
    // RC8-8: backed off at clearYards. 0.15 yd is the wobble.
    expect(minGap(tl, W, D, specRead(tl)), "nearest after the read").toBeGreaterThanOrEqual(CLEAR - 0.15);
    // R-C8's own bar: within B (contact + his man's top x the lag + 0.5 yd) at the whistle.
    expect(end).toBeLessThanOrEqual(CONTACT + (topOf(D) * LAG) / 1000 + 0.5);
  });

  it.each(SHORT.map((x) => [label(x), x] as const))("%s: on a 1.8 s play he still closes (nearer at the whistle than at the read, within B)", (_n, r) => {
    const tl = build(runEv(r));
    const { W, D } = ownerOf(tl, r.slot);
    expect(gapAt(tl, W, D, specRead(tl))).toBeGreaterThan(gateOf(D));
    const end = gapAt(tl, W, D, tl.liveEnd);
    expect(end).toBeLessThan(gapAt(tl, W, D, specRead(tl)));
    expect(end).toBeLessThanOrEqual(CONTACT + (topOf(D) * LAG) / 1000 + 0.5);
    expect(minGap(tl, W, D, specRead(tl))).toBeGreaterThanOrEqual(CLEAR - 0.15);
  });

  it("passes as well as runs: a screen's missed WR2 is nearer his man at the whistle than at the throw (complete and incomplete)", () => {
    for (const result of ["complete", "incomplete"] as const) {
      const tl = build(screenEv("underCenter", result, 4), undefined, WIDE_MET);
      const { W, D } = ownerOf(tl, "WR2");
      const r = specRead(tl);
      expect(gapAt(tl, W, D, r), `${result}: outside the gate at the throw`).toBeGreaterThan(gateOf(D));
      expect(gapAt(tl, W, D, tl.liveEnd), result).toBeLessThan(gapAt(tl, W, D, r));
    }
  });
});

// ================================================================ the fallback is the rated engagement at the neutral lag

describe("the fallback is the existing rated engagement at the neutral lag", () => {
  it.each(NAMED.map((x) => [label(x), x] as const))("%s: the unrated stalker who missed draws the path of a rated stalker whose lag band is 0, to 0.05 yd, key for key", (_n, r) => {
    const ev = runEv(r);
    const un = build(ev, undefined, STALK_ONLY);
    const rated = build(ev, { "O-WR1": { awareness: neutralRating(motion.ratings.scrimmage.stalk.lagMs) } }, STALK_ONLY);
    const a = markOf(un, "O-WR1");
    const b = markOf(rated, "O-WR1");
    let worst = 0;
    for (let t = un.snapAt; t <= un.liveEnd; t += KEY) worst = Math.max(worst, dist(at(a.keys, t), at(b.keys, t)));
    expect(worst).toBeLessThanOrEqual(0.05);
    // Not a vacuous match: he is not on the old shadow, which ended 4 yd or more off.
    expect(gapAt(un, a, nearestDb(un, a), un.liveEnd)).toBeLessThan(2.5);
  });
});

// ================================================================ RC8-3: nothing moves before the read

describe("RC8-3: no key at or before the read differs, and the fallback starts no earlier than the read", () => {
  it.each([...NAMED, ...SHORT].map((x) => [label(x), x] as const))("%s: every mark's keys up to the read are the pre-fix build's", (_n, r) => {
    pinned(`pre ${label(r)}`, digestAll(build(runEv(r)), specRead(build(runEv(r)))), PRE_FIX[`pre ${label(r)}`]);
  });

  it.each(NAMED.map((x) => [label(x), x] as const))("%s: same calls, different result: every mark is the same from the snap to the read (R-C9, stalker included)", (_n, r) => {
    const a = build(runEv(r));
    const b = build(runEv({ ...r, gain: r.gain === 4 ? 15 : 4 }));
    const read = Math.min(specRead(a), specRead(b));
    for (const m of a.marks) {
      const n = markOf(b, m.playerId);
      for (let t = a.snapAt; t <= read; t += 5) expect(dist(at(m.keys, t), at(n.keys, t)), `${m.side}${m.slot} at ${(t - a.snapAt).toFixed(0)} ms`).toBeLessThan(1e-9);
    }
  });

  // The read floor, forced to bind (WIDE_MET): the rated stalker at the same rating as the fallback's
  // neutral lag leaves the shadow before the read (a gap of 1 yd or more by then), so a fallback that
  // engaged at met + 40 would show here. Keys up to and including the read are compared with the
  // pre-fix build's, which covers the wobble's look-ahead on the last key before the read.
  const FLOOR: readonly { readonly f: string; readonly result: "complete" | "incomplete" | "interception"; readonly gain: number }[] = [
    { f: "underCenter", result: "complete", gain: -1 },
    { f: "pistol", result: "complete", gain: -1 },
    { f: "underCenter", result: "interception", gain: 0 },
  ];
  it.each(FLOOR.map((x) => [`${x.f} ${x.result} ${x.gain}`, x] as const))("floor binds %s: WR2's keys up to the read are the plain shadow's, and the fallback still happens after it", (_n, c) => {
    const ev = screenEv(c.f, c.result, c.gain);
    const tl = build(ev, undefined, WIDE_MET);
    const W = ownerOf(tl, "WR2").W;
    const read = specRead(tl);
    // Precondition: a rated stalker at the neutral lag is already 1 yd or more off the shadow by the read.
    const rated = build(ev, { [W.playerId]: { awareness: neutralRating([600, -40]) } }, WIDE_MET);
    let early = 0;
    for (let t = tl.snapAt; t <= read; t += KEY) early = Math.max(early, dist(at(W.keys, t), at(markOf(rated, W.playerId).keys, t)));
    expect(early, "the rated engagement leaves the shadow before the read, so the floor is what holds the unrated one").toBeGreaterThan(0.5);
    pinned(`floor pre ${c.f} ${c.result} ${c.gain}`, digest(W.keys, read), PRE_FIX[`floor pre ${c.f} ${c.result} ${c.gain}`]);
    // Keys one step either side of the read are read too: the first key after the read may move, the one at it may not.
    const was = PRE_FIX[`floor whole ${c.f} ${c.result} ${c.gain}`];
    if (GEN) found[`floor whole ${c.f} ${c.result} ${c.gain}`] = digest(W.keys);
    else expect(digest(W.keys), "the fallback fires after the read: the drawing is not the pre-fix shadow's").not.toBe(was);
  });
});

// ================================================================ RC8-2, RC8-5 and the edge cases: drawn exactly as before

describe("RC8-2, RC8-5 and the edge cases: drawn exactly as the pre-fix build drew them", () => {
  it.each(LOCKED.map((x) => [label(x), x] as const))("%s (every unrated WR locks): every mark, whole play", (_n, r) => {
    const tl = build(runEv(r));
    for (const { W, D } of wrs(tl)) expect(minGap(tl, W, D), `${W.slot} gets inside the gate`).toBeLessThanOrEqual(gateOf(D) - 0.05);
    pinned(`locked ${label(r)}`, digestAll(tl), PRE_FIX[`locked ${label(r)}`]);
  });

  it.each(NAMED.map((x) => [label(x), x] as const))("%s with every player rated (a rated stalker, RC8-5): every mark, whole play", (_n, r) => {
    const ev = runEv(r);
    pinned(`rated ${label(r)}`, digestAll(build(ev, tableRatings(ev))), PRE_FIX[`rated ${label(r)}`]);
  });

  it.each(["shotgun", "underCenter"])("%s screen sacked before the read: no fallback, every mark, whole play", (f) => {
    const tl = build(screenEv(f, "sack", -6));
    pinned(`sack ${f}`, digestAll(tl), PRE_FIX[`sack ${f}`]);
  });

  it("a man who never comes within reach(300) of the stalker: the stalker is drawn as before", () => {
    const tl = build(screenEv("shotgun", "complete", -1));
    const { W, D } = ownerOf(tl, "WR2");
    expect(minGap(tl, W, D), "never within reach(300)").toBeGreaterThan(CONTACT + (topOf(D) * 300) / 1000);
    pinned("far shotgun screen", digestAll(tl), PRE_FIX["far shotgun screen"]);
  });
});

// ================================================================ RC8-4: determinism

describe("RC8-4: the same input gives the same Timeline", () => {
  it.each(NAMED.map((x) => [label(x), x] as const))("%s: two builds are deep-equal, key for key, with Math.random and Date.now moved between them", (_n, r) => {
    const ev = runEv(r);
    const a = build(ev);
    vi.spyOn(Math, "random").mockReturnValue(0.987);
    vi.spyOn(Date, "now").mockReturnValue(12345);
    build(runEv({ f: "shotgun", leaf: "insideRun", gain: 3 }));
    const b = build(ev);
    vi.restoreAllMocks();
    expect(b.marks.map((m) => [m.playerId, m.keys])).toEqual(a.marks.map((m) => [m.playerId, m.keys]));
    expect(b.liveEnd).toBe(a.liveEnd);
  });
});

// ================================================================ RC8-6, RC8-7, RC8-8

describe("RC8-6: the values the fallback reads", () => {
  it("lag 150, contact 1.4, clearYards 1.2, and the lag band's neutral point is a rating inside the band", () => {
    expect(motion.stalk).toEqual({ contactYards: 1.4, lagMs: 150 });
    expect(motion.ratings.scrimmage.stalk.clearYards).toBe(1.2);
    expect(motion.ratings.scrimmage.stalk.lagMs).toEqual([150, -40]);
    const r = neutralRating(motion.ratings.scrimmage.stalk.lagMs);
    expect(r).toBeGreaterThan(motion.ratings.lo);
    expect(r).toBeLessThan(motion.ratings.hi);
  });
});

describe("RC8-7, RC8-8: the fallback stalker keeps the speed cap and the ring", () => {
  // Only the fallback stalker is read for N1: another WR on underCenter outsideRun right (WR2, a stalker
  // who locks, unchanged by the fix) breaches it today, on the tracked list, and is not this fix's.
  it.each([...NAMED, ...SHORT].map((x) => [label(x), x] as const))("%s: no N1 breach by the fallback stalker, and no ring or ball breach by any mark", (_n, r) => {
    const b: Built = { name: label(r), ev: runEv(r), tl: build(runEv(r)) };
    const slot = "slot" in r ? r.slot : "WR1";
    expect(n1(b).filter((x) => x.includes(` O${slot} `)), "his speed above 1.15 x top").toEqual([]);
    expect(ring(b)).toEqual([]);
  });
  it("a fallback stalker never runs above his own top x 1.15 (the cap), read from the keys", () => {
    for (const r of NAMED) {
      const tl = build(runEv(r));
      const W = markOf(tl, "O-WR1");
      for (let t = specRead(tl); t + 2 * KEY <= tl.liveEnd; t += KEY) {
        const v = (dist(at(W.keys, t + KEY), at(W.keys, t - KEY)) / 0.05);
        expect(v, `${label(r)} at ${(t - tl.snapAt).toFixed(0)} ms`).toBeLessThanOrEqual(1.15 * topOf(W) + 1e-9);
      }
    }
  });
});

