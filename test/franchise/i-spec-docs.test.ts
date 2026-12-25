// M4 milestone I, I4 and the written side of I5 (docs/specs/m4-franchise-core.md), written from the
// spec by test-writer. I4: "docs/MODEL.md has a 'Franchise' section marking every part designed (or
// cited); docs/RULES.md has the Sources rows with status; docs/DECISIONS.md has an entry per
// designed choice here; CLAUDE.md Run has the command." I5: the report gives the four measures and
// the NFL figure (2016-2023), "reported, not gated, and not tuned toward": nothing that builds or
// tunes the game reads the NFL figure. Reads files only; fast.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../scripts/game/data";

const read = (p: string): string => readFileSync(join(REPO, p), "utf8");

/** The text from a heading line to the next heading of the same or a higher level. */
function section(doc: string, heading: string): string {
  const lines = doc.split("\n");
  const i = lines.findIndex((l) => l.trim() === heading);
  expect(i, `${heading} missing`).toBeGreaterThanOrEqual(0);
  const level = heading.indexOf(" ");
  const end = lines.findIndex((l, j) => j > i && /^#+ /.test(l) && l.indexOf(" ") <= level);
  return lines.slice(i + 1, end < 0 ? undefined : end).join("\n");
}

describe("I4: docs/MODEL.md, Franchise", () => {
  const body = section(read("docs/MODEL.md"), "## Franchise");
  const parts = body.split("\n").filter((l) => l.startsWith("- **"));

  it("labels every part, each label designed, cited or mixed; nothing in it is called fitted", () => {
    expect(parts.length).toBeGreaterThanOrEqual(8);
    for (const p of parts) {
      const label = /^- \*\*[^*(]+\(([^)]*)\)\.?\*\*/.exec(p)?.[1] ?? "";
      expect(label, p.slice(0, 60)).toMatch(/designed|cited|mixed/);
      expect(label, p.slice(0, 60)).not.toMatch(/\bfitted\b/);
    }
    expect(body).toMatch(/nothing fitted/i);
  });

  it("covers every franchise data file and the parts the spec builds (league, pool, overall, draft, schedule, standings, playoffs, trades, headless season)", () => {
    for (const f of readdirSync(join(REPO, "data/franchise")).filter((x) => x.endsWith(".json"))) expect(body, f).toContain(`data/franchise/${f}`);
    const names = parts.map((p) => /^- \*\*([^(*]+)/.exec(p)?.[1]?.toLowerCase() ?? "");
    for (const want of ["league", "roster", "pool", "overall", "draft", "schedule", "standings", "playoffs", "trade", "headless"]) {
      expect(names.some((n) => n.includes(want)), want).toBe(true);
    }
  });

  it("says the NFL win-percentage figure is reported only, never fitted or tuned toward", () => {
    expect(body).toMatch(/2016-2023/);
    expect(body).toMatch(/reported only|not tuned|nothing is fitted or tuned/i);
  });
});

describe("I4: docs/RULES.md, the Sources rows with status", () => {
  const spec = read("docs/specs/m4-franchise-core.md");
  const rules = read("docs/RULES.md");
  const specSources = section(spec, "## Sources");

  it("every URL the spec's Sources cite is in RULES.md", () => {
    const urls = [...specSources.matchAll(/https?:\/\/[^\s)]+[^\s).,:]/g)].map((m) => m[0]);
    expect(urls.length).toBeGreaterThanOrEqual(6);
    for (const u of new Set(urls)) expect(rules, u).toContain(u.replace(/\/$/, ""));
  });

  it("has one row per spec source, 1 to 8, each with a status of confirmed or unconfirmed", () => {
    const n = [...specSources.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
    expect(n).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const table = section(rules, "## Franchise roster and sources (M4)");
    for (const i of n) {
      const row = table.split("\n").find((l) => l.startsWith(`| ${i} |`));
      expect(row, `source ${i}`).toBeDefined();
      const cells = (row ?? "").split("|").map((c) => c.trim()).filter((c) => c !== "");
      expect(cells[cells.length - 1], `source ${i} status`).toMatch(/^(confirmed|unconfirmed)/);
    }
  });

  it("the sources the spec marks unconfirmed (7 and 8) stay unconfirmed", () => {
    const table = section(rules, "## Franchise roster and sources (M4)");
    for (const i of [7, 8]) {
      const row = table.split("\n").find((l) => l.startsWith(`| ${i} |`)) ?? "";
      const cells = row.split("|").map((c) => c.trim()).filter((c) => c !== "");
      expect(cells[cells.length - 1]).toMatch(/^unconfirmed/);
    }
  });
});

describe("I4: docs/DECISIONS.md and CLAUDE.md", () => {
  it("DECISIONS.md has a designed entry for the headless season and soak, covering each choice I makes", () => {
    const entry = section(read("docs/DECISIONS.md"), "### Franchise headless season and soak (engineer, 2026-12-01; designed)");
    for (const choice of [/sim:season/, /T00/, /seeds 1 to 100/, /CI slice is seeds 1 to 3/, /sha256/, /[Tt]rades in the soak/, /I5 report's measures/, /2016-2023/, /holdout/]) {
      expect(entry, String(choice)).toMatch(choice);
    }
  });

  it("CLAUDE.md's Run line has `pnpm sim:season -- --seed`, and package.json's script runs the season CLI", () => {
    const run = read("CLAUDE.md").split("\n").find((l) => l.startsWith("- Run:")) ?? "";
    expect(run).toContain("`pnpm sim:season -- --seed");
    const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["sim:season"]).toMatch(/scripts\/franchise\/season\.ts$/);
    expect(existsSync(join(REPO, "scripts/franchise/season.ts"))).toBe(true);
  });
});

describe("I5: the report and the NFL figure", () => {
  const report = read("docs/FRANCHISE_REPORT.md");
  const nfl = JSON.parse(read("data/reference/nfl-win-pct.json")) as { seasons: number[]; teamSeasons: number; winPctSd: number };

  it("docs/FRANCHISE_REPORT.md gives the four measures over the 100 seasons", () => {
    expect(report).toMatch(/100 all-AI franchises/);
    expect(report).toMatch(/SD of team win percentage over 3200 team-seasons[^:]*: 0\.\d{3}/);
    expect(report).toMatch(/Margin SD[^:]*: \d+\.\d{2} points/);
    expect(report).toMatch(/Team spread after the draft \(B14's measure[^)]*\): \d+\.\d{2}/);
    expect(report).toMatch(/champion was a conference's 1 seed in \d+% of seasons/);
    expect(report).toMatch(/reported, not gated, not tuned toward/);
  });

  it("states the NFL figure from data/reference/nfl-win-pct.json, regular seasons 2016 to 2023", () => {
    expect(nfl.seasons).toEqual([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]);
    expect(report).toContain(`NFL, for comparison: ${nfl.winPctSd.toFixed(3)} over ${nfl.teamSeasons} team-seasons, regular seasons 2016 to 2023`);
  });

  it("the report's I2 lines show no failed franchise and no violation", () => {
    expect(report).toContain("Franchises that did not reach a champion: 0.");
    expect(report).toMatch(/Invariant violations[^:]*: 0\./);
  });

  it("not tuned toward: only the soak script reads the NFL figure; no game code, franchise data or tuning script does", () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs|json)$/.test(name) && /nfl-win-pct|data\/reference/.test(readFileSync(p, "utf8"))) hits.push(relative(REPO, p).split(sep).join("/"));
      }
    };
    for (const d of ["packages", "data", "scripts"]) walk(join(REPO, d));
    expect(hits.sort()).toEqual(["scripts/franchise/soak.ts"]);
  });
});
