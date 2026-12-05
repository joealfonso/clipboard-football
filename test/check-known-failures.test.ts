// scripts/test/check-known-failures.mjs with a wall-clock budget list (--timing): a budget miss
// warns, everything else about a listed test still blocks. Each case writes a hand-made vitest
// JSON report and run-end record to a temp directory and runs the checker on them.
// See docs/DECISIONS.md, "Wall-clock budgets gate locally, not in CI".

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checker = join(root, "scripts", "test", "check-known-failures.mjs");

const FILE = "test/game/budget.heavy.test.ts";
const BUDGET = "sweeps R-C15: timeline() median and p95 are 20 ms or less per play";
const OTHER = "sweeps R-C7: the target's peak speed is at most 1.15 x top";

interface Err {
  name: string;
  message: string;
  actual?: unknown;
}
interface T {
  name: string;
  status: "passed" | "failed" | "skipped";
  errors?: Err[];
}

const miss: Err = { name: "AssertionError", message: "expected 21.004 to be less than or equal to 20", actual: 21.004 };

const timingEntry = {
  file: FILE,
  name: BUDGET,
  reason: "R-C15's 20 ms budget on the wall clock",
  decision: "docs/DECISIONS.md, \"Wall-clock budgets gate locally, not in CI\"",
  messagePattern: "expected \\d+(\\.\\d+)? to be less than or equal to 20",
};

