// Home's keys, highlight and advice in the App, from the text of
// docs/specs/m3-calling-screen-playbook-and-routes.md ("First slice", FS1 to FS3 and "States"): FS-2,
// FS-3, FS-5, FS-6, FS-9 and FS-12 to FS-15, and the screens with Home off. Real requests and real
// advice from the worker; each test delivers the replies itself, so they can come late, twice, out of
// order, for the last down or broken. The drawing is stubbed as in the Auto defense tests.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import { sessionRecord } from "@clipboard-football/sim";
import { SimClient } from "../src/engine/client";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { SaveData } from "../src/engine/session";
import type { DecisionRequest, Team } from "../src/engine/types";
import { HomeAdvice } from "../src/ui/home";
import { current, type MenuState, type Row } from "../src/ui/menu";
import type { Settings } from "../src/ui/storage";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, installFakeDom, type AppHarness, type FakeEl } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

// The States table's own words.
const COMING = "Picks are on the way.";
const NONE = "No picks for this snap.";
const WAIT = 2000;
const LEAGUE = 2026;
const HOME = "home";

/** A request as the App gets it, the advice on it, and the save that brings the worker back to it. */
interface Scene {
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly advice: Recommendation;
  readonly save: SaveData;
}

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
/** Every step of the first games from seed 601, sides in turn: three at least, and on until his side has had a try. */
const steps: Step[] = [];
const warn = vi.spyOn(console, "warn");
beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  for (let seed = 601; seed < 604 || (seed < 625 && !steps.some((s) => s.request?.kind === "try")); seed++) {
    let step = w.send({ t: "newGame", leagueSeed: LEAGUE, seed, human: seed % 2 === 0 ? "home" : "away" }).find(isStep);
    while (step?.request != null) {
      steps.push(step);
      step = w.send({ t: "answer", answer: scriptedAnswer(step.request, 3) }).find(isStep);
    }
  }
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockReset().mockImplementation(() => undefined);
});
afterEach(() => void vi.useRealTimers());

const legal = (r: DecisionRequest, id: string): boolean => r.screens[0]?.options.some((o) => o.id === id && o.legal) === true;
/** Puts the worker on the first request that fits, `skip` of them passed over, as a resumed game. */
function scene(ok: (r: DecisionRequest, s: Step) => boolean, skip = 0): Scene {
  const at = steps.filter((s) => s.save !== null && ok(s.request as DecisionRequest, s))[skip];
  if (at === undefined) throw new Error("no such request in these games");
  const save = at.save as SaveData;
  const step = w.send({ t: "resume", save }).find(isStep) as Step;
  const request = step.request as DecisionRequest;
  return { step, request, advice: w.recommend(request.seq) as Recommendation, save };
}
/** An offense call that can be repeated, stopped with a timeout, and has three plays and no kick. */
const full = (kind: "offenseCall" | "defenseCall" = "offenseCall", skip = 0): Scene => {
  for (let i = skip; i < skip + 30; i++) {
    const s = scene((r) => r.kind === kind && legal(r, "sameCall") && legal(r, "timeout") && !(r.kind === "defenseCall" && r.onTry), i);
    if (s.advice.plays.length === 3 && s.advice.decision === null) return s;
  }
  throw new Error("no such call");
};

