// Spec checks for M4 franchise screens, slice 1 (docs/specs/m4-franchise-screens.md revision 2):
// "Worker additions" W1 to W4 (FR19), F1 (FR2), F2 and F2c (FR3), F3 (FR23), F4, the screen table
// and its caps (FR1), FR15 and FR17 as far as slice 1's new code goes. Written from the spec; they
// fill the gaps left by franchise-screens-worker.test.ts and franchise-front.test.ts, not repeat them.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { picksForSlot } from "@clipboard-football/sim";
import type { FranchiseTeam } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, LeagueFacts } from "../src/engine/protocol";
import { setupLines, shortFranchiseNote, teamLine } from "../src/ui/franchiseMenu";
import * as S from "../src/ui/screens";
import type { Settings } from "../src/ui/storage";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const ROUNDS = data.roster.rosterSize;

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

/** The worker's FranchiseSession, one reply per request, as the worker test drives it. */
class Worker {
  private readonly sent: FromWorker[] = [];
  readonly fs = new FranchiseSession(prepared, (m) => this.sent.push(structuredClone(m)));
  ask(req: FranchiseRequest): FranchiseReply {
    const before = this.sent.length;
    this.fs.handle(structuredClone(req));
    const out = this.sent.slice(before);
    expect(out, req.op).toHaveLength(1);
    const m = out[0] as FromWorker;
    if (m.t !== "franchise") throw new Error(`${req.op} got ${m.t}`);
    return m.res;
  }
  expect<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const r = this.ask(req);
    if (r.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(r).slice(0, 300)}`);
    return r as Reply<O>;
  }
}

/** A franchise created on `seed`, drafted to the end by auto-draft, in the regular season. */
function seasonWorker(seed: number, teamIndex: number): Worker {
  const w = new Worker();
  const teams = w.expect({ op: "teams", seed }, "teams").teams;
  w.expect({ op: "create", seed, userTeam: (teams[teamIndex] as FranchiseTeam).id, draftSlot: "random", standouts: false, closeCalls: false }, "opened");
  w.expect({ op: "setAutoDraft", on: true }, "draft");
  w.expect({ op: "runDraft", through: "end" }, "draft");
  return w;
}

/** Sims weeks (others only) until the user has a game in the open week. */
function toUserGameWeek(w: Worker): void {
  for (let n = 0; n < 4 && w.expect({ op: "seasonView" }, "season").view.userGame === null; n++) w.expect({ op: "simWeek", includeUser: false }, "sim");
  expect(w.expect({ op: "seasonView" }, "season").view.userGame).not.toBeNull();
}

// ---------------------------------------------------------------- Worker additions (FR19)

describe("W1: afterWeek on every season and sim reply (FR19)", () => {
  it("equals trade-ai.json tradeDeadline.afterWeek on seasonView, simGame, simWeek and simTo replies, before and after the deadline", () => {
    const w = seasonWorker(21, 5);
    const want = data.tradeAi.tradeDeadline.afterWeek;
    expect(typeof want).toBe("number");
    const views: number[] = [];
    views.push(w.expect({ op: "seasonView" }, "season").view.afterWeek);
    for (let wk = 0; wk < 3; wk++) views.push(w.expect({ op: "simWeek", includeUser: true }, "sim").view.afterWeek);
    const v = w.expect({ op: "seasonView" }, "season").view;
    const other = v.schedule.find((g) => g.week === v.openWeek && g.id !== v.userGame?.gameId);
    if (other !== undefined) views.push(w.expect({ op: "simGame", gameId: other.id }, "sim").view.afterWeek);
    // Past the deadline: trading is closed, and the week is still on the view.
    views.push(w.expect({ op: "simTo", week: want + 2 }, "sim").view.afterWeek);
    const after = w.expect({ op: "seasonView" }, "season").view;
    expect(after.tradeClosed).not.toBeNull();
    views.push(after.afterWeek);
    expect(views.length).toBeGreaterThanOrEqual(6);
    for (const x of views) expect(x).toBe(want);
  });
});

describe("W2: league facts after load (FR19)", () => {
  it("a franchise opened by load (not create) gets the same facts as the data", () => {
    const a = new Worker();
    const teams = a.expect({ op: "teams", seed: 5 }, "teams").teams;
    a.expect({ op: "create", seed: 5, userTeam: (teams[1] as FranchiseTeam).id, draftSlot: 3, standouts: false, closeCalls: false }, "opened");
    const save = a.expect({ op: "save" }, "saved").save;
    const b = new Worker();
    b.expect({ op: "load", save }, "opened");
    const facts = { rounds: ROUNDS, conferences: data.league.conferences, units: data.roster.units, maxPerSide: data.tradeAi.maxPerSide };
    expect(b.expect({ op: "teams", seed: 5 }, "teams").league).toEqual(facts);
    expect(b.expect({ op: "draftView" }, "draft").view.rounds).toBe(facts.rounds);
  });
});

describe("W3: slotPicks with a franchise open (FR19)", () => {
  it("every slot gets picksForSlot(slot, 32, 53), and bad slots the badDraftSlot error, while a franchise is open", () => {
    const w = new Worker();
    const teams = w.expect({ op: "teams", seed: 9 }, "teams").teams;
    expect(teams).toHaveLength(32);
    expect(ROUNDS).toBe(53);
    w.expect({ op: "create", seed: 9, userTeam: (teams[0] as FranchiseTeam).id, draftSlot: "random", standouts: false, closeCalls: false }, "opened");
    for (let slot = 1; slot <= 32; slot++) {
      const r = w.expect({ op: "slotPicks", slot }, "slotPicks");
      expect(r.picks).toEqual(picksForSlot(slot, 32, 53));
      expect(r.picks).toHaveLength(53);
      expect(r.picks[0]).toBe(slot);
    }
    for (const slot of [0, 33, 1.5, -1]) expect(w.ask({ op: "slotPicks", slot })).toEqual({ op: "error", request: "slotPicks", error: { code: "badDraftSlot", slot, teams: 32 } });
  });

  it("slotPicks changes nothing: the save before and after is identical", () => {
    const w = new Worker();
    const teams = w.expect({ op: "teams", seed: 9 }, "teams").teams;
    w.expect({ op: "create", seed: 9, userTeam: (teams[0] as FranchiseTeam).id, draftSlot: 2, standouts: false, closeCalls: false }, "opened");
    const before = w.expect({ op: "save" }, "saved").save;
    w.expect({ op: "slotPicks", slot: 17 }, "slotPicks");
    w.ask({ op: "slotPicks", slot: 0 });
    expect(w.expect({ op: "save" }, "saved").save).toEqual(before);
  });
});

describe("W4: peekUserGame (FR19)", () => {
  let base: Worker;
  beforeAll(() => {
    base = seasonWorker(13, 2);
    toUserGameWeek(base);
  });

  it("before the opening toss is settled: started false, 0 to 0; the save is unchanged", () => {
    const save = base.expect({ op: "save" }, "saved").save;
    const w = new Worker();
    w.expect({ op: "load", save }, "opened");
    const start = w.expect({ op: "startUserGame" }, "userGame");
    expect(start.request).not.toBeNull();
    const before = w.expect({ op: "save" }, "saved").save;
    const peek = w.expect({ op: "peekUserGame" }, "userGamePeek").peek;
    expect(w.expect({ op: "save" }, "saved").save).toEqual(before);
    // The coin toss is the first request: nothing has been played yet.
    if (start.state === null) {
      expect(peek).not.toBeNull();
      expect(peek).toMatchObject({ gameId: start.gameId, human: start.human, started: false, score: { away: 0, home: 0 } });
    } else {
      expect(peek).toMatchObject({ gameId: start.gameId, human: start.human });
    }
  });

  it("peeking between answers leaves the game exactly as it would have gone without a peek", () => {
    const save = base.expect({ op: "save" }, "saved").save;
    const run = (peek: boolean): { replies: unknown[]; save: unknown } => {
      const w = new Worker();
      w.expect({ op: "load", save }, "opened");
      let r = w.expect({ op: "startUserGame" }, "userGame");
      const replies: unknown[] = [r];
      for (let n = 0; n < 30 && r.request !== null; n++) {
        if (peek) expect(w.expect({ op: "peekUserGame" }, "userGamePeek").peek).not.toBeNull();
        r = w.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) }, "userGame");
        replies.push(r);
      }
      return { replies, save: w.expect({ op: "save" }, "saved").save };
    };
    const plain = run(false);
    const peeked = run(true);
    expect(peeked.replies).toEqual(plain.replies);
    expect(peeked.save).toEqual(plain.save);
  });

  it("a stored game in progress peeks the same after save and load as before it", () => {
    const save = base.expect({ op: "save" }, "saved").save;
    const a = new Worker();
    a.expect({ op: "load", save }, "opened");
    let r = a.expect({ op: "startUserGame" }, "userGame");
    for (let n = 0; n < 20 && r.request !== null; n++) r = a.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, 2) }, "userGame");
    const peekA = a.expect({ op: "peekUserGame" }, "userGamePeek").peek;
    expect(peekA).not.toBeNull();
    const mid = a.expect({ op: "save" }, "saved").save;
    const b = new Worker();
    b.expect({ op: "load", save: mid }, "opened");
    expect(b.expect({ op: "peekUserGame" }, "userGamePeek").peek).toEqual(peekA);
    // The peek names the scheduled game's teams and the regulation periods the game data gives.
    const game = b.expect({ op: "seasonView" }, "season").view.schedule.find((g) => g.id === peekA?.gameId);
    expect(peekA).toMatchObject({ home: game?.home, away: game?.away, regulation: data.game.engine.rules.game.regulationPeriods, started: true });
  });

  it("with no game in progress, after a game was quit, peek is null", () => {
    const save = base.expect({ op: "save" }, "saved").save;
    const w = new Worker();
    w.expect({ op: "load", save }, "opened");
    let r = w.expect({ op: "startUserGame" }, "userGame");
    for (let n = 0; n < 5 && r.request !== null; n++) r = w.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, 1) }, "userGame");
    w.ask({ op: "abandonUserGame" });
    expect(w.expect({ op: "peekUserGame" }, "userGamePeek").peek).toBeNull();
  });
});

// ---------------------------------------------------------------- the app (F1 to F4)

installFakeDom();

const team = (id: string, place: string, nickname: string, conference = "F", division = "North"): FranchiseTeam => ({ id, place, nickname, conference, division });
const LEAGUE: LeagueFacts = { rounds: 53, conferences: [{ id: "F", name: "Founders Conference" }, { id: "P", name: "Pioneers Conference" }], units: data.roster.units, maxPerSide: 3 };
const HERONS = team("T07", "Cobalt Bay", "Herons", "F", "South");
const LEAGUE_TEAMS = [team("T00", "Ash", "Loons"), team("T01", "Birch", "Otters"), HERONS];

type Top = { id: string } & Record<string, unknown>;

function app(o: { storage?: boolean; textSize?: Settings["textSize"] } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, ...(o.textSize === undefined ? {} : { settings: { textSize: o.textSize } }) });
  const sent: FranchiseRequest[] = [];
  const ids: (number | undefined)[] = [];
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: { t: string; id?: number; req?: FranchiseRequest }) => {
        if (m.t !== "franchise" || m.req === undefined) return;
        sent.push(m.req);
        ids.push(m.id);
      },
    },
    storage: o.storage ?? false,
    hasSave: false,
    checking: false,
    working: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const fr = (): Record<string, unknown> => {
    // Touch the getter so the front door's state exists.
    hh.call("franchiseNote");
    return (hh.app as unknown as { frState: Record<string, unknown> }).frState;
  };
  // The worker answers in the order asked and echoes each request's id: a reply carries the oldest unanswered one.
  const reply = (res: FranchiseReply): void => hh.call("onWorker", { t: "franchise", id: ids.shift(), res });
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const press = (key: string): void => hh.call("pick", key);
  const key = (k: string): void =>
    hh.call("onKey", { key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => undefined, target: null });
  const text = (els: FakeEl[]): string => els.map((e) => e.textContent).join("\n");
  const setRecord = (save: unknown, stored: unknown, writtenAt = "2026-12-01T00:00:00.000Z"): void => {
    const f = fr();
    f["record"] = { writtenAt, save };
    f["stored"] = stored;
  };
  return { hh, app: hh.app, sent, reply, top, model, press, key, text, fr, setRecord };
}

/** Opens F3 from the main menu with no franchise and answers its teams request. */
function openSetup(a: ReturnType<typeof app>, teams: FranchiseTeam[] = LEAGUE_TEAMS, league: LeagueFacts = LEAGUE): number {
  a.fr()["record"] = null;
  a.press("3");
  expect(a.top().id).toBe("franchiseNew");
  const req = a.sent.at(-1) as { op: string; seed: number };
  expect(req.op).toBe("teams");
  a.reply({ op: "teams", seed: req.seed, teams, league });
  return req.seed;
}

describe("F1: the Franchise row's note", () => {
  it("short form names the phase in words for every phase", () => {
    const f = { seed: 1, team: HERONS };
    expect(shortFranchiseNote({ ...f, phase: "draft" })).toBe("Herons, draft");
    expect(shortFranchiseNote({ ...f, phase: "regularSeason" })).toBe("Herons, regular season");
    expect(shortFranchiseNote({ ...f, phase: "playoffs" })).toBe("Herons, playoffs");
    expect(shortFranchiseNote({ ...f, phase: "complete" })).toBe("Herons, season complete");
  });

  it("regular season: after load the app asks seasonView and standings, and the note reads week and record", () => {
    const a = app();
    a.setRecord({ x: 1 }, { seed: 2026, phase: "regularSeason", team: HERONS });
    a.hh.call("frSend", { op: "load", save: { x: 1 } }, "note");
    expect(a.model().rows[2]).toMatchObject({ label: "Franchise", note: "Herons, regular season" });
    a.reply({ op: "opened", seed: 2026, userTeam: "T07", phase: "regularSeason", userGame: "none", warnings: [] });
    const ops = a.sent.slice(-2).map((r) => r.op).sort();
    expect(ops).toEqual(["seasonView", "standings"]);
    for (const op of a.sent.slice(-2).map((r) => r.op)) {
      if (op === "seasonView") a.reply({ op: "season", view: { openWeek: 5 } as never });
      else a.reply({ op: "standings", standings: { teams: [{ teamId: "T07", wins: 3, losses: 1, ties: 0 }] } as never });
    }
    expect(a.model().rows[2]?.note).toBe("Herons, week 5, 3-1");
  });

  it("playoffs: the note reads the open round's name from the worker's bracket (FR15: no literal round name)", () => {
    const a = app();
    a.setRecord({ x: 1 }, { seed: 2026, phase: "playoffs", team: HERONS });
    a.hh.call("frSend", { op: "load", save: { x: 1 } }, "note");
    a.reply({ op: "opened", seed: 2026, userTeam: "T07", phase: "playoffs", userGame: "none", warnings: [] });
    const ops = a.sent.slice(-2).map((r) => r.op);
    expect([...ops].sort()).toEqual(["bracket", "seasonView"]);
    for (const op of ops) {
      if (op === "seasonView") a.reply({ op: "season", view: { openRound: 2 } as never });
      else a.reply({ op: "bracket", bracket: { rounds: [{ round: 1, name: "Zzround One" }, { round: 2, name: "Zzround Two" }] } as never });
    }
    expect(a.model().rows[2]?.note).toBe("Herons, Zzround Two");
  });

  it("a load that fails keeps the short form, and the Franchise row then shows the save error (F2 states)", () => {
    const a = app();
    a.setRecord({ x: 1 }, { seed: 2026, phase: "regularSeason", team: HERONS });
    a.hh.call("frSend", { op: "load", save: { x: 1 } }, "note");
    a.reply({ op: "loadError", reason: "unknownVersion", message: "newer" });
    expect(a.model().rows[2]).toMatchObject({ label: "Franchise", on: true, note: "Herons, regular season" });
    a.press("3");
    expect(a.top().id).toBe("franchiseSaveError");
    expect(a.model().rows.map((r) => [r.key, r.label])).toEqual([
      ["1", "New franchise"],
      ["2", "Back up to a file"],
      ["3", "Load a backup"],
      ["Esc", "Main menu"],
    ]);
  });

  it("with no franchise the row has no note", () => {
    const a = app();
    a.fr()["record"] = null;
    expect(a.model().rows[2]).toMatchObject({ key: "3", label: "Franchise", on: true });
    expect(a.model().rows[2]?.note).toBeUndefined();
  });
});

describe("F1 / FR2: the opening highlight follows the save written last", () => {
  it("franchise written later opens on Franchise; quick save later opens on Continue; neither opens on Quick play", () => {
    const later = (quick: string | null, franchise: string | null, hasSave: boolean): string | undefined => {
      const a = app({ storage: true });
      Object.assign(a.app, { hasSave, peek: undefined });
      const f = a.fr();
      f["quickWrittenAt"] = quick;
      f["record"] = franchise === null ? null : { writtenAt: franchise, save: {} };
      f["stored"] = franchise === null ? null : { seed: 1, phase: "draft", team: HERONS };
      const m = a.model();
      return m.rows[S.openingHighlight(m, a.hh.call("laterSaveRow"))]?.label;
    };
    expect(later("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", true)).toBe("Franchise");
    expect(later("2026-12-03T00:00:00.000Z", "2026-12-02T00:00:00.000Z", true)).toBe("Continue");
    expect(later(null, "2026-12-02T00:00:00.000Z", false)).toBe("Franchise");
    expect(later(null, null, false)).toBe("Quick play");
  });
});

describe("F2: Franchise entry", () => {
  const stored = { seed: 2026, phase: "draft", team: HERONS };

  it("rows 1 Continue (with the status note), 2 New franchise, 3 Back up, 4 Load, Esc Back; the seed line reads 'Seed', not 'League seed'", () => {
    const a = app();
    a.setRecord({ x: 1 }, stored);
    a.press("3");
    expect(a.top().id).toBe("franchise");
    expect(a.model().rows.map((r) => [r.key, r.label])).toEqual([
      ["1", "Continue"],
      ["2", "New franchise"],
      ["3", "Back up to a file"],
      ["4", "Load a backup"],
      ["Esc", "Back"],
    ]);
    expect(a.model().rows[0]?.note).toBe("Herons, draft");
    const after = a.text(a.hh.call<FakeEl[]>("afterRows", a.top()));
    expect(after).toContain("Seed 2026.");
    expect(after).not.toMatch(/league seed/i);
  });

  it("FR3: 2 opens F2c and sends nothing; Esc on F2c goes back to F2 with the franchise kept", () => {
    const a = app();
    a.setRecord({ x: 1 }, stored);
    a.press("3");
    const sentBefore = a.sent.length;
    a.press("2");
    expect(a.top().id).toBe("franchiseReplace");
    expect(a.sent.length).toBe(sentBefore);
    a.key("Escape");
    expect(a.top().id).toBe("franchise");
    expect(a.sent.length).toBe(sentBefore);
    expect((a.fr()["record"] as { save: unknown }).save).toEqual({ x: 1 });
  });

  it("FR3: Enter on F2c's opening highlight goes back, it does not replace", () => {
    const a = app();
    a.setRecord({ x: 1 }, stored);
    a.press("3");
    a.press("2");
    a.key("Enter");
    expect(a.top().id).toBe("franchise");
    expect(a.sent.some((r) => r.op === "create" || r.op === "teams")).toBe(false);
  });

  it("F2c: title, and one body line with what is lost from the full status", () => {
    const a = app();
    a.setRecord({ x: 1 }, { seed: 2026, phase: "regularSeason", team: HERONS });
    const f = a.fr();
    f["phase"] = "regularSeason";
    f["facts"] = { season: { openWeek: 5 }, standings: { teams: [{ teamId: "T07", wins: 3, losses: 1, ties: 0 }] } };
    a.press("3");
    a.press("2");
    expect(a.model().title).toBe("Replace the Herons franchise?");
    expect(a.model().body).toEqual(["Week 5, 3-1. Only a backup file can bring it back."]);
    expect(a.model().rows.map((r) => [r.key, r.label])).toEqual([
      ["1", "Replace and start new"],
      ["Esc", "Back"],
    ]);
  });

  it("the damaged save error: Esc returns to the main menu", () => {
    const a = app();
    a.setRecord({ x: 1 }, stored);
    a.fr()["loadError"] = { reason: "damaged", message: "bad" };
    a.press("3");
    expect(a.top().id).toBe("franchiseSaveError");
    a.key("Escape");
    expect(a.top().id).toBe("title");
  });
});

describe("F3: New franchise setup", () => {
  it("opens on the last team coached when this seed's league has it, else on the first team", () => {
    const stored = { seed: 2026, phase: "draft", team: HERONS };
    const a = app();
    a.setRecord({ x: 1 }, stored);
    a.press("3");
    a.press("2");
    a.press("1");
    expect(a.top().id).toBe("franchiseNew");
    let seed = (a.sent.at(-1) as { seed: number }).seed;
    a.reply({ op: "teams", seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    expect((a.top()["f"] as { team: FranchiseTeam }).team.id).toBe("T07");
    expect(a.model().rows[0]?.note).toBe("Cobalt Bay Herons, Founders Conference, South");

    const b = app();
    b.setRecord({ x: 1 }, stored);
    b.press("3");
    b.press("2");
    b.press("1");
    seed = (b.sent.at(-1) as { seed: number }).seed;
    b.reply({ op: "teams", seed, teams: [team("T00", "Ash", "Loons"), team("T01", "Birch", "Otters")], league: LEAGUE });
    expect((b.top()["f"] as { team: FranchiseTeam }).team.id).toBe("T00");
    // The fallback on opening is silent: no "aren't in this league" line (that is FR23's redraw only).
    expect(String(b.app["status"])).not.toContain("aren't in this league");
  });

  it("Left and Right on Draft position step Random, 1 ... 32; a number asks slotPicks, Random sends nothing", () => {
    const a = app();
    const teams = Array.from({ length: 32 }, (_, i) => team(`T${String(i).padStart(2, "0")}`, `P${i}`, `N${i}`));
    openSetup(a, teams);
    a.app["highlight"] = 1;
    expect(a.model().rows[1]).toMatchObject({ label: "Draft position", note: "Random" });
    a.key("ArrowLeft");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 32 });
    expect(a.model().rows[1]?.note).toBe("32nd");
    const n = a.sent.length;
    a.key("ArrowRight");
    expect(a.model().rows[1]?.note).toBe("Random");
    expect(a.sent.length).toBe(n);
    a.key("ArrowRight");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 1 });
  });

  it("the preview line comes from the slotPicks reply, never computed by the UI; a stale reply is not shown", () => {
    const a = app();
    openSetup(a);
    a.press("2");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 1 });
    // A reply that is not the snake: if the UI computed it, it would not print these.
    a.reply({ op: "slotPicks", slot: 1, picks: [5, 60, 69] });
    let after = a.text(a.hh.call<FakeEl[]>("afterRows", a.top()));
    expect(after).toContain("You pick 5th in round 1, 60th overall in round 2, 69th in round 3.");
    a.press("2");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 2 });
    a.reply({ op: "slotPicks", slot: 1, picks: [9, 9, 9] });
    after = a.text(a.hh.call<FakeEl[]>("afterRows", a.top()));
    expect(after).not.toContain("9th");
  });

  it("rounds and team count in the copy come from LeagueFacts.rounds and the teams reply, never literals", () => {
    expect(setupLines({ teams: 4, league: { ...LEAGUE, rounds: 10 }, slot: "random", picks: null })[0]).toBe("Snake draft: 4 teams, 10 rounds. The order reverses every round.");
    const a = app();
    openSetup(a, LEAGUE_TEAMS, { ...LEAGUE, rounds: 7 });
    const after = a.text(a.hh.call<FakeEl[]>("afterRows", a.top()));
    expect(after).toContain("Snake draft: 3 teams, 7 rounds. The order reverses every round.");
    expect(after).toContain("With a random position you find out when the draft opens.");
    expect(after).toContain("The seed sets the player pool, the teams, a random draft order and the schedule.");
  });

  it("the Seed row shows the seed; Enter on it sends teams with a new seed", () => {
    const a = app();
    const seed = openSetup(a);
    expect(a.model().rows[2]?.label).toBe("Seed");
    expect(a.model().rows[2]?.note).toContain(String(seed));
    a.press("3");
    const req = a.sent.at(-1) as { op: string; seed: number };
    expect(req.op).toBe("teams");
    expect(req.seed).not.toBe(seed);
  });

  it("Start with Random sends draftSlot 'random'; nothing is stored before Start; the record is the saved reply after it", () => {
    const a = app();
    const seed = openSetup(a);
    a.press("2");
    expect(a.model().rows[1]?.note).toBe("1st");
    // The worker answers in order: the slotPicks reply first.
    a.reply({ op: "slotPicks", slot: 1, picks: picksForSlot(1, 3, 53) });
    a.press("3");
    a.reply({ op: "teams", seed: (a.sent.at(-1) as { seed: number }).seed, teams: LEAGUE_TEAMS, league: LEAGUE });
    expect(a.fr()["record"]).toBeNull();
    // Back to Random.
    a.app["highlight"] = 1;
    a.key("ArrowLeft");
    expect(a.model().rows[1]?.note).toBe("Random");
    a.press("4");
    const create = a.sent.at(-1) as { op: string; draftSlot: unknown; seed: number };
    expect(create.op).toBe("create");
    expect(create.draftSlot).toBe("random");
    expect(create.seed).not.toBe(seed);
    expect(a.fr()["record"]).toBeNull();
    a.reply({ op: "opened", seed: create.seed, userTeam: "T00", phase: "draft", userGame: "none", warnings: [] });
    expect(a.fr()["record"]).toBeNull();
    const state = { seed: create.seed, phase: "draft", settings: { userTeam: "T00" }, teams: LEAGUE_TEAMS };
    a.reply({ op: "saved", save: state as never });
    expect((a.fr()["record"] as { save: unknown }).save).toEqual(state);
  });

  it("storage blocked: the body line shows and Start stays on; the franchise lasts for the page (F2 opens after it)", () => {
    const a = app({ storage: false });
    openSetup(a);
    expect(a.text(a.hh.call<FakeEl[]>("screenBody", a.top()))).toContain("This franchise can't be saved in this browser window. It lasts until you close the page.");
    expect(a.model().rows[3]).toMatchObject({ label: "Start the draft", on: true });
    a.press("4");
    const create = a.sent.at(-1) as { seed: number };
    a.reply({ op: "opened", seed: create.seed, userTeam: "T00", phase: "draft", userGame: "none", warnings: [] });
    a.reply({ op: "saved", save: { seed: create.seed, phase: "draft", settings: { userTeam: "T00" }, teams: LEAGUE_TEAMS } as never });
    a.app["stack"] = [{ id: "title" }];
    a.press("3");
    expect(a.top().id).toBe("franchise");
  });

  it("with storage the body line is not shown", () => {
    const a = app({ storage: true });
    openSetup(a);
    expect(a.text(a.hh.call<FakeEl[]>("screenBody", a.top()))).not.toContain("can't be saved");
  });

  it("build error: an error reply to create stays on F3 with 'Couldn't build the league. Try another seed.' and Start on again", () => {
    const a = app();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    openSetup(a);
    a.press("4");
    expect(a.sent.at(-1)?.op).toBe("create");
    a.reply({ op: "error", request: "create", error: { code: "badSeed", seed: 1 } });
    expect(a.top().id).toBe("franchiseNew");
    expect(a.app["status"]).toBe("Couldn't build the league. Try another seed.");
    expect(a.model().rows[3]).toMatchObject({ label: "Start the draft", on: true });
    // Logged with the seed and the error code.
    const logged = err.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).toContain("badSeed");
    err.mockRestore();
  });

  it("while create runs and the worker is slow, the status line reads 'Building the player pool...'", () => {
    const a = app();
    openSetup(a);
    a.press("4");
    const status = new FakeEl("p");
    status.setAttribute("class", "status");
    (a.app["root"] as unknown as { menu: FakeEl }).menu.replaceChildren(status);
    Object.assign(a.app, { working: true, renderStatus: Object.getPrototypeOf(a.app).renderStatus });
    a.hh.call("renderStatus");
    expect(status.textContent).toContain("Building the player pool...");
  });

  it("Esc returns without starting anything", () => {
    const a = app();
    openSetup(a);
    a.key("Escape");
    expect(a.top().id).toBe("title");
    expect(a.sent.some((r) => r.op === "create")).toBe(false);
  });
});

describe("F4: Pick your team", () => {
  const real = (() => {
    const w = new Worker();
    return w.expect({ op: "teams", seed: 2026 }, "teams");
  })();

  function openPick(o: { textSize?: Settings["textSize"] } = {}) {
    const a = app(o);
    openSetup(a, [...real.teams], real.league);
    a.press("1");
    expect(a.top().id).toBe("franchiseTeam");
    return a;
  }

  it("the worker's 32 teams fall under 8 division headings in league order, named from LeagueFacts.conferences", () => {
    const a = openPick();
    const body = a.hh.call<FakeEl[]>("screenBody", a.top());
    const headings = body.flatMap((e) => e.querySelectorAll("th")).map((e) => e.textContent);
    expect(headings).toHaveLength(8);
    const names = real.league.conferences.map((c) => c.name);
    for (const hd of headings) expect(names.some((n) => hd.startsWith(`${n}, `))).toBe(true);
    // League order: the teams order, each group 4 teams.
    const rows = body.flatMap((e) => e.querySelectorAll(".team-name")).map((e) => e.textContent);
    expect(rows).toEqual(real.teams.map((t) => `${t.place} ${t.nickname}`));
    let at = 0;
    for (const hd of headings) {
      const group = real.teams.slice(at, at + 4);
      for (const t of group) expect(hd).toBe(`${real.league.conferences.find((c) => c.id === t.conference)?.name}, ${t.division}`);
      at += 4;
    }
  });

  it("the stage shows the highlighted team's three division rivals by name", () => {
    const a = openPick();
    const sel = a.top()["sel"] as number;
    const t = real.teams[sel] as FranchiseTeam;
    const txt = a.text(a.hh.call<FakeEl[]>("screenBody", a.top()));
    const rivals = real.teams.filter((x) => x.id !== t.id && x.conference === t.conference && x.division === t.division);
    expect(rivals).toHaveLength(3);
    const aside = a.hh.call<FakeEl[]>("screenBody", a.top()).flatMap((e) => e.querySelectorAll(".team-side"));
    expect(aside).toHaveLength(1);
    for (const r of rivals) expect(aside[0]?.textContent).toContain(`${r.place} ${r.nickname}`);
    expect(txt).toContain(t.nickname);
  });

  it("at 150% text the team block hides and the list stays", () => {
    const a = openPick({ textSize: 150 });
    const body = a.hh.call<FakeEl[]>("screenBody", a.top());
    expect(body.flatMap((e) => e.querySelectorAll(".team-block"))).toHaveLength(0);
    expect(body.flatMap((e) => e.querySelectorAll(".team-name"))).toHaveLength(32);
  });

  it("Down moves; Esc returns to F3 without changing the team; Enter picks and returns with it", () => {
    const a = openPick();
    const f = a.top()["f"] as { team: FranchiseTeam };
    const was = f.team.id;
    const start = a.top()["sel"] as number;
    a.key("ArrowDown");
    expect(a.top()["sel"]).toBe(start + 1);
    a.key("Escape");
    expect(a.top().id).toBe("franchiseNew");
    expect(f.team.id).toBe(was);
    a.press("1");
    a.key("ArrowDown");
    a.key("ArrowDown");
    const want = real.teams[(a.top()["sel"] as number)] as FranchiseTeam;
    a.key("Enter");
    expect(a.top().id).toBe("franchiseNew");
    expect(f.team.id).toBe(want.id);
    expect(a.model().rows[0]?.note).toBe(teamLine(want, real.league));
  });

  it("a letter jumps to the next team whose place starts with it", () => {
    const a = openPick();
    const from = a.top()["sel"] as number;
    const letter = (real.teams[(from + 5) % 32] as FranchiseTeam).place[0] as string;
    a.key(letter.toLowerCase());
    const at = a.top()["sel"] as number;
    expect((real.teams[at] as FranchiseTeam).place[0]?.toLowerCase()).toBe(letter.toLowerCase());
    // The first such team after the start, wrapping.
    for (let k = 1; k < ((at - from + 32) % 32 || 32); k++) expect((real.teams[(from + k) % 32] as FranchiseTeam).place[0]?.toLowerCase()).not.toBe(letter.toLowerCase());
  });
});

// ---------------------------------------------------------------- FR1: the caps over every slice 1 state

describe("FR1 (slice 1): every F1 to F4 model in every state", () => {
  const DECISIONS = new Set(["franchiseNew", "startDraft"]);
  const states: [string, S.ScreenModel][] = [
    ["F1 checking", S.titleScreen({ hasSave: false, storage: true, checking: true, franchise: { checking: true } })],
    ["F1 storage blocked", S.titleScreen({ hasSave: false, storage: false, franchise: {} })],
    ["F1 both saves", S.titleScreen({ hasSave: true, storage: true, continueNote: "x", franchise: { note: "Herons, week 5, 3-1" } })],
    ["F2 no note", S.franchiseEntryScreen({ nickname: "Herons", seed: 1 })],
    ["F3 building", S.newFranchiseScreen({ team: "x", slot: "random", seed: 1, ready: true, building: true })],
    ["F3 slot 32", S.newFranchiseScreen({ team: "x", slot: 32, seed: 1, ready: true })],
  ];
  it.each(states)("%s: at most 7 rows, unique keys, at most 5 decisions; an off row has a reason", (_n, m) => {
    expect(m.rows.length).toBeLessThanOrEqual(7);
    expect(new Set(m.rows.map((r) => r.key)).size).toBe(m.rows.length);
    expect(m.rows.filter((r) => DECISIONS.has(r.action)).length).toBeLessThanOrEqual(5);
    for (const r of m.rows) if (!r.on) expect(r.reason).toBeTruthy();
  });

  it("the screen table's counts: F1 5 rows in order; F2c 1 decision; F3 1 decision (Start); F4 0", () => {
    expect(S.titleScreen({ hasSave: false, storage: true }).rows.map((r) => [r.key, r.label])).toEqual([
      ["1", "Quick play"],
      ["2", "Continue"],
      ["3", "Franchise"],
      ["4", "Settings"],
      ["5", "Controls"],
    ]);
    expect(S.franchiseReplaceScreen({ nickname: "H", body: "" }).rows.filter((r) => DECISIONS.has(r.action))).toHaveLength(1);
    expect(S.newFranchiseScreen({ team: "x", slot: 1, seed: 1, ready: true }).rows.filter((r) => DECISIONS.has(r.action)).map((r) => r.label)).toEqual(["Start the draft"]);
    expect(S.pickTeamScreen({ empty: false }).rows.filter((r) => DECISIONS.has(r.action))).toHaveLength(0);
    expect(S.pickTeamScreen({ empty: false }).rows.map((r) => r.key)).toContain("Esc");
  });
});

// ---------------------------------------------------------------- FR15 and FR17 over slice 1's new code

const root = join(import.meta.dirname, "../../..");
const src = (p: string): string => readFileSync(join(root, p), "utf8");

/** The CSS slice 1 added: from its "Franchise screens, slice 1" comment to the next section's comment. */
function sliceCss(): string {
  const css = src("packages/app/src/styles.css");
  const from = css.indexOf("/* Franchise screens, slice 1");
  expect(from).toBeGreaterThanOrEqual(0);
  const to = css.indexOf("/* The roster player card", from);
  return css.slice(from, to < 0 ? undefined : to).replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("FR15: no real team, league or trophy name in slice 1's UI", () => {
  it("franchiseMenu.ts and screens.ts carry none", () => {
    const REAL = /\b(NFL|AFC|NFC|Super Bowl|Lombardi|National Football|American Football Conference|Wild Card|Divisional Round|Conference Championship)\b/;
    for (const f of ["packages/app/src/ui/franchiseMenu.ts", "packages/app/src/ui/screens.ts"]) expect(src(f).match(REAL), f).toBeNull();
  });

  it("conference names on F3 come from LeagueFacts: a renamed conference shows as renamed", () => {
    const renamed: LeagueFacts = { ...LEAGUE, conferences: [{ id: "F", name: "Zephyr Conference" }] };
    expect(teamLine(HERONS, renamed)).toBe("Cobalt Bay Herons, Zephyr Conference, South");
    const a = app();
    openSetup(a, [HERONS], renamed);
    expect(a.model().rows[0]?.note).toBe("Cobalt Bay Herons, Zephyr Conference, South");
  });
});

describe("FR17: no color, radius, shadow or duration literal in slice 1's new CSS", () => {
  it("colors, radii, shadows and durations are tokens (var(--...)) only", () => {
    const css = sliceCss();
    const bad: string[] = [];
    for (const decl of css.split(";")) {
      const d = decl.trim();
      if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(d)) bad.push(`color literal: ${d}`);
      const prop = d.replace(/^[^{]*\{\s*/, "");
      if (/^border-radius\s*:/.test(prop) && /\d+px\b/.test(prop.replace(/var\([^)]*\)/g, ""))) bad.push(`radius literal: ${d}`);
      if (/\d+ms\b/.test(d)) bad.push(`duration literal: ${d}`);
    }
    expect(bad).toEqual([]);
  });

  it("franchiseMenu.ts has no color or duration literal", () => {
    const t = src("packages/app/src/ui/franchiseMenu.ts").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(t.match(/#[0-9a-f]{6}\b|rgba?\(|\b\d+\s*ms\b|setTimeout/gi)).toBeNull();
  });
});

// ---------------------------------------------------------------- re-check after the review fixes (b31e9ba)

describe("F1 / FR2 within one session", () => {
  it("the highlight follows each new write: a quick save after the franchise, then a franchise save after that", async () => {
    const a = app({ storage: true });
    Object.assign(a.app, { hasSave: true, peek: undefined, storageWarning: null, saveFailed: false });
    const f = a.fr();
    f["quickWrittenAt"] = "2020-01-01T00:00:00.000Z";
    f["record"] = { writtenAt: "2020-01-02T00:00:00.000Z", save: {} };
    f["stored"] = { seed: 1, phase: "draft", team: HERONS };
    const label = (): string | undefined => a.model().rows[S.openingHighlight(a.model(), a.hh.call("laterSaveRow"))]?.label;
    expect(label()).toBe("Franchise");
    // A quick save written now, to a minimal IndexedDB stand-in that accepts every write.
    const txn: Record<string, unknown> = {};
    const answer = (): Record<string, unknown> => {
      const r: Record<string, unknown> = { result: undefined, error: null };
      setTimeout(() => {
        (r["onsuccess"] as (() => void) | undefined)?.();
        (txn["oncomplete"] as (() => void) | undefined)?.();
      }, 0);
      return r;
    };
    const db = { createObjectStore: () => undefined, close: () => undefined, transaction: () => Object.assign(txn, { objectStore: () => ({ put: answer, get: answer, delete: answer }) }) };
    vi.stubGlobal("indexedDB", {
      open: () => {
        const r: Record<string, unknown> = { result: db, error: null };
        setTimeout(() => (r["onsuccess"] as (() => void) | undefined)?.(), 0);
        return r;
      },
    });
    // Time is controlled, not waited on: the clock is set for each write, and the stand-in's queued
    // callbacks (open, then put) run to the end before anything is read. On a loaded CI runner a
    // 20 ms wall-clock sleep didn't always cover them, so the write had not landed yet.
    const T1 = new Date("2026-12-07T10:00:00.000Z");
    const T2 = new Date("2026-12-07T10:00:01.000Z");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(T1);
      a.hh.call("persist", { seed: 1 });
      await vi.runAllTimersAsync();
      expect(f["quickWrittenAt"]).toBe(T1.toISOString());
      expect(a.app["saveFailed"]).toBe(false);
      expect(label()).toBe("Continue");
      // Then the franchise is written later by the clock (Start the draft's saved reply, storage off for the write itself).
      vi.setSystemTime(T2);
      a.app["storage"] = false;
      a.hh.call("storeFranchise", { seed: 1, phase: "draft", settings: { userTeam: "T07" }, teams: [HERONS] });
      a.app["storage"] = true;
      expect((f["record"] as { writtenAt: string }).writtenAt).toBe(T2.toISOString());
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
    expect(label()).toBe("Franchise");
  });
});

describe("F3: draft position while a new seed's teams load", () => {
  it("Left and Right keep stepping through the known count and ask slotPicks for the new slot; Random stays reachable", () => {
    const a = app();
    const teams = Array.from({ length: 32 }, (_, i) => team(`T${String(i).padStart(2, "0")}`, `P${i}`, `N${i}`));
    openSetup(a, teams);
    a.press("3");
    expect((a.top()["f"] as { teams: unknown }).teams).toBeNull();
    a.app["highlight"] = 1;
    a.key("ArrowLeft");
    expect(a.model().rows[1]?.note).toBe("32nd");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 32 });
    a.key("ArrowRight");
    expect(a.model().rows[1]?.note).toBe("Random");
    a.key("ArrowRight");
    expect(a.model().rows[1]?.note).toBe("1st");
    expect(a.sent.at(-1)).toEqual({ op: "slotPicks", slot: 1 });
  });
});
