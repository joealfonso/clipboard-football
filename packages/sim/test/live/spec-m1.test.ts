// Live play spike, milestone 1, written from the spec (docs/specs/spike-live-play-sim.md) and not
// from the code. Fills the gaps the first tests leave: order independence and no hidden state,
// headless equals recorded, the fixed tick in data, the record's frame, sideline, goal lines,
// controllers that cannot break the physics (fuzzed), a read-only view, the why line from events
// only, and the fronts at the snap.

import { describe, expect, it } from "vitest";
import {
  createWorld, decisiveEvent, INTENT_ACTIONS, LiveError, renderWhy, runLiveInsideRun, toldEnding,
  type Controller, type ControllerSource, type Intent, type LiveEvent, type LiveInput, type LiveRecord, type LiveRun, type PlayerView,
} from "../../src/live/index";
import { Rng } from "../../src/rng";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, recordBits, team, lineDepth } from "./support";

const data = loadLiveData();
const ir = data.insideRun;
const run = (input: LiveInput, controllers?: ReadonlyMap<string, Controller> | ControllerSource, d = data, record = true): LiveRun =>
  runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers, { record });
const still: Controller = { decide: (): Intent => ({ move: { x: 0, y: 0 }, action: null, target: null }) };
const input = (over: Partial<LiveInput>): LiveInput => ({ seed: 5, yardLine100: 50, down: 1, distance: 10, formation: "underCenter", preset: "baseCover3", offense: team(1), defense: team(2), ...over });
const rec = (r: LiveRun): LiveRecord => r.record as LiveRecord;
const defendersStill = (i: LiveInput): Map<string, Controller> => new Map(run(i).players.filter((p) => p.side === "X").map((p) => [p.id, still]));
/** The back goes to the handoff spot, then runs `dir` with the ball. */
function backRuns(dir: { x: number; y: number }): Controller {
  let had = false;
  return {
    decide: (v) => {
      had = had || v.self.hasBall;
      return had ? { move: dir, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null };
    },
  };
}

describe("1.2 no hidden state between plays", () => {
  it("600 plays run in reverse order, with other plays between, give the same bits as in order", () => {
    const n = 600;
    const forward: bigint[][] = [];
    for (let k = 0; k < n; k++) forward.push(recordBits(run(fixedInput(k, 7000))));
    for (let k = n - 1; k >= 0; k--) {
      run(fixedInput(k + 1, 123456)); // an unrelated play in between
      expect(recordBits(run(fixedInput(k, 7000))), `play ${k}`).toEqual(forward[k]);
    }
  }, 120000);

  it("a play changes neither its input teams nor the data", () => {
    const d = structuredClone(data);
    const before = JSON.stringify([d, fixedInput(0).offense, fixedInput(0).defense]);
    for (let k = 0; k < 60; k++) run({ ...fixedInput(k), offense: fixedInput(0).offense, defense: fixedInput(0).defense }, undefined, d);
    expect(JSON.stringify([d, fixedInput(0).offense, fixedInput(0).defense])).toBe(before);
  });

  it("headless mode (no record) gives the same play: yards, end, events and why", () => {
    for (let k = 0; k < 200; k++) {
      const i = fixedInput(k, 8000);
      const full = run(i);
      const head = run(i, undefined, data, false);
      expect(head.record).toBeNull();
      expect({ ...head, record: null, events: JSON.stringify(head.events) }).toEqual({ ...full, record: null, events: JSON.stringify(full.events) });
    }
  });
});

