// `pnpm test:heavy:local` (docs/DECISIONS.md, "Heavy tests side by side on one machine"): the heavy
// project with files in parallel, the drawing-speed budgets reported instead of asserted, and
// run-ci.mjs's verdict as its own. Runs the real scripts in a throwaway repo with a stub vitest.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "heavy-local-test-"));
  temps.push(dir);
  return dir;
}

// Stands in for vitest: one heavy test that passes or fails, and one drawing-speed line.
const STUB = `
import { appendFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const failed = process.env.STUB_FAIL === "1";
writeFileSync("args.json", JSON.stringify(args));
appendFileSync(process.env.TIMING_REPORT, "- stub timing line\\n");
const report = args.find((a) => a.startsWith("--outputFile.json=")).slice("--outputFile.json=".length);
const file = process.cwd() + "/test/a.heavy.test.ts";
writeFileSync(report, JSON.stringify({ testResults: [{ name: file, status: failed ? "failed" : "passed", message: "",
  assertionResults: [{ fullName: "a", status: failed ? "failed" : "passed" }] }] }));
writeFileSync(process.env.KNOWN_FAILURES_RUN_END, JSON.stringify({ reason: failed ? "failed" : "passed",
  unhandledErrors: [], suiteErrors: [], notRun: [], failures: failed ? [{ file, name: "a", errors: [{ message: "x" }] }] : [] }));
process.exit(process.env.STUB_CRASH === "1" ? 7 : failed ? 1 : 0);
`;

function run(env: Record<string, string>, args: string[] = []) {
  const dir = temp();
  cpSync(join(root, "scripts", "test"), join(dir, "scripts", "test"), { recursive: true });
  mkdirSync(join(dir, "node_modules", "vitest"), { recursive: true });
  mkdirSync(join(dir, "test"));
  writeFileSync(join(dir, "node_modules", "vitest", "vitest.mjs"), STUB);
  writeFileSync(join(dir, "test", "known-failures.heavy.json"), "[]");
  const r = spawnSync(process.execPath, [join(dir, "scripts", "test", "run-heavy-local.mjs"), ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, args: JSON.parse(readFileSync(join(dir, "args.json"), "utf8")) as string[] };
}

describe("run-heavy-local.mjs", () => {
  it("runs the heavy project with files in parallel, passes --maxWorkers on, and reports the timing lines", () => {
    const r = run({}, ["--", "--maxWorkers=8"]);
    expect(r.code, r.out).toBe(0);
    expect(r.args.join(" ")).toContain("--config vitest.heavy.config.ts --fileParallelism --maxWorkers=8");
    expect(r.out).toContain("Drawing speed (reported only):\n- stub timing line");
    expect(r.out).toMatch(/test:heavy:local: PASSED in [\d.]+ min\n$/);
  });

  it.each([
    ["an untracked failure", { STUB_FAIL: "1" }, "Untracked failures: 1"],
    ["a vitest crash", { STUB_CRASH: "1" }, "vitest did not exit cleanly"],
  ])("fails on %s", (_label, env, message) => {
    const r = run(env);
    expect(r.code).toBe(1);
    expect(r.out).toContain(message);
    expect(r.out).toMatch(/test:heavy:local: FAILED in [\d.]+ min\n$/);
  });

  it.each([["a file filter", "test/game"], ["an exclude", "--exclude=**/franchise.heavy.test.ts"], ["no workers", "--maxWorkers=0"]])(
    "refuses %s, so part of the suite can't pass as the whole",
    (_label, arg) => {
      const r = spawnSync(process.execPath, [join(root, "scripts", "test", "run-heavy-local.mjs"), arg], { encoding: "utf8" });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(`only --maxWorkers=<n> is accepted, got ${arg}`);
    },
  );

  it("is the package script, and vitest lets --fileParallelism override the heavy config", async () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["test:heavy:local"]).toBe("node scripts/test/run-heavy-local.mjs");
    const { parseCLI, resolveConfig } = await import("vitest/node");
    const { options } = parseCLI(["vitest", "run", "--config", "vitest.heavy.config.ts", "--fileParallelism", "--maxWorkers=8"]);
    const config = (await resolveConfig({ ...options, root })).test;
    expect(config).toMatchObject({ fileParallelism: true, maxWorkers: 8, testTimeout: 300_000 });
  });
});

describe("timingBudget", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  async function load(env: { CI: string; TIMING_REPORT: string }) {
    for (const [k, v] of Object.entries({ ...env, GITHUB_STEP_SUMMARY: "" })) vi.stubEnv(k, v);
    vi.resetModules();
    return (await import("../packages/app/test/timing-budget")).timingBudget;
  }

  it("asserts the budget when neither CI nor TIMING_REPORT is set", async () => {
    const budget = await load({ CI: "", TIMING_REPORT: "" });
    expect(() => budget("x", { p95: 21 }, 20)).toThrow();
    expect(() => budget("x", { p95: 20 }, 20)).not.toThrow();
  });

  it("only reports it when TIMING_REPORT names a file", async () => {
    const file = join(temp(), "timing.md");
    const budget = await load({ CI: "", TIMING_REPORT: file });
    budget("x", { median: 3, p95: 21 }, 20);
    budget("y", { p95: 20 }, 20);
    expect(readFileSync(file, "utf8")).toBe(
      "- ⚠️ R-C15 timing (report-only): x: median 3.00 ms, p95 21.00 ms, OVER the 20 ms budget\n" +
        "- R-C15 timing (report-only): y: p95 20.00 ms, within the 20 ms budget\n",
    );
  });
});
