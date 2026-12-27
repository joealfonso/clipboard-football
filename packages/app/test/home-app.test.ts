// Home in the App, over the real worker module, turned on the way step 7 will (HomeAdvice's own switch):
// FS-2, FS-3, FS-5, FS-6, FS-9 and FS-12 to FS-15 of docs/specs/m3-calling-screen-playbook-and-routes.md.
// The drawing is stubbed as in the Auto defense tests; the panel is built when a test asks for it.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseState, Recommendation } from "@clipboard-football/shared";
import { sessionRecord } from "@clipboard-football/sim";
import { SimClient } from "../src/engine/client";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { App } from "../src/ui/app";
import { HomeAdvice, NO_PICKS, PICKS_COMING, REPLY_WAIT_MS } from "../src/ui/home";
import { layoutFor } from "../src/ui/layout";
import { current, HOME, type MenuState, type Row } from "../src/ui/menu";
import type { Settings } from "../src/ui/storage";
import { drawingStubs, flush, installBrowser, isStep, type GameNow } from "./auto-defense-support";
import { appHarness, installFakeDom, TEMPLATES, type AppHarness, type FakeEl } from "./fake-dom";
import { openFranchise, startWorker, type TestWorker } from "./worker-harness";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
let franchiseSave: FranchiseState;
const warn = vi.spyOn(console, "warn");
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  franchiseSave = openFranchise(w, 5);
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockClear();
});
afterEach(() => void vi.useRealTimers());

type Asked = Extract<ToWorker, { t: "recommend" }>;
const LEAGUE = 2026;

/** The App with the worker behind it. Messages wait until `reply`; `hold` keeps the advice back. */
class Rig {
  readonly sent: ToWorker[] = [];
  private held: ToWorker[] = [];
  hold = false;
  /** The requests `until` answered itself. */
  readonly scripted = new Set<number>();
  constructor(
    readonly h: AppHarness,
    readonly first: Extract<FromWorker, { t: "step" }>,
    on: boolean,
  ) {
    const now = (): GameNow => this.game();
    Object.assign(h.app, drawingStubs({ animated: [], said: [], now, hold: () => null }), {
      ui: ready.ui,
      game: null,
      home: new HomeAdvice(on),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void (this.sent.push(m), this.held.push(m))) },
    });
  }
  game(): GameNow & { menu: MenuState | null } {
    return this.h.app["game"] as unknown as GameNow & { menu: MenuState | null };
  }
  get request(): DecisionRequest {
    return this.game().request as DecisionRequest;
  }
  async take(m: FromWorker): Promise<void> {
    this.h.call("onWorker", m);
    await flush();
  }
  async send(m: ToWorker): Promise<void> {
    this.sent.push(m);
    this.held.push(m);
    await this.reply();
  }
  /** The worker takes what waits, and the App its replies, until nothing waits (but advice on hold). */
  async reply(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const ms = this.held.filter((m) => !this.hold || m.t !== "recommend");
      if (ms.length === 0) return;
      this.held = this.held.filter((m) => !ms.includes(m));
      for (const m of ms) for (const x of w.send(m)) if (x.t !== "winProbability") await this.take(x);
    }
  }
  key(k: string, repeat = false): void {
    this.h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  }
  keys(ks: string): void {
    for (const k of ks) this.key(k);
  }
  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }
  shown(): string | undefined {
    return this.rows()[this.h.app["highlight"] as unknown as number]?.key;
  }
  screen(): string | null {
    const m = this.game().menu;
    return m === null ? null : current(m);
  }
  asks(): number[] {
    return this.sent.filter((m): m is Asked => m.t === "recommend").map((m) => m.seq);
  }
  answers(): (readonly string[])[] {
    return this.sent.flatMap((m) => (m.t === "answer" ? [m.answer.path] : m.t === "franchise" && m.req.op === "answerUserGame" ? [m.req.answer.path] : []));
  }
  /** Home's line as the panel draws it, or null when it isn't on the panel. */
  line(): string | null {
    for (const e of this.h.call<FakeEl[]>("gamePanel")) {
      const p = [e, ...e.all()].find((x) => x.has("home-line"));
      if (p !== undefined) return p.textContent;
    }
    return null;
  }
  top(): string {
    return (this.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id ?? "";
  }
  set(s: Partial<Settings>): void {
    Object.assign(this.h.app["settings"] as object, s);
  }
  /** Answers with the scripted human until `stop` holds on the calling screen. */
  async until(stop: (r: DecisionRequest) => boolean, salt = 1): Promise<void> {
    for (let i = 0; i < 800; i++) {
      if (this.top() !== "game") this.leave();
      await flush();
      const g = this.game();
      if (g.request === null) throw new Error("the game ended first");
      if (g.menu !== null && stop(g.request)) return;
      this.scripted.add(g.request.seq);
      this.h.call("sendAnswer", g, scriptedAnswer(g.request, salt));
      g.menu = null;
      await this.reply();
    }
    throw new Error("never got there");
  }
  /** Closes Halftime, which holds the step until it is read. */
  private leave(): void {
    const stack = this.h.app["stack"] as unknown as { id: string; done?: () => void }[];
    const o = stack.pop();
    o?.done?.();
  }
}

