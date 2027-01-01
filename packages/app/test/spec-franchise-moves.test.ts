// M6 A roster moves, the worker requests (docs/specs/m6a-roster-moves-build.md, "Worker"). Written
// by the test-writer from the spec; the protocol and handler were read for names and types. The
// rules themselves are tested in packages/sim/test/franchise/spec-office-moves.test.ts, so here
// each reply is compared with the one sim call the spec says the request makes.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, MoveRequest, TradeOffer } from "@clipboard-football/shared";
import { evaluateMove, evaluateTrade, freeAgents, makeMove, proposeTrade } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const data = loadFranchise();
const hex = (c: string): string => c.repeat(64);
const USER = "T00";

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

/** The UI's side of the boundary: every request checked and cloned as the worker gets it, one checked reply each. */
class Ui {
  readonly sent: FromWorker[] = [];
  readonly fs = new FranchiseSession(prepareFranchise({ ok: true, data, franchiseDataHash: hex("3") }, hex("1"), hex("2")), (m) => this.sent.push(structuredClone(m)));

  expect<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const msg: unknown = structuredClone({ t: "franchise", req });
    if (!isToWorker(msg)) throw new Error(`the worker would drop ${JSON.stringify(req).slice(0, 200)}`);
    const before = this.sent.length;
    this.fs.handle((msg as { req: FranchiseRequest }).req);
    const out = this.sent.slice(before);
    expect(out, req.op).toHaveLength(1);
    const m = out[0] as FromWorker;
    expect(isFromWorker(m), req.op).toBe(true);
    if (m.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(m).slice(0, 400)}`);
    return m.res as Reply<O>;
  }

  save(): FranchiseState {
    return this.expect({ op: "save" }, "saved").save;
  }
}

const create = (office?: { moves?: boolean }): FranchiseRequest => ({ op: "create", seed: 8811, userTeam: USER, draftSlot: "random", standouts: false, closeCalls: false, ...(office === undefined ? {} : { office }) });

function opened(office?: { moves?: boolean }): Ui {
  const ui = new Ui();
  ui.expect(create(office), "opened");
  ui.expect({ op: "setAutoDraft", on: true }, "draft");
  ui.expect({ op: "runDraft", through: "end" }, "draft");
  return ui;
}

let on: Ui;
let off: Ui;
beforeAll(() => {
  on = opened({ moves: true });
  off = opened();
});

const position = (s: FranchiseState, id: string): string => s.players.find((p) => p.id === id)?.position as string;
/** A signing and a cut at the same position, which is always legal at 53. */
function swap(s: FranchiseState): MoveRequest {
  const free = freeAgents(s, data).find((p) => !p.cutThisSeason && p.position === "WR") as { id: string };
  return { sign: free.id, cut: (s.rosters[USER] ?? []).find((id) => position(s, id) === "WR") as string };
}

describe("the message check", () => {
  const offer = { partner: "T01", give: ["a"], get: ["b"] };
  const ok = (req: unknown): boolean => isToWorker({ t: "franchise", req });

  it("accepts the new requests, the create option and cuts", () => {
    const good: unknown[] = [
      { op: "freeAgents" },
      { op: "evaluateMove", move: { sign: "a", cut: null } },
      { op: "makeMove", move: { sign: null, cut: "b" } },
      { op: "makeMove", move: { sign: null, cut: null } },
      create({ moves: true }),
      create({}),
      { op: "evaluateTrade", offer: { ...offer, cuts: ["c"] } },
      { op: "proposeTrade", offer: { ...offer, cuts: [] } },
    ];
    for (const req of good) expect(ok(req), JSON.stringify(req)).toBe(true);
  });

  it("refuses malformed ones, like their neighbours", () => {
    const bad: unknown[] = [
      { op: "evaluateMove" },
      { op: "makeMove", move: null },
      { op: "makeMove", move: "a" },
      { op: "evaluateMove", move: { sign: 7, cut: null } },
      { op: "makeMove", move: { sign: "a" } },
      { op: "makeMove", move: { sign: null, cut: ["b"] } },
      { ...create(), office: true },
      { ...create(), office: { moves: "yes" } },
      { ...create(), office: { money: 1 } },
      { op: "evaluateTrade", offer: { ...offer, cuts: "c" } },
      { op: "proposeTrade", offer: { ...offer, cuts: [1] } },
    ];
    for (const req of bad) expect(ok(req), JSON.stringify(req)).toBe(false);
  });
});

describe("requests", () => {
  it("create passes the option through; with none there is no key", () => {
    expect(on.save().settings.office).toStrictEqual({ moves: true, opinions: false, money: false });
    expect("office" in off.save().settings).toBe(false);
  });

  it("the league facts say whether moves are on", () => {
    expect(on.expect({ op: "teams", seed: 1 }, "teams").league.movesOn).toBe(true);
    expect("movesOn" in off.expect({ op: "teams", seed: 1 }, "teams").league).toBe(false);
  });

  it("freeAgents, evaluateMove and makeMove are one sim call each", () => {
    const before = on.save();
    expect(on.expect({ op: "freeAgents" }, "freeAgents").players).toStrictEqual(freeAgents(before, data));
    const move = swap(before);
    expect(on.expect({ op: "evaluateMove", move }, "move").preview).toStrictEqual(evaluateMove(before, data, move));
    expect(on.save()).toStrictEqual(before);
    const want = makeMove(before, data, move);
    const got = on.expect({ op: "makeMove", move }, "moveMade");
    expect(got.answer).toStrictEqual({ code: "accepted" });
    expect(got.moves).toStrictEqual(want.moves);
    const after = on.save();
    expect(after.rosters).toStrictEqual(want.state.rosters);
    expect(after.numbers).toStrictEqual(want.state.numbers);
    expect(after.moves).toStrictEqual(want.state.moves);
    // A refusal keeps the state.
    const no = on.expect({ op: "makeMove", move: { sign: null, cut: null } }, "moveMade");
    expect(no.answer.code).toBe("badMove");
    expect(no.moves).toEqual([]);
    expect(on.save()).toStrictEqual(after);
  });

  it("a franchise without moves answers movesOff", () => {
    const before = off.save();
    const move = swap(before);
    expect(off.expect({ op: "evaluateMove", move }, "move").preview.answer).toStrictEqual({ code: "movesOff" });
    expect(off.expect({ op: "makeMove", move }, "moveMade").answer).toStrictEqual({ code: "movesOff" });
    expect(off.save()).toStrictEqual(before);
  });

  it("evaluateTrade and proposeTrade pass cuts through and give back the moves", () => {
    const state = on.save();
    const mine = state.rosters[USER] ?? [];
    for (const t of state.teams) {
      if (t.id === USER) continue;
      const theirs = state.rosters[t.id] ?? [];
      for (let i = 0; i < 12; i++) {
        const offer: TradeOffer = { partner: t.id, give: [mine[i] as string], get: theirs.slice(-2), cuts: [mine[mine.length - 1 - i] as string] };
        const want = evaluateTrade(state, data, offer);
        if (want.answer.code !== "accepted") continue;
        expect(on.expect({ op: "evaluateTrade", offer }, "trade").preview).toStrictEqual(want);
        const made = proposeTrade(state, data, offer);
        const got = on.expect({ op: "proposeTrade", offer }, "tradeProposed");
        expect(got.answer).toStrictEqual(made.answer);
        expect(got.moves).toStrictEqual(made.moves);
        expect((got.moves ?? []).some((m) => m.teamId === USER && m.kind === "cut" && m.playerId === offer.cuts?.[0])).toBe(true);
        expect(on.save().rosters).toStrictEqual(made.state.rosters);
        return;
      }
    }
    throw new Error("no accepted 1 for 2 offer");
  });

  it("a trade reply without the switch has no moves key", () => {
    const state = off.save();
    const offer: TradeOffer = { partner: "T01", give: [(state.rosters[USER] ?? [])[0] as string], get: [(state.rosters["T01"] ?? [])[0] as string] };
    expect("moves" in off.expect({ op: "proposeTrade", offer }, "tradeProposed")).toBe(false);
    expect("moves" in off.expect({ op: "evaluateTrade", offer }, "trade").preview).toBe(false);
  });

  it("a save with moves loads through the worker; with no franchise the new requests answer noFranchise", () => {
    const save = on.save();
    const other = new Ui();
    for (const req of [{ op: "freeAgents" }, { op: "evaluateMove", move: { sign: "a", cut: null } }, { op: "makeMove", move: { sign: "a", cut: null } }] as const) {
      expect(other.expect(req, "error").error).toStrictEqual({ code: "noFranchise" });
    }
    other.expect({ op: "load", save }, "opened");
    expect(other.save()).toStrictEqual(save);
  });
});
