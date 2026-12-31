// PR 89's review: a reload after the second half's kickoff was kicked, the box score opened between a call
// and its play, a card left open while Auto hands a call back, and a game left in the middle of a play.
// The App over a real worker Session; only the drawing is stubbed.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boxScore } from "@clipboard-football/sim";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { DecisionRequest, GameEvent, Team } from "../src/engine/types";
import { FocusTrail } from "../src/ui/overlay";
import { pendingPlay } from "../src/ui/pending";
import { find, flush, installBrowser, isStep, rig, type Rig, type Step } from "./auto-defense-support";
import { cardRow } from "./card-reader";
import type { FakeEl } from "./fake-dom";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000 });
beforeEach(() => {
  installBrowser();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

function worker(): (m: ToWorker) => FromWorker[] {
  let out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  return (m) => {
    out = [];
    s.handle(structuredClone(m));
    return out;
  };
}
const words = (els: readonly FakeEl[]): string => els.map((e) => e.textContent).join(" ");
const answer = (r: Rig, seed: number): void => void r.h.call("sendAnswer", r.game(), scriptedAnswer(r.game().request as DecisionRequest, seed));
/** Lets box score requests through to the worker too (the rig leaves them out); returns those asked. */
function withBoxes(r: Rig, save: SaveData): { asked: ToWorker[]; answer(): void } {
  const app = r.h.app as unknown as { client: { send(m: ToWorker): void } };
  const send = app.client.send;
  // A second worker that has taken every answer the App sent: its box score is the one the App's worker would give.
  const w = worker();
  w({ t: "resume", save });
  const asked: ToWorker[] = [];
  app.client = {
    send: (m) => {
      if (m.t === "box") return void asked.push(m);
      w(m);
      send(m);
    },
  };
  Object.assign(r.h.app, { cardTrail: new FocusTrail<"markCard", unknown>(), ranks: new Map() });
  return { asked, answer: () => asked.splice(0).forEach((m) => w(m).forEach((x) => r.h.call("onWorker", x))) };
}

describe("a reload between the half and the second half's first logged play", () => {
  it.each([[17, "away"], [51, "away"]] as const)("seed %i, %s: Halftime opens before the kick only", async (seed, human: Team) => {
    const w = worker();
    let step = w({ t: "newGame", leagueSeed: 2026, seed, human }).filter(isStep).at(-1) as Step;
    const log: GameEvent[] = [...step.events];
    const got: [string, string][] = [];
    const ended = (): boolean => {
      const e = log.at(-1);
      return e?.t === "endPeriod" && e.period === 2;
    };
    while (step.request !== null && (ended() || got.length === 0)) {
      if (ended()) got.push([step.request.kind, (await rig(step.save as SaveData, { defense: "played", autoAdvance: "off" })).top()]);
      step = w({ t: "answer", answer: scriptedAnswer(step.request, seed) }).filter(isStep).at(-1) as Step;
      log.push(...step.events);
    }
    expect(got[0]?.[1]).toBe("halftime");
    expect(got.length, "the kick waits on a decision").toBeGreaterThan(1);
    expect(got.slice(1).map((x) => x[1])).toEqual(got.slice(1).map(() => "game"));
  });
});

describe("the box score opened between a call and its play", () => {
  it("doesn't show the play before it is over, then shows it", async () => {
    const f = find("a scrimmage call", (s, i) => i > 30 && s.request?.kind === "offenseCall", (_g, i) => i);
    const r = await rig(f.save, { defense: "played", autoAdvance: "off" });
    const boxes = withBoxes(r, f.save);
    const team = (): string => words(r.h.call<FakeEl[]>("boxBody", "Team"));
    const want = (es: readonly GameEvent[]): string => {
      const b = boxScore({ events: es, final: { period: 2, score: { home: 0, away: 0 } } } as unknown as Parameters<typeof boxScore>[0], prepared().data.engine.rules);
      const rush = (t: Team): string => `${b[t].rushAttempts}-${b[t].rushYards}`;
      const pass = (t: Team): string => `${b[t].completions}-${b[t].passAttempts}, ${b[t].passYards}`;
      return `Rushing (att-yds)${rush("away")}${rush("home")}Passing (comp-att, yds)${pass("away")}${pass("home")}`;
    };
    const release = r.holdAnimation();
    // The call is out; the sheet opens before its step is back.
    answer(r, f.g.seed);
    r.h.call("openOverlay", { id: "box", tab: "Team" });
    expect(boxes.asked).toHaveLength(1);
    const before = r.game().events.length;
    await r.reply();
    boxes.answer();
    expect(r.game().events.length).toBeGreaterThan(before);
    expect((r.h.app as unknown as { animating: boolean }).animating).toBe(true);
    expect(team()).toContain("Shown after the play");
    expect(team()).not.toContain("Rushing");
    // Opened again during the play: nothing is asked, or it would come back with the play in it.
    r.h.call("back");
    r.h.call("openOverlay", { id: "box", tab: "Team" });
    expect(boxes.asked).toHaveLength(0);
    release();
    await flush();
    expect(boxes.asked).toHaveLength(1);
    expect(team()).toContain("Loading...");
    boxes.answer();
    expect(team()).toContain(want(r.game().events));
  });
});

const failing = () => find("a pending play Auto owns", (s) => s.request !== null && s.request.state !== null && s.request.state.possession !== s.request.team && ["scrimmage", "try"].includes(s.request.state.phase) && pendingPlay(s.request) !== null, undefined, 40);

describe("Auto hands a call back with a play to show first", () => {
  it("a card left open gets its game line", async () => {
    const f = failing();
    const seq = f.step.request?.seq;
    const r = await rig(f.save, { defense: "auto", autoAdvance: "off" }, (m) => (m.t === "autoAnswer" && m.seq === seq ? { t: "answerError", code: "autoFailed", message: "x" } : null));
    const boxes = withBoxes(r, f.save);
    if (r.game().menu !== null) {
      r.game().menu = null;
      answer(r, f.g.seed);
    }
    let release = (): void => undefined;
    const failed = (): boolean => (r.game() as unknown as { autoFailed?: number }).autoFailed === seq;
    for (let i = 0; i < 20 && !failed(); i++) {
      if (r.game().request?.seq === seq) release = r.holdAnimation();
      vi.advanceTimersByTime(400);
      await r.reply();
    }
    expect(failed()).toBe(true);
    const line = (): string => cardRow(r.h.call<FakeEl[]>("markCardContent"), "game");
    r.h.call("openMarkCard", r.game().matchup.home.pool.players[0]?.id);
    expect(line()).toBe("Shown after the play");
    release();
    await flush();
    expect(boxes.asked).toHaveLength(1);
    boxes.answer();
    expect(line()).not.toBe("");
    expect(line()).not.toBe("Loading...");
  });
});

describe("a game left in the middle of a play", () => {
  it("does nothing more once the play is dropped, and the next game starts", async () => {
    const f = find("a scrimmage call", (s, i) => i > 30 && s.request?.kind === "offenseCall", (_g, i) => i);
    const r = await rig(f.save, { defense: "played", autoAdvance: "off" });
    const release = r.holdAnimation();
    answer(r, f.g.seed);
    await r.reply();
    const g = r.game() as unknown as { request: DecisionRequest | null };
    const [seq, said] = [g.request?.seq, r.said.length];
    r.h.call("act", { id: "pause" }, { key: "7", label: "", on: true, action: "quit" });
    const [stack, after] = [r.h.app["stack"], r.said.length];
    // The animator ends a stopped play at once.
    release();
    await flush();
    expect(r.h.app["game"]).toBeNull();
    expect(r.h.app["stack"]).toBe(stack);
    expect(g.request?.seq).toBe(seq);
    expect(after).toBe(said + 1);
    expect(r.said).toHaveLength(after);
    (r.h.app as unknown as { client: { send(m: ToWorker): void } }).client.send({ t: "resume", save: f.save });
    await r.reply();
    expect(r.top()).toBe("game");
    expect(r.game().menu).not.toBeNull();
  });
});

describe("a box score request the worker never answers", () => {
  it("is asked again once per step at most, never by a render, a stale reply or on its own", async () => {
    const f = find("a scrimmage call", (s, i) => i > 30 && s.request?.kind === "offenseCall", (_g, i) => i);
    const r = await rig(f.save, { defense: "played", autoAdvance: "off" });
    const boxes = withBoxes(r, f.save);
    r.h.call("openOverlay", { id: "box", tab: "Team" });
    expect(boxes.asked).toHaveLength(1);
    for (let step = 1; step <= 4; step++) {
      const old = boxes.asked.at(-1) as Extract<ToWorker, { t: "box" }>;
      answer(r, f.g.seed);
      await r.reply();
      expect(boxes.asked).toHaveLength(step + 1);
      // The last request's answer, late: older than the game by now, so the screen still waits and asks nothing.
      const b = boxScore({ events: [], final: { period: 2, score: { home: 0, away: 0 } } } as unknown as Parameters<typeof boxScore>[0], prepared().data.engine.rules);
      r.h.call("onWorker", { t: "box", box: b, players: { players: {} }, tag: { seed: old.tag?.seed, events: (old.tag?.events ?? 0) - 1 } });
      for (let i = 0; i < 5; i++) r.h.call("render");
      vi.advanceTimersByTime(60_000);
      await flush();
      expect(words(r.h.call<FakeEl[]>("boxBody", "Team"))).toContain("Loading...");
      expect(boxes.asked).toHaveLength(step + 1);
    }
  });
});
