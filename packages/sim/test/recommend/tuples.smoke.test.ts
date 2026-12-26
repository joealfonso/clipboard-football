// Engineer's test for M3 recommendations (review flag on milestones A to C): the play step that
// packages/sim/src/recommend/values.ts writes again from engine/resolve.ts, branch by branch. The
// pools are cut to one real-shaped play at a time, the engine itself is asked to run it, and what
// that play leaves must equal the class's value exactly. B1 and B2 average over many plays, so a
// break in a rare branch hides in them. It can't hide here.

import { describe, expect, it } from "vitest";
import type { EngineData, PlayResult } from "../../../shared/src/types";
import { createEngine } from "../../src/engine/resolve";
import { toSituation } from "../../src/game/situation";
import type { GameState } from "../../src/game/types";
import { createValuer, valueKit } from "../../src/recommend/values";
import { Rng } from "../../src/rng";
import { neutralData, scrimmageState } from "../support/engine-fixtures";
import { game, teams, valueOfPlay } from "./support";

const OB = 1;
const TD = 2;
const INT = 4;
const FUM_LOST = 8;
const DEF_TD = 16;
const FUM_OOB = 32;
const REGAINED = 64;

const rules = game.engine.rules;
const players = { home: teams[0]!.pool, away: teams[1]!.pool };
const PLAY = { run: "insideRun", pass: "intermediatePass" } as const;
type Family = keyof typeof PLAY;
/** y, flags, ty, ry, as in the pools. */
type Tuple = readonly [y: number, flags: number, ty: number, ry: number];

/**
 * The engine's data with one class sure to happen and one play in its pool. `level` is the pool level
 * it sits at: 0 is this spot's own band, 1 a coarser one, 3 any spot at all.
 */
function onlyPlay(family: Family, cls: string, tuple: Tuple, state: GameState, level: 0 | 1 | 3): EngineData {
  const data = neutralData(game.engine);
  const s = data.scrimmage;
  const play = PLAY[family];
  const sure = s.families[family]!.classes.map((c) => (c === cls ? 1 : 0));
  const pool = [...tuple, 1];
  const twoPoint = { ...s.twoPoint, [play]: { ...s.twoPoint[play]!, weights: sure, pools: { [cls]: pool } } };
  // The real last level stays for the other classes, which are never drawn.
  const zones = new Set(Object.keys(s.pools[level]!).map((k) => k.split("|")[2]));
  const mine = level === 3 ? { [`${play}|${cls}`]: pool } : Object.fromEntries([...zones].map((z) => [`${play}|${cls}|${z}`, pool]));
  const pools = s.pools.map((p, i) => (i === level ? mine : i === s.pools.length - 1 ? p : {}));
  const cells = s.cells.map((_c, i) => (i === s.cells.length - 1 ? { [family]: [...sure, 99] } : {}));
  return { ...data, scrimmage: state.phase === "try" ? { ...s, twoPoint } : { ...s, pools, cells } };
}

/** The play the engine makes of it, what that leaves, and what values.ts says it leaves. */
function both(family: Family, cls: string, tuple: Tuple, state: GameState, level: 0 | 1 | 3): { play: PlayResult; engine: number; values: number } {
  const data = onlyPlay(family, cls, tuple, state, level);
  const play = PLAY[family];
  const call = state.phase === "try" ? { call: "goForTwo", twoPointPlay: play, formation: "shotgun" } : { call: play, formation: "shotgun" };
  const result = createEngine(data)(state, call, "nickelCover3", players, Rng.fromSeed(1));
  expect((result.detail as Record<string, unknown>)["class"]).toBe(cls);
  expect(result.fouls).toBeUndefined();
  const valuer = createValuer(valueKit({ ...game, engine: data }, { standouts: false }), toSituation(state, rules));
  const k = data.scrimmage.families[family]!.classes.indexOf(cls);
  return { play: result, engine: valueOfPlay(state, result), values: valuer.classValues({ play, formation: "shotgun" })[k]! };
}

const at = scrimmageState;
const onTry = at(98, 0, 0, { phase: "try", trySpots: { kick: 85, twoPoint: 98 } });

type End = { readonly spot: number; readonly possession: "offense" | "defense" };
type Row = readonly [what: string, family: Family, cls: string, tuple: Tuple, state: GameState, level: 0 | 1 | 3, end: End];
const off = (spot: number): End => ({ spot, possession: "offense" });
const def = (spot: number): End => ({ spot, possession: "defense" });

