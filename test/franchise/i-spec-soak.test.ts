// M4 milestone I, I2 and I5 (docs/specs/m4-franchise-core.md), written from the spec by test-writer.
// I2: "CI runs a fixed slice of 3 and matches committed digests." This file checks what the
// engineer's slice test cannot show about itself: that a pinned digest is a hash of the whole state
// (recomputed here from an independently drafted franchise), so any change to the state breaks the
// match; that the pinned digests are not constant; and that the slice runs in the default project.
// I5: the report's four measures, computed here by hand on made-up soak rows, and one real soak
// franchise's rows (seed 1) checked for what the measures assume: 32 team-seasons of 17 games, a tie
// as half a win, 272 margins, a champion seeded 1 to 7. One soak franchise and one draft run here.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseState } from "../../packages/shared/src/franchise";
import { loadFranchise } from "../../scripts/franchise/data";
import { draftFranchise } from "../../scripts/franchise/season";
import { CI_SLICE, DIGESTS_FILE, nflReference, renderReport, soakFranchise, soakReport } from "../../scripts/franchise/soak";
import type { FranchiseDigests, SoakFranchise, SoakTeamSeason } from "../../scripts/franchise/soak";
import { REPO } from "../../scripts/game/data";
import { HEAVY } from "../../vitest.config";

const LONG = 600_000;
const data = loadFranchise();
const pinned = (JSON.parse(readFileSync(join(REPO, DIGESTS_FILE), "utf8")) as { franchises: FranchiseDigests[] }).franchises;
const sha = (s: FranchiseState): string => createHash("sha256").update(JSON.stringify(s)).digest("hex");

let drafted: FranchiseState;
let soak: SoakFranchise;

beforeAll(() => {
  drafted = draftFranchise(data, 1);
  soak = soakFranchise(data, 1);
}, LONG);

describe("I2: the committed digests can catch a change", () => {
  it("the fixture holds the CI slice's 3 seeds, each with three distinct sha256 digests, none shared between seeds", () => {
    expect(CI_SLICE).toBe(3);
    expect(pinned).toHaveLength(3);
    const all = pinned.flatMap((d) => [d.drafted, d.regularSeason, d.final]);
    for (const h of all) expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(all).size).toBe(all.length);
  });

  it("seed 1's pinned draft digest is the sha256 of the whole drafted state, so changing any part of it fails the match", () => {
    const want = pinned.find((d) => d.seed === 1) as FranchiseDigests;
    expect(sha(drafted)).toBe(want.drafted);
    expect(soak.digests.drafted).toBe(want.drafted);
    // One team renamed, or the last digit anywhere in the state (deep in the stored draft) moved: the digest no longer matches.
    const renamed = structuredClone(drafted) as unknown as { teams: { nickname: string }[] };
    (renamed.teams[0] as { nickname: string }).nickname += "x";
    expect(sha(renamed as unknown as FranchiseState)).not.toBe(want.drafted);
    const json = JSON.stringify(drafted);
    const at = json.search(/\d(?=\D*$)/);
    const tweaked = json.slice(0, at) + String((Number(json[at]) + 1) % 10) + json.slice(at + 1);
    expect(tweaked).not.toBe(json);
    expect(createHash("sha256").update(tweaked).digest("hex")).not.toBe(want.drafted);
  });

  it("a soak franchise's three digests differ (the draft, the regular season and the playoffs each change the state)", () => {
    const d = soak.digests;
    expect(d.seed).toBe(1);
    expect(new Set([d.drafted, d.regularSeason, d.final]).size).toBe(3);
  });

  it("the CI slice runs in the default project (`pnpm test`), the 100 only in the heavy one", () => {
    const glob = (g: string): RegExp => new RegExp(`^${g.replace(/\./g, "\\.").replace(/\*\*\//g, "(.*/)?").replace(/\*/g, "[^/]*")}$`);
    const heavy = (f: string): boolean => HEAVY.some((g) => glob(g).test(f));
    expect(heavy("test/franchise/i-season.test.ts")).toBe(false);
    expect(heavy("test/franchise/i-soak.heavy.test.ts")).toBe(true);
    const slice = readFileSync(join(REPO, "test/franchise/i-season.test.ts"), "utf8");
    expect(slice).toContain("DIGESTS_FILE");
    expect(slice).toContain("soakFranchise");
  });
});

