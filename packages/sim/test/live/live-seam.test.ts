// Live play spike, milestone 1: criterion 1.7, the manual-mode seam (spec, The manual-mode seam).
// The Controller and Intent types exist; a scripted controller that always returns a fixed intent
// replaces the AI for one player and changes only his path and what follows; replaying a record's
// intents reproduces the play exactly; control can change at a tick boundary; the sim validates
// and clamps every intent (idempotently); the view carries no Rng, ratings or result; and the
// defense chases whoever has the ball when a non-AI back never takes the handoff.

import { describe, expect, expectTypeOf, it } from "vitest";
import { createWorld, len2, replayControllers, runLiveInsideRun, sqrtN, validateIntent, type Controller, type ControllerSource, type Intent, type LiveInput, type LiveRecord, type LiveRun, type PlayerView } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, recordBits } from "./support";

const data = loadLiveData();
const run = (input: LiveInput, controllers?: ReadonlyMap<string, Controller> | ControllerSource): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), data, controllers);
const FIXED: Intent = { move: { x: 0.5, y: 0.5 }, action: null, target: null };
const scripted: Controller = { decide: () => FIXED };
const pos = (rec: LiveRecord, t: number, i: number): [number, number] => [rec.ticks[t]?.positions[2 * i] as number, rec.ticks[t]?.positions[2 * i + 1] as number];
const same = (a: [number, number], b: [number, number]): boolean => Object.is(a[0], b[0]) && Object.is(a[1], b[1]);

/** First tick where player i's position differs between two records (Infinity if never, over the shorter). */
function firstDiff(a: LiveRecord, b: LiveRecord, i: number): number {
  const n = Math.min(a.ticks.length, b.ticks.length);
  for (let t = 0; t < n; t++) if (!same(pos(a, t, i), pos(b, t, i))) return t;
  return Infinity;
}

