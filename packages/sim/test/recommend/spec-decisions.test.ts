// Independent tests of docs/specs/m3-recommendations.md milestone E: E2, E4 to E8. E1 is covered by
// test/recommend/advice.ts over the games of recommend.smoke.test.ts and recommend.heavy.test.ts, and
// E3 by test/recommend/kick-parity.heavy.test.ts. E4's expected numbers come from spec-derivation.ts.

import { describe, expect, it, vi } from "vitest";
import type { DecisionOption, Recommendation } from "../../../shared/src/recommend";
import { binSituation } from "../../src/caller/bins";
import { maskedCalls, offenseShares } from "../../src/caller/offense";
import { toSituation } from "../../src/game/situation";
import type { GameState } from "../../src/game/types";
import { specialTimeoutShare, timeoutShare } from "../../src/loop/coach";
import { checkPath } from "../../src/loop/session";
import { coachView, kickView } from "../../src/loop/views";
import { coachMasks } from "../../src/recommend/clock";
import { renderReason } from "../../src/recommend/reasons";
import { recommend, recommendKit, type RecommendInput } from "../../src/recommend/recommend";
import { fieldGoalDistance, MAX_FIELD_GOAL, workFourth, workTry, type Working } from "./spec-derivation";
import { at, average, caller, data, inputFor, match, plain, rules, tryAt, type Ask, type Kind } from "./spec-inputs";

vi.setConfig({ testTimeout: 60_000 });

const ask = (state: GameState, kind: Kind, o: Ask = {}): Recommendation => recommend(plain, inputFor(state, kind, o))!;

const pools = { mine: average(match.sidelines.players.home), theirs: average(match.sidelines.players.away) };
const worked = (state: GameState, kind: Kind): { got: readonly DecisionOption[]; input: RecommendInput } => {
  const input = inputFor(state, kind, {}, pools);
  return { got: recommend(plain, input)!.decision!.options, input };
};

const shareWords = (x: number): string => {
  const pct = Math.round(x * 100);
  return pct === 0 && x > 0 ? "under 1%" : pct === 100 && x < 1 ? "over 99%" : `${pct}%`;
};

/** Each option's number, share, score, reason and confidence against the working. */
function compare(got: readonly DecisionOption[], want: Working): void {
  expect(got.map((o) => o.id)).toEqual(want.options.map((o) => o.id));
  got.forEach((o, i) => {
    const w = want.options[i]!;
    expect(Math.abs(o.expectedPoints - w.points), `${o.id} points ${o.expectedPoints} against ${w.points}`).toBeLessThan(1e-6);
    expect(Math.abs(o.share - w.share), `${o.id} share`).toBeLessThan(1e-6);
    expect(Math.abs(o.score - w.score), `${o.id} score ${o.score} against ${w.score}`).toBeLessThan(1e-6);

    const line = renderReason(o.reason, data.reasons);
    expect(line, o.id).toContain(shareWords(w.share));
    const others = want.options.filter((x) => x !== w);
    if (others.length > 0) {
      const best = others.reduce((a, x) => (x.points > a.points ? x : a));
      const gap = w.points - best.points;
      expect(line, o.id).toContain(`${Math.abs(gap).toFixed(2)} expected points ${gap < 0 ? "less" : "more"} than ${data.reasons.words.decisions[best.id]}`);
    }
  });
}

