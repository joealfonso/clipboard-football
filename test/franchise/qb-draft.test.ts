// The QB in the AI draft (docs/specs/m4-ai-draft-qb.md; docs/DECISIONS.md, "Settled 2026-12-12: the QB in
// the AI draft" and the milestone 1 and 2 entries). Written from the spec, fast tests only:
//
// - milestone 2's shipped data: the sharp style's QB list 25, 8, 1, bestPlayer's own QB list 40, 40, 5,
//   nothing else moved, and what that does to the AI's choice on a hand-built board (finding 3: a sharp
//   team no longer scores a QB below a non-QB of the same overall; bestPlayer's second QB no longer loses);
// - milestone 1's drafters: needQB1 (at the user's first pick, if he holds no QB, the best legal QB;
//   otherwise and after, H1's rule) and needQB2 (the same at his second pick), on fixed leagues;
// - the R1 reach rule (an AI round-1 QB 5 or more overall below the best QB left at that pick) and the Q4
//   league means on hand-built inputs;
// - the gate's bands (Q4, W1, W2, and T1 and T2 locked) and determinism of the readings.
//
// The gate readings themselves (Q1, Q2, Q4, W1 to W3 on seeds 1 to 200) are script readings for the
// playtester (the spec: "not vitest tests") and are not run here.

import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { DraftAiInput, DraftProfile, FranchiseState } from "../../packages/shared/src/franchise";
import { chooseAiPick, depthChart, draftLog, draftProfiles, overalls, rosterLimits } from "../../packages/sim/src/franchise/index";
import * as tol from "../../packages/sim/test/franchise/tolerances";
import { loadFranchise, withoutClockSense } from "../../scripts/franchise/data";
import { draftAs, measure, qbLine, qbMeans, REACH_MARGIN, SHARP_STYLE } from "../../scripts/franchise/draft-strength";
import type { Drafted } from "../../scripts/franchise/draft-strength";
import { USER_TEAM } from "../../scripts/franchise/season";
import { playAs, rSquared } from "../../scripts/franchise/win-rate";
import { REPO } from "../../scripts/game/data";

const LONG = 120_000;
const data = loadFranchise();
const ai = data.draftAi;
const limits = rosterLimits(data);

// ------------------------------------------------------------------------------------------------ shipped data

describe("milestone 2's shipped data (docs/DECISIONS.md, milestone 2, chosen values)", () => {
  it("the sharp style's QB list is 25, 8, 1; bestPlayer's own QB list is 40, 40, 5; the global QB list stays 25, 20, 5", () => {
    expect(ai.styles["sharp"]?.slotNeed?.QB).toEqual([25, 8, 1]);
    expect(ai.styles["bestPlayer"]?.slotNeed?.QB).toEqual([40, 40, 5]);
    expect(ai.slotNeed.QB).toEqual([25, 20, 5]);
  });

  it("nothing else moved: bestPlayer keeps weight 2, need 0.5 and its K and P tilt, and lists only QB; sharp and bestPlayer are the only styles with their own lists; no QB value tilt was added", () => {
    const bp = ai.styles["bestPlayer"];
    expect(bp?.weight).toBe(2);
    expect(bp?.need).toBe(0.5);
    expect(bp?.value).toEqual({ K: 1.3, P: 1.3 });
    expect(Object.keys(bp?.slotNeed ?? {})).toEqual(["QB"]);
    const withLists = Object.entries(ai.styles).filter(([, s]) => s.slotNeed !== undefined).map(([n]) => n).sort();
    expect(withLists).toEqual(["bestPlayer", "sharp"]);
    // "No QB value tilt was needed": the only style with a QB value is passingGame's, from before.
    const qbTilts = Object.entries(ai.styles).filter(([, s]) => s.value?.QB !== undefined).map(([n, s]) => [n, s.value?.QB]);
    expect(qbTilts).toEqual([["passingGame", 1.025]]);
    expect(ai.positionValue.QB).toBe(0.92);
  });

  it("bestPlayer's effective QB bonus (need x its list) is 20, 20, 2.5, as the decision says", () => {
    const bp = ai.styles["bestPlayer"];
    expect((bp?.slotNeed?.QB ?? []).map((x) => (bp?.need ?? 1) * x)).toEqual([20, 20, 2.5]);
  });
});

