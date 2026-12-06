// Milestone H, re-review fix (engineer's test): the worker's `save` stamps lastBuild only when the
// franchise meets the current build's rules, so a franchise loaded with warnings opens with the same
// warnings after a save and a reload, and a clean one is stamped with the build it was saved under.

import { describe, expect, it } from "vitest";
import type { FranchiseBuild, FranchiseState } from "@clipboard-football/shared";
import { createFranchiseSave, legalNumbers, runDraft, setAutoDraft } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";

const data = loadFranchise();
const BUILD_A: FranchiseBuild = { dataHash: "d", franchiseDataHash: "fa", codeHash: "c" };
const BUILD_B: FranchiseBuild = { dataHash: "d", franchiseDataHash: "fb", codeHash: "c" };

function worker(build: FranchiseBuild): (req: FranchiseRequest) => FranchiseReply {
  const sent: FromWorker[] = [];
  const fs = new FranchiseSession({ ok: true, data, build }, (m) => sent.push(m));
  return (req) => {
    fs.handle(JSON.parse(JSON.stringify(req)) as FranchiseRequest);
    const m = sent[sent.length - 1];
    if (m?.t !== "franchise") throw new Error(JSON.stringify(m));
    return m.res;
  };
}

function savedFrom(reply: FranchiseReply): FranchiseState {
  if (reply.op !== "saved") throw new Error(JSON.stringify(reply).slice(0, 200));
  return reply.save;
}

describe("the worker's save under a build whose rules the franchise does not meet", () => {
  const made = createFranchiseSave(data, { seed: 3, userTeam: "T00" }, BUILD_A);
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  const auto = setAutoDraft(made.value, true);
  if (!auto.ok) throw new Error(JSON.stringify(auto.error));
  const run = runDraft(auto.value, data, { through: "end" });
  if (!run.ok) throw new Error(JSON.stringify(run.error));
  const clean = run.value.state;
  // One player in a number his position may not wear: a jersey-number rule this build holds and the save's did not.
  const team = clean.rosters["T00"] ?? [];
  const pos = new Map(clean.players.map((p) => [p.id, p.position]));
  const worn = new Set(team.map((id) => clean.numbers[id]));
  const victim = team.find((id) => pos.get(id) === "OL") as string;
  const illegal = Array.from({ length: 100 }, (_, n) => n).find((n) => !worn.has(n) && !legalNumbers(data.game.engine.rules, "OL").includes(n)) as number;
  const warned: FranchiseState = { ...clean, numbers: { ...clean.numbers, [victim]: illegal } };

  it("opens with warnings, saves without stamping the build, and reopens with the same warnings", () => {
    const b = worker(BUILD_B);
    const first = b({ op: "load", save: warned });
    expect(first).toMatchObject({ op: "opened", warnings: [{ check: "jerseyNumbers" }] });
    const saved = savedFrom(b({ op: "save" }));
    expect(saved.lastBuild).toBeUndefined();
    const again = worker(BUILD_B)({ op: "load", save: saved });
    expect(again).toEqual(first);
    // The save it was written under still refuses the damaged state.
    expect(worker(BUILD_A)({ op: "load", save: saved })).toMatchObject({ op: "loadError", reason: "damaged", error: { code: "badSave" } });
  });

  it("a franchise that meets the rules is stamped with the build it was saved under and reopens clean", () => {
    const b = worker(BUILD_B);
    expect(b({ op: "load", save: clean })).toMatchObject({ op: "opened", warnings: [] });
    const saved = savedFrom(b({ op: "save" }));
    expect(saved.lastBuild).toEqual(BUILD_B);
    expect(worker(BUILD_B)({ op: "load", save: saved })).toMatchObject({ op: "opened", warnings: [] });
  });
});