describe("I2 and I5: one real soak franchise's rows", () => {
  it("reaches a champion with no problem found", () => {
    expect(soak.problems).toEqual([]);
    expect(soak.teams.map((t) => t.teamId)).toContain(soak.champion);
    expect(soak.championSeed).toBeGreaterThanOrEqual(1);
    expect(soak.championSeed).toBeLessThanOrEqual(7);
  });

  it("32 team-seasons of 17 games, win percentage counting a tie as half, league wins equal to losses", () => {
    expect(soak.teams).toHaveLength(32);
    expect(new Set(soak.teams.map((t) => t.teamId)).size).toBe(32);
    for (const t of soak.teams) {
      expect(t.wins + t.losses + t.ties).toBe(17);
      expect(t.pct).toBeCloseTo((t.wins + t.ties / 2) / 17, 9);
    }
    const sum = (k: "wins" | "losses" | "ties"): number => soak.teams.reduce((a, t) => a + t[k], 0);
    expect(sum("wins")).toBe(sum("losses"));
    expect(sum("ties") % 2).toBe(0);
  });

  it("one margin per regular-season game (272), and the win counts agree with them", () => {
    expect(soak.margins).toHaveLength(272);
    for (const m of soak.margins) expect(Number.isInteger(m)).toBe(true);
    const decided = soak.margins.filter((m) => m !== 0).length;
    expect(decided).toBe(soak.teams.reduce((a, t) => a + t.wins, 0));
  });

  it("the spread after the draft is B14's measure: a positive SD with the best team above the worst", () => {
    expect(soak.spread.sd).toBeGreaterThan(0);
    expect(soak.spread.best).toBeGreaterThan(soak.spread.worst);
    // An SD of 32 values inside [worst, best] is at most half the range.
    expect(soak.spread.sd).toBeLessThanOrEqual((soak.spread.best - soak.spread.worst) / 2 + 1e-9);
  });
});

describe("I5: the report's measures, by hand", () => {
  const team = (id: string, wins: number, losses: number, ties: number): SoakTeamSeason => ({ teamId: id, wins, losses, ties, pct: (wins + ties / 2) / (wins + losses + ties) });
  const row = (seed: number, teams: SoakTeamSeason[], margins: number[], spread: number, championSeed: number): SoakFranchise => ({
    seed,
    digests: { seed, drafted: "", regularSeason: "", final: "", withoutStats: { regularSeason: "", final: "" } },
    problems: [],
    teams,
    margins,
    spread: { sd: spread, best: 70, worst: 60 },
    champion: (teams[0] as SoakTeamSeason).teamId,
    championSeed,
    offers: 10,
    accepted: 4,
    closedOffers: 1,
  });
  const sampleSd = (xs: number[]): number => {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
  };
  const a = [team("T00", 12, 5, 0), team("T01", 5, 12, 0), team("T02", 8, 8, 1), team("T03", 9, 8, 0)];
  const b = [team("T00", 17, 0, 0), team("T01", 0, 17, 0), team("T02", 8, 9, 0), team("T03", 9, 8, 0)];
  const rows = [row(1, a, [3, -7, 0, 14], 1.5, 1), row(2, b, [21, -3], 2.5, 4), row(3, a, [10, 10], 2, 1)];
  const rep = soakReport(rows);

  it("SD of team win percentage is the sample SD over every team-season", () => {
    const pcts = rows.flatMap((r) => r.teams.map((t) => t.pct));
    expect(rep.teamSeasons).toBe(12);
    expect(rep.winPctSd).toBeCloseTo(sampleSd(pcts), 12);
  });

  it("margin SD is the sample SD over every regular-season game's margin", () => {
    const ms = rows.flatMap((r) => r.margins);
    expect(rep.games).toBe(8);
    expect(rep.marginSd).toBeCloseTo(sampleSd(ms), 12);
  });

  it("team spread after the draft is the mean over the leagues of B14's SD", () => {
    expect(rep.spreadSd).toBeCloseTo(2, 12);
  });

  it("the top seed's title rate is the share of champions seeded 1", () => {
    expect(rep.topSeedTitles).toBeCloseTo(2 / 3, 12);
    expect(rep.championSeeds).toEqual([2, 0, 0, 1, 0, 0, 0]);
  });

  it("the rendered report states all four measures and the NFL figure with its seasons, 2016 to 2023", () => {
    const nfl = nflReference();
    expect(nfl).not.toBeNull();
    expect(nfl?.seasons).toEqual([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]);
    const text = renderReport(rep, 1, nfl);
    expect(text).toContain(rep.winPctSd.toFixed(3));
    expect(text).toContain(rep.marginSd.toFixed(2));
    expect(text).toContain(rep.spreadSd.toFixed(2));
    expect(text).toContain(`${(100 * rep.topSeedTitles).toFixed(0)}%`);
    expect(text).toContain((nfl?.winPctSd ?? 0).toFixed(3));
    expect(text).toContain("2016 to 2023");
    expect(text).toMatch(/not gated/);
  });

  it("without the NFL file the report says the figure is a gap, not a number", () => {
    const text = renderReport(rep, 1, null);
    expect(text).toMatch(/NFL, for comparison: gap/);
  });
});
