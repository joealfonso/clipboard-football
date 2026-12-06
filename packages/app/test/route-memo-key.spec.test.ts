// runRoute's memo (motion.ts, c41b407: its key is built by keyOf instead of JSON.stringify with a number
// replacer). Stated behavior: the memo lives for one withRouteMemo call (timeline() runs inside one) and is
// keyed by every input, each number exactly (-0, NaN and the infinities kept apart), so a hit is the answer
// runRoute gives. Written by test-writer from that statement, not the code.
//
// Readings (test constants):
// - The answer runRoute gives: its result outside any withRouteMemo call (no memo).
// - A pair of inputs "told apart": two calls whose unmemoized answers differ (each case checks that they do,
//   so a case can't pass because the inputs are equivalent). Inside one memo scope, each gets its own answer,
//   in either order of the calls. Equality is toEqual, which tells -0 from 0.
// - Inputs the JSON replacer kept apart and keyOf must too: -0 and 0 (a waypoint, the start time), numbers
//   one ulp apart, NaN and the infinities, a field absent and one set to false, and a nested number.

import { describe, expect, it } from "vitest";
import { runRoute, withRouteMemo, type RouteWp, type RunOpts, type RunOut } from "../src/ui/motion";
import { motion } from "./player-reactions.checks";

const START = { x: 0, y: 0 };
const OPTS: RunOpts = { top: 10.5, pace: 0.9, endPace: 0, accelMs: 650, decelMs: 350, keyMs: 25, fillet: motion.fillet, pause: motion.sit, smoothMs: 100 };
const wp = (x: number, y: number, extra: Partial<RouteWp> = {}): RouteWp => ({ p: { x, y }, pauseMs: 0, pace: 1, ...extra });
const ROUTE: readonly RouteWp[] = [wp(5, 10), wp(8, 14)];
/** A route with a break, so a wp's `sharp` is read. */
const BEND = (sharp?: boolean): RouteWp[] => [wp(0, 10, sharp === undefined ? {} : { sharp }), wp(8, 10), wp(8, 4)];

type Call = readonly [typeof START, readonly RouteWp[], number, RunOpts];
const call = (over: { start?: typeof START; wps?: readonly RouteWp[]; t0?: number; opts?: Partial<RunOpts> } = {}): Call => [over.start ?? START, over.wps ?? ROUTE, over.t0 ?? 0, { ...OPTS, ...over.opts }];
const run = (c: Call): RunOut => runRoute(...c);

interface Case {
  readonly name: string;
  readonly a: Call;
  readonly b: Call;
}
const CASES: readonly Case[] = [
  { name: "a waypoint's x, -0 and 0", a: call({ wps: [wp(-0, 10)] }), b: call({ wps: [wp(0, 10)] }) },
  { name: "a waypoint's y, -0 and 0", a: call({ wps: [wp(5, -0)] }), b: call({ wps: [wp(5, 0)] }) },
  { name: "the start time, -0 and 0", a: call({ t0: -0 }), b: call({ t0: 0 }) },
  { name: "a waypoint's y, one ulp apart", a: call({ wps: [wp(5, 10)] }), b: call({ wps: [wp(5, 10.000000000000002)] }) },
  { name: "the top speed, one ulp apart", a: call(), b: call({ opts: { top: 10.500000000000002 } }) },
  { name: "the top speed, NaN and Infinity", a: call({ opts: { top: NaN } }), b: call({ opts: { top: Infinity } }) },
  { name: "the top speed, NaN and a number", a: call({ opts: { top: NaN } }), b: call() },
  { name: "the start speed, 3 and absent", a: call({ opts: { startSpeed: 3 } }), b: call() },
  { name: "smoothMs, 0 and 100", a: call({ opts: { smoothMs: 0 } }), b: call() },
  { name: "a waypoint's sharp, false and absent", a: call({ wps: BEND(false) }), b: call({ wps: BEND() }) },
  { name: "a waypoint's sharp, true and false", a: call({ wps: BEND(true) }), b: call({ wps: BEND(false) }) },
  { name: "the fillet, one number a hundredth apart", a: call(), b: call({ opts: { fillet: { ...motion.fillet, roundRadius: motion.fillet.roundRadius + 0.01 } } }) },
  { name: "the fillet, sharpRadius at a larger value", a: call({ wps: BEND() }), b: call({ wps: BEND(), opts: { fillet: { ...motion.fillet, sharpRadius: 1.5, roundRadius: 3 } } }) },
  { name: "the pause pace, one number apart", a: call({ wps: [wp(5, 10, { pauseMs: 400 }), wp(8, 14)] }), b: call({ wps: [wp(5, 10, { pauseMs: 400 }), wp(8, 14)], opts: { pause: { ...motion.sit, pace: 0.5 } } }) },
  { name: "the route's waypoints in the other order", a: call({ wps: [wp(5, 10), wp(8, 14)] }), b: call({ wps: [wp(8, 14), wp(5, 10)] }) },
  { name: "an x of 1 and a y of 12, against an x of 11 and a y of 2 (digits that run together)", a: call({ wps: [wp(1, 12)] }), b: call({ wps: [wp(11, 2)] }) },
  { name: "a pace of 1 and 0.9 on the leg", a: call({ wps: [wp(5, 10, { pace: 1 })] }), b: call({ wps: [wp(5, 10, { pace: 0.9 })] }) },
];

