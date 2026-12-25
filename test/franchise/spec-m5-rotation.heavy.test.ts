// M5 milestone B, criterion B2 in full (docs/specs/m5-rosters-systems.md): over 8 drafted leagues,
// each depth slot's mean share of his side's run and pass snaps is within 0.03 of target, the target
// being the exported slotShares for his team's count at the position (docs/DECISIONS.md, M5
// milestone B). Seeds 7811 to 7818, not tuning seeds; whole regular seasons; every slot any team has.
//
// From the same games, "Level of play": at each rotating position the mean on-field engine rating
// (weighted as the overall is) is within 0.5 points of the same snaps without rotation. Set before
// the first run.

import { describe, expect, it } from "vitest";
import { franchiseKit } from "../../packages/sim/src/franchise";
import { drafted, playAndLevel, rosterData, satStarters, tally, type Level, type SlotTally } from "../../packages/sim/test/franchise/spec-m5-rotation-support";

const SEEDS = [7811, 7812, 7813, 7814, 7815, 7816, 7817, 7818] as const;
const TOLERANCE = 0.03;
const LEVEL_TOLERANCE = 0.5;

describe("B2: depth-slot shares over 8 drafted leagues", () => {
  it(`each slot is within ${TOLERANCE} of target, and no QB, K or P sits`, () => {
    const data = rosterData();
    const slots = new Map<string, SlotTally>();
    const level: Level = new Map();
    for (const seed of SEEDS) {
      const state = drafted(data, seed, "T00", { rotation: true });
      const kit = franchiseKit(data, state.settings);
      for (const g of state.season.schedule) {
        const record = playAndLevel(state, data, g, kit, level);
        tally(slots, state, data, g, record);
        expect(satStarters(state, data, g, record).problems).toEqual([]);
      }
    }
    const rows = [...slots].map(([k, t]) => ({ k, got: t.got / t.n, target: t.target / t.n, n: t.n }));
    const worst = [...rows].sort((a, b) => Math.abs(b.got - b.target) - Math.abs(a.got - a.target))[0];
    console.log("B2 worst slot", worst);
    expect.soft(rows.filter((r) => Math.abs(r.got - r.target) > TOLERANCE)).toEqual([]);
    const changes = [...level].map(([p, l]) => ({ p, change: l.sum / l.n }));
    console.log("level of play, on less off", changes.map((c) => `${c.p} ${c.change.toFixed(3)}`).join(", "));
    expect(changes).toHaveLength(8);
    expect(changes.filter((c) => Math.abs(c.change) > LEVEL_TOLERANCE)).toEqual([]);
  });
});
