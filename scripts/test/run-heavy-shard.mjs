// One of CI's heavy shards: runs the shard's heavy test files with vitest.heavy.config.ts (one
// file at a time, as in `pnpm test:heavy:ci`) and writes, to --out-dir:
//   vitest-report.json     vitest's JSON report
//   vitest-run-end.json    scripts/test/run-end-reporter.mjs's record
//   shard.json             { shard, name, root, files, vitest: { status, signal, error, crashed } }
// It does not check tracked failures: a shard only sees its own files, so test/known-failures.heavy.json
// entries for other shards would read as stale. test-heavy merges every shard's output
// (scripts/test/merge-heavy-shards.mjs) and runs scripts/test/check-known-failures.mjs once on the
// whole run. So this exits 0 when vitest ran to its end, failed tests or not, and 1 when vitest
// crashed (a signal, or a code other than 0 or 1) or the shard plan is wrong.
// See docs/DECISIONS.md, "Heavy tests in shards on CI".
//
// Usage:
//   node scripts/test/run-heavy-shard.mjs --shard <n> --out-dir <dir>
//   node scripts/test/run-heavy-shard.mjs --plan      prints every shard's files as JSON, runs nothing
//     [--root <dir>]  the repo to plan against; default: this repo

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { loadPlan } from "./heavy-shards.mjs";
import { describeExit, runVitest } from "./vitest-run.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { shard: undefined, outDir: undefined, root: undefined, plan: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--shard") args.shard = value();
    else if (a === "--out-dir") args.outDir = value();
    else if (a === "--root") args.root = value();
    else if (a === "--plan") args.plan = true;
    else throw new Error(`unexpected argument ${a}`);
  }
  return args;
}

function fail(message) {
  process.stderr.write(`run-heavy-shard: ${message}\n`);
  return 1;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    return fail(e.message);
  }
  const root = resolve(args.root ?? resolve(scriptDir, "..", ".."));
  const { plan, errors } = loadPlan(root);
  if (errors.length > 0) return fail(`the shard plan is wrong:\n  - ${errors.join("\n  - ")}`);
  if (args.plan) {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return 0;
  }

  if (args.shard === undefined || args.outDir === undefined) return fail("give --shard <n> and --out-dir <dir>");
  const n = Number(args.shard);
  const shard = plan.find((p) => p.shard === n);
  if (shard === undefined) return fail(`no shard ${args.shard}; test/heavy-shards.json has shards 1 to ${plan.length}`);

  // A fresh directory, so files left from an earlier run are never uploaded as this one's.
  const outDir = resolve(args.outDir);
  if (existsSync(outDir) && readdirSync(outDir).length > 0) return fail(`--out-dir ${outDir} is not empty`);
  mkdirSync(outDir, { recursive: true });

  process.stdout.write(`Heavy shard ${shard.shard} (${shard.name}), ${shard.files.length} files:\n${shard.files.map((f) => `  ${f}\n`).join("")}\n`);
  const { result, crashed } = runVitest({
    root,
    report: join(outDir, "vitest-report.json"),
    runEnd: join(outDir, "vitest-run-end.json"),
    args: ["--config", "vitest.heavy.config.ts", ...shard.files],
  });
  writeFileSync(
    join(outDir, "shard.json"),
    `${JSON.stringify(
      {
        shard: shard.shard,
        name: shard.name,
        root,
        files: shard.files,
        vitest: { status: result.status, signal: result.signal, error: result.error?.message ?? null, crashed },
      },
      null,
      2,
    )}\n`,
  );
  process.stdout.write(
    `\nvitest exited with ${describeExit(result)}. Tracked failures are checked on the whole run in test-heavy, not here.\n`,
  );
  if (crashed) return fail(`vitest did not exit cleanly (${describeExit(result)}), failing the shard.`);
  return 0;
}

process.exitCode = main();
