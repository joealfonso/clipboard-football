// Desktop Home as it is built (docs/specs/m3-calling-screen-playbook-and-routes.md, "Home on desktop,
// once for both layouts", the States table, FS-18): the parts, their order and their words, and that
// nothing under the pick area is built differently when picks arrive. The fake DOM lays nothing out,
// so the boxes themselves (4, 5 and T at the same pixels) and Space on a card were checked in a browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { HomeAdvice, NO_PICKS, PICKS_COMING } from "../src/ui/home";
import { homeForm } from "../src/ui/homeDom";
import { current, HOME, type MenuState } from "../src/ui/menu";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { App } from "../src/ui/app";
import { appHarness, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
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
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  let step = w.send({ t: "newGame", leagueSeed: 2026, seed: 601, human: "home" }).find(isStep);
  while (step?.request != null) {
    const { request } = step;
    if (request.kind === "offenseCall" || request.kind === "defenseCall") scenes.push({ step, request, advice: w.recommend(request.seq) as Recommendation });
    step = w.send({ t: "answer", answer: scriptedAnswer(request, 3) }).find(isStep);
  }
  installBrowser();
});
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const has = (r: DecisionRequest, id: string, legal = true): boolean => r.screens[0]?.options.some((o) => o.id === id && o.legal === legal) === true;
const find = (ok: (s: Scene) => boolean): Scene => {
  const s = scenes.find(ok);
  if (s === undefined) throw new Error("no such request in this game");
  return s;
};
const full = (kind: "offenseCall" | "defenseCall"): Scene => find((s) => s.request.kind === kind && has(s.request, "sameCall") && has(s.request, "timeout") && s.advice.plays.length === 3 && s.advice.decision === null);
const cut = (s: Scene, n: number): Recommendation => ({ ...s.advice, plays: s.advice.plays.slice(0, n) });

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  root: FakeEl[] = [];
  constructor(readonly s: Scene, on = true) {
    installFakeDom();
    this.h = appHarness({ matchup: s.step.matchup, human: s.step.human, settings: { defense: "played", autoAdvance: "off" } });
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), {
      ui: ready.ui,
      game: null,
      home: new HomeAdvice(on),
      clicks: new ClickPicker(),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
  }
  async open(): Promise<this> {
    await this.take(this.s.step);
    return this;
  }
  async take(m: FromWorker): Promise<void> {
    this.h.call("onWorker", m);
    await flush();
  }
  async advise(recommendation: Recommendation | null): Promise<this> {
    await this.take({ t: "recommendation", seq: this.s.request.seq, recommendation });
    return this;
  }
  key(k: string): this {
    this.h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return this;
  }
  draw(): this {
    this.root = this.h.call<FakeEl[]>("gamePanel").flatMap((e) => [e, ...e.all()]);
    return this;
  }
  /** The app's own render(), in a window so short that Home's card scrolls (setBoxes). */
  paint(): this {
    const quiet = (): undefined => undefined;
    const rest = ["sheetMotion", "placeOverlays", "stageEnter", "fitPhoneTables", "fitDesktopFaceoffs", "fitSplitRows", "fitSheetRows", "fitBoard", "fitCommands", "fitPhone", "placePhoneField", "updatePreview", "syncScrub", "placeCallingCard", "fitTracker", "placeHighlights", "captureHighlight", "clearStaleLive"];
    const own = { desk: true, wide: false, wpNow: undefined, markCardContent: () => [], scrubFocus: () => null, wpFocused: () => false, fitCallCard: () => setBoxes(this.h.panel) };
    Object.assign(this.h.app, Object.fromEntries(rest.map((n) => [n, quiet])), own, { render: App.prototype["render" as keyof App] });
    (globalThis as unknown as { document: Record<string, unknown> }).document["documentElement"] = new FakeEl("html");
    this.h.call("render");
    this.root = [this.h.panel, ...this.h.panel.all()];
    return this;
  }
  /** The app's own renderStatus(). */
  writeStatus(): void {
    (App.prototype as unknown as { renderStatus(this: unknown): void }).renderStatus.call(this.h.app);
  }
  all(cls: string): FakeEl[] {
    return this.root.filter((e) => e.has(cls));
  }
  one(cls: string): FakeEl {
    const [e, ...more] = this.all(cls);
    if (e === undefined || more.length > 0) throw new Error(`${more.length + (e === undefined ? 0 : 1)} of .${cls}`);
    return e;
  }
  menu(): MenuState {
    return (this.h.app["game"] as unknown as { menu: MenuState }).menu;
  }
}
/** Home's card is 300 px tall and holds 600: 40 of heading, the advice's 200 px box (400 of picks and reason in it), 4 rows of 90. */
function setBoxes(panel: FakeEl): boolean {
  const menu = panel.querySelector(".ov-menu.home");
  const [box, picks, why] = [".home-advice", ".home-picks", ".home-why"].map((x) => menu?.querySelector(x) as FakeEl);
  if (menu === null || box === undefined || picks === undefined || why === undefined) return false;
  const lay = (e: FakeEl, top: () => number, height: number): void => {
    e.getBoundingClientRect = () => ({ left: 0, width: 400, right: 400, top: top(), height, bottom: top() + height });
  };
  Object.assign(menu, { scrollHeight: 600, clientHeight: 300 });
  Object.assign(box, { scrollHeight: 400, clientHeight: 200 });
  const inMenu = (y: number) => (): number => y - menu.scrollTop;
  lay(menu, () => 0, 300);
  lay(box, inMenu(40), 200);
  picks.elements.forEach((e, i) => lay(e, () => inMenu(40 + 90 * i)() - box.scrollTop, 90));
  lay(why, () => inMenu(310)() - box.scrollTop, 130);
  (menu.querySelector(".home-fixed") as FakeEl).elements.forEach((e, i) => lay(e, inMenu(240 + 90 * i), 90));
  return false;
}
const at = async (s: Scene, advice?: Recommendation | null): Promise<Rig> => {
  const r = await new Rig(s).open();
  if (advice !== undefined) await r.advise(advice);
  return r.draw();
};
const shape = (e: FakeEl): unknown => [e.tagName, [...e.attrs], e.elements.length === 0 ? e.textContent : e.elements.map(shape)];