class Rig {
  readonly sent: ToWorker[] = [];
  readonly h: AppHarness;
  prevented = 0;
  constructor(first: Step, on = true, settings: Partial<Settings> = {}, reasons = true) {
    installFakeDom();
    this.h = appHarness({ matchup: first.matchup, human: first.human, settings: { defense: "played", autoAdvance: "off", ...settings } });
    const { reasons: words, ...bare } = ready.ui;
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.game(), hold: () => null }), {
      ui: reasons ? { ...bare, reasons: words } : bare,
      game: null,
      home: new HomeAdvice(on),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
  }
  game(): GameNow & { menu: MenuState | null } {
    return this.h.app["game"] as unknown as GameNow & { menu: MenuState | null };
  }
  async take(m: FromWorker): Promise<this> {
    this.h.call("onWorker", m);
    await flush();
    return this;
  }
  /** A game saved at the half opens on Halftime again, over the kickoff: its Continue goes on to the request. */
  async continueHalftime(): Promise<this> {
    if (this.top() !== "halftime") return this;
    this.key("Enter");
    await flush();
    return this;
  }
  advise(seq: number, recommendation: unknown): Promise<this> {
    return this.take({ t: "recommendation", seq, recommendation: recommendation as Recommendation | null });
  }
  key(k: string, repeat = false, more: object = {}): this {
    this.h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => void this.prevented++, ...more });
    return this;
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
  top(): string | undefined {
    return (this.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id;
  }
  asks(): number[] {
    return this.sent.flatMap((m) => (m.t === "recommend" ? [m.seq] : []));
  }
  /** Every message that answers the request, Auto's included. */
  answers(): (readonly string[] | "auto")[] {
    return this.sent.flatMap((m) => (m.t === "answer" ? [m.answer.path] : m.t === "autoAnswer" ? ["auto" as const] : []));
  }
  panel(): FakeEl[] {
    return this.h.call<FakeEl[]>("gamePanel").flatMap((e) => [e, ...e.all()]);
  }
  line(): string | undefined {
    return this.panel().find((e) => e.has("home-line"))?.textContent;
  }
  picks(): Row[] {
    return this.rows().filter((r) => /^[123]$/.test(r.key));
  }
  /** What a player sees of Home: screen, highlight, line, picks. */
  see(): unknown[] {
    return [this.screen(), this.shown(), this.line(), this.picks().map((r) => r.label)];
  }
  /** Sends the last answer to the worker (its game must be this one) and brings back its step. */
  async play(): Promise<Step> {
    const last = this.sent.filter((m) => m.t === "answer" || m.t === "autoAnswer").at(-1) as ToWorker;
    const step = w.send(last).find(isStep);
    if (step === undefined) throw new Error("no step");
    await this.take(step);
    return step;
  }
}
const open = (s: Scene, on = true, settings: Partial<Settings> = {}, reasons = true): Promise<Rig> => new Rig(s.step, on, settings, reasons).take(s.step);
const withPlays = (s: Scene, n: number): Recommendation => ({ ...s.advice, plays: s.advice.plays.slice(0, n) });

/** Every way the pick area can stand (States), and what its line says; null: pick 1's reason. */
const STATES: readonly (readonly [string, number, string | null, (s: Scene) => Promise<Rig>])[] = [
  ["waiting", 0, COMING, (s) => open(s)],
  ["no reply in 2 s", 0, NONE, async (s) => {
    const r = await open(s);
    vi.advanceTimersByTime(WAIT);
    return r;
  }],
  ["a null reply", 0, NONE, async (s) => (await open(s)).advise(s.request.seq, null)],
  ["a reply it can't read", 0, NONE, async (s) => (await open(s)).advise(s.request.seq, { ...s.advice, plays: [{}] })],
  ["no advice files", 0, NONE, (s) => open(s, true, {}, false)],
  ["no plays", 0, NONE, async (s) => (await open(s)).advise(s.request.seq, withPlays(s, 0))],
  ["one pick", 1, null, async (s) => (await open(s)).advise(s.request.seq, withPlays(s, 1))],
  ["two picks", 2, null, async (s) => (await open(s)).advise(s.request.seq, withPlays(s, 2))],
  ["three picks", 3, null, async (s) => (await open(s)).advise(s.request.seq, s.advice)],
];