describe("Locked 3 and Display: the fixed tick and the record", () => {
  it("the tick is 50 ms and the cap 280 ticks (14 s), both from data, and the record says so", () => {
    expect(ir.clock).toEqual({ tickMs: 50, maxTicks: 280, stoppedTicks: 20, stoppedYards: 0.25, stoppedSpeed: 2 });
    const r = run(input({}));
    expect(rec(r).tickMs).toBe(50);
    expect(rec(r).seed).toBe(5);
    expect(r.seed).toBe(5);
  });

  it("the record has the display contract's fields", () => {
    const r = rec(run(input({ seed: 9 })));
    expect(r.version).toBe(0);
    for (const p of r.players) expect(Object.keys(p)).toEqual(expect.arrayContaining(["id", "side", "position", "slot"]));
    for (const t of r.ticks) {
      expect(Object.keys(t)).toEqual(expect.arrayContaining(["positions", "ball", "status", "events"]));
      expect(Object.keys(t.ball)).toEqual(expect.arrayContaining(["x", "y", "carrierId"]));
    }
  });

  it("the frame: offense behind the line, defense at or past it, the offense attacks +y, the carrier's furthest point is the yards", () => {
    for (let k = 0; k < 400; k++) {
      const i = fixedInput(k, 9000);
      const r = run(i);
      const t0 = rec(r).ticks[0]?.positions as number[];
      rec(r).players.forEach((p, idx) => {
        const y = t0[2 * idx + 1] as number;
        if (p.side === "O") expect(y, `${p.slot} play ${k}`).toBeLessThanOrEqual(0.5);
        else expect(y, `${p.slot} play ${k}`).toBeGreaterThanOrEqual(lineDepth(data, i.preset));
      });
      // Forward progress: furthest point the carrier reached, capped at the goal line.
      const far = Math.max(...rec(r).ticks.filter((t) => t.ball.carrierId !== null).map((t) => t.ball.y));
      if (r.endState === "tackled") expect(r.progress).toBeCloseTo(Math.min(far, i.yardLine100), 6);
      expect(r.yards).toBeLessThanOrEqual(i.yardLine100);
    }
  });

  it("every event carries ids and a tick inside the play; the record's events are the run's", () => {
    for (let k = 0; k < 300; k++) {
      const r = run(fixedInput(k, 9500));
      const ids = new Set(r.players.map((p) => p.id));
      for (const e of r.events) {
        expect(ids.has(e.carrier)).toBe(true);
        if (e.other !== null) expect(ids.has(e.other)).toBe(true);
        expect(Number.isInteger(e.tick) && e.tick >= 0 && e.tick <= r.ticks).toBe(true);
      }
      expect(rec(r).ticks.flatMap((t) => t.events)).toEqual([...r.events]);
      // Milestone 3 adds the fumble at tackle contact, which also ends a play (spec, Fumble).
      expect(r.events.some((e) => e.type === "tackle" || e.type === "touchdown" || e.type === "safety" || e.type === "outOfBounds" || e.type === "tickCap" || e.type === "fumble")).toBe(true);
    }
  });
});

describe("bad input is refused with a typed error", () => {
  it("an unknown preset, a yard line of 0 or 100, and Empty", () => {
    for (const bad of [{ preset: "noSuchPreset" }, { yardLine100: 0 }, { yardLine100: 100 }, { formation: "empty" as never }]) {
      expect(() => run(input(bad)), JSON.stringify(bad)).toThrow(LiveError);
    }
    expect(() => run(input({ yardLine100: 1 }))).not.toThrow();
    expect(() => run(input({ yardLine100: 99 }))).not.toThrow();
  });
});

