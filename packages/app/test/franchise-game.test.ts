// F13, Pregame and Final in a franchise (docs/specs/m4-franchise-screens.md revision 2: the screen
// table's F13 row, F7 row 1, F11 "When you played your game", Decision 14 and settled O7). The
// worker's side (the userGame reply's seed and drive, the franchise box score), the screen models,
// and the App driven from the hub through Pregame, a game played with scripted answers through the
// quick-play game flow (onStep), Quit to the hub, a reload that resumes the same game, Final and the
// rest of the week, against a real FranchiseSession in Node.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, SeasonResult } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import type { DecisionAnswer, DecisionRequest } from "../src/engine/types";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 900_000, hookTimeout: 900_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
/** The same data under another code hash: the next version of the app. */
const nextBuild = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "9".repeat(64));
const RESTARTED = "Your game couldn't be resumed in this version. It starts again from kickoff.";
const SALT = 5;

const store = new Map<string, string>();
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});

/** An object whose every method is a no-op (play and other awaited calls resolve at once). */
function inert(over: Record<string, unknown> = {}): unknown {
  return new Proxy(over, {
    get: (t, p) => (p in t ? t[p as string] : p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)),
  });
}

type Top = { id: string } & Record<string, unknown>;
type Play = { game: { id: string; home: string; away: string }; human: string; resume: boolean; result: SeasonResult | null; matchup: unknown };
type Season = { view: SeasonView; play: Play | null; week: { results: Map<string, SeasonResult>; done: boolean; games: { id: string }[] } | null };
type Game = { franchise?: string; request: DecisionRequest | null; state: { score: { home: number; away: number }; playCount: number; phase: string } | null; matchup: { seed: number; leagueSeed: number }; events: unknown[] } | null;

/** The App over the fake DOM with a real FranchiseSession behind its client; drawing, animation and timers are no-ops. */
function gameApp(build = prepared) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: ToWorker[] = [];
  const fs = new FranchiseSession(build, (m: FromWorker) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: ToWorker) => {
        sent.push(structuredClone(m));
        if (m.t === "franchise") queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
        // The worker's route (worker.ts): a franchise box score from the franchise session.
        if (m.t === "box" && m.franchise === true) fs.box(m.tag);
      },
    },
    storage: false,
    hasSave: false,
    checking: false,
    pressed: null,
    queue: Promise.resolve(),
    render: () => undefined,
    renderStatus: () => undefined,
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    applyMode: () => undefined,
    wait: () => Promise.resolve(),
    persist: () => {
      throw new Error("a franchise game must not write the quick-play save");
    },
    intro: null,
    flights: inert(),
    animator: inert(),
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
  });
  const pump = (): void => {
    for (let k = 0; queue.length > 0 && k < 100_000; k++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  /** Pumps the worker and waits for the App's step queue until both are idle. */
  const settle = async (): Promise<void> => {
    for (let k = 0; k < 1000; k++) {
      pump();
      await (hh.app as unknown as { queue: Promise<void> }).queue;
      if (queue.length === 0) return;
    }
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const fr = (): Record<string, unknown> & { record: { writtenAt: string; save: FranchiseState }; season: Season } => (hh.app as unknown as { fr: Record<string, unknown> & { record: { writtenAt: string; save: FranchiseState }; season: Season } }).fr;
  const reqs = (op: string): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req).filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const game = (): Game => hh.app["game"] as unknown as Game;
  /** One answer through the App's own route (sendAnswer), then the worker's reply through onStep. */
  const answer = async (a: DecisionAnswer): Promise<void> => {
    hh.call("sendAnswer", game(), a);
    await settle();
  };
  return { hh, app: hh.app, pump, settle, key, top, fr, reqs, model, frame, game, answer, sent, fs };
}
type A = ReturnType<typeof gameApp>;

/** A new franchise for seed 2026, slot 6, auto-drafted, on the hub at week 1 (the user has a game). */
function toHub(a: A): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  a.key("Escape");
  a.key("2");
  a.key("1");
  expect(a.top().id).toBe("draftRecap");
  a.key("1");
  // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
  expect(a.top().id).toBe("pickGuy");
  a.key("Escape");
  expect(a.top().id).toBe("hub");
}

