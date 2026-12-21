// M3 win probability through the worker Session with the shipped model loaded (data/game/wp.json):
// the series is pushed exactly once, right after the final step and never mid-game, for this game,
// ending on the final score; and a failure while building it never fails the game (spec WP18): the
// push says `noSeries` and the final step still arrives.

import { describe, expect, it } from "vitest";
import { loadWpModel } from "../../../scripts/game/wp-data";
import { loadGameData } from "../../../scripts/game/data";
import type { WpModel } from "@clipboard-football/shared";
import type { FromWorker } from "../src/engine/protocol";
import { Session, prepare, type Prepared } from "../src/engine/session";
import { scriptedAnswer } from "./support";

const data = loadGameData();
const model = loadWpModel();

function play(p: Prepared, seed: number): FromWorker[] {
  const sent: FromWorker[] = [];
  const session = new Session(p, (m) => sent.push(structuredClone(m)));
  session.handle({ t: "newGame", leagueSeed: 2026, seed, human: "home" });
  for (let guard = 0; guard < 5000; guard++) {
    const last = [...sent].reverse().find((m) => m.t === "step");
    if (last?.t !== "step") throw new Error("no step");
    if (last.request === null) break;
    session.handle({ t: "answer", answer: scriptedAnswer(last.request) });
  }
  return sent;
}

describe("the quick game's win probability push, with the shipped model", () => {
  const sent = play(prepare(data, "d", "c", {}, model), 41);

  it("comes exactly once, right after the step whose state is final, and never before it", () => {
    const at = sent.flatMap((m, i) => (m.t === "winProbability" ? [i] : []));
    expect(at).toHaveLength(1);
    const i = at[0] as number;
    expect(i).toBe(sent.length - 1);
    const before = sent[i - 1];
    expect(before?.t).toBe("step");
    if (before?.t === "step") expect(before.state?.phase).toBe("final");
    for (const m of sent.slice(0, i - 1)) if (m.t === "step") expect(m.state?.phase).not.toBe("final");
  });

  it("is a full series for this game: its seed, a start point, a terminal last point that matches the final score", () => {
    const m = sent.at(-1);
    if (m?.t !== "winProbability") throw new Error("no push");
    expect(m.seed).toBe(41);
    const r = m.reply;
    if ("unavailable" in r) throw new Error(`unavailable: ${r.unavailable}`);
    expect(r.seed).toBe(41);
    expect(r.points[0]?.kind).toBe("start");
    const step = sent.at(-2);
    if (step?.t !== "step" || step.state === null) throw new Error("no final step");
    const last = r.points.at(-1);
    expect(last?.score).toEqual(step.state.score);
    const { home, away } = step.state.score;
    expect(last?.wp).toBe(home > away ? 1000 : away > home ? 0 : 500);
  });
});

describe("a failure building the series never fails the game (WP18)", () => {
  it("a model that makes the builder throw: the final step arrives, then `noSeries`, and no simError", () => {
    // A feature the evaluator doesn't know makes wpLogit read an undefined function and throw.
    const broken = { ...model, features: ["noSuchFeature"], coefficients: [1] } as unknown as WpModel;
    const sent = play(prepare(data, "d", "c", {}, broken), 41);
    expect(sent.some((m) => m.t === "simError")).toBe(false);
    const last = sent.at(-1);
    expect(last).toEqual({ t: "winProbability", seed: 41, reply: { unavailable: "noSeries" } });
    const step = sent.at(-2);
    expect(step?.t === "step" && step.state?.phase).toBe("final");
  });

  it("without a model: the push says `noModel`", () => {
    const sent = play(prepare(data, "d", "c", {}, null), 41);
    expect(sent.at(-1)).toEqual({ t: "winProbability", seed: 41, reply: { unavailable: "noModel" } });
  });
});