describe("FS-5 and FS-12: every state of the pick area", () => {
  it.each(STATES)("%s: its text, and 4, 5, T, Esc and Space the same as ever", async (_name, n, says, make) => {
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = full(kind);
      let r = await make(s);
      expect([r.screen(), r.shown(), r.picks().length, r.top(), r.answers()]).toEqual([HOME, "4", n, "game", []]);
      if (says === null) expect(r.line()).toContain(`${r.picks()[0]?.label}: `);
      else expect(r.line()).toBe(says);
      expect(r.rows().filter((x) => !/^[123]$/.test(x.key)).map((x) => `${x.key} ${x.on}`).sort()).toEqual(["4 true", "5 true", "Esc true", "T true"]);

      // A number with no pick does nothing at all; Space never does, and the browser doesn't get it.
      const was = r.see();
      for (const k of ["1", "2", "3"].slice(n)) r.key(k).key(k, true);
      const before = r.prevented;
      r.key(" ").key(" ", true);
      expect(r.prevented).toBe(before + 2);
      expect([r.see(), r.answers()]).toEqual([was, []]);

      // 4, and Esc back: Home as it was.
      r.key("4");
      expect(r.screen()).toBe(kind === "offenseCall" ? "offense.playType" : s.request.screens[0]?.id);
      r.key("Escape");
      expect([r.see(), r.top()]).toEqual([was, "game"]);
      // Esc on Home is the pause menu.
      expect(r.key("Escape").top()).toBe("pause");
      expect(r.answers()).toEqual([]);

      // 5 shows, Enter calls. T acts at once.
      r = await make(s);
      r.key("5");
      expect([r.shown(), r.answers()]).toEqual(["5", []]);
      expect(r.key("Enter").answers()).toEqual([["sameCall"]]);
      r = await make(s);
      expect(r.key("t").answers()).toEqual([["timeout"]]);
    }
  });

  it("a number with no pick, and Space, don't count as touching Home: a late reply still fills in", async () => {
    const s = full();
    const r = await open(s);
    vi.advanceTimersByTime(WAIT);
    r.key("1").key("3").key(" ");
    await r.advise(s.request.seq, s.advice);
    expect([r.shown(), r.picks().length]).toEqual(["4", 3]);
  });

  it("broken advice: no picks or no sentence, one warning at least, never a dialog, and a call still goes out", async () => {
    const s = full();
    const [p] = s.advice.plays as [Recommendation["plays"][number]];
    const broken: readonly (readonly [string, unknown])[] = [
      ["no confidence", { ...p, confidence: undefined }],
      ["confidence 4", { ...p, confidence: 4 }],
      ["no path", { ...p, path: undefined }],
      ["no reason", { ...p, reason: undefined }],
      ["no call", { ...p, call: undefined }],
      ["an unknown template", { ...p, reason: { ...p.reason, template: "no.such" } }],
      ["no parts", { ...p, reason: { factor: "situation", template: "situation.other", parts: {} } }],
    ];
    for (const [what, bad] of broken) {
      warn.mockClear();
      const r = await open(s);
      await r.advise(s.request.seq, { ...s.advice, plays: [bad, ...s.advice.plays.slice(1)] });
      const said = r.line() ?? "";
      expect(said === NONE || said === `${r.picks()[0]?.label}: no reason to show.`, `${what}: ${said}`).toBe(true);
      expect(warn.mock.calls.length, what).toBeGreaterThan(0);
      expect(JSON.stringify(r.rows()), what).not.toMatch(/undefined|NaN/);
      expect([r.screen(), r.shown(), r.top()], what).toEqual([HOME, "4", "game"]);
      expect(r.key("5").key("Enter").answers(), what).toEqual([["sameCall"]]);
    }
  });

  it("all three picks illegal: none shown, and it says so", async () => {
    const s = full();
    const r = await open(s);
    await r.advise(s.request.seq, { ...s.advice, plays: s.advice.plays.map((p) => ({ ...p, path: ["formation"] })) });
    expect(r.see()).toEqual([HOME, "4", NONE, []]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it("the middle pick illegal: 2 is what was 3, and that is what 2, Enter sends", async () => {
    const s = full();
    const [a, b, c] = s.advice.plays as [Recommendation["plays"][number], Recommendation["plays"][number], Recommendation["plays"][number]];
    const r = await open(s);
    await r.advise(s.request.seq, { ...s.advice, plays: [a, { ...b, path: [...b.path, "x"] }, c] });
    expect(r.picks().map((x) => x.key)).toEqual(["1", "2"]);
    expect(r.key("3").shown()).toBe("4");
    expect(r.key("2").key("Enter").answers()).toEqual([c.path]);
  });
});

describe("FS-2 and FS-3: a number shows, Enter calls", () => {
  it("no single key sends an answer from Home at rest but T, on either side of the ball", async () => {
    const keys = [..."abcdefghijklmnopqrstuvwxyz0123456789 ,.-=/;'[]`", "S", "Q", "W", "D", "Enter", "Escape", "Backspace", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Delete", "F1"];
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = full(kind);
      for (const k of keys) {
        // A hands the defense to Auto, which answers: that is what it is for (FS3), and not a call of his.
        if (kind === "defenseCall" && k === "a") continue;
        const r = await open(s);
        await r.advise(s.request.seq, s.advice);
        r.key(k);
        for (let i = 0; i < 10; i++) r.key(k, true);
        expect(r.answers(), `${kind} ${k}`).toEqual(k === "t" ? [["timeout"]] : []);
      }
    }
  });

  it("each number shows its pick and its reason; Enter sends the one shown last, once", async () => {
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = full(kind);
      for (const last of ["1", "2", "3"]) {
        const r = await open(s);
        await r.advise(s.request.seq, s.advice);
        for (const k of ["3", "1", "5", "2", last, last]) {
          r.key(k);
          expect(r.shown()).toBe(k);
          // FS2: on 5 the line is pick 1's reason.
          const about = r.picks()[k === "5" ? 0 : Number(k) - 1]?.label;
          expect(r.line()?.startsWith(`${about}: `), `${k}: ${r.line()}`).toBe(true);
        }
        expect(r.answers()).toEqual([]);
        r.key("Enter");
        for (let i = 0; i < 10; i++) r.key("Enter", true);
        // The answer is out: nothing more until the next request.
        r.key("Enter").key("1").key("t");
        expect(r.answers()).toEqual([s.advice.plays[Number(last) - 1]?.path]);
      }
    }
  });

  it("the arrows reach every row and call nothing; the line is that row's pick, else pick 1", async () => {
    const s = full();
    const r = await open(s);
    await r.advise(s.request.seq, s.advice);
    const seen = new Set<string | undefined>();
    for (let i = 0; i < 7; i++) {
      seen.add(r.key("ArrowRight").shown());
      const n = Number(r.shown());
      expect(r.line()?.startsWith(`${r.picks()[n >= 1 && n <= 3 ? n - 1 : 0]?.label}: `)).toBe(true);
    }
    expect([...seen].sort()).toEqual(["1", "2", "3", "4", "5", "Esc", "T"]);
    expect(r.answers()).toEqual([]);
  });

  it("Same call with nothing to repeat: 5 shows why, Enter on it sends nothing", async () => {
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = scene((r) => r.kind === kind && !legal(r, "sameCall"));
      const r = await open(s);
      await r.advise(s.request.seq, s.advice);
      const pick1 = r.line();
      r.key("5");
      expect(r.shown()).toBe("5");
      expect(r.line()).toMatch(/^Same call.*: .+/);
      expect(r.line()).not.toBe(pick1);
      r.key("Enter");
      expect([r.answers(), r.screen(), r.h.app["status"]]).toEqual([[], HOME, expect.stringMatching(/.+/)]);
      // Moving on brings the picks' own line back.
      expect(r.key("1").line()).toBe(pick1);
    }
  });

  it("a click that assistive tech makes on a card calls it; a pointer's own click event doesn't call it twice", async () => {
    const s = full();
    const r = await open(s);
    await r.advise(s.request.seq, s.advice);
    const card = (k: string): FakeEl => r.panel().find((e) => e.tagName === "button" && e.dataset["key"] === k) as FakeEl;
    card("2").fire("click", { detail: 1 });
    expect(r.answers()).toEqual([]);
    card("2").click();
    expect(r.answers()).toEqual([s.advice.plays[1]?.path]);
  });

  it("a key held through a call doesn't touch the next Home: Enter on a pick, and T", async () => {
    for (const first of ["1", "T"]) {
      const s = full();
      const r = await open(s);
      await r.advise(s.request.seq, s.advice);
      const held = first === "T" ? "t" : "Enter";
      if (first === "1") r.key("1");
      r.key(held);
      expect(r.answers()).toHaveLength(1);
      const next = await r.play();
      for (let i = 0; i < 30; i++) r.key(held, true);
      expect(r.answers(), held).toHaveLength(1);
      // FS3: the request after a timeout is asked about afresh.
      if (first === "T") {
        expect(next.request?.kind).toBe("offenseCall");
        expect(r.asks()).toEqual([s.request.seq, next.request?.seq]);
        expect([r.screen(), r.shown(), r.line()]).toEqual([HOME, "4", COMING]);
      }
    }
  });
});