/** A hand-built board: one player per listed position, all of `overall`, with the team on the clock holding `held`. */
function board(positions: readonly Position[], overall: number, held: Partial<Record<Position, number>>): DraftAiInput {
  const rules = Object.fromEntries(
    POSITIONS.map((p) => {
      const count = held[p] ?? 0;
      return [p, { count, use: count < limits[p].min ? "starter" : count < limits[p].target ? "depth" : "extra", legal: true }];
    }),
  ) as DraftAiInput["onClock"]["positions"];
  return { available: positions.map((p, i) => ({ id: `X${String(i).padStart(4, "0")}`, position: p, overall })), onClock: { positions: rules } };
}

const exact = (style: string): DraftProfile => ({ seed: 1, team: 1, style, errorSd: 0 });
const FIELD: readonly Position[] = ["RB", "WR", "TE", "OL", "DL", "LB", "CB", "S"];

describe("finding 3 at its cause: what the shipped lists do to the AI's choice (errorSd 0, hand-built board)", () => {
  it("a sharp team with no QB takes a QB over a non-QB of the same overall at every field position (PR #9's sharp QB1 bonus of 10 lost to every one)", () => {
    for (const other of FIELD)
      for (const overall of [60, 70, 80]) {
        const c = chooseAiPick(board([other, "QB"], overall, {}), ai, exact(SHARP_STYLE));
        expect(c?.position, `${other} at ${overall}`).toBe("QB");
      }
  });

  it("a sharp team holding one QB still fills its open starter slots before a second QB (QB2 after the starters)", () => {
    for (const other of FIELD) expect(chooseAiPick(board([other, "QB"], 70, { QB: 1 }), ai, exact(SHARP_STYLE))?.position, other).toBe(other);
  });

  it("a bestPlayer team holding one QB takes a second QB of 70 over a field player of 70 (the B18 fix: its halved QB2 bonus used to lose)", () => {
    for (const other of FIELD) expect(chooseAiPick(board([other, "QB"], 70, { QB: 1 }), ai, exact("bestPlayer"))?.position, other).toBe("QB");
  });

  it("a bestPlayer team holding two QBs does not take a third over a field player of the same overall", () => {
    for (const other of FIELD) expect(chooseAiPick(board([other, "QB"], 70, { QB: 2 }), ai, exact("bestPlayer"))?.position, other).toBe(other);
  });
});

// ------------------------------------------------------------------------------------------------ the drafters

/** Every player's overall. */
const OVR = (s: FranchiseState): ReadonlyMap<string, number> => overalls(s.players, data.overallWeights);

/** The best QB on the board just before overall pick `at` (1-based): highest overall, ties by the lower id. */
function bestQbBefore(s: FranchiseState, at: number): { id: string; overall: number } {
  const gone = new Set(s.draft.picks.filter((p) => p.overallPick < at).map((p) => p.playerId));
  const ovr = OVR(s);
  const left = s.players.filter((p) => p.position === "QB" && !gone.has(p.id)).map((p) => ({ id: p.id, overall: ovr.get(p.id) ?? 0 }));
  left.sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  return left[0] as { id: string; overall: number };
}

/**
 * H1's rule (the spec's text) replayed from the log while the user still has an open starting slot: at each
 * of his picks, the position with the most open starting slots (min - count, ties in POSITIONS order) and
 * the highest overall still on the board there (ties by id). Checks his picks `from` (0-based) on.
 */
