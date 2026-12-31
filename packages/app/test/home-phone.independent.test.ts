// Independent spec tests for Home on phones and its interaction with Close & Back
// (docs/specs/m3-calling-screen-playbook-and-routes.md "First slice" / "Home on phones" /
// "The Why sheet" / FS-1..FS-23, and docs/specs/m2-close-and-back.md).
// Written directly from the spec text over real worker recommendations using fresh seeds (71-74).

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { SystemBack, type HistoryLike } from "../src/ui/back";
import { ClickPicker, ClickRun, LaterClicks, TapRun } from "../src/ui/click";
import { HomeAdvice, PICKED, type HomePick } from "../src/ui/home";
import { coachLine } from "../src/ui/homeDom";
import { fitCoachLine } from "../src/ui/homePhone";
import { layoutFor } from "../src/ui/layout";
import { current, HOME, type MenuState, type Row } from "../src/ui/menu";
import { pathLegal } from "../src/ui/recent";
import { GENDERED } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, appLabels, FakeEl, installFakeDom, MOTION, TEMPLATES, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const stylesCss = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

type PhoneMode = "stacked" | "short";
const VIEWPORT: Readonly<Record<PhoneMode, readonly [number, number]>> = {
  stacked: [375, 548],
  short: [750, 360],
};

interface RecordedSnap {
  readonly seed: number;
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly recommendation: Recommendation | null;
}

/** Minimal fake browser history supporting Chrome's no-touch Back skip intervention. */
class FakeHistory implements HistoryLike {
  private entries: { state: unknown; userActive: boolean }[] = [{ state: null, userActive: true }];
  private index = 0;
  leftSite = false;
  onPop: (() => void) | null = null;
  private userActive = true;

  constructor(private readonly chromeSkip = false) {}

  get state(): unknown {
    return this.entries[this.index]?.state ?? null;
  }

  markInput(): void {
    this.userActive = true;
  }

  pushState(data: unknown): void {
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push({ state: data, userActive: this.userActive });
    this.index = this.entries.length - 1;
  }

  go(delta: number): void {
    const next = this.index + delta;
    if (next < 0) {
      this.leftSite = true;
      return;
    }
    if (next >= this.entries.length) return;
    this.index = next;
    this.onPop?.();
  }

  /** Simulates the phone/browser Back button. */
  browserBack(): void {
    if (this.index <= 0) {
      this.leftSite = true;
      return;
    }
    this.userActive = false;
    this.index -= 1;
    if (this.chromeSkip) {
      while (this.index > 0 && !this.entries[this.index]!.userActive) {
        this.index -= 1;
      }
    }
    this.onPop?.();
  }
}

let worker: TestWorker;
let readyMsg: Extract<FromWorker, { t: "ready" }>;
let labels: Record<string, string>;
const recorded: RecordedSnap[] = [];

