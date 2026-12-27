// Defense on Auto in a franchise game (docs/specs/m2-auto-defense.md, AD16): the drive summary after
// their punt (AD10), taking over during the wait (AD13), and a reload in the middle of a run that
// resumes at the same request. The App over a real FranchiseSession on a fake clock. Quick play's half
// of AD16's AD10 and AD13 is in auto-defense-run and auto-defense-switch.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import type { Drive } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { answerByKeys, drawingStubs, find, flush, installBrowser, other, playsOf, rig, specOwns, specSummary, summaryOf, type GameNow, type Rig } from "./auto-defense-support";
import { appHarness, type AppHarness } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const prep = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
beforeAll(() => {
  installBrowser();
  vi.useFakeTimers();
});
afterAll(() => void vi.useRealTimers());

type UserGame = Extract<FranchiseReply, { op: "userGame" }>;

/** A FranchiseSession at a save, or a new franchise with its draft done. */
function worker(save: FranchiseState | null): { ask(req: FranchiseRequest): FranchiseReply; fs: FranchiseSession } {
  const out: FromWorker[] = [];
  const fs = new FranchiseSession(prep, (m) => out.push(structuredClone(m)));
  const ask = (req: FranchiseRequest): FranchiseReply => {
    fs.handle(structuredClone(req));
    const m = out.at(-1);
    if (m?.t !== "franchise") throw new Error(`${req.op}: no reply`);
    return m.res;
  };
  if (save !== null) ask({ op: "load", save });
  else {
    const teams = ask({ op: "teams", seed: 2026 });
    if (teams.op !== "teams") throw new Error(teams.op);
    ask({ op: "create", seed: 2026, userTeam: teams.teams[5]?.id as string, draftSlot: 6, standouts: true, closeCalls: true });
    ask({ op: "setAutoDraft", on: true });
    ask({ op: "runDraft", through: "end" });
  }
  return { ask, fs };
}
const userGame = (r: FranchiseReply): UserGame => {
  if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 200));
  return r;
};

interface FrRig {
  readonly h: AppHarness;
  readonly sent: FranchiseRequest[];
  game(): GameNow & { franchise?: string };
  reply(): Promise<void>;
  key(k: string): void;
}

/** The App in the franchise's user game, started or resumed the way the hub does (startUserGame's reply through the App's own route). */
async function open(save: FranchiseState): Promise<FrRig> {
  const g = simGame(1, "away");
  const h = appHarness({ matchup: g.matchup, human: g.human, settings: { defense: "auto" } });
  const w = worker(save);
  const id = w.ask({ op: "seasonView" });
  if (id.op !== "season") throw new Error(id.op);
  const sent: FranchiseRequest[] = [];
  let held: Extract<ToWorker, { t: "franchise" }>[] = [];
  const now = (): GameNow => h.app["game"] as unknown as GameNow;
  Object.assign(h.app, drawingStubs({ animated: [], said: [], now, hold: () => null }), {
    client: {
      send: (m: ToWorker) => {
        if (m.t !== "franchise") return;
        if (m.req.op === "answerUserGame" || m.req.op === "autoAnswerUserGame") sent.push(m.req);
        held.push(m);
      },
    },
  });
  const matchup = { ...g.matchup, seed: -1 };
  const fr = (h.app as unknown as { fr: Record<string, unknown> }).fr;
  fr["season"] = { play: { game: { id: id.view.userGame?.gameId }, human: id.view.userGame?.side, resume: true, result: null, matchup }, view: id.view, week: null };
  fr["record"] = { writtenAt: "", save };
  const reply = async (): Promise<void> => {
    const ms = held;
    held = [];
    for (const m of ms) h.call("onWorker", { t: "franchise", ...(m.id === undefined ? {} : { id: m.id }), res: w.ask(m.req) });
    await flush();
  };
  (h.app as unknown as { frSend(r: FranchiseRequest, i: string): void }).frSend({ op: "startUserGame" }, "gameStart");
  await reply();
  return { h, sent, reply, game: now, key: (k) => h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }) };
}

