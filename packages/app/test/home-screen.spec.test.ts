// Desktop Home as it is drawn, from the text of docs/specs/m3-calling-screen-playbook-and-routes.md
// ("Home on desktop, once for both layouts", FS2, FS6, FS7 and "States"), over every call and try of
// three games with the coordinators' real advice. The fake DOM lays nothing out: boxes, scrolling, cut
// text and the fit order were checked in Chromium with a script that isn't in the repo.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { HomeAdvice } from "../src/ui/home";
import type { Row } from "../src/ui/menu";
import { GENDERED } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, appLabels, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Play = Recommendation["plays"][number];
interface Scene {
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly advice: Recommendation;
}

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
let labels: Record<string, string>;
const steps: Step[] = [];
const scenes: Scene[] = [];
const CALLS: readonly DecisionRequest["kind"][] = ["offenseCall", "defenseCall", "try"];
const warn = vi.spyOn(console, "warn");

beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  labels = appLabels();
  for (let seed = 801; seed < 804 || (seed < 825 && !steps.some((s) => s.request?.kind === "try")); seed++) {
    let step = w.send({ t: "newGame", leagueSeed: 2026, seed, human: seed % 2 === 0 ? "home" : "away" }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      steps.push(step);
      if (CALLS.includes(request.kind)) scenes.push({ step, request, advice: w.recommend(request.seq) as Recommendation });
      step = w.send({ t: "answer", answer: scriptedAnswer(request, 6) }).find(isStep);
    }
  }
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockReset().mockImplementation(() => undefined);
});
afterEach(() => void vi.useRealTimers());

const option = (r: DecisionRequest, id: string): { legal: boolean } | undefined => r.screens[0]?.options.find((o) => o.id === id);
const find = (ok: (s: Scene) => boolean): Scene => {
  const s = scenes.find(ok);
  if (s === undefined) throw new Error("no such request in these games");
  return s;
};
const threePlays = (s: Scene): boolean => s.advice.plays.length === 3 && s.advice.decision === null;
const full = (kind: "offenseCall" | "defenseCall"): Scene => find((s) => s.request.kind === kind && threePlays(s) && option(s.request, "sameCall")?.legal === true && option(s.request, "timeout")?.legal === true);

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  constructor(
    readonly step: Step,
    home: HomeAdvice | undefined,
  ) {
    installFakeDom();
    this.h = appHarness({ matchup: step.matchup, human: step.human, settings: { defense: "played", autoAdvance: "off" } });
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), {
      ui: ready.ui,
      game: null,
      home,
      clicks: new ClickPicker(),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
  }
  async take(m: FromWorker): Promise<this> {
    this.h.call("onWorker", m);
    await flush();
    return this;
  }
  key(...ks: string[]): this {
    for (const k of ks) this.h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return this;
  }
  panel(): FakeEl[] {
    return this.h.call<FakeEl[]>("gamePanel");
  }
  home(): FakeEl {
    const found = this.panel().flatMap((e) => [e, ...e.all()]).filter((e) => e.has("home"));
    if (found.length !== 1) throw new Error(`${found.length} Homes on the panel`);
    return found[0] as FakeEl;
  }
  buttons(): FakeEl[] {
    return this.home().all().filter((e) => e.tagName === "button");
  }
  button(k: string): FakeEl {
    return this.buttons().find((b) => b.dataset["key"] === k) as FakeEl;
  }
  shown(): string | undefined {
    return this.h.call<Row[]>("currentRows")[this.h.app["highlight"] as unknown as number]?.key;
  }
  /** Moves the highlight to a row the way a player without its key would. */
  go(k: string): this {
    for (let i = 0; i < 8 && this.shown() !== k; i++) this.key("ArrowRight");
    expect(this.shown()).toBe(k);
    return this;
  }
  answers(): (readonly string[])[] {
    return this.sent.flatMap((m) => (m.t === "answer" ? [m.answer.path] : []));
  }
  /** What the reason line says to the eye: hidden sizers and a hidden line are left out. */
  reason(): string {
    const say = this.home().querySelector(".home-say") as FakeEl;
    return say.getAttribute("aria-hidden") === "true" ? "" : say.textContent.trim();
  }
  /** Everything a player or a screen reader gets, hidden parts too. */
  words(): string[] {
    return this.home().all().flatMap((e) => [...(e.elements.length === 0 ? [e.textContent] : []), e.getAttribute("aria-label") ?? "", e.getAttribute("aria-description") ?? "", e.getAttribute("title") ?? ""]).filter((t) => t !== "");
  }
}