describe("FS-6: picks arriving", () => {
  it("leave the highlight on whichever row it is, by its key and its place on the screen", async () => {
    const s = full();
    for (const row of ["4", "5", "T", "Esc"]) {
      const r = await open(s);
      for (let i = 0; i < 5 && r.shown() !== row; i++) r.key("ArrowRight");
      expect(r.shown()).toBe(row);
      await r.advise(s.request.seq, s.advice);
      expect([r.screen(), r.shown(), r.picks().length, r.answers()]).toEqual([HOME, row, 3, []]);
      const lit = r.panel().filter((e) => e.tagName === "button" && e.has("hl")).map((e) => e.dataset["key"]);
      expect(lit).toEqual([row]);
    }
  });

  it("while he is deep in All calls: the screen, its rows and the next key are as they were", async () => {
    const s = full();
    const r = await open(s);
    r.key("4").key("1").key("ArrowDown");
    const was = [r.screen(), r.shown(), JSON.stringify(r.rows())];
    await r.advise(s.request.seq, s.advice);
    expect([r.screen(), r.shown(), JSON.stringify(r.rows())]).toEqual(was);
    expect(r.line()).toBeUndefined();
    expect(r.answers()).toEqual([]);
  });

  it("over the game log or the pause menu: that stays open, and Home has them after", async () => {
    const s = full();
    for (const k of ["l", "Escape"]) {
      const r = await open(s);
      r.key(k);
      const top = r.top();
      expect(top).not.toBe("game");
      await r.advise(s.request.seq, s.advice);
      expect([r.top(), r.answers()]).toEqual([top, []]);
      r.h.call("back");
      expect([r.screen(), r.shown(), r.picks().length, r.asks()]).toEqual([HOME, "4", 3, [s.request.seq]]);
    }
  });
});