const BRANCHES: readonly Row[] = [
  ["a gain short of the line", "run", "r4_9", [4, 0, 0, 0], at(40, 1, 10), 0, off(44)],
  ["a gain out of bounds", "run", "r4_9", [6, OB, 0, 0], at(40, 2, 9), 0, off(46)],
  ["a first down", "pass", "c10_19", [14, 0, 0, 0], at(40, 3, 9), 0, off(54)],
  ["a first and goal", "pass", "c10_19", [14, 0, 0, 0], at(80, 2, 9), 0, off(94)],
  ["a loss", "run", "loss", [-3, 0, 0, 0], at(40, 2, 9), 0, off(37)],
  ["short on 4th down: the ball goes over", "run", "r1_3", [1, 0, 0, 0], at(62, 4, 3), 0, off(63)],
  ["a 4th down made", "run", "r1_3", [3, 0, 0, 0], at(62, 4, 3), 0, off(65)],
  ["an incompletion", "pass", "inc", [0, 0, 0, 0], at(40, 3, 9), 0, off(40)],
  ["an incompletion on 4th down", "pass", "inc", [0, 0, 0, 0], at(40, 4, 9), 0, off(40)],
  ["a touchdown by its yards", "pass", "c20", [30, 0, 0, 0], at(75, 1, 10), 3, off(101)],
  ["a touchdown by its flag in this spot's own band", "pass", "c1_9", [4, TD, 0, 0], at(95, 2, 5), 0, off(101)],
  ["a touchdown by its flag inside the 10, one level up", "pass", "c1_9", [6, TD, 0, 0], at(92, 2, 8), 1, off(101)],
  ["the same flag from a coarser band outside the 10: no touchdown", "pass", "c20", [22, TD, 0, 0], at(70, 2, 8), 1, off(92)],
  ["the same flag from anywhere: no touchdown", "pass", "c1_9", [4, TD, 0, 0], at(95, 2, 5), 3, off(99)],
  ["a safety", "pass", "sack", [-9, 0, 0, 0], at(4, 2, 10), 3, off(-1)],
  ["a loss to the goal line itself: a safety", "pass", "sack", [-4, 0, 0, 0], at(4, 2, 10), 3, off(-1)],
  ["an interception and a return", "pass", "int", [0, INT, 18, 7], at(40, 1, 10), 0, def(51)],
  ["an interception run back for a touchdown", "pass", "int", [0, INT | DEF_TD, 5, 45], at(40, 1, 10), 0, def(-1)],
  ["an interception in the end zone: a touchback", "pass", "int", [0, INT, 25, 0], at(80, 1, 10), 0, def(101)],
  ["an interception in the end zone run out", "pass", "int", [0, INT, 25, 12], at(80, 1, 10), 0, def(93)],
  ["an interception kept short of the goal the defense defends", "pass", "int", [0, INT, 15, 60], at(20, 1, 10), 0, def(1)],
  ["an interception the offense got back for a moment: the engine still gives the defense the ball", "pass", "int", [0, INT | REGAINED, 12, 3], at(40, 1, 10), 0, def(49)],
  ["a lost fumble", "run", "fumble", [0, FUM_LOST, 3, 0], at(40, 1, 10), 0, def(43)],
  ["a lost fumble in the end zone it was carried to: kept at the 1", "run", "fumble", [0, FUM_LOST, 6, 0], at(96, 1, 4), 0, def(99)],
  ["a lost fumble behind the offense's own goal line: kept at the 1", "pass", "sack", [0, FUM_LOST, -8, 0], at(5, 1, 10), 0, def(1)],
  ["a lost fumble run back for a touchdown", "pass", "sack", [0, FUM_LOST | DEF_TD, -8, 32], at(40, 1, 10), 0, def(-1)],
  ["a fumble out of bounds", "run", "fumble", [2, FUM_OOB, 0, 0], at(40, 2, 6), 0, off(42)],
  ["the offense gets its fumble back after the defense had it, short of the line: a new series", "run", "fumble", [2, REGAINED, 0, 0], at(40, 3, 9), 0, off(42)],
  ["the same on 4th down", "pass", "fumbleCatch", [1, REGAINED, 0, 0], at(40, 4, 9), 0, off(41)],
  ["the same behind the line", "run", "fumble", [-6, REGAINED, 0, 0], at(40, 3, 9), 0, off(34)],
  ["a two-point try made by its flag", "run", "r1_3", [2, TD, 0, 0], onTry, 0, off(101)],
  ["a two-point try made by its yards", "pass", "c1_9", [2, 0, 0, 0], onTry, 0, off(101)],
  ["a two-point try stopped", "run", "r1_3", [1, 0, 0, 0], onTry, 0, off(99)],
  ["a two-point try incomplete", "pass", "inc", [0, 0, 0, 0], onTry, 0, off(98)],
  ["a two-point try intercepted", "pass", "int", [0, INT, 1, 0], onTry, 0, def(99)],
  ["a two-point try run back by the defense: its two points", "pass", "sack", [0, FUM_LOST | DEF_TD, -4, 94], onTry, 0, def(-1)],
];

describe("the mirrored play step, one play at a time", () => {
  it.each(BRANCHES)("%s", (_what, family, cls, tuple, state, level, end) => {
    const r = both(family, cls, tuple, state, level);
    expect((r.play as { end?: End }).end).toEqual(end);
    expect(r.values).toBeCloseTo(r.engine, 12);
  });

  it("every combination of flags in the real pools, on every down and from every kind of spot", () => {
    const s = game.engine.scrimmage;
    const stride = s.poolFields.length + 1;
    const kinds = new Map<string, { family: Family; cls: string; tuple: Tuple }>();
    for (const cells of s.pools) {
      for (const [key, pool] of Object.entries(cells)) {
        const cls = key.split("|")[1] as string;
        const family = (["run", "pass"] as const).find((f) => s.families[f]!.classes.includes(cls)) as Family;
        for (let i = 0; i < pool.length; i += stride) {
          const tuple = [pool[i], pool[i + 1], pool[i + 2], pool[i + 3]] as unknown as Tuple;
          const kind = `${cls}|${tuple[1]}`;
          if (!kinds.has(kind)) kinds.set(kind, { family, cls, tuple });
        }
      }
    }
    expect(kinds.size).toBeGreaterThan(50);
    const states = [at(3, 1, 10), at(40, 2, 6), at(62, 4, 3), at(88, 3, 8), at(97, 4, 3)];
    for (const [kind, { family, cls, tuple }] of kinds) {
      for (const state of states) {
        const r = both(family, cls, tuple, state, 3);
        expect(Math.abs(r.values - r.engine), `${kind} ${tuple.join()} from ${state.spot} on ${state.down}`).toBeLessThanOrEqual(1e-9);
      }
    }
  });
});
