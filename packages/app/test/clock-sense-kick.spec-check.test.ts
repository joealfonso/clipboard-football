// R4's end-of-half kick (docs/specs/m2-ai-coach-clock.md, last section, E2 and E3), written from the
// spec. The wrapped coach is a stub that always chose a kneel (or a named call), so every state the
// spec names can be asked whether or not the average coach would ever kneel there; the average coach
// itself is checked beside it.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseClockSense } from "../../shared/src/clock-sense-schema";
import type { Situation } from "../../shared/src/types";
import { offenseShares } from "../../sim/src/caller/offense";
import { withClockSense, type ClockSense, type ClockSenseChange } from "../../sim/src/loop/clock-sense";
import type { CoachPolicies, OffenseClock } from "../../sim/src/loop/coach";
import { averageCoachFor } from "../../sim/src/loop/league";
import { Rng } from "../../sim/src/rng";
import { loadFranchise } from "../../../scripts/franchise/data";
import { CLOCK_SENSE_FILE, loadClockSense } from "../../../scripts/game/clock-sense-layer";
import { DataError, loadData } from "../src/engine/data";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const data = prepared().data;
const average = averageCoachFor(data);
const sense = loadClockSense();
const DRAWS = 1000;

/** A Q2 snap in the state: `left` seconds in the half, `range` yards to the goal. */
const view = (left: number, range: number, o: Partial<Situation> = {}): Situation => ({
  phase: "scrimmage", down: 1, yardsToGo: Math.min(10, range), yardLine100: range, scoreDiff: 0, quarter: 2,
  secondsLeftInHalf: left, secondsLeftInGame: left + 1800, offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0, ...o,
});

/** A wrapped coach that always chose `call`, after taking `draws` numbers from the RNG. */
const chose = (call: string, draws = 0): CoachPolicies => ({
  ...average,
  offenseCall(_view, rng) {
    for (let i = 0; i < draws; i++) rng.nextUint32();
    return { call };
  },
});

interface Asked {
  readonly calls: ReadonlySet<string>;
  readonly changes: readonly ClockSenseChange[];
  /** True when every draw left the RNG exactly where the wrapped coach alone leaves it. */
  readonly noLayerDraws: boolean;
}

function ask(base: CoachPolicies, v: Situation, from: ClockSense = sense, draws = DRAWS, clock: OffenseClock | undefined = { clockRunning: true }): Asked {
  const changes: ClockSenseChange[] = [];
  const coach = withClockSense(base, data, from, (c) => changes.push(c));
  const calls = new Set<string>();
  let noLayerDraws = true;
  for (let seed = 1; seed <= draws; seed++) {
    const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
    calls.add(coach.offenseCall(v, a, clock).call);
    base.offenseCall(v, b, clock);
    noLayerDraws &&= a.getState().join() === b.getState().join();
  }
  return { calls, changes, noLayerDraws };
}

/** The kneel becomes a field goal on every draw, reported as R4, with no draw of the layer's own. */
function kicks(v: Situation, from: ClockSense = sense, draws = DRAWS): void {
  const label = JSON.stringify(v);
  const r = ask(chose("kneel"), v, from, draws);
  expect([...r.calls], label).toEqual(["fieldGoal"]);
  expect(r.changes, label).toHaveLength(draws);
  expect(new Set(r.changes.map((c) => `${c.rule} ${c.was} ${c.now}`)), label).toEqual(new Set(["R4 kneel fieldGoal"]));
  expect(r.noLayerDraws, label).toBe(true);
}

/** R4 as it was before the kick: the kneel is gone and the coach chose again. */
function choosesAgain(v: Situation, from: ClockSense = sense): Asked {
  const label = JSON.stringify(v);
  const r = ask(chose("kneel"), v, from);
  expect(r.calls.has("kneel"), label).toBe(false);
  // A fresh choice, not a forced kick: other calls come up, and the layer drew to make them.
  expect([...r.calls].some((c) => c !== "fieldGoal"), label).toBe(true);
  expect(r.noLayerDraws, label).toBe(false);
  expect(new Set(r.changes.map((c) => `${c.rule} ${c.was}`)), label).toEqual(new Set(["R4 kneel"]));
  expect(r.changes, label).toHaveLength(DRAWS);
  return r;
}

/** The kneel stands: nothing reported, nothing drawn. */
function kneels(v: Situation, from: ClockSense = sense): void {
  const label = JSON.stringify(v);
  const r = ask(chose("kneel"), v, from);
  expect([...r.calls], label).toEqual(["kneel"]);
  expect(r.changes, label).toEqual([]);
  expect(r.noLayerDraws, label).toBe(true);
}