describe("FS-12 and FS-13: replies late, twice, out of order, or for the last down", () => {
  /** Home on one call, answered before its advice came, then on the request after it. */
  async function twoDowns(): Promise<{ r: Rig; old: Scene; next: DecisionRequest; advice: Recommendation }> {
    for (let i = 0; i < 40; i += 3) {
      const old = full("offenseCall", i);
      const r = await open(old);
      r.key("t");
      const { request } = await r.play();
      if (request?.kind !== "offenseCall") continue;
      return { r, old, next: request, advice: w.recommend(request.seq) as Recommendation };
    }
    throw new Error("no two calls in a row");
  }
  /** The last down's advice, marked so it can't pass for this one's. */
  const stale = (s: Scene): Recommendation => ({ ...s.advice, plays: s.advice.plays.slice(0, 1) });

  it("the last down's reply doesn't show on this one, and this one's still does", async () => {
    const { r, old, next, advice } = await twoDowns();
    await r.advise(old.request.seq, stale(old));
    expect(r.see()).toEqual([HOME, "4", COMING, []]);
    await r.advise(next.seq, advice);
    expect(r.picks()).toHaveLength(3);
  });

  it("this one's first, then the last down's, then this one's again: nothing changes after the first", async () => {
    const { r, old, next, advice } = await twoDowns();
    await r.advise(next.seq, advice);
    r.key("2");
    const was = r.see();
    await r.advise(old.request.seq, stale(old));
    await r.advise(next.seq, { ...advice, plays: advice.plays.slice(0, 1) });
    await r.advise(next.seq, null);
    await r.advise(next.seq + 1, advice);
    expect(r.see()).toEqual(was);
    expect(r.key("Enter").answers().at(-1)).toEqual(advice.plays[1]?.path);
  });

  it("the last down's 2 seconds don't run out on this one", async () => {
    const s = full();
    const r = await open(s);
    vi.advanceTimersByTime(WAIT - 100);
    r.key("t");
    await r.play();
    vi.advanceTimersByTime(200);
    expect(r.line()).toBe(COMING);
    vi.advanceTimersByTime(WAIT - 201);
    expect(r.line()).toBe(COMING);
    vi.advanceTimersByTime(1);
    expect(r.line()).toBe(NONE);
  });

  it("a reply after his answer went out sends nothing and shows nothing", async () => {
    const s = full();
    const r = await open(s);
    r.key("5").key("Enter");
    await r.advise(s.request.seq, s.advice);
    expect([r.answers(), r.rows()]).toEqual([[["sameCall"]], []]);
  });

  it("the same game opened again: the first opening's reply isn't the second's", async () => {
    const s = full();
    const r = await open(s);
    await r.take({ ...s.step, resumed: true });
    expect(r.asks()).toEqual([s.request.seq, s.request.seq]);
    await r.advise(s.request.seq, stale(s));
    expect(r.line()).toBe(COMING);
    await r.advise(s.request.seq, s.advice);
    expect(r.picks()).toHaveLength(3);
  });

  it("quick play, a franchise and quick play again, all on one seq: each reply goes to the game that asked", () => {
    const s = full();
    const words = { labels: {}, presetPackage: {}, reasons: ready.ui.reasons as NonNullable<typeof ready.ui.reasons>, rosters: { mine: s.step.matchup[s.step.human].pool.players, theirs: s.step.matchup[s.step.human === "home" ? "away" : "home"].pool.players } };
    const h = new HomeAdvice(true);
    const [quick, franchise, again] = [{}, {}, {}];
    for (const game of [quick, franchise, again]) h.ask({ game, request: s.request, words, send: () => undefined, onLate: () => undefined });
    expect([h.reply(s.request.seq, withPlays(s, 1)), h.reply(s.request.seq, withPlays(s, 2))]).toEqual([false, false]);
    expect(h.picks(again, s.request)).toEqual([]);
    expect(h.reply(s.request.seq, s.advice)).toBe(true);
    expect([quick, franchise, again].map((g) => h.picks(g, s.request).length)).toEqual([0, 0, 3]);
  });

  it("a reply with no game on the screen does nothing", async () => {
    const s = full();
    const r = await open(s);
    Object.assign(r.h.app, { game: null });
    await r.advise(s.request.seq, s.advice);
    expect(r.h.app["game"]).toBeNull();
  });
});

