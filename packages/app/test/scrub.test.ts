// The scrub bar's pure parts and the Animator's replay record (docs/specs/m2-play-scrubber.md):
// followCamera, the markers from a timeline, the track map and the step and jump math, and that
// scrubbing never touches the last play's frame. The spec tests (play-scrubber.spec.test.ts) are
// the test-writer's.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { cameraAt, followCamera, layoutFor, panCamera } from "../src/ui/layout";
import { clampT, jumpT, readoutAt, readoutNames, replayFrom, replaySpeed, SCRUB_NAMES, scrubMarkers, scrubValueText, stepT, tAtTrackX, trackShare } from "../src/ui/scrub";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx, type TLLabel } from "../src/ui/timeline";
import { COMPLETE, FIELD_GOAL_GOOD, INTERCEPTION, KICKOFF_RETURN, KNEEL, PUNT_RETURNED, RUN, SACK } from "./fixtures";

const read = (p: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, "../../..", p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, ctx);
const F = templates.field;

const PLAYS: Readonly<Record<string, PlayEvent>> = { pass: COMPLETE, run: RUN, sack: SACK, interception: INTERCEPTION, punt: PUNT_RETURNED, kickoff: KICKOFF_RETURN, fieldGoal: FIELD_GOAL_GOOD, kneel: KNEEL };

/** The fold the jump to the end used before followCamera (animator.ts, before the scrub bar). */
function jumpFold(tl: Timeline, visible: number): number {
  let cam = cameraAt(tl.los, visible, F.losFromTop);
  for (let t = tl.snapAt; t <= tl.liveEnd; t += 50) cam = panCamera(cam, at(tl.ball, t).y, visible, F.panEdgeYards);
  return cam;
}

describe("followCamera", () => {
  const visible = layoutFor(1280, 720, F).visibleYards;
  for (const [name, ev] of Object.entries(PLAYS)) {
    const tl = build(ev);
    it(`${name}: cameraAt up to the snap, the jump's fold from the whistle on, constant after it`, () => {
      expect(followCamera(tl, tl.setAt, visible, F.losFromTop, F.panEdgeYards)).toBe(cameraAt(tl.los, visible, F.losFromTop));
      expect(followCamera(tl, tl.snapAt, visible, F.losFromTop, F.panEdgeYards)).toBe(cameraAt(tl.los, visible, F.losFromTop));
      const end = jumpFold(tl, visible);
      expect(followCamera(tl, tl.total, visible, F.losFromTop, F.panEdgeYards)).toBe(end);
      expect(followCamera(tl, tl.liveEnd, visible, F.losFromTop, F.panEdgeYards)).toBe(end);
      expect(followCamera(tl, (tl.liveEnd + tl.total) / 2, visible, F.losFromTop, F.panEdgeYards)).toBe(end);
    });

    it(`${name}: the same t gives the same camera forward and back, and the ball stays on a 300 px board`, () => {
      // The board at 1280x720 with the bar: 560 wide (10 px per yard), about 300 px tall.
      const boardYards = 300 / 10;
      const ts: number[] = [];
      for (let t = tl.snapAt; t <= tl.total; t += 25) ts.push(t);
      const fwd = ts.map((t) => followCamera(tl, t, boardYards, F.losFromTop, F.panEdgeYards));
      const back = [...ts].reverse().map((t) => followCamera(tl, t, boardYards, F.losFromTop, F.panEdgeYards)).reverse();
      expect(back).toEqual(fwd);
      ts.forEach((t, i) => {
        const y = at(tl.ball, t).y;
        const cam = fwd[i] as number;
        expect(y, `${name} at ${t}`).toBeLessThanOrEqual(cam);
        expect(y, `${name} at ${t}`).toBeGreaterThanOrEqual(cam - boardYards);
      });
    });
  }
});

describe("the track's markers and math", () => {
  const label = (text: string, t: number, source = "x"): TLLabel => ({ text, t, at: { x: 0, y: 0 }, source });
  const tl = { setAt: 1000, snapAt: 1500, liveEnd: 4000, total: 4800, labels: [label("Fumble", 2500), label("Standout", 4000, "standout"), label("Touchdown", 4000, "after.score")], flags: [label("Flag", 4000, "fouls"), label("Flag", 1500, "fouls")] };
  const m = scrubMarkers(tl);

  it("the snap, each label but Standout, each flag, the whistle; a shared time named label, then Flag, then Snap or Whistle", () => {
    expect(m.map((x) => [x.t, x.name, x.kind])).toEqual([
      [1500, "Flag", "flag"],
      [2500, "Fumble", "label"],
      [4000, "Touchdown", "label"],
    ]);
    expect(scrubMarkers({ ...tl, labels: [], flags: [] }).map((x) => x.name)).toEqual(["Snap", "Whistle"]);
  });

  it("the readout: the last marker at or before t, Before the snap before the first", () => {
    expect(readoutAt(m, 1000)).toBe(SCRUB_NAMES.before);
    expect(readoutAt(m, 1500)).toBe("Flag");
    expect(readoutAt(m, 3999)).toBe("Fumble");
    expect(readoutAt(m, 4800)).toBe("Touchdown");
    expect(readoutNames(m)).toEqual(["Before the snap", "Last play", "Flag", "Fumble", "Touchdown"]);
    expect(scrubValueText(tl, m, 2900)).toBe("Fumble, 50% through the play");
  });

  it("x maps linearly to t in [setAt, total], clamped at both ends", () => {
    expect(tAtTrackX(tl, 0, 380)).toBe(1000);
    expect(tAtTrackX(tl, 190, 380)).toBe(2900);
    expect(tAtTrackX(tl, -40, 380)).toBe(1000);
    expect(tAtTrackX(tl, 999, 380)).toBe(4800);
    expect(trackShare(tl, 2900)).toBe(0.5);
    expect(trackShare(tl, 99999)).toBe(1);
    expect(clampT(tl, 0)).toBe(1000);
  });

  it("steps clamp; jumps go marker to marker, then to the track's ends; replay starts at the set from the end", () => {
    expect(stepT(tl, 4750, 100)).toBe(4800);
    expect(stepT(tl, 1050, -100)).toBe(1000);
    expect(jumpT(tl, m, 4800, -1)).toBe(4000);
    expect(jumpT(tl, m, 4000, -1)).toBe(2500);
    expect(jumpT(tl, m, 1500, -1)).toBe(1000);
    expect(jumpT(tl, m, 1000, -1)).toBe(1000);
    expect(jumpT(tl, m, 1000, 1)).toBe(1500);
    expect(jumpT(tl, m, 4000, 1)).toBe(4800);
    expect(jumpT(tl, m, 4800, 1)).toBe(4800);
    expect(replayFrom(tl, 4800)).toBe(1000);
    expect(replayFrom(tl, 2000)).toBe(2000);
    expect([replaySpeed("1x"), replaySpeed("2x"), replaySpeed("skip")]).toEqual([1, 2, 1]);
  });
});

