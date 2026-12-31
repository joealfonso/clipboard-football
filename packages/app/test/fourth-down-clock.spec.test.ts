// Fourth down, the try, the clock and Continue on desktop, from the text of
// docs/specs/m3-calling-screen-playbook-and-routes.md ("First slice": FS3 to FS6, States, FS-10, FS-11),
// with the coordinators' real advice over games that reach every kind of it. Spikes are the one clock
// action these games never advise, so theirs is made from a real one's request. The fake DOM lays
// nothing out: heights, fit, focus and double clicks were checked in Chromium.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import { renderReason } from "../../sim/src/recommend/reasons";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { HomeAdvice } from "../src/ui/home";
import { ALL_CALLS, current, HOME, type MenuState, type Row } from "../src/ui/menu";
import { advisedReasons, GENDERED } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, appLabels, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Option = Recommendation["plays"][number];
type Clock = NonNullable<Recommendation["clock"]>;
interface Scene {
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly advice: Recommendation;
}

const NOTE = "coordinator's pick";
const NONE = "No picks for this snap.";
const ACTION = { kneel: "kneel", spike: "spike", timeout: "timeout", hurryUp: "hurry-up", runClock: "run the clock" } as const;
/** FS6's table. */
const often = (share: number): string => (share >= 0.9 ? "nearly always" : share >= 0.65 ? "usually" : share >= 0.35 ? "often" : share >= 0.1 ? "sometimes" : "rarely");
const shareOf = (parts: Readonly<Record<string, unknown>>): number => (parts["share"] as { value: number }).value;
const say = (r: Parameters<typeof renderReason>[0]): string => renderReason(r, advisedReasons());
/** What Home says for the clock (FS5, FS6): the action and the sentence in words. Where to do it is a note on the row (ruling, 2026-12-27). */
function lineFor(c: Clock): string {
  const w = "share" in c.parts ? often(shareOf(c.parts)) : "";
  const sentence = { "clock.kneelShare": `Coaches ${w} kneel here.`, "clock.spike": `The clock is running. Coaches ${w} spike it here.`, "clock.timeout": `Coaches ${w} take a timeout here.` }[c.template as "clock.spike"] ?? say(c);
  return `Clock: ${ACTION[c.action]}. ${sentence}`;
}

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
let labels: Record<string, string>;
/** Every step of each game, in order. */
const games: Step[][] = [];
const scenes: Scene[] = [];
const warn = vi.spyOn(console, "warn");
const ASKED: readonly DecisionRequest["kind"][] = ["offenseCall", "defenseCall", "try", "continue"];

beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  labels = appLabels();
  // The coordinator's own picks reach the ends of games it leads; the scripted player's reach the odd downs.
  for (const [seed, follow] of [[952, true], [954, true], [959, true], [960, true], [953, false], [955, false]] as const) {
    const steps: Step[] = [];
    let step = w.send({ t: "newGame", leagueSeed: 2026, seed, human: seed % 2 === 0 ? "away" : "home" }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      steps.push(step);
      const advice = ASKED.includes(request.kind) ? w.recommend(request.seq) : null;
      if (advice !== null) scenes.push({ step, request, advice });
      const path = follow ? (advice?.decision?.options[0]?.path ?? advice?.plays[0]?.path) : undefined;
      step = w.send({ t: "answer", answer: path === undefined ? scriptedAnswer(request, 1) : { seq: request.seq, path } }).find(isStep);
    }
    games.push(steps);
  }
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockReset().mockImplementation(() => undefined);
});
afterEach(() => void vi.useRealTimers());

