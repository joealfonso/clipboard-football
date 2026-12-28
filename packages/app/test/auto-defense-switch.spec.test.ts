// Defense on Auto, switching it and what can go wrong (docs/specs/m2-auto-defense.md): taking over
// (AD13), starting a run on a pending call (AD15), a failed answer (AD17), a hidden tab (AD18), the
// Pause, Settings and Game pace screens (AD20), and the keys a run ignores.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { CONTROL_KEYS, TOUCH_CONTROLS } from "../src/ui/app";
import * as S from "../src/ui/screens";
import { speedDescription } from "../src/ui/speed";
import { loadSettings } from "../src/ui/storage";
import { find, flush, installBrowser, playsOf, rig, scoreMoved, specOwns, store, untilHis, type Found, type Rig, type Step } from "./auto-defense-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
beforeAll(() => installBrowser());
beforeEach(() => {
  store.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  (document as unknown as { hidden: boolean }).hidden = false;
});

const onCall = (): Found => find("a defense call after a play", (_s, i, g) => g.auto[i] === true && i > 6 && g.steps[i - 1]?.request?.kind === "defenseCall" && playsOf(_s.events).length === 1 && _s.request !== null && _s.request.kind === "defenseCall");
const YOURS = "Defense: Played. You have it from the next dead ball.";

// The phone's Take over button is pressed in the browser (AD21); it takes the same route as A.
describe("AD13: taking over", () => {
  for (const [how, press] of [["A", (r: Rig) => r.key("a")], ["Shift+A", (r: Rig) => r.key("A")]] as const)
    it(`${how} during the wait sends no answer and shows that request`, async () => {
      const f = onCall();
      const r = await rig(f.save, { defense: "auto" });
      const seq = r.game().request?.seq;
      expect(r.game().menu).toBeNull();
      vi.advanceTimersByTime(399);
      press(r);
      vi.advanceTimersByTime(60_000);
      await r.reply();
      expect(r.sent).toEqual([]);
      expect(r.game().request?.seq).toBe(seq);
      expect(r.game().menu).not.toBeNull();
      expect(r.status()).toBe(YOURS);
      expect(r.setting()).toBe("played");
      expect(loadSettings().defense).toBe("played");
    });

  for (const [how, press] of [["A", (r: Rig) => r.key("a")]] as const)
    it(`${how} during an animated score: the score plays out, then the next request shows`, async () => {
      const f = find("a touchdown on Auto", (s, i, g) => g.auto[i] === true && playsOf(s.events).some((p) => scoreMoved(p) && p.after.phase === "try") && s.request !== null && specOwns(s.request) && g.steps[i - 1]?.request?.kind === "defenseCall");
      const r = await rig(f.save, { defense: "auto" });
      const go = r.holdAnimation();
      vi.advanceTimersByTime(400);
      await r.reply();
      expect(r.animated).toHaveLength(1);
      press(r);
      expect(r.status()).toBe(YOURS);
      go();
      await flush();
      vi.advanceTimersByTime(60_000);
      await r.reply();
      expect(r.sent).toHaveLength(1);
      expect(r.game().request?.seq).toBe(f.step.request?.seq);
      expect(r.game().menu).not.toBeNull();
      expect(r.animated).toHaveLength(1);
    });

  it("while the answer is out, the play is Auto's and the next request is his", async () => {
    const f = onCall();
    const r = await rig(f.save, { defense: "auto" });
    vi.advanceTimersByTime(400);
    r.key("a");
    await r.reply();
    vi.advanceTimersByTime(60_000);
    expect(r.sent).toHaveLength(1);
    expect(r.game().request?.seq).toBe(f.step.request?.seq);
    expect(r.game().menu).not.toBeNull();
  });

  it("a key repeat does nothing, in a run or on the calling screen", async () => {
    const r = await rig(onCall().save, { defense: "auto" });
    r.key("a", true);
    expect(r.setting()).toBe("auto");
    r.key("a");
    r.key("a", true);
    expect(r.setting()).toBe("played");
  });

  it("an overlay and an open player card ignore A", async () => {
    const r = await rig(onCall().save, { defense: "played" });
    r.key("Escape");
    expect(r.top()).toBe("pause");
    r.key("a");
    expect(r.setting()).toBe("played");
    r.key("Escape");
    expect(r.top()).toBe("game");
    r.h.app["markCard"] = "someone" as never;
    r.key("a");
    expect(r.setting()).toBe("played");
  });
});