describe("edge cases: goal lines, sideline, cap", () => {
  it("touchdown iff the carrier reached the goal line, at the goal line, never more yards than the yard line (yards 1 to 10 out)", () => {
    let td = 0;
    for (let k = 0; k < 1200; k++) {
      const yl = 1 + (k % 10);
      const i = { ...fixedInput(k, 10000), yardLine100: yl };
      const r = run(i);
      expect(r.yards).toBeLessThanOrEqual(yl);
      if (r.endState === "touchdown") {
        td++;
        expect(r.yards).toBe(yl);
        expect(r.progress).toBeGreaterThanOrEqual(yl);
        expect(r.events.map((e) => e.type)).toContain("touchdown");
      } else expect(r.progress, `play ${k}`).toBeLessThan(yl);
    }
    expect(td).toBeGreaterThan(0);
  }, 120000);

  it("safety iff the carrier ended behind his own goal line, from the own 1 to the own 5", () => {
    let safeties = 0;
    for (let k = 0; k < 1500; k++) {
      const yl = 95 + (k % 5);
      const r = run({ ...fixedInput(k, 11000), yardLine100: yl });
      const own = -(100 - yl);
      if (r.endState === "safety") {
        safeties++;
        expect(r.progress).toBeLessThan(own);
        expect(r.yards).toBeLessThan(own);
      } else expect(r.progress, `play ${k} ${r.endState}`).toBeGreaterThanOrEqual(own);
    }
    // Not required to happen with the AI, only that the rule holds when it does; the forced case is in live-run.test.ts.
    expect(safeties).toBeGreaterThanOrEqual(0);
  }, 120000);

  it("a carrier running to the sideline goes out of bounds: play over at that spot, endState outOfBounds, only he leaves the field", () => {
    for (const dir of [{ x: 1, y: 0.15 }, { x: -1, y: 0.15 }]) {
      const i = input({ seed: 12, yardLine100: 60 });
      const ids = run(i).players;
      const rb = ids.find((p) => p.position === "RB")?.id as string;
      const ctl = defendersStill(i);
      ctl.set(rb, backRuns(dir));
      const r = run(i, ctl);
      expect(r.endState).toBe("outOfBounds");
      expect(r.events.map((e) => e.type)).toContain("outOfBounds");
      expect(r.tickCapped).toBe(false);
      const last = rec(r).ticks[rec(r).ticks.length - 1];
      expect(last?.status).toBe("dead");
      const carrierIdx = rec(r).players.findIndex((p) => p.id === rb);
      const half = ir.field.widthYards / 2;
      for (const [t, tick] of rec(r).ticks.entries()) {
        rec(r).players.forEach((_, idx) => {
          if (idx === carrierIdx && t === rec(r).ticks.length - 1) return;
          expect(Math.abs(tick.positions[2 * idx] as number)).toBeLessThanOrEqual(half + 1e-9);
        });
      }
      expect(Math.abs(last?.positions[2 * carrierIdx] as number)).toBeGreaterThanOrEqual(half - 1e-6);
      expect(r.why).toMatch(/out of bounds/);
      expect(r.yards).toBe(Math.floor(r.progress + 0.5));
    }
  });

  it("an untouched carrier to the goal line: the why line says the touchdown and names no defender", () => {
    const i = input({ seed: 4, yardLine100: 6 });
    const r = run(i, defendersStill(i));
    expect(r.endState).toBe("touchdown");
    expect(r.events.some((e) => e.type === "tackle")).toBe(false);
    for (const p of r.players.filter((q) => q.side === "X")) expect(r.why).not.toContain(p.name);
    expect(r.why).toMatch(/touchdown/);
  });

  it("a tick-capped play's why line gives only the gain and names nobody", () => {
    const i = input({ seed: 3 });
    const all = run(i).players;
    const r = run(i, new Map(all.filter((p) => p.side === "X" || p.position === "RB" || p.position === "QB").map((p) => [p.id, still])));
    expect(r.tickCapped).toBe(true);
    expect(r.why).toMatch(/^(Gain of \d+ yards?\.|No gain\.|Loss of \d+ yards?\.)$/);
  });

  it("the tick cap is reached by almost no play with the AI, across all 52 pairs (the spec expects near zero)", () => {
    let capped = 0;
    const n = 1040;
    for (let k = 0; k < n; k++) {
      const i = { ...fixedInput(k, 13000), formation: FORMATIONS[k % 4] as LiveInput["formation"], preset: PRESETS[Math.floor(k / 4) % 13] as string };
      if (run(i).tickCapped) capped++;
    }
    expect(capped / n).toBeLessThan(0.01);
  }, 120000);
});

describe("amendment 2026-12-12: a capped play is whistled, or a safety behind his own goal line", () => {
  // Amended 2026-12-26 (Joseph): a runner whose forward progress stopped is whistled too (live-m4-whistle.test.ts).
  it("over 1,000 plays a capped play ends whistled or a safety at the cap, and a play that ends whistled is capped or its runner's progress stopped, never both", () => {
    for (let k = 0; k < 1000; k++) {
      const r = run(fixedInput(k, 19000), undefined, data, false);
      if (r.tickCapped) expect(["whistled", "safety"], `play ${k}`).toContain(r.endState);
      expect(r.tickCapped && r.ticks !== data.insideRun.clock.maxTicks, `play ${k}`).toBe(false);
      const whistles = r.events.filter((e) => e.type === "tickCap");
      expect(whistles, `play ${k}`).toHaveLength(r.endState === "whistled" || r.tickCapped ? 1 : 0);
      if (r.endState === "whistled") expect(whistles[0]?.stopped === true, `play ${k}`).toBe(!r.tickCapped);
    }
  }, 120000);

  it("nobody moves with the ball: a cap from the own 1 is a safety, from midfield and the opponent's 3 it is whistled, never tackled or out of bounds", () => {
    for (const [yl, want] of [[50, "whistled"], [99, "safety"]] as const) {
      const i = input({ seed: 3, yardLine100: yl });
      const ids = run(i).players;
      const r = run(i, new Map(ids.filter((p) => p.side === "X" || p.position === "RB" || p.position === "QB").map((p) => [p.id, still])));
      expect(r.tickCapped).toBe(true);
      expect(r.ticks).toBe(280);
      expect(r.endState, `yard line ${yl}`).toBe(yl === 99 && r.progress >= -1 ? "whistled" : want);
      expect(["tackled", "outOfBounds"]).not.toContain(r.endState);
    }
  });
});