const some = <T>(list: readonly T[], what: string): readonly T[] => {
  if (list.length === 0) throw new Error(`these games have no ${what}`);
  return list;
};
const legal = (r: DecisionRequest, screen: string, id: string): boolean => r.screens.find((s) => s.id === screen)?.options.some((o) => o.id === id && o.legal) === true;
const firstLegal = (r: DecisionRequest, id: string): boolean => r.screens[0]?.options.some((o) => o.id === id && o.legal) === true;
const options = (a: Recommendation): readonly (Option & { id: string })[] => a.decision?.options ?? [];
const kicks = ({ request, advice }: Scene): boolean => request.kind === "offenseCall" && options(advice).some((o) => o.id !== "go");
const tries = (): readonly Scene[] => some(scenes.filter((s) => s.request.kind === "try"), "try");
const clocked = (kind: DecisionRequest["kind"]): readonly Scene[] => some(scenes.filter((s) => s.request.kind === kind && s.advice.clock !== null), `clock advice on ${kind}`);

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  constructor(step: Step, home: HomeAdvice | undefined = new HomeAdvice(true), settings: object = {}) {
    installFakeDom();
    this.h = appHarness({ matchup: step.matchup, human: step.human, settings: { defense: "played", autoAdvance: "off", ...settings } });
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), {
      ui: ready.ui,
      game: null,
      desk: true,
      home,
      clicks: new ClickPicker(),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
  }
  async take(m: FromWorker): Promise<this> {
    this.h.call("onWorker", m);
    await flush();
    // A game's half and end stand over the request until Continue.
    if (this.top() !== "game") {
      this.key("Enter");
      await flush();
    }
    return this;
  }
  advise(s: Pick<Scene, "request">, recommendation: unknown): Promise<this> {
    return this.take({ t: "recommendation", seq: s.request.seq, recommendation: recommendation as Recommendation | null });
  }
  key(...ks: string[]): this {
    for (const k of ks) this.h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return this;
  }
  top(): string | undefined {
    return (this.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id;
  }
  screen(): string | null {
    const m = (this.h.app["game"] as unknown as { menu: MenuState | null }).menu;
    return m === null ? null : current(m);
  }
  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }
  shown(): string | undefined {
    return this.rows()[this.h.app["highlight"] as unknown as number]?.key;
  }
  answers(): (readonly string[])[] {
    return this.sent.flatMap((m) => (m.t === "answer" ? [m.answer.path] : []));
  }
  asks(): number[] {
    return this.sent.flatMap((m) => (m.t === "recommend" ? [m.seq] : []));
  }
  panel(): FakeEl[] {
    return this.h.call<FakeEl[]>("gamePanel").flatMap((e) => [e, ...e.all()]);
  }
  see(): { heading: string; clock: string; reason: string; noted: string[]; picks: string[]; art: number; ask: boolean; none: string; words: string[] } {
    const all = this.panel();
    const text = (c: string): string => all.filter((e) => e.has(c)).map((e) => e.textContent).join("|");
    const hidden = (e: FakeEl): boolean => e.getAttribute("aria-hidden") === "true" || (e.parentElement !== null && hidden(e.parentElement));
    // How often a row says the note, without the copy that only keeps its room.
    const count = (e: FakeEl): number => e.textContent.split(NOTE).length - 1;
    const said = (e: FakeEl): number => count(e) - e.all().filter((x) => x.getAttribute("aria-hidden") === "true").reduce((n, x) => n + count(x), 0);
    return {
      heading: text("crumbs"),
      clock: text("home-clock"),
      reason: all.filter((e) => e.has("home-say") && !hidden(e)).map((e) => e.textContent).join("|"),
      // Rows that say it, by option.
      noted: all.filter((e) => e.tagName === "button" && e.dataset["i"] !== undefined && said(e) > 0).map((e) => this.rows()[Number(e.dataset["i"])]?.option ?? ""),
      picks: this.rows().filter((r) => /^[123]$/.test(r.key)).map((r) => r.label),
      art: all.filter((e) => e.has("play-card-art")).length,
      ask: all.some((e) => e.has("home-ask")),
      none: text("home-none"),
      words: all.flatMap((e) => [e.elements.length === 0 || ["p", "span", "button"].includes(e.tagName.toLowerCase()) ? e.textContent : "", ...["aria-label", "aria-description", "title"].map((k) => e.getAttribute(k) ?? "")]).filter((t) => t !== ""),
    };
  }
  sheet(): FakeEl | null {
    return this.h.call<{ el: FakeEl } | null>("whyOpen")?.el ?? null;
  }
}
const open = (s: Pick<Scene, "step">, home?: HomeAdvice): Promise<Rig> => new Rig(s.step, home).take(s.step);
const advised = async (s: Scene, advice: unknown = s.advice): Promise<Rig> => (await open(s)).advise(s, advice);
const playTitle = (o: Option): string => (o.call.side === "offense" ? labels[o.call.twoPointPlay ?? o.call.call] : labels[o.call.call]) as string;
const goSub = (o: Option): string => `${labels[(o.call as { formation: string }).formation] as string}, ${playTitle(o)}`;

