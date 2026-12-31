// Home on phones, from the text of docs/specs/m3-calling-screen-playbook-and-routes.md ("Home on
// phones", FS-19, FS-20) and docs/specs/m2-phone-layout.md (PH10, PH11), over the real worker module.
// The fake DOM lays nothing out: sizes, scrolling and real touches were checked in Chromium. Here are
// the least sizes in styles.css, what is on the screen, the whole games, and which taps count.

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker, TapRun } from "../src/ui/click";
import { HomeAdvice, NO_PICKS, PICKS_COMING, REPLY_WAIT_MS, type HomePick } from "../src/ui/home";
import { fitCoachLine } from "../src/ui/homePhone";
import { layoutFor } from "../src/ui/layout";
import { current, HOME, type MenuState, type Row } from "../src/ui/menu";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  installBrowser();
});
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Mode = "stacked" | "short";
const SIZE: Readonly<Record<Mode, readonly [number, number]>> = { stacked: [375, 548], short: [750, 360] };

/** The App in a phone layout, played by taps on what it draws or by keys. */
class Phone {
  readonly sent: ToWorker[] = [];
  private held: ToWorker[] = [];
  hold = false;
  constructor(
    readonly h: AppHarness,
    readonly mode: Mode,
    on = true,
  ) {
    const layout = layoutFor(1280, 720, TEMPLATES.field);
    Object.assign(h.app, drawingStubs({ animated: [], said: [], now: () => this.game(), hold: () => null }), {
      ui: ready.ui,
      game: null,
      home: new HomeAdvice(on),
      layoutModeNow: mode,
      phoneGeo: mode === "stacked" ? { width: 375, height: 548, bandBottom: 56, stripBottom: 100, s: 6.8 } : null,
      shortGeo: mode === "short" ? { height: 360, side: { left: 422, width: 320 }, bandBottom: 56, stripBottom: 100 } : null,
      layoutNow: layout,
      inputMode: "touch",
      touchHintSeen: true,
      taps: new TapRun(),
      clicks: new ClickPicker(),
      motion: MOTION,
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void (this.sent.push(m), this.held.push(m))) },
    });
    (h.app["settings"] as unknown as { autoAdvance: string }).autoAdvance = "off";
  }
  game(): GameNow & { menu: MenuState | null } {
    return this.h.app["game"] as unknown as GameNow & { menu: MenuState | null };
  }
  get request(): DecisionRequest {
    return this.game().request as DecisionRequest;
  }
  top(): string {
    return (this.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id ?? "";
  }
  screen(): string {
    const m = this.game().menu;
    return m === null ? "" : current(m);
  }
  answers(): number {
    return this.sent.filter((m) => m.t === "answer").length;
  }
  async start(seed: number): Promise<this> {
    const m: ToWorker = { t: "newGame", leagueSeed: 2026, seed, human: "home" };
    this.held.push(m);
    await this.reply();
    return this;
  }
  /** The worker takes what waits, and the App its replies, until nothing waits (but advice on hold). */
  async reply(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const ms = this.held.filter((m) => !this.hold || m.t !== "recommend");
      if (ms.length === 0) return;
      this.held = this.held.filter((m) => !ms.includes(m));
      for (const m of ms)
        for (const x of w.send(m))
          if (x.t !== "winProbability") {
            this.h.call("onWorker", x);
            await flush();
          }
    }
  }
  /** Everything the calling screen draws now. */
  panel(): FakeEl[] {
    return this.h.call<FakeEl[]>("phoneGamePanel", this.game(), this.game().state).flatMap((e) => [e, ...e.all()]);
  }
  tiles(): FakeEl[] {
    return this.panel().filter((e) => e.has("row") && e.dataset["key"] !== undefined);
  }
  tile(key: string): FakeEl {
    const t = this.tiles().find((e) => e.dataset["key"] === key);
    if (t === undefined) throw new Error(`no tile ${key} on ${this.screen()}`);
    return t;
  }
  /** A finger on this element for a moment, at these times and this place. */
  tap(el: FakeEl | null, at = performance.now(), x = 100, y = 400): void {
    const app = this.h.app as unknown as { rowKeyAt: (e: unknown) => string | null; tileAt: (e: unknown) => FakeEl | null };
    app.rowKeyAt = () => el?.dataset["key"] ?? null;
    app.tileAt = () => el;
    const e = (type: string, timeStamp: number): unknown => ({ type, timeStamp, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, detail: 1, clientX: x, clientY: y, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault: () => undefined, stopPropagation: () => undefined });
    if (this.h.call<boolean>("tapDown", e("pointerdown", at)) === false) this.h.call("rowDown", e("pointerdown", at));
    if (this.h.call<boolean>("tapUp", e("pointerup", at + 40)) === false) this.h.call("rowUp", e("pointerup", at + 40));
  }
  key(k: string): void {
    this.h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  }
  picks(): readonly HomePick[] {
    return this.h.call<{ homePicks?: readonly HomePick[] }>("menuExtra", this.game()).homePicks ?? [];
  }
  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }
  /** The key of the row on the way of the scripted answer, on the engine screens. */
  nextKey(path: readonly string[]): string {
    const m = this.game().menu as MenuState;
    const row = this.rows().find((r) => r.option === path[m.picks.length]);
    if (row === undefined) throw new Error(`no row for ${path.join(" ")} on ${this.screen()}`);
    return row.key;
  }
  async until(stop: (r: DecisionRequest) => boolean): Promise<this> {
    for (let i = 0; i < 900; i++) {
      this.leave();
      await flush();
      const g = this.game();
      if (g.request === null) throw new Error("the game ended first");
      if (g.menu !== null && stop(g.request)) return this;
      this.h.call("sendAnswer", g, scriptedAnswer(g.request, 1));
      g.menu = null;
      await this.reply();
    }
    throw new Error("no such request");
  }
  /** Off halftime and the like, as the scripted human does. */
  leave(): void {
    const stack = this.h.app["stack"] as unknown as { id: string; done?: () => void }[];
    if (this.top() !== "game") stack.pop()?.done?.();
  }
}