/** A new App; the worker starts nothing yet. */
function app(on = true, settings: Partial<Settings> = {}): Rig {
  const step = w.send({ t: "newGame", leagueSeed: LEAGUE, seed: 1, human: "home" }).find(isStep);
  if (step === undefined) throw new Error("no step");
  return new Rig(appHarness({ matchup: step.matchup, human: "home", settings: { defense: "played", autoAdvance: "off", ...settings } }), step, on);
}
async function quick(seed: number, on = true, settings: Partial<Settings> = {}): Promise<Rig> {
  const r = app(on, settings);
  await r.send({ t: "newGame", leagueSeed: LEAGUE, seed, human: "home" });
  return r;
}
/** Warnings about advice. The drawing has some of its own. */
const adviceWarnings = (): unknown[] => warn.mock.calls.map((c) => c[0] as unknown).filter((x) => /advice|pick|reason/i.test(String(x)));
const onOffense = (r: DecisionRequest): boolean => r.kind === "offenseCall";
/** The first seed whose scripted game asks every one of these of the human. */
function seedWith(...wants: ((r: DecisionRequest) => boolean)[]): number {
  for (let seed = 40; seed < 80; seed++) {
    const left = new Set(wants);
    let step = w.send({ t: "newGame", leagueSeed: LEAGUE, seed, human: "home" }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      for (const f of left) if (f(request)) left.delete(f);
      if (left.size === 0) return seed;
      step = w.send({ t: "answer", answer: scriptedAnswer(request, 1) }).find(isStep);
    }
  }
  throw new Error("no such game");
}
const threeKeys = (r: Rig): string[] => r.rows().filter((x) => /^[123]$/.test(x.key)).map((x) => x.key);

describe("off, as shipped", () => {
  it("no advice is asked for and the first screen is today's", async () => {
    const r = await quick(41, false);
    await r.until(onOffense);
    expect(r.screen()).toBe("offense.playType");
    expect(r.asks()).toEqual([]);
    expect(r.line()).toBeNull();
    r.key("1");
    expect(r.screen()).toBe("offense.formation");
  });
});

