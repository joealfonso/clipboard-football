// Sim ahead in a franchise game (docs/specs/m3-sim-through-and-speed.md, milestone C; C2 and C6 there):
// a stretch's answers go through the same session call as his own, so rotation, injuries, the depth
// order and the week's training are the ones he would play with. The first half drives the worker
// alone; the second the App over it.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionAnswer, DecisionRequest } from "../src/engine/types";
import { drawingStubs, flush, installBrowser, type GameNow } from "./auto-defense-support";
import { appHarness } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const prep = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const ME = "T05";
type Reply<K extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: K }>;

class Page {
  private last: FranchiseReply | null = null;
  readonly fs = new FranchiseSession(prep, (m: FromWorker) => void (m.t === "franchise" && (this.last = structuredClone(m.res))));
  constructor(save?: FranchiseState) {
    if (save !== undefined) this.want({ op: "load", save: structuredClone(save) }, "opened");
  }
  ask(r: FranchiseRequest): FranchiseReply {
    this.fs.handle(structuredClone(r));
    return this.last as FranchiseReply;
  }
  want<K extends FranchiseReply["op"]>(r: FranchiseRequest, op: K): Reply<K> {
    const a = this.ask(r);
    if (a.op !== op) throw new Error(`${r.op}: ${JSON.stringify(a).slice(0, 300)}`);
    return a as Reply<K>;
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
}

/** Week 5 of a franchise with every roster switch on, a player in training with this week's drill chosen, and a depth order of his own. */
let week5: FranchiseState;
let guy: string;
beforeAll(() => {
  const p = new Page();
  p.ask({ op: "create", seed: 2026, userTeam: ME, draftSlot: 6, standouts: true, closeCalls: true });
  p.ask({ op: "setAutoDraft", on: true });
  p.ask({ op: "runDraft", through: "end" });
  const v = p.want({ op: "trainingView" }, "training").view;
  guy = v.candidates.find((c) => c.position === "WR" || c.position === "RB")?.playerId as string;
  p.want({ op: "setProject", playerId: guy }, "training");
  p.want({ op: "simTo", week: 5 }, "sim");
  const team = p.want({ op: "teamSummary", teamId: ME }, "teamSummary");
  p.want({ op: "moveUpDepth", position: "TE", playerId: team.summary.positions.TE.players[1]?.id as string }, "depth");
  const rating = p.want({ op: "trainingView" }, "training").view.project?.choices[1]?.rating as string;
  p.want({ op: "trainProject", rating }, "training");
  week5 = structuredClone(p.state);
});

/** The user's game to its end; `next` answers each request. Every reply's events and injuries, the last reply, and the answers in the save's log. */
function play(p: Page, next: (r: Reply<"userGame">) => FranchiseRequest) {
  let r = p.want({ op: "startUserGame" }, "userGame");
  const replies = [r];
  let log: readonly DecisionAnswer[] = [];
  while (r.request !== null) {
    r = p.want(next(r), "userGame");
    replies.push(r);
    log = p.state.userGameInProgress?.log ?? log;
  }
  return { events: replies.flatMap((x) => x.events), injuries: replies.flatMap((x) => x.injuries ?? []), result: r.result, log };
}
/** The coach's answer to any request but the opening toss (or the other team's), which is always his. */
const TOSS = { toss: "defer" } as Record<string, string>;
const stretch = (r: Reply<"userGame">): FranchiseRequest => {
  const req = r.request as DecisionRequest;
  return req.state === null ? { op: "answerUserGame", answer: { seq: req.seq, path: [TOSS[req.kind] ?? "continue"] } } : { op: "autoAnswerUserGame", seq: req.seq, stretch: true };
};

describe("the worker", () => {
  it("a simmed game is the game he would have played with the same answers: plays, injuries, result, stats and training", () => {
    expect(week5.settings.roster).toEqual({ depth: true, rotation: true, injuries: true });
    const simmed = new Page(week5);
    // The last answer isn't in the save (the game is over by then), so it is worked out from the requests.
    const seqs: number[] = [];
    const a = play(simmed, (r) => (seqs.push(r.request?.seq as number), stretch(r)));
    expect(a.log.length).toBeGreaterThan(60);
    const played = new Page(week5);
    let i = 0;
    const b = play(played, (r) => {
      const answer = a.log[i++];
      // Past the log only the last request is left, and it was the same one.
      if (answer === undefined) {
        expect(r.request?.seq).toBe(seqs.at(-1));
        return stretch(r);
      }
      return { op: "answerUserGame", answer };
    });
    expect(i - a.log.length).toBeLessThanOrEqual(1);
    expect(b.events).toEqual(a.events);
    expect(b.injuries).toEqual(a.injuries);
    expect(b.result).toEqual(a.result);
    expect(played.state).toEqual(simmed.state);
    // It is a game with M5 in it: someone is hurt or back, men rotate, and his man has the week's session and a stat line.
    expect(a.injuries.length).toBeGreaterThan(0);
    expect(simmed.state.training?.log.some((x) => x.playerId === guy && x.week === 5)).toBe(true);
    expect((simmed.state.training?.lines.length ?? 0)).toBeGreaterThan(week5.training?.lines.length ?? 0);
  });

  it("taking over halfway and loading the save gives the same game again", () => {
    const whole = play(new Page(week5), stretch);
    const p = new Page(week5);
    let r = p.want({ op: "startUserGame" }, "userGame");
    const events = [...r.events];
    for (let i = 0; i < 50; i++) {
      r = p.want(stretch(r), "userGame");
      events.push(...r.events);
    }
    const q = new Page(p.state);
    const rest = play(q, stretch);
    // A resumed game sends its events from kickoff.
    expect(rest.events.slice(0, events.length)).toEqual(events);
    expect(rest.events).toEqual(whole.events);
    expect(rest.result).toEqual(whole.result);
  });
});

describe("the App", () => {
  beforeAll(() => {
    installBrowser();
    vi.useFakeTimers();
  });
  afterAll(() => void vi.useRealTimers());

  it("End of the half stops at Halftime, End of the game ends on Final with the worker's own game, and the injuries are said with the summary", async () => {
    const want = play(new Page(week5), stretch);
    const g = simGame(1, "away");
    const h = appHarness({ matchup: g.matchup, human: g.human, settings: { defense: "played" } });
    const w = new Page(week5);
    const view = w.want({ op: "seasonView" }, "season").view;
    const sent: FranchiseRequest[] = [];
    const said: string[] = [];
    let held: Extract<ToWorker, { t: "franchise" }>[] = [];
    const now = (): GameNow => h.app["game"] as unknown as GameNow;
    Object.assign(h.app, drawingStubs({ animated: [], said, now, hold: () => null }), {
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
    fr["season"] = { play: { game: { id: view.userGame?.gameId }, human: view.userGame?.side, resume: true, result: null, matchup }, view, week: null };
    fr["record"] = { writtenAt: "", save: structuredClone(week5) };
    const reply = async (): Promise<void> => {
      const ms = held;
      held = [];
      for (const m of ms) h.call("onWorker", { t: "franchise", ...(m.id === undefined ? {} : { id: m.id }), res: w.ask(m.req) });
      await flush();
    };
    const key = (k: string): void => void h.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    const top = (): string | undefined => (h.app["stack"] as unknown as { id: string }[]).at(-1)?.id;
    (h.app as unknown as { frSend(r: FranchiseRequest, i: string): void }).frSend({ op: "startUserGame" }, "gameStart");
    await reply();
    // The opening toss is always his.
    expect(now().request?.seq).toBe(1);
    (h.app as unknown as { sendAnswer(g: unknown, a: unknown): void }).sendAnswer(now(), want.log[0]);
    await reply();
    sent.length = 0;
    const simAhead = async (row: string): Promise<void> => {
      h.call("simAhead", row);
      for (let i = 0; i < 600 && top() === "game" && now().menu === null; i++) {
        vi.advanceTimersByTime(50);
        await reply();
      }
    };
    await simAhead("half");
    expect(top()).toBe("halftime");
    key("1");
    await flush();
    said.length = 0;
    await simAhead("quarter");
    expect(now().menu).not.toBeNull();
    const hurt = h.call<string>("saidHurt", now(), (now() as unknown as { hurt?: unknown[] }).hurt ?? []);
    const { label, text } = (now() as unknown as { simmed: { label: string; text: string } }).simmed;
    expect(said).toEqual([[`${label}: ${text}`, hurt].filter((t) => t !== "").join(" ")]);
    await simAhead("game");
    await reply();
    expect(top()).toBe("end");
    expect(sent.every((r) => r.op === "autoAnswerUserGame" && r.stretch === true)).toBe(true);
    expect(now().events).toEqual(want.events);
  });
});