/** Plays answers with the scripted human until the game ends or `max` answers were sent. */
async function play(a: A, max = Infinity): Promise<number> {
  let n = 0;
  for (; n < max; n++) {
    const req = a.game()?.request ?? null;
    if (req === null) break;
    await a.answer(scriptedAnswer(req, SALT));
  }
  return n;
}

// ---------------------------------------------------------------- the worker's side

/** Long enough to read Finish it for me's question: a quicker second press is ignored (touch.rowGuardMs). */
const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 350));

describe("F13 worker: the userGame reply's seed and drive, and the franchise box score", () => {
  it("seed is the game's seed (the handed-in result's), drive is the open drive or null, and box answers for the game in progress and the one just finished", () => {
    let last: FromWorker | null = null;
    const all: FromWorker[] = [];
    const fs = new FranchiseSession(prepared, (m) => {
      last = structuredClone(m);
      all.push(last);
    });
    const ask = (req: FranchiseRequest): FranchiseReply => {
      fs.handle(req);
      const m = last as FromWorker | null;
      if (m === null || m.t !== "franchise") throw new Error(`${req.op}: no reply`);
      return m.res;
    };
    const teams = ask({ op: "teams", seed: 2026 });
    if (teams.op !== "teams") throw new Error("teams");
    ask({ op: "create", seed: 2026, userTeam: (teams.teams[5] as { id: string }).id, draftSlot: 6, standouts: false, closeCalls: false });
    ask({ op: "setAutoDraft", on: true });
    ask({ op: "runDraft", through: "end" });
    // No game yet: no box score.
    const before = all.length;
    fs.box({ seed: 1, events: 0 });
    expect(all.length).toBe(before);
    let r = ask({ op: "startUserGame" });
    if (r.op !== "userGame") throw new Error(r.op);
    const seed = r.seed;
    expect(Number.isSafeInteger(seed)).toBe(true);
    let drives = 0;
    for (let n = 0; n < 2000 && r.op === "userGame" && r.request !== null; n++) {
      expect(r.seed).toBe(seed);
      if (r.drive !== null && r.drive !== undefined) {
        drives++;
        expect(r.drive.plays).toBeGreaterThanOrEqual(0);
        expect(r.state?.possession).toBe(r.drive.team);
      }
      if (n === 30) {
        fs.box({ seed: seed as number, events: 7 });
        const b = last as FromWorker | null;
        expect(b?.t).toBe("box");
        if (b?.t === "box") expect(b.tag).toEqual({ seed, events: 7 });
      }
      r = ask({ op: "answerUserGame", answer: scriptedAnswer(r.request, SALT) });
    }
    if (r.op !== "userGame") throw new Error(r.op);
    expect(drives).toBeGreaterThan(0);
    expect(r.request).toBeNull();
    expect(r.drive).toBeNull();
    expect(r.result?.seed).toBe(seed);
    // The game just handed in still has its box score (the Final screen's).
    fs.box();
    const fin = last as FromWorker | null;
    expect(fin?.t).toBe("box");
    if (fin?.t === "box") expect({ home: fin.box.home.points, away: fin.box.away.points }).toEqual(r.result?.score);
  });

  it("messages: a box request may carry franchise: true; any other value is dropped", () => {
    expect(isToWorker({ t: "box", franchise: true })).toBe(true);
    expect(isToWorker({ t: "box", tag: { seed: 1, events: 2 }, franchise: false })).toBe(true);
    expect(isToWorker({ t: "box", franchise: "yes" })).toBe(false);
  });
});

// ---------------------------------------------------------------- the screen models