describe("FS-6 and FS-12: Home opens on All calls and picks move nothing", () => {
  it("waiting, then the picks, on the panel", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    expect([r.screen(), r.shown(), r.line()]).toEqual([HOME, "4", PICKS_COMING]);
    const [asks, answers] = [r.asks(), r.answers().length];
    expect(asks.at(-1)).toBe(r.request.seq);
    r.keys("123");
    expect([r.shown(), r.answers().length]).toEqual(["4", answers]);
    r.hold = false;
    await r.reply();
    expect([r.screen(), r.shown(), threeKeys(r)]).toEqual([HOME, "4", ["1", "2", "3"]]);
    expect(r.answers()).toHaveLength(answers);
    expect(r.line()).toMatch(/^[A-Z].*: [A-Z#]/);
    // The panel draws the picks first.
    const keys = r.h.call<FakeEl[]>("gamePanel").flatMap((e) => e.querySelectorAll("button[data-key]").map((b) => b.dataset["key"]));
    expect(keys.slice(0, 5)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("arriving with Same call shown, or behind All calls, changes neither", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until((q) => onOffense(q) && q.screens[0]?.options.some((o) => o.id === "sameCall" && o.legal) === true);
    r.key("5");
    expect(r.shown()).toBe("5");
    r.hold = false;
    await r.reply();
    expect([r.shown(), threeKeys(r).length]).toEqual(["5", 3]);

    r.hold = true;
    const was = r.request.seq;
    await r.until((q) => onOffense(q) && q.seq > was);
    r.keys("41");
    expect(r.screen()).toBe("offense.formation");
    r.hold = false;
    await r.reply();
    expect(r.screen()).toBe("offense.formation");
    r.key("Escape");
    r.key("Escape");
    expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", 3]);
  });

  it("arriving under the pause menu, moves nothing there and is on Home when it closes", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    r.key("Escape");
    r.key("ArrowDown");
    const at = r.h.app["highlight"];
    expect(at).not.toBe(0);
    r.hold = false;
    await r.reply();
    expect([r.top(), r.h.app["highlight"]]).toEqual(["pause", at]);
    r.h.call("back");
    expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", 3]);
  });

  it("late, under the pause menu: Home itself is untouched, so the picks are there when it closes", async () => {
    for (const shown of [false, true]) {
      const r = await quick(41);
      r.hold = true;
      await r.until(onOffense);
      if (shown) r.key("5");
      // A pointer that crossed a row on its way to the Menu row isn't a touch either.
      else r.h.app["highlight"] = 3 as never;
      vi.advanceTimersByTime(REPLY_WAIT_MS);
      r.key("Escape");
      r.key("ArrowDown");
      r.hold = false;
      await r.reply();
      expect(r.top()).toBe("pause");
      r.key("Escape");
      expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", shown ? 0 : 3]);
    }
  });

  it("late, after the pause menu was used and closed: still untouched", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    vi.advanceTimersByTime(REPLY_WAIT_MS);
    r.key("Escape");
    r.key("ArrowDown");
    r.key("Escape");
    r.hold = false;
    await r.reply();
    expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", 3]);
  });

  it("no reply in 2 s: 4, 5, T and Esc still work, and a late one fills in only an untouched Home", async () => {
    for (const touch of [false, true]) {
      const r = await quick(41);
      r.hold = true;
      await r.until(onOffense);
      vi.advanceTimersByTime(REPLY_WAIT_MS);
      expect(r.line()).toBe(NO_PICKS);
      if (touch) r.key("ArrowDown");
      r.hold = false;
      await r.reply();
      expect(threeKeys(r)).toHaveLength(touch ? 0 : 3);
      expect([r.screen(), r.shown()]).toEqual([HOME, touch ? "5" : "4"]);
      r.key("Escape");
      expect(r.top()).toBe("pause");
    }
  });

  it("a null reply: no picks, no dialog, and the menus play on", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    await r.take({ t: "recommendation", seq: r.request.seq, recommendation: null });
    expect([r.line(), r.top()]).toEqual([NO_PICKS, "game"]);
    const n = r.answers().length;
    r.keys("41111");
    expect(r.answers().slice(n)).toEqual([["formation", "shotgun", "run", "insideRun"]]);
  });
});

