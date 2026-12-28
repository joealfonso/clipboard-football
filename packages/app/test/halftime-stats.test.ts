// The stats on Halftime, Final and a player's card are that moment's: the first half's while Halftime
// waits, the whole game's on Final, and never an older box score while the new one is on its way. The App runs over the
// real worker sessions, quick play's and a franchise's, and replies are held until the test lets them go.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import { boxScore, playerBoxScore } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, GameEvent, PlayerLine } from "../src/engine/types";
import { drawingStubs, flush, installBrowser, isStep, type GameNow } from "./auto-defense-support";
import { cardRow, cardText, wantRow } from "./card-reader";
import { appHarness, type AppHarness, type FakeEl } from "./fake-dom";
import { prepared, scriptedAnswer } from "./support";
import { statLine } from "../src/ui/app";
import { FocusTrail } from "../src/ui/overlay";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const rules = prepared().data.engine.rules;
const HALF = rules.game.periodsPerHalf;
const atHalf = (es: readonly GameEvent[]): boolean => es.some((e) => e.t === "endPeriod" && e.period === HALF);

interface Rig {
  h: AppHarness;
  top(): string | undefined;
  events(): GameEvent[];
  request(): DecisionRequest | null;
  answer(a: DecisionAnswer): Promise<void>;
  /** The box score replies waiting, let through; returns how many. */
  boxes(): number;
  /** Lets the steps and franchise replies through. */
  deliver(): Promise<void>;
  text(body: "halftimeBody" | "endBody"): string;
}

/** The App over `worker`: steps come straight back, box scores wait for `boxes()`. */
function rigOver(h: AppHarness, worker: (m: ToWorker) => FromWorker[]): Rig {
  const held: FromWorker[] = [];
  const now = (): GameNow => h.app["game"] as unknown as GameNow;
  let due: FromWorker[] = [];
  Object.assign(h.app, drawingStubs({ animated: [], said: [], now, hold: () => null }), {
    client: {
      send: (m: ToWorker) => {
        for (const r of worker(m)) (r.t === "box" ? held : due).push(r);
      },
    },
  });
  const deliver = async (): Promise<void> => {
    while (due.length > 0) {
      const ms = due;
      due = [];
      for (const m of ms) h.call("onWorker", m);
      await flush();
    }
  };
  return {
    h,
    top: () => (h.app["stack"] as unknown as { id: string }[]).at(-1)?.id,
    events: () => (h.app["game"] as unknown as { events: GameEvent[] }).events,
    request: () => now().request,
    answer: async (a) => {
      (h.app as unknown as { sendAnswer(g: unknown, a: unknown): void }).sendAnswer(now(), a);
      await deliver();
    },
    boxes: () => {
      const ms = held.splice(0);
      for (const m of ms) h.call("onWorker", m);
      return ms.length;
    },
    text: (body) => h.call<FakeEl[]>(body).map((e) => e.textContent).join(" "),
    deliver,
  };
}

const quickWorker = (): ((m: ToWorker) => FromWorker[]) => {
  let out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  return (m) => {
    out = [];
    s.handle(structuredClone(m));
    return out;
  };
};

/** Quick play from a save. */
async function quick(save: SaveData): Promise<Rig> {
  const w = quickWorker();
  const step = w({ t: "resume", save }).filter(isStep).at(-1);
  if (step === undefined) throw new Error("no step");
  const r = rigOver(appHarness({ matchup: step.matchup, human: step.human, settings: { defense: "played", autoAdvance: "off" } }), w);
  r.h.call("onWorker", step);
  await flush();
  return r;
}

const prep = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
function franchiseWorker(save?: FranchiseState): { w: (m: ToWorker) => FromWorker[]; ask(r: FranchiseRequest): FranchiseReply; state(): FranchiseState } {
  let out: FromWorker[] = [];
  // Quick play's games run beside it, as in the app's worker.
  const other = quickWorker();
  const fs = new FranchiseSession(prep, (m) => out.push(structuredClone(m)));
  const w = (m: ToWorker): FromWorker[] => {
    out = [];
    if (m.t === "box" && m.franchise === true) fs.box(m.tag);
    else if (m.t !== "franchise") return other(m);
    else {
      fs.handle(structuredClone(m.req));
      return out.map((o) => (o.t === "franchise" && m.id !== undefined ? { ...o, id: m.id } : o));
    }
    return out;
  };
  const ask = (req: FranchiseRequest): FranchiseReply => (w({ t: "franchise", req }).find((o) => o.t === "franchise") as Extract<FromWorker, { t: "franchise" }>).res;
  if (save !== undefined) ask({ op: "load", save: structuredClone(save) });
  return { w, ask, state: () => structuredClone(fs.current as FranchiseState) };
}

