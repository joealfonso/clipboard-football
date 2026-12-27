// Milestone D of docs/specs/m3-sim-through-and-speed.md: his franchise game handed over from where he
// stopped, by the hub's row 2, by Pregame's Finish it for me and by Sim ahead in the game. The worker
// alone first, then the App over it with only the drawing stubbed.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wpModelSchema, type FranchiseState, type SeasonResult } from "@clipboard-football/shared";
import { loadFranchise, readJson } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import type { DecisionAnswer, DecisionRequest, GameEvent } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { FINISH_GAME_ASK, RESTARTED_LINE, RESTARTED_REASON, type ScreenModel } from "../src/ui/screens";
import { drawingStubs, flush, installBrowser, type GameNow } from "./auto-defense-support";
import { appHarness } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

const coach = vi.hoisted(() => ({ left: Infinity }));
vi.mock("../src/engine/session", async (original) => {
  const real = await original<typeof import("../src/engine/session")>();
  return {
    ...real,
    coachAnswer: (...a: Parameters<typeof real.coachAnswer>) => {
      if (--coach.left < 0) throw new Error("forced");
      return real.coachAnswer(...a);
    },
  };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const prep = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64), wpModelSchema.parse(readJson("data/game/wp.json")));
const ME = "T05";
type Reply<K extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: K }>;
type Step = Reply<"userGame">;