describe("runRoute's memo keys every input exactly", () => {
  for (const c of CASES) {
    it(`${c.name}: each call gets its own answer in one memo scope, in either order`, () => {
      const fa = run(c.a);
      const fb = run(c.b);
      // The case discriminates: the unmemoized answers are not the same.
      expect(fb, "the two inputs have one answer, so the case proves nothing").not.toEqual(fa);
      const [ab, ba] = [
        withRouteMemo(() => [run(c.a), run(c.b)] as const),
        withRouteMemo(() => {
          const y = run(c.b);
          return [run(c.a), y] as const;
        }),
      ];
      expect(ab[0]).toEqual(fa);
      expect(ab[1]).toEqual(fb);
      expect(ba[0]).toEqual(fa);
      expect(ba[1]).toEqual(fb);
    });
  }

  it("an input listed twice in one scope is answered from the memo, and equals the unmemoized answer", () => {
    const fresh = run(call());
    withRouteMemo(() => {
      const first = run(call());
      expect(first).toEqual(fresh);
      expect(run(call()), "the memo's hit").toBe(first);
      // Equal numbers and equal structure, built apart.
      expect(run(call({ wps: [wp(5, 10), wp(8, 14)], opts: { fillet: { ...motion.fillet } } }))).toBe(first);
    });
  });

  it("-0 and 0 are two entries, and each call's -0 survives into its answer", () => {
    const [negative, positive] = [call({ t0: -0 }), call({ t0: 0 })];
    const out = withRouteMemo(() => ({ n: run(negative), p: run(positive), n2: run(negative), p2: run(positive) }));
    expect(out.n).not.toBe(out.p);
    expect(out.n2).toBe(out.n);
    expect(out.p2).toBe(out.p);
    expect(out.n).toEqual(run(negative));
    expect(out.p).toEqual(run(positive));
  });

  it("nothing is kept between scopes, and outside a scope every call is its own", () => {
    const a = withRouteMemo(() => run(call()));
    const b = withRouteMemo(() => run(call()));
    expect(b).not.toBe(a);
    expect(b).toEqual(a);
    expect(run(call())).not.toBe(run(call()));
    expect(run(call())).toEqual(a);
  });

  it("a scope that throws leaves no memo behind", () => {
    let inside: RunOut | undefined;
    expect(() =>
      withRouteMemo(() => {
        inside = run(call());
        throw new Error("boom");
      }),
    ).toThrow("boom");
    const after = run(call());
    expect(after).not.toBe(inside);
    expect(after).toEqual(inside);
    // And the next scope starts empty.
    expect(withRouteMemo(() => run(call()))).not.toBe(inside);
  });

  it("scopes nested share one memo, and the outer scope's end clears it", () => {
    let outer: RunOut | undefined;
    withRouteMemo(() => {
      outer = run(call());
      withRouteMemo(() => expect(run(call())).toBe(outer));
      expect(run(call()), "the inner scope's end must not clear the outer memo").toBe(outer);
    });
    expect(run(call())).not.toBe(outer);
  });
});
