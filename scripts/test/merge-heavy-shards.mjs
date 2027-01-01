// test-heavy's merge: joins every heavy shard's output (scripts/test/run-heavy-shard.mjs) into one
// vitest JSON report and one run-end record, so scripts/test/check-known-failures.mjs checks the
// whole heavy run against test/known-failures.heavy.json exactly as it checks an unsharded
// `pnpm test:heavy:ci`. See docs/DECISIONS.md, "Heavy tests in shards on CI".
//
// Usage:
//   node scripts/test/merge-heavy-shards.mjs --out-dir <dir> <shard dir>...
//     [--root <dir>]  the repo the shards ran in; default: this repo
// Writes <dir>/vitest-report.json and <dir>/vitest-run-end.json.
//
// It merges nothing, writes nothing and exits 1 unless the shards add up to exactly one whole
// heavy run, so a missing shard can't make the check pass on part of the run:
//   - the shard plan (test/heavy-shards.json) is wrong
//   - a shard directory lacks shard.json, its report or its run-end record, or one is unreadable
//   - a shard number is not in the plan, or two directories have the same one, or a planned
//     shard has no directory
//   - a shard ran in another root, crashed, or ran other files than the plan gives it
//   - a shard's report has a file the shard was not given, lacks one it was given, or has one
//     twice; or its run-end record is malformed
// No dependencies: Node built-ins only.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { loadPlan } from "./heavy-shards.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const RUN_END_ARRAYS = ["unhandledErrors", "suiteErrors", "notRun", "failures"];
const REASONS = ["passed", "failed", "interrupted"];

function parseArgs(argv) {
  const args = { outDir: undefined, root: undefined, shards: undefined, dirs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--out-dir") args.outDir = value();
    else if (a === "--root") args.root = value();
    else if (a === "--shards") args.shards = value();
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else args.dirs.push(a);
  }
  return args;
}

function readJson(path) {
  if (!existsSync(path)) return { error: `${path} not found` };
  try {
    return { value: JSON.parse(readFileSync(path, "utf8")) };
  } catch (e) {
    return { error: `${path} could not be read: ${e.message}` };
  }
}

function toRepoPath(root, filePath) {
  const abs = isAbsolute(filePath) ? filePath : resolve(root, filePath);
  return relative(root, abs).split(sep).join("/");
}

