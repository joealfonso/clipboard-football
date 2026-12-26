// M3 recommendations, A1 (docs/specs/m3-recommendations.md), written from the spec. Adds only what
// coach-schema.test.ts misses: each mirrored pair of step weights on its own, a near-1 sum, every
// axis missing from every section, and the loader (not just the schema) refusing a bad file.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseStaffData, staffConfigSchema } from "../src/coach-schema";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
type Json = Record<string, unknown>;
const raw = (): Json => JSON.parse(readFileSync(join(repoRoot, "data/coach/staff.json"), "utf8")) as Json;

/** A fresh copy with the value at `path` replaced (undefined removes it). */
function broken(path: string[], value: unknown): Json {
  const file = raw();
  let at = file;
  for (const k of path.slice(0, -1)) at = at[k] as Json;
  const last = path[path.length - 1] as string;
  if (value === undefined) delete at[last];
  else at[last] = value;
  return file;
}

const weights = (a: number, b: number, c: number, d: number, e: number): Json => ({ "-2": a, "-1": b, "0": c, "1": d, "2": e });
const axisSteps = { "-2": "a", "-1": "b", "0": "c", "1": "d", "2": "e" };

const bad: [string, string[], unknown][] = [
  ["only the one-step weights asymmetric", ["stepWeights"], weights(0.1, 0.25, 0.4, 0.15, 0.1)],
  ["only the two-step weights asymmetric", ["stepWeights"], weights(0.15, 0.2, 0.4, 0.2, 0.05)],
  ["symmetric step weights summing to 0.999", ["stepWeights", "0"], 0.399],
  ["symmetric step weights summing to 1.2", ["stepWeights", "0"], 0.6],
  ["a style step of -3 in the weights", ["stepWeights", "-3"], 0],
  ["a style step of 3 on the blitz axis", ["defense", "blitzLean", "steps", "3"], "All out"],
  ["an axis without a label for one step", ["offense", "fourthDown", "steps"], { "-2": "a", "-1": "b", "0": "c", "1": "d" }],
  ["an extra axis", ["offense", "trickPlays"], { label: "Tricks", steps: axisSteps }],
  ...(["passLean", "fourthDown", "tempo"].map((a) => [`no offense ${a} axis`, ["offense", a], undefined]) as [string, string[], unknown][]),
  ...(["passLean", "fourthDown", "blitzLean"].flatMap((a) => [
    [`no tiltPerStep.${a}`, ["tiltPerStep", a], undefined],
    [`no centering.${a}`, ["centering", a], undefined],
  ]) as [string, string[], unknown][]),
  ["no defense section", ["defense"], undefined],
  ["no step weights", ["stepWeights"], undefined],
];

describe("A1: bad copies of data/coach/staff.json", () => {
  const engine = { ratings: { curve: [] }, names: { designed: true, note: "", first: ["A"], last: ["B"] } } as unknown as Parameters<typeof parseStaffData>[1];

  it("the untouched file passes the schema and the loader", () => {
    expect(staffConfigSchema.safeParse(raw()).success).toBe(true);
    expect(() => parseStaffData(raw(), engine)).not.toThrow();
  });

  it.each(bad)("rejects %s", (_, path, value) => {
    expect(staffConfigSchema.safeParse(broken(path, value)).success).toBe(false);
    expect(() => parseStaffData(broken(path, value), engine)).toThrow();
  });
});
