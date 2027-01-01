// One shard of CI's default test suite: runs `vitest run --shard=<shard>/<total>` with the JSON
// report and run-end reporter, writing to --out-dir:
//   vitest-report.json
//   vitest-run-end.json
//   shard.json
// Tracked failures are checked once on the merged report in the `test` job (merge-test-shards.mjs
// + check-known-failures.mjs), so this exits 0 whenever vitest ran cleanly (exit 0 or 1) and 1 on
// a crash or invalid arguments. No dependencies: Node built-ins only.
//
// Usage:
//   node scripts/test/run-test-shard.mjs --shard <k> --total <n> --out-dir <dir> [--root <dir>]

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { describeExit, runVitest } from "./vitest-run.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { shard: undefined, total: undefined, outDir: undefined, root: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--shard") args.shard = value();
    else if (a === "--total") args.total = value();
    else if (a === "--out-dir") args.outDir = value();
    else if (a === "--root") args.root = value();
    else throw new Error(`unexpected argument ${a}`);
  }
  return args;
}

function fail(message) {
  process.stderr.write(`run-test-shard: ${message}\n`);
  return 1;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    return fail(e.message);
  }
  if (args.shard === undefined || args.total === undefined || args.outDir === undefined) {
    return fail("give --shard <k>, --total <n> and --out-dir <dir>");
  }
  const shard = Number(args.shard);
  const total = Number(args.total);
  if (!Number.isInteger(total) || total < 1) return fail(`bad --total ${args.total}`);
  if (!Number.isInteger(shard) || shard < 1 || shard > total) {
    return fail(`--shard ${args.shard} must be 1 to ${total}`);
  }

  const root = resolve(args.root ?? resolve(scriptDir, "..", ".."));
  const outDir = resolve(args.outDir);
  if (existsSync(outDir) && readdirSync(outDir).length > 0) return fail(`--out-dir ${outDir} is not empty`);
  mkdirSync(outDir, { recursive: true });

  process.stdout.write(`Test shard ${shard}/${total}\n`);
  const { result, crashed } = runVitest({
    root,
    report: join(outDir, "vitest-report.json"),
    runEnd: join(outDir, "vitest-run-end.json"),
    args: ["--shard", `${shard}/${total}`],
  });
  writeFileSync(
    join(outDir, "shard.json"),
    `${JSON.stringify(
      {
        shard,
        total,
        root,
        vitest: { status: result.status, signal: result.signal, error: result.error?.message ?? null, crashed },
      },
      null,
      2,
    )}\n`,
  );
  process.stdout.write(
    `\nvitest exited with ${describeExit(result)}. Tracked failures are checked on the merged run in test, not here.\n`,
  );
  if (crashed) return fail(`vitest did not exit cleanly (${describeExit(result)}), failing the shard.`);
  return 0;
}

process.exitCode = main();
