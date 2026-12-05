// Checks a vitest JSON report against a tracked-failures list: test/known-failures.json for the
// default project, test/known-failures.heavy.json for vitest.heavy.config.ts.
// See docs/DECISIONS.md, "Tracked motion failures and the leak locks".
//
// Usage:
//   node scripts/test/check-known-failures.mjs <report.json> --run-end <run-end.json>
//     [--list <known-failures.json>]  default: test/known-failures.json in this repo
//     [--timing <timing-budgets.json>] wall-clock budget tests, below; default: none
//     [--root <dir>]                 the absolute file paths in both inputs are made relative
//                                     to this; default: this repo's root
// <report.json> is vitest's JSON report; <run-end.json> is written in the same run by
// scripts/test/run-end-reporter.mjs. scripts/test/run-ci.mjs (pnpm test:ci) passes both.
//
// Each list entry is { file, name, reason, since, decision, expect }. file is repo-relative,
// name is the JSON report's fullName, and both must match exactly. expect pins why the test
// fails today: { message, actualLines? }, the first error's message (this repo's root written
// as <root>) and, when the error carries an actual value (toEqual on a list of offenders, say),
// that value's lines. A tracked test that fails any other way fails the check, with both texts
// and a ready-to-paste pin shown, so a change in a tracked failure, better or worse, means an
// explicit list update.
//
// Exits 1 when:
//   - the list is malformed, or the report or run-end record is missing, unreadable or empty
//   - a test file failed to load, or a file or describe block errored outside a test (a
//     beforeAll or afterAll that threw), or an error was thrown outside any test
//   - the run was interrupted, or a test that should have run did not (skipped or pending)
//   - a failed test is not on the list (nor on the --timing list)
//   - a listed test is not in the report (the list has gone stale), occurs more than once in it,
//     or failed in a way its pin doesn't match
// A listed test that failed as pinned is a warning; a listed test that passed is a notice that
// it can come off the list. Neither blocks.
//
// Wall-clock budgets (--timing <list.json>, test/timing-budgets.heavy.json for the heavy project):
// tests that assert a wall-clock budget, which shared CI runners are too noisy to gate. See
// docs/DECISIONS.md, "Wall-clock budgets gate locally, not in CI". Each entry is
// { file, name, reason, decision, messagePattern }; file and name match as above, and
// messagePattern is a regular expression the failure's message must match in full (the budget
// assertion's own message, e.g. "expected 21.3 to be less than or equal to 20"). A listed test
// that misses its budget is a warning and does not block; one that passes prints nothing (it is
// not a "can come off" notice: the budget still gates locally, in `pnpm test:heavy`). A listed
// test blocks, as a tracked one does, when it is not in the report, is in it more than once or
// did not run, and also when it failed any other way than its budget assertion: anything but
// exactly one error named AssertionError whose message matches messagePattern (a thrown error, a
// timeout, which vitest reports as a plain Error, or another assertion in the same test, such as
// a count). Load errors and hook errors block before any of this, as above. A test can't be on
// both lists.
//
// No dependencies: Node built-ins only.

import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));

function out(line) {
  process.stdout.write(`${line}\n`);
}

// GitHub Actions workflow commands: https://docs.github.com/en/actions/reference/workflow-commands-for-github-actions
function escapeData(s) {
  return String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
function escapeProperty(s) {
  return escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
}
function annotation(kind, { file, line, title }, message) {
  const props = [];
  if (file) props.push(`file=${escapeProperty(file)}`);
  if (line) props.push(`line=${escapeProperty(line)}`);
  if (title) props.push(`title=${escapeProperty(title)}`);
  return `::${kind}${props.length ? ` ${props.join(",")}` : ""}::${escapeData(message)}`;
}

function parseArgs(argv) {
  const args = { report: undefined, list: undefined, timing: undefined, root: undefined, runEnd: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--list") args.list = value();
    else if (a === "--timing") args.timing = value();
    else if (a === "--root") args.root = value();
    else if (a === "--run-end") args.runEnd = value();
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else if (args.report === undefined) args.report = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  return args;
}

function readJson(path, what) {
  if (!existsSync(path)) return { error: `${what} not found at ${path}` };
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    return { error: `${what} at ${path} could not be read: ${e.message}` };
  }
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return { error: `${what} at ${path} is not valid JSON: ${e.message}` };
  }
}

function toRepoPath(root, filePath) {
  const abs = isAbsolute(filePath) ? filePath : resolve(root, filePath);
  return relative(root, abs).split(sep).join("/");
}

const LIST_FIELDS = ["file", "name", "reason", "since", "decision"];