describe("FS-2 and FS-3: the keys players use today", () => {
  const at = async (): Promise<{ r: Rig; n: number }> => {
    const r = await quick(41);
    await r.until((q) => onOffense(q) && q.screens[0]?.options.some((o) => o.id === "sameCall" && o.legal) === true);
    expect(threeKeys(r)).toHaveLength(3);
    return { r, n: r.answers().length };
  };

  it("1, 1, 1, 1 only shows pick 1; so does a held 1, and Space does nothing anywhere on Home", async () => {
    const { r, n } = await at();
    r.keys("1111");
    for (let i = 0; i < 20; i++) r.key("1", true);
    for (const k of ["1", "2", "3", "5", "ArrowUp"]) {
      r.key(k);
      const was = r.shown();
      r.key(" ");
      r.key(" ", true);
      expect(r.shown()).toBe(was);
    }
    expect([r.screen(), r.answers().length]).toEqual([HOME, n]);
  });

  it("Enter tapped or held from rest opens All calls and walks today's menus: never a pick", async () => {
    const { r, n } = await at();
    r.key("Enter");
    for (let i = 0; i < 20; i++) r.key("Enter", true);
    expect([r.screen(), r.answers().length]).toEqual(["offense.playType", n]);
    for (let i = 0; i < 4; i++) r.key("Enter");
    expect(r.answers().slice(n)).toEqual([["formation", "shotgun", "run", "insideRun"]]);
  });

  it("a held 4, 5 or Esc calls nothing", async () => {
    const { r, n } = await at();
    for (const k of ["4", "5"]) {
      r.key(k);
      for (let i = 0; i < 20; i++) r.key(k, true);
      if (k === "4") r.key("Escape");
      expect(r.screen()).toBe(HOME);
    }
    r.key("4");
    r.key("Escape");
    for (let i = 0; i < 20; i++) r.key("Escape", true);
    expect([r.screen(), r.top(), r.answers().length]).toEqual([HOME, "game", n]);
  });

  it("a held Esc on Home opens the pause menu and leaves it open; a new press closes it. With Home off, as today", async () => {
    for (const on of [true, false]) {
      const r = await quick(41, on);
      await r.until(onOffense);
      r.key("Escape");
      expect(r.top()).toBe("pause");
      r.key("Escape", true);
      expect(r.top()).toBe(on ? "pause" : "game");
      if (!on) continue;
      for (let i = 0; i < 20; i++) r.key("Escape", true);
      expect(r.top()).toBe("pause");
      r.key("Escape");
      expect([r.top(), r.screen()]).toEqual(["game", HOME]);
    }
  });

  it("Enter on an off Same call or Timeout keeps the highlight and says why, however often", async () => {
    for (const [key, id] of [["5", "sameCall"], ["T", "timeout"]] as const) {
      const r = await quick(41);
      await r.until((q) => onOffense(q) && q.screens[0]?.options.some((o) => o.id === id) === true);
      // The engine's own off row: this one turned off, with its reason.
      const { request } = r;
      const off = { ...request, screens: request.screens.map((s, i) => (i > 0 ? s : { ...s, options: s.options.map((o) => (o.id === id ? { ...o, legal: false, reason: id === "timeout" ? "noTimeouts" : "noEarlierCall" } : o)) })) };
      Object.assign(r.game(), { request: off, menu: { ...r.game().menu, request: off } });
      const n = r.answers().length;
      const pick1 = r.line();
      for (let i = 0; i < 8 && r.shown() !== key; i++) r.key("ArrowDown");
      for (let i = 0; i < 3; i++) {
        expect([r.screen(), r.shown(), r.answers().length]).toEqual([HOME, key, n]);
        expect(r.line()).not.toBe(pick1);
        expect(r.line()).toMatch(id === "timeout" ? /^Timeout: ./ : /^Same call.*: ./);
        r.key("Enter");
      }
    }
  });

  it("a number, then Enter, sends that pick's own path", async () => {
    for (const k of ["1", "2", "3"]) {
      const { r, n } = await at();
      const picks = r.h.call<{ homePicks: { key: string; path: string[]; reason: string }[] }>("menuExtra", r.game()).homePicks;
      const pick = picks.find((p) => p.key === k);
      r.key(k);
      expect([r.shown(), r.line()]).toEqual([k, pick?.reason]);
      r.key("Enter");
      expect(r.answers().slice(n)).toEqual([pick?.path]);
      await r.reply();
      expect(r.request.seq).toBeGreaterThan(0);
    }
  });

  it("5, Enter and 4, 4 are Same call; a tap or click on a pick calls it", async () => {
    for (const ks of [["5", "Enter"], ["4", "4"]]) {
      const { r, n } = await at();
      for (const k of ks) r.key(k);
      expect(r.answers().slice(n)).toEqual([["sameCall"]]);
    }
    const { r, n } = await at();
    r.h.call("pick", "2");
    expect(r.answers()).toHaveLength(n + 1);
    expect(r.answers().at(-1)?.[0]).toBe("formation");
  });

  it("the pause menu opened with a pick shown comes back to All calls", async () => {
    const { r } = await at();
    r.key("2");
    r.key("Escape");
    expect(r.top()).toBe("pause");
    r.h.call("back");
    expect([r.screen(), r.shown()]).toEqual([HOME, "4"]);
  });

  it("an answer the engine refuses opens Home again with its picks, asking nothing new", async () => {
    const { r } = await at();
    const asks = r.asks().length;
    r.keys("1");
    r.key("Enter");
    await r.take({ t: "answerError", code: "x", message: "y" });
    expect([r.screen(), r.shown(), threeKeys(r).length, r.asks().length]).toEqual([HOME, "4", 3, asks]);
  });
});

