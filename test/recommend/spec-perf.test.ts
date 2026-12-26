// G7 (docs/specs/m3-recommendations.md): scripts/recommend/perf.ts. Its registered seeds are not played
// here: the checks it reads are swapped for seeds that are registered for nothing.

import { afterEach, describe, expect, it, vi } from "vitest";

const perf = vi.hoisted(() => ({ leagueSeed: 2026, firstSeed: 5_000_100, requests: 300, budgetMs: 1e9 }));

vi.mock("../../scripts/recommend/data", async (original) => {
  const real = await original<typeof import("../../scripts/recommend/data")>();
  return { ...real, loadRecommendCheck: () => ({ ...real.loadRecommendCheck(), perf: { ...perf } }) };
});

const argv = process.argv;
afterEach(() => {
  process.argv = argv;
  process.exitCode = 0;
  vi.restoreAllMocks();
});

async function run(args: readonly string[]): Promise<{ readonly out: string; readonly code: unknown }> {
  vi.resetModules();
  process.argv = [argv[0] as string, "perf.ts", ...args];
  const said: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...x) => void said.push(x.join(" ")));
  await import("../../scripts/recommend/perf");
  return { out: said.join("\n"), code: process.exitCode };
}

const timed = (out: string): number => Number(/^all: (\d+) requests, median [\d.]+ ms/m.exec(out)?.[1]);

describe("G7: the timing script", () => {
  it("times at least the registered requests, whatever fewer it is asked for, and reports a budget met", async () => {
    Object.assign(perf, { budgetMs: 1e9 });
    const { out, code } = await run(["--requests", "1"]);
    expect(timed(out)).toBeGreaterThanOrEqual(perf.requests);
    expect(out).toContain("budget 1000000000 ms for the median: met");
    expect(out).toContain("from seed 5000100,");
    expect(code).toBe(0);
  }, 60_000);

  it("says OVER and exits 1 when the median is over the budget", async () => {
    Object.assign(perf, { budgetMs: 1e-9 });
    const { out, code } = await run([]);
    expect(out).toContain("for the median: OVER");
    expect(code).toBe(1);
  }, 60_000);

  it("takes more requests when asked", async () => {
    Object.assign(perf, { budgetMs: 1e9 });
    const { out } = await run(["--requests", "700"]);
    expect(timed(out)).toBeGreaterThanOrEqual(700);
  }, 60_000);
});