describe("1.7 the Controller and Intent seam", () => {
  it("the types exist with the spec's shape", () => {
    expectTypeOf<Controller["decide"]>().parameters.toEqualTypeOf<[PlayerView]>();
    expectTypeOf<Controller["decide"]>().returns.toEqualTypeOf<Intent>();
    expectTypeOf<Intent["action"]>().toEqualTypeOf<"engage" | "shed" | "tackle" | "cut" | "juke" | "power" | "dive" | null>();
    expectTypeOf<Intent["target"]>().toEqualTypeOf<string | null>();
  });

  it("a scripted controller for one player changes his path first and only what follows", () => {
    let tested = 0;
    for (let k = 0; k < 40; k++) {
      const input = fixedInput(k, 3000);
      const base = run(input).record as LiveRecord;
      // A defensive back far from the ball (the last defender), steered by the scripted controller.
      const who = base.players.length - 1;
      const id = base.players[who]?.id as string;
      const steered = run(input, new Map([[id, scripted]])).record as LiveRecord;
      // His validated intent is the fixed one on every tick.
      for (const t of steered.ticks.slice(1)) expect(t.intents[who]).toEqual(FIXED);
      // His path changes once he can move, and nobody else's changes before his does.
      const his = firstDiff(base, steered, who);
      expect(his).toBeLessThan(Infinity);
      for (let i = 0; i < 22; i++) if (i !== who) expect(firstDiff(base, steered, i)).toBeGreaterThanOrEqual(his);
      // Before his first change, every tick is bit-identical for everyone.
      for (let t = 0; t < his; t++) expect(base.ticks[t]?.positions).toEqual(steered.ticks[t]?.positions);
      tested++;
    }
    expect(tested).toBe(40);
  });

  it("replaying a record's validated intents from the same seed reproduces the play exactly", () => {
    for (let k = 0; k < 200; k++) {
      const input = fixedInput(k, 4000);
      const first = run(input);
      const again = run(input, replayControllers(first.record as LiveRecord));
      expect(recordBits(again)).toEqual(recordBits(first));
    }
  }, 120000);

  it("a human-steered play (one scripted player) replays exactly from seed plus intents", () => {
    const input = fixedInput(11, 4000);
    const base = run(input);
    const id = base.players.find((p) => p.position === "RB")?.id as string;
    const steered = run(input, new Map([[id, { decide: (v: PlayerView): Intent => ({ move: { x: v.tick % 7 === 0 ? -1 : 0.3, y: 1 }, action: v.self.hasBall ? "cut" : null, target: null }) }]]));
    expect(recordBits(run(input, replayControllers(steered.record as LiveRecord)))).toEqual(recordBits(steered));
    expect(recordBits(steered)).not.toEqual(recordBits(base));
  });

  it("controllerFor is read every tick: control changes owner at a tick boundary", () => {
    const input = fixedInput(5, 5000);
    const base = run(input).record as LiveRecord;
    const who = base.players.length - 2;
    const id = base.players[who]?.id as string;
    const handBack = 15;
    const asked: number[] = [];
    const source: ControllerSource = {
      controllerFor: (pid, tick) => {
        if (pid !== id) return undefined;
        asked.push(tick);
        return tick >= handBack ? scripted : undefined;
      },
    };
    const rec = run(input, source).record as LiveRecord;
    expect(asked).toEqual(Array.from({ length: rec.ticks.length - 1 }, (_, t) => t));
    // The AI's intents before the boundary, the scripted one from it.
    for (let t = 1; t <= handBack; t++) expect(rec.ticks[t]?.intents[who]).toEqual(base.ticks[t]?.intents[who]);
    for (let t = handBack + 1; t < rec.ticks.length; t++) expect(rec.ticks[t]?.intents[who]).toEqual(FIXED);
  });

  it("the sim validates and clamps intents: effort at most 1, side-legal actions, real targets", () => {
    const input = fixedInput(0);
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const qb = w.position.indexOf("QB");
    const dl = w.position.indexOf("DL");
    const a = validateIntent(w, qb, { move: { x: 30, y: 40 }, action: "tackle", target: "nobody" });
    expect(a.move.x).toBeCloseTo(0.6, 12);
    expect(a.move.y).toBeCloseTo(0.8, 12);
    expect(a.action).toBeNull();
    expect(a.target).toBeNull();
    const b = validateIntent(w, dl, { move: { x: Number.NaN, y: 1 }, action: "tackle", target: w.ids[qb] as string });
    expect(b).toEqual({ move: { x: 0, y: 0 }, action: "tackle", target: w.ids[qb] });
    expect(validateIntent(w, dl, { move: { x: 0, y: 0.5 }, action: "juke", target: null }).action).toBeNull();
    expect(validateIntent(w, dl, undefined)).toEqual({ move: { x: 0, y: 0 }, action: null, target: null });
  });

  it("a controller cannot move a player faster than his body: effort 1 every tick never beats his top speed", () => {
    const input = fixedInput(2, 6000);
    const base = run(input).record as LiveRecord;
    const who = base.players.findIndex((p) => p.position === "OL");
    const id = base.players[who]?.id as string;
    const rec = run(input, new Map([[id, { decide: (): Intent => ({ move: { x: 0, y: 1000 }, action: null, target: null }) }]])).record as LiveRecord;
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    for (let t = 1; t < rec.ticks.length; t++) {
      const [x0, y0] = pos(rec, t - 1, who);
      const [x1, y1] = pos(rec, t, who);
      expect(Math.hypot(x1 - x0, y1 - y0) / (rec.tickMs / 1000)).toBeLessThanOrEqual((w.top[who] as number) + 1e-9);
    }
  });

  it("the view carries no Rng, no ratings, no future and no result", () => {
    const input = fixedInput(9);
    const views: PlayerView[] = [];
    const spy: Controller = { decide: (v) => (views.push(v), FIXED) };
    run(input, { controllerFor: () => spy });
    expect(views.length).toBeGreaterThan(0);
    const keys = new Set<string>();
    const visit = (o: unknown): void => {
      if (o === null || typeof o !== "object") return;
      expect(o).not.toBeInstanceOf(Rng);
      for (const [k, v] of Object.entries(o)) {
        keys.add(k);
        visit(v);
      }
    };
    for (const v of views.slice(0, 50)) visit(v);
    for (const k of ["rng", "ratings", "skills", "endState", "yards", "events", "record", "top", "accel"]) expect(keys.has(k), k).toBe(false);
  });
});