describe("the worker's handle", () => {
  function client(): { got: FromWorker[]; post(data: unknown): void } {
    const got: FromWorker[] = [];
    const worker = { postMessage: vi.fn(), onmessage: null as ((e: { data: unknown }) => void) | null };
    vi.stubGlobal("Worker", function () {
      return worker;
    });
    new SimClient((m) => void got.push(m), () => undefined);
    return { got, post: (data) => worker.onmessage?.({ data }) };
  }

  it("any advice of the wrong shape becomes no advice for that request, with a warning", () => {
    const { advice } = full();
    for (const recommendation of [undefined, 7, "x", [], {}, { ...advice, plays: null }, { ...advice, plays: [3] }, { ...advice, coach: undefined }, { ...advice, decision: {} }, { ...advice, closeCall: "no" }]) {
      warn.mockClear();
      const c = client();
      c.post({ t: "recommendation", seq: 12, recommendation });
      expect(c.got, JSON.stringify(recommendation)).toEqual([{ t: "recommendation", seq: 12, recommendation: null }]);
      expect(warn).toHaveBeenCalledTimes(1);
    }
  });

  it("a recommendation without a usable seq is never a dialog", () => {
    for (const seq of [undefined, "12", 1.5]) {
      const c = client();
      c.post({ t: "recommendation", seq, recommendation: null });
      expect(c.got.filter((m) => m.t === "simError"), String(seq)).toEqual([]);
    }
  });
});