describe.each(["offenseCall", "defenseCall"] as const)("Home on desktop: %s", (kind) => {
  it("three picks: a card each with art, title, where, and confidence in a word; then the reason, 4, 5, T, Menu and the status", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    expect(r.one("home").elements.map((e) => e.classes[0])).toEqual(["home-head", "home-advice", "home-fixed"]);
    const picks = r.h.call<{ label: string }[]>("currentRows").slice(-3).map((x) => x.label);
    const cards = r.one("home-picks").elements;
    expect(cards.map((c) => c.has("play-card"))).toEqual([true, true, true]);
    cards.forEach((c, i) => {
      expect(c.querySelector(".key")?.textContent).toBe(String(i + 1));
      expect((c.querySelector(".play-card-art") as unknown as { innerHTML: string }).innerHTML).toMatch(/^<svg/);
      expect(picks[i]).toContain(c.querySelector(".play-card-label")?.textContent);
      expect(c.querySelector(".home-sub")?.textContent).toMatch(/\w/);
      const word = ["Leans", "Likes it", "Strong pick"][(s.advice.plays[i]?.confidence ?? 0) - 1];
      expect(c.querySelector(".home-conf")?.textContent).toBe(word);
      expect(c.querySelectorAll(".home-square").filter((p) => p.has("on"))).toHaveLength(s.advice.plays[i]?.confidence ?? 0);
      expect(c.getAttribute("aria-label")).toMatch(new RegExp(`^${i + 1}, .+, ${word}$`));
    });
    expect(r.one("home-fixed").elements.map((e) => e.dataset["key"])).toEqual(["4", "5", "T", "Esc"]);
    expect(r.one("home-coach").textContent).toBe(`${s.advice.coach.name}, Play calling ${s.advice.coach.ratings.playCalling}`);
  });

  it("4, 5, T and Menu are built the same whatever arrives, and stay out of the pick area and of .rows (so never .few)", async () => {
    const s = full(kind);
    const waiting = shape((await at(s)).one("home-fixed"));
    for (const advice of [s.advice, cut(s, 2), cut(s, 1), cut(s, 0), null]) {
      const r = await at(s, advice);
      expect(shape(r.one("home-fixed"))).toEqual(waiting);
      expect(r.one("home").all().filter((e) => e.has("rows"))).toEqual([]);
    }
  });

  it("a press on All calls that picks arrive under opens All calls; one that ends on a pick calls nothing", async () => {
    const s = full(kind);
    for (const end of ["4", "1", "2", "3"]) {
      const r = await at(s);
      let under = "4";
      Object.assign(r.h.app, { rowKeyAt: () => under, tileAt: () => null, releaseTile: () => undefined });
      const e = { button: 0, target: r.one("home-fixed"), pointerType: "mouse", preventDefault: () => undefined };
      r.h.call("onRowPointerDown", e);
      await r.advise(s.advice);
      under = end;
      r.h.call("onRowPointerUp", e);
      expect(current(r.menu()) === HOME, `released on ${end}`).toBe(end !== "4");
      expect(r.sent.filter((m) => m.t === "answer")).toEqual([]);
    }
  });

  it("a cursor resting where a pick arrives leaves the highlight on All calls until it moves", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    const card = r.one("home-picks").elements[1] as FakeEl;
    const lit = (): unknown => r.h.call<{ key: string }[]>("currentRows")[r.h.app["highlight"] as unknown as number]?.key;
    card.fire("mouseenter");
    expect(lit()).toBe("4");
  });

  it("picks that arrive leave Home where the player scrolled it, and a key brings its row into view", async () => {
    const r = await at(full(kind));
    r.paint();
    const spots = (): number[] => [r.one("home").scrollTop, r.one("home-advice").scrollTop];
    // It opens with All calls in view, and he scrolls to its foot.
    expect(spots()).toEqual([30, 0]);
    r.one("home").scrollTop = 300;
    await r.advise(r.s.advice);
    r.paint();
    expect(r.all("play-card")).toHaveLength(3);
    expect(spots()).toEqual([300, 0]);
    r.key("3").paint();
    expect(spots()).toEqual([70, 70]);
    r.one("home-advice").scrollTop = 20;
    expect([r.paint(), spots()][1]).toEqual([70, 20]);
    // A key that moves nothing scrolls nothing, at once or on the next redraw.
    r.key("7").paint();
    expect(spots()).toEqual([70, 20]);
  });

  it("focus from Tab or a screen reader brings its row into view as its number does; a mouse press scrolls nothing", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    r.key("1").paint();
    const card = (i: number): FakeEl => r.one("home-picks").elements[i] as FakeEl;
    const spots = (): number[] => [r.one("home").scrollTop, r.one("home-advice").scrollTop];
    const lit = (): unknown => r.h.call<{ key: string }[]>("currentRows")[r.h.app["highlight"] as unknown as number]?.key;
    const from = (n: number): void => void ([r.one("home").scrollTop, r.one("home-advice").scrollTop] = [n, n]);
    from(0);
    r.key("3").paint();
    const byNumber = spots();
    r.key("1").paint();
    from(0);
    const press = { button: 0, target: card(2), pointerType: "mouse", preventDefault: () => undefined };
    Object.assign(r.h.app, { rowKeyAt: () => "3", tileAt: () => null, releaseTile: () => undefined });
    r.h.call("onRowPointerDown", press);
    card(2).fire("focus");
    expect([lit(), spots()]).toEqual(["3", [0, 0]]);
    // The next key ends the press, wherever the button came up.
    r.key("Tab");
    card(0).fire("focus");
    from(0);
    card(2).fire("focus");
    expect([lit(), spots()]).toEqual(["3", byNumber]);
    expect(byNumber).not.toEqual([0, 0]);
  });

  it("focus takes the highlight, the reason and the board with it, and Enter calls the card it is on", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    const boards: unknown[] = [];
    Object.assign(r.h.app, { updatePreview: () => boards.push(r.h.app["highlight"]), placeHighlights: () => undefined });
    r.key("1").draw();
    r.h.panel.replaceChildren(r.one("home"));
    const card = r.one("home-picks").elements[1] as FakeEl;
    card.fire("focus");
    expect(r.h.panel.all().filter((e) => e.has("hl"))).toEqual([card]);
    expect(r.one("home-line").textContent).toBe(card.getAttribute("aria-description"));
    expect(boards).toEqual([r.h.app["highlight"]]);
    r.key("Enter");
    expect(r.sent.filter((m) => m.t === "answer").map((m) => (m as { answer: { path: unknown } }).answer.path)).toEqual([s.advice.plays[1]?.path]);
  });

  it("with Home off, focus on a call menu's row moves nothing", async () => {
    const r = (await new Rig(full(kind), false).open()).draw();
    const second = r.root.find((e) => e.dataset["i"] === "1") as FakeEl;
    second.fire("focus");
    expect(r.h.app["highlight"]).toBe(0);
  });

  it("one, two and no picks, and waiting: empty slots or the words, said once", async () => {
    const s = full(kind);
    for (const n of [1, 2]) {
      const r = await at(s, cut(s, n));
      expect(r.one("home-picks").elements.map((e) => e.classes[0])).toEqual([...Array<string>(n).fill("play-card"), ...Array<string>(3 - n).fill("home-slot")]);
    }
    for (const [advice, words] of [[undefined, PICKS_COMING], [cut(s, 0), NO_PICKS], [null, NO_PICKS]] as const) {
      const r = await at(s, advice);
      expect(r.one("home-none").textContent).toBe(words);
      // The line under it is empty to the eye and to a screen reader.
      expect([r.one("home-say").has("quiet"), r.one("home-say").getAttribute("aria-hidden")]).toEqual([true, "true"]);
    }
  });

  it("no percentage in any state", async () => {
    const s = full(kind);
    for (const advice of [undefined, s.advice, cut(s, 1), null]) {
      const r = await at(s, advice);
      expect(r.one("home").all().flatMap((e) => [e.elements.length === 0 ? e.textContent : "", ...e.attrs.values()]).filter((t) => t.includes("%"))).toEqual([]);
    }
  });

  it("a message covers the reason until the next key, one that goes on too, and adds no row; the reason names its call in a heavier weight", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    r.h.panel.replaceChildren(r.one("home"));
    const status = (): FakeEl => r.one("home-why").querySelector(".status") as FakeEl;
    const tell = (over: object): [string, boolean] => {
      Object.assign(r.h.app, over);
      r.writeStatus();
      return [status().textContent, r.one("home-why").has("told")];
    };
    const rowsOf = (): unknown => r.one("home").elements.map((e) => [e.classes[0], e.elements.length]);
    const rest = rowsOf();
    expect([status().getAttribute("role"), r.one("home-say").querySelectorAll(".status")]).toEqual(["status", []]);
    expect(tell({})).toEqual(["", false]);
    expect(tell({ status: "Animation speed: 2x" })).toEqual(["Animation speed: 2x", true]);
    r.key("2");
    expect(tell({})).toEqual(["", false]);
    expect(tell({ working: true })).toEqual(["Working...", true]);
    r.key("3");
    expect(tell({})).toEqual(["", false]);
    tell({ working: false });
    expect(tell({ working: true })).toEqual(["Working...", true]);
    tell({ working: false });
    expect(rowsOf()).toEqual(rest);
    expect(r.one("home-line").querySelector(".home-call")?.textContent).toBe(r.one("home-picks").elements[0]?.querySelector(".play-card-label")?.textContent);
  });

  it("a save that fails while Home shows is a message there, and from the next Home on a strip of its own", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    const say = (): [string | undefined, string[]] => {
      r.draw().h.panel.replaceChildren(r.one("home"));
      r.writeStatus();
      return [r.one("home-why").querySelector(".status")?.textContent, r.all("home-strip").map((e) => e.textContent)];
    };
    expect(say()).toEqual(["", []]);
    r.h.app["storageWarning"] = "Not saved.";
    expect(say()).toEqual(["Not saved.", []]);
    r.key("1");
    expect(say()).toEqual(["", []]);
    (r.h.app["game"] as { menu: MenuState }).menu = { ...r.menu() };
    expect(say()).toEqual(["", ["Not saved."]]);
  });

  it("the reason line is sized for every line it can show, so moving the highlight changes no height", async () => {
    const s = full(kind);
    const r = await at(s, s.advice);
    const sizes = (): string[] => r.all("home-cand").map((e) => e.textContent);
    const before = sizes();
    for (const k of ["1", "2", "3"]) {
      r.key(k).draw();
      expect(before).toContain(r.one("home-close").textContent + r.one("home-line").textContent);
      expect(sizes()).toEqual(before);
    }
  });

  it("an off Same call gives its reason in the reason line, not in the status line too", async () => {
    const s = find((x) => x.request.kind === kind && has(x.request, "sameCall", false) && x.advice.plays.length === 3);
    const r = await at(s, s.advice);
    const status = (): string[] => r.h.call<{ text: string }[]>("statusParts").map((p) => p.text).filter((t) => /call/i.test(t));
    for (const k of ["5", "Enter"]) {
      r.key(k).draw();
      expect(r.one("home-line").textContent).toMatch(/^Same call.*: .+\.$/);
      expect(r.one("home-say").has("quiet")).toBe(false);
      expect(status()).toEqual([]);
    }
  });
});

