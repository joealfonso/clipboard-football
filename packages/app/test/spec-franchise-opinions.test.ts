// M6 B trade answers that vary, at the worker (docs/specs/m6b-trade-answers-build.md: the switch,
// badOffice and badSave, "What comes back" and O1). Written by the test-writer from the spec; the
// protocol and handler were read for names and types. The rules themselves are tested in
// packages/sim/test/franchise/spec-office-opinions.test.ts, so here each reply is compared with the
// one sim call the request makes, and every reply is searched for a number of the partner's.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, TradeOffer } from "@clipboard-football/shared";
import { evaluateTrade, proposeTrade } from "@clipboard-football/sim";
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

const create = (office: { moves?: boolean; opinions?: boolean }): FranchiseRequest => ({ op: "create", seed: 8812, userTeam: USER, draftSlot: "random", standouts: false, closeCalls: false, office });

let ui: Ui;
/** The franchise as drafted: what the sim is called with beside each request. */
let start: FranchiseState;
beforeAll(() => {
  ui = new Ui();
  ui.expect(create({ moves: true, opinions: true }), "opened");
  ui.expect({ op: "setAutoDraft", on: true }, "draft");
  ui.expect({ op: "runDraft", through: "end" }, "draft");
  start = ui.save();
});

/** Every key anywhere in a value. */
function keys(x: unknown, out: Set<string> = new Set()): Set<string> {
  if (x !== null && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      if (!Array.isArray(x)) out.add(k);
      keys(v, out);
    }
  }
  return out;
}
/** The names a number of the partner's judgment travels under. */
const PARTNER_NUMBERS = ["valueBefore", "valueAfter", "gap", "margin", "shortfall", "maxDrop", "baseline", "startersBefore", "startersAfter"];

/** Even and uneven offers over every AI team. */
function offers(s: FranchiseState): TradeOffer[] {
  const mine = s.rosters[USER] ?? [];
  const out: TradeOffer[] = [];
  let i = 0;
  for (const t of s.teams) {
    if (t.id === USER) continue;
    const theirs = s.rosters[t.id] ?? [];
    for (let k = 0; k < 8; k++, i++) {
      out.push({ partner: t.id, give: [mine[(i * 7) % mine.length] as string], get: [theirs[(i * 11 + 20) % theirs.length] as string] });
    }
    // Two for one: the user ends under 53, the partner must cut.
    out.push({ partner: t.id, give: [mine[0] as string, mine[1] as string], get: [theirs[theirs.length - 1] as string] });
  }
  return out;
}

describe("switch at the worker", () => {
  it("accepts office.opinions in create and refuses one that isn't a boolean", () => {
    expect(isToWorker({ t: "franchise", req: create({ moves: true, opinions: true }) })).toBe(true);
    expect(isToWorker({ t: "franchise", req: { ...create({}), office: { moves: true, opinions: "yes" } } })).toBe(false);
    expect(start.settings.office).toStrictEqual({ moves: true, opinions: true, money: false });
  });

  it("opinions on with moves off is badOffice, and a save like that is badSave", () => {
    const other = new Ui();
    expect(other.expect(create({ opinions: true }), "error").error.code).toBe("badOffice");
    expect(other.expect({ op: "save" }, "error").error.code).toBe("noFranchise");
    expect(other.expect({ op: "load", save: { ...start, settings: { ...start.settings, office: { moves: false, opinions: true, money: false } } } }, "loadError").error?.code).toBe("badSave");
  });
});

describe("O1: no reply holds a number of the partner's", () => {
  it("evaluateTrade: values.partner is null and the answer is bare; the reply is the one sim call", () => {
    let asked = 0;
    for (const offer of offers(start)) {
      const preview = ui.expect({ op: "evaluateTrade", offer }, "trade").preview;
      expect(preview).toStrictEqual(evaluateTrade(start, data, offer));
      if (preview.values === null) continue;
      expect(preview.values.partner).toBeNull();
      expect(preview.values.user.teamId).toBe(USER);
      if (preview.answer.code === "notAsked") {
        expect(preview.answer).toStrictEqual({ code: "notAsked" });
        asked++;
      }
      for (const k of PARTNER_NUMBERS) expect(keys(preview.answer).has(k), k).toBe(false);
    }
    expect(asked).toBeGreaterThan(100);
    expect(ui.save()).toStrictEqual(start);
  });

  it("proposeTrade: a refusal and a createsNeed hold no number; an accepted one only the logged record's", () => {
    const seen = new Set<string>();
    for (const offer of offers(start)) {
      const want = proposeTrade(start, data, offer);
      if (seen.has(want.answer.code) && want.answer.code === "accepted") continue;
      const got = ui.expect({ op: "proposeTrade", offer }, "tradeProposed");
      expect(got.answer).toStrictEqual(want.answer);
      expect(got.trade).toStrictEqual(want.trade);
      expect(got.moves).toStrictEqual(want.moves);
      for (const k of PARTNER_NUMBERS) expect(keys({ answer: got.answer, moves: got.moves }).has(k), k).toBe(false);
      seen.add(got.answer.code);
      if (got.answer.code !== "accepted") {
        expect(got.trade).toBeNull();
        continue;
      }
      expect(got.answer).toStrictEqual({ code: "accepted" });
      // The record's numbers are step A's for the same trade: the partner at public overalls.
      const pub = evaluateTrade({ ...start, settings: { ...start.settings, office: { moves: true, opinions: false, money: false } } }, data, offer).values?.partner;
      expect(got.trade?.answer).toStrictEqual({ code: "accepted", valueBefore: pub?.valueBefore, valueAfter: pub?.valueAfter, gap: pub?.gap, margin: data.tradeAi.requiredMargin });
      // The state moved on; start again from the drafted franchise.
      ui.expect({ op: "load", save: start }, "opened");
    }
    for (const code of ["accepted", "refused"]) expect(seen, code).toContain(code);
  });

  it("no other reply has them after a trade either", () => {
    const offer = offers(start).find((o) => proposeTrade(start, data, o).answer.code === "accepted") as TradeOffer;
    ui.expect({ op: "proposeTrade", offer }, "tradeProposed");
    const after = ui.save();
    const other = new Ui();
    const opened = other.expect({ op: "load", save: after }, "opened");
    for (const k of PARTNER_NUMBERS) expect(keys(opened).has(k), k).toBe(false);
    expect(other.save()).toStrictEqual(after);
  });
});
