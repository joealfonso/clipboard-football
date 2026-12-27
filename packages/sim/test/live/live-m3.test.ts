// Live play spike, milestone 3: criteria 3.1 (blocks, carrier reads, tackle contests, fumble and the
// event set are in; over 20,000 plays every event type is emitted and every event carries ids and a
// tick) and 3.6 (a LiveRun converts to a step 3 PlayResult that applyPlay accepts on 10,000
// generated scrimmage states, including a touchdown at the goal line, a safety from the own 1 and a
// lost fumble).

import { describe, expect, it } from "vitest";
import { applyPlay } from "../../src/game/machine";
import type { GameState } from "../../src/game/types";
import { createWorld, decisiveEvent, liveRunToPlayResult, runLiveInsideRun, tableAt, type Controller, type LiveData, type LiveEventType, type LiveInput, type LiveRecord, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { scrimmage } from "../game/helpers";
import { randomGame } from "../support/random-game";
import { loadRules } from "../support/rules";
import { deepLimit, digest, FORMATIONS, fixedInput, lineDepth, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const run = (input: LiveInput, controllers?: Map<string, Controller>, d: LiveData = data, record = false): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers, { record });
const still: Controller = { decide: () => ({ move: { x: 0, y: 0 }, action: null, target: null }) };

/** The spec's event set (The why line), and the milestone 1 events still in use (tickCap is the cap's safeguard, forced in live-run.test.ts). */
const SPEC_EVENTS: readonly LiveEventType[] = ["holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "touchdown", "safety"];
const M1_EVENTS: readonly LiveEventType[] = ["handoff", "tackle", "outOfBounds"];
/** Events about a defender: the defender is in `other`. */
const WITH_DEFENDER: ReadonlySet<LiveEventType> = new Set(["blockBeaten", "cut", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "tackle"]);

describe("3.1 the event set over 20,000 plays", () => {
  it("every event type is emitted at least once, and every event carries its ids and a tick inside the play", () => {
    const seen = new Map<LiveEventType, number>();
    const bad: string[] = [];
    for (let k = 0; k < 20000; k++) {
      const input = fixedInput(k, 60000);
      const r = run(input);
      const side = new Map(r.players.map((p) => [p.id, p.side]));
      for (const e of r.events) {
        seen.set(e.type, (seen.get(e.type) ?? 0) + 1);
        const where = `play ${k} ${e.type} at ${e.tick}`;
        if (!Number.isInteger(e.tick) || e.tick < 0 || e.tick > r.ticks) bad.push(`${where}: tick outside the play`);
        if (side.get(e.carrier) !== "O") bad.push(`${where}: carrier ${e.carrier} is not an offensive player on the field`);
        if (e.other !== null && !side.has(e.other)) bad.push(`${where}: other ${e.other} is not on the field`);
        if (e.blocker !== null && e.blocker !== undefined && side.get(e.blocker) !== "O") bad.push(`${where}: blocker ${e.blocker} is not an offensive player`);
        if (WITH_DEFENDER.has(e.type) && (e.other === null || side.get(e.other) !== "X")) bad.push(`${where}: no defender in other`);
        if (e.type === "blockBeaten" && (e.blocker === null || e.blocker === undefined)) bad.push(`${where}: no blocker`);
        if ((e.type === "holeOpened" || e.type === "bounce") && (e.lane === null || e.lane === undefined)) bad.push(`${where}: no lane`);
        if (e.type === "holeOpened" && e.other !== null && (e.blocker === null || e.blocker === undefined)) bad.push(`${where}: a held defender without his blocker`);
      }
      if (bad.length > 20) break;
    }
    expect(bad.slice(0, 20)).toEqual([]);
    const missing = [...SPEC_EVENTS, ...M1_EVENTS].filter((t) => !seen.has(t));
    expect(missing).toEqual([]);
  }, 300000);

  it("the record's events are the run's, in order, each on its own tick", () => {
    for (let k = 0; k < 300; k++) {
      const r = run(fixedInput(k, 61000), undefined, data, true);
      const rec = r.record as LiveRecord;
      expect(rec.ticks.flatMap((t) => t.events)).toEqual([...r.events]);
      rec.ticks.forEach((t, i) => {
        for (const e of t.events) expect(e.tick).toBe(i);
      });
    }
  });

  it("stuffed comes with the tackle that stopped him at or behind the line, never on a gain", () => {
    for (let k = 0; k < 3000; k++) {
      const r = run(fixedInput(k, 62000));
      const s = r.events.find((e) => e.type === "stuffed");
      if (s === undefined) continue;
      const t = r.events.find((e) => e.type === "tackle");
      expect(t?.tick, `play ${k}`).toBe(s.tick);
      expect(t?.other, `play ${k}`).toBe(s.other);
      expect(r.yards, `play ${k}`).toBeLessThanOrEqual(0);
      expect(r.endState).toBe("tackled");
    }
  });

  it("a fumble ends the play at the spot, lost or kept, and only at tackle contact (the hitter is within reach)", () => {
    let fumbles = 0;
    for (let k = 0; k < 6000; k++) {
      const r = run(fixedInput(k, 63000), undefined, data, true);
      const f = r.events.find((e) => e.type === "fumble");
      if (f === undefined) continue;
      fumbles++;
      expect(["fumbleLost", "fumbleRetained", "safety"]).toContain(r.endState);
      expect(r.ticks).toBe(f.tick);
      const rec = r.record as LiveRecord;
      const at = rec.ticks[f.tick] as LiveRecord["ticks"][number];
      const ci = rec.players.findIndex((p) => p.id === f.carrier);
      const hi = rec.players.findIndex((p) => p.id === f.other);
      const d = Math.hypot((at.positions[2 * ci] as number) - (at.positions[2 * hi] as number), (at.positions[2 * ci + 1] as number) - (at.positions[2 * hi + 1] as number));
      expect(d).toBeLessThanOrEqual(data.insideRun.tackle.radiusYards + 1e-9);
    }
    expect(fumbles).toBeGreaterThan(0);
  }, 120000);
});

describe("a ball short of a goal line never rounds onto it (code review 2026-12-18, flag 1)", () => {
  it("from the 1, 2 and 3 and the own 1: a non-scoring play's yards stay in the field, and the PlayResult and the why line read the same yards", () => {
    let near = 0;
    for (const yl of [1, 2, 3, 99]) {
      for (let k = 0; k < 1500; k++) {
        const input: LiveInput = { ...fixedInput(k, 65000 + yl * 10000), yardLine100: yl };
        const r = run(input);
        if (r.endState === "touchdown" || r.endState === "safety") continue;
        if (r.endState === "fumbleLost" && r.progress < yl - 100) continue;
        const where = `yard line ${yl} play ${k} ${r.endState} progress ${r.progress.toFixed(2)}`;
        expect(r.yards, where).toBeLessThanOrEqual(yl - 1);
        expect(r.yards, where).toBeGreaterThanOrEqual(yl - 99);
        if (r.progress > yl - 0.5 || r.progress < yl - 99.5) near++;
        const play = liveRunToPlayResult(r, input, data);
        expect(play.end.spot, where).toBe(100 - yl + r.yards);
        const e = decisiveEvent(data.why, r.events);
        if (e?.type === "tackle") expect(r.why, where).toContain(r.yards === 0 ? "no gain" : `${Math.abs(r.yards)} yard`);
      }
    }
    // The case the flag found is exercised: some balls stopped within half a yard of a goal line.
    expect(near).toBeGreaterThan(0);
  }, 120000);
});

describe("outcome numbers live in inside-run.json (code review 2026-12-18, flag 2; Locked decision 7)", () => {
  /** The fixed plays' digest (200 of them, or `plays`) with one knob changed on a copy of the data. */
  const digestWith = (change: (d: { insideRun: Record<string, Record<string, unknown>> }) => void, plays = 200): string => {
    const d = structuredClone(data);
    change(d as unknown as { insideRun: Record<string, Record<string, unknown>> });
    return digest(Array.from({ length: plays }, (_, k) => run(fixedInput(k, 66000), undefined, d, true)));
  };
  const base = digestWith(() => {});

  it.each([
    ["block.washCenterYards", (d: { insideRun: Record<string, Record<string, unknown>> }) => ((d.insideRun["block"] as Record<string, unknown>)["washCenterYards"] = 3)],
    ["block.searchYards", (d: { insideRun: Record<string, Record<string, unknown>> }) => ((d.insideRun["block"] as Record<string, unknown>)["searchYards"] = 0)],
    ["block.searchBehindYards", (d: { insideRun: Record<string, Record<string, unknown>> }) => ((d.insideRun["block"] as Record<string, unknown>)["searchBehindYards"] = 30)],
    ["lanes.commitHeadingY", (d: { insideRun: Record<string, Record<string, unknown>> }) => ((d.insideRun["lanes"] as Record<string, unknown>)["commitHeadingY"] = 0.99)],
  ])("%s is read by the sim: changing it changes the 200 fixed plays", (_, change) => {
    expect(digestWith(change)).not.toBe(base);
  }, 60000);

  it("block.dropYards is read by the sim: at 1.25, just over engageYards, it changes the fixed plays", () => {
    // A blocker seldom drifts that far and still holds his man: about 1 play in 75, so 2,000 plays, not 200.
    expect(digestWith((d) => ((d.insideRun["block"] as Record<string, unknown>)["dropYards"] = 1.25), 2000)).not.toBe(digestWith(() => {}, 2000));
  }, 60000);

  it("block.driveAt is read (code review flag 3): a defender driven back gets no arm tackle, so every held defender driven changes the plays", () => {
    expect(digestWith((d) => ((d.insideRun["block"] as Record<string, unknown>)["driveAt"] = -1))).not.toBe(base);
  }, 60000);

  it("a skill a player does not have counts as ratings.average, the center of ratings.edge", () => {
    const d = structuredClone(data);
    const r = d.insideRun.ratings as unknown as { average: number; edge: [number, number][] };
    r.average = 80;
    r.edge = [[30, -1], [80, 0], [99, 1]];
    const input = fixedInput(0, 66000);
    const w = createWorld(input, Rng.fromSeed(input.seed), d);
    const qb = w.players.findIndex((p) => p.position === "QB");
    expect(w.players[qb]?.skills["ballSecurity"]).toBeUndefined();
    expect(w.ballSec[qb]).toBe(tableAt(d.insideRun.fumble.byBallSecurity, 80));
  });
});

describe("calibration mechanics read their knobs (milestone 3 calibration)", () => {
  const digestWith = (change: (ir: Record<string, Record<string, unknown>>) => void): string => {
    const d = structuredClone(data);
    change(d.insideRun as unknown as Record<string, Record<string, unknown>>);
    return digest(Array.from({ length: 200 }, (_, k) => run(fixedInput(k, 67000), undefined, d, true)));
  };
  const base = digestWith(() => {});

  it.each([
    ["carrier.pressEffort and pressUntilY", (ir: Record<string, Record<string, unknown>>) => { (ir["carrier"] as Record<string, unknown>)["pressEffort"] = 0.5; (ir["carrier"] as Record<string, unknown>)["pressUntilY"] = 3; }],
    ["carrier.speedShare", (ir: Record<string, Record<string, unknown>>) => { (ir["carrier"] as Record<string, unknown>)["speedShare"] = 0.8; }],
    ["defense.fillToGainShare", (ir: Record<string, Record<string, unknown>>) => { (ir["defense"] as Record<string, unknown>)["fillYards"] = 6; (ir["defense"] as Record<string, unknown>)["fillToGainShare"] = 0.1; }],
    ["tackle.fallByCarry", (ir: Record<string, Record<string, unknown>>) => { (ir["tackle"] as Record<string, unknown>)["fallByCarry"] = [[0, 1]]; }],
  ])("%s is read: changing it changes the 200 fixed plays", (_, change) => {
    expect(digestWith(change)).not.toBe(base);
  }, 60000);

  it("the second level's stagger: each defensive back's snap depth and reaction move off the front's by his own draw, inside the field; without it every one starts on his spot", () => {
    const spreadData = (depth: number, ms: number): LiveData => {
      const d = structuredClone(data);
      const def = d.insideRun.defense as unknown as Record<string, number>;
      def["dbDepthSpreadYards"] = depth;
      def["dbReactionSpreadMs"] = ms;
      return d;
    };
    const flat = spreadData(0, 0);
    const spread = spreadData(3, 200);
    const sd = (v: readonly number[]): number => {
      const m = v.reduce((a, c) => a + c, 0) / v.length;
      return Math.sqrt(v.reduce((a, c) => a + (c - m) * (c - m), 0) / v.length);
    };
    const offFlat: number[] = [];
    const offSpread: number[] = [];
    const reactFlat: number[] = [];
    const reactSpread: number[] = [];
    // 200 plays over every yard line, then every front at the 1, 3, 5, 10 and 20.
    const inputs = Array.from({ length: 200 }, (_, k): LiveInput => ({ ...fixedInput(k, 68000), yardLine100: 1 + ((k * 7) % 99) }));
    for (const yardLine100 of [1, 3, 5, 10, 20]) for (const preset of PRESETS) inputs.push({ ...fixedInput(inputs.length, 68000), yardLine100, preset });
    for (const input of inputs) {
      const spots = data.fronts.presets[input.preset]?.spots as Record<string, { y: number }>;
      const a = createWorld(input, Rng.fromSeed(input.seed), flat);
      const b = createWorld(input, Rng.fromSeed(input.seed), spread);
      a.players.forEach((p, i) => {
        if (p.position !== "CB" && p.position !== "S") return;
        const limit = deepLimit(data, input, a.slot[i] as string);
        const spotY = Math.min(spots[a.slot[i] as string]?.y as number, limit);
        offFlat.push((a.y[i] as number) - spotY);
        offSpread.push((b.y[i] as number) - spotY);
        reactFlat.push(a.reactionMs[i] as number);
        reactSpread.push(b.reactionMs[i] as number);
        expect(b.y[i]).toBeGreaterThanOrEqual(lineDepth(data, input.preset));
        expect(b.y[i]).toBeLessThanOrEqual(limit);
      });
    }
    expect(offFlat.every((v) => v === 0)).toBe(true);
    expect(sd(offSpread)).toBeGreaterThan(0.5);
    expect(sd(reactSpread)).toBeGreaterThan(sd(reactFlat) + 20);
  });

  it("a fall forward never lands on or past the goal line short of a touchdown: from the 3 with a 5-yard fall, a tackle keeps at most 2 yards and the rest score", () => {
    const d = structuredClone(data);
    (d.insideRun.tackle as unknown as Record<string, unknown>)["fallByCarry"] = [[0, 5]];
    const ends: Record<string, number> = {};
    for (let k = 0; k < 200; k++) {
      const r = run({ ...fixedInput(k, 67500), yardLine100: 3, distance: 3 }, undefined, d);
      ends[r.endState] = (ends[r.endState] ?? 0) + 1;
      if (r.endState === "tackled") {
        expect(r.yards, `play ${k} progress ${r.progress}`).toBeLessThanOrEqual(2);
        expect(r.progress).toBeLessThan(3);
      }
      if (r.endState === "touchdown") expect(r.yards).toBe(3);
    }
    expect(ends["touchdown"] ?? 0).toBeGreaterThan(0);
  }, 60000);
});

/** Scrimmage states from step 3's random-game generator, as the engine's contract test samples them. */
function scrimmageStates(n: number): GameState[] {
  const { rules, hash } = loadRules();
  const out: GameState[] = [];
  for (let g = 0; out.length < n; g++) {
    const game = randomGame(rules, { gameType: g % 2 === 0 ? "regularSeason" : "postseason", seed: 8100 + g, rulesHash: hash }, 9100 + g);
    for (const s of game.states) if (s.phase === "scrimmage" && s.result === null) out.push(s);
  }
  return out.slice(0, n);
}

const inputFor = (s: GameState, k: number): LiveInput => ({
  seed: 70000 + k,
  yardLine100: 100 - s.spot,
  down: s.down,
  distance: s.distance,
  formation: FORMATIONS[k % 4] as LiveInput["formation"],
  preset: PRESETS[Math.floor(k / 4) % PRESETS.length] as string,
  offense: team(9200 + (k % 6)),
  defense: team(9300 + ((k * 5) % 6)),
});

describe("3.6 a LiveRun is a PlayResult step 3 accepts", () => {
  const { rules } = loadRules();

  it("10,000 generated scrimmage states: applyPlay accepts every converted run", () => {
    const states = scrimmageStates(10000);
    expect(states).toHaveLength(10000);
    const failures: string[] = [];
    const ends: Record<string, number> = {};
    states.forEach((s, k) => {
      const input = inputFor(s, k);
      const r = run(input);
      const play = liveRunToPlayResult(r, input, data);
      ends[r.endState] = (ends[r.endState] ?? 0) + 1;
      try {
        applyPlay(s, rules, play);
      } catch (e) {
        if (failures.length < 10) failures.push(`${(e as Error).message} :: spot ${s.spot} ${r.endState} ${JSON.stringify({ ...play, detail: undefined })}`);
      }
    });
    expect(failures).toEqual([]);
    expect(ends["tackled"]).toBeGreaterThan(0);
  }, 300000);

  it("a touchdown at the goal line: six points for the offense and a try", () => {
    const s = scrimmage({ spot: 99, distance: 1, goalToGo: true });
    const input: LiveInput = { ...inputFor(s, 1), seed: 4 };
    const defenders = new Map(run(input).players.filter((p) => p.side === "X").map((p) => [p.id, still]));
    const r = run(input, defenders);
    expect(r.endState).toBe("touchdown");
    expect(r.yards).toBe(1);
    const play = liveRunToPlayResult(r, input, data);
    expect(play).toMatchObject({ kind: "run", touchdown: true, end: { possession: "offense" } });
    const after = applyPlay(s, rules, play);
    expect(after.score.home - s.score.home).toBe(6);
    expect(after.phase).toBe("try");
  });

  it("a safety from the own 1: two points for the defense and a free kick", () => {
    const s = scrimmage({ spot: 1 });
    const input: LiveInput = { ...inputFor(s, 2), seed: 6, formation: "underCenter" };
    const ids = run(input).players;
    const rb = ids.find((p) => p.position === "RB")?.id as string;
    const ctl = new Map(ids.filter((p) => p.side === "X").map((p) => [p.id, still]));
    let had = false;
    ctl.set(rb, { decide: (v) => ((had = had || v.self.hasBall), had ? { move: { x: 0, y: -1 }, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null }) });
    const r = run(input, ctl);
    expect(r.endState).toBe("safety");
    const play = liveRunToPlayResult(r, input, data);
    const after = applyPlay(s, rules, play);
    expect(after.score.away - s.score.away).toBe(2);
    expect(after.phase).toBe("kickoff");
    expect(after.safetyKick).toBe(true);
  });

  it("a lost fumble: the defense takes the ball at the spot (fumbles forced by data: every hit fumbles and is lost)", () => {
    const d = structuredClone(data);
    (d.insideRun.fumble as { perHit: number; lostShare: number }).perHit = 1;
    (d.insideRun.fumble as { perHit: number; lostShare: number }).lostShare = 1;
    let checked = 0;
    for (let k = 0; k < 40 && checked < 10; k++) {
      const s = scrimmage({ spot: 20 + k * 2 });
      const input = inputFor(s, k);
      const r = run(input, undefined, d);
      if (r.endState !== "fumbleLost") continue;
      checked++;
      expect(r.events.some((e) => e.type === "fumble")).toBe(true);
      const play = liveRunToPlayResult(r, input, d);
      expect(play).toMatchObject({ kind: "run", turnover: "fumble", end: { possession: "defense", spot: s.spot + r.yards } });
      const after = applyPlay(s, rules, play);
      expect(after.possession).toBe("away");
      expect(after.phase).toBe("scrimmage");
      expect(after.spot).toBe(100 - (s.spot + r.yards));
    }
    expect(checked).toBe(10);
  });

  it("a fumble lost in the offense's own end zone is a defensive touchdown (every hit fumbles and is lost; the back stands in his end zone after the handoff)", () => {
    const d = structuredClone(data);
    // Every hit, soft ones too: the chance is perHit times the back's hands and the hit's force.
    Object.assign(d.insideRun.fumble, { perHit: 1, lostShare: 1, byBallSecurity: [[0, 1]], byForce: [[0, 1]] });
    // He stands until he is hit: no whistle for stopped progress before it.
    Object.assign(d.insideRun.clock, { stoppedTicks: d.insideRun.clock.maxTicks });
    const s = scrimmage({ spot: 1 });
    const input: LiveInput = { ...inputFor(s, 3), seed: 8, formation: "underCenter" };
    const rb = run(input, undefined, d).players.find((p) => p.position === "RB")?.id as string;
    let had = false;
    const stand: Controller = { decide: (v) => ((had = had || v.self.hasBall), had ? { move: { x: 0, y: 0 }, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null }) };
    const r = run(input, new Map([[rb, stand]]), d);
    expect(r.endState).toBe("fumbleLost");
    expect(r.progress).toBeLessThan(-1);
    const play = liveRunToPlayResult(r, input, d);
    expect(play).toMatchObject({ turnover: "fumble", touchdown: true, end: { possession: "defense" } });
    expect(applyPlay(s, rules, play).score.away - s.score.away).toBe(6);
  });

  it("seconds are the play's ticks in whole seconds; out of bounds is flagged; the why rides in detail", () => {
    for (let k = 0; k < 300; k++) {
      const input = fixedInput(k, 64000);
      const r = run(input);
      const play = liveRunToPlayResult(r, input, data);
      expect(play.seconds).toBe(Math.round((r.ticks * data.insideRun.clock.tickMs) / 1000));
      expect(play.outOfBounds === true).toBe(r.endState === "outOfBounds");
      expect(play.detail?.["why"]).toBe(r.why);
      if (r.endState === "tackled" || r.endState === "whistled" || r.endState === "fumbleRetained" || r.endState === "outOfBounds") expect(play.end.spot).toBe(Math.max(1, Math.min(99, 100 - input.yardLine100 + r.yards)));
    }
  });
});