interface R4Edit {
  readonly seconds?: number;
  readonly nearest?: number;
  readonly farthest?: number;
}

/** data/game/clock-sense.json with R4's numbers changed, validated like the real one. */
function edited(e: R4Edit): ClockSense {
  const raw = fileJson();
  const r4 = raw.rules.R4;
  if (e.seconds !== undefined) r4.kick.secondsLeftInHalf = { max: e.seconds };
  if (e.nearest !== undefined) r4.kick.yardLine100 = { min: e.nearest };
  if (e.farthest !== undefined) r4.state.yardLine100 = { max: e.farthest };
  return parseClockSense(raw);
}

interface RawFile {
  rules: { R4: { note: string; state: Record<string, unknown>; kick: Record<string, unknown> } } & Record<string, unknown>;
}
function fileJson(): RawFile {
  return JSON.parse(readFileSync(join(REPO, CLOCK_SENSE_FILE), "utf8")) as RawFile;
}

describe("E2: a kneel with 4 s or less, range 3 to 42, becomes a field goal", () => {
  for (const down of [1, 2, 3, 4]) {
    it(`down ${down}, 0 to 4 s, range 3 and 42, behind, tied and ahead`, () => {
      for (const left of [0, 1, 2, 3, 4]) for (const range of [3, 42]) for (const scoreDiff of [-17, -3, 0, 3, 17]) kicks(view(left, range, { down, scoreDiff }));
    });
  }

  it("between the edges, with timeouts or none, and with the clock stopped or not given", () => {
    for (const range of [4, 10, 11, 25, 41]) kicks(view(2, range));
    for (const offenseTimeouts of [0, 3]) kicks(view(2, 20, { offenseTimeouts, defenseTimeouts: 3 - offenseTimeouts }));
    for (const clock of [{ clockRunning: false }, undefined]) {
      const r = ask(chose("kneel"), view(2, 20), sense, DRAWS, clock);
      expect([...r.calls]).toEqual(["fieldGoal"]);
    }
  });

  it("whatever the wrapped coach drew before choosing the kneel, the layer adds no draw", () => {
    const r = ask(chose("kneel", 3), view(4, 42));
    expect([...r.calls]).toEqual(["fieldGoal"]);
    expect(r.noLayerDraws).toBe(true);
    // And with a coach that draws nothing, a fresh generator comes back untouched.
    const rng = Rng.fromSeed(7);
    expect(withClockSense(chose("kneel"), data, sense).offenseCall(view(4, 3), rng).call).toBe("fieldGoal");
    expect(rng.getState()).toEqual(Rng.fromSeed(7).getState());
  });

  it("the average coach's own kneels there are kicked, its other choices are left as they were", () => {
    const changes: ClockSenseChange[] = [];
    const coach = withClockSense(average, data, sense, (c) => changes.push(c));
    let kneelCount = 0;
    for (const down of [1, 2, 3, 4]) for (const left of [1, 4]) for (const range of [3, 20, 42]) for (const scoreDiff of [-3, 0, 3]) {
      const v = view(left, range, { down, scoreDiff });
      for (let seed = 1; seed <= 200; seed++) {
        const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
        const own = average.offenseCall(v, b, { clockRunning: true });
        const before = changes.length;
        const got = coach.offenseCall(v, a, { clockRunning: true });
        expect(a.getState()).toEqual(b.getState());
        if (own.call === "kneel") {
          kneelCount++;
          expect(got).toEqual({ call: "fieldGoal" });
          expect(changes.slice(before).map((c) => c.rule)).toEqual(["R4"]);
        } else {
          expect(got).toEqual(own);
          expect(changes).toHaveLength(before);
        }
      }
    }
    expect(kneelCount, "the average coach never knelt here, so this checked nothing").toBeGreaterThan(0);
  });
});

