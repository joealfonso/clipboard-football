// Action refs must be tags that exist. These were checked against the GitHub API on
// 2026-11-11: the floating majors below exist, but astral-sh/setup-uv stopped publishing
// floating majors after v7, so it must be pinned to a full release tag.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [workflow, pages] = ["ci.yml", "pages.yml"].map((f) => readFileSync(join(root, ".github", "workflows", f), "utf8")) as [string, string];
const refs = [...`${workflow}\n${pages}`.matchAll(/uses:\s*([^\s@]+)@(\S+)/g)].map((m) => ({
  action: m[1] ?? "",
  ref: m[2] ?? "",
}));

const VERIFIED_FLOATING: Record<string, string> = {
  "actions/checkout": "v7",
  "actions/setup-node": "v7",
  "pnpm/action-setup": "v6",
  "gitleaks/gitleaks-action": "v3",
  "actions/upload-artifact": "v7",
  "actions/download-artifact": "v8",
  // The Pages actions: tags checked with git ls-remote on 2026-12-27.
  "actions/configure-pages": "v6",
  "actions/upload-pages-artifact": "v5",
  "actions/deploy-pages": "v5",
};
const FULL_TAG_ONLY = new Set(["astral-sh/setup-uv"]);

describe("CI action refs", () => {
  it("finds the actions in the workflow", () => {
    expect(refs.length).toBeGreaterThan(0);
  });

  it.each(refs)("$action@$ref is a verified tag", ({ action, ref }) => {
    if (FULL_TAG_ONLY.has(action)) {
      expect(ref).toMatch(/^v\d+\.\d+\.\d+$/);
    } else {
      expect(VERIFIED_FLOATING[action]).toBe(ref);
    }
  });
});

// One run per push, and no run on a long-lived branch is ever cancelled. See docs/DECISIONS.md,
// "One CI run per push".
describe("CI triggers and concurrency", () => {
  const LONG_LIVED = ["main", "m1/full-game", "m2/playable"];

  it("runs push only on the long-lived branches, and pull_request on every PR", () => {
    const block = /^on:\n((?: {2}.*\n)+)/m.exec(workflow)?.[1] ?? "";
    const on = block.replace(/^ *#.*\n/gm, "");
    expect(on).toBe(
      `  push:\n    branches: [${LONG_LIVED.join(", ")}]\n` +
        "  pull_request:\n    types: [opened, synchronize, reopened, ready_for_review, labeled]\n" +
        "  workflow_dispatch:\n",
    );
  });

  // See docs/DECISIONS.md, "Heavy tests skip drafts".
  it("skips only the heavy jobs on a draft PR", () => {
    const jobs = workflow.slice(workflow.indexOf("\njobs:\n")).split(/\n(?= {2}[a-z][\w-]*:\n)/).slice(1);
    const names = (list: string[]) => list.map((j) => /^ {2}([\w-]+):/.exec(j)?.[1]);
    expect(names(jobs)).toEqual(["lint", "typecheck", "test-shard", "test", "heavy-plan", "test-heavy-shard", "test-heavy", "pipeline-tests", "gitleaks"]);
    const draftSkipped = jobs.filter((j) => /\n {4}if: .*!github\.event\.pull_request\.draft/.test(j));
    expect(names(draftSkipped)).toEqual(["heavy-plan", "test-heavy-shard", "test-heavy"]);
  });

  it("groups by PR, except on or from a long-lived branch, where each run is its own group", () => {
    const block = /^concurrency:\n((?: {2}.*\n)+)/m.exec(workflow)?.[1] ?? "";
    const folded = block.replace(/\s+/g, " ").trim();
    expect(folded).toBe(
      "group: >- ci-${{ github.event_name == 'pull_request' " +
        `&& !contains(fromJSON('${JSON.stringify(LONG_LIVED).replaceAll(",", ", ")}'), github.head_ref) ` +
        "&& format('pr-{0}', github.event.pull_request.number) " +
        "|| format('run-{0}', github.run_id) }} cancel-in-progress: true",
    );
  });

  it("scans every commit of a PR with gitleaks, not only the action's first 30", () => {
    const job = workflow.slice(workflow.indexOf("\n  gitleaks:\n"));
    expect(job).toMatch(/fetch-depth: 0/);
    expect(job).toMatch(/BASE_SHA: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
    expect(job).toMatch(/HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
    expect(job).toMatch(/run: gitleaks detect .*--exit-code=2 --log-opts="\$BASE_SHA\.\.\$HEAD_SHA"/);
  });
});
