// Fourth down, the try, the clock and Continue on desktop, from the text of
// docs/specs/m3-calling-screen-playbook-and-routes.md (FS3 to FS6, FS-10, FS-11), over real requests with
// the coordinators' real advice. The sim seldom advises a kneel or a spike, so those are put on a real
// reply. The fake DOM lays nothing out: that no row moves was checked in Chromium.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClockAction, Recommendation } from "@clipboard-football/shared";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker, LaterClicks } from "../src/ui/click";
import { HomeAdvice } from "../src/ui/home";
import { LONGEST } from "../src/ui/homeDom";
import { current, type MenuState, type Row } from "../src/ui/menu";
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
const PERCENT = /%|expected points/i;

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
const scenes: Scene[] = [];
const warn = vi.spyOn(console, "warn");
const legal = (r: DecisionRequest, id: string): boolean => r.screens[0]?.options.some((o) => o.id === id && o.legal) === true;
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  for (const [seed, human] of [[711, "home"], [712, "away"], [713, "home"], [714, "away"]] as const) {
    let step = w.send({ t: "newGame", leagueSeed: 2026, seed, human }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      if (["offenseCall", "defenseCall", "try"].includes(request.kind) || (request.kind === "continue" && legal(request, "timeout"))) scenes.push({ step, request, advice: w.recommend(request.seq) as Recommendation });
      step = w.send({ t: "answer", answer: scriptedAnswer(request, seed) }).find(isStep);
    }
  }
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockReset().mockImplementation(() => undefined);
});
afterEach(() => void vi.useRealTimers());

const find = (ok: (s: Scene) => boolean): Scene => {
  const s = scenes.find(ok);
  if (s === undefined) throw new Error("no such request in these games");
  return s;
};
const kicks = (s: Scene): boolean => s.request.kind === "offenseCall" && (s.advice.decision?.options ?? []).some((o) => o.id !== "go");
const plain = (): Scene => find((s) => s.request.kind === "offenseCall" && s.advice.plays.length === 3 && s.advice.decision === null && legal(s.request, "timeout"));
const defense = (): Scene => find((s) => s.request.kind === "defenseCall" && s.advice.plays.length === 3 && legal(s.request, "timeout"));
const onTry = (): Scene => find((s) => s.request.kind === "try");
const wait = (): Scene => find((s) => s.request.kind === "continue");

