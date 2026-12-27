// Live play spike, data (docs/specs/spike-live-play-sim.md; resolved question 1: data/live/*.json are
// version 0, spike only, zod in packages/shared). The files parse, agree with personnel.json, give
// every one of the 13 presets a front, and no two players start on top of each other.

import { describe, expect, expectTypeOf, it } from "vitest";
import { LiveDataError, parseLiveData, type ParsedLiveData } from "../../../shared/src/live-schema";
import { createAiController, createWorld, runLiveInsideRun, type Controller, type LiveData, type PlayerView } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { loadEngineData } from "../support/engine-data";
import { FORMATIONS, fixedInput, LIVE_FILES, loadLiveData, PRESETS, recordBits, team } from "./support";

const files = (): Record<keyof typeof LIVE_FILES, unknown> => ({ insideRun: readJson(LIVE_FILES.insideRun), alignments: readJson(LIVE_FILES.alignments), fronts: readJson(LIVE_FILES.fronts), why: readJson(LIVE_FILES.why) });
const personnel = loadEngineData().personnel;
type Obj = Record<string, unknown>;
/** The object at a path in parsed JSON. */
const dig = (root: unknown, ...path: string[]): Obj => path.reduce((o: Obj, k) => o[k] as Obj, root as Obj);

describe("data/live parses and agrees with personnel.json", () => {
  it("the zod output is the sim's LiveData type", () => {
    expectTypeOf<ParsedLiveData>().toExtend<LiveData>();
    expect(() => loadLiveData()).not.toThrow();
  });

  it("all 13 presets have a front and all 4 inside-run formations an alignment", () => {
    const d = loadLiveData();
    expect(PRESETS).toHaveLength(13);
    expect(Object.keys(d.fronts.presets).sort()).toEqual([...PRESETS].sort());
    expect([...d.insideRun.formations].sort()).toEqual([...FORMATIONS].sort());
    // Run Stuff and Goal Line put 8 or more in the box (spec, Alignment and front; edge cases).
    expect(d.fronts.presets["runStuff"]?.box).toBeGreaterThanOrEqual(8);
    expect(d.fronts.presets["goalLine"]?.box).toBeGreaterThanOrEqual(8);
  });

  it("rejects a missing front, a wrong box count, a slot personnel.json does not have and an unknown why slot", () => {
    const noFront = files();
    delete dig(noFront.fronts, "presets")["prevent"];
    expect(() => parseLiveData(noFront, personnel)).toThrow(/no front for preset prevent/);
    const badBox = files();
    dig(badBox.fronts, "presets", "runStuff")["box"] = 5;
    expect(() => parseLiveData(badBox, personnel)).toThrow(/runStuff says box 5/);
    const badSlot = files();
    const sg = dig(badSlot.alignments, "formations", "shotgun");
    sg["WR4"] = { x: 25, y: -1 };
    expect(() => parseLiveData(badSlot, personnel)).toThrow(LiveDataError);
    const badWhy = files();
    dig(badWhy.why, "templates", "tackle")["gain"] = "{carrier} beat {nobody}.";
    expect(() => parseLiveData(badWhy, personnel)).toThrow(/unknown slot \{nobody\}/);
  });

  it("rejects a turn that is not a unit rotation and a body that gains turnFreeSpeed in one tick", () => {
    const badTurn = files();
    dig(badTurn.insideRun, "body", "turnPerTick")["sin"] = 0.6;
    expect(() => parseLiveData(badTurn, personnel)).toThrow(/not a unit rotation/);
    const quick = files();
    dig(quick.insideRun, "body")["turnFreeSpeed"] = 0.5;
    expect(() => parseLiveData(quick, personnel)).toThrow(/in one tick/);
  });

  it("no two players start within two body radii, for every formation and preset, at every yard line class", () => {
    const d = loadLiveData();
    const minGap = 2 * d.insideRun.body.radiusYards;
    const bad: string[] = [];
    for (const formation of FORMATIONS)
      for (const preset of PRESETS)
        for (const yardLine100 of [1, 2, 10, 50, 90, 99]) {
          const w = createWorld({ seed: 1, yardLine100, down: 1, distance: 10, formation, preset, offense: team(1), defense: team(2) }, Rng.fromSeed(1), d);
          for (let i = 0; i < w.n; i++)
            for (let j = i + 1; j < w.n; j++) {
              const dx = (w.x[i] as number) - (w.x[j] as number);
              const dy = (w.y[i] as number) - (w.y[j] as number);
              if (dx * dx + dy * dy < minGap * minGap) bad.push(`${formation} ${preset} ${yardLine100}: ${w.slot[i]} and ${w.slot[j]}`);
            }
        }
    expect(bad).toEqual([]);
  });
});

