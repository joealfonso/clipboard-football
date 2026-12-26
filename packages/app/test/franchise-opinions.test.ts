// M6 B (docs/specs/m6b-trade-answers-build.md, O1): the worker's trade replies with opinions on hold
// no partner value, gap or margin but the logged trade's.

import { describe, expect, it } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest } from "../src/engine/protocol";

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

function worker(office: { moves: boolean; opinions: boolean }) {
  let last: FranchiseReply | null = null;
  const session = new FranchiseSession(prepared, (m) => {
    if (m.t === "franchise") last = m.res;
  });
  const ask = (req: FranchiseRequest): FranchiseReply => {
    session.handle(req);
    return last as unknown as FranchiseReply;
  };
  return { ask, session, opened: ask({ op: "create", seed: 5, userTeam: "T00", draftSlot: "random", standouts: false, closeCalls: false, office }) };
}

describe("M6 B: opinions through the worker", () => {
  it("refuses opinions without moves", () => {
    expect(JSON.stringify(worker({ moves: false, opinions: true }).opened)).toContain("badOffice");
  });

  it("previews notAsked, and only an accepted trade's record has the partner's numbers", () => {
    const { ask, session } = worker({ moves: true, opinions: true });
    ask({ op: "setAutoDraft", on: true });
    ask({ op: "runDraft", through: "end" });
    const seen = new Set<string>();
    for (let i = 0; i < 53; i++) {
      const rosters = session.current?.rosters ?? {};
      const offer = { partner: "T06", give: [rosters["T00"]?.[i % 30] as string], get: [rosters["T06"]?.[52 - i] as string] };
      const preview = ask({ op: "evaluateTrade", offer });
      if (preview.op !== "trade") throw new Error(preview.op);
      expect(preview.preview.values?.partner ?? null).toBeNull();
      expect(JSON.stringify(preview.preview.answer)).not.toMatch(/gap|margin|value(Before|After)/);
      const made = ask({ op: "proposeTrade", offer });
      if (made.op !== "tradeProposed") throw new Error(made.op);
      expect(JSON.stringify(made.answer)).not.toMatch(/gap|margin|value(Before|After)/);
      expect(made.trade === null).toBe(made.answer.code !== "accepted");
      seen.add(made.answer.code);
    }
    expect([...seen]).toEqual(expect.arrayContaining(["accepted", "refused"]));
  });
});
