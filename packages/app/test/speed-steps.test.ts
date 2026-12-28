// Engineer's tests for the speed steps (docs/specs/m3-sim-through-and-speed.md, milestone A).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Animator } from "../src/ui/animator";
import { revealStep } from "../src/ui/draftRoom";
import { momentEnd } from "../src/ui/moments";
import { gamePaceScreen, type SpeedSetting } from "../src/ui/screens";
import { replaySpeed } from "../src/ui/scrub";
import { knownSpeed, nextSpeed, speedDescription, speedOrder } from "../src/ui/speed";
import { loadSettings } from "../src/ui/storage";
import { parseMotion } from "../src/ui/templates";
import { appHarness, installFakeDom } from "./fake-dom";
import { ALL_FIXTURES, FIELD_GOAL_GOOD, INTERCEPTION, KICKOFF_RETURN, RUN, TOUCHDOWN } from "./fixtures";
import { FRAME_MS, RUNOFF_SECONDS, installClock, momentOf, motion, motionRaw, newAnimator, removeClock, runPlay, sceneOf, timelineOf } from "./speed-steps-support";
import { prepared } from "./support";
import { matchupOf } from "../src/engine/session";
import type { Matchup } from "../src/engine/protocol";

vi.setConfig({ testTimeout: 60_000 });

const { steps, holdCap } = motion.playSpeeds;
const ORDER: SpeedSetting[] = ["2x", "3x", "4x", "6x", "skip", "1x"];
const before = JSON.parse(readFileSync(join(import.meta.dirname, "speed-steps.before.json"), "utf8")) as Record<string, { end: number; snap: number; moment: number; camera: number }>;

