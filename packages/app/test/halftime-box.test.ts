// Halftime's stats: asked for as the screen opens, not after it closes, and first-half plays only (the
// worker's step stops at the half, so its box score has nothing later in it).

import { beforeAll, describe, expect, it } from "vitest";
import { boxScore } from "@clipboard-football/sim";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { GameEvent } from "../src/engine/types";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, type FakeEl } from "./fake-dom";
import { prepared, scriptedAnswer } from "./support";

beforeAll(() => installBrowser());

const rules = prepared().data.engine.rules;
type Rec = Parameters<typeof boxScore>[0];
const halfEnd = (es: readonly GameEvent[]): number => es.findIndex((e) => e.t === "endPeriod" && e.period === rules.game.periodsPerHalf) + 1;

/** A game walked to the step that ends the half: its save before that step, the step, and the session. */
function toHalf(seed: number): { s: Session; out: FromWorker[]; before: Step; step: Step } {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human: "home" });
  let before = out.filter(isStep).at(-1) as Step;
  for (let i = 0; i < 400 && before.request !== null; i++) {
    s.handle({ t: "answer", answer: scriptedAnswer(before.request, seed) });
    const step = out.filter(isStep).at(-1) as Step;
    if (halfEnd(step.events) > 0) return { s, out, before, step };
    before = step;
  }
  throw new Error("no half");
}

describe("Halftime's box score", () => {
  it("is on the screen before you leave it, with first-half numbers only", async () => {
    for (const seed of [1, 2, 3]) {
      const { before, step } = toHalf(seed);
      const out: FromWorker[] = [];
      const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
      s.handle({ t: "resume", save: before.save as SaveData });
      const h = appHarness({ matchup: before.matchup, human: before.human });
      const asked: ToWorker[] = [];
      Object.assign(h.app, drawingStubs({ animated: [], said: [], now: () => h.app["game"] as unknown as GameNow, hold: () => null }), { client: { send: (m: ToWorker) => void asked.push(m) } });
      h.call("onWorker", out.filter(isStep).at(-1));
      await flush();
      s.handle({ t: "answer", answer: scriptedAnswer(before.request as NonNullable<Step["request"]>, seed) });
      h.call("onWorker", out.filter(isStep).at(-1));
      await flush();
      const top = (h.app["stack"] as unknown as { id: string }[]).at(-1);
      expect(top?.id).toBe("halftime");
      const shown = (h.app["game"] as unknown as { events: GameEvent[] }).events;
      const ask = asked.filter((m) => m.t === "box").at(-1);
      expect(ask, "asked as Halftime opens").toEqual({ t: "box", tag: { seed, events: shown.length } });
      s.handle(ask as ToWorker);
      h.call("onWorker", out.at(-1));
      expect(halfEnd(step.events), "nothing after the half").toBe(step.events.length);
      const want = boxScore({ events: shown, final: step.state } as unknown as Rec, rules);
      const box = (h.app["box"] as unknown as { box: typeof want }).box;
      expect(box).toEqual(want);
      const text = h.call<FakeEl[]>("halftimeBody").map((e) => e.textContent).join(" ");
      expect(text).not.toContain("Loading the box score");
      const yards = (t: "home" | "away"): number => want[t].rushYards + want[t].passYards - want[t].sackYards;
      expect(text).toContain(`Total yards${yards("away")}${yards("home")}`);
    }
  });
});
