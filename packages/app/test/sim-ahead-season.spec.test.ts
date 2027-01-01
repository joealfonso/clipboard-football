// Tests from the spec for Sim ahead in a franchise (docs/specs/m3-sim-through-and-speed.md, milestone
// D), for what sim-ahead-finish.test.ts leaves out: finishing from a kick, a flag, a review, a try, the
// coin toss and overtime; the page closed in the middle; the whole week after it, with its stats and
// injuries; the save before and after; a second franchise; a call the coach can never make. The worker
// alone first, then the App over it with only the drawing stubbed.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wpModelSchema, type FranchiseState, type SeasonResult } from "@clipboard-football/shared";
import { loadFranchise, readJson } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, GameEvent } from "../src/engine/types";
import type { ScreenModel } from "../src/ui/screens";
import { answerByKeys, drawingStubs, flush, installBrowser, store, type GameNow, type Rig } from "./auto-defense-support";
import { appHarness, MOTION } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

/** The request the coach can't answer, however often he is asked, or null. */
const coach = vi.hoisted(() => ({ cannot: null as number | null }));
vi.mock("../src/engine/session", async (original) => {
  const real = await original<typeof import("../src/engine/session")>();
  return {
    ...real,
    coachAnswer: (...a: Parameters<typeof real.coachAnswer>) => {
      if (a[3] === coach.cannot) throw new Error("forced");
      return real.coachAnswer(...a);
    },
  };
});

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const prep = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64), wpModelSchema.parse(readJson("data/game/wp.json")));
const FAILED = "The coach couldn't make this call. Make it yourself.";
type Reply<K extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: K }>;
type Step = Reply<"userGame">;

