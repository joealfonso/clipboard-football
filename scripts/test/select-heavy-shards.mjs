// Selects which heavy shards (test/heavy-shards.json) need to run for a CI event.
// On push to long-lived branches, workflow_dispatch, or PRs carrying the `run-heavy` label, all
// shards run (partial: false). On normal pull requests, changed file paths are mapped conservatively
// to the heavy shard domains they can affect; any unknown or core engine/harness path triggers all
// shards. No dependencies: Node built-ins only.
//
// Usage:
//   node scripts/test/select-heavy-shards.mjs --all [--root <dir>]
//   node scripts/test/select-heavy-shards.mjs --base <sha> --head <sha> [--labels <json>] [--root <dir>]
//   node scripts/test/select-heavy-shards.mjs --files <path>... [--labels <json>] [--root <dir>]
// Prints JSON: { shards: number[], partial: boolean, reason: string }

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { loadPlan } from "./heavy-shards.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));

const NO_HEAVY_EXACT = new Set([
  ".gitignore",
  ".gitattributes",
  ".nvmrc",
  "LICENSE",
  "DATA_LICENSE.md",
  "data/teams/places.json",
  "data/teams/colors.json",
  "data/teams/codes.json",
  "packages/app/index.html",
]);

const NO_HEAVY_PREFIXES = [
  "docs/",
  "pipeline/",
  "packages/shared/display/",
  "packages/app/public/",
  "packages/app/test/",
  "packages/shared/test/",
];

const MOTION_UI_FILES = new Set([
  "packages/app/src/ui/motion.ts",
  "packages/app/src/ui/timeline.ts",
  "packages/app/src/ui/sideline.ts",
  "packages/app/src/ui/templates.ts",
  "packages/app/src/ui/routes.ts",
]);

const RECOMMEND_UI_FILES = new Set([
  "packages/app/src/ui/advice.ts",
  "packages/app/src/ui/home.ts",
  "packages/app/src/ui/why.ts",
]);

/** Maps one repo-relative changed path to heavy shard names, or "all" when every shard must run. */
export function shardsForFile(file) {
  const f = file.replace(/\\/g, "/");
  if (f.endsWith(".md")) return [];
  if (NO_HEAVY_EXACT.has(f)) return [];
  if (NO_HEAVY_PREFIXES.some((p) => f.startsWith(p))) return [];
  if (f.startsWith("packages/app/src/") && f.endsWith(".css")) return [];

  // UI files: only motion/timeline/templates and advice/home/why feed heavy tests.
  if (f.startsWith("packages/app/src/ui/")) {
    if (MOTION_UI_FILES.has(f)) return ["tackler", "routes", "rest"];
    if (RECOMMEND_UI_FILES.has(f)) return ["recommend"];
    return [];
  }
  if (f === "packages/app/src/engine/wpText.ts") return ["franchise-season"];
  if (f === "packages/app/src/engine/advice.ts") return ["recommend"];
  if (f === "packages/app/src/engine/session.ts") return ["recommend", "rest"];
  if (f === "packages/app/src/engine/types.ts") return ["tackler", "routes", "rest"];

  // Domain-scoped sim, data, scripts, and tests.
  if (
    f.startsWith("packages/sim/src/franchise/") ||
    f.startsWith("packages/sim/test/franchise/") ||
    f.startsWith("packages/shared/src/franchise") ||
    f.startsWith("data/franchise/") ||
    f.startsWith("scripts/franchise/") ||
    f.startsWith("test/franchise/") ||
    f.startsWith("test/fixtures/franchise-")
  ) {
    return ["franchise", "franchise-season"];
  }
  if (
    f.startsWith("packages/sim/src/recommend/") ||
    f.startsWith("packages/sim/test/recommend/") ||
    f.startsWith("data/recommend/") ||
    f.startsWith("data/coach/") ||
    f.startsWith("scripts/recommend/") ||
    f.startsWith("test/recommend/")
  ) {
    return ["recommend"];
  }
  if (
    f.startsWith("packages/sim/src/live/") ||
    f.startsWith("packages/sim/test/live/") ||
    f.startsWith("packages/shared/src/live") ||
    f.startsWith("data/live/") ||
    f.startsWith("scripts/live/") ||
    f.startsWith("test/live/")
  ) {
    return ["rest"];
  }
  if (f === "data/ui/motion.json" || f.startsWith("test/game/") || f.startsWith("test/m2/")) {
    return ["tackler", "routes", "rest"];
  }

  // Conservative fallback: core engine, shared engine/play schemas, calibration data, CI/test harness, etc.
  return "all";
}