function check(tests: T[], opts: { timing?: unknown[]; list?: unknown[] } = {}): { code: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "check-known-failures-"));
  const abs = join(dir, FILE);
  const failed = tests.some((t) => t.status === "failed");
  const report = {
    testResults: [
      {
        name: abs,
        status: failed ? "failed" : "passed",
        message: "",
        assertionResults: tests.map((t, i) => ({ fullName: t.name, status: t.status, location: { line: 10 + i, column: 3 } })),
      },
    ],
  };
  const runEnd = {
    reason: failed ? "failed" : "passed",
    unhandledErrors: [],
    suiteErrors: [],
    notRun: [],
    failures: tests.filter((t) => t.status === "failed").map((t) => ({ file: abs, name: t.name, errors: t.errors ?? [] })),
  };
  const paths = { report: join(dir, "report.json"), runEnd: join(dir, "run-end.json"), list: join(dir, "known.json"), timing: join(dir, "timing.json") };
  writeFileSync(paths.report, JSON.stringify(report));
  writeFileSync(paths.runEnd, JSON.stringify(runEnd));
  writeFileSync(paths.list, JSON.stringify(opts.list ?? []));
  const args = [checker, paths.report, "--run-end", paths.runEnd, "--list", paths.list, "--root", dir];
  if (opts.timing !== undefined) {
    writeFileSync(paths.timing, JSON.stringify(opts.timing));
    args.push("--timing", paths.timing);
  }
  const r = spawnSync(process.execPath, args, { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

describe("check-known-failures --timing", () => {
  it("a listed budget miss is a warning with its message, and the check passes", () => {
    const r = check([{ name: BUDGET, status: "failed", errors: [miss] }], { timing: [timingEntry] });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^::warning file=test\/game\/budget\.heavy\.test\.ts,line=10,title=Wall-clock budget missed.*::.*expected 21\.004 to be less than or equal to 20/m);
    expect(r.out).toContain("Wall-clock budgets: 1 listed, 1 missed");
    expect(r.out).toContain("check-known-failures: OK");
  });

  it("a listed budget that passes prints no warning and no can-come-off notice", () => {
    const r = check([{ name: BUDGET, status: "passed" }], { timing: [timingEntry] });
    expect(r.code).toBe(0);
    expect(r.out).not.toContain("::warning");
    expect(r.out).not.toContain("::notice");
    expect(r.out).not.toContain("passes and can come off");
    expect(r.out).toContain("Wall-clock budgets: 1 listed, 0 missed (warned, not gated in CI), 1 passed");
  });

  it("a listed budget test missing from the report is stale and fails the check", () => {
    const r = check([{ name: OTHER, status: "passed" }], { timing: [timingEntry] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("::error file=test/game/budget.heavy.test.ts,title=Stale wall-clock budget entry");
  });

  it.each([
    ["a thrown error", { name: "TypeError", message: "Cannot read properties of undefined (reading 'keys')" }, "it threw TypeError"],
    ["a timeout", { name: "Error", message: "Test timed out in 300000ms." }, "it threw Error: Test timed out"],
    ["another assertion in the same test (a count)", { name: "AssertionError", message: "expected 3000 to be greater than 100000", actual: 3000 }, "doesn't match the budget's messagePattern"],
    ["a budget read of NaN (no plays timed)", { name: "AssertionError", message: "expected NaN to be less than or equal to 20", actual: null }, "doesn't match the budget's messagePattern"],
  ] as [string, Err, string][])("a listed budget test that fails with %s fails the check", (_what, err, why) => {
    const r = check([{ name: BUDGET, status: "failed", errors: [err] }], { timing: [timingEntry] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("title=Wall-clock budget test failed otherwise");
    expect(r.out).toContain(why);
    expect(r.out).not.toContain("::warning");
  });

  it.each([
    ["a prefix before matching text", { name: "AssertionError", message: "plays: expected 21 to be less than or equal to 20" }],
    ["a suffix after matching text", { name: "AssertionError", message: "expected 21 to be less than or equal to 200" }],
    ["an error name other than AssertionError, with a matching message", { name: "Error", message: "expected 21 to be less than or equal to 20" }],
  ] as [string, Err][])("a listed budget test with %s fails the check, not a warning", (_what, err) => {
    const r = check([{ name: BUDGET, status: "failed", errors: [err] }], { timing: [timingEntry] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("title=Wall-clock budget test failed otherwise");
    expect(r.out).not.toContain("::warning");
    expect(r.out).not.toContain("Wall-clock budget missed");
  });

  it("a listed budget test with two errors fails the check", () => {
    const r = check([{ name: BUDGET, status: "failed", errors: [miss, miss] }], { timing: [timingEntry] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("it failed with 2 errors");
  });

  it("a listed budget test that was skipped fails the check", () => {
    const r = check([{ name: BUDGET, status: "skipped" }], { timing: [timingEntry] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("title=Wall-clock budget test did not run");
  });

  it("a failure not on either list still fails the check beside a warned budget miss", () => {
    const r = check(
      [
        { name: BUDGET, status: "failed", errors: [miss] },
        { name: OTHER, status: "failed", errors: [{ name: "AssertionError", message: "expected 0.9 to be greater than or equal to 0.95", actual: 0.9 }] },
      ],
      { timing: [timingEntry] },
    );
    expect(r.code).toBe(1);
    expect(r.out).toContain(`Failed and not on the tracked list: ${FILE} > ${OTHER}`);
    expect(r.out).toContain("title=Wall-clock budget missed");
  });

  it("without --timing, the same budget miss is an untracked failure", () => {
    const r = check([{ name: BUDGET, status: "failed", errors: [miss] }]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`Failed and not on the tracked list: ${FILE} > ${BUDGET}`);
    expect(r.out).not.toContain("Wall-clock budgets:");
  });

  it("a test on both lists, a bad pattern or a missing field makes the list fail the check", () => {
    const tracked = { file: FILE, name: BUDGET, reason: "r", since: "2026-12-05", decision: "d", expect: { message: miss.message, actualLines: ["21.004"] } };
    const both = check([{ name: BUDGET, status: "failed", errors: [miss] }], { timing: [timingEntry], list: [tracked] });
    expect(both.code).toBe(1);
    expect(both.out).toContain("it can be on only one");
    const badPattern = check([{ name: BUDGET, status: "passed" }], { timing: [{ ...timingEntry, messagePattern: "expected (" }] });
    expect(badPattern.code).toBe(1);
    expect(badPattern.out).toContain("not a valid regular expression");
    const noReason: Record<string, string> = { ...timingEntry };
    delete noReason["reason"];
    const missing = check([{ name: BUDGET, status: "passed" }], { timing: [noReason] });
    expect(missing.code).toBe(1);
    expect(missing.out).toContain('needs a non-empty "reason"');
  });
});