class Page {
  private last: FranchiseReply | null = null;
  box: Extract<FromWorker, { t: "box" }> | null = null;
  readonly fs = new FranchiseSession(prep, (m: FromWorker) => {
    if (m.t === "franchise") this.last = structuredClone(m.res);
    if (m.t === "box") this.box = structuredClone(m);
  });
  constructor(save?: FranchiseState) {
    if (save !== undefined) this.want({ op: "load", save: structuredClone(save) }, "opened");
  }
  ask(r: FranchiseRequest): FranchiseReply {
    this.fs.handle(structuredClone(r));
    return this.last as FranchiseReply;
  }
  want<K extends FranchiseReply["op"]>(r: FranchiseRequest, op: K): Reply<K> {
    const a = this.ask(r);
    if (a.op !== op) throw new Error(`${r.op}: ${JSON.stringify(a).slice(0, 300)}`);
    return a as Reply<K>;
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  get view(): SeasonView {
    return this.want({ op: "seasonView" }, "season").view;
  }
}

const stretch = (q: DecisionRequest): FranchiseRequest => ({ op: "autoAnswerUserGame", seq: q.seq, stretch: true });
const byHand = (q: DecisionRequest, salt: number): FranchiseRequest => ({ op: "answerUserGame", answer: scriptedAnswer(q, salt) });
/** His own calls from the kickoff until `stop`, then away from the game: its save, the events shown so far and the request he left. */
function partWay(from: FranchiseState, stop: (r: Step, n: number) => boolean, salt = 3): { save: FranchiseState; events: GameEvent[]; step: Step } {
  const p = new Page(from);
  let r = p.want({ op: "startUserGame" }, "userGame");
  const events = [...r.events];
  for (let n = 0; !stop(r, n); n++) {
    if (r.request === null) throw new Error("the game ended first");
    r = p.want(byHand(r.request, salt), "userGame");
    events.push(...r.events);
  }
  return { save: structuredClone(p.state), events, step: r };
}
/** Sim ahead's End of the game from a save, one answer at a time: the whole game's events and its answers, and the franchise after it. */
function endOfGame(save: FranchiseState): { page: Page; events: GameEvent[]; result: SeasonResult; answers: DecisionAnswer[] } {
  const page = new Page(save);
  let r = page.want({ op: "startUserGame" }, "userGame");
  const events = [...r.events];
  let answers: DecisionAnswer[] = [];
  while (r.request !== null) {
    r = page.want(stretch(r.request), "userGame");
    events.push(...r.events);
    answers = [...(page.state.userGameInProgress?.log ?? answers)];
  }
  return { page, events, result: r.result as SeasonResult, answers };
}
const stored = (s: FranchiseState, id: string): SeasonResult => [...s.season.results, ...s.season.playoffs.results].find((r) => r.gameId === id) as SeasonResult;
const gameId = (s: FranchiseState): string => s.userGameInProgress?.gameId as string;

let week3: FranchiseState;
let mid: ReturnType<typeof partWay>;
let playoffs: FranchiseState;
beforeAll(() => {
  const p = new Page();
  p.ask({ op: "create", seed: 2026, userTeam: ME, draftSlot: 6, standouts: true, closeCalls: true });
  p.ask({ op: "setAutoDraft", on: true });
  p.ask({ op: "runDraft", through: "end" });
  p.want({ op: "simTo", week: 3 }, "sim");
  week3 = structuredClone(p.state);
  mid = partWay(week3, (r) => (r.state?.period ?? 0) >= 2 && r.request?.kind === "offenseCall");
  // A franchise whose team has a playoff game to play: the first team in the league that does.
  p.want({ op: "simTo", week: p.view.weeks + 1 }, "sim");
  const done = p.state;
  for (const t of done.teams) {
    const s = { ...structuredClone(done), settings: { ...done.settings, userTeam: t.id, draftSlot: null } };
    const q = new Page();
    if (q.ask({ op: "load", save: s }).op !== "opened") continue;
    if (q.state.phase === "playoffs" && q.view.userGame !== null) {
      playoffs = structuredClone(q.state);
      break;
    }
  }
  expect(playoffs, "a playoff game of his").toBeDefined();
});

describe("the worker finishes his game in progress (simGame)", () => {
  it("D2: the same digest, box score, win probability series and season stats as End of the game from that save", () => {
    const id = gameId(mid.save);
    const a = endOfGame(mid.save);
    const b = new Page(mid.save);
    const r = b.want({ op: "simGame", gameId: id }, "sim");
    expect(r).toMatchObject({ failed: null, stopped: false });
    expect(r.played.map((x) => x.gameId)).toEqual([id]);
    const [x, y] = [stored(a.page.state, id), stored(b.state, id)];
    expect(y.digest).toBe(x.digest);
    expect(y.wp).toBeDefined();
    expect(y.wp).toEqual(x.wp);
    // Everything else the game leaves: result and box score, season stats, injuries, training.
    expect(b.state).toEqual(a.page.state);
    expect(b.want({ op: "teamStats", teamId: ME }, "teamStats")).toEqual(a.page.want({ op: "teamStats", teamId: ME }, "teamStats"));
  });

  it("the same stat lines as playing the same answers by hand", () => {
    const id = gameId(mid.save);
    const { answers } = endOfGame(mid.save);
    const hand = new Page(mid.save);
    let r = hand.want({ op: "startUserGame" }, "userGame");
    const before = new Page(mid.save).want({ op: "teamStats", teamId: ME }, "teamStats");
    for (const answer of answers.slice(mid.save.userGameInProgress?.log.length)) r = hand.want({ op: "answerUserGame", answer }, "userGame");
    // The answer that ends the game is never in a save.
    if (r.request !== null) r = hand.want({ op: "answerUserGame", answer: lastAnswer(mid.save) }, "userGame");
    expect(r.request).toBeNull();
    const b = new Page(mid.save);
    b.want({ op: "simGame", gameId: id }, "sim");
    const stats = b.want({ op: "teamStats", teamId: ME }, "teamStats");
    expect(stats).toEqual(hand.want({ op: "teamStats", teamId: ME }, "teamStats"));
    expect(stats).not.toEqual(before);
    expect(b.want({ op: "leaders" }, "leaders")).toEqual(hand.want({ op: "leaders" }, "leaders"));
    expect(b.state).toEqual(hand.state);
  });

  it("D3: every event up to where he stopped is unchanged, and it isn't the game from kickoff", () => {
    const id = gameId(mid.save);
    const whole = endOfGame(mid.save);
    expect(mid.events.length).toBeGreaterThan(20);
    expect(whole.events.slice(0, mid.events.length)).toEqual(mid.events);
    const b = new Page(mid.save).want({ op: "simGame", gameId: id }, "sim").played[0] as SeasonResult;
    expect(b.score.home).toBeGreaterThanOrEqual(mid.step.state?.score.home as number);
    expect(b.score.away).toBeGreaterThanOrEqual(mid.step.state?.score.away as number);
    const kickoff = new Page(week3).want({ op: "simGame", gameId: id }, "sim").played[0] as SeasonResult;
    expect(b.digest).not.toBe(kickoff.digest);
  });

  it("left at the opening toss, it goes on from there", () => {
    const start = partWay(week3, () => true);
    const r = new Page(start.save).want({ op: "simGame", gameId: gameId(start.save) }, "sim");
    expect(r.failed).toBeNull();
    expect(r.view.inProgress).toBeNull();
  });

  it("D4: when it can't be finished the franchise is as it was, the game in progress at its last saved answer", () => {
    const id = gameId(mid.save);
    const p = new Page(mid.save);
    const undo = breakAfter(5);
    const r = p.want({ op: "simGame", gameId: id }, "sim");
    undo();
    expect(r).toMatchObject({ played: [], stopped: true, failed: { gameId: id } });
    expect(p.state).toEqual(new Page(mid.save).state);
    expect(p.state.userGameInProgress?.log).toEqual(mid.save.userGameInProgress?.log);
    // It resumes there, and can be finished once the cause is gone.
    expect(p.want({ op: "startUserGame" }, "userGame").request).toEqual(mid.step.request);
    expect(p.want({ op: "simGame", gameId: id }, "sim").failed).toBeNull();
  });

  it("D5: a playoff game is played on until someone wins, through overtime", () => {
    // His first few calls, different each time, until the coach's game from there is tied at the end.
    let overtime: FranchiseState | null = null;
    // About one of these games in 90 goes to overtime. 169 does; the rest are there for when a sim change moves it.
    for (let salt = 165; salt <= 284 && overtime === null; salt++) {
      const { save } = partWay(playoffs, (_r, n) => n === 2 + (salt % 9), salt);
      const r = new Page(save).want({ op: "simGame", gameId: gameId(save) }, "sim");
      expect(r.failed).toBeNull();
      const { score, overtime: extra } = r.played[0] as SeasonResult;
      expect(score.home).not.toBe(score.away);
      if (extra) overtime = save;
    }
    expect(overtime, "a game that went to overtime").not.toBeNull();
    const { events, result } = endOfGame(overtime as FranchiseState);
    const end = events.find((e) => e.t === "endPeriod" && e.period === 4);
    expect(end?.t === "endPeriod" && end.score.home === end.score.away).toBe(true);
    expect(result.score.home).not.toBe(result.score.away);
  });
});

/** The coach's answer that ends the game from this save, which the save's log never holds. */
function lastAnswer(save: FranchiseState): DecisionAnswer {
  const real = FranchiseSession.prototype as unknown as { step(...a: unknown[]): void };
  const step = real.step;
  let last: DecisionAnswer | undefined;
  real.step = function (this: { game: { session: { inputs: DecisionAnswer[] } } }, ...a: unknown[]) {
    last = this.game.session.inputs.at(-1);
    step.apply(this, a);
  };
  endOfGame(save);
  real.step = step;
  return structuredClone(last as DecisionAnswer);
}

/** The coach can't make his nth answer from now; returns the undo. */
function breakAfter(n: number): () => void {
  coach.left = n;
  return () => void (coach.left = Infinity);
}

// ---------------------------------------------------------------- the App

interface AppPage {
  readonly h: ReturnType<typeof appHarness>;
  readonly w: Page;
  readonly sent: FranchiseRequest[];
  /** Takes what was sent, one message at a time, and gives the App its replies. */
  reply(): Promise<void>;
  key(k: string, repeat?: boolean): void;
  /** A finger (or the mouse) down on the row with this key, held for `ms`, then up. */
  tap(k: string, pointerType?: string, ms?: number): void;
  top(): string;
  status(): string;
  rows(): string[];
  game(): GameNow;
  record(): FranchiseState;
}
/** The page loaded with this save, on the hub. */
async function hub(save: FranchiseState, before: (r: FranchiseRequest) => void = () => undefined): Promise<AppPage> {
  const g = simGame(1, "away");
  const h = appHarness({ matchup: g.matchup, human: g.human, settings: { defense: "played" } });
  const w = new Page();
  const sent: FranchiseRequest[] = [];
  const held: Extract<ToWorker, { t: "franchise" }>[] = [];
  Object.assign(h.app, drawingStubs({ animated: [], said: [], now: () => h.app["game"] as unknown as GameNow, hold: () => null }), {
    game: null,
    stack: [{ id: "title" }],
    hasSave: false,
    checking: false,
    ranks: new Map(),
    client: {
      send: (m: ToWorker) => {
        if (m.t !== "franchise") return;
        sent.push(m.req);
        held.push(m);
      },
    },
  });
  const a: AppPage = {
    h, w, sent,
    async reply() {
      for (let m = held.shift(); m !== undefined; m = held.shift()) {
        before(m.req);
        h.call("onWorker", { t: "franchise", ...(m.id === undefined ? {} : { id: m.id }), res: w.ask(m.req) });
        await flush();
      }
    },
    tap: (k, pointerType = "touch", ms = 60) => {
      const own = h.app as unknown as { clicks?: ClickPicker<unknown> };
      own.clicks ??= new ClickPicker<unknown>();
      Object.assign(h.app, { rowKeyAt: () => k, tileAt: () => null });
      const e = { button: 0, pointerType, target: null, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined };
      h.call("onRowPointerDown", e);
      vi.advanceTimersByTime(ms);
      h.call("onRowPointerUp", e);
    },
    key: (k, repeat = false) => void h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }),
    top: () => (h.app["stack"] as unknown as { id: string }[]).at(-1)?.id as string,
    status: () => h.app["status"] as unknown as string,
    rows: () => h.call<ScreenModel>("screenModel").rows.map((r) => [r.key, r.label, r.on ? "on" : "off", r.note ?? r.reason ?? ""].join("|")),
    game: () => h.app["game"] as unknown as GameNow,
    record: () => (h.app as unknown as { fr: { record: { save: FranchiseState } } }).fr.record.save,
  };
  h.call("storeFranchise", structuredClone(save));
  h.call("act", { id: "franchise" }, { key: "1", label: "", on: true, action: "franchiseContinue" });
  await a.reply();
  expect(a.top()).toBe("hub");
  return a;
}
/** Back into the game from the hub. */
async function resume(a: AppPage): Promise<void> {
  a.key("1");
  await a.reply();
  a.key("1");
  await a.reply();
  expect(["game", "halftime"]).toContain(a.top());
}
/** Pause, Sim ahead, the row: by keys. */
function sim(a: AppPage, row: string): void {
  a.key("Escape");
  if (a.top() !== "pause") a.key("Escape");
  a.key("4");
  expect(a.top()).toBe("simAhead");
  a.key(row);
}
async function out(a: AppPage): Promise<void> {
  for (let i = 0; i < 600 && a.top() === "game" && a.game().menu === null; i++) {
    vi.advanceTimersByTime(50);
    await a.reply();
  }
}
const simmedGames = (a: AppPage): string[] => a.sent.flatMap((r) => (r.op === "simGame" ? [r.gameId] : []));

