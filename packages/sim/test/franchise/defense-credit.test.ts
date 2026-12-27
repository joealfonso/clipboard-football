// Who gets a sack or a pick (docs/DECISIONS.md, "Sack credit and the order of the drills" and
// "Interception credit"): roster-play.json's credit tilts replace the engine's in a franchise with
// everything on, and change names only.

import { describe, expect, it } from "vitest";
import type { FranchiseData } from "../../../shared/src/franchise";
import { rosterPlaySchema } from "../../../shared/src/franchise-schema";
import { createFranchise, franchiseKit, namedSeasonLine, runDraft, setAutoDraft, simFranchiseTo } from "../../src/franchise";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { must } from "./support";

const data = loadFranchise();
const ALL = { depth: true, rotation: true, injuries: true };
type Kit = ReturnType<typeof franchiseKit>;
const ROLES = [["sacker", "sackerTilt", "sacks"], ["interceptor", "interceptorTilt", "interceptions"]] as const;

describe.each(ROLES)("the %s's tilt", (role, key, stat) => {
  const tiltOf = (kit: Kit): number | undefined => kit.data.engine.participants.tilts.find((t) => t.role === role)?.coef;

  it("is roster-play.json's with everything on, and the engine's otherwise", () => {
    const engine = data.game.engine.participants.tilts.find((t) => t.role === role)?.coef;
    const ours = data.rosterPlay?.credit[key];
    expect(ours).toBeLessThan(engine as number);
    expect(tiltOf(franchiseKit(data, { roster: ALL, training: true }))).toBe(ours);
    for (const s of [{}, { training: true }, { roster: ALL }, { training: true, roster: { ...ALL, injuries: false } }]) expect(tiltOf(franchiseKit(data, s)), JSON.stringify(s)).toBe(engine);
    // No other role's tilt moves.
    const others = (k: Kit) => k.data.engine.participants.tilts.filter((t) => !ROLES.some(([r]) => r === t.role));
    expect(others(franchiseKit(data, { roster: ALL, training: true }))).toEqual(others(franchiseKit(data)));
  });

  it("must be in the file and sane", () => {
    const file = structuredClone(data.rosterPlay) as unknown as Record<string, unknown>;
    expect(rosterPlaySchema.safeParse(file).success).toBe(true);
    expect(rosterPlaySchema.safeParse({ ...file, credit: { ...data.rosterPlay?.credit, [key]: -0.01 } }).success).toBe(false);
    const without = Object.fromEntries(Object.entries(data.rosterPlay?.credit ?? {}).filter(([k]) => k !== key));
    expect(rosterPlaySchema.safeParse({ ...file, credit: without }).success).toBe(false);
    expect(rosterPlaySchema.safeParse(Object.fromEntries(Object.entries(file).filter(([k]) => k !== "credit"))).success).toBe(false);
  });

  it("changes who is named and no score, injury or training", () => {
    const at = (tilt: number) => {
      const d = { ...data, rosterPlay: { ...data.rosterPlay, credit: { ...data.rosterPlay?.credit, [key]: tilt } } } as FranchiseData;
      const made = must(createFranchise(d, { seed: 7707, userTeam: "T00", standouts: true, roster: ALL, training: true }));
      const s = must(simFranchiseTo(must(runDraft(must(setAutoDraft(made, true)), d)).state, d, 4)).state;
      const men = Object.entries(s.lines ?? {}).map(([id, l]) => [id, namedSeasonLine(l).defense?.[stat] ?? 0] as const).filter(([, n]) => n > 0);
      return { games: s.season.results.map((r) => [r.gameId, r.score]), injuries: s.injuries, training: s.training?.log, men, total: men.reduce((a, [, n]) => a + n, 0) };
    };
    const [low, high] = [at(0), at(0.03)];
    expect(low.games).toEqual(high.games);
    expect(low.injuries).toEqual(high.injuries);
    expect(low.training).toEqual(high.training);
    expect(low.total).toBe(high.total);
    expect(low.men).not.toEqual(high.men);
  }, 60_000);
});
