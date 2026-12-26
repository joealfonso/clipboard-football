// Live play spike: the built-in AI reads the world through a Sight instead of a copied view (Joseph,
// 2026-12-25, DECISIONS milestone 4). The condition is that every decision is the same to the bit,
// and the manual-mode seam and its rules (spec, The manual-mode seam and amendments) do not change.

import { describe, expect, it } from "vitest";
import { createAi } from "../../src/live/ai";
import { createAiController, createWorld, runLiveInsideRun, step, type Controller, type ControllerSource, type Intent, type LiveInput, type LiveRun, type PlayerView } from "../../src/live/index";
import { sightOfView, sightOfWorld, type Sight } from "../../src/live/sight";
import type { World } from "../../src/live/world";
import { Rng } from "../../src/rng";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, recordBits } from "./support";

const data = loadLiveData();
const ai = createAiController(data);
const run = (i: LiveInput, controllers?: ControllerSource): LiveRun => runLiveInsideRun(i, Rng.fromSeed(i.seed), data, controllers);
const all = (c: Controller): ControllerSource => ({ controllerFor: () => c });

/** Every formation against every preset, `per` times. */
function grid(per: number): LiveInput[] {
  const out: LiveInput[] = [];
  for (const formation of FORMATIONS) for (const preset of PRESETS) for (let r = 0; r < per; r++) out.push({ ...fixedInput(out.length, 21000), formation, preset });
  return out;
}

/** Positions, intents, events and why, to the bit. */
const same = (got: LiveRun, want: LiveRun, where: string): void => expect(recordBits(got), where).toEqual(recordBits(want));

describe("the AI from copied views plays exactly as the built-in AI", () => {
  it("all 22 on the outside AI, 4 formations x 13 presets x 6", () => {
    const plays = grid(6);
    expect(plays).toHaveLength(4 * 13 * 6);
    let asked = 0;
    const counting: Controller = { decide: (v) => (asked++, ai.decide(v)) };
    for (const i of plays) {
      const before = asked;
      const built = run(i);
      same(run(i, all(counting)), built, `${i.formation} ${i.preset} seed ${i.seed}`);
      expect(asked - before).toBe(22 * built.ticks);
    }
  }, 60000);

  it("control changes hands mid-play, both directions", () => {
    for (const [k, i] of grid(1).entries()) {
      const ids = run(i).players.map((p) => p.id);
      // Even players start on the built-in AI, odd ones outside; each swaps every few ticks.
      const source: ControllerSource = {
        controllerFor: (id, tick) => ((ids.indexOf(id) + Math.floor(tick / (3 + (k % 7)))) % 2 === 1 ? ai : undefined),
      };
      same(run(i, source), run(i), `${i.formation} ${i.preset}`);
    }
  }, 60000);

  it("two plays interleaved, one run inside the other's tick, and back to back, share nothing", () => {
    const plays = grid(1);
    const alone = plays.map((i) => run(i));
    for (let k = 0; k < plays.length; k += 4) {
      const outer = plays[k] as LiveInput;
      const inner = (k + 17) % plays.length;
      let nested = 0;
      // The outer play's first half is on the built-in AI, whose sight the nested play must not touch;
      // the inner play runs between two of its players, on some ticks.
      const interrupt: Controller = {
        decide: (v) => {
          const intent = ai.decide(v);
          if (v.tick % 9 === 0) {
            same(run(plays[inner] as LiveInput), alone[inner] as LiveRun, `inner ${inner}`);
            nested++;
          }
          return intent;
        },
      };
      const ids = (alone[k] as LiveRun).players.map((p) => p.id);
      same(run(outer, { controllerFor: (id) => (id === ids[10] ? interrupt : undefined) }), alone[k] as LiveRun, `outer ${k}`);
      expect(nested).toBeGreaterThan(0);
    }
    for (let k = plays.length - 1; k >= 0; k--) same(run(plays[k] as LiveInput), alone[k] as LiveRun, `back to back ${k}`);
  }, 60000);
});