describe("FS-10: a choice to go or to kick", () => {
  it("shows the decision's options in its order as rows with no art, and Enter sends exactly each one's path; going is the top play's", async () => {
    const orders = new Set<string>();
    for (const s of some(scenes.filter(kicks), "kick to choose")) {
      const list = options(s.advice);
      orders.add(list.map((o) => o.id).join());
      const down = s.request.state?.down;
      const see = (await advised(s)).see();
      const at = `${s.step.matchup.seed}/${s.request.seq}`;
      expect(see.picks, at).toEqual(list.map((o) => ({ go: "Go for it", punt: "Punt", fieldGoal: "Field goal" })[o.id]));
      expect([see.heading, see.art], at).toEqual([down === 4 ? "4th down: coordinator's picks" : "Go or kick: coordinator's picks", 0]);
      for (const [i, o] of list.entries()) {
        const r = await advised(s);
        r.key(String(i + 1));
        expect([r.shown(), r.answers()], at).toEqual([String(i + 1), []]);
        const row = r.panel().find((e) => e.dataset["key"] === String(i + 1)) as FakeEl;
        const sub = { go: goSub(o), punt: "", fieldGoal: `${(s.request as { fieldGoalYards: number }).fieldGoalYards} yards` }[o.id] as string;
        if (sub !== "") expect(row.textContent, at).toContain(sub);
        r.key("Enter");
        expect(r.answers(), at).toEqual([o.path]);
        if (o.id === "go") expect(o.path).toEqual(s.advice.plays[0]?.path);
        else expect(o.path).toEqual(["kick", o.id]);
      }
    }
    // Both kicks, and going, have each been first.
    expect([...new Set([...orders].map((o) => o.split(",")[0]))].sort()).toEqual(["fieldGoal", "go", "punt"]);
    expect([...orders].some((o) => o.split(",").length === 3)).toBe(true);
  });

  it("before 4th down the label says Go or kick", async () => {
    const s = some(scenes.filter(kicks), "kick to choose")[0] as Scene;
    const state = { ...s.request.state, down: 3 };
    const request = { ...s.request, state } as DecisionRequest;
    const step = { ...s.step, request, state: { ...s.step.state, down: 3 } } as Step;
    const see = (await advised({ ...s, request, step })).see();
    expect([see.heading, see.picks.length]).toEqual(["Go or kick: coordinator's picks", options(s.advice).length]);
  });

  it("numbers with no option do nothing, and are never filled with plays", async () => {
    const s = some(scenes.filter((x) => kicks(x) && options(x.advice).length < 3), "decision of one or two")[0] as Scene;
    const r = await advised(s);
    const before = r.shown();
    for (let k = options(s.advice).length + 1; k <= 3; k++) expect([r.key(String(k)).shown(), r.answers()]).toEqual([before, []]);
  });

  it("only going, no options or no decision shows the plays, in order, with their art", async () => {
    const only = some(scenes.filter((s) => s.request.kind === "offenseCall" && s.advice.decision !== null && !kicks(s)), "decision with only going")[0] as Scene;
    const plain = some(scenes.filter((s) => s.request.kind === "offenseCall" && s.advice.decision === null && s.advice.plays.length === 3), "call with no decision")[0] as Scene;
    const fourth = some(scenes.filter(kicks), "kick to choose")[0] as Scene;
    for (const [s, advice] of [[only, only.advice], [plain, plain.advice], [fourth, { ...fourth.advice, decision: { options: [] } }], [fourth, { ...fourth.advice, decision: null }]] as const) {
      const see = (await advised(s, advice)).see();
      expect(see.picks).toEqual(advice.plays.map(playTitle));
      expect(see.art).toBe(advice.plays.length);
      expect(see.heading).toBe("Coordinator's picks");
      expect((await advised(s, advice)).key("1", "Enter").answers()).toEqual([advice.plays[0]?.path]);
    }
  });

  it("an option that isn't legal now is left out and the rest close up; going can stand alone", async () => {
    const s = some(scenes.filter((x) => kicks(x) && options(x.advice).some((o) => o.id === "go")), "choice with going in it")[0] as Scene;
    const bad = { ...s.advice, decision: { options: options(s.advice).map((o) => (o.id === "go" ? o : { ...o, path: ["kick", "noSuchKick"] })) } };
    const r = await advised(s, bad);
    expect([r.see().picks, r.see().art]).toEqual([["Go for it"], 0]);
    expect(r.key("1", "Enter").answers()).toEqual([s.advice.plays[0]?.path]);
    expect(warn).toHaveBeenCalled();
  });
});

