// The Why sheet on a desktop window (docs/specs/m3-calling-screen-playbook-and-routes.md, "First slice",
// The Why sheet; FS6, FS-17): what it says about a pick, and how it opens, closes and holds the keys. The
// fake DOM lays nothing out: its box, its scroll and the reason line beside "W Why" were checked in a browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FactorEntry, Recommendation } from "@clipboard-football/shared";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { fullReason } from "../src/ui/advice";
import { App } from "../src/ui/app";
import { ClickPicker, ClickRun } from "../src/ui/click";
import { HomeAdvice, readPicks, type HomePick, type PickWords } from "../src/ui/home";
import { current, HOME, type MenuState } from "../src/ui/menu";
import { FocusTrail } from "../src/ui/overlay";
import { whyTitle } from "../src/ui/whyDom";
import { saidOnce } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, appLabels, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

interface Scene {
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly advice: Recommendation;
}
let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
const scenes: Scene[] = [];
const plainFocus = FakeEl.prototype.focus;
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  for (const seed of [601, 602]) {
    let step = w.send({ t: "newGame", leagueSeed: 2026, seed, human: "home" }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      if (request.kind === "offenseCall" || request.kind === "defenseCall") scenes.push({ step, request, advice: w.recommend(request.seq) as Recommendation });
      step = w.send({ t: "answer", answer: scriptedAnswer(request, 3) }).find(isStep);
    }
  }
  installBrowser();
  FakeEl.prototype.focus = function (this: FakeEl) {
    (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = this;
    this.fire("focus");
  };
});
afterAll(() => void (FakeEl.prototype.focus = plainFocus));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const find = (ok: (s: Scene) => boolean): Scene => {
  const s = scenes.find(ok);
  if (s === undefined) throw new Error("no such request in these games");
  return s;
};
const plain = (kind: "offenseCall" | "defenseCall"): Scene => find((s) => s.request.kind === kind && s.advice.plays.length === 3 && s.advice.decision === null);
const fourth = (): Scene => find((s) => s.advice.decision !== null && s.advice.decision.options.filter((o) => o.id !== "go").length > 0 && s.advice.decision.options.length > 1);
const active = (): FakeEl | null => (globalThis as unknown as { document: { activeElement: FakeEl | null } }).document.activeElement;

// ---------------------------------------------------------------- what it says

function wordsOf(s: Scene): PickWords {
  const { matchup, human } = s.step;
  return { labels: appLabels(), presetPackage: ready.ui.presetPackage, reasons: ready.ui.reasons as PickWords["reasons"], rosters: { mine: matchup[human].pool.players, theirs: matchup[human === "home" ? "away" : "home"].pool.players } };
}
const read = (s: Scene, advice = s.advice, warn: (t: string) => void = () => undefined): HomePick[] => readPicks(advice, s.request, wordsOf(s), warn);
/** A scene whose first play has just these factors, made from the real ones of `from`. */
const withFactors = (s: Scene, factors: readonly FactorEntry[]): Recommendation => ({ ...s.advice, plays: [{ ...(s.advice.plays[0] as Recommendation["plays"][number]), factors }, ...s.advice.plays.slice(1)] });
const TOP = "The call coaches make most here.";
const TITLE: Record<string, string> = { situation: "Situation", expectedPoints: "Situation", lateChart: "Situation", matchup: "Their likely call", opponentStyle: "Their likely call", opponentTendency: "Their tendencies today", personnel: "Likely matchups", availability: "Availability" };