describe("a pick on the calling screen", () => {
  it("shown, its own formation and call go on the board; All calls shows the field", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    const picks = r.h.call<{ homePicks: { call: { formation: string; call: string } }[] }>("menuExtra", r.game()).homePicks;
    const still = vi.fn();
    const layout = layoutFor(1280, 720, TEMPLATES.field);
    Object.assign(r.h.app, { animator: { still, restoreLast: vi.fn(), layout }, layoutNow: layout, previewKey: "", previewFrame: null });
    const board = (): unknown[] => {
      (App.prototype as unknown as { updatePreview(this: unknown): void }).updatePreview.call(r.h.app);
      const key = r.h.app["previewKey"] as unknown as string;
      return key === "" ? [] : (JSON.parse(key) as unknown[]).slice(1, 3);
    };
    expect(board()).toEqual([]);
    for (const [i, p] of picks.entries()) {
      r.key(String(i + 1));
      expect(board()).toEqual([p.call.formation, p.call.call]);
    }
    expect(still).toHaveBeenCalled();
  });

  it("on a phone, the strip's Menu button is Esc, and the line is under the rows", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    installFakeDom(375, 812);
    r.h.app["layoutModeNow"] = "stacked";
    const panel = r.h.call<FakeEl[]>("phoneGamePanel", r.game(), r.game().state);
    const keys = panel.flatMap((e) => [e, ...e.all()]).filter((e) => e.dataset["i"] !== undefined).map((e) => e.dataset["key"]);
    expect(keys.slice(0, 5)).toEqual(["1", "2", "3", "4", "5"]);
    expect(keys).not.toContain("Esc");
    expect(panel.flatMap((e) => [e, ...e.all()]).filter((e) => e.has("home-line"))).toHaveLength(1);
  });

  it.each([
    ["stacked", 375, 812],
    ["short", 750, 360],
  ])("on a phone (%s), the marked tile, its reason, the board and what Enter calls are one pick, by key or held", async (mode, width, height) => {
    const r = await quick(41);
    await r.until(onOffense);
    const picks = r.h.call<{ homePicks: { key: string; title: string; reason: string; path: string[]; call: { formation: string; call: string } }[] }>("menuExtra", r.game()).homePicks;
    expect(picks).toHaveLength(3);
    installFakeDom(width, height);
    const layout = layoutFor(1280, 720, TEMPLATES.field);
    Object.assign(r.h.app, { layoutModeNow: mode, animator: { still: vi.fn(), restoreLast: vi.fn(), layout }, layoutNow: layout, previewKey: "", previewFrame: null });
    const panel = (): FakeEl[] => r.h.call<FakeEl[]>("phoneGamePanel", r.game(), r.game().state).flatMap((e) => [e, ...e.all()]);
    const tilesOf = (all: FakeEl[]): FakeEl[] => all.filter((e) => e.dataset["i"] !== undefined);
    const now = (): unknown => {
      const all = panel();
      const note = all.find((e) => e.dataset["note"] === String(r.h.app["highlight"]));
      (App.prototype as unknown as { updatePreview(this: unknown): void }).updatePreview.call(r.h.app);
      const board = r.h.app["previewKey"] as unknown as string;
      return { marked: tilesOf(all).filter((e) => e.has("hl")).map((e) => e.dataset["key"]), line: all.find((e) => e.has("home-line"))?.textContent, note: note?.textContent, board: board === "" ? [] : (JSON.parse(board) as unknown[]).slice(1, 3) };
    };
    // Every tile has its row's own place in the list the highlight goes by.
    for (const t of tilesOf(panel())) expect(r.rows()[Number(t.dataset["i"])]?.key).toBe(t.dataset["key"]);
    expect(tilesOf(panel()).filter((e) => e.has("hl")).map((e) => e.dataset["key"])).toEqual(["4"]);
    const want = (p: (typeof picks)[number]): unknown => ({ marked: [p.key], line: p.reason, note: expect.stringContaining(p.title) as string, board: [p.call.formation, p.call.call] });
    for (const p of picks) {
      r.key(p.key);
      expect(now()).toEqual(want(p));
    }
    Object.assign(r.h.app, { touchHintSeen: true });
    for (const p of picks) {
      const tile = tilesOf(panel()).find((e) => e.dataset["key"] === p.key) as FakeEl;
      r.h.call("holdTile", tile);
      expect(r.shown()).toBe(p.key);
      expect(now()).toEqual(want(p));
    }
    const n = r.answers().length;
    r.key("Enter");
    expect(r.answers().slice(n)).toEqual([picks[2]?.path]);
  });
});

