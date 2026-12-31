// docs/specs/m3-sim-through-and-speed.md, milestone A: what the criteria ask that speed-steps.test.ts
// doesn't reach. A2, A4, A6 and A7 are pinned there, so nothing here repeats them.
//
// A8's "don't clip" needs a browser's text layout, which this repo's fake DOM and css-cascade don't
// have. What is checked here is the buttons, their 44 px height and that no rule can cut their words.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Animator } from "../src/ui/animator";
import { ClickPicker } from "../src/ui/click";
import { momentEnd } from "../src/ui/moments";
import { nextSpeed } from "../src/ui/speed";
import type { SpeedSetting } from "../src/ui/screens";
import type { PlayEvent } from "../src/engine/types";
import { game as walkedGame, rig, installBrowser, store, type Step } from "./auto-defense-support";
import { declaredValue, htmlFor, el as cssEl, lengthPx } from "./css-cascade";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { ALL_FIXTURES, INTERCEPTION, TOUCHDOWN } from "./fixtures";
import { FRAME_MS, installClock, momentOf, motion, newAnimator, removeClock, runPlay, sceneOf, timelineOf } from "./speed-steps-support";
import { simGames } from "./sim-games";

vi.setConfig({ testTimeout: 60_000 });

const { steps, holdCap } = motion.playSpeeds;

afterEach(() => {
  removeClock();
  store.clear();
});

