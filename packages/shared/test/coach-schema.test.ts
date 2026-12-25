// M3 recommendations, A1: data/coach/staff.json parses, and a broken copy does not.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { staffConfigSchema } from "../src/coach-schema";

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

describe("A1: data/coach/staff.json", () => {
  it("parses, is marked designed and ships with AI styles off", () => {
    const c = staffConfigSchema.parse(raw());
    expect(c.designed).toBe(true);
    expect(c.enabled).toBe(false);
  });

  it("holds the approved starting values", () => {
    const c = staffConfigSchema.parse(raw());
    expect(c.stepWeights).toEqual({ "-2": 0.1, "-1": 0.2, "0": 0.4, "1": 0.2, "2": 0.1 });
    expect(c.tiltPerStep).toEqual({ passLean: 0.1, fourthDown: 0.25, blitzLean: 0.2 });
  });

  it("blitzPresets are the presets the caller maps five or more rushers to", () => {
    const callerConfig = JSON.parse(readFileSync(join(repoRoot, "data/caller/config.json"), "utf8")) as { defenseMapping: { presets: Record<string, { rush: string }> } };
    const blitzes = Object.entries(callerConfig.defenseMapping.presets).filter(([, p]) => p.rush.startsWith("ge")).map(([id]) => id);
    expect([...staffConfigSchema.parse(raw()).blitzPresets].sort()).toEqual(blitzes.sort());
  });

  it.each<[string, string[], unknown, RegExp]>([
    ["a weight for a style step of 3", ["stepWeights", "3"], 0, /3/],
    ["a label for a style step of 3", ["offense", "passLean", "steps", "3"], "Air raid", /3/],
    ["a missing style step", ["stepWeights", "2"], undefined, /2/],
    ["a missing offense axis", ["offense", "tempo"], undefined, /tempo/],
    ["a missing defense axis", ["defense", "blitzLean"], undefined, /blitzLean/],
    ["a missing tilt axis", ["tiltPerStep", "fourthDown"], undefined, /fourthDown/],
    ["a missing rating", ["ratings", "scouting"], undefined, /scouting/],
    ["step weights that do not sum to 1", ["stepWeights", "0"], 0.5, /sum to/],
    ["step weights that are not symmetric", ["stepWeights"], { "-2": 0.2, "-1": 0.2, "0": 0.4, "1": 0.1, "2": 0.1 }, /symmetric/],
    ["a centering offset as large as a step", ["centering", "passLean"], -0.1, /smaller than one step/],
    ["a tilt that points the wrong way", ["tiltPerStep", "passLean"], -0.1, /passLean/],
    ["a repeated blitz preset", ["blitzPresets"], ["dimeCover0Blitz", "dimeCover0Blitz"], /repeat/],
    ["a file not marked designed", ["designed"], false, /designed/],
  ])("rejects %s", (_, path, value, message) => {
    const r = staffConfigSchema.safeParse(broken(path, value));
    expect(r.success).toBe(false);
    expect(r.error?.message).toMatch(message);
  });
});