describe("FS-9: what is asked, and when", () => {
  it("over a game: one ask for each request with advice, none for the rest", async () => {
    const r = await quick(seedWith((q) => q.kind === "try", (q) => q.kind === "continue", (q) => q.kind === "kickoff"));
    const [want, kinds] = [[] as number[], new Set<string>()];
    let last = -1;
    await r.until((q) => {
      if (q.seq !== last) {
        last = q.seq;
        kinds.add(q.kind);
        const timeout = q.kind === "continue" && q.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
        if (["offenseCall", "defenseCall", "try"].includes(q.kind) || timeout) want.push(q.seq);
        expect(r.screen() === HOME).toBe(q.kind === "offenseCall" || q.kind === "defenseCall");
      }
      return kinds.has("try") && kinds.has("continue") && kinds.has("kickoff") && want.length > 60;
    });
    expect(r.asks()).toEqual(want);
    expect(adviceWarnings()).toEqual([]);
  });

  it("the try shows today's rows, and Home after Go for two", async () => {
    const r = await quick(seedWith((q) => q.kind === "try"));
    await r.until((q) => q.kind === "try");
    expect(r.screen()).toBe("offense.try");
    const n = r.answers().length;
    r.key("2");
    expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", 3]);
    r.key("1");
    r.key("Enter");
    expect(r.answers().slice(n)[0]?.slice(0, 2)).toEqual(["goForTwo", "formation"]);
  });

  it("not while Auto has the defense; taking over brings Home and a fresh ask", async () => {
    const r = await quick(41, true, { defense: "auto" });
    for (let i = 0; i < 400 && (r.h.app["game"] as unknown as { run?: { waiting: unknown } | null }).run?.waiting == null; i++) {
      if (r.game().menu !== null) {
        r.h.call("sendAnswer", r.game(), scriptedAnswer(r.request, 1));
        r.game().menu = null;
      }
      await r.reply();
    }
    expect(r.request.kind).toBe("defenseCall");
    expect(r.asks()).not.toContain(r.request.seq);
    r.key("a");
    await r.reply();
    expect([r.screen(), r.shown(), threeKeys(r).length]).toEqual([HOME, "4", 3]);
    expect(r.asks().filter((s) => s === r.request.seq)).toHaveLength(1);
    // Auto again, and back: asked afresh.
    r.key("a");
    r.key("a");
    await r.reply();
    expect([r.screen(), threeKeys(r).length, r.asks().filter((s) => s === r.request.seq).length]).toEqual([HOME, 3, 2]);
  });

  it("not on a dead ball that auto-advance continues", async () => {
    const canStop = (q: DecisionRequest): boolean => q.kind === "continue" && q.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
    const seed = seedWith((q) => canStop(q) && q.kind === "continue" && q.about.what === "theyLineUp" && q.about.call === "punt");
    for (const autoAdvance of ["off", "all"] as const) {
      const r = await quick(seed, true, { autoAdvance });
      const seen = new Map<number, DecisionRequest>();
      const onStep = r.take.bind(r);
      r.take = async (m) => {
        if (isStep(m) && m.request !== null) seen.set(m.request.seq, m.request);
        await onStep(m);
      };
      await r.until((q) => q.seq > 120).catch((e: Error) => expect(e.message).toBe("the game ended first"));
      const stops = [...seen.values()].filter(canStop).map((q) => q.seq);
      const skipped = stops.filter((s) => !r.scripted.has(s) && s !== r.request.seq);
      expect(stops.length).toBeGreaterThan(0);
      expect(skipped.length > 0).toBe(autoAdvance === "all");
      for (const s of stops) expect(r.asks().includes(s), `request ${s}`).toBe(!skipped.includes(s));
    }
  });
});

