// The scrimmage timeline half of docs/specs/m2-tackler-merged.md (TM1 to TM9: TM-C1 to TM-C13 and
// TM-C18) and Milestone 2 of docs/specs/m2-plausible-tackler.md (2.1 to 2.8), written by test-writer
// from the specs, not the code. Every bound is a test constant. Readings and the hook: see
// tackler-timeline.checks.ts. Covered elsewhere and not repeated here: R-C7, R-C19, R-C20, R-C30
// and N7 (routes-pace.spec, player-reactions-standing.spec), TM-C10 (pr-peaks) and TM-C11 (the bars).
//
// TM-C9 and MPT 2.5 print and gate nothing. The sensitivity block breaks each check on purpose.

import { describe, expect, it } from "vitest";
import { at, type Key, type Timeline, type TLMark } from "../src/ui/timeline";
import { FAR_TACKLER } from "./far-tackler.fixture";
import { ALL_FIXTURES } from "./fixtures";
import { S, ctxOf, mk, motion, tableRatings, withRating, type Sample } from "./player-reactions.checks";
import {
  atBall, awayShare, build, buildOff, carrierPeak, carryFrom, CAP, catchCrowd, departOf, digestPlay, dist, eventOf, findHook, firstOff, FIX, flightOf, frozen, games, gated, heldCtx, holds, isPlain, noTackle, isScrimmage, isSacker,
  LINE_TOL, lineGap, markOf, n1Cap, natOf, offCtx, placesMoved, preHash, rawWhistle, reach, reactOf, retackled, ringBound, selfGap, SPEC_FIXTURES, tacklerOf, tmC1, tmC2, topOf, unclamped, whistleAndCarrier, type FrozenPlay,
} from "./tackler-timeline.checks";