/** The save as another version of the game wrote it: this one drops the game's answers (H4). */
function older(save: FranchiseState): FranchiseState {
  const held = save.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>;
  return { ...structuredClone(save), userGameInProgress: { ...held, build: { ...held.build, codeHash: "9".repeat(64) } } };
}
/** Longer than the guard on a quick second press (touch.rowGuardMs). */
const later = (): void => void vi.advanceTimersByTime(1000);

describe("a game this version starts again from kickoff, in the worker", () => {
  it("simGame refuses it until he has answered, and changes nothing", () => {
    const save = older(mid.save);
    const p = new Page(save);
    const id = gameId(save);
    const refused = (): void => {
      const before = structuredClone(p.state);
      expect(p.want({ op: "simGame", gameId: id }, "sim")).toMatchObject({ played: [], stopped: true, failed: { gameId: id } });
      expect(p.state).toEqual(before);
    };
    refused();
    // Started and shown, but nothing answered yet.
    let r = p.want({ op: "startUserGame" }, "userGame");
    refused();
    // Two answers: from here it goes on from where he stops, as End of the game does.
    for (let n = 0; n < 2; n++) r = p.want(byHand(r.request as DecisionRequest, 3), "userGame");
    const now = p.want({ op: "save" }, "saved").save;
    expect(now.userGameInProgress?.log).toHaveLength(2);
    expect(p.want({ op: "simGame", gameId: id }, "sim").failed).toBeNull();
    expect(stored(p.state, id).digest).toBe(endOfGame(now).result.digest);
  });

  it("the same when the log can't be replayed by the build that wrote it", () => {
    const held = mid.save.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>;
    const p = new Page({ ...structuredClone(mid.save), userGameInProgress: { ...held, log: [{ seq: 1, path: ["nonsense"] }, ...held.log.slice(1)] } });
    expect(p.want({ op: "startUserGame" }, "userGame").restarted).toBe(true);
    expect(p.want({ op: "simGame", gameId: held.gameId }, "sim").failed).not.toBeNull();
    expect(p.state.userGameInProgress?.log).toEqual([]);
  });
});