function checkPinShape(pin) {
  if (pin === null || typeof pin !== "object") return 'needs an "expect" object';
  if (typeof pin.message !== "string" || pin.message === "") return 'needs "expect.message", a non-empty string';
  if (pin.actualLines !== undefined && (!Array.isArray(pin.actualLines) || pin.actualLines.some((l) => typeof l !== "string"))) {
    return '"expect.actualLines" must be an array of strings';
  }
  const extra = Object.keys(pin).filter((k) => k !== "message" && k !== "actualLines");
  if (extra.length > 0) return `"expect" has unknown keys: ${extra.join(", ")}`;
  return undefined;
}

// The pin a failure gives: its message with this repo's root written as <root>, and the lines
// of its actual value when it has one (vitest pretty-prints objects and arrays).
function pinOf(error, root) {
  const unroot = (s) => String(s).split(root).join("<root>");
  const pin = { message: unroot(error?.message ?? "") };
  if (error && error.actual !== undefined) {
    const actual = typeof error.actual === "string" ? error.actual : JSON.stringify(error.actual);
    pin.actualLines = unroot(actual).split("\n");
  }
  return pin;
}

function samePin(a, b) {
  return JSON.stringify(a) === JSON.stringify({ message: b.message, ...(b.actualLines ? { actualLines: b.actualLines } : {}) });
}

function indent(text) {
  return text
    .split("\n")
    .map((l) => `      ${l}`)
    .join("\n");
}
function showPin(pin) {
  const parts = [`message: ${pin.message}`];
  if (pin.actualLines) parts.push(`actual (${pin.actualLines.length} lines):\n${pin.actualLines.join("\n")}`);
  return indent(parts.join("\n"));
}

function loadList(path) {
  const { value, error } = readJson(path, "Tracked-failures list");
  if (error) return { errors: [error] };
  if (!Array.isArray(value)) return { errors: [`Tracked-failures list at ${path} must be a JSON array`] };
  const errors = [];
  const seen = new Set();
  value.forEach((entry, i) => {
    if (entry === null || typeof entry !== "object") {
      errors.push(`list entry ${i} is not an object`);
      return;
    }
    for (const field of LIST_FIELDS) {
      if (typeof entry[field] !== "string" || entry[field].trim() === "") {
        errors.push(`list entry ${i} (${JSON.stringify(entry.name ?? "")}) needs a non-empty "${field}"`);
      }
    }
    const pinProblem = checkPinShape(entry.expect);
    if (pinProblem) errors.push(`list entry ${i} (${JSON.stringify(entry.name ?? "")}) ${pinProblem}`);
    const key = `${entry.file}\u0000${entry.name}`;
    if (seen.has(key)) errors.push(`list entry ${i} is a duplicate: ${entry.file} > ${entry.name}`);
    seen.add(key);
  });
  return { entries: value, errors };
}

const TIMING_FIELDS = ["file", "name", "reason", "decision", "messagePattern"];

function loadTimingList(path) {
  const { value, error } = readJson(path, "Wall-clock budget list");
  if (error) return { errors: [error] };
  if (!Array.isArray(value)) return { errors: [`Wall-clock budget list at ${path} must be a JSON array`] };
  const errors = [];
  const seen = new Set();
  const entries = [];
  value.forEach((entry, i) => {
    if (entry === null || typeof entry !== "object") {
      errors.push(`timing entry ${i} is not an object`);
      return;
    }
    const label = `timing entry ${i} (${JSON.stringify(entry.name ?? "")})`;
    for (const field of TIMING_FIELDS) {
      if (typeof entry[field] !== "string" || entry[field].trim() === "") errors.push(`${label} needs a non-empty "${field}"`);
    }
    const extra = Object.keys(entry).filter((k) => !TIMING_FIELDS.includes(k));
    if (extra.length > 0) errors.push(`${label} has unknown keys: ${extra.join(", ")}`);
    let pattern;
    if (typeof entry.messagePattern === "string" && entry.messagePattern.trim() !== "") {
      try {
        pattern = new RegExp(`^(?:${entry.messagePattern})$`);
      } catch (e) {
        errors.push(`${label} has a "messagePattern" that is not a valid regular expression: ${e.message}`);
      }
    }
    const key = `${entry.file}\u0000${entry.name}`;
    if (seen.has(key)) errors.push(`timing entry ${i} is a duplicate: ${entry.file} > ${entry.name}`);
    seen.add(key);
    entries.push({ ...entry, pattern });
  });
  return { entries, errors };
}