/** A franchise save, as its hub's Play or Resume opens the game. */
async function franchise(save: FranchiseState): Promise<Rig> {
  const f = franchiseWorker(save);
  const view = (f.ask({ op: "seasonView" }) as Extract<FranchiseReply, { op: "season" }>).view;
  const any = prepared();
  const quickStep = (() => {
    const out: FromWorker[] = [];
    new Session(any, (m) => out.push(m)).handle({ t: "newGame", leagueSeed: 2026, seed: 1, human: "home" });
    return out.filter(isStep).at(-1);
  })();
  if (quickStep === undefined) throw new Error("no step");
  const r = rigOver(appHarness({ matchup: quickStep.matchup, human: quickStep.human, settings: { defense: "played", autoAdvance: "off" } }), f.w);
  const fr = (r.h.app as unknown as { fr: Record<string, unknown> }).fr;
  const id = view.userGame?.gameId;
  const game = view.schedule.find((g) => g.id === id);
  if (game === undefined) throw new Error("no game");
  const summary = (teamId: string) => (f.ask({ op: "teamSummary", teamId }) as Extract<FranchiseReply, { op: "teamSummary" }>).summary;
  const play = { game, human: view.userGame?.side, resume: true, result: null, summaries: new Map([game.home, game.away].map((t) => [t, summary(t)])), matchup: null };
  const { teams } = f.ask({ op: "teams", seed: save.seed }) as Extract<FranchiseReply, { op: "teams" }>;
  fr["season"] = { play, view, week: null, teams };
  r.h.call("buildFranchiseMatchup", play);
  fr["record"] = { writtenAt: "", save };
  (r.h.app as unknown as { frSend(r: FranchiseRequest, i: string): void }).frSend({ op: "startUserGame" }, "gameStart");
  await r.deliver();
  return r;
}

/** Saves one answer before the half and one answer after it (the reload at Halftime), and one before the end. */
interface Saves<S> { early: S; before: S; at: S; last: S }
function quickSaves(seed: number): Saves<SaveData> {
  const w = quickWorker();
  let step = w({ t: "newGame", leagueSeed: 2026, seed, human: "home" }).filter(isStep).at(-1);
  const got: Partial<Saves<SaveData>> = {};
  for (let i = 0; step !== undefined && step.request !== null; i++) {
    const was = step;
    if (i === 15) got.early = was.save as SaveData;
    step = w({ t: "answer", answer: scriptedAnswer(was.request as DecisionRequest, seed) }).filter(isStep).at(-1);
    if (step !== undefined && atHalf(step.events)) Object.assign(got, { before: was.save, at: step.save });
    if (step?.request === null) got.last = was.save as SaveData;
  }
  return got as Saves<SaveData>;
}
function franchiseSaves(): Saves<FranchiseState> {
  const f = franchiseWorker();
  f.ask({ op: "create", seed: 2026, userTeam: "T05", draftSlot: 6, standouts: true, closeCalls: true });
  f.ask({ op: "setAutoDraft", on: true });
  f.ask({ op: "runDraft", through: "end" });
  let r = f.ask({ op: "startUserGame" }) as Extract<FranchiseReply, { op: "userGame" }>;
  const got: Partial<Saves<FranchiseState>> = {};
  for (let i = 0; r.request !== null; i++) {
    const was = f.state();
    if (i === 15) got.early = was;
    r = f.ask({ op: "answerUserGame", answer: scriptedAnswer(r.request as DecisionRequest, 7) }) as typeof r;
    if (atHalf(r.events)) Object.assign(got, { before: was, at: f.state() });
    if (r.request === null) got.last = was;
  }
  return got as Saves<FranchiseState>;
}

/** What the box score of the log on screen says, as Halftime words it. */
function wantYards(r: Rig): string {
  const b = boxScore({ events: r.events(), final: { period: HALF, score: { home: 0, away: 0 } } } as unknown as Parameters<typeof boxScore>[0], rules);
  const y = (t: "home" | "away"): number => b[t].rushYards + b[t].passYards - b[t].sackYards;
  return `Total yards${y("away")}${y("home")}`;
}
const openBox = (r: Rig): void => void r.h.call("requestBox");

