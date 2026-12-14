// Live play spike, milestone 2, written from the spec (docs/specs/spike-live-play-sim.md, Display
// and criteria 2.1 to 2.4). Fills the gaps in live-viewer.test.ts: records near both goal lines and
// ending out of bounds draw without error, the adapter's frame is checked against football and not
// against its own formula, the adapter reads the record and decides nothing (a doctored record
// moves the timeline, the record is not touched), and the page puts the seed and the why line
// from the reply on the screen.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { LiveRecord } from "../../sim/src/live/types";
import { keyTimes, LIVE_VIEW, recordToTimeline } from "../dev/live-adapter";
import type { LiveReply, LiveRequest } from "../dev/live-protocol";
import { DEFAULT_REQUEST, frameOptsOf, resultLine, sceneOf } from "../dev/live-viewer";
import { drawField, drawFrame, type View } from "../src/ui/field";
import { followCamera } from "../src/ui/layout";
import { at } from "../src/ui/timeline";
import { liveHost } from "./live-support";

const host = liveHost();
const ok = (r: LiveReply): LiveReply & { ok: true } => {
  if (!r.ok) throw new Error(r.message);
  return r;
};
const play = (over: Partial<LiveRequest>): LiveReply & { ok: true } => ok(host.handle({ ...DEFAULT_REQUEST, ...over }));
const ready = host.ready;
if (!ready.ready) throw new Error(ready.message);
const FORMATIONS = ready.formations;
const PRESETS = ready.presets;

