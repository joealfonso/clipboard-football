// Milestone H, re-review fixes (engineer's tests). (1) A save stamps `lastBuild` with the current
// build only when the state meets every rule-dependent check of that build (stampBuild), so a
// franchise loaded with warnings keeps showing them after a save instead of being refused as
// damaged on the next load; once the offending part is made again under the current rules, the
// next save stamps the build and the reload is clean. (2) parseFranchiseSave walks the raw save once:
// a cycle or nesting past SAVE_MAX_DEPTH is damaged, quickly, and shared objects cost nothing.

import { describe, expect, it } from "vitest";
import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseLoad, FranchiseState, PoolPlayer, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave, SAVE_MAX_DEPTH } from "../../../shared/src/franchise-schema";
import { createFranchiseSave, evaluateTrade, legalNumbers, overall, proposeTrade, restoreFranchise, runDraft, setAutoDraft, simFranchiseWeek, stampBuild } from "../../src/franchise/index";
import { franchiseFiles, loadFranchise, withoutClockSense } from "../../../../scripts/franchise/data";
import { loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const BUILD_A: FranchiseBuild = { dataHash: "d", franchiseDataHash: "fa", codeHash: "c" };
const BUILD_B: FranchiseBuild = { dataHash: "d", franchiseDataHash: "fb", codeHash: "c" };

/** Through JSON and the schema, as a stored save is read back. */
function reload(state: FranchiseState, d: FranchiseData, build: FranchiseBuild): FranchiseLoad {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(state)));
  if (!parsed.ok) throw new Error(`does not parse: ${parsed.message}`);
  return must(restoreFranchise(parsed.state, d, build));
}

function drafted(seed: number, userTeam: TeamId): FranchiseState {
  const s = must(createFranchiseSave(data, { seed, userTeam }, BUILD_A));
  return must(runDraft(must(setAutoDraft(s, true)), data, { through: "end" })).state;
}

const counts = (state: FranchiseState, team: TeamId): Record<Position, number> => {
  const pos = new Map(state.players.map((p) => [p.id, p.position]));
  const c = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const id of state.rosters[team] ?? []) c[pos.get(id) as Position]++;
  return c;
};

describe("stampBuild: a warned franchise keeps its earlier build until it meets the current rules", () => {
  it("every rule-dependent kind holds lastBuild back, and a clean state is stamped", () => {
    const s = drafted(3, "T00");
    expect(stampBuild(s, data, BUILD_B).lastBuild).toEqual(BUILD_B);

    // jerseyNumbers: one player in a number his position may not wear (still unique on his team).
    const team = s.rosters["T00"] ?? [];
    const pos = new Map(s.players.map((p) => [p.id, p.position]));
    const worn = new Set(team.map((id) => s.numbers[id]));
    const victim = team.find((id) => pos.get(id) === "OL") as string;
    const illegal = Array.from({ length: 100 }, (_, n) => n).find((n) => !worn.has(n) && !legalNumbers(data.game.engine.rules, "OL").includes(n)) as number;
    const badNumber = { ...s, numbers: { ...s.numbers, [victim]: illegal } };
    expect(stampBuild(badNumber, data, BUILD_B)).toBe(badNumber);
    expect(reload(badNumber, data, BUILD_B).warnings.map((w) => w.check)).toEqual(["jerseyNumbers"]);

    // schedule: the draft is over and a league the schedule covers has none.
    const noSchedule = { ...s, season: { ...s.season, schedule: [] } };
    expect(stampBuild(noSchedule, data, BUILD_B)).toBe(noSchedule);
    expect(reload(noSchedule, data, BUILD_B).warnings.map((w) => w.check)).toEqual(["schedule"]);
    // positionLimits has its own test below, from a warned load through a trade that fixes it.
  });

  it("probe4: a playoff save loaded under a build with another tiebreak order keeps its warning through save and reload", () => {
    // Clock sense off: seed 11's standings as they were when it was picked, with a tie the order decides.
    const off = withoutClockSense(data);
    let s = drafted(11, "T00");
    while (s.phase === "regularSeason") s = must(simFranchiseWeek(s, off, { includeUser: true })).state;
    s = must(simFranchiseWeek(s, off, { includeUser: true })).state;
    expect(s.phase).toBe("playoffs");
    const files = franchiseFiles() as { playoffs: { tiebreakers: { division: { twoClubs: unknown[] } } } };
    const playoffs = structuredClone(files.playoffs);
    const steps = playoffs.tiebreakers.division.twoClubs;
    const toss = steps.pop();
    steps.reverse();
    steps.push(toss);
    const dataB = loadFranchise({ playoffs });

    const first = reload(s, dataB, BUILD_B);
    expect(first.warnings.map((w) => w.check)).toEqual(["playoffBracket"]);
    const saved = stampBuild(first.state, dataB, BUILD_B);
    expect(saved.lastBuild).toBeUndefined();
    const again = reload(saved, dataB, BUILD_B);
    expect(again.warnings).toEqual(first.warnings);
    // Under the build it was written with, the same save is still clean.
    expect(reload(saved, data, BUILD_A).warnings).toEqual([]);
  }, 300_000);

  it("positionLimits: warned, saved and reloaded with the warning, then a trade fixes the roster and the next save stamps the build", () => {
    const found = findFixableRoster();
    expect(found, "no seed with a roster one trade can bring inside the tighter limits").not.toBeNull();
    const { state, dataB, offer } = found as NonNullable<typeof found>;
    const first = reload(state, dataB, BUILD_B);
    expect(first.warnings.map((w) => w.check)).toEqual(["positionLimits"]);
    const savedOnce = stampBuild(first.state, dataB, BUILD_B);
    expect(savedOnce.lastBuild).toBeUndefined();
    const second = reload(savedOnce, dataB, BUILD_B);
    expect(second.warnings).toEqual(first.warnings);

    const traded = proposeTrade(second.state, dataB, offer);
    expect(traded.answer.code).toBe("accepted");
    const savedTwice = stampBuild(traded.state, dataB, BUILD_B);
    expect(savedTwice.lastBuild).toEqual(BUILD_B);
    expect(reload(savedTwice, dataB, BUILD_B).warnings).toEqual([]);
  }, 300_000);
});