describe("Home on desktop: the rest", () => {
  it("a close call leads pick 1's reason only when 1 and 2 are the two that are close", async () => {
    const s = full("offenseCall");
    const lead = (r: Rig): string => r.draw().one("home-close").textContent;
    const near = await at(s, { ...s.advice, closeCall: true });
    expect(lead(near)).toBe("Close call between 1 and 2. ");
    expect([lead(near.key("1")), lead(near.key("2")), lead(near.key("3"))]).toEqual(["Close call between 1 and 2. ", "", ""]);
    expect(lead(await at(s, { ...s.advice, closeCall: false }))).toBe("");
    expect(lead(await at(s, { ...cut(s, 1), closeCall: true }))).toBe("");
    // The first play can't be read, so 1 and 2 on the screen are the second and third.
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const shifted = await at(s, { ...s.advice, closeCall: true, plays: [{ ...s.advice.plays[0], path: ["nothing"] }, ...s.advice.plays.slice(1)] } as Recommendation);
    expect(lead(shifted)).toBe("");
  });

  it("a kick has no diagram, so its screen shows text rows", async () => {
    const s = find((x) => x.advice.decision !== null && x.advice.decision.options.some((o) => o.id !== "go"));
    const r = await at(s, s.advice);
    expect(r.all("play-card")).toEqual([]);
    expect(r.all("home-row").length).toBeGreaterThan(0);
    expect(r.one("home-coach").textContent).toContain(`Game management ${s.advice.coach.ratings.gameManagement}`);
  });

  it("with Home off nothing of it is built", async () => {
    const r = (await new Rig(full("offenseCall"), false).open()).draw();
    expect(r.root.filter((e) => e.classes.some((c) => c.startsWith("home")))).toEqual([]);
    expect(r.one("ov-menu").classes).toEqual(["ov-menu", "sheet"]);
  });

  it("a new window or text size draws the cards again after text rows; an older call screen's rows stay", async () => {
    const s = full("offenseCall");
    const r = await at(s, s.advice);
    Object.assign(r.h.app["root"] as object, { small: { hidden: false, querySelector: () => null } });
    Object.assign(r.h.app, { applyPageScale: () => undefined, applyStage: () => undefined, applyTextSize: () => undefined, placeTopBar: () => undefined, wakeAuto: () => undefined });
    const cards = (): number => r.draw().all("play-card").length;
    const changes = [() => r.h.call("onResize"), () => r.h.call("act", { id: "settings" }, { key: "1", action: "textSize" })];
    for (const change of changes) {
      r.h.app["textRowsFor"] = r.menu();
      expect(cards()).toBe(0);
      change();
      expect(cards()).toBe(3);
    }
    const older = (await new Rig(s, false).open()).menu();
    r.h.app["textRowsFor"] = older;
    for (const change of changes) change();
    expect(r.h.app["textRowsFor"]).toBe(older);
  });

  it("cards or text rows go by the window and the text size: the same call card gives the same form", () => {
    const form = ({ tight, cards }: ReturnType<typeof homeForm>): string => JSON.stringify({ tight, cards });
    const wide = (height: number, text = 1): string => form(homeForm({ height, lines: 2, text, leastArt: 64, stage: "wide" }));
    const desk = (height: number, lines = 2): string => form(homeForm({ height, lines, text: 1, leastArt: 56, stage: "desk" }));
    // The card under its heading at 1200x700, 1280x720, 1280x720 at 125%, 1024x600 and 1024x700.
    expect([wide(380), wide(400)]).toEqual(Array(2).fill('{"tight":false,"cards":true}'));
    expect([wide(416, 1.25), desk(350)]).toEqual(Array(2).fill('{"tight":true,"cards":false}'));
    // As the card gets shorter: its rows go tight first, then the cards give way. More fixed rows count against them.
    const order = Array.from({ length: 200 }, (_, i) => wide(500 - i)).filter((f, i, all) => f !== all[i - 1]);
    expect(order).toEqual(['{"tight":false,"cards":true}', '{"tight":true,"cards":true}', '{"tight":true,"cards":false}']);
    expect([desk(450), desk(450, 4)]).toEqual(['{"tight":false,"cards":true}', '{"tight":true,"cards":false}']);
    // The picks and the measured art have no say in it. The one exception is a snap with a clock line (clockRows, below).
    const source = readFileSync(join(import.meta.dirname, "../src/ui/app.ts"), "utf8");
    const body = (name: string): string => source.split(`private ${name}(`)[1]?.split("\n  }\n")[0] ?? "";
    expect(body("fitHome")).toContain("homeForm(");
    expect(body("fitHome")).not.toContain("artHeight");
    expect(source.split("this.clockRows(")).toHaveLength(2);
    expect(body("clockRows").split("artHeight")[0]).toContain('menu.querySelector(".home-clock") === null) return false;');
  });

  it("a clock line that leaves the art under 48 px makes the snap's picks text rows; it is settled once, until the window or the text size changes", async () => {
    const s = full("offenseCall");
    const timed = { ...s.advice, clock: { action: "timeout", path: ["timeout"], rule: "savesTime", label: "designed", template: "clock.timeout", parts: { share: { type: "share", value: 0.93 } } } } as unknown as Recommendation;
    // The app's own fitHome on a wide window with room for cards, the art as tall as said.
    const fitted = async (advice: Recommendation, art: number): Promise<{ r: Rig; fit: (art: number) => number }> => {
      const r = await at(s, advice);
      Object.assign(globalThis, { getComputedStyle: () => ({ lineHeight: "20px" }) });
      const fit = (px: number): number => {
        r.paint();
        const menu = r.one("home");
        for (const e of r.root) Object.assign(e, { scrollHeight: 0, clientHeight: 0, scrollWidth: 0, clientWidth: 0, offsetHeight: 0 });
        menu.clientHeight = 420;
        Object.assign(r.h.app, { wide: true, rectOf: () => ({ top: 0, bottom: 0, height: 0 }), pageNow: () => ({ height: 700 }), artHeight: () => px, homeStrip: null });
        r.h.call("fitHome", menu, menu, r.menu());
        return r.draw().all("play-card").length;
      };
      fit(art);
      expect(r.one("home-picks").elements).toHaveLength(3);
      return { r, fit };
    };
    const small = await fitted(timed, 47);
    expect(small.r.all("play-card")).toHaveLength(0);
    // Not back to cards on this snap, whatever a new build of the screen would measure.
    small.r.h.app["textRowsFor"] = null;
    expect(small.fit(90)).toBe(0);
    small.r.h.call("retryHomeCards");
    expect(small.fit(48)).toBe(3);
    // Settled as cards, a longer reason doesn't take them away.
    expect(small.fit(20)).toBe(3);
    // Without a clock line the art has no say.
    expect((await fitted(s.advice, 10)).r.all("play-card")).toHaveLength(3);
  });

  it("on a short desk under a clock line, a last row that doesn't fit whole leaves the reason its call's name; the rest stays for a screen reader", async () => {
    const s = full("offenseCall");
    const timed = { ...s.advice, clock: { action: "timeout", path: ["timeout"], rule: "savesTime", label: "designed", template: "clock.timeout", parts: { share: { type: "share", value: 0.93 } } } } as unknown as Recommendation;
    Object.assign(globalThis, { getComputedStyle: () => ({ lineHeight: "20px" }) });
    const brief = async (advice: Recommendation, over: boolean): Promise<boolean> => {
      const r = await at(s, advice);
      r.h.app["textRowsFor"] = r.menu();
      r.paint();
      for (const e of r.root) Object.assign(e, { scrollHeight: 0, clientHeight: 0, scrollWidth: 0, clientWidth: 0, offsetHeight: 0 });
      const [menu, box] = [r.one("home"), r.one("home-advice")];
      Object.assign(box, { scrollHeight: over ? 260 : 200, clientHeight: 200 });
      Object.assign(r.h.app, { rectOf: () => ({ top: 0, bottom: 0, height: 0 }) });
      r.h.call("fitHome", menu, menu, r.menu());
      expect(r.one("home-line").textContent).toBe(r.one("home-line").querySelector(".home-call")?.textContent + (r.one("home-line").querySelector(".home-rest")?.textContent ?? ""));
      return box.has("brief");
    };
    expect([await brief(timed, true), await brief(timed, false), await brief(s.advice, true)]).toEqual([true, false, false]);
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8");
    const hides = css.split("}").find((x) => x.includes(".brief > .home-why .home-rest")) ?? "";
    expect(hides).toContain("clip-path: inset(50%)");
    expect(hides).not.toMatch(/display|visibility/);
  });

  it.each([false, true])("off rows' reasons have their room under today's rows from the start, so writing one moves nothing (Home %s)", async (on) => {
    const s = find((x) => x.request.kind === "offenseCall" && x.request.screens[0]?.options.some((o) => !o.legal) === true);
    const r = await new Rig(s, on).open();
    if (on) r.key("4");
    r.paint();
    const menu = r.one("ov-menu");
    const status = menu.querySelector(".status") as FakeEl;
    // 20 px a line of 20 letters.
    Object.assign(r.h.app, { rectOf: (e: FakeEl) => ({ top: 0, bottom: 0, height: 20 * Math.ceil(e.textContent.length / 20) }) });
    const reasons = r.h.call<{ on: boolean }[]>("currentRows").flatMap((x, i) => (x.on ? [] : [r.h.call<string>("offReason", i)]));
    expect(reasons.length).toBeGreaterThan(0);
    const was = status.textContent;
    r.h.call("reserveStatus", menu);
    expect(status.textContent).toBe(was);
    expect((status.style as unknown as Record<string, string>)["minHeight"]).toBe(`${20 * Math.ceil(Math.max(...reasons.map((x) => x.length)) / 20)}px`);
    // Where a short card has no room to keep, the words lie over its foot, out of the flow.
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8");
    expect(css.split("}").find((x) => x.includes(".status.no-room:not(:empty)"))).toContain("position: absolute");
  });

  it.each([false, true])("over a short card's foot an off row's reason is only read, and any other message lets the pointer through and goes when it comes (Home %s)", async (on) => {
    const s = find((x) => x.request.kind === "offenseCall" && x.request.screens[0]?.options.some((o) => !o.legal) === true);
    const r = await new Rig(s, on).open();
    if (on) r.key("4");
    r.paint();
    const menu = r.one("ov-menu");
    const status = menu.querySelector(".status") as FakeEl;
    status.classList.add("no-room");
    const app = r.h.app as unknown as { highlight: number; status: string };
    // The harness's panel isn't the app's container, so the line is written straight.
    Object.assign(r.h.app, { renderStatus: () => r.h.call("writeStatus", status) });
    const off = r.h.call<{ on: boolean; key: string }[]>("currentRows").findIndex((x) => !x.on);
    const reason = r.h.call<string>("offReason", off);
    // Hovered, then clicked, then left for another row.
    app.highlight = off;
    r.h.call("renderStatus");
    expect(status.textContent).toBe(reason);
    expect(status.classList.contains("quiet")).toBe(true);
    app.status = reason.slice(reason.indexOf(": ") + 2, -1);
    for (const at of [off, 0]) {
      app.highlight = at;
      r.h.call("renderStatus");
      expect(status.classList.contains("quiet")).toBe(true);
    }
    // A message lies over the last row, and goes when the pointer comes to it, not to a row above.
    Object.assign(r.h.app, { rectOf: (e: FakeEl) => (e === status ? { top: 90, bottom: 130 } : e === rows[0] ? { top: 0, bottom: 40 } : { top: 85, bottom: 125 }) });
    const rows = menu.querySelectorAll("button[data-i]") as unknown as FakeEl[];
    app.status = "Defense: Auto.";
    r.h.call("renderStatus");
    expect(status.classList.contains("quiet")).toBe(false);
    r.h.call("uncover", rows[0]);
    expect(status.textContent).toBe("Defense: Auto.");
    r.h.call("uncover", rows.at(-1));
    expect(app.status).toBe("");
    expect(status.textContent).toBe("");
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8").split("}");
    expect(css.find((x) => x.includes(".status.no-room:not(:empty)"))).toContain("pointer-events: none");
    expect(css.find((x) => x.includes(".status.no-room.quiet:not(:empty)"))).toContain("clip-path: inset(50%)");
  });

  it("where the reason has one line, a longer message grows up over the last pick, which still takes the pointer and clears it", async () => {
    const r = await new Rig(full("offenseCall")).open();
    await r.advise(full("offenseCall").advice);
    r.paint();
    const menu = r.one("ov-menu");
    r.one("home-advice").classList.add("brief");
    const status = menu.querySelector(".status") as FakeEl;
    const rows = menu.querySelectorAll("button[data-i]") as unknown as FakeEl[];
    const app = r.h.app as unknown as { status: string };
    Object.assign(r.h.app, { rectOf: (e: FakeEl) => (e === status ? { top: 90, bottom: 130 } : e === rows[2] ? { top: 60, bottom: 100 } : e === rows[1] ? { top: 0, bottom: 60 } : { top: 130, bottom: 160 }) });
    app.status = "The coach couldn't make this call. Make it yourself.";
    status.textContent = app.status;
    for (const clear of [rows[1], rows[3]]) {
      r.h.call("uncover", clear);
      expect(app.status).not.toBe("");
    }
    r.h.call("uncover", rows[2]);
    expect(app.status).toBe("");
    const rule = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8").split("}").find((x) => x.includes(".brief > .home-why > .status {"));
    expect(rule).toContain("inset: auto 0 0");
    expect(rule).toContain("pointer-events: none");
  });

  it("a tall wide panel stacks the cards, by its own height alone; a desk card never does", () => {
    const stacked = (height: number, text = 1, stage: "wide" | "desk" = "wide"): boolean => homeForm({ height, lines: 2, text, leastArt: 64, stage }).stacked;
    // Under the heading at 1280x720, 1440x900 and 1920x1080, then 1440x900 at 125%.
    expect([stacked(400), stacked(564), stacked(720, 1.15), stacked(586, 1.25)]).toEqual([false, true, true, false]);
    expect([stacked(501), stacked(502), stacked(900, 1, "desk")]).toEqual([false, true, false]);
  });

  it("a narrow heading hides the rating whole, never its label alone, then the name, and neither from a screen reader", async () => {
    const s = full("offenseCall");
    const r = await at(s, s.advice);
    expect(r.one("home-judged").textContent).toBe(`, Play calling ${s.advice.coach.ratings.playCalling}`);
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8");
    const hides = css.split("}").find((x) => x.includes(".home-head.short .home-judged")) ?? "";
    expect(hides).toContain(".home-head.bare > .home-coach");
    expect(hides).toContain("clip-path: inset(50%)");
    expect(hides).not.toMatch(/display|visibility/);
  });

  it("its rules touch nothing outside .ov-menu.home, and cut no text with an ellipsis", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8").split("---- Home */")[1]?.split("/* ------")[0] ?? "";
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[^]*?\*\//, "").match(/[^{}]+(?=\{)/g) ?? [];
    expect(selectors.length).toBeGreaterThan(40);
    // The home team's half of the face-off band is .fo-half.home, so .home alone is not the card's; only homeDom.ts makes a .home- part, a .pick- note or room, and .advice-under, and only the card with that place is .held.
    expect(selectors.flatMap((x) => x.split(/,\s*\n/)).filter((x) => !/\.ov-menu\.home(?![-\w])|\.home-[a-z]|\.pick-(?:note|room)|\.advice-under|\.ov-menu\.held/.test(x) || /(?<!\.ov-menu)\.home(?![-\w])/.test(x))).toEqual([]);
    expect(css).not.toMatch(/ellipsis|line-clamp/);
  });
});