function expectNeedRule(s: FranchiseState, from: number, what: string): number {
  const log = draftLog(s, data);
  const mine = log.filter((p) => p.teamId === USER_TEAM);
  const ovr = OVR(s);
  const counts = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  let checked = 0;
  mine.forEach((pick, i) => {
    if (i >= from) {
      let target: Position | null = null;
      let most = 0;
      for (const p of POSITIONS) {
        const open = limits[p].min - counts[p];
        if (open > most) [target, most] = [p, open];
      }
      if (target !== null) {
        const gone = new Set(log.filter((x) => x.overallPick < pick.overallPick).map((x) => x.playerId));
        const best = s.players
          .filter((p) => p.position === target && !gone.has(p.id))
          .map((p) => ({ id: p.id, overall: ovr.get(p.id) ?? 0 }))
          .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1))[0];
        expect(pick.position, `${what}: user pick ${i + 1} (overall pick ${pick.overallPick})`).toBe(target);
        expect(pick.playerId, `${what}: user pick ${i + 1} (overall pick ${pick.overallPick})`).toBe(best?.id);
        checked++;
      }
    }
    counts[pick.position]++;
  });
  return checked;
}

const SEEDS = [1, 2, 3];

describe("needQB1: at the user's first pick the best legal QB, then H1's rule", () => {
  for (const seed of SEEDS)
    it(`seed ${seed}`, () => {
      const s = draftAs(data, seed, "needQB1");
      const mine = draftLog(s, data).filter((p) => p.teamId === USER_TEAM);
      const first = mine[0];
      expect(first?.round).toBe(1);
      expect(first?.position).toBe("QB");
      expect(first?.playerId).toBe(bestQbBefore(s, first?.overallPick ?? 0).id);
      // After his first pick: H1, which leaves QB alone while any starting slot is open (QB's one is filled).
      expect(expectNeedRule(s, 1, "needQB1")).toBeGreaterThan(20);
      const m = measure(data, s);
      expect(m.qbRound).toBe(1);
      expect(m.qb1).toBe(depthChart(s, data, USER_TEAM).QB[0]?.overall);
      expect(m.qb1).toBeGreaterThanOrEqual(first?.overall ?? Infinity);
    });
});

describe("needQB2: H1's rule at the first pick, the best legal QB at the second if he holds none, then H1's rule", () => {
  for (const seed of SEEDS)
    it(`seed ${seed}`, () => {
      const s = draftAs(data, seed, "needQB2");
      const mine = draftLog(s, data).filter((p) => p.teamId === USER_TEAM);
      // The first pick is H1's (with every starting slot open that is never QB: OL has the most open).
      expect(mine[0]?.position).not.toBe("QB");
      const second = mine[1];
      expect(second?.position).toBe("QB");
      expect(second?.playerId).toBe(bestQbBefore(s, second?.overallPick ?? 0).id);
      // H1 before and after the QB pick: check the first pick alone, then from the third on.
      expect(expectNeedRule({ ...s, draft: { ...s.draft, picks: s.draft.picks.filter((p) => p.overallPick <= (mine[0]?.overallPick ?? 0)) } }, 0, "needQB2 first")).toBe(1);
      expect(expectNeedRule(s, 2, "needQB2")).toBeGreaterThan(20);
      expect(measure(data, s).qbRound).toBe(second?.round);
    });
});

describe("the QB-aware drafters against H1 on the same league", () => {
  it("need (H1) takes no QB at its first two picks; needQB1 and needQB2 differ from it only from the QB rule on", () => {
    const need = draftLog(draftAs(data, 1, "need"), data).filter((p) => p.teamId === USER_TEAM);
    const q1 = draftLog(draftAs(data, 1, "needQB1"), data).filter((p) => p.teamId === USER_TEAM);
    const q2 = draftLog(draftAs(data, 1, "needQB2"), data).filter((p) => p.teamId === USER_TEAM);
    expect(need[0]?.position).not.toBe("QB");
    expect(need[1]?.position).not.toBe("QB");
    expect(q1[0]?.playerId).not.toBe(need[0]?.playerId);
    // needQB2's first pick is H1's: same league, same board, same rule.
    expect(q2[0]?.playerId).toBe(need[0]?.playerId);
  });
});

describe("determinism: same seed, same draft and the same readings", () => {
  it("draftAs and measure twice give the same picks and the same Drafted for needQB1, needQB2 and auto", () => {
    for (const st of ["needQB1", "needQB2", "auto"] as const) {
      const a = draftAs(data, 7, st);
      const b = draftAs(data, 7, st);
      expect(b.draft.picks, st).toEqual(a.draft.picks);
      expect(measure(data, b), st).toEqual(measure(data, a));
    }
  });
});