const quick = (seed: number, mode: Mode = "stacked", on = true): Promise<Phone> => {
  installFakeDom(...SIZE[mode]);
  const step = w.send({ t: "newGame", leagueSeed: 2026, seed: 1, human: "home" }).find(isStep) as Step;
  return new Phone(appHarness({ matchup: step.matchup, human: "home", settings: { defense: "played" } }), mode, on).start(seed);
};
const onOffense = (r: DecisionRequest): boolean => r.kind === "offenseCall" && r.seq > 4;
const rule = (selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  return css.slice(at, css.indexOf("}", at));
};

describe("FS-19: the least sizes", () => {
  it("a tile of Home is at least 48 px tall, and no fit step takes it lower", () => {
    expect(rule("html.layout-stacked .rows.tiles > .row")).toContain("min-height: 48px");
    const home = [...css.matchAll(/([^{}]*home-tiles[^{}]*)\{([^}]*)\}/g)];
    expect(home.length).toBeGreaterThan(0);
    for (const [, , body] of home) for (const [, px] of (body as string).matchAll(/min-height: (?:max\()?(\d+)px/g)) expect(Number(px)).toBeGreaterThanOrEqual(48);
  });

  it("the Why button, the sheet's tabs and its Close are at least 44 px each way", () => {
    for (const s of ["html.layout-stacked .home-ask", "html.layout-stacked .why-close", "html.layout-stacked .why-sheet .tab"]) {
      expect(rule(s), s).toMatch(/min-height: 44px/);
      expect(rule(s), s).toMatch(/min-width: 44px/);
    }
  });

  it.each(["stacked", "short"] as const)("PH11 and the 48 px (%s): Home's tiles never take the reach step", async (mode) => {
    const r = await quick(41, mode);
    await r.until(onOffense);
    const grid = r.panel().find((e) => e.has("tiles")) as FakeEl;
    expect(grid.has("home-tiles")).toBe(true);
    const all = await quick(41, mode);
    await all.until(onOffense);
    all.tap(all.tile("4"));
    expect(all.panel().find((e) => e.has("tiles"))?.has("home-tiles")).toBe(false);
  });
});

