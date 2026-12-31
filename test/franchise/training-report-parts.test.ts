// training-report.ts reads its parts from files: the numbers it writes and reports must come from
// games played with clock sense on, as the app plays them (docs/specs/m2-ai-coach-clock.md).

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { REPO } from "../../scripts/game/data";

vi.setConfig({ testTimeout: 120_000 });

let dir = "";
beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), "training-parts-"))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (args: readonly string[]): { status: number | null; stderr: string } =>
  spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "scripts/franchise/training-report.ts", ...args], { cwd: REPO, encoding: "utf8" });

/** Tune parts under different centerings, so a missing refusal stops at the next check and writes nothing. */
const parts = (...marks: readonly (string | undefined)[]): string[] =>
  marks.map((clockSense, i) => {
    const file = join(dir, `${marks.join("-")}-${i}.json`);
    writeFileSync(file, JSON.stringify({ mode: "tune", ...(clockSense === undefined ? {} : { clockSense }), centering: { i }, first: 100_001 + i, count: 1, factors: {}, seeds: [], trainingSha256: String(i) }));
    return file;
  });

describe("training-report.ts parts", () => {
  it.each([
    ["off", ["off", "off"]],
    ["on, off", ["on", "off"]],
    ["on, not recorded", ["on", undefined]],
  ] as const)("report and center --write refuse parts marked %s", (marks, clock) => {
    const training = join(REPO, "data/franchise/training.json");
    const was = readFileSync(training, "utf8");
    for (const args of [["report", ...parts(...clock)], ["center", ...parts(...clock), "--write"]]) {
      const r = run(args);
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain(`need every part played with clock sense on; these have: ${marks}`);
    }
    expect(readFileSync(training, "utf8")).toBe(was);
  });

  it("parts played with coach styles: report takes no mix, center --write takes none", () => {
    const training = join(REPO, "data/franchise/training.json");
    const was = readFileSync(training, "utf8");
    const styled = (name: string, marks: readonly boolean[]): string[] =>
      parts(...marks.map(() => "on")).map((f, i) => {
        const to = join(dir, `${name}-${i}.json`);
        writeFileSync(to, JSON.stringify({ ...(JSON.parse(readFileSync(f, "utf8")) as object), coachStyles: marks[i] }));
        return to;
      });
    expect(run(["report", ...styled("mixed", [true, false])]).stderr).toContain("mix coach styles on and off");
    expect(run(["report", ...styled("all", [true, true])]).stderr).toContain("different training.json files");
    expect(run(["center", ...styled("tuned", [true, true]), "--write"]).stderr).toContain("played without coach styles");
    expect(readFileSync(training, "utf8")).toBe(was);
  });

  it("parts played with it on get past that check", () => {
    expect(run(["report", ...parts("on", "on")]).stderr).toContain("different training.json files");
    expect(run(["center", ...parts("on", "on"), "--write"]).stderr).toContain("different centerings");
  });
});