/** Home for this request, after Go for two on a try. `advice` undefined: still waiting. */
async function home(s: Scene, advice?: Recommendation | null): Promise<Rig> {
  const r = await new Rig(s.step, new HomeAdvice(true)).take(s.step);
  if (s.request.kind === "try") r.key("2");
  if (advice !== undefined) await r.take({ t: "recommendation", seq: s.request.seq, recommendation: advice });
  return r;
}
const cut = (s: Scene, n: number): Recommendation => ({ ...s.advice, plays: s.advice.plays.slice(0, n) });
const WORD = { 1: "Leans", 2: "Likes it", 3: "Strong pick" } as const;
const JUDGE = { playCalling: "Play calling", scouting: "Scouting", gameManagement: "Game management" } as const;

/** What Home should write for an option: its play over its formation or package (Home on desktop, 3), or the choice on fourth down (FS4). */
function wanted(s: Scene): { title: string; sub: string; o: Play }[] {
  const play = ({ call }: Play): { title: string; sub: string } =>
    call.side === "offense"
      ? { title: labels[call.twoPointPlay ?? call.call] as string, sub: call.formation === undefined ? "" : (labels[call.formation] as string) }
      : { title: labels[call.call] as string, sub: labels[ready.ui.presetPackage[call.call] as string] as string };
  const options = s.request.kind === "offenseCall" ? (s.advice.decision?.options ?? []) : [];
  if (!options.some((o) => o.id !== "go")) return s.advice.plays.map((o) => ({ ...play(o), o }));
  return options.map((o) => {
    if (o.id === "go") return { title: "Go for it", sub: `${play(o).sub}, ${play(o).title}`, o };
    return o.id === "punt" ? { title: "Punt", sub: "", o } : { title: "Field goal", sub: `${(s.request as { fieldGoalYards: number }).fieldGoalYards} yards`, o };
  });
}

