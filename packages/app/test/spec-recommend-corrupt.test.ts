// Milestone F with bad advice data (docs/specs/m3-recommendations.md): the game still loads and plays
// exactly as it would have, `recommend` answers null, and no error reaches the UI. Each case starts the
// real worker module afresh with one data file replaced.

/// <reference lib="dom" />

import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecommendFiles } from "../src/engine/advice";
import { RECOMMEND_FILES, STAFF_FILES, loadData } from "../src/engine/data";
import { prepareFranchise, FranchiseSession } from "../src/engine/franchise";
import { isFromWorker } from "../src/engine/messages";
import { Session, prepare } from "../src/engine/session";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { openFranchise, repoFetch, type TestWorker } from "./worker-harness";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Send = (m: ToWorker) => FromWorker[];

/** A quick game to the end, asking for advice before every answer. Returns every message but the advice. */
function game(send: Send): { others: FromWorker[]; advice: unknown[] } {
  const others: FromWorker[] = [];
  const advice: unknown[] = [];
  let sent = send({ t: "newGame", leagueSeed: 2026, seed: 71, human: "home" });
  for (;;) {
    others.push(...sent);
    const step = sent.find((m) => m.t === "step");
    if (step?.t !== "step") throw new Error(JSON.stringify(sent).slice(0, 300));
    if (step.request === null) return { others, advice };
    const replies = send({ t: "recommend", seq: step.request.seq });
    expect(replies).toHaveLength(1);
    const [m] = replies;
    if (m?.t !== "recommendation" || m.seq !== step.request.seq) throw new Error(JSON.stringify(replies).slice(0, 300));
    advice.push(m.recommendation);
    sent = send({ t: "answer", answer: scriptedAnswer(step.request, 71) });
  }
}

async function workerWith(patch: Readonly<Record<string, string>>): Promise<{ send: Send; loading: FromWorker[] }> {
  vi.resetModules();
  const posted: FromWorker[] = [];
  const scope: { postMessage(m: FromWorker): void; onmessage: ((e: { data: unknown }) => void) | null } = { postMessage: (m) => void posted.push(structuredClone(m)), onmessage: null };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("__SIM_CODE_HASH__", "c".repeat(64));
  vi.stubGlobal("fetch", repoFetch(patch));
  await import("../src/engine/worker");
  scope.onmessage?.({ data: { t: "init" } });
  await vi.waitUntil(() => posted.some((m) => m.t === "ready" || m.t === "dataError"), { timeout: 60_000 });
  const loading = posted.splice(0);
  return {
    loading,
    send(m) {
      scope.onmessage?.({ data: structuredClone(m) });
      const out = posted.splice(0);
      for (const x of out) if (!isFromWorker(x)) throw new Error(`the UI would refuse ${JSON.stringify(x).slice(0, 300)}`);
      return out;
    },
  };
}

/** What a game looks like with the coordinators taken out. */
const stripped = (messages: FromWorker[]): string => JSON.stringify(messages, (k, v: unknown) => (k === "staff" ? undefined : v));

describe("a broken advice file in the real worker", () => {
  let healthy: string | null = null;
  const healthyGame = async (): Promise<string> => {
    if (healthy === null) {
      const w = await workerWith({});
      const g = game(w.send);
      expect(g.advice.filter((a) => a !== null).length).toBeGreaterThan(50);
      healthy = stripped(g.others);
    }
    return healthy;
  };

  const [config, reasons] = [RECOMMEND_FILES.config[0], RECOMMEND_FILES.reasons[0]];
  it.each([
    ["not JSON", config, "{"],
    ["null", config, "null"],
    ["an unknown field", reasons, '{"schemaVersion":1,"designed":true,"note":"x","more":1}'],
  ])("%s in %s: the same game, null advice, no error", async (_, file, text) => {
    const want = await healthyGame();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const w = await workerWith({ [file]: text });
    expect(w.loading.map((m) => m.t)).not.toContain("dataError");
    const g = game(w.send);
    expect(g.others.map((m) => m.t)).not.toContain("simError");
    expect(g.advice.every((a) => a === null)).toBe(true);
    expect(JSON.stringify(g.others)).not.toContain('"staff"');
    expect(stripped(g.others) === want, "the game differs from a healthy one").toBe(true);
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]?.[0])).toContain(file);

    // Franchise mode is on and its game takes `recommend` the same way.
    const harness = { franchise: (req: Parameters<TestWorker["franchise"]>[0]) => (w.send({ t: "franchise", req })[0] as Extract<FromWorker, { t: "franchise" }>).res, send: w.send } as TestWorker;
    openFranchise(harness, 8);
    const r = harness.franchise({ op: "startUserGame" });
    if (r.op !== "userGame" || r.request === null) throw new Error(r.op);
    expect(w.send({ t: "recommend", seq: r.request.seq })).toEqual([{ t: "recommendation", seq: r.request.seq, recommendation: null }]);
  });
});

// Since milestone H the coordinators decide what AI teams call, so their files are game data
// (docs/DECISIONS.md, "AI teams that call through their coordinators"): playing on without them would be
// another game under the same seed. The app stops and names the file, as for any other game data.
describe("a broken coordinators' file in the real worker", () => {
  it.each(Object.values(STAFF_FILES).flatMap(([file]) => [["not JSON", file, "{"], ["null", file, "null"]] as const))("%s in %s: a data error that names the file, and no game", async (_, file, text) => {
    const w = await workerWith({ [file]: text });
    expect(w.loading.filter((m) => m.t !== "progress")).toEqual([expect.objectContaining({ t: "dataError", file })]);
    expect(w.send({ t: "newGame", leagueSeed: 2026, seed: 71, human: "home" }).map((m) => m.t)).not.toContain("step");
  });
});

describe("advice data that loads and then fails in use", () => {
  async function loaded() {
    vi.stubGlobal("fetch", repoFetch());
    return loadData(() => {});
  }
  const failing = (files: RecommendFiles, key: keyof RecommendFiles): RecommendFiles => Object.defineProperty({ ...files }, key, { get: () => { throw new Error(`${key} is corrupt`); } });

  it.each(["config", "reasons", "staff"] as const)("%s throwing: the game plays on with null advice and no simError, in both modes", async (key) => {
    const l = await loaded();
    const files = failing(l.recommend as RecommendFiles, key);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sent: FromWorker[] = [];
    const post = (m: FromWorker): void => void sent.push(structuredClone(m));
    const s = new Session(prepare(l.data, l.clockSense, l.dataHash, "c".repeat(64), l.teamCodes, l.wp, files), post);
    const g = game((m) => {
      s.handle(m);
      return sent.splice(0);
    });
    expect(g.others.map((m) => m.t)).not.toContain("simError");
    expect(g.advice.length).toBeGreaterThan(50);
    expect(g.advice.every((a) => a === null)).toBe(true);
    expect(warned).toHaveBeenCalled();

    const f = new FranchiseSession(prepareFranchise(l.franchise, l.dataHash, "c".repeat(64), l.wp, files), post);
    const franchise = (req: Parameters<TestWorker["franchise"]>[0]) => {
      f.handle(req);
      return (sent.splice(0)[0] as Extract<FromWorker, { t: "franchise" }>).res;
    };
    openFranchise({ franchise } as TestWorker, 8);
    const r = franchise({ op: "startUserGame" });
    if (r.op !== "userGame" || r.request === null) throw new Error(r.op);
    f.recommend(r.request.seq);
    expect(sent).toEqual([{ t: "recommendation", seq: r.request.seq, recommendation: null }]);
  });
});