describe("the App", () => {
  beforeAll(() => vi.useFakeTimers());
  beforeEach(() => installBrowser());
  afterAll(() => void vi.useRealTimers());

  it.each([["week", () => mid.save], ["round", () => partWay(playoffs, (_r, n) => n === 30).save]] as const)("the hub's row 2 finishes his game first, then the rest of the %s", async (unit, save) => {
    const s = save();
    const id = gameId(s);
    const order: string[] = [];
    const a = await hub(s, (r) => {
      if (r.op === "simGame" && r.gameId !== id) order.push(a.w.state.userGameInProgress == null && stored(a.w.state, id) !== undefined ? "after" : "before");
    });
    expect(a.rows()[1]).toBe(`2|Sim the rest of the ${unit}|on|your game goes on from where you stopped`);
    a.key("2");
    expect(a.top()).toBe("weekResults");
    await a.reply();
    expect(simmedGames(a)[0]).toBe(id);
    expect(order.length).toBeGreaterThan(0);
    expect(new Set(order)).toEqual(new Set(["after"]));
    expect(stored(a.record(), id).digest).toBe(endOfGame(s).result.digest);
    expect(a.record().userGameInProgress ?? null).toBeNull();
  });

  it("D4: a failure leaves the game in progress and the others unplayed, and the status line says so", async () => {
    let undo = (): void => undefined;
    const a = await hub(mid.save, (r) => {
      if (r.op === "simGame") undo = breakAfter(5);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    a.key("2");
    const real = a.w.ask.bind(a.w);
    a.w.ask = (r) => {
      const res = real(r);
      undo();
      return res;
    };
    await a.reply();
    expect(a.status()).toBe("Your game couldn't be finished. It is still in progress where you stopped.");
    expect(simmedGames(a)).toEqual([gameId(mid.save)]);
    expect(a.w.state.season.results).toEqual(mid.save.season.results);
    expect(a.record().userGameInProgress).toEqual(mid.save.userGameInProgress);
    h1(a);
    await a.reply();
    expect(a.top()).toBe("hub");
    expect(a.rows()[0]).toMatch(/^1\|Resume the game\|on/);
    vi.restoreAllMocks();
  });
  /** Week results' Continue. */
  const h1 = (a: AppPage): void => void a.h.call("weekContinue");

  it("Finish it for me: the first press says what it means, the second finishes the game from where he stopped", async () => {
    const id = gameId(mid.save);
    const a = await hub(mid.save);
    a.key("1");
    await a.reply();
    expect(a.top()).toBe("pregame");
    expect(a.rows()[3]).toBe("4|Finish it for me|on|it goes on from where you stopped");
    // The question is under the rows, below the fold on a short phone: it is scrolled into view.
    let shown = 0;
    Object.assign(a.h.app, { revealStatus: () => void shown++ });
    a.key("4");
    expect(shown).toBe(1);
    expect(a.status()).toBe(FINISH_GAME_ASK);
    expect(simmedGames(a)).toEqual([]);
    // Too quick to be an answer: it asks again.
    a.key("4");
    expect(a.status()).toBe(FINISH_GAME_ASK);
    expect(simmedGames(a)).toEqual([]);
    later();
    a.key("4");
    // Nothing starts, repeats or leaves while it is out.
    expect(a.rows()[0]).toContain("off|finishing your game");
    a.key("4");
    a.key("1");
    a.key("Escape");
    expect(a.top()).toBe("pregame");
    await a.reply();
    expect(simmedGames(a)).toEqual([id]);
    expect(a.top()).toBe("hub");
    expect(a.status()).toMatch(/^Your coach finished the game: .+ \d+, .+ \d+\.$/);
    expect(a.rows()[0]).toContain("off|your game is final");
    expect(a.rows()[1]).toMatch(/^2\|Sim the rest of the week\|on/);
    expect(stored(a.record(), id).digest).toBe(endOfGame(mid.save).result.digest);
  });

  it("Finish it for me that fails: he is still on Pregame and can resume", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await hub(mid.save);
    a.key("1");
    await a.reply();
    a.key("4");
    later();
    a.key("4");
    const undo = breakAfter(5);
    await a.reply();
    undo();
    expect(a.status()).toBe("Your game couldn't be finished. It is still in progress where you stopped.");
    expect(a.top()).toBe("pregame");
    a.key("1");
    await a.reply();
    expect(a.game().request).toEqual(mid.step.request);
    vi.restoreAllMocks();
  });

  it.each([
    ["Your roster and back", ["2", "Escape"]],
    ["Their roster and back", ["3", "Escape"]],
    ["the hub and back", ["Escape", "1"]],
  ])("Finish it for me asks again after %s", async (_name, keys) => {
    const a = await hub(mid.save);
    a.key("1");
    await a.reply();
    a.key("4");
    for (const k of keys) {
      a.key(k);
      await a.reply();
    }
    expect(a.top()).toBe("pregame");
    expect(a.status()).toBe("");
    later();
    a.key("4");
    expect(a.status()).toBe(FINISH_GAME_ASK);
    expect(simmedGames(a)).toEqual([]);
    later();
    a.key("4");
    expect(simmedGames(a)).toEqual([gameId(mid.save)]);
  });

  describe("one press meant once", () => {
    const pregame = async (): Promise<AppPage> => {
      const a = await hub(mid.save);
      a.key("1");
      await a.reply();
      expect(a.top()).toBe("pregame");
      return a;
    };
    const paused = async (): Promise<AppPage> => {
      const a = await hub(mid.save);
      await resume(a);
      a.key("Escape");
      if (a.top() !== "pause") a.key("Escape");
      expect(a.top()).toBe("pause");
      return a;
    };
    const running = (a: AppPage): boolean => (a.game() as unknown as { run: unknown }).run != null;
    /** The key held for two seconds: the press, then the repeats. */
    const hold = (a: AppPage, k: string): void => {
      a.key(k);
      vi.advanceTimersByTime(500);
      for (let n = 0; n < 50; n++) {
        a.key(k, true);
        vi.advanceTimersByTime(30);
      }
    };

    it("4 held on Pregame asks and doesn't confirm", async () => {
      const a = await pregame();
      hold(a, "4");
      expect(a.status()).toBe(FINISH_GAME_ASK);
      expect(simmedGames(a)).toEqual([]);
      a.key("4");
      expect(simmedGames(a)).toHaveLength(1);
    });

    it("4 held on Pause opens Sim ahead and starts nothing", async () => {
      const a = await paused();
      hold(a, "4");
      expect(a.top()).toBe("simAhead");
      expect(running(a)).toBe(false);
      a.key("4");
      expect(running(a)).toBe(true);
    });

    // 60 ms on the glass, and a second finger down in time but up after the guard.
    it.each([["touch", 60], ["touch", 400], ["mouse", 60]] as const)("a fast double tap (%s, second one down for %i ms) on Finish it for me asks and doesn't confirm; a later tap does", async (pointer, ms) => {
      const a = await pregame();
      a.tap("4", pointer);
      expect(a.status()).toContain("Finish it for me?");
      vi.advanceTimersByTime(80);
      a.tap("4", pointer, ms);
      expect(simmedGames(a)).toEqual([]);
      expect(a.status()).toContain("Finish it for me?");
      later();
      a.tap("4", pointer);
      expect(simmedGames(a)).toHaveLength(1);
    });

    it.each(["touch", "mouse"] as const)("ten quick taps (%s) on Finish it for me never confirm; a later tap does", async (pointer) => {
      const a = await pregame();
      for (let n = 0; n < 10; n++) {
        a.tap("4", pointer);
        vi.advanceTimersByTime(60);
      }
      expect(simmedGames(a)).toEqual([]);
      expect(a.status()).toContain("Finish it for me?");
      later();
      a.tap("4", pointer);
      expect(simmedGames(a)).toHaveLength(1);
    });

    it.each([["touch", 60], ["touch", 400], ["mouse", 60]] as const)("a fast double tap (%s, second one down for %i ms) on Pause's Sim ahead starts nothing; a later tap does", async (pointer, ms) => {
      const a = await paused();
      a.tap("4", pointer);
      expect(a.top()).toBe("simAhead");
      vi.advanceTimersByTime(80);
      a.tap("4", pointer, ms);
      expect(a.top()).toBe("simAhead");
      expect(running(a)).toBe(false);
      later();
      a.tap("4", pointer);
      expect(running(a)).toBe(true);
    });
  });

  it.each(["1", "2"])("pressing %s on the hub as his game is finished: it is already final there", async (key) => {
    const id = gameId(mid.save);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const box: { a?: AppPage; rows?: string[] } = {};
    // The save goes out with the reply that opens the hub, before the season is read again.
    const a = await hub(mid.save, (r) => {
      if (r.op !== "save" || box.a?.top() !== "hub" || box.rows !== undefined) return;
      box.rows = box.a.rows();
      box.a.key(key);
    });
    box.a = a;
    a.key("1");
    await a.reply();
    a.key("4");
    later();
    a.key("4");
    await a.reply();
    expect(box.rows?.[0]).toContain("off|your game is final");
    expect(box.rows?.[1]).toBe("2|Sim the rest of the week|on|");
    expect(simmedGames(a).filter((g) => g === id)).toHaveLength(1);
    expect(a.top()).toBe(key === "1" ? "hub" : "weekResults");
    expect(simmedGames(a).length).toBe(key === "1" ? 1 : weekSize());
    expect(error).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
  /** The games of the open week, his included. */
  const weekSize = (): number => mid.save.season.schedule.filter((g) => g.week === 3).length;

  describe("after an update that restarts his game", () => {
    const words = (a: AppPage): string => a.h.call<{ textContent: string }>("menuFrame").textContent;
    const off = (label: string, key: string): string => `${key}|${label}|off|${RESTARTED_REASON}`;

    it.each([["week", () => mid.save], ["round", () => partWay(playoffs, (_r, n) => n === 30).save]] as const)("the hub and Pregame say so, and neither row sims it (the %s)", async (unit, save) => {
      const a = await hub(older(save()));
      expect(words(a)).toContain(RESTARTED_LINE);
      expect(a.rows()[1]).toBe(off(`Sim the rest of the ${unit}`, "2"));
      a.key("2");
      await a.reply();
      expect(a.top()).toBe("hub");
      a.key("1");
      await a.reply();
      expect(words(a)).toContain(RESTARTED_LINE);
      expect(a.rows()[3]).toBe(off("Finish it for me", "4"));
      a.key("4");
      later();
      a.key("4");
      await a.reply();
      expect(a.top()).toBe("pregame");
      expect(simmedGames(a)).toEqual([]);
    });

    it("both come on once he has answered, not when he has only pressed Start", async () => {
      const a = await hub(older(mid.save));
      await resume(a);
      expect(a.status()).toBe(RESTARTED_LINE);
      a.h.call("leaveFranchiseGame");
      await a.reply();
      expect(a.rows()[1]).toBe(off("Sim the rest of the week", "2"));
      expect(words(a)).toContain(RESTARTED_LINE);
      await resume(a);
      a.h.call("sendAnswer", a.game(), scriptedAnswer(a.game().request as DecisionRequest, 3));
      await a.reply();
      a.h.call("leaveFranchiseGame");
      await a.reply();
      expect(a.rows()[1]).toBe("2|Sim the rest of the week|on|your game goes on from where you stopped");
      expect(words(a)).not.toContain(RESTARTED_LINE);
      const left = a.record();
      expect(left.userGameInProgress?.log).toHaveLength(1);
      a.key("2");
      await a.reply();
      expect(stored(a.record(), gameId(left)).digest).toBe(endOfGame(left).result.digest);
    });
  });

  it("a press in the moment after Quit to the hub, before the season is read again, still can't sim his game from kickoff", async () => {
    const id = gameId(mid.save);
    const a = await hub(mid.save);
    await resume(a);
    a.key("Escape");
    if (a.top() !== "pause") a.key("Escape");
    a.key("7");
    expect(a.top()).toBe("hub");
    a.key("2");
    await a.reply();
    expect(stored(a.w.state, id).digest).toBe(endOfGame(mid.save).result.digest);
  });

  describe("D1: Sim ahead in a franchise game", () => {
    const START = { "his ball": (r: Step) => r.request?.kind === "offenseCall", "their ball": (r: Step) => r.request?.kind === "defenseCall", "a kickoff": (r: Step) => r.request?.state?.phase === "kickoff", "a try": (r: Step) => r.request?.state?.phase === "try" };
    const cases = [1, 2, 3, 4].flatMap((p) => Object.keys(START).map((s) => [s, p] as const));
    it.each(cases)("C1: from %s in period %i each row ends where its definition says", async (name, period) => {
      let left: ReturnType<typeof partWay> | null = null;
      for (let salt = 1; salt <= 12 && left === null; salt++) {
        try {
          left = partWay(week3, (r) => r.state?.period === period && r.request?.state?.period === period && START[name as keyof typeof START](r), salt);
        } catch {
          // No such start in this game: the next one.
        }
      }
      expect(left, "a start").not.toBeNull();
      const { save } = left as ReturnType<typeof partWay>;
      // Where each row ends, from the worker alone.
      const p = new Page(save);
      let r = p.want({ op: "startUserGame" }, "userGame");
      const ends: Partial<Record<"1" | "2" | "3" | "4", number | null>> = {};
      let closed = false;
      while (r.request !== null) {
        r = p.want(stretch(r.request), "userGame");
        closed ||= r.endedDrive != null;
        const at = r.request?.state;
        const seq = r.request?.seq ?? null;
        if (at == null) {
          for (const k of ["1", "2", "3", "4"] as const) if (!(k in ends)) ends[k] = seq;
          break;
        }
        if (!("1" in ends) && closed && at.phase !== "try") ends["1"] = seq;
        if (!("2" in ends) && (at.period !== period || at.phase === "overtimeToss")) ends["2"] = seq;
        if (!("3" in ends) && at.period === 3) ends["3"] = seq;
      }
      for (const row of period <= 2 ? (["1", "2", "3", "4"] as const) : (["1", "2", "4"] as const)) {
        const a = await hub(save);
        await resume(a);
        // Continue at Halftime when that is where he left.
        if (a.top() === "halftime") a.key("1");
        await flush();
        sim(a, row);
        await out(a);
        // Halftime holds the next request until Continue.
        if (a.top() === "halftime") a.key("1");
        await flush();
        expect([row, a.game().request?.seq ?? null]).toEqual([row, ends[row]]);
      }
    });

    it("C3 and C5: Take over sends nothing more and shows the request; a reload is there too, on his call", async () => {
      const a = await hub(mid.save);
      await resume(a);
      sim(a, "4");
      for (let i = 0; i < 9; i++) {
        vi.advanceTimersByTime(50);
        await a.reply();
      }
      const n = a.sent.length;
      const seq = a.game().request?.seq;
      a.key("a");
      vi.advanceTimersByTime(5000);
      await a.reply();
      expect(a.sent.slice(n).filter((r) => r.op === "autoAnswerUserGame" || r.op === "answerUserGame")).toEqual([]);
      expect(a.game().menu).not.toBeNull();
      expect((a.h.app["settings"] as unknown as { defense: string }).defense).toBe("played");
      const b = await hub(a.record());
      await resume(b);
      vi.advanceTimersByTime(5000);
      expect(b.game().request?.seq).toBe(seq);
      expect(b.game().menu).not.toBeNull();
      expect(b.game().events).toEqual(a.game().events);
      expect(b.sent.some((r) => r.op === "autoAnswerUserGame")).toBe(false);
    });

    it("C6: End of the half opens Halftime; End of the game doesn't, and Final asks for its win probability chart", async () => {
      const early = partWay(week3, (r) => r.request?.kind === "offenseCall").save;
      const a = await hub(early);
      await resume(a);
      sim(a, "3");
      await out(a);
      expect(a.top()).toBe("halftime");
      const b = await hub(early);
      await resume(b);
      sim(b, "4");
      await out(b);
      await b.reply();
      expect(b.top()).toBe("end");
      expect(b.sent.some((r) => r.op === "gameWinProbability" && r.gameId === gameId(early))).toBe(true);
    });

    it("Halftime and quarter ends reached by a stretch let go of the game on Quit to the hub, and Resume goes on", async () => {
      const a = await hub(partWay(week3, (r) => r.request?.kind === "offenseCall").save);
      await resume(a);
      sim(a, "3");
      await out(a);
      expect(a.top()).toBe("halftime");
      a.h.call("leaveFranchiseGame");
      await a.reply();
      expect(a.top()).toBe("hub");
      a.key("1");
      await a.reply();
      a.key("1");
      await a.reply();
      expect(a.top()).toBe("halftime");
      a.key("1");
      await flush();
      expect(a.top()).toBe("game");
      sim(a, "2");
      await out(a);
      expect(a.game().menu).not.toBeNull();
    });
  });
});
