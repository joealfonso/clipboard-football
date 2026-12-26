// The M5 roster messages through the worker (docs/specs/m5-rosters-design.md, "Needed from the sim";
// docs/specs/m5-rosters-systems.md A4): a team's facts beside its summary, Move up and Automatic with
// their typed refusals, and nothing new for a franchise from before M5. The rules themselves are tested
// in packages/sim/test/franchise.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, Position } from "@clipboard-football/shared";
import { expectedSnapShares, teamHurt } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFranchiseRequest } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest } from "../src/engine/protocol";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const ME = "T00";

function page(save?: FranchiseState): { ask(r: FranchiseRequest): FranchiseReply; state(): FranchiseState } {
  let last: FranchiseReply | undefined;
  const fs = new FranchiseSession(prepared, (m) => void (m.t === "franchise" && (last = structuredClone(m.res))));
  const ask = (r: FranchiseRequest): FranchiseReply => {
    expect(isFranchiseRequest(r)).toBe(true);
    fs.handle(structuredClone(r));
    return last as FranchiseReply;
  };
  if (save !== undefined) expect(ask({ op: "load", save: structuredClone(save) }).op).toBe("opened");
  return { ask, state: () => fs.current as FranchiseState };
}

let season: FranchiseState;
let inDraft: FranchiseState;
beforeAll(() => {
  const p = page();
  p.ask({ op: "create", seed: 31, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false });
  inDraft = structuredClone(p.state());
  p.ask({ op: "setAutoDraft", on: true });
  p.ask({ op: "runDraft" });
  season = structuredClone(p.state());
});

const roster = (p: ReturnType<typeof page>, teamId = ME): Extract<FranchiseReply, { op: "teamSummary" }> => {
  const r = p.ask({ op: "teamSummary", teamId });
  if (r.op !== "teamSummary") throw new Error(JSON.stringify(r));
  return r;
};
const ids = (r: { readonly summary: { readonly positions: Record<Position, { players: readonly { id: string }[] }> } }, pos: Position): string[] => r.summary.positions[pos].players.map((x) => x.id);

describe("roster messages", () => {
  it("a team's facts are the sim's: snaps, stamina, who is hurt, and whose order it is on the user's own team only", () => {
    const p = page(season);
    p.ask({ op: "simTo", week: 5 });
    for (const teamId of [ME, "T07"]) {
      const { roster: facts } = roster(p, teamId);
      const snaps = expectedSnapShares(p.state(), data, teamId);
      const hurt = teamHurt(p.state(), data, teamId);
      expect(facts?.snaps).toEqual(snaps.ok && snaps.value);
      expect(facts?.hurt).toEqual(hurt.ok && hurt.value);
      for (const id of p.state().rosters[teamId] ?? []) expect(facts?.stamina?.[id]).toBe(p.state().stamina?.[id]);
      expect(facts?.order).toEqual(teamId === ME ? { byUser: [], closed: null } : undefined);
    }
  });

  it("move up swaps two men, automatic puts them back, and each answers with the team as it now is", () => {
    const p = page(season);
    const before = ids(roster(p), "WR");
    const r = p.ask({ op: "moveUpDepth", position: "WR", playerId: before[2] as string });
    if (r.op !== "depth") throw new Error(JSON.stringify(r));
    expect(ids(r, "WR")).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
    expect(r.roster.order?.byUser).toEqual(["WR"]);
    // The second place's snaps are his now.
    expect(r.roster.snaps?.[before[2] as string]).toBeGreaterThan(r.roster.snaps?.[before[1] as string] as number);
    const back = p.ask({ op: "automaticDepth", position: "WR" });
    if (back.op !== "depth") throw new Error(JSON.stringify(back));
    expect(ids(back, "WR")).toEqual(before);
    expect(p.state()).toEqual(season);
  });

  it("refusals are typed and change nothing", () => {
    const p = page(season);
    const wr = ids(roster(p), "WR");
    const refused = (r: FranchiseRequest): string => {
      const was = JSON.stringify(p.state());
      const a = p.ask(r);
      expect(JSON.stringify(p.state())).toBe(was);
      return a.op === "error" ? a.error.code : a.op;
    };
    expect(refused({ op: "moveUpDepth", position: "WR", playerId: wr[0] as string })).toBe("alreadyFirst");
    expect(refused({ op: "moveUpDepth", position: "RB", playerId: wr[1] as string })).toBe("wrongPosition");
    expect(refused({ op: "moveUpDepth", position: "WR", playerId: "nobody" })).toBe("notYourPlayer");
    expect(refused({ op: "automaticDepth", position: "WR" })).toBe("alreadyAutomatic");
    expect(refused({ op: "automaticDepth", position: "XX" as Position })).toBe("unknownPosition");
    p.ask({ op: "startUserGame" });
    expect(roster(p).roster?.order?.closed).toBe("gameInProgress");
    expect(refused({ op: "moveUpDepth", position: "WR", playerId: wr[1] as string })).toBe("gameInProgress");
    for (const bad of [{ op: "moveUpDepth", position: "WR" }, { op: "moveUpDepth", playerId: "x" }, { op: "automaticDepth" }, { op: "automaticDepth", position: 3 }]) expect(isFranchiseRequest(bad)).toBe(false);
  });

  it("once his season is over the order is closed", () => {
    const p = page(season);
    p.ask({ op: "simTo", week: data.schedule.weeks + 1 });
    // Every round played: he has lost, never got in, or the season is complete.
    p.ask({ op: "simTo", week: data.schedule.weeks + data.playoffs.rounds.length + 2 });
    expect(roster(p).roster?.order?.closed).toBe("seasonOver");
  });

  it("in the draft a roster has no snaps and no order to change", () => {
    const facts = roster(page(inDraft)).roster;
    expect(facts).toMatchObject({ depth: true, hurt: [] });
    expect(facts?.snaps).toBeUndefined();
    expect(facts?.order).toBeUndefined();
  });

  it("a franchise from before M5 gets the replies it always did", () => {
    const old = structuredClone(season) as FranchiseState & { settings: { roster?: unknown }; stamina?: unknown };
    delete old.settings.roster;
    delete old.stamina;
    const p = page(old);
    expect(Object.keys(roster(p)).sort()).toEqual(["op", "summary"]);
    const v = p.ask({ op: "seasonView" });
    expect(v.op === "season" && "health" in v.view).toBe(false);
    const g = p.ask({ op: "startUserGame" });
    expect("injuries" in g).toBe(false);
    p.ask({ op: "abandonUserGame" });
    expect(p.ask({ op: "automaticDepth", position: "WR" })).toMatchObject({ op: "error", error: { code: "depthOff" } });
  });
});