beforeAll(async () => {
  const started = await startWorker();
  worker = started;
  readyMsg = started.early.find((m) => m.t === "ready") as typeof readyMsg;
  labels = appLabels();
  // Walk fresh seeds 71-74 to collect real fourth-down, try, continue, and clock scenarios.
  for (const seed of [71, 72, 73, 74]) {
    let step = worker.send({ t: "newGame", leagueSeed: 2026, seed, human: seed % 2 === 0 ? "away" : "home" }).find(isStep);
    while (step?.request != null) {
      const req = step.request;
      const ask =
        req.kind === "offenseCall" ||
        req.kind === "defenseCall" ||
        req.kind === "try" ||
        (req.kind === "continue" && req.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true);
      const recommendation = ask ? worker.recommend(req.seq) : null;
      recorded.push({ seed, step, request: req, recommendation });
      step = worker.send({ t: "answer", answer: scriptedAnswer(req, seed) }).find(isStep);
    }
  }
  installBrowser();
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Independent phone rig driving the real App methods over fake DOM. */
class PhoneRig {
  readonly sent: ToWorker[] = [];
  readonly history: FakeHistory;
  readonly back: SystemBack;
  readonly h: AppHarness;
  readonly restoreLast = vi.fn();

  constructor(
    step: Step,
    readonly mode: PhoneMode = "stacked",
    homeOn = true,
    chromeSkip = false,
  ) {
    installFakeDom(...VIEWPORT[mode]);
    this.h = appHarness({ matchup: step.matchup, human: step.human, settings: { defense: "played", autoAdvance: "off" } });
    const layout = layoutFor(1280, 720, TEMPLATES.field);
    this.history = new FakeHistory(chromeSkip);
    this.back = new SystemBack(
      this.history,
      () => this.h.call("systemEscape"),
      () => this.h.call("backLevel"),
    );
    this.history.onPop = () => this.back.pop();
    const stubs = drawingStubs({ animated: [], said: [], now: () => this.game(), hold: () => null });
    // Restore real renderStatus so note-line and short breadcrumb cell status updates execute authentically.
    delete stubs["renderStatus"];
    const app = this.h.app;
    Object.assign(app, stubs, {
      ui: readyMsg.ui,
      game: null,
      home: new HomeAdvice(homeOn),
      layoutModeNow: mode,
      phoneGeo: mode === "stacked" ? { width: 375, height: 548, bandBottom: 56, stripBottom: 100, s: 6.8 } : null,
      shortGeo: mode === "short" ? { height: 360, side: { left: 422, width: 320 }, bandBottom: 56, stripBottom: 100 } : null,
      layoutNow: layout,
      animator: Object.assign(stubs["animator"] as Record<string, unknown>, { still: vi.fn(), restoreLast: this.restoreLast, layout }),
      inputMode: "touch",
      touchHintSeen: true,
      heldKey: null,
      scrolledAt: -Infinity,
      advisedAt: -Infinity,
      callingAt: -Infinity,
      whyClosedAt: -Infinity,
      whyRun: new ClickRun(),
      laterClicks: new LaterClicks(),
      taps: new TapRun(),
      clicks: new ClickPicker(),
      motion: MOTION,
      systemBack: this.back,
      working: false,
      storageWarning: null,
      phoneFit: null,
      client: {
        send: (m: ToWorker) => {
          if (m.t === "box") return;
          this.sent.push(m);
        },
      },
    });
    // Wire render so markCard, panel, and SystemBack stay synced as in the real App.
    const origRender = app["render"] as (() => void) | undefined;
    app["render"] = () => {
      if (typeof origRender === "function") origRender.call(app);
      this.syncPanel();
      this.back.sync();
    };
  }

  game(): GameNow & { menu: MenuState | null } {
    return this.h.app["game"] as unknown as GameNow & { menu: MenuState | null };
  }

  top(): string {
    return (this.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id ?? "";
  }

  screen(): string {
    const m = this.game().menu;
    return m === null ? "" : current(m);
  }

  answers(): { path: readonly string[] }[] {
    return this.sent.filter((m): m is Extract<ToWorker, { t: "answer" }> => m.t === "answer").map((m) => m.answer);
  }

  /** Rebuilds the phone calling panel into h.panel and runs renderNoteLine. */
  syncPanel(): FakeEl[] {
    const g = this.game();
    if (g == null) return [];
    const nodes = this.h.call<FakeEl[]>("phoneGamePanel", g, g.state);
    this.h.panel.replaceChildren(...nodes);
    this.h.call("renderNoteLine", this.h.panel);
    const why = this.whySheet();
    this.h.markCard.replaceChildren(...(why === null ? [] : [why]));
    return nodes.flatMap((e) => [e, ...e.all()]);
  }

  panelNodes(): FakeEl[] {
    return this.syncPanel();
  }

  tiles(): FakeEl[] {
    return this.panelNodes().filter((e) => e.has("row") && e.dataset["key"] !== undefined);
  }

  tile(key: string): FakeEl {
    const t = this.tiles().find((e) => e.dataset["key"] === key);
    if (t === undefined) throw new Error(`no tile with key "${key}" on ${this.screen()}`);
    return t;
  }

  picks(): readonly HomePick[] {
    return this.h.call<{ homePicks?: readonly HomePick[] }>("menuExtra", this.game()).homePicks ?? [];
  }

  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }

  whySheet(): FakeEl | null {
    return (this.h.call<{ el: FakeEl } | null>("whyOpen"))?.el ?? null;
  }

  /** Feeds a recorded step and optional recommendation directly into the App. */
  async loadSnap(snap: RecordedSnap, opts: { advice?: Recommendation | null; skipAdvice?: boolean } = {}): Promise<this> {
    this.h.call("onWorker", snap.step);
    await flush();
    if (!opts.skipAdvice) {
      const rec = "advice" in opts ? opts.advice : snap.recommendation;
      if (rec !== undefined) {
        this.h.call("onWorker", { t: "recommendation", seq: snap.request.seq, recommendation: rec } as FromWorker);
        await flush();
      }
    }
    this.syncPanel();
    return this;
  }

  /** Constructs a synthetic touch PointerEvent. */
  touchEvent(type: string, at: number, x: number, y: number, target: FakeEl | null = null): Record<string, unknown> {
    return {
      type,
      timeStamp: at,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      detail: 1,
      clientX: x,
      clientY: y,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    };
  }

  /** Points rowKeyAt/tileAt at an element for the next pointer event. */
  aimAt(el: FakeEl | null): void {
    const app = this.h.app as unknown as { rowKeyAt: (e: unknown) => string | null; tileAt: (e: unknown) => FakeEl | null };
    app.rowKeyAt = () => el?.dataset["key"] ?? null;
    app.tileAt = () => (el !== null && el.has("row") ? el : null);
  }

  /** Full touch press + lift on an element, respecting capture tapDown/tapUp and SystemBack input. */
  tap(el: FakeEl | null, at = performance.now(), x = 100, y = 400, duration = 40): void {
    this.aimAt(el);
    const down = this.touchEvent("pointerdown", at, x, y, el);
    if (this.h.call<boolean>("tapDown", down) === false) this.h.call("rowDown", down);
    const up = this.touchEvent("pointerup", at + duration, x, y, el);
    this.history.markInput();
    this.back.input();
    if (this.h.call<boolean>("tapUp", up) === false) this.h.call("rowUp", up);
    this.syncPanel();
  }

  /** Records user input for SystemBack (e.g. tapping a non-row button like Why). */
  userInput(): void {
    this.history.markInput();
    this.back.input();
  }

  key(k: string, repeat = false): void {
    if (!["Escape", "Alt", "Control", "Meta", "Shift", "BrowserBack"].includes(k)) this.userInput();
    this.h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    this.syncPanel();
  }
}

const findSnap = (pred: (s: RecordedSnap) => boolean, label: string): RecordedSnap => {
  const found = recorded.find(pred);
  if (found === undefined) throw new Error(`no recorded snap matching: ${label}`);
  return found;
};

const isFourthDecision = (s: RecordedSnap): boolean =>
  s.request.kind === "offenseCall" &&
  s.step.state?.down === 4 &&
  s.recommendation !== null &&
  (s.recommendation.decision?.options ?? []).some((o) => o.id !== "go");

// ================================================================ 1. Fourth down on phones

describe("1. Fourth down on phones (stacked & short)", () => {
  it.each(["stacked", "short"] as const)("renders decision options as tiles with Go for it sub '<Formation>, <Play>. <Confidence>' and kicks as tiles (%s)", async (mode) => {
    const snap = findSnap((s) => isFourthDecision(s) && (s.recommendation?.decision?.options.length ?? 0) >= 2, "4th down with >=2 options");
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);
    const options = snap.recommendation!.decision!.options;
    const picks = rig.picks();
    expect(picks.length).toBe(options.length);

    // Heading is fourth down choice heading.
    const heading = rig.panelNodes().find((e) => e.has("crumbs"))?.textContent ?? "";
    expect(heading).toContain("4th down: coordinator's picks");

    for (const p of picks) {
      const tile = rig.tile(p.key);
      expect(tile.has("home-pick")).toBe(true);
      expect(tile.all().find((e) => e.has("label"))?.textContent).toBe(p.title);
      const sub = tile.all().find((e) => e.has("tile-sub"))?.textContent ?? "";
      if (p.title === "Go for it") {
        expect(p.call.side).toBe("offense");
        const offCall = p.call as Extract<HomePick["call"], { side: "offense" }>;
        const expectedFormation = labels[offCall.formation ?? ""] ?? offCall.formation ?? "";
        const expectedPlay = labels[offCall.call] ?? offCall.call;
        expect(sub).toBe(`${expectedFormation}, ${expectedPlay}. ${p.confidence}`);
      } else if (p.title === "Punt") {
        expect(sub).toBe(p.confidence);
      } else if (p.title === "Field goal") {
        expect(snap.request.kind).toBe("offenseCall");
        const yards = (snap.request as Extract<DecisionRequest, { kind: "offenseCall" }>).fieldGoalYards;
        expect(sub).toBe(`${yards} yards. ${p.confidence}`);
      }
      // No play card art on phone tiles.
      expect(tile.all().some((e) => e.has("play-card-art"))).toBe(false);
    }
  });

  it.each(["stacked", "short"] as const)("leaves empty .home-slot cells when <3 decision options and never fills them with plays (%s)", async (mode) => {
    const twoOpt = findSnap((s) => isFourthDecision(s) && s.recommendation?.decision?.options.length === 2, "4th down with 2 options");
    const rig2 = await new PhoneRig(twoOpt.step, mode).loadSnap(twoOpt);
    const grid2 = rig2.panelNodes().find((e) => e.has("tiles")) as FakeEl;
    const order2 = grid2.elements
      .filter((e) => e.has("home-slot") || e.dataset["key"] !== undefined)
      .map((e) => (e.has("home-slot") ? "slot" : e.dataset["key"]));
    expect(order2.slice(0, 4)).toEqual(["1", "2", "slot", "4"]);
    expect(rig2.picks()).toHaveLength(2);
    // Neither pick is an ordinary play tile outside the decision's options.
    expect(rig2.picks().map((p) => p.title)).not.toContain("Inside run");

    // 1 legal decision option (e.g. a kick option is illegal on this request): 2 empty slots, never filled with plays.
    const oneLegalReq: DecisionRequest = {
      ...twoOpt.request,
      screens: twoOpt.request.screens.map((sc) =>
        sc.id === "offense.kick" ? { ...sc, options: sc.options.map((o) => ({ ...o, legal: false })) } : sc,
      ),
    };
    const oneLegalStep: Step = { ...twoOpt.step, request: oneLegalReq };
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const rig1 = await new PhoneRig(oneLegalStep, mode).loadSnap({ ...twoOpt, step: oneLegalStep, request: oneLegalReq });
      const grid1 = rig1.panelNodes().find((e) => e.has("tiles")) as FakeEl;
      const order1 = grid1.elements
        .filter((e) => e.has("home-slot") || e.dataset["key"] !== undefined)
        .map((e) => (e.has("home-slot") ? "slot" : e.dataset["key"]));
      expect(order1.slice(0, 4)).toEqual(["1", "slot", "slot", "4"]);
      expect(rig1.picks().map((p) => p.title)).toEqual(["Go for it"]);
    } finally {
      warnSpy.mockRestore();
    }

    // FS4: if the decision's only option is "go", Home shows the ordinary plays instead.
    const goOnlyRec: Recommendation = {
      ...twoOpt.recommendation!,
      decision: {
        ...twoOpt.recommendation!.decision!,
        options: twoOpt.recommendation!.decision!.options.filter((o) => o.id === "go"),
      },
    };
    const rigPlays = await new PhoneRig(twoOpt.step, mode).loadSnap(twoOpt, { advice: goOnlyRec });
    expect(rigPlays.picks().length).toBe(twoOpt.recommendation!.plays.length);
    expect(rigPlays.picks().every((p) => p.title !== "Go for it")).toBe(true);
  });

  it.each(["stacked", "short"] as const)("tapping each fourth-down decision tile sends its exact legal path (%s)", async (mode) => {
    const snap = findSnap((s) => isFourthDecision(s) && (s.recommendation?.decision?.options.length ?? 0) >= 2, "4th down decision");
    const options = snap.recommendation!.decision!.options;
    for (let i = 0; i < options.length; i++) {
      const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);
      vi.advanceTimersByTime(1000);
      const pick = rig.picks()[i]!;
      expect(pathLegal(pick.path, snap.request)).toBe(true);
      if (options[i]!.id === "go") {
        expect(pick.path).toEqual(snap.recommendation!.plays[0]!.path);
      }
      rig.tap(rig.tile(pick.key), performance.now());
      expect(rig.answers().map((a) => a.path)).toEqual([pick.path]);
    }
  });
});

