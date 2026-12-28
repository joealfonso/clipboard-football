// Live play spike, milestone 2 (docs/specs/spike-live-play-sim.md, Display): criteria 2.1 (the dev
// page draws a spike play on the existing field with the seed, scrub and why line; "same call, new
// seed" gives a different play) and 2.2 (the adapter's 25 ms keys for 22 players and the ball; a
// record draws without error for all 52 formation and preset pairs).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { LiveRecord } from "../../sim/src/live/types";
import { keyTimes, LIVE_VIEW, recordToTimeline } from "../dev/live-adapter";
import type { LiveReply, LiveRequest } from "../dev/live-protocol";
import { DEFAULT_REQUEST, frameOptsOf, resultLine, sameCallNewSeed, sceneOf } from "../dev/live-viewer";
import { drawField, drawFrame, type View } from "../src/ui/field";
import { followCamera } from "../src/ui/layout";
import { scrubMarkers } from "../src/ui/scrub";
import { at } from "../src/ui/timeline";
import { liveHost } from "./live-support";

const host = liveHost();
const ok = (r: LiveReply): LiveReply & { ok: true } => {
  if (!r.ok) throw new Error(r.message);
  return r;
};
const MID_X = 53.3 / 2;
const pairs = (): [string, string][] => {
  const ready = host.ready;
  if (!ready.ready) throw new Error(ready.message);
  return ready.formations.flatMap((f) => ready.presets.map((p): [string, string] => [f, p]));
};