/**
 * A franchise whose user team alone holds the most players at a position p, made by one accepted
 * trade under the shipped data (his best player at another position q for a partner's weakest p, a
 * gain the AI takes); data whose max at p is one below the user's count, so only his team is over;
 * and the trade back that fixes it under that data (his best p for another partner's weakest q).
 */
function findFixableRoster(): { state: FranchiseState; dataB: FranchiseData; offer: TradeOffer } | null {
  const files = franchiseFiles() as { roster: { positions: Record<Position, { target: number; max: number }> } };
  /** Overall descending, ties by id: the depth order. */
  const byOverall = (st: FranchiseState, ids: readonly string[], d: FranchiseData): string[] => {
    const index = new Map(st.players.map((x) => [x.id, x]));
    const o = (id: string): number => overall(index.get(id) as PoolPlayer, d.overallWeights);
    return [...ids].sort((x, y) => o(y) - o(x) || (x < y ? -1 : 1));
  };
  for (let seed = 1; seed <= 4; seed++) {
    const s0 = drafted(seed, "T00");
    const user = s0.settings.userTeam;
    const pos = new Map(s0.players.map((x) => [x.id, x.position]));
    const partners = s0.teams.map((t) => t.id).filter((t) => t !== user);
    const of = (st: FranchiseState, team: TeamId, x: Position) => (st.rosters[team] ?? []).filter((id) => pos.get(id) === x);
    for (const p of POSITIONS) {
      const M = Math.max(...partners.map((t) => counts(s0, t)[p]));
      if (counts(s0, user)[p] !== M || M < files.roster.positions[p].target) continue;
      for (const q of POSITIONS) {
        if (q === p) continue;
        const best = byOverall(s0, of(s0, user, q), data)[0];
        if (best === undefined) continue;
        for (const partner of partners) {
          const weakest = byOverall(s0, of(s0, partner, p), data).at(-1);
          if (weakest === undefined) continue;
          const up = proposeTrade(s0, data, { partner, give: [best], get: [weakest] });
          if (up.answer.code !== "accepted") continue;
          const s = up.state;
          const roster = structuredClone(files.roster);
          roster.positions[p].max = M;
          const dataB = loadFranchise({ roster });
          const star = byOverall(s, of(s, user, p), dataB)[0] as string;
          for (const back of partners) {
            if (counts(s, back)[p] > M - 1) continue;
            const bench = byOverall(s, of(s, back, q), dataB).at(-1);
            if (bench === undefined) continue;
            const offer = { partner: back, give: [star], get: [bench] };
            if (evaluateTrade(s, dataB, offer).answer.code === "accepted") return { state: s, dataB, offer };
          }
          break;
        }
      }
    }
  }
  return null;
}

describe("parseFranchiseSave walks the raw save once", () => {
  const base = JSON.parse(JSON.stringify(drafted(5, "T00"))) as Record<string, unknown>;

  it("a cycle is damaged, quickly", () => {
    const cyc = structuredClone(base) as { season: Record<string, unknown> };
    cyc.season["self"] = cyc.season;
    const t0 = performance.now();
    const r = parseFranchiseSave(cyc);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(r).toMatchObject({ ok: false, reason: "damaged" });
    expect(!r.ok && r.message).toMatch(/refers back to itself/);
    const root: Record<string, unknown> = { schemaVersion: 1 };
    root["me"] = root;
    expect(parseFranchiseSave(root)).toMatchObject({ ok: false, reason: "damaged" });
  });

  it("a deep DAG of shared children is refused past the depth cap and walked fast within it", () => {
    const dag = (levels: number): unknown => {
      let o: Record<string, unknown> = {};
      const top = o;
      for (let i = 0; i < levels; i++) {
        const x: Record<string, unknown> = {};
        o["a"] = x;
        o["b"] = x;
        o = x;
      }
      return top;
    };
    for (const levels of [SAVE_MAX_DEPTH - 2, 60, 2000]) {
      const t0 = performance.now();
      const r = parseFranchiseSave({ ...structuredClone(base), extra: dag(levels) });
      expect(performance.now() - t0, `${levels} levels`).toBeLessThan(1000);
      expect(r, `${levels} levels`).toMatchObject({ ok: false, reason: "damaged" });
      if (levels > SAVE_MAX_DEPTH) expect(!r.ok && r.message).toMatch(/nested deeper than/);
    }
  });

  it("an object shared between two places of a good save is no cycle, and a good save stays fast", () => {
    const shared = structuredClone(base) as Record<string, unknown>;
    shared["lastBuild"] = shared["createdWith"];
    const t0 = performance.now();
    expect(parseFranchiseSave(shared).ok).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