function parseArgs(argv) {
  const args = { all: false, base: undefined, head: undefined, labels: [], files: null, root: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--all") args.all = true;
    else if (a === "--base") args.base = value();
    else if (a === "--head") args.head = value();
    else if (a === "--root") args.root = value();
    else if (a === "--labels") {
      const parsed = JSON.parse(value());
      args.labels = Array.isArray(parsed) ? parsed.map((x) => (typeof x === "string" ? x : String(x?.name ?? ""))) : [];
    } else if (a === "--files") {
      args.files = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) args.files.push(argv[++i]);
    } else throw new Error(`unexpected argument ${a}`);
  }
  return args;
}

function changedFiles(root, base, head) {
  const r = spawnSync("git", ["diff", "--name-only", `${base}...${head}`], { cwd: root, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git diff failed: ${r.stderr || r.stdout}`);
  return r.stdout
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`select-heavy-shards: ${e.message}\n`);
    return 1;
  }
  const root = resolve(args.root ?? resolve(scriptDir, "..", ".."));
  const { plan, errors } = loadPlan(root);
  if (errors.length > 0) {
    process.stderr.write(`select-heavy-shards: shard plan error: ${errors.join("; ")}\n`);
    return 1;
  }
  const allShards = plan.map((p) => p.shard);
  const byName = new Map(plan.map((p) => [p.name, p.shard]));

  if (args.all) {
    process.stdout.write(`${JSON.stringify({ shards: allShards, partial: false, reason: "full heavy run (--all)" })}\n`);
    return 0;
  }
  if (args.labels.includes("run-heavy")) {
    process.stdout.write(`${JSON.stringify({ shards: allShards, partial: false, reason: "PR has run-heavy label" })}\n`);
    return 0;
  }

  let files;
  if (args.files !== null) {
    files = args.files;
  } else if (args.base !== undefined && args.head !== undefined) {
    try {
      files = changedFiles(root, args.base, args.head);
    } catch (e) {
      // If git diff fails (shallow clone, etc.), fail safe by running all shards.
      process.stderr.write(`select-heavy-shards: ${e.message}; falling back to all shards\n`);
      process.stdout.write(`${JSON.stringify({ shards: allShards, partial: false, reason: "git diff unavailable; running all shards" })}\n`);
      return 0;
    }
  } else {
    process.stderr.write("select-heavy-shards: give --all, --files ..., or --base <sha> --head <sha>\n");
    return 1;
  }

  const chosen = new Set();
  for (const f of files) {
    const names = shardsForFile(f);
    if (names === "all") {
      process.stdout.write(`${JSON.stringify({ shards: allShards, partial: false, reason: `${f} requires all heavy shards` })}\n`);
      return 0;
    }
    for (const name of names) {
      const n = byName.get(name);
      if (n === undefined) {
        // Unknown shard name in rules: fail safe to all shards.
        process.stdout.write(`${JSON.stringify({ shards: allShards, partial: false, reason: `unmapped shard ${name}; running all shards` })}\n`);
        return 0;
      }
      chosen.add(n);
    }
  }
  const shards = [...chosen].sort((a, b) => a - b);
  const partial = shards.length > 0 && shards.length < allShards.length;
  const reason =
    shards.length === 0
      ? `no heavy shards needed for ${files.length} changed file(s)`
      : `selected shard(s) ${shards.join(",")} for ${files.length} changed file(s)`;
  process.stdout.write(`${JSON.stringify({ shards, partial, reason })}\n`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
