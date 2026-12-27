// Live play spike, milestone 4: the faults the playtest found (docs/PLAYTEST_LIVE_M4.md) and their
// fixes (docs/DECISIONS.md, "Milestone 4: after the playtest"). Each test fails on the code before
// its fix.

import { describe, expect, it } from "vitest";
import type { Player, TeamPool } from "../../../shared/src/engine";
import { createAiController, createWorld, renderWhy, runLiveInsideRun, type Controller, type LiveEvent, type LiveInput, type LiveRecord, type PlayerView } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { step } from "../../src/live/step";
import type { World } from "../../src/live/world";
import { fixedInput, FORMATIONS, lineDepth, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const ir = data.insideRun;

/** Runs the play and hands `see` the world as each tick's intents were decided, then steps it. */
function replay(input: LiveInput, see: (w: World, t: LiveRecord["ticks"][number]) => void): World {
  const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
  const w = createWorld(input, Rng.fromSeed(input.seed), data);
  for (const t of rec.ticks.slice(1)) {
    see(w, t);
    step(w, t.intents);
  }
  return w;
}

const apart = (w: World, i: number, j: number): number => Math.hypot((w.x[i] as number) - (w.x[j] as number), (w.y[i] as number) - (w.y[j] as number));

describe("a blocker with nobody left to block", () => {
  it("goes after a free defender within a climb's reach, never a deep man", () => {
    const bad: string[] = [];
    let hunted = 0;
    for (let k = 0; k < 520; k++) {
      const input: LiveInput = { ...fixedInput(k, 801000), yardLine100: 50 };
      replay(input, (w, t) => {
        t.intents.forEach((it, i) => {
          const job = w.assignment[i];
          if (w.side[i] !== "O" || it.action !== "engage" || it.target === null || it.target === job?.target || it.target === job?.then) return;
          hunted++;
          const d = apart(w, i, w.index.get(it.target) as number);
          if (d > ir.block.searchYards + 1e-9) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${d.toFixed(1)} yd`);
        });
      });
    }
    expect(hunted).toBeGreaterThan(100);
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("a beaten defender", () => {
  it("who missed or was broken gets his speed back evenly while he may not tackle, not at once", () => {
    const bad: string[] = [];
    let ticks = 0;
    const tk = ir.tackle;
    for (let k = 0; k < 1040; k++) {
      const input: LiveInput = { ...fixedInput(k, 802000), yardLine100: 75 };
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const beat = new Map<number, { at: number; ticks: number }>();
      const rec = runLiveInsideRun(input, Rng.fromSeed(input.seed), data).record as LiveRecord;
      for (const t of rec.ticks.slice(1)) {
        step(w, t.intents);
        for (const [i, b] of beat) {
          const after = w.tick - 1 - b.at;
          if (after >= b.ticks || w.attached[i] === 1 || (w.blockA[i] as number) >= 0) {
            beat.delete(i);
            continue;
          }
          // A body on him this tick can still shove him.
          if (w.contact[i] === 1) continue;
          ticks++;
          // The tick's move was made after `after` ticks of getting his feet back, plus this one.
          const most = (w.top[i] as number) * (tk.missSpeedShare + ((1 - tk.missSpeedShare) * (after + 1)) / b.ticks);
          if ((w.speed[i] as number) > most + 1e-9) bad.push(`seed ${input.seed} tick ${w.tick} ${w.slot[i]}: ${(w.speed[i] as number).toFixed(1)} yd/s, at most ${most.toFixed(1)}`);
        }
        for (const e of w.tickEvents) {
          if (e.type !== "missedTackle" && e.type !== "brokenTackle") continue;
          beat.set(w.index.get(e.other as string) as number, { at: w.tick, ticks: e.type === "missedTackle" ? tk.missStunTicks : tk.brokenStunTicks });
        }
      }
    }
    expect(ticks).toBeGreaterThan(1000);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("falls behind: on under a tenth of runs of 10 yards or more one stays within 1.25 yards of a moving runner for a second", () => {
    let long = 0;
    let glued = 0;
    for (let k = 0; k < 5200; k++) {
      const input: LiveInput = { ...fixedInput(k, 803000), yardLine100: 75 };
      const run = runLiveInsideRun(input, Rng.fromSeed(input.seed), data);
      if (run.yards < 10) continue;
      long++;
      const beside = new Int32Array(22);
      const beaten = new Int32Array(22).fill(-1000);
      let most = 0;
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      for (const t of (run.record as LiveRecord).ticks.slice(1)) {
        step(w, t.intents);
        for (const e of w.tickEvents) if (e.type === "missedTackle" || e.type === "brokenTackle" || e.type === "cut") beaten[w.index.get(e.other as string) as number] = w.tick;
        if (w.handoffTick === null) continue;
        for (let i = 0; i < w.n; i++) {
          // Beaten in the last 2.5 s, whether or not he may try again by now: a short stun does not hide him.
          const on = w.side[i] === "X" && w.attached[i] === 0 && w.tick - (beaten[i] as number) <= 50 && apart(w, i, w.carrier) < 1.25 && (w.speed[w.carrier] as number) >= 4;
          beside[i] = on ? (beside[i] as number) + 1 : 0;
          most = Math.max(most, beside[i] as number);
        }
      }
      if (most >= 20) glued++;
    }
    // Before the fix: over half of them.
    expect(long).toBeGreaterThan(200);
    expect(glued / long).toBeLessThan(0.1);
  }, 60000);
});

describe("a defender before he reads the handoff", () => {
  it("does what he can see, whichever side is called", () => {
    const ai = createAiController(data);
    const bad: string[] = [];
    let asked = 0;
    for (let k = 0; k < 208; k++) {
      const input: LiveInput = { ...fixedInput(k, 804000), yardLine100: 50 };
      const w = createWorld(input, Rng.fromSeed(input.seed), data);
      const both: Controller = {
        decide(view) {
          const intent = ai.decide(view);
          const other = ai.decide({ ...view, handoff: { ...view.handoff, laneX: -view.handoff.laneX } });
          asked++;
          if (JSON.stringify(intent) !== JSON.stringify(other)) bad.push(`seed ${input.seed} tick ${view.tick} ${view.self.position}: ${JSON.stringify(intent.move)} against ${JSON.stringify(other.move)}`);
          return intent;
        },
      };
      runLiveInsideRun(input, Rng.fromSeed(input.seed), data, new Map(w.ids.filter((_, i) => w.side[i] === "X").map((id) => [id, both])));
    }
    expect(asked).toBeGreaterThan(10000);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("a linebacker's read step goes with the back's flow, straight up while the back stands", () => {
    let still = 0;
    let flowing = 0;
    for (let k = 0; k < 208; k++) {
      const input: LiveInput = { ...fixedInput(k, 805000), yardLine100: 50 };
      replay(input, (w, t) => {
        if (w.handoffTick !== null) return;
        t.intents.forEach((it, i) => {
          if (w.position[i] !== "LB" || (w.blockA[i] as number) >= 0) return;
          const back = w.vx[w.rb] as number;
          const what = `seed ${input.seed} tick ${w.tick} ${w.slot[i]}`;
          expect(Math.sign(it.move.x), what).toBeCloseTo(Math.sign(back), 9);
          expect(it.move.y, what).toBeLessThan(0);
          if (back === 0) still++;
          else flowing++;
        });
      });
    }
    expect(still).toBeGreaterThan(500);
    expect(flowing).toBeGreaterThan(500);
  });
});

describe("a big hit's why line", () => {
  const names = new Map([["c", "Ann Carrier"], ["d", "Dee Hitter"]]);
  /** A hit at `hit` yards, the runner down at `down`. */
  function line(hit: number, down: number, yards: number): string {
    const event = (type: LiveEvent["type"], tick: number, progress: number, swing: number): LiveEvent => ({ type, tick, carrier: "c", other: "d", blocker: null, lane: null, progress, swing });
    return renderWhy(data.why, [event("bigHit", 30, hit, down - hit), event("tackle", 32, down, 0)], yards, names, 50);
  }

  it("never says where he was at first contact: the runner goes down a yard on", () => {
    // Playtest seeds 300008222 (no gain, told as a loss of 1) and 300014859 (a gain of 1, told as at the line).
    for (const [hit, down, yards] of [[-0.51, -0.1, 0], [0.4, 0.9, 1], [-2.6, -1.6, -2]] as const) {
      expect(line(hit, down, yards)).toBe("Dee Hitter came free and laid a big hit on Ann Carrier.");
    }
  });
});

describe("the runner in traffic", () => {
  /** The runner 2 yards behind the line, heading (hx, up) at `speed`, with his own linemen at `men` (yards from him) and nobody else near. */
  function wants(speed: number, hx: number, men: readonly (readonly [number, number])[]): { x: number; y: number } {
    const input: LiveInput = { ...fixedInput(0, 806000), yardLine100: 60 };
    const w = createWorld(input, Rng.fromSeed(input.seed), data);
    const hy = Math.sqrt(1 - hx * hx);
    const linemen = w.position.flatMap((p, i) => (p === "OL" ? [i] : []));
    const players = w.ids.map((id, i) => {
      const man = men[linemen.indexOf(i)];
      const [x, y] = i === w.rb ? [0, -2] : man === undefined ? [25, -20 - i] : [man[0], man[1] - 2];
      return { id, side: w.side[i] as "O" | "X", position: w.position[i] as string, x, y, vx: i === w.rb ? speed * hx : 0, vy: i === w.rb ? speed * hy : 0, hasBall: i === w.rb, engaged: false };
    });
    const me = players[w.rb] as (typeof players)[number];
    const view: PlayerView = {
      tick: 30, tickMs: 50, players,
      self: { ...me, index: w.rb, hx, hy, status: "carrier", reactionMs: 0, cooldowns: { cut: 5 }, engagedWith: null },
      ball: { x: 0, y: -2, carrierId: me.id, handoffTick: 13 },
      handoff: w.handoff, goalLineY: 60, toGainY: 10, ownGoalLineY: -40, sidelineX: w.sidelineX, assignment: w.assignment[w.rb] as PlayerView["assignment"],
    };
    return createAiController(data).decide(view).move;
  }

  it("moving slowly between his own men, he holds the way he has picked", () => {
    // Playtest seed 300022278: 2.2 seconds of left, right, left, right between two of his linemen.
    for (const men of [[[0, 0.6], [0, -0.6]], [[-0.4, 0.7], [0.1, 0.7]]] as const) {
      expect(wants(1.2, -0.9, men).x).toBeLessThan(0);
      expect(wants(1.2, 0.9, men.map(([x, y]) => [-x, y] as const)).x).toBeGreaterThan(0);
    }
  });

  it("stuck against one, he feels for another way", () => {
    // Holding it for good, he crept between these three for 3.4 seconds (fun set, seed 5007061).
    const men = [[0.27, 0.48], [-0.4, -0.37], [0.42, -0.35]] as const;
    expect(wants(0.2, 0.98, men).x).toBeLessThan(0);
  });
});

describe("the bounce outside", () => {
  it("turns up at the bounce's width: nobody is strung out along the line toward the sideline", () => {
    // Playtest seed 820005895: 23 yards sideways behind the line at a lineman's pace, then the 14 s cap.
    const wide: string[] = [];
    let bounced = 0;
    const edge = ir.lanes.bounceAimX;
    for (let k = 0; k < 5200; k++) {
      const input: LiveInput = { ...fixedInput(k, 807000), yardLine100: 75 };
      let far = 0;
      const w = replay(input, (v) => {
        if (v.carrier === v.rb && (v.y[v.rb] as number) < 0) far = Math.max(far, Math.abs(v.x[v.rb] as number));
      });
      expect(w.tickCapped, `seed ${input.seed}`).toBe(false);
      if (far >= edge) bounced++;
      // At 45 degrees from the mesh's depth he is over the line within its depth again.
      if (far > edge - w.handoff.rb.y) wide.push(`seed ${input.seed}: ${far.toFixed(1)} yd`);
    }
    expect(bounced).toBeGreaterThan(20);
    expect(wide.length, wide.slice(0, 5).join(", ")).toBe(0);
  }, 60000);
});

describe("the second level's stagger", () => {
  it("keeps the box the call shows, man for man, in every front", () => {
    // Before: the extra safety was deeper than the box on 31% of Run Stuff snaps and 40% of Dime Cover 0
    // Blitz's, and a deep safety came up into it on 23% of Goal Line's.
    const bad: string[] = [];
    const { halfWidthYards, depthYards } = ir.box;
    const inBox = (x: number, y: number): boolean => Math.abs(x) <= halfWidthYards && y <= depthYards;
    for (const preset of PRESETS) {
      const front = data.fronts.presets[preset] as (typeof data.fronts.presets)[string];
      for (let k = 0; k < 400; k++) {
        const input: LiveInput = { ...fixedInput(k, 809000), preset, yardLine100: [50, 12, 3, 1][k % 4] as number };
        const w = createWorld(input, Rng.fromSeed(input.seed), data);
        let count = 0;
        for (let i = 0; i < w.n; i++) {
          if (w.side[i] !== "X") continue;
          const spot = front.spots[w.slot[i] as string] as { x: number; y: number };
          const now = inBox(w.x[i] as number, w.y[i] as number);
          if (now) count++;
          if (now !== inBox(spot.x, spot.y)) bad.push(`seed ${input.seed} ${preset}: ${w.slot[i]} called at ${spot.y}, lined up at ${(w.y[i] as number).toFixed(1)}`);
        }
        if (count !== front.box) bad.push(`seed ${input.seed} ${preset}: ${count} in the box, the call shows ${front.box}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("never stands a defender ahead of his own line, in every front and formation, from the 1 to the 99", () => {
    // Before: the random depth's floor was the ball. At the 1 a man stood exactly on it on 25% of snaps.
    const bad: string[] = [];
    let level = 0;
    for (const [f, formation] of FORMATIONS.entries()) {
      for (const [p, preset] of PRESETS.entries()) {
        const line = lineDepth(data, preset);
        expect(line, preset).toBeGreaterThan(0.31); // Clear of the ball's length (11 inches).
        for (let yardLine100 = 1; yardLine100 <= 99; yardLine100++) {
          for (let k = 0; k < (yardLine100 <= 5 ? 40 : 4); k++) {
            const input: LiveInput = { ...fixedInput(k, 812000 + 1000 * (f * 13 + p) + 40 * yardLine100), formation, preset, yardLine100 };
            const w = createWorld(input, Rng.fromSeed(input.seed), data);
            for (let i = 0; i < w.n; i++) {
              if (w.side[i] !== "X") continue;
              if ((w.y[i] as number) < line) bad.push(`seed ${input.seed} ${formation} ${preset} at the ${yardLine100}: ${w.slot[i]} at ${(w.y[i] as number).toFixed(2)}`);
              if (w.position[i] !== "DL" && w.y[i] === line) level++;
            }
          }
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    // Level with it is allowed, and it happens.
    expect(level).toBeGreaterThan(100);
  }, 60000);

  it("never stands a defender on another man at the snap, at any yard line", () => {
    const bad: string[] = [];
    const minGap = 2 * ir.body.radiusYards;
    for (const yardLine100 of [1, 2, 3, 5, 10, 50]) {
      for (let k = 0; k < 520; k++) {
        const input: LiveInput = { ...fixedInput(k, 808000), yardLine100 };
        const w = createWorld(input, Rng.fromSeed(input.seed), data);
        for (let i = 0; i < w.n; i++) for (let j = i + 1; j < w.n; j++) if (apart(w, i, j) < minGap - 1e-9) bad.push(`seed ${input.seed} at the ${yardLine100}, ${input.preset}: ${w.slot[i]} and ${w.slot[j]}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("the Goal Line front against Heavy", () => {
  it("gives up fewer touchdowns than Nickel Cover 3 at the 1, 2, 3 and 5", () => {
    // Before: its outside linebackers stood where Heavy's spare end blockers climb, and at the 2, 3 and 5
    // it gave up 57, 57 and 33% against Nickel Cover 3's 49, 45 and 19 (docs/DECISIONS.md, "Milestone 4:
    // nobody offside, and the Goal Line front").
    const PLAYS = 1000;
    for (const yardLine100 of [1, 2, 3, 5]) {
      const scored = (preset: string): number => {
        let td = 0;
        for (let k = 0; k < PLAYS; k++) {
          const input: LiveInput = { seed: 876000 + k, yardLine100, down: 1, distance: yardLine100, formation: "heavy", preset, offense: team(9300 + (k % 12)), defense: team(9400 + (k % 12)) };
          if (runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false }).endState === "touchdown") td++;
        }
        return td;
      };
      expect(scored("goalLine"), `at the ${yardLine100}`).toBeLessThan(scored("nickelCover3"));
    }
  }, 60000);
});

describe("what a back's ratings are worth", () => {
  it("strength alone, elusiveness alone and agility alone, 65 to 99 on teams of 65s, are each worth yards well above noise", () => {
    // Strength was worth 0.05 yards until the fourth re-tune (docs/DECISIONS.md, "Milestone 4: a running
    // back is not whistled, and Strength matters"). Each is a paired mean over 6,000 plays; the bound is
    // three standard errors of that mean, and at least 0.1 yards.
    const flat = (pool: TeamPool, high: string | null): TeamPool => {
      const at = (o: Readonly<Record<string, number>>, rb: boolean): Record<string, number> => Object.fromEntries(Object.keys(o).map((k) => [k, rb && k === high ? 99 : 65]));
      return { ...pool, players: pool.players.map((p) => ({ ...p, ratings: at(p.ratings, p.position === "RB") as Player["ratings"], skills: at(p.skills, p.position === "RB") })) };
    };
    const PAIRS = 12;
    const PLAYS = 3000;
    const pools = Array.from({ length: PAIRS }, (_, i) => [team(9300 + i), flat(team(9400 + i), null)] as const);
    const cells = [["shotgun", "nickelCover3"], ["underCenter", "baseCover3"]] as const;
    const yardsWith = (high: string | null): number[] => {
      const offenses = pools.map(([o]) => flat(o, high));
      return cells.flatMap(([formation, preset]) =>
        Array.from({ length: PLAYS }, (_, k) => {
          const input: LiveInput = { seed: 871000 + k, yardLine100: 75, down: 1, distance: 10, formation, preset, offense: offenses[k % PAIRS] as TeamPool, defense: (pools[k % PAIRS] as (typeof pools)[number])[1] };
          return runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false }).yards;
        }),
      );
    };
    const base = yardsWith(null);
    for (const rating of ["strength", "elusiveness", "agility"]) {
      const gain = yardsWith(rating).map((y, i) => y - (base[i] as number));
      const mean = gain.reduce((a, b) => a + b, 0) / gain.length;
      const se = Math.sqrt(gain.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (gain.length - 1) / gain.length);
      expect(mean, `${rating}: ${mean.toFixed(2)} yards, standard error ${se.toFixed(3)}`).toBeGreaterThan(Math.max(0.1, 3 * se));
      // The ruling's size for strength (docs/DECISIONS.md): 0.3 to 0.6 yards.
      if (rating === "strength") {
        expect(mean, `strength: ${mean.toFixed(2)} yards`).toBeGreaterThanOrEqual(0.3);
        expect(mean, `strength: ${mean.toFixed(2)} yards`).toBeLessThanOrEqual(0.6);
      }
    }
  }, 120000);
});