describe("A1, A8: the phone's play bar at 320 px", () => {
  type Any = Record<string, unknown>;

  /** A 320 px App in an Auto run, so the play bar holds all three buttons. */
  function phone(textSize: 100 | 200) {
    installFakeDom(320, 568);
    const g = globalThis as Any;
    (g["document"] as Any)["documentElement"] = new FakeEl("html");
    g["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    g["localStorage"] = { getItem: () => null, setItem: () => undefined };
    const played = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const step = played.sent.find((m) => m.t === "step" && m.request?.kind === "offenseCall") as Step;
    const hh = appHarness({ matchup: played.matchup, human: played.human, settings: { textSize, defense: "auto", speed: "1x", reducedMotion: "on" } });
    const app = hh.app as unknown as Any;
    const small = new FakeEl("div");
    small.append(new FakeEl("p"));
    (app["root"] as Any)["small"] = small;
    const animator = newAnimator().a;
    Object.assign(animator, { redraw: () => undefined, relayout: () => undefined });
    Object.assign(app, {
      insetProbe: {}, render: () => undefined, renderStatus: () => undefined, renderTopBar: () => undefined, clicks: new ClickPicker<unknown>(), heldKey: null, pressed: null, trackerShown: null, bugShown: null, menuEnter: null, touchHintSeen: true,
      inputMode: "touch", phoneTween: null, phoneWin: null, phoneScreen: null, routeFadeAt: null, callingAt: -1e9, railPlay: null, railKey: "", thisPlayKey: "", working: false, storageWarning: null,
      flights: { get: () => null, start: () => undefined }, client: { send: () => undefined }, animator,
    });
    const st = step.request?.state as NonNullable<NonNullable<Step["request"]>["state"]>;
    hh.game["state"] = { ...st, trySpots: null, playCount: 1 };
    hh.game["framePossession"] = st.possession;
    hh.game["run"] = { said: [], drive: null, waiting: null, sent: true };
    hh.call("onResize");
    app["animating"] = true;
    const rail = (app["root"] as Any)["rail"] as FakeEl;
    const buttons = (): FakeEl[] => {
      hh.call("renderRail");
      return (rail.querySelector(".play-bar") as FakeEl).elements;
    };
    return { buttons };
  }

  it("A1: tapping the bar's own Speed button six times goes 2x, 3x, 4x, 6x, skip, 1x", () => {
    const p = phone(100);
    const seen = [1, 2, 3, 4, 5, 6].map(() => {
      (p.buttons()[0] as FakeEl).fire("click");
      return (p.buttons()[0] as FakeEl).textContent;
    });
    expect(seen).toEqual(["2x", "3x", "4x", "6x", "skip", "1x"].map((s) => `Speed ${s}`));
  });

  it("A8: at 200% text the bar is Speed, Skip and Take over, each at least 44 px high, and no rule cuts their words", () => {
    const buttons = phone(200).buttons();
    expect(buttons.map((b) => b.textContent)).toEqual(["Speed 1x", "Skip", "Take over"]);
    const env = { width: 320, height: 568 };
    const html = htmlFor("stacked", 200);
    const bar = cssEl("div", ["play-bar"], cssEl("div", ["rail"], html));
    for (const b of buttons) {
      const node = cssEl("button", b.classes, bar);
      expect(lengthPx(node, "min-height", env), b.textContent).toBeGreaterThanOrEqual(44);
      for (const [e, what] of [[node, b.textContent], [bar, "the bar"]] as const) {
        for (const prop of ["height", "max-height", "text-overflow", "overflow"]) expect(declaredValue(e, prop, env), `${what} ${prop}`).toBeNull();
        expect(declaredValue(e, "white-space", env), `${what} white-space`).not.toBe("nowrap");
      }
    }
  });
});

describe("A3, through the App: the holds it asks the animator for stop at 2x", () => {
  it("a live play and a moment on a play already shown hold as long at 6x and 3x as at 2x, and half as long as at 1x", async () => {
    installBrowser();
    const save = (walkedGame(1).steps[0] as Step).save as Parameters<typeof rig>[0];
    const held = async (speed: SpeedSetting): Promise<{ play: number; moment: number }> => {
      installBrowser();
      const r = await rig(save, { defense: "played", speed, reducedMotion: "off" });
      installClock();
      const a = newAnimator().a;
      Object.assign(r.h.app, { animator: a });
      const inner = a as unknown as { t: number; current: { tl: { liveEnd: number } } };
      const run = async (method: "animate" | "replayMoment", ...args: unknown[]): Promise<number> => {
        const t0 = performance.now();
        let whistle: number | null = null;
        let end: number | null = null;
        void r.h.call<Promise<void>>(method, r.game(), ...args).then(() => (end = performance.now() - t0));
        for (let i = 0; i < 4000 && end === null; i++) {
          await vi.advanceTimersByTimeAsync(FRAME_MS);
          if (method === "animate" && whistle === null && inner.t >= inner.current.tl.liveEnd) whistle = performance.now() - t0;
        }
        expect(end, `${speed} ${method}`).not.toBeNull();
        return (end as unknown as number) - (whistle ?? 0);
      };
      const play = await run("animate", TOUCHDOWN, 0, null);
      const moment = await run("replayMoment", TOUCHDOWN);
      removeClock();
      return { play, moment };
    };
    const [one, two, three, six] = [await held("1x"), await held("2x"), await held("3x"), await held("6x")];
    for (const k of ["play", "moment"] as const) {
      expect(two[k], k).toBeGreaterThan(500);
      expect(Math.abs(one[k] - 2 * two[k]), k).toBeLessThanOrEqual(3 * FRAME_MS);
      expect(Math.abs(three[k] - two[k]), `${k} 3x`).toBeLessThanOrEqual(FRAME_MS);
      expect(Math.abs(six[k] - two[k]), `${k} 6x`).toBeLessThanOrEqual(FRAME_MS);
    }
  });
});

describe("A3: the hold at each step above 2x", () => {
  const fast = steps.filter((k) => k > 2);

  it("a moment on a play already shown, banner or chips, takes the same time at 3x, 4x and 6x as at 2x, for every fixture", async () => {
    installClock();
    const took = async (ev: PlayEvent, speed: SpeedSetting): Promise<number> => {
      const tl = timelineOf(ev);
      const { a } = newAnimator();
      a.cutTo(tl, sceneOf(tl));
      const t0 = performance.now();
      let end = -1;
      void a.replayMoment({ moment: momentOf(ev), ink: null }, { speed, holdCap, reducedMotion: false }).then(() => (end = performance.now() - t0));
      while (end < 0) await vi.advanceTimersByTimeAsync(FRAME_MS);
      return end;
    };
    let chipsOnly = 0;
    for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
      const at2 = await took(ev, "2x");
      if (at2 > 0 && momentOf(ev).banner === null) chipsOnly++;
      for (const k of fast) expect(await took(ev, `${k}x`), `${name} ${k}x`).toBe(at2);
    }
    expect(chipsOnly).toBeGreaterThan(0);
  });

  it("Space mid-play leaves every fixture's hold the same at 3x, 4x and 6x as at 2x", async () => {
    installClock();
    const at = { ms: 2 * FRAME_MS, act: (a: Animator) => a.skip() };
    for (const [name, ev] of Object.entries(ALL_FIXTURES)) {
      const two = (await runPlay(ev, { speed: "2x", holdCap }, 0, at)).end;
      for (const k of fast) expect((await runPlay(ev, { speed: `${k}x`, holdCap }, 0, at)).end, `${name} ${k}x`).toBe(two);
    }
  });
});