describe("FS-9: each kind of request", () => {
  /** The first request of each kind in the games, and a dead ball with and without a timeout to call. */
  const kindOf = (r: DecisionRequest): string => (r.kind === "continue" ? `continue, timeout ${legal(r, "timeout") ? "legal" : r.screens[0]?.options.some((o) => o.id === "timeout") === true ? "off" : "absent"}` : r.kind === "defenseCall" && r.onTry ? "defense on a try" : r.kind);

  it("opens on its own screen and asks only where there is advice", async () => {
    const found = new Map<string, Step>();
    for (const s of steps) {
      const k = kindOf(s.request as DecisionRequest);
      if (s.save !== null && !found.has(k)) found.set(k, s);
    }
    expect([...found.keys()]).toEqual(expect.arrayContaining(["offenseCall", "defenseCall", "defense on a try", "try", "continue, timeout legal", "continue, timeout off", "kickoff", "penalty"]));
    for (const [k, at] of found) {
      const step = w.send({ t: "resume", save: at.save as SaveData }).find(isStep) as Step;
      const request = step.request as DecisionRequest;
      const r = await new Rig(step).take(step);
      await r.continueHalftime();
      const home = ["offenseCall", "defenseCall", "defense on a try"].includes(k);
      const asks = home || k === "try" || k === "continue, timeout legal";
      expect([r.screen(), r.asks()], k).toEqual([home ? HOME : request.screens[0]?.id, asks ? [request.seq] : []]);
      // No empty advice area on today's screens.
      expect(r.line() !== undefined, k).toBe(home);
      expect(r.answers(), k).toEqual([]);
    }
  });

  it("the try: today's two rows, whose keys don't call a two-point play; Home after Go for two, Esc Back to them", async () => {
    const s = scene((r) => r.kind === "try");
    const r = await open(s);
    await r.advise(s.request.seq, s.advice);
    expect(r.rows().map((x) => x.key).filter((k) => /\d/.test(k))).toEqual(["1", "2"]);
    r.key("2");
    expect([r.screen(), r.shown(), r.rows().map((x) => x.key).sort()]).toEqual([HOME, "4", ["1", "2", "3", "4", "5", "Esc"]]);
    expect(r.rows().find((x) => x.key === "Esc")?.label).toBe("Back");
    for (const k of ["1", "2", "3"]) r.key(k).key(k, true).key(" ");
    r.key("t");
    expect(r.answers()).toEqual([]);
    r.key("4").key("Escape");
    expect(r.screen()).toBe(HOME);
    r.key("Escape");
    expect([r.screen(), r.top()]).toEqual([s.request.screens[0]?.id, "game"]);
    r.key("2").key("3").key("Enter");
    expect(r.answers()).toEqual([s.advice.plays[2]?.path]);
    expect(s.advice.plays[2]?.path[0]).toBe("goForTwo");
    expect(r.asks()).toEqual([s.request.seq]);
  });

  it("Auto on defense and auto-advance answer without asking", async () => {
    const defense = full("defenseCall");
    let r = await open(defense, true, { defense: "auto" });
    vi.advanceTimersByTime(5000);
    expect(r.asks()).toEqual([]);
    expect(r.screen()).toBeNull();
    // The player's own call is still asked about with the defense on Auto.
    const offense = full();
    r = await open(offense, true, { defense: "auto" });
    expect([r.screen(), r.asks()]).toEqual([HOME, [offense.request.seq]]);
  });

  it("a dead ball he could stop: asked about, or continued by auto-advance, never both", async () => {
    const stops = steps.filter((s) => s.request?.kind === "continue" && legal(s.request, "timeout")).slice(0, 25);
    const seen = { asked: 0, continued: 0 };
    for (const step of stops) {
      const r = await new Rig(step, true, { autoAdvance: "all" }).take(step);
      vi.advanceTimersByTime(5000);
      await flush();
      expect(r.asks().length + r.answers().length, `request ${step.request?.seq}`).toBe(1);
      expect(r.asks().length === 1).toBe(r.screen() !== null);
      seen[r.asks().length === 1 ? "asked" : "continued"]++;
    }
    expect(seen.continued).toBeGreaterThan(0);
  });

  it("asks once however often the pause menu, the log and the last play open and close", async () => {
    const s = full();
    const r = await open(s);
    for (const k of ["Escape", "l", "d", "Escape"]) {
      r.key(k);
      if (r.top() !== "game") r.h.call("back");
    }
    await r.advise(s.request.seq, s.advice);
    r.key("4").key("1").key("Escape").key("Escape");
    expect([r.asks(), r.see().slice(0, 2), r.picks().length]).toEqual([[s.request.seq], [HOME, "4"], 3]);
  });
});