// [name, yards to the goal, yards to go, period, seconds in the period, lead]
const FOURTHS: readonly (readonly [string, number, number, number, number, number])[] = [
  ["own goal line, long, tied, early", 97, 12, 1, 700, 0],
  ["own 8, short, behind, late", 92, 1, 4, 100, -4],
  ["own 20, long, ahead, early", 80, 9, 1, 500, 7],
  ["own 25, short, ahead, late", 75, 2, 4, 200, 3],
  ["own 35, long, tied, second quarter", 65, 7, 2, 400, 0],
  ["own 45, short, behind, early", 55, 1, 1, 300, -3],
  ["midfield, long, behind, late", 50, 10, 4, 250, -10],
  ["midfield, short, tied, late", 50, 2, 4, 90, 0],
  ["their 45, short, ahead, early", 45, 1, 2, 600, 10],
  ["their 45, long, behind, late", 45, 8, 4, 60, -7],
  ["their 38, short, tied, early", 38, 3, 1, 450, 0],
  ["their 38, long, ahead, late", 38, 12, 4, 280, 4],
  ["their 30, long, tied, early", 30, 8, 1, 800, 0],
  ["their 30, short, behind, late", 30, 1, 4, 350, -3],
  ["red zone, short, ahead, early", 15, 2, 2, 500, 6],
  ["red zone, long, behind, late", 15, 9, 4, 50, -5],
  ["red zone, long, tied, half ending", 18, 6, 2, 40, 0],
  ["goal line, short, tied, early", 2, 2, 1, 600, 0],
  ["goal line, short, behind, late", 1, 1, 4, 80, -6],
  ["goal line, long, ahead, late", 5, 5, 4, 220, 14],
  ["goal line, short, ahead, third quarter", 3, 3, 3, 700, 1],
  ["their 25, short, behind big, third quarter", 25, 1, 3, 200, -17],
  ["their 33, long, ahead by 3, late", 33, 6, 4, 130, 3],
];

describe("E4: the fourth down list is the formula's", () => {
  it("the fixture covers each zone, distance, score and time", () => {
    expect(FOURTHS.length).toBeGreaterThanOrEqual(20);
    for (const zone of [[91, 99], [61, 90], [41, 60], [21, 40], [6, 20], [1, 5]]) expect(FOURTHS.some(([, y]) => y >= zone[0]! && y <= zone[1]!)).toBe(true);
    expect(new Set(FOURTHS.map(([, , , , , lead]) => Math.sign(lead)))).toEqual(new Set([-1, 0, 1]));
    expect(FOURTHS.some(([, , toGo]) => toGo <= 3) && FOURTHS.some(([, , toGo]) => toGo >= 7)).toBe(true);
  });

  const seen = new Set<string>();
  it.each(FOURTHS)("%s", (_name, yardLine100, toGo, period, clock, lead) => {
    const state = at(yardLine100, 4, toGo, period, clock, lead);
    const s = toSituation(state, rules);
    const want = workFourth(caller, s);
    const { got, input } = worked(state, "offense");
    compare(got, want);
    for (const o of got) seen.add(o.id);
    const go = got.find((o) => o.id === "go");
    // Going for it is the top play, when the pick is clear of a tie.
    if (go !== undefined && want.top.score - want.top.next > 1e-6) expect(go.call).toMatchObject({ call: want.top.play, formation: want.top.formation });
    expect(recommend(plain, input)!.coach.judgedBy).toBe("gameManagement");
  });

  it("all three options turned up", () => {
    expect(seen).toEqual(new Set(["go", "punt", "fieldGoal"]));
  });
});

describe("E2: a field goal the range mask removes is never offered", () => {
  it("every yard line on every down where a kick is legal", () => {
    let offered = 0;
    let removed = 0;
    for (let y = 1; y <= 99; y++) {
      for (const [down, period, clock] of [[4, 1, 600], [4, 4, 3], [1, 2, 3]] as const) {
        const decision = ask(at(y, down, Math.min(10, y), period, clock, -2), "offense").decision;
        const has = decision?.options.some((o) => o.id === "fieldGoal") === true;
        if (fieldGoalDistance(y) > MAX_FIELD_GOAL) {
          expect(has, `${y} yards out, down ${down}`).toBe(false);
          removed++;
        } else if (has) offered++;
      }
    }
    expect(offered).toBeGreaterThan(50);
    expect(removed).toBeGreaterThan(50);
  }, 30_000);
});

// Leads around the chart's cells, in the two late windows, before them and in overtime.
const TRIES = [-16, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 8, 11].flatMap((lead) =>
  ([[2, 300], [4, 700], [4, 250], [4, 90], [5, 300]] as const).map(([period, clock]) => [lead, period, clock] as const),
);