const LONG = { timeout: 1_200_000 };
/** Nothing bad, and the check read enough: violations are listed with their count. */
function clean(what: string, bad: readonly string[], read: number, floor: number): void {
  expect(read, `${what}: read`).toBeGreaterThanOrEqual(floor);
  expect(bad.length === 0 ? [] : [`${bad.length} violations over ${read} read`, ...bad.slice(0, 20)], what).toEqual([]);
}
const q = (xs: readonly number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? NaN;
const cache = <T,>(f: () => T): (() => T) => {
  let v: { x: T } | null = null;
  return () => (v ??= { x: f() }).x;
};
interface Drawn {
  readonly s: Sample;
  readonly tl: Timeline;
}
const FIX_NONE = cache((): Drawn[] => FIX.map((s) => ({ s, tl: build(s.ev) })));
const FIX_RATED = cache((): Drawn[] => FIX.map((s) => ({ s, tl: build(s.ev, s.ratings) })));
/** Every scrimmage play of seeds 1 to 6 (S is its runs and passes), as the app draws it. */
const GAMES = cache((): Drawn[] => games(1, 6).map((s) => ({ s, tl: build(s.ev, s.ratings) })));
const GAMES_NONE = cache((): Drawn[] => games(1, 6).map((s) => ({ s, tl: build(s.ev) })));
const GAMES_OFF = cache((): Timeline[] => GAMES().map(({ s }) => buildOff(s.ev, s.ratings)));
const FIX_OFF = cache((): Timeline[] => FIX.map((s) => buildOff(s.ev, s.ratings)));
const FIX_NONE_OFF = cache((): Timeline[] => FIX.map((s) => buildOff(s.ev)));
const tacklers = (xs: readonly Drawn[]): { s: Sample; tl: Timeline; m: TLMark }[] => xs.flatMap(({ s, tl }) => { const m = gated(tl); return m === null ? [] : [{ s, tl, m }]; });

// ---------------------------------------------------------------- 2.1

describe("2.1: FAR_TACKLER (seed 1, play 97)", () => {
  const rated = tableRatings(FAR_TACKLER);
  it("is the event as captured: CB1 credited, a 1 yd completion", () => {
    const tl = build(FAR_TACKLER);
    const m = tacklerOf(tl) as TLMark;
    expect([m.slot, at(m.keys, tl.snapAt).x < 8, FAR_TACKLER.play.kind]).toEqual(["CB1", true, "pass"]);
  });
  it("is in ALL_FIXTURES", () => expect(Object.keys(ALL_FIXTURES)).toContain("FAR_TACKLER"));
  it("no ratings: CB1 departs at the throw", () => {
    const tl = build(FAR_TACKLER);
    const m = tacklerOf(tl) as TLMark;
    expect(departOf(m) - (flightOf(tl)?.start ?? NaN)).toBeCloseTo(0, 6);
    expect(reactOf(m).delayMs).toBe(0);
  });
  it("no ratings: he is drawn leaving in the air, not at the catch (drawn keys against another man named)", () => {
    const tl = build(FAR_TACKLER);
    const m = tacklerOf(tl) as TLMark;
    const ev = retackled(FAR_TACKLER, tl, m);
    const other = build(ev as NonNullable<typeof ev>);
    const f = flightOf(tl) as NonNullable<ReturnType<typeof flightOf>>;
    expect(dist(at(m.keys, f.end), at(markOf(other, m.playerId).keys, f.end))).toBeGreaterThan(0.1);
  });
  it("the rating table: at the throw + his readMs", () => {
    const tl = build(FAR_TACKLER, rated);
    const m = tacklerOf(tl) as TLMark;
    expect(departOf(m) - (flightOf(tl)?.start ?? NaN)).toBeCloseTo(reactOf(m).readMs, 6);
    expect(reactOf(m).readMs).toBeGreaterThan(0);
  });
  for (const [name, r] of [["no ratings", undefined], ["the rating table", rated]] as const)
    it(`${name}: at most 1.15 x his top from departure to the whistle, and 1.5 x in any 60 Hz frame`, () => {
      const tl = build(FAR_TACKLER, r);
      expect(tmC1("FAR_TACKLER", tl)).toEqual([]);
      const m = tacklerOf(tl) as TLMark;
      // Read from the throw too, whatever the record says he did.
      expect(reach(tl, m, eventOf(tl)).frame).toBeLessThanOrEqual(CAP.ceiling);
    });
  for (const [name, r] of [["no ratings", undefined], ["the rating table", rated]] as const)
    it(`${name}: CB1 is at the ball at the whistle, the ball at the engine's dead spot, the receiver holding it`, () => {
      const tl = build(FAR_TACKLER, r);
      expect(atBall("FAR_TACKLER", tl)).toEqual([]);
      expect(tl.holder).toBe(FAR_TACKLER.play.detail === undefined ? "" : ((FAR_TACKLER.play.detail as { participants: { receiver: string } }).participants.receiver));
      expect(at(tl.ball, tl.liveEnd).y).toBeCloseTo(99, 6);
    });
});

// ---------------------------------------------------------------- 2.2, 2.3, TM-C1

describe("N1-T (2.2, TM-C1): the tackler is never demanded", () => {
  for (const [what, set] of [["the spec's fixtures, no ratings", (): Drawn[] => FIX_NONE().slice(0, SPEC_FIXTURES.length)], ["the spec's fixtures, the rating table", (): Drawn[] => FIX_RATED().slice(0, SPEC_FIXTURES.length)], ["the built plays, no ratings", (): Drawn[] => FIX_NONE().slice(SPEC_FIXTURES.length)], ["the built plays, the rating table", (): Drawn[] => FIX_RATED().slice(SPEC_FIXTURES.length)]] as const)
    it(`${what}: v <= 1.15 x top at every key from departure to the whistle, no demanded leg`, LONG, () => {
      const t = tacklers(set());
      clean("over", t.flatMap(({ s, tl }) => tmC1(s.name, tl)), t.length, 5);
    });
  it("his departure is E or later (so 'from departure' hides nothing), every fixture, with and without ratings", LONG, () => {
    const t = [...tacklers(FIX_NONE()), ...tacklers(FIX_RATED())].filter(({ m }) => isPlain(m));
    // No earlier than E and no later than E + his readMs: a departure recorded late would shorten the window.
    clean("outside [E, E + readMs]", t.flatMap(({ s, tl, m }) => (departOf(m) < eventOf(tl) - 1e-6 || departOf(m) > eventOf(tl) + reactOf(m).readMs + 25 + 1e-6 ? [`${s.name}: ${(departOf(m) - eventOf(tl)).toFixed(1)} ms after E`] : [])), t.length, 30);
  });
});

describe("N1-cap (2.3): an anchor-demanded leg stays under 1.5 x top", () => {
  for (const [what, set] of [["no ratings", FIX_NONE], ["the rating table", FIX_RATED]] as const)
    it(`every demanded leg of any mark, the spec's scrimmage fixtures, ${what}`, () => {
      expect(set().slice(0, SPEC_FIXTURES.length).flatMap(({ s, tl }) => n1Cap(s.name, tl))).toEqual([]);
    });
});

describe("TM-C1 on whole games: every scrimmage tackler of simGame seeds 1 to 6", () => {
  for (const [what, set] of [["the app's ratings", GAMES], ["no ratings", GAMES_NONE]] as const) {
    it(`${what}: at most 1.15 x his own top from departure to the whistle, no demanded leg`, LONG, () => {
      const t = tacklers(set());
      clean("over 1.15", t.flatMap(({ s, tl }) => tmC1(s.name, tl)), t.length, 350);
    });
    it(`${what}: none over 1.5 x, by key or in any 60 Hz frame`, LONG, () => {
      const t = tacklers(set());
      const rs = t.map(({ s, tl, m }) => ({ who: `${s.name} ${m.slot}`, r: reach(tl, m) }));
      const worst = [...rs].sort((a, b) => b.r.frameYards - a.r.frameYards)[0];
      console.info(`TM-C1, ${what}: the most any tackler moves in one 60 Hz frame is ${worst?.r.frameYards.toFixed(3)} yd (${worst?.r.frame.toFixed(2)} x top, ${worst?.who}); n1 p50 ${q(rs.map((x) => x.r.n1), 0.5).toFixed(2)}, max ${Math.max(...rs.map((x) => x.r.n1)).toFixed(2)}`);
      clean("over 1.5", rs.filter((x) => x.r.n1 > CAP.ceiling || x.r.frame > CAP.ceiling).map((x) => `${x.who}: key ${x.r.n1.toFixed(2)} x, frame ${x.r.frame.toFixed(2)} x (${x.r.frameYards.toFixed(3)} yd)`), rs.length, 350);
    });
  }
});

// ---------------------------------------------------------------- TM-C2

describe("TM-C2: when he leaves (TM1, TM2, TM8)", () => {
  it("rated: delayMs is his readMs unless the ring bound him or he has his own legs; pursueAt - delayMs is the throw or handoff", LONG, () => {
    const t = tacklers([...FIX_RATED(), ...GAMES()]);
    const out = t.map(({ s, tl }) => tmC2(s, tl, true, (m) => ringBound(s, tl, m)));
    const ring = t.filter((_, i) => out[i]?.ring).map(({ s }) => s.name);
    console.info(`TM-C2: ${t.length} tacklers, ${out.filter((x) => x.plain).length} plain, ring-bound ${ring.length}: ${ring.join("; ")}`);
    clean("early, late or miscounted", out.flatMap((x) => x.bad), out.filter((x) => x.plain).length, 350);
    expect(out.filter((x) => x.waits).length).toBeGreaterThan(300);
  });
  it("no ratings: delayMs 0, he leaves at E", LONG, () => {
    const t = tacklers([...FIX_NONE(), ...GAMES_NONE()]);
    clean("unrated", t.flatMap(({ s, tl }) => tmC2(s, tl, false, () => false).bad), t.length, 350);
  });
  // Own legs are his fact anchors. A target who makes the return tackle has a role but no anchor, so the
  // spec does not say which he is (TM2's delay or TM7's none): reported, not gated.
  it("a tackler with his own legs departs no earlier than E, with no delay (TM7)", LONG, () => {
    const all = tacklers([...FIX_RATED(), ...GAMES()]).filter(({ m }) => !isPlain(m));
    const t = all.filter(({ m }) => natOf(m).anchors.length > 1);
    console.info(`TM7: a role but no legs: ${all.filter((x) => !t.includes(x)).map(({ s, m }) => `${s.name} ${m.slot} (${m.roles.join(", ")}) delayMs ${reactOf(m).delayMs.toFixed(0)}`).join("; ")}`);
    clean("own legs", t.flatMap(({ s, tl, m }) => (departOf(m) < eventOf(tl) - 1e-6 || Math.abs(reactOf(m).delayMs) > 1e-6 ? [`${s.name} ${m.slot} (${m.roles.join(", ")}): departs ${(departOf(m) - eventOf(tl)).toFixed(1)} ms after E, delayMs ${reactOf(m).delayMs.toFixed(1)}`] : [])), t.length, 1);
  });
});

// ---------------------------------------------------------------- TM-C3

interface Self {
  readonly who: string;
  readonly keys: readonly Key[];
  readonly self: readonly Key[];
  readonly E: number;
  readonly D: number;
  readonly rated: boolean;
  /** The read, for a named DL tackler only (TM5 as amended 2026-11-29). */
  readonly dlRead: number | undefined;
}
const SELVES = cache((): Self[] => {
  const out: Self[] = [];
  for (const rated of [true, false])
    for (const s of [...FIX, ...S()]) {
      const r = rated ? s.ratings : undefined;
      const tl = holds() ? build(s.ev, r) : buildOff(s.ev, r);
      const m = gated(tl);
      if (m === null || !isPlain(m)) continue;
      const ev = retackled(s.ev, tl, m);
      if (ev === null) continue;
      // The same raw whistle: as drawn where the hook holds a number, else the carrier's own.
      const other = build(ev, r, motion, heldCtx(rawWhistle(tl)));
      if (other.snapAt !== tl.snapAt || other.read !== tl.read || other.liveEnd !== tl.liveEnd || departOf(m) >= tl.liveEnd) continue;
      out.push({ who: `${s.name} ${m.slot}${rated ? "" : " (no ratings)"}`, keys: m.keys, self: markOf(other, m.playerId).keys, E: eventOf(tl), D: departOf(m), rated, dlRead: m.position === "DL" ? tl.read : undefined });
    }
  return out;
});
describe("TM-C3 and TM5: until he departs he is his unnamed self, and never shows before E", () => {
  for (const rated of [true, false])
    // A named DL tackler is checked only to the read when it comes first: TM5 and the TM-C3 row as amended 2026-11-29.
    it(rated ? "rated, to the later of E and D - 50 ms (a named DL to the read if it comes first)" : "unrated, to D (R-C9 has no tolerance; a named DL to the read if it comes first)", LONG, () => {
      const xs = SELVES().filter((x) => x.rated === rated);
      clean("shows", xs.flatMap((x) => { const g = selfGap(x.keys, x.self, x.E, x.D, rated, x.dlRead); return g === null ? [] : [`${x.who}: ${g}`]; }), xs.length, 100);
    });
  // The lead's ruling of 2026-11-29 on TM-C3's can-fail: a held tackler barely moves just after D, so
  // a copy leaving 100 ms early may not show at all. A pair where the copy is within 1e-6 yd of his own
  // drawing over the whole window it is checked on (selfGap of the copy against his own keys) can't
  // show an early departure; it is skipped and counted. The 0.9 bar holds on the rest.
  it("can fail: a copy of each who leaves 100 ms early is caught (at least 90% of the pairs where leaving early shows)", LONG, () => {
    const xs = SELVES().filter((x) => x.rated);
    const early = (x: Self): Key[] => [...x.keys.filter((k) => k.t <= x.D - 100), ...x.keys.filter((k) => k.t > x.D).map((k) => ({ ...k, t: k.t - 100 }))];
    // The DL read window of TM5 as amended 2026-11-29 applies to the copy too: it must still be caught.
    const shows = xs.filter((x) => selfGap(early(x), x.keys, Math.min(x.E, x.D - 100), x.D, true, x.dlRead) !== null);
    const caught = shows.filter((x) => selfGap(early(x), x.self, Math.min(x.E, x.D - 100), x.D, true, x.dlRead) !== null).length;
    console.info(`TM-C3 can fail: ${xs.length} rated pairs, ${xs.length - shows.length} skipped (leaving 100 ms early moves him by 1e-6 yd or less in the window), ${caught} of ${shows.length} caught`);
    expect(xs.length).toBeGreaterThanOrEqual(100);
    expect(caught / shows.length).toBeGreaterThanOrEqual(0.9);
  });
});

// ---------------------------------------------------------------- TM-C4

describe("TM-C4: no early tell", () => {
  const sample = cache((): Sample[] => [...FIX, ...S().filter((_, i) => i % 4 === 0)]);
  for (const rated of [true, false])
    it(`two events that differ only in the named tackler: all 22 marks and the ball identical up to E, no tolerance (${rated ? "rated" : "no ratings"})`, LONG, () => {
      const bad: string[] = [];
      let n = 0;
      for (const s of sample()) {
        const r = rated ? s.ratings : undefined;
        const tl = build(s.ev, r);
        const m = gated(tl);
        const ev = m === null || !isPlain(m) ? null : retackled(s.ev, tl, m);
        if (ev === null) continue;
        const b = build(ev, r);
        if (!unclamped(tl) || !unclamped(b)) continue;
        n++;
        if (Math.abs(eventOf(tl) - eventOf(b)) > 1e-9) bad.push(`${s.name}: the two events are ${(eventOf(tl) - eventOf(b)).toFixed(2)} ms apart`);
        const g = firstOff(tl, b, Math.min(eventOf(tl), eventOf(b)));
        if (g !== null) bad.push(`${s.name}: ${g}`);
      }
      clean("leaks", bad, n, 60);
    });
  it("with the raw whistle held, every other mark (but a blocker stalking either) is identical up to the earlier D less 50 ms, never less than to E", LONG, () => {
    const bad: string[] = [];
    let n = 0;
    for (const s of sample()) {
      const tl = holds() ? build(s.ev, s.ratings) : buildOff(s.ev, s.ratings);
      const m = gated(tl);
      const ev = m === null || !isPlain(m) ? null : retackled(s.ev, tl, m);
      if (m === null || ev === null) continue;
      const b = build(ev, s.ratings, motion, heldCtx(rawWhistle(tl)));
      if (b.liveEnd !== tl.liveEnd || !unclamped(tl)) continue;
      n++;
      const o = tacklerOf(b) as TLMark;
      const two = new Set([m.playerId, o.playerId]);
      const skip = new Set([...two, ...[...tl.marks, ...b.marks].filter((x) => two.has(reactOf(x).stalkOf ?? "")).map((x) => x.playerId)]);
      const g = firstOff(tl, b, Math.max(eventOf(tl), Math.min(departOf(m), departOf(o)) - CAP.ownPathMs, 0), skip);
      if (g !== null) bad.push(`${s.name}: ${g}`);
    }
    clean("bystanders", bad, n, 60);
  });
  for (const rated of [true, false])
    it(`R-C9 with far tacklers: different results and tacklers draw the same defense to the read (${rated ? "rated" : "no ratings"})`, () => {
      const p = (gain: number, parts: Record<string, string>, result: "complete" | "interception" = "complete") => mk({ formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", result, gain, parts: { passer: "O-QB1", ...parts } });
      const sets = [
        [p(18, { target: "O-WR1", receiver: "O-WR1", tackler: "X-CB2" }), p(18, { target: "O-WR1", receiver: "O-WR1", tackler: "X-DL1" }), p(26, { target: "O-TE1", receiver: "O-TE1", tackler: "X-S2" }), p(14, { target: "O-WR2", interceptor: "X-S1", tackler: "O-OL1" }, "interception")],
        ...(["insideRun", "outsideRun"] as const).map((call) => [["X-LB2", 6], ["X-DL1", 6], ["X-CB1", 9], ["X-S1", 14]].map(([t, gain]) => mk({ formation: "shotgun", call, preset: "baseCover3", result: "run", gain: gain as number, runLocation: "left", parts: { ballCarrier: "O-RB1", tackler: t as string } }))),
      ];
      const bad: string[] = [];
      let n = 0;
      for (const set of sets) {
        const tls = set.map((ev) => build(ev, rated ? tableRatings(ev) : undefined)).filter(unclamped);
        for (const b of tls.slice(1)) {
          n++;
          const a = tls[0] as Timeline;
          const g = firstOff(a, b, Math.min(eventOf(a), eventOf(b)), new Set(a.marks.filter((m) => m.side === "O").map((m) => m.playerId)));
          if (g !== null && !g.startsWith("the ball")) bad.push(g);
        }
      }
      clean("leaks", bad, n, 5);
    });
});

// ---------------------------------------------------------------- TM-C5, TM-C6

const AWARE = [40, 55, 70, 85, 90] as const;
interface Sweep {
  readonly s: Sample;
  readonly pos: string;
  readonly side: string;
  readonly tls: Timeline[];
  readonly id: string;
  readonly bound: boolean;
}
const SWEEP = cache((): Sweep[] =>
  [...FIX, ...S().filter((_, i) => i % 11 === 0)].flatMap((s) => {
    const tl = build(s.ev, s.ratings);
    const m = gated(tl);
    if (m === null || !isPlain(m)) return [];
    const rs = AWARE.map((a) => withRating(s.ratings, m.playerId, "awareness", a));
    const tls = rs.map((r) => build(s.ev, r));
    const bound = tls.some((t, i) => Math.abs(reactOf(markOf(t, m.playerId)).delayMs - reactOf(markOf(t, m.playerId)).readMs) > 1e-6 && ringBound({ ...s, ratings: rs[i] as Sample["ratings"] }, t, markOf(t, m.playerId)));
    return [{ s, pos: m.position, side: m.side, tls, id: m.playerId, bound }];
  }),
);
describe("TM-C5: awareness, monotonic", () => {
  it("delayMs, and his departure after E, never rise with awareness; from 40 to 85 they fall at least 200 ms (LB, CB, S) or 100 ms (DL, offense)", LONG, () => {
    const bad: string[] = [];
    const xs = SWEEP().filter((x) => !x.bound);
    for (const x of xs) {
      const ds = x.tls.map((t) => reactOf(markOf(t, x.id)).delayMs);
      const after = x.tls.map((t) => departOf(markOf(t, x.id)) - eventOf(t));
      for (const [what, v] of [["delayMs", ds], ["departure after E", after]] as const) {
        v.forEach((d, i) => { if (i > 0 && d > (v[i - 1] as number) + 1e-9) bad.push(`${x.s.name} ${x.pos}: ${what} rises to ${d.toFixed(0)} at ${AWARE[i]}`); });
        const fall = (v[0] as number) - (v[3] as number);
        const need = x.side === "X" && ["LB", "CB", "S"].includes(x.pos) ? 200 : 100;
        if (fall < need) bad.push(`${x.s.name} ${x.pos}: ${what} falls ${fall.toFixed(0)} ms, under ${need}`);
      }
    }
    clean("awareness", bad, xs.length, 50);
  });
  it("TM-C1 holds in all five, and he is at the ball at the whistle", LONG, () => {
    const xs = SWEEP();
    clean("over", xs.flatMap((x) => x.tls.flatMap((t, i) => [...tmC1(`${x.s.name} at ${AWARE[i]}`, t, CAP.top, x.s.ev), ...atBall(`${x.s.name} at ${AWARE[i]}`, t, x.s.ev)])), xs.length * 5, 250);
  });
});

/** The holder's raw line (no sway) from the snap, with the extension on and off, or two ratings. */
const raw = (ev: Sample["ev"], r: Sample["ratings"] | undefined, off: boolean): Timeline => (off ? buildOff(ev, r, { natural: false }) : build(ev, r, motion, { natural: false }));
function pathMoved(name: string, a: Timeline, b: Timeline): string[] {
  if (a.holder === null || !unclamped(a) || !unclamped(b)) return [];
  const g = lineGap(markOf(a, a.holder).keys, a.liveEnd, markOf(b, a.holder).keys, b.liveEnd, a.snapAt);
  return g.gap > LINE_TOL || g.len > 2 * LINE_TOL ? [`${name}: the carrier's path is ${g.gap.toFixed(3)} yd off, ${g.len.toFixed(3)} yd longer or shorter`] : [];
}

describe("TM-C6 and 2.6: places and facts", () => {
  it("across awareness 40 to 90, unclamped: throw, handoff, catch times and places, and the dead spot, are equal", LONG, () => {
    let n = 0;
    const bad = SWEEP().flatMap((x) => x.tls.slice(1).flatMap((t) => { n++; return placesMoved(x.s.name, { on: x.tls[0] as Timeline, off: t }); }));
    clean("moved", bad, n, 200);
  });
  it("across awareness 40 and 90, unclamped: the carrier's path points are identical", LONG, () => {
    const xs = SWEEP();
    clean("path", xs.flatMap((x) => pathMoved(x.s.name, raw(x.s.ev, withRating(x.s.ratings, x.id, "awareness", 40), false), raw(x.s.ev, withRating(x.s.ratings, x.id, "awareness", 90), false))), xs.length, 50);
  });
  for (const [what, set] of [["no ratings", FIX_NONE], ["the rating table", FIX_RATED], ["the app's ratings, seeds 1 to 6", GAMES]] as const)
    it(`the ball is at the dead spot and the holder and the tackler at the ball at the whistle (${what})`, LONG, () => {
      const t = tacklers(set());
      clean("missed", t.flatMap(({ s, tl }) => atBall(s.name, tl, s.ev)), t.length, 20);
      const end = t.flatMap(({ s, tl }) => {
        const spot = (s.ev.play as { end?: { spot: number } }).end?.spot;
        return spot !== undefined && Math.abs(at(tl.ball, tl.liveEnd).y - spot) > CAP.places ? [`${s.name}: the ball's y is ${at(tl.ball, tl.liveEnd).y.toFixed(3)}, the engine's dead spot ${spot}`] : [];
      });
      expect(end.slice(0, 10)).toEqual([]);
    });
  it("N6: every fact anchor of the holder and the tackler is exact on every fixture, FAR_TACKLER included", () => {
    const bad = [...FIX_NONE(), ...FIX_RATED()].flatMap(({ s, tl }) => tl.marks.filter((m) => m.playerId === tl.holder || m.playerId === tl.tackler).flatMap((m) => natOf(m).anchors.filter((a) => dist(at(m.keys, a.t), a) > CAP.places).map((a) => `${s.name} ${m.slot}: ${dist(at(m.keys, a.t), a).toExponential(1)} yd off at ${(a.t - tl.snapAt).toFixed(0)} ms`)));
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------- TM-C7, TM-C8

const PAIRS = cache(() => [
  ...FIX.map((s, i) => ({ s, r: s.ratings as Sample["ratings"] | undefined, on: (FIX_RATED()[i] as Drawn).tl, off: FIX_OFF()[i] as Timeline })),
  ...FIX.map((s, i) => ({ s, r: undefined, on: (FIX_NONE()[i] as Drawn).tl, off: FIX_NONE_OFF()[i] as Timeline })),
  ...GAMES().map(({ s, tl }, i) => ({ s, r: s.ratings, on: tl, off: GAMES_OFF()[i] as Timeline })),
]);
const PAIRED = cache(() => PAIRS().filter(({ on }) => gated(on) !== null).map((p) => ({ ...p, w: whistleAndCarrier(p.s.name, p) })));

describe("TM-C7 and 2.7: the whistle, with the extension on against off", () => {
  it("the hook is there, and it does turn the extension off (FAR_TACKLER is longer with it on)", () => {
    offCtx();
    expect(rawWhistle(build(FAR_TACKLER)) - rawWhistle(buildOff(FAR_TACKLER))).toBeGreaterThan(200);
  });
  it("off is today's whistle (the frozen plays, no ratings, within 1e-6 raw ms)", LONG, () => {
    const ps = frozen().plays.filter((p) => p.cls === "tackler");
    clean("off moved", ps.flatMap((p) => { const w = rawWhistle(buildOff(p.ev)); return Math.abs(w - (p.whistle as number)) > 1e-6 ? [`${p.name}: ${w.toFixed(2)}, was ${p.whistle?.toFixed(2)}`] : []; }), ps.length, 90);
  });
  it("never shorter than today's (the frozen plays, no hook needed), no ratings and the table", LONG, () => {
    const ps = frozen().plays.filter((p) => p.cls === "tackler");
    clean("shorter", ps.flatMap((p) => [undefined, tableRatings(p.ev)].flatMap((r) => { const w = rawWhistle(build(p.ev, r)); return r === undefined && w < (p.whistle as number) - 1e-6 ? [`${p.name}: ${w.toFixed(2)}, was ${p.whistle?.toFixed(2)}`] : []; })), ps.length, 90);
  });
  it("never shorter than with it off", LONG, () => clean("shorter", PAIRED().flatMap((p) => p.w.shorter), PAIRED().length, 350));
  it("equal (one key) on every play where TM-C1 holds without it", LONG, () => {
    const fits = PAIRED().filter((p) => p.w.fits);
    clean("needless", fits.flatMap((p) => p.w.needless), fits.length, 30);
  });
  it("a play with no tackler, or whose tackler is the sacker, is not lengthened", LONG, () => {
    const ps = PAIRS().filter(({ on }) => gated(on) === null);
    clean("lengthened", ps.flatMap(({ s, on, off }) => (Math.abs(rawWhistle(on) - rawWhistle(off)) > 1e-6 ? [`${s.name}: ${(rawWhistle(on) - rawWhistle(off)).toFixed(1)} ms`] : [])), ps.length, 50);
  });
  // The lead's ruling (2026-11-25): the raw clock, at raw-time-aligned samples. At the 1.8 s floor a
  // longer raw whistle uses up the stretch (k falls toward 1), so the screen speeds are not compared.
  it("the carrier is never faster than with it off (+0.05 yd/s), on the raw clock at the same raw times", LONG, () => clean("faster", PAIRED().flatMap((p) => p.w.fasterRaw), PAIRED().length, 350));
  it("places never move, nor the snap, throw, handoff and catch of an unclamped play", LONG, () => clean("moved", PAIRED().flatMap((p) => placesMoved(p.s.name, p)), PAIRED().length, 350));
  it("the carrier's path points are identical (unclamped, raw keys; every play that was lengthened)", LONG, () => {
    const xs = PAIRED().filter((p) => p.w.ext > 1);
    clean("path", xs.flatMap((p) => pathMoved(p.s.name, raw(p.s.ev, p.r, false), raw(p.s.ev, p.r, true))), xs.length, 30);
  });
  it("R-C12: live time stays inside 1.8 to 14 s", LONG, () => {
    const ls = [...FIX_NONE(), ...FIX_RATED(), ...GAMES(), ...GAMES_NONE()].filter(({ tl }) => tl.liveEnd > tl.snapAt);
    clean("range", ls.flatMap(({ s, tl }) => (tl.liveEnd - tl.snapAt < 1800 - 1e-6 || tl.liveEnd - tl.snapAt > 14000 + 1e-6 ? [`${s.name}: ${(tl.liveEnd - tl.snapAt).toFixed(0)} ms`] : [])), ls.length, 500);
  });
  it("TM6, 'only as far as that needs' (reported: TM-C7 gates only the equality): the slack past the earliest whistle at which TM-C1 holds, fixtures and seed 1", LONG, () => {
    if (!holds()) return;
    const xs = PAIRED().filter((p) => p.r !== undefined && p.w.ext > 25 && !/^seed [2-6]/.test(p.s.name));
    const slack = xs.map((p) => {
      const W = rawWhistle(p.on);
      let k = 0;
      while (k < 16 && W - (k + 1) * 25 >= rawWhistle(p.off) && tmC1("", build(p.s.ev, p.r, motion, heldCtx(W - (k + 1) * 25))).length === 0) k++;
      return k * 25;
    });
    console.info(`TM6: ${xs.length} lengthened plays; slack raw ms median ${q(slack, 0.5)}, p95 ${q(slack, 0.95)}, max ${Math.max(...slack)}; over one key on ${slack.filter((x) => x > 25).length}`);
    expect(xs.length).toBeGreaterThan(10);
  });
  it("2.5 (reported, no bound set): the extensions, seeds 1 to 6", LONG, () => {
    const xs = PAIRED().slice(-tacklers(GAMES()).length).map((p) => p.w.ext);
    console.info(`2.5: ${xs.length} tackler plays, extension raw ms median ${q(xs, 0.5).toFixed(0)}, p95 ${q(xs, 0.95).toFixed(0)}, max ${Math.max(...xs).toFixed(0)}`);
    expect(xs.length).toBeGreaterThan(350);
  });
});

// The lead's ruling (2026-11-25): plays that end without a tackle. Built ones (the engine names no
// tackler there, but an event may): a run and an interception returned for touchdowns, lost fumbles
// with nobody recovering, a fumble the offense keeps, each with a tackler named.
const NO_TACKLE: readonly Sample[] = (() => {
  const run = mk({ formation: "shotgun", call: "outsideRun", preset: "baseCover3", result: "run", gain: 65, runLocation: "left", parts: { ballCarrier: "O-RB1", tackler: "X-S1" } });
  const td = { ...run, play: { ...run.play, touchdown: true } as typeof run.play };
  const int = mk({ formation: "shotgun", call: "intermediatePass", preset: "nickelCover3", result: "interception", gain: -35, parts: { passer: "O-QB1", target: "O-WR2", interceptor: "X-CB1", tackler: "O-WR2" } });
  const intTd = { ...int, play: { ...int.play, touchdown: true } as typeof int.play };
  const lost = (over: Record<string, unknown>, parts: Record<string, string>, extra: Record<string, unknown> = {}): Sample["ev"] => {
    const e = mk({ formation: "shotgun", call: "insideRun", preset: "nickelCover3", result: "run", gain: 4, parts: { ballCarrier: "O-RB1", fumbleForcer: "X-LB1", tackler: "O-OL3", ...parts } });
    return { ...e, play: { ...e.play, ...over, detail: { ...(e.play.detail as Record<string, unknown>), class: "fumble", ...extra } } as typeof e.play };
  };
  const evs = { RUN_TD: td, INT_TD: intTd, FUMBLE_NOBODY: lost({ turnover: "fumble", end: { spot: 38, possession: "defense" } }, {}), FUMBLE_NOBODY_SPOT: lost({ turnover: "fumble", end: { spot: 39, possession: "defense" } }, {}, { fumbleSpot: 39 }), FUMBLE_KEPT: lost({ end: { spot: 39, possession: "offense" } }, {}) };
  return Object.entries(evs).map(([name, ev]) => ({ name, ev, ratings: tableRatings(ev) }));
})();
describe("plays that end without a tackle (lead ruling 2026-11-25): no extension, and he never runs over his top", () => {
  const all = cache(() => [...NO_TACKLE.flatMap((s) => [{ s, r: s.ratings as Sample["ratings"] | undefined }, { s, r: undefined }]), ...PAIRS().map((p) => ({ s: p.s, r: p.r }))].map(({ s, r }) => ({ s, r, on: build(s.ev, r), off: buildOff(s.ev, r) })).filter(({ s, on }) => noTackle(on, s.ev)));
  it("the samples hold some: built touchdowns and fumbles nobody recovers (a fumble the offense keeps ends in a tackle)", LONG, () => {
    expect(all().filter((x) => x.s.name in Object.fromEntries(NO_TACKLE.map((n) => [n.name, 1]))).length).toBeGreaterThanOrEqual(6);
    expect(all().some((x) => x.s.name === "FUMBLE_KEPT")).toBe(false);
  });
  it("the whistle equals the hook-off build's (raw ms)", LONG, () => clean("lengthened", all().flatMap(({ s, r, on, off }) => (Math.abs(rawWhistle(on) - rawWhistle(off)) > 1e-6 ? [`${s.name}${r === undefined ? " (no ratings)" : ""}: ${(rawWhistle(on) - rawWhistle(off)).toFixed(0)} raw ms longer`] : [])), all().length, 6));
  it("from D to the whistle the named tackler stays at or under 1.15 x his own top, with no demanded leg", LONG, () => clean("over", all().flatMap(({ s, on }) => tmC1(s.name, on, CAP.top, s.ev)), all().length, 6));
  it("can fail: such a play lengthened by a key, or his leg squeezed, is caught; and he is not asked to be at the ball", LONG, () => {
    const x = all()[0] as ReturnType<typeof all>[number];
    expect(Math.abs(rawWhistle({ ...x.on, liveEnd: x.on.liveEnd + 25 }) - rawWhistle(x.off))).toBeGreaterThan(1e-6);
    const m = tacklerOf(x.on) as TLMark;
    const D = departOf(m);
    const t0 = D + 0.7 * (x.on.liveEnd - D);
    const sq = { ...x.on, marks: x.on.marks.map((y) => (y !== m ? y : { ...y, keys: y.keys.map((k) => (k.t <= D || k.t >= x.on.liveEnd ? k : { ...k, t: t0 + ((k.t - D) / (x.on.liveEnd - D)) * (x.on.liveEnd - t0) })) })) };
    expect(reach(sq, markOf(sq, m.playerId), D, false).n1 > CAP.top || reach(x.on, m, D, false).n1 < 0.3).toBe(true);
    expect(atBall(x.s.name, x.on, x.s.ev).filter((b) => b.includes(m.slot))).toEqual([]);
  });
});

describe("TM-C8 and 2.5: clamped plays and pre-E frames", () => {
  it("the share clamped at live.maxMs rises by at most 1 point", LONG, () => {
    const ps = PAIRED().slice(-tacklers(GAMES()).length);
    const cap = (f: (p: (typeof ps)[number]) => Timeline): number => ps.filter((p) => natOf(f(p).marks[0] as TLMark).k < 1 - 1e-9).length;
    const floor = (f: (p: (typeof ps)[number]) => Timeline): number => ps.filter((p) => natOf(f(p).marks[0] as TLMark).k > 1 + 1e-9).length;
    console.info(`TM-C8: of ${ps.length}: at the 14 s cap ${cap((p) => p.on)} on, ${cap((p) => p.off)} off; at the 1.8 s floor ${floor((p) => p.on)} on, ${floor((p) => p.off)} off`);
    expect((cap((p) => p.on) - cap((p) => p.off)) / ps.length).toBeLessThanOrEqual(0.01);
  });
  it("unclamped: every frame up to E equals the extension-off build's, all 22 marks and the ball", LONG, () => {
    const ps = PAIRED().filter((p) => unclamped(p.on) && unclamped(p.off));
    clean("moved before E", ps.flatMap((p) => { const g = firstOff(p.on, p.off, eventOf(p.on)); return g === null ? [] : [`${p.s.name}: ${g}`]; }), ps.length, 150);
  });
  it("unclamped: frames up to E are today's (the frozen plays, no hook needed), no ratings and the table (but for the rated tackler)", LONG, () => {
    const bad: string[] = [];
    let n = 0;
    for (const p of frozen().plays)
      for (const [r, want] of [[undefined, p.preNone], [tableRatings(p.ev), p.preRated]] as const) {
        if (want === undefined) continue;
        const tl = build(p.ev, r);
        if (!unclamped(tl)) continue;
        n++;
        if (preHash(tl, r === undefined ? null : tl.tackler) !== want) bad.push(`${p.name}${r === undefined ? "" : " (rated)"}`);
      }
    clean("moved before E", bad, n, 50);
  });
});

// ---------------------------------------------------------------- TM-C9, TM-C12, TM-C13, TM-C18

describe("TM-C9: the tell (reported, not gated)", () => {
  it("who leaves before the catch", LONG, () => {
    const by = new Map<string, [number, number, number]>();
    for (const { tl, m, s } of tacklers(GAMES())) {
      const f = flightOf(tl);
      if (f === undefined) continue;
      const key = `${m.side === "O" ? "return tackler" : s.ev.offense.call}`;
      const row = by.get(key) ?? [0, 0, 0];
      row[0]++;
      if (departOf(m) < f.end) row[1]++;
      row[2] += tl.marks.filter((x) => x.side === "X" && x.position !== "DL" && x !== m && !tl.involved.includes(x.playerId) && (reactOf(x).pursueAt ?? Infinity) < f.end).length;
      by.set(key, row);
    }
    console.info(`TM-C9: ${[...by].map(([k, [n, e, o]]) => `${k} ${e} of ${n} leave before the catch, ${o} other defenders have`).join("; ")}`);
    expect(by.size).toBeGreaterThan(2);
  });
});

describe("TM-C12: legacy, and every kick keeps today's keys", () => {
  const differs = (p: FrozenPlay): string[] => {
    const now = digestPlay(p.ev);
    return [...(now.none !== p.none ? [`${p.name}, no ratings`] : []), ...(p.cls !== "noTackler" && now.rated !== p.rated ? [`${p.name}, rated`] : [])];
  };
  it("every kick, no ratings and rated, is key for key what it was before step 5 (a fixed sample of frozen events)", LONG, () => {
    const ps = frozen().plays.filter((p) => p.cls === "kick");
    clean("kicks", ps.flatMap(differs), ps.length, 60);
  });
  it("every scrimmage play with no tackler (no ratings), and every kneel, spike and no play (both), too", LONG, () => {
    const ps = frozen().plays.filter((p) => p.cls === "noTackler" || p.cls === "dead");
    clean("no tackler", ps.flatMap(differs), ps.length, 100);
  });
});

describe("TM-C13: not thrown off the ball", () => {
  // Runs: E is the read, so PR-C7's own window (player-reactions.spec, with its three held plays) covers them.
  it("a second window around E, on passes: no tackler within 3.5 yd of the ball moves away from it faster than his own top", LONG, () => {
    const t = tacklers(GAMES()).filter(({ s, tl }) => s.ev.play.kind === "pass" && flightOf(tl) !== undefined);
    const out = t.map(({ s, tl, m }) => ({ who: `${s.name} ${m.slot}`, a: awayShare(tl, m, eventOf(tl)) }));
    clean("thrown", out.filter((x) => x.a.share > 1).map((x) => `${x.who}: ${x.a.share.toFixed(3)} x his top ${x.a.t.toFixed(0)} ms after E`), out.length, 100);
  });
});

describe("TM-C18 (TM9): off the catch point until the ball is there", () => {
  it("on every completion and interception the tackler is at least 2.5 yd from it from D to the arrival, unless he was inside at D (listed)", LONG, () => {
    const rs = tacklers([...FIX_NONE(), ...FIX_RATED(), ...GAMES(), ...GAMES_NONE()]).map(({ s, tl }) => ({ s, c: catchCrowd(s.name, tl) })).filter((x) => x.c.read);
    console.info(`TM-C18: ${rs.length} read; inside 2.5 yd at D: ${rs.filter((x) => x.c.listed).map((x) => x.s.name).join("; ")}`);
    clean("crowds", rs.flatMap((x) => x.c.bad), rs.length, 40);
  });
});

// ---------------------------------------------------------------- the checks can fail

describe("sensitivity: each check catches its own defect (and passes the same play without it)", () => {
  const withKeys = (tl: Timeline, id: string, f: (k: Key) => Key | null, nat: Record<string, unknown> = {}): Timeline => ({ ...tl, marks: tl.marks.map((m) => (m.playerId !== id ? m : { ...m, keys: m.keys.flatMap((k) => { const n = f(k); return n === null ? [] : [n]; }), nat: { ...natOf(m), ...nat } as NonNullable<TLMark["nat"]> })) });
  /** A play that is clean on every check as drawn (there is one on any tree), departing well before the whistle. */
  const good = cache((): Drawn & { m: TLMark } => {
    for (const { s, tl, m } of tacklers([...FIX_RATED(), ...GAMES()])) if (isPlain(m) && unclamped(tl) && tl.liveEnd - departOf(m) > 800 && tmC1(s.name, tl).length === 0 && reach(tl, m).n1 > 0.5) return { s, tl, m };
    throw new Error("no clean tackler play");
  });
  const fit = (tl: Timeline, m: TLMark, share: number): Timeline => {
    // He stands at D until `share` of the leg has gone, then runs all of it.
    const D = departOf(m);
    const t0 = D + share * (tl.liveEnd - D);
    return withKeys(tl, m.playerId, (k) => (k.t <= D ? k : k.t >= tl.liveEnd ? k : { ...k, t: t0 + ((k.t - D) / (tl.liveEnd - D)) * (tl.liveEnd - t0) }));
  };
  it("TM-C1: a leg squeezed into its last 40% is over 1.15, and a demanded leg is named", () => {
    const { tl, m } = good();
    expect(tmC1("good", tl)).toEqual([]);
    expect(tmC1("squeezed", fit(tl, m, 0.6)).length).toBeGreaterThan(0);
    expect(tmC1("demanded", withKeys(tl, m.playerId, (k) => k, { demanded: [{ t0: departOf(m), t1: tl.liveEnd, mean: 20 }] }))[0]).toMatch(/anchor-demanded/);
  });
  it("TM-C1: a departure past the whistle with ground left to cover is a teleport", () => {
    const { tl, m } = good();
    const late = withKeys(tl, m.playerId, (k) => (k.t >= tl.liveEnd ? { ...k, x: k.x + 5 } : k), { react: { ...reactOf(m), pursueAt: tl.liveEnd + 100 } });
    expect(tmC1("late", late).length).toBeGreaterThan(0);
  });
  it("60 Hz: one key that jumps 1 yd shows in a frame", () => {
    const { tl, m } = good();
    expect(reach(tl, m).frame).toBeLessThanOrEqual(CAP.ceiling);
    const t = m.keys.find((k) => k.t > departOf(m) + 200)?.t;
    const j = withKeys(tl, m.playerId, (k) => (k.t === t ? { ...k, x: k.x + 1 } : k));
    expect(reach(j, markOf(j, m.playerId)).frame).toBeGreaterThan(CAP.ceiling);
  });
  it("N1-cap: a demanded leg squeezed to 40% is over 1.5 x", () => {
    const { tl, m } = good();
    const d = { demanded: [{ t0: departOf(m), t1: tl.liveEnd, mean: 20 }] };
    expect(n1Cap("good", withKeys(tl, m.playerId, (k) => k, d))).toEqual([]);
    expect(n1Cap("bad", withKeys(fit(tl, m, 0.75), m.playerId, (k) => k, d)).length).toBeGreaterThan(0);
  });
  it("at the ball: a tackler 0.1 yd short, or a ball moved, is caught", () => {
    const { tl, m } = good();
    expect(atBall("good", tl)).toEqual([]);
    expect(atBall("short", withKeys(tl, m.playerId, (k) => ({ ...k, x: k.x + 0.1 }))).length).toBe(1);
  });
  it("TM-C2: a delay counted from the catch, an early departure, and an unrated delay are caught", () => {
    const { s, tl, m } = good();
    const E = eventOf(tl);
    const r = reactOf(m);
    const set = (react: Record<string, unknown>): Timeline => withKeys(tl, m.playerId, (k) => k, { react: { ...r, ...react } });
    const no = (): boolean => false;
    expect(tmC2(s, set({ readMs: 300, delayMs: 300, pursueAt: E + 300 }), true, no).bad).toEqual([]);
    expect(tmC2(s, set({ readMs: 300, delayMs: 300, pursueAt: E + 900 }), true, no).bad.length).toBe(1);
    expect(tmC2(s, set({ readMs: 300, delayMs: 200, pursueAt: E + 200 }), true, no).bad.length).toBe(1);
    // The ring excuses early, never late.
    expect(tmC2(s, set({ readMs: 300, delayMs: 200, pursueAt: E + 200 }), true, () => true).ring).toBe(true);
    expect(tmC2(s, set({ readMs: 300, delayMs: 400, pursueAt: E + 400 }), true, () => true).bad.length).toBe(1);
    expect(tmC2(s, set({ readMs: 300, delayMs: 10, pursueAt: E + 10 }), false, no).bad.length).toBe(1);
  });
  it("TM-C4: one mark nudged 1e-6 yd before E, or the ball, is caught", () => {
    const { tl } = good();
    const x = tl.marks.find((m) => m.side === "X") as TLMark;
    const E = eventOf(tl);
    expect(firstOff(tl, tl, E)).toBeNull();
    expect(firstOff(tl, withKeys(tl, x.playerId, (k) => (k.t > tl.snapAt && k.t < E ? { ...k, x: k.x + 1e-6 } : k)), E)).toMatch(/differs/);
    expect(firstOff(tl, { ...tl, ball: tl.ball.map((k) => ({ ...k, y: k.y + 1e-6 })) }, E)).toMatch(/ball/);
  });
  it("TM-C6: a moved dead spot, throw or catch is caught", () => {
    const { tl } = good();
    expect(placesMoved("same", { on: tl, off: tl })).toEqual([]);
    expect(placesMoved("ball", { on: tl, off: { ...tl, ball: tl.ball.map((k) => ({ ...k, x: k.x + 0.01 })) } }).length).toBeGreaterThan(0);
    const c = tacklers(FIX_RATED()).find((x) => flightOf(x.tl) !== undefined && unclamped(x.tl)) as Drawn;
    expect(placesMoved("throw", { on: c.tl, off: { ...c.tl, paths: c.tl.paths.map((p) => (p.kind === "ball" ? { ...p, start: p.start + 5, end: p.end + 5 } : p)) } }).length).toBe(2);
  });
  it("TM-C7: a shorter whistle, a needless 60 ms and a faster carrier are caught", () => {
    const { tl } = good();
    const longer = { ...tl, liveEnd: tl.liveEnd + 60 };
    const same = whistleAndCarrier("same", { on: tl, off: tl });
    expect([same.shorter, same.needless, same.faster]).toEqual([[], [], []]);
    expect(whistleAndCarrier("shorter", { on: tl, off: longer }).shorter.length).toBe(1);
    expect(whistleAndCarrier("needless", { on: longer, off: tl }).needless.length).toBe(1);
    const c = carrierPeak(tl) as number;
    const fast = withKeys(tl, tl.holder as string, (k) => ({ ...k, x: k.x * 1.2, y: k.y * 1.2 }));
    expect(c).toBeGreaterThan(1);
    expect(whistleAndCarrier("faster", { on: fast, off: tl }).faster.length).toBe(1);
    expect(whistleAndCarrier("faster", { on: fast, off: tl }).fasterRaw.length).toBe(1);
    // Raw-aligned: the same carry retimed 10% quicker on the raw clock is caught, and the same carry
    // drawn at another k (keys and whistle stretched together) is not.
    const t0 = carryFrom(tl);
    const quick = { ...withKeys(tl, tl.holder as string, (k) => (k.t <= t0 ? k : { ...k, t: t0 + (k.t - t0) * 0.9 })), liveEnd: t0 + (tl.liveEnd - t0) * 0.9 };
    expect(whistleAndCarrier("quick", { on: quick, off: tl }).fasterRaw.length).toBe(1);
    const stretch = (x: Timeline, f: number): Timeline => ({ ...x, liveEnd: x.snapAt + (x.liveEnd - x.snapAt) * f, marks: x.marks.map((m) => ({ ...m, keys: m.keys.map((k) => ({ ...k, t: x.snapAt + (k.t - x.snapAt) * f })), nat: { ...natOf(m), k: natOf(m).k * f } as NonNullable<TLMark["nat"]> })), paths: x.paths.map((q) => ({ ...q, start: x.snapAt + (q.start - x.snapAt) * f, end: x.snapAt + (q.end - x.snapAt) * f })), read: x.snapAt + (x.read - x.snapAt) * f });
    expect(whistleAndCarrier("stretched", { on: stretch(tl, 1.4), off: tl }).fasterRaw).toEqual([]);
  });
  it("the path check: a carry retimed over the same points passes at every pace, a 0.2 yd bow or a shorter line does not", () => {
    const { s } = good();
    const tl = build(s.ev, s.ratings, motion, { natural: false });
    const ks = markOf(tl, tl.holder as string).keys;
    const t0 = eventOf(tl);
    for (const pace of [1.15, 1.6, 2.5]) {
      const g = lineGap(ks, tl.liveEnd, ks.map((k) => (k.t <= t0 ? k : { ...k, t: t0 + (k.t - t0) * pace })), t0 + (tl.liveEnd - t0) * pace, tl.snapAt);
      expect(g.gap).toBeLessThan(LINE_TOL);
      expect(g.len).toBeLessThan(2 * LINE_TOL);
    }
    expect(lineGap(ks, tl.liveEnd, ks.map((k) => (k.t > t0 + 200 ? { ...k, x: k.x + 0.2 } : k)), tl.liveEnd, tl.snapAt).gap).toBeGreaterThan(LINE_TOL);
    expect(lineGap(ks, tl.liveEnd, ks, t0 + (tl.liveEnd - t0) * 0.8, tl.snapAt).len).toBeGreaterThan(2 * LINE_TOL);
  });
  it("TM-C12 and the pre-E hash: one kick key or one pre-E key moved 0.001 yd is another digest", () => {
    const p = frozen().plays.find((x) => x.cls === "tackler" && x.preNone !== undefined) as FrozenPlay;
    const tl = build(p.ev);
    const x = tl.marks.find((m) => m.side === "X") as TLMark;
    expect(preHash(withKeys(tl, x.playerId, (k) => (k.t < eventOf(tl) ? { ...k, x: k.x + 0.001 } : k)), null)).not.toBe(preHash(tl, null));
    const kick = frozen().plays.find((x2) => x2.cls === "kick") as FrozenPlay;
    expect(digestPlay({ ...kick.ev, before: { ...kick.ev.before, spot: kick.ev.before.spot - 1 } }).none).not.toBe(kick.none);
  });
  it("TM-C13: a 0.3 yd shove off the ball in one 12.5 ms step is caught", () => {
    const { tl, m } = good();
    const E = eventOf(tl);
    const ball = at(tl.ball, E + 100);
    const keys = [{ t: E, x: ball.x + 2, y: ball.y }, { t: E + 100, x: ball.x + 2, y: ball.y }, { t: E + 112.5, x: ball.x + 2.3, y: ball.y }];
    expect(awayShare(tl, { ...m, keys }, E).share).toBeGreaterThan(1);
  });
  it("TM-C18: a tackler drawn at the catch point while the ball is in the air is caught", () => {
    const c = tacklers([...FIX_RATED(), ...GAMES()]).find((x) => isPlain(x.m) && flightOf(x.tl) !== undefined && dist(at(x.m.keys, eventOf(x.tl)), flightOf(x.tl)?.points.at(-1) as Key) > 8) as { tl: Timeline; m: TLMark; s: Sample };
    const f = flightOf(c.tl) as NonNullable<ReturnType<typeof flightOf>>;
    const C = f.points.at(-1) as Key;
    const early = withKeys(c.tl, c.m.playerId, (k) => (k.t > f.start && k.t < f.end ? { ...k, x: C.x, y: C.y } : k), { react: { ...reactOf(c.m), pursueAt: f.start } });
    expect(catchCrowd("early", early).bad.length).toBe(1);
  });
  it("the hook finder: missing and ambiguous say so, a boolean's off side is read from its name", () => {
    const src = (fields: string): string => `export interface TimelineCtx {\n${fields}\n}`;
    expect(findHook(src("  /** Test hook (R-C20): the miss. */\n  readonly forceMiss?: MissKind;"))).toMatch(/missing/);
    expect(findHook(src("  /** Test hook: no whistle extension. */\n  readonly noExtend?: boolean;"))).toMatchObject({ off: { noExtend: true } });
    expect(findHook(src("  /** Test hook: false keeps the old whistle. */\n  readonly extendWhistle?: boolean;"))).toMatchObject({ off: { extendWhistle: false } });
    expect(findHook(src('  /** Test hook: the whistle. */\n  readonly w?: "planned" | number;'))).toMatchObject({ off: { w: "planned" }, number: true });
    expect(findHook(src("  /** Test hook: whistle. */\n  readonly a?: boolean;\n  /** Test hook: whistle. */\n  readonly b?: boolean;"))).toMatch(/ambiguous/);
  });
  it("the samples hold what they claim: every kind of scrimmage tackler, own legs, a sacker who tackles", () => {
    const kinds = new Set(tacklers(FIX_NONE()).map(({ s }) => s.ev.play.kind));
    for (const k of ["run", "pass", "scramble", "twoPoint", "sack"]) expect(kinds).toContain(k);
    expect(FIX_NONE().some(({ tl }) => { const m = tacklerOf(tl); return m !== undefined && isSacker(m); })).toBe(true);
    expect(tacklers(FIX_NONE()).some(({ m }) => !isPlain(m))).toBe(true);
    expect(FIX.every((s) => isScrimmage(s.ev))).toBe(true);
    expect(ctxOf().motion).toBe(motion);
    expect(topOf(good().m)).toBeGreaterThan(0);
  });
});