/** A 2D context that records nothing and throws on any non-finite number it is given. */
function strictCanvas(): { g: CanvasRenderingContext2D; calls: () => number } {
  let calls = 0;
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, font: "10px sans-serif" };
  const check = (name: string, args: unknown[]): void => {
    calls++;
    for (const a of args) if (typeof a === "number" && !Number.isFinite(a)) throw new Error(`${name} got ${a}`);
  };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop in target) return target[prop];
      return (...args: unknown[]) => check(prop, args);
    },
    set(target, prop: string, value: unknown) {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${prop} = ${value}`);
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, calls: () => calls };
}

function drawAll(rec: LiveRecord): number {
  const tl = recordToTimeline(rec);
  const { g, calls } = strictCanvas();
  const w = 900;
  const h = 700;
  const s = Math.min(w / 55.3, h / 50);
  for (let t = 0; t <= tl.total; t += LIVE_VIEW.keyMs) {
    const v: View = { s, ox: (w - 55.3 * s) / 2, width: w, columnWidth: 55.3 * s, height: h, cameraY: followCamera(tl, t, h / s, 0.7, 5), markPx: Math.max(14, 1.4 * s) };
    drawField(g, v, sceneOf(rec, tl.los, tl.firstDown), 1);
    drawFrame(g, v, tl, t, { ...frameOptsOf(rec), live: { speed: 1 } });
  }
  return calls();
}

describe("2.2 the adapter: 25 ms keys for 22 players and the ball", () => {
  it.each(pairs())("%s against %s: keys every 25 ms from the snap to the whistle, exact at each tick, linear between, and every frame draws", (formation, preset) => {
    const rec = ok(host.handle({ ...DEFAULT_REQUEST, formation: formation as LiveRequest["formation"], preset, seed: 31 })).record;
    const tl = recordToTimeline(rec);
    const los = 100 - rec.yardLine100;
    expect(tl.marks).toHaveLength(22);
    expect(tl.liveEnd - tl.snapAt).toBe((rec.ticks.length - 1) * rec.tickMs);
    const want = keyTimes(tl.snapAt, tl.liveEnd, 25);
    for (const keys of [...tl.marks.map((m) => m.keys), tl.ball]) {
      expect(keys.map((k) => k.t)).toEqual(want);
      for (let k = 1; k < keys.length; k++) expect((keys[k]?.t as number) - (keys[k - 1]?.t as number)).toBe(25);
    }
    tl.marks.forEach((m, i) => {
      for (let tick = 0; tick < rec.ticks.length; tick++) {
        const p = at(m.keys, tl.snapAt + tick * rec.tickMs);
        expect(p.x).toBeCloseTo(MID_X + (rec.ticks[tick]?.positions[2 * i] as number), 9);
        expect(p.y).toBeCloseTo(los + (rec.ticks[tick]?.positions[2 * i + 1] as number), 9);
      }
      // A 25 ms key between two ticks is their midpoint.
      const mid = m.keys[1];
      if (mid !== undefined && rec.ticks.length > 1) expect(mid.x).toBeCloseTo(MID_X + ((rec.ticks[0]?.positions[2 * i] as number) + (rec.ticks[1]?.positions[2 * i] as number)) / 2, 9);
    });
    expect(at(tl.ball, tl.liveEnd).y).toBeCloseTo(los + (rec.ticks[rec.ticks.length - 1]?.ball.y as number), 9);
    expect(drawAll(rec)).toBeGreaterThan(0);
  });

  it("the drawing check fails on a record with a non-finite position", () => {
    const rec = ok(host.handle({ ...DEFAULT_REQUEST, seed: 8 })).record;
    const ticks = rec.ticks.map((t, i) => (i === 3 ? { ...t, positions: t.positions.map((v, k) => (k === 0 ? Number.NaN : v)) } : t));
    expect(() => drawAll({ ...rec, ticks })).toThrow(/NaN/);
  });
});

describe("2.1 the dev page: seed, scrub, why line, same call new seed", () => {
  it("the page has the seed, the call and situation pickers, both buttons, the field canvas, the scrub bar's slot and the why line", () => {
    const html = readFileSync(join(import.meta.dirname, "../dev/live-play.html"), "utf8");
    for (const id of ["live-seed", "live-formation", "live-preset", "live-yardline", "live-down", "live-distance", "live-run", "live-new-seed", "live-field", "live-scrub", "live-why", "live-result"]) expect(html, id).toContain(`id="${id}"`);
    expect(html).toContain("Same call, new seed");
    expect(html).toContain('src="./live-play.ts"');
  });

  it("a reply carries the seed and the why line, the result line shows the seed, and the scrub bar gets the record's events", () => {
    const r = ok(host.handle({ ...DEFAULT_REQUEST, seed: 12 }));
    expect(r.record.seed).toBe(12);
    expect(r.why.length).toBeGreaterThan(0);
    expect(resultLine(r)).toMatch(/^Seed 12, teams 2026: /);
    const tl = recordToTimeline(r.record);
    const names = scrubMarkers(tl).map((m) => m.name);
    expect(names[0]).toBe("Snap");
    expect(names).toContain("Handoff");
    expect(names[names.length - 1]).toMatch(/Tackle|Touchdown|Safety|Out of bounds|Whistle/);
  });

  it("on its last tick the play's ending names the marker, not another event there: a big hit that forces a fumble reads Fumble (code review 2026-12-19)", () => {
    const rec = ok(host.handle({ ...DEFAULT_REQUEST, seed: 12 })).record;
    const last = rec.ticks.length - 1;
    const end = rec.ticks[last] as LiveRecord["ticks"][number];
    const carrier = rec.ticks[0]?.ball.carrierId as string;
    const hitter = rec.players.find((p) => p.side === "X")?.id as string;
    const ev = (type: "bigHit" | "fumble" | "blockBeaten" | "tackle"): LiveRecord["ticks"][number]["events"][number] => ({ type, tick: last, carrier, other: hitter, blocker: null, lane: null, progress: 3, swing: 0 });
    const lastName = (events: LiveRecord["ticks"][number]["events"]): string | undefined => {
      const ticks = rec.ticks.map((t, i) => (i === last ? { ...end, events } : t));
      return scrubMarkers(recordToTimeline({ ...rec, ticks })).at(-1)?.name;
    };
    expect(lastName([ev("bigHit"), ev("fumble")])).toBe("Fumble");
    expect(lastName([ev("blockBeaten"), ev("tackle")])).toBe("Tackle");
  });

  it("same call, new seed: the next seed and a different play, the call and situation unchanged", () => {
    let differ = 0;
    let req = { ...DEFAULT_REQUEST, seed: 40 };
    for (let k = 0; k < 20; k++) {
      const next = sameCallNewSeed(req);
      expect(next).toEqual({ ...req, seed: req.seed + 1 });
      const a = ok(host.handle(req)).record;
      const b = ok(host.handle(next)).record;
      if (JSON.stringify(a.ticks) !== JSON.stringify(b.ticks)) differ++;
      req = next;
    }
    expect(differ).toBe(20);
  });

  it("the same request twice gives the same record (the page can show a seed and get its play back)", () => {
    expect(JSON.stringify(ok(host.handle({ ...DEFAULT_REQUEST, seed: 5 })).record)).toBe(JSON.stringify(ok(host.handle({ ...DEFAULT_REQUEST, seed: 5 })).record));
  });

  it("a bad request comes back as an error reply, not a throw", () => {
    const r = host.handle({ ...DEFAULT_REQUEST, preset: "noSuchPreset" });
    expect(r.ok).toBe(false);
    expect(resultLine(r)).toMatch(/^Error: /);
  });
});