/** A small deterministic generator for the fuzzers, outside the sim (the sim's Rng stays untouched). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

describe("intent validation is idempotent and clamps any finite direction to a unit vector (spec amendment 2026-12-12)", () => {
  const input = fixedInput(0);
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  const qb = w.position.indexOf("QB");
  const v = (x: number, y: number): Intent => validateIntent(w, qb, { move: { x, y }, action: null, target: null });
  const sameBits = (a: Intent, b: Intent): boolean => Object.is(a.move.x, b.move.x) && Object.is(a.move.y, b.move.y);

  it("the vector that was divided twice keeps its bits on the second pass", () => {
    const once = v(0.7066508123486693, 0.7075624561881207);
    const twice = validateIntent(w, qb, once);
    expect(sameBits(twice, once)).toBe(true);
    expect(len2(once.move.x, once.move.y)).toBeLessThanOrEqual(1);
    expect(len2(once.move.x, once.move.y)).toBeGreaterThan(1 - 1e-15);
  });

  it("a huge finite direction becomes a unit vector, never near zero", () => {
    for (const [x, y, ex, ey] of [[1e151, 0, 1, 0], [0, -1e200, 0, -1], [Number.MAX_VALUE, 0, 1, 0], [-Number.MAX_VALUE, -Number.MAX_VALUE, -Math.SQRT1_2, -Math.SQRT1_2], [1e300, 1e300, Math.SQRT1_2, Math.SQRT1_2]] as const) {
      const r = v(x, y);
      expect(r.move.x, `${x}, ${y}`).toBeCloseTo(ex, 12);
      expect(r.move.y, `${x}, ${y}`).toBeCloseTo(ey, 12);
      expect(len2(r.move.x, r.move.y)).toBeLessThanOrEqual(1);
      expect(sameBits(validateIntent(w, qb, r), r)).toBe(true);
    }
    expect(sqrtN(1e300)).toBeCloseTo(1e150, -136);
    expect(sqrtN(Number.MAX_VALUE) / Math.sqrt(Number.MAX_VALUE)).toBeCloseTo(1, 14);
  });

  it("200,000 random directions, lengths 1e-6 to 1e300: validating twice gives the bits of validating once, a short one keeps its bits, a long one is a unit vector", () => {
    const rnd = lcg(2026);
    const bad: string[] = [];
    for (let k = 0; k < 200000; k++) {
      const len = 10 ** (rnd() * 306 - 6);
      const x = (rnd() * 2 - 1) * len;
      const y = (rnd() * 2 - 1) * len;
      const once = v(x, y);
      const twice = validateIntent(w, qb, once);
      if (!sameBits(once, twice)) bad.push(`not idempotent: ${x}, ${y}`);
      const l = len2(once.move.x, once.move.y);
      if (len2(x, y) <= 1 && !(Object.is(once.move.x, x) && Object.is(once.move.y, y))) bad.push(`short one changed: ${x}, ${y}`);
      if (len2(x, y) > 1 && !(l <= 1 && l > 1 - 1e-15)) bad.push(`long one not unit: ${x}, ${y} -> ${l}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("the defense chases whoever carries the ball, handoff or not", () => {
  it("a non-AI back runs away from the mesh: the quarterback keeps, and every one of 200 plays from the 40 ends with the defense on him, none capped", () => {
    const flee: Controller = {
      decide: (view): Intent => {
        const q = view.players.find((p) => p.position === "QB") as PlayerView["players"][number];
        return { move: { x: view.self.x - q.x, y: view.self.y - q.y }, action: null, target: null };
      },
    };
    let sum = 0;
    let outs = 0;
    for (let k = 0; k < 200; k++) {
      const input: LiveInput = { ...fixedInput(k, 40000), yardLine100: 60, formation: FORMATIONS[k % 4] as LiveInput["formation"], preset: PRESETS[k % 13] as string };
      const ids = run(input).players;
      const rb = ids.find((p) => p.position === "RB")?.id as string;
      const qb = ids.find((p) => p.position === "QB")?.id as string;
      const r = run(input, new Map([[rb, flee]]));
      expect(r.events.some((e) => e.type === "handoff"), `play ${k}`).toBe(false);
      expect(r.tickCapped, `play ${k}`).toBe(false);
      // Milestone 3 adds fumbles at tackle contact (spec, Fumble): the defense still stops him, by
      // a tackle or by a hit that knocks the ball out; either way the event is on him.
      // Since the calibration a defender can miss him too: a keep that runs out of bounds counts
      // only after a defender got to him (a missed or broken tackle on him).
      const stop = r.events.find((e) => e.type === "tackle" || e.type === "fumble" || (r.endState === "outOfBounds" && (e.type === "missedTackle" || e.type === "brokenTackle")));
      expect(stop?.type === "fumble" ? ["fumbleLost", "fumbleRetained"] : stop?.type === "tackle" ? ["tackled"] : ["outOfBounds"], `play ${k}`).toContain(r.endState);
      expect(stop?.carrier, `play ${k}`).toBe(qb);
      expect(stop?.other, `play ${k}`).not.toBeNull();
      if (r.endState === "outOfBounds") outs++;
      sum += r.yards;
    }
    // A quarterback keeping into a defense that reads him is no breakaway (the bug ran every one to the cap at about +50).
    expect(sum / 200).toBeLessThan(10);
    expect(outs).toBeLessThanOrEqual(2);
  }, 120000);
});

describe("a wrapped tackler who stops tackling lets go (code review 2026-12-18, flag 4)", () => {
  it("a scripted linebacker wraps the back and then sends no action: he lets go and the back runs on, never held to the cap", () => {
    // Every first contact wraps, a wrap alone never puts him down, no fumbles.
    const d = structuredClone(data);
    const tk = d.insideRun.tackle as unknown as { wrapByScore: [number, number][]; breakByScore: [number, number][]; holdBreakByScore: [number, number][]; wrapHit: number; wrapHold: number; radiusYards: number };
    tk.wrapByScore = [[0, 1]];
    tk.breakByScore = [[0, 0]];
    tk.holdBreakByScore = [[0, 0]];
    tk.wrapHit = 0.1;
    tk.wrapHold = 0;
    // A long reach, so a linebacker the back runs past still gets his hands on him.
    tk.radiusYards = 2;
    (d.insideRun.fumble as unknown as { perHit: number }).perHit = 0;
    let checked = 0;
    for (let k = 0; k < 80 && checked < 5; k++) {
      const input: LiveInput = { ...fixedInput(k, 41000), yardLine100: 60 };
      const ids = runLiveInsideRun(input, Rng.fromSeed(input.seed), d).players;
      const lb = ids.find((p) => p.position === "LB")?.id as string;
      // He asks to tackle for 3 ticks once the back is in reach (every contact wraps, and a held
      // wrap adds nothing), then only follows him with no action.
      let inReach = 0;
      const once: Controller = {
        decide: (v) => {
          const c = v.players.find((p) => p.id === v.ball.carrierId);
          if (v.ball.handoffTick === null || c === undefined) return { move: { x: 0, y: 0 }, action: null, target: null };
          const toward = { x: c.x - v.self.x, y: c.y - v.self.y };
          if (inReach > 0 || len2(toward.x, toward.y) <= d.insideRun.tackle.radiusYards) inReach++;
          return { move: toward, action: inReach > 0 && inReach <= 3 ? "tackle" : null, target: inReach > 0 && inReach <= 3 ? c.id : null };
        },
      };
      const still: Controller = { decide: () => ({ move: { x: 0, y: 0 }, action: null, target: null }) };
      const controllers = new Map<string, Controller>(ids.filter((p) => p.side === "X").map((p) => [p.id, p.id === lb ? once : still]));
      const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers);
      if (inReach < 4) continue;
      checked++;
      expect(r.tickCapped, `play ${k}`).toBe(false);
      expect(["touchdown", "outOfBounds"], `play ${k}`).toContain(r.endState);
    }
    expect(checked).toBe(5);
  }, 60000);
});
