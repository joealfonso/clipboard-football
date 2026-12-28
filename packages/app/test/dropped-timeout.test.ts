// A timeout called with the clock running is dropped, uncharged, when the run-off before it reaches the
// two-minute warning or the end of the 1st or 3rd quarter. The offense is then asked again in the same dead
// ball, and a second timeout there used to throw in the sim and leave the save stuck (review of
// milestone B, docs/specs/m3-sim-through-and-speed.md). engine/deadBall.ts turns the option off.

import { describe, expect, it, vi } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { Session } from "../src/engine/session";
import type { DecisionRequest } from "../src/engine/types";
import { reasonText } from "../src/ui/text";
import { answerByKeys, installBrowser, isStep, rig, type Step } from "./auto-defense-support";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const timeoutOf = (r: DecisionRequest | null) => r?.screens[0]?.options.find((o) => o.id === "timeout");
const OFF = { id: "timeout", legal: false, reason: "timeoutTaken" };
const about = (r: DecisionRequest): string => `Q${r.state?.period} ${r.state?.clock} ${r.events.map((e) => e.t).join(" ")}`;
/** His call with the clock running and a timeout to use, where the run-off before it could reach a stoppage. */
const nearStoppage = (r: DecisionRequest): boolean => {
  const s = r.state;
  if (r.kind !== "offenseCall" || s === null || !s.clockRunning || timeoutOf(r)?.legal !== true) return false;
  return s.period % 2 === 1 ? s.clock <= 30 : s.clock > 120 && s.clock <= 150;
};
/** The dead ball goes on with no timeout charged. */
const dropped = (r: DecisionRequest | null): boolean => r?.kind === "offenseCall" && r.events.length > 0 && r.events.every((e) => e.t !== "timeout");

/** A worker driven by hand: `last` is its last message, win probability aside. */
function quick() {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  const last = (): FromWorker => out.filter((m) => m.t !== "winProbability").at(-1) as FromWorker;
  const step = (): Step => {
    const m = last();
    if (!isStep(m)) throw new Error(JSON.stringify(m).slice(0, 200));
    return m;
  };
  const answer = (path: string[]): void => s.handle({ t: "answer", answer: { seq: step().request?.seq ?? 0, path } });
  const coach = (): void => s.handle({ t: "autoAnswer", seq: step().request?.seq ?? 0, stretch: true });
  const auto = (): void => s.handle({ t: "autoAnswer", seq: step().request?.seq ?? 0 });
  return { s, last, step, answer, coach, auto };
}

/** Seed 90, league 2026, his team at home: the coach's timeout on request 126 is dropped at the end of the 3rd quarter. */
function seed90() {
  const q = quick();
  q.s.handle({ t: "newGame", leagueSeed: 2026, seed: 90, human: "home" });
  const toss = q.step().request as DecisionRequest;
  q.answer([toss.kind === "toss" ? "defer" : "continue"]);
  while ((q.step().request?.seq ?? 0) < 127) q.coach();
  return q;
}

describe("the coach, seed 90", () => {
  it("the dropped timeout isn't asked for again, and the game plays to Final", () => {
    const q = seed90();
    expect(q.step().save.log.at(-1)).toEqual({ seq: 126, path: ["timeout"] });
    expect(dropped(q.step().request)).toBe(true);
    while (q.step().request !== null) q.coach();
    expect(q.step().state?.phase).toBe("final");
  });

  it("a save already stuck there loads with the option off and carries on", () => {
    const { save } = seed90().step();
    const q = quick();
    q.s.handle({ t: "resume", save });
    expect(q.step().request?.seq).toBe(127);
    expect(timeoutOf(q.step().request)).toEqual(OFF);
    q.coach();
    expect(q.step().request?.seq).toBeGreaterThan(127);
  });
});

/** The scripted player calls timeout wherever a stoppage is close; the first save of each kind of stoppage that drops one. */
function playerDrops(): Map<string, Step> {
  const found = new Map<string, Step>();
  for (let seed = 1; seed <= 80 && found.size < 2; seed++) {
    const q = quick();
    q.s.handle({ t: "newGame", leagueSeed: 2026, seed, human: "home" });
    while (q.step().request !== null) {
      const req = q.step().request as DecisionRequest;
      if (!nearStoppage(req)) q.answer([...scriptedAnswer(req, seed).path]);
      else {
        q.answer(["timeout"]);
        const next = q.step();
        const stop = next.request?.events.find((e) => e.t === "endPeriod" || e.t === "twoMinuteWarning")?.t;
        if (dropped(next.request) && stop !== undefined && !found.has(stop)) found.set(stop, next);
      }
    }
  }
  return found;
}

