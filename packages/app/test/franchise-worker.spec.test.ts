// Spec-derived tests for M4 milestone H, the worker side (docs/specs/m4-franchise-core.md, "State,
// save and worker API (H)", H2, H4 and H6; docs/DECISIONS.md, "Franchise save and worker API").
// Written from the spec; the worker's handler and protocol were read only for how to drive them.
//
// - H6: every franchise request the protocol names is accepted by the worker's message check, and a
//   malformed one is refused; driving the handler in Node plays a whole franchise (draft, season,
//   playoffs, one trade) through messages only, every message checked both ways and cloned as
//   postMessage would. The real worker's drop-with-a-warning is in franchise-worker-boundary.spec.test.ts.
// - H2 through the worker: a damaged, newer or inconsistent save is refused with a reason and the
//   franchise already open is kept.
// - H4 through the worker: a game in progress saved under one build restarts under another, and
//   the reply says so; under the same build it resumes with its events.
// - The game in progress as the hub sees it (seasonView.inProgress), trading while it is set, and
//   the user's title game played through the worker with the neutral-site kit.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import type { GameKit, GameSetup } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise, type PreparedFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker, SeasonView } from "../src/engine/protocol";
import type { DecisionAnswer } from "../src/engine/types";
import { scriptedAnswer } from "./support";

const kits = vi.hoisted(() => ({ sessions: [] as { gameType: string; kit: GameKit }[] }));

vi.mock("@clipboard-football/sim", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@clipboard-football/sim")>();
  return {
    ...actual,
    startSession: (setup: GameSetup, kit: GameKit, ...rest: unknown[]) => {
      kits.sessions.push({ gameType: setup.gameType, kit });
      return (actual.startSession as (...a: unknown[]) => unknown)(setup, kit, ...rest);
    },
    replaySession: (setup: GameSetup, kit: GameKit, ...rest: unknown[]) => {
      kits.sessions.push({ gameType: setup.gameType, kit });
      return (actual.replaySession as (...a: unknown[]) => unknown)(setup, kit, ...rest);
    },
  };
});

vi.setConfig({ testTimeout: 300_000, hookTimeout: 900_000 });

const data = loadFranchise();
const hex = (c: string): string => c.repeat(64);
const DATA_HASH = hex("1");
const CODE_HASH = hex("2");
const FRANCHISE_HASH = hex("3");
const prepared = (codeHash = CODE_HASH): PreparedFranchise => prepareFranchise({ ok: true, data, franchiseDataHash: FRANCHISE_HASH }, DATA_HASH, codeHash);

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

/** The UI thread's side of the boundary: every request is checked and cloned as the worker gets it, and every reply as the UI gets it. */
class Ui {
  readonly sent: FromWorker[] = [];
  readonly fs: FranchiseSession;
  constructor(p: PreparedFranchise = prepared()) {
    this.fs = new FranchiseSession(p, (m) => this.sent.push(structuredClone(m)));
  }

  ask(req: FranchiseRequest): FranchiseReply {
    const msg: unknown = structuredClone({ t: "franchise", req });
    if (!isToWorker(msg)) throw new Error(`the worker would drop ${JSON.stringify(req).slice(0, 200)}`);
    const before = this.sent.length;
    this.fs.handle((msg as { req: FranchiseRequest }).req);
    const out = this.sent.slice(before);
    // One request, one reply.
    expect(out, req.op).toHaveLength(1);
    const m = out[0] as FromWorker;
    expect(isFromWorker(m), req.op).toBe(true);
    if (m.t !== "franchise") throw new Error(`${req.op} got ${m.t}: ${JSON.stringify(m).slice(0, 400)}`);
    return m.res;
  }