describe("E3: the neighbours keep today's behaviour", () => {
  it("5 s or more: no kneel, the coach chooses again", () => {
    for (const range of [3, 20, 42]) for (const left of [5, 6]) choosesAgain(view(left, range));
    choosesAgain(view(30, 20));
  });

  it("range 1 and 2 at 4 s or less: no kneel, another call", () => {
    for (const range of [1, 2]) for (const left of [0, 1, 4]) choosesAgain(view(left, range));
    for (const down of [2, 3, 4]) for (const scoreDiff of [-3, 3]) choosesAgain(view(1, 2, { down, scoreDiff }));
  });

  it("there the choice is the one the layer made before it had a kick", () => {
    // A kick that can never apply stands for the layer as it was.
    const before = edited({ nearest: 99 });
    for (const v of [view(5, 20), view(4, 1), view(4, 2), view(0, 2), view(20, 42)]) {
      const now = withClockSense(chose("kneel"), data, sense);
      const was = withClockSense(chose("kneel"), data, before);
      for (let seed = 1; seed <= DRAWS; seed++) {
        const [a, b] = [Rng.fromSeed(seed), Rng.fromSeed(seed)];
        expect(now.offenseCall(v, a, { clockRunning: true })).toEqual(was.offenseCall(v, b, { clockRunning: true }));
        expect(a.getState()).toEqual(b.getState());
      }
    }
  });

  it("range 43 and beyond: R4 doesn't apply and the kneel stands", () => {
    for (const range of [43, 44, 51, 70]) for (const left of [0, 4]) kneels(view(left, range));
  });

  it("outside the 2nd quarter: no R4 kick", () => {
    const at = (quarter: number, left: number, scoreDiff: number): Situation => view(left, 20, { quarter, scoreDiff, secondsLeftInGame: quarter >= 4 ? left : left + (4 - quarter) * 900 });
    for (const quarter of [1, 3]) for (const scoreDiff of [-3, 0, 3]) kneels(at(quarter, 4, scoreDiff));
    // Q4 and overtime, where R1 does not reach (ahead, or down 4 or more; R5 needs 4th down).
    for (const quarter of [4, 5]) for (const scoreDiff of [3, -4, -17]) kneels(at(quarter, 4, scoreDiff));
    kneels(at(4, 5, 0));
    kneels(at(4, 5, -3));
    kneels(at(5, 4, 0));
    // In R1's state the kick is R1's.
    for (const scoreDiff of [-3, 0]) {
      const r = ask(chose("kneel"), at(4, 4, scoreDiff));
      expect([...r.calls]).toEqual(["fieldGoal"]);
      expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set(["R1"]));
    }
  });

  it("a try is left alone", () => {
    kneels(view(0, 3, { phase: "try" }));
  });

  it("every other call the coach chose itself is left alone, with no draw", () => {
    const catalog = new Set<string>();
    for (const down of [1, 4]) for (const range of [2, 20, 45]) for (const left of [3, 900]) for (const l of offenseShares(view(left, range, { down }), data.engine.caller).leaves) catalog.add(l.call);
    catalog.delete("kneel");
    expect(catalog.size).toBeGreaterThan(5);
    expect(catalog).toContain("punt");
    expect(catalog).toContain("spike");
    for (const call of catalog) {
      for (const [left, range, down] of [[0, 3, 1], [4, 20, 1], [4, 42, 4], [1, 2, 3]] as const) {
        const r = ask(chose(call, 2), view(left, range, { down }), sense, 50);
        expect([...r.calls], call).toEqual([call]);
        expect(r.changes, call).toEqual([]);
        expect(r.noLayerDraws, call).toBe(true);
      }
    }
  });

  it("a make chance of zero means no kick, even where edited data lets R4 reach", () => {
    const wide = edited({ farthest: 80 });
    // The spec: the engine's make chance is above 0 at range 51 or closer.
    kicks(view(4, 51), wide);
    for (const range of [52, 60, 80]) {
      const r = ask(chose("kneel"), view(4, range), wide);
      expect(r.calls.has("kneel"), String(range)).toBe(false);
      expect(r.calls.has("fieldGoal"), String(range)).toBe(false);
      expect(new Set(r.changes.map((c) => c.rule))).toEqual(new Set(["R4"]));
    }
  });
});

describe("E3: the seconds and the nearest range come from the data file", () => {
  it("the file says 4 s and range 3, out to R4's 42", () => {
    const r4 = fileJson().rules.R4;
    expect(r4.kick).toEqual({ secondsLeftInHalf: { max: 4 }, yardLine100: { min: 3 } });
    expect(r4.state["yardLine100"]).toEqual({ max: 42 });
  });

  it("moving the seconds moves the edge both ways", () => {
    const longer = edited({ seconds: 9 });
    kicks(view(5, 20), longer);
    kicks(view(9, 20), longer);
    choosesAgain(view(10, 20), longer);
    const shorter = edited({ seconds: 1 });
    kicks(view(1, 20), shorter);
    choosesAgain(view(2, 20), shorter);
    choosesAgain(view(4, 20), shorter);
  });

  it("moving the nearest range moves the edge both ways", () => {
    const goalLine = edited({ nearest: 1 });
    kicks(view(4, 1), goalLine);
    kicks(view(4, 2), goalLine);
    const out = edited({ nearest: 10 });
    kicks(view(4, 10), out);
    choosesAgain(view(4, 9), out);
    choosesAgain(view(4, 3), out);
  });

  it("moving R4's farthest range moves the kick's far edge with it", () => {
    const near = edited({ farthest: 30 });
    kicks(view(4, 30), near);
    kneels(view(4, 31), near);
    kneels(view(4, 42), near);
  });
});

