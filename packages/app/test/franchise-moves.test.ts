// M6 A (docs/specs/m6a-roster-moves-build.md, Worker): the roster move requests through a real
// FranchiseSession and the boundary checks. The rules themselves are tested in packages/sim.

import { describe, expect, it } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFranchiseRequest, isFromWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { answerOff } from "../src/ui/trade";

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

function worker(office?: { moves: boolean }) {
  let last: FranchiseReply | null = null;
  const session = new FranchiseSession(prepared, (m: FromWorker) => {
    expect(isFromWorker(m)).toBe(true);
    if (m.t === "franchise") last = m.res;
  });
  const ask = <Op extends FranchiseReply["op"]>(req: FranchiseRequest, op: Op): Extract<FranchiseReply, { op: Op }> => {
    expect(isFranchiseRequest(req)).toBe(true);
    session.handle(req);
    expect(last?.op).toBe(op);
    return last as unknown as Extract<FranchiseReply, { op: Op }>;
  };
  ask({ op: "create", seed: 5, userTeam: "T00", draftSlot: "random", standouts: false, closeCalls: false, ...(office === undefined ? {} : { office }) }, "opened");
  ask({ op: "setAutoDraft", on: true }, "draft");
  ask({ op: "runDraft", through: "end" }, "draft");
  return { ask, session };
}

describe("M6 A: roster moves through the worker", () => {
  it("the free agent list says how long a hurt man is out, and nothing for a healthy one", () => {
    const { ask, session } = worker({ moves: true });
    // T05's linebacker is hurt in week 1 and cut for week 2 for a free one, who takes his number.
    ask({ op: "simWeek", includeUser: true }, "sim");
    const s = session.current as NonNullable<typeof session.current>;
    const summary = ask({ op: "teamSummary", teamId: "T05" }, "teamSummary").summary;
    const id = summary.positions.LB.players.at(-1)?.id ?? "";
    const game = s.season.results.find((r) => r.home === "T05" || r.away === "T05");
    const other = ask({ op: "freeAgents" }, "freeAgents").players.find((p) => p.position === "LB")?.id ?? "";
    const numbers: Record<string, number> = { ...s.numbers, [other]: s.numbers[id] ?? 0 };
    Reflect.deleteProperty(numbers, id);
    const save = {
      ...s,
      numbers,
      rosters: { ...s.rosters, T05: (s.rosters["T05"] ?? []).map((x) => (x === id ? other : x)) },
      injuries: [...(s.injuries ?? []).filter((i) => i.playerId !== id), { playerId: id, gameId: game?.gameId ?? "", week: 1, gamesOut: 4 }],
      moves: [{ season: 0, week: 2, teamId: "T05", playerId: id, kind: "cut" as const }, { season: 0, week: 2, teamId: "T05", playerId: other, kind: "sign" as const }],
    };
    ask({ op: "load", save }, "opened");
    const players = ask({ op: "freeAgents" }, "freeAgents").players;
    expect(players.find((p) => p.id === id)).toMatchObject({ gamesLeft: 4, outForSeason: false });
    for (const p of players) if (p.id !== id) expect(["gamesLeft" in p, "outForSeason" in p]).toEqual([false, false]);
  });

  it("previews, makes and saves a move, and an uneven offer carries its cuts", () => {
    const { ask, session } = worker({ moves: true });
    expect(ask({ op: "teams", seed: 5 }, "teams").league.movesOn).toBe(true);
    const mine = ask({ op: "teamSummary", teamId: "T00" }, "teamSummary").summary.positions;
    const move = { sign: ask({ op: "freeAgents" }, "freeAgents").players.find((p) => p.position === "K")?.id ?? "", cut: mine.K.players[0]?.id ?? "" };
    const held = session.current;
    const preview = ask({ op: "evaluateMove", move }, "move").preview;
    expect(preview.answer).toEqual({ code: "accepted" });
    expect(session.current).toBe(held);
    const made = ask({ op: "makeMove", move }, "moveMade");
    expect(made).toEqual({ op: "moveMade", answer: preview.answer, moves: preview.moves });
    const save = ask({ op: "save" }, "saved").save;
    expect(save.moves).toEqual(made.moves);
    expect(ask({ op: "load", save }, "opened").warnings).toEqual([]);

    const theirs = ask({ op: "teamSummary", teamId: "T06" }, "teamSummary").summary.positions.WR.players;
    const offer = { partner: "T06", give: [mine.WR.players[0]?.id ?? ""], get: theirs.slice(-2).map((p) => p.id) };
    expect(ask({ op: "evaluateTrade", offer }, "trade").preview.answer).toEqual({ code: "needsCuts", count: 1, named: 0 });
    const cuts = [mine.OL.players.at(-1)?.id ?? ""];
    const trade = ask({ op: "evaluateTrade", offer: { ...offer, cuts } }, "trade").preview;
    expect(trade.moves?.[0]).toMatchObject({ playerId: cuts[0], kind: "cut" });
    expect(ask({ op: "proposeTrade", offer: { ...offer, cuts } }, "tradeProposed").answer).toEqual(trade.answer);
  });

  it("without the switch: movesOff, no league fact, no new key on a trade answer", () => {
    const { ask } = worker();
    expect(ask({ op: "teams", seed: 5 }, "teams").league).not.toHaveProperty("movesOn");
    expect(ask({ op: "makeMove", move: { sign: null, cut: "P0001" } }, "moveMade").answer).toEqual({ code: "movesOff" });
    expect(ask({ op: "proposeTrade", offer: { partner: "T06", give: [], get: [] } }, "tradeProposed")).not.toHaveProperty("moves");
  });

  it("malformed requests are dropped at the boundary", () => {
    const create = { op: "create", seed: 1, userTeam: "T00", draftSlot: 1, standouts: false, closeCalls: false };
    const offer = { partner: "T01", give: ["a"], get: ["b"] };
    for (const bad of [{ op: "evaluateMove" }, { op: "makeMove", move: { sign: 1, cut: null } }, { op: "makeMove", move: { sign: "a" } }, { ...create, office: true }, { ...create, office: { moves: 1 } }, { op: "evaluateTrade", offer: { ...offer, cuts: "a" } }]) expect(isFranchiseRequest(bad), JSON.stringify(bad)).toBe(false);
    for (const good of [{ ...create, office: {} }, { op: "proposeTrade", offer: { ...offer, cuts: [] } }]) expect(isFranchiseRequest(good)).toBe(true);
  });

  it("the trade screen has words for the new answers", () => {
    expect(answerOff({ code: "needsCuts", count: 2, named: 0 }, "T00", String, 53)).toBe("Choose 2 players to cut to stay at 53.");
    expect(answerOff({ code: "needsCuts", count: 0, named: 1 }, "T00", String, 53)).toBe("This offer needs no cuts.");
  });
});
