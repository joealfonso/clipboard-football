// Live play spike: the portable arithmetic (math.ts) and the why line (why.ts). The root by Newton
// steps matches Math.sqrt to the last bits over the range the sim uses; tables are linear and flat
// past the ends; noise stays in [-1, 1); the why line binds only event fields and throws on a gap.

import { describe, expect, it } from "vitest";
import { decisiveEvent, len2, noise, renderWhy, sqrtN, tableAt, type LiveEvent } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { loadLiveData } from "./support";

describe("sqrtN", () => {
  it("is within 2 ulps of Math.sqrt from 1e-12 to 1e6, and exact on edge inputs", () => {
    let worst = 0;
    for (let e = -12; e <= 6; e += 0.01) {
      const v = 10 ** e;
      const rel = Math.abs(sqrtN(v) - Math.sqrt(v)) / Math.sqrt(v);
      worst = Math.max(worst, rel);
    }
    expect(worst).toBeLessThan(4.5e-16);
    expect(sqrtN(0)).toBe(0);
    expect(sqrtN(-4)).toBe(0);
    expect(sqrtN(Number.NaN)).toBe(0);
    expect(sqrtN(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
    expect(len2(3, 4)).toBe(5);
  });
});

describe("tableAt and noise", () => {
  it("interpolates linearly and holds past both ends", () => {
    const t = [[0, 1], [10, 3], [20, 2]] as const;
    expect([tableAt(t, -5), tableAt(t, 0), tableAt(t, 5), tableAt(t, 10), tableAt(t, 15), tableAt(t, 99)]).toEqual([1, 1, 2, 3, 2.5, 2]);
  });

  it("an Irwin-Hall term in [-1, 1), centred, from exactly `draws` uniforms", () => {
    const rng = Rng.fromSeed(1);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = noise(rng, 4);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(Math.abs(sum / 20000)).toBeLessThan(0.01);
    const a = Rng.fromSeed(2);
    const b = Rng.fromSeed(2);
    noise(a, 4);
    for (let i = 0; i < 4; i++) b.nextFloat();
    expect(a.getState()).toEqual(b.getState());
  });
});

describe("the why line", () => {
  const why = loadLiveData().why;
  const names = new Map([
    ["rb", "Rex Back"],
    ["lb", "Lou Backer"],
    ["qb", "Quinn Q"],
  ]);
  const ev = (type: LiveEvent["type"], progress: number, swing: number, other: string | null = null): LiveEvent => ({ type, tick: 10, carrier: "rb", other, progress, swing });

  it("names the decisive event's players and its gain, and nothing else", () => {
    expect(renderWhy(why, [ev("handoff", -4, 7, "qb"), ev("tackle", 3.4, 0, "lb")], 3, names)).toBe("Rex Back gained 3 yards before Lou Backer brought him down.");
    expect(renderWhy(why, [ev("tackle", -1, 0, "lb")], -1, names)).toBe("Lou Backer dropped Rex Back for a loss of 1 yard.");
    expect(renderWhy(why, [ev("tackle", 0.2, 0, "lb")], 0, names)).toBe("Lou Backer stopped Rex Back for no gain.");
  });

  it("ties go by the order in why.json: a safety on a tackle reads as the safety", () => {
    const evs = [ev("tackle", -101, 0, "lb"), ev("safety", -101, 0, "lb")];
    expect(decisiveEvent(why, evs)?.type).toBe("safety");
  });

  it("a play with no decisive event gets the plain line, which states only the gain", () => {
    expect(renderWhy(why, [ev("handoff", -4, 6, "qb"), ev("tickCap", 2, 0)], 2, names)).toBe("Gain of 2 yards.");
    expect(renderWhy(why, [], 0, names)).toBe("No gain.");
  });

  it("a slot with no value throws a typed error, never falls back", () => {
    expect(() => renderWhy(why, [ev("tackle", 3, 0, null)], 3, names)).toThrow(/badWhy/);
    expect(() => renderWhy(why, [ev("tackle", 3, 0, "nobody")], 3, names)).toThrow(/badWhy/);
  });
});