// ================================================================ 2. Try and Continue on phones

describe("2. Try and Continue on phones", () => {
  it.each(["stacked", "short"] as const)("Try keeps today's two rows with 'coordinator's pick' second line, reason in note line, and Why button opening Why sheet with try tabs (%s)", async (mode) => {
    const snap = findSnap((s) => s.request.kind === "try" && s.recommendation?.decision != null, "try with decision");
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);
    expect(rig.screen()).toBe("offense.try");

    const keys = rig.tiles().map((e) => e.dataset["key"]);
    expect(keys.slice(0, 2)).toEqual(["1", "2"]);
    expect(keys.every((k) => k === "1" || k === "2" || k === "T")).toBe(true);

    const advisedId = snap.recommendation!.decision!.options[0]!.id;
    const advisedKey = advisedId === "extraPoint" ? "1" : "2";
    const otherKey = advisedKey === "1" ? "2" : "1";

    const advisedSub = rig.tile(advisedKey).querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    const otherSub = rig.tile(otherKey).querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    expect(advisedSub).toContain(PICKED);
    expect(otherSub).not.toContain(PICKED);

    // Note line carries the advised try option's reason at rest.
    const restLine = rig.panelNodes().find((e) => e.has("home-line"))?.textContent ?? "";
    expect(restLine.length).toBeGreaterThan(10);
    expect(restLine).not.toMatch(/%|expected points/i);

    // Why button is in .home-top and opens Why sheet with both try option tabs, Close in .why-foot.
    const askBtn = rig.panelNodes().find((e) => e.has("home-ask"));
    expect(askBtn).toBeDefined();
    askBtn!.click();
    const sheet = rig.whySheet();
    expect(sheet).not.toBeNull();
    const tabs = sheet!.all().filter((e) => e.getAttribute("role") === "tab");
    expect(tabs).toHaveLength(2);
    expect(tabs.find((t) => t.getAttribute("aria-selected") === "true")?.textContent).toContain(advisedKey);
    expect(sheet!.querySelector(".why-foot .why-close")).not.toBeNull();
    expect(sheet!.querySelector(".card-head .why-close")).toBeNull();

    // Closing Why and tapping Go for two opens Home with two-point plays.
    sheet!.querySelector(".why-close")!.fire("click", { detail: 0 });
    expect(rig.whySheet()).toBeNull();
    vi.advanceTimersByTime(1000);
    rig.tap(rig.tile("2"), performance.now());
    expect(rig.screen()).toBe(HOME);
    expect(rig.picks().length).toBeGreaterThan(0);
  });

  it.each(["stacked", "short"] as const)("Continue with legal timeout shows clock line and 'coordinator's pick' on T, with no Why button (%s)", async (mode) => {
    const snap = findSnap(
      (s) => s.request.kind === "continue" && s.request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true && s.recommendation !== null,
      "continue with legal timeout",
    );
    // Use real timeout clock advice if present, otherwise synthesize legal timeout clock advice from a real clock advice template.
    const realTimeoutClock = recorded.find((s) => s.recommendation?.clock?.action === "timeout")?.recommendation?.clock;
    expect(realTimeoutClock).toBeDefined();
    const rec: Recommendation = snap.recommendation!.clock?.action === "timeout" ? snap.recommendation! : { ...snap.recommendation!, clock: realTimeoutClock! };
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap, { advice: rec });

    expect(rig.screen()).not.toBe(HOME);
    expect(rig.tiles().map((e) => e.dataset["key"])).toContain("T");

    // Clock line shown above tiles.
    const clockEl = rig.panelNodes().find((e) => e.has("home-clock") && !e.has("home-room"));
    expect(clockEl).toBeDefined();
    expect(clockEl!.textContent).toMatch(/^Clock: timeout\./);

    // Timeout tile shows "coordinator's pick".
    const tNote = rig.tile("T").querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    expect(tNote).toContain(PICKED);

    // No Why button on Continue (FS3).
    expect(rig.panelNodes().some((e) => e.has("home-ask"))).toBe(false);
    rig.key("w");
    expect(rig.whySheet()).toBeNull();
  });
});

// ================================================================ 3. Clock advice on phones (stacked & short)

