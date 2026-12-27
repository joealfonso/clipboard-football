// Engineer's tests for the Home Kit's colors (docs/specs/m2-8bit-players.md P8B21 and P8B22, and
// D12's trim rules from docs/specs/m2-8bit-players-art/kit-and-builds.md section 1). The colorblind
// method is the full Machado one with the clamp, copied from under-the-lights.spec-check.test.ts.
// A failing pair or slot goes to art-director: the trim moves, a threshold is never lowered.

import { describe, expect, it } from "vitest";
import { clashes, COLOR, fieldInk, matchupInk, matchupSlots, PANTS_FOLLOW_MARK, ROAD_WHITE, SWATCHES, TEAM_END_ZONE, TEAM_OUTLINE, TEAM_ROAD_INK, TEAM_TRIM, teamInk, type TeamInk } from "../src/ui/tokens";

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m === null) throw new Error(`not a hex color: ${hex}`);
  const n = parseInt(m[1] as string, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
type Mat = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
// Machado, Oliveira and Fernandes (2009), severity 1.0 (DESIGN.md Colorblind simulation, step 2).
const VISIONS: Readonly<Record<string, Mat>> = {
  typical: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
function simLum(hex: string, m: Mat): number {
  const v = rgb(hex).map(linear) as [number, number, number];
  const out = m.map((row) => Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
  return 0.2126 * (out[0] as number) + 0.7152 * (out[1] as number) + 0.0722 * (out[2] as number);
}
function simRatio(a: string, b: string, m: Mat): number {
  const x = simLum(a, m);
  const y = simLum(b, m);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** HSL saturation of a hex color, 0 to 1. */
function hslSaturation(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const BLACK = 4;
const lightTier = (s: number): boolean => TEAM_OUTLINE[s] === COLOR.outlineDark;
const PAIRS = SLOTS.flatMap((a) => SLOTS.map((h) => [a, h] as const));

describe("P8B21: fieldInk is matchupInk except the light-light pairs, which get the white ring and the clash kit", () => {
  // TeamInk.mark: the fill for a white-ring team whose trim is not its fill, the ring otherwise (bold pass).
  // TeamInk.pants: the fill where the mark is the fill, the trim otherwise (lead 2026-12-13, PANTS_FOLLOW_MARK).
  const wantMark = (t: TeamInk): string => (t.ring === COLOR.line && t.trim !== t.fill ? t.fill : t.ring);
  const wantPants = (t: TeamInk): string => (PANTS_FOLLOW_MARK && t.mark === t.fill ? t.fill : t.trim);
  it.each(PAIRS)("away %d, home %d", (a, h) => {
    const s = matchupSlots(a, h);
    const m = matchupInk(a, h);
    const f = fieldInk(a, h);
    // A clash: the road kit (docs/specs/m2-team-colors.md, section 4), white with the slot's road ink, and the home team untouched.
    if (m.away.fill === ROAD_WHITE) {
      expect(clashes(a, h)).toBe(true);
      const ink = TEAM_ROAD_INK[s.away];
      expect(m.away).toEqual({ fill: "#F4F4F0", ring: ink, trim: ink, mark: "#F4F4F0", pants: "#F4F4F0", endZone: TEAM_END_ZONE[s.away] });
      expect(m.home).toEqual(teamInk(s.home));
      expect(f).toEqual(m);
      return;
    }
    expect(clashes(a, h)).toBe(false);
    // Every team's own trim is its TEAM_TRIM; its mark and pants follow the rules above, on both inks.
    expect(m.away.trim).toBe(TEAM_TRIM[s.away]);
    expect(m.home.trim).toBe(TEAM_TRIM[s.home]);
    for (const t of [m.away, m.home, f.away, f.home]) {
      expect(t.mark).toBe(wantMark(t));
      expect(t.pants).toBe(wantPants(t));
      // At most four colors on a figure: clear, ring, fill and trim; mark and pants are among them.
      expect([t.fill, t.ring]).toContain(t.mark);
      expect([t.fill, t.trim]).toContain(t.pants);
    }
    if (!(lightTier(s.away) && lightTier(s.home))) {
      expect(f).toEqual(m);
      return;
    }
    const darker = simLum(m.away.fill, VISIONS.typical as Mat) < simLum(m.home.fill, VISIONS.typical as Mat) ? "away" : "home";
    const other = darker === "away" ? "home" : "away";
    // The clash kit: white ring, trim = fill, so white marks and pants in the fill.
    expect(f[darker]).toEqual({ ...m[darker], ring: COLOR.line, trim: m[darker].fill, mark: COLOR.line, pants: m[darker].fill });
    expect(f[other]).toEqual(m[other]);
  });
  it("red, cobalt and purple carry jersey-color marks (and pants, with the switch on); every other team's marks are its ring", () => {
    for (const s of SLOTS) {
      const t = teamInk(s);
      expect(t.mark, `slot ${s}`).toBe([1, 2, 5].includes(s) ? t.fill : t.ring);
      expect(t.pants, `slot ${s}`).toBe([1, 2, 5].includes(s) && PANTS_FOLLOW_MARK ? t.fill : t.trim);
    }
  });
});

describe("P8B22: the two teams' figures tell apart in every matchup and every vision", () => {
  const parts = (t: TeamInk): string[] => [t.fill, t.trim];
  it.each(PAIRS)("away %d, home %d: different rings, or every part of one 2.0:1 or more from every part of the other", (a, h) => {
    const f = fieldInk(a, h);
    if (f.away.ring !== f.home.ring) return;
    for (const [name, m] of Object.entries(VISIONS))
      for (const x of parts(f.away)) for (const y of parts(f.home)) expect(simRatio(x, y, m), `${name}: ${x} against ${y}`).toBeGreaterThanOrEqual(2.0);
  });
  it("both ring white only for black against red, cobalt or purple", () => {
    const both = new Set<string>();
    for (const [a, h] of PAIRS) {
      const f = fieldInk(a, h);
      const s = matchupSlots(a, h);
      if (f.away.ring === f.home.ring) both.add([s.away, s.home].sort().join("-"));
    }
    for (const p of both) expect(["1-4", "2-4", "4-5"]).toContain(p);
  });
});

describe("D12 trim rules, all 8 slots (kit-and-builds.md section 1, as the bold pass rewrites them, Joseph 2026-12-13)", () => {
  it.each(SLOTS)("slot %d: rules 2, 3 and 5 in all four visions, rule 7 for the light tier in typical vision", (s) => {
    const trim = TEAM_TRIM[s] as string;
    const fill = SWATCHES[s] as string;
    const ink = teamInk(s);
    for (const [name, m] of Object.entries(VISIONS)) {
      // Rule 5: 1.6:1 or more below color.line.
      expect(simRatio(COLOR.line, trim, m), `${name} rule 5`).toBeGreaterThanOrEqual(1.6);
      expect(simLum(trim, m), `${name} rule 5: darker than the paint`).toBeLessThan(simLum(COLOR.line, m));
      // Rule 3: light tier, the helmet on the light stripe at 3:1.
      if (lightTier(s)) expect(simRatio(trim, COLOR.turfStripe, m), `${name} rule 3`).toBeGreaterThanOrEqual(3);
      // Rule 2: dark tier except black (red, cobalt, purple): jersey-color marks on the light helmet at 2.5:1.
      else if (s !== BLACK) {
        expect(ink.mark).toBe(fill);
        expect(simRatio(ink.mark, trim, m), `${name} rule 2`).toBeGreaterThanOrEqual(2.5);
      }
    }
    // Rule 7, light tier: helmet against jersey 1.2:1 or more in typical vision, with a near-neutral trim (HSL saturation 0.25 or less, from the hex).
    if (lightTier(s)) {
      expect(hslSaturation(trim), "rule 7: near-neutral").toBeLessThanOrEqual(0.25);
      expect(simRatio(trim, fill, VISIONS.typical as Mat), "rule 7").toBeGreaterThanOrEqual(1.2);
    }
  });
  it("black keeps white marks on its black helmet (rule 4)", () => {
    expect(teamInk(BLACK).mark).toBe(COLOR.line);
    expect(teamInk(BLACK).trim).toBe(SWATCHES[BLACK]);
  });
  it("rule 4: black's trim is its fill", () => {
    expect(TEAM_TRIM[BLACK]).toBe(SWATCHES[BLACK]);
  });
});