const REASON: Record<ClockAction, Pick<Clock, "template" | "parts">> = {
  kneel: { template: "clock.kneel", parts: { margin: { type: "margin", value: 4 }, clock: { type: "clock", seconds: 52 } } },
  spike: { template: "clock.spike", parts: { share: { type: "share", value: 0.93 } } },
  timeout: { template: "clock.timeout", parts: { share: { type: "share", value: 0.93 } } },
  hurryUp: { template: "clock.hurryUp", parts: { margin: { type: "margin", value: -14 }, clock: { type: "clock", seconds: 732 } } },
  runClock: { template: "clock.runClock", parts: { margin: { type: "margin", value: 10 }, clock: { type: "clock", seconds: 252 } } },
};
const clockOf = (action: ClockAction): Clock => ({ action, path: action === "timeout" ? ["timeout"] : ["clock", action], ...REASON[action], rule: "kneelOut", label: "designed" }) as Clock;
/** The scene's advice with this clock advice, and every row of the Clock screen legal. */
const timed = (s: Scene, clock: Clock | null): Recommendation => ({ ...s.advice, clock });
const open = (s: Scene): Scene => {
  const request = { ...s.request, screens: s.request.screens.map((x) => ({ ...x, options: x.options.map((o) => (["clock", "kneel", "spike", "hurryUp", "runClock"].includes(o.id) ? { ...o, legal: true } : o)) })) } as DecisionRequest;
  return { ...s, request, step: { ...s.step, request } };
};

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  constructor(
    readonly s: Scene,
    on = true,
  ) {
    installFakeDom();
    this.h = appHarness({ matchup: s.step.matchup, human: s.step.human, settings: { defense: "played", autoAdvance: "off" } });
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), {
      ui: ready.ui,
      game: null,
      home: new HomeAdvice(on),
      clicks: new ClickPicker(),
      laterClicks: new LaterClicks(),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
      desk: true,
      wide: false,
      fitCallCard: () => false,
    });
  }
  async take(m: FromWorker): Promise<this> {
    this.h.call("onWorker", m);
    await flush();
    return this;
  }
  advise(recommendation: Recommendation | null = this.s.advice): Promise<this> {
    return this.take({ t: "recommendation", seq: this.s.request.seq, recommendation });
  }
  key(...ks: string[]): this {
    for (const k of ks) this.h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return this;
  }
  all(): FakeEl[] {
    return this.h.call<FakeEl[]>("gamePanel").flatMap((e) => [e, ...e.all()]);
  }
  one(c: string): FakeEl | undefined {
    return this.all().find((e) => e.has(c));
  }
  /** The rows of the calling card: each with the note the eye gets, "" with none. */
  notes(): Record<string, string> {
    const rows = this.all().filter((e) => e.tagName === "button" && e.dataset["key"] !== undefined);
    return Object.fromEntries(rows.map((b) => [b.dataset["key"], b.querySelector(".pick-now")?.textContent.replace(/[()]/g, "") ?? ""]));
  }
  noted(): string[] {
    return Object.entries(this.notes()).filter(([, n]) => n.includes(NOTE)).map(([k]) => k);
  }
  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }
  shown(): string | undefined {
    return this.rows()[this.h.app["highlight"] as unknown as number]?.key;
  }
  screen(): string {
    return current((this.h.app["game"] as unknown as { menu: MenuState }).menu);
  }
  sheet(): FakeEl | null {
    return this.h.call<{ el: FakeEl } | null>("whyOpen")?.el ?? null;
  }
  tabs(): string[] {
    return this.sheet()?.all().filter((e) => e.getAttribute("role") === "tab").map((e) => e.textContent) ?? [];
  }
  said(): string {
    return this.one("home-say")?.textContent.trim() ?? "";
  }
  answers(): (readonly string[])[] {
    return this.sent.flatMap((m) => (m.t === "answer" ? [m.answer.path] : []));
  }
  /** Everything on the panel for the eye or a screen reader. */
  words(): string {
    return this.all().flatMap((e) => [e.elements.length === 0 ? e.textContent : "", e.getAttribute("aria-label") ?? "", e.getAttribute("aria-description") ?? ""]).join("\n");
  }
}
const start = (s: Scene, on = true): Promise<Rig> => new Rig(s, on).take(s.step);
const home = async (s: Scene, advice: Recommendation | null = s.advice): Promise<Rig> => (await start(s)).advise(advice);
const TITLES: Record<string, string> = { go: "Go for it", punt: "Punt", fieldGoal: "Field goal" };