describe("FS-17: what the sheet says about each pick", () => {
  it("over two games: the reason said once, one row per title, the reason's first and the rest in the order received, only for the factors that came, each with its sentence, direction and size", () => {
    const seen = new Set<string>();
    let [leads, tops] = [0, 0];
    for (const s of scenes) {
      const { reasons } = wordsOf(s);
      const options = [...(s.advice.decision?.options ?? []), ...s.advice.plays];
      for (const p of read(s)) {
        const decided = s.advice.decision?.options.some((o) => o.id !== "go") === true;
        const option = (decided ? s.advice.decision?.options : s.advice.plays)?.find((o) => o.call === p.call) ?? options[0];
        const factors = option?.factors ?? [];
        const title = (f: FactorEntry): string => TITLE[f.id] ?? `${s.advice.coach.name}'s style`;
        const want = new Map<string, { size: string; text: string }[]>();
        if (!decided && !factors.some((f) => f.id === "situation")) want.set("Situation", [{ size: "", text: TOP }]);
        for (const f of factors) {
          seen.add(f.id);
          want.set(title(f), [...(want.get(title(f)) ?? []), { size: `${f.contribution > 0 ? "For" : "Against"}, ${["slight", "clear", "strong"][f.strength - 1]}`, text: fullReason(f, reasons) }]);
        }
        const { reason } = option as Recommendation["plays"][number];
        const main = fullReason(reason, reasons);
        // The row the reason comes from is first and leads with it; the others keep the order received.
        const from = TITLE[reason.factor] ?? `${s.advice.coach.name}'s style`;
        const led = want.get(from)?.some((n) => n.text === main) === true;
        if (led) leads++;
        else tops++;
        // Of two notes in a row with the same facts and direction, only the first.
        for (const [t] of want) {
          const mine = factors.filter((f) => title(f) === t);
          const ordered = t === from && led ? [...mine].sort((a, b) => Number(fullReason(b, reasons) === main) - Number(fullReason(a, reasons) === main)) : mine;
          const left = saidOnce(ordered).map((f) => fullReason(f, reasons));
          want.set(t, (want.get(t) ?? []).filter((n) => n.text === TOP || left.includes(n.text)));
        }
        const order = [...want].sort(([a], [b]) => (led ? Number(b === from) - Number(a === from) : 0));
        expect(p.why.rows.map(({ title: t, notes }) => ({ title: t, notes: notes.map(({ size, text }) => ({ size, text })) }))).toEqual(order.map(([t, notes]) => ({ title: t, notes: t === from && led ? [...notes].sort((a, b) => Number(b.text === main) - Number(a.text === main)) : notes })));
        expect(p.why.rows.flatMap((r) => r.notes.map((n) => n.lead))).toEqual(p.why.rows.flatMap((r, i) => r.notes.map((_, j) => led && i === 0 && j === 0)));
        expect(new Set(p.why.rows.map((r) => r.title)).size).toBe(p.why.rows.length);
        expect(p.why.reason).toBe(led ? "" : main);
        expect(p.why.clock).toBe(s.advice.clock === null ? "" : fullReason(s.advice.clock, reasons));
      }
    }
    expect(Math.min(leads, tops)).toBeGreaterThan(0);
    expect([...seen].sort()).toEqual(expect.arrayContaining(["coachStyle", "expectedPoints", "matchup", "opponentStyle", "opponentTendency", "personnel", "situation"]));
  });

  it("the share and the points gap are there on fourth down, as shipped, and nowhere on the pick itself", () => {
    const p = read(fourth()).map(({ why, ...home }) => ({ why, home: JSON.stringify({ ...home, call: null }) }));
    expect(p.some(({ why }) => /\d%/.test(why.reason) && /\d\.\d\d expected points/.test(why.reason))).toBe(true);
    for (const { home } of p) expect(home).not.toMatch(/%|expected points/);
  });

  it("two factors with one title share a row, each keeping its own direction and size", () => {
    const s = find((x) => x.advice.plays[0]?.factors.some((f) => f.id === "matchup") === true && x.advice.plays[0].factors.some((f) => f.id === "opponentStyle"));
    const [matchup, style] = ["matchup", "opponentStyle"].map((id) => s.advice.plays[0]?.factors.find((f) => f.id === id) as FactorEntry) as [FactorEntry, FactorEntry];
    const [first] = read(s, withFactors(s, [{ ...matchup, contribution: 0.4, strength: 3 }, { ...style, contribution: -0.01, strength: 1 }]));
    expect(first?.why.rows.map((r) => [r.title, r.notes.map((n) => n.size)])).toEqual([["Situation", [""]], ["Their likely call", ["For, strong", "Against, slight"]]]);
  });

  it("a second note in a row with the same share, gap and comparison that points the same way is not said again, whatever its words and size; one that points the other way or differs in any fact stays", () => {
    const s = fourth();
    const parts = { share: { type: "share", value: 0.72 }, gap: { type: "gap", points: 0.31, than: "punt", label: "a punt" } } as const;
    const value: FactorEntry = { id: "expectedPoints", template: "decision.value", contribution: 0.4, strength: 3, parts, label: "mixed", details: {} as FactorEntry["details"] };
    const lean: FactorEntry = { id: "situation", template: "decision.common", contribution: -0.1, strength: 1, parts: { gap: parts.gap, share: parts.share }, label: "mixed", details: {} as FactorEntry["details"] };
    const sizes = (second: FactorEntry): string[] => {
      const first = s.advice.decision?.options[0] as NonNullable<Recommendation["decision"]>["options"][number];
      const decision = { ...s.advice.decision, options: [{ ...first, factors: [value, second] }] } as Recommendation["decision"];
      return read(s, { ...s.advice, decision })[0]?.why.rows.find((r) => r.title === "Situation")?.notes.map((n) => n.size) ?? [];
    };
    expect(sizes({ ...lean, contribution: 0.1 })).toEqual(["For, strong"]);
    expect(sizes(lean)).toEqual(["For, strong", "Against, slight"]);
    const others: FactorEntry["parts"][] = [{ share: { type: "share", value: 0.73 } }, { gap: { ...parts.gap, points: 0.32 } }, { gap: { ...parts.gap, than: "fieldGoal", label: "a field goal" } }];
    for (const other of others) expect(sizes({ ...lean, contribution: 0.1, parts: { ...lean.parts, ...other } })).toEqual(["For, strong", "For, slight"]);
  });

  it("a sentence that can't be shown is left out with a warning, its row and the other rows stay", () => {
    const s = plain("offenseCall");
    const f = s.advice.plays[0]?.factors as readonly FactorEntry[];
    const said: string[] = [];
    const broken = { ...(f[0] as FactorEntry), id: "matchup", template: "matchup.good", parts: {} } as unknown as FactorEntry;
    const [p] = read(s, withFactors(s, [broken, ...f.filter((x) => x.id === "personnel")]), (t) => said.push(t));
    expect(p?.why.rows.find((r) => r.title === "Their likely call")?.notes.map((n) => n.text)).toEqual([""]);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("matchup.good");
  });

  it("a factor that can't be read costs its own row and no other: a null, no id, no strength, no contribution, no list", () => {
    const s = plain("offenseCall");
    const f = s.advice.plays[0]?.factors as readonly FactorEntry[];
    const good = f.filter((x) => x.id === "personnel");
    const bad = [null, { ...good[0], id: undefined }, { ...good[0], id: "weather" }, { ...f[0], id: "matchup", strength: 9 }, { ...f[0], id: "matchup", contribution: undefined }] as unknown as FactorEntry[];
    const said: string[] = [];
    for (const x of bad) {
      const picks = read(s, withFactors(s, [x, ...good]), (t) => said.push(t));
      expect(picks).toHaveLength(3);
      expect(picks[0]?.why.rows.filter((r) => r.title !== "Situation").map((r) => r.title)).toEqual(["Likely matchups"]);
      expect(JSON.stringify(picks[0]?.why)).not.toMatch(/undefined|null|NaN/);
    }
    expect(said).toHaveLength(bad.length);
    for (const none of [undefined, null, "x"]) {
      const picks = read(s, withFactors(s, none as unknown as FactorEntry[]), (t) => said.push(t));
      // With no list there is no telling whether this is the most common call.
      expect([picks.length, picks[0]?.why.rows]).toEqual([3, []]);
    }
    expect(said).toHaveLength(bad.length + 3);
  });
});