describe("FS-13: quick play and a franchise both open", () => {
  it("a reply for the other game with the same seq is dropped", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    const quickGame = r.game();
    const { seq } = r.request;
    const advice = w.recommend(seq) as Recommendation;
    // The franchise's game takes the screen with a request of the same seq, before either reply.
    const step = { matchup: { ...quickGame.matchup, seed: 77 }, human: "home", events: [], request: r.request, state: quickGame.state, save: null, resumed: true, franchise: "w1" };
    await r.h.call<Promise<void>>("onStep", step);
    expect(r.asks().slice(-2)).toEqual([seq, seq]);
    await r.take({ t: "recommendation", seq, recommendation: advice });
    expect([r.line(), threeKeys(r).length]).toEqual([PICKS_COMING, 0]);
    await r.take({ t: "recommendation", seq, recommendation: advice });
    expect(threeKeys(r)).toHaveLength(3);
  });
});

describe("FS-14: asking changes nothing", () => {
  it("a whole game called from Home gives the record its answers give with no advice", async () => {
    const r = await quick(45);
    let n = 0;
    for (let i = 0; i < 900 && r.game().request !== null; i++) {
      if (r.top() !== "game") await r.until(() => true);
      if (r.screen() === HOME && n++ % 2 === 0 && threeKeys(r).length > 0) {
        r.key(String((n % threeKeys(r).length) + 1));
        r.key("Enter");
      } else {
        r.h.call("sendAnswer", r.game(), scriptedAnswer(r.request, 2));
        r.game().menu = null;
      }
      await r.reply();
      if (r.game().request === null) break;
    }
    expect(r.game().request).toBeNull();
    expect(n).toBeGreaterThan(50);
    const record = (): string => {
      const g = w.quick();
      return g === null ? "" : JSON.stringify(sessionRecord(g.session, g.setup, g.kit));
    };
    const asked = record();
    w.send({ t: "newGame", leagueSeed: LEAGUE, seed: 45, human: "home" });
    for (const m of r.sent) if (m.t === "answer") w.send({ t: "answer", answer: m.answer });
    expect(asked.length).toBeGreaterThan(1000);
    expect(record() === asked).toBe(true);
    expect(adviceWarnings()).toEqual([]);
  });
});