describe("FS-10: fourth down is a choice", () => {
  it("the picks are the decision's options in order, as rows under the choice's label; W has a tab for each", async () => {
    const seen = new Set<string>();
    for (const s of scenes.filter(kicks)) {
      const r = await home(s);
      const options = s.advice.decision?.options ?? [];
      seen.add(options.map((o) => o.id).join());
      expect(r.one("home-head")?.querySelector("h2")?.textContent).toBe(s.step.state?.down === 4 ? "4th down: coordinator's picks" : "Go or kick: coordinator's picks");
      expect(r.rows().filter((x) => /^[123]$/.test(x.key)).map((x) => x.label)).toEqual(options.map((o) => TITLES[o.id as "go"]));
      expect(r.all().some((e) => e.has("play-card-art"))).toBe(false);
      expect(r.words()).not.toMatch(PERCENT);
      r.key("w");
      expect(r.tabs().map((t) => t.replace(/^\d /, ""))).toEqual(options.length > 1 ? options.map((o) => TITLES[o.id as "go"]) : []);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("each option calls its own path and no other, by key and by Enter; Go for it is the top play's", async () => {
    for (const s of scenes.filter(kicks).slice(0, 12)) {
      for (const [i, o] of (s.advice.decision?.options ?? []).entries()) {
        const r = await home(s);
        r.key(String(i + 1));
        expect(r.answers()).toEqual([]);
        expect(r.shown()).toBe(String(i + 1));
        r.key("Enter");
        const top = s.advice.plays[0] as Option;
        expect(r.answers()).toEqual([o.id === "go" ? top.path : o.path]);
      }
    }
  });

  it("with only going for it, or no decision, the picks are the plays under the usual label", async () => {
    const s = find((x) => kicks(x) && x.advice.decision?.options.some((o) => o.id === "go") === true);
    const go = s.advice.decision?.options.filter((o) => o.id === "go") ?? [];
    for (const decision of [{ ...s.advice.decision, options: go }, { ...s.advice.decision, options: [] }, null] as Recommendation["decision"][]) {
      const r = await home(s, { ...s.advice, decision });
      expect(r.one("home-head")?.querySelector("h2")?.textContent).toBe("Coordinator's picks");
      expect(r.rows().filter((x) => /^[123]$/.test(x.key)).map((x) => x.label)).toEqual(s.advice.plays.map((p) => appLabels()[p.call.call]));
    }
  });

  it("an option that isn't legal is left out, and Go for it can stand alone under the choice's label", async () => {
    const s = find((x) => kicks(x) && x.advice.decision?.options.some((o) => o.id === "go") === true);
    const options = (s.advice.decision?.options ?? []).map((o) => (o.id === "go" ? o : { ...o, path: ["kick", "nothing"] }));
    const r = await home(s, { ...s.advice, decision: { ...s.advice.decision, options } as Recommendation["decision"] });
    expect(r.rows().filter((x) => /^[123]$/.test(x.key)).map((x) => x.label)).toEqual(["Go for it"]);
    expect(r.one("home-head")?.querySelector("h2")?.textContent).toMatch(/^(4th down|Go or kick): /);
    expect(warn).toHaveBeenCalled();
  });
});

describe("FS-11: the clock", () => {
  const LINE: Record<ClockAction, string> = {
    kneel: "Clock: kneel. Up 4 with 0:52 left. Kneeling runs out the clock.",
    spike: "Clock: spike. The clock is running. Coaches nearly always spike it here.",
    timeout: "Clock: timeout. Coaches nearly always take a timeout here.",
    hurryUp: "Clock: hurry-up. Down 14 with 12:12 left. Pick up the pace.",
    runClock: "Clock: run the clock. Up 10 with 4:12 left. Let the clock run.",
  };

  it.each(Object.keys(LINE) as ClockAction[])("%s: its line over the picks, the note on the right row of each screen, and it is no pick", async (action) => {
    const s = open(plain());
    const before = (await home(s, timed(s, null))).rows().map((r) => [r.key, r.label]);
    const r = await home(s, timed(s, clockOf(action)));
    expect(r.one("home-clock")?.textContent).toBe(LINE[action]);
    const parts = (r.one("home-advice") as FakeEl).elements.map((e) => e.getAttribute("class") ?? "");
    expect(parts.findIndex((c) => c.includes("home-clock"))).toBeLessThan(parts.findIndex((c) => c.includes("home-picks")));
    expect(r.rows().map((x) => [x.key, x.label])).toEqual(before);
    expect(r.noted()).toEqual([action === "timeout" ? "T" : "4"]);
    expect(r.notes()["4"]).toBe(action === "timeout" ? "" : `Clock, ${NOTE}`);
    expect(r.words()).not.toMatch(PERCENT);
    r.key("4");
    const rows = r.rows();
    const clock = rows.find((x) => x.option === "clock")?.key as string;
    expect(r.noted()).toEqual(action === "timeout" ? ["T"] : [clock]);
    r.key(clock);
    expect(r.screen()).toBe("offense.clock");
    expect(r.noted()).toEqual(action === "timeout" ? [] : [r.rows().find((x) => x.option === action)?.key]);
    expect(r.answers()).toEqual([]);
  });

  it("no key on Home calls a kneel or a spike", async () => {
    const s = open(plain());
    for (const action of ["kneel", "spike"] as const)
      for (const k of ["1", "2", "3", "4", "5", "t", "w", "k", "s", "c", "Enter", " "]) {
        const r = await home(s, timed(s, clockOf(action)));
        r.key(k, "Enter");
        expect(r.answers().flat()).not.toContain(action);
      }
  });

  it("a timeout on defense has the line and T's note", async () => {
    const s = defense();
    const r = await home(s, timed(s, clockOf("timeout")));
    expect(r.one("home-clock")?.textContent).toBe(LINE.timeout);
    expect(r.notes()["T"]).toMatch(new RegExp(`^\\d left, ${NOTE}$`));
    expect(r.noted()).toEqual(["T"]);
  });

  it("the line and notes need a legal row on the right path: anything else leaves the picks alone, with a warning", async () => {
    const s = open(plain());
    const off = plain();
    const cases: [Scene, unknown][] = [[s, { ...clockOf("kneel"), path: ["clock", "spike"] }], [s, { ...clockOf("kneel"), path: ["kneel"] }], [s, { ...clockOf("timeout"), path: ["clock", "timeout"] }], [s, { ...clockOf("kneel"), action: "fumble", path: ["clock", "fumble"] }]];
    if (!legal(off.request, "clock") || off.request.screens.some((x) => x.options.some((o) => o.id === "spike" && !o.legal))) cases.push([off, clockOf("spike")]);
    for (const [at, clock] of cases) {
      warn.mockClear();
      const r = await home(at, timed(at, clock as Clock));
      expect(r.one("home-clock")).toBeUndefined();
      expect(r.rows().filter((x) => /^[123]$/.test(x.key))).toHaveLength(3);
      r.key("4");
      expect(r.noted()).toEqual([]);
      expect(warn).toHaveBeenCalled();
    }
  });

  it("a sentence that can't be read leaves the line without it", async () => {
    const s = open(plain());
    const r = await home(s, timed(s, { ...clockOf("kneel"), parts: {} } as Clock));
    expect(r.one("home-clock")?.textContent).toBe("Clock: kneel.");
    expect(warn).toHaveBeenCalled();
  });

  it("advice that comes once the player is past Home puts no note under the pointer, and is there again on Home", async () => {
    const s = open(plain());
    const r = await start(s);
    r.key("4");
    const was = JSON.stringify(r.notes());
    await r.advise(timed(s, clockOf("kneel")));
    expect(JSON.stringify(r.notes())).toBe(was);
    r.key("Escape");
    expect(r.one("home-clock")?.textContent).toBe(LINE.kneel);
  });

  it("T keeps the longest note's room from the start, unseen and unread", async () => {
    const s = plain();
    const r = await start(s);
    const room = (): string | undefined => r.all().find((e) => e.dataset["key"] === "T")?.querySelector(".pick-room")?.textContent;
    const at = room();
    expect(at).toMatch(new RegExp(`\\d left, ${NOTE}`));
    expect(r.noted()).toEqual([]);
    expect(r.all().find((e) => e.has("pick-room"))?.getAttribute("aria-hidden")).toBe("true");
    await r.advise(timed(s, clockOf("timeout")));
    expect(room()).toBe(at);
    expect(r.noted()).toEqual(["T"]);
  });
});

describe("All calls on Home leads to the clock's row", () => {
  it("it keeps the note's room from the start where the clock can be called, and has none where it can't", async () => {
    const s = open(plain());
    const r = await start(s);
    const four = (): FakeEl | undefined => r.all().find((e) => e.dataset["key"] === "4");
    const room = four()?.querySelector(".pick-room");
    expect([room?.textContent, room?.getAttribute("aria-hidden"), r.notes()["4"]]).toEqual([`(Clock, ${NOTE})`, "true", ""]);
    const before = r.rows().map((x) => [x.key, x.label, x.on]);
    for (const action of ["kneel", "spike", "hurryUp", "runClock"] as const) {
      const got = await home(s, timed(s, clockOf(action)));
      expect(got.notes()["4"]).toBe(`Clock, ${NOTE}`);
      expect(got.rows().map((x) => [x.key, x.label, x.on])).toEqual(expect.arrayContaining(before));
    }
    expect((await start(defense())).all().find((e) => e.dataset["key"] === "4")?.querySelector(".pick-note")).toBeNull();
    const closed = { ...s.request, screens: s.request.screens.map((x) => ({ ...x, options: x.options.map((o) => (o.id === "clock" ? { ...o, legal: false } : o)) })) } as DecisionRequest;
    const none = await start({ ...s, request: closed, step: { ...s.step, request: closed } });
    expect(none.all().find((e) => e.dataset["key"] === "4")?.querySelector(".pick-note")).toBeNull();
  });
});

describe("the try and Continue (FS3)", () => {
  it("the try: the note on the advised row, its reason under the rows, W with a tab per option, and no percentage", async () => {
    const seen = new Set<string>();
    const tries = scenes.filter((s) => s.request.kind === "try");
    const flipped = tries.slice(0, 1).map((s) => ({ ...s, advice: { ...s.advice, decision: { ...s.advice.decision, options: [...(s.advice.decision?.options ?? [])].reverse() } as Recommendation["decision"] } }));
    for (const s of [...tries, ...flipped]) {
      const r = await start(s);
      expect(r.noted()).toEqual([]);
      const rows = r.rows().map((x) => [x.key, x.label, x.on]);
      await r.advise();
      const best = s.advice.decision?.options[0] as Option & { id: string };
      const key = best.id === "extraPoint" ? "1" : "2";
      seen.add(best.id);
      expect(r.noted()).toEqual([key]);
      expect(r.rows().map((x) => [x.key, x.label, x.on])).toEqual(rows);
      expect(r.said().startsWith(best.id === "extraPoint" ? "Kick extra point: " : "Go for two: ")).toBe(true);
      expect(r.words()).not.toMatch(PERCENT);
      r.key("w");
      expect(r.tabs()).toEqual(["1 Kick extra point", "2 Go for two"]);
      expect(r.answers()).toEqual([]);
      // On the sheet 1 and 2 change its tab; they call nothing.
      r.key("2", "1", "Escape");
      expect(r.sheet()).toBeNull();
      expect(r.answers()).toEqual([]);
      r.key("1");
      expect(r.answers()).toEqual([["extraPoint"]]);
    }
    expect([...seen].sort()).toEqual(["extraPoint", "goForTwo"]);
  });

  it("the try with its best option off has no note; empty or broken advice leaves today's rows, and W does nothing", async () => {
    const s = onTry();
    const [first, ...rest] = s.advice.decision?.options ?? [];
    const off = await home(s, { ...s.advice, decision: { ...s.advice.decision, options: [{ ...first, path: ["nothing"] }, ...rest] } as Recommendation["decision"] });
    expect(off.noted()).toEqual([]);
    expect(off.said()).toBe("");
    for (const bad of [null, { ...s.advice, decision: null }, { plays: 3 } as unknown as Recommendation]) {
      const r = await home(s, bad);
      expect([r.noted(), r.said(), r.rows().map((x) => x.key)]).toEqual([[], "", (await start(s, false)).rows().map((x) => x.key)]);
      r.key("w");
      expect(r.sheet()).toBeNull();
    }
  });

  it("a late reply still fills in the kept places of the try and Continue, and calls or moves nothing", async () => {
    for (const s of [onTry(), wait()]) {
      const r = await start(s);
      const rows = r.rows().map((x) => [x.key, x.label, x.on]);
      r.key("ArrowDown");
      const at = r.shown();
      vi.advanceTimersByTime(3000);
      await r.advise(s.request.kind === "try" ? s.advice : timed(s, clockOf("timeout")));
      expect(r.noted()).toHaveLength(1);
      expect([r.shown(), r.rows().map((x) => [x.key, x.label, x.on]), r.answers()]).toEqual([at, rows, []]);
    }
  });

  it("Continue: the clock's line and T's note, no Why, and Space still only goes on", async () => {
    const s = wait();
    const r = await start(s);
    expect([r.said(), r.noted()]).toEqual(["", []]);
    await r.advise(timed(s, clockOf("timeout")));
    expect(r.said()).toBe(LONGEST.clock.line);
    expect(r.noted()).toEqual(["T"]);
    r.key("w");
    expect(r.sheet()).toBeNull();
    expect(r.answers()).toEqual([]);
    r.key(" ");
    expect(r.answers()).not.toContainEqual(["timeout"]);
    const none = await home(s, timed(s, null));
    expect([none.said(), none.noted()]).toEqual(["", []]);
  });

  it("the place under the rows is the same before and after, and the longest line the coordinators gave fits its room", async () => {
    let longest = 0;
    for (const s of scenes.filter((x) => x.request.kind === "try")) {
      const r = await start(s);
      const at = r.one("home-cand")?.textContent;
      expect(at).toBe(LONGEST.try.line);
      await r.advise();
      expect(r.one("home-cand")?.textContent).toBe(at);
      longest = Math.max(longest, r.said().length);
    }
    expect(longest).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(LONGEST.try.line.length);
  });

  it("off, the try and Continue say nothing of a coordinator and ask nothing", async () => {
    for (const s of [onTry(), wait()]) {
      const r = await start(s, false);
      await r.advise(timed(s, clockOf("timeout")));
      expect(r.words()).not.toContain("coordinator");
      expect(r.one("pick-note") ?? r.one("advice-under")).toBeUndefined();
      expect(r.sent.some((m) => m.t === "recommend")).toBe(false);
    }
  });
});

describe("the mouse: a kick, a kneel or a timeout is never a double click away", () => {
  /** A press and release on the row with this key, wherever it is now: `n` is the browser's click count. */
  const click = (r: Rig, key: string, n: number): void => {
    Object.assign(r.h.app, { rowKeyAt: () => key, tileAt: () => null, releaseTile: () => undefined });
    const e = { button: 0, detail: 0, pointerType: "mouse", target: null, preventDefault: () => undefined };
    r.h.call("rowDown", e);
    r.h.call("restOfPick", { ...e, detail: n });
    r.h.call("rowUp", e);
  };

  it("the second click on All calls, Clock, Kick or Go for two picks nothing on the screen it opened; a click of its own does", async () => {
    const s = open(find((x) => kicks(x) && legal(x.request, "timeout")));
    for (const under of ["T", "1", "2", "3"]) {
      const r = await home(s, timed(s, clockOf("kneel")));
      click(r, "4", 1);
      const [screen, sent] = [r.screen(), r.sent.length];
      expect(screen).toBe("offense.playType");
      for (const n of [2, 3]) click(r, under, n);
      expect([r.screen(), r.sent.length]).toEqual([screen, sent]);
      for (const id of ["clock", "kick"]) {
        const key = r.rows().find((x) => x.option === id)?.key as string;
        click(r, key, 1);
        expect(r.screen()).toBe(`offense.${id}`);
        click(r, under, 2);
        expect([r.screen(), r.answers()]).toEqual([`offense.${id}`, []]);
        r.key("Escape");
      }
    }
    const two = await home(onTry());
    click(two, "2", 1);
    click(two, "1", 2);
    expect(two.answers()).toEqual([]);
    click(two, "1", 1);
    expect(two.answers()).toHaveLength(1);
  });

  it("a double click that began on a screen with no coordinator picks nothing on Home either, until 1000 ms after Home came", async () => {
    const s = open(plain());
    // Continue with no timeout to take, which asks for no advice.
    const at = wait();
    const request = { ...at.request, screens: at.request.screens.map((x) => ({ ...x, options: x.options.filter((o) => o.id !== "timeout") })) } as DecisionRequest;
    const from = { ...at, request, step: { ...at.step, request } };
    for (const [wait, called] of [[100, false], [999, false], [1000, true]] as const) {
      const r = await start(from);
      expect(r.sent.some((m) => m.t === "recommend")).toBe(false);
      click(r, "1", 1);
      const sent = r.answers().length;
      await r.take(s.step);
      await r.take({ t: "recommendation", seq: s.request.seq, recommendation: s.advice });
      // The mouse goes on over what is now a pick; the count is still the browser's.
      click(r, "1", 2);
      vi.advanceTimersByTime(wait);
      click(r, "1", 3);
      expect(r.answers().length, `${wait} ms`).toBe(sent + (called ? 1 : 0));
    }
  });

  it("with Home off a double click is as it was", async () => {
    const r = await start(open(plain()), false);
    const key = r.rows().find((x) => x.option === "kick" || x.option === "clock")?.key as string;
    click(r, key, 1);
    const [screen, sent] = [r.screen(), r.sent.length];
    click(r, "1", 2);
    expect(r.screen() !== screen || r.sent.length > sent).toBe(true);
  });
});
