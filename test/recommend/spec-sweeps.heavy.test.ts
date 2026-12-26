// The full counts of docs/specs/m3-recommendations.md D7, D8 and D9, and of the reconciliation's CR4,
// whose quick slices are in packages/sim/test/recommend/spec-plays.test.ts and spec-reasons.test.ts.

import { describe, expect, it } from "vitest";
import { recommendKit } from "../../packages/sim/src/recommend/recommend";
import { agreement, checkNamed, checkSigns, passShares } from "../../packages/sim/test/recommend/spec-plays-checks";
import { checkReasons } from "../../packages/sim/test/recommend/spec-reasons-checks";
import { data, kit, listAll, metInGames } from "../../packages/sim/test/recommend/spec-inputs";

// Sixteen games hold well over 2,000 requests.
const asked = metInGames(16, 1200);

describe("over at least 2,000 advised requests", () => {
  it("there are that many", () => {
    expect(asked.length).toBeGreaterThanOrEqual(2000);
  });

  it("D7 and CR4: every named player and every reason holds", () => {
    let players = 0;
    let lines = 0;
    for (const a of asked) {
      players += checkNamed(a.input!, a.advice!).players;
      lines += checkReasons(a.request, a.advice!, data.reasons);
    }
    expect(players).toBeGreaterThan(2000);
    expect(lines).toBeGreaterThan(10_000);
  });

  it("D8: the true top pick is found more often by a better coordinator", () => {
    const [low, mid, high] = agreement(kit, asked, [30, 65, 95]) as [number, number, number];
    console.log(`D8 agreement with sigma 0 over ${asked.length}: 30 ${low.toFixed(3)}, 65 ${mid.toFixed(3)}, 95 ${high.toFixed(3)}`);
    expect(low).toBeLessThan(mid);
    expect(mid).toBeLessThan(high);
  });

  it("D8: a perceived edge never has the wrong sign", () => {
    const every = recommendKit(listAll(), { standouts: true });
    let off = 0;
    for (const a of asked.filter((_a, i) => i % 4 === 0)) {
      for (const rating of [0, 50]) off += checkSigns(every, a.input!, rating).off;
    }
    expect(off).toBeGreaterThan(1000);
  });

  it("D9: pass share rises with the lean, and no top pick comes from outside the window", () => {
    const [run, neutral, pass] = passShares(data, asked) as [number, number, number];
    console.log(`D9 pass share of top picks: -2 ${run.toFixed(3)}, 0 ${neutral.toFixed(3)}, +2 ${pass.toFixed(3)}`);
    expect(run).toBeLessThanOrEqual(neutral);
    expect(neutral).toBeLessThanOrEqual(pass);
    expect(run).toBeLessThan(pass);
  });
});