describe("the try's two rows", () => {
  it("the advised row alone has the note, its reason is under the rows, and both still do what they did", async () => {
    for (const s of tries()) {
      const [best] = options(s.advice) as [Option & { id: string }];
      const r = await advised(s);
      const see = r.see();
      expect([see.noted, see.clock, see.art]).toEqual([[best.id], "", 0]);
      expect(r.rows().slice(0, 2).map((x) => [x.key, x.option])).toEqual([["1", "extraPoint"], ["2", "goForTwo"]]);
      expect(see.reason.startsWith(`${labels[best.id] as string}: `)).toBe(true);
      expect(see.reason).toContain(`Coaches ${often(shareOf(best.reason.parts))} do this here.`);
      expect(r.key("1").answers()).toEqual([["extraPoint"]]);
      // Go for two opens Home with the two-point plays, each its own answer.
      const two = await advised(s);
      expect([two.key("2").screen(), two.answers(), two.see().picks]).toEqual([HOME, [], s.advice.plays.map(playTitle)]);
      expect(two.see().noted).toEqual([]);
      for (const [i, o] of s.advice.plays.entries()) expect((await advised(s)).key("2", String(i + 1), "Enter").answers()).toEqual([o.path]);
    }
  });

  it("going for two advised: that row has the note and the reason", async () => {
    const s = some(tries().filter((x) => options(x.advice).length === 2), "try with two options")[0] as Scene;
    const see = (await advised(s, { ...s.advice, decision: { options: [...options(s.advice)].reverse() } })).see();
    expect(see.noted).toEqual(["goForTwo"]);
    expect(see.reason).toMatch(new RegExp(`^${labels["goForTwo"]}: Coaches|^${labels["goForTwo"]}: `));
  });

  it("W opens one tab per option in the rows' order, on the advised one from any other row; one option has no tabs", async () => {
    for (const s of tries()) {
      const list = options(s.advice);
      for (const order of list.length === 2 ? [list, [...list].reverse()] : [list]) {
        const r = await advised(s, { ...s.advice, decision: { options: order } });
        const under = [r.screen(), r.shown()];
        for (let i = 0; i < 9 && ["1", "2"].includes(r.shown() ?? ""); i++) r.key("ArrowDown");
        r.key("w");
        const tabs = (): FakeEl[] => (r.sheet() as FakeEl).all().filter((e) => e.getAttribute("role") === "tab");
        const best = order[0] as Option & { id: string };
        expect(tabs().map((t) => t.textContent.replace(/^\d\s*/, ""))).toEqual(list.length === 2 ? [labels["extraPoint"], labels["goForTwo"]] : []);
        if (list.length === 2) expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(best.id === "extraPoint" ? ["true", "false"] : ["false", "true"]);
        // The exact share is here, in the shipped sentence.
        expect((r.sheet() as FakeEl).textContent).toContain(say(best.reason));
        r.key("Escape");
        expect([r.sheet(), r.screen(), r.answers()]).toEqual([null, under[0], []]);
      }
    }
  });
});

