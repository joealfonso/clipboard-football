// Live play spike: the shipping build's save check ignores the spike (docs/specs/spike-live-play-sim.md,
// "Amendments from the milestone 1 and 2 review"). simCodeHash is the same with and without the live
// sim and its schema, an edit to them leaves it alone, and an edit to any other sim file still moves it.

import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SIM_HASH_EXCLUDES, simCodeHash } from "../vite.config";

const repo = join(import.meta.dirname, "../../..");
const roots: string[] = [];

/** A temp repo root holding copies of the two hashed source trees, optionally without the live files. */
function copyRoot(withLive: boolean): string {
  const root = mkdtempSync(join(tmpdir(), "live-hash-"));
  roots.push(root);
  for (const dir of ["packages/sim/src", "packages/shared/src"]) cpSync(join(repo, dir), join(root, dir), { recursive: true });
  if (!withLive) for (const p of SIM_HASH_EXCLUDES) rmSync(join(root, p), { recursive: true, force: true });
  return root;
}

afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

describe("simCodeHash leaves out the live spike", () => {
  it("excludes exactly the live sim folder and the live schema, and both exist", () => {
    expect([...SIM_HASH_EXCLUDES]).toEqual(["packages/sim/src/live", "packages/shared/src/live-schema.ts"]);
    for (const p of SIM_HASH_EXCLUDES) expect(existsSync(join(repo, p)), p).toBe(true);
  });

  it("is the same with and without the live files, and an edit to them does not move it", () => {
    const withLive = copyRoot(true);
    const without = copyRoot(false);
    for (const p of SIM_HASH_EXCLUDES) expect(existsSync(join(without, p)), p).toBe(false);
    const h = simCodeHash(repo);
    expect(simCodeHash(withLive)).toBe(h);
    expect(simCodeHash(without)).toBe(h);
    appendFileSync(join(withLive, "packages/sim/src/live/step.ts"), "\n// an edit\n");
    appendFileSync(join(withLive, "packages/shared/src/live-schema.ts"), "\n// an edit\n");
    expect(simCodeHash(withLive)).toBe(h);
  });

  it("an edit to any other sim or shared file still changes it", () => {
    const a = copyRoot(true);
    appendFileSync(join(a, "packages/sim/src/rng.ts"), "\n// an edit\n");
    expect(simCodeHash(a)).not.toBe(simCodeHash(repo));
    const b = copyRoot(true);
    appendFileSync(join(b, "packages/shared/src/engine.ts"), "\n// an edit\n");
    expect(simCodeHash(b)).not.toBe(simCodeHash(repo));
  });
});