/** Everything in the world but the data, as plain values. */
function worldState(w: World): string {
  return JSON.stringify({ ...w, data: undefined, rng: w.rng.getState() }, (_, v: unknown) =>
    ArrayBuffer.isView(v) ? Array.from(v as Float64Array, (n) => (Number.isFinite(n) ? n : String(n))) : v instanceof Map ? [...v] : v,
  );
}

const SIGHT_KEYS = [
  "n", "tick", "tickMs", "ids", "side", "position", "x", "y", "vx", "vy", "engaged", "carrier", "handoffTick", "handoff", "toGainY", "sidelineX",
  "me", "mySide", "myPosition", "myX", "myY", "myHx", "myHy", "hasBall", "reactionMs", "cutWait", "engageWait", "engagedWith", "target", "then",
].sort();

describe("Sight", () => {
  const i = fixedInput(3, 22000);

  it("the AI's decisions leave the world and its Rng unchanged, every player, every tick", () => {
    for (const input of [i, fixedInput(12, 22000), fixedInput(30, 22000)]) {
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const decide = createAi(data);
      const sight = sightOfWorld(w);
      while (!w.over) {
        const before = worldState(w);
        sight.look();
        const intents = w.ids.map((_, p) => decide(sight.as(p)));
        expect(worldState(w), `tick ${w.tick}`).toBe(before);
        step(w, intents);
      }
      expect(w.tick).toBeGreaterThan(10);
    }
  });

  it("holds only what a view shows: no ratings, Rng, events or result, and none of the world's arrays", () => {
    const w = createWorld(i, Rng.fromSeed(i.seed), data);
    const sight = sightOfWorld(w);
    sight.look();
    const views: PlayerView[] = [];
    run(i, all({ decide: (v) => (views.push(v), ai.decide(v)) }));
    const worldObjects = new Set(Object.values(w).filter((v) => v !== null && typeof v === "object"));
    // The handoff spot is the one shared object; it is frozen, as in the view.
    worldObjects.delete(w.handoff);
    for (const s of [sight.as(0), sight.as(21), sightOfView(views[0] as PlayerView)] as Sight[]) {
      expect(Object.keys(s).sort()).toEqual(SIGHT_KEYS);
      for (const [key, v] of Object.entries(s)) expect(worldObjects.has(v), key).toBe(false);
      expect(Object.isFrozen(s.handoff) && Object.isFrozen(s.handoff.qb) && Object.isFrozen(s.handoff.rb)).toBe(true);
    }
  });

  it("writing into a sight's buffers reaches neither the world nor the next look", () => {
    const w = createWorld(i, Rng.fromSeed(i.seed), data);
    const sight = sightOfWorld(w);
    sight.look();
    const s = sight.as(0);
    const before = worldState(w);
    for (const b of [s.x, s.y, s.vx, s.vy, s.engaged]) (b as unknown as Float64Array).fill(99);
    expect(worldState(w)).toBe(before);
    sight.look();
    expect([s.x[1], s.y[1], s.engaged[1]]).toEqual([w.x[1], w.y[1], 0]);
  });
});

// spec-m1 "1.7 the view is read-only" scribbles from one controller on named fields, and live-seam
// checks the view's keys. The gap: every field of every view, with all 22 outside.
describe("an outside controller cannot change anything through its view", () => {
  const scribble = (o: unknown): void => {
    if (o === null || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      scribble(v);
      try {
        (o as Record<string, unknown>)[k] = typeof v === "number" ? 1e6 : typeof v === "boolean" ? !v : typeof v === "string" ? "scribble" : null;
      } catch {
        /* frozen is fine */
      }
    }
  };

  it("all 22 decide, then overwrite every field they can: the play and the data are as before", () => {
    const d = structuredClone(data);
    const c = createAiController(d);
    const vandal: Controller = {
      decide: (v): Intent => {
        const intent = c.decide(v);
        scribble(v);
        return intent;
      },
    };
    for (let k = 0; k < 2; k++) {
      const i = fixedInput(k * 7 + 1, 23000);
      same(runLiveInsideRun(i, Rng.fromSeed(i.seed), d, all(vandal)), run(i), `play ${k}`);
    }
    expect(JSON.stringify(d)).toBe(JSON.stringify(data));
  }, 60000);
});
