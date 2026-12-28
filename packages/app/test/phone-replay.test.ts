// Engineer's tests for phone layout chunk 4, replay mode (docs/specs/m2-phone-layout.md, Decision 7,
// Decision 12, Layout, Replay mode, Open question 9; PH22, PH23). The pure parts (the sheet's rows,
// the settle, the panel estimate, the glyphs, the CSS), the resume rebuild against the live timeline,
// and the App's open, close and key routing on the fake DOM with a stub animator.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FromWorker } from "../src/engine/protocol";
import { checkSave, isSaveReplay, SAVE_SCHEMA_VERSION, Session, type SaveData, type SaveReplay } from "../src/engine/session";
import { readDetail, type GameEvent, type PlayEvent } from "../src/engine/types";
import { Animator } from "../src/ui/animator";
import type { FrameOpts } from "../src/ui/field";
import { Flights } from "../src/ui/flights";
import { FocusTrail } from "../src/ui/overlay";
import { pendingPlay } from "../src/ui/pending";
import { viewOf, markPositions } from "../src/ui/field";
import { boardCamera, followCamera, layoutFor, NO_INSETS } from "../src/ui/layout";
import { ownLinedUpYs } from "../src/ui/board";
import { canvasCamera, canvasSpan, stackedFit, stackedGeometry, stackedLayout } from "../src/ui/phone";
import { NO_REPLAY_REASON, lastPlaySheetScreen, pickRow } from "../src/ui/screens";
import { REPLAY_MODE, replayPanelEstimate, settleT, trackShare } from "../src/ui/scrub";
import { PHONE_GLYPH, PHONE_SCRUB_LABEL, ScrubBar } from "../src/ui/scrubbar";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simCurrentGame as simGame } from "./sim-games";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
const block = (sel: string): string => {
  const i = css.indexOf(`${sel} {`);
  if (i < 0) throw new Error(`no rule ${sel}`);
  return css.slice(i, css.indexOf("}", i));
};

// ---------------------------------------------------------------- the Last play sheet's rows

describe("PH23: the phone Last play sheet's rows (Open question 9)", () => {
  it("Copy details, Game log, Replay, Back in that order, keys 1, 2, R, Esc", () => {
    const m = lastPlaySheetScreen({ hasPlay: true, hasReplay: true });
    expect(m.rows.map((r) => [r.key, r.label])).toEqual([
      ["1", "Copy details"],
      ["2", "Game log"],
      ["R", "Replay"],
      ["Esc", "Back"],
    ]);
    expect(m.rows.every((r) => r.on)).toBe(true);
  });

  it("with no record the row is off, not removed, with the sheet's reason form; before the first play, 'no play yet'", () => {
    const none = lastPlaySheetScreen({ hasPlay: true, hasReplay: false });
    expect(none.rows.map((r) => r.key)).toEqual(["1", "2", "R", "Esc"]);
    expect(pickRow(none, "R")).toEqual({ t: "reason", text: `Replay: ${NO_REPLAY_REASON}.` });
    expect(NO_REPLAY_REASON).toBe("no replay for this play");
    const first = lastPlaySheetScreen({ hasPlay: false });
    expect(pickRow(first, "R")).toEqual({ t: "reason", text: "Replay: no play yet." });
    // Back never moves: it is the fourth row either way.
    expect(first.rows[3]?.key).toBe("Esc");
  });
});

// ---------------------------------------------------------------- settle and panel estimate

describe("the track's settle and the panel's estimate", () => {
  const tl = { setAt: 1000, total: 5000 };
  const markers = [
    { t: 1000, name: "Before the snap", kind: "set" },
    { t: 1600, name: "Snap", kind: "snap" },
    { t: 4800, name: "Whistle", kind: "whistle" },
  ] as unknown as Parameters<typeof settleT>[1];
  const W = 326;
  const tAtX = (x: number): number => tl.setAt + (x / W) * (tl.total - tl.setAt);

  it("a release within 8 px of a tick settles on that marker; past 8 px it stays where it was let go", () => {
    const snapX = trackShare(tl, 1600) * W;
    expect(settleT(tl, markers, tAtX(snapX + 7.9), W)).toBe(1600);
    expect(settleT(tl, markers, tAtX(snapX - 8), W)).toBe(1600);
    const off = tAtX(snapX + 8.5);
    expect(settleT(tl, markers, off, W)).toBeCloseTo(off, 6);
  });

  it("between two ticks in reach, the nearer wins; out of range clamps", () => {
    const close = [
      { t: 1600, name: "a", kind: "label" },
      { t: 1650, name: "b", kind: "label" },
    ] as unknown as Parameters<typeof settleT>[1];
    expect(settleT(tl, close, 1640, W)).toBe(1650);
    expect(settleT(tl, [], 99999, W)).toBe(5000);
    expect(settleT(tl, [], 0, W)).toBe(1000);
  });

  it("the estimate is 8 + the readout line + 44 + 8 + 44 + 8 + the bottom inset", () => {
    expect(replayPanelEstimate(1, 0)).toBe(8 + 21 + 44 + 8 + 44 + 8);
    expect(replayPanelEstimate(2, 34)).toBe(8 + 42 + 44 + 8 + 44 + 8 + 34);
    expect(REPLAY_MODE).toMatchObject({ edge: 32, touch: 44, button: 44, glyph: 16, settlePx: 8, repeatDelayMs: 400, repeatMs: 100 });
  });
});

