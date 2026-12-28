// Engineer's smoke tests for M3 recommendations milestone C: the config, beliefs, the observed list
// and the five contributions.

import { describe, expect, it } from "vitest";
import type { Situation } from "../../../shared/src/types";
import type { RecommendConfig, RecommendData } from "../../../shared/src/recommend";
import { parseRecommendConfig } from "../../../shared/src/recommend-schema";
import { loadRecommendData, readRecommendJson } from "../../../../scripts/recommend/data";
import { FORMATION_PLAYS } from "../../src/caller/offense";
import { toSituation } from "../../src/game/situation";
import { believe, defensePrior, offensePrior, styledPrior, type Belief, type Opponent } from "../../src/recommend/belief";
import { createEdges, type EdgeInput } from "../../src/recommend/edges";
import { observedPlays, situationClass, tendencies, type ObservedPlay } from "../../src/recommend/tendency";
import { createValuer, valueKit } from "../../src/recommend/values";
import { scrimmageState } from "../support/engine-fixtures";
import { game, teams, watchGame } from "./support";

const data = loadRecommendData(game);
const on: RecommendData = { ...data, staff: { ...data.staff, enabled: true } };
const rules = game.engine.rules;
const PRESETS = Object.keys(game.engine.personnel.presetPackage);
const at = (spot: number, down: number, distance: number): Situation => toSituation(scrimmageState(spot, down, distance), rules);
const LONG = at(40, 3, 8);
const average: Opponent = { side: "defense", style: { blitzLean: 0 } };
const seen = (defense: string, situation = LONG): ObservedPlay => ({ situation, offenseTeam: "home", offense: "shortPass", defense });
const blitzes = (n: number): ObservedPlay[] => Array.from({ length: n }, () => seen("nickelCover1Blitz"));
const blitzShare = (b: Belief): number => b.filter((c) => ["nickelCover1Blitz", "dimeCover0Blitz"].includes(c.call)).reduce((a, c) => a + c.p, 0);
const total = (b: Belief): number => b.reduce((a, c) => a + c.p, 0);
const distance = (a: Belief, b: Belief): number => a.reduce((x, c, i) => x + Math.abs(c.p - b[i]!.p), 0);

describe("config.json", () => {
  it("rejects a missing, doubled or unknown call and a gap or overlap in the classes", () => {
    const raw = readRecommendJson("config") as RecommendConfig;
    const bad = (over: Partial<RecommendConfig>) => () => parseRecommendConfig({ ...raw, ...over }, game.engine);
    const [first, ...rest] = raw.groups.offense;
    expect(bad({})).not.toThrow();
    expect(bad({ groups: { ...raw.groups, offense: rest } })).toThrow(/insideRun 0 times/);
    expect(bad({ groups: { ...raw.groups, offense: [{ ...first!, calls: [...first!.calls, "deepPass"] }, ...rest] } })).toThrow(/deepPass 2 times/);
    expect(bad({ groups: { ...raw.groups, offense: [{ ...first!, calls: [...first!.calls, "kneel"] }, ...rest] } })).toThrow(/kneel/);
    expect(bad({ classes: raw.classes.slice(1) })).toThrow(/down 1 and 1 is in 0/);
    expect(bad({ classes: raw.classes.map((c) => (c.id === "long" ? { ...c, distance: [3, 99] as const } : c)) })).toThrow(/is in 2/);
  });
});

describe("belief", () => {
  it("nothing observed: the prior exactly, which with a neutral style is the fitted shares", () => {
    const b = believe(LONG, average, [], 65, on);
    expect(b.belief).toBe(b.prior);
    expect(b.prior).toEqual(defensePrior(LONG, on));
    expect(situationClass(toSituation(scrimmageState(98, 0, 0, { phase: "try", trySpots: { kick: 85, twoPoint: 98 } }), rules), on.config)).toBeNull();
  });

  it("an offense's prior holds only runs and passes and sums to 1, on 4th down and on every late try too", () => {
    const tries = Array.from({ length: 29 }, (_x, i): Situation => ({ ...LONG, phase: "try", quarter: 4, secondsLeftInHalf: 90, secondsLeftInGame: 90, scoreDiff: i - 14 }));
    for (const s of [LONG, at(60, 4, 1), at(60, 4, 9), ...tries]) {
      const b = offensePrior(s, on);
      expect(total(b)).toBeCloseTo(1, 9);
      expect(b.every((c) => FORMATION_PLAYS.includes(c.call) && c.formation !== null)).toBe(true);
    }
  });

  it("more blitzes seen never lower the believed blitz share; other classes are untouched; nothing at 0 comes back", () => {
    let last = blitzShare(defensePrior(LONG, on));
    for (let n = 1; n <= 30; n++) {
      const { belief, prior, tendencies: t } = believe(LONG, average, blitzes(n), 65, on);
      expect(total(belief)).toBeCloseTo(1, 9);
      expect(blitzShare(belief)).toBeGreaterThanOrEqual(last);
      belief.forEach((c, i) => prior[i]!.p === 0 && expect(c.p).toBe(0));
      const blitz = t.find((x) => x.group === "blitz")!;
      expect(blitz.n).toBe(n);
      expect(blitz.e).toBeCloseTo(n * blitzShare(prior), 9);
      last = blitzShare(belief);
    }
    const early = at(40, 1, 10);
    const b = believe(early, average, blitzes(30), 65, on);
    expect(b.belief).toBe(b.prior);
  });

  it("better Scouting moves sooner and knows a style better", () => {
    const move = (scouting: number): number => distance(believe(LONG, average, blitzes(8), scouting, on).belief, defensePrior(LONG, on));
    expect(move(95)).toBeGreaterThan(move(30));
    const hot: Opponent = { side: "defense", style: { blitzLean: 2 } };
    const truth = defensePrior(LONG, on, { style: hot.style, strength: 1 });
    expect(distance(styledPrior(LONG, hot, 95, on), truth)).toBeLessThan(distance(styledPrior(LONG, hot, 30, on), truth));
  });
});

