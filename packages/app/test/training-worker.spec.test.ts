// Spec-derived tests for the training messages (docs/specs/m5-your-guy-systems.md: "Timing", "Save
// change", "Balance file", T1.3, T1.6 and the user's game in progress), driven the way the page
// drives the worker: every message checked and cloned both ways.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, TrainingView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { ALL_FILES } from "../../../scripts/game/data";
import { FILES, FRANCHISE_FILES, loadData } from "../src/engine/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "c".repeat(64) }, "a".repeat(64), "b".repeat(64));
const USER = "T00";
const SEED = 8851;

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

class Page {
  private readonly got: FromWorker[] = [];
  readonly session = new FranchiseSession(prepared, (m) => this.got.push(structuredClone(m)));

  ask(req: FranchiseRequest): FranchiseReply {
    const msg = structuredClone({ t: "franchise", req } as const);
    expect(isToWorker(msg), req.op).toBe(true);
    this.got.length = 0;
    this.session.handle(msg.req);
    expect(this.got, req.op).toHaveLength(1);
    const m = this.got[0] as FromWorker;
    expect(isFromWorker(m), req.op).toBe(true);
    if (m.t !== "franchise") throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
    return m.res;
  }

  want<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const r = this.ask(req);
    if (r.op !== op) throw new Error(`${req.op}: expected ${op}, got ${JSON.stringify(r).slice(0, 300)}`);
    return r as Reply<O>;
  }

  view(req: FranchiseRequest = { op: "trainingView" }): TrainingView {
    return this.want(req, "training").view;
  }

  refusal(req: FranchiseRequest): string {
    const before = JSON.stringify(this.session.current);
    const { request, error } = this.want(req, "error");
    expect(request).toBe(req.op);
    expect(JSON.stringify(this.session.current), "a refusal changes nothing").toBe(before);
    return error.code;
  }

  get state(): FranchiseState {
    return this.session.current as FranchiseState;
  }
}

const isStar = (c: TrainingView["candidates"][number]): boolean => c.starter && c.star !== null && c.star.trainingsToGo > 0 && c.star.trainingsToGo <= 10;

function drafted(): Page {
  const p = new Page();
  p.want({ op: "create", seed: SEED, userTeam: USER, draftSlot: "random", standouts: true, closeCalls: false }, "opened");
  p.ask({ op: "setAutoDraft", on: true });
  p.ask({ op: "runDraft" });
  return p;
}

const pickOf = (v: TrainingView, i = 0): string => (v.candidates.filter(isStar)[i] as { playerId: string }).playerId;
const mine = (s: FranchiseState): (readonly [number, string])[] => (s.training?.log ?? []).filter((e) => e.teamId === USER).map((e) => [e.week, e.playerId]);