describe("the player's own timeout, quick play", () => {
  const drops = playerDrops();

  it("both stoppages that drop one were found", () => {
    expect([...drops.keys()].sort()).toEqual(["endPeriod", "twoMinuteWarning"]);
  });

  it("the next request shows Timeout off with its reason, and a second one is refused as any option that is off", () => {
    for (const step of drops.values()) {
      const req = step.request as DecisionRequest;
      expect(timeoutOf(req), about(req)).toEqual(OFF);
      expect(reasonText("timeoutTaken")).toBe("one timeout per dead ball");
      const q = quick();
      q.s.handle({ t: "resume", save: step.save });
      expect(q.step().request).toEqual(req);
      q.answer(["timeout"]);
      expect(q.last()).toMatchObject({ t: "answerError", code: "illegalOption" });
      // Still off after a tempo change in the same dead ball, and the game goes on.
      const seq = req.seq;
      q.s.handle({ t: "answer", answer: { seq, path: ["clock", "hurryUp"] } });
      expect(timeoutOf(q.step().request)).toEqual(OFF);
      q.answer([...scriptedAnswer(q.step().request as DecisionRequest).path]);
      expect(q.step().request?.seq).toBeGreaterThan(seq + 1);
    }
  });

  it("a later dead ball's timeout is still taken and charged", () => {
    for (const step of drops.values()) {
      const q = quick();
      q.s.handle({ t: "resume", save: step.save });
      let charged = false;
      while (!charged && q.step().request !== null) {
        const req = q.step().request as DecisionRequest;
        if (req.seq !== step.request?.seq && req.kind === "offenseCall" && !nearStoppage(req) && timeoutOf(req)?.legal === true) {
          const left = req.state?.timeouts.home as number;
          q.answer(["timeout"]);
          const next = q.step().request as DecisionRequest;
          expect(next.events.some((e) => e.t === "timeout")).toBe(true);
          expect(next.state?.timeouts.home).toBe(left - 1);
          expect(timeoutOf(next)).toMatchObject({ legal: false });
          charged = true;
        } else q.answer([...scriptedAnswer(req, 5).path]);
      }
      expect(charged).toBe(true);
    }
  });

  it("in the App: T a second time sends nothing, and the call still goes in", async () => {
    installBrowser();
    const step = [...drops.values()][0] as Step;
    const r = await rig(step.save as Parameters<typeof rig>[0], { defense: "played" });
    r.key("t");
    await r.reply();
    expect(r.sent).toEqual([]);
    expect(r.top()).toBe("game");
    await answerByKeys(r);
    expect(r.sent).toHaveLength(1);
  });
});

describe("Auto defense", () => {
  it("never calls a timeout, his own on defense included, so it can't ask for a second", () => {
    const q = quick();
    q.s.handle({ t: "newGame", leagueSeed: 2026, seed: 3, human: "home" });
    let after = 0;
    while (q.step().request !== null) {
      const req = q.step().request as DecisionRequest;
      if (req.kind !== "defenseCall") {
        q.answer([...scriptedAnswer(req, 3).path]);
        continue;
      }
      if (timeoutOf(req)?.legal === true) {
        q.answer(["timeout"]);
        expect(timeoutOf(q.step().request)?.legal).toBe(false);
        after++;
      }
      q.auto();
      expect(q.step().save.log.at(-1)?.path).not.toContain("timeout");
    }
    expect(after).toBeGreaterThan(3);
  });
});

describe("a franchise game", () => {
  it("the option is off, a second timeout is refused, and a stuck save carries on", () => {
    const data = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
    const open = () => {
      const out: FromWorker[] = [];
      const fs = new FranchiseSession(data, (m) => out.push(structuredClone(m)));
      const last = (): FranchiseReply => (out.filter((m) => m.t === "franchise").at(-1) as Extract<FromWorker, { t: "franchise" }>).res;
      const req = (): DecisionRequest | null => {
        const r = last();
        if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 200));
        return r.request;
      };
      const send = (r: FranchiseRequest): void => fs.handle(r);
      const answer = (path: string[]): void => send({ op: "answerUserGame", answer: { seq: req()?.seq ?? 0, path } });
      return { fs, last, req, send, answer };
    };
    const a = open();
    a.send({ op: "teams", seed: 7 });
    const teams = a.last();
    if (teams.op !== "teams") throw new Error(teams.op);
    a.send({ op: "create", seed: 7, userTeam: teams.teams[0]?.id as string, draftSlot: 1, standouts: true, closeCalls: true });
    a.send({ op: "setAutoDraft", on: true });
    a.send({ op: "runDraft", through: "end" });
    // The same kickoff each time, other calls: one of them drops a timeout.
    let salt = 0;
    for (; salt < 40; salt++) {
      a.send({ op: "startUserGame" });
      while (a.req() !== null && !dropped(a.req()) && (a.req()?.state?.period ?? 1) < 4) a.answer(nearStoppage(a.req() as DecisionRequest) ? ["timeout"] : [...scriptedAnswer(a.req() as DecisionRequest, salt).path]);
      if (dropped(a.req())) break;
      a.send({ op: "abandonUserGame" });
    }
    const stuck = a.req() as DecisionRequest;
    expect(dropped(stuck), `after ${salt} tries`).toBe(true);
    expect(timeoutOf(stuck)).toEqual(OFF);
    a.answer(["timeout"]);
    expect(a.last()).toMatchObject({ op: "answerError", code: "illegalOption" });
    const b = open();
    b.send({ op: "load", save: structuredClone(a.fs.current) });
    b.send({ op: "startUserGame" });
    expect(b.req()).toEqual(stuck);
    b.send({ op: "autoAnswerUserGame", seq: stuck.seq, stretch: true });
    expect(b.req()?.seq).toBeGreaterThan(stuck.seq);
    // And by his own answer.
    const c = open();
    c.send({ op: "load", save: structuredClone(a.fs.current) });
    c.send({ op: "startUserGame" });
    expect(c.req()).toEqual(stuck);
    c.answer([...scriptedAnswer(stuck).path]);
    expect(c.req()?.seq).toBeGreaterThan(stuck.seq);
  });
});
