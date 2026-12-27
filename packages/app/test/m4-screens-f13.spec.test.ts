// Spec checks for F13, Pregame and Final in a franchise (docs/specs/m4-franchise-screens.md
// revision 2: the screen table's F13 row, F7 row 1, Decision 14, settled O7, C1), beside
// franchise-game.test.ts (whose App harness this file copies). Gaps filled: a game he hands over is
// finished from where he stopped (Decision 14 as changed 2026-12-25), Resume's note is the peek's, the quick-play
// save untouched, the caps with decision counts, one gold mark, Esc on Pregame starts nothing.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, SeasonResult } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseGamePeek, FranchiseRequest, FromWorker, SeasonView, ToWorker } from "../src/engine/protocol";
import type { DecisionAnswer, DecisionRequest } from "../src/engine/types";
import * as SE from "../src/ui/season";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 900_000, hookTimeout: 900_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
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
function gameApp() {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: ToWorker[] = [];
  const fs = new FranchiseSession(prepared, (m: FromWorker) => hh.call("onWorker", structuredClone(m)));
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


/** Gold marks on screen: menu rows' highlight and selected table lines, outside inert subtrees. */
function goldMarks(root: FakeEl): FakeEl[] {
  const out: FakeEl[] = [];
  const walk = (e: FakeEl, inert: boolean): void => {
    const now = inert || e.attrs.has("inert") || e.inert;
    if (!now && ((e.tagName === "button" && e.classes.includes("row") && e.classes.includes("hl")) || (e.tagName === "tr" && e.classes.includes("sel")))) out.push(e);
    for (const c of e.elements) walk(c, now);
  };
  walk(root, false);
  return out;
}

/** A bare worker session's reply. */
function ask(fs: FranchiseSession, last: { m: FromWorker | null }, req: FranchiseRequest): Extract<FromWorker, { t: "franchise" }>["res"] {
  fs.handle(structuredClone(req));
  const m = last.m;
  if (m === null || m.t !== "franchise") throw new Error(req.op);
  return m.res;
}

/** Sim ahead's End of the game from this save: his game's result. */
function endOfGame(save: FranchiseState, id: string): SeasonResult {
  const last: { m: FromWorker | null } = { m: null };
  const fs = new FranchiseSession(prepared, (m) => (last.m = structuredClone(m)));
  ask(fs, last, { op: "load", save: structuredClone(save) });
  let r = ask(fs, last, { op: "startUserGame" });
  while (r.op === "userGame" && r.request !== null) r = ask(fs, last, { op: "autoAnswerUserGame", seq: r.request.seq, stretch: true });
  if (r.op !== "userGame" || r.result?.gameId !== id) throw new Error("no result");
  return r.result;
}

/** Long enough to read Finish it for me's question: a quicker second press is ignored (touch.rowGuardMs). */
const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 350));

describe("F13 screen table: choices and decisions", () => {
  it("Pregame 4 choices with 1 decision (Start); on resume 5 choices with 2 decisions (Resume, Finish it for me); Final 2 with none", () => {
    const fresh = S.pregameScreen({ resume: false, ready: true });
    const resume = S.pregameScreen({ resume: true, ready: true, resumeNote: "x" });
    const decisions = (m: S.ScreenModel): string[] => m.rows.filter((r) => r.key !== "Esc" && !/roster/i.test(r.label)).map((r) => r.label);
    expect(fresh.rows).toHaveLength(4);
    expect(decisions(fresh)).toEqual(["Start"]);
    expect(resume.rows).toHaveLength(5);
    expect(decisions(resume)).toEqual(["Resume the game", "Finish it for me"]);
    const fin = S.endScreen({ franchise: true });
    expect(fin.rows).toHaveLength(2);
    for (const m of [fresh, resume, fin]) {
      expect(new Set(m.rows.map((r) => r.key)).size).toBe(m.rows.length);
      for (const r of m.rows) expect(`${r.label} ${r.note ?? ""}`).not.toMatch(/Coach the other team|New matchup|Rematch/);
    }
  });
});