describe("FS-11: the clock", () => {
  const spike = (): Scene => {
    const s = some(scenes.filter((x) => x.request.kind === "offenseCall" && legal(x.request, "offense.clock", "spike") && x.advice.plays.length === 3), "legal spike")[0] as Scene;
    return { ...s, advice: { ...s.advice, clock: { action: "spike", path: ["clock", "spike"], rule: "spikeShare", label: "fitted", template: "clock.spike", parts: { share: { type: "share", value: 0.72 } }, share: 0.72 } as Clock } };
  };

  it("every action: its line, the note on its own row all the way there, never a pick, and the picks as they came", async () => {
    const seen = new Set<string>();
    for (const s of [...clocked("offenseCall"), ...clocked("defenseCall"), spike()]) {
      const c = s.advice.clock as Clock;
      const at = `${s.step.matchup.seed}/${s.request.seq} ${c.action}`;
      const r = await advised(s);
      const see = r.see();
      seen.add(`${c.action} ${c.template} ${s.request.kind}`);
      expect(see.clock, at).toBe(lineFor(c));
      const bare = (await advised(s, { ...s.advice, clock: null })).see();
      expect(see.picks, at).toEqual(bare.picks);
      expect([see.reason, see.heading], at).toEqual([bare.reason, bare.heading]);
      expect(r.rows().filter((x) => /^[123]$/.test(x.key)).some((x) => /kneel|spike|timeout|hurry|clock/i.test(x.label)), at).toBe(false);
      for (const k of ["1", "2", "3"]) expect((await advised(s)).key(k, "Enter").answers().flat(), at).not.toContain(c.path.at(-1));
      if (c.action === "timeout") {
        expect(see.noted, at).toEqual(["timeout"]);
        expect((await advised(s)).key("t").answers(), at).toEqual([["timeout"]]);
        continue;
      }
      // The note is on All calls, then on Clock, then on the action's row, and that row does it.
      expect(see.noted, at).toEqual([ALL_CALLS]);
      expect(r.key("4").see().noted, at).toEqual(["clock"]);
      const clock = r.rows().find((x) => x.option === "clock") as Row;
      expect(r.key(clock.key).see().noted, at).toEqual([c.action]);
      const row = r.rows().find((x) => x.option === c.action) as Row;
      expect([row.on, r.key(row.key).answers()], at).toEqual([true, [["clock", c.action]]]);
    }
    expect([...seen].sort()).toEqual(["hurryUp clock.hurryUp offenseCall", "kneel clock.kneel offenseCall", "kneel clock.kneelShare offenseCall", "runClock clock.runClock offenseCall", "spike clock.spike offenseCall", "timeout clock.timeout defenseCall", "timeout clock.timeout offenseCall"].filter((x) => seen.has(x) || !x.startsWith("timeout clock.timeout offenseCall")));
    expect(warn).not.toHaveBeenCalled();
  });

  it("no note on any screen where there is no clock advice, nor on the path of another call", async () => {
    const none = some(scenes.filter((x) => x.request.kind === "offenseCall" && x.advice.clock === null && firstLegal(x.request, "clock")), "call with no clock advice")[0] as Scene;
    const r = await advised(none);
    expect([r.see().clock, r.see().noted]).toEqual(["", []]);
    expect(r.key("4").see().noted).toEqual([]);
    expect(r.key((r.rows().find((x) => x.option === "clock") as Row).key).see().noted).toEqual([]);
    const s = clocked("offenseCall").find((x) => x.advice.clock?.action !== "timeout") as Scene;
    expect((await advised(s)).key("4", "1").see().noted).toEqual([]);
  });

  it("an action that isn't legal, isn't known or can't be read shows nothing, and the picks stay", async () => {
    // The engine leaves every clock row on in these games, so this request has Spike turned off by hand.
    const from = some(scenes.filter((x) => x.request.kind === "offenseCall" && x.advice.plays.length === 3 && !kicks(x) && legal(x.request, "offense.clock", "spike")), "legal spike")[0] as Scene;
    const request = { ...from.request, screens: from.request.screens.map((x) => ({ ...x, options: x.options.map((o) => (o.id === "spike" ? { ...o, legal: false } : o)) })) } as DecisionRequest;
    const s: Scene = { ...from, request, step: { ...from.step, request } };
    const d = clocked("defenseCall")[0] as Scene;
    const real = clocked("offenseCall").find((x) => x.advice.clock?.action !== "timeout")?.advice.clock as Clock;
    const share = { type: "share", value: 0.8 };
    const bad: [string, Scene, object][] = [
      ["not legal now", s, { ...real, action: "spike", path: ["clock", "spike"], template: "clock.spike", parts: { share } }],
      ["unknown action", s, { ...real, action: "dance", path: ["clock", "dance"] }],
      ["a name every object has", s, { ...real, action: "toString", path: ["clock", "toString"] }],
      ["the path of another", s, { ...real, action: "hurryUp", path: ["clock", "runClock"] }],
      ["no path", s, { ...real, path: [] }],
      ["a kneel on defense", d, { ...real, action: "kneel", path: ["clock", "kneel"] }],
    ];
    for (const [name, x, clock] of bad) {
      warn.mockClear();
      const r = await advised(x, { ...x.advice, clock });
      const see = r.see();
      expect([see.clock, see.noted, see.picks], name).toEqual(["", [], x.advice.plays.map(playTitle)]);
      expect(warn, name).toHaveBeenCalled();
      expect(r.key("w").sheet()?.textContent ?? "", name).not.toContain("Clock");
      r.key("Escape", "4");
      expect(r.see().noted, name).toEqual([]);
    }
  });

  it("a sentence that can't be read is left out; the line keeps the action, and the row its note", async () => {
    for (const s of [clocked("defenseCall")[0] as Scene, clocked("offenseCall").find((x) => x.advice.clock?.action === "kneel") as Scene]) {
      const c = s.advice.clock as Clock;
      const r = await advised(s, { ...s.advice, clock: { ...c, parts: {} } });
      expect(r.see().clock).toBe(`Clock: ${ACTION[c.action]}.`);
      expect(r.see().noted).toEqual([c.action === "timeout" ? "timeout" : ALL_CALLS]);
      expect(warn).toHaveBeenCalled();
    }
  });

  it("with no plays the clock's line still stands over No picks", async () => {
    const s = clocked("offenseCall").find((x) => x.advice.clock?.action === "kneel") as Scene;
    const see = (await advised(s, { ...s.advice, plays: [], decision: null })).see();
    expect([see.clock, see.none, see.picks]).toEqual([lineFor(s.advice.clock as Clock), NONE, []]);
  });

  it("the Why sheet has the shipped sentence with its number", async () => {
    for (const s of [clocked("defenseCall")[0] as Scene, ...clocked("offenseCall").slice(0, 3), spike()]) {
      const r = (await advised(s)).key("w");
      expect((r.sheet() as FakeEl).textContent).toContain(say(s.advice.clock as Clock));
    }
  });

  it("advice that comes after the player went on changes nothing there, and is on Home after Esc", async () => {
    const s = clocked("offenseCall").find((x) => x.advice.clock?.action !== "timeout") as Scene;
    const c = s.advice.clock as Clock;
    const r = (await open(s)).key("4");
    const before = r.see();
    await r.advise(s, s.advice);
    expect(r.see()).toEqual(before);
    r.key((r.rows().find((x) => x.option === "clock") as Row).key);
    expect(r.see().noted).toEqual([]);
    r.key("Escape", "Escape");
    expect([r.screen(), r.see().clock]).toEqual([HOME, lineFor(c)]);
  });
});

