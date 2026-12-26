// F2 in full (docs/specs/m3-recommendations.md milestone F): 200 seeds through the real worker module,
// each played once without advice and once with `recommend` sent before every answer, from the same
// answer log. The game record and every other message must be byte for byte the same, and the session's
// generator the same before and after each `recommend` (worker-harness.ts throws if not). Ten franchise
// games too, compared by the whole save. The short version is packages/app/test/recommend-worker.test.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { openFranchise, playFranchise, playQuick, startWorker, type Run, type TestWorker } from "../../packages/app/test/worker-harness";

const SEEDS = 200;
const PER_TEST = 25;
const FRANCHISE_GAMES = 10;

let w: TestWorker;
/** Advice that fails is dropped with a warning, so a warning is a failure here. */
const warned = vi.spyOn(console, "warn");
beforeAll(async () => {
  w = await startWorker();
});

function same(plain: Run, advised: Run, what: string): void {
  expect(advised.asked, what).toBe(plain.log.length);
  expect(advised.advised, what).toBeGreaterThan(0);
  expect(advised.record === plain.record, `${what}: the record`).toBe(true);
  expect(advised.stream, `${what}: the messages`).toBe(plain.stream);
}

describe("F2: advice changes nothing", () => {
  let [games, asked, advised] = [0, 0, 0];
  it.each(Array.from({ length: SEEDS / PER_TEST }, (_, i) => i * PER_TEST + 1))(`${PER_TEST} seeds from %i`, (from) => {
    for (let seed = from; seed < from + PER_TEST; seed++) {
      const human = seed % 2 === 0 ? "away" : "home";
      const plain = playQuick(w, seed, human, null, false);
      const run = playQuick(w, seed, human, plain.log, true);
      same(plain, run, `seed ${seed}`);
      games++;
      asked += run.asked;
      advised += run.advised;
    }
    expect(warned.mock.calls).toEqual([]);
  });

  it("covered every seed", () => {
    console.log(`${games} games, ${asked} requests asked about, ${advised} with advice`);
    expect(games).toBe(SEEDS);
  });

  it(`${FRANCHISE_GAMES} franchise games`, () => {
    let state = openFranchise(w, 9);
    for (let week = 1; week <= FRANCHISE_GAMES; week++) {
      const load = (): void => expect(w.franchise({ op: "load", save: state }).op).toBe("opened");
      const plain = playFranchise(w, null, week, false);
      load();
      const run = playFranchise(w, plain.log, week, true);
      same(plain, run, `game ${week}`);
      const sim = w.franchise({ op: "simWeek", includeUser: true });
      if (sim.op !== "sim" || sim.failed !== null) throw new Error(JSON.stringify(sim).slice(0, 300));
      // A bye week has no game for the user.
      while (sim.view.userGame === null && week < FRANCHISE_GAMES) {
        const next = w.franchise({ op: "simWeek", includeUser: true });
        if (next.op !== "sim") throw new Error(next.op);
        if (next.view.userGame !== null) break;
      }
      const saved = w.franchise({ op: "save" });
      if (saved.op !== "saved") throw new Error(saved.op);
      state = saved.save;
    }
    expect(warned.mock.calls).toEqual([]);
  });
});