describe("F13 screen models: Pregame, Final and the Esc menu in a franchise", () => {
  it("Pregame: Start, Your roster, Their roster, Esc (4 choices); resuming adds Finish it for me (5); never Coach the other team or New matchup", () => {
    const fresh = S.pregameScreen({ resume: false, ready: true });
    expect(fresh.rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Start", "2 Your roster", "3 Their roster", "Esc Back"]);
    const loading = S.pregameScreen({ resume: false, ready: false });
    expect(loading.rows[0]).toMatchObject({ on: false, reason: "loading the teams" });
    const resume = S.pregameScreen({ resume: true, ready: true, resumeNote: "Comets 7, Herons 10, 2nd 14:53" });
    expect(resume.rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Resume the game", "2 Your roster", "3 Their roster", "4 Finish it for me", "Esc Back"]);
    expect(resume.rows[0]?.note).toBe("Comets 7, Herons 10, 2nd 14:53");
    expect(resume.rows[3]?.note).toBe(S.FINISH_GAME_NOTE);
    expect(S.pregameScreen({ resume: true, ready: true, starting: true }).rows.filter((r) => r.on).map((r) => r.label)).toEqual(["Your roster", "Their roster", "Back"]);
    for (const m of [fresh, loading, resume]) {
      expect(m.rows.length).toBeLessThanOrEqual(7);
      expect(m.rows.some((r) => r.action === "swap" || r.action === "newMatchup")).toBe(false);
    }
    // Quick play's Pregame is unchanged.
    expect(S.pregameScreen().rows.map((r) => r.action)).toEqual(["start", "swap", "newMatchup", "yourRoster", "theirRoster", "back"]);
  });

  it("Final: Box score and Continue only; the Esc menu's row 7 is Quit to the hub with the franchise's seed line", () => {
    expect(S.endScreen({ franchise: true }).rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Box score", "2 Continue"]);
    expect(S.endScreen().rows.map((r) => r.label)).toEqual(["Box score", "Rematch", "New matchup", "Main menu"]);
    const p = S.pauseScreen({ hasPlay: true, speed: "1x", seed: 42, leagueSeed: 2026, franchise: true });
    expect(p.rows).toHaveLength(7);
    expect(p.rows[6]).toMatchObject({ key: "7", label: "Quit to the hub", action: "frQuit" });
    expect(p.lines).toEqual(["Game seed 42, franchise seed 2026."]);
    expect(S.pauseScreen({ hasPlay: true, speed: "1x", seed: 42, leagueSeed: 2026 }).rows[6]?.label).toBe("Quit to main menu");
  });
});

// ---------------------------------------------------------------- the App

describe("F13 in the App: Pregame, the game, Quit to the hub, a reload, Final and the rest of the week", () => {
  let uninterrupted: SeasonResult;

  it("an uninterrupted game: Pregame from the hub, Start, the game through onStep, saved after every answer, Final, then F11 and the hub", async () => {
    const a = gameApp();
    toHub(a);
    const v = a.fr().season.view;
    const mine = v.userGame?.gameId as string;
    expect(a.model().rows[0]).toMatchObject({ label: "Play this game", on: true });
    a.key("1");
    expect(a.top().id).toBe("pregame");
    expect(a.reqs("teamSummary").length).toBeGreaterThanOrEqual(2);
    expect(a.model().rows.map((r) => r.label)).toEqual(["Start", "Your roster", "Their roster", "Back"]);
    expect(a.model().rows[0]?.on).toBe(true);
    const p = a.fr().season.play as Play;
    const nick = (id: string): string => (a.fr().season as unknown as { teams: { id: string; nickname: string }[] }).teams.find((t) => t.id === id)?.nickname ?? id;
    const text = a.frame().textContent;
    expect(text).toContain(nick(p.game.home));
    expect(text).toContain(nick(p.game.away));
    // Their roster opens the franchise roster (F9) for the opponent; Esc comes back.
    a.key("3");
    expect(a.top()).toMatchObject({ id: "fRoster", teamId: p.human === "home" ? p.game.away : p.game.home });
    a.key("Escape");
    expect(a.top().id).toBe("pregame");
    // Start.
    a.key("1");
    await a.settle();
    expect(a.reqs("startUserGame")).toHaveLength(1);
    expect(a.top().id).toBe("game");
    expect(a.game()?.franchise).toBe(mine);
    expect(a.game()?.matchup.leagueSeed).toBe(2026);
    const saves0 = a.reqs("save").length;
    const n = await play(a, 15);
    expect(n).toBe(15);
    // Every answer went to the franchise session, none to quick play's, and each was saved.
    expect(a.reqs("answerUserGame")).toHaveLength(15);
    expect(a.sent.filter((m) => m.t === "answer")).toHaveLength(0);
    expect(a.reqs("save").length - saves0).toBe(15);
    expect(a.fr().record.save.userGameInProgress?.log).toHaveLength(15);
    // The box score comes from the franchise session.
    a.hh.call("requestBox");
    expect(a.sent.at(-1)).toMatchObject({ t: "box", franchise: true });
    expect(a.app["box"]).not.toBeNull();
    // Play on to the end.
    await play(a);
    const g = a.game();
    expect(g?.request).toBeNull();
    expect(g?.state?.phase).toBe("final");
    expect(a.top().id).toBe("end");
    expect(a.model().rows.map((r) => r.label)).toEqual(["Box score", "Continue"]);
    const result = a.fr().season.play?.result as SeasonResult;
    expect(result.gameId).toBe(mine);
    expect(result.seed).toBe(g?.matchup.seed);
    expect(result.score).toEqual(g?.state?.score);
    uninterrupted = result;
    // Saved after the game: the result is in the record, no game in progress.
    const saved = a.fr().record.save;
    expect(saved.season.results.find((r) => r.gameId === mine)?.digest).toBe(result.digest);
    expect(saved.userGameInProgress ?? null).toBeNull();
    // Box score, then back to Final.
    a.key("1");
    expect(a.top()).toMatchObject({ id: "box", tab: "Team" });
    a.key("Escape");
    expect(a.top().id).toBe("end");
    // Continue: F11 with your game final and the rest of the week simulating.
    const sims = a.reqs("simGame").length;
    a.key("2");
    expect(a.game()).toBeNull();
    expect(a.top().id).toBe("weekResults");
    const w = a.fr().season.week;
    expect(w?.games[0]?.id).toBe(mine);
    expect(w?.done).toBe(true);
    const others = a.reqs("simGame").slice(sims).map((r) => (r as { gameId: string }).gameId);
    expect(others).not.toContain(mine);
    expect(others.length).toBe((w?.games.length ?? 0) - 1);
    expect(w?.results.get(mine)?.digest).toBe(result.digest);
    a.key(" ");
    expect(a.top().id).toBe("hub");
    expect(a.fr().season.view.openWeek).toBe(2);
  });

  it("Quit to the hub keeps the game (Resume the game, Sim goes on from there); a reload resumes it where it stood and, with the same calls, it ends as the uninterrupted game did", async () => {
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 20);
    const stood = a.game()?.state;
    const events = a.game()?.events.length;
    // The Esc menu in a franchise game: Quit to the hub.
    a.hh.call("openOverlay", { id: "pause" });
    expect(a.model().rows[6]?.label).toBe("Quit to the hub");
    expect(a.model().lines?.[0]).toMatch(/^Game seed \d+, franchise seed 2026\.$/);
    a.key("7");
    expect(a.game()).toBeNull();
    expect(a.top().id).toBe("hub");
    const rows = a.model().rows;
    expect(rows[0]?.label).toBe("Resume the game");
    expect(rows[0]?.note).toMatch(/\d+, .+ \d+, .+ \d+:\d\d$/);
    expect(rows[1]).toMatchObject({ on: true, label: "Sim the rest of the week", note: "your game goes on from where you stopped" });
    // A reload: a new App and worker load the stored record (F2 Continue).
    const b = gameApp();
    const save = structuredClone(a.fr().record.save);
    b.hh.call("storeFranchise", save);
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save }, "continue");
    b.pump();
    expect(b.top().id).toBe("hub");
    expect(b.model().rows[0]?.label).toBe("Resume the game");
    b.key("1");
    expect(b.model().rows.map((r) => r.label)).toEqual(["Resume the game", "Your roster", "Their roster", "Finish it for me", "Back"]);
    b.key("1");
    await b.settle();
    expect(b.top().id).toBe("game");
    // Resumed, never re-rolled: the same events, score and play count.
    expect(b.game()?.events.length).toBe(events);
    expect(b.game()?.state?.score).toEqual(stood?.score);
    expect(b.game()?.state?.playCount).toBe(stood?.playCount);
    await play(b);
    const result = b.fr().season.play?.result as SeasonResult;
    expect(b.top().id).toBe("end");
    // Same seed and calls give the same game.
    expect(result.digest).toBe(uninterrupted.digest);
    expect(result.score).toEqual(uninterrupted.score);
  });

  it("Finish it for me: the first press says what it means, the second plays it on from where he stopped; Play stays off for it (no re-roll, even after a reload)", async () => {
    const a = gameApp();
    toHub(a);
    const mine = a.fr().season.view.userGame?.gameId as string;
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 10);
    const before = structuredClone(a.fr().record.save);
    a.hh.call("openOverlay", { id: "pause" });
    a.key("7");
    a.key("1");
    expect(a.top().id).toBe("pregame");
    a.key("4");
    expect(a.app["status"]).toBe(S.FINISH_GAME_ASK);
    expect(a.reqs("simGame")).toHaveLength(0);
    await pause();
    a.key("4");
    expect(a.reqs("simGame")).toHaveLength(1);
    expect(a.reqs("abandonUserGame")).toHaveLength(0);
    expect(a.top().id).toBe("hub");
    expect(a.app["status"]).toMatch(/^Your coach finished the game: .+ \d+, .+ \d+\.$/);
    const saved = a.fr().record.save;
    expect(saved.userGameInProgress ?? null).toBeNull();
    // It is final from where he stopped: Sim ahead's End of the game gives the same result from that save.
    let reply: FromWorker | null = null;
    const ref = new FranchiseSession(prepared, (m) => (reply = structuredClone(m)));
    ref.handle({ op: "load", save: before });
    ref.handle({ op: "startUserGame" });
    const now = (): Extract<FranchiseReply, { op: "userGame" }> => {
      const r = reply as FromWorker | null;
      if (r === null || r.t !== "franchise" || r.res.op !== "userGame") throw new Error("userGame");
      return r.res;
    };
    for (let q = now().request; q !== null; q = now().request) ref.handle({ op: "autoAnswerUserGame", seq: q.seq, stretch: true });
    expect(saved.season.results.find((x) => x.gameId === mine)?.digest).toBe(now().result?.digest);
    // Play is off for it; only the sim played it. Pressing 1 starts nothing.
    const rows = a.model().rows;
    expect(rows[0]).toMatchObject({ label: "Play this game", on: false, reason: "your game is final" });
    expect(rows[1]).toMatchObject({ label: "Sim the rest of the week", on: true });
    const starts = a.reqs("startUserGame").length;
    a.key("1");
    expect(a.top().id).toBe("hub");
    expect(a.reqs("startUserGame")).toHaveLength(starts);
    // A reload keeps it final: the stored record holds the result.
    const b = gameApp();
    b.hh.call("storeFranchise", structuredClone(saved));
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save: structuredClone(saved) }, "continue");
    b.pump();
    expect(b.model().rows[0]).toMatchObject({ on: false, reason: "your game is final" });
  });

  it("a sim error during a franchise game: Restart from last save reloads the franchise (the hub with Resume the game), never the quick-play save; quick play's Start never reaches the franchise", async () => {
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 6);
    a.hh.call("showSimError", { name: "Error", message: "boom", seed: null, playCount: null });
    expect(a.top()).toMatchObject({ id: "simError", franchise: true });
    expect(a.fr().season.play).toBeNull();
    const loads = a.reqs("load").length;
    a.key("2");
    expect(a.sent.some((m) => m.t === "resume")).toBe(false);
    expect(a.reqs("load")).toHaveLength(loads + 1);
    await a.settle();
    expect(a.game()).toBeNull();
    expect(a.top().id).toBe("hub");
    expect(a.model().rows[0]?.label).toBe("Resume the game");
    // Quick play's Pregame Start after leaving the franchise sends newGame, not startUserGame.
    a.key("Escape");
    a.key("3");
    expect(a.top().id).toBe("title");
    const starts = a.reqs("startUserGame").length;
    (a.app as unknown as { stack: unknown[] }).stack = [{ id: "title" }, { id: "pregame" }];
    a.key("1");
    expect(a.reqs("startUserGame")).toHaveLength(starts);
    expect(a.sent.at(-1)).toMatchObject({ t: "newGame" });
  });

  it("F11: while the Franchise menu is open over week results no new simGame goes out; closing it runs the rest", () => {
    const a = gameApp();
    toHub(a);
    // Open the menu over week results before the first sim reply lands: the queue holds.
    a.hh.call("pick", "2");
    expect(a.top().id).toBe("weekResults");
    a.hh.call("openOverlay", { id: "franchiseMenu" });
    a.pump();
    const w = a.fr().season.week as unknown as { held?: boolean; done: boolean; queue: string[]; results: Map<string, SeasonResult> };
    expect(w.held).toBe(true);
    expect(a.reqs("simGame")).toHaveLength(1);
    expect(w.results.size).toBe(1);
    a.key("Escape");
    expect(a.top().id).toBe("weekResults");
    expect(w.done).toBe(true);
    expect(a.reqs("simGame").length).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------- a build change (H4)

describe("a game in progress opened under another build: the app says it starts again from kickoff", () => {
  let base: FranchiseState;
  let midGame: FranchiseState;

  /** A reload: a new App and worker, the stored record checked for the title's note ("note") as at boot, then Continue. */
  function reload(save: FranchiseState, build = prepared): A {
    const b = gameApp(build);
    b.hh.call("storeFranchise", structuredClone(save));
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save: structuredClone(save) }, "note");
    b.pump();
    franchiseContinue(b);
    return b;
  }

  /** The main menu's Franchise row, then Continue. */
  function franchiseContinue(b: A): void {
    b.key("3");
    expect(b.top().id).toBe("franchise");
    b.key("1");
    expect(b.top().id).toBe("hub");
  }

  /** From the hub: Pregame, then Start (or Resume the game). */
  async function start(b: A): Promise<void> {
    b.key("1");
    expect(b.top().id).toBe("pregame");
    b.key("1");
    await b.settle();
    expect(b.top().id).toBe("game");
  }

  beforeAll(async () => {
    const a = gameApp();
    toHub(a);
    base = structuredClone(a.fr().record.save);
    await start(a);
    await play(a, 15);
    midGame = structuredClone(a.fr().record.save);
    expect(midGame.userGameInProgress?.log).toHaveLength(15);
  });

  it("shows the line when the game starts, once: after a reload of the restarted game it resumes without it", async () => {
    const b = reload(midGame, nextBuild);
    await start(b);
    expect(b.game()?.state?.playCount ?? 0).toBe(0);
    expect(b.app["status"]).toBe(RESTARTED);
    b.app["status"] = "";
    await play(b, 5);
    expect(b.app["status"]).not.toBe(RESTARTED);
    const c = reload(b.fr().record.save, nextBuild);
    await start(c);
    expect(c.app["status"]).not.toBe(RESTARTED);
  });

  it("still shows it after Save and exit and Continue in the same page, before the game was started again", async () => {
    const b = reload(midGame, nextBuild);
    (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "save" }, "seasonExitSave");
    b.pump();
    expect(b.top().id).toBe("title");
    franchiseContinue(b);
    await start(b);
    expect(b.app["status"]).toBe(RESTARTED);
  });

  it("doesn't show it for a game that resumes under the same build", async () => {
    const b = reload(midGame);
    await start(b);
    expect(b.game()?.events.length).toBeGreaterThan(0);
    expect(b.app["status"]).not.toBe(RESTARTED);
  });

  it("doesn't show it under another build when no game was started", async () => {
    const b = reload(base, nextBuild);
    await start(b);
    expect(b.app["status"]).not.toBe(RESTARTED);
  });

  /** The restarted game started, a few answers given, then back to the hub: only now can it be finished for him. */
  async function answerSome(b: A): Promise<void> {
    await start(b);
    await play(b, 5);
    b.hh.call("leaveFranchiseGame");
    b.pump();
    expect(b.top().id).toBe("hub");
  }

  it("doesn't carry it to the next game when the restarted one is finished for him", async () => {
    const b = reload(midGame, nextBuild);
    await answerSome(b);
    b.key("1");
    b.key("4");
    await pause();
    b.key("4");
    expect(b.reqs("simGame")).toHaveLength(1);
    // The rest of the week, and any bye after it, until the next game of his.
    for (let n = 0; n < 4 && b.fr().season.view.userGame === null; n++) {
      b.key("2");
      b.key(" ");
      expect(b.top().id).toBe("hub");
    }
    await start(b);
    expect(b.app["status"]).not.toBe(RESTARTED);
  });

  it("doesn't carry it to the next game when the hub's row finished the restarted one", async () => {
    const b = reload(midGame, nextBuild);
    await answerSome(b);
    for (let n = 0; n < 5 && (n === 0 || b.fr().season.view.userGame === null); n++) {
      b.key("2");
      b.key(" ");
      expect(b.top().id).toBe("hub");
    }
    await start(b);
    expect(b.app["status"]).not.toBe(RESTARTED);
  });

  it("doesn't carry it to a new franchise made in its place", async () => {
    const b = reload(midGame, nextBuild);
    b.hh.call("leaveSeason");
    toHub(b);
    await start(b);
    expect(b.app["status"]).not.toBe(RESTARTED);
  });

  /** The app's side of Load a backup (backupFlow.ts), past its file picker. */
  type Host = { ask: (r: FranchiseRequest) => Promise<FranchiseReply>; loaded: (record: unknown, res: FranchiseReply, message: string) => void; keep: (record: unknown, unsaved: boolean) => void };
  const host = (b: A): Host => (b.app as unknown as { backup: { host: Host } }).backup.host;

  it("a loaded backup answers for itself: no line for one that resumes, the line for one from another build", async () => {
    const held = midGame.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>;
    const kept: FranchiseState = { ...midGame, userGameInProgress: { ...held, build: { ...held.build, codeHash: "9".repeat(64) } } };
    for (const [save, shows] of [[kept, false], [midGame, true]] as const) {
      const b = reload(midGame, nextBuild);
      const asked = host(b).ask({ op: "load", save: structuredClone(save) });
      b.pump();
      const res = await asked;
      expect(res).toMatchObject({ op: "opened", userGame: shows ? "restarted" : "kept" });
      host(b).loaded({ writtenAt: "2026-12-01T00:00:00.000Z", save }, res, "Loaded.");
      b.pump();
      await start(b);
      expect(b.app["status"] === RESTARTED).toBe(shows);
    }
  });

  it("doesn't carry it to another tab's save", () => {
    const b = reload(midGame, nextBuild);
    expect(b.fr()["gameRestarted"]).toBe(true);
    host(b).keep({ writtenAt: "2026-12-01T00:00:00.000Z", save: base }, false);
    expect(b.fr()["gameRestarted"]).toBe(false);
  });
});
