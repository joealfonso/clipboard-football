// M3 recommendations, A7: packages/sim/src/coach is under the sim's purity rules, and outside the
// calibration import graph. ../imports.test.ts and ../purity.test.ts walk every sim file; this
// checks that coach/ is among them and that a violation there is caught.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { codeFiles } from "../../../../scripts/game/calibrate";
import { REPO } from "../../../../scripts/game/data";

const dir = join(REPO, "packages/sim/src/coach");
const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
const BANNED = /\bzod\b|from "node:|\brequire\(|\bprocess\.|\bwindow\b|\bdocument\b|\bDate\b|\bperformance\b|Math\s*\.\s*random|Math\[/;

describe("A7: packages/sim/src/coach is pure", () => {
  it("no file mentions zod, a Node API, the DOM, a clock or Math.random", () => {
    expect(files).toEqual(expect.arrayContaining(["staff.ts", "style.ts"]));
    for (const f of files) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(BANNED);
  });

  it("the check catches each violation", () => {
    for (const bad of ['import { z } from "zod";', "window.x", "document.body", "Math.random()", 'Math["random"]()']) expect(bad).toMatch(BANNED);
  });

  it("lint passes on the real files and fails on Math.random", async () => {
    const eslint = new ESLint({ cwd: REPO });
    const results = await eslint.lintFiles(["packages/sim/src/coach"]);
    expect(results.length).toBe(files.length);
    expect(results.flatMap((r) => r.messages.map((m) => `${r.filePath}: ${m.message}`))).toEqual([]);
    const [bad] = await eslint.lintText("export const r = (): number => Math.random();\n", { filePath: join(dir, "uses-random.ts") });
    expect(bad?.errorCount).toBeGreaterThan(0);
  }, 30_000);

  it("the style tilts never touch a generator", () => {
    expect(readFileSync(join(dir, "style.ts"), "utf8")).not.toMatch(/from "[^"]*(rng|streams|sample)"/);
  });

  it("no coach file is in the calibration import graph", () => {
    expect(codeFiles().filter((f) => /coach-schema|shared\/src\/coach|sim\/src\/coach\/|scripts\/coach/.test(f))).toEqual([]);
  });
});