describe("Home on phones", () => {
  it("three picks, All calls, Same call and Timeout, in that order; two lines on a pick; Why in the breadcrumb's line", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    expect(r.tiles().map((e) => e.dataset["key"])).toEqual(["1", "2", "3", "4", "5", "T"]);
    for (const p of r.picks()) {
      const t = r.tile(p.key);
      expect(t.all().find((e) => e.has("label"))?.textContent).toBe(p.title);
      expect(t.all().find((e) => e.has("tile-sub"))?.textContent).toBe([p.sub, p.confidence].filter((x) => x !== "").join(". "));
    }
    const top = r.panel().find((e) => e.has("home-top")) as FakeEl;
    expect(top.all().some((e) => e.has("home-ask"))).toBe(true);
    expect(top.all().some((e) => e.has("crumbs"))).toBe(true);
  });

  it("the picks' places are there from the start: waiting, none, and fewer than three", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    const kids = (): string[] => (r.panel().find((e) => e.has("tiles")) as FakeEl).all().filter((e) => e.has("home-slot") || e.dataset["key"] !== undefined).map((e) => e.dataset["key"] ?? "slot");
    const said = (): string | undefined => r.panel().find((e) => e.has("home-none"))?.textContent;
    expect([kids(), said()]).toEqual([["slot", "slot", "slot", "4", "5", "T"], PICKS_COMING]);
    vi.advanceTimersByTime(REPLY_WAIT_MS + 1);
    expect([kids(), said()]).toEqual([["slot", "slot", "slot", "4", "5", "T"], NO_PICKS]);
    expect(r.panel().some((e) => e.has("home-ask"))).toBe(false);
    r.hold = false;
    await r.reply();
    expect([kids(), said()]).toEqual([["1", "2", "3", "4", "5", "T"], undefined]);
  });

  it("the note line has pick 1's reason at rest and the held tile's while held", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    const [one, two] = r.picks() as [HomePick, HomePick];
    const before = r.answers();
    r.h.panel.replaceChildren(...r.h.call<FakeEl[]>("phoneGamePanel", r.game(), r.game().state));
    r.h.call("renderNoteLine", r.h.panel);
    const shown = (): FakeEl | null => r.h.panel.querySelector(".note-line .note-cand.on");
    expect(shown()?.dataset["note"]).toBe("rest");
    expect(shown()?.textContent).toContain(one.reason);
    const tile2 = r.h.panel.querySelector('button[data-key="2"]') as FakeEl;
    r.h.call("holdTile", tile2);
    r.h.call("renderNoteLine", r.h.panel);
    const i = String(r.rows().findIndex((x) => x.key === "2"));
    expect(shown()?.dataset["note"]).toBe(i);
    expect(shown()?.textContent).toBe(two.reason);
    r.h.call("releaseTile");
    r.h.call("renderNoteLine", r.h.panel);
    expect(shown()?.dataset["note"]).toBe("rest");
    expect(shown()?.textContent).toContain(one.reason);
    expect(r.answers()).toBe(before);
  });

  it("the coordinator's line stays one line: a long name drops the rating, then the line isn't drawn, and it is still read", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    const who = r.panel().find((e) => e.has("home-who")) as FakeEl;
    const coach = who.all().find((e) => e.has("home-coach")) as FakeEl;
    const words = coach.textContent;
    const rated = coach.all().find((e) => e.has("home-judged")) as FakeEl;
    expect(words).toMatch(/, Play calling \d+$/);
    expect(words.endsWith(rated.textContent)).toBe(true);
    let room = 0;
    Object.defineProperty(who, "clientWidth", { get: () => room });
    Object.defineProperty(coach, "scrollWidth", { get: () => (coach.has("short") ? 150 : 270) });
    for (const [width, classes] of [[280, []], [200, ["short"]], [120, ["short", "bare"]], [280, []]] as const) {
      room = width;
      fitCoachLine(who as unknown as HTMLElement);
      expect(["measuring", "short", "bare"].filter((c) => coach.has(c)), `${width} px`).toEqual(classes);
      expect(coach.textContent).toBe(words);
    }
    expect(rule("html.layout-stacked .home-coach.bare")).toContain("clip-path: inset(50%)");
  });

  it("Home off: none of it", async () => {
    const r = await quick(41, "stacked", false);
    await r.until(onOffense);
    expect(r.panel().filter((e) => (e.className ?? "").split(" ").some((c) => c.startsWith("home-") || c === "pick-note"))).toEqual([]);
  });
});

