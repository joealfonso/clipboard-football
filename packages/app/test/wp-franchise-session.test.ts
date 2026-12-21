// M3 win probability through the worker's FranchiseSession with the shipped model (engineer's tests,
// re-review of 2026-12-20): a save with one damaged series still loads, and only that game's chart is
// lost; a series is checked against the shared schema before it is kept, and the worker logs why a
// game has none.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, StoredWinProbability, WinProbabilityReply, WpModel } from "@clipboard-football/shared";
import { storedWinProbabilitySchema, winProbabilityReplySchema } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { loadWpModel } from "../../../scripts/game/wp-data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });
afterEach(() => void vi.restoreAllMocks());

const data = loadFranchise();
const model = loadWpModel();

/** A worker session; every reply also has to pass the page's own message check. */
function open(m: WpModel | null = model): (req: FranchiseRequest) => FranchiseReply {
  let last: FromWorker | null = null;
  const fs = new FranchiseSession(prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64), m), (msg) => (last = structuredClone(msg)));
  return (req) => {
    fs.handle(req);
    const msg = last as FromWorker | null;
    if (msg === null || msg.t !== "franchise") throw new Error(`${req.op}: no reply`);
    expect(isFromWorker(msg), req.op).toBe(true);
    return msg.res;
  };
}

function read(ask: (req: FranchiseRequest) => FranchiseReply, gameId: string): WinProbabilityReply {
  const r = ask({ op: "gameWinProbability", gameId });
  if (r.op !== "winProbability") throw new Error(r.op);
  return r.reply;
}

let drafted: FranchiseState;
let played: FranchiseState;

beforeAll(() => {
  const ask = open();
  const savedBy = (): FranchiseState => {
    const r = ask({ op: "save" });
    if (r.op !== "saved") throw new Error(r.op);
    return r.save;
  };
  ask({ op: "create", seed: 7301, userTeam: "T00", draftSlot: 6, standouts: false, closeCalls: false });
  ask({ op: "setAutoDraft", on: true });
  ask({ op: "runDraft", through: "end" });
  drafted = savedBy();
  ask({ op: "simWeek", includeUser: true });
  played = savedBy();
});

describe("a save with one damaged series", () => {
  const bad: readonly (readonly [string, (wp: Record<string, unknown>) => unknown])[] = [
    ["a wp of 1001", (wp) => ({ ...wp, wp: [...(wp["wp"] as number[]).slice(0, -1), 1001] })],
    ["a stored version this build doesn't know", (wp) => ({ ...wp, version: 9 })],
    ["a down of 7", (wp) => ({ ...wp, down: `7${(wp["down"] as string).slice(1)}` })],
    ["a line of text that is a number", (wp) => ({ ...wp, text: [5, ...(wp["text"] as string[]).slice(1)] })],
    ["a neutral site that is a word", (wp) => ({ ...wp, neutralSite: "yes" })],
  ];

  it.each(bad)("%s: the franchise opens, that game has no chart, and the others keep theirs", (_name, harm) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const save = structuredClone(played) as unknown as { season: { results: { gameId: string; wp: Record<string, unknown> }[] } };
    const first = save.season.results[0] as { gameId: string; wp: unknown };
    first.wp = harm(first.wp as Record<string, unknown>);
    const ask = open();
    expect(ask({ op: "load", save: save as unknown as FranchiseState }).op).toBe("opened");
    expect(read(ask, first.gameId)).toEqual({ unavailable: "noSeries" });
    const others = save.season.results.slice(1);
    expect(others.length).toBeGreaterThan(10);
    for (const r of others) expect("points" in read(ask, r.gameId), r.gameId).toBe(true);
    // The save written back is the one loaded: nothing dropped, the damaged series included.
    const again = ask({ op: "save" });
    if (again.op !== "saved") throw new Error(again.op);
    expect(again.save.season.results).toEqual(save.season.results);
  });
});

describe("before a series is kept", () => {
  it("every series the worker keeps passes the shared schema, and nothing is logged", () => {
    for (const r of played.season.results) expect(storedWinProbabilitySchema.safeParse(r.wp).success, r.gameId).toBe(true);
  });

  it("one that fails the schema isn't kept: the marker instead, and one warning naming the game and the cause", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // Every point but the last comes out 1001.
    const ask = open({ ...model, clamp: [1001, 2000] });
    expect(ask({ op: "load", save: drafted }).op).toBe("opened");
    const id = (drafted.season.schedule.find((g) => g.home !== "T00" && g.away !== "T00") as { id: string }).id;
    const r = ask({ op: "simGame", gameId: id });
    if (r.op !== "sim") throw new Error(JSON.stringify(r).slice(0, 200));
    expect(r.failed).toBeNull();
    const kept = ask({ op: "save" });
    if (kept.op !== "saved") throw new Error(kept.op);
    const wp: StoredWinProbability | undefined = kept.save.season.results[0]?.wp;
    expect(wp).toEqual({ version: 2, unavailable: "noSeries" });
    const lines = warn.mock.calls.filter((c) => String(c[0]).includes(id));
    expect(lines).toHaveLength(1);
    expect(String(lines[0]?.[0])).not.toMatch(/win probability/i);
    expect(lines[0]?.[1]).toBeTruthy();
  });
});

describe("an index gap in a series", () => {
  it("fails the shared schema, so the worker answers noSeries instead of the page dropping the message", () => {
    const ask = open();
    ask({ op: "load", save: played });
    const reply = read(ask, played.season.results[0]?.gameId as string);
    if ("unavailable" in reply) throw new Error(reply.unavailable);
    expect(winProbabilityReplySchema.safeParse(reply).success).toBe(true);
    const gap = { ...reply, points: reply.points.map((p, i) => (i === 3 ? { ...p, index: 4 } : p)) };
    expect(winProbabilityReplySchema.safeParse(gap).success).toBe(false);
  });
});
