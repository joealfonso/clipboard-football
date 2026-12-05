// `pnpm test:ci`: runs the suite once with the default and JSON reporters, then always runs
// scripts/test/check-known-failures.mjs on the report and exits with its code. vitest exits
// non-zero whenever a test fails, tracked or not, so its own code decides nothing here, except
// that a crash (a signal, or a code other than 0 or 1) always fails.
// See docs/DECISIONS.md, "Tracked motion failures and the leak locks".
//
// Extra arguments go to vitest, e.g. `pnpm test:ci -- --no-fsModuleCache`, except two this
// script keeps for itself: `--known-failures <list.json>` (or `--known-failures=<list.json>`),
// the tracked-failures list to check against, test/known-failures.json by default, and
// `--timing <list.json>` (or `--timing=<list.json>`), the wall-clock budget tests whose miss
// warns instead of blocking, none by default (docs/DECISIONS.md, "Wall-clock budgets gate
// locally, not in CI"). Each vitest project has its own lists, so a run's stale check only sees
// its own entries: `pnpm test:heavy:ci` passes `--config vitest.heavy.config.ts --known-failures
// test/known-failures.heavy.json --timing test/timing-budgets.heavy.json`.
// The report is written to a fresh temp directory, so a report left over from an earlier run is
// never read.

import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, "..", "..");
const outDir = mkdtempSync(join(tmpdir(), "vitest-ci-"));
const report = join(outDir, "vitest-report.json");
const runEnd = join(outDir, "vitest-run-end.json");

// Take --known-failures and --timing out of the arguments; everything else goes to vitest.
const vitestArgs = [];
let listPath;
let timingPath;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--known-failures" || a === "--timing") {
    const v = argv[++i];
    if (v === undefined) {
      process.stderr.write(`test:ci: ${a} needs a path\n`);
      process.exit(1);
    }
    if (a === "--timing") timingPath = v;
    else listPath = v;
  } else if (a.startsWith("--known-failures=")) {
    listPath = a.slice("--known-failures=".length);
  } else if (a.startsWith("--timing=")) {
    timingPath = a.slice("--timing=".length);
  } else {
    vitestArgs.push(a);
  }
}

const vitestBin = join(root, "node_modules", "vitest", "vitest.mjs");
const vitest = spawnSync(
  process.execPath,
  [
    vitestBin,
    "run",
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${report}`,
    "--reporter=./scripts/test/run-end-reporter.mjs",
    ...vitestArgs,
  ],
  { cwd: root, stdio: "inherit", env: { ...process.env, KNOWN_FAILURES_RUN_END: runEnd } },
);

const crashed =
  vitest.error !== undefined || vitest.signal !== null || (vitest.status !== 0 && vitest.status !== 1);
process.stdout.write(
  `\nvitest exited with ${vitest.signal ? `signal ${vitest.signal}` : `code ${vitest.status}`}; report: ${report}\n\n`,
);

const check = spawnSync(
  process.execPath,
  [
    join(scriptDir, "check-known-failures.mjs"),
    report,
    "--run-end",
    runEnd,
    ...(listPath === undefined ? [] : ["--list", resolve(root, listPath)]),
    ...(timingPath === undefined ? [] : ["--timing", resolve(root, timingPath)]),
  ],
  { cwd: root, stdio: "inherit" },
);

let code = check.status ?? 1;
if (crashed) {
  process.stdout.write(
    `test:ci: vitest did not exit cleanly (${vitest.error?.message ?? vitest.signal ?? `code ${vitest.status}`}), failing the run.\n`,
  );
  code = 1;
}
process.exitCode = code;