describe("training through the worker", () => {
  it("a new franchise has training on; before it, during the draft and with nothing open, requests are refused", () => {
    const p = new Page();
    for (const req of [{ op: "trainingView" }, { op: "setProject", playerId: "x" }, { op: "trainProject", rating: "speed" }] as const) expect(p.want(req, "error").error.code).toBe("noFranchise");
    p.want({ op: "create", seed: SEED, userTeam: USER, draftSlot: "random", standouts: true, closeCalls: false }, "opened");
    expect(p.state.training).toEqual({ project: null, log: [], lines: [] });
    expect(p.view().on).toBe(true);
    expect(p.refusal({ op: "setProject", playerId: (p.state.players[0] as { id: string }).id })).toBe("notRegularSeason");
  });

  it("name him, choose, choose again, sim the week: one session, and his next number is one lower to go", () => {
    const p = drafted();
    const v0 = p.view();
    expect(v0).toMatchObject({ on: true, starThreshold: 90, cap: 10, trainingsLeft: 10, week: 1, project: null });
    const id = pickOf(v0);
    const v1 = p.view({ op: "setProject", playerId: id });
    const star = v1.project?.star as { rating: string; value: number; trainingsToGo: number };
    expect(star.trainingsToGo).toBe(90 - star.value);
    const other = v1.project?.choices.find((c) => !c.star)?.rating as string;
    p.view({ op: "trainProject", rating: other });
    const v2 = p.view({ op: "trainProject", rating: star.rating });
    expect(v2.sessions).toEqual([expect.objectContaining({ week: 1, playerId: id, rating: star.rating, from: star.value, to: star.value + 1 })]);
    expect(v2.project?.star.trainingsToGo).toBe(star.trainingsToGo - 1);
    p.want({ op: "simWeek", includeUser: true }, "sim");
    expect(mine(p.state)).toEqual([[1, id]]);
    // No choice in week 2: the drill repeats, once.
    p.want({ op: "simTo", week: 3 }, "sim");
    expect(p.view().sessions.map((x) => [x.week, x.rating])).toEqual([[1, star.rating], [2, star.rating]]);
    expect(p.view().project?.games.length).toBe(p.state.training?.lines.length);
  });

  it("each refusal comes back typed and leaves the franchise as it was", () => {
    const p = drafted();
    const v = p.view();
    expect(p.refusal({ op: "trainProject", rating: "speed" })).toBe("noProject");
    const theirs = p.state.rosters["T05"]?.[0] as string;
    expect(p.refusal({ op: "setProject", playerId: theirs })).toBe("notYourPlayer");
    const guard = v.candidates.find((c) => c.position === "OL") as { playerId: string };
    expect(p.refusal({ op: "setProject", playerId: guard.playerId })).toBe("noStarRating");
    p.view({ op: "setProject", playerId: pickOf(v) });
    expect(p.refusal({ op: "trainProject", rating: "luck" })).toBe("ratingNotOffered");
    const g = p.state.season.schedule.find((x) => x.week === 1 && x.home !== USER && x.away !== USER) as { id: string };
    p.ask({ op: "simGame", gameId: g.id });
    expect(p.refusal({ op: "trainProject", rating: p.view().project?.choices[0]?.rating as string })).toBe("weekStarted");
  });

  it("while the user's game is in progress nothing about training changes, and a reload resumes the same game", () => {
    const p = drafted();
    const v = p.view();
    p.view({ op: "setProject", playerId: pickOf(v) });
    const answer = (page: Page, from: Reply<"userGame">, n: number): Reply<"userGame"> => {
      let r = from;
      for (let i = 0; r.request !== null && i < n; i++) r = page.want({ op: "answerUserGame", answer: scriptedAnswer(r.request, 3) }, "userGame");
      return r;
    };
    const part = answer(p, p.want({ op: "startUserGame" }, "userGame"), 25);
    expect(part.request).not.toBeNull();
    expect(p.refusal({ op: "setProject", playerId: pickOf(v, 1) })).toBe("gameInProgress");
    expect(p.refusal({ op: "setProject", playerId: null })).toBe("gameInProgress");
    expect(p.refusal({ op: "trainProject", rating: p.view().project?.choices[1]?.rating as string })).toBe("gameInProgress");
    // Starting the game used the week's session: he plays it trained.
    expect(mine(p.state)).toEqual([[1, pickOf(v)]]);

    const q = new Page();
    q.want({ op: "load", save: structuredClone(p.state) }, "opened");
    const resumed = q.want({ op: "startUserGame" }, "userGame");
    expect(resumed.request).toEqual(part.request);
    answer(p, part, Infinity);
    answer(q, resumed, Infinity);
    const result = (page: Page): unknown => page.state.season.results.find((r) => r.home === USER || r.away === USER);
    expect(result(p)).toBeDefined();
    expect(result(q)).toEqual(result(p));
    expect(q.state.training).toEqual(p.state.training);
    expect(p.state.training?.lines).toHaveLength(1);
  });

  it("an old save opens with training off, plays without it, and starts for every team when a project is named", () => {
    const old = { ...structuredClone(drafted().state) } as { training?: unknown };
    delete old.training;
    const p = new Page();
    p.want({ op: "load", save: old }, "opened");
    expect(p.view().on).toBe(false);
    p.want({ op: "simWeek", includeUser: true }, "sim");
    expect(p.state).not.toHaveProperty("training");
    p.view({ op: "setProject", playerId: pickOf(p.view()) });
    p.want({ op: "simWeek", includeUser: true }, "sim");
    const log = p.state.training?.log ?? [];
    expect(new Set(log.map((e) => e.week))).toEqual(new Set([2]));
    expect(new Set(log.map((e) => e.teamId)).size).toBeGreaterThan(20);
  });

  it("malformed training requests never reach the franchise", () => {
    for (const req of [{ op: "setProject" }, { op: "setProject", playerId: 7 }, { op: "setProject", playerId: ["P1"] }, { op: "trainProject" }, { op: "trainProject", rating: 1 }]) expect(isToWorker({ t: "franchise", req }), JSON.stringify(req)).toBe(false);
  });
});

describe("the balance file joins the franchise data hash only", () => {
  const FILE = "data/franchise/training.json";
  const repo = join(import.meta.dirname, "../../..");
  const load = async (change: boolean): ReturnType<typeof loadData> => {
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL) => {
      const url = String(input).split("?")[0] as string;
      const file = url.slice(url.lastIndexOf("/data/") + 1);
      const bytes = readFileSync(join(repo, file));
      return new Response(new Uint8Array(change && file === FILE ? Buffer.concat([bytes, Buffer.from("\n")]) : bytes));
    }) as typeof fetch);
    try {
      return await loadData(() => {});
    } finally {
      vi.unstubAllGlobals();
    }
  };

  it("a change to it moves franchiseDataHash and not dataHash", async () => {
    expect(FRANCHISE_FILES.map(([, f]) => f)).toContain(FILE);
    expect([...FILES.map(([f]) => f), ...ALL_FILES]).not.toContain(FILE);
    const [a, b] = [await load(false), await load(true)];
    if (!a.franchise.ok || !b.franchise.ok) throw new Error("franchise data did not load");
    expect(b.dataHash).toBe(a.dataHash);
    expect(b.franchise.franchiseDataHash).not.toBe(a.franchise.franchiseDataHash);
  });
});