function sameList(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function readShard(dir, root, plan, errors) {
  const at = `shard directory ${dir}`;
  const meta = readJson(join(dir, "shard.json"));
  const report = readJson(join(dir, "vitest-report.json"));
  const runEnd = readJson(join(dir, "vitest-run-end.json"));
  for (const r of [meta, report, runEnd]) if (r.error) errors.push(`${at}: ${r.error}`);
  if (meta.error || report.error || runEnd.error) return undefined;

  const m = meta.value;
  const planned = plan.find((p) => p.shard === m?.shard);
  if (planned === undefined) {
    errors.push(`${at}: shard ${JSON.stringify(m?.shard)} is not in the plan (shards 1 to ${plan.length})`);
    return undefined;
  }
  const label = `shard ${planned.shard} (${planned.name})`;
  let ok = true;
  if (m.root !== root) {
    errors.push(`${label} ran in ${m.root}, not ${root}; its paths would not match`);
    ok = false;
  }
  if (m.vitest?.crashed !== false) {
    errors.push(`${label}: vitest did not exit cleanly (${JSON.stringify(m.vitest ?? null)})`);
    ok = false;
  }
  if (!Array.isArray(m.files) || !sameList(m.files, planned.files)) {
    errors.push(`${label} ran ${JSON.stringify(m.files)}, but the plan gives it ${JSON.stringify(planned.files)}`);
    ok = false;
  }

  const results = report.value?.testResults;
  if (!Array.isArray(results)) {
    errors.push(`${label}: its report has no testResults array`);
    return undefined;
  }
  const inReport = results.map((r) => toRepoPath(root, String(r?.name ?? "")));
  const counts = new Map();
  for (const f of inReport) counts.set(f, (counts.get(f) ?? 0) + 1);
  for (const [f, c] of counts) {
    if (!planned.files.includes(f)) errors.push(`${label}: its report has ${f}, which the plan does not give it`);
    if (c > 1) errors.push(`${label}: its report has ${f} ${c} times`);
  }
  for (const f of planned.files) {
    if (!counts.has(f)) errors.push(`${label}: its report lacks ${f}, so that file did not run`);
  }
  if (counts.size !== planned.files.length || inReport.length !== planned.files.length) ok = false;

  const re = runEnd.value;
  if (re === null || typeof re !== "object" || !REASONS.includes(re.reason)) {
    errors.push(`${label}: its run-end record has no reason (${REASONS.join(", ")})`);
    return undefined;
  }
  for (const field of RUN_END_ARRAYS) {
    if (!Array.isArray(re[field])) {
      errors.push(`${label}: its run-end record has no ${field} array`);
      return undefined;
    }
  }
  return ok ? { shard: planned.shard, report: report.value, runEnd: re } : undefined;
}

function merge(shards) {
  const reports = shards.map((s) => s.report);
  const report = { testResults: reports.flatMap((r) => r.testResults) };
  // vitest's totals (numTotalTests and the rest) add up; the run started when the first shard did.
  for (const key of Object.keys(reports[0])) {
    if (key.startsWith("num") && reports.every((r) => typeof r[key] === "number")) {
      report[key] = reports.reduce((sum, r) => sum + r[key], 0);
    }
  }
  if (reports.every((r) => typeof r.startTime === "number")) report.startTime = Math.min(...reports.map((r) => r.startTime));
  if (reports.every((r) => typeof r.success === "boolean")) report.success = reports.every((r) => r.success);

  const ends = shards.map((s) => s.runEnd);
  const reason = ends.some((e) => e.reason === "interrupted")
    ? "interrupted"
    : ends.some((e) => e.reason === "failed")
      ? "failed"
      : "passed";
  const runEnd = { reason };
  for (const field of RUN_END_ARRAYS) runEnd[field] = ends.flatMap((e) => e[field]);
  return { report, runEnd };
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`merge-heavy-shards: ${e.message}\n`);
    return 1;
  }
  if (args.outDir === undefined || args.dirs.length === 0) {
    process.stderr.write("merge-heavy-shards: give --out-dir <dir> and the shard directories\n");
    return 1;
  }
  const root = resolve(args.root ?? resolve(scriptDir, "..", ".."));
  const errors = [];
  const { plan, errors: planErrors } = loadPlan(root);
  if (planErrors.length > 0) errors.push(...planErrors.map((e) => `the shard plan is wrong: ${e}`));
  else {
    let expected = plan;
    if (args.shards !== undefined) {
      const wanted = args.shards
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((x) => Number.isInteger(x));
      if (wanted.length === 0) errors.push(`--shards ${JSON.stringify(args.shards)} has no shard numbers`);
      const byNum = new Map(plan.map((p) => [p.shard, p]));
      for (const n of wanted) {
        if (!byNum.has(n)) errors.push(`--shards asks for shard ${n}, which is not in the plan (1 to ${plan.length})`);
      }
      const unique = [...new Set(wanted)];
      expected = unique.map((n) => byNum.get(n)).filter((p) => p !== undefined);
    }
    const read = [];
    const seen = new Map();
    for (const dir of args.dirs) {
      const s = readShard(resolve(dir), root, plan, errors);
      if (s === undefined) continue;
      if (!expected.some((p) => p.shard === s.shard)) {
        errors.push(`shard ${s.shard} was not requested by --shards ${args.shards}`);
        continue;
      }
      if (seen.has(s.shard)) errors.push(`shard ${s.shard} came twice: ${seen.get(s.shard)} and ${resolve(dir)}`);
      else {
        seen.set(s.shard, resolve(dir));
        read.push(s);
      }
    }
    for (const p of expected) {
      if (!seen.has(p.shard) && !errors.some((e) => e.startsWith(`shard ${p.shard} (`))) {
        errors.push(`shard ${p.shard} (${p.name}) is missing: no directory has its output`);
      }
    }
    if (errors.length === 0) {
      read.sort((a, b) => a.shard - b.shard);
      const { report, runEnd } = merge(read);
      const outDir = resolve(args.outDir);
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, "vitest-report.json"), JSON.stringify(report));
      writeFileSync(join(outDir, "vitest-run-end.json"), JSON.stringify(runEnd, null, 2));
      const files = read.reduce((n, s) => n + s.report.testResults.length, 0);
      process.stdout.write(`merge-heavy-shards: merged ${read.length} shards, ${files} files, into ${outDir}\n`);
      return 0;
    }
  }
  process.stdout.write(`merge-heavy-shards: FAILED, nothing merged (${errors.length} problem${errors.length === 1 ? "" : "s"})\n`);
  for (const e of errors) process.stdout.write(`  - ${e}\n`);
  return 1;
}

process.exitCode = main();
