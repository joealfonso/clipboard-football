// SR12 (docs/specs/m2-sideline-run.md): R-C15, timeline() at 20 ms or less (median), still holds on
// the out-of-bounds completions, where the catch chooser runs. A wall-clock measure, so it is here
// and not in packages/app/test: a loaded machine can fail it (the spec's prototype: median 12 to 18
// ms on a loaded machine). Seeds 71 to 82, each play drawn once to warm up and then three times, the
// median of the three per play, the median of those over the plays, with and without ratings.
// Report-only on CI, asserted everywhere else (packages/app/test/timing-budget.ts; Joseph, 2026-12-25).
//
//   ./node_modules/.bin/vitest run --config vitest.heavy.config.ts test/game/sideline-run.heavy.test.ts --silent=false

import { describe, expect, it } from "vitest";
import { buildV, games, isOob, clsOf, VARIANTS } from "../../packages/app/test/sideline-run.checks";
import { timingBudget } from "../../packages/app/test/timing-budget";

const median = (a: readonly number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 === 1 ? (s[(s.length - 1) / 2] as number) : ((s[s.length / 2 - 1] as number) + (s[s.length / 2] as number)) / 2;
};

describe("SR12: timeline() median at most 20 ms on out-of-bounds completions", () => {
  for (const v of VARIANTS) {
    it(`${v}`, { timeout: 600_000 }, () => {
      const times: number[] = [];
      for (const g of games())
        for (const ev of g.events) {
          if (!isOob(ev) || ev.play.kind !== "pass") continue;
          const warm = buildV(ev, g, v);
          if (clsOf(ev, warm) !== "completion") continue;
          const own: number[] = [];
          for (let k = 0; k < 3; k++) {
            const a = performance.now();
            buildV(ev, g, v);
            own.push(performance.now() - a);
          }
          times.push(median(own));
        }
      const m = median(times);
      console.info(`[sideline-run] SR12 ${v}: ${times.length} out-of-bounds completions, timeline() median ${m.toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`);
      expect(times.length).toBe(76);
      timingBudget(`sideline-run SR12 ${v}`, { median: m }, 20);
    });
  }
});