describe("E5: the late try chart, and the formula elsewhere", () => {
  it("a charted cell ranks the chart's choice first with lateChart; every other follows the formula", () => {
    let charted = 0;
    let formula = 0;
    for (const [lead, period, clock] of TRIES) {
      const state = tryAt(period, clock, lead);
      const s = toSituation(state, rules);
      const want = workTry(caller, s);
      const { got } = worked(state, "try");
      const where = `lead ${lead}, period ${period}, ${clock}s`;
      if (want.chart === null) {
        formula++;
        compare(got, want);
        for (const o of got) expect(o.factors.map((f) => f.id), where).not.toContain("lateChart");
        continue;
      }
      charted++;
      expect(got[0]!.id, where).toBe(want.chart.choice);
      expect(got[0]!.reason.factor, where).toBe("lateChart");
      expect(got.slice(1).flatMap((o) => o.factors.map((f) => f.id)), where).not.toContain("lateChart");
      // The chart moves the order only: each option still leaves what it leaves.
      for (const o of got) expect(Math.abs(o.expectedPoints - want.options.find((w) => w.id === o.id)!.points), where).toBeLessThan(1e-6);
    }
    expect(charted).toBeGreaterThan(20);
    expect(formula).toBeGreaterThan(20);
  }, 60_000);
});

describe("E6: an aggressive fourth down style", () => {
  const states: GameState[] = [];
  for (const y of [1, 3, 8, 16, 25, 33, 37, 42, 48, 55, 65, 80, 95]) for (const toGo of [1, 2, 5, 9]) for (const [period, clock, lead] of [[1, 600, 0], [2, 50, 4], [4, 600, -3], [4, 100, -5]] as const) states.push(at(y, 4, Math.min(toGo, y), period, clock, lead));

  it("over 200 fourth downs, never lowers go, and never moves it from outside the style window", () => {
    expect(states.length).toBeGreaterThanOrEqual(200);
    let outside = 0;
    let raised = 0;
    for (const state of states) {
      const neutral = ask(state, "offense").decision!.options;
      const bold = ask(state, "offense", { fourthDown: 2 }).decision!.options;
      const rank = (xs: readonly DecisionOption[]) => xs.findIndex((o) => o.id === "go");
      if (rank(neutral) < 0) continue;
      expect(rank(bold)).toBeLessThanOrEqual(rank(neutral));
      if (rank(bold) < rank(neutral)) raised++;
      const best = Math.max(...neutral.map((o) => o.score));
      const go = bold[rank(bold)]!;
      if (neutral[rank(neutral)]!.score < best - data.config.coachStyle.window) {
        outside++;
        expect(go.factors.map((f) => f.id)).not.toContain("coachStyle");
        expect(rank(bold)).toBe(rank(neutral));
        expect(go.score).toBe(neutral[rank(neutral)]!.score);
      }
    }
    expect(outside).toBeGreaterThan(10);
    expect(raised).toBeGreaterThan(0);
  }, 30_000);
});

interface Spot {
  readonly state: GameState;
  readonly kind: Kind;
  readonly tempo: -2 | 0 | 2;
}

function clockSpots(): Spot[] {
  const out: Spot[] = [];
  for (const [period, clock] of [[1, 40], [2, 3], [2, 25], [2, 70], [3, 60], [4, 2], [4, 20], [4, 70], [4, 115], [4, 140], [4, 250], [4, 330], [4, 420]] as const) {
    for (const lead of [-10, -5, -2, 0, 3, 9]) {
      for (const down of [1, 2, 3, 4]) {
        for (const running of [false, true]) {
          const timeouts = { home: (down + lead + 12) % 4, away: (clock + down) % 4 };
          const taken = { home: (clock + down) % 3 === 0 ? 1 : 0, away: 0 };
          const state = { ...at(35 + down * 7, down, 6, period, clock, lead), clockRunning: running, timeouts, timeoutsThisDeadBall: taken };
          out.push({ state, kind: down === 2 && !running ? "defense" : "offense", tempo: lead > 0 ? 2 : lead < -5 ? -2 : 0 });
        }
      }
    }
  }
  // No timeouts left and seconds running out: where coaches spike.
  for (const period of [2, 4]) for (const clock of [8, 12, 18, 25, 35]) for (const down of [1, 2, 3, 4]) for (const running of [false, true]) for (const y of [20, 35, 55]) {
    const state = { ...at(y, down, 10, period, clock, -3), clockRunning: running, timeouts: { home: 0, away: 3 } };
    out.push({ state, kind: "offense", tempo: 0 });
  }
  return out;
}