// ------------------------------------------------------------------------------------------------ R1 by hand

describe("R1: a round-1 AI QB 5 or more overall below the best QB left at that pick is a reach (hand-built round 1)", () => {
  it("counts by the picking team's style, compares against the QBs left (not the ones taken), leaves the user out, and stops at round 1", () => {
    expect(REACH_MARGIN).toBe(5);
    const base = draftAs(data, 1, "auto");
    const ovr = OVR(base);
    const qbs = base.players
      .filter((p) => p.position === "QB")
      .map((p) => ({ id: p.id, overall: ovr.get(p.id) ?? 0 }))
      .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
    const fillers = base.players.filter((p) => p.position !== "QB").map((p) => p.id);
    const at = (o: number): { id: string; overall: number } => {
      const q = qbs.find((x) => x.overall === o && !used.has(x.id));
      if (q === undefined) throw new Error(`no QB of ${o} left in seed 1's pool`);
      used.add(q.id);
      return q;
    };
    const used = new Set<string>();
    const b0 = qbs[0] as { id: string; overall: number };
    used.add(b0.id);
    const slots = base.draft.slots.slice(0, 32);
    const userAt = slots.indexOf(USER_TEAM);
    const aiSlots = slots.map((_, i) => i).filter((i) => i !== userAt);
    const profiles = draftProfiles(ai, base.seed, base.teams.length);
    const styleAt = (i: number): string => profiles[base.teams.findIndex((t) => t.id === slots[i])]?.style ?? "?";
    // Round 1 by design. With the best QB B still on the board: B - 5 is a reach (the boundary), B - 4 is not.
    // Then B goes; a later QB 5 or more below B but less than 5 below the best QB left is not a reach (the
    // rule reads the QBs left, not the ones taken). The user's QB far below is not counted.
    const reach = at(b0.overall - 5);
    const near = at(b0.overall - 4);
    const user = at(Math.min(...qbs.map((q) => q.overall)));
    const bestLeft = Math.max(...qbs.filter((q) => !used.has(q.id)).map((q) => q.overall));
    const candidate = qbs.find((q) => !used.has(q.id) && b0.overall - q.overall >= 5 && bestLeft - q.overall < 5 && q.overall < bestLeft);
    expect(candidate, "a QB 5+ below B and under 5 below the best left, in seed 1's pool").toBeDefined();
    const afterB = at((candidate as { overall: number }).overall);
    const plan = new Map<number, string>([
      [aiSlots[0] as number, reach.id],
      [aiSlots[1] as number, near.id],
      [userAt, user.id],
      [aiSlots[2] as number, b0.id],
      [aiSlots[3] as number, afterB.id],
    ]);
    // Keep the user's QB after the reach so that "left out" is about who picks, not about the board.
    expect(userAt).toBeGreaterThan(aiSlots[0] as number);
    let f = 0;
    const round1 = slots.map((_, i) => ({ overallPick: i + 1, playerId: plan.get(i) ?? (fillers[f++] as string), by: i === userAt ? ("user" as const) : ("ai" as const) }));
    // Round 2's first pick: a QB far below the best, by an AI team. Not round 1, so not a reach.
    const r2 = base.draft.picks.slice(32).map((p, i) => (i === 0 && base.draft.slots[32] !== USER_TEAM ? { ...p, playerId: (qbs[qbs.length - 2] as { id: string }).id } : p));
    const state: FranchiseState = { ...base, draft: { ...base.draft, picks: [...round1, ...r2] } };
    const m = measure(data, state);
    expect(m.reaches).toEqual({ [styleAt(aiSlots[0] as number)]: 1 });
    expect(m.round1Qbs).toBe(5);
  });

  it("measure's reaches on a real drafted league agree with the rule worked out from the draft log", () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = draftAs(data, seed, "auto");
      const profiles = draftProfiles(ai, seed, s.teams.length);
      const want: Record<string, number> = {};
      let qbsInRound1 = 0;
      for (const p of draftLog(s, data).filter((x) => x.round === 1)) {
        if (p.position !== "QB") continue;
        qbsInRound1++;
        if (p.teamId === USER_TEAM) continue;
        if (p.overall <= bestQbBefore(s, p.overallPick).overall - 5) {
          const st = profiles[s.teams.findIndex((t) => t.id === p.teamId)]?.style ?? "?";
          want[st] = (want[st] ?? 0) + 1;
        }
      }
      const m = measure(data, s);
      expect(m.reaches, `seed ${seed}`).toEqual(want);
      expect(m.round1Qbs, `seed ${seed}`).toBe(qbsInRound1);
    }
  });
});