function drawAll(rec: LiveRecord): number {
  const tl = recordToTimeline(rec);
  let calls = 0;
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, font: "10px sans-serif" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        calls++;
        for (const a of args) if (typeof a === "number" && !Number.isFinite(a)) throw new Error(`${prop} got ${a}`);
      };
    },
    set(target, prop: string, value: unknown) {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${prop} = ${value}`);
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const w = 900;
  const h = 700;
  const s = Math.min(w / 55.3, h / 50);
  for (let t = 0; t <= tl.total; t += 50) {
    const v: View = { s, ox: (w - 55.3 * s) / 2, width: w, columnWidth: 55.3 * s, height: h, cameraY: followCamera(tl, t, h / s, 0.7, 5), markPx: Math.max(14, 1.4 * s) };
    drawField(g, v, sceneOf(rec, tl.los, tl.firstDown), 1);
    drawFrame(g, v, tl, t, { ...frameOptsOf(rec), live: { speed: 1 } });
  }
  return calls;
}

describe("2.2 records at the edges of the field draw without error", () => {
  it("all 52 pairs at the 1 and the 99 (goal to go, own goal line), two seeds each", () => {
    let n = 0;
    for (const yardLine100 of [1, 99])
      for (const f of FORMATIONS)
        for (const preset of PRESETS)
          for (const seed of [2, 3]) {
            const r = play({ formation: f, preset, yardLine100, seed, down: 4, distance: yardLine100 === 1 ? 1 : 10 });
            expect(drawAll(r.record), `${f} ${preset} ${yardLine100} seed ${seed}`).toBeGreaterThan(0);
            n++;
          }
    expect(n).toBe(2 * 52 * 2);
  }, 120000);

  it("goal-to-go plays from the 1 draw and have labelled events", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = play({ seed, yardLine100: 1, formation: FORMATIONS[seed % 4] as LiveRequest["formation"] });
      seen.add(r.endState);
      drawAll(r.record);
      const tl = recordToTimeline(r.record);
      expect(tl.labels.length).toBeGreaterThan(0);
    }
    expect(seen.size).toBeGreaterThan(0);
  }, 60000);

  it("the whistle key is the last tick exactly and the timeline total adds the hold", () => {
    const r = play({ seed: 4 });
    const tl = recordToTimeline(r.record);
    expect(tl.liveEnd).toBe(tl.snapAt + (r.record.ticks.length - 1) * 50);
    expect(tl.total).toBe(tl.liveEnd + LIVE_VIEW.holdMs);
    expect(keyTimes(0, 100, 25)).toEqual([0, 25, 50, 75, 100]);
    expect(keyTimes(0, 110, 25)).toEqual([0, 25, 50, 75, 100, 110]);
  });
});

describe("2.2 the frame, checked against football", () => {
  const MID = 53.3 / 2;
  it("at the snap the offense is behind the line, the defense at or past it, the ball at the line, and the line is where the yard line says", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const yardLine100 = [20, 50, 65, 80][seed % 4] as number;
      const r = play({ seed, yardLine100, formation: FORMATIONS[seed % 4] as LiveRequest["formation"], preset: PRESETS[seed % PRESETS.length] as string });
      const tl = recordToTimeline(r.record);
      expect(tl.los).toBe(100 - yardLine100);
      tl.marks.forEach((m) => {
        const p = at(m.keys, tl.snapAt);
        if (m.side === "O") expect(p.y, `${m.slot}`).toBeLessThanOrEqual(tl.los + 0.5);
        else expect(p.y, `${m.slot}`).toBeGreaterThanOrEqual(tl.los);
        expect(Math.abs(p.x - MID)).toBeLessThanOrEqual(53.3 / 2);
      });
      expect(at(tl.ball, tl.snapAt).y).toBeLessThanOrEqual(tl.los + 0.5);
    }
  });

  it("the offense attacks toward the opponent's goal (rising y): the ball ends at the line plus the yards the run reports", () => {
    let checked = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const r = play({ seed, yardLine100: 60 });
      if (r.endState !== "tackled") continue;
      const tl = recordToTimeline(r.record);
      expect(at(tl.ball, tl.liveEnd).y).toBeGreaterThan(tl.los - 8);
      expect(Math.abs(at(tl.ball, tl.liveEnd).y - (tl.los + r.yards))).toBeLessThanOrEqual(2.5);
      checked++;
    }
    expect(checked).toBeGreaterThan(40);
  });
});

describe("2.4 the adapter reads the record and decides nothing", () => {
  it("it does not change the record it is given", () => {
    const rec = play({ seed: 6 }).record;
    const before = JSON.stringify(rec);
    recordToTimeline(rec);
    expect(JSON.stringify(rec)).toBe(before);
  });

  it("who made the tackle, who holds the ball and what the labels say come from the record's events: a doctored record moves them", () => {
    const rec = play({ seed: 6 }).record;
    const tl = recordToTimeline(rec);
    const evs = rec.ticks.flatMap((t) => t.events);
    const tackle = evs.find((e) => e.type === "tackle");
    expect(tackle).toBeDefined();
    expect(tl.tackler).toBe(tackle?.other);
    expect(tl.labels).toHaveLength(evs.length);
    // Swap the tackler for another defender and drop the carrier's id from the last tick.
    const other = rec.players.find((p) => p.side === "X" && p.id !== tackle?.other)?.id as string;
    const doctored: LiveRecord = { ...rec, ticks: rec.ticks.map((t) => ({ ...t, events: t.events.map((e) => (e.type === "tackle" ? { ...e, other } : e)) })) };
    expect(recordToTimeline(doctored).tackler).toBe(other);
    const noEvents: LiveRecord = { ...rec, ticks: rec.ticks.map((t) => ({ ...t, events: [] })) };
    const bare = recordToTimeline(noEvents);
    expect(bare.labels).toEqual([]);
    expect(bare.tackler).toBeNull();
  });

  it("positions come from the record only: moving a player in the record moves his keys by the same amount", () => {
    const rec = play({ seed: 7 }).record;
    const ticks = rec.ticks.map((t, k) => (k === 4 ? { ...t, positions: t.positions.map((v, i) => (i === 6 ? v + 3 : v)) } : t));
    const a = recordToTimeline(rec);
    const b = recordToTimeline({ ...rec, ticks });
    const m = 3;
    expect(at(b.marks[m]?.keys ?? [], b.snapAt + 4 * rec.tickMs).x - at(a.marks[m]?.keys ?? [], a.snapAt + 4 * rec.tickMs).x).toBeCloseTo(3, 9);
    expect(at(b.marks[0]?.keys ?? [], b.snapAt + 4 * rec.tickMs)).toEqual(at(a.marks[0]?.keys ?? [], a.snapAt + 4 * rec.tickMs));
  });

  it("the viewer's pure files import only the app's own ui and types of the sim", () => {
    for (const f of ["live-adapter.ts", "live-viewer.ts", "live-protocol.ts"]) {
      const text = readFileSync(join(import.meta.dirname, "../dev", f), "utf8");
      for (const m of text.matchAll(/^import (?!type)[^;]*from "([^"]+)"/gm)) expect(m[1], `${f}: ${m[0]}`).toMatch(/^\.\.\/src\/ui\/|^\.\/live-/);
    }
  });
});

describe("2.1 the page shows the seed and the why line from the reply", () => {
  it("the result line carries the seed, and the page writes the reply's own why line and seed into the page", () => {
    const r = play({ seed: 99 });
    expect(resultLine(r)).toContain("Seed 99");
    const src = readFileSync(join(import.meta.dirname, "../dev/live-play.ts"), "utf8");
    expect(src).toMatch(/whyOut\.textContent = m\.why/);
    expect(src).toMatch(/resultOut\.textContent = resultLine\(m\)/);
    expect(src).toMatch(/bar\.setRecord\(tl\)/);
    expect(src).toMatch(/seedIn\.value = String\(req\.seed\)/);
  });

  it("the why line in the reply is the sim's, not rewritten: it names only people in the record", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = play({ seed });
      const names = new Set(r.record.players.map((p) => p.name));
      expect(r.why.length).toBeGreaterThan(0);
      const events = r.record.ticks.flatMap((t) => t.events);
      if (!events.some((e) => e.type === "tackle" || e.type === "touchdown" || e.type === "outOfBounds" || e.type === "safety")) continue;
      expect([...names].some((n) => r.why.includes(n)) || /safety/.test(r.why)).toBe(true);
    }
  });
});