describe("3. Clock advice on phones (stacked & short)", () => {
  it.each(["stacked", "short"] as const)("shows clock line above tiles, 'Clock, coordinator's pick' on All calls for non-timeout clock advice, and clock sentence in Why sheet (%s)", async (mode) => {
    const snap = findSnap(
      (s) =>
        s.request.kind === "offenseCall" &&
        s.recommendation?.clock != null &&
        s.recommendation.clock.action !== "timeout" &&
        pathLegal(s.recommendation.clock.path, s.request),
      "offenseCall with non-timeout clock advice",
    );
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);
    const nodes = rig.panelNodes();
    const top = nodes.find((e) => e.has("home-top")) as FakeEl;
    const tilesEl = nodes.find((e) => e.has("tiles")) as FakeEl;
    expect(top.has("clocked")).toBe(true);
    expect(nodes.indexOf(top)).toBeLessThan(nodes.indexOf(tilesEl));

    const clockLine = top.all().find((e) => e.has("home-clock") && !e.has("home-room"));
    expect(clockLine?.textContent).toMatch(/^Clock: (kneel|spike|hurry-up|run the clock)\./);

    // Tile 4 (All calls) carries "Clock, coordinator's pick".
    const allCallsSub = rig.tile("4").querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    expect(allCallsSub).toBe(`Clock, ${PICKED}`);

    // Why sheet shows the clock sentence.
    rig.panelNodes().find((e) => e.has("home-ask"))!.click();
    const whyClock = rig.whySheet()!.querySelector(".why-clock");
    expect(whyClock).not.toBeNull();
    expect(whyClock!.textContent.length).toBeGreaterThan(5);
    rig.whySheet()!.querySelector(".why-close")!.fire("click", { detail: 0 });

    // Following All calls -> Clock preserves the "coordinator's pick" note on Clock and the advised clock action.
    vi.advanceTimersByTime(1000);
    rig.tap(rig.tile("4"), performance.now());
    expect(rig.screen()).toBe("offense.playType");
    expect(rig.tile("3").querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "").toContain(PICKED);
    vi.advanceTimersByTime(1000);
    rig.tap(rig.tile("3"), performance.now());
    expect(rig.screen()).toBe("offense.clock");
    const advisedRow = rig.rows().find((r) => r.option === snap.recommendation!.clock!.action);
    expect(advisedRow).toBeDefined();
    expect(rig.tile(advisedRow!.key).querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "").toContain(PICKED);
  });

  it.each(["stacked", "short"] as const)("shows clock line above tiles and 'coordinator's pick' on T for timeout advice, and clock sentence in Why sheet (%s)", async (mode) => {
    const snap = findSnap(
      (s) =>
        (s.request.kind === "offenseCall" || s.request.kind === "defenseCall") &&
        s.recommendation?.clock?.action === "timeout" &&
        pathLegal(s.recommendation.clock.path, s.request),
      "call with timeout clock advice",
    );
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);
    const clockLine = rig.panelNodes().find((e) => e.has("home-clock") && !e.has("home-room"));
    expect(clockLine?.textContent).toMatch(/^Clock: timeout\./);

    const tSub = rig.tile("T").querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    expect(tSub).toContain(PICKED);
    const allCallsSub = rig.tile("4").querySelector(".tile-sub.pick-note .pick-now")?.textContent ?? "";
    expect(allCallsSub).not.toContain(PICKED);

    rig.panelNodes().find((e) => e.has("home-ask"))!.click();
    const whyClock = rig.whySheet()!.querySelector(".why-clock");
    expect(whyClock).not.toBeNull();
    expect(whyClock!.textContent.length).toBeGreaterThan(5);
  });

  it("in short mode with note-off, hides note line via CSS and displays messages and injury text in the breadcrumb cell", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.plays.length === 3, "offense 3 picks");
    const rig = await new PhoneRig(snap.step, "short").loadSnap(snap);
    const sheet = rig.h.panel.querySelector(".phone-call") as FakeEl;
    const cell = rig.h.panel.querySelector(".crumb-cell") as FakeEl;
    const crumbStatus = cell.querySelector(".crumb-status") as FakeEl;
    expect(cell).not.toBeNull();
    expect(crumbStatus).not.toBeNull();

    // Verify CSS rules visually hide note-line in short note-off mode (keeping it for screen readers) and hide clock when status-on.
    expect(stylesCss).toMatch(/html\.layout-short \.phone-call\.note-off > \.note-line\s*\{[^}]*clip-path:\s*inset\(50%\)/);
    expect(stylesCss).toMatch(/\.home-top:has\(\.status-on\) > \.home-clock\s*\{[^}]*visibility:\s*hidden/);

    // Simulate short fit hiding the note line and room in the breadcrumb cell.
    sheet.classList.add("note-off");
    cell.rect = { left: 0, top: 0, width: 296, height: 42, right: 296, bottom: 42 };
    crumbStatus.rect = { left: 0, top: 0, width: 296, height: 21, right: 296, bottom: 21 };

    // 1) A message ("Working...") shows in the breadcrumb cell.
    rig.h.app["working"] = true;
    rig.h.call("renderStatus");
    expect(cell.has("status-on")).toBe(true);
    expect(crumbStatus.textContent).toBe("Working...");

    // 2) An injury message shows in the breadcrumb cell with .hurt class when not working and lastPlay is hidden.
    rig.h.app["working"] = false;
    rig.h.app["status"] = "";
    rig.h.app["phoneFit"] = { step: 4, tracker: "hidden", lastPlay: "hidden", board: "shown" } as never;
    const origHurt = rig.h.app["hurtText"];
    rig.h.app["hurtText"] = () => "QB hurt: #12 Vance out for 2 plays.";
    try {
      rig.h.call("renderStatus");
      expect(cell.has("status-on")).toBe(true);
      expect(crumbStatus.has("hurt")).toBe(true);
      expect(crumbStatus.textContent).toContain("QB hurt");
    } finally {
      rig.h.app["hurtText"] = origHurt;
    }
  });
});

// ================================================================ 4. Why sheet on phones + Close & Back