class Page {
  private last: FranchiseReply | null = null;
  readonly fs = new FranchiseSession(prep, (m: FromWorker) => void (m.t === "franchise" && (this.last = structuredClone(m.res))));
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

const TOSS = (q: DecisionRequest): FranchiseRequest => ({ op: "answerUserGame", answer: { seq: q.seq, path: [q.kind === "toss" ? "defer" : "continue"] } });
/** The coach's answer, and the coin toss's, which a stretch leaves to him: deferred, as docs/DECISIONS.md says. */
const coached = (q: DecisionRequest): FranchiseRequest => (q.state === null ? TOSS(q) : { op: "autoAnswerUserGame", seq: q.seq, stretch: true });
const gameId = (s: FranchiseState): string => s.userGameInProgress?.gameId as string;
const stored = (s: FranchiseState, id: string): SeasonResult | undefined => [...s.season.results, ...s.season.playoffs.results].find((r) => r.gameId === id);

interface Left {
  readonly save: FranchiseState;
  readonly step: Step;
  readonly events: readonly GameEvent[];
}
/** His game answered by `next` until `stop`, then left there; null when it ends first. */
function leave(from: FranchiseState, stop: (r: Step) => boolean, next: (q: DecisionRequest, n: number) => FranchiseRequest = coached): Left | null {
  const p = new Page(from);
  let r = p.want({ op: "startUserGame" }, "userGame");
  const events = [...r.events];
  for (let n = 0; !stop(r); n++) {
    if (r.request === null) return null;
    r = p.want(next(r.request, n), "userGame");
    events.push(...r.events);
  }
  return { save: structuredClone(p.state), step: r, events };
}
/** Sim ahead's End of the game from there, an answer at a time. */
function endOfGame(save: FranchiseState): { page: Page; events: GameEvent[] } {
  const page = new Page(save);
  let r = page.want({ op: "startUserGame" }, "userGame");
  const events = [...r.events];
  while (r.request !== null) {
    r = page.want(coached(r.request), "userGame");
    events.push(...r.events);
  }
  return { page, events };
}
/** The franchise as it is written: saving notes the build it was saved under. */
const kept = (p: Page): FranchiseState => p.want({ op: "save" }, "saved").save as FranchiseState;
/** The rest of the open week, as the hub sims it. */
function restOfWeek(p: Page): void {
  const { season } = p.state;
  const week = p.view.openWeek as number;
  const done = new Set(season.results.map((x) => x.gameId));
  for (const g of season.schedule) if (g.week === week && !done.has(g.id)) p.want({ op: "simGame", gameId: g.id }, "sim");
}

let week2: FranchiseState;
let mid: Left;
let other: FranchiseState;
function franchise(seed: number, userTeam: string, week: number): FranchiseState {
  const p = new Page();
  p.want({ op: "create", seed, userTeam, draftSlot: 6, standouts: true, closeCalls: true }, "opened");
  p.ask({ op: "setAutoDraft", on: true });
  p.ask({ op: "runDraft", through: "end" });
  p.want({ op: "simTo", week }, "sim");
  return structuredClone(p.state);
}
/** His first `n` calls, then the coach's. */
const handThenCoach = (salt: number, n: number) => (q: DecisionRequest, i: number): FranchiseRequest => (q.state !== null && i < n ? { op: "answerUserGame", answer: scriptedAnswer(q, salt) } : coached(q));

beforeAll(() => {
  week2 = franchise(77, "T09", 2);
  other = franchise(4242, "T03", 2);
  mid = leave(week2, (r) => r.state?.period === 2 && r.request?.kind === "offenseCall") as Left;
});
beforeEach(() => {
  installBrowser();
  store.clear();
  coach.cannot = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("D2, D3: the game finished from wherever he left it is End of the game from there", () => {
  const LEFT: readonly (readonly [string, (r: Step) => boolean])[] = [
    ["the coin toss, or its result", (r) => r.request !== null && r.request.state === null],
    ["a kickoff of his after a score", (r) => r.request?.kind === "kickoff" && (r.state?.score.home ?? 0) + (r.state?.score.away ?? 0) > 0],
    ["their kickoff", (r) => r.request?.kind === "continue" && r.request.state?.phase === "kickoff"],
    ["his try, just after a touchdown", (r) => r.request?.kind === "try"],
    ["their try", (r) => r.request?.kind === "continue" && r.request.state?.phase === "try"],
    ["their kick on 4th down", (r) => r.request?.kind === "continue" && r.request.about.what === "theyLineUp" && r.request.state?.phase === "scrimmage"],
    ["a flag", (r) => r.request?.kind === "penalty"],
    ["a review", (r) => r.request?.kind === "continue" && r.request.about.what === "underReview"],
    ["their ball", (r) => r.request?.kind === "defenseCall"],
    ["the second half's kickoff, at Halftime", (r) => r.request?.state?.period === 3],
  ];
  it.each(LEFT)("%s", (_name, at) => {
    let left: Left | null = null;
    for (let salt = 1; salt <= 30 && left === null; salt++) left = leave(week2, at, handThenCoach(salt, 12 + salt));
    expect(left, "a game that stops there").not.toBeNull();
    const { save, events, step } = left as Left;
    const id = gameId(save);
    const whole = endOfGame(save);
    expect(whole.events.slice(0, events.length)).toEqual(events);
    const p = new Page(save);
    const r = p.want({ op: "simGame", gameId: id }, "sim");
    expect(r).toMatchObject({ failed: null, stopped: false });
    expect(stored(p.state, id)?.digest).toBe(stored(whole.page.state, id)?.digest);
    expect(p.state).toEqual(whole.page.state);
    // Points on the board when he left are still there.
    const score = stored(p.state, id)?.score as { home: number; away: number };
    expect(score.home).toBeGreaterThanOrEqual(step.state?.score.home ?? 0);
    expect(score.away).toBeGreaterThanOrEqual(step.state?.score.away ?? 0);
  });

  it("the coin toss when the call is his: deferred, as docs/DECISIONS.md says", () => {
    // Another team's coach in the same week, until one is asked.
    const asked = week2.teams.map((t) => ({ ...structuredClone(week2), settings: { ...week2.settings, userTeam: t.id, draftSlot: null } }) as FranchiseState).find((s) => {
      const p = new Page();
      return p.ask({ op: "load", save: s }).op === "opened" && p.want({ op: "startUserGame" }, "userGame").request?.kind === "toss";
    });
    const { save } = leave(asked as FranchiseState, () => true) as Left;
    const p = new Page(save);
    expect(p.want({ op: "simGame", gameId: gameId(save) }, "sim").failed).toBeNull();
    expect(p.state).toEqual(endOfGame(save).page.state);
  });

  it("the overtime toss, and a call in overtime", () => {
    let tied: number | null = null;
    // 26 is tied as the data stands; the others are tried if a data change moves that.
    for (const salt of [26, ...Array.from({ length: 90 }, (_, i) => i + 1)]) if (tied === null && leave(week2, (r) => r.request?.state?.phase === "overtimeToss", handThenCoach(salt, 4 + salt)) !== null) tied = salt;
    expect(tied, "a game tied after four quarters").not.toBeNull();
    const salt = tied as number;
    for (const stop of [(r: Step) => r.request?.state?.phase === "overtimeToss", (r: Step) => (r.request?.state?.period ?? 0) > 4 && r.request?.state?.phase === "scrimmage"]) {
      const { save, events } = leave(week2, stop, handThenCoach(salt, 4 + salt)) as Left;
      const whole = endOfGame(save);
      const p = new Page(save);
      expect(p.want({ op: "simGame", gameId: gameId(save) }, "sim").failed).toBeNull();
      expect(p.state).toEqual(whole.page.state);
      expect(whole.events.slice(0, events.length)).toEqual(events);
      expect(stored(p.state, gameId(save))?.overtime).toBe(true);
    }
  });

  it("cut into a drive simmed, a quit, his own call, a reload and a finish, it is the game those answers give in one sitting", () => {
    // In one sitting: the coach to the 20th request, one call of his, the coach to the end.
    const hand = (q: DecisionRequest, n: number): FranchiseRequest => (n === 20 ? { op: "answerUserGame", answer: scriptedAnswer(q, 9) } : coached(q));
    const one = new Page(week2);
    let r = one.want({ op: "startUserGame" }, "userGame");
    for (let n = 0; r.request !== null; n++) r = one.want(hand(r.request, n), "userGame");
    // In pieces, each a new page loaded with the last one's save.
    let save = week2;
    let n = 0;
    for (const k of [7, 13, 1, 15]) {
      const p = new Page(save);
      let s = p.want({ op: "startUserGame" }, "userGame");
      for (let i = 0; i < k; i++) s = p.want(hand(s.request as DecisionRequest, n++), "userGame");
      save = p.want({ op: "save" }, "saved").save as FranchiseState;
    }
    const p = new Page(save);
    p.want({ op: "simGame", gameId: gameId(save) }, "sim");
    expect(kept(p)).toEqual(kept(one));
  });
});

describe("the save before and after", () => {
  it("the save he had isn't touched, the one after it loads again as it was written, and asking twice changes nothing", () => {
    const before = structuredClone(mid.save);
    const p = new Page();
    p.want({ op: "load", save: mid.save }, "opened");
    const id = gameId(mid.save);
    p.want({ op: "simGame", gameId: id }, "sim");
    expect(mid.save).toEqual(before);
    const after = p.want({ op: "save" }, "saved").save as FranchiseState;
    expect(after.userGameInProgress ?? null).toBeNull();
    const text = JSON.stringify(after);
    const q = new Page();
    const opened = q.want({ op: "load", save: JSON.parse(text) as FranchiseState }, "opened");
    expect(opened).toMatchObject({ userGame: "none", warnings: [] });
    expect(JSON.stringify(q.want({ op: "save" }, "saved").save)).toBe(text);
    // Final is final: it can't be simmed or started again for another result.
    q.ask({ op: "simGame", gameId: id });
    q.ask({ op: "startUserGame" });
    expect(stored(q.state, id)).toEqual(stored(after, id));
    expect(q.state.userGameInProgress ?? null).toBeNull();
  });
});

describe("a second franchise", () => {
  it("finishing the one that is open leaves nothing of the one before it, whose game was on the page", () => {
    const b = leave(other, (r) => r.state?.period === 3 && r.request?.kind === "defenseCall") as Left;
    const alone = new Page(b.save);
    alone.want({ op: "simGame", gameId: gameId(b.save) }, "sim");
    // One worker: the first franchise's game is live when the second is loaded.
    const p = new Page(mid.save);
    const live = p.want({ op: "startUserGame" }, "userGame");
    p.want({ op: "load", save: structuredClone(b.save) }, "opened");
    p.want({ op: "simGame", gameId: gameId(b.save) }, "sim");
    expect(p.state).toEqual(alone.state);
    // A late answer to the first one's game changes nothing.
    const late = p.ask(coached(live.request as DecisionRequest));
    expect(late.op).not.toBe("userGame");
    expect(p.state).toEqual(alone.state);
    // Back in the first: its game is where he left it, and finishes as it would have.
    p.want({ op: "load", save: structuredClone(mid.save) }, "opened");
    expect(p.want({ op: "startUserGame" }, "userGame").request).toEqual(mid.step.request);
    p.want({ op: "simGame", gameId: gameId(mid.save) }, "sim");
    expect(p.state).toEqual(endOfGame(mid.save).page.state);
  });
});

describe("the week after it: season stats, standings and injuries", () => {
  it("a week with his game finished for him is the week with the same answers given in the game, and the next week's game starts from it", () => {
    const a = new Page(mid.save);
    a.want({ op: "simGame", gameId: gameId(mid.save) }, "sim");
    const b = endOfGame(mid.save).page;
    const me = week2.settings.userTeam;
    for (const p of [a, b]) restOfWeek(p);
    expect(a.view.openWeek).toBe(3);
    expect(a.state).toEqual(b.state);
    for (const q of [{ op: "teamStats", teamId: me }, { op: "leaders" }, { op: "standings" }, { op: "teamSummary", teamId: me }] as FranchiseRequest[]) expect(a.ask(q), q.op).toEqual(b.ask(q));
    // His game counts once in the standings, and its line is in the team's stats.
    const g = stored(a.state, gameId(mid.save)) as SeasonResult;
    expect(a.state.season.results.filter((x) => x.gameId === g.gameId)).toHaveLength(1);
    expect(a.ask({ op: "teamStats", teamId: me })).not.toEqual(new Page(mid.save).ask({ op: "teamStats", teamId: me }));
    const [x, y] = [a, b].map((p) => p.want({ op: "startUserGame" }, "userGame"));
    expect(x).toEqual(y);
  });

  it("a man hurt in the part the coach played misses the games he would have missed", () => {
    /** Who is out after this game, and for how long, from the franchise. */
    const outAfter = (s: FranchiseState, id: string) => (s.injuries ?? []).filter((x) => x.gameId === id);
    let seen = 0;
    for (let salt = 1; salt <= 20 && seen === 0; salt++) {
      const left = leave(week2, (r) => r.state?.period === 2 && r.request?.kind === "offenseCall", handThenCoach(salt, 10));
      if (left === null) continue;
      const id = gameId(left.save);
      // By the reply of each of the coach's answers: hurt after the point he left.
      const p = new Page(left.save);
      let r = p.want({ op: "startUserGame" }, "userGame");
      const hurt = new Set<string>();
      while (r.request !== null) {
        r = p.want(coached(r.request), "userGame");
        for (const x of r.injuries ?? []) if (x.kind === "hurt" && x.left !== null) hurt.add(x.left.playerId);
      }
      const want = outAfter(p.state, id).filter((x) => hurt.has(x.playerId));
      if (want.length === 0) continue;
      seen++;
      expect(outAfter(left.save, id)).toEqual([]);
      const q = new Page(left.save);
      q.want({ op: "simGame", gameId: id }, "sim");
      expect(outAfter(q.state, id)).toEqual(expect.arrayContaining(want));
      expect(outAfter(q.state, id)).toEqual(outAfter(p.state, id));
    }
    expect(seen, "a game with a man lost for a week or more").toBe(1);
  });
});

// ---------------------------------------------------------------- the App

interface AppPage {
  readonly h: ReturnType<typeof appHarness>;
  readonly w: Page;
  readonly sent: FranchiseRequest[];
  readonly said: string[];
  /** The worker takes what was sent, one message at a time, at most `most`, and the App its replies. */
  reply(most?: number): Promise<void>;
  key(k: string, repeat?: boolean): void;
  top(): string;
  status(): string;
  rows(): string[];
  game(): GameNow;
  record(): FranchiseState;
}
/** The page opened with this save, on the hub. */
async function hub(save: FranchiseState, defense: "auto" | "played" = "played"): Promise<AppPage> {
  const g = simGame(1, "away");
  const h = appHarness({ matchup: g.matchup, human: g.human, settings: { defense } });
  const w = new Page();
  const sent: FranchiseRequest[] = [];
  const said: string[] = [];
  const held: Extract<ToWorker, { t: "franchise" }>[] = [];
  const now = (): GameNow => h.app["game"] as unknown as GameNow;
  Object.assign(h.app, drawingStubs({ animated: [], said, now, hold: () => null }), {
    game: null,
    stack: [{ id: "title" }],
    hasSave: false,
    checking: false,
    ranks: new Map(),
    client: { send: (m: ToWorker) => void (m.t === "franchise" && (sent.push(m.req), held.push(m))) },
  });
  const a: AppPage = {
    h, w, sent, said,
    async reply(most = Infinity) {
      for (let n = 0; n < most; n++) {
        const m = held.shift();
        if (m === undefined) return;
        h.call("onWorker", { t: "franchise", ...(m.id === undefined ? {} : { id: m.id }), res: w.ask(m.req) });
        await flush();
      }
    },
    key: (k, repeat = false) => void h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }),
    top: () => (h.app["stack"] as unknown as { id: string }[]).at(-1)?.id as string,
    status: () => h.app["status"] as unknown as string,
    rows: () => h.call<ScreenModel>("screenModel").rows.map((r) => [r.key, r.label, r.on ? "on" : "off", r.note ?? r.reason ?? ""].join("|")),
    game: now,
    record: () => (h.app as unknown as { fr: { record: { save: FranchiseState } } }).fr.record.save,
  };
  h.call("storeFranchise", structuredClone(save));
  h.call("act", { id: "franchise" }, { key: "1", label: "", on: true, action: "franchiseContinue" });
  await a.reply();
  expect(a.top()).toBe("hub");
  return a;
}
async function resume(a: AppPage): Promise<void> {
  a.key("1");
  await a.reply();
  expect(a.top()).toBe("pregame");
  a.key("1");
  await a.reply();
  if (a.top() === "halftime") a.key("1");
  await flush();
  expect(a.top()).toBe("game");
}
function begin(a: AppPage, row: string): void {
  a.key("Escape");
  if (a.top() !== "pause") a.key("Escape");
  a.key("4");
  expect(a.top()).toBe("simAhead");
  a.key(row);
}
async function out(a: AppPage, wait = 50): Promise<void> {
  for (let i = 0; i < 700 && a.top() === "game" && a.game().menu === null; i++) {
    vi.advanceTimersByTime(wait);
    await a.reply();
  }
}
const simmed = (a: AppPage): string[] => a.sent.flatMap((r) => (r.op === "simGame" ? [r.gameId] : []));
const answers = (a: AppPage): FranchiseRequest[] => a.sent.filter((r) => r.op === "answerUserGame" || r.op === "autoAnswerUserGame");
const stretch = (a: AppPage): unknown => (a.game() as unknown as { run?: { stretch?: unknown } | null }).run?.stretch;
/** What the page would keep: its last stored save. */
const reloaded = (a: AppPage): Promise<AppPage> => hub(JSON.parse(JSON.stringify(a.record())) as FranchiseState);

describe("the App", () => {
  let week3: FranchiseState;
  beforeAll(() => {
    // The week as the hub should leave it, from the worker alone.
    const { page } = endOfGame(mid.save);
    restOfWeek(page);
    week3 = structuredClone(kept(page));
  });
  beforeEach(() => void vi.useFakeTimers());

  it("D2: row 2, and End of the game then Final's Continue, leave the same franchise", async () => {
    const a = await hub(mid.save);
    a.key("2");
    await a.reply();
    expect(simmed(a)[0]).toBe(gameId(mid.save));
    expect(kept(a.w)).toEqual(week3);
    const b = await hub(mid.save);
    await resume(b);
    begin(b, "4");
    await out(b);
    await b.reply();
    expect(b.top()).toBe("end");
    b.h.call("finalContinue");
    await b.reply();
    expect(simmed(b)).not.toContain(gameId(mid.save));
    expect(kept(b.w)).toEqual(week3);
    expect(b.record()).toEqual(week3);
    expect(a.record()).toEqual(week3);
  });

  it("row 2 pressed twice, or held, plays each game once", async () => {
    const a = await hub(mid.save);
    a.key("2");
    a.key("2");
    a.key("2", true);
    await a.reply();
    expect(new Set(simmed(a)).size).toBe(simmed(a).length);
    expect(kept(a.w)).toEqual(week3);
  });

  it("the page closed while row 2 finishes his game: he is where he stopped, and the week comes out the same", async () => {
    const a = await hub(mid.save);
    a.key("2");
    // The worker has finished it, but its reply never reached the page.
    a.w.ask({ op: "simGame", gameId: gameId(mid.save) });
    expect(a.record().userGameInProgress).toEqual(mid.save.userGameInProgress);
    const b = await reloaded(a);
    expect(b.rows()[0]).toMatch(/^1\|Resume the game\|on/);
    b.key("2");
    await b.reply();
    expect(kept(b.w)).toEqual(week3);
  });

  it("the page closed between the week's games: his is final and stays so, and the rest of the week comes out the same", async () => {
    const a = await hub(mid.save);
    a.key("2");
    for (let i = 0; i < 40 && a.record().userGameInProgress != null; i++) await a.reply(1);
    const done = a.record();
    expect(done.userGameInProgress ?? null).toBeNull();
    expect(done.season.results.length).toBeLessThan(week3.season.results.length);
    const b = await reloaded(a);
    expect(b.rows()[0]).toMatch(/\|off\|your game is final$/);
    b.key("2");
    await b.reply();
    expect(simmed(b)).not.toContain(gameId(mid.save));
    expect(kept(b.w)).toEqual(week3);
  });

  it("the page closed while Finish it for me is out: Resume is at the same call, and finishing it then is the same game", async () => {
    const a = await hub(mid.save);
    a.key("1");
    await a.reply();
    a.key("4");
    vi.advanceTimersByTime(MOTION.touch.rowGuardMs);
    a.key("4");
    const b = await reloaded(a);
    await resume(b);
    expect(b.game().request).toEqual(mid.step.request);
    b.h.call("leaveFranchiseGame");
    await b.reply();
    b.key("1");
    await b.reply();
    b.key("4");
    vi.advanceTimersByTime(MOTION.touch.rowGuardMs);
    b.key("4");
    await b.reply();
    expect(b.top()).toBe("hub");
    expect(stored(b.record(), gameId(mid.save))).toEqual(stored(week3, gameId(mid.save)));
  });

  it("Finish it for me asked and then left: nothing is sent, and it asks again the next time", async () => {
    const a = await hub(mid.save);
    a.key("1");
    await a.reply();
    a.key("4");
    a.key("Escape");
    expect(a.top()).toBe("hub");
    a.key("1");
    await a.reply();
    a.key("4");
    expect(simmed(a)).toEqual([]);
    expect(a.record().userGameInProgress).toEqual(mid.save.userGameInProgress);
  });

  it("every answer of a stretch is stored as it is taken; quitting after Take over and coming back is the same game", async () => {
    let a = await hub(mid.save);
    await resume(a);
    let log = mid.save.userGameInProgress?.log.length as number;
    for (let part = 0; part < 3; part++) {
      begin(a, "4");
      for (let i = 0; i < 12; i++) {
        vi.advanceTimersByTime(50);
        await a.reply();
        log++;
        expect(a.record().userGameInProgress?.log).toHaveLength(log);
      }
      const n = answers(a).length;
      a.key("a");
      vi.advanceTimersByTime(5000);
      expect(answers(a)).toHaveLength(n);
      a.key("Escape");
      if (a.top() !== "pause") a.key("Escape");
      a.key("7");
      await a.reply();
      expect(a.top()).toBe("hub");
      if (part === 1) a = await reloaded(a);
      await resume(a);
    }
    begin(a, "4");
    await out(a);
    await a.reply();
    expect(a.top()).toBe("end");
    expect(a.game().events).toEqual(endOfGame(mid.save).events);
  });

  it("C2 here: drive by drive to Final is End of the game", async () => {
    const late = leave(week2, (r) => r.state?.period === 3 && r.request?.kind === "defenseCall") as Left;
    const a = await hub(late.save);
    await resume(a);
    let drives = 0;
    for (; a.top() === "game" && drives < 40; drives++) {
      begin(a, "1");
      await out(a);
    }
    expect(drives).toBeGreaterThan(3);
    await a.reply();
    const whole = endOfGame(late.save);
    expect(a.game().events).toEqual(whole.events);
    expect(kept(a.w)).toEqual(kept(whole.page));
  });

  it("C4, C11 here: hidden, nothing is sent; with Defense on Auto a stretch that ends on their snap goes on after 400 ms as Auto", async () => {
    // A drive of his that ends with their snap to follow: after the kick, their 1st down.
    const a = await hub(mid.save, "auto");
    await resume(a);
    let theirs = false;
    for (let i = 0; i < 20 && a.top() === "game" && !theirs; i++) {
      if (a.game().menu !== null) begin(a, "1");
      while (stretch(a) !== undefined && a.top() === "game") {
        vi.advanceTimersByTime(50);
        await a.reply();
      }
      if (a.top() === "halftime") a.key("1");
      await flush();
      theirs = a.top() === "game" && a.game().menu === null && a.game().request?.kind === "defenseCall";
      if (!theirs) await out(a, 400);
    }
    expect(theirs, "a stretch that ends on their snap").toBe(true);
    const n = answers(a).length;
    vi.advanceTimersByTime(399);
    expect(answers(a)).toHaveLength(n);
    const doc = document as unknown as { hidden: boolean };
    doc.hidden = true;
    vi.advanceTimersByTime(10_000);
    expect(answers(a)).toHaveLength(n);
    doc.hidden = false;
    a.h.call("onVisibility", false);
    expect(answers(a).slice(n)).toEqual([{ op: "autoAnswerUserGame", seq: a.game().request?.seq }]);
  });

  describe("a call the coach can never make", () => {
    /** A call past where he left, on his ball, six requests or more later. */
    const badCall = (): number => {
      const p = new Page(mid.save);
      let r = p.want({ op: "startUserGame" }, "userGame");
      for (let i = 0; i < 6 || r.request?.kind !== "offenseCall"; i++) r = p.want(coached(r.request as DecisionRequest), "userGame");
      return r.request.seq;
    };

    it("D4: the hub's row fails, twice; reloading finds the game in progress; the others stay unplayed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const bad = badCall();
      const a = await hub(mid.save);
      for (let i = 0; i < 2; i++) {
        coach.cannot = bad;
        a.key("2");
        await a.reply();
        coach.cannot = null;
        expect(a.status()).toMatch(/couldn't be finished/);
        expect(a.status()).toMatch(/still in progress/);
        expect(a.w.state.season.results).toEqual(mid.save.season.results);
        expect(a.record().userGameInProgress).toEqual(mid.save.userGameInProgress);
        a.h.call("weekContinue");
        await a.reply();
      }
      expect(simmed(a)).toEqual([gameId(mid.save), gameId(mid.save)]);
      const b = await reloaded(a);
      expect(b.rows()[1]).toBe("2|Sim the rest of the week|on|your game goes on from where you stopped");
      // The cause gone, the same row finishes the week.
      b.key("2");
      await b.reply();
      expect(kept(b.w)).toEqual(week3);
    });

    it("C10 here: in the game he is given that call; he makes it and the game goes on, and can then be finished for him", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const bad = badCall();
      coach.cannot = bad;
      const a = await hub(mid.save);
      await resume(a);
      begin(a, "4");
      await out(a);
      vi.advanceTimersByTime(5000);
      await a.reply();
      expect([a.game().request?.seq, a.status()]).toEqual([bad, FAILED]);
      expect(answers(a).filter((r) => r.op === "autoAnswerUserGame" && r.seq === bad)).toHaveLength(1);
      await answerByKeys(a as unknown as Rig);
      await a.reply();
      const log = a.record().userGameInProgress?.log ?? [];
      expect(log.at(-1)?.seq).toBe(bad);
      a.h.call("leaveFranchiseGame");
      await a.reply();
      const whole = endOfGame(a.record());
      a.key("2");
      await a.reply();
      expect(stored(a.w.state, gameId(mid.save))).toEqual(stored(whole.page.state, gameId(mid.save)));
    });
  });

  it("C12 here: Sim ahead is off at his coin toss, with the reason; and a game left there can still be finished from the hub", async () => {
    const left = leave(week2, () => true) as Left;
    expect(left.step.request?.state).toBeNull();
    const a = await hub(left.save);
    await resume(a);
    a.key("Escape");
    if (a.top() !== "pause") a.key("Escape");
    expect(a.rows()[3]).toBe("4|Sim ahead|off|after the coin toss");
    a.key("4");
    expect(a.top()).toBe("pause");
    a.key("7");
    await a.reply();
    expect(a.top()).toBe("hub");
    a.key("2");
    await a.reply();
    expect(stored(a.w.state, gameId(left.save))?.digest).toBe(stored(endOfGame(left.save).page.state, gameId(left.save))?.digest);
  });
});