describe("Continue", () => {
  it("with a legal timeout and advice: the line, the note on T, T takes it, Enter goes on; no Why", async () => {
    for (const s of clocked("continue")) {
      expect(s.advice.clock?.action).toBe("timeout");
      const r = await advised(s);
      const see = r.see();
      expect([see.reason, see.noted, see.picks.length, see.ask]).toEqual([lineFor(s.advice.clock as Clock), ["timeout"], 0, false]);
      expect(r.key("w", "W").sheet()).toBeNull();
      expect(r.answers()).toEqual([]);
      expect((await advised(s)).key("t").answers()).toEqual([["timeout"]]);
      expect((await advised(s)).key("Enter").answers()).toEqual([["continue"]]);
    }
  });

  it("with a legal timeout and none: nothing said, whether it is null or no clock in the reply", async () => {
    const s = some(scenes.filter((x) => x.request.kind === "continue" && firstLegal(x.request, "timeout") && x.advice.clock === null), "Continue with nothing to advise")[0] as Scene;
    for (const advice of [s.advice, null]) {
      const r = await advised(s, advice);
      expect([r.asks(), r.see().reason, r.see().noted, r.see().none]).toEqual([[s.request.seq], "", [], ""]);
      expect(r.panel().map((e) => (e.elements.length === 0 ? e.textContent : "")).join(" ")).not.toContain(NONE);
    }
  });

  it("with no legal timeout it doesn't ask, and is today's screen", async () => {
    const bare = some(games.flat().filter((s) => s.request?.kind === "continue" && !firstLegal(s.request, "timeout")), "Continue without a timeout");
    const about = new Set<string>();
    for (const step of bare) {
      about.add((step.request as { about: { what: string } }).about.what);
      const [on, off] = [await open({ step }), await open({ step }, new HomeAdvice(false))];
      expect(on.asks()).toEqual([]);
      expect(on.see()).toEqual(off.see());
    }
    expect(about.size).toBeGreaterThan(1);
  });
});