describe("FS-15: a resumed game", () => {
  it("quick play, saved in the middle of All calls, opens on Home and asks once", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    r.keys("41");
    const { save } = r.h.app["game"] as unknown as { save: unknown };
    const { seq } = r.request;
    const back = app();
    await back.send({ t: "resume", save });
    expect([back.request.seq, back.screen(), back.shown(), back.asks()]).toEqual([seq, HOME, "4", [seq]]);
    expect(threeKeys(back)).toHaveLength(3);
  });

  it("a franchise game opens on Home and asks once", async () => {
    expect(w.franchise({ op: "load", save: franchiseSave }).op).toBe("opened");
    let u = w.franchise({ op: "startUserGame" });
    while (u.op === "userGame" && u.request !== null && !(u.request.seq > 20 && u.request.kind === "offenseCall")) u = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(u.request, 5) });
    if (u.op !== "userGame" || u.request === null) throw new Error(u.op);
    const r = app();
    const view = w.franchise({ op: "seasonView" });
    if (view.op !== "season") throw new Error(view.op);
    // Quick play's rosters stand in for the franchise's: they only decide which sentences may name a player.
    const matchup = { ...r.first.matchup, seed: -1 };
    const fr = (r.h.app as unknown as { fr: Record<string, unknown> }).fr;
    fr["season"] = { play: { game: { id: u.gameId }, human: u.human, resume: true, result: null, matchup }, view: view.view, week: null };
    fr["record"] = { writtenAt: "", save: franchiseSave };
    (r.h.app as unknown as { frSend(q: object, i: string): void }).frSend({ op: "startUserGame" }, "gameStart");
    await r.reply();
    expect([r.request.seq, r.screen(), r.shown(), r.asks()]).toEqual([u.request.seq, HOME, "4", [u.request.seq]]);
    expect(threeKeys(r)).toHaveLength(3);
    const n = r.answers().length;
    r.key("1");
    r.key("Enter");
    expect(r.answers()).toHaveLength(n + 1);
  });
});

describe("the worker's handle", () => {
  it("malformed advice is no advice, with a warning and no error; asking is never Working...", () => {
    const got: FromWorker[] = [];
    const slow: boolean[] = [];
    const worker = { postMessage: vi.fn(), onmessage: null as ((e: { data: unknown }) => void) | null };
    vi.stubGlobal("Worker", function () {
      return worker;
    });
    const c = new SimClient((m) => void got.push(m), (s) => void slow.push(s));
    c.send({ t: "recommend", seq: 9 });
    vi.advanceTimersByTime(5000);
    expect(slow).toEqual([]);
    warn.mockImplementationOnce(() => undefined);
    worker.onmessage?.({ data: { t: "recommendation", seq: 9, recommendation: { plays: 3 } } });
    expect(got).toEqual([{ t: "recommendation", seq: 9, recommendation: null }]);
    expect(warn).toHaveBeenCalledTimes(1);
    // One that names no request: a warning, and nobody's picks change.
    for (const seq of [undefined, null, "9", 1.5, Number.NaN]) {
      warn.mockClear();
      warn.mockImplementationOnce(() => undefined);
      worker.onmessage?.({ data: { t: "recommendation", seq, recommendation: { plays: 3 } } });
      expect([got.length, warn.mock.calls.length]).toEqual([1, 1]);
    }
    // The answer he is waiting for still says so, whatever advice comes meanwhile.
    c.send({ t: "answer", answer: { seq: 9, path: ["sameCall"] } });
    worker.onmessage?.({ data: { t: "recommendation", seq: 9, recommendation: null } });
    vi.advanceTimersByTime(400);
    expect(slow).toEqual([true]);
  });
});
