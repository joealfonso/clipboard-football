// Live play spike, milestone 1: criterion 1.8, the first speed numbers for both modes are in the
// report (docs/PERF.md's measurements log), with the command and machine, as the spec's Speed
// section asks: mean, median and p99 microseconds per play, headless and recorded.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../caller/load-data";

const perf = readFileSync(join(repoRoot, "docs/PERF.md"), "utf8");
const entry = perf.split("\n- ").find((e) => /live play spike/i.test(e) && /milestone 1/i.test(e)) ?? "";

describe("1.8 first speed numbers in docs/PERF.md", () => {
  it("has a live play spike milestone 1 entry with the command and machine", () => {
    expect(entry).not.toBe("");
    expect(entry).toContain("scripts/live/speed.ts");
    expect(entry).toMatch(/darwin arm64/);
  });

  it.each(["headless", "recorded"])("gives %s mean, median and p99 microseconds per play", (mode) => {
    const line = entry.split("\n").find((l) => l.toLowerCase().includes(`${mode}:`)) ?? "";
    for (const stat of ["mean", "median", "p99"]) expect(line, `${mode} ${stat}`).toMatch(new RegExp(`${stat} [0-9][0-9,.]* (us|microseconds)`));
  });

  it("gives the season and 10,000-game projections, with passes priced at 2x", () => {
    expect(entry).toMatch(/per season/);
    expect(entry).toMatch(/10,000 games/);
    expect(entry).toMatch(/2x/);
  });
});
