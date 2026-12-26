// M5 training through the worker's messages (docs/specs/m5-your-guy-systems.md): a new franchise
// starts with training on, an old save with it off, and the three training requests answer with
// the view or a typed error. The rules themselves are tested in packages/sim/test/franchise/training.test.ts.

import { describe, expect, it } from "vitest";
import type { FranchiseState, TrainingView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

class Ui {
  private readonly out: FromWorker[] = [];
  readonly session = new FranchiseSession(prepared, (m) => this.out.push(m));
  ask(req: FranchiseRequest): FranchiseReply {
    expect(isToWorker({ t: "franchise", req })).toBe(true);
    this.session.handle(structuredClone(req));
    const m = this.out.pop();
    if (m?.t !== "franchise") throw new Error(JSON.stringify(m));
    return m.res;
  }
  view(req: FranchiseRequest): TrainingView {
    const r = this.ask(req);
    if (r.op !== "training") throw new Error(JSON.stringify(r));
    return r.view;
  }
}

function drafted(): Ui {
  const ui = new Ui();
  expect(ui.ask({ op: "create", seed: 31, userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: false }).op).toBe("opened");
  ui.ask({ op: "setAutoDraft", on: true });
  ui.ask({ op: "runDraft" });
  return ui;
}

describe("training messages", () => {
  it("a new franchise: name a project, train, see it in the roster and the save, and play", () => {
    const ui = drafted();
    const start = ui.view({ op: "trainingView" });
    expect(start).toMatchObject({ on: true, project: null, trainingsLeft: 10, week: 1 });
    const pick = start.candidates.find((c) => c.starter && c.star !== null && c.position !== "K") as TrainingView["candidates"][number];
    const named = ui.view({ op: "setProject", playerId: pick.playerId });
    const drill = named.project?.choices[0] as { rating: string; from: number; to: number };
    const trained = ui.view({ op: "trainProject", rating: drill.rating });
    expect(trained.trainingsLeft).toBe(9);
    expect(trained.sessions).toEqual([{ week: 1, playerId: pick.playerId, name: pick.name, rating: drill.rating, from: drill.from, to: drill.to }]);
    const summary = ui.ask({ op: "teamSummary", teamId: "T00" });
    if (summary.op !== "teamSummary") throw new Error(summary.op);
    const shown = summary.summary.positions[pick.position].players.find((p) => p.id === pick.playerId);
    expect({ ...shown?.ratings, ...shown?.skills }).toMatchObject({ [drill.rating]: drill.to });

    expect(ui.ask({ op: "trainProject", rating: "nonsense" })).toEqual({ op: "error", request: "trainProject", error: { code: "ratingNotOffered", rating: "nonsense", position: pick.position } });
    ui.ask({ op: "simWeek", includeUser: true });
    const after = ui.view({ op: "trainingView" });
    expect(after.project?.games.length).toBe(after.project?.season.games);
    expect((ui.session.current as FranchiseState).training?.lines).toHaveLength(1);

    const started = ui.ask({ op: "startUserGame" });
    expect(started.op).toBe("userGame");
    expect(ui.ask({ op: "setProject", playerId: null })).toMatchObject({ op: "error", error: { code: "gameInProgress" } });
  });

  it("an old save opens with training off until a project is named", () => {
    const save = structuredClone(drafted().session.current) as FranchiseState & { training?: unknown };
    delete save.training;
    const ui = new Ui();
    expect(ui.ask({ op: "load", save }).op).toBe("opened");
    const off = ui.view({ op: "trainingView" });
    expect(off.on).toBe(false);
    expect(ui.ask({ op: "trainProject", rating: "speed" })).toEqual({ op: "error", request: "trainProject", error: { code: "noProject" } });
    expect(ui.session.current).toEqual(save);
    const id = off.candidates[0]?.playerId as string;
    expect(ui.view({ op: "setProject", playerId: id })).toMatchObject({ on: true, project: { playerId: id } });
  });

  it("malformed requests are dropped", () => {
    for (const req of [{ op: "setProject" }, { op: "setProject", playerId: 3 }, { op: "trainProject" }, { op: "trainProject", rating: null }]) expect(isToWorker({ t: "franchise", req })).toBe(false);
  });
});