describe("4. Why sheet on phones + Close & Back", () => {
  it.each(["stacked", "short"] as const)("places Close in .why-foot (not .card-head), tabs switch preview leaving Home highlight unchanged, and closing restores focus and sends no answer (%s)", async (mode) => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, mode).loadSnap(snap);

    const hlBefore = rig.h.app["highlight"];
    const askBtn = rig.h.panel.querySelector(".home-ask") as FakeEl;
    expect(askBtn).not.toBeNull();
    // Simulate focus on Why button before opening.
    (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = askBtn;
    askBtn.focused = false;
    askBtn.click();

    const sheet = rig.whySheet();
    expect(sheet).not.toBeNull();
    expect(sheet!.querySelector(".why-foot .why-close")).not.toBeNull();
    expect(sheet!.querySelector(".card-head .why-close")).toBeNull();

    // Switching tabs updates sheet heading/active tab and field preview without moving Home highlight or sending answers.
    const tabs = sheet!.all().filter((e) => e.getAttribute("role") === "tab");
    expect(tabs).toHaveLength(3);
    rig.h.call("updatePreview");
    const preview0 = rig.h.app["previewKey"] as string;
    expect(preview0).toContain(rig.picks()[0]!.call.call);

    const firstTitle = sheet!.querySelector("h2")?.textContent;
    tabs[1]!.fire("click", { detail: 1 });
    const updatedSheet = rig.whySheet()!;
    expect(updatedSheet.querySelector("h2")?.textContent).not.toBe(firstTitle);
    expect(updatedSheet.all().filter((e) => e.getAttribute("role") === "tab")[1]?.getAttribute("aria-selected")).toBe("true");
    rig.h.call("updatePreview");
    const preview1 = rig.h.app["previewKey"] as string;
    expect(preview1).toContain(rig.picks()[1]!.call.call);
    expect(preview1).not.toBe(preview0);
    expect(rig.h.app["highlight"]).toBe(hlBefore);
    expect(rig.answers()).toEqual([]);

    // Closing via .why-close restores focus to .home-ask, restores field resting state, and sends no answer.
    rig.restoreLast.mockClear();
    updatedSheet.querySelector(".why-foot .why-close")!.fire("click", { detail: 1, clientX: 180, clientY: 500 });
    expect(rig.whySheet()).toBeNull();
    rig.h.call("updatePreview");
    expect(rig.h.app["previewKey"]).toBe("");
    expect(rig.restoreLast).toHaveBeenCalled();
    expect(rig.h.app["highlight"]).toBe(hlBefore);
    expect(rig.answers()).toEqual([]);
    expect((rig.h.panel.querySelector(".home-ask") as FakeEl).focused).toBe(true);
  });

  it.each([
    ["stacked", false],
    ["stacked", true],
    ["short", false],
    ["short", true],
  ] as const)("SystemBack pop() while Why sheet is open closes Why without opening Pause or leaving game, and second Back opens Pause (%s, chromeSkip=%s)", async (mode, chromeSkip) => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, mode, true, chromeSkip).loadSnap(snap);

    // Establish Home's history entries with user input (as after starting a game).
    rig.userInput();
    expect(rig.h.call("backLevel")).toEqual({ level: 1, spare: true });
    expect(rig.top()).toBe("game");

    // Open Why sheet: adds a level for Back.
    rig.userInput();
    rig.h.panel.querySelector(".home-ask")!.click();
    expect(rig.whySheet()).not.toBeNull();
    expect(rig.h.call("backLevel")).toEqual({ level: 2, spare: false });

    // First phone/browser Back closes Why sheet only — stays on Home, no Pause, did not leave site.
    rig.history.browserBack();
    expect(rig.whySheet()).toBeNull();
    expect(rig.top()).toBe("game");
    expect(rig.screen()).toBe(HOME);
    expect(rig.history.leftSite).toBe(false);
    expect(rig.answers()).toEqual([]);

    // Second Back (with no touch in between) opens Pause and does not leave the site.
    rig.history.browserBack();
    expect(rig.top()).toBe("pause");
    expect(rig.history.leftSite).toBe(false);
    expect(rig.answers()).toEqual([]);
  });

  it("SystemBack pop() while Try's Why sheet is open closes Why back to Try, and second Back opens Pause", async () => {
    const snap = findSnap((s) => s.request.kind === "try" && s.recommendation?.decision != null, "try with decision");
    const rig = await new PhoneRig(snap.step, "stacked", true, true).loadSnap(snap);

    rig.userInput();
    rig.h.panel.querySelector(".home-ask")!.click();
    expect(rig.whySheet()).not.toBeNull();
    expect(rig.h.call("backLevel")).toEqual({ level: 2, spare: false });

    rig.history.browserBack();
    expect(rig.whySheet()).toBeNull();
    expect(rig.top()).toBe("game");
    expect(rig.screen()).toBe("offense.try");
    expect(rig.history.leftSite).toBe(false);

    rig.history.browserBack();
    expect(rig.top()).toBe("pause");
    expect(rig.history.leftSite).toBe(false);
  });

  it.each([false, true] as const)("SystemBack from Home -> All calls -> Formation steps back one screen per Back to Home and then Pause without leaving the site (chromeSkip=%s)", async (chromeSkip) => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, "stacked", true, chromeSkip).loadSnap(snap);

    rig.userInput();
    expect(rig.h.call("backLevel")).toEqual({ level: 1, spare: true });

    // Open 4 All calls: level goes up by 1 and spare becomes false (Esc returns to Home).
    rig.tap(rig.tile("4"), 5000);
    expect(rig.screen()).toBe("offense.playType");
    expect(rig.h.call("backLevel")).toEqual({ level: 2, spare: false });

    // Open 1 Formation (one screen deeper under All calls): level goes to 3, pushing a third entry.
    vi.advanceTimersByTime(1500);
    rig.tap(rig.tile("1"), 7000);
    expect(rig.screen()).toBe("offense.formation");
    expect(rig.h.call("backLevel")).toEqual({ level: 3, spare: false });

    // Back 1: Formation -> All calls.
    rig.history.browserBack();
    expect(rig.screen()).toBe("offense.playType");
    expect(rig.top()).toBe("game");
    expect(rig.history.leftSite).toBe(false);

    // Back 2: All calls -> Home.
    rig.history.browserBack();
    expect(rig.screen()).toBe(HOME);
    expect(rig.top()).toBe("game");
    expect(rig.history.leftSite).toBe(false);

    // Back 3: Home -> Pause (would leave the site if All calls didn't count in backLevel()).
    rig.history.browserBack();
    expect(rig.top()).toBe("pause");
    expect(rig.history.leftSite).toBe(false);
  });

  it("resizing between phone and desktop while Why is open rebuilds the sheet on the same pick and moves Close between .why-foot and .card-head", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);

    rig.h.panel.querySelector(".home-ask")!.click();
    const phoneSheet = rig.whySheet()!;
    phoneSheet.all().filter((e) => e.getAttribute("role") === "tab")[2]!.fire("click", { detail: 1 });
    const pick3Title = rig.whySheet()!.querySelector("h2")?.textContent;
    expect(rig.whySheet()!.querySelector(".why-foot .why-close")).not.toBeNull();
    expect(rig.whySheet()!.querySelector(".card-head .why-close")).toBeNull();

    // Focus inside the Why sheet, then switch to desktop layout and sync the Why sheet.
    (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = rig.whySheet();
    rig.h.app["layoutModeNow"] = "desktop";
    rig.h.call("syncWhy");
    const deskSheet = rig.whySheet()!;
    expect(deskSheet.querySelector("h2")?.textContent).toBe(pick3Title);
    expect(deskSheet.querySelector(".card-head .why-close")).not.toBeNull();
    expect(deskSheet.querySelector(".why-foot .why-close")).toBeNull();
    expect(deskSheet.focused).toBe(true);

    // Simulate desktop's scroll listener being attached, then resize back to phone.
    (rig.h.markCard as unknown as { onscroll: unknown }).onscroll = () => undefined;
    (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = deskSheet;
    rig.h.app["layoutModeNow"] = "stacked";
    rig.h.call("syncWhy");
    rig.h.call("placePhoneWhy", true);
    const rebuiltPhone = rig.whySheet()!;
    expect(rebuiltPhone.querySelector("h2")?.textContent).toBe(pick3Title);
    expect(rebuiltPhone.querySelector(".why-foot .why-close")).not.toBeNull();
    expect(rebuiltPhone.querySelector(".card-head .why-close")).toBeNull();
    expect(rebuiltPhone.focused).toBe(true);
    expect((rig.h.markCard as unknown as { onscroll: unknown }).onscroll).toBeNull();
  });
});