describe("AD15: A on a pending defense call starts a run there", () => {
  for (const half of [false, true])
    it(half ? "half-made" : "not started", async () => {
      const r = await rig(onCall().save, { defense: "played" });
      const seq = r.game().request?.seq;
      vi.advanceTimersByTime(10_000);
      expect(r.sent).toEqual([]);
      if (half) {
        r.key("1");
        expect((r.game().menu as { picks: string[] }).picks).toHaveLength(1);
      }
      r.key("a");
      expect(r.status()).toBe("Defense: Auto.");
      expect(loadSettings().defense).toBe("auto");
      expect(r.game().menu).toBeNull();
      vi.advanceTimersByTime(399);
      expect(r.sent).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(r.sent).toEqual([{ t: "autoAnswer", seq }]);
      await untilHis(r);
      expect(specOwns(r.game().request as DecisionRequest)).toBe(false);
    });

  it("on his own offense A only stores the setting", async () => {
    const f = find("his offense", (s) => s.request?.kind === "offenseCall", (_g, i) => i);
    const r = await rig(f.save, { defense: "played" });
    r.key("a");
    vi.advanceTimersByTime(10_000);
    expect(r.sent).toEqual([]);
    expect(r.game().menu).not.toBeNull();
    expect(r.status()).toBe("Defense: Auto.");
  });

  it("from Pause, Sim ahead's Defense row, the run starts on Resume, not before; and to Played and back in Pause leaves things as they were", async () => {
    const r = await rig(onCall().save, { defense: "played" });
    r.key("Escape");
    r.key("4");
    r.key("5");
    expect(r.top()).toBe("simAhead");
    expect(r.h.call<S.ScreenModel>("screenModel").rows[4]).toMatchObject({ label: "Defense", note: "Auto" });
    vi.advanceTimersByTime(5000);
    expect(r.sent).toEqual([]);
    r.key("Escape");
    expect(r.top()).toBe("pause");
    r.key("1");
    expect(r.top()).toBe("game");
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });
});

describe("AD17: Auto fails", () => {
  const FAILED = "Auto defense couldn't make this call. Make it yourself.";
  const refusals: [string, FromWorker][] = [
    ["a throw while choosing", { t: "answerError", code: "autoFailed", message: "test" }],
    ["a refused answer", { t: "answerError", code: "illegalOption", message: "test" }],
  ];
  for (const [what, reply] of refusals)
    it(`${what}: sent once, then the request is his with the status; the setting stays Auto and works on the next one`, async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      let fail = true;
      const r = await rig(onCall().save, { defense: "auto" }, (m: ToWorker) => (m.t === "autoAnswer" && fail ? reply : null));
      const seq = r.game().request?.seq;
      vi.advanceTimersByTime(400);
      await r.reply();
      vi.advanceTimersByTime(60_000);
      await r.reply();
      expect(r.sent).toEqual([{ t: "autoAnswer", seq }]);
      expect(r.game().request?.seq).toBe(seq);
      expect(r.game().menu).not.toBeNull();
      expect(r.status()).toBe(FAILED);
      expect(r.setting()).toBe("auto");
      // No retry, even when the game comes back from Pause.
      r.key("Escape");
      r.key("1");
      expect(r.top()).toBe("game");
      vi.advanceTimersByTime(60_000);
      await r.reply();
      expect(r.sent).toHaveLength(1);
      expect(r.game().menu).not.toBeNull();
      // He makes the call; Auto has the next request.
      fail = false;
      for (let i = 0; i < 4 && r.game().menu !== null; i++) r.key("1");
      expect(r.sent.at(-1)?.t).toBe("answer");
      await r.reply();
      vi.advanceTimersByTime(400);
      expect(r.sent.at(-1)?.t).toBe("autoAnswer");
      warn.mockRestore();
    });
});

describe("AD18: a hidden tab", () => {
  const doc = (): { hidden: boolean } => document as unknown as { hidden: boolean };
  it("hidden for 10 seconds, nothing is sent until it shows; then one answer", async () => {
    const r = await rig(onCall().save, { defense: "auto" });
    vi.advanceTimersByTime(100);
    doc().hidden = true;
    r.h.call("onVisibility", true);
    vi.advanceTimersByTime(10_000);
    await r.reply();
    expect(r.sent).toEqual([]);
    doc().hidden = false;
    r.h.call("onVisibility", false);
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });

  it("requests answered at once wait too", async () => {
    const f = find("a penalty", (_s, i, g) => g.auto[i] === true && g.steps[i - 1]?.request?.kind === "penalty");
    doc().hidden = true;
    const r = await rig(f.save, { defense: "auto" });
    vi.advanceTimersByTime(10_000);
    expect(r.sent).toEqual([]);
    doc().hidden = false;
    r.h.call("onVisibility", false);
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });

  it("A while hidden-and-due still hands the request over", async () => {
    const r = await rig(onCall().save, { defense: "auto" });
    doc().hidden = true;
    vi.advanceTimersByTime(10_000);
    r.key("a");
    doc().hidden = false;
    r.h.call("onVisibility", false);
    vi.advanceTimersByTime(5000);
    expect(r.sent).toEqual([]);
    expect(r.game().menu).not.toBeNull();
  });
});