describe("the AI's cutoffs and the deep spot are knobs in inside-run.json, not numbers in code (criterion 3.4)", () => {
  const KNOBS = [
    ["handoff", "qbFakeStopYards", 5],
    ["carrier", "avoidBehindYards", -5],
    ["offense", "leadBlockYards", 6],
    ["defense", "deepInsetYards", 4],
    // Moved out of the code on 2026-12-26, with no play changed.
    ["carrier", "trafficLookWidths", 1],
    ["carrier", "shoulderShare", 0.3],
    ["carrier", "againstShare", 2],
    ["carrier", "trafficTurnSteps", 1],
    ["carrier", "momentumWeight", 0],
    ["carrier", "leanShare", 1],
    ["tackle", "lapShare", 0],
    ["body", "tightShare", 0.5],
    ["body", "separationPasses", 1],
    ["body", "tightPasses", 3],
    ["lanes", "heldHoleShare", 0],
  ] as const;

  it.each(KNOBS)("the schema requires %s.%s", (part, key) => {
    const f = files();
    expect(dig(f.insideRun, part)[key]).toBeTypeOf("number");
    delete dig(f.insideRun, part)[key];
    expect(() => parseLiveData(f, personnel)).toThrow(new RegExp(key));
  });

  // leadBlockYards steers a back without the ball after a handoff, which milestone 1 cannot reach
  // (no fumbles or laterals), so it is checked on a view below instead.
  it.each(KNOBS.filter(([, key]) => key !== "leadBlockYards"))("changing %s.%s changes the plays", (part, key, value) => {
    const base = loadLiveData();
    const moved = structuredClone(base);
    (moved.insideRun[part] as unknown as Record<string, number>)[key] = value;
    let changed = 0;
    for (let k = 0; k < 100; k++) {
      // From the 2, so a deep defender's spot is cut by the end line and the inset shows.
      const i = { ...fixedInput(k, 30000), yardLine100: k % 2 === 0 ? 2 : 50 };
      const a = recordBits(runLiveInsideRun(i, Rng.fromSeed(i.seed), base));
      const b = recordBits(runLiveInsideRun(i, Rng.fromSeed(i.seed), moved));
      if (a.length !== b.length || a.some((v, j) => v !== b[j])) changed++;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it("a back without the ball after the handoff aims leadBlockYards ahead of the carrier", () => {
    const base = loadLiveData();
    const i = fixedInput(3, 30000);
    let seen: PlayerView | null = null;
    const ai = createAiController(base);
    const spy: Controller = { decide: (v) => ((v.ball.handoffTick !== null && seen === null ? (seen = v) : null), ai.decide(v)) };
    const rb = runLiveInsideRun(i, Rng.fromSeed(i.seed), base).players.find((p) => p.position === "RB")?.id as string;
    runLiveInsideRun(i, Rng.fromSeed(i.seed), base, new Map([[rb, spy]]));
    const v = seen as PlayerView | null;
    expect(v).not.toBeNull();
    if (v === null) return;
    const qb = v.players.find((p) => p.position === "QB") as PlayerView["players"][number];
    // The same moment, but the quarterback has the ball back.
    const view: PlayerView = { ...v, self: { ...v.self, hasBall: false }, ball: { ...v.ball, carrierId: qb.id } };
    for (const lead of [1, 6]) {
      const d = structuredClone(base);
      (d.insideRun.offense as { leadBlockYards: number }).leadBlockYards = lead;
      const m = createAiController(d).decide(view).move;
      const dx = qb.x - v.self.x;
      const dy = qb.y + lead - v.self.y;
      const l = Math.hypot(dx, dy);
      expect(m.x, `lead ${lead}`).toBeCloseTo(dx / l, 12);
      expect(m.y, `lead ${lead}`).toBeCloseTo(dy / l, 12);
    }
  });

  it("a deep defender near the goal line stands deepInsetYards short of the end line, or just behind the box if that would put him in it", () => {
    // Joseph, 2026-12-27 (docs/DECISIONS.md, "Milestone 4: the safeties move up near the goal line").
    // The stagger is off, so each man stands where the front puts him.
    const d = structuredClone(loadLiveData());
    const defense = d.insideRun.defense as unknown as Record<string, number>;
    defense["dbDepthSpreadYards"] = 0;
    defense["lbDepthSpreadYards"] = 0;
    const depths = (preset: string, yardLine100: number): Map<string, number> => {
      const w = createWorld({ seed: 1, yardLine100, down: 1, distance: Math.min(10, yardLine100), formation: "shotgun", preset, offense: team(1), defense: team(2) }, Rng.fromSeed(1), d);
      return new Map(w.slot.map((slot, i) => [slot, w.y[i] as number] as const).filter((_, i) => w.side[i] === "X"));
    };
    // [yard line, Base Cover 3's safety over the ball (called 13), Prevent's (called 22), Prevent's wide one (called 20)]
    const rows = [
      [1, 7.4, 7.4, 3],
      [2, 7.4, 7.4, 4],
      [3, 7.4, 7.4, 5],
      [5, 7.4, 7.8, 7], // Prevent's linebacker, 6.95 deep, already has the spot at 7.4.
      [10, 12, 12, 12],
      [20, 13, 22, 20],
      [50, 13, 22, 20],
    ] as const;
    for (const [yardLine100, base, middle, wide] of rows) {
      const prevent = depths("prevent", yardLine100);
      const at = `at the ${yardLine100}`;
      expect(depths("baseCover3", yardLine100).get("S1"), at).toBeCloseTo(base, 12);
      expect(prevent.get("S2"), at).toBeCloseTo(middle, 12);
      expect(prevent.get("S1"), at).toBeCloseTo(wide, 12);
      expect(Math.max(...prevent.values()), at).toBeCloseTo(Math.max(middle, wide), 12);
    }
  });
});
