// One vitest run with the reporters the tracked-failures check reads: the default reporter for
// the log, the JSON report at `report`, and scripts/test/run-end-reporter.mjs's record at
// `runEnd`. Shared by scripts/test/run-ci.mjs (pnpm test:ci, pnpm test:heavy:ci) and
// scripts/test/run-heavy-shard.mjs (CI's heavy shards), so both run vitest the same way.

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import process from "node:process";

/**
 * Runs `vitest run` in `root` with `args` after the reporters. Returns spawnSync's result and
 * `crashed`: true when vitest did not exit 0 (all passed) or 1 (some test failed), so a signal,
 * a spawn error or any other code. vitest exits non-zero whenever a test fails, tracked or not,
 * so its code decides nothing else.
 */
export function runVitest({ root, report, runEnd, args }) {
  const vitestBin = join(root, "node_modules", "vitest", "vitest.mjs");
  const result = spawnSync(
    process.execPath,
    [
      vitestBin,
      "run",
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${report}`,
      "--reporter=./scripts/test/run-end-reporter.mjs",
      ...args,
    ],
    { cwd: root, stdio: "inherit", env: { ...process.env, KNOWN_FAILURES_RUN_END: runEnd } },
  );
  const crashed =
    result.error !== undefined || result.signal !== null || (result.status !== 0 && result.status !== 1);
  return { result, crashed };
}

/** How vitest ended, for the log. */
export function describeExit(result) {
  if (result.error !== undefined) return `spawn error ${result.error.message}`;
  return result.signal ? `signal ${result.signal}` : `code ${result.status}`;
}