describe("on a fake clock", () => {
  beforeEach(installClock);
  afterEach(removeClock);

  it("A2: 1x, 2x and skip end, snap and change the bug at the ms they did before, with the same camera, for every fixture", async () => {
    expect(Object.keys(before)).toHaveLength(3 * Object.keys(ALL_FIXTURES).length);
    for (const [name, ev] of Object.entries(ALL_FIXTURES))
      for (const speed of ["1x", "2x", "skip"] as const) {
        const r = await runPlay(ev, { speed, holdCap }, RUNOFF_SECONDS);
        expect({ end: r.end, snap: r.snaps[0], moment: r.moments[0], camera: r.last.camera }, `${name} ${speed}`).toEqual(before[`${name} ${speed}`]);
      }
  });

  it("A3: at each step the line-up and live play take their 1x time / k, and the hold its 1x time / min(k, 2), within a frame", async () => {
    for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
      const tl = timelineOf(ev, RUNOFF_SECONDS);
      const hold = momentEnd(tl, momentOf(ev)) - tl.liveEnd;
      for (const k of steps) {
        const r = await runPlay(ev, { speed: `${k}x`, holdCap }, RUNOFF_SECONDS);
        const whistle = (r.frames.find((f) => f.t >= tl.liveEnd) as { ms: number }).ms;
        expect(whistle - tl.liveEnd / k, `${name} ${k}x live`).toBeGreaterThanOrEqual(-1e-6);
        expect(whistle - tl.liveEnd / k, `${name} ${k}x live`).toBeLessThanOrEqual(FRAME_MS);
        const end = tl.liveEnd / k + hold / Math.min(k, 2);
        expect(r.end - end, `${name} ${k}x end`).toBeGreaterThanOrEqual(-1e-6);
        expect(r.end - end, `${name} ${k}x end`).toBeLessThanOrEqual(FRAME_MS);
      }
    }
  });

  it("A3: a moment on a play already shown holds as long at 6x as at 2x", async () => {
    const tl = timelineOf(TOUCHDOWN);
    const held = async (speed: SpeedSetting): Promise<number> => {
      const { a } = newAnimator();
      a.cutTo(tl, sceneOf(tl));
      const t0 = performance.now();
      let end = -1;
      void a.replayMoment({ moment: momentOf(TOUCHDOWN), ink: null }, { speed, holdCap, reducedMotion: false }).then(() => (end = performance.now() - t0));
      while (end < 0) await vi.advanceTimersByTimeAsync(FRAME_MS);
      return end;
    };
    expect(await held("6x")).toBe(await held("2x"));
  });

  it("A3: Space mid-play at 6x leaves a banner half its minimum, as at 2x", async () => {
    const at = { ms: 2 * FRAME_MS, act: (a: Animator) => a.skip() };
    expect((await runPlay(TOUCHDOWN, { speed: "6x", holdCap }, 0, at)).end).toBe((await runPlay(TOUCHDOWN, { speed: "2x", holdCap }, 0, at)).end);
  });

  it("A4: at 6x the run-off reaches its last second once, the snap and the bug's change fire once, and the last frame is 1x's", async () => {
    for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
      const tl = timelineOf(ev, RUNOFF_SECONDS);
      const [one, six] = [await runPlay(ev, { speed: "1x", holdCap }, RUNOFF_SECONDS), await runPlay(ev, { speed: "6x", holdCap }, RUNOFF_SECONDS)];
      expect(six.snaps, name).toHaveLength(1);
      expect(six.moments, name).toHaveLength(1);
      if (tl.runoff !== null) {
        expect(six.clocks.at(-1), name).toBe(tl.runoff.to);
        expect(six.clocks.filter((s) => s === (tl.runoff as { to: number }).to), name).toHaveLength(1);
      }
      expect(six.last.t, name).toBe(one.last.t);
      expect(six.last.camera, name).toBe(one.last.camera);
      expect(six.last.drawn === one.last.drawn, name).toBe(true);
    }
    // The set holds the kinds the criterion names.
    expect([RUN, TOUCHDOWN, INTERCEPTION, FIELD_GOAL_GOOD, KICKOFF_RETURN].map((ev) => momentOf(ev).banner !== null)).toEqual([false, true, true, true, false]);
    expect(Object.values(ALL_FIXTURES).some((ev) => momentOf(ev).firstDown)).toBe(true);
  });

  it("A5: S mid-play moves on from the same t at the new rate, at every step", async () => {
    for (const [i, k] of steps.entries()) {
      const next = steps[i + 1];
      if (next === undefined) continue;
      const press = 20 * FRAME_MS;
      const r = await runPlay(INTERCEPTION, { speed: `${k}x`, holdCap }, 0, { ms: press, act: (a) => expect(a.cycleSpeed(`${k}x`, steps)).toBe(`${next}x`) });
      const t = (ms: number): number => (r.frames.find((f) => f.ms === ms) as { t: number }).t;
      expect(t(press + FRAME_MS)).toBeLessThan(timelineOf(INTERCEPTION).liveEnd);
      expect(t(press)).toBeCloseTo(press * k, 6);
      expect(t(press + FRAME_MS)).toBeCloseTo(press * k + FRAME_MS * next, 6);
      for (let j = 1; j < r.frames.length; j++) expect((r.frames[j] as { t: number }).t).toBeGreaterThanOrEqual((r.frames[j - 1] as { t: number }).t);
    }
  });
});

