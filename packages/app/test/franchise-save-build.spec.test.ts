// Spec-derived test for the H re-review fix through the worker (docs/specs/m4-franchise-core.md,
// State, save and worker API: a save stamps the current build only when the state meets every
// rule-dependent check of that build, "so a franchise loaded with warnings keeps showing them rather
// than being refused after its first save, until the offending part is made again under the current
// rules"). Adds to the engineer's franchise-save-build.test.ts: several saves and reloads in a row,
// then the offending part made again by a trade through messages, and the next save stamped.

import { describe, expect, it } from "vitest";
import type { FranchiseBuild, FranchiseState } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";

const data = loadFranchise();
const hex = (c: string): string => c.repeat(64);
const BUILD_A: FranchiseBuild = { dataHash: hex("1"), franchiseDataHash: hex("3"), codeHash: hex("2") };
const BUILD_B: FranchiseBuild = { ...BUILD_A, franchiseDataHash: hex("4") };

type Ask = <O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O) => Extract<FranchiseReply, { op: O }>;

function worker(build: FranchiseBuild): Ask {
  const sent: FromWorker[] = [];
  const fs = new FranchiseSession({ ok: true, data, build }, (m) => sent.push(structuredClone(m)));
  const ask = <O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Extract<FranchiseReply, { op: O }> => {
    const msg: unknown = structuredClone({ t: "franchise", req });
    if (!isToWorker(msg)) throw new Error(`dropped: ${JSON.stringify(req)}`);
    fs.handle((msg as { req: FranchiseRequest }).req);
    const m = sent[sent.length - 1] as FromWorker;
    expect(isFromWorker(m)).toBe(true);
    if (m.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: wanted ${op}, got ${JSON.stringify(m).slice(0, 300)}`);
    return m.res as Extract<FranchiseReply, { op: O }>;
  };
  return ask;
}

describe("through the worker: warnings held back over several saves, then cleared by a trade", () => {
  it("jerseyNumbers: opened, saved and reopened three times with the warning; the player traded, the next save stamps B and reopens clean", () => {
    // A clean franchise under A, between weeks (trading open).
    const a = worker(BUILD_A);
    a({ op: "create", seed: 9101, userTeam: "T08", draftSlot: "random", standouts: false, closeCalls: false }, "opened");
    a({ op: "setAutoDraft", on: true }, "draft");
    a({ op: "runDraft" }, "draft");
    // An offer the partner takes, found through messages: the user's best at a position for their weakest there.
    const mine = a({ op: "teamSummary", teamId: "T08" }, "teamSummary").summary;
    let offer: { partner: string; give: string[]; get: string[] } | null = null;
    for (const t of a({ op: "leagueSummaries" }, "leagueSummaries").summaries) {
      if (t.teamId === "T08" || offer !== null) continue;
      for (const [pos, ps] of Object.entries(mine.positions)) {
        const theirs = t.positions[pos as keyof typeof t.positions].players;
        const o = { partner: t.teamId, give: [ps.players[0]?.id as string], get: [theirs[theirs.length - 1]?.id as string] };
        if (a({ op: "evaluateTrade", offer: o }, "trade").preview.answer.code === "accepted") {
          offer = o;
          break;
        }
      }
    }
    expect(offer).not.toBeNull();
    const clean = a({ op: "save" }, "saved").save;
    expect(clean.lastBuild).toEqual(BUILD_A);

    // The player to be traded wears a number his position may not: a rule this state breaks.
    const victim = (offer as { give: string[] }).give[0] as string;
    const position = clean.players.find((p) => p.id === victim)?.position as string;
    const ranges = data.game.engine.rules.jerseyNumbers[position] ?? [];
    const worn = new Set((clean.rosters["T08"] as string[]).map((id) => clean.numbers[id]));
    const n = Array.from({ length: 100 }, (_, i) => i).find((i) => !worn.has(i) && !ranges.some(([lo, hi]) => i >= lo && i <= hi)) as number;
    const warnedSave: FranchiseState = { ...clean, numbers: { ...clean.numbers, [victim]: n } };

    let save: FranchiseState = warnedSave;
    let firstWarnings: unknown = null;
    for (let i = 0; i < 3; i++) {
      const b = worker(BUILD_B);
      const opened = b({ op: "load", save: structuredClone(save) }, "opened");
      expect(opened.warnings.map((w) => w.check), `load ${i + 1}`).toEqual(["jerseyNumbers"]);
      firstWarnings ??= opened.warnings;
      expect(opened.warnings).toEqual(firstWarnings);
      save = b({ op: "save" }, "saved").save;
      expect(save.lastBuild, `save ${i + 1}`).toEqual(BUILD_A);
    }
    // Under A (the build it still records) the same save is refused as damaged.
    expect(worker(BUILD_A)({ op: "load", save: structuredClone(save) }, "loadError").error?.code).toBe("badSave");

    // Traded away, he gets a number legal on his new team; the next save stamps B and reopens clean.
    const b = worker(BUILD_B);
    b({ op: "load", save: structuredClone(save) }, "opened");
    expect(b({ op: "proposeTrade", offer: offer as { partner: string; give: string[]; get: string[] } }, "tradeProposed").answer.code).toBe("accepted");
    const fixed = b({ op: "save" }, "saved").save;
    expect(ranges.some(([lo, hi]) => (fixed.numbers[victim] as number) >= lo && (fixed.numbers[victim] as number) <= hi)).toBe(true);
    expect(fixed.lastBuild).toEqual(BUILD_B);
    expect(worker(BUILD_B)({ op: "load", save: structuredClone(fixed) }, "opened").warnings).toEqual([]);
  }, 300_000);
});
