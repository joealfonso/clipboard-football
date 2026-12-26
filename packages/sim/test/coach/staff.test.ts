// M3 recommendations, A2, A3 (leagues) and A4: the coordinator generator.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COACH_RATINGS, type StaffData, type TeamStaff } from "../../../shared/src/coach";
import { REPO } from "../../../../scripts/game/data";
import { staffFor } from "../../src/coach/staff";
import { leagueFromSeed } from "../../src/loop/league";
import { game, staffData } from "./support";

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return ((s[Math.floor((s.length - 1) / 2)] as number) + (s[Math.ceil((s.length - 1) / 2)] as number)) / 2;
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("A2: same inputs, same staff", () => {
  const teams = leagueFromSeed(game, 2026).teams.map((t) => t.name);

  it("across 1,000 calls", () => {
    const first = staffFor(2026, teams[0] as string, staffData);
    for (let i = 0; i < 1000; i++) expect(staffFor(2026, teams[0] as string, staffData)).toEqual(first);
  });

  it("in a fresh process, for a whole league", () => {
    const script = `
      const { staffFor } = await import("./packages/sim/src/coach/staff.ts");
      const { loadStaff } = await import("./scripts/coach/data.ts");
      const data = loadStaff();
      console.log(JSON.stringify(${JSON.stringify(teams)}.map((t) => staffFor(2026, t, data))));`;
    const r = spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "--input-type=module", "-e", script], { cwd: REPO, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(teams.map((t) => staffFor(2026, t, staffData)));
  }, 60_000);

  it("another team or another league seed gives another staff", () => {
    const names = new Set([...teams.map((t) => staffFor(2026, t, staffData)), ...teams.map((t) => staffFor(2027, t, staffData))].map((s) => JSON.stringify(s)));
    expect(names.size).toBe(teams.length * 2);
  });

  it("a league seed that cannot seed the generator, or an empty name list, throws a RangeError", () => {
    for (const bad of [-1, 1.5, Number.NaN]) expect(() => staffFor(bad, "A", staffData)).toThrow(RangeError);
    expect(() => staffFor(1, "A", { ...staffData, names: { first: [], last: [] } })).toThrow(RangeError);
  });
});

describe("A3: leagues are the ones made before coordinators existed", () => {
  const { leagues } = JSON.parse(readFileSync(join(REPO, "test/fixtures/m3-league-digests.json"), "utf8")) as { leagues: Record<string, string> };

  it("league seeds 2026 and 1 to 20: same teams, and the game-seed generator in the same state", () => {
    expect(Object.keys(leagues).map(Number).sort((a, b) => a - b)).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 2026]);
    for (const [seed, digest] of Object.entries(leagues)) {
      const l = leagueFromSeed(game, Number(seed));
      for (const t of l.teams) staffFor(Number(seed), t.name, staffData);
      expect(createHash("sha256").update(JSON.stringify({ teams: l.teams, seeds: l.seeds.getState() })).digest("hex"), seed).toBe(digest);
    }
  });
});

describe("A4: the league is centered", () => {
  const N = 2000;
  const teams = game.teamNames.teams.map((t) => `${t.place} ${t.nickname}`);
  const make = (data: StaffData): TeamStaff[] => Array.from({ length: N }, (_, i) => staffFor(Math.floor(i / teams.length), teams[i % teams.length] as string, data));
  const staffs = make(staffData);

  it.each<[string, (s: TeamStaff) => number]>([
    ["passLean", (s) => s.offense.style.passLean],
    ["fourthDown", (s) => s.offense.style.fourthDown],
    ["tempo", (s) => s.offense.style.tempo],
    ["blitzLean", (s) => s.defense.style.blitzLean],
  ])(`${N} staffs: the mean %s step is within 0.05 of 0 and every step appears`, (_, get) => {
    const steps = staffs.map(get);
    expect(Math.abs(mean(steps))).toBeLessThanOrEqual(0.05);
    expect([...new Set(steps)].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
  });

  it("each rating's median is within 2 points of the curve's", () => {
    const curveMedian = staffData.curve.find((c) => c.p === 0.5)?.rating as number;
    for (const role of ["offense", "defense"] as const) {
      for (const r of COACH_RATINGS) expect(Math.abs(median(staffs.map((s) => s[role].ratings[r])) - curveMedian), `${role} ${r}`).toBeLessThanOrEqual(2);
    }
  });
});
