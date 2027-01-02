// `pnpm test:heavy:local`: the whole heavy suite on one many-core machine, many files at once,
// with one pass or fail. It is `pnpm test:heavy:ci` (scripts/test/run-ci.mjs, the same files,
// timeouts and tracked-failures check) with two differences:
//   - files run side by side, up to vitest's default of one fewer than the machine's cores
//   - the 20 ms drawing-speed budgets (R-C15, SR12) are reported, not asserted, as on CI: this many
//     files at once slows every measurement. packages/app/test/timing-budget.ts reads TIMING_REPORT
//     and writes its lines to that file; they are printed again at the end.
// Every other check still fails the run, other wall-clock ones included.
// See docs/DECISIONS.md, "Heavy tests side by side on one machine".
//
// `--maxWorkers=<n>` is the only option, e.g. `pnpm test:heavy:local --maxWorkers=8` to leave cores
// free. Anything else is refused: a file filter would drop files, and the run could still pass.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2).filter((a) => a !== "--");
const refused = args.filter((a) => !/^--maxWorkers=[1-9]\d*$/.test(a));
if (refused.length > 0) {
  process.stderr.write(`test:heavy:local: only --maxWorkers=<n> is accepted, got ${refused.join(" ")}\n`);
  process.exit(1);
}

const scriptDir = dirname(fileURLToPath(import.meta.url));
const timing = join(mkdtempSync(join(tmpdir(), "vitest-heavy-local-")), "timing.md");
const start = Date.now();

const run = spawnSync(
  process.execPath,
  [
    join(scriptDir, "run-ci.mjs"),
    "--config",
    "vitest.heavy.config.ts",
    "--known-failures",
    "test/known-failures.heavy.json",
    "--fileParallelism",
    ...args,
  ],
  { stdio: "inherit", env: { ...process.env, TIMING_REPORT: timing } },
);
const code = run.status ?? 1;

if (existsSync(timing)) process.stdout.write(`\nDrawing speed (reported only):\n${readFileSync(timing, "utf8")}`);
const minutes = ((Date.now() - start) / 60_000).toFixed(1);
process.stdout.write(`\ntest:heavy:local: ${code === 0 ? "PASSED" : "FAILED"} in ${minutes} min\n`);
process.exitCode = code;
