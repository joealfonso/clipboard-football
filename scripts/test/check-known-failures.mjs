// Checks a vitest JSON report against the tracked-failures list, test/known-failures.json.
// See docs/DECISIONS.md, "Tracked motion failures and the leak locks".
//
// Usage:
//   node scripts/test/check-known-failures.mjs <report.json>
//     [--list <known-failures.json>]  default: test/known-failures.json in this repo
//     [--root <dir>]                  the report's absolute file paths are made relative to
//                                     this; default: this repo's root
//     [--run-end <run-end.json>]      written by scripts/test/run-end-reporter.mjs; when given,
//                                     a missing file, an interrupted run or any unhandled error fails
//
// Exits 1 when the report is missing, unreadable or empty, when a test file failed to load or
// errored outside a test, when a failed test is not on the list, or when a listed test is not
// in the report (the list has gone stale). A listed test that failed is a warning; a listed
// test that passed is a notice that it can come off the list. Neither blocks.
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
  const args = { report: undefined, list: undefined, root: undefined, runEnd: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--list") args.list = value();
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
    const key = `${entry.file}\u0000${entry.name}`;
    if (seen.has(key)) errors.push(`list entry ${i} is a duplicate: ${entry.file} > ${entry.name}`);
    seen.add(key);
  });
  return { entries: value, errors };
}

function check({ reportPath, listPath, root, runEndPath }) {
  const lines = [];
  const errors = [];
  const say = (l) => lines.push(l);

  const list = loadList(listPath);
  if (list.errors.length > 0) {
    for (const e of list.errors) errors.push(e);
    return { lines, errors, code: 1 };
  }
  const entries = list.entries;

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

  // The run-end sidecar carries what the JSON reporter leaves out: unhandled errors and
  // whether the run was interrupted.
  if (runEndPath !== undefined) {
    const runEnd = readJson(runEndPath, "Run-end record");
    if (runEnd.error) {
      errors.push(`${runEnd.error}. vitest did not reach the end of the run.`);
    } else {
      const { reason, unhandledErrors } = runEnd.value ?? {};
      if (reason === "interrupted") errors.push("The vitest run was interrupted, so the report is partial.");
      if (!Array.isArray(unhandledErrors)) {
        errors.push(`Run-end record at ${runEndPath} has no unhandledErrors array`);
      } else {
        for (const u of unhandledErrors) {
          const msg = `Unhandled error outside any test: ${u?.name ?? "Error"}: ${u?.message ?? "(no message)"}`;
          say(annotation("error", { title: "Unhandled error" }, msg));
          errors.push(msg);
        }
      }
    }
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

  const unlisted = failedTests.filter((t) => !listed.has(`${t.file}\u0000${t.name}`));
  for (const t of unlisted) {
    const msg = `Failed and not on the tracked list: ${t.file} > ${t.name}`;
    say(annotation("error", { file: t.file, line: t.line, title: "Untracked test failure" }, msg));
    errors.push(msg);
  }

  let trackedFailed = 0;
  const canComeOff = [];
  const stale = [];
  const notRun = [];
  for (const e of entries) {
    const s = statuses.get(`${e.file}\u0000${e.name}`);
    if (s === undefined) {
      stale.push(e);
      continue;
    }
    if (s.includes("failed")) {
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
          `${e.name} passes and can come off test/known-failures.json`,
        ),
      );
    } else {
      // Skipped or todo: the test no longer runs, so the list no longer checks it.
      notRun.push({ e, s });
    }
  }
  for (const e of stale) {
    const msg = `Listed in test/known-failures.json but not in the report (renamed, moved or deleted?): ${e.file} > ${e.name}`;
    say(annotation("error", { file: e.file, title: "Stale tracked failure" }, msg));
    errors.push(msg);
  }
  for (const { e, s } of notRun) {
    const msg = `Listed in test/known-failures.json but did not run (${[...new Set(s)].join(", ")}): ${e.file} > ${e.name}`;
    say(annotation("error", { file: e.file, title: "Tracked test did not run" }, msg));
    errors.push(msg);
  }

  say("");
  say(
    `Tracked failures: ${entries.length} listed, ${trackedFailed} failed as tracked, ` +
      `${canComeOff.length} passed (can come off the list), ${stale.length} stale, ${notRun.length} did not run.`,
  );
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
  if (args.report === undefined) {
    process.stderr.write("check-known-failures: give the path to a vitest JSON report\n");
    return 1;
  }
  const repoRoot = resolve(scriptDir, "..", "..");
  const root = resolve(args.root ?? repoRoot);
  const result = check({
    reportPath: resolve(args.report),
    listPath: resolve(args.list ?? resolve(repoRoot, "test", "known-failures.json")),
    root,
    runEndPath: args.runEnd === undefined ? undefined : resolve(args.runEnd),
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