describe("the keys in a run", () => {
  it("Esc, L and M do nothing; Space in the wait answers nothing", async () => {
    const r = await rig(onCall().save, { defense: "auto" });
    for (const k of ["Escape", "l", "m", " "]) r.key(k);
    expect(r.top()).toBe("game");
    expect(r.h.app["markCard"]).toBeNull();
    expect(r.game().menu).toBeNull();
    expect(r.sent).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });

  it("S changes the animation speed", async () => {
    const r = await rig(onCall().save, { defense: "auto", speed: "1x" });
    r.key("s");
    expect((r.h.app["settings"] as unknown as { speed: string }).speed).toBe("2x");
    expect(r.game().menu).toBeNull();
  });
});

describe("AD20: the screens", () => {
  const labels = (m: S.ScreenModel): string[] => m.rows.map((x) => `${x.key} ${x.label}`);

  // docs/specs/m3-sim-through-and-speed.md: Pause row 4 is Sim ahead, and Defense is its row 5.
  it("Pause has 7 choices; row 4 is Sim ahead, whose row 5 is Defense with its value, and Animation speed is gone", () => {
    for (const [defense, note] of [["auto", "Auto"], ["played", "Played"]] as const) {
      const p = S.pauseScreen({ hasPlay: true, defense });
      expect(p.rows).toHaveLength(7);
      expect(p.rows[3]).toMatchObject({ key: "4", label: "Sim ahead", on: true });
      const ahead = S.simAheadScreen({ defense, halfOver: false, ends: { drive: "end of this drive", quarter: "end of the 1st quarter", half: "end of the half", game: "end of the game" } });
      expect(ahead.rows[4]).toMatchObject({ key: "5", label: "Defense", note });
      expect(p.rows.some((x) => x.label === "Animation speed")).toBe(false);
    }
  });

  it("Settings has 6: row 5 is Game pace, then Esc", () => {
    const s = S.settingsScreen({ textSize: 100, reducedMotion: "system", systemReduced: false, markLabels: "involved", labelContent: "rating" } as Parameters<typeof S.settingsScreen>[0]);
    expect(s.rows).toHaveLength(6);
    expect(labels(s).slice(4)).toEqual(["5 Game pace", "Esc Back"]);
  });

  it("Game pace has 4: Defense, Auto-advance, Animation speed, Esc Back", () => {
    expect(labels(S.gamePaceScreen({ defense: "auto", autoAdvance: "off", speed: "2x" }))).toEqual(["1 Defense", "2 Auto-advance", "3 Animation speed", "Esc Back"]);
    expect(S.gamePaceScreen({ defense: "auto" }).rows[0]?.note).toBe("Auto");
    expect(S.gamePaceScreen({}).rows[0]?.note).toBe("Played");
  });

  it("each setting has a description; Defense's is the spec's", () => {
    const d = S.SETTINGS_DESCRIPTION as Readonly<Record<string, string | undefined>>;
    const settings = S.settingsScreen({ textSize: 100, reducedMotion: "system", systemReduced: false, markLabels: "involved", labelContent: "rating" } as Parameters<typeof S.settingsScreen>[0]);
    for (const x of [...settings.rows, ...S.gamePaceScreen({}).rows]) if (x.key !== "Esc") expect((x.action === "speed" ? speedDescription([1, 2]) : d[x.action]) ?? "", x.label).not.toBe("");
    expect(d["defense"]).toBe("Auto: the average coach calls your defense and their possession plays out fast. Played: you call it. A switches it during a game.");
  });

  it("in the App: Game pace opens from Settings, row 1 flips and stores it, Esc goes back", async () => {
    const r = await rig(onCall().save, { defense: "played" });
    r.h.call("openOverlay", { id: "settings" });
    r.key("5");
    expect(r.top()).toBe("gamePace");
    r.key("1");
    expect(r.setting()).toBe("auto");
    expect(loadSettings().defense).toBe("auto");
    expect(r.h.call<S.ScreenModel>("screenModel").rows[0]?.note).toBe("Auto");
    r.key("1");
    expect(loadSettings().defense).toBe("played");
    r.key("Escape");
    expect(r.top()).toBe("settings");
  });

  it("Controls and Touch say it", () => {
    expect(CONTROL_KEYS).toContainEqual(["A", "Defense: Auto or Played"]);
    expect(TOUCH_CONTROLS).toContainEqual(["Take the defense back", "Tap Take over while their drive plays out"]);
  });
});

describe("a resume mid-possession on Auto", () => {
  it("goes on after the wait, from the same request", async () => {
    const f = onCall();
    const r = await rig(f.save, { defense: "auto" });
    expect(r.game().request).toEqual((f.g.steps[f.from] as Step).request);
    vi.advanceTimersByTime(400);
    await r.reply();
    expect(r.game().request).toEqual(f.step.request);
  });
});