describe("F13 in the App: gaps", () => {
  it("Esc on Pregame goes back to the hub and starts nothing; Pregame and the hub each show one gold mark", () => {
    const a = gameApp();
    toHub(a);
    expect(goldMarks(a.frame()), "hub").toHaveLength(1);
    a.key("1");
    expect(a.top().id).toBe("pregame");
    expect(goldMarks(a.frame()), "pregame").toHaveLength(1);
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    expect(a.reqs("startUserGame")).toHaveLength(0);
    expect(a.fr().record.save.userGameInProgress ?? null).toBeNull();
  });

  it("with a game in progress the hub's row 1 and Pregame's Resume carry the peek's note (W4): exactly peekNote of peekUserGame", async () => {
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 12);
    a.hh.call("openOverlay", { id: "pause" });
    a.key("7");
    expect(a.top().id).toBe("hub");
    await a.settle();
    // The worker's own peek of the stored game.
    const last: { m: FromWorker | null } = { m: null };
    const fs = new FranchiseSession(prepared, (m) => (last.m = structuredClone(m)));
    ask(fs, last, { op: "load", save: structuredClone(a.fr().record.save) });
    const peek = ask(fs, last, { op: "peekUserGame" });
    if (peek.op !== "userGamePeek" || peek.peek === null) throw new Error("no peek");
    const teams = (a.fr().season as unknown as { teams: { id: string; nickname: string }[] }).teams;
    const note = SE.peekNote(peek.peek as FranchiseGamePeek, (id) => teams.find((t) => t.id === id)?.nickname ?? id);
    expect(a.model().rows[0]).toMatchObject({ label: "Resume the game", note });
    expect(note).toMatch(/\d+, .+ \d+, .+/);
    a.key("1");
    expect(a.model().rows[0]).toMatchObject({ label: "Resume the game", note });
  });

  it("Decision 14 (changed 2026-12-25): a game he hands over goes on from where he stopped, never from kickoff", async () => {
    const a = gameApp();
    toHub(a);
    const before = structuredClone(a.fr().record.save);
    const mine = a.fr().season.view.userGame?.gameId as string;
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 25);
    const stood = a.game()?.state?.score;
    const left = structuredClone(a.fr().record.save);
    a.hh.call("openOverlay", { id: "pause" });
    a.key("7");
    a.key("1");
    a.key("4");
    await pause();
    a.key("4");
    expect(a.reqs("abandonUserGame")).toHaveLength(0);
    expect(a.top().id).toBe("hub");
    a.key("2");
    await a.settle();
    expect(a.top().id).toBe("weekResults");
    const simmed = a.fr().season.week?.results.get(mine);
    expect(simmed).toBeDefined();
    // The same game simmed from the save before it was ever started.
    const last: { m: FromWorker | null } = { m: null };
    const fs = new FranchiseSession(prepared, (m) => (last.m = structuredClone(m)));
    ask(fs, last, { op: "load", save: before });
    const r = ask(fs, last, { op: "simGame", gameId: mine });
    if (r.op !== "sim") throw new Error("sim");
    const fresh = r.played.find((x) => x.gameId === mine) as SeasonResult;
    expect(simmed?.digest).not.toBe(fresh.digest);
    expect(simmed?.digest).toBe(endOfGame(left, mine).digest);
    expect(simmed?.score.home).toBeGreaterThanOrEqual(stood?.home as number);
    expect(simmed?.score.away).toBeGreaterThanOrEqual(stood?.away as number);
  });

  it("the franchise game never writes the quick-play save or its time (the harness's persist throws; localStorage's quick-save time is untouched)", async () => {
    store.delete("clipboard-football.saveWrittenAt");
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a);
    expect(a.top().id).toBe("end");
    expect(store.has("clipboard-football.saveWrittenAt")).toBe(false);
    expect(a.sent.some((m) => m.t === "answer")).toBe(false);
    expect(goldMarks(a.frame()), "final").toHaveLength(1);
    expect(a.model().rows.map((r) => r.label)).toEqual(["Box score", "Continue"]);
  });
});

// ---------------------------------------------------------------- re-check after 2c9ffc1

/** A reload: a new App and worker given the stored record (F2 Continue). */
function reload(a: A): A {
  const b = gameApp();
  const save = structuredClone(a.fr().record.save);
  b.hh.call("storeFranchise", save);
  (b.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "load", save }, "continue");
  b.pump();
  expect(b.top().id).toBe("hub");
  return b;
}