/** The franchise at the first defense call of a drive of theirs that ends in a punt, all on Auto; and that drive. */
function beforePunt(): { save: FranchiseState; mid: FranchiseState; midReq: DecisionRequest; drive: Drive; human: "home" | "away"; log: unknown } {
  const w = worker(null);
  let cur = userGame(w.ask({ op: "startUserGame" }));
  let start: FranchiseState | null = null;
  let mid: { save: FranchiseState; req: DecisionRequest } | null = null;
  let n = 0;
  for (let i = 0; i < 1500 && cur.request !== null; i++) {
    const req = cur.request;
    const mine = !specOwns(req);
    const save = structuredClone(w.fs.current) as FranchiseState;
    if (mine) {
      start = null;
      mid = null;
      n = 0;
    } else if (start === null) start = req.kind === "defenseCall" ? save : null;
    else if (++n >= 2 && mid === null && req.kind === "defenseCall") mid = { save, req };
    cur = userGame(w.ask(mine ? { op: "answerUserGame", answer: scriptedAnswer(req, 5) } : { op: "autoAnswerUserGame", seq: req.seq }));
    if (!mine && start !== null && mid !== null && cur.endedDrive?.result === "punt" && cur.request?.kind === "offenseCall")
      return { save: start, mid: mid.save, midReq: mid.req, drive: cur.endedDrive, human: cur.human, log: w.fs.current?.userGameInProgress?.log };
  }
  throw new Error("no punt in the user's game");
}

describe("AD16: a franchise game on Auto", () => {
  let p: ReturnType<typeof beforePunt>;
  beforeAll(() => {
    p = beforePunt();
  });
  const run = async (r: FrRig): Promise<void> => {
    for (let i = 0; i < 100 && r.game().menu === null; i++) {
      vi.advanceTimersByTime(400);
      await r.reply();
    }
  };

  it("AD10 there: after their punt his calling screen's summary is that drive's, and his answer clears it", async () => {
    const r = await open(p.save);
    expect(r.game().franchise).toBeDefined();
    vi.advanceTimersByTime(399);
    expect(r.sent).toEqual([]);
    await run(r);
    expect(r.game().request?.kind).toBe("offenseCall");
    expect(r.sent.every((m) => m.op === "autoAnswerUserGame")).toBe(true);
    expect(p.drive.team).toBe(other(p.human));
    expect(summaryOf(r.h)).toBe(`${r.game().matchup[other(p.human)].nickname} drive|${specSummary(p.drive)}`);
    expect(playsOf(r.game().events).at(-1)?.play.kind).toBe("punt");
    await answerByKeys(r as unknown as Rig);
    expect(r.sent.at(-1)?.op).toBe("answerUserGame");
  });

  it("AD13 there: A during the wait sends nothing and shows that request", async () => {
    const r = await open(p.save);
    const seq = r.game().request?.seq;
    vi.advanceTimersByTime(300);
    r.key("a");
    vi.advanceTimersByTime(30_000);
    await r.reply();
    expect(r.sent).toEqual([]);
    expect(r.game().request?.seq).toBe(seq);
    expect(r.game().menu).not.toBeNull();
  });

  it("a reload mid-run resumes at the same request, goes on after the wait, and ends in the same drive", async () => {
    const r = await open(p.mid);
    expect(r.game().request).toEqual(p.midReq);
    vi.advanceTimersByTime(399);
    expect(r.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(r.sent).toEqual([{ op: "autoAnswerUserGame", seq: p.midReq.seq }]);
    await run(r);
    expect(summaryOf(r.h)).toContain(specSummary(p.drive));
  });
});

describe("AD16: quick play's reload mid-run", () => {
  it("the save written in a run resumes at the request the run had reached", async () => {
    const f = find("three Auto answers in a row", (_s, i, g) => g.auto[i] === true && g.auto[i - 1] === true && g.steps[i - 1]?.request?.kind === "defenseCall" && g.steps[i - 2]?.request?.kind === "defenseCall", (_g, i) => i - 2);
    const r = await rig(f.save, { defense: "auto" });
    vi.advanceTimersByTime(400);
    await r.reply();
    const saved = structuredClone((r.h.app["game"] as unknown as { save: Parameters<typeof rig>[0] }).save);
    const req = r.game().request;
    const again = await rig(saved, { defense: "auto" });
    expect(again.game().request).toEqual(req);
    vi.advanceTimersByTime(399);
    expect(again.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(again.sent).toEqual([{ t: "autoAnswer", seq: req?.seq }]);
  });
});
