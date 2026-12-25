// M3 recommendations, "Coordinators (designed, small)", A2 and A4 (docs/specs/m3-recommendations.md),
// written from the spec. Adds only what staff.test.ts misses: call order, the names list, the
// distributions behind the means and medians, and that steps and ratings come from the data.

import { describe, expect, it } from "vitest";
import { COACH_RATINGS, STYLE_STEPS, type StaffData, type TeamStaff } from "../../../shared/src/coach";
import { staffFor } from "../../src/coach/staff";
import { game, staffData } from "./support";

const teams = game.teamNames.teams.map((t) => `${t.place} ${t.nickname}`);
const N = 2000;
const make = (data: StaffData, n = N): TeamStaff[] => Array.from({ length: n }, (_, i) => staffFor(Math.floor(i / teams.length), teams[i % teams.length] as string, data));
const staffs = make(staffData);
const roles = ["offense", "defense"] as const;
const people = staffs.flatMap((s) => [s.offense, s.defense]);

/** Each drawn number of a staff, one column per field. */
const columns: [string, number[]][] = [
  ["passLean", staffs.map((s) => s.offense.style.passLean)],
  ["fourthDown", staffs.map((s) => s.offense.style.fourthDown)],
  ["tempo", staffs.map((s) => s.offense.style.tempo)],
  ["blitzLean", staffs.map((s) => s.defense.style.blitzLean)],
  ...roles.flatMap((role) => COACH_RATINGS.map((r): [string, number[]] => [`${role} ${r}`, staffs.map((s) => s[role].ratings[r])])),
];

function correlation(a: number[], b: number[]): number {
  const mean = (x: number[]): number => x.reduce((s, v) => s + v, 0) / x.length;
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((v, i) => {
    const [x, y] = [v - ma, (b[i] as number) - mb];
    ab += x * y;
    aa += x * x;
    bb += y * y;
  });
  return ab / Math.sqrt(aa * bb);
}

describe("A2: a staff depends on its inputs only", () => {
  it("is the same whatever was generated before it, and leaves the data alone", () => {
    const before = structuredClone(staffData);
    const forward = teams.map((t) => staffFor(2026, t, staffData));
    const backward = [...teams].reverse().map((t) => {
      staffFor(7, t, staffData);
      return staffFor(2026, t, staffData);
    });
    expect(backward.reverse()).toEqual(forward);
    expect(staffData).toEqual(before);
  });
});

describe("Coordinators: who they are", () => {
  it("each team has one offensive and one defensive coordinator with the spec's styles and three ratings", () => {
    for (const s of staffs.slice(0, 100)) {
      expect(s.offense.role).toBe("offense");
      expect(s.defense.role).toBe("defense");
      expect(Object.keys(s.offense.style).sort()).toEqual(["fourthDown", "passLean", "tempo"]);
      expect(Object.keys(s.defense.style)).toEqual(["blitzLean"]);
      for (const role of roles) expect(Object.keys(s[role].ratings).sort()).toEqual(["gameManagement", "playCalling", "scouting"]);
    }
  });

  it("ratings are whole numbers from 0 to 99", () => {
    for (const p of people) {
      for (const r of COACH_RATINGS) {
        expect(Number.isInteger(p.ratings[r])).toBe(true);
        expect(p.ratings[r]).toBeGreaterThanOrEqual(0);
        expect(p.ratings[r]).toBeLessThanOrEqual(99);
      }
    }
  });

  it("names are a first and a last name from the players' list, and vary", () => {
    const allowed = new Set(staffData.names.first.flatMap((f) => staffData.names.last.map((l) => `${f} ${l}`)));
    expect(people.filter((p) => !allowed.has(p.name)).map((p) => p.name)).toEqual([]);
    // 4,000 draws from about 9,000 pairs give about 3,200 different names.
    expect(new Set(people.map((p) => p.name)).size).toBeGreaterThan(2500);
    expect(staffs.filter((s) => s.offense.name === s.defense.name).length).toBeLessThan(5);
  });
});

describe("Coordinators: ratings from the players' curve, styles from the designed weights", () => {
  it.each(columns.slice(0, 4))("%s: each step comes up about as often as its weight", (_, steps) => {
    for (const s of STYLE_STEPS) expect(Math.abs(steps.filter((x) => x === s).length / N - staffData.staff.stepWeights[s]), `step ${s}`).toBeLessThanOrEqual(0.035);
  });

  it.each(columns.slice(4))("%s: the 10th and 90th percentiles are the curve's, not just the median", (_, ratings) => {
    const sorted = [...ratings].sort((a, b) => a - b);
    for (const p of [0.1, 0.9]) {
      const want = staffData.curve.find((c) => c.p === p)?.rating as number;
      expect(Math.abs((sorted[Math.floor(p * N)] as number) - want), `p${p * 100}`).toBeLessThanOrEqual(3);
    }
  });

  it("every axis and rating is its own draw", () => {
    columns.forEach(([a, xs], i) => {
      for (const [b, ys] of columns.slice(i + 1)) expect(Math.abs(correlation(xs, ys)), `${a} with ${b}`).toBeLessThan(0.1);
    });
  });

  it("changing the weights or the curve in the data changes what is drawn", () => {
    const flat: StaffData = {
      ...staffData,
      staff: { ...staffData.staff, stepWeights: { "-2": 0, "-1": 0, "0": 0, "1": 0, "2": 1 } },
      curve: [{ p: 0, rating: 71 }, { p: 1, rating: 71 }],
    };
    for (const s of make(flat, 100)) {
      expect(s.offense.style).toEqual({ passLean: 2, fourthDown: 2, tempo: 2 });
      expect(s.defense.style).toEqual({ blitzLean: 2 });
      for (const role of roles) expect(Object.values(s[role].ratings)).toEqual([71, 71, 71]);
    }
  });
});