describe("fronts at the snap", () => {
  const box = (formation: LiveInput["formation"], preset: string): number => {
    const w = createWorld(input({ formation, preset }), Rng.fromSeed(1), data);
    let n = 0;
    for (let i = 0; i < w.n; i++) if (w.side[i] === "X" && Math.abs(w.x[i] as number) <= ir.box.halfWidthYards && (w.y[i] as number) <= ir.box.depthYards) n++;
    return n;
  };
  it("Run Stuff and Goal Line have 8 or more in the box, Prevent and Dime (dimeCover4) fewer than a base defense, for every formation", () => {
    for (const f of FORMATIONS) {
      expect(box(f, "runStuff"), f).toBeGreaterThanOrEqual(8);
      expect(box(f, "goalLine"), f).toBeGreaterThanOrEqual(8);
      expect(box(f, "prevent"), f).toBeLessThan(box(f, "baseCover3"));
      expect(box(f, "dimeCover4"), f).toBeLessThan(box(f, "baseCover3"));
      for (const p of PRESETS) expect(box(f, p), `${f} ${p}`).toBe(data.fronts.presets[p]?.box);
    }
  });

  it("Prevent and Dime: the deep players still arrive and tackle (some tackler is a back, no play capped)", () => {
    let dbTackles = 0;
    for (const preset of ["prevent", "dimeCover4"]) {
      for (let k = 0; k < 300; k++) {
        const r = run({ ...fixedInput(k, 14000), preset, yardLine100: 40 + (k % 40) });
        expect(r.tickCapped).toBe(false);
        const t = r.events.find((e) => e.type === "tackle");
        const pos = r.players.find((p) => p.id === t?.other)?.position;
        if (pos === "CB" || pos === "S" || pos === "DB") dbTackles++;
      }
    }
    expect(dbTackles).toBeGreaterThan(0);
  }, 120000);
});