describe("A1: the order", () => {
  it("six presses from 1x go through every step, skip and back to 1x", () => {
    expect(steps).toEqual([1, 2, 3, 4, 6]);
    let s: SpeedSetting = "1x";
    expect(ORDER.map(() => (s = nextSpeed(s, steps)))).toEqual(ORDER);
    expect(speedOrder(steps)).toEqual(["1x", ...ORDER.slice(0, -1)]);
  });

  const store = new Map<string, string>();
  const teams = (): Matchup => {
    const setup = matchupOf(prepared(), 2026, 1);
    const team = (t: "home" | "away") => ({ index: 0, name: setup[t].name, place: setup[t].name, nickname: setup[t].name, pool: setup[t].pool });
    return { leagueSeed: 2026, seed: 1, gameType: "regularSeason", home: team("home"), away: team("away") } as unknown as Matchup;
  };
  const app = () => {
    installFakeDom();
    (globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    store.clear();
    const h = appHarness({ matchup: teams(), human: "home" });
    const quiet = (): undefined => undefined;
    Object.assign(h.app, { animator: newAnimator().a, render: quiet, renderStatus: quiet, renderTopBar: quiet, renderRail: quiet, intro: null, replay: null });
    return { h, speed: (): string => (h.app["settings"] as unknown as { speed: string }).speed };
  };

  it("S, the Speed button and Game pace's row all give it, and each press is stored", () => {
    const presses: Record<string, (r: ReturnType<typeof app>) => void> = {
      S: (r) => {
        r.h.app["animating"] = true;
        r.h.call("onKey", { key: "s", repeat: false, preventDefault: () => undefined });
      },
      // The play bar's Speed button calls this (renderPhonePlay).
      button: (r) => r.h.call("cycleSpeedSetting"),
      "Game pace": (r) => {
        const row = gamePaceScreen({}).rows.find((x) => x.label === "Animation speed") as { action: string };
        r.h.call("act", { id: "gamePace" }, row);
      },
    };
    for (const [name, press] of Object.entries(presses)) {
      const r = app();
      const seen = ORDER.map(() => {
        press(r);
        expect(loadSettings().speed, name).toBe(r.speed());
        return r.speed();
      });
      expect(seen, name).toEqual(ORDER);
    }
  });

  it("Game pace's line for the row names every step", () => {
    const { h } = app();
    expect(speedDescription(steps)).toBe("How fast plays run: 1x, 2x, 3x, 4x, 6x, or skip to the result. S changes it during a play.");
    expect(h.call<string[]>("crumbStatusTexts", h.game, null)).toEqual(expect.arrayContaining(speedOrder(steps).map((s) => `Animation speed: ${s}`)));
  });
});

describe("A6: motion.json's playSpeeds", () => {
  const withSpeeds = (playSpeeds: unknown): unknown => ({ ...motionRaw, playSpeeds });
  it("the shipped file loads at version 10", () => {
    expect(motionRaw["version"]).toBe(10);
    expect(motion.playSpeeds).toMatchObject({ steps: [1, 2, 3, 4, 6], holdCap: 2 });
    expect(() => parseMotion({ ...motionRaw, version: 9 })).toThrow(/needs version 10/);
  });
  it.each([
    ["a missing block", undefined],
    ["a list for the block", [1, 2]],
    ["no steps", { holdCap: 2 }],
    ["steps out of order", { steps: [1, 3, 2], holdCap: 2 }],
    ["a step twice", { steps: [1, 2, 2], holdCap: 2 }],
    ["a step under 1", { steps: [0.5, 1, 2], holdCap: 2 }],
    ["a step that isn't a number", { steps: [1, 2, "3"], holdCap: 2 }],
    ["no 1", { steps: [2, 3], holdCap: 2 }],
    ["no 2", { steps: [1, 3], holdCap: 2 }],
    ["no hold cap", { steps: [1, 2] }],
    ["a hold cap under 1", { steps: [1, 2], holdCap: 0 }],
  ])("refuses %s", (_what, block) => {
    expect(() => parseMotion(withSpeeds(block))).toThrow(/playSpeeds/);
  });
});

describe("A7: a stored speed", () => {
  // As the page does: settings are read first, then the data's steps settle the speed ("ready").
  const reloaded = (stored: unknown): string => {
    installFakeDom();
    (globalThis as Record<string, unknown>)["localStorage"] = { getItem: () => JSON.stringify({ speed: stored }), setItem: () => undefined };
    const p = prepared();
    const setup = matchupOf(p, 2026, 1);
    const h = appHarness({ matchup: { home: { nickname: setup.home.name }, away: { nickname: setup.away.name } } as unknown as Matchup, human: "home" });
    const quiet = (): undefined => undefined;
    Object.assign(h.app, { settings: loadSettings(), render: quiet, frSend: quiet, armPeekWait: quiet });
    h.call("onWorker", { t: "ready", ui: h.app["ui"], leagueSeed: 2026 });
    return (h.app["settings"] as unknown as { speed: string }).speed;
  };
  it("4x and skip survive a reload; 5x and anything else read as 1x", () => {
    expect(["4x", "6x", "2x", "skip", "5x", "0x", "x", "fast", 4, null].map(reloaded)).toEqual(["4x", "6x", "2x", "skip", "1x", "1x", "1x", "1x", "1x", "1x"]);
    expect(knownSpeed("5x", steps)).toBe("1x");
  });
});

it("Replay and the Picks in beat run at the step; Replay on skip at 1x", () => {
  expect([...steps.map((k) => replaySpeed(`${k}x`)), replaySpeed("skip")]).toEqual([...steps, 1]);
  const m = motion.draft;
  for (const k of steps) expect(revealStep(5, `${k}x`, false, m)).toBeCloseTo(m.revealMs / k, 9);
  expect(revealStep(5, "skip", false, m)).toBe(0);
});