// ================================================================ 5. Touch safety & accidental-call boundaries

describe("5. Touch safety & accidental-call boundaries", () => {
  it("holding a tile and lifting off it (onto another tile, off the sheet, or after pointercancel) calls nothing", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);

    // 1) Press pick 1, slide onto pick 2 while holding, lift on pick 2 -> calls nothing.
    const t0 = performance.now();
    const tile1 = rig.tile("1");
    const tile2 = rig.tile("2");
    rig.aimAt(tile1);
    const down1 = rig.touchEvent("pointerdown", t0, 80, 400, tile1);
    expect(rig.h.call<boolean>("tapDown", down1)).toBe(false);
    rig.h.call("rowDown", down1);
    expect(rig.h.app["heldKey"]).toBe("1");

    vi.advanceTimersByTime(600);
    rig.aimAt(tile2);
    rig.h.call("tileMove", rig.touchEvent("pointermove", t0 + 600, 220, 400, tile2));
    expect(rig.h.app["heldKey"]).toBe("2");

    const up2 = rig.touchEvent("pointerup", t0 + 650, 220, 400, tile2);
    if (rig.h.call<boolean>("tapUp", up2) === false) rig.h.call("rowUp", up2);
    expect(rig.h.app["heldKey"]).toBeNull();
    expect(rig.answers()).toEqual([]);

    // 2) Press pick 1, slide completely off the tiles, lift off tiles -> calls nothing.
    vi.advanceTimersByTime(1500);
    const t1 = performance.now();
    rig.aimAt(tile1);
    const down2 = rig.touchEvent("pointerdown", t1, 80, 400, tile1);
    expect(rig.h.call<boolean>("tapDown", down2)).toBe(false);
    rig.h.call("rowDown", down2);
    rig.aimAt(null);
    rig.h.call("tileMove", rig.touchEvent("pointermove", t1 + 500, 80, 120, null));
    const upOff = rig.touchEvent("pointerup", t1 + 550, 80, 120, null);
    if (rig.h.call<boolean>("tapUp", upOff) === false) rig.h.call("rowUp", upOff);
    expect(rig.answers()).toEqual([]);

    // 3) Slow slide off and back onto the SAME tile (>= 400ms) still calls it, as today.
    vi.advanceTimersByTime(1500);
    const pick1Path = rig.picks()[0]!.path;
    const t2 = performance.now();
    rig.aimAt(tile1);
    const down3 = rig.touchEvent("pointerdown", t2, 80, 400, tile1);
    expect(rig.h.call<boolean>("tapDown", down3)).toBe(false);
    rig.h.call("rowDown", down3);
    rig.aimAt(null);
    rig.h.call("tileMove", rig.touchEvent("pointermove", t2 + 250, 80, 120, null));
    rig.aimAt(tile1);
    rig.h.call("tileMove", rig.touchEvent("pointermove", t2 + 450, 85, 400, tile1));
    const upBack = rig.touchEvent("pointerup", t2 + 500, 85, 400, tile1);
    if (rig.h.call<boolean>("tapUp", upBack) === false) rig.h.call("rowUp", upBack);
    expect(rig.answers().map((a) => a.path)).toEqual([pick1Path]);
  });

  it("holding All calls, Same call, or Timeout leaves pick 1's reason in the note line", async () => {
    const snap = findSnap(
      (s) =>
        s.request.kind === "offenseCall" &&
        s.recommendation != null &&
        s.recommendation.decision === null &&
        s.recommendation.plays.length === 3 &&
        s.request.screens[0]?.options.some((o) => o.id === "sameCall" && o.legal) === true &&
        s.request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true,
      "offense 3 picks with legal sameCall and timeout",
    );
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    const pick1 = rig.picks()[0]!;
    const pick2 = rig.picks()[1]!;

    const visibleNote = (): string =>
      rig.h.panel
        .querySelectorAll(".note-line .note-cand.on")
        .map((e) => e.textContent)
        .join("|");

    // At rest: pick 1's reason.
    expect(visibleNote()).toContain(pick1.reason);

    // Holding pick 2 shows pick 2's reason, and releasing restores pick 1's reason.
    rig.h.call("holdTile", rig.h.panel.querySelector('button[data-key="2"]') as FakeEl);
    expect(visibleNote()).toBe(pick2.reason);
    rig.h.call("releaseTile");
    expect(visibleNote()).toContain(pick1.reason);

    // Holding All calls (4), Same call (5), or Timeout (T) must leave pick 1's reason showing.
    for (const key of ["4", "5", "T"] as const) {
      const tile = rig.h.panel.querySelector(`button[data-key="${key}"]`) as FakeEl;
      expect(tile, `tile ${key}`).not.toBeNull();
      rig.h.call("holdTile", tile);
      expect(visibleNote(), `holding tile ${key} should leave pick 1's reason`).toContain(pick1.reason);
      rig.h.call("releaseTile");
    }
  });

  it("double-tap boundaries: <500ms within 48px suppresses; >=500ms or >48px allows; >=1000ms after first tap's lift allows", async () => {
    const snap = findSnap(
      (s) =>
        s.request.kind === "offenseCall" &&
        s.recommendation != null &&
        s.recommendation.decision === null &&
        s.recommendation.plays.length === 3,
      "3-pick offense",
    );

    // Helper: tap All calls ("4") on Home, then tap tile "1" on All calls at (deltaFromFirstLift, dx).
    const trySecondTap = async (gapMs: number, dx: number): Promise<string> => {
      const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
      vi.advanceTimersByTime(1000);
      const t0 = performance.now();
      rig.tap(rig.tile("4"), t0, 100, 400, 40);
      expect(rig.screen()).toBe("offense.playType");
      rig.tap(rig.tile("1"), t0 + 40 + gapMs, 100 + dx, 400, 40);
      return rig.screen();
    };

    // 499ms and exactly 48px -> suppressed (stays on offense.playType).
    expect(await trySecondTap(499, 48)).toBe("offense.playType");
    // 500ms and 0px -> allowed (moves deeper past offense.playType).
    expect(await trySecondTap(500, 0)).not.toBe("offense.playType");
    // 200ms and 49px (> 48px) -> allowed.
    expect(await trySecondTap(200, 49)).not.toBe("offense.playType");

    // Repeated taps chained at 350ms gaps: once >= 1000ms after first tap's lift, tap counts again.
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);
    const t0 = performance.now();
    // Tap 1 lifts at t0 + 40, opening offense.playType.
    rig.tap(rig.tile("4"), t0, 100, 400, 40);
    expect(rig.screen()).toBe("offense.playType");
    // Tap 2 at +350ms from lift (t0 + 390): suppressed.
    rig.tap(rig.tile("1"), t0 + 390, 100, 400, 40);
    expect(rig.screen()).toBe("offense.playType");
    // Tap 3 at +740ms from first lift (t0 + 780, gap 350ms from tap 2 lift): still < 1000ms, suppressed.
    rig.tap(rig.tile("1"), t0 + 780, 100, 400, 40);
    expect(rig.screen()).toBe("offense.playType");
    // Tap 4 at +1000ms from first lift (t0 + 1040, gap 220ms from tap 3 lift): >= 1000ms, ALLOWED!
    rig.tap(rig.tile("1"), t0 + 1040, 100, 400, 40);
    expect(rig.screen()).not.toBe("offense.playType");
  });

  it("double-tap on Why Close does not call a tile underneath", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);

    rig.h.panel.querySelector(".home-ask")!.click();
    const closeBtn = rig.whySheet()!.querySelector(".why-close")!;

    // First tap lands on Why Close at (180, 480) and closes the Why sheet.
    const t0 = performance.now();
    rig.aimAt(null);
    const down1 = rig.touchEvent("pointerdown", t0, 180, 480, closeBtn);
    rig.h.call("tapDown", down1);
    const up1 = rig.touchEvent("pointerup", t0 + 40, 180, 480, closeBtn);
    rig.h.call("tapUp", up1);
    closeBtn.fire("click", { detail: 1, clientX: 180, clientY: 480 });
    expect(rig.whySheet()).toBeNull();

    // Second tap 200ms later at the same spot hits pick tile "1" underneath -> MUST call nothing.
    rig.tap(rig.tile("1"), t0 + 240, 180, 480, 40);
    expect(rig.answers()).toEqual([]);

    // Also test just past rowGuardMs (350ms) but still within TapRun's 500ms double-tap window -> still blocked.
    vi.advanceTimersByTime(350);
    rig.tap(rig.tile("1"), t0 + 390, 180, 480, 40);
    expect(rig.answers()).toEqual([]);

    // A fresh tap well after 1000ms calls pick 1 normally.
    vi.advanceTimersByTime(1500);
    rig.tap(rig.tile("1"), performance.now(), 180, 480, 40);
    expect(rig.answers()).toHaveLength(1);
  });

  it("swipe >24px in <400ms calls nothing, while <=24px still calls", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");

    // 25px in 399ms -> swipe -> calls nothing.
    const rigSwipe = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);
    const t0 = performance.now();
    const tile1 = rigSwipe.tile("1");
    rigSwipe.aimAt(tile1);
    const d1 = rigSwipe.touchEvent("pointerdown", t0, 100, 400, tile1);
    if (rigSwipe.h.call<boolean>("tapDown", d1) === false) rigSwipe.h.call("rowDown", d1);
    const u1 = rigSwipe.touchEvent("pointerup", t0 + 399, 125, 400, tile1);
    if (rigSwipe.h.call<boolean>("tapUp", u1) === false) rigSwipe.h.call("rowUp", u1);
    expect(rigSwipe.answers()).toEqual([]);

    // 24px in 399ms -> not a swipe -> calls pick 1.
    const rigTap = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);
    const t1 = performance.now();
    const tile1b = rigTap.tile("1");
    rigTap.aimAt(tile1b);
    const d2 = rigTap.touchEvent("pointerdown", t1, 100, 400, tile1b);
    if (rigTap.h.call<boolean>("tapDown", d2) === false) rigTap.h.call("rowDown", d2);
    const u2 = rigTap.touchEvent("pointerup", t1 + 399, 124, 400, tile1b);
    if (rigTap.h.call<boolean>("tapUp", u2) === false) rigTap.h.call("rowUp", u2);
    expect(rigTap.answers()).toHaveLength(1);
  });

  it("scroll-stop guard blocks a tap right after scroll, and allows it once settled", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");
    const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
    vi.advanceTimersByTime(1000);

    // Scroll occurred 50ms ago (< 120ms SCROLL_STOP_MS) -> tap calls nothing.
    rig.h.app["scrolledAt"] = performance.now();
    vi.advanceTimersByTime(50);
    rig.tap(rig.tile("1"), performance.now(), 100, 400);
    expect(rig.answers()).toEqual([]);

    // After 150ms (> 120ms) and outside double-tap window -> tap calls pick 1.
    vi.advanceTimersByTime(1000);
    rig.tap(rig.tile("1"), performance.now(), 100, 400);
    expect(rig.answers()).toHaveLength(1);
  });

  it("a pick arriving cannot be tapped for 300ms (299ms blocked, 300ms allowed)", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.decision === null && s.recommendation.plays.length === 3, "3-pick offense");

    // Blocked at 299ms after advice arrives.
    const rigBlocked = await new PhoneRig(snap.step, "stacked").loadSnap(snap, { skipAdvice: true });
    vi.advanceTimersByTime(1000); // Past callingAt guard so only advisedAt applies.
    rigBlocked.h.call("onWorker", { t: "recommendation", seq: snap.request.seq, recommendation: snap.recommendation } as FromWorker);
    await flush();
    rigBlocked.syncPanel();
    vi.advanceTimersByTime(MOTION.touch.rowGuardMs - 1);
    rigBlocked.tap(rigBlocked.tile("1"), performance.now(), 100, 400);
    expect(rigBlocked.answers()).toEqual([]);

    // Fixed row (All calls "4") is still tappable even <300ms after picks arrive.
    const rigFixed = await new PhoneRig(snap.step, "stacked").loadSnap(snap, { skipAdvice: true });
    vi.advanceTimersByTime(1000);
    rigFixed.h.call("onWorker", { t: "recommendation", seq: snap.request.seq, recommendation: snap.recommendation } as FromWorker);
    await flush();
    rigFixed.syncPanel();
    vi.advanceTimersByTime(MOTION.touch.rowGuardMs - 1);
    rigFixed.tap(rigFixed.tile("4"), performance.now(), 100, 400);
    expect(rigFixed.screen()).toBe("offense.playType");

    // Allowed at exactly 300ms after advice arrives.
    const rigAllowed = await new PhoneRig(snap.step, "stacked").loadSnap(snap, { skipAdvice: true });
    vi.advanceTimersByTime(1000);
    rigAllowed.h.call("onWorker", { t: "recommendation", seq: snap.request.seq, recommendation: snap.recommendation } as FromWorker);
    await flush();
    rigAllowed.syncPanel();
    vi.advanceTimersByTime(MOTION.touch.rowGuardMs);
    rigAllowed.tap(rigAllowed.tile("1"), performance.now(), 100, 400);
    expect(rigAllowed.answers()).toHaveLength(1);
  });

  it("Home OFF (on = false): zero Home DOM/classes, no Why button, and TapRun does not suppress quick taps", async () => {
    const snap = findSnap((s) => s.request.kind === "offenseCall" && s.recommendation != null && s.recommendation.plays.length === 3, "offense snap");
    const rig = await new PhoneRig(snap.step, "stacked", false).loadSnap(snap);
    expect(rig.screen()).toBe("offense.playType");

    const homeEls = rig.panelNodes().filter((e) => e.classes.some((c) => c.startsWith("home-") || c === "pick-note"));
    expect(homeEls).toEqual([]);
    expect(rig.panelNodes().some((e) => e.has("home-ask"))).toBe(false);

    // Quick double-tap at exact same spot across screen change is NOT suppressed when Home is off.
    vi.advanceTimersByTime(1000);
    const t0 = performance.now();
    rig.tap(rig.tile("1"), t0, 100, 400, 40);
    expect(rig.screen()).toBe("offense.formation");
    rig.tap(rig.tile("1"), t0 + 120, 100, 400, 40);
    expect(rig.screen()).not.toBe("offense.formation");
  });
});

