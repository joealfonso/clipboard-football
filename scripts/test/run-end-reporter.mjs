// A vitest reporter that records what the JSON reporter leaves out, for
// scripts/test/check-known-failures.mjs. It writes one JSON file, named in
// KNOWN_FAILURES_RUN_END, with:
//   reason            how the run ended: "passed", "failed" or "interrupted"
//   unhandledErrors   errors thrown outside any test
//   suiteErrors       every file or describe block with an error of its own (a beforeAll or
//                     afterAll that threw); in a file that also has a failed test, the JSON
//                     report shows nothing for these
//   notRun            every test whose mode is "run" that ended neither passed nor failed
//                     (skipped because its describe's beforeAll threw, say)
//   failures          every failed test with each error's message and actual value, which the
//                     JSON report doesn't carry; the tracked failures' pins are checked on these
// scripts/test/run-ci.mjs sets KNOWN_FAILURES_RUN_END; without it the reporter does nothing.

import { writeFileSync } from "node:fs";
import process from "node:process";

// The JSON reporter's fullName: the describe titles and the test title, joined by spaces.
function fullName(node) {
  const names = [];
  for (let p = node.parent; p && p.type === "suite"; p = p.parent) names.push(p.name);
  names.reverse();
  return node.name ? [...names, node.name].join(" ") : names.join(" ");
}

function plainError(e) {
  const out = { name: e?.name ?? "Error", message: e?.message ?? String(e) };
  if (e && typeof e === "object" && "actual" in e && e.actual !== undefined) out.actual = e.actual;
  return out;
}

export default class RunEndReporter {
  onTestRunEnd(testModules, unhandledErrors, reason) {
    const out = process.env.KNOWN_FAILURES_RUN_END;
    if (!out) return;
    const suiteErrors = [];
    const notRun = [];
    const failures = [];
    for (const m of testModules) {
      const file = m.moduleId;
      const own = m.errors();
      if (own.length > 0) suiteErrors.push({ file, suite: "(the file itself)", errors: own.map(plainError) });
      for (const s of m.children.allSuites()) {
        const errs = s.errors();
        if (errs.length > 0) suiteErrors.push({ file, suite: fullName(s), errors: errs.map(plainError) });
      }
      for (const t of m.children.allTests()) {
        const r = t.result();
        if (r.state === "failed") {
          failures.push({ file, name: fullName(t), errors: (r.errors ?? []).map(plainError) });
        } else if (t.options.mode === "run" && r.state !== "passed") {
          notRun.push({ file, name: fullName(t), state: r.state });
        }
      }
    }
    const record = {
      reason,
      unhandledErrors: (unhandledErrors ?? []).map((e) => ({ ...plainError(e), stack: e?.stack ?? "" })),
      suiteErrors,
      notRun,
      failures,
    };
    writeFileSync(out, JSON.stringify(record, null, 2));
  }
}