// ------------------------------------------------------------------------------------------------ Q4 by hand

/** A Drafted with only the fields the QB readings use. */
function drafted(styles: Record<string, { n: number; qb1: number }>, reaches: Record<string, number> = {}, round1Qbs = 0): Drafted {
  return { rank: 1, avg: 60, aiMean: 60, slot: 1, sd: 1, gap: 1, sharp: { n: 0, diff: 0, above: 0 }, qb1: 70, qbRound: 1, styles, round1Qbs, reaches };
}

describe("Q4: sharp and other AI teams' QB1, each averaged within a league, then over the leagues that have such teams (hand-built)", () => {
  it("weights teams within a league, leaves a league with no sharp team out of the sharp mean, and counts it in the other", () => {
    const leagues = [
      drafted({ sharp: { n: 2, qb1: 140 }, balanced: { n: 3, qb1: 180 }, bestPlayer: { n: 1, qb1: 66 } }), // sharp 70; other (180 + 66) / 4 = 61.5
      drafted({ balanced: { n: 2, qb1: 130 } }), // no sharp; other 65
      drafted({ sharp: { n: 1, qb1: 80 }, trenches: { n: 1, qb1: 50 } }), // sharp 80; other 50
    ];
    const q = qbMeans(leagues);
    expect(q.sharpLeagues).toBe(2);
    expect(q.sharp).toBeCloseTo(75, 10);
    expect(q.other).toBeCloseTo((61.5 + 65 + 50) / 3, 10);
  });

  it("with no sharp team anywhere the sharp mean is missing, not 0", () => {
    const q = qbMeans([drafted({ balanced: { n: 31, qb1: 31 * 65 } })]);
    expect(q.sharp).toBeNull();
    expect(q.sharpLeagues).toBe(0);
    expect(q.other).toBeCloseTo(65, 10);
  });

  it("qbLine prints the sharp and other means, round-1 QBs and reaches a draft, and reaches by style", () => {
    const rows = [
      { auto: drafted({ sharp: { n: 1, qb1: 70 }, balanced: { n: 1, qb1: 60 } }, { balanced: 1 }, 9) },
      { auto: drafted({ sharp: { n: 1, qb1: 72 }, balanced: { n: 1, qb1: 64 } }, { balanced: 1, groundGame: 2 }, 11) },
    ];
    const line = qbLine("auto", rows);
    expect(line).toContain("sharp 71.00 against the other AI teams 62.00");
    expect(line).toContain("2 leagues with sharp teams");
    expect(line).toContain("round-1 QBs 10.00 a draft");
    expect(line).toContain("round-1 AI reaches (5+ below the best QB left) 2.00 a draft, 4 in all, by style: balanced 2, groundGame 2");
  });
});

describe("the gate's bands (docs/DECISIONS.md, Settled 2026-12-12: bands accepted as proposed; T1's and T2's locked)", () => {
  it("Q4 1.0, W1 25%, W2 2 paired SE on seeds 1 to 200; T1 and T2 unchanged", () => {
    expect(tol.Q4_SHARP_QB1_MARGIN).toBe(1.0);
    expect(tol.W1_BEST_RECORD_SHARE_MAX).toBe(0.25);
    expect(tol.W2_PAIRED_SE_MAX).toBe(2);
    expect([tol.W_FIRST_SEED, tol.W_LEAGUES]).toEqual([1, 200]);
    expect([tol.T_FIRST_SEED, tol.T_LEAGUES]).toEqual([1, 200]);
    expect([tol.T1_NEED_MEAN_RANK_MIN, tol.T1_NEED_MEAN_RANK_MAX, tol.T1_NEED_RANK1_SHARE_MAX, tol.T1_NEED_TOP8_SHARE_MIN]).toEqual([3.0, 8.0, 0.25, 0.7]);
    expect([tol.T2_AUTO_MEAN_RANK_MIN, tol.T2_AUTO_MEAN_RANK_MAX]).toEqual([3.0, 12.0]);
  });
});