// ---------------------------------------------------------------- how it opens and closes

const NOTHING = ["sheetMotion", "placeOverlays", "stageEnter", "fitPhoneTables", "fitDesktopFaceoffs", "fitSplitRows", "fitSheetRows", "fitBoard", "fitCommands", "fitPhone", "placePhoneField", "updatePreview", "syncScrub", "fitTracker", "placeHighlights", "captureHighlight", "clearStaleLive", "renderTopBar", "renderRail", "applyMode"];

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  constructor(readonly s: Scene) {
    installFakeDom();
    (globalThis as unknown as { document: Record<string, unknown> }).document["documentElement"] = new FakeEl("html");
    this.h = appHarness({ matchup: s.step.matchup, human: s.step.human, settings: { defense: "played", autoAdvance: "off" } });
    const quiet = (): undefined => undefined;
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), Object.fromEntries(NOTHING.map((n) => [n, quiet])), {
      ui: ready.ui,
      game: null,
      desk: true,
      wide: false,
      home: new HomeAdvice(true),
      clicks: new ClickPicker(),
      whyRun: new ClickRun(),
      cardTrail: new FocusTrail(),
      scrubFocus: () => null,
      wpFocused: () => false,
      fitCallCard: () => false,
      render: App.prototype["render" as keyof App],
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
    this.h.panel.parentElement = this.h.markCard.parentElement = new FakeEl("body");
  }
  async open(advice: Recommendation | null | undefined = this.s.advice): Promise<this> {
    await this.take(this.s.step);
    if (advice !== undefined) await this.advise(advice);
    return this;
  }
  async take(m: FromWorker): Promise<void> {
    this.h.call("onWorker", m);
    await flush();
  }
  async advise(recommendation: Recommendation | null): Promise<void> {
    await this.take({ t: "recommendation", seq: this.s.request.seq, recommendation });
  }
  /** True when the app kept the browser from acting on the key. */
  key(k: string, repeat = false, shiftKey = false): boolean {
    let kept = false;
    this.h.call("onKey", { key: k, repeat, shiftKey, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => (kept = true) });
    return kept;
  }
  sheet(): FakeEl | null {
    return this.h.markCard.querySelector(".why-sheet");
  }
  /** The call it is about. */
  about(): string | undefined {
    return this.sheet()?.querySelector(".name")?.textContent;
  }
  /** What Home shows: the screen, the highlighted row's key, answers sent. */
  home(): [string, string | undefined, number] {
    const app = this.h.app as unknown as { game: { menu: MenuState }; highlight: number };
    return [current(app.game.menu), this.h.call<{ key: string }[]>("currentRows")[app.highlight]?.key, this.sent.filter((m) => m.t === "answer").length];
  }
  menuEl(): FakeEl {
    return this.h.panel.querySelector(".ov-menu") as FakeEl;
  }
  ask(): FakeEl | null {
    return this.h.panel.querySelector(".home-ask");
  }
}
const titles = (r: Rig): string[] => read(r.s).map((p) => whyTitle(p.title));