  expect<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const r = this.ask(req);
    if (r.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(r).slice(0, 400)}`);
    return r as Reply<O>;
  }

  season(): SeasonView {
    return this.expect({ op: "seasonView" }, "season").view;
  }

  /** Plays the user's open game through startUserGame and answerUserGame; `answers` stops early (the game left in progress). */
  playUserGame(salt: number, answers = Infinity): Reply<"userGame"> {
    let r = this.expect({ op: "startUserGame" }, "userGame");
    for (let n = 0; r.request !== null && n < answers; n++) r = this.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, salt) }, "userGame");
    return r;
  }
}

const SEED = 8801;

/** A copy without one key. */
const omit = (o: object, k: string): Record<string, unknown> => {
  const c: Record<string, unknown> = { ...(o as Record<string, unknown>) };
  delete c[k];
  return c;
};


/** One accepted trade, found through teamSummary and evaluateTrade messages only. */
function findTrade(ui: Ui, user: string): { partner: string; give: string[]; get: string[] } {
  const mine = ui.expect({ op: "teamSummary", teamId: user }, "teamSummary").summary;
  const all = ui.expect({ op: "leagueSummaries" }, "leagueSummaries").summaries;
  for (const t of all) {
    if (t.teamId === user) continue;
    for (const [pos, ps] of Object.entries(mine.positions)) {
      const theirs = t.positions[pos as keyof typeof t.positions].players;
      const give = ps.players[0];
      const get = theirs[theirs.length - 1];
      if (give === undefined || get === undefined) continue;
      const offer = { partner: t.teamId, give: [give.id], get: [get.id] };
      if (ui.expect({ op: "evaluateTrade", offer }, "trade").preview.answer.code === "accepted") return offer;
    }
  }
  throw new Error("no accepted trade");
}

// ---------------------------------------------------------------- H6: the message check

describe("H6: every franchise request is checked before use", () => {
  const offer = { partner: "T01", give: ["P0001"], get: ["P0002"] };
  const answer: DecisionAnswer = { seq: 3, path: ["pass", "shotgun", "deepPass"] };
  const valid: FranchiseRequest[] = [
    { op: "teams", seed: 1 },
    { op: "create", seed: 1, userTeam: "T00", draftSlot: "random", standouts: false, closeCalls: false },
    { op: "create", seed: 1, userTeam: "T00", draftSlot: 7, standouts: true, closeCalls: true },
    { op: "load", save: {} },
    { op: "save" },
    { op: "draftView" },
    { op: "pick", playerId: "P0001" },
    { op: "autoPick" },
    { op: "setAutoDraft", on: true },
    { op: "setTarget", playerId: "P0001", on: false },
    { op: "autoPickPreview" },
    { op: "runDraft" },
    { op: "runDraft", through: "nextUserPick", maxPicks: 3 },
    { op: "runDraft", through: "end" },
    { op: "teamSummary", teamId: "T00" },
    { op: "leagueSummaries" },
    { op: "seasonView" },
    { op: "standings" },
    { op: "bracket" },
    { op: "startUserGame" },
    { op: "answerUserGame", answer },
    { op: "abandonUserGame" },
    { op: "simGame", gameId: "g" },
    { op: "simWeek", includeUser: false },
    { op: "simTo", week: 19 },
    { op: "evaluateTrade", offer },
    { op: "proposeTrade", offer },
  ];

  it("accepts every op the protocol names", () => {
    const ops = new Set(valid.map((r) => r.op));
    expect(ops.size).toBe(24);
    for (const req of valid) expect(isToWorker({ t: "franchise", req }), JSON.stringify(req)).toBe(true);
  });

  it("refuses a malformed franchise message", () => {
    const bad: unknown[] = [
      { t: "franchise" },
      { t: "franchise", req: null },
      { t: "franchise", req: "save" },
      { t: "franchise", req: [] },
      { t: "franchise", req: {} },
      { t: "franchise", req: { op: "explode" } },
      { t: "franchise", req: { op: 7 } },
      { t: "franchise", req: { op: "teams" } },
      { t: "franchise", req: { op: "teams", seed: "1" } },
      { t: "franchise", req: { op: "teams", seed: 1.5 } },
      { t: "franchise", req: { op: "create", seed: 1, userTeam: "T00", draftSlot: "random", standouts: false } },
      { t: "franchise", req: { op: "create", seed: 1, userTeam: "T00", draftSlot: "first", standouts: false, closeCalls: false } },
      { t: "franchise", req: { op: "create", seed: 1, userTeam: "T00", draftSlot: 1.5, standouts: false, closeCalls: false } },
      { t: "franchise", req: { op: "create", seed: 1, userTeam: 0, draftSlot: 1, standouts: false, closeCalls: false } },
      { t: "franchise", req: { op: "create", seed: 1, userTeam: "T00", draftSlot: 1, standouts: "yes", closeCalls: false } },
      { t: "franchise", req: { op: "load" } },
      { t: "franchise", req: { op: "pick" } },
      { t: "franchise", req: { op: "pick", playerId: 7 } },
      { t: "franchise", req: { op: "setAutoDraft", on: "yes" } },
      { t: "franchise", req: { op: "setTarget", playerId: "P0001" } },
      { t: "franchise", req: { op: "runDraft", through: "middle" } },
      { t: "franchise", req: { op: "runDraft", maxPicks: -1 } },
      { t: "franchise", req: { op: "runDraft", maxPicks: 2.5 } },
      { t: "franchise", req: { op: "teamSummary" } },
      { t: "franchise", req: { op: "answerUserGame" } },
      { t: "franchise", req: { op: "answerUserGame", answer: { seq: 0, path: ["x"] } } },
      { t: "franchise", req: { op: "answerUserGame", answer: { seq: 1, path: [] } } },
      { t: "franchise", req: { op: "simGame", gameId: 3 } },
      { t: "franchise", req: { op: "simWeek" } },
      { t: "franchise", req: { op: "simTo", week: "19" } },
      { t: "franchise", req: { op: "simTo", week: 1.5 } },
      { t: "franchise", req: { op: "evaluateTrade" } },
      { t: "franchise", req: { op: "evaluateTrade", offer: { partner: "T01", give: "P0001", get: ["P0002"] } } },
      { t: "franchise", req: { op: "proposeTrade", offer: { give: ["P0001"], get: ["P0002"] } } },
      { t: "franchise", req: { op: "proposeTrade", offer: { partner: "T01", give: [1], get: ["P0002"] } } },
    ];
    for (const m of bad) expect(isToWorker(m), JSON.stringify(m)).toBe(false);
  });

  it("refuses a malformed franchise reply on the UI side", () => {
    for (const m of [{ t: "franchise" }, { t: "franchise", res: null }, { t: "franchise", res: {} }, { t: "franchise", res: { op: 1 } }]) expect(isFromWorker(m), JSON.stringify(m)).toBe(false);
  });
});

// ---------------------------------------------------------------- H6: a whole franchise through messages

describe("H6: a whole franchise (draft, season, playoffs, one trade) through messages only", () => {
  const ui = new Ui();
  let user = "";
  let opened: Reply<"opened">;
  let trade: Reply<"tradeProposed">;
  let firstGame: Reply<"userGame">;
  let regularKits: { gameType: string; kit: GameKit }[] = [];
  let midSave: unknown;
  let atTitle: unknown;
  let ended: SeasonView;
  let finalBracket: Reply<"bracket">;
  let ui2: Ui;

  beforeAll(() => {
    kits.sessions = [];
    const teams = ui.expect({ op: "teams", seed: SEED }, "teams").teams;
    expect(teams).toHaveLength(32);
    user = (teams[9] as { id: string }).id;
    opened = ui.expect({ op: "create", seed: SEED, userTeam: user, draftSlot: "random", standouts: true, closeCalls: false }, "opened");

    // The draft: targets, a preview, a reveal to the user's turn, a hand pick, an auto pick, then auto-draft to the end.
    let view = ui.expect({ op: "draftView" }, "draft").view;
    for (const p of [view.available[0], view.available[900]]) ui.expect({ op: "setTarget", playerId: (p as { id: string }).id, on: true }, "draft");
    ui.expect({ op: "autoPickPreview" }, "autoPickPreview");
    view = ui.expect({ op: "runDraft", through: "nextUserPick" }, "draft").view;
    expect(view.userOnClock).toBe(true);
    ui.expect({ op: "pick", playerId: view.legal[0] as string }, "draft");
    view = ui.expect({ op: "runDraft", through: "nextUserPick" }, "draft").view;
    expect(view.userOnClock).toBe(true);
    ui.expect({ op: "autoPick" }, "draft");
    ui.expect({ op: "setAutoDraft", on: true }, "draft");
    view = ui.expect({ op: "runDraft", through: "end" }, "draft").view;
    expect(view.done).toBe(true);

    // The season: a trade, the user's first game through the session, the rest simmed; a save and load mid-season.
    ui.expect({ op: "standings" }, "standings");
    ui.expect({ op: "bracket" }, "bracket");
    trade = ui.expect({ op: "proposeTrade", offer: findTrade(ui, user) }, "tradeProposed");
    if (ui.season().userGame === null) ui.expect({ op: "simWeek", includeUser: false }, "sim");
    firstGame = ui.playUserGame(1);
    regularKits = [...kits.sessions];
    ui.expect({ op: "simWeek", includeUser: false }, "sim");
    midSave = ui.expect({ op: "save" }, "saved").save;
    ui2 = new Ui();
    expect(ui2.expect({ op: "load", save: structuredClone(midSave) }, "opened").userGame).toBe("none");
    ui2.expect({ op: "simTo", week: data.schedule.weeks + 1 }, "sim");

    // The playoffs: the user's games through the session, the rest simmed; a save at the title game.
    for (let guard = 0; guard < 10; guard++) {
      const v = ui2.season();
      if (v.phase !== "playoffs") break;
      if (v.openRound === data.playoffs.rounds.length + 1 && atTitle === undefined) atTitle = ui2.expect({ op: "save" }, "saved").save;
      if (v.userGame !== null) ui2.playUserGame(2);
      ui2.expect({ op: "simWeek", includeUser: true }, "sim");
    }
    ended = ui2.season();
    finalBracket = ui2.expect({ op: "bracket" }, "bracket");
  });

  it("create opens the franchise in the draft", () => {
    expect(opened).toMatchObject({ seed: SEED, userTeam: user, phase: "draft", userGame: "none" });
  });

  it("one trade is accepted and logged", () => {
    expect(trade.answer.code).toBe("accepted");
    expect(trade.trade).not.toBeNull();
    expect((midSave as FranchiseState).trades).toHaveLength(1);
  });

  it("the user's game is played to the end through the session and handed in", () => {
    expect(firstGame.request).toBeNull();
    expect(firstGame.result).not.toBeNull();
    expect(firstGame.result?.playedBy).toBe("user");
    expect(firstGame.gameType).toBe("regularSeason");
    const saved = midSave as FranchiseState;
    expect(saved.season.results.find((r) => r.gameId === firstGame.gameId)?.playedBy).toBe("user");
    expect(saved.userGameInProgress ?? null).toBeNull();
  });

  it("the season and playoffs end with a champion, through messages only", () => {
    expect(ended.phase).toBe("complete");
    expect(ended.results).toHaveLength(272);
    expect(ended.playoffResults).toHaveLength(13);
    expect(finalBracket.bracket.champion).not.toBeNull();
    expect(ended.inProgress).toBeNull();
  });

  it("the user's regular-season game is played with the franchise's kit: home field on, standouts as stored", () => {
    expect(regularKits.length).toBeGreaterThan(0);
    for (const k of regularKits) {
      expect(k.gameType).toBe("regularSeason");
      expect(k.kit.data.league.homeField.ratingEdge).not.toBe(0);
    }
  });

  it("the user's title game through the worker is played with the neutral-site kit", () => {
    // The title game save, with the user's team as a finalist (only userTeam rewritten; draftSlot was seeded, so null).
    const s = structuredClone(atTitle) as FranchiseState;
    expect(s).toBeDefined();
    const title = s.season.playoffs.games.find((g) => g.round === data.playoffs.rounds.length + 1) as { id: string; away: string };
    const forged = { ...s, settings: { ...s.settings, userTeam: title.away } };
    const ui3 = new Ui();
    expect(ui3.expect({ op: "load", save: forged }, "opened").userGame).toBe("none");
    kits.sessions = [];
    const r = ui3.playUserGame(3);
    expect(r.gameId).toBe(title.id);
    expect(r.gameType).toBe("postseason");
    expect(r.result).not.toBeNull();
    expect(kits.sessions.length).toBeGreaterThan(0);
    for (const k of kits.sessions) expect(k.kit.data.league.homeField).toMatchObject({ ratingEdge: 0, crowdNoise: 0 });
    const v = ui3.season();
    expect(v.phase).toBe("complete");
    expect(v.inProgress).toBeNull();
  });

  it("the final franchise saves, and loads into a fresh worker intact", () => {
    const save = ui2.expect({ op: "save" }, "saved").save;
    const ui4 = new Ui();
    expect(ui4.expect({ op: "load", save: structuredClone(save) }, "opened")).toMatchObject({ phase: "complete", userGame: "none", seed: SEED });
    expect(ui4.expect({ op: "save" }, "saved").save).toEqual(save);
  });
});

// ---------------------------------------------------------------- the game in progress, through the worker

describe("the game in progress through the worker: H4's restart, the hub's flag, trading and abandon", () => {
  const ui = new Ui();
  let partial: Reply<"userGame">;
  let events: number;
  let saveInProgress: FranchiseState;
  let offer: { partner: string; give: string[]; get: string[] };

  beforeAll(() => {
    const teams = ui.expect({ op: "teams", seed: SEED + 1 }, "teams").teams;
    const user = (teams[2] as { id: string }).id;
    ui.expect({ op: "create", seed: SEED + 1, userTeam: user, draftSlot: 12, standouts: false, closeCalls: false }, "opened");
    ui.expect({ op: "setAutoDraft", on: true }, "draft");
    ui.expect({ op: "runDraft" }, "draft");
    if (ui.season().userGame === null) ui.expect({ op: "simWeek", includeUser: false }, "sim");
    offer = findTrade(ui, user);
    // Start his game and give 30 answers; count the events the UI has seen.
    let r = ui.expect({ op: "startUserGame" }, "userGame");
    events = r.events.length;
    for (let n = 0; n < 30 && r.request !== null; n++) {
      r = ui.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) }, "userGame");
      events += r.events.length;
    }
    partial = r;
    expect(partial.request).not.toBeNull();
    saveInProgress = ui.expect({ op: "save" }, "saved").save;
  });

  it("the save holds the game in progress with its answer log and build", () => {
    expect(saveInProgress.userGameInProgress).toMatchObject({ gameId: partial.gameId, build: { dataHash: DATA_HASH, franchiseDataHash: FRANCHISE_HASH, codeHash: CODE_HASH } });
    expect(saveInProgress.userGameInProgress?.log).toHaveLength(30);
    expect(ui.season().inProgress).toBe(partial.gameId);
  });

  it("trading answers gameInProgress while it is set, and changes nothing", () => {
    expect(ui.season().tradeClosed).toEqual({ code: "gameInProgress", gameId: partial.gameId });
    expect(ui.expect({ op: "evaluateTrade", offer }, "trade").preview.answer).toEqual({ code: "gameInProgress", gameId: partial.gameId });
    const r = ui.expect({ op: "proposeTrade", offer }, "tradeProposed");
    expect(r.answer).toEqual({ code: "gameInProgress", gameId: partial.gameId });
    expect(r.trade).toBeNull();
    expect(ui.expect({ op: "save" }, "saved").save).toEqual(saveInProgress);
  });

  it("loaded under the same build, it is kept and resumes with every event so far", () => {
    const other = new Ui();
    expect(other.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened").userGame).toBe("kept");
    const r = other.expect({ op: "startUserGame" }, "userGame");
    expect(r.resumed).toBe(true);
    expect(r.restarted).toBe(false);
    expect(r.gameId).toBe(partial.gameId);
    expect(r.events).toHaveLength(events);
    expect(r.request).toEqual(partial.request);
  });

  it("loaded under another code hash, the franchise loads, the game restarts from kickoff, and the load says so", () => {
    const other = new Ui(prepared(hex("9")));
    const opened = other.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened");
    expect(opened.userGame).toBe("restarted");
    const after = other.expect({ op: "save" }, "saved").save;
    expect(after.userGameInProgress).toEqual({ gameId: partial.gameId, log: [], build: { dataHash: DATA_HASH, franchiseDataHash: FRANCHISE_HASH, codeHash: hex("9") } });
    // lastBuild (spec, 2026-11-29) records the build of this save, so it is the new build; the rest is the franchise as saved.
    expect(after.lastBuild).toEqual({ dataHash: DATA_HASH, franchiseDataHash: FRANCHISE_HASH, codeHash: hex("9") });
    const rest = omit(omit(after, "userGameInProgress"), "lastBuild");
    const saved = omit(omit(saveInProgress, "userGameInProgress"), "lastBuild");
    expect(rest).toEqual(saved);
    // Started again it is a new game from kickoff: the same first message a fresh start gives.
    const r = other.expect({ op: "startUserGame" }, "userGame");
    expect(r.resumed).toBe(false);
    expect(r.gameId).toBe(partial.gameId);
    const fresh = new Ui();
    fresh.expect({ op: "load", save: { ...structuredClone(saveInProgress), userGameInProgress: null } }, "opened");
    const f = fresh.expect({ op: "startUserGame" }, "userGame");
    expect(r.events).toEqual(f.events);
    expect(r.request).toEqual(f.request);
    expect(r.events.length).toBeLessThan(events);
  });

  it("simWeek with the user's game clears it; abandon clears it and the game can be started again", () => {
    const a = new Ui();
    a.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened");
    const simmed = a.expect({ op: "simWeek", includeUser: true }, "sim");
    expect(simmed.view.inProgress).toBeNull();
    expect(simmed.played.some((g) => g.gameId === partial.gameId)).toBe(true);
    const b = new Ui();
    b.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened");
    const abandoned = b.expect({ op: "abandonUserGame" }, "season").view;
    expect(abandoned.inProgress).toBeNull();
    expect(abandoned.results.some((g) => g.gameId === partial.gameId)).toBe(false);
    // An answer to the abandoned session is refused.
    expect(b.ask({ op: "answerUserGame", answer: scriptedAnswer(partial.request as NonNullable<typeof partial.request>, 5) })).toMatchObject({ op: "error", request: "answerUserGame" });
    const again = b.expect({ op: "startUserGame" }, "userGame");
    expect(again.resumed).toBe(false);
    expect(again.gameId).toBe(partial.gameId);
  });

  it("simGame and simTo of the user's game clear it too", () => {
    const a = new Ui();
    a.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened");
    expect(a.expect({ op: "simGame", gameId: partial.gameId }, "sim").view.inProgress).toBeNull();
    const b = new Ui();
    b.expect({ op: "load", save: structuredClone(saveInProgress) }, "opened");
    const week = saveInProgress.season.schedule.find((g) => g.id === partial.gameId)?.week as number;
    expect(b.expect({ op: "simTo", week: week + 1 }, "sim").view.inProgress).toBeNull();
  });
});

// ---------------------------------------------------------------- H2 through the worker

describe("H2 through the worker: a bad save is refused with a reason, and the open franchise is kept", () => {
  const ui = new Ui();
  let good: FranchiseState;
  beforeAll(() => {
    ui.expect({ op: "create", seed: SEED + 2, userTeam: "T04", draftSlot: "random", standouts: false, closeCalls: false }, "opened");
    ui.expect({ op: "setAutoDraft", on: true }, "draft");
    ui.expect({ op: "runDraft", maxPicks: 50 }, "draft");
    good = ui.expect({ op: "save" }, "saved").save;
  });

  it.each([
    ["not an object", "garbage", "damaged"],
    ["null", "null", "damaged"],
    ["a newer schema version", "newer", "unknownVersion"],
    ["an extra key", "extra", "damaged"],
    ["a missing key", "missing", "damaged"],
    ["a player on two rosters", "twoRosters", "damaged"],
  ] as const)("%s", (_name, kind, reason) => {
    const s = structuredClone(good) as unknown as Record<string, unknown>;
    let save: unknown = s;
    if (kind === "garbage") save = "garbage";
    else if (kind === "newer") save = { ...s, schemaVersion: 2 };
    else if (kind === "extra") save = { ...s, standings: [] };
    else if (kind === "missing") {
      delete s["draft"];
      save = s;
    } else if (kind === "twoRosters") {
      const rosters = s["rosters"] as Record<string, string[]>;
      const somebody = Object.values(rosters).find((r) => r.length > 0)?.[0] as string;
      const other = Object.keys(rosters).find((t) => !(rosters[t] as string[]).includes(somebody)) as string;
      (rosters[other] as string[]).push(somebody);
    } else if (kind === "null") save = null;
    const text = JSON.stringify(save);
    const r = ui.expect({ op: "load", save }, "loadError");
    expect(r.reason).toBe(reason);
    expect(r.message.length).toBeGreaterThan(0);
    if (kind === "twoRosters") expect(r.error?.code).toBe("badSave");
    // The save handed in is left as it was, and the franchise open before is still open.
    expect(JSON.stringify(save)).toBe(text);
    expect(ui.expect({ op: "save" }, "saved").save).toEqual(good);
  });

  it("before any create or load, requests get a typed error", () => {
    const fresh = new Ui();
    expect(fresh.ask({ op: "seasonView" })).toEqual({ op: "error", request: "seasonView", error: { code: "noFranchise" } });
    expect(fresh.ask({ op: "save" })).toMatchObject({ op: "error", error: { code: "noFranchise" } });
  });

  it("with the franchise files failed to load, every request says so", () => {
    const off = new Ui(prepareFranchise({ ok: false, file: "data/franchise/pool.json", message: "bad" }, DATA_HASH, CODE_HASH));
    expect(off.ask({ op: "teams", seed: 1 })).toEqual({ op: "error", request: "teams", error: { code: "noFranchiseData", file: "data/franchise/pool.json", message: "bad" } });
  });
});

// ---------------------------------------------------------------- lastBuild and the build-split load checks through the worker

describe("lastBuild through the worker, and rule-dependent checks as warnings under another build", () => {
  const BUILD_A = { dataHash: DATA_HASH, franchiseDataHash: FRANCHISE_HASH, codeHash: CODE_HASH };
  const BUILD_B = { ...BUILD_A, codeHash: hex("9") };
  const ui = new Ui();
  let drafted: FranchiseState;

  /** One player of the first team given a number his position may not wear (still unique on the team). */
  function badNumber(s: FranchiseState): FranchiseState {
    const rules = data.game.engine.rules;
    const team = s.teams[0]?.id as string;
    const ids = s.rosters[team] as readonly string[];
    const worn = new Set(ids.map((id) => s.numbers[id]));
    const qb = ids.find((id) => s.players.find((p) => p.id === id)?.position === "QB") as string;
    const allowed = (n: number): boolean => (rules.jerseyNumbers["QB"] ?? []).some(([a, b]) => n >= a && n <= b);
    const n = Array.from({ length: 100 }, (_, i) => i).find((i) => !worn.has(i) && !allowed(i)) as number;
    return { ...s, numbers: { ...s.numbers, [qb]: n } };
  }

  beforeAll(() => {
    ui.expect({ op: "create", seed: SEED + 3, userTeam: "T06", draftSlot: "random", standouts: false, closeCalls: false }, "opened");
    ui.expect({ op: "setAutoDraft", on: true }, "draft");
    const mid = ui.expect({ op: "save" }, "saved").save;
    expect(mid.lastBuild).toEqual(BUILD_A);
    ui.expect({ op: "runDraft" }, "draft");
    drafted = ui.expect({ op: "save" }, "saved").save;
  });

  it("every save records the build it was written under; createdWith stays the creation build", () => {
    expect(drafted.lastBuild).toEqual(BUILD_A);
    expect(drafted.createdWith).toEqual(BUILD_A);
    ui.expect({ op: "simWeek", includeUser: true }, "sim");
    expect(ui.expect({ op: "save" }, "saved").save.lastBuild).toEqual(BUILD_A);
    const b = new Ui(prepared(hex("9")));
    expect(b.expect({ op: "load", save: structuredClone(drafted) }, "opened")).toMatchObject({ userGame: "none", warnings: [] });
    const underB = b.expect({ op: "save" }, "saved").save;
    expect(underB.lastBuild).toEqual(BUILD_B);
    expect(underB.createdWith).toEqual(BUILD_A);
    // Saving again after play under B keeps recording B.
    b.expect({ op: "simWeek", includeUser: true }, "sim");
    expect(b.expect({ op: "save" }, "saved").save.lastBuild).toEqual(BUILD_B);
  });

  it("created under A, last saved under B, then damaged: refused under B; under A it opens with a typed warning and plays on", () => {
    const b = new Ui(prepared(hex("9")));
    b.expect({ op: "load", save: structuredClone(drafted) }, "opened");
    const damaged = badNumber(b.expect({ op: "save" }, "saved").save);
    const refused = new Ui(prepared(hex("9"))).expect({ op: "load", save: structuredClone(damaged) }, "loadError");
    expect(refused.error?.code).toBe("badSave");
    const a = new Ui();
    const opened = a.expect({ op: "load", save: structuredClone(damaged) }, "opened");
    expect(opened.warnings.map((w) => w.check)).toEqual(["jerseyNumbers"]);
    expect(opened.warnings[0]?.reason.length).toBeGreaterThan(0);
    expect(a.expect({ op: "simWeek", includeUser: true }, "sim").played.length).toBeGreaterThan(0);
  });

  it("an old save without lastBuild still loads; createdWith then decides", () => {
    const old = omit(drafted, "lastBuild");
    for (const p of [prepared(), prepared(hex("9"))]) {
      const r = new Ui(p).expect({ op: "load", save: structuredClone(old) }, "opened");
      expect(r.warnings).toEqual([]);
    }
    const damagedOld = omit(badNumber(drafted), "lastBuild");
    expect(new Ui().expect({ op: "load", save: structuredClone(damagedOld) }, "loadError").error?.code).toBe("badSave");
    expect(new Ui(prepared(hex("9"))).expect({ op: "load", save: structuredClone(damagedOld) }, "opened").warnings.map((w) => w.check)).toEqual(["jerseyNumbers"]);
  });

  it("an unsafe key inside a player's skills is refused as damaged, with its path", () => {
    const text = JSON.stringify(drafted).replace('"skills":{', '"skills":{"__proto__":{"polluted":true},');
    const r = new Ui().expect({ op: "load", save: JSON.parse(text) as unknown }, "loadError");
    expect(r.reason).toBe("damaged");
    expect(r.message).toContain("skills.__proto__");
    const r2 = new Ui().expect({ op: "load", save: { ...structuredClone(drafted), settings: { ...drafted.settings, constructor: 1 } } }, "loadError");
    expect(r2.reason).toBe("damaged");
    expect(r2.message).toContain("settings.constructor");
  });
});