// ------------------------------------------------------------------------------------------------ win-rate.ts

describe("W3's variance explained: least squares R squared (hand-built)", () => {
  it("is 1 on an exact line, 0 with no relation, and matches a worked example; a second column can only add", () => {
    expect(rSquared([[1], [2], [3], [4]], [3, 5, 7, 9])).toBeCloseTo(1, 10);
    expect(rSquared([[1], [2], [3], [4]], [1, 2, 2, 1])).toBeCloseTo(0, 10);
    // y = 1, 3, 2, 5 on x = 1..4: slope 1.1, fitted 1.1, 2.2, 3.3, 4.4; SSres 2.7, SStot 8.75.
    expect(rSquared([[1], [2], [3], [4]], [1, 3, 2, 5])).toBeCloseTo(1 - 2.7 / 8.75, 10);
    const x2 = [[1, 0], [2, 1], [3, 0], [4, 1]];
    expect(rSquared(x2, [1, 3, 2, 5])).toBeGreaterThanOrEqual(rSquared([[1], [2], [3], [4]], [1, 3, 2, 5]) - 1e-12);
    // y = x1 + 2 x2 exactly.
    expect(rSquared(x2, [1, 4, 3, 6])).toBeCloseTo(1, 10);
  });
});

/** One per-seed line of win-rate.ts and its strategy summary, for one strategy. */
function runWinRate(seed: number, ...more: string[]): string {
  const r = spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "scripts/franchise/win-rate.ts", "--from", String(seed), "--count", "1", "--strategies", "needQB1", "--jobs", "1", ...more], { cwd: REPO, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`win-rate.ts failed: ${r.stderr}`);
  return r.stdout;
}

describe("win-rate.ts on one seed: T00's record, place by record and best record as the spec defines them, the same in a fresh process as in this one", () => {
  it("matches playAs, counts half a place per team level with T00, and calls a tie at the top the best record", () => {
    // Seed 38: T00 (needQB1) ties another team for the league's best record, so both the half place per
    // level team and "a tie at the top counts as the best record" are exercised. Clock sense off: the
    // season the seed was picked for.
    const seed = 38;
    const season = playAs(withoutClockSense(data), seed, "needQB1");
    expect(season.teams.length).toBe(32);
    const wins = (t: { w: number; t: number }): number => t.w + t.t / 2;
    const u = season.teams[0] as (typeof season.teams)[number];
    expect(u.style).toBe("user");
    const others = season.teams.slice(1).map(wins);
    const better = others.filter((x) => x > wins(u)).length;
    const level = others.filter((x) => x === wins(u)).length;
    const place = 1 + better + level / 2;
    expect([better, level > 0]).toEqual([0, true]);
    const out = runWinRate(seed, "--no-clock-sense");
    expect(out).toContain(`${seed} needQB1:${u.w}-${u.l}-${u.t} place ${place}`);
    const pct = (u.w + u.t / 2) / (u.w + u.l + u.t);
    expect(out).toContain(`needQB1: T00 win% ${pct.toFixed(3)} (SE `);
    expect(out).toContain(`best record ${better === 0 ? "100.0%" : "0.0%"}`);
    expect(out).toContain(`QB1 overall ${u.qb1.toFixed(2)}`);
  }, LONG);

  it("counts a tie as half a win (seed 14, clock sense off: T00 ties a game)", () => {
    const out = runWinRate(14, "--no-clock-sense");
    const m = /^14 needQB1:(\d+)-(\d+)-(\d+) place /m.exec(out);
    expect(m).not.toBeNull();
    const [w, l, t] = (m as RegExpExecArray).slice(1, 4).map(Number) as [number, number, number];
    expect(t).toBeGreaterThan(0);
    expect(out).toContain(`needQB1: T00 win% ${((w + t / 2) / (w + l + t)).toFixed(3)} (SE `);
  }, LONG);
});