describe("re-check: quit after a reload, restart, the F11 hold under Settings, the bracket's champion, Final's Esc", () => {
  it("Decision 14 after a reload: finished for him there, from where he stopped, Play is off and stays off after another reload", async () => {
    const a = gameApp();
    toHub(a);
    const mine = a.fr().season.view.userGame?.gameId as string;
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 10);
    a.hh.call("openOverlay", { id: "pause" });
    a.key("7");
    const left = structuredClone(a.fr().record.save);
    const b = reload(a);
    b.key("1");
    expect(b.top().id).toBe("pregame");
    b.key("4");
    await pause();
    b.key("4");
    await b.settle();
    expect(b.top().id).toBe("hub");
    expect(b.model().rows[0]).toMatchObject({ on: false, reason: "your game is final" });
    const stored = b.fr().record.save;
    expect(stored.userGameInProgress ?? null).toBeNull();
    expect(stored.season.results.find((x) => x.gameId === mine)?.digest).toBe(endOfGame(left, mine).digest);
    const c = reload(b);
    expect(c.model().rows[0]).toMatchObject({ on: false, reason: "your game is final" });
    c.key("1");
    expect(c.top().id).toBe("hub");
    expect(c.reqs("startUserGame")).toHaveLength(0);
  });

  it("Restart from last save after a sim error resumes the franchise game at the stored play, never the quick-play save", async () => {
    store.delete("clipboard-football.saveWrittenAt");
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a, 8);
    const stood = a.game()?.state;
    const log = a.fr().record.save.userGameInProgress?.log.length;
    expect(log).toBe(8);
    a.hh.call("showSimError", { name: "Error", message: "boom", seed: null, playCount: null });
    a.key("2");
    await a.settle();
    expect(a.top().id).toBe("hub");
    expect(a.sent.some((m) => m.t === "resume" || m.t === "newGame")).toBe(false);
    a.key("1");
    a.key("1");
    await a.settle();
    expect(a.top().id).toBe("game");
    expect(a.game()?.state?.playCount).toBe(stood?.playCount);
    expect(a.game()?.state?.score).toEqual(stood?.score);
    expect(store.has("clipboard-football.saveWrittenAt")).toBe(false);
  });

  it("F11 holds while Settings is open from the Franchise menu over week results, and runs the rest once back", () => {
    const a = gameApp();
    toHub(a);
    const ev = (k: string): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    a.hh.call("onKey", ev("2"));
    expect(a.top().id).toBe("weekResults");
    a.hh.call("onKey", ev("Escape"));
    expect(a.top().id).toBe("franchiseMenu");
    a.hh.call("onKey", ev("1"));
    expect(a.top().id).toBe("settings");
    a.pump();
    a.pump();
    expect(a.reqs("simGame")).toHaveLength(1);
    a.key("Escape");
    expect(a.top().id).toBe("franchiseMenu");
    expect(a.reqs("simGame")).toHaveLength(1);
    a.key("Escape");
    expect(a.top().id).toBe("weekResults");
    a.pump();
    expect(a.reqs("simGame").length).toBeGreaterThan(1);
    expect(a.fr().season.week?.done).toBe(true);
  });

  it("the bracket's champion block: none before the title game; after it, a team block with the champion's nickname, and a Champion group in the table view", () => {
    const a = gameApp();
    toHub(a);
    a.key("4");
    a.key("3");
    expect(a.frame().querySelectorAll(".br-champion")).toHaveLength(0);
    a.key("Escape");
    for (let n = 0; n < 40 && a.top().id === "hub"; n++) {
      const sim = a.model().rows.find((r) => r.action === "hubSim");
      if (sim === undefined || !sim.on) break;
      a.key("2");
      a.key(" ");
    }
    expect(a.top().id).toBe("champion");
    const b = (a.fr().season as unknown as { bracket: { champion: string | null } }).bracket;
    const teams = (a.fr().season as unknown as { teams: { id: string; nickname: string }[] }).teams;
    const nick = teams.find((t) => t.id === b.champion)?.nickname as string;
    a.key("2");
    expect(a.top().id).toBe("league");
    const block = a.frame().querySelectorAll(".br-champion");
    expect(block).toHaveLength(1);
    expect(block[0]?.classes).toContain("team-block");
    expect(block[0]?.textContent).toContain(nick);
    expect(block[0]?.style["--team-fill"]).toMatch(/^#/);
    // The table view (150% text): a Champion group with the team.
    (a.app["settings"] as { textSize: number }).textSize = 150;
    const f = a.frame();
    expect(f.querySelectorAll(".br-champion")).toHaveLength(0);
    const groups = f.querySelectorAll("tr").filter((tr) => tr.classes.includes("group")).map((tr) => tr.textContent.trim());
    expect(groups).toContain("Champion");
    expect(f.querySelectorAll("tr").find((tr) => tr.classes.includes("champion"))?.textContent).toContain(nick);
  });

  it("Final in a franchise: the key hints have no Esc, and Esc leaves Final where it is", async () => {
    const a = gameApp();
    toHub(a);
    a.key("1");
    a.key("1");
    await a.settle();
    await play(a);
    expect(a.top().id).toBe("end");
    const foot = a.hh.call<FakeEl>("footer", false);
    expect(foot.textContent).not.toContain("Esc");
    expect(foot.textContent).toContain("Enter");
    a.key("Escape");
    expect(a.top().id).toBe("end");
  });
});
