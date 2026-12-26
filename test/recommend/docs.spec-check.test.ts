// F5 and F6 of docs/specs/m3-recommendations.md: MODEL.md labels every factor as the code does and
// never calls the matchup factor data, DECISIONS.md records each designed choice, CLAUDE.md points there.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FACTOR_LABELS } from "../../packages/shared/src/recommend";
import { REPO } from "../../scripts/game/data";

const text = (f: string): string => readFileSync(join(REPO, f), "utf8");
/** The body of a `## heading`, up to the next one. */
function section(doc: string, heading: string): string {
  const [, body] = doc.split(`\n## ${heading}\n`);
  return body?.split("\n## ")[0] ?? "";
}

describe("F5: MODEL.md", () => {
  const recommendations = section(text("docs/MODEL.md"), "Recommendations");
  const coordinators = section(text("docs/MODEL.md"), "Coordinators");

  it("labels each factor fitted, designed or mixed, as the code does", () => {
    const rows = [...recommendations.matchAll(/^\| `(\w+)` \| (\w+) \|$/gm)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual(Object.entries(FACTOR_LABELS));
  });

  it("labels every part of both sections, and coordinators designed", () => {
    expect(coordinators).toMatch(/^\n\*\*Designed\*\*/);
    const parts = `${coordinators}${recommendations}`.split("\n").filter((l) => l.startsWith("- **"));
    expect(parts.length).toBeGreaterThan(10);
    for (const p of parts) expect(p).toMatch(/^- \*\*[^*]*\([^)]*(fitted|designed|mixed)[^)]*\)\.?\*\*/);
  });

  it("says the matchup table is designed and never that it comes from data", () => {
    expect(recommendations).toContain("The matchup table is designed, not data.");
    for (const line of recommendations.split("\n").filter((l) => /matchup/i.test(l))) expect(line).not.toMatch(/data-derived|matchup (?:factor|table|part) is (?:fitted|mixed)/i);
  });
});

describe("F5: DECISIONS.md, one entry per designed choice", () => {
  const entries = new Map(
    section(text("docs/DECISIONS.md"), "M3 recommendations")
      .split("\n### ")
      .slice(1)
      .map((e) => [e.slice(0, e.indexOf("\n")), e] as const),
  );
  it.each([
    ["score formula", "Recommendation score, perceived edges and order", /score = weights\.situation/],
    ["starting values", "Recommendation score, perceived edges and order", /starting values/],
    ["error model", "Recommendation score, perceived edges and order", /sigma 1 at rating 0/],
    ["error stream", "Recommendation score, perceived edges and order", /stream is keyed by/],
    ["value convention", "What a call is worth to the recommender", /expected points of the next snap/],
    ["estimator", "Tendency groups, kinds of situation and Scouting", /pseudo-count/],
    ["staff streams", "Coordinators come from a stream of their own", /one stream per coordinator/],
  ])("%s", (_choice, heading, says) => {
    expect(entries.get(heading)).toMatch(says);
    expect(entries.get(heading)).toMatch(/^- Date: \d{4}-\d\d-\d\d .*designed/m);
  });
});

describe("F6: CLAUDE.md", () => {
  it("has one project note that points to the spec and its decisions", () => {
    const notes = section(text("CLAUDE.md"), "Project notes").split("\n").filter((l) => l.includes("m3-recommendations.md"));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("docs/DECISIONS.md");
  });
});