describe("FS-20: whole games", () => {
  /** Plays to the final whistle; `call` acts once on what shows. */
  async function play(r: Phone, call: (n: number) => void): Promise<number> {
    let n = 0;
    for (let i = 0; i < 6000; i++) {
      if (r.game().request === null) return n;
      if (r.top() !== "game") r.leave();
      vi.advanceTimersByTime(1500);
      await flush();
      if (r.game().menu === null) continue;
      const was = r.answers();
      call(i);
      if (r.answers() > was) {
        n++;
        r.game().menu = null;
        await r.reply();
      }
    }
    throw new Error(`stuck on ${r.screen()}`);
  }
  const seen = { home: 0, all: 0, why: 0 };
  beforeEach(() => Object.assign(seen, { home: 0, all: 0, why: 0 }));

  it.each(["stacked", "short"] as const)("a game of taps only (%s), kickoff to final, through Home, All calls and Why", async (mode) => {
    const r = await quick(45, mode);
    const key = vi.fn();
    r.h.app["onKey"] = key as never;
    const n = await play(r, (i) => {
      const path = scriptedAnswer(r.request, 1).path;
      const home = r.screen() === HOME;
      if (home && i % 3 === 0 && r.picks().length > 0) {
        seen.why++;
        r.h.call("openWhy");
        const why = (): FakeEl => (r.h.app["why"] as unknown as { el: FakeEl }).el;
        const tabs = why().all().filter((e) => e.has("tab"));
        tabs.at(-1)?.fire("click", { detail: 1 });
        const was = r.answers();
        r.tap(null);
        why().all().find((e) => e.has("why-close"))?.fire("click", { detail: 1, clientX: 0, clientY: 0 });
        expect([r.h.app["why"], r.answers()]).toEqual([null, was]);
        vi.advanceTimersByTime(1500);
      }
      if (home && i % 2 === 0 && r.picks().length > 0) {
        seen.home++;
        r.tap(r.tile(String((i % r.picks().length) + 1)));
      } else if (home) {
        seen.all++;
        r.tap(r.tile("4"));
      } else r.tap(r.tile(r.nextKey(path)));
    });
    expect(n).toBeGreaterThan(80);
    expect(Math.min(seen.home, seen.all, seen.why)).toBeGreaterThan(5);
    expect(key).not.toHaveBeenCalled();
  });

  it("a game of keys only, on the phone's screens", async () => {
    const r = await quick(45);
    const n = await play(r, (i) => {
      const path = scriptedAnswer(r.request, 1).path;
      const home = r.screen() === HOME;
      if (home && i % 3 === 0 && r.picks().length > 0) {
        seen.why++;
        for (const k of ["w", "2", "Escape"]) r.key(k);
        expect(r.h.app["why"]).toBeNull();
      }
      if (home && i % 2 === 0 && r.picks().length > 0) {
        seen.home++;
        r.key(String((i % r.picks().length) + 1));
        r.key("Enter");
      } else if (home) {
        seen.all++;
        r.key("4");
      } else {
        const k = r.nextKey(path);
        r.key(k === "Space" ? " " : k);
      }
    });
    expect(n).toBeGreaterThan(80);
    expect(Math.min(seen.home, seen.all, seen.why)).toBeGreaterThan(5);
  });
});

