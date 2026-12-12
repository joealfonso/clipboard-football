// CI's heavy shards: which heavy test files each shard runs. Read by
// scripts/test/run-heavy-shard.mjs (one shard's run) and scripts/test/merge-heavy-shards.mjs
// (test-heavy's merge). See docs/DECISIONS.md, "Heavy tests in shards on CI".
//
// test/heavy-shards.json is { shards: [{ name, files, rest? }] }. Shards are numbered from 1 in
// list order; .github/workflows/ci.yml's matrix lists the same numbers. Exactly one shard has
// "rest": true and also runs every heavy file no shard names, so a new heavy file always runs
// somewhere. A named file that is not a heavy test file, or a file named twice, is an error, so
// the plan can't go stale quietly. No dependencies: Node built-ins only.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** The heavy project's include glob; test/heavy-shards.test.ts checks it equals HEAVY in vitest.config.ts. */
export const HEAVY_GLOB = "test/**/*.heavy.test.ts";

export const SHARDS_FILE = "test/heavy-shards.json";

/**
 * Every file HEAVY_GLOB matches under `root`, repo-relative with forward slashes, sorted. A walk,
 * not fs.globSync: vitest's glob matches inside dot-directories and fs.globSync skips them, so a
 * heavy file there would run unsharded but in no shard. A file vitest itself excludes (under
 * node_modules, say) still lands in a shard, whose report then lacks it, and the merge fails.
 */
export function listHeavyFiles(root) {
  const found = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const path = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(path);
      else if (e.isFile() && e.name.endsWith(".heavy.test.ts")) found.push(path);
    }
  };
  if (existsSync(join(root, "test"))) walk("test");
  return found.sort();
}

/**
 * Reads the shard list and checks its shape. Returns { shards, errors }. Checked here: a
 * non-empty shards array; each shard a unique non-empty name, a files array of strings and an
 * optional boolean rest; exactly one rest shard.
 */
export function loadShards(path) {
  if (!existsSync(path)) return { errors: [`heavy shard list not found at ${path}`] };
  let value;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return { errors: [`heavy shard list at ${path} could not be read: ${e.message}`] };
  }
  const shards = value?.shards;
  if (!Array.isArray(shards) || shards.length === 0) {
    return { errors: [`heavy shard list at ${path} needs a non-empty "shards" array`] };
  }
  const errors = [];
  const names = new Set();
  shards.forEach((s, i) => {
    const at = `shard ${i + 1}`;
    if (s === null || typeof s !== "object") {
      errors.push(`${at} is not an object`);
      return;
    }
    if (typeof s.name !== "string" || s.name.trim() === "") errors.push(`${at} needs a non-empty "name"`);
    else if (names.has(s.name)) errors.push(`${at} repeats the name ${JSON.stringify(s.name)}`);
    names.add(s.name);
    if (!Array.isArray(s.files) || s.files.some((f) => typeof f !== "string" || f === "")) {
      errors.push(`${at} needs a "files" array of paths`);
    }
    if (s.rest !== undefined && typeof s.rest !== "boolean") errors.push(`${at}: "rest" must be true or false`);
    const extra = Object.keys(s).filter((k) => k !== "name" && k !== "files" && k !== "rest");
    if (extra.length > 0) errors.push(`${at} has unknown keys: ${extra.join(", ")}`);
  });
  const rest = shards.filter((s) => s?.rest === true).length;
  if (rest !== 1) errors.push(`exactly one shard needs "rest": true; found ${rest}`);
  return errors.length > 0 ? { errors } : { shards, errors };
}

/**
 * Each shard's files against the heavy files on disk. Returns { plan, errors }: plan is
 * [{ shard (from 1), name, files }], files sorted, the rest shard's including every heavy file no
 * shard names. Errors: a named file that is not a heavy test file (moved, renamed, deleted, or
 * not matched by the heavy glob), a file named more than once, a shard left with no files.
 */
export function planShards(shards, heavyFiles) {
  const errors = [];
  const heavy = new Set(heavyFiles);
  const named = new Map();
  shards.forEach((s, i) => {
    for (const f of s.files) {
      if (!heavy.has(f)) errors.push(`shard ${i + 1} (${s.name}) names ${f}, which is not a heavy test file (${HEAVY_GLOB})`);
      if (named.has(f)) errors.push(`${f} is in shard ${named.get(f)} and shard ${i + 1}; each file runs in one shard`);
      else named.set(f, i + 1);
    }
  });
  const unnamed = heavyFiles.filter((f) => !named.has(f));
  const plan = shards.map((s, i) => ({
    shard: i + 1,
    name: s.name,
    files: [...new Set([...s.files, ...(s.rest ? unnamed : [])])].sort(),
  }));
  for (const p of plan) {
    if (p.files.length === 0) errors.push(`shard ${p.shard} (${p.name}) has no files`);
  }
  return { plan, errors };
}

/** loadShards, then planShards against the heavy files under `root`. Returns { plan, errors }. */
export function loadPlan(root, shardsPath = join(root, SHARDS_FILE)) {
  const loaded = loadShards(shardsPath);
  if (loaded.errors.length > 0) return { errors: loaded.errors };
  return planShards(loaded.shards, listHeavyFiles(root));
}