describe("observed plays", () => {
  it("holds every scrimmage snap of a game that isn't a kick or wiped out, with the situation the engine saw", () => {
    const states: Situation[] = [];
    const events = watchGame(11, false, ({ state, offense, play }) => {
      if (state.phase === "scrimmage" && play.kind !== "noPlay" && !["punt", "fieldGoal"].includes(offense.call)) states.push({ ...toSituation(state, rules), otBothPossessed: 0 });
    });
    const list = observedPlays(events, rules);
    expect(list.length).toBeGreaterThan(100);
    expect(list.map((o) => o.situation)).toEqual(states);
    const mine = list.filter((o) => o.offenseTeam === "home");
    for (const s of [at(40, 1, 10), at(40, 3, 2), LONG]) {
      for (const t of tendencies(s, "defense", mine, (x) => defensePrior(x, on), 65, on.config)) {
        const calls = on.config.groups.defense.find((g) => g.id === t.group)!.calls;
        expect(t.n).toBe(mine.filter((o) => o.defense !== null && calls.includes(o.defense) && situationClass(o.situation, on.config) === t.classId).length);
      }
    }
  });
});

describe("contributions", () => {
  const valuer = createValuer(valueKit(game, { standouts: false }), LONG);
  const [a, b] = [teams[0]!.pool, teams[1]!.pool];
  const call = { play: "deepPass", formation: "shotgun" };
  const hot: Opponent = { side: "defense", style: { blitzLean: 2 } };
  const input: EdgeInput = { valuer, teams: { offense: { pool: a }, defense: { pool: b } }, opponent: hot, observed: blitzes(6), scouting: 65, data: on };
  const parts = (x: EdgeInput, c = call) => {
    const r = createEdges(x).offense(c);
    if (!r.ok) throw new Error(r.code);
    return r.contributions;
  };

  it("add up to the call's full edge", () => {
    const e = createEdges(input);
    const on1 = valuer.against(input.teams);
    const edge = e.beliefs.observed.reduce((x, c) => x + c.p * on1.value(call, c.call), 0) - valuer.baseline(call);
    const c = parts(input);
    expect(Object.values(c).reduce((x, y) => x + y, 0)).toBeCloseTo(edge, 9);
    expect(c.opponentStyle).not.toBe(0);
    expect(c.opponentTendency).not.toBe(0);
    expect(c.availability).toBe(0);
  });

  it("while styles are off the two opponent factors are exactly 0, whatever was seen", () => {
    const c = parts({ ...input, data });
    expect(c.opponentStyle).toBe(0);
    expect(c.opponentTendency).toBe(0);
    expect(c.matchup).not.toBe(0);
  });

  it("a player out moves availability only; a unit that can't be filled says so", () => {
    const out = (id: string, x: EdgeInput = input): EdgeInput => ({ ...x, teams: { ...x.teams, offense: { pool: a, unavailable: [id] } } });
    const of = (position: string): string => a.players.find((p) => p.position === position)!.id;
    const hurt = parts(out(of("WR")));
    expect(hurt.availability).not.toBe(0);
    expect({ ...hurt, availability: 0 }).toEqual(parts(input));
    expect(createEdges(out(of("QB"))).offense(call)).toEqual({ ok: false, code: "cannotFieldUnit" });
  });

  it("a defense's contributions are the same values from its own side", () => {
    const opponent: Opponent = { side: "offense", style: { passLean: 0, fourthDown: 0, tempo: 0 } };
    const e = createEdges({ ...input, opponent, observed: [], data });
    const on1 = valuer.against(input.teams);
    for (const preset of PRESETS) {
      const r = e.defense(preset);
      const mine = e.beliefs.base.reduce((x, c) => x + c.p * (valuer.baseline({ play: c.call, formation: c.formation! }) - on1.value({ play: c.call, formation: c.formation! }, preset)), 0);
      expect(r.ok && Object.values(r.contributions).reduce((x, y) => x + y, 0)).toBeCloseTo(mine, 9);
    }
    expect(() => e.offense(call)).toThrow(RangeError);
  });
});
