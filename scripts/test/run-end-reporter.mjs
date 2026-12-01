// A vitest reporter that records how the run ended, for scripts/test/check-known-failures.mjs.
// vitest's JSON reporter leaves out unhandled errors (thrown outside any test) and whether the
// run was interrupted, so this writes both to the file named in KNOWN_FAILURES_RUN_END.
// scripts/test/run-ci.mjs sets that variable; without it the reporter does nothing.

import { writeFileSync } from "node:fs";
import process from "node:process";

export default class RunEndReporter {
  onTestRunEnd(_testModules, unhandledErrors, reason) {
    const out = process.env.KNOWN_FAILURES_RUN_END;
    if (!out) return;
    const errors = (unhandledErrors ?? []).map((e) => ({
      name: e?.name ?? "Error",
      message: e?.message ?? String(e),
      stack: e?.stack ?? "",
    }));
    writeFileSync(out, JSON.stringify({ reason, unhandledErrors: errors }, null, 2));
  }
}