describe.each(["offenseCall", "defenseCall"] as const)("opening and closing it: %s", (kind) => {
  it("W opens it on pick 1 from All calls and on the highlighted pick from a pick; W, Esc and Close close it and Home is as it was", async () => {
    const r = await new Rig(plain(kind)).open();
    r.h.call("render");
    for (const [at, call] of [["4", 0], ["2", 1], ["3", 2], ["5", 0]] as const) {
      if (at !== "4") r.key(at);
      const was = r.home();
      expect(was).toEqual([HOME, at, 0]);
      for (const close of ["w", "W", "Escape", "Close"]) {
        expect(r.key("w")).toBe(true);
        expect(r.about()).toBe(titles(r)[call]);
        expect([r.menuEl().inert, r.sheet()?.contains(active()), r.sheet()?.getAttribute("role")]).toEqual([true, true, "dialog"]);
        if (close === "Close") (r.sheet()?.querySelector(".why-close") as FakeEl).click();
        else r.key(close);
        expect([r.sheet(), r.menuEl().inert, r.home()]).toEqual([null, false, was]);
        expect(active()?.dataset["key"]).toBe(at);
      }
    }
  });

  it("the control by the reason opens it too, with a key or a click, and gets the focus back when it had it", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("2");
    expect(r.ask()?.textContent).toBe("WWhy");
    r.ask()?.click();
    expect(r.about()).toBe(titles(r)[1]);
    r.key("Escape");
    expect(active()?.dataset["key"]).toBe("2");
    for (const k of ["Enter", " "]) {
      r.ask()?.focus();
      expect(r.key(k)).toBe(true);
      expect([r.about(), r.home()]).toEqual([titles(r)[1], [HOME, "2", 0]]);
      r.key("w");
      expect([r.sheet(), active() === r.ask()]).toEqual([null, true]);
    }
  });

  it("with no picks W does nothing and there is no control: waiting, none, no answer", async () => {
    for (const advice of [undefined, { ...plain(kind).advice, plays: [] }, null]) {
      const r = new Rig(plain(kind));
      await r.take(r.s.step);
      if (advice !== undefined) await r.advise(advice);
      r.key("w");
      expect([r.sheet(), r.ask(), r.home()]).toEqual([null, null, [HOME, "4", 0]]);
    }
  });

  it("picks that arrive after a W open nothing", async () => {
    const r = new Rig(plain(kind));
    await r.take(r.s.step);
    r.key("w");
    await r.advise(r.s.advice);
    expect(r.sheet()).toBeNull();
    r.key("w");
    expect(r.about()).toBe(titles(r)[0]);
  });

  it("1 to 3, Left and Right and a click on a tab change the pick it shows, and nothing on Home", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("5");
    r.key("w");
    const names = titles(r);
    const tabs = (): FakeEl[] => r.sheet()?.querySelectorAll(".tab") ?? [];
    expect(tabs().map((t) => [t.getAttribute("role"), t.getAttribute("aria-selected")])).toEqual([["tab", "true"], ["tab", "false"], ["tab", "false"]]);
    for (const [k, i] of [["2", 1], ["3", 2], ["1", 0], ["ArrowRight", 1], ["ArrowRight", 2], ["ArrowRight", 0], ["ArrowLeft", 2]] as const) {
      r.key(k);
      expect([k, r.about(), tabs().map((t) => t.getAttribute("aria-selected")).indexOf("true")]).toEqual([k, names[i], i]);
    }
    tabs()[1]?.click();
    expect([r.about(), active() === tabs()[1]]).toEqual([names[1], true]);
    r.key("w");
    expect(r.home()).toEqual([HOME, "5", 0]);
  });

  it("while it is open no key and no click calls a play, opens a menu or leaves the snap", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("2");
    r.key("w");
    const top = (): unknown => (r.h.app["stack"] as unknown as unknown[]).length;
    const [was, depth] = [r.home(), top()];
    for (const k of ["4", "5", "6", "7", "t", "T", "a", "A", "d", "l", "m", "s", "r", "Enter", " ", "Backspace"]) for (const held of [false, true]) {
      r.key(k, held);
      expect([k, r.sheet() !== null, r.home(), top()]).toEqual([k, true, was, depth]);
    }
    // A held W or Esc doesn't flap it.
    r.key("w", true);
    r.key("Escape", true);
    expect(r.sheet()).not.toBeNull();
    // Assistive tech can still reach a row the browser has made inert.
    for (const b of r.menuEl().querySelectorAll("button")) if (b.dataset["key"] !== undefined) b.click();
    expect([r.home(), top()]).toEqual([was, depth]);
    r.h.call("openMarkCard", "someone");
    expect([r.h.app["markCard"], r.sheet() !== null]).toEqual([null, true]);
  });

  it("the browser keeps the keys that scroll it and press its own buttons", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("w");
    for (const k of ["ArrowUp", "ArrowDown", "PageDown", "PageUp", "Home", "End"]) expect([k, r.key(k)]).toEqual([k, false]);
    expect(r.key("Enter")).toBe(true);
    r.sheet()?.querySelector(".why-close")?.focus();
    expect([r.key("Enter"), r.key(" ")]).toEqual([false, false]);
  });

  it("a mouse press held while it opens or closes, however it closes, picks nothing when it is let go", async () => {
    const r = await new Rig(plain(kind)).open();
    Object.assign(r.h.app, { rowKeyAt: () => "1", tileAt: () => null, releaseTile: () => undefined });
    const e = { button: 0, target: r.menuEl(), pointerType: "mouse", preventDefault: () => undefined };
    const down = (): void => r.h.call("onRowPointerDown", e);
    const up = (): void => {
      r.h.call("onRowPointerUp", e);
      expect(r.sent.filter((m) => m.t === "answer")).toEqual([]);
      vi.advanceTimersByTime(400);
    };
    // Let go over the sheet, which the panel never hears; a later press on the sheet is let go over card 1.
    down();
    r.key("w");
    r.key("Escape");
    up();
    for (const close of ["w", "Escape"]) {
      r.key("w");
      down();
      r.key(close);
      up();
    }
    r.key("w");
    down();
    r.h.call("askAdvice", r.h.app["game"], true);
    r.h.call("render");
    up();
  });

  it("Space presses Close and the tabs as it comes up, and never a row on Home", async () => {
    const r = await new Rig(plain(kind)).open();
    const kept = (key = " "): boolean => {
      let stopped = false;
      r.h.call("onKeyUp", { key, preventDefault: () => (stopped = true) });
      return stopped;
    };
    expect([kept(), kept("Enter")]).toEqual([true, false]);
    r.key("w");
    expect(kept()).toBe(false);
    r.key("Escape");
    expect(kept()).toBe(true);
  });

  it("Tab and Shift+Tab go round its own buttons and never reach Home; the browser's own keys pass", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("w");
    const buttons = (): FakeEl[] => r.sheet()?.querySelectorAll("button") ?? [];
    const at = (): number => buttons().indexOf(active() as FakeEl);
    expect(buttons()).toHaveLength(4);
    for (const b of buttons()) expect(b.getAttribute("tabindex")).not.toBe("-1");
    for (const want of [0, 1, 2, 3, 0]) {
      expect(r.key("Tab")).toBe(true);
      expect(at()).toBe(want);
    }
    for (const want of [3, 2, 1, 0, 3]) {
      r.key("Tab", false, true);
      expect(at()).toBe(want);
    }
    r.sheet()?.focus();
    r.key("Tab", false, true);
    expect(at()).toBe(3);
    for (const k of ["F5", "F11", "F12"]) expect([k, r.key(k)]).toEqual([k, false]);
    expect(r.sheet()).not.toBeNull();
  });

  it("a redraw keeps where it is scrolled: nothing gives its box another height on the way", async () => {
    const r = await new Rig(plain(kind)).open();
    delete (r.h.app as Record<string, unknown>)["placeOverlays"];
    const boxes: unknown[] = [];
    Object.assign(r.h.app, { position: (el: unknown, ...box: unknown[]) => void (el === r.h.markCard && boxes.push(box)), placeCallingCard: () => undefined });
    r.key("w");
    r.h.call("render");
    expect(boxes).toEqual([]);
  });

  it("a second click just after Close picks nothing under it", async () => {
    const r = await new Rig(plain(kind)).open();
    Object.assign(r.h.app, { rowKeyAt: () => "1", tileAt: () => null, releaseTile: () => undefined });
    const press = (): void => {
      const e = { button: 0, target: r.menuEl(), pointerType: "mouse", preventDefault: () => undefined };
      r.h.call("onRowPointerDown", e);
      r.h.call("onRowPointerUp", e);
    };
    r.key("w");
    (r.sheet()?.querySelector(".why-close") as FakeEl).click();
    press();
    const sent = (): number => r.sent.filter((m) => m.t === "answer").length;
    expect([sent(), r.home()[0]]).toEqual([0, HOME]);
    vi.advanceTimersByTime(400);
    press();
    expect(sent()).toBe(1);
  });

  it("a new snap closes it; a redraw or a resize keeps it on the same pick, with the same element", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("w");
    r.key("2");
    const [sheet, about] = [r.sheet(), r.about()];
    r.h.call("render");
    r.h.app["wide"] = true as never;
    r.h.call("render");
    expect([r.sheet() === sheet, r.about(), sheet?.contains(active())]).toEqual([true, about, true]);
    const next = find((s) => s.step.matchup?.seed === r.s.step.matchup?.seed && s.request.seq > r.s.request.seq);
    await r.take(next.step);
    expect(r.sheet()).toBeNull();
    await r.take({ t: "recommendation", seq: next.request.seq, recommendation: next.advice });
    expect([r.sheet(), r.menuEl().inert]).toEqual([null, false]);
  });

  it("fresh picks for the same snap, or another screen over Home, close it", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("w");
    r.h.call("askAdvice", r.h.app["game"], true);
    expect(r.h.call("whyOpen")).toBeNull();
    r.h.call("render");
    expect([r.sheet(), r.menuEl().inert]).toEqual([null, false]);
    await r.advise(r.s.advice);
    expect(r.sheet()).toBeNull();
    r.key("w");
    expect(r.sheet()).not.toBeNull();
    r.h.call("openOverlay", { id: "controls" });
    expect(r.sheet()).toBeNull();
  });

  it("leaving the game closes it", async () => {
    const r = await new Rig(plain(kind)).open();
    r.key("w");
    expect(r.sheet()).not.toBeNull();
    r.h.call("leaveGame");
    expect(r.h.call("whyOpen")).toBeNull();
  });
});