describe("replies that are late, null or broken", () => {
  const each = (): [string, Scene][] => [
    // Without its coach, advice that names the coach can't be read.
    ["fourth down", some(scenes.filter((s) => kicks(s) && options(s.advice).some((o) => o.factors.some((f) => f.id === "coachStyle"))), "kick to choose by the coach's style")[0] as Scene],
    ["the try", tries()[0] as Scene],
    ["the clock", clocked("defenseCall")[0] as Scene],
    ["Continue", clocked("continue")[0] as Scene],
  ];

  it("null, or one that can't be read: no advice, no note, and every call still works", async () => {
    for (const [name, s] of each())
      for (const advice of [null, {}, { ...s.advice, coach: undefined, plays: [{}] }, { ...s.advice, plays: 7, decision: { options: [{}] } }]) {
        const r = await advised(s, advice);
        const see = r.see();
        expect([see.clock, see.noted, see.picks.filter(() => r.screen() === HOME), see.reason, see.ask], name).toEqual(["", [], [], "", false]);
        if (r.screen() === HOME) expect(see.none, name).toBe(NONE);
        if (advice !== null) expect(warn, name).toHaveBeenCalled();
        if (name === "the try") r.key("1");
        else if (name === "Continue") r.key("Enter");
        else r.key("4");
        expect(name === "fourth down" || name === "the clock" ? r.screen() !== HOME : r.answers().length === 1, name).toBe(true);
      }
  });

  it("late: it still fills in while the screen is untouched", async () => {
    for (const [name, s] of each()) {
      const r = await open(s);
      vi.advanceTimersByTime(5000);
      const waited = r.see();
      expect([waited.clock, waited.noted, waited.reason], name).toEqual(["", [], ""]);
      await r.advise(s, s.advice);
      const want = (await advised(s)).see();
      expect(r.see(), name).toEqual(want);
    }
  });

  it("the arrival never moves the highlight or sends anything", async () => {
    for (const [name, s] of each()) {
      const r = await open(s);
      const at = r.shown();
      await r.advise(s, s.advice);
      expect([r.shown(), r.answers()], name).toEqual([at, []]);
    }
  });

  it("nothing of a snap's advice is on the next one, before its own comes or after", async () => {
    const seen = { line: 0, note: 0, carried: 0 };
    for (const steps of games.slice(0, 2)) {
      const r = new Rig(steps[0] as Step);
      let had = false;
      for (const step of steps) {
        await r.take(step);
        const before = r.see();
        const at = `${step.matchup.seed}/${step.request?.seq}`;
        expect([before.clock, before.noted, before.reason, before.ask], at).toEqual(["", [], "", false]);
        if (had) seen.carried++;
        const s = scenes.find((x) => x.step === step);
        // The last snap's reply, sent again, belongs to nothing.
        if (s === undefined) {
          had = false;
          continue;
        }
        await r.advise(s, s.advice);
        const see = r.see();
        const home = r.screen() === HOME;
        const c = s.request.kind === "try" ? null : s.advice.clock;
        expect(home ? see.clock : s.request.kind === "try" ? "" : see.reason, at).toBe(c === null ? "" : lineFor(c));
        if (c !== null) seen.line++;
        if (see.noted.length > 0) seen.note++;
        had = c !== null || see.noted.length > 0;
      }
    }
    expect(Object.values(seen).every((n) => n > 5)).toBe(true);
  });
});

