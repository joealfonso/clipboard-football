// CI's heavy shards (docs/DECISIONS.md, "Heavy tests in shards on CI"): the shard plan covers
// every heavy file exactly once, the workflow's matrix matches it, and test-heavy's merge
// (scripts/test/merge-heavy-shards.mjs) gives scripts/test/check-known-failures.mjs the same
// verdict as one unsharded run, refusing to merge anything less than a whole run.

import { spawnSync } from "node:child_process";
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { HEAVY } from "../vitest.config";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scripts = join(root, "scripts", "test");
const workflow = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");

function node(script: string, args: string[]) {
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

interface PlanEntry {
  shard: number;
  name: string;
  files: string[];
}

function plan(planRoot = root): { code: number | null; out: string; plan: PlanEntry[] } {
  const r = node("run-heavy-shard.mjs", ["--plan", "--root", planRoot]);
  return { ...r, plan: r.code === 0 ? (JSON.parse(r.out) as PlanEntry[]) : [] };
}

/** The job's block in ci.yml: from its key to the next job key. */
function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name} in ci.yml`).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("this repo's heavy shard plan", () => {
  const { code, out, plan: shards } = plan();

  it("loads", () => {
    expect(code, out).toBe(0);
    expect(shards.length).toBeGreaterThan(1);
  });

  it("uses the heavy project's include glob", () => {
    const src = readFileSync(join(scripts, "heavy-shards.mjs"), "utf8");
    const glob = /export const HEAVY_GLOB = "([^"]+)";/.exec(src)?.[1];
    expect(HEAVY).toEqual([glob]);
  });

  it("runs every heavy test file in exactly one shard", () => {
    const onDisk = HEAVY.flatMap((g) => globSync(g, { cwd: root }))
      .map((f) => f.split(sep).join("/"))
      .sort();
    expect(onDisk.length).toBeGreaterThan(0);
    const planned = shards.flatMap((s) => s.files).sort();
    expect(planned).toEqual(onDisk);
    for (const s of shards) expect(s.files.length, `shard ${s.shard}`).toBeGreaterThan(0);
  });

  it("runs the same files vitest's heavy project does", () => {
    const r = spawnSync(
      process.execPath,
      [join(root, "node_modules", "vitest", "vitest.mjs"), "list", "--filesOnly", "--config", "vitest.heavy.config.ts"],
      { cwd: root, encoding: "utf8", env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" } },
    );
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    const listed = r.stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.endsWith(".heavy.test.ts"))
      .sort();
    expect(listed.length).toBeGreaterThan(0);
    expect(shards.flatMap((s) => s.files).sort()).toEqual(listed);
  }, 60_000);

  it("wires heavy-plan into test-heavy-shard's dynamic matrix", () => {
    const planJob = job("heavy-plan");
    expect(planJob).toMatch(/\n {4}if: \$\{\{ !github\.event\.pull_request\.draft \}\}\n/);
    expect(planJob).toContain("node scripts/test/select-heavy-shards.mjs");
    const block = job("test-heavy-shard");
    expect(block).toMatch(/\n {4}needs: heavy-plan\n/);
    expect(block).toMatch(/fail-fast: false/);
    expect(block).toContain("fromJson(needs.heavy-plan.outputs.shards)");
    expect(block).toContain("node scripts/test/run-heavy-shard.mjs --shard ${{ matrix.shard }}");
    // `--all` returns every shard in the plan.
    const all = node("select-heavy-shards.mjs", ["--all", "--root", root]);
    expect(all.code, all.out).toBe(0);
    expect(JSON.parse(all.out)).toMatchObject({ shards: shards.map((s) => s.shard), partial: false });
  });
});

describe("the workflow's test-heavy job", () => {
  const block = job("test-heavy");

  it("waits for heavy-plan and test-heavy-shard and runs even when one fails, except on a draft PR", () => {
    expect(block).toMatch(/\n {4}needs: \[heavy-plan, test-heavy-shard\]\n/);
    expect(block).toMatch(/\n {4}if: \$\{\{ !cancelled\(\) && !github\.event\.pull_request\.draft \}\}\n/);
  });

  it("merges the shards and checks the merged run against the heavy list", () => {
    const merge = block.indexOf("node scripts/test/merge-heavy-shards.mjs");
    const check = block.indexOf("node scripts/test/check-known-failures.mjs");
    expect(merge).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(merge);
    expect(block.slice(check)).toContain("--list test/known-failures.heavy.json");
  });

  it("fails when a shard did not succeed", () => {
    expect(block).toContain("needs.test-heavy-shard.result != 'success'");
    expect(block).toMatch(/exit 1/);
  });

  it("is the only job that runs the heavy suite whole or in part", () => {
    expect(workflow.match(/run-heavy-shard\.mjs/g)).toHaveLength(1);
    expect(workflow).not.toMatch(/run: pnpm test:heavy/);
  });
});

describe("the workflow's sharded default test job", () => {
  const shardBlock = job("test-shard");
  const aggBlock = job("test");

  it("runs 4 test shards and merges them through check-known-failures", () => {
    expect(shardBlock).toMatch(/shard: \[1, 2, 3, 4\]/);
    expect(shardBlock).toContain("node scripts/test/run-test-shard.mjs --shard ${{ matrix.shard }} --total 4");
    expect(aggBlock).toMatch(/\n {4}needs: test-shard\n/);
    expect(aggBlock).toContain("node scripts/test/merge-test-shards.mjs --total 4");
    expect(aggBlock).toContain("node scripts/test/check-known-failures.mjs test-merged/vitest-report.json");
    expect(aggBlock).toContain("needs.test-shard.result != 'success'");
  });
});

// A throwaway repo root: a shard list and empty heavy files for the plan, and a tracked list.
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});

function fakeRoot(shardList: unknown, heavyFiles: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "heavy-shards-test-"));
  temps.push(dir);
  mkdirSync(join(dir, "test"), { recursive: true });
  writeFileSync(join(dir, "test", "heavy-shards.json"), JSON.stringify(shardList));
  for (const f of heavyFiles) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), "");
  }
  return dir;
}

describe("the shard plan's checks", () => {
  const files = ["test/a.heavy.test.ts", "test/b.heavy.test.ts", "test/c/d.heavy.test.ts"];

  it("gives the rest shard every heavy file no shard names, dot-directories included as vitest does", () => {
    const r = plan(
      fakeRoot({ shards: [{ name: "one", files: ["test/b.heavy.test.ts"] }, { name: "rest", rest: true, files: [] }] }, [
        ...files,
        "test/.x/e.heavy.test.ts",
        "test/c/not-heavy.test.ts",
      ]),
    );
    expect(r.code, r.out).toBe(0);
    expect(r.plan).toEqual([
      { shard: 1, name: "one", files: ["test/b.heavy.test.ts"] },
      { shard: 2, name: "rest", files: ["test/.x/e.heavy.test.ts", "test/a.heavy.test.ts", "test/c/d.heavy.test.ts"] },
    ]);
  });

  it.each([
    ["a file that is not a heavy test file", { shards: [{ name: "one", files: ["test/gone.heavy.test.ts"] }, { name: "rest", rest: true, files: [] }] }, "not a heavy test file"],
    ["a file in two shards", { shards: [{ name: "one", files: ["test/a.heavy.test.ts"] }, { name: "rest", rest: true, files: ["test/a.heavy.test.ts"] }] }, "each file runs in one shard"],
    ["no rest shard", { shards: [{ name: "one", files: files }] }, 'exactly one shard needs "rest": true'],
    ["two rest shards", { shards: [{ name: "one", rest: true, files: [] }, { name: "two", rest: true, files: [] }] }, 'exactly one shard needs "rest": true'],
    ["a shard with no files", { shards: [{ name: "one", files: [] }, { name: "rest", rest: true, files: [] }] }, "has no files"],
    ["a repeated name", { shards: [{ name: "x", files: [] }, { name: "x", rest: true, files: [] }] }, "repeats the name"],
  ])("refuses %s", (_label, list, message) => {
    const r = plan(fakeRoot(list, files));
    expect(r.code).toBe(1);
    expect(r.out).toContain(message);
  });

  it("refuses to run an unknown shard", () => {
    const dir = fakeRoot({ shards: [{ name: "rest", rest: true, files: [] }] }, files);
    const r = node("run-heavy-shard.mjs", ["--root", dir, "--shard", "2", "--out-dir", join(dir, "out")]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("no shard 2");
  });
});

// Two shards over three files; each file holds two tests.
const SHARD_LIST = {
  shards: [
    { name: "one", files: ["test/a.heavy.test.ts"] },
    { name: "rest", rest: true, files: ["test/b.heavy.test.ts", "test/c.heavy.test.ts"] },
  ],
};
const PLAN: Record<number, string[]> = {
  1: ["test/a.heavy.test.ts"],
  2: ["test/b.heavy.test.ts", "test/c.heavy.test.ts"],
};

interface Outcome {
  failed?: string[];
  reason?: "passed" | "failed" | "interrupted";
}

/** One file's JSON report entry and the run-end failures for it: tests "<file> t1" and "<file> t2". */
function fileResult(dir: string, file: string, failed: string[]) {
  const tests = ["t1", "t2"].map((t) => `${file} ${t}`);
  const assertionResults = tests.map((fullName) => ({
    fullName,
    status: failed.includes(fullName) ? "failed" : "passed",
    location: { line: 1, column: 1 },
  }));
  return {
    result: {
      name: join(dir, file),
      status: failed.some((f) => tests.includes(f)) ? "failed" : "passed",
      message: "",
      assertionResults,
    },
    failures: tests
      .filter((t) => failed.includes(t))
      .map((name) => ({ file: join(dir, file), name, errors: [{ name: "AssertionError", message: `${name} broke` }] })),
  };
}

function reportFor(dir: string, files: string[], o: Outcome) {
  const parts = files.map((f) => fileResult(dir, f, o.failed ?? []));
  const failures = parts.flatMap((p) => p.failures);
  return {
    report: {
      numTotalTests: files.length * 2,
      numFailedTests: failures.length,
      success: failures.length === 0,
      startTime: 1000,
      testResults: parts.map((p) => p.result),
    },
    runEnd: {
      reason: o.reason ?? (failures.length > 0 ? "failed" : "passed"),
      unhandledErrors: [],
      suiteErrors: [],
      notRun: [],
      failures,
    },
  };
}

interface ShardOpts extends Outcome {
  files?: string[];
  reportFiles?: string[];
  crashed?: boolean;
  shardRoot?: string;
  omit?: string;
  /** Edits a written file's JSON before it is saved, keyed by file name. */
  edit?: Record<string, (value: Record<string, unknown>) => void>;
}

/** What run-heavy-shard.mjs writes for shard `n`, in a new directory under `dir`. */
function writeShard(dir: string, n: number, opts: ShardOpts = {}): string {
  const out = mkdtempSync(join(dir, `shard-${n}-`));
  const files = opts.files ?? PLAN[n] ?? [];
  const { report, runEnd } = reportFor(dir, opts.reportFiles ?? files, opts);
  const write = (name: string, value: Record<string, unknown>) => {
    opts.edit?.[name]?.(value);
    if (opts.omit !== name) writeFileSync(join(out, name), JSON.stringify(value));
  };
  write("shard.json", {
    shard: n,
    name: n === 1 ? "one" : "rest",
    root: opts.shardRoot ?? dir,
    files,
    vitest: { status: opts.crashed ? null : 0, signal: opts.crashed ? "SIGKILL" : null, error: null, crashed: opts.crashed ?? false },
  });
  write("vitest-report.json", report);
  write("vitest-run-end.json", runEnd);
  return out;
}

function trackedList(dir: string, entries: { file: string; name: string }[]): string {
  const path = join(dir, "test", "known-failures.heavy.json");
  writeFileSync(
    path,
    JSON.stringify(
      entries.map((e) => ({ ...e, reason: "r", since: "2026-12-05", decision: "d", expect: { message: `${e.name} broke` } })),
    ),
  );
  return path;
}

function mergeAndCheck(dir: string, shardDirs: string[], list: string) {
  const merged = mkdtempSync(join(dir, "merged-"));
  const merge = node("merge-heavy-shards.mjs", ["--root", dir, "--out-dir", merged, ...shardDirs]);
  if (merge.code !== 0) return { merge, check: undefined, merged };
  const check = node("check-known-failures.mjs", [
    join(merged, "vitest-report.json"),
    "--run-end",
    join(merged, "vitest-run-end.json"),
    "--list",
    list,
    "--root",
    dir,
  ]);
  return { merge, check, merged };
}

/** The checker on one unsharded run of all three files with the same outcome. */
function checkWhole(dir: string, o: Outcome, list: string) {
  const whole = mkdtempSync(join(dir, "whole-"));
  const { report, runEnd } = reportFor(dir, [...(PLAN[1] ?? []), ...(PLAN[2] ?? [])], o);
  writeFileSync(join(whole, "r.json"), JSON.stringify(report));
  writeFileSync(join(whole, "e.json"), JSON.stringify(runEnd));
  return node("check-known-failures.mjs", [join(whole, "r.json"), "--run-end", join(whole, "e.json"), "--list", list, "--root", dir]);
}

function shardRoot(): string {
  return fakeRoot(SHARD_LIST, [...(PLAN[1] ?? []), ...(PLAN[2] ?? [])]);
}

describe("test-heavy's merge and check", () => {
  const A1 = "test/a.heavy.test.ts t1";
  const C2 = "test/c.heavy.test.ts t2";

  it.each<[string, Outcome, Outcome, { file: string; name: string }[], number]>([
    ["all pass, empty list", {}, {}, [], 0],
    ["tracked failures in both shards fail as pinned", { failed: [A1] }, { failed: [C2] }, [{ file: "test/a.heavy.test.ts", name: A1 }, { file: "test/c.heavy.test.ts", name: C2 }], 0],
    ["a tracked test in shard 2 passes", { failed: [A1] }, {}, [{ file: "test/a.heavy.test.ts", name: A1 }, { file: "test/c.heavy.test.ts", name: C2 }], 0],
    ["an untracked failure in shard 2", { failed: [A1] }, { failed: [C2] }, [{ file: "test/a.heavy.test.ts", name: A1 }], 1],
    ["a stale entry, in no shard", {}, {}, [{ file: "test/c.heavy.test.ts", name: "test/c.heavy.test.ts renamed" }], 1],
    ["an interrupted shard", {}, { reason: "interrupted" }, [], 1],
  ])("%s: same verdict and summary as one unsharded run", (_label, one, two, entries, code) => {
    const dir = shardRoot();
    const list = trackedList(dir, entries);
    const { merge, check } = mergeAndCheck(dir, [writeShard(dir, 1, one), writeShard(dir, 2, two)], list);
    expect(merge.code, merge.out).toBe(0);
    expect(check?.code, check?.out).toBe(code);
    const failed = [...(one.failed ?? []), ...(two.failed ?? [])];
    const reason = one.reason ?? two.reason;
    const whole = checkWhole(dir, { failed, ...(reason ? { reason } : {}) }, list);
    expect(whole.code, whole.out).toBe(code);
    expect(check?.out).toBe(whole.out);
  });

  it("merges in shard order whatever order the directories come in", () => {
    const dir = shardRoot();
    const list = trackedList(dir, []);
    const { merge, merged } = mergeAndCheck(dir, [writeShard(dir, 2), writeShard(dir, 1)], list);
    expect(merge.code, merge.out).toBe(0);
    const report = JSON.parse(readFileSync(join(merged, "vitest-report.json"), "utf8")) as {
      numTotalTests: number;
      testResults: { name: string }[];
    };
    expect(report.testResults.map((r) => r.name)).toEqual(["a", "b", "c"].map((x) => join(dir, `test/${x}.heavy.test.ts`)));
    expect(report.numTotalTests).toBe(6);
  });

  it.each<[string, (dir: string) => string[], string]>([
    ["a missing shard", (dir) => [writeShard(dir, 1)], "shard 2 (rest) is missing"],
    ["a shard given twice", (dir) => [writeShard(dir, 1), writeShard(dir, 1), writeShard(dir, 2)], "shard 1 came twice"],
    ["a shard not in the plan", (dir) => [writeShard(dir, 1), writeShard(dir, 2), writeShard(dir, 3, { files: [] })], "shard 3 is not in the plan"],
    ["a crashed shard", (dir) => [writeShard(dir, 1, { crashed: true }), writeShard(dir, 2)], "vitest did not exit cleanly"],
    ["a shard that ran in another root", (dir) => [writeShard(dir, 1, { shardRoot: "/elsewhere" }), writeShard(dir, 2)], "ran in /elsewhere"],
    ["a shard that ran other files than planned", (dir) => [writeShard(dir, 1), writeShard(dir, 2, { files: ["test/b.heavy.test.ts"] })], "but the plan gives it"],
    ["a report that lacks a planned file", (dir) => [writeShard(dir, 1), writeShard(dir, 2, { reportFiles: ["test/b.heavy.test.ts"] })], "lacks test/c.heavy.test.ts, so that file did not run"],
    ["a report with a file from another shard", (dir) => [writeShard(dir, 1, { reportFiles: ["test/a.heavy.test.ts", "test/b.heavy.test.ts"] }), writeShard(dir, 2)], "which the plan does not give it"],
    ["a report with a file twice", (dir) => [writeShard(dir, 1, { reportFiles: ["test/a.heavy.test.ts", "test/a.heavy.test.ts"] }), writeShard(dir, 2)], "test/a.heavy.test.ts 2 times"],
    ["a shard without its report", (dir) => [writeShard(dir, 1, { omit: "vitest-report.json" }), writeShard(dir, 2)], "vitest-report.json not found"],
    ["a shard without its run-end record", (dir) => [writeShard(dir, 1), writeShard(dir, 2, { omit: "vitest-run-end.json" })], "vitest-run-end.json not found"],
    ["a shard without shard.json", (dir) => [writeShard(dir, 1, { omit: "shard.json" }), writeShard(dir, 2)], "shard.json not found"],
    ["a shard.json with no vitest exit", (dir) => [writeShard(dir, 1, { edit: { "shard.json": (m) => delete m.vitest } }), writeShard(dir, 2)], "vitest did not exit cleanly"],
    ["a report with no testResults", (dir) => [writeShard(dir, 1), writeShard(dir, 2, { edit: { "vitest-report.json": (r) => delete r.testResults } })], "its report has no testResults array"],
    ["a run-end record with no reason", (dir) => [writeShard(dir, 1, { edit: { "vitest-run-end.json": (e) => delete e.reason } }), writeShard(dir, 2)], "its run-end record has no reason"],
    ...["unhandledErrors", "suiteErrors", "notRun", "failures"].map((field): [string, (dir: string) => string[], string] => [
      `a run-end record with no ${field}`,
      (dir) => [writeShard(dir, 1), writeShard(dir, 2, { edit: { "vitest-run-end.json": (e) => delete e[field] } })],
      `its run-end record has no ${field} array`,
    ]),
  ])("refuses %s and writes nothing", (_label, shards, message) => {
    const dir = shardRoot();
    const list = trackedList(dir, []);
    const { merge, check, merged } = mergeAndCheck(dir, shards(dir), list);
    expect(merge.code).toBe(1);
    expect(merge.out).toContain(message);
    expect(merge.out).toContain("nothing merged");
    expect(check).toBeUndefined();
    expect(existsSync(join(merged, "vitest-report.json"))).toBe(false);
    expect(existsSync(join(merged, "vitest-run-end.json"))).toBe(false);
  });

  it("supports merging a selected subset with --shards and checking with --partial", () => {
    const dir = shardRoot();
    const list = trackedList(dir, [
      { file: "test/a.heavy.test.ts", name: A1 },
      { file: "test/c.heavy.test.ts", name: C2 },
    ]);
    const merged = mkdtempSync(join(dir, "merged-sub-"));
    const merge = node("merge-heavy-shards.mjs", ["--root", dir, "--shards", "1", "--out-dir", merged, writeShard(dir, 1, { failed: [A1] })]);
    expect(merge.code, merge.out).toBe(0);
    // Without --partial, C2 in shard 2 looks stale; with --partial, shard 1 passes cleanly while still checking A1.
    const strict = node("check-known-failures.mjs", [join(merged, "vitest-report.json"), "--run-end", join(merged, "vitest-run-end.json"), "--list", list, "--root", dir]);
    expect(strict.code).toBe(1);
    const partial = node("check-known-failures.mjs", [join(merged, "vitest-report.json"), "--run-end", join(merged, "vitest-run-end.json"), "--list", list, "--root", dir, "--partial"]);
    expect(partial.code, partial.out).toBe(0);
  });
});

describe("select-heavy-shards path filtering", () => {
  it.each<[string, string[], number[], boolean]>([
    ["docs and CSS only", ["docs/PERF.md", "packages/app/src/styles.css", "packages/app/src/ui/draftDom.ts", "data/teams/places.json"], [], false],
    ["franchise changes only", ["packages/sim/src/franchise/pool.ts", "data/franchise/pool.json"], [1, 2], true],
    ["recommend changes only", ["packages/app/src/ui/advice.ts", "data/recommend/check.json"], [5], true],
    ["motion UI changes only", ["packages/app/src/ui/motion.ts"], [3, 4, 6], true],
    ["core engine changes run all shards", ["packages/sim/src/engine/resolve.ts"], [1, 2, 3, 4, 5, 6], false],
    ["CI workflow changes run all shards", [".github/workflows/ci.yml"], [1, 2, 3, 4, 5, 6], false],
  ])("%s", (_label, files, wantShards, wantPartial) => {
    const r = node("select-heavy-shards.mjs", ["--root", root, "--files", ...files]);
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ shards: wantShards, partial: wantPartial });
  });

  it("run-heavy label forces all shards even on docs-only PRs", () => {
    const r = node("select-heavy-shards.mjs", ["--root", root, "--files", "README.md", "--labels", JSON.stringify([{ name: "run-heavy" }])]);
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ shards: [1, 2, 3, 4, 5, 6], partial: false });
  });
});

describe("merge-test-shards", () => {
  it("merges shards cleanly and rejects missing or duplicate shards or duplicate files", () => {
    const dir = shardRoot();
    const writeTestShard = (n: number, total: number, files: string[]) => {
      const out = mkdtempSync(join(dir, `tshard-${n}-`));
      const { report, runEnd } = reportFor(dir, files, {});
      writeFileSync(join(out, "shard.json"), JSON.stringify({ shard: n, total, root: dir, vitest: { status: 0, signal: null, error: null, crashed: false } }));
      writeFileSync(join(out, "vitest-report.json"), JSON.stringify(report));
      writeFileSync(join(out, "vitest-run-end.json"), JSON.stringify(runEnd));
      return out;
    };
    const s1 = writeTestShard(1, 2, ["test/a.heavy.test.ts"]);
    const s2 = writeTestShard(2, 2, ["test/b.heavy.test.ts"]);
    const merged = mkdtempSync(join(dir, "tmerged-"));
    const ok = node("merge-test-shards.mjs", ["--root", dir, "--total", "2", "--out-dir", merged, s2, s1]);
    expect(ok.code, ok.out).toBe(0);
    const missing = node("merge-test-shards.mjs", ["--root", dir, "--total", "2", "--out-dir", mkdtempSync(join(dir, "tm-")), s1]);
    expect(missing.code).toBe(1);
    expect(missing.out).toContain("shard 2/2 is missing");
    const dupFile = node("merge-test-shards.mjs", ["--root", dir, "--total", "2", "--out-dir", mkdtempSync(join(dir, "td-")), s1, writeTestShard(2, 2, ["test/a.heavy.test.ts"])]);
    expect(dupFile.code).toBe(1);
    expect(dupFile.out).toContain("appeared in both shard 1 and shard 2");
  });
});