/** Where the later kneel ruling may apply: second half, leading, the kneel not masked. */
function lateLeadKneel({ state, kind }: Spot): boolean {
  const s = toSituation(state, rules);
  return kind === "offense" && s.quarter >= 3 && s.scoreDiff > 0 && !maskedCalls(s, coachMasks(data, state.clockRunning)).has("kneel");
}

/** The rules of E7 and the spec's "Clock" line that fire here, worked from the fitted tables and masks. */
function firing({ state, kind, tempo }: Spot): Set<string> {
  const s = toSituation(state, rules);
  const view = coachView(state, rules, null);
  const out = new Set<string>();
  if (kind === "offense") {
    const masks = coachMasks(data, state.clockRunning);
    if (binSituation(s, caller.config.dimensions)["kneelOut"] === "K1" && !maskedCalls(s, masks).has("kneel")) out.add("kneel");
    const spike = offenseShares(s, caller, masks).leaves.find((l) => l.call === "spike")?.p ?? 0;
    if (state.clockRunning && s.down < 4 && spike >= data.config.clock.spikeShare) out.add("spike");
  }
  if (state.timeouts.home > 0 && state.timeoutsThisDeadBall.home === 0) {
    const share = timeoutShare(view, kind === "offense" ? "offense" : "defense", data.game.tables, data.game.config.dimensions, rules.timeouts.perTeamPerDeadBall).value;
    if (share >= data.config.clock.timeoutShare) out.add("timeout");
  }
  if (kind === "offense") {
    for (const [mode, sign] of [["hurryUp", 1], ["runClock", -1]] as const) {
      const m = data.game.tempoModes.modes[mode];
      if (s.quarter >= m.quarter && Math.sign(s.scoreDiff) === Math.sign(m.scoreDiff) && s.secondsLeftInGame <= m.secondsLeftInGame * (1 + sign * data.config.clock.tempoWindowPerStep * tempo)) out.add(mode);
    }
  }
  return out;
}