// ---------------------------------------------------------------- the Animator's record and scrub

const G = globalThis as unknown as Record<string, unknown>;
const saved = { window: G["window"], document: G["document"], raf: G["requestAnimationFrame"], caf: G["cancelAnimationFrame"] };
let rafQ: ((now: number) => void)[] = [];
beforeAll(() => {
  G["window"] = { devicePixelRatio: 1 };
  G["document"] = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
  G["requestAnimationFrame"] = (cb: (now: number) => void): number => rafQ.push(cb);
  G["cancelAnimationFrame"] = (): void => {
    rafQ = [];
  };
});
afterAll(() => {
  G["window"] = saved.window;
  G["document"] = saved.document;
  G["requestAnimationFrame"] = saved.raf;
  G["cancelAnimationFrame"] = saved.caf;
});

describe("the Animator: the replay record and scrubbing", () => {
  const layout = layoutFor(1280, 720, F);
  const make = (): Animator => new Animator({ width: 0, height: 0, style: {}, getContext: () => null } as unknown as HTMLCanvasElement, () => layout, () => templates, () => ({}) as FrameOpts);
  const scene = (tl: Timeline): FieldScene => ({ los: tl.los, firstDown: tl.firstDown, bottomName: "A", topName: "B", endZoneYards: 10 });
  const played = async (tl: Timeline): Promise<Animator> => {
    const a = make();
    await a.play(tl, scene(tl), { speed: "skip", reducedMotion: true, onClock: () => undefined });
    return a;
  };

  it("play keeps the record through idle, still and restoreLast; scrubbing never changes what restoreLast gives", async () => {
    const tl = build(COMPLETE);
    const a = await played(tl);
    expect(a.replayRecord()?.tl).toBe(tl);
    a.restoreLast(scene(tl));
    const before = { shown: a.shown(), cam: a.cameraY() };
    a.scrubTo(tl.snapAt + 300);
    expect(a.scrubState()).toEqual({ t: tl.snapAt + 300, replaying: false });
    expect(a.shown()?.t).toBe(tl.snapAt + 300);
    a.restoreLast(scene(tl));
    expect(a.scrubState()).toBeNull();
    expect({ shown: a.shown(), cam: a.cameraY() }).toEqual(before);
    a.still(tl, scene(tl), 0);
    a.idle(scene(tl), false, false);
    expect(a.replayRecord()?.tl).toBe(tl);
  });

  it("rest-away: the first touch cuts to the record, endScrub gives back exactly the resting frame", async () => {
    const tl = build(PUNT_RETURNED);
    const a = await played(tl);
    a.idle(scene(tl), false, false);
    const rest = { shown: a.shown(), cam: a.cameraY() };
    expect(rest.shown?.tl).not.toBe(tl);
    a.scrubTo(-5);
    expect(a.shown()?.tl).toBe(tl);
    expect(a.shown()?.t).toBe(tl.setAt);
    a.endScrub();
    expect({ shown: a.shown(), cam: a.cameraY() }).toEqual(rest);
    expect(a.scrubState()).toBeNull();
  });

  it("a replay runs on animation frames at its speed with the trail, holds on pause(), and ends paused at total", async () => {
    const tl = build(RUN);
    const a = await played(tl);
    rafQ = [];
    const seen: number[] = [];
    a.replay(tl.setAt, 2, (t) => seen.push(t));
    expect(a.scrubState()?.replaying).toBe(true);
    expect(a.replaySpeed()).toBe(2);
    const step = (now: number): void => (rafQ.shift() as (n: number) => void)(now);
    const t0 = performance.now();
    step(t0 + 100);
    const t1 = a.scrubState()?.t as number;
    expect(t1).toBeGreaterThan(tl.setAt);
    a.pause();
    step(t0 + 600);
    expect(a.scrubState()?.t).toBe(t1);
    a.resume();
    for (let i = 0, now = t0 + 600; rafQ.length > 0 && i < 10000; i++) step((now += 16));
    expect(a.scrubState()).toEqual({ t: tl.total, replaying: false });
    expect(a.replaySpeed()).toBeNull();
    expect(seen.at(-1)).toBe(tl.total);
    // The next play replaces the record and ends the scrub.
    const next = build(SACK);
    await a.play(next, scene(next), { speed: "skip", reducedMotion: true, onClock: () => undefined });
    expect(a.replayRecord()?.tl).toBe(next);
    expect(a.scrubState()).toBeNull();
  });
});