function check({ reportPath, listPath, timingPath, root, runEndPath }) {
  const listName = toRepoPath(root, listPath);
  const lines = [];
  const errors = [];
  const say = (l) => lines.push(l);

  const list = loadList(listPath);
  if (list.errors.length > 0) {
    for (const e of list.errors) errors.push(e);
    return { lines, errors, code: 1 };
  }
  const entries = list.entries;

  let timingEntries = [];
  let timingName;
  if (timingPath !== undefined) {
    timingName = toRepoPath(root, timingPath);
    const timing = loadTimingList(timingPath);
    if (timing.errors.length > 0) {
      for (const e of timing.errors) errors.push(e);
      return { lines, errors, code: 1 };
    }
    timingEntries = timing.entries;
    const tracked = new Set(entries.map((e) => `${e.file}\u0000${e.name}`));
    for (const t of timingEntries) {
      if (tracked.has(`${t.file}\u0000${t.name}`)) errors.push(`On both ${listName} and ${timingName}, it can be on only one: ${t.file} > ${t.name}`);
    }
    if (errors.length > 0) return { lines, errors, code: 1 };
  }

  const report = readJson(reportPath, "vitest JSON report");
  if (report.error) {
    errors.push(`${report.error}. vitest probably crashed before it finished the run.`);
    return { lines, errors, code: 1 };
  }
  const data = report.value;
  if (data === null || typeof data !== "object" || !Array.isArray(data.testResults)) {
    errors.push(`vitest JSON report at ${reportPath} has no testResults array`);
    return { lines, errors, code: 1 };
  }

  // The run-end record carries what the JSON report leaves out: unhandled errors, errors in
  // describe-level hooks, tests that never ran, each failure's message and actual value, and
  // whether the run was interrupted.
  const runEnd = readJson(runEndPath, "Run-end record");
  if (runEnd.error) {
    errors.push(`${runEnd.error}. vitest did not reach the end of the run.`);
    return { lines, errors, code: 1 };
  }
  const { reason, unhandledErrors, suiteErrors, notRun: testsNotRun, failures } = runEnd.value ?? {};
  for (const [field, value] of Object.entries({ unhandledErrors, suiteErrors, notRun: testsNotRun, failures })) {
    if (!Array.isArray(value)) {
      errors.push(`Run-end record at ${runEndPath} has no ${field} array (written by an older run-end-reporter.mjs?)`);
      return { lines, errors, code: 1 };
    }
  }
  if (reason === "interrupted") errors.push("The vitest run was interrupted, so the report is partial.");
  for (const u of unhandledErrors) {
    const msg = `Unhandled error outside any test: ${u?.name ?? "Error"}: ${u?.message ?? "(no message)"}`;
    say(annotation("error", { title: "Unhandled error" }, msg));
    errors.push(msg);
  }
  for (const s of suiteErrors) {
    const file = toRepoPath(root, String(s.file ?? ""));
    for (const e of s.errors ?? []) {
      const msg = `${file} > ${s.suite}: errored outside a test (a hook?): ${e?.name ?? "Error"}: ${e?.message ?? "(no message)"}`;
      say(annotation("error", { file, title: "Error outside a test" }, msg));
      errors.push(msg);
    }
  }
  for (const t of testsNotRun) {
    const file = toRepoPath(root, String(t.file ?? ""));
    const msg = `${file} > ${t.name}: should have run but ended ${t.state}`;
    say(annotation("error", { file, title: "Test did not run" }, msg));
    errors.push(msg);
  }
  const failureErrors = new Map();
  for (const f of failures) {
    const key = `${toRepoPath(root, String(f.file ?? ""))}\u0000${f.name}`;
    if (!failureErrors.has(key)) failureErrors.set(key, []);
    failureErrors.get(key).push(f.errors ?? []);
  }

  // Index every test by file plus full name. The same name can repeat in one file
  // (it.each with a fixed title), so keep every status.
  const statuses = new Map();
  const failedTests = [];
  let total = 0;
  for (const file of data.testResults) {
    const repoFile = toRepoPath(root, String(file.name ?? ""));
    const assertions = Array.isArray(file.assertionResults) ? file.assertionResults : [];
    const failedHere = assertions.filter((a) => a.status === "failed");
    const message = typeof file.message === "string" ? file.message.trim() : "";
    // vitest puts the file's own error (a load error, a throw at collection, a failing
    // file-level hook) in message; test failures never go there.
    if (message !== "" || (file.status === "failed" && failedHere.length === 0)) {
      const msg = `${repoFile} failed to load or errored outside a test: ${message || "(no message, but the file failed with no failed test)"}`;
      say(annotation("error", { file: repoFile, title: "Test file error" }, msg));
      errors.push(msg);
    }
    for (const a of assertions) {
      total++;
      const key = `${repoFile}\u0000${a.fullName}`;
      if (!statuses.has(key)) statuses.set(key, []);
      statuses.get(key).push(a.status);
      if (a.status === "failed") failedTests.push({ file: repoFile, name: a.fullName, line: a.location?.line });
    }
  }
  if (total === 0) {
    errors.push(`vitest JSON report at ${reportPath} has zero tests`);
    return { lines, errors, code: 1 };
  }

  const listed = new Map(entries.map((e) => [`${e.file}\u0000${e.name}`, e]));
  const timed = new Set(timingEntries.map((e) => `${e.file}\u0000${e.name}`));

  // A failed timing-listed test is judged below, against its budget pattern.
  const unlisted = failedTests.filter((t) => !listed.has(`${t.file}\u0000${t.name}`) && !timed.has(`${t.file}\u0000${t.name}`));
  for (const t of unlisted) {
    const msg = `Failed and not on the tracked list: ${t.file} > ${t.name}`;
    say(annotation("error", { file: t.file, line: t.line, title: "Untracked test failure" }, msg));
    errors.push(msg);
  }

  let trackedFailed = 0;
  const canComeOff = [];
  const stale = [];
  const notRun = [];
  const duplicated = [];
  const mismatched = [];
  for (const e of entries) {
    const key = `${e.file}\u0000${e.name}`;
    const s = statuses.get(key);
    if (s === undefined) {
      stale.push(e);
      continue;
    }
    if (s.length > 1) {
      // Two tests share the listed file and name: the entry can't say which one it tracks.
      duplicated.push({ e, n: s.length });
      continue;
    }
    if (s.includes("failed")) {
      const recorded = failureErrors.get(key);
      const errs = recorded?.length === 1 ? recorded[0] : undefined;
      if (errs === undefined || errs.length !== 1) {
        mismatched.push({ e, got: undefined, why: errs === undefined ? "the run-end record has no failure for it" : `it failed with ${errs.length} errors, the pin covers one` });
        continue;
      }
      const got = pinOf(errs[0], root);
      if (!samePin(got, e.expect)) {
        mismatched.push({ e, got });
        continue;
      }
      trackedFailed++;
      const t = failedTests.find((f) => f.file === e.file && f.name === e.name);
      say(
        annotation(
          "warning",
          { file: e.file, line: t?.line, title: "Tracked failure" },
          `${e.name} (tracked since ${e.since}: ${e.reason}; ${e.decision})`,
        ),
      );
    } else if (s.every((x) => x === "passed")) {
      canComeOff.push(e);
      say(
        annotation(
          "notice",
          { file: e.file, title: "Tracked test now passes" },
          `${e.name} passes and can come off ${listName}`,
        ),
      );
    } else {
      // Skipped or todo: the test no longer runs, so the list no longer checks it.
      notRun.push({ e, s });
    }
  }
  for (const e of stale) {
    const msg = `Listed in ${listName} but not in the report (renamed, moved or deleted?): ${e.file} > ${e.name}`;
    say(annotation("error", { file: e.file, title: "Stale tracked failure" }, msg));
    errors.push(msg);
  }
  for (const { e, s } of notRun) {
    const msg = `Listed in ${listName} but did not run (${[...new Set(s)].join(", ")}): ${e.file} > ${e.name}`;
    say(annotation("error", { file: e.file, title: "Tracked test did not run" }, msg));
    errors.push(msg);
  }
  for (const { e, n } of duplicated) {
    const msg = `Listed in ${listName} but ${n} tests in the report have this file and name, so the entry is ambiguous: ${e.file} > ${e.name}`;
    say(annotation("error", { file: e.file, title: "Ambiguous tracked failure" }, msg));
    errors.push(msg);
  }
  for (const { e, got, why } of mismatched) {
    say(annotation("error", { file: e.file, title: "Tracked test fails differently" }, `${e.name} no longer fails as pinned`));
    let msg = `Tracked test fails differently from its pin: ${e.file} > ${e.name}\n    pinned:\n${showPin(e.expect)}`;
    if (got) {
      msg += `\n    this run:\n${showPin(got)}`;
      msg += `\n    if this change is understood and accepted, the new pin is:\n      "expect": ${JSON.stringify(got)}`;
    } else {
      msg += `\n    this run: ${why}`;
    }
    errors.push(msg);
  }

  // Wall-clock budgets: a miss warns, a pass is silent, anything else about the entry blocks.
  const timing = { missed: 0, passed: 0, stale: 0, ambiguous: 0, other: 0, notRun: 0 };
  for (const e of timingEntries) {
    const key = `${e.file}\u0000${e.name}`;
    const s = statuses.get(key);
    if (s === undefined) {
      timing.stale++;
      const msg = `Listed in ${timingName} but not in the report (renamed, moved or deleted?): ${e.file} > ${e.name}`;
      say(annotation("error", { file: e.file, title: "Stale wall-clock budget entry" }, msg));
      errors.push(msg);
      continue;
    }
    if (s.length > 1) {
      timing.ambiguous++;
      const msg = `Listed in ${timingName} but ${s.length} tests in the report have this file and name, so the entry is ambiguous: ${e.file} > ${e.name}`;
      say(annotation("error", { file: e.file, title: "Ambiguous wall-clock budget entry" }, msg));
      errors.push(msg);
      continue;
    }
    if (s[0] === "passed") {
      timing.passed++;
      continue;
    }
    if (s[0] !== "failed") {
      timing.notRun++;
      const msg = `Listed in ${timingName} but did not run (${s[0]}): ${e.file} > ${e.name}`;
      say(annotation("error", { file: e.file, title: "Wall-clock budget test did not run" }, msg));
      errors.push(msg);
      continue;
    }
    const t = failedTests.find((f) => f.file === e.file && f.name === e.name);
    const recorded = failureErrors.get(key);
    const errs = recorded?.length === 1 ? recorded[0] : undefined;
    const err = errs?.length === 1 ? errs[0] : undefined;
    const message = String(err?.message ?? "");
    if (err !== undefined && err.name === "AssertionError" && e.pattern.test(message)) {
      timing.missed++;
      say(
        annotation(
          "warning",
          { file: e.file, line: t?.line, title: "Wall-clock budget missed (not gated in CI)" },
          `${e.name}: ${message} (${e.reason}; ${e.decision})`,
        ),
      );
      continue;
    }
    timing.other++;
    const why =
      errs === undefined
        ? "the run-end record has no failure for it"
        : errs.length !== 1
          ? `it failed with ${errs.length} errors, a budget miss is one`
          : err.name !== "AssertionError"
            ? `it threw ${err.name}: ${message}`
            : `its assertion message doesn't match the budget's messagePattern ${JSON.stringify(e.messagePattern)}: ${message}`;
    const msg = `Wall-clock budget test failed in a way other than its budget: ${e.file} > ${e.name}: ${why}`;
    say(annotation("error", { file: e.file, line: t?.line, title: "Wall-clock budget test failed otherwise" }, msg));
    errors.push(msg);
  }

  say("");
  say(
    `Tracked failures: ${entries.length} listed, ${trackedFailed} failed as pinned, ${mismatched.length} failed differently, ` +
      `${canComeOff.length} passed (can come off the list), ${stale.length} stale, ${duplicated.length} ambiguous, ${notRun.length} did not run.`,
  );
  if (timingPath !== undefined) {
    say(
      `Wall-clock budgets: ${timingEntries.length} listed, ${timing.missed} missed (warned, not gated in CI), ${timing.passed} passed, ` +
        `${timing.other} failed otherwise, ${timing.stale} stale, ${timing.ambiguous} ambiguous, ${timing.notRun} did not run.`,
    );
  }
  say(`Tests in report: ${total}. Untracked failures: ${unlisted.length}.`);
  return { lines, errors, code: errors.length > 0 ? 1 : 0 };
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`check-known-failures: ${e.message}\n`);
    return 2;
  }
  if (args.report === undefined || args.runEnd === undefined) {
    process.stderr.write("check-known-failures: give a vitest JSON report and --run-end <run-end.json>\n");
    return 1;
  }
  const repoRoot = resolve(scriptDir, "..", "..");
  const root = resolve(args.root ?? repoRoot);
  const result = check({
    reportPath: resolve(args.report),
    listPath: resolve(args.list ?? resolve(repoRoot, "test", "known-failures.json")),
    timingPath: args.timing === undefined ? undefined : resolve(args.timing),
    root,
    runEndPath: resolve(args.runEnd),
  });
  for (const l of result.lines) out(l);
  if (result.code !== 0) {
    out("");
    out(`check-known-failures: FAILED (${result.errors.length} problem${result.errors.length === 1 ? "" : "s"})`);
    for (const e of result.errors) out(`  - ${e}`);
  } else {
    out("check-known-failures: OK");
  }
  return result.code;
}

process.exitCode = main();