/** The file with R4 changed by `edit`, which the schema must reject. */
const BAD: readonly (readonly [string, (r4: RawFile["rules"]["R4"]) => void])[] = [
  ["no kick", (r4) => delete (r4 as { kick?: unknown }).kick],
  ["kick null", (r4) => ((r4 as { kick: unknown }).kick = null)],
  ["kick empty", (r4) => (r4.kick = {})],
  ["no seconds", (r4) => delete r4.kick["secondsLeftInHalf"]],
  ["no nearest range", (r4) => delete r4.kick["yardLine100"]],
  ["seconds without a max", (r4) => (r4.kick["secondsLeftInHalf"] = {})],
  ["seconds given as a min", (r4) => (r4.kick["secondsLeftInHalf"] = { min: 0 })],
  ["seconds a bare number", (r4) => (r4.kick["secondsLeftInHalf"] = 4)],
  ["seconds a string", (r4) => (r4.kick["secondsLeftInHalf"] = { max: "4" })],
  ["seconds a fraction", (r4) => (r4.kick["secondsLeftInHalf"] = { max: 4.5 })],
  ["seconds negative", (r4) => (r4.kick["secondsLeftInHalf"] = { max: -1 })],
  ["range without a min", (r4) => (r4.kick["yardLine100"] = {})],
  ["range given as a max", (r4) => (r4.kick["yardLine100"] = { max: 3 })],
  ["range zero", (r4) => (r4.kick["yardLine100"] = { min: 0 })],
  ["range past the field", (r4) => (r4.kick["yardLine100"] = { min: 100 })],
  ["a misspelt extra condition", (r4) => (r4.kick["secondsLeftInGame"] = { max: 4 })],
  ["kick moved into the state", (r4) => (r4.state["kick"] = r4.kick)],
];

describe("E3: a file without either number is rejected", () => {
  afterEach(() => vi.unstubAllGlobals());

  const bad = (edit: (r4: RawFile["rules"]["R4"]) => void): RawFile => {
    const raw = fileJson();
    edit(raw.rules.R4);
    return raw;
  };

  it("the real file passes all three loaders", async () => {
    expect(() => parseClockSense(fileJson())).not.toThrow();
    expect(loadFranchise({ clockSense: fileJson() }).clockSense).toEqual(sense);
  });

  it.each(BAD)("the schema and the franchise data refuse it: %s", (_name, edit) => {
    expect(() => parseClockSense(bad(edit))).toThrow();
    expect(() => loadFranchise({ clockSense: bad(edit) })).toThrow();
  });

  it("the script loader reads the file on disk and refuses it too", () => {
    const root = mkdtempSync(join(tmpdir(), "clock-sense-kick-"));
    try {
      mkdirSync(join(root, "data/game"), { recursive: true });
      const write = (v: unknown): void => writeFileSync(join(root, CLOCK_SENSE_FILE), JSON.stringify(v));
      write(edited({ seconds: 7 }));
      expect(loadClockSense(root).rules.R4.kick.secondsLeftInHalf).toEqual({ max: 7 });
      for (const [name, edit] of BAD) {
        write(bad(edit));
        expect(() => loadClockSense(root), name).toThrow();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("the app's load fails and names the file", async () => {
    for (const name of ["no kick", "no seconds", "no nearest range"]) {
      const body = JSON.stringify(bad((BAD.find(([n]) => n === name) as (typeof BAD)[number])[1]));
      vi.stubGlobal("fetch", (async (input: RequestInfo | URL) => {
        const url = String(input).split("?")[0] as string;
        const path = url.slice(url.lastIndexOf("/data/") + 1);
        return new Response(path === CLOCK_SENSE_FILE ? body : new Uint8Array(readFileSync(join(REPO, path))));
      }) as typeof fetch);
      const error = await loadData(() => {}).then(() => null, (e: unknown) => e);
      expect(error, name).toBeInstanceOf(DataError);
      expect(JSON.stringify([(error as DataError).message, error]), name).toContain(CLOCK_SENSE_FILE);
    }
  });
});
