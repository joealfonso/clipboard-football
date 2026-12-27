// Who gets a sack (docs/DECISIONS.md, "Sack credit and the order of the drills"): roster-play.json's
// credit.sackerTilt replaces the engine's in a franchise with everything on, and changes names only.

import { describe, expect, it } from "vitest";
import type { FranchiseData } from "../../../shared/src/franchise";
import { rosterPlaySchema } from "../../../shared/src/franchise-schema";
import { createFranchise, franchiseKit, namedSeasonLine, runDraft, setAutoDraft, simFranchiseTo } from "../../src/franchise";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { must } from "./support";

const data = loadFranchise();
const ALL = { depth: true, rotation: true, injuries: true };
const tiltOf = (kit: ReturnType<typeof franchiseKit>): number | undefined => kit.data.engine.participants.tilts.find((t) => t.role === "sacker")?.coef;

describe("the sacker's tilt", () => {
  it("is roster-play.json's with everything on, and the engine's otherwise", () => {
    const engine = data.game.engine.participants.tilts.find((t) => t.role === "sacker")?.coef;
    const ours = data.rosterPlay?.credit.sackerTilt;
    expect(ours).toBeLessThan(engine as number);
    expect(tiltOf(franchiseKit(data, { roster: ALL, training: true }))).toBe(ours);
    for (const s of [{}, { training: true }, { roster: ALL }, { training: true, roster: { ...ALL, injuries: false } }]) expect(tiltOf(franchiseKit(data, s)), JSON.stringify(s)).toBe(engine);
    // No other role's tilt moves.
    const others = (k: ReturnType<typeof franchiseKit>) => k.data.engine.participants.tilts.filter((t) => t.role !== "sacker");
    expect(others(franchiseKit(data, { roster: ALL, training: true }))).toEqual(others(franchiseKit(data)));
  });

  it("must be in the file and sane", () => {
    const file = structuredClone(data.rosterPlay) as unknown as Record<string, unknown>;
    expect(rosterPlaySchema.safeParse(file).success).toBe(true);
    expect(rosterPlaySchema.safeParse({ ...file, credit: { sackerTilt: -0.01 } }).success).toBe(false);
    const { credit: _credit, ...without } = file;
    void _credit;
    expect(rosterPlaySchema.safeParse(without).success).toBe(false);
  });

  it("changes who is named on a sack and no score, injury or training", () => {
    const at = (sackerTilt: number) => {
      const d = { ...data, rosterPlay: { ...data.rosterPlay, credit: { sackerTilt } } } as FranchiseData;
      const made = must(createFranchise(d, { seed: 7707, userTeam: "T00", standouts: true, roster: ALL, training: true }));
      const s = must(simFranchiseTo(must(runDraft(must(setAutoDraft(made, true)), d)).state, d, 4)).state;
      const sacks = Object.entries(s.lines ?? {}).map(([id, l]) => [id, namedSeasonLine(l).defense?.sacks ?? 0] as const).filter(([, n]) => n > 0);
      return { games: s.season.results.map((r) => [r.gameId, r.score]), injuries: s.injuries, training: s.training?.log, sacks, total: sacks.reduce((a, [, n]) => a + n, 0) };
    };
    const [low, high] = [at(0.005), at(0.03)];
    expect(low.games).toEqual(high.games);
    expect(low.injuries).toEqual(high.injuries);
    expect(low.training).toEqual(high.training);
    expect(low.total).toBe(high.total);
    expect(low.sacks).not.toEqual(high.sacks);
  }, 60_000);
});