/** A small deterministic generator for the fuzzer, outside the sim (the sim's Rng must stay untouched). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

describe("1.5 and 1.7: controllers cannot break the physics", () => {
  it("300 plays where every player is steered by random, oversized, NaN and illegal intents: speed, field, finite, whistle", () => {
    const bad: string[] = [];
    for (let k = 0; k < 300; k++) {
      const i = fixedInput(k, 15000);
      const rnd = lcg(k + 1);
      const wild: Controller = {
        decide: (v): Intent => {
          const r = rnd();
          const ids = v.players.map((p) => p.id);
          return {
            move: r < 0.05 ? { x: Number.NaN, y: Number.POSITIVE_INFINITY } : { x: (rnd() - 0.5) * 20, y: (rnd() - 0.5) * 20 },
            action: rnd() < 0.5 ? null : (INTENT_ACTIONS[Math.floor(rnd() * INTENT_ACTIONS.length)] as Intent["action"]),
            target: rnd() < 0.3 ? null : rnd() < 0.8 ? (ids[Math.floor(rnd() * ids.length)] as string) : "ghost",
          };
        },
      };
      const w = createWorld(i, Rng.fromSeed(i.seed), data);
      const r = run(i, { controllerFor: () => wild });
      expect(r.endState).toBeTruthy();
      expect(r.ticks).toBeLessThanOrEqual(280);
      const dt = rec(r).tickMs / 1000;
      const half = ir.field.widthYards / 2;
      const last = rec(r).ticks.length - 1;
      rec(r).ticks.forEach((tick, t) => {
        for (let p = 0; p < 22; p++) {
          const x = tick.positions[2 * p] as number;
          const y = tick.positions[2 * p + 1] as number;
          if (!Number.isFinite(x) || !Number.isFinite(y)) bad.push(`play ${k} t${t} p${p} not finite`);
          const carrier = tick.ball.carrierId === rec(r).players[p]?.id;
          if ((Math.abs(x) > half + 1e-9 || y < i.yardLine100 - 100 - ir.field.endZoneYards - 1e-9 || y > i.yardLine100 + ir.field.endZoneYards + 1e-9) && !(carrier && t === last)) bad.push(`play ${k} t${t} p${p} off field`);
          if (t > 0) {
            const px = rec(r).ticks[t - 1]?.positions[2 * p] as number;
            const py = rec(r).ticks[t - 1]?.positions[2 * p + 1] as number;
            const v = Math.hypot(x - px, y - py) / dt;
            if (v > (w.top[p] as number) + (w.accelStep[p] as number) + 1e-9) bad.push(`play ${k} t${t} p${p} speed ${v}`);
          }
        }
      });
    }
    expect(bad.slice(0, 10)).toEqual([]);
  }, 120000);
});

describe("1.7 the view is read-only", () => {
  const SCRIBBLES: Record<string, (v: PlayerView, w: (o: unknown, k: string, val: unknown) => void) => void> = {
    "other players' positions": (v, w) => v.players.forEach((p) => (w(p, "x", 1e6), w(p, "y", -1e6), w(p, "hasBall", false))),
    "the handoff spot": (v, w) => (w(v.handoff, "tick", 9999), w(v.handoff.rb, "x", 40)),
    "the ball": (v, w) => w(v.ball, "x", 1e6),
    "the assignment": (v, w) => w(v.assignment, "text", "scribble"),
    "himself": (v, w) => w(v.self, "x", 1e6),
    "the players array": (v) => {
      try {
        (v.players as unknown as unknown[]).length = 0;
      } catch {
        /* frozen is fine */
      }
    },
  };
  it.each(Object.keys(SCRIBBLES))("a controller that scribbles on %s changes nothing: not the other views, not the data, not the play", (what) => {
    const i = fixedInput(7, 16000);
    const who = run(i).players[0]?.id as string; // index 0 asks first, so his scribbles would reach every later view
    const mk = (scribble: boolean): Controller => ({
      decide: (v: PlayerView): Intent => {
        if (scribble)
          (SCRIBBLES[what] as (v: PlayerView, w: (o: unknown, k: string, val: unknown) => void) => void)(v, (o, k, val) => {
            try {
              (o as Record<string, unknown>)[k] = val;
            } catch {
              /* frozen is fine */
            }
          });
        return { move: { x: 0.5, y: 0.5 }, action: null, target: null };
      },
    });
    const d1 = structuredClone(data);
    const d2 = structuredClone(data);
    const calm = run(i, new Map([[who, mk(false)]]), d1);
    const scribbled = run(i, new Map([[who, mk(true)]]), d2);
    expect(JSON.stringify(d2)).toBe(JSON.stringify(d1));
    expect(recordBits(scribbled)).toEqual(recordBits(calm));
  });

  it("the view lists no rating by name", () => {
    const i = fixedInput(3);
    const seen = new Set<string>();
    const spy: Controller = {
      decide: (v) => {
        const visit = (o: unknown): void => {
          if (o !== null && typeof o === "object") for (const [k, x] of Object.entries(o)) {
              seen.add(k.toLowerCase());
              visit(x);
            }
        };
        visit(v);
        return { move: { x: 0, y: 1 }, action: null, target: null };
      },
    };
    run(i, { controllerFor: () => spy });
    for (const k of ["speed", "strength", "agility", "awareness", "tackling", "runblock", "runstop", "elusiveness", "ballsecurity", "rating", "ratings", "skills", "rng", "seed", "result", "future"]) expect(seen.has(k), k).toBe(false);
  });
});

