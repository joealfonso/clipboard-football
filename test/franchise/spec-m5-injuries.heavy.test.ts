// M5 milestone C over 20 seasons (docs/specs/m5-rosters-systems.md): C1 and C7 in full. Seeds 7911 to
// 7930, not tuning seeds; regular seasons, rotation and injuries on, shipped rates.
//
// C1: injuries per 1,000 run and pass snaps within 15% of fitted at every position, same-game return
// ("seen on the field again") within 5 points overall, against fitted at our mix of positions; no K or
// P hurt. C7: the user's first receiver is the training project (franchise/project.ts is mocked, PR
// 53's seam): never hurt over the 20 seasons, and the same records read without protection hurt him
// and hurt every other man on the same plays.

import { describe, expect, it, vi } from "vitest";
import type { InjuryNotice, TeamId } from "../../packages/shared/src/franchise";
import { gameInjuryNotices, stateKit } from "../../packages/sim/src/franchise";
import type { GameRecord } from "../../packages/sim/src/loop/play";
import { ALL_ON, best, countRates, draftedWith, injuryBundle, newRates, outProblems, playWeek, rateReport } from "../../packages/sim/test/franchise/spec-m5-injuries-support";
import { value } from "../../packages/sim/test/franchise/spec-support";

const spy = vi.hoisted(() => ({ records: [] as unknown[], project: null as string | null }));

vi.mock("../../packages/sim/src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../packages/sim/src/loop/play")>();
  return {
    ...actual,
    recordOf: (...args: Parameters<typeof actual.recordOf>) => {
      const record = actual.recordOf(...args);
      spy.records.push(record);
      return record;
    },
  };
});
vi.mock("../../packages/sim/src/franchise/project", () => ({ trainingProject: () => spy.project }));

const SEEDS = Array.from({ length: 20 }, (_, i) => 7911 + i);
const USER: TeamId = "T08";

describe("C1 and C7 over 20 seasons", () => {
  it("rates and returns match the fitted ones; the project is never hurt and nobody else's injuries move", () => {
    const data = injuryBundle();
    const rosterPlay = data.rosterPlay as NonNullable<typeof data.rosterPlay>;
    const unprotected = { ...data, rosterPlay: { ...rosterPlay, injuries: { ...rosterPlay.injuries, projectProtected: false } } };
    const rates = newRates();
    const problems: string[] = [];
    let wouldHave = 0;
    let his = 0;
    for (const seed of SEEDS) {
      let state = draftedWith(data, seed, ALL_ON, USER);
      const project = best(state, data, USER, "WR")[0] as string;
      spy.project = project;
      while (state.phase === "regularSeason") {
        const step = playWeek(state, data, spy.records as GameRecord[]);
        for (const g of step.games) {
          countRates(rates, g, project);
          problems.push(...outProblems(data, g).problems);
          for (const n of g.notices) {
            if (n.position === "K" || n.position === "P") problems.push(`${g.game.id}: a ${n.position} is hurt`);
            if (n.left?.playerId === project) problems.push(`seed ${seed} ${g.game.id}: the project is hurt`);
          }
          if (g.game.home !== USER && g.game.away !== USER) continue;
          his++;
          const theirs = value(gameInjuryNotices(g.before, unprotected, g.setup, stateKit(g.before, unprotected), g.record));
          wouldHave += theirs.filter((n) => n.left?.playerId === project).length;
          const side = g.game.home === USER ? "home" : "away";
          // His room is a man shorter without protection, so who there is forced back early can differ.
          const compared = (n: InjuryNotice) => n.left?.playerId !== project && !(n.kind === "back" && n.side === side && n.position === "WR");
          const key = (n: InjuryNotice) => JSON.stringify([n.kind, n.play, n.side, n.position, n.left?.playerId ?? n.cameIn?.playerId]);
          if (JSON.stringify(theirs.filter(compared).map(key)) !== JSON.stringify(g.notices.filter(compared).map(key))) problems.push(`seed ${seed} ${g.game.id}: another man's injuries differ`);
        }
        state = step.state;
      }
      expect((state.injuries ?? []).filter((i) => i.playerId === project)).toEqual([]);
    }
    const report = rateReport(data, rates);
    console.log("C1", report.map((r) => `${r.position} ${r.events} ${(100 * r.off).toFixed(1)}%`).join(", "), `return ${report.returnShare.toFixed(3)} gap ${report.returnGap.toFixed(3)}; C7 would have been hurt ${wouldHave} times in ${his} games`);
    expect(problems.slice(0, 8)).toEqual([]);
    expect(his).toBe(340);
    expect(wouldHave).toBeGreaterThan(5);
    expect.soft(report.filter((r) => Math.abs(r.off) > 0.15)).toEqual([]);
    expect(Math.abs(report.returnGap)).toBeLessThan(0.05);
  }, 1_500_000);
});