describe("what the sheet draws", () => {
  const texts = (e: FakeEl | null | undefined): string[] => (e === null || e === undefined ? [] : [...e.all().flatMap((x) => (x.elements.length === 0 ? [x.textContent] : [])), ...e.all().flatMap((x) => [...x.attrs.values()])]);

  it("the call, how sure, who and the rating, the shipped reason, the clock's sentence, the rows and the footer; no contribution, score or play choice", async () => {
    for (const s of [plain("offenseCall"), plain("defenseCall"), fourth()]) {
      const r = await new Rig(s).open();
      r.key("w");
      const p = read(s)[0] as HomePick;
      const { coach } = s.advice;
      const said = r.sheet()?.textContent ?? "";
      for (const part of [whyTitle(p.title), p.confidence, coach.name, String(coach.ratings[coach.judgedBy]), p.why.reason, p.why.clock, "Picks are the coordinator's opinion. Nobody on your side sees the other team's call."]) expect(said).toContain(part);
      expect(r.sheet()?.querySelectorAll(".why-row").map((e) => e.querySelector("h3")?.textContent)).toEqual(p.why.rows.map((x) => x.title));
      expect(r.sheet()?.querySelectorAll(".why-size").map((e) => e.textContent)).toEqual(p.why.rows.flatMap((x) => x.notes.map((n) => n.size)).filter((x) => x !== ""));
      const option = s.advice.decision?.options[0] ?? s.advice.plays[0];
      for (const n of [option?.score, ...(option?.factors.map((f) => f.contribution) ?? [])]) for (const t of texts(r.sheet())) expect(t).not.toContain(Math.abs(n as number).toFixed(3));
      expect(r.sheet()?.querySelectorAll("button").map((b) => b.classes[0])).toEqual([...read(s).map(() => "tab"), "why-close"].sort((a, b) => (a === "why-close" ? -1 : b === "why-close" ? 1 : 0)));
      expect(said).not.toMatch(/\b(he|she|his|her|him|hers)\b/i);
      expect(r.sheet()?.querySelectorAll("button").some((b) => b.dataset["key"] !== undefined || b.dataset["i"] !== undefined)).toBe(false);
    }
  });

  it("the heading says what the dialog is called, and a name keeps its capitals", async () => {
    expect(["Short pass", "Go for it", "Nickel Cover 3", "QB sneak", "Hail Mary", "Punt"].map(whyTitle)).toEqual(["Why short pass", "Why go for it", "Why Nickel Cover 3", "Why QB sneak", "Why Hail Mary", "Why punt"]);
    const r = await new Rig(plain("offenseCall")).open();
    r.key("w");
    expect(r.sheet()?.getAttribute("aria-label")).toBe(r.about());
  });

  it("a sentence is larger only where it is the reason; of two in one row the reason goes first; the clock's comes right after", async () => {
    const s = find((x) => x.advice.clock !== null && x.advice.plays.length > 0 && x.request.kind !== "try");
    const base = s.advice.plays[0] as Recommendation["plays"][number];
    const f = scenes.flatMap((x) => x.advice.plays.flatMap((p) => p.factors));
    const [matchup, style] = ["matchup", "opponentStyle"].map((id) => f.find((x) => x.id === id)) as [FactorEntry, FactorEntry];
    const advice = { ...s.advice, decision: null, plays: [{ ...base, factors: [matchup, style], reason: { factor: style.id, template: style.template, parts: style.parts } }] } as Recommendation;
    const [p] = read(s, advice);
    expect(p?.why.reason).toBe("");
    const r = await new Rig(s).open(advice);
    r.key("w");
    const body = r.sheet()?.querySelector(".why-body") as FakeEl;
    expect(body.querySelectorAll(".why-lead")).toHaveLength(1);
    const first = body.querySelector(".why-row") as FakeEl;
    expect(first.querySelectorAll("p").map((e) => e.classes[0] ?? "")).toEqual(["why-lead", ""]);
    const said = fullReason(style, wordsOf(s).reasons);
    expect(first.querySelectorAll("p")[0]?.textContent.endsWith(said)).toBe(true);
    expect(body.textContent.split(said)).toHaveLength(2);
    expect(body.elements[body.elements.indexOf(first) + 1]?.classes).toEqual(["why-clock"]);
    // No row says it: it stands over the rows.
    const q = await new Rig(fourth()).open();
    q.key("w");
    const top = q.sheet()?.querySelector(".why-body")?.elements.map((e) => e.classes[0]) ?? [];
    expect(top.slice(0, 3)).toEqual(["why-pick", "why-coach", "why-lead"]);
  });

  it("the confidence squares are Home's, and each tab leads with its key", async () => {
    const r = await new Rig(plain("offenseCall")).open();
    r.key("w");
    expect(r.sheet()?.querySelectorAll(".home-square")).toHaveLength(3);
    expect(r.sheet()?.querySelectorAll(".tab").map((t) => [t.querySelector(".why-key")?.textContent, t.textContent])).toEqual(read(r.s).map((p) => [p.key, `${p.key} ${p.title}`]));
  });

  it("the legend has the sheet's keys while it is open, and the top bar's Esc Menu waits", async () => {
    const s = plain("offenseCall");
    for (const [plays, first] of [[s.advice.plays, ["1 2 3Switch pick"]], [s.advice.plays.slice(0, 2), ["1 2Switch pick"]], [s.advice.plays.slice(0, 1), []]] as const) {
      const r = await new Rig(s).open({ ...s.advice, plays });
      const foot = (): FakeEl => r.h.panel.querySelector(".panel-foot") as FakeEl;
      const keys = (): string[] => foot().querySelectorAll(".chip").map((c) => c.textContent);
      const was = [keys(), foot().querySelector(".legend")?.textContent];
      expect(was[0]).toContain("EnterPick");
      r.key("w");
      expect(keys().filter((k) => k !== "Up DownScroll")).toEqual([...first, "EscClose"]);
      expect(foot().querySelector(".legend")?.textContent).toBe(was[1]);
      r.key("w");
      expect([keys(), foot().querySelector(".legend")?.textContent]).toEqual(was);
    }
  });

  it("the field shows the tab's pick, and Home's highlight again once it closes; nothing goes to the worker", async () => {
    for (const s of [plain("offenseCall"), plain("defenseCall"), fourth()]) {
      const r = await new Rig(s).open();
      delete (r.h.app as Record<string, unknown>)["updatePreview"];
      const shown: unknown[] = [];
      Object.assign(r.h.app, { templates: {}, previewKey: "", previewArmed: false, showPublic: (_g: unknown, _seq: number, call: string) => void shown.push(call), pickCounts: (p: HomePick) => (shown.push(p.title), null) });
      const look = (): unknown => {
        shown.length = 0;
        r.h.call("updatePreview");
        return shown.at(-1);
      };
      const names = read(s).map((p) => (p.call.call === "punt" || p.call.call === "fieldGoal" ? p.call.call : p.title));
      const sent = r.sent.length;
      expect(look()).toBeUndefined();
      r.key("w");
      expect([look(), r.h.call("callingState2", r.h.app["game"])]).toEqual([names[0], true]);
      r.key("2");
      expect(look()).toBe(names[1]);
      r.key("w");
      expect([look(), r.h.call("callingState2", r.h.app["game"]), r.home()[1]]).toEqual([undefined, false, "4"]);
      expect(r.sent.length).toBe(sent);
    }
  });

  it("the rest of a double click on Close presses nothing and takes no focus, however slow; a click of its own does both", async () => {
    const r = await new Rig(plain("offenseCall")).open();
    Object.assign(r.h.app, { motion: { ...(r.h.app["motion"] as object | undefined), touch: { rowGuardMs: 300 } } });
    const picker = r.h.app["clicks"] as unknown as ClickPicker<string>;
    /** What a press and release on a row picks, and what the browser was kept from (its focus, the click going on). */
    const press = (detail: number): [string | null, number, number] => {
      let [kept, stopped] = [0, 0];
      const e = { detail, clientX: 9, clientY: 9, preventDefault: () => kept++, stopPropagation: () => stopped++ };
      picker.down("1", "home", 0);
      r.h.call("afterWhy", { ...e, type: "mousedown" });
      const got = picker.up("1", "home", 0);
      r.h.call("afterWhy", { ...e, type: "click" });
      return [got, kept, stopped];
    };
    for (const [ms, own] of [[100, [null, 1, 0]], [480, ["1", 0, 0]]] as const) {
      const now = vi.spyOn(performance, "now").mockReturnValue(1000);
      r.key("w");
      (r.sheet()?.querySelector(".why-close") as FakeEl).fire("click", { detail: 1, clientX: 9, clientY: 9 });
      expect(r.sheet()).toBeNull();
      now.mockReturnValue(1000 + ms);
      expect([press(2), press(3), press(1)]).toEqual([[null, 2, 2], [null, 2, 2], own]);
      now.mockRestore();
    }
  });

  it("a pointer that rested on Close highlights again on the next snap", async () => {
    const r = await new Rig(plain("offenseCall")).open();
    const run = r.h.app["whyRun"] as unknown as ClickRun;
    const move = { type: "pointermove", clientX: 9, clientY: 9 } as PointerEvent;
    r.key("w");
    (r.sheet()?.querySelector(".why-close") as FakeEl).fire("click", { detail: 1, clientX: 9, clientY: 9 });
    expect(run.rests(move)).toBe(true);
    await r.take(r.s.step);
    expect(run.rests(move)).toBe(false);
  });

  it("one pick has no tabs, and 2, 3, Left and Right stay on it", async () => {
    const s = plain("offenseCall");
    const r = await new Rig(s).open({ ...s.advice, plays: s.advice.plays.slice(0, 1) });
    r.key("w");
    expect(r.sheet()?.querySelectorAll(".tab")).toEqual([]);
    for (const k of ["2", "3", "ArrowLeft", "ArrowRight"]) {
      r.key(k);
      expect(r.about()).toBe(titles(r)[0]);
    }
  });

  it("the clock's sentence shows when there is clock advice", async () => {
    const s = find((x) => x.advice.clock !== null && x.advice.plays.length > 0);
    const r = await new Rig(s).open();
    r.key("w");
    expect(r.sheet()?.querySelector(".why-clock")?.textContent).toBe(fullReason(s.advice.clock as NonNullable<Recommendation["clock"]>, wordsOf(s).reasons));
  });

  it("the control takes no height of its own: it is out of the flow, and each reason leaves it the same room", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8");
    const rule = (sel: string): string => css.split("}").find((x) => x.split("{")[0]?.trim().endsWith(sel)) ?? "";
    expect(rule(".home-why > .home-ask")).toMatch(/position: absolute/);
    expect(rule(".home-why.asks > p::before")).toMatch(/float: right/);
  });
});
