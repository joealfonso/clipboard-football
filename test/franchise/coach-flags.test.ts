// The franchise scripts say in their printed output when they didn't play with the default coaches:
// `--no-clock-sense` and `--coach-styles` (scripts/franchise/data.ts), and write no committed file then.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { coachedFor, coachNote, loadFranchise } from "../../scripts/franchise/data";
import { draftFranchise } from "../../scripts/franchise/season";
import { DIGESTS_FILE, renderReport, soakReport } from "../../scripts/franchise/soak";
import { REPO } from "../../scripts/game/data";

vi.setConfig({ testTimeout: 120_000 });

const run = (script: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } =>
  spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", `scripts/franchise/${script}.ts`, ...args], { cwd: REPO, encoding: "utf8" });

describe("a franchise script's coaches", () => {
  it("are named when they aren't the default", () => {
    expect([[], ["--no-clock-sense"], ["--coach-styles"], ["--count", "3", "--coach-styles", "--no-clock-sense"]].map(coachNote)).toEqual(["", ", clock sense off", ", coach styles on", ", clock sense off, coach styles on"]);
  });

  it("--coach-styles changes the franchise's setting and nothing else", () => {
    const s = draftFranchise(loadFranchise(), 1);
    expect(coachedFor(s, ["--count", "3"])).toBe(s);
    expect(coachedFor(s, ["--coach-styles"])).toEqual({ ...s, settings: { ...s.settings, coachStyles: true } });
    expect(s.settings.coachStyles).toBe(false);
  });

  it("the soak's report has a line for them, and is the committed text without one", () => {
    const text = (coaches?: string): string => renderReport(soakReport([]), 1, null, false, coaches);
    expect(text("")).toBe(text());
    expect(text()).not.toContain("coaches:");
    expect(text("clock sense off")).toBe(text().replace("Simulated leagues only.\n", "Simulated leagues only.\n\nNot the committed report's coaches: clock sense off.\n"));
  });

  it("the soak prints that line with --no-clock-sense", () => {
    const r = run("soak", "--count", "1", "--no-clock-sense");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("\nNot the committed report's coaches: clock sense off.\n");
    expect(r.stderr).toContain("seed 1, clock sense off: ok");
  });

  it.each([
    ["soak", "--no-clock-sense", "--digests", DIGESTS_FILE],
    ["soak", "--coach-styles", "--digests", DIGESTS_FILE],
    ["soak", "--coach-styles", "--report", "docs/FRANCHISE_REPORT.md"],
    ["stats-report", "--no-clock-sense", "--report", "docs/FRANCHISE_REPORT.md"],
  ])("%s %s refuses %s", (script, flag, option, file) => {
    const was = readFileSync(join(REPO, file), "utf8");
    const r = run(script, "--count", "1", flag, option, file);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${flag} writes no`);
    expect(readFileSync(join(REPO, file), "utf8")).toBe(was);
  });
});
