// Live play spike, milestone 3 part A: criterion 3.1 (blocks, the carrier's read and cuts, tackle
// contests and the fumble are in, and every event type of the spec's set is emitted with ids and a
// tick over 20,000 plays) and 3.6 (a LiveRun converts to a PlayResult that step 3 applyPlay
// accepts on 10,000 generated scrimmage states, including a touchdown at the goal line, a safety
// from the own 1 and a lost fumble).

import { describe, expect, it } from "vitest";
import { applyPlay } from "../../src/game/machine";
import type { GameState } from "../../src/game/types";
import { liveRunToPlayResult, runLiveInsideRun, type Controller, type Intent, type LiveData, type LiveEventType, type LiveInput, type LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { real, scrimmage } from "../game/helpers";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const rules = real();
const headless = (input: LiveInput, d: LiveData = data, controllers?: Map<string, Controller>): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers, { record: false });
const still: Controller = { decide: (): Intent => ({ move: { x: 0, y: 0 }, action: null, target: null }) };

/** The spec's event set (The why line), plus the handoff and the tackle the play always had. */
const SPEC_EVENTS: readonly LiveEventType[] = ["holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "touchdown", "safety", "handoff", "tackle"];
const BLOCK_EVENTS: ReadonlySet<LiveEventType> = new Set(["holeOpened", "blockBeaten"]);
const TACKLE_EVENTS: ReadonlySet<LiveEventType> = new Set(["missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "tackle"]);

describe("3.1 the mechanics and the event set", () => {
  it("20,000 plays: every event type of the spec's set is emitted, every event carries its ids and a tick", () => {
    const counts: Partial<Record<LiveEventType, number>> = {};
    const bad: string[] = [];
    for (let k = 0; k < 20000; k++) {
      const r = headless(fixedInput(k, 60000));
      const ids = new Set(r.players.map((p) => p.id));
      const side = new Map(r.players.map((p) => [p.id, p.side]));
      for (const e of r.events) {
        counts[e.type] = (counts[e.type] ?? 0) + 1;
        const where = `play ${k} tick ${e.tick} ${e.type}`;
        if (!ids.has(e.carrier) || side.get(e.carrier) !== "O") bad.push(`${where}: carrier ${e.carrier}`);
        if (!(Number.isInteger(e.tick) && e.tick >= 1 && e.tick <= r.ticks)) bad.push(`${where}: tick out of the play`);
        if (BLOCK_EVENTS.has(e.type) && (e.other === null || side.get(e.other) !== "X" || e.blocker === undefined || side.get(e.blocker) !== "O")) bad.push(`${where}: needs a defender and a blocker`);
        if ((TACKLE_EVENTS.has(e.type) || e.type === "cut") && (e.other === null || side.get(e.other) !== "X")) bad.push(`${where}: needs the defender`);
        if ((e.type === "holeOpened" || e.type === "bounce") && e.lane === undefined) bad.push(`${where}: needs its lane`);
        if (e.type === "bounce" && e.lane !== "bounce") bad.push(`${where}: lane ${e.lane}`);
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
    for (const t of SPEC_EVENTS) expect(counts[t] ?? 0, t).toBeGreaterThan(0);
  }, 600000);

  it("a stuff is a tackle at or behind the line, on the same tick and by the same tackler", () => {
    for (let k = 0; k < 2000; k++) {
      const r = headless(fixedInput(k, 61000));
      const tackle = r.events.find((e) => e.type === "tackle");
      const stuffed = r.events.find((e) => e.type === "stuffed");
      if (tackle !== undefined && tackle.progress <= data.insideRun.tackle.stuffedMaxYards) expect(stuffed, `play ${k}`).toMatchObject({ tick: tackle.tick, other: tackle.other });
      else expect(stuffed, `play ${k}`).toBeUndefined();
    }
  }, 120000);

  it("a fumble comes only at a tackle, on its tick, and ends the play fumbleLost, fumbleRetained or (retained behind the goal line) safety", () => {
    let fumbles = 0;
    for (let k = 0; k < 6000; k++) {
      const r = headless(fixedInput(k, 62000));
      const f = r.events.find((e) => e.type === "fumble");
      if (f === undefined) {
        expect(r.endState).not.toMatch(/^fumble/);
        continue;
      }
      fumbles++;
      const tackle = r.events.find((e) => e.type === "tackle");
      expect(tackle?.tick, `play ${k}`).toBe(f.tick);
      expect(f.other).toBe(tackle?.other);
      expect(["fumbleLost", "fumbleRetained", "safety"]).toContain(r.endState);
    }
    expect(fumbles).toBeGreaterThan(0);
  }, 120000);
});

/** A league state with the ball at `spot` (its own goal line is 0): any down, distance, quarter and clock. */
function state(k: number): GameState {
  const spot = 1 + (k % 99);
  const goalToGo = spot >= 90 && k % 3 !== 0;
  const distance = goalToGo ? 100 - spot : Math.min(1 + ((k * 7) % 15), 99 - spot);
  return scrimmage({ spot, down: 1 + ((k * 3) % 4), distance, goalToGo, period: 1 + (k % 4), clock: 1 + ((k * 37) % 900), possession: k % 2 === 0 ? "home" : "away" }, rules);
}

describe("3.6 a LiveRun converts to a PlayResult that step 3 accepts", () => {
  it("10,000 generated scrimmage states: applyPlay accepts every converted run", () => {
    const ends: Record<string, number> = {};
    const bad: string[] = [];
    for (let k = 0; k < 10000; k++) {
      const s = state(k);
      const input: LiveInput = { ...fixedInput(k, 70000), yardLine100: 100 - s.spot, down: s.down, distance: s.distance };
      const r = headless(input);
      ends[r.endState] = (ends[r.endState] ?? 0) + 1;
      try {
        applyPlay(s, rules, liveRunToPlayResult(r, input, data));
      } catch (e) {
        if (bad.length < 10) bad.push(`state ${k} (spot ${s.spot}, ${r.endState}, ${r.yards} yd): ${String(e)}`);
      }
    }
    expect(bad).toEqual([]);
    expect(Object.values(ends).reduce((a, b) => a + b, 0)).toBe(10000);
  }, 600000);

  it("a touchdown at the goal line: from the 1, defenders still, six points and the try", () => {
    const s = scrimmage({ spot: 99, distance: 1, goalToGo: true }, rules);
    const input: LiveInput = { seed: 4, yardLine100: 1, down: 1, distance: 1, formation: "underCenter", preset: "goalLine", offense: team(1), defense: team(2) };
    const ids = headless(input).players;
    const r = headless(input, data, new Map(ids.filter((p) => p.side === "X").map((p) => [p.id, still])));
    expect(r.endState).toBe("touchdown");
    const play = liveRunToPlayResult(r, input, data);
    expect(play).toMatchObject({ kind: "run", touchdown: true, end: { possession: "offense" } });
    const after = applyPlay(s, rules, play);
    expect(after.score.home - s.score.home).toBe(6);
    expect(after.phase).toBe("try");
  });

  it("a safety from the own 1: the back is downed in his own end zone, two points to the defense", () => {
    const s = scrimmage({ spot: 1 }, rules);
    const input: LiveInput = { seed: 6, yardLine100: 99, down: 1, distance: 10, formation: "underCenter", preset: "baseCover3", offense: team(1), defense: team(2) };
    const ids = headless(input).players;
    const rb = ids.find((p) => p.position === "RB")?.id as string;
    const ctl = new Map(ids.filter((p) => p.side === "X").map((p) => [p.id, still]));
    let had = false;
    ctl.set(rb, {
      decide: (v) => {
        had = had || v.self.hasBall;
        return had ? { move: { x: 0, y: -1 }, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null };
      },
    });
    const r = headless(input, data, ctl);
    expect(r.endState).toBe("safety");
    const after = applyPlay(s, rules, liveRunToPlayResult(r, input, data));
    expect(after.score.away - s.score.away).toBe(2);
  });

  it("a lost fumble: possession changes at the spot of the tackle; in his own end zone it is the defense's touchdown", () => {
    // Every tackle fumbles and the defense always recovers (a data override for the test only).
    const fumbly = structuredClone(data);
    (fumbly.insideRun.fumble as { base: number; lostShare: number }).base = 1;
    (fumbly.insideRun.fumble as { base: number; lostShare: number }).lostShare = 1;
    (fumbly.insideRun.fumble as { bySecurity: unknown }).bySecurity = [[0, 1]];
    (fumbly.insideRun.fumble as { byHit: unknown }).byHit = [[0, 1]];
    let field = 0;
    let endZone = 0;
    for (let k = 0; k < 400 && (field === 0 || endZone === 0); k++) {
      const spot = k % 2 === 0 ? 40 : 1;
      const s = scrimmage({ spot }, rules);
      const input: LiveInput = { ...fixedInput(k, 80000), yardLine100: 100 - spot, down: 1, distance: 10, formation: FORMATIONS[k % 4] as LiveInput["formation"], preset: PRESETS[k % 13] as string };
      // From the own 1 the back retreats after the handoff, so the defense tackles him in his own end zone.
      let ctl: Map<string, Controller> | undefined;
      if (spot === 1) {
        const rb = headless(input, fumbly).players.find((p) => p.position === "RB")?.id as string;
        let had = false;
        ctl = new Map([[rb, { decide: (v) => ((had = had || v.self.hasBall), had ? { move: { x: 0, y: -0.4 }, action: null, target: null } : { move: { x: v.handoff.rb.x - v.self.x, y: v.handoff.rb.y - v.self.y }, action: null, target: null }) }]]);
      }
      const r = headless(input, fumbly, ctl);
      if (r.endState !== "fumbleLost") continue;
      const play = liveRunToPlayResult(r, input, fumbly);
      expect(play.turnover).toBe("fumble");
      const after = applyPlay(s, rules, play);
      if (r.progress < input.yardLine100 - 100) {
        endZone++;
        expect(after.score.away - s.score.away).toBe(6);
      } else {
        field++;
        expect(after.possession).toBe("away");
        // Short of his goal line by under half a yard rounds onto it; the ball is spotted at the 1.
        expect(after.spot).toBe(100 - Math.max(1, spot + r.yards));
      }
    }
    expect(field).toBeGreaterThan(0);
    expect(endZone).toBeGreaterThan(0);
  }, 120000);
});