describe("no tap calls anything by accident", () => {
  it("the second tap of a double tap picks nothing on the screen the first one brought, at any gap up to 480 ms", async () => {
    for (const gap of [100, 200, 300, 400, 480]) {
      const r = await quick(41);
      await r.until(onOffense);
      const [n, t] = [r.answers(), 10_000];
      r.tap(r.tile("4"), t);
      const all = r.game().menu;
      r.tap(r.tile("4"), t + 40 + gap);
      expect([r.game().menu === all, r.answers()], `${gap} ms`).toEqual([true, n]);
      // A tap of its own works, and so does one elsewhere on the screen.
      r.tap(r.tile("4"), t + 2000);
      expect(r.answers()).toBe(n + 1);
    }
  });

  it("two quick taps in two places are two picks", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    const n = r.answers();
    r.tap(r.tile("4"), 5000, 100, 400);
    r.tap(r.tile("4"), 5240, 300, 480);
    expect(r.answers()).toBe(n + 1);
  });

  it("a tap that lands as the picks arrive calls nothing", async () => {
    const r = await quick(41);
    r.hold = true;
    await r.until(onOffense);
    const n = r.answers();
    // The first of two taps is on the empty place; the pick comes under the second.
    r.tap(null, performance.now());
    vi.advanceTimersByTime(100);
    r.hold = false;
    await r.reply();
    vi.advanceTimersByTime(300);
    r.tap(r.tile("1"));
    // Or one tap alone, just after they came.
    const alone = await quick(41);
    alone.hold = true;
    await alone.until(onOffense);
    alone.hold = false;
    await alone.reply();
    vi.advanceTimersByTime(120);
    const m = alone.answers();
    alone.tap(alone.tile("1"));
    expect([r.answers(), alone.answers()]).toEqual([n, m]);
    vi.advanceTimersByTime(1500);
    alone.tap(alone.tile("1"));
    expect(alone.answers()).toBe(m + 1);
  });

  it("a hold that ends after the screen changed, and a swipe that ends on its tile, call nothing", async () => {
    const r = await quick(41);
    await r.until(onOffense);
    const n = r.answers();
    const at = (type: string, timeStamp: number, clientX: number): unknown => ({ type, timeStamp, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX, clientY: 400, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault: () => undefined, stopPropagation: () => undefined });
    const app = r.h.app as unknown as { rowKeyAt: unknown; tileAt: unknown };
    const press = (x1: number, x2: number, ms: number, between = (): void => undefined): void => {
      const el = r.tile("1");
      app.rowKeyAt = () => "1";
      app.tileAt = () => el;
      const t = performance.now();
      if (!r.h.call<boolean>("tapDown", at("pointerdown", t, x1))) r.h.call("rowDown", at("pointerdown", t, x1));
      between();
      if (!r.h.call<boolean>("tapUp", at("pointerup", t + ms, x2))) r.h.call("rowUp", at("pointerup", t + ms, x2));
    };
    // A fast swipe that starts and ends on the same tile calls nothing.
    press(60, 160, 120);
    expect(r.answers()).toBe(n);
    // A hold whose screen changes before lift calls nothing.
    vi.advanceTimersByTime(1500);
    press(60, 60, 900, () => (r.game().menu = { ...(r.game().menu as MenuState) }));
    expect(r.answers()).toBe(n);
    // A slow slide that stays on its tile calls it on lift, as today.
    vi.advanceTimersByTime(1500);
    press(60, 100, 900);
    expect(r.answers()).toBe(n + 1);
  });

  it("with Home off a tap is as it was", async () => {
    const r = await quick(41, "stacked", false);
    await r.until(onOffense);
    const menu = r.game().menu;
    r.tap(r.tile("1"), 1000);
    r.tap(r.tile("1"), 1140);
    expect(r.game().menu).not.toBe(menu);
    expect((r.game().menu as MenuState).screens.length).toBe(3);
  });
});