describe("A3, A5: S pressed during a play", () => {
  const tl = timelineOf(TOUCHDOWN);
  const hold = momentEnd(tl, momentOf(TOUCHDOWN)) - tl.liveEnd;
  const press = (to: SpeedSetting, from: SpeedSetting) => (a: Animator): void => expect(a.cycleSpeed(from, steps)).toBe(to);
  const forward = (frames: readonly { t: number }[]): void => {
    for (let j = 1; j < frames.length; j++) expect((frames[j] as { t: number }).t).toBeGreaterThanOrEqual((frames[j - 1] as { t: number }).t);
  };

  it("2x to 3x before the whistle: the rest of the live play runs at 3x and the hold stays at 2x", async () => {
    installClock();
    const ms = 20 * FRAME_MS;
    const r = await runPlay(TOUCHDOWN, { speed: "2x", holdCap }, 0, { ms, act: press("3x", "2x") });
    expect(2 * ms).toBeLessThan(tl.liveEnd);
    const want = ms + (tl.liveEnd - 2 * ms) / 3 + hold / 2;
    expect(r.end - want).toBeGreaterThanOrEqual(-1e-6);
    expect(r.end - want).toBeLessThanOrEqual(FRAME_MS);
    forward(r.frames);
  });

  it("during the hold, at every step: the ball doesn't move back and the rest of the hold runs at the new speed, never faster than 2x", async () => {
    installClock();
    for (const k of steps) {
      const next = nextSpeed(`${k}x`, steps);
      if (next === "skip") continue;
      const ms = Math.ceil((tl.liveEnd / k + 100) / FRAME_MS) * FRAME_MS;
      const r = await runPlay(TOUCHDOWN, { speed: `${k}x`, holdCap }, 0, { ms, act: press(next, `${k}x`) });
      const passed = (ms - tl.liveEnd / k) * Math.min(k, 2);
      expect(passed, `${k}x`).toBeLessThan(hold);
      const want = ms + (hold - passed) / Math.min(Number.parseFloat(next), 2);
      expect(Math.abs(r.end - want), `${k}x to ${next}`).toBeLessThanOrEqual(2 * FRAME_MS);
      forward(r.frames);
    }
  });

  it("6x to skip before the whistle goes on to the end, never back, with the banner's full minimum hold", async () => {
    installClock();
    const long = timelineOf(INTERCEPTION);
    const ms = 10 * FRAME_MS;
    const r = await runPlay(INTERCEPTION, { speed: "6x", holdCap }, 0, { ms, act: press("skip", "6x") });
    expect(6 * ms).toBeLessThan(long.liveEnd);
    forward(r.frames);
    expect(r.last.t).toBe(long.total);
    const min = momentOf(INTERCEPTION).minHoldMs;
    expect(min).toBeGreaterThan(0);
    expect(r.end - ms).toBeGreaterThanOrEqual(min / holdCap);
  });
});