describe("E7 and E8: clock advice", () => {
  const spots = clockSpots();
  const asked = spots.map((spot) => {
    const input = inputFor(spot.state, spot.kind, { tempo: spot.tempo });
    return { spot, input, advice: recommend(plain, input)! };
  });

  it("is null unless a rule fires, is one that fires, and its path is legal", () => {
    const seen = new Set<string>();
    for (const { spot, input, advice } of asked) {
      const rules_ = firing(spot);
      const where = `${spot.kind} ${JSON.stringify([spot.state.period, spot.state.clock, spot.state.down, spot.state.score, spot.state.clockRunning, spot.state.timeouts, spot.tempo])}`;
      // A later ruling also lets a kneel be advised on the fitted kneel share, with a lead in the second
      // half and no kneel mask (not built yet), so those kneels are left alone here.
      if (advice.clock?.action === "kneel" && !rules_.has("kneel") && lateLeadKneel(spot)) continue;
      if (advice.clock === null) {
        expect([...rules_], where).toEqual([]);
        continue;
      }
      expect([...rules_], where).toContain(advice.clock.action);
      expect(checkPath(input.request, advice.clock.path), where).toBeNull();
      seen.add(advice.clock.action);
    }
    expect([...seen]).toEqual(expect.arrayContaining(["kneel", "spike", "timeout", "hurryUp", "runClock"]));
  });

  it("never a spike with the clock stopped or on 4th down, nor a timeout with none left", () => {
    for (const { spot, advice } of asked) {
      if (advice.clock?.action === "spike") expect(spot.state.clockRunning && spot.state.down < 4).toBe(true);
      if (advice.clock?.action === "timeout") expect(spot.state.timeouts.home).toBeGreaterThan(0);
    }
  });

  it("with the threshold at almost nothing, still no spike with the clock stopped or on 4th down", () => {
    // In the fitted tables a stopped clock is never spiked often enough to reach the real threshold.
    const eager = recommendKit({ ...data, config: { ...data.config, clock: { ...data.config.clock, spikeShare: 1e-9 } } }, { standouts: false });
    let spikes = 0;
    for (const { input } of asked) {
      if (recommend(eager, input)!.clock?.action !== "spike") continue;
      spikes++;
      expect(input.view!.clockRunning && input.view!.down < 4, JSON.stringify(input.situation)).toBe(true);
    }
    expect(spikes).toBeGreaterThan(20);
  });

  it("never advises a timeout already taken in this dead ball", () => {
    let had = 0;
    for (const { spot, advice } of asked) {
      if (advice.clock?.action !== "timeout") continue;
      had++;
      const taken = { ...spot.state, timeoutsThisDeadBall: { ...spot.state.timeoutsThisDeadBall, home: 1 } };
      expect(recommend(plain, inputFor(taken, spot.kind, { tempo: spot.tempo }))!.clock?.action).not.toBe("timeout");
    }
    expect(had).toBeGreaterThan(0);
  });

  it("before a kickoff, a timeout only when the fitted share reaches the threshold", () => {
    for (const clock of [3, 30, 90, 600]) {
      for (const lead of [-7, 0, 7]) {
        const state: GameState = { ...at(65, 1, 10, 4, clock, lead), phase: "kickoff", possession: "away" };
        const advice = recommend(plain, inputFor(state, "continue"))!;
        const share = specialTimeoutShare("kickReceiver", 1, 0, data.game.tables, rules.timeouts.perTeamPerDeadBall, kickView(state, rules), data.game.config.dimensions);
        expect(advice.clock?.action ?? null).toBe(share >= data.config.clock.timeoutShare ? "timeout" : null);
      }
    }
  });

  it("each reason quotes the share, or the margin and clock its rule read", () => {
    for (const { spot, advice } of asked) {
      const c = advice.clock;
      if (c === null) continue;
      const line = renderReason(c, data.reasons);
      expect(line).not.toMatch(/[{}]|undefined|NaN/);
      if (c.action === "spike" || c.action === "timeout") {
        expect(c.share).toBeGreaterThanOrEqual(data.config.clock.timeoutShare);
        expect(c.parts["share"]).toEqual({ type: "share", value: c.share });
        expect(line).toContain(shareWords(c.share!));
      } else {
        const s = toSituation(spot.state, rules);
        // A kneel on the fitted share (the later ruling) may be worded from the share instead.
        if (c.action === "kneel" && binSituation(s, caller.config.dimensions)["kneelOut"] !== "K1") continue;
        expect(line).toContain(`${Math.floor(s.secondsLeftInGame / 60)}:${String(s.secondsLeftInGame % 60).padStart(2, "0")} left`);
        expect(line.toLowerCase()).toContain(s.scoreDiff === 0 ? "tied" : s.scoreDiff > 0 ? `up ${s.scoreDiff}` : `down ${-s.scoreDiff}`);
      }
    }
  });

  it("the whole advice, decision and clock included, is the same asked 1,000 times over", () => {
    const some = [asked.find((a) => a.advice.clock !== null && a.advice.decision !== null)!, asked.find((a) => a.advice.clock?.action === "kneel")!];
    for (const { input, advice } of some) {
      for (let i = 0; i < 500; i++) expect(recommend(plain, input)).toEqual(advice);
    }
  }, 30_000);
});
