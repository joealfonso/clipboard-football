// Worker additions W1 to W4 for the franchise screens (docs/specs/m4-franchise-screens.md, "Worker
// additions", FR19), driven through FranchiseSession in Node with every message checked both ways.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { picksForSlot } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

class Ui {
  private readonly sent: FromWorker[] = [];
  private readonly fs = new FranchiseSession(prepared, (m) => this.sent.push(structuredClone(m)));

  ask(req: FranchiseRequest): FranchiseReply {
    const msg = structuredClone({ t: "franchise", req });
    expect(isToWorker(msg), req.op).toBe(true);
    const before = this.sent.length;
    this.fs.handle(msg.req);
    const out = this.sent.slice(before);
    expect(out, req.op).toHaveLength(1);
    const m = out[0] as FromWorker;
    expect(isFromWorker(m)).toBe(true);
    if (m.t !== "franchise") throw new Error(`${req.op} got ${m.t}`);
    return m.res;
  }

  expect<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const r = this.ask(req);
    if (r.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(r).slice(0, 300)}`);
    return r as Reply<O>;
  }
}

const TEAMS = data.league.conferences.length * data.league.divisions.length * data.league.teamsPerDivision;

describe("W2: league facts on the teams reply", () => {
  const facts = { rounds: data.roster.rosterSize, conferences: data.league.conferences, units: data.roster.units, maxPerSide: data.tradeAi.maxPerSide };

  it("without a franchise and with one open, equal to the data", () => {
    const ui = new Ui();
    expect(ui.expect({ op: "teams", seed: 2026 }, "teams").league).toEqual(facts);
    const teams = ui.expect({ op: "teams", seed: 7 }, "teams").teams;
    ui.expect({ op: "create", seed: 7, userTeam: (teams[0] as { id: string }).id, draftSlot: "random", standouts: false, closeCalls: false }, "opened");
    expect(ui.expect({ op: "teams", seed: 7 }, "teams").league).toEqual(facts);
  });
});

describe("W3: slotPicks", () => {
  const ui = new Ui();

  it("every slot from 1 to the team count gets picksForSlot(slot, teams, rounds), with or without a franchise", () => {
    for (let slot = 1; slot <= TEAMS; slot++) expect(ui.expect({ op: "slotPicks", slot }, "slotPicks")).toEqual({ op: "slotPicks", slot, picks: picksForSlot(slot, TEAMS, data.roster.rosterSize) });
    expect(ui.expect({ op: "slotPicks", slot: 7 }, "slotPicks").picks.slice(0, 3)).toEqual([7, 58, 71]);
  });

  it("0, the team count plus one and 1.5 get the badDraftSlot error", () => {
    for (const slot of [0, TEAMS + 1, 1.5]) expect(ui.ask({ op: "slotPicks", slot })).toEqual({ op: "error", request: "slotPicks", error: { code: "badDraftSlot", slot, teams: TEAMS } });
  });
});

describe("W1 and W4 over a season", () => {
  const ui = new Ui();
  let last: Reply<"userGame">;

  beforeAll(() => {
    const teams = ui.expect({ op: "teams", seed: 11 }, "teams").teams;
    ui.expect({ op: "create", seed: 11, userTeam: (teams[3] as { id: string }).id, draftSlot: 4, standouts: false, closeCalls: false }, "opened");
    // W4 with no game in progress, during the draft.
    expect(ui.expect({ op: "peekUserGame" }, "userGamePeek").peek).toBeNull();
    ui.expect({ op: "setAutoDraft", on: true }, "draft");
    ui.expect({ op: "runDraft" }, "draft");
    if (ui.expect({ op: "seasonView" }, "season").view.userGame === null) ui.expect({ op: "simWeek", includeUser: false }, "sim");
  });

  it("W1: afterWeek is trade-ai.json's tradeDeadline.afterWeek on season and sim replies", () => {
    expect(ui.expect({ op: "seasonView" }, "season").view.afterWeek).toBe(data.tradeAi.tradeDeadline.afterWeek);
    const view = ui.expect({ op: "seasonView" }, "season").view;
    const other = view.schedule.find((g) => g.week === view.openWeek && view.userGame?.gameId !== g.id);
    if (other !== undefined) expect(ui.expect({ op: "simGame", gameId: other.id }, "sim").view.afterWeek).toBe(data.tradeAi.tradeDeadline.afterWeek);
  });

  it("W4: a game in progress peeks at the score, period and clock its last userGame reply showed; the save is unchanged", () => {
    expect(ui.expect({ op: "peekUserGame" }, "userGamePeek").peek).toBeNull();
    let r = ui.expect({ op: "startUserGame" }, "userGame");
    for (let n = 0; n < 25 && r.request !== null; n++) r = ui.expect({ op: "answerUserGame", answer: scriptedAnswer(r.request, 3) }, "userGame");
    last = r;
    expect(last.request).not.toBeNull();
    const before = ui.expect({ op: "save" }, "saved").save;
    const peek = ui.expect({ op: "peekUserGame" }, "userGamePeek").peek;
    const after = ui.expect({ op: "save" }, "saved").save;
    expect(after).toEqual(before);
    expect(peek).not.toBeNull();
    const shown = { ...(last.state ?? {}), ...(last.request?.state ?? {}) } as { score: { home: number; away: number }; period: number; clock: number };
    const game = ui.expect({ op: "seasonView" }, "season").view.schedule.find((g) => g.id === last.gameId);
    expect(peek).toMatchObject({ gameId: last.gameId, human: last.human, home: game?.home, away: game?.away, score: shown.score, period: shown.period, clock: shown.clock, started: true, regulation: data.game.engine.rules.game.regulationPeriods });
  });
});

describe("reply ids: the worker echoes a franchise request's id on its reply", () => {
  it("with an id the reply carries it; without one it carries none", () => {
    const sent: FromWorker[] = [];
    const fs = new FranchiseSession(prepared, (m) => sent.push(structuredClone(m)));
    fs.handle({ op: "slotPicks", slot: 3 }, 7);
    fs.handle({ op: "seasonView" }, 8);
    fs.handle({ op: "slotPicks", slot: 3 });
    expect(sent.map((m) => (m.t === "franchise" ? [m.id, m.res.op] : [m.t]))).toEqual([
      [7, "slotPicks"],
      [8, "error"],
      [undefined, "slotPicks"],
    ]);
    expect("id" in (sent[2] as object)).toBe(false);
    for (const m of sent) expect(isFromWorker(m)).toBe(true);
    expect(isToWorker({ t: "franchise", id: 3, req: { op: "peekUserGame" } })).toBe(true);
    expect(isToWorker({ t: "franchise", id: "3", req: { op: "peekUserGame" } })).toBe(false);
  });
});
