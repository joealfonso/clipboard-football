// Merges every shard produced by scripts/test/run-test-shard.mjs into one vitest JSON report and
// one run-end record so scripts/test/check-known-failures.mjs checks the whole default test suite
// against test/known-failures.json exactly as an unsharded `pnpm test:ci` run does.
// No dependencies: Node built-ins only.
//
// Usage:
//   node scripts/test/merge-test-shards.mjs --total <n> --out-dir <dir> [--root <dir>] <shard dir>...

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const RUN_END_ARRAYS = ["unhandledErrors", "suiteErrors", "notRun", "failures"];
const REASONS = ["passed", "failed", "interrupted"];

function parseArgs(argv) {
  const args = { total: undefined, outDir: undefined, root: undefined, dirs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--total") args.total = value();
    else if (a === "--out-dir") args.outDir = value();
    else if (a === "--root") args.root = value();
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

function readShard(dir, root, total, errors) {
  const at = `shard directory ${dir}`;
  const meta = readJson(join(dir, "shard.json"));
  const report = readJson(join(dir, "vitest-report.json"));
  const runEnd = readJson(join(dir, "vitest-run-end.json"));
  for (const r of [meta, report, runEnd]) if (r.error) errors.push(`${at}: ${r.error}`);
  if (meta.error || report.error || runEnd.error) return undefined;

  const m = meta.value;
  if (!Number.isInteger(m?.shard) || m.shard < 1 || m.shard > total) {
    errors.push(`${at}: shard ${JSON.stringify(m?.shard)} is not in 1..${total}`);
    return undefined;
  }
  const label = `shard ${m.shard}/${total}`;
  let ok = true;
  if (m.total !== total) {
    errors.push(`${label} ran with total ${JSON.stringify(m.total)}, expected ${total}`);
    ok = false;
  }
  if (m.root !== root) {
    errors.push(`${label} ran in ${m.root}, not ${root}; its paths would not match`);
    ok = false;
  }
  if (m.vitest?.crashed !== false) {
    errors.push(`${label}: vitest did not exit cleanly (${JSON.stringify(m.vitest ?? null)})`);
    ok = false;
  }
  const results = report.value?.testResults;
  if (!Array.isArray(results) || results.length === 0) {
    errors.push(`${label}: its report has no testResults`);
    return undefined;
  }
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
  return ok ? { shard: m.shard, report: report.value, runEnd: re } : undefined;
}

function merge(shards) {
  const reports = shards.map((s) => s.report);
  const report = { testResults: reports.flatMap((r) => r.testResults) };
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
    process.stderr.write(`merge-test-shards: ${e.message}\n`);
    return 1;
  }
  const total = Number(args.total);
  if (!Number.isInteger(total) || total < 1 || args.outDir === undefined || args.dirs.length === 0) {
    process.stderr.write("merge-test-shards: give --total <n>, --out-dir <dir> and the shard directories\n");
    return 1;
  }
  const root = resolve(args.root ?? resolve(scriptDir, "..", ".."));
  const errors = [];
  const read = [];
  const seen = new Map();
  for (const dir of args.dirs) {
    const s = readShard(resolve(dir), root, total, errors);
    if (s === undefined) continue;
    if (seen.has(s.shard)) errors.push(`shard ${s.shard} came twice: ${seen.get(s.shard)} and ${resolve(dir)}`);
    else {
      seen.set(s.shard, resolve(dir));
      read.push(s);
    }
  }
  for (let n = 1; n <= total; n++) {
    if (!seen.has(n) && !errors.some((e) => e.startsWith(`shard ${n}/${total}`))) {
      errors.push(`shard ${n}/${total} is missing: no directory has its output`);
    }
  }
  const fileSeen = new Map();
  for (const s of read) {
    for (const r of s.report.testResults) {
      const f = toRepoPath(root, String(r?.name ?? ""));
      const prev = fileSeen.get(f);
      if (prev !== undefined) errors.push(`${f} appeared in both shard ${prev} and shard ${s.shard}`);
      else fileSeen.set(f, s.shard);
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
    process.stdout.write(`merge-test-shards: merged ${read.length} shards, ${files} files, into ${outDir}\n`);
    return 0;
  }
  process.stdout.write(`merge-test-shards: FAILED, nothing merged (${errors.length} problem${errors.length === 1 ? "" : "s"})\n`);
  for (const e of errors) process.stdout.write(`  - ${e}\n`);
  return 1;
}

process.exitCode = main();
