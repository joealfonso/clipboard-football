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
import { current, HOME, type MenuState } from "../src/ui/menu";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, installFakeDom, type AppHarness, type FakeEl } from "./fake-dom";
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
    expect(r.one("home").elements.map((e) => e.classes[0])).toEqual(["home-head", "home-advice", "home-fixed", "status"]);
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
      expect(c.querySelectorAll(".pip").filter((p) => p.has("on"))).toHaveLength(s.advice.plays[i]?.confidence ?? 0);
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

  it("its rules touch nothing outside .home, and cut no text with an ellipsis", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/game-day.css"), "utf8").split("---- Home */")[1]?.split("/* ------")[0] ?? "";
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[^]*?\*\//, "").match(/[^{}]+(?=\{)/g) ?? [];
    expect(selectors.length).toBeGreaterThan(40);
    expect(selectors.flatMap((x) => x.split(/,\s*\n/)).filter((x) => !/\.home|\.ov-menu\.home/.test(x))).toEqual([]);
    expect(css).not.toMatch(/ellipsis|line-clamp/);
  });
});