describe("FS-14: the game is the same with advice asked for or not", () => {
  it("from the away side, picks called by key, replies a down late or lost", async () => {
    const seed = 611;
    const human: Team = "away";
    const first = w.send({ t: "newGame", leagueSeed: LEAGUE, seed, human }).find(isStep) as Step;
    const r = await new Rig(first).take(first);
    let [calls, asked] = [0, 0];
    let late: FromWorker[] = [];
    for (let i = 0; i < 1500; i++) {
      const stack = r.h.app["stack"] as unknown as { id: string; done?: () => void }[];
      while (stack.length > 1) stack.pop()?.done?.();
      await flush();
      const { request } = r.game();
      if (request === null) break;
      const reply = r.asks().length > asked ? w.send({ t: "recommend", seq: request.seq }) : [];
      asked = r.asks().length;
      if (i % 3 === 0) late = reply;
      else {
        for (const m of [...late, ...reply]) await r.take(m);
        late = [];
      }
      const sent = r.answers().length;
      if (r.screen() === HOME && r.picks().length > 0) {
        r.key(String(1 + (i % r.picks().length))).key("Enter");
        calls++;
      } else {
        r.h.call("sendAnswer", r.game(), scriptedAnswer(request, 4));
        r.game().menu = null;
      }
      expect(r.answers().length).toBe(sent + 1);
      await r.play();
    }
    expect(r.game().request).toBeNull();
    expect(calls).toBeGreaterThan(40);
    const record = (): string => {
      const g = w.quick();
      return g === null ? "" : JSON.stringify(sessionRecord(g.session, g.setup, g.kit));
    };
    const asked1 = record();
    w.send({ t: "newGame", leagueSeed: LEAGUE, seed, human });
    for (const m of r.sent) if (m.t === "answer") w.send(m);
    expect(asked1.length).toBeGreaterThan(1000);
    expect(record() === asked1).toBe(true);
  });
});

describe("FS-15: a resumed game, on either side of the ball", () => {
  it("saved with a pick shown or deep in All calls: opens on Home at rest, asks once, and the save has no advice", async () => {
    for (const kind of ["offenseCall", "defenseCall"] as const)
      for (const keys of [["2"], ["4", "1"]]) {
        const s = full(kind);
        const r = await open(s);
        await r.advise(s.request.seq, s.advice);
        for (const k of keys) r.key(k);
        const { save } = r.game() as unknown as { save: SaveData };
        expect(JSON.stringify(save)).not.toContain(s.advice.plays[0]?.reason.template);
        const step = w.send({ t: "resume", save }).find(isStep) as Step;
        const back = await new Rig(step).take(step);
        expect([back.see(), back.asks()]).toEqual([[HOME, "4", COMING, []], [s.request.seq]]);
      }
  });
});

describe("Home off", () => {
  it("as the App ships it: every kind of request opens today's first screen, asks nothing, and advice sent anyway changes nothing", async () => {
    const kinds = new Set<string>();
    for (const at of steps) {
      const { request } = at;
      if (request === null || at.save === null || kinds.has(request.kind)) continue;
      kinds.add(request.kind);
      const step = w.send({ t: "resume", save: at.save }).find(isStep) as Step;
      const r = new Rig(step);
      // The switch the App has when nobody turns it on.
      Object.assign(r.h.app, { home: new HomeAdvice() });
      await r.take(step);
      await r.continueHalftime();
      const before = [r.screen(), r.shown(), JSON.stringify(r.rows()), r.panel().map((e) => `${e.tagName} ${e.textContent}`).join("|")];
      expect(before[0]).toBe(request.screens[0]?.id);
      expect(before[3]).not.toMatch(/All calls|picks|coordinator's/i);
      await r.advise(request.seq, w.recommend(request.seq));
      vi.advanceTimersByTime(WAIT * 2);
      expect([r.screen(), r.shown(), JSON.stringify(r.rows()), r.panel().map((e) => `${e.tagName} ${e.textContent}`).join("|")]).toEqual(before);
      expect([r.asks(), r.line()]).toEqual([[], undefined]);
    }
    expect(kinds.size).toBeGreaterThan(5);
  });

  it("today's keys: 1 is Formation, 4 calls Same call at once, Esc is the pause menu, and 1, 1, 1, 1 calls a run", async () => {
    const s = full();
    expect((await open(s, false)).key("1").screen()).toBe("offense.formation");
    expect((await open(s, false)).key("4").answers()).toEqual([["sameCall"]]);
    expect((await open(s, false)).key("Escape").top()).toBe("pause");
    expect((await open(s, false)).key("1").key("1").key("1").key("1").answers()).toEqual([["formation", "shotgun", "run", "insideRun"]]);
    const d = await open(full("defenseCall"), false);
    expect(d.rows().map((x) => x.key)).toEqual(["1", "2", "3", "4", "5", "T", "Esc"]);
    expect(d.key("5").answers()).toEqual([["sameCall"]]);
  });
});