describe("every pick of three games, as drawn", () => {
  it("has its number, play, formation or package and confidence word, in the advice's order; then Why, 4, 5, T and Esc", async () => {
    const count = { offenseCall: 0, defenseCall: 0, try: 0, rows: 0 };
    for (const s of scenes) {
      const r = await home(s, s.advice);
      const drawn = r.buttons();
      const button = (k: string): FakeEl => drawn.find((b) => b.dataset["key"] === k) as FakeEl;
      const want = wanted(s);
      const at = `${s.step.matchup.seed}/${s.request.seq}`;
      const keys = drawn.map((b) => (b.has("home-ask") ? "Why" : (b.dataset["key"] as string)));
      const timeout = s.request.kind !== "try" && option(s.request, "timeout") !== undefined;
      expect(keys, at).toEqual([...["1", "2", "3"].slice(0, want.length), ...(want.length > 0 ? ["Why"] : []), "4", "5", ...(timeout ? ["T"] : []), "Esc"]);
      const kick = want.some(({ title }) => title === "Punt" || title === "Field goal");
      want.forEach(({ title, sub, o }, i) => {
        const b = button(String(i + 1));
        const word = WORD[o.confidence];
        // The parts in the order the spec has them, with nothing else said on the card.
        const said = b.all().filter((e) => e.elements.length === 0 && e.textContent !== "").map((e) => e.textContent);
        expect([b.querySelector(".key")?.textContent, ...said.slice(1)].filter((t) => t !== word), at).toEqual([String(i + 1), title, ...(sub === "" ? [] : [sub])]);
        expect(b.textContent.endsWith(word), at).toBe(true);
        // The squares say the same as the word, and only the word is read.
        const squares = b.querySelector(".home-squares") as FakeEl;
        expect([squares.getAttribute("aria-hidden"), squares.elements.filter((p) => p.has("on")).length], at).toEqual(["true", o.confidence]);
        // Its name to a screen reader has every part, and its reason with its call first (FS7).
        expect(b.getAttribute("aria-label"), at).toBe([i + 1, title, ...(sub === "" ? [] : [sub]), word].join(", "));
        expect(b.getAttribute("aria-description")?.startsWith(`${title}: `), at).toBe(true);
        // FS4: a decision with a kick is rows, not picture cards.
        const art = b.querySelector(".play-card-art");
        expect(art !== null, at).toBe(!kick);
        if (art !== null) expect([art.getAttribute("aria-hidden"), /^<svg/.test((art as unknown as { innerHTML: string }).innerHTML)], at).toEqual(["true", true]);
      });
      count[s.request.kind as "try"]++;
      if (kick) count.rows++;
    }
    expect(count.offenseCall).toBeGreaterThan(100);
    expect(count.defenseCall).toBeGreaterThan(100);
    expect(count.try).toBeGreaterThan(0);
    expect(count.rows).toBeGreaterThan(10);
    expect(warn.mock.calls.filter(([t]) => /advice|pick |reason/i.test(String(t)))).toEqual([]);
  });

  it("names the coordinator and the rating that judged this advice, whichever it was", async () => {
    const judged = new Set<string>();
    for (const s of scenes) {
      const { coach } = s.advice;
      judged.add(coach.judgedBy);
      const line = (await home(s, s.advice)).home().querySelector(".home-coach")?.textContent;
      expect(line).toBe(`${coach.name}, ${JUDGE[coach.judgedBy]} ${coach.ratings[coach.judgedBy]}`);
    }
    expect([...judged].sort()).toEqual(expect.arrayContaining(["gameManagement", "playCalling"]));
  });

  it("FS-7, FS-23 and FS2: no percentage, expected points or yards, no pronoun, and no pick called best, in any text or label", async () => {
    let seen = 0;
    for (const s of scenes.filter((x, i) => i % 4 === 0 || x.request.kind === "try")) {
      const r = await home(s, s.advice);
      for (const k of ["", "1", "2", "3", "5"]) {
        if (k !== "") r.key(k);
        for (const t of r.words()) {
          expect(t).not.toMatch(/%|percent|expected points|\bchance\b|win prob|\bodds\b|undefined|null|NaN/i);
          // The one distance Home may give is the kick's own.
          expect(t.replace(/\b\d+ yards\b(?=$|, )/, "")).not.toMatch(/\byards?\b/i);
          expect(t).not.toMatch(GENDERED);
          expect(t).not.toMatch(/\bbest\b|recommended/i);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(10_000);
  });
});

describe("which reason shows", () => {
  const CLOSE = "Close call between 1 and 2.";

  it.each(["offenseCall", "defenseCall"] as const)("%s: the highlighted pick's, else pick 1's, and Close call only in front of pick 1's", async (kind) => {
    const s = full(kind);
    for (const closeCall of [false, true]) {
      const r = await home(s, { ...s.advice, closeCall });
      const reason = (k: string): string => r.button(k).getAttribute("aria-description") as string;
      const first = `${closeCall ? `${CLOSE} ` : ""}${reason("1")}`;
      expect(r.reason()).toBe(first);
      for (const [k, want] of [["1", first], ["2", reason("2")], ["3", reason("3")], ["5", first], ["T", first], ["4", first], ["Esc", first]] as const) expect(r.go(k).reason(), k).toBe(want);
    }
  });

  it("real close calls lead with it, and the rest never say it", async () => {
    const seen = { close: 0, not: 0 };
    for (const s of scenes) {
      const says = (await home(s, s.advice)).reason().startsWith(CLOSE);
      // Close is said of the first two of what was judged: with one pick on the screen there is no 2.
      expect(says).toBe(s.advice.closeCall && wanted(s).length > 1);
      seen[says ? "close" : "not"]++;
    }
    expect(seen.close).toBeGreaterThan(5);
    expect(seen.not).toBeGreaterThan(5);
  });

  it("an off Same call says why, without Close call; Enter calls nothing and 5 stays highlighted, however often", async () => {
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = find((x) => x.request.kind === kind && threePlays(x) && option(x.request, "sameCall")?.legal === false);
      const r = await home(s, { ...s.advice, closeCall: true });
      const rest = r.reason();
      expect(r.button("5").has("off")).toBe(true);
      for (const k of ["5", "Enter", "Enter", "5", "Enter"]) {
        r.key(k);
        expect([r.shown(), r.answers()]).toEqual(["5", []]);
        expect(r.reason()).toMatch(/^Same call.*: \S/);
        expect(r.reason()).not.toContain(CLOSE);
      }
      expect(r.go("4").reason()).toBe(rest);
    }
  });

  it("Timeout with none left is an off row; its reason shows when it is highlighted, and T and Enter call nothing", async () => {
    const s = find((x) => x.request.kind !== "try" && threePlays(x) && option(x.request, "timeout")?.legal === false);
    const r = await home(s, s.advice);
    expect(r.button("T").has("off")).toBe(true);
    r.go("T");
    expect(r.reason()).toMatch(/^Timeout.*: \S/);
    expect(r.reason()).not.toBe(r.button("1").getAttribute("aria-description"));
    r.key("Enter", "t");
    expect(r.answers()).toEqual([]);
  });

  it("with no picks an off row still says why, and at rest the words are said once", async () => {
    const s = find((x) => x.request.kind === "offenseCall" && option(x.request, "sameCall")?.legal === false);
    for (const [advice, words] of [[undefined, "Picks are on the way."], [null, "No picks for this snap."], [{ ...s.advice, plays: [], decision: null }, "No picks for this snap."]] as const) {
      const r = await home(s, advice);
      expect(r.reason()).toBe("");
      expect(r.home().all().filter((e) => e.elements.length === 0 && e.textContent === words && e.getAttribute("aria-hidden") !== "true" && e.parentElement?.getAttribute("aria-hidden") !== "true")).toHaveLength(1);
      expect(r.key("5").reason()).toMatch(/^Same call.*: \S/);
    }
  });
});

describe("one, two and no picks", () => {
  it.each(["offenseCall", "defenseCall"] as const)("%s: at the left in their own slots, the rest blank; the fixed rows the same to the last attribute", async (kind) => {
    const s = full(kind);
    const show = (e: FakeEl): unknown => [e.tagName, [...e.attrs], e.elements.length === 0 ? e.textContent : e.elements.map(show)];
    const fixed = (r: Rig): unknown => ["4", "5", "T", "Esc"].map((k) => show(r.button(k)));
    const waiting = fixed(await home(s));
    const three = (await home(s, s.advice)).buttons().slice(0, 3).map((b) => b.textContent);
    for (const n of [0, 1, 2, 3]) {
      const r = await home(s, cut(s, n));
      expect(fixed(r)).toEqual(waiting);
      const picks = r.buttons().filter((b) => /^[123]$/.test(b.dataset["key"] ?? ""));
      expect(picks.map((b) => b.textContent)).toEqual(three.slice(0, n));
      if (n === 0) continue;
      const slots = (picks[0] as FakeEl).parentElement?.elements as FakeEl[];
      expect(slots.slice(0, n)).toEqual(picks);
      expect(slots.slice(n).map((e) => [e.tagName, e.textContent])).toEqual(Array(3 - n).fill(["div", ""]));
    }
  });
});

describe("to a screen reader", () => {
  it("the picks and the other calls are two named groups, buttons in reading order, and a hidden part is never the only one", async () => {
    for (const s of [full("offenseCall"), full("defenseCall"), find((x) => x.request.kind === "try")]) {
      const r = await home(s, s.advice);
      // One drawing: each call builds the panel again.
      const all = r.home().all();
      const buttons = all.filter((e) => e.tagName === "button");
      const groups = all.filter((e) => e.getAttribute("role") === "group");
      expect(groups).toHaveLength(2);
      for (const g of groups) expect(g.getAttribute("aria-label")).toMatch(/\w/);
      expect(groups[0]?.getAttribute("aria-label")).toBe("Coordinator's picks");
      // Why stands between them: it calls nothing, so it is in neither (The Why sheet).
      const [picks, others] = groups.map((g) => g.all().filter((e) => e.tagName === "button"));
      const [why, ...more] = buttons.filter((b) => b.has("home-ask"));
      expect([why?.textContent, more]).toEqual(["WWhy", []]);
      expect([...(picks ?? []), why, ...(others ?? [])]).toEqual(buttons);
      for (const b of buttons) {
        // No key is taken out of the tab order.
        expect(b.getAttribute("tabindex")).not.toBe("-1");
        for (let e: FakeEl | null = b; e !== null; e = e.parentElement) expect(e.getAttribute("aria-hidden")).not.toBe("true");
        expect(b.getAttribute("aria-label") ?? b.textContent).toMatch(/[A-Za-z]{2}/);
      }
      // The lines kept only for their height aren't read.
      for (const c of r.home().querySelectorAll(".home-cand")) expect(c.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("Home off, and what Home leaves alone", () => {
  const dom = (e: FakeEl): string => `<${e.tagName} ${[...e.attrs].map(([k, v]) => `${k}="${v}"`).join(" ")} ${JSON.stringify(e.style)}>${e.children.map((c) => (c instanceof FakeEl ? dom(c) : c.textContent)).join("")}</>`;
  const drawn = (r: Rig): string => r.panel().map(dom).join("\n");
  /** The first request of each kind, a second of each for luck. */
  const kinds = (): Step[] => {
    const n = new Map<string, number>();
    return steps.filter(({ request }) => {
      const k = request?.kind ?? "";
      n.set(k, (n.get(k) ?? 0) + 1);
      return (n.get(k) ?? 0) <= 2;
    });
  };

  it("off, the panel is what an App with no Home at all draws, down two screens and with advice sent anyway", async () => {
    let screens = 0;
    for (const step of kinds())
      for (const keys of [[], ["1"], ["2"], ["3"], ["1", "1"], ["ArrowDown", "ArrowDown"]]) {
        const [off, none] = [await new Rig(step, new HomeAdvice(false)).take(step), await new Rig(step, undefined).take(step)];
        for (const r of [off, none]) r.key(...keys);
        if (CALLS.includes(step.request?.kind as "try")) await off.take({ t: "recommendation", seq: step.request?.seq as number, recommendation: scenes.find((s) => s.step === step)?.advice ?? null });
        expect(drawn(off)).toBe(drawn(none));
        expect(drawn(off)).not.toMatch(/class="[^"]*\bhome\b|home-/);
        screens++;
      }
    expect(screens).toBeGreaterThan(50);
  });

  it("on, requests without Home draw today's screens but for the places kept for advice, and All calls draws today's first screen but for Esc's Back", async () => {
    let [plain, calls, waits] = [0, 0, 0];
    for (const step of kinds()) {
      const [on, off] = [await new Rig(step, new HomeAdvice(true)).take(step), await new Rig(step, new HomeAdvice(false)).take(step)];
      if (["offenseCall", "defenseCall"].includes(step.request?.kind ?? "")) {
        const buttons = (r: Rig): string[] => r.panel().flatMap((e) => e.all()).filter((e) => e.tagName === "button" && e.dataset["i"] !== undefined).map((b) => dom(b).replace(/\bBack\b/g, "Menu"));
        on.key("4");
        expect(buttons(on)).toEqual(buttons(off));
        calls++;
        on.key("1");
        off.key("1");
        expect(buttons(on)).toEqual(buttons(off));
      } else {
        // The try and Continue with a timeout ask (FS3): theirs is today's screen and the blank place under the rows.
        const asked = on.sent.some((m) => m.t === "recommend");
        const places = on.panel().flatMap((e) => e.all()).filter((e) => e.has("advice-under"));
        expect(places).toHaveLength(asked ? 1 : 0);
        expect(places.map((e) => e.querySelector(".home-say")?.textContent)).toEqual(places.map(() => ""));
        expect(places.reduce((all, e) => all.replace(dom(e), ""), drawn(on))).toBe(drawn(off));
        plain++;
        if (asked) waits++;
      }
    }
    expect(calls).toBe(4);
    expect(plain).toBeGreaterThan(4);
    expect(waits).toBeGreaterThan(0);
  });
});