const modes = [
  { name: "quick play", salt: 3, open: quick, saves: () => quickSaves(3) },
  { name: "a franchise game", salt: 7, open: franchise, saves: franchiseSaves },
] as const;

describe.each(modes as unknown as { name: string; salt: number; open(s: unknown): Promise<Rig>; saves(): Saves<unknown> }[])("$name", (m) => {
  let saves: Saves<unknown>;
  beforeAll(() => {
    installBrowser();
    saves = m.saves();
  });
  const next = (r: Rig): Promise<void> => r.answer(scriptedAnswer(r.request() as DecisionRequest, m.salt));

  it("Halftime has the first half's numbers while it waits, and an older box score never shows on it", async () => {
    const r = await m.open(saves.before);
    // Looked at during the 2nd quarter.
    openBox(r);
    expect(r.boxes()).toBe(1);
    await next(r);
    expect(r.top()).toBe("halftime");
    expect(atHalf(r.events())).toBe(true);
    expect(r.text("halftimeBody")).toContain("Loading the box score...");
    expect(r.text("halftimeBody")).not.toContain("Total yards");
    expect(r.boxes(), "asked for as it opened").toBe(1);
    expect(r.top()).toBe("halftime");
    expect(r.text("halftimeBody")).toContain(wantYards(r));
    expect(r.text("halftimeBody")).toContain("Top players");
  });

  it("a reload at Halftime opens it again with the same numbers, then goes on to his call", async () => {
    const r = await m.open(saves.at);
    expect(r.top()).toBe("halftime");
    expect(r.boxes()).toBe(1);
    expect(r.text("halftimeBody")).toContain(wantYards(r));
    r.h.call("onKey", { key: "1", repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await flush();
    expect(r.top()).toBe("game");
    expect(r.request()).not.toBeNull();
    expect((r.h.app["game"] as unknown as GameNow).menu).not.toBeNull();
  });

  it("simming to the half opens it with the first half's numbers, not those from before the stretch", async () => {
    vi.useFakeTimers();
    try {
      const r = await m.open(saves.early);
      openBox(r);
      r.boxes();
      r.h.call("simAhead", "half");
      for (let i = 0; i < 300 && r.top() === "game"; i++) {
        vi.advanceTimersByTime(50);
        await r.deliver();
        await flush();
      }
      expect(r.top()).toBe("halftime");
      expect(r.text("halftimeBody")).toContain("Loading the box score...");
      expect(r.boxes()).toBe(1);
      expect(r.text("halftimeBody")).toContain(wantYards(r));
    } finally {
      vi.useRealTimers();
    }
  });

  it("a reload anywhere else goes to his call", async () => {
    for (const s of [saves.early, saves.before]) expect((await m.open(s)).top()).toBe("game");
  });

  it("a player's card opened from the field has the game so far each time it opens, not the first time's line", async () => {
    const r = await m.open(saves.early);
    const app = r.h.app as unknown as { animating: boolean };
    Object.assign(r.h.app, { cardTrail: new FocusTrail<"markCard", unknown>(), ranks: new Map() });
    const wants = (): PlayerLine[] => Object.values(playerBoxScore({ events: r.events(), final: { period: HALF, score: { home: 0, away: 0 } } } as unknown as Parameters<typeof playerBoxScore>[0], rules).players);
    const card = (): string => cardRow(r.h.call<FakeEl[]>("markCardContent"), "game");
    // Every line here is a passer's.
    const want = (l: PlayerLine): string => wantRow("QB", l);
    const open = (id: string): void => void r.h.call("openMarkCard", id);
    const first = wants().find((l) => (l.passing?.attempts ?? 0) > 0) as PlayerLine;
    open(first.id);
    expect(r.boxes()).toBe(1);
    expect(card()).toBe(want(first));
    r.h.call("closeMarkCard");
    open(first.id);
    expect(r.boxes(), "nothing new to ask for").toBe(0);
    r.h.call("closeMarkCard");
    const line = (): PlayerLine => wants().find((l) => l.id === first.id) as PlayerLine;
    for (let i = 0; i < 60 && statLine(line()) === statLine(first); i++) await next(r);
    expect(r.top()).toBe("game");
    open(first.id);
    expect(card()).toBe("Loading...");
    expect(cardText(r.h.call<FakeEl[]>("markCardContent"))).not.toContain(want(first));
    expect(r.boxes()).toBe(1);
    expect(card()).toBe(want(line()));
    // The roster's card says the same.
    expect(cardRow(r.h.call<FakeEl[]>("cardBody", first.id), "game")).toBe(want(line()));
    // Open while a play runs: the worker has counted that play, so nothing is asked until it is over.
    r.h.call("closeMarkCard");
    r.events().push(r.events().at(-1) as GameEvent);
    app.animating = true;
    open(first.id);
    expect(r.boxes()).toBe(0);
    expect(card()).toBe("Shown after the play");
    r.events().pop();
    app.animating = false;
    await next(r);
    expect(r.boxes(), "asked once the play is over").toBe(1);
    expect(card()).toBe(want(line()));
  });

  it("Final and its box score wait for the whole game's numbers", async () => {
    const r = await m.open(saves.last);
    openBox(r);
    expect(r.boxes()).toBe(1);
    const old = r.h.app["box"];
    await next(r);
    expect(r.top()).toBe("end");
    expect(r.h.app["box"]).toBe(old);
    const sheet = (): string => r.h.call<FakeEl[]>("boxBody", "Team").map((e) => e.textContent).join(" ");
    expect(r.text("endBody")).not.toContain("Top players");
    expect(sheet()).toContain("Loading...");
    expect(r.boxes()).toBe(1);
    expect(r.text("endBody")).toContain("Top players");
    expect(sheet()).toContain(wantYards(r));
  });

  const act = (r: Rig, action: string): void => void r.h.call("act", (r.h.app["stack"] as unknown as unknown[]).at(-1), { key: "", label: "", on: true, action });
  const inGame = (r: Rig): boolean => r.h.app["game"] !== null && r.request() !== null;
  /** The way back to the game he left: the main menu's Continue, or the hub's Resume the game and Pregame's Start. */
  const goBack = async (r: Rig): Promise<void> => {
    if (m.name === "quick play") (r.h.app as unknown as { client: { send(m: ToWorker): void } }).client.send({ t: "resume", save: saves.at as SaveData });
    else {
      r.h.call("openPregame");
      await r.deliver();
      expect(r.top()).toBe("pregame");
      r.h.call("startFranchiseGame");
    }
    await r.deliver();
  };
  const reached = [
    ["by playing", async () => {
      const r = await m.open(saves.before);
      await next(r);
      return r;
    }],
    ["after a reload", () => m.open(saves.at)],
  ] as const;

  for (const [how, get] of reached) {
    const quit = async (): Promise<Rig> => {
      const r = await get();
      expect(r.top()).toBe("halftime");
      act(r, "pause");
      expect(r.top()).toBe("pause");
      act(r, m.name === "quick play" ? "quit" : "frQuit");
      await r.deliver();
      expect(r.h.app["game"]).toBeNull();
      expect(r.top()).toBe(m.name === "quick play" ? "title" : "hub");
      return r;
    };

    it(`Halftime reached ${how}: quit, then back to the same game, which opens at Halftime and goes on`, async () => {
      const r = await quit();
      await goBack(r);
      expect(r.top()).toBe("halftime");
      act(r, "continue");
      await flush();
      expect(r.top()).toBe("game");
      const seq = r.request()?.seq as number;
      await next(r);
      expect(r.request()?.seq).toBeGreaterThan(seq);
    });

    it(`Halftime reached ${how}: quit, then a new game starts`, async () => {
      const r = await quit();
      const stack = r.h.app["stack"];
      await flush();
      // What was left does nothing more.
      expect(r.h.app["stack"]).toBe(stack);
      if (m.name !== "quick play") act(r, "title");
      (r.h.app as unknown as { client: { send(m: ToWorker): void } }).client.send({ t: "newGame", leagueSeed: 2026, seed: 99, human: "home" });
      await r.deliver();
      expect(inGame(r)).toBe(true);
      expect(r.top()).toBe("game");
      expect(r.events()).toEqual([]);
      expect((r.h.app["game"] as unknown as GameNow).matchup.seed).toBe(99);
    });
  }

  it("a sim error at Halftime doesn't hold up the game after it", async () => {
    const r = await m.open(saves.at);
    r.h.call("showSimError", { name: "Error", message: "x", seed: null, playCount: null });
    await flush();
    expect(r.top()).toBe("simError");
    (r.h.app as unknown as { client: { send(m: ToWorker): void } }).client.send({ t: "newGame", leagueSeed: 2026, seed: 99, human: "home" });
    await r.deliver();
    expect(r.top()).toBe("game");
    expect((r.h.app["game"] as unknown as GameNow).matchup.seed).toBe(99);
  });
});