// ================================================================ 6. Layout / CSS / a11y / purity invariants

describe("6. Layout, CSS, a11y, and purity invariants", () => {
  it("enforces 48px tile floor and 44px Why / tab / Close floor in BOTH layout-stacked and layout-short", () => {
    // Both stacked and short phone modes carry html.layout-stacked in app.ts, while html.layout-short adds overrides.
    const appSrc = readFileSync(new URL("../src/ui/app.ts", import.meta.url), "utf8");
    expect(appSrc).toContain('html?.classList.toggle("layout-stacked", this.phoneGeo !== null || this.shortGeo !== null);');
    expect(appSrc).toContain('html?.classList.toggle("layout-short", this.shortGeo !== null);');

    const rulesMatching = (re: RegExp): string[] =>
      [...stylesCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, sel]) => re.test(sel as string))
        .map(([, sel, body]) => `${(sel as string).trim()} { ${(body as string).trim()} }`);

    // 48px tile floor on Home tiles in layout-stacked, and no layout-short rule lowers tile min-height below 48px.
    const homeTileRules = rulesMatching(/layout-(?:stacked|short)[^{]*home-tiles[^{]*\.row/);
    expect(homeTileRules.some((r) => /min-height:\s*48px/.test(r))).toBe(true);
    for (const r of homeTileRules) {
      for (const [, px] of r.matchAll(/min-height:\s*(?:max\()?(\d+)px/g)) {
        expect(Number(px), r).toBeGreaterThanOrEqual(48);
      }
    }
    const shortTileOverrides = rulesMatching(/layout-short[^{]*\.tiles[^{]*\.row/);
    for (const r of shortTileOverrides) {
      for (const [, px] of r.matchAll(/min-height:\s*(?:max\()?(\d+)px/g)) {
        expect(Number(px), r).toBeGreaterThanOrEqual(48);
      }
    }

    // 44px floor each way on Why button, tabs, and Close in layout-stacked, with no layout-short rule lowering them.
    for (const target of [/layout-stacked \.home-ask\b/, /layout-stacked \.why-close\b/, /layout-stacked \.why-sheet \.tab\b/]) {
      const matched = rulesMatching(target);
      expect(matched.length, String(target)).toBeGreaterThan(0);
      const joined = matched.join("\n");
      expect(joined, String(target)).toMatch(/min-width:\s*44px/);
      expect(joined, String(target)).toMatch(/min-height:\s*44px/);
    }
    const shortWhyOverrides = rulesMatching(/layout-short[^{]*(?:\.home-ask|\.why-close|\.why-sheet \.tab)/);
    for (const r of shortWhyOverrides) {
      for (const [, px] of r.matchAll(/min-(?:width|height):\s*(\d+)px/g)) {
        expect(Number(px), r).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it("fitCoachLine with a 24-letter surname drops rating (.short), then hides visually (.bare), while keeping full text for screen readers", () => {
    installFakeDom(375, 548);
    const surname24 = "Vanderspiegelbergersmith";
    expect(surname24).toHaveLength(24);
    const coachEl = coachLine({
      name: `Alex ${surname24}`,
      role: "offense",
      ratings: { playCalling: 78, scouting: 72, gameManagement: 69 },
      judgedBy: "playCalling",
      style: { passLean: 0, tempo: 0, fourthDown: 0 },
    }) as unknown as FakeEl;
    const who = new FakeEl("div");
    who.append(coachEl);

    const fullText = coachEl.textContent;
    expect(fullText).toBe(`Alex ${surname24}, Play calling 78`);

    let avail = 0;
    Object.defineProperty(who, "clientWidth", { get: () => avail });
    Object.defineProperty(coachEl, "scrollWidth", {
      get: () => (coachEl.has("short") ? 210 : 340),
    });

    // Wide enough: neither .short nor .bare.
    avail = 350;
    fitCoachLine(who as unknown as HTMLElement);
    expect([coachEl.has("short"), coachEl.has("bare"), coachEl.has("measuring")]).toEqual([false, false, false]);
    expect(coachEl.textContent).toBe(fullText);

    // Narrower than full line but fits name without rating: drops rating (.short), keeps full text for screen readers.
    avail = 240;
    fitCoachLine(who as unknown as HTMLElement);
    expect([coachEl.has("short"), coachEl.has("bare"), coachEl.has("measuring")]).toEqual([true, false, false]);
    expect(coachEl.textContent).toBe(fullText);

    // Narrower than name alone: hides visually (.bare) while keeping full text for screen readers.
    avail = 180;
    fitCoachLine(who as unknown as HTMLElement);
    expect([coachEl.has("short"), coachEl.has("bare"), coachEl.has("measuring")]).toEqual([true, true, false]);
    expect(coachEl.textContent).toBe(fullText);

    // CSS hides .short > .home-judged and .bare visually with sr-only clipping (not display:none).
    expect(stylesCss).toMatch(/html\.layout-stacked \.home-coach\.short > \.home-judged,\s*html\.layout-stacked \.home-coach\.bare\s*\{[^}]*clip-path:\s*inset\(50%\)/);
  });

  it("never shows '%', 'expected points', or gendered coordinator pronouns on phone Home tiles, note line, or clock line across seeds 71-74", async () => {
    const advisedSnaps = recorded.filter((s) => s.recommendation !== null);
    expect(advisedSnaps.length).toBeGreaterThan(200);

    // Sample across all kinds: offense, defense, 4th down, try, continue, and every clock-advice snap.
    const checked: RecordedSnap[] = [
      ...advisedSnaps.filter((s) => isFourthDecision(s)),
      ...advisedSnaps.filter((s) => s.request.kind === "try"),
      ...advisedSnaps.filter((s) => s.request.kind === "continue"),
      ...advisedSnaps.filter((s) => s.recommendation?.clock !== null),
      ...advisedSnaps.filter((s) => s.request.kind === "offenseCall").slice(0, 20),
      ...advisedSnaps.filter((s) => s.request.kind === "defenseCall").slice(0, 20),
    ];
    const unique = [...new Set(checked)];
    expect(unique.length).toBeGreaterThan(50);

    for (const snap of unique) {
      const rig = await new PhoneRig(snap.step, "stacked").loadSnap(snap);
      const nodes = rig.panelNodes();
      const targets = [
        ...nodes.filter((e) => e.has("row") && e.dataset["key"] !== undefined),
        ...nodes.filter((e) => e.has("note-cand") || e.has("home-line") || e.has("home-clock") || e.has("home-coach")),
      ];
      for (const el of targets) {
        const texts = [el.textContent, el.getAttribute("aria-label") ?? "", el.getAttribute("aria-description") ?? ""];
        for (const t of texts) {
          expect(t, `seed ${snap.seed} seq ${snap.request.seq}`).not.toMatch(/%|expected points/i);
          expect(t, `seed ${snap.seed} seq ${snap.request.seq}`).not.toMatch(GENDERED);
        }
      }
    }
  });
});
