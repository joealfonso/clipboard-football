// Spec-derived tests for M4 milestone H at the real worker boundary (docs/specs/m4-franchise-core.md,
// H4 and H6): the worker module itself (engine/worker.ts) run in Node with `self` and `fetch`
// stood in for the browser's, and the app's data loader (engine/data.ts) reading the repo's files.
//
// - H6: a malformed franchise message is dropped with a warning and gets no reply, before and
//   after the data has loaded; a well-formed one is answered.
// - H4: changing a file under data/franchise leaves the single-game dataHash unchanged and changes
//   the franchise data hash; changing a game file changes dataHash (the control).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadData } from "../src/engine/data";
import type { FromWorker } from "../src/engine/protocol";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");

/** fetch for the `?url` imports: the repo file the URL names, with `patch` replacing a file's bytes. */
function repoFetch(patch: Readonly<Record<string, (bytes: Buffer) => Buffer>> = {}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input).split("?")[0] as string;
    const at = url.lastIndexOf("/data/");
    if (at < 0) return new Response("not found", { status: 404 });
    const file = url.slice(at + 1);
    const bytes = readFileSync(join(REPO, file));
    const p = patch[file];
    return new Response(new Uint8Array(p === undefined ? bytes : p(bytes)));
  }) as typeof fetch;
}

const withFetch = async <T>(f: typeof fetch, run: () => Promise<T>): Promise<T> => {
  vi.stubGlobal("fetch", f);
  try {
    return await run();
  } finally {
    vi.unstubAllGlobals();
  }
};

// ---------------------------------------------------------------- H4: the single-game dataHash

describe("H4: a change under data/franchise does not change the single-game dataHash", () => {
  const addSpace = (b: Buffer): Buffer => Buffer.concat([b, Buffer.from("\n ")]);
  let base: Awaited<ReturnType<typeof loadData>>;
  beforeAll(async () => {
    base = await withFetch(repoFetch(), () => loadData(() => {}));
    expect(base.franchise.ok).toBe(true);
  });

  it.each(["data/franchise/league.json", "data/franchise/pool.json", "data/franchise/trade-ai.json", "data/franchise/playoffs.json"])("%s changed: dataHash the same, the franchise hash different", async (file) => {
    const changed = await withFetch(repoFetch({ [file]: addSpace }), () => loadData(() => {}));
    expect(changed.franchise.ok).toBe(true);
    expect(changed.dataHash).toBe(base.dataHash);
    if (base.franchise.ok && changed.franchise.ok) expect(changed.franchise.franchiseDataHash).not.toBe(base.franchise.franchiseDataHash);
  });

  it("a game data file changed: dataHash changes (the control)", async () => {
    const changed = await withFetch(repoFetch({ "data/game/league.json": addSpace }), () => loadData(() => {}));
    expect(changed.dataHash).not.toBe(base.dataHash);
  });

  it("the overall weights (data/ui/templates.json) are in the franchise hash", async () => {
    const changed = await withFetch(repoFetch({ "data/ui/templates.json": addSpace }), () => loadData(() => {}));
    if (base.franchise.ok && changed.franchise.ok) expect(changed.franchise.franchiseDataHash).not.toBe(base.franchise.franchiseDataHash);
    else throw new Error("franchise data failed to load");
  });
});

// ---------------------------------------------------------------- H6: the real worker drops malformed messages

describe("H6: the worker drops a malformed franchise message with a warning", () => {
  const posted: FromWorker[] = [];
  const scope: { postMessage(m: FromWorker): void; onmessage: ((e: { data: unknown }) => void) | null } = { postMessage: (m) => posted.push(structuredClone(m)), onmessage: null };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const deliver = (data: unknown): void => (scope.onmessage as (e: { data: unknown }) => void)({ data });
  const until = async (done: () => boolean): Promise<void> => {
    for (let i = 0; i < 2000 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
  };
  const malformed: unknown[] = [
    { t: "franchise" },
    { t: "franchise", req: { op: "pick" } },
    { t: "franchise", req: { op: "create", seed: "1", userTeam: "T00", draftSlot: "random", standouts: false, closeCalls: false } },
    { t: "franchise", req: { op: "simTo", week: "19" } },
    { t: "franchise", req: { op: "nope" } },
  ];

  beforeAll(async () => {
    vi.stubGlobal("self", scope);
    vi.stubGlobal("__SIM_CODE_HASH__", "c".repeat(64));
    vi.stubGlobal("fetch", repoFetch());
    await import("../src/engine/worker");
    expect(scope.onmessage).toBeTypeOf("function");
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it("before the data has loaded: warned and dropped, nothing posted", () => {
    for (const m of malformed) {
      warn.mockClear();
      deliver(m);
      expect(warn, JSON.stringify(m)).toHaveBeenCalledTimes(1);
      expect(posted).toEqual([]);
    }
  });

  it("after init: a well-formed franchise request is answered, and a malformed one still only warned", async () => {
    deliver({ t: "init" });
    await until(() => posted.some((m) => m.t === "ready" || m.t === "dataError"));
    expect(posted.find((m) => m.t === "dataError")).toBeUndefined();
    expect(posted.some((m) => m.t === "ready")).toBe(true);
    posted.length = 0;
    deliver({ t: "franchise", req: { op: "teams", seed: 4 } });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ t: "franchise", res: { op: "teams", seed: 4 } });
    posted.length = 0;
    for (const m of malformed) {
      warn.mockClear();
      deliver(m);
      expect(warn, JSON.stringify(m)).toHaveBeenCalledTimes(1);
      expect(posted).toEqual([]);
    }
    // A request that is well formed but not allowed gets a typed error, not a warning.
    warn.mockClear();
    deliver({ t: "franchise", req: { op: "seasonView" } });
    expect(warn).not.toHaveBeenCalled();
    expect(posted).toEqual([{ t: "franchise", res: { op: "error", request: "seasonView", error: { code: "noFranchise" } } }]);
  });
});