// ---------------------------------------------------------------- the phone scrub panel

describe("the phone scrub panel: five distinct 16 px glyphs, named buttons", () => {
  it("every glyph is a 16 px SVG, no two alike, the steps as round-capped chevrons and no circle", () => {
    const all = Object.values(PHONE_GLYPH);
    expect(new Set(all).size).toBe(all.length);
    for (const g of all) {
      expect(g).toMatch(/width="16" height="16"/);
      expect(g).not.toMatch(/<circle/);
    }
    expect(PHONE_GLYPH.stepBack).toMatch(/stroke-linecap="round"/);
    expect(PHONE_GLYPH.stepForward).toMatch(/stroke-linecap="round"/);
  });

  it("the phone form has the five buttons with their names, in order, around the play button", () => {
    installFakeDom(390, 660);
    const bar = new ScrubBar(true);
    const el = bar.el as unknown as FakeEl;
    expect(el.classes).toEqual(expect.arrayContaining(["scrub", "phone-scrub"]));
    expect(el.getAttribute("aria-label")).toBe("Replay controls");
    const names = el.querySelectorAll("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([PHONE_SCRUB_LABEL.prevMarker, PHONE_SCRUB_LABEL.stepBack, expect.any(String), PHONE_SCRUB_LABEL.stepForward, PHONE_SCRUB_LABEL.nextMarker]);
    expect(bar.buttons?.play).toBe(bar.button);
    expect(new ScrubBar().buttons).toBeNull();
  });

  it("the CSS: a 44 px track 32 px in from each edge (12 px padding plus 20 px), 44 px buttons, never touch-action: none", () => {
    expect(block(".phone-scrub .scrub-track")).toMatch(/height: 44px/);
    expect(block(".phone-scrub .scrub-track")).toMatch(/margin: 0 20px/);
    expect(block(".scrub.phone-scrub")).toMatch(/calc\(var\(--safe-left\) \+ 12px\)/);
    expect(block(".phone-scrub .scrub-button")).toMatch(/width: 44px/);
    expect(block(".phone-scrub .scrub-button")).toMatch(/height: 44px/);
    expect(css).not.toMatch(/touch-action:\s*none/);
  });
});

// ---------------------------------------------------------------- PH22: the resume rebuild

/**
 * The live App over a whole simulated game: every step message through the real onStep, with an
 * animator that keeps what play() was given (the record the live path keeps) and nothing drawn.
 * After each step that commits a play: the record the live path kept for the step's last play (the
 * one before a request's showing of the next ruled play replaces it) and the save it wrote.
 */
interface LiveStep {
  readonly m: Extract<FromWorker, { t: "step" }>;
  readonly events: readonly GameEvent[];
  readonly last: PlayEvent;
  readonly live: Timeline;
  readonly save: SaveData;
}

function stubAnimator(): { anim: Record<string, unknown>; rec: () => Timeline | null } {
  let record: Timeline | null = null;
  const own: Record<string, unknown> = {
    play: (tl: Timeline) => {
      record = tl;
      return Promise.resolve();
    },
    setRecord: (tl: Timeline) => void (record = tl),
    clearRecord: () => void (record = null),
    replayRecord: () => (record === null ? null : { tl: record, scene: {} }),
    replayMoment: () => Promise.resolve(),
    cameraY: () => 0,
    shown: () => null,
    scrubState: () => null,
    marks: () => [],
    scrubPaints: false,
  };
  const anim = new Proxy(own, { get: (t, k: string) => (k in t ? t[k] : () => undefined) });
  return { anim, rec: () => record };
}

const liveCache = new Map<string, Promise<LiveStep[]>>();
/** Played once per seed and form. `merged`: the scripted game asks the human every play, so a step
 * never carries two; with `merged`, every defensive step whose run-off comes before its play is sent
 * together with the step before it, as the worker does when nobody is asked in between. */
function liveGame(seed: number, merged = false): Promise<LiveStep[]> {
  const key = `${seed}:${merged}`;
  const hit = liveCache.get(key);
  if (hit !== undefined) return hit;
  const p = playLive(seed, merged);
  liveCache.set(key, p);
  return p;
}

type StepMsg = Extract<FromWorker, { t: "step" }>;
function mergedSteps(seed: number): StepMsg[] {
  const g = simGame(seed);
  const steps = g.sent.filter((m): m is StepMsg => m.t === "step");
  const out: StepMsg[] = [];
  for (let i = 0; i < steps.length; i++) {
    const a = steps[i] as StepMsg;
    const b = steps[i + 1];
    const firstPlay = b?.events.findIndex((e) => e.t === "play") ?? -1;
    const join = b !== undefined && a.events.some((e) => e.t === "play") && firstPlay > 0 && b.events.slice(0, firstPlay).some((e) => e.t === "runoff" && e.seconds > 0) && (b.events[firstPlay] as PlayEvent).before.possession !== g.human;
    if (!join) {
      out.push(a);
      continue;
    }
    out.push({ ...b, events: [...a.events, ...b.events] });
    i++;
  }
  return out;
}

/**
 * `sameAtPrompt`: the human's call before each penalty or review prompt was Same call (lastSame, so
 * the prompt's showing starts his side in its huddle), and his answer to the prompt resets it, as
 * the App's submit does for any answer that isn't Same call or Earlier call.
 */
async function playLive(seed: number, merged: boolean, sameAtPrompt = false): Promise<LiveStep[]> {
  const g = simGame(seed);
  installFakeDom(1280, 720);
  (globalThis as unknown as { document: Record<string, unknown> }).document["documentElement"] = new FakeEl("html");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const { anim, rec } = stubAnimator();
  const saves: SaveData[] = [];
  let beforeShowing: Timeline | null | undefined;
  const showPending = (hh.app as unknown as { showPending(g: unknown, r: unknown): Promise<void> }).showPending;
  Object.assign(hh.app, {
    animator: anim,
    client: { send: () => undefined },
    flights: new Flights(),
    persist: (s: SaveData) => void saves.push(s),
    render: () => undefined,
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    renderStatus: () => undefined,
    wait: () => Promise.resolve(),
    requestBox: () => undefined,
    // The record before a request's showing of the next ruled play replaces it.
    showPending: function (this: unknown, gv: unknown, r: unknown) {
      beforeShowing = rec();
      return showPending.call(this, gv, r);
    },
  });
  const out: LiveStep[] = [];
  const events: GameEvent[] = [];
  for (const m of merged ? mergedSteps(seed) : g.sent) {
    if (m.t !== "step") continue;
    beforeShowing = undefined;
    const gv = (): Record<string, unknown> | null => (hh.app as unknown as { game: Record<string, unknown> | null }).game;
    if (sameAtPrompt && pendingPlay(m.request) !== null) gv()!["lastSame"] = true;
    await hh.call<Promise<void>>("onStep", m);
    if (sameAtPrompt && pendingPlay(m.request) !== null) gv()!["lastSame"] = false;
    events.push(...m.events);
    const plays = m.events.filter((e): e is PlayEvent => e.t === "play");
    const live = beforeShowing === undefined ? rec() : beforeShowing;
    if (plays.length > 0 && live !== null) out.push({ m, events: [...events], last: plays[plays.length - 1] as PlayEvent, live, save: saves[saves.length - 1] as SaveData });
  }
  return out;
}

describe("PH22: the record rebuilt on resume is the one the live session kept (save's replay hint)", () => {
  const view = viewOf(layoutFor(1280, 720, TEMPLATES.field), 0);
  const frame = (tl: Timeline, t: number): unknown => ({ marks: markPositions(view, tl, t), ball: at(tl.ball, t) });
  const sample = (tl: Timeline): number[] => [0, 50, 250, 700, 1500, 3000, tl.total - tl.setAt].filter((d) => tl.setAt + d <= tl.total);
  const rebuildWith = (seed: number, s: LiveStep, hint: SaveReplay | undefined): Timeline | null => {
    const g = simGame(seed);
    installFakeDom(1280, 720);
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const { anim, rec } = stubAnimator();
    Object.assign(hh.app, { animator: anim });
    hh.call("rebuildRecord", hh.game, s.last, s.events, hint);
    return rec();
  };
  const runoffBetween = (events: readonly GameEvent[], a: PlayEvent, b: PlayEvent): boolean => events.slice(events.indexOf(a) + 1, events.indexOf(b)).some((e) => e.t === "runoff" && e.seconds > 0);

  it("over whole games every save names the last play, and its rebuild draws the live record's frames from the set on (two-play defensive steps and request showings included)", { timeout: 300_000 }, async () => {
    let checked = 0;
    let twoPlayDefense = 0;
    let shownFirst = 0;
    let kickTries = 0;
    for (const [seed, merged] of [[1, false], [2, false], [3, false], [1, true]] as const) {
      const g = simGame(seed);
      for (const s of await liveGame(seed, merged)) {
        const hint = s.save.replay;
        expect(hint, `seed ${seed}`).toBeDefined();
        if (hint === undefined) continue;
        expect(hint.plays).toBe(s.events.filter((e) => e.t === "play").length);
        const rebuilt = rebuildWith(seed, s, hint);
        expect(rebuilt, `seed ${seed} play ${hint.plays}`).not.toBeNull();
        if (rebuilt === null) continue;
        expect(rebuilt.total - rebuilt.setAt).toBe(s.live.total - s.live.setAt);
        for (const d of sample(s.live)) expect(frame(rebuilt, rebuilt.setAt + d), `seed ${seed} play ${hint.plays} +${d} ms`).toEqual(frame(s.live, s.live.setAt + d));
        checked++;
        const plays = s.m.events.filter((e): e is PlayEvent => e.t === "play");
        if (plays.length >= 2 && s.last.before.possession !== g.human && runoffBetween(s.m.events, plays[plays.length - 2] as PlayEvent, s.last)) twoPlayDefense++;
        if (hint.pending) shownFirst++;
        if (hint.tryKickSpot !== undefined) kickTries++;
      }
    }
    expect(checked).toBeGreaterThan(400);
    expect(twoPlayDefense, "a defensive step carrying two plays with a run-off before the second").toBeGreaterThan(0);
    expect(kickTries, "kick tries rebuild with their stored spot").toBeGreaterThan(0);
    expect(shownFirst, "plays drawn by a request's showing (penalty choices)").toBeGreaterThan(0);
  });

  it("a Same call play that hits a penalty prompt keeps the showing's huddle start, though answering the prompt reset lastSame", { timeout: 300_000 }, async () => {
    let met = 0;
    for (const s of await playLive(2, false, true)) {
      const hint = s.save.replay as SaveReplay;
      if (!hint.pending) continue;
      met++;
      expect(hint.ownStart, `play ${hint.plays}`).toBe("huddle");
      const rebuilt = rebuildWith(2, s, hint);
      // The same inputs: the very drawing, from its first frame (the huddle start is before the set).
      expect(JSON.stringify(rebuilt)).toBe(JSON.stringify(s.live));
      // Recorded from lastSame at the commit instead ("lined"), the rebuild would start lined up: another drawing.
      expect(JSON.stringify(rebuildWith(2, s, { ...hint, ownStart: "lined" }))).not.toBe(JSON.stringify(s.live));
    }
    expect(met).toBeGreaterThan(0);
  });

  it("a hint for another play (the log moved on) is not used: the older-save rules apply", { timeout: 300_000 }, async () => {
    const s = (await liveGame(1)).find((x) => x.save.replay !== undefined && x.save.replay.tryKickSpot !== undefined);
    expect(s).toBeDefined();
    if (s === undefined) return;
    const hint = s.save.replay as SaveReplay;
    expect(rebuildWith(1, s, hint)).not.toBeNull();
    // A kick try with a hint off by one play: no spot to draw it with, so no record.
    expect(rebuildWith(1, s, { ...hint, plays: hint.plays - 1 })).toBeNull();
  });

  it("an older save (no hint): a play the run-off could have drawn two ways gets no record; one drawn one way is rebuilt", { timeout: 300_000 }, async () => {
    let refused = 0;
    let rebuilt = 0;
    for (const s of await liveGame(1)) {
      const prev = [...s.events.slice(0, s.events.indexOf(s.last))].reverse();
      const stop = prev.findIndex((e) => e.t === "play");
      const runoff = (stop < 0 ? prev : prev.slice(0, stop)).reduce((a, e) => a + (e.t === "runoff" && e.after.period === e.before.period ? e.before.clock - e.after.clock : 0), 0);
      const isTry = s.last.play.kind === "extraPoint" || (s.last.play.kind === "noPlay" && s.last.offense.call === "extraPoint");
      if (isTry || s.last.penalty !== null) continue;
      const human = s.last.before.possession === simGame(1).human ? "offense" : "defense";
      installFakeDom(1280, 720);
      const ctx = appHarness({ matchup: simGame(1).matchup, human: simGame(1).human }).call<TimelineCtx>("timelineCtx");
      const a = timeline({ event: s.last, runoffSeconds: 0, human, ownStart: "lined" }, TEMPLATES, ctx);
      const b = timeline({ event: s.last, runoffSeconds: runoff, human, ownStart: "lined" }, TEMPLATES, ctx);
      const twoWays = runoff > 0 && (a.total - a.setAt !== b.total - b.setAt || sample(a).some((d) => JSON.stringify(frame(a, a.setAt + d)) !== JSON.stringify(frame(b, b.setAt + d))));
      const got = rebuildWith(1, s, undefined);
      if (twoWays) {
        expect(got, `play ${s.save.replay?.plays}: ambiguous, refused`).toBeNull();
        refused++;
      } else if (runoff === 0 && readDetail(s.last.play).closeCall === undefined) {
        expect(got, `play ${s.save.replay?.plays}: one way, rebuilt`).not.toBeNull();
        rebuilt++;
      }
    }
    expect(refused).toBeGreaterThan(0);
    expect(rebuilt).toBeGreaterThan(0);
  });

  it("a resumed step hands the save's hint to the rebuild: the resumed App holds the live record", { timeout: 300_000 }, async () => {
    const steps = await liveGame(2);
    const s = steps.find((x) => pendingPlay(x.m.request) === null && x.save.replay !== undefined && x.save.replay.runoffSeconds > 0) ?? steps.find((x) => pendingPlay(x.m.request) === null);
    expect(s).toBeDefined();
    if (s === undefined) return;
    const g = simGame(2);
    installFakeDom(1280, 720);
    (globalThis as unknown as { document: Record<string, unknown> }).document["documentElement"] = new FakeEl("html");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const { anim, rec } = stubAnimator();
    const saves: SaveData[] = [];
    Object.assign(hh.app, { animator: anim, client: { send: () => undefined }, flights: new Flights(), persist: (x: SaveData) => void saves.push(x), render: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, renderStatus: () => undefined, wait: () => Promise.resolve(), requestBox: () => undefined });
    // As the worker sends it on Continue: the whole log, and the stored save with its hint.
    await hh.call<Promise<void>>("onStep", { ...s.m, resumed: true, events: s.events, save: s.save });
    const got = rec();
    expect(got).not.toBeNull();
    for (const d of sample(s.live)) expect(frame(got as Timeline, (got as Timeline).setAt + d)).toEqual(frame(s.live, s.live.setAt + d));
    // The hint stays in the save the resumed App writes.
    expect(saves[0]?.replay).toEqual(s.save.replay);
  });
});

describe("the save's replay hint in the worker: optional, validated, handed back on resume", () => {
  const g = simGame(1);
  const base = (g.sent.filter((m) => m.t === "step").at(-20) as Extract<FromWorker, { t: "step" }>).save;
  const hint: SaveReplay = { plays: 3, runoffSeconds: 12, ownStart: "lined", pending: false };
  const resume = (save: unknown): FromWorker[] => {
    const sent: FromWorker[] = [];
    new Session(prepared(), (m) => sent.push(m)).handle({ t: "resume", save });
    return sent;
  };

  it("the hint is no part of the schema version and a save without it resumes as before", () => {
    // 7 since coachStyles.
    expect(SAVE_SCHEMA_VERSION).toBe(7);
    expect(checkSave(base, base.dataHash, base.codeHash, base.coachStyles).ok).toBe(true);
    const step = resume(base).find((m) => m.t === "step");
    expect(step).toBeDefined();
    expect((step as Extract<FromWorker, { t: "step" }>).save.replay).toBeUndefined();
  });

  it("a save with a valid hint resumes and the resumed step's save carries it back", () => {
    const step = resume({ ...base, replay: hint }).find((m) => m.t === "step") as Extract<FromWorker, { t: "step" }>;
    expect(step.save.replay).toEqual(hint);
    expect(isSaveReplay({ ...hint, tryKickSpot: 15, clock: 600 })).toBe(true);
  });

  it("a hint that fails the schema is dropped, never a damaged save", () => {
    for (const bad of [{ ...hint, runoffSeconds: -1 }, { ...hint, ownStart: "late" }, { ...hint, extra: 1 }, "x"]) {
      const c = checkSave({ ...base, replay: bad }, base.dataHash, base.codeHash, base.coachStyles);
      expect(c.ok).toBe(true);
      if (c.ok) expect(c.save.replay).toBeUndefined();
      const step = resume({ ...base, replay: bad }).find((m) => m.t === "step") as Extract<FromWorker, { t: "step" }>;
      expect(step.save.replay).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------- the App: open, close, keys

describe("PH23 and PS9 in the App: open, close and keys (stub animator)", () => {
  const g = simGame(2);
  installFakeDom(390, 660);
  const tl = timeline({ event: g.plays[3] as PlayEvent, runoffSeconds: 0 }, TEMPLATES, appHarness({ matchup: g.matchup, human: g.human }).call<TimelineCtx>("timelineCtx"));

  function mount(o: { record?: boolean; reduced?: boolean; top?: "game" | "details" } = {}) {
    installFakeDom(390, 660);
    const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { reducedMotion: o.reduced === false ? "off" : "on" } });
    const calls: string[] = [];
    const sent: unknown[] = [];
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const play = new FakeEl("button");
    const line = new FakeEl("section");
    line.className = "ov-report phone-last";
    line.setAttribute("data-form", "full");
    hh.panel.append(line);
    Object.assign(hh.game, { menu: {}, lastPlay: g.plays[3] });
    Object.assign(hh.app, {
      layoutModeNow: "stacked",
      phoneGeo: geo,
      layoutNow: stackedLayout(geo, TEMPLATES.field),
      phoneWin: null,
      replay: null,
      replayDrag: null,
      replaySwitchFrom: null,
      replayWin: null,
      stack: o.top === "details" ? [{ id: "game" }, { id: "details" }] : [{ id: "game" }],
      reducedQuery: { matches: false },
      client: { send: (m: unknown) => void sent.push(m) },
      clicks: { cancel: () => void calls.push("cancelClicks") },
      screenTrail: { close: () => null },
      replayChrome: { strip: new FakeEl("section"), gap: new FakeEl("div"), bar: { button: play, el: new FakeEl("section"), track: new FakeEl("div") } },
      animator: {
        replayRecord: () => (o.record === false ? null : { tl, scene: {} }),
        replay: (t: number) => void calls.push(`replay ${t}`),
        scrubTo: (t: number) => void calls.push(`scrubTo ${t}`),
        endScrub: () => void calls.push("endScrub"),
        relayout: () => void calls.push("relayout"),
        cameraY: () => 0,
        scrubState: () => null,
        scrubPaints: false,
      },
      renderPhoneRail: () => void calls.push("renderPhoneRail"),
      render: () => void calls.push("render"),
      syncReplayBar: () => undefined,
    });
    const key = (k: string, repeat = false): void => hh.call("onKey", { key: k, repeat, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return { hh, calls, sent, play, line, key };
  }

  it("the Replay row opens the mode at the set: the sheet leaves, nothing goes to the worker, the game is not animating", () => {
    const m = mount({ top: "details", reduced: false });
    m.hh.call("act", { id: "details" }, { key: "R", label: "Replay", action: "replay", on: true });
    expect(m.hh.app["replay"]).toMatchObject({ mode: "stacked" });
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
    expect(m.calls).toContain(`replay ${tl.setAt}`);
    expect(m.calls.indexOf("renderPhoneRail")).toBeLessThan(m.calls.indexOf(`replay ${tl.setAt}`));
    expect(m.sent).toEqual([]);
    expect(m.hh.app["animating"]).toBe(false);
    expect(m.hh.app["autoAdvancing"]).toBe(false);
    expect(m.play.focused).toBe(true);
  });

  it("under reduced motion the mode opens on the set's still, never a replay", () => {
    const m = mount({ reduced: true });
    m.hh.call("openReplay");
    expect(m.calls).toContain(`scrubTo ${tl.setAt}`);
    expect(m.calls.some((c) => c.startsWith("replay "))).toBe(false);
  });

  it("Done (Esc) ends the scrub, re-lays the resting camera even in the same mode (a resize in replay), and returns to the calling screen with focus on the Last play line; nothing sent", () => {
    const m = mount({ reduced: false });
    m.hh.call("openReplay");
    m.calls.length = 0;
    m.key("Escape");
    expect(m.hh.app["replay"]).toBeNull();
    expect(m.hh.app["layoutModeNow"]).toBe("stacked");
    expect(m.calls).toEqual(["endScrub", "relayout", "render"]);
    expect(m.line.focused).toBe(true);
    expect(m.hh.app["stack"]).toEqual([{ id: "game" }]);
    expect(m.sent).toEqual([]);
  });

  it("R: on the calling screen it opens the mode; with the sheet up it picks the Replay row; a key repeat does nothing", () => {
    const a = mount({ reduced: false });
    a.key("r", true);
    expect(a.hh.app["replay"] ?? null).toBeNull();
    a.key("r");
    expect(a.hh.app["replay"]).not.toBeNull();
    const b = mount({ top: "details", reduced: false });
    b.key("R");
    expect(b.hh.app["replay"]).not.toBeNull();
    expect(b.hh.app["stack"]).toEqual([{ id: "game" }]);
  });

  it("R with no record does nothing on the calling screen; with the sheet up it shows the row's reason", () => {
    const a = mount({ record: false });
    a.key("r");
    expect(a.hh.app["replay"] ?? null).toBeNull();
    expect(a.calls).toEqual([]);
    const b = mount({ record: false, top: "details" });
    Object.assign(b.hh.app, { renderStatus: () => undefined });
    b.key("R");
    expect(b.hh.app["replay"] ?? null).toBeNull();
    expect(b.hh.app["status"]).toBe(`Replay: ${NO_REPLAY_REASON}.`);
    expect(b.hh.app["stack"]).toEqual([{ id: "game" }, { id: "details" }]);
  });

  it("in the mode no menu key reaches the call sheet: a number key picks nothing", () => {
    const m = mount({ reduced: false });
    m.hh.call("openReplay");
    let picked = false;
    Object.assign(m.hh.app, { pick: () => void (picked = true), pickInGame: () => void (picked = true) });
    m.key("1");
    m.key("t");
    expect(picked).toBe(false);
    expect(m.hh.app["replay"]).not.toBeNull();
  });
});

// ---------------------------------------------------------------- short: four rows in the pinned column

describe("Open question 9, answer 4: short's four sheet rows drop to 44 px when they don't fit the pinned column", () => {
  const g = simGame(1);
  function sheet(rowsTop: number) {
    installFakeDom(800, 280);
    // The column's 16 px top padding (styles.css): the rows must start under it.
    (globalThis as unknown as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingTop: "16px" });
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    Object.assign(hh.app, { layoutModeNow: "short", shortGeo: {}, stack: [{ id: "game" }, { id: "details" }] });
    const col = new FakeEl("div");
    col.className = "split-rows";
    col.rect = { left: 0, top: 56, width: 200, height: 224, right: 200, bottom: 280 };
    Object.assign(col, { scrollHeight: 300 });
    const rows = new FakeEl("div");
    rows.className = "rows";
    rows.rect = { left: 0, top: rowsTop, width: 200, height: 210, right: 200, bottom: rowsTop + 210 };
    col.append(rows);
    hh.panel.append(col);
    hh.call("fitSplitRows");
    return col;
  }

  it("rows that fit under the column's padding keep 48 px (no class)", () => {
    expect(sheet(72).classes).toEqual(["split-rows"]);
  });

  it("rows over the column's top take the 44 px step; still over, the column scrolls held at its bottom so Back stays in reach", () => {
    const col = sheet(71);
    expect(col.classes).toEqual(expect.arrayContaining(["rows-44", "rows-over"]));
    expect(col.scrollTop).toBe(300);
    expect(block("html.layout-short .short-split > .split-rows.rows-44 > .rows > .row")).toMatch(/min-height: 44px/);
    expect(block("html.layout-short .short-split > .split-rows.rows-44 > .rows")).toMatch(/gap: 4px/);
  });
});

// ---------------------------------------------------------------- Decision 12 on desktop

describe("Decision 12 on desktop: a resume whose record rebuilds shows the scrub bar at rest-away (PS2, PS6)", () => {
  const G = globalThis as unknown as Record<string, unknown>;
  const stubCtx = (): CanvasRenderingContext2D =>
    new Proxy({} as Record<string, unknown>, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === "measureText") return (s: string) => ({ width: s.length * 7, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 });
        if (/^create/.test(k)) return () => ({ addColorStop: () => undefined });
        if (k === "getTransform") return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        return () => undefined;
      },
      set(t, k: string, v: unknown) {
        t[k] = v;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;

  it("after Continue on the calling screen: the bar shows, the board keeps today's frame, and the first . cuts to the record's end", { timeout: 300_000 }, async () => {
    const steps = await liveGame(2);
    const s = steps.find((x) => x.m.request?.kind === "offenseCall" && x.m.request.state !== null && x.save.replay !== undefined);
    expect(s).toBeDefined();
    if (s === undefined) return;
    installFakeDom(1280, 720);
    G["requestAnimationFrame"] = (cb: (t: number) => void): unknown => setTimeout(() => cb(performance.now()), 16);
    G["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>): void => clearTimeout(id);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    try {
      const g = simGame(2);
      const h = appHarness({ matchup: g.matchup, human: g.human, events: [], settings: { reducedMotion: "off" } });
      const app = h.app as unknown as Record<string, unknown> & { frameOpts(): FrameOpts; updatePreview(): void; fitBoard(): void; drawBoard(): void; syncScrub(): void; footer(game: boolean): FakeEl };
      const layout = layoutFor(1280, 720, TEMPLATES.field);
      const animator = new Animator(new FakeEl("canvas") as unknown as HTMLCanvasElement, () => layout, () => TEMPLATES, () => app.frameOpts());
      const board = new FakeEl("canvas");
      (board as unknown as { getContext(): CanvasRenderingContext2D }).getContext = stubCtx;
      const sent: unknown[] = [];
      Object.assign(app, { animator, client: { send: (m: unknown) => void sent.push(m) }, menuEnter: null, previewKey: "", previewFrame: null, board, canvas2d: true, boardCompact: false, markCardHovered: false, scrubBar: null, scrubOn: false, scrubDrag: null, cardsRow: null, keyedSinceMove: false, cardTrail: new FocusTrail(), flights: new Flights(), intro: null, pressed: null, revealPending: false, layoutNow: layout, persist: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, renderStatus: () => undefined });
      app["render"] = () => {
        app.updatePreview();
        app.fitBoard();
      };
      animator.onRedraw = () => {
        app.drawBoard();
        app.syncScrub();
      };
      // The calling screen as render builds it at 1280x720 (as play-scrubber.spec.test.ts's mount).
      const panel = h.panel;
      panel.classList.add("wide");
      panel.rect = { left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 };
      const plate = new FakeEl("section");
      plate.classList.add("situation-plate");
      plate.rect = { left: 0, top: 24, width: 1160, height: 64, right: 1160, bottom: 88 };
      const left = new FakeEl("div");
      left.classList.add("call-left");
      const report = new FakeEl("div");
      report.classList.add("ov-report");
      report.rect = { left: 0, top: 104, width: 560, height: 60, right: 560, bottom: 164 };
      const compact = new FakeEl("div");
      compact.classList.add("compact-card");
      report.append(compact);
      left.append(report);
      const menu = new FakeEl("div");
      menu.classList.add("ov-menu");
      const row = new FakeEl("button");
      row.setAttribute("data-i", "0");
      menu.append(row);
      const foot = app.footer(true);
      foot.rect = { left: 0, top: 0, width: 1160, height: 73, right: 1160, bottom: 73 };
      panel.append(plate, left, menu, foot);
      (G["document"] as Record<string, unknown>)["documentElement"] = new FakeEl("html");
      (G["document"] as Record<string, unknown>)["activeElement"] = row;

      // Continue: the worker's resumed step, the whole log and the stored save with its hint.
      await h.call<Promise<void>>("onStep", { ...s.m, resumed: true, events: s.events, save: s.save });
      app.fitBoard();
      const rec = animator.replayRecord();
      expect(rec).not.toBeNull();
      if (rec === null) return;
      expect(rec.tl.total).toBeGreaterThan(rec.tl.setAt);
      const bar = app["scrubBar"] as { el: FakeEl; track: FakeEl } | null;
      expect(bar?.el.isConnected, "PS2: the bar shows").toBe(true);
      // PS6: the board shows the resumed calling screen's own frame, not the record; no playhead.
      expect(animator.shown()?.tl).not.toBe(rec.tl);
      expect(animator.scrubState()).toBeNull();
      expect(bar?.track.getAttribute("aria-valuetext")).toBe("Last play");
      // The first . cuts to the record at its end.
      h.call("onKey", { key: ".", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      expect(animator.shown()?.tl).toBe(rec.tl);
      expect(animator.scrubState()?.t).toBe(rec.tl.total);
      expect(sent.filter((x) => (x as { t: string }).t === "answer")).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------- the stacked board's whistle frame

describe("Layout, Stacked: the board's camera on the last play's whistle frame is followCamera at the board's yards (scrub spec decision 4)", () => {
  const g = simGame(1);
  function board(shownRecord: boolean) {
    installFakeDom(390, 660);
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const ctx = hh.call<TimelineCtx>("timelineCtx");
    // A same-possession play the ball carried 15 yards or more: the follow has panned at the whistle.
    const ev = g.plays.find((p) => p.after.possession === p.before.possession && p.play.kind !== "extraPoint" && Math.abs(at(timeline({ event: p, runoffSeconds: 0 }, TEMPLATES, ctx).ball, Infinity).y - p.before.spot) >= 15) as PlayEvent;
    const tl = timeline({ event: ev, runoffSeconds: 0, human: ev.before.possession === g.human ? "offense" : "defense" }, TEMPLATES, ctx);
    const other = timeline({ event: g.plays[g.plays.indexOf(ev) + 1] as PlayEvent, runoffSeconds: 0 }, TEMPLATES, ctx);
    const geo = stackedGeometry(390, 660, NO_INSETS);
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: 660 - 288, s: geo.s, textScale: 1, heights: { full: 90 }, hasTracker: false });
    const shown = shownRecord ? { tl, t: tl.total } : { tl: other, t: 0 };
    Object.assign(hh.game, { state: ev.after, framePossession: ev.before.possession });
    Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: geo, layoutNow: stackedLayout(geo, TEMPLATES.field), phoneFit: fit, animator: { shown: () => shown, replayRecord: () => ({ tl, scene: {} }) } });
    const yards = ((fit.board as { top: number; bottom: number }).bottom - (fit.board as { top: number }).top) / geo.s;
    return { hh, tl, other, geo, fit, yards, cam: hh.call<number | null>("boardCanvasCamera") };
  }

  it("the record's frame: followCamera(tl, t, board yards), moved to the canvas's top", () => {
    const b = board(true);
    const F = TEMPLATES.field;
    const want = canvasCamera(followCamera(b.tl, b.tl.total, b.yards, F.losFromTop, F.panEdgeYards), (b.fit.board as { top: number }).top, canvasSpan(b.geo).top, b.geo.s);
    expect(b.cam).toBeCloseTo(want, 9);
    // Not the lined-up board camera: the follow panned with the ball.
    const lined = canvasCamera(boardCamera(b.tl.los, b.yards, ownLinedUpYs(b.tl, b.tl.total, "O"), "O", F.losFromTop), (b.fit.board as { top: number }).top, canvasSpan(b.geo).top, b.geo.s);
    expect(Math.abs((b.cam as number) - lined)).toBeGreaterThan(1);
  });

  it("any other frame (a lineup, a preview) keeps boardCamera", () => {
    const b = board(false);
    const F = TEMPLATES.field;
    expect(b.cam).not.toBeNull();
    const viaBoard = canvasCamera(boardCamera(b.other.los, b.yards, ownLinedUpYs(b.other, 0, "O"), "O", F.losFromTop), (b.fit.board as { top: number }).top, canvasSpan(b.geo).top, b.geo.s);
    const viaBoardX = canvasCamera(boardCamera(b.other.los, b.yards, ownLinedUpYs(b.other, 0, "X"), "X", F.losFromTop), (b.fit.board as { top: number }).top, canvasSpan(b.geo).top, b.geo.s);
    expect([viaBoard, viaBoardX].some((c) => Math.abs(c - (b.cam as number)) < 1e-9)).toBe(true);
  });
});