describe("words", () => {
  it("FS6, FS-23: no percentage, point gap or gendered pronoun on Home, All calls, Clock, the try or Continue", async () => {
    let seen = 0;
    const check = (r: Rig, at: string): void => {
      for (const t of r.see().words) {
        expect(t, at).not.toMatch(/%|expected point|\d+(\.\d+)? points?\b|win prob|\bodds\b|undefined|null|NaN|\{/i);
        expect(t, at).not.toMatch(GENDERED);
        seen++;
      }
    };
    for (const s of scenes.filter((x) => kicks(x) || x.advice.clock !== null || x.request.kind === "try")) {
      const at = `${s.step.matchup.seed}/${s.request.seq}`;
      const r = await advised(s);
      check(r, at);
      if (s.request.kind === "continue") continue;
      if (s.request.kind === "try") {
        check(r.key("2"), at);
        continue;
      }
      check(r.key("4"), at);
      const clock = r.rows().find((x) => x.option === "clock" && x.on);
      if (clock !== undefined) check(r.key(clock.key), at);
    }
    expect(seen).toBeGreaterThan(5000);
  });
});

describe("Home off", () => {
  const drawn = (r: Rig): string => JSON.stringify(r.panel().map((e) => [e.tagName, [...e.attrs], e.style, e.elements.length === 0 ? e.textContent : ""]));

  it("fourth down, the try, clock snaps and Continue are what an App with no Home draws, two screens deep, advice sent or not", async () => {
    const list = [...scenes.filter(kicks).slice(0, 4), ...tries().slice(0, 2), ...clocked("offenseCall").slice(0, 4), ...clocked("defenseCall").slice(0, 2), ...clocked("continue").slice(0, 1)];
    for (const s of list)
      for (const keys of [[], ["2"], ["3"], ["3", "1"], ["w"], ["ArrowDown"]]) {
        const off = await open(s, new HomeAdvice(false));
        const none = new Rig(s.step, null as never);
        await none.take(s.step);
        await off.advise(s, s.advice);
        for (const r of [off, none]) r.key(...keys);
        expect(drawn(off)).toBe(drawn(none));
        expect([off.asks(), drawn(off).includes(NOTE), off.sheet()]).toEqual([[], false, null]);
        expect(off.answers()).toEqual(none.answers());
      }
  });
});