describe("The why line comes only from events (Locked 6)", () => {
  const ev = (type: LiveEvent["type"], progress: number, swing: number, other: string | null = "b"): LiveEvent => ({ type, tick: 3, carrier: "a", other, progress, swing });
  const names = new Map([["a", "Ann"], ["b", "Bo"], ["c", "Cy"]]);

  it("over 1,500 plays every player named in the line is in the decisive event, and the number is that event's gain", () => {
    for (let k = 0; k < 1500; k++) {
      const r = run(fixedInput(k, 17000), undefined, data, false);
      const e = decisiveEvent(data.why, r.events);
      const names2 = r.players.filter((p) => r.why.includes(p.name)).map((p) => p.id);
      // Milestone 3: an event also carries the blocker in it, and the play's ending (a score, fumble
      // or out of bounds) is told after the decisive event when it is not that event (why.json tell).
      const end = toldEnding(data.why, r.events, e);
      const allowed = new Set([e?.carrier, e?.other, e?.blocker, end?.carrier, end?.other, end?.blocker].filter((x): x is string => x !== null && x !== undefined));
      // A name shared by two players counts for either.
      for (const id of names2) {
        const nm = r.players.find((p) => p.id === id)?.name;
        expect([...allowed].some((a) => r.players.find((p) => p.id === a)?.name === nm), `play ${k}: ${r.why}`).toBe(true);
      }
      if (e === null) expect(r.why).toMatch(/^(Gain of|No gain|Loss of)/);
    }
  }, 120000);

  it("each event's swing is the change in forward progress to the next event, the last to the whistle", () => {
    for (let k = 0; k < 400; k++) {
      const r = run(fixedInput(k, 18000), undefined, data, false);
      r.events.forEach((e, j) => {
        const next = r.events[j + 1];
        expect(e.swing).toBeCloseTo((next === undefined ? r.progress : next.progress) - e.progress, 9);
      });
    }
  });

  // Joseph's ruling 2026-12-25 (docs/DECISIONS.md, "Milestone 4: three trial changes approved for the
  // re-tune") replaced the largest swing: an event is worth what it won for its side, against par.
  it("the event worth the most to its side is decisive; a tie goes by why.json's order; a type with no template is never decisive", () => {
    const why = data.why;
    expect(why.par).toBe(4);
    expect(decisiveEvent(why, [ev("tackle", 2, 1), ev("outOfBounds", 4, 5)])?.type).toBe("outOfBounds");
    // Past par with nothing the offense did: nobody won it, so the line tells the ending, not the tackle.
    expect(decisiveEvent(why, [ev("outOfBounds", 4, 2), ev("tackle", 4, 2)])?.type).toBe("outOfBounds");
    // The cut is worth 6 yards (3 to 9), the hole 2 (1 to 3); the tackle in between them ends neither.
    expect(decisiveEvent(why, [ev("holeOpened", 1, 1), ev("cut", 3, 6), ev("tackle", 9, 0)])?.type).toBe("cut");
    // Three yards short of par is worth 3 to the defense, more than the hole's 1.
    expect(decisiveEvent(why, [ev("holeOpened", 0, 1), ev("tackle", 1, 0)])?.type).toBe("tackle");
    // Both worth 2: the order decides.
    expect(decisiveEvent(why, [ev("holeOpened", 0, 2), ev("tackle", 2, 0)])?.type).toBe(why.order.indexOf("tackle") < why.order.indexOf("holeOpened") ? "tackle" : "holeOpened");
    expect(decisiveEvent(why, [ev("handoff", 0, 50), ev("tackle", 2, 1)])?.type).toBe("tackle");
    expect(decisiveEvent(why, [ev("handoff", 0, 50)])).toBeNull();
    expect(renderWhy(why, [ev("handoff", 0, 50)], 3, names)).toBe("Gain of 3 yards.");
    expect(renderWhy(why, [ev("handoff", 0, 50)], 0, names)).toBe("No gain.");
    expect(renderWhy(why, [ev("handoff", 0, 50)], -2, names)).toBe("Loss of 2 yards.");
    expect(renderWhy(why, [ev("tackle", 3, 0)], 3, names)).toBe("Bo brought Ann down after 3 yards.");
  });

  it("a slot with no value throws a typed error and never falls back", () => {
    expect(() => renderWhy(data.why, [ev("tackle", 3, 0, null)], 3, names)).toThrow(LiveError);
    expect(() => renderWhy(data.why, [ev("tackle", 3, 0)], 3, new Map([["a", "Ann"]]))).toThrow(LiveError);
  });
});
